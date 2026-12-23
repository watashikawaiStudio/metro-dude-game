import {moveBody,enginePower} from './dynamics.js';
import { cityLoops } from './network.js';
import { ROAD_PATHS, isOnRoad } from './terrain.js';

const clamp = (x, low, high) => Math.max(low, Math.min(x, high));
// Continuous, right-hand lanes. Round the corners before sampling the route
// at roughly one metre intervals so a turn never targets the opposite lane.
function makeLane(points) {
  const lane = [];
  const dirs = points.map(([x, z], i) => {
    const [bx, bz] = points[(i + 1) % points.length];
    const d = Math.hypot(bx - x, bz - z);
    return [(bx - x) / d, (bz - z) / d];
  });
  const turns = points.map(([x, z], i) => {
    const [ax, az] = dirs.at(i - 1),
      [bx, bz] = dirs[i];
    const w = 1.68 / (1 + ax * bx + az * bz);
    const cx = x - (az + bz) * w,
      cz = z + (ax + bx) * w;
    const r = ax * bz - az * bx > 0 ? 5.1 : 7.8;
    return [
      [cx - r * ax, cz - r * az],
      [cx, cz],
      [cx + r * bx, cz + r * bz],
    ];
  });
  turns.forEach(([[x, z], [cx, cz], [bx, bz]], i) => {
    const [px, pz] = turns.at(i - 1)[2];
    const count = Math.ceil(Math.hypot(px - x, pz - z));
    for (let k = 0; k < count; k++) lane.push([px + ((x - px) * k) / count, pz + ((z - pz) * k) / count]);
    for (let k = 0; k < 11; k++) {
      const t = k / 11,
        u = 1 - t;
      lane.push([u * u * x + 2 * u * t * cx + t * t * bx, u * u * z + 2 * u * t * cz + t * t * bz]);
    }
  });
  return lane;
}
export function buildLanes(paths, junctions = []) {
  const lanes = cityLoops(paths, junctions).flatMap((points) => [
    makeLane(points),
    makeLane([...points].reverse()),
  ]);
  // Index coincident same-direction approaches. A driver can change
  // destination before turning without snapping to another position.
  const buckets = new Map();
  for (const lane of lanes) {
    lane.links = new Map();
    lane.forEach(([x, z], i) => {
      const key = Math.round(x) + ',' + Math.round(z);
      const group = buckets.get(key) || [];
      group.push({ lane, i });
      buckets.set(key, group);
    });
  }
  for (const group of buckets.values())
    for (const a of group)
      for (const b of group) {
        if (a.lane === b.lane) continue;
        const sep = (k) => {
          const [x, z] = a.lane[(a.i + k) % a.lane.length],
            [u, v] = b.lane[(b.i + k) % b.lane.length];
          return Math.hypot(x - u, z - v);
        };
        if (sep(0) > 0.65 || sep(6) > 1 || sep(24) < 5) continue;
        const options = a.lane.links.get(a.i) || [];
        options.push(b);
        a.lane.links.set(a.i, options);
      }
  return lanes;
}
const junctions = [];
export const lanes = buildLanes(ROAD_PATHS, junctions);

// Use the same right-of-way reservation at uncontrolled branches, without
// adding visible traffic lights or sharing owners across game instances.
function controls(world) {
  if (!world.controls) {
    const turns = junctions.filter(
      (j) => !world.trafficLights.some((l) => Math.hypot(l.x - j.x, l.z - j.z) < 32),
    );
    world.controls = [...world.trafficLights, ...turns.map((j) => ({ ...j, nsGreen: true, ewGreen: true }))];
  }
  return world.controls;
}

export function lanePosition(lane, index) {
  const [x, z] = lane[index],
    [tx, tz] = lane[(index + 2) % lane.length];
  return { x, z, yaw: Math.atan2(tx - x, tz - z), route: { lane, index } };
}

function followLane(v, dt) {
  const route = v.route,
    lane = route.lane;
  let best = Infinity,
    nearest = route.index;
  for (let i = 0; i < 15; i++) {
    const idx = (route.index + i) % lane.length;
    const [x, z] = lane[idx];
    const d = (v.x - x) ** 2 + (v.z - z) ** 2;
    if (d < best) {
      best = d;
      nearest = idx;
    }
  }
  route.index = nearest;
  v.turnCooldown = Math.max(0, (v.turnCooldown || 0) - dt);
  const links = lane.links?.get(nearest);
  if (links && !v.turnCooldown && !v.pull && !v.shift) {
    v.turnCooldown = 3;
    if (Math.random() < 0.6) {
      const link = links[Math.floor(Math.random() * links.length)];
      route.lane = link.lane;
      route.index = link.i;
      v.reroutes = (v.reroutes || 0) + 1;
      return followLane(v, 0);
    }
  }
  const [x, z] = lane[(nearest + 4) % lane.length];
  const [fx, fz] = lane[(nearest + 12) % lane.length];
  const turn = Math.abs(Math.sin(v.yaw - Math.atan2(fx - v.x, fz - v.z)));
  return { x, z, speed: v.aiTargetSpeed * (1 - 0.65 * turn) };
}

// Reserve the shared space during a turn. Oncoming left turns would
// otherwise both enter on green, meet nose-to-nose and wait forever.
export function signalSpeed(v, lights) {
  const fx = Math.sin(v.yaw),
    fz = Math.cos(v.yaw);
  for (const q of lights) {
    const owner = q.crossing;
    if (
      owner &&
      (owner.dead ||
        !owner.isAi ||
        owner.deployed || owner.pull?.phase==="parked" ||
        (owner.speed<.2 && Math.hypot(owner.x-q.x,owner.z-q.z)>10 && (owner.x-q.x)*Math.sin(owner.yaw)+(owner.z-q.z)*Math.cos(owner.yaw)>0) ||
        owner.blockedTime > 4 ||
        Math.hypot(owner.x - q.x, owner.z - q.z) > 16)
    )
      q.crossing = null;
    const dx = q.x - v.x,
      dz = q.z - v.z;
    const ahead = dx * fx + dz * fz;
    if (q.crossing === v || ahead < 9 || ahead > 34 || Math.abs(dx * fz - dz * fx) > 5.6) continue;
    const green = Math.abs(fz) > Math.abs(fx) ? q.nsGreen : q.ewGreen;
    // Keep arrival order for each approach axis across red phases.
    const queue=Math.abs(fz)>Math.abs(fx)?'northWait':'eastWait';
    const first=q[queue];
    if(first&&(first.dead||!first.isAi||first.deployed||first.pull||Math.hypot(first.x-q.x,first.z-q.z)>18||first===q.crossing))q[queue]=null;
    if(v.isAi&&ahead<15.5&&!q[queue]&&!v.pull)q[queue]=v;
    if (green && !q.crossing && !q.walkers?.size && (!q[queue]||q[queue]===v)) {
      if (ahead < 15.5 && v.isAi){ q.crossing = v; q[queue]=null; }
      continue;
    }
    return Math.sqrt(2 * 9 * Math.max(0, ahead - 10.8 - v.spec.l / 2));
  }
  return Infinity;
}

export function driveAI(v, player, list, world, chase, dt) {
  const distance = Math.hypot(player.x - v.x, player.z - v.z);
  const aim = chase
    ? { x: player.x, z: player.z, speed: Math.min(v.spec.maxSpd * 0.74, Math.max(0, distance - 11) * 1.45) }
    : followLane(v, dt);
  const fx = Math.sin(v.yaw),
    fz = Math.cos(v.yaw);
  const limit = chase ? Infinity : signalSpeed(v, controls(world));
  const pace=clamp((v.aiTargetSpeed-9)/4.5,0,1);
  const headway=1.4-.6*pace;
  let target = Math.min(aim.speed*enginePower(v), limit);
  let blocker = null;
  for (const obj of list) {
    if (obj === v || Math.abs(obj.y - v.y) > 3) continue;
    const dx = obj.x - v.x,
      dz = obj.z - v.z;
    const ahead = dx * fx + dz * fz,
      across = dx * fz - dz * fx;
    if (ahead < 0.1 || ahead > Math.max(19,v.speed*headway+7) || Math.abs(across) > (obj.spec.w + v.spec.w) / 2 + 0.35) continue;
    if (
      obj.pull?.phase === 'parked' &&
      !v.outer &&
      !v.pull &&
      !chase &&
      Math.abs(across) > (obj.spec.w + v.spec.w) * 0.5 - 0.3
    )
      continue;
    const gap = ahead - (v.spec.l + obj.spec.l) / 2 - 1.2;
    const leader=Math.max(0,obj.vx*fx+obj.vz*fz);
    const speed=Math.max(0,Math.min(gap/headway,Math.sqrt(Math.max(0,leader*leader+16*gap))));
    if (speed < target) {
      target = speed;
      blocker = obj;
    }
  }
  if (!chase && !player.vehicle) {
    const dx = player.x - v.x,
      dz = player.z - v.z,
      ahead = dx * fx + dz * fz;
    if (ahead > 0 && ahead < 12 && Math.abs(dx * fz - dz * fx) < 2)
      target = Math.min(target, Math.max(0, ahead - 4.5) * 1.8);
  }
  // Wide avenues have two same-direction lanes. Merge back before turns.
  if (!chase && !v.spec.isPolice) {
    const r = v.route,
      lane = r.lane;
    const at = (k) => lane[(r.index + k) % lane.length];
    const [x, z] = at(0),
      [bx, bz] = at(4);
    const yaw = Math.atan2(bx - x, bz - z),
      sx = -Math.cos(yaw),
      sz = Math.sin(yaw);
    const safe = (offset, k) => {
      const [px, pz] = at(k);
      const tx = px + offset * sx,
        tz = pz + offset * sz;
      return (
        Math.abs((px - x) * sx + (pz - z) * sz) < 0.4 &&
        isOnRoad(tx, tz, -v.spec.w / 2)?.width >= 11.5 &&
        !world.isPointBlocked(tx, tz, v.spec.w * 0.58, v.y) &&
        !controls(world).some((l) => Math.hypot(l.x - tx, l.z - tz) < 14)
      );
    };
    const free = (offset) =>
      !list.some(
        (o) =>
          o !== v &&
          !o.dead &&
          Math.abs((o.x - x) * sx + (o.z - z) * sz - offset) < 2.45 &&
          Math.abs((o.x - x) * sz - (o.z - z) * sx) < (o.speed > v.speed ? 14 : 8),
      );
    v.decision = (v.decision ?? Math.random() * 7) - dt;
    if (v.pull) {
      const stop = v.pull;
      if (stop.phase === 'approach') {
        const remaining = (stop.x - v.x) * sz - (stop.z - v.z) * sx;
        target = Math.min(target, Math.max(0, remaining * 1.3), Math.sqrt(Math.max(0, remaining * 8)));
        if (remaining < 0.28 && v.speed < 0.45) {
          stop.phase = 'parked';
          v.stops = (v.stops || 0) + 1;
        } else if ((stop.timeout -= dt) < 0) v.pull = null;
      } else {
        stop.wait -= dt;
        target = 0;
        // A stationary car yielding behind the bay must not hold
        // the departing car forever. Keep the actual merge envelope clear.
        const yieldGap = !list.some((o) => {
          if (o === v || o.dead) return false;
          const along = (o.x - v.x) * sz - (o.z - v.z) * sx;
          const lateral = (o.x - x) * sx + (o.z - z) * sz;
          if (o.speed < 0.25 && o.blockedTime > 1.5 && along <= 0.5 && (o.yieldingTo === v || stop.wait < -6))
            return false;
          return (
            lateral > -2.45 &&
            lateral < 5 &&
            along < (o.spec.l + v.spec.l) * 0.5 + 0.45 &&
            along > -(o.spec.l + v.spec.l) * 0.5 - 0.6 - o.speed * 1.3
          );
        });
        if (stop.wait <= 0 && !stop.reserved && !v.transfer && (free(0) || yieldGap)) {
          if (!free(0) && safe(2.65, 12)) v.outer = true;
          v.pull = null;
          v.decision = 6;
        }
      }
    } else if (v.outer && (!safe(2.65, 22) || v.decision <= 0 || blocker)) {
      if (free(0)) {
        v.outer = false;
        v.decision = 4;
      } else target = Math.min(target, 3);
    } else if (!v.outer && v.decision <= 0 && limit > 9 && v.speed > 4 && !blocker) {
      v.decision = 1.5 + Math.random() * 3;
      if ([0, 6, 12, 18, 24, 32].every((k) => safe(2.65, k)) && free(2.65)) {
        if ((v.rider || Math.random() < 0.52) && world.walks?.near(at(17)[0], at(17)[1], 10)) {
          const [px, pz] = at(17);
          const wait = v.rider ? 8 : 4 + Math.random() * 10;
          v.pull = { x: px, z: pz, phase: 'approach', timeout: 9, wait, short: wait <= 8 };
        } else {
          v.outer = true;
          v.decision = 2 + Math.random() * 3;
          v.changes = (v.changes || 0) + 1;
        }
      }
    }
    const desired = v.pull ? 2.76 : v.outer ? 2.65 : 0;
    v.shift = (v.shift || 0) + clamp(desired - (v.shift || 0), -dt * 2.25, dt * 2.25);
    aim.x += sx * v.shift;
    aim.z += sz * v.shift;
    if (v.pull?.phase === 'parked') aim.speed = target = 0;
    if (
      !v.pull &&
      !v.outer &&
      blocker &&
      v.blockedTime > 2 &&
      Math.abs(Math.sin(blocker.yaw - v.yaw)) < 0.5 &&
      Math.abs(blocker.speed) < 0.1 &&
      free(2.65) &&
      [0, 6, 12, 18].every((k) => safe(2.65, k))
    ) {
      v.outer = true;
      v.decision = 3;
      v.changes = (v.changes || 0) + 1;
    }
  }
  if (!chase && world.people) {
    for (const n of world.people) {
      if (n.dead || n.ride || Math.abs(v.y - n.y) > 2) continue;
      if (n.crossing) {
        const { x, z, dx, dz } = n.crossing;
        const along = (x - v.x) * fx + (z - v.z) * fz;
        if (
          along > 0 &&
          along < 20 &&
          Math.abs((x - v.x) * fz - (z - v.z) * fx) < 9 &&
          Math.abs(fx * dx + fz * dz) < 0.55
        )
          target = Math.min(target, Math.max(0, along - v.spec.l * 0.5 - 1.4) * 2);
      }
      const dx = n.x - v.x,
        dz = n.z - v.z,
        along = dx * fx + dz * fz;
      if (along > 0 && along < 16 && Math.abs(dx * fz - dz * fx) < v.spec.w * 0.5 + 0.62)
        target = Math.min(target, Math.max(0, along - v.spec.l * 0.5 - 1.1) * 1.6);
    }
  }
  // Break reciprocal braking at tight turns, one driver at a time.
  // Steer along the curve instead of driving into the oncoming car.
  v.yieldingTo = blocker;
  if (
    !chase &&
    blocker?.yieldingTo === v &&
    v.blockedTime > 2 &&
    list.indexOf(v) < list.indexOf(blocker) &&
    limit > 1 &&
    !v.pull
  ) {
    const sideX = -fz,
      sideZ = fx;
    const tx = v.x + sideX * 1.35 + fx * 2,
      tz = v.z + sideZ * 1.35 + fz * 2;
    if (
      isOnRoad(tx, tz, -1.1) &&
      !world.isPointBlocked(tx, tz, 1.2, v.y) &&
      !list.some((o) => o !== v && !o.dead && Math.hypot(o.x - tx, o.z - tz) < 2.65)
    ) {
      aim.x = tx;
      aim.z = tz;
      target = 1.65;
    }
  }
  const angle = Math.atan2(aim.x - v.x, aim.z - v.z) - v.yaw;
  const diff = Math.atan2(Math.sin(angle), Math.cos(angle));
  v.steer = clamp(diff * 1.6, -1, 1);
  if (chase && Math.abs(diff) > 0.7) target = Math.min(target, 5);
  if (target > 0 || v.speed > 0.2) v.yaw += clamp(diff, -2.5 * dt, 2.5 * dt);
  v.braking = target < v.speed - 0.2 || target === 0;
  v.speed += clamp(target - v.speed, -(chase ? 31 : 14) * dt, (chase ? 16 : 3.4+pace*2.8) * dt);
  v.vx = Math.sin(v.yaw) * v.speed;
  v.vz = Math.cos(v.yaw) * v.speed;
  const hit=moveBody(v,world,dt);
  v.blockedTime=hit || (blocker && v.speed<.5) ? (v.blockedTime||0)+dt : 0;
  v.wheelRot += (v.speed * dt) / 0.4;
  return distance;
}

// All speeds are in m/s. Ramp torque from rest and bleed speed gradually
// when leaving asphalt or releasing boost, even across short surface seams.
export function stepDrive(v, throttle, brake, boost, surface, dt) {
  const speed = Math.abs(v.speed),
    spec = v.spec;
  const reverse = throttle < 0;
  const limit = reverse ? Math.min(9, spec.maxSpd * 0.26) : spec.maxSpd * 0.76 * surface * (boost ? 1.16 : 1);
  const opposed = v.speed * throttle < 0;
  const demand = brake || opposed ? 0 : throttle;
  v.pedal = (v.pedal || 0) + (demand - (v.pedal || 0)) * (1 - Math.exp(-dt * 5));
  if (brake || opposed || !throttle || speed > limit) {
    const drag = brake ? 15 : opposed ? 10 : throttle ? 4 : 1.6 + speed * 0.095;
    v.speed = Math.sign(v.speed) * Math.max(throttle && !opposed && !brake ? limit : 0, speed - drag * dt);
    if (brake || opposed) v.pedal = 0;
    return;
  }
  const force = (v.maxHp?enginePower(v):1)*Math.min(8.2, spec.accel * 0.17) * (reverse ? 0.61 : boost ? 1.16 : 1);
  const torque = force * Math.max(0, v.pedal * throttle) * (1 - 0.88 * (speed / limit) ** 1.4);
  v.speed = throttle * Math.min(limit, speed + torque * dt);
}
