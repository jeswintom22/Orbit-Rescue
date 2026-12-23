'use strict';

const PX = 2;                            // pixel-art scale (world px per art pixel)
const BW = Math.ceil(W / PX), BH = Math.ceil(H / PX); // low-res framebuffer
const EARTH_SPIN = 0.15, EARTH_TILT = 0.41;

// Palette
const C = {
  white: [255, 255, 255], red: [255, 64, 72], redD: [120, 20, 36],
  amber: [255, 176, 59], amberD: [130, 74, 18], green: [70, 255, 140], greenD: [18, 110, 62],
  cyan: [127, 231, 255], cyanD: [46, 120, 170], yellow: [255, 226, 122],
  orange: [255, 122, 50], smoke: [96, 96, 110],
};
const DANGER = { red: { c: C.red, d: C.redD }, amber: { c: C.amber, d: C.amberD }, green: { c: C.green, d: C.greenD } };
const css = c => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash3(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 144665)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const h = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
           l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
function fbm3(x, y, z, s, oct) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise3(x * f, y * f, z * f, s + o * 17);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const bay = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const buf = document.createElement('canvas');
buf.width = BW; buf.height = BH;
const bctx = buf.getContext('2d');
const fb = bctx.createImageData(BW, BH), P = fb.data;
let bg = null;       // pre-rendered dithered nebula
let clock = 0;       // visual clock, slowed during aim

function pset(x, y, c, a) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= BW || y >= BH) return;
  const i = (y * BW + x) << 2;
  if (a === undefined || a >= 1) { P[i] = c[0]; P[i + 1] = c[1]; P[i + 2] = c[2]; }
  else if (a > 0) {
    P[i] += (c[0] - P[i]) * a; P[i + 1] += (c[1] - P[i + 1]) * a; P[i + 2] += (c[2] - P[i + 2]) * a;
  }
}
function pline(x0, y0, x1, y1, c, a) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let n = 0; n < 2000; n++) {
    pset(x0, y0, c, a);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function pring(cx, cy, r, c, a, dash) {
  const n = Math.max(8, Math.ceil(r * TAU));
  let lx = null, ly = null;
  for (let k = 0; k < n; k++) {
    if (dash && (k % (dash * 2)) >= dash) continue;
    const x = Math.floor(cx + Math.cos(k / n * TAU) * r), y = Math.floor(cy + Math.sin(k / n * TAU) * r);
    if (x === lx && y === ly) continue;
    lx = x; ly = y;
    pset(x, y, c, a);
  }
}
function xMark(p, c) { // 5x5 pixel "X" at a center-relative world point
  const x = Math.floor((CX + p.x) / PX), y = Math.floor((CY + p.y) / PX);
  for (let k = -2; k <= 2; k++) { pset(x + k, y + k, c); pset(x + k, y - k, c); }
}
function sqMark(p, c) { // hollow 5x5 square
  const x = Math.floor((CX + p.x) / PX), y = Math.floor((CY + p.y) / PX);
  for (let k = -2; k <= 2; k++) { pset(x + k, y - 2, c); pset(x + k, y + 2, c); pset(x - 2, y + k, c); pset(x + 2, y + k, c); }
}

// ---------- background ----------
function makeStars() {
  stars = [];
  const layers = [
    { n: 80, sp: 0.6, c: [90, 100, 140] },
    { n: 50, sp: 1.4, c: [160, 172, 215] },
    { n: 16, sp: 3.0, c: [235, 242, 255], big: true },
  ];
  for (const L of layers)
    for (let i = 0; i < L.n; i++)
      stars.push({ x: rand(0, BW), y: rand(0, BH), sp: L.sp, c: L.c, big: !!L.big, tw: rand(0, TAU) });
}
function tickStars(dt) {
  for (const s of stars) { s.x -= s.sp * dt; if (s.x < -3) { s.x = BW + 3; s.y = rand(0, BH); } }
}
function drawStars() {
  const ox = (mouse.x - CX) / PX * 0.012, oy = (mouse.y - CY) / PX * 0.012;
  for (const s of stars) {
    const x = s.x + ox * s.sp, y = s.y + oy * s.sp, tw = Math.sin(clock * (1 + s.sp) + s.tw);
    if (!s.big) { pset(x, y, s.c, tw > -0.4 ? 1 : 0.4); continue; }
    pset(x, y, s.c);
    if (tw > 0.2) { // twinkling cross glint
      const a = tw > 0.7 ? 0.8 : 0.45;
      pset(x - 1, y, s.c, a); pset(x + 1, y, s.c, a); pset(x, y - 1, s.c, a); pset(x, y + 1, s.c, a);
      if (tw > 0.85) { pset(x - 2, y, s.c, 0.3); pset(x + 2, y, s.c, 0.3); pset(x, y - 2, s.c, 0.3); pset(x, y + 2, s.c, 0.3); }
    }
  }
}
function makeNebula() {
  const blobs = [
    { x: 260, y: 180, r: 560, c: [80, 30, 150], k: 0.30 },   // deep purple
    { x: 980, y: 540, r: 560, c: [16, 120, 140], k: 0.26 },  // teal
    { x: 720, y: 120, r: 430, c: [50, 60, 170], k: 0.22 },   // indigo
    { x: 180, y: 560, r: 380, c: [140, 40, 110], k: 0.18 },  // magenta accent
    { x: 1100, y: 200, r: 340, c: [40, 90, 190], k: 0.18 },
    { x: 560, y: 640, r: 300, c: [60, 30, 140], k: 0.18 },
  ];
  const STEP = 8, q = (v, b) => clamp(Math.floor((v + (b - 0.5) * STEP) / STEP) * STEP, 0, 255);
  bg = new Uint8ClampedArray(BW * BH * 4);
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    const wx = (x + 0.5) * PX, wy = (y + 0.5) * PX;
    const n = fbm3(x * 0.03, y * 0.03, 0.5, 7, 4);
    const distance = hypot(wx - CX, wy - CY);
    const band = Math.abs(wy + wx * 0.52 - 680 + (n - 0.5) * 310);
    const dust = Math.max(0, n - 0.28) * Math.exp(-band / 110) * clamp((distance - 280) / 220, 0, 1);
    const glow = Math.exp(-Math.abs(distance - EARTH_R) / 24);
    let r = 3 + 240 * dust, g = 3 + 62 * dust + 84 * glow, b = 25 + 490 * dust + 160 * glow;
    for (const o of blobs) {
      const dd = hypot(wx - o.x, wy - o.y) / o.r;
      if (dd >= 1) continue;
      const f = (1 - dd) * (1 - dd) * o.k * (0.2 + 1.6 * n);
      r += o.c[0] * f; g += o.c[1] * f; b += o.c[2] * f;
    }
    const v = distance / HALF_DIAG, m = 1 - 0.35 * v * v;
    const bb = bay(x, y), i = (y * BW + x) << 2;
    bg[i] = q(r * m, bb); bg[i + 1] = q(g * m, bb); bg[i + 2] = q(b * m, bb); bg[i + 3] = 255;
  }
  for (let k = 0; k < 500; k++) { // faint dust specks
    const i = ((Math.floor(rand(0, BH)) * BW + Math.floor(rand(0, BW))) << 2), c = pick([[40, 48, 80], [52, 40, 84], [30, 64, 70]]);
    bg[i] += c[0]; bg[i + 1] += c[1]; bg[i + 2] += c[2];
  }
}

// ---------- Earth ----------
const MAP_W = 128, MAP_H = 64;
const T_DEEP = 0, T_SHALLOW = 1, T_GRASS = 2, T_FOREST = 3, T_DESERT = 4, T_MOUNT = 5, T_ICE = 6, T_SCORCH = 7;
const TPAL = [ // [lit, mid, dark] per terrain
  [[14, 109, 247], [35, 55, 180], [18, 25, 100]],       // deep ocean
  [[21, 195, 255], [42, 100, 172], [24, 56, 108]],    // shallow ocean
  [[144, 217, 74], [62, 128, 60], [32, 74, 42]],       // grassland
  [[20, 178, 97], [34, 94, 48], [18, 54, 32]],        // forest
  [[222, 192, 122], [172, 142, 88], [102, 82, 52]],   // desert
  [[150, 132, 112], [108, 94, 82], [62, 54, 50]],     // mountains
  [[240, 248, 255], [192, 206, 226], [112, 126, 152]],// ice
  [[255, 140, 50], [200, 64, 30], [110, 24, 20]],     // scorched impact
];
const CLOUD = [[250, 252, 255], [204, 212, 228], [120, 130, 160]];
let earthBase = null, earthMap = null, earthCity = null, earthCityLive = null, cloudMap = null;

function makeEarthMap() {
  const N = MAP_W * MAP_H, h = new Float32Array(N), dry = new Float32Array(N), cl = new Float32Array(N);
  for (let v = 0; v < MAP_H; v++) for (let u = 0; u < MAP_W; u++) {
    const lat = (v + 0.5) / MAP_H * Math.PI - Math.PI / 2, lon = (u + 0.5) / MAP_W * TAU;
    const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon), i = v * MAP_W + u;
    h[i] = fbm3(px * 1.8 + 5, py * 1.8 + 5, pz * 1.8 + 5, 11, 5);
    dry[i] = fbm3(px * 2.5 + 9, py * 2.5 + 9, pz * 2.5 + 9, 23, 3);
    cl[i] = fbm3(px * 2.2 + 3, py * 5 + 3, pz * 2.2 + 3, 37, 5);
  }
  const pct = (arr, p) => { const s = Float32Array.from(arr).sort(); return s[Math.floor(p * (s.length - 1))]; };
  const tShallow = pct(h, 0.62), tLand = pct(h, 0.70), tMount = pct(h, 0.95);
  const tDry = pct(dry, 0.62), tWet = pct(dry, 0.35), tCloud = pct(cl, 0.70);
  const rng = mulberry32(99);
  earthBase = new Uint8Array(N); earthCity = new Uint8Array(N); cloudMap = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const alat = Math.abs((Math.floor(i / MAP_W) + 0.5) / MAP_H * Math.PI - Math.PI / 2), land = h[i] >= tLand;
    let t = h[i] < tShallow ? T_DEEP : !land ? T_SHALLOW : h[i] > tMount ? T_MOUNT
          : (dry[i] > tDry && alat < 0.6) ? T_DESERT : dry[i] < tWet ? T_FOREST : T_GRASS;
    if (alat > 1.28 || (alat > 1.05 && land)) t = T_ICE;
    earthBase[i] = t;
    earthCity[i] = land && t !== T_ICE && rng() < 0.09 ? 1 : 0;
    cloudMap[i] = cl[i] - tCloud;
  }
  resetEarth();
}
const lonIdx = lon => ((Math.floor(lon / TAU * MAP_W) % MAP_W) + MAP_W) % MAP_W;
const L_ = (() => { const l = hypot(-0.55, -0.42, 0.72); return [-0.55 / l, -0.42 / l, 0.72 / l]; })();

// Terrain and cloud belts are sampled in longitude/latitude, so the same
// rotating surface works in the game and in the planet selector.
const planetColors = {
  Earth:   { rim: [110,180,255] },
  Mars:    { rim: [255,148,90], colors: ['813536','ad412a','db5630','f87b39','ffa75d','ffd18b','ffe7cb'] },
  Venus:   { rim: [255,217,103], colors: ['a24614','cd6719','ed9328','ffb43e','ffd679','ffebac','fff8d4'] },
  Jupiter: { rim: [255,202,160], colors: ['a35034','dc885c','f6b780','ffdfb2','fff0dc','df572b','ff9864'] },
  Saturn:  { rim: [255,227,168], colors: ['b78962','dcab73','f5cf8c','ffe3ab','fff1ce','fff9e5'] },
  Neptune: { rim: [89,209,255], colors: ['1e2887','2c44c6','2364ec','2594ff','71d2ff','e0f7ff'] },
};

function surfaceColor(name, lon, lat, noise, detail) {
  const belt = lat + 0.04 * noise;
  switch (name) {
    case 'Mars':
      if (Math.abs(lat) > 1.21 + noise * 0.25) return 6;
      if (Math.abs(lat - 0.14 - Math.sin(lon * 3) * 0.06) < 0.05 && Math.cos(lon) > 0.6) return 0;
      return clamp(Math.floor(3 + 8 * noise + 3 * detail), 0, 5);
    case 'Venus':
      return clamp(Math.floor(3.3 + 6 * noise + 1.4 * Math.sin(lat * 16 + 4 * Math.cos(lon) + noise * 7)), 0, 6);
    case 'Jupiter': {
      const storm = hypot(Math.sin((lon - 0.4) / 2) * 5, (belt - 0.33) * 6);
      if (storm < 1) return storm < 0.72 ? 5 : 6;
      return clamp(Math.floor(2.7 + 1.5 * Math.cos(belt * 12) + Math.sin(belt * 33) + detail * 3), 0, 4);
    }
    case 'Saturn':
      return clamp(Math.floor(3.3 + Math.cos(belt * 10) + 0.65 * Math.sin(belt * 42) - Math.abs(lat) * 1.5 + detail), 0, 5);
    case 'Neptune':
      if (hypot(Math.sin((lon + 0.23) / 2) * 6, (belt - 0.1) * 8) < 1) return 0;
      return clamp(Math.floor(2.5 + Math.sin(belt * 13) + noise * 4 + detail * 2), 1, 5);
  }
}

function planetTexture(name) {
  const world = planetColors[name];
  if (!world.colors || world.map) return world;
  world.map = new Uint8Array(MAP_W * MAP_H);
  world.shades = world.colors.map(hex => {
    const base = hex.match(/../g).map(n => parseInt(n, 16));
    return [1, 0.83, 0.57, 0.28].map(k =>
      base.map((v, i) => Math.round(k * v + (i === 2 ? 32 : 0) * (1 - k))));
  });
  for (let v = 0; v < MAP_H; v++) for (let u = 0; u < MAP_W; u++) {
    const lat = (v / MAP_H - 0.5) * Math.PI, lon = u / MAP_W * TAU;
    const x = Math.cos(lon) * Math.cos(lat), z = Math.sin(lon) * Math.cos(lat);
    const n = fbm3(x * 3, lat * 4, z * 3, 62, 4) - 0.5;
    const detail = fbm3(x * 8, lat * 18, z * 8, 31, 3) - 0.5;
    world.map[v * MAP_W + u] = surfaceColor(name, lon, lat, n, detail);
  }
  return world;
}

function drawRings(put, cx, cy, radius, front) {
  const colors = [[255,232,181], [214,165,112], [145,105,105]];
  for (let y = -radius; y <= radius; y++) for (let x = -2 * radius; x <= 2 * radius; x++) {
    const depth = 0.4 * x + 0.9165 * y;
    if ((depth > 0) !== front) continue;
    const r = hypot(0.9165 * x - 0.4 * y, depth * 3.7) / radius;
    if (r < 1.23 || r > 1.92 || (r > 1.61 && r < 1.71)) continue;
    put(cx + x, cy + y, colors[r < 1.34 || r > 1.84 ? 2 : r < 1.53 ? 0 : 1], front ? 1 : 0.72);
  }
}

function planetPreview(canvas, name) {
  const context = canvas.getContext('2d');
  const frame = context.createImageData(canvas.width, canvas.height);
  function pixel(x, y, color, alpha = 1) {
    const offset = (x + y * frame.width) * 4;
    frame.data.set(color, offset);
    frame.data[offset + 3] = Math.round(255 * alpha);
  }
  drawPlanet(name, pixel, canvas.width / 2, canvas.height / 2, 21, true);
  context.putImageData(frame, 0, 0);
}

function drawPlanet(name, put = pset, ecx = CX / PX, ecy = CY / PX, R = EARTH_R / PX, preview = false) {
  const world = planetTexture(name);
  if (name === 'Saturn') drawRings(put, ecx, ecy, R, false);
  const rot = preview ? 0 : clock * EARTH_SPIN, crot = rot * 1.35;
  const ct = Math.cos(EARTH_TILT), st = Math.sin(EARTH_TILT);
  const dmg = preview ? 0 : 1 - clamp(game.hull, 0, HULL_MAX) / HULL_MAX;
  const atm = world.rim.map((v, i) => v + ([255,70,60][i] - v) * dmg);
  const atm2 = atm.map(v => v * 0.55);
  const scorchBlink = Math.floor(clock * 4) & 1;
  for (let py = Math.floor(ecy - R - 4); py <= Math.ceil(ecy + R + 4); py++)
    for (let px = Math.floor(ecx - R - 4); px <= Math.ceil(ecx + R + 4); px++) {
      const x = (px + 0.5 - ecx) / R, y = (py + 0.5 - ecy) / R, d2 = x * x + y * y, bb = bay(px, py);
      if (d2 <= 1) {
        const z = Math.sqrt(1 - d2);
        let lv = x * L_[0] + y * L_[1] + z * L_[2] + (bb - 0.5) * 0.3;
        if (z < 0.3) lv -= 0.12; // limb darkening
        const xt = x * ct - y * st, yt = x * st + y * ct;
        const lonA = Math.atan2(xt, z), v = clamp(Math.floor((Math.asin(clamp(yt, -1, 1)) / Math.PI + 0.5) * MAP_H), 0, MAP_H - 1);
        const i = v * MAP_W + lonIdx(lonA + rot), t = preview ? earthBase[i] : earthMap[i];
        const cv = cloudMap[v * MAP_W + lonIdx(lonA + crot)] + (bb - 0.5) * 0.05;
        let col;
        if (world.map && t !== T_SCORCH) {
          const shade = lv > 0.58 ? 0 : lv > 0.28 ? 1 : lv > 0 ? 2 : 3;
          col = world.shades[world.map[i]][shade];
        } else if (lv > -0.02) { // day side
          const s = lv > 0.5 ? 0 : lv > 0.18 ? 1 : 2;
          if (t === T_SCORCH) col = TPAL[T_SCORCH][scorchBlink && bb < 0.5 ? 0 : s];
          else col = cv > 0 ? CLOUD[cv > 0.05 ? s : Math.min(2, s + 1)] : TPAL[t][s];
        } else if (t === T_SCORCH) col = (bb < 0.5) !== !!scorchBlink ? [230, 90, 30] : [140, 30, 20];
        else if ((preview ? earthCity[i] : earthCityLive[i]) && cv <= 0) col = bb < 0.6 ? [255, 214, 120] : [120, 90, 50]; // city lights
        else col = cv > 0.02 ? [34, 40, 70] : t <= T_SHALLOW ? [8, 14, 40] : [16, 22, 36];
        put(px, py, col);
      } else {
        const dist = Math.sqrt(d2) * R - R, lit = (x * L_[0] + y * L_[1]) / Math.sqrt(d2);
        if (dist < 1.2) put(px, py, atm, lit > -0.2 ? 0.9 : 0.45);
        else if (dist < 3.2 && bb < 0.45 * (3.2 - dist) / 2 * (lit > 0 ? 1.4 : 0.8)) put(px, py, atm2, 0.7);
      }
    }
  if (name === 'Saturn') drawRings(put, ecx, ecy, R, true);
}
// Burn a crater into the Earth texture where a rock hit (rotates with the planet)
function scarEarth(wx, wy, size) {
  const len = hypot(wx, wy) || 1, x = wx / len * 0.9, y = wy / len * 0.9, z = Math.sqrt(1 - 0.81);
  const ct = Math.cos(EARTH_TILT), st = Math.sin(EARTH_TILT);
  const xt = x * ct - y * st, yt = x * st + y * ct;
  const lat = Math.asin(clamp(yt, -1, 1)), u0 = lonIdx(Math.atan2(xt, z) + clock * EARTH_SPIN);
  const v0 = clamp(Math.floor((lat / Math.PI + 0.5) * MAP_H), 0, MAP_H - 1);
  const rr = 2 + Math.round(size / 5), ru = Math.min(MAP_W / 4, Math.ceil(rr / Math.max(0.3, Math.cos(lat))));
  for (let dv = -rr; dv <= rr; dv++) for (let du = -ru; du <= ru; du++) {
    const v = v0 + dv;
    if (v < 0 || v >= MAP_H || (du / ru) ** 2 + (dv / rr) ** 2 > rand(0.6, 1)) continue;
    const i = v * MAP_W + ((u0 + du + MAP_W) % MAP_W);
    earthMap[i] = T_SCORCH; earthCityLive[i] = 0;
  }
}

// ---------- rocks ----------
const ROCK = [[255, 202, 157], [167, 116, 128], [75, 58, 105]];
const TITAN_ROCK = [[172, 92, 97], [86, 47, 79], [37, 22, 54]];
// Fracture lines follow the edges between plates in the rotating rock frame.
const PLATES = [[0, 0], [-0.38, -0.41], [0.16, -0.54], [0.6, -0.24], [0.46, 0.29],
  [-0.08, 0.51], [-0.51, 0.29], [-0.9, -0.13], [-0.48, -0.98], [0.66, -0.94],
  [1.12, 0.22], [0.56, 0.96], [-0.74, 0.9]];
function titanPixel(x, y, shade, heat) {
  let first = Infinity, second = Infinity;
  for (const plate of PLATES) {
    const distance = (x - plate[0]) ** 2 + (y - plate[1]) ** 2;
    if (distance < first) { second = first; first = distance; }
    else if (distance < second) second = distance;
  }
  const seam = second - first;
  if (seam < 0.024 * heat) return C.yellow;
  if (seam < 0.057 * heat) return C.orange;
  if (seam < 0.105 * heat) return C.redD;
  return TITAN_ROCK[shade];
}
function drawTrail(d) {
  const col = DANGER[d.danger].c, n = d.trail.length;
  if (d.danger === 'red' && d !== locked) {
    // Plot the inbound arc in the absence of another impact.
    const body = { x: d.x, y: d.y, vx: d.vx, vy: d.vy };
    let prev = d;
    for (let i = 0; i < PRED_TIME / PRED_DT; i++) {
      step(body, PRED_DT);
      if (hypot(body.x, body.y) < hitR(d)) break;
      if (hypot(body.x - prev.x, body.y - prev.y) < 10) continue;
      pset((CX + body.x) / PX, (CY + body.y) / PX, col, locked ? 0.25 : 0.64);
      prev = { x: body.x, y: body.y };
    }
    const speed = hypot(d.vx, d.vy) || 1;
    const ux = d.vx / speed, uy = d.vy / speed;
    const radius = d.r * DEBRIS_VIS / PX;
    for (let i = 0; i < radius * 3; i++) {
      const width = (radius - i / 3) * (0.9 + 0.15 * Math.sin(i + clock * 26));
      for (let j = -Math.floor(width); j <= width; j++) {
        const x = (CX + d.x) / PX - ux * i + uy * j;
        const y = (CY + d.y) / PX - uy * i - ux * j;
        const heat = 1 - (i * 0.28 + Math.abs(j) * 0.5) / radius;
        pset(x, y, heat > 0.55 ? C.yellow : heat > 0.37 ? C.orange : C.red, heat + 0.15);
      }
    }
  }
  let lx = -1, ly = -1;
  for (let i = 0; i < n; i++) {
    const p = d.trail[i], x = Math.floor((CX + p.x) / PX), y = Math.floor((CY + p.y) / PX);
    if (x === lx && y === ly) continue;
    lx = x; ly = y;
    const k = (i + 1) / n;
    if (k < 0.25 && ((x + y) & 1)) continue; // dithered tail
    pset(x, y, col, k > 0.75 ? 0.85 : k > 0.5 ? 0.55 : k > 0.25 ? 0.32 : 0.18);
  }
}
function drawDebris(d) {
  const cx = (CX + d.x) / PX, cy = (CY + d.y) / PX, R = d.r * DEBRIS_VIS / PX, cs = DEBRIS_VIS / PX;
  const dc = DANGER[d === locked && dragPreview ? dragPreview.meDanger : d.danger], rimCol = dc.c;
  const n = d.ks.length, box = Math.ceil(R * 1.3) + 3, bx0 = Math.floor(cx), by0 = Math.floor(cy);
  const cr = Math.cos(d.rot), sr = Math.sin(d.rot);
  const titan = d === game.titan;
  const heat = titan && !reducedEffects.matches ? 1 + 0.2 * Math.sin(clock * 5) : 1;
  for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
    const X = bx0 + i, Y = by0 + j, dx = X + 0.5 - cx, dy = Y + 0.5 - cy, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > R * 1.25 + 2.5) continue;
    const th = ((Math.atan2(dy, dx) - d.rot) % TAU + TAU) % TAU, f = th / TAU * n, i0 = Math.floor(f) % n, fr = f - Math.floor(f);
    const lim = (d.ks[i0] * (1 - fr) + d.ks[(i0 + 1) % n] * fr) * R;
    if (dist <= lim) {
      if (dist > lim - 1) { pset(X, Y, rimCol); continue; }
      const lx = (dx * cr + dy * sr) / cs, ly = (-dx * sr + dy * cr) / cs; // rock-frame world units
      let tone = (-dx - dy) / (R * 1.2) + (bay(X, Y) - 0.5) * 0.6;
      tone = tone > 0.3 ? 0 : tone > -0.3 ? 1 : 2;
      for (const c of d.craters)
        if ((lx - c.x) ** 2 + (ly - c.y) ** 2 < c.r * c.r) { tone = Math.min(2, tone + 1); break; }
      pset(X, Y, titan ? titanPixel(lx / d.r, ly / d.r, tone, heat) : ROCK[tone]);
      if (d.hitFlash > 0) pset(X, Y, C.yellow, d.hitFlash * 7);
    } else if (dist <= lim + 2 && ((X + Y) & 1) === 0) pset(X, Y, dc.d, 0.75); // dithered glow
  }
  if (d.damage && d.danger === 'red' && d !== locked) {
    const remaining = 1 - d.damage / rockStrength(d);
    const half = titan ? 23 : 9;
    for (let i = -half; i <= half; i++) {
      const offset = Math.ceil(R * 1.25) + 4;
      const x = portrait ? bx0 - offset : bx0 + i;
      const y = portrait ? by0 - i : by0 - offset;
      pset(x, y, i + half < (2 * half + 1) * remaining ? C.amber : C.redD);
    }
  }
  const highlighted = game.practice ? readyToPractice() && d === debris[0] :
    hypot(CX + d.x - mouse.x, CY + d.y - mouse.y) < d.r * 1.8 + 14;
  if (d === locked || (!locked && highlighted)) {
    const q = Math.round(R * 1.25 + 4) + (Math.floor(clock * 4) & 1);
    for (const sx of [-1, 1]) for (const sy of [-1, 1])
      for (let k = 0; k < 3; k++) {
        pset(bx0 + sx * (q - k), by0 + sy * q, C.yellow);
        pset(bx0 + sx * q, by0 + sy * (q - k), C.yellow);
      }
  }
}

// ---------- aiming preview ----------
function drawPrediction(pv) {
  if (!pv || !locked) return;
  const dots = (arr, col) => {
    for (let i = 0, n = arr.length; i < n; i += 8) {
      const k = i / n;
      pset((CX + arr[i].x) / PX, (CY + arr[i].y) / PX, col, k < 0.33 ? 0.95 : k < 0.66 ? 0.6 : 0.35);
    }
  };
  dots(pv.path, C.cyan);
  dots(pv.after, DANGER[pv.meDanger].c);
  dots(pv.struckPath, C.amber);
  if (pv.contact) xMark(pv.contact, C.yellow);
  if (pv.meHit) xMark(pv.meHit, C.red);
  else if (pv.closestPt) sqMark(pv.closestPt, DANGER[pv.meDanger].c);
  if (pv.struckHit) xMark(pv.struckHit, C.red);
  // nudge arrow
  const x0 = (CX + locked.x) / PX, y0 = (CY + locked.y) / PX, ax = dragDV.x / DRAG_K / PX, ay = dragDV.y / DRAG_K / PX;
  if (hypot(ax, ay) > 1.5) {
    const tx = x0 + ax, ty = y0 + ay, ha = Math.atan2(ay, ax);
    pline(x0, y0, tx, ty, C.yellow);
    pline(tx, ty, tx - 4 * Math.cos(ha - 0.6), ty - 4 * Math.sin(ha - 0.6), C.yellow);
    pline(tx, ty, tx - 4 * Math.cos(ha + 0.6), ty - 4 * Math.sin(ha + 0.6), C.yellow);
  }
}

// The shop and the playfield share the same pixel art and palette.
const defenseArt = {
  turret: [
    '.....kkkkk.....',
    '....kwwwick....',
    '...kwiiibbdk...',
    '..kiibdddbbdk..',
    '.kkibkccckbdkk.',
    'kwwbkccwcckbiik',
    'kibdkcwwwckdbbk',
    'kcbddkccckddack',
    'kbbbdkkkkkdbbbk',
    '.kkbiiwwwiibkk.',
    '...kbbdddbbk...',
    '....kkccckk....',
    '......kkk......',
  ],
  missile: [
    '...k.......k...',
    '..kyk.....kyk..',
    '.kyoak...kyoak.',
    '.kooakk.kkooak.',
    '.kwwwikkkiwwwk.',
    '.kwibikdkibiwk.',
    '.kwibkwwwkbiwk.',
    'kkwibkiibkbiwkk',
    'koyyokdddkoyyok',
    'kooakkyyykkaook',
    'kakkdbbibbdkkak',
    '.kk.kdddddk.kk.',
    '.....kkkkk.....',
  ],
};
const hullColors = {
  k: [7, 13, 43], d: [48, 59, 103], b: [89, 118, 169], i: [162, 200, 234],
  w: C.white, c: [36, 219, 255], y: C.yellow, o: C.orange, a: [186, 58, 48],
};

function drawMount(type, put, angle, firing = false) {
  const rows = defenseArt[type];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const color = hullColors[rows[y][x]];
      if (color) put(x - 7, y - 6, color);
    }
  }
  if (type !== 'turret') return;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const length = firing ? 8 : 10;
  for (let i = 2; i <= length; i++) {
    for (let j = -2; j <= 2; j++) {
      const metal = j === -1 ? hullColors.i : j === 0 ? C.white : C.cyanD;
      const color = Math.abs(j) === 2 ? hullColors.k : i >= length - 1 ? C.cyan : metal;
      put(Math.round(i * dx - j * dy), Math.round(i * dy + j * dx), color);
    }
  }
  if (firing) {
    for (let i = -2; i <= 2; i++) {
      put(Math.round(dx * 10) + i, Math.round(dy * 10), C.white);
      put(Math.round(dx * 10), Math.round(dy * 10) + i, C.white);
    }
  }
}

function mountPreview(canvas, type) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawMount(type, (x, y, color) => {
    context.fillStyle = css(color);
    context.fillRect(x + 10, y + 10, 1, 1);
  }, -Math.PI / 4);
}

// Additive-looking pools of light on the low-resolution pixel grid.
function glow(x, y, radius, color, strength) {
  for (let j = -radius; j <= radius; j++) {
    for (let i = -radius; i <= radius; i++) {
      const light = 1 - (i * i + j * j) / (radius * radius);
      if (light > 0) pset(x + i, y + j, color, strength * light * light);
    }
  }
}

function drawDefenses() {
  for (const d of defenses) {
    if (game.placement?.unit === d) continue;
    const x = Math.round((CX + d.x) / PX), y = Math.round((CY + d.y) / PX);
    const firing = game.t < d.flashUntil;
    const orbit = Math.atan2(d.y, d.x);
    const radius = hypot(d.x, d.y) / PX;
    const light = d.type === 'turret' ? C.cyan : C.orange;
    for (let j = 8; j <= 24; j++) {
      const phase = orbit - j / radius;
      pset(CX / PX + radius * Math.cos(phase), CY / PX + radius * Math.sin(phase), light, (25 - j) / 23);
    }
    if (firing) glow(x + Math.cos(d.fireAngle) * 9, y + Math.sin(d.fireAngle) * 9, 12, light, 0.62);
    const target = d.type === 'turret' && !firing ? nearestThreat(d) : null;
    let angle = target ? Math.atan2(target.y - d.y, target.x - d.x) : Math.atan2(d.y, d.x);
    if (firing) angle = d.fireAngle;
    drawMount(d.type, (i, j, color) => {
      if (portrait) pset(x + j, y - i, color);
      else pset(x + i, y + j, color);
    }, angle + (portrait ? Math.PI / 2 : 0), firing);
  }
  for (const m of projectiles) {
    const x = (CX + m.x) / PX, y = (CY + m.y) / PX;
    const angle = m.angle;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    if (m.type === 'turret') {
      glow(x, y, 6, C.cyan, 0.5);
      pline(x - dx * 10, y - dy * 10, x, y, C.cyan, 0.85);
      pline(x - dx * 3, y - dy * 3, x, y, C.white);
      continue;
    }
    glow(x - 4 * dx, y - 4 * dy, 9, C.orange, 0.6);
    for (let i = -12; i <= 3; i++) {
      const color = i < -5 ? C.orange : i < -2 ? C.yellow : i < 2 ? C.white : C.red;
      pset(x + dx * i, y + dy * i, color, Math.min(1, (i + 13) / 9));
    }
    for (const side of [-1, 1]) {
      pset(x - 2 * dx + side * dy, y - 2 * dy - side * dx, C.orange);
    }
  }
}

// ---------- satellite, particles, fx ----------
const SAT_SPR = [
  '..........k..........',
  '........s.d.s........',
  '........dssdS........',
  '..........S..........',
  'sssssss.sssss.sssssss',
  'BbbBbbBoSsssSoBbbBbbB',
  'BbbBbbBoSbobSoBbbBbbB',
  'BBBBBBBoSsdsSoBBBBBBB',
  'BbbBbbB.SSSSS.BbbBbbB',
  'ddddddd.......ddddddd',
];
// Planet unlocks also unlock a matching satellite livery. The craft keeps the
// same silhouette and controls; only its palette changes between worlds.
const SAT_SKINS = {
  Earth:   { d: [170, 180, 200], b: [33, 53, 160], B: [92, 150, 245], o: C.amber, s: C.white, S: [120, 130, 160] },
  Mars:    { d: [215, 126, 91],  b: [119, 39, 44],  B: [239, 91, 55],  o: [255, 205, 105], s: [255, 242, 211], S: [145, 67, 63] },
  Venus:   { d: [203, 159, 77],  b: [113, 67, 25],  B: [241, 164, 51],  o: [255, 235, 130], s: [255, 252, 215], S: [157, 105, 46] },
  Jupiter: { d: [198, 143, 124], b: [74, 47, 113],  B: [159, 92, 172],  o: [255, 184, 90], s: [255, 236, 214], S: [130, 84, 133] },
  Saturn:  { d: [220, 198, 154], b: [70, 77, 133],  B: [150, 185, 222], o: [255, 215, 118], s: [255, 252, 227], S: [138, 151, 181] },
  Neptune: { d: [144, 194, 221], b: [26, 38, 126],  B: [50, 123, 221],  o: [255, 137, 110], s: [224, 250, 255], S: [83, 117, 183] },
};
// Each line describes the port wing through the center column. Mirror it
// to keep the silhouette crisp in the shop, on the title and during play.
const customCraft = {
  ember: {
    colors: { s: C.white, B: C.yellow, b: C.orange, d: [217, 55, 44], S: [114, 30, 67], o: C.cyan },
    rows: [
      '..........s',
      '.........sB',
      '..b......Bb',
      '..Bb....sbb',
      '..sbb...Bdo',
      '...Bbd.Bdoo',
      '...sbbdBdoS',
      '..Bbbbbsbbd',
      '.BbddSSdBBB',
      'bdSS...SdSd',
      'S.......k.k',
    ],
  },
  manta: {
    colors: { s: C.white, B: [83,255,204], b: [13,162,166], d: [37,83,148], S: [33,42,102], o: C.yellow },
    rows: [
      '..........k',
      '.........Bs',
      'B.......BsB',
      'BsB....sBBb',
      '.BBsBBsBbdo',
      '.bBBBBbbdoo',
      '..bdddbbddd',
      '..dSSSdbbbB',
      '.bS....SdBB',
      '.S......SdB',
      '..........b',
      '..........k',
    ],
  },
  orchid: {
    colors: { s: [255,241,255], B: [255,143,233], b: [215,75,196], d: [136,75,233], S: [76,39,148], o: C.yellow },
    rows: [
      '...ss.....k',
      '..sBBb....B',
      '.sBbbbd..bs',
      '..bbddd.Sbs',
      '...ddSSsBbo',
      '.....Sdsboo',
      '...BBbdsBbo',
      '..sBbbd.Sbs',
      '...bbdS..db',
      '...ddS....d',
      '....S.....k',
    ],
  },
  wasp: {
    colors: { s: C.white, B: [255,223,63], b: [249,146,26], d: [116,123,170], S: [51,46,85], o: [41,244,255] },
    rows: [
      '....s...k..',
      '...sB...d.s',
      '...Bb...sBB',
      '..sBB..sBbo',
      'sBBBBddBboo',
      'bbSSSdddSSS',
      'S.ssBddBBBB',
      '..BbS..dSSS',
      '..bS...dBBB',
      '..S.....SSS',
      '.........bo',
      '..........k',
    ],
  },
  aurora: {
    colors: { s: C.white, B: [155,240,255], b: [64,165,255], d: [107,81,252], S: [64,52,174], o: [255,125,222] },
    rows: [
      '.......B..k',
      '.....sB..Bs',
      '...sBb..Bsb',
      '..BBb..BsbS',
      '.sbb..dbSoB',
      'sBBBbbdSobs',
      '.bbd..dbSoB',
      '..ddS..BsbS',
      '...dbb..Bsb',
      '.....dB..Bs',
      '.......B..k',
    ],
  },
};

function paintSatellite(id, put, blink) {
  const craft = customCraft[id];
  const rows = craft ? craft.rows : SAT_SPR;
  const colors = craft ? craft.colors : SAT_SKINS[id];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      const color = ch === 'k' && blink ? colors.s : colors[ch];
      if (!color) continue;
      put(x, y, color);
      if (craft && x < 10) put(20 - x, y, color);
    }
  }
}

function skinPreview(canvas, id, blink = true) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  paintSatellite(id, (x, y, color) => {
    context.fillStyle = css(color);
    context.fillRect(x + 2, y + 2, 1, 1);
  }, blink);
}

function drawSatellite() {
  const s = satellite;
  if (!s) return;
  const cx = Math.round(s.x / PX), cy = Math.round(s.y / PX);
  if (s.flame > 0) {
    const f = s.flame / 0.4, len = Math.round(3 + 7 * f), ca = Math.cos(s.flameAng), sa = Math.sin(s.flameAng);
    for (let t = 0; t <= len; t++) {
      const j = Math.random() < 0.3 ? Math.round(rand(-1, 1)) : 0;
      pset(cx + ca * (3 + t) - sa * j, cy + sa * (3 + t) + ca * j, t < 2 ? C.white : t < len * 0.6 ? C.cyan : C.cyanD, 1 - t / len * 0.5);
    }
  }
  paintSatellite(s.skin, (x, y, color) => {
    if (portrait) pset(cx + y - 6, cy + 10 - x, color);
    else pset(cx - 10 + x, cy - 6 + y, color);
  }, Math.floor(clock * 3) & 1);
}
function drawParticles() {
  for (const p of particles) {
    const a = p.t / p.life < 0.5 ? 1 : 0.5, x = p.x / PX, y = p.y / PX;
    pset(x, y, p.col, a);
    if (p.size > 2.2) { pset(x + 1, y, p.col, a); pset(x, y + 1, p.col, a); pset(x + 1, y + 1, p.col, a); }
  }
}
function drawPlacement() {
  const drag = game.placement;
  if (!drag) return;
  const x = Math.round((CX + drag.x) / PX), y = Math.round((CY + drag.y) / PX);
  const color = !drag.moved ? C.cyan : drag.valid ? C.green : C.red;
  pring((CX + drag.unit.x) / PX, (CY + drag.unit.y) / PX, 9, C.cyan, 0.6, 3);
  pring(x, y, 14, color, 1);
  drawMount(drag.unit.type, (i, j, shade) => {
    if (portrait) pset(x + j, y - i, shade);
    else pset(x + i, y + j, shade);
  }, -Math.PI / 4);
}

function drawGuideRings() {
  if (game.placement) {
    for (const radius of [DEFENSE_RADIUS, MAX_PLACEMENT_RADIUS]) {
      pring(CX / PX, CY / PX, radius / PX, C.cyan, 0.8, 5);
    }
    const drag = game.placement;
    if (drag.valid) pring(CX / PX, CY / PX, hypot(drag.x, drag.y) / PX, C.green, 0.6);
    return;
  }
  const fl = clamp(game.flash, 0, 1) > 0.2;
  if (fl) pring(CX / PX, CY / PX, DEFENSE_RADIUS / PX, C.red, 0.95);
  else if (defenses.some(d => !d.fixed)) pring(CX / PX, CY / PX, DEFENSE_RADIUS / PX, C.cyan, 0.22);
  pring(CX / PX, CY / PX, SATELLITE_RADIUS / PX, C.cyan, 0.12);
}
function drawFXWorld() {
  for (const f of fx) {
    const k = f.t / f.life;
    if (f.type === 'beam') {
      const x = f.x / PX, y = f.y / PX, tx = f.tx / PX, ty = f.ty / PX;
      const angle = Math.atan2(ty - y, tx - x);
      for (let i = -4; i <= 4; i++) {
        const dx = -Math.sin(angle) * i, dy = Math.cos(angle) * i;
        pline(x + dx, y + dy, tx + dx, ty + dy, i ? C.cyan : C.white, (1 - k) / (1 + i * i));
      }
      glow(tx, ty, 21, C.cyan, 0.85 * (1 - k));
      glow(x, y, 12, C.white, 0.75 * (1 - k));
    } else if (f.type === 'ring') pring(f.x / PX, f.y / PX, (f.r0 + (f.r1 - f.r0) * k) / PX, f.col, k < 0.5 ? 0.9 : 0.45);
    else if (f.type === 'shock') {
      const r = (20 + 120 * k) / PX, col = k < 0.3 ? C.white : k < 0.6 ? C.amber : C.red;
      pring(f.x / PX, f.y / PX, r, col, 0.9);
      pring(f.x / PX, f.y / PX, r - 1, col, 0.45, 2);
    }
  }
}
const reducedEffects = matchMedia('(prefers-reduced-motion: reduce)');

function drawCollapse() {
  const t = game.collapseTime, blast = Math.max(0, t - 0.38);
  const x = CX / PX, y = CY / PX;
  glow(x, y, 100, [6, 4, 28], Math.min(1.3, blast * 3));
  // Keep the selected planet's actual terrain on the expanding fragments.
  drawPlanet(game.planet, (px, py, color, alpha = 1) => {
    const dx = px - x, dy = py - y;
    const tileX = Math.floor((dx + Math.sin(dy * 0.6) * 1.6) / 5);
    const tileY = Math.floor((dy + Math.cos(dx * 0.8) * 1.8) / 5);
    const seed = hash3(tileX, tileY, 0, 73);
    const speed = Math.sqrt(blast) * (3 + seed * 10);
    const hot = seed < t * 1.6 && (dx % 5 === 0 || dy % 5 === 0);
    pset(px + (tileX * 5 + 2) * speed, py + (tileY * 5 + 2) * speed,
      hot ? C.orange : color, alpha * Math.max(0, 1 - blast / 2.1));
  });
  const heat = Math.min(t / 0.38, 1) * Math.max(0, 1 - blast);
  glow(x, y, 60 + Math.floor(80 * blast), C.orange, heat);
  glow(x, y, 35 + Math.floor(36 * blast), C.yellow, heat);
  glow(x, y, 20, C.white, heat);
  for (let i = 0; i < 55; i++) {
    const a = i * 2.4, speed = 80 + 340 * hash3(i, 0, 0, 11);
    const r = 7 + blast * speed, tail = r - 8 - 22 * heat;
    pline(x + Math.cos(a) * tail, y + Math.sin(a) * tail,
      x + Math.cos(a) * r, y + Math.sin(a) * r, i % 3 ? C.orange : C.white, heat);
  }
  drawFXWorld();
  drawParticles();
}

function drawPlayfield() {
  if (game.state === 'play') drawGuideRings();
  for (const d of debris) drawTrail(d);
  drawFXWorld();
  drawPlanet(game.planet);
  drawSatellite();
  drawDefenses();
  for (const d of debris) drawDebris(d);
  drawPrediction(dragPreview);
  drawParticles();
  drawPlacement();
}

function render() {
  if (!bg || !earthMap) { ctx.fillStyle = '#05060e'; ctx.fillRect(0, 0, W, H); return; }
  P.set(bg);
  drawStars();
  if (game.state === 'collapse') drawCollapse();
  else drawPlayfield();
  bctx.putImageData(fb, 0, 0);
  let ox = 0, oy = 0;
  if (game.shake > 0 && !reducedEffects.matches) { const m = Math.ceil(game.shake * game.shake * 3); ox = Math.round(rand(-m, m)); oy = Math.round(rand(-m, m)); }
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#05060e'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(buf, ox * PX, oy * PX, BW * PX, BH * PX);
  if (game.flash > 0 && !reducedEffects.matches) { // stepped impact flash
    ctx.fillStyle = 'rgba(255,70,84,' + game.flash * 0.22 + ')';
    ctx.fillRect(0, 0, W, H);
  }
  if (game.state === 'play' && game.hull < 30) {
    const warning = ctx.createRadialGradient(CX, CY, 240, CX, CY, HALF_DIAG);
    const pulse = reducedEffects.matches ? 0 : 0.09 * Math.cos(clock * 4);
    warning.addColorStop(0, 'transparent');
    warning.addColorStop(1, 'rgba(255,40,52,' + (0.26 + pulse) + ')');
    ctx.fillStyle = warning;
    ctx.fillRect(0, 0, W, H);
  }
}
