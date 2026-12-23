#pragma once

#include "urbanai/adapters.hpp"
#include "urbanai/identity.hpp"
#include "urbanai/types.hpp"

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace urbanai {

struct PerceivedHazard {
    HazardId id = kInvalidId;
    Vec2 pos{};
    float radius = 35.0f;
    CrimeSeverity severity = CrimeSeverity::Medium;
    std::string crime_tag;
};

struct PerceptionSnapshot {
    std::vector<AgentId> nearby_agents;
    AgentId nearest_friend = kInvalidAgent;
    AgentId nearest_rival = kInvalidAgent;
    AgentId nearest_stranger = kInvalidAgent;
    LostItemId visible_lost_item = kInvalidId;
    Vec2 lost_item_pos{};
    PerceivedHazard active_hazard{};
    bool sees_hazard = false;
    bool hears_hazard = false;
    bool sees_player = false;
    Vec2 player_pos{};
    std::string player_action_tag;
    float local_crowd_density = 0.0f;
};

struct ActiveActionState {
    ActionType type = ActionType::None;
    NodeId target_node = kInvalidId;
    AffordanceId target_aff = kInvalidId;
    AgentId target_agent = kInvalidAgent;
    TransportMode mode = TransportMode::Walk;
    float elapsed_sec = 0.0f;
    float duration_sec = 4.0f;
    bool interruptible = true;
    uint32_t param = 0;

    // Navigation progression preserved verbatim across ALL LOD transitions!
    std::vector<NodeId> path;
    uint32_t path_index = 0;
    float edge_progress = 0.0f;
    bool waiting_signal = false;
    float wait_elapsed_sec = 0.0f;
    BusRouteId riding_bus_route = kInvalidId;
    BusId riding_bus_id = kInvalidId;
    NodeId alight_stop_node = kInvalidId;
    bool boarded_bus = false;
    bool using_affordance_slot = false;
};

struct ActivePlanState {
    GoalType goal = GoalType::Idle;
    std::vector<PlanStep> steps;
    uint32_t step_index = 0;
    float goal_elapsed_sec = 0.0f;
    float replan_cooldown_sec = 0.0f;
    bool started_in_lower_lod = false;
};

// Full persistent + runtime agent state.
// Designed for compact footprint and lossless Save/Load + LOD handovers.
struct AgentState {
    AgentIdentity id_data{};
    Needs needs{};
    Emotion emotion{};
    MemoryRing memory{};
    LongTermSummary summary{};
    SocialTieList ties{};

    // Spatial & kinematics
    Vec2 pos{};
    Vec2 vel{};
    float facing_rad = 0.0f;
    NodeId current_node = 0;
    DistrictId district_id = 0;
    bool indoor = false;
    bool in_vehicle = false;
    TransportMode current_mode = TransportMode::Walk;
    AnimPose anim_pose = AnimPose::Idle;

    // LOD & continuity state
    LodTier lod = LodTier::LOD2_Abstract;
    LodTier prev_lod = LodTier::LOD2_Abstract;
    float lod0_grace_timer = 0.0f; // Suppresses new micro-events right after LOD0 promotion
    float lod1_accum_dt = 0.0f;
    float lod2_accum_dt = 0.0f;
    bool external_tactical_override = false; // True when UE5 combat AI controls police NPC
    bool visual_spawned = false;
    double last_dormant_eval_sec = 0.0;

    // Active goal/plan/action
    ActivePlanState plan{};
    ActiveActionState action{};
    ActionType last_completed_action = ActionType::None;
    float same_action_streak_sec = 0.0f;
    float last_event_sec = -1000.0f;
    uint32_t fail_streak = 0;

    // Social runtime links
    GroupId group_id = kInvalidId;
    AppointmentId active_appointment_id = kInvalidId;
    ConversationId conversation_id = kInvalidId;
    HazardId known_hazard_id = kInvalidId;
    bool hazard_reported = false;

    // Cooldowns & scheduling
    double next_phone_check_sec = 300.0;
    double last_social_sec = -300.0;
    double last_curiosity_sec = -600.0;
    float nav_fail_flag = 0.0f;
    bool carrying_lost_item = false;
    LostItemId carried_item_id = kInvalidId;
    AgentId lost_item_owner = kInvalidAgent;
    bool wrong_turn_active = false;
    float action_diversity_mask_hi = 0.0f; // Reserved

    // Last emitted decision trace
    DecisionTrace last_trace{};
    bool has_new_trace = false;

    // Transient per-tick perception (cleared & filled during Read/Think phase)
    PerceptionSnapshot perception{};
};

} // namespace urbanai
