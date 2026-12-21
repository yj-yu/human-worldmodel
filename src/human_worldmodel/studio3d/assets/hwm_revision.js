/* Compare old and new forecasts at the SAME target time. Future readings
 * never enter a branch. See RECOVERY_PROTOCOL.md and PERSONAL_PROTOCOL.md. */
(function (S) {
  'use strict';
  const R = S.Stream,
    P = S.SensorReplay;
  const conditions = Object.freeze(['none', 'last_5', 'last_15', 'last_30', 'all', 'glucose', 'pulse']);
  const bases = Object.freeze(['fixed', 'window', 'summary', 'stream']);
  const weights = Object.freeze({
    fixed: S.RolloutData.model,
    ...S.StreamData.models,
    summary: S.RevisionData.model,
  });
  const check = (ok, k) => {
    if (!ok) throw new RangeError(k);
  };
  const missing = () => [null, null];
  const hour = 12;
  const width = 24;
  const tail = (path) => path.slice(0, hour);
  const atA = (path) => path.slice(hour);
  const gap = { none: 0, last_5: 1, last_15: 3, last_30: 6, all: 12, glucose: 12, pulse: 12 };
  function reveal(frame, condition) {
    check(conditions.includes(condition), 'condition');
    const { series, anchor } = frame;
    const n = anchor.series.length;
    check(
      frame.time === anchor.time + 60 && series.length === n + hour && R.support(anchor.series).eligible,
      'anchor',
    );
    const facts = R.support(series);
    const restore = gap[condition];
    check(condition === 'all' || facts.restorable, 'incomplete');
    const late = [0, 0];
    for (let i = 0; i < n; i++)
      for (const k of [0, 1]) {
        const old = anchor.series[i][k];
        if (old !== null) check(old === series[i][k], 'revision');
        else if (series[i][k] !== null) late[k]++;
      }
    const visible = series.map((p, i) => {
      if (i < n) return p.slice();
      if (i < series.length - restore) return missing();
      if (condition === 'glucose') return [p[0], null];
      if (condition === 'pulse') return [null, p[1]];
      return p.slice();
    });
    const seen = [0, 1].map((k) => visible.slice(-hour).filter((p) => p[k] !== null).length);
    return {
      ...frame,
      facts,
      series: visible,
      condition,
      late,
      seen,
      restore,
      eligible: R.support(visible).eligible,
    };
  }
  // Never change an issued archive. If a sample dated before A arrived
  // after A, the current paths alone can recompute the affected suffix.
  function compare(view, earlier, current) {
    const { anchor, series } = view;
    check(earlier.state.clock === anchor.clock && current.state.clock === view.clock, 'alignment');
    const old = R.predict('window', earlier.other);
    const before = R.predict('stream', earlier.state);
    let held = R.recent('window', anchor.clock, series.slice(-width - hour, -hour));
    for (const pair of series.slice(-hour)) held = R.update('window', held, pair);
    const paths = {
      archive: atA(old),
      prior_stream: atA(before),
      stream: tail(R.predict('stream', current.state)),
      restart: tail(R.predict('window', current.other)),
      continue: tail(R.predict('window', held)),
    };
    return {
      paths,
      bridge: { archive: tail(old), prior_stream: tail(before) },
      state: current.state,
      record: view,
    };
  }
  function recovery() {
    const scan = S.StreamRecord.create();
    let anchor = null,
      stamp = null;
    return Object.freeze({
      async run(tape, time, condition, { stop = () => false, progress = () => {} } = {}) {
        const view = reveal(tape.revision(time), condition);
        const check = { stop, progress: (q) => progress(q * 0.92) };
        const cached = stamp?.tape === tape && stamp.time === time;
        const previous = cached ? anchor : await scan.loadAsync(view.anchor, false, check);
        if (stop()) return null;
        stamp = { tape, time };
        anchor = previous;
        const current = await scan.loadAsync(view, false, { stop, progress: (q) => progress(0.92 + 0.08 * q) });
        if (stop()) return null;
        return compare(view, previous, current);
      },
      clear() {
        scan.clear();
        stamp = anchor = null;
      },
    });
  }
  // Each run owns its own predictor, prior counts and ridge matrices.
  // Snapshots at j are states *through* bin j and precede reading j+1.
  function predictor(base, start, now) {
    check(bases.includes(base), 'base');
    if (base === 'fixed') return null;
    const rows = Array.from({ length: -start / 5 }, missing);
    const history = [R.begin('stream', start + now)];
    function accept(end, values) {
      const j = (end - start) / 5 - 1;
      rows[j] = values;
      if (history.length > j + 1) history.length = j + 1;
    }
    function infer(recent, stamp, at) {
      if (base === 'window') return R.predict(base, R.recent(base, stamp, recent));
      const end = (at - start) / 5 - (base === 'summary' ? width : 0);
      for (let j = history.length - 1; j < end; j++) history.push(R.update('stream', history[j], rows[j]));
      const state = base === 'stream' ? history[end] : R.summary(history[end], recent);
      check(state.clock === stamp, 'alignment');
      return R.predict(base, state);
    }
    return { accept, infer };
  }
  function personal(source, now, base = 'summary') {
    return P.run(source, now, { predictor: predictor(base, source.start, now) });
  }
  function personalAsync(source, now, base = 'summary', { progress, stop } = {}) {
    return P.runAsync(source, now, { predictor: predictor(base, source.start, now), progress, stop });
  }
  function scores(log, horizon, k, through) {
    // Cut off both the issue stream and the observed outcomes at this time.
    const rows = P.evaluations(log, horizon, k, through).filter((z) => z.observed !== null);
    const n = rows.length;
    const error = (key) => (n ? rows.reduce((acc, z) => acc + Math.abs(z[key] - z.observed), 0) / n : null);
    return { n, raw: error('fixed'), offset: error('offset'), linear: error('linear') };
  }
  S.Revision = Object.freeze({ conditions, bases, weights, reveal, recovery, personal, personalAsync, scores });
})(globalThis.HWMStudio);
