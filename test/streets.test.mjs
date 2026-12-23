import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCity } from './fixture.mjs';
import { ROAD_PATHS, ROAD_SEGMENTS, getTerrainHeight } from '../src/terrain.js';
import { ROAD_RISE, classifyRoad } from '../src/streets.js';

let seed = 24351;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { world } = makeCity();

test('Road classification covers all island road types cleanly', () => {
  const seen = new Set(ROAD_PATHS.map((p) => classifyRoad(p)));
  for (const cls of ['dirt', 'highway', 'mountain', 'boulevard', 'urban', 'alley', 'farm']) {
    assert.ok(seen.has(cls), 'missing road class: ' + cls);
  }
});

test('Raised 3D sidewalks lift walking height on outer districts and Sunset Beach boardwalk', () => {
  const checks = [
    // Westside (avenue420, z=420, w=8 -> sidewalk offset ~ +5.5..+6.5)
    { name: 'westside', x: -1300, z: 425.6, minLift: 0.14 },
    // Eastside (east650, x=650, w=9.2 -> sidewalk offset ~ +6.0)
    { name: 'eastside', x: 656.2, z: 240, minLift: 0.14 },
    // Riverside (river_main, z=780, w=8 -> sidewalk offset ~ +5.6)
    { name: 'riverside', x: -240, z: 785.6, minLift: 0.14 },
    // North Cove (cape_rd, z=-700, w=10 -> sidewalk offset ~ +6.6)
    { name: 'north_cove', x: -1380, z: -706.6, minLift: 0.14 },
    // East Hills (hill_cross, z=740, w=10 -> sidewalk offset ~ +6.6)
    { name: 'east_hills', x: 1120, z: 746.6, minLift: 0.14 },
    // Sunset Beach boardwalk (west side of shore seg 6 near (-1520,-112.5) and west_beach seg 0 near (-1535,113))
    { name: 'sunset_boardwalk', x: -1527.4, z: -114.5, minLift: 0.18 },
    { name: 'west_beach_boardwalk', x: -1541.6, z: 113.9, minLift: 0.18 },
  ];
  for (const c of checks) {
    const raw = getTerrainHeight(c.x, c.z);
    const ground = world.getGroundHeight(c.x, c.z, raw + 1.0);
    assert.ok(
      ground >= raw + c.minLift,
      `${c.name} at (${c.x},${c.z}): expected lift >= ${c.minLift}, got ${(ground - raw).toFixed(3)}`
    );
  }
});

test('Road centerlines stay unblocked at ROAD_RISE and signals remain exact', () => {
  assert.equal(world.trafficLights.length, 30);
  for (const s of ROAD_SEGMENTS) {
    const mx = (s.ax + s.bx) * 0.5;
    const mz = (s.az + s.bz) * 0.5;
    const raw = getTerrainHeight(mx, mz);
    const g = world.getGroundHeight(mx, mz, raw + 1.0);
    // Centerline must sit at ROAD_RISE (never falsely raised to sidewalk height unless on a ramp/pier)
    if (s.id !== 'pier') {
      assert.ok(Math.abs(g - (raw + ROAD_RISE)) < 0.02, `${s.id}: diff ${(g - raw).toFixed(3)}`);
    }
    assert.equal(world.isPointBlocked(mx, mz, s.width * 0.45, raw + 0.1), false, `${s.id} blocked`);
  }
});
