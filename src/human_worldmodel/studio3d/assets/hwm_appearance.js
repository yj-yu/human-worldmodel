/* Independent browser reconstruction of the locked, aggregate 75 g study.
 * Read only the pinned paths and markers, never the user's events. */
(function (S) {
  'use strict';
  const data = S.AppearanceData,
    F = S.Plasma.example;
  const { abs, min, max } = Math;
  const sum = (a) => a.reduce((s, v) => s + v, 0),
    avg = (a) => sum(a) / a.length;
  const indices = Object.keys(data.curves);
  const keys = Object.keys(data.paths);
  const base = 'glucose';
  const peak = (t, v) => t[v.indexOf(max(...v))];
  const mass = (w, y) => y.map((v, i) => v * w[i]);
  function norm(w, y) {
    const q = mass(w, y),
      total = sum(q);
    if (!(total > 0)) throw new RangeError('Missing rate');
    return q.map((x) => x / total);
  }
  function trace(raw, kind) {
    const { times: t, y, lo, hi, unit } = raw;
    const w = t.map((_, i) => ((t[i + 1] ?? 120) - (t[i - 1] ?? 0)) / 2);
    const rate = kind === 'rate';
    const obs = rate ? norm(w, y) : y.map((x) => (x - y[0]) * F);
    const m = mass(w, lo),
      M = mass(w, hi),
      a = sum(m),
      b = sum(M);
    const bounds = t.map((_, i) =>
      i === 0
        ? [0, 0]
        : rate
          ? [m[i] / (b - M[i] + m[i]), M[i] / (a - m[i] + M[i])]
          : [(lo[i] - hi[0]) * F, (hi[i] - lo[0]) * F],
    );
    const fits = {},
      peaks = { observed: peak(t, y) },
      errors = {};
    const weight = w.map((v) => (rate ? 0.5 : v / 120));
    for (const k of keys) {
      const path = data.paths[k][kind];
      if (!path) continue;
      const values = t.map((minute) => path[minute]),
        q = rate ? norm(w, values) : values;
      errors[k] = sum(q.map((v, i) => abs(v - obs[i]) * weight[i]));
      peaks[k] = peak(t, values);
      fits[k] = { path, values, q };
    }
    const contrast = (v, i) => weight[i] * (abs(v - fits.joint.q[i]) - abs(v - fits[base].q[i]));
    const limits = [min, max].map((f) => sum(bounds.map(([l, h], i) => f(contrast(l, i), contrast(h, i)))));
    return {
      t,
      w,
      y,
      lo,
      hi,
      unit,
      obs,
      bounds,
      fits,
      peaks,
      errors,
      delta: errors.joint - errors[base],
      limits,
    };
  }
  function average(groups) {
    const errors = {};
    for (const k of Object.keys(groups[0].errors)) errors[k] = avg(groups.map((r) => r.errors[k]));
    const limits = [0, 1].map((i) => avg(groups.map((r) => r.limits[i])));
    return { errors, delta: errors.joint - errors[base], limits };
  }
  function measure(key) {
    const result = {};
    for (const group of indices) result[group] = trace(data.curves[group][key], key);
    for (const study of ['nichol', 'eelderink'])
      result[study] = average(indices.filter((g) => data.curves[g].study === study).map((g) => result[g]));
    result.overall = average([result.nichol, result.eelderink]);
    return result;
  }
  let cache;
  function score() {
    return (cache ??= { rate: measure('rate'), glucose: measure('glucose') });
  }
  function reading(group, model, index) {
    const r = score(),
      g = r.glucose[group],
      a = r.rate[group],
      k = index;
    if (!indices.includes(group) || !keys.includes(model) || !Number.isInteger(k) || k < 0 || k >= g.t.length)
      throw new RangeError('Unknown marker');
    const observed = g.y[k],
      estimated = g.fits[model];
    return {
      minute: g.t[k],
      baseline: g.y[0],
      observed,
      predicted: estimated ? g.y[0] + estimated.values[k] / F : null,
      rate: a.y[k],
      unit: a.unit,
      gPerMin: a.fits[model].values[k],
      observedShare: a.obs[k],
      predictedShare: a.fits[model].q[k],
    };
  }
  function nearest(times, minute) {
    return times.reduce((j, t, i) => (abs(t - minute) < abs(times[j] - minute) ? i : j), 0);
  }
  S.Appearance = Object.freeze({ indices, keys, data, score, reading, nearest });
})(globalThis.HWMStudio);
