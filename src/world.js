import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  WORLD_HALF, OCEAN_Y, DOWNTOWN_Y, LANDMARKS, ROAD_PATHS, RESTRICTED_ZONES,
  getTerrainHeight, getTerrainNormal, isOnRoad,
} from './terrain.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function normGeo(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) {
    const count = out.getAttribute('position').count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(out.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') out.deleteAttribute(key);
  }
  return out;
}

function scaleBoxUV(geo, sx, sy, sz, uvScale = 0.08) {
  const uv = geo.getAttribute('uv');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    let u = uv.getX(i), v = uv.getY(i);
    if (ny > 0.7) { u *= sx * uvScale; v *= sz * uvScale; }
    else if (nx > 0.7) { u *= sz * uvScale; v *= sy * uvScale; }
    else { u *= sx * uvScale; v *= sy * uvScale; }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function createRampGeo(x0, x1, z0, z1, y0, y1, dir) {
  let y00 = y0, y10 = y0, y11 = y0, y01 = y0;
  if (dir === '+x') { y10 = y1; y11 = y1; }
  else if (dir === '-x') { y00 = y1; y01 = y1; }
  else if (dir === '+z') { y01 = y1; y11 = y1; }
  else if (dir === '-z') { y00 = y1; y10 = y1; }
  const pos = [], uvs = [];
  const pushTri = (a, b, c, ua, ub, uc) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };
  const pushQuad = (a, b, c, d, uRep = 2, vRep = 2) => {
    pushTri(a, b, c, [0, vRep], [uRep, vRep], [uRep, 0]);
    pushTri(a, c, d, [0, vRep], [uRep, 0], [0, 0]);
  };
  pushQuad([x0, y00, z0], [x0, y01, z1], [x1, y11, z1], [x1, y10, z0], 2, 2);
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y11, z1], [x0, y01, z1], 1, 1);
  pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y00, z0], [x1, y10, z0], 1, 1);
  pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y10, z0], [x1, y11, z1], 1, 1);
  pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y01, z1], [x0, y00, z0], 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Build terrain-hugging road ribbon geometry along polyline points
function createRoadRibbonGeo(pts, width, yOffset = 0.14, segStep = 7.0) {
  const sampled = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / segStep));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      sampled.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  sampled.push(pts[pts.length - 1]);

  const pos = [], uvs = [];
  const hw = width * 0.5;
  let distAcc = 0;
  for (let i = 0; i < sampled.length - 1; i++) {
    const [x0, z0] = sampled[i];
    const [x1, z1] = sampled[i + 1];
    const dx = x1 - x0, dz = z1 - z0;
    const dl = Math.hypot(dx, dz) || 1;
    const rx = -dz / dl, rz = dx / dl;

    const p0L = [x0 - rx * hw, Math.max(OCEAN_Y + 0.25, getTerrainHeight(x0 - rx * hw, z0 - rz * hw)) + yOffset, z0 - rz * hw];
    const p0R = [x0 + rx * hw, Math.max(OCEAN_Y + 0.25, getTerrainHeight(x0 + rx * hw, z0 + rz * hw)) + yOffset, z0 + rz * hw];
    const p1L = [x1 - rx * hw, Math.max(OCEAN_Y + 0.25, getTerrainHeight(x1 - rx * hw, z1 - rz * hw)) + yOffset, z1 - rz * hw];
    const p1R = [x1 + rx * hw, Math.max(OCEAN_Y + 0.25, getTerrainHeight(x1 + rx * hw, z1 + rz * hw)) + yOffset, z1 + rz * hw];

    const v0 = distAcc / 16;
    distAcc += dl;
    const v1 = distAcc / 16;

    // 2 triangles per road quad
    pos.push(...p0L, ...p1L, ...p1R, ...p0L, ...p1R, ...p0R);
    uvs.push(0, v0, 0, v1, 1, v1, 0, v0, 1, v1, 1, v0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

export function buildWorld(scene, textures, callbacks) {
  const rng = makeRng(20260777);
  const buckets = new Map();
  const detailBuckets = new Map();
  const colliders = [];
  const ramps = [];
  const interiors = [];
  const interactables = [];
  const interactRings = [];
  const buildingMinimap = [];
  const props = [];
  const stuntRings = [];
  const trafficLights = [];
  const beaconMeshes = [];
  const facadeMats = [];
  const lampMaterials = [];
  const detailMeshes = [];

  const mats = {
    asphalt: new THREE.MeshStandardMaterial({ map: textures.asphaltTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.08, roughness: 0.86, metalness: 0.06, polygonOffset: true, polygonOffsetFactor: -2 }),
    roadAvenue: new THREE.MeshStandardMaterial({ map: textures.roadAvenueTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.07, roughness: 0.84, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -3 }),
    dirtRoad: new THREE.MeshStandardMaterial({ map: textures.dirtRoadTex, bumpMap: textures.dirtBumpTex, bumpScale: 0.14, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -2 }),
    sidewalk: new THREE.MeshStandardMaterial({ map: textures.sidewalkTex, bumpMap: textures.sidewalkBumpTex, bumpScale: 0.06, roughness: 0.84 }),
    marble: new THREE.MeshStandardMaterial({ map: textures.marbleFloorTex, emissive: 0x3b3428, emissiveIntensity: 0.25, roughness: 0.24, metalness: 0.12 }),
    stuccoWarm: new THREE.MeshStandardMaterial({ map: textures.stuccoWarmTex, bumpMap: textures.stuccoBumpTex, bumpScale: 0.06, roughness: 0.80 }),
    stuccoCoral: new THREE.MeshStandardMaterial({ color: 0xf6b9a6, map: textures.stuccoWarmTex, bumpMap: textures.stuccoBumpTex, bumpScale: 0.06, roughness: 0.80 }),
    stuccoMint: new THREE.MeshStandardMaterial({ color: 0xcbe8e2, map: textures.stuccoWarmTex, bumpMap: textures.stuccoBumpTex, bumpScale: 0.06, roughness: 0.80 }),
    stuccoSand: new THREE.MeshStandardMaterial({ color: 0xebd7b0, map: textures.stuccoWarmTex, bumpMap: textures.stuccoBumpTex, bumpScale: 0.06, roughness: 0.80 }),
    terracotta: new THREE.MeshStandardMaterial({ map: textures.terracottaTex, bumpMap: textures.terracottaBumpTex, bumpScale: 0.14, roughness: 0.78 }),
    glassTower: new THREE.MeshStandardMaterial({ map: textures.glassTower.map, bumpMap: textures.glassTower.bumpMap, bumpScale: 0.06, emissive: 0xffffff, emissiveMap: textures.glassTower.emissiveMap, emissiveIntensity: 0.14, roughness: 0.18, metalness: 0.65, envMapIntensity: 1.3 }),
    spanishVilla: new THREE.MeshStandardMaterial({ map: textures.spanishVilla.map, bumpMap: textures.spanishVilla.bumpMap, bumpScale: 0.07, emissive: 0xffffff, emissiveMap: textures.spanishVilla.emissiveMap, emissiveIntensity: 0.14, roughness: 0.78 }),
    coralDeco: new THREE.MeshStandardMaterial({ map: textures.coralDeco.map, bumpMap: textures.coralDeco.bumpMap, bumpScale: 0.06, emissive: 0xffffff, emissiveMap: textures.coralDeco.emissiveMap, emissiveIntensity: 0.14, roughness: 0.66 }),
    coastalCondo: new THREE.MeshStandardMaterial({ map: textures.coastalCondo.map, bumpMap: textures.coastalCondo.bumpMap, bumpScale: 0.06, emissive: 0xffffff, emissiveMap: textures.coastalCondo.emissiveMap, emissiveIntensity: 0.14, roughness: 0.48, metalness: 0.2 }),
    redBrick: new THREE.MeshStandardMaterial({ map: textures.redBrick.map, bumpMap: textures.redBrick.bumpMap, bumpScale: 0.09, emissive: 0xffffff, emissiveMap: textures.redBrick.emissiveMap, emissiveIntensity: 0.14, roughness: 0.84 }),
    retail: new THREE.MeshStandardMaterial({ map: textures.retailStorefront.map, emissive: 0xffffff, emissiveMap: textures.retailStorefront.emissiveMap, emissiveIntensity: 0.22, roughness: 0.56 }),
    storeGlass: new THREE.MeshStandardMaterial({ color: 0x224666, roughness: 0.10, metalness: 0.76, envMapIntensity: 1.35 }),
    wood: new THREE.MeshStandardMaterial({ map: textures.woodPlankTex, bumpMap: textures.woodBumpTex, bumpScale: 0.10, roughness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({ map: textures.containerTex, roughness: 0.38, metalness: 0.56 }),
    steelRed: new THREE.MeshStandardMaterial({ color: 0xc93530, map: textures.containerTex, roughness: 0.46, metalness: 0.42 }),
    steelBlue: new THREE.MeshStandardMaterial({ color: 0x2a66ba, map: textures.containerTex, roughness: 0.46, metalness: 0.42 }),
    steelAmber: new THREE.MeshStandardMaterial({ color: 0xe89b1e, map: textures.containerTex, roughness: 0.46, metalness: 0.42 }),
    steelOlive: new THREE.MeshStandardMaterial({ color: 0x4b5c3e, map: textures.containerTex, roughness: 0.62, metalness: 0.28 }),
    hazard: new THREE.MeshStandardMaterial({ map: textures.hazardRampTex, roughness: 0.68 }),
    garageCheck: new THREE.MeshStandardMaterial({ map: textures.garageCheckTex, roughness: 0.52 }),
    garageVoid: new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.9 }),
    fence: new THREE.MeshStandardMaterial({ map: textures.fenceTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xd8dce3, roughness: 0.84 }),
    limestoneTrim: new THREE.MeshStandardMaterial({ color: 0xebe3d5, roughness: 0.76 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x2a313d, roughness: 0.42, metalness: 0.68 }),
    brushedSteel: new THREE.MeshStandardMaterial({ color: 0x8792a3, roughness: 0.28, metalness: 0.8, envMapIntensity: 1.25 }),
    pine1: new THREE.MeshStandardMaterial({ color: 0x265c36, roughness: 0.88 }),
    pine2: new THREE.MeshStandardMaterial({ color: 0x357842, roughness: 0.88 }),
    palmGreen: new THREE.MeshStandardMaterial({ color: 0x4ca64a, roughness: 0.84 }),
    foliageBush: new THREE.MeshStandardMaterial({ color: 0x569c46, roughness: 0.90 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x8d877f, bumpMap: textures.terrainBumpTex, bumpScale: 0.22, roughness: 0.94 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6c4c38, roughness: 0.92 }),
    dinerRed: new THREE.MeshStandardMaterial({ color: 0xd8323c, roughness: 0.40 }),
    poolWater: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.35, roughness: 0.14, metalness: 0.3 }),
    bunGold: new THREE.MeshStandardMaterial({ color: 0xe6a14c, roughness: 0.76 }),
    pattyBrown: new THREE.MeshStandardMaterial({ color: 0x5c331c, roughness: 0.9 }),
    cheeseYellow: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.52 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x92400e, emissiveIntensity: 0.42, roughness: 0.20, metalness: 0.9, envMapIntensity: 1.3 }),
    cashGreen: new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x065f46, emissiveIntensity: 0.35, roughness: 0.5 }),
    ceilingLight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff5db, emissiveIntensity: 1.4 }),
    lampGlow: new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffd27a, emissiveIntensity: 1.15 }),
    billboardA: new THREE.MeshStandardMaterial({ map: textures.billboardTexA, emissive: 0xffffff, emissiveMap: textures.billboardTexA, emissiveIntensity: 0.65 }),
    billboardB: new THREE.MeshStandardMaterial({ map: textures.billboardTexB, emissive: 0xffffff, emissiveMap: textures.billboardTexB, emissiveIntensity: 0.65 }),
    billboardC: new THREE.MeshStandardMaterial({ map: textures.billboardTexC, emissive: 0xffffff, emissiveMap: textures.billboardTexC, emissiveIntensity: 0.65 }),
    crosswalk: new THREE.MeshStandardMaterial({ map: textures.crosswalkTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    neonGold: new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.2 }),
    neonGreen: new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x10b981, emissiveIntensity: 1.2 }),
    neonOrange: new THREE.MeshStandardMaterial({ color: 0xfb923c, emissive: 0xf97316, emissiveIntensity: 1.2 }),
    neonRed: new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.2 }),
    neonCyan: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.2 }),
    beaconRed: new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.8 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.60 }),
    roofGray: new THREE.MeshStandardMaterial({ color: 0x67707d, roughness: 0.88 }),
    umbrellaPink: new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.66 }),
    umbrellaCyan: new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.66 }),
    umbrellaYellow: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.66 }),
  };

  mats.glassTower.userData.reflective = true;
  mats.storeGlass.userData.reflective = true;
  mats.brushedSteel.userData.reflective = true;
  mats.gold.userData.reflective = true;
  facadeMats.push(mats.glassTower, mats.spanishVilla, mats.coralDeco, mats.coastalCondo, mats.redBrick, mats.retail);
  lampMaterials.push(mats.lampGlow);

  function addGeo(matKey, geo, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, isDetail = false) {
    const g = normGeo(geo);
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    if (tx || ty || tz) g.translate(tx, ty, tz);
    const map = isDetail ? detailBuckets : buckets;
    if (!map.has(matKey)) map.set(matKey, []);
    map.get(matKey).push(g);
  }
  function addBox(matKey, cx, cy, cz, sx, sy, sz, uvScale = 0.08, ry = 0, isDetail = false) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (uvScale > 0) scaleBoxUV(g, sx, sy, sz, uvScale);
    addGeo(matKey, g, cx, cy, cz, 0, ry, 0, isDetail);
  }
  function addCollider(cx, cz, sx, sz, yMax, yMin = -4.0) {
    colliders.push({ x0: cx - sx * 0.5, x1: cx + sx * 0.5, z0: cz - sz * 0.5, z1: cz + sz * 0.5, yMin, yMax });
  }
  function addSignCanvas(text, sub, bg, fg, cx, cy, cz, w, h, ry = 0) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(4, 4, 504, 120);
    g.fillStyle = '#ffffff'; g.font = '900 40px sans-serif'; g.textAlign = 'center';
    g.fillText(text, 256, 60);
    g.fillStyle = fg; g.font = 'bold 24px sans-serif';
    g.fillText(sub, 256, 102);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    m.position.set(cx, cy, cz); m.rotation.y = ry;
    scene.add(m);
  }
  function addInteractable(item, colorHex = 0xfacc15, yOff = 0.22) {
    interactables.push(item);
    const gy = getTerrainHeight(item.x, item.z);
    const rMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.09, 8, 22),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 })
    );
    rMesh.rotation.x = Math.PI * 0.5;
    rMesh.position.set(item.x, gy + yOff, item.z);
    scene.add(rMesh);
    interactRings.push(rMesh);
  }

  // =========================================================================
  // 1. PACIFIC OCEAN + SCULPTED 120x120 CALIFORNIA ISLAND TERRAIN MESH
  // =========================================================================
  textures.waterTex.repeat.set(38, 38);
  textures.waterBumpTex.repeat.set(38, 38);
  const waterMat = new THREE.MeshStandardMaterial({
    map: textures.waterTex, bumpMap: textures.waterBumpTex, bumpScale: 0.16,
    roughness: 0.12, metalness: 0.42, envMapIntensity: 1.35,
  });
  waterMat.userData.reflective = true;
  const pacificOcean = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), waterMat);
  pacificOcean.rotation.x = -Math.PI * 0.5;
  pacificOcean.position.y = OCEAN_Y;
  pacificOcean.receiveShadow = true;
  scene.add(pacificOcean);

  // Sculpted Island Terrain with Vertex Biome Coloring (Sand -> Turf -> California Chaparral -> Granite Peak!)
  const terrainGeo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, 128, 128);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const posAttr = terrainGeo.getAttribute('position');
  const uvAttr = terrainGeo.getAttribute('uv');
  const colArr = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);
    uvAttr.setXY(i, x * 0.055, z * 0.055);
  }
  terrainGeo.computeVertexNormals();
  const nrmAttr = terrainGeo.getAttribute('normal');

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
    const ny = nrmAttr.getY(i);
    const slope = 1 - ny;

    if (y < 0.35) cTmp.setHex(0xc8a974);        // Wet coastal sand
    else if (y < 2.2) cTmp.setHex(0xebd29e);    // Golden California beach sand
    else if (slope > 0.24) cTmp.setHex(0x888176); // Granite mountain cliff face
    else if (y > 46) cTmp.setHex(0x6d7964);     // High Sierra rocky alpine grass
    else if (y > 22) cTmp.setHex(0x828c4d);     // Dry golden California chaparral hills
    else if (y > 6.5) cTmp.setHex(0x6c9646);    // Rolling suburban hills
    else cTmp.setHex(0x5da148);                 // Lush coastal basin turf

    // Slight natural ground tone variation
    const n = (Math.sin(x * 0.09) * Math.cos(z * 0.09)) * 0.035;
    colArr[i * 3]     = Math.min(1, Math.max(0, cTmp.r + n));
    colArr[i * 3 + 1] = Math.min(1, Math.max(0, cTmp.g + n));
    colArr[i * 3 + 2] = Math.min(1, Math.max(0, cTmp.b + n * 0.8));
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

  textures.terrainDetailTex.repeat.set(1, 1);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainDetailTex,
    bumpMap: textures.terrainBumpTex,
    bumpScale: 0.16,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // =========================================================================
  // 2. TERRAIN-HUGGING PAVED ROADS, MOUNTAIN TRAIL & DOWNTOWN SIDEWALKS
  // =========================================================================
  for (const path of ROAD_PATHS) {
    const matKey = path.type === 'dirt' ? 'dirtRoad' : 'roadAvenue';
    const g = createRoadRibbonGeo(path.pts, path.width, path.type === 'dirt' ? 0.12 : 0.15, path.type === 'dirt' ? 5.5 : 8.0);
    addGeo(matKey, g);
  }
  // Smooth Intersection Pads & Crosswalks in Downtown Theft City
  const dtXRoads = [-138, -44, 34, 138];
  const dtZRoads = [18, 80, 146];
  for (const rx of dtXRoads) {
    for (const rz of dtZRoads) {
      addBox('asphalt', rx, DOWNTOWN_Y + 0.17, rz, 14.2, 0.05, 14.2, 0.1);
      for (const off of [-1, 1]) {
        const cw1 = new THREE.PlaneGeometry(11.5, 2.5); cw1.rotateX(-Math.PI * 0.5);
        addGeo('crosswalk', cw1, rx, DOWNTOWN_Y + 0.21, rz + off * 8.4);
        const cw2 = new THREE.PlaneGeometry(11.5, 2.5); cw2.rotateX(-Math.PI * 0.5); cw2.rotateY(Math.PI * 0.5);
        addGeo('crosswalk', cw2, rx + off * 8.4, DOWNTOWN_Y + 0.21, rz);
      }
      // Traffic light poles at central intersections
      if (rx === -44 || rx === 34) {
        const lx = rx + 7.6, lz = rz + 7.6;
        addBox('darkMetal', lx, DOWNTOWN_Y + 3.0, lz, 0.24, 6.0, 0.24, 0);
        addBox('darkMetal', lx - 2.2, DOWNTOWN_Y + 5.6, lz, 4.4, 0.20, 0.22, 0);
        addBox('darkMetal', lx - 3.6, DOWNTOWN_Y + 5.1, lz, 0.48, 1.25, 0.34, 0);
        const phaseOffset = ((rx + rz) & 1);
        const nsMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.5 });
        const ewMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
        const nsOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), nsMat);
        nsOrb.position.set(lx - 3.6, DOWNTOWN_Y + 5.1, lz + 0.20);
        const ewOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), ewMat);
        ewOrb.position.set(lx - 3.6, DOWNTOWN_Y + 5.1, lz - 0.20);
        scene.add(nsOrb, ewOrb);
        trafficLights.push({ x: rx, z: rz, nsMat, ewMat, phaseOffset, nsGreen: true, ewGreen: false });
      }
    }
  }

  // Sidewalk Block Pads in Downtown Basin
  const dtBlocks = [
    [-91, 49, 80, 48], [-5, 49, 64, 48], [86, 49, 88, 48],
    [-91, 113, 80, 52], [-5, 113, 64, 52], [86, 113, 88, 52],
  ];
  for (const [bx, bz, bw, bd] of dtBlocks) {
    addBox('sidewalk', bx, DOWNTOWN_Y + 0.08, bz, bw, 0.26, bd, 0.14);
  }

  // =========================================================================
  // 3. ARCHITECTURAL HELPERS (Pitched Terracotta Roofs, Palms, Pines, Villas)
  // =========================================================================
  function addTerracottaRoof(cx, topY, cz, bw, bd, ridgeH = 2.6) {
    // 4-sided pyramid/hip terracotta Spanish roof!
    const roof = new THREE.ConeGeometry(Math.max(bw, bd) * 0.74, ridgeH, 4);
    roof.rotateY(Math.PI * 0.25);
    roof.scale(bw / Math.max(bw, bd), 1, bd / Math.max(bw, bd));
    addGeo('terracotta', roof, cx, topY + ridgeH * 0.5, cz);
  }

  function addPalmTree(tx, tz, scale = 1.0, isDetail = false) {
    const gy = getTerrainHeight(tx, tz);
    if (gy < 0.8) return;
    // Slight curved segmented California palm trunk
    addGeo('trunk', new THREE.CylinderGeometry(0.22 * scale, 0.34 * scale, 3.6 * scale, 6), tx, gy + 1.8 * scale, tz, 0.06, 0, 0.04, isDetail);
    addGeo('trunk', new THREE.CylinderGeometry(0.16 * scale, 0.22 * scale, 3.8 * scale, 6), tx + 0.18 * scale, gy + 5.2 * scale, tz + 0.2 * scale, 0.12, 0, 0.06, isDetail);
    const topX = tx + 0.42 * scale, topY = gy + 7.0 * scale, topZ = tz + 0.45 * scale;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      addGeo('palmGreen', new THREE.BoxGeometry(0.72 * scale, 0.14 * scale, 3.6 * scale), topX + Math.sin(a) * 1.65 * scale, topY, topZ + Math.cos(a) * 1.65 * scale, 0.34, a, 0, isDetail);
    }
    if (!isDetail) addCollider(tx, tz, 0.7 * scale, 0.7 * scale, gy + 7 * scale, gy - 1);
  }

  function addPineTree(tx, tz, scale = 1.0, isDetail = false) {
    const gy = getTerrainHeight(tx, tz);
    if (gy < 2.2) return;
    addGeo('trunk', new THREE.CylinderGeometry(0.26 * scale, 0.38 * scale, 2.8 * scale, 6), tx, gy + 1.3 * scale, tz, 0, 0, 0, isDetail);
    addGeo('pine1', new THREE.ConeGeometry(2.6 * scale, 4.4 * scale, 7), tx, gy + 4.0 * scale, tz, 0, 0, 0, isDetail);
    addGeo('pine2', new THREE.ConeGeometry(2.0 * scale, 3.8 * scale, 7), tx, gy + 6.4 * scale, tz, 0, 0, 0, isDetail);
    addGeo('pine1', new THREE.ConeGeometry(1.3 * scale, 3.0 * scale, 7), tx, gy + 8.5 * scale, tz, 0, 0, 0, isDetail);
    if (!isDetail) addCollider(tx, tz, 1.0 * scale, 1.0 * scale, gy + 9 * scale, gy - 1);
  }

  function addCaliforniaHouse(cx, cz, w, d, h, stuccoMat, hasPool = false) {
    const gy = getTerrainHeight(cx, cz);
    // Solid foundation plinth extending down into slope so ZERO houses float on hillsides!
    addBox('concrete', cx, gy - 2.2, cz, w + 1.4, 5.2, d + 1.4, 0.12);
    addBox(stuccoMat, cx, gy + 0.4 + h * 0.5, cz, w, h, d, 0.08);
    addTerracottaRoof(cx, gy + 0.4 + h, cz, w + 1.1, d + 1.1, 2.5);
    // Windows & Porch door
    addBox('storeGlass', cx - w * 0.25, gy + 2.4, cz + d * 0.5 + 0.06, 2.4, 1.8, 0.12, 0);
    addBox('storeGlass', cx + w * 0.25, gy + 2.4, cz + d * 0.5 + 0.06, 2.4, 1.8, 0.12, 0);
    addBox('wood', cx, gy + 1.8, cz + d * 0.5 + 0.06, 1.6, 2.8, 0.14, 0);
    addCollider(cx, cz, w + 0.6, d + 0.6, gy + h + 3, gy - 4);
    buildingMinimap.push({ x: cx, z: cz, w, h: d, col: '#d99b66' });
    if (hasPool) {
      addBox('limestoneTrim', cx, gy + 0.35, cz - d * 0.5 - 4.4, 8.2, 0.4, 5.2, 0);
      addBox('poolWater', cx, gy + 0.58, cz - d * 0.5 - 4.4, 7.0, 0.1, 4.0, 0);
    }
  }

  function buildEnterable({ id, name, cx, cz, w, d, h, doorFace, accentKey, accentHex, upperFloors = 0, upperMat = 'coralDeco', extMat = 'stuccoWarm', signTitle, signSub, tag, terracotta = false }) {
    const gy = getTerrainHeight(cx, cz);
    const t = 0.72, doorW = 5.6;
    addBox('concrete', cx, gy - 1.5, cz, w + 0.8, 3.3, d + 0.8, 0.1);
    addBox('marble', cx, gy + 0.24, cz, w - 0.2, 0.14, d - 0.2, 0.26);
    addBox('limestoneTrim', cx, gy + h + 0.32, cz, w + 0.65, 0.65, d + 0.65, 0.12);
    addBox('ceilingLight', cx, gy + h - 0.04, cz, w * 0.56, 0.10, 0.75, 0);

    const mkWall = (wx, wz, sx, sz) => {
      addBox(extMat, wx, gy + h * 0.5 + 0.2, wz, sx, h, sz, 0.12);
      addCollider(wx, wz, sx, sz, gy + h + 1.2, gy - 2);
    };
    const sideW = (w - doorW) * 0.5;
    const winW = Math.min(3.8, Math.max(1.8, sideW - 2.2));
    if (doorFace === '-z') {
      mkWall(cx, cz + d * 0.5 - t * 0.5, w, t);
      mkWall(cx - w * 0.5 + t * 0.5, cz, t, d);
      mkWall(cx + w * 0.5 - t * 0.5, cz, t, d);
      mkWall(cx - (doorW + sideW) * 0.5, cz - d * 0.5 + t * 0.5, sideW, t);
      mkWall(cx + (doorW + sideW) * 0.5, cz - d * 0.5 + t * 0.5, sideW, t);
      addBox(accentKey, cx, gy + h - 0.4, cz - d * 0.5 + t * 0.5, doorW + 0.6, 0.9, t + 0.3, 0);
      addBox(accentKey, cx, gy + 0.24, cz - d * 0.5 - 1.2, doorW, 0.06, 2.2, 0);
      addSignCanvas(signTitle, signSub, '#0f172a', accentHex, cx, gy + h + 1.35, cz - d * 0.5 - 0.45, 9.8, 2.3, Math.PI);
      for (const s of [-1, 1]) {
        const wx = cx + s * (doorW * 0.5 + sideW * 0.5), wz = cz - d * 0.5 - 0.04;
        addBox('storeGlass', wx, gy + 2.5, wz, winW, 2.4, 0.14, 0);
        addBox('limestoneTrim', wx, gy + 1.25, wz - 0.06, winW + 0.3, 0.22, 0.26, 0);
      }
    } else {
      mkWall(cx, cz - d * 0.5 + t * 0.5, w, t);
      mkWall(cx - w * 0.5 + t * 0.5, cz, t, d);
      mkWall(cx + w * 0.5 - t * 0.5, cz, t, d);
      mkWall(cx - (doorW + sideW) * 0.5, cz + d * 0.5 - t * 0.5, sideW, t);
      mkWall(cx + (doorW + sideW) * 0.5, cz + d * 0.5 - t * 0.5, sideW, t);
      addBox(accentKey, cx, gy + h - 0.4, cz + d * 0.5 - t * 0.5, doorW + 0.6, 0.9, t + 0.3, 0);
      addBox(accentKey, cx, gy + 0.24, cz + d * 0.5 + 1.2, doorW, 0.06, 2.2, 0);
      addSignCanvas(signTitle, signSub, '#0f172a', accentHex, cx, gy + h + 1.35, cz + d * 0.5 + 0.45, 9.8, 2.3, 0);
      for (const s of [-1, 1]) {
        const wx = cx + s * (doorW * 0.5 + sideW * 0.5), wz = cz + d * 0.5 + 0.04;
        addBox('storeGlass', wx, gy + 2.5, wz, winW, 2.4, 0.14, 0);
        addBox('limestoneTrim', wx, gy + 1.25, wz + 0.06, winW + 0.3, 0.22, 0.26, 0);
      }
    }
    if (upperFloors > 0) {
      const uh = upperFloors * 4.5;
      addBox(upperMat, cx, gy + h + 0.64 + uh * 0.5, cz, w - 0.6, uh, d - 0.6, 0.068);
      addCollider(cx, cz, w - 0.6, d - 0.6, gy + h + uh + 2, gy + h + 0.5);
    } else if (terracotta) {
      addTerracottaRoof(cx, gy + h + 0.64, cz, w + 1.0, d + 1.0, 2.8);
    }
    interiors.push({ id, name, x0: cx - w * 0.5, x1: cx + w * 0.5, z0: cz - d * 0.5, z1: cz + d * 0.5 });
    buildingMinimap.push({ x: cx, z: cz, w, h: d, col: accentHex, tag: tag || id[0].toUpperCase() });
  }

  // =========================================================================
  // 4. KEY ENTERABLE SHOPS, SAFEHOUSE, BANK & DOWNTOWN THEFT CITY
  // =========================================================================
  // 0) SAFEHOUSE: Dude's Coastal Villa (-102, 46)
  buildEnterable({
    id: 'safehouse', name: '시프트 빌라 (안전가옥)', cx: LANDMARKS.safehouse.x, cz: LANDMARKS.safehouse.z,
    w: 16, d: 13, h: 4.8, doorFace: '+z', accentKey: 'neonCyan', accentHex: '#38bdf8',
    extMat: 'stuccoWarm', signTitle: 'THEFT VILLA', signSub: 'SAFEHOUSE • HOME', tag: 'S', terracotta: true,
  });
  addBox('white', LANDMARKS.safehouse.x + 3.5, DOWNTOWN_Y + 0.85, LANDMARKS.safehouse.z - 2.6, 3.2, 0.85, 4.0, 0);
  addBox('neonCyan', LANDMARKS.safehouse.x + 3.5, DOWNTOWN_Y + 1.12, LANDMARKS.safehouse.z - 3.4, 3.0, 0.35, 1.8, 0);
  addInteractable({
    id: 'safehouse_bed', x: LANDMARKS.safehouse.x + 3.5, z: LANDMARKS.safehouse.z - 0.2, radius: 3.6, cooldown: 0,
    prompt: '[E/F] 안전가옥 휴식 (체력·방어력 100% · 수배 완화)',
    action: () => callbacks.onSafehouseRest(),
  }, 0x38bdf8);

  // 1) AMMU-NATION GUN SHOP (-24, 108) — Buy all 15 Weapons, Ammo & Armor!
  buildEnterable({
    id: 'gunshop', name: 'AMMU-NATION 총포상', cx: LANDMARKS.gunShop.x, cz: LANDMARKS.gunShop.z,
    w: 20, d: 17, h: 5.2, doorFace: '+z', accentKey: 'neonGreen', accentHex: '#10b981',
    upperFloors: 1, upperMat: 'redBrick', extMat: 'stuccoWarm', signTitle: 'AMMU-NATION', signSub: '15 WEAPONS • ARMOR • AMMO', tag: 'A',
  });
  addBox('steel', LANDMARKS.gunShop.x, DOWNTOWN_Y + 1.0, LANDMARKS.gunShop.z - 3.6, 11, 1.2, 1.4, 0.25);
  addBox('brushedSteel', LANDMARKS.gunShop.x - 8.2, DOWNTOWN_Y + 2.4, LANDMARKS.gunShop.z, 0.5, 3.0, 9.5, 0);
  addBox('brushedSteel', LANDMARKS.gunShop.x + 8.2, DOWNTOWN_Y + 2.4, LANDMARKS.gunShop.z, 0.5, 3.0, 9.5, 0);
  addInteractable({
    id: 'gun_shop_desk', x: LANDMARKS.gunShop.x, z: LANDMARKS.gunShop.z - 1.4, radius: 4.8, cooldown: 0,
    prompt: '[E/F] AMMU-NATION 총포상 열기 (15종 무기 · 방탄복 · 탄약 구매)',
    action: () => callbacks.onOpenGunShop(),
  }, 0x10b981);

  // 2) SUNSET AUTO CAR DEALERSHIP (52, 108) — Buy & Spawn all 10+ Vehicles!
  buildEnterable({
    id: 'cardealer', name: 'SUNSET AUTO 대리점', cx: LANDMARKS.carDealer.x, cz: LANDMARKS.carDealer.z,
    w: 22, d: 18, h: 5.4, doorFace: '+z', accentKey: 'neonCyan', accentHex: '#38bdf8',
    upperFloors: 1, upperMat: 'glassTower', extMat: 'stuccoMint', signTitle: 'SUNSET AUTO', signSub: 'BUY CARS • BIKES • BOATS', tag: 'C',
  });
  addBox('limestoneTrim', LANDMARKS.carDealer.x, DOWNTOWN_Y + 0.5, LANDMARKS.carDealer.z - 2.0, 6.5, 0.4, 3.8, 0);
  addInteractable({
    id: 'car_dealer_desk', x: LANDMARKS.carDealer.x, z: LANDMARKS.carDealer.z + 2.2, radius: 5.0, cooldown: 0,
    prompt: '[E/F] SUNSET AUTO 차량 대리점 열기 (슈퍼카 · 바이크 · SUV · 보트 구매)',
    action: () => callbacks.onOpenCarShop(),
  }, 0x38bdf8);

  // 3) THEFT CITY BANK (14, 52) — Animated Vault Heist!
  const vaultPivot = new THREE.Group();
  vaultPivot.position.set(LANDMARKS.bank.x - 2.6, DOWNTOWN_Y + 2.1, LANDMARKS.bank.z - 7.6);
  const vaultDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.8, 0.55), mats.steel);
  vaultDoorMesh.position.set(2.2, 0, 0);
  const vaultWheel = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.10, 8, 18), mats.gold);
  vaultWheel.position.set(2.5, 0, 0.35);
  vaultPivot.add(vaultDoorMesh, vaultWheel);
  scene.add(vaultPivot);
  let vaultOpenTarget = 0;

  buildEnterable({
    id: 'bank', name: 'THEFT CITY 중앙은행', cx: LANDMARKS.bank.x, cz: LANDMARKS.bank.z,
    w: 22, d: 19, h: 6.0, doorFace: '+z', accentKey: 'neonGold', accentHex: '#facc15',
    upperFloors: 4, upperMat: 'coralDeco', extMat: 'stuccoWarm', signTitle: 'THEFT CITY BANK', signSub: 'VAULT HEIST • +$1,500', tag: 'B',
  });
  for (const ox of [-7.6, -4.4, 4.4, 7.6]) {
    addGeo('limestoneTrim', new THREE.CylinderGeometry(0.45, 0.50, 5.6, 10), LANDMARKS.bank.x + ox, DOWNTOWN_Y + 3.2, LANDMARKS.bank.z + 10.1);
  }
  addBox('gold', LANDMARKS.bank.x - 1.2, DOWNTOWN_Y + 0.8, LANDMARKS.bank.z - 5.8, 1.6, 0.85, 1.1, 0);
  addBox('cashGreen', LANDMARKS.bank.x + 1.2, DOWNTOWN_Y + 0.8, LANDMARKS.bank.z - 5.8, 1.6, 0.85, 1.1, 0);
  addInteractable({
    id: 'bank_heist', x: LANDMARKS.bank.x, z: LANDMARKS.bank.z - 4.4, radius: 4.5, cooldown: 0,
    prompt: '[E/F] 중앙은행 금고 개방 (+$1,500 / 경찰 ★3 출동)',
    action: () => { vaultOpenTarget = -Math.PI * 0.58; callbacks.onBankHeist(LANDMARKS.bank.x, LANDMARKS.bank.z - 4.4); },
  }, 0xfacc15);

  // 4) 24/7 SURF MART (-64, 108)
  buildEnterable({
    id: 'mart', name: '24/7 서프 마트', cx: LANDMARKS.mart.x, cz: LANDMARKS.mart.z,
    w: 18, d: 16, h: 4.8, doorFace: '+z', accentKey: 'neonOrange', accentHex: '#fb923c',
    extMat: 'stuccoSand', signTitle: '24/7 SURF MART', signSub: 'DRINKS • CASH REGISTER', tag: 'M', terracotta: true,
  });
  addInteractable({
    id: 'mart_cola', x: LANDMARKS.mart.x - 4.2, z: LANDMARKS.mart.z - 2.2, radius: 3.6, cooldown: 0,
    prompt: '[E/F] 캘리 콜라 마시기 (체력 100% / -$25)',
    action: () => callbacks.onMartCola(),
  }, 0x38bdf8);
  addInteractable({
    id: 'mart_rob', x: LANDMARKS.mart.x + 3.5, z: LANDMARKS.mart.z - 2.2, radius: 3.6, cooldown: 0,
    prompt: '[E/F] 계산대 털기 (+$350 / 경찰 ★2)',
    action: () => callbacks.onMartRob(LANDMARKS.mart.x + 3.5, LANDMARKS.mart.z - 2.2),
  }, 0xfb923c);

  // 5) BURGER SHOT DINER (92, 56)
  buildEnterable({
    id: 'diner', name: '버거 샷 다이너', cx: LANDMARKS.diner.x, cz: LANDMARKS.diner.z,
    w: 18, d: 16, h: 4.8, doorFace: '+z', accentKey: 'neonRed', accentHex: '#f43f5e',
    extMat: 'stuccoCoral', signTitle: 'BURGER SHOT', signSub: 'HEAL + TURBO BUFF', tag: 'D',
  });
  addGeo('bunGold', new THREE.CylinderGeometry(3.0, 3.0, 0.8, 12), LANDMARKS.diner.x, DOWNTOWN_Y + 6.0, LANDMARKS.diner.z);
  addGeo('pattyBrown', new THREE.CylinderGeometry(3.1, 3.1, 0.6, 12), LANDMARKS.diner.x, DOWNTOWN_Y + 6.7, LANDMARKS.diner.z);
  addBox('cheeseYellow', LANDMARKS.diner.x, DOWNTOWN_Y + 7.1, LANDMARKS.diner.z, 4.5, 0.22, 4.5, 0, 0.4);
  addGeo('bunGold', new THREE.SphereGeometry(3.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), LANDMARKS.diner.x, DOWNTOWN_Y + 7.15, LANDMARKS.diner.z);
  addInteractable({
    id: 'diner_eat', x: LANDMARKS.diner.x, z: LANDMARKS.diner.z - 2.0, radius: 4.2, cooldown: 0,
    prompt: '[E/F] 더블 버거 식사 (체력 100% + 20초 질주 버프 / -$30)',
    action: () => callbacks.onDinerBurger(),
  }, 0xf43f5e);

  // 6) PAY 'N' SPRAY AUTO SHOP (-66, 52)
  {
    const gx = LANDMARKS.garage.x, gz = LANDMARKS.garage.z;
    addBox('stuccoWarm', gx, DOWNTOWN_Y + 3.8, gz - 3.5, 18.5, 7.2, 11, 0.12);
    addBox('garageVoid', gx, DOWNTOWN_Y + 2.4, gz + 2.1, 9.2, 4.4, 0.4, 0);
    addBox('garageCheck', gx, DOWNTOWN_Y + 5.0, gz + 2.2, 18.7, 0.88, 0.3, 0.25);
    addBox('neonCyan', gx, DOWNTOWN_Y + 0.26, gz + 6.0, 9.2, 0.08, 6.4, 0);
    addSignCanvas("PAY 'N' SPRAY", 'REPAIR • REPAINT • CLEAR STARS', '#0f172a', '#38bdf8', gx, DOWNTOWN_Y + 6.5, gz + 2.35, 12, 2.3, 0);
    addCollider(gx, gz - 3.5, 18.5, 11, DOWNTOWN_Y + 8, DOWNTOWN_Y - 2);
    buildingMinimap.push({ x: gx, z: gz - 3.5, w: 18.5, h: 11, col: '#38bdf8', tag: 'P' });
  }

  // 7) TCPD POLICE STATION (96, 108) & ST. BAY HOSPITAL (-108, 108)
  {
    const px = LANDMARKS.policeHQ.x, pz = LANDMARKS.policeHQ.z;
    addBox('coastalCondo', px, DOWNTOWN_Y + 8.5, pz, 20, 16.5, 17, 0.07);
    addSignCanvas('TCPD HQ', 'THEFT CITY POLICE', '#0f172a', '#60a5fa', px, DOWNTOWN_Y + 12.2, pz + 8.8, 11.5, 2.6, 0);
    addCollider(px, pz, 20, 17, DOWNTOWN_Y + 18, DOWNTOWN_Y - 2);
    buildingMinimap.push({ x: px, z: pz, w: 20, h: 17, col: '#3b82f6' });

    const hx = LANDMARKS.hospital.x, hz = LANDMARKS.hospital.z;
    addBox('coastalCondo', hx, DOWNTOWN_Y + 9.2, hz, 20, 18, 17, 0.07);
    addBox('neonRed', hx, DOWNTOWN_Y + 11.2, hz + 8.8, 5.6, 1.5, 0.35, 0);
    addBox('neonRed', hx, DOWNTOWN_Y + 11.2, hz + 8.8, 1.5, 5.6, 0.35, 0);
    addCollider(hx, hz, 20, 17, DOWNTOWN_Y + 19, DOWNTOWN_Y - 2);
    buildingMinimap.push({ x: hx, z: hz, w: 20, h: 17, col: '#ef4444', tag: 'H' });
  }

  // 8) California Coastal Mid-Rises, Art-Deco Hotels & Billboards in Downtown!
  const downtownTowers = [
    [-22, 46, 18, 16, 32, 'glassTower', 'billboardA'],
    [54, 46, 18, 16, 40, 'coralDeco', 'billboardB'],
    [118, 52, 16, 16, 26, 'coastalCondo', null],
    [120, 110, 16, 16, 22, 'spanishVilla', 'billboardC'],
    [-124, 46, 14, 15, 16, 'spanishVilla', null],
    [12, 112, 16, 16, 36, 'glassTower', null],
  ];
  for (const [bx, bz, bw, bd, bh, mk, bb] of downtownTowers) {
    addBox('retail', bx, DOWNTOWN_Y + 2.2, bz, bw + 0.5, 4.2, bd + 0.5, 0.14);
    addBox(mk, bx, DOWNTOWN_Y + 4.2 + (bh - 4.2) * 0.5, bz, bw, bh - 4.2, bd, 0.068);
    addBox('limestoneTrim', bx, DOWNTOWN_Y + bh + 0.35, bz, bw + 0.5, 0.7, bd + 0.5, 0);
    if (bb) addBox(bb, bx, DOWNTOWN_Y + 14, bz + bd * 0.5 + 0.35, bw * 0.78, 5.0, 0.35, 0);
    addCollider(bx, bz, bw + 0.6, bd + 0.6, DOWNTOWN_Y + bh + 2, DOWNTOWN_Y - 2);
    buildingMinimap.push({ x: bx, z: bz, w: bw, h: bd, col: '#64748b' });
  }

  // Palm-lined Ocean Boulevard & Downtown Street Lamps
  for (let x = -140; x <= 145; x += 24) {
    addPalmTree(x, 156, 1.05, false);
    if (Math.abs(x + 44) > 8 && Math.abs(x - 34) > 8) addPalmTree(x, 136, 0.92, true);
    // Street lamp
    addGeo('darkMetal', new THREE.CylinderGeometry(0.10, 0.14, 6.2, 6), x + 8, DOWNTOWN_Y + 3.1, 138);
    addBox('lampGlow', x + 8, DOWNTOWN_Y + 6.1, 138.8, 0.6, 0.2, 0.35, 0);
  }

  // =========================================================================
  // 5. OCEAN BEACH BOARDWALK PIER & ROTATING FERRIS WHEEL (South Coast!)
  // =========================================================================
  const pierX = 16, pierZ0 = 178, pierZ1 = 262;
  addBox('wood', pierX, 2.2, (pierZ0 + pierZ1) * 0.5, 16, 0.6, pierZ1 - pierZ0, 0.18);
  ramps.push({ x0: pierX - 8, x1: pierX + 8, z0: pierZ0, z1: pierZ1, y0: 2.5, y1: 2.5, dir: 'flat' });
  for (let pz = pierZ0 + 6; pz <= pierZ1 - 4; pz += 14) {
    addGeo('trunk', new THREE.CylinderGeometry(0.45, 0.45, 4.5, 6), pierX - 6.8, 0.1, pz);
    addGeo('trunk', new THREE.CylinderGeometry(0.45, 0.45, 4.5, 6), pierX + 6.8, 0.1, pz);
  }
  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(pierX, 17.5, pierZ1 - 14);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(13.0, 0.46, 8, 26), mats.white);
  ferrisWheel.add(wheelRim);
  const gCols = [0xef4444, 0xfacc15, 0x38bdf8, 0x22c55e, 0xec4899];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 26, 6), mats.white);
    sp.rotation.z = a;
    ferrisWheel.add(sp);
    const gon = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 2.1), new THREE.MeshStandardMaterial({ color: gCols[i % gCols.length], roughness: 0.4 }));
    gon.position.set(Math.cos(a) * 13.0, Math.sin(a) * 13.0, 0);
    ferrisWheel.add(gon);
  }
  scene.add(ferrisWheel);
  addBox('darkMetal', pierX - 2.6, 10.0, pierZ1 - 14, 1.2, 16, 1.2, 0);
  addBox('darkMetal', pierX + 2.6, 10.0, pierZ1 - 14, 1.2, 16, 1.2, 0);

  // Beach Umbrellas, Palms & Lifeguard Tower along Golden Beach
  const umbMats = ['umbrellaPink', 'umbrellaCyan', 'umbrellaYellow'];
  for (let i = 0; i < 16; i++) {
    const bx = -135 + i * 19 + (rng() - 0.5) * 6;
    const bz = 176 + (i % 3) * 9;
    const gy = getTerrainHeight(bx, bz);
    if (gy > 0.7 && Math.abs(bx - pierX) > 14) {
      addBox('darkMetal', bx, gy + 1.2, bz, 0.12, 2.3, 0.12, 0, 0, true);
      addGeo(umbMats[i % 3], new THREE.ConeGeometry(1.9, 0.75, 8), bx, gy + 2.45, bz, 0, 0, 0, true);
    }
  }
  {
    const lx = -58, lz = 186, lgy = getTerrainHeight(lx, lz);
    addBox('wood', lx, lgy + 1.8, lz, 3.0, 3.6, 3.0, 0.25);
    addBox('white', lx, lgy + 4.4, lz, 3.8, 2.1, 3.8, 0);
    addBox('dinerRed', lx, lgy + 5.7, lz, 4.2, 0.5, 4.2, 0);
    addCollider(lx, lz, 3.2, 3.2, lgy + 6.5, lgy - 1);
  }

  // =========================================================================
  // 6. VINEWOOD / PALOMINO SUBURBAN HILLS & GIANT "THEFT CITY" HILLSIDE SIGN!
  // =========================================================================
  const suburbHouses = [
    [-22, -26, 14, 11, 5.2, 'stuccoWarm', true],
    [10, -28, 15, 11, 5.4, 'stuccoCoral', false],
    [68, -22, 14, 11, 5.0, 'stuccoMint', true],
    [108, -24, 15, 12, 5.6, 'stuccoSand', true],
    [148, -24, 13, 10, 4.8, 'stuccoWarm', false],
    [76, -84, 16, 12, 5.8, 'stuccoCoral', true],
    [122, -88, 14, 11, 5.2, 'stuccoWarm', false],
    [-68, -26, 15, 11, 5.2, 'stuccoSand', true],
    [176, 14, 14, 11, 5.0, 'stuccoMint', false],
  ];
  for (const [hx, hz, hw, hd, hh, hm, pool] of suburbHouses) {
    addCaliforniaHouse(hx, hz, hw, hd, hh, hm, pool);
    addPalmTree(hx + hw * 0.5 + 3.2, hz + 3, 0.95, true);
  }

  // Iconic Giant White Hollywood-Style "THEFT CITY" Hillside Sign!
  {
    const sc = document.createElement('canvas');
    sc.width = 1024; sc.height = 192;
    const sg = sc.getContext('2d');
    sg.clearRect(0, 0, 1024, 192);
    sg.fillStyle = '#ffffff';
    sg.strokeStyle = '#cbd5e1';
    sg.lineWidth = 4;
    sg.font = '900 132px "Arial Black", sans-serif';
    sg.textAlign = 'center';
    sg.fillText('THEFT CITY', 512, 142);
    sg.strokeText('THEFT CITY', 512, 142);
    const sTex = new THREE.CanvasTexture(sc);
    sTex.colorSpace = THREE.SRGBColorSpace;
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(76, 14.5),
      new THREE.MeshBasicMaterial({ map: sTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
    );
    const sy = getTerrainHeight(LANDMARKS.signHill.x, LANDMARKS.signHill.z);
    signMesh.position.set(LANDMARKS.signHill.x, sy + 9.2, LANDMARKS.signHill.z);
    scene.add(signMesh);
    for (let sx = -32; sx <= 32; sx += 16) {
      addBox('darkMetal', LANDMARKS.signHill.x + sx, sy + 4.5, LANDMARKS.signHill.z - 0.6, 0.6, 11, 0.6, 0);
    }
  }

  // =========================================================================
  // 7. MOUNT THEFT SUMMIT OVERLOOK, PINE FOREST & RADIO TOWER!
  // =========================================================================
  {
    const sx = LANDMARKS.summit.x, sz = LANDMARKS.summit.z, sy = getTerrainHeight(sx, sz);
    // Wooden scenic overlook deck + tall red/white radio mast
    addBox('wood', sx, sy + 0.3, sz, 18, 0.7, 16, 0.22);
    addBox('dinerRed', sx - 5, sy + 16, sz - 4, 1.8, 32, 1.8, 0);
    addBox('white', sx - 5, sy + 24, sz - 4, 2.1, 6, 2.1, 0);
    const bm = new THREE.Mesh(new THREE.SphereGeometry(1.0, 8, 8), mats.beaconRed);
    bm.position.set(sx - 5, sy + 32.8, sz - 4);
    scene.add(bm); beaconMeshes.push(bm);
    addCollider(sx - 5, sz - 4, 2.2, 2.2, sy + 34, sy - 2);

    // Epic Mount Theft Summit Stunt Jump Ramp pointing out over the island!
    const rx0 = sx + 3, rx1 = sx + 11, rz0 = sz + 2, rz1 = sz + 14;
    addGeo('hazard', createRampGeo(rx0, rx1, rz0, rz1, sy + 0.2, sy + 5.2, '+z'));
    ramps.push({ x0: rx0, x1: rx1, z0: rz0, z1: rz1, y0: sy + 0.2, y1: sy + 5.2, dir: '+z' });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.38, 8, 22), mats.neonGold);
    ring.position.set(sx + 7, sy + 8.5, sz + 24);
    scene.add(ring);
    stuntRings.push({ mesh: ring, x: sx + 7, y: sy + 8.5, z: sz + 24, cooldown: 0 });
  }

  // Natural California Conifer Pine Forest & Granite Boulders across Mount Theft & Foothills
  for (let i = 0; i < 155; i++) {
    const tx = -305 + rng() * 580;
    const tz = -305 + rng() * 340;
    const gy = getTerrainHeight(tx, tz);
    if (gy < 5.0 || gy > 64) continue;
    if (isOnRoad(tx, tz, 6.0)) continue;
    if (Math.hypot(tx - LANDMARKS.fortMesa.x, tz - LANDMARKS.fortMesa.z) < 52) continue;
    if (Math.hypot(tx - LANDMARKS.signHill.x, tz - LANDMARKS.signHill.z) < 38) continue;
    if (suburbHouses.some((h) => Math.hypot(tx - h[0], tz - h[1]) < 15)) continue;
    const isDetail = i >= 85;
    if (gy > 16 || tx < -65) addPineTree(tx, tz, 0.85 + rng() * 0.65, isDetail);
    else addPalmTree(tx, tz, 0.85 + rng() * 0.35, isDetail);
  }
  for (let i = 0; i < 42; i++) {
    const bx = -280 + rng() * 440, bz = -270 + rng() * 270;
    const gy = getTerrainHeight(bx, bz);
    if (gy < 9 || isOnRoad(bx, bz, 6)) continue;
    const s = 1.6 + rng() * 3.4;
    addGeo('rock', new THREE.DodecahedronGeometry(s, 0), bx, gy + s * 0.35, bz, rng(), rng(), rng(), i >= 22);
  }

  // =========================================================================
  // 8. FORT MESA RESTRICTED MILITARY COMPOUND & CARTEL HARBOR + LIGHTHOUSE!
  // =========================================================================
  {
    const fx = LANDMARKS.fortMesa.x, fz = LANDMARKS.fortMesa.z, fy = getTerrainHeight(fx, fz);
    // Concrete pad + perimeter chain-link fence with open south gate
    addBox('asphalt', fx, fy + 0.06, fz, 84, 0.2, 76, 0.12);
    const mkFence = (x, z, sx, sz) => {
      addBox('fence', x, fy + 2.4, z, sx, 4.6, sz, 0.4);
      addCollider(x, z, Math.max(0.8, sx), Math.max(0.8, sz), fy + 5, fy - 1);
    };
    mkFence(fx, fz - 38, 84, 0.3);
    mkFence(fx - 42, fz, 0.3, 76);
    mkFence(fx + 42, fz, 0.3, 76);
    mkFence(fx - 26, fz + 38, 32, 0.3);
    mkFence(fx + 26, fz + 38, 32, 0.3);
    addSignCanvas('RESTRICTED AREA', 'FORT MESA • 출입 금지 구역', '#7f1d1d', '#facc15', fx, fy + 5.6, fz + 38.4, 13, 2.8, 0);
    // Barracks, Hangar, Watchtower
    addBox('steelOlive', fx - 18, fy + 4.0, fz - 12, 24, 7.6, 16, 0.16);
    addCollider(fx - 18, fz - 12, 24, 16, fy + 8.5, fy - 2);
    addBox('steelOlive', fx + 18, fy + 3.2, fz - 16, 20, 6.0, 14, 0.16);
    addCollider(fx + 18, fz - 16, 20, 14, fy + 7, fy - 2);
    addBox('darkMetal', fx + 34, fy + 6.5, fz + 28, 4.5, 13, 4.5, 0);
    addCollider(fx + 34, fz + 28, 4.8, 4.8, fy + 14, fy - 2);
    buildingMinimap.push({ x: fx, z: fz, w: 84, h: 76, col: '#dc2626', tag: '!' });
  }

  // Cartel Harbor Container Yard (242, 62) & Santa Cruz Marina + Lighthouse (224, 158)
  {
    const cx = LANDMARKS.cartelDock.x, cz = LANDMARKS.cartelDock.z, cy = getTerrainHeight(cx, cz);
    addBox('asphalt', cx, cy + 0.08, cz, 70, 0.2, 72, 0.12);
    const cList = ['steelRed', 'steelBlue', 'steelAmber'];
    for (let i = 0; i < 6; i++) {
      const kx = cx - 18 + (i % 3) * 18, kz = cz - 14 + Math.floor(i / 3) * 22;
      addBox(cList[i % 3], kx, cy + 2.0, kz, 12.2, 3.6, 5.2, 0.2);
      addCollider(kx, kz, 12.2, 5.2, cy + 4.2, cy - 1);
    }
    addSignCanvas('CARTEL DOCKS', '출입 주의 · 무장 구역', '#450a0a', '#fb923c', cx - 35.4, cy + 4.5, cz, 11, 2.5, -Math.PI * 0.5);
    buildingMinimap.push({ x: cx, z: cz, w: 68, h: 70, col: '#f97316', tag: '!' });

    // Marina Wooden Boat Docks extending into Marina Cove!
    const mx = LANDMARKS.marina.x, mz = LANDMARKS.marina.z;
    addBox('wood', mx + 12, 1.2, mz + 10, 32, 0.5, 6.0, 0.2);
    ramps.push({ x0: mx - 4, x1: mx + 28, z0: mz + 7, z1: mz + 13, y0: 1.45, y1: 1.45, dir: 'flat' });
    addSignCanvas('SANTA CRUZ MARINA', 'BOAT DOCK • OCEAN ACCESS', '#0c4a6e', '#38bdf8', mx - 4, 5.0, mz + 6, 10, 2.2, -Math.PI * 0.5);

    // Classic Red & White California Lighthouse on SE rocky point (272, 128)!
    const lx = 272, lz = 126, ly = Math.max(2.0, getTerrainHeight(lx, lz));
    addGeo('white', new THREE.CylinderGeometry(2.6, 3.8, 12, 12), lx, ly + 6, lz);
    addGeo('dinerRed', new THREE.CylinderGeometry(2.2, 2.6, 6, 12), lx, ly + 15, lz);
    addGeo('white', new THREE.CylinderGeometry(1.9, 2.2, 5, 12), lx, ly + 20.5, lz);
    addGeo('lampGlow', new THREE.CylinderGeometry(1.6, 1.6, 2.5, 10), lx, ly + 24.2, lz);
    addGeo('dinerRed', new THREE.ConeGeometry(2.4, 2.8, 10), lx, ly + 26.8, lz);
    addCollider(lx, lz, 7.6, 7.6, ly + 28, ly - 2);
  }

  // Additional Highway / Beach Stunt Ramps + Spinning Golden Rings!
  const stuntSpecs = [
    { x0: -6, x1: 6, z0: 158, z1: 174, y0: DOWNTOWN_Y, y1: DOWNTOWN_Y + 4.8, dir: '+z', rx: 0, ry: DOWNTOWN_Y + 8.6, rz: 188, ryRot: 0 },
    { x0: 146, x1: 162, z0: 74, z1: 86, y0: DOWNTOWN_Y, y1: DOWNTOWN_Y + 4.8, dir: '+x', rx: 176, ry: DOWNTOWN_Y + 8.6, rz: 80, ryRot: Math.PI * 0.5 },
  ];
  for (const st of stuntSpecs) {
    addGeo('hazard', createRampGeo(st.x0, st.x1, st.z0, st.z1, st.y0, st.y1, st.dir));
    ramps.push(st);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.36, 8, 22), mats.neonGold);
    ring.position.set(st.rx, st.ry, st.rz); ring.rotation.y = st.ryRot;
    scene.add(ring);
    stuntRings.push({ mesh: ring, x: st.rx, y: st.ry, z: st.rz, cooldown: 0 });
  }

  // Merge Static Buckets into ~32 ultra-fast Draw Calls!
  function flushBuckets(bucketMap, storeTarget) {
    for (const [matKey, list] of bucketMap.entries()) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mats[matKey]);
      mesh.receiveShadow = true;
      mesh.castShadow = !['asphalt', 'roadAvenue', 'dirtRoad', 'crosswalk', 'sidewalk', 'marble', 'poolWater', 'fence'].includes(matKey);
      scene.add(mesh);
      if (storeTarget) storeTarget.push(mesh);
    }
  }
  flushBuckets(buckets, null);
  flushBuckets(detailBuckets, detailMeshes);

  function getGroundHeight(x, z, curY = 0) {
    let h = getTerrainHeight(x, z);
    for (const r of ramps) {
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
        let rh = r.y0;
        if (r.dir === 'flat') { if (curY >= r.y0 - 2.0) rh = r.y0; else continue; }
        else if (r.dir === '+x') rh = r.y0 + (r.y1 - r.y0) * ((x - r.x0) / (r.x1 - r.x0));
        else if (r.dir === '-x') rh = r.y1 + (r.y0 - r.y1) * ((x - r.x0) / (r.x1 - r.x0));
        else if (r.dir === '+z') rh = r.y0 + (r.y1 - r.y0) * ((z - r.z0) / (r.z1 - r.z0));
        else if (r.dir === '-z') rh = r.y1 + (r.y0 - r.y1) * ((z - r.z0) / (r.z1 - r.z0));
        if (rh > h && curY >= rh - 2.6) h = rh;
      }
    }
    return h;
  }

  function isPointBlocked(x, z, r = 0.55, y = 2.5) {
    if (Math.abs(x) > WORLD_HALF + 320 || Math.abs(z) > WORLD_HALF + 320) return true;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (y >= c.yMax || y + 1.5 <= c.yMin) continue;
      const cx = Math.max(c.x0, Math.min(x, c.x1));
      const cz = Math.max(c.z0, Math.min(z, c.z1));
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  function resolveCollision(obj, r, isBoat = false) {
    let hit = false;
    const lim = isBoat ? WORLD_HALF + 280 : WORLD_HALF - 4;
    if (obj.x < -lim) { obj.x = -lim; obj.vx = Math.abs(obj.vx) * 0.3; hit = true; }
    if (obj.x > lim)  { obj.x = lim;  obj.vx = -Math.abs(obj.vx) * 0.3; hit = true; }
    if (obj.z < -lim) { obj.z = -lim; obj.vz = Math.abs(obj.vz) * 0.3; hit = true; }
    if (obj.z > lim)  { obj.z = lim;  obj.vz = -Math.abs(obj.vz) * 0.3; hit = true; }

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (obj.y >= c.yMax || obj.y + 1.6 <= c.yMin) continue;
      const cx = Math.max(c.x0, Math.min(obj.x, c.x1));
      const cz = Math.max(c.z0, Math.min(obj.z, c.z1));
      const dx = obj.x - cx, dz = obj.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        hit = true;
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const nx = dx / d, nz = dz / d;
          obj.x = cx + nx * r; obj.z = cz + nz * r;
          const vn = obj.vx * nx + obj.vz * nz;
          if (vn < 0) { obj.vx -= 1.35 * vn * nx; obj.vz -= 1.35 * vn * nz; }
        } else {
          const dl = Math.abs(obj.x - c.x0), dr = Math.abs(c.x1 - obj.x);
          const dt = Math.abs(obj.z - c.z0), db = Math.abs(c.z1 - obj.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) obj.x = c.x0 - r;
          else if (m === dr) obj.x = c.x1 + r;
          else if (m === dt) obj.z = c.z0 - r;
          else obj.z = c.z1 + r;
        }
      }
    }
    return hit;
  }

  function raycastWorld(ox, oy, oz, dx, dy, dz, maxDist) {
    let bestT = maxDist;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      let tmin = -Infinity, tmax = Infinity;
      const checkAxis = (o, d, lo, hi) => {
        if (Math.abs(d) < 1e-6) return o >= lo && o <= hi;
        let t1 = (lo - o) / d, t2 = (hi - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        return tmin <= tmax;
      };
      if (checkAxis(ox, dx, c.x0, c.x1) && checkAxis(oy, dy, c.yMin, c.yMax) && checkAxis(oz, dz, c.z0, c.z1)) {
        if (tmin > 0.05 && tmin < bestT) bestT = tmin;
      }
    }
    return bestT;
  }

  function updateWorld(time, dt, timeMode) {
    textures.waterTex.offset.x = (time * 0.035) % 1;
    textures.waterTex.offset.y = (time * 0.022) % 1;
    textures.waterBumpTex.offset.x = (-time * 0.025) % 1;
    textures.waterBumpTex.offset.y = (time * 0.018) % 1;

    vaultPivot.rotation.y += (vaultOpenTarget - vaultPivot.rotation.y) * Math.min(1, dt * 2.5);
    ferrisWheel.rotation.z = time * 0.16;

    const winEmit = timeMode === 2 ? 1.15 : timeMode === 1 ? 0.55 : 0.14;
    for (const fm of facadeMats) fm.emissiveIntensity = winEmit;
    const lampEmit = timeMode === 2 ? 2.4 : timeMode === 1 ? 1.35 : 0.35;
    for (const lm of lampMaterials) lm.emissiveIntensity = lampEmit;
    mats.beaconRed.emissiveIntensity = Math.sin(time * 4.5) > 0 ? 2.2 : 0.25;

    const cyc = time % 16;
    for (const tl of trafficLights) {
      const t = (cyc + tl.phaseOffset * 8) % 16;
      const nsS = t < 6 ? 'green' : t < 8 ? 'yellow' : 'red';
      const ewS = t >= 8 && t < 14 ? 'green' : t >= 14 ? 'yellow' : 'red';
      tl.nsGreen = nsS === 'green'; tl.ewGreen = ewS === 'green';
      const cNS = nsS === 'green' ? 0x22c55e : nsS === 'yellow' ? 0xfacc15 : 0xef4444;
      const cEW = ewS === 'green' ? 0x22c55e : ewS === 'yellow' ? 0xfacc15 : 0xef4444;
      tl.nsMat.color.setHex(cNS); tl.nsMat.emissive.setHex(cNS);
      tl.ewMat.color.setHex(cEW); tl.ewMat.emissive.setHex(cEW);
    }
    for (const ir of interactRings) {
      const s = 1 + Math.sin(time * 4.2) * 0.1; ir.scale.set(s, s, 1);
    }
    for (const sr of stuntRings) {
      if (sr.cooldown > 0) { sr.cooldown -= dt; sr.mesh.visible = false; }
      else { sr.mesh.visible = true; sr.mesh.rotation.z = time * 1.4; }
    }
  }

  function setDetailDensity(high) {
    for (const dm of detailMeshes) dm.visible = !!high;
  }

  return {
    colliders, ramps, interiors, interactables, buildingMinimap, props, stuntRings, trafficLights,
    getGroundHeight, isPointBlocked, resolveCollision, raycastWorld, updateWorld, setDetailDensity,
    resetVault: () => { vaultOpenTarget = 0; },
  };
}
