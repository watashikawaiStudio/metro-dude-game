import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// =========================================================================
// BIG ECHO ISLAND — PURPOSE-BASED BUILDING & OBJECT SAMPLE CATALOG
// 31 Architectural Building Samples + 23 Urban/Maritime/Natural Object Samples
// Compiled once into multi-material local BufferGeometries and rendered via
// spatially-chunked InstancedMesh for crisp PBR textures at 60 FPS!
// =========================================================================

function normSampleGeo(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
  }
  return g;
}

function scaleBoxUV(g, sx, sy, sz, tile) {
  const uv = g.attributes.uv;
  const n = g.attributes.normal;
  const p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    if (ny > 0.5) uv.setXY(i, (p.getX(i) + sx * 0.5) * tile, (p.getZ(i) + sz * 0.5) * tile);
    else if (nx > 0.5) uv.setXY(i, (p.getZ(i) + sz * 0.5) * tile, (p.getY(i) + sy * 0.5) * tile);
    else uv.setXY(i, (p.getX(i) + sx * 0.5) * tile, (p.getY(i) + sy * 0.5) * tile);
  }
  uv.needsUpdate = true;
}

function makePartBuilder() {
  const buckets = new Map();
  const push = (matKey, geo, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0) => {
    const g = normSampleGeo(geo);
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    if (tx || ty || tz) g.translate(tx, ty, tz);
    if (!buckets.has(matKey)) buckets.set(matKey, []);
    buckets.get(matKey).push(g);
  };

  const api = {
    box(mat, cx, cy, cz, sx, sy, sz, uvScale = 0.08, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      if (uvScale > 0) scaleBoxUV(g, sx, sy, sz, uvScale);
      push(mat, g, cx, cy, cz, rx, ry, rz);
    },
    // Box specified by bottomY rather than centerY for clean architectural stacking
    b(mat, cx, bottomY, cz, sx, sy, sz, uvScale = 0.08, rx = 0, ry = 0, rz = 0) {
      api.box(mat, cx, bottomY + sy * 0.5, cz, sx, sy, sz, uvScale, rx, ry, rz);
    },
    cyl(mat, rTop, rBot, h, segs, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
      push(mat, g, cx, cy, cz, rx, ry, rz);
    },
    cone(mat, r, h, segs, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.ConeGeometry(r, h, segs);
      push(mat, g, cx, cy, cz, rx, ry, rz);
    },
    sphere(mat, r, cx, cy, cz, segs = 8) {
      const g = new THREE.SphereGeometry(r, segs, Math.max(5, Math.floor(segs * 0.75)));
      push(mat, g, cx, cy, cz);
    },
    dome(mat, r, cx, bottomY, cz, segs = 12) {
      const g = new THREE.SphereGeometry(r, segs, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      push(mat, g, cx, bottomY, cz);
    },
    hip(mat, cx, bottomY, cz, bw, bd, ridgeH) {
      const maxDim = Math.max(bw, bd);
      const g = new THREE.ConeGeometry(maxDim * 0.72, ridgeH, 4);
      g.rotateY(Math.PI * 0.25);
      g.scale(bw / maxDim, 1, bd / maxDim);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (bw * 0.14), uv.getY(i) * (bd * 0.14));
      push(mat, g, cx, bottomY + ridgeH * 0.5, cz);
    },
    gable(wallMat, roofMat, cx, bottomY, cz, bw, bd, rise, alongZ = true) {
      const span = alongZ ? bw : bd;
      const run = alongZ ? bd : bw;
      const shape = new THREE.Shape();
      shape.moveTo(-span * 0.5, 0);
      shape.lineTo(0, rise);
      shape.lineTo(span * 0.5, 0);
      shape.closePath();
      const eg = new THREE.ExtrudeGeometry(shape, { depth: run, bevelEnabled: false });
      eg.translate(0, 0, -run * 0.5);
      if (!alongZ) eg.rotateY(Math.PI * 0.5);
      const uv = eg.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.08, uv.getY(i) * 0.08);
      push(wallMat, eg, cx, bottomY, cz);

      const slope = Math.atan2(rise, span * 0.5);
      const panelW = Math.hypot(span * 0.5, rise) + 0.85;
      for (const side of [-1, 1]) {
        if (alongZ) {
          api.box(roofMat, cx + side * span * 0.25, bottomY + rise * 0.5 + 0.06, cz, panelW, 0.24, run + 1.0, 0.14, 0, 0, -side * slope);
        } else {
          api.box(roofMat, cx, bottomY + rise * 0.5 + 0.06, cz + side * span * 0.25, run + 1.0, 0.24, panelW, 0.14, side * slope, 0, 0);
        }
      }
      // Ridge cap
      if (alongZ) api.box(roofMat, cx, bottomY + rise + 0.12, cz, 0.42, 0.26, run + 1.0, 0.14);
      else api.box(roofMat, cx, bottomY + rise + 0.12, cz, run + 1.0, 0.26, 0.42, 0.14);
    },
    // Curved barrel/Quonset vault roof (for Greenhouses, Hangars, Harbor Terminal)
    arch(mat, cx, bottomY, cz, bw, bd, archH, segs = 10, alongZ = true) {
      const span = alongZ ? bw : bd;
      const run = alongZ ? bd : bw;
      const shape = new THREE.Shape();
      for (let i = 0; i <= segs; i++) {
        const a = Math.PI - (i / segs) * Math.PI;
        const x = Math.cos(a) * (span * 0.5);
        const y = Math.sin(a) * archH;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const eg = new THREE.ExtrudeGeometry(shape, { depth: run, bevelEnabled: false });
      eg.translate(0, 0, -run * 0.5);
      if (!alongZ) eg.rotateY(Math.PI * 0.5);
      const uv = eg.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.12, uv.getY(i) * 0.12);
      push(mat, eg, cx, bottomY, cz);
    },
    hvac(cx, bottomY, cz) {
      api.b('concrete', cx, bottomY, cz, 2.8, 1.25, 2.3, 0.16);
      api.b('darkMetal', cx, bottomY + 0.22, cz + 1.18, 2.3, 0.78, 0.08, 0);
      api.b('brushedSteel', cx + 1.75, bottomY, cz, 0.85, 0.42, 0.45, 0);
    },
    win(cx, cy, cz, w, h, faceZ = true, dir = 1) {
      if (faceZ) {
        api.box('limestoneTrim', cx, cy, cz, w + 0.34, h + 0.28, 0.22, 0.1);
        api.box('storeGlass', cx, cy, cz + dir * 0.10, w, h, 0.1, 0);
        api.box('white', cx, cy, cz + dir * 0.16, 0.09, h, 0.06, 0);
        api.box('limestoneTrim', cx, cy - h * 0.5 - 0.12, cz + dir * 0.16, w + 0.46, 0.16, 0.32, 0.1);
      } else {
        api.box('limestoneTrim', cx, cy, cz, 0.22, h + 0.28, w + 0.34, 0.1);
        api.box('storeGlass', cx + dir * 0.10, cy, cz, 0.1, h, w, 0);
        api.box('white', cx + dir * 0.16, cy, cz, 0.06, h, 0.09, 0);
        api.box('limestoneTrim', cx + dir * 0.16, cy - h * 0.5 - 0.12, cz, 0.32, 0.16, w + 0.46, 0.1);
      }
    },
    compile() {
      const layers = new Map();
      for (const [matKey, list] of buckets.entries()) {
        if (!list.length) continue;
        const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
        if (merged) layers.set(matKey, merged);
      }
      return layers;
    },
  };
  return api;
}

function defSample(spec, buildFn) {
  const b = makePartBuilder();
  buildFn(b);
  return {
    ...spec,
    layers: b.compile(),
  };
}

// =========================================================================
// 1. BUILDING SAMPLE CATALOG (31 Purpose-Based Architectural Archetypes)
//    Local +Z is the front / street-facing facade. y = 0 is terrain grade.
//    Foundations sink -1.6m (-5.5m for hillside_villa) so nothing floats!
// =========================================================================
export const BUILDING_SAMPLES = {
  // --- RESIDENTIAL LOW-RISE (주거 저층) ---
  house_1story: defSample(
    { id: 'house_1story', category: 'residential', label: '단층 주택', w: 16, d: 14, h: 6.2, mapColor: '#e2c39d', tintMat: 'stuccoWarm' },
    (a) => {
      // Main ranch body + deep foundation plinth
      a.b('concrete', 0, -1.6, 0, 16.4, 1.8, 12.2, 0.12);
      a.b('stuccoWarm', 0, 0.0, -0.5, 16, 3.9, 11.4, 0.08);
      a.hip('terracotta', 0, 3.85, -0.5, 17.2, 12.6, 2.45);
      // Brick chimney
      a.b('redBrick', -5.2, 3.8, -2.8, 1.25, 2.8, 1.25, 0.16);
      a.b('limestoneTrim', -5.2, 6.55, -2.8, 1.48, 0.22, 1.48, 0.1);
      // Attached 2-car garage wing (+X, +Z)
      a.b('stuccoWarm', 4.3, -1.4, 5.1, 7.2, 4.9, 4.4, 0.08);
      a.gable('stuccoWarm', 'terracotta', 4.3, 3.45, 5.1, 7.2, 4.4, 1.55, true);
      a.b('limestoneTrim', 4.3, 0.05, 7.34, 5.8, 2.65, 0.16, 0.12);
      for (let i = 1; i <= 3; i++) a.b('roofGray', 4.3, 0.05 + i * 0.65, 7.42, 5.7, 0.06, 0.06, 0);
      a.b('storeGlass', 4.3, 2.15, 7.42, 5.2, 0.36, 0.06, 0);
      // Covered entry porch (-X, +Z)
      a.b('limestoneTrim', -3.6, -0.4, 6.2, 7.6, 0.55, 2.4, 0.12);
      a.b('terracotta', -3.6, 3.05, 6.2, 7.8, 0.24, 2.6, 0.14, 0.14);
      for (const px of [-7.0, -3.6, -0.3]) a.b('limestoneTrim', px, 0.15, 7.2, 0.28, 3.0, 0.28, 0.1);
      // Front door, porch lamp, windows & shutters
      a.b('wood', -2.0, 0.15, 5.24, 1.45, 2.45, 0.18, 0.14);
      a.b('lampGlow', -0.95, 2.05, 5.34, 0.24, 0.42, 0.2, 0);
      a.win(-5.4, 1.95, 5.24, 2.8, 1.65, true, 1);
      a.win(-4.2, 1.95, -6.24, 3.2, 1.65, true, -1);
      a.win(4.2, 1.95, -6.24, 3.2, 1.65, true, -1);
      a.win(-8.04, 1.95, -0.5, 2.8, 1.65, false, -1);
      a.win(8.04, 1.95, -1.5, 2.8, 1.65, false, 1);
    }
  ),

  house_2story: defSample(
    { id: 'house_2story', category: 'residential', label: '2층 주택', w: 17, d: 15, h: 10.2, mapColor: '#e2c39d', tintMat: 'stuccoWarm' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 17.4, 1.8, 13.8, 0.12);
      // Ground floor mass
      a.b('stuccoWarm', 0, 0.0, -0.3, 16.8, 3.8, 12.6, 0.08);
      // Upper 2nd floor stepped volume
      a.b('stuccoWarm', -0.8, 3.7, -0.8, 14.8, 3.7, 11.2, 0.08);
      a.b('limestoneTrim', 0, 3.65, -0.3, 17.3, 0.26, 13.1, 0.12);
      a.hip('terracotta', -0.8, 7.35, -0.8, 16.2, 12.4, 2.65);
      // Attached garage + terrace roof
      a.b('stuccoWarm', 4.6, -1.4, 5.4, 7.2, 5.1, 4.6, 0.08);
      a.b('limestoneTrim', 4.6, 3.65, 5.4, 7.6, 0.26, 5.0, 0.12);
      a.b('limestoneTrim', 4.6, 0.05, 7.72, 5.8, 2.65, 0.16, 0.12);
      for (let i = 1; i <= 3; i++) a.b('roofGray', 4.6, 0.05 + i * 0.65, 7.80, 5.7, 0.06, 0.06, 0);
      // 2nd floor sunny balcony above garage & front porch
      a.b('darkMetal', 4.6, 4.82, 7.65, 7.0, 0.08, 0.09, 0);
      for (let bx = 1.3; bx <= 7.9; bx += 0.95) a.b('darkMetal', bx, 3.9, 7.65, 0.07, 0.95, 0.07, 0);
      a.b('darkMetal', 8.05, 4.82, 5.4, 0.09, 0.08, 4.5, 0);
      // Entry portico & arched wood door
      a.b('limestoneTrim', -3.6, -0.3, 6.7, 6.2, 0.45, 2.2, 0.12);
      a.b('terracotta', -3.6, 3.35, 6.7, 6.5, 0.26, 2.5, 0.14, 0.14);
      for (const px of [-6.3, -0.9]) a.b('limestoneTrim', px, 0.15, 7.55, 0.34, 3.25, 0.34, 0.1);
      a.b('wood', -3.6, 0.15, 6.02, 1.65, 2.6, 0.18, 0.14);
      a.b('lampGlow', -2.35, 2.15, 6.12, 0.24, 0.42, 0.2, 0);
      // 1st & 2nd floor windows
      a.win(-6.2, 1.9, 6.02, 2.4, 1.6, true, 1);
      a.win(-4.8, 5.55, 4.82, 2.9, 1.75, true, 1);
      a.win(2.8, 5.55, 4.82, 3.2, 1.85, true, 1);
      for (const fy of [1.9, 5.55]) {
        a.win(-4.0, fy, -6.44, 3.0, 1.65, true, -1);
        a.win(3.6, fy, -6.44, 3.0, 1.65, true, -1);
      }
      a.win(-8.42, 1.9, 0, 3.0, 1.65, false, -1);
      a.win(8.42, 1.9, -1.5, 3.0, 1.65, false, 1);
    }
  ),

  apt_low: defSample(
    { id: 'apt_low', category: 'residential', label: '저층 아파트 (2~3층)', w: 24, d: 16, h: 12.6, mapColor: '#deb78a', tintMat: 'spanishVilla' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 24.4, 1.8, 16.4, 0.12);
      // Ground stucco base with shaded central entry lobby
      a.b('stuccoWarm', 0, 0.0, 0, 24, 3.6, 15.6, 0.08);
      a.b('limestoneTrim', 0, 3.55, 0, 24.5, 0.28, 16.1, 0.12);
      // 2 upper apartment floors using Spanish Villa emissive facade!
      a.b('spanishVilla', 0, 3.8, 0, 23.6, 7.0, 15.2, 0.055);
      a.b('limestoneTrim', 0, 7.25, 0, 24.1, 0.22, 15.7, 0.12);
      a.b('limestoneTrim', 0, 10.75, 0, 24.6, 0.34, 16.2, 0.12);
      a.hip('terracotta', 0, 11.05, 0, 25.0, 16.6, 2.35);
      // Repeating balconies across 2nd & 3rd floors on front & rear
      for (const face of [-1, 1]) {
        const bz = face * 8.15;
        for (const bx of [-7.5, 0, 7.5]) {
          for (const fy of [3.75, 7.2]) {
            a.b('limestoneTrim', bx, fy, bz, 5.2, 0.22, 1.35, 0.12);
            a.b('darkMetal', bx, fy + 1.05, bz + face * 0.62, 5.2, 0.08, 0.08, 0);
            for (const rx of [-2.4, -1.2, 0, 1.2, 2.4]) a.b('darkMetal', bx + rx, fy + 0.22, bz + face * 0.62, 0.06, 0.85, 0.06, 0);
          }
        }
      }
      // Ground entry arcade & storefront glass lobby
      a.b('storeGlass', 0, 0.2, 7.82, 4.4, 2.9, 0.14, 0);
      a.b('terracotta', 0, 3.1, 8.6, 5.4, 0.24, 1.8, 0.14, 0.15);
      for (const px of [-2.4, 2.4]) a.b('limestoneTrim', px, 0.0, 9.3, 0.36, 3.2, 0.36, 0.1);
      for (const wx of [-8.2, 8.2]) a.win(wx, 1.85, 7.82, 4.2, 1.8, true, 1);
    }
  ),

  hillside_villa: defSample(
    { id: 'hillside_villa', category: 'residential', label: '해안·고지대 전망 빌라', w: 18, d: 16, h: 10.6, mapColor: '#e2c39d', tintMat: 'stuccoWarm' },
    (a) => {
      // Deep -5.5m terraced stone retaining plinth for steep coastal/mountain hillsides!
      a.b('civicStone', 0, -5.5, 0, 18.4, 5.7, 15.6, 0.10);
      a.b('stuccoWarm', 0, 0.1, -1.2, 17.6, 3.8, 12.0, 0.08);
      a.b('stuccoWarm', -1.2, 3.8, -1.8, 14.6, 3.6, 10.2, 0.08);
      // Wide cantilevered scenic viewing deck (+Z ocean-facing)
      a.b('limestoneTrim', 0, 0.0, 5.8, 18.0, 0.35, 3.8, 0.12);
      a.b('glassBlue', 0, 0.35, 7.55, 17.6, 1.05, 0.12, 0);
      // Panoramic floor-to-ceiling ocean glass on both stories
      a.b('storeGlass', 0, 0.45, 4.84, 14.2, 3.05, 0.14, 0);
      a.b('storeGlass', -1.2, 4.15, 3.34, 12.0, 2.95, 0.14, 0);
      // Contemporary sloped timber-trimmed roof + pergola terrace
      a.b('roofShingle', -1.2, 7.4, -1.5, 16.4, 0.42, 12.2, 0.14, 0.07);
      a.b('limestoneTrim', 4.6, 3.75, 4.8, 7.4, 0.28, 3.2, 0.12);
      for (let i = 0; i < 6; i++) a.b('wood', 1.5 + i * 1.25, 6.8, 4.8, 0.18, 0.24, 3.4, 0.16);
      for (const px of [1.4, 7.8]) a.b('darkMetal', px, 3.9, 6.2, 0.18, 3.0, 0.18, 0);
    }
  ),

  // --- COMMERCIAL 1-3F (상업) ---
  shop_1story: defSample(
    { id: 'shop_1story', category: 'commercial', label: '1층 상가', w: 22, d: 15, h: 6.2, mapColor: '#d68a7a', tintMat: 'stuccoWarm' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 22.4, 1.8, 15.4, 0.12);
      a.b('stuccoWarm', 0, 0.0, 0, 22, 5.2, 14.8, 0.08);
      a.b('limestoneTrim', 0, 5.15, 0, 22.6, 0.42, 15.4, 0.12);
      // Stepped California parapet crown on front
      a.b('stuccoWarm', 0, 5.2, 7.15, 14.0, 1.05, 0.6, 0.08);
      a.b('limestoneTrim', 0, 6.22, 7.15, 14.4, 0.22, 0.78, 0.12);
      // Retail storefront facade + striped awning + dark signage bar
      a.b('retail', 0, 0.15, 7.42, 20.4, 3.85, 0.16, 0.055);
      a.b('dinerRed', 0, 3.95, 8.25, 20.8, 0.24, 1.9, 0.1, 0.26);
      a.b('darkMetal', 0, 4.55, 7.52, 13.6, 0.95, 0.24, 0);
      a.b('neonGold', 0, 4.95, 7.66, 12.8, 0.14, 0.06, 0);
      a.hvac(-5.0, 5.5, -2.0);
      a.hvac(5.2, 5.5, -2.0);
    }
  ),

  retail_mixed: defSample(
    { id: 'retail_mixed', category: 'commercial', label: '리테일 복합상가 (2~3층)', w: 24, d: 17, h: 12.2, mapColor: '#d68a7a', tintMat: 'coralDeco' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 24.4, 1.8, 17.4, 0.12);
      // Ground retail arcade
      a.b('stuccoWarm', 0, 0.0, 0, 24, 4.3, 16.6, 0.08);
      a.b('retail', 0, 0.15, 8.34, 22.6, 3.8, 0.16, 0.05);
      a.b('stuccoMint', 0, 4.0, 9.2, 23.2, 0.26, 2.0, 0.1, 0.22);
      a.b('limestoneTrim', 0, 4.25, 0, 24.6, 0.34, 17.2, 0.12);
      // 2 upper mixed-use floors
      a.b('coralDeco', 0, 4.55, 0, 23.6, 7.2, 16.2, 0.052);
      a.b('limestoneTrim', 0, 11.7, 0, 24.4, 0.45, 17.0, 0.12);
      for (const sx of [-11.5, 11.5]) a.b('limestoneTrim', sx, 4.55, 8.15, 0.55, 7.2, 0.45, 0.1);
      for (const bx of [-6.8, 6.8]) {
        a.b('limestoneTrim', bx, 7.9, 8.55, 4.8, 0.22, 1.1, 0.1);
        a.b('darkMetal', bx, 8.85, 9.05, 4.8, 0.08, 0.08, 0);
      }
      a.hvac(-5, 12.1, -2);
      a.hvac(5, 12.1, 1);
    }
  ),

  motel: defSample(
    { id: 'motel', category: 'commercial', label: '해안 모텔', w: 34, d: 16, h: 9.8, mapColor: '#d98f75', tintMat: 'motelFacade' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 34.4, 1.8, 16.4, 0.12);
      a.b('motelFacade', 0, 0.0, -0.8, 33.6, 7.4, 13.4, 0.055);
      // Pitched coastal shingle roof + fascia
      a.hip('roofShingle', 0, 7.35, -0.8, 35.0, 14.8, 2.15);
      // Classic 2nd-floor exterior concrete gallery walkway + columns + metal railing
      a.b('concrete', 0, 3.6, 7.0, 33.8, 0.32, 2.6, 0.12);
      a.b('darkMetal', 0, 4.85, 8.22, 33.6, 0.09, 0.09, 0);
      for (let x = -16; x <= 16; x += 2.0) a.b('darkMetal', x, 3.9, 8.22, 0.07, 0.96, 0.07, 0);
      for (let x = -15.5; x <= 15.5; x += 5.16) a.b('limestoneTrim', x, 0.0, 8.05, 0.32, 7.4, 0.32, 0.1);
      // Exterior end stairs on left (-X)
      for (let s = 0; s < 10; s++) a.b('concrete', -15.4 + s * 0.48, s * 0.36, 9.1, 0.52, 0.24, 1.6, 0.12);
      // Iconic retro rooftop MOTEL neon sign frame!
      a.b('darkMetal', 10.5, 7.4, 6.2, 0.24, 3.2, 0.24, 0);
      a.b('darkMetal', 14.8, 7.4, 6.2, 0.24, 3.2, 0.24, 0);
      a.b('dinerRed', 12.65, 8.8, 6.2, 5.4, 1.65, 0.42, 0);
      a.b('neonOrange', 12.65, 9.55, 6.45, 4.8, 0.26, 0.08, 0);
      a.b('neonGold', 12.65, 9.0, 6.45, 4.2, 0.22, 0.08, 0);
    }
  ),

  gas_station: defSample(
    { id: 'gas_station', category: 'commercial', label: '주유소 · 편의점', w: 26, d: 24, h: 6.8, mapColor: '#d68a7a' },
    (a) => {
      // Forecourt concrete pad
      a.b('concrete', 0, -1.2, 0, 26.2, 1.32, 24.2, 0.1);
      // Back convenience store (-Z)
      a.b('stuccoWarm', 0, 0.1, -7.2, 19.0, 4.5, 8.4, 0.08);
      a.b('retail', 0, 0.2, -2.96, 17.2, 3.4, 0.14, 0.055);
      a.b('corrugatedBlue', 0, 4.2, -7.2, 19.6, 0.72, 9.0, 0.1);
      a.b('neonCyan', 0, 4.55, -2.65, 19.2, 0.18, 0.08, 0);
      // Tall illuminated fuel canopy (+Z)
      a.b('white', 0, 5.3, 4.8, 22.0, 1.15, 11.4, 0.08);
      a.b('dinerRed', 0, 5.32, 10.55, 22.1, 0.45, 0.12, 0);
      a.b('dinerRed', 0, 5.32, -0.95, 22.1, 0.45, 0.12, 0);
      a.b('ceilingLight', 0, 5.22, 4.8, 18.0, 0.08, 7.8, 0);
      for (const px of [-7.5, 0, 7.5]) {
        a.b('concrete', px, 0.1, 4.8, 0.72, 5.25, 0.72, 0.12);
        // Fuel pump island + dual dispensers + yellow safety bollards
        a.b('limestoneTrim', px, 0.1, 4.8, 1.45, 0.28, 7.6, 0.12);
        for (const pz of [2.5, 7.1]) {
          a.b('darkMetal', px, 0.35, pz, 0.95, 1.85, 0.65, 0);
          a.b('neonCyan', px, 1.45, pz + 0.35, 0.65, 0.42, 0.06, 0);
        }
        for (const bz of [0.85, 8.75]) a.cyl('bunGold', 0.12, 0.12, 1.1, 6, px, 0.65, bz);
      }
    }
  ),

  // --- OFFICE / URBAN MID-RISE 3-6F (업무/도시) ---
  office_mid: defSample(
    { id: 'office_mid', category: 'office', label: '오피스 (3~4층)', w: 26, d: 20, h: 17.5, mapColor: '#cf7e6e', tintMat: 'officeMid' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 26.4, 1.8, 20.4, 0.12);
      // Travertine base lobby floor
      a.b('civicStone', 0, 0.0, 0, 25.6, 4.2, 19.6, 0.08);
      a.b('storeGlass', 0, 0.25, 9.85, 16.0, 3.5, 0.16, 0);
      a.b('darkMetal', 0, 3.85, 10.9, 10.5, 0.26, 2.4, 0);
      // 3 stories of mid-rise ribbon-window facade
      a.b('officeMid', 0, 4.2, 0, 25.0, 11.4, 19.0, 0.048);
      a.b('limestoneTrim', 0, 4.15, 0, 26.0, 0.32, 20.0, 0.12);
      a.b('limestoneTrim', 0, 15.55, 0, 25.8, 0.52, 19.8, 0.12);
      // Rooftop mechanical penthouse + solar panel array
      a.b('concrete', -5.5, 16.0, -3.5, 8.5, 2.4, 6.5, 0.1);
      a.b('solarPanel', 5.2, 16.1, 1.0, 9.6, 0.22, 11.0, 0.18, 0.12);
    }
  ),

  commercial_plaza: defSample(
    { id: 'commercial_plaza', category: 'office', label: '복합 상가 (4~5층)', w: 30, d: 22, h: 22.0, mapColor: '#cf7e6e', tintMat: 'coralDeco' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 30.4, 1.8, 22.4, 0.12);
      // Double-height commercial podium
      a.b('civicStone', 0, 0.0, 0, 29.8, 5.2, 21.6, 0.08);
      a.b('retail', 0, 0.2, 10.85, 27.6, 4.4, 0.16, 0.048);
      a.b('limestoneTrim', 0, 5.15, 0, 30.4, 0.4, 22.2, 0.12);
      // 3 mid stories + recessed 5th-floor terrace
      a.b('coralDeco', 0, 5.5, 0, 28.6, 11.2, 20.4, 0.046);
      a.b('limestoneTrim', 0, 16.65, 0, 29.4, 0.36, 21.2, 0.12);
      a.b('glassTower', 0, 17.0, -1.2, 22.0, 4.2, 15.0, 0.05);
      a.b('limestoneTrim', 0, 21.15, -1.2, 22.8, 0.42, 15.8, 0.12);
      // Terrace railing
      a.b('darkMetal', 0, 17.85, 9.8, 28.0, 0.1, 0.1, 0);
      for (const fx of [-14.2, -7.2, 0, 7.2, 14.2]) a.b('limestoneTrim', fx, 5.5, 10.25, 0.55, 11.2, 0.55, 0.1);
    }
  ),

  office_6f: defSample(
    { id: 'office_6f', category: 'office', label: '중형 오피스 (6층)', w: 28, d: 24, h: 27.2, mapColor: '#c97666', tintMat: 'officeMid' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 28.4, 1.8, 24.4, 0.12);
      a.b('civicStone', 0, 0.0, 0, 27.8, 4.6, 23.6, 0.08);
      a.b('storeGlass', 0, 0.25, 11.85, 18.0, 3.8, 0.16, 0);
      a.b('darkMetal', 0, 4.15, 13.0, 11.5, 0.3, 2.6, 0);
      // 5 upper stories with vertical architectural piers
      a.b('officeMid', 0, 4.6, 0, 27.0, 19.4, 22.8, 0.045);
      for (const sx of [-13.4, -6.7, 6.7, 13.4]) {
        a.b('limestoneTrim', sx, 4.6, 11.45, 0.72, 19.6, 0.55, 0.1);
        a.b('limestoneTrim', sx, 4.6, -11.45, 0.72, 19.6, 0.55, 0.1);
      }
      a.b('limestoneTrim', 0, 24.0, 0, 28.0, 0.6, 23.8, 0.12);
      // Illuminated crown mechanical core
      a.b('darkMetal', 0, 24.6, 0, 15.0, 2.8, 13.0, 0.1);
      a.b('neonCyan', 0, 24.45, 11.95, 24.0, 0.18, 0.08, 0);
    }
  ),

  // --- HIGH-RISE 7F+ (고층 다운타운) ---
  tower_office: defSample(
    { id: 'tower_office', category: 'highrise', label: '타워형 오피스 (12층)', w: 30, d: 28, h: 56.0, mapColor: '#c46d60' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 30.6, 1.8, 28.6, 0.12);
      // 2-story monumental lobby podium
      a.b('civicStone', 0, 0.0, 0, 30.0, 7.4, 28.0, 0.07);
      a.b('storeGlass', 0, 0.3, 14.08, 20.0, 6.2, 0.18, 0);
      a.b('darkMetal', 0, 6.5, 15.5, 13.0, 0.38, 3.2, 0);
      // Main 10-story curtain wall shaft
      a.b('glassTower', 0, 7.4, 0, 26.8, 36.0, 24.8, 0.038);
      for (let fy = 15; fy <= 43; fy += 7.2) a.b('darkMetal', 0, fy, 0, 27.4, 0.35, 25.4, 0.1);
      // Setback executive upper tier + illuminated crown
      a.b('glassTower', 0, 43.4, 0, 21.2, 9.6, 19.6, 0.042);
      a.b('brushedSteel', 0, 53.0, 0, 22.0, 0.85, 20.4, 0.12);
      a.b('neonCyan', 0, 53.1, 10.25, 19.5, 0.24, 0.12, 0);
      a.b('neonCyan', 0, 53.1, -10.25, 19.5, 0.24, 0.12, 0);
      // Twin rooftop comms spires + red aviation beacon
      a.cyl('brushedSteel', 0.12, 0.32, 9.5, 6, -4.5, 58.2, -3.5);
      a.cyl('brushedSteel', 0.10, 0.25, 7.5, 6, 4.5, 57.2, 3.5);
      a.sphere('beaconRed', 0.35, -4.5, 63.1, -3.5, 6);
    }
  ),

  hotel_high: defSample(
    { id: 'hotel_high', category: 'highrise', label: '해안 리조트 호텔 (10~14층)', w: 32, d: 26, h: 48.0, mapColor: '#c97165', tintMat: 'coralDeco' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 32.6, 1.8, 26.6, 0.12);
      // Resort grand lobby + porte-cochere drive canopy
      a.b('civicStone', 0, 0.0, 0, 32.0, 6.2, 25.6, 0.07);
      a.b('storeGlass', 0, 0.3, 12.86, 21.0, 5.2, 0.16, 0);
      a.b('limestoneTrim', 0, 5.4, 15.6, 15.0, 0.45, 5.6, 0.12);
      for (const px of [-6.8, -2.5, 2.5, 6.8]) a.cyl('limestoneTrim', 0.38, 0.42, 5.4, 8, px, 2.7, 17.8);
      // Tall Art-Deco resort shaft with balcony stacks
      a.b('coralDeco', 0, 6.2, 0, 29.0, 33.0, 22.8, 0.042);
      for (let fy = 10; fy < 38; fy += 5.5) {
        for (const bx of [-8.8, 0, 8.8]) {
          a.b('limestoneTrim', bx, fy, 11.95, 5.8, 0.26, 1.35, 0.1);
          a.b('darkMetal', bx, fy + 1.05, 12.55, 5.8, 0.08, 0.08, 0);
        }
      }
      // Stepped crown & illuminated hotel crest
      a.b('coralDeco', 0, 39.2, 0, 23.0, 6.4, 17.6, 0.045);
      a.b('limestoneTrim', 0, 45.6, 0, 24.0, 0.72, 18.6, 0.12);
      a.b('neonGold', 0, 45.2, 9.35, 18.0, 0.35, 0.12, 0);
      a.b('poolWater', 0, 46.3, 0, 12.0, 0.12, 6.5, 0);
      a.sphere('beaconRed', 0.35, 0, 48.2, 0, 6);
    }
  ),

  condo_tower: defSample(
    { id: 'condo_tower', category: 'highrise', label: '주거 콘도 타워 (15층)', w: 28, d: 26, h: 60.0, mapColor: '#cb7c6c' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 28.4, 1.8, 26.4, 0.12);
      a.b('civicStone', 0, 0.0, 0, 28.0, 5.8, 25.6, 0.07);
      a.b('storeGlass', 0, 0.3, 12.86, 16.0, 4.8, 0.16, 0);
      // Waterfront condo glass core wrapped with crisp white slab balconies
      a.b('coastalCondo', 0, 5.8, 0, 24.6, 46.0, 22.6, 0.042);
      for (let fy = 9.4; fy <= 51.4; fy += 4.2) {
        a.b('white', 0, fy, 0, 26.8, 0.32, 24.8, 0.1);
      }
      // Twin cantilevered penthouse crown
      a.b('glassTower', 0, 51.8, 0, 19.0, 6.8, 17.5, 0.045);
      a.b('white', 0, 58.6, 0, 21.5, 0.65, 19.5, 0.1);
      a.b('neonCyan', 0, 58.5, 9.8, 17.0, 0.22, 0.1, 0);
      a.sphere('beaconRed', 0.32, 0, 60.5, 0, 6);
    }
  ),

  // --- INDUSTRIAL & LOGISTICS (산업·물류) ---
  warehouse: defSample(
    { id: 'warehouse', category: 'industrial', label: '물류 창고', w: 38, d: 26, h: 12.0, mapColor: '#8d99a6', tintMat: 'corrugatedSteel' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 39.2, 1.8, 27.2, 0.1);
      a.b('corrugatedSteel', 0, 0.1, 0, 38.0, 8.6, 25.6, 0.08);
      a.gable('corrugatedSteel', 'roofGray', 0, 8.65, 0, 38.0, 25.6, 3.0, false);
      // 4 roll-up loading bays with cantilevered canopies & safety striping
      for (const bx of [-12, -4, 4, 12]) {
        a.b('darkMetal', bx, 0.1, 12.86, 5.2, 5.0, 0.18, 0);
        a.b('brushedSteel', bx, 5.3, 13.9, 6.0, 0.22, 2.2, 0.1, 0.12);
        a.b('hazard', bx, 0.12, 13.0, 5.8, 0.28, 0.4, 0.2);
      }
      // Clerestory windows along side walls
      for (const sx of [-19.05, 19.05]) a.b('storeGlass', sx, 6.2, 0, 0.12, 1.4, 21.0, 0);
      for (const vx of [-10, 0, 10]) a.cyl('brushedSteel', 0.7, 0.9, 1.4, 8, vx, 11.8, 0);
    }
  ),

  logistics_terminal: defSample(
    { id: 'logistics_terminal', category: 'industrial', label: '대형 물류 터미널', w: 56, d: 28, h: 12.8, mapColor: '#8391a0', tintMat: 'corrugatedTan' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 57.5, 2.2, 29.5, 0.1);
      // Main cross-dock distribution hall
      a.b('corrugatedTan', -4.0, 0.5, 0, 46.0, 9.2, 27.0, 0.075);
      a.b('corrugatedBlue', -4.0, 8.7, 0, 46.6, 1.15, 27.6, 0.08);
      a.b('roofGray', -4.0, 9.8, 0, 46.4, 0.4, 27.4, 0.1);
      // 6 freight dock bays + long steel weather canopy
      a.b('darkMetal', -4.0, 5.6, 14.9, 44.0, 0.28, 3.0, 0, 0.1);
      for (let i = 0; i < 6; i++) {
        const bx = -22.5 + i * 7.4;
        a.b('darkMetal', bx, 0.5, 13.56, 4.4, 4.6, 0.16, 0);
        a.b('hazard', bx, 0.35, 13.75, 4.8, 0.35, 0.45, 0.2);
      }
      // 2-story glazed dispatch office wing on +X end
      a.b('officeMid', 22.5, 0.5, 1.5, 11.0, 9.8, 22.0, 0.055);
      a.b('corrugatedBlue', 22.5, 10.1, 1.5, 11.5, 0.65, 22.5, 0.1);
      a.hvac(-12, 10.2, -3);
      a.hvac(4, 10.2, 2);
    }
  ),

  factory_light: defSample(
    { id: 'factory_light', category: 'industrial', label: '경공업 공장', w: 44, d: 30, h: 19.5, mapColor: '#7f8c9a', tintMat: 'corrugatedSteel' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 45.0, 1.8, 31.0, 0.1);
      a.b('corrugatedSteel', -3.0, 0.1, 0, 36.0, 8.8, 28.0, 0.08);
      // Signature 4-bay sawtooth industrial monitor roof!
      for (let i = 0; i < 4; i++) {
        const sx = -16.5 + i * 9.0;
        a.b('roofGray', sx, 8.8, 0, 9.4, 0.3, 28.6, 0.12, 0, 0, 0.32);
        a.b('storeGlass', sx + 4.2, 8.85, 0, 0.18, 2.8, 27.6, 0);
        a.b('corrugatedSteel', sx + 4.2, 8.8, -14.1, 0.35, 2.9, 0.35, 0);
      }
      // Twin tall factory exhaust stacks with red/white safety bands
      for (const sz of [-7.5, 4.5]) {
        a.cyl('brushedSteel', 1.15, 1.65, 18.5, 10, 18.2, 9.3, sz);
        a.cyl('dinerRed', 1.28, 1.38, 2.2, 10, 18.2, 16.0, sz);
        a.cyl('white', 1.38, 1.48, 2.0, 10, 18.2, 13.9, sz);
        // Overhead duct connecting factory to stack
        a.cyl('darkMetal', 0.65, 0.65, 6.2, 8, 16.0, 7.6, sz, 0, 0, Math.PI * 0.5);
      }
      // Exterior material silo
      a.cyl('corrugatedTan', 2.8, 2.8, 11.5, 12, 18.2, 5.8, -1.5);
      a.cone('roofGray', 3.0, 2.4, 12, 18.2, 12.75, -1.5);
      // Factory entry bay
      a.b('darkMetal', -12.0, 0.1, 14.08, 6.4, 5.2, 0.2, 0);
      a.b('darkMetal', 4.0, 0.1, 14.08, 6.4, 5.2, 0.2, 0);
    }
  ),

  power_plant: defSample(
    { id: 'power_plant', category: 'industrial', label: '발전소 · 유틸리티', w: 54, d: 36, h: 30.0, mapColor: '#768594' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 55.0, 1.9, 37.0, 0.1);
      // Heavy concrete + corrugated steel turbine hall (-X)
      a.b('concrete', -10.0, 0.2, 0, 30.0, 12.5, 24.0, 0.08);
      a.b('corrugatedBlue', -10.0, 10.6, 0, 30.6, 2.4, 24.6, 0.08);
      a.b('roofGray', -10.0, 13.0, 0, 30.2, 0.4, 24.2, 0.1);
      // Twin massive cooling/exhaust stacks
      for (const sz of [-6.5, 6.5]) {
        a.cyl('concrete', 2.3, 3.8, 27.0, 14, -15.0, 13.7, sz);
        a.cyl('dinerRed', 2.48, 2.66, 2.6, 14, -15.0, 23.8, sz);
        a.cyl('white', 2.66, 2.84, 2.4, 14, -15.0, 21.3, sz);
      }
      // High-voltage outdoor transformer & substation switchyard (+X)
      for (const tz of [-9, 0, 9]) {
        a.b('darkMetal', 12.5, 0.2, tz, 6.2, 4.4, 4.8, 0.14);
        a.b('brushedSteel', 12.5, 4.6, tz, 5.4, 0.5, 4.2, 0);
        for (const bx of [10.8, 12.5, 14.2]) a.cyl('white', 0.18, 0.24, 2.4, 6, bx, 6.0, tz);
      }
      // Steel transmission portal gantries
      for (const gx of [9.0, 22.0]) {
        for (const gz of [-13.5, 0, 13.5]) a.b('brushedSteel', gx, 0.2, gz, 0.65, 12.5, 0.65, 0);
        a.b('brushedSteel', gx, 11.8, 0, 0.55, 0.75, 28.0, 0);
      }
      // Solar auxiliary row on turbine roof
      a.b('solarPanel', -4.0, 13.45, 0, 13.0, 0.22, 18.0, 0.18, 0.1);
    }
  ),

  // --- AGRICULTURE (농업 — Farm Valley) ---
  farmhouse_barn: defSample(
    { id: 'farmhouse_barn', category: 'agriculture', label: '농가 주택 · 헛간', w: 34, d: 24, h: 11.4, mapColor: '#a9b77c' },
    (a) => {
      // Classic red California timber barn (-X)
      a.b('concrete', -7.5, -1.6, 0, 16.4, 1.8, 20.4, 0.12);
      a.b('barnRed', -7.5, 0.1, 0, 16.0, 6.8, 20.0, 0.09);
      a.gable('barnRed', 'roofGray', -7.5, 6.85, 0, 16.0, 20.0, 4.4, true);
      // White X-braced barn doors + hayloft window
      a.b('white', -7.5, 0.15, 10.06, 5.4, 4.4, 0.14, 0);
      a.b('barnRed', -7.5, 0.35, 10.14, 4.8, 4.0, 0.1, 0);
      a.b('white', -7.5, 2.35, 10.2, 5.2, 0.22, 0.08, 0, 0, 0, 0.68);
      a.b('white', -7.5, 2.35, 10.2, 5.2, 0.22, 0.08, 0, 0, 0, -0.68);
      a.b('white', -7.5, 7.6, 10.06, 2.4, 2.2, 0.16, 0);
      a.b('darkMetal', -7.5, 7.8, 10.14, 1.9, 1.75, 0.1, 0);
      // Adjacent stucco ranch farmhouse (+X)
      a.b('concrete', 9.5, -1.6, 2.0, 13.4, 1.8, 11.4, 0.12);
      a.b('stuccoSand', 9.5, 0.1, 2.0, 13.0, 3.8, 11.0, 0.08);
      a.hip('terracotta', 9.5, 3.85, 2.0, 14.2, 12.2, 2.3);
      a.b('wood', 9.5, 0.1, 8.3, 9.0, 0.35, 2.0, 0.16);
      a.b('terracotta', 9.5, 3.1, 8.3, 9.4, 0.22, 2.3, 0.14, 0.14);
      for (const px of [5.4, 9.5, 13.6]) a.b('white', px, 0.35, 9.1, 0.22, 2.85, 0.22, 0);
      a.win(6.8, 1.9, 7.55, 2.2, 1.5, true, 1);
      a.win(12.2, 1.9, 7.55, 2.2, 1.5, true, 1);
    }
  ),

  greenhouse: defSample(
    { id: 'greenhouse', category: 'agriculture', label: '대형 온실', w: 36, d: 24, h: 6.2, mapColor: '#a8c298' },
    (a) => {
      // Triple parallel arched translucent polycarbonate greenhouse tunnels!
      a.b('concrete', 0, -1.4, 0, 36.4, 1.55, 24.4, 0.12);
      for (const gx of [-11.5, 0, 11.5]) {
        a.b('concrete', gx, 0.1, 0, 10.6, 0.85, 23.6, 0.12);
        a.arch('greenhouseGlass', gx, 0.9, 0, 10.4, 23.2, 4.9, 10, true);
        // End door + exhaust vent fan
        a.b('brushedSteel', gx, 0.2, 11.68, 2.6, 2.8, 0.16, 0);
        a.b('darkMetal', gx, 3.6, -11.68, 1.5, 1.5, 0.2, 0);
        // Structural rib bands along tunnel
        for (const rz of [-11.5, -5.8, 0, 5.8, 11.5]) {
          a.b('brushedSteel', gx - 5.2, 0.1, rz, 0.16, 1.6, 0.18, 0);
          a.b('brushedSteel', gx + 5.2, 0.1, rz, 0.16, 1.6, 0.18, 0);
        }
      }
    }
  ),

  agri_packing: defSample(
    { id: 'agri_packing', category: 'agriculture', label: '농산물 집하장', w: 36, d: 22, h: 9.2, mapColor: '#a9b77c' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 36.6, 2.0, 22.6, 0.12);
      // Cold-storage corrugated hall (-Z)
      a.b('corrugatedTan', 0, 0.35, -3.5, 35.0, 6.2, 13.0, 0.08);
      a.gable('corrugatedTan', 'corrugatedSteel', 0, 6.5, -3.5, 35.0, 13.0, 2.6, false);
      // Wide open-sided shaded produce sorting apron (+Z)
      a.b('corrugatedSteel', 0, 5.4, 6.2, 35.6, 0.26, 8.2, 0.1, 0.12);
      for (const px of [-16.5, -8.25, 0, 8.25, 16.5]) a.b('darkMetal', px, 0.35, 9.6, 0.34, 4.8, 0.34, 0);
      // Stacked wooden produce crates & pallets under shade
      for (const cx of [-12, -5, 4, 11]) {
        a.b('wood', cx, 0.35, 6.5, 2.8, 1.6, 2.4, 0.24);
        a.b('wood', cx + 0.3, 1.95, 6.4, 2.2, 1.2, 2.0, 0.24);
      }
      for (const bx of [-10, 0, 10]) a.b('darkMetal', bx, 0.35, 3.05, 4.4, 4.2, 0.16, 0);
    }
  ),

  agri_processing: defSample(
    { id: 'agri_processing', category: 'agriculture', label: '농업 가공시설 · 사일로', w: 38, d: 24, h: 24.5, mapColor: '#9eb074' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 38.6, 1.9, 24.6, 0.1);
      // 4 towering corrugated cylindrical grain silos
      for (const sx of [-13.5, -5.5, 2.5, 10.5]) {
        a.cyl('corrugatedSteel', 3.4, 3.4, 16.5, 14, sx, 8.45, -4.5);
        a.cone('brushedSteel', 3.65, 3.2, 14, sx, 18.2, -4.5);
      }
      // Tall bucket-elevator headhouse tower + overhead conveyor bridge
      a.b('corrugatedTan', 15.5, 0.25, -4.5, 5.2, 22.5, 5.2, 0.08);
      a.b('brushedSteel', 0.5, 20.0, -4.5, 30.0, 1.4, 1.8, 0.12);
      // Processing shed & truck loadout bay (+Z)
      a.b('corrugatedTan', -3.0, 0.25, 6.2, 26.0, 7.2, 10.0, 0.08);
      a.gable('corrugatedTan', 'roofGray', -3.0, 7.4, 6.2, 26.0, 10.0, 2.4, false);
      a.b('darkMetal', 14.0, 0.25, 6.2, 6.0, 6.4, 0.3, 0);
    }
  ),

  // --- CIVIC & PUBLIC (공공·특수) ---
  civic_city_hall: defSample(
    { id: 'civic_city_hall', category: 'civic', label: '빅 에코 시청', w: 54, d: 38, h: 35.0, mapColor: '#7b9ec9' },
    (a) => {
      // Grand travertine civic plinth & ceremonial front steps
      a.b('civicStone', 0, -1.8, 0, 56.0, 2.9, 39.0, 0.08);
      for (let s = 0; s < 4; s++) a.b('limestoneTrim', 0, 0.1 + s * 0.26, 20.0 - s * 0.55, 20.0, 0.28, 1.2, 0.1);
      // Symmetrical Spanish-Revival wings + central pavilion
      a.b('civicStone', 0, 1.0, 0, 52.0, 11.4, 30.0, 0.06);
      a.b('civicStone', 0, 1.0, 2.0, 22.0, 13.8, 33.5, 0.06);
      // Terracotta hip roofs on East/West wings
      a.hip('terracotta', -17.5, 12.35, 0, 19.0, 31.5, 3.8);
      a.hip('terracotta', 17.5, 12.35, 0, 19.0, 31.5, 3.8);
      // Grand colonnade portico along +Z facade
      a.b('limestoneTrim', 0, 11.2, 18.8, 22.6, 1.4, 4.4, 0.08);
      for (let i = -3; i <= 3; i++) a.cyl('limestoneTrim', 0.48, 0.56, 10.2, 10, i * 3.1, 6.1, 20.2);
      // Arched recessed windows across wings
      for (const wx of [-21, -15, 15, 21]) {
        a.win(wx, 4.6, 15.05, 3.0, 3.6, true, 1);
        a.win(wx, 9.4, 15.05, 3.0, 2.8, true, 1);
        a.win(wx, 4.6, -15.05, 3.0, 3.6, true, -1);
      }
      a.b('storeGlass', 0, 1.4, 18.82, 10.0, 6.4, 0.18, 0);
      // Iconic soaring octagonal central Clock Tower & Dome Cupola!
      a.b('civicStone', 0, 14.6, 1.0, 12.5, 10.5, 12.5, 0.08);
      a.b('limestoneTrim', 0, 25.0, 1.0, 13.6, 0.75, 13.6, 0.1);
      // Illuminated 4-sided clock faces
      for (const s of [-1, 1]) {
        a.cyl('white', 2.0, 2.0, 0.22, 12, 0, 21.0, 1.0 + s * 6.3, Math.PI * 0.5);
        a.cyl('white', 2.0, 2.0, 0.22, 12, s * 6.3, 21.0, 1.0, 0, 0, Math.PI * 0.5);
      }
      // Upper belfry & terracotta/gold civic dome
      a.cyl('limestoneTrim', 4.6, 5.2, 4.8, 8, 0, 27.9, 1.0);
      a.cyl('lampGlow', 3.4, 3.4, 2.8, 8, 0, 27.9, 1.0);
      a.dome('terracotta', 4.8, 0, 30.2, 1.0, 14);
      a.cyl('gold', 0.14, 0.34, 4.2, 8, 0, 36.2, 1.0);
    }
  ),

  civic_police: defSample(
    { id: 'civic_police', category: 'civic', label: '경찰서', w: 32, d: 24, h: 14.5, mapColor: '#5c87c4' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 32.6, 1.8, 24.6, 0.1);
      a.b('civicStone', 0, 0.1, 0, 31.6, 10.8, 23.4, 0.07);
      // Police blue civic stripe + glowing blue accent
      a.b('steelBlue', 0, 9.6, 0, 32.2, 1.25, 24.0, 0.1);
      a.b('neonCyan', 0, 10.2, 12.06, 26.0, 0.22, 0.08, 0);
      // Formal entry portico
      a.b('limestoneTrim', 0, 4.6, 12.6, 12.0, 0.45, 3.0, 0.1);
      for (const px of [-5.2, -1.8, 1.8, 5.2]) a.b('limestoneTrim', px, 0.1, 13.7, 0.55, 4.5, 0.55, 0.1);
      a.b('storeGlass', 0, 0.3, 11.78, 8.8, 3.8, 0.16, 0);
      for (const wx of [-10.5, 10.5]) {
        a.win(wx, 2.6, 11.78, 5.2, 2.2, true, 1);
        a.win(wx, 7.2, 11.78, 5.2, 2.2, true, 1);
      }
      a.win(0, 7.2, 11.78, 8.0, 2.2, true, 1);
      // Rooftop comms tower + helipad
      a.b('roofGray', 0, 10.9, 0, 31.6, 0.35, 23.4, 0.1);
      a.cyl('brushedSteel', 0.14, 0.32, 7.5, 6, -11.0, 14.8, -6.5);
      a.sphere('beaconRed', 0.28, -11.0, 18.7, -6.5, 6);
      a.b('white', 6.5, 11.28, -1.0, 8.5, 0.06, 8.5, 0);
      a.b('asphalt', 6.5, 11.31, -1.0, 7.4, 0.06, 7.4, 0);
      a.b('white', 6.5, 11.35, -1.0, 4.2, 0.06, 0.7, 0);
      for (const hx of [4.6, 8.4]) a.b('white', hx, 11.35, -1.0, 0.7, 0.06, 4.8, 0);
    }
  ),

  civic_fire_station: defSample(
    { id: 'civic_fire_station', category: 'civic', label: '소방서', w: 32, d: 22, h: 17.5, mapColor: '#c95e5b' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 32.6, 1.8, 22.6, 0.1);
      // Red brick apparatus ground bay + cream stucco 2nd floor crew quarters
      a.b('redBrick', -2.0, 0.1, 0, 27.6, 5.4, 21.4, 0.065);
      a.b('stuccoWarm', -2.0, 5.4, 0, 27.6, 4.4, 21.0, 0.08);
      a.b('limestoneTrim', -2.0, 5.35, 0, 28.4, 0.35, 22.0, 0.12);
      a.hip('terracotta', -2.0, 9.75, 0, 29.0, 22.4, 2.5);
      // 3 tall red fire engine apparatus doors with glazed transoms
      for (const bx of [-10.8, -2.0, 6.8]) {
        a.b('dinerRed', bx, 0.1, 10.76, 5.6, 4.4, 0.18, 0);
        a.b('storeGlass', bx, 3.25, 10.86, 4.8, 0.95, 0.08, 0);
        a.b('white', bx, 4.55, 10.82, 6.1, 0.25, 0.24, 0);
        a.win(bx, 7.6, 10.58, 3.8, 1.9, true, 1);
      }
      // Iconic tall brick hose-drying & bell tower on +X side!
      a.b('redBrick', 13.6, 0.1, -3.5, 5.2, 15.6, 5.2, 0.07);
      a.b('limestoneTrim', 13.6, 15.6, -3.5, 5.8, 0.45, 5.8, 0.1);
      a.hip('terracotta', 13.6, 16.0, -3.5, 6.0, 6.0, 2.2);
      a.b('neonRed', -2.0, 5.5, 11.1, 12.0, 0.22, 0.08, 0);
    }
  ),

  civic_hospital: defSample(
    { id: 'civic_hospital', category: 'civic', label: '중형 병원', w: 44, d: 30, h: 23.0, mapColor: '#76a4d4' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 44.6, 1.8, 30.6, 0.1);
      // Clean white medical wings + blue glass atrium
      a.b('white', 0, 0.1, 0, 43.2, 19.6, 26.8, 0.07);
      a.b('glassBlue', 0, 0.3, 13.5, 15.0, 18.6, 0.22, 0);
      for (const fy of [4.2, 8.2, 12.2, 16.2]) {
        a.b('glassBlue', -14.2, fy, 13.48, 11.5, 2.0, 0.14, 0);
        a.b('glassBlue', 14.2, fy, 13.48, 11.5, 2.0, 0.14, 0);
        a.b('glassBlue', 0, fy, -13.48, 36.0, 2.0, 0.14, 0);
      }
      // Cantilevered Emergency Ambulance Canopy (+Z)
      a.b('white', 0, 4.6, 16.6, 16.5, 0.55, 6.4, 0.08);
      a.b('dinerRed', 0, 4.65, 19.82, 16.6, 0.48, 0.12, 0);
      for (const px of [-7.5, 7.5]) a.b('brushedSteel', px, 0.1, 19.2, 0.48, 4.55, 0.48, 0);
      // Bold glowing Red Cross medical emblem on upper facade
      a.b('neonRed', 0, 14.8, 13.78, 5.2, 1.35, 0.35, 0);
      a.b('neonRed', 0, 12.88, 13.78, 1.35, 5.2, 0.35, 0);
      // Rooftop mechanical penthouse + marked Helicopter H-pad
      a.b('concrete', -12.0, 19.7, -4.0, 12.0, 2.8, 10.0, 0.1);
      a.b('roofGray', 10.0, 19.7, 0, 13.5, 0.35, 13.5, 0);
      a.b('white', 10.0, 20.06, 0, 6.2, 0.08, 1.0, 0);
      for (const hx of [7.2, 12.8]) a.b('white', hx, 20.06, 0, 1.0, 0.08, 7.2, 0);
      a.sphere('beaconRed', 0.32, -16.5, 23.0, -7.5, 6);
    }
  ),

  civic_school: defSample(
    { id: 'civic_school', category: 'civic', label: '해안 학교 캠퍼스', w: 48, d: 34, h: 11.2, mapColor: '#7b9ec9', tintMat: 'stuccoWarm' },
    (a) => {
      // U-shaped 2-story California school campus around shaded courtyard!
      a.b('concrete', 0, -1.6, 0, 48.6, 1.8, 34.6, 0.1);
      // Main back wing (-Z)
      a.b('stuccoWarm', 0, 0.1, -10.5, 47.0, 7.6, 12.0, 0.08);
      a.hip('terracotta', 0, 7.65, -10.5, 48.4, 13.4, 2.8);
      // Central clock gable entry
      a.b('civicStone', 0, 0.1, -3.5, 10.5, 9.6, 3.8, 0.08);
      a.gable('civicStone', 'terracotta', 0, 9.65, -3.5, 10.5, 3.8, 2.2, true);
      a.cyl('white', 1.35, 1.35, 0.18, 12, 0, 7.8, -1.55, Math.PI * 0.5);
      // East & West classroom wings framing courtyard
      for (const sx of [-18.0, 18.0]) {
        a.b('stuccoWarm', sx, 0.1, 5.5, 11.0, 7.4, 21.0, 0.08);
        a.hip('terracotta', sx, 7.45, 5.5, 12.4, 22.4, 2.5);
        // Shaded courtyard colonnade walkway
        const innerX = sx > 0 ? sx - 6.6 : sx + 6.6;
        a.b('terracotta', innerX, 3.4, 5.5, 2.4, 0.22, 20.0, 0.14);
        for (let wz = -3; wz <= 14; wz += 4.2) a.b('limestoneTrim', innerX, 0.1, wz, 0.28, 3.35, 0.28, 0.1);
      }
      // Classroom window rows
      for (const wx of [-16, -9, 9, 16]) {
        a.win(wx, 2.2, -4.45, 4.4, 1.8, true, 1);
        a.win(wx, 5.8, -4.45, 4.4, 1.8, true, 1);
      }
    }
  ),

  // --- MAJOR LANDMARK FACILITIES (대형 주요 시설) ---
  airport_terminal: defSample(
    { id: 'airport_terminal', category: 'facility', label: '공항 터미널', w: 64, d: 28, h: 13.5, mapColor: '#6b8fb8' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 65.5, 1.8, 29.5, 0.1);
      // Sleek modern glass concourse body
      a.b('civicStone', 0, 0.1, -3.5, 62.0, 8.6, 17.0, 0.07);
      a.b('glassBlue', 0, 0.35, 5.05, 58.0, 7.8, 0.22, 0);
      a.b('glassBlue', 0, 0.35, -12.05, 58.0, 7.8, 0.22, 0);
      // Sweeping curved winged terminal roof + departure curb canopy
      a.arch('brushedSteel', 0, 8.5, -2.0, 66.0, 26.0, 4.4, 12, false);
      a.b('white', 0, 5.4, 9.2, 54.0, 0.45, 8.2, 0.1, -0.06);
      for (let px = -24; px <= 24; px += 8) a.cyl('brushedSteel', 0.28, 0.36, 5.4, 8, px, 2.75, 12.2);
      // Rooftop solar strips & illuminated cyan fascia
      a.b('neonCyan', 0, 5.65, 13.32, 52.0, 0.22, 0.08, 0);
      a.b('solarPanel', -16, 12.6, -2, 16, 0.2, 8, 0.18);
      a.b('solarPanel', 16, 12.6, -2, 16, 0.2, 8, 0.18);
    }
  ),

  airport_tower: defSample(
    { id: 'airport_tower', category: 'facility', label: '공항 관제탑', w: 16, d: 16, h: 38.0, mapColor: '#6b8fb8' },
    (a) => {
      // Base operations podium
      a.b('concrete', 0, -1.8, 0, 16.4, 2.0, 16.4, 0.1);
      a.b('civicStone', 0, 0.1, 0, 14.5, 5.2, 14.5, 0.08);
      // Tapered concrete shaft
      a.cyl('white', 3.4, 4.8, 22.5, 8, 0, 16.4, 0);
      // Mid-level mechanical collar
      a.cyl('corrugatedBlue', 4.4, 4.4, 2.2, 8, 0, 23.0, 0);
      // Outward-flared panoramic 360° ATC control cab!
      a.cyl('concrete', 6.8, 4.2, 2.2, 8, 0, 28.4, 0);
      a.cyl('glassBlue', 7.4, 6.6, 4.2, 8, 0, 31.6, 0);
      // Structural window mullions around cab
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
        a.b('darkMetal', Math.cos(ang) * 7.0, 29.5, Math.sin(ang) * 7.0, 0.24, 4.3, 0.24, 0, 0, -ang);
      }
      // Cantilevered cab roof + white radome + beacon mast
      a.cyl('white', 7.9, 7.7, 0.85, 8, 0, 34.1, 0);
      a.dome('white', 2.4, -2.0, 34.5, 0, 10);
      a.cyl('dinerRed', 0.12, 0.22, 4.6, 6, 3.2, 36.8, 0);
      a.sphere('beaconRed', 0.35, 3.2, 39.2, 0, 6);
    }
  ),

  aircraft_hangar: defSample(
    { id: 'aircraft_hangar', category: 'facility', label: '비행기 격납고', w: 46, d: 42, h: 16.2, mapColor: '#768ca8', tintMat: 'corrugatedSteel' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 47.0, 1.8, 43.0, 0.1);
      // Side walls + wide curved Quonset/arch steel hangar roof!
      a.b('corrugatedSteel', 0, 0.1, 0, 45.0, 8.6, 40.0, 0.075);
      a.arch('corrugatedSteel', 0, 8.65, 0, 46.2, 41.2, 7.2, 12, true);
      // Massive sliding hangar bay doors on +Z front (facing runway)
      a.b('darkMetal', 0, 0.15, 20.06, 35.0, 8.4, 0.22, 0);
      for (const dx of [-13.5, -4.5, 4.5, 13.5]) a.b('brushedSteel', dx, 0.2, 20.18, 8.2, 8.1, 0.14, 0.1);
      a.b('glassBlue', 0, 8.9, 20.1, 32.0, 1.8, 0.18, 0);
      // Side maintenance workshop annex (-X)
      a.b('corrugatedBlue', -24.5, 0.1, -2.0, 5.2, 4.4, 26.0, 0.08);
      a.sphere('beaconRed', 0.3, 0, 16.1, 19.0, 6);
      a.sphere('beaconRed', 0.3, 0, 16.1, -19.0, 6);
    }
  ),

  harbor_terminal: defSample(
    { id: 'harbor_terminal', category: 'facility', label: '항구 여객·화물 터미널', w: 58, d: 28, h: 18.5, mapColor: '#668eb5' },
    (a) => {
      a.b('concrete', 0, -1.6, 0, 59.5, 1.9, 29.5, 0.1);
      // Maritime hall with twin arched seafront facades
      a.b('civicStone', 0, 0.2, 0, 56.0, 9.6, 24.0, 0.07);
      a.arch('corrugatedBlue', 0, 9.75, 0, 57.4, 25.4, 4.6, 12, false);
      // Panoramic harbor glass bays (+Z seafront & -Z streetfront)
      for (const face of [-1, 1]) {
        for (const bx of [-18, -6, 6, 18]) a.b('glassBlue', bx, 0.6, face * 12.08, 9.6, 7.6, 0.18, 0);
      }
      // Waterfront covered passenger embarkation veranda (+Z)
      a.b('white', 0, 4.8, 14.5, 56.0, 0.38, 5.2, 0.1);
      for (let px = -26; px <= 26; px += 6.5) a.b('limestoneTrim', px, 0.2, 16.8, 0.42, 4.65, 0.42, 0.1);
      // Maritime clock tower on west corner (-X)
      a.b('civicStone', -24.5, 9.5, 8.5, 7.0, 8.2, 7.0, 0.08);
      a.hip('terracotta', -24.5, 17.65, 8.5, 7.8, 7.8, 2.6);
      a.cyl('white', 1.4, 1.4, 0.2, 10, -24.5, 14.8, 12.08, Math.PI * 0.5);
    }
  ),
};

// =========================================================================
// 2. OBJECT & PROP SAMPLE CATALOG (23 Infrastructure, Maritime & Urban Props)
// =========================================================================
export const OBJECT_SAMPLES = {
  // 1) Wind Turbine tower + nacelle (animated 3-blade rotor added dynamically!)
  wind_turbine: defSample(
    { id: 'wind_turbine', category: 'infra', label: '풍력발전기', w: 8, d: 8, h: 48.0, animated: 'rotor', rotorY: 46.5, rotorZ: 2.35 },
    (a) => {
      a.cyl('concrete', 3.4, 4.2, 5.0, 10, 0, -1.5, 0);
      a.cyl('white', 0.85, 2.2, 46.0, 12, 0, 23.0, 0);
      // Nacelle housing + rear beacon
      a.b('white', 0, 45.2, -0.4, 2.4, 2.5, 5.8, 0.1);
      a.sphere('beaconRed', 0.34, 0, 48.1, -2.5, 6);
    }
  ),

  // 2) Red-and-White Lattice Telecom Tower
  telecom_tower: defSample(
    { id: 'telecom_tower', category: 'infra', label: '통신탑', w: 9, d: 9, h: 44.0 },
    (a) => {
      a.b('concrete', 0, -3.0, 0, 8.4, 3.6, 8.4, 0.12);
      // Equipment shelter at base
      a.b('corrugatedSteel', 0, 0.5, 0, 5.2, 3.0, 4.6, 0.12);
      // 4 tapered lattice legs + alternating red/white horizontal cross-bracing
      const levels = 8;
      for (let k = 0; k < levels; k++) {
        const y0 = 0.5 + k * 5.0;
        const r0 = 3.2 * (1 - k * 0.095);
        const mat = k % 2 === 0 ? 'dinerRed' : 'white';
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          a.b(mat, sx * r0, y0, sz * r0, 0.34, 5.1, 0.34, 0);
        }
        a.b(mat, 0, y0 + 4.8, r0, r0 * 2.05, 0.24, 0.24, 0);
        a.b(mat, 0, y0 + 4.8, -r0, r0 * 2.05, 0.24, 0.24, 0);
        a.b(mat, r0, y0 + 4.8, 0, 0.24, 0.24, r0 * 2.05, 0);
        a.b(mat, -r0, y0 + 4.8, 0, 0.24, 0.24, r0 * 2.05, 0);
      }
      // Microwave dish drums & gallery deck
      a.cyl('brushedSteel', 2.4, 2.4, 0.35, 8, 0, 32.0, 0);
      for (const ang of [0, 1.57, 3.14, 4.71]) {
        a.cyl('white', 1.05, 0.95, 0.55, 10, Math.sin(ang) * 2.0, 33.4, Math.cos(ang) * 2.0, Math.PI * 0.5, ang);
      }
      a.cyl('dinerRed', 0.1, 0.22, 6.0, 6, 0, 43.2, 0);
      a.sphere('beaconRed', 0.42, 0, 46.5, 0, 6);
    }
  ),

  // 3) Elevated Steel Water Tower
  water_tower: defSample(
    { id: 'water_tower', category: 'infra', label: '급수탑', w: 12, d: 12, h: 26.0 },
    (a) => {
      a.b('concrete', 0, -2.5, 0, 11.4, 2.8, 11.4, 0.12);
      // 4 braced legs + central riser pipe
      for (const sx of [-3.8, 3.8]) for (const sz of [-3.8, 3.8]) {
        a.cyl('brushedSteel', 0.32, 0.44, 16.5, 6, sx, 8.2, sz, sz * -0.025, 0, sx * 0.025);
      }
      a.cyl('darkMetal', 0.65, 0.65, 16.2, 8, 0, 8.2, 0);
      for (const by of [5.5, 11.0]) {
        a.b('brushedSteel', 0, by, 3.4, 7.2, 0.22, 0.22, 0);
        a.b('brushedSteel', 0, by, -3.4, 7.2, 0.22, 0.22, 0);
        a.b('brushedSteel', 3.4, by, 0, 0.22, 0.22, 7.2, 0);
        a.b('brushedSteel', -3.4, by, 0, 0.22, 0.22, 7.2, 0);
      }
      // Circular catwalk + riveted steel water tank + conical roof
      a.cyl('darkMetal', 5.8, 5.8, 0.3, 12, 0, 16.3, 0);
      a.cyl('steelWhite', 4.9, 4.9, 6.8, 14, 0, 19.8, 0);
      a.cyl('steelBlue', 4.98, 4.98, 1.3, 14, 0, 19.8, 0);
      a.cone('brushedSteel', 5.2, 3.1, 14, 0, 24.7, 0);
      a.sphere('beaconRed', 0.28, 0, 26.5, 0, 6);
    }
  ),

  // 4) Industrial Fuel Storage Tank
  fuel_tank: defSample(
    { id: 'fuel_tank', category: 'infra', label: '유류 저장탱크', w: 18, d: 18, h: 12.0 },
    (a) => {
      // Concrete containment ring + floor
      a.cyl('concrete', 9.0, 9.2, 2.6, 16, 0, -0.5, 0);
      // Main white/silver steel cylindrical tank + safety stripe
      a.cyl('white', 7.4, 7.4, 10.4, 18, 0, 5.4, 0);
      a.cyl('dinerRed', 7.48, 7.48, 1.0, 18, 0, 7.4, 0);
      a.cyl('bunGold', 7.48, 7.48, 0.45, 18, 0, 6.6, 0);
      a.cone('brushedSteel', 7.6, 1.6, 18, 0, 11.4, 0);
      // External stair & pipe manifold
      a.b('darkMetal', 7.65, 0.4, 0, 0.9, 10.2, 1.4, 0);
      a.cyl('darkMetal', 0.35, 0.35, 3.6, 8, -8.0, 1.4, 0, 0, 0, Math.PI * 0.5);
    }
  ),

  // 5) Towering Port Ship-to-Shore Container Gantry Crane
  port_crane: defSample(
    { id: 'port_crane', category: 'maritime', label: '부두 크레인', w: 20, d: 48, h: 36.0 },
    (a) => {
      // Dual rail bogies + A-frame steel legs
      for (const sx of [-7.2, 7.2]) {
        for (const sz of [-7.5, 7.5]) {
          a.b('darkMetal', sx, -0.8, sz, 2.2, 2.2, 4.2, 0);
          a.b('craneRed', sx, 1.2, sz, 1.35, 25.5, 1.35, 0);
        }
        a.b('craneRed', sx, 13.0, 0, 1.0, 1.2, 15.5, 0);
        a.b('craneRed', sx, 25.5, 0, 1.1, 1.4, 16.5, 0);
      }
      // Top cross portal beams
      for (const sz of [-7.5, 7.5]) a.b('craneRed', 0, 25.5, sz, 16.0, 1.5, 1.2, 0);
      // Upper A-frame apex + tension stay cables
      a.b('white', 0, 34.0, -3.5, 15.2, 1.3, 1.3, 0);
      for (const sx of [-6.8, 6.8]) {
        a.b('craneRed', sx, 26.2, -5.5, 0.85, 9.2, 0.85, 0, 0.32);
        a.b('craneRed', sx, 26.2, 2.0, 0.85, 10.5, 0.85, 0, -0.52);
      }
      // Long 46m outreach boom extending over harbor water (+Z)
      a.b('white', 0, 23.6, 10.0, 4.2, 2.2, 46.0, 0.1);
      a.b('craneRed', 0, 24.4, 10.0, 4.4, 0.55, 46.2, 0);
      // Glazed operator cabin + hanging container spreader
      a.b('steelBlue', 3.4, 20.6, 12.0, 3.0, 2.8, 4.2, 0);
      a.b('storeGlass', 3.4, 21.1, 12.0, 3.2, 1.5, 4.35, 0);
      for (const cx of [-1.2, 1.2]) a.b('darkMetal', cx, 13.0, 24.0, 0.14, 10.5, 0.14, 0);
      a.b('hazard', 0, 12.2, 24.0, 3.8, 0.8, 12.4, 0.22);
      a.sphere('beaconRed', 0.35, 0, 35.6, -3.5, 6);
    }
  ),

  // 6) Multi-Color Stacked Shipping Container Yard Block
  container_stack: defSample(
    { id: 'container_stack', category: 'maritime', label: '컨테이너 야드', w: 14, d: 13, h: 9.2 },
    (a) => {
      // Bottom row: 3 containers
      a.b('steelRed', -4.2, -0.2, 0, 3.2, 3.1, 12.4, 0.22);
      a.b('steelBlue', 0.0, -0.2, 0, 3.2, 3.1, 12.4, 0.22);
      a.b('steelTeal', 4.2, -0.2, 0, 3.2, 3.1, 12.4, 0.22);
      // 2nd tier: 3 staggered containers
      a.b('steelAmber', -4.2, 2.9, 0.1, 3.2, 3.1, 12.4, 0.22);
      a.b('steelOrange', 0.0, 2.9, -0.1, 3.2, 3.1, 12.4, 0.22);
      a.b('steelWhite', 4.2, 2.9, 0.0, 3.2, 3.1, 12.4, 0.22);
      // 3rd tier: 1 top container
      a.b('steelBlue', -2.1, 6.0, 0.0, 3.2, 3.1, 12.4, 0.22);
    }
  ),

  // 7) Iconic Tapered Striped California Coastal Lighthouse
  lighthouse: defSample(
    { id: 'lighthouse', category: 'maritime', label: '해안 등대', w: 10, d: 10, h: 32.0 },
    (a) => {
      // Deep hexagonal stone foundation plinth (zero floating on sea cliffs!)
      a.cyl('civicStone', 5.2, 6.0, 7.0, 8, 0, -1.8, 0);
      // Alternating tapered white & crimson bands
      a.cyl('white', 3.4, 4.1, 6.2, 14, 0, 4.8, 0);
      a.cyl('dinerRed', 2.85, 3.4, 5.6, 14, 0, 10.7, 0);
      a.cyl('white', 2.4, 2.85, 5.6, 14, 0, 16.3, 0);
      a.cyl('dinerRed', 2.05, 2.4, 4.8, 14, 0, 21.5, 0);
      // Gallery deck & iron safety rail
      a.cyl('darkMetal', 3.1, 2.6, 0.55, 14, 0, 24.1, 0);
      a.cyl('darkMetal', 3.05, 3.05, 0.12, 14, 0, 25.1, 0);
      // Glass lantern room + glowing Fresnel beacon + crimson conical dome
      a.cyl('lampGlow', 1.75, 1.75, 3.2, 12, 0, 26.0, 0);
      a.cone('dinerRed', 2.45, 3.2, 12, 0, 29.2, 0);
      a.sphere('beaconRed', 0.35, 0, 31.1, 0, 6);
      // Entry door at base
      a.b('wood', 0, 1.7, 3.9, 1.35, 2.4, 0.4, 0.14);
    }
  ),

  // 8) Mountain / Cliffside Timber-and-Steel Scenic Lookout Tower
  lookout_tower: defSample(
    { id: 'lookout_tower', category: 'infra', label: '전망대 타워', w: 9, d: 9, h: 16.5 },
    (a) => {
      a.b('concrete', 0, -3.5, 0, 8.2, 4.0, 8.2, 0.12);
      // 4 heavy timber corner posts + cross bracing
      for (const sx of [-3.2, 3.2]) for (const sz of [-3.2, 3.2]) {
        a.b('wood', sx, 0.0, sz, 0.48, 11.2, 0.48, 0.16);
      }
      for (const by of [3.5, 7.2]) {
        a.b('wood', 0, by, 3.2, 6.8, 0.28, 0.28, 0.14);
        a.b('wood', 0, by, -3.2, 6.8, 0.28, 0.28, 0.14);
        a.b('wood', 3.2, by, 0, 0.28, 0.28, 6.8, 0.14);
        a.b('wood', -3.2, by, 0, 0.28, 0.28, 6.8, 0.14);
      }
      // Interior zig-zag stair landings
      a.b('wood', 0, 5.2, 0, 6.2, 0.28, 6.2, 0.18);
      // Elevated wooden viewing deck + safety railings + hipped shade roof
      a.b('wood', 0, 10.8, 0, 8.8, 0.38, 8.8, 0.18);
      for (const s of [-4.2, 4.2]) {
        a.b('darkMetal', 0, 12.1, s, 8.5, 0.12, 0.12, 0);
        a.b('darkMetal', s, 12.1, 0, 0.12, 0.12, 8.5, 0);
      }
      for (const sx of [-3.6, 3.6]) for (const sz of [-3.6, 3.6]) a.b('wood', sx, 11.1, sz, 0.32, 3.4, 0.32, 0.14);
      a.hip('terracotta', 0, 14.4, 0, 9.6, 9.6, 2.2);
    }
  ),

  // 9) Iconic California Blue & White Beach Lifeguard Tower
  lifeguard_tower: defSample(
    { id: 'lifeguard_tower', category: 'maritime', label: '해변 감시탑', w: 5.5, d: 6.5, h: 6.8 },
    (a) => {
      // Angled timber stilts sunk into golden sand
      for (const sx of [-1.7, 1.7]) for (const sz of [-1.7, 1.7]) a.b('wood', sx, -1.6, sz, 0.26, 4.7, 0.26, 0.16);
      // Raised wooden deck + inclined wooden ramp
      a.b('wood', 0, 3.0, 0.3, 4.6, 0.22, 5.2, 0.2);
      a.b('wood', 2.8, 1.4, -0.5, 1.35, 0.18, 5.6, 0.2, 0.54);
      // Classic California pale blue cabin + white trim + 360° watch glass
      a.b('lifeguardBlue', 0, 3.22, -0.3, 3.6, 1.35, 3.6, 0);
      a.b('storeGlass', 0, 4.55, -0.3, 3.4, 1.15, 3.4, 0);
      a.b('white', 0, 5.65, -0.2, 4.5, 0.28, 4.8, 0, 0.12);
      a.b('dinerRed', 0, 3.7, 1.54, 1.1, 0.32, 0.12, 0);
    }
  ),

  // 10) Bridge Parapets & Under-Deck Concrete Support Piers (placed strictly outside road!)
  bridge_span: defSample(
    { id: 'bridge_span', category: 'infra', label: '교량 난간 · 교각', w: 15, d: 24, h: 4.0 },
    (a) => {
      // Twin concrete parapets + steel guard railings flanking a 12.2m road clear width
      for (const sx of [-7.1, 7.1]) {
        a.b('concrete', sx, -0.6, 0, 0.72, 1.55, 24.0, 0.14);
        a.b('brushedSteel', sx, 1.18, 0, 0.14, 0.14, 24.0, 0);
        for (let rz = -10.5; rz <= 10.5; rz += 3.5) a.b('brushedSteel', sx, 0.9, rz, 0.12, 0.42, 0.12, 0);
        // Under-deck piers going down into estuary/slope
        for (const pz of [-8.0, 8.0]) a.cyl('concrete', 0.85, 1.05, 8.0, 8, sx, -4.4, pz);
      }
    }
  ),

  // 11) Mountain Stone Tunnel Portal Archway (clears 10m wide × 6.4m tall roadway!)
  tunnel_portal: defSample(
    { id: 'tunnel_portal', category: 'infra', label: '산악 터널 입구 포털', w: 18, d: 8, h: 9.5 },
    (a) => {
      // Heavy stone side wing buttresses strictly outside +/-6.2m clearance
      for (const sx of [-7.6, 7.6]) a.b('civicStone', sx, -3.5, 0, 3.2, 11.8, 7.2, 0.1);
      // High overhead portal lintel (bottom at +6.4m so trucks/buses clear easily!)
      a.b('civicStone', 0, 6.4, 0, 18.4, 2.8, 7.0, 0.1);
      a.b('limestoneTrim', 0, 9.15, 0, 19.2, 0.45, 7.6, 0.12);
      a.b('hazard', 0, 6.32, 3.55, 12.2, 0.36, 0.12, 0.25);
      a.b('hazard', 0, 6.32, -3.55, 12.2, 0.36, 0.12, 0.25);
    }
  ),

  // 12) California Timber Utility / Power Pole
  utility_pole: defSample(
    { id: 'utility_pole', category: 'street', label: '전신주 (배전)', w: 2.8, d: 1.2, h: 10.6 },
    (a) => {
      a.cyl('trunk', 0.14, 0.20, 11.4, 6, 0, 4.9, 0);
      a.b('trunk', 0, 9.8, 0, 2.8, 0.16, 0.16, 0.14);
      a.b('trunk', 0, 8.7, 0, 2.2, 0.15, 0.15, 0.14);
      for (const ix of [-1.15, -0.55, 0.55, 1.15]) a.cyl('white', 0.06, 0.08, 0.24, 6, ix, 10.05, 0);
      a.cyl('roofGray', 0.28, 0.28, 0.95, 8, 0.38, 7.8, 0);
    }
  ),

  // 13) Three-Rail Weathered Wooden Ranch Fence
  ranch_fence: defSample(
    { id: 'ranch_fence', category: 'farm', label: '목책 담장', w: 18, d: 0.4, h: 1.45 },
    (a) => {
      for (let x = -9; x <= 9; x += 3) a.b('wood', x, -0.5, 0, 0.18, 1.95, 0.18, 0.16);
      for (const ry of [0.42, 0.85, 1.26]) a.b('wood', 0, ry, 0.08, 18.2, 0.12, 0.06, 0.16);
    }
  ),

  // 14) Southern California Stucco & Stone Garden Wall
  stone_wall: defSample(
    { id: 'stone_wall', category: 'street', label: '석재 · 스타코 담장', w: 14, d: 0.7, h: 1.85 },
    (a) => {
      a.b('civicStone', 0, -0.6, 0, 14.0, 2.1, 0.45, 0.14);
      a.b('terracotta', 0, 1.5, 0, 14.2, 0.16, 0.62, 0.16);
      for (const px of [-6.9, 0, 6.9]) {
        a.b('civicStone', px, -0.6, 0, 0.75, 2.35, 0.75, 0.14);
        a.b('limestoneTrim', px, 1.75, 0, 0.88, 0.14, 0.88, 0.12);
      }
    }
  ),

  // 15) Surface Parking Lot with Stalls, Light Poles & Parked Prop Cars
  parking_lot: defSample(
    { id: 'parking_lot', category: 'urban', label: '지상 주차장', w: 32, d: 20, h: 6.5, mapColor: '#69727c' },
    (a) => {
      a.b('parkingLot', 0, -0.5, 0, 32.0, 0.62, 20.0, 0.055);
      // Perimeter concrete curbs & twin parking light poles
      a.b('limestoneTrim', 0, 0.05, -9.9, 32.2, 0.2, 0.35, 0.12);
      a.b('limestoneTrim', 0, 0.05, 9.9, 32.2, 0.2, 0.35, 0.12);
      for (const lx of [-10, 10]) {
        a.cyl('darkMetal', 0.1, 0.14, 6.4, 6, lx, 3.2, -9.4);
        a.b('lampGlow', lx, 6.3, -8.8, 0.85, 0.16, 1.2, 0);
      }
      // 4 stylized parked prop sedans in painted stalls
      const cars = [
        [-11.5, -6.2, 'steelBlue'], [-3.5, -6.2, 'white'],
        [4.5, 6.2, 'dinerRed'], [12.0, 6.2, 'steelTeal'],
      ];
      for (const [cx, cz, mat] of cars) {
        a.b(mat, cx, 0.35, cz, 2.0, 0.75, 4.4, 0);
        a.b(mat, cx, 1.05, cz - 0.2, 1.75, 0.58, 2.2, 0);
        a.b('storeGlass', cx, 1.08, cz - 0.2, 1.79, 0.46, 1.85, 0);
        for (const wx of [-0.95, 0.95]) for (const wz of [-1.35, 1.35]) a.b('darkMetal', cx + wx, 0.12, cz + wz, 0.24, 0.52, 0.52, 0);
      }
    }
  ),

  // 16) Octagonal Coastal Park Gazebo / Pavilion
  park_gazebo: defSample(
    { id: 'park_gazebo', category: 'park', label: '공원 정자 · 파빌리온', w: 9, d: 9, h: 5.6 },
    (a) => {
      a.cyl('civicStone', 4.4, 4.8, 1.5, 8, 0, -0.35, 0);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        a.cyl('wood', 0.16, 0.18, 3.2, 6, Math.cos(ang) * 3.7, 2.0, Math.sin(ang) * 3.7);
      }
      a.cone('terracotta', 4.9, 2.1, 8, 0, 4.65, 0);
      a.b('wood', 0, 0.8, -2.2, 2.8, 0.16, 0.6, 0.2);
      a.b('wood', 0, 0.8, 2.2, 2.8, 0.16, 0.6, 0.2);
    }
  ),

  // 17) Lake Park / Hillcrest Camping Site (Tents + Picnic Table + Campfire)
  camp_site: defSample(
    { id: 'camp_site', category: 'park', label: '캠핑 사이트', w: 12, d: 10, h: 2.6 },
    (a) => {
      // Twin colorful dome tents
      a.dome('tentOrange', 2.0, -3.2, -0.1, -1.8, 8);
      a.dome('tentTeal', 1.85, 3.2, -0.1, -2.2, 8);
      // Wooden picnic table
      a.b('wood', 0.0, 0.72, 2.4, 2.4, 0.14, 1.1, 0.24);
      a.b('wood', 0.0, 0.42, 1.55, 2.4, 0.12, 0.36, 0.24);
      a.b('wood', 0.0, 0.42, 3.25, 2.4, 0.12, 0.36, 0.24);
      for (const lx of [-0.9, 0.9]) a.b('wood', lx, 0.0, 2.4, 0.16, 0.74, 1.7, 0.2);
      // Stone fire ring
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        a.b('rock', Math.cos(ang) * 0.75, -0.05, 0.0 + Math.sin(ang) * 0.75, 0.35, 0.32, 0.35, 0.2);
      }
    }
  ),

  // 18) Sunset Beach Umbrella, Lounge & Surfboard Cluster
  beach_cluster: defSample(
    { id: 'beach_cluster', category: 'maritime', label: '해변 파라솔 · 서프보드', w: 8, d: 6, h: 2.9 },
    (a) => {
      const umbs = [[-2.4, -0.5, 'umbrellaCyan'], [2.4, 0.6, 'umbrellaPink']];
      for (const [ux, uz, mat] of umbs) {
        a.cyl('white', 0.06, 0.06, 2.7, 6, ux, 1.1, uz);
        a.cone(mat, 1.9, 0.68, 8, ux, 2.5, uz);
        a.b('white', ux, 0.22, uz + 1.15, 0.82, 0.12, 1.95, 0);
      }
      // Upright colorful surfboards planted in sand
      a.b('umbrellaYellow', 0.0, -0.1, -1.6, 0.56, 2.1, 0.12, 0, 0.08, 0.2, 0.12);
      a.b('lifeguardBlue', 0.68, -0.1, -1.7, 0.56, 2.0, 0.12, 0, -0.06, -0.15, -0.1);
    }
  ),

  // 19) Floating Marina Wooden Finger Pier + Moored Coastal Yacht
  marina_slip: defSample(
    { id: 'marina_slip', category: 'maritime', label: '마리나 부두 · 요트', w: 14, d: 18, h: 12.5 },
    (a) => {
      // Floating timber finger dock + pilings (sits at y = 0 water plane!)
      a.b('wood', 0, 0.45, 0, 2.6, 0.42, 17.0, 0.22);
      for (const pz of [-7.5, 0, 7.5]) a.cyl('trunk', 0.22, 0.26, 6.2, 7, 0, -0.8, pz);
      // Sleek moored white & navy coastal yacht alongside (+X)
      a.b('white', 4.6, 0.05, 1.0, 4.0, 1.45, 13.0, 0);
      a.b('steelBlue', 4.6, 0.0, 1.0, 4.15, 0.35, 13.1, 0);
      a.b('white', 4.6, 1.45, -0.5, 3.0, 1.4, 6.2, 0);
      a.b('storeGlass', 4.6, 1.75, -0.3, 3.12, 0.72, 4.8, 0);
      a.cyl('brushedSteel', 0.08, 0.12, 11.2, 6, 4.6, 7.1, 0.4);
    }
  ),

  // 20) Moored Coastal Ferry / Container Freighter Ship
  harbor_ship: defSample(
    { id: 'harbor_ship', category: 'maritime', label: '항구 대형 선박', w: 16, d: 64, h: 18.0 },
    (a) => {
      // Sculpted ship hull + crimson waterline boot + bow flare (at y = 0 ocean!)
      a.b('darkMetal', 0, -1.2, 0, 15.2, 5.4, 56.0, 0.08);
      a.b('dinerRed', 0, -1.3, 0, 15.5, 1.45, 56.4, 0);
      a.cone('darkMetal', 7.6, 11.0, 4, 0, 1.5, 33.5, Math.PI * 0.5, Math.PI * 0.25);
      // Multi-deck white bridge superstructure at stern (-Z)
      a.b('white', 0, 4.2, -19.5, 13.4, 6.4, 12.0, 0.08);
      a.b('white', 0, 10.6, -19.0, 14.6, 2.8, 9.2, 0.08);
      a.b('storeGlass', 0, 11.3, -14.3, 13.8, 1.45, 0.25, 0);
      a.cyl('steelBlue', 1.4, 1.8, 5.2, 10, 0, 15.8, -21.5);
      a.cyl('dinerRed', 1.45, 1.52, 1.1, 10, 0, 17.8, -21.5);
      // Cargo container stacks on main deck
      const matsArr = ['steelRed', 'steelBlue', 'steelTeal', 'steelAmber', 'steelOrange'];
      for (let r = 0; r < 3; r++) for (let c = -1; c <= 1; c++) {
        a.b(matsArr[(r * 3 + c + 4) % matsArr.length], c * 3.8, 4.2, -6 + r * 12.6, 3.2, 3.0, 11.8, 0.22);
        if ((r + c) % 2 === 0) a.b(matsArr[(r + c + 6) % matsArr.length], c * 3.8, 7.2, -6 + r * 12.6, 3.2, 3.0, 11.8, 0.22);
      }
    }
  ),

  // 21) Floating Harbor Channel Navigation Buoy
  nav_buoy: defSample(
    { id: 'nav_buoy', category: 'maritime', label: '항로 부표', w: 2.6, d: 2.6, h: 4.2 },
    (a) => {
      a.cyl('dinerRed', 1.15, 1.25, 1.35, 10, 0, 0.2, 0);
      a.cyl('dinerRed', 0.35, 0.72, 2.2, 6, 0, 1.9, 0);
      a.sphere('neonGreen', 0.26, 0, 3.25, 0, 6);
    }
  ),

  // 22) Parked Regional Coastal Aircraft (Big Echo Airport Apron)
  parked_aircraft: defSample(
    { id: 'parked_aircraft', category: 'facility', label: '주기 항공기', w: 21, d: 20, h: 6.4 },
    (a) => {
      // Sleek white fuselage + nose cone + cockpit glass
      a.cyl('white', 1.35, 1.35, 15.2, 12, 0, 2.35, 0, Math.PI * 0.5);
      a.cone('white', 1.35, 3.4, 12, 0, 2.35, 9.3, Math.PI * 0.5);
      a.cone('white', 1.35, 4.2, 12, 0, 2.35, -9.7, -Math.PI * 0.5);
      a.b('storeGlass', 0, 2.6, 7.8, 1.75, 0.65, 1.8, 0);
      a.b('steelBlue', 0, 2.25, 0, 2.75, 0.26, 14.8, 0);
      // Swept main wings + twin underwing engine nacelles + vertical blue tail fin
      a.b('white', 0, 1.85, 0.8, 20.4, 0.26, 3.2, 0);
      a.b('white', 0, 2.45, -8.8, 7.4, 0.2, 1.6, 0);
      a.b('steelBlue', 0, 3.2, -8.4, 0.28, 3.8, 3.2, 0, -0.35);
      for (const ex of [-4.2, 4.2]) a.cyl('brushedSteel', 0.58, 0.64, 2.8, 10, ex, 1.35, 1.6, Math.PI * 0.5);
      // Tricycle landing gear
      a.cyl('darkMetal', 0.14, 0.14, 1.4, 6, 0, 0.7, 6.8);
      for (const gx of [-2.2, 2.2]) a.cyl('darkMetal', 0.16, 0.16, 1.4, 6, gx, 0.7, 0.2);
    }
  ),

  // 23) Farm Valley Tractor & Golden Hay Bale Cluster
  farm_tractor: defSample(
    { id: 'farm_tractor', category: 'farm', label: '농기계 · 건초 더미', w: 9, d: 8, h: 3.1 },
    (a) => {
      // Classic red California farm tractor
      a.b('dinerRed', -1.8, 0.9, 0.2, 1.8, 1.1, 3.4, 0);
      a.b('storeGlass', -1.8, 1.95, -0.6, 1.65, 1.15, 1.5, 0);
      a.b('dinerRed', -1.8, 3.05, -0.6, 1.8, 0.16, 1.7, 0);
      a.cyl('darkMetal', 0.08, 0.08, 1.5, 6, -2.5, 2.5, 1.1);
      for (const sx of [-2.85, -0.75]) {
        a.cyl('darkMetal', 0.82, 0.82, 0.45, 10, sx, 0.82, -0.9, 0, 0, Math.PI * 0.5);
        a.cyl('darkMetal', 0.48, 0.48, 0.34, 8, sx, 0.48, 1.55, 0, 0, Math.PI * 0.5);
      }
      // Stacked golden cylindrical hay bales & wooden crate
      a.cyl('bunGold', 0.95, 0.95, 1.7, 10, 2.2, 0.95, -1.2, 0, 0, Math.PI * 0.5);
      a.cyl('bunGold', 0.95, 0.95, 1.7, 10, 2.2, 0.95, 0.9, 0, 0, Math.PI * 0.5);
      a.cyl('bunGold', 0.95, 0.95, 1.7, 10, 2.2, 2.45, -0.15, 0, 0, Math.PI * 0.5);
      a.b('wood', 2.4, 0.0, 2.8, 1.6, 1.1, 1.4, 0.24);
    }
  ),

  // 24) Aviation Helipad Landing Zone (Concrete Pad + Yellow Ring & H + Corner Beacons + Windsock)
  helipad: defSample(
    { id: 'helipad', category: 'aviation', label: '헬리콥터 착륙장 (H)', w: 16.5, d: 16.5, h: 0.45, mapColor: '#475569' },
    (a) => {
      // Concrete foundation skirt & raised landing deck (flush at y = 0.36m)
      a.b('concrete', 0, -2.4, 0, 16.8, 2.74, 16.8, 0.12);
      // Top painted H pad surface (exact 0..1 UVs so the whole H & yellow circle map cleanly!)
      a.b('helipad', 0, 0.34, 0, 16.0, 0.04, 16.0, 0);
      // 4 perimeter corner aviation safety lights & bumper curbs
      for (const sx of [-7.6, 7.6]) {
        for (const sz of [-7.6, 7.6]) {
          a.b('darkMetal', sx, 0.36, sz, 0.55, 0.24, 0.55, 0);
          a.sphere('beaconRed', 0.16, sx, 0.72, sz, 7);
        }
      }
      // Corner windsock pole + orange/white segmented wind cone
      a.cyl('brushedSteel', 0.06, 0.08, 4.4, 7, 8.0, 2.55, -8.0);
      a.cone('steelOrange', 0.26, 0.9, 8, 8.55, 4.55, -8.0, 0, 0, -Math.PI * 0.46);
      a.cone('white', 0.18, 0.65, 8, 9.15, 4.48, -8.0, 0, 0, -Math.PI * 0.46);
    }
  ),
};

export const BUILDING_SAMPLE_IDS = Object.keys(BUILDING_SAMPLES);
export const OBJECT_SAMPLE_IDS = Object.keys(OBJECT_SAMPLES);
export const ALL_SAMPLES = { ...BUILDING_SAMPLES, ...OBJECT_SAMPLES };

// =========================================================================
// 3. SPATIALLY-CHUNKED INSTANCED RENDERER + ANIMATED ROTOR / RADAR BUILDER
// =========================================================================
export function commitSamplePlacements(scene, mats, placements) {
  // Group placements by (sampleId, quadrantKey) for coarse frustum culling & ultra-low draw calls
  const groups = new Map();
  const animatedRotors = [];
  const animatedRadars = [];

  for (const p of placements) {
    const sample = ALL_SAMPLES[p.sampleId];
    if (!sample) continue;
    const qx = Math.floor(p.x / 1000), qz = Math.floor(p.z / 1000);
    const gKey = `${p.sampleId}:${qx}:${qz}`;
    if (!groups.has(gKey)) groups.set(gKey, { sample, items: [] });
    groups.get(gKey).items.push(p);

    // Attach animated wind turbine 3-blade rotor
    if (p.sampleId === 'wind_turbine') {
      const hub = new THREE.Group();
      const s = p.scale || 1;
      const rotY = p.rotY || 0;
      const rzOff = sample.rotorZ * s;
      hub.position.set(p.x + Math.sin(rotY) * rzOff, p.y + sample.rotorY * s, p.z + Math.cos(rotY) * rzOff);
      hub.rotation.y = rotY;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.05 * s, 2.4 * s, 8), mats.white);
      cone.rotation.x = Math.PI * 0.5;
      cone.position.z = 0.8 * s;
      hub.add(cone);
      const bladeGeo = new THREE.BoxGeometry(0.95 * s, 19.5 * s, 0.24 * s);
      bladeGeo.translate(0, 10.0 * s, 0);
      for (let b = 0; b < 3; b++) {
        const arm = new THREE.Mesh(bladeGeo, mats.white);
        arm.rotation.z = (b / 3) * Math.PI * 2;
        hub.add(arm);
      }
      hub.userData.phase = (p.x * 0.13 + p.z * 0.07) % 6.28;
      scene.add(hub);
      animatedRotors.push(hub);
    }

    // Attach rotating airport ATC radar bar
    if (p.sampleId === 'airport_tower') {
      const radar = new THREE.Group();
      const s = p.scale || 1;
      radar.position.set(p.x, p.y + 35.1 * s, p.z);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6 * s, 0.62 * s, 0.36 * s), mats.brushedSteel);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.3 * s, 1.3 * s, 6), mats.darkMetal);
      mast.position.y = -0.5 * s;
      radar.add(bar, mast);
      scene.add(radar);
      animatedRadars.push(radar);
    }
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const flatNoShadow = new Set(['parkingLot', 'sportsField', 'orchardRow', 'asphalt', 'poolWater']);

  for (const { sample, items } of groups.values()) {
    for (const [matKey, geo] of sample.layers.entries()) {
      const mat = mats[matKey];
      if (!mat) continue;
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      const allowTint = sample.tintMat && matKey === sample.tintMat;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.rotY || 0, 0);
        dummy.scale.set(it.sx || it.scale || 1, it.sy || it.scale || 1, it.sz || it.scale || 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (mesh.setColorAt) {
          col.setHex(allowTint && it.tint ? it.tint : 0xffffff);
          mesh.setColorAt(i, col);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = true;
      mesh.castShadow = !flatNoShadow.has(matKey) && sample.category !== 'park' && sample.id !== 'utility_pole';
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }

  return { animatedRotors, animatedRadars };
}
