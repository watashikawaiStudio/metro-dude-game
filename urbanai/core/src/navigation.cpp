#include "urbanai/navigation.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <queue>

namespace urbanai {

float GraphNavigationAdapter::base_speed(TransportMode mode) {
    switch (mode) {
        case TransportMode::Walk: return 1.45f;
        case TransportMode::Bike: return 5.2f;
        case TransportMode::Car: return 12.5f;
        case TransportMode::Bus: return 10.5f;
    }
    return 1.45f;
}

bool GraphNavigationAdapter::is_position_walkable(Vec2 pos) const {
    return pos.x >= world_.bounds_min.x && pos.x <= world_.bounds_max.x &&
           pos.y >= world_.bounds_min.y && pos.y <= world_.bounds_max.y;
}

bool GraphNavigationAdapter::astar_single_mode(NodeId from_node, NodeId to_node,
                                                 TransportMode mode, NavPathResult& out) const {
    out = NavPathResult{};
    out.mode = mode;
    const auto* start_n = world_.get_node(from_node);
    const auto* goal_n = world_.get_node(to_node);
    if (!start_n || !goal_n) return false;
    if (from_node == to_node) {
        out.success = true;
        out.nodes.push_back(from_node);
        return true;
    }

    const size_t ncount = world_.nodes.size();
    const float inf = std::numeric_limits<float>::infinity();
    std::vector<float> g_score(ncount, inf);
    std::vector<uint32_t> came_from(ncount, kInvalidId);
    std::vector<uint8_t> closed(ncount, 0);

    using PQItem = std::pair<float, uint32_t>; // (f_score, node_vec_index)
    auto cmp = [](const PQItem& a, const PQItem& b) {
        if (a.first != b.first) return a.first > b.first;
        return a.second > b.second;
    };
    std::priority_queue<PQItem, std::vector<PQItem>, decltype(cmp)> open(cmp);

    size_t s_idx = world_.node_index.at(from_node);
    size_t g_idx = world_.node_index.at(to_node);
    float max_spd = base_speed(mode);

    auto heuristic = [&](size_t idx) -> float {
        return Vec2::dist(world_.nodes[idx].pos, goal_n->pos) / std::max(1.0f, max_spd * 1.1f);
    };

    g_score[s_idx] = 0.0f;
    open.push({heuristic(s_idx), static_cast<uint32_t>(s_idx)});

    while (!open.empty()) {
        auto [cur_f, cur_i] = open.top();
        open.pop();
        (void)cur_f;
        if (closed[cur_i]) continue;
        closed[cur_i] = 1;

        if (cur_i == g_idx) {
            out.success = true;
            out.total_cost_sec = g_score[g_idx];
            uint32_t trace = static_cast<uint32_t>(g_idx);
            while (trace != kInvalidId) {
                out.nodes.push_back(world_.nodes[trace].id);
                trace = came_from[trace];
            }
            std::reverse(out.nodes.begin(), out.nodes.end());
            return true;
        }

        const auto& cur_node = world_.nodes[cur_i];
        float cong = cur_node.district_id < world_.districts.size()
            ? world_.districts[cur_node.district_id].congestion
            : 0.2f;

        for (EdgeId eid : cur_node.out_edges) {
            const auto* e = world_.get_edge(eid);
            if (!e || !e->allows(mode)) continue;
            auto it = world_.node_index.find(e->to);
            if (it == world_.node_index.end()) continue;
            size_t nxt_i = it->second;
            if (closed[nxt_i]) continue;

            float eff_spd = std::min(max_spd, e->speed_limit);
            if (mode == TransportMode::Car || mode == TransportMode::Bus) {
                eff_spd *= (1.0f - 0.35f * cong);
            }
            float edge_cost = e->length / std::max(1.0f, eff_spd);
            if (e->is_crosswalk && mode == TransportMode::Walk) {
                const auto* sig = world_.get_signal(e->signal_id);
                if (sig && !sig->ped_green) edge_cost += 6.0f;
            }
            float tentative = g_score[cur_i] + edge_cost;
            if (tentative < g_score[nxt_i]) {
                g_score[nxt_i] = tentative;
                came_from[nxt_i] = cur_i;
                open.push({tentative + heuristic(nxt_i), static_cast<uint32_t>(nxt_i)});
            }
        }
    }
    return false;
}

bool GraphNavigationAdapter::query_path(NodeId from_node, NodeId to_node,
                                        TransportMode mode, NavPathResult& out) const {
    if (mode == TransportMode::Bus) {
        return query_transit_path(from_node, to_node, out);
    }
    return astar_single_mode(from_node, to_node, mode, out);
}

bool GraphNavigationAdapter::query_transit_path(NodeId from_node, NodeId to_node,
                                                NavPathResult& out) const {
    out = NavPathResult{};
    out.mode = TransportMode::Bus;
    const auto* start_n = world_.get_node(from_node);
    const auto* goal_n = world_.get_node(to_node);
    if (!start_n || !goal_n) return false;

    float best_total = 1e9f;
    BusRouteId best_route = kInvalidId;
    NodeId best_board = kInvalidId;
    NodeId best_alight = kInvalidId;
    NavPathResult best_walk_to;

    for (const auto& r : world_.bus_routes) {
        if (r.stops.size() < 2) continue;
        NodeId b_stop = kInvalidId, a_stop = kInvalidId;
        float db = 1e9f, da = 1e9f;
        for (NodeId sid : r.stops) {
            const auto* sn = world_.get_node(sid);
            if (!sn) continue;
            float d1 = Vec2::dist(start_n->pos, sn->pos);
            float d2 = Vec2::dist(goal_n->pos, sn->pos);
            if (d1 < db) { db = d1; b_stop = sid; }
            if (d2 < da) { da = d2; a_stop = sid; }
        }
        if (b_stop == kInvalidId || a_stop == kInvalidId || b_stop == a_stop) continue;

        NavPathResult w1, w2;
        if (!astar_single_mode(from_node, b_stop, TransportMode::Walk, w1)) continue;
        if (!astar_single_mode(a_stop, to_node, TransportMode::Walk, w2)) continue;
        const auto* bn = world_.get_node(b_stop);
        const auto* an = world_.get_node(a_stop);
        float ride_est = Vec2::dist(bn->pos, an->pos) / std::max(4.0f, r.speed_mps) + 45.0f; // avg wait
        float total = w1.total_cost_sec + ride_est + w2.total_cost_sec;
        if (total < best_total) {
            best_total = total;
            best_route = r.id;
            best_board = b_stop;
            best_alight = a_stop;
            best_walk_to = std::move(w1);
        }
    }

    if (best_route == kInvalidId) return false;
    out.success = true;
    out.mode = TransportMode::Bus;
    out.nodes = std::move(best_walk_to.nodes);
    out.board_stop_node = best_board;
    out.alight_stop_node = best_alight;
    out.bus_route_id = best_route;
    out.total_cost_sec = best_total;
    return true;
}

Vec2 compute_rvo_velocity(Vec2 pos, Vec2 preferred_vel, float max_speed,
                          const std::vector<NeighborMotion>& neighbors,
                          float personal_radius) {
    if (neighbors.empty() || max_speed < 0.05f) return preferred_vel;

    Vec2 avoid{0.0f, 0.0f};
    const float sense_r = personal_radius * 6.5f;
    for (const auto& nb : neighbors) {
        Vec2 rel_pos = pos - nb.pos;
        float d = rel_pos.length();
        float comb_r = personal_radius + nb.radius;
        if (d < 1e-4f) {
            avoid += Vec2{0.6f, 0.0f};
            continue;
        }
        if (d > sense_r) continue;

        // Repulsive separation for overlapping / close agents
        if (d < comb_r * 1.45f) {
            float push = (comb_r * 1.45f - d) / (comb_r * 1.45f);
            avoid += (rel_pos * (1.0f / d)) * (push * max_speed * 1.4f);
            continue;
        }

        // Light predictive velocity obstacle dodge (time-to-collision check)
        Vec2 rel_vel = preferred_vel - nb.vel;
        float rv_len_sq = rel_vel.length_sq();
        if (rv_len_sq > 0.04f) {
            float ttc = -Vec2::dot(rel_pos, rel_vel) / rv_len_sq;
            if (ttc > 0.0f && ttc < 2.2f) {
                Vec2 closest = rel_pos + rel_vel * ttc;
                float cd = closest.length();
                if (cd < comb_r * 1.3f) {
                    Vec2 side = (cd > 1e-3f) ? (closest * (1.0f / cd)) : Vec2{-rel_pos.y / d, rel_pos.x / d};
                    float weight = (1.0f - ttc / 2.2f) * max_speed * 0.9f;
                    avoid += side * weight;
                }
            }
        }
    }

    Vec2 out = preferred_vel + avoid;
    float ol = out.length();
    if (ol > max_speed) out = out * (max_speed / ol);
    return out;
}

} // namespace urbanai
