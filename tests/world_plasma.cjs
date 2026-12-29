'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
globalThis.HWMStudio = {};
for (const name of [
  'glucan_data',
  'glucan',
  'glucan_render',
  'glucopyranose_data',
  'appearance_data',
  'plasma',
  'plasma_render',
  'appearance',
  'plasma_charts',
  'plasma_files',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Plasma: P, PlasmaRender: R, Appearance: A, PlasmaCharts: C } = HWMStudio;
const ref = require(path.join(__dirname, '../tools/evidence/appearance_results.json')).scores;
const near = (a, b, d = 2e-8) => assert.ok(Math.abs(a - b) < d, a + ' / ' + b);
near(P.sample(5, 50).mean, 376.3837975);
near(P.sample(138.64 / P.mg).mean, 579.29627, 0.00001);
assert.equal(P.sample(0).n, 0);
for (const n of [NaN, -1, Infinity]) assert.throws(() => P.sample(n));
assert.throws(() => P.sample(5, 1));
for (const side of P.sizes) {
  const f = P.field(side),
    d = f.set(5);
  near(d.mean / P.sample(5).mean, (side / 50) ** 3);
  assert.equal(f.count, d.n);
  assert.equal(f.points.filter((p) => p.key === 'GLC').length, d.alpha);
  assert.equal(d.alpha + d.beta, d.n);
  const first = f.points[0];
  f.set(25);
  f.set(5);
  assert.equal(f.points[0], first);
  assert.equal(f.count, d.n);
  f.advance(0.25);
  near(f.time, 0.25);
  assert.throws(() => f.advance(-0.01));
  for (let i = 0; i < f.count; i++) {
    const p = f.points[i];
    for (const v of [p.x, p.y, p.z]) assert.ok(v >= -side / 2 && v < side / 2);
    assert.equal(p.offsets.length, 24);
    for (const j of [0, 6, 19]) {
      near(10 * Math.hypot(...p.offsets[j]), Math.hypot(...P.solids[p.key][j]));
    }
  }
}
// Periodic wrapping must not create an apparent flight across the whole box.
const f = P.field(50),
  c = f.set(25),
  before = f.points.map((p) => [p.x, p.y, p.z]);
f.advance(0.2);
const displacements = f.points.map((p, i) =>
  [p.x, p.y, p.z].map((x, j) => {
    const d = x - before[i][j];
    return d - 50 * Math.round(d / 50);
  }),
);
const msd = displacements.reduce((s, v) => s + Math.hypot(...v) ** 2, 0) / c.n;
near(msd, 6 * P.diffusivity * 0.2, 0.075);
const st = {
  box: { yaw: -0.49, pitch: 0.29, zoom: 1 },
  detail: { yaw: 0.32, pitch: -0.8, zoom: 1.14 },
  selected: R.nearest(f),
  progress: 0,
};
const vector = (v, w) => v.map((x, i) => x + w[i]);
for (const i of [0, 1, 17, 290]) {
  st.selected = i;
  const s = f.points[i];
  let prev = 0;
  for (let j = 0; j <= 100; j++) {
    st.progress = j / 100;
    const cam = R.camera(488, 406, f, st);
    assert.ok(cam.scale > prev);
    prev = cam.scale;
    const center = [s.x, s.y, s.z],
      p = cam.at(...center);
    const src = P.solids[s.key][6];
    const q = cam.at(...vector(center, s.offsets[6]));
    near(Math.hypot(...p.map((x, k) => q[k] - x)) / cam.scale, Math.hypot(...src) / 10);
    if (j === 100) {
      near(p[0], 244);
      near(p[1], 203);
      const r = P.rotation(-0.8, 0.32, 0);
      const target = P.rotate(r, ...src);
      for (let k = 0; k < 3; k++) near(((q[k] - p[k]) * 10) / (k === 1 ? -cam.scale : cam.scale), target[k]);
    }
  }
}
const cpu = HWMStudio.GlucanRender.raster({
  getContext() {
    return {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    };
  },
});
cpu.shapes(57, 45, 1.5, (draw, stick, ratio) => {
  draw([32, 28, 0], 6, 2, 3);
  draw([32, 28, 4], 5, 9, 410);
  return { shade: 1, span: 70, coarse: false };
});
assert.equal(cpu.pick(32 / 1.5, 28 / 1.5), 410);
assert.equal(cpu.pick(2, 1), null);
// All 91 displayed losses and all plotting envelopes agree with Python.
let count = 0;
const out = A.score();
for (const measure of ['rate', 'glucose'])
  for (const [scope, row] of Object.entries(ref[measure])) {
    const r = out[measure][scope];
    for (const [k, v] of Object.entries(row.errors)) {
      near(r.errors[k], v);
      count++;
    }
    near(r.delta, row.delta);
    for (let i = 0; i < 2; i++) near(r.limits[i], row.bounds[i]);
    if (row.peaks) assert.deepEqual(r.peaks, row.peaks);
  }
assert.equal(count, 91);
for (const arm of A.indices) {
  const t = out.rate[arm].t;
  for (const key of A.keys) {
    for (let i = 0; i < t.length; i++) {
      const read = A.reading(arm, key, i);
      assert.equal(read.minute, t[i]);
      assert.equal(A.nearest(t, t[i]), i);
      if (read.predicted !== null) {
        near((read.predicted - read.baseline) * P.example, out.glucose[arm].fits[key].values[i]);
      } else assert.ok(['fixed', 'empirical', 'erlang'].includes(key));
      for (const raw of [false, true])
        for (const kind of ['rate', 'glucose']) {
          const plot = C.study({ arm, key, index: i, raw, whiskers: true }, kind);
          assert.ok(!/NaN|undefined|Infinity/.test(plot.graph));
          assert.ok(plot.graph.includes('<svg'));
        }
    }
  }
}
for (const key of ['fixed', 'joint']) assert.throws(() => A.reading('low', key, -1));
assert.throws(() => A.reading('low', 'other', 0));
for (const scope of Object.keys(ref.rate)) {
  const table = C.table((a, b) => b, scope, 'joint');
  assert.ok(!/NaN|undefined|Infinity/.test(table));
  assert.equal((table.match(/data-fit=/g) || []).length, 8);
}

// The trial, a simulated void and a manual override have different denominators.
async function exportsMatchPlots() {
  const F = HWMStudio.PlasmaFiles;
  async function rows([blob, filename], stem) {
    assert.equal(filename, stem + '.csv');
    const [header, ...values] = (await blob.text()).trimEnd().split('\r\n');
    const fields = header.split(',');
    return values.map((row) => {
      const cols = row.split(',');
      assert.equal(cols.length, fields.length);
      return Object.fromEntries(fields.map((name, i) => [name, cols[i]]));
    });
  }
  const summary = await rows(F.summary(), 'appearance-comparison');
  assert.equal(summary.length, 91);
  for (const row of summary) {
    const reference = ref[row.outcome][row.group];
    near(+row.error, reference.errors[row.model]);
    if (row.model === 'joint') {
      near(+row.joint_minus_glucose, reference.delta);
      near(+row.bound_lo, reference.bounds[0]);
      near(+row.bound_hi, reference.bounds[1]);
    } else assert.equal(row.joint_minus_glucose + row.bound_lo + row.bound_hi, '');
  }
  for (const arm of A.indices) {
    for (const model of A.keys) {
      const points = await rows(F.curves(arm, model, 20), 'appearance-' + arm + '-' + model);
      assert.equal(points.length, out.rate[arm].t.length);
      for (const key of ['observed_share', 'model_share'])
        near(points.reduce((sum, row) => sum + Number(row[key]), 0), 1);
      for (const [i, row] of points.entries()) {
        const read = A.reading(arm, model, i);
        assert.equal(row.license, 'CC BY 4.0');
        near(+row.expected_from_mean, P.sample(read.observed, 20).mean);
        if (read.predicted === null)
          assert.equal(row.estimate_mmol_L + row.estimate_delta_mg_dL + row.expected_from_fit, '');
        else near(+row.expected_from_fit, P.sample(read.predicted, 20).mean);
      }
    }
  }
  const run = { n: 2, start: 480, data: { glucose: new Float64Array([90, 93, 98]) } };
  const series = {
    renal: { samples: [{ at: 2, mg: 4, ml: 100, mgDl: 4, weightVolumePct: 0.004 }] },
    mass: { absorbed: [0, 0.3, 0.7], systemicRate: [0, 0.24, 0.32] },
  };
  const before = C.day(run, null, 1, String);
  const after = C.day(run, null, 1, String, 138.64);
  assert.ok(after.graph.includes('#ffb572') && !before.graph.includes('#ffb572'));
  const [manual] = await rows(F.day(run, series, 50, 138.64), 'plasma-manual');
  assert.equal(manual.mg_dL, '138.64');
  assert.equal(manual.display_count, '579');
  assert.equal(manual.minute + manual.clock_min + manual.absorbed_g + manual.void_ml, '');
  const body = await rows(F.day(run, series, 50), 'plasma-simulation');
  assert.equal(body[1].mg_dL, '93');
  assert.equal(body[1].void_ml, '');
  assert.equal(body[2].clock_min, '482');
  assert.equal(body[2].urine_percent_w_v, '0.004');
  assert.equal(body[2].urine_glucose_mg, '4');
  assert.equal(body[2].systemic_g_min, '0.32');
  assert.deepEqual(C.day(run, null, 1, String), before);
}
exportsMatchPlots().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
