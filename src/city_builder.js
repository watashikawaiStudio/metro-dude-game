import * as THREE from 'three';
import {
  LANDMARKS, ROAD_PATHS, DOWNTOWN_Y,
  getTerrainHeight, isOnRoad, getBeachFactor,
} from './terrain.js';
import {
  BUILDING_SAMPLES, OBJECT_SAMPLES, ALL_SAMPLES,
  commitSamplePlacements,
} from './samples.js';

// =========================================================================
// BIG ECHO ISLAND — MEGA-SCALE FULL-ISLAND MASTER CITY BUILDER
// Applies all 31 purpose-based Building Samples + 23 Object Samples across
// every district of the 4km x 4km Southern California coastal island.
// Uses a deterministic seeded RNG (never perturbs global Math.random!).
// =========================================================================

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Warm Southern California architectural tint palettes (multiplied onto primary wall layer)
const STUCCO_TINTS = [0xfff6ea, 0xf7e4cd, 0xefd7be, 0xf3e8d8, 0xe2ebdf, 0xf8dcd0, 0xebdec8, 0xfaf0e2];
const COMMERCIAL_TINTS = [0xffffff, 0xf9ebdc, 0xf0e6d8, 0xe8eff2, 0xf7dfd4];
const INDUSTRIAL_TINTS = [0xffffff, 0xe4e9ef, 0xd8dfe8, 0xebe5da, 0xd4dde6];

// Initial parked vehicle / boat spawns from entities.js that must stay clear of buildings
const KEEP_CLEAR_SPOTS = [
  [-477, 69, 9], [-368, 38, 9], [-92, 66, 9], [-106, 65, 9], [-114, 67, 9],
  [46, 126, 9], [60, 126, 9], [-34, 171, 9], [-118, 8, 9],
  [234, 178, 14], [250, 178, 14],
  // Fisherman's Wharf & Santa Cruz Marina core (built by town.js / world.js)
  [385, 118, 88], [242, 62, 46], [168, -148, 52],
  // Mount Theft summit & Hollywood sign hill
  [-178, -168, 26], [14, -136, 42],
  // South Harbor open navigation test channel points
  [-520, 1160, 42], [-520, 1260, 42], [-520, 1360, 48],
];

export function buildBigEchoCity({
  scene, mats, addBox, addGeo, addCollider, addSignCanvas,
  colliders, interiors, ramps, buildingMinimap,
}) {
  const rng = makeRng(20261223);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  // Spatial occupancy hash (64m cells) to guarantee ZERO overlapping buildings or props!
  const occBins = new Map();
  function markOcc(x0, z0, x1, z1) {
    const box = { x0, z0, x1, z1 };
    const i0 = Math.floor(x0 / 64), i1 = Math.floor(x1 / 64);
    const j0 = Math.floor(z0 / 64), j1 = Math.floor(z1 / 64);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 1000 + j;
        if (!occBins.has(k)) occBins.set(k, []);
        occBins.get(k).push(box);
      }
    }
  }
  function isOccupied(x0, z0, x1, z1) {
    const i0 = Math.floor(x0 / 64), i1 = Math.floor(x1 / 64);
    const j0 = Math.floor(z0 / 64), j1 = Math.floor(z1 / 64);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = occBins.get(i * 1000 + j);
        if (!list) continue;
        for (let m = 0; m < list.length; m++) {
          const b = list[m];
          if (x0 < b.x1 && x1 > b.x0 && z0 < b.z1 && z1 > b.z0) return true;
        }
      }
    }
    return false;
  }

  // Pre-seed occupancy with all existing colliders, all 57 enterable interiors (+front porches), landmarks & keep-clear spots
  for (const c of colliders) markOcc(c.x0 - 1.2, c.z0 - 1.2, c.x1 + 1.2, c.z1 + 1.2);
  for (const r of interiors) markOcc(r.x0 - 2.5, r.z0 - 3.5, r.x1 + 2.5, r.z1 + 8.5);
  for (const lm of Object.values(LANDMARKS)) markOcc(lm.x - 9.5, lm.z - 9.5, lm.x + 9.5, lm.z + 9.5);
  for (const [kx, kz, kr] of KEEP_CLEAR_SPOTS) markOcc(kx - kr, kz - kr, kx + kr, kz + kr);
  // Protect Downtown/Westhaven core blocks (already densely populated with 57 enterable buildings)
  markOcc(-148, 12, 190, 170);
  markOcc(-536, -65, -310, 245);
  // Protect Pacific Exchange town.js blocks
  markOcc(-930, -325, -655, -235);

  const placements = [];
  const sampleCounts = {};

  function footprintClearOfRoads(x, z, hw, hd, pad) {
    // Sample center, 4 corners, and 4 edge midpoints against isOnRoad
    const pts = [
      [x, z],
      [x - hw, z - hd], [x + hw, z - hd], [x - hw, z + hd], [x + hw, z + hd],
      [x, z - hd], [x, z + hd], [x - hw, z], [x + hw, z],
    ];
    for (let i = 0; i < pts.length; i++) {
      if (isOnRoad(pts[i][0], pts[i][1], pad)) return false;
    }
    return true;
  }

  function tryPlace(sampleId, x, z, rotY = 0, opts = {}) {
    const sample = ALL_SAMPLES[sampleId];
    if (!sample) return false;
    const scale = opts.scale || 1;
    const sx = opts.sx || scale, sy = opts.sy || scale, sz = opts.sz || scale;
    const ca = Math.abs(Math.cos(rotY)), sa = Math.abs(Math.sin(rotY));
    const rw = (sample.w * sx) * ca + (sample.d * sz) * sa;
    const rd = (sample.w * sx) * sa + (sample.d * sz) * ca;
    const hw = rw * 0.5, hd = rd * 0.5;
    const margin = opts.margin ?? 1.4;

    if (!opts.ignoreOcc && isOccupied(x - hw - margin, z - hd - margin, x + hw + margin, z + hd + margin)) {
      return false;
    }
    if (!opts.allowRoad && !footprintClearOfRoads(x, z, hw, hd, opts.roadPad ?? 2.8)) {
      return false;
    }

    let y;
    if (opts.fixedY !== undefined) {
      y = opts.fixedY;
    } else if (opts.onWater) {
      if (getTerrainHeight(x, z) > -0.45) return false;
      y = 0.0;
    } else {
      const hC = getTerrainHeight(x, z);
      const h1 = getTerrainHeight(x - hw * 0.85, z - hd * 0.85);
      const h2 = getTerrainHeight(x + hw * 0.85, z - hd * 0.85);
      const h3 = getTerrainHeight(x - hw * 0.85, z + hd * 0.85);
      const h4 = getTerrainHeight(x + hw * 0.85, z + hd * 0.85);
      const minH = Math.min(hC, h1, h2, h3, h4);
      const maxH = Math.max(hC, h1, h2, h3, h4);
      const minY = opts.minY ?? 1.35;
      const maxSlope = opts.maxSlope ?? (sampleId === 'hillside_villa' ? 9.5 : 3.2);
      if (minH < minY || (maxH - minH) > maxSlope) return false;
      y = opts.useCenterY ? hC : (sampleId === 'hillside_villa' ? hC : minH + Math.min(0.45, (maxH - minH) * 0.25));
    }

    const tint = opts.tint ?? (
      sample.tintMat === 'stuccoWarm' || sample.tintMat === 'spanishVilla' ? pick(STUCCO_TINTS) :
      sample.tintMat === 'coralDeco' || sample.tintMat === 'officeMid' || sample.tintMat === 'motelFacade' ? pick(COMMERCIAL_TINTS) :
      sample.tintMat === 'corrugatedSteel' || sample.tintMat === 'corrugatedTan' ? pick(INDUSTRIAL_TINTS) :
      0xffffff
    );

    placements.push({ sampleId, x, y, z, rotY, scale, sx, sy, sz, tint });
    sampleCounts[sampleId] = (sampleCounts[sampleId] || 0) + 1;

    if (!opts.noOcc) markOcc(x - hw, z - hd, x + hw, z + hd);
    if (opts.collider !== false) {
      const colScale = opts.colScale ?? 0.94;
      addCollider(x, z, rw * colScale, rd * colScale, y + sample.h * sy, y - 3.0);
    }
    if ((BUILDING_SAMPLES[sampleId] || sampleId === 'parking_lot') && !opts.noMinimap) {
      buildingMinimap.push({
        x, z, w: rw, h: rd,
        col: opts.mapColor || sample.mapColor || '#d3bd9b',
        tag: opts.tag || '',
      });
    }
    if (opts.sign) {
      const [l1, l2, bg, fg, sw, sh, yOff, dist] = opts.sign;
      addSignCanvas(l1, l2, bg, fg, x + Math.sin(rotY) * dist, y + yOff, z + Math.cos(rotY) * dist, sw, sh, rotY);
    }
    return true;
  }

  // Helper to place a flat textured athletic sports field or orchard plot
  function placeFlatPlot(matKey, x, z, w, d, rotY = 0, uvScale = 0) {
    const y = getTerrainHeight(x, z);
    if (y < 1.4 || isOnRoad(x, z, Math.max(w, d) * 0.45)) return false;
    const hw = w * 0.5, hd = d * 0.5;
    if (isOccupied(x - hw, z - hd, x + hw, z + hd)) return false;
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI * 0.5);
    if (uvScale > 0) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * d * uvScale);
    }
    addGeo(matKey, g, x, y + 0.08, z, 0, rotY, 0);
    markOcc(x - hw - 1, z - hd - 1, x + hw + 1, z + hd + 1);
    return true;
  }

  // =========================================================================
  // 1. SIGNATURE CIVIC LANDMARKS, SCHOOLS, HOSPITALS, FIRE/POLICE & UTILITIES
  // =========================================================================
  // Big Echo City Hall + Grand Civic Plaza (Westside/Downtown Axis, facing east toward west-680 & cityHall landmark)
  tryPlace('civic_city_hall', -755, 165, Math.PI * 0.5, {
    margin: 4, tag: 'CH',
    sign: ['BIG ECHO CITY HALL', 'MUNICIPAL CIVIC CENTER', '#152f40', '#fde68a', 14, 2.1, 12.6, 20.6],
  });
  // Keep sunlit Civic Plaza esplanade completely open in front of City Hall toward west-680!
  markOcc(-736, 134, -686, 196);
  addBox('concrete', -714, DOWNTOWN_Y + 0.03, 165, 36, 0.08, 44, 0.14);
  tryPlace('parking_lot', -755, 226, 0, { collider: false, margin: 1.5 });
  tryPlace('park_gazebo', -755, 114, 0, { margin: 2 });
  for (const wz of [128, 202]) tryPlace('stone_wall', -796, wz, Math.PI * 0.5, { margin: 0.5 });

  // Eastside High School Campus + Striped Turf Athletic Field & Running Track
  tryPlace('civic_school', 1025, 206, 0, {
    margin: 3, tag: 'SC',
    sign: ['EASTSIDE HIGH SCHOOL', 'BIG ECHO UNIFIED', '#1c3b57', '#fde047', 12, 1.8, 9.2, -1.3],
  });
  placeFlatPlot('sportsField', 1025, 268, 76, 52, 0, 0);
  tryPlace('parking_lot', 954, 206, Math.PI * 0.5, { collider: false, margin: 1.5 });

  // Westside Coastal School + Athletic Field
  tryPlace('civic_school', -760, 316, 0, { margin: 3, tag: 'SC' });
  placeFlatPlot('sportsField', -760, 372, 68, 44, 0, 0);

  // Fire Stations (Westside #1, Eastside #2, Riverside #3)
  tryPlace('civic_fire_station', -942, 166, Math.PI, {
    margin: 2.5, tag: 'FD',
    sign: ['FIRE STATION 01', 'WESTSIDE RESCUE', '#7f1d1d', '#fef08a', 12, 1.8, 5.8, 11.4],
  });
  tryPlace('civic_fire_station', 775, 58, 0, {
    margin: 2.5, tag: 'FD',
    sign: ['FIRE STATION 02', 'EASTSIDE ENGINE CO.', '#7f1d1d', '#fef08a', 12, 1.8, 5.8, 11.4],
  });
  tryPlace('civic_fire_station', -225, 845, 0, { margin: 2.5, tag: 'FD' });

  // District Hospitals (Riverside Medical Center & Eastside Clinic)
  tryPlace('civic_hospital', -225, 678, 0, {
    margin: 3, tag: 'H',
    sign: ['RIVERSIDE MEDICAL', 'EMERGENCY • TRAUMA', '#1e3a8a', '#ffffff', 14, 2.0, 6.2, 14.2],
  });
  tryPlace('parking_lot', -225, 732, 0, { collider: false, margin: 1.5 });
  tryPlace('civic_hospital', 775, 386, Math.PI, { margin: 3, tag: 'H' });

  // Police Substations (Riverside Harbor Precinct & Eastside Precinct)
  tryPlace('civic_police', -425, 686, 0, {
    margin: 2.5, tag: 'PD',
    sign: ['HARBOR PRECINCT', 'TCPD SOUTH DIVISION', '#0f294a', '#7dd3fc', 12, 1.8, 6.0, 12.4],
  });
  tryPlace('civic_police', 1255, 80, -Math.PI * 0.5, { margin: 2.5, tag: 'PD' });

  // Elevated Municipal Water Towers
  for (const [wx, wz] of [[1265, 515], [900, 1148], [1265, -755], [-615, -515]]) {
    tryPlace('water_tower', wx, wz, 0, { margin: 2, maxSlope: 5 });
  }

  // =========================================================================
  // 1B. ISLAND-WIDE AVIATION HELIPADS (7 Walkable Landing Pads w/ H Markings)
  // =========================================================================
  const helipads = [];
  const helipadSites = [
    { id: 'downtown',  name: '다운타운 헬리포트',   x: 112,   z: 180,  fixedY: DOWNTOWN_Y, hasHeli: true,  yaw: -Math.PI * 0.5 },
    { id: 'airport',   name: '빅 에코 공항 헬기장', x: 1426,  z: -308, fixedY: DOWNTOWN_Y, hasHeli: true,  yaw: Math.PI * 0.5 },
    { id: 'harbor',    name: '사우스 하버 헬기장',  x: -38,   z: 1072, fixedY: DOWNTOWN_Y, hasHeli: true,  yaw: Math.PI },
    { id: 'cityhall',  name: '시청 광장 헬기장',    x: -714,  z: 210,  fixedY: DOWNTOWN_Y, hasHeli: false, yaw: 0 },
    { id: 'hillcrest', name: '힐크레스트 전망 헬기장', x: -505, z: -960, fixedY: undefined, hasHeli: true,  yaw: 0.4 },
    { id: 'sunset',    name: '선셋 비치 헬기장',    x: -1505, z: -430, fixedY: undefined,  hasHeli: false, yaw: -Math.PI * 0.5 },
    { id: 'fortmesa',  name: '포트 메사 군사 헬기장', x: 152, z: -126, fixedY: undefined,  hasHeli: true,  yaw: Math.PI },
  ];
  for (const hp of helipadSites) {
    const baseY = hp.fixedY !== undefined ? hp.fixedY : getTerrainHeight(hp.x, hp.z);
    const placed = tryPlace('helipad', hp.x, hp.z, 0, {
      fixedY: baseY, collider: false, ignoreOcc: true, allowRoad: true, margin: 0, tag: 'H', mapColor: '#64748b',
    });
    if (placed) {
      const deckY = baseY + 0.38;
      ramps.push({ x0: hp.x - 8.2, x1: hp.x + 8.2, z0: hp.z - 8.2, z1: hp.z + 8.2, y0: deckY, y1: deckY, dir: 'flat' });
      markOcc(hp.x - 10.5, hp.z - 10.5, hp.x + 10.5, hp.z + 10.5);
      helipads.push({ ...hp, y: deckY });
    }
  }

  // =========================================================================
  // 2. BIG ECHO AIRPORT (Runway, Taxiway, Terminal, ATC Tower, Hangars, Jets)
  // =========================================================================
  {
    const ay = DOWNTOWN_Y;
    // Main asphalt runway (1536, 0, 46m x 740m) + markings + parallel taxiway (1480, 0) + apron (1436, 0)
    addBox('asphalt', 1536, ay + 0.03, 0, 46, 0.06, 740, 0.06);
    addBox('asphalt', 1482, ay + 0.025, 0, 18, 0.05, 680, 0.06);
    addBox('asphalt', 1435, ay + 0.02, 0, 96, 0.04, 560, 0.06);
    for (const tz of [-310, -140, 0, 140, 310]) addBox('asphalt', 1506, ay + 0.028, tz, 34, 0.05, 20, 0.06);
    for (let z = -336; z <= 336; z += 24) addBox('white', 1536, ay + 0.072, z, 0.75, 0.02, 13, 0);
    for (const z of [-352, 352]) for (let i = -6; i <= 6; i++) addBox('white', 1536 + i * 2.4, ay + 0.072, z, 1.1, 0.02, 16, 0);
    for (const tz of [-260, 260]) for (const ox of [-10, 10]) addBox('white', 1536 + ox, ay + 0.072, tz, 4.2, 0.02, 18, 0);
    // Yellow taxiway centerline
    addBox('bunGold', 1482, ay + 0.068, 0, 0.35, 0.02, 660, 0);
    markOcc(1490, -378, 1572, 378); // Protect runway & taxiway from any props

    // Modern Curved-Roof Airport Terminal + ATC Control Tower
    tryPlace('airport_terminal', 1420, 88, Math.PI * 0.5, {
      fixedY: ay, margin: 2, tag: 'AIR',
      sign: ['BIG ECHO INTL', 'PASSENGER TERMINAL', '#0f2942', '#7dd3fc', 16, 2.2, 9.2, 14.5],
    });
    tryPlace('airport_tower', 1418, -12, Math.PI * 0.5, { fixedY: ay, margin: 2 });
    tryPlace('parking_lot', 1396, 172, Math.PI * 0.5, { fixedY: ay, collider: false, margin: 1 });

    // 4 Curved-Arch Aircraft Hangars facing +X onto apron
    for (const hz of [-225, -145, -72, 232]) {
      tryPlace('aircraft_hangar', 1424, hz, Math.PI * 0.5, { fixedY: ay, margin: 2 });
    }
    // 5 Parked Regional Aircraft along the apron
    for (const [px, pz, prot] of [
      [1464, -185, Math.PI * 0.5], [1464, -108, Math.PI * 0.5],
      [1462, 42, Math.PI * 0.35], [1462, 108, Math.PI * 0.65], [1464, 185, Math.PI * 0.5],
    ]) {
      tryPlace('parked_aircraft', px, pz, prot, { fixedY: ay, margin: 2 });
    }
    // Aviation Fuel Tanks at south end of airport
    tryPlace('fuel_tank', 1422, 296, 0, { fixedY: ay, margin: 2 });
    tryPlace('fuel_tank', 1422, 326, 0, { fixedY: ay, margin: 2 });
  }

  // =========================================================================
  // 3. SOUTH HARBOR MARITIME PORT, GANTRY CRANES, SHIPS, YACHTS & BUOYS
  // =========================================================================
  {
    const hy = DOWNTOWN_Y;
    // Heavy cargo apron paving along South Harbor waterfront
    addBox('asphalt', -330, hy - 0.1, 1042, 740, 0.24, 104, 0.08);
    // 6 walkable concrete piers extending south into South Harbor bay
    const pierXs = [-660, -550, -440, -330, -220, -110];
    for (const px of pierXs) {
      addBox('concrete', px, 1.85, 1172, 16, 1.5, 134, 0.14);
      ramps.push({ x0: px - 8, x1: px + 8, z0: 1105, z1: 1239, y0: 2.6, y1: 2.6, dir: 'flat' });
    }

    // Grand Harbor Ferry & Cruise Terminal at central South Harbor
    tryPlace('harbor_terminal', -330, 1042, 0, {
      fixedY: hy, margin: 2, tag: 'PRT',
      sign: ['BIG ECHO HARBOR', 'FERRY & CRUISE TERMINAL', '#0f304a', '#fde68a', 16, 2.2, 10.6, 14.5],
    });
    // Port Logistics Terminals & Freight Warehouses flanking the terminal
    tryPlace('logistics_terminal', -625, 1034, 0, { fixedY: hy, margin: 2 });
    tryPlace('warehouse', -512, 1036, 0, { fixedY: hy, margin: 2 });
    tryPlace('logistics_terminal', -155, 1034, 0, { fixedY: hy, margin: 2 });
    tryPlace('warehouse', -38, 1036, 0, { fixedY: hy, margin: 2 });

    // 6 Towering Red/White Ship-to-Shore Port Gantry Cranes on piers & wharf edge!
    for (const [cx, cz, rot] of [
      [-660, 1140, Math.PI * 0.5], [-660, 1196, Math.PI * 0.5],
      [-440, 1148, -Math.PI * 0.5], [-220, 1140, Math.PI * 0.5],
      [-220, 1196, Math.PI * 0.5], [-110, 1152, -Math.PI * 0.5],
    ]) {
      tryPlace('port_crane', cx, cz, rot, { fixedY: hy, ignoreOcc: true, allowRoad: true, margin: 1 });
    }

    // Vibrant Multi-Tier Container Yard Stacks on the South Harbor apron
    for (const [kx, kz, kr] of [
      [-695, 1040, 0], [-565, 1036, 0], [-456, 1036, 0], [-428, 1036, 0],
      [-255, 1036, 0], [-226, 1036, 0], [-95, 1036, 0], [18, 1036, 0],
      [44, 1036, 0], [-652, 1068, Math.PI * 0.5], [-555, 1068, Math.PI * 0.5],
      [-165, 1068, Math.PI * 0.5], [-65, 1068, Math.PI * 0.5],
    ]) {
      tryPlace('container_stack', kx, kz, kr, { fixedY: hy, margin: 1 });
    }

    // 3 Large Moored Harbor Freighter / Cruise Ships in deep South Harbor water (clear of x=-520 channel!)
    for (const [sx, sz, srot] of [
      [-622, 1178, 0], [-182, 1178, 0], [-368, 1182, Math.PI],
    ]) {
      tryPlace('harbor_ship', sx, sz, srot, { onWater: true, margin: 2 });
    }

    // 14 Marina Wooden Finger Piers & Moored Coastal Yachts along harbor east slips & Santa Cruz basin
    for (const [mx, mz, mrot] of [
      [-310, 1140, Math.PI * 0.5], [-310, 1168, Math.PI * 0.5], [-310, 1196, Math.PI * 0.5],
      [-92, 1140, Math.PI * 0.5], [-92, 1168, Math.PI * 0.5], [-92, 1196, Math.PI * 0.5],
      [-458, 1145, -Math.PI * 0.5], [-458, 1185, -Math.PI * 0.5],
      // South Harbor east marina cove (east of pier -110)
      [15, 1145, 0], [45, 1145, 0], [75, 1145, 0], [105, 1145, 0],
      // Santa Cruz Marina eastern bay slips (clear of marina channel x=235)
      [278, 228, -Math.PI * 0.5], [278, 260, -Math.PI * 0.5],
    ]) {
      tryPlace('marina_slip', mx, mz, mrot, { onWater: true, margin: 1, collider: false });
    }

    // Floating Harbor Channel Navigation Buoys guiding ships down estuary & bay entrance
    for (const [bx, bz] of [
      [212, 320], [268, 320], [230, 520], [288, 520], [242, 740], [302, 740],
      [198, 960], [264, 960], [-480, 1320], [-210, 1320], [-480, 1440], [-210, 1440],
    ]) {
      tryPlace('nav_buoy', bx, bz, 0, { onWater: true, collider: false, noOcc: true });
    }

    // Breakwater Entrance Lighthouses crowning both curved rock jetties!
    tryPlace('lighthouse', -138, 1368, 0, { scale: 0.65, minY: 1.0, maxSlope: 8, margin: 1 });
    tryPlace('lighthouse', -595, 1366, 0, { scale: 0.65, minY: 1.0, maxSlope: 8, margin: 1 });
  }

  // =========================================================================
  // 4. INDUSTRIAL DISTRICT (Power Plant, Tank Farm, Factories, Logistics)
  // =========================================================================
  {
    const iy = DOWNTOWN_Y;
    // Big Echo Power Plant & High-Voltage Substation
    tryPlace('power_plant', 1175, 1228, Math.PI, {
      fixedY: iy, margin: 3, tag: 'PWR',
      sign: ['BIG ECHO POWER', 'GENERATING STATION', '#1f2937', '#facc15', 14, 2.0, 10.6, 12.6],
    });
    // Cylindrical Fuel Storage Tank Farm (6 white/red industrial tanks)
    for (const fx of [648, 678, 708]) for (const fz of [1205, 1245]) {
      tryPlace('fuel_tank', fx, fz, 0, { fixedY: iy, margin: 2 });
    }
    // Sawtooth Light Industrial Factories
    for (const [fx, fz, rot] of [
      [795, 1185, Math.PI], [910, 1265, 0], [1035, 1265, 0], [800, 1295, 0],
    ]) {
      tryPlace('factory_light', fx, fz, rot, { fixedY: iy, margin: 2.5 });
    }
    // Logistics Distribution Terminals & Warehouses
    for (const [lx, lz, rot] of [
      [980, 1178, Math.PI], [1085, 1178, Math.PI], [690, 1152, Math.PI],
    ]) {
      tryPlace('logistics_terminal', lx, lz, rot, { fixedY: iy, margin: 2 });
    }
    for (const [wx, wz, rot] of [
      [665, 1310, 0], [740, 1310, 0], [1155, 1305, 0], [1225, 1305, 0],
      [795, 1138, Math.PI], [1235, 1155, Math.PI],
    ]) {
      tryPlace('warehouse', wx, wz, rot, { fixedY: iy, margin: 2 });
    }
    // Industrial Container Yard & Truck Parking Lots
    for (const [cx, cz] of [[862, 1192], [890, 1192], [918, 1192], [1102, 1240], [1102, 1266], [622, 1292]]) {
      tryPlace('container_stack', cx, cz, 0, { fixedY: iy, margin: 1 });
    }
    for (const [px, pz] of [[730, 1190], [975, 1225], [1095, 1312]]) {
      tryPlace('parking_lot', px, pz, 0, { fixedY: iy, collider: false, margin: 1.5 });
    }
  }

  // =========================================================================
  // 5. FARM VALLEY (Greenhouses, Barns, Silo Processing, Packing, Orchards)
  // =========================================================================
  {
    // Grain Silo Processing Complexes (2 towering complexes)
    tryPlace('agri_processing', 775, -1042, 0, { margin: 2.5, maxSlope: 4.5 });
    tryPlace('agri_processing', 1025, -1042, 0, { margin: 2.5, maxSlope: 4.5 });

    // Classic Red Barns + Ranch Farmhouses (6 estates)
    for (const [bx, bz, rot] of [
      [775, -1165, 0], [1025, -1165, 0], [1275, -1165, 0],
      [775, -715, Math.PI], [1025, -715, Math.PI], [1275, -965, Math.PI * 0.5],
    ]) {
      tryPlace('farmhouse_barn', bx, bz, rot, { margin: 2.5, maxSlope: 4.5 });
    }

    // Arched Translucent Greenhouses (10 multi-tunnel complexes!)
    for (const [gx, gz, rot] of [
      [718, -830, 0], [775, -830, 0], [832, -830, 0],
      [968, -830, 0], [1025, -830, 0], [1082, -830, 0],
      [1220, -830, 0], [1278, -830, 0],
      [775, -565, 0], [1025, -565, 0],
    ]) {
      tryPlace('greenhouse', gx, gz, rot, { margin: 2, maxSlope: 4.5 });
    }

    // Agricultural Produce Packing Depots (4 stations)
    for (const [px, pz, rot] of [
      [775, -945, 0], [1025, -945, 0], [1275, -1042, 0], [1275, -565, Math.PI],
    ]) {
      tryPlace('agri_packing', px, pz, rot, { margin: 2, maxSlope: 4.5 });
    }

    // Farm Tractors & Golden Hay Bales across fields (12 sets)
    for (const [tx, tz, rot] of [
      [720, -1040, 0.3], [835, -1040, -0.5], [965, -1040, 0.2], [1085, -1040, 1.1],
      [720, -725, 0.8], [835, -725, -0.4], [965, -725, 0.5], [1085, -725, 1.4],
      [1215, -725, 0.1], [1335, -725, -0.7], [835, -565, 0.4], [1215, -1040, -0.2],
    ]) {
      tryPlace('farm_tractor', tx, tz, rot, { margin: 1.5, maxSlope: 4 });
    }

    // Textured Irrigated Orchard & Crop Field Plots (richly filling remaining Farm Valley blocks!)
    for (const fx of [720, 825, 970, 1075, 1220, 1325]) {
      for (const fz of [-1235, -975, -765, -525]) {
        placeFlatPlot('orchardRow', fx, fz, 76, 86, 0, 0.04);
      }
    }

    // Wooden Ranch Fences lining Farm Valley pastures & fields
    for (let x = 675; x <= 1375; x += 26) {
      for (const fz of [-1284, -1116, -916, -666, -416]) {
        if (Math.abs(x - 900) < 16 || Math.abs(x - 1150) < 16) continue;
        tryPlace('ranch_fence', x, fz, 0, { margin: 0.4, roadPad: 2.2, collider: false, maxSlope: 5 });
      }
    }
  }

  // =========================================================================
  // 6. SUNSET BEACH PIER, LIFEGUARD TOWERS, BEACH RESORTS & NORTH COVE
  // =========================================================================
  {
    // Walkable Sunset Beach Wooden Fishing Pier (x=-1854..-1554, z=28..36, y=2.6m — meets boardwalk cleanly west of west_beach!)
    addBox('wood', -1704, 2.1, 32, 300, 1.0, 8.6, 0.2);
    ramps.push({ x0: -1854, x1: -1554, z0: 27.7, z1: 36.3, y0: 2.6, y1: 2.6, dir: 'flat' });
    for (let x = -1850; x <= -1562; x += 12) {
      for (const s of [-3.5, 3.5]) {
        addGeo('trunk', new THREE.CylinderGeometry(0.28, 0.34, 9.5, 7), x, -2.1, 32 + s);
        addBox('wood', x, 3.15, 32 + s * 1.15, 0.18, 1.1, 0.18, 0.2);
      }
    }
    for (const s of [-4.05, 4.05]) addBox('wood', -1706, 3.65, 32 + s, 294, 0.14, 0.14, 0.2);
    // Pier-end coastal lookout gazebo!
    tryPlace('park_gazebo', -1844, 32, 0, { fixedY: 2.6, ignoreOcc: true, allowRoad: true, collider: false });

    // Scan exact golden sand elevation along Sunset Beach & North Cove so every tower & umbrella sits on dry sand
    const findSandX = (z, targetY = 1.45) => {
      for (let x = -1680; x <= -1470; x += 4) {
        const h = getTerrainHeight(x, z);
        if (h >= targetY && h <= targetY + 1.2 && !isOnRoad(x, z, 6)) return x;
      }
      return null;
    };

    // 5 Iconic Blue & White California Beach Lifeguard Towers along Sunset Beach sand
    for (const lz of [-300, -145, -18, 125, 265]) {
      const lx = findSandX(lz, 1.55);
      if (lx !== null) tryPlace('lifeguard_tower', lx, lz, -Math.PI * 0.5, { minY: 0.9, maxSlope: 4.5, margin: 1.5 });
    }
    // 16+ Colorful Beach Umbrella & Surfboard Clusters on Sunset Beach & North Cove sand
    for (let z = -345; z <= 315; z += 44) {
      if (Math.abs(z - 32) < 26) continue;
      const bx = findSandX(z, 1.15);
      if (bx !== null) {
        tryPlace('beach_cluster', bx - 4 + ((z * 7) % 6), z, -Math.PI * 0.5 + (rng() - 0.5) * 0.5, {
          minY: 0.7, maxSlope: 4.0, collider: false, margin: 1,
        });
      }
    }
    for (const bz of [-810, -755, -700, -645]) {
      const bx = findSandX(bz, 1.15);
      if (bx !== null) tryPlace('beach_cluster', bx, bz, -Math.PI * 0.5, { minY: 0.7, maxSlope: 4.5, collider: false, margin: 1 });
    }

    // Beachfront Resorts, Motels & Coastal Cafes facing Sunset Beach (east side of shore/west_beach)
    for (const [rx, rz, id] of [
      [-1492, -310, 'motel'], [-1498, -195, 'hotel_high'], [-1512, -88, 'retail_mixed'],
      [-1502, 130, 'motel'], [-1472, 235, 'apt_low'], [-1448, 345, 'retail_mixed'],
    ]) {
      tryPlace(id, rx, rz, -Math.PI * 0.5, { margin: 2 });
    }

    // North Cove Resort District (Grand Resort Hotel, Motels, Villas & Coastal Lighthouse!)
    tryPlace('hotel_high', -1492, -640, -Math.PI * 0.5, {
      margin: 2.5, tag: 'RES',
      sign: ['NORTH COVE RESORT', 'OCEANFRONT SUITES & SPA', '#0c4a6e', '#fde68a', 15, 2.0, 6.8, 13.4],
    });
    tryPlace('motel', -1385, -742, 0, { margin: 2 });
    tryPlace('retail_mixed', -1230, -742, 0, { margin: 2 });
    tryPlace('parking_lot', -1385, -640, 0, { collider: false, margin: 1.5 });
    for (const z of [-650, -610, -540]) {
      for (let x = -1425; x <= -1165; x += 28) {
        tryPlace(pick(['house_2story', 'house_1story', 'apt_low', 'hillside_villa']), x, z, z > -600 ? Math.PI : 0, { margin: 1.8 });
      }
    }
    // North Cove Headland Lighthouse
    tryPlace('lighthouse', -1645, -965, 0, { scale: 0.85, minY: 2.0, maxSlope: 9, margin: 2 });
  }

  // =========================================================================
  // 7. LAKE PARK (Gazebos, Camping Sites, Docks & Scenic Parkland)
  // =========================================================================
  {
    for (const [gx, gz] of [[-1056, 488], [-1058, 595], [-1202, 540]]) {
      tryPlace('park_gazebo', gx, gz, 0, { margin: 2, maxSlope: 4 });
    }
    for (const [cx, cz, rot] of [
      [-1135, 658, 0.2], [-1168, 646, -0.4], [-1092, 652, 0.6],
      [-1204, 480, 1.1], [-1202, 596, -0.8],
    ]) {
      tryPlace('camp_site', cx, cz, rot, { margin: 2, maxSlope: 4.5, collider: false });
    }
    tryPlace('marina_slip', -1072, 542, -Math.PI * 0.5, { onWater: true, collider: false, scale: 0.72 });
  }

  // =========================================================================
  // 8. DOWNTOWN SKYLINE PERIMETER & PACIFIC EXCHANGE BUSINESS CORE
  // =========================================================================
  {
    // High-rise skyline towers & mid-rise offices framing Downtown, Westhaven & Pacific Exchange
    const skylineSpecs = [
      // South & West Pacific Exchange business towers
      [-895, -148, 'tower_office', 0], [-835, -148, 'hotel_high', 0], [-745, -148, 'condo_tower', 0],
      [-685, -148, 'office_6f', 0], [-985, -280, 'commercial_plaza', Math.PI * 0.5],
      [-985, -355, 'office_mid', Math.PI * 0.5], [-592, -280, 'office_6f', -Math.PI * 0.5],
      [-592, -355, 'commercial_plaza', -Math.PI * 0.5],
      // Westhaven & Downtown outer skyline ring
      [-475, -135, 'condo_tower', 0], [-375, -135, 'office_6f', 0],
      [-475, 295, 'hotel_high', Math.PI], [-375, 295, 'condo_tower', Math.PI],
      [-265, 295, 'tower_office', Math.PI], [-200, 295, 'condo_tower', Math.PI],
      [-265, 198, 'tower_office', Math.PI], [-265, 108, 'office_6f', Math.PI * 0.5],
      [60, 295, 'tower_office', Math.PI], [-40, 295, 'condo_tower', Math.PI],
      // East Waterfront / Eastside Gateway towers
      [582, 128, 'tower_office', -Math.PI * 0.5], [582, 205, 'condo_tower', -Math.PI * 0.5],
      [582, 282, 'hotel_high', -Math.PI * 0.5], [582, 355, 'office_6f', -Math.PI * 0.5],
      [715, 295, 'tower_office', 0], [835, 295, 'condo_tower', 0],
      // Eastside Central Business District along east900 & z=0
      [715, 42, 'commercial_plaza', Math.PI], [835, 42, 'office_6f', Math.PI],
      [965, 42, 'tower_office', Math.PI], [1085, 42, 'hotel_high', Math.PI],
      [715, 118, 'office_mid', 0], [835, 118, 'commercial_plaza', 0],
      [965, 118, 'office_6f', 0], [1085, 118, 'retail_mixed', 0],
      [855, 212, 'office_mid', -Math.PI * 0.5], [855, 272, 'retail_mixed', -Math.PI * 0.5],
      [855, 372, 'office_6f', -Math.PI * 0.5], [945, 372, 'commercial_plaza', Math.PI * 0.5],
      [715, -45, 'motel', 0], [835, -45, 'gas_station', 0], [965, -45, 'shop_1story', 0], [1085, -45, 'retail_mixed', 0],
      // Westside Commercial Strip along shore (z=80) & west-680
      [-605, 42, 'commercial_plaza', 0], [-605, 122, 'office_6f', Math.PI],
      [-605, 198, 'tower_office', -Math.PI * 0.5], [-605, 298, 'hotel_high', -Math.PI * 0.5],
      [-895, 42, 'retail_mixed', 0], [-955, 42, 'gas_station', 0], [-1125, 42, 'motel', 0], [-1295, 42, 'shop_1story', 0],
      [-1125, 122, 'commercial_plaza', Math.PI], [-1295, 122, 'retail_mixed', Math.PI],
      // Highway & District Corner Gas Stations (Westside, Riverside, Eastside, Farm Valley gateway)
      [-1125, 218, 'gas_station', Math.PI], [-435, 735, 'gas_station', 0],
      [775, 735, 'gas_station', 0], [1205, 412, 'gas_station', Math.PI],
      // Surface Parking Lots serving business districts
      [-895, -368, 'parking_lot', 0], [-745, -368, 'parking_lot', 0],
      [715, 212, 'parking_lot', 0], [1085, 118, 'parking_lot', 0],
      [-1095, 195, 'parking_lot', 0], [-605, 372, 'parking_lot', 0],
    ];
    for (const [sx, sz, id, rot] of skylineSpecs) {
      tryPlace(id, sx, sz, rot, { collider: id !== 'parking_lot', margin: 2 });
    }
  }

  // =========================================================================
  // 9. MASSIVE FULL-GRID NEIGHBORHOODS (Westside, Eastside, Riverside,
  //    Pinehill, East Hills, Cliffside) — Dense Streetfront + Inner Courtyards!
  // =========================================================================
  function fillResidentialBlock(x0, x1, z0, z1, opts = {}) {
    const style = opts.style || 'suburban';
    const wBlock = x1 - x0, dBlock = z1 - z0;
    if (wBlock < 42 || dBlock < 42) return;

    // 1) North & South streetfront rows (inset ~20m from road centerline)
    const stepX = opts.stepX || 23;
    for (let x = x0 + 22; x <= x1 - 20; x += stepX) {
      const pickB = (isOuter) => {
        const r = rng();
        if (style === 'mixed') return r < 0.25 ? 'shop_1story' : r < 0.52 ? 'retail_mixed' : r < 0.78 ? 'apt_low' : 'office_mid';
        if (style === 'urban') return r < 0.45 ? 'apt_low' : r < 0.75 ? 'house_2story' : r < 0.9 ? 'retail_mixed' : 'house_1story';
        if (style === 'hillside') return r < 0.48 ? 'hillside_villa' : r < 0.82 ? 'house_2story' : 'house_1story';
        return r < 0.46 ? 'house_1story' : r < 0.82 ? 'house_2story' : isOuter ? 'apt_low' : 'house_1story';
      };
      // North edge facing north (rotY = Math.PI)
      tryPlace(pickB(true), x, z0 + 20, Math.PI, { margin: 1.5, maxSlope: style === 'hillside' ? 9.5 : 3.4 });
      // South edge facing south (rotY = 0)
      tryPlace(pickB(true), x, z1 - 20, 0, { margin: 1.5, maxSlope: style === 'hillside' ? 9.5 : 3.4 });
    }

    // 2) West & East streetfront flanks (for deep blocks > 95m)
    if (dBlock >= 95) {
      for (let z = z0 + 46; z <= z1 - 44; z += 24) {
        const idW = style === 'mixed' ? pick(['shop_1story', 'apt_low', 'retail_mixed']) : pick(['house_1story', 'house_2story', 'apt_low']);
        const idE = style === 'mixed' ? pick(['retail_mixed', 'apt_low', 'shop_1story']) : pick(['house_2story', 'house_1story', 'apt_low']);
        tryPlace(idW, x0 + 20, z, -Math.PI * 0.5, { margin: 1.5, maxSlope: 3.4 });
        tryPlace(idE, x1 - 20, z, Math.PI * 0.5, { margin: 1.5, maxSlope: 3.4 });
      }
    }

    // 3) Inner neighborhood residential rows (eliminates giant empty green block centers!)
    const innerRowsZ = [];
    if (dBlock >= 135) innerRowsZ.push(z0 + dBlock * 0.36, z0 + dBlock * 0.64);
    else if (dBlock >= 92) innerRowsZ.push(z0 + dBlock * 0.5);

    for (const [ri, rz] of innerRowsZ.entries()) {
      for (let x = x0 + 44; x <= x1 - 42; x += 24) {
        // Leave occasional sunny California mini-parks / parking lots inside huge blocks
        if (wBlock > 200 && Math.abs(x - (x0 + x1) * 0.5) < 15 && ri === 0 && rng() < 0.45) {
          tryPlace(rng() < 0.5 ? 'park_gazebo' : 'parking_lot', x, rz, 0, { collider: false, margin: 1.5 });
          continue;
        }
        const id = style === 'urban'
          ? pick(['apt_low', 'house_2story', 'house_1story'])
          : style === 'hillside'
            ? pick(['hillside_villa', 'house_2story', 'house_1story'])
            : pick(['house_1story', 'house_2story', 'house_1story', 'apt_low']);
        tryPlace(id, x, rz, ri % 2 === 0 ? 0 : Math.PI, { margin: 1.5, maxSlope: style === 'hillside' ? 9.5 : 3.4 });
      }
    }
  }

  // A) WESTSIDE full neighborhood blocks (x: -1400..-528, z: -80..780)
  const westXs = [-1400, -1220, -1040, -840, -680, -528];
  const westZs = [-80, 80, 260, 420, 600, 780];
  for (let ix = 0; ix < westXs.length - 1; ix++) {
    for (let iz = 0; iz < westZs.length - 1; iz++) {
      const x0 = westXs[ix], x1 = westXs[ix + 1], z0 = westZs[iz], z1 = westZs[iz + 1];
      // Preserve Lake Park open lake & green parkland
      if (x0 <= -1040 && x1 <= -1040 && z0 >= 420 && z1 <= 780) continue;
      const st = (z0 === 80 && ix >= 2) ? 'mixed' : (ix >= 3 ? 'urban' : 'suburban');
      fillResidentialBlock(x0, x1, z0, z1, { style: st });
    }
  }
  // Westside north edge strip (z: -230..-80, x: -1400..-1040)
  fillResidentialBlock(-1400, -1220, -230, -80, { style: 'suburban' });
  fillResidentialBlock(-1220, -1040, -230, -80, { style: 'mixed' });
  // Westside south edge strip (z: 780..860, x: -1040..-528)
  for (let x = -1010; x <= -558; x += 25) {
    tryPlace(pick(['house_1story', 'house_2story', 'apt_low']), x, 804, Math.PI, { margin: 1.5 });
  }

  // B) EASTSIDE full neighborhood blocks (x: 650..1370, z: -200..600)
  const eastXs = [650, 900, 1150, 1370];
  const eastZs = [-200, 0, 160, 320, 460, 600];
  for (let ix = 0; ix < eastXs.length - 1; ix++) {
    for (let iz = 0; iz < eastZs.length - 1; iz++) {
      const x0 = eastXs[ix], x1 = eastXs[ix + 1], z0 = eastZs[iz], z1 = eastZs[iz + 1];
      if (ix === 2 && z0 < 0) continue; // Keep airport approach clear north of z=0
      const st = (iz === 1 && ix < 2) ? 'mixed' : (ix === 0 && iz >= 2 ? 'urban' : 'suburban');
      fillResidentialBlock(x0, x1, z0, z1, { style: st });
    }
  }
  // South Eastside blocks (x: 650..1040, z: 600..1100)
  for (const [z0, z1] of [[600, 780], [780, 940], [940, 1085]]) {
    fillResidentialBlock(650, 900, z0, z1, { style: z0 >= 940 ? 'mixed' : 'suburban' });
    fillResidentialBlock(900, 1040, z0, z1, { style: 'suburban' });
  }

  // C) RIVERSIDE full neighborhood blocks (x: -528..100, z: 420..960)
  for (const [x0, x1] of [[-528, -330], [-330, -118], [-118, 96]]) {
    for (const [z0, z1] of [[420, 600], [600, 780], [780, 960]]) {
      fillResidentialBlock(x0, x1, z0, z1, { style: x1 > 0 ? 'urban' : 'suburban' });
    }
  }
  // Riverside eastern waterfront promenade pavilions & condos (x: 112..155, z: 450..920)
  for (const [rx, rz, id] of [
    [128, 520, 'park_gazebo'], [132, 640, 'condo_tower'], [134, 740, 'apt_low'],
    [136, 835, 'park_gazebo'], [132, 910, 'apt_low'],
  ]) {
    tryPlace(id, rx, rz, Math.PI * 0.5, { margin: 2 });
  }

  // D) EAST HILLS terraced hillside residential grid (x: 1040..1340, z: 600..880 + outer slopes)
  for (const [x0, x1] of [[1040, 1192], [1192, 1340]]) {
    for (const [z0, z1] of [[600, 670], [670, 740], [740, 810], [810, 880]]) {
      for (let x = x0 + 22; x <= x1 - 20; x += 24) {
        tryPlace(pick(['house_2story', 'hillside_villa', 'house_1story']), x, (z0 + z1) * 0.5, rng() < 0.5 ? 0 : Math.PI, { margin: 1.5, maxSlope: 8.5 });
      }
    }
  }
  // Outer East Hills ocean-view cliff villas
  for (const [hx, hz] of [
    [1385, 640], [1390, 710], [1395, 780], [1385, 860], [1265, 920], [1145, 920],
  ]) {
    tryPlace('hillside_villa', hx, hz, Math.PI * 0.5, { margin: 2, maxSlope: 10 });
  }

  // E) PINEHILL terraced foothill residential (north of Pacific Exchange, x: -1020..-560, z: -610..-365)
  for (const pz of [-580, -525, -470, -390]) {
    for (let px = -990; px <= -580; px += 28) {
      tryPlace(pick(['hillside_villa', 'house_2story', 'apt_low', 'house_1story']), px, pz, 0, { margin: 2, maxSlope: 9.5 });
    }
  }

  // F) CLIFFSIDE dramatic SW coastal bluff villas & motel (x: -1460..-960, z: 790..1180)
  for (const [cx, cz, id, rot] of [
    [-1375, 845, 'hillside_villa', -Math.PI * 0.5], [-1315, 895, 'hillside_villa', -Math.PI * 0.4],
    [-1245, 945, 'house_2story', -Math.PI * 0.3], [-1175, 985, 'hillside_villa', -Math.PI * 0.3],
    [-1085, 1025, 'motel', Math.PI * 0.8], [-1015, 1055, 'house_2story', Math.PI],
    [-1260, 845, 'house_2story', 0], [-1180, 865, 'house_1story', 0], [-1100, 915, 'hillside_villa', 0],
    [-1005, 965, 'house_2story', Math.PI], [-865, 1140, 'hillside_villa', Math.PI],
    [-825, 1215, 'house_2story', Math.PI * 0.5], [-865, 1305, 'hillside_villa', -Math.PI * 0.5],
  ]) {
    tryPlace(id, cx, cz, rot, { margin: 2, maxSlope: 10 });
  }

  // Residential decorative garden stone walls along major suburban boulevards
  for (const [wx, wz, rot] of [
    [-1350, 244, 0], [-1260, 244, 0], [-1130, 244, 0], [-930, 244, 0],
    [710, 144, 0], [820, 144, 0], [970, 144, 0], [1080, 144, 0],
    [-420, 404, 0], [-220, 404, 0], [1115, 584, 0], [1265, 584, 0],
  ]) {
    tryPlace('stone_wall', wx, wz, rot, { margin: 0.4, roadPad: 2.0, collider: false });
  }

  // =========================================================================
  // 10. HILLCREST WIND FARM, TELECOM TOWERS, LOOKOUT TOWERS, SOUTH POINT,
  //     BRIDGES, TUNNEL PORTALS & UTILITY POLES
  // =========================================================================
  // 10 Rotating White Wind Turbines crowning Hillcrest sunlit ridges!
  for (const [wx, wz, rot] of [
    [-865, -1355, 0.2], [-730, -1375, 0.1], [-575, -1368, 0.0], [-435, -1385, -0.1],
    [-145, -1415, 0.0], [35, -1425, 0.15], [215, -1405, 0.25], [395, -1425, 0.3],
    [-1065, -1335, 0.35], [565, -1445, 0.2],
  ]) {
    tryPlace('wind_turbine', wx, wz, rot, { useCenterY: true, maxSlope: 28, margin: 4 });
  }

  // 4 Red-and-White Lattice Telecom / Radio Towers on commanding summits
  for (const [tx, tz] of [[-294, -1522], [-954, -1440], [390, -1500], [1565, 815]]) {
    tryPlace('telecom_tower', tx, tz, 0, { useCenterY: true, maxSlope: 26, margin: 3 });
  }

  // 4 Mountain & Coastal Scenic Lookout Observation Towers
  for (const [lx, lz, rot] of [
    [-585, -960, 0.2], [110, -780, -0.3], [-1425, 855, -Math.PI * 0.5], [-832, 1742, Math.PI * 0.25],
  ]) {
    tryPlace('lookout_tower', lx, lz, rot, { useCenterY: true, maxSlope: 16, margin: 2 });
  }
  // Hillcrest Mountain Campground near scenic ridge overlook
  tryPlace('camp_site', -540, -960, 0.3, { maxSlope: 8, collider: false, margin: 1.5 });
  tryPlace('camp_site', -560, -942, -0.4, { maxSlope: 8, collider: false, margin: 1.5 });

  // South Point Iconic Striped Coastal Lighthouse + Keeper's Cottage!
  tryPlace('lighthouse', -790, 1775, 0, { useCenterY: true, maxSlope: 10, margin: 2, tag: 'LH' });
  tryPlace('house_1story', -768, 1802, Math.PI, { maxSlope: 6, margin: 1.5 });

  // Mountain Tunnel Portals framing dramatic Hillcrest ridge passes (side buttress colliders ONLY — road 100% open!)
  for (const [pathId, segIdx] of [['ridge', 11], ['summit_link', 4]]) {
    const path = ROAD_PATHS.find((p) => p.id === pathId);
    if (!path || segIdx >= path.pts.length - 1) continue;
    const [ax, az] = path.pts[segIdx], [bx, bz] = path.pts[segIdx + 1];
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const rotY = Math.atan2(dx, dz);
    const ry = getTerrainHeight(mx, mz);
    placements.push({ sampleId: 'tunnel_portal', x: mx, y: ry, z: mz, rotY, scale: 1, sx: 1, sy: 1, sz: 1, tint: 0xffffff });
    sampleCounts.tunnel_portal = (sampleCounts.tunnel_portal || 0) + 1;
    // Register ONLY the left & right side stone buttresses strictly outside the 12m road clearance!
    const rx = -dz, rz = dx;
    for (const side of [-1, 1]) {
      addCollider(mx + rx * side * 7.6, mz + rz * side * 7.6, 3.0, 3.0, ry + 9.0, ry - 3.0);
    }
  }

  // Coastal Bridge Parapet & Pier Spans flanking key valley/harbor road crossings (side parapets ONLY!)
  for (const [pathId, segIdx] of [['valley', 2], ['east_link', 14], ['harbor', 4]]) {
    const path = ROAD_PATHS.find((p) => p.id === pathId);
    if (!path || segIdx >= path.pts.length - 1) continue;
    const [ax, az] = path.pts[segIdx], [bx, bz] = path.pts[segIdx + 1];
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const rotY = Math.atan2(dx, dz);
    const ry = getTerrainHeight(mx, mz);
    placements.push({ sampleId: 'bridge_span', x: mx, y: ry, z: mz, rotY, scale: 1, sx: 1, sy: 1, sz: 1, tint: 0xffffff });
    sampleCounts.bridge_span = (sampleCounts.bridge_span || 0) + 1;
  }

  // Wooden California Utility / Distribution Power Poles along suburban & rural roads
  const poleRoads = new Set([
    'fields-1300', 'fields-1100', 'fields-650', 'point', 'west_beach',
    'east650', 'east1150', 'west-1400', 'west-1220', 'river_main', 'hill_cross',
  ]);
  for (const path of ROAD_PATHS) {
    if (!poleRoads.has(path.id)) continue;
    const half = path.width * 0.5;
    for (let i = 0; i < path.pts.length - 1; i++) {
      const [ax, az] = path.pts[i], [bx, bz] = path.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 45) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const rx = -dz, rz = dx;
      const rotY = Math.atan2(dx, dz);
      for (let s = 34; s < len - 30; s += 68) {
        const px = ax + dx * s + rx * (half + 4.2);
        const pz = az + dz * s + rz * (half + 4.2);
        if (getBeachFactor(px, pz) > 0.4) continue;
        tryPlace('utility_pole', px, pz, rotY, {
          roadPad: 2.2, margin: 0.6, maxSlope: 8, collider: false, noOcc: true,
        });
      }
    }
  }

  // Commit all placements into spatially-chunked InstancedMeshes + animated Wind Turbine rotors & ATC radar!
  const { animatedRotors, animatedRadars } = commitSamplePlacements(scene, mats, placements);

  return {
    placementsCount: placements.length,
    sampleCounts,
    animatedRotors,
    animatedRadars,
    helipads,
  };
}
