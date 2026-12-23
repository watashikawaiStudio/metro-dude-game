// UrbanAI owns needs, social state and intent. The game owns collision and movement.
const goals=['idle','work','eat','rest','sleep','social','meet','shop','stroll','explore','help','escape','report','return','observe','shelter','patrol'];
const roles=['시민','직장인','학생','상인','서비스직','순찰','관광객','은퇴자'];
const labels=['휴식','출근','식사','휴식','귀가','교류','약속','쇼핑','산책','탐색','도움','대피','신고','분실물','관찰','비 피하기','순찰'];

// Map the package's abstract planning graph onto Big Echo's actual districts.
// Destination fulfillment uses reachable sidewalk nodes, never a graph teleport.
export function cityForEcho(base){
  const city=JSON.parse(JSON.stringify(base));
  const locations=[
    [-497,-51],[-454,-51],[-351,-51],[-497,55],[-424,80],[-320,80],[-250,54],
    [-138,18],[-44,18],[138,18],[-138,80],[34,80],[138,80],[-64,108],
    [-44,146],[138,146],[52,108],[157,18],[194,62],[194,110],[177,23],
    [-528,-90],[-414,-220],[-320,-90],[-178,-168],[-1040,540],[-320,238],
    [-138,166],[-48,166],[16,180],[16,240],[150,146],[202,140],[217,156],
    [224,158],[-454,55],[-394,120],[-351,184], [92,56],[-21,46],[-24,108],
    [-394,-51],[108,-24],[-212,-253]
  ];
  city.bounds={min_x:-2000,min_y:-2000,max_x:2000,max_y:2000};
  city.nodes.forEach(n=>{[n.x,n.y]=locations[n.id]});
  for(const a of city.affordances)[a.x,a.y]=locations[a.node_id];
  for(const d of city.districts)[d.center_x,d.center_y]=locations[[11,4,17,28,22,32][d.id]];
  return city;
}
export function createUrban(bytes,base,people,onReport=()=>{}){
  let api;
  const denied=()=>8;
  const wasi={fd_close:denied,fd_prestat_get:denied,fd_prestat_dir_name:denied,fd_seek:denied,fd_write:denied,
    clock_time_get(id,precision,ptr){
      new DataView(api.memory.buffer).setBigUint64(ptr,BigInt(Math.floor(performance.now()*1e6)),true);return 0;
    },proc_exit(code){throw Error('UrbanAI exit '+code)}};
  api=new WebAssembly.Instance(new WebAssembly.Module(bytes),{wasi_snapshot_preview1:wasi}).exports;
  api._initialize();
  const city=cityForEcho(base);
  const input=new TextEncoder().encode(JSON.stringify(city)+'\0');
  if(input.length>131072)throw Error('UrbanAI city exceeds buffer');
  new Uint8Array(api.memory.buffer,api.buffer(),input.length).set(input);
  const eligible=n=>n.resident&&n.role==='civilian'&&!n.dead;
  const slots=people.filter(eligible);
  const count=slots.length;
  if(!count||api.start(count)!==count)throw Error('UrbanAI population initialization failed');
  const names=slots.map((_,i)=>{
    const ptr=api.agent_name(i),mem=new Uint8Array(api.memory.buffer);
    return new TextDecoder().decode(mem.subarray(ptr,mem.indexOf(0,ptr)));
  });
  const hazards=new Map();
  let acc=0,time=0,noise=0,last=-1,reportCount=0;
  function incident(x,z,r,playerCaused=false){
    if(time-last<.65)return;
    last=time;noise=1;
    const id=api.incident(x,z,r);
    hazards.set(id,{x,z,r,playerCaused,until:time+9,witnesses:new Set(slots.filter(n=>n&&eligible(n)&&!n.ride&&Math.hypot(n.x-x,n.z-z)<=r))});
  }
  function update(dt,p){
    acc+=dt;
    while(acc>=.25){
      acc-=.25;time+=.25;
      for(const [id,h] of hazards)if(time>h.until)hazards.delete(id);
      for(let i=0;i<count;i++){
        let n=slots[i];
        if(!n||!eligible(n)||!people.includes(n)){
          if(n)n.urban=null;
          n=slots[i]=people.find(q=>eligible(q)&&!slots.includes(q));
        }
        api.sync_agent(i,n?.x??-1900,n?.z??-1900,n?.yaw??0);
      }
      api.step(p.x,p.z,p.yaw||0,Number(!!p.vehicle),noise);noise=Math.max(0,noise-.25);
      for(let i=0;i<count;i++){
        const n=slots[i];if(!n)continue;
        const word=api.result(i),goal=word&255,action=(word>>>8)&255;
        const u=n.urban??={};
        u.name=names[i];
        const dest=city.nodes[api.target(i)];
        u.target=dest?{x:dest.x,z:dest.y}:null;
        if(u.danger?.until<time)u.danger=null;
        u.role=roles[word>>>24];u.goal=goals[goal];u.label=labels[goal];u.action=action;
        u.lod=(word>>>16)&15;u.mode=(word>>>20)&15;
        u.phone=[16,17,18,30].includes(action)||goal===12;
        u.social=[5,6,10,13].includes(goal)||[21,22,23,26,28].includes(action);
        u.destination=[1,2,4,7,15].includes(goal)?'visit':goal===3?'sit':'walk';
        u.run=action===2||goal===11;
        if(n.ride)continue;
        for(const danger of hazards.values()){
          if(!danger.witnesses.has(n))continue;
          if(goal===11&&time<danger.until-4){n.panicTimer=Math.max(n.panicTimer||0,.6);u.danger=danger;}
          if(u.phone&&goal===12)n.callTime=Math.max(n.callTime||0,1.5);
        }
      }
      for(let j=0;j<api.reports();j++){
        const w=slots[api.witness(j)],id=api.report_id(j),h=hazards.get(id);
        if(!h||!h.witnesses.has(w)||!w||w.dead||w.ride)continue;
        w.callTime=2;w.panicTimer=0;hazards.delete(id);reportCount++;onReport(w,h);
      }
    }
  }
  return {update,incident,get stats(){return {count,decisions:api.decisions(),reportCount}}};
}
