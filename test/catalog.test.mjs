import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCity } from './fixture.mjs';
import { BUILDING_SAMPLE_IDS, OBJECT_SAMPLE_IDS, ALL_SAMPLES } from '../src/samples.js';
import { LANDMARKS, getTerrainHeight } from '../src/terrain.js';

let seed = 24351;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { world } = makeCity();

test('All 31 building samples and 23 object samples compile valid geometries and deploy across the island', () => {
  assert.equal(BUILDING_SAMPLE_IDS.length, 31);
  assert.equal(OBJECT_SAMPLE_IDS.length, 23);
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

test('New landmarks (City Hall, Pinehill, Cliffside) and South Harbor breakwaters are properly sculpted and clear', () => {
  for (const key of ['cityHall', 'pinehill', 'cliffside']) {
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
