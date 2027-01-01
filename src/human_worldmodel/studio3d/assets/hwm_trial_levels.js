/* Approximate conditional plasma distribution for a synthetic first event.
 * trials.levels uses the same random stream and log likelihood. No clinical use. */
(function (S) {
  'use strict';
  const T = S.Trial,
    hours = Object.freeze([2, 6, 8, 10, 12, 24]),
    count = 4096;
  const sources = { prior: [], early: [0], latest: [1], both: [0, 1] };
  const variance = 0.0281,
    alternative = 0.128;
  const { exp, log, sqrt, max, min, abs } = Math;
  const assert = (ok, k) => {
    if (!ok) throw RangeError(k);
  };
  function bank(q, { seed = T.defaults.seed, n = count, smoking = 'never' } = {}) {
    assert(Number.isInteger(n) && n >= 1 && n <= 65536, 'n');
    assert(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, 'seed');
    const parameters = [],
      logs = hours.map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      const effects = T.draws(seed, (1 << 21) + i).z.slice(6);
      effects.fill(0, 3);
      const p = T.parameters({ ...q, effects }, { smoking, variable: true });
      const one = T.interval(p, 10, false);
      parameters.push({ cl: p.cl, vc: p.vc, vp: p.vp, ka: p.ka });
      for (let k = 0; k < hours.length; k++) {
        const v = log(one.read(hours[k]).plasma);
        assert(Number.isFinite(v), 'path');
        logs[k][i] = v;
      }
    }
    return { n, parameters, logs };
  }
  // A&S 26.2.17. Use the same normal CDF as trials.levels.
  function normal(z) {
    const x = abs(z),
      w = 1 / (1 + 0.2316419 * x),
      f = w * (0.31938153 + w * (-0.356563782 + w * (1.781477937 + w * (-1.821255978 + w * 1.330274429))));
    const tail = (f * exp(-0.5 * x * x)) / sqrt(2 * Math.PI);
    return z < 0 ? tail : 1 - tail;
  }
  function interval(levels, weights, s) {
    let lo = Infinity,
      hi = -Infinity;
    for (const v of levels) {
      lo = min(lo, v);
      hi = max(hi, v);
    }
    return [0.1, 0.9].map((p) => {
      let a = lo - 2 * s,
        b = hi + 2 * s;
      for (let i = 0; i < 27; i++) {
        const z = 0.5 * (a + b);
        let cdf = 0;
        for (let j = 0; j < levels.length; j++) cdf += weights[j] * normal((z - levels[j]) / s);
        if (cdf < p) a = z;
        else b = z;
      }
      return exp(0.5 * (a + b));
    });
  }
  // Values must contain exactly the permitted early readings in time order.
  // There is one set of weights for the entire first event.
  function condition({ n, logs, parameters }, values = [], source = 'prior', v = variance) {
    assert(Object.hasOwn(sources, source) && typeof source === 'string', 'source');
    const idx = sources[source];
    assert(
      Array.isArray(values) &&
        values.length === idx.length &&
        Array.from(values).every((x) => Number.isFinite(x) && x > 0),
      'values',
    );
    assert(Number.isFinite(v) && v >= 0.0001 && v <= 1, 'variance');
    const weights = new Float64Array(n),
      observed = values.map(log);
    let top = -Infinity,
      sum = 0,
      moment = 0;
    for (let i = 0; i < n; i++) {
      let err = 0;
      for (let j = 0; j < idx.length; j++) err += (logs[idx[j]][i] - observed[j]) ** 2;
      weights[i] = (-0.5 * err) / v;
      top = max(top, weights[i]);
    }
    for (let i = 0; i < n; i++) sum += weights[i] = exp(weights[i] - top);
    for (let i = 0; i < n; i++) {
      weights[i] /= sum;
      moment += weights[i] * weights[i];
    }
    const center = logs.map((column) => {
      let a = 0;
      for (let j = 0; j < n; j++) a += weights[j] * column[j];
      return a;
    });
    // The point forecasts need not trace one admissible mass balance.
    // For the 3D scene pick the complete path closest in log space at all
    // six times to the weighted center, with no access to future outcomes.
    let selected = 0,
      distance = Infinity;
    for (let j = 0; j < n; j++) {
      let d = 0;
      for (let k = 0; k < hours.length; k++) d += (logs[k][j] - center[k]) ** 2;
      if (d < distance) {
        selected = j;
        distance = d;
      }
    }
    const limits = logs.slice(2).map((row) => interval(row, weights, sqrt(v)));
    return { point: center.slice(2).map(exp), limits, effective: 1 / moment, example: parameters[selected] };
  }
  S.TrialLevels = Object.freeze({ bank, condition, hours, count, variance, alternative });
})(globalThis.HWMStudio);
