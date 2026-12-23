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
    orbitDefense(turret, 1);
    assert.ok(turret.y > 0);
    assert.ok(Math.abs(Math.hypot(turret.x, turret.y) - 160) < 1e-6);
    assert.equal(placeDefense(turret, 210, 0), false);
    defenses = makeDefenses(saved.levels, saved.pads);
    assert.equal(defenses[0].y, -DEFENSE_RADIUS);
    assert.ok(defenses.every(unit => !unit.fixed));
  `, context);
});

test('turrets require line of sight and a burst only chips a direct threat', () => {
  const context = vm.createContext({ assert, locked: null, C: {}, tone() {} });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    const profile = readProgress(null);
    profile.levels.turret = 1;
    defenses = makeDefenses(profile.levels, profile.pads);
    const rock = { x: 0, y: 125, vx: 0, vy: -80, r: 12, alive: true, danger: 'red' };
    debris = [rock];
    assert.equal(nearestThreat(defenses[0]), null);
    rock.y = -225;
    rock.vy = 80;
    defenses[0].cooldown = 0;
    game.t = 0;
    updateDefenses(DT);
    assert.equal(projectiles.length, 1);
    assert.equal(rock.damage, undefined);
    for (let i = 0; i < 120; i++) updateDefenses(DT);
    assert.equal(rock.damage, 5);
    assert.ok(rock.alive && rock.danger === 'red');
    assert.ok(Math.abs(rock.vx) < 6);
  `, context);
});

test('defense placements survive reload and missiles respect player rescues', () => {
  const context = vm.createContext({ assert, locked: null, C: {}, css: () => '',
    sfxWhoosh() {}, sfxBoom() {}, sfxClank() {}, pick: list => list[0] });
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
    assert.ok(far.alive && far.damage > 0);
    assert.equal(game.destroyed, 0);
    for (let i = 0; i < 6; i++) defenseHit({ type: 'missile', target: far });
    assert.equal(game.destroyed, 1);
    assert.ok(near.alive && !far.alive);
  `, context);
});

test('Titans interrupt every tenth clear without extra waves or supplies', () => {
  const context = vm.createContext({
    assert, locked: null, C: {}, pick: colors => colors[0], tone() {}, sfxChime() {},
    sfxWin() {}, scarEarth() {}, sfxBoom() {}, sfxClank() {}
  });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    Object.assign(game, {
      t: 0, hull: 100, fuel: 0, levels: readProgress(null).levels, ammo: { cannon: 0, pulse: 0 },
      cleared: 0, diverted: 0, strikes: 0, destroyed: 0, bosses: 0,
    });
    spawnWave(0);
    for (let wave = 1; wave <= 30; wave++) {
      assert.equal(game.wave, wave);
      assert.equal(game.titan, null);
      debris = [];
      game.fuel = 0;
      advanceWaves(DT);
      assert.equal(game.bossIncoming, wave % 10 === 0);
      assert.equal(game.cleared, wave);
      advanceWaves(2);
      if (wave % 10 !== 0) continue;
      const boss = game.titan;
      assert.equal(game.wave, wave);
      assert.equal(game.bossIncoming, false);
      assert.equal(debris.length, 3);
      assert.ok(debris.every(d => d.danger === 'red'));
      assert.equal(boss.r, 30 + wave / 5);
      const score = runPoints(game);
      if (wave === 10) {
        const distance = hypot(boss.x, boss.y);
        nudge(boss, thrust(-boss.y / distance * 90, boss.x / distance * 90, game.fuel));
        boss.danger = classify(boss, boss.vx, boss.vy);
        assert.equal(boss.danger, 'green');
      } else if (wave === 20) {
        hitEarth(boss);
        assert.equal(game.hull, 56);
      } else {
        for (let i = 0; i < rockStrength(boss); i++) defenseHit({ type: 'turret', target: boss });
        assert.equal(boss.alive, false);
      }
      advanceWaves(DT);
      assert.equal(game.breakLeft, null, 'wait for the escorts');
      debris = boss.alive ? [boss] : [];
      advanceWaves(DT);
      assert.equal(runPoints(game) - score, wave === 10 ? 50 : wave === 20 ? 0 : 58);
      assert.equal(game.cleared, wave);
      assert.equal(game.fuel, 32);
      advanceWaves(2);
      assert.equal(game.wave, wave + 1);
    }
    assert.equal(game.bosses, 2);
  `, context);
});

// Run the browser scripts together without a renderer. At each wave, place
// the new rocks into stable circular orbits to isolate the survival loop.
test('waves continue beyond one minute and keep a bounded active field', () => {
  const context = vm.createContext({
    assert, locked: null, clock: 0, C: {}, css: () => '', sfxChime() {},
    sfxWin() {}, tone() {}, pick: colors => colors[0],
    endGame() { assert.fail('A healthy run ended'); },
  });
  for (const file of ['physics.js', 'progression.js', 'game.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context);
  }
  vm.runInContext(`
    Object.assign(game, {
      t: 0, hull: 100, fuel: 0, flash: 0, shake: 0, cleared: 0, bosses: 0,
      levels: readProgress(null).levels, ammo: { cannon: 0, pulse: 0 }
    });
    satellite = makeSatellite();
    spawnWave(0);
    let lastWave = 0;
    for (let i = 0; i < 72 * 120; i++) {
      if (game.wave !== lastWave || (game.titan && game.breakLeft === null)) {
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
    assert.equal(game.bosses, 3);
    assert.equal(game.cleared, game.wave);
    assert.equal(game.fuel, 100);
    assert.equal(game.hull, 100);
  `, context);
});
