'use strict';

let debris = [], particles = [], stars = [], satellite = null, fx = [], defenses = [], projectiles = [];

function makeSatellite(skin = 'Earth') {
  return { x: CX + 160, y: CY - 120, tx: CX + 160, ty: CY - 120, flame: 0, flameAng: 0, skin };
}

function burst(x, y, n, cols, s0, s1) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(s0, s1);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                     life: rand(0.3, 0.9), t: 0, col: pick(cols), size: rand(1, 3.5) });
  }
}
// Directional particle cone (satellite exhaust, embers, etc.)
function coneBurst(x, y, ang, spread, n, col, spd, life) {
  for (let i = 0; i < n; i++) {
    const a = ang + rand(-spread, spread), s = rand(spd * 0.4, spd);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                     life: rand(life * 0.6, life), t: 0, col, size: rand(1, 2.4) });
  }
}
// Combat effects stay on the pixel layer. Score notices share one HUD slot.
function fxRing(x, y, r0, r1, col, life) { fx.push({ type: 'ring', x, y, r0, r1, col, t: 0, life }); }
function rewardNotice(label, points) {
  if (game.practice) return;
  const recent = game.notice;
  if (recent && recent.until > game.t) {
    points += recent.points;
    if (recent.label !== label) label = 'Rescues';
  }
  game.notice = { label, points, until: game.t + 1 };
}
const game = { state: 'menu' };

function makeRoom(count) {
  // Keep recent rocks for bank shots. Retire the oldest safe orbits to
  // bound the cost of the pairwise trajectory forecast on long runs.
  if (debris.length + count > 16) {
    const retiring = debris.filter(d => d !== locked && d.danger !== 'red')
      .slice(0, debris.length + count - 16);
    debris = debris.filter(d => !retiring.includes(d));
  }
}

function spawnWave(i) {
  const wv = WAVES[Math.min(i, WAVES.length - 1)];
  const count = Math.min(7, wv.n + Math.floor(Math.max(0, i - 3) / 2));
  makeRoom(count);
  for (let k = 0; k < count; k++) {
    const d = makeDebris(debris.length, wv.tf * rand(0.9, 1.1), wv.rf * rand(0.9, 1.1));
    d.danger = classify(d, d.vx, d.vy);
    d.wasThreat = d.danger === 'red';
    debris.push(d);
  }
  game.wave = i + 1;
  game.titan = null;
  game.bossIncoming = false;
  game.waveFlash = 1.6;
  game.breakLeft = null;
}

function spawnTitan() {
  const tier = Math.min(5, game.cleared / 10);
  makeRoom(3);
  for (const radius of [30 + 2 * tier, 12, 12]) {
    // Leave space for a deliberate bank shot, even on a crowded field.
    let rock;
    for (let i = 0; i < 24; i++) {
      rock = makeDebris(debris.length, 0.08, 0.32 + tier * 0.06, radius);
      if (debris.every(d => !overlapping(rock, d))) break;
    }
    if (radius > 12) {
      game.titan = rock;
      rock.rotV *= 0.35;
      fxRing(CX + rock.x, CY + rock.y, 110, radius * DEBRIS_VIS, C.red, 0.55);
    }
    rock.danger = classify(rock, rock.vx, rock.vy);
    rock.wasThreat = true;
    debris.push(rock);
  }
  game.bossIncoming = false;
  game.breakLeft = null;
  game.shake = 0.7;
  tone(65, 1, 0.32, 'triangle');
}

function advanceWaves(dt) {
  if (game.breakLeft !== null) {
    game.breakLeft -= dt;
    if (game.breakLeft <= 0) {
      if (game.bossIncoming) spawnTitan();
      else spawnWave(game.wave);
    }
  } else if (!debris.some(d => d.danger === 'red')) {
    game.breakLeft = 2;
    const boss = game.titan;
    if (boss) {
      // A boss is a bonus encounter. Never advance the wave or reload twice.
      if (boss.impacted) return;
      game.bosses++;
      if (boss.alive) {
        if (boss === locked) cancelAim();
        boss.alive = false;
        debris = debris.filter(d => d !== boss);
        burst(CX + boss.x, CY + boss.y, 55, [C.cyan, C.white, C.green], 50, 270);
        fxRing(CX + boss.x, CY + boss.y, 40, 135, C.green, 0.55);
      }
      sfxWin();
    } else {
      game.cleared++;
      resupply(game);
      game.bossIncoming = game.cleared % 10 === 0;
      if (game.bossIncoming) {
        for (let i = 0; i < 3; i++) tone(220 - i * 33, 0.5, 0.13, 'sawtooth', i * 0.5);
      } else sfxChime();
    }
  }
}

function nudge(d, impulse, playerDriven = true) {
  d.vx += impulse.x;
  d.vy += impulse.y;
  d.nudged = true;
  if (playerDriven) d.playerDriven = true;
  d.dangerChecked = false;
  const exhaust = Math.atan2(-impulse.y, -impulse.x);
  coneBurst(CX + d.x, CY + d.y, exhaust, 0.5, playerDriven ? 15 : 4, C.cyan, 160, playerDriven ? 0.45 : 0.2);
}

// Leave enough room for Saturn's rings and a fully extended turret barrel.
const DEFENSE_RADIUS = 114;
const SATELLITE_RADIUS = 168;
function makeDefenses(levels, pads) {
  const out = [];
  for (const [unit, pad] of pads.entries()) {
    const turret = unit < 3, level = unit % 3 + 1;
    if (level > levels[turret ? 'turret' : 'missile']) continue;
    const angle = TAU * pad / 6 - Math.PI / 2;
    out.push({ type: turret ? 'turret' : 'missile', fixed: false, range: turret ? 260 : 345,
      x: Math.cos(angle) * DEFENSE_RADIUS, y: Math.sin(angle) * DEFENSE_RADIUS,
      cooldown: 0.4 + level * 0.14 });
  }
  return out;
}

const MAX_PLACEMENT_RADIUS = 255;
function canPlaceDefense(unit, x, y) {
  const radius = hypot(x, y);
  return !unit.fixed && radius >= DEFENSE_RADIUS - 1 && radius <= MAX_PLACEMENT_RADIUS &&
    defenses.every(other => other === unit || hypot(other.x - x, other.y - y) >= 55);
}

function placeDefense(unit, x, y) {
  if (!canPlaceDefense(unit, x, y)) return false;
  Object.assign(unit, { x, y, fixed: true });
  return true;
}

// Circular orbits use the same softened gravity as the rocks. Placement
// locks the chosen orbit for this run, while the mount keeps travelling.
function orbitDefense(unit, dt) {
  const r2 = Math.max(unit.x * unit.x + unit.y * unit.y, SOFT2);
  const angle = dt * Math.sqrt(G / (r2 * Math.sqrt(r2)));
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const x = unit.x * cos - unit.y * sin;
  unit.y = unit.x * sin + unit.y * cos;
  unit.x = x;
}

function clearShot(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const t = clamp(-(from.x * dx + from.y * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return hypot(from.x + dx * t, from.y + dy * t) > EARTH_R;
}

function nearestThreat(defense) {
  let nearest = null, distance = defense.range;
  for (const rock of debris) {
    if (!rock.alive || rock === locked || rock.danger !== 'red') continue;
    const separation = hypot(rock.x - defense.x, rock.y - defense.y);
    if (separation > distance || !clearShot(defense, rock)) continue;
    if (defense.type === 'missile' && projectiles.some(m =>
      m.type === 'missile' && m.source !== defense && m.target === rock)) continue;
    nearest = rock;
    distance = separation;
  }
  return nearest;
}

function rockStrength(rock) {
  if (rock === game.titan) return rock.r * 2;
  return 9 + Math.ceil(rock.r / 2);
}

function defenseHit(shot) {
  const d = shot.target, missile = shot.type === 'missile';
  if (!d.alive) return;
  const x = CX + d.x, y = CY + d.y;
  d.damage = (d.damage || 0) + (missile ? 3 : 1);
  d.hitFlash = 0.09;
  if (d.damage >= rockStrength(d)) {
    d.alive = false;
    game.destroyed++;
    burst(x, y, 32, [C.white, C.yellow, C.orange, C.red], 60, 290);
    fxRing(x, y, 8, 66, C.orange, 0.38);
    rewardNotice('Intercept', 8);
    sfxBoom();
    return;
  }
  if (missile) {
    burst(x, y, 12, [C.yellow, C.orange, C.white], 45, 180);
    fxRing(x, y, 6, 34, C.orange, 0.23);
    sfxClank(65);
  } else {
    // A short volley can save a grazing shot. Head-on threats still need help.
    const side = d.x * d.vy - d.y * d.vx < 0 ? -1 : 1;
    const factor = side * 1.1 / (hypot(d.x, d.y) || 1);
    nudge(d, { x: -d.y * factor, y: d.x * factor }, false);
    d.danger = classify(d, d.vx, d.vy);
  }
}

function fireBurst(unit, target) {
  const turret = unit.type === 'turret';
  if (!unit.rounds) unit.rounds = turret ? 5 : 2;
  unit.rounds--;
  unit.fireAngle = Math.atan2(target.y - unit.y, target.x - unit.x);
  unit.flashUntil = game.t + 0.075;
  projectiles.push({
    type: unit.type, source: unit, x: unit.x, y: unit.y, target,
    speed: turret ? 580 : 330, life: 1.8, angle: unit.fireAngle
  });
  unit.cooldown = unit.rounds ? (turret ? 0.115 : 0.32) : (turret ? 3.4 : 5.2);
  if (turret) tone(540 + unit.rounds * 70, 0.07, 0.045, 'triangle');
  else sfxWhoosh(0.35);
}

function updateDefenses(dt) {
  if (game.practice || !defenses.length) return;
  for (const unit of defenses) {
    orbitDefense(unit, dt);
    if (unit === game.placement?.unit) continue;
    unit.cooldown -= dt;
    if (unit.cooldown > 0) continue;
    const target = nearestThreat(unit);
    if (target) fireBurst(unit, target);
    else unit.cooldown = 0.1;
  }
  for (const shot of projectiles) {
    shot.life -= dt;
    const target = shot.target;
    if (!target.alive || target === locked || target.danger !== 'red' || !clearShot(shot, target)) {
      shot.life = 0;
      continue;
    }
    const dx = target.x - shot.x, dy = target.y - shot.y;
    const distance = hypot(dx, dy) || 1;
    const travel = Math.min(distance, shot.speed * dt);
    shot.angle = Math.atan2(dy, dx);
    shot.x += dx / distance * travel;
    shot.y += dy / distance * travel;
    if (distance - travel <= target.r * DEBRIS_VIS + 3) {
      defenseHit(shot);
      shot.life = 0;
    }
  }
  projectiles = projectiles.filter(shot => shot.life > 0);
}

function fireWeapon(id) {
  if (game.state !== 'play' || game.practice || locked || game.placement || !game.ammo[id]) return;
  const shots = weaponShots(id, debris);
  if (!shots.length) return;
  game.ammo[id]--;
  for (const shot of shots) {
    nudge(shot.d, shot);
    shot.d.danger = classify(shot.d, shot.d.vx, shot.d.vy);
    fxRing(CX + shot.d.x, CY + shot.d.y, 10, 55, C.cyan, 0.35);
  }
  if (id === 'pulse') fxRing(CX, CY, EARTH_R, 440, C.cyan, 0.6);
  else fx.push({type: 'beam', x: satellite.x, y: satellite.y, tx: CX + shots[0].d.x, ty: CY + shots[0].d.y, t: 0, life: 0.25});
  sfxWhoosh(1);
  hud();
}
function hitEarth(d) {
  d.alive = false;
  d.impacted = true;
  game.hull -= (10 + d.r) * (1 - game.levels.armor * 0.1);
  game.flash = 1;
  game.shake = 1;
  const ix = CX + d.x, iy = CY + d.y;
  burst(ix, iy, 30 + Math.floor(rand(0, 30)), [C.white, C.yellow, C.orange, C.red], 40, 320);
  fx.push({ type: 'shock', x: ix, y: iy, t: 0, life: 0.5 });
  scarEarth(d.x, d.y, d.r);
  sfxBoom();
}

// Rock-vs-rock collisions: bounce, sparks, and "deflect" tracking for player-driven hits
function onRockHit(a, b, spd) {
  const x = CX + (a.x * b.r + b.x * a.r) / (a.r + b.r), y = CY + (a.y * b.r + b.y * a.r) / (a.r + b.r);
  burst(x, y, 6 + Math.min(20, Math.floor(spd / 8)), [C.white, C.yellow, C.amber], 30, 60 + spd);
  fxRing(x, y, 4, 26, C.yellow, 0.3);
  game.shake = Math.max(game.shake, Math.min(0.45, spd / 350));
  a.dangerChecked = b.dangerChecked = false;
  sfxClank(spd);
  if (a.nudged || b.nudged) a.nudged = b.nudged = true;
  if (a.playerDriven || b.playerDriven) {
    for (const d of [a, b]) if (d.danger === 'red') d.strikePending = true;
    a.playerDriven = b.playerDriven = true;
  }
}
const $ = id => document.getElementById(id);

// top-5 scores in localStorage (also keeps the legacy orbitRescueBest key)
function loadScores() {
  try {
    const a = JSON.parse(localStorage.getItem('orbitRescueScores') || '[]').filter(Number.isFinite);
    const legacy = +(localStorage.getItem('orbitRescueBest') || 0);
    if (legacy > 0 && !a.length) a.push(legacy);
    return a.sort((x, y) => y - x).slice(0, 5);
  } catch (e) { return []; }
}
function saveScore(s) {
  const a = loadScores(), prev = a[0] || 0;
  if (s > 0) a.push(s);
  a.sort((x, y) => y - x);
  try {
    localStorage.setItem('orbitRescueScores', JSON.stringify(a.slice(0, 5)));
    localStorage.setItem('orbitRescueBest', Math.max(prev, s));
  } catch (e) { /* storage optional */ }
  return { best: Math.max(prev, s), isNew: s > prev };
}
function resetEarth() {
  if (earthBase) { earthMap = earthBase.slice(); earthCityLive = earthCity.slice(); }
}
function tickFX(dt) {
  for (const p of particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= (1 - 1.5 * dt); p.vy *= (1 - 1.5 * dt);
  }
  particles = particles.filter(p => p.t < p.life);
  for (const f of fx) f.t += dt;
  fx = fx.filter(f => f.t < f.life);
}

function advanceCollapse(dt) {
  const before = game.collapseTime;
  game.collapseTime += dt;
  game.flash = Math.max(0, game.flash - dt * 4);
  game.shake = Math.max(0, game.shake - dt * 2);
  if (before < 0.38 && game.collapseTime >= 0.38) {
    game.shake = 1.6;
    burst(CX, CY, 135, [C.white, C.yellow, C.orange, C.red], 130, 720);
    fxRing(CX, CY, 38, 600, C.orange, 0.95);
    fxRing(CX, CY, 32, 510, C.yellow, 0.85);
    sfxBoom();
    tone(55, 1.5, 0.32, 'triangle');
  }
  tickFX(dt);
}

function update(dt) { // dt is fixed DT; slow-mo runs fewer steps per frame
  game.t += dt;
  updateDefenses(dt);
  if (game.waveFlash > 0) game.waveFlash -= dt;
  if (game.flash > 0) game.flash -= dt / 0.3;
  if (game.shake > 0) game.shake -= dt / 0.5;
  // integrate all rocks, then resolve rock-vs-rock contacts
  for (const d of debris) {
    if (!d.alive) continue;
    step(d, dt);
    if (d.hitFlash > 0) d.hitFlash -= dt;
    d.rot += d.rotV * dt;
    d.trail.push({ x: d.x, y: d.y });
    if (d.trail.length > TRAIL_LEN) d.trail.shift();
  }
  resolveCollisions(debris, onRockHit);
  for (const d of debris) {
    if (!d.alive) continue;
    if (hypot(d.x, d.y) < hitR(d)) { hitEarth(d); continue; }
    if (isGone(d)) { // escaped -> saved
      d.alive = false;
      if (d.wasGreen) tone(1568, 0.15, 0.06); else sfxChime();
      continue;
    }
    d.classifyAt -= dt;
    if (d.classifyAt <= 0 || !d.dangerChecked) {
      d.danger = classify(d, d.vx, d.vy);
      if (d.danger === 'red') d.wasThreat = true;
      d.dangerChecked = true;
      d.classifyAt = CLASSIFY_PERIOD;
      if (d.nudged && !d.credited && d.danger !== 'red' && d.wasThreat) {
        game.diverted++;
        rewardNotice('Diverted', 5);
        d.credited = true;
      }
      if (d.strikePending) {
        d.strikePending = false;
        if (d.danger !== 'red') {
          if (!d.bonusPaid) {
            d.bonusPaid = true;
            game.strikes++;
            rewardNotice('Deflection', 10);
          }
          sfxDeflect();
        }
      }
      if (d.danger === 'green' && !d.wasGreen) {
        sfxChime();
        fxRing(CX + d.x, CY + d.y, d.r * DEBRIS_VIS + 4, d.r * DEBRIS_VIS + 20, C.green, 0.32);
      }
      d.wasGreen = d.danger === 'green';
    }
  }
  debris = debris.filter(d => d.alive);
  if (locked && !locked.alive) cancelAim();
  tickFX(dt);
  // smoke & embers rising from a damaged Earth
  if (game.hull < 60) {
    game._emberT = (game._emberT || 0) - dt;
    if (game._emberT <= 0) {
      game._emberT = game.hull < 30 ? 0.18 : 0.4;
      const a = rand(0, TAU);
      particles.push({ x: CX + Math.cos(a) * EARTH_R, y: CY + Math.sin(a) * EARTH_R,
                       vx: Math.cos(a) * rand(10, 30), vy: Math.sin(a) * rand(10, 30) - 12,
                       life: rand(0.6, 1.1), t: 0, col: pick([C.orange, C.smoke, C.smoke]), size: rand(1, 3) });
    }
  }
  // satellite glide (cosmetic)
  const sat = satellite;
  if (locked) { sat.tx = CX + locked.x; sat.ty = CY + locked.y - 48; }
  else {
    sat.tx = CX + SATELLITE_RADIUS * Math.cos(clock * 0.48);
    sat.ty = CY + SATELLITE_RADIUS * Math.sin(clock * 0.48);
  }
  sat.x += (sat.tx - sat.x) * Math.min(1, 4 * dt);
  sat.y += (sat.ty - sat.y) * Math.min(1, 4 * dt);
  if (sat.flame > 0) sat.flame -= dt;
  if (game.practice) {
    if (game.hull < HULL_MAX || game.t >= PRED_TIME) finishPractice();
  } else if (game.hull <= 0) endGame();
  else advanceWaves(dt);
}
