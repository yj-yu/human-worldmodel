// Post-hoc check of a single family. Do not change the frozen scores.
'use strict';
const assert = require('node:assert/strict');
const probe = require('./daytime_probe.cjs');
const low = 'gibbs_lo',
  high = 'gibbs_hi';
const durations = [15, 30, 45];
function parts(x, high, low = 0) {
  let sum = 0;
  for (let i = low; i <= high; i++) sum += (i === low || i === high ? 0.5 : 1) * (x[i] - x[0]);
  return sum;
}
// For linear clearance, each RK4 interval contracts the initial excess
// by R and adds a non-negative term u[m] from release within the step.
// The measured insulin area is a weighted sum of these terms.
const k = 0.12;
const R = 1 - k + (k * k) / 2 - k ** 3 / 6 + k ** 4 / 24;
function trace(i, total) {
  const u = Array.from(i.slice(1), (v, m) => v - i[0] - R * (i[m] - i[0]));
  assert(u.every((v) => v >= 0));
  const sum = (x) => x.reduce((a, b) => a + b, 0);
  const weight = (j) => (1 - R ** j) / (1 - R) + 0.5 * R ** j;
  const area = sum(u.map((v, m) => v * weight(u.length - m - 1)));
  assert(Math.abs(area - parts(i, u.length)) < 1e-8);
  return {
    ratio: sum(u) / total,
    tail: durations.map((m) => sum(u.slice(-m)) / sum(u)),
    weight: area / sum(u),
    identity: Math.abs(area - parts(i, u.length)),
  };
}
function shape(D, menu, minutes, at, b) {
  const run = D.plan({}, [D.makeEvent('meal', 0, menu)], minutes, at);
  const { glucose: g, insulin: i } = run.data;
  const { terms } = D.metabolism(run);
  assert(g.every((val) => val >= g[0]));
  const total = parts(g, minutes),
    insulin = parts(i, minutes);
  assert(total > 0 && insulin > 0);
  // Discrete balance is exact to roundoff at the four internal stages.
  const released = terms.release.reduce((s, v) => s + v, 0);
  const cleared = -terms.decay.reduce((s, v) => s + v, 0);
  const delta = i[minutes] - i[0];
  assert(Math.abs(released - cleared - delta) < 1e-8);
  // Compare the finite-horizon continuous identity evaluated on a
  // one-minute trapezoid against the solver's one-minute insulin AUC.
  let input = 0;
  for (let t = 0; t <= minutes; t++) {
    const mod = 1 + b * Math.cos((2 * Math.PI * (at + t - 570)) / 1440);
    const kernel = -Math.expm1(-0.12 * (minutes - t));
    input += (t === 0 || t === minutes ? 0.5 : 1) * (g[t] - g[0]) * mod * kernel;
  }
  return {
    total,
    insulin,
    discrete: trace(i, total),
    tail: durations.map((m) => parts(g, minutes, minutes - m) / total),
    peak: g.indexOf(Math.max(...g)),
    peakInsulin: i.indexOf(Math.max(...i)),
    stages: Math.abs(released - cleared - delta),
    relative: Math.abs(((0.14 / 0.12) * input) / insulin - 1),
    glucose: Array.from(g),
    hormone: Array.from(i),
  };
}
function generate() {
  const { arms, scores, menus } = probe.calculate();
  const indices = arms.map((a) => a[0]);
  for (const row of scores) {
    delete row.variants;
    const D = probe.solver(row.action, row.release);
    row.replays = [];
    for (const key of [low, high]) {
      const arm = arms[indices.indexOf(key)];
      const menu = { ...menus[arm[7]], gi: key === low ? 0.37 : 0.73 };
      row.replays.push({
        two: probe.proxy(D, arm, { minutes: 120 }),
        gi: probe.proxy(D, arm, { menu }),
        both: probe.proxy(D, arm, { menu, minutes: 120 }),
      });
      if (key === low) {
        row.details = arm.slice(2, 4).map((at) => shape(D, menu, 120, at, row.release));
        for (const [idx, v] of row.details.entries()) {
          assert(Math.abs(v.total - row.replays[0].both[idx][0]) < 1e-7);
          assert(Math.abs(v.insulin - row.replays[0].both[idx][1]) < 1e-7);
          if (row.action !== 0.22 || row.release !== 0) {
            delete v.glucose;
            delete v.hormone;
          }
        }
      }
    }
  }
  return { arms, scores, durations, R, keys: [low, high] };
}
if (require.main === module) process.stdout.write(JSON.stringify(generate()) + '\n');
