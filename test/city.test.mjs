import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCity } from './fixture.mjs';
import { ROAD_PATHS, ROAD_SEGMENTS, getTerrainHeight } from '../src/terrain.js';
import { roadGeometry, phaseAt } from '../src/streets.js';
import { lanes, driveAI, signalSpeed } from '../src/traffic.js';
import { deployCrew, stepExit, noticeIntruder, stroll } from '../src/behavior.js';

let seed = 24351;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { world, entities } = makeCity();

test('Each road faces upward and follows the ground', () => {
  for (const path of ROAD_PATHS) {
    const g = roadGeometry(path);
    const { position: p, normal: n } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      assert.ok(n.getY(i) >= 0, path.id);
      assert.ok(Math.abs(p.getY(i) - getTerrainHeight(p.getX(i), p.getZ(i)) - 0.055) < 0.001, path.id);
    }
    g.dispose();
  }
  for (const s of ROAD_SEGMENTS)
    for (let i = 0; i <= s.len; i++) {
      const x = s.ax + ((s.bx - s.ax) * i) / s.len,
        z = s.az + ((s.bz - s.az) * i) / s.len;
      assert.ok(getTerrainHeight(x, z) > 0.5, s.id);
      assert.equal(world.isPointBlocked(x, z, s.width * 0.47, getTerrainHeight(x, z)), false, s.id);
    }
});
test('Building lots are separate, level and traversable from the street', () => {
  assert.equal(world.interiors.length, 57);
  for (const r of world.interiors) {
    const x = (r.x0 + r.x1) / 2,
      z = (r.z0 + r.z1) / 2;
    for (const other of world.interiors)
      if (other !== r) {
        assert.ok(other.x1 <= r.x0 || other.x0 >= r.x1 || other.z1 <= r.z0 || other.z0 >= r.z1, r.id);
      }
    for (let j = r.z1 + 3; j >= z; j -= 0.2) {
      assert.ok(!world.isPointBlocked(x, j, 0.5, r.ground), r.id);
      assert.ok(Math.abs(world.getGroundHeight(x, j, r.ground) - r.ground) < 0.35, r.id);
    }
    for (let i = r.x0; i <= r.x1; i++)
      for (let j = r.z0; j <= r.z1; j++) {
        assert.ok(getTerrainHeight(i, j) < r.ground + 0.02, r.id);
      }
    assert.ok(world.isPointBlocked(r.x0, z, 0.4, r.ground), r.id);
  }
});
test('Signals allow one axis at a time and drivers restart after red', () => {
  assert.equal(world.trafficLights.length, 30);
  assert.ok(world.props.filter((p) => p.kind === 'lamp').length > 100);
  for (let i = 0; i < 200; i++) {
    const { ns, ew } = phaseAt(i / 10, 0);
    assert.ok(ns === 'red' || ew === 'red');
  }
  const v = { x: -58, z: 82.65, yaw: Math.PI / 2, spec: { l: 4.6 } };
  const light = world.trafficLights.find((q) => q.x === -44 && q.z === 80);
  light.update(1 - light.offset);
  assert.ok(signalSpeed(v, [light]) < 5);
  light.update(12 - light.offset);
  assert.equal(signalSpeed(v, [light]), Infinity);
});
test('Two minutes of two-way traffic without the original head-on gridlock', () => {
  for (const lane of lanes)
    for (const [x, z] of lane) {
      assert.ok(!world.isPointBlocked(x, z, 1.28, getTerrainHeight(x, z)));
    }
  const cars = entities.vehicles.filter((v) => v.isAi);
  assert.equal(cars.length, 28);
  const moved = cars.map(() => 0);
  const player = { x: -95.4, z: 63 };
  const dt = 1 / 30;
  for (let frame = 0; frame < 3600; frame++) {
    for (const light of world.trafficLights) light.update(frame * dt);
    cars.forEach((v, i) => {
      const x = v.x,
        z = v.z;
      driveAI(v, player, entities.vehicles, world, false, dt);
      moved[i] += Math.hypot(x - v.x, z - v.z);
    });
    if (frame % 900 === 899) {
      assert.ok(
        moved.every((m) => m > 15),
        JSON.stringify(moved),
      );
      moved.fill(0);
    }
  }
});
test('Residents have clear spawns and varied routines', () => {
  const people = entities.npcs.filter((n) => !n.zoneId && !n.stationary);
  assert.equal(people.length, 54);
  const modes = new Set();
  for (const n of people) {
    assert.ok(!world.isPointBlocked(n.x, n.z, 0.45, n.y));
    for (let i = 0; i < 1800; i++) {
      stroll(n, world, entities.vehicles, 1 / 30, i / 30);
      modes.add(n.activity);
    }
  }
  for (const key of ['idle', 'jog', 'walk', 'phone']) assert.ok(modes.has(key), key);
  for (const key of modes) assert.ok(['idle', 'jog', 'walk', 'phone', 'sit', 'visit', 'ride'].includes(key));
});
test('Gang detection requires a clear view and expires behind cover', () => {
  const n = entities.npcs.find((n) => n.isGang);
  Object.assign(n, { x: 242, z: 40, y: 2.78, yaw: 0 });
  const p = { x: 242, z: 55, y: 2.78 };
  function wait(seconds) {
    for (let i = 0; i < seconds * 60; i++) noticeIntruder(n, p, world, [], 1 / 60, true);
    return n.hostile;
  }
  assert.equal(wait(7), false);
  p.z = 30;
  assert.equal(wait(5), false);
  n.yaw = Math.PI;
  assert.equal(wait(0.2), false);
  assert.equal(wait(0.5), true);
  n.yaw = 0;
  p.z = 55;
  assert.equal(wait(0.1), true);
  assert.equal(n.seesPlayer, false);
  assert.equal(wait(5), false);
});
test('Reinforcements stay aboard until exit and can only deploy once', () => {
  const before = entities.npcs.length;
  const v = entities.spawnPoliceReinforcement({ x: 0, z: 80 }, true);
  assert.ok(v && v.passengers === 2);
  assert.equal(entities.npcs.length, before);
  assert.ok(deployCrew(v, entities, world));
  assert.equal(v.speed, 0);
  assert.equal(v.passengers, 0);
  assert.equal(deployCrew(v, entities, world), false);
  for (const n of entities.npcs.slice(before)) {
    assert.ok(n.exit);
    const { pivot } = v.visual.doors.find((d) => d.side === n.exit.side);
    for (let i = 1; i <= 100; i++) {
      if (n.exit) stepExit(n, 1 / 60, i / 60);
      if (i === 48) {
        assert.ok(n.rig.root.visible && Math.abs(pivot.rotation.y) > 1);
        assert.equal(n.rig.weaponMount.visible, false);
      }
    }
    assert.equal(n.exit, null);
    assert.equal(pivot.rotation.y, 0);
    assert.ok(n.attackCd > 0);
  }
});
test('Purchased vehicles clear walls and existing cars, including when ordered indoors', () => {
  for (const [x, z, type] of [
    [52, 108, 'sedan'],
    [-102, 46, 'sport'],
    [-102, 46, 'swat'],
    [92, 56, 'moto'],
    [20, 80, 'van'],
  ]) {
    const car = entities.spawnPurchasedVehicle(type, { x, z, yaw: 0 }, x === 52);
    assert.ok(car, type);
    assert.ok(!world.interiors.some((r) => car.x > r.x0 && car.x < r.x1 && car.z > r.z0 && car.z < r.z1));
    for (let i = 0; i < 5; i += 0.25) {
      const tx = car.x + Math.sin(car.yaw) * i,
        tz = car.z + Math.cos(car.yaw) * i;
      assert.ok(!world.isPointBlocked(tx, tz, car.spec.w / 2, car.y));
    }
  }
});

import { stepDrive } from '../src/traffic.js';
import { recordSighting, searchPoint } from '../src/behavior.js';

test('Paved roads have continuous grades at the center and both shoulders', () => {
  for (const s of ROAD_SEGMENTS.filter((s) => s.type === 'asphalt')) {
    const dx = (s.bx - s.ax) / s.len,
      dz = (s.bz - s.az) / s.len;
    for (const offset of [-0.5, 0, 0.5]) {
      const height = (t) =>
        getTerrainHeight(s.ax + t * dx - offset * s.width * dz, s.az + t * dz + offset * s.width * dx);
      for (let i = 0; i < s.len; i += 0.5) {
        assert.ok(Math.abs(height(i + 0.5) - height(i)) < 0.11, s.id + ' at ' + i);
        assert.ok(Math.abs(height(i + 0.5) + height(i - 0.5) - 2 * height(i)) < 0.04, s.id);
      }
    }
  }
});

test('Gradual launch, consistent acceleration, braking and surface transitions', () => {
  const runs = [];
  for (const fps of [30, 60, 120]) {
    const v = { speed: 0, spec: { maxSpd: 56, accel: 46 } };
    for (let i = 0; i < fps; i++) stepDrive(v, 1, false, false, 1, 1 / fps);
    assert.ok(v.speed * 3.6 > 19 && v.speed * 3.6 < 26);
    runs.push(v.speed);
    v.speed = 45;
    stepDrive(v, 1, false, false, 0.78, 1 / fps);
    assert.ok(v.speed < 45 && v.speed > 44.8);
    for (let i = 0; i < 4 * fps; i++) stepDrive(v, 1, true, false, 1, 1 / fps);
    assert.equal(v.speed, 0);
    for (let i = 0; i < fps; i++) stepDrive(v, -1, false, false, 1, 1 / fps);
    assert.ok(v.speed < 0 && v.speed >= -9);
  }
  assert.ok(Math.max(...runs) - Math.min(...runs) < 0.15);
});

test('Search patrols use a position snapshot until a new sighting', () => {
  const state = { time: 1 },
    p = { x: 12, z: 8 },
    officer = { searchAngle: 0 };
  recordSighting(state, p);
  p.x = 140;
  assert.equal(searchPoint(state, officer).x, 12);
  state.time = 9;
  const q = searchPoint(state, officer);
  assert.ok(Math.hypot(q.x - 12, q.z - 8) <= 22 && q.x !== 12);
  recordSighting(state, p);
  assert.equal(searchPoint(state, officer).x, 140);
});

import { buildLanes } from '../src/traffic.js';
import { buildWalks } from '../src/life.js';
import { touchesCar, rayCar, exitPoint } from '../src/contact.js';

test('Rotated car footprint, near-side impact and safe exits', () => {
  const v = { x: 0, y: 3, z: 0, yaw: Math.PI / 2, spec: { w: 2, l: 5, h: 1.6 } };
  assert.ok(touchesCar(v, 2.65, 0.2, 0.2));
  assert.ok(!touchesCar(v, 0, 1.6, 0.4));
  assert.equal(rayCar(v, { x: 8, y: 4, z: 0 }, { x: -1, y: 0, z: 0 }), 5.5);
  assert.equal(rayCar(v, { x: 8, y: 4, z: 1.6 }, { x: -1, y: 0, z: 0 }), Infinity);
  const mock = { getGroundHeight: () => 3, isPointBlocked: () => false, raycastWorld: (...a) => a.at(-1) };
  const other = { ...v, z: 2.2 };
  assert.ok(exitPoint(v, [v, other], mock).z < 0);
  assert.equal(exitPoint(v, [v], { ...mock, isPointBlocked: () => true }), null);
});

test('A different map builds turns and walkable approaches with no fixed IDs', () => {
  for (const offset of [200, 1500]) {
    const street = (pts) => ({ type: 'asphalt', width: 12, pts: pts.map(([x, z]) => [offset + x, z]) });
    const roads = [
      street([
        [0, 0],
        [180, 0],
        [180, 94],
        [0, 94],
        [0, 0],
      ]),
      street([
        [93, 0],
        [93, 94],
      ]),
    ];
    const graph = buildLanes(roads);
    assert.ok(graph.length >= 4 && graph.some((l) => l.links.size));
    for (const lane of graph)
      for (const [x, z] of lane) assert.ok(x > offset - 8 && z > -8 && x < offset + 188 && z < 102);
    const home = { x0: offset + 15, x1: offset + 35, z0: -31, z1: -16, door: 4 };
    const map = { getGroundHeight: () => 3, isPointBlocked: () => false, props: [], interiors: [home] };
    const segment = { type: 'asphalt', ax: offset, az: 0, bx: offset + 180, bz: 0, width: 12, len: 180 };
    const walks = buildWalks(map, [segment], [], (x, z) => Math.abs(z) < 6.3);
    assert.ok(walks.starts.length && walks.spots.some((q) => q.kind === 'visit'));
    assert.ok(walks.starts.every((p) => p.x < offset + 60));
    assert.equal(buildWalks({ ...map, interiors: [] }, [segment], [], () => false).starts.length, 0);
    assert.equal(buildWalks(map, [{ ...segment, walkable: false }], [], () => false).starts.length, 0);
  }
});

test('Ambient relocation requires both origin and destination outside view', () => {
  const actors = [...entities.npcs, ...entities.vehicles];
  const before = actors.map((a) => [a.x, a.z]);
  entities.populateNearby({ x: -480, z: 135 }, () => false, 1);
  assert.deepEqual(
    before,
    actors.map((a) => [a.x, a.z]),
  );
  const hidden = (x, z) => z < 125;
  entities.populateNearby({ x: -480, z: 135 }, hidden, 1);
  const moved = actors.filter((a, i) => {
    if (before[i][0] === a.x && before[i][1] === a.z) return false;
    assert.ok(hidden(...before[i]) && hidden(a.x, a.z));
    return true;
  });
  assert.ok(moved.length > 0);
});

test('Directional shot reactions recover without a launch and settle on a fatal hit',()=>{
  const n=entities.spawnNPC(-97,63,'civilian',{yaw:0});
  const hp=n.hp,vy=n.vy;
  entities.ragdollNPC(n,1,0,0,1,'torso');
  assert.equal(n.hp,hp-1);
  assert.equal(n.ragdollTimer,0);
  assert.equal(n.vy,vy);
  const pose=(age,fall=false)=>entities.poseCharacterRig(n.rig,'shot',0,age,{...n.shot,age,fall});
  pose(.13);
  assert.ok(n.rig.torso.rotation.z<0);
  pose(.38);
  assert.ok(Math.abs(n.rig.torso.rotation.z)<1e-6);
  entities.ragdollNPC(n,-1,0,0,1,'limb');
  pose(.12);
  assert.ok(n.rig.leftLeg.userData.knee.rotation.x>.4);
  assert.ok(n.rig.torso.rotation.z>0);
  entities.ragdollNPC(n,0,0,-1,hp,'head');
  assert.ok(n.dead);
  pose(.75,true);
  const settled=n.rig.pelvis.quaternion.clone();
  pose(3,true);
  assert.ok(settled.equals(n.rig.pelvis.quaternion));
  assert.ok(n.rig.pelvis.position.y<.3);
});

test('Spatial index covers nearby walls on both sides of cell boundaries',()=>{
  for(const c of world.colliders){
    for(const [x,z] of [[c.x0-11.99,c.z0],[c.x1,c.z1+11.99]])
      assert.ok(world.nearby(x,z,12).includes(c));
  }
  assert.equal(world.nearby(0,0,16),world.colliders);
});

test('Big Echo district arrivals clear nearby structures',async()=>{
  const {LANDMARKS}=await import('../src/terrain.js');
  for(const [k,{x,z,arrivalOffset}] of Object.entries(LANDMARKS)){
    if(arrivalOffset===0)assert.equal(world.isPointBlocked(x,z,.52,getTerrainHeight(x,z)),false,k);
  }
  assert.ok(world.buildingMinimap.length>850);
});

test('Big Echo residents follow UrbanAI goals through the walk graph',async()=>{
  const {createUrban}=await import('../src/urban.js');
  const {readFileSync}=await import('node:fs');
  const people=entities.npcs, residents=people.filter(n=>n.resident&&n.role==='civilian'&&!n.dead);
  const core=createUrban(readFileSync('urbanai/urban.wasm'),JSON.parse(readFileSync('urbanai/configs/city_california.json')),people);
  const before=residents.map(n=>[n.x,n.z]);
  for(let i=0;i<180;i++){
    core.update(1/15,{x:-95,z:63});
    for(const n of residents)stroll(n,world,entities.vehicles,1/15,i/15);
  }
  assert.ok(residents.every(n=>n.urban?.name&&n.urban?.goal));
  assert.ok(residents.filter((n,i)=>Math.hypot(n.x-before[i][0],n.z-before[i][1])>1).length>10);
  assert.ok(residents.some(n=>n.booking||n.wait>0));
});
