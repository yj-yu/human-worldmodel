/* NHANES repeat collections. The test split is visible only through
 * a locked comparison. Live fits use aggregate training moments, and
 * only the earlier calibration wave for checking raw model error. */
(function (S) {
  'use strict';
  const D = S.CollectionData;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
  function features({ first, elapsed, wait }) {
    if (![first, elapsed, wait].every((x) => Number.isFinite(x) && x > 0))
      throw RangeError('Positive cup and times');
    return [1, wait / 60, Math.log(wait / 60), Math.log1p(first), first / 100, Math.log(elapsed / 60)];
  }
  function predict(entry) {
    const x = features(entry);
    const { first, elapsed, wait } = entry,
      rate = first / elapsed;
    const out = {
      baseline: 0.8 * wait,
      median: D.models.median_rate * wait,
      carry: rate * wait,
      bounded: clip(rate, 0.2, 3) * wait,
    };
    for (const k of Object.keys(D.counts)) {
      out[k] = Math.max(0, dot(D.models[k], x));
      out['q_' + k] = Math.max(0, dot(D.median.models[k], x));
    }
    return out;
  }
  function interval(key, prediction) {
    if (!Object.hasOwn(D.radii, key) || !Number.isFinite(prediction) || prediction < 0) return null;
    const r = D.radii[key];
    return [Math.max(0, prediction - r), prediction + r];
  }
  // Cholesky solve of the penalized correlation matrix. The intercept
  // comes from the fitted means and never receives a ridge penalty.
  function solve(a, y) {
    const n = y.length,
      l = a.map((row) => row.map(() => 0)),
      out = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let v = a[i][j];
        for (let p = 0; p < j; p++) v -= l[i][p] * l[j][p];
        if (j === i && v <= 0) throw Error('Singular moment');
        l[i][j] = i === j ? Math.sqrt(v) : v / l[j][j];
      }
      let q = y[i];
      for (let j = 0; j < i; j++) q -= l[i][j] * out[j];
      out[i] = q / l[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let r = out[i];
      for (let j = i + 1; j < n; j++) r -= l[j][i] * out[j];
      out[i] = r / l[i][i];
    }
    return out;
  }
  function rmse(g, beta) {
    // Exact squared residual sum of raw predictions. Clipping after fitting
    // needs individual observations and is reserved for the locked scores.
    const w = [...beta, ...Array(6 - beta.length).fill(0), -1];
    return Math.sqrt(
      Math.max(
        0,
        dot(
          w,
          g.map((row) => dot(w, row)),
        ) / g[0][0],
      ),
    );
  }
  function fit(waves = 'FGH', key = 'history', alpha = D.penalty) {
    if (
      typeof waves !== 'string' ||
      !waves ||
      !/^F?G?H?$/.test(waves) ||
      !Object.hasOwn(D.counts, key) ||
      !Number.isFinite(alpha) ||
      alpha < 0.0001 ||
      alpha > 10
    )
      throw RangeError('Collection fit');
    const g = D.moments.F.map((r, i) =>
      r.map((_, j) => Array.from(waves).reduce((v, k) => v + D.moments[k][i][j], 0)),
    );
    const n = g[0][0];
    const mu = g[0].map((v) => v / n);
    const cov = (j, k) => g[j][k] / n - mu[j] * mu[k];
    const columns = Array.from({ length: D.counts[key] }, (_, i) => i + 1);
    const scale = columns.map((j) => Math.sqrt(cov(j, j)));
    const gram = columns.map((j, i) =>
      columns.map((k, h) => cov(j, k) / (scale[i] * scale[h]) + (h === i ? alpha : 0)),
    );
    const standardized = solve(
      gram,
      columns.map((j, i) => cov(j, 6) / scale[i]),
    );
    const slopes = standardized.map((v, i) => v / scale[i]);
    const beta = [mu[6] - dot(slopes, mu.slice(1)), ...slopes];
    return { waves, key, n, alpha, beta, train: rmse(g, beta), check: rmse(D.moments.I, beta) };
  }
  function estimate(model, entry) {
    return Math.max(0, dot(model.beta, features(entry)));
  }
  S.CollectionFit = Object.freeze({ fit, estimate, features, predict, interval });
})(globalThis.HWMStudio);
