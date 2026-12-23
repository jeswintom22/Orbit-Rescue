'use strict';

const W = 1280, H = 720;                 // logical canvas size
const CX = W / 2, CY = H / 2;            // Earth center
const HALF_DIAG = Math.hypot(W, H) / 2;  // ~739
const DT = 1 / 120;                      // fixed physics step (s)
const PRED_DT = 1 / 60;                  // background classification step (s)
const PRED_TIME = 10;                    // prediction horizon (s)
const DRAG_PRED_TIME = 8;                // drawn drag preview horizon (s)
const G = 900000;                        // gravity constant (px^3/s^2)
const SOFT2 = 60 * 60;                   // gravity softening^2
const EARTH_R = 48;                      // Earth radius (world px)
const hitR = d => EARTH_R + d.r * 0.6;   // impact distance for a piece
const AMBER_K = 1.6;                     // near-miss threshold = hitR * AMBER_K
const DEBRIS_VIS = 1.5;                  // visual & rock-vs-rock radius = r * DEBRIS_VIS
const RESTITUTION = 0.85;                // rock-vs-rock bounciness
const MAX_DV = 110;                      // max delta-v per nudge (px/s)
const DRAG_K = 1.0;                      // px dragged -> dv factor
const MAX_COST = 25;                     // fuel cost of a full nudge
const FUEL_MAX = 100, HULL_MAX = 100;
const SLOWMO = 0.15;                     // timeScale while dragging
const TRAIL_LEN = 70;
const ESCAPE_D = HALF_DIAG * 1.5;        // "left the world" distance
const SPAWN_R0 = 300, SPAWN_R1 = 400;    // on-screen spawn ring
const SPAWN_MARGIN = 80;                 // keep spawns inside canvas, clear of HUD panels
const CLASSIFY_PERIOD = 0.25;            // staggered re-eval interval
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hypot = Math.hypot;
// Semi-implicit Euler with softened inverse-square gravity. state = {x,y,vx,vy}, center-relative.
function step(s, dt) {
  const r2 = Math.max(s.x * s.x + s.y * s.y, SOFT2);
  const k = -G / (r2 * Math.sqrt(r2));
  s.vx += k * s.x * dt; s.vy += k * s.y * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
}
// Rock-vs-rock contact (circles of radius r * DEBRIS_VIS, mass ~ r^2)
function overlapping(a, b) {
  const s = (a.r + b.r) * DEBRIS_VIS, dx = b.x - a.x, dy = b.y - a.y;
  return dx * dx + dy * dy < s * s;
}
// Separates the pair and applies an elastic-ish impulse. Returns impact speed (0 if separating).
function resolvePair(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dist = hypot(dx, dy) || 0.001;
  const nx = dx / dist, ny = dy / dist, ma = a.r * a.r, mb = b.r * b.r;
  const overlap = (a.r + b.r) * DEBRIS_VIS - dist;
  if (overlap > 0) {
    const ta = overlap * mb / (ma + mb), tb = overlap * ma / (ma + mb);
    a.x -= nx * ta; a.y -= ny * ta; b.x += nx * tb; b.y += ny * tb;
  }
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return 0;
  const j = -(1 + RESTITUTION) * vn / (1 / ma + 1 / mb);
  a.vx -= j * nx / ma; a.vy -= j * ny / ma;
  b.vx += j * nx / mb; b.vy += j * ny / mb;
  return -vn;
}

function makeDebris(idx, tangFrac, radFrac, radius) {
  // spawn on-screen: random point on ring, resampled until inside canvas
  let x, y, tries = 0;
  do {
    const a = rand(0, TAU), r = rand(SPAWN_R0, SPAWN_R1);
    x = CX + Math.cos(a) * r; y = CY + Math.sin(a) * r; tries++;
  } while ((Math.abs(x - CX) > W / 2 - SPAWN_MARGIN ||
            Math.abs(y - CY) > H / 2 - SPAWN_MARGIN) && tries < 50);
  // mostly-tangential velocity with an inward radial component
  const rx = x - CX, ry = y - CY;
  const rr = hypot(rx, ry), cs = Math.sqrt(G / rr); // circular orbit speed
  const ux = rx / rr, uy = ry / rr;
  const sgn = Math.random() < 0.5 ? 1 : -1;
  const vx = -uy * sgn * cs * tangFrac - ux * cs * radFrac;
  const vy =  ux * sgn * cs * tangFrac - uy * cs * radFrac;
  const r = radius ?? rand(5, 14);
  // irregular outline: per-vertex radius multipliers, evenly spaced in angle
  const ks = [];
  for (let i = 0, nv = 7 + Math.floor(rand(0, 4)); i < nv; i++) ks.push(rand(0.7, 1.2));
  // craters in the rock's own frame (world units)
  const craters = [];
  for (let i = 0, n = 2 + Math.floor(rand(0, 2)); i < n; i++) {
    const a = rand(0, TAU), dd = rand(0.1, 0.55) * r * DEBRIS_VIS;
    craters.push({ x: Math.cos(a) * dd, y: Math.sin(a) * dd, r: rand(0.18, 0.32) * r * DEBRIS_VIS });
  }
  return {
    idx, x: rx, y: ry, vx, vy, r, ks, craters, rot: rand(0, TAU), rotV: rand(-1.5, 1.5),
    trail: [], danger: 'amber', dangerChecked: false, classifyAt: idx * CLASSIFY_PERIOD / 14,
    alive: true, wasGreen: false, closest: Infinity, nudged: false, strikePending: false,
  };
}

// Single-body lookahead: returns {hit, escaped, closest}
function predict(d, vx, vy, horizon, dt) {
  const s = { x: d.x, y: d.y, vx, vy };
  let closest = Infinity, hit = false, escaped = false;
  const steps = Math.round(horizon / dt), hr = hitR(d);
  for (let i = 0; i < steps; i++) {
    step(s, dt);
    const r = hypot(s.x, s.y);
    if (r < closest) closest = r;
    if (r < hr) { hit = true; closest = r; break; }
    if (r > ESCAPE_D && (s.x * s.vx + s.y * s.vy) > 0) { escaped = true; break; }
  }
  return { hit, escaped, closest };
}

function classify(d, vx, vy) {
  const p = predict(d, vx, vy, PRED_TIME, PRED_DT);
  d.closest = p.closest;
  if (p.hit) return 'red';
  if (p.escaped || isGone(d)) return 'green';            // exits the world within horizon
  if (p.closest >= hitR(d) * AMBER_K) return 'green';    // clears Earth
  return 'amber';                                         // near miss
}
// Removed-piece check: far outside world & receding -> "saved"
function isGone(d) {
  return hypot(d.x, d.y) > ESCAPE_D && (d.x * d.vx + d.y * d.vy) > 0;
}

// Keep pair ordering, separation and impulse identical for the forecast and live game.
function resolveCollisions(bodies, onHit) {
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (!b.alive || !overlapping(a, b)) continue;
      const speed = resolvePair(a, b);
      if (speed > 0) onHit(a, b, speed);
    }
  }
}

function thrust(dx, dy, fuel) {
  const length = hypot(dx, dy);
  const magnitude = Math.min(length * DRAG_K, MAX_DV, fuel / MAX_COST * MAX_DV);
  if (magnitude <= 1) return { x: 0, y: 0, cost: 0 };
  return { x: dx * magnitude / length, y: dy * magnitude / length, cost: magnitude / MAX_DV * MAX_COST };
}

// Trace both outgoing paths from the first hit. Later impacts can bend either path.
function simulateDrag(debris, locked, dv) {
  const bodies = [];
  let me = null;
  for (const d of debris) {
    if (!d.alive) continue;
    const b = { x: d.x, y: d.y, vx: d.vx, vy: d.vy, r: d.r, src: d, alive: true, hit: null, escaped: false, closest: Infinity };
    if (d === locked) { b.vx += dv.x; b.vy += dv.y; me = b; }
    bodies.push(b);
  }
  const res = { path: [], after: [], struckPath: [], contact: null, struck: null, closestPt: null,
                meDanger: 'amber', meHit: null, struckDanger: null, struckHit: null, struckWasRed: false };
  if (!me) return res;
  function recordContact(a, b) {
    if (res.contact || (a !== me && b !== me)) return;
    const other = a === me ? b : a;
    res.contact = { x: (me.x * other.r + other.x * me.r) / (me.r + other.r),
                    y: (me.y * other.r + other.y * me.r) / (me.r + other.r) };
    res.struck = other;
    other.closest = Infinity;
  }
  const steps = Math.round(PRED_TIME / DT), drawSteps = Math.round(DRAG_PRED_TIME / DT);
  for (let i = 0; i < steps; i++) {
    const meWasDone = !me.alive, stWasDone = res.struck ? !res.struck.alive : true;
    for (const b of bodies) if (b.alive) step(b, DT);
    resolveCollisions(bodies, recordContact);
    for (const b of bodies) {
      if (!b.alive) continue;
      const r = hypot(b.x, b.y);
      if (r < b.closest) { b.closest = r; if (b === me) res.closestPt = { x: b.x, y: b.y }; }
      if (r < hitR(b)) { b.alive = false; b.hit = { x: b.x, y: b.y }; }
      else if (r > ESCAPE_D && b.x * b.vx + b.y * b.vy > 0) { b.alive = false; b.escaped = true; }
    }
    if (i < drawSteps) {
      if (!meWasDone) (res.contact ? res.after : res.path).push({ x: me.x, y: me.y });
      if (res.struck && !stWasDone) res.struckPath.push({ x: res.struck.x, y: res.struck.y });
    }
    if (!me.alive && (!res.struck || !res.struck.alive)) break;
  }
  const dangerOf = b => b.hit ? 'red' : (b.escaped || b.closest >= hitR(b) * AMBER_K) ? 'green' : 'amber';
  res.meDanger = dangerOf(me); res.meHit = me.hit;
  if (res.struck) {
    res.struckDanger = dangerOf(res.struck); res.struckHit = res.struck.hit;
    res.struckWasRed = res.struck.src.danger === 'red';
  }
  return res;
}

const WAVES = [
  { n: 3, tf: 0.40, rf: 0.05 },  // wave 1: slow grazing arcs, one-medium-nudge fixable
  { n: 3, tf: 0.20, rf: 0.35 },
  { n: 4, tf: 0.20, rf: 0.40 },
  { n: 4, tf: 0.15, rf: 0.50 },
];


function practicePair() {
  const first = Object.assign(makeDebris(0, 0, 0), { x: 290, y: -125, vx: 0, vy: 0, r: 13 });
  const second = Object.assign(makeDebris(1, 0, 0), { x: 300, y: 0, vx: -16, vy: 0, r: 8 });
  for (const d of [first, second]) d.danger = classify(d, d.vx, d.vy);
  return [first, second];
}

if (typeof module !== 'undefined') {
  module.exports = { DT, step, resolvePair, resolveCollisions, thrust, classify, simulateDrag, hitR, isGone, practicePair };
}
