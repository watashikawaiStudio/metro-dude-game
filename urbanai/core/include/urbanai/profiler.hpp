#pragma once

#include <chrono>
#include <cstdint>

namespace urbanai {

struct TickProfile {
    double world_rhythm_us = 0.0;
    double spatial_grid_us = 0.0;
    double think_phase_us = 0.0;
    double commit_phase_us = 0.0;
    double social_events_us = 0.0;
    double lod_update_us = 0.0;
    double total_us = 0.0;

    uint32_t lod0_count = 0;
    uint32_t lod1_count = 0;
    uint32_t lod2_count = 0;
    uint32_t lod3_count = 0;
    uint32_t active_decisions = 0;
    uint32_t active_replans = 0;
};

class ScopedTimer {
public:
    explicit ScopedTimer(double& target_us)
        : target_(target_us), start_(std::chrono::steady_clock::now()) {}
    ~ScopedTimer() {
        auto end = std::chrono::steady_clock::now();
        target_ += std::chrono::duration<double, std::micro>(end - start_).count();
    }
private:
    double& target_;
    std::chrono::steady_clock::time_point start_;
};

} // namespace urbanai
