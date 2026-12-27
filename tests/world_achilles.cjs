'use strict';
// Deterministic right stance in the full and public atlas builds.
const assert = require('node:assert/strict');
for (const k of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig achilles_data achilles achilles_mesh achilles_speeds stance_pair'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Achilles: Z, AchillesData: A, AchillesMesh: M, Body: B, ...S } = globalThis.HWMStudio;
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
assert.equal(A.n, 14);
for (const k of Z.channels) {
  const { mean, q1, q3 } = A[k];
  assert.equal(mean.length, 100);
  for (let i = 0; i < 100; i++) {
    const d = Z.read((i * 100) / 99);
    near(d[k], mean[i]);
    assert.ok(q1[i] <= q3[i]);
    near(d[k + 'Range'][0], q1[i]);
    near(d[k + 'Range'][1], q3[i]);
  }
  near(Z.read(Z.peaks[k])[k], Math.max(...mean));
  const path = Z.trace(k, A.prior.max);
  assert.equal(!!path.predicted, k === 'force');
  assert.ok(path.area.endsWith('Z'));
  assert.ok(!/NaN|Infinity/.test(path.line + path.area + path.predicted));
}
near(Z.peaks.emg, 6200 / 99);
near(Z.peaks.force, 7600 / 99);
near(Z.peaks.length, 8000 / 99);
near(Z.read(Z.peaks.force).force, 1931.571);
near(Z.read(Z.peaks.length).length, 9.3327);
near(Z.read(0).distance, 191.3);
assert.ok(Z.read(0).force < 0);
assert.ok(Z.read(100).force > 0);
near(Z.read(50).force, (A.force.mean[49] + A.force.mean[50]) / 2);
for (const p of [-1, 100.01, NaN, null, Infinity]) assert.throws(() => Z.read(p), RangeError);
for (const prev of [NaN, 0, A.prior.min - 1, A.prior.max + 1])
  assert.throws(() => Z.read(0, prev), RangeError);
const before = Z.read(62);
assert.equal(before.estimate, null);
for (const prev of [A.prior.min, A.prior.mean, A.prior.max]) {
  const after = Z.read(62, prev);
  near(after.estimate, (before.force * (1 + prev / A.prior.mean)) / 2);
  assert.deepEqual({ ...after, estimate: null, prior: null }, before);
}
const m = M.mesh(),
  {
    source: { vertices: v, indices: b },
  } = m;
assert.equal(m.ranges.size, 67);
assert.equal(m.source.count, 142966);
assert.equal(m.source.triangles, 285272);
assert.throws(() => m.frame(S.GaitData.speeds[0], 0, 'all'), RangeError);
const h = m.ranges.get('FJ1405');
const { byId } = B.anatomy();
assert.equal(h.type, 28);
for (const [k, r] of m.ranges) {
  assert.equal(byId[r.id].key, k);
  for (let j = r.first; j < r.first + r.n; j++) {
    const i = j * 12;
    assert.equal(v[i + 10] & 4095, r.id);
    assert.equal(v[i + 10] >> 12, r.type);
  }
}
function separation(a, b, d = v) {
  return Math.hypot(...[0, 1, 2].map((k) => d[12 * a + k] - d[12 * b + k]));
}
near(separation(m.heel, m.junction) * 1000, 191.345, 0.004);
for (const [j, k] of [
  [m.heel, 'FJ3360'],
  [m.junction, 'FJ1397'],
]) {
  const { first, n } = m.ranges.get(k);
  let d = Infinity;
  for (let i = first; i < first + n; i++) d = Math.min(d, separation(j, i));
  assert.ok(d < 0.0008);
}
const f0 = m.frame(S.WalkwayMotion.speeds[0], 64);
for (const mode of M.modes) {
  const f = m.frame(f0.group, 64, mode),
    edges = f.layer.indices;
  assert.equal(f.revision, f0.revision);
  assert.equal(f.layer.triangles, edges.length / 3);
  assert.ok(edges.includes(m.heel) && edges.includes(m.junction));
  const has = (key) => edges.includes(b[m.ranges.get(key).offset]);
  assert.equal(has('FJ1397'), mode === 'calf' || mode === 'chain');
  assert.equal(has('FJ1437'), mode !== 'bone');
  assert.ok(has('FJ3360'));
}
const s0 = f0.layer.vertices.slice(12 * h.first, 12 * (h.first + h.n));
const steps = process.env.HWM_DENSE_STANCE ? 400 : 100;
// Dot the posed and rest oriented area vectors. Anatomical registration
// is checked separately from the surface orientation sweep.
const pool = [];
for (let key of ['FJ1397', 'FJ1394', 'FJ1405', 'FJ1437']) {
  let r = m.ranges.get(key);
  for (let p = r.offset; p < r.end; p += 3) {
    const i = b[p] * 12,
      j = b[p + 1] * 12,
      k = b[p + 2] * 12;
    const u = v[j] - v[i],
      a = v[j + 1] - v[i + 1],
      w = v[j + 2] - v[i + 2],
      x = v[k] - v[i],
      y = v[k + 1] - v[i + 1],
      z = v[k + 2] - v[i + 2];
    const l = a * z - w * y,
      h = w * x - u * z,
      r2 = u * y - a * x;
    const denom = l * l + h * h + r2 * r2;
    if (!denom) throw Error('source zero');
    pool.push(i, j, k, l / denom, h / denom, r2 / denom);
  }
}
const buf = new Float64Array(pool);
assert.equal(buf.length / 6, 69682);
// Check the exact pose and length constraints of both studies, including
// the held shorter stance after toe-off on an absolute-time axis.
const series = [...S.GaitData.speeds, ...S.WalkwayMotion.speeds].map((g) => (phase) => [m.frame(g, phase)]);
for (const elapsed of [false, true]) series.push((phase) => m.pair(S.StancePair.read(phase, elapsed)));
for (const sample of series) {
  let min = 1,
    err = 0,
    det = 1,
    checked = 0;

  for (let r = 0; r <= steps; r++) {
    for (const f of sample((r * 100) / steps)) {
      const d = f.layer.vertices;
      near(f.gait, (f.group.motion.stance * f.phase) / 100);
      if (r % 10 === 0) {
        for (let j = 3; j < d.length; j += 12) {
          const length = d[j] * d[j] + d[j + 1] * d[j + 1] + d[j + 2] * d[j + 2];
          assert.ok(Number.isFinite(length));
          if (j >= 12 * h.first && j < 12 * (h.first + h.n)) near(length, 1, 0.00001);
          assert.equal(d[j + 3], v[j + 3]);
        }
      }
      err = Math.max(err, Math.abs(f.span - f.data.distance));
      det = Math.min(det, f.anchors.minDet);
      for (let p = 0; p < buf.length; p += 6) {
        const i = buf[p],
          j = buf[p + 1],
          k = buf[p + 2];
        const u = d[j] - d[i],
          a = d[j + 1] - d[i + 1],
          w = d[j + 2] - d[i + 2],
          x = d[k] - d[i],
          y = d[k + 1] - d[i + 1],
          z = d[k + 2] - d[i + 2];
        const proj =
          (a * z - w * y) * buf[p + 3] + (w * x - u * z) * buf[p + 4] + (u * y - a * x) * buf[p + 5];
        if (!(proj > 0)) throw Error('inversion ' + p + ' at ' + r);
        if (proj < min) min = proj;
        checked++;
      }
    }
  }
  assert.equal(checked, (steps + 1) * 69682 * sample(100).length);
  assert.ok(min > 0.18 && err < 0.00004 && det > 0.33);
}
const replay = m.frame(f0.group, 64);
assert.ok(replay.revision > f0.revision);
assert.deepEqual(replay.layer.vertices.slice(12 * h.first, 12 * (h.first + h.n)), s0);
