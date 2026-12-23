'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readProgress, purchase, runPoints, resupply, weaponShots, planets, selectPlanet, bankPoints, equipSkin } = require('../progression');

test('skin purchases persist and switching skins never spends points twice', () => {
  const old = readProgress('{"points":40,"lifetime":120,"planet":"Mars"}');
  assert.equal(old.skin, 'classic');
  assert.equal(equipSkin(old, 'aurora'), false);
  assert.equal(equipSkin(old, 'ember'), true);
  const saved = readProgress(JSON.stringify(old));
  assert.equal(saved.skin, 'ember');
  assert.equal(equipSkin(saved, 'classic'), true);
  assert.equal(equipSkin(saved, 'ember'), true);
  assert.equal(saved.points, 0);
  assert.equal(saved.lifetime, 120);
  assert.equal(saved.planet, 'Mars');
  assert.equal(readProgress('{"skin":"ember"}').skin, 'classic');
});

test('points reward wave clears, rescues and collision bonuses even when hull is lost', () => {
  assert.equal(runPoints({ cleared: 2, diverted: 3, strikes: 1, hull: 0 }), 45);
});

test('a purchase deducts points and survives a save and reload', () => {
  const account = readProgress(null);
  bankPoints(account, 25);
  assert.equal(purchase(account, 'pulse'), false);
  assert.equal(purchase(account, 'cannon'), true);
  const next = readProgress(JSON.stringify(account));
  assert.equal(next.points, 0);
  assert.equal(next.levels.cannon, 1);
  assert.equal(purchase(next, 'cannon'), false);
  bankPoints(next, 200);
  assert.equal(purchase(next, 'cannon'), true);
  assert.equal(purchase(next, 'cannon'), true);
  assert.equal(purchase(next, 'cannon'), false);
  assert.equal(next.points, 45);
  assert.equal(next.levels.cannon, 3);
});

test('old saves count every purchased tier once, including an empty wallet', () => {
  const oldSave = { points: 0, levels: { cannon: 2, fuel: 1 } };
  const profile = readProgress(JSON.stringify(oldSave));
  assert.equal(profile.lifetime, 25 + 55 + 20);
  assert.equal(profile.points, 0);
  assert.equal(selectPlanet(profile, 'Mars'), true);
  assert.deepEqual(readProgress(JSON.stringify(profile)), profile);
  oldSave.points = 150;
  assert.equal(readProgress(JSON.stringify(oldSave)).lifetime, 250);
});

test('spending before and after an unlock never changes lifetime progress', () => {
  const profile = readProgress(null);
  assert.equal(profile.planet, 'Earth');
  assert.deepEqual(bankPoints(profile, 95), []);
  assert.equal(purchase(profile, 'cannon'), true);
  assert.equal(selectPlanet(profile, 'Mars'), false);
  assert.deepEqual(bankPoints(profile, 5).map(p => p.name), ['Mars']);
  assert.equal(selectPlanet(profile, 'Mars'), true);
  assert.equal(purchase(profile, 'pulse'), true);
  assert.equal(profile.points, 30);
  assert.equal(profile.lifetime, 100);
  const next = readProgress(JSON.stringify(profile));
  assert.deepEqual(next, profile);
  assert.deepEqual(bankPoints(next, 0), []);
  assert.equal(selectPlanet(next, 'Neptune'), false);
  assert.equal(next.planet, 'Mars');
});

test('one run can unlock multiple planets and locked or unknown selections fall back to Earth', () => {
  const profile = readProgress('{"planet":"Saturn","points":50}');
  assert.equal(profile.planet, 'Earth');
  assert.equal(selectPlanet(profile, 'Atlantis'), false);
  assert.deepEqual(bankPoints(profile, 450).map(p => p.name), ['Mars', 'Venus', 'Jupiter']);
  assert.deepEqual(bankPoints(profile, 800).map(p => p.name), ['Saturn', 'Neptune']);
  assert.deepEqual(bankPoints(profile, 100), []);
  for (const p of planets) assert.equal(selectPlanet(profile, p.name), true);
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

test('placed defense upgrades are purchasable and auto-defense kills earn points', () => {
  const account = readProgress(null);
  account.points = 85;
  assert.equal(purchase(account, 'turret'), true);
  assert.equal(purchase(account, 'missile'), true);
  assert.equal(account.points, 0);
  assert.equal(account.levels.turret, 1);
  assert.equal(account.levels.missile, 1);
  assert.equal(runPoints({ cleared: 0, diverted: 0, strikes: 0, destroyed: 2 }), 16);
});
