/* Check the browser network against the frozen simulator experiment and
 * time both search paths in Node. Input generation is outside the timer. */
'use strict';
const assert = require('node:assert/strict');
const { decisions } = require('./home_forecast.cjs');
for (const mod of ['home_forecast_data', 'home_search', 'home_sun', 'home_archive'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeLiving: L,
  HomeSearch: N,
  HomeForecast: X,
  HomeForecastData: fit,
  HomeDay: H,
  HomeArchive: A,
  HomePlayer: P,
  Dynamics: D,
} = globalThis.HWMStudio;

function trial({ group, position }, odd, challenge) {
  const { day, plan } = group;
  function measure(useModel) {
    const start = performance.now();
    const batch = L.menu(day, position, useModel ? { ...plan, search: 'shortlist' } : plan);
    batch.rows = batch.rows.filter(
      ({ job }) =>
        job.input.kind !== 'meal' ||
        D.offered(job.input).items.every((x) => ['apple', 'pie'].includes(x.id) === challenge),
    );
    if (batch.rows.length <= 4) batch.plan = { ...batch.plan, search: 'compare' };
    let n = 0;
    for (const r of batch.rows) {
      const evaluate = r.evaluate;
      r.evaluate = () => {
        n++;
        return evaluate();
      };
    }
    const result = useModel
      ? N.screen(batch)
      : { rows: batch.rows.map((row) => L.assess(batch, row, L.state(row.evaluate(), plan))) };
    if (result.reason) throw Error(result.reason + ' ' + JSON.stringify(day.events));
    const ordered = result.rows.sort((a, b) => a.score - b.score);
    return { ms: performance.now() - start, n, ordered };
  }
  const a = measure(odd),
    b = measure(!odd);
  const full = odd ? b : a,
    fast = odd ? a : b;
  assert.equal(full.n, group.rows.length);
  assert.equal(fast.n, 4);
  const chosen = fast.ordered[0],
    reference = full.ordered[0];
  for (const r of fast.ordered) {
    const other = full.ordered.find((x) => JSON.stringify(x.job) === JSON.stringify(r.job));
    assert.deepEqual(r.after, other.after);
    assert.equal(r.score, other.score);
  }
  const same = (a, b) => JSON.stringify(a.job) === JSON.stringify(b.job);
  return {
    ms: [full.ms, fast.ms],
    calls: [full.n, fast.n],
    hit: same(chosen, reference),
    direct: same(
      fast.ordered.find((x) => x.model.rank === 1),
      reference,
    ),
    gap: chosen.score - reference.score,
  };
}
function benchmark() {
  let i = 0;
  for (const input of decisions('dev', 32)) trial(input, !!(i++ % 2), false);
  const report = {};
  for (const split of ['ordinary', 'challenge']) {
    const results = Array.from(decisions(split), (d, i) => trial(d, !!(i % 2), split === 'challenge'));
    const t = fit.trials[split];
    const times = [0, 1].map((k) => results.map((x) => x.ms[k]).sort((a, b) => a - b));
    const count = (key) => results.filter((x) => x[key]).length;
    const sum = (values) => values.reduce((a, b) => a + b, 0);
    const calls = [0, 1].map((k) => sum(results.map((x) => x.calls[k])));
    const peak = Math.max(...results.map((x) => x.gap));
    assert.equal(results.length, t.total);
    assert.equal(count('hit'), t.same);
    assert.deepEqual(calls, [t.all, t.solves]);
    assert(Math.abs(peak - t.maxRegret) < 1e-8);
    report[split] = {
      decisions: results.length,
      hit: count('hit'),
      direct: count('direct'),
      peak,
      calls,
      median_ms: times.map((x) => (x[x.length / 2] + x[x.length / 2 - 1]) / 2),
      total_ms: times.map(sum),
    };
  }
  return report;
}
function predictions() {
  for (const split of ['ordinary', 'challenge']) {
    for (const { group } of decisions(split)) {
      const values = N.propose(group, X.read(group.base.evaluate(), group.plan));
      console.log(JSON.stringify(values.map((x) => x.output)));
    }
  }
}
function rollouts(count = 96) {
  const rng = require('./home_forecast.cjs').random(250310);
  const input = require('./home_forecast.cjs').start;
  const stats = {
    sessions: 0,
    steps: 0,
    proposed: 0,
    full: 0,
    walk: 0,
    remaining: 0,
    reused: 0,
    washed: 0,
    peak: 0,
  };
  for (let i = 0; i < count; i++) {
    const source = input(i, rng, i % 3 === 1);
    let day = source.group.day,
      position = source.position,
      previous = null;
    const plan = L.start(day, { ...source.group.plan.goal, minutes: 180, search: 'shortlist' });
    let n = 0;
    while (day.at < plan.end) {
      const c = L.decide(day, position, plan, previous);
      assert(c && n++ < 360);
      stats.steps++;
      if (c.search.reason) stats.full++;
      else {
        stats.proposed++;
        assert(c.rows.length === 4 && c.best.model.keep);
      }
      const { best } = c;
      const next = L.visit(day, position, best.job);
      if (best.job.id === 'window') assert(previous?.job.id !== 'window');
      else assert(next.day.at > day.at);
      assert.equal(next.day.at, best.end);
      assert(best.end <= plan.end && next.day.events.length <= D.maxEvents);
      assert(Math.abs(next.day.metres - day.metres - best.metres) < 1e-6);
      const left = H.leftovers(day);
      if (left.length) stats.remaining++;
      const e = best.job.input;
      if (e.resumeAt != null) {
        const plate = left.find((p) => p.at === e.resumeAt);
        assert(plate && plate.left >= e.duration);
        assert.equal(
          H.leftovers(next.day).find((p) => p.at === e.resumeAt)?.left ?? 0,
          plate.left - e.duration,
        );
        stats.reused++;
      }
      if (e.kind === 'dishes') {
        assert.equal(H.sinkLoad(next.day).minutes, H.sinkLoad(day).minutes - e.duration);
        stats.washed++;
      }
      day = next.day;
      position = next.position;
      previous = best;
      stats.peak = Math.max(stats.peak, day.events.length);
    }
    assert.equal(day.at, plan.start + 180);
    const walks = day.log.filter((r) => r.id === 'walk').length;
    assert(Math.abs(day.metres - day.pending - H.strideMinute * walks) < 1e-6);
    stats.walk += walks;
    const copy = A.load(A.dump({ day, player: { ...P.initial(), p: position }, lights: 'auto' })).day;
    assert.deepEqual(day.run.data, copy.run.data);
    assert.deepEqual(H.dishQueue(day), H.dishQueue(copy));
    assert.deepEqual(H.leftovers(day), H.leftovers(copy));
    assert.deepEqual(L.state(day, plan), L.state(copy, plan));
    stats.sessions++;
  }
  return stats;
}
if (process.argv.includes('--outputs')) predictions();
else if (process.argv.includes('--rollouts')) console.log(JSON.stringify(rollouts()));
else console.log(JSON.stringify(benchmark()));
