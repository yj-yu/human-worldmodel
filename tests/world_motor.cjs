'use strict';
// Recover group summaries and check the precise voxel selected under overlap.
const assert = require('node:assert/strict'),
  path = require('node:path');
const { inflateSync } = require('node:zlib');
const S = (globalThis.HWMStudio = {});
for (const module of [
  'neuro_volume',
  'neuro_mri',
  'neuro_mesh',
  'neuro_cast',
  'motor_data',
  'motor_repeat_data',
  'motor_maps',
  'motor_render',
  'motor_input',
]) {
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js'));
}
const M = S.MotorMaps,
  R = S.MotorRender;
const blocks = S.MotorData.fields.map((x) => inflateSync(Buffer.from(x, 'base64')));
const data = M.decode(blocks);
const points = [
  [33, -28, 55],
  [-42, -25, 58],
  [6, -25, 82],
  [-6, -20.5, 82],
  [54, -8.5, 28],
];
for (const [task, { id, peak, region }] of M.g.tasks.entries()) {
  const point = M.ijk(peak),
    probe = M.position(data, peak, 200);
  assert.equal(probe.n, 12);
  assert.deepEqual(M.mm(point), points[task]);
  assert.equal(M.index(point), peak);
  assert.equal(probe.rows[task].above, true);
  const s = { task, point, pair: false, threshold: 200 };
  S.MotorInput.camera(s);
  const rows = M.rows(data, s).trim().split('\r\n').slice(1);
  assert.equal(rows.length, region);
  assert.equal(rows.filter((r) => r.endsWith(',1')).length, 1);
  assert.ok(rows.every((r) => r.startsWith('2138,' + id + ',')));
  s.pair = true;
  assert.deepEqual(M.active(s), task === 4 ? [4] : [task, task ^ 1]);
}
const mesh = M.envelope(S.NeuroMesh.install, data.coverage, M.g, 1);
assert.equal(mesh.triangles, 123492);
assert.ok(mesh.indices.every((j) => j < mesh.count));
assert.ok(mesh.vertices.every(Number.isFinite));
assert.throws(() => M.decode(blocks.slice(1)));
const W = 70,
  H = 60,
  n = W * H;
const a = {
  ids: Uint32Array.of(0, 1),
  xyz: Float32Array.of(0, 0, -14, 0, 0, 14),
  value: Uint16Array.of(300, 250),
};
const s = { task: 0, pair: false, point: [20, 31, 56], threshold: 200 };
S.MotorInput.camera(s, 'top');
const frame = R.setup(W, H, s);
frame.center = [0, 0, 0];
frame.scale = 3;
const ids = new Int32Array(n),
  z = new Uint16Array(n);
function pick() {
  R.project({ tasks: [a] }, frame, s, new Uint8ClampedArray(n * 4), ids, z, new Float32Array(n));
  return ids[30 * W + 35];
}
assert.equal(pick(), 0);
a.value[0] = 224;
assert.equal(pick(), 1);
s.threshold = 300;
assert.equal(pick(), -1);
assert.equal(S.MotorRepeat.scores.region.correct, 40);

// A change of background must not shift a voxel in any section. In
// particular, the 82 mm foot peaks stay above the reference mask.
for (const [i, [across, up]] of R.domains.entries()) {
  for (const [w, h] of [
    [96, 108],
    [242, 193],
    [816, 510],
  ]) {
    const { x, y, x0, y0, delta } = R.layout(i, w, h);
    for (const { peak } of M.g.tasks) {
      const p = M.ijk(peak),
        q = M.mm(p);
      const u = (x(q[across]) - x0) / delta;
      const v = (y(q[up]) - y0) / delta;
      assert.ok(Math.abs(u - (i === 0 ? M.g.shape[across] - p[across] - 0.5 : p[across] + 0.5)) < 1e-10);
      assert.ok(Math.abs(v - (M.g.shape[up] - p[up] - 0.5)) < 1e-10);
      assert.ok(x(q[across]) > 0 && x(q[across]) < w);
      assert.ok(y(q[up]) > 0 && y(q[up]) < h);
    }
  }
}
