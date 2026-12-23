#include "urbanai/engine.hpp"
using namespace urbanai;
#define API(name) extern "C" __attribute__((export_name(#name)))
static UrbanAIEngine engine;
static char input[131072];
static ExternalPlayerState player;
API(buffer) char* buffer(){return input;}
API(start) int start(unsigned count){
    JsonValue city;std::string error;
    if(!JsonValue::parse(input,city,error))return -1;
    EngineConfig cfg;
    cfg.worker_threads=1;
    cfg.time_scale=12;
    cfg.enable_why_trace=false;
    if(!engine.init_from_json(cfg,city,error))return -2;
    engine.populate_city(count);
    for(auto& a:engine.agents_mut()){
        if(a.id_data.role==AgentRole::PolicePatrol)a.id_data.role=AgentRole::Citizen;
    }
    player.active=true;
    return engine.agents().size();
}
API(sync_agent) void sync_agent(unsigned i,float x,float z,float yaw){
    auto& a=engine.agents_mut()[i];
    a.pos={x,z};a.facing_rad=yaw;
}
API(incident) unsigned incident(float x,float z,float rad){
    return engine.inject_hazard({x,z},rad,CrimeSeverity::High,"danger",105);
}
API(step) void step(float x,float z,float yaw,int car,float noise){
    player.position={x,z};player.forward={-sinf(yaw),-cosf(yaw)};
    player.in_vehicle=car;player.noise_level=noise;
    player.action_tag=noise>0?"threat":"none";
    engine.set_player_state(player);engine.tick();
}
API(result) unsigned result(unsigned i){
    const auto& a=engine.agents()[i];
    return unsigned(a.plan.goal)|(unsigned(a.action.type)<<8)|(unsigned(a.lod)<<16)|(unsigned(a.action.mode)<<20)|(unsigned(a.id_data.role)<<24);
}
API(reports) int reports(){return engine.last_crime_reports().size();}
API(witness) int witness(int index){
    const auto& r=engine.last_crime_reports()[index];
    int i=0;
    for(const auto& a:engine.agents()){if(a.id_data.id==r.reporter_id)return i;i++;}
    return -1;
}
API(report_id) unsigned report_id(int index){return engine.last_crime_reports()[index].hazard_id;}
API(decisions) unsigned decisions(){return engine.stats().total_decisions;}
API(target) int target(unsigned i){
    auto& a=engine.agents()[i];
    auto& plan=a.plan;
    for(auto step=plan.steps.rbegin();step!=plan.steps.rend();++step)
        if(step->target_node!=kInvalidId)return step->target_node;
    return -1;
}
API(agent_name) const char* agent_name(unsigned i){return engine.agents()[i].id_data.name.c_str();}
