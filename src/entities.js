import {buildWalks,releaseActivity} from './life.js';
import { lanes, lanePosition } from './traffic.js';
import * as THREE from 'three';
import {
  createVehicleMesh, createCharacterRig, createChopperMesh, createWeaponMesh,
  VEHICLE_SPECS, poseCharacterRig,
} from './models.js';
import {
  LANDMARKS, RESTRICTED_ZONES,ROAD_SEGMENTS, OCEAN_Y, isOnRoad,
  getTerrainHeight, getTerrainNormal,
} from './terrain.js';

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));

const SHIRT_PALETTE = [0xd94646, 0x2563eb, 0x16a34a, 0x9333ea, 0xea580c, 0xf8fafc, 0x0ea5e9, 0xec4899, 0xf59e0b];
const PANTS_PALETTE = [0x1e293b, 0x334155, 0x3b4a62, 0x4b5563, 0x2c2e38];
const HAIR_PALETTE = [0x2c1d13, 0x4a3222, 0x18181b, 0x855a2c, 0x6b7280, 0xd4a359];

export function createEntityManager(scene, textures, world) {
  const vehicles = [];
  const npcs = [];
  world.people=npcs;world.onRoad=isOnRoad;
  const walks=world.walks=buildWalks(world,ROAD_SEGMENTS,RESTRICTED_ZONES,isOnRoad);
  const pickups = [];
  const roadblocks = [];
  let policeChopper = null;

  const cashGeo = new THREE.BoxGeometry(0.65, 0.24, 0.34);
  const cashMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x059669, emissiveIntensity: 0.7, roughness: 0.3 });

  function spawnVehicle(typeKey, x, z, yaw, isAi = true, route = null) {
    const spec = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
    const visual = createVehicleMesh(typeKey);
    const y = spec.isBoat ? OCEAN_Y : world.getGroundHeight(x, z, 80);
    visual.root.position.set(x, y, z);
    visual.root.rotation.y = yaw;
    scene.add(visual.root);

    const maxHp = spec.isSwat ? 650 : spec.isHeli ? 480 : spec.isMoto ? 200 : spec.isBoat ? 420 : 360;
    const v = {
      typeKey, spec, visual,
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      yaw, pitch: 0, roll: 0,
      speed: 0, steer: 0, wheelRot: 0,
      rotorRpm: 0,
      hp: maxHp, maxHp,
      crashCd: 0,
      burning: false, burnTimer: 0,
      isAi,
      route, passengers: isAi && spec.isPolice ? (spec.isSwat ? 2 : 1) : 0,
      deployed:false, blockedTime:0,
      aiTargetSpeed: rand(9,13.5),
      sirenOn: false,
      dead: false,
      boost: false,
      braking: false,
      owned: !isAi,
    };
    vehicles.push(v);
    return v;
  }

  function spawnNPC(x, z, role = 'civilian', opts = {}) {
    const dark = Math.random() < 0.35;
    const rig = createCharacterRig(role, textures, {
      shirt: role === 'civilian' ? SHIRT_PALETTE[randInt(0, SHIRT_PALETTE.length - 1)] : undefined,
      pants: role === 'civilian' ? PANTS_PALETTE[randInt(0, PANTS_PALETTE.length - 1)] : undefined,
      hair: HAIR_PALETTE[randInt(0, HAIR_PALETTE.length - 1)],
      skin: dark ? 0x9c6644 : 0xf2bf98,
      dark,
    });
    const gy = world.getGroundHeight(x, z, 85);
    rig.root.position.set(x, gy, z);
    scene.add(rig.root);

    // Equip visible weapon models on armed security/cops/military/gangsters!
    let weaponId = -1;
    if (role === 'swat') weaponId = 10;
    else if (role === 'military') weaponId = 10;
    else if (role === 'gang') weaponId = 11;
    else if (role === 'cop' || role === 'guard') weaponId = 2;
    if (weaponId >= 0) {
      const wm = createWeaponMesh(weaponId, textures, false);
      rig.weaponMount.add(wm);
    }

    const maxHp = role === 'swat' ? 145 : role === 'military' ? 125 : role === 'gang' ? 95 : (role === 'cop' || role === 'guard' ? 90 : 58);
    const npc = {
      rig, role,
      isCop: role === 'cop' || role === 'swat',
      isSwat: role === 'swat',
      isMilitary: role === 'military',
      isGang: role === 'gang',
      bankGuard: !!opts.bankGuard,
      zoneId: opts.zoneId || null,
      hostile: !!opts.hostile,
      provoked: false,
      stationary: !!opts.stationary,
      homeX: x, homeZ: z,
      patrolR: opts.patrolR || 12,
      x, y: gy, z,
      vx: 0, vy: 0, vz: 0,
      yaw: opts.yaw ?? rand(0, Math.PI * 2),
      hp: maxHp, maxHp,
      walkPhase: rand(0, 6.28),
      panicTimer: 0, ragdollTimer: 0,
      rPitch: 0, rRoll: 0, wx: 0, wy: 0, wz: 0,
      attackCd: rand(0.55, 1.15), wanderTimer: rand(2, 5),
      dead: false, despawnTimer: 0,
      seed: Math.random() * 100, goal:null, pace:rand(1.1,2.1),
      sidewalk:opts.sidewalk, suspicion:0, memory:0, lastSeen:null, seesPlayer:false,
    };
    npcs.push(npc);
    return npc;
  }

  function spawnPickup(x, y, z, val) {
    const gy = Math.max(OCEAN_Y + 0.5, world.getGroundHeight(x, z, y + 4) + 0.55);
    const m = new THREE.Mesh(cashGeo, cashMat);
    m.position.set(x, gy, z);
    scene.add(m);
    pickups.push({ mesh: m, x, y: gy, z, val });
  }

  function spawnRoadblock(x, z, yaw = 0) {
    const gy = world.getGroundHeight(x, z, 85);
    if (gy < OCEAN_Y + 0.6) return;
    const g = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ map: textures.hazardRampTex, roughness: 0.7 });
    const left = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15, 0.72), bMat);
    left.position.set(-2.4, 0.58, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15, 0.72), bMat);
    right.position.set(2.4, 0.58, 0);
    const redOrb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    redOrb.position.set(-4.0, 1.32, 0);
    const blueOrb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0x2266ff }));
    blueOrb.position.set(4.0, 1.32, 0);
    g.add(left, right, redOrb, blueOrb);
    g.position.set(x, gy, z);
    g.rotation.y = yaw;
    scene.add(g);
    roadblocks.push({ group: g, redOrb, blueOrb, x, y: gy, z, life: 55 });
  }

  function spawnChopper(player) {
    if (policeChopper) return policeChopper;
    const visual = createChopperMesh();
    const cx = player.x - 68, cz = player.z - 68;
    const cy = Math.max(36, getTerrainHeight(cx, cz) + 28);
    visual.group.position.set(cx, cy, cz);
    scene.add(visual.group);
    policeChopper = {
      visual, x: cx, y: cy, z: cz,
      vy: 0, yaw: 0, hp: 300, fireCd: 1.6, crashing: false,
    };
    return policeChopper;
  }

  function clearChopper() {
    if (policeChopper) { scene.remove(policeChopper.visual.group); policeChopper = null; }
  }
  function clearRoadblocks() {
    for (const rb of roadblocks) scene.remove(rb.group);
    roadblocks.length = 0;
  }

  function isClearForVehicle(x, z, minCarDist = 14) {
    const gy = world.getGroundHeight(x, z, 80);
    if (gy < OCEAN_Y + 0.8) return false;
    if (world.isPointBlocked(x, z, 2.5, gy + 0.5)) return false;
    return vehicles.every((v) => Math.hypot(v.x - x, v.z - z) >= minCarDist);
  }

  function isClearForNPC(x, z) {
    const gy = world.getGroundHeight(x, z, 80);
    if (gy < OCEAN_Y + 0.8) return false;
    if (world.isPointBlocked(x, z, 0.8, gy + 0.5)) return false;
    if (world.props.some(o=>Math.hypot(o.x-x,o.z-z)<1)) return false;
    if (vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 3.6)) return false;
    return npcs.every((n) => Math.hypot(n.x - x, n.z - z) >= 2.6);
  }

  // Spawn a newly bought vehicle cleanly in front of Dealership / Player / Ocean Marina!
  function spawnPurchasedVehicle(typeKey, player, atDealer = false) {
    const spec = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
    if (spec.isBoat) {
      // Find closest open Pacific Ocean spot if player is at beach, else Santa Cruz Marina Cove!
      let bx = 236, bz = 182, byaw = 0.85;
      const pfX = -Math.sin(player.yaw), pfZ = -Math.cos(player.yaw);
      if (getTerrainHeight(player.x + pfX * 14, player.z + pfZ * 14) < OCEAN_Y - 0.5) {
        bx = player.x + pfX * 14;
        bz = player.z + pfZ * 14;
        byaw = player.yaw + Math.PI;
      }
      for (let i = 0; i < 12; i++) {
        const tx = bx + (i % 4) * 7, tz = bz + Math.floor(i / 4) * 7;
        if (getTerrainHeight(tx, tz) < OCEAN_Y - 0.3 && vehicles.every((v) => Math.hypot(v.x - tx, v.z - tz) > 5.5)) {
          return spawnVehicle('boat', tx, tz, byaw, false);
        }
      }
      return null;
    }

    if (spec.isHeli) {
      const pads = [...(world.helipads || [])].sort(
        (a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z)
      );
      for (const pad of pads) {
        if (vehicles.every((o) => o.dead || Math.hypot(o.x - pad.x, o.z - pad.z) > 6.5)) {
          const h = spawnVehicle('heli', pad.x, pad.z, pad.yaw || 0, false);
          h.y = pad.y;
          h.visual.root.position.set(h.x, h.y, h.z);
          return h;
        }
      }
      // Fallback: spawn slightly offset on the closest helipad
      if (pads.length) {
        const pad = pads[0];
        const h = spawnVehicle('heli', pad.x + 5, pad.z, pad.yaw || 0, false);
        h.y = pad.y;
        h.visual.root.position.set(h.x, h.y, h.z);
        return h;
      }
      return null;
    }

    // Deliveries use an open shoulder, including when ordered from indoors.
    // Check the entire hull and an extra five metres of forward clearance.
    const candidates=atDealer ? [[52,128,Math.PI/2],[63,131,Math.PI/2],[45,129,0]] : [];
    const slots=[];
    for(const seg of ROAD_SEGMENTS) {
      if(seg.type==='dirt') continue;
      const dx=(seg.bx-seg.ax)/seg.len, dz=(seg.bz-seg.az)/seg.len;
      const along=(player.x-seg.ax)*dx+(player.z-seg.az)*dz;
      for(const gap of [0,-8,8,-16,16]) for(const side of [-1,1]) {
        const t=Math.max(4,Math.min(seg.len-4,along+gap));
        const x=seg.ax+dx*t-dz*side*(seg.width/2+1.65);
        const z=seg.az+dz*t+dx*side*(seg.width/2+1.65);
        const dist=Math.hypot(player.x-x,player.z-z);
        if(dist>125 || dist<4 || isOnRoad(x,z,0.5)) continue;
        const yaw=Math.atan2(dx*side,dz*side);
        slots.push({x,z,yaw,dist});
      }
    }
    for(const {x,z,yaw} of slots.sort((a,b)=>a.dist-b.dist)) candidates.push([x,z,yaw],[x,z,yaw+Math.PI]);
    for(const [x,z,yaw] of candidates) {
      if(!isClearForVehicle(x,z,6.4)) continue;
      if(world.interiors.some(r=>x>=r.x0 && x<=r.x1 && z>=r.z0 && z<=r.z1)) continue;
      const clearance=spec.w/2+0.24;
      let open=true;
      for(let k=-spec.l/2;k<spec.l/2+5;k+=0.7) {
        const tx=x+k*Math.sin(yaw), tz=z+k*Math.cos(yaw), h=getTerrainHeight(tx,tz);
        if(h<0.8 || world.isPointBlocked(tx,tz,clearance,h+0.25) ||
            world.props.some(o=>o.kind==='lamp' && Math.hypot(o.x-tx,o.z-tz)<clearance) ||
            vehicles.some(other=>Math.hypot(other.x-tx,other.z-tz)<3)) {
          open=false;
          break;
        }
      }
      if(open) return spawnVehicle(typeKey,x,z,yaw,false);
    }
    return null;
  }

  function spawnPoliceReinforcement(player, isSwat = false,hidden=()=>true) {
    const candidates=[];
    for(const lane of lanes) {
      for(let i=0;i<lane.length;i+=12) {
        const [x,z]=lane[i];
        const d=Math.hypot(player.x-x,player.z-z);
        if(d<62 || d>105 || !hidden(x,z,4) || !isClearForVehicle(x,z,10)) continue;
        const yaw=Math.atan2(player.x-x,player.z-z);
        const clear=world.raycastWorld(x,getTerrainHeight(x,z)+1,z,Math.sin(yaw),0,Math.cos(yaw),d);
        candidates.push({x,z,yaw,route:{lane,index:i},score:clear+rand(0,30)});
      }
    }
    if(!candidates.length) return null;
    const pick=candidates.sort((a,b)=>b.score-a.score)[0];
    const v=spawnVehicle(isSwat?'swat':'police',pick.x,pick.z,pick.yaw,true,pick.route);
    v.sirenOn=v.reinforcement=true;
    return v;
  }

  function residentPoint(player,hidden=()=>true) {
    for(let attempt=0;attempt<100 && walks.starts.length;attempt++) {
      const node=walks.starts[randInt(0,walks.starts.length-1)],{x,z}=node;
      const d=player?Math.hypot(player.x-x,player.z-z):0;
      if(player && (d<31 || d>94 || !hidden(x,z,2))) continue;
      if(isClearForNPC(x,z)) return node;
    }
  }
  function spawnResident(player,role='civilian',hidden) {
    const node=residentPoint(player,hidden);
    if(!node) return;
    const n=spawnNPC(node.x,node.z,role,{yaw:rand(0,Math.PI*2)});
    n.node=node;n.resident=true;
    return n;
  }
  function trafficPoint(player,hidden=()=>true) {
    for(let k=0;k<110 && lanes.length;k++) {
      const lane=lanes[randInt(0,lanes.length-1)];
      const pt=lanePosition(lane,randInt(0,lane.length-1)),{x,z}=pt;
      const d=player?Math.hypot(player.x-x,player.z-z):0;
      if(player && (d<52 || d>138 || !hidden(x,z,4))) continue;
      if(!walks.near(x,z,16) || !isClearForVehicle(x,z,13)) continue;
      if(world.trafficLights.some(q=>Math.hypot(x-q.x,z-q.z)<14)) continue;
      return pt;
    }
  }
  // Reuse rigs. Never move either endpoint in the active view, or recycle
  // a car the player has taken, a passenger, or a scripted actor.
  let refresh=0,missing=0;
  function populateNearby(player,hidden,dt) {
    if((refresh-=dt)>0) return;
    refresh=.65;
    if(missing && spawnResident(player,'civilian',hidden)) missing--;
    const far=(o,d,r)=>Math.hypot(o.x-player.x,o.z-player.z)>d && hidden(o.x,o.z,r);
    if(npcs.filter(n=>n.resident && !n.ride && Math.hypot(n.x-player.x,n.z-player.z)<105).length<23) {
      const n=npcs.find(n=>n.resident && !n.isCop && !n.dead && !n.pickup && !n.ride && !n.panicTimer && !n.ragdollTimer && far(n,145,2));
      const point=n && residentPoint(player,hidden);
      if(point) {
        releaseActivity(n);
        n.x=n.homeX=point.x;n.z=n.homeZ=point.z;n.node=point;
        n.y=world.getGroundHeight(n.x,n.z,100);
        n.rig.root.position.set(n.x,n.y,n.z);
      }
    }
    if(vehicles.filter(v=>v.isAi && Math.hypot(v.x-player.x,v.z-player.z)<152).length<13) {
      const v=vehicles.find(v=>v.isAi && !v.dead && !v.burning && !v.owned && !v.spec.isPolice &&
        !v.pull && !v.rider && far(v,208,4));
      const point=v && trafficPoint(player,hidden);
      if(point) {
        Object.assign(v,point,{vx:0,vz:0,speed:5,outer:false,shift:0,blockedTime:0,decision:3});
        v.y=world.getGroundHeight(v.x,v.z,100);
        v.visual.root.position.set(v.x,v.y,v.z);
      }
    }
  }

  function populateInitialCity() {
    // 1. Personal Starter Fleet right outside Theft Villa Safehouse (-102, 46)!
    spawnVehicle('sedan',-477,69,Math.PI/2,false);
    spawnVehicle('buggy',-368,38,0.45,false);
    spawnVehicle('sport', -92, 66, Math.PI * 0.5, false);
    spawnVehicle('moto',  -106, 65, 0.25, false);
    spawnVehicle('suv',   -114, 67, Math.PI * 0.5, false);

    // 2. Showcase vehicles at Sunset Auto Dealership, Beach & Mountain Trailhead
    spawnVehicle('muscle', 46, 126, 0.35, false);
    spawnVehicle('buggy',  60, 126, -0.30, false);
    spawnVehicle('buggy',  -34, 171, 0.1, false);
    spawnVehicle('moto',   -118, 8, -0.45, false);
    spawnVehicle('swat',   LANDMARKS.fortMesa.x + 12, LANDMARKS.fortMesa.z + 14, Math.PI, false);

    // 3. Moored Pacific Ocean Speedboats at Santa Cruz Marina Cove!
    spawnVehicle('boat', 234, 178, 1.05, false);
    spawnVehicle('boat', 250, 178, 0.20, false);

    // 3B. Flyable Maverick Helicopters stationed on island helipads!
    const heliPalette = [0x0f3b5f, 0xb91c1c, 0x1e293b, 0x0f766e, 0x3f4e32];
    let hIdx = 0;
    for (const pad of world.helipads || []) {
      if (!pad.hasHeli) continue;
      const hv = spawnVehicle('heli', pad.x, pad.z, pad.yaw || 0, false);
      hv.y = pad.y;
      hv.visual.root.position.set(hv.x, hv.y, hv.z);
      hv.visual.paintMat.color.setHex(heliPalette[hIdx++ % heliPalette.length]);
    }

    const types=['sedan','taxi','suv','muscle','van','sport'];
    for (let i=0;i<28;i++) {
      const point=trafficPoint();
      if(!point) break;
      const {x,z,yaw,route}=point;
      const type=i<3?'police':types[randInt(0,types.length-1)];
      const v=spawnVehicle(type,x,z,yaw,true,route);
      if(['suv','sedan','muscle','van'].includes(type)) {
        v.visual.paintMat.color.setHex([0x45868a,0x2b436a,0x9c354c,0xded6cc,0xc4712d,0x383840][randInt(0,5)]);
      }
    }

    // 5. Interior Staff & Bank Guard (ALL peaceful until provoked / bank robbed!)
    spawnNPC(LANDMARKS.bank.x + 4.2, LANDMARKS.bank.z - 2.0, 'guard', { stationary: true, bankGuard: true, yaw: 0 });
    spawnNPC(LANDMARKS.gunShop.x, LANDMARKS.gunShop.z - 5.2, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.carDealer.x, LANDMARKS.carDealer.z - 5.2, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.mart.x + 2.5, LANDMARKS.mart.z - 4.5, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.diner.x+1.45, LANDMARKS.diner.z - 4.8, 'civilian', { stationary: true, yaw: 0 });

    // 6. STRICTLY ZONE-BOUND ARMED GUARDS (Peaceful outside fence — ONLY attack on trespass/provocation!)
    const fm = LANDMARKS.fortMesa;
    for(const [id,cx,cz,count,role] of [
      ['fort_mesa',fm.x,fm.z,5,'military'],
      ['cartel_dock',LANDMARKS.cartelDock.x,LANDMARKS.cartelDock.z,5,'gang'],
    ]) {
      for(let i=0;i<count;i++) {
        for(let k=0;k<40;k++) {
          const a=(i+Math.random())*2*Math.PI/count, r=rand(13,29);
          const x=cx+Math.sin(a)*r, z=cz+Math.cos(a)*r;
          if(!isClearForNPC(x,z)) continue;
          spawnNPC(x,z,role,{zoneId:id,patrolR:rand(6,12),yaw:a+rand(-1,1)});
          break;
        }
      }
    }
    for(let i=0;i<54;i++) spawnResident(null,i<2?'cop':'civilian');

    // 8. Cash Pickups scattered around Downtown, Pier, Suburbs & Mount Theft Summit!
    const cashSpots = [
      [-474,115,90],[-372,210,130],[-416,-199,200],
      [-60, 136, 50], [22, 136, 50], [88, 136, 75], [16, 244, 100],
      [-10, 88, 50], [72, 26, 75], [216, 166, 100],
      [LANDMARKS.summit.x + 2, LANDMARKS.summit.z - 2, 250],
      [LANDMARKS.signHill.x, LANDMARKS.signHill.z + 10, 150],
      [LANDMARKS.fortMesa.x, LANDMARKS.fortMesa.z + 4, 300],
      [LANDMARKS.cartelDock.x + 4, LANDMARKS.cartelDock.z, 250],
    ];
    for (const [cx, cz, val] of cashSpots) spawnPickup(cx, 2, cz, val);
  }

  function recycleNPC(player) {
    missing++;
  }

  function ragdollNPC(n, ivx, ivy, ivz, dmg, zone=null) {
    if(zone && !n.ragdollTimer){
      const sin=Math.sin(n.yaw),cos=Math.cos(n.yaw);
      n.shot={age:0,zone,side:ivx*cos-ivz*sin,forward:ivx*sin+ivz*cos};
    }else{
    n.shot=null;
    n.ragdollTimer = Math.max(n.ragdollTimer, 2.8);
    n.vx += ivx; n.vy += Math.max(ivy, 4.2); n.vz += ivz;
    n.wx = rand(-10, 10); n.wy = rand(-8, 8); n.wz = rand(-10, 10);
    }
    n.hp -= dmg;
    if (n.hp <= 0 && !n.dead) {
      n.dead = true;
      n.despawnTimer = 7.0;
      const drop = n.isSwat ? 120 : n.isMilitary ? 100 : n.isGang ? 85 : n.isCop ? 60 : 35;
      spawnPickup(n.x, n.y + 0.6, n.z, drop);
    }
  }

  function updateVehicleVisuals(v, time, isBraking, dt = 0.016) {
    const front=v.front||0, back=v.back||0;
    v.visual.body.scale.set(1-.12*(v.side||0),v.dead?.63:1,1-.14*(front+back));
    v.visual.body.position.z=(back-front)*v.spec.l*.065;
    if (v.spec.isHeli) {
      v.visual.root.position.set(v.x, v.y, v.z);
      const rpm = v.rotorRpm || 0;
      if (v.visual.mainRotor) v.visual.mainRotor.rotation.y += dt * (rpm * 26);
      if (v.visual.tailRotor) v.visual.tailRotor.rotation.x += dt * (rpm * 36);
    } else if (v.spec.isBoat) {
      const bob = Math.sin(time * 2.4 + v.x * 0.08 + v.z * 0.08) * 0.11;
      const targetPitch = -Math.min(0.18, Math.max(-0.06, v.speed * 0.005));
      const targetRoll = -v.steer * Math.min(1, Math.abs(v.speed) / 22) * 0.22 + Math.cos(time * 1.9 + v.z * 0.1) * 0.03;
      v.pitch += (targetPitch - v.pitch) * Math.min(1, dt * 6);
      v.roll += (targetRoll - v.roll) * Math.min(1, dt * 6);
      v.visual.root.position.set(v.x, v.y + bob, v.z);
    } else {
      // Align car/bike pitch & roll smoothly to California hillside normal!
      const nrm = getTerrainNormal(v.x, v.z);
      const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
      const rightX = Math.cos(v.yaw), rightZ = -Math.sin(v.yaw);
      const slopePitch = v.airborne ? -Math.atan2(v.vy,Math.max(12,Math.abs(v.speed))) : Math.asin(Math.max(-0.55, Math.min(0.55, (nrm.x * fwdX + nrm.z * fwdZ))));
      const slopeRoll = Math.asin(Math.max(-0.45, Math.min(0.45, -(nrm.x * rightX + nrm.z * rightZ))));
      const motoLean = v.spec.isMoto ? -v.steer * Math.min(1, Math.abs(v.speed) / 22) * 0.44 : 0;
      v.pitch += (slopePitch - v.pitch) * Math.min(1, dt * 8);
      v.roll += ((slopeRoll + motoLean) - v.roll) * Math.min(1, dt * 9);
      v.visual.root.position.set(v.x, v.y, v.z);
    }

    v.visual.root.rotation.order = 'YXZ';
    v.visual.root.rotation.set(v.pitch, v.yaw, v.roll);

    for (const w of v.visual.wheels) {
      if (w.isProp) {
        w.spinGroup.rotation.z += (2 + Math.abs(v.speed) * 1.4) * dt;
      } else {
        if (w.isFront) w.steerPivot.rotation.y = v.steer * (v.spec.isMoto ? 0.55 : 0.48);
        w.spinGroup.rotation.x = v.wheelRot;
      }
    }
    const waiting=v.pull?.phase==='parked';
    const blink=waiting && (v.transfer || v.pull.reserved || v.pull.short);
    v.visual.brakeMat.emissiveIntensity = blink ? (Math.sin(time*8)>0 ? 3.2 : .15) :
      waiting ? .22 : isBraking ? 2.6 : .65;
    if (v.spec.isPolice && v.visual.redMat) {
      if (v.sirenOn) {
        const p = Math.floor(time * 9) % 2 === 0;
        v.visual.redMat.emissiveIntensity = p ? 3.2 : 0.15;
        v.visual.blueMat.emissiveIntensity = p ? 0.15 : 3.2;
      } else {
        v.visual.redMat.emissiveIntensity = 0.25;
        v.visual.blueMat.emissiveIntensity = 0.25;
      }
    }
  }

  return {
    vehicles, npcs, pickups, roadblocks,
    getChopper: () => policeChopper,
    spawnVehicle, spawnPurchasedVehicle, spawnPoliceReinforcement,
    spawnNPC, spawnPickup, spawnRoadblock, spawnChopper,
    clearChopper, clearRoadblocks, populateInitialCity,populateNearby, recycleNPC,
    ragdollNPC, updateVehicleVisuals, poseCharacterRig,
  };
}
