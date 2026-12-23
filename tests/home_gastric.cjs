// Every displayed area belongs to the posed, closed stomach. Motion
// summaries set a wave and do not identify the meal shown at home.
'use strict';
const assert = require('node:assert/strict');
for (const m of 'math atlas_data atlas_details skin_model world_data atlas_renderer body food_data foods dynamics session meal_model pathway urinary_data urinary gastric_data gastric gastric_fill gastric_render pathway_mesh gastric_cycle_data home_gastric'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + m + '.js');
const S = globalThis.HWMStudio,
  G = S.Gastric,
  T = S.GastricData;
const U = S.HomeGastric;
const near = (a, b, tol = 1e-9) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const renderer = U.surface();
const { state } = renderer;
const mesh = state.meshes[0],
  base = state.geo.base;
const step = U.steps;
let maxVolumeError = 0,
  frames = 0;
assert.equal(step, 200);
assert.deepEqual(U.positions, [-5.8, 4.2, 14.2]);
assert.throws(() => G.antralSection(mesh, 48), RangeError);
assert.throws(() => G.antralSection(state.meshes[1], 0.2), RangeError);
for (const bad of [
  [-1, 0.5],
  [1, -0.1],
  [0, 1.1],
  [0, NaN],
  [0, 0, 3],
  [0.5, 0.2],
])
  assert.throws(() => U.signal(...bad), RangeError);
function close(lines) {
  // One oriented loop per section. Never bridge separate lumens in
  // the canvas drawing, even in the most constricted phase.
  const key = (a, b) => Math.round(a * 1e6) + ',' + Math.round(b * 1e6);
  const next = new Map(lines.map(([a, b, c, d]) => [key(a, b), key(c, d)]));
  assert.equal(next.size, lines.length);
  const first = next.keys().next().value;
  let here = first;
  do {
    const after = next.get(here);
    assert(next.delete(here));
    here = after;
  } while (here !== first);
  assert.equal(next.size, 0);
}
for (let index = 0; index < 10; index++) {
  const info = U.profile(index);
  const { motion, period, columns } = info;
  near(period * motion.cpm[0], 60);
  assert.equal(motion.arm, Math.floor(index / 5));
  assert.equal(motion.minute, [7, 25, 45, 65, 85][index % 5]);
  assert.equal(motion.start, motion.minute - 3);
  if (index % 5 === 0 || index % 5 === 4) {
    const endpoint = T.motion.find((r) => r.arm === motion.arm && r.minute === motion.minute);
    for (const k of ['speed', 'occlusion', 'cpm']) assert.deepEqual(motion[k], endpoint[k]);
  }
  const center = columns[1];
  const csv = U.csv(index).trim().split('\r\n');
  const keys = csv.shift().split(',');
  assert.equal(csv.length, 3 * (step + 1));
  for (const [k, c] of columns.entries()) {
    close(c.rest.lines);
    near(c.areas[0], c.areas[step]);
    const obs = c.areas.slice(0, step).sort((a, b) => a - b);
    near(c.ref, (obs[189] + obs[190]) / 2);
    near(c.read(c.peak).cm2, obs[0]);
    // Each crest travels toward decreasing x at the reference speed.
    near((center.peak - c.peak) * period, (c.x - center.x) / motion.speed[0], 0.08);
    let mean = 0;
    for (let i = 0; i <= step; i++) {
      const cells = csv[3 * i + k].split(',');
      assert.equal(cells.length, keys.length);
      const row = Object.fromEntries(keys.map((key, j) => [key, cells[j]]));
      assert.equal(row.doi, U.doi);
      assert.equal(row.study_meal, index < 5 ? 'solid' : 'liquid');
      assert.equal(+row.scan_start_min_after_capsule, motion.start);
      assert.equal(+row.scan_end_min_after_capsule, motion.minute);
      assert.equal(row.timing_source, motion.cpm.length === 2 ? 'text' : 'figure');
      assert.equal(row.occlusion_source, k === 0 ? row.timing_source : 'figure');
      near(+row.study_mean_occlusion_pct, motion.slices[k]);
      near(+row.model_s, (period * i) / step);
      near(+row.atlas_x_mm, c.x);
      near(+row.area_cm2, c.areas[i]);
      near(+row.reduction_pct, 100 * c.reduction(c.areas[i]));
      near(+row.mean_reduction_pct, 100 * c.mean);
      if (i < step) mean += c.reduction(c.areas[i]) / step;
    }
    near(c.mean, mean);
  }
  assert(columns[2].peak < center.peak && center.peak < columns[0].peak);
  for (const [i, c] of columns.entries()) near(100 * c.mean, motion.slices[i], 0.75);
  assert.notEqual(100 * center.mean, motion.occlusion[0]);
  let first;
  for (let i = 0; i <= 20; i++) {
    const s = U.signal(index, i / 20);
    const coat = renderer.frame(s);
    const { vertices } = coat.mesh;
    assert.strictEqual(renderer.frame({ ...s, x: -5.8, mark: 2 }), coat);
    if (!i) first = vertices.slice();
    if (i === 20) assert.deepEqual(first, vertices);
    const actual = G.volume(mesh.positions, mesh.faces);
    maxVolumeError = Math.max(maxVolumeError, Math.abs(actual - base));
    near(actual, base);
    for (const c of columns) {
      const full = G.slice(mesh, c.x, true);
      const quick = c.read(i / 20);
      near(full.cm2, quick.cm2);
      assert.deepEqual(full.lines, quick.lines);
      close(full.lines);
    }
    assert(G.slice(mesh, columns[2].x).cm2 > columns[2].read(i / 20).cm2 + 1);
    frames++;
  }
  const old = renderer.frame(U.signal(index, 0.5, 1, false));
  const before = old.mesh.vertices.slice();
  renderer.frame(U.signal(index, 0.35));
  assert.deepEqual(renderer.frame(U.signal(index, 0.5, 1, false)).mesh.vertices, before);
}
console.log({ frames, maxVolumeError });
