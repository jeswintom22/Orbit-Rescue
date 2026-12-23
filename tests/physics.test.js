'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DT, step, resolvePair, resolveCollisions, thrust, classify,
  simulateDrag, hitR, isGone, practicePair
} = require('../physics');

test('original fixed step, softened gravity and semi-implicit position update', () => {
  assert.equal(DT, 1 / 120);
  for (const x of [30, 300]) {
    const body = { x, y: 0, vx: 0, vy: 20 };
    const vx = -900000 * x / Math.max(60, x) ** 3 * DT;
    step(body, DT);
    assert.ok(Math.abs(body.vx - vx) < 1e-12);
    assert.equal(body.x, x + vx * DT);
    assert.equal(body.y, 20 * DT);
  }
});

test('contact uses radius squared masses, 1.5x radii and 0.85 restitution', () => {
  const a = { x: 0, y: 0, vx: 30, vy: 1, r: 10 };
  const b = { x: 20, y: 0, vx: -10, vy: 2, r: 5 };
  assert.equal(resolvePair(a, b), 40);
  assert.equal(b.x - a.x, 22.5);
  assert.equal(a.vx * 100 + b.vx * 25, 2750);
  assert.equal(b.vx - a.vx, 34);
  assert.deepEqual([a.vy, b.vy], [1, 2]);
  assert.equal(resolvePair(a, b), 0);
});

test('drag applies a proportional nudge capped by thrust and remaining fuel', () => {
  assert.deepEqual(thrust(0, 0, 100), { x: 0, y: 0, cost: 0 });
  assert.deepEqual(thrust(0, -55, 100), { x: 0, y: -55, cost: 12.5 });
  assert.deepEqual(thrust(200, 0, 100), { x: 110, y: 0, cost: 25 });
  assert.deepEqual(thrust(0, 110, 5), { x: 0, y: 22, cost: 5 });
});

// Independently advance live bodies and compare the forecast with actual contacts.
function playShot(bodies, impulse) {
  const active = structuredClone(bodies);
  active[0].vx += impulse.x;
  active[0].vy += impulse.y;
  const contacts = [], hits = [];
  for (let i = 0; i < 1200; i++) {
    for (const d of active) if (d.alive) step(d, DT);
    resolveCollisions(active, (a, b) => contacts.push([active.indexOf(a), active.indexOf(b)]));
    for (const d of active) {
      if (!d.alive) continue;
      if (Math.hypot(d.x, d.y) < hitR(d)) {
        hits.push({ x: d.x, y: d.y });
        d.alive = false;
      } else if (isGone(d)) d.alive = false;
    }
  }
  return { contacts, hits };
}

test('a single nudge saves two incoming asteroids through a collision', () => {
  const rocks = practicePair();
  const initial = structuredClone(rocks);
  const impulse = thrust(0, 100, 100);
  for (const rock of rocks) assert.equal(classify(rock, rock.vx, rock.vy), 'red');
  const result = simulateDrag(rocks, rocks[0], impulse);
  assert.deepEqual(rocks, initial);
  assert.equal(result.struck.src, rocks[1]);
  assert.equal(result.struckDanger, 'green');
  assert.equal(result.meDanger, 'green');
  assert.deepEqual(playShot(rocks, impulse), { contacts: [[0, 1]], hits: [] });
});

test('a secondary collision changes the forecast and matches the live Earth impact', () => {
  const rocks = practicePair();
  rocks[0].x = 280;
  const impulse = thrust(0, 100, 100);
  assert.equal(simulateDrag(rocks, rocks[0], impulse).struckDanger, 'green');
  rocks.push({ x: 305, y: 60, vx: 0, vy: 0, r: 13, alive: true });
  const result = simulateDrag(rocks, rocks[0], impulse);
  const actual = playShot(rocks, impulse);
  assert.equal(result.struckDanger, 'red');
  assert.deepEqual(actual.contacts.slice(0, 2), [[0, 1], [1, 2]]);
  assert.deepEqual(result.struckHit, actual.hits[0]);
});
