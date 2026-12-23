// Split polylines at shared endpoints, T junctions and interior crossings.
// Build a cycle basis of through streets. No district names or fixed itineraries.
export function cityLoops(paths, junctions = []) {
  const edges = [],
    vertices = new Map(),
    result = [],
    seen = new Set();
  function vertex(x, z) {
    const key = x.toFixed(3) + ',' + z.toFixed(3);
    if (!vertices.has(key)) vertices.set(key, { x, z, id: vertices.size, next: new Set() });
    return vertices.get(key);
  }
  for (const r of paths)
    if (r.type === 'asphalt' && r.width >= 9.5) {
      for (let i = 1; i < r.pts.length; i++) {
        const a = vertex(...r.pts[i - 1]),
          b = vertex(...r.pts[i]);
        if (a !== b) edges.push({ a, b, dx: b.x - a.x, dz: b.z - a.z });
      }
    }
  for (const e of edges)
    for (const f of edges) {
      const det = e.dx * f.dz - e.dz * f.dx;
      if (Math.abs(det) < 1e-5) continue;
      const x = f.a.x - e.a.x,
        z = f.a.z - e.a.z;
      const t = (x * f.dz - z * f.dx) / det,
        u = (x * e.dz - z * e.dx) / det;
      if (t > 0 && t < 1 && u > 0 && u < 1) vertex(e.a.x + t * e.dx, e.a.z + t * e.dz);
    }
  for (const { a, dx, dz } of edges) {
    const points = [];
    for (const p of vertices.values()) {
      const x = p.x - a.x,
        z = p.z - a.z,
        t = (dx * x + dz * z) / (dx * dx + dz * dz);
      if (t >= 0 && t <= 1 && Math.abs(x * dz - z * dx) < 0.001) points.push({ p, t });
    }
    points.sort((a, b) => a.t - b.t);
    for (let i = 1; i < points.length; i++) {
      const l = points[i - 1].p,
        r = points[i].p;
      l.next.add(r);
      r.next.add(l);
    }
  }
  for (const { x, z, next } of vertices.values()) if (next.size >= 3) junctions.push({ x, z });
  for (const a of vertices.values())
    for (const b of a.next) {
      if (a.id > b.id) continue;
      const queue = [a],
        parent = new Map([[a, null]]);
      for (const p of queue) {
        if (parent.has(b)) break;
        for (const q of p.next) {
          if ((p === a && q === b) || parent.has(q)) continue;
          queue.push(q);
          parent.set(q, p);
        }
      }
      if (!parent.has(b)) continue;
      const loop = [];
      for (let n = b; n; n = parent.get(n)) loop.push(n);
      const key = loop
        .map((p) => p.id)
        .sort()
        .join();
      if (seen.has(key)) continue;
      seen.add(key);
      const dot = (p, i) => {
        const l = loop.at(i - 1),
          r = loop[(i + 1) % loop.length];
        return (
          ((p.x - l.x) * (r.x - p.x) + (p.z - l.z) * (r.z - p.z)) /
          (Math.hypot(p.x - l.x, p.z - l.z) * Math.hypot(r.x - p.x, r.z - p.z))
        );
      };
      if (loop.some((p, i) => dot(p, i) < -0.68)) continue;
      const turns = loop.filter((p, i) => dot(p, i) < 0.9999);
      if (
        turns.length >= 3 &&
        turns.every((p, i) => Math.hypot(p.x - turns.at(i - 1).x, p.z - turns.at(i - 1).z) > 17)
      )
        result.push(turns.map((p) => [p.x, p.z]));
    }
  return result;
}
