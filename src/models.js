import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x202630, roughness: 0.38, metalness: 0.72 });
const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x353e4a, roughness: 0.28, metalness: 0.84, envMapIntensity: 1.25 });
gunmetalMat.userData.reflective = true;
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf4, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.35 });
chromeMat.userData.reflective = true;
const tireMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.88, metalness: 0.05 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e4, roughness: 0.2, metalness: 0.88, envMapIntensity: 1.2 });
rimMat.userData.reflective = true;
const glassMat = new THREE.MeshStandardMaterial({
  color: 0x162a40, roughness: 0.06, metalness: 0.85,
  transparent: true, opacity: 0.82, envMapIntensity: 1.45,
});
glassMat.userData.reflective = true;
const cockpitGlassMat = new THREE.MeshStandardMaterial({
  color: 0x9bd6ff, roughness: 0.08, metalness: 0.25,
  transparent: true, opacity: 0.14, depthWrite: false,
});
const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xfff0b0, emissiveIntensity: 1.5, roughness: 0.18 });
const plateMat = new THREE.MeshStandardMaterial({ color: 0xf4f1de, roughness: 0.55 });
const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.76, metalness: 0.08 });
const dashScreenMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.9, roughness: 0.2 });
const gaugeGlowMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.1, roughness: 0.25 });

function setShadow(obj, cast = true, recv = true) {
  obj.traverse((c) => {
    if (c.isMesh) {
      c.castShadow = cast;
      c.receiveShadow = recv;
    }
  });
}

// =========================================================================
// 11 DRIVABLE VEHICLES (California Cars, Bikes, Off-Roaders, Police & Boat!)
// =========================================================================
export const VEHICLE_SPECS = {
  sedan:  { label: '로스 세단',       desc: '밸런스 좋은 캘리포니아 4도어 세단',       price: 450,  color: 0x2f7d6e, w: 2.04, h: 1.48, l: 4.58, maxSpd: 35, accel: 28, mass: 1.12, grip: 1.0,  eyeY: 1.24, eyeZ: 0.05, seatX: -0.40 },
  taxi:   { label: '시프트 옐로우 캡', desc: '시프트 시티 도심 옐로우 택시',             price: 550,  color: 0xf7be16, w: 2.06, h: 1.52, l: 4.55, maxSpd: 34, accel: 28, mass: 1.12, grip: 1.0,  eyeY: 1.26, eyeZ: 0.05, seatX: -0.40 },
  sport:  { label: '인페르누스 GT',    desc: '캘리포니아 고성능 슈퍼카',       price: 3200, color: 0xd91f26, w: 2.18, h: 1.20, l: 4.72, maxSpd: 56, accel: 46, mass: 0.96, grip: 1.22, eyeY: 1.04, eyeZ: -0.04, seatX: -0.42, isSport: true },
  muscle: { label: '세이버 V8 머슬',   desc: '슈퍼차저 V8 드리프트 머슬카',              price: 1800, color: 0x1d6ed6, w: 2.14, h: 1.38, l: 4.82, maxSpd: 46, accel: 38, mass: 1.18, grip: 0.94, eyeY: 1.18, eyeZ: -0.02, seatX: -0.41 },
  suv:    { label: '산체스 4x4 레인저', desc: '마운트 시프트 등반 최적화 오프로드 SUV',   price: 1500, color: 0xc2410c, w: 2.24, h: 1.96, l: 4.86, maxSpd: 38, accel: 32, mass: 1.55, grip: 1.16, eyeY: 1.56, eyeZ: 0.12, seatX: -0.44, isOffroad: true, isSuv: true },
  moto:   { label: 'PCJ-600 바이크',   desc: '날렵한 코너링·산악 주행 스포츠 바이크',    price: 950,  color: 0xe11d48, w: 0.88, h: 1.18, l: 2.38, maxSpd: 52, accel: 48, mass: 0.45, grip: 1.28, eyeY: 1.34, eyeZ: -0.10, seatX: 0, isMoto: true, isOffroad: true },
  van:    { label: '메트로 밴',        desc: '튼튼한 화물·팀 수송용 대형 밴',            price: 800,  color: 0xe8edf3, w: 2.26, h: 2.15, l: 5.18, maxSpd: 30, accel: 22, mass: 1.78, grip: 0.92, eyeY: 1.62, eyeZ: 0.72, seatX: -0.45, isVan: true },
  buggy:  { label: '샌드킹 버기',      desc: '해변·산악 점프용 오픈 롤케이지 버기카',     price: 1200, color: 0xf59e0b, w: 2.02, h: 1.44, l: 3.76, maxSpd: 43, accel: 40, mass: 0.82, grip: 1.24, eyeY: 1.22, eyeZ: 0.0,  seatX: -0.36, isBuggy: true, isOffroad: true },
  police: { label: 'TCPD 순찰차',      desc: '사이렌 장착 시프트 시티 경찰 인터셉터',     price: 2400, color: 0x141923, w: 2.12, h: 1.50, l: 4.65, maxSpd: 45, accel: 38, mass: 1.32, grip: 1.10, eyeY: 1.24, eyeZ: 0.05, seatX: -0.41, isPolice: true },
  swat:   { label: 'SWAT 인서전트',    desc: '중장갑 방탄 SWAT 전술 장갑차',              price: 4500, color: 0x202630, w: 2.58, h: 2.35, l: 5.88, maxSpd: 36, accel: 29, mass: 2.8,  grip: 1.05, eyeY: 1.84, eyeZ: 0.55, seatX: -0.50, isPolice: true, isSwat: true, isOffroad: true },
  boat:   { label: '스피더 보트',      desc: '태평양 연안 고속 질주 모터보트 (마리나)',   price: 2200, color: 0xf8fafc, w: 2.45, h: 1.35, l: 6.10, maxSpd: 42, accel: 30, mass: 1.4,  grip: 1.0,  eyeY: 1.44, eyeZ: -0.35, seatX: -0.38, isBoat: true },
  heli:   { label: '매버릭 헬리콥터',  desc: '섬 전역 비행·헬리패드 이착륙 다목적 헬기',  price: 5200, color: 0x0f3b5f, w: 3.10, h: 3.15, l: 7.40, maxSpd: 58, accel: 32, mass: 2.2,  grip: 1.0,  eyeY: 1.52, eyeZ: 1.15, seatX: -0.46, isHeli: true },
};

export const VEHICLE_ORDER = ['sedan', 'taxi', 'moto', 'buggy', 'suv', 'muscle', 'sport', 'van', 'police', 'swat', 'boat', 'heli'];

// Merge only rigid, opaque trim. Hinges, lights and wheels remain independent.
function batchTrim(body) {
  const materials=new Map();
  for(const part of body.children) {
    if(!part.isMesh || part.material.transparent) continue;
    if(!materials.has(part.material)) materials.set(part.material,[]);
    materials.get(part.material).push(part);
  }
  for(const [material,parts] of materials) {
    if(parts.length<2) continue;
    const geos=parts.map(part=>{
      part.updateMatrix();
      return part.geometry.applyMatrix4(part.matrix);
    });
    body.remove(...parts);
    body.add(new THREE.Mesh(mergeGeometries(geos),material));
  }
}

function taperedBox(width,height,length,topWidth,topLength) {
  const geo=new THREE.BoxGeometry(width,height,length);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++) {
    if(pos.getY(i)>0) pos.setXYZ(i,pos.getX(i)*topWidth,pos.getY(i),pos.getZ(i)*topLength);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createVehicleMesh(typeKey) {
  const sp = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paintMat = new THREE.MeshStandardMaterial({
    color: sp.color,
    roughness: sp.isSwat ? 0.52 : 0.16,
    metalness: sp.isSwat ? 0.36 : 0.62,
    envMapIntensity: 1.25,
  });
  paintMat.userData.reflective = true;
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xc21d1d, emissive: 0xff1616, emissiveIntensity: 0.72, roughness: 0.18 });
  const brakeLights = [];
  const wheels = [];
  const doors = [];
  let lightbarRed = null, lightbarBlue = null, redMat = null, blueMat = null;

  // -----------------------------------------------------------------------
  // SPECIAL 1: MOTORCYCLE (PCJ-600)
  // -----------------------------------------------------------------------
  if (sp.isMoto) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 1.32), darkMetalMat);
    frame.position.set(0, 0.62, 0);
    body.add(frame);

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.32, 0.52), gunmetalMat);
    engine.position.set(0, 0.48, 0.08);
    body.add(engine);

    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.72), paintMat);
    tank.position.set(0, 0.88, 0.18);
    tank.rotation.x = -0.14;
    body.add(tank);

    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.48, 0.56), paintMat);
    fairing.position.set(0, 0.86, 0.70);
    fairing.rotation.x = -0.32;
    body.add(fairing);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.28, 0.06), glassMat);
    screen.position.set(0, 1.12, 0.78);
    screen.rotation.x = -0.58;
    body.add(screen);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.82), leatherMat);
    seat.position.set(0, 0.82, -0.34);
    seat.rotation.x = 0.08;
    body.add(seat);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.20, 0.64), paintMat);
    tail.position.set(0, 0.86, -0.68);
    tail.rotation.x = 0.22;
    body.add(tail);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headlightMat);
    hl.position.set(0, 0.88, 0.98);
    body.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.08), brakeMat);
    tl.position.set(0, 0.90, -1.0);
    body.add(tl);
    brakeLights.push(tl);

    // Front forks & handlebars
    for (const s of [-1, 1]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.74, 8), chromeMat);
      fork.position.set(s * 0.14, 0.68, 0.74);
      fork.rotation.x = -0.35;
      body.add(fork);

      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.86, 8), chromeMat);
      exhaust.rotation.x = Math.PI * 0.5 - 0.16;
      exhaust.position.set(s * 0.24, 0.44, -0.44);
      body.add(exhaust);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), darkMetalMat);
    bar.rotation.z = Math.PI * 0.5;
    bar.position.set(0, 1.02, 0.56);
    body.add(bar);

    // 2 Motorcycle Wheels (front & rear)
    for (const [wz, isFront] of [[0.84, true], [-0.80, false]]) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(0, 0.36, wz);
      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.095, 10, 18), tireMat);
      tire.rotation.y = Math.PI * 0.5;
      spinGroup.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.11, 12), rimMat);
      rim.rotation.z = Math.PI * 0.5;
      spinGroup.add(rim);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.38, 0.045), darkMetalMat);
      spinGroup.add(spoke);
      steerPivot.add(spinGroup);
      root.add(steerPivot);
      wheels.push({ steerPivot, spinGroup, isFront });
    }
    setShadow(root, true, true);
    return { root, body, wheels, doors, paintMat, brakeMat, brakeLights, lightbarRed, lightbarBlue, redMat, blueMat };
  }

  // -----------------------------------------------------------------------
  // SPECIAL 2: SPEEDBOAT (Pacific Ocean Watercraft!)
  // -----------------------------------------------------------------------
  if (sp.isBoat) {
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.45, envMapIntensity: 1.2 });
    accentMat.userData.reflective = true;
    const teakMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3b, roughness: 0.72 });

    // Lower hull & pointed fiberglass bow
    const hull = new THREE.Mesh(new THREE.BoxGeometry(sp.w, 0.72, sp.l * 0.68), paintMat);
    hull.position.set(0, 0.36, -0.52);
    body.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(sp.w * 0.68, sp.l * 0.38, 4), paintMat);
    bow.rotation.x = Math.PI * 0.5;
    bow.rotation.y = Math.PI * 0.25;
    bow.scale.set(1.0, 1.0, 0.54);
    bow.position.set(0, 0.46, sp.l * 0.34);
    body.add(bow);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.04, 0.18, sp.l * 0.66), accentMat);
    stripe.position.set(0, 0.58, -0.52);
    body.add(stripe);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.84, 0.10, sp.l * 0.56), teakMat);
    deck.position.set(0, 0.72, -0.55);
    body.add(deck);

    // Side gunwales & rear seat
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, sp.l * 0.64), paintMat);
      rail.position.set(s * (sp.w * 0.44), 0.86, -0.55);
      body.add(rail);
    }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.76, 0.42, 0.64), leatherMat);
    bench.position.set(0, 0.90, -1.78);
    body.add(bench);

    // Curved marine tinted windshield & helm console
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.56, 0.58), leatherMat);
    consoleBox.position.set(0, 0.96, 0.35);
    body.add(consoleBox);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.82, 0.52, 0.08), glassMat);
    ws.position.set(0, 1.24, 0.62);
    ws.rotation.x = -0.52;
    body.add(ws);

    // Rear outboard motor + spinning propeller
    const outboard = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.95, 0.58), darkMetalMat);
    outboard.position.set(0, 0.72, -sp.l * 0.46);
    body.add(outboard);

    const propPivot = new THREE.Group();
    propPivot.position.set(0, 0.18, -sp.l * 0.52);
    const propSpin = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 0.04), chromeMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.46, 0.04), chromeMat);
    propSpin.add(b1, b2);
    propPivot.add(propSpin);
    root.add(propPivot);
    wheels.push({ steerPivot: propPivot, spinGroup: propSpin, isFront: false, isProp: true });

    // Navigation bow lights (red port, green starboard)
    const portL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    portL.position.set(sp.w * 0.34, 0.84, sp.l * 0.24);
    const stbdL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    stbdL.position.set(-sp.w * 0.34, 0.84, sp.l * 0.24);
    body.add(portL, stbdL);

    setShadow(root, true, true);
    return { root, body, wheels, doors, paintMat, brakeMat, brakeLights, lightbarRed, lightbarBlue, redMat, blueMat };
  }

  // -----------------------------------------------------------------------
  // SPECIAL 2B: FLYABLE MAVERICK HELICOPTER (Player Pilotable Aircraft!)
  // -----------------------------------------------------------------------
  if (sp.isHeli) {
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.24, metalness: 0.25 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.30, metalness: 0.42 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.36, metalness: 0.65 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });

    // Lower fuselage belly & streamlined cabin hull
    const belly = new THREE.Mesh(taperedBox(2.22, 0.72, 4.45, 0.96, 0.94), paintMat);
    belly.position.set(0, 1.04, 0.55);
    body.add(belly);

    const upperCab = new THREE.Mesh(taperedBox(2.12, 1.04, 3.35, 0.82, 0.80), paintMat);
    upperCab.position.set(0, 1.88, 0.15);
    body.add(upperCab);

    const turbineDeck = new THREE.Mesh(taperedBox(1.24, 0.48, 2.35, 0.82, 0.84), darkMetalMat);
    turbineDeck.position.set(0, 2.52, -0.35);
    body.add(turbineDeck);

    // Exhaust nozzles
    for (const s of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.65, 10), chromeMat);
      noz.rotation.x = Math.PI * 0.5;
      noz.position.set(s * 0.36, 2.52, -1.62);
      body.add(noz);
    }

    // Panoramic tinted nose bubble canopy + side cabin windows
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.12, 14, 10), glassMat);
    nose.scale.set(0.96, 0.76, 1.24);
    nose.position.set(0, 1.56, 2.10);
    body.add(nose);

    const sideGlass = new THREE.Mesh(taperedBox(2.16, 0.72, 2.60, 0.88, 0.86), glassMat);
    sideGlass.position.set(0, 1.86, 0.60);
    body.add(sideGlass);

    // Crisp white & gold aviation livery stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.20, 3.85), stripeMat);
    stripe.position.set(0, 1.26, 0.35);
    body.add(stripe);
    const goldPin = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.06, 3.85), accentMat);
    goldPin.position.set(0, 1.14, 0.35);
    body.add(goldPin);

    // Tapered tail boom + horizontal stabilizers + swept vertical tail fin
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.48, 4.65, 10), paintMat);
    boom.rotation.x = Math.PI * 0.5;
    boom.position.set(0, 1.72, -3.55);
    body.add(boom);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.08, 0.56), stripeMat);
    hStab.position.set(0, 1.74, -4.65);
    body.add(hStab);

    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 0.96), paintMat);
    vFin.position.set(0, 2.18, -5.65);
    vFin.rotation.x = -0.28;
    body.add(vFin);

    const vTip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.92), accentMat);
    vTip.position.set(0, 2.86, -5.85);
    vTip.rotation.x = -0.28;
    body.add(vTip);

    // Twin tubular landing skids + angled support struts (ground contact at y = 0.0!)
    for (const s of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.55, 8), darkMetalMat);
      skid.rotation.x = Math.PI * 0.5;
      skid.position.set(s * 1.18, 0.07, 0.55);
      body.add(skid);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.55, 8), chromeMat);
      tip.rotation.x = Math.PI * 0.5 - 0.55;
      tip.position.set(s * 1.18, 0.20, 2.98);
      body.add(tip);

      for (const sz of [-0.55, 1.45]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.88, 8), darkMetalMat);
        strut.position.set(s * 0.96, 0.48, sz);
        strut.rotation.z = s * 0.44;
        body.add(strut);
      }
    }

    // Navigation & landing lights
    const noseLight = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), headlightMat);
    noseLight.position.set(0, 0.86, 2.86);
    body.add(noseLight);
    const portL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    portL.position.set(1.16, 1.24, 1.35);
    const stbdL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    stbdL.position.set(-1.16, 1.24, 1.35);
    const tailBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), brakeMat);
    tailBeacon.position.set(0, 3.00, -5.92);
    body.add(portL, stbdL, tailBeacon);
    brakeLights.push(tailBeacon);

    // Rotor mast + 4-blade Main Rotor (independent group for smooth RPM spin!)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.62, 10), chromeMat);
    mast.position.set(0, 2.94, 0.20);
    body.add(mast);

    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 3.22, 0.20);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.30, 0.16, 10), darkMetalMat);
    mainRotor.add(hub);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = (i * Math.PI) / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 4.9), bladeMat);
      blade.position.z = 2.6;
      const bTip = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.048, 0.38), tipMat);
      bTip.position.z = 4.92;
      arm.add(blade, bTip);
      mainRotor.add(arm);
    }
    root.add(mainRotor);

    // Tail Rotor (independent spinning group!)
    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.18, 2.38, -5.74);
    const tHub = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.12, 8), chromeMat);
    tHub.rotation.z = Math.PI * 0.5;
    tailRotor.add(tHub);
    tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.65, 0.16), bladeMat));
    tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 1.65), bladeMat));
    root.add(tailRotor);

    setShadow(root, true, true);
    return {
      root, body, wheels, doors, paintMat, brakeMat, brakeLights,
      lightbarRed, lightbarBlue, redMat, blueMat, mainRotor, tailRotor,
    };
  }

  // -----------------------------------------------------------------------
  // SPECIAL 3: BEACH / MOUNTAIN DUNE BUGGY (Sandking)
  // -----------------------------------------------------------------------
  if (sp.isBuggy) {
    const tub = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.78, 0.44, sp.l * 0.82), paintMat);
    tub.position.set(0, 0.64, 0);
    body.add(tub);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.62, 0.26, 0.95), paintMat);
    nose.position.set(0, 0.78, sp.l * 0.34);
    nose.rotation.x = 0.22;
    body.add(nose);

    const rearEng = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.82), chromeMat);
    rearEng.position.set(0, 0.84, -sp.l * 0.34);
    body.add(rearEng);

    // Tubular black roll-cage bars
    for (const s of [-1, 1]) {
      const aPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.96, 8), darkMetalMat);
      aPost.position.set(s * 0.68, 1.18, 0.48);
      aPost.rotation.x = -0.45;
      body.add(aPost);

      const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.88, 8), darkMetalMat);
      bPost.position.set(s * 0.68, 1.22, -0.68);
      bPost.rotation.x = 0.22;
      body.add(bPost);

      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.32, 8), darkMetalMat);
      topRail.rotation.x = Math.PI * 0.5;
      topRail.position.set(s * 0.68, 1.56, -0.10);
      body.add(topRail);
    }
    const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.14), darkMetalMat);
    roofBar.position.set(0, 1.56, 0.42);
    body.add(roofBar);

    for (const s of [-1, 1]) {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 8), headlightMat);
      fog.rotation.x = Math.PI * 0.5;
      fog.position.set(s * 0.42, 1.66, 0.46);
      body.add(fog);

      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headlightMat);
      hl.position.set(s * 0.44, 0.74, sp.l * 0.49);
      body.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), brakeMat);
      tl.position.set(s * 0.52, 0.78, -sp.l * 0.46);
      body.add(tl);
      brakeLights.push(tl);
    }
  } else {
    // ---------------------------------------------------------------------
    // STANDARD / SPORT / MUSCLE / SUV / VAN / POLICE / SWAT 4-WHEEL VEHICLES
    // ---------------------------------------------------------------------
    const lift = sp.isSuv ? 0.18 : 0;
    const chassisH = sp.isSport ? 0.48 : sp.isSuv ? 0.62 : 0.56;
    const chassis = new THREE.Mesh(taperedBox(sp.w,chassisH,sp.l,sp.isSport?0.94:0.985,0.984),paintMat);
    chassis.position.y = (sp.isSport ? 0.56 : 0.62) + lift;
    body.add(chassis);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.06, 0.14, sp.l * 0.66), darkMetalMat);
    skirt.position.y = 0.35 + lift;
    body.add(skirt);

    const aeroLip = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 1.01, 0.09, 0.36), darkMetalMat);
    aeroLip.position.set(0, 0.32 + lift, sp.l * 0.49);
    body.add(aeroLip);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.92, 0.16, 0.24), darkMetalMat);
    diffuser.position.set(0, 0.34 + lift, -sp.l * 0.49);
    body.add(diffuser);

    const archR = sp.isSwat ? 0.55 : sp.isSuv ? 0.50 : 0.44;
    for (const [ax, az] of [
      [-sp.w * 0.48,  sp.l * 0.31], [ sp.w * 0.48,  sp.l * 0.31],
      [-sp.w * 0.48, -sp.l * 0.31], [ sp.w * 0.48, -sp.l * 0.31],
    ]) {
      const flare = new THREE.Mesh(new THREE.CylinderGeometry(archR, archR, 0.16, 12, 1, false, 0, Math.PI), darkMetalMat);
      flare.rotation.z = Math.PI * 0.5;
      flare.rotation.x = Math.PI * 0.5;
      flare.position.set(ax, archR * 0.88 + lift * 0.4, az);
      body.add(flare);
    }

    if (!sp.isVan && !sp.isSwat) {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.92, 0.16, sp.l * 0.35), paintMat);
      hood.position.set(0, (sp.isSport ? 0.80 : 0.90) + lift, sp.l * 0.27);
      hood.rotation.x = sp.isSport ? 0.11 : 0.06;
      body.add(hood);

      if (!sp.isSuv) {
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.90, 0.14, sp.l * 0.24), paintMat);
        trunk.position.set(0, (sp.isSport ? 0.82 : 0.89) + lift, -sp.l * 0.34);
        trunk.rotation.x = -0.05;
        body.add(trunk);
      }
    }

    let cabY = 1.18 + lift, cabH = 0.62, cabL = sp.l * 0.52, cabZ = -0.18;
    const cabMat = sp.isPolice && !sp.isSwat
      ? new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.20, metalness: 0.38, envMapIntensity: 1.15 })
      : paintMat;
    if (cabMat !== paintMat) cabMat.userData.reflective = true;
    if (sp.isSport) {
      cabY = 0.99; cabH = 0.42; cabL = sp.l * 0.42; cabZ = -0.24;
    } else if (sp.isSuv) {
      cabY = 1.46; cabH = 0.78; cabL = sp.l * 0.66; cabZ = -0.44;
    } else if (sp.isVan) {
      cabY = 1.48; cabH = 1.24; cabL = sp.l * 0.86; cabZ = -0.14;
    } else if (sp.isSwat) {
      cabY = 1.56; cabH = 1.32; cabL = sp.l * 0.82; cabZ = -0.22;
    }

    const taper=sp.isSport?0.57:sp.isSwat || sp.isVan?0.94:sp.isSuv?0.86:0.72;
    const long=cabL*(sp.isSport?1.32:sp.isSwat || sp.isVan?1:1.12);
    const cabin = new THREE.Mesh(taperedBox(sp.w*0.89,cabH,long,0.85,taper),cabMat);
    cabin.position.set(0,cabY,cabZ);
    body.add(cabin);
    const roofCap = new THREE.Mesh(taperedBox(sp.w*0.77,0.075,long*taper,0.93,0.91),cabMat);
    roofCap.position.set(0,cabY+cabH*0.5+0.02,cabZ);
    body.add(roofCap);
    // Flush glazing follows the slant of the roof instead of detached planes.
    const pane=new THREE.Mesh(taperedBox(sp.w*0.903,cabH,long+0.035,0.85,taper),glassMat);
    pane.position.copy(cabin.position);
    body.add(pane);
    for(const side of [-1,1]) {
      const pillar=new THREE.Mesh(new THREE.BoxGeometry(0.057,cabH*1.04,0.095),cabMat);
      pillar.position.set(side*sp.w*0.417,cabY,cabZ-0.18);
      pillar.rotation.z=side*Math.atan(0.067*sp.w/cabH);
      body.add(pillar);
      const stem=new THREE.Mesh(new THREE.BoxGeometry(0.36,0.055,0.08),darkMetalMat);
      stem.position.set(side*sp.w*0.48,cabY-0.12,cabZ+cabL*0.28);
      body.add(stem);
      if(!sp.isPolice) {
        const handle=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.052,0.28),chromeMat);
        handle.position.set(side*sp.w*0.5,0.72+lift,cabZ);
        body.add(handle);
      }
    }
    const bumperMat = sp.isSwat || sp.isSport || sp.isSuv ? darkMetalMat : chromeMat;
    const fb = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.98, 0.22, 0.22), bumperMat);
    fb.position.set(0, 0.44 + lift, sp.l * 0.51);
    body.add(fb);
    const rb = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.98, 0.22, 0.22), bumperMat);
    rb.position.set(0, 0.44 + lift, -sp.l * 0.51);
    body.add(rb);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.50, 0.24, 0.08), darkMetalMat);
    grille.position.set(0, 0.58 + lift, sp.l * 0.50 + 0.02);
    body.add(grille);
    const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.04), plateMat);
    plateF.position.set(0, 0.42 + lift, sp.l * 0.52 + 0.10);
    body.add(plateF);
    const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.04), plateMat);
    plateR.position.set(0, 0.52 + lift, -sp.l * 0.52 - 0.10);
    body.add(plateR);

    for (const s of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.15), sp.isSport ? paintMat : darkMetalMat);
      mirror.position.set(s * (sp.w * 0.5 + 0.08), cabY - 0.10, cabZ + cabL * 0.28);
      body.add(mirror);

      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.44, sp.isSport ? 0.12 : 0.17, 0.08), headlightMat);
      hl.position.set(s * sp.w * 0.34, (sp.isSport ? 0.62 : 0.68) + lift, sp.l * 0.5 + 0.02);
      body.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(sp.isSport ? 0.56 : 0.44, sp.isSport ? 0.12 : 0.18, 0.08), brakeMat);
      tl.position.set(s * sp.w * 0.33, (sp.isSport ? 0.66 : 0.68) + lift, -sp.l * 0.5 - 0.02);
      body.add(tl);
      brakeLights.push(tl);

      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.28, 10), chromeMat);
      ex.rotation.x = Math.PI * 0.5;
      ex.position.set(s * sp.w * 0.28, 0.30 + lift, -sp.l * 0.53);
      body.add(ex);
    }

    // Type-specific trim details
    if (typeKey === 'taxi') {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.30), new THREE.MeshStandardMaterial({ color: 0xfff59d, emissive: 0xffd54f, emissiveIntensity: 1.25 }));
      sign.position.set(0, cabY + cabH * 0.5 + 0.14, cabZ + 0.12);
      body.add(sign);
      const st = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.02, 0.12, sp.l * 0.88), darkMetalMat);
      st.position.set(0, 0.72, 0);
      body.add(st);
    } else if (typeKey === 'sport') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 1.04, 0.07, 0.44), darkMetalMat);
      wing.position.set(0, 1.12, -sp.l * 0.45);
      wing.rotation.x = 0.12;
      body.add(wing);
      for (const s of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.22), darkMetalMat);
        strut.position.set(s * sp.w * 0.30, 0.96, -sp.l * 0.44);
        body.add(strut);
      }
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.48), darkMetalMat);
      intake.position.set(0, 0.86, sp.l * 0.24);
      body.add(intake);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, sp.l * 0.27), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }));
      stripe.position.set(0, 0.884, sp.l * 0.30);
      stripe.rotation.x=0.11;
      body.add(stripe);
    } else if (typeKey === 'muscle') {
      const sMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.26 });
      for (const ox of [-0.26, 0.26]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, sp.l * 0.25), sMat);
        st.position.set(ox, 0.976, sp.l*0.30);
        st.rotation.x=0.06;
        body.add(st);
      }
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.65), chromeMat);
      scoop.position.set(0, 1.04, sp.l * 0.22);
      body.add(scoop);
    } else if (typeKey === 'suv') {
      // Roof rack + rear spare tire + front bullbar
      const rack = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.72, 0.12, cabL * 0.78), darkMetalMat);
      rack.position.set(0, cabY + cabH * 0.5 + 0.12, cabZ);
      body.add(rack);
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 14), tireMat);
      spare.rotation.x = Math.PI * 0.5;
      spare.position.set(0, 1.06, -sp.l * 0.54);
      body.add(spare);
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.74, 0.42, 0.16), darkMetalMat);
      bullbar.position.set(0, 0.82, sp.l * 0.54);
      body.add(bullbar);
    } else if (typeKey === 'van') {
      const band = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.02, 0.24, sp.l * 0.90), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 }));
      band.position.set(0, 0.84, -0.08);
      body.add(band);
    } else if (sp.isPolice) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.64, 0.46, 0.14), darkMetalMat);
      bar.position.set(0, 0.68, sp.l * 0.56);
      body.add(bar);
      if (sp.isSwat) {
        const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 1.0), darkMetalMat);
        hatch.position.set(0, cabY + cabH * 0.5 + 0.08, -0.2);
        body.add(hatch);
      }
      for (const side of [-1,1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side*(sp.w/2+0.035),0,sp.isSwat?1.26:0.89);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.086,0.67,1.24),cabMat);
        panel.position.set(0,0.68,-0.62);
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.055,sp.isSwat?0.92:0.43,1.18),glassMat);
        window.position.set(0,sp.isSwat?1.47:1.23,-0.62);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12,0.055,0.21),darkMetalMat);
        handle.position.set(0,0.95,-1.02);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.094,0.18,1.24),darkMetalMat);
        stripe.position.set(0,0.68,-0.62);
        const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.11,6),gaugeGlowMat);
        badge.rotation.z=Math.PI/2;
        badge.position.set(0,0.68,-0.62);
        pivot.add(panel,window,handle,stripe,badge);
        body.add(pivot);
        doors.push({side,pivot});
      }
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.34), darkMetalMat);
      barBase.position.set(0, cabY + cabH * 0.5 + 0.07, cabZ + 0.12);
      body.add(barBase);
      redMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 0.35, roughness: 0.15 });
      blueMat = new THREE.MeshStandardMaterial({ color: 0x2266ff, emissive: 0x1155ff, emissiveIntensity: 0.35, roughness: 0.15 });
      lightbarRed = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.28), redMat);
      lightbarRed.position.set(-0.38, cabY + cabH * 0.5 + 0.17, cabZ + 0.12);
      body.add(lightbarRed);
      lightbarBlue = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.28), blueMat);
      lightbarBlue.position.set(0.38, cabY + cabH * 0.5 + 0.17, cabZ + 0.12);
      body.add(lightbarBlue);
    }
  }

  if(!sp.isPolice) {
    const pivot=new THREE.Group();
    pivot.position.set(-sp.w/2-.025,0,sp.l*.18);
    const panel=new THREE.Mesh(new THREE.BoxGeometry(.06,.55,1.15),paintMat);
    panel.position.set(0,.65,-.57);
    const glass=new THREE.Mesh(new THREE.BoxGeometry(.04,.35,1.12),glassMat);
    glass.position.set(0,1.1,-.57);
    pivot.add(panel,glass);body.add(pivot);doors.push({side:-1,pivot});
  }
  batchTrim(body);
  // 4 Rotating Wheels (for all 4-wheel cars, SUVs, vans, buggy, police, SWAT)
  const wheelR = sp.isSwat ? 0.50 : (sp.isSuv || sp.isBuggy) ? 0.45 : 0.37;
  const wheelW = sp.isSwat ? 0.36 : (sp.isSuv || sp.isBuggy) ? 0.33 : 0.29;
  const wheelCoords = [
    [-sp.w * 0.49, wheelR,  sp.l * 0.31, true],
    [ sp.w * 0.49, wheelR,  sp.l * 0.31, true],
    [-sp.w * 0.49, wheelR, -sp.l * 0.31, false],
    [ sp.w * 0.49, wheelR, -sp.l * 0.31, false],
  ];
  for (const [wx, wy, wz, isFront] of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 14), tireMat);
    tire.rotation.z = Math.PI * 0.5;
    spinGroup.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, wheelW + 0.03, 10), rimMat);
    rim.rotation.z = Math.PI * 0.5;
    spinGroup.add(rim);
    const spokes=Array.from({length:sp.isSport?5:3},(_,i)=>
      new THREE.BoxGeometry(wheelW+0.055,wheelR*1.07,0.048).rotateX(i*Math.PI/(sp.isSport?5:3)));
    spinGroup.add(new THREE.Mesh(mergeGeometries(spokes),darkMetalMat));
    steerPivot.add(spinGroup);
    root.add(steerPivot);
    wheels.push({ steerPivot, spinGroup, isFront });
  }

  setShadow(root, true, true);
  return { root, body, wheels, doors, paintMat, brakeMat, brakeLights, lightbarRed, lightbarBlue, redMat, blueMat };
}

// =========================================================================
// 1ST-PERSON FULL 360° VEHICLE COCKPIT (Right-Hand Drive Steering, Full
// Doors, Side Mirrors, A/B/C Pillars, Roof, Rear Seats, Rear Deck & Heli!)
// Origin (0,0,0) is centered laterally on the vehicle at driver eye height & eyeZ.
// Camera sits at driver seat local X = sp.seatX (negative = RIGHT side in RHD).
// =========================================================================
export function createCockpitMesh(typeKey, paintHex) {
  const sp = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
  const g = new THREE.Group();
  const hoodMat = new THREE.MeshStandardMaterial({
    color: paintHex ?? sp.color,
    roughness: sp.isSwat ? 0.55 : 0.24,
    metalness: sp.isSwat ? 0.25 : 0.34,
    envMapIntensity: 0.72,
  });
  hoodMat.userData.reflective = true;
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.82, metalness: 0.08 });
  const roofLinerMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.90 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x262a33, roughness: 0.84 });
  const carpetMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.96 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0be97, roughness: 0.65 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const mirrorReflectMat = new THREE.MeshStandardMaterial({ color: 0xcbe4f8, roughness: 0.06, metalness: 0.95, envMapIntensity: 1.5 });
  mirrorReflectMat.userData.reflective = true;

  const finalize = () => {
    // Prevent near-camera frustum culling from ever dropping side/rear cabin panels!
    g.traverse((c) => {
      if (c.isMesh) {
        c.frustumCulled = false;
        c.castShadow = false;
        c.receiveShadow = true;
      }
    });
    return g;
  };

  // -----------------------------------------------------------------------
  // 1) MOTORCYCLE 360° COCKPIT (Handlebars, Fairing, Tank, Mirrors, Rear Tail)
  // -----------------------------------------------------------------------
  if (sp.isMoto) {
    const bars = new THREE.Group();
    bars.position.set(0, -0.30, 0.54);
    const barTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.80, 8), darkMetalMat);
    barTube.rotation.z = Math.PI * 0.5;
    bars.add(barTube);
    for (const s of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.16, 8), leatherMat);
      grip.rotation.z = Math.PI * 0.5;
      grip.position.set(s * 0.34, 0, 0);
      bars.add(grip);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 7, 6), skinMat);
      hand.position.set(s * 0.34, 0.015, -0.02);
      bars.add(hand);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.38, 7), sleeveMat);
      arm.rotation.x = Math.PI * 0.5 - 0.2;
      arm.rotation.z = -s * 0.15;
      arm.position.set(s * 0.37, -0.05, -0.22);
      bars.add(arm);
      const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.02), darkMetalMat);
      mirrorStem.position.set(s * 0.27, 0.08, 0.06);
      bars.add(mirrorStem);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.065, 0.025), darkMetalMat);
      mirror.position.set(s * 0.31, 0.145, 0.06);
      bars.add(mirror);
      const mFace = new THREE.Mesh(new THREE.PlaneGeometry(0.10, 0.05), mirrorReflectMat);
      mFace.position.set(s * 0.31, 0.145, 0.046);
      mFace.rotation.y = Math.PI;
      bars.add(mFace);
    }
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.08), darkMetalMat);
    pod.position.set(0, 0.07, 0.10);
    pod.rotation.x = -0.45;
    bars.add(pod);
    const digi = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.075), dashScreenMat);
    digi.position.set(0, 0.072, 0.058);
    digi.rotation.y = Math.PI;
    digi.rotation.x = 0.45;
    bars.add(digi);
    g.add(bars);
    g.userData.wheel = bars;
    g.userData.isHandlebar = true;

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.30, 0.62), hoodMat);
    cowl.position.set(0, -0.34, 0.90);
    cowl.rotation.x = -0.18;
    g.add(cowl);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.68), hoodMat);
    tank.position.set(0, -0.46, 0.28);
    g.add(tank);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.14, 0.86), leatherMat);
    seat.position.set(0, -0.52, -0.34);
    g.add(seat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.20, 0.68), hoodMat);
    tail.position.set(0, -0.46, -0.78);
    tail.rotation.x = 0.22;
    g.add(tail);
    const shield = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.28), cockpitGlassMat);
    shield.position.set(0, -0.10, 0.88);
    shield.rotation.x = -0.58;
    g.add(shield);
    return finalize();
  }

  // -----------------------------------------------------------------------
  // 2) SPEEDBOAT 360° COCKPIT (Right-Side Starboard Helm, Hull Sides, Stern)
  // -----------------------------------------------------------------------
  if (sp.isBoat) {
    const dx = sp.seatX || -0.38;
    const teakMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3b, roughness: 0.72 });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.30, 0.50), leatherMat);
    dash.position.set(0, -0.40, 0.68);
    g.add(dash);
    const compass = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), gaugeGlowMat);
    compass.position.set(dx, -0.22, 0.72);
    g.add(compass);
    const plotter = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.13), dashScreenMat);
    plotter.position.set(0.18, -0.30, 0.425);
    plotter.rotation.y = Math.PI;
    g.add(plotter);

    const helm = new THREE.Group();
    helm.position.set(dx, -0.30, 0.44);
    helm.rotation.x = 0.35;
    helm.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 18), chromeMat));
    for (let i = 0; i < 4; i++) {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.022, 0.022), chromeMat);
      spk.rotation.z = (i * Math.PI) / 4;
      helm.add(spk);
    }
    for (const s of [-1, 1]) {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 7, 6), skinMat);
      hand.position.set(s * 0.17, 0.02, -0.02);
      helm.add(hand);
    }
    g.add(helm);
    g.userData.wheel = helm;

    const bowDeck = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.14, 2.35), hoodMat);
    bowDeck.position.set(0, -0.44, 2.02);
    bowDeck.rotation.x = 0.04;
    g.add(bowDeck);
    const blueStripe = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.15, 2.35), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 }));
    blueStripe.position.set(0, -0.435, 2.02);
    g.add(blueStripe);
    // Floor deck, side gunwales, rear bench & outboard motor!
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.10, 3.6), teakMat);
    floor.position.set(0, -0.82, -0.45);
    g.add(floor);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 3.8), hoodMat);
      wall.position.set(s * 1.04, -0.56, -0.35);
      g.add(wall);
      const wsPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.06), chromeMat);
      wsPost.position.set(s * 0.98, -0.14, 0.78);
      wsPost.rotation.x = -0.46;
      g.add(wsPost);
    }
    const stern = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.58, 0.22), hoodMat);
    stern.position.set(0, -0.54, -2.18);
    g.add(stern);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.44, 0.62), seatMat);
    bench.position.set(0, -0.56, -1.68);
    g.add(bench);
    const outboard = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.92, 0.56), darkMetalMat);
    outboard.position.set(0, -0.44, -2.42);
    g.add(outboard);
    const wsTop = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.045, 0.045), chromeMat);
    wsTop.position.set(0, 0.12, 0.92);
    g.add(wsTop);
    return finalize();
  }

  // -----------------------------------------------------------------------
  // 3) FLYABLE HELICOPTER 360° COCKPIT (Right Pilot Seat, Cyclic, Overhead Rotor)
  // -----------------------------------------------------------------------
  if (sp.isHeli) {
    const dx = sp.seatX || -0.46; // Real helicopters put Pilot-in-Command on RIGHT seat (-X)!
    // Avionics console + center pedestal + collective lever
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.34, 0.52), leatherMat);
    dash.position.set(0, -0.42, 0.72);
    g.add(dash);
    const centerPed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.86), trimMat);
    centerPed.position.set(0, -0.62, 0.36);
    g.add(centerPed);
    // Multi-function glass cockpit avionics displays (Artificial Horizon, Radar, Gauges)
    for (const mx of [dx - 0.14, dx + 0.14, 0.42]) {
      const mfd = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), dashScreenMat);
      mfd.position.set(mx, -0.34, 0.455);
      mfd.rotation.y = Math.PI;
      g.add(mfd);
    }
    for (const gx of [-0.08, 0.08]) {
      const gDial = new THREE.Mesh(new THREE.CircleGeometry(0.042, 10), gaugeGlowMat);
      gDial.position.set(gx, -0.32, 0.455);
      gDial.rotation.y = Math.PI;
      g.add(gDial);
    }
    // Cyclic control stick in front of right pilot seat (tilts with pitch/roll!)
    const cyclic = new THREE.Group();
    cyclic.position.set(dx, -0.68, 0.34);
    const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 8), darkMetalMat);
    stickShaft.position.y = 0.21;
    const stickGrip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.056), leatherMat);
    stickGrip.position.set(0, 0.42, -0.01);
    const pilotHand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), skinMat);
    pilotHand.position.set(-0.01, 0.43, -0.02);
    cyclic.add(stickShaft, stickGrip, pilotHand);
    g.add(cyclic);
    g.userData.cyclic = cyclic;
    // Left collective lever beside pilot seat
    const coll = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.40, 8), darkMetalMat);
    coll.rotation.x = Math.PI * 0.32;
    coll.position.set(dx + 0.26, -0.52, 0.18);
    g.add(coll);

    // Panoramic cockpit window struts + overhead switch console + full cabin walls & rear bulkhead
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.08, 2.55), roofLinerMat);
    roof.position.set(0, 0.62, -0.45);
    g.add(roof);
    const overhead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.56), darkMetalMat);
    overhead.position.set(0, 0.56, 0.34);
    overhead.rotation.x = 0.22;
    g.add(overhead);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.10, 2.75), carpetMat);
    floor.position.set(0, -0.84, -0.42);
    g.add(floor);
    // Nose chin glass deck & visible landing skids below!
    const chin = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.16, 0.85), hoodMat);
    chin.position.set(0, -0.68, 1.18);
    g.add(chin);
    for (const s of [-1, 1]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.16, 0.07), darkMetalMat);
      aPillar.position.set(s * 0.96, 0.05, 0.88);
      aPillar.rotation.x = -0.34;
      g.add(aPillar);
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.32, 0.14), hoodMat);
      bPillar.position.set(s * 1.00, -0.06, -0.38);
      g.add(bPillar);
      const doorLow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 2.35), trimMat);
      doorLow.position.set(s * 1.00, -0.54, -0.32);
      g.add(doorLow);
      const doorExt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 2.40), hoodMat);
      doorExt.position.set(s * 1.06, -0.54, -0.32);
      g.add(doorExt);
      // Visible skid tip sticking forward under nose!
      const skidVis = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), darkMetalMat);
      skidVis.rotation.x = Math.PI * 0.5;
      skidVis.position.set(s * 1.12, -1.28, 0.85);
      g.add(skidVis);
    }
    // Co-pilot seat (left side +X), rear passenger seats, & rear cabin bulkhead
    const coSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.14), seatMat);
    coSeat.position.set(-dx, -0.34, -0.26);
    g.add(coSeat);
    const coHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.12), seatMat);
    coHead.position.set(-dx, 0.12, -0.26);
    g.add(coHead);
    const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.68, 0.52), seatMat);
    rearBench.position.set(0, -0.44, -1.32);
    g.add(rearBench);
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.48, 0.16), trimMat);
    bulkhead.position.set(0, -0.10, -1.72);
    g.add(bulkhead);

    // Overhead spinning main rotor blades visible through top windshield!
    const rotorDisc = new THREE.Group();
    rotorDisc.position.set(0, 1.45, -0.85);
    const rBladeMat = new THREE.MeshBasicMaterial({ color: 0x11151d, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 4.8), rBladeMat);
      b.rotation.y = (i * Math.PI) / 2;
      b.position.set(Math.sin((i * Math.PI) / 2) * 2.4, 0, Math.cos((i * Math.PI) / 2) * 2.4);
      rotorDisc.add(b);
    }
    g.add(rotorDisc);
    g.userData.mainRotor = rotorDisc;
    return finalize();
  }

  // -----------------------------------------------------------------------
  // 4) FULL 360° 4-WHEEL CAR / SUV / VAN / SPORT / POLICE / SWAT / BUGGY
  //    RIGHT-HAND DRIVE (Steering Wheel & Gauges on RIGHT side x = seatX < 0!)
  // -----------------------------------------------------------------------
  const halfW = sp.w * 0.46;
  const dx = sp.seatX ?? -Math.min(0.46, sp.w * 0.21); // Negative X = Driver's RIGHT side!
  const roofY = sp.isSport ? 0.36 : (sp.isVan || sp.isSwat) ? 0.58 : sp.isSuv ? 0.48 : 0.42;
  const floorY = sp.isSport ? -0.66 : (sp.isVan || sp.isSwat) ? -0.96 : -0.78;
  const cabBackZ = sp.isSport ? -1.15 : (sp.isVan || sp.isSwat) ? -2.35 : sp.isBuggy ? -1.25 : -1.52;
  const dashZ = sp.isSport ? 0.64 : 0.68;

  // Full-width Dashboard + Glovebox + Center Console & Gear Shifter
  const dash = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.02, 0.30, 0.54), leatherMat);
  dash.position.set(0, -0.40, dashZ);
  g.add(dash);
  const dashLower = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.98, 0.28, 0.36), trimMat);
  dashLower.position.set(0, -0.64, dashZ + 0.06);
  g.add(dashLower);

  // Center Console + Armrest + Gear Shifter (at vehicle center x = 0, to driver's LEFT!)
  const consoleTun = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 1.55), trimMat);
  consoleTun.position.set(0, floorY + 0.22, 0.05);
  g.add(consoleTun);
  const shifterBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.06, 10), darkMetalMat);
  shifterBase.position.set(0, floorY + 0.41, 0.32);
  const shifterRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 8), chromeMat);
  shifterRod.position.set(0, floorY + 0.49, 0.32);
  const shifterKnob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), leatherMat);
  shifterKnob.position.set(0, floorY + 0.57, 0.32);
  g.add(shifterBase, shifterRod, shifterKnob);

  // Center GPS / Infotainment Screen (at x = 0, facing rear -Z toward seats!)
  const gpsBezel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.04), darkMetalMat);
  gpsBezel.position.set(0, -0.31, dashZ - 0.27);
  g.add(gpsBezel);
  const gps = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.13), dashScreenMat);
  gps.position.set(0, -0.31, dashZ - 0.292);
  gps.rotation.y = Math.PI;
  g.add(gps);

  // RIGHT-SIDE Instrument Cluster Binnacle + Glowing Gauges (aligned directly with driver at x = dx!)
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.28), leatherMat);
  binnacle.position.set(dx, -0.23, dashZ - 0.04);
  g.add(binnacle);
  for (const gx of [-0.11, 0.11]) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), gaugeGlowMat);
    dial.position.set(dx + gx, -0.23, dashZ - 0.185);
    dial.rotation.y = Math.PI;
    g.add(dial);
  }
  const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.28, 10), darkMetalMat);
  colShaft.rotation.x = Math.PI * 0.5 - 0.24;
  colShaft.position.set(dx, -0.34, dashZ - 0.16);
  g.add(colShaft);

  // RIGHT-SIDE Steering Wheel + Driving Hands (at x = dx, RIGHT of cabin center!)
  const wheelGrp = new THREE.Group();
  wheelGrp.position.set(dx, -0.30, dashZ - 0.26);
  wheelGrp.rotation.x = 0.28;
  wheelGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.022, 8, 20), leatherMat));
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.042, 10), darkMetalMat);
  wheelHub.rotation.x = Math.PI * 0.5;
  wheelGrp.add(wheelHub);
  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.030, 0.02), chromeMat);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.155, 0.02), chromeMat);
  spokeV.position.y = -0.078;
  wheelGrp.add(spokeH, spokeV);
  if (sp.isSport || typeKey === 'muscle') {
    const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.048, 0.048), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    topMark.position.set(0, 0.162, 0);
    wheelGrp.add(topMark);
  }
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 9, 7), skinMat);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.047, 3, 6), skinMat);
    thumb.position.set(-s * 0.028, 0.02, 0.018);
    thumb.rotation.z = -s * 0.35;
    hand.add(thumb);
    hand.position.set(s * 0.160, 0.02, -0.015);
    wheelGrp.add(hand);
  }
  g.add(wheelGrp);
  g.userData.wheel = wheelGrp;

  // Floor Carpet & Foot Pedals on Right Driver Footwell
  const floor = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.02, 0.08, Math.abs(cabBackZ) + 0.95), carpetMat);
  floor.position.set(0, floorY, (cabBackZ + 0.95) * 0.5);
  g.add(floor);
  for (const px of [dx - 0.08, dx + 0.07]) {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.02), chromeMat);
    ped.position.set(px, floorY + 0.18, dashZ + 0.06);
    ped.rotation.x = -0.35;
    g.add(ped);
  }

  // FULL LEFT & RIGHT SIDE DOORS, ARM-RESTS, WINDOW FRAMES, A/B/C PILLARS & SIDE MIRRORS!
  const sideLen = dashZ - cabBackZ + 0.30;
  const sideCenterZ = (dashZ + cabBackZ) * 0.5 + 0.05;
  const beltY = -0.34;
  const doorH = beltY - floorY;

  for (const s of [-1, 1]) {
    // Inner door panel + painted exterior door skin (so looking left/right shows complete solid car sides!)
    const doorIn = new THREE.Mesh(new THREE.BoxGeometry(0.09, doorH, sideLen), trimMat);
    doorIn.position.set(s * halfW, floorY + doorH * 0.5, sideCenterZ);
    g.add(doorIn);

    const doorOut = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH + 0.08, sideLen + 0.18), hoodMat);
    doorOut.position.set(s * (halfW + 0.07), floorY + doorH * 0.5, sideCenterZ);
    g.add(doorOut);

    // Padded door armrest & chrome door handle
    const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.72), leatherMat);
    armRest.position.set(s * (halfW - 0.05), beltY - 0.14, 0.05);
    g.add(armRest);
    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.14), chromeMat);
    doorHandle.position.set(s * (halfW - 0.055), beltY - 0.04, 0.22);
    g.add(doorHandle);

    // A-Pillar (windshield side frame)
    const aH = roofY - beltY + 0.14;
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, aH * 1.18, 0.08), sp.isBuggy ? darkMetalMat : trimMat);
    aPillar.position.set(s * (halfW - 0.04), (roofY + beltY) * 0.5, dashZ - 0.04);
    aPillar.rotation.x = -0.38;
    aPillar.rotation.z = s * 0.10;
    g.add(aPillar);

    // B-Pillar (center side pillar behind front doors)
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, aH, 0.14), sp.isBuggy ? darkMetalMat : trimMat);
    bPillar.position.set(s * (halfW - 0.02), (roofY + beltY) * 0.5, -0.44);
    bPillar.rotation.z = s * 0.08;
    g.add(bPillar);

    // C-Pillar (rear corner pillar framing rear window)
    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.10, aH * 1.12, 0.22), sp.isBuggy ? darkMetalMat : hoodMat);
    cPillar.position.set(s * (halfW - 0.04), (roofY + beltY) * 0.5, cabBackZ + 0.12);
    cPillar.rotation.x = sp.isVan || sp.isSwat ? 0.05 : 0.34;
    cPillar.rotation.z = s * 0.10;
    g.add(cPillar);

    // Top side roof rail connecting A -> B -> C pillars
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.075, sideLen - 0.14), sp.isBuggy ? darkMetalMat : roofLinerMat);
    topRail.position.set(s * (halfW - 0.07), roofY, sideCenterZ - 0.08);
    g.add(topRail);

    // Exterior Side Mirror (visible outside left & right windows!)
    if (!sp.isBuggy) {
      const mStem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.06), darkMetalMat);
      mStem.position.set(s * (halfW + 0.11), beltY + 0.06, dashZ - 0.12);
      const mHousing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.11), sp.isSport ? hoodMat : darkMetalMat);
      mHousing.position.set(s * (halfW + 0.22), beltY + 0.10, dashZ - 0.12);
      const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.095), mirrorReflectMat);
      mGlass.position.set(s * (halfW + 0.22), beltY + 0.10, dashZ - 0.178);
      mGlass.rotation.y = Math.PI;
      g.add(mStem, mHousing, mGlass);
    }
  }

  // ROOF HEADLINER + SUN VISORS + CENTER REARVIEW MIRROR (or Buggy Roll-Cage Crossbars)
  if (sp.isBuggy) {
    for (const rz of [0.36, -0.44, -1.18]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, halfW * 1.92, 8), darkMetalMat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.set(0, roofY, rz);
      g.add(bar);
    }
  } else {
    const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.92, 0.07, sideLen - 0.26), roofLinerMat);
    roofPanel.position.set(0, roofY + 0.02, sideCenterZ - 0.12);
    g.add(roofPanel);
    const roofExt = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.88, 0.05, sideLen - 0.24), hoodMat);
    roofExt.position.set(0, roofY + 0.07, sideCenterZ - 0.12);
    g.add(roofExt);
    const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.96, 0.08, 0.24), leatherMat);
    frontHeader.position.set(0, roofY - 0.01, dashZ - 0.18);
    g.add(frontHeader);
    // Center rearview mirror hanging from windshield header
    const rvStem = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.025), darkMetalMat);
    rvStem.position.set(0, roofY - 0.06, dashZ - 0.12);
    const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.068, 0.03), darkMetalMat);
    rvMirror.position.set(0, roofY - 0.11, dashZ - 0.14);
    const rvFace = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.056), mirrorReflectMat);
    rvFace.position.set(0, roofY - 0.11, dashZ - 0.157);
    rvFace.rotation.y = Math.PI;
    g.add(rvStem, rvMirror, rvFace);
    // Subtle dome light
    const domeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.10), gaugeGlowMat);
    domeL.position.set(0, roofY - 0.02, -0.25);
    g.add(domeL);
  }

  // LEFT PASSENGER SEAT (+X), DRIVER SEAT BACKREST & FULL REAR BENCH + REAR DECK / TRUNK!
  const addSeat = (sx, sz) => {
    const cush = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.54), seatMat);
    cush.position.set(sx, floorY + 0.24, sz + 0.12);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.14), seatMat);
    back.position.set(sx, floorY + 0.58, sz - 0.16);
    back.rotation.x = -0.14;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), seatMat);
    head.position.set(sx, floorY + 0.98, sz - 0.20);
    g.add(cush, back, head);
  };
  // Passenger seat on LEFT (+|dx|) and driver seat backrest behind camera so looking back feels real!
  addSeat(-dx, -0.05);
  const drvBack = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.52, 0.12), seatMat);
  drvBack.position.set(dx, floorY + 0.52, -0.28);
  drvBack.rotation.x = -0.14;
  g.add(drvBack);

  // Rear passenger bench seat (or rear cargo partition in Van/SWAT)
  if (!sp.isSport && !sp.isBuggy) {
    const rCush = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.84, 0.20, 0.56), seatMat);
    rCush.position.set(0, floorY + 0.26, cabBackZ + 0.56);
    const rBack = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.84, 0.58, 0.16), seatMat);
    rBack.position.set(0, floorY + 0.62, cabBackZ + 0.26);
    rBack.rotation.x = -0.12;
    g.add(rCush, rBack);
    for (const hx of [-halfW * 0.55, halfW * 0.55]) {
      const rh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.11), seatMat);
      rh.position.set(hx, beltY + 0.14, cabBackZ + 0.24);
      g.add(rh);
    }
  }

  // Rear Parcel Shelf, Rear Window Frame & Exterior Rear Deck / Trunk / Spoiler!
  const rearLower = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.02, doorH + 0.06, 0.22), trimMat);
  rearLower.position.set(0, floorY + doorH * 0.5, cabBackZ);
  g.add(rearLower);
  const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.92, 0.09, 0.14), sp.isBuggy ? darkMetalMat : roofLinerMat);
  rearHeader.position.set(0, roofY - 0.01, cabBackZ + 0.16);
  g.add(rearHeader);

  if (sp.isBuggy) {
    const rearEng = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.54, 0.80), chromeMat);
    rearEng.position.set(0, beltY + 0.02, cabBackZ - 0.45);
    g.add(rearEng);
  } else if (sp.isVan || sp.isSwat) {
    // Solid rear doors with rear window frame
    const backDoors = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.02, doorH + 0.12, 0.14), hoodMat);
    backDoors.position.set(0, floorY + doorH * 0.5, cabBackZ - 0.08);
    g.add(backDoors);
  } else {
    // Painted rear trunk deck stretching behind rear window!
    const trunkDeck = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.98, 0.14, sp.isSuv ? 0.46 : 0.96), hoodMat);
    trunkDeck.position.set(0, beltY - 0.04, cabBackZ - (sp.isSuv ? 0.24 : 0.48));
    g.add(trunkDeck);
    if (typeKey === 'sport') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.15, 0.06, 0.38), darkMetalMat);
      wing.position.set(0, beltY + 0.26, cabBackZ - 0.84);
      g.add(wing);
    } else if (sp.isSuv) {
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.24, 12), tireMat);
      spare.rotation.x = Math.PI * 0.5;
      spare.position.set(0, beltY + 0.08, cabBackZ - 0.44);
      g.add(spare);
    }
  }

  // Visible Painted Car Hood + Front Fender Shoulders stretching out ahead!
  if (!sp.isVan && !sp.isSwat) {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.88, 0.10, 1.44), hoodMat);
    hood.position.set(0, -0.44, dashZ + 0.90);
    hood.rotation.x = 0.06;
    g.add(hood);
    for (const s of [-1, 1]) {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.44), hoodMat);
      fender.position.set(s * (halfW * 0.95), -0.40, dashZ + 0.88);
      fender.rotation.x = 0.06;
      g.add(fender);
    }
    if (typeKey === 'muscle') {
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.54), chromeMat);
      blower.position.set(0, -0.32, dashZ + 0.82);
      g.add(blower);
    }
  }
  return finalize();
}

// =========================================================================
// STYLIZED CHARACTER RIGS (Civilian, Cop, Guard, SWAT, Military, Cartel Gang)
// =========================================================================
export function createCharacterRig(role, textures, opts = {}) {
  const isSwat = role === 'swat';
  const isMil = role === 'military';
  const isGang = role === 'gang';
  const isCop = role === 'cop' || isSwat;
  const isGuard = role === 'guard';
  const isPlayer = role === 'player';

  const shirtColor = opts.shirt ?? (
    isMil ? 0x4b5d3b : isGang ? 0x991b1b : isSwat ? 0x1e2430 : isCop ? 0x1d4080 : isGuard ? 0x364152 : 0xd94646
  );
  const pantsColor = opts.pants ?? (
    isMil ? 0x3f4c32 : isGang ? 0x18181b : isSwat ? 0x141820 : isCop ? 0x162238 : isGuard ? 0x1f2937 : 0x334155
  );
  const skinColor = opts.skin ?? 0xf3c39f;
  const hairColor = opts.hair ?? 0x2e2119;

  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: (isCop || isGuard || isMil) ? 0x141820 : 0x3b4252, roughness: 0.48 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 });
  const armorMat = new THREE.MeshStandardMaterial({ color: isMil ? 0x34422a : 0x262d3a, roughness: 0.50, metalness: 0.30 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.88, roughness: 0.18, envMapIntensity: 1.3 });
  goldMat.userData.reflective = true;

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.84;
  root.add(pelvis);

  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.20, 0.28), pantsMat);
  hips.position.y = -0.02;
  pelvis.add(hips);

  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.30, 3, 8), shirtMat);
  chest.scale.set(1.12, 1.0, 0.76);
  chest.position.y = 0.34;
  torso.add(chest);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.09, 8), darkMetalMat);
  belt.scale.set(1.08, 1.0, 0.76);
  belt.position.y = 0.08;
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.05), goldMat);
  buckle.position.set(0, 0.08, 0.18);
  torso.add(buckle);

  if (isSwat || isMil) {
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.40), armorMat);
    vest.position.y = 0.36;
    torso.add(vest);
    for (const s of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), armorMat);
      pad.position.set(s * 0.29, 0.54, 0);
      torso.add(pad);
    }
  } else if (isCop || isGuard) {
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.10, 0.04), goldMat);
    badge.position.set(-0.12, 0.44, 0.18);
    torso.add(badge);
  } else if (isGang) {
    // Gold chain on cartel guard
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 12), goldMat);
    chain.position.set(0, 0.54, 0.16);
    chain.rotation.x = 0.35;
    torso.add(chain);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.14, 7), skinMat);
  neck.position.y = 0.68;
  torso.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.89;
  torso.add(head);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 7), skinMat);
  headMesh.scale.set(1.0, 1.04, 0.96);
  head.add(headMesh);

  const faceKey = isMil ? 'military' : isGang ? 'gang' : isSwat ? 'swat' : isCop ? 'cop' : isGuard ? 'guard' : (opts.dark ? 'civilianDark' : 'civilian');
  const faceMat = new THREE.MeshBasicMaterial({ map: textures.faces[faceKey] || textures.faces.civilian, transparent: true, depthWrite: false });
  const faceGeo = new THREE.SphereGeometry(0.245, 10, 7, Math.PI * 0.5 - 0.88, 1.76, Math.PI * 0.5 - 0.68, 1.38);
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.scale.set(1.0, 1.04, 0.96);
  head.add(faceMesh);

  if (isSwat || isMil) {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.27, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.58), armorMat);
    helm.position.y = 0.03;
    head.add(helm);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.11, 0.14),
      new THREE.MeshStandardMaterial({
        color: isMil ? 0xca8a04 : 0x3b82f6,
        emissive: isMil ? 0x854d0e : 0x1d4ed8,
        emissiveIntensity: 0.42, roughness: 0.15, metalness: 0.8,
      })
    );
    visor.position.set(0, 0.04, 0.21);
    head.add(visor);
  } else if (isCop || isGuard) {
    const capMat = new THREE.MeshStandardMaterial({ color: isGuard ? 0x334155 : 0x0f2554, roughness: 0.52 });
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.14, 9), capMat);
    crown.position.y = 0.18;
    head.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 8, 1, false, -0.9, 1.8), darkMetalMat);
    brim.position.set(0, 0.13, 0.10);
    head.add(brim);
  } else {
    const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.78 });
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.256, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
    hairTop.position.set(0, 0.03, -0.02);
    head.add(hairTop);
    if (isGang) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 }));
      band.position.y = 0.13;
      head.add(band);
    }
  }

  if (role === 'civilian') {
    root.scale.setScalar(0.94+Math.random()*0.1);
    if (Math.random()<0.34) {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.43,0.49,0.21),pantsMat);
      pack.position.set(0,0.35,-0.22);
      torso.add(pack);
      for (const s of [-1,1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055,0.51,0.08),pantsMat);
        strap.position.set(s*0.16,0.39,0.133);
        torso.add(strap);
      }
    }
    if (Math.random()<0.3) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.26,0.14,10),shirtMat);
      cap.position.y=0.185;
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.39,0.035,0.26),shirtMat);
      brim.position.set(0,0.13,0.22);
      head.add(cap,brim);
    }
  }

  const mkArm = (side) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.295, 0.51, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.108, 7, 5), shirtMat);
    piv.add(shoulder);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.34, 2, 6), shirtMat);
    limb.position.y = -0.23;
    piv.add(limb);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.088, 6, 5), skinMat);
    hand.position.y = -0.49;
    piv.add(hand);
    torso.add(piv);
    return piv;
  };
  const leftArm = mkArm(1);
  const rightArm = mkArm(-1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.49, 0.04);
  weaponMount.rotation.x = Math.PI * 0.5;
  rightArm.add(weaponMount);

  const mkLeg = (side) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.135, 0.02, 0);
    const knee=new THREE.Group();
    knee.position.y=-.37;
    piv.add(knee);piv.userData.knee=knee;
    for(const parent of [piv,knee]) {
      const part=new THREE.Mesh(new THREE.CapsuleGeometry(.102,.195,2,6),pantsMat);
      part.position.y=-.183;parent.add(part);
    }
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.12, 0.31), shoeMat);
    shoe.position.set(0, -0.71, 0.055);
    shoe.position.y+=.37;knee.add(shoe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.045, 0.32), soleMat);
    sole.position.set(0, -0.78, 0.055);
    sole.position.y+=.37;knee.add(sole);
    pelvis.add(piv);
    return piv;
  };
  const leftLeg = mkLeg(1);
  const rightLeg = mkLeg(-1);

  setShadow(root, isPlayer, true);
  const phone=new THREE.Mesh(new THREE.BoxGeometry(.11,.185,.024),darkMetalMat);
  const screen=new THREE.Mesh(new THREE.BoxGeometry(.095,.16,.01),gaugeGlowMat);
  screen.position.z=-.015;phone.add(screen);phone.position.set(.01,-.55,.015);
  phone.rotation.x=1.65;rightArm.add(phone);phone.visible=false;
  return { root, phone, pelvis, torso, head, leftArm, rightArm, leftLeg, rightLeg, weaponMount };
}

export function poseCharacterRig(rig, moveState, phase, time, extra = {}) {
  const { aimPitch = 0, aim = false, rPitch = 0, rRoll = 0, seed = 0 } = extra;
  rig.head.rotation.set(0, 0, 0);
  rig.phone.visible=false;
  rig.pelvis.position.z=0;
  for(const leg of [rig.leftLeg,rig.rightLeg]) leg.userData.knee.rotation.x=0;

  rig.pelvis.rotation.set(0,0,0);
  if(moveState==='shot'){
    const {age,side,forward,zone,fall}=extra;
    const u=Math.min(1,age/.38),pulse= Math.sin(u*Math.PI)*(1-u)*1.65;
    const q=fall?Math.min(1,Math.max(0,(age-.06)/.58)):0;
    const drop=q*q*(3-2*q),bend=zone==='limb'?.23:.075;
    rig.pelvis.position.set(0,.79-.55*drop-bend*pulse,0);
    rig.pelvis.rotation.order='YXZ';
    rig.pelvis.rotation.y=Math.atan2(side,forward)*drop;
    rig.pelvis.rotation.x=1.54*drop;
    rig.torso.rotation.set(forward*pulse*.43,side*.19*pulse,-side*pulse*.39);
    rig.head.rotation.x=forward*pulse*(zone==='head'?.49:.16);
    rig.leftArm.rotation.set(-pulse*.86,0,.1+.42*drop+.18*pulse);
    rig.rightArm.rotation.set(-pulse*.65,0,-.1-.29*drop-.2*pulse);
    for(const [leg,sign] of [[rig.leftLeg,1],[rig.rightLeg,-1]]){
      leg.rotation.set(-bend*2.6*pulse-.16*drop,0,sign*(.09*drop+.13*pulse));
      leg.userData.knee.rotation.x=5*bend*pulse+.33*drop;
    }
    return;
  }
  if (moveState === 'ragdoll') {
    const fl = Math.sin(time * 16 + seed) * 0.65;
    rig.pelvis.position.set(0, 0.32, 0);
    rig.torso.rotation.set(rPitch, 0, rRoll);
    rig.leftArm.rotation.set(-1.8 + fl, 0, 0.9);
    rig.rightArm.rotation.set(-1.5 - fl, 0, -0.9);
    rig.leftLeg.rotation.set(0.6 + fl * 0.7, 0, 0.25);
    rig.rightLeg.rotation.set(-0.6 - fl * 0.7, 0, -0.25);
    return;
  }

  rig.torso.rotation.set(0, 0, 0);
  if (moveState === 'walk' || moveState === 'run') {
    const amp = moveState === 'run' ? 0.82 : 0.46;
    const s = Math.sin(phase) * amp;
    rig.pelvis.position.y = 0.79 + Math.abs(Math.cos(phase)) * (moveState === 'run' ? 0.065 : 0.032);
    rig.torso.rotation.x = moveState === 'run' ? 0.14 : 0.05;
    rig.leftLeg.rotation.set(s, 0, 0);
    rig.rightLeg.rotation.set(-s, 0, 0);
    rig.leftArm.rotation.set(-s * 0.75, 0, 0.08);
    rig.rightArm.rotation.set(s * 0.75, 0, -0.08);
  } else if (moveState === 'panic') {
    const s = Math.sin(phase) * 0.95;
    rig.pelvis.position.y = 0.79 + Math.abs(Math.cos(phase)) * 0.08;
    rig.torso.rotation.x = 0.12;
    rig.leftLeg.rotation.set(s, 0, 0);
    rig.rightLeg.rotation.set(-s, 0, 0);
    rig.leftArm.rotation.set(-2.6 + Math.sin(time * 16) * 0.35, 0, 0.35);
    rig.rightArm.rotation.set(-2.6 - Math.sin(time * 16) * 0.35, 0, -0.35);
    return;
  } else {
    rig.pelvis.position.y = 0.785 + Math.sin(time * 2.5) * 0.005;
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0.05, 0, 0.10);
    rig.rightArm.rotation.set(-0.05, 0, -0.10);
  }

  const blend=extra.blend??1;
  if(moveState==='chat'){
    rig.head.rotation.x=.12*Math.sin(time*4);
    rig.rightArm.rotation.set(-.7+.35*Math.sin(time*5),0,-.28);
  }
  if(moveState==='sit') {
    rig.pelvis.position.set(0,.79-.035*blend,-.87*blend);
    for(const leg of [rig.leftLeg,rig.rightLeg]) {
      leg.rotation.x=-1.27*blend;
      leg.userData.knee.rotation.x=1.46*blend;
    }
    rig.torso.rotation.x=.13*blend;
    rig.leftArm.rotation.x=rig.rightArm.rotation.x=-.38*blend;
  }
  if(moveState==='phone' || moveState==='visit') {
    rig.rightArm.rotation.set(-1.87*blend,-.31*blend,0);
    rig.head.rotation.set(.36*blend,-.18*blend,0);
    rig.phone.visible=blend>.43;
  }
  if (moveState === 'aim' || aim) {
    rig.leftArm.rotation.set(-1.35 - aimPitch, -0.45, 0.05);
    rig.rightArm.rotation.set(-1.54 - aimPitch, 0, -0.04);
    rig.head.rotation.x = -aimPitch * 0.55;
  }
}

// =========================================================================
// ALL 15 DETAILED 3D WEAPON MODELS (With 1st-Person Hands & Moving Parts!)
// 0:Fists, 1:Bat, 2:M9, 3:Glock19, 4:Silenced VIP, 5:Magnum .50,
// 6:Micro Uzi, 7:MP5, 8:Remington 870, 9:SPAS-12 Buckshot,
// 10:M4A1, 11:AK-47, 12:SCAR-H, 13:Vulcan Minigun, 14:RPG-7
// =========================================================================
export function createWeaponMesh(idx, textures, isFirstPerson = false) {
  const g = new THREE.Group();
  const steel = gunmetalMat;
  const dark = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.50, metalness: 0.52 });
  const poly = new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.74, metalness: 0.12 });
  const bore = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.95 });
  const silver = chromeMat;
  const brass = new THREE.MeshStandardMaterial({ color: 0xdcb452, roughness: 0.28, metalness: 0.86 });
  const tan = new THREE.MeshStandardMaterial({ color: 0xc2a373, roughness: 0.52, metalness: 0.24 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8f592c, map: textures.woodPlankTex, roughness: 0.54 });
  const bakelite = new THREE.MeshStandardMaterial({ color: 0x8a3d1e, roughness: 0.48, metalness: 0.10 });
  const army = new THREE.MeshStandardMaterial({ color: 0x3b5332, roughness: 0.58, metalness: 0.26 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36 });
  const greenDot = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const redDot = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.48 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0be97, roughness: 0.64 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1c2029, roughness: 0.72 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 }); // Sleek dark tactical jacket matching driver & player avatar!

  const addBox = (parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const addCyl = (parent, mat, rT, rB, h, segs, x, y, z, rx = Math.PI * 0.5, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, segs), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const addRailSlots = (parent, x, y, z0, count, step, width = 0.032) => {
    for (let i = 0; i < count; i++) {
      addBox(parent, dark, width, 0.008, step * 0.55, x, y, z0 + i * step);
    }
  };
  const addTriggerGuard = (parent, y, z) => {
    addBox(parent, dark, 0.016, 0.008, 0.068, 0, y - 0.034, z + 0.025);
    addBox(parent, dark, 0.016, 0.036, 0.010, 0, y - 0.018, z + 0.058, -0.25);
    addBox(parent, silver, 0.009, 0.024, 0.008, 0, y - 0.014, z + 0.024, 0.38);
  };
  const addPistolGrip = (parent, mat, panelMat, y, z, scale = 1.0) => {
    const grip = addBox(parent, mat, 0.044 * scale, 0.145 * scale, 0.076 * scale, 0, y, z, 0.24);
    for (const s of [-1, 1]) {
      addBox(grip, panelMat, 0.006 * scale, 0.11 * scale, 0.056 * scale, s * 0.022 * scale, -0.004, 0);
    }
    // Magazine floorplate
    addBox(grip, dark, 0.048 * scale, 0.016 * scale, 0.084 * scale, 0, -0.078 * scale, 0.004);
    return grip;
  };

  const addFPArm = (x, y, z, rx, ry, rz, twoHand = false, leftZ = 0.30) => {
    if (!isFirstPerson) return;
    const arm = new THREE.Group();
    arm.position.set(x, y, z);
    arm.rotation.set(rx - 0.24, ry + 0.16, rz);
    addBox(arm, glove, 0.074, 0.074, 0.092, 0, 0, 0);
    // Thumb wrap & knuckle ridge
    addBox(arm, glove, 0.024, 0.022, 0.052, 0.036, 0.024, 0.02, 0.15, -0.2);
    addCyl(arm, skin, 0.031, 0.036, 0.08, 8, 0, -0.008, -0.07);
    addBox(arm, dark, 0.066, 0.066, 0.022, 0, -0.012, -0.115); // jacket cuff
    addCyl(arm, sleeve, 0.044, 0.058, 0.56, 8, 0, -0.02, -0.38);
    g.add(arm);
    if (twoHand) {
      // Left support hand gripping underside of handguard, forearm angling cleanly down-left off-screen!
      const lArm = new THREE.Group();
      lArm.position.set(0.026, -0.024, leftZ);
      lArm.rotation.set(-0.36, -0.62, 0.14);
      addBox(lArm, glove, 0.076, 0.066, 0.096, 0, 0, 0);
      addBox(lArm, glove, 0.024, 0.022, 0.050, -0.032, 0.022, 0.018);
      addCyl(lArm, skin, 0.030, 0.036, 0.07, 8, 0, -0.006, -0.065);
      addBox(lArm, dark, 0.064, 0.064, 0.020, 0, -0.010, -0.105);
      addCyl(lArm, sleeve, 0.042, 0.056, 0.62, 8, 0, -0.02, -0.40);
      g.add(lArm);
    }
  };

  let muzzleZ = 0.42;

  if (idx === 0) {
    // 0: 스트리트 피스트 (Contoured Wrapped Boxing Fists!)
    const mkFist = (side) => {
      const f = new THREE.Group();
      f.position.set(side * 0.22, -0.08, 0.16);
      const wrapMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.80 });
      addBox(f, skin, 0.108, 0.096, 0.102, 0, 0, 0.01);
      // Individual finger knuckles + thumb
      for (let i = 0; i < 4; i++) {
        addCyl(f, skin, 0.014, 0.014, 0.032, 6, -0.036 + i * 0.024, 0.014, 0.058, 0, 0, Math.PI * 0.5);
      }
      addBox(f, skin, 0.032, 0.032, 0.065, -side * 0.054, 0.024, 0.02, 0, side * 0.25);
      addBox(f, wrapMat, 0.114, 0.086, 0.068, 0, -0.006, -0.032);
      addBox(f, redMat, 0.118, 0.024, 0.028, 0, -0.006, -0.052);
      addCyl(f, sleeve, 0.046, 0.056, 0.32, 8, side * 0.04, -0.04, -0.24);
      g.add(f);
      return f;
    };
    g.userData.rightFist = mkFist(-1); // FP group rotates Y by PI -> -X is right side on screen!
    g.userData.leftFist = mkFist(1);
    muzzleZ = 0.25;
  } else if (idx === 1) {
    // 1: 캘리 슬러거 배트 (Turned Ash Baseball Bat w/ Taped Grip & Knob)
    const batGrp = new THREE.Group();
    batGrp.rotation.x = 0.35;
    addCyl(batGrp, wood, 0.046, 0.034, 0.44, 14, 0, 0.46, 0, 0);
    addCyl(batGrp, wood, 0.034, 0.020, 0.28, 12, 0, 0.10, 0, 0);
    addCyl(batGrp, dark, 0.022, 0.024, 0.24, 12, 0, -0.14, 0, 0); // taped grip
    addCyl(batGrp, silver, 0.032, 0.026, 0.026, 12, 0, -0.265, 0, 0); // pommel knob
    addCyl(batGrp, redMat, 0.044, 0.042, 0.065, 14, 0, 0.50, 0, 0);
    addCyl(batGrp, brass, 0.045, 0.044, 0.016, 14, 0, 0.545, 0, 0);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), wood);
    cap.position.y = 0.68;
    batGrp.add(cap);
    batGrp.position.set(0, 0.08, 0.02);
    g.add(batGrp);
    addFPArm(0, -0.03, -0.05, 0.1, 0, 0, false);
    muzzleZ = 0.40;
  } else if (idx === 2) {
    // 2: M9 리버티 (Beretta 92FS Contoured Open-Slide 9mm Pistol!)
    const slide = new THREE.Group();
    slide.position.set(0, 0.050, 0.13);
    addBox(slide, steel, 0.048, 0.052, 0.29, 0, 0, 0);
    // Beveled top chamfer + open Beretta barrel cutout + exposed stainless barrel!
    addBox(slide, steel, 0.036, 0.014, 0.28, 0, 0.030, -0.003);
    addBox(slide, dark, 0.032, 0.018, 0.095, 0, 0.024, 0.018); // open ejection port
    addCyl(slide, silver, 0.012, 0.012, 0.16, 10, 0, 0.010, 0.095);
    addCyl(slide, bore, 0.0085, 0.0085, 0.02, 8, 0, 0.010, 0.172);
    // Rear slide serrations + 3-dot tritium iron sights
    for (const s of [-1, 1]) {
      addBox(slide, dark, 0.012, 0.016, 0.026, s * 0.015, 0.040, -0.125);
      addBox(slide, greenDot, 0.006, 0.006, 0.006, s * 0.015, 0.041, -0.137);
      for (let j = 0; j < 6; j++) {
        addBox(slide, dark, 0.004, 0.038, 0.005, s * 0.024, 0.002, -0.12 + j * 0.010, -0.18);
      }
    }
    addBox(slide, dark, 0.009, 0.016, 0.018, 0, 0.040, 0.126);
    addBox(slide, greenDot, 0.006, 0.006, 0.006, 0, 0.042, 0.118);
    g.add(slide);
    g.userData.slide = slide;
    // Lower frame, dust cover, hammer, trigger guard & contoured grip
    addBox(g, dark, 0.044, 0.028, 0.25, 0, 0.012, 0.14);
    addBox(g, steel, 0.014, 0.026, 0.022, 0, 0.038, -0.025, -0.45); // hammer
    addTriggerGuard(g, 0.004, 0.08);
    addPistolGrip(g, dark, poly, -0.048, 0.026, 1.0);
    addFPArm(0, -0.06, -0.005, 0.06, 0, 0, false);
    muzzleZ = 0.34;
  } else if (idx === 3) {
    // 3: 글록-19 택티컬 (Angular Polymer Pistol + RMR Reflex Optic + Tactical Light)
    const slide = new THREE.Group();
    slide.position.set(0, 0.052, 0.13);
    addBox(slide, dark, 0.050, 0.052, 0.285, 0, 0, 0);
    addBox(slide, brass, 0.026, 0.016, 0.055, -0.012, 0.018, 0.022); // ejection chamber
    addCyl(slide, dark, 0.011, 0.011, 0.03, 8, 0, 0.008, 0.150);
    addCyl(slide, bore, 0.008, 0.008, 0.02, 8, 0, 0.008, 0.160);
    // Mini RMR Reflex Sight on slide
    addBox(slide, dark, 0.038, 0.026, 0.052, 0, 0.038, -0.06);
    addBox(slide, lensMat, 0.030, 0.020, 0.006, 0, 0.038, -0.055);
    addBox(slide, redDot, 0.006, 0.006, 0.006, 0, 0.038, -0.058);
    addBox(slide, greenDot, 0.008, 0.012, 0.010, 0, 0.034, 0.125);
    g.add(slide);
    g.userData.slide = slide;
    addBox(g, tan, 0.046, 0.028, 0.24, 0, 0.014, 0.135);
    addTriggerGuard(g, 0.004, 0.08);
    addPistolGrip(g, tan, dark, -0.048, 0.026, 1.02);
    // Under-rail tactical weapon light
    addBox(g, dark, 0.038, 0.032, 0.095, 0, -0.014, 0.22);
    addCyl(g, silver, 0.014, 0.014, 0.025, 8, 0, -0.014, 0.272);
    addFPArm(0, -0.06, -0.005, 0.06, 0, 0, false);
    muzzleZ = 0.34;
  } else if (idx === 4) {
    // 4: 사일런트 VIP (Silver/Black Covert Pistol + Ribbed Suppressor + Laser)
    const slide = new THREE.Group();
    slide.position.set(0, 0.050, 0.13);
    addBox(slide, silver, 0.046, 0.050, 0.28, 0, 0, 0);
    addBox(slide, dark, 0.032, 0.012, 0.27, 0, 0.028, 0);
    addBox(slide, dark, 0.024, 0.016, 0.052, -0.012, 0.016, 0.02);
    // Raised suppressor-height tritium sights
    for (const s of [-1, 1]) addBox(slide, greenDot, 0.006, 0.014, 0.012, s * 0.014, 0.040, -0.125);
    addBox(slide, greenDot, 0.007, 0.016, 0.012, 0, 0.042, 0.125);
    g.add(slide);
    g.userData.slide = slide;
    addBox(g, dark, 0.042, 0.026, 0.24, 0, 0.012, 0.135);
    addTriggerGuard(g, 0.004, 0.08);
    addPistolGrip(g, dark, wood, -0.048, 0.026, 0.98);
    // Stepped matte-black tactical suppressor w/ heat rings & bore
    addCyl(g, dark, 0.022, 0.022, 0.28, 12, 0, 0.048, 0.41);
    for (const rz of [0.31, 0.39, 0.48]) addCyl(g, steel, 0.024, 0.024, 0.014, 12, 0, 0.048, rz);
    addCyl(g, bore, 0.012, 0.012, 0.02, 8, 0, 0.048, 0.55);
    // LAM laser aiming module
    addBox(g, dark, 0.032, 0.026, 0.082, 0, -0.006, 0.21);
    addCyl(g, redDot, 0.007, 0.007, 0.014, 6, 0, -0.006, 0.255);
    addFPArm(0, -0.06, -0.005, 0.06, 0, 0, false);
    muzzleZ = 0.58;
  } else if (idx === 5) {
    // 5: 데저트 매그넘 .50 (Heavy Chrome Desert Eagle .50 AE Hand Cannon!)
    const slide = new THREE.Group();
    slide.position.set(0, 0.058, 0.17);
    addBox(slide, silver, 0.064, 0.072, 0.36, 0, 0, 0);
    addBox(slide, dark, 0.040, 0.016, 0.34, 0, 0.040, 0.005); // top weaver rib
    addRailSlots(slide, 0, 0.049, -0.10, 6, 0.036, 0.034);
    addBox(slide, dark, 0.030, 0.022, 0.070, -0.018, 0.018, -0.02); // ejection port
    addCyl(slide, bore, 0.016, 0.016, 0.03, 10, 0, 0.008, 0.180);
    // Triangular muzzle brake slots
    for (const s of [-1, 1]) addBox(slide, dark, 0.006, 0.024, 0.016, s * 0.032, 0.012, 0.145);
    addBox(slide, redDot, 0.010, 0.018, 0.018, 0, 0.054, 0.155);
    g.add(slide);
    g.userData.slide = slide;
    addBox(g, steel, 0.056, 0.034, 0.30, 0, 0.010, 0.16);
    addBox(g, silver, 0.018, 0.032, 0.024, 0, 0.042, -0.025, -0.45);
    addTriggerGuard(g, 0.002, 0.09);
    addPistolGrip(g, dark, poly, -0.052, 0.035, 1.15);
    addFPArm(0, -0.06, 0.005, 0.06, 0, 0, false);
    muzzleZ = 0.45;
  } else if (idx === 6) {
    // 6: 마이크로 우지-X (Compact Stamped-Steel Machine Pistol + Folding Wire Stock)
    addBox(g, dark, 0.064, 0.088, 0.30, 0, 0.048, 0.14);
    addBox(g, steel, 0.052, 0.020, 0.28, 0, 0.098, 0.14);
    const bolt = addBox(g, silver, 0.028, 0.024, 0.055, -0.022, 0.062, 0.16);
    g.userData.bolt = bolt;
    addBox(g, dark, 0.024, 0.018, 0.024, 0, 0.114, 0.10); // charging knob
    addCyl(g, steel, 0.020, 0.022, 0.05, 10, 0, 0.054, 0.31); // barrel nut
    addCyl(g, dark, 0.014, 0.014, 0.14, 10, 0, 0.054, 0.39);
    addCyl(g, bore, 0.010, 0.010, 0.02, 8, 0, 0.054, 0.46);
    // Protective front & rear sight ears
    for (const s of [-1, 1]) {
      addBox(g, dark, 0.008, 0.026, 0.018, s * 0.018, 0.112, 0.27);
      addBox(g, dark, 0.008, 0.024, 0.018, s * 0.018, 0.112, 0.01);
    }
    addBox(g, greenDot, 0.006, 0.014, 0.008, 0, 0.112, 0.27);
    // Side-folded wire stock + ribbed foregrip + long stick magazine
    addBox(g, steel, 0.012, 0.016, 0.26, 0.036, 0.044, 0.12);
    addTriggerGuard(g, 0.002, 0.13);
    addBox(g, poly, 0.050, 0.14, 0.075, 0, -0.050, 0.08);
    const mag = addBox(g, steel, 0.036, 0.25, 0.054, 0, -0.155, 0.08);
    g.userData.mag = mag;
    addFPArm(0, -0.05, 0.05, 0.06, 0, 0, false);
    muzzleZ = 0.49;
  } else if (idx === 7) {
    // 7: MP5 메트로 (H&K MP5 Tactical SMG w/ Hooded Sight, Curved Mag & Retractable Stock)
    addBox(g, dark, 0.058, 0.084, 0.38, 0, 0.042, 0.16);
    addCyl(g, steel, 0.018, 0.018, 0.36, 10, 0, 0.088, 0.24); // upper cocking tube
    const bolt = addBox(g, silver, 0.016, 0.018, 0.048, -0.026, 0.054, 0.20);
    g.userData.bolt = bolt;
    // Sloped triangular polymer handguard + 3-lug muzzle
    addCyl(g, poly, 0.026, 0.034, 0.22, 8, 0, 0.032, 0.43);
    addCyl(g, steel, 0.014, 0.014, 0.15, 10, 0, 0.046, 0.58);
    addCyl(g, bore, 0.010, 0.010, 0.02, 8, 0, 0.046, 0.655);
    // Iconic H&K drum rear sight & hooded ring front sight + top rail red-dot
    addCyl(g, steel, 0.018, 0.018, 0.024, 10, 0, 0.105, 0.03, 0);
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.005, 6, 12), steel);
    hood.position.set(0, 0.108, 0.50);
    g.add(hood);
    addBox(g, greenDot, 0.005, 0.016, 0.005, 0, 0.104, 0.50);
    // Compact red-dot optic
    addBox(g, dark, 0.042, 0.042, 0.085, 0, 0.114, 0.18);
    addBox(g, lensMat, 0.034, 0.030, 0.008, 0, 0.114, 0.18);
    addBox(g, redDot, 0.006, 0.006, 0.006, 0, 0.114, 0.18);
    // Curved 9mm magazine + pistol grip + collapsible stock
    const mag = addBox(g, steel, 0.034, 0.23, 0.058, 0, -0.10, 0.29, 0.28);
    g.userData.mag = mag;
    addTriggerGuard(g, -0.004, 0.11);
    addPistolGrip(g, poly, dark, -0.056, 0.03, 0.96);
    addBox(g, dark, 0.050, 0.095, 0.22, 0, 0.018, -0.14);
    addFPArm(0, -0.05, 0.0, 0.06, 0, 0, true, 0.36);
    muzzleZ = 0.68;
  } else if (idx === 8) {
    // 8: 레밍턴 870 펌프 (Classic Walnut & Blued Steel 12-Gauge Pump Shotgun + Side Shell Saddle!)
    addCyl(g, steel, 0.022, 0.022, 0.72, 12, 0, 0.056, 0.36);
    addCyl(g, bore, 0.015, 0.015, 0.02, 10, 0, 0.056, 0.72);
    addCyl(g, dark, 0.019, 0.019, 0.58, 10, 0, 0.014, 0.29); // underbarrel mag tube
    addBox(g, steel, 0.046, 0.064, 0.024, 0, 0.036, 0.56); // barrel clamp
    addBox(g, dark, 0.064, 0.092, 0.28, 0, 0.032, 0.05); // receiver
    addBox(g, silver, 0.012, 0.028, 0.088, -0.030, 0.048, 0.07); // ejection port bolt
    // Side-saddle shell carrier with 4 red 12-gauge shells & brass bases!
    addBox(g, dark, 0.014, 0.050, 0.13, 0.036, 0.034, 0.04);
    for (let i = 0; i < 4; i++) {
      addCyl(g, redMat, 0.010, 0.010, 0.052, 8, 0.044, 0.034, -0.008 + i * 0.028, 0);
      addCyl(g, brass, 0.0105, 0.0105, 0.014, 8, 0.044, 0.058, -0.008 + i * 0.028, 0);
    }
    // Ribbed walnut pump forend
    const pump = new THREE.Group();
    pump.position.set(0, -0.004, 0.34);
    addCyl(pump, wood, 0.038, 0.036, 0.24, 10, 0, 0, 0);
    for (let i = -3; i <= 3; i++) addCyl(pump, dark, 0.040, 0.040, 0.008, 10, 0, 0, i * 0.028);
    g.add(pump);
    g.userData.pump = pump;
    // Brass bead front sight + walnut stock + rubber buttpad
    addBox(g, brass, 0.010, 0.016, 0.012, 0, 0.082, 0.70);
    addTriggerGuard(g, -0.012, 0.0);
    addBox(g, wood, 0.058, 0.115, 0.30, 0, -0.042, -0.19, 0.22);
    addBox(g, dark, 0.060, 0.120, 0.028, 0, -0.074, -0.34, 0.22);
    addFPArm(0, -0.06, -0.03, 0.06, 0, 0, true, 0.34);
    muzzleZ = 0.76;
  } else if (idx === 9) {
    // 9: 스파스-12 벅샷 (Iconic Perforated Heatshield Tactical Combat Shotgun + Folding Hook Stock!)
    addBox(g, dark, 0.070, 0.066, 0.56, 0, 0.048, 0.36); // perforated heatshield
    for (let i = 0; i < 8; i++) {
      for (const s of [-1, 1]) addBox(g, bore, 0.006, 0.018, 0.026, s * 0.035, 0.054, 0.15 + i * 0.060);
    }
    addCyl(g, steel, 0.023, 0.023, 0.66, 12, 0, 0.056, 0.41);
    addCyl(g, bore, 0.016, 0.016, 0.02, 10, 0, 0.056, 0.74);
    addCyl(g, dark, 0.020, 0.020, 0.60, 10, 0, 0.014, 0.36);
    addBox(g, steel, 0.078, 0.105, 0.30, 0, 0.034, 0.06);
    // Side red shells
    for (let i = 0; i < 4; i++) {
      addCyl(g, redMat, 0.010, 0.010, 0.052, 8, 0.046, 0.034, -0.01 + i * 0.028, 0);
    }
    const pump = addBox(g, poly, 0.084, 0.066, 0.25, 0, -0.012, 0.36);
    g.userData.pump = pump;
    // Signature top-folded perforated steel stock + rear hook
    addBox(g, steel, 0.064, 0.018, 0.44, 0, 0.106, 0.12);
    addBox(g, dark, 0.068, 0.068, 0.022, 0, 0.092, 0.34, 0.35);
    addBox(g, redDot, 0.010, 0.020, 0.014, 0, 0.094, 0.68);
    addTriggerGuard(g, -0.012, 0.04);
    addPistolGrip(g, poly, dark, -0.060, -0.03, 1.0);
    addFPArm(0, -0.06, -0.03, 0.06, 0, 0, true, 0.36);
    muzzleZ = 0.78;
  } else if (idx === 10) {
    // 10: M4A1 카빈 (Tactical Quad-Rail Carbine + Holo Sight + Vertical Foregrip + Flash Hider!)
    addBox(g, dark, 0.064, 0.098, 0.38, 0, 0.032, 0.11); // upper/lower receiver
    const bolt = addBox(g, silver, 0.012, 0.024, 0.078, -0.030, 0.052, 0.14);
    g.userData.bolt = bolt;
    // Quad-rail handguard with rail ribs
    addBox(g, steel, 0.058, 0.064, 0.30, 0, 0.044, 0.42);
    addRailSlots(g, 0, 0.082, 0.02, 13, 0.038, 0.036);
    // Barrel, A2 triangular front sight post & birdcage flash hider
    addCyl(g, dark, 0.015, 0.017, 0.30, 10, 0, 0.048, 0.66);
    addCyl(g, steel, 0.020, 0.018, 0.055, 10, 0, 0.048, 0.80);
    addCyl(g, bore, 0.011, 0.011, 0.02, 8, 0, 0.048, 0.83);
    addBox(g, dark, 0.014, 0.062, 0.036, 0, 0.092, 0.58);
    addBox(g, greenDot, 0.006, 0.012, 0.006, 0, 0.116, 0.58);
    // EOTech Holographic Sight with glowing red reticle!
    addBox(g, dark, 0.052, 0.056, 0.105, 0, 0.112, 0.11);
    addBox(g, lensMat, 0.038, 0.038, 0.010, 0, 0.116, 0.11);
    addBox(g, redDot, 0.008, 0.008, 0.006, 0, 0.116, 0.11);
    // Angled 30-round STANAG magazine + vertical foregrip + buffer tube & crane stock
    const mag = addBox(g, steel, 0.040, 0.22, 0.084, 0, -0.10, 0.20, 0.20);
    g.userData.mag = mag;
    addCyl(g, poly, 0.019, 0.018, 0.115, 8, 0, -0.045, 0.42, 0); // vertical grip
    addTriggerGuard(g, -0.012, 0.07);
    addPistolGrip(g, poly, dark, -0.064, -0.01, 0.98);
    addCyl(g, dark, 0.024, 0.024, 0.24, 10, 0, 0.042, -0.18);
    addBox(g, poly, 0.054, 0.125, 0.14, 0, 0.014, -0.26);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true, 0.40);
    muzzleZ = 0.86;
  } else if (idx === 11) {
    // 11: AK-47 바이스 (Stamped Steel, Polished Wood Furniture, Gas Tube & Bakelite Curved Mag!)
    addBox(g, steel, 0.064, 0.094, 0.36, 0, 0.032, 0.10);
    addBox(g, dark, 0.056, 0.028, 0.32, 0, 0.086, 0.09); // ribbed dust cover
    const bolt = addBox(g, silver, 0.024, 0.020, 0.085, -0.034, 0.056, 0.15);
    g.userData.bolt = bolt;
    // Wooden upper & lower handguards
    addBox(g, wood, 0.062, 0.054, 0.26, 0, 0.028, 0.40);
    addCyl(g, wood, 0.022, 0.022, 0.22, 10, 0, 0.074, 0.40);
    addCyl(g, steel, 0.015, 0.015, 0.26, 10, 0, 0.078, 0.46); // gas tube
    addCyl(g, dark, 0.015, 0.017, 0.36, 10, 0, 0.044, 0.65);
    addCyl(g, steel, 0.020, 0.018, 0.045, 10, 0, 0.044, 0.84); // slant compensator
    addCyl(g, bore, 0.011, 0.011, 0.02, 8, 0, 0.044, 0.865);
    // Iconic AK front sight block
    addBox(g, dark, 0.016, 0.058, 0.028, 0, 0.084, 0.78);
    addBox(g, greenDot, 0.006, 0.012, 0.006, 0, 0.106, 0.78);
    // Iconic curved orange-brown bakelite 7.62mm magazine
    const mag = new THREE.Group();
    mag.position.set(0, -0.11, 0.22);
    addBox(mag, bakelite, 0.042, 0.16, 0.082, 0, 0.02, 0, 0.24);
    addBox(mag, bakelite, 0.040, 0.14, 0.080, 0, -0.09, 0.045, 0.52);
    g.add(mag);
    g.userData.mag = mag;
    addTriggerGuard(g, -0.012, 0.07);
    addPistolGrip(g, wood, dark, -0.062, -0.01, 0.96);
    addBox(g, wood, 0.056, 0.115, 0.28, 0, -0.014, -0.20, 0.12);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true, 0.38);
    muzzleZ = 0.89;
  } else if (idx === 12) {
    // 12: SCAR-H 마크스맨 (Desert-Tan Precision DMR + Sniper Scope + Bipod + Muzzle Brake!)
    addBox(g, tan, 0.072, 0.108, 0.48, 0, 0.036, 0.18);
    addRailSlots(g, 0, 0.094, -0.02, 12, 0.036, 0.040);
    const bolt = addBox(g, dark, 0.026, 0.022, 0.055, -0.038, 0.062, 0.22);
    g.userData.bolt = bolt;
    addCyl(g, dark, 0.016, 0.020, 0.48, 12, 0, 0.048, 0.60);
    // Dual-chamber precision muzzle brake
    addBox(g, steel, 0.044, 0.042, 0.095, 0, 0.048, 0.85);
    for (const s of [-1, 1]) addBox(g, bore, 0.008, 0.024, 0.024, s * 0.022, 0.048, 0.85);
    addCyl(g, bore, 0.012, 0.012, 0.02, 8, 0, 0.048, 0.90);
    // High-power magnified Sniper Scope (tube + objective bell + ocular + elevation turrets + tinted lenses!)
    addCyl(g, dark, 0.024, 0.024, 0.24, 12, 0, 0.132, 0.18);
    addCyl(g, dark, 0.034, 0.025, 0.09, 12, 0, 0.132, 0.33); // objective bell
    addCyl(g, dark, 0.028, 0.024, 0.07, 12, 0, 0.132, 0.04); // ocular bell
    addCyl(g, lensMat, 0.024, 0.024, 0.01, 10, 0, 0.132, 0.005);
    addCyl(g, dark, 0.014, 0.014, 0.026, 8, 0, 0.162, 0.18, 0); // top turret
    for (const mz of [0.11, 0.25]) addBox(g, steel, 0.044, 0.036, 0.026, 0, 0.106, mz); // scope rings
    // Folded front bipod legs + 20-round 7.62 box mag + adjustable cheek-riser Ugg stock
    for (const s of [-1, 1]) addCyl(g, dark, 0.010, 0.010, 0.22, 6, s * 0.042, 0.002, 0.44);
    const mag = addBox(g, tan, 0.048, 0.20, 0.10, 0, -0.095, 0.20);
    g.userData.mag = mag;
    addTriggerGuard(g, -0.012, 0.08);
    addPistolGrip(g, dark, poly, -0.064, 0.0, 1.0);
    addBox(g, tan, 0.064, 0.125, 0.26, 0, 0.015, -0.18);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true, 0.40);
    muzzleZ = 0.94;
  } else if (idx === 13) {
    // 13: 벌컨 M134 미니건 (6-Barrel Electric Rotary Cannon + Brass Ammo Feed Chute!)
    addCyl(g, dark, 0.108, 0.112, 0.36, 14, 0, -0.04, 0.12);
    addCyl(g, steel, 0.048, 0.048, 0.26, 10, 0, 0.085, 0.08); // electric drive motor
    // Chainsaw top carry handle + rear spade trigger grip
    addBox(g, steel, 0.19, 0.026, 0.034, 0, 0.145, 0.22);
    for (const s of [-1, 1]) addBox(g, dark, 0.024, 0.12, 0.030, s * 0.088, 0.085, 0.22);
    const barrels = new THREE.Group();
    barrels.position.set(0, -0.04, 0.58);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addCyl(barrels, steel, 0.014, 0.014, 0.68, 8, Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0);
      addCyl(barrels, bore, 0.009, 0.009, 0.02, 6, Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0.345);
    }
    for (const cz of [-0.14, 0.08, 0.28]) addCyl(barrels, dark, 0.082, 0.082, 0.032, 14, 0, 0, cz);
    g.add(barrels);
    g.userData.barrels = barrels;
    // Ammo drum & gleaming brass ammo belt chute!
    addBox(g, army, 0.17, 0.20, 0.24, -0.16, -0.14, 0.06);
    for (let i = 0; i < 6; i++) {
      addCyl(g, brass, 0.008, 0.008, 0.055, 6, -0.10 + i * 0.010, -0.07 + i * 0.008, 0.10 + i * 0.012, 0, 0, Math.PI * 0.5);
    }
    addFPArm(0, -0.06, -0.08, 0.12, 0, 0, true, 0.24);
    muzzleZ = 0.96;
  } else {
    // 14: RPG-7 디스트로이어 (Anti-Tank Launcher + PGO-7 Optic + Finned PG-7V Warhead!)
    addCyl(g, army, 0.052, 0.052, 0.92, 14, 0, 0.04, 0.24);
    addCyl(g, wood, 0.059, 0.059, 0.30, 12, 0, 0.04, 0.12); // heat shield wood wrap
    addCyl(g, dark, 0.056, 0.056, 0.035, 12, 0, 0.04, 0.68); // muzzle collar
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.26, 12), army);
    cone.rotation.x = Math.PI * 0.5;
    cone.position.set(0, 0.04, -0.25);
    g.add(cone);
    // Side-mounted PGO-7 optical sight + flip-up iron sights
    addBox(g, dark, 0.028, 0.060, 0.08, 0.062, 0.095, 0.22);
    addCyl(g, dark, 0.022, 0.022, 0.14, 10, 0.068, 0.128, 0.24);
    addCyl(g, lensMat, 0.018, 0.018, 0.01, 8, 0.068, 0.128, 0.17);
    addBox(g, dark, 0.012, 0.055, 0.012, 0, 0.105, 0.64);
    // Detailed PG-7V Warhead (tapered booster + explosive bulb + nose fuse!)
    const warhead = new THREE.Group();
    warhead.position.set(0, 0.04, 0.72);
    addCyl(warhead, army, 0.072, 0.034, 0.14, 12, 0, 0, 0.05);
    addCyl(warhead, redMat, 0.074, 0.074, 0.05, 12, 0, 0, 0.13);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.18, 12), army);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.z = 0.24;
    warhead.add(nose);
    addCyl(warhead, silver, 0.014, 0.020, 0.055, 8, 0, 0, 0.34); // piezoelectric tip
    g.add(warhead);
    g.userData.warhead = warhead;
    addPistolGrip(g, wood, dark, -0.048, 0.28, 0.94);
    addPistolGrip(g, wood, dark, -0.048, 0.06, 0.90);
    addFPArm(0, -0.07, 0.05, 0.06, 0, 0, true, 0.28);
    muzzleZ = 0.96;
  }

  // Multi-plane 3D Starburst Muzzle Flash + Glow Core
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textures.glowTex,
    color: idx === 4 ? 0xbae6fd : 0xffdd77,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const fScale = idx === 4 ? 0.24 : idx === 13 ? 0.92 : idx >= 8 ? 0.72 : 0.52;
  flash.scale.set(fScale, fScale, 1);
  flash.position.set(0, idx === 13 ? -0.04 : 0.052, muzzleZ);
  flash.visible = false;
  g.add(flash);
  g.userData.flash = flash;

  if (isFirstPerson) {
    g.traverse((c) => { if (c.isMesh) c.frustumCulled = false; });
  }
  return g;
}

// =========================================================================
// POLICE HELICOPTER WITH SEARCHLIGHT CONE (High Wanted Levels 4+)
// =========================================================================
export function createChopperMesh() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.28, metalness: 0.62, envMapIntensity: 1.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.9, 4.6), hullMat);
  g.add(hull);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.18, 12, 10), glassMat);
  canopy.position.set(0, 0.05, 1.85);
  canopy.scale.set(0.96, 0.78, 1.1);
  g.add(canopy);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.32, 3.8), stripeMat);
  stripe.position.set(0, -0.2, 0.1);
  g.add(stripe);

  const boom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 4.8), hullMat);
  boom.position.set(0, 0.35, -4.4);
  g.add(boom);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.6, 1.1), stripeMat);
  fin.position.set(0, 0.95, -6.5);
  g.add(fin);

  for (const s of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 8), darkMetalMat);
    skid.rotation.x = Math.PI * 0.5;
    skid.position.set(s * 1.25, -1.35, 0.2);
    g.add(skid);
  }

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.35, 0);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.4, metalness: 0.6 });
  mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.08, 0.44), bladeMat));
  mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 11.4), bladeMat));
  g.add(mainRotor);

  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.8, 0.24), bladeMat);
  tailRotor.position.set(0.28, 1.1, -6.5);
  g.add(tailRotor);

  const coneGeo = new THREE.ConeGeometry(7.5, 34, 16, 1, true);
  coneGeo.translate(0, -17, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xdff2ff, transparent: true, opacity: 0.14,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const searchCone = new THREE.Mesh(coneGeo, coneMat);
  searchCone.position.set(0, -0.95, 1.8);
  g.add(searchCone);

  setShadow(hull, true, false);
  return { group: g, mainRotor, tailRotor, searchCone };
}
