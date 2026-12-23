// =========================================================================
// THEFT CITY — CALIFORNIA COASTAL ISLAND HEIGHTMAP, ROADS & REGIONS
// Continuous 4000m x 4000m island surrounded by Pacific Ocean (y = 0)
// =========================================================================

export const WORLD_HALF = 2000;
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
  plaza:{x:-801,z:-319,arrivalOffset:0,name:'퍼시픽 비즈니스 지구',sub:'PACIFIC EXCHANGE'},
  wharf:{x:357,z:131,arrivalOffset:0,name:'피셔맨스 워프',sub:'FISHERMAN’S WHARF'},
  cape:{x:-1310,z:-691,arrivalOffset:0,name:'노스 코브 리조트',sub:'NORTH COVE'},
  airfield:{x:1370,z:9,arrivalOffset:0,name:'빅 에코 공항',sub:'BIG ECHO AIRFIELD'},
  farms:{x:900,z:-891,arrivalOffset:0,name:'팜 밸리',sub:'FARM VALLEY'},
  laguna:{x:1192,z:731,arrivalOffset:0,name:'이스트 힐즈',sub:'EAST HILLS'},
  point:{x:-772,z:1740,arrivalOffset:0,name:'사우스 포인트',sub:'SOUTH POINT'},
  port:{x:-320,z:1088,arrivalOffset:0,name:'하버 지구',sub:'HARBOR'},
  lake:{x:-1032,z:540,arrivalOffset:0,name:'레이크 파크',sub:'LAKE PARK'},
  beachWest:{x:-1550,z:9,arrivalOffset:0,name:'선셋 비치',sub:'SUNSET BEACH'},
  crest:{x:-360,z:-1190,arrivalOffset:0,name:'힐크레스트 산길',sub:'HILLCREST'},
  east:{x:900,z:9,arrivalOffset:0,name:'이스트사이드',sub:'EASTSIDE'},
  works:{x:900,z:1109,arrivalOffset:0,name:'산업 지구',sub:'INDUSTRIAL'},
  westhaven: {x:-474,z:69,arrivalOffset:0,name:'웨스트헤이븐 광장',sub:'WESTHAVEN PLAZA'},
  safehouse:  { x: -102, z: 46,   name: '내 집 · 카사 델 솔', sub: 'COASTAL SAFEHOUSE' },
  gunShop:    { x: -24,  z: 108,  name: 'AMMU-NATION 총포상',     sub: '15종 무기 · 방탄복 · 탄약' },
  carDealer:  { x: 52,   z: 108,  name: 'SUNSET AUTO 대리점',     sub: '슈퍼카 · 바이크 · 보트 구매' },
  bank:       { x: 14,   z: 52,   name: 'THEFT CITY 중앙은행',    sub: '금고 털이 구역' },
  mart:       { x: -64,  z: 108,  name: '24/7 서프 마트',         sub: '음료 회복 · 계산대' },
  diner:      { x: 92,   z: 56,   name: '버거 샷 다이너',         sub: '체력 회복 · 질주 버프' },
  garage:     { x: -66,  z: 52,   name: "PAY 'N' SPRAY 정비소",   sub: '수리 · 도색 · 수배 해제' },
  policeHQ:   { x: 92,   z: 108,  name: 'TCPD 경찰서',            sub: 'THEFT CITY POLICE' },
  hospital:   { x: -108, z: 108,  name: '세인트 베이 병원',       sub: 'COUNTY MEDICAL' },
  marina:     { x: 224,  z: 158,  name: '산타 크루즈 마리나',     sub: '보트 선착장 · 등대' },
  summit:     { x: -178, z: -168, name: '마운트 시프트 정상',     sub: '해발 72m 전망대' },
  fortMesa:   { x: 168,  z: -148, name: '포트 메사 군사기지',     sub: '경고: 출입 금지 구역' },
  cartelDock: { x: 242,  z: 62,   name: '카르텔 화물 부두',       sub: '위험: 무장 경비 구역' },
  signHill:   { x: 14,   z: -136, name: '바인우드 힐 사인',       sub: 'THEFT CITY LANDMARK' },
  cityHall:   { x: -680, z: 165,  arrivalOffset: 0, name: '빅 에코 시청 광장', sub: 'CITY HALL PLAZA' },
  pinehill:   { x: -790, z: -420, arrivalOffset: 0, name: '파인힐 주거지',     sub: 'PINEHILL TERRACE' },
  cliffside:  { x: -1340, z: 649, arrivalOffset: 0, name: '클리프사이드 전망', sub: 'CLIFFSIDE BLUFFS' },
  helipad:    { x: 112,  z: 174.2, arrivalOffset: 0, yaw: Math.PI, name: '다운타운 헬리포트', sub: 'DOWNTOWN HELIPORT' },
};

// The base has an alarm. The docks rely on individual lookouts.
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
    visualOnly: true,
  },
];

// Paved Town Streets + Scenic Coastal Loop + Mountain Switchback Trail
// Signal locations are map data. Only perpendicular, level joins with
// both streets present are eligible for the stock signal meshes.
export const SIGNAL_SITES=[-138,-44,34,138,-528,-424,-320].flatMap((x,i)=>
  [18,80,146].map((z,j)=>({x,z,offset:((i+j)%3)*3})));
for(const [x,z] of [[-790,-330],[-790,-230],[1192,740],[1192,600],[1040,740],[-1310,-700],[900,0],[900,160],[900,320]])
  SIGNAL_SITES.push({x,z,offset:3});
export const ROAD_PATHS = [
  // Downtown Ocean Boulevard (East-West main palm avenue)
  { id: 'ocean_blvd', width: 13.5, type: 'asphalt', pts: [[-150, 146], [0, 146], [150, 146], [202, 140]] },
  // Downtown Center Avenue (East-West)
  { id: 'mid_ave',    width: 12.5, type: 'asphalt', pts: [[-146, 80], [0, 80], [146, 80]] },
  // Foothill Boulevard (North edge of downtown -> suburbs)
  { id: 'hill_blvd',  width: 12.0, type: 'asphalt', pts: [[-146, 18], [0, 18], [146, 18]] },
  // North-South Avenues in Downtown
  { id: 'west_ave',   width: 11.5, type: 'asphalt', pts: [[-138, 18], [-138, 80], [-138, 146]] },
  { id: 'palm_st',    width: 11.5, type: 'asphalt', pts: [[-44, 18], [-44, 66], [-44, 80], [-44, 146]] },
  { id: 'main_st',    width: 12.5, type: 'asphalt', pts: [[34, 18], [34, 80], [34, 146]] },
  { id: 'east_ave',   width: 11.5, type: 'asphalt', pts: [[138, 18], [138, 80], [138, 146]] },
  // Vinewood Suburb Loop (Scenic rolling hill road connecting suburbs -> Fort Mesa gate -> East coast)
  {
    id: 'suburb_loop', width: 10.5, type: 'asphalt',
    pts: [
      [34, 18], [40, -34], [95, -56], [158, -56], [200, -24], [194, 18], [194, 62], [194, 110], [202, 140]
    ]
  },
  // West Coastal Highway (from West Ave up around foothills toward mountain base & back to suburbs)
  {
    id: 'west_coast_hwy', width: 10.5, type: 'asphalt',
    pts: [
      [-138, 18], [-157, 16], [-192, -6], [-238, -56], [-281, -142], [-212, -253],
      [-115, -268], [0, -250], [92, -225], [142, -210], [105, -185], [108, -118], [158, -56]
    ]
  },
  { id: 'west_bay', width: 10.5, type: 'asphalt', pts: [[-138,146],[-185,146],[-235,116],[-250,54],[-238,-56]] },
  { id: 'west_link', width: 10, type: 'asphalt', pts: [[-138,80],[-202,80],[-250,54]] },
  { id: 'canyon', width: 10, type: 'asphalt', pts: [[-138,18],[-125,-55],[-68,-55],[-44,-55],[0,-55],[40,-34]] },
  { id: 'palm_link', width: 10, type: 'asphalt', pts: [[-44,18],[-44,-55]] },
  { id: 'vista', width: 9, type: 'asphalt', pts: [[-125,-55],[-90,-100],[-25,-103],[42,-87],[95,-56]] },
  { id: 'north_suburbs', width: 10, type: 'asphalt', pts: [[138,18],[157,18],[178,-5],[200,-24]] },
  { id: 'harbor_drive', width: 11, type: 'asphalt', pts: [[157,18],[159,39],[194,62],[208,62]] },
  { id: 'port_road', width: 10, type: 'asphalt', pts: [[194,110],[245,110],[260,120]] },
  { id: 'marina', width: 9, type: 'asphalt', pts: [[202,140],[216,149],[217,156]] },
  { id: 'beach', width: 9, type: 'asphalt', pts: [[-138,146],[-138,166],[-48,166],[-44,146]] },
  { id: 'pier', width: 9, type: 'asphalt', pts: [[34,146],[34,162],[16,174],[16,180]] },
  { id: 'base_road', width: 10, type: 'asphalt', pts: [[158,-56],[168,-89],[168,-110]] },
  { id: 'villa_drive', width: 8, type: 'asphalt', pts: [[-118,66],[-84,66],[-66,66],[-44,66]] },
  { id: 'villa_link', width: 8, type: 'asphalt', pts: [[-84,66],[-84,80]] },
  // Westhaven is connected to the original coast at three junctions.
  ...[-528,-424,-320].map(x=>({id:'westhaven_ns'+x,width:12,type:'asphalt',pts:[[x,-90],[x,18],[x,80],[x,146],[x,238]]})),
  ...[-90,18,80,146,238].map((z,i)=>({id:'westhaven_ew'+z,width:12,type:'asphalt',
    pts:[[-528,z],[-424,z],[-320,z],...[[[-238,-56]],[],[[-295,80],[-250,54]],[],[[-236,212],[-185,146]]][i]]})),
  {id:'cliff_drive',width:11,type:'asphalt',pts:[[-528,-90],[-508,-172],[-414,-220],[-299,-247],[-212,-253]]},
  {id:'ridge_link',width:10,type:'asphalt',pts:[[-424,-90],[-414,-220]]},
  // Mount Theft Dirt Switchback Trail (climbing smoothly up to 72m summit!)
  {
    id: 'mountain_trail', width: 8.2, type: 'dirt',
    pts: [
      [-138, 18], [-144, -38], [-146, -86], [-218, -110],
      [-224, -168], [-193, -201], [-144, -180], [-178, -168]
    ]
  },
  ...[
    ['pacific',11,[-414,-220],[-470,-342],[-590,-420],[-790,-420],[-1030,-420],[-1150,-580],[-1150,-700],[-1310,-700],[-1450,-700],[-1530,-840],[-1540,-1040],[-1430,-1110],[-1300,-1060],[-1230,-884],[-1150,-810],[-1150,-700]],
    ['cape_rd',10,[-1450,-700],[-1450,-580],[-1310,-580],[-1150,-580]],
    ['cape_cross',10,[-1310,-700],[-1310,-580]],
    ['west_link2',11,[-790,-420],[-790,-330],[-790,-230],[-790,-190],[-682,-90],[-528,-90]],
    ['valley',11,[-212,-253],[0,-410],[260,-478],[468,-378],[554,-232],[526,-96],[382,-42],[200,-24]],
    ['ridge',8,[-790,-420],[-870,-550],[-770,-690],[-580,-730],[-360,-680],[-220,-765],[-275,-840],[-531,-866],[-692,-936],[-538,-1030],[-315,-1050],[-244,-1120],[-360,-1200],[-624,-1210],[-796,-1120],[-895,-980],[-1190,-953],[-1230,-884]],
    ['summit_link',8,[-360,-680],[-134,-650],[60,-740],[243,-888],[465,-906],[650,-900],[900,-900],[1150,-900],[1400,-900],[1540,-782],[1580,-560],[1490,-410],[1250,-400],[900,-400],[650,-400],[468,-378]],
    ['east_link',12,[534,63],[650,0],[900,0],[1150,0],[1370,0],[1370,320],[1340,600],[1340,740],[1340,880],[1340,968],[1240,1050],[1090,1100],[900,1100],[650,1100],[490,920],[430,600],[518,365],[536,234],[534,63]],
    ['cross',10,[430,600],[650,600],[900,600],[1040,600],[1192,600],[1340,600]],
    ['hills',10,[1040,600],[1040,740],[1040,880],[1192,880],[1340,880]],
    ['hill_main',10,[1192,600],[1192,740],[1192,880]],
    ['hill_cross',10,[1040,740],[1192,740],[1340,740]],
    ['south',11,[-528,238],[-528,420],[-528,600],[-528,780],[-528,960],[-528,1080],[-320,1080],[-80,1080],[100,940],[96,780],[-120,600],[-320,420],[-320,238]],
    ['riverwalk',8,[-528,420],[-320,420],[-90,420],[48,528],[96,780]],
    ['river_main',8,[-528,780],[-330,780],[-118,780],[96,780]],
    ['river_bank',8,[-528,960],[-330,960],[-118,960],[100,940]],
    ['river_center',8,[-320,420],[-330,600],[-330,780],[-330,960]],
    ['river_east',8,[-120,600],[-118,780],[-118,960]],
    ['point',8,[-528,1080],[-750,1110],[-921,1220],[-940,1400],[-876,1530],[-764,1740]],
    ['shore',11,[-528,80],[-680,80],[-840,80],[-1040,80],[-1220,80],[-1400,80],[-1550,0],[-1490,-225],[-1450,-580]],
    ['park',9,[-1040,80],[-1040,260],[-1040,420],[-1040,540],[-998,694],[-840,780]],
    ['west_beach',9,[-1550,0],[-1520,226],[-1410,440],[-1340,649],[-1120,823],[-921,970],[-750,1110]],
    ...[650,900,1150].map(x=>['east'+x,9.2,...[-1300,-1100,-900,-650,-400,-200,0,160,320,460,...(x===1150?[]:[600,780,940,1100])].map(z=>[x,z])]),
    ...[-1300,-1100,-650].map(z=>['fields'+z,8,[650,z],[900,z],[1150,z],[1400,z]]),
    ...[-200,160,320,460,780,940].map(z=>['local'+z,8,[650,z],[900,z],...(z>600?[]:[[1150,z]])]),
    ...[-1400,-1220,-840,-680].map(x=>['west'+x,9,...((x<-900?[-420,-230]:[]).concat([-80,80,260,420,600,780])).map(z=>[x,z])]),
    ...[-80,260,420,780].map(z=>['avenue'+z,8,[-1400,z],[-1220,z],[-1040,z],[-840,z],[-680,z],[-528,z]]),
    ['market',9.2,[-940,-330],[-790,-330],[-640,-330]],
    ['exchange',9.2,[-940,-230],[-790,-230],[-640,-230]],
    ['loop',8,[-940,-330],[-940,-230],[-912,-194],[-858,-181],[-790,-190]],
    ['east_market',8,[-640,-330],[-640,-230],[-665,-183],[-682,-90]],
    ['service',4.8,[-940,-280],[-790,-280],[-640,-280]],
    ['laguna_lane',4.6,[1040,670],[1192,670],[1340,670]],
    ['palm_lane',4.6,[1040,810],[1192,810],[1340,810]],
    ['harbor',8.6,[260,120],[306,120],[375,120],[460,120],[508,101],[534,63],[531,18],[492,-24],[455,-67]],
    ['quay',5,[306,120],[306,62],[460,62],[460,120]],
    ['serpentine',7.4,[-516,432],[-549,390],[-604,364],[-633,319],[-629,270],[-588,229],[-576,192],[-593,141],[-649,101],[-665,58],[-650,16],[-598,-23],[-587,-64],[-610,-90]],
  ].map(([id,width,...pts])=>({id,width,pts,type:'asphalt',walkable:false})),
];

// Precompute flattened road segments for fast height queries & AI routing
export const ROAD_SEGMENTS = [];
for (const path of ROAD_PATHS) {
  for (let i = 0; i < path.pts.length - 1; i++) {
    const [ax, az] = path.pts[i];
    const [bx, bz] = path.pts[i + 1];
    ROAD_SEGMENTS.push({
      id: path.id, walkable:path.walkable,
      type: path.type,
      width: path.width,
      ax, az, bx, bz,
      len: Math.hypot(bx - ax, bz - az),
    });
  }
}

// =========================================================================
// DETERMINISTIC MULTI-OCTAVE NOISE, RIDGED MULTIFRACTAL & COASTLINE SDF
// =========================================================================
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1;
}

function fbm(x, z, octaves = 4, lac = 2.04, gain = 0.5) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    // Slight rotation per octave eliminates axial grid artifacts
    const rx = x * freq * 0.8 - z * freq * 0.6;
    const rz = x * freq * 0.6 + z * freq * 0.8;
    sum += amp * vnoise(rx + o * 17.3, rz - o * 29.1);
    norm += amp;
    freq *= lac;
    amp *= gain;
  }
  return sum / norm;
}

function ridged(x, z, octaves = 5, lac = 2.12, gain = 0.52) {
  let sum = 0, amp = 0.52, freq = 1, weight = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const rx = x * freq * 0.8 - z * freq * 0.6;
    const rz = x * freq * 0.6 + z * freq * 0.8;
    let n = 1 - Math.abs(vnoise(rx + o * 31.7, rz + o * 13.9));
    n = n * n * weight;
    weight = clamp(n * 1.85, 0.12, 1.0);
    sum += n * amp;
    norm += amp;
    freq *= lac;
    amp *= gain;
  }
  return sum / norm;
}

function smin(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

// Big Echo Island organic Catalina-style coastal contour (clockwise, -Z North, +Z South)
// Bold jutting rocky headlands, deep coves, sweeping West Sunset Beach, wide South Harbor bay,
// and dramatic craggy South Point peninsula matching the reference maps.
const ISLAND_POLY = [
  // Far NW Craggy Mountain Headland (Catalina-style dramatic jutting cape!)
  [-1490, -1720], [-1320, -1870], [-1160, -1760], [-980, -1895], [-770, -1775],
  [-560, -1925], [-330, -1815], [-90, -1930], [160, -1795], [440, -1910],
  [690, -1745], [960, -1775], [1230, -1630], [1480, -1535], [1615, -1355],
  // NE Farm Valley & Airfield Rocky Coves
  [1755, -1140], [1645, -910], [1795, -670], [1710, -430], [1815, -185],
  [1730, 85], [1780, 325], [1655, 515],
  // SE East Hills Dramatic Cliffs & Industrial Headland curving into South Harbor
  [1775, 730], [1645, 955], [1710, 1180], [1495, 1365], [1240, 1465],
  [975, 1435], [705, 1475], [470, 1350], [315, 1245],
  // Open South Harbor Bay sweeping naturally across to South Point Peninsula
  [-20, 1230], [-360, 1210], [-615, 1265], [-660, 1435],
  // South Point Peninsula (rugged craggy southern cape + lighthouse promontory)
  [-595, 1610], [-665, 1835], [-815, 1940], [-990, 1895], [-1070, 1745],
  [-1185, 1625], [-1095, 1445], [-1250, 1285],
  // SW Cliffside Rocky Bluffs & Deep Pocket Coves
  [-1495, 1135], [-1395, 945], [-1615, 770], [-1525, 575], [-1710, 445],
  // Sunset Beach (sweeping golden crescent sandy bay on West Coast!)
  [-1650, 260], [-1675, 45], [-1670, -185], [-1625, -405],
  // North Cove Bay & NW Headlands
  [-1775, -585], [-1605, -775], [-1785, -985], [-1685, -1195],
  [-1765, -1385], [-1590, -1555],
];

// Precompute polygon edges for fast signed-distance queries (positive = inside land, negative = ocean)
const POLY_EDGES = ISLAND_POLY.map((p, i) => {
  const q = ISLAND_POLY[(i + 1) % ISLAND_POLY.length];
  return { ax: p[0], az: p[1], bx: q[0], bz: q[1], dx: q[0] - p[0], dz: q[1] - p[1], len2: (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 };
});

// Tightly clustered Catalina-style offshore rocky sea stacks & skerries hugging rocky headlands
export const SEA_STACKS = [
  // NW Cape rocky cluster
  { x: -1585, z: -1795, r: 28, h: 19 }, { x: -1625, z: -1745, r: 17, h: 11 }, { x: -1410, z: -1910, r: 22, h: 15 },
  // North Hillcrest cliff stacks
  { x: -580,  z: -1965, r: 20, h: 14 }, { x: -45,   z: -1965, r: 24, h: 16 }, { x: 475,   z: -1945, r: 22, h: 14 },
  // West North Cove & Cliffside promontory stacks
  { x: -1835, z: -1010, r: 22, h: 15 }, { x: -1815, z: -595,  r: 18, h: 12 },
  { x: -1765, z: 455,   r: 23, h: 15 }, { x: -1675, z: 785,   r: 20, h: 13 }, { x: -1555, z: 1175,  r: 21, h: 14 },
  // South Point rocky cape skerries (just like Catalina & Big Echo poster!)
  { x: -1140, z: 1865,  r: 24, h: 16 }, { x: -1085, z: 1925,  r: 15, h: 10 }, { x: -755,  z: 1975,  r: 18, h: 12 },
  // East & SE headland stacks
  { x: 1845,  z: -680,  r: 20, h: 13 }, { x: 1855,  z: -190,  r: 19, h: 12 },
  { x: 1830,  z: 745,   r: 23, h: 15 }, { x: 1765,  z: 1225,  r: 25, h: 17 }, { x: 1715,  z: 1275,  r: 15, h: 10 },
];

function islandPolySDF(x, z) {
  let minD2 = Infinity;
  let inside = false;
  for (let i = 0; i < POLY_EDGES.length; i++) {
    const e = POLY_EDGES[i];
    const wx = x - e.ax, wz = z - e.az;
    const t = clamp((wx * e.dx + wz * e.dz) / e.len2, 0, 1);
    const px = wx - e.dx * t, pz = wz - e.dz * t;
    const d2 = px * px + pz * pz;
    if (d2 < minD2) minD2 = d2;
    if ((e.az > z) !== (e.bz > z) && x < e.ax + ((z - e.az) * e.dx) / (e.bz - e.az)) {
      inside = !inside;
    }
  }
  const d = Math.sqrt(minD2);
  return inside ? d : -d;
}

// Beach factor: 1.0 along smooth golden sandy beaches (Sunset Beach on WEST, North Cove, pocket bays), 0.0 on rocky cliffs
export function getBeachFactor(x, z) {
  const zn = z + fbm(x * 0.004, z * 0.004, 2) * 75;
  // Wide crescent Sunset Beach along WEST Coast (x < -1450, z in [-440, 420])
  const sunset = smoothstep(1340, 1545, -x) * smoothstep(-560, -280, zn) * (1 - smoothstep(220, 490, zn));
  // Sheltered North Cove sandy crescent beach on NW coast
  const northCove = smoothstep(255, 75, Math.hypot((x + 1605) * 0.95, (z + 775) * 1.1));
  // Pocket sandy cove between Cliffside and South Point
  const southCove = smoothstep(215, 65, Math.hypot(x + 1110, z - 1445));
  // Small sheltered pocket beaches tucked into NE/E coves
  const eastCove =
    smoothstep(185, 60, Math.hypot(x - 1645, z + 910)) * 0.72 +
    smoothstep(180, 60, Math.hypot(x - 1655, z - 515)) * 0.65;
  // Classic inner south Ocean Beach boardwalk (z ~ 155..215, x ~ -160..160)
  const pierBeach = smoothstep(138, 172, z) * (1 - smoothstep(215, 275, z)) * (1 - smoothstep(145, 220, Math.abs(x)));
  return clamp(Math.max(sunset, northCove, southCove, eastCove, pierBeach), 0, 1);
}

// Signed coast distance (meters): >0 inland, 0 waterline, <0 open Pacific / bays / channels
function rawCoastSDF(x, z) {
  const edgeMargin = Math.min(1986 - Math.abs(x), 1986 - Math.abs(z));
  const beach = getBeachFactor(x, z);
  // Keep south harbor entrance bay naturally open without blocking x=-520
  const harborMouth = smoothstep(1080, 1280, z) * (1 - smoothstep(220, 420, Math.abs(x + 420)));
  // Craggy Catalina coastline fractal detail (smooth on sandy Sunset Beach, bold serrated crags on headlands!)
  const cragAmp = lerp(1.0, 0.2, beach) * (1 - harborMouth * 0.75);
  const wx = x + fbm(x * 0.0024 + 3.1, z * 0.0024 - 1.7, 3) * 95 * cragAmp;
  const wz = z + fbm(x * 0.0024 - 5.4, z * 0.0024 + 2.9, 3) * 95 * cragAmp;

  let coast = islandPolySDF(wx, wz);
  coast += (fbm(x * 0.0085 + 9.2, z * 0.0085 - 4.1, 3) * 48 +
            fbm(x * 0.025 - 2.3, z * 0.025 + 6.7, 2) * 18) * cragAmp;

  coast = Math.min(coast, edgeMargin);
  return coast;
}

// Natural organic waterway SDFs (negative = water, positive = land)
function waterCarveSDF(x, z) {
  // 1) Ocean Beach Cove & Fisherman's Wharf Harbor Basin
  //    Organic gently curving bay south of Downtown (x ~ -150..490, z ~ 165..355),
  //    connecting smoothly into Marina Cove (246, 182) & Wharf berth (315..465, z>=165)!
  const qNoise = fbm(x * 0.011 + 2.1, z * 0.011 - 1.4, 3) * 20;
  // Curved sandy beach northern shoreline on west half, straighter quay apron on east half (x=305..475)
  const isWharf = smoothstep(270, 305, x) * (1 - smoothstep(468, 505, x));
  const beachCurve = 186 + 18 * Math.sin((x + 60) * 0.011) + qNoise * 0.65;
  const northShore = lerp(beachCurve, 161, isWharf);
  const quayNorth = z - northShore;
  const quaySouth = 352 + qNoise * 0.9 - z;
  const quayWest = x + 148 + qNoise * 0.9;
  const quayEast = 492 + qNoise * 0.65 - x;
  const quayDist = -smin(smin(quayNorth, quaySouth, 36), smin(quayWest, quayEast, 34), 34);

  // 2) Winding Riverside Coastal Estuary connecting Marina/Wharf down to South Harbor
  const riverCenter = 235 + 45 * Math.sin(Math.max(0, z - 350) / 139);
  const riverMeander = fbm(x * 0.0075, z * 0.0075, 2) * 14;
  const riverWidth = 54 + riverMeander + smoothstep(720, 1120, z) * 38;
  const riverBank = Math.abs(x - riverCenter) - riverWidth;
  const riverEnds = Math.max(174 - z, z - 1240);
  const riverDist = smax(riverBank, riverEnds, 28);

  // 3) Wide Natural South Harbor Bay opening cleanly to the South Pacific Ocean
  //    Organic curving bay shore around South Point east coast (no straight vertical cut!)
  const bayWave = fbm(x * 0.006 + 1.4, z * 0.006 - 2.1, 3) * 34 + fbm(x * 0.019, z * 0.019, 2) * 12;
  const harborNorth = 1114 + bayWave * 0.45 - z;
  // Curve east shore of South Point organically outward/inward toward (-620, 1600) -> (-710, 1900)
  const westCurve = -732 + smoothstep(1220, 1540, z) * 125 - smoothstep(1600, 1900, z) * 90 + bayWave * 0.8;
  const harborWest = westCurve - x;
  const harborEast = x - (415 + bayWave * 0.9 - smoothstep(1180, 1460, z) * 210);
  const portDist = smax(smax(harborNorth, harborWest, 52), harborEast, 54);

  // 4) Natural Multi-Lobed Lake Park cleanly inside [-1220..-1040] block (keeps landmark -1032, 540 dry!)
  const lx = (x + 1128) / 62, lz = (z - 538) / 92;
  const lAng = Math.atan2(lz, lx);
  const lLobe = 1.0 + 0.17 * Math.sin(lAng * 2 + 0.8) + 0.13 * Math.cos(lAng * 3 - 0.6) + 0.08 * fbm(x * 0.02, z * 0.02, 2);
  const lakeDist = (Math.hypot(lx, lz) - lLobe) * 66;

  // Seamless union of coastal waterways
  const waterNet = smin(smin(quayDist, riverDist, 48), portDist, 58);
  return Math.min(waterNet, lakeDist);
}

// Compute organic underwater seafloor depth & shallow turquoise coastal shelf
function seafloorHeight(negCoastDist, x, z, isBeach) {
  const d = Math.max(0, -negCoastDist);
  const reefNoise = fbm(x * 0.010, z * 0.010, 3) * 1.6 + fbm(x * 0.028, z * 0.028, 2) * 0.55;
  // Wide luminous turquoise sandy shelf off Sunset Beach & coves; rocky reef drop-off off cliffs
  const shelfWidth = lerp(78, 245, smoothstep(0.05, 0.9, isBeach));
  const t = smoothstep(0, shelfWidth, d);
  const deepT = smoothstep(shelfWidth * 0.55, shelfWidth * 2.5, d);
  const depth = -lerp(0.28, 3.5, t) - lerp(0, 11.2, deepT) + reefNoise * (1 - deepT * 0.72);
  return Math.min(-0.14, clamp(depth, -16.0, -0.14));
}

function island(x, z) {
  const coast = rawCoastSDF(x, z);
  const beach = getBeachFactor(x, z);
  const waterD = waterCarveSDF(x, z);

  // Check clustered rocky sea stacks & submerged shoals outside coastline
  let stackH = -16.5;
  if (coast < 30) {
    for (let i = 0; i < SEA_STACKS.length; i++) {
      const st = SEA_STACKS[i];
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < st.r * 2.8) {
        const crag = 0.72 + 0.42 * ridged(x * 0.036 + i * 3.7, z * 0.036 - i * 2.1, 3);
        const effR = st.r * crag;
        if (d < effR) {
          const spire = Math.pow(1 - d / effR, 0.58) * st.h * (0.82 + 0.35 * ridged(x * 0.06, z * 0.06, 2));
          stackH = Math.max(stackH, spire);
        } else {
          const shoal = lerp(-0.45, -7.2, smoothstep(effR, effR * 2.5, d));
          stackH = Math.max(stackH, shoal);
        }
      }
    }
  }

  // Sculpt two dramatic Catalina-style curved rock breakwater jetties enclosing South Harbor bay
  // (Strictly south of z=1260 and outside the open channel x=-560..-175 so navigation tests stay deep water!)
  let breakwaterH = -16.5;
  if (z > 1220 && z < 1450 && x > -720 && x < 420) {
    const bwSegs = [
      // East breakwater arm curving out from SE industrial headland
      [355, 1265, 225, 1345], [225, 1345, 65, 1368], [65, 1368, -145, 1368],
      // West breakwater arm extending from South Point east shoulder (stops at x=-592)
      [-665, 1348, -592, 1366],
    ];
    let bwD = Infinity;
    for (const [ax, az, bx, bz] of bwSegs) {
      const d = distToSeg(x, z, ax, az, bx, bz).d;
      if (d < bwD) bwD = d;
    }
    if (bwD < 34) {
      const rockRough = 0.78 + 0.34 * ridged(x * 0.055, z * 0.055, 2);
      const crest = lerp(4.4 * rockRough, -6.5, smoothstep(7, 30, bwD));
      breakwaterH = Math.max(breakwaterH, crest);
    }
  }

  if (coast <= 0) {
    // Seamless bathymetry across open bays & harbor mouth (no shallow bar across polygon crossing!)
    const effOceanDist = Math.min(coast, waterD);
    const sea = seafloorHeight(effOceanDist, x, z, beach);
    return Math.max(sea, stackH, breakwaterH);
  }

  // =========================================================================
  // SOUTHERN CALIFORNIA / CATALINA ISLAND MOUNTAIN & COASTAL RELIEF
  // =========================================================================
  const gauss = (cx, cz, wx, wz) => Math.exp(-(((x - cx) / wx) ** 2 + ((z - cz) / wz) ** 2));

  // Domain-warped coordinates for realistic dendritic ridges & deep V-canyons
  const warpX = fbm(x * 0.0017 + 2.3, z * 0.0017 - 1.1, 3) * 185;
  const warpZ = fbm(x * 0.0017 - 4.7, z * 0.0017 + 3.4, 3) * 185;
  const rx = x + warpX, rz = z + warpZ;

  // Multi-scale ridged multifractal mountains + eroded drainage canyons
  const macroRidge = ridged(rx * 0.00165, rz * 0.00165, 5);
  const medRidge = ridged(rx * 0.0044 + 11.2, rz * 0.0044 - 7.8, 4);
  const fineCrag = ridged(x * 0.013 - 3.4, z * 0.013 + 8.1, 3);
  const gully = 1 - Math.pow(Math.abs(fbm(rx * 0.0036 + 5.1, rz * 0.0036 - 6.3, 3)), 0.72);
  const ridgeDetail = 0.52 + 0.62 * macroRidge + 0.25 * medRidge + 0.09 * fineCrag - 0.22 * (1 - gully);

  // Smooth organic envelopes (NO straight rectangular boxes!)
  const airfieldMask = Math.exp(-(((x - 1485) / 148) ** 4 + (z / 395) ** 4));
  const farmValleyMask = gauss(1040, -960, 440, 320);
  const urbanBasinMask = gauss(-240, 260, 1080, 660);

  // 1) HILLCREST MOUNTAIN RANGE (Northern Catalina Massif, 612m peak at -280, -1510!)
  //    Steep craggy peaks rise majestically NORTH of the Hillcrest scenic ridge road (z < -1220),
  //    while the road corridor itself sits on an open sunlit foothill shelf with panoramic ocean views!
  const northLine = -1245 - smoothstep(160, 740, x) * 230 + fbm(x * 0.0025, z * 0.0025, 2) * 95;
  const northEnv = smoothstep(northLine + 165, northLine - 185, z) * (1 - farmValleyMask * 0.88);

  const mainPeakEnv = gauss(-280, -1510, 620, 260);
  const westRidgeEnv = gauss(-960, -1500, 400, 290);
  const nwCapeEnv = gauss(-1390, -1530, 310, 280);
  const eastRidgeEnv = gauss(340, -1560, 380, 240);
  const neCoastRidgeEnv = gauss(980, -1600, 350, 155);
  // Gentle scenic sunlit foothills below the peaks (smoothly matching ridge road grade without deep trenches!)
  const foothillEnv = gauss(-520, -960, 560, 260) * smoothstep(-520, -820, z) * (1 - smoothstep(-1150, -1320, z));

  let mountain =
    (mainPeakEnv * 460 * (0.74 + 0.58 * macroRidge + 0.16 * medRidge) +
     westRidgeEnv * 335 * ridgeDetail +
     nwCapeEnv * 220 * ridgeDetail +
     eastRidgeEnv * 345 * ridgeDetail +
     neCoastRidgeEnv * 195 * ridgeDetail) * northEnv +
    foothillEnv * 24 * (0.65 + 0.45 * medRidge);

  const rockFracture = fbm(x * 0.016, z * 0.016, 3) * 6.5 * smoothstep(45, 165, mountain);
  mountain = Math.max(0, mountain + rockFracture);

  const summitD = Math.hypot((x + 280) * 0.9, (z + 1510) * 1.08);
  const summitMask = Math.exp(-((summitD / 145) ** 2));
  let h = roadLevel(x, z) + mountain;

  // 2) EAST HILLS & SE COASTAL BLUFFS
  const eastHillEnv = gauss(1595, 815, 225, 390) + gauss(1445, 1140, 240, 230) * 0.72;
  const eastAirfieldBluff = gauss(1690, -560, 150, 340) * (1 - airfieldMask);
  h += (eastHillEnv * 96 + eastAirfieldBluff * 54) * (0.62 + 0.56 * medRidge + 0.16 * fineCrag);

  // 3) CLIFFSIDE SW COASTAL BLUFFS
  const cliffsideEnv = gauss(-1465, 845, 225, 310);
  h += cliffsideEnv * 64 * (0.64 + 0.54 * medRidge + 0.16 * fineCrag);

  // 4) SOUTH POINT ROCKY PENINSULA (open bluff plateau rising gently toward ocean cliffs, no enclosed bowl!)
  const spRoadClear = smoothstep(55, 145, Math.hypot(x + 785, z - 1755));
  const spEnv = gauss(-965, 1560, 235, 240) * smoothstep(1260, 1450, z) * (0.35 + 0.65 * spRoadClear);
  h += spEnv * 32 * (0.64 + 0.55 * medRidge + 0.16 * fineCrag);

  // 5) NATURAL COASTAL HEADLAND SEA CLIFFS (kept gentle right around South Point lighthouse arrival)
  const spClearCliff = smoothstep(75, 165, Math.hypot(x + 785, z - 1755));
  const cliffRim = smoothstep(8, 62, coast) * (1 - smoothstep(88, 215, coast)) * (1 - beach) * (0.35 + 0.65 * spClearCliff);
  const cliffZone = (1 - urbanBasinMask * 0.85) * (1 - airfieldMask) * (1 - farmValleyMask * 0.65);
  h += cliffRim * cliffZone * (14 + 20 * medRidge + 6 * fineCrag);

  // Organic micro-undulation on natural hills, foothills & coastal ground
  // (keep graded urban/suburban subdivision flats, harbor apron, airport, industrial basin & North Cove level!)
  const subDivWest = smoothstep(-1445, -1355, x) * (1 - smoothstep(-510, -420, x)) * smoothstep(-135, -75, z) * (1 - smoothstep(820, 900, z));
  const subDivEast = smoothstep(600, 655, x) * (1 - smoothstep(1345, 1400, x)) * smoothstep(-255, -195, z) * (1 - smoothstep(975, 1045, z));
  const subDivSouth = smoothstep(-560, -495, x) * (1 - smoothstep(105, 175, x)) * smoothstep(375, 435, z) * (1 - smoothstep(1005, 1065, z));
  const subDivNorthCove = smoothstep(-1525, -1465, x) * (1 - smoothstep(-1135, -1080, x)) * smoothstep(-755, -700, z) * (1 - smoothstep(-555, -505, z));
  const subDivPinehill = smoothstep(-1050, -985, x) * (1 - smoothstep(-555, -495, x)) * smoothstep(-615, -560, z) * (1 - smoothstep(-380, -330, z));
  const flatZone = Math.max(urbanBasinMask, airfieldMask, subDivWest, subDivEast, subDivSouth, subDivNorthCove, subDivPinehill);
  const microEnv = (1 - flatZone) * smoothstep(16, 65, coast);
  h += (fbm(x * 0.0085, z * 0.0085, 3) * 4.2 + fbm(x * 0.024, z * 0.024, 2) * 1.2) * microEnv;

  // Sculpted level architectural pads (Airport, South Harbor Apron, Industrial Basin, Eastside Outer, North Cove, South Point Bluff)
  const gradePad = (cx, cz, hw, hd, falloff, targetH) => {
    const d = Math.max(Math.abs(x - cx) - hw, Math.abs(z - cz) - hd, 0);
    if (d < falloff) h = lerp(targetH, h, smoothstep(0, falloff, d));
  };
  // Big Echo Airport tarmac, terminal & hangars plateau (dead-flat at 2.6m)
  gradePad(1485, 0, 112, 375, 48, DOWNTOWN_Y);
  // Eastside outer neighborhoods & school athletic field (x=645..1355, z=-15..565)
  gradePad(1000, 275, 355, 290, 42, DOWNTOWN_Y);
  // South Harbor cargo & ferry terminal apron (x=-735..75, z=985..1095)
  gradePad(-330, 1040, 405, 56, 36, DOWNTOWN_Y);
  // Industrial District full basin (factories, logistics, fuel tanks, power plant, water tower)
  gradePad(935, 1225, 330, 118, 52, DOWNTOWN_Y);
  // North Cove Resort beachfront terrace
  gradePad(-1325, -640, 185, 92, 42, DOWNTOWN_Y);
  // Farm Valley terraced flat center benches (gentle level plateaus for barns/greenhouses/silos)
  gradePad(1015, -960, 370, 280, 75, roadLevel(x, z));
  // South Point Lighthouse scenic promontory bluff shelf (centered on lighthouse & keeper's cottage)
  const spShelfD = Math.hypot(x + 790, z - 1775);
  if (spShelfD < 52) h = lerp(7.8, h, smoothstep(18, 52, spShelfD));

  // Coastal slope profile: wide gentle golden beach vs dramatic steep rocky sea cliffs
  const transitionW = lerp(38, 175, beach);
  const coastBlend = smoothstep(-5, transitionW, coast);
  const shelf = seafloorHeight(coast - 4, x, z, beach);
  h = lerp(shelf, h, coastBlend);

  // Gentle golden sand beach berm along Sunset Beach & sheltered coves
  if (beach > 0.2 && coast > 0 && coast < 155) {
    const berm = lerp(0.18, DOWNTOWN_Y, smoothstep(0, 140, coast));
    h = lerp(h, Math.min(h, berm), beach * 0.88 * (1 - smoothstep(105, 155, coast)));
  }

  // Smoothly carve organic inner waterways (Ocean Beach bay, Wharf, Riverside river, South Harbor, Lake Park)
  if (waterD < 38) {
    const isLake = x < -920 && z > 340 && z < 760;
    const isSouthBay = z > 1060;
    const bankW = isLake ? 26 : isSouthBay ? 34 : 28;
    const maxDepth = isLake ? -3.4 : isSouthBay ? -6.8 : -5.6;
    const wDepth = lerp(maxDepth, -0.32, smoothstep(-68, 0, waterD));
    h = lerp(wDepth, h, smoothstep(-10, bankW, waterD));
  }

  // Blend in breakwater jetties over bay water (never blocks z=1160 channel!)
  if (breakwaterH > h) h = breakwaterH;

  // Smooth rounded blend with the inner classic Theft City core
  const innerD = Math.hypot(x / 315, (z + 25) / 215);
  if (innerD < 1.28) {
    const coreH = rawIslandHeight(x, z);
    const blendT = smoothstep(0.88, 1.26, innerD);
    h = lerp(coreH, h, blendT);
  }

  // Ensure marina channel from (235, 182) down into Wharf bay & river stays continuously open water
  const marinaLink = Math.hypot((x - 242) / 56, (z - 215) / 62);
  if (marinaLink < 1.25) {
    h = Math.min(h, lerp(-4.8, h, smoothstep(0.62, 1.22, marinaLink)));
  }

  // Warehouse promenade & cargo berth quay wall at Fisherman's Wharf (preserves exact berth test!)
  const apron = smoothstep(282, 310, x) * (1 - smoothstep(470, 510, x));
  h = lerp(h, 2.6 - 8.4 * smoothstep(156, 164, z), apron * smoothstep(126, 139, z) * (1 - smoothstep(248, 290, z)));

  // Calibrate exact 612m Hillcrest Summit peak height at (-280, -1510)
  if (summitMask > 0.001) {
    h += summitMask * (612.0 - SUMMIT_BASE_H);
  }

  return h;
}

// Compute baseline height at (-280, -1510) once before summit calibration
let SUMMIT_BASE_H = 612.0;
SUMMIT_BASE_H = island(-280, -1510);

// Raw organic California mountain + rolling hill + coastal island elevation (Inner Classic Core)
function rawIslandHeight(x, z) {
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

  const peninsula = Math.max(Math.abs(x + 397) - 143, Math.abs(z - 17) - 228);
  const coast = 1 - smoothstep(0, 51, peninsula + 6 * Math.sin(z / 31) + 5 * Math.cos(x / 29));
  if (edgeT <= 0.001 && coast === 0) return seaFloor;

  let h = lerp(seaFloor, DOWNTOWN_Y, smoothstep(0.0, 0.42, edgeT));

  // Rolling California Hills in the North half (z < 5) with subtle natural fBM ridge detail
  const northBlend = smoothstep(14, -48, z) * smoothstep(0.28, 0.72, edgeT);
  const rollingHills =
    (Math.sin(x * 0.017 + 0.5) * Math.cos(z * 0.019 - 0.3) * 6.5 +
     Math.sin((x + z) * 0.012) * 5.2 + 10.5 + fbm(x * 0.018, z * 0.018, 3) * 3.2) * northBlend;
  h += rollingHills;

  // Mount Theft — Dramatic California Sierra Peak in NW (-178, -168, peak ~72m!)
  const dm = Math.hypot((x + 178) * 0.88, (z + 168) * 0.95);
  const ridge = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 4.2 + ridged(x * 0.022, z * 0.022, 3) * 5.8 - 2.2;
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

  const pad = (cx, cz, w, d, falloff, height) => {
    const dist = Math.max(Math.abs(cx - x) - w, Math.abs(cz - z) - d, 0);
    if (dist < falloff) h = lerp(height, h, smoothstep(0, falloff, dist));
  };
  pad(168, -148, 46, 42, 16, 14);
  pad(242, 62, 40, 41, 12, DOWNTOWN_Y);
  pad(239, 114, 40, 14, 16, DOWNTOWN_Y);
  pad(212, 147, 12, 12, 8, DOWNTOWN_Y);
  pad(0, 84, 154, 70, 12, DOWNTOWN_Y);

  return lerp(h, roadLevel(x, z), coast);
}

// Building lots and the road mesh share the same sampled terrain as physics.
export const HOUSES = [
  ...[-497, -454, -394, -351].flatMap((x, i) => [-51, -7, 55, 120, 184, 212].map((z, j) =>
    [x, z, 21 + ((i + j) % 3) * 2, 16, ['stuccoSand', 'stuccoCoral', 'stuccoMint', 'stuccoWarm'][(i + j) % 4], j === 0])),
  [-22, -26, 22, 17, 'stuccoWarm', true], [10, -28, 21, 16, 'stuccoCoral', false],
  [68, -22, 23, 17, 'stuccoMint', true], [108, -24, 24, 18, 'stuccoSand', true],
  [148, -24, 22, 17, 'stuccoWarm', false], [64, -114, 22, 17, 'stuccoCoral', true],
  [-284, 14, 20, 16, 'stuccoWarm', false], [-75, -26, 24, 16, 'stuccoSand', true],
  [177, 23, 18, 14, 'stuccoMint', false], [-175, 53, 24, 18, 'stuccoCoral', false],
  [-216, 46, 23, 18, 'stuccoWarm', false], [-169, 111, 22, 19, 'stuccoMint', false],
  [-204, 110, 23, 17, 'stuccoSand', false], [-106, -25, 20, 16, 'stuccoWarm', false],
];
const lots = [...HOUSES, [-189, 24, 24, 26], [-178, -32, 29, 23]].map(([x, z, w, d, , pool]) => ({ x, z, w, d, pool, y: roadLevel(x, z) }));

// Use one elevation field across the full asphalt network, including all
// shoulders and junctions. A lot must never pull a road down to its floor.
function roadLevel(x, z) {
  if (x > 1250) return 2.6 + 11.4 * (1 - smoothstep(1250, 1350, x)) * smoothstep(23, 107, -z);
  if (z < -290) return DOWNTOWN_Y + 11.4 * smoothstep(-370, -240, x) + 49.4 * smoothstep(710, 1160, -z) * smoothstep(-1290, -880, x) * (1 - smoothstep(170, 640, x));
  if (z > 400) return DOWNTOWN_Y;
  const north = smoothstep(53, 164, -z) * smoothstep(-370, -240, x);
  const base = smoothstep(23, 107, -z);
  return DOWNTOWN_Y + 11.4 * lerp(north, base, smoothstep(88, 162, x));
}

const trail = ROAD_SEGMENTS.filter((s) => s.type === 'dirt');
let trailLength = 0;
for (const s of trail) { s.start = trailLength; trailLength += s.len; }
const roadBins = new Map();
for (const s of ROAD_SEGMENTS) {
  for (let i = Math.floor((Math.min(s.ax, s.bx) - 74) / 100); i <= (Math.max(s.ax, s.bx) + 74) / 100; i++) {
    for (let j = Math.floor((Math.min(s.az, s.bz) - 74) / 100); j <= (Math.max(s.az, s.bz) + 74) / 100; j++) {
      const k = i * 100 + j;
      if (!roadBins.has(k)) roadBins.set(k, []);
      roadBins.get(k).push(s);
    }
  }
}

function sampleHeight(x, z) {
  let h = island(x, z);
  const nearby = roadBins.get(Math.floor(x / 100) * 100 + Math.floor(z / 100)) || [];
  if (!nearby.length && (Math.abs(x) > 550 || Math.abs(z) > 250)) {
    // Keep airfield runway and industrial warehouse aprons cleanly level
    const afDist = Math.max(Math.abs(x - 1480) - 96, Math.abs(z) - 375, 0);
    if (afDist < 42) h = lerp(DOWNTOWN_Y, h, smoothstep(0, 42, afDist));
    const indDist = Math.max(Math.abs(x - 850) - 235, Math.abs(z - 1242) - 95, 0);
    if (indDist < 48) h = lerp(DOWNTOWN_Y, h, smoothstep(0, 48, indDist));
    return h;
  }
  let best = 14, level = h;
  if (Math.abs(x) < 550 && Math.abs(z) < 250) {
    for (const lot of lots) {
      const edge = Math.max(
        Math.abs(x - lot.x) - lot.w / 2,
        z - lot.z - lot.d / 2,
        lot.z - z - lot.d / 2 - (lot.pool ? 8 : 0)
      );
      if (edge < best) { best = edge; level = lot.y; }
    }
  }
  h = lerp(level, h, smoothstep(5, 14, best));
  let pavement = 74, dirt = 31, progress = 0;
  for (const s of nearby) {
    const pad = s.width / 2 + 74;
    if (x < Math.min(s.ax, s.bx) - pad || x > Math.max(s.ax, s.bx) + pad ||
        z < Math.min(s.az, s.bz) - pad || z > Math.max(s.az, s.bz) + pad) continue;
    const q = distToSeg(x, z, s.ax, s.az, s.bx, s.bz);
    const d = q.d - s.width / 2;
    if (s.type === 'asphalt') pavement = Math.min(pavement, d);
    else if (d < dirt) { dirt = d; progress = s.start + q.t * s.len; }
  }
  const climb = clamp((progress - 72) / (trailLength - 76), 0, 1);
  h = lerp(h, lerp(DOWNTOWN_Y, 69.5, climb), 1 - smoothstep(11, 30, dirt));
  // Smooth organic hillside cut/embankment along rural/mountain roads (noise-feathered = zero geometric trenches!)
  const inCore = Math.abs(x) < 560 && Math.abs(z) < 270;
  const nearLake = Math.hypot(x + 1128, z - 538) < 135;
  const shoulderOut = (inCore || nearLake) ? 15 : 58 + fbm(x * 0.015, z * 0.015, 2) * 14;
  return lerp(h, roadLevel(x, z), 1 - smoothstep(5.5, shoulderOut, pavement));
}

export const GRID_STEP = 4;
export const GRID_SIZE = (WORLD_HALF * 2) / GRID_STEP;
const stride = GRID_SIZE + 1;
const heights = Float32Array.from({ length: stride * stride }, (_, i) =>
  sampleHeight((i % stride) * GRID_STEP - WORLD_HALF, Math.floor(i / stride) * GRID_STEP - WORLD_HALF));

// Gentle isotropic slope smoothing ONLY along mountain road embankments (avoids artificial box-cuts)
for (let pass = 0; pass < 3; pass++) {
  const prev = heights.slice();
  for (let j = 2; j < GRID_SIZE - 1; j++) {
    const z = j * GRID_STEP - WORLD_HALF;
    for (let i = 2; i < GRID_SIZE - 1; i++) {
      const x = i * GRID_STEP - WORLD_HALF;
      if (Math.abs(x) < 560 && Math.abs(z) < 310) continue;
      // Preserve exact Hillcrest Summit peak
      if (Math.hypot(x + 280, z + 1510) < 20) continue;
      const k = j * stride + i;
      if (prev[k] < 6) continue;
      if (isOnRoad(x, z, 6)?.type === 'asphalt') continue;
      const nearRoad = isOnRoad(x, z, 28);
      if (!nearRoad) continue;
      const avg = (prev[k - 1] + prev[k + 1] + prev[k - stride] + prev[k + stride]) * 0.25;
      heights[k] = lerp(prev[k], avg, 0.45);
    }
  }
}

// Round off switchback crests across the Mount Theft dirt trail width.
for (let pass = 0; pass < 9; pass++) {
  const prev = heights.slice();
  for (let z = -232; z <= -60; z += GRID_STEP) {
    for (let x = -248; x <= -120; x += GRID_STEP) {
      const k = ((z + WORLD_HALF) / GRID_STEP) * stride + (x + WORLD_HALF) / GRID_STEP;
      if (isOnRoad(x, z, 6)?.type === 'asphalt') continue;
      const weight = smoothstep(-62, -85, z) * smoothstep(6, 18, Math.hypot(x + 178, z + 168));
      const average = (prev[k - 1] + prev[k + 1] + prev[k - stride] + prev[k + stride]) / 4;
      heights[k] = lerp(prev[k], average, 0.78 * weight);
    }
  }
}

export function getTerrainHeight(x, z) {
  const u = (x + WORLD_HALF) / GRID_STEP, v = (z + WORLD_HALF) / GRID_STEP;
  if (u < 0 || v < 0 || u > GRID_SIZE || v > GRID_SIZE) return -14.0;
  const i = Math.min(GRID_SIZE - 1, Math.floor(u)), j = Math.min(GRID_SIZE - 1, Math.floor(v));
  const a = u - i, b = v - j, k = j * stride + i;
  // Match PlaneGeometry's diagonal, including on steep slopes.
  return a + b <= 1
    ? heights[k] * (1 - a - b) + heights[k + 1] * a + heights[k + stride] * b
    : heights[k + stride + 1] * (a + b - 1) + heights[k + 1] * (1 - b) + heights[k + stride] * (1 - a);
}

// Fast terrain detail & biome query shared by 3D mesh, ocean shader, props & aerial map
export function getCoastSignedDist(x, z) {
  return Math.min(rawCoastSDF(x, z), waterCarveSDF(x, z));
}

export function getTerrainNoise(x, z) {
  return fbm(x * 0.009, z * 0.009, 3);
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
  const list=extraPad>30?ROAD_SEGMENTS:roadBins.get(Math.floor(x/100)*100+Math.floor(z/100));
  if(!list)return null;
  for(const seg of list){
    const dx=seg.bx-seg.ax,dz=seg.bz-seg.az,r=seg.width*.5+extraPad;
    const t=clamp(((x-seg.ax)*dx+(z-seg.az)*dz)/(seg.len*seg.len),0,1);
    if(r>=0&&(x-seg.ax-t*dx)**2+(z-seg.az-t*dz)**2<=r*r)return seg;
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
  if(z<-620&&x<-1150)return LANDMARKS.cape;
  if(z<-500&&x>570)return LANDMARKS.farms;
  if(z<-590)return LANDMARKS.crest;
  if(x>1320&&z<500)return LANDMARKS.airfield;
  if(z>1440)return LANDMARKS.point;
  if(z>945)return x>500?LANDMARKS.works:LANDMARKS.port;
  if(x>1000&&z>500)return LANDMARKS.laguna;
  if(x>550)return LANDMARKS.east;
  if(x<-1450)return LANDMARKS.beachWest;
  if(x<-1000&&z>410)return LANDMARKS.lake;
  if(z>370)return {name:'리버사이드',sub:'RIVERSIDE'};
  if (x < -277) return z < -100 ? {name:'퍼시픽 절벽길',sub:'PACIFIC RIDGE'} : {name:'웨스트헤이븐',sub:'WESTHAVEN'};
  if (z > 164) return { name: '오션 비치 해변', sub: 'CALIFORNIA COASTLINE' };
  if (x > -152 && x < 152 && z > 10 && z <= 164) return { name: '시프트 시티 다운타운', sub: 'THEFT CITY, CA' };
  if (z <= 10 && x > -55 && x < 185) return { name: '팔로미노 교외 주택가', sub: 'CALIFORNIA SUBURBS' };
  return { name: '시프트 해안 고속도로', sub: 'CALIFORNIA COASTAL ISLAND' };
}
