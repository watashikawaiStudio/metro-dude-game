import * as THREE from 'three';

export const WEAPON_CATEGORIES = [
  { id: 'melee',   label: '근접',   icon: '👊', weapons: [0, 1] },
  { id: 'pistol',  label: '권총',   icon: '🔫', weapons: [2, 3, 4, 5] },
  { id: 'smg',     label: 'SMG',    icon: '⚡', weapons: [6, 7] },
  { id: 'shotgun', label: '산탄총', icon: '💥', weapons: [8, 9] },
  { id: 'rifle',   label: '소총',   icon: '🎯', weapons: [10, 11, 12] },
  { id: 'heavy',   label: '중화기', icon: '🚀', weapons: [13, 14] },
];

export function createWeaponDefs() {
  return [
    // MELEE (0..1)
    {
      id: 0, cat: 'melee', name: '스트리트 피스트', sub: '맨손 격투', owned: true, price: 0,
      cd: 0.30, type: 'melee', force: 16, dmg: 26, auto: false,
      magSize: 0, mag: 0, reserve: 0, maxRes: 0, reload: 0, range: 3.1,
      recoil: 0.14, zoomFov: 68, sfx: 'punch', silenced: true,
      statDmg: 22, statRate: 78, statAcc: 95, statRange: 8,
    },
    {
      id: 1, cat: 'melee', name: '캘리 슬러거 배트', sub: '야구 방망이', owned: true, price: 0,
      cd: 0.44, type: 'melee', force: 26, dmg: 52, auto: false,
      magSize: 0, mag: 0, reserve: 0, maxRes: 0, reload: 0, range: 3.7,
      recoil: 0.24, zoomFov: 68, sfx: 'bat', silenced: true,
      statDmg: 45, statRate: 56, statAcc: 92, statRange: 12,
    },

    // PISTOLS (2..5)
    {
      id: 2, cat: 'pistol', name: 'M9 리버티', sub: '권총 1 · 9mm', owned: true, price: 0,
      cd: 0.21, type: 'bullet', force: 12, dmg: 32, auto: false,
      magSize: 15, mag: 15, reserve: 120, maxRes: 180, reload: 1.05, pellets: 1, spread: 0.011, range: 110,
      recoil: 0.28, zoomFov: 56, sfx: 'pistol',
      statDmg: 36, statRate: 62, statAcc: 78, statRange: 55,
    },
    {
      id: 3, cat: 'pistol', name: '글록-19 택티컬', sub: '권총 2 · 속사 9mm', owned: false, price: 220,
      cd: 0.14, type: 'bullet', force: 11, dmg: 28, auto: true,
      magSize: 20, mag: 20, reserve: 160, maxRes: 220, reload: 0.95, pellets: 1, spread: 0.016, range: 105,
      recoil: 0.24, zoomFov: 55, sfx: 'glock',
      statDmg: 33, statRate: 80, statAcc: 75, statRange: 52,
    },
    {
      id: 4, cat: 'pistol', name: '사일런트 VIP', sub: '권총 3 · 소음기 스텔스', owned: false, price: 360,
      cd: 0.22, type: 'bullet', force: 11, dmg: 38, auto: false,
      magSize: 12, mag: 12, reserve: 108, maxRes: 168, reload: 1.10, pellets: 1, spread: 0.007, range: 115,
      recoil: 0.19, zoomFov: 52, sfx: 'silenced', silenced: true,
      statDmg: 42, statRate: 60, statAcc: 92, statRange: 60,
    },
    {
      id: 5, cat: 'pistol', name: '데저트 매그넘 .50', sub: '대구경 권총 · .50 AE', owned: false, price: 480,
      cd: 0.42, type: 'bullet', force: 24, dmg: 84, auto: false,
      magSize: 7, mag: 7, reserve: 56, maxRes: 84, reload: 1.35, pellets: 1, spread: 0.008, range: 140,
      recoil: 0.62, zoomFov: 50, sfx: 'magnum',
      statDmg: 82, statRate: 36, statAcc: 84, statRange: 72,
    },

    // SMGS (6..7)
    {
      id: 6, cat: 'smg', name: '마이크로 우지-X', sub: 'SMG 1 · 초고속 연사', owned: false, price: 420,
      cd: 0.068, type: 'bullet', force: 8, dmg: 19, auto: true,
      magSize: 32, mag: 32, reserve: 256, maxRes: 360, reload: 1.25, pellets: 1, spread: 0.036, range: 90,
      recoil: 0.18, zoomFov: 56, sfx: 'uzi',
      statDmg: 26, statRate: 94, statAcc: 58, statRange: 44,
    },
    {
      id: 7, cat: 'smg', name: 'MP5 메트로', sub: 'SMG 2 · 정밀 전술 SMG', owned: false, price: 580,
      cd: 0.082, type: 'bullet', force: 9, dmg: 24, auto: true,
      magSize: 30, mag: 30, reserve: 240, maxRes: 360, reload: 1.30, pellets: 1, spread: 0.019, range: 115,
      recoil: 0.16, zoomFov: 50, sfx: 'mp5',
      statDmg: 34, statRate: 86, statAcc: 80, statRange: 58,
    },

    // SHOTGUNS (8..9)
    {
      id: 8, cat: 'shotgun', name: '레밍턴 870 펌프', sub: '산탄총 · 8발 펌프액션', owned: false, price: 540,
      cd: 0.68, type: 'bullet', force: 22, dmg: 18, auto: false,
      magSize: 8, mag: 8, reserve: 48, maxRes: 72, reload: 1.50, pellets: 7, spread: 0.072, range: 65,
      recoil: 0.60, zoomFov: 58, sfx: 'shotgun',
      statDmg: 78, statRate: 28, statAcc: 52, statRange: 34,
    },
    {
      id: 9, cat: 'shotgun', name: '스파스-12 벅샷', sub: '벅샷 산탄총 · 고밀도 10펠릿', owned: false, price: 820,
      cd: 0.44, type: 'bullet', force: 26, dmg: 19, auto: false,
      magSize: 8, mag: 8, reserve: 56, maxRes: 80, reload: 1.60, pellets: 10, spread: 0.052, range: 72,
      recoil: 0.68, zoomFov: 56, sfx: 'buckshot',
      statDmg: 94, statRate: 44, statAcc: 64, statRange: 42,
    },

    // RIFLES (10..12)
    {
      id: 10, cat: 'rifle', name: 'M4A1 카빈', sub: '소총 1 · 전술 돌격소총', owned: false, price: 780,
      cd: 0.090, type: 'bullet', force: 11, dmg: 29, auto: true,
      magSize: 30, mag: 30, reserve: 210, maxRes: 330, reload: 1.40, pellets: 1, spread: 0.016, range: 175,
      recoil: 0.22, zoomFov: 46, sfx: 'm4',
      statDmg: 48, statRate: 82, statAcc: 84, statRange: 78,
    },
    {
      id: 11, cat: 'rifle', name: 'AK-47 바이스', sub: '소총 2 · 7.62mm 고화력', owned: false, price: 860,
      cd: 0.108, type: 'bullet', force: 14, dmg: 38, auto: true,
      magSize: 30, mag: 30, reserve: 210, maxRes: 330, reload: 1.55, pellets: 1, spread: 0.022, range: 170,
      recoil: 0.30, zoomFov: 48, sfx: 'ak47',
      statDmg: 62, statRate: 72, statAcc: 74, statRange: 76,
    },
    {
      id: 12, cat: 'rifle', name: 'SCAR-H 마크스맨', sub: '소총 3 · 스코프 정밀 전투소총', owned: false, price: 1150,
      cd: 0.165, type: 'bullet', force: 18, dmg: 56, auto: true,
      magSize: 20, mag: 20, reserve: 140, maxRes: 220, reload: 1.55, pellets: 1, spread: 0.004, range: 240,
      recoil: 0.36, zoomFov: 30, sfx: 'scar',
      statDmg: 78, statRate: 58, statAcc: 96, statRange: 94,
    },

    // HEAVY (13..14)
    {
      id: 13, cat: 'heavy', name: '벌컨 M134 미니건', sub: '미니건 · 6총열 회전 기관포', owned: false, price: 1650,
      cd: 0.042, type: 'bullet', force: 12, dmg: 25, auto: true, minigun: true,
      magSize: 200, mag: 200, reserve: 600, maxRes: 1000, reload: 2.35, pellets: 1, spread: 0.032, range: 165,
      recoil: 0.14, zoomFov: 60, sfx: 'minigunShot',
      statDmg: 74, statRate: 100, statAcc: 62, statRange: 74,
    },
    {
      id: 14, cat: 'heavy', name: 'RPG-7 디스트로이어', sub: 'RPG · 대전차 로켓 런처', owned: false, price: 1850,
      cd: 1.25, type: 'rocket', force: 48, dmg: 200, auto: false,
      magSize: 1, mag: 1, reserve: 8, maxRes: 14, reload: 1.95, range: 260,
      recoil: 0.72, zoomFov: 54, sfx: 'rpg',
      statDmg: 100, statRate: 16, statAcc: 76, statRange: 90,
    },
  ];
}

export function createVFXSystem(scene, textures, world) {
  const particles = [];
  const decals = [];
  const tracers = [];
  const rockets = [];
  const grenades = [];
  const shockwaves = [];

  const partGeo = new THREE.BoxGeometry(1, 1, 1);
  const bloodMatBase = new THREE.MeshStandardMaterial({ color: 0xb90f1a, roughness: 0.35 });
  const bloodDarkMat = new THREE.MeshStandardMaterial({ color: 0x6b060d, roughness: 0.4 });
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a });
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0x2f343c, roughness: 0.95, transparent: true, opacity: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.9, roughness: 0.25 });
  const waterMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.9 });

  const bloodDecalMat = new THREE.MeshBasicMaterial({
    map: textures.bloodSplatTex, transparent: true, alphaTest: 0.04,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const scorchDecalMat = new THREE.MeshBasicMaterial({
    map: textures.scorchTex, transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });

  function spawnPart(x, y, z, vx, vy, vz, size, life, mat, grav = 18) {
    if (particles.length > 260) {
      const old = particles.shift();
      scene.remove(old.mesh);
    }
    const m = new THREE.Mesh(partGeo, mat);
    m.scale.setScalar(size);
    m.position.set(x, y, z);
    scene.add(m);
    particles.push({ mesh: m, vx, vy, vz, life, maxLife: life, grav, size, spin: (Math.random() - 0.5) * 12 });
  }

  function spawnDecal(x, y, z, size, isScorch = false) {
    const gh = world.getGroundHeight(x, z, y);
    if (gh < 0.2) return; // Never place ground decals floating on ocean water
    if (decals.length > 80) {
      const old = decals.shift();
      scene.remove(old.mesh);
    }
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(g, isScorch ? scorchDecalMat : bloodDecalMat);
    m.position.set(x, gh + 0.055, z);
    m.rotation.y = Math.random() * Math.PI * 2;
    scene.add(m);
    decals.push({ mesh: m, life: isScorch ? 45 : 35 });
  }

  function spawnBloodBurst(x, y, z, dx, dz, intensity = 1.0) {
    const count = Math.floor(11 * intensity);
    for (let i = 0; i < count; i++) {
      const spd = (3 + Math.random() * 8) * intensity;
      const sx = dx + (Math.random() - 0.5) * 0.9;
      const sz = dz + (Math.random() - 0.5) * 0.9;
      spawnPart(x, y + 0.8 + Math.random() * 0.7, z, sx * spd, 2.2 + Math.random() * 5.2, sz * spd, 0.09 + Math.random() * 0.14, 0.5 + Math.random() * 0.45, i % 3 === 0 ? bloodDarkMat : bloodMatBase, 22);
    }
    spawnDecal(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6, (1.3 + Math.random() * 0.9) * Math.min(1.5, intensity), false);
  }

  function spawnSparks(x, y, z, count = 8, isWater = false) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 3 + Math.random() * 8;
      spawnPart(x, y, z, Math.cos(a) * s, 2 + Math.random() * 6, Math.sin(a) * s, isWater ? 0.22 : 0.09, 0.3 + Math.random() * 0.35, isWater ? waterMat : sparkMat, isWater ? 15 : 18);
    }
  }

  function spawnWaterSpray(x, y, z, vx, vz) {
    spawnPart(x + (Math.random() - 0.5) * 1.1, y + 0.15, z + (Math.random() - 0.5) * 1.1, vx + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.8, vz + (Math.random() - 0.5) * 3, 0.26 + Math.random() * 0.2, 0.45, waterMat, 14);
  }

  function spawnSmoke(x, y, z, count = 4, scale = 0.65) {
    for (let i = 0; i < count; i++) {
      spawnPart(x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2.5, 2.5 + Math.random() * 3.0, (Math.random() - 0.5) * 2.5, scale * (0.7 + Math.random() * 0.6), 0.7 + Math.random() * 0.7, smokeMat, -1.5);
    }
  }

  function spawnFireFlame(x, y, z) {
    for (let i = 0; i < 2; i++) {
      spawnPart(
        x + (Math.random() - 0.5) * 0.9, y + 0.1 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.9,
        (Math.random() - 0.5) * 1.6, 3.2 + Math.random() * 2.6, (Math.random() - 0.5) * 1.6,
        0.28 + Math.random() * 0.24, 0.35 + Math.random() * 0.22,
        Math.random() < 0.35 ? sparkMat : fireMat, -3.5
      );
    }
  }

  function spawnConcreteDust(x, y, z) {
    for (let i = 0; i < 6; i++) {
      spawnPart(x, y, z, (Math.random() - 0.5) * 5, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 5, 0.11, 0.35, concreteMat, 14);
    }
  }

  function spawnShellCasing(x, y, z, rx, rz) {
    spawnPart(x, y, z, rx * (2.5 + Math.random() * 2), 2.5 + Math.random() * 1.4, rz * (2.5 + Math.random() * 2), 0.055, 1.0, brassMat, 20);
  }

  function spawnTracer(ax, ay, az, bx, by, bz, color = 0xffe57f) {
    const start = new THREE.Vector3(ax, ay, az);
    const end = new THREE.Vector3(bx, by, bz);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.2) return;
    const g = new THREE.CylinderGeometry(0.025, 0.025, len, 4);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(g, mat);
    m.position.copy(start).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    scene.add(m);
    tracers.push({ mesh: m, mat, life: 0.08, maxLife: 0.08 });
  }

  function spawnExplosionVisual(x, y, z, radius = 14) {
    spawnDecal(x, y, z, radius * 0.52, true);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 4 + Math.random() * 16;
      spawnPart(x, y + 0.5, z, Math.cos(a) * s, 3 + Math.random() * 12, Math.sin(a) * s, 0.45 + Math.random() * 0.55, 0.55 + Math.random() * 0.4, i % 3 === 0 ? sparkMat : fireMat, 6);
    }
    spawnSmoke(x, y + 1.0, z, 12, 1.35);

    const ringGeo = new THREE.RingGeometry(0.5, 1.6, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(x, y + 0.25, z);
    scene.add(ring);
    shockwaves.push({ mesh: ring, mat: ringMat, life: 0.42, maxLife: 0.42, radius });
  }

  function spawnRocket(x, y, z, vx, vy, vz, dmg, force) {
    const g = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0x3b5332 }));
    tube.rotation.x = Math.PI * 0.5;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 8), new THREE.MeshBasicMaterial({ color: 0xff5522 }));
    tip.rotation.x = Math.PI * 0.5;
    tip.position.z = 0.44;
    g.add(tube, tip);
    g.position.set(x, y, z);
    g.lookAt(x + vx, y + vy, z + vz);
    scene.add(g);
    rockets.push({ mesh: g, x, y, z, vx, vy, vz, life: 3.6, dmg, force });
  }

  function spawnGrenade(x, y, z, vx, vy, vz) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshStandardMaterial({ color: 0x3b5332, emissive: 0x000000 }));
    m.position.set(x, y, z);
    scene.add(m);
    grenades.push({ mesh: m, x, y, z, vx, vy, vz, fuse: 2.1 });
  }

  function updateVFX(dt, onExplode, onBounce) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vy -= p.grav * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.z += p.spin * dt;
      const gh = Math.max(0, world.getGroundHeight(p.mesh.position.x, p.mesh.position.z, p.mesh.position.y));
      if (p.mesh.position.y < gh + 0.05 && p.grav > 0) {
        p.mesh.position.y = gh + 0.05;
        p.vy *= -0.25; p.vx *= 0.6; p.vz *= 0.6;
      }
      const k = Math.max(0.12, p.life / p.maxLife);
      p.mesh.scale.setScalar(p.size * k);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
      }
    }

    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      t.mat.opacity = Math.max(0, t.life / t.maxLife);
      if (t.life <= 0) {
        scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mat.dispose();
        tracers.splice(i, 1);
      }
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      const p = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.mesh.scale.setScalar(1 + p * sw.radius * 0.9);
      sw.mat.opacity = (1 - p) * 0.85;
      if (sw.life <= 0) {
        scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mat.dispose();
        shockwaves.splice(i, 1);
      }
    }

    for (let i = decals.length - 1; i >= 0; i--) {
      decals[i].life -= dt;
      if (decals[i].life <= 0) {
        scene.remove(decals[i].mesh);
        decals[i].mesh.geometry.dispose();
        decals.splice(i, 1);
      }
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.life -= dt;
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      r.mesh.position.set(r.x, r.y, r.z);
      if (Math.random() < 0.75) spawnSmoke(r.x, r.y, r.z, 1, 0.35);
      const stepDist = Math.hypot(r.vx, r.vy, r.vz) * dt;
      const hitWall = world.raycastWorld(r.x - r.vx * dt, r.y - r.vy * dt, r.z - r.vz * dt, r.vx, r.vy, r.vz, stepDist + 0.5) < stepDist + 0.4;
      const hitGround = r.y <= Math.max(0, world.getGroundHeight(r.x, r.z, r.y));
      const extraHit = onExplode('checkRocket', r);
      if (r.life <= 0 || hitWall || hitGround || extraHit) {
        scene.remove(r.mesh);
        rockets.splice(i, 1);
        onExplode('detonate', r.x, r.y, r.z, 17, r.force);
      }
    }

    for (let i = grenades.length - 1; i >= 0; i--) {
      const g = grenades[i];
      g.fuse -= dt;
      g.vy -= 24 * dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      world.resolveCollision(g, 0.25);
      const gh = Math.max(0, world.getGroundHeight(g.x, g.z, g.y));
      if (g.y <= gh + 0.18) {
        g.y = gh + 0.18;
        if (g.vy < -2.4) { g.vy = -g.vy * 0.48; onBounce(); } else g.vy = 0;
        g.vx *= Math.pow(0.14, dt); g.vz *= Math.pow(0.14, dt);
      }
      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += dt * 6;
      const blink = Math.floor(g.fuse * 8) % 2 === 0;
      g.mesh.material.emissive.setHex(blink ? 0xff2200 : 0x000000);
      if (g.fuse <= 0) {
        scene.remove(g.mesh);
        grenades.splice(i, 1);
        onExplode('detonate', g.x, g.y, g.z, 16, 40);
      }
    }
  }

  return {
    spawnBloodBurst, spawnSparks, spawnWaterSpray, spawnSmoke, spawnFireFlame,
    spawnConcreteDust, spawnShellCasing, spawnTracer, spawnExplosionVisual,
    spawnRocket, spawnGrenade, updateVFX,
  };
}
