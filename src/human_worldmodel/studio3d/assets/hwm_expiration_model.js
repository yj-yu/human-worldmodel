/* Fixed-window cumulative-volume estimators. Units are litres and seconds.
 * No current post-cut measurements enter training, prediction or support checks
 * in this viewer. The sufficient statistics were derived from NHANES 2007–08. */
(function (S) {
  'use strict';
  const data = S.ExpirationData,
    { training, penalties } = data;
  const methods = [
    'joint',
    'two',
    'profile',
    'last',
    'volume',
    'prior',
    'memory',
    'blend',
    'replay',
    'history',
    'summary',
  ];
  const sum = (x) => x.reduce((a, b) => a + b, 0);
  const accumulate = (y) => {
    let hi = 0;
    return y.map((v) => (hi = Math.max(hi, v)));
  };
  const valid = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  function check({ x, priorX, priorY }) {
    if (!valid(x, 10) || !valid(priorX, 10) || !valid(priorY, 50))
      throw RangeError('Expected 10 + 10 + 50 finite volumes');
    if (
      [...x, ...priorX].some((v) => v < -0.15 || v > 2.4) ||
      priorY.some((v) => v < -0.4 || v > 8) ||
      [x, priorX].some((v) => sum(v) < 0.1 || sum(v) > 9)
    )
      throw RangeError('Outside interactive volume bounds');
  }
  function features(kind, x, priorX, priorY) {
    if (kind === 'history' || kind === 'summary') {
      const a = [sum(x), Math.max(...x), x[8], x[9]];
      if (kind === 'history') a.push(...x.slice(0, 7));
      const terms = a.slice();
      for (let i = 0; i < a.length; i++) for (let j = i; j < a.length; j++) terms.push(a[i] * a[j]);
      return terms;
    }
    const dx = x.map((v, i) => v - priorX[i]),
      last = dx[9];
    const marks = data.landmarks.map((i) => priorY[i]);
    switch (kind) {
      case 'volume':
        return [sum(dx)];
      case 'last':
        return [last];
      case 'two':
        return [sum(dx), last];
      case 'profile':
        return dx;
      case 'prior':
        return marks;
      case 'joint':
        return [...priorX, ...marks, ...dx];
      default:
        throw RangeError('Unknown estimator');
    }
  }
  // The separate intercept is the training mean. Regularize every standardized
  // feature and solve all 50 right-hand sides with a single factorization.
  function train(kind, lambda) {
    const m = training[kind];
    if (!Object.hasOwn(training, kind) || !penalties.includes(lambda)) throw RangeError('Unknown fit');
    const n = m.mean.length,
      out = m.cross.map((v) => v.slice());
    const l = Array.from({ length: n }, (_, i) => new Float64Array(i + 1));
    for (let i = 0, u = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let a = m.gram[u++] + (i === j ? lambda : 0);
        for (let k = 0; k < j; k++) a -= l[i][k] * l[j][k];
        if (i === j && !(a > 0)) throw RangeError('Invalid covariance');
        l[i][j] = i === j ? Math.sqrt(a) : a / l[j][j];
      }
      for (let j = 0; j < i; j++) for (let t = 0; t < 50; t++) out[i][t] -= l[i][j] * out[j][t];
      for (let t = 0; t < 50; t++) out[i][t] /= l[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) for (let t = 0; t < 50; t++) out[i][t] -= l[j][i] * out[j][t];
      for (let t = 0; t < 50; t++) out[i][t] /= l[i][i];
    }
    const fit = { kind, lambda, slopes: out };
    cache.set(kind, fit);
    return fit;
  }
  const cache = new Map();
  function estimate(kind, config, x, priorX, priorY) {
    const row = training[kind];
    const lambda = config?.penalty?.[kind] ?? row.penalty;
    let fit = cache.get(kind);
    if (!fit || fit.lambda !== lambda) {
      fit = train(kind, lambda);
    }
    const a = features(kind, x, priorX, priorY),
      y = row.bias.slice();
    for (let j = 0; j < a.length; j++) {
      const z = (a[j] - row.mean[j]) / row.scale[j];
      for (let k = 0; k < 50; k++) y[k] += z * fit.slopes[j][k];
    }
    return y;
  }
  function predict(method, inputs, config = {}) {
    if (!methods.includes(method)) throw RangeError('Unknown method');
    check(inputs);
    const { x, priorX, priorY } = inputs;
    const { alpha = data.alpha, blend = data.blend } = config;
    if ([alpha, blend].some((a) => !Number.isFinite(a) || a < 0 || a > 1))
      throw RangeError('Mixing fraction');
    if (method === 'replay') return accumulate(priorY);
    if (method === 'history' || method === 'summary') return accumulate(estimate(method, config, x));
    if (method === 'memory' || method === 'blend') {
      const current = accumulate(estimate('history', config, x));
      if (method === 'blend') return accumulate(priorY).map((v, i) => blend * v + (1 - blend) * current[i]);
      const before = accumulate(estimate('history', config, priorX));
      return accumulate(current.map((v, i) => v + alpha * (priorY[i] - before[i])));
    }
    return accumulate(estimate(method, config, x, priorX, priorY).map((v, i) => v + priorY[i]));
  }
  function support(inputs) {
    const { limits: l } = data;
    const { x, priorX, priorY } = inputs;
    const outside = (a, [lo, hi]) => a < lo || a > hi;
    const flag = (a, bounds) => a.map((v, i) => outside(v, bounds[i]));
    const now = flag(x, l.current),
      delta = flag(
        x.map((v, i) => v - priorX[i]),
        l.delta,
      );
    const current = now.some(Boolean) || outside(sum(x), l.total);
    const earlier = flag(priorX, l.previous).some(Boolean) || outside(priorY[49], l.previousLast);
    return { current, earlier, now, delta, any: current || earlier || delta.some(Boolean) };
  }
  function trajectory(x, y) {
    if (!valid(x, 10) || !valid(y, 50)) throw RangeError('Invalid trace');
    const curve = [0];
    for (const v of x) curve.push(curve.at(-1) + v);
    return [...curve, ...y.map((v) => curve[10] + v)];
  }
  // Piecewise linear cumulative volume exactly integrates each signed 100 ms bin.
  // A tangent at a bin boundary uses the following interval. The right edge stops.
  function sample(trace, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 6) throw RangeError('Clock outside effort');
    const k = seconds * 10,
      i = Math.min(59, Math.floor(k)),
      v = trace[i],
      dv = trace[i + 1] - v;
    const volume = v + (k - i) * dv,
      flow = seconds >= 6 ? 0 : dv * 10;
    return { seconds, volume, flow, tail: seconds < 1 ? null : volume - trace[10], predicted: seconds > 1 };
  }
  function run(inputs, method = 'joint', config = {}) {
    const estimate = predict(method, inputs, config);
    const trace = trajectory(inputs.x, estimate),
      prior = trajectory(inputs.priorX, inputs.priorY);
    const checkRange = support(inputs);
    return { trace, prior, estimate, method, support: checkRange };
  }
  S.ExpirationModel = Object.freeze({
    methods,
    penalties,
    sum,
    check,
    features,
    train,
    predict,
    support,
    trajectory,
    sample,
    run,
  });
})(globalThis.HWMStudio);
