// Drives the unmodified Firing Order simulation. The command handling follows runInteractive()
// in the original program; RunTimer is copied from it (MIT, copyright Meenic).
#define FIRING_ORDER_NO_APP
#ifndef CS_ENGINE_SOURCE
#define CS_ENGINE_SOURCE "../vendor/firing-order/firing-order.cpp"
#endif
#include CS_ENGINE_SOURCE
#include "carsound.h"

namespace {

// The original only rounds tiny numbers to zero on Intel/AMD. ARM phones need the same.
void quietDenormals() {
    flushDenormals();
#if defined(__aarch64__)
    uint64_t fpcr;
    __asm__ volatile("mrs %0, fpcr" : "=r"(fpcr));
    __asm__ volatile("msr fpcr, %0" : : "r"(fpcr | (1ull << 24)));
#endif
}

// A tiny lock. The audio thread only ever tries once, so it never waits.
struct Lock {
    std::atomic_flag held = ATOMIC_FLAG_INIT;
    bool tryLock() { return !held.test_and_set(std::memory_order_acquire); }
    void lock() { while (!tryLock()) {} }
    void unlock() { held.clear(std::memory_order_release); }
};

// Times a standing start up to a speed, in simulated seconds. Below 0 = none.
struct RunTimer {
    double target;                                       // km/h
    double last = -1, best = -1, running = -1, top = 0, was = 0;
    void update(double kmh, double dt) {
        if (kmh < 0.5) running = top = 0;
        else if (running >= 0) {
            top = std::max(top, kmh);
            if (kmh < top - 5) running = -1;            // slowed down, so not a run
            else if (kmh >= target) {
                last = running + dt * (target - was) / (kmh - was); running = -1;
                best = best < 0 ? last : std::min(best, last);
            } else running += dt;
        }
        was = kmh;
    }
    void clear() { last = best = running = -1; }
};

const std::vector<EngineSpec>& specs() {
    static const std::vector<EngineSpec> all = makeEngines();
    return all;
}

struct Command { int id; double value; };

struct Core {
    Studio studio;

    // shared between threads, behind `lock`
    Lock lock;
    std::unique_ptr<Engine> incoming, outgoing;
    int incomingIndex = 0;
    Command queue[64];
    int queued = 0;
    double shown[CS_FIELDS] = {};
    std::atomic<double> gas{0}, brake{0}, clutch{0};

    // audio thread only
    std::unique_ptr<Engine> engine, retired;
    AutoDriver driver;
    int index = 0, event = 0, serial = 0;
    double level = 1, blip = 0, peakAccel = 0, peakBrake = 0;
    bool autoOn = false, automatic = false, traction = true, stall = false, launch = false, latched = false, muted = false, gasWas = false, brakeWas = false;
    RunTimer metric{100}, imperial{60 * 1.609344};

    void raise(int code) { event = code; ++serial; }
    void clear() { peakAccel = peakBrake = 0; metric.clear(); imperial.clear(); }

    void apply(const Command& c) {
        const bool on = c.value != 0;
        switch (c.id) {
            case CS_SHIFT:
                if (engine->userShift(c.value > 0 ? 1 : -1) == Engine::Shift::TooFast) raise(CS_TOO_FAST);
                break;
            case CS_IGNITION: engine->toggleIgnition(); launch = latched = false; break;
            case CS_COLD_START: autoOn = latched = launch = false; engine->coldStart(); break;
            case CS_AUTO_DRIVE:
                autoOn = !autoOn; latched = launch = false; driver.reset();
                if (!autoOn) engine->neutral();
                break;
            case CS_LAUNCH: {
                if (engine->spec.propeller) break;
                if (launch) { launch = false; latched = true; break; }        // full gas until stopped
                if (latched) { latched = false; break; }                      // third press: stop
                const Telemetry t = engine->telemetry();
                if (!t.running) raise(CS_LAUNCH_NEEDS_ENGINE);
                else if (t.kmh > 3) raise(CS_LAUNCH_NEEDS_STANDSTILL);
                else { autoOn = latched = false; launch = true; }
                break;
            }
            case CS_BLIP: blip = 0.22; autoOn = false; break;
            case CS_AUTOMATIC: automatic = on; break;
            case CS_TRACTION: traction = on; break;
            case CS_STALL: stall = on; break;
            case CS_MIC: studio.mic = static_cast<int>(clampd(c.value, 0, 2)); break;
            case CS_VOLUME: studio.volume = clampd(c.value, 0, 1.5); break;
            case CS_MUTE: muted = on; break;
            case CS_CLEAR: clear(); break;
        }
    }

    void pedals(double dt) {
        const double g = gas, b = brake;
        const bool gasDown = g > 0.02, brakeDown = b > 0.02;
        if ((gasDown && !gasWas) || (brakeDown && !brakeWas)) autoOn = latched = launch = false;   // a new touch takes over
        gasWas = gasDown; brakeWas = brakeDown;
        if (autoOn) { engine->setStall(false); driver.drive(*engine, dt); }
        else {
            engine->setStall(stall);
            engine->setThrottle(std::max({g, blip > 0 ? 0.85 : 0.0, launch || latched ? 1.0 : 0.0}));
            engine->setBrake(std::max(b, launch ? 0.85 : 0.0));
            engine->setClutch(clutch);
            engine->setAutomatic(automatic);
        }
        if (launch) {                                                         // clutch in until first gear is in
            const Telemetry t = engine->telemetry();
            if (!t.launch) engine->setClutch(1);
            if (!t.shifting && t.gear != 1) engine->shift(t.gear ? -1 : 1);
        }
        engine->setTraction(traction);
        blip -= dt;
    }

    void publish(double dt) {
        const Telemetry t = engine->telemetry();
        peakAccel = std::max(peakAccel, t.g); peakBrake = std::max(peakBrake, -t.g);
        metric.update(t.kmh, dt); imperial.update(t.kmh, dt);
        if (!lock.tryLock()) return;                                          // the next block will do
        double* o = shown;
        o[CS_RPM] = t.rpm; o[CS_GAS] = t.throttle; o[CS_BRAKE] = t.brake; o[CS_CLUTCH] = 1 - t.clutch;
        o[CS_MAP] = t.map; o[CS_BOOST] = t.boost; o[CS_KMH] = t.kmh; o[CS_KW] = t.kw; o[CS_NM] = t.nm;
        o[CS_SLIP] = t.slip; o[CS_G] = t.g; o[CS_GEAR] = t.gear;
        o[CS_FLAGS] = (t.running ? CS_RUNNING : 0) | (t.starting ? CS_STARTING : 0) | (t.limiter ? CS_LIMITER : 0)
                    | (t.shifting ? CS_SHIFTING : 0) | (t.clutchSlip ? CS_CLUTCH_SLIP : 0) | (t.traction ? CS_TCS_ACTIVE : 0)
                    | (t.launch || launch ? CS_LAUNCHING : 0) | (t.automatic ? CS_IS_AUTOMATIC : 0)
                    | (t.tcOn ? CS_TCS_ON : 0) | (autoOn ? CS_IS_AUTO_DRIVE : 0)
                    | (launch ? CS_LAUNCH_HOLDING : 0) | (latched ? CS_GAS_HELD : 0);
        o[CS_RUN_NOW] = metric.running; o[CS_RUN_LAST] = metric.last; o[CS_RUN_BEST] = metric.best;
        o[CS_MPH_NOW] = imperial.running; o[CS_MPH_LAST] = imperial.last; o[CS_MPH_BEST] = imperial.best;
        o[CS_PEAK_ACCEL] = peakAccel; o[CS_PEAK_BRAKE] = peakBrake;
        o[CS_EVENT] = event; o[CS_EVENT_SERIAL] = serial; o[CS_ENGINE] = index;
        lock.unlock();
    }

    void render(float* out, int frames) {
        const double dt = frames / static_cast<double>(RATE);
        std::unique_ptr<Engine> next;
        int nextIndex = index;
        if (lock.tryLock()) {
            if (retired && !outgoing) outgoing = std::move(retired);          // freed by another thread
            if (incoming && !retired) { next = std::move(incoming); nextIndex = incomingIndex; }
            for (int i = 0; i < queued; ++i) apply(queue[i]);
            queued = 0;
            lock.unlock();
        }
        pedals(dt);
        if (next) {                                       // fade the old engine out, the new one in
            studio.render(*engine, out, frames, level, 0);
            retired = std::move(engine); engine = std::move(next); index = nextIndex;
            level = 0; studio.forget(); driver.reset(); launch = latched = false; clear();
        } else {
            const double to = muted ? 0 : std::min(1.0, level + 0.5);
            studio.render(*engine, out, frames, level, to);
            level = to;
        }
        publish(dt);
    }
};

std::unique_ptr<Core> core;

}  // namespace

void cs_init(int engine) {
    quietDenormals();
    core = std::make_unique<Core>();
    core->index = engine;
    core->engine = std::make_unique<Engine>(specs().at(engine));
    core->engine->start();
}

void cs_load(int engine) {
    if (!core || engine < 0 || engine >= cs_engine_count()) return;
    quietDenormals();
    auto e = std::make_unique<Engine>(specs()[engine]);       // takes a moment: it sets its own loudness
    e->setCold(0);
    e->start();
    std::unique_ptr<Engine> done;                             // freed after unlocking
    core->lock.lock();
    done = std::move(core->outgoing);
    core->incoming.swap(e);
    core->incomingIndex = engine;
    core->lock.unlock();
}

void cs_render(float* stereo, int frames) {
    if (!core) { for (int i = 0; i < frames * 2; ++i) stereo[i] = 0; return; }
    quietDenormals();
    core->render(stereo, frames);
}

void cs_pedals(double gas, double brake, double clutch) {
    if (!core) return;
    core->gas = clampd(gas, 0, 1); core->brake = clampd(brake, 0, 1); core->clutch = clampd(clutch, 0, 1);
}

void cs_command(int command, double value) {
    if (!core) return;
    core->lock.lock();
    if (core->queued < 64) core->queue[core->queued++] = {command, value};
    core->lock.unlock();
}

void cs_telemetry(double* out) {
    if (!core) return;
    std::unique_ptr<Engine> done;
    core->lock.lock();
    std::memcpy(out, core->shown, sizeof core->shown);
    done = std::move(core->outgoing);
    core->lock.unlock();
}

int cs_engine_count(void) { return static_cast<int>(specs().size()); }

void cs_shutdown(void) { core.reset(); }
