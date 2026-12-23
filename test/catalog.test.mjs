import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCity } from './fixture.mjs';
import { BUILDING_SAMPLE_IDS, OBJECT_SAMPLE_IDS, ALL_SAMPLES } from '../src/samples.js';
import { LANDMARKS, getTerrainHeight } from '../src/terrain.js';
import { createCockpitMesh, createWeaponMesh, VEHICLE_SPECS } from '../src/models.js';

let seed = 24351;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { world, entities, textures } = makeCity();

test('All 31 building samples and 24 object samples compile valid geometries and deploy across the island', () => {
  assert.equal(BUILDING_SAMPLE_IDS.length, 31);
  assert.equal(OBJECT_SAMPLE_IDS.length, 24);
  const { sampleCounts, placementsCount } = world.cityStats;
  const missing = [];
  for (const id of [...BUILDING_SAMPLE_IDS, ...OBJECT_SAMPLE_IDS]) {
    const sample = ALL_SAMPLES[id];
    assert.ok(sample && sample.layers.size > 0, `sample ${id} has no geometry layers`);
    if (!sampleCounts[id] || sampleCounts[id] < 1) missing.push(id);
  }
  assert.deepEqual(missing, [], `undeployed catalog samples: ${missing.join(', ')}`);
  assert.ok(placementsCount >= 1200, `expected >= 1200 total placements, got ${placementsCount}`);
  assert.ok(world.buildingMinimap.length >= 1100, `expected >= 1100 minimap buildings, got ${world.buildingMinimap.length}`);
});

test('Animated wind turbines and airport ATC radar spin cleanly in updateWorld', () => {
  const { animatedRotors, animatedRadars } = world.cityStats;
  assert.ok(animatedRotors.length >= 8, `expected >= 8 wind turbines, got ${animatedRotors.length}`);
  assert.ok(animatedRadars.length >= 1, `expected >= 1 airport ATC radar, got ${animatedRadars.length}`);
  const r0 = animatedRotors[0].rotation.z;
  const a0 = animatedRadars[0].rotation.y;
  world.updateWorld(5.0, 0.016, 0, { x: 0, z: 0 });
  assert.notEqual(animatedRotors[0].rotation.z, r0);
  assert.notEqual(animatedRadars[0].rotation.y, a0);
});

test('New landmarks (City Hall, Pinehill, Cliffside, Helipad) and South Harbor breakwaters are properly sculpted and clear', () => {
  for (const key of ['cityHall', 'pinehill', 'cliffside', 'helipad']) {
    const lm = LANDMARKS[key];
    assert.ok(lm, `missing landmark ${key}`);
    const y = getTerrainHeight(lm.x, lm.z);
    assert.ok(y > 1.0, `${key} height ${y}`);
    assert.equal(world.isPointBlocked(lm.x, lm.z, 0.55, y), false, `${key} blocked`);
  }
  // Curved South Harbor rock breakwaters rise above ocean while keeping shipping channel open
  assert.ok(getTerrainHeight(65, 1368) > 1.5, 'east breakwater crest dry');
  assert.ok(getTerrainHeight(-600, 1366) > 1.5, 'west breakwater crest dry');
  assert.ok(getTerrainHeight(-380, 1368) < -1.0, 'harbor entrance channel open');
});

test('Helipads are walkable and helicopters spawn ready to fly', () => {
  assert.ok(world.helipads.length >= 6, `expected >= 6 helipads, got ${world.helipads.length}`);
  for (const pad of world.helipads) {
    const gh = world.getGroundHeight(pad.x, pad.z, pad.y + 2);
    assert.ok(Math.abs(gh - pad.y) < 0.6, `helipad ${pad.id} deck height mismatch: ${gh} vs ${pad.y}`);
  }
  const helis = entities.vehicles.filter((v) => v.spec.isHeli);
  assert.ok(helis.length >= 4, `expected >= 4 spawned helicopters, got ${helis.length}`);
});

test('RHD 360° cockpits place steering wheel on right side without frustum culling, and all 15 weapons build cleanly', () => {
  for (const key of ['sedan', 'sport', 'suv', 'police', 'van', 'heli']) {
    assert.ok(VEHICLE_SPECS[key].seatX < 0, `${key} seatX must be negative (right side)`);
    const ck = createCockpitMesh(key, VEHICLE_SPECS[key].color);
    let meshCount = 0;
    let culled = 0;
    let minZ = Infinity;
    ck.traverse((c) => {
      if (c.isMesh) {
        meshCount++;
        if (c.frustumCulled) culled++;
        if (c.position.z < minZ) minZ = c.position.z;
      }
    });
    assert.equal(culled, 0, `${key} cockpit must disable frustumCulled on all interior meshes`);
    assert.ok(meshCount >= 24, `${key} cockpit should have full 360° interior panels, got ${meshCount}`);
    assert.ok(minZ < -0.9, `${key} cockpit should include rear cabin geometry (minZ=${minZ})`);
    if (key !== 'heli') {
      assert.ok(ck.userData.wheel && ck.userData.wheel.position.x < -0.25, `${key} steering wheel must be on right side`);
    } else {
      assert.ok(ck.userData.cyclic && ck.userData.mainRotor, 'heli cockpit must have cyclic stick & mainRotor');
    }
  }
  const mockTex = { woodPlankTex: null, muzzleTex: null };
  for (let i = 0; i < 15; i++) {
    const wm = createWeaponMesh(i, mockTex, true);
    let parts = 0;
    wm.traverse((c) => { if (c.isMesh || c.isSprite) parts++; });
    assert.ok(parts >= 4, `weapon ${i} should have detailed geometry, got ${parts}`);
  }
});
