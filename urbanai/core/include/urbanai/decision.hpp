#pragma once

#include "urbanai/agent_state.hpp"
#include "urbanai/navigation.hpp"
#include "urbanai/world_model.hpp"

#include <string>
#include <vector>

namespace urbanai {

struct DecisionConfig {
    float commitment_bonus = 0.14f;
    float replan_cooldown_sec = 4.0f;
    float curiosity_detour_threshold = 0.58f;
    int goap_max_depth = 6;
};

struct AppointmentContext {
    bool has_appointment = false;
    AppointmentId id = kInvalidId;
    AgentId partner_id = kInvalidAgent;
    AffordanceId venue_id = kInvalidId;
    NodeId venue_node = kInvalidId;
    double target_time_sec = 0.0;
    bool urgent_or_late = false;
};

struct GoalEvalInput {
    const AgentState& agent;
    const WorldModel& world;
    const AppointmentContext& appt;
    uint64_t world_seed = 42;
    DecisionConfig cfg{};
    const PerceptionSnapshot* perception_override = nullptr;
};

// L1 Utility Goal Evaluator: continuous response curves + hysteresis + full Why-Trace
GoalType evaluate_utility_goals(const GoalEvalInput& in, DecisionTrace& out_trace, bool& out_should_switch);

// L2 Lightweight Tactical Planner (HTN templates + Bounded-GOAP transport/fallback solver)
bool build_tactical_plan(const AgentState& agent, GoalType goal, const WorldModel& world,
                         const INavigationAdapter& nav, const AppointmentContext& appt,
                         const DecisionConfig& cfg, uint64_t world_seed,
                         std::vector<PlanStep>& out_steps, AffordanceId& out_target_aff,
                         std::string& out_reason);

// Select optimal transport mode using Bounded-GOAP cost (time, weather, lateness, ownership, habits)
TransportMode choose_transport_mode(const AgentState& agent, const WorldModel& world,
                                    const INavigationAdapter& nav, NodeId from_node, NodeId to_node,
                                    bool urgent_late, float& out_est_sec);

// Mid-route opportunistic curiosity detour check
AffordanceId check_curiosity_detour(const AgentState& agent, const WorldModel& world,
                                    const DecisionConfig& cfg, uint64_t world_seed);

} // namespace urbanai
