// The same local axes are used for the body footprint, picking and exits.
export function touchesCar(v, x, z, r = 0) {
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw),
    dx = x - v.x,
    dz = z - v.z;
  const across = Math.abs(c * dx - s * dz) - v.spec.w / 2;
  const along = Math.abs(s * dx + c * dz) - v.spec.l / 2;
  return Math.hypot(Math.max(0, across), Math.max(0, along)) <= r;
}
export function rayCar(v, o, d) {
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw),
    x = o.x - v.x,
    z = o.z - v.z;
  let near = 0,
    far = Infinity;
  for (const [pos, dir, half] of [
    [x * c - z * s, d.x * c - d.z * s, v.spec.w / 2],
    [o.y - v.y - v.spec.h / 2, d.y, v.spec.h / 2],
    [x * s + z * c, d.x * s + d.z * c, v.spec.l / 2],
  ]) {
    if (Math.abs(dir) < 1e-7) {
      if (Math.abs(pos) > half) return Infinity;
    } else {
      const a = (-half - pos) / dir,
        b = (half - pos) / dir;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
      if (near > far) return Infinity;
    }
  }
  return near;
}
export function exitPoint(v, vehicles, world) {
  const s = Math.sin(v.yaw),
    c = Math.cos(v.yaw);
  for (const [side, end] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -0.55],
    [1, -0.55],
  ]) {
    const dx = side * (v.spec.w / 2 + 1.18),
      dz = end * (v.spec.l / 2 + 1.08);
    const x = v.x + dx * c + dz * s,
      z = v.z - dx * s + dz * c;
    const y = world.getGroundHeight(x, z, v.y + 2);
    if (!v.spec.isBoat && (y < 0.2 || Math.abs(y - v.y) > 1.3)) continue;
    if (
      world.isPointBlocked(x, z, 0.6, y + 0.05) ||
      vehicles.some((o) => o !== v && !o.dead && Math.abs(o.y - y) < 2 && touchesCar(o, x, z, 0.62))
    )
      continue;
    const len = Math.hypot(x - v.x, z - v.z);
    if (world.raycastWorld(v.x, v.y + 1, v.z, (x - v.x) / len, 0, (z - v.z) / len, len) < len) continue;
    return { x, z };
  }
  return null;
}
