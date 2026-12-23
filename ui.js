'use strict';

const titleScene = createTitleScene($('space'));

// Nine-row pixel lettering with separate face, bevel and extruded shadow layers.
function titleArt() {
  const logo = $('logo').getContext('2d');
  const glyphs = {
    O: [126,255,195,195,195,195,195,255,126],
    R: [254,255,231,231,254,252,238,231,231],
    B: [254,255,231,231,254,231,231,255,254],
    I: [126,126,60,60,60,60,60,126,126],
    T: [255,255,60,60,60,60,60,60,60],
    E: [255,255,224,224,254,224,224,255,255],
    S: [127,255,224,224,126,7,7,255,254],
    C: [127,255,224,224,224,224,224,255,127],
    U: [231,231,231,231,231,231,231,255,126],
  };
  function word(str, y, w, h, colors) {
    const x = Math.floor((448 - (str.length * 9 - 1) * w) / 2) - 2;
    for (let depth = 13; depth >= 0; depth--) {
      [...str].forEach((letter, i) => {
        const rows = glyphs[letter];
        rows.forEach((row, j) => {
          for (let k = 0; k < 8; k++) {
            const mask = 128 >> k;
            if (!(row & mask)) continue;
            const left = x + (i * 9 + k) * w + Math.floor(depth / 2);
            const top = y + j * h + depth;
            logo.fillStyle = colors[depth > 8 ? 5 : depth ? 4 : j < 4 ? 1 : j < 7 ? 2 : 3];
            logo.fillRect(left, top, w, h);
            if (!depth && !(rows[j - 1] & mask)) {
              logo.fillStyle = colors[0];
              logo.fillRect(left, top, w, 4);
            }
          }
        });
      });
    }
  }
  word('ORBIT', 1, 9, 10, ['#fff','#fafdff','#d6f5ff','#a2e1ff','#4687dc','#303780']);
  word('RESCUE', 109, 8, 9, ['#fff8b1','#ffe666','#ffc234','#ff9328','#e0552b','#812645']);
}

let muted = false;
try { muted = localStorage.getItem('orbitMuted') === '1'; } catch {}
function icon(button, label, name) {
  button.title = label;
  button.setAttribute('aria-label', label);
  button.querySelector('use').setAttribute('href', '#' + name);
}
function syncSound() {
  icon($('sound'), muted ? 'Enable sound' : 'Mute sound', muted ? 'silent' : 'volume');
  $('toggleAudio').textContent = muted ? 'Sound off' : 'Sound on';
  if (master) master.gain.value = muted ? 0 : 0.5;
}
$('sound').onclick = $('toggleAudio').onclick = () => {
  muted = !muted;
  syncSound();
  try { localStorage.setItem('orbitMuted', muted ? '1' : '0'); } catch {}
  if (!muted) sfxUi();
};
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { $('fullscreen').hidden = true; }
};
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement;
  icon($('fullscreen'), full ? 'Exit fullscreen' : 'Enter fullscreen', full ? 'shrink' : 'expand');
});

const progressKey = 'orbitRescueProgress';
let persistent = true;
function loadProfile() {
  try { return readProgress(localStorage.getItem(progressKey)); }
  catch { persistent = false; return readProgress(null); }
}
let profile = loadProfile();
function saveProfile() {
  try { localStorage.setItem(progressKey, JSON.stringify(profile)); }
  catch { persistent = false; }
}
function refreshShop(message) {
  $('placements').hidden = !(profile.levels.turret || profile.levels.missile);
  for (const select of $('padControls').querySelectorAll('select')) {
    const unit = Number(select.dataset.unit);
    select.parentElement.hidden = unit % 3 >= profile.levels[unit < 3 ? 'turret' : 'missile'];
    select.value = profile.pads[unit];
  }
  $('balance').textContent = profile.points + ' PTS AVAILABLE';
  $('wallet').textContent = profile.points + ' pts';
  for (const [id, item] of Object.entries(equipment)) {
    const level = profile.levels[id];
    const price = item.prices[level];
    const button = $('buy-' + id);
    button.disabled = price === undefined || price > profile.points;
    button.textContent = price === undefined ? 'Max' : price + ' pts';
    button.setAttribute('aria-label', item.name + (price === undefined ? ' max level' : ', buy for ' + price + ' points'));
    $('level-' + id).textContent = level + '/' + item.prices.length;
  }
  $('shopMessage').textContent = persistent ? message : 'Storage unavailable. Progress lasts until you close or reload this page.';
}
for (let unit = 0; unit < 6; unit++) {
  const label = document.createElement('label');
  label.textContent = (unit < 3 ? 'Turret ' : 'Missile bay ') + (unit % 3 + 1);
  const select = document.createElement('select');
  select.setAttribute('aria-label', label.textContent);
  select.dataset.unit = unit;
  for (let pad = 0; pad < 6; pad++) select.add(new Option('', pad));
  select.onchange = () => {
    if (persistent) profile = loadProfile();
    if (!moveDefense(profile, unit, Number(select.value))) return refreshShop('Loadout updated.');
    saveProfile();
    refreshShop('Defense positions equipped for your next run.');
  };
  label.append(select);
  $('padControls').append(label);
}
function labelPads() {
  const directions = innerWidth < innerHeight
    ? ['Right', 'Lower right', 'Lower left', 'Left', 'Upper left', 'Upper right']
    : ['Top', 'Upper right', 'Lower right', 'Bottom', 'Lower left', 'Upper left'];
  for (const select of $('padControls').querySelectorAll('select')) {
    for (const option of select.options) option.textContent = directions[option.value];
  }
}
labelPads();
window.addEventListener('resize', labelPads);
for (const [id, item] of Object.entries(equipment)) {
  const row = document.createElement('div');
  row.className = 'upgrade';
  row.innerHTML = '<svg aria-hidden="true"><use href="#' + id + 'Icon"/></svg>' +
    '<div><strong>' + item.name + ' <span id="level-' + id + '"></span></strong><p>' + item.description + '</p></div>' +
    '<button id="buy-' + id + '"></button>';
  row.querySelector('button').onclick = () => {
    if (persistent) profile = loadProfile();
    if (!purchase(profile, id)) return refreshShop('Balance updated.');
    saveProfile();
    sfxChime();
    refreshShop(item.name + ' level ' + profile.levels[id] + ' equipped for your next run.');
  };
  $('items').append(row);
}
function openShop() {
  if (persistent) profile = loadProfile();
  refreshShop('Arc and Pulse recover one charge every three waves. Placed defenses fire automatically.');
  showPanel('store', 'Upgrade shop', 'Start game', startGame);
}
$('shop').onclick = $('reportShop').onclick = openShop;
$('cannon').onclick = () => fireWeapon('cannon');
$('pulse').onclick = () => fireWeapon('pulse');

function nextMilestone() {
  const next = planets.find(p => p.threshold > profile.lifetime);
  return next ? (next.threshold - profile.lifetime) + ' pts to ' + next.name : 'All planets unlocked';
}
function updatePlanetLabel() {
  $('activePlanet').textContent = profile.planet;
  planetPreview($('activeGlobe'), profile.planet);
  titleScene.select(profile.planet);
}
function refreshPlanets() {
  const next = planets.find(p => p.threshold > profile.lifetime);
  $('lifetime').textContent = profile.lifetime + ' lifetime pts';
  $('unlockMeter').max = (next || planets[planets.length - 1]).threshold;
  $('unlockMeter').value = profile.lifetime;
  $('nextPlanet').textContent = nextMilestone();
  for (const { name, threshold } of planets) {
    const button = $('choose' + name);
    const selected = profile.planet === name;
    button.disabled = profile.lifetime < threshold;
    button.setAttribute('aria-pressed', selected);
    button.querySelector('small').textContent = button.disabled ? threshold + ' pts' : selected ? 'Selected' : 'Select';
    button.setAttribute('aria-label', button.disabled ? name + ', unlock at ' + threshold + ' lifetime points' : name);
  }
  $('confirm').textContent = 'Defend ' + profile.planet;
}
function openPlanets() {
  if (persistent) profile = loadProfile();
  showPanel('worlds', 'Choose planet', 'Start game', startGame);
  refreshPlanets();
}
$('planets').onclick = $('reportPlanets').onclick = openPlanets;
makeEarthMap();
for (const { name } of planets) {
  const button = document.createElement('button');
  button.id = 'choose' + name;
  button.innerHTML = '<canvas width="84" height="50" aria-hidden="true"></canvas>' + name + '<small></small>';
  planetPreview(button.querySelector('canvas'), name);
  button.onclick = () => {
    if (persistent) profile = loadProfile();
    if (selectPlanet(profile, name)) {
      saveProfile();
      updatePlanetLabel();
      sfxUi();
    }
    refreshPlanets();
  };
  $('worldList').append(button);
}

const panel = $('panel');
const padded = n => String(n).padStart(6, '0');
function showPanel(section, title, label, action) {
  for (const item of panel.querySelectorAll('section')) item.hidden = item.id !== section;
  $('heading').textContent = title;
  $('confirm').textContent = label;
  $('confirm').onclick = action;
  $('back').hidden = section === 'scores';
  $('practice').hidden = section !== 'instructions';
  $('reportShop').hidden = section !== 'report';
  $('back').textContent = section === 'paused' && !game.practice ? 'End run' : 'Main menu';
  panel.classList.toggle('shopping', section === 'store' || section === 'worlds');
  if (!panel.open) panel.showModal();
  $('confirm').focus({ preventScroll: true });
  panel.scrollTop = 0;
}
$('guide').onclick = () => showPanel('instructions', 'How to play', 'Start game', startGame);
$('records').onclick = () => {
  const scores = loadScores();
  $('ranking').replaceChildren(...scores.map(n => {
    const li = document.createElement('li');
    li.textContent = padded(n);
    return li;
  }));
  if (!scores.length) $('ranking').textContent = 'No scores yet';
  showPanel('scores', 'High scores', 'Back', () => panel.close());
};
function home(visible) {
  panel.close();
  $('tools').hidden = $('home').hidden = !visible;
  $('mission').hidden = visible;
  titleScene.show(visible);
  if (visible) {
    updatePlanetLabel();
    $('best').textContent = padded(loadScores()[0] || 0);
    $('wallet').textContent = profile.points + ' pts';
  }
}
function toMenu() {
  cancelAim();
  game.state = 'menu';
  AC?.suspend();
  home(true);
}
function startGame() { begin(false); }
function startPractice() { begin(true); }
function readyToPractice() { return game.practice && game.fuel === FUEL_MAX; }
function begin(practice) {
  home(false);
  initAudio();
  sfxUi();
  if (!bg) { makeStars(); makeNebula(); }
  resetEarth();
  debris = practice ? practicePair() : [];
  particles = [];
  fx = [];
  if (persistent) profile = loadProfile();
  satellite = makeSatellite(profile.planet);
  const levels = practice ? readProgress(null).levels : { ...profile.levels };
  Object.assign(game, {
    state: 'play', practice, planet: profile.planet, t: 0, hull: HULL_MAX, fuel: FUEL_MAX,
    levels, ammo: { cannon: levels.cannon, pulse: levels.pulse },
    diverted: 0, destroyed: 0, strikes: 0, wave: 0, cleared: 0, waveFlash: 0, breakLeft: null,
    timeScale: 1, shake: 0, flash: 0, acc: 0, _emberT: 0,
  });
  defenses = practice ? [] : makeDefenses(levels, profile.pads);
  projectiles = [];
  $('mission').setAttribute('aria-label', 'Defend ' + game.planet);
  resize();
  if (!practice) spawnWave(0);
  hud();
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}
function finishPractice() {
  const success = game.strikes > 0 && game.hull === HULL_MAX;
  game.state = success ? 'win' : 'lose';
  showPanel(null, success ? 'Deflected!' : 'Missed rescue', success ? 'Start game' : 'Retry shot', success ? startGame : startPractice);
  if (success) sfxWin(); else sfxLose();
}
function endGame() {
  if (game.practice || !['play', 'pause'].includes(game.state)) return;
  cancelAim();
  game.state = 'report';
  const score = runPoints(game);
  if (persistent) profile = loadProfile();
  const unlocked = bankPoints(profile, score);
  $('unlocked').textContent = unlocked.length ? 'Unlocked ' + unlocked.map(p => p.name).join(', ') : 'Planets';
  $('progressText').textContent = profile.lifetime + ' lifetime pts / ' + nextMilestone();
  $('reportPlanets').classList.toggle('new', unlocked.length > 0);
  saveProfile();
  const { best, isNew } = saveScore(score);
  $('points').textContent = '+' + score + ' PTS';
  $('record').textContent = isNew ? 'NEW BEST!' : 'BEST ' + padded(best);
  $('cleared').textContent = game.cleared;
  $('diverted').textContent = game.diverted;
  $('deflects').textContent = game.strikes;
  $('destroyed').textContent = game.destroyed;
  $('banked').textContent = profile.points + ' PTS';
  showPanel('report', game.hull <= 0 ? game.planet + ' lost' : 'Run complete', 'Play again', startGame);
  if (unlocked.length) sfxWin();
  else if (game.hull <= 0) sfxLose();
}
function pause() {
  if (game.state !== 'play') return;
  cancelAnimationFrame(frameId);
  cancelAim();
  game.state = 'pause';
  AC?.suspend();
  $('pauseTip').textContent = game.practice ? 'Practice shots do not earn points.' :
    'End this run to bank ' + runPoints(game) + ' points. Purchases apply to future runs.';
  showPanel('paused', 'Paused', 'Resume', resume);
}
function resume() {
  panel.close();
  initAudio();
  game.state = 'play';
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}
$('back').onclick = () => {
  if (game.state === 'pause' && !game.practice) endGame();
  else toMenu();
};
$('start').onclick = startGame;
$('practice').onclick = startPractice;
$('pause').onclick = pause;
panel.oncancel = e => {
  e.preventDefault();
  if (game.state === 'pause') resume();
  else toMenu();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('keydown', e => {
  if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
  if (panel.open) {
    if (e.key.toLowerCase() === 'p' && game.state === 'pause') resume();
    return;
  }
  if (game.state === 'play') {
    if (e.key === '1') fireWeapon('cannon');
    if (e.key === '2') fireWeapon('pulse');
    if (e.key === 'Escape') e.preventDefault();
    if (e.key === 'Escape' && locked) cancelAim();
    else if (e.key === 'Escape' || e.key.toLowerCase() === 'p') pause();
  } else if ((e.key === 'Enter' || e.key === ' ') && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    startGame();
  }
});

// Rotate the view on phones. All coordinates and physics stay in the original world.
let portrait, scale, locked, lockStart, dragDV, dragPreview, pointer;
const mouse = { x: CX, y: CY };
function resize() {
  portrait = innerWidth < innerHeight;
  const wide = Math.max(innerHeight, innerWidth);
  const narrow = Math.min(innerHeight, innerWidth);
  scale = Math.min(wide / 920, narrow / H);
  canvas.style.width = W * scale + 'px';
  canvas.style.height = H * scale + 'px';
  canvas.classList.toggle('portrait', portrait);
  cancelAim();
}
window.addEventListener('resize', resize);
function point(e) {
  const dx = (e.clientX - innerWidth / 2) / scale;
  const dy = (e.clientY - innerHeight / 2) / scale;
  return { x: CX + (portrait ? dy : dx), y: CY + (portrait ? -dx : dy) };
}
function nearest(p, touch) {
  let best = null, distance = Infinity;
  for (const d of debris) {
    if (game.practice && (!readyToPractice() || d !== debris[0])) continue;
    const r = hypot(CX + d.x - p.x, CY + d.y - p.y);
    if (r < Math.max(d.r * 1.8 + 14, (touch ? 26 : 16) / scale) && r < distance) {
      distance = r;
      best = d;
    }
  }
  return best;
}
function cancelAim() {
  if (pointer != null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  locked = lockStart = dragPreview = pointer = null;
  game.timeScale = 1;
  canvas.style.cursor = 'default';
}
canvas.onpointerdown = e => {
  if (game.state !== 'play' || locked || e.button !== 0 || !e.isPrimary || game.fuel <= MAX_COST / MAX_DV) return;
  const p = point(e);
  locked = nearest(p, e.pointerType !== 'mouse');
  if (!locked) return;
  lockStart = p;
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  game.timeScale = SLOWMO;
  dragDV = thrust(0, 0, game.fuel);
  canvas.style.cursor = 'crosshair';
};
function aim(e) {
  const p = point(e);
  Object.assign(mouse, p);
  if (locked) {
    if (pointer === e.pointerId) dragDV = thrust(p.x - lockStart.x, p.y - lockStart.y, game.fuel);
  } else canvas.style.cursor = nearest(p, false) ? 'grab' : 'default';
}
canvas.onpointermove = aim;
canvas.onpointercancel = canvas.onlostpointercapture = e => { if (e.pointerId === pointer) cancelAim(); };
canvas.onpointerup = e => {
  if (pointer !== e.pointerId || !locked) return;
  aim(e);
  if (dragDV.cost) {
    nudge(locked, dragDV);
    locked.danger = classify(locked, locked.vx, locked.vy);
    game.fuel = Math.max(0, game.fuel - dragDV.cost);
    satellite.flame = 0.4;
    satellite.flameAng = Math.atan2(-dragDV.y, -dragDV.x);
    sfxWhoosh(dragDV.cost / MAX_COST);
  }
  cancelAim();
};

const percent = n => Math.max(0, Math.round(n)) + '%';
function display(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
function hud() {
  const threats = debris.filter(d => d.danger === 'red').length;
  display('wave', game.practice ? '1 shot' : 'Wave ' + game.wave);
  display('earned', game.practice ? 'Practice' : game.planet + ' / ' + runPoints(game) + ' pts');
  for (const id of ['cannon', 'pulse']) {
    $(id).hidden = !game.levels[id];
    $(id).disabled = !!locked || !threats || !game.ammo[id];
    display(id + 'Ammo', 'x' + game.ammo[id]);
  }
  display('hull', percent(game.hull));
  display('fuel', percent(game.fuel));
  $('health').style.width = percent(game.hull);
  $('health').style.backgroundColor = game.hull < 30 ? '#ff6965' : game.hull < 60 ? '#ffba40' : '';
  $('tank').style.width = percent(game.fuel);
  display('threats', threats + (threats === 1 ? ' threat' : ' threats'));
  let tip = '';
  if (dragPreview) {
    const labels = { green: 'Safe', amber: 'Near miss', red: 'Impact' };
    tip = labels[dragPreview.meDanger];
    if (dragPreview.struck) {
      tip = dragPreview.meDanger === 'green' && dragPreview.struckDanger === 'green'
        ? 'Both safe' : tip + ' / 2nd ' + labels[dragPreview.struckDanger];
    }
    tip += '  -' + dragDV.cost.toFixed(1) + ' fuel';
  } else if (readyToPractice()) tip = 'Drag the marked rock toward the other. Aim for two misses.';
  else if (game.practice) tip = 'Watch the paths after impact';
  else if (game.breakLeft !== null) tip = 'Wave cleared! +10 pts';
  else if (game.fuel <= MAX_COST / MAX_DV) tip = 'Out of fuel';
  else if (game.t < 5 && game.fuel === FUEL_MAX) tip = 'Drag an asteroid to aim. Release to nudge.';
  else if (game.waveFlash > 0) tip = 'Wave ' + game.wave + ' incoming';
  display('tip', game.state === 'play' ? tip : '');
}
let last, frameId;
function frame(now) {
  if (game.state !== 'play') return;
  const dt = clamp((now - last) / 1000, 0, 0.1) * game.timeScale;
  last = now;
  clock += dt;
  tickStars(dt);
  if (!readyToPractice()) game.acc += dt;
  while (game.acc >= DT && game.state === 'play') { update(DT); game.acc -= DT; }
  dragPreview = locked ? simulateDrag(debris, locked, dragDV) : null;
  render();
  hud();
  if (game.state === 'play') frameId = requestAnimationFrame(frame);
}

titleArt();
syncSound();
home(true);
if (new URLSearchParams(location.search).has('autostart')) startGame();
