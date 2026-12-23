'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readProgress, purchase, runPoints, resupply, weaponShots } = require('../progression');

test('points reward wave clears, rescues and collision bonuses even when hull is lost', () => {
  assert.equal(runPoints({ cleared: 2, diverted: 3, strikes: 1, hull: 0 }), 45);
});

test('a purchase deducts points and survives a save and reload', () => {
  const account = readProgress(null);
  account.points = 25;
  assert.equal(purchase(account, 'pulse'), false);
  assert.equal(purchase(account, 'cannon'), true);
  const next = readProgress(JSON.stringify(account));
  assert.equal(next.points, 0);
  assert.equal(next.levels.cannon, 1);
  assert.equal(purchase(next, 'cannon'), false);
  next.points = 200;
  assert.equal(purchase(next, 'cannon'), true);
  assert.equal(purchase(next, 'cannon'), true);
  assert.equal(purchase(next, 'cannon'), false);
  assert.equal(next.points, 45);
  assert.equal(next.levels.cannon, 3);
});

test('invalid save data cannot grant points or extra upgrade levels', () => {
  const blank = readProgress(null);
  assert.deepEqual(readProgress('not JSON'), blank);
  assert.deepEqual(readProgress('{"points":-2,"levels":{"armor":99,"fuel":-1}}'), blank);
});

test('fuel and charges replenish without exceeding the purchased capacity', () => {
  const run = { cleared: 2, fuel: 0, levels: { cannon: 2, pulse: 0, fuel: 2 }, ammo: { cannon: 0, pulse: 0 } };
  resupply(run);
  assert.equal(run.fuel, 48);
  assert.equal(run.ammo.cannon, 0);
  run.cleared = 3;
  resupply(run);
  assert.deepEqual(run.ammo, { cannon: 1, pulse: 0 });
  for (const n of [6, 9]) {
    run.cleared = n;
    resupply(run);
  }
  assert.equal(run.fuel, 100);
  assert.deepEqual(run.ammo, { cannon: 2, pulse: 0 });
});

test('weapons target live threats and respect the original speed change limit', () => {
  const near = { x: 100, y: 0, vx: -5, vy: -1, danger: 'red', alive: true };
  const far = { ...near, x: 0, y: -300 };
  const safe = { ...near, x: 80, danger: 'green' };
  const dead = { ...near, x: 70, alive: false };
  const rocks = [safe, far, dead, near];
  const cannon = weaponShots('cannon', rocks);
  assert.equal(cannon.length, 1);
  assert.equal(cannon[0].d, near);
  assert.equal(cannon[0].y, -100);
  const pulse = weaponShots('pulse', rocks);
  assert.equal(pulse.length, 2);
  for (const { d, x, y } of pulse) {
    assert.ok(d.x * x + d.y * y > 0);
    assert.ok(Math.abs(Math.hypot(x, y) - 110) < 1e-8);
  }
  assert.deepEqual(weaponShots('pulse', [safe, dead]), []);
});
