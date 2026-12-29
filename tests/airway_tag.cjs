'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer dynamics breath_data lung_model gas_data gas_transit gas_model airway_data airway_routes airway_tag tidal_cycle airway_joint airway_travel airway_probe airway_flow expiration_scene'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  R = S.AirwayRoutes,
  L = S.Lung,
  G = S.Gas;
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const plan = D.plan(person, [
  D.makeEvent('meal'),
  D.makeEvent('walk', 30, { amount: 5.5 }),
  D.makeEvent('run', 80, { amount: 9, duration: 25 }),
]);
const A = S.AirwayTag,
  T = S.TidalCycle;
const near = (x, y, eps = 1e-8) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
const before = JSON.stringify(plan.data);
const net = A.central();
assert.equal(net.routes.length, 91);
assert.equal(net.tree.nodes.length, 2010);
const storage = net.tree.nodes.slice(1).reduce((q, b) => {
  const a = net.tree.nodes[b.up];
  const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return q + (Math.PI * length * (a.r * a.r + a.r * b.r + b.r * b.r)) / 3000;
}, 0);
near(storage, 132.3096450247);
near(storage, net.volume);
const volumes = net.routes.map((k) => k.cost);
assert.ok(Math.min(...volumes) > 67 && Math.max(...volumes) < 266);
for (const r of [0.2, 1, 2, 3, 10, 11.25])
  for (const b of [0.2, 1, 1.99999999, 2, 5, 10, 11.25]) {
    for (let i = 0; i <= 30; i++) {
      const f = i / 30;
      near(R.fill(r, b, R.advance(r, b, f)), f, 1e-12);
      near(R.advance(r, b, R.fill(r, b, f)), f, 1e-12);
    }
  }
// Independent FIFO/LIFO parcel accounting. Equal 1 mL cells on each
// equivalent path. Mix only the store, never the conducting tube.
function boxes(n, vt, lo, hi, pool) {
  const cells = Array(n).fill(0);
  let distal = 0,
    expelled = 0;
  return (v, inhaling) => {
    if (inhaling) {
      cells.unshift(v > lo && v <= hi ? 1 : 0);
      distal += cells.pop();
    } else {
      const take = distal / (pool + v + 1);
      distal -= take;
      cells.push(take);
      expelled += cells.shift();
    }
    return [cells.reduce((q, k) => q + k, 0), distal, expelled];
  };
}
// Equivalent costs 26 and 74 mL, including 10 shared mL. Each
// parcel of the inflow splits in the ratio 1:3.
const root = { id: 0, up: -1, cost: 0, weight: 1, r: 2 };
const common = { id: 1, up: 0, cost: 0.01, weight: 1, r: 2 };
const left = { id: 2, up: 1, cost: 0.026, weight: 0.25, lobe: 0, r: 2 };
const right = { id: 3, up: 1, cost: 0.074, weight: 0.75, lobe: 3, r: 2 };
const toy = A.network({
  nodes: [root, common, left, right],
  paths: [
    { tip: left, ids: [0, 1, 2] },
    { tip: right, ids: [0, 1, 3] },
  ],
});
for (const capacity of [50, 100, 150])
  for (const pool of [0, 50, 3000])
    for (const [start, end] of [
      [0, 100],
      [0, 20],
      [25, 75],
      [96, 100],
    ]) {
      const model = A.prepare(toy, 100, { start, end, pool, capacity });
      const l = boxes((26 * capacity) / 100, 100, start, end, pool),
        r = boxes((74 * capacity) / 100, 100, start, end, pool);
      near(model.capacity, ((10 + 16 * 0.25 + 64 * 0.75) * capacity) / 100);
      for (let i = 1; i <= 200; i++) {
        const inh = i <= 100,
          v = inh ? i : 200 - i;
        const a = l(v, inh),
          b = r(v, inh),
          state = model.at(v, inh);
        ['central', 'distal', 'out'].forEach((k, j) => near(state[k], 0.25 * a[j] + 0.75 * b[j]));
        near(state.residual, 0);
        near(state.section(1, 1), 0.25 * state.section(2, 0) + 0.75 * state.section(3, 0));
      }
    }
const conditions = [
  {},
  { start: 0, end: 20 },
  { start: 80, end: 100 },
  { start: 13, end: 45, pool: 0, capacity: 150 },
  { pool: 4700, capacity: 50 },
];
let err = 0,
  checks = 0;
for (const tidal of [30, 70, 132.30964, 200, 500, 1780, 3400])
  for (const o of conditions) {
    const prep = A.prepare(net, tidal, o);
    const turn = prep.at(tidal, true);
    near(turn.put, prep.dose);
    near(turn.central, prep.at(tidal, false).central);
    for (let i = 0; i <= 200; i++) {
      const rising = i < 100;
      const v = tidal * (1 - Math.abs(i / 100 - 1));
      const a = prep.at(v, rising);
      err = Math.max(err, Math.abs(a.residual));
      checks++;
      near(a.residual, 0);
      assert.ok(a.inlet >= 0 && a.inlet <= 1);
      for (const k of ['central', 'distal', 'out']) {
        near(
          a.byLobe.reduce((s, l) => s + l[k], 0),
          a[k],
        );
        assert.ok(a[k] >= -1e-9);
      }
      for (const [j, lobe] of a.byLobe.entries())
        near(lobe.central + lobe.distal + lobe.out, net.tree.cal.shares[j] * a.put);
      if (rising) near(a.out, 0);
    }
  }
for (const item of [
  { end: 0 },
  { start: 150 },
  { end: NaN },
  { start: 25, end: 5 },
  { start: 110, end: 120 },
  { capacity: 0 },
  { pool: -1 },
  { pool: Infinity },
])
  assert.throws(() => A.options(item), RangeError);
assert.throws(() => A.prepare(net, 0, {}), RangeError);
assert.throws(() => A.prepare(net, 50, {}).at(51, true), RangeError);

for (const minute of [0, 20, 45, 100, 200]) {
  const series = T.create(plan, minute, 0);
  const { current, prior, seconds } = series;
  near(current.gas.tidal, plan.data.tidal[minute]);
  near(current.gas.ve, plan.data.ventilation[minute]);
  near(current.gas.rr, plan.data.breaths[minute]);
  near(prior.breath.depth, 500);
  let v = 0,
    out = 0;
  for (let i = 0; i <= 1000; i++) {
    const phase = i / 1000,
      t = phase * seconds;
    const frame = S.ExpirationScene.frame(series, t);
    const { sample: a, prior: b } = frame;
    near(a.seconds, t);
    near(b.seconds, phase * prior.breath.seconds);
    near(frame.volume, S.Lung.sample(current.breath, phase).volume);
    near(1000 * a.volume, frame.volume);
    near(a.flow * 1000, G.at(current.gas, phase).rate);
    near(a.transport.progress, -a.volume);
    near(a.transport.speed, -a.flow);
    near(a.tag.residual, 0);
    if (a.flow > 0) v += a.flow * seconds;
    else out -= a.flow * seconds;
  }
  near(v, current.gas.tidal, 0.015);
  near(out, current.gas.tidal, 0.015);
  assert.throws(() => series.frame(-1), RangeError);
  assert.throws(() => series.frame(seconds + 0.001), RangeError);
}
assert.equal(T.peak(plan), Array.from(plan.data.ventilation).indexOf(Math.max(...plan.data.ventilation)));
const first = T.create(plan, 0, 45, { start: 0, end: 20 }),
  last = T.create(plan, 0, 45, { start: 80, end: 100 });
near(first.current.at(1).tag.out, 14.707614, 0.000001);
near(last.current.at(1).tag.out, 96.626217, 0.000001);
near(first.current.at(0.41).tag.distal, 100);
near(last.current.at(0.41).tag.distal, 4.05966, 0.000001);
const exaggerated = {
  ...plan,
  data: { ...plan.data, ventilation: Float64Array.from(plan.data.ventilation, () => 70) },
};
const heavy = T.create(exaggerated, 0, 0);
near(heavy.current.breath.depth, 5000);
const max = heavy.frame(heavy.seconds * 0.41);
near(max.volume, 3000);
near(max.sample.tag.put, 5000);
near(max.sample.volume, 5);
assert.ok(max.clipped);
assert.equal(before, JSON.stringify(plan.data));

// The signed rate is inward-positive. The route coordinate decreases
// towards the inlet on exhalation. The same parcel retraces its position.
const series = T.create(plan, 0, 45);
const a = series.current.at(0.41 * 0.5);
const b = series.current.at(1 - 0.59 * 0.5);
const graph = S.AirwayTravel.graph(net.tree);
const route = graph.choose();
const nearMid = S.AirwayTravel.camera(route, 80.5, S.AirwayTravel.stretch(net.tree.cal, 250));
const dots = S.AirwayFlow.spray(graph);
function samplePoints(x) {
  const values = [];
  R.markers(
    net.tree,
    x.volume,
    -1,
    (path, d, point, i) => {
      const n = net.tree.nodes;
      const u = n[point.a],
        v = n[point.b],
        t = point.t;
      near(u.cost + (v.cost - u.cost) * R.fill(u.r, v.r, t), d);
      values.push([i, u.id, v.id, t]);
    },
    x.transport,
  );
  return values;
}
const incoming = samplePoints(a),
  outgoing = samplePoints(b);
assert.ok(incoming.length > 180);
assert.equal(incoming.length, outgoing.length);
for (let i = 0; i < incoming.length; i++) for (let j = 0; j < 4; j++) near(incoming[i][j], outgoing[i][j]);
assert.ok(a.flow > 0 && b.flow < 0);
const warm = dots.create(nearMid, a, 500, 350, 265);
assert.ok(warm.some((v, i) => i % 5 === 4 && v < 0));
const cold = dots.create(nearMid, series.current.at(0), 500, 350, 265);
assert.ok(cold.length > 0 && !cold.some((v, i) => i % 5 === 4 && v < 0));
const plane = { width: 1, height: 1, depth: [0.4] };
const rgb = () => new Uint8ClampedArray([0, 0, 0, 255]);
const layer = rgb();
S.AirwayFlow.composite(plane, layer, [0.5, 0.5, 3, 1, -1]);
assert.deepEqual(layer, rgb());
S.AirwayFlow.composite(plane, layer, [0.5, 0.5, 2, 1, -1]);
assert.deepEqual([...layer], [255, 231, 120, 255]);
const sample = series.current.at(0.12);
const focus = nearMid.at.edge;
const inside = series.station({ sample, focus, inside: { cam: nearMid } });
const outside = series.station({ sample, focus, station: { t: nearMid.at.t } });
assert.deepEqual(inside, outside);
near(inside.flow, sample.flow * net.tree.nodes[focus.id].weight);
console.log('Passive tag verified', net.routes.length, 'paths', checks, 'states, max residual mL', err);
