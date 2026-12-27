'use strict';
// Check the actual full-body indices and the mass ledger independently of the HUD.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive digestion_view gastric_fill gastric_render'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  { Body: B, BodyDigestive: R, Thorax: T, DigestionView: V, TractView: U, Dynamics: D } = S;
const atlas = B.anatomy(),
  registered = R.build();
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);
const material = (v, i) => atlas.byId[v[12 * i + 10] & 4095];
const records = S.DigestiveData.parts();
assert.equal(records.length, 26);
for (const { id, key, geometry } of records) {
  const { layer: l, part } = registered.rows.get(key);
  assert.equal(part.id, id);
  assert.equal(atlas.ranges.get(key).id, id);
  assert.deepEqual(Array.from(l.indices), Array.from(geometry.indices));
  for (let j = 0; j < l.count; j++) {
    assert.equal(material(l.vertices, j).key, key);
    for (let k = 0; k < 3; k++) near(l.vertices[12 * j + k], geometry.positions[3 * j + k], 2e-7);
  }
}
assert.equal(registered.rows.get(R.pancreas).part.m, 17088);
assert.equal(registered.rows.get(R.duct).part.m, 4432);
assert.equal(registered.rows.get(R.stomach).part.m, 28960);
// The coverage of a window must agree with picking and the slice filter, even
// with bladder indices prefixed and the reduced-detail walking rig enabled.
for (const coarse of [false, true]) {
  const raw = B.anatomy(coarse).layers;
  const saved = [4, 7].map((i) => raw[i].vertices.slice());
  const layers = T.layers(S.BodyTract.layers(R.layers(raw)));
  for (const i of [4, 7]) {
    const l = layers[i],
      source = l.tract?.project(185, false) ?? l;
    const find = (layer) => {
      const ids = new Set();
      for (const v of layer.indices) ids.add(material(layer.vertices, v).key);
      return ids;
    };
    const all = find(source);
    for (const mode of ['route', 'wall', 'portal', 'pancreas', 'duct', 'shell']) {
      const wave = mode === 'wall' ? S.HomeGastric.signal(4, 0.25) : null;
      const row = l.gut.project(source, mode, wave, l.tract?.limit || 0);
      const pose = l.vent.project(row, T.expansion(887), false);
      const ids = find(pose);
      assert.ok(ids.size > 0);
      for (const key of all) {
        const expected =
          mode === 'duct' && key === R.pancreas ? false : R.visible(atlas.ranges.get(key), mode);
        assert.equal(ids.has(key), expected, mode + ' / ' + key);
      }
      assert.ok(!ids.has('FJ3082'));
      if (i === 4 && mode === 'duct') assert.deepEqual([...ids], [R.duct]);
      if (i === 4 && mode === 'shell') assert.deepEqual([...ids], [R.pancreas]);
      if (i === 4 && mode === 'wall') {
        const dynamic = registered.surface(wave);
        const shift = new Float32Array(6);
        const v = registered.rows.get(R.stomach).layer.vertices;
        for (let j = 0; j < v.length; j += 12 * 117) {
          T.field(atlas.ranges.get(R.stomach), v[j], v[j + 1], v[j + 2], shift);
          for (let k = 0; k < 3; k++)
            near(
              pose.vertices[l.gut.wallStart + j + k],
              dynamic.vertices[j + k] + shift[k] + T.expansion(887).t * shift[k + 3],
              2e-7,
            );
        }
      }
    }
    assert.deepEqual(saved[+(i === 7)], raw[i].vertices);
  }
}
// Across the ten published windows this is a redistribution of surface
// geometry at the original enclosed volume, before the respiratory transform.
const wave = (index, f) => S.HomeGastric.signal(index, f);
for (let i = 0; i < 10; i++) {
  let start;
  for (let j = 0; j <= 8; j++) {
    const { vertices: v, indices: f, count: n } = registered.surface(wave(i, j / 8));
    const mm = Float64Array.from({ length: n * 3 }, (_, k) => 1000 * v[12 * ((k / 3) | 0) + (k % 3)]);
    // Recover the three local planes from the actual packed GPU stream.
    // The profile uses an independent, sparse subset of the closed faces.
    const local = mm.slice();
    for (let k = 0; k < mm.length; k += 3) {
      const y = mm[k + 1] - 1175,
        z = mm[k + 2] - 50;
      local[k + 1] = (y - z) * Math.SQRT1_2;
      local[k + 2] = (y + z) * Math.SQRT1_2;
    }
    for (let mark = 0; mark < 3; mark++) {
      const g = V.gauge(S.HomeGastric.signal(i, j / 8, mark));
      const section = S.Gastric.slice({ positions: local, faces: f }, g.x, true);
      near(section.cm2, g.cm2, 0.00002);
      near(Math.max(0, 1 - section.cm2 / g.ref), g.reduction, 0.00001);
      assert.equal(g.site, mark + 1);
      assert.ok(g.lines.length > 50 && g.lines.flat().every(Number.isFinite));
      assert.ok(g.peak >= 0 && g.peak < 1);
    }
    if (j === 0) start = mm;
    if (j === 4) assert.notDeepEqual(mm, start);
    if (j === 8) assert.deepEqual(mm, start);
    near(S.Gastric.volume(mm, f), registered.volume, 0.002);
    for (let k = 0; k < v.length; k += 12 * 23) near(Math.hypot(v[k + 3], v[k + 4], v[k + 5]), 1, 1e-5);
  }
}
// Outer and reverse-wound inner surfaces meet at the material cut. Every
// point on either edge of the bevel is a point on its corresponding skin,
// before and after registering the current breath.
const windowState = { preset: 'digest', digestMode: 'wall', gastricOpen: true };
assert.ok(V.opened(windowState));
for (const k of ['section', 'multi', 'stride', 'sequence', 'reach'])
  assert.ok(!V.opened({ ...windowState, [k]: true }));
const open = registered.cutaway(wave(4, 0));
assert.equal(open.triangles, 42236);
const lip = [],
  points = new Map();
const address = (v, k) => [v[k + 6], v[k + 7]].join('/');
for (let j = 0; j < open.vertices.length; j += 12) {
  const v = open.vertices,
    kind = v[j + 10] >> 12;
  const part = material(v, j / 12);
  if (kind === 5) {
    assert.ok(['FJ2563', 'FJ2573'].includes(part.key));
    continue;
  }
  assert.equal(part.key, R.stomach);
  if (kind === 19) lip.push(j);
  else {
    assert.ok(kind === 18 || kind === 20);
    if (Math.abs(v[j + 8]) < 1e-6) points.set(address(v, j) + '/' + kind, j);
  }
}
const { indices, vertices, revision } = open;
assert.ok(lip.length > 2000);
registered.cutaway(wave(4, 0));
assert.equal(open.revision, revision);
for (const index of [4, 7]) {
  for (const phase of [0, 0.245, 0.5, 0.755, 1]) {
    const row = registered.cutaway(wave(index, phase));
    assert.equal(row.indices, indices);
    assert.equal(row.vertices, vertices);
    for (const ml of [0, 975, 2350]) {
      const r = row.vent.project(row, T.expansion(ml), false).vertices;
      for (const j of lip) {
        const k = points.get(address(r, j) + '/' + (r[j + 8] === 0 ? 18 : 20));
        assert.ok(k >= 0);
        assert.equal(r[j], r[k]);
        assert.equal(r[j + 1], r[k + 1]);
        assert.equal(r[j + 2], r[k + 2]);
      }
    }
  }
}
assert.ok(open.revision > revision);

const slice = S.Sections.slicer();
function curves(f, mode = 'wall') {
  const rows = slice({ axis: 0, at: 4 }, B.presets.digest, 0, 0.38, 600, 145, false, {
    digestive: true,
    gutMode: mode,
    wave: mode === 'wall' ? wave(4, f) : null,
  });
  return rows.find(({ part }) => part.key === R.stomach)?.curves;
}
const rest = curves(0);
assert.ok(rest.length && rest.every((c) => c.closed && c.xy.every(Number.isFinite)));
assert.notDeepEqual(curves(0.5), rest);
assert.deepEqual(curves(1), rest);
assert.equal(curves(0, 'duct'), undefined);
assert.equal(curves(0, 'portal'), undefined);

const first = D.makeEvent('meal', 15, { amount: 78, fiber: 8, duration: 20 });
const second = D.makeEvent('meal', 36, { amount: 23, duration: 6 });
const events = [first, second, D.makeEvent('void', 80)];
const run = D.plan({}, events, 360);
const single = D.plan({}, [first], 360);
assert.equal(V.latest(events, 14), -1);
assert.equal(V.latest(events, 35), 0);
assert.equal(V.latest(events, 70), 1);
for (let t = 0; t <= run.n; t++) {
  const q = V.read(run, t),
    p = V.portions(q),
    u = U.read(run, t);
  near(q.consumed, q.stomach + q.intestine + q.absorbed);
  near(p.consumed, p.stomach + p.intestine + p.absorbed);
  near(p.consumed, q.consumed, 0.05001);
  near(q.absorbed * 0.8, q.systemic);
  near(q.bladder, u.left);
  near(q.voided, u.output);
  assert.equal(q.insulinChange, t ? run.data.insulin[t] - run.data.insulin[t - 1] : null);
  if (t <= 36) assert.deepEqual(q, V.read(single, t));
  if (t >= 42) near(q.consumed, 93);
  assert.deepEqual(V.signals(q, q), [0, 0, 0, 0]);
}
assert.ok(V.read(run, 80).voided > 0);
const after = V.read(run, 80),
  before = V.read(run, 10);
assert.ok(V.signals(after, before).every((x) => x > 0 && x <= 1));
assert.ok(V.signals(before, after).every((x) => x >= -1 && x < 0));
const large = D.plan({}, [D.makeEvent('meal', 0, { amount: 300, duration: 20 })], 360);
assert.equal(U.beyondMeals(large, 10), false);
assert.equal(U.beyondMeals(large, 11), true);
assert.equal(U.beyondMeals(run, 100), false);
assert.throws(() => V.read(run, 361), RangeError);
assert.throws(() => V.read(run, 0.5), RangeError);
