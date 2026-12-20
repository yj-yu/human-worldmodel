// Frozen Python–JS parity, conservation, contact geometry and the world clock.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
for (const name of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'world_data',
  'body',
  'gait_rig',
  'gait_data',
  'gait_timing',
  'walkway',
  'walkway_motion',
  'reach_weights',
  'reach',
  'reach_props',
  'reach_bind',
  'reach_rig',
  'dynamics',
  'run_data',
  'run_model',
  'run_rig',
  'session',
  'run_trial',
  'world_stride',
]) {
  require(path.join(assets, 'hwm_' + name + '.js'));
}
const {
  Body,
  RunModel: M,
  RunRig: T,
  GaitRig: R,
  ReachRig: A,
  Dynamics: D,
  WorldStride: W,
} = globalThis.HWMStudio;
const { sub, norm, dot, unit } = R.skeleton;
const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const drift = [
  [2, -2, -4, 2, 3, 4],
  [1, 2, 3, 5, 6, 7],
  [-2, -2, 0, 3, 0, -1],
];
const input = M.predict(12.6).baseline.map((row, j) => row.map((v, k) => v + drift[j][k]));
const q = M.predict(12.6, input);
for (const [j, v] of [10.83337511, 91.18815587, -13.59339983].entries()) near(q.prior[j][60], v);
for (const [j, v] of [9.01503591, 91.28499683, -14.5293092].entries()) near(q.conditional[j][60], v);
assert.deepEqual(M.predict(12.6, q.baseline).conditional, q.prior);
for (const invalid of [
  false,
  {},
  [input[0], input[1]],
  Array(3).fill(Array(7).fill(0)),
  Array(3).fill(Array(6).fill(NaN)),
  Array(3).fill(Array(6).fill(190)),
]) {
  assert.throws(() => T.group(12.6, 0, invalid), /jointObservation/);
}
assert.throws(() => q.force(NaN), /runPhase/);
assert.deepEqual(q.force(60), q.force(-40));
assert.equal(q.force(60).side, 'L');
assert.equal(q.force(10).side, 'R');

for (const speed of [6, 9, 12.6, 14.7, 16.2, 20]) {
  for (const wind of [-12.5, 0, 12.5]) {
    const sample = M.predict(speed, null, wind);
    assert.equal(sample.limited, speed < 9 || speed > 16.2);
    let sum = 0,
      ap = 0,
      flight = 0;
    const count = 12000;
    for (let i = 0; i < count; i++) {
      const f = sample.force((i * 100) / count);
      assert.ok(f.vertical >= 0 && f.vertical < 4);
      if (!f.side) {
        near(f.vertical, 0);
        near(f.forward, 0);
        flight++;
      }
      sum += f.vertical;
      ap += f.forward;
    }
    near(sum / count, 1, 1e-6);
    near(ap / count, 0, 1e-6);
    near(flight / count, 1 - 2 * sample.duty, 2 / count);
    const dt = (120 / sample.cadence) * 0.04;
    near(sample.force(46).rise - sample.force(42).rise, -9.80665 * dt);
    near(sample.force(50 - 1e-7).height, 0);
    near(sample.force(50 - 1e-7).rise, sample.force(50).rise);
  }
}

const schedule = D.plan({}, [
  D.makeEvent('walk', 0, { amount: 4, duration: 3 }),
  D.makeEvent('run', 3, { amount: 12.6, duration: 6 }),
  D.makeEvent('wind', 5, { amount: 6, duration: 3 }),
  D.makeEvent('run', 9, { amount: 13, grade: 2, duration: 4 }),
]);
assert.equal(W.sample(schedule, 3).speed, 4);
assert.equal(W.sample(schedule, 4).speed, 12.6);
for (let t = 4; t <= 9; t++) {
  const sample = W.sample(schedule, t);
  assert.ok(sample.group.running);
  assert.equal(sample.group.model.wind, t > 5 && t <= 8 ? 6 : 0);
  near(sample.cadence, sample.group.model.cadence);
  near(W.advance(0, sample, 60 / sample.cadence), 50);
}
assert.equal(W.sample(schedule, 10), null);
assert.equal(W.sample(schedule, 13), null);
assert.equal(W.sample(schedule, 14), null);
assert.equal(W.sample(schedule, 5).group, W.sample(schedule, 9).group);

function sole(frame, side, point) {
  const i = side === 0 ? 5 : 11;
  return R.point(R.blend(frame.bones[i], frame.bones[i + 1], point.toe), point.p);
}
const skin = Body.anatomy().layers[0],
  small = Body.anatomy(true).layers[0];
for (const layer of [skin, small]) {
  const w = A.bind(layer, true);
  for (let i = 0; i < w.length; i += 8) {
    assert.equal(w[i + 4] + w[i + 5] + w[i + 6], 255);
    assert.ok(Math.max(w[i], w[i + 1], w[i + 2]) < A.joints);
  }
}
for (const group of [T.group(9), T.group(12.6), T.group(16.2), T.group(12.6, -5, input)]) {
  const { cadence, stance } = group.motion;
  const frames = R.compile(group);
  assert.deepEqual(R.frame(group, 0), R.frame(group, 100));
  for (const side of [0, 1]) {
    let error = 0;
    for (let i = 0; i < 100; i++) {
      const t = (i + 50 * side) % 100;
      const a = frames[t],
        b = frames[(t + 1) % 100];
      const { hip, knee, ankle, contact } = a.markers[side];
      const thigh = sub(knee, hip),
        lower = sub(ankle, knee);
      near(norm(thigh), norm(sub(R.lengths.hip, R.lengths.knee)));
      near(norm(lower), norm(sub(R.lengths.knee, R.lengths.ankle)));
      const flex = (Math.acos(dot(unit(thigh), unit(lower))) * 180) / Math.PI;
      assert.ok(flex > 6 && flex < 138);
      error += Math.abs(flex - group.model.conditional[1][i]);
      assert.ok(norm(sub(ankle, b.markers[side].ankle)) < 0.035);
      assert.ok(norm(sub(knee, b.markers[side].knee)) < 0.03);
      if (i < Math.round(stance)) {
        near(contact[1], 0);
        const displacement = [a.feet[side], b.feet[side]].map((p) => sub(sole(b, side, p), sole(a, side, p)));
        near(0.5 * (displacement[0][2] + displacement[1][2]), -R.displayStride(group) / 100);
        near(0.5 * (displacement[0][0] + displacement[1][0]), 0);
      }
    }
    // Segment direction residuals, not the study's clinical targets.
    assert.ok(error / 100 < 8);
  }
  for (let t = 0; t < 100; t += 0.5) {
    const a = W.makePose({ group, cadence }, t);
    assert.equal(a.activity, false);
    assert.ok(a.signal.every((x) => x === -1));
    const f = A.walk(a);
    assert.ok(f.bones.every(Number.isFinite));
    const layer = t % 5 === 0 ? skin : small;
    const out = A.deform(layer, f).vertices;
    let low = Infinity;
    for (let i = 1; i < out.length; i += 12) low = Math.min(low, out[i]);
    assert.ok(low > -0.00016);
    if (f.markers.some((m) => m.stance)) assert.ok(low < 0.003);
    if (t === 44) assert.ok(low > 0.004);
  }
}
// No stretched triangle connecting two moving limbs at either resolution.
const dist = (v, a, b) =>
  Math.hypot(v[a * 12] - v[b * 12], v[a * 12 + 1] - v[b * 12 + 1], v[a * 12 + 2] - v[b * 12 + 2]);
for (const layer of [skin, small]) {
  const ids = layer.indices,
    v = layer.vertices;
  for (const t of [0, 10, 23, 35, 48, 55, 72, 80, 95]) {
    const out = A.deform(layer, A.walk(R.frame(T.group(16.2), t))).vertices;
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i],
        b = ids[i % 3 === 2 ? i - 2 : i + 1];
      assert.ok(dist(out, a, b) <= 2 * dist(v, a, b) + 0.004);
    }
  }
}

// The importer sees exactly six early bins. Never accept a future target
// or use a downloaded file as a script, source of code or schedule.
const F = globalThis.HWMStudio.RunTrial,
  template = F.template(input);
const copy = F.read(template);
for (let j = 0; j < 3; j++) for (let k = 0; k < 6; k++) near(copy[j][k], input[j][k], 1e-6);
for (const bad of [
  template.replace('0,', '10,'),
  template + '30,0,0,0',
  template.slice(0, 40),
  template.replace('0,', '0,=1+1,'),
  template.replace(/^0,[^,]+,/m, '0,999,'),
  'x'.repeat(17000),
])
  assert.throws(() => F.read(bad));
const output = F.csv(T.group(12.6, 0, input), input)
  .trim()
  .split('\r\n');
assert.equal(output.length, 101);
assert.equal(output.filter((r) => r.split(',')[10] !== '').length, 7);
const original = D.plan({}, [
  D.makeEvent('meal', 1),
  D.makeEvent('walk', 4, { duration: 18, amount: 4 }),
  D.makeEvent('wind', 5, { duration: 9, amount: 4 }),
  D.makeEvent('water', 11),
  D.makeEvent('run', 24, { duration: 8, amount: 12 }),
]);
const state = { result: { current: original }, minute: 8 };
assert.equal(F.windowFor(original, 8).max, 16);
assert.throws(() => F.branch(state, 12.6, 17), /window/);
assert.throws(() => F.branch({ ...state, minute: 24 }, 12, 1), /unchanged/);
const trial = F.branch(state, 12.6, 8);
assert.equal(trial.tick, 16);
assert.equal(trial.preview.at, 8);
const after = trial.preview.after;
for (const k of Object.keys(D.metrics)) assert.deepEqual(after.data[k].slice(0, 8), original.data[k].slice(0, 8));
assert.equal(W.sample(after, 8).speed, 4);
assert.equal(W.sample(after, 9).speed, 12.6);
assert.equal(W.sample(after, 9).group.model.wind, 4);
assert.equal(W.sample(after, 16).group.model.wind, 0);
assert.equal(W.sample(after, 17).speed, 4);
assert.equal(W.sample(after, 25).speed, 12);
assert.deepEqual(
  after.events.filter((e) => !D.events[e.kind].exercise),
  original.events.filter((e) => !D.events[e.kind].exercise),
);
assert.equal(original.events.length, 5);
