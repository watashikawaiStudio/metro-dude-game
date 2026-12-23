import {createUrban} from './urban.js';
import urbanBinary from '../urbanai/urban.wasm';
import urbanCity from '../urbanai/configs/city_california.json';
import {damageVehicle,blast,tickFire,enginePower,moveBody,separateCars,walls} from './dynamics.js';
import {rideStep,releaseActivity} from './life.js';
import {touchesCar,rayCar,exitPoint} from './contact.js';
import {stepDrive} from './traffic.js';
import {recordSighting,searchPoint} from './behavior.js';
import { driveAI } from './traffic.js';
import { deployCrew, stepExit, hasSight, noticeIntruder, stroll } from './behavior.js';
import * as THREE from 'three';
import { createTextures } from './textures.js';
import { SoundEngine } from './audio.js';
import {
  createWeaponMesh, createCockpitMesh, VEHICLE_SPECS, poseCharacterRig, createCharacterRig,
} from './models.js';
import {
  WORLD_HALF, OCEAN_Y, DOWNTOWN_Y, LANDMARKS, ROAD_PATHS, RESTRICTED_ZONES,
  getTerrainHeight, getRegionInfo, isOnRoad,
} from './terrain.js';
import { buildWorld } from './world.js';
import { WEAPON_CATEGORIES, createWeaponDefs, createVFXSystem } from './combat.js';
import { createEntityManager } from './entities.js';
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
  shadows: 'off',      // 'off' | 'med' | 'high'
  reflections: 'med',  // 'low' | 'med' | 'high'
  drawDist: 'med',     // 'near' | 'med' | 'far'
  detailDensity: 'high', // 'med' | 'high'
  fov: 74,             // 65..95
  sens: 1.0,           // 0.4..3.5
  volume: 0.72,        // 0..1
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
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 760);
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
  { name: '낮 (캘리포니아)', fog: 0xc4e2fb, fogDens: 0.00054, sky: 0xb2dcff, gnd: 0x9b8e78, hemi: 1.24, sunCol: 0xfff6e2, sunInt: 2.42, sunPos: [-95, 138, -80], exp: 1.08, zenith: 0x1d70da, horizon: 0xcce8ff, sunDisc: 0xfff9e6, cloud: 0xffffff, envInt: 0.92 },
  { name: '선셋 (노을)',     fog: 0xe69f78, fogDens: 0.00078, sky: 0xa2769b, gnd: 0x6b4c4e, hemi: 0.98, sunCol: 0xffa65c, sunInt: 2.24, sunPos: [-140, 52, -75], exp: 1.08, zenith: 0x2c2f68, horizon: 0xffa56e, sunDisc: 0xffe2a8, cloud: 0xffd7be, envInt: 0.80 },
  { name: '야경 (네온)',     fog: 0x0c162d, fogDens: 0.00135, sky: 0x24385c, gnd: 0x162033, hemi: 0.68, sunCol: 0x86b8ff, sunInt: 0.78, sunPos: [60, 115, -75],  exp: 1.24, zenith: 0x060b18, horizon: 0x192a4d, sunDisc: 0xe0eeff, cloud: 0x2c3c5c, envInt: 0.45 },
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
  const rt = pmrem.fromScene(envScene, 0.025, 0.1, 100, {size: 64});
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
const SPAWN_X = LANDMARKS.safehouse.x + 6.6;
const SPAWN_Z = LANDMARKS.safehouse.z + 17;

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
  evadeProgress: 0,
  evadeDuration: 15,
  wantedReason: '',
  policeSpotted: false,
  bustedTimer: 0,
  trespassZone: null,
  trespassTimer: 0,
  trespassWarnBeep: 0,
  aimZoom: false,
  wastedTimer: 0,
  respawnBusted: false,
  respawnDest: LANDMARKS.safehouse,
  respawnFee: 100,
  cutscene: null,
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
  wheelCatIdx: 1,
  wheelSubIdx: [0, 0, 0, 0, 0, 0],
  wheelVecX: 0,
  wheelVecY: 0,
  weapons: createWeaponDefs(),
  player: {
    x: SPAWN_X, y: DOWNTOWN_Y + 0.1, z: SPAWN_Z,
    vx: 0, vy: 0, vz: 0,
    yaw: -2.26, pitch: -0.08, // Facing SE toward red Infernus GT, palm-lined downtown & ocean!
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
    swayX: 0, swayY: 0, lookX:0, lookY:0, ads:0, bob:0, viewY:null,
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

let renderLimit=1,slowTime=0,fastTime=0;
function adjustResolution(dt){
  slowTime=dt>.027?slowTime+dt:Math.max(0,slowTime-dt);
  fastTime=dt<.019?fastTime+dt:0;
  if(slowTime<1.3&&fastTime<4)return;
  const next=clamp(renderLimit+(slowTime>=1.3?-.125:.125),.625,Math.min(window.devicePixelRatio||1,state.settings.resScale));
  slowTime=fastTime=0;
  if(next!==renderLimit)renderer.setPixelRatio(renderLimit=next);
}
function applyGraphicsSettings() {
  const s = state.settings;
  renderer.setPixelRatio(renderLimit=Math.min(window.devicePixelRatio || 1, s.resScale));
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
  const farMap = { near: 720, med: 1480, far: 2800 };
  const fogMul = { near: 1.45, med: 1.0, far: 0.65 };
  camera.far = farMap[s.drawDist] || 1480;
  camera.updateProjectionMatrix();
  const p = TIME_PRESETS[state.timeMode];
  if (scene.fog) scene.fog.density = p.fogDens * (fogMul[s.drawDist] || 1.0);
  if (world && world.syncOceanAtmosphere) {
    world.syncOceanAtmosphere(p, scene.fog ? scene.fog.density : p.fogDens, state.timeMode === 2);
  }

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
    state.evadeProgress = 0;
    if (state.wanted === 0) {
      state.policeSpotted = false;
      entities.clearChopper();
      entities.clearRoadblocks();
    }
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
const urbanPanel=document.getElementById('urbanPanel');
let urban=null,nextReadout=0;
function disableUrban(error){
  console.error('UrbanAI unavailable',error);
  urban=null;
  for(const n of entities.npcs)n.urban=null;
  urbanPanel.textContent='UrbanAI 로드 실패 · 기본 시민 행동 사용 중';
}
try {
  urban=createUrban(urbanBinary,urbanCity,entities.npcs,(w,h)=>{
    if(state.wastedTimer>0 || state.cutscene)return;
    const p = state.player;
    const nearWitness = w && dist2D(w.x, w.z, p.x, p.z) < 52;
    if(h.playerCaused && state.wanted<1 && nearWitness) {
      raiseWanted(1.05,'시민의 경찰 신고');
    } else if (h.playerCaused && state.wanted<1) {
      ui.toast('시민이 신고했지만 이미 현장을 벗어났습니다','#94a3b8');
    } else {
      ui.toast('시민이 위험 상황을 신고했어요','#fed585');
    }
  });
}catch(error){disableUrban(error)}
function updateUrban(dt,p){
  if(!urban)return;
  try{urban.update(dt,p)}catch(error){disableUrban(error);return}
  if(urbanPanel.hidden||state.time<nextReadout)return;
  nextReadout=state.time+.35;
  const stats=urban.stats;
  const heading='UrbanAI 1.0   /   시민 '+stats.count+'명   ·   신고 '+stats.reportCount+'건';
  const near=n=>Math.hypot(n.x-p.x,n.z-p.z);
  const actions={chat:'대화',sit:'착석',phone:'휴대폰',visit:'실내',jog:'달리기',walk:'보행',idle:'대기',ride:'탑승'};
  const rows=entities.npcs.filter(n=>n.urban&&!n.dead).sort((a,b)=>near(a)-near(b)).slice(0,4).map(n=>{
    const u=n.urban,action=n.callTime>0?'신고 전화':n.panicTimer>0?'대피':actions[n.activity]||'이동';
    return u.name+' · '+u.role+' · '+Math.round(near(n))+'m\n'+u.label+' → '+action;
  });
  urbanPanel.textContent=[heading,...rows,'판단 '+stats.decisions+'회    [N] 닫기'].join('\n\n');
}
const viewBounds=new THREE.Frustum(), clipMatrix=new THREE.Matrix4(), bounds=new THREE.Sphere();
function actorVisible(actor,r){
  const eye=camera.position;
  bounds.center.set(actor.x,actor.y+1,actor.z);bounds.radius=r;
  if(!viewBounds.intersectsSphere(bounds))return false;
  const dx=actor.x-eye.x,dz=actor.z-eye.z,d=Math.hypot(dx,dz);
  if(d<22)return true;
  if(d>(r===2?170:300))return false;
  // Only cull when both high corners are obscured. Physics stays active.
  if(state.time>(actor.nextSight||0)||Math.abs(eye.x-actor.eyeX)+Math.abs(eye.z-actor.eyeZ)>3){
    actor.nextSight=state.time+.14;
    actor.eyeX=eye.x;actor.eyeZ=eye.z;
    const top=actor.y+(actor.spec?.h||2);
    const margin=(actor.spec?.l||1.2)*.56/d;
    const clear=k=>world.raycastWorld(eye.x,eye.y,eye.z,dx+k*dz*margin,top-eye.y,dz-k*dx*margin,1)>=1;
    actor.inSight=clear(1)||clear(-1);
  }
  return actor.inSight;
}
function hidden(x,z,r) {
  bounds.center.set(x,world.getGroundHeight(x,z,100)+1,z);
  bounds.radius=r+2;
  return !viewBounds.intersectsSphere(bounds);
}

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
  state.player.recoilAnim = state.player.swingAnim = 0;
  state.player.swayX = state.player.swayY = 0;
  state.player.lookX = state.player.lookY = 0;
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
  if(document.pointerLockElement===canvas)return;
  try {
    const pending=canvas.requestPointerLock();
    pending?.catch(lockFailed);
  } catch { lockFailed(); }
}

function clearInput(){
  for(const k in keys)keys[k]=false;
  mouseDownL=mouseDownR=state.aimZoom=state.wheelOpen=false;
  ui.setWheelOpen(false);
}
function pauseForLock(){
  clearInput();
  if(!state.started||state.paused||state.exited||ui.isModalOpen())return;
  state.paused=true;
  ui.openPause();
}
function lockFailed(){
  if(document.pointerLockElement===canvas||!state.started||state.exited)return;
  pauseForLock();
  document.getElementById('lockNote').textContent='마우스를 고정하지 못했어요. Chrome에서 게임 주소를 직접 열고 잠시 후 계속하기를 눌러 주세요.';
}

function openShopUI(tab = 'guns') {
  clearInput();
  exitLock();
  state.wheelOpen = false;
  
  ui.setWheelOpen(false);
  state.paused=true;
  ui.openShop(tab);
}

function triggerPanic(cx, cz, radius,playerCaused=false) {
  urban?.incident(cx,cz,radius,playerCaused);
  for (const n of entities.npcs) {
    if (!n.dead && !n.ride && !n.isCop && !n.bankGuard && !n.zoneId && !n.stationary && dist2D(n.x, n.z, cx, cz) < radius) {
      n.panicTimer = n.urban ? .55 : 9;
      n.threatOrigin={x:cx,z:cz};
    }
  }
}

function hasCopWitness(target, range = 44) {
  return entities.npcs.some(
    (c) => c.isCop && !c.dead && !c.exit && hasSight(c, target, world, entities.vehicles, -0.35, range)
  ) || entities.vehicles.some(
    (v) => v.isAi && v.spec.isPolice && v.passengers > 0 && !v.dead && hasSight(v, target, world, entities.vehicles, -0.1, range + 6)
  );
}

function raiseWanted(minLevel, reason) {
  state.wantedHeat = Math.min(5, Math.max(state.wantedHeat, minLevel));
  const next = Math.min(5, Math.floor(state.wantedHeat));
  if (next > state.wanted) {
    state.wanted = next;
    sfx.alarm();
    ui.toast(`경찰 수배 ★${state.wanted} — ${reason}`, '#f87171');
  }
  recordSighting(state, state.player);
  state.wantedReason = reason;
  state.policeSpotted = true;
  state.evadeProgress = 0;
  state.evadeDuration = 10 + state.wanted * 4.5;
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

function damagePlayer(amount, label = '', source=null) {
  const p = state.player;
  if (state.wastedTimer > 0 || state.cutscene || p.hurtCd > 0) return;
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
  if(source){
    const dx=source.x-p.x,dz=source.z-p.z;
    p.impactSide=(dx*Math.cos(camera.rotation.y)-dz*Math.sin(camera.rotation.y))/Math.max(1,Math.hypot(dx,dz));
    p.impactTime=state.time;
  }else state.shake = Math.min(0.65, state.shake + 0.24);
  if (p.hp <= 0) triggerWasted(false, label || '치명상');
}

let cutscenePlayerRig = null;

function triggerWasted(busted = false, reason = '') {
  if (state.wastedTimer > 0 || state.cutscene) return;
  state.wastedTimer = 3.1;
  state.respawnBusted = !!busted;
  state.bustedTimer = 0;
  state.wheelOpen = false;
  state.aimZoom = false;
  mouseDownL = mouseDownR = false;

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
  sfx.wastedSting(busted);
}

function endCutscene() {
  const cs = state.cutscene;
  if (!cs) return;
  const p = state.player;
  p.x = cs.endX;
  p.z = cs.endZ;
  p.y = world.getGroundHeight(p.x, p.z, 20) + 0.1;
  p.vx = p.vy = p.vz = 0;
  p.yaw = Math.PI; // Facing south (+Z) out toward the street
  p.pitch = -0.04;
  p.viewY = p.y;
  p.hurtCd = 2.0;
  if (cutscenePlayerRig) cutscenePlayerRig.root.visible = false;
  state.cutscene = null;
  fpMount.visible = !p.vehicle;
  ui.setFade(0);
  ui.setCutscene(false);
}

function updateCutscene(rawDt) {
  const cs = state.cutscene;
  if (!cs) return;
  cs.t += rawDt;
  const u = clamp(cs.t / cs.dur, 0, 1);
  const p = state.player;

  // Fade in smoothly from black at start of hospital/precinct exit cutscene
  if (cs.t < 0.85) ui.setFade(1 - cs.t / 0.85);
  else ui.setFade(0);

  // Player character walks out from doorway (0..82% of cutscene)
  const walkU = clamp(u / 0.82, 0, 1);
  const smoothWalk = walkU * walkU * (3 - 2 * walkU);
  const curX = lerp(cs.startX, cs.endX, smoothWalk);
  const curZ = lerp(cs.startZ, cs.endZ, smoothWalk);
  const curY = world.getGroundHeight(curX, curZ, 20);
  p.x = curX;
  p.z = curZ;
  p.y = curY + 0.05;
  p.yaw = Math.PI;
  p.pitch = -0.04;

  if (cutscenePlayerRig) {
    cutscenePlayerRig.root.position.set(curX, curY, curZ);
    cutscenePlayerRig.root.rotation.y = 0; // Character rig faces +Z at yaw=0
    if (walkU < 0.99) {
      cs.walkPhase += rawDt * 8.2;
      poseCharacterRig(cutscenePlayerRig, 'walk', cs.walkPhase, state.time);
    } else {
      poseCharacterRig(cutscenePlayerRig, 'idle', 0, state.time);
    }
    // Hide 3rd-person avatar just before camera sweeps into 1st-person eye!
    cutscenePlayerRig.root.visible = u < 0.90;
  }

  // Cinematic 2-phase crane/dolly camera -> swoops smoothly into 1st-person eyes!
  if (u < 0.72) {
    const k = u / 0.72;
    const ek = k * k * (3 - 2 * k);
    const camX = curX + lerp(10.5, 2.4, ek);
    const camY = curY + lerp(8.2, 2.2, ek);
    const camZ = curZ + lerp(11.5, 4.4, ek);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(curX, curY + lerp(2.4, 1.45, ek), curZ);
  } else {
    const k = (u - 0.72) / 0.28;
    const ek = k * k * (3 - 2 * k);
    const startCamX = curX + 2.4;
    const startCamY = curY + 2.2;
    const startCamZ = curZ + 4.4;
    const eyeX = curX;
    const eyeY = curY + 1.66;
    const eyeZ = curZ;
    camera.position.set(
      lerp(startCamX, eyeX, ek),
      lerp(startCamY, eyeY, ek),
      lerp(startCamZ, eyeZ, ek)
    );
    const lookX = curX;
    const lookY = lerp(curY + 1.45, eyeY - 0.32, ek);
    const lookZ = lerp(curZ, curZ + 8.0, ek);
    camera.lookAt(lookX, lookY, lookZ);
  }
  camera.fov += (state.settings.fov - camera.fov) * Math.min(1, rawDt * 6);
  camera.updateProjectionMatrix();

  if (cs.t >= cs.dur) endCutscene();
}

function finishRespawn() {
  const p = state.player;
  const dest = state.respawnDest || LANDMARKS.hospital;
  const rx = dest.x;
  const startZ = dest.z + 13.5;
  const endZ = dest.z + 19.5;
  const ry = world.getGroundHeight(rx, startZ, 20) + 0.1;
  p.x = rx; p.y = ry; p.z = startZ;
  p.vx = p.vy = p.vz = 0;
  p.yaw = Math.PI;
  p.pitch = -0.04;
  p.hp = p.maxHp;
  p.armor = Math.max(p.armor, 40);
  p.hurtCd = 2.0;
  p.crouched = false;
  state.wanted = 0;
  state.wantedHeat = 0;
  state.evadeProgress = 0;
  state.policeSpotted = false;
  state.trespassZone = null;
  state.trespassTimer = 0;
  // Reset zone guards to peaceful alert state upon respawn!
  for (const n of entities.npcs) {
    if (n.zoneId || n.bankGuard || n.isCop) {
      n.hostile=n.provoked=n.seesPlayer=false; n.suspicion=n.memory=0; n.lastSeen=null;
    }
  }
  entities.clearChopper();
  entities.clearRoadblocks();
  world.resetVault();
  ui.hideWasted();

  if (!cutscenePlayerRig) {
    cutscenePlayerRig = createCharacterRig('player', textures, { shirt: 0x1e293b, pants: 0x334155 });
    scene.add(cutscenePlayerRig.root);
  }
  cutscenePlayerRig.root.visible = true;
  fpMount.visible = false;

  const title = state.respawnBusted ? 'TCPD 경찰서 석방' : '세인트 베이 병원 퇴원';
  const sub = state.respawnBusted
    ? `보석금 -$${state.respawnFee} · 시프트 시티로 복귀`
    : `응급 치료 완료 · 치료비 -$${state.respawnFee}`;

  state.cutscene = {
    t: 0,
    dur: 5.2,
    startX: rx,
    startZ,
    endX: rx,
    endZ,
    walkPhase: 0,
  };
  ui.setFade(1);
  ui.setCutscene(true, title, sub);
  sfx.respawnChime();
}

function triggerExplosion(cx, cy, cz, radius, force) {
  sfx.explosion();
  vfx.spawnExplosionVisual(cx, cy, cz, radius);
  state.shake = Math.min(1.0, state.shake + 0.75);
  flashLight.position.set(cx, cy + 2.5, cz);
  flashLight.intensity = 10;
  triggerPanic(cx, cz, 44, true);

  for (const n of entities.npcs) {
    if (n.dead || n.ride) continue;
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
    const dx=v.x-cx,dz=v.z-cz,dy=v.y+v.spec.h*.5-cy;
    const d=Math.hypot(dx,dy,dz);
    if(d>=radius)continue;
    if(d>.01 && world.raycastWorld(cx,cy,cz,dx/d,dy/d,dz/d,d)<d-.1)continue;
    blast(v,dx,dz,force*(1-d/radius));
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
  if(v.transfer || v.rider || v.pull?.reserved) {
    ui.toast('승객이 이용 중인 차량입니다.','#ffbd79');return;
  }
  v.pull=null;v.pedal=0;
  p.vehicle = v;
  p.vx = p.vy = p.vz = 0;
  p.x=v.x; p.y=v.y; p.z=v.z;
  p.viewY=null;
  state.aimZoom=mouseDownL=mouseDownR=false;
  v.passengers=0;
  v.sirenOn=false;
  p.vehLookYaw = 0;
  p.vehLookPitch = 0;
  p.driverYaw = 0;
  p.driverPitch = 0;
  p.vehLookIdle = 0;
  p.crouched = false;
  p.inWater = false;
  v.visual.root.visible = false; // Replace exterior shell with crisp 1st-person 360° cockpit!
  mountVehicleCockpit(v);
  fpMount.visible = false;

  if (v.isAi) {
    v.isAi = false;
    v.owned = true;
    if (v.spec.isPolice) {
      raiseWanted(2.1, '경찰차 탈취');
    } else if (hasCopWitness(v, 42)) {
      raiseWanted(1.1, '차량 절도 (경찰 목격)');
    } else {
      triggerPanic(v.x, v.z, 22, true);
    }
  }
  if (v.spec.isHeli) {
    ui.toast(`${v.spec.label} 탑승 · W/S 전후 · A/D 선회 · SPACE 상승 · SHIFT 하강 · F/E 하차`, '#38bdf8');
  } else {
    sfx.horn();
    ui.toast(`${v.spec.label} 탑승 · 마우스/J·L 360° 시점 · U 초기화 · F/E 하차`, '#38bdf8');
  }
}

function exitVehicle(forced = false) {
  const p = state.player;
  const v = p.vehicle;
  if (!v) return;
  if (v.spec.isHeli && !forced) {
    const gh = world.getGroundHeight(v.x, v.z, v.y + 1.5);
    if (v.y - gh > 3.2) {
      ui.toast('착륙 후 하차할 수 있습니다 (SHIFT 하강)', '#fbbf24');
      return;
    }
  }
  const point = v.spec.isHeli
    ? { x: v.x - Math.cos(v.yaw) * (v.spec.w * 0.55 + 1.2), z: v.z + Math.sin(v.yaw) * (v.spec.w * 0.55 + 1.2) }
    : exitPoint(v, entities.vehicles, world);
  if(!point && !forced) {ui.toast('하차할 공간이 부족합니다. 차를 조금 옮겨 주세요.','#ffbd79');return;}
  v.visual.root.visible = true;
  mountVehicleCockpit(null);
  fpMount.visible = true;
  p.vehicle = null;
  p.viewY=null;
  p.yaw = v.yaw + Math.PI;
  p.pitch = 0;

  const {x:ex,z:ez}=point||v;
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
    const dx = p.x - v.x, dz = p.z - v.z;
    if (dx * dx + dz * dz > 24) continue;
    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const localX = dx * cosY - dz * sinY;
    const localZ = dx * sinY + dz * cosY;
    const hw = v.spec.w * 0.5 + pr;
    const hl = v.spec.l * 0.5 + pr;
    if (Math.abs(localX) < hw && Math.abs(localZ) < hl && p.y+1.65>v.y && p.y < v.y + v.spec.h + 0.3) {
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
      if (spd > 9 && v.isAi && (v.vx*nx+v.vz*nz)>1 && state.time>=(v.personCd||0)) {
        v.personCd=state.time+.65;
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
  if (state.wastedTimer > 0 || state.cutscene) return;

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

  const vehicle=reachableVehicle(p);
  if(vehicle) enterVehicle(vehicle);
}

function reachableVehicle(p) {
  let bestV = null, bestD = 7.2;
  for (const v of entities.vehicles) {
    if (v.dead || v.burning || v.transfer || v.rider || v.pull?.reserved) continue;
    const d = dist2D(p.x, p.z, v.x, v.z);
    const lim = (v.spec.isBoat || v.spec.isHeli) ? 6.8 : 4.8;
    if (d < lim && d < bestD && Math.abs(v.y-p.y)<2.5 && (d<.001 ||
        world.raycastWorld(p.x,p.y+1,p.z,(v.x-p.x)/d,0,(v.z-p.z)/d,d)>=d)) {
      bestD=d;bestV=v;
    }
  }
  return bestV;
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
  if (p.vehicle || state.wastedTimer > 0 || state.cutscene || p.fireCd > 0 || p.reloadTimer > 0) return;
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

  // Loud shots alert nearby civilians/cops ONLY if a cop sees/hears up close (silenced stays quiet!)
  if (w.type !== 'melee' && !w.silenced) {
    triggerPanic(p.x, p.z, 26, true);
    const copRightHere = entities.npcs.some((n) => !n.dead && n.isCop && dist2D(n.x, n.z, p.x, p.z) < 14);
    if (copRightHere || hasCopWitness(p, 38)) {
      raiseWanted(1.1, '도심 총기 발포');
    }
  }

  // 1) MELEE (스트리트 피스트 / 캘리 슬러거 배트)
  if (w.type === 'melee') {
    let hitAny = false;
    for (const n of entities.npcs) {
      if (n.dead || n.ride) continue;
      const dx = n.x - p.x, dz = n.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < w.range && d>.001 && Math.abs(p.y-n.y)<1.65 &&
          world.raycastWorld(p.x,p.y+1,p.z,dx/d,0,dz/d,d)>=d && (dx * camForward.x + dz * camForward.z) / (d || 1) > 0.35) {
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

    // Hills can occlude horizontal and upward sight lines too.
    {
      for (let t = .45; t < Math.min(bestT, w.range); t += .55) {
        const tx = rayOrigin.x + rayDir.x * t;
        const ty = rayOrigin.y + rayDir.y * t;
        const tz = rayOrigin.z + rayDir.z * t;
        const gh = Math.max(OCEAN_Y, getTerrainHeight(tx, tz));
        if (ty <= gh) { bestT = t; hitType = gh <= OCEAN_Y + 0.08 ? 'water' : 'ground'; break; }
      }
    }

    // Check NPC Hitboxes (Head vs Torso vs Legs)
    for (const n of entities.npcs) {
      if (n.dead || n.ride) continue;
      // The pelvis moves back as a seated character lowers onto the bench.
      const px=n.x+n.rig.pelvis.position.z*Math.sin(n.yaw);
      const pz=n.z+n.rig.pelvis.position.z*Math.cos(n.yaw);
      const ocx = px - rayOrigin.x, ocz = pz - rayOrigin.z;
      const t = ocx * rayDir.x + (n.y + 1.05 - rayOrigin.y) * rayDir.y + ocz * rayDir.z;
      if (t < 0.4 || t >= bestT) continue;
      const hx = rayOrigin.x + rayDir.x * t;
      const hy = rayOrigin.y + rayDir.y * t;
      const hz = rayOrigin.z + rayDir.z * t;
      const horizD = Math.hypot(hx - px, hz - pz);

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
      const t=rayCar(v,rayOrigin,rayDir);
      if(t>0 && t<bestT) {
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
      entities.ragdollNPC(hitNpc, rayDir.x, 0, rayDir.z, w.dmg * mult, hitZone);

      handleNpcAttacked(hitNpc, w.silenced);
    } else if (hitType === 'veh' && hitVeh) {
      hitSomething = true;
      const wasBurning=hitVeh.burning;
      damageVehicle(hitVeh,w.dmg*.85);
      vfx.spawnSparks(endX, endY, endZ, 6, false);
      if (hitVeh.burning && !wasBurning) {
        ui.toast(`${hitVeh.spec.label} 엔진 화재! 폭발 주의`, '#fb923c');
      }
      if (!hitVeh.dead && hitVeh.spec.isPolice) raiseWanted(1.5, '경찰 차량 파손');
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
  if (n.isGang) {
    // A hit makes this lookout investigate. Other guards must see the player.
    n.memory=4.2;
    n.yaw=Math.atan2(state.player.x-n.x,state.player.z-n.z);
    n.wanderTimer=1;
    n.activity='idle';
    n.lookYaw=n.yaw;
  } else if (n.zoneId) {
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
    // Civilian attacked — requires cop witness or citizen 911 report (no instant psychic stars!)
    const witnessedByCop = hasCopWitness(n, silenced ? 18 : 48) ||
      (!silenced && n.dead && entities.npcs.some((c) => c.isCop && !c.dead && dist2D(c.x, c.z, n.x, n.z) < 24));
    if (witnessedByCop) {
      raiseWanted(n.dead ? 1.5 : 1.1, n.dead ? '시민 살해 (경찰 목격)' : '시민 폭행 (경찰 목격)');
    } else if (n.dead || !silenced) {
      triggerPanic(n.x, n.z, silenced ? 12 : 28, true);
    }
  }
}

function throwGrenade() {
  const p = state.player;
  if (p.vehicle || state.wastedTimer > 0 || state.cutscene) return;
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

let justLockedUntil = 0;

function applyLookDelta(dx, dy) {
  if (state.cutscene) return;
  const p = state.player;
  const mul = 0.00336 * state.settings.sens * (state.aimZoom ? 0.52 : 1.0);
  if (p.vehicle) {
    // Wide 360°-capable head look inside cabin (doors, mirrors, rear seats & rear glass!)
    p.vehLookYaw = clamp(p.vehLookYaw - dx * mul, -2.65, 2.65);
    p.vehLookPitch = clamp(p.vehLookPitch - dy * mul, -0.58, 0.65);
    p.vehLookIdle = 0;
  } else {
    p.yaw -= dx * mul;
    p.pitch = clamp(p.pitch - dy * mul, -1.38, 1.38);
    p.lookX = clamp(p.lookX - dx * 0.00021, -0.019, 0.019);
    p.lookY = clamp(p.lookY + dy * 0.00021, -0.016, 0.016);
  }
}

function updateWheelSelectionFromVector(vx, vy) {
  if (Math.hypot(vx, vy) < 16) return;
  // Angle where 0 = top (-Y), clockwise around 6 sectors (each 60 deg)
  let ang = Math.atan2(vx, -vy);
  if (ang < 0) ang += Math.PI * 2;
  const idx = Math.floor(((ang + Math.PI / 6) % (Math.PI * 2)) / (Math.PI / 3)) % 6;
  // Keep a small dead band at slice boundaries.
  if (Math.abs(angleWrap(ang-state.wheelCatIdx*Math.PI/3))<Math.PI/6+0.075) return;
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
  document.body.classList.toggle('captured',locked);
  if(locked){
    if(state.paused||ui.isModalOpen()||!state.started){exitLock();return;}
    document.getElementById('lockNote').textContent='';
    justLockedUntil=performance.now()+120;
    lastTime=performance.now();
  } else pauseForLock();
});
document.addEventListener('pointerlockerror',lockFailed);

window.addEventListener('keydown', (e) => {
  if (!state.started || state.exited) return;

  // Space skips active respawn cutscene cleanly
  if (state.cutscene) {
    if (e.code === 'Space') {
      e.preventDefault();
      endCutscene();
    }
    return;
  }

  // Allow ESC to toggle Pause / close open modals cleanly
  if (e.code === 'Escape') {
    if (ui.isModalOpen()) {
      ui.closeAllModals();
      state.paused = false;
      requestLock();
    } else if (state.wheelOpen) {
      state.wheelOpen = false;
      ui.setWheelOpen(false);
    } else {
      clearInput();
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
      state.aimZoom=false;
      
      state.wheelVecX = 0;
      state.wheelVecY = 0;
      mouseDownL = false;
      mouseDownR = false;
      ui.setWheelOpen(true, state.wheelCatIdx, state.wheelSubIdx);
    }
    return;
  }

  if (state.wheelOpen) {
    if(e.repeat) return;
    if (e.code === 'KeyQ' || e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); cycleWheelSubWeapon(-1); }
    if (e.code === 'KeyE' || e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); cycleWheelSubWeapon(1); }
    return;
  }

  if (ui.isModalOpen() || state.paused) {
    if (e.code === 'KeyB' || e.code === 'KeyP' || e.code === 'KeyM') {
      ui.closeAllModals();
      state.paused = false;
      requestLock();
    }
    return;
  }

  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;

  if (e.repeat) return;
  if(e.code==='KeyN'){urbanPanel.hidden=!urbanPanel.hidden;nextReadout=0;return;}
  if (e.code === 'KeyF' || e.code === 'KeyE') tryInteractOrVehicle();
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'KeyG') throwGrenade();
  else if (e.code === 'KeyC' && !state.player.vehicle) state.player.crouched = !state.player.crouched;
  else if (e.code === 'KeyM') openShopUI('quick');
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

window.addEventListener('blur',()=>{
  if(!state.started)return;
  pauseForLock();
  exitLock();
});
window.addEventListener('mousemove',e=>{
  if(document.pointerLockElement!==canvas||!state.pointerLocked||state.paused||!state.started||state.exited||ui.isModalOpen())return;
  if(!state.wheelOpen){applyLookDelta(e.movementX,e.movementY);return;}
  state.wheelVecX=clamp(state.wheelVecX+e.movementX,-120,120);
  state.wheelVecY=clamp(state.wheelVecY+e.movementY,-120,120);
  updateWheelSelectionFromVector(state.wheelVecX,state.wheelVecY);
});

canvas.addEventListener('mousedown', (e) => {
  if (!state.started || state.paused || state.exited || ui.isModalOpen()) return;
  if(document.pointerLockElement!==canvas||!state.pointerLocked){requestLock();return;}
  sfx.init();
  if (state.wheelOpen) {
    if (e.button === 0) confirmWheelSelection();
    return;
  }
  if (e.button === 0) {
    if (performance.now() < justLockedUntil) return;
    mouseDownL = true;
    fireCurrentWeapon();
  } else if (e.button === 2) {
    mouseDownR = true;
    state.aimZoom = !state.player.vehicle;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDownL = false;
  if (e.button === 2) { mouseDownR = false; state.aimZoom = false; }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// =========================================================================
// 9. CREATE UI & WIRE SHOP / SETTINGS / TITLE SCREEN CALLBACKS
// =========================================================================
ui = createUI(state, {
  footprints:world.buildingMinimap,
  onStart: () => {
    sfx.init();
    state.started = true;
    fpMount.visible = !state.player.vehicle;
    cockpitAnchor.visible = true;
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
    const atDealer = dist2D(state.player.x, state.player.z, LANDMARKS.carDealer.x, LANDMARKS.carDealer.z) < 25;
    const v = entities.spawnPurchasedVehicle(typeKey, state.player, atDealer);
    if (!v) return ui.toast('근처에 빈 주차 공간이 없습니다. 도로 쪽으로 이동해 주세요.', '#fbbf24');
    state.cash -= sp.price;
    applyGraphicsSettings();
    sfx.cash();
    ui.toast(
      sp.isHeli
        ? `${sp.label} 구매 완료! 가장 가까운 헬리패드에 착륙했습니다`
        : sp.isBoat
          ? `${sp.label} 구매 완료! 해안에 정박되었습니다`
          : `${sp.label} 구매 완료! 가까운 도로에 배달되었습니다`,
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
    state.evadeProgress = 0;
    state.policeSpotted = false;
    state.trespassZone = null;
    state.trespassTimer = 0;
    for (const n of entities.npcs) if (n.zoneId || n.bankGuard || n.isCop) {
      n.hostile=n.provoked=n.seesPlayer=false; n.suspicion=n.memory=0; n.lastSeen=null;
    }
    entities.clearChopper();
    entities.clearRoadblocks();
    ui.toast('수배 해제 완료!', '#38bdf8');
  },
  onCheatUnlockAll: () => {
    for (const w of state.weapons) { w.owned = true; w.mag = w.magSize; w.reserve = w.maxRes; }
    sfx.cash();
    ui.toast('15종 전체 무기 해금 완료! [Tab] 무기창에서 선택하세요', '#4ade80');
  },
  onTeleportLandmark: (key) => {
    const lm = LANDMARKS[key];
    if (!lm) return;
    if (state.player.vehicle) exitVehicle(true);
    const tx = lm.x, tz = lm.z + (lm.arrivalOffset ?? (key === 'summit' ? 4 : 14));
    state.player.x = tx;
    state.player.z = tz;
    state.player.y = Math.max(OCEAN_Y + 0.5, world.getGroundHeight(tx, tz, 80) + 0.2);
    state.player.viewY = state.player.y;
    if (lm.yaw !== undefined) state.player.yaw = lm.yaw;
    state.player.pitch = -0.04;
    state.player.vx = state.player.vy = state.player.vz = 0;
    ui.closeAllModals();
    state.paused = false;
    ui.toast(`${lm.name} 이동 완료!`, '#38bdf8');
    requestLock();
  },
});


// =========================================================================
// 10. SIMULATION UPDATE LOOP (PLAYER FPS, VEHICLES, BOATS, HELIS, AI, WANTED)
// =========================================================================
let policeSpawnTimer = 6.0;
let roadblockTimer = 12.0;
let lastRegionName = state.regionName;

function updatePlayerOnFoot(dt) {
  const p = state.player;
  if (state.wastedTimer > 0 || state.cutscene) return;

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
  world.resolveCollision(p,.48,false);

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
    if (p.y <= gh || (p.onGround && p.vy<=0 && p.y-gh<0.32)) {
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
  if (!v || state.cutscene) return;

  const sp = v.spec;

  // -----------------------------------------------------------------------
  // HELICOPTER FLIGHT MODEL (W/S forward-back, A/D yaw, SPACE up, SHIFT down)
  // -----------------------------------------------------------------------
  if (sp.isHeli) {
    const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const yawIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const ascend = (keys.Space ? 1 : 0) - ((keys.ShiftLeft || keys.ShiftRight) ? 1 : 0);

    // Spool turbine & main rotor RPM
    v.rotorRpm = Math.min(1, (v.rotorRpm || 0) + dt * 0.85);
    const liftMul = clamp((v.rotorRpm - 0.22) / 0.78, 0, 1);

    const ghPre = world.getGroundHeight(v.x, v.z, v.y + 1.8);
    const onGround = v.y <= ghPre + 0.16 && v.vy <= 0.35;

    // Collective vertical thrust & auto-hover damping
    const targetVy = ascend > 0 ? 14.5 * liftMul : ascend < 0 ? -12.5 : 0;
    v.vy += (targetVy - v.vy) * (1 - Math.exp(-dt * 4.4));
    if (v.y > 420 && v.vy > 0) v.vy *= 0.25;

    // Tail rotor yaw
    v.steer += (yawIn - v.steer) * (1 - Math.exp(-dt * 8));
    v.yaw += v.steer * (onGround && ascend <= 0 ? 0.55 : 1.48) * dt;

    // Cyclic horizontal acceleration along heading
    const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
    const canMove = !onGround || ascend > 0;
    const targetSpd = canMove ? throttle * sp.maxSpd * liftMul : 0;
    const accelRate = throttle !== 0 ? 1.85 : 0.92;
    v.vx += (fwdX * targetSpd - v.vx) * (1 - Math.exp(-dt * accelRate));
    v.vz += (fwdZ * targetSpd - v.vz) * (1 - Math.exp(-dt * accelRate));

    const hSpd = Math.hypot(v.vx, v.vz);
    if (hSpd > sp.maxSpd) {
      v.vx = (v.vx / hSpd) * sp.maxSpd;
      v.vz = (v.vz / hSpd) * sp.maxSpd;
    }

    v.x = clamp(v.x + v.vx * dt, -(WORLD_HALF + 320), WORLD_HALF + 320);
    v.z = clamp(v.z + v.vz * dt, -(WORLD_HALF + 320), WORLD_HALF + 320);
    v.y += v.vy * dt;

    // Low-altitude building collision
    if (world.resolveCollision(v, sp.w * 0.55, false) && v.crashCd <= 0) {
      v.crashCd = 0.45;
      sfx.crash();
      damageVehicle(v, 22);
      state.shake = Math.min(0.75, state.shake + 0.32);
    }

    const gh = world.getGroundHeight(v.x, v.z, v.y + 1.8);
    if (v.y <= gh) {
      if (v.vy < -10.5 && v.crashCd <= 0) {
        v.crashCd = 0.5;
        sfx.crash();
        damageVehicle(v, (-v.vy - 9.0) * 14);
        state.shake = Math.min(0.8, state.shake + 0.35);
      }
      v.y = gh;
      v.vy = Math.max(0, v.vy);
      v.vx *= Math.exp(-dt * 6.5);
      v.vz *= Math.exp(-dt * 6.5);
      v.airborne = false;
    } else {
      v.airborne = true;
    }

    if (gh < OCEAN_Y - 0.65 && v.y <= OCEAN_Y + 0.12) {
      vfx.spawnWaterSpray(v.x, OCEAN_Y, v.z, 0, 0);
      v.y = OCEAN_Y - 0.25;
      v.vx *= 0.2; v.vz *= 0.2; v.vy = 0;
      ui.toast('헬기가 바다에 빠졌습니다! 자동 탈출', '#38bdf8');
      exitVehicle(true);
      return;
    }

    // Dynamic nose pitch & banking roll
    const targetPitch = v.airborne ? throttle * 0.24 : 0;
    const targetRoll = v.airborne ? -v.steer * 0.28 : 0;
    v.pitch += (targetPitch - v.pitch) * (1 - Math.exp(-dt * 5.8));
    v.roll += (targetRoll - v.roll) * (1 - Math.exp(-dt * 5.8));
    v.speed = Math.hypot(v.vx, v.vz);
    v.boost = false;
    v.braking = false;

    // 360° Cockpit free-look (I/K/J/L/U)
    const pan = Number(!!keys.KeyJ) - Number(!!keys.KeyL);
    const tilt = Number(!!keys.KeyI) - Number(!!keys.KeyK);
    if (pan || tilt) {
      p.driverYaw = clamp((p.driverYaw || 0) + pan * dt * 1.8, -2.45, 2.45);
      p.driverPitch = clamp((p.driverPitch || 0) + tilt * dt * 1.1, -0.55, 0.55);
    }
    if (keys.KeyU) p.driverPitch = p.driverYaw = p.vehLookYaw = p.vehLookPitch = 0;
    p.vehLookIdle += dt;
    if (!mouseDownR && p.vehLookIdle > 3.2 && v.speed > 4) {
      p.vehLookYaw *= Math.pow(0.08, dt);
      p.vehLookPitch *= Math.pow(0.08, dt);
    }

    p.x = v.x; p.y = v.y; p.z = v.z;
    p.yaw = v.yaw + Math.PI;

    for (const sr of world.stuntRings) {
      if (sr.cooldown <= 0 && Math.hypot(v.x - sr.x, v.y - sr.y, v.z - sr.z) < 7.0) {
        sr.cooldown = 18;
        state.cash += 300;
        sfx.stunt();
        ui.toast('에어 스턴트 링 통과! 보너스 +$300', '#facc15');
      }
    }
    return;
  }

  const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const steerIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
  const handbrake = !!keys.Space;
  const turbo = !!(keys.ShiftLeft || keys.ShiftRight) && throttle > 0;
  v.boost = turbo;
  v.braking = throttle < 0 || handbrake;

  // Allow tyres to regain traction after a collision or landing.
  const onPaved = isOnRoad(v.x, v.z, 2.5);
  const surfaceMul = sp.isBoat ? 1.0 : (onPaved && onPaved.type === 'asphalt') ? 1.0 : sp.isOffroad ? 0.96 : 0.78;
  const traction=!v.airborne && !(v.recovery>0);
  const power=enginePower(v);
  if(traction) stepDrive(v,power?throttle:0,handbrake,turbo && power>.8,surfaceMul*power,dt);

  const steerSpeed = (sp.isMoto ? 3.2 : sp.isBoat ? 1.85 : 2.5) / (1+Math.abs(v.speed)*0.035);
  v.steer += (steerIn - v.steer) * (1-Math.exp(-dt*10));
  const turnFactor = sp.isBoat
    ? clamp(Math.abs(v.speed) / 8 + 0.35, 0.35, 1.1)
    : clamp(Math.abs(v.speed) / 7, 0, 1);
  const dirSign = v.speed >= -0.2 ? 1 : -1;
  if(traction) v.yaw += v.steer * steerSpeed * turnFactor * dirSign * (handbrake ? 1.38 : 1.0) * dt;

  const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
  const grip = !traction ? 0 : sp.isBoat ? 4.8 : (handbrake ? 4.5 : (Math.abs(v.speed)<7 ? 24 : 11) * sp.grip);
  v.vx += (fwdX * v.speed - v.vx) * (1-Math.exp(-dt*grip));
  v.vz += (fwdZ * v.speed - v.vz) * (1-Math.exp(-dt*grip));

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
    moveBody(v,world,dt);
    const gh = world.getGroundHeight(v.x, v.z, v.y);
    if (gh < OCEAN_Y - 0.85 && v.y<0) {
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

  }

  v.wheelRot += v.speed * dt / 0.38;

  // Vehicle 360° free-look (wide J/L & mouse pan so doors and rear cabin are always inspectable!)
  const pan=Number(!!keys.KeyJ)-Number(!!keys.KeyL);
  const tilt=Number(!!keys.KeyI)-Number(!!keys.KeyK);
  if(pan || tilt) {
    p.driverYaw=clamp((p.driverYaw||0)+pan*dt*1.85,-2.45,2.45);
    p.driverPitch=clamp((p.driverPitch||0)+tilt*dt*1.05,-0.50,0.55);
  }
  if(keys.KeyU) p.driverPitch=p.driverYaw=p.vehLookYaw=p.vehLookPitch=0;
  p.vehLookIdle += dt;
  if (!mouseDownR && p.vehLookIdle > 3.0 && Math.abs(v.speed) > 2.5) {
    p.vehLookYaw *= Math.pow(0.06, dt);
    p.vehLookPitch *= Math.pow(0.06, dt);
  }

  // Sync player coords to vehicle seat
  p.x = v.x;
  p.y = v.y;
  p.z = v.z;
  p.yaw = v.yaw+Math.PI;

  // Pay 'n' Spray Drive-In Auto Repair & Wanted Clear!
  const gp = LANDMARKS.garage;
  if (!sp.isBoat && dist2D(v.x, v.z, gp.x, gp.z + 3) < 6.5 && Math.abs(v.speed) < 6 && v.crashCd <= 0) {
    if (v.hp < v.maxHp || state.wanted > 0 || v.burning) {
      v.front=v.back=v.side=0;
      v.hp = v.maxHp;
      v.burning = false;
      v.burnTimer = 0;
      v.crashCd = 4.0;
      const palette = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7, 0xf8fafc, 0x06b6d4];
      const newHex = palette[Math.floor(Math.random() * palette.length)];
      v.visual.paintMat.color.setHex(newHex);
      mountVehicleCockpit(v);
      state.wanted = 0; state.wantedHeat = 0; state.evadeProgress = 0; state.policeSpotted = false;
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

    v.recovery=Math.max(0,(v.recovery||0)-dt);
    if(!v.dead && v.hp<v.maxHp*.52 && Math.random()<dt*5)
      vfx.spawnSmoke(v.x+Math.sin(v.yaw),v.y+1.1,v.z+Math.cos(v.yaw),.6,.7);
    if(v.burning){
      if(Math.random()<dt*26)vfx.spawnFireFlame(v.x,v.y+1,v.z);
      if(!v.warned && v===p.vehicle){
        ui.toast('차량 화재 · F 또는 E로 긴급 하차','#ff754a');
        v.warned=true;
      }
      if(tickFire(v,dt)){
        v.visual.paintMat.color.setHex(0x211e1d);
        if(p.vehicle===v)exitVehicle(true);
        v.vy=4.8;
        triggerExplosion(v.x,v.y+.6,v.z,15,38);
      }
    }else v.warned=false;

    if (v === p.vehicle) {
      entities.updateVehicleVisuals(v, state.time, v.braking, dt);
      continue;
    }

    if (v.spec.isHeli) {
      // Unoccupied helicopter: spool down rotors & settle gently onto pad/ground
      v.rotorRpm = Math.max(0, (v.rotorRpm || 0) - dt * 0.45);
      const drag = Math.exp(-dt * 2.5);
      v.vx *= drag; v.vz *= drag; v.speed *= drag;
      v.pitch *= drag; v.roll *= drag;
      v.x += v.vx * dt; v.z += v.vz * dt;
      const gh = world.getGroundHeight(v.x, v.z, v.y + 1.5);
      if (v.y > gh + 0.02) {
        v.vy -= 14 * dt;
        v.y += v.vy * dt;
        if (v.y <= gh) { v.y = gh; v.vy = 0; v.airborne = false; }
      } else {
        v.y = gh; v.vy = 0; v.airborne = false;
      }
      entities.updateVehicleVisuals(v, state.time, false, dt);
      continue;
    }

    if (v.isAi && !v.spec.isBoat && !v.deployed && !v.burning && !v.airborne && !v.recovery && v.vy<=0) {
      const chase=v.spec.isPolice && state.wanted>=1 && state.wastedTimer<=0;
      v.sirenOn=chase;
      const target=chase ? searchPoint(state,v) : p;
      const distance=driveAI(v,target,list,world,chase,dt);
      if(chase && state.policeSpotted && v.passengers && (!p.vehicle || Math.abs(p.vehicle.speed)<4) && (distance<14 || (v.blockedTime>0.8 && distance<42))) {
        v.speed=Math.max(0,v.speed-38*dt);
        v.braking=true;
        if(v.speed<0.4 && hasSight(v,p,world,list)) deployCrew(v,entities,world);
      }
      entities.updateVehicleVisuals(v,state.time,v.braking,dt);
    } else {
      if(v.deployed) v.sirenOn=state.wanted>0;
      // Parked / unoccupied vehicle coasting to rest
      const drag=Math.exp(-dt*(v.airborne?.04:v.recovery?.78:2.1));
      v.speed*=drag;v.vx*=drag;v.vz*=drag;
      if(v.spec.isBoat){v.x+=v.vx*dt;v.z+=v.vz*dt;v.y=OCEAN_Y;}
      else moveBody(v,world,dt);
      entities.updateVehicleVisuals(v, state.time, false, dt);
    }
  }

  // Re-project both hulls against nearby walls after each pair correction.
  for(let pass=0;pass<3;pass++){
    let changed=false;
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
      const a=list[i],b=list[j];
      if ((a.spec.isHeli && a.airborne) || (b.spec.isHeli && b.airborne)) continue;
      if(!separateCars(a,b))continue;
      changed=true;
      if(!a.spec.isBoat && !a.spec.isHeli)walls(a,world.nearby(a.x,a.z,a.spec.l+a.spec.w));
      if(!b.spec.isBoat && !b.spec.isHeli)walls(b,world.nearby(b.x,b.z,b.spec.l+b.spec.w));
    }
    if(!changed)break;
  }
  for(const v of list){
    if(!v.impact)continue;
    if(v.crashCd<=0){
      v.crashCd=.32;
      vfx.spawnSparks(v.x,v.y+.6,v.z,10);
      if(v===p.vehicle){
        sfx.crash();
        state.shake=Math.min(.85,state.shake+v.impact*.024);
        if(v.impact>14)damagePlayer(Math.min(42,(v.impact-14)*1.25),'차량 충돌');
      }
    }
    v.impact=0;
  }
  if(p.vehicle) { p.x=p.vehicle.x; p.y=p.vehicle.y; p.z=p.vehicle.z; }
}

function updateRestrictedZonesAndWanted(dt) {
  const p = state.player;
  if (state.wastedTimer > 0 || state.cutscene) return;

  // Only the military base has a timed alarm.
  let insideZone = null;
  for (const rz of RESTRICTED_ZONES) {
    if (Math.abs(p.x - rz.cx) < rz.rx && Math.abs(p.z - rz.cz) < rz.rz) {
      insideZone = rz;
      break;
    }
  }

  if(insideZone?.visualOnly) {
    state.trespassZone=insideZone;
    state.trespassTimer=0;
    state.gangAlert=0;
  } else if (insideZone) {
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

  // 2. GTA-Style Wanted Search & Evade (NO timer! Stars flash when spotted, blink while searching, vanish when evaded!)
  const ch = entities.getChopper();
  if (state.wanted > 0) {
    const anyCopSees =
      entities.npcs.some((n) => !n.dead && !n.exit && n.isCop && (
        hasSight(n, p, world, entities.vehicles, -0.25, 58) ||
        (dist2D(n.x, n.z, p.x, p.z) < 15 && hasSight(n, p, world, entities.vehicles, -1, 16))
      )) ||
      entities.vehicles.some((v) => v.isAi && v.spec.isPolice && v.passengers > 0 && !v.dead &&
        hasSight(v, p, world, entities.vehicles, 0.1, 62)) ||
      (!!ch && !ch.crashing && dist2D(ch.x, ch.z, p.x, p.z) < 56 &&
        hasSight(ch, p, world, entities.vehicles, -1, 58));

    state.policeSpotted = anyCopSees || (!!insideZone && !insideZone.visualOnly);
    if (state.policeSpotted) {
      recordSighting(state, p);
      state.evadeDuration = 10 + state.wanted * 4.5;
      state.evadeProgress = 0;
    } else {
      // Out of police sight — stars blink while units search last known area!
      const distFromLast = state.lastReport ? dist2D(p.x, p.z, state.lastReport.x, state.lastReport.z) : 999;
      const highAltBonus = (p.vehicle?.spec?.isHeli && p.y > world.getGroundHeight(p.x, p.z, p.y) + 28) ? 1.35 : 1.0;
      const evadeRate = (distFromLast > 65 ? 1.45 : distFromLast > 28 ? 1.05 : 0.72) * highAltBonus;
      state.evadeProgress += dt * evadeRate;
      if (state.evadeProgress >= state.evadeDuration) {
        state.wanted = 0;
        state.wantedHeat = 0;
        state.evadeProgress = 0;
        state.policeSpotted = false;
        for (const n of entities.npcs) if (n.isCop) n.hostile = false;
        entities.clearChopper();
        entities.clearRoadblocks();
        ui.toast('경찰 수색을 따돌렸습니다!', '#4ade80');
      }
    }

    // Spawn distant road police reinforcements ONLY while actively pursued (never popping while evading!)
    policeSpawnTimer -= dt;
    const activeCops = entities.npcs.filter((n) => !n.dead && n.isCop && dist2D(n.x, n.z, p.x, p.z) < 95).length +
      entities.vehicles.reduce((sum, v) => sum + (!v.dead && v.isAi && v.spec.isPolice && dist2D(v.x, v.z, p.x, p.z) < 115 ? v.passengers : 0), 0);
    const targetCops = Math.min(6, Math.ceil(state.wanted * 1.4));
    const recentlySeen = state.policeSpotted || (state.lastReport && state.time - state.lastReport.time < 5);
    if (state.wanted && recentlySeen && policeSpawnTimer <= 0 && activeCops < targetCops && entities.vehicles.filter((v) => v.reinforcement && v.isAi).length < 6) {
      policeSpawnTimer = Math.max(7.5, 14 - state.wanted * 1.4);
      entities.spawnPoliceReinforcement(state.lastReport, state.wanted >= 3, hidden);
    }

    // Police Chopper at ★4+
    if (state.policeSpotted && state.wanted >= 4 && !entities.getChopper()) entities.spawnChopper(p);
    // Roadblock ahead at ★3+
    roadblockTimer -= dt;
    if (state.policeSpotted && p.vehicle && !p.vehicle.spec.isHeli && state.wanted >= 3 && roadblockTimer <= 0 && entities.roadblocks.length < 3) {
      roadblockTimer = 20;
      const fx = p.vehicle ? Math.sin(p.vehicle.yaw) : -Math.sin(p.yaw);
      const fz = p.vehicle ? Math.cos(p.vehicle.yaw) : -Math.cos(p.yaw);
      const rx = p.x + fx * 68, rz = p.z + fz * 68;
      if (isOnRoad(rx,rz)?.type==='asphalt' && !world.trafficLights.some(l=>Math.hypot(l.x-rx,l.z-rz)<14)) entities.spawnRoadblock(rx, rz, Math.atan2(fx, fz));
    }
  }

  // Retire distant backup without removing purchased or hijacked vehicles.
  for(let i=entities.vehicles.length-1;i>=0;i--) {
    const v=entities.vehicles[i];
    if(v.reinforcement && v.isAi && hidden(v.x,v.z,4) && !v.burning && dist2D(p.x,p.z,v.x,v.z)>(state.wanted?155:85)) {
      scene.remove(v.visual.root);
      entities.vehicles.splice(i,1);
    }
  }
  // Update Police Chopper
  const activeCh = entities.getChopper();
  if (activeCh) {
    activeCh.visual.mainRotor.rotation.y += dt * 26;
    activeCh.visual.tailRotor.rotation.x += dt * 32;
    if (activeCh.crashing) {
      activeCh.vy -= 14 * dt;
      activeCh.y += activeCh.vy * dt;
      activeCh.visual.group.rotation.z += dt * 2.5;
      activeCh.visual.group.position.set(activeCh.x, activeCh.y, activeCh.z);
      if (Math.random() < 0.8) vfx.spawnSmoke(activeCh.x, activeCh.y, activeCh.z, 1, 1.2);
      if (activeCh.y <= Math.max(OCEAN_Y, getTerrainHeight(activeCh.x, activeCh.z)) + 1.5) {
        triggerExplosion(activeCh.x, activeCh.y, activeCh.z, 18, 42);
        entities.clearChopper();
      }
    } else {
      const orbitA = state.time * 0.55;
      const center=searchPoint(state,activeCh);
      const tx = center.x + Math.cos(orbitA) * 34;
      const tz = center.z + Math.sin(orbitA) * 34;
      const ty = Math.max(30, getTerrainHeight(tx, tz) + 24);
      activeCh.x += (tx - activeCh.x) * dt * 1.4;
      activeCh.z += (tz - activeCh.z) * dt * 1.4;
      activeCh.y += (ty - activeCh.y) * dt * 1.6;
      activeCh.yaw = Math.atan2(center.x - activeCh.x, center.z - activeCh.z);
      activeCh.visual.group.position.set(activeCh.x, activeCh.y, activeCh.z);
      activeCh.visual.group.rotation.y = activeCh.yaw;
      activeCh.fireCd -= dt;
      if (state.policeSpotted && activeCh.fireCd <= 0 && hasSight(activeCh,p,world,entities.vehicles,-1,52)) {
        activeCh.fireCd = 2.0;
        vfx.spawnTracer(activeCh.x, activeCh.y - 1.2, activeCh.z, p.x + (Math.random() - 0.5) * 3, p.y + 1, p.z + (Math.random() - 0.5) * 3, 0xf87171);
        if (Math.random() < 0.35) damagePlayer(7, '경찰 헬기 사격',activeCh);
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

    if(rideStep(n,world,dt,state.time)) continue;
    if(n.resident && (n.dead || n.ragdollTimer>0 || n.panicTimer>0 || (n.isCop && state.wanted))) releaseActivity(n);
    if(n.exit) {
      stepExit(n,dt,state.time);
      continue;
    }
    if(n.reinforcement && hidden(n.x,n.z,2) && dist2D(n.x,n.z,p.x,p.z)>(state.wanted?155:85)) {
      scene.remove(n.rig.root);
      list.splice(i,1);
      continue;
    }
    if(n.isCop && !state.wanted) n.hostile=false;
    if(n.shot && !n.ragdollTimer){
      const t=n.shot.age+=dt;
      if(n.dead||t<.38){
        poseCharacterRig(n.rig,'shot',0,state.time,{...n.shot,fall:n.dead});
        n.rig.root.position.set(n.x,n.y,n.z);
        if(n.dead && (n.despawnTimer-=dt)<=0){
          scene.remove(n.rig.root);list.splice(i,1);
          if(!n.stationary&&!n.zoneId&&!n.reinforcement)entities.recycleNPC(p);
        }
        continue;
      }
      n.shot=null;
    }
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
          if (!n.stationary && !n.zoneId && !n.reinforcement) entities.recycleNPC(p);
        }
      }
      continue;
    }

    // Check vehicle hit on NPC
    if (p.vehicle && Math.abs(p.vehicle.speed) > 7.5) {
      if (touchesCar(p.vehicle,n.x,n.z,.36) && Math.abs(n.y - p.vehicle.y) < 2.2) {
        const spd = Math.abs(p.vehicle.speed);
        entities.ragdollNPC(n, p.vehicle.vx * 0.75, 5.5 + spd * 0.2, p.vehicle.vz * 0.75, spd * 3.8);
        vfx.spawnBloodBurst(n.x, n.y, n.z, p.vehicle.vx * 0.05, p.vehicle.vz * 0.05, 1.15);
        handleNpcAttacked(n, false);
        continue;
      }
    }

    const dP = dist2D(n.x, n.z, p.x, p.z);
    if(n.isGang) {
      const atDocks=state.trespassZone?.id===n.zoneId;
      if(noticeIntruder(n,p,world,entities.vehicles,dt,atDocks)) {
        n.attackCd=Math.max(n.attackCd,0.55);
        ui.toast('카르텔 경비원에게 발각됐습니다!', '#fb923c');
      }
      if(atDocks) state.gangAlert=Math.max(state.gangAlert,n.hostile?1:n.suspicion);
    }
    const isEngaging=(n.isCop && state.wanted>=1) || ((n.zoneId || n.bankGuard) && n.hostile);
    if (isEngaging && state.wastedTimer <= 0 && dP < 75) {
      const sees=n.isGang ? n.seesPlayer : hasSight(n,p,world,entities.vehicles,-1,n.isCop ? 65 : 75);
      const target=sees ? p : n.isCop ? searchPoint(state,n) : n.lastSeen || n;
      const arrest=n.isCop && state.wanted===1;
      if (n.isCop && !p.vehicle && sees) nearestCopFootDist = Math.min(nearestCopFootDist, dP);
      const aimYaw = Math.atan2(target.x - n.x, target.z - n.z);
      n.yaw = aimYaw;

      const engageRange = n.isMilitary || n.isSwat ? 36 : n.isGang ? 30 : 26;
      if (sees ? dP>(arrest ? 1.6 : engageRange*0.65) : dist2D(n.x,n.z,target.x,target.z)>1.2) {
        const spd = n.isSwat || n.isMilitary ? 5.6 : 5.1;
        n.vx = Math.sin(aimYaw) * spd;
        n.vz = Math.cos(aimYaw) * spd;
        n.x += n.vx * dt; n.z += n.vz * dt;
        world.resolveCollision(n, 0.45, false);
        n.walkPhase += dt * 10;
        poseCharacterRig(n.rig, 'run', n.walkPhase, state.time, { aim: sees });
      } else {
        poseCharacterRig(n.rig, 'aim', 0, state.time, { aim: true });
      }

      // Line-of-sight ranged fire (fair accuracy & damage!)
      if(sees) n.attackCd-=dt;
      else n.attackCd=Math.max(n.attackCd,0.45);
      if (!arrest && sees && n.attackCd <= 0 && dP < engageRange) {
        n.attackCd = n.isMilitary || n.isSwat ? 0.65 : n.isGang ? 0.85 : 1.05;
        vfx.spawnTracer(n.x, n.y + 1.35, n.z, p.x + (Math.random() - 0.5) * 1.4, p.y + 1.2, p.z + (Math.random() - 0.5) * 1.4, 0xff7b54);
        if (dP < 36) sfx.pistol();
        const hitChance = clamp(0.52 - dP * 0.008 - (p.vehicle ? 0.22 : 0), 0.14, 0.52);
        if (Math.random() < hitChance) {
          const dmg = n.isSwat || n.isMilitary ? 10 : n.isGang ? 8 : 6;
          const src = n.isMilitary ? '포트 메사 군인 사격' : n.isGang ? '카르텔 무장 사격' : 'TCPD 경찰 사격';
          damagePlayer(dmg, src,n);
        }
      }
    } else if(n.callTime>0&&!n.crossing&&!n.pickup){
      n.callTime=Math.max(0,n.callTime-dt);
      n.activity='phone';
      poseCharacterRig(n.rig,'phone',0,state.time,{blend:Math.min(1,n.callTime*4)});
    } else if (n.panicTimer > 0) {
      // Flee away from player
      n.panicTimer -= dt;
      const origin=n.urban?.danger||n.threatOrigin||p;
      const fleeYaw = Math.atan2(n.x-origin.x,n.z-origin.z);
      n.yaw = fleeYaw;
      n.x += Math.sin(fleeYaw) * 6.2 * dt;
      n.z += Math.cos(fleeYaw) * 6.2 * dt;
      world.resolveCollision(n, 0.45, false);
      n.walkPhase += dt * 13;
      poseCharacterRig(n.rig, 'panic', n.walkPhase, state.time);
    } else if (!n.stationary) {
      stroll(n,world,entities.vehicles,dt,state.time);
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

const seatLocal = new THREE.Vector3();

function updateFirstPersonCameraAndRig(dt) {
  const p = state.player;
  const baseFov = state.settings.fov;
  const age=state.time-(p.impactTime??-1);
  const flinch=age<.34?Math.sin(Math.PI*age/.34)*Math.exp(-age*9)*2.9:0;
  const tilt=flinch*(p.impactSide||0)*.038;

  if (p.vehicle) {
    const v = p.vehicle;
    const sp = v.spec;
    const speedRatio = clamp(Math.abs(v.speed) / sp.maxSpd, 0, 1.3);

    // Position 360° cockpit at vehicle centerline and offset camera to RHD driver seat (seatX < 0 = RIGHT side)!
    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const bob = sp.isBoat ? Math.sin(state.time * 2.4 + v.x * 0.08 + v.z * 0.08) * 0.11 : 0;
    if(p.viewY===null || Math.abs(v.y-p.viewY)>1.5) p.viewY=v.y;
    p.viewY+=(v.y-p.viewY)*(1-Math.exp(-17*dt));
    const centerX = v.x + sinY * sp.eyeZ;
    const centerY = p.viewY + sp.eyeY + bob;
    const centerZ = v.z + cosY * sp.eyeZ;

    cockpitAnchor.position.set(centerX, centerY, centerZ);
    cockpitAnchor.rotation.order = 'YXZ';
    cockpitAnchor.rotation.set(v.pitch, v.yaw, v.roll);
    cockpitAnchor.updateMatrixWorld();

    if (activeCockpit) {
      if (activeCockpit.userData.wheel) {
        if (activeCockpit.userData.isHandlebar) {
          activeCockpit.userData.wheel.rotation.y = v.steer * 0.42;
        } else {
          activeCockpit.userData.wheel.rotation.z = -v.steer * 1.45;
        }
      }
      if (activeCockpit.userData.mainRotor) {
        activeCockpit.userData.mainRotor.rotation.y += dt * (1.2 + (v.rotorRpm || 0) * 26);
      }
      if (activeCockpit.userData.cyclic) {
        activeCockpit.userData.cyclic.rotation.x = v.pitch * 1.2;
        activeCockpit.userData.cyclic.rotation.z = -v.roll * 1.2;
      }
    }

    // Offset camera to driver seat (Right-Hand Drive when seatX < 0) in cockpit local space
    seatLocal.set(sp.seatX || 0, 0, 0);
    cockpitAnchor.localToWorld(seatLocal);
    camera.position.copy(seatLocal);
    camera.rotation.order = 'YXZ';
    // Note: vehicle faces +Z when yaw=0, whereas Three.js camera looks down -Z, so add Math.PI!
    camera.rotation.set(
      -v.pitch + (p.driverPitch||0) + p.vehLookPitch + Math.sin(state.time*26) * state.shake * 0.014,
      v.yaw + Math.PI + (p.driverYaw||0) + p.vehLookYaw + Math.cos(state.time*22) * state.shake * 0.014,
      -v.roll * 0.65+tilt
    );

    const targetFov = clamp(baseFov + speedRatio * 8 + (v.boost ? 2 : 0), 60, 108);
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
    const targetBob=moving ? (state.aimZoom ? 0.002 : sprinting ? 0.023 : 0.012) : 0;
    p.bob+=(targetBob-p.bob)*(1-Math.exp(-12*dt));
    const bobY=Math.sin(p.walkPhase*2)*p.bob;
    const bobX=Math.cos(p.walkPhase)*p.bob*0.45;
    const shakeX=Math.sin(state.time*23)*state.shake*0.026;
    const shakeY=Math.cos(state.time*31)*state.shake*0.032;
    if(p.viewY===null || Math.abs(p.viewY-p.y)>0.8 || !p.onGround) p.viewY=p.y;
    p.viewY+=(p.y-p.viewY)*(1-Math.exp(-22*dt));
    const wastedLift = state.wastedTimer > 0 ? clamp((3.1 - state.wastedTimer) * 0.85, 0, 2.2) : 0;
    const wastedTilt = state.wastedTimer > 0 ? clamp((3.1 - state.wastedTimer) * 0.14, 0, 0.35) : 0;
    camera.position.set(
      p.x + Math.cos(p.yaw) * bobX + shakeX,
      p.viewY + p.eyeCurH + bobY - p.landDip + shakeY + wastedLift,
      p.z - Math.sin(p.yaw) * bobX
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.set(p.pitch - flinch * 0.018 - wastedTilt * 0.4, p.yaw, p.strafeRoll + tilt + wastedTilt);

    const w = state.weapons[p.weaponIdx];
    const targetFov = state.aimZoom ? (w.zoomFov || 54) : (baseFov + (sprinting ? 6.5 : 0));
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 11);
    camera.updateProjectionMatrix();
    state.speedLines = sprinting ? 0.22 : 0;

    // 1st-Person Weapon Viewmodel Motion (Sway, Recoil, Reload, Punch Combo, Minigun Spin!)
    const blend=1-Math.exp(-16*dt);
    p.lookX*=Math.exp(-10*dt); p.lookY*=Math.exp(-10*dt);
    p.swayX+=(p.lookX-p.swayX)*blend; p.swayY+=(p.lookY-p.swayY)*blend;
    p.ads+=((state.aimZoom && w.type!=='melee'?1:0)-p.ads)*blend;
    const adsT=p.ads;
    const baseX = lerp(w.id === 0 ? 0.0 : w.minigun ? 0.20 : 0.27, 0.0, adsT);
    const baseY = lerp(w.id === 0 ? -0.22 : w.minigun ? -0.34 : -0.24, -0.175, adsT);
    const baseZ = lerp(w.id === 0 ? -0.44 : -0.46, -0.34, adsT);

    const reloadDip = p.reloadTimer > 0 ? Math.sin((p.reloadTimer / (w.reload || 1)) * Math.PI) * 0.28 : 0;
    const equipDip = flinch*.046+p.equipAnim*p.equipAnim*(3-2*p.equipAnim)*0.24;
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
      p.strafeRoll * 0.8 + reloadDip * 1.1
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
      if (wm.userData.slide) {
        wm.userData.slide.userData.baseZ ??= wm.userData.slide.position.z;
        wm.userData.slide.position.z = wm.userData.slide.userData.baseZ - p.recoilAnim * 0.065;
      }
      if (wm.userData.bolt) {
        wm.userData.bolt.userData.baseZ ??= wm.userData.bolt.position.z;
        wm.userData.bolt.position.z = wm.userData.bolt.userData.baseZ - p.recoilAnim * 0.055;
      }
      if (wm.userData.pump) {
        wm.userData.pump.userData.baseZ ??= wm.userData.pump.position.z;
        const rack = p.swingAnim > 0.12 && p.swingAnim < 0.78 ? Math.sin(((p.swingAnim - 0.12) / 0.66) * Math.PI) * 0.11 : 0;
        wm.userData.pump.position.z = wm.userData.pump.userData.baseZ - rack;
      }
      if (wm.userData.mag) {
        wm.userData.mag.userData.baseY ??= wm.userData.mag.position.y;
        wm.userData.mag.position.y = wm.userData.mag.userData.baseY - reloadDip * 0.45;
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
  if (reg.name !== lastRegionName && state.started && !state.cutscene) {
    lastRegionName = reg.name;
    ui.showDistrictBanner(reg.name, reg.sub);
  }

  // On-demand interact prompt
  let prompt = '';
  if (!p.vehicle && !state.cutscene) {
    for (const it of world.interactables) {
      if (dist2D(p.x, p.z, it.x, it.z) <= it.radius) {
        prompt = it.prompt;
        break;
      }
    }
    if (!prompt) {
      const v=reachableVehicle(p);
      if(v) prompt=`[F / E] ${v.spec.label} 탑승`;
    }
  }
  state.promptText = prompt;
}

// =========================================================================
// 11. MAIN ANIMATION LOOP (With Slow-Mo TimeScale for GTA Wheel & Wasted!)
// =========================================================================
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.075, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  // Title Screen scenic California coastal island camera flyover!
  if (!state.started) {
    if(document.hidden||now-(state.titleFrame||0)<50)return;
    state.titleFrame=now;
    fpMount.visible = cockpitAnchor.visible = false;
    const t = 1.09+Math.sin(now*0.00014)*0.26;
    camera.position.set(Math.cos(t) * 175, 52, Math.sin(t) * 125 + 108);
    camera.lookAt(-55, 15, 58);
    skyDome.position.copy(camera.position);
    world.updateWorld(now * 0.001, rawDt, state.timeMode);
    renderer.render(scene, camera);
    return;
  }

  if (state.paused || state.exited || !state.pointerLocked) return;

  adjustResolution(rawDt);
  const timeScale = state.wastedTimer > 0 ? 0.25 : state.wheelOpen ? 0.22 : 1.0;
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
  if (state.wastedTimer <= 0 && !state.cutscene && p.hp > 0 && p.hp < 50 && state.time - p.lastDamageTime > 5.5) {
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

  // Wasted / Busted slow-mo countdown -> smooth black fade -> hospital/precinct respawn cutscene!
  if (state.wastedTimer > 0) {
    state.wastedTimer -= rawDt;
    if (state.wastedTimer < 0.65 && state.wastedTimer > 0) {
      ui.setFade(clamp((0.65 - state.wastedTimer) / 0.65, 0, 1));
    }
    if (state.wastedTimer <= 0) {
      state.wastedTimer = 0;
      finishRespawn();
    }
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

  camera.updateMatrixWorld();
  viewBounds.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  entities.populateNearby(p,hidden,dt);
  // Update Simulation
  // Cap the physics step even on slower devices.
  const steps=Math.max(1,Math.ceil(dt*60-1e-6));
  for(let k=0;k<steps;k++) {
    if (!state.cutscene) {
      if(p.vehicle) updatePlayerVehicle(dt/steps);
      else updatePlayerOnFoot(dt/steps);
    }
    updateVehiclesAIAndCollisions(dt/steps);
  }
  updateRestrictedZonesAndWanted(dt);
  updateUrban(dt,p);
  updateNPCs(dt);
  world.updateWorld(state.time, dt, state.timeMode, p);


  vfx.updateVFX(
    dt,
    (ev, a, b, c, d, e) => {
      if (ev === 'checkRocket') {
        const r = a;
        for (const n of entities.npcs) if (!n.dead && !n.ride && Math.hypot(r.x - n.x, r.y - (n.y + 1), r.z - n.z) < 1.2) return true;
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

  if (state.cutscene) updateCutscene(rawDt);
  else updateFirstPersonCameraAndRig(rawDt);

  camera.updateMatrixWorld();
  viewBounds.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const n of entities.npcs)if(!n.exit&&!n.ride)n.rig.root.visible=actorVisible(n,2);
  for(const v of entities.vehicles)v.visual.root.visible=v!==p.vehicle&&actorVisible(v,Math.max(4,v.spec.l));
  updateContextPromptsAndRegion();

  // Continuous engine / heli / boat / bike / siren / chopper / minigun sound synthesis
  let vehMode = null, spdRatio = 0, heliRpm = 0;
  if (p.vehicle && !state.cutscene) {
    vehMode = p.vehicle.spec.isHeli ? 'heli' : p.vehicle.spec.isBoat ? 'boat' : p.vehicle.spec.isMoto ? 'moto' : p.vehicle.spec.isSport ? 'sport' : 'car';
    spdRatio = clamp(Math.abs(p.vehicle.speed) / p.vehicle.spec.maxSpd, 0, 1.2);
    heliRpm = p.vehicle.spec.isHeli ? (p.vehicle.rotorRpm || 0) : 0;
  }
  const sirenVol = !state.cutscene && (state.wanted > 0 || (p.vehicle && p.vehicle.sirenOn)) ? (state.policeSpotted || p.vehicle?.sirenOn ? 0.65 : 0.25) : 0;
  const chopperVol = state.cutscene ? 0 : Math.max(entities.getChopper() ? 0.75 : 0, heliRpm * 0.85);
  sfx.updateContinuous(state.time, vehMode, spdRatio, sirenVol, chopperVol, p.minigunSpin, heliRpm);

  ui.updateHUD(rawDt, entities, world);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
