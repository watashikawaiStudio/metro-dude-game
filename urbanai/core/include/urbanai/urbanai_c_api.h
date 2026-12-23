#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct UrbanAIHandle UrbanAIHandle;

typedef struct UrbanAIAgentCmdC {
    uint32_t agent_id;
    uint8_t lod;
    uint8_t action;
    uint8_t anim_pose;
    uint8_t flags; /* bit0=indoor, bit1=tactical_override, bit2=spawn_visual, bit3=despawn_visual */
    float pos_x;
    float pos_y;
    float vel_x;
    float vel_y;
    float facing_rad;
    float desired_speed;
    float action_progress;
    uint32_t target_affordance;
    uint32_t target_agent;
    uint8_t transport_mode;
    uint8_t reserved[3];
} UrbanAIAgentCmdC;

typedef struct UrbanAICrimeReportC {
    uint64_t report_id;
    double timestamp_sec;
    uint32_t reporter_id;
    uint32_t hazard_id;
    uint32_t district_id;
    float loc_x;
    float loc_y;
    uint8_t severity;
    char crime_tag[64];
} UrbanAICrimeReportC;

typedef struct UrbanAITakeoverEventC {
    uint32_t agent_id;
    uint32_t hazard_id;
    float hazard_x;
    float hazard_y;
    uint8_t take_over;
    char reason[96];
} UrbanAITakeoverEventC;

typedef void (*UrbanAICrimeReportFn)(const UrbanAICrimeReportC* report, void* user_data);
typedef void (*UrbanAITakeoverFn)(const UrbanAITakeoverEventC* ev, void* user_data);

/* Lifecycle */
UrbanAIHandle* urbanai_create(const char* config_json_path, const char* city_json_path,
                              char* err_buf, size_t err_buf_len);
void urbanai_destroy(UrbanAIHandle* handle);

/* Callbacks for Crime/Wanted split & Police takeover hook */
void urbanai_register_callbacks(UrbanAIHandle* handle,
                                UrbanAICrimeReportFn crime_cb,
                                UrbanAITakeoverFn takeover_cb,
                                void* user_data);

/* Population & Agent Control */
void urbanai_populate_city(UrbanAIHandle* handle, uint32_t count);
uint32_t urbanai_get_agent_count(const UrbanAIHandle* handle);
int urbanai_despawn_agent(UrbanAIHandle* handle, uint32_t agent_id);

/* External World / Player / Failure Inputs */
void urbanai_set_player_state(UrbanAIHandle* handle, int active,
                              float pos_x, float pos_y, float fwd_x, float fwd_y,
                              float noise_level, const char* action_tag);
uint32_t urbanai_inject_hazard(UrbanAIHandle* handle, float x, float y, float radius,
                               uint8_t severity, const char* tag, double duration_sec);
void urbanai_report_nav_failure(UrbanAIHandle* handle, uint32_t agent_id, const char* reason);
void urbanai_release_tactical_takeover(UrbanAIHandle* handle, uint32_t agent_id);
void urbanai_notify_player_interaction(UrbanAIHandle* handle, uint32_t agent_id,
                                       float d_affinity, float d_trust, const char* tag);

/* Simulation Step & Output Readout */
void urbanai_tick(UrbanAIHandle* handle, float real_dt_sec);
uint32_t urbanai_get_agent_commands(const UrbanAIHandle* handle,
                                    UrbanAIAgentCmdC* out_cmds, uint32_t max_cmds);
uint64_t urbanai_compute_world_hash(const UrbanAIHandle* handle);

/* Save / Load Persistence */
int urbanai_save_to_file(const UrbanAIHandle* handle, const char* path,
                         char* err_buf, size_t err_buf_len);
int urbanai_load_from_file(UrbanAIHandle* handle, const char* path,
                           char* err_buf, size_t err_buf_len);

#ifdef __cplusplus
}
#endif
