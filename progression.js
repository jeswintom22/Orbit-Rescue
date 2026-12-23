'use strict';

const equipment = {
  cannon: {
    name: 'Arc cannon', prices: [25, 55, 100],
    description: 'Push the closest threat sideways. Each level adds one shot.',
  },
  pulse: {
    name: 'Shockwave', prices: [45, 90, 150],
    description: 'Push all threats away from Earth. Each level adds one pulse.',
  },
  fuel: {
    name: 'Fuel scoop', prices: [20, 45, 80],
    description: 'Recover 8 extra fuel per wave for each level.',
  },
  armor: {
    name: 'Hull armor', prices: [30, 60, 110],
    description: 'Reduce impact damage by 10% per level.',
  },
};

function readProgress(raw) {
  const profile = { points: 0, levels: {} };
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  if (Number.isSafeInteger(data?.points) && data.points >= 0) profile.points = data.points;
  for (const [id, item] of Object.entries(equipment)) {
    const level = data?.levels?.[id];
    profile.levels[id] = Number.isInteger(level) && level >= 0 && level <= item.prices.length ? level : 0;
  }
  return profile;
}

function purchase(profile, id) {
  const price = equipment[id]?.prices?.[profile.levels[id]];
  if (price === undefined || profile.points < price) return false;
  profile.points -= price;
  profile.levels[id]++;
  return true;
}

function runPoints(run) {
  return run.cleared * 10 + run.diverted * 5 + run.strikes * 10;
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
  module.exports = { readProgress, purchase, runPoints, resupply, weaponShots };
}
