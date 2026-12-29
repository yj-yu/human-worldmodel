'use strict';
for (const m of 'math atlas_data atlas_details skin_model atlas_renderer urinary_data food_data foods dynamics urinary urinary_render body jet_clock jet_trigone jet_path jet_mesh jet_render specimen oral_label jet_allocation jet_trace jet_sources jet_twin'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + m + '.js');
const S = global.HWMStudio,
  { Urinary: U, JetTwin: T, JetRender: R, Dynamics: D } = S;

const assert = require('node:assert/strict');
const near = (a, b, eps = 2e-8) => assert(Math.abs(a - b) < eps, a + ' ≠ ' + b);
const e = D.makeEvent;
function run(events, config) {
  const d = D.plan(
    { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7, renal: D.kidney() },
    events,
    181,
  );
  const audit = D.metabolism(d);
  return S.JetTrace.create(d, S.Jets.create(audit.renal, config), { audit, exchange: 2.1 });
}
const meal = e('meal', 0, { amount: 75, gi: 0.65, duration: 20 });
const schedule = [
  meal,
  e('void', 36, { amount: 40 }),
  e('void', 97, { amount: 70 }),
  e('void', 140, { amount: 45 }),
  e('void', 172),
];
let comparisons = 0;
function same(actual, expected) {
  for (const key of ['ml', 'marked', 'mg', 'mgDl', 'markedDl', 'share']) {
    const a = actual[key],
      b = expected[key];
    if (a == null || b == null) assert.equal(a, b, key);
    else near(a, b);
  }
  comparisons++;
}
// Direct numerical check: insert a real withdrawal, solve the entire day
// and compare all compartment values at multiple times on BOTH sides of
// the event. Coincident voids are composed, not added as percentages.
for (const config of [undefined, { mode: 'fill', left: 39.7, right: 81.4, phaseL: 50.6, share: 62 }]) {
  const trace = run(schedule, config);
  const pin = trace.at(10411.24),
    book = S.JetSources.sheet(trace, pin);
  for (const [at, percent] of [
    [0, 30],
    [36, 50],
    [78, 75],
    [116, 100],
    [140, 100],
    [172, 70],
  ]) {
    const gate = S.JetSources.earlier(trace, pin, book, at * 60);
    const prev = schedule.find((x) => x.kind === 'void' && x.at === at);
    const amount = prev ? prev.amount + ((100 - prev.amount) * percent) / 100 : percent;
    const direct = run(
      [...schedule.filter((x) => x !== prev), e('void', at, { amount })].sort((a, b) => a.at - b.at),
      config,
    );
    const exact = trace.at(at * 60, true);
    same(T.compare(trace.plan, exact, gate, percent, true).changed, exact.bladder);
    assert.equal(T.compare(trace.plan, exact, gate, percent, true).applied, false);
    for (const t of [
      0,
      204.1,
      2159.999,
      2160,
      2160.001,
      4801.7,
      5820,
      6640,
      8399.9,
      8400,
      9881.99,
      10320,
      10766,
      at * 60,
      at * 60 + 0.32,
    ]) {
      for (const after of [true, false]) {
        const q = trace.at(t, after),
          { live, changed, applied } = T.compare(trace.plan, q, gate, percent);
        same(live, q.bladder);
        same(T.compare(trace.plan, q, gate, 0).changed, q.bladder);
        const post = after || (t === at * 60 && !prev);
        same(changed, direct.at(t, post).bladder);
        assert.equal(applied, t > at * 60 || (t === at * 60 && post));
        if (t === 8400 && !after && t > gate.u) {
          const cup = trace.at(t);
          const partial = S.JetSources.earlier(trace, cup, S.JetSources.sheet(trace, cup), gate.u).at(
            percent,
          );
          near(changed.marked * 0.45, partial.marked);
          near(changed.ml * 0.45, partial.ml);
        }
      }
    }
  }
}
assert(comparisons > 1000);
// Both views project any common landmark onto the same pixels regardless
// of bladder size. Material detail may alter normals, never the mesh.
const trace = run([meal, e('void', 140)]),
  plan = trace.plan;
const q = trace.at(8400),
  frame = { trace, plan, q, pin: q, after: false };
const gate = S.JetSources.earlier(trace, q, S.JetSources.sheet(trace, q), 4800);
for (const bad of [NaN, -1, 100.01, Infinity]) assert.throws(() => T.compare(plan, q, gate, bad), RangeError);
const pair = T.compare(plan, q, gate, 100);
near(pair.live.ml, 212);
near(pair.changed.ml, 48);
const view = {
  ...R.home('outlet'),
  match: T.sample(pair, frame, gate),
  yaw: -0.81,
  pitch: 0.48,
  zoom: 1.6,
  x: 7.5,
  y: -5,
};
const cameras = [];
for (const side of [pair.live, pair.changed]) {
  const key = {},
    scene = T.build(frame, side, key, true);
  const raw = S.JetMesh.create(plan, q.frame, { tag: trace.tag, volume: side.ml, bindingKey: key });
  const wall = raw.layers('outlet').find((a) => a.kind === 6);
  const lit = scene.layers().find((a) => a.kind === 6);
  assert.deepEqual(wall.xyz, lit.xyz);
  assert.deepEqual(wall.faces, lit.faces);
  assert.notDeepEqual(wall.normal, lit.normal);
  assert.equal(wall.tint, undefined);
  assert.equal(lit.tint.length, 3);
  assert(lit.light.every((x) => Number.isFinite(x) && x >= 0));
  for (let i = 0; i < lit.normal.length; i += 3) near(Math.hypot(...lit.normal.subarray(i, i + 3)), 1, 1e-6);
  const shape = scene.state;
  near(shape.volume, side.ml);
  near(U.measure(U.shell(U.reference(), shape, true), U.reference().faces).volume, side.ml);
  near(U.reference().original.volume * shape.scale.reduce((a, b) => a * b) * shape.inner ** 3, side.ml);
  cameras.push(R.camera(scene, 509, 337, view));
}
for (const p of [[0.3, 915, 10], [22, 839, 7], U.reference().center])
  assert.deepEqual(cameras[0].project(p), cameras[1].project(p));
