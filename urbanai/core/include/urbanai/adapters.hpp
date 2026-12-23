#pragma once

#include "urbanai/identity.hpp"
#include "urbanai/types.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace urbanai {

// Command issued by UrbanAI Core to the host game engine (UE5 or CLI Mock)
struct AgentCommand {
    AgentId agent_id = kInvalidAgent;
    LodTier lod = LodTier::LOD2_Abstract;
    ActionType action = ActionType::None;
    AnimPose anim_pose = AnimPose::Idle;
    Vec2 position{};
    Vec2 target_position{};
    Vec2 velocity{};
    float facing_rad = 0.0f;
    float desired_speed = 0.0f;
    float action_progress = 0.0f; // [0..1]
    AffordanceId target_affordance = kInvalidId;
    AgentId target_agent = kInvalidAgent;
    TransportMode transport_mode = TransportMode::Walk;
    bool indoor = false;
    bool tactical_override = false;
    bool spawn_visual = false;
    bool despawn_visual = false;
};

struct CrimeReport {
    uint64_t report_id = 0;
    double timestamp_sec = 0.0;
    AgentId reporter_id = kInvalidAgent;
    HazardId hazard_id = kInvalidId;
    DistrictId district_id = 0;
    Vec2 location{};
    CrimeSeverity severity = CrimeSeverity::Medium;
    std::string crime_tag;
};

struct TacticalTakeoverEvent {
    AgentId agent_id = kInvalidAgent;
    HazardId hazard_id = kInvalidId;
    Vec2 hazard_location{};
    std::string reason;
    bool take_over = true; // true = UE5 takes combat control, false = returned to UrbanAI
};

struct ExternalPlayerState {
    bool active = false;
    AgentId player_agent_id = 900000u;
    Vec2 position{500.0f, 500.0f};
    Vec2 forward{0.0f, 1.0f};
    Vec2 velocity{0.0f, 0.0f};
    float noise_level = 0.0f; // [0..1]
    bool in_vehicle = false;
    std::string action_tag; // e.g., "none", "greet", "bump", "help", "threat"
};

struct NavPathResult {
    bool success = false;
    std::vector<NodeId> nodes;
    float total_cost_sec = 0.0f;
    TransportMode mode = TransportMode::Walk;
    // For Bus trips:
    NodeId board_stop_node = kInvalidId;
    NodeId alight_stop_node = kInvalidId;
    BusRouteId bus_route_id = kInvalidId;
};

// Host-implemented Navigation Adapter (UE5 NavMesh/ZoneGraph OR built-in graph A*)
class INavigationAdapter {
public:
    virtual ~INavigationAdapter() = default;
    virtual bool query_path(NodeId from_node, NodeId to_node, TransportMode mode, NavPathResult& out) const = 0;
    virtual bool is_position_walkable(Vec2 pos) const = 0;
};

// Host-implemented Vehicle Adapter (UE5 Chaos Vehicles OR mock vehicle system)
class IVehicleAdapter {
public:
    virtual ~IVehicleAdapter() = default;
    virtual bool request_board_vehicle(AgentId agent_id, Vec2 pos, TransportMode mode) = 0;
    virtual void request_alight_vehicle(AgentId agent_id, Vec2 pos) = 0;
    virtual float get_traffic_congestion(DistrictId district_id) const = 0;
};

// Host-implemented Building / Door Adapter
class IBuildingAdapter {
public:
    virtual ~IBuildingAdapter() = default;
    virtual bool request_enter_building(AgentId agent_id, AffordanceId aff_id) = 0;
    virtual void request_exit_building(AgentId agent_id, AffordanceId aff_id) = 0;
};

// Host-implemented Callback Sink (receives crime reports & police tactical handovers)
class IUrbanAIHost {
public:
    virtual ~IUrbanAIHost() = default;
    virtual void on_crime_reported(const CrimeReport& report) = 0;
    virtual void on_tactical_takeover(const TacticalTakeoverEvent& ev) = 0;
    virtual void on_agent_spawn_requested(AgentId agent_id, Vec2 pos, LodTier lod, const AgentCommand& cmd) = 0;
    virtual void on_agent_despawn_requested(AgentId agent_id, LodTier new_lod) = 0;
};

} // namespace urbanai
