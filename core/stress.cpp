// One thread renders while another hammers commands and engine changes. Run under ThreadSanitizer.
#include <atomic>
#include <chrono>
#include <cstdio>
#include <thread>
#include "carsound.h"

int main() {
    cs_init(0);
    std::atomic<bool> stop{false};
    std::atomic<long> blocks{0};
    std::thread audio([&] { float b[512]; while (!stop) { cs_render(b, 256); ++blocks; } });
    double t[CS_FIELDS] = {};
    const auto end = std::chrono::steady_clock::now() + std::chrono::seconds(12);
    int n = 0;
    while (std::chrono::steady_clock::now() < end) {
        cs_pedals((n % 7) / 6.0, n % 5 == 0, n % 11 == 0);
        cs_command(n % (CS_CLEAR + 1), (n % 3) - 1);
        cs_telemetry(t);
        if (n % 40 == 0) cs_load((n / 40) % cs_engine_count());
        ++n;
        std::this_thread::sleep_for(std::chrono::milliseconds(3));
    }
    stop = true; audio.join(); cs_shutdown();
    std::printf("stress: %d commands, %ld audio blocks, rpm %.0f\n", n, blocks.load(), t[CS_RPM]);
}
