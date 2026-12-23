#pragma once

#include "urbanai/actions.hpp"
#include "urbanai/adapters.hpp"
#include "urbanai/agent_state.hpp"
#include "urbanai/decision.hpp"
#include "urbanai/lod_manager.hpp"
#include "urbanai/navigation.hpp"
#include "urbanai/profiler.hpp"
#include "urbanai/social_events.hpp"
#include "urbanai/spatial_grid.hpp"
#include "urbanai/world_model.hpp"

#include <array>
#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace urbanai {

struct EngineConfig {
    uint64_t seed = 42;
    float fixed_dt_sec = 0.25f;
    float time_scale = 60.0f;
    uint32_t worker_threads = 1;
    int start_day = 0;
    float start_hour = 7.5f;
    float spatial_cell_size = 32.0f;
    bool enable_why_trace = true;
    uint32_t trace_buffer_limit = 2000;
    LodConfig lod{};
    EventDirectorConfig events{};
    DecisionConfig decision{};

    bool load_from_file(const std::string& path, std::string& err);
    bool load_from_json(const JsonValue& j, std::string& err);
};

// Per-agent metrics for verification and diversity audits
struct EngineStats {
    std::array<uint64_t, static_cast<size_t>(ActionType::COUNT)> action_executions{};
    uint64_t total_decisions = 0;
    uint64_t total_replans = 0;
    uint64_t total_failures = 0;
    uint64_t total_interrupts = 0;
    uint64_t total_curiosity_detours = 0;
    uint64_t total_crime_reports = 0;
    uint64_t total_takeovers = 0;
    uint64_t total_releases = 0;
    uint64_t total_nan_detected = 0;
    uint32_t distinct_actions_seen() const {
        uint32_t c = 0;
        for (size_t i = 1; i < action_executions.size(); ++i) {
            if (action_executions[i] > 0) ++c;
        }
        return c;
    }
};

// Main standalone engine-agnostic UrbanAI Simulation Core.
// Can run headless at thousands of NPCs/sec or drive UE5 via IUrbanAIHost / C ABI.
class UrbanAIEngine {
public:
    UrbanAIEngine();
    ~UrbanAIEngine();

    // Initialization & city/config loading
    bool init(const EngineConfig& cfg, const std::string& city_json_path, std::string& err);
    bool init_from_json(const EngineConfig& cfg, const JsonValue& city_json, std::string& err);

    // Optional external adapters (otherwise uses built-in deterministic graph A*)
    void set_host(IUrbanAIHost* host) { host_ = host; }
    void set_navigation_adapter(INavigationAdapter* nav) { external_nav_ = nav; }
    void set_vehicle_adapter(IVehicleAdapter* veh) { external_veh_ = veh; }
    void set_building_adapter(IBuildingAdapter* bld) { external_bld_ = bld; }

    // Spawn population (procedural persistent citizens with family/friend/coworker graphs)
    void populate_city(uint32_t count);
    AgentId spawn_agent(const AgentIdentity& identity, Vec2 start_pos, NodeId start_node);
    bool despawn_agent(AgentId id);

    // External inputs from host game engine / UE5
    void set_player_state(const ExternalPlayerState& p) { player_ = p; }
    HazardId inject_hazard(Vec2 pos, float radius, CrimeSeverity severity,
                           const std::string& tag, double duration_sec = 120.0);
    void report_navigation_failure(AgentId id, const std::string& reason);
    void release_tactical_takeover(AgentId id);
    void notify_player_interaction(AgentId id, float d_affinity, float d_trust,
                                   const std::string& tag);

    // Simulation step (2-phase: Parallel Read/Think -> Deterministic Ordered Commit)
    void tick();
    void tick(float real_dt_sec);

    // Save & Load full lossless state (JSON with schema version + FNV-1a checksum)
    bool save_state_json(std::string& out_json) const;
    bool load_state_json(const std::string& json_text, std::string& err);
    bool save_to_file(const std::string& path, std::string& err) const;
    bool load_from_file(const std::string& path, std::string& err);

    // Determinism & Verification
    uint64_t compute_world_hash() const;
    size_t estimate_memory_bytes() const;

    // Replay snapshot export (used by urbanai_sim + 2D HTML5 viewer)
    JsonValue capture_replay_frame(uint32_t max_agents = 600) const;
    JsonValue capture_city_metadata() const;

    // Accessors
    WorldModel& world_mut() { return world_; }
    const WorldModel& world() const { return world_; }
    SocialAndEventSystem& social_mut() { return social_; }
    const SocialAndEventSystem& social() const { return social_; }
    LodManager& lod_mut() { return lod_; }
    const LodManager& lod() const { return lod_; }
    const EngineConfig& config() const { return cfg_; }
    const std::vector<AgentState>& agents() const { return agents_; }
    std::vector<AgentState>& agents_mut() { return agents_; }
    AgentState* find_agent_mut(AgentId id);
    const AgentState* find_agent(AgentId id) const;

    const std::vector<AgentCommand>& last_commands() const { return commands_; }
    const std::vector<CrimeReport>& last_crime_reports() const { return frame_reports_; }
    const std::vector<TacticalTakeoverEvent>& last_takeovers() const { return frame_takeovers_; }
    const std::vector<EmergentEventRecord>& last_events() const { return frame_events_; }
    const std::vector<DecisionTrace>& trace_buffer() const { return trace_buf_; }
    void clear_trace_buffer() { trace_buf_.clear(); }
    const TickProfile& last_profile() const { return profile_; }
    const EngineStats& stats() const { return stats_; }
    void reset_stats() { stats_ = EngineStats{}; }
    const INavigationAdapter& active_nav() const;

private:
    struct AgentProposal {
        bool evaluated = false;
        bool want_replan = false;
        GoalType proposed_goal = GoalType::Idle;
        DecisionTrace trace{};
        PerceptionSnapshot perception{};
        AffordanceId detour_aff = kInvalidId;
        std::vector<NeighborMotion> lod0_neighbors;
    };

    EngineConfig cfg_{};
    WorldModel world_{};
    std::unique_ptr<GraphNavigationAdapter> default_nav_;
    SpatialGrid grid_{};
    LodManager lod_{};
    SocialAndEventSystem social_{};
    ExternalPlayerState player_{};

    IUrbanAIHost* host_ = nullptr;
    INavigationAdapter* external_nav_ = nullptr;
    IVehicleAdapter* external_veh_ = nullptr;
    IBuildingAdapter* external_bld_ = nullptr;

    std::vector<AgentState> agents_;
    std::map<AgentId, size_t> agent_index_;
    std::vector<AgentProposal> proposals_;
    AgentId next_agent_id_ = 1;

    std::vector<AgentCommand> commands_;
    std::vector<CrimeReport> frame_reports_;
    std::vector<TacticalTakeoverEvent> frame_takeovers_;
    std::vector<EmergentEventRecord> frame_events_;
    std::vector<DecisionTrace> trace_buf_;
    std::vector<AgentId> spawn_ids_;
    std::vector<AgentId> despawn_ids_;
    TickProfile profile_{};
    EngineStats stats_{};

    struct ThinkPool;
    std::unique_ptr<ThinkPool> think_pool_;

    void rebuild_index_and_grid();
    void run_think_range(size_t begin, size_t end, std::vector<uint32_t>& qhits);
    AppointmentContext build_appt_context(const AgentState& a) const;
    void record_trace(const DecisionTrace& tr);
    void assign_and_start_plan(AgentState& a, GoalType goal, const std::string& reason_override = "");
    void handle_step_failure(AgentState& a, const std::string& reason);
    void update_needs_and_emotion(AgentState& a, float sim_dt_sec);
};

} // namespace urbanai
