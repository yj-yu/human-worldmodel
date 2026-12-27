'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig achilles_data achilles achilles_mesh achilles_speeds stance_pair'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;
const { StancePair: P, AchillesSpeeds: D } = S;
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
assert.equal(D.n, 14);
assert.deepEqual(
  D.groups.map((x) => x.speed),
  [2.5, 5],
);
assert.deepEqual(
  P.poseGroups().map((x) => +x.speed.toFixed(1)),
  [2.7, 5.6],
);
assert.equal(D.prior.min, 609);
assert.equal(D.prior.max, 3590);
assert.notEqual(D.prior.mean, S.AchillesData.prior.mean);
assert.deepEqual(P.channels, ['force', 'length', 'strain', 'energy']);
for (const x of [-1, 101, Math.PI * 100, null, Infinity, NaN]) assert.throws(() => P.read(x), RangeError);
for (const x of [-1, 0, NaN, Infinity, '900', 608, 3591])
  assert.throws(() => P.read(50, false, x), RangeError);
assert.throws(() => P.peak(2, 'force'), RangeError);
assert.throws(() => P.graph('emg'), RangeError);
near(P.duration, 863.11111);
for (const [i, group] of D.groups.entries()) {
  for (const elapsed of [true, false]) {
    for (const key of P.channels) {
      const g = group[key],
        end = P.till(i, elapsed);
      assert.equal(g.mean.length, 101);
      const pt = P.read(P.peak(i, key, elapsed), elapsed).records[i];
      near(pt[key], Math.max(...g.mean));
      for (let n = 0; n <= 100; n++) {
        const q = P.read(n === 100 ? end : (n * end) / 100, elapsed).records[i];
        assert.equal(q.ended, false);
        assert.equal(q.estimate, null);
        near(q.phase, n);
        near(q.ms, (group.duration * n) / 100);
        near(q[key], g.mean[n]);
        near(q.distance, group.contact + group.length.mean[n]);
        near(q[key + 'Range'][0], g.q1[n]);
        near(q[key + 'Range'][1], g.q3[n]);
        assert.ok(g.q1[n] <= g.q3[n]);
      }
      const graph = P.graph(key, elapsed, D.prior.max);
      const path = graph.paths[i];
      near(path.dx, end * 3);
      assert.equal(!!path.estimate, i === 1 && key === 'force');
      assert.ok(path.area.endsWith('Z'));
      assert.ok(!/NaN|Infinity/.test(path.line + path.area + path.estimate));
    }
  }
}
assert.equal(P.peak(0, 'force', false), 74);
assert.equal(P.peak(1, 'force', false), 72);
near(P.read(74).records[0].force, 1826.37, 0.01);
near(P.read(72).records[1].force, 2086.06, 0.01);
const cut = P.till(1, true);
assert.ok(cut > 69 && cut < 70);
const exact = P.read(cut, true, D.prior.min);
near(exact.records[0].ms, exact.records[1].ms);
near(exact.records[1].phase, 100);
assert.ok(!exact.records[1].ended && exact.records[1].estimate != null);
const later = P.read(cut + 0.001, true, D.prior.min);
assert.ok(later.records[1].ended && !later.records[0].ended);
assert.deepEqual(later.records[1], { ...exact.records[1], ended: true, estimate: null });
const crossed = P.read(60, true);
near(crossed.records[0].ms, crossed.records[1].ms);
assert.ok(crossed.records[0].phase < crossed.records[1].phase);
const q = P.read(52.7);
near(q.records[1].force, D.groups[1].force.mean[52] * 0.3 + D.groups[1].force.mean[53] * 0.7);
for (const x of [D.prior.min, D.prior.mean, D.prior.max]) {
  const [left, right] = P.read(q.position, false, x).records;
  assert.deepEqual(left, q.records[0]);
  assert.deepEqual({ ...right, estimate: null }, q.records[1]);
  near(right.estimate, (right.force * (1 + x / D.prior.mean)) / 2);
}
const mesh = S.AchillesMesh.mesh();
const a = mesh.pair(q);
assert.notEqual(a[0].revision, a[1].revision);
assert.notEqual(a[0].layer.vertices, a[1].layer.vertices);
assert.deepEqual(
  mesh.pair(q).map((x) => x.revision),
  a.map((x) => x.revision),
);
for (const mode of S.AchillesMesh.modes) {
  const b = mesh.pair(P.read(q.position, false, D.prior.max), mode);
  assert.equal(b[0].layer.indices, b[1].layer.indices);
  assert.deepEqual(
    b.map((x) => x.revision),
    a.map((x) => x.revision),
  );
  for (const [i, f] of b.entries()) {
    near(f.gait, (f.group.motion.stance * q.position) / 100);
    near(f.span, q.records[i].distance, 0.00004);
  }
}
const hold = a[1].layer.vertices.slice();
const single = mesh.frame(a[0].group, q.position);
assert.ok(single.revision > a[0].revision);
assert.deepEqual(hold, a[1].layer.vertices);
const restored = mesh.pair(q);
assert.equal(a[1].revision, restored[1].revision);
assert.ok(restored[0].revision > single.revision);
near(restored[0].span, q.records[0].distance, 0.00004);
const z = mesh.pair(exact),
  z2 = mesh.pair(later);
assert.equal(z[1].revision, z2[1].revision);
assert.notEqual(z[0].revision, z2[0].revision);
assert.equal(z2[1].data.ended, true);
