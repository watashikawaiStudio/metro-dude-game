#include "urbanai/engine.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <fstream>
#include <mutex>
#include <sstream>
#include <thread>

namespace urbanai {

namespace {
const char* kFirstNames[] = {
    "Alex", "Maya", "Liam", "Chloe", "Noah", "Sora", "Ethan", "Mina",
    "Lucas", "Jisoo", "Owen", "Hana", "Leo", "Elena", "Daniel", "Nora",
    "Ryan", "Yuna", "Mateo", "Grace", "Isaac", "Aria", "Caleb", "Sofia",
    "Jason", "Ruby", "Marco", "Iris", "Dylan", "Clara", "Ben", "Tessa"
};
const char* kLastNames[] = {
    "Park", "Kim", "Lee", "Rivera", "Chen", "Patel", "Miller", "Hayes",
    "Brooks", "Garcia", "Reed", "Wong", "Foster", "Bennett", "Cruz", "Diaz",
    "Morgan", "Price", "Cho", "Silva", "Ross", "Ortiz", "Ward", "Cole"
};
const char* kLongTermGoals[] = {
    "career_focus", "explore_city", "social_circle", "beach_life", "fitness", "balanced_life"
};

uint32_t sample_interests(SplitMix64& rng) {
    uint32_t mask = 0;
    uint32_t picks = rng.range_u32(2, 4);
    for (uint32_t i = 0; i < picks; ++i) {
        mask |= (1u << rng.range_u32(0, 14));
    }
    return mask;
}
} // namespace

bool EngineConfig::load_from_json(const JsonValue& j, std::string& err) {
    if (!j.is_object()) { err = "Engine config must be a JSON object"; return false; }
    seed = j.get_u64("seed", seed);
    fixed_dt_sec = std::max(0.05f, j.get_float("fixed_dt_sec", fixed_dt_sec));
    time_scale = std::max(1.0f, j.get_float("time_scale", time_scale));
    worker_threads = std::max(1u, std::min(32u, j.get_u32("worker_threads", worker_threads)));
    start_day = static_cast<int>(j.get_int("start_day", start_day));
    start_hour = clampf(j.get_float("start_hour", start_hour), 0.0f, 23.99f);
    spatial_cell_size = std::max(8.0f, j.get_float("spatial_cell_size", spatial_cell_size));
    enable_why_trace = j.get_bool("enable_why_trace", enable_why_trace);
    trace_buffer_limit = j.get_u32("trace_buffer_limit", trace_buffer_limit);

    if (j.contains("lod") && j.at("lod").is_object()) {
        const auto& l = j.at("lod");
        lod.lod0_enter_m = l.get_float("lod0_enter_m", lod.lod0_enter_m);
        lod.lod0_exit_m = l.get_float("lod0_exit_m", lod.lod0_exit_m);
        lod.lod1_enter_m = l.get_float("lod1_enter_m", lod.lod1_enter_m);
        lod.lod1_exit_m = l.get_float("lod1_exit_m", lod.lod1_exit_m);
        lod.lod0_cap = l.get_u32("lod0_cap", lod.lod0_cap);
        lod.lod1_cap = l.get_u32("lod1_cap", lod.lod1_cap);
        lod.lod0_grace_sec = l.get_float("lod0_grace_sec", lod.lod0_grace_sec);
        lod.lod1_interval_ticks = std::max(1u, l.get_u32("lod1_interval_ticks", lod.lod1_interval_ticks));
    }
    if (j.contains("events") && j.at("events").is_object()) {
        const auto& e = j.at("events");
        events.max_concurrent_events = e.get_u32("max_concurrent_events", events.max_concurrent_events);
        events.district_cooldown_sec = e.get_float("district_cooldown_sec", events.district_cooldown_sec);
        events.micro_event_base_prob = e.get_float("micro_event_base_prob", events.micro_event_base_prob);
        events.appointment_wait_timeout_sec = e.get_float("appointment_wait_timeout_sec", events.appointment_wait_timeout_sec);
        events.queue_wait_timeout_sec = e.get_float("queue_wait_timeout_sec", events.queue_wait_timeout_sec);
    }
    if (j.contains("decision") && j.at("decision").is_object()) {
        const auto& d = j.at("decision");
        decision.commitment_bonus = d.get_float("commitment_bonus", decision.commitment_bonus);
        decision.replan_cooldown_sec = d.get_float("replan_cooldown_sec", decision.replan_cooldown_sec);
        decision.curiosity_detour_threshold = d.get_float("curiosity_detour_threshold", decision.curiosity_detour_threshold);
        decision.goap_max_depth = static_cast<int>(d.get_int("goap_max_depth", decision.goap_max_depth));
    }
    return true;
}

bool EngineConfig::load_from_file(const std::string& path, std::string& err) {
    JsonValue j;
    if (!JsonValue::load_file(path, j, err)) return false;
    return load_from_json(j, err);
}

struct UrbanAIEngine::ThinkPool {
    UrbanAIEngine* owner = nullptr;
    std::vector<uint32_t> hits;
    ThinkPool(UrbanAIEngine* o,uint32_t):owner(o){}
    void run(size_t n){owner->run_think_range(0,n,hits);}
};

UrbanAIEngine::UrbanAIEngine() = default;
UrbanAIEngine::~UrbanAIEngine() = default;

const INavigationAdapter& UrbanAIEngine::active_nav() const {
    return external_nav_ ? *external_nav_ : *default_nav_;
}

bool UrbanAIEngine::init(const EngineConfig& cfg, const std::string& city_json_path, std::string& err) {
    JsonValue j;
    if (!JsonValue::load_file(city_json_path, j, err)) return false;
    return init_from_json(cfg, j, err);
}

bool UrbanAIEngine::init_from_json(const EngineConfig& cfg, const JsonValue& city_json, std::string& err) {
    cfg_ = cfg;
    if (!world_.load_from_json(city_json, err)) return false;
    world_.clock.tick = 0;
    world_.clock.sim_time_sec = 0.0;
    world_.clock.start_hour = cfg_.start_hour;
    world_.clock.start_day = cfg_.start_day;
    world_.weather.current = WeatherType::Clear;
    world_.weather.intensity = 0.0f;
    world_.weather.next_change_sec = 7200.0;
    world_.weather.external_override = false;

    default_nav_ = std::make_unique<GraphNavigationAdapter>(world_);
    think_pool_ = std::make_unique<ThinkPool>(this, cfg_.worker_threads);
    grid_.configure(cfg_.spatial_cell_size,
                    world_.bounds_min.x - 64.0f, world_.bounds_min.y - 64.0f,
                    world_.bounds_max.x + 64.0f, world_.bounds_max.y + 64.0f);
    lod_.cfg = cfg_.lod;
    lod_.reset_audit();
    social_.reset();
    agents_.clear();
    agent_index_.clear();
    proposals_.clear();
    trace_buf_.clear();
    commands_.clear();
    frame_reports_.clear();
    frame_takeovers_.clear();
    frame_events_.clear();
    spawn_ids_.clear();
    despawn_ids_.clear();
    stats_ = EngineStats{};
    next_agent_id_ = 1;
    return true;
}

AgentId UrbanAIEngine::spawn_agent(const AgentIdentity& identity, Vec2 start_pos, NodeId start_node) {
    AgentState st;
    st.id_data = identity;
    if (st.id_data.id == kInvalidAgent) st.id_data.id = next_agent_id_++;
    else next_agent_id_ = std::max(next_agent_id_, st.id_data.id + 1);

    st.pos = start_pos;
    st.current_node = start_node;
    st.district_id = world_.find_district(start_pos);
    st.lod = LodTier::LOD2_Abstract;
    st.prev_lod = LodTier::LOD2_Abstract;

    SplitMix64 rng(SplitMix64::hash_combine(cfg_.seed, st.id_data.id * 9973u + 17u));
    st.needs.satiety = rng.range(0.45f, 0.92f);
    st.needs.energy = rng.range(0.55f, 0.95f);
    st.needs.social = rng.range(0.35f, 0.85f);
    st.needs.leisure = rng.range(0.35f, 0.88f);
    st.needs.comfort = rng.range(0.65f, 0.98f);
    st.needs.safety = 1.0f;
    st.emotion.valence = rng.range(-0.12f, 0.32f);
    st.emotion.arousal = rng.range(0.18f, 0.45f);
    st.next_phone_check_sec = rng.range(180.0f, 900.0f);

    AgentId assigned_id = st.id_data.id;
    agent_index_[assigned_id] = agents_.size();
    agents_.push_back(std::move(st));
    return assigned_id;
}

bool UrbanAIEngine::despawn_agent(AgentId id) {
    auto it = agent_index_.find(id);
    if (it == agent_index_.end()) return false;
    world_.cancel_all_for_agent(id);
    size_t idx = it->second;
    agents_.erase(agents_.begin() + static_cast<ptrdiff_t>(idx));
    agent_index_.clear();
    for (size_t i = 0; i < agents_.size(); ++i) agent_index_[agents_[i].id_data.id] = i;
    return true;
}

void UrbanAIEngine::populate_city(uint32_t count) {
    std::vector<AffordanceId> homes, works;
    for (const auto& a : world_.affordances) {
        if (a.type == AffordanceType::Residence) homes.push_back(a.id);
        if (a.type == AffordanceType::Workplace) works.push_back(a.id);
    }
    if (homes.empty() || works.empty() || world_.nodes.empty()) return;

    SplitMix64 rng(SplitMix64::hash_combine(cfg_.seed, 0xCA11F024ull));
    std::vector<AgentId> ids;
    ids.reserve(count);

    for (uint32_t i = 0; i < count; ++i) {
        AgentIdentity id;
        id.id = next_agent_id_++;
        std::string fn = kFirstNames[rng.range_u32(0, 31)];
        std::string ln = kLastNames[rng.range_u32(0, 23)];
        id.name = fn + " " + ln;
        id.age = static_cast<uint8_t>(rng.range_u32(19, 76));

        float rroll = rng.next_float();
        if (rroll < 0.04f) id.role = AgentRole::PolicePatrol;
        else if (rroll < 0.14f) id.role = AgentRole::Student;
        else if (rroll < 0.24f) id.role = AgentRole::Merchant;
        else if (rroll < 0.34f) id.role = AgentRole::ServiceWorker;
        else if (rroll < 0.42f) id.role = AgentRole::Tourist;
        else if (rroll < 0.50f) id.role = AgentRole::Retiree;
        else if (rroll < 0.78f) id.role = AgentRole::Commuter;
        else id.role = AgentRole::Citizen;

        id.home_affordance = homes[rng.range_u32(0, static_cast<uint32_t>(homes.size() - 1))];
        id.work_affordance = works[rng.range_u32(0, static_cast<uint32_t>(works.size() - 1))];
        id.has_car = (rng.next_float() < 0.48f);
        id.has_bike = (rng.next_float() < 0.36f);
        id.budget_tier = static_cast<uint8_t>(rng.range_u32(0, 3));
        id.interests_mask = sample_interests(rng);

        id.personality.extraversion = rng.range(0.08f, 0.96f);
        id.personality.conscientiousness = rng.range(0.10f, 0.96f);
        id.personality.openness = rng.range(0.08f, 0.96f);
        id.personality.agreeableness = rng.range(0.12f, 0.96f);
        id.personality.neuroticism = rng.range(0.08f, 0.92f);
        id.personality.bravery = (id.role == AgentRole::PolicePatrol) ? rng.range(0.75f, 0.98f) : rng.range(0.10f, 0.88f);
        id.personality.patience = rng.range(0.10f, 0.95f);

        id.habits.wake_hour = rng.range(5.8f, 8.8f);
        id.habits.sleep_hour = rng.range(21.5f, 23.8f);
        id.habits.work_start_hour = rng.range(7.8f, 10.0f);
        id.habits.work_end_hour = id.habits.work_start_hour + rng.range(7.0f, 9.0f);
        id.habits.night_owl = rng.next_float() < 0.22f;
        id.habits.coffee_drinker = rng.next_float() < 0.65f;
        id.habits.prefers_transit = rng.next_float() < 0.38f;
        id.habits.likes_walking = rng.next_float() < 0.55f;
        id.long_term_goal.tag = kLongTermGoals[rng.range_u32(0, 5)];

        // Stagger starting positions organically across roads, stops, plazas, and homes
        const auto& start_node = world_.nodes[rng.range_u32(0, static_cast<uint32_t>(world_.nodes.size() - 1))];
        Vec2 jitter{rng.range(-4.0f, 4.0f), rng.range(-4.0f, 4.0f)};
        AgentId aid = spawn_agent(id, start_node.pos + jitter, start_node.id);
        ids.push_back(aid);
    }

    // Wire realistic sparse persistent social graph (family, friends, coworkers, occasional rivals)
    for (size_t i = 0; i < ids.size(); ++i) {
        auto& a = agents_[i];
        uint32_t link_cnt = rng.range_u32(2, 6);
        for (uint32_t k = 0; k < link_cnt && ids.size() > 1; ++k) {
            size_t j = static_cast<size_t>(rng.range_u32(0, static_cast<uint32_t>(ids.size() - 1)));
            if (j == i) j = (j + 1) % ids.size();
            auto& b = agents_[j];
            RelationType rt = RelationType::Friend;
            float aff = rng.range(0.28f, 0.85f);
            float fam = rng.range(0.32f, 0.88f);
            float tr = rng.range(0.45f, 0.90f);
            if (a.id_data.home_affordance == b.id_data.home_affordance && k == 0) {
                rt = RelationType::Family; fam = 0.92f; aff = rng.range(0.45f, 0.95f); tr = 0.85f;
            } else if (a.id_data.work_affordance == b.id_data.work_affordance && k == 1) {
                rt = RelationType::Coworker; fam = rng.range(0.4f, 0.75f);
            } else if (rng.next_float() < 0.08f) {
                rt = RelationType::Rival; aff = rng.range(-0.75f, -0.35f); tr = rng.range(0.10f, 0.35f);
            }
            a.ties.update_tie(b.id_data.id, fam, aff, tr, 0.0, rt);
            b.ties.update_tie(a.id_data.id, fam, aff, tr, 0.0, rt);
        }

        // Seed a handful of initial scheduled appointments across the city
        if (i % 40 == 0 && a.ties.count > 0) {
            AgentId partner = a.ties.ties[0].target_id;
            AffordanceId venue = world_.find_best_affordance(
                AffordanceType::Cafe, a.pos, 12.0f, a.id_data.interests_mask,
                a.memory, a.summary, false, false);
            const auto* aff = world_.get_affordance(venue);
            if (aff) {
                social_.schedule_appointment(a.id_data.id, partner, venue, aff->node_id,
                                             rng.range(1800.0f, 18000.0f));
            }
        }
    }

    // Seed initial active plans so at t=0 every NPC is already mid-routine (NO sudden pop-in!)
    rebuild_index_and_grid();
    for (auto& a : agents_) {
        DecisionTrace tr;
        bool sw = true;
        GoalType g = evaluate_utility_goals({a, world_, build_appt_context(a), cfg_.seed, cfg_.decision}, tr, sw);
        assign_and_start_plan(a, g, tr.reason);
        a.plan.started_in_lower_lod = true;
    }
}

HazardId UrbanAIEngine::inject_hazard(Vec2 pos, float radius, CrimeSeverity severity,
                                      const std::string& tag, double duration_sec) {
    HazardId hid = social_.inject_hazard(pos, radius, severity, tag, world_.clock.sim_time_sec, duration_sec);
    social_.log_event(world_.clock.sim_time_sec, EventType::AbstractCrimeOrHazard,
                      world_.find_district(pos), pos, kInvalidAgent, kInvalidAgent,
                      "Hazard injected: " + tag, frame_events_);
    return hid;
}

void UrbanAIEngine::report_navigation_failure(AgentId id, const std::string& reason) {
    if (auto* a = find_agent_mut(id)) {
        a->nav_fail_flag = 1.0f;
        handle_step_failure(*a, reason);
    }
}

void UrbanAIEngine::release_tactical_takeover(AgentId id) {
    if (auto* a = find_agent_mut(id)) {
        if (a->external_tactical_override) {
            a->external_tactical_override = false;
            stats_.total_releases++;
            if (host_) {
                host_->on_tactical_takeover({id, a->known_hazard_id, a->pos, "Released back to UrbanAI", false});
            }
        }
    }
}

void UrbanAIEngine::notify_player_interaction(AgentId id, float d_affinity, float d_trust,
                                              const std::string& tag) {
    auto* a = find_agent_mut(id);
    if (!a) return;
    double now = world_.clock.sim_time_sec;
    a->ties.update_tie(player_.player_agent_id, 0.14f, d_affinity, d_trust, now, RelationType::Acquaintance);
    a->emotion.shift(d_affinity * 0.4f, std::abs(d_affinity) * 0.25f);
    a->memory.record({now, MemoryType::PlayerInteraction, player_.player_agent_id, kInvalidId,
                      std::min(1.0f, 0.45f + std::abs(d_affinity)), d_affinity});
    if (tag == "threat") {
        a->needs.safety = clamp01(a->needs.safety - 0.55f);
    }
}

void UrbanAIEngine::rebuild_index_and_grid() {
    grid_.clear();
    for (uint32_t i = 0; i < agents_.size(); ++i) {
        grid_.insert(i, agents_[i].pos);
    }
}

AppointmentContext UrbanAIEngine::build_appt_context(const AgentState& a) const {
    AppointmentContext ctx;
    if (a.active_appointment_id == kInvalidId) return ctx;
    for (const auto& ap : social_.appointments) {
        if (ap.id == a.active_appointment_id) {
            ctx.has_appointment = true;
            ctx.id = ap.id;
            ctx.partner_id = (ap.agent_a == a.id_data.id) ? ap.agent_b : ap.agent_a;
            ctx.venue_id = ap.venue_id;
            ctx.venue_node = ap.venue_node;
            ctx.target_time_sec = ap.scheduled_time_sec;
            ctx.urgent_or_late = (ap.scheduled_time_sec - world_.clock.sim_time_sec < 600.0);
            break;
        }
    }
    return ctx;
}

void UrbanAIEngine::record_trace(const DecisionTrace& tr) {
    if (!cfg_.enable_why_trace) return;
    if (trace_buf_.size() >= cfg_.trace_buffer_limit) {
        trace_buf_.erase(trace_buf_.begin());
    }
    trace_buf_.push_back(tr);
}

void UrbanAIEngine::assign_and_start_plan(AgentState& a, GoalType goal, const std::string& reason_override) {
    if (a.plan.goal != goal && !a.plan.steps.empty()) stats_.total_interrupts++;
    a.plan.goal = goal;
    a.plan.steps.clear();
    a.plan.step_index = 0;
    a.plan.goal_elapsed_sec = 0.0f;
    a.plan.replan_cooldown_sec = cfg_.decision.replan_cooldown_sec;

    AffordanceId target_aff = kInvalidId;
    std::string reason;
    bool ok = build_tactical_plan(a, goal, world_, active_nav(), build_appt_context(a),
                                  cfg_.decision, cfg_.seed, a.plan.steps, target_aff, reason);
    if (!ok || a.plan.steps.empty()) {
        // Fallback safely to observe/rest at current node so agent NEVER stalls!
        a.plan.goal = GoalType::ObserveEnvironment;
        a.plan.steps.push_back({ActionType::ObserveEnvironment, a.current_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 25.0f, true, 0});
        stats_.total_replans++;
    }

    std::string fail_reason;
    if (!start_action_step(a, a.plan.steps[0], world_, active_nav(), fail_reason)) {
        handle_step_failure(a, fail_reason);
    } else {
        stats_.action_executions[static_cast<size_t>(a.action.type)]++;
    }
    if (!reason_override.empty()) a.last_trace.reason = reason_override;
}

void UrbanAIEngine::handle_step_failure(AgentState& a, const std::string& reason) {
    stats_.total_failures++;
    stats_.total_replans++;
    a.fail_streak++;
    a.emotion.shift(-0.08f, 0.08f);

    if (a.action.using_affordance_slot && a.action.target_aff != kInvalidId) {
        world_.release_slot(a.action.target_aff, a.id_data.id);
        a.action.using_affordance_slot = false;
    }

    // Companion wait timeout -> text message & proceed to fallback
    if (a.action.type == ActionType::WaitForCompanion) {
        PlanStep txt{ActionType::SendTextMessage, a.current_node, kInvalidId, a.action.target_agent, TransportMode::Walk, 4.0f, true, 1};
        a.plan.steps = {txt};
        a.plan.step_index = 0;
        std::string fr;
        start_action_step(a, txt, world_, active_nav(), fr);
        return;
    }

    // Avoid infinite failure loops: after 2 failures fall back to local idle/phone check
    if (a.fail_streak >= 2) {
        a.fail_streak = 0;
        a.plan.goal = GoalType::ObserveEnvironment;
        PlanStep fb{ActionType::CheckSmartphone, a.current_node, kInvalidId, kInvalidAgent, TransportMode::Walk, 20.0f, true, 0};
        a.plan.steps = {fb};
        a.plan.step_index = 0;
        std::string fr;
        start_action_step(a, fb, world_, active_nav(), fr);
        a.last_trace.reason = "Fallback after failure: " + reason;
        return;
    }

    // Try alternate venue/mode via L2 planner
    a.plan.steps.clear();
    a.plan.step_index = 0;
    a.plan.replan_cooldown_sec = 0.0f;
}

void UrbanAIEngine::update_needs_and_emotion(AgentState& a, float sim_dt_sec) {
    if (a.action.type != ActionType::SleepAtHome) {
        a.needs.energy -= 0.000018f * sim_dt_sec;
    }
    if (a.action.type != ActionType::EatAndShop) {
        a.needs.satiety -= 0.000024f * sim_dt_sec;
    }
    a.needs.social -= 0.000015f * sim_dt_sec * (0.5f + a.id_data.personality.extraversion);
    a.needs.leisure -= 0.000020f * sim_dt_sec * (0.5f + a.id_data.personality.openness);
    if (world_.weather.is_raining() && !a.indoor) {
        a.needs.comfort -= 0.00025f * world_.weather.intensity * sim_dt_sec;
    } else if (a.indoor) {
        a.needs.comfort += 0.00006f * sim_dt_sec;
    }
    if (!a.perception.sees_hazard && !a.perception.hears_hazard) {
        a.needs.safety += 0.00012f * sim_dt_sec;
    } else {
        a.needs.safety -= 0.0035f * sim_dt_sec;
    }
    a.needs.clamp_all();
    a.emotion.decay_toward(0.08f + (a.id_data.personality.extraversion - 0.5f) * 0.12f, 0.25f, sim_dt_sec);
}

void UrbanAIEngine::run_think_range(size_t begin, size_t end, std::vector<uint32_t>& qhits) {
    for (size_t i = begin; i < end; ++i) {
        const auto& a = agents_[i];
        auto& prop = proposals_[i];
        prop.evaluated = false;
        prop.want_replan = false;
        prop.detour_aff = kInvalidId;
        prop.lod0_neighbors.clear();

        if (a.external_tactical_override) continue;

        // Dormant sleeping NPCs evaluate lazily only when sleeping finishes or sleep hour ends
        if (a.lod == LodTier::LOD3_Dormant) {
            if (a.action.elapsed_sec + 60.0f < a.action.duration_sec) continue;
        }

        // Read-only perception
        social_.compute_perception(a, agents_, grid_, player_, prop.perception);

        // Gather LOD0 neighbor velocities for deterministic RVO steering
        if (a.lod == LodTier::LOD0_Active && !a.indoor && !a.in_vehicle) {
            grid_.query_radius(a.pos, 4.5f, qhits);
            for (uint32_t idx : qhits) {
                if (idx == i || idx >= agents_.size()) continue;
                const auto& nb = agents_[idx];
                if (nb.indoor || nb.in_vehicle) continue;
                if (Vec2::dist_sq(a.pos, nb.pos) < 4.5f * 4.5f) {
                    prop.lod0_neighbors.push_back({nb.pos, nb.vel, 0.45f});
                    if (prop.lod0_neighbors.size() >= 8) break;
                }
            }
        }

        bool urgent = prop.perception.sees_hazard || prop.perception.hears_hazard ||
                      (world_.weather.is_raining() && !a.indoor && a.plan.goal != GoalType::TakeShelterRain);
        bool plan_done = a.plan.steps.empty() || a.plan.step_index >= a.plan.steps.size();
        // Throttle non-urgent Utility evaluations by LOD (NEVER re-decide on LOD0 promotion tick!)
        bool periodic_eval = false;
        if (a.lod == LodTier::LOD0_Active) {
            periodic_eval = (a.lod0_grace_timer <= 0.0f) && ((world_.clock.tick + i) % 16 == 0);
        } else if (a.lod == LodTier::LOD1_Simplified) {
            periodic_eval = ((world_.clock.tick + i) % 32 == 0);
        } else {
            periodic_eval = ((world_.clock.tick + i) % 64 == 0);
        }

        if (plan_done || urgent || periodic_eval) {
            bool should_sw = false;
            prop.proposed_goal = evaluate_utility_goals(
                {a, world_, build_appt_context(a), cfg_.seed, cfg_.decision, &prop.perception},
                prop.trace, should_sw);
            prop.want_replan = should_sw;
            prop.evaluated = true;
        }

        // Mid-route opportunistic curiosity detour (only when already walking freely with no grace lock)
        if (!prop.want_replan && !urgent && a.lod != LodTier::LOD3_Dormant) {
            prop.detour_aff = check_curiosity_detour(a, world_, cfg_.decision, cfg_.seed);
        }
    }
}

void UrbanAIEngine::tick() {
    tick(cfg_.fixed_dt_sec);
}

void UrbanAIEngine::tick(float real_dt_sec) {
    auto t0 = std::chrono::steady_clock::now();
    profile_ = TickProfile{};
    commands_.clear();
    frame_reports_.clear();
    frame_takeovers_.clear();
    frame_events_.clear();

    const float sim_dt = real_dt_sec * cfg_.time_scale;

    // 1. Independent World Rhythm (signals, buses, weather, congestion)
    {
        ScopedTimer st(profile_.world_rhythm_us);
        world_.tick_rhythm(sim_dt, cfg_.seed);
    }

    // 2. Spatial Hash Grid Rebuild
    {
        ScopedTimer st(profile_.spatial_grid_us);
        rebuild_index_and_grid();
    }

    // 3. PHASE 1 — Parallel Read-Only Think (100% deterministic via per-agent PRNG)
    const size_t n = agents_.size();
    proposals_.resize(n);
    {
        ScopedTimer st(profile_.think_phase_us);
        if (!think_pool_) {
            think_pool_ = std::make_unique<ThinkPool>(this, cfg_.worker_threads);
        }
        think_pool_->run(n);
    }

    // 4. PHASE 2 — Single-Thread Deterministic Ascending-ID Commit
    {
        ScopedTimer st(profile_.commit_phase_us);
        for (size_t i = 0; i < n; ++i) {
            auto& a = agents_[i];
            const auto& prop = proposals_[i];
            a.perception = prop.perception;
            if (a.plan.replan_cooldown_sec > 0.0f) {
                a.plan.replan_cooldown_sec = std::max(0.0f, a.plan.replan_cooldown_sec - sim_dt);
            }

            if (a.lod == LodTier::LOD0_Active) profile_.lod0_count++;
            else if (a.lod == LodTier::LOD1_Simplified) profile_.lod1_count++;
            else if (a.lod == LodTier::LOD2_Abstract) profile_.lod2_count++;
            else profile_.lod3_count++;

            if (a.external_tactical_override) continue;

            // Update hazard knowledge
            if (a.perception.sees_hazard || a.perception.hears_hazard) {
                if (a.known_hazard_id != a.perception.active_hazard.id) {
                    a.known_hazard_id = a.perception.active_hazard.id;
                    a.hazard_reported = false;
                    a.summary.crimes_witnessed++;
                    a.memory.record({world_.clock.sim_time_sec, MemoryType::WitnessedCrime,
                                     kInvalidAgent, kInvalidId, 0.92f, -0.75f});
                    a.emotion.shift(-0.55f, 0.72f);
                }
            }

            update_needs_and_emotion(a, sim_dt);

            // Commit Decision / Replan
            if (prop.evaluated) {
                a.last_trace = prop.trace;
                a.has_new_trace = true;
                stats_.total_decisions++;
                profile_.active_decisions++;
                if (prop.want_replan) {
                    assign_and_start_plan(a, prop.proposed_goal, prop.trace.reason);
                    profile_.active_replans++;
                    record_trace(a.last_trace);
                }
            } else if (prop.detour_aff != kInvalidId) {
                // Spontaneous mid-route curiosity detour!
                const auto* aff = world_.get_affordance(prop.detour_aff);
                if (aff) {
                    a.last_curiosity_sec = world_.clock.sim_time_sec;
                    a.summary.curiosity_detours++;
                    stats_.total_curiosity_detours++;
                    a.plan.goal = GoalType::ExploreCuriosity;
                    a.plan.steps = {
                        {ActionType::Walk, aff->node_id, aff->id, kInvalidAgent, TransportMode::Walk, 20.0f, true, 0},
                        {ActionType::ExploreNewPlace, aff->node_id, aff->id, kInvalidAgent, TransportMode::Walk, 120.0f, true, 0}
                    };
                    a.plan.step_index = 0;
                    std::string fr;
                    start_action_step(a, a.plan.steps[0], world_, active_nav(), fr);
                    social_.log_event(world_.clock.sim_time_sec, EventType::CuriosityDetour, a.district_id,
                                      a.pos, a.id_data.id, kInvalidAgent,
                                      "Spontaneous curiosity detour to " + aff->name, frame_events_);
                }
            }

            // Pick up nearby dropped item if visible
            if (!a.carrying_lost_item && a.perception.visible_lost_item != kInvalidId &&
                a.id_data.personality.agreeableness > 0.35f) {
                for (auto& li : social_.lost_items) {
                    if (li.id == a.perception.visible_lost_item && li.picked_by == kInvalidAgent) {
                        li.picked_by = a.id_data.id;
                        a.carrying_lost_item = true;
                        a.carried_item_id = li.id;
                        a.lost_item_owner = li.owner_id;
                        break;
                    }
                }
            }

            // Step running action with identical logical progress across LOD0..LOD3
            ActionTickOutcome act_out = tick_action_step(
                a, sim_dt, world_, active_nav(), prop.lod0_neighbors, cfg_.events.queue_wait_timeout_sec);
            a.anim_pose = act_out.anim_pose;
            a.plan.goal_elapsed_sec += sim_dt;

            // Validate NaN/Inf safety
            if (!std::isfinite(a.pos.x) || !std::isfinite(a.pos.y) || !std::isfinite(a.needs.energy)) {
                stats_.total_nan_detected++;
                a.pos = world_.nodes[0].pos;
                a.needs.clamp_all();
            }

            if (act_out.entered_building && external_bld_) {
                external_bld_->request_enter_building(a.id_data.id, a.action.target_aff);
            }
            if (act_out.exited_building && external_bld_) {
                external_bld_->request_exit_building(a.id_data.id, a.action.target_aff);
            }

            if (act_out.crime_report_ready && a.known_hazard_id != kInvalidId) {
                for (auto& hz : social_.hazards) {
                    if (hz.id == a.known_hazard_id && hz.active) {
                        a.hazard_reported = true;
                        if (!hz.reported) {
                            hz.reported = true;
                            a.summary.crimes_reported++;
                            stats_.total_crime_reports++;
                            CrimeReport rep;
                            rep.report_id = social_.next_report_id++;
                            rep.timestamp_sec = world_.clock.sim_time_sec;
                            rep.reporter_id = a.id_data.id;
                            rep.hazard_id = hz.id;
                            rep.district_id = world_.find_district(hz.pos);
                            rep.location = hz.pos;
                            rep.severity = hz.severity;
                            rep.crime_tag = hz.crime_tag;
                            frame_reports_.push_back(rep);
                            if (host_) host_->on_crime_reported(rep);
                        }
                        break;
                    }
                }
            }

            if (act_out.returned_lost_item && a.carrying_lost_item) {
                for (auto& li : social_.lost_items) {
                    if (li.id == a.carried_item_id) li.resolved = true;
                }
                if (auto* owner = find_agent_mut(a.lost_item_owner)) {
                    owner->ties.update_tie(a.id_data.id, 0.22f, 0.38f, 0.35f, world_.clock.sim_time_sec);
                    owner->memory.record({world_.clock.sim_time_sec, MemoryType::WasHelped, a.id_data.id, kInvalidId, 0.72f, 0.6f});
                    owner->emotion.shift(0.28f, 0.08f);
                }
                a.ties.update_tie(a.lost_item_owner, 0.22f, 0.32f, 0.22f, world_.clock.sim_time_sec);
                a.summary.items_returned++;
                a.memory.record({world_.clock.sim_time_sec, MemoryType::ReturnedItem, a.lost_item_owner, kInvalidId, 0.68f, 0.50f});
                social_.log_event(world_.clock.sim_time_sec, EventType::LostItemReturn, a.district_id,
                                  a.pos, a.id_data.id, a.lost_item_owner,
                                  "Finder returned lost item to owner", frame_events_);
                a.carrying_lost_item = false;
                a.carried_item_id = kInvalidId;
                a.lost_item_owner = kInvalidAgent;
            }

            if (act_out.failed_step) {
                handle_step_failure(a, act_out.note);
            } else if (act_out.completed_step) {
                a.fail_streak = 0;
                a.last_completed_action = a.action.type;
                a.plan.step_index++;
                if (a.plan.step_index < a.plan.steps.size()) {
                    std::string fr;
                    if (!start_action_step(a, a.plan.steps[a.plan.step_index], world_, active_nav(), fr)) {
                        handle_step_failure(a, fr);
                    } else {
                        stats_.action_executions[static_cast<size_t>(a.action.type)]++;
                    }
                } else {
                    a.action.type = ActionType::None;
                }
            }

            // Track consecutive same action duration (for anti-repetition verification)
            if (a.action.type == a.last_completed_action && a.action.type != ActionType::SleepAtHome) {
                a.same_action_streak_sec += sim_dt;
            } else {
                a.same_action_streak_sec = 0.0f;
            }
        }
    }

    // 5. Social & Emergent Event Director Commit
    {
        ScopedTimer st(profile_.social_events_us);
        social_.tick_commit(agents_, agent_index_, world_, cfg_.events, cfg_.seed, sim_dt,
                            frame_reports_, frame_takeovers_, frame_events_);
        for (const auto& tk : frame_takeovers_) {
            if (tk.take_over) stats_.total_takeovers++;
            else stats_.total_releases++;
            if (host_) host_->on_tactical_takeover(tk);
        }
    }

    // 6. Seamless 4-Tier LOD Update + Spawn/Despawn Commands
    spawn_ids_.clear();
    despawn_ids_.clear();
    {
        ScopedTimer st(profile_.lod_update_us);
        lod_.update_lods(agents_, player_, sim_dt, spawn_ids_, despawn_ids_);
    }

    for (AgentId id : spawn_ids_) {
        if (const auto* a = find_agent(id)) {
            AgentCommand cmd;
            cmd.agent_id = id;
            cmd.lod = a->lod;
            cmd.action = a->action.type;
            cmd.anim_pose = a->anim_pose;
            cmd.position = a->pos;
            cmd.velocity = a->vel;
            cmd.facing_rad = a->facing_rad;
            cmd.action_progress = a->action.duration_sec > 0 ? clamp01(a->action.elapsed_sec / a->action.duration_sec) : 0.0f;
            cmd.target_affordance = a->action.target_aff;
            cmd.target_agent = a->action.target_agent;
            cmd.transport_mode = a->current_mode;
            cmd.indoor = a->indoor;
            cmd.spawn_visual = true;
            commands_.push_back(cmd);
            if (host_) host_->on_agent_spawn_requested(id, a->pos, a->lod, cmd);
        }
    }
    for (AgentId id : despawn_ids_) {
        if (const auto* a = find_agent(id)) {
            AgentCommand cmd;
            cmd.agent_id = id;
            cmd.lod = a->lod;
            cmd.despawn_visual = true;
            commands_.push_back(cmd);
            if (host_) host_->on_agent_despawn_requested(id, a->lod);
        }
    }
    // Emit active LOD0/LOD1 sync commands
    for (const auto& a : agents_) {
        if (a.lod != LodTier::LOD0_Active && a.lod != LodTier::LOD1_Simplified) continue;
        AgentCommand cmd;
        cmd.agent_id = a.id_data.id;
        cmd.lod = a.lod;
        cmd.action = a.action.type;
        cmd.anim_pose = a.anim_pose;
        cmd.position = a.pos;
        cmd.velocity = a.vel;
        cmd.facing_rad = a.facing_rad;
        cmd.desired_speed = a.vel.length();
        cmd.action_progress = a.action.duration_sec > 0 ? clamp01(a.action.elapsed_sec / a.action.duration_sec) : 0.0f;
        cmd.target_affordance = a.action.target_aff;
        cmd.target_agent = a.action.target_agent;
        cmd.transport_mode = a.current_mode;
        cmd.indoor = a.indoor;
        cmd.tactical_override = a.external_tactical_override;
        commands_.push_back(cmd);
    }

    auto t1 = std::chrono::steady_clock::now();
    profile_.total_us = std::chrono::duration<double, std::micro>(t1 - t0).count();
}

AgentState* UrbanAIEngine::find_agent_mut(AgentId id) {
    auto it = agent_index_.find(id);
    return (it != agent_index_.end() && it->second < agents_.size()) ? &agents_[it->second] : nullptr;
}

const AgentState* UrbanAIEngine::find_agent(AgentId id) const {
    auto it = agent_index_.find(id);
    return (it != agent_index_.end() && it->second < agents_.size()) ? &agents_[it->second] : nullptr;
}

uint64_t UrbanAIEngine::compute_world_hash() const {
    StateHasher h;
    world_.hash_state(h);
    social_.hash_state(h);
    h.mix_u32(static_cast<uint32_t>(agents_.size()));
    for (const auto& a : agents_) {
        h.mix_u32(a.id_data.id);
        h.mix_qfloat(a.pos.x);
        h.mix_qfloat(a.pos.y);
        h.mix_u32(static_cast<uint32_t>(a.current_node));
        h.mix_u32(static_cast<uint32_t>(a.indoor ? 1 : 0));
        h.mix_u32(static_cast<uint32_t>(a.lod));
        h.mix_qfloat(a.lod0_grace_timer);
        h.mix_qfloat(a.needs.satiety);
        h.mix_qfloat(a.needs.energy);
        h.mix_qfloat(a.needs.social);
        h.mix_qfloat(a.needs.leisure);
        h.mix_qfloat(a.needs.comfort);
        h.mix_qfloat(a.needs.safety);
        h.mix_qfloat(a.emotion.valence);
        h.mix_qfloat(a.emotion.arousal);
        h.mix_u32(static_cast<uint32_t>(a.plan.goal));
        h.mix_u32(a.plan.step_index);
        h.mix_u32(static_cast<uint32_t>(a.action.type));
        h.mix_qfloat(a.action.elapsed_sec);
        h.mix_qfloat(a.action.edge_progress);
        h.mix_u32(a.action.path_index);
        h.mix_u32(a.ties.count);
        for (uint8_t k = 0; k < a.ties.count; ++k) {
            h.mix_u32(a.ties.ties[k].target_id);
            h.mix_qfloat(a.ties.ties[k].affinity);
            h.mix_qfloat(a.ties.ties[k].trust);
        }
        h.mix_u32(a.memory.count);
    }
    return h.digest();
}

size_t UrbanAIEngine::estimate_memory_bytes() const {
    size_t total = sizeof(*this) + world_.memory_bytes() + grid_.memory_bytes();
    total += agents_.capacity() * sizeof(AgentState);
    for (const auto& a : agents_) {
        total += a.action.path.capacity() * sizeof(NodeId);
        total += a.plan.steps.capacity() * sizeof(PlanStep);
    }
    total += proposals_.capacity() * sizeof(AgentProposal);
    total += commands_.capacity() * sizeof(AgentCommand);
    total += trace_buf_.capacity() * sizeof(DecisionTrace);
    return total;
}

bool UrbanAIEngine::save_state_json(std::string& out_json) const {
    JsonValue root = JsonValue::make_object();
    root["schema_version"] = 1;
    root["seed"] = static_cast<uint64_t>(cfg_.seed);
    root["next_agent_id"] = next_agent_id_;
    root["world"] = world_.save_dynamic_state();
    root["social"] = social_.save_state();

    JsonValue jplayer = JsonValue::make_object();
    jplayer["active"] = player_.active;
    jplayer["x"] = player_.position.x;
    jplayer["y"] = player_.position.y;
    root["player"] = std::move(jplayer);

    JsonValue jagents = JsonValue::make_array();
    for (const auto& a : agents_) {
        JsonValue ja = JsonValue::make_object();
        ja["id"] = a.id_data.id;
        ja["name"] = a.id_data.name;
        ja["age"] = static_cast<uint32_t>(a.id_data.age);
        ja["role"] = static_cast<uint32_t>(a.id_data.role);
        ja["home"] = a.id_data.home_affordance;
        ja["work"] = a.id_data.work_affordance;
        ja["car"] = a.id_data.has_car;
        ja["bike"] = a.id_data.has_bike;
        ja["budget"] = static_cast<uint32_t>(a.id_data.budget_tier);
        ja["int"] = a.id_data.interests_mask;
        ja["ltg"] = a.id_data.long_term_goal.tag;

        const auto& p = a.id_data.personality;
        JsonValue jp = JsonValue::make_array();
        for (float v : {p.extraversion, p.conscientiousness, p.openness, p.agreeableness, p.neuroticism, p.bravery, p.patience}) jp.push_back(v);
        ja["pers"] = std::move(jp);

        const auto& hb = a.id_data.habits;
        JsonValue jh = JsonValue::make_array();
        jh.push_back(hb.wake_hour); jh.push_back(hb.sleep_hour); jh.push_back(hb.work_start_hour); jh.push_back(hb.work_end_hour);
        jh.push_back(hb.night_owl); jh.push_back(hb.coffee_drinker); jh.push_back(hb.prefers_transit); jh.push_back(hb.likes_walking);
        ja["hab"] = std::move(jh);

        JsonValue jn = JsonValue::make_array();
        for (float v : {a.needs.satiety, a.needs.energy, a.needs.social, a.needs.leisure, a.needs.comfort, a.needs.safety}) jn.push_back(v);
        ja["needs"] = std::move(jn);

        ja["ev"] = a.emotion.valence;
        ja["ea"] = a.emotion.arousal;
        ja["x"] = a.pos.x; ja["y"] = a.pos.y;
        ja["vx"] = a.vel.x; ja["vy"] = a.vel.y;
        ja["node"] = a.current_node; ja["dist"] = a.district_id;
        ja["in"] = a.indoor; ja["veh"] = a.in_vehicle;
        ja["mode"] = static_cast<uint32_t>(a.current_mode);
        ja["lod"] = static_cast<uint32_t>(a.lod);
        ja["grace"] = a.lod0_grace_timer;
        ja["vis"] = a.visual_spawned;
        ja["ovr"] = a.external_tactical_override;
        ja["gid"] = a.group_id; ja["apid"] = a.active_appointment_id; ja["cid"] = a.conversation_id;
        ja["hzid"] = a.known_hazard_id; ja["hzrep"] = a.hazard_reported;
        ja["lsoc"] = a.last_social_sec; ja["lcur"] = a.last_curiosity_sec; ja["lev"] = a.last_event_sec;
        ja["lca"] = static_cast<uint32_t>(a.last_completed_action);
        ja["fail"] = a.fail_streak;

        // Plan
        ja["goal"] = static_cast<uint32_t>(a.plan.goal);
        ja["sidx"] = a.plan.step_index;
        ja["gel"] = a.plan.goal_elapsed_sec;
        ja["rcd"] = a.plan.replan_cooldown_sec;
        JsonValue jsteps = JsonValue::make_array();
        for (const auto& s : a.plan.steps) {
            JsonValue js = JsonValue::make_array();
            js.push_back(static_cast<uint32_t>(s.action)); js.push_back(s.target_node); js.push_back(s.target_aff);
            js.push_back(s.target_agent); js.push_back(static_cast<uint32_t>(s.mode)); js.push_back(s.expected_duration_sec);
            js.push_back(s.interruptible); js.push_back(s.param);
            jsteps.push_back(std::move(js));
        }
        ja["steps"] = std::move(jsteps);

        // Action
        JsonValue jact = JsonValue::make_object();
        jact["t"] = static_cast<uint32_t>(a.action.type);
        jact["tn"] = a.action.target_node; jact["ta"] = a.action.target_aff; jact["tag"] = a.action.target_agent;
        jact["m"] = static_cast<uint32_t>(a.action.mode);
        jact["el"] = a.action.elapsed_sec; jact["dur"] = a.action.duration_sec;
        jact["int"] = a.action.interruptible; jact["par"] = a.action.param;
        jact["pi"] = a.action.path_index; jact["ep"] = a.action.edge_progress;
        jact["ws"] = a.action.waiting_signal; jact["we"] = a.action.wait_elapsed_sec;
        jact["br"] = a.action.riding_bus_route; jact["bi"] = a.action.riding_bus_id;
        jact["as"] = a.action.alight_stop_node; jact["slot"] = a.action.using_affordance_slot;
        JsonValue jpath = JsonValue::make_array();
        for (NodeId nid : a.action.path) jpath.push_back(nid);
        jact["path"] = std::move(jpath);
        ja["act"] = std::move(jact);

        // Ties
        JsonValue jties = JsonValue::make_array();
        for (uint8_t k = 0; k < a.ties.count; ++k) {
            const auto& t = a.ties.ties[k];
            JsonValue jt = JsonValue::make_array();
            jt.push_back(t.target_id); jt.push_back(static_cast<uint32_t>(t.type));
            jt.push_back(t.familiarity); jt.push_back(t.affinity); jt.push_back(t.trust); jt.push_back(t.last_interaction_sec);
            jties.push_back(std::move(jt));
        }
        ja["ties"] = std::move(jties);

        // Memories
        JsonValue jmem = JsonValue::make_array();
        for (uint8_t k = 0; k < a.memory.count; ++k) {
            const auto& m = a.memory.entries[k];
            JsonValue jm = JsonValue::make_array();
            jm.push_back(m.timestamp_sec); jm.push_back(static_cast<uint32_t>(m.type));
            jm.push_back(m.subject_id); jm.push_back(m.place_id); jm.push_back(m.salience); jm.push_back(m.valence_delta);
            jmem.push_back(std::move(jm));
        }
        ja["mem"] = std::move(jmem);

        ja["vmask"] = static_cast<double>(a.summary.visited_mask);
        jagents.push_back(std::move(ja));
    }
    root["agents"] = std::move(jagents);
    root["checksum"] = std::to_string(compute_world_hash());
    out_json = root.dump(false);
    return true;
}

bool UrbanAIEngine::load_state_json(const std::string& json_text, std::string& err) {
    JsonValue root;
    if (!JsonValue::parse(json_text, root, err)) return false;
    if (root.get_int("schema_version", 0) != 1) { err = "Unsupported save schema version"; return false; }

    cfg_.seed = root.get_u64("seed", cfg_.seed);
    next_agent_id_ = root.get_u32("next_agent_id", 1);
    world_.load_dynamic_state(root.at("world"));
    social_.load_state(root.at("social"));
    if (root.contains("player")) {
        const auto& jp = root.at("player");
        player_.active = jp.get_bool("active", false);
        player_.position = {jp.get_float("x", 500.0f), jp.get_float("y", 500.0f)};
    }

    agents_.clear();
    agent_index_.clear();
    for (const auto& ja : root.at("agents").as_array()) {
        AgentState a;
        a.id_data.id = ja.get_u32("id", 0);
        a.id_data.name = ja.get_string("name", "Citizen");
        a.id_data.age = static_cast<uint8_t>(ja.get_u32("age", 30));
        a.id_data.role = static_cast<AgentRole>(ja.get_u32("role", 0));
        a.id_data.home_affordance = ja.get_u32("home", kInvalidId);
        a.id_data.work_affordance = ja.get_u32("work", kInvalidId);
        a.id_data.has_car = ja.get_bool("car", false);
        a.id_data.has_bike = ja.get_bool("bike", false);
        a.id_data.budget_tier = static_cast<uint8_t>(ja.get_u32("budget", 1));
        a.id_data.interests_mask = ja.get_u32("int", 0);
        a.id_data.long_term_goal.tag = ja.get_string("ltg", "balanced_life");

        const auto& jp = ja.at("pers").as_array();
        if (jp.size() >= 7) {
            a.id_data.personality = {jp[0].as_float(), jp[1].as_float(), jp[2].as_float(), jp[3].as_float(),
                                     jp[4].as_float(), jp[5].as_float(), jp[6].as_float()};
        }
        const auto& jh = ja.at("hab").as_array();
        if (jh.size() >= 8) {
            a.id_data.habits = {jh[0].as_float(), jh[1].as_float(), jh[2].as_float(), jh[3].as_float(),
                                jh[4].as_bool(), jh[5].as_bool(), jh[6].as_bool(), jh[7].as_bool()};
        }
        const auto& jn = ja.at("needs").as_array();
        if (jn.size() >= 6) {
            a.needs = {jn[0].as_float(), jn[1].as_float(), jn[2].as_float(), jn[3].as_float(), jn[4].as_float(), jn[5].as_float()};
        }
        a.emotion.valence = ja.get_float("ev", 0.0f);
        a.emotion.arousal = ja.get_float("ea", 0.25f);
        a.pos = {ja.get_float("x", 0.0f), ja.get_float("y", 0.0f)};
        a.vel = {ja.get_float("vx", 0.0f), ja.get_float("vy", 0.0f)};
        a.current_node = ja.get_u32("node", 0);
        a.district_id = ja.get_u32("dist", 0);
        a.indoor = ja.get_bool("in", false);
        a.in_vehicle = ja.get_bool("veh", false);
        a.current_mode = static_cast<TransportMode>(ja.get_u32("mode", 0));
        a.lod = static_cast<LodTier>(ja.get_u32("lod", 2));
        a.prev_lod = a.lod;
        a.lod0_grace_timer = ja.get_float("grace", 0.0f);
        a.visual_spawned = ja.get_bool("vis", false);
        a.external_tactical_override = ja.get_bool("ovr", false);
        a.group_id = ja.get_u32("gid", kInvalidId);
        a.active_appointment_id = ja.get_u32("apid", kInvalidId);
        a.conversation_id = ja.get_u32("cid", kInvalidId);
        a.known_hazard_id = ja.get_u32("hzid", kInvalidId);
        a.hazard_reported = ja.get_bool("hzrep", false);
        a.last_social_sec = ja.get_double("lsoc", -300.0);
        a.last_curiosity_sec = ja.get_double("lcur", -600.0);
        a.last_event_sec = ja.get_float("lev", -1000.0f);
        a.last_completed_action = static_cast<ActionType>(ja.get_u32("lca", 0));
        a.fail_streak = ja.get_u32("fail", 0);

        a.plan.goal = static_cast<GoalType>(ja.get_u32("goal", 0));
        a.plan.step_index = ja.get_u32("sidx", 0);
        a.plan.goal_elapsed_sec = ja.get_float("gel", 0.0f);
        a.plan.replan_cooldown_sec = ja.get_float("rcd", 0.0f);
        for (const auto& js : ja.at("steps").as_array()) {
            const auto& arr = js.as_array();
            if (arr.size() >= 8) {
                a.plan.steps.push_back({static_cast<ActionType>(arr[0].as_u32()), arr[1].as_u32(), arr[2].as_u32(),
                                        arr[3].as_u32(), static_cast<TransportMode>(arr[4].as_u32()),
                                        arr[5].as_float(), arr[6].as_bool(), arr[7].as_u32()});
            }
        }
        const auto& jact = ja.at("act");
        a.action.type = static_cast<ActionType>(jact.get_u32("t", 0));
        a.action.target_node = jact.get_u32("tn", kInvalidId);
        a.action.target_aff = jact.get_u32("ta", kInvalidId);
        a.action.target_agent = jact.get_u32("tag", kInvalidAgent);
        a.action.mode = static_cast<TransportMode>(jact.get_u32("m", 0));
        a.action.elapsed_sec = jact.get_float("el", 0.0f);
        a.action.duration_sec = jact.get_float("dur", 4.0f);
        a.action.interruptible = jact.get_bool("int", true);
        a.action.param = jact.get_u32("par", 0);
        a.action.path_index = jact.get_u32("pi", 0);
        a.action.edge_progress = jact.get_float("ep", 0.0f);
        a.action.waiting_signal = jact.get_bool("ws", false);
        a.action.wait_elapsed_sec = jact.get_float("we", 0.0f);
        a.action.riding_bus_route = jact.get_u32("br", kInvalidId);
        a.action.riding_bus_id = jact.get_u32("bi", kInvalidId);
        a.action.alight_stop_node = jact.get_u32("as", kInvalidId);
        a.action.using_affordance_slot = jact.get_bool("slot", false);
        for (const auto& nid : jact.at("path").as_array()) a.action.path.push_back(nid.as_u32());

        a.ties.count = 0;
        for (const auto& jt : ja.at("ties").as_array()) {
            const auto& arr = jt.as_array();
            if (arr.size() >= 6 && a.ties.count < kMaxSocialTies) {
                a.ties.ties[a.ties.count++] = {arr[0].as_u32(), static_cast<RelationType>(arr[1].as_u32()),
                                               arr[2].as_float(), arr[3].as_float(), arr[4].as_float(), arr[5].as_double()};
            }
        }
        a.memory.count = 0;
        for (const auto& jm : ja.at("mem").as_array()) {
            const auto& arr = jm.as_array();
            if (arr.size() >= 6 && a.memory.count < kMaxMemories) {
                a.memory.entries[a.memory.count++] = {arr[0].as_double(), static_cast<MemoryType>(arr[1].as_u32()),
                                                      arr[2].as_u32(), arr[3].as_u32(), arr[4].as_float(), arr[5].as_float()};
            }
        }
        a.summary.visited_mask = static_cast<uint64_t>(ja.get_double("vmask", 0.0));
        agent_index_[a.id_data.id] = agents_.size();
        agents_.push_back(std::move(a));
    }

    rebuild_index_and_grid();
    std::string expected_sum = root.get_string("checksum", "");
    std::string actual_sum = std::to_string(compute_world_hash());
    if (!expected_sum.empty() && expected_sum != actual_sum) {
        err = "Save checksum mismatch: expected " + expected_sum + ", got " + actual_sum;
        return false;
    }
    return true;
}

bool UrbanAIEngine::save_to_file(const std::string& path, std::string& err) const {
    std::string data;
    if (!save_state_json(data)) { err = "Failed to serialize state"; return false; }
    std::ofstream ofs(path);
    if (!ofs.is_open()) { err = "Failed to open save file: " + path; return false; }
    ofs << data;
    return ofs.good();
}

bool UrbanAIEngine::load_from_file(const std::string& path, std::string& err) {
    std::ifstream ifs(path);
    if (!ifs.is_open()) { err = "Failed to open save file: " + path; return false; }
    std::ostringstream oss;
    oss << ifs.rdbuf();
    return load_state_json(oss.str(), err);
}

JsonValue UrbanAIEngine::capture_city_metadata() const {
    JsonValue j = JsonValue::make_object();
    j["name"] = world_.city_name;
    j["min_x"] = world_.bounds_min.x; j["min_y"] = world_.bounds_min.y;
    j["max_x"] = world_.bounds_max.x; j["max_y"] = world_.bounds_max.y;

    JsonValue jn = JsonValue::make_array();
    for (const auto& n : world_.nodes) {
        JsonValue o = JsonValue::make_object();
        o["id"] = n.id; o["x"] = n.pos.x; o["y"] = n.pos.y; o["t"] = static_cast<uint32_t>(n.type);
        jn.push_back(std::move(o));
    }
    j["nodes"] = std::move(jn);

    JsonValue je = JsonValue::make_array();
    for (const auto& e : world_.edges) {
        if (e.id >= 100000u) continue;
        JsonValue o = JsonValue::make_object();
        o["a"] = e.from; o["b"] = e.to; o["cw"] = e.is_crosswalk; o["sig"] = e.signal_id;
        je.push_back(std::move(o));
    }
    j["edges"] = std::move(je);

    JsonValue ja = JsonValue::make_array();
    for (const auto& a : world_.affordances) {
        JsonValue o = JsonValue::make_object();
        o["id"] = a.id; o["name"] = a.name; o["type"] = to_string(a.type);
        o["x"] = a.pos.x; o["y"] = a.pos.y; o["in"] = a.indoor;
        ja.push_back(std::move(o));
    }
    j["affordances"] = std::move(ja);
    return j;
}

JsonValue UrbanAIEngine::capture_replay_frame(uint32_t max_agents) const {
    JsonValue f = JsonValue::make_object();
    f["tick"] = static_cast<uint64_t>(world_.clock.tick);
    f["t"] = std::round(world_.clock.sim_time_sec * 10.0) / 10.0;
    f["hour"] = std::round(world_.clock.hour_of_day() * 100.0) / 100.0;
    f["weather"] = to_string(world_.weather.current);
    f["px"] = std::round(player_.position.x * 10.0) / 10.0;
    f["py"] = std::round(player_.position.y * 10.0) / 10.0;

    JsonValue jsigs = JsonValue::make_array();
    for (const auto& s : world_.signals) jsigs.push_back(s.ped_green ? 1 : 0);
    f["sigs"] = std::move(jsigs);

    JsonValue jbuses = JsonValue::make_array();
    for (const auto& b : world_.buses) {
        JsonValue jb = JsonValue::make_array();
        jb.push_back(b.id); jb.push_back(b.route_id);
        jb.push_back(std::round(b.pos.x * 10.0) / 10.0);
        jb.push_back(std::round(b.pos.y * 10.0) / 10.0);
        jb.push_back(b.at_stop() ? 1 : 0);
        jbuses.push_back(std::move(jb));
    }
    f["buses"] = std::move(jbuses);

    JsonValue jhz = JsonValue::make_array();
    for (const auto& hz : social_.hazards) {
        if (!hz.active) continue;
        JsonValue o = JsonValue::make_object();
        o["x"] = hz.pos.x; o["y"] = hz.pos.y; o["r"] = hz.radius; o["tag"] = hz.crime_tag;
        jhz.push_back(std::move(o));
    }
    f["hazards"] = std::move(jhz);

    JsonValue ja = JsonValue::make_array();
    uint32_t limit = std::min<uint32_t>(max_agents, static_cast<uint32_t>(agents_.size()));
    for (uint32_t i = 0; i < limit; ++i) {
        const auto& a = agents_[i];
        JsonValue row = JsonValue::make_array();
        row.push_back(a.id_data.id);
        row.push_back(std::round(a.pos.x * 10.0) / 10.0);
        row.push_back(std::round(a.pos.y * 10.0) / 10.0);
        row.push_back(static_cast<uint32_t>(a.lod));
        row.push_back(static_cast<uint32_t>(a.plan.goal));
        row.push_back(static_cast<uint32_t>(a.action.type));
        row.push_back(static_cast<uint32_t>(a.emotion.mood()));
        row.push_back(a.indoor ? 1 : 0);
        row.push_back(a.external_tactical_override ? 1 : 0);
        ja.push_back(std::move(row));
    }
    f["agents"] = std::move(ja);

    JsonValue jtr = JsonValue::make_array();
    // Export up to 6 recent trace cards per frame for inspector
    size_t tstart = trace_buf_.size() > 6 ? trace_buf_.size() - 6 : 0;
    for (size_t i = tstart; i < trace_buf_.size(); ++i) {
        const auto& tr = trace_buf_[i];
        JsonValue jt = JsonValue::make_object();
        jt["id"] = tr.agent_id;
        jt["goal"] = to_string(tr.chosen_goal);
        jt["reason"] = tr.reason;
        JsonValue cands = JsonValue::make_array();
        for (uint8_t k = 0; k < tr.candidate_count; ++k) {
            const auto& c = tr.top_candidates[k];
            JsonValue jc = JsonValue::make_object();
            jc["g"] = to_string(c.goal);
            jc["s"] = std::round(c.total * 100.0) / 100.0;
            jc["n"] = std::round(c.need_score * 100.0) / 100.0;
            jc["p"] = std::round(c.personality_score * 100.0) / 100.0;
            jc["c"] = std::round(c.curiosity_score * 100.0) / 100.0;
            jc["e"] = std::round(c.env_score * 100.0) / 100.0;
            cands.push_back(std::move(jc));
        }
        jt["cands"] = std::move(cands);
        jtr.push_back(std::move(jt));
    }
    f["traces"] = std::move(jtr);

    JsonValue jev = JsonValue::make_array();
    for (const auto& ev : frame_events_) {
        JsonValue je = JsonValue::make_object();
        je["type"] = to_string(ev.type);
        je["x"] = ev.pos.x; je["y"] = ev.pos.y; je["msg"] = ev.summary;
        jev.push_back(std::move(je));
    }
    f["events"] = std::move(jev);
    return f;
}

} // namespace urbanai
