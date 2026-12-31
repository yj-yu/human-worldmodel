/* One forecast for the next CGM reading. A local fit only sees the prior
 * 95 bins. Never use a later reading to change an earlier prediction. */
(function (S) {
  'use strict';
  const A = S.MealNextData.model;
  const methods = Object.freeze([...A.methods]);
  const valid = (x) => Number.isFinite(x) && x >= 20 && x <= 600;
  const cap = (x) => Math.max(-A.clip, Math.min(A.clip, x));
  const median = (values) => {
    const v = values.slice().sort((a, b) => a - b);
    return (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2;
  };
  const design = (a, b, c, m) => [(c - b) / A.scale, (b - a) / A.scale, (c - m) / (2 * A.scale)].map(cap);
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const match =
      /^(?:식후\s*(?:15\s*분씩\s*(?:보정|예측|갱신)|실시간\s*보정)|다음\s*15\s*분\s*예측|meal\s+next)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return match
      ? {
          tissue: true,
          mealUpdate: true,
          mealHour: true,
          mealDay: true,
          mealPath: true,
          mealNext: true,
          updateText: match[1] || '',
        }
      : null;
  }
  // The ridge term makes this symmetric system positive definite.
  function solve(mat, rhs) {
    const n = rhs.length;
    const w = mat.map((row, i) => [...row, rhs[i]]);
    for (let j = 0; j < n; j++) {
      const pivot = w[j][j];
      if (!(pivot > 0 && Number.isFinite(pivot))) throw new RangeError('fit');
      for (let k = j; k <= n; k++) w[j][k] /= pivot;
      for (let i = 0; i < n; i++) {
        if (i === j) continue;
        const r = w[i][j];
        for (let k = j; k <= n; k++) w[i][k] -= r * w[j][k];
      }
    }
    return w.map((row) => row[n]);
  }
  function history(days, anchor = A.pooled) {
    if (!Array.isArray(anchor) || anchor.length !== 3 || ![...anchor].every(Number.isFinite))
      throw new RangeError('prior');
    if (
      !Array.isArray(days) ||
      days.length !== A.bins ||
      !Array.from(days).every((x) => x === null || valid(x))
    )
      throw new RangeError('day');
    const readings = days.filter(valid);
    if (readings.length < A.minimum) throw new RangeError('history');
    const m = median(readings);
    const differences = [];
    const gram = Array.from({ length: 3 }, () => [0, 0, 0]),
      rhs = [0, 0, 0];
    let count = 0;
    for (let i = 1; i < days.length; i++) {
      const last = days[i],
        c = days[i - 1];
      if (!valid(last) || !valid(c)) continue;
      differences.push(Math.abs(last - c));
      if (i < 3 || !valid(days[i - 2]) || !valid(days[i - 3])) continue;
      const x = design(days[i - 3], days[i - 2], c, m);
      const y = cap((last - c) / A.scale);
      for (let j = 0; j < 3; j++) {
        rhs[j] += x[j] * y;
        for (let k = 0; k < 3; k++) gram[j][k] += x[j] * x[k];
      }
      count++;
    }
    // Separate missing observations never become adjacent training examples.
    const spread = Math.hypot(A.floor, median(differences));
    if (count < A.windows) return { median: m, count, spread, local: null };
    const r = A.local_ridge * count;
    for (let j = 0; j < 3; j++) {
      gram[j][j] += r;
      rhs[j] += r * anchor[j];
    }
    return { median: m, count, spread, local: solve(gram, rhs) };
  }
  function context(sim, record, center, iqr) {
    if (!valid(center) || !Number.isFinite(iqr) || iqr < 0 || iqr > 580) throw new RangeError('summary');
    if (!sim && record) return history(record.timeline);
    if (sim) {
      // Explicitly synthetic. Affine scaling never applies to an uploaded file.
      const sample = S.MealDayModel.read(S.MealDayModel.template());
      const day = sample.timeline.map((x) =>
        x === null ? null : center + ((x - sample.median) * iqr) / sample.iqr,
      );
      if (day.every((x) => x === null || valid(x))) return history(day);
    }
    return { median: center, spread: null, count: 0, local: null };
  }
  function issue(profile, base, previous, at) {
    if (
      !A.issues.includes(at) ||
      !valid(base) ||
      !Array.isArray(previous) ||
      previous.length !== 3 ||
      !Array.from(previous).every((v) => v === null || valid(v))
    )
      throw new RangeError('inputs');
    const [a, b, c] = previous;
    if (c === null) return null;
    const origin = c - base;
    const result = { issue: at, at: at + A.step, origin, values: {} };
    function point(name, increment, parts = null) {
      const half = profile.spread === null ? null : A.factor[name] * profile.spread;
      const change = A.scale * cap(increment / A.scale),
        center = origin + change;
      if (!Number.isFinite(center)) throw new RangeError('prediction');
      result.values[name] = { at: result.at, from: at, origin, center, change, parts, half };
    }
    point('hold', 0);
    if (b !== null) point('trend', (c - b) / 2);
    if (a !== null && b !== null) {
      const x = design(a, b, c, profile.median);
      for (const [k, coef] of [
        ['pooled', A.pooled],
        ['local', profile.local],
      ]) {
        if (!coef) continue;
        const parts = coef.map((w, i) => A.scale * w * x[i]);
        point(
          k,
          parts.reduce((s, v) => s + v, 0),
          parts,
        );
      }
    }
    return result;
  }
  function replay(profile, base, through60, truth, age) {
    if (!Number.isInteger(age) || age < 60 || age > 120 || through60.length !== 3 || truth.length !== 4)
      throw new RangeError('clock');
    const available = through60.slice();
    return A.issues.map((at, i) => {
      if (at > age) return null;
      // At time t, expose only the reading at t. The t+15 entry is never inspected.
      if (i) available.push(truth[i - 1] === null ? null : base + truth[i - 1]);
      return issue(profile, base, available.slice(-3), at);
    });
  }
  function csv(rows) {
    const values = [
      'method,observed_through_min,target_min,forecast_change_mg_dl,marginal90_low,marginal90_high',
    ];
    for (const row of rows) {
      if (!row) continue;
      for (const k of methods) {
        const p = row.values[k];
        if (!p) continue;
        const bounds =
          p.half === null ? ['', ''] : [(p.center - p.half).toFixed(5), (p.center + p.half).toFixed(5)];
        values.push([k, row.issue, p.at, p.center.toFixed(5), ...bounds].join(','));
      }
    }
    return values.join('\r\n') + '\r\n';
  }
  S.MealNextModel = Object.freeze({ request, methods, valid, history, context, issue, replay, csv, median, solve });
})(globalThis.HWMStudio);
