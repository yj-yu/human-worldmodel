/* Online weight for a proposed action path. Compute both forecasts from
 * exactly the same sensor state. Judge a change only when its target arrives.
 * The weight scales a shift. It has no interpretation as a probability.
 * See PROPOSAL_PROTOCOL.md for the retrospective information experiments. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    { scale } = S.RolloutData.model;
  const { horizon, step } = R;
  const blank = () => ({ meals_known: false, dose_known: false, activity_known: false, sleep_known: false });
  const list = (fn) => Array.from({ length: horizon }, (_, i) => fn(i));
  const table = (fn) => list((i) => [fn(i, 0), fn(i, 1)]);
  const bound = (v, a, b) => Math.min(b, Math.max(a, v));
  const check = (ok, msg) => {
    if (!ok) throw new RangeError(msg);
  };

  // Consecutive events arrive in local clock order. At a given lead a
  // target can resolve only one forecast. Holding pending inputs by target
  // also handles delayed or independently arriving glucose and pulse.
  function* stream(log, propose, { start = log.start } = {}) {
    const stats = table(() => ({ xx: 4, xz: 0, n: 0 })),
      pending = new Map();
    const frames = [],
      byTime = new Map();
    const arrivals = [];
    for (const [end, sample] of log.received) {
      for (const k of [0, 1]) {
        const time = sample.times[k];
        if (Number.isInteger(time)) arrivals.push({ end, time, k, y: sample.pair[k] });
      }
    }
    arrivals.sort((a, b) => a.time - b.time || a.end - b.end);
    let next = 0;
    function ingest(through) {
      while (next < arrivals.length && arrivals[next].time <= through) {
        const { end, k, y } = arrivals[next++];
        const waiting = pending.get(end);
        if (!waiting) continue;
        for (const { i, f } of waiting) {
          const x = (f.literal[i][k] - f.history[i][k]) / scale[k];
          if (x === 0) continue;
          const z = bound((y - f.history[i][k]) / scale[k], -2, 2);
          const s = stats[i][k];
          s.xx += x * x;
          s.xz += x * z;
          s.n++;
        }
        // At most 24 small entries per target. Leave each pending list
        // intact for the other channel, which may arrive at a later time.
      }
    }
    for (const [n, frame] of log.frames.entries()) {
      const { at } = frame;
      if (at < start) continue;
      ingest(at);
      const bins = propose(at);
      check(Array.isArray(bins) && bins.length === horizon, 'bins');
      const first = bins.findIndex((b) => b.meals_known || b.activity_known || b.sleep_known);
      const history = frame.linear;
      let literal = history;
      if (first >= 0) {
        const h = R.prime(frame.clock, frame.history, list(blank));
        const values = R.forecast(h, bins).values;
        literal = table((i, k) => history[i][k] + (values[i][k] - frame.fixed[i][k]));
      }
      const prior = table((i, k) => stats[i][k].n);
      const weight = table((i, k) => bound(stats[i][k].xz / stats[i][k].xx, 0, 1));
      const weighted = table((i, k) => history[i][k] + weight[i][k] * (literal[i][k] - history[i][k]));
      const f = { at, history, literal, weighted, prior, weight, first };
      frames.push(f);
      byTime.set(at, f);
      if (first >= 0)
        for (let i = first; i < horizon; i++) {
          const end = at + (i + 1) * step;
          if (end > 0) break;
          if (!pending.has(end)) pending.set(end, []);
          pending.get(end).push({ i, f });
        }
      yield (n + 1) / log.frames.length;
    }
    return { frames, byTime };
  }
  function run(log, propose, options) {
    const it = stream(log, propose, options);
    let x;
    do {
      x = it.next();
    } while (!x.done);
    return x.value;
  }
  async function runAsync(log, propose, { stop = () => false, progress = () => {}, ...options } = {}) {
    const it = stream(log, propose, options);
    let last = performance.now();
    for (;;) {
      if (stop()) return null;
      const x = it.next();
      if (x.done) return x.value;
      if (performance.now() - last >= 18) {
        progress(x.value);
        await new Promise((resolve) => setTimeout(resolve, 0));
        last = performance.now();
      }
    }
  }
  function evaluations(log, run, h, k, through = 0) {
    const i = h / step - 1;
    return S.SensorReplay.evaluations(log, h, k, through).flatMap((r) => {
      const f = run.byTime.get(r.at);
      if (!f) return [];
      return [
        {
          ...r,
          history: f.history[i][k],
          literal: f.literal[i][k],
          weighted: f.weighted[i][k],
          affected: f.first >= 0 && i >= f.first,
          weight: f.weight[i][k],
          updates: f.prior[i][k],
        },
      ];
    });
  }
  S.Proposals = Object.freeze({ run, runAsync, evaluations, blank });
})(globalThis.HWMStudio);
