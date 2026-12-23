#include "urbanai/lod_manager.hpp"

#include <algorithm>
#include <map>

namespace urbanai {

void LodManager::update_lods(std::vector<AgentState>& agents,
                             const ExternalPlayerState& player,
                             float sim_dt_sec,
                             std::vector<AgentId>& out_spawn_visuals,
                             std::vector<AgentId>& out_despawn_visuals) {
    out_spawn_visuals.clear();
    out_despawn_visuals.clear();

    const size_t n = agents.size();
    struct DistEntry {
        size_t idx;
        float dist;
        LodTier desired;
    };
    std::vector<DistEntry> candidates;
    candidates.reserve(n);

    for (size_t i = 0; i < n; ++i) {
        auto& a = agents[i];
        a.prev_lod = a.lod;
        if (a.lod0_grace_timer > 0.0f) {
            a.lod0_grace_timer = std::max(0.0f, a.lod0_grace_timer - sim_dt_sec);
        }

        // Sleeping indoors far from player stays in LOD3 Dormant (lazy timestamp evaluation)
        float dist = player.active ? Vec2::dist(a.pos, player.position) : 9999.0f;
        bool dormant_eligible = (a.action.type == ActionType::SleepAtHome && a.indoor && dist > cfg.lod1_enter_m);
        if (dormant_eligible) {
            candidates.push_back({i, dist, LodTier::LOD3_Dormant});
            continue;
        }

        LodTier desired = LodTier::LOD2_Abstract;
        if (!player.active) {
            desired = LodTier::LOD2_Abstract;
        } else if (a.lod == LodTier::LOD0_Active) {
            if (dist <= cfg.lod0_exit_m) desired = LodTier::LOD0_Active;
            else if (dist <= cfg.lod1_exit_m) desired = LodTier::LOD1_Simplified;
            else desired = LodTier::LOD2_Abstract;
        } else if (a.lod == LodTier::LOD1_Simplified) {
            if (dist <= cfg.lod0_enter_m) desired = LodTier::LOD0_Active;
            else if (dist <= cfg.lod1_exit_m) desired = LodTier::LOD1_Simplified;
            else desired = LodTier::LOD2_Abstract;
        } else {
            if (dist <= cfg.lod0_enter_m) desired = LodTier::LOD0_Active;
            else if (dist <= cfg.lod1_enter_m) desired = LodTier::LOD1_Simplified;
            else desired = LodTier::LOD2_Abstract;
        }

        // Keep companions synchronized in same minimum LOD tier if reasonably close
        candidates.push_back({i, dist, desired});
    }

    // Sort deterministically by (distance asc, agent_id asc) to apply LOD0/LOD1 caps cleanly
    std::sort(candidates.begin(), candidates.end(), [&](const DistEntry& x, const DistEntry& y) {
        if (std::abs(x.dist - y.dist) > 1e-4f) return x.dist < y.dist;
        return agents[x.idx].id_data.id < agents[y.idx].id_data.id;
    });

    uint32_t lod0_used = 0, lod1_used = 0;
    std::vector<LodTier> assigned(n, LodTier::LOD2_Abstract);
    for (const auto& c : candidates) {
        LodTier final_tier = c.desired;
        if (final_tier == LodTier::LOD0_Active) {
            if (lod0_used < cfg.lod0_cap) lod0_used++;
            else final_tier = (lod1_used < cfg.lod1_cap) ? LodTier::LOD1_Simplified : LodTier::LOD2_Abstract;
        }
        if (final_tier == LodTier::LOD1_Simplified) {
            if (lod1_used < cfg.lod1_cap) lod1_used++;
            else final_tier = LodTier::LOD2_Abstract;
        }
        assigned[c.idx] = final_tier;
    }

    // Enforce group coherence: if any group member is promoted to LOD0/LOD1, keep close partner matched!
    std::map<GroupId, LodTier> group_best_lod;
    for (size_t i = 0; i < n; ++i) {
        GroupId gid = agents[i].group_id;
        if (gid == kInvalidId) continue;
        auto it = group_best_lod.find(gid);
        if (it == group_best_lod.end() || static_cast<uint8_t>(assigned[i]) < static_cast<uint8_t>(it->second)) {
            group_best_lod[gid] = assigned[i];
        }
    }
    for (size_t i = 0; i < n; ++i) {
        GroupId gid = agents[i].group_id;
        if (gid == kInvalidId) continue;
        LodTier best = group_best_lod[gid];
        if (static_cast<uint8_t>(best) < static_cast<uint8_t>(assigned[i])) {
            assigned[i] = best;
        }
    }

    // Apply transitions WITHOUT resetting goal/plan/action/progress!
    for (size_t i = 0; i < n; ++i) {
        auto& a = agents[i];
        const LodTier next = assigned[i];
        if (next == a.lod) continue;

        const Vec2 pos_before = a.pos;
        const ActionType act_before = a.action.type;
        const GoalType goal_before = a.plan.goal;

        audit.total_transitions++;
        if (next == LodTier::LOD0_Active && a.lod != LodTier::LOD0_Active) {
            audit.promotions_to_lod0++;
            // Set 8-second Promotion Grace Window suppressing boundary micro-events
            a.lod0_grace_timer = cfg.lod0_grace_sec;
        } else if (next == LodTier::LOD1_Simplified && static_cast<uint8_t>(a.lod) > static_cast<uint8_t>(next)) {
            audit.promotions_to_lod1++;
        } else {
            audit.demotions++;
        }

        const bool want_visual = (next == LodTier::LOD0_Active || next == LodTier::LOD1_Simplified) && !a.indoor;
        if (want_visual && !a.visual_spawned) {
            a.visual_spawned = true;
            out_spawn_visuals.push_back(a.id_data.id);
        } else if (!want_visual && a.visual_spawned) {
            a.visual_spawned = false;
            out_despawn_visuals.push_back(a.id_data.id);
        }

        a.lod = next;

        // Audit invariants strictly!
        if (a.action.type != act_before || a.plan.goal != goal_before) {
            audit.abrupt_action_resets++;
        }
        if (Vec2::dist(a.pos, pos_before) > 0.01f) {
            audit.teleport_violations++;
        }
    }

    // Verify group LOD coherence (0 splits)
    for (size_t i = 0; i < n; ++i) {
        GroupId gid = agents[i].group_id;
        if (gid == kInvalidId) continue;
        if (agents[i].lod != group_best_lod[gid]) {
            audit.group_split_violations++;
        }
    }
}

} // namespace urbanai
