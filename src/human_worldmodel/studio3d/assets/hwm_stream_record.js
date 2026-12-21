/* Interactive replay of available measurements. A late measurement
 * invalidates only the affected suffix. An earlier forecast never changes.
 * The ledger and the checkpoints live for the lifetime of this panel. */
(function (S) {
  'use strict';
  const R = S.Stream,
    P = S.SensorReplay;
  const every = 5,
    hold = 24,
    visits = 30;
  const allowed = Object.freeze([0, 1, 3, 6, 12]);
  const clock = (m) => ((m % 1440) + 1440) % 1440;
  const check = (v, k) => {
    if (!v) throw new RangeError(k);
  };
  const within = (v, i) => v === null || (Number.isFinite(v) && v >= (i ? 35 : 40) && v <= (i ? 220 : 400));
  const empty = () => [null, null];
  // Explicit constant prehistory for a sensitivity check. The last 24
  // readings are supplied by the caller and do not depend on these levels.
  function practice(recent, levels, hours = 48) {
    check([2, 6, 12, 24, 48].includes(hours) && recent.length === hold && levels.length === 2, 'time');
    check(
      levels.every((v, i) => v !== null && within(v, i)),
      'bounds',
    );
    const n = hours * 12;
    return P.sensorRows(
      Array.from({ length: n }, (_, i) => {
        const end = (i - n + 1) * every;
        return [end, end, ...(i < n - hold ? levels : recent[i - n + hold])];
      }),
    );
  }
  function sourceRows(source) {
    const { start, arrivals } = source;
    check(start <= -120 && start >= -P.MAX_DAYS * 1440 && start % 5 === 0, 'coverage');
    const rows = Array.from({ length: -start / 5 }, () => ({ pair: empty(), at: empty() }));
    for (const v of arrivals) {
      check(
        v.end % 5 === 0 && v.end > start && v.end <= v.received && Number.isInteger(v.received) && v.received <= 0,
        'time',
      );
      const row = rows[(v.end - start) / 5 - 1];
      check(v.pair.length === 2 && v.pair.every(within), 'bounds');
      for (const j of [0, 1])
        if (v.pair[j] !== null) {
          check(row.at[j] === null, 'duplicate');
          row.pair[j] = v.pair[j];
          row.at[j] = v.received;
        }
    }
    return rows;
  }
  const read = (row, time) => row.pair.map((v, k) => (row.at[k] !== null && row.at[k] <= time ? v : null));
  const atTime = (rows, start, time, left) => rows.slice(left, (time - start) / every).map((z) => read(z, time));
  function open(source, now) {
    const rows = sourceRows(source),
      start = source.start;
    check(Number.isInteger(now) && now >= 0 && now < 1440, 'clock');
    const slots = [];
    for (let t = Math.ceil((start + 120) / visits) * visits; t <= 0; t += visits) {
      const prefix = atTime(rows, start, t, (t - start) / every - hold);
      if (R.support(prefix).eligible) slots.push(t === 0 ? 0 : t);
    }
    check(slots.length, 'coverage');
    function history(time, restore = 12) {
      check(slots.includes(time), 'time');
      const series = atTime(rows, start, time, 0);
      const facts = R.support(series);
      check(allowed.includes(restore) && (restore === 12 || facts.restorable), 'restore');
      for (let j = series.length - 12; j < series.length - restore; j++) series[j] = empty();
      return { time, start, now, clock: clock(now + time), restore, series, facts };
    }
    // Recovery only requires an eligible issue an hour earlier. In particular
    // the ordinary issue at time can be missing from slots.
    const revisions = Object.freeze(slots.filter((t) => t <= -60).map((t) => t + 60));
    function revision(time) {
      check(revisions.includes(time), 'time');
      return {
        time,
        start,
        now,
        clock: clock(now + time),
        series: atTime(rows, start, time, 0),
        anchor: history(time - 60),
      };
    }
    function outcomes(time, through) {
      check(
        (slots.includes(time) || revisions.includes(time)) &&
          Number.isInteger(through) &&
          through >= time &&
          through <= 0,
        'time',
      );
      return Array.from({ length: hold }, (_, j) => {
        const z = rows[(time - start) / every + j];
        return z ? read(z, through) : empty();
      });
    }
    return Object.freeze({ slots: Object.freeze(slots), history, revisions, revision, outcomes, start, now });
  }
  const match = (a, b) => a[0] === b[0] && a[1] === b[1];
  function create() {
    let cache = null;
    function* encode(record, basic) {
      const [name, window] = R.config(basic);
      const { series, clock: issue, now, start } = record;
      const initial = clock(now + start);
      const checkpoints = new Map();
      let i = 0,
        state = R.begin(name, initial);
      if (cache && cache.initial === initial && cache.name === name) {
        let common = 0;
        while (common < Math.min(series.length, cache.rows.length) && match(series[common], cache.rows[common]))
          common++;
        for (const [p, s] of cache.checkpoints) {
          if (p > common) break;
          checkpoints.set(p, s);
          i = p;
          state = s;
        }
      }
      const reused = i;
      for (; i < series.length; i++) {
        state = R.update(name, state, series[i]);
        if ((i + 1) % 12 === 0 || i === series.length - 1) {
          checkpoints.set(i + 1, state);
          yield (i + 1) / series.length;
        }
      }
      check(state.clock === issue, 'clock');
      const end = series.slice(-hold);
      const other = R.recent(window, issue, end);
      const reset = R.recent(name, issue, end);
      let summary;
      if (!basic && S.RevisionData) {
        const boundary = series.length - hold;
        const offset = boundary - (boundary % 12);
        let prefix = offset ? checkpoints.get(offset) : R.begin(name, initial);
        for (let j = offset; j < boundary; j++) prefix = R.update(name, prefix, series[j]);
        summary = R.summary(prefix, end);
      }
      cache = { name, initial, rows: series.map((z) => z.slice()), checkpoints };
      return { name, window, state, other, reset, summary, reused };
    }
    function load(record, basic = false) {
      const steps = encode(record, basic);
      let q;
      do {
        q = steps.next();
      } while (!q.done);
      return q.value;
    }
    async function loadAsync(record, basic = false, { stop = () => false, progress = () => {} } = {}) {
      const steps = encode(record, basic);
      let last = performance.now();
      for (;;) {
        if (stop()) return null;
        const q = steps.next();
        if (q.done) return q.value;
        if (performance.now() - last > 16) {
          progress(q.value);
          await new Promise((resolve) => setTimeout(resolve, 0));
          last = performance.now();
        }
      }
    }
    return Object.freeze({
      load,
      loadAsync,
      clear() {
        cache = null;
      },
    });
  }
  function compare(snapshot, actions = null) {
    const { name, window, state, other, reset } = snapshot;
    const args = actions === null ? [R.blank(), 'H'] : [actions, 'F'];
    return {
      stream: R.predict(name, state, ...args),
      ...(snapshot.summary ? { summary: R.predict('summary', snapshot.summary, ...args) } : {}),
      window: R.predict(window, other, ...args),
      reset: R.predict(name, reset, ...args),
      hold: Array.from({ length: hold }, () =>
        state.level.map((v, i) => S.RolloutData.model.center[i] + v * S.RolloutData.model.scale[i]),
      ),
    };
  }
  S.StreamRecord = Object.freeze({ practice, open, create, allowed, compare });
})(globalThis.HWMStudio);
