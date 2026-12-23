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

function spawnWave(i) {
  const wv = WAVES[Math.min(i, WAVES.length - 1)];
  const count = Math.min(7, wv.n + Math.floor(Math.max(0, i - 3) / 2));
  // Keep recent rocks for bank shots. Retire the oldest safe orbits to
  // bound the cost of the pairwise trajectory forecast on long runs.
  if (debris.length + count > 16) {
    const retiring = debris.filter(d => d !== locked && d.danger !== 'red')
      .slice(0, debris.length + count - 16);
    debris = debris.filter(d => !retiring.includes(d));
  }
  for (let k = 0; k < count; k++) {
    const d = makeDebris(debris.length, wv.tf * rand(0.9, 1.1), wv.rf * rand(0.9, 1.1));
    d.danger = classify(d, d.vx, d.vy);
    d.wasThreat = d.danger === 'red';
    debris.push(d);
  }
  game.wave = i + 1;
  game.waveFlash = 1.6;
  game.breakLeft = null;
}

function advanceWaves(dt) {
  if (game.breakLeft !== null) {
    game.breakLeft -= dt;
    if (game.breakLeft <= 0) spawnWave(game.wave);
  } else if (!debris.some(d => d.danger === 'red')) {
    game.cleared++;
    resupply(game);
    game.breakLeft = 2;
    sfxChime();
  }
}

function nudge(d, impulse, playerDriven = true) {
  d.vx += impulse.x;
  d.vy += impulse.y;
  d.nudged = true;
  if (playerDriven) d.playerDriven = true;
  d.dangerChecked = false;
  const exhaust = Math.atan2(-impulse.y, -impulse.x);
  coneBurst(CX + d.x, CY + d.y, exhaust, 0.5, 12, C.cyan, 160, 0.45);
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
    out.push({ type: turret ? 'turret' : 'missile', level, fixed: false, range: turret ? 420 : 700,
      x: Math.cos(angle) * DEFENSE_RADIUS, y: Math.sin(angle) * DEFENSE_RADIUS,
      cooldown: turret ? 1.2 + level * 0.35 : 2.4 + level * 0.55 });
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

function nearestThreat(defense) {
  let nearest = null, distance = defense.range;
  for (const rock of debris) {
    if (!rock.alive || rock === locked || rock.danger !== 'red') continue;
    if (defense.type === 'missile' && projectiles.some(m => m.target === rock)) continue;
    const separation = hypot(rock.x - defense.x, rock.y - defense.y);
    if (separation <= distance) { nearest = rock; distance = separation; }
  }
  return nearest;
}

function destroyByMissile(d) {
  if (!d || !d.alive) return;
  d.alive = false;
  game.destroyed++;
  const x = CX + d.x, y = CY + d.y;
  burst(x, y, 22, [C.white, C.yellow, C.orange, C.red], 50, 260);
  fxRing(x, y, 8, 58, C.orange, 0.45);
  rewardNotice('Intercept', 8);
  sfxBoom();
}

function updateDefenses(dt) {
  if (game.practice) return;
  for (const defense of defenses) {
    if (defense === game.placement?.unit) continue;
    defense.cooldown -= dt;
    if (defense.cooldown > 0) continue;
    const target = nearestThreat(defense);
    if (!target) {
      defense.cooldown = defense.type === 'turret' ? 0.4 : 0.8;
      continue;
    }
    if (defense.type === 'turret') {
      const distance = hypot(target.x, target.y) || 1;
      const side = target.x * target.vy - target.y * target.vx < 0 ? -1 : 1;
      const impulse = { x: -target.y * side * 72 / distance, y: target.x * side * 72 / distance };
      nudge(target, impulse, false);
      target.danger = classify(target, target.vx, target.vy);
      target.wasThreat = true;
      defense.fireAngle = Math.atan2(target.y - defense.y, target.x - defense.x);
      defense.flashUntil = game.t + 0.16;
      fx.push({ type: 'beam', x: CX + defense.x, y: CY + defense.y, tx: CX + target.x, ty: CY + target.y, t: 0, life: 0.16 });
      defense.cooldown = Math.max(1.2, 3.2 - defense.level * 0.45);
    } else {
      projectiles.push({ type: 'missile', x: defense.x, y: defense.y, target, speed: 310 + defense.level * 65, t: 0, life: 4 });
      defense.cooldown = Math.max(2.4, 5.4 - defense.level * 0.7);
      sfxWhoosh(0.7);
    }
  }
  for (const missile of projectiles) {
    missile.t += dt;
    const target = missile.target;
    if (!target.alive || target === locked || target.danger !== 'red' || missile.t > missile.life) {
      missile.dead = true;
      continue;
    }
    const dx = target.x - missile.x, dy = target.y - missile.y, distance = hypot(dx, dy) || 1;
    const travel = Math.min(distance, missile.speed * dt);
    missile.x += dx / distance * travel;
    missile.y += dy / distance * travel;
    if (distance - travel <= target.r * DEBRIS_VIS + 8) {
      destroyByMissile(target);
      missile.dead = true;
    }
  }
  projectiles = projectiles.filter(m => !m.dead);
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
