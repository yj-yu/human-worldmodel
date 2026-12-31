/* A prior median can move the +60 estimate. The IQR can only change its width.
 * File input contains relative minutes and sensor values, never identifiers. */
(function (S) {
  'use strict';
  const H = S.MealHourModel,
    A = S.MealDayData.model;
  const limit = 131072;
  const comparisons = Object.freeze(['residual_60', 'decay_60', 'matched', 'fixed']);
  const require = (condition, name) => {
    if (!condition) throw new RangeError(name);
  };
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const found =
      /^(?:식전\s*(?:하루|24\s*시간)\s*보정|직전\s*하루\s*보정|meal\s+day)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return found
      ? { tissue: true, mealUpdate: true, mealHour: true, mealDay: true, updateText: found[1] || '' }
      : null;
  }
  const valid = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  const level = (v) => valid(v, 20, 600);
  const clip = (v) => Math.min(A.clip, Math.max(-A.clip, v));
  function forecast(ref, raw, median, iqr, control, scaled, age) {
    require(H.time(age).length === 4, 'cutoff');
    const y = H.validate(raw);
    require(y.length === 3 && comparisons.includes(control) && typeof scaled === 'boolean', 'setup');
    require(level(median) && valid(iqr, 0, 580), 'day');
    const baseline = H.issue(ref, y, 'decay');
    const { body, remaining } = baseline.terms;
    const err = y.map((v, i) => v - ref[[0, 1, 3][i]]);
    function fitted(kind) {
      if (kind === 'decay_60') return baseline;
      if (kind === 'residual_60') return H.issue(ref, y, 'residual');
      const w = A.weights[kind],
        m = kind === 'fixed' ? A.fixed : median;
      const history = kind === 'matched' ? 0 : clip(m - raw[0]) * w[5];
      const adjustment =
        S.MealHourData.model.scale * w[0] +
        err.reduce((s, e, i) => s + e * w[i + 1], 0) +
        body * w[4] +
        history;
      const center = body + remaining + adjustment;
      const vary = kind === 'history' && scaled;
      const radius = vary ? Math.hypot(A.floor, iqr / A.normal) * A.radius.scaled : A.radius[kind];
      return {
        method: vary ? 'scaled' : kind,
        cutoff: A.issue,
        target: baseline.target,
        center,
        low: center - radius,
        high: center + radius,
        terms: { body, remaining, adjustment },
        history,
      };
    }
    return [fitted(control), fitted('history')];
  }
  function quantile(sorted, q = 0.5) {
    const i = q * (sorted.length - 1),
      j = Math.floor(i);
    return sorted[j] + (i - j) * (sorted[Math.ceil(i)] - sorted[j]);
  }
  const compare = (a, b) => a - b;
  const middle = (values) => quantile(values.sort(compare));
  function group(text, through) {
    require(typeof text === 'string' && text.length <= limit, 'size');
    const lines = text
      .replace(/^\uFEFF/u, '')
      .trim()
      .split(/\r\n?|\n/);
    require(lines
      .shift()
      .toLowerCase()
      .split(',')
      .map((v) => v.trim())
      .join(',') === 'minute,glucose', 'columns');
    require(lines.length >= 1 && lines.length <= 4096, 'size');
    const byTime = new Map();
    for (const line of lines) {
      const parts = line.split(',').map((v) => v.trim());
      require(parts.length === 2 && parts.every((v) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(v)), 'columns');
      const [t, y] = parts.map(Number);
      require(valid(t, A.window[0], through), 'time');
      require(level(y), 'level');
      if (!byTime.has(t)) byTime.set(t, []);
      byTime.get(t).push(y);
    }
    return Array.from(byTime.keys()).sort(compare).map((t) => [t, middle(byTime.get(t))]);
  }
  function read(text) {
    const records = group(text, A.issue);
    const [left, right] = A.window;
    const bins = Array.from({ length: (right - left) / A.minutes_per_bin }, () => []);
    let middleReading = null;
    const base = [],
      latest = [],
      moments = [0];
    for (const [time, val] of records) {
      if (time > 40 && time <= 45) middleReading = { at: time, value: val };
      if (time < right) bins[Math.floor(time / A.minutes_per_bin) - left / A.minutes_per_bin].push(val);
      else if (time < 0) base.push(val);
      else
        H.clock.slice(1).forEach((minute, i) => {
          if (time > minute - 5 && time <= minute) {
            latest[i] = val;
            moments[i + 1] = time;
          }
        });
    }
    const timeline = bins.map((v) => (v.length ? middle(v) : null));
    const history = timeline.filter(Number.isFinite).sort(compare);
    require(history.length >= A.minimum, 'history');
    require(base.length >= 2, 'baseline');
    require(latest.length === 3 && Array.from(latest).every(level), 'early');
    return {
      timeline,
      moments,
      middleReading,
      filled: history.length,
      median: quantile(history),
      iqr: quantile(history, 0.75) - quantile(history, 0.25),
      raw: [middle(base), ...latest],
      example: [template(), template(true)].some((s) => text.trim().replace(/\r/g, '') === s.trim()),
    };
  }
  function template(withMiddle = false) {
    // A synthetic format example with an intentional gap. No record is sampled.
    const out = ['minute,glucose'];
    for (let t = -1440; t < -15; t += 5) {
      if (t >= -780 && t < -735) continue;
      const wave = (2 * Math.PI * t) / 1440;
      const bump = [-1210, -880, -492].reduce((s, pos) => s + 27 * Math.exp(-(((t - pos) / 68) ** 2)), 0);
      out.push(t + ',' + (92 + 5 * Math.sin(wave) + bump).toFixed(1));
    }
    out.push('-15,96', '-10,97', '-5,96', '15,100', '30,120');
    if (withMiddle) out.push('45,131');
    out.push('60,125');
    return out.join('\n') + '\n';
  }
  S.MealDayModel = Object.freeze({ limit, request, forecast, read, template, comparisons, clip, group });
})(globalThis.HWMStudio);
