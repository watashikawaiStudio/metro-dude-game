import * as THREE from 'three';
import { createTextures } from './textures.js';
import { SoundEngine } from './audio.js';
import {
  createWeaponMesh, createCockpitMesh, VEHICLE_SPECS, poseCharacterRig,
} from './models.js';
import {
  WORLD_HALF, OCEAN_Y, DOWNTOWN_Y, LANDMARKS, ROAD_PATHS, RESTRICTED_ZONES,
  getTerrainHeight, getRegionInfo, isOnRoad,
} from './terrain.js';
import { buildWorld } from './world.js';
import { WEAPON_CATEGORIES, createWeaponDefs, createVFXSystem } from './combat.js';
import { createEntityManager, getVehicleCapsules } from './entities.js';
import { createUI } from './ui.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const angleWrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

// =========================================================================
// 1. PERSISTENT GRAPHICS & CONTROLS SETTINGS
// =========================================================================
const DEFAULT_SETTINGS = {
  resScale: 1.0,       // 0.75 | 1.0 | 1.5
  shadows: 'med',      // 'off' | 'med' | 'high'
  reflections: 'med',  // 'low' | 'med' | 'high'
  drawDist: 'med',     // 'near' | 'med' | 'far'
  detailDensity: 'high', // 'med' | 'high'
  fov: 74,             // 65..95
  sens: 1.0,           // 0.4..2.2
  volume: 0.72,        // 0..1
  lookMode: 'auto',    // 'auto' (Pointer Lock + Hover fallback) | 'lock' (Pointer Lock + Drag fallback)
};

function loadSettings() {
  try {
    const raw = localStorage.getItem('theft_city_settings_v5');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (_) {}
  return { ...DEFAULT_SETTINGS };
}
function saveSettings(s) {
  try { localStorage.setItem('theft_city_settings_v5', JSON.stringify(s)); } catch (_) {}
}

// =========================================================================
// 2. THREE.JS RENDERER, CALIFORNIA SKY DOME, CLOUDS & SELECTIVE PMREM
// =========================================================================
const canvas = document.getElementById('glCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.12, 760);
scene.add(camera);

const hemiLight = new THREE.HemisphereLight(0xb2dcff, 0x8f867a, 1.24);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 260;
const SC = 86;
sunLight.shadow.camera.left = -SC;
sunLight.shadow.camera.right = SC;
sunLight.shadow.camera.top = SC;
sunLight.shadow.camera.bottom = -SC;
sunLight.shadow.bias = -0.00045;
scene.add(sunLight);
scene.add(sunLight.target);

// Keep dynamic PointLights <= 2 for blazing frame rate
const flashLight = new THREE.PointLight(0xffb74d, 0, 22, 1.6);
scene.add(flashLight);
const sirenLight = new THREE.PointLight(0xef4444, 0, 28, 1.5);
scene.add(sirenLight);

const TIME_PRESETS = [
  { name: '낮 (캘리포니아)', fog: 0xc2e1fa, fogDens: 0.00145, sky: 0xb2dcff, gnd: 0x9b8e78, hemi: 1.22, sunCol: 0xfff6e2, sunInt: 2.38, sunPos: [-95, 138, -80], exp: 1.08, zenith: 0x1e73dc, horizon: 0xcce8ff, sunDisc: 0xfff9e6, cloud: 0xffffff, envInt: 0.92 },
  { name: '선셋 (노을)',     fog: 0xe69f78, fogDens: 0.00185, sky: 0xa2769b, gnd: 0x6b4c4e, hemi: 0.96, sunCol: 0xffa65c, sunInt: 2.20, sunPos: [-140, 52, -75], exp: 1.08, zenith: 0x2c2f68, horizon: 0xffa56e, sunDisc: 0xffe2a8, cloud: 0xffd7be, envInt: 0.80 },
  { name: '야경 (네온)',     fog: 0x0c162d, fogDens: 0.00265, sky: 0x24385c, gnd: 0x162033, hemi: 0.68, sunCol: 0x86b8ff, sunInt: 0.78, sunPos: [60, 115, -75],  exp: 1.24, zenith: 0x060b18, horizon: 0x192a4d, sunDisc: 0xe0eeff, cloud: 0x2c3c5c, envInt: 0.45 },
];

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
function bakeSkyEnv(p) {
  const envScene = new THREE.Scene();
  const sMesh = new THREE.Mesh(
    new THREE.SphereGeometry(20, 18, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(p.zenith) },
        uHorizon: { value: new THREE.Color(p.horizon) },
        uGround: { value: new THREE.Color(p.gnd) },
        uSunDir: { value: new THREE.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize() },
        uSunColor: { value: new THREE.Color(p.sunDisc) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = d.y >= 0.0 ? mix(uHorizon, uZenith, pow(d.y, 0.55)) : mix(uHorizon * 0.65, uGround, clamp(-d.y * 2.0, 0.0, 1.0));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(sd, 16.0) * 0.55 + smoothstep(0.99, 0.998, sd) * 2.2);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  envScene.add(sMesh);
  const rt = pmrem.fromScene(envScene, 0.04);
  sMesh.geometry.dispose();
  sMesh.material.dispose();
  return rt;
}
const envRTs = TIME_PRESETS.map((p) => bakeSkyEnv(p));
pmrem.dispose();

const skyUniforms = {
  uZenith: { value: new THREE.Color(0x1e73dc) },
  uHorizon: { value: new THREE.Color(0xcce8ff) },
  uSunDir: { value: new THREE.Vector3(-95, 138, -80).normalize() },
  uSunColor: { value: new THREE.Color(0xfff9e6) },
  uNight: { value: 0.0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(400, 24, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));
        float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, mix(14.0, 32.0, uNight)) * mix(0.45, 0.22, uNight) + smoothstep(0.9965, 0.9988, sd) * mix(1.0, 0.65, uNight));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

// Soft California Cumulus Clouds
const cloudGroup = new THREE.Group();
const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
const cloudSphere = new THREE.SphereGeometry(1, 9, 7);
const clouds = [];
for (let i = 0; i < 18; i++) {
  const c = new THREE.Group();
  const puffs = 4 + (i % 3);
  for (let p = 0; p < puffs; p++) {
    const m = new THREE.Mesh(cloudSphere, cloudMat);
    m.scale.set(10 + ((i * 5 + p * 7) % 12), 3.6 + ((i + p * 3) % 3), 8 + ((i * 3 + p * 5) % 9));
    m.position.set((p - puffs * 0.5) * 11, (p % 2) * 2.0, ((p * 5) % 7) - 3);
    c.add(m);
  }
  c.position.set(((i * 97) % 800) - 400, 148 + (i % 4) * 18, ((i * 151) % 800) - 400);
  cloudGroup.add(c);
  clouds.push({ group: c, speed: 1.8 + (i % 5) * 0.55 });
}
scene.add(cloudGroup);

const textures = createTextures(renderer);
const sfx = new SoundEngine();

// =========================================================================
// 3. GAME STATE (THEFT CITY v5.0 — 1ST-PERSON LOCKED)
// =========================================================================
const SPAWN_X = LANDMARKS.safehouse.x;
const SPAWN_Z = LANDMARKS.safehouse.z + 13.5;

const state = {
  started: false,
  exited: false,
  paused: false,
  time: 0,
  timeMode: 0,
  pointerLocked: false,
  settings: loadSettings(),
  cash: 1200, // Enough to immediately test buying guns, ammo, or vehicles!
  wanted: 0,
  wantedHeat: 0,
  wantedDecayTimer: 0,
  wantedReason: '',
  policeSpotted: false,
  bustedTimer: 0,
  trespassZone: null,
  trespassTimer: 0,
  trespassWarnBeep: 0,
  aimZoom: false,
  wastedTimer: 0,
  respawnDest: LANDMARKS.safehouse,
  respawnFee: 100,
  shake: 0,
  bloodFlash: 0,
  hitMarkerTimer: 0,
  hitHeadshot: false,
  speedLines: 0,
  mission: null,
  regionName: '시프트 시티 다운타운',
  regionSub: 'THEFT CITY, CA',
  promptText: '',
  wheelOpen: false,
  wheelCatIdx: 0,
  wheelSubIdx: [0, 0, 0, 0, 0, 0],
  wheelVecX: 0,
  wheelVecY: 0,
  weapons: createWeaponDefs(),
  player: {
    x: SPAWN_X, y: DOWNTOWN_Y + 0.1, z: SPAWN_Z,
    vx: 0, vy: 0, vz: 0,
    yaw: -2.20, pitch: -0.02, // Facing SE toward red Infernus GT, palm-lined downtown & ocean!
    vehLookYaw: 0, vehLookPitch: 0, vehLookIdle: 0,
    hp: 100, maxHp: 100, armor: 50, maxArmor: 100,
    hurtCd: 0, lastDamageTime: -10,
    speedBuff: 0, grenades: 5,
    onGround: true, inWater: false, crouched: false,
    eyeCurH: 1.66, landDip: 0, strafeRoll: 0,
    vehicle: null,
    weaponIdx: 2, // Start with M9 Liberty holstered/ready (safe until user clicks!)
    fireCd: 0, swingAnim: 0, punchSide: 0,
    recoilAnim: 0, equipAnim: 0, grenadeAnim: 0,
    minigunSpin: 0, reloadTimer: 0,
    walkPhase: 0, lastStepHalf: 0,
    swayX: 0, swayY: 0,
  },
};

function applyEnvMapToScene(tex, intensity) {
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && m.userData && m.userData.reflective) {
        const changed = m.envMap !== tex;
        m.envMap = tex;
        m.envMapIntensity = intensity;
        if (changed) m.needsUpdate = true;
      }
    }
  });
}

let world = null;

function applyGraphicsSettings() {
  const s = state.settings;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, s.resScale));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  // Shadows
  const shadEnabled = s.shadows !== 'off';
  renderer.shadowMap.enabled = shadEnabled;
  sunLight.castShadow = shadEnabled;
  const sz = s.shadows === 'high' ? 2048 : 1024;
  if (sunLight.shadow.mapSize.x !== sz) {
    sunLight.shadow.mapSize.set(sz, sz);
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
  }

  // Draw distance & fog
  const farMap = { near: 460, med: 740, far: 1040 };
  const fogMul = { near: 1.45, med: 1.0, far: 0.68 };
  camera.far = farMap[s.drawDist] || 740;
  camera.updateProjectionMatrix();
  const p = TIME_PRESETS[state.timeMode];
  if (scene.fog) scene.fog.density = p.fogDens * (fogMul[s.drawDist] || 1.0);

  // Reflections
  const refMul = { low: 0.22, med: 0.85, high: 1.32 }[s.reflections] ?? 0.85;
  applyEnvMapToScene(envRTs[state.timeMode].texture, p.envInt * refMul);

  // Detail density (trees/umbrellas/boulders)
  if (world) world.setDetailDensity(s.detailDensity === 'high');

  // Audio volume
  sfx.setVolume(s.volume);
}

function applyTimePreset(idx) {
  state.timeMode = idx;
  const p = TIME_PRESETS[idx];
  scene.background = new THREE.Color(p.horizon);
  scene.fog = new THREE.FogExp2(p.fog, p.fogDens);
  scene.environment = null;
  hemiLight.color.setHex(p.sky);
  hemiLight.groundColor.setHex(p.gnd);
  hemiLight.intensity = p.hemi;
  sunLight.color.setHex(p.sunCol);
  sunLight.intensity = p.sunInt;
  renderer.toneMappingExposure = p.exp;
  skyUniforms.uZenith.value.setHex(p.zenith);
  skyUniforms.uHorizon.value.setHex(p.horizon);
  skyUniforms.uSunDir.value.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
  skyUniforms.uSunColor.value.setHex(p.sunDisc);
  skyUniforms.uNight.value = idx === 2 ? 1.0 : 0.0;
  cloudMat.color.setHex(p.cloud);
  cloudMat.opacity = idx === 2 ? 0.36 : 0.85;
  applyGraphicsSettings();
}

// =========================================================================
// 4. BUILD CALIFORNIA ISLAND WORLD, VFX, ENTITIES, 1ST-PERSON WEAPON RIG & UI
// =========================================================================
let ui = null;

world = buildWorld(scene, textures, {
  onSafehouseRest: () => {
    state.player.hp = state.player.maxHp;
    state.player.armor = state.player.maxArmor;
    state.wanted = Math.max(0, state.wanted - 1);
    state.wantedHeat = state.wanted;
    sfx.cash();
    ui.toast('시프트 빌라에서 휴식! 체력·방어력 100% 회복', '#38bdf8');
  },
  onOpenGunShop: () => openShopUI('guns'),
  onOpenCarShop: () => openShopUI('vehicles'),
  onBankHeist: (bx, bz) => {
    state.cash += 1500;
    sfx.alarm();
    sfx.cash();
    raiseWanted(3.1, '중앙은행 금고 강도');
    for (const n of entities.npcs) {
      if (n.bankGuard && !n.dead) n.hostile = true;
    }
    triggerPanic(bx, bz, 36);
    ui.toast('중앙은행 금고 개방! +$1,500 (TCPD 경보 발령)', '#facc15');
  },
  onMartCola: () => {
    if (state.cash < 25) return ui.toast('현금 부족 ($25 필요)', '#f87171');
    state.cash -= 25;
    state.player.hp = state.player.maxHp;
    sfx.cash();
    ui.toast('캘리 콜라 구입! 체력 100% 회복', '#38bdf8');
  },
  onMartRob: (mx, mz) => {
    state.cash += 350;
    sfx.alarm();
    sfx.cash();
    raiseWanted(2.1, '24/7 서프 마트 강도');
    triggerPanic(mx, mz, 26);
    ui.toast('계산대 강탈! +$350 (경찰 출동)', '#fb923c');
  },
  onDinerBurger: () => {
    if (state.cash < 30) return ui.toast('현금 부족 ($30 필요)', '#f87171');
    state.cash -= 30;
    state.player.hp = state.player.maxHp;
    state.player.speedBuff = 20;
    sfx.cash();
    ui.toast('버거 샷 식사 완료! 20초 질주 부스트', '#f43f5e');
  },
});

const vfx = createVFXSystem(scene, textures, world);
const entities = createEntityManager(scene, textures, world);
entities.populateInitialCity();

// 1st-Person Weapon Viewmodel Rig (Mounted to Camera!)
const fpMount = new THREE.Group();
fpMount.position.set(0.28, -0.25, -0.46);
camera.add(fpMount);
const fpMeshes = [];
for (let i = 0; i < state.weapons.length; i++) {
  const wm = createWeaponMesh(i, textures, true);
  wm.rotation.y = Math.PI; // Flip +Z gun model so it points down camera -Z!
  wm.visible = i === state.player.weaponIdx;
  fpMount.add(wm);
  fpMeshes.push(wm);
}

// 1st-Person Vehicle Cockpit Rig (Dynamically created when entering any of the 11 vehicles!)
const cockpitAnchor = new THREE.Group();
scene.add(cockpitAnchor);
let activeCockpit = null;

function mountVehicleCockpit(v) {
  if (activeCockpit) { cockpitAnchor.remove(activeCockpit); activeCockpit = null; }
  if (!v) return;
  activeCockpit = createCockpitMesh(v.typeKey, v.visual.paintMat.color.getHex());
  cockpitAnchor.add(activeCockpit);
  applyGraphicsSettings(); // Ensure reflective materials on cockpit get envMap
}

// Mission Target Beacon
const missionRing = new THREE.Mesh(
  new THREE.CylinderGeometry(2.6, 2.6, 20, 18, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
);
missionRing.visible = false;
scene.add(missionRing);

applyTimePreset(0);

// =========================================================================
// 5. CORE HELPERS (WEAPONS, SHOP, WANTED, MISSIONS, DAMAGE & EXPLOSIONS)
// =========================================================================
function selectWeapon(idx) {
  const w = state.weapons[idx];
  if (!w || !w.owned) return;
  if (state.player.weaponIdx === idx) return;
  state.player.weaponIdx = idx;
  state.player.reloadTimer = 0;
  state.player.equipAnim = 1.0;
  state.player.minigunSpin = 0;
  for (let i = 0; i < fpMeshes.length; i++) fpMeshes[i].visible = (i === idx);
  // Sync category's remembered weapon
  const catIdx = WEAPON_CATEGORIES.findIndex((c) => c.weapons.includes(idx));
  if (catIdx >= 0) {
    state.wheelCatIdx = catIdx;
    state.wheelSubIdx[catIdx] = WEAPON_CATEGORIES[catIdx].weapons.indexOf(idx);
  }
  sfx.uiClick();
}

function exitLock() {
  if (document.pointerLockElement) {
    try { document.exitPointerLock(); } catch (_) {}
  }
}

function requestLock() {
  if (state.wheelOpen || !state.started || state.paused || state.exited || ui.isModalOpen()) return;
  if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }
}

function openShopUI(tab = 'guns') {
  exitLock();
  state.wheelOpen = false;
  ui.setWheelOpen(false);
  ui.openShop(tab);
}

function triggerPanic(cx, cz, radius) {
  for (const n of entities.npcs) {
    if (!n.dead && !n.isCop && !n.bankGuard && !n.zoneId && !n.stationary && dist2D(n.x, n.z, cx, cz) < radius) {
      n.panicTimer = 9.0;
    }
  }
}

function raiseWanted(minLevel, reason) {
  state.wantedHeat = Math.min(5, Math.max(state.wantedHeat, minLevel));
  const next = Math.min(5, Math.floor(state.wantedHeat));
  if (next > state.wanted) {
    state.wanted = next;
    sfx.alarm();
    ui.toast(`경찰 수배 ★${state.wanted} — ${reason}`, '#f87171');
  }
  state.wantedReason = reason;
  state.wantedDecayTimer = 26;
  state.policeSpotted = true;
}

function startMission() {
  const spots = [
    { x: LANDMARKS.marina.x - 10, z: LANDMARKS.marina.z - 8, label: '산타 크루즈 마리나 배송', reward: 420 },
    { x: LANDMARKS.summit.x + 2,  z: LANDMARKS.summit.z + 2, label: '마운트 시프트 정상 등반 배송', reward: 750 },
    { x: LANDMARKS.diner.x,       z: LANDMARKS.diner.z + 18, label: '버거 샷 특급 배달', reward: 320 },
    { x: 16,                      z: 242,                    label: '오션 비치 관람차 부두 배송', reward: 380 },
    { x: LANDMARKS.signHill.x,    z: LANDMARKS.signHill.z + 18, label: '바인우드 힐 사인 전달', reward: 560 },
  ];
  const pick = spots[Math.floor(Math.random() * spots.length)];
  const gy = world.getGroundHeight(pick.x, pick.z, 20);
  state.mission = { ...pick, timer: 68 };
  missionRing.position.set(pick.x, gy + 10, pick.z);
  missionRing.visible = true;
  ui.toast(`미션 시작: ${pick.label} (보상 $${pick.reward})`, '#4ade80');
}

function damagePlayer(amount, label = '') {
  const p = state.player;
  if (state.wastedTimer > 0 || p.hurtCd > 0) return;
  p.hurtCd = 0.28;
  p.lastDamageTime = state.time;
  let rem = amount;
  if (p.armor > 0) {
    const abs = Math.min(p.armor, rem * 0.68);
    p.armor = Math.max(0, p.armor - abs);
    rem -= abs;
  }
  p.hp = Math.max(0, p.hp - rem);
  state.bloodFlash = Math.min(1.0, state.bloodFlash + 0.55);
  state.shake = Math.min(0.65, state.shake + 0.24);
  if (p.hp <= 0) triggerWasted(false, label || '치명상');
}

function triggerWasted(busted = false, reason = '') {
  if (state.wastedTimer > 0) return;
  state.wastedTimer = 3.2;
  state.bustedTimer = 0;
  state.wheelOpen = false;
  ui.setWheelOpen(false);
  if (state.player.vehicle) exitVehicle(true);
  state.respawnFee = Math.min(state.cash, 100);
  state.cash = Math.max(0, state.cash - state.respawnFee);
  state.respawnDest = busted ? LANDMARKS.policeHQ : LANDMARKS.hospital;
  ui.showWasted(
    busted ? 'BUSTED' : 'WASTED',
    busted
      ? `TCPD 경찰에 체포되었습니다 · 보석금 -$${state.respawnFee}`
      : `${reason || '세인트 베이 병원으로 긴급 이송'} · 치료비 -$${state.respawnFee}`,
    busted ? '#60a5fa' : '#f43f5e'
  );
  sfx.explosion();
}

function finishRespawn() {
  const p = state.player;
  const dest = state.respawnDest || LANDMARKS.hospital;
  const rx = dest.x, rz = dest.z + 18;
  const ry = world.getGroundHeight(rx, rz, 20) + 0.1;
  p.x = rx; p.y = ry; p.z = rz;
  p.vx = p.vy = p.vz = 0;
  p.hp = p.maxHp;
  p.armor = Math.max(p.armor, 40);
  p.hurtCd = 2.0;
  p.crouched = false;
  state.wanted = 0;
  state.wantedHeat = 0;
  state.policeSpotted = false;
  state.trespassZone = null;
  state.trespassTimer = 0;
  // Reset zone guards to peaceful alert state upon respawn!
  for (const n of entities.npcs) {
    if (n.zoneId || n.bankGuard) n.hostile = false;
  }
  entities.clearChopper();
  entities.clearRoadblocks();
  world.resetVault();
  ui.hideWasted();
}

function triggerExplosion(cx, cy, cz, radius, force) {
  sfx.explosion();
  vfx.spawnExplosionVisual(cx, cy, cz, radius);
  state.shake = Math.min(1.0, state.shake + 0.75);
  flashLight.position.set(cx, cy + 2.5, cz);
  flashLight.intensity = 10;
  triggerPanic(cx, cz, 44);

  for (const n of entities.npcs) {
    if (n.dead) continue;
    const d = dist2D(n.x, n.z, cx, cz);
    if (d < radius) {
      const k = 1 - d / radius;
      const a = Math.atan2(n.x - cx, n.z - cz);
      entities.ragdollNPC(n, Math.sin(a) * force * k, 11 * k, Math.cos(a) * force * k, 200 * k);
      vfx.spawnBloodBurst(n.x, n.y, n.z, Math.sin(a), Math.cos(a), 1.4);
      if (n.isCop || n.isMilitary) raiseWanted(3.2, '경찰·군 병력 공격');
      else raiseWanted(2.1, '도심 폭발 테러');
    }
  }
  for (const v of entities.vehicles) {
    if (v.dead) continue;
    const d = dist2D(v.x, v.z, cx, cz);
    if (d < radius) {
      const k = 1 - d / radius;
      const a = Math.atan2(v.x - cx, v.z - cz);
      v.vx += Math.sin(a) * force * k * 0.55;
      v.vz += Math.cos(a) * force * k * 0.55;
      v.vy += 6.5 * k;
      v.hp -= 240 * k;
      if (v.hp <= 0 && !v.burning) { v.burning = true; v.burnTimer = 2.0; }
    }
  }
  const pd = dist2D(state.player.x, state.player.z, cx, cz);
  if (pd < radius * 0.78) {
    const k = 1 - pd / (radius * 0.78);
    damagePlayer(42 * k, '폭발 충격');
  }
}

// =========================================================================
// 6. ENTER / EXIT VEHICLES + SOLID OBB SEPARATION
// =========================================================================
let lastInteractTs = 0;

function enterVehicle(v) {
  const p = state.player;
  p.vehicle = v;
  p.vehLookYaw = 0;
  p.vehLookPitch = 0;
  p.vehLookIdle = 0;
  p.crouched = false;
  p.inWater = false;
  v.visual.root.visible = false; // Replace exterior shell with crisp 1st-person cockpit!
  mountVehicleCockpit(v);
  fpMount.visible = false;

  if (v.isAi) {
    v.isAi = false;
    v.owned = true;
    raiseWanted(v.spec.isPolice ? 2.1 : 1.2, v.spec.isPolice ? '경찰차 탈취' : '차량 절도');
  }
  sfx.horn();
  ui.toast(`${v.spec.label} 탑승 · [F/E] 하차 · [Shift] 부스트`, '#38bdf8');
}

function exitVehicle(forced = false) {
  const p = state.player;
  const v = p.vehicle;
  if (!v) return;
  v.visual.root.visible = true;
  mountVehicleCockpit(null);
  fpMount.visible = true;
  p.vehicle = null;
  p.yaw = v.yaw + Math.PI;
  p.pitch = 0;

  // Find clean side exit point on left/right of vehicle
  const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
  const sideDist = v.spec.w * 0.5 + 1.35;
  const exits = [
    [v.x - cosY * sideDist, v.z + sinY * sideDist],
    [v.x + cosY * sideDist, v.z - sinY * sideDist],
    [v.x - sinY * (v.spec.l * 0.65), v.z - cosY * (v.spec.l * 0.65)],
  ];
  let ex = exits[0][0], ez = exits[0][1];
  for (const [tx, tz] of exits) {
    const gy = world.getGroundHeight(tx, tz, v.y + 2);
    if (!world.isPointBlocked(tx, tz, 0.6, gy + 0.5)) { ex = tx; ez = tz; break; }
  }
  const gy = world.getGroundHeight(ex, ez, v.y + 2);
  p.x = ex;
  p.z = ez;
  p.y = Math.max(OCEAN_Y - 0.35, gy + 0.1);
  p.vx = forced ? 0 : v.vx * 0.25;
  p.vz = forced ? 0 : v.vz * 0.25;
  p.vy = 0;
}

function resolvePlayerVsVehicles(p) {
  if (p.vehicle) return;
  const pr = 0.56;
  for (const v of entities.vehicles) {
    if (v.dead) continue;
    const dx = p.x - v.x, dz = p.z - v.z;
    if (dx * dx + dz * dz > 24) continue;
    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const localX = dx * cosY - dz * sinY;
    const localZ = dx * sinY + dz * cosY;
    const hw = v.spec.w * 0.5 + pr;
    const hl = v.spec.l * 0.5 + pr;
    if (Math.abs(localX) < hw && Math.abs(localZ) < hl && p.y < v.y + v.spec.h + 0.3) {
      const penX = hw - Math.abs(localX);
      const penZ = hl - Math.abs(localZ);
      let nx = 0, nz = 0, push = 0;
      if (penX < penZ) {
        const s = localX >= 0 ? 1 : -1;
        nx = s * cosY; nz = -s * sinY; push = penX + 0.03;
      } else {
        const s = localZ >= 0 ? 1 : -1;
        nx = s * sinY; nz = s * cosY; push = penZ + 0.03;
      }
      p.x += nx * push;
      p.z += nz * push;
      const spd = Math.abs(v.speed);
      if (spd > 9 && v.isAi) {
        damagePlayer(Math.min(28, spd * 1.1), '차량 충돌');
        p.vx += nx * spd * 0.5; p.vz += nz * spd * 0.5;
      }
    }
  }
}

function tryInteractOrVehicle() {
  const now = Date.now();
  if (now - lastInteractTs < 420) return;
  lastInteractTs = now;

  const p = state.player;
  if (state.wastedTimer > 0) return;

  if (p.vehicle) {
    exitVehicle(false);
    return;
  }

  // 1. Check world interactables (Shops, Bank, Mart, Diner, Safehouse)
  for (const it of world.interactables) {
    if (dist2D(p.x, p.z, it.x, it.z) <= it.radius) {
      if (it.cooldown > 0) {
        ui.toast(`잠시 후 다시 이용 가능 (${Math.ceil(it.cooldown)}초)`, '#94a3b8');
        return;
      }
      it.action();
      if (it.id === 'bank_heist') it.cooldown = 35;
      if (it.id === 'mart_rob') it.cooldown = 20;
      return;
    }
  }

  // 2. Check nearest drivable vehicle (incl. boats from dock/water!)
  let bestV = null, bestD = 5.4;
  for (const v of entities.vehicles) {
    if (v.dead) continue;
    const d = dist2D(p.x, p.z, v.x, v.z);
    const lim = v.spec.isBoat ? 6.4 : 4.8;
    if (d < lim && d < bestD) { bestD = d; bestV = v; }
  }
  if (bestV) enterVehicle(bestV);
}

// =========================================================================
// 7. 15-WEAPON COMBAT & HEADSHOT / TORSO / LIMB HIT DETECTION
// =========================================================================
const rayOrigin = new THREE.Vector3();
const rayDir = new THREE.Vector3();
const camForward = new THREE.Vector3();
const camRight = new THREE.Vector3();

function startReload() {
  const p = state.player;
  const w = state.weapons[p.weaponIdx];
  if (!w || w.magSize <= 0 || p.reloadTimer > 0) return;
  if (w.mag >= w.magSize || w.reserve <= 0) return;
  p.reloadTimer = w.reload;
  sfx.reload();
}

function fireCurrentWeapon() {
  const p = state.player;
  if (p.vehicle || state.wastedTimer > 0 || p.fireCd > 0 || p.reloadTimer > 0) return;
  const w = state.weapons[p.weaponIdx];
  if (!w || !w.owned) return;

  // Minigun requires brief barrel spin-up before bullets fly!
  if (w.minigun && p.minigunSpin < 0.72) return;

  if (w.magSize > 0) {
    if (w.mag <= 0) {
      if (w.reserve > 0) startReload();
      else ui.toast('탄약 부족! [B] 총포상에서 보충하세요', '#f87171');
      return;
    }
    w.mag--;
  }

  p.fireCd = w.cd;
  p.recoilAnim = 1.0;
  if (w.type === 'melee') {
    p.swingAnim = 1.0;
    p.punchSide = 1 - p.punchSide;
  } else if (w.id === 8 || w.id === 9) {
    p.swingAnim = 1.0; // Pump action rack!
  }

  sfx.playWeapon(w.sfx);

  // Camera recoil kick + muzzle flash
  p.pitch = clamp(p.pitch + w.recoil * 0.055 * (state.aimZoom ? 0.65 : 1.0), -1.38, 1.38);
  p.yaw += (Math.random() - 0.5) * w.recoil * 0.022;
  state.shake = Math.min(0.65, state.shake + w.recoil * 0.16);

  camera.getWorldPosition(rayOrigin);
  camera.getWorldDirection(camForward);
  camRight.crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();

  const fpWep = fpMeshes[p.weaponIdx];
  if (w.type !== 'melee' && fpWep && fpWep.userData.flash) {
    fpWep.userData.flash.visible = true;
    fpWep.userData.flash.material.rotation = Math.random() * Math.PI * 2;
    setTimeout(() => { if (fpWep.userData.flash) fpWep.userData.flash.visible = false; }, 45);
    if (!w.silenced) {
      flashLight.position.copy(rayOrigin).addScaledVector(camForward, 1.0);
      flashLight.intensity = w.id >= 13 ? 7.0 : 4.2;
    }
    if (w.type === 'bullet' && Math.random() < 0.85) {
      vfx.spawnShellCasing(
        rayOrigin.x + camRight.x * 0.25, rayOrigin.y - 0.16, rayOrigin.z + camRight.z * 0.25,
        camRight.x, camRight.z
      );
    }
  }

  // Loud shots alert nearby civilians/cops (silenced VIP pistol stays quiet!)
  if (w.type !== 'melee' && !w.silenced) {
    triggerPanic(p.x, p.z, 26);
    for (const n of entities.npcs) {
      if (!n.dead && n.isCop && dist2D(n.x, n.z, p.x, p.z) < 26) {
        raiseWanted(1.2, '도심 총기 발포');
        break;
      }
    }
  }

  // 1) MELEE (스트리트 피스트 / 캘리 슬러거 배트)
  if (w.type === 'melee') {
    let hitAny = false;
    for (const n of entities.npcs) {
      if (n.dead) continue;
      const dx = n.x - p.x, dz = n.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < w.range && (dx * camForward.x + dz * camForward.z) / (d || 1) > 0.35) {
        hitAny = true;
        entities.ragdollNPC(n, camForward.x * w.force, 5.2, camForward.z * w.force, w.dmg);
        vfx.spawnBloodBurst(n.x, n.y, n.z, camForward.x, camForward.z, 1.0);
        handleNpcAttacked(n, w.silenced);
      }
    }
    if (hitAny) {
      state.hitMarkerTimer = 0.18;
      state.hitHeadshot = false;
      sfx.hitTick(false);
    }
    return;
  }

  // 2) ROCKET LAUNCHER (RPG-7 디스트로이어)
  if (w.type === 'rocket') {
    const sx = rayOrigin.x + camForward.x * 1.1 + camRight.x * 0.16;
    const sy = rayOrigin.y + camForward.y * 1.1 - 0.12;
    const sz = rayOrigin.z + camForward.z * 1.1 + camRight.z * 0.16;
    vfx.spawnRocket(sx, sy, sz, camForward.x * 58, camForward.y * 58, camForward.z * 58, w.dmg, w.force);
    return;
  }

  // 3) HITSCAN BULLETS & SHOTGUN PELLETS (Head / Torso / Limb Hitboxes!)
  const pellets = w.pellets || 1;
  const spread = (w.spread || 0.015) * (state.aimZoom ? 0.38 : 1.0);
  const muzzleX = rayOrigin.x + camRight.x * 0.22 + camForward.x * 0.55;
  const muzzleY = rayOrigin.y - 0.14 + camForward.y * 0.55;
  const muzzleZ = rayOrigin.z + camRight.z * 0.22 + camForward.z * 0.55;

  let hitSomething = false;
  let anyHeadshot = false;

  for (let pi = 0; pi < pellets; pi++) {
    rayDir.copy(camForward);
    rayDir.x += (Math.random() - 0.5) * spread * 2;
    rayDir.y += (Math.random() - 0.5) * spread * 2;
    rayDir.z += (Math.random() - 0.5) * spread * 2;
    rayDir.normalize();

    let bestT = world.raycastWorld(rayOrigin.x, rayOrigin.y, rayOrigin.z, rayDir.x, rayDir.y, rayDir.z, w.range);
    let hitType = bestT < w.range ? 'wall' : 'none';
    let hitNpc = null;
    let hitZone = 'torso';
    let hitVeh = null;

    // Check Terrain hit (march coarse steps if pointing downward)
    if (rayDir.y < -0.02) {
      for (let t = 2; t < Math.min(bestT, w.range); t += 2.2) {
        const tx = rayOrigin.x + rayDir.x * t;
        const ty = rayOrigin.y + rayDir.y * t;
        const tz = rayOrigin.z + rayDir.z * t;
        const gh = Math.max(OCEAN_Y, getTerrainHeight(tx, tz));
        if (ty <= gh) { bestT = t; hitType = gh <= OCEAN_Y + 0.08 ? 'water' : 'ground'; break; }
      }
    }

    // Check NPC Hitboxes (Head vs Torso vs Legs)
    for (const n of entities.npcs) {
      if (n.dead) continue;
      const ocx = n.x - rayOrigin.x, ocz = n.z - rayOrigin.z;
      const t = ocx * rayDir.x + (n.y + 1.05 - rayOrigin.y) * rayDir.y + ocz * rayDir.z;
      if (t < 0.4 || t >= bestT) continue;
      const hx = rayOrigin.x + rayDir.x * t;
      const hy = rayOrigin.y + rayDir.y * t;
      const hz = rayOrigin.z + rayDir.z * t;
      const horizD = Math.hypot(hx - n.x, hz - n.z);

      if (hy >= n.y + 1.46 && hy <= n.y + 2.04 && horizD < 0.36) {
        bestT = t; hitType = 'npc'; hitNpc = n; hitZone = 'head';
      } else if (hy >= n.y + 0.72 && hy < n.y + 1.46 && horizD < 0.50) {
        bestT = t; hitType = 'npc'; hitNpc = n; hitZone = 'torso';
      } else if (hy >= n.y - 0.05 && hy < n.y + 0.72 && horizD < 0.42) {
        bestT = t; hitType = 'npc'; hitNpc = n; hitZone = 'limb';
      }
    }

    // Check Vehicle Hitboxes
    for (const v of entities.vehicles) {
      if (v.dead) continue;
      const t = (v.x - rayOrigin.x) * rayDir.x + (v.y + 0.9 - rayOrigin.y) * rayDir.y + (v.z - rayOrigin.z) * rayDir.z;
      if (t < 0.8 || t >= bestT) continue;
      const hx = rayOrigin.x + rayDir.x * t;
      const hy = rayOrigin.y + rayDir.y * t;
      const hz = rayOrigin.z + rayDir.z * t;
      if (Math.hypot(hx - v.x, hz - v.z) < Math.max(v.spec.w, v.spec.l) * 0.46 && hy >= v.y && hy <= v.y + v.spec.h + 0.3) {
        bestT = t; hitType = 'veh'; hitVeh = v;
      }
    }

    // Check Police Chopper
    const ch = entities.getChopper();
    if (ch && !ch.crashing) {
      const t = (ch.x - rayOrigin.x) * rayDir.x + (ch.y - rayOrigin.y) * rayDir.y + (ch.z - rayOrigin.z) * rayDir.z;
      if (t > 2 && t < bestT) {
        const hx = rayOrigin.x + rayDir.x * t, hy = rayOrigin.y + rayDir.y * t, hz = rayOrigin.z + rayDir.z * t;
        if (Math.hypot(hx - ch.x, hy - ch.y, hz - ch.z) < 3.6) {
          bestT = t; hitType = 'chopper';
        }
      }
    }

    const endX = rayOrigin.x + rayDir.x * bestT;
    const endY = rayOrigin.y + rayDir.y * bestT;
    const endZ = rayOrigin.z + rayDir.z * bestT;
    if (!w.silenced || Math.random() < 0.35) {
      vfx.spawnTracer(muzzleX, muzzleY, muzzleZ, endX, endY, endZ, w.silenced ? 0xbae6fd : 0xffe57f);
    }

    if (hitType === 'npc' && hitNpc) {
      hitSomething = true;
      const mult = hitZone === 'head' ? 2.25 : hitZone === 'limb' ? 0.68 : 1.0;
      if (hitZone === 'head') anyHeadshot = true;
      entities.ragdollNPC(hitNpc, rayDir.x * w.force * 0.6, 2.2, rayDir.z * w.force * 0.6, w.dmg * mult);
      vfx.spawnBloodBurst(endX, hitNpc.y, endZ, rayDir.x, rayDir.z, hitZone === 'head' ? 1.55 : 0.9);
      handleNpcAttacked(hitNpc, w.silenced);
    } else if (hitType === 'veh' && hitVeh) {
      hitSomething = true;
      hitVeh.hp -= w.dmg * 0.85;
      vfx.spawnSparks(endX, endY, endZ, 6, false);
      if (hitVeh.hp <= 0 && !hitVeh.burning) {
        hitVeh.burning = true;
        hitVeh.burnTimer = 2.5;
        ui.toast(`${hitVeh.spec.label} 엔진 화재! 폭발 주의`, '#fb923c');
      }
      if (hitVeh.spec.isPolice) raiseWanted(1.5, '경찰 차량 파손');
    } else if (hitType === 'chopper' && ch) {
      hitSomething = true;
      ch.hp -= w.dmg;
      vfx.spawnSparks(endX, endY, endZ, 8, false);
      if (ch.hp <= 0 && !ch.crashing) {
        ch.crashing = true;
        state.cash += 500;
        ui.toast('경찰 헬기 격추! +$500', '#facc15');
      }
    } else if (hitType === 'water') {
      vfx.spawnSparks(endX, OCEAN_Y + 0.1, endZ, 6, true);
    } else if (hitType === 'wall' || hitType === 'ground') {
      vfx.spawnConcreteDust(endX, endY, endZ);
    }
  }

  if (hitSomething) {
    state.hitMarkerTimer = 0.20;
    state.hitHeadshot = anyHeadshot;
    sfx.hitTick(anyHeadshot);
  }
}

function handleNpcAttacked(n, silenced) {
  n.provoked = true;
  if (n.zoneId) {
    // Attacking any zone guard alerts their squad immediately!
    for (const ally of entities.npcs) {
      if (ally.zoneId === n.zoneId && !ally.dead) ally.hostile = true;
    }
    const rz = RESTRICTED_ZONES.find((z) => z.id === n.zoneId);
    if (rz && !silenced) raiseWanted(rz.wantedTier, `${rz.name} 무장 충돌`);
  } else if (n.bankGuard) {
    n.hostile = true;
    raiseWanted(2.1, '은행 경비원 공격');
  } else if (n.isCop) {
    n.hostile = true;
    raiseWanted(Math.max(2.1, state.wanted + 0.8), '경찰관 공격');
  } else {
    // Civilian attacked — silenced kills far from cops stay quiet!
    const copNear = entities.npcs.some((c) => c.isCop && !c.dead && dist2D(c.x, c.z, n.x, n.z) < (silenced ? 16 : 55));
    if (copNear || !silenced) {
      raiseWanted(n.dead ? 1.5 : 1.1, n.dead ? '시민 살해' : '시민 폭행');
    }
  }
}

function throwGrenade() {
  const p = state.player;
  if (p.vehicle || state.wastedTimer > 0) return;
  if (p.grenades <= 0) return ui.toast('수류탄 없음! [B] 총포상에서 구매하세요', '#f87171');
  p.grenades--;
  p.grenadeAnim = 1.0;
  camera.getWorldPosition(rayOrigin);
  camera.getWorldDirection(camForward);
  vfx.spawnGrenade(
    rayOrigin.x + camForward.x * 0.9, rayOrigin.y - 0.1, rayOrigin.z + camForward.z * 0.9,
    camForward.x * 20, camForward.y * 20 + 6.5, camForward.z * 20
  );
  sfx.uiClick();
}

// =========================================================================
// 8. INPUT CONTROLLER (GTA FPS + SIMULTANEOUS MOVE & LOOK + RADIAL WHEEL)
// =========================================================================
const keys = {};
let mouseDownL = false;
let mouseDownR = false;
let lastMouseX = null;
let lastMouseY = null;
let justLockedUntil = 0;

function applyLookDelta(dx, dy) {
  const p = state.player;
  const mul = 0.0024 * state.settings.sens * (state.aimZoom ? 0.52 : 1.0);
  if (p.vehicle) {
    p.vehLookYaw = clamp(p.vehLookYaw - dx * mul, -1.75, 1.75);
    p.vehLookPitch = clamp(p.vehLookPitch - dy * mul, -0.45, 0.55);
    p.vehLookIdle = 0;
  } else {
    p.yaw -= dx * mul;
    p.pitch = clamp(p.pitch - dy * mul, -1.38, 1.38);
    p.swayX = clamp(p.swayX - dx * 0.00055, -0.045, 0.045);
    p.swayY = clamp(p.swayY + dy * 0.00055, -0.04, 0.04);
  }
}

function updateWheelSelectionFromVector(vx, vy) {
  if (Math.hypot(vx, vy) < 16) return;
  // Angle where 0 = top (-Y), clockwise around 6 sectors (each 60 deg)
  let ang = Math.atan2(vx, -vy);
  if (ang < 0) ang += Math.PI * 2;
  const idx = Math.floor(((ang + Math.PI / 6) % (Math.PI * 2)) / (Math.PI / 3)) % 6;
  if (idx !== state.wheelCatIdx) {
    state.wheelCatIdx = idx;
    sfx.wheelTick();
    ui.setWheelOpen(true, state.wheelCatIdx, state.wheelSubIdx);
  }
}

function cycleWheelSubWeapon(dir) {
  const cat = WEAPON_CATEGORIES[state.wheelCatIdx];
  if (!cat) return;
  const ownedIndices = cat.weapons.map((wid, i) => (state.weapons[wid].owned ? i : -1)).filter((i) => i >= 0);
  if (!ownedIndices.length) return;
  const cur = state.wheelSubIdx[state.wheelCatIdx];
  let pos = ownedIndices.indexOf(cur);
  if (pos < 0) pos = 0;
  pos = (pos + dir + ownedIndices.length) % ownedIndices.length;
  state.wheelSubIdx[state.wheelCatIdx] = ownedIndices[pos];
  sfx.wheelTick();
  ui.setWheelOpen(true, state.wheelCatIdx, state.wheelSubIdx);
}

function confirmWheelSelection() {
  const cat = WEAPON_CATEGORIES[state.wheelCatIdx];
  if (cat) {
    let wid = cat.weapons[state.wheelSubIdx[state.wheelCatIdx]];
    if (!state.weapons[wid]?.owned) {
      wid = cat.weapons.find((id) => state.weapons[id].owned);
    }
    if (wid !== undefined && state.weapons[wid]?.owned) selectWeapon(wid);
  }
  state.wheelOpen = false;
  ui.setWheelOpen(false);
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  state.pointerLocked = locked;
  if (locked) justLockedUntil = performance.now() + 240;
  lastMouseX = null;
  lastMouseY = null;
});

window.addEventListener('keydown', (e) => {
  if (!state.started || state.exited) return;

  // Allow ESC to toggle Pause / close open modals cleanly
  if (e.code === 'Escape') {
    if (ui.isModalOpen()) {
      ui.closeAllModals();
      state.paused = false;
    } else if (state.wheelOpen) {
      state.wheelOpen = false;
      ui.setWheelOpen(false);
    } else {
      exitLock();
      state.paused = true;
      ui.openPause();
    }
    return;
  }

  // Tab opens GTA V Radial Weapon Wheel (hold to choose, release to equip!)
  if (e.code === 'Tab') {
    e.preventDefault();
    if (ui.isModalOpen() || state.paused || state.player.vehicle) return;
    if (!state.wheelOpen) {
      state.wheelOpen = true;
      state.wheelVecX = 0;
      state.wheelVecY = 0;
      mouseDownL = false;
      mouseDownR = false;
      ui.setWheelOpen(true, state.wheelCatIdx, state.wheelSubIdx);
    }
    return;
  }

  if (state.wheelOpen) {
    if (e.code === 'KeyQ' || e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); cycleWheelSubWeapon(-1); }
    if (e.code === 'KeyE' || e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); cycleWheelSubWeapon(1); }
    return;
  }

  if (ui.isModalOpen() || state.paused) {
    if (e.code === 'KeyB' || e.code === 'KeyP') {
      ui.closeAllModals();
      state.paused = false;
    }
    return;
  }

  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;

  if (e.repeat) return;
  if (e.code === 'KeyF' || e.code === 'KeyE') tryInteractOrVehicle();
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'KeyG') throwGrenade();
  else if (e.code === 'KeyC' && !state.player.vehicle) state.player.crouched = !state.player.crouched;
  else if (e.code === 'KeyB' || e.code === 'KeyP') openShopUI('guns');
  else if (e.code === 'KeyH' && state.player.vehicle) {
    sfx.horn();
    if (state.player.vehicle.spec.isPolice) state.player.vehicle.sirenOn = !state.player.vehicle.sirenOn;
  } else if (e.code >= 'Digit1' && e.code <= 'Digit6') {
    // Quick category select/cycle (1=근접, 2=권총, 3=SMG, 4=산탄총, 5=소총, 6=중화기)
    const cIdx = parseInt(e.code[5], 10) - 1;
    const cat = WEAPON_CATEGORIES[cIdx];
    const owned = cat.weapons.filter((id) => state.weapons[id].owned);
    if (!owned.length) return ui.toast(`${cat.label} 무기 미보유 — [B] 총포상에서 구매하세요`, '#fbbf24');
    const curPos = owned.indexOf(state.player.weaponIdx);
    selectWeapon(owned[(curPos + 1) % owned.length]);
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Tab' && state.wheelOpen) {
    e.preventDefault();
    confirmWheelSelection();
  }
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  mouseDownL = false;
  mouseDownR = false;
});

window.addEventListener('mousemove', (e) => {
  if (!state.started || state.paused || state.exited || ui.isModalOpen()) return;

  if (state.wheelOpen) {
    if (state.pointerLocked) {
      state.wheelVecX = clamp(state.wheelVecX + e.movementX, -120, 120);
      state.wheelVecY = clamp(state.wheelVecY + e.movementY, -120, 120);
      updateWheelSelectionFromVector(state.wheelVecX, state.wheelVecY);
    } else {
      updateWheelSelectionFromVector(e.clientX - window.innerWidth * 0.5, e.clientY - window.innerHeight * 0.5);
    }
    return;
  }

  if (state.pointerLocked) {
    applyLookDelta(e.movementX, e.movementY);
  } else if (state.settings.lookMode === 'auto' || mouseDownR || (mouseDownL && state.player.vehicle)) {
    if (lastMouseX !== null) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      if (Math.abs(dx) < 120 && Math.abs(dy) < 120) applyLookDelta(dx, dy);
    }
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  } else {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (!state.started || state.paused || state.exited || ui.isModalOpen()) return;
  sfx.init();
  if (state.wheelOpen) {
    if (e.button === 0) confirmWheelSelection();
    return;
  }
  if (e.button === 0) {
    if (!state.pointerLocked) {
      requestLock();
      // If we are in 'auto' look mode, still let left click fire immediately; if lock mode, skip first lock click
      if (state.settings.lookMode === 'lock') return;
    }
    if (performance.now() < justLockedUntil) return;
    mouseDownL = true;
    fireCurrentWeapon();
  } else if (e.button === 2) {
    mouseDownR = true;
    state.aimZoom = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDownL = false;
  if (e.button === 2) { mouseDownR = false; state.aimZoom = false; }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('wheel', (e) => {
  if (!state.started || state.paused || state.exited || ui.isModalOpen()) return;
  const dir = e.deltaY > 0 ? 1 : -1;
  if (state.wheelOpen) {
    cycleWheelSubWeapon(dir);
    return;
  }
  if (state.player.vehicle) return;
  const owned = state.weapons.filter((w) => w.owned).map((w) => w.id);
  const idx = owned.indexOf(state.player.weaponIdx);
  if (owned.length > 1) selectWeapon(owned[(idx + dir + owned.length) % owned.length]);
}, { passive: true });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// =========================================================================
// 9. CREATE UI & WIRE SHOP / SETTINGS / TITLE SCREEN CALLBACKS
// =========================================================================
ui = createUI(state, {
  onStart: () => {
    sfx.init();
    state.started = true;
    state.exited = false;
    state.paused = false;
    requestLock();
    ui.showDistrictBanner('시프트 시티 다운타운', 'THEFT CITY, CALIFORNIA');
  },
  onExitGame: () => {
    exitLock();
    state.started = false;
    state.paused = false;
    state.exited = true;
    ui.openExit();
  },
  onResumeGame: () => {
    state.paused = false;
    ui.closeAllModals();
    requestLock();
  },
  onApplySettings: (partial) => {
    Object.assign(state.settings, partial);
    saveSettings(state.settings);
    applyGraphicsSettings();
  },
  onResetSettings: () => {
    state.settings = { ...DEFAULT_SETTINGS };
    saveSettings(state.settings);
    applyGraphicsSettings();
  },
  onSelectWeapon: (idx) => selectWeapon(idx),
  onWheelHoverCat: (cIdx) => {
    if (cIdx !== state.wheelCatIdx) {
      state.wheelCatIdx = cIdx;
      sfx.wheelTick();
      ui.setWheelOpen(true, state.wheelCatIdx, state.wheelSubIdx);
    }
  },
  onWheelCycleSub: (dir) => cycleWheelSubWeapon(dir),
  onWheelConfirm: () => confirmWheelSelection(),
  onBuyWeapon: (idx) => {
    const w = state.weapons[idx];
    if (!w) return;
    if (w.owned) {
      selectWeapon(idx);
      ui.toast(`${w.name} 장착!`, '#4ade80');
      return;
    }
    if (state.cash < w.price) return ui.toast(`현금 부족 ($${w.price.toLocaleString()} 필요)`, '#f87171');
    state.cash -= w.price;
    w.owned = true;
    w.mag = w.magSize;
    w.reserve = w.maxRes;
    selectWeapon(idx);
    sfx.cash();
    ui.toast(`${w.name} 구매 및 장착 완료!`, '#4ade80');
  },
  onBuyAmmo: () => {
    if (state.cash < 60) return ui.toast('현금 부족 ($60 필요)', '#f87171');
    state.cash -= 60;
    for (const w of state.weapons) {
      if (w.owned && w.magSize > 0) { w.mag = w.magSize; w.reserve = w.maxRes; }
    }
    sfx.cash();
    ui.toast('보유 중인 모든 총기 탄약 100% 보충!', '#4ade80');
  },
  onBuyArmor: () => {
    if (state.cash < 150) return ui.toast('현금 부족 ($150 필요)', '#f87171');
    state.cash -= 150;
    state.player.armor = state.player.maxArmor;
    sfx.cash();
    ui.toast('방탄복 100% 장착 완료!', '#38bdf8');
  },
  onBuyGrenades: () => {
    if (state.cash < 120) return ui.toast('현금 부족 ($120 필요)', '#f87171');
    state.cash -= 120;
    state.player.grenades = Math.min(20, state.player.grenades + 5);
    sfx.cash();
    ui.toast('수류탄 +5발 구매 완료!', '#fb923c');
  },
  onBuyVehicle: (typeKey) => {
    const sp = VEHICLE_SPECS[typeKey];
    if (!sp) return;
    if (state.cash < sp.price) return ui.toast(`현금 부족 ($${sp.price.toLocaleString()} 필요)`, '#f87171');
    state.cash -= sp.price;
    const atDealer = dist2D(state.player.x, state.player.z, LANDMARKS.carDealer.x, LANDMARKS.carDealer.z) < 25;
    const v = entities.spawnPurchasedVehicle(typeKey, state.player, atDealer);
    applyGraphicsSettings(); // Reflects on newly spawned vehicle
    sfx.cash();
    ui.toast(
      sp.isBoat
        ? `${sp.label} 구매 완료! 마리나 바다에 정박되었습니다`
        : `${sp.label} 구매 완료! 바로 앞 도로에 배달되었습니다`,
      '#38bdf8'
    );
    return v;
  },
  onCycleTime: () => {
    const next = (state.timeMode + 1) % TIME_PRESETS.length;
    applyTimePreset(next);
    ui.toast(`시간대 변경: ${TIME_PRESETS[next].name}`, '#facc15');
  },
  onStartMission: () => {
    startMission();
    ui.closeAllModals();
    state.paused = false;
    requestLock();
  },
  onCheatCash: () => {
    state.cash += 5000;
    sfx.cash();
    ui.toast('샌드박스 테스트 자금 +$5,000 지급!', '#facc15');
  },
  onCheatClearWanted: () => {
    state.wanted = 0;
    state.wantedHeat = 0;
    state.policeSpotted = false;
    state.trespassZone = null;
    state.trespassTimer = 0;
    for (const n of entities.npcs) if (n.zoneId || n.bankGuard) n.hostile = false;
    entities.clearChopper();
    entities.clearRoadblocks();
    ui.toast('수배 해제 완료!', '#38bdf8');
  },
  onCheatUnlockAll: () => {
    for (const w of state.weapons) { w.owned = true; w.mag = w.magSize; w.reserve = w.maxRes; }
    sfx.cash();
    ui.toast('15종 전체 무기 해금 완료! [Tab] 휠에서 선택하세요', '#4ade80');
  },
  onTeleportLandmark: (key) => {
    const lm = LANDMARKS[key];
    if (!lm) return;
    if (state.player.vehicle) exitVehicle(true);
    const tx = lm.x, tz = lm.z + (key === 'summit' ? 4 : 14);
    state.player.x = tx;
    state.player.z = tz;
    state.player.y = Math.max(OCEAN_Y + 0.5, world.getGroundHeight(tx, tz, 80) + 0.2);
    state.player.vx = state.player.vy = state.player.vz = 0;
    ui.closeAllModals();
    state.paused = false;
    ui.toast(`${lm.name} 이동 완료!`, '#38bdf8');
    requestLock();
  },
});
ui.initTitleArt();

// =========================================================================
// 10. SIMULATION UPDATE LOOP (PLAYER FPS, VEHICLES, BOATS, AI, WANTED)
// =========================================================================
let policeSpawnTimer = 4.0;
let roadblockTimer = 10.0;
let lastRegionName = state.regionName;

function updatePlayerOnFoot(dt) {
  const p = state.player;
  if (state.wastedTimer > 0) return;

  // Keyboard look assist (Arrow keys when not using wheel)
  const keyTurn = (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0);
  if (keyTurn !== 0) p.yaw += keyTurn * 2.3 * dt;

  // Smooth crouch eye height
  const targetEyeH = p.crouched ? 1.12 : 1.66;
  p.eyeCurH += (targetEyeH - p.eyeCurH) * Math.min(1, dt * 11);

  const fwdX = -Math.sin(p.yaw), fwdZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw), rightZ = -Math.sin(p.yaw);
  let mx = 0, mz = 0;
  if (keys.KeyW || keys.ArrowUp) { mx += fwdX; mz += fwdZ; }
  if (keys.KeyS || keys.ArrowDown) { mx -= fwdX; mz -= fwdZ; }
  if (keys.KeyD) { mx += rightX; mz += rightZ; }
  if (keys.KeyA) { mx -= rightX; mz -= rightZ; }

  const mLen = Math.hypot(mx, mz);
  if (mLen > 0) { mx /= mLen; mz /= mLen; }

  const sprinting = !!(keys.ShiftLeft || keys.ShiftRight) && mLen > 0 && !p.crouched && !state.aimZoom;
  const buffMul = p.speedBuff > 0 ? 1.38 : 1.0;
  const maxSpd = (p.inWater ? 5.8 : p.crouched ? 4.4 : sprinting ? 12.6 : 7.6) * buffMul;
  const accel = p.onGround ? 44 : 18;

  p.vx += (mx * maxSpd - p.vx) * Math.min(1, dt * (mLen > 0 ? accel * 0.25 : 14));
  p.vz += (mz * maxSpd - p.vz) * Math.min(1, dt * (mLen > 0 ? accel * 0.25 : 14));

  // Strafe tilt roll
  const strafeInput = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  p.strafeRoll += (-strafeInput * 0.032 - p.strafeRoll) * Math.min(1, dt * 10);

  // Jump
  if (keys.Space && (p.onGround || p.inWater)) {
    p.vy = p.inWater ? 5.0 : 9.4;
    p.onGround = false;
  }

  p.vy -= (p.inWater ? 10 : 25) * dt;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.y += p.vy * dt;

  world.resolveCollision(p, 0.48, false);
  resolvePlayerVsVehicles(p);

  const gh = world.getGroundHeight(p.x, p.z, p.y);
  if (gh < OCEAN_Y - 0.52 && p.y <= OCEAN_Y - 0.25) {
    // Floating / Swimming cleanly in Pacific Ocean!
    p.inWater = true;
    p.y = OCEAN_Y - 0.35 + Math.sin(state.time * 3.2) * 0.06;
    p.vy = Math.max(0, p.vy);
    p.onGround = false;
    if (mLen > 0 && Math.random() < 0.22) vfx.spawnWaterSpray(p.x, OCEAN_Y, p.z, -p.vx * 0.2, -p.vz * 0.2);
  } else {
    p.inWater = false;
    if (p.y <= gh) {
      if (!p.onGround && p.vy < -5.5) {
        p.landDip = clamp(-p.vy * 0.016, 0.05, 0.22);
        sfx.footstep(false, true);
      }
      p.y = gh;
      p.vy = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
    }
  }
  p.landDip *= Math.pow(0.001, dt);

  // Head-bob & procedural footstep audio sync
  const hSpd = Math.hypot(p.vx, p.vz);
  if (p.onGround && hSpd > 0.8) {
    p.walkPhase += dt * (sprinting ? 13.8 : p.crouched ? 6.5 : 9.8);
    const halfIdx = Math.floor(p.walkPhase / Math.PI);
    if (halfIdx !== p.lastStepHalf) {
      p.lastStepHalf = halfIdx;
      const seg = isOnRoad(p.x, p.z, 1);
      sfx.footstep(!seg || seg.type === 'dirt', sprinting);
    }
  } else {
    p.walkPhase += dt * 1.6;
  }

  // Automatic fire & Minigun spin-up
  const curW = state.weapons[p.weaponIdx];
  if (curW && curW.minigun && mouseDownL && !state.wheelOpen) {
    p.minigunSpin = Math.min(1, p.minigunSpin + dt * 2.2);
  } else {
    p.minigunSpin = Math.max(0, p.minigunSpin - dt * 1.8);
  }
  if (mouseDownL && curW && curW.auto && !state.wheelOpen && performance.now() >= justLockedUntil) {
    fireCurrentWeapon();
  }
}

function updatePlayerVehicle(dt) {
  const p = state.player;
  const v = p.vehicle;
  if (!v) return;

  const sp = v.spec;
  const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const steerIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
  const handbrake = !!keys.Space;
  const turbo = !!(keys.ShiftLeft || keys.ShiftRight) && throttle > 0;
  v.boost = turbo;
  v.braking = throttle < 0 || handbrake;

  // Off-road slope factor on hills/mountain dirt trails
  const onPaved = isOnRoad(v.x, v.z, 2.5);
  const surfaceMul = sp.isBoat ? 1.0 : (onPaved && onPaved.type === 'asphalt') ? 1.0 : sp.isOffroad ? 0.96 : 0.78;
  const topSpd = sp.maxSpd * surfaceMul * (turbo ? 1.24 : 1.0);
  const accel = sp.accel * (turbo ? 1.38 : 1.0);

  if (throttle !== 0) {
    v.speed += throttle * accel * dt;
  } else {
    v.speed *= Math.pow(sp.isBoat ? 0.25 : 0.14, dt);
  }
  if (handbrake) v.speed *= Math.pow(0.05, dt);
  v.speed = clamp(v.speed, -sp.maxSpd * 0.38, topSpd);

  const steerSpeed = sp.isMoto ? 3.2 : sp.isBoat ? 1.85 : 2.5;
  v.steer += (steerIn - v.steer) * Math.min(1, dt * 8.5);
  const turnFactor = sp.isBoat
    ? clamp(Math.abs(v.speed) / 8 + 0.35, 0.35, 1.1)
    : clamp(Math.abs(v.speed) / 7, 0, 1);
  const dirSign = v.speed >= -0.2 ? 1 : -1;
  v.yaw += v.steer * steerSpeed * turnFactor * dirSign * (handbrake ? 1.38 : 1.0) * dt;

  const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
  const grip = sp.isBoat ? 2.6 : (handbrake ? 1.8 : 7.5 * (sp.grip || 1.0));
  v.vx += (fwdX * v.speed - v.vx) * Math.min(1, dt * grip);
  v.vz += (fwdZ * v.speed - v.vz) * Math.min(1, dt * grip);

  const nextX = v.x + v.vx * dt;
  const nextZ = v.z + v.vz * dt;

  if (sp.isBoat) {
    // Keep speedboat strictly in Pacific Ocean water!
    const nextGH = getTerrainHeight(nextX, nextZ);
    if (nextGH > OCEAN_Y - 0.12) {
      v.speed *= -0.25;
      v.vx *= -0.35;
      v.vz *= -0.35;
      sfx.crash();
    } else {
      v.x = clamp(nextX, -(WORLD_HALF + 260), WORLD_HALF + 260);
      v.z = clamp(nextZ, -(WORLD_HALF + 260), WORLD_HALF + 260);
      v.y = OCEAN_Y;
    }
    if (Math.abs(v.speed) > 4 && Math.random() < 0.65) {
      vfx.spawnWaterSpray(v.x - fwdX * 3.1, OCEAN_Y, v.z - fwdZ * 3.1, -v.vx * 0.25, -v.vz * 0.25);
    }
  } else {
    v.x = nextX;
    v.z = nextZ;
    v.vy -= 26 * dt;
    v.y += v.vy * dt;

    const hitWall = world.resolveCollision(v, v.spec.w * 0.55, false);
    if (hitWall && Math.abs(v.speed) > 10 && v.crashCd <= 0) {
      v.crashCd = 0.65;
      v.hp -= Math.abs(v.speed) * 1.25;
      v.speed *= 0.32;
      sfx.crash();
      state.shake = Math.min(0.65, state.shake + 0.35);
      vfx.spawnSparks(v.x + fwdX * 2, v.y + 0.7, v.z + fwdZ * 2, 10);
    }

    const gh = world.getGroundHeight(v.x, v.z, v.y);
    if (gh < OCEAN_Y - 0.85) {
      // Land vehicle drove into deep Pacific Ocean — water stall & safe eject!
      vfx.spawnWaterSpray(v.x, OCEAN_Y, v.z, 0, 0);
      v.speed *= 0.2;
      v.vx *= 0.2;
      v.vz *= 0.2;
      v.y = OCEAN_Y - 0.5;
      ui.toast('차량이 바다에 빠졌습니다! 자동 탈출', '#38bdf8');
      exitVehicle(true);
      return;
    }
    if (v.y <= gh + 0.04) {
      v.y = gh + 0.04;
      v.vy = 0;
    }
  }

  v.wheelRot += v.speed * dt * 2.2;

  // Vehicle free-look auto-center smoothly while driving forward!
  p.vehLookIdle += dt;
  if (p.vehLookIdle > 1.4 && Math.abs(v.speed) > 2.5) {
    p.vehLookYaw *= Math.pow(0.06, dt);
    p.vehLookPitch *= Math.pow(0.06, dt);
  }

  // Sync player coords to vehicle seat
  p.x = v.x;
  p.y = v.y;
  p.z = v.z;
  p.yaw = v.yaw;

  // Pay 'n' Spray Drive-In Auto Repair & Wanted Clear!
  const gp = LANDMARKS.garage;
  if (!sp.isBoat && dist2D(v.x, v.z, gp.x, gp.z + 6) < 4.5 && Math.abs(v.speed) < 6 && v.crashCd <= 0) {
    if (v.hp < v.maxHp || state.wanted > 0 || v.burning) {
      v.hp = v.maxHp;
      v.burning = false;
      v.burnTimer = 0;
      v.crashCd = 4.0;
      const palette = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7, 0xf8fafc, 0x06b6d4];
      const newHex = palette[Math.floor(Math.random() * palette.length)];
      v.visual.paintMat.color.setHex(newHex);
      mountVehicleCockpit(v);
      state.wanted = 0; state.wantedHeat = 0; state.policeSpotted = false;
      entities.clearChopper(); entities.clearRoadblocks();
      sfx.cash();
      ui.toast("PAY 'N' SPRAY 도색·수리 완료! 경찰 수배 해제", '#38bdf8');
    }
  }

  // Stunt Jump Golden Rings!
  for (const sr of world.stuntRings) {
    if (sr.cooldown <= 0 && Math.hypot(v.x - sr.x, v.y - sr.y, v.z - sr.z) < 5.5) {
      sr.cooldown = 18;
      state.cash += 300;
      sfx.stunt();
      ui.toast('스턴트 점프 성공! 보너스 +$300', '#facc15');
    }
  }
}

function updateVehiclesAIAndCollisions(dt) {
  const p = state.player;
  const list = entities.vehicles;

  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (v.crashCd > 0) v.crashCd -= dt;

    if (v.dead) continue;

    // Burning -> 2.5s warning fire -> dramatic explosion!
    if (v.burning) {
      v.burnTimer -= dt;
      if (Math.random() < 0.7) vfx.spawnFireFlame(v.x, v.y + 1.0, v.z);
      if (Math.random() < 0.5) vfx.spawnSmoke(v.x, v.y + 1.4, v.z, 1, 0.85);
      if (v.burnTimer <= 0) {
        v.dead = true;
        v.burning = false;
        v.visual.paintMat.color.setHex(0x1f2226);
        if (p.vehicle === v) exitVehicle(true);
        triggerExplosion(v.x, v.y + 0.6, v.z, 15, 38);
        continue;
      }
    }

    if (v === p.vehicle) {
      entities.updateVehicleVisuals(v, state.time, v.braking, dt);
      continue;
    }

    // AI Driving along Theft City road polylines (or police chase if wanted >= 1!)
    if (v.isAi && !v.spec.isBoat) {
      const chasing = v.spec.isPolice && state.wanted >= 1;
      v.sirenOn = chasing;

      let targetX = v.x, targetZ = v.z;
      let targetSpd = v.aiTargetSpeed;

      if (chasing) {
        targetX = p.x; targetZ = p.z;
        const dP = dist2D(v.x, v.z, p.x, p.z);
        targetSpd = dP > 14 ? v.spec.maxSpd * 0.74 : 0;
      } else if (v.route) {
        const path = ROAD_PATHS[v.route.pathIdx];
        if (path) {
          const [tx, tz] = path.pts[v.route.ptIdx];
          targetX = tx; targetZ = tz;
          if (dist2D(v.x, v.z, tx, tz) < 8.5) {
            v.route.ptIdx += v.route.dir;
            if (v.route.ptIdx >= path.pts.length) { v.route.ptIdx = path.pts.length - 2; v.route.dir = -1; }
            if (v.route.ptIdx < 0) { v.route.ptIdx = 1; v.route.dir = 1; }
          }
        }
      }

      // Brake gently if another vehicle or player is right ahead
      const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
      let blocked = false;
      for (const other of list) {
        if (other === v || other.dead) continue;
        const dx = other.x - v.x, dz = other.z - v.z;
        const d = Math.hypot(dx, dz);
        if (d < 11 && (dx * fwdX + dz * fwdZ) / (d || 1) > 0.72) { blocked = true; break; }
      }
      if (!chasing) {
        const dp = dist2D(p.x, p.z, v.x, v.z);
        if (dp < 8 && ((p.x - v.x) * fwdX + (p.z - v.z) * fwdZ) / (dp || 1) > 0.7) blocked = true;
      }

      const desiredYaw = Math.atan2(targetX - v.x, targetZ - v.z);
      const diff = angleWrap(desiredYaw - v.yaw);
      v.steer = clamp(diff * 1.4, -1, 1);
      v.yaw += clamp(diff, -2.1 * dt, 2.1 * dt);

      const goalSpd = blocked ? 0 : targetSpd;
      v.speed += (goalSpd - v.speed) * Math.min(1, dt * (blocked ? 5.5 : 2.2));
      v.vx = Math.sin(v.yaw) * v.speed;
      v.vz = Math.cos(v.yaw) * v.speed;
      v.x += v.vx * dt;
      v.z += v.vz * dt;
      world.resolveCollision(v, v.spec.w * 0.55, false);
      const gh = world.getGroundHeight(v.x, v.z, v.y);
      if (gh > OCEAN_Y + 0.25) v.y = gh + 0.04;
      v.wheelRot += v.speed * dt * 2.1;
      entities.updateVehicleVisuals(v, state.time, blocked, dt);
    } else {
      // Parked / unoccupied vehicle coasting to rest
      v.speed *= Math.pow(0.12, dt);
      v.vx *= Math.pow(0.12, dt);
      v.vz *= Math.pow(0.12, dt);
      v.x += v.vx * dt;
      v.z += v.vz * dt;
      if (!v.spec.isBoat) {
        const gh = world.getGroundHeight(v.x, v.z, v.y);
        if (gh > OCEAN_Y + 0.1) v.y = gh + 0.04;
      } else {
        v.y = OCEAN_Y;
      }
      entities.updateVehicleVisuals(v, state.time, false, dt);
    }
  }

  // Pairwise Vehicle-Vehicle Solid Collision Separation
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.dead) continue;
    const ca = getVehicleCapsules(a);
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.dead) continue;
      if (Math.abs(a.x - b.x) > 8 || Math.abs(a.z - b.z) > 8) continue;
      const cb = getVehicleCapsules(b);
      const minR = ca.r + cb.r;
      const dx = a.x - b.x, dz = a.z - b.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d < minR) {
        const nx = dx / d, nz = dz / d;
        const pen = (minR - d) * 0.52;
        a.x += nx * pen; a.z += nz * pen;
        b.x -= nx * pen; b.z -= nz * pen;
        const relSpd = Math.hypot(a.vx - b.vx, a.vz - b.vz);
        if (relSpd > 8 && a.crashCd <= 0 && b.crashCd <= 0) {
          a.crashCd = b.crashCd = 0.55;
          a.speed *= 0.45; b.speed *= 0.45;
          if (a === p.vehicle || b === p.vehicle) {
            sfx.crash();
            state.shake = Math.min(0.55, state.shake + 0.25);
            vfx.spawnSparks((a.x + b.x) * 0.5, a.y + 0.8, (a.z + b.z) * 0.5, 8);
          }
        }
      }
    }
  }
}

function updateRestrictedZonesAndWanted(dt) {
  const p = state.player;
  if (state.wastedTimer > 0) return;

  // 1. Check Restricted Zones (Fort Mesa & Cartel Docks) with fair 3-second countdown!
  let insideZone = null;
  for (const rz of RESTRICTED_ZONES) {
    if (Math.abs(p.x - rz.cx) < rz.rx && Math.abs(p.z - rz.cz) < rz.rz) {
      insideZone = rz;
      break;
    }
  }

  if (insideZone) {
    state.trespassZone = insideZone;
    state.trespassTimer += dt;
    state.trespassWarnBeep -= dt;
    if (state.trespassTimer < insideZone.warnSec && state.trespassWarnBeep <= 0) {
      state.trespassWarnBeep = 0.95;
      sfx.warningKlaxon();
    }
    if (state.trespassTimer >= insideZone.warnSec) {
      // Trigger guards of THIS zone to turn hostile + raise wanted!
      let triggered = false;
      for (const n of entities.npcs) {
        if (n.zoneId === insideZone.id && !n.dead && !n.hostile) {
          n.hostile = true;
          triggered = true;
        }
      }
      if (triggered || state.wanted < Math.floor(insideZone.wantedTier)) {
        raiseWanted(insideZone.wantedTier, insideZone.reason);
      }
    }
  } else {
    state.trespassZone = null;
    state.trespassTimer = Math.max(0, state.trespassTimer - dt * 2.0);
  }

  // 2. Wanted Level Decay & Distant Police Reinforcements
  if (state.wanted > 0) {
    const anyCopClose = entities.npcs.some((n) => !n.dead && n.isCop && dist2D(n.x, n.z, p.x, p.z) < 48);
    state.policeSpotted = anyCopClose || !!insideZone;
    if (state.policeSpotted) {
      state.wantedDecayTimer = Math.min(28, state.wantedDecayTimer + dt * 0.8);
    } else {
      state.wantedDecayTimer -= dt;
      if (state.wantedDecayTimer <= 0) {
        state.wanted = Math.max(0, state.wanted - 1);
        state.wantedHeat = state.wanted;
        state.wantedDecayTimer = 18;
        if (state.wanted === 0) {
          entities.clearChopper();
          entities.clearRoadblocks();
          ui.toast('경찰 추격에서 벗어났습니다!', '#4ade80');
        }
      }
    }

    // Spawn distant road police units if below cap (NEVER popping in player's face!)
    policeSpawnTimer -= dt;
    const activeCops = entities.npcs.filter((n) => !n.dead && n.isCop).length;
    const targetCops = Math.min(8, 1 + state.wanted * 2);
    if (policeSpawnTimer <= 0 && activeCops < targetCops) {
      policeSpawnTimer = Math.max(4.5, 10 - state.wanted * 1.2);
      entities.spawnPoliceReinforcement(p, state.wanted >= 3);
    }

    // Police Chopper at ★4+
    if (state.wanted >= 4 && !entities.getChopper()) entities.spawnChopper(p);
    // Roadblock ahead at ★3+
    roadblockTimer -= dt;
    if (state.wanted >= 3 && roadblockTimer <= 0 && entities.roadblocks.length < 3) {
      roadblockTimer = 18;
      const fx = p.vehicle ? Math.sin(p.vehicle.yaw) : -Math.sin(p.yaw);
      const fz = p.vehicle ? Math.cos(p.vehicle.yaw) : -Math.cos(p.yaw);
      const rx = p.x + fx * 68, rz = p.z + fz * 68;
      if (getTerrainHeight(rx, rz) > OCEAN_Y + 0.8) entities.spawnRoadblock(rx, rz, Math.atan2(fx, fz));
    }
  }

  // Update Police Chopper
  const ch = entities.getChopper();
  if (ch) {
    ch.visual.mainRotor.rotation.y += dt * 26;
    ch.visual.tailRotor.rotation.x += dt * 32;
    if (ch.crashing) {
      ch.vy -= 14 * dt;
      ch.y += ch.vy * dt;
      ch.visual.group.rotation.z += dt * 2.5;
      ch.visual.group.position.set(ch.x, ch.y, ch.z);
      if (Math.random() < 0.8) vfx.spawnSmoke(ch.x, ch.y, ch.z, 1, 1.2);
      if (ch.y <= Math.max(OCEAN_Y, getTerrainHeight(ch.x, ch.z)) + 1.5) {
        triggerExplosion(ch.x, ch.y, ch.z, 18, 42);
        entities.clearChopper();
      }
    } else {
      const orbitA = state.time * 0.55;
      const tx = p.x + Math.cos(orbitA) * 34;
      const tz = p.z + Math.sin(orbitA) * 34;
      const ty = Math.max(30, getTerrainHeight(tx, tz) + 24);
      ch.x += (tx - ch.x) * dt * 1.4;
      ch.z += (tz - ch.z) * dt * 1.4;
      ch.y += (ty - ch.y) * dt * 1.6;
      ch.yaw = Math.atan2(p.x - ch.x, p.z - ch.z);
      ch.visual.group.position.set(ch.x, ch.y, ch.z);
      ch.visual.group.rotation.y = ch.yaw;
      ch.fireCd -= dt;
      if (ch.fireCd <= 0 && dist2D(ch.x, ch.z, p.x, p.z) < 52) {
        ch.fireCd = 2.0;
        vfx.spawnTracer(ch.x, ch.y - 1.2, ch.z, p.x + (Math.random() - 0.5) * 3, p.y + 1, p.z + (Math.random() - 0.5) * 3, 0xf87171);
        if (Math.random() < 0.35) damagePlayer(7, '경찰 헬기 사격');
      }
    }
  }
}

function updateNPCs(dt) {
  const p = state.player;
  const list = entities.npcs;
  let nearestCopFootDist = 999;

  for (let i = list.length - 1; i >= 0; i--) {
    const n = list[i];

    // Ragdoll & Despawn
    if (n.dead || n.ragdollTimer > 0) {
      if (n.ragdollTimer > 0) n.ragdollTimer -= dt;
      n.vy -= 24 * dt;
      n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt;
      n.rPitch += n.wx * dt; n.rRoll += n.wz * dt;
      const gh = Math.max(OCEAN_Y, world.getGroundHeight(n.x, n.z, n.y));
      if (n.y <= gh) {
        n.y = gh; n.vy = 0;
        n.vx *= Math.pow(0.04, dt); n.vz *= Math.pow(0.04, dt);
        n.wx *= 0.8; n.wz *= 0.8;
      }
      n.rig.root.position.set(n.x, n.y, n.z);
      poseCharacterRig(n.rig, 'ragdoll', 0, state.time, { rPitch: n.rPitch, rRoll: n.rRoll, seed: n.seed });
      if (n.dead) {
        n.despawnTimer -= dt;
        if (n.despawnTimer <= 0) {
          scene.remove(n.rig.root);
          list.splice(i, 1);
          if (list.length < 34) entities.recycleNPC(p);
        }
      }
      continue;
    }

    // Check vehicle hit on NPC
    if (p.vehicle && Math.abs(p.vehicle.speed) > 7.5) {
      const dv = dist2D(n.x, n.z, p.vehicle.x, p.vehicle.z);
      if (dv < p.vehicle.spec.w * 0.65 + 0.55 && Math.abs(n.y - p.vehicle.y) < 2.2) {
        const spd = Math.abs(p.vehicle.speed);
        entities.ragdollNPC(n, p.vehicle.vx * 0.75, 5.5 + spd * 0.2, p.vehicle.vz * 0.75, spd * 3.8);
        vfx.spawnBloodBurst(n.x, n.y, n.z, p.vehicle.vx * 0.05, p.vehicle.vz * 0.05, 1.15);
        handleNpcAttacked(n, false);
        continue;
      }
    }

    const dP = dist2D(n.x, n.z, p.x, p.z);
    // STRICT CAUSE-BASED ENGAGEMENT:
    // - Cops engage ONLY if state.wanted >= 1 (or directly provoked)
    // - Zone guards (military/gang) & bank guard engage ONLY if n.hostile === true!
    const isEngaging =
      (n.isCop && (state.wanted >= 1 || n.hostile)) ||
      ((n.zoneId || n.bankGuard) && n.hostile);

    if (isEngaging && state.wastedTimer <= 0 && dP < 75) {
      if (n.isCop && !p.vehicle) nearestCopFootDist = Math.min(nearestCopFootDist, dP);
      const aimYaw = Math.atan2(p.x - n.x, p.z - n.z);
      n.yaw = aimYaw;

      const engageRange = n.isMilitary || n.isSwat ? 36 : n.isGang ? 30 : 26;
      if (dP > engageRange * 0.65) {
        const spd = n.isSwat || n.isMilitary ? 5.6 : 5.1;
        n.vx = Math.sin(aimYaw) * spd;
        n.vz = Math.cos(aimYaw) * spd;
        n.x += n.vx * dt; n.z += n.vz * dt;
        world.resolveCollision(n, 0.45, false);
        n.walkPhase += dt * 10;
        poseCharacterRig(n.rig, 'run', n.walkPhase, state.time, { aim: true });
      } else {
        poseCharacterRig(n.rig, 'aim', 0, state.time, { aim: true });
      }

      // Line-of-sight ranged fire (fair accuracy & damage!)
      n.attackCd -= dt;
      if (n.attackCd <= 0 && dP < engageRange) {
        n.attackCd = n.isMilitary || n.isSwat ? 0.65 : n.isGang ? 0.85 : 1.05;
        const los = world.raycastWorld(n.x, n.y + 1.4, n.z, (p.x - n.x) / dP, (p.y + 1.2 - (n.y + 1.4)) / dP, (p.z - n.z) / dP, dP);
        if (los >= dP - 1.2) {
          vfx.spawnTracer(n.x, n.y + 1.35, n.z, p.x + (Math.random() - 0.5) * 1.4, p.y + 1.2, p.z + (Math.random() - 0.5) * 1.4, 0xff7b54);
          if (dP < 36) sfx.pistol();
          const hitChance = clamp(0.52 - dP * 0.008 - (p.vehicle ? 0.22 : 0), 0.14, 0.52);
          if (Math.random() < hitChance) {
            const dmg = n.isSwat || n.isMilitary ? 10 : n.isGang ? 8 : 6;
            const src = n.isMilitary ? '포트 메사 군인 사격' : n.isGang ? '카르텔 무장 사격' : 'TCPD 경찰 사격';
            damagePlayer(dmg, src);
          }
        }
      }
    } else if (n.panicTimer > 0) {
      // Flee away from player
      n.panicTimer -= dt;
      const fleeYaw = Math.atan2(n.x - p.x, n.z - p.z);
      n.yaw = fleeYaw;
      n.x += Math.sin(fleeYaw) * 6.2 * dt;
      n.z += Math.cos(fleeYaw) * 6.2 * dt;
      world.resolveCollision(n, 0.45, false);
      n.walkPhase += dt * 13;
      poseCharacterRig(n.rig, 'panic', n.walkPhase, state.time);
    } else if (!n.stationary) {
      // Peaceful California stroll / guard patrol around home post
      n.wanderTimer -= dt;
      if (n.wanderTimer <= 0) {
        n.wanderTimer = 2.5 + Math.random() * 4.0;
        const backHome = dist2D(n.x, n.z, n.homeX, n.homeZ) > n.patrolR;
        n.yaw = backHome ? Math.atan2(n.homeX - n.x, n.homeZ - n.z) : Math.random() * Math.PI * 2;
      }
      const stepX = n.x + Math.sin(n.yaw) * 1.9 * dt;
      const stepZ = n.z + Math.cos(n.yaw) * 1.9 * dt;
      if (getTerrainHeight(stepX, stepZ) > OCEAN_Y + 0.55 && !world.isPointBlocked(stepX, stepZ, 0.65, n.y + 0.5)) {
        n.x = stepX; n.z = stepZ;
        n.walkPhase += dt * 5.2;
        poseCharacterRig(n.rig, 'walk', n.walkPhase, state.time);
      } else {
        n.yaw += Math.PI * 0.7;
        poseCharacterRig(n.rig, 'idle', 0, state.time);
      }
    } else {
      poseCharacterRig(n.rig, 'idle', 0, state.time);
    }

    const gh = world.getGroundHeight(n.x, n.z, n.y + 1.5);
    n.y = Math.max(OCEAN_Y + 0.2, gh);
    n.rig.root.position.set(n.x, n.y, n.z);
    n.rig.root.rotation.y = n.yaw;
  }

  // Fair Busted Mechanic (ONLY if wanted >= 1, on foot, moving slow, cop within 2.5m for 2.2s!)
  if (state.wanted >= 1 && !p.vehicle && nearestCopFootDist < 2.6 && Math.hypot(p.vx, p.vz) < 2.4 && state.wastedTimer <= 0) {
    state.bustedTimer += dt;
    if (state.bustedTimer >= 2.2) triggerWasted(true);
  } else {
    state.bustedTimer = Math.max(0, state.bustedTimer - dt * 2.0);
  }
}

function updateFirstPersonCameraAndRig(dt) {
  const p = state.player;
  const baseFov = state.settings.fov;

  if (p.vehicle) {
    const v = p.vehicle;
    const sp = v.spec;
    const speedRatio = clamp(Math.abs(v.speed) / sp.maxSpd, 0, 1.3);

    // Position cockpit & camera at vehicle's driver seat with slope pitch/roll!
    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const bob = sp.isBoat ? Math.sin(state.time * 2.4 + v.x * 0.08 + v.z * 0.08) * 0.11 : 0;
    const vib = !sp.isBoat ? Math.sin(state.time * 36) * 0.008 * speedRatio : 0;
    const seatX = v.x + sinY * sp.eyeZ;
    const seatY = v.y + sp.eyeY + bob + vib;
    const seatZ = v.z + cosY * sp.eyeZ;

    cockpitAnchor.position.set(seatX, seatY, seatZ);
    cockpitAnchor.rotation.order = 'YXZ';
    cockpitAnchor.rotation.set(v.pitch, v.yaw, v.roll);

    if (activeCockpit && activeCockpit.userData.wheel) {
      if (activeCockpit.userData.isHandlebar) {
        activeCockpit.userData.wheel.rotation.y = v.steer * 0.42;
      } else {
        activeCockpit.userData.wheel.rotation.z = -v.steer * 1.45;
      }
    }

    // Camera looks forward along vehicle + driver free-look offset!
    camera.position.set(seatX, seatY, seatZ);
    camera.rotation.order = 'YXZ';
    // Note: vehicle faces +Z when yaw=0, whereas Three.js camera looks down -Z, so add Math.PI!
    camera.rotation.set(
      -v.pitch + p.vehLookPitch + (Math.random() - 0.5) * state.shake * 0.06,
      v.yaw + Math.PI + p.vehLookYaw + (Math.random() - 0.5) * state.shake * 0.06,
      -v.roll * 0.65
    );

    const targetFov = clamp(baseFov + speedRatio * 17 + (v.boost ? 6 : 0), 60, 108);
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
    camera.updateProjectionMatrix();

    // Speed lines above ~95 km/h
    const kmh = Math.abs(v.speed) * 3.6;
    state.speedLines = clamp((kmh - 90) / 95, 0, 1);
  } else {
    // 1st-Person On-Foot Camera with crisp Head-Bob, Landing Dip, Strafe Roll & ADS Zoom!
    const hSpd = Math.hypot(p.vx, p.vz);
    const moving = p.onGround && hSpd > 0.8;
    const sprinting = !!(keys.ShiftLeft || keys.ShiftRight) && moving && !p.crouched && !state.aimZoom;
    const bobAmp = moving ? (state.aimZoom ? 0.012 : sprinting ? 0.068 : 0.036) : 0.008;
    const bobY = Math.sin(p.walkPhase * 2) * bobAmp;
    const bobX = Math.cos(p.walkPhase) * bobAmp * 0.55;

    const shakeX = (Math.random() - 0.5) * state.shake * 0.14;
    const shakeY = (Math.random() - 0.5) * state.shake * 0.14;

    camera.position.set(
      p.x + Math.cos(p.yaw) * bobX + shakeX,
      p.y + p.eyeCurH + bobY - p.landDip + shakeY,
      p.z - Math.sin(p.yaw) * bobX
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.set(p.pitch, p.yaw, p.strafeRoll);

    const w = state.weapons[p.weaponIdx];
    const targetFov = state.aimZoom ? (w.zoomFov || 54) : (baseFov + (sprinting ? 6.5 : 0));
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 11);
    camera.updateProjectionMatrix();
    state.speedLines = sprinting ? 0.22 : 0;

    // 1st-Person Weapon Viewmodel Motion (Sway, Recoil, Reload, Punch Combo, Minigun Spin!)
    p.swayX *= Math.pow(0.002, dt);
    p.swayY *= Math.pow(0.002, dt);
    const adsT = state.aimZoom && w.type !== 'melee' ? 1 : 0;
    const baseX = lerp(w.id === 0 ? 0.0 : w.minigun ? 0.20 : 0.27, 0.0, adsT);
    const baseY = lerp(w.id === 0 ? -0.22 : w.minigun ? -0.34 : -0.24, -0.175, adsT);
    const baseZ = lerp(w.id === 0 ? -0.44 : -0.46, -0.34, adsT);

    const reloadDip = p.reloadTimer > 0 ? Math.sin((p.reloadTimer / (w.reload || 1)) * Math.PI) * 0.28 : 0;
    const equipDip = p.equipAnim * 0.34;
    const kickZ = p.recoilAnim * (w.recoil || 0.2) * 0.24;
    const kickRotX = p.recoilAnim * (w.recoil || 0.2) * 0.42;

    fpMount.position.set(
      baseX + p.swayX + bobX * 0.4,
      baseY + p.swayY + bobY * 0.45 - reloadDip - equipDip,
      baseZ + kickZ
    );
    fpMount.rotation.set(
      kickRotX - reloadDip * 1.1 - equipDip * 1.1,
      p.swayX * 1.8,
      p.strafeRoll * 1.6 + (reloadDip > 0 ? 0.32 : 0)
    );

    // Individual Weapon Mechanical Part Animations!
    const wm = fpMeshes[p.weaponIdx];
    if (wm) {
      if (w.id === 0 && wm.userData.rightFist && wm.userData.leftFist) {
        const punchThrust = p.swingAnim > 0 ? Math.sin(p.swingAnim * Math.PI) * 0.36 : 0;
        wm.userData.rightFist.position.z = 0.16 + (p.punchSide === 0 ? punchThrust : 0);
        wm.userData.leftFist.position.z = 0.16 + (p.punchSide === 1 ? punchThrust : 0);
      } else if (w.id === 1 && p.swingAnim > 0) {
        // Big satisfying baseball bat swing arc!
        const sw = Math.sin(p.swingAnim * Math.PI);
        fpMount.rotation.y += sw * 1.65;
        fpMount.rotation.x -= sw * 0.85;
        fpMount.position.x -= sw * 0.35;
      }
      if (wm.userData.slide) wm.userData.slide.position.z = 0.13 - p.recoilAnim * 0.065;
      if (wm.userData.pump) {
        const rack = p.swingAnim > 0.12 && p.swingAnim < 0.78 ? Math.sin(((p.swingAnim - 0.12) / 0.66) * Math.PI) * 0.11 : 0;
        wm.userData.pump.position.z = 0.34 - rack;
      }
      if (wm.userData.mag) {
        wm.userData.mag.position.y = -0.10 - reloadDip * 0.45;
      }
      if (wm.userData.barrels) {
        wm.userData.barrels.rotation.z += dt * (2.5 + p.minigunSpin * 42);
      }
      if (wm.userData.warhead) {
        wm.userData.warhead.visible = w.mag > 0;
      }
    }
  }
}

function updateContextPromptsAndRegion() {
  const p = state.player;
  // Region change GTA-style 2.5s nameplate
  const reg = getRegionInfo(p.x, p.z);
  state.regionName = reg.name;
  state.regionSub = reg.sub;
  if (reg.name !== lastRegionName && state.started) {
    lastRegionName = reg.name;
    ui.showDistrictBanner(reg.name, reg.sub);
  }

  // On-demand interact prompt
  let prompt = '';
  if (!p.vehicle) {
    for (const it of world.interactables) {
      if (dist2D(p.x, p.z, it.x, it.z) <= it.radius) {
        prompt = it.prompt;
        break;
      }
    }
    if (!prompt) {
      for (const v of entities.vehicles) {
        if (v.dead) continue;
        const lim = v.spec.isBoat ? 6.4 : 4.8;
        if (dist2D(p.x, p.z, v.x, v.z) < lim) {
          prompt = `[F / E] ${v.spec.label} 탑승`;
          break;
        }
      }
    }
  }
  state.promptText = prompt;
}

// =========================================================================
// 11. MAIN ANIMATION LOOP (With Slow-Mo TimeScale for GTA Weapon Wheel!)
// =========================================================================
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  // Title Screen scenic California coastal island camera flyover!
  if (!state.started) {
    const t = now * 0.00012;
    camera.position.set(Math.cos(t) * 190, 62, Math.sin(t) * 170 + 35);
    camera.lookAt(0, 12, 20);
    skyDome.position.copy(camera.position);
    world.updateWorld(now * 0.001, rawDt, state.timeMode);
    renderer.render(scene, camera);
    return;
  }

  if (state.paused || state.exited) {
    renderer.render(scene, camera);
    return;
  }

  const timeScale = state.wheelOpen ? 0.22 : 1.0;
  const dt = rawDt * timeScale;
  state.time += dt;

  const p = state.player;
  if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);
  if (p.hurtCd > 0) p.hurtCd = Math.max(0, p.hurtCd - dt);
  if (p.speedBuff > 0) p.speedBuff = Math.max(0, p.speedBuff - dt);
  if (p.swingAnim > 0) p.swingAnim = Math.max(0, p.swingAnim - dt * 3.8);
  if (p.recoilAnim > 0) p.recoilAnim = Math.max(0, p.recoilAnim - dt * 9.5);
  if (p.equipAnim > 0) p.equipAnim = Math.max(0, p.equipAnim - dt * 4.5);
  if (p.grenadeAnim > 0) p.grenadeAnim = Math.max(0, p.grenadeAnim - dt * 3.5);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - rawDt * 2.6);
  if (state.bloodFlash > 0) state.bloodFlash = Math.max(0, state.bloodFlash - rawDt * 1.9);
  if (state.hitMarkerTimer > 0) state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - rawDt);
  if (flashLight.intensity > 0) flashLight.intensity = Math.max(0, flashLight.intensity - rawDt * 38);

  // Slow out-of-combat HP recovery up to 50 HP
  if (state.wastedTimer <= 0 && p.hp > 0 && p.hp < 50 && state.time - p.lastDamageTime > 5.5) {
    p.hp = Math.min(50, p.hp + dt * 5.0);
  }

  // Reload completion
  if (p.reloadTimer > 0) {
    p.reloadTimer -= dt;
    if (p.reloadTimer <= 0) {
      p.reloadTimer = 0;
      const w = state.weapons[p.weaponIdx];
      const need = w.magSize - w.mag;
      const take = Math.min(need, w.reserve);
      w.mag += take;
      w.reserve -= take;
    }
  }

  // Wasted / Busted respawn timer
  if (state.wastedTimer > 0) {
    state.wastedTimer -= rawDt;
    if (state.wastedTimer <= 0) finishRespawn();
  }

  // Interactable cooldowns
  for (const it of world.interactables) if (it.cooldown > 0) it.cooldown = Math.max(0, it.cooldown - dt);

  // Delivery Mission timer & completion
  if (state.mission) {
    state.mission.timer -= dt;
    if (dist2D(p.x, p.z, state.mission.x, state.mission.z) < 5.5) {
      state.cash += state.mission.reward;
      sfx.stunt();
      ui.toast(`미션 성공! +$${state.mission.reward}`, '#4ade80');
      state.mission = null;
      missionRing.visible = false;
    } else if (state.mission.timer <= 0) {
      ui.toast('미션 시간 초과!', '#f87171');
      state.mission = null;
      missionRing.visible = false;
    }
  }

  // Cash Pickups collection
  for (let i = entities.pickups.length - 1; i >= 0; i--) {
    const pk = entities.pickups[i];
    pk.mesh.rotation.y += dt * 2.5;
    if (dist2D(p.x, p.z, pk.x, pk.z) < (p.vehicle ? 3.5 : 2.1)) {
      state.cash += pk.val;
      sfx.cash();
      scene.remove(pk.mesh);
      entities.pickups.splice(i, 1);
    }
  }

  // Update Simulation
  if (p.vehicle) updatePlayerVehicle(dt);
  else updatePlayerOnFoot(dt);

  updateVehiclesAIAndCollisions(dt);
  updateRestrictedZonesAndWanted(dt);
  updateNPCs(dt);
  world.updateWorld(state.time, dt, state.timeMode);

  vfx.updateVFX(
    dt,
    (ev, a, b, c, d, e) => {
      if (ev === 'checkRocket') {
        const r = a;
        for (const n of entities.npcs) if (!n.dead && Math.hypot(r.x - n.x, r.y - (n.y + 1), r.z - n.z) < 1.2) return true;
        for (const v of entities.vehicles) if (!v.dead && Math.hypot(r.x - v.x, r.y - (v.y + 1), r.z - v.z) < 2.2) return true;
        return false;
      }
      if (ev === 'detonate') triggerExplosion(a, b, c, d, e);
    },
    () => sfx.bounce()
  );

  // Keep Directional Shadow Frustum centered on Player!
  const tp = TIME_PRESETS[state.timeMode];
  sunLight.position.set(p.x + tp.sunPos[0] * 0.75, p.y + tp.sunPos[1] * 0.75, p.z + tp.sunPos[2] * 0.75);
  sunLight.target.position.set(p.x, p.y, p.z);
  sunLight.target.updateMatrixWorld();

  // Siren light pulse when wanted
  if (state.wanted > 0 && state.policeSpotted) {
    sirenLight.position.set(p.x, p.y + 3.5, p.z);
    sirenLight.color.setHex(Math.floor(state.time * 9) % 2 === 0 ? 0xef4444 : 0x3b82f6);
    sirenLight.intensity = 2.6;
  } else {
    sirenLight.intensity = 0;
  }

  // Drift clouds & keep skyDome centered
  for (const cl of clouds) {
    cl.group.position.x += cl.speed * dt;
    if (cl.group.position.x > 460) cl.group.position.x = -460;
  }
  skyDome.position.copy(camera.position);

  updateFirstPersonCameraAndRig(rawDt);
  updateContextPromptsAndRegion();

  // Continuous engine / boat / bike / siren / chopper / minigun sound synthesis
  let vehMode = null, spdRatio = 0;
  if (p.vehicle) {
    vehMode = p.vehicle.spec.isBoat ? 'boat' : p.vehicle.spec.isMoto ? 'moto' : p.vehicle.spec.isSport ? 'sport' : 'car';
    spdRatio = clamp(Math.abs(p.vehicle.speed) / p.vehicle.spec.maxSpd, 0, 1.2);
  }
  const sirenVol = state.wanted > 0 || (p.vehicle && p.vehicle.sirenOn) ? 0.65 : 0;
  const chopperVol = entities.getChopper() ? 0.75 : 0;
  sfx.updateContinuous(state.time, vehMode, spdRatio, sirenVol, chopperVol, p.minigunSpin);

  ui.updateHUD(rawDt, entities, world);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
