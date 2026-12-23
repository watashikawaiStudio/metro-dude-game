#pragma once

#include "urbanai/agent_state.hpp"
#include "urbanai/navigation.hpp"
#include "urbanai/world_model.hpp"

#include <vector>

namespace urbanai {

struct ActionTickOutcome {
    ActionStatus status = ActionStatus::Running;
    bool completed_step = false;
    bool failed_step = false;
    bool reached_venue = false;
    bool entered_building = false;
    bool exited_building = false;
    bool crime_report_ready = false;
    bool returned_lost_item = false;
    bool curiosity_visited = false;
    AffordanceId visited_aff_id = kInvalidId;
    bool phone_action_done = false;
    bool arrived_appointment = false;
    Vec2 desired_velocity{};
    float desired_speed = 0.0f;
    AnimPose anim_pose = AnimPose::Idle;
    std::string note;
};

// Initializes an ActiveActionState from a PlanStep, computing multi-modal graph path if needed
bool start_action_step(AgentState& agent, const PlanStep& step, WorldModel& world,
                       const INavigationAdapter& nav, std::string& out_fail_reason);

// Advances the currently running action by sim_dt_sec.
// Guarantees IDENTICAL logical progress across LOD0, LOD1, and LOD2!
ActionTickOutcome tick_action_step(AgentState& agent, float sim_dt_sec, WorldModel& world,
                                   const INavigationAdapter& nav,
                                   const std::vector<NeighborMotion>& lod0_neighbors,
                                   float queue_timeout_sec);

} // namespace urbanai
