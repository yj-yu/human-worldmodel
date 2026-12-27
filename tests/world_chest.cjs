'use strict';
// The full torso has its own fitted, closed lobe surfaces. Check the
// actual triangle stream independently of the chest readouts.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  Body: B,
  BodyTract: K,
  Thorax: T,
  ChestView: V,
  Lung: L,
  Sections: Z,
  Urinary: U,
  Dynamics: D,
  GaitRig: G,
} = globalThis.HWMStudio;
const anatomy = B.anatomy();
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);
assert.equal(T.reference().lobes.length, 5);
for (const coarse of [false, true]) {
  const original = B.anatomy(coarse).layers;
  const raw = original[5].vertices.slice();
  const layers = T.layers(K.layers(original));
  for (const [i, fn] of [
    [1, (p) => p.key === 'FJ3131'],
    [5, (p) => ['airway', 'bronchi'].includes(p.group)],
  ]) {
    const { indices: f, vertices: v, vent } = layers[i];
    assert.ok(vent.limit > 0 && vent.limit < f.length);
    for (let k = 0; k < f.length; k += 3) {
      const part = anatomy.byId[v[f[k] * 12 + 10] & 4095];
      assert.equal(fn(part), k < vent.limit);
    }
  }
  const l = layers[5];
  const f = l.indices.subarray(l.vent.limit);
  let air0;
  for (const target of [0, 1, 120.75, 500, 936, 1043.8, 1942, 2274.2, 2460, T.LIMIT, 2600, 4500, 0]) {
    const c = T.expansion(target);
    const row = l.vent.project(l, c, false);
    assert.ok(c.t >= 0 && c.t <= 1);
    const mm = Float64Array.from(
      { length: row.count * 3 },
      (_, j) => 1000 * row.vertices[((j / 3) | 0) * 12 + (j % 3)],
    );
    const enclosed = U.measure(mm, f).volume;
    air0 ??= enclosed;
    near(enclosed - air0, Math.min(target, T.LIMIT), 0.001);
    near(enclosed, c.x * c.y * c.z * T.reference().base, 0.001);
    for (let j = 0; j < row.vertices.length; j += 12) {
      const p = row.vertices;
      if (p[j + 10] >> 12 !== 6) continue;
      near(Math.hypot(p[j + 3], p[j + 4], p[j + 5]), 1, 0.00001);
      assert.equal(Math.sign(p[j]), Math.sign(raw[j]));
    }
  }
  assert.ok(air0 > 1300 && air0 < 1700);
  assert.deepEqual(original[5].vertices, raw);
  // No joint reassignment as the thorax moves. Organs below the field
  // keep their independent storage deformation.
  const body = layers[4],
    full = body.tract.project(420, false);
  const blend = body.vent.project(full, T.expansion(1200), false);
  assert.deepEqual(G.bind(blend), G.bind(full));
  let n = 0;
  for (let j = 0; j < blend.vertices.length; j += 12) {
    if ((blend.vertices[j + 10] & 4095) !== anatomy.ranges.get(K.bladder).id) continue;
    assert.deepEqual(full.vertices.subarray(j, j + 3), blend.vertices.subarray(j, j + 3));
    n++;
  }
  assert.ok(n > 7000);
}
for (const bad of [NaN, Infinity, -1]) assert.throws(() => T.expansion(bad), RangeError);
const part = (key) => anatomy.ranges.get(key);
const delta = (key) =>
  T.center(part(key), T.expansion(500)).map((x, i) => x - T.center(part(key), T.expansion(0))[i]);
assert.ok(delta('FJ3131')[1] < 0 && delta('FJ3178')[1] > 0);
assert.ok(delta('FJ3178')[2] > 0);
assert.ok(delta('lung-left-upper')[0] > 0 && delta('lung-right-upper')[0] < 0);
const slicer = Z.slicer();
const planes = (airwayOnly, phase) =>
  slicer({ axis: 1, at: 1298 }, B.presets.chest, 0, phase, 950, 130, false, {
    diaphragmOnly: true,
    airwayOnly,
  });
const lobes = (xs) => xs.filter((h) => h.part.group.startsWith('lung-'));
const out = planes(false, 0),
  inside = planes(false, 0.41);
assert.ok(lobes(out).length && lobes(inside).length);
assert.notDeepEqual(lobes(out)[0].curves, lobes(inside)[0].curves);
assert.equal(lobes(planes(true, 0.41)).length, 0);
assert.ok(planes(true, 0.41).some((s) => s.part.layer === 5));
assert.deepEqual(lobes(planes(false, 0)), lobes(out));
const exercise = D.makeEvent('run', 25, { amount: 9, duration: 25 });
const run = D.plan({}, [exercise]);
const copy = run.data.tidal.slice();
const resting = D.plan({}, [], run.n);
assert.deepEqual(V.read(run, 10, 0.1, 0.37), V.read(resting, 10, 0.1, 0.37));
for (const t of [0, 24, 25, 40, 50, 68, run.n]) {
  const a = V.read(run, t, 0, 0.12);
  let last = a,
    exchanged = 0;
  for (let i = 1; i <= 100; i++) {
    const b = V.seek(last, i / 100);
    const q = V.read(run, t, b.phase, b.beat);
    near(q.origin, a.origin);
    near(q.output, run.data.flow[t], 1e-5);
    near(q.ventilation, run.data.ventilation[t], 1e-5);
    near(q.depth, L.breath(q.rate, q.depth).depth);
    assert.ok(q.ventricle >= q.empty - 0.0001 && q.ventricle <= q.full + 0.0001);
    if (i === 41) near(q.inspired, q.depth);
    exchanged += b.seconds * 0.5 * (last.airflow + q.airflow);
    last = q;
  }
  near(exchanged, 0, 0.001 * a.depth);
  near(last.inspired, 0);
  near(V.seek(last, 0).beat, a.beat);
  near(last.elapsed, 60 / a.rate);
  assert.deepEqual(V.paths(last), V.paths(a));
}
assert.deepEqual(run.data.tidal, copy);
assert.throws(() => V.read(run, -1, 0.41, 0), RangeError);
assert.throws(() => V.seek(V.read(run, 0, 0, 0), 1.1), RangeError);
