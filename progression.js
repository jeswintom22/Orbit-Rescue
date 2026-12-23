'use strict';

const equipment = {
  cannon: {
    name: 'Arc cannon', prices: [25, 55, 100],
    description: 'Push the closest threat sideways. +1 shot.',
  },
  pulse: {
    name: 'Shockwave', prices: [45, 90, 150],
    description: 'Push all threats outward. +1 pulse.',
  },
  fuel: {
    name: 'Fuel scoop', prices: [20, 45, 80],
    description: 'Recover 8 more fuel after each wave.',
  },
  armor: {
    name: 'Hull armor', prices: [30, 60, 110],
    description: 'Reduce impact damage by 10% per level.',
  },
  turret: {
    name: 'Orbit turret', prices: [35, 75, 125],
    description: 'Fire five-round bursts that chip and divert rocks.',
  },
  missile: {
    name: 'Missile bay', prices: [50, 105, 175],
    description: 'Launch pairs of heavy seeking missiles.',
  },
};

const satelliteSkins = [
  { id: 'classic', name: 'Planet match', price: 0 },
  { id: 'ember', name: 'Ember', price: 40 },
  { id: 'manta', name: 'Manta', price: 65 },
  { id: 'orchid', name: 'Orchid', price: 90 },
  { id: 'wasp', name: 'Wasp', price: 120 },
  { id: 'aurora', name: 'Aurora', price: 160 },
];

function equipSkin(profile, id) {
  const skin = satelliteSkins.find(item => item.id === id);
  if (!skin) return false;
  if (!profile.ownedSkins.includes(id)) {
    if (profile.points < skin.price) return false;
    profile.points -= skin.price;
    profile.ownedSkins.push(id);
  }
  profile.skin = id;
  return true;
}

const planets = [
  { name: 'Earth', threshold: 0 },
  { name: 'Mars', threshold: 100 },
  { name: 'Venus', threshold: 250 },
  { name: 'Jupiter', threshold: 500 },
  { name: 'Saturn', threshold: 850 },
  { name: 'Neptune', threshold: 1300 },
];

// Indexed by unit: three turrets followed by three missile bays. Values are
// orbital pads counted clockwise from twelve o'clock.
const defaultPads = [0, 2, 4, 3, 5, 1];

function moveDefense(profile, unit, pad) {
  if (!Number.isInteger(unit) || unit < 0 || unit >= 6 ||
      !Number.isInteger(pad) || pad < 0 || pad >= 6) return false;
  const type = unit < 3 ? 'turret' : 'missile';
  if (unit % 3 >= profile.levels[type]) return false;
  const other = profile.pads.indexOf(pad);
  profile.pads[other] = profile.pads[unit];
  profile.pads[unit] = pad;
  return true;
}

function selectPlanet(profile, name) {
  const planet = planets.find(p => p.name === name);
  if (!planet || profile.lifetime < planet.threshold) return false;
  profile.planet = name;
  return true;
}

function bankPoints(profile, points) {
  const before = profile.lifetime;
  profile.points += points;
  profile.lifetime += points;
  return planets.filter(p => p.threshold > before && p.threshold <= profile.lifetime);
}

// The first shop saved only the balance and levels. These are the original
// tier costs, kept separate so future price changes won't rewrite old saves.
const legacyPrices = {
  cannon: [25, 55, 100], pulse: [45, 90, 150],
  fuel: [20, 45, 80], armor: [30, 60, 110],
  turret: [35, 75, 125], missile: [50, 105, 175],
};

function readProgress(raw) {
  const profile = { points: 0, lifetime: 0, planet: 'Earth', levels: {} };
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  if (Number.isSafeInteger(data?.points) && data.points >= 0) profile.points = data.points;
  for (const [id, item] of Object.entries(equipment)) {
    const level = data?.levels?.[id];
    profile.levels[id] = Number.isInteger(level) && level >= 0 && level <= item.prices.length ? level : 0;
  }
  if (Number.isSafeInteger(data?.lifetime) && data.lifetime >= profile.points) {
    profile.lifetime = data.lifetime;
  } else {
    profile.lifetime = profile.points;
    for (const [id, prices] of Object.entries(legacyPrices)) {
      for (const cost of prices.slice(0, profile.levels[id])) profile.lifetime += cost;
    }
  }
  selectPlanet(profile, data?.planet);
  const owned = Array.isArray(data?.ownedSkins) ? data.ownedSkins : [];
  profile.ownedSkins = satelliteSkins.filter(skin => !skin.price || owned.includes(skin.id)).map(skin => skin.id);
  profile.skin = profile.ownedSkins.includes(data?.skin) ? data.skin : 'classic';
  const pads = data?.pads;
  profile.pads = Array.isArray(pads) && pads.length === 6 && new Set(pads).size === 6 &&
    pads.every(n => Number.isInteger(n) && n >= 0 && n < 6) ? pads : [...defaultPads];
  return profile;
}

function purchase(profile, id) {
  const price = equipment[id]?.prices?.[profile.levels[id]];
  if (price === undefined || profile.points < price) return false;
  profile.points -= price;
  profile.levels[id]++;
  return true;
}

const TITAN_BONUS = 50;
function runPoints(run) {
  return run.cleared * 10 + run.diverted * 5 + run.strikes * 10 +
    (run.destroyed || 0) * 8 + (run.bosses || 0) * TITAN_BONUS;
}

function resupply(run) {
  run.fuel = Math.min(100, run.fuel + 32 + run.levels.fuel * 8);
  if (run.cleared % 3 === 0) {
    for (const id of ['cannon', 'pulse']) {
      run.ammo[id] = Math.min(run.ammo[id] + 1, run.levels[id]);
    }
  }
}

// Both weapons use the same velocity impulse as a manual nudge.
function weaponShots(id, rocks) {
  const threats = rocks.filter(d => d.alive && d.danger === 'red');
  if (!threats.length) return [];
  if (id === 'cannon') {
    const distance = d => Math.hypot(d.x, d.y);
    const d = threats.reduce((a, b) => distance(a) < distance(b) ? a : b);
    const scale = (d.x * d.vy - d.y * d.vx < 0 ? -1 : 1) * 100 / distance(d);
    return [{ d, x: -d.y * scale, y: d.x * scale }];
  }
  if (id === 'pulse') {
    return threats.map(d => {
      const scale = 110 / Math.hypot(d.x, d.y);
      return { d, x: d.x * scale, y: d.y * scale };
    });
  }
  return [];
}

if (typeof module !== 'undefined') {
  module.exports = { readProgress, purchase, runPoints, resupply, weaponShots, planets, selectPlanet, bankPoints, equipSkin };
}
