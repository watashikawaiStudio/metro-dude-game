import { touchesCar } from './contact.js';
import { poseCharacterRig } from './models.js';
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ease = (x) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};

// Build only on walkable verges of developed streets. The optional zone
// and entrance metadata live on the map, not in individual NPC scripts.
export function buildWalks(world, segments, zones = [], onRoad) {
  const nodes = [],
    spots = [],
    blocks = world.interiors,
    stops = world.props.filter((p) => p.kind === 'stop');
  const forbidden = (x, z) => zones.some((r) => Math.abs(x - r.cx) < r.rx + 3 && Math.abs(z - r.cz) < r.rz + 3);
  function valid(x, z) {
    const y = world.getGroundHeight(x, z, 1000);
    return y > 0.65 && !onRoad(x, z, 0.3) && !forbidden(x, z) && !world.isPointBlocked(x, z, 0.48, y + 0.05);
  }
  function clear(a, b) {
    const steps = Math.ceil(distance(a, b) / 0.62);
    let last = world.getGroundHeight(a.x, a.z, 1000);
    for (let j = 1; j <= steps; j++) {
      const x = a.x + ((b.x - a.x) * j) / steps,
        z = a.z + ((b.z - a.z) * j) / steps;
      const h = world.getGroundHeight(x, z, 1000);
      if (Math.abs(h - last) > 0.43 || !valid(x, z)) return false;
      last = h;
    }
    return true;
  }
  function link(a, b) {
    a.edges.push(b);
    b.edges.push(a);
  }
  for (const s of segments) {
    if (s.type !== 'asphalt' || s.walkable === false) continue;
    const dx = (s.bx - s.ax) / s.len,
      dz = (s.bz - s.az) / s.len;
    for (const side of [-1, 1])
      for (let i = 2; i < s.len; i += 4.3) {
        for (const gap of [2.7, 1.4, 4.3]) {
          const offset = side * (s.width / 2 + gap);
          const x = s.ax + dx * i - dz * offset,
            z = s.az + dz * i + dx * offset;
          const urban =
            blocks.some(
              (r) => Math.hypot(Math.max(r.x0 - x, x - r.x1, 0), Math.max(r.z0 - z, z - r.z1, 0)) < 22,
            ) || stops.some((t) => Math.hypot(x - t.x, z - t.z) < 16);
          if (!urban || !valid(x, z) || blocks.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1))
            continue;
          const node = { x, z, edges: [], kind: 'walk' };
          for (const other of nodes) {
            if (
              Math.abs(x - other.x) < 7 &&
              Math.abs(z - other.z) < 7 &&
              distance(other, node) < 7 &&
              clear(other, node)
            )
              link(node, other);
          }
          nodes.push(node);
          break;
        }
      }
  }
  function attach(node, range) {
    if (!valid(node.x, node.z)) return false;
    const options = nodes
      .filter((o) => distance(o, node) < range)
      .sort((a, b) => distance(a, node) - distance(b, node));
    for (const other of options.slice(0, 8))
      if (clear(node, other)) {
        link(node, other);
        if (node.edges.length === 2) break;
      }
    return !!node.edges.length;
  }
  for (const r of blocks) {
    if (!r.door || r.publicAccess === false) continue;
    const x = (r.x0 + r.x1) / 2;
    const porch = { x, z: r.z1 + 2.3, kind: 'walk', edges: [], ...r.approach };
    const inside = { x, z: r.z1 - 3, kind: 'visit', venue:r.id, edges: [], ...r.destination };
    if (!clear(porch, inside) || !attach(porch, 20)) continue;
    link(porch, inside);
    spots.push(inside);
  }
  for (const stop of stops)
    for (const offset of [-1.25, 1.25]) {
      const seat = { x: stop.x + offset, z: stop.z + 1.55, kind: 'sit', edges: [] };
      if (attach(seat, 10)) spots.push(seat);
    }
  // A crosswalk connects the existing verges. The curb ends must both be
  // reachable, and the path must not run through a light pole or wall.
  const crossings = [];
  for (const light of world.trafficLights || [])
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const px = light.x + dx * 8.9,
        pz = light.z + dz * 8.9;
      if (!onRoad(px, pz)) continue;
      const edge = (side) => ({ x: px + side * dz * 9.5, z: pz - side * dx * 9.5, kind: 'walk', edges: [] });
      const a = edge(-1),
        b = edge(1);
      const detach = (p) => {
        for (const n of p.edges) n.edges = n.edges.filter((q) => q !== p);
      };
      if (!attach(a, 7) || !attach(b, 7)) {
        detach(a);
        detach(b);
        continue;
      }
      let open = true;
      for (let i = -9; i <= 9; i++) {
        const x = px + dz * i,
          z = pz - dx * i,
          y = world.getGroundHeight(x, z, 100);
        if (y < 0.65 || world.isPointBlocked(x, z, 0.46, y + 0.1)) open = false;
      }
      if (!open) {
        detach(a);
        detach(b);
        continue;
      }
      link(a, b);
      a.across = b;
      b.across = a;
      a.light = b.light = light;
      a.signal = b.signal = () => (dx ? light.nsGreen : light.ewGreen);
      crossings.push([a, b]);
    }
  const starts = nodes.filter((n) => n.edges.length >= 2 || n.edges.some((o) => o.edges.length >= 2));
  function near(x, z, max = 12, check = false) {
    let best = null;
    for (const n of starts) {
      if (Math.abs(n.x - x) > max || Math.abs(n.z - z) > max) continue;
      const d = Math.hypot(x - n.x, z - n.z);
      if (d < max && (!check || clear({ x, z }, n))) {
        max = d;
        best = n;
      }
    }
    return best;
  }
  return { starts, spots, near, clear, crossings };
}

export function releaseActivity(n) {
  if (n.booking?.owner === n) n.booking.owner = null;
  if (n.pickup?.pull?.reserved === n) n.pickup.pull.reserved = null;
  n.crossing?.light?.walkers?.delete(n);
  n.booking = n.pickup = n.path = n.node = n.crossing = null;
  n.wait = 0;
  n.activity = 'idle';
}

function plan(n, walks) {
  const start = n.node || walks.near(n.x, n.z, 15, true);
  if (!start) return;
  const queue = [start],
    parent = new Map([[start, null]]),
    goals = [],
    special = [];
  for (const node of queue) {
    for (const q of node.edges) {
      if (parent.has(q) || distance(q, start) > 85 || q.owner) continue;
      parent.set(q, node);
      if (q.kind !== 'walk') {
        if (n.role === 'civilian' && q !== n.previous) special.push(q);
      } else {
        queue.push(q);
        if (distance(q, start) > 9 && q !== n.previous) goals.push(q);
      }
    }
  }
  const u=n.urban;
  let goal;
  if(u){
    const match=special.filter(q=>q.kind===u.destination);
    const exact=match.filter(q=>u.goal==='eat'?['diner','mart'].includes(q.venue):
      u.goal==='shop'?['mart','dealer'].includes(q.venue):
      u.goal==='sleep'?/house|villa|home/.test(q.venue):true);
    const choices=exact.length?exact:match.length?match:goals;
    if(u.target&&choices.length){
      choices.sort((a,b)=>distance(a,u.target)-distance(b,u.target));
      goal=pick(choices.slice(0,3));
    }else goal=pick(choices);
  }
  goal??=special.length && Math.random() < 0.56 ? pick(special) : pick(goals) || pick(queue.slice(1));
  if (!goal) return;
  if (goal.kind !== 'walk') {
    goal.owner = n;
    n.booking = goal;
  }
  n.path = [];
  for (let q = goal; q; q = parent.get(q)) n.path.unshift(q);
  n.previous = goal;
  n.activity = (n.urban?n.urban.run:Math.random()<.16) ? 'jog' : 'walk';
}

// The curb side is local -X for the game's +Z forward convention.
function curb(v) {
  const d = v.spec.w / 2 + 1.25;
  return { x: v.x - Math.cos(v.yaw) * d, z: v.z + Math.sin(v.yaw) * d };
}
function door(v, t) {
  const d = v.visual.doors.find((d) => d.side === -1);
  if (d) d.pivot.rotation.y = 1.1 * Math.sin(Math.PI * t);
}
export function rideStep(n, world, dt, time) {
  const v = n.ride;
  if (!v) return false;
  if (v.dead || !v.isAi || v.burning) {
    n.transfer = { exit: true, t: 1 };
  } else if (!n.transfer && v.pull?.phase === 'parked' && v.pull !== n.boardedAt) {
    const point = curb(v);
    if (world.walks.near(point.x, point.z, 7, true) && !world.isPointBlocked(point.x, point.z, 0.5, v.y)) {
      n.transfer = { exit: true, t: 0 };
      v.transfer = true;
    }
  }
  if (n.transfer) {
    const tr = n.transfer;
    tr.t = Math.min(1, tr.t + dt / 1.32);
    const t = tr.exit ? tr.t : 1 - tr.t;
    const pt = curb(v),
      f = 0.25 + 0.75 * ease((t - 0.17) / 0.63);
    n.x = v.x + (pt.x - v.x) * f;
    n.z = v.z + (pt.z - v.z) * f;
    n.y = v.y;
    n.yaw = v.yaw + (tr.exit ? -1 : 1) * 1.57;
    door(v, t);
    n.rig.root.visible = t > 0.2;
    n.rig.root.position.set(n.x, n.y, n.z);
    n.rig.root.rotation.y = n.yaw;
    poseCharacterRig(n.rig, 'walk', t * 7, time);
    n.rig.pelvis.position.y -= 0.26 * (1 - f);
    if (tr.t === 1) {
      n.transfer = null;
      v.transfer = false;
      if (v.pull) {
        v.pull.reserved = null;
        v.pull.wait = 1;
      }
      if (tr.exit) {
        n.ride = v.rider = n.boardedAt = null;
        releaseActivity(n);
        n.rig.root.visible = true;
        n.activity = 'idle';
        n.checkRide = 45;
        n.wait = n.duration = 0.45;
      }
    }
  } else {
    n.rig.root.visible = false;
    n.x = v.x;
    n.z = v.z;
    n.y = v.y;
  }
  return true;
}

export function dailyLife(n, world, cars, dt, time) {
  const walks = world.walks;
  if (rideStep(n, world, dt, time)) return;
  if(n.urban?.social&&!n.crossing&&!n.booking&&!n.pickup&&!(n.wait>0)&&time>(n.chatAfter||0)){
    const peer=world.people?.find(q=>q!==n&&q.urban&&!q.dead&&!q.ride&&!q.exit&&!(q.wait>0)&&!q.crossing&&!q.pickup&&!q.booking&&!q.shot&&!(q.panicTimer>0)&&!q.callTime&&time>(q.chatAfter||0)&&distance(n,q)<3.5&&walks.clear(n,q));
    if(peer){
      for(const [a,b] of [[n,peer],[peer,n]]){
        a.yaw=Math.atan2(b.x-a.x,b.z-a.z);
        a.duration=a.wait=3.4;a.activity='chat';a.chatAfter=time+30;
      }
    }
  }
  n.checkRide = (n.checkRide || 0) - dt;
  if (!n.crossing && !n.pickup && !n.booking && n.role === 'civilian' && !(n.wait>0) && n.checkRide <= 0) {
    n.checkRide = 0.8 + Math.random();
    const car = cars.find(
      (v) =>
        v.isAi &&
        !v.rider &&
        !v.dead &&
        !v.burning &&
        v.pull?.phase === 'parked' &&
        !v.pull.reserved &&
        distance(v, n) < 13 &&
        walks.clear(n, curb(v)),
    );
    if (car && Math.random() < (n.urban?(n.urban.mode===2?.92:.14):.65)) {
      car.pull.reserved = n;
      n.pickup = car;
      n.wait = 0;
      n.path = [curb(car)];
      n.activity = 'walk';
    }
  }
  if (n.pickup && (!n.pickup.isAi || n.pickup.dead || n.pickup.pull?.reserved !== n)) releaseActivity(n);
  if (n.wait > 0) {
    n.wait -= dt;
    const blend = ease(Math.min(n.wait, n.duration - n.wait) / 0.55);
    if (n.activity === 'sit') n.yaw = 0;
    poseCharacterRig(n.rig, n.activity, n.walkPhase, time, { blend });
    if (n.wait <= 0) {
      if(n.activity==='chat')n.activity='walk';
      if (n.booking) n.booking.owner = null;
      n.booking = null;
    }
    return;
  }
  if (!n.path?.length) plan(n, walks);
  const q = n.path?.[0];
  if (!q) {
    n.activity = 'phone';
    n.duration = n.wait = 3;
    n.node = null;
    return;
  }
  const d = distance(n, q),
    yaw = Math.atan2(q.x - n.x, q.z - n.z);
  const diff = Math.atan2(Math.sin(yaw - n.yaw), Math.cos(yaw - n.yaw));
  n.yaw += Math.max(-dt * 4, Math.min(dt * 4, diff));
  const crossing = n.node?.across === q;
  if (crossing && !n.crossing) {
    const dx = (q.x - n.node.x) / 19,
      dz = (q.z - n.node.z) / 19;
    const conflict = cars.some((v) => {
      if (v.dead) return false;
      const x = v.x - n.node.x,
        z = v.z - n.node.z;
      const along = x * dx + z * dz;
      return along > -2 && along < 21 && Math.abs(z * dx - x * dz) < 3.3 + Math.abs(v.speed) * 0.65;
    });
    if (
      !q.signal() ||
      conflict ||
      q.light.crossing ||
      cars.some((v) => !v.dead && distance(v, q.light) < 11.9)
    ) {
      poseCharacterRig(n.rig, 'idle', 0, time);
      return;
    }
    (q.light.walkers ??= new Set()).add(n);
    n.crossing = { light: q.light, x: (q.x + n.node.x) / 2, z: (q.z + n.node.z) / 2, dx, dz };
  }
  const travel = Math.min(d, dt * (crossing ? 2.55 : n.pace) * (n.activity === 'jog' ? 1.75 : 1));
  let x = n.x + Math.sin(yaw) * travel,
    z = n.z + Math.cos(yaw) * travel;
  // Ease past other walkers; preserve the final approach to a door or seat.
  if (!crossing && d > 1 && !n.pickup) {
    for (const other of world.people || []) {
      if (other === n || other.ride || other.dead || Math.abs(other.y - n.y) > 1.5) continue;
      const dx = x - other.x,
        dz = z - other.z;
      if (dx * dx + dz * dz > 1.1 || dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0) continue;
      const tx = x - Math.cos(yaw) * travel * 0.65,
        tz = z + Math.sin(yaw) * travel * 0.65;
      if (!world.isPointBlocked(tx, tz, 0.48, n.y + 0.08) && !world.onRoad?.(tx, tz, 0.15)) {
        x = tx;
        z = tz;
      }
      break;
    }
  }
  if (d < 0.16) {
    n.crossing?.light.walkers.delete(n);
    n.crossing = null;
    n.node = n.path.shift();
    if (n.path.length) return;
    if (n.pickup) {
      const v = n.pickup;
      n.ride = v;
      v.rider = n;
      v.transfer = true;
      n.boardedAt = v.pull;
      n.transfer = { exit: false, t: 0 };
      n.activity = 'ride';
      n.pickup = null;
      n.node = null;
      return;
    }
    n.activity = q.kind === 'walk' ? ((n.urban?n.urban.phone:Math.random()<.48) ? 'phone' : 'idle') : q.kind;
    if(n.urban&&q.kind==='walk'&&!n.urban.phone&&['work','eat','shop','sleep','escape'].includes(n.urban.goal))return;
    n.duration = n.wait = 2 + Math.random() * (n.activity === 'sit' ? 15 : 7);
    n.yaw = q.kind === 'visit' ? Math.PI : n.yaw;
  } else if (Math.abs(diff) < 0.85) {
    const blocked =
      cars.some((v) => v !== n.pickup && !v.dead && touchesCar(v, x, z, 0.34)) ||
      world.isPointBlocked(x, z, 0.42, n.y + 0.2);
    if (blocked) {
      n.blocked = (n.blocked || 0) + dt;
      if (n.blocked > 0.45 && crossing) {
        // Make a little space at the far end of a turning car.
        const tx = n.x + (n.crossing.x - n.crossing.light.x) * dt * 0.13;
        const tz = n.z + (n.crossing.z - n.crossing.light.z) * dt * 0.13;
        if (
          Math.abs((tx - q.x) * n.crossing.dz - (tz - q.z) * n.crossing.dx) < 1.4 &&
          !world.isPointBlocked(tx, tz, 0.42, n.y) &&
          !cars.some((v) => !v.dead && touchesCar(v, tx, tz, 0.28))
        ) {
          n.x = tx;
          n.z = tz;
        }
      }
      if (n.blocked > 2 && !crossing) {
        releaseActivity(n);
        n.blocked = 0;
      }
      poseCharacterRig(n.rig, 'idle', 0, time);
      return;
    }
    n.blocked = 0;
    n.x = x;
    n.z = z;
    n.walkPhase += travel * 3.4;
    poseCharacterRig(n.rig, n.activity === 'jog' ? 'run' : 'walk', n.walkPhase, time);
  } else poseCharacterRig(n.rig, 'idle', 0, time);
}
