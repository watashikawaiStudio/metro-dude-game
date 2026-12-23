#pragma once

#include "urbanai/adapters.hpp"
#include "urbanai/world_model.hpp"

#include <vector>

namespace urbanai {

struct NeighborMotion {
    Vec2 pos{};
    Vec2 vel{};
    float radius = 0.45f;
};

// Built-in deterministic multi-modal graph pathfinder (A*) implementing INavigationAdapter.
// Used directly in headless CLI/tests and as the macro topology layer under UE5 NavMesh.
class GraphNavigationAdapter : public INavigationAdapter {
public:
    explicit GraphNavigationAdapter(const WorldModel& world) : world_(world) {}

    bool query_path(NodeId from_node, NodeId to_node, TransportMode mode, NavPathResult& out) const override;
    bool is_position_walkable(Vec2 pos) const override;

    // Multi-modal helper: evaluates Walk->BusStop->Bus->BusStop->Walk chaining
    bool query_transit_path(NodeId from_node, NodeId to_node, NavPathResult& out) const;

    // Estimate mode speed (m/s)
    static float base_speed(TransportMode mode);

private:
    const WorldModel& world_;
    bool astar_single_mode(NodeId from_node, NodeId to_node, TransportMode mode, NavPathResult& out) const;
};

// Lightweight deterministic RVO / velocity-obstacle local avoidance for LOD0 agents
Vec2 compute_rvo_velocity(Vec2 pos, Vec2 preferred_vel, float max_speed,
                          const std::vector<NeighborMotion>& neighbors,
                          float personal_radius = 0.45f);

} // namespace urbanai
