'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

test('only valid placements lock and each new run restores the saved pads', () => {
  const context = vm.createContext({ assert });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    const saved = readProgress(null);
    saved.levels.turret = saved.levels.missile = 1;
    defenses = makeDefenses(saved.levels, saved.pads);
    const [turret, bay] = defenses;
    assert.equal(placeDefense(turret, 0, 0), false);
    assert.equal(placeDefense(turret, 300, 0), false);
    assert.equal(placeDefense(turret, bay.x, bay.y), false);
    assert.equal(placeDefense(turret, 160, 0), true);
    assert.equal(placeDefense(turret, 210, 0), false);
    assert.equal(turret.x, 160);
    assert.equal(placeDefense(bay, -180, 0), true);
    defenses = makeDefenses(saved.levels, saved.pads);
    assert.equal(defenses[0].y, -DEFENSE_RADIUS);
    assert.ok(defenses.every(unit => !unit.fixed));
  `, context);
});

test('defense placements survive reload and missiles respect player rescues', () => {
  const context = vm.createContext({ assert, locked: null, C: {}, css: () => '',
    sfxWhoosh() {}, sfxBoom() {}, pick: list => list[0] });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    const account = readProgress(null);
    bankPoints(account, 190);
    purchase(account, 'turret');
    purchase(account, 'missile');
    purchase(account, 'missile');
    assert.equal(moveDefense(account, 0, 3), true);
    assert.equal(moveDefense(account, 1, 0), false);
    const saved = readProgress(JSON.stringify(account));
    assert.equal(saved.points, 0);
    assert.equal(saved.lifetime, 190);
    assert.equal(saved.pads[3], 0);
    assert.equal(saved.pads[0], 3);
    defenses = makeDefenses(saved.levels, saved.pads);
    assert.ok(defenses[0].y > 0 && defenses[1].y < 0);
    const near = { alive: true, danger: 'red', r: 5, x: 0, y: -150 };
    const far = { ...near, x: 230 };
    debris = [near, far];
    defenses = defenses.filter(d => d.type === 'missile');
    defenses.forEach(d => d.cooldown = 0);
    game.destroyed = 0;
    updateDefenses(DT);
    assert.equal(new Set(projectiles.map(m => m.target)).size, 2);
    near.danger = 'green';
    locked = far;
    updateDefenses(DT);
    assert.equal(projectiles.length, 0);
    assert.ok(near.alive && far.alive);
    locked = null;
    defenses[0].cooldown = 0;
    for (let i = 0; i < 240; i++) updateDefenses(DT);
    assert.equal(game.destroyed, 1);
    assert.ok(near.alive && !far.alive);
  `, context);
});

// Run the browser scripts together without a renderer. At each wave, place
// the new rocks into stable circular orbits to isolate the survival loop.
test('waves continue beyond one minute and keep a bounded active field', () => {
  const context = vm.createContext({
    assert, locked: null, clock: 0, C: {}, css: () => '', sfxChime() {},
    endGame() { assert.fail('A healthy run ended'); },
  });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    Object.assign(game, {
      t: 0, hull: 100, fuel: 0, flash: 0, shake: 0, cleared: 0,
      levels: readProgress(null).levels, ammo: { cannon: 0, pulse: 0 }
    });
    satellite = makeSatellite();
    spawnWave(0);
    let lastWave = 0;
    for (let i = 0; i < 65 * 120; i++) {
      if (game.wave !== lastWave) {
        lastWave = game.wave;
        assert.ok(debris.length <= 16);
        debris.forEach((d, j) => {
          const angle = j * TAU / debris.length;
          Object.assign(d, {
            x: 300 * Math.cos(angle), y: 300 * Math.sin(angle),
            vx: -Math.sqrt(G / 300) * Math.sin(angle), vy: Math.sqrt(G / 300) * Math.cos(angle),
            dangerChecked: false, wasGreen: true
          });
        });
      }
      update(DT);
    }
    assert.ok(game.t > 60);
    assert.ok(game.wave > 30);
    assert.equal(game.cleared, game.wave);
    assert.equal(game.fuel, 100);
    assert.equal(game.hull, 100);
  `, context);
});
