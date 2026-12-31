'use strict';
// Synthetic-only dynamics, numerical agreement, clock and render checks.
const assert = require('node:assert/strict');
const base = '../src/human_worldmodel/studio3d/assets/hwm_';
globalThis.HWMStudio = { AtlasData: {} };
for (const file of [
  'math',
  'body',
  'skin_model',
  'micro_mesh',
  'gas_mesh',
  'glucopyranose_data',
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'rollout',
  'replay',
  'rollout_world',
  'calibration_data',
  'calibration',
  'calibration_session',
  'tissue_signal',
  'sensor_gap_data',
  'tissue_gap',
  'tissue_mesh',
  'tissue_tip',
])
  require(base + file + '.js');
const {
  TissueSignal: T,
  TissueGap: G,
  TissueMesh: M,
  CalibrationSession: L,
  Dynamics: D,
  WorldRollout: W,
} = HWMStudio;
const approx = (a, b, eps = 1e-10) =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) < eps, [a, b].join(' != '));
for (const tau of [...T.limits, T.reference]) {
  const constant = T.signal(Array(361).fill(87.3), tau);
  assert.ok(constant.fluid.every((x) => x === 87.3));
  assert.ok(constant.rate.every((x) => x === 0));
  // Independent analytic responses under constant input and linear forcing.
  approx(T.advance(77, 177, 177, tau, tau), 177 - 100 / Math.E);
  for (const ramp of [-0.25, 0, 0.75]) {
    const ref = (i) => 100 + ramp * (i - tau * (1 - Math.exp(-i / tau)));
    const path = T.signal(
      Array.from({ length: 361 }, (_, i) => 100 + i * ramp),
      tau,
    );
    for (let i = 0; i <= 360; i++) approx(path.fluid[i], ref(i));
    for (const dt of [1e-6, 0.01, 1.6, 12.1, 60, 165]) {
      const start = 104,
        end = start + dt * ramp;
      const direct = T.advance(91, start, end, dt, tau);
      const n = 53;
      let v = 91;
      for (let j = 0; j < n; j++)
        v = T.advance(v, start + (ramp * dt * j) / n, start + (ramp * dt * (j + 1)) / n, dt / n, tau);
      approx(v, direct);
      assert.ok(v >= Math.min(91, start, end) && v <= Math.max(91, start, end));
    }
    approx(path.shift[300], 100 + (300 - tau) * ramp);
  }
}
for (const a of [[NaN], [1, -1], [], [9, Infinity]]) assert.throws(() => T.signal(a), RangeError);
for (const tau of [-1, 0, 7, 21, Infinity, NaN]) assert.throws(() => T.signal([31], tau), /tau/);
assert.throws(() => T.advance(1, 2, 3, 0, 5), /step/);
const source = D.plan({}, [D.makeEvent('meal', 0, { amount: 75 })], 360, 1380);
const original = JSON.stringify(source);
const { proxy, path } = T.trace(source, T.reference);
assert.equal(source.data.hr, proxy.data.hr);
assert.notEqual(source.data.glucose, proxy.data.glucose);
assert.equal(source.data.glucose.length, source.n + 1);
assert.ok(path.peak > path.top);
assert.ok(Math.max(...path.fluid) < Math.max(...path.blood));
assert.ok(path.rate[path.gain] > 0 && path.rate[path.loss] < 0);
assert.throws(() => T.sample(path, -1), /time/);
assert.throws(() => T.sample(path, 1.1), /time/);
assert.throws(() => T.sample(path, source.n + 1), /time/);
assert.equal(T.csv(path).trim().split('\r\n').length, source.n + 2);
for (const at of [1, 45, 120, 181, 300]) {
  const values = source.data.glucose.slice();
  values.fill(46, at);
  const alt = T.trace({ ...source, data: { ...source.data, glucose: values } }, T.reference);
  for (const key of ['fluid', 'blood', 'shift', 'rate'])
    assert.deepEqual(path[key].slice(0, at), alt.path[key].slice(0, at));
  const issue = L.simulated(proxy, at);
  assert.deepEqual(issue, L.simulated(alt.proxy, at));
  assert.deepEqual(L.compare(issue), L.compare(L.simulated(alt.proxy, at)));
  assert.notDeepEqual(L.outcomes(proxy, at), L.outcomes(alt.proxy, at));
}
const ko = T.request('피부 센서 초코파이 한 상자 먹고 30분 뒤 20분 걷기');
assert.equal(ko.tissue, true);
const full = T.scenario(ko.text, source);
assert.deepEqual(
  full.events.map((e) => [e.kind, e.at, e.duration]),
  [
    ['meal', 0, 20],
    ['walk', 50, 20],
  ],
);
assert.equal(full.events[0].amount, 300);
assert.equal(
  T.scenario(T.request('sensor lag: eat 75 g of carbs then walk 20 min').text, source).events[0].amount,
  75,
);
assert.equal(T.request('조직액 포도당').text, '');
assert.equal(T.request('피부 센서에서'), null);
assert.equal(T.request('skin'), null);
assert.throws(() => T.scenario('?', source), /sentence/);
assert.throws(() => T.scenario('x'.repeat(481), source), /sentence/);
const big = T.trace(full, 9.7);
const trace = L.simulated(big.proxy, 45);
assert.ok(L.compare(trace).point.length);
assert.throws(() => L.compare(trace, 'past', W.actions(big.proxy.events, 45)), /dose/);
assert.equal(original, JSON.stringify(source));
const blank = G.template();
assert.equal(blank.trim().split('\r\n').length, 97);
assert.throws(() => G.compare(blank), /few/);
const header = blank.split('\r\n')[0] + '\n';
for (const [rows, problem] of [
  ['0,101,87\n0,123,112', /order/],
  ['15,110,120', /order/],
  ['-10,87,90', /order/],
  ['-44640,91,95', /order/],
  ['0,110,1.1', /value/],
  ['0,601,110', /value/],
  ['0,4e1,103', /value/],
  ['0,<b>,110', /value/],
  ['0,120,111,id', /header/],
  ['0,120,111', /few/],
])
  assert.throws(() => G.compare(header + rows), problem);
assert.throws(() => G.compare('x'.repeat(G.maximum + 1)), /size/);
assert.throws(() => G.compare(blank, 0), /delay/);

const seen = new Set();
for (const mode of ['skin', 'tip', 'capillary', 'molecule']) {
  const store = {};
  for (const [step, phase, rate] of [
    [0, 0.08, 0],
    [1, 3, 0.7],
    [2, 12, -1],
  ]) {
    const view = { mode, peel: step === 1, anomer: step ? 'BGC' : 'GLC', solid: step === 2 };
    const items = M.layers(store, view, { phase, rate, fluid: 120 }, true);
    assert.ok(items.length > 0);
    for (const { mesh: m, pose } of items) {
      for (const key of ['center', 'right', 'up', 'front']) assert.ok(pose[key].every(Number.isFinite));
      for (const key of ['right', 'up', 'front']) approx(Math.hypot(...pose[key]), 1, 1e-5);
      assert.ok(pose.scale > 0);
      if (seen.has(m)) continue;
      seen.add(m);
      assert.equal(m.indices.length % 3, 0);
      assert.equal(m.positions.length, m.normals.length);
      assert.equal(m.values.length, m.normals.length);
      assert.ok(m.indices.length && m.indices.every((i) => i >= 0 && 3 * i < m.positions.length));
      for (const a of [m.positions, m.normals, m.values]) assert.ok(a.every(Number.isFinite));
    }
  }
}
assert.throws(() => M.sugar('unknown', false, true), /structure/);
// The new detail uses the same filament axis rescaled from mm to 10 µm.
const tip = HWMStudio.TissueTip;
for (const h of [0, 9.5, 18, 27, 34.25, 45]) {
  const center = M.probePoint(1);
  tip.axis(h).forEach((v, i) => approx(v, 100 * (M.probePoint(1 - h / 500)[i] - center[i])));
}
for (const low of [true, false]) {
  const cache = {};
  const inspect = (phase, peel = false) =>
    tip.layers(cache, { peel }, { fluid: 104, phase }, low);
  const still = inspect(0);
  const motion = inspect(1);
  const bare = inspect(0, true);
  assert.equal(bare.length + 1, still.length);
  assert.equal(still.filter((d) => d.fixed).length, 3);
  for (const [i, d] of still.entries()) {
    assert.equal(motion[i].mesh, d.mesh);
    if (d.fixed) assert.deepEqual(motion[i].pose, d.pose);
    else assert.notDeepEqual(motion[i].pose.center, d.pose.center);
  }
}
