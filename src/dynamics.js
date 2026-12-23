// Engine-independent, metres, seconds, tonnes. Y up, heading zero along +Z.
// The host supplies ground samples and axis-aligned static collision bounds.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mass = (v) => Math.max(0.25, v.spec.mass || 1);
export function damageVehicle(v, amount) {
  if (v.dead || v.burning || amount <= 0) return;
  v.hp = Math.max(0, v.hp - amount);
  if (v.hp === 0) {
    v.burning = true;
    v.burnTimer = 2.6;
    v.boost = false;
  }
}
export function tickFire(v, dt) {
  if (!v.burning || v.dead) return false;
  v.burnTimer -= dt;
  if (v.burnTimer > 0) return false;
  v.dead = true;
  v.burning = false;
  v.isAi = false;
  v.sirenOn = false;
  return true;
}
export function enginePower(v) {
  return v.dead || v.burning ? 0 : clamp(0.32 + v.hp / v.maxHp, 0.32, 1);
}
function impact(v, delta, nx, nz) {
  if (delta < 3.5 || v.dead) return;
  const loss = (delta - 3.5) ** 2 * 0.31;
  damageVehicle(v, loss);
  const frontal = nx * Math.sin(v.yaw) + nz * Math.cos(v.yaw);
  const zone = Math.abs(frontal) < 0.52 ? 'side' : frontal < 0 ? 'front' : 'back';
  v[zone] = Math.min(1, (v[zone] || 0) + (loss / v.maxHp) * 1.7);
  v.impact = Math.max(v.impact || 0, delta);
  v.recovery = Math.min(1.25, 0.18 + delta * 0.035);
  v.spin = clamp((v.spin || 0) + (nx * Math.cos(v.yaw) - nz * Math.sin(v.yaw)) * delta * 0.065, -2, 2);
  if (delta > 17 && !v.spec.isBoat && !v.airborne) v.vy = Math.max(v.vy, Math.min(4, (delta - 17) * 0.14));
}
export function blast(v, dx, dz, strength) {
  if (v.dead) return;
  const push = strength / mass(v),
    length = Math.hypot(dx, dz) || 1;
  v.vx += (dx / length) * push * 0.53;
  v.vz += (dz / length) * push * 0.53;
  if (!v.spec.isBoat) v.vy += Math.min(12, push * 0.27);
  v.recovery = 0.95;
  v.speed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
  damageVehicle(v, strength * 9.6);
}
function box(v) {
  return { x: v.x, z: v.z, c: Math.cos(v.yaw), s: Math.sin(v.yaw), w: v.spec.w / 2, l: v.spec.l / 2 };
}
function radius(b, x, z) {
  return b.w * Math.abs(x * b.c - z * b.s) + b.l * Math.abs(x * b.s + z * b.c);
}
// Minimum translation on the four face normals of two oriented rectangles.
function overlap(a, b) {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  let depth = Infinity,
    nx,
    nz;
  for (const [x, z] of [
    [a.c, -a.s],
    [a.s, a.c],
    [b.c, -b.s],
    [b.s, b.c],
  ]) {
    const projection = x * dx + z * dz;
    const d = radius(a, x, z) + radius(b, x, z) - Math.abs(projection);
    if (d <= 1e-7) return null;
    if (d < depth) {
      depth = d;
      const sign = projection < 0 ? -1 : 1;
      nx = x * sign;
      nz = z * sign;
    }
  }
  return { depth, nx, nz };
}
function impulse(v, x, z) {
  v.vx += x;
  v.vz += z;
  v.speed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
}
export function separateCars(a, b) {
  if (Math.abs(a.x - b.x) > 10 || Math.abs(a.z - b.z) > 10 || a.y >= b.y + b.spec.h || b.y >= a.y + a.spec.h)
    return false;
  const hit = overlap(box(a), box(b));
  if (!hit) return false;
  const { depth, nx, nz } = hit;
  const wa = mass(b) / (mass(a) + mass(b)),
    wb = 1 - wa;
  a.x += nx * depth * wa;
  a.z += nz * depth * wa;
  b.x -= nx * depth * wb;
  b.z -= nz * depth * wb;
  const closing = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (closing > 0) {
    const change = closing * (closing > 3 ? 1.29 : 1);
    impulse(a, change * wa * nx, change * wa * nz);
    impulse(b, -change * wb * nx, -change * wb * nz);
    impact(a, change * wa, nx, nz);
    impact(b, change * wb, -nx, -nz);
  }
  return true;
}
export function walls(v, colliders) {
  const a = box(v),
    reach = a.l + a.w;
  let hit = false;
  for (const c of colliders) {
    if (
      v.y >= c.yMax ||
      v.y + v.spec.h <= c.yMin ||
      a.x < c.x0 - reach ||
      a.x > c.x1 + reach ||
      a.z < c.z0 - reach ||
      a.z > c.z1 + reach
    )
      continue;
    const contact = overlap(a, {
      x: (c.x0 + c.x1) / 2,
      z: (c.z0 + c.z1) / 2,
      c: 1,
      s: 0,
      w: (c.x1 - c.x0) / 2,
      l: (c.z1 - c.z0) / 2,
    });
    if (!contact) continue;
    hit = true;
    const { depth, nx, nz } = contact;
    a.x = v.x += depth * nx;
    a.z = v.z += depth * nz;
    const closing = -v.vx * nx - v.vz * nz;
    if (closing > 0) {
      const change = closing * (closing > 4 ? 1.23 : 1);
      impulse(v, change * nx, change * nz);
      impact(v, change, nx, nz);
    }
  }
  return hit;
}
export function moveBody(v, world, dt) {
  const count = Math.max(1, Math.ceil((Math.hypot(v.vx, v.vz) * dt) / 0.22));
  const h = dt / count;
  let hit = false;
  for (let i = 0; i < count; i++) {
    const before = world.getGroundHeight(v.x, v.z, v.y);
    v.x += v.vx * h;
    v.z += v.vz * h;
    if (v.spin) {
      v.yaw += v.spin * h;
      v.spin *= Math.exp(-h * (v.airborne ? 0.55 : 4));
    }
    if (walls(v, world.nearby?.(v.x,v.z,v.spec.l+v.spec.w)??world.colliders)) hit = true;
    const floor = world.getGroundHeight(v.x, v.z, v.y);
    const rise = floor - before;
    if (!v.airborne && v.vy <= 0 && v.y - before < 0.12 && rise >= -0.2 && rise < 0.22) {
      const slope = rise / h;
      if ((v.climb || 0) > 2 && slope < v.climb * 0.45) {
        v.vy = v.climb;
        v.airborne = true;
      } else {
        // Filter tiny kerbs and retain sustained ramp velocity at the lip.
        v.climb = Math.max(
          0,
          (v.climb || 0) + (clamp(slope, -15, 18) - (v.climb || 0)) * (1 - Math.exp(-h * 22)),
        );
        v.y = floor;
        v.vy = 0;
        continue;
      }
    }
    if (!v.airborne && v.climb > 2) v.vy = Math.max(v.vy, v.climb);
    v.airborne = true;
    v.climb = 0;
    v.vy -= 9.81 * h;
    v.y += v.vy * h;
    if (v.y <= floor) {
      if (v.vy < -7) impact(v, -v.vy, 0, 0);
      v.y = floor;
      v.vy = 0;
      v.airborne = false;
    }
  }
  return hit;
}
