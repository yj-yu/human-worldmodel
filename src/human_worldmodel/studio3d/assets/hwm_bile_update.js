/* State correction from explicitly revealed ultrasound volumes. The
 * optional 120 minute target is passed exclusively to score(). */
(function (S) {
  'use strict';
  const B = S.Bile,
    M = S.BileData.model;
  const grid = [];
  for (const [lag, a] of [
    [0, 4],
    [8, 2],
    [20, 1],
  ])
    for (const [tau, b] of [
      [0.35, 1],
      [0.6, 2],
      [1, 4],
      [1.7, 2],
      [3, 1],
    ])
      for (const [r, w] of [
        [0.5, 1],
        [1, 2],
        [2, 1],
      ])
        for (let j = -5; j <= 5; j++) {
          grid.push({
            m: {
              ...M,
              delay: M.delay + lag,
              tau: M.tau * tau,
              recovery: M.recovery * r,
              contraction: M.contraction * 2 ** (j / 2),
            },
            prior: Math.log(a * b * w) - (j * j) / 8,
          });
        }
  function trace(m, fat, fast, end, cut = 0, startVolume = fast) {
    const rows = new Float64Array(end + 1);
    rows[cut] = startVolume;
    let x = startVolume / fast;
    for (let k = cut * 4 + 1; k <= end * 4; k++) {
      const right = k / 4;
      // For a reset before a delayed stimulus include recovery in the quiet interval.
      const elapsed = right - m.delay,
        active = Math.min(0.25, Math.max(0, elapsed));
      if (active < 0.25) x = 1 + (x - 1) * Math.exp(-m.recovery * (0.25 - active));
      if (active > 0) {
        const z = fat * Math.exp(-(elapsed - 0.5 * active) / m.tau);
        const k = m.recovery + (m.contraction * z) / (m.half + z);
        x += ((m.recovery - k * x) * -Math.expm1(-k * active)) / k;
      }
      if (k % 4 === 0) rows[k / 4] = fast * x;
    }
    return rows;
  }
  function adjust(fat, fast, cut, last) {
    let a = 0,
      b = 6;
    const trial = (c, t) => trace({ ...M, contraction: M.contraction * c }, fat, fast, t);
    for (let j = 0; j < 42; j++) {
      const mid = (a + b) / 2;
      if (trial(mid, cut)[cut] > last) a = mid;
      else b = mid;
    }
    const scale = (a + b) / 2,
      scaled = trial(scale, 120);
    return { scale, scaled, residual: scaled[cut] - last };
  }
  function update(fat, fast, first, cut, left, last) {
    const result = new Float64Array(121);
    let max = -Infinity;
    const members = grid.map(({ m, prior }) => {
      const scan = trace(m, fat, fast, cut);
      const a = ((scan[first] - left) * 25) / fast,
        b = ((scan[cut] - last) * 25) / fast;
      const likelihood = prior - 0.5 * (a * a + b * b);
      max = Math.max(max, likelihood);
      return { m, likelihood };
    });
    let sum = 0,
      sum2 = 0;
    for (const { m, likelihood } of members) {
      const w = Math.exp(likelihood - max);
      if (w < 1e-16) continue;
      const curve = trace(m, fat, fast, 120, cut, last);
      for (let j = cut; j <= 120; j++) result[j] += curve[j] * w;
      sum += w;
      sum2 += w * w;
    }
    for (let k = cut; k <= 120; k++) result[k] /= sum;
    return { values: result, effective: (sum * sum) / sum2 };
  }
  function check(fast, volume) {
    if (!B.inside(volume, 1, 75) || !B.inside(volume / fast, 0.06 - 1e-12, 1.5 + 1e-12))
      throw RangeError('Check measured volume');
  }
  function forecast({ fat, fast, mode, early, last }) {
    B.validate(fast);
    if (!B.inside(fat, 0.1, 90) || !['one', 'pair'].includes(mode))
      throw RangeError('Check meal or protocol');
    const pair = mode === 'pair',
      cut = pair ? 60 : 45;
    if (pair) check(fast, early);
    check(fast, last);
    const { scale, scaled, residual } = adjust(fat, fast, cut, last);
    const w = pair ? update(fat, fast, 30, 60, early, last) : null;
    const base = trace(M, fat, fast, 120);
    const reset = trace(M, fat, fast, 120, cut, last);
    const rows = [];
    for (let j = 0; j <= 120; j++) {
      const given = pair && j === 30 ? early : j === cut ? last : j === 0 ? fast : null;
      const after = j >= cut;
      rows.push({
        minute: j,
        frozen: base[j],
        given,
        carry: after ? last : null,
        reset: after ? reset[j] : null,
        scale: after ? scaled[j] : null,
        both: after && pair ? w.values[j] : null,
      });
    }
    return { mode, fast, fat, cut, scale, residual, effective: w?.effective, rows };
  }
  function score(fit, measured) {
    check(fit.fast, measured);
    const v = fit.rows[120],
      errors = {};
    for (const k of ['frozen', 'carry', 'reset', 'scale', 'both'])
      if (v[k] != null) errors[k] = Math.abs(v[k] - measured);
    return errors;
  }
  function csv(fit, measured) {
    if (measured != null) score(fit, measured);
    const headings =
      'minute,fat_g,given_ml,score_only_ml,frozen_ml,carry_ml,reset_ml,contraction_fit_ml,two_scan_ml';
    const lines = fit.rows.map((r) =>
      [
        r.minute,
        fit.fat,
        r.given,
        r.minute === 120 ? measured : null,
        r.frozen,
        r.carry,
        r.reset,
        r.scale,
        r.both,
      ]
        .map((x) => (x == null ? '' : x.toFixed(7)))
        .join(','),
    );
    return [headings, ...lines].join('\n') + '\n';
  }
  S.BileUpdate = Object.freeze({ forecast, score, csv, count: grid.length });
})(globalThis.HWMStudio);
