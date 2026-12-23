import { buildBigEchoCity } from './city_builder.js';
import { finishTown } from './town.js';
import { buildNature } from './nature.js';
import { createArchitect } from './architecture.js';
import { buildStreets, ROAD_RISE } from './streets.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  WORLD_HALF, OCEAN_Y, DOWNTOWN_Y, LANDMARKS, GRID_SIZE, HOUSES, SEA_STACKS,
  getTerrainHeight, getTerrainNormal, getBeachFactor, getTerrainNoise, isOnRoad,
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

export function buildWorld(scene, textures, callbacks) {
  const rng = makeRng(20260777);
  const buckets = new Map();
  const detailBuckets = new Map();
  const colliders = [];
  let cells=null;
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
    asphalt: new THREE.MeshStandardMaterial({ map: textures.asphaltTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.08, roughness: 0.86, metalness: 0.06, polygonOffset: true, polygonOffsetFactor: -4 }),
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

  mats.twoLane=mats.roadAvenue.clone();mats.twoLane.map=textures.texturesTwo;
  mats.highway = new THREE.MeshStandardMaterial({ map: textures.highwayTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.07, roughness: 0.85, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -3 });
  mats.sidewalkStrip = new THREE.MeshStandardMaterial({ map: textures.sidewalkTex, bumpMap: textures.sidewalkBumpTex, bumpScale: 0.08, roughness: 0.84 });
  mats.curb = new THREE.MeshStandardMaterial({ map: textures.curbTex, bumpMap: textures.sidewalkBumpTex, bumpScale: 0.06, roughness: 0.82 });
  mats.curbRed = new THREE.MeshStandardMaterial({ map: textures.curbRedTex, bumpMap: textures.sidewalkBumpTex, bumpScale: 0.06, roughness: 0.78 });
  mats.gutter = new THREE.MeshStandardMaterial({ map: textures.gutterTex, bumpMap: textures.sidewalkBumpTex, bumpScale: 0.05, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -3 });
  mats.boardwalk = new THREE.MeshStandardMaterial({ map: textures.boardwalkTex, bumpMap: textures.boardwalkBumpTex, bumpScale: 0.12, roughness: 0.82 });
  mats.tactile = new THREE.MeshStandardMaterial({ map: textures.tactileTex, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -5 });
  mats.laneArrow = new THREE.MeshStandardMaterial({ map: textures.laneArrowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
  mats.roadPaint = new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.60, polygonOffset: true, polygonOffsetFactor: -5 });
  mats.corrugatedSteel = new THREE.MeshStandardMaterial({ map: textures.corrugatedSteelTex, bumpMap: textures.corrugatedBumpTex, bumpScale: 0.11, roughness: 0.48, metalness: 0.52 });
  mats.corrugatedBlue = new THREE.MeshStandardMaterial({ color: 0x4b749f, map: textures.corrugatedSteelTex, bumpMap: textures.corrugatedBumpTex, bumpScale: 0.11, roughness: 0.52, metalness: 0.44 });
  mats.corrugatedTan = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, map: textures.corrugatedSteelTex, bumpMap: textures.corrugatedBumpTex, bumpScale: 0.10, roughness: 0.60, metalness: 0.32 });
  mats.greenhouseGlass = new THREE.MeshStandardMaterial({ map: textures.greenhouseTex, color: 0xe6f6f2, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.86 });
  mats.barnRed = new THREE.MeshStandardMaterial({ map: textures.barnRedTex, bumpMap: textures.woodBumpTex, bumpScale: 0.09, roughness: 0.86 });
  mats.civicStone = new THREE.MeshStandardMaterial({ map: textures.civicStoneTex, bumpMap: textures.civicStoneBumpTex, bumpScale: 0.09, roughness: 0.74 });
  mats.roofShingle = new THREE.MeshStandardMaterial({ map: textures.roofShingleTex, bumpMap: textures.roofShingleBumpTex, bumpScale: 0.12, roughness: 0.86 });
  mats.officeMid = new THREE.MeshStandardMaterial({ map: textures.officeMid.map, bumpMap: textures.officeMid.bumpMap, bumpScale: 0.06, emissive: 0xffffff, emissiveMap: textures.officeMid.emissiveMap, emissiveIntensity: 0.14, roughness: 0.58, metalness: 0.18 });
  mats.motelFacade = new THREE.MeshStandardMaterial({ map: textures.motelFacade.map, bumpMap: textures.motelFacade.bumpMap, bumpScale: 0.06, emissive: 0xffffff, emissiveMap: textures.motelFacade.emissiveMap, emissiveIntensity: 0.14, roughness: 0.76 });
  mats.solarPanel = new THREE.MeshStandardMaterial({ map: textures.solarPanelTex, roughness: 0.16, metalness: 0.72, envMapIntensity: 1.2 });
  mats.parkingLot = new THREE.MeshStandardMaterial({ map: textures.parkingTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.06, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.helipad = new THREE.MeshStandardMaterial({ map: textures.helipadTex, bumpMap: textures.asphaltBumpTex, bumpScale: 0.05, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.sportsField = new THREE.MeshStandardMaterial({ map: textures.sportsFieldTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.orchardRow = new THREE.MeshStandardMaterial({ map: textures.orchardTex, roughness: 0.92 });
  mats.steelTeal = new THREE.MeshStandardMaterial({ color: 0x1e7d7b, map: textures.containerTex, roughness: 0.46, metalness: 0.42 });
  mats.steelOrange = new THREE.MeshStandardMaterial({ color: 0xd96b27, map: textures.containerTex, roughness: 0.46, metalness: 0.42 });
  mats.steelWhite = new THREE.MeshStandardMaterial({ color: 0xe9eef4, map: textures.containerTex, roughness: 0.42, metalness: 0.36 });
  mats.craneRed = new THREE.MeshStandardMaterial({ color: 0xc83228, roughness: 0.44, metalness: 0.45 });
  mats.glassBlue = new THREE.MeshStandardMaterial({ color: 0x3b78a8, roughness: 0.12, metalness: 0.78, envMapIntensity: 1.35 });
  mats.lifeguardBlue = new THREE.MeshStandardMaterial({ color: 0x2574b8, roughness: 0.56 });
  mats.tentOrange = new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.78 });
  mats.tentTeal = new THREE.MeshStandardMaterial({ color: 0x16a085, roughness: 0.78 });
  mats.glassTower.userData.reflective = true;
  mats.storeGlass.userData.reflective = true;
  mats.glassBlue.userData.reflective = true;
  mats.brushedSteel.userData.reflective = true;
  mats.gold.userData.reflective = true;
  facadeMats.push(mats.glassTower, mats.spanishVilla, mats.coralDeco, mats.coastalCondo, mats.redBrick, mats.retail, mats.officeMid, mats.motelFacade);
  lampMaterials.push(mats.lampGlow);

  const TILED_ROAD_MATS = new Set([
    'twoLane', 'roadAvenue', 'highway', 'asphalt', 'dirtRoad',
    'sidewalkStrip', 'curb', 'curbRed', 'gutter', 'boardwalk', 'tactile', 'crosswalk', 'laneArrow', 'roadPaint',
  ]);
  const roadTiles=new Map();
  function addGeo(matKey, geo, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, isDetail = false) {
    const g = normGeo(geo);
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    if (tx || ty || tz) g.translate(tx, ty, tz);
    const map = isDetail ? detailBuckets : buckets;
    if (TILED_ROAD_MATS.has(matKey) && !tx && !ty && !tz) {
      // Road & sidewalk vertices are already in world space. Keep triangles intact at tile edges.
      const a=g.attributes.position.array,uv=g.attributes.uv.array;
      for(let i=0;i<a.length;i+=9){
        const key=matKey+':'+Math.floor(a[i]/160)+':'+Math.floor(a[i+2]/160);
        let tile=roadTiles.get(key);
        if(!tile)roadTiles.set(key,tile={xyz:[],uv:[]});
        for(let k=i;k<i+9;k++)tile.xyz.push(a[k]);
        for(let k=i/3*2;k<i/3*2+6;k++)tile.uv.push(uv[k]);
      }
      return;
    }
    if(Math.abs(tx)>270||Math.abs(tz)>240)matKey+=':'+Math.floor(tx/230)+':'+Math.floor(tz/230);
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
    const neon=/CAMINO|COVE|DINER|BURGER/i.test(text),factory=/COAST|LOGISTICS|TOOL|REPAIR/.test(text),gold=/GOLDEN|BANK/.test(text),sun=/MARKET|MART|CALIFORNIA SUN/.test(text);
    const ink=neon?'#ffe391':gold?'#edcc82':factory?'#282621':sun?'#ffedbf':fg;
    g.fillStyle=neon?'#461927':gold?'#152f40':factory?'#d1c4ac':sun?'#ad3825':bg;
    g.fillRect(0,0,512,128);
    if(sun){g.fillStyle='#236c62';g.fillRect(0,76,512,52);}
    if(factory)for(let k=0;k<512;k+=18){
      g.fillStyle=k%36?'#f6bf42':'#292825';
      for(const y of [0,118])g.fillRect(k,y,18,10);
    }
    g.strokeStyle=neon?'#ff6756':ink;g.lineWidth=3;
    if(neon){g.shadowColor='#ff7654';g.shadowBlur=9;}
    g.strokeRect(5,5,502,118);
    g.strokeRect(10,10,492,108);
    const badge=neon||sun||gold;
    if(badge){
      g.fillStyle=gold?ink:'#ffc154';g.beginPath();g.arc(59,53,33,0,Math.PI*2);g.fill();
      for(let i=0;i<4;i++){
        g.strokeStyle=gold?'#183949':'#206566';g.lineWidth=4;
        g.beginPath();g.moveTo(23,60+i*8);g.bezierCurveTo(53,36+i*8,67,83+i*8,94,56+i*8);g.stroke();
      }
    }
    g.fillStyle=ink;g.textAlign='center';
    g.font='900 49px sans-serif';g.fillText(text,badge?298:256,63,badge?391:468);
    g.font='bold 23px sans-serif';g.fillText(sub,badge?298:256,104,badge?386:463);
    for(const x of [16,496])for(const y of [16,112])g.fillRect(x-2,y-2,4,4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped:false }));
    props.push({kind:'sign',x:cx,y:cy,z:cz,w,h,ry});
    m.position.set(cx, cy, cz); m.rotation.y = ry;
    scene.add(m);
  }
  function addGate(title,sub,bg,fg,x,y,z,w,h,angle=0) {
    const dx=Math.cos(angle),dz=-Math.sin(angle);
    addBox('darkMetal',x,y,z,w+0.4,h+0.34,0.4,0,angle);
    addSignCanvas(title,sub,bg,fg,x+Math.sin(angle)*0.21,y,z+Math.cos(angle)*0.21,w,h,angle);
    for(const side of [-1,1]) {
      const px=x+dx*w*0.46*side, pz=z+dz*w*0.46*side;
      const base=getTerrainHeight(px,pz)-0.45;
      const cap=y-h/2;
      addBox('brushedSteel',px,(base+cap)/2,pz,0.46,cap-base,0.46);
      addCollider(px,pz,0.46,0.46,y,base);
    }
  }
  function addInteractable(item, colorHex = 0xfacc15, yOff = 0.24) {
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
  // 1. PHOTOREALISTIC PACIFIC OCEAN (BATHYMETRY + TURQUOISE SHALLOWS + SURF)
  //    & SEAMLESS CATALINA ISLAND TERRAIN MESH WITH BIOME + ROCK STRATA SHADING
  // =========================================================================
  const BATHY_N = 512;
  const bathyData = new Uint8Array(BATHY_N * BATHY_N * 4);
  for (let py = 0; py < BATHY_N; py++) {
    const wz = ((py + 0.5) / BATHY_N * 2 - 1) * WORLD_HALF;
    for (let px = 0; px < BATHY_N; px++) {
      const wx = ((px + 0.5) / BATHY_N * 2 - 1) * WORLD_HALF;
      const h = getTerrainHeight(wx, wz);
      const depthNorm = h < 0 ? Math.min(1, Math.max(0, -h / 14.5)) : 0;
      const beach = getBeachFactor(wx, wz);
      // Calm water flag inside Lake Park & sheltered upper river/harbor
      const isLake = wx < -920 && wx > -1260 && wz > 360 && wz < 720 ? 1 : 0;
      const isSheltered = (wx > -180 && wx < 520 && wz > 150 && wz < 1090) ? 0.72 : isLake;
      const idx = (py * BATHY_N + px) * 4;
      bathyData[idx]     = Math.round(depthNorm * 255);
      bathyData[idx + 1] = Math.round(beach * 255);
      bathyData[idx + 2] = Math.round((1 - isSheltered) * 255);
      bathyData[idx + 3] = Math.round(Math.min(1, Math.max(0, (h + 4) / 20)) * 255);
    }
  }
  const bathyTex = new THREE.DataTexture(bathyData, BATHY_N, BATHY_N, THREE.RGBAFormat);
  bathyTex.minFilter = THREE.LinearFilter;
  bathyTex.magFilter = THREE.LinearFilter;
  bathyTex.wrapS = THREE.ClampToEdgeWrapping;
  bathyTex.wrapT = THREE.ClampToEdgeWrapping;
  bathyTex.flipY = false;
  bathyTex.needsUpdate = true;

  const oceanUniforms = {
    uTime: { value: 0 },
    uBathy: { value: bathyTex },
    uWorldHalf: { value: WORLD_HALF },
    uSunDir: { value: new THREE.Vector3(-95, 138, -80).normalize() },
    uSunColor: { value: new THREE.Color(0xfff6e2) },
    uSkyZenith: { value: new THREE.Color(0x1e73dc) },
    uSkyHorizon: { value: new THREE.Color(0xcce8ff) },
    uFogColor: { value: new THREE.Color(0xc2e1fa) },
    uFogDensity: { value: 0.00055 },
    uNight: { value: 0.0 },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uBathy;
      uniform float uWorldHalf;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNight;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm2(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = m * p * 2.07;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        vec2 buv = (p / uWorldHalf) * 0.5 + 0.5;
        float inBounds = step(0.0, buv.x) * step(buv.x, 1.0) * step(0.0, buv.y) * step(buv.y, 1.0);
        vec4 b = mix(vec4(1.0, 0.0, 1.0, 0.0), texture2D(uBathy, clamp(buv, 0.001, 0.999)), inBounds);

        float depth = b.r * 14.5; // meters below sea level
        float beach = b.g;
        float exposure = b.b; // 1 = open Pacific surf, 0.28 = sheltered river/harbor, 0 = park lake

        // Multi-directional animated Pacific swell & surface capillary ripples
        float t = uTime;
        float w1 = fbm2(p * 0.036 + vec2(t * 0.24, t * 0.14));
        float w2 = fbm2(p * 0.088 - vec2(t * 0.31, -t * 0.22));
        float w3 = vnoise(p * 0.26 + vec2(t * 0.55, t * 0.35));
        float eps = 0.42;
        float h0 = w1 * 0.55 + w2 * 0.32 + w3 * 0.13;
        float hx = fbm2((p + vec2(eps, 0.0)) * 0.036 + vec2(t * 0.24, t * 0.14)) * 0.55
                 + fbm2((p + vec2(eps, 0.0)) * 0.088 - vec2(t * 0.31, -t * 0.22)) * 0.32
                 + vnoise((p + vec2(eps, 0.0)) * 0.26 + vec2(t * 0.55, t * 0.35)) * 0.13;
        float hz = fbm2((p + vec2(0.0, eps)) * 0.036 + vec2(t * 0.24, t * 0.14)) * 0.55
                 + fbm2((p + vec2(0.0, eps)) * 0.088 - vec2(t * 0.31, -t * 0.22)) * 0.32
                 + vnoise((p + vec2(0.0, eps)) * 0.26 + vec2(t * 0.55, t * 0.35)) * 0.13;
        float waveAmp = mix(0.28, 0.62, exposure);
        vec3 N = normalize(vec3((h0 - hx) * waveAmp * 4.2, 1.0, (h0 - hz) * waveAmp * 4.2));

        // Authentic Southern California / Catalina bathymetric color gradient (true linear RGB for ACES tone mapping!)
        vec3 deepOcean   = mix(vec3(0.004, 0.038, 0.105), vec3(0.003, 0.012, 0.032), uNight);
        vec3 midCoastal  = mix(vec3(0.010, 0.118, 0.210), vec3(0.006, 0.028, 0.058), uNight);
        vec3 shallowTurq = mix(vec3(0.030, 0.310, 0.355), vec3(0.012, 0.068, 0.088), uNight);
        vec3 shoreTint   = mix(vec3(0.095, 0.485, 0.470), vec3(0.024, 0.100, 0.115), uNight);

        float shallowT = smoothstep(0.18, 3.8, depth);
        float deepT    = smoothstep(2.9, 11.4, depth);
        vec3 waterCol  = mix(shoreTint, shallowTurq, smoothstep(0.0, 1.35, depth));
        waterCol = mix(waterCol, midCoastal, shallowT);
        waterCol = mix(waterCol, deepOcean, deepT);
        // Subtle sunlit turquoise reef mottling in shallow coastal waters
        waterCol += vec3(0.008, 0.042, 0.040) * (w1 - 0.45) * (1.0 - deepT) * (1.0 - uNight * 0.7);

        // Balanced Fresnel sky reflection (preserves rich deep Pacific & turquoise color even at low beach eye angles!)
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NoV = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - NoV, 3.6);
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uSkyHorizon * 0.42, uSkyZenith * 0.65, pow(clamp(R.y, 0.0, 1.0), 0.45));
        waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.36 + 0.04, 0.0, 0.42));

        // Crisp sun specular sparkle + turquoise subsurface wave crest scatter
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.45 + pow(max(dot(N, H), 0.0), 36.0) * 0.14;
        float sss = pow(max(dot(V, -L + N * 0.5), 0.0), 3.0) * (1.0 - deepT * 0.65) * 0.12;
        waterCol += uSunColor * spec * mix(1.0, 0.3, uNight);
        waterCol += vec3(0.04, 0.24, 0.23) * sss * (1.0 - uNight * 0.8);

        // Animated Coastal Surf & Crisp Breaking Whitewater Foam
        float foamNoise = fbm2(p * 0.14 + vec2(t * 0.18, -t * 0.12));
        float fineFoam  = vnoise(p * 0.55 - vec2(t * 0.38, t * 0.25));
        // 1) Delicate lacy shoreline swash right where water meets sand/rock
        float edgeSwash = smoothstep(0.65 + foamNoise * 0.35, 0.02, depth) * (0.55 + 0.45 * fineFoam);
        // 2) Distinct parallel rolling breaking surf lines on sandy beaches (Sunset Beach & coves!)
        float wavePhase = sin(depth * 5.6 - t * 2.25 + foamNoise * 3.4);
        float beachBreakers = smoothstep(0.66, 0.95, wavePhase) * smoothstep(3.2, 0.30, depth) * beach * exposure;
        // 3) Surging whitewater splash hugging rocky headlands & sea stacks
        float cliffSplash = smoothstep(1.55, 0.08, depth) * (1.0 - beach * 0.78) * exposure *
                            smoothstep(0.38, 0.78, foamNoise * 0.75 + 0.35 * sin(t * 2.1 + p.x * 0.04 + p.y * 0.04));

        float totalFoam = clamp((edgeSwash * mix(0.35, 0.88, exposure) + beachBreakers * 0.82 + cliffSplash * 0.86), 0.0, 1.0);
        vec3 foamCol = mix(vec3(0.76, 0.84, 0.88), vec3(0.14, 0.20, 0.28), uNight);
        waterCol = mix(waterCol, foamCol, totalFoam * 0.84);

        // Exponential distance fog matching Three.js FogExp2 (linear fog color)
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(waterCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const pacificOcean = new THREE.Mesh(new THREE.PlaneGeometry(7600, 7600), waterMat);
  pacificOcean.rotation.x = -Math.PI * 0.5;
  pacificOcean.position.y = OCEAN_Y;
  scene.add(pacificOcean);

  // Sculpted Catalina Island Terrain with Seamless Global Normals, Rich SoCal Biomes & Rock Strata
  textures.terrainDetailTex.repeat.set(1, 1);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainDetailTex,
    bumpMap: textures.terrainBumpTex,
    bumpScale: 0.24,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTerrainWPos;\nvarying vec3 vTerrainWNorm;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvTerrainWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainWNorm = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTerrainWPos;\nvarying vec3 vTerrainWNorm;`)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        // World-space California coastal sedimentary rock strata & macro earth tone variation
        float tSlope = clamp(1.0 - vTerrainWNorm.y, 0.0, 1.0);
        float rockMask = smoothstep(0.16, 0.44, tSlope);
        float strataBand = sin(vTerrainWPos.y * 0.58 + sin(vTerrainWPos.x * 0.032 + vTerrainWPos.z * 0.027) * 2.4) * 0.5 + 0.5;
        float fineCrack  = sin(vTerrainWPos.x * 0.21 - vTerrainWPos.z * 0.19 + vTerrainWPos.y * 0.35) * 0.5 + 0.5;
        float cliffShade = mix(0.84, 1.14, strataBand * 0.72 + fineCrack * 0.28);
        float macroVar   = 0.94 + 0.12 * sin(vTerrainWPos.x * 0.011 + 1.2) * cos(vTerrainWPos.z * 0.013 - 0.7);
        diffuseColor.rgb *= mix(macroVar, cliffShade, rockMask);
        // Darken wet shoreline band right where waves lap the beach or rocks
        float wetShore = smoothstep(0.85, -0.05, vTerrainWPos.y) * smoothstep(-1.5, -0.1, vTerrainWPos.y);
        diffuseColor.rgb *= mix(1.0, 0.74, wetShore);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // Subtle glossy sheen on wet wave-washed shoreline sand & tidal rocks
        float wetGloss = smoothstep(0.75, 0.0, vTerrainWPos.y) * smoothstep(-1.2, -0.05, vTerrainWPos.y);
        roughnessFactor = mix(roughnessFactor, 0.24, wetGloss);
      `);
  };

  const mixHex = (a, b, t, out) => {
    out.setHex(a).lerp(_cMix.setHex(b), Math.max(0, Math.min(1, t)));
    return out;
  };
  const _cMix = new THREE.Color();
  const _cTmp = new THREE.Color();
  const _cRock = new THREE.Color();
  const _cSand = new THREE.Color();
  const ss = (e0, e1, v) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let x0 = -WORLD_HALF; x0 < WORLD_HALF; x0 += 200) {
    for (let z0 = -WORLD_HALF; z0 < WORLD_HALF; z0 += 200) {
      let dry = false;
      for (let x = x0; x <= x0 + 200 && !dry; x += 8) {
        for (let z = z0; z <= z0 + 200; z += 8) {
          if (getTerrainHeight(x, z) > -2.5) { dry = true; break; }
        }
      }
      if (!dry) continue;
      const terrainGeo = new THREE.PlaneGeometry(200, 200, 50, 50);
      terrainGeo.rotateX(-Math.PI * 0.5).translate(x0 + 100, 0, z0 + 100);
      const posAttr = terrainGeo.getAttribute('position');
      const uvAttr = terrainGeo.getAttribute('uv');
      const nrmAttr = terrainGeo.getAttribute('normal');
      const colArr = new Float32Array(posAttr.count * 3);

      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        const y = getTerrainHeight(x, z);
        posAttr.setY(i, y);
        uvAttr.setXY(i, x * 0.065, z * 0.065);

        // Continuous global normals across all 200m chunks (ZERO chunk seam lines!)
        const gn = getTerrainNormal(x, z);
        nrmAttr.setXYZ(i, gn.x, gn.y, gn.z);

        const slope = 1 - gn.y;
        const n = getTerrainNoise(x, z);
        const beach = getBeachFactor(x, z);
        const avgNbr = (getTerrainHeight(x + 8, z) + getTerrainHeight(x - 8, z) +
                        getTerrainHeight(x, z + 8) + getTerrainHeight(x, z - 8)) * 0.25;
        const gully = ss(0.18, 2.2, avgNbr - y) * ss(10, 55, y);

        // Base coastal basin turf -> olive hills -> dry golden California chaparral -> alpine ridge!
        mixHex(0x5b8244, 0x456335, ss(4, 48, y) * (0.55 - n * 0.4), _cTmp);
        _cTmp.lerp(_cMix.setHex(0x9b8c58), ss(16, 155, y) * Math.max(0, Math.min(1, 0.48 + n * 0.65)));
        _cTmp.lerp(_cMix.setHex(0xb09966), ss(210, 480, y) * 0.62);
        const shadeWood = Math.max(gully * 0.72, ss(-0.1, -0.55, gn.z) * ss(22, 110, y) * 0.42);
        _cTmp.lerp(_cMix.setHex(0x36522c), shadeWood);

        // Weathered California coastal sandstone & granite on steep cliffs, bluffs & mountain faces
        const rockAmt = ss(0.13, 0.36, slope);
        mixHex(0x887e70, 0x5f5950, ss(0.32, 0.68, slope) * (0.65 + n * 0.35), _cRock);
        _cRock.lerp(_cMix.setHex(0x9a8c74), ss(140, 420, y) * 0.35);
        _cTmp.lerp(_cRock, rockAmt);

        // Warm sunlit golden California beach sand (rich full golden sand across Sunset Beach & coves!)
        const sandAmt = Math.max(
          ss(2.7, 0.3, y) * 0.42,
          ss(3.4 + beach * 1.6, 1.35, y) * beach
        ) * (1 - rockAmt * 0.85);
        mixHex(0xb59b6d, 0xe8d3a3, ss(0.05, 0.95, y), _cSand);
        _cTmp.lerp(_cSand, Math.min(1, sandAmt));

        // Underwater seafloor (warm sandy seabed near beaches, dark kelp/rock offshore)
        if (y < 0.0) {
          _cTmp.lerp(_cMix.setHex(beach > 0.3 ? 0x9c9068 : 0x3b4d4a), ss(0.0, -3.5, y));
        }

        const micro = (Math.sin(x * 0.085 + z * 0.04) * Math.cos(z * 0.085 - x * 0.03)) * 0.025;
        colArr[i * 3]     = Math.min(1, Math.max(0, _cTmp.r + micro));
        colArr[i * 3 + 1] = Math.min(1, Math.max(0, _cTmp.g + micro));
        colArr[i * 3 + 2] = Math.min(1, Math.max(0, _cTmp.b + micro * 0.85));
      }
      nrmAttr.needsUpdate = true;
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.receiveShadow = true;
      scene.add(terrainMesh);
    }
  }

  // =========================================================================
  // 2. TERRAIN-HUGGING PAVED ROADS, MOUNTAIN TRAIL & DOWNTOWN SIDEWALKS
  // =========================================================================
  const { lamps, getSidewalkRaise, finishStreets } = buildStreets({ addGeo, addBox, addCollider, mats, props, trafficLights });
  const interiorLight=new THREE.PointLight(0xffefce,0,20,1.65);
  scene.add(interiorLight);
  const poolLights=Array.from({length:4},()=>{
    const lamp=new THREE.PointLight(0xffd9a0,0,16,1.85);
    scene.add(lamp);
    return lamp;
  });

  // Sidewalk Block Pads in Downtown Basin
  const dtBlocks = [
    [-91,43,82.5,38], [-125,67.87,14.4,11.74], [-109.5,71.87,43,3.74],[-64.9,71.87,30.2,3.74],
    [-5.25,48.87,66,49.74], [86.25,48.87,91.98,49.74],
    [-91,112.75,82.5,53], [-5.25,112.75,66,53], [86.25,112.75,91.98,53],
  ];
  for(const x of [-476,-372]) {
    for(const [z,depth] of [[49,49],[113,53],[192,79]]) dtBlocks.push([x,z,91,depth]);
  }
  for (const [bx, bz, bw, bd] of dtBlocks) {
    addBox('sidewalk', bx, DOWNTOWN_Y + 0.025, bz, bw, 0.23, bd, 0.14);
    ramps.push({x0:bx-bw/2,x1:bx+bw/2,z0:bz-bd/2,z1:bz+bd/2,y0:DOWNTOWN_Y+0.14,y1:DOWNTOWN_Y+0.14,dir:'flat'});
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
    // Tapered trunks and curved, pointed fronds with a central ridge.
    const height=7.4*scale;
    addGeo('trunk',new THREE.CylinderGeometry(0.19*scale,0.35*scale,height+0.4,8),tx,gy+height/2-0.2,tz,0,0,0,isDetail);
    for(let j=0;j<11;j++) {
      const a=j*2.4, verts=[];
      const leaf=(k,side)=>{
        const t=k/6, length=scale*(j%2?3.6:2.9);
        return [side*scale*0.55*Math.sin(t*Math.PI),scale*(t*(j%2?2.9:4.2)-t*t*4.15-(side?0.13:0)*Math.sin(t*Math.PI)),t*length];
      };
      for(let k=0;k<6;k++) for(const side of [-1,1]) {
        verts.push(...leaf(k,0),...leaf(k+1,0),...leaf(k,side),...leaf(k+1,0),...leaf(k+1,side),...leaf(k,side));
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
      g.computeVertexNormals();
      addGeo(j%2?'palmGreen':'foliageBush',g,tx,gy+height-0.05,tz,0,a,0,isDetail);
    }
    for(const key of ['palmGreen','foliageBush']) mats[key].side=THREE.DoubleSide;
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

  const buildEnterable=createArchitect({addBox,addCollider,addSignCanvas,addTerracottaRoof,interiors,buildingMinimap,ramps});

  // =========================================================================
  // 4. KEY ENTERABLE SHOPS, SAFEHOUSE, BANK & DOWNTOWN THEFT CITY
  // =========================================================================
  // 0) SAFEHOUSE: Dude's Coastal Villa (-102, 46)
  buildEnterable({
    id: 'safehouse', name: '내 집 · 카사 델 솔', cx: LANDMARKS.safehouse.x, cz: LANDMARKS.safehouse.z,
    w: 24, d: 19, h: 5.1, doorFace: '+z', accentKey: 'neonCyan', accentHex: '#38bdf8',
    extMat: 'stuccoWarm', signTitle: 'CASA DEL SOL', signSub: 'SAFEHOUSE • HOME', tag: 'S', terracotta: true,
  });
  addBox('white', LANDMARKS.safehouse.x + 3.5, DOWNTOWN_Y + 0.625, LANDMARKS.safehouse.z - 2.6, 3.2, 0.85, 4.0, 0);
  addBox('neonCyan', LANDMARKS.safehouse.x + 3.5, DOWNTOWN_Y + 1.21, LANDMARKS.safehouse.z - 3.4, 3.0, 0.35, 1.8, 0);
  addCollider(LANDMARKS.safehouse.x+3.5,LANDMARKS.safehouse.z-2.6,3.2,4,DOWNTOWN_Y+1.2);
  addInteractable({
    id: 'safehouse_bed', x: LANDMARKS.safehouse.x + 3.5, z: LANDMARKS.safehouse.z - 0.2, radius: 3.6, cooldown: 0,
    prompt: '[E/F] 안전가옥 휴식 (체력·방어력 100% · 수배 완화)',
    action: () => callbacks.onSafehouseRest(),
  }, 0x38bdf8);

  // 1) AMMU-NATION GUN SHOP (-24, 108) — Buy all 15 Weapons, Ammo & Armor!
  buildEnterable({
    id: 'gunshop', name: 'AMMU-NATION 총포상', cx: LANDMARKS.gunShop.x, cz: LANDMARKS.gunShop.z,
    w: 24, d: 23, h: 5.8, doorFace: '+z', accentKey: 'neonGreen', accentHex: '#10b981',
    upperFloors: 3, upperMat: 'redBrick', extMat: 'stuccoWarm', signTitle: 'AMMU-NATION', signSub: '15 WEAPONS • ARMOR • AMMO', tag: 'A',
  });
  addBox('steel', LANDMARKS.gunShop.x, DOWNTOWN_Y + 0.8, LANDMARKS.gunShop.z - 3.6, 11, 1.2, 1.4, 0.25);
  addBox('brushedSteel', LANDMARKS.gunShop.x - 8.2, DOWNTOWN_Y + 1.7, LANDMARKS.gunShop.z, 0.5, 3.0, 9.5, 0);
  addBox('brushedSteel', LANDMARKS.gunShop.x + 8.2, DOWNTOWN_Y + 1.7, LANDMARKS.gunShop.z, 0.5, 3.0, 9.5, 0);
  addCollider(LANDMARKS.gunShop.x,LANDMARKS.gunShop.z-3.6,11,1.4,DOWNTOWN_Y+1.4);
  for(const s of [-1,1]) addCollider(LANDMARKS.gunShop.x+s*8.2,LANDMARKS.gunShop.z,0.5,9.5,DOWNTOWN_Y+3);
  addInteractable({
    id: 'gun_shop_desk', x: LANDMARKS.gunShop.x, z: LANDMARKS.gunShop.z - 1.4, radius: 4.8, cooldown: 0,
    prompt: '[E/F] AMMU-NATION 총포상 열기 (15종 무기 · 방탄복 · 탄약 구매)',
    action: () => callbacks.onOpenGunShop(),
  }, 0x10b981);

  // 2) SUNSET AUTO CAR DEALERSHIP (52, 108) — Buy & Spawn all 10+ Vehicles!
  buildEnterable({
    id: 'cardealer', name: 'SUNSET AUTO 대리점', cx: LANDMARKS.carDealer.x, cz: LANDMARKS.carDealer.z,
    w: 23, d: 23, h: 5.9, doorFace: '+z', accentKey: 'neonCyan', accentHex: '#38bdf8',
    upperFloors: 4, upperMat: 'glassTower', extMat: 'stuccoMint', signTitle: 'SUNSET AUTO', signSub: 'BUY CARS • BIKES • BOATS', tag: 'C',
  });
  addBox('limestoneTrim', LANDMARKS.carDealer.x, DOWNTOWN_Y + 0.4, LANDMARKS.carDealer.z - 2.0, 6.5, 0.4, 3.8, 0);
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
    w: 27, d: 25, h: 6.2, doorFace: '+z', accentKey: 'neonGold', accentHex: '#facc15',
    upperFloors: 9, upperMat: 'coralDeco', extMat: 'stuccoWarm', signTitle: 'THEFT CITY BANK', signSub: 'VAULT HEIST • +$1,500', tag: 'B',
  });
  for (const ox of [-7.6, -4.4, 4.4, 7.6]) {
    addGeo('limestoneTrim', new THREE.CylinderGeometry(0.45, 0.50, 6, 10), LANDMARKS.bank.x + ox, DOWNTOWN_Y + 3.2, LANDMARKS.bank.z + 13.55);
    addCollider(LANDMARKS.bank.x+ox,LANDMARKS.bank.z+13.55,1,1,DOWNTOWN_Y+6.2);
  }
  addBox('limestoneTrim',14,DOWNTOWN_Y+6.4,65.4,22,0.5,2.6);
  addBox('concrete',14,DOWNTOWN_Y+0.1,65.4,22,0.2,2.6);
  addBox('gold', LANDMARKS.bank.x - 1.2, DOWNTOWN_Y + 0.625, LANDMARKS.bank.z - 5.8, 1.6, 0.85, 1.1, 0);
  addBox('cashGreen', LANDMARKS.bank.x + 1.2, DOWNTOWN_Y + 0.625, LANDMARKS.bank.z - 5.8, 1.6, 0.85, 1.1, 0);
  addInteractable({
    id: 'bank_heist', x: LANDMARKS.bank.x, z: LANDMARKS.bank.z - 4.4, radius: 4.5, cooldown: 0,
    prompt: '[E/F] 중앙은행 금고 개방 (+$1,500 / 경찰 ★3 출동)',
    action: () => { vaultOpenTarget = -Math.PI * 0.58; callbacks.onBankHeist(LANDMARKS.bank.x, LANDMARKS.bank.z - 4.4); },
  }, 0xfacc15);

  // 4) 24/7 SURF MART (-64, 108)
  buildEnterable({
    id: 'mart', name: '24/7 서프 마트', cx: LANDMARKS.mart.x, cz: LANDMARKS.mart.z,
    w: 26, d: 22, h: 5.5, doorFace: '+z', accentKey: 'neonOrange', accentHex: '#fb923c',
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
    w: 26, d: 22, h: 5.5, doorFace: '+z', accentKey: 'neonRed', accentHex: '#f43f5e',
    extMat: 'stuccoCoral', signTitle: 'BURGER SHOT', signSub: 'HEAL + TURBO BUFF', tag: 'D',
  });
  addBox('brushedSteel',92,DOWNTOWN_Y+6.84,56,4,1.76,4);
  addGeo('bunGold', new THREE.CylinderGeometry(3.0, 3.0, 0.8, 12), LANDMARKS.diner.x, DOWNTOWN_Y + 8.1, LANDMARKS.diner.z);
  addGeo('pattyBrown', new THREE.CylinderGeometry(3.1, 3.1, 0.6, 12), LANDMARKS.diner.x, DOWNTOWN_Y + 8.8, LANDMARKS.diner.z);
  addBox('cheeseYellow', LANDMARKS.diner.x, DOWNTOWN_Y + 9.2, LANDMARKS.diner.z, 4.5, 0.22, 4.5, 0, 0.4);
  addGeo('bunGold', new THREE.SphereGeometry(3.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), LANDMARKS.diner.x, DOWNTOWN_Y + 9.25, LANDMARKS.diner.z);
  addInteractable({
    id: 'diner_eat', x: LANDMARKS.diner.x, z: LANDMARKS.diner.z - 2.0, radius: 4.2, cooldown: 0,
    prompt: '[E/F] 더블 버거 식사 (체력 100% + 20초 질주 버프 / -$30)',
    action: () => callbacks.onDinerBurger(),
  }, 0xf43f5e);

  buildEnterable({id:'garage',name:LANDMARKS.garage.name,cx:-66,cz:48,w:24,d:21,h:6.8,
    accentKey:'neonCyan',accentHex:'#38bdf8',signTitle:"PAY 'N' SPRAY",signSub:'REPAIRS • CUSTOM PAINT',tag:'P'});
  buildEnterable({id:'police',name:LANDMARKS.policeHQ.name,cx:92,cz:108,w:29,d:25,h:6,
    upperFloors:5,upperMat:'coastalCondo',extMat:'concrete',accentKey:'neonCyan',accentHex:'#60a5fa',
    signTitle:'TCPD HQ',signSub:'THEFT CITY POLICE',tag:'PD'});
  buildEnterable({id:'hospital',name:LANDMARKS.hospital.name,cx:-108,cz:108,w:36,d:26,h:6.2,
    upperFloors:7,upperMat:'glassTower',extMat:'white',accentKey:'neonRed',accentHex:'#ef4444',
    signTitle:'ST. BAY HOSPITAL',signSub:'COUNTY MEDICAL',tag:'H'});

  const towers = [
    [-21,46,28,28,13,'glassTower','Pacific Plaza','billboardA'],
    [56,46,27,26,11,'coralDeco','Sunset Hotel','billboardB'],
    [119,50,19,28,8,'coastalCondo','Ocean Suites'],
    [119,110,19,27,6,'spanishVilla','Paloma Inn','billboardC'],
    [11,110,28,26,14,'glassTower','Bay Centre'],
    [169,103,27,26,7,'redBrick','Pier Market'],
    [-189,24,24,26,4,'coastalCondo','West Bay'],
    [-178, -32,29,23,3,'redBrick','Hill Station'],
  ];
  for(const [i,[x,z,w,d,floors,mat,title,billboard]] of towers.entries()) {
    buildEnterable({id:'lobby'+i,name:title,cx:x,cz:z,w,d,h:5.9,style:'lobby',
      upperMat:mat,upperFloors:floors,billboard,extMat:['stuccoMint','stuccoCoral','stuccoSand'][i%3],
      accentKey:['neonCyan','neonOrange','neonGold'][i%3],accentHex:['#62dbff','#ffad67','#facc15'][i%3],
      signTitle:title.toUpperCase(),signSub:['OFFICES • RECEPTION','LOBBY • CHECK IN','RESIDENCES'][i%3]});
  }

  // Avenues, planted verges, public seating and sheltered stops.
  for (const z of [29,70,91,134,157]) for(let x=-125;x<140;x+=23) {
    if(isOnRoad(x,z,3) || interiors.some(r=>x>r.x0-2 && x<r.x1+2 && z>r.z0-4 && z<r.z1+5) ||
       props.some(p=>p.kind==='lamp' && Math.hypot(x-p.x,z-p.z)<3)) continue;
    addPalmTree(x,z,0.88+rng()*0.46,false);
  }
  for(const [x,z] of [[-67,90],[83,135],[6,29],[64,90],[-13,134],[-112,29]]) {
    const y=DOWNTOWN_Y+0.14;
    for(const off of [-2.9,2.9]) addBox('darkMetal',x+off,y+1.65,z,0.18,3.3,0.2);
    addBox('darkMetal',x,y+3.32,z,6.6,0.18,3.4);
    addBox('neonCyan',x,y+3.32,z+1.72,6.6,0.12,0.06);
    addBox('storeGlass',x,y+1.75,z-0.1,5.8,2.86,0.15);
    addBox('wood',x,y+0.62,z+0.54,4.4,0.16,0.78,0.25);
    for(const off of [-1.8,1.8]) addBox('brushedSteel',x+off,y+0.29,z+0.54,0.2,0.58,0.62);
    addCollider(x,z+0.35,5.9,1.12,y+3);
    addBox('billboardC',x,y+1.93,z+0.015,4.15,1.32,0.09,0);
    props.push({kind:'stop',x,z});
  }
  for(const [x,z] of [[-114,58],[-90,58],[73,64],[-89,126],[51,132],[77,129],[23,30],[-31,65]]) {
    const h=getTerrainHeight(x,z)+0.12;
    addBox('concrete',x,h+0.35,z,3.75,0.78,1.36);
    addBox('trunk',x,h+0.75,z,3.45,0.08,1.12);
    for(const off of [-1.08,0,1.08]) addGeo('foliageBush',new THREE.DodecahedronGeometry(0.82),x+off,h+1,z);
    addCollider(x,z,3.75,1.36,h+1.35);
    props.push({kind:'planter',x,z});
  }

  // =========================================================================
  // 5. OCEAN BEACH BOARDWALK PIER & ROTATING FERRIS WHEEL (South Coast!)
  // =========================================================================
  const pierX = 16, pierZ0 = 178, pierZ1 = 262;
  addBox('wood', pierX, 2.48, (pierZ0 + pierZ1) * 0.5, 16, 0.6, pierZ1 - pierZ0, 0.18);
  ramps.push({ x0: pierX - 8, x1: pierX + 8, z0: pierZ0, z1: pierZ1, y0: 2.78, y1: 2.78, dir: 'flat' });
  for (let pz = pierZ0 + 6; pz <= pierZ1 - 4; pz += 14) {
    addGeo('trunk', new THREE.CylinderGeometry(0.45, 0.45, 5.0, 6), pierX - 6.8, 0.1, pz);
    addGeo('trunk', new THREE.CylinderGeometry(0.45, 0.45, 5.0, 6), pierX + 6.8, 0.1, pz);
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
  for(const x of [-515,-476,-438,-410,-372,-334]) for(const z of [30,94,135,159,226]) {
    if(!props.some(p=>p.kind==='lamp' && Math.hypot(x-p.x,z-p.z)<4)) addPalmTree(x,z,1.04,false);
  }
  for(const [i,[x,z,w,d,mat,pool]] of HOUSES.entries()) {
    const y=getTerrainHeight(x,z);
    if(x<-300 && [55,120].includes(z)) {
      const title=['Harbor Hall','Palm Court','Westhaven','Bay Hotel','Civic Plaza','The Pacific','Sol Market','Mar Vista'][Math.floor(i/6)*2+(z===120?1:0)];
      buildEnterable({id:'west'+i,name:title,cx:x,cz:z,w,d,h:5.7,style:'lobby',extMat:mat,
        upperFloors:3+(i*7)%8,upperMat:['coralDeco','glassTower','coastalCondo'][i%3],
        accentKey:'neonCyan',accentHex:'#67efd2',signTitle:title.toUpperCase(),signSub:'WESTHAVEN'});
    } else buildEnterable({id:'villa'+i,name:'Coastal Villa '+(i+1),cx:x,cz:z,w,d,h:4.65,
      extMat:mat,style:'house',terracotta:true,upperFloors:i%3===1?0:1,
      upperMat:i%3===2?'coastalCondo':'spanishVilla',accentKey:'limestoneTrim',accentHex:'#d99b66'});
    if(pool) {
      const pz=z-d/2-4.4;
      addBox('limestoneTrim',x,y+0.02,pz,11,0.34,6.6);
      addBox('poolWater',x,y+0.2,pz,10,0.05,5.6);
      ramps.push({x0:x-5.5,x1:x+5.5,z0:pz-3.3,z1:pz+3.3,y0:y+0.22,y1:y+0.22,dir:'flat'});
    }
    if(!isOnRoad(x+w/2+2,z+4,1.5)) addPalmTree(x+w/2+2,z+4,0.95,true);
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
    const sy = Math.max(...Array.from({length:77},(_,k)=>getTerrainHeight(LANDMARKS.signHill.x+k-38,LANDMARKS.signHill.z)));
    signMesh.position.set(LANDMARKS.signHill.x, sy + 9.2, LANDMARKS.signHill.z);
    scene.add(signMesh);
    for (let sx = -32; sx <= 32; sx += 16) {
      const bottom=getTerrainHeight(LANDMARKS.signHill.x+sx,LANDMARKS.signHill.z-0.6)-0.55;
      addBox('darkMetal',LANDMARKS.signHill.x+sx,(bottom+sy+12)/2,LANDMARKS.signHill.z-0.6,0.6,sy+12-bottom,0.6);
    }
    for(const dy of [6,11]) {
      addBox('darkMetal',LANDMARKS.signHill.x,sy+dy,LANDMARKS.signHill.z-0.21,66,0.28,0.42);
    }
  }

  // =========================================================================
  // 7. MOUNT THEFT SUMMIT OVERLOOK, PINE FOREST & RADIO TOWER!
  // =========================================================================
  {
    const sx = LANDMARKS.summit.x, sz = LANDMARKS.summit.z, sy = getTerrainHeight(sx, sz);
    // Wooden scenic overlook deck + tall red/white radio mast
    addBox('wood', sx, sy - 0.1, sz, 18, 0.6, 16, 0.22);
    ramps.push({x0:sx-9,x1:sx+9,z0:sz-8,z1:sz+8,y0:sy+0.2,y1:sy+0.2,dir:'flat'});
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
    if (gy < 5.0 || gy > 64 || isPointBlocked(tx,tz,4,gy+1)) continue;
    if (isOnRoad(tx, tz, 6.0)) continue;
    if (Math.hypot(tx - LANDMARKS.fortMesa.x, tz - LANDMARKS.fortMesa.z) < 52) continue;
    if (Math.hypot(tx - LANDMARKS.signHill.x, tz - LANDMARKS.signHill.z) < 38) continue;
    if (HOUSES.some((h) => Math.hypot(tx - h[0], tz - h[1]) < 15)) continue;
    const isDetail = i >= 85;
    if (gy > 16 || tx < -65) addPineTree(tx, tz, 0.85 + rng() * 0.65, isDetail);
    else addPalmTree(tx, tz, 0.85 + rng() * 0.35, isDetail);
  }
  for (let i = 0; i < 42; i++) {
    const bx = -280 + rng() * 440, bz = -270 + rng() * 270;
    const gy = getTerrainHeight(bx, bz);
    if (gy < 9 || isOnRoad(bx, bz, 6) || isPointBlocked(bx,bz,6,gy+1) || interiors.some(r=>bx>r.x0-6 && bx<r.x1+6 && bz>r.z0-6 && bz<r.z1+6)) continue;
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
    addGate('RESTRICTED AREA', 'FORT MESA • 출입 금지 구역', '#7f1d1d', '#facc15', fx, fy + 5.6, fz + 38.4, 13, 2.8, 0);
    // Barracks, Hangar, Watchtower
    ramps.push({x0:fx-42,x1:fx+42,z0:fz-38,z1:fz+38,y0:fy+0.16,y1:fy+0.16,dir:'flat'});
    for(const [x,z,w,d,title] of [[fx-19,fz-13,31,22,'HANGAR 01'],[fx+18,fz-16,27,19,'BARRACKS']]) {
      buildEnterable({id:title,name:title,cx:x,cz:z,w,d,h:7.6,style:'hangar',
        extMat:'steelOlive',accentKey:'hazard',accentHex:'#facc15',signTitle:title,signSub:'FORT MESA'});
    }
    addBox('darkMetal', fx + 34, fy + 6.5, fz + 28, 4.5, 13, 4.5, 0);
    addCollider(fx + 34, fz + 28, 4.8, 4.8, fy + 14, fy - 2);
    buildingMinimap.push({ x: fx, z: fz, w: 84, h: 76, col: '#dc2626', tag: '!' });
  }

  // Cartel Harbor Container Yard (242, 62) & Santa Cruz Marina + Lighthouse (224, 158)
  {
    const cx = LANDMARKS.cartelDock.x, cz = LANDMARKS.cartelDock.z, cy = getTerrainHeight(cx, cz);
    addBox('asphalt', cx, cy + 0.08, cz, 70, 0.2, 72, 0.12);
    ramps.push({x0:cx-35,x1:cx+35,z0:cz-36,z1:cz+36,y0:cy+0.18,y1:cy+0.18,dir:'flat'});
    const cList = ['steelRed', 'steelBlue', 'steelAmber'];
    for (let i = 0; i < 6; i++) {
      const kx = cx - 18 + (i % 3) * 18, kz = cz - 14 + Math.floor(i / 3) * 22;
      addBox(cList[i % 3], kx, cy + 1.98, kz, 12.2, 3.6, 5.2, 0.2);
      addCollider(kx, kz, 12.2, 5.2, cy + 4.2, cy - 1);
    }
    // The straddle crane spans a container lane. Stanchions and crates
    // also serve as cover in the yard.
    for(const sx of [-1,1]) {
      const x=cx+18+sx*9;
      for(const sz of [-1,1]) {
        const z=cz-14+sz*6;
        addBox('steelAmber',x,cy+6.1,z,1.05,12,1.05,0.3);
        addCollider(x,z,1.05,1.05,cy+12);
        addBox('darkMetal',x,cy+0.87,z,1.7,1.4,2.4);
        addBox('steelAmber',cx+18,cy+12,z,22,1.15,1.32,0.15);
      }
      addBox('steelAmber',x,cy+11.2,cz-14,1.05,1.12,13,0.15);
      addBox('darkMetal',cx+18+sx*3,cy+9,cz-14,0.1,6,0.1);
    }
    addBox('darkMetal',cx+18,cy+12.4,cz-14,7,0.64,13);
    addBox('steelAmber',cx+18,cy+6,cz-14,8,0.55,2.38);
    addBox('steelBlue',cx+27,cy+9.8,cz-9,2.7,2.4,3.45);
    addBox('storeGlass',cx+27,cy+10.1,cz-9,2.85,1.25,3.52);
    for(const [dx,dz,w,h] of [[-24,21,6,2.5],[12,24,7,3.2],[-12,-24,4,2.2]]) {
      addBox('wood',cx+dx,cy+0.18+h/2,cz+dz,w,h,3.4,0.32);
      addCollider(cx+dx,cz+dz,w,3.4,cy+0.18+h);
      for(const s of [-1,1]) addBox('darkMetal',cx+dx+s*w*0.35,cy+0.18+h/2,cz+dz,0.18,h+0.03,3.47);
    }
    addGate('CARTEL DOCKS', '출입 주의 · 무장 구역', '#450a0a', '#fb923c', cx - 35.4, cy + 5.35, cz, 13, 2.5, -Math.PI * 0.5);
    buildingMinimap.push({ x: cx, z: cz, w: 68, h: 70, col: '#f97316', tag: '!' });

    // Marina Wooden Boat Docks extending into Marina Cove!
    const mx = LANDMARKS.marina.x, mz = LANDMARKS.marina.z;
    addGeo('wood',createRampGeo(213,223,160,165,1.45,DOWNTOWN_Y+0.06,'-z'));
    ramps.push({x0:213,x1:223,z0:160,z1:165,y0:1.45,y1:DOWNTOWN_Y+0.06,dir:'-z'});
    addBox('wood',218,2.45,158,10,0.42,4,0.2);
    ramps.push({x0:213,x1:223,z0:156,z1:160,y0:2.66,y1:2.66,dir:'flat'});
    addBox('wood',216,1.2,168,8,0.5,6.0,0.2);
    for(const x of [214,224,234,244,251]) for(const z of [166,170]) {
      addGeo('trunk',new THREE.CylinderGeometry(0.28,0.34,9,8),x,-2.85,z);
    }
    addBox('wood', mx + 12, 1.2, mz + 10, 32, 0.5, 6.0, 0.2);
    ramps.push({ x0: mx - 12, x1: mx + 28, z0: mz + 7, z1: mz + 13, y0: 1.45, y1: 1.45, dir: 'flat' });
    addGate('SANTA CRUZ MARINA', 'BOAT DOCK • OCEAN ACCESS', '#0c4a6e', '#38bdf8', mx - 6, 6.1, mz + 2, 12, 2.2, Math.PI);

    // Classic Red & White California Lighthouse on SE rocky point (272, 128)!
    const lx = 273, lz = 139, ly = Math.max(2.0, getTerrainHeight(lx, lz));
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

  finishTown(addBox, addGeo, addCollider, addSignCanvas, ramps, addPalmTree);
  const cityStats = buildBigEchoCity({
    scene, mats, addBox, addGeo, addCollider, addSignCanvas,
    colliders, interiors, ramps, buildingMinimap,
  });
  // Batch static geometry by material. Release the source meshes after merging.
  function flushBuckets(bucketMap, storeTarget) {
    for (const [key, list] of bucketMap.entries()) {
      const matKey=key.split(':')[0];
      if (!list.length) continue;
      const merged = list.length===1?list[0]:mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mats[matKey]);
      mesh.matrixAutoUpdate=false;
      mesh.matrixWorldAutoUpdate=false;
      mesh.receiveShadow = true;
      mesh.castShadow = !['asphalt','twoLane','roadAvenue','highway','dirtRoad','crosswalk','laneArrow','roadPaint','tactile','sidewalk','sidewalkStrip','curb','curbRed','gutter','boardwalk','marble','poolWater','fence','parkingLot','sportsField','orchardRow'].includes(matKey);
      scene.add(mesh);
      if (storeTarget) storeTarget.push(mesh);
    }
  }
  for(const [key,tile] of roadTiles){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(tile.xyz,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(tile.uv,2));
    geo.computeVertexNormals();
    buckets.set(key,[geo]);
  }
  roadTiles.clear();
  flushBuckets(buckets, null);
  flushBuckets(detailBuckets, detailMeshes);
  buckets.clear();
  detailBuckets.clear();

  // Pre-expand by 12 m so ordinary point and hull queries use just one cell.
  cells=new Map();const empty=[];
  for(const c of colliders){
    for(let i=Math.floor((c.x0-12)/32);i<=Math.floor((c.x1+12)/32);i++)
      for(let j=Math.floor((c.z0-12)/32);j<=Math.floor((c.z1+12)/32);j++){
        const key=i*512+j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(c);
      }
  }
  finishStreets(scene, { isPointBlocked, interiors });
  buildNature(scene, textures, detailMeshes, isPointBlocked);
  function nearby(x,z,r=0){
    return !cells||r>12?colliders:cells.get(Math.floor(x/32)*512+Math.floor(z/32))||empty;
  }
  function getGroundHeight(x, z, curY = 0) {
    let h = getTerrainHeight(x, z);
    if (isOnRoad(x, z)) h += ROAD_RISE;
    else {
      const sw = getSidewalkRaise(x, z);
      if (sw > 0 && curY >= h + sw - 2.0) h += sw;
    }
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
    for (const c of nearby(x,z,r)) {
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

    for (const c of nearby(obj.x,obj.z,r)) {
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
      if((ox<c.x0&&ox+dx*bestT<c.x0)||(ox>c.x1&&ox+dx*bestT>c.x1)||
         (oz<c.z0&&oz+dz*bestT<c.z0)||(oz>c.z1&&oz+dz*bestT>c.z1))continue;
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

  let nextLampUpdate=-1;
  function updateWorld(time, dt, timeMode, focus) {
    oceanUniforms.uTime.value = time;

    vaultPivot.rotation.y += (vaultOpenTarget - vaultPivot.rotation.y) * Math.min(1, dt * 2.5);
    ferrisWheel.rotation.z = time * 0.16;
    for (let i = 0; i < cityStats.animatedRotors.length; i++) {
      const hub = cityStats.animatedRotors[i];
      hub.rotation.z = time * 0.85 + (hub.userData.phase || 0);
    }
    for (let i = 0; i < cityStats.animatedRadars.length; i++) {
      cityStats.animatedRadars[i].rotation.y = time * 1.4;
    }

    const winEmit = timeMode === 2 ? 1.15 : timeMode === 1 ? 0.55 : 0.14;
    for (const fm of facadeMats) fm.emissiveIntensity = winEmit;
    const lampEmit = timeMode === 2 ? 2.4 : timeMode === 1 ? 1.35 : 0.35;
    for (const lm of lampMaterials) lm.emissiveIntensity = lampEmit;
    mats.beaconRed.emissiveIntensity = Math.sin(time * 4.5) > 0 ? 2.2 : 0.25;

    for(const light of trafficLights) light.update(time);
    const inside=focus && interiors.find(r=>focus.x>r.x0 && focus.x<r.x1 && focus.z>r.z0 && focus.z<r.z1+2);
    if(inside) {
      interiorLight.position.set((inside.x0+inside.x1)/2,inside.ground+3.8,(inside.z0+inside.z1)/2);
    }
    interiorLight.intensity=inside ? 52 : 0;
    if(focus && timeMode!==0) {
      if(time>=nextLampUpdate||time<nextLampUpdate-.2){
      nextLampUpdate=time+.12;
      const near=lamps.map(q=>({q,d:(q.x-focus.x)**2+(q.z-focus.z)**2})).sort((a,b)=>a.d-b.d);
      poolLights.forEach((light,i)=>{
        const {q,d}=near[i];
        light.position.set(q.lightX,q.y,q.lightZ);
        light.intensity=(timeMode===2?52:18)*Math.min(1,Math.max(0,(2500-d)/1200));
      });
      }
    } else for(const light of poolLights) light.intensity=0;
    for (const ir of interactRings) {
      const s = 1 + Math.sin(time * 4.2) * 0.1; ir.scale.set(s, s, 1);
    }
    for (const sr of stuntRings) {
      if (sr.cooldown > 0) { sr.cooldown -= dt; sr.mesh.visible = false; }
      else { sr.mesh.visible = true; sr.mesh.rotation.z = time * 1.4; }
    }
  }

  function syncOceanAtmosphere(preset, fogDensity, isNight = false) {
    oceanUniforms.uSunDir.value.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]).normalize();
    oceanUniforms.uSunColor.value.setHex(preset.sunDisc);
    oceanUniforms.uSkyZenith.value.setHex(preset.zenith);
    oceanUniforms.uSkyHorizon.value.setHex(preset.horizon);
    oceanUniforms.uFogColor.value.setHex(preset.fog);
    oceanUniforms.uFogDensity.value = fogDensity;
    oceanUniforms.uNight.value = isNight ? 1.0 : 0.0;
  }

  function setDetailDensity(high) {
    for (const dm of detailMeshes) dm.visible = !!high;
  }

  return {
    colliders, ramps, interiors, interactables, buildingMinimap, props, stuntRings, trafficLights, cityStats,
    helipads: cityStats.helipads || [],
    nearby, getGroundHeight, isPointBlocked, resolveCollision, raycastWorld, updateWorld, setDetailDensity,
    syncOceanAtmosphere,
    resetVault: () => { vaultOpenTarget = 0; },
  };
}
