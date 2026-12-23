#include "urbanai/decision.hpp"

#include <algorithm>
#include <array>
#include <cmath>

namespace urbanai {

namespace {

// Smooth nonlinear response curve: low need => high urgency
inline float need_urgency(float satisfaction, float exponent = 1.6f) {
    float deficit = clamp01(1.0f - satisfaction);
    return std::pow(deficit, exponent);
}

inline void push_candidate(std::array<GoalScoreBreakdown, 16>& list, size_t& count, const GoalScoreBreakdown& b) {
    if (count < list.size()) list[count++] = b;
}

bool is_work_hour(const AgentIdentity& id, float hour, bool weekend) {
    if (weekend && (id.role == AgentRole::Commuter || id.role == AgentRole::Student || id.role == AgentRole::Citizen)) {
        return false;
    }
    if (id.role == AgentRole::Retiree || id.role == AgentRole::Tourist) return false;
    float s = id.habits.work_start_hour;
    float e = id.habits.work_end_hour;
    if (s < e) return hour >= s && hour < e;
    return hour >= s || hour < e;
}

bool is_sleep_hour(const AgentIdentity& id, float hour) {
    float sh = id.habits.sleep_hour;
    float wh = id.habits.wake_hour;
    if (sh > wh) return hour >= sh || hour < wh;
    return hour >= sh && hour < wh;
}

} // namespace

GoalType evaluate_utility_goals(const GoalEvalInput& in, DecisionTrace& out_trace, bool& out_should_switch) {
    const auto& a = in.agent;
    const auto& perc = in.perception_override ? *in.perception_override : a.perception;
    const auto& p = a.id_data.personality;
    const auto& n = a.needs;
    const auto& w = in.world;
    const float hour = w.clock.hour_of_day();
    const bool weekend = w.clock.is_weekend();
    const bool raining = w.weather.is_raining();
    const bool has_hazard = perc.sees_hazard || perc.hears_hazard;

    SplitMix64 rng(SplitMix64::for_agent_tick(in.world_seed, a.id_data.id, w.clock.tick, 101));

    out_trace = DecisionTrace{};
    out_trace.timestamp_sec = w.clock.sim_time_sec;
    out_trace.tick = w.clock.tick;
    out_trace.agent_id = a.id_data.id;
    out_trace.lod = a.lod;
    out_trace.previous_goal = a.plan.goal;

    std::array<GoalScoreBreakdown, 16> cands{};
    size_t cand_count = 0;

    auto commit = [&](GoalType g) -> float {
        return (a.plan.goal == g && !a.plan.steps.empty()) ? in.cfg.commitment_bonus : 0.0f;
    };

    // 1. EvacuateHazard (preempts daily life immediately if threat perceived!)
    if (has_hazard) {
        GoalScoreBreakdown b;
        b.goal = GoalType::EvacuateHazard;
        b.need_score = 0.85f + (1.0f - n.safety) * 0.6f;
        b.personality_score = 0.35f * p.neuroticism + 0.30f * (1.0f - p.bravery);
        if (a.id_data.role == AgentRole::PolicePatrol) b.personality_score *= 0.25f;
        b.env_score = 0.45f * (perc.sees_hazard ? 1.0f : 0.6f);
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.env_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 2. ReportCrime (once away from immediate visual threat or brave witness)
    if (a.known_hazard_id != kInvalidId && !a.hazard_reported) {
        GoalScoreBreakdown b;
        b.goal = GoalType::ReportCrime;
        b.need_score = 0.62f;
        b.personality_score = 0.55f * p.bravery + 0.35f * p.conscientiousness;
        if (a.id_data.role == AgentRole::PolicePatrol) b.personality_score += 0.65f;
        b.env_score = perc.sees_hazard ? (p.bravery > 0.65f ? 0.55f : -0.35f) : 0.72f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.env_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 3. ReturnLostItem (emergent altruistic task)
    if (a.carrying_lost_item || perc.visible_lost_item != kInvalidId) {
        GoalScoreBreakdown b;
        b.goal = GoalType::ReturnLostItem;
        b.need_score = 0.30f;
        b.personality_score = 0.55f * p.agreeableness + 0.30f * p.conscientiousness;
        b.social_score = a.carrying_lost_item ? 0.70f : 0.25f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.social_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 4. TakeShelterRain (environmental weather response)
    if (raining && !a.indoor) {
        const auto* cur_aff = w.get_affordance(a.action.target_aff);
        bool already_sheltered = cur_aff && cur_aff->sheltered;
        if (!already_sheltered) {
            GoalScoreBreakdown b;
            b.goal = GoalType::TakeShelterRain;
            b.need_score = need_urgency(n.comfort, 1.3f) * 0.6f;
            b.personality_score = 0.28f * p.neuroticism + 0.15f * (1.0f - p.openness);
            b.env_score = 0.55f * w.weather.intensity;
            b.commitment_bonus = commit(b.goal);
            b.total = b.need_score + b.personality_score + b.env_score + b.commitment_bonus;
            push_candidate(cands, cand_count, b);
        }
    }

    // 5. KeepAppointment (high priority social commitment)
    if (in.appt.has_appointment) {
        double time_to = in.appt.target_time_sec - w.clock.sim_time_sec;
        if (time_to < 1800.0 && time_to > -600.0) {
            GoalScoreBreakdown b;
            b.goal = GoalType::KeepAppointment;
            b.schedule_score = in.appt.urgent_or_late ? 0.92f : 0.72f;
            b.personality_score = 0.32f * p.conscientiousness + 0.18f * p.agreeableness;
            b.social_score = 0.25f;
            if (const auto* t = a.ties.find(in.appt.partner_id)) {
                b.social_score += 0.22f * clamp01(t->familiarity + t->affinity * 0.4f);
            }
            b.commitment_bonus = commit(b.goal);
            b.total = b.schedule_score + b.personality_score + b.social_score + b.commitment_bonus;
            push_candidate(cands, cand_count, b);
        }
    }

    // 6. Sleep (circadian + low energy)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Sleep;
        bool sleep_win = is_sleep_hour(a.id_data, hour);
        b.need_score = need_urgency(n.energy, 1.8f) * 1.15f;
        b.schedule_score = sleep_win ? 0.52f : 0.0f;
        b.personality_score = (1.0f - p.extraversion) * 0.06f + p.conscientiousness * 0.05f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.schedule_score + b.personality_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 7. Work / Commute / Patrol
    if (is_work_hour(a.id_data, hour, weekend)) {
        GoalScoreBreakdown b;
        b.goal = (a.id_data.role == AgentRole::PolicePatrol) ? GoalType::Patrol : GoalType::Work;
        b.schedule_score = 0.60f + 0.26f * p.conscientiousness;
        b.personality_score = 0.14f * (1.0f - p.openness) + 0.08f * p.conscientiousness;
        b.need_score = n.energy > 0.18f ? 0.08f : -0.40f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.schedule_score + b.personality_score + b.need_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 8. Eat (satiety deficit + meal windows)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Eat;
        bool meal_time = (hour >= 7.0f && hour <= 9.0f) || (hour >= 11.8f && hour <= 13.8f) || (hour >= 18.0f && hour <= 20.5f);
        b.need_score = need_urgency(n.satiety, 1.45f) * 1.15f;
        b.schedule_score = meal_time ? 0.22f : 0.0f;
        b.personality_score = a.id_data.habits.coffee_drinker ? 0.08f : 0.0f;
        b.env_score = raining ? 0.08f : 0.0f; // Prefer indoor cafe/diner in rain
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.schedule_score + b.personality_score + b.env_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 9. Socialize (extraversion + social deficit + nearby friend!)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Socialize;
        b.need_score = need_urgency(n.social, 1.4f) * 0.88f;
        b.personality_score = 0.42f * p.extraversion + 0.14f * p.agreeableness - 0.16f * (1.0f - p.extraversion);
        if (perc.nearest_friend != kInvalidAgent) {
            b.social_score = 0.34f;
            b.memory_score = a.memory.agent_bias(perc.nearest_friend) * 0.25f;
        }
        b.schedule_score = is_work_hour(a.id_data, hour, weekend) ? -0.25f : 0.10f;
        if (w.clock.sim_time_sec - a.last_social_sec < 180.0) b.schedule_score -= 0.22f; // anti-spam cooldown
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.social_score + b.memory_score + b.schedule_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 10. Shop
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Shop;
        bool open_window = hour >= 9.0f && hour < 21.5f;
        b.need_score = open_window ? (need_urgency(n.leisure, 1.5f) * 0.42f + need_urgency(n.satiety, 1.8f) * 0.22f) : -0.5f;
        b.personality_score = (a.id_data.interests_mask & (kIntShopping | kIntFashion)) ? 0.24f : 0.04f;
        b.env_score = raining ? 0.14f : 0.0f;
        b.schedule_score = weekend ? 0.14f : 0.0f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.env_score + b.schedule_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 11. ExploreCuriosity (driven strongly by openness + novelty + leisure + spare time!)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::ExploreCuriosity;
        bool free_time = !is_work_hour(a.id_data, hour, weekend) && !is_sleep_hour(a.id_data, hour);
        b.need_score = free_time ? need_urgency(n.leisure, 1.25f) * 0.56f : -0.18f;
        b.curiosity_score = 0.55f * p.openness + 0.18f * (1.0f - p.conscientiousness);
        if (a.id_data.role == AgentRole::Tourist) b.curiosity_score += 0.28f;
        if (w.clock.sim_time_sec - a.last_curiosity_sec < 300.0) b.curiosity_score -= 0.25f;
        b.env_score = raining ? -0.35f : (w.weather.current == WeatherType::Clear ? 0.14f : 0.0f);
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.curiosity_score + b.env_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 12. Stroll (beach, park, plaza)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Stroll;
        b.need_score = need_urgency(n.leisure, 1.4f) * 0.52f;
        b.personality_score = (a.id_data.interests_mask & (kIntOcean | kIntNature | kIntScenic)) ? 0.22f : 0.08f;
        b.env_score = raining ? -0.38f : 0.12f;
        b.schedule_score = weekend ? 0.15f : 0.0f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.env_score + b.schedule_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 13. Rest (bench / park / home when tired or low comfort)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::Rest;
        b.need_score = need_urgency(n.energy, 1.5f) * 0.62f + need_urgency(n.comfort, 1.5f) * 0.25f;
        b.personality_score = (1.0f - p.extraversion) * 0.14f + 0.05f * p.patience;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.personality_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // 14. ObserveEnvironment (quick mindful stop when weather/place interesting)
    {
        GoalScoreBreakdown b;
        b.goal = GoalType::ObserveEnvironment;
        b.need_score = 0.12f;
        b.curiosity_score = 0.26f * p.openness + ((a.id_data.interests_mask & (kIntPhoto | kIntScenic)) ? 0.18f : 0.0f);
        b.env_score = raining ? -0.25f : 0.06f;
        b.commitment_bonus = commit(b.goal);
        b.total = b.need_score + b.curiosity_score + b.env_score + b.commitment_bonus;
        push_candidate(cands, cand_count, b);
    }

    // Subtle deterministic tie-breaker jitter so identical states break cleanly per agent
    for (size_t i = 0; i < cand_count; ++i) {
        cands[i].total += rng.range(-0.025f, 0.025f);
    }

    std::sort(cands.begin(), cands.begin() + static_cast<ptrdiff_t>(cand_count),
              [](const GoalScoreBreakdown& x, const GoalScoreBreakdown& y) {
        if (std::abs(x.total - y.total) > 1e-6f) return x.total > y.total;
        return static_cast<uint8_t>(x.goal) < static_cast<uint8_t>(y.goal);
    });

    out_trace.candidate_count = static_cast<uint8_t>(std::min<size_t>(4, cand_count));
    for (uint8_t i = 0; i < out_trace.candidate_count; ++i) {
        out_trace.top_candidates[i] = cands[i];
    }

    GoalType winner = (cand_count == 0) ? GoalType::Stroll : cands[0].goal;
    out_trace.chosen_goal = winner;

    // Anti-thrashing hysteresis: only switch if new goal clearly beats current OR plan finished OR urgent preemption
    bool urgent_preempt = (winner == GoalType::EvacuateHazard || winner == GoalType::ReportCrime || winner == GoalType::TakeShelterRain);
    bool plan_done = a.plan.steps.empty() || a.plan.step_index >= a.plan.steps.size();
    if (plan_done || (urgent_preempt && winner != a.plan.goal)) {
        out_should_switch = true;
    } else if (winner != a.plan.goal) {
        float cur_score = 0.0f;
        for (size_t i = 0; i < cand_count; ++i) {
            if (cands[i].goal == a.plan.goal) { cur_score = cands[i].total; break; }
        }
        out_should_switch = (cands[0].total > cur_score + 0.06f) && (a.plan.replan_cooldown_sec <= 0.0f);
    } else {
        out_should_switch = false;
    }

    if (winner == GoalType::EvacuateHazard) out_trace.reason = "Perceived nearby hazard/crime threat";
    else if (winner == GoalType::ReportCrime) out_trace.reason = "Witnessed hazard; calling emergency services";
    else if (winner == GoalType::ReturnLostItem) out_trace.reason = "Returning dropped item to owner";
    else if (winner == GoalType::TakeShelterRain) out_trace.reason = "Weather shifted to rain; seeking shelter";
    else if (winner == GoalType::KeepAppointment) out_trace.reason = "Upcoming/urgent social appointment";
    else if (winner == GoalType::Sleep) out_trace.reason = "Circadian sleep window / low energy";
    else if (winner == GoalType::Work || winner == GoalType::Patrol) out_trace.reason = "Scheduled work/patrol shift";
    else if (winner == GoalType::Eat) out_trace.reason = "Hunger deficit / meal window";
    else if (winner == GoalType::Socialize) out_trace.reason = "Social need & extraversion/friend proximity";
    else if (winner == GoalType::ExploreCuriosity) out_trace.reason = "High openness & novelty drive";
    else if (winner == GoalType::Shop) out_trace.reason = "Leisure/shopping interest while stores open";
    else if (winner == GoalType::Rest) out_trace.reason = "Fatigue/comfort recovery";
    else out_trace.reason = "Scenic stroll / environment appreciation";

    return winner;
}

TransportMode choose_transport_mode(const AgentState& agent, const WorldModel& world,
                                    const INavigationAdapter& nav, NodeId from_node, NodeId to_node,
                                    bool urgent_late, float& out_est_sec) {
    out_est_sec = 0.0f;
    if (from_node == to_node) return TransportMode::Walk;

    const auto* na = world.get_node(from_node);
    const auto* nb = world.get_node(to_node);
    float straight = (na && nb) ? Vec2::dist(na->pos, nb->pos) : 100.0f;
    bool raining = world.weather.is_raining();
    const auto& h = agent.id_data.habits;

    struct ModeCandidate {
        TransportMode mode;
        float cost;
        float est_sec;
    };
    std::vector<ModeCandidate> options;

    auto eval_mode = [&](TransportMode m, float extra_cost) {
        NavPathResult res;
        if (!nav.query_path(from_node, to_node, m, res) || !res.success) return;
        float c = res.total_cost_sec + extra_cost;
        if (urgent_late) c *= 0.65f;
        options.push_back({m, c, res.total_cost_sec});
    };

    float walk_pen = raining ? 45.0f : (h.likes_walking && straight < 220.0f ? -18.0f : 0.0f);
    eval_mode(TransportMode::Walk, walk_pen);

    if (agent.id_data.has_bike && straight > 120.0f) {
        eval_mode(TransportMode::Bike, raining ? 55.0f : -12.0f);
    }
    if (agent.id_data.has_car && straight > 200.0f) {
        eval_mode(TransportMode::Car, 18.0f + (raining ? -25.0f : 0.0f)); // parking overhead
    }
    if (straight > 220.0f) {
        eval_mode(TransportMode::Bus, h.prefers_transit ? -22.0f : 12.0f);
    }

    if (options.empty()) {
        out_est_sec = straight / 1.45f;
        return TransportMode::Walk;
    }

    std::sort(options.begin(), options.end(), [](const ModeCandidate& a, const ModeCandidate& b) {
        if (std::abs(a.cost - b.cost) > 1e-4f) return a.cost < b.cost;
        return static_cast<uint8_t>(a.mode) < static_cast<uint8_t>(b.mode);
    });
    out_est_sec = options[0].est_sec;
    return options[0].mode;
}

namespace {
void append_travel_steps(std::vector<PlanStep>& steps, const AgentState&,
                         NodeId from_node, NodeId to_node, AffordanceId dest_aff,
                         TransportMode mode, bool urgent_late,
                         const WorldModel& world, const INavigationAdapter& nav) {
    if (from_node == to_node) return;

    if (mode == TransportMode::Car) {
        steps.push_back({ActionType::BoardVehicle, from_node, kInvalidId, kInvalidAgent, TransportMode::Car, 4.0f, true, 0});
        steps.push_back({ActionType::DriveVehicle, to_node, dest_aff, kInvalidAgent, TransportMode::Car, 20.0f, true, 0});
        steps.push_back({ActionType::AlightVehicle, to_node, dest_aff, kInvalidAgent, TransportMode::Walk, 3.0f, true, 0});
    } else if (mode == TransportMode::Bike) {
        steps.push_back({ActionType::RideBicycle, to_node, dest_aff, kInvalidAgent, TransportMode::Bike, 15.0f, true, 0});
    } else if (mode == TransportMode::Bus) {
        NavPathResult tr;
        if (nav.query_path(from_node, to_node, TransportMode::Bus, tr) && tr.success &&
            tr.board_stop_node != kInvalidId && tr.alight_stop_node != kInvalidId) {
            if (tr.board_stop_node != from_node) {
                steps.push_back({urgent_late ? ActionType::Run : ActionType::Walk,
                                 tr.board_stop_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 12.0f, true, 0});
            }
            steps.push_back({ActionType::WaitForTransit, tr.board_stop_node, kInvalidId, kInvalidAgent, TransportMode::Bus, 90.0f, true, tr.bus_route_id});
            steps.push_back({ActionType::RideTransit, tr.alight_stop_node, kInvalidId, kInvalidAgent, TransportMode::Bus, 40.0f, false, tr.bus_route_id});
            if (tr.alight_stop_node != to_node) {
                steps.push_back({urgent_late ? ActionType::Run : ActionType::Walk,
                                 to_node, dest_aff, kInvalidAgent, TransportMode::Walk, 12.0f, true, 0});
            }
            return;
        }
        // Fallback cleanly to walk if transit route unavailable
        steps.push_back({urgent_late ? ActionType::Run : ActionType::Walk,
                         to_node, dest_aff, kInvalidAgent, TransportMode::Walk, 20.0f, true, 0});
    } else {
        // Check if route passes through a crosswalk for realistic signal step metadata
        const auto* e = world.find_edge_between(from_node, to_node);
        ActionType move_act = urgent_late ? ActionType::Run : (e && e->is_crosswalk ? ActionType::CrossCrosswalk : ActionType::Walk);
        steps.push_back({move_act, to_node, dest_aff, kInvalidAgent, TransportMode::Walk, 20.0f, true, 0});
    }
}
} // namespace

bool build_tactical_plan(const AgentState& agent, GoalType goal, const WorldModel& world,
                         const INavigationAdapter& nav, const AppointmentContext& appt,
                         const DecisionConfig& cfg, uint64_t world_seed,
                         std::vector<PlanStep>& out_steps, AffordanceId& out_target_aff,
                         std::string& out_reason) {
    (void)cfg;
    out_steps.clear();
    out_target_aff = kInvalidId;
    const float hour = world.clock.hour_of_day();
    const bool rain = world.weather.is_raining();
    const auto& p = agent.id_data.personality;
    SplitMix64 rng(SplitMix64::for_agent_tick(world_seed, agent.id_data.id, world.clock.tick, 202));

    auto exit_indoor_if_needed = [&]() {
        if (agent.indoor) {
            out_steps.push_back({ActionType::ExitBuilding, agent.current_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 2.5f, true, 0});
        }
    };

    switch (goal) {
        case GoalType::EvacuateHazard: {
            // Pick furthest open node/shelter away from hazard location
            NodeId safe_node = agent.current_node;
            float best_d = -1.0f;
            Vec2 hpos = agent.perception.active_hazard.pos;
            for (const auto& n : world.nodes) {
                float d = Vec2::dist(n.pos, hpos);
                if (d > best_d && d < 320.0f) { best_d = d; safe_node = n.id; }
            }
            out_steps.push_back({ActionType::EvacuateHazard, safe_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 18.0f, false, 0});
            if (agent.known_hazard_id != kInvalidId && !agent.hazard_reported && p.bravery > 0.32f) {
                out_steps.push_back({ActionType::ReportCrimeCall, safe_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 6.0f, true, 0});
            }
            out_reason = "Evacuating danger zone";
            return true;
        }
        case GoalType::ReportCrime: {
            out_steps.push_back({ActionType::ReportCrimeCall, agent.current_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 6.0f, true, 0});
            out_reason = "Calling emergency services";
            return true;
        }
        case GoalType::ReturnLostItem: {
            if (!agent.carrying_lost_item && agent.perception.visible_lost_item != kInvalidId) {
                out_steps.push_back({ActionType::PickUpAndReturnItem, agent.current_node, kInvalidId, agent.lost_item_owner, TransportMode::Walk, 8.0f, true, agent.perception.visible_lost_item});
            } else {
                out_steps.push_back({ActionType::PickUpAndReturnItem, agent.current_node, kInvalidId, agent.lost_item_owner, TransportMode::Walk, 10.0f, true, agent.carried_item_id});
            }
            out_reason = "Returning lost item";
            return true;
        }
        case GoalType::TakeShelterRain: {
            AffordanceId sh = world.find_best_shelter(agent.pos, hour);
            const auto* aff = world.get_affordance(sh);
            if (!aff) return false;
            out_target_aff = sh;
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, sh, TransportMode::Walk, true, world, nav);
            if (aff->indoor) out_steps.push_back({ActionType::EnterBuilding, aff->node_id, sh, kInvalidAgent, TransportMode::Walk, 2.0f, true, 0});
            out_steps.push_back({ActionType::TakeShelter, aff->node_id, sh, kInvalidAgent, TransportMode::Walk, rng.range(120.0f, 360.0f), true, 0});
            out_reason = "Taking shelter from rain at " + aff->name;
            return true;
        }
        case GoalType::Sleep: {
            AffordanceId home = agent.id_data.home_affordance;
            const auto* aff = world.get_affordance(home);
            if (!aff) return false;
            out_target_aff = home;
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, false, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, home, m, false, world, nav);
            out_steps.push_back({ActionType::EnterBuilding, aff->node_id, home, kInvalidAgent, TransportMode::Walk, 2.5f, true, 0});
            out_steps.push_back({ActionType::SleepAtHome, aff->node_id, home, kInvalidAgent, TransportMode::Walk, 3600.0f * rng.range(5.5f, 7.5f), true, 0});
            out_reason = "Heading home to sleep";
            return true;
        }
        case GoalType::Work: {
            AffordanceId wp = agent.id_data.work_affordance;
            const auto* aff = world.get_affordance(wp);
            if (!aff || !aff->is_open(hour)) return false;
            out_target_aff = wp;
            exit_indoor_if_needed();
            bool late = (hour > agent.id_data.habits.work_start_hour + 0.05f && agent.current_node != aff->node_id);
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, late, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, wp, m, late, world, nav);
            out_steps.push_back({ActionType::EnterBuilding, aff->node_id, wp, kInvalidAgent, TransportMode::Walk, 2.5f, true, 0});
            out_steps.push_back({ActionType::CommuteAndWork, aff->node_id, wp, kInvalidAgent, TransportMode::Walk, rng.range(1200.0f, 3600.0f), true, 0});
            out_reason = "Working at " + aff->name + " via " + to_string(m);
            return true;
        }
        case GoalType::Patrol: {
            if (world.nodes.empty()) return false;
            NodeId target = world.nodes[rng.range_u32(0, static_cast<uint32_t>(world.nodes.size() - 1))].id;
            exit_indoor_if_needed();
            append_travel_steps(out_steps, agent, agent.current_node, target, kInvalidId, TransportMode::Walk, false, world, nav);
            out_steps.push_back({ActionType::ObserveEnvironment, target, kInvalidId, kInvalidAgent, TransportMode::Walk, rng.range(25.0f, 60.0f), true, 0});
            out_reason = "Routine police patrol";
            return true;
        }
        case GoalType::KeepAppointment: {
            const auto* aff = world.get_affordance(appt.venue_id);
            if (!aff) return false;
            out_target_aff = appt.venue_id;
            exit_indoor_if_needed();
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, appt.urgent_or_late, est);
            if (appt.urgent_or_late) {
                out_steps.push_back({ActionType::SendTextMessage, agent.current_node, kInvalidId, appt.partner_id, TransportMode::Walk, 3.0f, true, 1});
            }
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, appt.venue_id, m, appt.urgent_or_late, world, nav);
            out_steps.push_back({ActionType::WaitForCompanion, aff->node_id, appt.venue_id, appt.partner_id, TransportMode::Walk, 180.0f, true, appt.id});
            out_reason = "Traveling to appointment at " + aff->name;
            return true;
        }
        case GoalType::Eat: {
            AffordanceType first_t = agent.id_data.habits.coffee_drinker && rng.next_float() < 0.5f
                ? AffordanceType::Cafe : AffordanceType::Restaurant;
            AffordanceId dest = world.find_best_affordance(first_t, agent.pos, hour, agent.id_data.interests_mask,
                                                           agent.memory, agent.summary, rain, false);
            if (dest == kInvalidId) {
                dest = world.find_best_affordance(first_t == AffordanceType::Cafe ? AffordanceType::Restaurant : AffordanceType::Cafe,
                                                  agent.pos, hour, agent.id_data.interests_mask, agent.memory, agent.summary, rain, false);
            }
            if (dest == kInvalidId) {
                dest = world.find_best_affordance(AffordanceType::Shop, agent.pos, hour, agent.id_data.interests_mask,
                                                  agent.memory, agent.summary, rain, false);
            }
            const auto* aff = world.get_affordance(dest);
            if (!aff) return false;
            out_target_aff = dest;
            exit_indoor_if_needed();
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, false, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, dest, m, false, world, nav);
            if (aff->indoor) out_steps.push_back({ActionType::EnterBuilding, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, 2.0f, true, 0});
            out_steps.push_back({ActionType::EatAndShop, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(180.0f, 480.0f), true, 0});
            out_reason = "Eating at " + aff->name + " via " + to_string(m);
            return true;
        }
        case GoalType::Shop: {
            AffordanceId dest = world.find_best_affordance(AffordanceType::Shop, agent.pos, hour,
                                                           agent.id_data.interests_mask, agent.memory, agent.summary, rain, false);
            const auto* aff = world.get_affordance(dest);
            if (!aff) return false;
            out_target_aff = dest;
            exit_indoor_if_needed();
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, false, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, dest, m, false, world, nav);
            if (aff->indoor) out_steps.push_back({ActionType::EnterBuilding, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, 2.0f, true, 0});
            out_steps.push_back({ActionType::EatAndShop, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(240.0f, 600.0f), true, 1});
            out_reason = "Shopping at " + aff->name;
            return true;
        }
        case GoalType::Socialize: {
            if (agent.perception.nearest_friend != kInvalidAgent) {
                out_steps.push_back({ActionType::Converse, agent.current_node, kInvalidId, agent.perception.nearest_friend, TransportMode::Walk, rng.range(45.0f, 120.0f), true, 0});
                out_reason = "Chatting with nearby friend";
                return true;
            }
            if (agent.ties.count > 0 && rng.next_float() < 0.45f) {
                AgentId friend_id = agent.ties.ties[rng.range_u32(0, agent.ties.count - 1)].target_id;
                out_steps.push_back({rng.next_float() < 0.5f ? ActionType::MakePhoneCall : ActionType::SendTextMessage,
                                     agent.current_node, kInvalidId, friend_id, TransportMode::Walk, rng.range(18.0f, 55.0f), true, 0});
                out_reason = "Messaging/calling acquaintance";
                return true;
            }
            AffordanceId dest = world.find_best_affordance(AffordanceType::Plaza, agent.pos, hour,
                                                           agent.id_data.interests_mask, agent.memory, agent.summary, rain, false);
            if (dest == kInvalidId) dest = world.find_best_affordance(AffordanceType::Cafe, agent.pos, hour, agent.id_data.interests_mask, agent.memory, agent.summary, rain, false);
            const auto* aff = world.get_affordance(dest);
            if (!aff) return false;
            out_target_aff = dest;
            exit_indoor_if_needed();
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, false, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, dest, m, false, world, nav);
            out_steps.push_back({ActionType::StrollAndRest, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(90.0f, 240.0f), true, 0});
            out_reason = "Visiting social spot " + aff->name;
            return true;
        }
        case GoalType::ExploreCuriosity: {
            static constexpr AffordanceType kNovelTypes[] = {
                AffordanceType::Overlook, AffordanceType::BeachZone, AffordanceType::ParkZone,
                AffordanceType::Library, AffordanceType::Plaza, AffordanceType::Gym
            };
            AffordanceId best = kInvalidId;
            float best_score = -1e9f;
            for (AffordanceType t : kNovelTypes) {
                AffordanceId cand = world.find_best_affordance(t, agent.pos, hour, agent.id_data.interests_mask,
                                                               agent.memory, agent.summary, rain, true);
                const auto* aff = world.get_affordance(cand);
                if (!aff) continue;
                float sc = aff->novelty_appeal + (agent.summary.has_visited(aff->id) ? -0.35f : 0.45f) + rng.range(0.0f, 0.25f);
                if (rain && !aff->indoor) sc -= 0.4f;
                if (sc > best_score) { best_score = sc; best = cand; }
            }
            const auto* aff = world.get_affordance(best);
            if (!aff) return false;
            out_target_aff = best;
            exit_indoor_if_needed();
            float est = 0.0f;
            TransportMode m = choose_transport_mode(agent, world, nav, agent.current_node, aff->node_id, false, est);
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, best, m, false, world, nav);
            if (aff->indoor) out_steps.push_back({ActionType::EnterBuilding, aff->node_id, best, kInvalidAgent, TransportMode::Walk, 2.0f, true, 0});
            out_steps.push_back({ActionType::ExploreNewPlace, aff->node_id, best, kInvalidAgent, TransportMode::Walk, rng.range(180.0f, 420.0f), true, 0});
            out_reason = "Curiosity exploration to " + aff->name;
            return true;
        }
        case GoalType::Stroll: {
            AffordanceType t = (agent.id_data.interests_mask & kIntOcean) ? AffordanceType::BeachZone
                             : (rng.next_float() < 0.5f ? AffordanceType::ParkZone : AffordanceType::Plaza);
            AffordanceId dest = world.find_best_affordance(t, agent.pos, hour, agent.id_data.interests_mask,
                                                           agent.memory, agent.summary, rain, false);
            const auto* aff = world.get_affordance(dest);
            if (!aff) return false;
            out_target_aff = dest;
            exit_indoor_if_needed();
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, dest, TransportMode::Walk, false, world, nav);
            out_steps.push_back({ActionType::StrollAndRest, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(150.0f, 360.0f), true, 0});
            out_reason = "Leisurely stroll to " + aff->name;
            return true;
        }
        case GoalType::Rest: {
            AffordanceId dest = world.find_best_affordance(AffordanceType::Bench, agent.pos, hour,
                                                           agent.id_data.interests_mask, agent.memory, agent.summary, rain, false);
            if (dest == kInvalidId) dest = agent.id_data.home_affordance;
            const auto* aff = world.get_affordance(dest);
            if (!aff) return false;
            out_target_aff = dest;
            exit_indoor_if_needed();
            append_travel_steps(out_steps, agent, agent.current_node, aff->node_id, dest, TransportMode::Walk, false, world, nav);
            out_steps.push_back({ActionType::StrollAndRest, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(120.0f, 300.0f), true, 2});
            if (rng.next_float() < 0.45f) {
                out_steps.push_back({ActionType::CheckSmartphone, aff->node_id, dest, kInvalidAgent, TransportMode::Walk, rng.range(20.0f, 50.0f), true, 0});
            }
            out_reason = "Resting at " + aff->name;
            return true;
        }
        case GoalType::ObserveEnvironment:
        default: {
            out_steps.push_back({ActionType::ObserveEnvironment, agent.current_node, kInvalidId, kInvalidAgent, TransportMode::Walk, rng.range(35.0f, 90.0f), true, 0});
            out_reason = "Observing surroundings";
            return true;
        }
    }
}

AffordanceId check_curiosity_detour(const AgentState& agent, const WorldModel& world,
                                    const DecisionConfig& cfg, uint64_t world_seed) {
    if (agent.indoor || agent.in_vehicle) return kInvalidId;
    if (agent.plan.goal != GoalType::Stroll && agent.plan.goal != GoalType::Idle && agent.plan.goal != GoalType::Shop) {
        return kInvalidId;
    }
    if (world.weather.is_raining()) return kInvalidId;
    if (world.clock.sim_time_sec - agent.last_curiosity_sec < 360.0) return kInvalidId;
    if (agent.lod0_grace_timer > 0.0f) return kInvalidId; // Never trigger right upon LOD0 promotion!

    const float openness = agent.id_data.personality.openness;
    const float spontaneity = 1.0f - agent.id_data.personality.conscientiousness;
    float urge = openness * 0.65f + spontaneity * 0.35f;
    if (urge < cfg.curiosity_detour_threshold) return kInvalidId;

    SplitMix64 rng(SplitMix64::for_agent_tick(world_seed, agent.id_data.id, world.clock.tick, 303));
    if (rng.next_float() > 0.14f * urge) return kInvalidId;

    float hour = world.clock.hour_of_day();
    for (const auto& aff : world.affordances) {
        if (aff.novelty_appeal < 0.6f || !aff.is_open(hour)) continue;
        if (agent.summary.has_visited(aff.id)) continue;
        if (Vec2::dist(agent.pos, aff.pos) < 85.0f) {
            return aff.id;
        }
    }
    return kInvalidId;
}

} // namespace urbanai
