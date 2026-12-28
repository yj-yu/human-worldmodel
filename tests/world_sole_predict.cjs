'use strict';
const assert = require('node:assert/strict');
for (const k of ['sole_data', 'sole_predict_data', 'sole_predict', 'sole_predict_plot'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { SolePredict: M, SolePredictPlot: G } = HWMStudio;
const out = [];
const close = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
assert.equal(M.construct('constructor', {}), null);
assert.equal(M.construct('R', { target: 'unknown', rule: 'constructor', k: 4 }).coefficient, 0.663473);
assert.equal(M.sanitize({ target: 'fast', rule: 'adaptive' }).rule, 'fixed');
assert.equal(M.sanitize({ forward: 100, medial: -10 }).forward, 15);
assert.equal(M.sanitize({ forward: 100, medial: -10 }).medial, -8);
assert.equal(M.sanitize({ roll: Infinity }).roll, 0);
assert.equal(M.sanitize({ roll: -7.238 }).roll, -7.2);
for (const side of ['L', 'R']) {
  const map = (u, v) => [30 + 1.7 * u, 50 + (side === 'R' ? 1 : -1) * 1.7 * v];
  const d = G.displacement(map, { width: 160, height: 68 }, 8.5, 4.25);
  close(d[0], 10);
  close(d[1], side === 'R' ? 5 : -5);
  const one = M.template(side);
  const r = M.parse(one);
  assert.equal(r.k, 1);
  assert.deepEqual(r.mean, M.construct(side, {}).source);
  const sample = one.trim().split('\n');
  for (const malformed of [
    one.replace('10,', '12,'),
    one.slice(0, -28),
    one.replace('1,10,', '1,12,'),
    one.replace('1,10,', '1,10,=1+1,'),
    one.replace(/1,10,[^\n]*/, '1,10,120,40'),
    one.replace(/1,10,[^\n]*/, '1,10,170,1'),
    one.replace(/1,10,[^\n]*/, '1,10,Infinity,1'),
    one.replace('pass', 'name'),
    ' '.repeat(66000) + one,
    one + one,
    one + '\n2,20,0,0',
    null,
  ])
    assert.equal(M.parse(malformed), null);
  const all = [sample[0]];
  for (let pass = 1; pass <= 8; pass++) {
    all.push(...sample.slice(1).map((line) => line.replace(/^1,/, pass + ',')));
    const record = M.parse(all.join('\r\n'));
    if (!M.counts.includes(pass)) assert.equal(record, null);
    else {
      assert.equal(record.k, pass);
      const local = M.construct(side, { target: 'slow', k: record.k, forward: 5 }, record.mean);
      assert.equal(local.recorded, true);
      close(local.source[25][0], r.mean[25][0]);
      close(local.source[72][1], r.mean[72][1]);
      assert.equal(M.report(local).trim().split('\n').length, 82);
    }
  }
  const twist = M.construct(side, { roll: 10 });
  const sx = (g) => g.reduce((s, v) => s + v[0], 0) / g.length;
  close(sx(twist.source), sx(r.mean));
  close(twist.source[0][0], r.mean[0][0] - 10);
  close(twist.source[80][0], r.mean[80][0] + 10);
  for (const target of ['slow', 'fast']) {
    for (const rule of M.methods(target)) {
      for (const k of target === 'fast' ? [1] : M.counts) {
        const a = M.construct(side, { target, rule, k, forward: 7.2, medial: -1.6 });
        for (const time of [9.9, 91, NaN, Infinity, null]) assert.equal(M.at(a, time), null);
        const t = M.at(a, 46.25);
        for (const index of [0, 1]) {
          close(t.predicted[index], a.predicted[36][index] * 0.75 + a.predicted[37][index] * 0.25);
          close(t.delta[index], t.predicted[index] - t.source[index]);
          close(M.at(a, 90).source[index], a.source[80][index]);
        }
        const paths = G.geometry(a, map);
        assert.equal(paths.length, 7);
        assert.ok(paths.every((p) => p.startsWith('M') && !/Infinity|NaN/.test(p)));
        if (rule === 'copy') assert.equal(paths[2], paths[4]);
        if (rule === 'mean') assert.equal(paths[4], paths[6]);
        out.push([side, target, rule, k, a.coefficient, a.predicted]);
      }
    }
  }
}
process.stdout.write(JSON.stringify(out));
