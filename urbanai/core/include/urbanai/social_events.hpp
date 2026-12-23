#pragma once

#include "urbanai/agent_state.hpp"
#include "urbanai/json.hpp"
#include "urbanai/spatial_grid.hpp"
#include "urbanai/world_model.hpp"

#include <cstdint>
#include <map>
#include <string>
#include <vector>

namespace urbanai {

struct SocialUtterance {
    double timestamp_sec = 0.0;
    AgentId speaker = kInvalidAgent;
    AgentId listener = kInvalidAgent;
    UtteranceIntent intent = UtteranceIntent::Chat;
    UtteranceTone tone = UtteranceTone::Neutral;
    std::string topic;
    std::string template_key;
};

struct ConversationSession {
    ConversationId id = 0;
    std::vector<AgentId> participants; // 2..4 NPCs
    std::string topic;
    double start_time_sec = 0.0;
    float duration_sec = 60.0f;
    float elapsed_sec = 0.0f;
    uint32_t turn_index = 0;
    bool is_conflict = false;
    bool is_reconcile = false;
    std::vector<SocialUtterance> recent_utterances;
};

struct SocialGroup {
    GroupId id = 0;
    AgentId leader_id = kInvalidAgent;
    std::vector<AgentId> members;
    AffordanceId shared_destination = kInvalidId;
    NodeId shared_node = kInvalidId;
    double created_sec = 0.0;
};

struct Appointment {
    AppointmentId id = 0;
    AgentId agent_a = kInvalidAgent;
    AgentId agent_b = kInvalidAgent;
    AffordanceId venue_id = kInvalidId;
    NodeId venue_node = kInvalidId;
    double scheduled_time_sec = 0.0;
    AppointmentState state = AppointmentState::Scheduled;
    float wait_sec = 0.0f;
    uint32_t reschedule_count = 0;
};

struct LostItem {
    LostItemId id = 0;
    AgentId owner_id = kInvalidAgent;
    Vec2 pos{};
    std::string item_tag; // "wallet", "phone", "keys", "bag"
    double dropped_sec = 0.0;
    AgentId picked_by = kInvalidAgent;
    bool resolved = false;
};

struct HazardZone {
    HazardId id = 0;
    Vec2 pos{};
    float radius = 45.0f;
    float hearing_radius = 90.0f;
    CrimeSeverity severity = CrimeSeverity::Medium;
    std::string crime_tag;
    double created_sec = 0.0;
    double expires_sec = 0.0;
    bool reported = false;
    bool active = true;
};

struct EmergentEventRecord {
    uint64_t event_id = 0;
    double timestamp_sec = 0.0;
    EventType type = EventType::None;
    DistrictId district_id = 0;
    Vec2 pos{};
    AgentId primary_agent = kInvalidAgent;
    AgentId secondary_agent = kInvalidAgent;
    std::string summary;
};

struct EventDirectorConfig {
    uint32_t max_concurrent_events = 14;
    float district_cooldown_sec = 18.0f;
    float micro_event_base_prob = 0.015f;
    float appointment_wait_timeout_sec = 300.0f;
    float queue_wait_timeout_sec = 120.0f;
};

// Manages perception queries, persistent social sessions, appointments, groups,
// dropped items, hazards, and context-driven emergent event pacing.
class SocialAndEventSystem {
public:
    std::vector<ConversationSession> conversations;
    std::vector<SocialGroup> groups;
    std::vector<Appointment> appointments;
    std::vector<LostItem> lost_items;
    std::vector<HazardZone> hazards;
    std::vector<EmergentEventRecord> event_log;
    std::map<DistrictId, double> district_event_cooldown;
    std::map<EventType, uint32_t> event_counts;

    uint32_t next_conv_id = 1;
    uint32_t next_group_id = 1;
    uint32_t next_appt_id = 1;
    uint32_t next_item_id = 1;
    uint32_t next_hazard_id = 1;
    uint64_t next_event_id = 1;
    uint64_t next_report_id = 1;
    uint32_t grace_window_blocked_events = 0;
    uint32_t grace_window_micro_events = 0;

    void reset();

    // Inject an external crime/hazard event (e.g., from UE5 gameplay or CLI scenario)
    HazardId inject_hazard(Vec2 pos, float radius, CrimeSeverity severity,
                           const std::string& tag, double now_sec, double duration_sec = 120.0);

    // Schedule an explicit or emergent appointment between two NPCs
    AppointmentId schedule_appointment(AgentId a, AgentId b, AffordanceId venue_id,
                                       NodeId venue_node, double target_time_sec);

    // Form a co-walking / shared-destination social group
    GroupId create_group(const std::vector<AgentId>& members, AffordanceId dest_aff,
                         NodeId dest_node, double now_sec);

    // Start a structured 2-4 participant conversation (non-LLM template keys)
    ConversationId start_conversation(const std::vector<AgentId>& participants,
                                      const std::string& topic, bool conflict,
                                      bool reconcile, double now_sec, float duration_sec = 60.0f);

    // Drop a lost item at an agent's location
    LostItemId spawn_lost_item(AgentId owner, Vec2 pos, const std::string& tag, double now_sec);

    // Compute read-only perception snapshot for one agent (safe in parallel Think phase!)
    void compute_perception(const AgentState& agent,
                            const std::vector<AgentState>& all_agents,
                            const SpatialGrid& grid,
                            const ExternalPlayerState& player,
                            PerceptionSnapshot& out) const;

    // Tick active conversations, appointments, groups, lost items, hazards & contextual emergent events
    void tick_commit(std::vector<AgentState>& agents,
                     const std::map<AgentId, size_t>& agent_index,
                     WorldModel& world,
                     const EventDirectorConfig& cfg,
                     uint64_t seed,
                     float sim_dt_sec,
                     std::vector<CrimeReport>& out_reports,
                     std::vector<TacticalTakeoverEvent>& out_takeovers,
                     std::vector<EmergentEventRecord>& out_new_events);

    // Canonical hashing & Save/Load persistence
    void hash_state(StateHasher& h) const;
    JsonValue save_state() const;
    void load_state(const JsonValue& j);

    void log_event(double now_sec, EventType type, DistrictId d, Vec2 pos,
                   AgentId a, AgentId b, const std::string& summary,
                   std::vector<EmergentEventRecord>& out_new_events);
};

} // namespace urbanai
