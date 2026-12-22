import * as THREE from 'three';
import {
  createVehicleMesh, createCharacterRig, createChopperMesh, createWeaponMesh,
  VEHICLE_SPECS, poseCharacterRig,
} from './models.js';
import {
  LANDMARKS, ROAD_PATHS, OCEAN_Y, DOWNTOWN_Y,
  getTerrainHeight, getTerrainNormal,
} from './terrain.js';

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));

const SHIRT_PALETTE = [0xd94646, 0x2563eb, 0x16a34a, 0x9333ea, 0xea580c, 0xf8fafc, 0x0ea5e9, 0xec4899, 0xf59e0b];
const PANTS_PALETTE = [0x1e293b, 0x334155, 0x3b4a62, 0x4b5563, 0x2c2e38];
const HAIR_PALETTE = [0x2c1d13, 0x4a3222, 0x18181b, 0x855a2c, 0x6b7280, 0xd4a359];

// Exact 3-circle hull descriptor for accurate vehicle-vehicle collision pairs
export function getVehicleCapsules(v) {
  const off = v.spec.l * 0.28;
  const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
  return {
    fx: v.x + sinY * off, fz: v.z + cosY * off,
    mx: v.x,              mz: v.z,
    rx: v.x - sinY * off, rz: v.z - cosY * off,
    r: Math.max(0.55, v.spec.w * 0.48),
  };
}

export function createEntityManager(scene, textures, world) {
  const vehicles = [];
  const npcs = [];
  const pickups = [];
  const roadblocks = [];
  let policeChopper = null;

  const cashGeo = new THREE.BoxGeometry(0.65, 0.24, 0.34);
  const cashMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x059669, emissiveIntensity: 0.7, roughness: 0.3 });

  function spawnVehicle(typeKey, x, z, yaw, isAi = true, route = null) {
    const spec = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
    const visual = createVehicleMesh(typeKey);
    const y = spec.isBoat ? OCEAN_Y : world.getGroundHeight(x, z, 20) + 0.04;
    visual.root.position.set(x, y, z);
    visual.root.rotation.y = yaw;
    scene.add(visual.root);

    const maxHp = spec.isSwat ? 650 : spec.isMoto ? 200 : spec.isBoat ? 420 : 360;
    const v = {
      typeKey, spec, visual,
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      yaw, pitch: 0, roll: 0,
      speed: 0, steer: 0, wheelRot: 0,
      hp: maxHp, maxHp,
      crashCd: 0,
      burning: false, burnTimer: 0,
      isAi,
      route, // { pathIdx, ptIdx, dir }
      aiTargetSpeed: spec.maxSpd * (spec.isPolice ? 0.52 : 0.36),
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
    const gy = world.getGroundHeight(x, z, 20);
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
      seed: Math.random() * 100,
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
    const gy = world.getGroundHeight(x, z, 20);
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
    const gy = getTerrainHeight(x, z);
    if (gy < OCEAN_Y + 0.8) return false;
    if (world.isPointBlocked(x, z, 2.5, gy + 0.5)) return false;
    return vehicles.every((v) => Math.hypot(v.x - x, v.z - z) >= minCarDist);
  }

  function isClearForNPC(x, z) {
    const gy = getTerrainHeight(x, z);
    if (gy < OCEAN_Y + 0.8) return false;
    if (world.isPointBlocked(x, z, 0.8, gy + 0.5)) return false;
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
      return spawnVehicle('boat', 238, 192, 0.4, false);
    }

    const pfX = -Math.sin(player.yaw), pfZ = -Math.cos(player.yaw);
    const candidates = atDealer
      ? [
          [LANDMARKS.carDealer.x, LANDMARKS.carDealer.z + 20, Math.PI * 0.5],
          [LANDMARKS.carDealer.x - 10, LANDMARKS.carDealer.z + 22, Math.PI * 0.5],
          [LANDMARKS.carDealer.x + 10, LANDMARKS.carDealer.z + 22, Math.PI * 0.5],
          [LANDMARKS.carDealer.x, LANDMARKS.carDealer.z + 30, Math.PI * 0.5],
        ]
      : [
          [player.x + pfX * 9.0, player.z + pfZ * 9.0, player.yaw + Math.PI * 0.5],
          [player.x + pfX * 13.5, player.z + pfZ * 13.5, player.yaw + Math.PI],
          [player.x + 9, player.z, 0],
          [player.x - 9, player.z, 0],
          [player.x, player.z + 9, Math.PI * 0.5],
        ];
    for (const [cx, cz, cyaw] of candidates) {
      const gy = getTerrainHeight(cx, cz);
      if (gy >= OCEAN_Y + 0.6 && !world.isPointBlocked(cx, cz, 2.4, gy + 0.5) && vehicles.every((v) => Math.hypot(v.x - cx, v.z - cz) > 4.6)) {
        return spawnVehicle(typeKey, cx, cz, cyaw, false);
      }
    }
    return spawnVehicle(typeKey, LANDMARKS.carDealer.x, 142, Math.PI * 0.5, false);
  }

  // Spawn police reinforcements 65-95m down the nearest roads (NEVER popping in player's face!)
  function spawnPoliceReinforcement(player, isSwat = false) {
    const candidates = [];
    for (let pi = 0; pi < ROAD_PATHS.length - 1; pi++) {
      const path = ROAD_PATHS[pi];
      for (let i = 0; i < path.pts.length - 1; i++) {
        const [ax, az] = path.pts[i], [bx, bz] = path.pts[i + 1];
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const d = Math.hypot(mx - player.x, mz - player.z);
        if (d >= 62 && d <= 105 && isClearForVehicle(mx, mz, 10)) {
          candidates.push({ x: mx, z: mz, yaw: Math.atan2(player.x - mx, player.z - mz), pi, i });
        }
      }
    }
    if (!candidates.length) {
      // Fallback ring around player on dry land 70m away
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const tx = player.x + Math.cos(a) * 72, tz = player.z + Math.sin(a) * 72;
        if (isClearForVehicle(tx, tz, 10)) {
          candidates.push({ x: tx, z: tz, yaw: Math.atan2(player.x - tx, player.z - tz), pi: 0, i: 0 });
          break;
        }
      }
    }
    if (!candidates.length) return null;
    const pick = candidates[randInt(0, candidates.length - 1)];
    const veh = spawnVehicle(isSwat ? 'swat' : 'police', pick.x, pick.z, pick.yaw, true, { pathIdx: pick.pi, ptIdx: pick.i, dir: 1 });
    veh.sirenOn = true;
    const role = isSwat ? 'swat' : 'cop';
    for (let k = 0; k < (isSwat ? 2 : 1); k++) {
      const ox = pick.x + (k === 0 ? 3.2 : -3.2);
      const oz = pick.z + 2.0;
      if (getTerrainHeight(ox, oz) > OCEAN_Y + 0.6) {
        spawnNPC(ox, oz, role, { hostile: true, yaw: pick.yaw });
      }
    }
    return veh;
  }

  function populateInitialCity() {
    // 1. Personal Starter Fleet right outside Theft Villa Safehouse (-102, 46)!
    spawnVehicle('sport', -92, 66, Math.PI * 0.5, false);
    spawnVehicle('moto',  -106, 65, 0.25, false);
    spawnVehicle('suv',   -114, 67, Math.PI * 0.5, false);

    // 2. Showcase vehicles at Sunset Auto Dealership, Beach & Mountain Trailhead
    spawnVehicle('muscle', 46, 126, 0.35, false);
    spawnVehicle('buggy',  60, 126, -0.30, false);
    spawnVehicle('buggy',  -42, 168, 0.1, false);
    spawnVehicle('moto',   -130, 8, -0.45, false);
    spawnVehicle('swat',   LANDMARKS.fortMesa.x + 12, LANDMARKS.fortMesa.z + 14, Math.PI, false);

    // 3. Moored Pacific Ocean Speedboats at Santa Cruz Marina Cove!
    spawnVehicle('boat', 234, 178, 1.05, false);
    spawnVehicle('boat', 250, 178, 0.20, false);

    // 4. 15 Peaceful Road-Following AI Vehicles cruising California avenues & coastal highway
    const trafficKeys = ['sedan', 'taxi', 'suv', 'muscle', 'van', 'sport', 'sedan', 'taxi'];
    let placed = 0;
    for (let pi = 0; pi < ROAD_PATHS.length - 1; pi++) {
      const path = ROAD_PATHS[pi];
      const perRoad = pi >= 7 ? 3 : 2;
      for (let k = 0; k < perRoad && placed < 15; k++) {
        const segIdx = Math.min(path.pts.length - 2, Math.floor(((k + 0.35) / perRoad) * (path.pts.length - 1)));
        const [ax, az] = path.pts[segIdx], [bx, bz] = path.pts[segIdx + 1];
        const t = 0.25 + (k % 2) * 0.42;
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const rx = -dz / len, rz = dx / len;
        const dir = k % 2 === 0 ? 1 : -1;
        const vx = ax + dx * t + rx * dir * 3.1;
        const vz = az + dz * t + rz * dir * 3.1;
        const yaw = Math.atan2(dx * dir, dz * dir);
        if (Math.hypot(vx - LANDMARKS.safehouse.x, vz - (LANDMARKS.safehouse.z + 18)) > 20 && isClearForVehicle(vx, vz, 14)) {
          spawnVehicle(trafficKeys[placed % trafficKeys.length], vx, vz, yaw, true, {
            pathIdx: pi,
            ptIdx: dir > 0 ? segIdx + 1 : segIdx,
            dir,
          });
          placed++;
        }
      }
    }
    // 2 Calm Patrolling TCPD Cruisers far from Safehouse (sirens OFF!)
    if (isClearForVehicle(92, 149, 12)) {
      spawnVehicle('police', 92, 149, Math.PI * 0.5, true, { pathIdx: 0, ptIdx: 2, dir: 1 });
    }
    if (isClearForVehicle(141, 45, 12)) {
      spawnVehicle('police', 141, 45, 0, true, { pathIdx: 6, ptIdx: 1, dir: 1 });
    }

    // 5. Interior Staff & Bank Guard (ALL peaceful until provoked / bank robbed!)
    spawnNPC(LANDMARKS.bank.x + 4.2, LANDMARKS.bank.z - 2.0, 'guard', { stationary: true, bankGuard: true, yaw: 0 });
    spawnNPC(LANDMARKS.gunShop.x, LANDMARKS.gunShop.z - 5.2, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.carDealer.x, LANDMARKS.carDealer.z - 5.2, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.mart.x + 2.5, LANDMARKS.mart.z - 4.5, 'civilian', { stationary: true, yaw: 0 });
    spawnNPC(LANDMARKS.diner.x, LANDMARKS.diner.z - 4.8, 'civilian', { stationary: true, yaw: 0 });

    // 6. STRICTLY ZONE-BOUND ARMED GUARDS (Peaceful outside fence — ONLY attack on trespass/provocation!)
    const fm = LANDMARKS.fortMesa;
    const fmGuards = [
      [fm.x - 10, fm.z + 24, 0],
      [fm.x + 10, fm.z + 24, 0],
      [fm.x - 18, fm.z + 6, 0.4],
      [fm.x + 20, fm.z - 2, -0.5],
      [fm.x,      fm.z - 22, 0],
    ];
    for (const [gx, gz, gyaw] of fmGuards) {
      spawnNPC(gx, gz, 'military', { zoneId: 'fort_mesa', patrolR: 12, yaw: gyaw });
    }

    const cd = LANDMARKS.cartelDock;
    const cdGuards = [
      [cd.x - 24, cd.z - 6, -Math.PI * 0.5],
      [cd.x - 24, cd.z + 10, -Math.PI * 0.5],
      [cd.x + 6,  cd.z - 16, 0.4],
      [cd.x + 10, cd.z + 16, 2.4],
    ];
    for (const [gx, gz, gyaw] of cdGuards) {
      spawnNPC(gx, gz, 'gang', { zoneId: 'cartel_dock', patrolR: 10, yaw: gyaw });
    }

    // 7. 26 Peaceful California Townspeople, Beachgoers & 2 Beat Cops (far from Safehouse)
    const strollSpots = [
      [-80, 136], [-32, 136], [10, 136], [66, 136], [116, 136],
      [-76, 88],  [-14, 88],  [56, 88],  [112, 88],
      [-86, 26],  [-18, 26],  [48, 26],  [104, 26],
      [-35, 168], [16, 192],  [16, 224], [62, 174], [-72, 174],
      [-12, -16], [56, -42],  [116, -44], [202, 146],
      [92, 126],  [124, 72],  [-54, 134], [24, 72],
    ];
    let copsPlaced = 0;
    for (let i = 0; i < strollSpots.length; i++) {
      const [sx, sz] = strollSpots[i];
      if (!isClearForNPC(sx, sz)) continue;
      const distHome = Math.hypot(sx - LANDMARKS.safehouse.x, sz - LANDMARKS.safehouse.z);
      const isBeatCop = copsPlaced < 2 && distHome > 95 && sz > 60 && sz < 150;
      if (isBeatCop) copsPlaced++;
      spawnNPC(sx, sz, isBeatCop ? 'cop' : 'civilian', { patrolR: 16 });
    }

    // 8. Cash Pickups scattered around Downtown, Pier, Suburbs & Mount Theft Summit!
    const cashSpots = [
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
    for (let attempt = 0; attempt < 12; attempt++) {
      const x = rand(-130, 135);
      const z = rand(22, 176);
      if (Math.hypot(x - player.x, z - player.z) > 52 && isClearForNPC(x, z)) {
        spawnNPC(x, z, 'civilian', { patrolR: 18 });
        return;
      }
    }
  }

  function ragdollNPC(n, ivx, ivy, ivz, dmg) {
    n.ragdollTimer = Math.max(n.ragdollTimer, 2.8);
    n.vx += ivx; n.vy += Math.max(ivy, 4.2); n.vz += ivz;
    n.wx = rand(-10, 10); n.wy = rand(-8, 8); n.wz = rand(-10, 10);
    n.hp -= dmg;
    if (n.hp <= 0 && !n.dead) {
      n.dead = true;
      n.despawnTimer = 7.0;
      const drop = n.isSwat ? 120 : n.isMilitary ? 100 : n.isGang ? 85 : n.isCop ? 60 : 35;
      spawnPickup(n.x, n.y + 0.6, n.z, drop);
    }
  }

  function updateVehicleVisuals(v, time, isBraking, dt = 0.016) {
    if (v.spec.isBoat) {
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
      const slopePitch = Math.asin(Math.max(-0.55, Math.min(0.55, (nrm.x * fwdX + nrm.z * fwdZ))));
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
    v.visual.brakeMat.emissiveIntensity = isBraking ? 2.6 : 0.65;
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
    clearChopper, clearRoadblocks, populateInitialCity, recycleNPC,
    ragdollNPC, updateVehicleVisuals, poseCharacterRig,
  };
}
