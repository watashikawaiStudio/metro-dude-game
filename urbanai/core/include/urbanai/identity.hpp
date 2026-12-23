#pragma once

#include "urbanai/types.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace urbanai {

// Big Five + Urban survival traits [0..1]
struct Personality {
    float extraversion = 0.5f;      // Sociability, conversation & crowd comfort
    float conscientiousness = 0.5f; // Punctuality, schedule adherence vs spontaneity
    float openness = 0.5f;          // Curiosity, exploration, detours
    float agreeableness = 0.5f;     // Kindness, helping, reconciling vs arguing
    float neuroticism = 0.5f;       // Stress reactivity, fear of hazards/rain
    float bravery = 0.5f;           // Willingness to report crime or intervene vs flee
    float patience = 0.5f;          // Tolerance for waiting in queues / crosswalks / appointments
};

// All needs normalized [0..1], where 1.0 = completely satisfied, 0.0 = urgent deficit
struct Needs {
    float satiety = 0.8f;
    float energy = 0.85f;
    float social = 0.65f;
    float leisure = 0.6f;
    float comfort = 0.85f;
    float safety = 1.0f;

    void clamp_all() {
        satiety = clamp01(satiety);
        energy = clamp01(energy);
        social = clamp01(social);
        leisure = clamp01(leisure);
        comfort = clamp01(comfort);
        safety = clamp01(safety);
    }
};

// Circumplex emotion model (Valence [-1..1], Arousal [0..1])
struct Emotion {
    float valence = 0.1f;
    float arousal = 0.25f;

    MoodTag mood() const {
        if (valence < -0.45f && arousal > 0.68f) return MoodTag::Scared;
        if (valence < -0.35f && arousal > 0.48f) return MoodTag::Angry;
        if (valence < -0.25f && arousal > 0.30f) return MoodTag::Anxious;
        if (valence > 0.35f && arousal > 0.60f) return MoodTag::Excited;
        if (valence > 0.30f && arousal < 0.42f) return MoodTag::Relaxed;
        if (valence > 0.25f) return MoodTag::Happy;
        if (arousal < 0.20f) return MoodTag::Bored;
        return MoodTag::Neutral;
    }

    void shift(float dv, float da) {
        valence = clampf(valence + dv, -1.0f, 1.0f);
        arousal = clamp01(arousal + da);
    }

    void decay_toward(float base_v, float base_a, float dt_sec) {
        float k = std::min(1.0f, dt_sec * 0.008f);
        valence += (base_v - valence) * k;
        arousal += (base_a - arousal) * k;
    }
};

// Fixed-size episodic memory entry (GTA-optimized memory footprint)
struct MemoryEntry {
    double timestamp_sec = 0.0;
    MemoryType type = MemoryType::None;
    AgentId subject_id = kInvalidAgent;
    AffordanceId place_id = kInvalidId;
    float salience = 0.0f;      // [0..1], higher survives eviction longer
    float valence_delta = 0.0f; // [-1..1]
};

struct MemoryRing {
    std::array<MemoryEntry, kMaxMemories> entries{};
    uint8_t count = 0;

    void record(const MemoryEntry& e) {
        if (count < kMaxMemories) {
            entries[count++] = e;
            return;
        }
        // Evict lowest effective salience (salience minus mild age penalty)
        size_t evict_idx = 0;
        float worst = 1e9f;
        for (size_t i = 0; i < kMaxMemories; ++i) {
            float age_hours = static_cast<float>(std::max(0.0, e.timestamp_sec - entries[i].timestamp_sec) / 3600.0);
            float score = entries[i].salience - std::min(0.45f, age_hours * 0.015f);
            if (score < worst) {
                worst = score;
                evict_idx = i;
            }
        }
        if (e.salience >= worst - 0.05f) {
            entries[evict_idx] = e;
        }
    }

    float place_bias(AffordanceId place_id) const {
        float bias = 0.0f;
        for (uint8_t i = 0; i < count; ++i) {
            if (entries[i].place_id == place_id) {
                bias += entries[i].valence_delta * (0.4f + 0.6f * entries[i].salience);
            }
        }
        return clampf(bias, -0.5f, 0.5f);
    }

    float agent_bias(AgentId id) const {
        float bias = 0.0f;
        for (uint8_t i = 0; i < count; ++i) {
            if (entries[i].subject_id == id) {
                bias += entries[i].valence_delta * entries[i].salience;
            }
        }
        return clampf(bias, -0.6f, 0.6f);
    }

    uint32_t count_type(MemoryType t) const {
        uint32_t c = 0;
        for (uint8_t i = 0; i < count; ++i) if (entries[i].type == t) ++c;
        return c;
    }
};

// Compressed long-term summary tags (survives episodic eviction)
struct LongTermSummary {
    uint64_t visited_mask = 0; // Bitmask for affordance IDs 0..63 (novelty tracking)
    uint32_t total_conversations = 0;
    uint32_t crimes_witnessed = 0;
    uint32_t crimes_reported = 0;
    uint32_t help_given = 0;
    uint32_t help_received = 0;
    uint32_t items_returned = 0;
    uint32_t conflicts = 0;
    uint32_t reconciliations = 0;
    uint32_t late_count = 0;
    uint32_t curiosity_detours = 0;

    bool has_visited(AffordanceId aff_id) const {
        return aff_id < 64 ? ((visited_mask & (1ull << aff_id)) != 0ull) : false;
    }
    void mark_visited(AffordanceId aff_id) {
        if (aff_id < 64) visited_mask |= (1ull << aff_id);
    }
};

// 3-Axis Social Tie (fixed cap kMaxSocialTies = 12 per NPC)
struct SocialTie {
    AgentId target_id = kInvalidAgent;
    RelationType type = RelationType::Acquaintance;
    float familiarity = 0.1f; // [0..1]
    float affinity = 0.0f;    // [-1..1]
    float trust = 0.5f;       // [0..1]
    double last_interaction_sec = 0.0;
};

struct SocialTieList {
    std::array<SocialTie, kMaxSocialTies> ties{};
    uint8_t count = 0;

    SocialTie* find(AgentId id) {
        for (uint8_t i = 0; i < count; ++i) if (ties[i].target_id == id) return &ties[i];
        return nullptr;
    }
    const SocialTie* find(AgentId id) const {
        for (uint8_t i = 0; i < count; ++i) if (ties[i].target_id == id) return &ties[i];
        return nullptr;
    }

    SocialTie* get_or_add(AgentId id, RelationType def_type = RelationType::Acquaintance) {
        if (auto* t = find(id)) return t;
        if (count < kMaxSocialTies) {
            ties[count] = SocialTie{id, def_type, 0.08f, 0.0f, 0.5f, 0.0};
            return &ties[count++];
        }
        // Evict weakest non-family acquaintance
        size_t best_evict = 0;
        float lowest = 1e9f;
        for (size_t i = 0; i < kMaxSocialTies; ++i) {
            float protect = (ties[i].type == RelationType::Family) ? 2.0f : (ties[i].type == RelationType::Friend ? 0.6f : 0.0f);
            float score = ties[i].familiarity + std::abs(ties[i].affinity) * 0.5f + protect;
            if (score < lowest) { lowest = score; best_evict = i; }
        }
        if (lowest < 1.8f) {
            ties[best_evict] = SocialTie{id, def_type, 0.08f, 0.0f, 0.5f, 0.0};
            return &ties[best_evict];
        }
        return nullptr;
    }

    void update_tie(AgentId id, float d_fam, float d_aff, float d_trust, double now_sec,
                    RelationType def_type = RelationType::Acquaintance) {
        auto* t = get_or_add(id, def_type);
        if (!t) return;
        t->familiarity = clamp01(t->familiarity + d_fam);
        t->affinity = clampf(t->affinity + d_aff, -1.0f, 1.0f);
        t->trust = clamp01(t->trust + d_trust);
        t->last_interaction_sec = now_sec;
        if (t->type == RelationType::Acquaintance && t->familiarity > 0.48f && t->affinity > 0.35f) {
            t->type = RelationType::Friend;
        } else if (t->type == RelationType::Acquaintance && t->affinity < -0.45f) {
            t->type = RelationType::Rival;
        } else if (t->type == RelationType::Rival && t->affinity > 0.1f) {
            t->type = RelationType::Acquaintance;
        }
    }
};

// Personal daily habits & lifestyle tags
struct LifestyleHabits {
    float wake_hour = 6.8f;
    float sleep_hour = 22.8f;
    float work_start_hour = 9.0f;
    float work_end_hour = 17.5f;
    bool night_owl = false;
    bool coffee_drinker = true;
    bool prefers_transit = false;
    bool likes_walking = true;
};

struct LongTermGoal {
    std::string tag = "balanced_life"; // e.g., "explore_city", "career_focus", "social_circle", "fitness"
    float progress = 0.0f;
};

// Core persistent identity (NEVER reset when leaving player view or changing LOD)
struct AgentIdentity {
    AgentId id = kInvalidAgent;
    std::string name;
    uint8_t age = 30;
    AgentRole role = AgentRole::Citizen;
    AffordanceId home_affordance = kInvalidId;
    AffordanceId work_affordance = kInvalidId;
    bool has_car = false;
    bool has_bike = false;
    uint8_t budget_tier = 1; // 0=low, 1=mid, 2=high, 3=wealthy
    uint32_t interests_mask = kIntNone;
    Personality personality{};
    LifestyleHabits habits{};
    LongTermGoal long_term_goal{};
};

// Why-Trace: transparent numeric breakdown of why an NPC selected a goal
struct GoalScoreBreakdown {
    GoalType goal = GoalType::Idle;
    float total = 0.0f;
    float need_score = 0.0f;
    float personality_score = 0.0f;
    float schedule_score = 0.0f;
    float social_score = 0.0f;
    float curiosity_score = 0.0f;
    float env_score = 0.0f;
    float memory_score = 0.0f;
    float commitment_bonus = 0.0f;
};

struct DecisionTrace {
    double timestamp_sec = 0.0;
    uint64_t tick = 0;
    AgentId agent_id = kInvalidAgent;
    LodTier lod = LodTier::LOD0_Active;
    GoalType previous_goal = GoalType::Idle;
    GoalType chosen_goal = GoalType::Idle;
    ActionType chosen_action = ActionType::None;
    std::string reason;
    std::array<GoalScoreBreakdown, 4> top_candidates{};
    uint8_t candidate_count = 0;
};

// Compact step inside L2 Tactical Plan (HTN + Bounded-GOAP)
struct PlanStep {
    ActionType action = ActionType::None;
    NodeId target_node = kInvalidId;
    AffordanceId target_aff = kInvalidId;
    AgentId target_agent = kInvalidAgent;
    TransportMode mode = TransportMode::Walk;
    float expected_duration_sec = 5.0f;
    bool interruptible = true;
    uint32_t param = 0;
};

} // namespace urbanai
