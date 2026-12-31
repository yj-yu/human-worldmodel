'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'math gait_data gait_rig stairs_knee gas_data gas_model effort_data effort_response early_data early_response effort_task effort_run effort_limb effort_plot'.split(
  ' ',
))
  require(root + key + '.js');
const { EffortPlot: P, EffortRun: R, EffortData: D } = globalThis.HWMStudio;
const check = (html) => assert.doesNotMatch(html, /NaN|undefined|Infinity|object Object|\bnull\b/);
for (const seconds of [-120, -90, -60, -30, 0, 15, 30, 45, 60, 90, 120])
  assert.equal(P.elapsed(P.axis(seconds)), seconds);
for (const sec of [0, 15, 30, 60, 90, 120]) assert.notEqual(P.clock(sec - 0.01), P.clock(sec));
assert.equal(P.elapsed(17), null);
assert.equal(P.elapsed(516), null);
assert.equal(P.elapsed(NaN), null);
for (const t of [(ko, en) => en, (ko) => ko]) {
  const c = P.words(t);
  for (const dataset of ['switch', 'steady', 'transfer']) {
    for (const trial of ['zero', 'sensor', 'blind', 'minute']) {
      for (const j of [0, 1, 2, 3, 4]) {
        const body = P.study(t, c, j, trial, dataset);
        check(body);
        assert.equal(body.includes('MAE'), trial !== 'blind' || dataset === 'switch');
      }
    }
  }
  for (const k of R.groups) {
    const run = R.group(k);
    for (const initial of R.first) {
      const v = R.snapshot(run, 120, { initial });
      check(P.chart(t, c, v, 4) + P.detail(t, c, v, 4));
      assert.equal(R.score(v, v.active, 4).n, 4);
    }
    for (const blind of [false, true])
      for (const s of [-30, 0, 14.99, 15, 29.99, 30, 59.99, 60, 89.99, 90, 120]) {
        const v = R.snapshot(run, s, { blind, input: 'emg', update: 'joint' });
        const m = P.matrix(t, c, v, 0);
        check(m + P.trace(t, c, v, 0));
        assert.equal((m.match(/data-ef-site=/g) || []).length, 8);
        for (const j of [0, 1, 2, 3, 4]) {
          const detail = P.detail(t, c, v, j);
          check(P.chart(t, c, v, j) + detail);
          const row = [...detail.matchAll(/<tr data-bin="\d">(.+?)<\/tr>/gs)];
          assert.equal(row.length, 4);
          for (let i = 0; i < 4; i++) {
            const cells = [...row[i][1].matchAll(/<td>(.+?)<\/td>/g)].map((x) => x[1]);
            assert.equal(cells.length, 4);
            assert.equal(cells[0] === '—', s < 0 || (blind && i < 2));
            assert.equal(cells[2] === '—', s < (i + 1) * 30);
            assert.equal(cells[3] === '—', s < (i + 1) * 30 || (blind && i < 2));
          }
          if (s === 120 && !blind) {
            const truth = D.replay[k].revised.joint.mae;
            assert.equal(R.score(v, v.active, j).mae, (truth[0][j] + truth[1][j]) / 2);
          }
        }
      }
  }
}
