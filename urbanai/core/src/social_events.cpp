#include "urbanai/social_events.hpp"

#include <algorithm>
#include <cmath>

namespace urbanai {

namespace {
const char* kTopics[] = {"weather", "coffee", "weekend_plans", "traffic", "beach", "work", "music", "local_news"};
const char* kLostTags[] = {"wallet", "smartphone", "keys", "sunglasses"};
} // namespace

void SocialAndEventSystem::reset() {
    conversations.clear();
    groups.clear();
    appointments.clear();
    lost_items.clear();
    hazards.clear();
    event_log.clear();
    district_event_cooldown.clear();
    event_counts.clear();
    next_conv_id = 1;
    next_group_id = 1;
    next_appt_id = 1;
    next_item_id = 1;
    next_hazard_id = 1;
    next_event_id = 1;
    next_report_id = 1;
    grace_window_blocked_events = 0;
    grace_window_micro_events = 0;
}

HazardId SocialAndEventSystem::inject_hazard(Vec2 pos, float radius, CrimeSeverity severity,
                                             const std::string& tag, double now_sec, double duration_sec) {
    HazardZone hz;
    hz.id = next_hazard_id++;
    hz.pos = pos;
    hz.radius = std::max(10.0f, radius);
    hz.hearing_radius = hz.radius * 2.1f;
    hz.severity = severity;
    hz.crime_tag = tag;
    hz.created_sec = now_sec;
    hz.expires_sec = now_sec + duration_sec;
    hz.reported = false;
    hz.active = true;
    hazards.push_back(hz);
    return hz.id;
}

AppointmentId SocialAndEventSystem::schedule_appointment(AgentId a, AgentId b, AffordanceId venue_id,
                                                         NodeId venue_node, double target_time_sec) {
    Appointment ap;
    ap.id = next_appt_id++;
    ap.agent_a = a;
    ap.agent_b = b;
    ap.venue_id = venue_id;
    ap.venue_node = venue_node;
    ap.scheduled_time_sec = target_time_sec;
    ap.state = AppointmentState::Scheduled;
    appointments.push_back(ap);
    return ap.id;
}

GroupId SocialAndEventSystem::create_group(const std::vector<AgentId>& members, AffordanceId dest_aff,
                                           NodeId dest_node, double now_sec) {
    if (members.size() < 2) return kInvalidId;
    SocialGroup g;
    g.id = next_group_id++;
    g.leader_id = members[0];
    g.members = members;
    g.shared_destination = dest_aff;
    g.shared_node = dest_node;
    g.created_sec = now_sec;
    groups.push_back(std::move(g));
    return groups.back().id;
}

ConversationId SocialAndEventSystem::start_conversation(const std::vector<AgentId>& participants,
                                                        const std::string& topic, bool conflict,
                                                        bool reconcile, double now_sec, float duration_sec) {
    if (participants.size() < 2) return kInvalidId;
    ConversationSession cs;
    cs.id = next_conv_id++;
    cs.participants = participants;
    cs.topic = topic;
    cs.start_time_sec = now_sec;
    cs.duration_sec = duration_sec;
    cs.is_conflict = conflict;
    cs.is_reconcile = reconcile;
    conversations.push_back(std::move(cs));
    return conversations.back().id;
}

LostItemId SocialAndEventSystem::spawn_lost_item(AgentId owner, Vec2 pos, const std::string& tag, double now_sec) {
    LostItem li;
    li.id = next_item_id++;
    li.owner_id = owner;
    li.pos = pos;
    li.item_tag = tag;
    li.dropped_sec = now_sec;
    lost_items.push_back(std::move(li));
    return lost_items.back().id;
}

void SocialAndEventSystem::log_event(double now_sec, EventType type, DistrictId d, Vec2 pos,
                                     AgentId a, AgentId b, const std::string& summary,
                                     std::vector<EmergentEventRecord>& out_new_events) {
    EmergentEventRecord rec;
    rec.event_id = next_event_id++;
    rec.timestamp_sec = now_sec;
    rec.type = type;
    rec.district_id = d;
    rec.pos = pos;
    rec.primary_agent = a;
    rec.secondary_agent = b;
    rec.summary = summary;
    event_counts[type]++;
    if (event_log.size() >= 1000) event_log.erase(event_log.begin());
    event_log.push_back(rec);
    out_new_events.push_back(std::move(rec));
}

void SocialAndEventSystem::compute_perception(const AgentState& agent,
                                              const std::vector<AgentState>& all_agents,
                                              const SpatialGrid& grid,
                                              const ExternalPlayerState& player,
                                              PerceptionSnapshot& out) const {
    out.nearby_agents.clear();
    out.nearest_friend = kInvalidAgent;
    out.nearest_rival = kInvalidAgent;
    out.nearest_stranger = kInvalidAgent;
    out.visible_lost_item = kInvalidId;
    out.sees_hazard = false;
    out.hears_hazard = false;
    out.sees_player = false;
    out.local_crowd_density = 0.0f;

    const float sight_r = agent.indoor ? 10.0f : (agent.lod == LodTier::LOD0_Active ? 28.0f : 18.0f);
    const float sight_r_sq = sight_r * sight_r;
    float best_friend_d = sight_r_sq, best_rival_d = sight_r_sq, best_stranger_d = sight_r_sq;

    std::vector<uint32_t> hits;
    if (agent.lod == LodTier::LOD0_Active || agent.lod == LodTier::LOD1_Simplified) {
        grid.query_radius(agent.pos, sight_r, hits);
        uint32_t count = 0;
        for (uint32_t idx : hits) {
            if (idx >= all_agents.size()) continue;
            const auto& other = all_agents[idx];
            if (other.id_data.id == agent.id_data.id || other.indoor != agent.indoor) continue;
            float d2 = Vec2::dist_sq(agent.pos, other.pos);
            if (d2 > sight_r_sq) continue;
            count++;
            if (out.nearby_agents.size() < 12) out.nearby_agents.push_back(other.id_data.id);

            const auto* tie = agent.ties.find(other.id_data.id);
            if (tie && (tie->type == RelationType::Friend || tie->type == RelationType::Family || tie->type == RelationType::Coworker)) {
                if (d2 < best_friend_d) { best_friend_d = d2; out.nearest_friend = other.id_data.id; }
            } else if (tie && tie->type == RelationType::Rival) {
                if (d2 < best_rival_d) { best_rival_d = d2; out.nearest_rival = other.id_data.id; }
            } else if (d2 < best_stranger_d) {
                best_stranger_d = d2;
                out.nearest_stranger = other.id_data.id;
            }
        }
        out.local_crowd_density = clamp01(static_cast<float>(count) / 14.0f);
    }

    // Check active hazards (sight + hearing radii; indoor dampens range slightly)
    for (const auto& hz : hazards) {
        if (!hz.active) continue;
        float d = Vec2::dist(agent.pos, hz.pos);
        float sight_lim = hz.radius * (agent.indoor ? 0.45f : 1.0f);
        float hear_lim = hz.hearing_radius * (agent.indoor ? 0.55f : 1.0f);
        if (d <= sight_lim) {
            out.sees_hazard = true;
            out.active_hazard = {hz.id, hz.pos, hz.radius, hz.severity, hz.crime_tag};
            break;
        }
        if (d <= hear_lim && !out.hears_hazard) {
            out.hears_hazard = true;
            out.active_hazard = {hz.id, hz.pos, hz.radius, hz.severity, hz.crime_tag};
        }
    }

    // Check dropped lost items nearby
    if (!agent.carrying_lost_item && !agent.indoor) {
        for (const auto& li : lost_items) {
            if (li.resolved || li.picked_by != kInvalidAgent || li.owner_id == agent.id_data.id) continue;
            if (Vec2::dist_sq(agent.pos, li.pos) < 16.0f * 16.0f) {
                out.visible_lost_item = li.id;
                out.lost_item_pos = li.pos;
                break;
            }
        }
    }

    // External player agent perception (same sight/hearing rules as any citizen!)
    if (player.active && !agent.indoor) {
        float dp = Vec2::dist(agent.pos, player.position);
        float hear_r = 12.0f + player.noise_level * 55.0f;
        if (dp <= sight_r || dp <= hear_r) {
            out.sees_player = true;
            out.player_pos = player.position;
            out.player_action_tag = player.action_tag;
        }
    }
}

void SocialAndEventSystem::tick_commit(std::vector<AgentState>& agents,
                                       const std::map<AgentId, size_t>& agent_index,
                                       WorldModel& world,
                                       const EventDirectorConfig& cfg,
                                       uint64_t seed,
                                       float sim_dt_sec,
                                       std::vector<CrimeReport>& out_reports,
                                       std::vector<TacticalTakeoverEvent>& out_takeovers,
                                       std::vector<EmergentEventRecord>& out_new_events) {
    const double now = world.clock.sim_time_sec;

    auto find_agent = [&](AgentId id) -> AgentState* {
        auto it = agent_index.find(id);
        return (it != agent_index.end() && it->second < agents.size()) ? &agents[it->second] : nullptr;
    };

    // 1. Update hazards + expire old hazards (releasing police tactical overrides cleanly!)
    for (auto& hz : hazards) {
        if (!hz.active) continue;
        if (now >= hz.expires_sec) {
            hz.active = false;
            for (auto& a : agents) {
                if (a.known_hazard_id == hz.id) {
                    if (a.external_tactical_override) {
                        a.external_tactical_override = false;
                        out_takeovers.push_back({a.id_data.id, hz.id, hz.pos, "Hazard cleared", false});
                    }
                    a.known_hazard_id = kInvalidId;
                    a.hazard_reported = false;
                }
            }
            continue;
        }

        // Check nearby patrolling police for tactical takeover handover hook
        for (auto& a : agents) {
            if (a.id_data.role == AgentRole::PolicePatrol && !a.external_tactical_override) {
                if (Vec2::dist(a.pos, hz.pos) <= hz.hearing_radius) {
                    a.external_tactical_override = true;
                    a.known_hazard_id = hz.id;
                    out_takeovers.push_back({a.id_data.id, hz.id, hz.pos, "Responding to " + hz.crime_tag, true});
                }
            }
        }
    }
    hazards.erase(std::remove_if(hazards.begin(), hazards.end(),
                                 [now](const HazardZone& h) { return !h.active && now > h.expires_sec + 30.0; }),
                  hazards.end());

    // 2. Active conversations (turn-taking structured utterances -> bidirectional tie & memory deltas!)
    for (auto it = conversations.begin(); it != conversations.end(); ) {
        it->elapsed_sec += sim_dt_sec;
        if (it->participants.size() >= 2 && static_cast<uint32_t>(it->elapsed_sec / 15.0f) > it->turn_index) {
            it->turn_index++;
            AgentId spk = it->participants[it->turn_index % it->participants.size()];
            AgentId lst = it->participants[(it->turn_index + 1) % it->participants.size()];
            SocialUtterance utt;
            utt.timestamp_sec = now;
            utt.speaker = spk;
            utt.listener = lst;
            utt.topic = it->topic;
            if (it->is_conflict) {
                utt.intent = UtteranceIntent::Disagree;
                utt.tone = UtteranceTone::Annoyed;
                utt.template_key = "utt.conflict." + it->topic;
            } else if (it->is_reconcile) {
                utt.intent = (it->turn_index == 1) ? UtteranceIntent::Apologize : UtteranceIntent::Reconcile;
                utt.tone = UtteranceTone::Warm;
                utt.template_key = "utt.reconcile.warm";
            } else {
                utt.intent = (it->turn_index == 1) ? UtteranceIntent::Greet : UtteranceIntent::Chat;
                utt.tone = UtteranceTone::Friendly;
                utt.template_key = "utt.chat." + it->topic;
            }
            if (it->recent_utterances.size() >= 8) it->recent_utterances.erase(it->recent_utterances.begin());
            it->recent_utterances.push_back(std::move(utt));
        }

        if (it->elapsed_sec >= it->duration_sec) {
            for (size_t i = 0; i < it->participants.size(); ++i) {
                auto* a = find_agent(it->participants[i]);
                if (!a) continue;
                a->conversation_id = kInvalidId;
                a->last_social_sec = now;
                a->summary.total_conversations++;
                for (size_t j = 0; j < it->participants.size(); ++j) {
                    if (i == j) continue;
                    AgentId other_id = it->participants[j];
                    if (it->is_conflict) {
                        a->ties.update_tie(other_id, 0.04f, -0.18f, -0.12f, now);
                        a->emotion.shift(-0.22f, 0.25f);
                        a->summary.conflicts++;
                        a->memory.record({now, MemoryType::Argument, other_id, kInvalidId, 0.65f, -0.45f});
                    } else if (it->is_reconcile) {
                        a->ties.update_tie(other_id, 0.08f, 0.28f, 0.22f, now);
                        a->emotion.shift(0.24f, -0.12f);
                        a->summary.reconciliations++;
                        a->memory.record({now, MemoryType::Reconciled, other_id, kInvalidId, 0.72f, 0.55f});
                    } else {
                        a->ties.update_tie(other_id, 0.07f, 0.11f, 0.05f, now);
                        a->emotion.shift(0.10f, 0.03f);
                        a->memory.record({now, MemoryType::GoodConversation, other_id, kInvalidId, 0.40f, 0.25f});
                    }
                }
            }
            it = conversations.erase(it);
        } else {
            ++it;
        }
    }

    // 3. Appointments lifecycle (handles waiting timeout, late rescheduling & zero deadlocks!)
    for (auto it = appointments.begin(); it != appointments.end(); ) {
        auto* a = find_agent(it->agent_a);
        auto* b = find_agent(it->agent_b);
        if (!a || !b) { it = appointments.erase(it); continue; }

        if (it->state == AppointmentState::Scheduled) {
            if (it->scheduled_time_sec - now < 1500.0) {
                it->state = AppointmentState::EnRoute;
                a->active_appointment_id = it->id;
                b->active_appointment_id = it->id;
            }
        } else if (it->state == AppointmentState::EnRoute || it->state == AppointmentState::Waiting) {
            const auto* vn = world.get_node(it->venue_node);
            bool a_here = vn && Vec2::dist(a->pos, vn->pos) < 18.0f;
            bool b_here = vn && Vec2::dist(b->pos, vn->pos) < 18.0f;

            if (a_here && b_here) {
                it->state = AppointmentState::Active;
                a->active_appointment_id = kInvalidId;
                b->active_appointment_id = kInvalidId;
                auto cid = start_conversation({a->id_data.id, b->id_data.id}, "coffee", false, false, now, 90.0f);
                a->conversation_id = b->conversation_id = cid;
                create_group({a->id_data.id, b->id_data.id}, it->venue_id, it->venue_node, now);
                a->group_id = b->group_id = groups.back().id;
                log_event(now, EventType::ChanceEncounter, a->district_id, a->pos, a->id_data.id, b->id_data.id,
                          "Appointment met successfully", out_new_events);
                it->state = AppointmentState::Completed;
            } else if (a_here || b_here || now > it->scheduled_time_sec) {
                it->state = AppointmentState::Waiting;
                it->wait_sec += sim_dt_sec;
                if (it->wait_sec > cfg.appointment_wait_timeout_sec) {
                    AgentState* late_agent = a_here ? b : a;
                    AgentState* wait_agent = a_here ? a : b;
                    late_agent->summary.late_count++;
                    late_agent->memory.record({now, MemoryType::LateToAppointment, wait_agent->id_data.id, it->venue_id, 0.50f, -0.20f});
                    wait_agent->ties.update_tie(late_agent->id_data.id, 0.0f, -0.08f, -0.14f, now);

                    if (it->reschedule_count < 1) {
                        it->reschedule_count++;
                        it->scheduled_time_sec = now + 3600.0;
                        it->wait_sec = 0.0f;
                        it->state = AppointmentState::Rescheduled;
                        log_event(now, EventType::AppointmentLate, wait_agent->district_id, wait_agent->pos,
                                  late_agent->id_data.id, wait_agent->id_data.id,
                                  "Partner late; sent text and rescheduled appointment", out_new_events);
                        it->state = AppointmentState::Scheduled;
                    } else {
                        it->state = AppointmentState::Cancelled;
                        a->active_appointment_id = kInvalidId;
                        b->active_appointment_id = kInvalidId;
                        log_event(now, EventType::ScheduleChange, wait_agent->district_id, wait_agent->pos,
                                  late_agent->id_data.id, wait_agent->id_data.id,
                                  "Appointment cancelled after repeated delay", out_new_events);
                    }
                }
            }
        }

        if (it->state == AppointmentState::Completed || it->state == AppointmentState::Cancelled) {
            it = appointments.erase(it);
        } else {
            ++it;
        }
    }

    // 4. Lost items expiration cleanup
    lost_items.erase(std::remove_if(lost_items.begin(), lost_items.end(),
                                    [now](const LostItem& li) { return li.resolved || now - li.dropped_sec > 900.0; }),
                     lost_items.end());

    // 5. Group lifecycle (keep companions synced across LOD transitions, dissolve after 20 min)
    for (auto it = groups.begin(); it != groups.end(); ) {
        if (now - it->created_sec > 1200.0) {
            for (AgentId mid : it->members) {
                if (auto* m = find_agent(mid); m && m->group_id == it->id) m->group_id = kInvalidId;
            }
            it = groups.erase(it);
        } else {
            ++it;
        }
    }

    // 6. Contextual Emergent Event Director (paced by district cooldown + max budget + 8s LOD0 grace!)
    uint32_t active_events = static_cast<uint32_t>(conversations.size() + lost_items.size());
    if (active_events < cfg.max_concurrent_events) {
        // Only evaluate a deterministic sliding window per tick for ultra-low CPU cost
        size_t n_agents = agents.size();
        if (n_agents > 0) {
            size_t stride = std::max<size_t>(1, n_agents / 32);
            size_t offset = static_cast<size_t>(world.clock.tick % stride);
            for (size_t i = offset; i < n_agents; i += stride) {
                if (active_events >= cfg.max_concurrent_events) break;
                auto& a = agents[i];
                if (a.lod != LodTier::LOD0_Active && a.lod != LodTier::LOD1_Simplified) continue;
                if (a.indoor || a.in_vehicle || a.conversation_id != kInvalidId || a.external_tactical_override) continue;
                if (now - a.last_event_sec < 120.0) continue;

                // STRICT ANTI-SEAM RULE: Suppress new micro-events right after LOD0 promotion!
                if (a.lod == LodTier::LOD0_Active && a.lod0_grace_timer > 0.0f) {
                    grace_window_blocked_events++;
                    continue;
                }

                double last_d_ev = district_event_cooldown.count(a.district_id) ? district_event_cooldown.at(a.district_id) : -1000.0;
                if (now - last_d_ev < static_cast<double>(cfg.district_cooldown_sec)) continue;

                SplitMix64 rng(SplitMix64::for_agent_tick(seed, a.id_data.id, world.clock.tick, 707));
                float roll = rng.next_float();
                if (roll > cfg.micro_event_base_prob) continue;

                // Pick context-appropriate emergent event
                bool triggered = false;
                if (a.perception.nearest_friend != kInvalidAgent) {
                    if (auto* fr = find_agent(a.perception.nearest_friend); fr && fr->conversation_id == kInvalidId && !fr->indoor) {
                        const auto* tie = a.ties.find(fr->id_data.id);
                        bool wants_reconcile = tie && tie->affinity < -0.15f && a.id_data.personality.agreeableness > 0.55f;
                        bool wants_conflict = tie && tie->affinity < -0.25f && a.id_data.personality.agreeableness < 0.42f;
                        std::string topic = kTopics[rng.range_u32(0, 7)];
                        auto cid = start_conversation({a.id_data.id, fr->id_data.id}, topic, wants_conflict, wants_reconcile, now, 70.0f);
                        a.conversation_id = fr->conversation_id = cid;
                        EventType et = wants_reconcile ? EventType::SocialReconcile
                                     : wants_conflict ? EventType::SocialConflict : EventType::ChanceEncounter;
                        log_event(now, et, a.district_id, a.pos, a.id_data.id, fr->id_data.id,
                                  wants_reconcile ? "Acquaintances reconciled" : wants_conflict ? "Disagreement broke out" : "Friends met by chance",
                                  out_new_events);
                        if (et == EventType::ChanceEncounter) {
                            a.memory.record({now, MemoryType::MetFriend, fr->id_data.id, kInvalidId, 0.35f, 0.22f});
                            fr->memory.record({now, MemoryType::MetFriend, a.id_data.id, kInvalidId, 0.35f, 0.22f});
                        }
                        triggered = true;
                    }
                } else if (a.perception.nearest_rival != kInvalidAgent) {
                    if (auto* rv = find_agent(a.perception.nearest_rival); rv && rv->conversation_id == kInvalidId && !rv->indoor) {
                        bool reconcile = (a.id_data.personality.agreeableness > 0.65f);
                        auto cid = start_conversation({a.id_data.id, rv->id_data.id}, "traffic", !reconcile, reconcile, now, 55.0f);
                        a.conversation_id = rv->conversation_id = cid;
                        log_event(now, reconcile ? EventType::SocialReconcile : EventType::SocialConflict,
                                  a.district_id, a.pos, a.id_data.id, rv->id_data.id,
                                  reconcile ? "Rivals attempted reconciliation" : "Rivals argued in street", out_new_events);
                        triggered = true;
                    }
                } else if (rng.next_float() < 0.38f && a.id_data.personality.conscientiousness < 0.65f) {
                    // Drop a lost item (low conscientiousness makes slightly more likely)
                    std::string tag = kLostTags[rng.range_u32(0, 3)];
                    spawn_lost_item(a.id_data.id, a.pos, tag, now);
                    a.memory.record({now, MemoryType::LostItem, kInvalidAgent, kInvalidId, 0.55f, -0.3f});
                    log_event(now, EventType::DropItem, a.district_id, a.pos, a.id_data.id, kInvalidAgent,
                              "Agent accidentally dropped " + tag, out_new_events);
                    triggered = true;
                } else if (a.id_data.personality.openness > 0.55f && a.action.path.size() > 2 && !a.wrong_turn_active) {
                    a.wrong_turn_active = true;
                    a.emotion.shift(-0.08f, 0.14f);
                    log_event(now, EventType::WrongTurnLost, a.district_id, a.pos, a.id_data.id, kInvalidAgent,
                              "Agent took a wrong turn and checked map", out_new_events);
                    triggered = true;
                } else if (a.perception.nearest_stranger != kInvalidAgent) {
                    if (auto* st = find_agent(a.perception.nearest_stranger); st && a.id_data.personality.agreeableness > 0.55f) {
                        a.ties.update_tie(st->id_data.id, 0.12f, 0.24f, 0.18f, now);
                        st->ties.update_tie(a.id_data.id, 0.12f, 0.26f, 0.20f, now);
                        a.summary.help_given++;
                        st->summary.help_received++;
                        a.memory.record({now, MemoryType::HelpedSomeone, st->id_data.id, kInvalidId, 0.48f, 0.35f});
                        st->memory.record({now, MemoryType::WasHelped, a.id_data.id, kInvalidId, 0.52f, 0.40f});
                        log_event(now, EventType::HelpRequestAndAssist, a.district_id, a.pos, a.id_data.id, st->id_data.id,
                                  "Citizen offered directions/assistance to stranger", out_new_events);
                        triggered = true;
                    }
                }

                if (triggered) {
                    a.last_event_sec = static_cast<float>(now);
                    district_event_cooldown[a.district_id] = now;
                    active_events++;
                }
            }
        }
    }

    (void)out_reports; // Crime reports emitted deterministically from Engine commit phase when ReportCrimeCall finishes
}

void SocialAndEventSystem::hash_state(StateHasher& h) const {
    h.mix_u32(static_cast<uint32_t>(conversations.size()));
    for (const auto& c : conversations) {
        h.mix_u32(c.id);
        h.mix_qfloat(c.elapsed_sec);
        h.mix_u32(c.turn_index);
    }
    h.mix_u32(static_cast<uint32_t>(groups.size()));
    for (const auto& g : groups) { h.mix_u32(g.id); h.mix_u32(g.shared_destination); }
    h.mix_u32(static_cast<uint32_t>(appointments.size()));
    for (const auto& ap : appointments) {
        h.mix_u32(ap.id);
        h.mix_u32(static_cast<uint32_t>(ap.state));
        h.mix_qfloat(ap.wait_sec);
    }
    h.mix_u32(static_cast<uint32_t>(lost_items.size()));
    for (const auto& li : lost_items) { h.mix_u32(li.id); h.mix_u32(li.resolved ? 1u : 0u); }
    h.mix_u32(static_cast<uint32_t>(hazards.size()));
    for (const auto& hz : hazards) { h.mix_u32(hz.id); h.mix_u32(hz.active ? 1u : 0u); h.mix_u32(hz.reported ? 1u : 0u); }
    h.mix_u32(next_conv_id);
    h.mix_u32(next_group_id);
    h.mix_u32(next_appt_id);
    h.mix_u32(next_item_id);
    h.mix_u32(next_hazard_id);
    h.mix_u64(next_event_id);
    h.mix_u64(next_report_id);
    for (const auto& [did, cd] : district_event_cooldown) {
        h.mix_u32(did);
        h.mix_double(cd, 100.0);
    }
}

JsonValue SocialAndEventSystem::save_state() const {
    JsonValue j = JsonValue::make_object();
    j["next_conv_id"] = next_conv_id;
    j["next_group_id"] = next_group_id;
    j["next_appt_id"] = next_appt_id;
    j["next_item_id"] = next_item_id;
    j["next_hazard_id"] = next_hazard_id;
    j["next_event_id"] = static_cast<uint64_t>(next_event_id);
    j["next_report_id"] = static_cast<uint64_t>(next_report_id);

    JsonValue jcds = JsonValue::make_array();
    for (const auto& [did, cd] : district_event_cooldown) {
        JsonValue e = JsonValue::make_object();
        e["d"] = did;
        e["t"] = cd;
        jcds.push_back(std::move(e));
    }
    j["district_cooldowns"] = std::move(jcds);

    JsonValue jconvs = JsonValue::make_array();
    for (const auto& c : conversations) {
        JsonValue jc = JsonValue::make_object();
        jc["id"] = c.id;
        jc["topic"] = c.topic;
        jc["start"] = c.start_time_sec;
        jc["dur"] = c.duration_sec;
        jc["el"] = c.elapsed_sec;
        jc["turn"] = c.turn_index;
        jc["conflict"] = c.is_conflict;
        jc["reconcile"] = c.is_reconcile;
        JsonValue parts = JsonValue::make_array();
        for (AgentId pid : c.participants) parts.push_back(pid);
        jc["parts"] = std::move(parts);
        jconvs.push_back(std::move(jc));
    }
    j["conversations"] = std::move(jconvs);

    JsonValue jgrps = JsonValue::make_array();
    for (const auto& g : groups) {
        JsonValue jg = JsonValue::make_object();
        jg["id"] = g.id;
        jg["leader"] = g.leader_id;
        jg["aff"] = g.shared_destination;
        jg["node"] = g.shared_node;
        jg["created"] = g.created_sec;
        JsonValue mem = JsonValue::make_array();
        for (AgentId mid : g.members) mem.push_back(mid);
        jg["members"] = std::move(mem);
        jgrps.push_back(std::move(jg));
    }
    j["groups"] = std::move(jgrps);

    JsonValue jappts = JsonValue::make_array();
    for (const auto& ap : appointments) {
        JsonValue ja = JsonValue::make_object();
        ja["id"] = ap.id; ja["a"] = ap.agent_a; ja["b"] = ap.agent_b;
        ja["aff"] = ap.venue_id; ja["node"] = ap.venue_node;
        ja["time"] = ap.scheduled_time_sec;
        ja["state"] = static_cast<uint32_t>(ap.state);
        ja["wait"] = ap.wait_sec;
        ja["resc"] = ap.reschedule_count;
        jappts.push_back(std::move(ja));
    }
    j["appointments"] = std::move(jappts);

    JsonValue jitems = JsonValue::make_array();
    for (const auto& li : lost_items) {
        JsonValue jl = JsonValue::make_object();
        jl["id"] = li.id; jl["owner"] = li.owner_id;
        jl["x"] = li.pos.x; jl["y"] = li.pos.y;
        jl["tag"] = li.item_tag; jl["t"] = li.dropped_sec;
        jl["picked"] = li.picked_by; jl["res"] = li.resolved;
        jitems.push_back(std::move(jl));
    }
    j["lost_items"] = std::move(jitems);

    JsonValue jhz = JsonValue::make_array();
    for (const auto& hz : hazards) {
        JsonValue jh = JsonValue::make_object();
        jh["id"] = hz.id; jh["x"] = hz.pos.x; jh["y"] = hz.pos.y;
        jh["r"] = hz.radius; jh["hr"] = hz.hearing_radius;
        jh["sev"] = static_cast<uint32_t>(hz.severity);
        jh["tag"] = hz.crime_tag; jh["ct"] = hz.created_sec; jh["et"] = hz.expires_sec;
        jh["rep"] = hz.reported; jh["act"] = hz.active;
        jhz.push_back(std::move(jh));
    }
    j["hazards"] = std::move(jhz);
    return j;
}

void SocialAndEventSystem::load_state(const JsonValue& j) {
    reset();
    next_conv_id = j.get_u32("next_conv_id", 1);
    next_group_id = j.get_u32("next_group_id", 1);
    next_appt_id = j.get_u32("next_appt_id", 1);
    next_item_id = j.get_u32("next_item_id", 1);
    next_hazard_id = j.get_u32("next_hazard_id", 1);
    next_event_id = j.get_u64("next_event_id", 1);
    next_report_id = j.get_u64("next_report_id", 1);

    for (const auto& e : j.at("district_cooldowns").as_array()) {
        district_event_cooldown[e.get_u32("d", 0)] = e.get_double("t", 0.0);
    }
    for (const auto& jc : j.at("conversations").as_array()) {
        ConversationSession c;
        c.id = jc.get_u32("id", 0); c.topic = jc.get_string("topic", "chat");
        c.start_time_sec = jc.get_double("start", 0.0); c.duration_sec = jc.get_float("dur", 60.0f);
        c.elapsed_sec = jc.get_float("el", 0.0f); c.turn_index = jc.get_u32("turn", 0);
        c.is_conflict = jc.get_bool("conflict", false); c.is_reconcile = jc.get_bool("reconcile", false);
        for (const auto& p : jc.at("parts").as_array()) c.participants.push_back(p.as_u32());
        conversations.push_back(std::move(c));
    }
    for (const auto& jg : j.at("groups").as_array()) {
        SocialGroup g;
        g.id = jg.get_u32("id", 0); g.leader_id = jg.get_u32("leader", 0);
        g.shared_destination = jg.get_u32("aff", kInvalidId); g.shared_node = jg.get_u32("node", kInvalidId);
        g.created_sec = jg.get_double("created", 0.0);
        for (const auto& m : jg.at("members").as_array()) g.members.push_back(m.as_u32());
        groups.push_back(std::move(g));
    }
    for (const auto& ja : j.at("appointments").as_array()) {
        Appointment ap;
        ap.id = ja.get_u32("id", 0); ap.agent_a = ja.get_u32("a", 0); ap.agent_b = ja.get_u32("b", 0);
        ap.venue_id = ja.get_u32("aff", kInvalidId); ap.venue_node = ja.get_u32("node", kInvalidId);
        ap.scheduled_time_sec = ja.get_double("time", 0.0);
        ap.state = static_cast<AppointmentState>(ja.get_u32("state", 0));
        ap.wait_sec = ja.get_float("wait", 0.0f); ap.reschedule_count = ja.get_u32("resc", 0);
        appointments.push_back(ap);
    }
    for (const auto& jl : j.at("lost_items").as_array()) {
        LostItem li;
        li.id = jl.get_u32("id", 0); li.owner_id = jl.get_u32("owner", 0);
        li.pos = {jl.get_float("x", 0.0f), jl.get_float("y", 0.0f)};
        li.item_tag = jl.get_string("tag", "wallet"); li.dropped_sec = jl.get_double("t", 0.0);
        li.picked_by = jl.get_u32("picked", kInvalidAgent); li.resolved = jl.get_bool("res", false);
        lost_items.push_back(std::move(li));
    }
    for (const auto& jh : j.at("hazards").as_array()) {
        HazardZone hz;
        hz.id = jh.get_u32("id", 0); hz.pos = {jh.get_float("x", 0.0f), jh.get_float("y", 0.0f)};
        hz.radius = jh.get_float("r", 45.0f); hz.hearing_radius = jh.get_float("hr", 90.0f);
        hz.severity = static_cast<CrimeSeverity>(jh.get_u32("sev", 1));
        hz.crime_tag = jh.get_string("tag", "incident");
        hz.created_sec = jh.get_double("ct", 0.0); hz.expires_sec = jh.get_double("et", 0.0);
        hz.reported = jh.get_bool("rep", false); hz.active = jh.get_bool("act", true);
        hazards.push_back(std::move(hz));
    }
}

} // namespace urbanai
