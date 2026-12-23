import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveBody, separateCars, damageVehicle, tickFire, blast, enginePower, walls } from '../src/dynamics.js';
function car(opts = {}) {
  return {
    x: 0,
    z: 0,
    y: 2,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: 360,
    maxHp: 360,
    spec: { w: 2, l: 4, h: 1.5, mass: 1 },
    ...opts,
  };
}
const flat = { colliders: [], getGroundHeight: () => 2 };
test('Thin wall at high speed stops the hull, rebounds and takes damage once', () => {
  const v = car({ vz: 32 });
  const wall = { x0: -5, x1: 5, z0: 3, z1: 3.025, yMin: 0, yMax: 6 };
  moveBody(v, { ...flat, colliders: [wall] }, 0.075);
  assert.ok(v.z <= 1 && v.vz < 0 && v.front > 0 && v.hp < 360);
  const hp = v.hp;
  walls(v, [wall]);
  assert.equal(v.hp, hp);
});
test('Impulse preserves momentum, lighter vehicle moves further, wall wins over separation', () => {
  const a = car({ vz: 20 }),
    b = car({ z: 3.85 });
  a.spec.mass = 2;
  assert.ok(separateCars(a, b));
  assert.ok(b.vz > a.vz && b.hp < a.hp);
  assert.ok(Math.abs(2 * a.vz + b.vz - 40) < 1e-6);
  walls(b, [{ x0: -2, x1: 2, z0: 5.9, z1: 6, yMin: 0, yMax: 8 }]);
  assert.ok(b.z <= 3.900001 && b.vz < 0);
});
test('Ramp carries launch velocity through crest and lands across frame rates', () => {
  for (const fps of [30, 60, 120]) {
    const v = car({ vz: 27 }),
      world = { ...flat, getGroundHeight: (x, z) => (z <= 16 ? 2 + 0.3 * z : 2) };
    let peak = 0;
    for (let i = 0; i < 4 * fps; i++) {
      moveBody(v, world, 1 / fps);
      peak = Math.max(peak, v.y);
    }
    assert.ok(peak > 9.5 && peak < 10.5, String(peak));
    assert.equal(v.y, 2);
    assert.equal(v.airborne, false);
  }
});
test('Blast launches, engine loses power, fire expires once', () => {
  const v = car();
  blast(v, 1, 0, 22);
  moveBody(v, flat, 0.05);
  assert.ok(v.y > 2 && v.vx > 0 && enginePower(v) < 1);
  damageVehicle(v, 500);
  assert.equal(enginePower(v), 0);
  assert.equal(tickFire(v, 2), false);
  damageVehicle(v, 42);
  assert.equal(tickFire(v, 0.7), true);
  assert.equal(tickFire(v, 1), false);
  assert.ok(v.dead);
});
