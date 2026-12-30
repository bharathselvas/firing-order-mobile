// Tests for the C interface. Usage: test [path-to-original-program]
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include "carsound.h"

static int failures = 0, checks = 0;
#define CHECK(cond, ...) do { ++checks; if (!(cond)) { ++failures; std::printf("FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

static float buf[512];
static double t[CS_FIELDS];
static double peak = 0, energy = 0;
static bool finite_ = true;
static void run(double seconds, double gas = 0, double brake = 0, double clutch = 0) {
    for (long n = static_cast<long>(seconds * 48000) / 256; n > 0; --n) {
        cs_pedals(gas, brake, clutch);
        cs_render(buf, 256);
        for (float x : buf) { if (!std::isfinite(x)) finite_ = false; peak = std::fmax(peak, std::fabs(x)); energy += x * x; }
    }
    cs_telemetry(t);
}
static bool flag(int f) { return (static_cast<int>(t[CS_FLAGS]) & f) != 0; }

// The first engine, driven by the auto-driver, must sound exactly like `original --render`.
static void matches_original(const char* original, int engine) {
    const std::string wav = "build/original.wav";
    const std::string cmd = std::string(original) + " --render " + std::to_string(engine + 1) + " " + wav + " 6 > /dev/null";
    if (std::system(cmd.c_str()) != 0) { CHECK(false, "could not run the original"); return; }
    FILE* f = std::fopen(wav.c_str(), "rb");
    std::fseek(f, 44, SEEK_SET);
    std::vector<short> want(static_cast<size_t>(5.0 * 48000) * 2);   // the last 0.6 s fade out, so compare 5 of 6 s
    const size_t got = std::fread(want.data(), 2, want.size(), f);
    std::fclose(f);
    cs_init(engine);
    cs_command(CS_VOLUME, 0.9);
    cs_command(CS_AUTO_DRIVE, 1);
    size_t at = 0, different = 0;
    while (at + 512 <= got) {
        cs_render(buf, 256);
        for (float x : buf) {
            const double c = x < -1 ? -1 : x > 1 ? 1 : x;
            if (static_cast<short>(std::lround(c * 32767)) != want[at++]) ++different;
        }
    }
    CHECK(at > 400000 && different == 0, "engine %d: %zu of %zu samples differ from the original", engine, different, at);
    cs_shutdown();
}

int main(int argc, char** argv) {
    CHECK(cs_engine_count() >= 34, "engine count %d", cs_engine_count());
    if (argc > 1) for (int e : {0, 6, 26}) matches_original(argv[1], e);

    cs_init(0);                                                   // Muscle V8
    run(4);
    CHECK(flag(CS_RUNNING) && t[CS_RPM] > 400 && t[CS_RPM] < 1200, "idle rpm %.0f flags %.0f", t[CS_RPM], t[CS_FLAGS]);
    run(1.5, 1);
    CHECK(t[CS_RPM] > 3000 && t[CS_GAS] > 0.9, "free rev rpm %.0f gas %.2f", t[CS_RPM], t[CS_GAS]);
    run(5);
    CHECK(t[CS_RPM] < 1300, "settles back, rpm %.0f", t[CS_RPM]);

    cs_command(CS_SHIFT, 1);
    run(1);
    CHECK(t[CS_GEAR] == 1, "gear %.0f", t[CS_GEAR]);
    run(4, 1);
    CHECK(t[CS_KMH] > 30, "speed %.1f", t[CS_KMH]);
    CHECK(t[CS_PEAK_ACCEL] > 0.2, "peak g %.2f", t[CS_PEAK_ACCEL]);
    run(12, 0, 1);
    CHECK(t[CS_KMH] < 1, "braked to %.1f", t[CS_KMH]);

    cs_command(CS_IGNITION, 1);
    run(6);
    CHECK(!flag(CS_RUNNING) && t[CS_RPM] < 50, "off, rpm %.0f", t[CS_RPM]);
    energy = 0; run(1);
    CHECK(energy < 1.0, "silent when off, energy %.3f", energy);
    cs_command(CS_IGNITION, 1);
    run(6);
    CHECK(flag(CS_RUNNING), "restarts, rpm %.0f", t[CS_RPM]);

    cs_command(CS_SHIFT, -1);                                      // to neutral
    run(8, 0, 1);                                                  // launch needs a standstill
    cs_command(CS_AUTOMATIC, 1);                                   // so it shifts by itself after the launch
    cs_command(CS_LAUNCH, 1);
    run(2);
    CHECK(flag(CS_LAUNCHING) || t[CS_GEAR] == 1, "launch holds, gear %.0f flags %.0f", t[CS_GEAR], t[CS_FLAGS]);
    CHECK(flag(CS_LAUNCH_HOLDING) && !flag(CS_GAS_HELD), "holding both pedals, flags %.0f", t[CS_FLAGS]);
    cs_command(CS_LAUNCH, 1);                                      // let go
    run(14);
    CHECK(t[CS_KMH] > 100 || t[CS_RUN_LAST] > 0, "launched to %.0f km/h", t[CS_KMH]);
    CHECK(t[CS_RUN_LAST] > 2 && t[CS_RUN_LAST] < 15 && t[CS_RUN_BEST] == t[CS_RUN_LAST], "0-100 last %.2f best %.2f", t[CS_RUN_LAST], t[CS_RUN_BEST]);
    CHECK(t[CS_MPH_LAST] > 2 && t[CS_MPH_LAST] < t[CS_RUN_LAST], "0-60 %.2f", t[CS_MPH_LAST]);
    CHECK(flag(CS_GAS_HELD) && !flag(CS_LAUNCH_HOLDING), "full gas is still held after the launch, flags %.0f", t[CS_FLAGS]);
    cs_command(CS_LAUNCH, 1);                                      // third press: stop
    run(1);
    CHECK(!flag(CS_GAS_HELD) && !flag(CS_LAUNCH_HOLDING) && t[CS_GAS] < 0.15, "a third press lets go of the gas, gas %.2f", t[CS_GAS]);

    cs_command(CS_AUTOMATIC, 0);
    cs_command(CS_SHIFT, 1); run(0.6, 1); cs_command(CS_SHIFT, 1); run(0.6, 1); cs_command(CS_SHIFT, 1); run(1, 1);
    const double serial = t[CS_EVENT_SERIAL];
    for (int i = 0; i < 6; ++i) { cs_command(CS_SHIFT, -1); run(0.4, 1); }
    CHECK(t[CS_EVENT_SERIAL] > serial && t[CS_EVENT] == CS_TOO_FAST, "over-rev shift refused, event %.0f", t[CS_EVENT]);

    cs_command(CS_AUTO_DRIVE, 1);
    run(20);
    CHECK(flag(CS_IS_AUTO_DRIVE), "auto-drive on");
    run(0.5, 1);
    CHECK(!flag(CS_IS_AUTO_DRIVE), "the gas pedal takes over from auto-drive");

    cs_command(CS_VOLUME, 0); run(1); energy = 0; run(1);
    CHECK(energy < 1.0, "volume 0, energy %.3f", energy);
    cs_command(CS_VOLUME, 0.8); cs_command(CS_MUTE, 1); run(0.5); energy = 0; run(0.5, 1);
    CHECK(energy == 0, "muted, energy %.3f", energy);
    cs_command(CS_MUTE, 0);

    cs_shutdown();
    cs_init(0);                                                    // switching off drops a held gas
    run(4);
    cs_command(CS_AUTOMATIC, 1);
    run(1, 0, 1);                                                  // a foot already on the brake
    cs_command(CS_LAUNCH, 1); run(1, 0, 1);
    CHECK(flag(CS_LAUNCH_HOLDING), "LAUNCH works with the brake already down, flags %.0f", t[CS_FLAGS]);
    run(0.5);
    CHECK(flag(CS_LAUNCH_HOLDING), "lifting that foot keeps holding, flags %.0f", t[CS_FLAGS]);
    run(0.2, 0, 1); run(0.2);
    CHECK(!flag(CS_LAUNCH_HOLDING), "a new touch of the brake calls it off, flags %.0f", t[CS_FLAGS]);
    run(3, 0, 1);
    cs_command(CS_LAUNCH, 1); run(2);
    cs_command(CS_LAUNCH, 1); run(1);
    CHECK(flag(CS_GAS_HELD), "held before switching off, flags %.0f", t[CS_FLAGS]);
    cs_command(CS_IGNITION, 1); run(2);
    CHECK(!flag(CS_GAS_HELD), "ignition off drops the held gas");
    cs_command(CS_IGNITION, 1); run(6);
    CHECK(flag(CS_RUNNING) && t[CS_GAS] < 0.15, "restarts without revving, gas %.2f rpm %.0f", t[CS_GAS], t[CS_RPM]);

    for (int e = 0; e < cs_engine_count(); ++e) {                 // every engine loads, starts and makes sound
        cs_load(e);
        energy = 0; peak = 0;
        run(3, 0.6);
        CHECK(t[CS_ENGINE] == e && energy > 1 && peak <= 1.0, "engine %d: now %.0f energy %.1f peak %.2f", e, t[CS_ENGINE], energy, peak);
    }
    CHECK(finite_, "every sample is a finite number");
    cs_shutdown();

    std::printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
