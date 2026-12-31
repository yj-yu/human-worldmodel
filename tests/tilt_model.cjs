'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const name of ['lv_data', 'lv', 'body', 'tilt_data', 'tilt', 'tilt_rig'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { TiltModel: M, TiltRig: R, Body: B, Ventricle: V, TiltData: D } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b);
const rows = {};
for (const [dir, base, update] of [
  ['up', [61, 89, 301, 117, 93, 76], [87, 64]],
  ['down', [90, 67, 287, 120, 91, 79], [62, 96]],
]) {
  const naive = M.solve({ dir }),
    prior = M.solve({ dir, base }),
    f = M.solve({ dir, base, update });
  assert.equal(f.times.length, 22);
  assert.equal(f.times[6], 25);
  assert.equal(f.times[7], 35);
  const pulse = M.solve({ dir, base, update: [update[0], null] });
  const stroke = M.solve({ dir, base, update: [null, update[1]] });
  f.times.forEach((t, k) => {
    const v = f.at(t);
    v.current.forEach((x, j) => near(x, f.after[k][j]));
    v.reference.forEach((x, j) => near(x, prior.at(t).current[j]));
    for (let j = 0; j < 6; j++) near(naive.at(t).current[j], v.avg[j]);
    if (k >= 7) for (let j = 0; j < 2; j++) near(v.current[j], update[j] + v.avg[j] - D[dir].avg[6][j]);
  });
  for (let t = -17; t <= 181; t += 0.25) {
    const x = f.at(t),
      p = pulse.at(t),
      s = stroke.at(t),
      v = prior.at(t);
    if (t <= 30) assert.deepEqual(x.current, v.current);
    for (let j = 0; j < 6; j++) {
      near(p.current[j], j === 0 ? x.current[j] : v.current[j]);
      near(s.current[j], j === 1 ? x.current[j] : v.current[j]);
      if (j > 1) near(x.current[j], v.current[j]);
    }
    const [rate, sv, lvet, sp, mp, dp, co] = x.current;
    near(co, (rate * sv) / 1000);
    assert.ok(sp >= mp && mp >= dp && dp > 0);
    assert.ok(x.qb + lvet < x.period);
    near(M.beat(x, 0).phase, 0);
    near(M.beat(x, x.qb / x.period).phase, 0);
    near(M.beat(x, (x.qb + lvet) / x.period).phase, V.peak);
    near(M.beat(x, (x.qb + lvet) / x.period).ejected, sv);
    near(M.beat(x, 1).phase, 1);
  }
  near(f.at(-f.duration).degree, dir === 'up' ? 0 : 70);
  near(f.at(0).degree, dir === 'up' ? 70 : 0);
  near(f.at(0).qb, f.qbEnd);
  const table = M.csv(f)
    .trim()
    .split('\r\n')
    .map((v) => v.split(','));
  assert.equal(table.length, 23);
  assert.ok(table.every((row) => row.length === 45));
  assert.ok(table.slice(1, 8).every((row) => row[8] === '' && row[9] === ''));
  assert.equal(Number(table[8][8]), update[0]);
  assert.equal(table[1][1], 'earlier_reference');
  rows[dir] = { base, update, before: f.before, after: f.after, summary: table[22] };
}
assert.ok(M.solve({ qb: 154 }).qbEnd > 154);
near(M.column(0, 1).mmHg, 0);
near(M.column(70, 1).mmHg, -73.265, 0.1);
assert.ok(M.column(70, R.delta(0)).mmHg < 0 && M.column(70, R.delta(2)).mmHg > 0);
for (const [w, h] of [
  [248, 311],
  [690, 400],
  [1110, 570],
])
  for (const yaw of [0.06, 0.56, 1.57, 2.75])
    for (const pitch of [0.17, 0.65, 1.52])
      for (const angle of [0, 24, 67, 70]) {
        const c = R.camera(w, h, angle, { yaw, pitch, zoom: 1 }),
          frame = B.frame(c.body, w, h);
        for (const [i, pt] of [
          [0, [0, 1.59, 0.034]],
          [1, [0.02, 1.303, 0.034]],
          [2, [0.086, 0.095, 0.034]],
        ]) {
          const [x, y, z] = frame.project(pt);
          const a = R.point(c, i);
          near(x, a[0]);
          near(y, a[1]);
          assert.ok(x > 0 && x < w && y > 0 && y < h);
          const coords = [(x - w / 2) / frame.scale - frame.x, (h / 2 - y) / frame.scale - frame.y, z];
          pt.forEach((v, j) =>
            near(
              v - (j === 1 ? 0.86 : 0),
              coords.reduce((r, q, k) => r + q * frame.m[3 * j + k], 0),
            ),
          );
        }
      }
for (const basis of [[1], [1, 0, 0, 0, 1, 0, 0, 0, -1], [1, 0, 0, 0, 0.5, 0, 0, 0, 0.5]])
  assert.throws(() => B.frame({ basis }, 300, 500));
assert.deepEqual(M.request('기립 보정 62 90 80 68'), M.request('tilt up 62,90,80,68'));
assert.equal(M.request('수평 복귀').dir, 'down');
assert.deepEqual(M.request('기립 검사 60 92 83').update, [83, null]);
assert.deepEqual(M.request('심장 박출 시점 131'), { dir: 'up', view: 'heart', qb: 131 });
assert.equal(M.request('meal pulse'), null);
assert.equal(M.request('기립 후 1분 걷기'), null);
for (const txt of [
  'tilt 14',
  '기립 실험 0 72',
  '기립 실험 69 90 80 82 300',
  '면접 심박 보정 160 75',
  'tilt up 60mL 85',
  'tilt -50 72',
  'tilt 60,, 93 fish',
])
  assert.ok(M.request(txt).invalid, txt);
for (const update of [[NaN, 67], [0, null], [-1, null], [null], [50, '70']])
  assert.throws(() => M.solve({ update }));
assert.throws(() => M.solve({ base: [66, 91, 310, 105, 120, 89] }), /pressure/);
assert.throws(() => M.solve({ base: [124, 84, 361, 120, 96, 67], qb: 215 }), /cycle/);
assert.ok(M.solve({ base: [60, 158, 310, 110, 80, 70] }).extrapolate);
const task = M.request('암산 심박 보정 110 75 95').task;
assert.ok(task.math);
near(M.interview(task).updated, 105.21058585);
assert.throws(() => M.interview({ earlyMs: 0 }));
process.stdout.write(JSON.stringify(rows));
