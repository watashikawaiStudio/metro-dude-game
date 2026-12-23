#include "urbanai/urbanai_c_api.h"
#include "urbanai/engine.hpp"

#include <algorithm>
#include <cstring>
#include <memory>
#include <string>

namespace {
void copy_str(char* dst, size_t cap, const std::string& src) {
    if (!dst || cap == 0) return;
    size_t n = std::min(cap - 1, src.size());
    std::memcpy(dst, src.data(), n);
    dst[n] = '\0';
}

class CHostBridge : public urbanai::IUrbanAIHost {
public:
    UrbanAICrimeReportFn crime_cb = nullptr;
    UrbanAITakeoverFn takeover_cb = nullptr;
    void* user_data = nullptr;

    void on_crime_reported(const urbanai::CrimeReport& r) override {
        if (!crime_cb) return;
        UrbanAICrimeReportC c{};
        c.report_id = r.report_id;
        c.timestamp_sec = r.timestamp_sec;
        c.reporter_id = r.reporter_id;
        c.hazard_id = r.hazard_id;
        c.district_id = r.district_id;
        c.loc_x = r.location.x;
        c.loc_y = r.location.y;
        c.severity = static_cast<uint8_t>(r.severity);
        copy_str(c.crime_tag, sizeof(c.crime_tag), r.crime_tag);
        crime_cb(&c, user_data);
    }

    void on_tactical_takeover(const urbanai::TacticalTakeoverEvent& ev) override {
        if (!takeover_cb) return;
        UrbanAITakeoverEventC c{};
        c.agent_id = ev.agent_id;
        c.hazard_id = ev.hazard_id;
        c.hazard_x = ev.hazard_location.x;
        c.hazard_y = ev.hazard_location.y;
        c.take_over = ev.take_over ? 1 : 0;
        copy_str(c.reason, sizeof(c.reason), ev.reason);
        takeover_cb(&c, user_data);
    }

    void on_agent_spawn_requested(urbanai::AgentId, urbanai::Vec2, urbanai::LodTier, const urbanai::AgentCommand&) override {}
    void on_agent_despawn_requested(urbanai::AgentId, urbanai::LodTier) override {}
};
} // namespace

struct UrbanAIHandle {
    urbanai::UrbanAIEngine engine;
    CHostBridge bridge;
};

extern "C" {

UrbanAIHandle* urbanai_create(const char* config_json_path, const char* city_json_path,
                              char* err_buf, size_t err_buf_len) {
    if (!city_json_path) {
        copy_str(err_buf, err_buf_len, "city_json_path is null");
        return nullptr;
    }
    auto handle = std::make_unique<UrbanAIHandle>();
    urbanai::EngineConfig cfg;
    std::string err;
    if (config_json_path && config_json_path[0] != '\0') {
        if (!cfg.load_from_file(config_json_path, err)) {
            copy_str(err_buf, err_buf_len, err);
            return nullptr;
        }
    }
    if (!handle->engine.init(cfg, city_json_path, err)) {
        copy_str(err_buf, err_buf_len, err);
        return nullptr;
    }
    handle->engine.set_host(&handle->bridge);
    return handle.release();
}

void urbanai_destroy(UrbanAIHandle* handle) {
    delete handle;
}

void urbanai_register_callbacks(UrbanAIHandle* handle,
                                UrbanAICrimeReportFn crime_cb,
                                UrbanAITakeoverFn takeover_cb,
                                void* user_data) {
    if (!handle) return;
    handle->bridge.crime_cb = crime_cb;
    handle->bridge.takeover_cb = takeover_cb;
    handle->bridge.user_data = user_data;
}

void urbanai_populate_city(UrbanAIHandle* handle, uint32_t count) {
    if (handle) handle->engine.populate_city(count);
}

uint32_t urbanai_get_agent_count(const UrbanAIHandle* handle) {
    return handle ? static_cast<uint32_t>(handle->engine.agents().size()) : 0u;
}

int urbanai_despawn_agent(UrbanAIHandle* handle, uint32_t agent_id) {
    return (handle && handle->engine.despawn_agent(agent_id)) ? 1 : 0;
}

void urbanai_set_player_state(UrbanAIHandle* handle, int active,
                              float pos_x, float pos_y, float fwd_x, float fwd_y,
                              float noise_level, const char* action_tag) {
    if (!handle) return;
    urbanai::ExternalPlayerState p;
    p.active = (active != 0);
    p.position = {pos_x, pos_y};
    p.forward = {fwd_x, fwd_y};
    p.noise_level = noise_level;
    p.action_tag = action_tag ? action_tag : "";
    handle->engine.set_player_state(p);
}

uint32_t urbanai_inject_hazard(UrbanAIHandle* handle, float x, float y, float radius,
                               uint8_t severity, const char* tag, double duration_sec) {
    if (!handle) return urbanai::kInvalidId;
    return handle->engine.inject_hazard({x, y}, radius, static_cast<urbanai::CrimeSeverity>(severity),
                                        tag ? tag : "incident", duration_sec);
}

void urbanai_report_nav_failure(UrbanAIHandle* handle, uint32_t agent_id, const char* reason) {
    if (handle) handle->engine.report_navigation_failure(agent_id, reason ? reason : "nav_fail");
}

void urbanai_release_tactical_takeover(UrbanAIHandle* handle, uint32_t agent_id) {
    if (handle) handle->engine.release_tactical_takeover(agent_id);
}

void urbanai_notify_player_interaction(UrbanAIHandle* handle, uint32_t agent_id,
                                       float d_affinity, float d_trust, const char* tag) {
    if (handle) handle->engine.notify_player_interaction(agent_id, d_affinity, d_trust, tag ? tag : "interact");
}

void urbanai_tick(UrbanAIHandle* handle, float real_dt_sec) {
    if (handle) handle->engine.tick(real_dt_sec);
}

uint32_t urbanai_get_agent_commands(const UrbanAIHandle* handle,
                                    UrbanAIAgentCmdC* out_cmds, uint32_t max_cmds) {
    if (!handle || !out_cmds || max_cmds == 0) return 0;
    const auto& cmds = handle->engine.last_commands();
    uint32_t n = std::min<uint32_t>(max_cmds, static_cast<uint32_t>(cmds.size()));
    for (uint32_t i = 0; i < n; ++i) {
        const auto& src = cmds[i];
        auto& dst = out_cmds[i];
        dst.agent_id = src.agent_id;
        dst.lod = static_cast<uint8_t>(src.lod);
        dst.action = static_cast<uint8_t>(src.action);
        dst.anim_pose = static_cast<uint8_t>(src.anim_pose);
        dst.flags = (src.indoor ? 1u : 0u) |
                    (src.tactical_override ? 2u : 0u) |
                    (src.spawn_visual ? 4u : 0u) |
                    (src.despawn_visual ? 8u : 0u);
        dst.pos_x = src.position.x;
        dst.pos_y = src.position.y;
        dst.vel_x = src.velocity.x;
        dst.vel_y = src.velocity.y;
        dst.facing_rad = src.facing_rad;
        dst.desired_speed = src.desired_speed;
        dst.action_progress = src.action_progress;
        dst.target_affordance = src.target_affordance;
        dst.target_agent = src.target_agent;
        dst.transport_mode = static_cast<uint8_t>(src.transport_mode);
    }
    return n;
}

uint64_t urbanai_compute_world_hash(const UrbanAIHandle* handle) {
    return handle ? handle->engine.compute_world_hash() : 0ull;
}

int urbanai_save_to_file(const UrbanAIHandle* handle, const char* path,
                         char* err_buf, size_t err_buf_len) {
    if (!handle || !path) { copy_str(err_buf, err_buf_len, "Invalid arguments"); return 0; }
    std::string err;
    if (!handle->engine.save_to_file(path, err)) { copy_str(err_buf, err_buf_len, err); return 0; }
    return 1;
}

int urbanai_load_from_file(UrbanAIHandle* handle, const char* path,
                           char* err_buf, size_t err_buf_len) {
    if (!handle || !path) { copy_str(err_buf, err_buf_len, "Invalid arguments"); return 0; }
    std::string err;
    if (!handle->engine.load_from_file(path, err)) { copy_str(err_buf, err_buf_len, err); return 0; }
    return 1;
}

} // extern "C"
