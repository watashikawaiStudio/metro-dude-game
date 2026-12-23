#pragma once

#include "urbanai/identity.hpp"
#include "urbanai/json.hpp"
#include "urbanai/rng.hpp"
#include "urbanai/types.hpp"

#include <cstdint>
#include <deque>
#include <map>
#include <string>
#include <vector>

namespace urbanai {

struct District {
    DistrictId id = 0;
    std::string name;
    Vec2 center{};
    float radius = 200.0f;
    float base_density = 1.0f;
    float congestion = 0.2f; // [0..1], time-of-day + weather driven
};

struct NavNode {
    NodeId id = 0;
    std::string name;
    Vec2 pos{};
    DistrictId district_id = 0;
    NodeType type = NodeType::Street;
    std::vector<EdgeId> out_edges;
};

struct NavEdge {
    EdgeId id = 0;
    NodeId from = 0;
    NodeId to = 0;
    float length = 0.0f;
    uint8_t mode_mask = 0; // bit (1 << TransportMode)
    float speed_limit = 10.0f;
    bool is_crosswalk = false;
    SignalId signal_id = -1;
    float scenic = 0.0f;
    bool blocked = false;

    bool allows(TransportMode m) const {
        return !blocked && ((mode_mask & (1u << static_cast<uint8_t>(m))) != 0);
    }
};

struct TrafficSignal {
    SignalId id = 0;
    NodeId node_id = 0;
    float cycle_sec = 42.0f;
    float green_sec = 18.0f;
    float phase_offset_sec = 0.0f;
    bool ped_green = true;

    void update(double sim_time_sec) {
        double t = std::fmod(sim_time_sec + static_cast<double>(phase_offset_sec), static_cast<double>(cycle_sec));
        if (t < 0.0) t += static_cast<double>(cycle_sec);
        ped_green = (t < static_cast<double>(green_sec));
    }

    float time_until_green(double sim_time_sec) const {
        if (ped_green) return 0.0f;
        double t = std::fmod(sim_time_sec + static_cast<double>(phase_offset_sec), static_cast<double>(cycle_sec));
        if (t < 0.0) t += static_cast<double>(cycle_sec);
        return static_cast<float>(std::max(0.0, static_cast<double>(cycle_sec) - t));
    }
};

struct BusRoute {
    BusRouteId id = 0;
    std::string name;
    std::vector<NodeId> stops;
    std::vector<NodeId> path; // Closed loop of node IDs
    float headway_sec = 240.0f;
    float speed_mps = 11.5f;
    uint32_t bus_count = 2;
};

struct BusState {
    BusId id = 0;
    BusRouteId route_id = 0;
    uint32_t path_index = 0;
    float edge_progress = 0.0f; // [0..1]
    float dwell_timer = 0.0f;   // >0 means doors open at stop
    float delay_sec = 0.0f;     // Independent schedule delay
    NodeId current_stop = kInvalidId;
    Vec2 pos{};
    bool at_stop() const { return dwell_timer > 0.0f && current_stop != kInvalidId; }
};

struct AffordanceNeedEffect {
    float satiety = 0.0f;
    float energy = 0.0f;
    float social = 0.0f;
    float leisure = 0.0f;
    float comfort = 0.0f;
    float safety = 0.0f;
};

struct AffordanceObject {
    AffordanceId id = 0;
    std::string name;
    AffordanceType type = AffordanceType::Custom;
    NodeId node_id = 0;
    DistrictId district_id = 0;
    Vec2 pos{};
    uint32_t capacity = 4;
    float open_hour = 0.0f;
    float close_hour = 24.0f;
    bool indoor = false;
    bool sheltered = false;
    float cost = 0.0f;
    float novelty_appeal = 0.2f;
    uint32_t interests_mask = kIntNone;
    std::vector<std::string> provided_actions;
    AffordanceNeedEffect need_effects{};

    // Dynamic occupancy & fair FIFO wait queue (serialized on Save/Load)
    std::vector<AgentId> occupants;
    std::deque<AgentId> wait_queue;

    bool is_open(float hour) const {
        if (open_hour <= 0.0f && close_hour >= 24.0f) return true;
        if (open_hour < close_hour) return hour >= open_hour && hour < close_hour;
        return hour >= open_hour || hour < close_hour;
    }

    bool has_action(std::string_view act) const {
        for (const auto& a : provided_actions) if (a == act) return true;
        return false;
    }

    float occupancy_ratio() const {
        return capacity > 0 ? clamp01(static_cast<float>(occupants.size()) / static_cast<float>(capacity)) : 1.0f;
    }

    bool has_occupant(AgentId id) const {
        for (AgentId a : occupants) if (a == id) return true;
        return false;
    }
};

struct WorldClock {
    uint64_t tick = 0;
    double sim_time_sec = 0.0; // Total simulated seconds since start
    float start_hour = 7.5f;
    int start_day = 0; // 0=Mon..4=Fri, 5=Sat, 6=Sun

    float hour_of_day() const {
        double total_hours = static_cast<double>(start_hour) + sim_time_sec / 3600.0;
        double h = std::fmod(total_hours, 24.0);
        return static_cast<float>(h < 0.0 ? h + 24.0 : h);
    }

    int day_of_week() const {
        double total_hours = static_cast<double>(start_hour) + sim_time_sec / 3600.0;
        int days = static_cast<int>(std::floor(total_hours / 24.0));
        return (start_day + days) % 7;
    }

    bool is_weekend() const {
        int d = day_of_week();
        return d == 5 || d == 6;
    }
};

struct WeatherSystem {
    WeatherType current = WeatherType::Clear;
    float intensity = 0.0f;          // [0..1]
    double next_change_sec = 7200.0; // Independent world weather timer
    bool external_override = false;

    void update(double sim_time_sec, uint64_t seed);
    void set_weather(WeatherType w, float intens, bool override_auto = true);
    bool is_raining() const { return current == WeatherType::Rain || current == WeatherType::Storm; }
};

class WorldModel {
public:
    Vec2 bounds_min{0.0f, 0.0f};
    Vec2 bounds_max{1000.0f, 1000.0f};
    std::string city_name;

    std::vector<District> districts;
    std::vector<NavNode> nodes;
    std::vector<NavEdge> edges;
    std::vector<TrafficSignal> signals;
    std::vector<BusRoute> bus_routes;
    std::vector<BusState> buses;
    std::vector<AffordanceObject> affordances;

    std::map<NodeId, size_t> node_index;
    std::map<EdgeId, size_t> edge_index;
    std::map<AffordanceId, size_t> aff_index;
    std::map<SignalId, size_t> signal_index;

    WorldClock clock{};
    WeatherSystem weather{};

    bool load_from_json(const JsonValue& root, std::string& err);
    bool load_from_file(const std::string& path, std::string& err);

    // Data-driven runtime extension without touching core C++
    bool register_affordance(const AffordanceObject& aff);
    bool register_affordance_json(const JsonValue& j, std::string& err);

    // Dynamic world mutations
    void set_edge_blocked(EdgeId edge_id, bool blocked);
    void set_node_edges_blocked(NodeId node_id, bool blocked);
    void reset_all_blocks();

    // Independent World Rhythm tick (runs even with 0 NPCs!)
    void tick_rhythm(float sim_dt_sec, uint64_t seed);

    // Fast lookups
    const NavNode* get_node(NodeId id) const;
    const NavEdge* get_edge(EdgeId id) const;
    const TrafficSignal* get_signal(SignalId id) const;
    AffordanceObject* get_affordance_mut(AffordanceId id);
    const AffordanceObject* get_affordance(AffordanceId id) const;
    DistrictId find_district(Vec2 pos) const;
    NodeId find_nearest_node(Vec2 pos) const;
    const NavEdge* find_edge_between(NodeId a, NodeId b) const;

    // Resource reservation & FIFO queue
    bool reserve_slot(AffordanceId aff_id, AgentId agent_id, bool allow_queue = true);
    void release_slot(AffordanceId aff_id, AgentId agent_id);
    bool is_agent_queued(AffordanceId aff_id, AgentId agent_id) const;
    void cancel_all_for_agent(AgentId agent_id);

    // Best venue selection considering open hours, occupancy, interest, novelty, distance, memory
    AffordanceId find_best_affordance(AffordanceType type, Vec2 from, float hour,
                                      uint32_t interests_mask, const MemoryRing& mem,
                                      const LongTermSummary& summary, bool prefer_sheltered,
                                      bool prefer_novel, AffordanceId exclude = kInvalidId) const;

    AffordanceId find_best_shelter(Vec2 from, float hour) const;
    bool has_bus_at_stop(NodeId stop_node, BusRouteId route_id, BusId& out_bus_id) const;

    // Canonical serialization for Save/Load & Hashing
    void hash_state(StateHasher& h) const;
    JsonValue save_dynamic_state() const;
    void load_dynamic_state(const JsonValue& j);

    size_t memory_bytes() const;
};

} // namespace urbanai
