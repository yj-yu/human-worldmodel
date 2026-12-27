'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig achilles_data achilles achilles_mesh reach_props reach_bind hand_data hand_signals hand_mesh reach_rig hand_body pedal_data pedal_model pedal_props pedal_rig muscle_oxygen_data muscle_oxygen muscle_oxygen_mesh dynamics'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;
const { MuscleOxygen: O, MuscleOxygenData: I, OxygenMesh: M, GaitRig: R, Dynamics: D } = S;
const { sub, norm } = R.skeleton;
const near = (x, y, tol = 1e-7) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
const stages = O.read(3);
assert.equal(stages.power, 2.5);
assert.deepEqual(
  stages.delta.map((x) => x[1]),
  [-16.117, 3.3, 6.383, -3.583],
);
assert.equal(stages.lactate[1], 2.05);
assert.equal(O.read(6).delta[1][3], 15);
assert.equal(O.read(6).lactate[3], 16);
assert.equal(O.read(5, true).lactate[1], 3.9);
for (let fixed of [false, true]) {
  for (let i = 0; i < 7; i++) {
    const row = I.cohorts[+fixed][i];
    for (let bin of [null, 0, 1, 2, 3, 4, 5]) {
      const q = O.read(i, fixed, bin);
      assert.deepEqual(
        q.delta,
        row.sites.map((s) => (bin == null ? s.delta : s.trace[bin])),
      );
      assert.equal(q.lactate, row.lactate);
      assert.equal(q.power, 1 + i / 2);
      assert.equal(q.start, bin == null ? 108 : bin * 30);
      assert.equal(q.end, bin == null ? 168 : (bin + 1) * 30);
      assert.ok(q.delta.every((d) => O.color(d[1]).every((v) => v >= 0 && v <= 1)));
    }
  }
}
for (const v of [-1, 1.1, 7, NaN, '2', Infinity]) {
  assert.throws(() => O.read(v), RangeError);
  assert.throws(() => O.read(0, true, v), RangeError);
}
for (const v of [-1, 101, NaN, Infinity]) assert.throws(() => O.pose(v), RangeError);
assert.throws(() => O.read(0, false, 6), RangeError);

// Read the same minute as the existing day solver, including step boundaries.
const events = [D.makeEvent('walk', 30, { duration: 30 })];
const day = { person: { mass: 71.92 }, events };
const r = O.ramp(day, 45, 3);
assert.equal(r.start, 60);
assert.equal(r.end, 72);
assert.equal(events.length, 1);
assert.deepEqual(
  r.steps.map((e) => e.amount),
  [71.92, 107.88, 143.84, 179.8],
);
const list = [...events, ...r.steps];
const { current } = D.compare(day.person, list, events);
assert.ok(current.data.hr[72] > current.data.hr[63]);
near(current.data.oxygen[72], 35.9396490342, 1e-6);
for (let i = 0; i <= 13; i++) {
  const a = O.workload(current, 60 + i);
  if (!i || i === 13) assert.equal(a, null);
  else {
    assert.equal(a.rpm, 90);
    const j = Math.floor((i - 1) / 3);
    assert.equal(a.index, j);
    near(a.power, O.read(j).power);
  }
}
const frozen = JSON.stringify(day);
assert.equal(O.ramp(day, 75, 1).start, 75);
assert.equal(O.ramp(day, 0, 4).error, 'ergometer');
assert.equal(O.ramp(day, 1429, 3).error, 'time');
assert.equal(O.ramp(day, 1428, 3).end, 1440);
assert.equal(O.ramp({ ...day, events: Array(13).fill(D.makeEvent('water', 20)) }, 0, 3).error, 'count');
assert.equal(O.ramp({ ...day, person: { mass: 49.9 } }, 0, 1).error, 'ergometer');
assert.equal(O.ramp({ ...day, person: { mass: 50 } }, 0, 6).steps.at(-1).amount, 200);
assert.equal(JSON.stringify(day), frozen);
for (const [mass, watts, index] of [
  [80, 50, null],
  [40, 200, null],
  [80, 100, 1],
  [71.92, 150, 2],
]) {
  const x = O.workload(
    { person: { mass }, events: [D.makeEvent('ergometer', 0, { duration: 3, amount: watts })] },
    1,
  );
  assert.equal(x.index, index);
}

const m = M.mesh(),
  lean = M.mesh(true),
  { byId } = S.Body.anatomy();
assert.equal(m.ranges.size, 149);
assert.equal(m.layer.count, 315453);
assert.ok(lean.layer.count < 40000);
assert.deepEqual([...lean.ranges.keys()], [...m.ranges.keys()]);
for (const model of [m, lean]) {
  const { vertices: v, weights: w, count } = model.layer;
  for (let i = 0, j = 0; i < count; i++, j += 8) {
    assert.equal(w[j + 4] + w[j + 5] + w[j + 6], 255);
    assert.ok(w[j] < 57 && w[j + 1] < 57 && w[j + 2] < 57);
  }
  const pose = O.pose(0);
  assert.throws(() => model.frame(pose, stages, 4, 'sites'), RangeError);
  assert.throws(() => model.frame(pose, stages, 2, 'bad'), RangeError);
  for (const mode of O.modes) {
    const f = model.frame(pose, stages, 2, mode);
    const { indices, triangles } = f.layer;
    assert.equal(indices.length, 3 * triangles);
    const visible = new Set();
    for (let i = 0; i < indices.length; i++) {
      const k = indices[i];
      assert.ok(k < count);
      visible.add(byId[v[12 * k + 10] & 4095].key);
    }
    for (const key of O.sites) assert.equal(visible.has(key), mode === 'sites' || mode === 'muscle');
    for (const key of visible) {
      const { id, layer } = model.ranges.get(key),
        p = byId[id];
      if (mode === 'bone') assert.equal(layer, 2);
      if (mode === 'muscle') assert.notEqual(layer, 7);
      if (mode === 'sites' && !O.sites.includes(key)) assert.equal(layer, 2);
      if (mode === 'blood') assert.ok(layer === 7 || (layer === 2 && p.group !== 'tendon'));
    }
    assert.equal(
      [...visible].some((k) => model.ranges.get(k).layer === 7),
      mode === 'blood',
    );
  }
}
// Each callout follows an actual vertex through a complete turn. The
// illustrative crank never changes a study value or the full rider's bones.
const raw = JSON.stringify(I),
  rest = m.layer.vertices,
  base = R.bind(m.layer);
let previous, rev;
for (let phase = 0; phase <= 100; phase += 5) {
  const whole = O.pose(phase),
    before = whole.bones.slice();
  const f = m.frame(whole, stages, 0, 'sites'),
    quick = lean.frame(whole, stages, 0, 'sites');
  assert.deepEqual(whole.bones, before);
  assert.equal(f.pose.props, null);
  assert.ok(whole.props);
  assert.equal(whole.phase, (phase + 50) % 100);
  if (phase === 0) rev = f.revision;
  else assert.equal(f.revision, rev);
  for (const [model, frame] of [
    [m, f],
    [lean, quick],
  ]) {
    const skin = R.deform(model.layer, frame.pose, 0, 0, model.layer.weights);
    for (const [i, key] of O.sites.entries()) {
      const { id, pin, n } = model.ranges.get(key);
      assert.equal(n, m.ranges.get(key).n);
      assert.equal(frame.tissues.codes[id], i + 1);
      assert.equal((frame.tissues.words[id >> 3] >>> ((id & 7) * 4)) & 15, i + 1);
      const actual = skin.vertices.subarray(12 * pin, 12 * pin + 3);
      near(norm(sub(f.pins[i], actual)), 0, 4e-8);
      near(norm(sub(frame.pins[i], model.anchor(key, whole))), 0);
      if (model === m)
        near(norm(sub(f.pins[i], R.attach(pin, base, whole, rest.subarray(pin * 12, pin * 12 + 3)))), 0);
      if (previous) assert.ok(norm(sub(previous[i], f.pins[i])) < 0.09);
    }
  }
  previous = f.pins;
}
assert.equal(JSON.stringify(I), raw);
assert.deepEqual(O.pose(0).bones, O.pose(100).bones);
assert.equal(m.frame(O.pose(25), O.read(1), 0, 'sites').revision, rev + 1);

// Guard the hip fold and kneecap against single-triangle spikes. The
// bounds below measure changes in rendered edge lengths, in metres.
const budgets = { FJ1418: 0.026, FJ1395: 0.02, FJ1442: 0.011, FJ1397: 0.008, FJ1439: 0.003 };
function length(v, i, j) {
  return Math.hypot(v[i] - v[j], v[i + 1] - v[j + 1], v[i + 2] - v[j + 2]);
}
for (const phase of [0, 5, 45, 95]) {
  const f = m.frame(O.pose(phase), stages, 0, 'muscle');
  const posed = R.deform(f.layer, f.pose, 0, 0, f.layer.weights).vertices;
  const idx = f.layer.indices;
  for (let t = 0; t < idx.length; t += 3) {
    const key = byId[rest[12 * idx[t] + 10] & 4095].key;
    if (!budgets[key]) continue;
    for (let j = 0; j < 3; j++) {
      const a = 12 * idx[t + j],
        b = 12 * idx[t + ((j + 1) % 3)];
      assert.ok(length(posed, a, b) - length(rest, a, b) < budgets[key], key);
    }
  }
}
