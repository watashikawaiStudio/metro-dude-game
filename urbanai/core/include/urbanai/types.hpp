#pragma once

#include <cmath>
#include <cstdint>
#include <string>
#include <string_view>

namespace urbanai {

using AgentId = uint32_t;
using NodeId = uint32_t;
using EdgeId = uint32_t;
using AffordanceId = uint32_t;
using DistrictId = uint32_t;
using SignalId = int32_t;
using BusRouteId = uint32_t;
using BusId = uint32_t;
using GroupId = uint32_t;
using AppointmentId = uint32_t;
using ConversationId = uint32_t;
using HazardId = uint32_t;
using LostItemId = uint32_t;

constexpr AgentId kInvalidAgent = 0;
constexpr uint32_t kInvalidId = 0xFFFFFFFFu;
constexpr size_t kMaxSocialTies = 12;
constexpr size_t kMaxMemories = 20;

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;

    constexpr Vec2() = default;
    constexpr Vec2(float px, float py) : x(px), y(py) {}

    constexpr Vec2 operator+(const Vec2& o) const { return {x + o.x, y + o.y}; }
    constexpr Vec2 operator-(const Vec2& o) const { return {x - o.x, y - o.y}; }
    constexpr Vec2 operator*(float s) const { return {x * s, y * s}; }
    Vec2& operator+=(const Vec2& o) { x += o.x; y += o.y; return *this; }

    float length_sq() const { return x * x + y * y; }
    float length() const { return std::sqrt(x * x + y * y); }
    Vec2 normalized() const {
        float l = length();
        return (l > 1e-5f) ? Vec2{x / l, y / l} : Vec2{0.0f, 0.0f};
    }
    static float dist(const Vec2& a, const Vec2& b) { return (a - b).length(); }
    static float dist_sq(const Vec2& a, const Vec2& b) { return (a - b).length_sq(); }
    static float dot(const Vec2& a, const Vec2& b) { return a.x * b.x + a.y * b.y; }
};

inline float clamp01(float v) { return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v); }
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

enum class LodTier : uint8_t {
    LOD0_Active = 0,     // 0-65m (exit 78m): full AI, RVO, perception, social, micro-events
    LOD1_Simplified = 1, // 65-190m (exit 220m): lower-freq graph move, keeps active goal/action/group
    LOD2_Abstract = 2,   // 190m+ / indoor: edge travel time simulation, full identity/needs/ties
    LOD3_Dormant = 3     // sleeping / long stay: lazy timestamp evaluation
};

enum class AgentRole : uint8_t {
    Citizen = 0,
    Commuter,
    Student,
    Merchant,
    ServiceWorker,
    PolicePatrol,
    Tourist,
    Retiree
};

enum class NodeType : uint8_t {
    Street = 0,
    Crosswalk,
    BusStop,
    BuildingEntrance,
    ParkPath,
    BeachPath,
    Overlook,
    TransitHub
};

enum class TransportMode : uint8_t {
    Walk = 0,
    Bike = 1,
    Car = 2,
    Bus = 3
};

enum class WeatherType : uint8_t {
    Clear = 0,
    Cloudy,
    Rain,
    Storm
};

enum class MoodTag : uint8_t {
    Neutral = 0,
    Happy,
    Excited,
    Relaxed,
    Bored,
    Anxious,
    Angry,
    Tired,
    Scared
};

enum class RelationType : uint8_t {
    Acquaintance = 0,
    Friend,
    Family,
    Coworker,
    Rival
};

enum class AffordanceType : uint8_t {
    Residence = 0,
    Workplace,
    Bench,
    Shop,
    Cafe,
    Crosswalk,
    BusStop,
    ParkingSpot,
    ParkZone,
    BeachZone,
    Overlook,
    Shelter,
    Restaurant,
    Plaza,
    Gym,
    Library,
    Custom
};

enum class GoalType : uint8_t {
    Idle = 0,
    Work,
    Eat,
    Rest,
    Sleep,
    Socialize,
    KeepAppointment,
    Shop,
    Stroll,
    ExploreCuriosity,
    HelpSomeone,
    EvacuateHazard,
    ReportCrime,
    ReturnLostItem,
    ObserveEnvironment,
    TakeShelterRain,
    Patrol
};

// Covers all 16+ required everyday, transport, social, curiosity, and emergent behaviors
enum class ActionType : uint8_t {
    None = 0,
    Walk,
    Run,
    CrossCrosswalk,
    AvoidObstacle,
    EnterBuilding,
    ExitBuilding,
    BoardVehicle,
    DriveVehicle,
    AlightVehicle,
    RideBicycle,
    WaitForTransit,
    RideTransit,
    StrollAndRest,
    EatAndShop,
    CommuteAndWork,
    CheckSmartphone,
    SendTextMessage,
    MakePhoneCall,
    ObserveEnvironment,
    ExploreNewPlace,
    // Social & emergent extensions
    Converse,
    WaitForCompanion,
    GroupWalk,
    DropItem,
    PickUpAndReturnItem,
    OfferHelp,
    Argue,
    Reconcile,
    EvacuateHazard,
    ReportCrimeCall,
    SleepAtHome,
    TakeShelter,
    COUNT
};

enum class ActionStatus : uint8_t {
    Running = 0,
    Succeeded,
    Failed,
    Interrupted
};

enum class EventType : uint8_t {
    None = 0,
    ChanceEncounter,
    DropItem,
    LostItemReturn,
    AppointmentLate,
    WrongTurnLost,
    ScheduleChange,
    HelpRequestAndAssist,
    SocialConflict,
    SocialReconcile,
    AbstractCrimeOrHazard,
    WeatherShiftReaction,
    CuriosityDetour
};

enum class MemoryType : uint8_t {
    None = 0,
    MetFriend,
    GoodConversation,
    Argument,
    Reconciled,
    HelpedSomeone,
    WasHelped,
    ReturnedItem,
    LostItem,
    WitnessedCrime,
    VisitedNewPlace,
    LateToAppointment,
    VenueClosed,
    WeatherSoaked,
    PlayerInteraction
};

enum class UtteranceIntent : uint8_t {
    Greet = 0,
    Chat,
    Invite,
    Agree,
    Decline,
    Apologize,
    Thank,
    WarnHazard,
    AskHelp,
    OfferHelp,
    Disagree,
    Reconcile,
    TextRunningLate,
    TextReschedule,
    CallEmergency
};

enum class UtteranceTone : uint8_t {
    Friendly = 0,
    Neutral,
    Hurried,
    Worried,
    Annoyed,
    Warm,
    Urgent
};

enum class AppointmentState : uint8_t {
    Scheduled = 0,
    EnRoute,
    Waiting,
    Active,
    Rescheduled,
    Cancelled,
    Missed,
    Completed
};

enum class AnimPose : uint8_t {
    Idle = 0,
    Walk,
    Run,
    Sit,
    Drive,
    RideBike,
    Talk,
    PhoneLook,
    PhoneCall,
    Wave,
    LookAround,
    Cower,
    PointWarn,
    ShopInteract,
    Sleep
};

enum class CrimeSeverity : uint8_t {
    Low = 0,
    Medium,
    High,
    Critical
};

// Interest bit flags for fast matching against affordance interest tags
enum InterestBit : uint32_t {
    kIntNone     = 0,
    kIntOcean    = 1u << 0,
    kIntNature   = 1u << 1,
    kIntScenic   = 1u << 2,
    kIntCoffee   = 1u << 3,
    kIntFood     = 1u << 4,
    kIntShopping = 1u << 5,
    kIntSocial   = 1u << 6,
    kIntSports   = 1u << 7,
    kIntCulture  = 1u << 8,
    kIntArt      = 1u << 9,
    kIntTech     = 1u << 10,
    kIntQuiet    = 1u << 11,
    kIntPhoto    = 1u << 12,
    kIntFashion  = 1u << 13,
    kIntHealth   = 1u << 14
};

inline uint32_t interest_tag_to_bit(std::string_view tag) {
    if (tag == "ocean") return kIntOcean;
    if (tag == "nature") return kIntNature;
    if (tag == "scenic") return kIntScenic;
    if (tag == "coffee") return kIntCoffee;
    if (tag == "food") return kIntFood;
    if (tag == "shopping") return kIntShopping;
    if (tag == "social") return kIntSocial;
    if (tag == "sports") return kIntSports;
    if (tag == "culture") return kIntCulture;
    if (tag == "art") return kIntArt;
    if (tag == "tech") return kIntTech;
    if (tag == "quiet") return kIntQuiet;
    if (tag == "photo") return kIntPhoto;
    if (tag == "fashion") return kIntFashion;
    if (tag == "health") return kIntHealth;
    return kIntNone;
}

inline const char* to_string(LodTier t) {
    switch (t) {
        case LodTier::LOD0_Active: return "LOD0";
        case LodTier::LOD1_Simplified: return "LOD1";
        case LodTier::LOD2_Abstract: return "LOD2";
        case LodTier::LOD3_Dormant: return "LOD3";
    }
    return "LOD2";
}

inline const char* to_string(AgentRole r) {
    switch (r) {
        case AgentRole::Citizen: return "Citizen";
        case AgentRole::Commuter: return "Commuter";
        case AgentRole::Student: return "Student";
        case AgentRole::Merchant: return "Merchant";
        case AgentRole::ServiceWorker: return "ServiceWorker";
        case AgentRole::PolicePatrol: return "PolicePatrol";
        case AgentRole::Tourist: return "Tourist";
        case AgentRole::Retiree: return "Retiree";
    }
    return "Citizen";
}

inline const char* to_string(TransportMode m) {
    switch (m) {
        case TransportMode::Walk: return "Walk";
        case TransportMode::Bike: return "Bike";
        case TransportMode::Car: return "Car";
        case TransportMode::Bus: return "Bus";
    }
    return "Walk";
}

inline const char* to_string(WeatherType w) {
    switch (w) {
        case WeatherType::Clear: return "Clear";
        case WeatherType::Cloudy: return "Cloudy";
        case WeatherType::Rain: return "Rain";
        case WeatherType::Storm: return "Storm";
    }
    return "Clear";
}

inline const char* to_string(MoodTag m) {
    switch (m) {
        case MoodTag::Neutral: return "Neutral";
        case MoodTag::Happy: return "Happy";
        case MoodTag::Excited: return "Excited";
        case MoodTag::Relaxed: return "Relaxed";
        case MoodTag::Bored: return "Bored";
        case MoodTag::Anxious: return "Anxious";
        case MoodTag::Angry: return "Angry";
        case MoodTag::Tired: return "Tired";
        case MoodTag::Scared: return "Scared";
    }
    return "Neutral";
}

inline const char* to_string(GoalType g) {
    switch (g) {
        case GoalType::Idle: return "Idle";
        case GoalType::Work: return "Work";
        case GoalType::Eat: return "Eat";
        case GoalType::Rest: return "Rest";
        case GoalType::Sleep: return "Sleep";
        case GoalType::Socialize: return "Socialize";
        case GoalType::KeepAppointment: return "KeepAppointment";
        case GoalType::Shop: return "Shop";
        case GoalType::Stroll: return "Stroll";
        case GoalType::ExploreCuriosity: return "ExploreCuriosity";
        case GoalType::HelpSomeone: return "HelpSomeone";
        case GoalType::EvacuateHazard: return "EvacuateHazard";
        case GoalType::ReportCrime: return "ReportCrime";
        case GoalType::ReturnLostItem: return "ReturnLostItem";
        case GoalType::ObserveEnvironment: return "ObserveEnvironment";
        case GoalType::TakeShelterRain: return "TakeShelterRain";
        case GoalType::Patrol: return "Patrol";
    }
    return "Idle";
}

inline const char* to_string(ActionType a) {
    switch (a) {
        case ActionType::None: return "None";
        case ActionType::Walk: return "Walk";
        case ActionType::Run: return "Run";
        case ActionType::CrossCrosswalk: return "CrossCrosswalk";
        case ActionType::AvoidObstacle: return "AvoidObstacle";
        case ActionType::EnterBuilding: return "EnterBuilding";
        case ActionType::ExitBuilding: return "ExitBuilding";
        case ActionType::BoardVehicle: return "BoardVehicle";
        case ActionType::DriveVehicle: return "DriveVehicle";
        case ActionType::AlightVehicle: return "AlightVehicle";
        case ActionType::RideBicycle: return "RideBicycle";
        case ActionType::WaitForTransit: return "WaitForTransit";
        case ActionType::RideTransit: return "RideTransit";
        case ActionType::StrollAndRest: return "StrollAndRest";
        case ActionType::EatAndShop: return "EatAndShop";
        case ActionType::CommuteAndWork: return "CommuteAndWork";
        case ActionType::CheckSmartphone: return "CheckSmartphone";
        case ActionType::SendTextMessage: return "SendTextMessage";
        case ActionType::MakePhoneCall: return "MakePhoneCall";
        case ActionType::ObserveEnvironment: return "ObserveEnvironment";
        case ActionType::ExploreNewPlace: return "ExploreNewPlace";
        case ActionType::Converse: return "Converse";
        case ActionType::WaitForCompanion: return "WaitForCompanion";
        case ActionType::GroupWalk: return "GroupWalk";
        case ActionType::DropItem: return "DropItem";
        case ActionType::PickUpAndReturnItem: return "PickUpAndReturnItem";
        case ActionType::OfferHelp: return "OfferHelp";
        case ActionType::Argue: return "Argue";
        case ActionType::Reconcile: return "Reconcile";
        case ActionType::EvacuateHazard: return "EvacuateHazard";
        case ActionType::ReportCrimeCall: return "ReportCrimeCall";
        case ActionType::SleepAtHome: return "SleepAtHome";
        case ActionType::TakeShelter: return "TakeShelter";
        case ActionType::COUNT: return "COUNT";
    }
    return "None";
}

inline const char* to_string(EventType e) {
    switch (e) {
        case EventType::None: return "None";
        case EventType::ChanceEncounter: return "ChanceEncounter";
        case EventType::DropItem: return "DropItem";
        case EventType::LostItemReturn: return "LostItemReturn";
        case EventType::AppointmentLate: return "AppointmentLate";
        case EventType::WrongTurnLost: return "WrongTurnLost";
        case EventType::ScheduleChange: return "ScheduleChange";
        case EventType::HelpRequestAndAssist: return "HelpRequestAndAssist";
        case EventType::SocialConflict: return "SocialConflict";
        case EventType::SocialReconcile: return "SocialReconcile";
        case EventType::AbstractCrimeOrHazard: return "AbstractCrimeOrHazard";
        case EventType::WeatherShiftReaction: return "WeatherShiftReaction";
        case EventType::CuriosityDetour: return "CuriosityDetour";
    }
    return "None";
}

inline const char* to_string(AffordanceType t) {
    switch (t) {
        case AffordanceType::Residence: return "Residence";
        case AffordanceType::Workplace: return "Workplace";
        case AffordanceType::Bench: return "Bench";
        case AffordanceType::Shop: return "Shop";
        case AffordanceType::Cafe: return "Cafe";
        case AffordanceType::Crosswalk: return "Crosswalk";
        case AffordanceType::BusStop: return "BusStop";
        case AffordanceType::ParkingSpot: return "ParkingSpot";
        case AffordanceType::ParkZone: return "ParkZone";
        case AffordanceType::BeachZone: return "BeachZone";
        case AffordanceType::Overlook: return "Overlook";
        case AffordanceType::Shelter: return "Shelter";
        case AffordanceType::Restaurant: return "Restaurant";
        case AffordanceType::Plaza: return "Plaza";
        case AffordanceType::Gym: return "Gym";
        case AffordanceType::Library: return "Library";
        case AffordanceType::Custom: return "Custom";
    }
    return "Custom";
}

inline AffordanceType parse_affordance_type(std::string_view s) {
    if (s == "Residence") return AffordanceType::Residence;
    if (s == "Workplace") return AffordanceType::Workplace;
    if (s == "Bench") return AffordanceType::Bench;
    if (s == "Shop") return AffordanceType::Shop;
    if (s == "Cafe") return AffordanceType::Cafe;
    if (s == "Crosswalk") return AffordanceType::Crosswalk;
    if (s == "BusStop") return AffordanceType::BusStop;
    if (s == "ParkingSpot") return AffordanceType::ParkingSpot;
    if (s == "ParkZone") return AffordanceType::ParkZone;
    if (s == "BeachZone") return AffordanceType::BeachZone;
    if (s == "Overlook") return AffordanceType::Overlook;
    if (s == "Shelter") return AffordanceType::Shelter;
    if (s == "Restaurant") return AffordanceType::Restaurant;
    if (s == "Plaza") return AffordanceType::Plaza;
    if (s == "Gym") return AffordanceType::Gym;
    if (s == "Library") return AffordanceType::Library;
    return AffordanceType::Custom;
}

inline NodeType parse_node_type(std::string_view s) {
    if (s == "Crosswalk") return NodeType::Crosswalk;
    if (s == "BusStop") return NodeType::BusStop;
    if (s == "BuildingEntrance") return NodeType::BuildingEntrance;
    if (s == "ParkPath") return NodeType::ParkPath;
    if (s == "BeachPath") return NodeType::BeachPath;
    if (s == "Overlook") return NodeType::Overlook;
    if (s == "TransitHub") return NodeType::TransitHub;
    return NodeType::Street;
}

inline TransportMode parse_transport_mode(std::string_view s) {
    if (s == "Bike") return TransportMode::Bike;
    if (s == "Car") return TransportMode::Car;
    if (s == "Bus") return TransportMode::Bus;
    return TransportMode::Walk;
}

inline const char* to_string(RelationType r) {
    switch (r) {
        case RelationType::Acquaintance: return "Acquaintance";
        case RelationType::Friend: return "Friend";
        case RelationType::Family: return "Family";
        case RelationType::Coworker: return "Coworker";
        case RelationType::Rival: return "Rival";
    }
    return "Acquaintance";
}

inline const char* to_string(AnimPose p) {
    switch (p) {
        case AnimPose::Idle: return "Idle";
        case AnimPose::Walk: return "Walk";
        case AnimPose::Run: return "Run";
        case AnimPose::Sit: return "Sit";
        case AnimPose::Drive: return "Drive";
        case AnimPose::RideBike: return "RideBike";
        case AnimPose::Talk: return "Talk";
        case AnimPose::PhoneLook: return "PhoneLook";
        case AnimPose::PhoneCall: return "PhoneCall";
        case AnimPose::Wave: return "Wave";
        case AnimPose::LookAround: return "LookAround";
        case AnimPose::Cower: return "Cower";
        case AnimPose::PointWarn: return "PointWarn";
        case AnimPose::ShopInteract: return "ShopInteract";
        case AnimPose::Sleep: return "Sleep";
    }
    return "Idle";
}

} // namespace urbanai
