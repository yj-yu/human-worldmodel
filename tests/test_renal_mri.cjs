'use strict';
const assert = require('node:assert/strict');
const S = (globalThis.HWMStudio = {});
for (const name of [
  'lv_data',
  'lv',
  'pulse_data',
  'pulse_wave',
  'renal_inlet',
  'renal_mri_data',
  'renal_mri',
  'renal_lens',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const M = S.RenalMRI,
  D = S.RenalMRIData;
const near = (a, b, d = 1e-7) => assert(Math.abs(a - b) < d, [a, b]);
assert.deepEqual(M.request('신동맥 MRI 왼쪽 110%'), { side: 1, gain: 110 });
assert.deepEqual(M.request('renal artery MRI right model'), { side: 0, view: 'physics' });
assert.deepEqual(M.request('Kidney MRI left study'), { side: 1, view: 'study' });
assert(M.request('신장 MRI 151%').invalid);
assert.equal(M.request('renal artery #3 diameter 50%'), null);
assert.throws(() => M.infer(0, null), /shape/);
assert.throws(() => M.example(-1), /side/);
assert.throws(() => M.curve(Array(61)), /shape/);
assert.throws(() => M.curve(Array(61).fill(0)).at(45), /time/);
const speed = M.curve(M.grid.map((t) => t - 110));
for (const t of [50, 60, 68, 110, 137.25, 611, 650]) {
  const { velocity, distance } = speed.at(t);
  near(velocity, t - 110);
  near(distance, ((t - 110) ** 2 - 60 ** 2) / 2000);
}
const tree = M.network();
near(tree.volumes[0] + tree.volumes[1], 826);
near(tree.total, 5040);
near(tree.curves[0].at(213).velocity, 883, 1);
assert.equal(tree.curves[0].delay, 210);
for (let side = 0; side < 2; side++) {
  const source = M.example(side, 100).map((x) => x + 50);
  const fit = M.infer(side, source),
    baseline = M.infer(side, source, 'mean'),
    split = M.infer(side, source, 'split');
  assert.deepEqual(fit.mean.values, D.targetMean[side]);
  assert.deepEqual(M.infer(side, source, 'copy').predicted.values, source);
  for (let j = 0; j < 61; j++) {
    near(fit.predicted.values[j] - baseline.predicted.values[j], D.weight * 50);
    near(split.predicted.values[j] - fit.mean.values[j], 50 * D.level);
  }
  assert.deepEqual(M.score(fit.predicted, fit.predicted.values), { mae: 0, bias: 0, peakGap: 0 });
  const template = M.template(side);
  assert.throws(() => M.read(template, 1 - side), /header/);
  const read = M.read('\ufeff' + template, side);
  assert.equal(read.repeat, null);
  read.first.forEach((x, j) => near(x, M.example(side)[j], 0.00051));
  const head = M.columns(side).join(',');
  const rows = Array.from({ length: 13 }, (_, j) => [50 + j * 50, 100 + j * 50, 50 * j + 200]);
  const csv = (r = rows) => head + '\n' + r.map((v) => v.join(',')).join('\n');
  const both = M.read(csv(), side);
  assert.deepEqual(
    both.first,
    M.grid.map((t) => t + 50),
  );
  assert.deepEqual(
    both.repeat,
    M.grid.map((t) => t + 150),
  );
  const before = M.infer(side, both.first).predicted.values;
  const changed = M.read(csv(rows.map(([t, v]) => [t, v, 500])), side);
  assert.deepEqual(M.infer(side, changed.first).predicted.values, before);
  const output = M.csv(fit, tree, both.repeat)
    .trim()
    .split('\r\n')
    .map((row) => row.split(','));
  assert.equal(output.length, 62);
  assert(output.every((row) => row.length === output[0].length));
  assert.equal(output[1][2], '200');
  assert.equal(output[0][2], M.columns(side)[2]);
  assert.equal(output[1][7], '70');
  assert.equal(output[1][8], '72');
  assert.throws(() => M.read(csv().replace('50,100', '50,=x'), side), /number/);
  assert.throws(() => M.read(csv().replace('50,100', '50,3099'), side), /speed/);
  assert.throws(() => M.read(csv().replace('50,100', '60,100'), side), /window/);
  assert.throws(() => M.read(csv().replace('100,150', '50,150'), side), /order/);
  assert.throws(() => M.read(csv().replace('100,150', '101,150'), side), /gap/);
  assert.throws(() => M.read('x'.repeat(262145), side), /format/);
}
for (const name of ['target', 'cmr', 'ultrasound', 'constrained']) {
  const net = M.network(name);
  near(net.residual, 0);
  for (let side = 0; side < 2; side++) {
    const fit = M.infer(side, M.example(side));
    for (const t of [50, 120, 500, 650]) {
      const f = M.time(net, fit, t);
      const v = net.run.at(side, t);
      near(f.physical.velocity, v.velocity);
      near((1000 * f.physical.flow) / f.physical.area, v.velocity);
      assert(f.beat >= 0 && f.beat < 1);
      assert.equal(f.cycle, 0);
    }
  }
}
const f = M.infer(1, M.example(1));
for (const rate of [45, 70, 93, 120, 160]) {
  const net = M.network('custom', { ...M.defaults(), rate });
  near(net.residual, 0);
  near(net.total, 72 * rate);
  const frame = (t) => M.time(net, f, t);
  near(frame(50).physical.distance, 0);
  near(frame(55).beat, 0);
  near(frame(342).beat, S.Ventricle.peak);
  assert(net.curves.every((c) => c.delay < net.period));
  for (let t = 52; t < 649; t += 13) {
    const a = frame(t),
      b = frame(t + 0.001),
      c = frame(t - 0.001);
    near((b.physical.distance - c.physical.distance) * 5e5, a.physical.velocity, 1e-5);
    assert(a.arterial >= 0 && a.arterial < 1);
    assert(a.beat >= 0 && a.beat < 1);
    assert.equal(a.cycle, Number(t >= net.period));
    assert.deepEqual(a.prediction, f.predicted.at(t));
  }
  if (net.period < 600) {
    const u = frame(50 + net.period);
    near(u.physical.distance, (u.physical.mean * net.period) / u.physical.area);
    near(u.physical.velocity, frame(50).physical.velocity);
    near(u.beat, 0);
    assert.notEqual(u.prediction.velocity, frame(50).prediction.velocity);
  }
}
for (const [key, [min, max]] of Object.entries(M.limits)) {
  for (const v of [min - 0.01, max + 0.01, NaN]) {
    assert.throws(() => M.network('custom', { ...M.defaults(), [key]: v }), /range/);
  }
}
assert.throws(() => M.network('custom', { ...M.defaults(), open: 120 }), /timing/);
assert.throws(() => M.network('custom', { ...M.defaults(), rate: 160, close: 375 }), /period/);
for (const yaw of [-1.27, -0.61, 0, 0.7, 1.27]) {
  const { project } = S.RenalLens.camera(310, 180, yaw, 0.46, 3.75);
  for (const x of [-10.5, 10.5]) {
    for (let k = 0; k < 360; k++) {
      const [u, v] = project(x, 4.41 * Math.sin(k), 4.41 * Math.cos(k));
      assert(u >= 6.999 && u <= 303.001 && v >= 5.999 && v <= 174.001);
    }
  }
}
