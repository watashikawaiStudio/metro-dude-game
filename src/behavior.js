import {dailyLife} from './life.js';
import { getTerrainHeight, isOnRoad } from './terrain.js';
import { poseCharacterRig } from './models.js';

const random = (min, max) => min + (max - min) * Math.random();
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};

export function hasSight(n, p, world, vehicles, cone = -1, range = 75) {
  const dx = p.x - n.x,
    dz = p.z - n.z,
    flat = Math.hypot(dx, dz);
  if (flat > range || dx * Math.sin(n.yaw) + dz * Math.cos(n.yaw) < flat * cone) return false;
  const eye = n.y + (n.spec ? n.spec.eyeY : 1.55);
  const dy = p.y + (p.vehicle ? p.vehicle.spec.eyeY : p.crouched ? 0.95 : 1.38) - eye;
  const length = Math.hypot(flat, dy);
  if (length < 0.1) return true;
  if (world.raycastWorld(n.x, eye, n.z, dx / length, dy / length, dz / length, length) < length - 0.08)
    return false;
  for (let i = 1.5; i < flat; i += 1.5) {
    const t = i / flat;
    if (getTerrainHeight(n.x + dx * t, n.z + dz * t) > eye + dy * t) return false;
  }
  for (const car of vehicles) {
    if (car === p.vehicle || car === n || car.dead) continue;
    const x = car.x - n.x,
      z = car.z - n.z;
    const t = clamp01((x * dx + z * dz) / (flat * flat || 1));
    if (eye + dy * t > car.y + car.spec.h || eye + dy * t < car.y) continue;
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw);
    if (
      Math.abs((x - dx * t) * c - (z - dz * t) * s) < car.spec.w / 2 &&
      Math.abs((x - dx * t) * s + (z - dz * t) * c) < car.spec.l / 2
    )
      return false;
  }
  return true;
}

export function noticeIntruder(n, p, world, vehicles, dt, inZone) {
  const visible =
    (inZone || n.provoked || n.hostile) &&
    hasSight(n, p, world, vehicles, n.hostile ? -0.1 : 0.52, p.crouched ? 21 : 35);
  const old = n.hostile;
  if (visible) {
    n.suspicion = Math.min(1, n.suspicion + dt * (p.crouched ? 1.15 : 2.15));
    n.lastSeen = { x: p.x, z: p.z };
    n.memory = 4.2;
    if (n.suspicion >= 1) n.hostile = true;
  } else {
    n.suspicion = Math.max(0, n.suspicion - dt * 1.8);
    n.memory = Math.max(0, n.memory - dt);
    if (!n.memory) {
      n.hostile = false;
      n.lastSeen = null;
      n.provoked = false;
    }
  }
  n.seesPlayer = visible;
  return !old && n.hostile;
}

export function chooseActivity(n, world) {
  n.wanderTimer = random(1.7, 6.8);
  n.activity = Math.random() < 0.26 ? 'idle' : Math.random() < 0.22 ? 'jog' : 'walk';
  if (n.zoneId && n.activity === 'jog') n.activity = 'walk';
  if (n.activity === 'idle') {
    n.lookYaw = n.yaw + random(-1.4, 1.4);
    return;
  }
  for (let k = 0; k < 12; k++) {
    const a = random(0, Math.PI * 2),
      radius = random(3, n.patrolR);
    let x = n.homeX + Math.sin(a) * radius,
      z = n.homeZ + Math.cos(a) * radius;
    if (n.sidewalk && k < 8) {
      const { dx, dz } = n.sidewalk;
      const step = random(-n.patrolR, n.patrolR);
      x = n.homeX + dx * step + random(-1, 1);
      z = n.homeZ + dz * step + random(-1, 1);
    }
    const h = getTerrainHeight(x, z);
    if (h < 0.7 || isOnRoad(x, z, 0.3) || world.isPointBlocked(x, z, 0.7, h + 0.4)) continue;
    const dist = Math.hypot(x - n.x, z - n.z);
    if (dist < 2 || world.raycastWorld(n.x, n.y + 1, n.z, (x - n.x) / dist, 0, (z - n.z) / dist, dist) < dist)
      continue;
    n.goal = { x, z };
    return;
  }
  n.activity = 'idle';
  n.lookYaw = n.yaw + random(-1, 1);
  n.wanderTimer = 1;
}

export function stroll(n, world, vehicles, dt, time) {
  if(n.resident && world.walks) return dailyLife(n,world,vehicles,dt,time);
  n.wanderTimer -= dt;
  if (n.wanderTimer <= 0 || (!n.goal && n.activity !== 'idle')) chooseActivity(n, world);
  const idle = n.activity === 'idle';
  const yaw = idle ? n.lookYaw : Math.atan2(n.goal.x - n.x, n.goal.z - n.z);
  const diff = Math.atan2(Math.sin(yaw - n.yaw), Math.cos(yaw - n.yaw));
  n.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.2);
  if (!idle && Math.abs(diff) < 0.85) {
    const speed = n.pace * (n.activity === 'jog' ? 2 : 1);
    const x = n.x + Math.sin(n.yaw) * speed * dt,
      z = n.z + Math.cos(n.yaw) * speed * dt;
    if (
      Math.hypot(n.goal.x - x, n.goal.z - z) < 0.65 ||
      getTerrainHeight(x, z) < 0.55 ||
      world.isPointBlocked(x, z, 0.48, n.y + 0.3) ||
      vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < v.spec.l / 2 + 0.55)
    ) {
      n.wanderTimer = 0;
    } else {
      n.x = x;
      n.z = z;
      n.walkPhase += dt * speed * 3.4;
      poseCharacterRig(n.rig, n.activity === 'jog' ? 'run' : 'walk', n.walkPhase, time);
      return;
    }
  }
  poseCharacterRig(n.rig, 'idle', 0, time + n.seed);
  n.rig.head.rotation.y = 0.34 * Math.sin(time * 1.5 + n.seed);
}

// Officers exist as passengers until the cruiser has braked to a stop.
export function deployCrew(v, entities, world) {
  if (v.deployed || !v.passengers || v.dead || !v.isAi || Math.abs(v.speed) > 0.4) return false;
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw);
  const exits = [];
  for (const side of [1, -1]) {
    const offset = side * (v.spec.w / 2 + 1.04);
    const x = v.x + c * offset,
      z = v.z - s * offset;
    if (
      world.isPointBlocked(x, z, 0.6, v.y + 0.3) ||
      getTerrainHeight(x, z) < 0.5 ||
      entities.vehicles.some((o) => o !== v && Math.hypot(o.x - x, o.z - z) < o.spec.l * 0.5 + 0.3)
    )
      continue;
    exits.push({ side, x, z });
    if (exits.length === v.passengers) break;
  }
  if (!exits.length) return false;
  v.deployed = true;
  v.speed = v.vx = v.vz = 0;
  for (const { side, x, z } of exits) {
    const n = entities.spawnNPC(x, z, v.spec.isSwat ? 'swat' : 'cop', { yaw: v.yaw });
    n.exit = { vehicle: v, side, x, z, elapsed: 0 };
    n.rig.root.visible = false;
    n.attackCd = 0.9;
    n.reinforcement = true;
  }
  v.passengers = 0;
  return true;
}

export function stepExit(n, dt, time) {
  const exit = n.exit,
    v = exit.vehicle;
  const t = (exit.elapsed += dt);
  const open = ease(t / 0.45) * (1 - ease((t - 1.16) / 0.46));
  const walking = ease((t - 0.28) / 0.99);
  const door = v.visual.doors.find((d) => d.side === exit.side);
  if (door) door.pivot.rotation.y = -exit.side * open * 1.17;
  const dist = exit.side * (v.spec.w * 0.35 + walking * (v.spec.w * 0.15 + 1.04));
  n.x = v.x + Math.cos(v.yaw) * dist;
  n.z = v.z - Math.sin(v.yaw) * dist;
  n.rig.root.position.set(n.x, n.y, n.z);
  n.rig.root.rotation.y = v.yaw + exit.side * (1 - walking) * 1.35;
  n.rig.root.visible = t > 0.28;
  poseCharacterRig(n.rig, 'walk', walking * 7, time);
  n.rig.pelvis.position.y -= 0.35 * (1 - walking);
  n.rig.torso.rotation.x += 0.45 * (1 - walking);
  n.rig.leftLeg.rotation.x -= 0.75 * (1 - walking);
  n.rig.rightLeg.rotation.x -= 1.1 * (1 - walking);
  n.rig.weaponMount.visible = false;
  if (t >= 1.62 || v.dead || !v.isAi || n.dead || n.ragdollTimer > 0) {
    if (door) door.pivot.rotation.y = 0;
    n.rig.root.visible = n.rig.weaponMount.visible = true;
    n.x = exit.x;
    n.z = exit.z;
    n.exit = null;
  }
}

// Dispatch only receives a position at the time of a report or sighting.
export function recordSighting(state,p) {
  state.lastReport={x:p.x,z:p.z,time:state.time};
}
export function searchPoint(state,unit) {
  const report=state.lastReport;
  if(!report) return unit;
  const elapsed=state.time-report.time;
  if(elapsed<3) return report;
  unit.searchAngle ??= Math.random()*Math.PI*2;
  const a=unit.searchAngle+Math.floor((elapsed-3)/4)*1.8;
  const radius=Math.min(22,4+elapsed);
  return {x:report.x+Math.sin(a)*radius,z:report.z+Math.cos(a)*radius};
}
