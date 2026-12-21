/* A population prior over independently advancing transport states.
 * A measurement changes the weights. It never injects food, resets a
 * concentration or replaces a pool. Each forecast keeps its own vintage.
 * Evaluation and limitations in tools/evidence/GLUCOSE_UPDATE.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.Transit;
  const fields = ['rate', 'glucose', 'inTransit', 'consumed', 'appeared', 'unassigned'];
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  function bank(points, history) {
    if (!Array.isArray(points) || points.length < 1 || points.length > 64) throw new RangeError('population');
    return points.map((theta) => T.predict(theta, history));
  }
  function observations(series) {
    let previous = 0;
    if (!Array.isArray(series)) throw new RangeError('measurements');
    for (const pair of series) {
      if (!Array.isArray(pair) || pair.length !== 2) throw new RangeError('measurement');
      const [at, delta] = pair;
      if (
        !Number.isInteger(at) ||
        at <= previous ||
        at > T.windowMinutes ||
        !Number.isFinite(delta) ||
        Math.abs(delta) > 1000
      )
        throw new RangeError('measurement');
      previous = at;
    }
    return previous;
  }
  function evidence(models, series, noise) {
    if (!Array.isArray(models) || !models.length || !Number.isFinite(noise) || noise < 1 || noise > 1000)
      throw new RangeError('noise or population');
    const at = observations(series);
    const log = models.map(() => 0);
    for (const [i, y] of series) {
      for (let j = 0; j < models.length; j++) {
        const residual = (y - models[j].glucose[i]) / noise;
        log[j] -= 0.5 * residual * residual;
      }
    }
    return { at, log };
  }
  function posterior(models, series, noise) {
    const { at, log } = evidence(models, series, noise);
    const peak = Math.max(...log);
    const relative = log.map((v) => Math.exp(v - peak));
    const norm = sum(relative);
    if (!(norm > 0)) throw new RangeError('weights');
    return { at, weights: relative.map((v) => v / norm) };
  }
  function forecast(models, series = [], noise = 15) {
    const { at, weights } = posterior(models, series, noise);
    return combine(models, weights, at, noise);
  }
  function combine(models, weights, at, noise) {
    if (
      !weights?.length ||
      weights.length !== models.length ||
      !weights.every((v) => Number.isFinite(v) && v >= 0) ||
      Math.abs(sum(weights) - 1) > 1e-9
    )
      throw new RangeError('weights');
    const n = T.windowMinutes;
    const f = { at, weights, noise };
    for (const name of fields) {
      const values = new Float64Array(n + 1);
      for (let j = 0; j < weights.length; j++) {
        const sequence = models[j][name];
        for (let t = 0; t <= n; t++) values[t] += weights[j] * sequence[t];
      }
      f[name] = values;
    }
    let error = 0;
    for (let t = 0; t <= n; t++) {
      const total = f.appeared[t] + f.inTransit[t] + f.unassigned[t];
      error = Math.max(error, Math.abs(total - f.consumed[t]));
      if (t) error = Math.max(error, Math.abs(f.appeared[t] - f.appeared[t - 1] - f.rate[t - 1]));
    }
    if (!(error < 1e-8) || !f.glucose.every(Number.isFinite)) throw new RangeError('conservation');
    f.error = error;
    return f;
  }
  // Each issuance uses its own prefix. Earlier per-minute values in the
  // new estimate are retrospective. Keep them out of forward scores.
  function successive(models, series, noise = 15) {
    observations(series);
    return Array.from({ length: series.length + 1 }, (_, i) => forecast(models, series.slice(0, i), noise));
  }
  S.GlucoseUpdate = Object.freeze({ bank, forecast, successive, evidence, combine });
})(globalThis);
