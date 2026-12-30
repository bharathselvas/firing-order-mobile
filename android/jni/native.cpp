// The Android side: plays the engine through AAudio and records it. One translation unit with the core.
#include "../../core/carsound.cpp"

#include <aaudio/AAudio.h>
#include <jni.h>
#include <sched.h>
#include <time.h>
#include <unistd.h>

namespace {

std::mutex streamMutex;
AAudioStream* stream = nullptr;
bool wanted = false;                                    // should sound be playing?
std::atomic<long long> busyNs{0}, soundNs{0};
std::atomic<int> dropouts{0}, onCore{-1}, bufferFrames{0};
int seenXRuns = 0;

// Left alone, Android runs the sound thread on slow or slowed-down cores and it cannot keep up.
// So it is kept to the faster cores: all but the slowest kind.
cpu_set_t fastCores;
bool haveFastCores = false;
void findFastCores() {
    long speed[CPU_SETSIZE] = {}, slowest = 0;
    const int cores = std::min<long>(CPU_SETSIZE, sysconf(_SC_NPROCESSORS_CONF));
    for (int i = 0; i < cores; ++i) {
        char path[96];
        std::snprintf(path, sizeof path, "/sys/devices/system/cpu/cpu%d/cpufreq/cpuinfo_max_freq", i);
        if (FILE* f = std::fopen(path, "r")) { if (std::fscanf(f, "%ld", &speed[i]) != 1) speed[i] = 0; std::fclose(f); }
        if (speed[i] && (!slowest || speed[i] < slowest)) slowest = speed[i];
    }
    CPU_ZERO(&fastCores);
    haveFastCores = false;
    for (int i = 0; i < cores; ++i) if (speed[i] > slowest) { CPU_SET(i, &fastCores); haveFastCores = true; }
}
int dropoutsBefore = 0;                                 // from streams already closed

// Recording: the audio thread fills a ring, another thread writes it to disk.
constexpr size_t RING = 48000 * 2 * 4;                  // four seconds of stereo
float ring[RING];
std::atomic<size_t> ringIn{0}, ringOut{0};
std::atomic<bool> recording{false};
std::thread writer;

long long nowNs() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000LL + t.tv_nsec; }

aaudio_data_callback_result_t fill(AAudioStream* s, void*, void* data, int32_t frames) {
    static thread_local bool pinned = false;
    if (!pinned) { pinned = true; if (haveFastCores) sched_setaffinity(0, sizeof fastCores, &fastCores); }
    const long long t0 = nowNs();
    float* out = static_cast<float*>(data);
    cs_render(out, frames);
    if (recording) {
        size_t in = ringIn.load(std::memory_order_relaxed);
        if (in - ringOut.load(std::memory_order_acquire) + frames * 2 <= RING) {
            for (int i = 0; i < frames * 2; ++i) ring[(in + i) % RING] = out[i];
            ringIn.store(in + frames * 2, std::memory_order_release);
        }
    }
    busyNs += nowNs() - t0;
    soundNs += frames * 1000000000LL / RATE;
    const int xruns = AAudioStream_getXRunCount(s);
    if (xruns > seenXRuns) {                                 // a gap: queue one more burst from now on
        seenXRuns = xruns;
        AAudioStream_setBufferSizeInFrames(s, AAudioStream_getBufferSizeInFrames(s) + AAudioStream_getFramesPerBurst(s));
    }
    dropouts = dropoutsBefore + xruns;
    onCore = sched_getcpu();
    bufferFrames = AAudioStream_getBufferSizeInFrames(s);
    return AAUDIO_CALLBACK_RESULT_CONTINUE;
}

bool openLocked();
void closeLocked() {
    if (!stream) return;
    dropoutsBefore = dropouts;
    AAudioStream_requestStop(stream);
    AAudioStream_close(stream);
    stream = nullptr;
}

// Unplugging headphones closes the stream; reopen it from another thread, as AAudio requires.
void failed(AAudioStream*, void*, aaudio_result_t) {
    std::thread([] {
        std::lock_guard<std::mutex> g(streamMutex);
        closeLocked();
        if (wanted) openLocked();
    }).detach();
}

bool openLocked() {
    AAudioStreamBuilder* b = nullptr;
    findFastCores();
    seenXRuns = 0;
    if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return false;
    AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
    AAudioStreamBuilder_setUsage(b, AAUDIO_USAGE_GAME);
    AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_FLOAT);
    AAudioStreamBuilder_setChannelCount(b, 2);
    AAudioStreamBuilder_setSampleRate(b, RATE);
    AAudioStreamBuilder_setDataCallback(b, fill, nullptr);
    AAudioStreamBuilder_setErrorCallback(b, failed, nullptr);
    const aaudio_result_t opened = AAudioStreamBuilder_openStream(b, &stream);
    AAudioStreamBuilder_delete(b);
    if (opened != AAUDIO_OK) { stream = nullptr; return false; }
    AAudioStream_setBufferSizeInFrames(stream, AAudioStream_getFramesPerBurst(stream) * 3);
    return AAudioStream_requestStart(stream) == AAUDIO_OK;
}

void stopRecording() {
    recording = false;
    if (writer.joinable()) writer.join();
}

}  // namespace

#define JNI(type, name) extern "C" JNIEXPORT type JNICALL Java_io_github_bharathselvas_firingorder_MainActivity_##name

JNI(jboolean, nativeStart)(JNIEnv*, jclass, jint engine) {
    std::lock_guard<std::mutex> g(streamMutex);
    if (!core) cs_init(engine);
    wanted = true;
    return stream || openLocked();
}

JNI(void, nativeLoad)(JNIEnv*, jclass, jint engine) { cs_load(engine); }

JNI(void, nativePlay)(JNIEnv*, jclass, jboolean on) {
    std::lock_guard<std::mutex> g(streamMutex);
    if (!on) closeLocked();
    else if (wanted && !stream) openLocked();
}

JNI(void, nativePedals)(JNIEnv*, jclass, jdouble gas, jdouble brake, jdouble clutch) { cs_pedals(gas, brake, clutch); }

JNI(void, nativeCommand)(JNIEnv*, jclass, jint id, jdouble value) { cs_command(id, value); }

// All telemetry, then the share of one core the sound needs, then the number of audio dropouts.
JNI(jstring, nativeRead)(JNIEnv* env, jclass) {
    static double load = 0;
    double t[CS_FIELDS] = {};
    cs_telemetry(t);
    if (soundNs > 1000000000LL) load = static_cast<double>(busyNs.exchange(0)) / static_cast<double>(soundNs.exchange(0));
    std::string s;
    char n[32];
    for (double v : t) { std::snprintf(n, sizeof n, "%.5g,", v); s += n; }
    std::snprintf(n, sizeof n, "%.3f,%d,%d,%d", load, dropouts.load(), onCore.load(), bufferFrames.load());
    s += n;
    return env->NewStringUTF(s.c_str());
}

JNI(jboolean, nativeRecord)(JNIEnv* env, jclass, jstring path) {
    stopRecording();
    if (!path) return JNI_TRUE;
    const char* p = env->GetStringUTFChars(path, nullptr);
    auto wav = std::make_shared<WavWriter>();
    const bool opened = wav->open(p);
    env->ReleaseStringUTFChars(path, p);
    if (!opened) return JNI_FALSE;
    ringOut = ringIn.load();
    recording = true;
    writer = std::thread([wav] {
        std::vector<float> chunk;
        for (bool more = true; more;) {
            more = recording;                           // one last pass after the stop
            if (more) std::this_thread::sleep_for(std::chrono::milliseconds(100));
            const size_t in = ringIn.load(std::memory_order_acquire), out = ringOut.load(std::memory_order_relaxed);
            chunk.resize(in - out);
            for (size_t i = 0; i < chunk.size(); ++i) chunk[i] = ring[(out + i) % RING];
            ringOut.store(in, std::memory_order_release);
            wav->write(chunk.data(), chunk.size());
        }
        wav->close();
    });
    return JNI_TRUE;
}
