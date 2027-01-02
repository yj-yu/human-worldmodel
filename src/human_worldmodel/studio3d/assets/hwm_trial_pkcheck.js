/* Retrospective arm means, never individual trial records. All time
 * integrals interpolate linearly between the locked study draws. */
(function (S) {
  'use strict';
  const { mean, personal } = S.TrialPKCheckData;
  const { min, max, abs } = Math;
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const modes = ['one', 'lag', 'transit', 'virtual'];
  const row = (key) => {
    if (!Object.hasOwn(mean.profiles, key)) throw RangeError('Study');
    return mean.profiles[key];
  };
  function shape(t, y) {
    const peak = max(...y);
    let auc = 0;
    for (let i = 1; i < t.length; i++) auc += ((t[i] - t[i - 1]) * (y[i] + y[i - 1])) / 2;
    return { auc, peak, peak_h: t[y.indexOf(peak)] };
  }
  // On a sign change the unsigned area contains two smaller triangles.
  // Clipping the time interval first also handles a boundary between draws.
  function area(t, e, start, end) {
    let value = 0;
    for (let i = 1; i < t.length; i++) {
      const l = max(t[i - 1], start),
        r = min(t[i], end);
      if (r <= l) continue;
      const at = (u) => e[i - 1] + ((e[i] - e[i - 1]) * (u - t[i - 1])) / (t[i] - t[i - 1]);
      const a = at(l),
        b = at(r),
        both = abs(a) + abs(b);
      value += (r - l) * 0.5 * (a * b < 0 ? (a * a + b * b) / both : both);
    }
    return value;
  }
  function evaluate(key, k) {
    const profile = row(key);
    if (!Object.hasOwn(profile.models, k)) throw RangeError('Model');
    const { t, points } = profile,
      p = profile.models[k];
    const obs = shape(t, points),
      model = shape(t, p);
    const delta = p.map((v, i) => v - points[i]);
    const worst = delta.map(abs).indexOf(max(...delta.map(abs)));
    const ranges = [0, 2, 8, t.at(-1)];
    const windows = ranges.slice(1).map((end, i) => area(t, delta, ranges[i], end));
    return {
      obs,
      model,
      t,
      points,
      p,
      delta,
      worst,
      ranges,
      windows,
      mae: sum(delta.map(abs)) / t.length,
      relative: model.auc / obs.auc - 1,
      normalized: sum(windows) / obs.auc,
    };
  }
  function main(k) {
    const values = mean.primary.map((id) => evaluate(id, k).normalized);
    const total = sum(values);
    const without = values.map((x) => (total - x) / (values.length - 1));
    return { values, average: total / values.length, without };
  }
  function select(mask) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 31) throw RangeError('Samples');
    const { mae, bias } = personal;
    const next = mask ^ 1;
    return {
      mae: mae[mask],
      bias: bias[mask],
      change: mae[mask | 1] - mae[mask & 30],
      other: mae[next],
      predictions: [0, 1, 2, 3, 4].map((i) => mae[mask ^ (1 << i)] - mae[mask]),
    };
  }
  const drawNames = ['0', '30', '60', '90', '120'];
  const csv = (records) =>
    records
      .map((r) => r.map((s) => (typeof s === 'string' ? '"' + s.replaceAll('"', '""') + '"' : s)).join(','))
      .join('\r\n') + '\r\n';
  function curves() {
    const out = [
      [
        'series',
        'population',
        'doi',
        'input',
        'hours',
        'n',
        'mean_ng_ml',
        ...modes.map((k) => k + '_ng_ml'),
        'credit',
        'reuse',
        'changes',
      ],
    ];
    for (const [id, v] of Object.entries(mean.profiles)) {
      v.t.forEach((t, i) =>
        out.push([
          id,
          mean.primary.includes(id) ? 'primary' : 'descriptive',
          mean.schedules[v.source].article,
          i === 0 && v.zero ? 'inserted first-dose zero' : 'digitized mean',
          t,
          v.n,
          v.points[i],
          ...modes.map((k) => v.models[k]?.[i] ?? ''),
          mean.credit,
          mean.license,
          mean.changes,
        ]),
      );
    }
    return csv(out);
  }
  function combinations() {
    const rows = [
      [
        'mask',
        'included_minutes',
        'participants',
        'held_out_values',
        'mae_ng_ml',
        'bias_ng_ml',
        'mae_change_including_predose',
        'credit',
        'reuse',
        'changes',
      ],
    ];
    for (let i = 0; i < 32; i++) {
      const d = select(i);
      rows.push([
        i,
        drawNames.filter((v, j) => i & (1 << j)).join('|'),
        personal.n,
        personal.n * personal.times.length,
        d.mae,
        d.bias,
        +d.change.toFixed(6),
        personal.credit,
        personal.license,
        personal.changes,
      ]);
    }
    return csv(rows);
  }
  S.TrialPKCheck = Object.freeze({ evaluate, main, area, select, drawNames, curves, combinations, modes });
})(globalThis.HWMStudio);
