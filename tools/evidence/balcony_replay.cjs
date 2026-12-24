// Reproducible sensitivity calculation. Each origin uses only the
// preceding 24 hourly means to initialise the room. The current hour
// is a known boundary condition for the experiment.
'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'math',
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_outdoor',
  'home_day',
  'home_air',
  'home_particles',
])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + part + '.js');
const { HomeOutdoor: series, HomeParticles: P, HomeAir: A } = globalThis.HWMStudio;
const duration = 20,
  ventilation = 7;
const room = (opening, cadr = 0) => ({ opening, cadr, maxAch: 3 });
const cases = [room(100), room(65), room(100, 300)];
const settings = ['fresh', 'background', 'open'];
const groups = cases.map((c) => settings.map((initial) => ({ ...c, initial, differences: [], changed: 0 })));
let error = 0,
  starts = 0;
const next = (value, o, r) => {
  const a = P.rates(r);
  for (let i = 0; i < 60; i++) value = P.step(a, value, o, ventilation, ventilation).indoor;
  return value;
};
function precondition(levels, hour, start, initial) {
  if (initial === 'fresh') return start;
  const r = room(initial === 'open' ? 100 : 0);
  for (let j = hour - 24; j < hour; j++) start = next(start, levels[j], r);
  return start;
}
function compare(initial, outdoor, s) {
  const r = P.rates(s);
  let inside = initial,
    a = 0,
    b = 0;
  for (let i = 0; i < duration; i++) {
    const step = P.step(r, inside, outdoor, ventilation, ventilation);
    a += step.inspired;
    b += P.openAir(outdoor, ventilation, ventilation);
    inside = step.indoor;
  }
  // Closed-form independent check with the constants in ROOM_AIR.md.
  const q = 0.5 + (2.5 * s.opening) / 100;
  const k = q + 0.21 + s.cadr / (9.8 * 7.5 * 2.72);
  const u = (outdoor * (q - 0.08)) / k;
  const v = (k * duration) / 60;
  const mean = u + (initial - u) * (-Math.expm1(-v) / v);
  const difference = (ventilation * duration * (outdoor - mean)) / 1000;
  error = Math.max(
    error,
    Math.abs(b - a - difference),
    Math.abs(inside - (u + (initial - u) * Math.exp(-v))),
  );
  return b - a;
}
const dates = new Set();
for (const [day, { levels }] of Object.entries(series)) {
  assert.equal(levels.length, 48);
  assert.ok(levels.every((x) => Number.isFinite(x) && x >= 0));
  dates.add(day);
  for (let h = 24; h < 48; h++) {
    const startsAt = settings.map((mode) => precondition(levels, h, P.initial, mode));
    for (const group of groups) {
      const raw = compare(P.initial, levels[h], group[0]);
      for (const [i, arm] of group.entries()) {
        const dx = compare(startsAt[i], levels[h], arm);
        arm.differences.push(dx);
        arm.changed += Number(Math.sign(raw) !== Math.sign(dx));
      }
    }
    starts++;
  }
}
assert.equal(starts, 33 * 24);
assert.ok(error < 1e-9);
const rounded = (x) => Number(x.toFixed(6));
const summary = groups.flat().map(({ opening, cadr, initial, differences, changed }) => {
  const a = differences.slice().sort((x, y) => x - y),
    mid = a.length / 2;
  return {
    opening,
    cadr,
    initial,
    lowerOutside: a.filter((v) => v < 0).length,
    tie: a.filter((v) => v === 0).length,
    changed,
    median: rounded((a[mid - 1] + a[mid]) / 2),
    min: rounded(a[0]),
    max: rounded(a.at(-1)),
  };
});
console.log(
  JSON.stringify(
    {
      days: dates.size,
      hours: starts,
      duration,
      ventilation,
      initial: rounded(P.initial),
      checks: summary.length * starts,
      errorBelow: 1e-9,
      summary,
    },
    null,
    2,
  ),
);
