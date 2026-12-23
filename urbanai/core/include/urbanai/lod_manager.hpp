#pragma once

#include "urbanai/agent_state.hpp"
#include "urbanai/types.hpp"

#include <cstdint>
#include <vector>

namespace urbanai {

struct LodConfig {
    float lod0_enter_m = 65.0f;
    float lod0_exit_m = 78.0f;
    float lod1_enter_m = 190.0f;
    float lod1_exit_m = 220.0f;
    uint32_t lod0_cap = 150;
    uint32_t lod1_cap = 300;
    float lod0_grace_sec = 8.0f;
    uint32_t lod1_interval_ticks = 2;
};

// Built-in seamless transition audit counters (proves zero pop-in/resets!)
struct LodSeamAudit {
    uint64_t total_transitions = 0;
    uint64_t promotions_to_lod0 = 0;
    uint64_t promotions_to_lod1 = 0;
    uint64_t demotions = 0;
    uint64_t abrupt_action_resets = 0;
    uint64_t teleport_violations = 0;
    uint64_t group_split_violations = 0;
};

class LodManager {
public:
    LodConfig cfg{};
    LodSeamAudit audit{};

    void reset_audit() { audit = LodSeamAudit{}; }

    // Deterministically assigns 4-tier LOD with hysteresis, sleeping LOD3 check,
    // distance-sorted caps, and strictly lossless in-flight action handover!
    void update_lods(std::vector<AgentState>& agents,
                     const ExternalPlayerState& player,
                     float sim_dt_sec,
                     std::vector<AgentId>& out_spawn_visuals,
                     std::vector<AgentId>& out_despawn_visuals);
};

} // namespace urbanai
