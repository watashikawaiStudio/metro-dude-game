// =========================================================================
// THEFT CITY — CALIFORNIA COASTAL ISLAND HEIGHTMAP, ROADS & REGIONS
// Continuous 880m x 880m island surrounded by Pacific Ocean (y = 0)
// =========================================================================

export const WORLD_HALF = 440;
export const OCEAN_Y = 0.0;
export const DOWNTOWN_Y = 2.6;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return { d: Math.hypot(px - ax, pz - az), t: 0, cx: ax, cz: az };
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
  const cx = ax + dx * t, cz = az + dz * t;
  return { d: Math.hypot(px - cx, pz - cz), t, cx, cz };
}

// Key California Island Landmarks & Coordinates
export const LANDMARKS = {
  safehouse:  { x: -102, z: 46,   name: '시프트 빌라 (안전가옥)', sub: 'COASTAL SAFEHOUSE' },
  gunShop:    { x: -24,  z: 108,  name: 'AMMU-NATION 총포상',     sub: '15종 무기 · 방탄복 · 탄약' },
  carDealer:  { x: 52,   z: 108,  name: 'SUNSET AUTO 대리점',     sub: '슈퍼카 · 바이크 · 보트 구매' },
  bank:       { x: 14,   z: 52,   name: 'THEFT CITY 중앙은행',    sub: '금고 털이 구역' },
  mart:       { x: -64,  z: 108,  name: '24/7 서프 마트',         sub: '음료 회복 · 계산대' },
  diner:      { x: 92,   z: 56,   name: '버거 샷 다이너',         sub: '체력 회복 · 질주 버프' },
  garage:     { x: -66,  z: 52,   name: "PAY 'N' SPRAY 정비소",   sub: '수리 · 도색 · 수배 해제' },
  policeHQ:   { x: 96,   z: 108,  name: 'TCPD 경찰서',            sub: 'THEFT CITY POLICE' },
  hospital:   { x: -108, z: 108,  name: '세인트 베이 병원',       sub: 'COUNTY MEDICAL' },
  marina:     { x: 224,  z: 158,  name: '산타 크루즈 마리나',     sub: '보트 선착장 · 등대' },
  summit:     { x: -178, z: -168, name: '마운트 시프트 정상',     sub: '해발 72m 전망대' },
  fortMesa:   { x: 168,  z: -148, name: '포트 메사 군사기지',     sub: '경고: 출입 금지 구역' },
  cartelDock: { x: 242,  z: 62,   name: '카르텔 화물 부두',       sub: '위험: 무장 경비 구역' },
  signHill:   { x: 14,   z: -136, name: '바인우드 힐 사인',       sub: 'THEFT CITY LANDMARK' },
};

// Strictly enforced Restricted Zones (entering triggers warning -> hostile response!)
export const RESTRICTED_ZONES = [
  {
    id: 'fort_mesa',
    name: '포트 메사 군사 제한구역',
    cx: 168, cz: -148, rx: 46, rz: 42,
    wantedTier: 3.1,
    reason: '군사 제한구역 침입',
    warnSec: 3.0,
  },
  {
    id: 'cartel_dock',
    name: '카르텔 사유 부두',
    cx: 242, cz: 62, rx: 38, rz: 40,
    wantedTier: 2.1,
    reason: '카르텔 제한구역 침입',
    warnSec: 3.5,
  },
];

// Paved Town Streets + Scenic Coastal Loop + Mountain Switchback Trail
export const ROAD_PATHS = [
  // Downtown Ocean Boulevard (East-West main palm avenue)
  { id: 'ocean_blvd', width: 13.5, type: 'asphalt', pts: [[-150, 146], [0, 146], [150, 146], [202, 140]] },
  // Downtown Center Avenue (East-West)
  { id: 'mid_ave',    width: 12.5, type: 'asphalt', pts: [[-146, 80], [0, 80], [146, 80]] },
  // Foothill Boulevard (North edge of downtown -> suburbs)
  { id: 'hill_blvd',  width: 12.0, type: 'asphalt', pts: [[-146, 18], [0, 18], [146, 18]] },
  // North-South Avenues in Downtown
  { id: 'west_ave',   width: 11.5, type: 'asphalt', pts: [[-138, 18], [-138, 80], [-138, 146]] },
  { id: 'palm_st',    width: 11.5, type: 'asphalt', pts: [[-44, 18], [-44, 80], [-44, 146]] },
  { id: 'main_st',    width: 12.5, type: 'asphalt', pts: [[34, 18], [34, 80], [34, 146]] },
  { id: 'east_ave',   width: 11.5, type: 'asphalt', pts: [[138, 18], [138, 80], [138, 146]] },
  // Vinewood Suburb Loop (Scenic rolling hill road connecting suburbs -> Fort Mesa gate -> East coast)
  {
    id: 'suburb_loop', width: 10.5, type: 'asphalt',
    pts: [
      [34, 18], [40, -34], [95, -56], [158, -56], [206, -24], [216, 40], [202, 140]
    ]
  },
  // West Coastal Highway (from West Ave up around foothills toward mountain base & back to suburbs)
  {
    id: 'west_coast_hwy', width: 10.5, type: 'asphalt',
    pts: [
      [-138, 18], [-192, -6], [-238, -56], [-250, -142], [-212, -238],
      [-115, -268], [0, -250], [92, -225], [142, -196], [158, -56]
    ]
  },
  // Mount Theft Dirt Switchback Trail (climbing smoothly up to 72m summit!)
  {
    id: 'mountain_trail', width: 8.2, type: 'dirt',
    pts: [
      [-138, 18], [-115, -38], [-146, -86], [-218, -110],
      [-232, -168], [-196, -206], [-152, -182], [-178, -168]
    ]
  },
];

// Precompute flattened road segments for fast height queries & AI routing
export const ROAD_SEGMENTS = [];
for (const path of ROAD_PATHS) {
  for (let i = 0; i < path.pts.length - 1; i++) {
    const [ax, az] = path.pts[i];
    const [bx, bz] = path.pts[i + 1];
    ROAD_SEGMENTS.push({
      id: path.id,
      type: path.type,
      width: path.width,
      ax, az, bx, bz,
      len: Math.hypot(bx - ax, bz - az),
    });
  }
}

// Raw organic California mountain + rolling hill + coastal island elevation
function rawIslandHeight(x, z) {
  // Organic island outline (slightly stretched east-west, bay cove in SE near marina)
  const ang = Math.atan2(z, x);
  const radiusNoise =
    Math.sin(ang * 2.0 + 0.6) * 28 +
    Math.cos(ang * 3.0 - 0.9) * 18 +
    Math.sin(ang * 5.0 + 1.4) * 9;
  const maxR = 342 + radiusNoise;

  // Marina Bay Cove carving on SE (around x=235, z=175)
  const coveD = Math.hypot((x - 246) / 1.15, (z - 182) / 0.85);
  const coveCarve = (1 - smoothstep(26, 82, coveD)) * 7.5;

  const r = Math.hypot(x * 0.96, z * 1.04);
  const edgeT = 1 - smoothstep(maxR - 86, maxR + 18, r);
  const seaFloor = -6.5;

  if (edgeT <= 0.001) return seaFloor;

  // Base coastal plateau rising smoothly from golden beach
  let h = lerp(seaFloor, DOWNTOWN_Y, smoothstep(0.0, 0.42, edgeT));

  // Rolling California Hills in the North half (z < 5)
  const northBlend = smoothstep(14, -48, z) * smoothstep(0.28, 0.72, edgeT);
  const rollingHills =
    (Math.sin(x * 0.017 + 0.5) * Math.cos(z * 0.019 - 0.3) * 6.5 +
     Math.sin((x + z) * 0.012) * 5.2 + 10.5) * northBlend;
  h += rollingHills;

  // Mount Theft — Dramatic California Sierra Peak in NW (-178, -168, peak ~72m!)
  const dm = Math.hypot((x + 178) * 0.88, (z + 168) * 0.95);
  const ridge = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 4.2 + Math.sin(x * 0.09 - z * 0.07) * 1.8;
  const mtMain = Math.pow(1 - smoothstep(0, 148, dm), 1.62) * (69.5 + ridge);
  // Secondary scenic Vinewood Sign Peak at (14, -148)
  const dv = Math.hypot((x - 14) * 0.82, (z + 150) * 1.08);
  const mtSign = Math.pow(1 - smoothstep(0, 118, dv), 1.55) * (35.0 + ridge * 0.45);
  // Secondary coastal hill spur in East (125, -135)
  const de = Math.hypot((x - 125) * 0.9, (z + 135) * 0.95);
  const mtEast = Math.pow(1 - smoothstep(0, 95, de), 1.5) * 14.0;

  h += (mtMain + mtSign + mtEast) * smoothstep(0.18, 0.58, edgeT);

  // Smooth flat Downtown Coastal Basin (x in [-148, 152], z in [10, 165])
  const dtX = 1 - smoothstep(138, 184, Math.abs(x));
  const dtZ = smoothstep(-24, 14, z) * (1 - smoothstep(154, 198, z));
  const downtownFlat = dtX * dtZ;
  h = lerp(h, DOWNTOWN_Y, downtownFlat);

  // Flat hilltop plateau for Fort Mesa Restricted Compound (168, -148) at y = 14.0
  const fmD = Math.hypot((x - 168) / 1.05, (z + 148) / 0.95);
  const fmFlat = 1 - smoothstep(42, 68, fmD);
  h = lerp(h, 14.0, fmFlat);

  // Flat hillside shelf for Summit Overlook Pad (-178, -168) at y = 69.5
  const sumD = Math.hypot(x + 178, z + 168);
  h = lerp(h, 69.5, 1 - smoothstep(11, 24, sumD));

  // Flat industrial plateau for Cartel Harbor Docks (242, 62) at y = 2.6
  const cdD = Math.hypot((x - 242) / 1.05, (z - 62) / 1.12);
  h = lerp(h, DOWNTOWN_Y, 1 - smoothstep(38, 58, cdD));

  // Flat Marina Waterfront apron (212, 138)
  const maD = Math.hypot((x - 208) / 1.1, (z - 138) / 0.9);
  h = lerp(h, DOWNTOWN_Y, 1 - smoothstep(26, 44, maD));

  // Carve Marina Bay Cove into ocean water
  h -= coveCarve;

  return h;
}

// Smooth height along mountain switchback trail so cars/bikes climb effortlessly!
export function getTerrainHeight(x, z) {
  let h = rawIslandHeight(x, z);

  // Gently grade the mountain trail so vehicles never hit jagged side-slopes
  const trailPts = ROAD_PATHS[ROAD_PATHS.length - 1].pts;
  let bestD = 999, bestH = h;
  for (let i = 0; i < trailPts.length - 1; i++) {
    const [ax, az] = trailPts[i];
    const [bx, bz] = trailPts[i + 1];
    const s = distToSeg(x, z, ax, az, bx, bz);
    if (s.d < bestD) {
      bestD = s.d;
      const ha = rawIslandHeight(ax, az);
      const hb = rawIslandHeight(bx, bz);
      bestH = lerp(ha, hb, s.t);
    }
  }
  if (bestD < 13.5) {
    const k = 1 - smoothstep(4.8, 13.5, bestD);
    h = lerp(h, bestH, k * 0.85);
  }
  return h;
}

export function getTerrainNormal(x, z) {
  const e = 1.6;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  const nx = hL - hR, ny = 2 * e, nz = hD - hU;
  const l = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / l, y: ny / l, z: nz / l };
}

export function isOnRoad(x, z, extraPad = 0) {
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const seg = ROAD_SEGMENTS[i];
    const s = distToSeg(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    if (s.d <= seg.width * 0.5 + extraPad) return seg;
  }
  return null;
}

export function getRegionInfo(x, z) {
  const h = getTerrainHeight(x, z);
  if (h <= OCEAN_Y + 0.15) return { name: '태평양 연안', sub: 'PACIFIC OCEAN' };
  for (const rz of RESTRICTED_ZONES) {
    if (Math.abs(x - rz.cx) < rz.rx && Math.abs(z - rz.cz) < rz.rz) {
      return { name: rz.name, sub: '경고 · 출입 금지 구역', restricted: rz };
    }
  }
  if (Math.hypot(x + 178, z + 168) < 110) return { name: '마운트 시프트', sub: 'SIERRA HIGHLANDS' };
  if (Math.hypot(x - 14, z + 136) < 62) return { name: '바인우드 힐즈', sub: 'THEFT CITY SIGN' };
  if (Math.hypot(x - 224, z - 158) < 65) return { name: '산타 크루즈 마리나', sub: 'HARBOR & LIGHTHOUSE' };
  if (z > 164) return { name: '오션 비치 해변', sub: 'CALIFORNIA COASTLINE' };
  if (x > -152 && x < 152 && z > 10 && z <= 164) return { name: '시프트 시티 다운타운', sub: 'THEFT CITY, CA' };
  if (z <= 10 && x > -55 && x < 185) return { name: '팔로미노 교외 주택가', sub: 'CALIFORNIA SUBURBS' };
  return { name: '시프트 해안 고속도로', sub: 'CALIFORNIA COASTAL ISLAND' };
}
