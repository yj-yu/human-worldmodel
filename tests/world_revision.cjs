/* Synthetic streams only. Delayed columns and empty times are deliberate. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const asset = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
globalThis.HWMStudio = {};
for (const id of 'rollout_data rollout replay sensor_gru stream_data revision_data stream stream_record revision'.split(
  ' ',
))
  require(path.join(asset, 'hwm_' + id + '.js'));
const { Stream: T, StreamRecord: R, Revision: U, SensorReplay: P } = globalThis.HWMStudio;
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const pair = (i) => [106 + 20 * Math.sin(0.1 * i), 74 + 12 * Math.cos(0.19 * i)];
const source = (rows) => P.sensorRows(rows);
const rows = seq(101, (i) => [(i - 100) * 5, (i - 100) * 5, ...pair(i)]);
const clock = 35;
const tape = (a) => R.open(source(a), clock);
const full = tape(rows);
const infer = (x) => R.compare(R.create().load(x));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, [a, b]);

async function recover() {
  const original = structuredClone(rows);
  const runner = U.recovery();
  const issues = full.revisions;
  assert.equal(issues.at(-1), 0);
  const ago = infer(full.history(-60)),
    now = infer(full.history(0));
  assert.throws(() => full.revision(-29), /time/);
  assert.throws(() => U.reveal(full.revision(0), 'other'), /condition/);
  for (const condition of U.conditions) {
    const { paths: p, bridge, record: z } = await runner.run(full, 0, condition);
    assert.equal(z.anchor.clock, 1415);
    assert.equal(z.clock, 35);
    assert.deepEqual([...bridge.archive, ...p.archive], ago.window);
    assert.deepEqual([...bridge.prior_stream, ...p.prior_stream], ago.stream);
    assert.deepEqual(z.late, [0, 0]);
    const baseline = infer(z);
    assert.deepEqual(p.stream, baseline.stream.slice(0, 12));
    assert.deepEqual(p.restart, baseline.window.slice(0, 12));
    if (condition === 'none') {
      assert.deepEqual(z.seen, [0, 0]);
      assert.equal(z.eligible, false);
      assert.deepEqual(p.archive, p.continue);
      assert.deepEqual(p.prior_stream, p.stream);
      assert.notDeepEqual(p.archive, p.restart);
    } else if (condition === 'all') {
      assert.deepEqual(z.seen, [12, 12]);
      assert.equal(z.eligible, true);
      assert.deepEqual(p.stream, now.stream.slice(0, 12));
    } else if (condition === 'glucose' || condition === 'pulse') {
      assert.deepEqual(z.seen, condition === 'glucose' ? [12, 0] : [0, 12]);
      const changed = rows.map(([a, b, g, h]) => [
        a,
        b,
        a > -60 && condition === 'pulse' ? 225 : g,
        a > -60 && condition === 'glucose' ? 145 : h,
      ]);
      assert.deepEqual((await runner.run(tape(changed), 0, condition)).paths, p);
    }
  }
  assert.deepEqual(rows, original);
  const old = await runner.run(full, -90, 'all');
  const changed = rows.map(([a, b, g, h]) => (a > -90 ? [a, b, 190, 112] : [a, b, g, h]));
  assert.deepEqual((await runner.run(tape(changed), -90, 'all')).paths, old.paths);
  assert.notDeepEqual(tape(changed).outcomes(-90, 0), full.outcomes(-90, 0));
  assert.equal(await runner.run(full, 0, 'none', { stop: () => true }), null);
  runner.clear();
  // No ordinary issue at T. Its outcomes are still accessible for scoring.
  const noSignal = tape(rows.filter((a) => a[0] <= -60));
  assert.ok(!noSignal.slots.includes(0));
  assert.ok(noSignal.revisions.includes(0));
  const end = await runner.run(noSignal, 0, 'all');
  assert.deepEqual(end.paths, (await runner.run(full, 0, 'none')).paths);
  assert.equal(end.record.facts.restorable, false);
  assert.equal(end.record.facts.eligible, false);
  assert.deepEqual(noSignal.outcomes(0, 0)[0], [null, null]);
  await assert.rejects(runner.run(noSignal, 0, 'glucose'), /incomplete/);
  const two = R.open(R.practice(seq(24, pair), [99, 70], 2), clock);
  assert.deepEqual(two.revisions, []);
  assert.deepEqual(infer(two.history(0)).reset, infer(two.history(0)).stream);
}

async function late() {
  const before = rows.map(([at, r, g, h]) => [at, r, g, at === -75 ? null : h]);
  const after = [...before, [-75, -23, null, 126]];
  const runner = U.recovery();
  const a = await runner.run(tape(before), 0, 'none');
  const b = await runner.run(tape(after), 0, 'none');
  assert.deepEqual(b.record.late, [0, 1]);
  assert.deepEqual(b.paths.archive, a.paths.archive);
  assert.deepEqual(b.paths.prior_stream, a.paths.prior_stream);
  assert.notDeepEqual(a.paths.continue, b.paths.continue);
  assert.notDeepEqual(a.paths.stream, b.paths.stream);
  assert.deepEqual(b.paths.stream, infer(tape(after).history(0, 0)).stream.slice(0, 12));
  for (const base of U.bases) {
    const left = U.personal(source(before), clock, base);
    const right = await U.personalAsync(source(after), clock, base);
    assert.deepEqual(left.frames.slice(0, -1), right.frames.slice(0, -1));
    const p = right.frames.at(-1);
    assert.equal(p.prior[2][1], left.frames.at(-1).prior[2][1] + 1);
    assert.equal(p.prior[2][0], left.frames.at(-1).prior[2][0]);
    assert.notDeepEqual(p.fixed, left.frames.at(-1).fixed);
    const ma = U.scores(left, 15, 1, -30),
      mb = U.scores(right, 15, 1, -30);
    assert.deepEqual(ma, mb);
    assert.equal(U.scores(right, 15, 1, 0).n, ma.n + 2);
    const early = U.scores(right, 120, 0, right.frames[0].at);
    assert.deepEqual(early, { n: 0, raw: null, linear: null, offset: null });
  }
}

async function personal() {
  const data = source(rows);
  const lag = rows.flatMap(([at, r, g, h], i) => [
    [at, r, g, null],
    [at, Math.min(0, r + ((i * 19) % 38)), null, h],
  ]);
  const delayed = tape(lag);
  assert.deepEqual(U.personal(data, clock, 'fixed'), P.run(data, clock));
  assert.throws(() => U.personal(data, clock, 'correction'), /base/);
  assert.equal(await U.personalAsync(data, clock, 'fixed', { stop: () => true }), null);
  for (const base of U.bases) {
    const log = U.personal(data, clock, base);
    assert.deepEqual(
      log.frames.map((z) => z.at),
      full.slots,
    );
    const first = log.frames[0];
    assert.deepEqual(first.fixed, first.linear);
    assert.deepEqual(first.fixed, first.offset);
    for (const [i, f] of log.frames.entries()) {
      const ref = infer(full.history(f.at));
      if (base !== 'fixed') assert.deepEqual(f.fixed, ref[base]);
      for (const k of [0, 1])
        for (const j of [0, 5, 11, 23]) {
          const obs = log.frames.slice(0, i).filter((z) => z.at + (j + 1) * 5 <= f.at);
          const scale = k ? 15 : 20;
          const sum = obs.reduce((q, z) => {
            const next = log.received.get(z.at + 5 * (j + 1)).pair[k];
            return q + Math.min(2, Math.max(-2, (next - z.fixed[j][k]) / scale));
          }, 0);
          assert.equal(obs.length, f.prior[j][k]);
          close(f.offset[j][k], f.fixed[j][k] + scale * Math.min(1, Math.max(-1, sum / (obs.length + 32))));
          assert.ok(Math.abs(f.linear[j][k] - f.fixed[j][k]) <= scale + 1e-9);
        }
    }
    const present = U.personal(source(lag), clock, base);
    for (const f of present.frames)
      if (base !== 'fixed') assert.deepEqual(f.fixed, infer(delayed.history(f.at))[base]);
  }
  // Sensor statistics alone must not carry a recurrent state across the boundary.
  const before = T.recent('stream', 120, seq(24, pair)),
    last = seq(24, (j) => pair(j + 26));
  const poison = { ...before, h: before.h.map((a) => a.map(() => 9999)) };
  const a = T.summary(before, last);
  assert.deepEqual(T.summary(poison, last), a);
  assert.notDeepEqual(T.summary({ ...before, moments: Array(6).fill(0) }, last).h, a.h);
  assert.throws(() => T.summary(before, last.slice(1)), /history/);
}
(async () => {
  await recover();
  await late();
  await personal();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
