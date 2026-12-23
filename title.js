'use strict';

// The selected planet gives the title craft a matching livery. These are
// cosmetic only; every skin uses the same animated satellite flight path.
const CRAFT_SKINS = {
  Earth:   { frame:'#121334', trim:'#ffad32', panel:'#678df6', panelHi:'#dcf7ff', panelMid:'#4446ae', cellHi:'#7bdeff', cell:'#263fbc', cellLow:'#53acfd', cellDark:'#1c2f92', k:'#111537', d:'#595584', b:'#809ad0', w:'#ffffff', s:'#d5ecff', y:'#ffda48', o:'#ec8025', c:'#59f3ff', blink:'#ff7046' },
  Mars:    { frame:'#29152c', trim:'#f6a34e', panel:'#d65a50', panelHi:'#ffe0c0', panelMid:'#7e3040', cellHi:'#ffb66d', cell:'#9e3548', cellLow:'#f47d59', cellDark:'#5b243b', k:'#351627', d:'#7e3f46', b:'#d56852', w:'#fff4dd', s:'#ffd4b0', y:'#ffc05c', o:'#e95f3c', c:'#ff9f61', blink:'#ffe06a' },
  Venus:   { frame:'#302017', trim:'#ffe071', panel:'#e7a33e', panelHi:'#fff6b1', panelMid:'#986127', cellHi:'#fff09a', cell:'#c3792d', cellLow:'#f4c453', cellDark:'#70451f', k:'#352015', d:'#8b6031', b:'#d99a46', w:'#fff7c6', s:'#ffefad', y:'#ffe069', o:'#ee8e2c', c:'#a9f4d2', blink:'#fff1a1' },
  Jupiter: { frame:'#251b35', trim:'#ffbd74', panel:'#ae70b7', panelHi:'#ffe5d0', panelMid:'#684084', cellHi:'#ffbd9d', cell:'#7f4b9a', cellLow:'#dc8bc3', cellDark:'#442b68', k:'#241a32', d:'#78566e', b:'#bd8ab5', w:'#fff1df', s:'#ffd9c2', y:'#ffcb73', o:'#e7894c', c:'#d9a7ff', blink:'#ff8c69' },
  Saturn:  { frame:'#202945', trim:'#ffe08a', panel:'#8fb9df', panelHi:'#f8ffff', panelMid:'#536f9f', cellHi:'#d6ffff', cell:'#537faf', cellLow:'#a9e0f3', cellDark:'#344b7b', k:'#182038', d:'#747f9f', b:'#a6bdd8', w:'#ffffff', s:'#e9f7ff', y:'#ffe28b', o:'#e5a956', c:'#bbf4ff', blink:'#fff1a5' },
  Neptune: { frame:'#111b43', trim:'#ff8f7a', panel:'#3478d7', panelHi:'#d9f7ff', panelMid:'#2b4e9e', cellHi:'#89eaff', cell:'#244fae', cellLow:'#4eb6ef', cellDark:'#182d78', k:'#111a3c', d:'#52699b', b:'#6094d6', w:'#eafcff', s:'#c5edff', y:'#ffd27b', o:'#f47766', c:'#67e7ff', blink:'#ff9b87' },
};

// All coordinates here are in the title canvas's low-resolution pixel grid.
// This scene has its own clock and seeded scenery, independent of a run.
function createTitleScene(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const rng = mulberry32(831);
  const stars = Array.from({ length: 360 }, (_, i) => ({
    x: rng(), y: rng(), phase: rng() * TAU, speed: 0.4 + rng() * 2.2,
    tint: ['#afd9ff', '#9f99ff', '#ffd494', '#e7efff'][i % 4],
    bright: i % 19 === 0,
  }));
  let w, h, cx, cy, radius, portrait, sky, globe;
  let active = false, planet = '', skinId = 'classic', frame, last = 0, time = 0;
  let pointerX = 0, pointerY = 0, panX = 0, panY = 0;
  let earth;
  const pixel = (x, y, color, size = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), size, size);
  };

  function layout() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height || !planet) return;
    portrait = width <= height;
    const scale = Math.max(1.55, Math.min(width, height) / (portrait ? 240 : 288), Math.max(width, height) / 760);
    w = canvas.width = Math.round(width / scale);
    h = canvas.height = Math.round(height / scale);
    ctx.imageSmoothingEnabled = false;
    cx = Math.round(portrait ? w / 2 : Math.min(w * 0.733, w / 2 + h * 0.45));
    cy = Math.round(portrait ? h * 0.255 : h * 0.51);
    radius = Math.round(portrait ? Math.min(w * 0.276, h * 0.173) : Math.min(w * 0.153, h * 0.29));
    if (planet === 'Saturn') radius = Math.round(radius * 0.79);
    sky = paintSky();
    globe = makeGlobe();
    paint();
  }

  function paintSky() {
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const background = layer.getContext('2d');
    const image = background.createImageData(w, h);
    const rim = planetColors[planet].rim;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const nx = (x - cx) / radius, ny = (y - cy) / radius;
      const distance = Math.hypot(nx, ny);
      // A curved band of dust at the edge of the scene, fading under the menu.
      const fade = portrait ? clamp(2 - 3.2 * v, 0.08, 1) : clamp((u - 0.12) * 1.65, 0.1, 1);
      const n = fbm3(x * 0.016, y * 0.019, 1, 52, 5);
      const arc = Math.abs(ny + nx * 0.72 + 0.15 * nx * nx - 0.68 + (n - 0.5) * 2.45);
      const dust = fade * Math.pow(Math.max(0, n - 0.18), 2) * Math.exp(-arc * 1.8);
      const band = Math.floor(44 * dust + bay(x, y) * 0.6);
      const glow = Math.max(0, distance - 1);
      const halo = 0.42 * Math.exp(-glow * 12) + 0.09 * Math.exp(-glow * 2.8);
      const i = (x + w * y) * 4;
      image.data[i] = 4 + 13 * band + rim[0] * halo * 0.55 + fade * 5;
      image.data[i + 1] = 4 + 4 * band + rim[1] * halo + fade * 4;
      image.data[i + 2] = 28 + 24 * band + rim[2] * halo * 1.45 + fade * 12;
      image.data[i + 3] = 255;
    }
    background.putImageData(image, 0, 0);
    return layer;
  }

  // Project a sphere once per size. Each animation frame only shifts the
  // longitudes of the surface and cloud layer under the stationary sun.
  function makeGlobe() {
    const layer = document.createElement('canvas');
    layer.width = layer.height = radius * 2 + 6;
    const surface = layer.getContext('2d');
    const image = surface.createImageData(layer.width, layer.height);
    const points = [];
    const data = image.data;
    const world = planetTexture(planet);
    if (!world.map && !earth) earth = titleEarth();
    const size = world.map ? MAP_W : earth.width;
    const ct = Math.cos(0.31), st = Math.sin(0.31);
    for (let y = 0; y < layer.height; y++) for (let x = 0; x < layer.width; x++) {
      const a = (x + 0.5 - layer.width / 2) / radius;
      const b = (y + 0.5 - layer.height / 2) / radius;
      const r = Math.hypot(a, b), edge = radius * (1 - r);
      if (edge < -2) continue;
      const pos = (y * layer.width + x) * 4;
      const z = Math.sqrt(Math.max(0, 1 - r * r));
      const sun = -a * 0.68 - b * 0.55 + z * 0.47;
      const light = sun + (bay(x, y) - 0.5) * 0.12;
      if (edge < 0.6) {
        const bright = edge > -0.7 && sun > 0.25;
        data.set(bright ? [218, 252, 255] : world.rim, pos);
        data[pos + 3] = clamp(180 + 110 * sun + 65 * edge, 50, 255);
        continue;
      }
      const u = Math.atan2(a * ct - b * st, z) / TAU;
      const v = Math.asin(clamp(a * st + b * ct, -1, 1)) / Math.PI + 0.5;
      const row = Math.floor(v * size / 2) * size;
      const rim = Math.max(0, 1 - edge / (radius * 0.11)) ** 2 * (0.48 + 0.33 * sun);
      const shade = light > 0.56 ? 0 : light > 0.27 ? 1 : light > 0.06 ? 2 : light > -0.1 ? 3 : 4;
      points.push({ pos, row, col: (1 + u) * size, shade, rim });
      data[pos + 3] = 255;
    }
    let previous = -1;
    function update() {
      if (previous === time) return;
      previous = time;
      const turn = time * 0.019;
      // Quantize after projection so adjacent pixels cross texels at
      // different times, even on the smaller gas giant maps.
      const rot = size * (turn + (world.map ? 0 : 0.32));
      const clouds = size * turn * 1.53;
      for (const { pos, row, col, shade, rim } of points) {
        const i = row + ((col + rot) & (size - 1));
        let rgb;
        if (world.map) {
          rgb = world.shades[world.map[i]][Math.min(shade, 3)];
        } else {
          const cloud = earth.clouds[row + ((col + clouds) & (size - 1))];
          rgb = earth.palette[cloud || earth.land[i]][shade];
          if (shade === 4 && !cloud && earth.lights[i]) rgb = earth.lights[i] === 2 ? [255,213,119] : [212,122,65];
        }
        data[pos] = rgb[0] * (1 - rim) + world.rim[0] * rim;
        data[pos + 1] = rgb[1] * (1 - rim) + world.rim[1] * rim;
        data[pos + 2] = rgb[2] * (1 - rim) + world.rim[2] * rim;
      }
      surface.putImageData(image, 0, 0);
    }
    return { layer, update };
  }

  function starfield() {
    ctx.drawImage(sky, 0, 0);
    for (const star of stars) {
      const x = (w * star.x - (time * 0.65 - panX) * star.speed + w * 1000) % w;
      const y = (h * star.y + star.speed * panY + h) % h;
      const sparkle = 0.5 + 0.5 * Math.cos(star.phase + time * star.speed);
      ctx.globalAlpha = 0.2 + sparkle * 0.7;
      pixel(x, y, star.tint);
      if (star.bright && sparkle > 0.28) {
        for (let i = 1; i <= 2; i++) {
          ctx.globalAlpha = (sparkle - 0.2) / i;
          pixel(x, y - i, star.tint);
          pixel(x, y + i, star.tint);
          pixel(x + i, y, star.tint);
          pixel(x - i, y, star.tint);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // Project a tilted circular orbit into two arcs so the planet can occlude
  // the spacecraft and its trailing lights on the far side.
  function orbit(front, x, y, r) {
    const angle = 2.49 - time * 0.265;
    const tilt = planet === 'Saturn' ? 0.29 : -0.39;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    const major = r * (planet === 'Saturn' ? 1.98 : 1.49);
    const minor = major * 0.32;
    for (let i = 0; i < 640; i++) {
      const phase = (i / 640 + (front ? 0 : 1)) * Math.PI;
      const dx = Math.cos(phase) * major, dy = Math.sin(phase) * minor;
      const trail = (phase - angle + TAU * 4) % TAU;
      const hot = trail < 0.6;
      ctx.globalAlpha = hot ? 0.98 : front ? 0.58 : 0.42;
      pixel(x + dx * cos - dy * sin, y + dx * sin + dy * cos, hot ? '#ebffff' : '#81dbff');
    }
    ctx.globalAlpha = 1;
    if ((Math.sin(angle) >= 0) !== front) return;
    const dx = Math.cos(angle) * major, dy = Math.sin(angle) * minor;
    const sx = x + dx * cos - dy * sin, sy = y + dx * sin + dy * cos;
    const scale = r / 74 * (1.27 + 0.26 * Math.sin(angle));
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    ctx.rotate(tilt + 0.12 * Math.sin(angle * 2));
    ctx.scale(scale, scale);
    const glint = Math.floor(time * 3) % 15;
    const blink = Math.sin(time * 7) > 0;
    const design = skinId === 'classic' ? planet : skinId;
    if (glint !== lastGlint || blink !== lastBlink || design !== lastCraftSkin) {
      if (skinId === 'classic') drawCraft(glint, blink);
      else skinPreview(customPreview, skinId, blink);
      lastGlint = glint;
      lastBlink = blink;
      lastCraftSkin = design;
    }
    if (skinId === 'classic') ctx.drawImage(craft, -24, -12);
    else ctx.drawImage(customPreview, -25, -15, 50, 30);
    ctx.restore();
  }

  const customPreview = document.createElement('canvas');
  customPreview.width = 25;
  customPreview.height = 15;
  const craft = document.createElement('canvas');
  craft.width = 48;
  craft.height = 18;
  const sprite = craft.getContext('2d');
  let lastGlint, lastBlink, lastCraftSkin;
  function drawCraft(glint, blink) {
    const skin = CRAFT_SKINS[planet] || CRAFT_SKINS.Earth;
    sprite.clearRect(0, 0, 48, 18);
    // Solar panel frames, cells and sun glints.
    const rect = (x, y, width, height, color) => {
      sprite.fillStyle = color;
      sprite.fillRect(x + 24, y + 12, width, height);
    };
    rect(-12, -2, 24, 4, skin.frame);
    rect(-12, -1, 24, 2, skin.trim);
    for (const x of [-23, 8]) {
      rect(x - 1, -5, 17, 10, skin.frame);
      rect(x, -4, 15, 8, skin.panel);
      rect(x, -4, 15, 1, skin.panelHi);
      rect(x, 3, 15, 1, skin.panelMid);
      for (let j = 0; j < 5; j++) {
        rect(x + 1 + j * 3, -3, 2, 2, glint === j ? skin.cellHi : skin.cell);
        rect(x + 1 + j * 3, 0, 2, 2, glint === j ? skin.cellLow : skin.cellDark);
      }
    }
    const colors = skin;
    const body = [
      '........w.......',
      '........b.......',
      '...ws...b...sw..',
      '...bwwwwwwwwb...',
      '....dbssssbd....',
      '......dbbd......',
      '...kkkkkkkkkk...',
      '..kwwwwwwwwssk..',
      '..kwssssssssbk..',
      '.okwsbkkkkbsbko.',
      '.yksskoyyoksbky.',
      '.oksskoyyoksbko.',
      '..kbsbkkkkbsdk..',
      '..kbbssssssbdk..',
      '...kddddddddk...',
      '....kkkcckkk....',
    ];
    body.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '.') rect(i - 8, j - 11, 1, 1, colors[row[i]]);
      }
    });
    if (blink) rect(-1, -12, 2, 2, skin.blink);
  }

  function asteroid(x, y, r, phase, hot) {
    // Spin an irregular, cratered silhouette under a fixed light.
    const c = Math.cos(phase), s = Math.sin(phase);
    const tones = hot ? ['#401645','#752443','#bd4a37','#ff9340','#ffe496'] :
      ['#15132e','#302050','#5b427e','#a1709d','#f6b38e'];
    const box = Math.ceil(r * 1.2);
    for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
      const u = (i * c - j * s) / r, v = (i * s + j * c) / r;
      const a = Math.atan2(v, u);
      const edge = 0.9 + 0.1 * Math.cos(5 * a) + 0.07 * Math.sin(8 * a) - Math.hypot(u, v);
      if (edge < 0) continue;
      let light = -(i + j) / r + (bay(i, j) - 0.5) * 0.33;
      if ((u + 0.33) ** 2 + (v - 0.1) ** 2 < 0.081 || (u - 0.28) ** 2 + (v + 0.33) ** 2 < 0.035) light -= 0.85;
      if (edge < 1.4 / r) light += hot ? 1.85 : 0.74;
      pixel(x + i, y + j, tones[clamp(Math.floor(light * 1.65 + 1.6), 0, 4)]);
    }
  }

  function meteor(x, y, size, angle, opacity = 1) {
    if (opacity <= 0) return;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const len = size * 6;
    for (let i = Math.ceil(len); i >= 0; i -= 0.7) {
      const k = i / len;
      const width = size * (1 - k) * (0.85 + 0.14 * Math.sin(i * 1.65 - time * 23));
      for (let j = -Math.floor(width); j <= width; j++) {
        const heat = k + Math.abs(j) / size;
        ctx.globalAlpha = opacity * clamp(1.4 - k * 1.25, 0.1, 1);
        pixel(x - i * dx - j * dy, y - i * dy + j * dx,
          heat < 0.5 ? '#fffac4' : heat < 0.69 ? '#ffcf37' : heat < 0.81 ? '#ff7121' : '#dd3141');
      }
    }
    for (let n = 0; n < 25; n++) {
      const d = ((time * 1.2 + n * 0.314) % 1);
      const side = Math.sin(n * 29) * size * 1.6;
      ctx.globalAlpha = opacity * (1 - d);
      pixel(x - dx * len * d - side * dy, y - dy * len * d + side * dx, '#ff9839');
    }
    ctx.globalAlpha = opacity;
    asteroid(x, y, size * 0.8, time * 1.5, true);
    ctx.globalAlpha = 1;
  }

  function paint() {
    const x = Math.round(cx + panX * 0.65), y = Math.round(cy + panY * 0.65), r = radius;
    starfield();
    const t = (time * 0.43 + 1.14) % 4.3;
    const flyX = x + (0.12 - 1.07 * t) * r;
    const fade = portrait ? 1 : clamp((flyX - 0.43 * w) / (r * 0.34), 0, 1);
    meteor(flyX, y + (0.85 * t - 1.93) * r, r * 0.115, 2.47, fade);
    const approach = (time * 0.56 + 1.54) % 5.3 - 2;
    // A short shield pulse kicks the inbound rock onto an outbound path.
    const contact = x + 1.14 * r;
    if (approach > -0.18 && approach < 0.48) {
      const pulse = 1.14 + approach * 0.69;
      for (let i = -48; i <= 48; i++) {
        ctx.globalAlpha = (1 - Math.abs(i) / 48) * (1 - Math.abs(approach) / 0.48);
        pixel(x + r * pulse * Math.cos(i / 100), y + r * pulse * Math.sin(i / 100), '#8ffff3');
      }
      for (let i = 0; i < 22 && approach > 0; i++) {
        ctx.globalAlpha = 1 - approach / 0.48;
        const speed = r * approach * (0.45 + 0.55 * Math.cos(i * 9));
        pixel(contact + speed * Math.cos(i), y + speed * Math.sin(i), i % 2 ? '#d5ffff' : '#ffbc49');
      }
      ctx.globalAlpha = 1;
    }
    meteor(contact + r * Math.abs(approach) * 0.6, y + r * approach, r * 0.081, approach < 0 ? 2.11 : 1.03);
    asteroid(x + r * (0.57 + 0.11 * Math.cos(time * 0.36)), y - r * (1.36 + 0.1 * Math.sin(time * 0.45)), r * 0.09, time * 0.37, false);
    orbit(false, x, y, r);
    globe.update();
    const ringPixel = (i, j, color, alpha) => { ctx.globalAlpha = alpha; pixel(i, j, css(color)); };
    if (planet === 'Saturn') drawRings(ringPixel, x, y, r, false);
    ctx.globalAlpha = 1;
    ctx.drawImage(globe.layer, x - r - 3, y - r - 3);
    if (planet === 'Saturn') drawRings(ringPixel, x, y, r, true);
    ctx.globalAlpha = 1;
    orbit(true, x, y, r);
    const rockY = portrait ? Math.min(y + 1.16 * r, h * 0.37) : y + 1.23 * r;
    asteroid(x + r * (1.32 + 0.12 * Math.cos(time * 0.54)) + panX, rockY + 0.09 * r * Math.sin(time * 0.65) + panY, r * 0.29, 2 - time * 0.24, false);
    asteroid(x + r * (0.87 + 0.08 * Math.cos(time * 0.64)), rockY + r * (0.16 + 0.13 * Math.sin(time * 0.47)), r * 0.095, time * 0.39, false);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < 1000 / 32) return;
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    time += dt;
    panX += (pointerX - panX) * dt * 4;
    panY += (pointerY - panY) * dt * 4;
    paint();
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (!active || !planet || document.hidden) return;
    if (!globe) layout();
    if (!reduced.matches) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  window.addEventListener('pointermove', event => {
    if (!active || event.pointerType !== 'mouse') return;
    pointerX = 7 * (event.clientX / innerWidth - 0.5);
    pointerY = 7 * (event.clientY / innerHeight - 0.5);
  });
  window.addEventListener('resize', () => {
    globe = null;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  return {
    select(name, skin) {
      if (name === planet && skin === skinId) return;
      skinId = skin;
      planet = name;
      globe = null;
      sync();
    },
    show(visible) {
      active = visible;
      sync();
    },
  };
}

// A longitude/latitude sketch for the larger globe. Distort the coastlines
// with seeded terrain and give the cloud deck its own wind and rotation.
function titleEarth() {
  const width = 512, height = width / 2;
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const g = mask.getContext('2d');
  g.scale(width / 360, -height / 180);
  g.translate(180, -90);
  const coastlines = [
    'M-169 66L-156 71L-128 70L-95 73L-82 67L-95 59L-83 52L-78 62L-63 58L-55 49L-68 46L-80 32L-81 24L-85 30L-97 28L-96 19L-87 22L-88 14L-76 9L-80 6L-105 19L-117 33L-124 39L-126 49L-145 60L-162 57Z',
    'M-73 79L-45 84L-14 80L-24 68L-46 60L-57 66L-55 75Z',
    'M-82 8L-68 12L-51 4L-47 -1L-35 -6L-40 -20L-48 -27L-57 -38L-68 -55L-75 -50L-70 -22L-82 -5Z',
    'M-17 15L-14 29L-4 36L11 37L22 32L33 31L42 11L51 12L42 -4L39 -18L31 -32L18 -35L12 -17L9 3L-7 5Z',
    'M-10 36L-10 44L1 44L-6 49L8 55L5 61L24 72L34 66L62 69L79 75L115 73L137 69L164 70L180 66L180 56L160 61L143 48L130 43L121 24L108 17L103 3L88 22L78 7L68 23L55 26L44 12L33 30L28 41L17 39L12 46L-1 43Z',
    'M113 -23L123 -15L139 -16L144 -10L154 -27L147 -39L133 -32L115 -35Z',
    'M-8 50L-6 58L0 55L2 51Z M-86 23L-74 21L-77 19Z M43 -24L48 -13L50 -22Z M-24 64L-19 67L-13 65Z M130 31L144 45L140 35Z M96 6L107 -6L102 -6Z M110 7L118 6L117 -4L110 -4Z',
  ];
  for (const path of coastlines) g.fill(new Path2D(path));
  const pixels = g.getImageData(0, 0, width, height).data;
  const land = new Uint8Array(width * height);
  const clouds = new Uint8Array(land.length), lights = new Uint8Array(land.length);
  const random = mulberry32(73);
  const palette = [
    ['177af6','1558d9','163eaf','162887','101347'], // ocean
    ['19dafa','15a3de','137aae','17509d','151e51'],
    ['9cde48','54be47','26915a','1d5b55','112447'],
    ['43c556','1ba163','188263','155867','101f42'],
    ['ffe028','eaba48','c87838','874040','2b2041'],
    ['fffdf5','e5f6ff','a8d2ff','718ed8','253471'],
    ['ffffff','c9efff','98cdff','6c93da','232961'],
    ['99e8ff','7ec8ff','528bea','395fbd','1a2053'],
  ].map(row => row.map(hex => hex.match(/../g).map(x => parseInt(x, 16))));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const lat = (y - 128) / height * Math.PI;
    const angle = x / width * TAU, a = Math.cos(angle) * 5, b = Math.sin(angle) * 5;
    const grain = fbm3(a * 2, y * 0.08, b * 2, 18, 4) - 0.5;
    const terrain = fbm3(a, y * 0.042, b, 11, 4) - 0.5;
    const u = Math.round(x + grain * 15) & 511;
    const v = clamp(Math.round(y + terrain * 13), 0, height - 1);
    const p = v * width + u;
    if (Math.abs(lat) > 1.28 + grain * 0.3) land[i] = 5;
    else if (pixels[p * 4 + 3] > 90) {
      land[i] = Math.abs(lat) > 1.12 ? 5 : terrain + grain * 0.45 > 0.01 ? 2 : 3;
      if (Math.abs(lat + 0.4) < 0.15 + grain * 0.25 && x > 239 && x < 334) land[i] = 4;
      if (random() < 0.08 && Math.abs(lat) < 0.96) lights[i] = random() > 0.7 ? 2 : 1;
    } else if ([1, -1, width, -width, 2, -2, width * 2, -width * 2].some(d => pixels[(p + d) * 4 + 3] > 10)) land[i] = 1;
    const wind = Math.sin(angle * 4 + y * 0.06) * 0.48 + terrain * 2.7;
    const cloud = fbm3(a * 1.5, y * 0.135 + wind, b * 1.5, 92, 4) + grain * 0.12;
    if (cloud > 0.604) clouds[i] = cloud > 0.635 ? 6 : 7;
  }
  return { width, palette, land, clouds, lights };
}
