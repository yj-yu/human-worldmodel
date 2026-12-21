/* Personal research readout. Each meal supplies a labeled pair of
 * changes at 60 and 120 min. Never updates the physiology solver.
 * See tools/evidence/MEAL_MEMORY_PROTOCOL.md for model and scope. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {}),
    F = S.FoodFilter;
  const times = [60, 120],
    w = Array.from(S.FoodFilterData.weights.macros);
  const dimensions = w.length;
  const prior = Object.freeze([...w]);
  const methods = Object.freeze(['zero', 'mean', 'population', 'scale', 'adaptive']);
  function checked(x, code) {
    if (!x) throw new RangeError(code);
  }
  const number = (x) => Number.isFinite(x);
  const span = (n, f) => Array.from({ length: n }, (_, j) => f(j));
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const factor = (j) => (j < 3 ? 5 : 2.5);
  const empty = (n) => ({
    coef: span(n, () => 0),
    covariance: span(n, (i) => span(n, (j) => Number(i === j))),
  });
  function update(fit, z, error) {
    // Recursive least squares. Each of two samples has weight 1/(2*20²)
    // and the initial precision is the identity. Never mutate a checkpoint.
    const { coef, covariance } = fit,
      v = covariance.map((row) => dot(row, z)),
      denom = 800 + dot(v, z),
      innovation = error - dot(coef, z);
    checked(Number.isFinite(denom) && denom > 0, 'fit');
    return {
      coef: coef.map((q, j) => q + (v[j] * innovation) / denom),
      covariance: covariance.map((row, i) => row.map((p, j) => p - (v[i] * v[j]) / denom)),
    };
  }
  function readout({ coef }) {
    return w.map((p, j) => p * (1 + 0.35 * coef[0]) + (coef.length === 1 ? 0 : factor(j) * coef[j + 1]));
  }
  function initial() {
    return { scale: empty(1), adaptive: empty(dimensions + 1), count: 0, sum: [0, 0] };
  }
  function weights(fit) {
    return { population: prior, scale: readout(fit.scale), adaptive: readout(fit.adaptive) };
  }
  function design(meal) {
    const e = { ...meal, kind: 'meal', at: 0 };
    const { rows } = F.trace('macros', [e], 120);
    return times.map((t) => rows[t]);
  }
  function updateFit(fit, rows, changes) {
    checked(
      Array.isArray(changes) &&
        changes.length === 2 &&
        [...changes].every((y) => number(y) && Math.abs(y) <= 1000),
      'change',
    );
    let { scale, adaptive } = fit;
    for (let h = 0; h < 2; h++) {
      const row = rows[h],
        m = dot(row, w),
        a = 0.35 * m,
        residual = changes[h] - m;
      scale = update(scale, [a], residual);
      adaptive = update(adaptive, [a, ...row.map((x, j) => factor(j) * x)], residual);
    }
    return { scale, adaptive, count: fit.count + 1, sum: fit.sum.map((v, j) => v + changes[j]) };
  }
  function forecast(fit, rows) {
    const fitted = weights(fit);
    return {
      zero: [0, 0],
      mean: fit.sum.map((y) => (fit.count ? y / fit.count : 0)),
      ...Object.fromEntries(Object.entries(fitted).map(([k, p]) => [k, rows.map((x) => dot(x, p))])),
    };
  }
  const header =
    'start_min,available_min,carb_g,fat_g,protein_g,fiber_g,eat_min,baseline_mg_dl,cgm60_mg_dl,cgm120_mg_dl';
  const bytes = 256 * 1024,
    maxEvents = 1000;
  function episode(fields, last = -181) {
    checked(Array.isArray(fields) && fields.length === 10 && [...fields].every(number), 'numbers');
    const [start, available, amount, fat, protein, fiber, duration, base, one, two] = fields;
    checked(
      [start, available, duration].every(Number.isSafeInteger) &&
        start >= 0 &&
        available <= 1e8 &&
        available >= start + 120 &&
        start - last > 180,
      'time',
    );
    checked(
      amount >= 1 &&
        amount <= 160 &&
        fat >= 0 &&
        fat <= 90 &&
        protein >= 0 &&
        protein <= 120 &&
        fiber >= 0 &&
        fiber < amount &&
        fiber <= 50 &&
        duration >= 0 &&
        duration <= 120,
      'food',
    );
    checked(
      [base, one, two].every((v) => v >= 20 && v <= 600),
      'glucose',
    );
    return {
      start,
      available,
      meal: { amount, fat, protein, fiber, duration },
      changes: [one - base, two - base],
    };
  }
  function parse(text) {
    checked(typeof text === 'string' && text.length <= bytes, 'size');
    const lines = text.trim().split(/\r\n?|\n/);
    checked(
      lines
        .shift()
        .trim()
        .split(',')
        .map((c) => c.trim())
        .join(',') === header,
      'header',
    );
    checked(lines.length && lines.length <= maxEvents, 'length');
    let last = -181;
    return lines.map((line, j) => {
      try {
        const row = line.split(',').map((v) => v.trim());
        checked(
          row.every((v) => /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v)),
          'numbers',
        );
        const r = episode(row.map(Number), last);
        last = r.start;
        return r;
      } catch (e) {
        e.row = j + 2;
        throw e;
      }
    });
  }
  function emptyScore() {
    return { count: 0, errors: Object.fromEntries(methods.map((k) => [k, 0])) };
  }
  function compare(record, other = null) {
    const { guess, changes } = record;
    const losses = methods.map((k) => {
      const err = changes.map((y, j) => guess[k][j] - y - (other ? other.guess[k][j] - other.changes[j] : 0));
      return [k, (Math.abs(err[0]) + Math.abs(err[1])) / 2];
    });
    return Object.fromEntries(losses);
  }
  function addLoss(score, values) {
    const count = score.count + 1;
    return {
      count,
      errors: Object.fromEntries(methods.map((k) => [k, score.errors[k] + (values[k] - score.errors[k]) / count])),
    };
  }

  // History, replay and file handling remain within this page. Meal starts
  // and label delivery have different clocks. A pair uses a single fit
  // frozen just before the earlier meal sees either target.
  function replay(records) {
    const n = records?.length;
    checked(Array.isArray(records) && n > 0 && n <= maxEvents, 'length');
    let previous = -181;
    const jobs = Array.from(records, ({ start, available, meal, changes }, i) => {
      checked(
        Number.isSafeInteger(start) &&
          start - previous > 180 &&
          Number.isSafeInteger(available) &&
          available >= start + 120,
        'time',
      );
      previous = start;
      return { start, available, i, rows: design(meal), changes: [...changes] };
    });
    const delivered = jobs.slice().sort((a, b) => a.available - b.available || a.i - b.i);
    let fit = initial(),
      levels = emptyScore(),
      pairs = emptyScore();
    const issued = [],
      pending = [],
      seen = [];
    const snapshots = [{ weights: weights(fit), levels, pairs, at: null }];
    function arrive(job) {
      const { i, rows, changes, available } = job;
      fit = updateFit(fit, rows, changes);
      seen[i] = true;
      const current = issued[i];
      // Exclude cold starts from both metrics. Only score a pair after
      // both outcomes have arrived, even when they arrive out of order.
      if (current.history) levels = addLoss(levels, compare(current));
      for (const j of [i - 1, i]) {
        if (j < 0 || !seen[j] || !seen[j + 1] || !issued[j].history) continue;
        pairs = addLoss(pairs, compare(pending[j], issued[j]));
      }
      snapshots.push({
        weights: weights(fit),
        levels,
        pairs,
        at: available,
        index: i,
        history: current.history,
        guess: current.guess,
        changes,
      });
    }
    let t = 0;
    for (const { i, start, rows, changes } of jobs) {
      while (t < n && delivered[t].available <= start) arrive(delivered[t++]);
      issued.push({ history: fit.count, guess: forecast(fit, rows), changes });
      if (i + 1 < n) pending.push({ guess: forecast(fit, jobs[i + 1].rows), changes: jobs[i + 1].changes });
    }
    while (t < n) arrive(delivered[t++]);
    return snapshots;
  }
  S.MealMemory = Object.freeze({
    prior,
    methods,
    initial,
    weights,
    forecast,
    design,
    observe: (fit, meal, changes) => updateFit(fit, design(meal), changes),
    header,
    bytes,
    maxEvents,
    episode,
    parse,
    replay,
  });
})(globalThis);
