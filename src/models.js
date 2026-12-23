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
  sedan:  { label: '로스 세단',       desc: '밸런스 좋은 캘리포니아 4도어 세단',       price: 450,  color: 0x2f7d6e, w: 2.04, h: 1.48, l: 4.58, maxSpd: 35, accel: 28, mass: 1.12, grip: 1.0,  eyeY: 1.24, eyeZ: 0.05 },
  taxi:   { label: '시프트 옐로우 캡', desc: '시프트 시티 도심 옐로우 택시',             price: 550,  color: 0xf7be16, w: 2.06, h: 1.52, l: 4.55, maxSpd: 34, accel: 28, mass: 1.12, grip: 1.0,  eyeY: 1.26, eyeZ: 0.05 },
  sport:  { label: '인페르누스 GT',    desc: '캘리포니아 고성능 슈퍼카',       price: 3200, color: 0xd91f26, w: 2.18, h: 1.20, l: 4.72, maxSpd: 56, accel: 46, mass: 0.96, grip: 1.22, eyeY: 1.04, eyeZ: -0.04, isSport: true },
  muscle: { label: '세이버 V8 머슬',   desc: '슈퍼차저 V8 드리프트 머슬카',              price: 1800, color: 0x1d6ed6, w: 2.14, h: 1.38, l: 4.82, maxSpd: 46, accel: 38, mass: 1.18, grip: 0.94, eyeY: 1.18, eyeZ: -0.02 },
  suv:    { label: '산체스 4x4 레인저', desc: '마운트 시프트 등반 최적화 오프로드 SUV',   price: 1500, color: 0xc2410c, w: 2.24, h: 1.96, l: 4.86, maxSpd: 38, accel: 32, mass: 1.55, grip: 1.16, eyeY: 1.56, eyeZ: 0.12, isOffroad: true, isSuv: true },
  moto:   { label: 'PCJ-600 바이크',   desc: '날렵한 코너링·산악 주행 스포츠 바이크',    price: 950,  color: 0xe11d48, w: 0.88, h: 1.18, l: 2.38, maxSpd: 52, accel: 48, mass: 0.45, grip: 1.28, eyeY: 1.34, eyeZ: -0.10, isMoto: true, isOffroad: true },
  van:    { label: '메트로 밴',        desc: '튼튼한 화물·팀 수송용 대형 밴',            price: 800,  color: 0xe8edf3, w: 2.26, h: 2.15, l: 5.18, maxSpd: 30, accel: 22, mass: 1.78, grip: 0.92, eyeY: 1.62, eyeZ: 0.72, isVan: true },
  buggy:  { label: '샌드킹 버기',      desc: '해변·산악 점프용 오픈 롤케이지 버기카',     price: 1200, color: 0xf59e0b, w: 2.02, h: 1.44, l: 3.76, maxSpd: 43, accel: 40, mass: 0.82, grip: 1.24, eyeY: 1.22, eyeZ: 0.0,  isBuggy: true, isOffroad: true },
  police: { label: 'TCPD 순찰차',      desc: '사이렌 장착 시프트 시티 경찰 인터셉터',     price: 2400, color: 0x141923, w: 2.12, h: 1.50, l: 4.65, maxSpd: 45, accel: 38, mass: 1.32, grip: 1.10, eyeY: 1.24, eyeZ: 0.05, isPolice: true },
  swat:   { label: 'SWAT 인서전트',    desc: '중장갑 방탄 SWAT 전술 장갑차',              price: 4500, color: 0x202630, w: 2.58, h: 2.35, l: 5.88, maxSpd: 36, accel: 29, mass: 2.8,  grip: 1.05, eyeY: 1.84, eyeZ: 0.55, isPolice: true, isSwat: true, isOffroad: true },
  boat:   { label: '스피더 보트',      desc: '태평양 연안 고속 질주 모터보트 (마리나)',   price: 2200, color: 0xf8fafc, w: 2.45, h: 1.35, l: 6.10, maxSpd: 42, accel: 30, mass: 1.4,  grip: 1.0,  eyeY: 1.44, eyeZ: -0.35, isBoat: true },
};

export const VEHICLE_ORDER = ['sedan', 'taxi', 'moto', 'buggy', 'suv', 'muscle', 'sport', 'van', 'police', 'swat', 'boat'];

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
// 1ST-PERSON VEHICLE COCKPIT (Steering Wheel, Hands, Gauges, Hood / Bars / Bow)
// Mounted inside vehicle space facing +Z (forward), centered on camera driver seat!
// =========================================================================
export function createCockpitMesh(typeKey, paintHex) {
  const sp = VEHICLE_SPECS[typeKey] || VEHICLE_SPECS.sedan;
  const g = new THREE.Group();
  const hoodMat = new THREE.MeshStandardMaterial({
    color: paintHex ?? sp.color,
    roughness: sp.isSwat ? 0.55 : 0.26,
    metalness: sp.isSwat ? 0.25 : 0.28,
    envMapIntensity: 0.62,
  });
  hoodMat.userData.reflective = true;
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0be97, roughness: 0.65 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });

  if (sp.isMoto) {
    // Motorcycle 1st-person handlebars + front fairing + digital pod
    const bars = new THREE.Group();
    bars.position.set(0, -0.30, 0.54);
    const barTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), darkMetalMat);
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
      const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), darkMetalMat);
      mirrorStem.position.set(s * 0.25, 0.08, 0.06);
      bars.add(mirrorStem);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.02), chromeMat);
      mirror.position.set(s * 0.28, 0.14, 0.06);
      bars.add(mirror);
    }
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), darkMetalMat);
    pod.position.set(0, 0.07, 0.10);
    pod.rotation.x = -0.45;
    bars.add(pod);
    const digi = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.07), dashScreenMat);
    digi.position.set(0, 0.072, 0.058);
    digi.rotation.y = Math.PI;
    digi.rotation.x = 0.45;
    bars.add(digi);
    g.add(bars);
    g.userData.wheel = bars;
    g.userData.isHandlebar = true;

    // Front fairing & windscreen
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.56), hoodMat);
    cowl.position.set(0, -0.34, 0.90);
    cowl.rotation.x = -0.18;
    g.add(cowl);
    const shield = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), cockpitGlassMat);
    shield.position.set(0, -0.10, 0.88);
    shield.rotation.x = -0.58;
    g.add(shield);
    return g;
  }

  if (sp.isBoat) {
    // Boat 1st-person bow deck + marine helm wheel + curved glass frame
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.26, 0.44), leatherMat);
    dash.position.set(0, -0.40, 0.68);
    g.add(dash);
    const compass = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), gaugeGlowMat);
    compass.position.set(0, -0.24, 0.72);
    g.add(compass);
    const helm = new THREE.Group();
    helm.position.set(0, -0.32, 0.46);
    helm.rotation.x = 0.35;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 18), chromeMat);
    helm.add(rim);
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

    const bowDeck = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 2.2), hoodMat);
    bowDeck.position.set(0, -0.44, 1.95);
    bowDeck.rotation.x = 0.04;
    g.add(bowDeck);
    const blueStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 2.2), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 }));
    blueStripe.position.set(0, -0.435, 1.95);
    g.add(blueStripe);
    // Slim windshield top bar
    const wsTop = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.045, 0.045), chromeMat);
    wsTop.position.set(0, 0.12, 0.92);
    g.add(wsTop);
    return g;
  }

  // Standard 4-wheel Car / SUV / Supercar / Police / Buggy 1st-Person Interior
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.30, 0.52), leatherMat);
  dash.position.set(0, -0.42, 0.68);
  g.add(dash);

  // Instrument cluster hood + glowing gauges + center GPS screen
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), leatherMat);
  binnacle.position.set(0, -0.25, 0.66);
  g.add(binnacle);
  for (const gx of [-0.11, 0.11]) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), gaugeGlowMat);
    dial.position.set(gx, -0.25, 0.535);
    dial.rotation.y = Math.PI;
    g.add(dial);
  }
  const gps = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.10), dashScreenMat);
  gps.position.set(-0.38, -0.35, 0.515);
  gps.rotation.y = Math.PI;
  g.add(gps);

  // Steering Wheel + Driving Hands (rotates cleanly with steering!)
  const wheelGrp = new THREE.Group();
  wheelGrp.position.set(0, -0.33, 0.45);
  wheelGrp.rotation.x = 0.28;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.021, 8, 20), leatherMat);
  wheelGrp.add(wheelRim);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 10), darkMetalMat);
  wheelHub.rotation.x = Math.PI * 0.5;
  wheelGrp.add(wheelHub);
  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.030, 0.02), chromeMat);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.155, 0.02), chromeMat);
  spokeV.position.y = -0.078;
  wheelGrp.add(spokeH, spokeV);
  // Stylized red top center marker for sport/muscle
  if (sp.isSport || typeKey === 'muscle') {
    const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.048, 0.048), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    topMark.position.set(0, 0.162, 0);
    wheelGrp.add(topMark);
  }
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 9, 7), skinMat);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.016,0.047,3,6),skinMat);
    thumb.position.set(-s*0.028,0.02,0.018);
    thumb.rotation.z=-s*0.35;
    hand.add(thumb);
    hand.position.set(s * 0.160, 0.02, -0.015);
    wheelGrp.add(hand);
  }
  g.add(wheelGrp);
  g.userData.wheel = wheelGrp;

  // Slim Left & Right A-Pillars + Top Roof Visor + Rearview Mirror (panoramic view!)
  if (!sp.isBuggy) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.26), leatherMat);
    visor.position.set(0, 0.52, 0.54);
    g.add(visor);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.06, 0.035), darkMetalMat);
    mirror.position.set(-0.22, 0.42, 0.56);
    g.add(mirror);
  }
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.94, 0.07), sp.isBuggy ? darkMetalMat : leatherMat);
    pillar.position.set(s * 0.86, 0.06, 0.66);
    pillar.rotation.x = -0.40;
    pillar.rotation.z = s * 0.05;
    g.add(pillar);
  }

  // Visible Painted Car Hood stretching out ahead!
  if (!sp.isVan && !sp.isSwat) {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 1.38), hoodMat);
    hood.position.set(0, -0.44, 1.54);
    hood.rotation.x = 0.06;
    g.add(hood);
    if (typeKey === 'muscle') {
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.54), chromeMat);
      blower.position.set(0, -0.32, 1.48);
      g.add(blower);
    }
  }
  return g;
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
  const dark = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.56, metalness: 0.44 });
  const silver = chromeMat;
  const tan = new THREE.MeshStandardMaterial({ color: 0xc8aa7a, roughness: 0.54, metalness: 0.22 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x9b6633, map: textures.woodPlankTex, roughness: 0.52 });
  const army = new THREE.MeshStandardMaterial({ color: 0x3d5833, roughness: 0.6, metalness: 0.25 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 });
  const greenDot = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const redDot = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0be97, roughness: 0.64 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.72 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.68 }); // Signature California gold-amber jacket sleeve!

  const addFPArm = (x, y, z, rx, ry, rz, twoHand = false) => {
    if (!isFirstPerson) return;
    const arm = new THREE.Group();
    arm.position.set(x, y, z);
    arm.rotation.set(rx, ry, rz);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.085, 0.11), glove);
    arm.add(hand);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.12, 8), skin);
    wrist.rotation.x = Math.PI * 0.5;
    wrist.position.set(0, -0.01, -0.09);
    arm.add(wrist);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.34, 8), sleeve);
    fore.rotation.x = Math.PI * 0.5;
    fore.position.set(0, -0.03, -0.30);
    arm.add(fore);
    g.add(arm);
    if (twoHand) {
      const lArm = new THREE.Group();
      lArm.position.set(0.11, -0.03, 0.28);
      lArm.rotation.set(0.12, -0.45, 0.22);
      const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.11), glove);
      lArm.add(lHand);
      const lFore = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.38, 8), sleeve);
      lFore.rotation.x = Math.PI * 0.5;
      lFore.position.set(0, -0.02, -0.24);
      lArm.add(lFore);
      g.add(lArm);
    }
  };

  let muzzleZ = 0.42;

  if (idx === 0) {
    // 0: 스트리트 피스트 (Dual Boxing Fists!)
    const mkFist = (side) => {
      const f = new THREE.Group();
      f.position.set(side * 0.22, -0.08, 0.16);
      const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.105, 0.115), skin);
      f.add(knuckles);
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.065), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 }));
      wrap.position.set(0, -0.01, -0.04);
      f.add(wrap);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.32, 8), sleeve);
      fore.rotation.x = Math.PI * 0.5;
      fore.position.set(side * 0.04, -0.04, -0.24);
      f.add(fore);
      g.add(f);
      return f;
    };
    g.userData.rightFist = mkFist(-1); // remember FP group rotates Y by PI -> -X is right side on screen!
    g.userData.leftFist = mkFist(1);
    muzzleZ = 0.25;
  } else if (idx === 1) {
    // 1: 캘리 슬러거 배트 (Baseball Bat)
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.021, 0.82, 12), wood);
    bat.position.set(0, 0.28, 0.06);
    bat.rotation.x = 0.35;
    g.add(bat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.040, 0.07, 12), redMat);
    band.position.set(0, 0.48, 0.13);
    band.rotation.x = 0.35;
    g.add(band);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.24, 10), dark);
    grip.position.set(0, 0.0, -0.04);
    grip.rotation.x = 0.35;
    g.add(grip);
    addFPArm(0, -0.03, -0.05, 0.1, 0, 0, false);
    muzzleZ = 0.40;
  } else if (idx === 2) {
    // 2: M9 리버티 (Classic 9mm Pistol)
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.072, 0.31), steel);
    slide.position.set(0, 0.048, 0.13);
    g.add(slide);
    g.userData.slide = slide;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.049,0.03,0.24),dark);
    rail.position.set(0,0.009,0.14);
    g.add(rail);
    for(const side of [-1,1]) {
      const rear=new THREE.Mesh(new THREE.BoxGeometry(0.014,0.015,0.035),dark);
      rear.position.set(side*0.019,0.042,-0.127);
      slide.add(rear);
      for(let j=0;j<5;j++) {
        const groove=new THREE.Mesh(new THREE.BoxGeometry(0.003,0.041,0.005),dark);
        groove.position.set(side*0.028,0.004,-0.119+j*0.011);
        groove.rotation.x=-0.2;
        slide.add(groove);
      }
    }
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.02), greenDot);
    sight.position.set(0, 0.045, 0.14);
    slide.add(sight);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.15, 0.085), dark);
    frame.position.set(0, -0.045, 0.03);
    frame.rotation.x = 0.22;
    g.add(frame);
    addFPArm(0, -0.06, 0.0, 0.06, 0, 0, false);
    muzzleZ = 0.36;
  } else if (idx === 3) {
    // 3: 글록-19 택티컬 (Tactical Polymer Pistol + Under-rail Light)
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.066, 0.30), dark);
    slide.position.set(0, 0.050, 0.13);
    g.add(slide);
    g.userData.slide = slide;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.02), greenDot);
    sight.position.set(0, 0.040, 0.13);
    slide.add(sight);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.16, 0.09), tan);
    frame.position.set(0, -0.048, 0.03);
    frame.rotation.x = 0.22;
    g.add(frame);
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 8), steel);
    light.rotation.x = Math.PI * 0.5;
    light.position.set(0, 0.0, 0.21);
    g.add(light);
    addFPArm(0, -0.06, 0.0, 0.06, 0, 0, false);
    muzzleZ = 0.36;
  } else if (idx === 4) {
    // 4: 사일런트 VIP (Covert Suppressed Silver/Black Pistol!)
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.068, 0.30), silver);
    slide.position.set(0, 0.048, 0.13);
    g.add(slide);
    g.userData.slide = slide;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.15, 0.085), dark);
    frame.position.set(0, -0.045, 0.03);
    frame.rotation.x = 0.22;
    g.add(frame);
    const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 10), dark);
    suppressor.rotation.x = Math.PI * 0.5;
    suppressor.position.set(0, 0.048, 0.41);
    g.add(suppressor);
    const laser = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), redDot);
    laser.position.set(0, 0.01, 0.26);
    g.add(laser);
    addFPArm(0, -0.06, 0.0, 0.06, 0, 0, false);
    muzzleZ = 0.58;
  } else if (idx === 5) {
    // 5: 데저트 매그넘 .50 (Heavy Chrome Hand Cannon!)
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.095, 0.40), silver);
    slide.position.set(0, 0.056, 0.18);
    g.add(slide);
    g.userData.slide = slide;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.022, 0.36), dark);
    rib.position.set(0, 0.056, 0.02);
    slide.add(rib);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.17, 0.10), dark);
    frame.position.set(0, -0.05, 0.04);
    frame.rotation.x = 0.24;
    g.add(frame);
    addFPArm(0, -0.06, 0.01, 0.06, 0, 0, false);
    muzzleZ = 0.46;
  } else if (idx === 6) {
    // 6: 마이크로 우지-X (Compact Machine Pistol SMG)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.096, 0.30), dark);
    body.position.set(0, 0.048, 0.14);
    g.add(body);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), steel);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.052, 0.34);
    g.add(brl);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.15, 0.08), dark);
    grip.position.set(0, -0.05, 0.08);
    g.add(grip);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.25, 0.058), steel);
    mag.position.set(0, -0.15, 0.08);
    g.add(mag);
    g.userData.mag = mag;
    addFPArm(0, -0.05, 0.05, 0.06, 0, 0, false);
    muzzleZ = 0.46;
  } else if (idx === 7) {
    // 7: MP5 메트로 (Tactical SMG with Curved Mag)
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.096, 0.38), dark);
    recv.position.set(0, 0.042, 0.16);
    g.add(recv);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.22, 8), dark);
    shroud.rotation.x = Math.PI * 0.5;
    shroud.position.set(0, 0.036, 0.42);
    g.add(shroud);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8), steel);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.042, 0.56);
    g.add(brl);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.064), steel);
    mag.position.set(0, -0.10, 0.28);
    mag.rotation.x = 0.28;
    g.add(mag);
    g.userData.mag = mag;
    const sight = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 10), steel);
    sight.position.set(0, 0.105, 0.36);
    g.add(sight);
    addFPArm(0, -0.05, 0.0, 0.06, 0, 0, true);
    muzzleZ = 0.66;
  } else if (idx === 8) {
    // 8: 레밍턴 870 펌프 (Classic Wood Pump Shotgun)
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.68, 10), steel);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.052, 0.32);
    g.add(brl);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.56, 8), dark);
    tube.rotation.x = Math.PI * 0.5;
    tube.position.set(0, 0.012, 0.26);
    g.add(tube);
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.095, 0.28), dark);
    recv.position.set(0, 0.03, 0.04);
    g.add(recv);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.074, 0.22), wood);
    pump.position.set(0, -0.005, 0.34);
    g.add(pump);
    g.userData.pump = pump;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.11, 0.28), wood);
    stock.position.set(0, -0.04, -0.18);
    stock.rotation.x = 0.2;
    g.add(stock);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true);
    muzzleZ = 0.72;
  } else if (idx === 9) {
    // 9: 스파스-12 벅샷 (Tactical Combat Buckshot Shotgun!)
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.078, 0.56), dark);
    shroud.position.set(0, 0.048, 0.36);
    g.add(shroud);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.64, 10), steel);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.056, 0.40);
    g.add(brl);
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.11, 0.30), steel);
    recv.position.set(0, 0.036, 0.06);
    g.add(recv);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.068, 0.24), dark);
    pump.position.set(0, -0.012, 0.36);
    g.add(pump);
    g.userData.pump = pump;
    const foldBar = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.022, 0.38), steel);
    foldBar.position.set(0, 0.105, 0.08);
    g.add(foldBar);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true);
    muzzleZ = 0.76;
  } else if (idx === 10) {
    // 10: M4A1 카빈 (Tactical Assault Rifle 1)
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.11, 0.40), dark);
    recv.position.set(0, 0.03, 0.12);
    g.add(recv);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.070, 0.30), steel);
    shroud.position.set(0, 0.045, 0.42);
    g.add(shroud);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 8), steel);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.05, 0.64);
    g.add(brl);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.22, 0.09), steel);
    mag.position.set(0, -0.10, 0.18);
    mag.rotation.x = 0.22;
    g.add(mag);
    g.userData.mag = mag;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.058, 0.12), dark);
    sight.position.set(0, 0.11, 0.09);
    g.add(sight);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), redDot);
    dot.position.set(0, 0.11, 0.09);
    g.add(dot);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true);
    muzzleZ = 0.80;
  } else if (idx === 11) {
    // 11: AK-47 바이스 (Classic Wood & Steel Assault Rifle 2)
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.105, 0.38), steel);
    recv.position.set(0, 0.03, 0.10);
    g.add(recv);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.076, 0.28), wood);
    guard.position.set(0, 0.036, 0.40);
    g.add(guard);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8), dark);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.048, 0.64);
    g.add(brl);
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8), steel);
    gasTube.rotation.x = Math.PI * 0.5;
    gasTube.position.set(0, 0.080, 0.44);
    g.add(gasTube);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.26, 0.088), new THREE.MeshStandardMaterial({ color: 0x7c3a1d, roughness: 0.58 }));
    mag.position.set(0, -0.11, 0.21);
    mag.rotation.x = 0.36;
    g.add(mag);
    g.userData.mag = mag;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.11, 0.26), wood);
    stock.position.set(0, -0.02, -0.18);
    g.add(stock);
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true);
    muzzleZ = 0.82;
  } else if (idx === 12) {
    // 12: SCAR-H 마크스맨 (Desert-Tan Precision Battle Rifle 3 + Scope!)
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.12, 0.46), tan);
    recv.position.set(0, 0.034, 0.16);
    g.add(recv);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.020, 0.46, 8), dark);
    brl.rotation.x = Math.PI * 0.5;
    brl.position.set(0, 0.048, 0.58);
    g.add(brl);
    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.046, 0.09), steel);
    brake.position.set(0, 0.048, 0.82);
    g.add(brake);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.26, 10), dark);
    scope.rotation.x = Math.PI * 0.5;
    scope.position.set(0, 0.125, 0.18);
    g.add(scope);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.20, 0.105), tan);
    mag.position.set(0, -0.095, 0.20);
    g.add(mag);
    g.userData.mag = mag;
    addFPArm(0, -0.06, -0.02, 0.06, 0, 0, true);
    muzzleZ = 0.88;
  } else if (idx === 13) {
    // 13: 벌컨 M134 미니건 (Rotating 6-Barrel Rotary Cannon!)
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12), dark);
    housing.rotation.x = Math.PI * 0.5;
    housing.position.set(0, -0.04, 0.12);
    g.add(housing);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.04), steel);
    handle.position.set(0, 0.12, 0.22);
    g.add(handle);
    const barrels = new THREE.Group();
    barrels.position.set(0, -0.04, 0.56);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.64, 6), steel);
      b.rotation.x = Math.PI * 0.5;
      b.position.set(Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0);
      barrels.add(b);
    }
    const clamp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.080, 0.080, 0.035, 12), dark);
    clamp1.rotation.x = Math.PI * 0.5;
    clamp1.position.z = 0.24;
    const clamp2 = clamp1.clone();
    clamp2.position.z = -0.10;
    barrels.add(clamp1, clamp2);
    g.add(barrels);
    g.userData.barrels = barrels;
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.22), army);
    ammoBox.position.set(-0.14, -0.12, 0.06);
    g.add(ammoBox);
    addFPArm(0, -0.06, -0.08, 0.12, 0, 0, true);
    muzzleZ = 0.92;
  } else {
    // 14: RPG-7 디스트로이어 (Rocket Launcher!)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.92, 12), army);
    tube.rotation.x = Math.PI * 0.5;
    tube.position.set(0, 0.04, 0.24);
    g.add(tube);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.28, 10), wood);
    wrap.rotation.x = Math.PI * 0.5;
    wrap.position.set(0, 0.04, 0.12);
    g.add(wrap);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 12), army);
    cone.rotation.x = Math.PI * 0.5;
    cone.position.set(0, 0.04, -0.24);
    g.add(cone);
    const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 10), redMat);
    warhead.rotation.x = Math.PI * 0.5;
    warhead.position.set(0, 0.04, 0.78);
    g.add(warhead);
    g.userData.warhead = warhead;
    addFPArm(0, -0.07, 0.05, 0.06, 0, 0, true);
    muzzleZ = 0.88;
  }

  // Muzzle flash sprite (dimmer/smaller for silenced VIP pistol!)
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textures.glowTex,
    color: idx === 4 ? 0xbae6fd : 0xffdd77,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const fScale = idx === 4 ? 0.22 : idx === 13 ? 0.85 : idx >= 8 ? 0.66 : 0.48;
  flash.scale.set(fScale, fScale, 1);
  flash.position.set(0, idx === 13 ? -0.04 : 0.05, muzzleZ);
  flash.visible = false;
  g.add(flash);
  g.userData.flash = flash;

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
