/* Direct curve estimates. Never pad a shorter prefix with model outputs.
 * Curve coefficients and the four-marker portable model are independent. */
(function (S) {
  'use strict';
  const D = S.BloodCurveData;
  const methods = Object.freeze(['joint', 'own', 'latest', 'fasting', 'change', 'median', 'carry']);
  const baselines = ['mean', 'zero'];
  const number = (x) => Number.isFinite(x) && x > 0;
  const valid = (row) => Array.isArray(row) && row.length === 3 && [0, 1, 2].every((j) => number(row[j]));
  function observations(raw, baseline) {
    if (!Array.isArray(raw) || ![4, 5, 6].includes(raw.length) || !baselines.includes(baseline))
      throw new RangeError('prefix');
    for (let i = baseline === 'mean' ? 0 : 2; i < raw.length; i++)
      if (!valid(raw[i])) throw new RangeError('draw');
    const seen = raw.slice(2).map((row) => row.slice());
    if (baseline === 'mean') seen[0] = seen[0].map((v, j) => (raw[0][j] + raw[1][j] + v) / 3);
    if (!valid(seen[0])) throw new RangeError('baseline');
    return seen;
  }
  function estimate(raw, baseline = 'mean') {
    return applyModel(raw, baseline, D.models);
  }
  // The band experiment uses separate proper-training coefficients.
  function applyModel(raw, baseline, models) {
    const seen = observations(raw, baseline);
    const origin = D.times[raw.length - 1],
      fit = models[baseline][origin];
    const logs = seen.map((row) => row.map(Math.log)),
      base = logs[0];
    const all = logs.flat();
    const inputs = {
      joint: all,
      own: all,
      latest: logs.at(-1),
      fasting: base,
      change: logs.slice(1).flatMap((row) => row.map((x, j) => x - base[j])),
    };
    const predictions = {};
    for (const [key, x] of Object.entries(inputs)) {
      const { center, scale, bias, weights } = fit.fits[key];
      const out = bias.slice();
      for (const [k, v] of x.entries()) {
        const z = scale[k] ? (v - center[k]) / scale[k] : 0;
        weights[k].forEach((w, j) => (out[j] += z * w));
      }
      predictions[key] = fit.median.map((row, t) =>
        row.map((_, j) => Math.exp(out[t * 3 + j] + (key === 'change' ? base[j] : 0))),
      );
    }
    predictions.carry = fit.median.map(() => seen.at(-1).slice());
    predictions.median = fit.median.map((row) => row.map(Math.exp));
    if (!Object.values(predictions).every((rows) => rows.every(valid))) throw new RangeError('numeric');
    return { origin, baseline, seen, predictions };
  }
  function history(raw, baseline = 'mean') {
    const current = estimate(raw, baseline);
    const earlier = raw.length > 4 ? estimate(raw.slice(0, -1), baseline) : null;
    return { earlier, current };
  }
  function point(run, method, time, j) {
    if (
      !methods.includes(method) ||
      ![0, 1, 2].includes(j) ||
      ![60, 90, 120].includes(time) ||
      time <= run.origin
    )
      throw new RangeError('horizon');
    const r = (time - run.origin) / 30 - 1;
    const stats = D.models[run.baseline][run.origin];
    const level = run.predictions[method][r][j];
    return {
      level,
      mae: stats.mae[method][r][j],
      band: stats.residuals[method].map((rows) => level * Math.exp(rows[r][j])),
    };
  }
  // On identical rows with the same ridge penalty the first block of the
  // normal equations cancels. The revision equals the coefficients on the
  // new log panel times observed minus previously predicted log levels.
  // At 30 min, center on training means and group all inputs by marker.
  function terms({ earlier, current }, time, j) {
    const { baseline, origin, seen } = current;
    const value = point(current, 'joint', time, j).level;
    const { center, scale, bias, weights } = D.models[baseline][origin].fits.joint;
    const col = ((time - origin) / 30 - 1) * 3 + j;
    const reference = earlier ? point(earlier, 'joint', time, j).level : Math.exp(bias[col]);
    const parts = [0, 0, 0];
    for (let k = earlier ? center.length - 3 : 0; k < center.length; k++) {
      const i = k % 3;
      const start = earlier ? Math.log(earlier.predictions.joint[0][i]) : center[k];
      const delta = Math.log(seen[Math.floor(k / 3)][i]) - start;
      if (scale[k]) parts[i] += (weights[k][col] * delta) / scale[k];
    }
    const total = Math.log(value) - Math.log(reference);
    const rest = total - parts.reduce((s, x) => s + x, 0);
    if (Math.abs(rest) > 1e-9) throw new RangeError('incompatible models');
    return { reference, parts, rest, total };
  }
  function csv(raw, baseline = 'mean', answers = []) {
    const h = history(raw, baseline),
      { current } = h;
    if (!Array.isArray(answers) || (answers.length && answers.length !== 7 - raw.length))
      throw new RangeError('comparison');
    const fields = [
      'model',
      'plan',
      'training_people',
      'load_g',
      'baseline',
      'as_of_min',
      'role',
      'minute',
      'marker',
      'unit',
      'method',
      'value',
      'loo_mae',
      'loo_residual_p10_transformed',
      'loo_residual_p90_transformed',
      'reference',
      'reference_value',
      'glucose_log_term',
      'insulin_log_term',
      'total_glp1_log_term',
      'roundoff_log',
      'total_log_change',
    ];
    const rows = [fields];
    function add(kind, minute, j, method, value, detail = []) {
      const row = [
        'SUGAR_v1',
        D.plan,
        D.n,
        75,
        baseline,
        current.origin,
        kind,
        minute,
        D.markers[j],
        D.units[j],
        method,
        value,
        ...detail,
      ];
      while (row.length < fields.length) row.push('');
      rows.push(row);
    }
    for (let i = baseline === 'mean' ? 0 : 2; i < raw.length; i++)
      raw[i].forEach((v, j) => add('input', D.times[i], j, '', v));
    current.seen[0].forEach((v, j) => add('baseline', 0, j, '', v));
    for (let i = raw.length; i < 7; i++) {
      const t = D.times[i],
        answer = answers[i - raw.length];
      if (answers.length && !valid(answer)) throw new RangeError('comparison');
      for (let j = 0; j < 3; j++) {
        for (const key of methods) {
          const { level, mae, band } = point(current, key, t, j);
          const detail = [mae, ...band];
          if (key === 'joint') {
            const q = terms(h, t, j);
            detail.push(
              h.earlier ? 'joint_at_' + h.earlier.origin : 'training_geometric_mean',
              q.reference,
              ...q.parts,
              q.rest,
              q.total,
            );
          }
          add('forecast', t, j, key, level, detail);
        }
        if (h.earlier)
          add(
            'previous_forecast',
            t,
            j,
            'joint_at_' + h.earlier.origin,
            point(h.earlier, 'joint', t, j).level,
          );
        if (answers.length) add('comparison_only', t, j, '', answer[j]);
      }
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.BloodCurve = Object.freeze({ methods, estimate, applyModel, history, point, terms, csv });
})(globalThis.HWMStudio);
