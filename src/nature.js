import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  WORLD_HALF, SEA_STACKS, LANDMARKS,
  getTerrainHeight, getTerrainNormal, getBeachFactor, getTerrainNoise, isOnRoad,
} from './terrain.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function prepGeo(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const key of Object.keys(out.attributes)) {
    if (key !== 'position' && key !== 'normal') out.deleteAttribute(key);
  }
  return out;
}

// Sculpted angular California coastal sandstone / granite cliff boulder geometry
function makeCragGeo(seed = 1, tall = false) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.getAttribute('position');
  const rng = makeRng(seed);
  // Deterministic angular rock planes + stratified flattening
  const planes = Array.from({ length: 6 }, () => {
    const a = rng() * Math.PI * 2, b = (rng() - 0.5) * Math.PI;
    return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b), 0.72 + rng() * 0.24];
  });
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Flatten underside slightly, taper top if tall spire
    if (y < -0.35) y = -0.35 + (y + 0.35) * 0.45;
    if (tall && y > 0) {
      const t = 1 - y * 0.42;
      x *= t; z *= t; y *= 1.55;
    }
    const n = 0.84 + 0.24 * Math.sin(x * 3.7 + z * 2.9 + seed) * Math.cos(y * 3.1 - x * 2.3);
    x *= n; y *= n; z *= n;
    for (const [px, py, pz, lim] of planes) {
      const d = x * px + y * py + z * pz;
      if (d > lim) {
        const push = (d - lim) * 0.58;
        x -= px * push; y -= py * push; z -= pz * push;
      }
    }
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// Multi-tier California conifer pine canopy (without trunk so trunk & foliage tint separately!)
function makePineCanopyGeo() {
  const c1 = new THREE.ConeGeometry(2.7, 4.6, 7); c1.translate(0, 4.1, 0);
  const c2 = new THREE.ConeGeometry(2.1, 4.0, 7); c2.translate(0, 6.6, 0);
  const c3 = new THREE.ConeGeometry(1.35, 3.2, 7); c3.translate(0, 8.9, 0);
  return mergeGeometries([prepGeo(c1), prepGeo(c2), prepGeo(c3)], false);
}

// Broad gnarled Southern California Coast Live Oak canopy
function makeOakCanopyGeo() {
  const parts = [
    [0, 4.8, 0, 2.9, 2.0, 2.7],
    [-1.7, 4.2, 0.9, 2.0, 1.6, 1.9],
    [1.8, 4.3, -0.7, 2.1, 1.55, 2.0],
    [0.3, 5.8, -0.8, 2.0, 1.45, 1.9],
    [-0.6, 4.6, -1.5, 1.7, 1.35, 1.6],
  ].map(([x, y, z, sx, sy, sz]) => {
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return prepGeo(g);
  });
  return mergeGeometries(parts, false);
}

// Multi-tuft Mediterranean chaparral shrub geometry
function makeShrubGeo() {
  const parts = [
    [0, 0.55, 0, 1.15, 0.72, 1.05],
    [0.75, 0.42, 0.45, 0.78, 0.58, 0.74],
    [-0.68, 0.46, -0.35, 0.84, 0.62, 0.8],
  ].map(([x, y, z, sx, sy, sz]) => {
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return prepGeo(g);
  });
  return mergeGeometries(parts, false);
}

// Coastal California cactus / agave cluster
function makeCactusGeo() {
  const parts = [
    [0, 1.15, 0, 0.24, 2.3, 0.24, 0, 0],
    [0.36, 1.35, 0, 0.17, 1.0, 0.17, 0, -0.35],
    [-0.34, 1.15, 0.12, 0.16, 0.85, 0.16, 0.12, 0.38],
  ].map(([x, y, z, sx, sy, sz, rx, rz]) => {
    const g = new THREE.CylinderGeometry(sx * 0.85, sx, sy, 6);
    g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    return prepGeo(g);
  });
  return mergeGeometries(parts, false);
}

// Coastal Beach Palm crown geometry (10 arched fronds)
function makePalmCrownGeo() {
  const fronds = [];
  for (let j = 0; j < 10; j++) {
    const a = j * 2.399;
    const verts = [];
    const leaf = (k, side) => {
      const t = k / 5, len = j % 2 ? 3.5 : 2.85;
      return [
        side * 0.52 * Math.sin(t * Math.PI),
        t * (j % 2 ? 2.7 : 3.9) - t * t * 3.9 - (side ? 0.12 : 0) * Math.sin(t * Math.PI),
        t * len,
      ];
    };
    for (let k = 0; k < 5; k++) {
      for (const side of [-1, 1]) {
        verts.push(
          ...leaf(k, 0), ...leaf(k + 1, 0), ...leaf(k, side),
          ...leaf(k + 1, 0), ...leaf(k + 1, side), ...leaf(k, side)
        );
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.rotateY(a);
    g.translate(0, 7.6, 0);
    g.computeVertexNormals();
    fronds.push(prepGeo(g));
  }
  return mergeGeometries(fronds, false);
}

export function buildNature(scene, textures, detailMeshes, isPointBlocked = null) {
  const rng = makeRng(20261222);

  // Exclusion helper: keep roads, inner core, airfield, harbor apron, farms, parks & residential blocks clear!
  function isUrbanOrBuilt(x, z) {
    if (Math.abs(x) < 560 && Math.abs(z) < 340) return true;
    // Big Echo Airfield runway, terminal & hangars
    if (x > 1345 && x < 1615 && z > -400 && z < 400) return true;
    // Farm Valley crop blocks
    if (x > 610 && x < 1455 && z > -1355 && z < -415) return true;
    // South Harbor & Industrial Warehouse / Power Plant basins
    if (x > -760 && x < 110 && z > 960 && z < 1115) return true;
    if (x > 580 && x < 1315 && z > 1090 && z < 1375) return true;
    // Residential Westside, Eastside, Riverside & Pinehill subdivisions
    if (x > -1445 && x < -525 && z > -240 && z < 835 && Math.hypot(x + 1128, z - 538) > 135) return true;
    if (x > 615 && x < 1380 && z > -240 && z < 985) return true;
    if (x > -555 && x < 155 && z > 385 && z < 995) return true;
    if (x > -1045 && x < -545 && z > -635 && z < -345) return true;
    // North Cove & East Hills villa grids
    if (x > -1525 && x < -1115 && z > -765 && z < -525) return true;
    if (x > 1005 && x < 1415 && z > 555 && z < 945) return true;
    // Landmarks safety buffer
    for (const k of ['plaza', 'cape', 'airfield', 'farms', 'laguna', 'point', 'port', 'lake', 'beachWest', 'crest', 'cityHall', 'pinehill', 'cliffside']) {
      const lm = LANDMARKS[k];
      if (lm && Math.hypot(x - lm.x, z - lm.z) < 36) return true;
    }
    return false;
  }

  const cliffList = [];   // [x, y, z, sx, sy, sz, rx, ry, rz, hex]
  const spireList = [];   // Tall jagged coastal cliff & sea stack spires
  const pineList = [];    // [x, y, z, s, ry, hex]
  const oakList = [];     // [x, y, z, s, ry, hex]
  const shrubList = [];   // [x, y, z, s, ry, hex]
  const cactusList = [];  // [x, y, z, s, ry, hex]
  const palmList = [];    // [x, y, z, s, ry, lean]

  const rockPalette = [0x8b8070, 0x7b7266, 0x998b76, 0x6c655c, 0x83796c];
  const wetRockPalette = [0x4c4a46, 0x57544f, 0x625e57];
  const pinePalette = [0x264d2b, 0x315a30, 0x3d6634, 0x224426];
  const oakPalette = [0x35532c, 0x436235, 0x4f6d3a, 0x2d4826];
  const shrubPalette = [0x586d39, 0x6e7b42, 0x83824a, 0x4a6133];

  // 1) SEA STACKS & OFFSHORE ROCKY SKERRIES (craggy wave-washed spires & companion boulders!)
  for (const st of SEA_STACKS) {
    spireList.push([
      st.x, getTerrainHeight(st.x, st.z) * 0.35, st.z,
      st.r * 0.55, st.h * 0.72, st.r * 0.5,
      (rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25,
      wetRockPalette[Math.floor(rng() * wetRockPalette.length)],
    ]);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rng() * 0.8;
      const d = st.r * (0.45 + rng() * 0.95);
      const bx = st.x + Math.cos(a) * d, bz = st.z + Math.sin(a) * d;
      const by = Math.max(-1.6, getTerrainHeight(bx, bz));
      const s = 3.5 + rng() * (st.r * 0.38);
      cliffList.push([
        bx, by + s * 0.15, bz,
        s * (0.9 + rng() * 0.6), s * (0.65 + rng() * 0.7), s * (0.9 + rng() * 0.6),
        (rng() - 0.5) * 0.5, rng() * Math.PI * 2, (rng() - 0.5) * 0.5,
        wetRockPalette[Math.floor(rng() * wetRockPalette.length)],
      ]);
    }
  }

  // 2) COASTAL CLIFF ROCKS, SHORELINE BOULDERS, PALMS, TREES, CHAPARRAL & CACTI
  //    Sample broadly across the 4km island and place each natural formation strictly in its real ecological niche!
  for (let i = 0; i < 16500; i++) {
    const x = rng() * 3920 - 1960;
    const z = rng() * 3920 - 1960;
    const y = getTerrainHeight(x, z);
    if (y < -1.1) continue;

    // Coastal palms around Lake Park shoreline & Sunset Beach / North Cove!
    const distLake = Math.hypot(x + 1128, z - 538);
    if (distLake > 72 && distLake < 126 && y > 0.8 && y < 4.5 && !isOnRoad(x, z, 9)) {
      if (palmList.length < 260 && rng() < 0.35) {
        palmList.push([x, y, z, 0.88 + rng() * 0.48, rng() * Math.PI * 2, (rng() - 0.5) * 0.12]);
      } else if (oakList.length < 1500 && rng() < 0.25) {
        oakList.push([x, y, z, 0.78 + rng() * 0.45, rng() * Math.PI * 2, oakPalette[Math.floor(rng() * oakPalette.length)]]);
      }
      continue;
    }

    if (isUrbanOrBuilt(x, z) || isOnRoad(x, z, 11)) continue;
    if (isPointBlocked && isPointBlocked(x, z, 3.6, y + 1.0)) continue;

    const nrm = getTerrainNormal(x, z);
    const slope = 1 - nrm.y;
    const beach = getBeachFactor(x, z);
    const noise = getTerrainNoise(x, z);

    // A) Rocky Shoreline Boulders & Sea Cliff Outcrops (craggy Catalina coast — rooted deeply into slope!)
    if (y < 24 && beach < 0.35 && slope > 0.14) {
      if (cliffList.length < 1800 && rng() < 0.55) {
        const isTidal = y < 2.2;
        const s = isTidal ? (2.4 + rng() * 6.4) : (3.0 + rng() * 7.5);
        const sink = s * (0.42 + slope * 0.95);
        const pal = isTidal ? wetRockPalette : rockPalette;
        cliffList.push([
          x - nrm.x * s * 0.35, y - sink, z - nrm.z * s * 0.35,
          s * (0.9 + rng() * 0.65), s * (0.75 + rng() * 0.72), s * (0.9 + rng() * 0.65),
          (rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35,
          pal[Math.floor(rng() * pal.length)],
        ]);
      }
      if (y < 14 && slope > 0.32 && spireList.length < 280 && rng() < 0.16) {
        const s = 4.2 + rng() * 7.2;
        spireList.push([
          x, y - s * (0.55 + slope * 0.8), z,
          s * (0.75 + rng() * 0.5), s * (1.2 + rng() * 0.9), s * (0.75 + rng() * 0.5),
          (rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22,
          rockPalette[Math.floor(rng() * rockPalette.length)],
        ]);
      }
      continue;
    }

    // B) Beachfront California Fan Palms along Sunset Beach, North Cove & sandy pocket coves!
    if (beach > 0.45 && y >= 1.7 && y <= 5.2 && slope < 0.16) {
      if (!(x < -1500 && Math.abs(z - 32) < 18) && palmList.length < 280 && rng() < 0.28) {
        palmList.push([x, y - 0.25, z, 0.92 + rng() * 0.52, rng() * Math.PI * 2, (rng() - 0.5) * 0.16]);
      }
      continue;
    }

    if (y < 3.0) continue;

    // C) Steep Mountain Cliff Boulders & Granite Outcrops (deeply embedded along normal so zero floating!)
    if (slope > 0.22 && slope < 0.42) {
      if (cliffList.length < 2200 && rng() < 0.30) {
        const s = 2.4 + rng() * 6.2;
        cliffList.push([
          x - nrm.x * s * 0.45, y - s * (0.55 + slope * 0.9), z - nrm.z * s * 0.45,
          s * (0.95 + rng() * 0.55), s * (0.8 + rng() * 0.65), s * (0.95 + rng() * 0.55),
          (rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35,
          rockPalette[Math.floor(rng() * rockPalette.length)],
        ]);
      }
      continue;
    }

    // Gully check: Catalina trees cluster richly in sheltered mountain valleys & north-facing hollows!
    const avgNbr = (getTerrainHeight(x + 10, z) + getTerrainHeight(x - 10, z) +
                    getTerrainHeight(x, z + 10) + getTerrainHeight(x, z - 10)) * 0.25;
    const inGully = avgNbr - y > 0.12;

    // D) Conifer Pines (Hillcrest mountains, high ridges, shaded canyons & upper foothills)
    if (y > 26 && y < 490 && slope < 0.27 && pineList.length < 1850) {
      const chance = (inGully ? 0.55 : 0.24) * (0.65 - noise * 0.45);
      if (rng() < chance) {
        const s = (0.85 + rng() * 0.85) * (y > 280 ? 0.82 : 1.0);
        pineList.push([x, y - 0.3, z, s, rng() * Math.PI * 2, pinePalette[Math.floor(rng() * pinePalette.length)]]);
        continue;
      }
    }

    // E) California Coast Live Oaks (foothills, lower mountain canyons, East Hills, Cliffside & South Point)
    if (y > 4.5 && y < 220 && slope < 0.23 && oakList.length < 1450) {
      const chance = (inGully ? 0.48 : 0.18) * (0.65 - noise * 0.4);
      if (rng() < chance) {
        const s = 0.85 + rng() * 0.72;
        oakList.push([x, y - 0.25, z, s, rng() * Math.PI * 2, oakPalette[Math.floor(rng() * oakPalette.length)]]);
        continue;
      }
    }

    // F) Mediterranean Chaparral Shrubs (warm hillsides, bluff tops & dry chaparral ridges)
    if (y > 3.5 && y < 440 && slope < 0.30 && shrubList.length < 2400 && rng() < 0.36) {
      const s = 0.85 + rng() * 1.45;
      shrubList.push([x, y - 0.12, z, s, rng() * Math.PI * 2, shrubPalette[Math.floor(rng() * shrubPalette.length)]]);
      continue;
    }

    // G) Coastal Cacti on dry sun-baked southern coastal bluffs & rocky ridges
    if (y > 6 && y < 140 && (z > 450 || noise > 0.18) && slope < 0.24 && cactusList.length < 360 && rng() < 0.08) {
      cactusList.push([x, y - 0.08, z, 0.75 + rng() * 0.65, rng() * Math.PI * 2, 0x4d733e]);
    }
  }

  // Helper to instantiate meshes with per-instance color cleanly
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  function makeInstanced(geo, mat, items, fillFn, isDetail = false) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    for (let i = 0; i < items.length; i++) {
      fillFn(items[i], dummy, col);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.castShadow = !isDetail;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    if (isDetail) detailMeshes.push(mesh);
  }

  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.terrainDetailTex,
    bumpMap: textures.terrainBumpTex,
    bumpScale: 0.28,
    roughness: 0.94,
    metalness: 0.03,
  });
  const foliageMat = new THREE.MeshStandardMaterial({ roughness: 0.90, metalness: 0.02 });
  const palmFrondMat = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x624835, roughness: 0.94 });

  // 1. Coastal Cliff Boulders & Sea Stack Spires
  makeInstanced(makeCragGeo(17, false), rockMat, cliffList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]);
    d.scale.set(it[3], it[4], it[5]);
    d.rotation.set(it[6], it[7], it[8]);
    c.setHex(it[9]);
  }, false);

  makeInstanced(makeCragGeo(53, true), rockMat, spireList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]);
    d.scale.set(it[3], it[4], it[5]);
    d.rotation.set(it[6], it[7], it[8]);
    c.setHex(it[9]);
  }, false);

  // 2. Mountain Conifer Pines (trunks + canopies)
  const pineTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 3.4, 6);
  pineTrunkGeo.translate(0, 1.5, 0);
  makeInstanced(pineTrunkGeo, trunkMat, pineList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(0xffffff);
  }, false);
  makeInstanced(makePineCanopyGeo(), foliageMat, pineList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(it[5]);
  }, false);

  // 3. California Coast Live Oaks (trunks + broad gnarled canopies)
  const oakTrunkGeo = new THREE.CylinderGeometry(0.32, 0.56, 3.6, 6);
  oakTrunkGeo.translate(0, 1.6, 0);
  makeInstanced(oakTrunkGeo, trunkMat, oakList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(0xdfd3c4);
  }, false);
  makeInstanced(makeOakCanopyGeo(), foliageMat, oakList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(it[5]);
  }, false);

  // 4. Coastal Beach Palms (trunks + arched frond crowns)
  const palmTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 7.8, 7);
  palmTrunkGeo.translate(0, 3.8, 0);
  makeInstanced(palmTrunkGeo, trunkMat, palmList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(it[5], it[4], it[5] * 0.5);
    c.setHex(0xf2e4d2);
  }, false);
  makeInstanced(makePalmCrownGeo(), palmFrondMat, palmList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(it[5], it[4], it[5] * 0.5);
    c.setHex(0x4c9142);
  }, false);

  // 5. Mediterranean Chaparral Shrubs & Coastal Cacti (detail layer)
  makeInstanced(makeShrubGeo(), foliageMat, shrubList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(it[5]);
  }, true);

  makeInstanced(makeCactusGeo(), foliageMat, cactusList, (it, d, c) => {
    d.position.set(it[0], it[1], it[2]); d.scale.setScalar(it[3]); d.rotation.set(0, it[4], 0);
    c.setHex(it[5]);
  }, true);
}
