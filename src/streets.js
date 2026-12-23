import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_SEGMENTS, ROAD_PATHS, GRID_STEP, SIGNAL_SITES, getTerrainHeight, isOnRoad } from './terrain.js';

export const ROAD_RISE = 0.055;

const HIGHWAY_IDS = new Set([
  'pacific', 'valley', 'west_coast_hwy', 'cliff_drive', 'west_link2', 'south', 'shore', 'west_beach',
]);
const MOUNTAIN_IDS = new Set(['ridge', 'summit_link', 'point', 'serpentine']);
const GUARDRAIL_IDS = new Set([
  'ridge', 'summit_link', 'cliff_drive', 'west_coast_hwy', 'point', 'serpentine', 'valley', 'pacific', 'west_beach',
]);

export function classifyRoad(path) {
  if (path.type === 'dirt') return 'dirt';
  if (MOUNTAIN_IDS.has(path.id)) return 'mountain';
  if (HIGHWAY_IDS.has(path.id)) return 'highway';
  if (path.id.startsWith('fields')) return 'farm';
  if (path.width < 6 || path.id.startsWith('villa')) return 'alley';
  if (path.width >= 11.5) return 'boulevard';
  return 'urban';
}

function hasDistrictSidewalk(path, mx, mz) {
  const cls = classifyRoad(path);
  if (cls === 'dirt' || cls === 'farm' || cls === 'mountain') return false;
  if (path.id === 'quay' || path.id === 'service') return false;
  if (cls === 'boulevard' || cls === 'urban' || cls === 'alley') return true;
  if (path.id === 'south' || path.id === 'shore' || path.id === 'west_link2' || path.id === 'west_beach') return true;
  if (path.id === 'pacific') return mz > -820;
  if (path.id === 'west_coast_hwy' || path.id === 'cliff_drive') return mz > -380 && mz < 1050;
  return false;
}

function isBoardwalkSide(path, mx, mz, rx, rz) {
  // Sunset Beach ocean-facing side (-X side of west_beach & shore along west coast)
  if (path.id === 'west_beach' && rx < -0.25 && mx < -1280) return true;
  if (path.id === 'shore' && rx < -0.25 && mx < -1430 && mz > -440 && mz < 460) return true;
  // Lake Park lake-facing west side (-X side of park road facing the lake)
  if (path.id === 'park' && rx < -0.4 && mz > 370 && mz < 700) return true;
  return false;
}

// Clip each strip to the actual terrain triangles. Neither edge can dive into
// the hillside, and the vertices at a bend share the same miter line.
function clip(poly, distance) {
  const out = [];
  let last = poly.at(-1),
    a = distance(...last);
  for (const point of poly) {
    const b = distance(...point);
    if ((a < 0) !== (b < 0)) {
      const w = a / (a - b);
      out.push([last[0] + (point[0] - last[0]) * w, last[1] + (point[1] - last[1]) * w]);
    }
    if (b >= 0) out.push(point);
    a = b;
    last = point;
  }
  return out;
}

// Clip an arbitrary convex XZ quad onto the 4m terrain triangle grid with custom UV & rise.
function clipQuadToTerrain(quad, uvFn, rise) {
  const xyz = [];
  const uv = [];
  const xs = quad.map((p) => p[0]);
  const zs = quad.map((p) => p[1]);
  const step = GRID_STEP;
  const pushVert = (x, z) => {
    xyz.push(x, getTerrainHeight(x, z) + rise, z);
    const [u, v] = uvFn(x, z);
    uv.push(u, v);
  };
  for (let x = Math.floor(Math.min(...xs) / step) * step; x < Math.max(...xs); x += step) {
    for (let z = Math.floor(Math.min(...zs) / step) * step; z < Math.max(...zs); z += step) {
      let polygon = quad;
      for (const plane of [(u) => u - x, (u) => x + step - u, (u, v) => v - z, (u, v) => z + step - v]) {
        polygon = clip(polygon, plane);
        if (polygon.length < 3) break;
      }
      if (polygon.length < 3) continue;
      for (const side of [-1, 1]) {
        const tri = clip(polygon, (u, v) => side * (u + v - x - z - step));
        for (let k = 1; k < tri.length - 1; k++) {
          const [a, b] = tri[0],
            [c, d] = tri[k],
            [e, f] = tri[k + 1];
          if (Math.abs((c - a) * (f - b) - (d - b) * (e - a)) < 1e-6) continue;
          pushVert(a, b);
          pushVert(c, d);
          pushVert(e, f);
        }
      }
    }
  }
  return { xyz, uv };
}

function appendArrays(dst, src) {
  for (let i = 0; i < src.xyz.length; i++) dst.xyz.push(src.xyz[i]);
  for (let i = 0; i < src.uv.length; i++) dst.uv.push(src.uv[i]);
}

// Emit a +Y upward-facing terrain-clipped quad centered at (cx, cz) with local right=(rx,rz) (u:0..1) & forward=(fx,fz) (v:0..1).
function addTerrainQuad(buf, cx, cz, rx, rz, fx, fz, width, length, rise) {
  const hw = width * 0.5, hl = length * 0.5;
  const p0 = [cx - rx * hw - fx * hl, cz - rz * hw - fz * hl];
  const p1 = [cx + rx * hw - fx * hl, cz + rz * hw - fz * hl];
  const p2 = [cx + rx * hw + fx * hl, cz + rz * hw + fz * hl];
  const p3 = [cx - rx * hw + fx * hl, cz - rz * hw + fz * hl];
  // Ensure +Y upward normal: (r x f)_y = rz * fx - rx * fz
  const quad = (rz * fx - rx * fz) >= 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];
  const uvFn = (x, z) => [
    ((x - cx) * rx + (z - cz) * rz) / width + 0.5,
    ((x - cx) * fx + (z - cz) * fz) / length + 0.5,
  ];
  appendArrays(buf, clipQuadToTerrain(quad, uvFn, rise));
}

function addTerrainOctagon(buf, cx, cz, radius, rise) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    pts.push([cx + Math.cos(a) * radius, cz - Math.sin(a) * radius]); // CCW in XZ -> +Y normal
  }
  const uvFn = (x, z) => [(x - cx) / 16, (z - cz) / 16];
  appendArrays(buf, clipQuadToTerrain(pts, uvFn, rise));
}

function buildBufGeo({ xyz, uv }) {
  if (!xyz.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Push a vertical quad guaranteed to face outward along (outX, outZ).
function pushWallQuad(buf, a, b, botA, botB, topA, topB, u0, u1, v0, v1, outX, outZ) {
  const e1x = b[0] - a[0], e1y = botB - botA, e1z = b[1] - a[1];
  const e2x = 0, e2y = topA - botA, e2z = 0;
  const nx = e1y * e2z - e1z * e2y;
  const nz = e1x * e2y - e1y * e2x;
  const dot = nx * outX + nz * outZ;
  if (dot >= 0) {
    buf.xyz.push(
      a[0], botA, a[1], b[0], botB, b[1], b[0], topB, b[1],
      a[0], botA, a[1], b[0], topB, b[1], a[0], topA, a[1]
    );
    buf.uv.push(u0, v1, u1, v1, u1, v0, u0, v1, u1, v0, u0, v0);
  } else {
    buf.xyz.push(
      b[0], botB, b[1], a[0], botA, a[1], a[0], topA, a[1],
      b[0], botB, b[1], a[0], topA, a[1], b[0], topB, b[1]
    );
    buf.uv.push(u1, v1, u0, v1, u0, v0, u1, v1, u0, v0, u1, v0);
  }
}

export function roadGeometry({ pts, width }, rise = ROAD_RISE) {
  const xyz = [],
    uv = [],
    half = width / 2;
  const directions = pts.slice(1).map(([x, z], i) => {
    const dx = x - pts[i][0],
      dz = z - pts[i][1],
      length = Math.hypot(dx, dz);
    return { x: dx / length, z: dz / length, length };
  });
  const edges = pts.map(([x, z], i) => {
    const a = directions[i - 1] || directions[0],
      b = directions[i] || a;
    const scale = half / Math.max(0.35, 1 + a.x * b.x + a.z * b.z);
    const mx = -(a.z + b.z) * scale,
      mz = (a.x + b.x) * scale;
    return [
      [x - mx, z - mz],
      [x + mx, z + mz],
    ];
  });
  let offset = 0;
  directions.forEach(({ x: dx, z: dz, length }, i) => {
    const [ax, az] = pts[i];
    const quad = [...edges[i], edges[i + 1][1], edges[i + 1][0]];
    const xs = quad.map((p) => p[0]),
      zs = quad.map((p) => p[1]);
    const step = GRID_STEP;
    const vertex = ([x, z]) => {
      xyz.push(x, getTerrainHeight(x, z) + rise, z);
      uv.push(0.5 + ((z - az) * dx - (x - ax) * dz) / width, (offset + (x - ax) * dx + (z - az) * dz) / 16);
    };
    for (let x = Math.floor(Math.min(...xs) / step) * step; x < Math.max(...xs); x += step) {
      for (let z = Math.floor(Math.min(...zs) / step) * step; z < Math.max(...zs); z += step) {
        let polygon = quad;
        for (const plane of [(u) => u - x, (u) => x + step - u, (u, v) => v - z, (u, v) => z + step - v]) {
          polygon = clip(polygon, plane);
          if (polygon.length < 3) break;
        }
        if (polygon.length < 3) continue;
        for (const side of [-1, 1]) {
          const tri = clip(polygon, (u, v) => side * (u + v - x - z - step));
          for (let k = 1; k < tri.length - 1; k++) {
            const [a, b] = tri[0],
              [c, d] = tri[k],
              [e, f] = tri[k + 1];
            if (Math.abs((c - a) * (f - b) - (d - b) * (e - a)) < 1e-6) continue;
            vertex(tri[0]);
            vertex(tri[k]);
            vertex(tri[k + 1]);
          }
        }
      }
    }
    offset += length;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function phaseAt(time, offset) {
  const t = (time + offset) % 20;
  return {
    ns: t < 7.5 ? 'green' : t < 9.5 ? 'yellow' : 'red',
    ew: t < 10 ? 'red' : t < 17.5 ? 'green' : t < 19.5 ? 'yellow' : 'red',
  };
}

function makeStopSignTex() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  if (!g.beginPath) return null;
  g.clearRect(0, 0, 128, 128);
  const drawOct = (r) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
  };
  g.fillStyle = '#c81e1e';
  drawOct(60);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  drawOct(51);
  g.stroke();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 32px sans-serif';
  g.fillText('STOP', 64, 65);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeHighwaySignMesh(line1, line2, sub, x, y, z, angle) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 192;
  const g = c.getContext('2d');
  if (!g.fillRect) return null;
  g.fillStyle = '#0d5e3c';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = '#f8fafc';
  g.lineWidth = 9;
  g.strokeRect(10, 10, 492, 172);
  g.fillStyle = '#f8fafc';
  g.textAlign = 'center';
  g.font = '900 44px sans-serif';
  g.fillText(line1, 256, 72);
  g.font = 'bold 34px sans-serif';
  g.fillStyle = '#fde68a';
  g.fillText(line2, 256, 122);
  g.font = 'bold 22px sans-serif';
  g.fillStyle = '#e2e8f0';
  g.fillText(sub, 256, 162);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = angle;
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.45, metalness: 0.72 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.5 });
  const faceMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const boardW = 7.4, boardH = 2.8, poleH = 6.2;
  for (const sx of [-2.4, 2.4]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, poleH, 8), postMat);
    p.position.set(sx, poleH * 0.5 - 0.3, -0.1);
    grp.add(p);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.16, boardH + 0.16, 0.16), backMat);
  plate.position.set(0, poleH - 0.5, 0);
  grp.add(plate);
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), faceMat);
  f1.position.set(0, poleH - 0.5, 0.09);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), faceMat);
  f2.position.set(0, poleH - 0.5, -0.09);
  f2.rotation.y = Math.PI;
  grp.add(f1, f2);
  return grp;
}

export function buildStreets({ addGeo, addBox, addCollider, mats, trafficLights, props }) {
  // 1) Classify & emit all road ribbons with small cyclic rise offset (stays cleanly below curbs)
  ROAD_PATHS.forEach((path, i) => {
    const cls = classifyRoad(path);
    const matKey =
      cls === 'dirt' ? 'dirtRoad' :
      cls === 'highway' || cls === 'mountain' ? 'highway' :
      cls === 'boulevard' ? 'roadAvenue' :
      cls === 'urban' ? 'twoLane' : 'asphalt';
    const geometry = roadGeometry(path, ROAD_RISE + (i % 24) * 0.00035);
    addGeo(matKey, geometry);
  });

  // 2) Clean junction & interior crossing aprons (removes overlapping yellow stripes cleanly)
  const nodes = new Map();
  for (const path of ROAD_PATHS) {
    if (path.type === 'dirt') continue;
    for (const [i, point] of path.pts.entries()) {
      const key = point.join(',');
      if (!nodes.has(key)) nodes.set(key, { point, count: 0, paths: new Set(), classes: new Set(), maxW: path.width });
      const n = nodes.get(key);
      n.count += i === 0 || i === path.pts.length - 1 ? 1 : 2;
      n.paths.add(path.id);
      n.classes.add(classifyRoad(path));
      n.maxW = Math.max(n.maxW, path.width);
    }
  }
  const asphaltApronBuf = { xyz: [], uv: [] };
  const crosswalkBuf = { xyz: [], uv: [] };
  const stopBarBuf = { xyz: [], uv: [] };
  const laneArrowBuf = { xyz: [], uv: [] };

  const junctionList = [];
  for (const n of nodes.values()) {
    if (n.paths.size >= 2 && n.count >= 3) {
      junctionList.push(n);
      const [x, z] = n.point;
      addTerrainOctagon(asphaltApronBuf, x, z, n.maxW * 0.54, 0.072);
    }
  }
  // Detect interior segment crossings (where segments cross without a shared vertex)
  const asphaltSegs = ROAD_SEGMENTS.filter((s) => s.type === 'asphalt');
  for (let i = 0; i < asphaltSegs.length; i++) {
    for (let j = i + 1; j < asphaltSegs.length; j++) {
      const a = asphaltSegs[i], b = asphaltSegs[j];
      const det = (a.bx - a.ax) * (b.bz - b.az) - (a.bz - a.az) * (b.bx - b.ax);
      if (Math.abs(det) < 1e-4) continue;
      const t = ((b.ax - a.ax) * (b.bz - b.az) - (b.az - a.az) * (b.bx - b.ax)) / det;
      const u = ((b.ax - a.ax) * (a.bz - a.az) - (b.az - a.az) * (a.bx - a.ax)) / det;
      if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) {
        const ix = a.ax + t * (a.bx - a.ax);
        const iz = a.az + t * (a.bz - a.az);
        addTerrainOctagon(asphaltApronBuf, ix, iz, Math.max(a.width, b.width) * 0.56, 0.072);
        junctionList.push({ point: [ix, iz], count: 4, paths: new Set([a.id, b.id]), classes: new Set(['urban']), maxW: Math.max(a.width, b.width) });
      }
    }
  }

  // South Point scenic turnaround cul-de-sac
  const pointPath = ROAD_PATHS.find((p) => p.id === 'point');
  if (pointPath && pointPath.pts.length >= 2) {
    const [ex, ez] = pointPath.pts[pointPath.pts.length - 1];
    addTerrainOctagon(asphaltApronBuf, ex, ez, 9.6, 0.068);
  }

  // Fast spatial lookup of junction points for red curbs, trimming & STOP sign clearance
  const junctionBins = new Map();
  for (const jn of junctionList) {
    const [jx, jz] = jn.point;
    const k = Math.floor(jx / 80) * 1000 + Math.floor(jz / 80);
    if (!junctionBins.has(k)) junctionBins.set(k, []);
    junctionBins.get(k).push(jn);
  }
  function nearJunctionInfo(x, z) {
    const cx = Math.floor(x / 80), cz = Math.floor(z / 80);
    let best = Infinity, bestNode = null;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = junctionBins.get((cx + i) * 1000 + (cz + j));
        if (!list) continue;
        for (const jn of list) {
          const d = Math.hypot(x - jn.point[0], z - jn.point[1]);
          if (d < best) { best = d; bestNode = jn; }
        }
      }
    }
    return { dist: best, node: bestNode };
  }
  function nearJunctionDist(x, z) {
    return nearJunctionInfo(x, z).dist;
  }

  // 3) Signalized Intersections (EXACT 30 SIGNAL_SITES preserved) + Lane Arrows + Walk Boxes + Tactile Pads
  const colors = { red: 0xff3025, yellow: 0xffb817, green: 0x02ff9e };
  const heads = new Map();
  function lenses(offset, axis) {
    const id = offset + axis;
    if (!heads.has(id)) {
      const group = {};
      for (const [color, hex] of Object.entries(colors)) {
        const key = 'signal' + id + color;
        mats[key] = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false });
        group[color] = key;
      }
      heads.set(id, group);
    }
    return heads.get(id);
  }
  const signalKeySet = new Set();
  const tactileBuf = { xyz: [], uv: [] };
  const addTactilePad = (cx, cz, ux, uz, nx, nz, wLen, depth, rise) => {
    const hw = wLen * 0.5, hd = depth * 0.5;
    const quad = [
      [cx - ux * hw - nx * hd, cz - uz * hw - nz * hd],
      [cx - ux * hw + nx * hd, cz - uz * hw + nz * hd],
      [cx + ux * hw + nx * hd, cz + uz * hw + nz * hd],
      [cx + ux * hw - nx * hd, cz + uz * hw - nz * hd],
    ];
    const uvFn = (x, z) => [
      ((x - cx) * ux + (z - cz) * uz) / wLen + 0.5,
      ((x - cx) * nx + (z - cz) * nz) / depth + 0.5,
    ];
    appendArrays(tactileBuf, clipQuadToTerrain(quad, uvFn, rise));
  };

  for (const { x, z, offset = 0 } of SIGNAL_SITES) {
    const y = getTerrainHeight(x, z);
    if (!isOnRoad(x, z) || ![-13, 13].some((dx) => isOnRoad(x + dx, z)) ||
        ![-13, 13].some((dz) => isOnRoad(x, z + dz))) continue;
    signalKeySet.add(`${x},${z}`);
    const crossing = ROAD_SEGMENTS.filter(
      (s) => Math.min(s.ax, s.bx) <= x && Math.max(s.ax, s.bx) >= x && Math.min(s.az, s.bz) <= z && Math.max(s.az, s.bz) >= z
    );
    const w = Math.max(8, ...crossing.filter((s) => s.az === s.bz).map((s) => s.width));
    const d = Math.max(8, ...crossing.filter((s) => s.ax === s.bx).map((s) => s.width));
    const ns = lenses(offset, 'ns'),
      ew = lenses(offset, 'ew');
    const light = {
      x, z, offset, nsGreen: false, ewGreen: false,
      update(time) {
        const phase = phaseAt(time, offset);
        this.nsGreen = phase.ns === 'green';
        this.ewGreen = phase.ew === 'green';
        for (const [group, key] of [[ns, phase.ns], [ew, phase.ew]]) {
          for (const color in group) mats[group[color]].color.setHex(color === key ? colors[color] : 0x312f32);
        }
      },
    };
    trafficLights.push(light);
    light.update(0);
    addGeo('asphalt', roadGeometry({ width: w + 0.4, pts: [[x - (d + 0.4) * 0.5, z], [x + (d + 0.4) * 0.5, z]] }, 0.074));
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      if (!isOnRoad(x + dx * 13, z + dz * 13)) continue;
      const sx = dz, sz = -dx;
      const px = x + dx * 7.8 + sx * 7.8,
        pz = z + dz * 7.8 + sz * 7.8;
      if (isOnRoad(px, pz, 0.65)) continue;
      const hx = px - sx * 4.9,
        hz = pz - sz * 4.9;
      const lens = dz ? ns : ew;
      const cwW = (dx ? w : d) - 0.6;
      const cwDist = (dx ? d : w) * 0.5 + 2.0;
      addTerrainQuad(crosswalkBuf, x + dx * cwDist, z + dz * cwDist, sx, sz, -dx, -dz, cwW, 2.8, 0.095);
      // White stop bar on approaching right-hand lane
      addTerrainQuad(
        stopBarBuf,
        x + dx * (cwDist + 2.0) + sx * (cwW * 0.24),
        z + dz * (cwDist + 2.0) + sz * (cwW * 0.24),
        sx, sz, -dx, -dz, cwW * 0.44, 0.44, 0.092
      );
      // Painted straight lane arrow 14.6m back from center pointing INTO the intersection (-dx, -dz)
      if (isOnRoad(x + dx * 15, z + dz * 15)) {
        addTerrainQuad(
          laneArrowBuf,
          x + dx * 14.6 + sx * (cwW * 0.24),
          z + dz * 14.6 + sz * (cwW * 0.24),
          sx, sz, -dx, -dz, 1.45, 3.2, 0.092
        );
      }
      // Yellow ADA tactile pads on both curb ends of the crosswalk
      for (const side of [-1, 1]) {
        const tx = x + dx * cwDist + sx * side * (cwW * 0.5 + 1.05);
        const tz = z + dz * cwDist + sz * side * (cwW * 0.5 + 1.05);
        if (!isOnRoad(tx, tz, 0.1)) {
          addTactilePad(tx, tz, dx, dz, sx * side, sz * side, 2.0, 0.72, 0.172);
        }
      }
      // Signal pole + pedestrian walk-signal box
      addBox('darkMetal', px, y + 3.3, pz, 0.22, 6.6, 0.22);
      addBox('brushedSteel', px, y + 0.55, pz, 0.39, 1, 0.39);
      addBox('darkMetal', px - sx * 0.18, y + 2.75, pz - sz * 0.18, dx ? 0.32 : 0.42, 0.56, dx ? 0.42 : 0.32);
      addBox('white', px - sx * 0.36, y + 2.75, pz - sz * 0.36, dx ? 0.06 : 0.28, 0.34, dx ? 0.28 : 0.06);
      addCollider(px, pz, 0.32, 0.32, y + 6);
      addBox('darkMetal', (px + hx) / 2, y + 6.5, (pz + hz) / 2, dx ? 0.2 : 5, 0.2, dx ? 5 : 0.2);
      addBox('darkMetal', hx, y + 5.66, hz, dx ? 0.38 : 0.68, 1.72, dx ? 0.68 : 0.38);
      for (const [k, col] of ['red', 'yellow', 'green'].entries()) {
        addGeo(
          lens[col],
          new THREE.CylinderGeometry(0.19, 0.19, 0.095, 12).rotateX(Math.PI / 2),
          hx + dx * 0.22, y + 6.17 - k * 0.51, hz + dz * 0.22,
          0, Math.atan2(dx, dz)
        );
      }
    }
  }

  // 4) Unsignalized Urban Crosswalks & STOP sign placements (no modification to trafficLights!)
  const stopSigns = [];
  for (const jn of junctionList) {
    const [jx, jz] = jn.point;
    const isSignalized = [...signalKeySet].some((k) => {
      const [sx, sz] = k.split(',').map(Number);
      return Math.hypot(jx - sx, jz - sz) < 12;
    });
    if (isSignalized) continue;
    const jy = getTerrainHeight(jx, jz);
    if (jy < 1.0) continue;
    // Skip pure farm, mountain, or dirt junctions
    if (jn.classes.has('dirt') || jn.classes.has('mountain') || (jn.classes.has('farm') && !jn.classes.has('urban'))) continue;
    // Find orthogonal/cardinal legs leaving this junction
    const legs = [];
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const seg = isOnRoad(jx + dx * 12, jz + dz * 12);
      if (seg && seg.type === 'asphalt' && seg.width >= 7.0) {
        legs.push({ dx, dz, w: seg.width });
      }
    }
    if (legs.length < 3) continue;
    // Avoid ultra-dense placement on back-to-back highway nodes outside developed areas
    const inTown = (Math.abs(jx) < 1500 && jz > -760 && jz < 1120) || Math.abs(jx) < 600;
    if (!inTown) continue;
    let addedStop = 0;
    for (const leg of legs) {
      const { dx, dz, w: legW } = leg;
      const sx = dz, sz = -dx;
      const cwDist = jn.maxW * 0.5 + 1.8;
      const cx = jx + dx * cwDist, cz = jz + dz * cwDist;
      const cy = getTerrainHeight(cx, cz);
      if (Math.abs(cy - jy) > 0.65) continue;
      addTerrainQuad(crosswalkBuf, cx, cz, sx, sz, -dx, -dz, legW - 0.6, 2.4, 0.095);
      addTerrainQuad(
        stopBarBuf,
        jx + dx * (cwDist + 1.7) + sx * (legW * 0.24),
        jz + dz * (cwDist + 1.7) + sz * (legW * 0.24),
        sx, sz, -dx, -dz, legW * 0.44, 0.38, 0.092
      );
      // Tactile pads at curb ends
      for (const side of [-1, 1]) {
        const tx = cx + sx * side * (legW * 0.5 + 1.0);
        const tz = cz + sz * side * (legW * 0.5 + 1.0);
        if (!isOnRoad(tx, tz, 0.1)) {
          addTactilePad(tx, tz, dx, dz, sx * side, sz * side, 1.8, 0.68, 0.172);
        }
      }
      // Corner STOP sign facing oncoming traffic on the right-hand side
      if (addedStop < 2) {
        const px = jx + dx * (cwDist + 1.9) + sx * (legW * 0.5 + 1.25);
        const pz = jz + dz * (cwDist + 1.9) + sz * (legW * 0.5 + 1.25);
        stopSigns.push({ x: px, z: pz, angle: Math.atan2(dx, dz) });
        addedStop++;
      }
    }
  }

  // 5) Terrain-Hugging 3D Raised Sidewalks, Curbs, Gutters & Sunset Beach Timber Boardwalk
  const gutterBuf = { xyz: [], uv: [] };
  const curbBuf = { xyz: [], uv: [] };
  const curbRedBuf = { xyz: [], uv: [] };
  const sidewalkBuf = { xyz: [], uv: [] };
  const boardwalkBuf = { xyz: [], uv: [] };

  const sidewalkBins = new Map();
  const sidewalkSpans = [];
  const boardwalkEdges = [];
  const boulevardSpots = [];

  function registerSidewalkSpan(ax, az, bx, bz, dx, dz, len, side, inner, outer, raise, isBoardwalk, pathId) {
    const span = { ax, az, bx, bz, dx, dz, len, side, inner, outer, raise, isBoardwalk, pathId };
    sidewalkSpans.push(span);
    const pad = outer + 4;
    const i0 = Math.floor((Math.min(ax, bx) - pad) / 100), i1 = Math.floor((Math.max(ax, bx) + pad) / 100);
    const j0 = Math.floor((Math.min(az, bz) - pad) / 100), j1 = Math.floor((Math.max(az, bz) + pad) / 100);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 1000 + j;
        if (!sidewalkBins.has(k)) sidewalkBins.set(k, []);
        sidewalkBins.get(k).push(span);
      }
    }
  }

  function makeSideQuad(ax, az, bx, bz, rx, rz, rIn, rOut) {
    // Keep +Y upward winding matching roadGeometry
    return [
      [ax + rx * rIn, az + rz * rIn],
      [ax + rx * rOut, az + rz * rOut],
      [bx + rx * rOut, bz + rz * rOut],
      [bx + rx * rIn, bz + rz * rIn],
    ];
  }
  function makeSideQuadOrdered(ax, az, bx, bz, rx, rz, rIn, rOut, side) {
    if (side > 0) return makeSideQuad(ax, az, bx, bz, rx, rz, rIn, rOut);
    return [
      [ax + rx * rOut, az + rz * rOut],
      [ax + rx * rIn, az + rz * rIn],
      [bx + rx * rIn, bz + rz * rIn],
      [bx + rx * rOut, bz + rz * rOut],
    ];
  }

  for (const path of ROAD_PATHS) {
    if (path.type === 'dirt') continue;
    const cls = classifyRoad(path);
    const half = path.width * 0.5;
    const swWidth = cls === 'boulevard' ? 2.6 : cls === 'alley' ? 1.55 : 2.15;

    for (let si = 0; si < path.pts.length - 1; si++) {
      const [px0, pz0] = path.pts[si], [px1, pz1] = path.pts[si + 1];
      const fullLen = Math.hypot(px1 - px0, pz1 - pz0);
      if (fullLen < 4) continue;
      const dx = (px1 - px0) / fullLen, dz = (pz1 - pz0) / fullLen;
      const jA = nearJunctionInfo(px0, pz0);
      const jB = nearJunctionInfo(px1, pz1);
      const baseTrimA = jA.dist < 2 ? Math.min(fullLen * 0.30, Math.max(half, jA.node.maxW * 0.5) + 0.42) : 0;
      const baseTrimB = jB.dist < 2 ? Math.min(fullLen * 0.30, Math.max(half, jB.node.maxW * 0.5) + 0.42) : 0;

      for (const side of [-1, 1]) {
        const rx = -dz * side, rz = dx * side;
        // On T-junctions, only trim the side where a cross-street actually opens!
        const sideOpenA = baseTrimA > 0 && isOnRoad(px0 + rx * (half + 4.2), pz0 + rz * (half + 4.2), 0.25);
        const sideOpenB = baseTrimB > 0 && isOnRoad(px1 + rx * (half + 4.2), pz1 + rz * (half + 4.2), 0.25);
        const trimA = sideOpenA ? baseTrimA : (jA.dist < 2 && jA.node.count >= 4 ? baseTrimA : 0);
        const trimB = sideOpenB ? baseTrimB : (jB.dist < 2 && jB.node.count >= 4 ? baseTrimB : 0);
        const usableLen = fullLen - trimA - trimB;
        if (usableLen < 1.8) continue;

        // 3.5m fine subdivision keeps sidewalks flush right up to angled & curved intersections!
        const subCount = Math.max(1, Math.ceil(usableLen / 3.5));
        const subLen = usableLen / subCount;

        for (let k = 0; k < subCount; k++) {
          const s0 = trimA + k * subLen;
          const s1 = s0 + subLen;
          const ax = px0 + dx * s0, az = pz0 + dz * s0;
          const bx = px0 + dx * s1, bz = pz0 + dz * s1;
          const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
          const smx = mx + rx * (half + 1.55), smz = mz + rz * (half + 1.55);

          // Skip over water or deep beach margin
          const gy = getTerrainHeight(smx, smz);
          if (gy < 0.85) continue;
          // Skip perpendicular road openings
          if (isOnRoad(smx, smz, 0.22)) continue;

          const inCore = Math.abs(smx) < 552 && smz > 10 && smz < 246;
          const uvStrip = (wScale, lScale) => (x, z) => [
            ((x - ax) * rx + (z - az) * rz - half) / wScale,
            (s0 + (x - ax) * dx + (z - az) * dz) / lScale,
          ];

          if (inCore) {
            // Core Downtown & Westhaven already have solid dtBlocks sidewalk pads at +0.14m!
            // Add crisp concrete gutter + 3D raised curb stone right along every block edge.
            if (isOnRoad(mx + rx * (half + 0.6), mz + rz * (half + 0.6), 0.1)) continue;
            const gQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, half - 0.36, half + 0.04, side);
            appendArrays(gutterBuf, clipQuadToTerrain(gQuad, uvStrip(0.4, 4), 0.062));
            const isRed = nearJunctionDist(mx, mz) < 11.5;
            const targetCurb = isRed ? curbRedBuf : curbBuf;
            const cTopQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, half - 0.02, half + 0.28, side);
            appendArrays(targetCurb, clipQuadToTerrain(cTopQuad, uvStrip(0.3, 4), 0.155));
            const ha = getTerrainHeight(ax + rx * (half - 0.02), az + rz * (half - 0.02));
            const hb = getTerrainHeight(bx + rx * (half - 0.02), bz + rz * (half - 0.02));
            pushWallQuad(
              targetCurb,
              [ax + rx * (half - 0.02), az + rz * (half - 0.02)],
              [bx + rx * (half - 0.02), bz + rz * (half - 0.02)],
              ha + 0.052, hb + 0.052, ha + 0.155, hb + 0.155,
              s0 / 4, s1 / 4, 0, 1, -rx, -rz
            );
            continue;
          }

          const board = isBoardwalkSide(path, mx, mz, rx, rz);
          if (board) {
            // Sunset Beach & Lake Park raised coastal timber boardwalk (3.4m wide, +0.24m rise)
            const bwIn = half + 0.45, bwOut = half + 3.85;
            if (
              isOnRoad(ax + rx * bwIn, az + rz * bwIn, 0.18) ||
              isOnRoad(bx + rx * bwIn, bz + rz * bwIn, 0.18) ||
              isOnRoad(ax + rx * bwOut, az + rz * bwOut, 0.18) ||
              isOnRoad(bx + rx * bwOut, bz + rz * bwOut, 0.18)
            ) continue;
            const bwQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, bwIn, bwOut, side);
            appendArrays(boardwalkBuf, clipQuadToTerrain(bwQuad, uvStrip(3.4, 4.2), 0.24));
            const haIn = getTerrainHeight(ax + rx * bwIn, az + rz * bwIn);
            const hbIn = getTerrainHeight(bx + rx * bwIn, bz + rz * bwIn);
            const haOut = getTerrainHeight(ax + rx * bwOut, az + rz * bwOut);
            const hbOut = getTerrainHeight(bx + rx * bwOut, bz + rz * bwOut);
            pushWallQuad(boardwalkBuf, [ax + rx * bwIn, az + rz * bwIn], [bx + rx * bwIn, bz + rz * bwIn],
              haIn - 0.15, hbIn - 0.15, haIn + 0.24, hbIn + 0.24, s0 / 4, s1 / 4, 0, 1, -rx, -rz);
            pushWallQuad(boardwalkBuf, [ax + rx * bwOut, az + rz * bwOut], [bx + rx * bwOut, bz + rz * bwOut],
              haOut - 0.42, hbOut - 0.42, haOut + 0.24, hbOut + 0.24, s0 / 4, s1 / 4, 0, 1, rx, rz);
            if (k === 0) {
              pushWallQuad(boardwalkBuf, [ax + rx * bwIn, az + rz * bwIn], [ax + rx * bwOut, az + rz * bwOut],
                haIn - 0.35, haOut - 0.35, haIn + 0.24, haOut + 0.24, 0, 1, 0, 1, -dx, -dz);
            }
            if (k === subCount - 1) {
              pushWallQuad(boardwalkBuf, [bx + rx * bwIn, bz + rz * bwIn], [bx + rx * bwOut, bz + rz * bwOut],
                hbIn - 0.35, hbOut - 0.35, hbIn + 0.24, hbOut + 0.24, 0, 1, 0, 1, dx, dz);
            }
            registerSidewalkSpan(ax, az, bx, bz, dx, dz, subLen, side, bwIn, bwOut, 0.24, true, path.id);
            boardwalkEdges.push({ ax, az, bx, bz, dx, dz, len: subLen, rx, rz, bwOut, bwMid: (bwIn + bwOut) * 0.5 });
            continue;
          }

          if (!hasDistrictSidewalk(path, mx, mz)) continue;
          const chkOut = half + 0.62 + swWidth;
          if (
            isOnRoad(mx + rx * (half + 0.6), mz + rz * (half + 0.6), 0.12) ||
            isOnRoad(ax + rx * (half + 0.6), az + rz * (half + 0.6), 0.12) ||
            isOnRoad(bx + rx * (half + 0.6), bz + rz * (half + 0.6), 0.12) ||
            isOnRoad(ax + rx * chkOut, az + rz * chkOut, 0.12) ||
            isOnRoad(bx + rx * chkOut, bz + rz * chkOut, 0.12)
          ) continue;

          // Full outer-district curb + gutter + raised concrete sidewalk + outer earth skirt
          const gQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, half - 0.06, half + 0.42, side);
          appendArrays(gutterBuf, clipQuadToTerrain(gQuad, uvStrip(0.48, 4), 0.062));

          const cIn = half + 0.36, cOut = half + 0.62, swOut = cOut + swWidth;
          const isRed = nearJunctionDist(mx, mz) < 11.5;
          const targetCurb = isRed ? curbRedBuf : curbBuf;
          const cTopQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, cIn, cOut, side);
          appendArrays(targetCurb, clipQuadToTerrain(cTopQuad, uvStrip(0.26, 4), 0.165));

          const haIn = getTerrainHeight(ax + rx * cIn, az + rz * cIn);
          const hbIn = getTerrainHeight(bx + rx * cIn, bz + rz * cIn);
          pushWallQuad(targetCurb, [ax + rx * cIn, az + rz * cIn], [bx + rx * cIn, bz + rz * cIn],
            haIn + 0.052, hbIn + 0.052, haIn + 0.165, hbIn + 0.165, s0 / 4, s1 / 4, 0, 1, -rx, -rz);

          const swQuad = makeSideQuadOrdered(ax, az, bx, bz, rx, rz, cOut - 0.02, swOut, side);
          appendArrays(sidewalkBuf, clipQuadToTerrain(swQuad, uvStrip(2.8, 5.2), 0.165));
          const haOut = getTerrainHeight(ax + rx * swOut, az + rz * swOut);
          const hbOut = getTerrainHeight(bx + rx * swOut, bz + rz * swOut);
          pushWallQuad(curbBuf, [ax + rx * swOut, az + rz * swOut], [bx + rx * swOut, bz + rz * swOut],
            haOut - 0.38, hbOut - 0.38, haOut + 0.165, hbOut + 0.165, s0 / 4, s1 / 4, 0, 1, rx, rz);

          registerSidewalkSpan(ax, az, bx, bz, dx, dz, subLen, side, cIn, swOut, 0.165, false, path.id);

          // Sample candidate boulevard furniture/tree locations along outer sidewalk parkways
          if (k % 5 === 0 && (cls === 'boulevard' || path.id === 'south' || path.id === 'shore' || path.id === 'east_link' || path.id.startsWith('west-') || path.id.startsWith('east') || path.id.startsWith('avenue') || path.id === 'cross' || path.id === 'market' || path.id === 'exchange')) {
            boulevardSpots.push({
              x: mx, z: mz, dx, dz, rx, rz, half, swOut, cOut, cls, pathId: path.id,
              idx: boulevardSpots.length,
            });
          }
        }
      }

      // Fill outer bend wedge joints at polyline elbows so curved coastal/district sidewalks never gap!
      if (si < path.pts.length - 2) {
        const [px2, pz2] = path.pts[si + 2];
        const l2 = Math.hypot(px2 - px1, pz2 - pz1);
        if (l2 > 4) {
          const dx2 = (px2 - px1) / l2, dz2 = (pz2 - pz1) / l2;
          const cross = dx * dz2 - dz * dx2;
          if (Math.abs(cross) > 0.06 && Math.abs(cross) < 0.99) {
            const outerSide = cross > 0 ? -1 : 1;
            const r1x = -dz * outerSide, r1z = dx * outerSide;
            const r2x = -dz2 * outerSide, r2z = dx2 * outerSide;
            const bmx = px1 + (r1x + r2x) * 0.5 * (half + 1.5);
            const bmz = pz1 + (r1z + r2z) * 0.5 * (half + 1.5);
            const inCoreB = Math.abs(bmx) < 552 && bmz > 10 && bmz < 246;
            if (!inCoreB && getTerrainHeight(bmx, bmz) >= 0.85 && !isOnRoad(bmx, bmz, 0.2)) {
              const isBw = isBoardwalkSide(path, bmx, bmz, (r1x + r2x) * 0.5, (r1z + r2z) * 0.5);
              if (isBw || hasDistrictSidewalk(path, bmx, bmz)) {
                const rIn = isBw ? half + 0.45 : half + 0.60;
                const rOut = isBw ? half + 3.85 : half + 0.62 + swWidth;
                const pA = [px1 + r1x * rIn, pz1 + r1z * rIn];
                const pB = [px1 + r1x * rOut, pz1 + r1z * rOut];
                const pC = [px1 + r2x * rOut, pz1 + r2z * rOut];
                const pD = [px1 + r2x * rIn, pz1 + r2z * rIn];
                if (!isOnRoad(pB[0], pB[1], 0.15) && !isOnRoad(pC[0], pC[1], 0.15)) {
                  const q = outerSide > 0 ? [pA, pB, pC, pD] : [pA, pD, pC, pB];
                  const targetBuf = isBw ? boardwalkBuf : sidewalkBuf;
                  const rise = isBw ? 0.24 : 0.165;
                  appendArrays(targetBuf, clipQuadToTerrain(q, (x, z) => [(x - px1) / 3.2, (z - pz1) / 3.2], rise));
                }
              }
            }
          }
        }
      }
    }
  }

  // Seamless outer-district corner sidewalk landings, red curb L-caps & gutter L-strips
  const cornerBoxes = [];
  const addRectQuad = (buf, xa, xb, za, zb, rise) => {
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
    const z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    if (x1 - x0 < 0.04 || z1 - z0 < 0.04) return;
    addTerrainQuad(buf, (x0 + x1) * 0.5, (z0 + z1) * 0.5, 1, 0, 0, -1, x1 - x0, z1 - z0, rise);
  };
  for (const jn of junctionList) {
    const [jx, jz] = jn.point;
    if (Math.abs(jx) < 552 && jz > 10 && jz < 246) continue;
    if (jn.classes.has('dirt') || jn.classes.has('mountain') || (jn.classes.has('farm') && !jn.classes.has('urban'))) continue;
    const legN = isOnRoad(jx, jz - 12), legS = isOnRoad(jx, jz + 12);
    const legE = isOnRoad(jx + 12, jz), legW = isOnRoad(jx - 12, jz);
    const wNS = Math.max(legN?.type === 'asphalt' ? legN.width : 0, legS?.type === 'asphalt' ? legS.width : 0);
    const wEW = Math.max(legE?.type === 'asphalt' ? legE.width : 0, legW?.type === 'asphalt' ? legW.width : 0);
    if (wNS < 6 || wEW < 6) continue;
    const swW = Math.max(wNS, wEW) >= 11.5 ? 2.6 : 2.15;
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const xEdge = jx + qx * (wNS * 0.5 + 0.36);
      const xCurb = jx + qx * (wNS * 0.5 + 0.62);
      const xOut = xCurb + qx * swW;
      const xSpan = jx + qx * Math.max(wNS * 0.5 + 0.62 + swW, jn.maxW * 0.5 + 0.62);
      const zEdge = jz + qz * (wEW * 0.5 + 0.36);
      const zCurb = jz + qz * (wEW * 0.5 + 0.62);
      const zOut = zCurb + qz * swW;
      const zSpan = jz + qz * Math.max(wEW * 0.5 + 0.62 + swW, jn.maxW * 0.5 + 0.62);
      const cx = (xCurb + xOut) * 0.5, cz = (zCurb + zOut) * 0.5;
      if (getTerrainHeight(cx, cz) < 0.85 || isOnRoad(cx, cz, 0.2)) continue;
      if (isOnRoad(xCurb + qx * 0.15, zCurb + qz * 0.15, 0.15)) continue;
      if (cx < -1420 && cz > -440 && cz < 460) continue;
      addRectQuad(sidewalkBuf, xCurb, xSpan, zCurb, zSpan, 0.165);
      addRectQuad(curbRedBuf, xEdge, xCurb, zEdge, zSpan, 0.165);
      addRectQuad(curbRedBuf, xEdge, xSpan, zEdge, zCurb, 0.165);
      addRectQuad(gutterBuf, xEdge - qx * 0.42, xEdge, zEdge - qz * 0.42, zSpan, 0.062);
      addRectQuad(gutterBuf, xEdge - qx * 0.42, xSpan, zEdge - qz * 0.42, zEdge, 0.062);
      const hZE0 = getTerrainHeight(xEdge, zEdge), hZE1 = getTerrainHeight(xEdge, zSpan);
      pushWallQuad(curbRedBuf, [xEdge, zEdge], [xEdge, zSpan], hZE0 + 0.052, hZE1 + 0.052, hZE0 + 0.165, hZE1 + 0.165, 0, 1, 0, 1, -qx, 0);
      const hXE0 = getTerrainHeight(xEdge, zEdge), hXE1 = getTerrainHeight(xSpan, zEdge);
      pushWallQuad(curbRedBuf, [xEdge, zEdge], [xSpan, zEdge], hXE0 + 0.052, hXE1 + 0.052, hXE0 + 0.165, hXE1 + 0.165, 0, 1, 0, 1, 0, -qz);
      cornerBoxes.push({
        x0: Math.min(xEdge, xSpan), x1: Math.max(xEdge, xSpan),
        z0: Math.min(zEdge, zSpan), z1: Math.max(zEdge, zSpan),
        raise: 0.165,
      });
    }
  }

  // Emit all terrain-clipped road apron, marking, sidewalk, curb, gutter, boardwalk & tactile meshes
  for (const [matKey, buf] of [
    ['asphalt', asphaltApronBuf],
    ['crosswalk', crosswalkBuf],
    ['roadPaint', stopBarBuf],
    ['laneArrow', laneArrowBuf],
    ['gutter', gutterBuf],
    ['curb', curbBuf],
    ['curbRed', curbRedBuf],
    ['sidewalkStrip', sidewalkBuf],
    ['boardwalk', boardwalkBuf],
    ['tactile', tactileBuf],
  ]) {
    const g = buildBufGeo(buf);
    if (g) addGeo(matKey, g);
  }

  // 6) Streetlights (preserved exact placement rules so tests & night lighting stay identical)
  const lamps = [];
  for (const road of ROAD_PATHS) {
    if (road.width < 6 || road.type === 'dirt' || road.id.startsWith('villa')) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const [x, z] = road.pts[i - 1],
        [bx, bz] = road.pts[i];
      const l = Math.hypot(bx - x, bz - z),
        dx = (bx - x) / l,
        dz = (bz - z) / l;
      const n = Math.max(1, Math.round(l / (road.walkable === false ? 72 : 26)));
      for (let k = 0; k < n; k++) {
        const along = ((k + 0.5) * l) / n;
        const side = (k + i) % 2 ? 1 : -1,
          rx = -dz * side,
          rz = dx * side;
        const px = x + dx * along + rx * (road.width / 2 + 1.55),
          pz = z + dz * along + rz * (road.width / 2 + 1.55);
        if (isOnRoad(px, pz, 0.9) || lamps.some((q) => Math.hypot(px - q.x, pz - q.z) < 13)) continue;
        if (trafficLights.some((q) => Math.hypot(px - q.x, pz - q.z) < 13)) continue;
        const base = getTerrainHeight(px, pz);
        // Keep the west-side grocery loading bay clear.
        if (px > -54 && px < -48 && pz > 96 && pz < 120) continue;
        if (base < 0.8) continue;
        const angle = Math.atan2(rx, rz);
        addGeo('darkMetal', new THREE.CylinderGeometry(0.09, 0.15, 7.25, 8), px, base + 3.5, pz);
        addGeo('brushedSteel', new THREE.CylinderGeometry(0.18, 0.27, 0.88, 8), px, base + 0.4, pz);
        addBox('darkMetal', px - rx, base + 7, pz - rz, 0.16, 0.18, 2.2, 0, angle);
        addBox('darkMetal', px - rx * 2, base + 6.96, pz - rz * 2, 0.75, 0.23, 1.24, 0, angle);
        addBox('lampGlow', px - rx * 2, base + 6.8, pz - rz * 2, 0.66, 0.14, 1.14, 0, angle);
        lamps.push({ kind: 'lamp', x: px, z: pz, lightX: px - rx * 2, lightZ: pz - rz * 2, y: base + 6.6 });
      }
    }
  }
  props.push(...lamps);

  // Fast O(1) lookup for player/NPC walking elevation on raised sidewalks & boardwalks
  function getSidewalkRaise(x, z) {
    let best = 0;
    const list = sidewalkBins.get(Math.floor(x / 100) * 1000 + Math.floor(z / 100));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const wx = x - s.ax, wz = z - s.az;
        const along = wx * s.dx + wz * s.dz;
        if (along < -0.25 || along > s.len + 0.25) continue;
        const across = (wx * -s.dz + wz * s.dx) * s.side;
        if (across >= s.inner - 0.1 && across <= s.outer + 0.15) {
          if (s.raise > best) best = s.raise;
        }
      }
    }
    for (let i = 0; i < cornerBoxes.length; i++) {
      const c = cornerBoxes[i];
      if (x >= c.x0 - 0.1 && x <= c.x1 + 0.1 && z >= c.z0 - 0.1 && z <= c.z1 + 0.1) {
        if (c.raise > best) best = c.raise;
      }
    }
    return best;
  }

  // 7) Post-World Furniture, Guardrails, STOP Signs, Bus Shelters, Signage & Boulevard Trees
  function finishStreets(scene, { isPointBlocked }) {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const makeInst = (geo, mat, items, fill) => {
      if (!items.length) return;
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, idx) => {
        fill(it, dummy, color);
        dummy.updateMatrix();
        m.setMatrixAt(idx, dummy.matrix);
        if (m.setColorAt) m.setColorAt(idx, color);
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.receiveShadow = true;
      m.castShadow = false;
      m.computeBoundingSphere();
      scene.add(m);
    };

    const guardPosts = [], guardBeams = [], guardRefs = [], chevrons = [];
    for (const path of ROAD_PATHS) {
      if (!GUARDRAIL_IDS.has(path.id)) continue;
      const half = path.width * 0.5;
      for (let i = 0; i < path.pts.length - 1; i++) {
        const [x0, z0] = path.pts[i], [x1, z1] = path.pts[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 12) continue;
        const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
        const yaw = Math.atan2(dx, dz);
        // Check sharp bend for chevron markers
        if (i > 0) {
          const [px, pz] = path.pts[i - 1];
          const pl = Math.hypot(x0 - px, z0 - pz) || 1;
          const pdx = (x0 - px) / pl, pdz = (z0 - pz) / pl;
          const dot = pdx * dx + pdz * dz;
          if (dot < 0.87) {
            const cross = pdx * dz - pdz * dx;
            const outSide = cross > 0 ? -1 : 1;
            const ox = x0 - dz * outSide * (half + 1.6);
            const oz = z0 + dx * outSide * (half + 1.6);
            const oy = getTerrainHeight(ox, oz);
            if (oy > 1.8 && !isOnRoad(ox, oz, 0.9) && !isPointBlocked(ox, oz, 0.7, oy + 0.5)) {
              chevrons.push([ox, oy, oz, Math.atan2(-(pdx + dx), -(pdz + dz))]);
            }
          }
        }
        // Step every 4.5m along drop-offs for W-beam highway guardrails
        for (let s = 8; s < len - 8; s += 4.5) {
          const cx = x0 + dx * s, cz = z0 + dz * s;
          if (nearJunctionDist(cx, cz) < 10) continue;
          const rH = getTerrainHeight(cx, cz);
          for (const side of [-1, 1]) {
            const rx = -dz * side, rz = dx * side;
            const gx = cx + rx * (half + 0.95), gz = cz + rz * (half + 0.95);
            const outH = Math.min(
              getTerrainHeight(cx + rx * (half + 8), cz + rz * (half + 8)),
              getTerrainHeight(cx + rx * (half + 16), cz + rz * (half + 16)),
              getTerrainHeight(cx + rx * (half + 26), cz + rz * (half + 26))
            );
            const oppH = getTerrainHeight(cx - rx * (half + 16), cz - rz * (half + 16));
            if (rH - outH < 0.85 || outH >= oppH + 0.6) continue;
            const gy = getTerrainHeight(gx, gz);
            if (gy < 1.5 || isOnRoad(gx, gz, 0.65) || isPointBlocked(gx, gz, 0.55, gy + 0.5)) continue;
            const hBack = getTerrainHeight(gx - dx * 2.25, gz - dz * 2.25);
            const hFwd = getTerrainHeight(gx + dx * 2.25, gz + dz * 2.25);
            const pitch = Math.atan2(hBack - hFwd, 4.5);
            guardPosts.push([gx, gy, gz, yaw, 0]);
            guardBeams.push([gx, gy, gz, yaw, pitch]);
            if (Math.round(s / 4.5) % 3 === 0) guardRefs.push([gx - rx * 0.14, gy, gz - rz * 0.14, yaw, pitch]);
          }
        }
      }
    }

    // South Point cul-de-sac outer arc guardrail (7 posts + beams + amber reflectors)
    if (pointPath && pointPath.pts.length >= 2) {
      const [px, pz] = pointPath.pts[pointPath.pts.length - 2];
      const [ex, ez] = pointPath.pts[pointPath.pts.length - 1];
      const pl = Math.hypot(ex - px, ez - pz) || 1;
      const baseA = Math.atan2((ex - px) / pl, (ez - pz) / pl);
      const R = 9.4;
      for (let k = -3; k <= 3; k++) {
        const a = baseA + k * 0.38;
        const ax = ex + Math.sin(a) * R, az = ez + Math.cos(a) * R;
        const ay = getTerrainHeight(ax, az);
        if (ay < 1.2) continue;
        const tyaw = a + Math.PI * 0.5;
        guardPosts.push([ax, ay, az, tyaw, 0]);
        guardBeams.push([ax, ay, az, tyaw, 0]);
        guardRefs.push([ax - Math.sin(a) * 0.14, ay, az - Math.cos(a) * 0.14, tyaw, 0]);
      }
    }

    const metalMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.42, metalness: 0.76 });
    const darkPostMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.52, metalness: 0.68 });
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false });
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x9c6e44, roughness: 0.82 });
    const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45, metalness: 0.25 });
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0x8b6745, roughness: 0.88 });
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x3b4943, roughness: 0.68, metalness: 0.2 });

    makeInst(new THREE.BoxGeometry(0.14, 1.05, 0.14), darkPostMat, guardPosts, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.42, it[2]); d.rotation.order = 'YXZ'; d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0x64748b);
    });
    makeInst(new THREE.BoxGeometry(0.12, 0.34, 4.65), metalMat, guardBeams, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.72, it[2]); d.rotation.order = 'YXZ'; d.rotation.set(it[4] || 0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0xd1d5db);
    });
    makeInst(new THREE.BoxGeometry(0.08, 0.12, 0.18), reflectorMat, guardRefs, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.76, it[2]); d.rotation.order = 'YXZ'; d.rotation.set(it[4] || 0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0xfbbf24);
    });
    makeInst(new THREE.BoxGeometry(0.14, 1.65, 0.14), darkPostMat, chevrons, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.75, it[2]); d.rotation.order = 'YXZ'; d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0x374151);
    });
    makeInst(new THREE.BoxGeometry(0.68, 0.86, 0.08), chevronMat, chevrons, (it, d, c) => {
      d.position.set(it[0], it[1] + 1.45, it[2]); d.rotation.order = 'YXZ'; d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0xfacc15);
    });

    // STOP Signs (octagonal red plate with canvas STOP texture!)
    const validStops = stopSigns.filter((s) => {
      const y = getTerrainHeight(s.x, s.z);
      return y > 1.0 && !isOnRoad(s.x, s.z, 0.85) && !isPointBlocked(s.x, s.z, 0.55, y + 0.5);
    });
    makeInst(new THREE.CylinderGeometry(0.055, 0.065, 2.8, 6), metalMat, validStops, (s, d, c) => {
      d.position.set(s.x, getTerrainHeight(s.x, s.z) + 1.3, s.z); d.rotation.set(0, s.angle, 0); d.scale.set(1, 1, 1); c.setHex(0xcbd5e1);
    });
    const stopTex = makeStopSignTex();
    const stopFaceMat = stopTex
      ? new THREE.MeshBasicMaterial({ map: stopTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, toneMapped: false })
      : new THREE.MeshBasicMaterial({ color: 0xc81e1e, side: THREE.DoubleSide });
    const stopGeo = new THREE.PlaneGeometry(0.86, 0.86);
    makeInst(stopGeo, stopFaceMat, validStops, (s, d, c) => {
      d.position.set(s.x + Math.sin(s.angle) * 0.08, getTerrainHeight(s.x, s.z) + 2.65, s.z + Math.cos(s.angle) * 0.08); d.rotation.set(0, s.angle, 0); d.scale.set(1, 1, 1); c.setHex(0xffffff);
    });

    // Boardwalk ocean-edge wooden bollards & coastal benches
    const bollards = [], benches = [], trashCans = [], hydrants = [], palmItems = [], oakItems = [];
    for (let i = 0; i < boardwalkEdges.length; i++) {
      const e = boardwalkEdges[i];
      const bx = (e.ax + e.bx) * 0.5 + e.rx * (e.bwOut - 0.25);
      const bz = (e.az + e.bz) * 0.5 + e.rz * (e.bwOut - 0.25);
      const by = getTerrainHeight(bx, bz);
      if (by > 0.8 && !isOnRoad(bx, bz, 1.0) && !isPointBlocked(bx, bz, 0.6, by + 0.5)) {
        bollards.push([bx, by + 0.24, bz]);
      }
      if (i % 5 === 2) {
        const mx = (e.ax + e.bx) * 0.5 + e.rx * (e.bwMid + 0.75);
        const mz = (e.az + e.bz) * 0.5 + e.rz * (e.bwMid + 0.75);
        const my = getTerrainHeight(mx, mz);
        if (my > 0.9 && !isOnRoad(mx, mz, 1.3) && !isPointBlocked(mx, mz, 1.2, my + 0.5)) {
          benches.push([mx, my + 0.24, mz, Math.atan2(e.rx, e.rz)]);
        }
      }
    }

    // Sidewalk benches, trash cans, fire hydrants & boulevard palms/shade trees (outer districts)
    for (const sp of boulevardSpots) {
      if (nearJunctionDist(sp.x, sp.z) < 16) continue;
      // Fire hydrants near curb
      if (sp.idx % 7 === 0) {
        const hx = sp.x + sp.rx * (sp.cOut + 0.35), hz = sp.z + sp.rz * (sp.cOut + 0.35);
        const hy = getTerrainHeight(hx, hz);
        if (hy > 1.0 && !isOnRoad(hx, hz, 0.6) && !isPointBlocked(hx, hz, 0.6, hy + 0.5)) {
          hydrants.push([hx, hy + 0.16, hz]);
        }
      }
      // Benches & trash cans on main outer avenues
      if (sp.idx % 9 === 3) {
        const bx = sp.x + sp.rx * (sp.swOut - 0.68), bz = sp.z + sp.rz * (sp.swOut - 0.68);
        const by = getTerrainHeight(bx, bz);
        if (by > 1.0 && !isOnRoad(bx, bz, 1.4) && !isPointBlocked(bx, bz, 1.3, by + 0.5)) {
          benches.push([bx, by + 0.165, bz, Math.atan2(-sp.rx, -sp.rz)]);
          const tx = bx + sp.dx * 1.9, tz = bz + sp.dz * 1.9;
          const ty = getTerrainHeight(tx, tz);
          if (ty > 1.0 && !isOnRoad(tx, tz, 1.2) && !isPointBlocked(tx, tz, 0.8, ty + 0.5)) {
            trashCans.push([tx, ty + 0.165, tz]);
          }
        }
      }
      // Street palm trees & shade oaks along parkway edge OUTSIDE sidewalk
      if (sp.idx % 2 === 0 && (sp.cls === 'boulevard' || sp.pathId === 'shore' || sp.pathId === 'south' || sp.pathId === 'east_link' || sp.pathId === 'cross')) {
        const tx = sp.x + sp.rx * (sp.swOut + 1.95), tz = sp.z + sp.rz * (sp.swOut + 1.95);
        const ty = getTerrainHeight(tx, tz);
        if (ty > 1.2 && !isOnRoad(tx, tz, 3.4) && !isPointBlocked(tx, tz, 1.8, ty + 1.0)) {
          const nearOld = Math.abs(tx) < 580 && Math.abs(tz) < 280;
          if (!nearOld) {
            if (sp.pathId === 'shore' || sp.cls === 'boulevard' || sp.idx % 4 === 0) {
              palmItems.push([tx, ty - 0.15, tz, 0.92 + (sp.idx % 5) * 0.08, (sp.idx * 1.7) % 6.28]);
            } else {
              oakItems.push([tx, ty - 0.15, tz, 0.78 + (sp.idx % 4) * 0.08, (sp.idx * 2.1) % 6.28]);
            }
          }
        }
      }
    }

    makeInst(new THREE.CylinderGeometry(0.14, 0.16, 1.02, 7), bollardMat, bollards, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.45, it[2]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.setHex(0xffffff);
    });
    makeInst(new THREE.BoxGeometry(1.9, 0.16, 0.56), benchWoodMat, benches, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.46, it[2]); d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0xffffff);
    });
    makeInst(new THREE.BoxGeometry(1.9, 0.46, 0.12), benchWoodMat, benches, (it, d, c) => {
      d.position.set(it[0] - Math.sin(it[3]) * 0.24, it[1] + 0.76, it[2] - Math.cos(it[3]) * 0.24);
      d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0x8c623d);
    });
    makeInst(new THREE.BoxGeometry(1.6, 0.44, 0.48), darkPostMat, benches, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.22, it[2]); d.rotation.set(0, it[3], 0); d.scale.set(1, 1, 1); c.setHex(0x374151);
    });
    makeInst(new THREE.CylinderGeometry(0.32, 0.28, 0.94, 8), trashMat, trashCans, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.47, it[2]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.setHex(0xffffff);
    });
    makeInst(new THREE.CylinderGeometry(0.14, 0.18, 0.86, 8), hydrantMat, hydrants, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.43, it[2]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.setHex(0xffffff);
    });
    makeInst(new THREE.SphereGeometry(0.15, 7, 5), hydrantMat, hydrants, (it, d, c) => {
      d.position.set(it[0], it[1] + 0.86, it[2]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.setHex(0xe11d48);
    });

    // Boulevard street palms (trunk + arched crown)
    if (palmItems.length) {
      const pTrunkMat = new THREE.MeshStandardMaterial({ color: 0x624835, roughness: 0.92 });
      const pFrondMat = new THREE.MeshStandardMaterial({ color: 0x4b9342, roughness: 0.82, side: THREE.DoubleSide });
      const tGeo = new THREE.CylinderGeometry(0.17, 0.31, 7.6, 7);
      tGeo.translate(0, 3.8, 0);
      makeInst(tGeo, pTrunkMat, palmItems, (it, d, c) => {
        d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0); c.setHex(0xf2e4d2);
      });
      const fronds = [];
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4, verts = [];
        const leaf = (k, s) => {
          const t = k / 4, len = j % 2 ? 3.2 : 2.6;
          return [s * 0.48 * Math.sin(t * Math.PI), t * (j % 2 ? 2.5 : 3.6) - t * t * 3.6, t * len];
        };
        for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
          verts.push(...leaf(k, 0), ...leaf(k + 1, 0), ...leaf(k, s), ...leaf(k + 1, 0), ...leaf(k + 1, s), ...leaf(k, s));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.rotateY(a); g.translate(0, 7.4, 0); g.computeVertexNormals();
        fronds.push(g);
      }
      makeInst(mergeGeometries(fronds, false), pFrondMat, palmItems, (it, d, c) => {
        d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0); c.setHex(0xffffff);
      });
    }

    // Boulevard street oaks
    if (oakItems.length) {
      const oTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4433, roughness: 0.92 });
      const oLeafMat = new THREE.MeshStandardMaterial({ color: 0x3f6532, roughness: 0.88 });
      const tGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.4, 6);
      tGeo.translate(0, 1.7, 0);
      makeInst(tGeo, oTrunkMat, oakItems, (it, d, c) => {
        d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0); c.setHex(0xffffff);
      });
      const canopy = new THREE.DodecahedronGeometry(2.3, 0);
      canopy.scale(1.15, 0.78, 1.05); canopy.translate(0, 4.4, 0);
      makeInst(canopy, oLeafMat, oakItems, (it, d, c) => {
        d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0); c.setHex(0xffffff);
      });
    }

    // Outer District Bus Shelters (visual only — NOT pushed to world.props so life.js downtown seats stay untouched)
    const shelterSpecs = [
      [-1538, 22, Math.PI * 0.5], [-1040, 268, 0], [-680, 92, Math.PI * 0.5],
      [638, 10, Math.PI * 0.5], [900, 174, 0], [1358, 14, Math.PI * 0.5],
      [1180, 748, 0], [-516, 434, Math.PI * 0.5], [-516, 794, Math.PI * 0.5],
      [-790, -342, 0], [-1310, -714, 0], [888, 1088, 0],
    ];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.36, roughness: 0.15, metalness: 0.4 });
    const accentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    for (const [sx, sz, rot] of shelterSpecs) {
      const sy = getTerrainHeight(sx, sz);
      if (sy < 1.0 || isOnRoad(sx, sz, 1.1) || isPointBlocked(sx, sz, 1.6, sy + 0.5)) continue;
      const g = new THREE.Group();
      g.position.set(sx, sy + 0.16, sz);
      g.rotation.y = rot;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 2.4), roofMat);
      roof.position.set(0, 2.95, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.12, 0.08), accentMat);
      stripe.position.set(0, 2.95, 1.2);
      const back = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.5, 0.1), glassMat);
      back.position.set(0, 1.6, -0.95);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.55), benchWoodMat);
      seat.position.set(0, 0.52, -0.45);
      g.add(roof, stripe, back, seat);
      for (const px of [-2.3, 2.3]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.95, 0.14), roofMat);
        post.position.set(px, 1.48, -0.95);
        g.add(post);
      }
      scene.add(g);
    }

    // Green California Highway Wayfinding Signs at major junctions
    const hwSigns = [
      ['SUNSET BEACH', 'WESTSIDE / PIER', '← EXIT 1A  •  COAST HWY', -545, 72, Math.PI * 0.5],
      ['HILLCREST', 'NORTH COVE RESORT', '↑ 1.2 KM  •  SCENIC RIDGE', -805, -432, 0],
      ['BIG ECHO AIRPORT', 'FARM VALLEY', '→ 0.6 KM  •  EAST HWY', 636, -16, -Math.PI * 0.5],
      ['SOUTH HARBOR', 'SOUTH POINT LIGHT', '↓ 0.9 KM  •  PORT BLVD', -542, 955, Math.PI * 0.5],
      ['EASTSIDE', 'DOWNTOWN / MARINA', '← 0.5 KM  •  OCEAN BLVD', 545, 48, -Math.PI * 0.5],
    ];
    for (const [l1, l2, sub, hx, hz, ang] of hwSigns) {
      const hy = getTerrainHeight(hx, hz);
      if (hy < 1.2 || isOnRoad(hx, hz, 1.0) || isPointBlocked(hx, hz, 1.2, hy + 0.5)) continue;
      const sMesh = makeHighwaySignMesh(l1, l2, sub, hx, hy, hz, ang);
      if (sMesh) scene.add(sMesh);
    }
  }

  return { lamps, getSidewalkRaise, finishStreets };
}
