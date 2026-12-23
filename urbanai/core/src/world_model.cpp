#include "urbanai/world_model.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

namespace urbanai {

void WeatherSystem::update(double sim_time_sec, uint64_t seed) {
    if (external_override) return;
    if (sim_time_sec < next_change_sec) return;
    SplitMix64 rng(SplitMix64::hash_combine(seed, static_cast<uint64_t>(sim_time_sec) + 0xBEEFull));
    float roll = rng.next_float();
    if (roll < 0.56f) {
        current = WeatherType::Clear;
        intensity = 0.0f;
    } else if (roll < 0.80f) {
        current = WeatherType::Cloudy;
        intensity = 0.25f;
    } else if (roll < 0.95f) {
        current = WeatherType::Rain;
        intensity = rng.range(0.45f, 0.85f);
    } else {
        current = WeatherType::Storm;
        intensity = rng.range(0.85f, 1.0f);
    }
    next_change_sec = sim_time_sec + static_cast<double>(rng.range(3600.0f, 10800.0f));
}

void WeatherSystem::set_weather(WeatherType w, float intens, bool override_auto) {
    current = w;
    intensity = clamp01(intens);
    external_override = override_auto;
}

namespace {
bool parse_affordance_obj(const JsonValue& j, AffordanceObject& a, std::string& err) {
    if (!j.is_object()) { err = "Affordance entry must be an object"; return false; }
    a.id = j.get_u32("id", 0);
    a.name = j.get_string("name", "Unnamed");
    a.type = parse_affordance_type(j.get_string("type", "Custom"));
    a.node_id = j.get_u32("node_id", 0);
    a.district_id = j.get_u32("district_id", 0);
    a.pos.x = j.get_float("x", 0.0f);
    a.pos.y = j.get_float("y", 0.0f);
    a.capacity = std::max(1u, j.get_u32("capacity", 4));
    a.open_hour = j.get_float("open_hour", 0.0f);
    a.close_hour = j.get_float("close_hour", 24.0f);
    a.indoor = j.get_bool("indoor", false);
    a.sheltered = j.get_bool("sheltered", a.indoor);
    a.cost = j.get_float("cost", 0.0f);
    a.novelty_appeal = clamp01(j.get_float("novelty_appeal", 0.2f));
    a.interests_mask = kIntNone;
    if (j.contains("interest_tags") && j.at("interest_tags").is_array()) {
        for (const auto& t : j.at("interest_tags").as_array()) {
            a.interests_mask |= interest_tag_to_bit(t.as_string());
        }
    }
    a.provided_actions.clear();
    if (j.contains("provided_actions") && j.at("provided_actions").is_array()) {
        for (const auto& pa : j.at("provided_actions").as_array()) {
            a.provided_actions.push_back(pa.as_string());
        }
    }
    if (j.contains("need_effects") && j.at("need_effects").is_object()) {
        const auto& ne = j.at("need_effects");
        a.need_effects.satiety = ne.get_float("satiety", 0.0f);
        a.need_effects.energy = ne.get_float("energy", 0.0f);
        a.need_effects.social = ne.get_float("social", 0.0f);
        a.need_effects.leisure = ne.get_float("leisure", 0.0f);
        a.need_effects.comfort = ne.get_float("comfort", 0.0f);
        a.need_effects.safety = ne.get_float("safety", 0.0f);
    }
    return true;
}
} // namespace

bool WorldModel::load_from_json(const JsonValue& root, std::string& err) {
    if (!root.is_object()) { err = "City JSON root must be object"; return false; }
    city_name = root.get_string("name", "UrbanAI City");

    if (root.contains("bounds")) {
        const auto& b = root.at("bounds");
        bounds_min = {b.get_float("min_x", 0.0f), b.get_float("min_y", 0.0f)};
        bounds_max = {b.get_float("max_x", 1000.0f), b.get_float("max_y", 1000.0f)};
    }

    districts.clear();
    for (const auto& jd : root.at("districts").as_array()) {
        District d;
        d.id = jd.get_u32("id", 0);
        d.name = jd.get_string("name", "District");
        d.center = {jd.get_float("center_x", 500.0f), jd.get_float("center_y", 500.0f)};
        d.radius = jd.get_float("radius", 200.0f);
        d.base_density = jd.get_float("base_density", 1.0f);
        d.congestion = 0.2f;
        districts.push_back(std::move(d));
    }

    nodes.clear();
    node_index.clear();
    for (const auto& jn : root.at("nodes").as_array()) {
        NavNode n;
        n.id = jn.get_u32("id", 0);
        n.name = jn.get_string("name", "");
        n.pos = {jn.get_float("x", 0.0f), jn.get_float("y", 0.0f)};
        n.district_id = jn.get_u32("district_id", 0);
        n.type = parse_node_type(jn.get_string("type", "Street"));
        node_index[n.id] = nodes.size();
        nodes.push_back(std::move(n));
    }

    edges.clear();
    edge_index.clear();
    EdgeId next_edge_id = 0;
    auto push_edge = [&](EdgeId eid, NodeId from, NodeId to, uint8_t mask, float spd, bool cw, SignalId sig, float scenic) {
        const auto* na = get_node(from);
        const auto* nb = get_node(to);
        if (!na || !nb) return;
        NavEdge e;
        e.id = eid;
        e.from = from;
        e.to = to;
        e.length = std::max(1.0f, Vec2::dist(na->pos, nb->pos));
        e.mode_mask = mask;
        e.speed_limit = spd;
        e.is_crosswalk = cw;
        e.signal_id = sig;
        e.scenic = scenic;
        e.blocked = false;
        size_t idx = edges.size();
        edge_index[e.id] = idx;
        edges.push_back(e);
        nodes[node_index.at(from)].out_edges.push_back(e.id);
    };

    for (const auto& je : root.at("edges").as_array()) {
        EdgeId eid = je.get_u32("id", next_edge_id);
        next_edge_id = std::max(next_edge_id, eid + 1);
        NodeId from = je.get_u32("from", 0);
        NodeId to = je.get_u32("to", 0);
        bool bidir = je.get_bool("bidirectional", true);
        uint8_t mask = 0;
        for (const auto& m : je.at("modes").as_array()) {
            mask |= static_cast<uint8_t>(1u << static_cast<uint8_t>(parse_transport_mode(m.as_string())));
        }
        if (mask == 0) mask = 1u;
        float spd = je.get_float("speed_limit", 10.0f);
        bool cw = je.get_bool("is_crosswalk", false);
        SignalId sig = static_cast<SignalId>(je.get_int("signal_id", -1));
        float scenic = je.get_float("scenic", 0.0f);
        push_edge(eid, from, to, mask, spd, cw, sig, scenic);
        if (bidir) {
            push_edge(100000u + eid, to, from, mask, spd, cw, sig, scenic);
        }
    }

    signals.clear();
    signal_index.clear();
    for (const auto& js : root.at("signals").as_array()) {
        TrafficSignal s;
        s.id = static_cast<SignalId>(js.get_int("id", 0));
        s.node_id = js.get_u32("node_id", 0);
        s.cycle_sec = std::max(10.0f, js.get_float("cycle_sec", 40.0f));
        s.green_sec = clampf(js.get_float("green_sec", 18.0f), 4.0f, s.cycle_sec - 4.0f);
        s.phase_offset_sec = js.get_float("phase_offset_sec", 0.0f);
        s.update(0.0);
        signal_index[s.id] = signals.size();
        signals.push_back(s);
    }

    bus_routes.clear();
    buses.clear();
    BusId next_bus = 1;
    for (const auto& jr : root.at("bus_routes").as_array()) {
        BusRoute r;
        r.id = jr.get_u32("id", 0);
        r.name = jr.get_string("name", "Bus Route");
        for (const auto& s : jr.at("stops").as_array()) r.stops.push_back(s.as_u32());
        if (jr.contains("path")) {
            for (const auto& p : jr.at("path").as_array()) r.path.push_back(p.as_u32());
        } else {
            r.path = r.stops;
        }
        r.headway_sec = jr.get_float("headway_sec", 240.0f);
        r.speed_mps = jr.get_float("speed_mps", 11.5f);
        r.bus_count = std::max(1u, jr.get_u32("bus_count", 2));
        bus_routes.push_back(r);

        if (r.path.size() >= 2) {
            for (uint32_t k = 0; k < r.bus_count; ++k) {
                BusState bs;
                bs.id = next_bus++;
                bs.route_id = r.id;
                bs.path_index = static_cast<uint32_t>((k * r.path.size()) / r.bus_count);
                bs.edge_progress = 0.0f;
                const auto* n = get_node(r.path[bs.path_index]);
                bs.pos = n ? n->pos : Vec2{};
                buses.push_back(bs);
            }
        }
    }

    affordances.clear();
    aff_index.clear();
    for (const auto& ja : root.at("affordances").as_array()) {
        AffordanceObject a;
        if (!parse_affordance_obj(ja, a, err)) return false;
        register_affordance(a);
    }

    return !nodes.empty();
}

bool WorldModel::load_from_file(const std::string& path, std::string& err) {
    JsonValue j;
    if (!JsonValue::load_file(path, j, err)) return false;
    return load_from_json(j, err);
}

bool WorldModel::register_affordance(const AffordanceObject& aff) {
    if (aff_index.count(aff.id)) {
        affordances[aff_index.at(aff.id)] = aff;
        return true;
    }
    aff_index[aff.id] = affordances.size();
    affordances.push_back(aff);
    return true;
}

bool WorldModel::register_affordance_json(const JsonValue& j, std::string& err) {
    AffordanceObject a;
    if (!parse_affordance_obj(j, a, err)) return false;
    return register_affordance(a);
}

void WorldModel::set_edge_blocked(EdgeId edge_id, bool blocked) {
    if (auto it = edge_index.find(edge_id); it != edge_index.end()) {
        edges[it->second].blocked = blocked;
    }
    // Also mirror reverse auto-created edge if present
    EdgeId rev = (edge_id >= 100000u) ? (edge_id - 100000u) : (edge_id + 100000u);
    if (auto it = edge_index.find(rev); it != edge_index.end()) {
        edges[it->second].blocked = blocked;
    }
}

void WorldModel::set_node_edges_blocked(NodeId node_id, bool blocked) {
    const auto* n = get_node(node_id);
    if (!n) return;
    for (EdgeId eid : n->out_edges) {
        set_edge_blocked(eid, blocked);
    }
}

void WorldModel::reset_all_blocks() {
    for (auto& e : edges) e.blocked = false;
}

void WorldModel::tick_rhythm(float sim_dt_sec, uint64_t seed) {
    clock.tick++;
    clock.sim_time_sec += static_cast<double>(sim_dt_sec);

    weather.update(clock.sim_time_sec, seed);

    for (auto& sig : signals) {
        sig.update(clock.sim_time_sec);
    }

    // Independent time-of-day + weather congestion per district
    float hour = clock.hour_of_day();
    float rush = 0.0f;
    if (!clock.is_weekend()) {
        float am = std::exp(-((hour - 8.5f) * (hour - 8.5f)) / 1.8f);
        float pm = std::exp(-((hour - 18.0f) * (hour - 18.0f)) / 2.2f);
        rush = std::max(am, pm);
    } else {
        rush = 0.45f * std::exp(-((hour - 14.5f) * (hour - 14.5f)) / 9.0f);
    }
    float weather_bump = weather.is_raining() ? 0.18f * weather.intensity : 0.0f;
    for (auto& d : districts) {
        d.congestion = clamp01(0.14f + 0.58f * rush * d.base_density + weather_bump);
    }

    // Independent autonomous bus fleet (runs regardless of NPC presence!)
    for (auto& b : buses) {
        if (b.route_id >= bus_routes.size()) continue;
        const auto& r = bus_routes[b.route_id];
        if (r.path.size() < 2) continue;

        if (b.dwell_timer > 0.0f) {
            b.dwell_timer -= sim_dt_sec;
            if (b.dwell_timer <= 0.0f) {
                b.dwell_timer = 0.0f;
                b.current_stop = kInvalidId;
            }
            continue;
        }

        NodeId from_n = r.path[b.path_index];
        NodeId to_n = r.path[(b.path_index + 1) % r.path.size()];
        const auto* na = get_node(from_n);
        const auto* nb = get_node(to_n);
        if (!na || !nb) continue;

        float dist = std::max(1.0f, Vec2::dist(na->pos, nb->pos));
        float cong = na->district_id < districts.size() ? districts[na->district_id].congestion : 0.2f;
        float speed_mul = (1.0f - 0.35f * cong) * (weather.is_raining() ? 0.85f : 1.0f);
        float eff_spd = std::max(3.5f, r.speed_mps * speed_mul);

        b.edge_progress += (eff_spd * sim_dt_sec) / dist;
        if (b.edge_progress >= 1.0f) {
            b.edge_progress = 0.0f;
            b.path_index = static_cast<uint32_t>((b.path_index + 1) % r.path.size());
            NodeId arrived = r.path[b.path_index];
            const auto* narr = get_node(arrived);
            if (narr) b.pos = narr->pos;

            // Check if arrived node is a scheduled bus stop
            bool is_stop = false;
            for (NodeId sn : r.stops) if (sn == arrived) { is_stop = true; break; }
            if (is_stop) {
                b.current_stop = arrived;
                SplitMix64 drng(SplitMix64::for_agent_tick(seed, 50000u + b.id, clock.tick, 77));
                b.dwell_timer = 14.0f + drng.range(0.0f, 8.0f); // Doors open for boarding
                if (cong > 0.55f && drng.next_float() < 0.25f) {
                    b.delay_sec = std::min(180.0f, b.delay_sec + drng.range(10.0f, 35.0f));
                } else {
                    b.delay_sec = std::max(0.0f, b.delay_sec - 5.0f);
                }
            }
        } else {
            b.pos = na->pos + (nb->pos - na->pos) * b.edge_progress;
        }
    }
}

const NavNode* WorldModel::get_node(NodeId id) const {
    auto it = node_index.find(id);
    return it != node_index.end() ? &nodes[it->second] : nullptr;
}

const NavEdge* WorldModel::get_edge(EdgeId id) const {
    auto it = edge_index.find(id);
    return it != edge_index.end() ? &edges[it->second] : nullptr;
}

const TrafficSignal* WorldModel::get_signal(SignalId id) const {
    auto it = signal_index.find(id);
    return it != signal_index.end() ? &signals[it->second] : nullptr;
}

AffordanceObject* WorldModel::get_affordance_mut(AffordanceId id) {
    auto it = aff_index.find(id);
    return it != aff_index.end() ? &affordances[it->second] : nullptr;
}

const AffordanceObject* WorldModel::get_affordance(AffordanceId id) const {
    auto it = aff_index.find(id);
    return it != aff_index.end() ? &affordances[it->second] : nullptr;
}

DistrictId WorldModel::find_district(Vec2 pos) const {
    DistrictId best = 0;
    float best_d = 1e9f;
    for (const auto& d : districts) {
        float dist = Vec2::dist_sq(pos, d.center);
        if (dist < best_d) { best_d = dist; best = d.id; }
    }
    return best;
}

NodeId WorldModel::find_nearest_node(Vec2 pos) const {
    NodeId best = 0;
    float best_d = 1e12f;
    for (const auto& n : nodes) {
        float d = Vec2::dist_sq(pos, n.pos);
        if (d < best_d) { best_d = d; best = n.id; }
    }
    return best;
}

const NavEdge* WorldModel::find_edge_between(NodeId a, NodeId b) const {
    const auto* na = get_node(a);
    if (!na) return nullptr;
    for (EdgeId eid : na->out_edges) {
        const auto* e = get_edge(eid);
        if (e && e->to == b) return e;
    }
    return nullptr;
}

bool WorldModel::reserve_slot(AffordanceId aff_id, AgentId agent_id, bool allow_queue) {
    auto* a = get_affordance_mut(aff_id);
    if (!a) return false;
    if (a->has_occupant(agent_id)) return true;

    // Pop queue head if agent reached front and space opened
    if (a->occupants.size() < a->capacity) {
        if (!a->wait_queue.empty()) {
            if (a->wait_queue.front() == agent_id) {
                a->wait_queue.pop_front();
                a->occupants.push_back(agent_id);
                return true;
            }
            if (!allow_queue) return false;
            if (!is_agent_queued(aff_id, agent_id)) a->wait_queue.push_back(agent_id);
            return false;
        }
        a->occupants.push_back(agent_id);
        return true;
    }
    if (allow_queue && !is_agent_queued(aff_id, agent_id) && a->wait_queue.size() < 24) {
        a->wait_queue.push_back(agent_id);
    }
    return false;
}

void WorldModel::release_slot(AffordanceId aff_id, AgentId agent_id) {
    auto* a = get_affordance_mut(aff_id);
    if (!a) return;
    a->occupants.erase(std::remove(a->occupants.begin(), a->occupants.end(), agent_id), a->occupants.end());
    a->wait_queue.erase(std::remove(a->wait_queue.begin(), a->wait_queue.end(), agent_id), a->wait_queue.end());
}

bool WorldModel::is_agent_queued(AffordanceId aff_id, AgentId agent_id) const {
    const auto* a = get_affordance(aff_id);
    if (!a) return false;
    for (AgentId q : a->wait_queue) if (q == agent_id) return true;
    return false;
}

void WorldModel::cancel_all_for_agent(AgentId agent_id) {
    for (auto& a : affordances) {
        a.occupants.erase(std::remove(a.occupants.begin(), a.occupants.end(), agent_id), a.occupants.end());
        a.wait_queue.erase(std::remove(a.wait_queue.begin(), a.wait_queue.end(), agent_id), a.wait_queue.end());
    }
}

AffordanceId WorldModel::find_best_affordance(AffordanceType type, Vec2 from, float hour,
                                              uint32_t interests_mask, const MemoryRing& mem,
                                              const LongTermSummary& summary, bool prefer_sheltered,
                                              bool prefer_novel, AffordanceId exclude) const {
    AffordanceId best = kInvalidId;
    float best_score = -1e9f;
    for (const auto& a : affordances) {
        if (a.type != type) continue;
        if (a.id == exclude) continue;
        if (!a.is_open(hour)) continue;
        if (a.occupants.size() >= a.capacity && a.wait_queue.size() >= 10) continue;

        float dist = Vec2::dist(from, a.pos);
        float score = 1.0f - std::min(1.0f, dist / 1100.0f) * 0.55f;
        score -= a.occupancy_ratio() * 0.35f;
        score += mem.place_bias(a.id) * 0.6f;

        uint32_t overlap = interests_mask & a.interests_mask;
        if (overlap != 0) {
            int bits = 0;
            for (uint32_t m = overlap; m != 0; m &= (m - 1)) ++bits;
            score += 0.14f * std::min(3, bits);
        }
        if (prefer_sheltered && a.sheltered) score += 0.35f;
        if (prefer_novel) {
            score += (summary.has_visited(a.id) ? -0.25f : 0.48f) * (0.4f + 0.6f * a.novelty_appeal);
        }
        if (score > best_score) {
            best_score = score;
            best = a.id;
        }
    }
    return best;
}

AffordanceId WorldModel::find_best_shelter(Vec2 from, float hour) const {
    AffordanceId best = kInvalidId;
    float best_d = 1e9f;
    for (const auto& a : affordances) {
        if (!a.sheltered || !a.is_open(hour)) continue;
        if (a.type == AffordanceType::Residence || a.type == AffordanceType::Workplace) continue;
        if (a.occupants.size() >= a.capacity) continue;
        float d = Vec2::dist(from, a.pos);
        if (d < best_d) { best_d = d; best = a.id; }
    }
    return best;
}

bool WorldModel::has_bus_at_stop(NodeId stop_node, BusRouteId route_id, BusId& out_bus_id) const {
    for (const auto& b : buses) {
        if (b.at_stop() && b.current_stop == stop_node &&
            (route_id == kInvalidId || b.route_id == route_id)) {
            out_bus_id = b.id;
            return true;
        }
    }
    return false;
}

void WorldModel::hash_state(StateHasher& h) const {
    h.mix_u64(clock.tick);
    h.mix_double(clock.sim_time_sec, 100.0);
    h.mix_u32(static_cast<uint32_t>(weather.current));
    h.mix_qfloat(weather.intensity);
    h.mix_double(weather.next_change_sec, 10.0);
    for (const auto& s : signals) h.mix_u32(s.ped_green ? 1u : 0u);
    for (const auto& b : buses) {
        h.mix_u32(b.id);
        h.mix_u32(b.path_index);
        h.mix_qfloat(b.edge_progress);
        h.mix_qfloat(b.dwell_timer);
        h.mix_u32(b.current_stop);
    }
    for (const auto& e : edges) {
        if (e.blocked) h.mix_u32(e.id);
    }
    for (const auto& a : affordances) {
        h.mix_u32(a.id);
        h.mix_u32(static_cast<uint32_t>(a.occupants.size()));
        for (AgentId occ : a.occupants) h.mix_u32(occ);
        h.mix_u32(static_cast<uint32_t>(a.wait_queue.size()));
        for (AgentId q : a.wait_queue) h.mix_u32(q);
    }
}

JsonValue WorldModel::save_dynamic_state() const {
    JsonValue j = JsonValue::make_object();
    j["tick"] = static_cast<uint64_t>(clock.tick);
    j["sim_time_sec"] = clock.sim_time_sec;
    j["start_hour"] = clock.start_hour;
    j["start_day"] = clock.start_day;
    j["weather_type"] = static_cast<uint32_t>(weather.current);
    j["weather_intensity"] = weather.intensity;
    j["weather_next_sec"] = weather.next_change_sec;
    j["weather_override"] = weather.external_override;

    JsonValue jbuses = JsonValue::make_array();
    for (const auto& b : buses) {
        JsonValue jb = JsonValue::make_object();
        jb["id"] = b.id;
        jb["path_index"] = b.path_index;
        jb["edge_progress"] = b.edge_progress;
        jb["dwell_timer"] = b.dwell_timer;
        jb["delay_sec"] = b.delay_sec;
        jb["current_stop"] = b.current_stop;
        jb["x"] = b.pos.x;
        jb["y"] = b.pos.y;
        jbuses.push_back(std::move(jb));
    }
    j["buses"] = std::move(jbuses);

    JsonValue jblocked = JsonValue::make_array();
    for (const auto& e : edges) {
        if (e.blocked) jblocked.push_back(e.id);
    }
    j["blocked_edges"] = std::move(jblocked);

    JsonValue jaff = JsonValue::make_array();
    for (const auto& a : affordances) {
        if (a.occupants.empty() && a.wait_queue.empty()) continue;
        JsonValue ja = JsonValue::make_object();
        ja["id"] = a.id;
        JsonValue occ = JsonValue::make_array();
        for (AgentId id : a.occupants) occ.push_back(id);
        JsonValue q = JsonValue::make_array();
        for (AgentId id : a.wait_queue) q.push_back(id);
        ja["occupants"] = std::move(occ);
        ja["queue"] = std::move(q);
        jaff.push_back(std::move(ja));
    }
    j["affordance_state"] = std::move(jaff);
    return j;
}

void WorldModel::load_dynamic_state(const JsonValue& j) {
    clock.tick = j.get_u64("tick", 0);
    clock.sim_time_sec = j.get_double("sim_time_sec", 0.0);
    clock.start_hour = j.get_float("start_hour", 7.5f);
    clock.start_day = static_cast<int>(j.get_int("start_day", 0));
    weather.current = static_cast<WeatherType>(j.get_u32("weather_type", 0));
    weather.intensity = j.get_float("weather_intensity", 0.0f);
    weather.next_change_sec = j.get_double("weather_next_sec", 7200.0);
    weather.external_override = j.get_bool("weather_override", false);

    for (auto& s : signals) s.update(clock.sim_time_sec);

    if (j.contains("buses")) {
        for (const auto& jb : j.at("buses").as_array()) {
            uint32_t bid = jb.get_u32("id", 0);
            for (auto& b : buses) {
                if (b.id == bid) {
                    b.path_index = jb.get_u32("path_index", 0);
                    b.edge_progress = jb.get_float("edge_progress", 0.0f);
                    b.dwell_timer = jb.get_float("dwell_timer", 0.0f);
                    b.delay_sec = jb.get_float("delay_sec", 0.0f);
                    b.current_stop = jb.get_u32("current_stop", kInvalidId);
                    b.pos = {jb.get_float("x", 0.0f), jb.get_float("y", 0.0f)};
                    break;
                }
            }
        }
    }

    reset_all_blocks();
    if (j.contains("blocked_edges")) {
        for (const auto& je : j.at("blocked_edges").as_array()) {
            EdgeId eid = je.as_u32();
            if (auto it = edge_index.find(eid); it != edge_index.end()) {
                edges[it->second].blocked = true;
            }
        }
    }

    for (auto& a : affordances) { a.occupants.clear(); a.wait_queue.clear(); }
    if (j.contains("affordance_state")) {
        for (const auto& ja : j.at("affordance_state").as_array()) {
            if (auto* a = get_affordance_mut(ja.get_u32("id", 0))) {
                for (const auto& o : ja.at("occupants").as_array()) a->occupants.push_back(o.as_u32());
                for (const auto& q : ja.at("queue").as_array()) a->wait_queue.push_back(q.as_u32());
            }
        }
    }
}

size_t WorldModel::memory_bytes() const {
    return sizeof(*this) +
           districts.capacity() * sizeof(District) +
           nodes.capacity() * sizeof(NavNode) +
           edges.capacity() * sizeof(NavEdge) +
           signals.capacity() * sizeof(TrafficSignal) +
           bus_routes.capacity() * sizeof(BusRoute) +
           buses.capacity() * sizeof(BusState) +
           affordances.capacity() * sizeof(AffordanceObject);
}

} // namespace urbanai
