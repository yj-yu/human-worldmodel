/* Local breakfast pulse forecasts. See tools/evidence/MEAL_INNOVATION.md.
 * Model weights from CGMacros 1.0.0. CC BY-NC-SA 4.0. All internal
 * regressions use changes from the initial pulse, all public rates use bpm.
 */
(function (S) {
  'use strict';
  const { fit: F, recipes, central } = S.MealHeartData.model;
  const validRate = (x) => Number.isFinite(x) && x >= 30 && x <= 220;
  const validTime = (x) => Number.isInteger(x) && x >= 300 && x < 660;
  const clock = (x) => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
  function minute(text) {
    const match = /^(\d\d?):([0-5]\d)$/.exec(text);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  }
  const standard = (fit, x) => fit.center.map((c, i) => (x[i] - c) / fit.scale[i]);
  const affine = (x, w, b) => b.map((c, j) => x.reduce((y, v, i) => y + v * w[i][j], c));
  const linear = (model, x) => affine(standard(model, x), model.slopes, model.mean);
  function ensemble(x) {
    const m = F.neural,
      z = standard(m, x);
    const nets = m.networks.map(([a, b, c, d]) => affine(affine(z, a, b).map(Math.tanh), c, d));
    return m.mean.map((v, j) => v + (m.sigma[j] * nets.reduce((sum, row) => sum + row[j], 0)) / nets.length);
  }
  const inRange = (v, [a, b]) => v >= a && v <= b;
  // The function takes an explicit, consecutive prefix, never the full trace.
  function forecast({ minute: time, kcal, baseline, readings = [] }) {
    const food = recipes.find((r) => r[0] === kcal);
    if (
      !food ||
      !validTime(time) ||
      !validRate(baseline) ||
      !Array.isArray(readings) ||
      readings.length > 3 ||
      !Array.from(readings).every(validRate)
    )
      throw new RangeError('Invalid breakfast pulse inputs');
    const k = readings.length,
      angle = (time * Math.PI) / 720;
    const x = [baseline, Math.sin(angle), Math.cos(angle), ...food];
    const initial = linear(F.ridge, x);
    const plain = linear(F.context, x);
    const deltas = readings.map((v) => v - baseline);
    const errors = deltas.map((v, i) => v - initial[i]);
    const r = { ridge: initial.slice(k), carry: Array(4 - k).fill(0), context: plain.slice(k) };
    if (k) {
      const last = deltas[k - 1],
        update = F.updates[k];
      r.last = r.carry.map(() => last);
      r.average = r.carry.map(() => last * 0.5);
      r.half = r.ridge.map((v) => v + 0.5 * errors[k - 1]);
      r.updated = affine(errors, update.food, r.ridge);
      r.noFood = affine(
        deltas.map((v, i) => v - plain[i]),
        update.context,
        r.context,
      );
      r.direct = linear(update.direct, x.concat(deltas));
      if (k === 1) r.neural = ensemble(x.concat(deltas));
    }
    const bands = { ridge: k === 0 ? [null, ...F.bands.ridge] : F.bands.ridge.slice(k - 1) };
    if (k === 1) bands.updated = [...F.bands.updated];
    const typical = [time, baseline, ...readings].map((v, i) => inRange(v, central[i]));
    const absolute = (row) => row.map((v) => v + baseline);
    return {
      k,
      minute: time,
      kcal,
      baseline,
      readings: [...readings],
      typical,
      errors,
      before: absolute(initial),
      predictions: Object.fromEntries(Object.entries(r).map(([name, row]) => [name, absolute(row)])),
      bands,
    };
  }

  const windows = [
    [-15, 0],
    [20, 30],
    [50, 60],
    [80, 90],
    [110, 120],
  ];
  const median = (a) => {
    const x = [...a].sort((i, j) => i - j),
      h = Math.floor(x.length / 2);
    return x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2;
  };
  function parse(csv) {
    // Two strictly numeric columns, no dates, names or device identifiers.
    if (typeof csv !== 'string' || csv.length > 1000000) throw new Error('length');
    const lines = csv.trim().split(/\r?\n/);
    if (!/^minute\s*,\s*bpm$/i.test(lines.shift()) || !lines.length) throw new Error('columns');
    const rows = new Map();
    for (const line of lines) {
      const match = /^([+-]?\d{1,3})\s*,\s*(\d{1,3}(?:\.\d+)?)$/.exec(line.trim());
      if (!match) throw new Error('columns');
      const m = Number(match[1]),
        hr = Number(match[2]);
      if (m < -15 || m >= 120 || !validRate(hr)) throw new Error('range');
      if (!rows.has(m)) rows.set(m, []);
      rows.get(m).push(hr);
    }
    const values = [],
      counts = [];
    for (const [a, b] of windows) {
      const minutes = [];
      for (let m = a; m < b; m++) if (rows.has(m)) minutes.push(median(rows.get(m)));
      counts.push(minutes.length);
      values.push(minutes.length * 3 >= 2 * (b - a) ? median(minutes) : null);
    }
    if (values[0] === null) throw new Error('coverage');
    return { counts, values };
  }
  function request(text) {
    const intent =
      /^(?:식후\s*(?:맥박|심박(?:수)?)\s*(?:보정|예측|ai)|아침\s*맥박\s*보정|(?:post[- ]?meal|breakfast|meal)\s+(?:heart\s*rate|pulse)(?:\s+(?:forecast|update|ai))?)(?=$|[\s:：])/i;
    const s = String(text).normalize('NFKC').trim();
    if (!intent.test(s)) return null;
    const rest = s.replace(intent, '').replace(/^[\s:]+/, '');
    if (!rest) return {};
    const numbers = rest
      .replace(/(\d)\s*(?:kcal|킬로칼로리|bpm|회(?:\/분)?)/gi, '$1')
      .trim()
      .split(/[\s,]+/);
    if (
      numbers.length < 3 ||
      numbers.length > 6 ||
      !numbers.slice(1).every((n) => /^\d{1,3}(\.\d+)?$/.test(n))
    )
      return { invalid: true };
    const [kcal, baseline, ...readings] = numbers.slice(1).map(Number);
    const v = { minute: minute(numbers[0]), kcal, baseline, readings };
    try {
      forecast(v);
    } catch {
      return { invalid: true };
    }
    return { input: v };
  }
  // Local export contains only what was available when the forecast was issued.
  function csv(f) {
    const keys = Object.keys(f.predictions);
    const inputs = [
      'local_start',
      'shake_kcal',
      'baseline_bpm',
      'available_through_min',
      'bpm_30',
      'bpm_60',
      'bpm_90',
    ];
    const table = [
      [...inputs, 'target_min', ...keys.map((k) => k + '_bpm'), 'ridge_radius_bpm', 'updated_radius_bpm'],
    ];
    const fix = (v) => (v == null ? '' : Number(v.toFixed(6)));
    F.horizons
      .slice(f.k)
      .forEach((t, i) =>
        table.push([
          clock(f.minute),
          f.kcal,
          fix(f.baseline),
          30 * f.k,
          ...[0, 1, 2].map((j) => fix(f.readings[j])),
          t,
          ...keys.map((k) => fix(f.predictions[k][i])),
          fix(f.bands.ridge[i]),
          fix(f.bands.updated?.[i]),
        ]),
      );
    return table.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.MealHeart = Object.freeze({ forecast, parse, request, csv, clock, minute, validRate, validTime });
})(globalThis.HWMStudio);
