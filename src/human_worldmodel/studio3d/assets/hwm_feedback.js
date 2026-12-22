/* One held-out evaluation origin. Prepare the model from actions and history.
 * Only explicitly released readings can then enter forecast(). */
(function (S) {
  'use strict';
  const Step = S.SensorStep;
  const N = 24,
    limit = 65536,
    masks = ['both', 'glucose', 'pulse', 'none'];
  const limits = [
      [40, 400],
      [35, 220],
    ],
    bounds = [[0, 150], [0, 60], [0, 75], ...Array(6).fill([0, 1])];
  const required = ['format', 'source', 'start_minute', 'history', 'actions', 'outcomes'];
  function check(ok) {
    if (!ok) throw new RangeError('feedback_window');
  }
  function row(v, ranges) {
    check(Array.isArray(v) && v.length === ranges.length);
    for (let j = 0; j < v.length; j++) {
      const x = v[j];
      check(x === null || (Number.isFinite(x) && x >= ranges[j][0] && x <= ranges[j][1]));
    }
  }
  function inputs(minute, history, actions) {
    check(Number.isInteger(minute) && minute >= 0 && minute < 1440 && minute % 30 === 0);
    check(Array.isArray(history) && history.length === N);
    for (const v of history) row(v, limits);
    for (let j = 0; j < 2; j++)
      check(history[N - 1][j] !== null && history.filter((r) => r[j] !== null).length >= 18);
    check(Array.isArray(actions) && actions.length === N * 2);
    for (const v of actions) {
      row(v, bounds);
      for (const group of [v.slice(0, 3), v.slice(3)])
        check(group.every((x) => x === null) || group.every(Number.isFinite));
    }
  }
  function validate(d) {
    check(
      d &&
        typeof d === 'object' &&
        Object.keys(d).length === required.length &&
        required.every((k) => Object.hasOwn(d, k)),
    );
    check(d.format === 'hwm.window/1' && ['synthetic', 'local'].includes(d.source));
    inputs(d.start_minute, d.history, d.actions);
    check(Array.isArray(d.outcomes) && d.outcomes.length === N);
    for (const v of d.outcomes) row(v, limits);
    check([5, 11, 23].every((k) => d.outcomes[k].every(Number.isFinite)));
    return d;
  }
  function load(text) {
    check(typeof text === 'string' && text.length <= limit && new TextEncoder().encode(text).length <= limit);
    // Only the six fixed field names and two fixed string values may be present.
    check(text.split(':').length === required.length + 1);
    return validate(JSON.parse(text));
  }
  let sample;
  function example(index) {
    // Parse only the bundled, program-generated, numeric, unquoted sample.
    // Python determines all eligible starts in its held-out split.
    const { csv, origins } = S.DynamicsExample;
    check(Number.isInteger(index) && index >= 1 && index <= origins.length);
    sample ??= csv
      .trimEnd()
      .split('\n')
      .slice(1)
      .map((s) => s.split(',').map((x) => (x === '' ? null : Number(x))));
    const at = origins[index - 1];
    const rows = sample.slice(at - N, at + N);
    check(
      rows.length === 2 * N &&
        rows.every(
          (r, i) =>
            r.length === 14 && r[0] === rows[0][0] && r[1] === rows[0][1] && r[2] === (rows[0][2] + i * 5) % 1440,
        ),
    );
    const sensors = rows.map((r) => r.slice(3, 5).map((x) => (x === null ? null : Math.fround(x))));
    return validate({
      format: 'hwm.window/1',
      source: 'synthetic',
      start_minute: rows[0][2],
      history: sensors.slice(0, N),
      actions: rows.map((r) =>
        r.slice(5).map((v, j) => {
          const unit = [50, 20, 25][j] || 1;
          return v === null ? null : Math.fround(v / unit) * unit;
        }),
      ),
      outcomes: sensors.slice(N),
    });
  }
  function prepare({ start_minute: minute, history, actions }, { model = null, policy = 'plan' } = {}) {
    inputs(minute, history, actions);
    check(model === null || Step.isLocal(model));
    check(['plan', 'unplanned', 'blind'].includes(policy));
    const advance = model ? model.advance : Step.advance;
    const feed = actions.map((a, i) => {
      const release = policy === 'plan' || (i < N && policy !== 'blind');
      return {
        grams: [0, 0, 0],
        motion: release ? a.slice(3).map((x) => x ?? 0) : [0, 0, 0, 0, 0, 0],
        known: [release && a[0] !== null, release && a[3] !== null],
      };
    });
    // A meal already in progress completes across the issue boundary.
    for (let i = 0; i < 2 * N; i++)
      if (feed[i].known[0]) {
        for (let k = i; k < Math.min(i + 3, 2 * N); k++)
          for (let j = 0; j < 3; j++) feed[k].grams[j] += actions[i][j] / 3;
      }
    function step(state, i, measurement) {
      const row = feed[i];
      return advance(state, minute + i * 5, row.grams, row.motion, row.known, measurement);
    }
    let start = Step.blank();
    for (let i = 0; i < N; i++) start = step(start, i, history[i]).state;
    function forecast(arrivals = [], mask = 'both') {
      check(Array.isArray(arrivals) && arrivals.length <= N && masks.includes(mask));
      let state = start;
      const output = [];
      for (let i = 0; i < N; i++) {
        let observed = null;
        if (i < arrivals.length) {
          row(arrivals[i], limits);
          observed = arrivals[i].map((v, j) => (mask === 'both' || mask === ['glucose', 'pulse'][j] ? v : null));
        }
        const { state: next, ...prediction } = step(state, N + i, observed);
        output.push(prediction);
        state = next;
      }
      return output;
    }
    return Object.freeze({ forecast });
  }
  // Each row at or before the cursor is the prediction made just before
  // that update. Subsequent rows are the current open-loop forecast.
  function compare(prepared, arrivals) {
    return Object.fromEntries(masks.map((key) => [key, prepared.forecast(arrivals, key)]));
  }
  S.Feedback = Object.freeze({ limit, masks: Object.freeze(masks), validate, load, example, prepare, compare });
})(globalThis.HWMStudio);
