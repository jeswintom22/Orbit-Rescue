'use strict';

let debris = [], particles = [], stars = [], satellite = null, fx = [];

function makeSatellite() {
  return { x: CX + 160, y: CY - 120, tx: CX + 160, ty: CY - 120, flame: 0, flameAng: 0 };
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
// fx overlays: expanding rings, shockwaves (pixel layer) and floating text (HUD layer)
function fxRing(x, y, r0, r1, col, life) { fx.push({ type: 'ring', x, y, r0, r1, col, t: 0, life }); }
function fxText(x, y, str, col) { fx.push({ type: 'text', x, y, str, col, t: 0, life: 1.0 }); }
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

function nudge(d, impulse) {
  d.vx += impulse.x;
  d.vy += impulse.y;
  d.nudged = true;
  d.dangerChecked = false;
  const exhaust = Math.atan2(-impulse.y, -impulse.x);
  coneBurst(CX + d.x, CY + d.y, exhaust, 0.5, 12, C.cyan, 160, 0.45);
}

function fireWeapon(id) {
  if (game.state !== 'play' || game.practice || locked || !game.ammo[id]) return;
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
  if (a.nudged || b.nudged) {
    for (const d of [a, b]) if (d.danger === 'red') d.strikePending = true;
    a.nudged = b.nudged = true;
    fxText(x, y - 14, 'SMASH!', css(C.yellow));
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
      fxText(clamp(CX + d.x, 60, W - 60), clamp(CY + d.y, 110, H - 100), '+1 SAVED', css(C.cyan));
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
        d.credited = true;
      }
      if (d.strikePending) {
        d.strikePending = false;
        if (d.danger !== 'red') {
          if (!d.bonusPaid) {
            d.bonusPaid = true;
            game.strikes++;
          }
          fxText(CX + d.x, CY + d.y - d.r * DEBRIS_VIS - 24, 'DEFLECT!', css(C.yellow));
          sfxDeflect();
        }
      }
      if (d.danger === 'green' && !d.wasGreen) {
        sfxChime();
        fxRing(CX + d.x, CY + d.y, d.r * DEBRIS_VIS + 4, d.r * DEBRIS_VIS + 40, C.green, 0.5);
        fxText(CX + d.x, CY + d.y - d.r * DEBRIS_VIS - 8, 'SAFE', css(C.green));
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
    sat.tx = CX + 148 * Math.cos(clock * 0.48);
    sat.ty = CY + 148 * Math.sin(clock * 0.48);
  }
  sat.x += (sat.tx - sat.x) * Math.min(1, 4 * dt);
  sat.y += (sat.ty - sat.y) * Math.min(1, 4 * dt);
  if (sat.flame > 0) sat.flame -= dt;
  if (game.practice) {
    if (game.hull < HULL_MAX || game.t >= PRED_TIME) finishPractice();
  } else if (game.hull <= 0) endGame();
  else advanceWaves(dt);
}
