import assert from 'node:assert/strict';
import { makeCity } from './fixture.mjs';
import { stroll } from '../src/behavior.js';
import { driveAI } from '../src/traffic.js';

// Reproducible, accelerated city simulation. This isolates navigation from
// rendering and the player. Run with another integer seed to explore traffic.
const initial = Number(process.argv[2] || 24351);
let seed = initial;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { world: w, entities: e } = makeCity();
const cars = e.vehicles.filter((v) => v.isAi),
  people = e.npcs.filter((n) => n.resident);
const events = {},
  dt = 0.08;
const record = (name) => (events[name] = (events[name] || 0) + 1);
for (let i = 0; i < 2250; i++) {
  for (const l of w.trafficLights) l.update(i * dt);
  for (const v of cars) {
    const phase = v.pull?.phase;
    driveAI(v, { x: -102, z: 60 }, e.vehicles, w, false, dt);
    if (phase === 'parked' && !v.pull) record('departures');
    assert.ok(Number.isFinite(v.x + v.y + v.z));
  }
  for (const n of people) {
    const prev = n.activity,
      ride = !!n.ride,
      crossing = n.crossing;
    stroll(n, w, e.vehicles, dt, i * dt);
    if (ride && !n.ride) record('exits');
    if (crossing && !n.crossing) record('crossings');
    if (n.activity !== prev) record(n.activity);
    if (n.activity === 'visit')
      assert.ok(w.interiors.some((r) => n.x >= r.x0 && n.x <= r.x1 && n.z >= r.z0 && n.z <= r.z1));
    if (n.ride) assert.equal(n.ride.rider, n);
    assert.ok(Number.isFinite(n.x + n.z));
    n.y = w.getGroundHeight(n.x, n.z, 100);
  }
}
for (const key of ['reroutes', 'stops', 'changes']) events[key] = cars.reduce((a, v) => a + (v[key] || 0), 0);
const blocked = cars.filter((v) => v.blockedTime > 30).map((v) => [v.x, v.z, v.blockedTime].map(Math.round));
console.log({
  seed: initial,
  events,
  blocked,
  spawns: w.walks.starts.length,
  buildings: w.walks.spots.filter((p) => p.kind === 'visit').length,
  seats: w.walks.spots.filter((p) => p.kind === 'sit').length,
  crosswalks: w.walks.crossings.length,
});
if (initial === 24351)
  for (const k of [
    'crossings',
    'walk',
    'phone',
    'sit',
    'visit',
    'ride',
    'exits',
    'stops',
    'departures',
    'changes',
    'reroutes',
  ])
    assert.ok(events[k] > 0, k);
