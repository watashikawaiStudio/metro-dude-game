#include "urbanai/actions.hpp"

#include <algorithm>
#include <cmath>

namespace urbanai {

namespace {
bool is_travel_action(ActionType t) {
    return t == ActionType::Walk || t == ActionType::Run || t == ActionType::CrossCrosswalk ||
           t == ActionType::DriveVehicle || t == ActionType::RideBicycle ||
           t == ActionType::GroupWalk || t == ActionType::EvacuateHazard;
}

TransportMode action_mode(ActionType t, TransportMode fallback) {
    if (t == ActionType::DriveVehicle) return TransportMode::Car;
    if (t == ActionType::RideBicycle) return TransportMode::Bike;
    if (t == ActionType::RideTransit || t == ActionType::WaitForTransit) return TransportMode::Bus;
    if (t == ActionType::Walk || t == ActionType::Run || t == ActionType::CrossCrosswalk ||
        t == ActionType::GroupWalk || t == ActionType::EvacuateHazard) return TransportMode::Walk;
    return fallback;
}

void apply_affordance_effects(AgentState& a, const AffordanceObject& aff, float fraction) {
    a.needs.satiety += aff.need_effects.satiety * fraction;
    a.needs.energy += aff.need_effects.energy * fraction;
    a.needs.social += aff.need_effects.social * fraction;
    a.needs.leisure += aff.need_effects.leisure * fraction;
    a.needs.comfort += aff.need_effects.comfort * fraction;
    a.needs.safety += aff.need_effects.safety * fraction;
    a.needs.clamp_all();
}
} // namespace

bool start_action_step(AgentState& agent, const PlanStep& step, WorldModel& world,
                       const INavigationAdapter& nav, std::string& out_fail_reason) {
    // Release any previous venue slot before switching to a new venue
    if (agent.action.using_affordance_slot && agent.action.target_aff != kInvalidId &&
        agent.action.target_aff != step.target_aff) {
        world.release_slot(agent.action.target_aff, agent.id_data.id);
        agent.action.using_affordance_slot = false;
    }

    ActiveActionState st{};
    st.type = step.action;
    st.target_node = step.target_node;
    st.target_aff = step.target_aff;
    st.target_agent = step.target_agent;
    st.mode = action_mode(step.action, step.mode);
    st.duration_sec = std::max(1.0f, step.expected_duration_sec);
    st.interruptible = step.interruptible;
    st.param = step.param;

    // Pre-compute path for travel actions
    if (is_travel_action(step.action)) {
        NavPathResult pr;
        if (!nav.query_path(agent.current_node, step.target_node, st.mode, pr) || !pr.success) {
            out_fail_reason = "Unreachable node for mode " + std::string(to_string(st.mode));
            agent.nav_fail_flag = 1.0f;
            return false;
        }
        st.path = std::move(pr.nodes);
        st.path_index = 0;
        st.edge_progress = 0.0f;
        st.duration_sec = std::max(2.0f, pr.total_cost_sec);
        agent.current_mode = st.mode;
        if (st.mode == TransportMode::Car) agent.in_vehicle = true;
    } else if (step.action == ActionType::WaitForTransit) {
        st.riding_bus_route = step.param;
        st.duration_sec = std::max(30.0f, step.expected_duration_sec);
    } else if (step.action == ActionType::RideTransit) {
        st.riding_bus_route = step.param;
        st.alight_stop_node = step.target_node;
        st.boarded_bus = false;
        st.duration_sec = 420.0f; // finite safety timeout
    }

    // Reserve slot when starting an affordance-consuming action
    if (step.action == ActionType::EatAndShop || step.action == ActionType::StrollAndRest ||
        step.action == ActionType::SleepAtHome || step.action == ActionType::CommuteAndWork ||
        step.action == ActionType::TakeShelter || step.action == ActionType::ExploreNewPlace) {
        if (step.target_aff != kInvalidId) {
            const auto* aff = world.get_affordance(step.target_aff);
            if (!aff) {
                out_fail_reason = "Target affordance missing";
                return false;
            }
            if (!aff->is_open(world.clock.hour_of_day())) {
                agent.memory.record({world.clock.sim_time_sec, MemoryType::VenueClosed,
                                     kInvalidAgent, aff->id, 0.35f, -0.15f});
                out_fail_reason = "Venue closed: " + aff->name;
                return false;
            }
            if (world.reserve_slot(step.target_aff, agent.id_data.id, true)) {
                st.using_affordance_slot = true;
            }
        }
    }

    agent.action = std::move(st);
    return true;
}

ActionTickOutcome tick_action_step(AgentState& agent, float sim_dt_sec, WorldModel& world,
                                   const INavigationAdapter& nav,
                                   const std::vector<NeighborMotion>& lod0_neighbors,
                                   float queue_timeout_sec) {
    (void)nav;
    ActionTickOutcome out;
    auto& act = agent.action;
    act.elapsed_sec += sim_dt_sec;

    if (act.type == ActionType::None) {
        out.status = ActionStatus::Succeeded;
        out.completed_step = true;
        return out;
    }

    // 1. Travel Actions (Walk, Run, CrossCrosswalk, DriveVehicle, RideBicycle, GroupWalk, EvacuateHazard)
    if (is_travel_action(act.type)) {
        float spd = GraphNavigationAdapter::base_speed(act.mode);
        if (act.type == ActionType::Run) spd *= 1.85f;
        if (act.type == ActionType::EvacuateHazard) spd *= 2.05f;
        if (world.weather.is_raining() && (act.mode == TransportMode::Walk || act.mode == TransportMode::Bike)) {
            spd *= 0.88f;
        }
        if (act.mode == TransportMode::Car) {
            float cong = agent.district_id < world.districts.size() ? world.districts[agent.district_id].congestion : 0.2f;
            spd *= (1.0f - 0.35f * cong);
        }

        if (act.path.size() <= 1 || act.path_index + 1 >= act.path.size()) {
            const auto* n = world.get_node(act.target_node);
            if (n) { agent.pos = n->pos; agent.current_node = n->id; agent.district_id = n->district_id; }
            agent.vel = {0.0f, 0.0f};
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
            out.reached_venue = (act.target_aff != kInvalidId);
            out.anim_pose = AnimPose::Idle;
            return out;
        }

        NodeId from_n = act.path[act.path_index];
        NodeId to_n = act.path[act.path_index + 1];
        const auto* na = world.get_node(from_n);
        const auto* nb = world.get_node(to_n);
        const auto* edge = world.find_edge_between(from_n, to_n);

        if (!na || !nb || (edge && edge->blocked)) {
            out.status = ActionStatus::Failed;
            out.failed_step = true;
            out.note = "Path edge blocked dynamically";
            agent.vel = {0.0f, 0.0f};
            return out;
        }

        // Crosswalk signal check (Wait politely unless evacuating or impatient!)
        if (edge && edge->is_crosswalk && act.mode == TransportMode::Walk && act.type != ActionType::EvacuateHazard) {
            const auto* sig = world.get_signal(edge->signal_id);
            if (sig && !sig->ped_green && act.edge_progress < 0.05f && agent.id_data.personality.patience > 0.18f) {
                act.waiting_signal = true;
                act.wait_elapsed_sec += sim_dt_sec;
                agent.vel = {0.0f, 0.0f};
                out.anim_pose = (act.wait_elapsed_sec > 8.0f) ? AnimPose::PhoneLook : AnimPose::Idle;
                out.desired_speed = 0.0f;
                return out;
            }
        }
        act.waiting_signal = false;
        act.wait_elapsed_sec = 0.0f;

        float edge_len = std::max(1.0f, Vec2::dist(na->pos, nb->pos));
        Vec2 dir = (nb->pos - na->pos) * (1.0f / edge_len);
        Vec2 pref_vel = dir * spd;

        // Lightweight RVO local avoidance only for LOD0 pedestrians (zero overhead in LOD1/LOD2!)
        if (agent.lod == LodTier::LOD0_Active && act.mode == TransportMode::Walk && !lod0_neighbors.empty()) {
            Vec2 rvo = compute_rvo_velocity(agent.pos, pref_vel, spd, lod0_neighbors);
            out.desired_velocity = rvo;
            out.anim_pose = (act.type == ActionType::Run || act.type == ActionType::EvacuateHazard)
                                ? AnimPose::Run : AnimPose::Walk;
            // Advance along graph proportionally to forward component to prevent stalls
            float fwd_spd = std::max(spd * 0.45f, Vec2::dot(rvo, dir));
            spd = fwd_spd;
        } else {
            out.desired_velocity = pref_vel;
        }

        act.edge_progress += (spd * sim_dt_sec) / edge_len;
        if (act.edge_progress >= 1.0f) {
            act.edge_progress = 0.0f;
            act.path_index++;
            agent.current_node = to_n;
            agent.pos = nb->pos;
            agent.district_id = nb->district_id;
            if (act.path_index + 1 >= act.path.size()) {
                agent.vel = {0.0f, 0.0f};
                out.status = ActionStatus::Succeeded;
                out.completed_step = true;
                out.reached_venue = (act.target_aff != kInvalidId);
            }
        } else {
            agent.pos = na->pos + (nb->pos - na->pos) * act.edge_progress;
        }

        agent.vel = out.desired_velocity;
        agent.facing_rad = std::atan2(dir.y, dir.x);
        out.desired_speed = spd;
        if (act.mode == TransportMode::Car) out.anim_pose = AnimPose::Drive;
        else if (act.mode == TransportMode::Bike) out.anim_pose = AnimPose::RideBike;
        else if (act.type == ActionType::Run || act.type == ActionType::EvacuateHazard) out.anim_pose = AnimPose::Run;
        else out.anim_pose = AnimPose::Walk;

        // Mild physical exertion
        float exert = (act.type == ActionType::Run || act.type == ActionType::EvacuateHazard) ? 0.00018f : 0.00005f;
        agent.needs.energy = clamp01(agent.needs.energy - exert * sim_dt_sec);
        return out;
    }

    // 2. Building / Vehicle transitions
    if (act.type == ActionType::EnterBuilding) {
        out.anim_pose = AnimPose::Walk;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.indoor = true;
            out.entered_building = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::ExitBuilding) {
        out.anim_pose = AnimPose::Walk;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.indoor = false;
            out.exited_building = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::BoardVehicle) {
        out.anim_pose = AnimPose::Drive;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.in_vehicle = true;
            agent.current_mode = TransportMode::Car;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::AlightVehicle) {
        out.anim_pose = AnimPose::Idle;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.in_vehicle = false;
            agent.current_mode = TransportMode::Walk;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }

    // 3. Independent Public Transit (WaitForTransit & RideTransit)
    if (act.type == ActionType::WaitForTransit) {
        BusId bus_id = kInvalidId;
        if (world.has_bus_at_stop(agent.current_node, act.riding_bus_route, bus_id)) {
            act.riding_bus_id = bus_id;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
            out.note = "Boarded bus " + std::to_string(bus_id);
            return out;
        }
        act.wait_elapsed_sec += sim_dt_sec;
        out.anim_pose = (act.wait_elapsed_sec > 15.0f) ? AnimPose::PhoneLook : AnimPose::Idle;
        if (act.wait_elapsed_sec > queue_timeout_sec * 3.0f) {
            out.status = ActionStatus::Failed;
            out.failed_step = true;
            out.note = "Bus wait timeout; replanning";
        }
        return out;
    }
    if (act.type == ActionType::RideTransit) {
        out.anim_pose = AnimPose::Sit;
        agent.in_vehicle = true;
        const BusState* my_bus = nullptr;
        for (const auto& b : world.buses) {
            if (b.id == act.riding_bus_id || (act.riding_bus_id == kInvalidId && b.route_id == act.riding_bus_route)) {
                my_bus = &b;
                break;
            }
        }
        if (my_bus) {
            agent.pos = my_bus->pos;
            if (my_bus->at_stop() && my_bus->current_stop == act.alight_stop_node) {
                agent.current_node = act.alight_stop_node;
                agent.in_vehicle = false;
                agent.current_mode = TransportMode::Walk;
                out.status = ActionStatus::Succeeded;
                out.completed_step = true;
                return out;
            }
        }
        if (act.elapsed_sec >= act.duration_sec) {
            const auto* n = world.get_node(act.alight_stop_node);
            if (n) { agent.pos = n->pos; agent.current_node = n->id; }
            agent.in_vehicle = false;
            agent.current_mode = TransportMode::Walk;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }

    // 4. Affordance-backed activities (EatAndShop, StrollAndRest, CommuteAndWork, SleepAtHome, TakeShelter, ExploreNewPlace)
    if (act.type == ActionType::EatAndShop || act.type == ActionType::StrollAndRest ||
        act.type == ActionType::CommuteAndWork || act.type == ActionType::SleepAtHome ||
        act.type == ActionType::TakeShelter || act.type == ActionType::ExploreNewPlace) {
        AffordanceObject* aff = world.get_affordance_mut(act.target_aff);
        if (!aff) {
            out.status = ActionStatus::Failed;
            out.failed_step = true;
            out.note = "Affordance vanished";
            return out;
        }
        if (!aff->is_open(world.clock.hour_of_day()) && act.type != ActionType::SleepAtHome && act.type != ActionType::TakeShelter) {
            world.release_slot(aff->id, agent.id_data.id);
            act.using_affordance_slot = false;
            out.status = ActionStatus::Failed;
            out.failed_step = true;
            out.note = "Venue closed during visit";
            return out;
        }
        if (!act.using_affordance_slot) {
            if (world.reserve_slot(aff->id, agent.id_data.id, true)) {
                act.using_affordance_slot = true;
            } else {
                act.wait_elapsed_sec += sim_dt_sec;
                out.anim_pose = AnimPose::PhoneLook;
                if (act.wait_elapsed_sec > queue_timeout_sec * (0.6f + 0.8f * agent.id_data.personality.patience)) {
                    world.release_slot(aff->id, agent.id_data.id);
                    out.status = ActionStatus::Failed;
                    out.failed_step = true;
                    out.note = "Queue timeout; seeking alternative";
                }
                return out;
            }
        }

        float frac = std::min(1.0f, sim_dt_sec / std::max(1.0f, act.duration_sec));
        apply_affordance_effects(agent, *aff, frac);

        if (act.type == ActionType::SleepAtHome) out.anim_pose = AnimPose::Sleep;
        else if (act.type == ActionType::EatAndShop) out.anim_pose = AnimPose::ShopInteract;
        else if (act.type == ActionType::ExploreNewPlace) out.anim_pose = AnimPose::LookAround;
        else if (act.type == ActionType::StrollAndRest) out.anim_pose = (aff->type == AffordanceType::Bench) ? AnimPose::Sit : AnimPose::Idle;
        else if (act.type == ActionType::TakeShelter) out.anim_pose = AnimPose::Idle;
        else out.anim_pose = AnimPose::Idle;

        if (act.elapsed_sec >= act.duration_sec) {
            if (act.type == ActionType::ExploreNewPlace || aff->novelty_appeal >= 0.55f) {
                if (!agent.summary.has_visited(aff->id)) {
                    agent.summary.mark_visited(aff->id);
                    agent.memory.record({world.clock.sim_time_sec, MemoryType::VisitedNewPlace,
                                         kInvalidAgent, aff->id, 0.45f, 0.35f});
                    agent.emotion.shift(0.22f, 0.12f);
                    out.curiosity_visited = true;
                    out.visited_aff_id = aff->id;
                }
            }
            if (act.type == ActionType::EatAndShop) {
                agent.needs.satiety = clamp01(agent.needs.satiety + 0.12f);
                agent.emotion.shift(0.08f, 0.02f);
            }
            world.release_slot(aff->id, agent.id_data.id);
            act.using_affordance_slot = false;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }

    // 5. Phone / Communication / Crime Report / Social / Emergent Actions
    if (act.type == ActionType::CheckSmartphone || act.type == ActionType::SendTextMessage) {
        out.anim_pose = AnimPose::PhoneLook;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.needs.social = clamp01(agent.needs.social + 0.06f);
            out.phone_action_done = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::MakePhoneCall) {
        out.anim_pose = AnimPose::PhoneCall;
        if (act.elapsed_sec >= act.duration_sec) {
            agent.needs.social = clamp01(agent.needs.social + 0.14f);
            out.phone_action_done = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::ReportCrimeCall) {
        out.anim_pose = AnimPose::PhoneCall;
        if (act.elapsed_sec >= act.duration_sec) {
            out.crime_report_ready = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::ObserveEnvironment) {
        out.anim_pose = AnimPose::LookAround;
        agent.needs.leisure = clamp01(agent.needs.leisure + 0.0012f * sim_dt_sec);
        if (act.elapsed_sec >= act.duration_sec) {
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::Converse || act.type == ActionType::OfferHelp ||
        act.type == ActionType::Reconcile) {
        out.anim_pose = AnimPose::Talk;
        agent.needs.social = clamp01(agent.needs.social + 0.0028f * sim_dt_sec);
        if (act.elapsed_sec >= act.duration_sec) {
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::Argue) {
        out.anim_pose = AnimPose::PointWarn;
        if (act.elapsed_sec >= act.duration_sec) {
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::PickUpAndReturnItem) {
        out.anim_pose = AnimPose::Wave;
        if (act.elapsed_sec >= act.duration_sec) {
            out.returned_lost_item = true;
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }
    if (act.type == ActionType::WaitForCompanion) {
        out.anim_pose = AnimPose::LookAround;
        act.wait_elapsed_sec += sim_dt_sec;
        if (act.wait_elapsed_sec >= act.duration_sec) {
            out.status = ActionStatus::Failed;
            out.failed_step = true;
            out.note = "Companion wait timeout; sending reschedule text";
        }
        return out;
    }
    if (act.type == ActionType::DropItem || act.type == ActionType::AvoidObstacle) {
        out.anim_pose = AnimPose::Idle;
        if (act.elapsed_sec >= act.duration_sec) {
            out.status = ActionStatus::Succeeded;
            out.completed_step = true;
        }
        return out;
    }

    // Default fallback completion
    if (act.elapsed_sec >= act.duration_sec) {
        out.status = ActionStatus::Succeeded;
        out.completed_step = true;
    }
    return out;
}

} // namespace urbanai
