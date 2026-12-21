/* Error dynamics for the full two-hour forecast. Interleave glucose and
 * pulse by time throughout. All updates start again at the frozen prior.
 * A draw is a correlated 48-vector, never 48 independent marginal samples. */
(function (S) {
  'use strict';
  const data = S.ConditionData;
  const size = 48,
    count = 8;
  const check = (ok, k) => {
    if (!ok) throw new RangeError(k);
  };
  check(data.weights === S.RolloutData.model.source_fit_sha256, 'model');
  const cells = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  function unpack(fit) {
    const { mean, cov: tri } = fit;
    check(mean.length === size && tri.length === (size * (size + 1)) / 2, 'fit');
    const cov = cells(size, (i) =>
      cells(size, (j) => {
        const a = Math.max(i, j);
        return tri[(a * (a + 1)) / 2 + Math.min(i, j)];
      }),
    );
    const root = cells(size, () => Array(size).fill(0));
    for (let i = 0; i < size; i++)
      for (let j = 0; j <= i; j++) {
        let v = cov[i][j];
        for (let k = 0; k < j; k++) v -= root[i][k] * root[j][k];
        if (i === j) check(v > 0, 'covariance');
        root[i][j] = i === j ? Math.sqrt(v) : v / root[j][j];
      }
    return { mean, cov, root };
  }
  const models = { index: unpack(data.fits.index), recorded: unpack(data.fits.recorded) };
  // Mulberry32 + Box-Muller. Keep the same innovations across edits so a
  // change of observations moves matching paths and never redraws the prior.
  function noise(seed, n = count) {
    check(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, 'seed');
    check(Number.isInteger(n) && n >= 0 && n <= 128, 'size');
    let state = seed;
    const uniform = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let z = Math.imul(state ^ (state >>> 15), 1 | state);
      z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
      return (((z ^ (z >>> 14)) >>> 0) + 0.5) / 4294967296;
    };
    return cells(n, () =>
      cells(size / 2, () => {
        const radius = Math.sqrt(-2 * Math.log(uniform())),
          angle = 2 * Math.PI * uniform();
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      }).flat(),
    );
  }
  function pairs(values) {
    return cells(size / 2, (i) => values.slice(2 * i, 2 * i + 2));
  }
  function checked(path, n, missing) {
    check(Array.isArray(path) && path.length === n, 'path');
    return cells(n, (i) => {
      const pair = path[i];
      check(Array.isArray(pair) && pair.length === 2, 'pair');
      return cells(2, (j) => {
        const v = pair[j];
        check(Number.isFinite(v) || (missing && v === null), 'value');
        if (missing && v !== null) check(v > 0 && v <= 1000, 'reading');
        return v;
      });
    }).flat();
  }
  function forecast(policy, first, early, errors = []) {
    check(Object.hasOwn(models, policy), 'policy');
    const { mean, cov, root } = models[policy];
    const ref = checked(first, 24, false);
    const extra = early?.length === 9;
    const observed = checked(early, extra ? 9 : 6, true);
    if (extra)
      check(
        observed.slice(12, 16).every((v) => v === null),
        'skipped bins',
      );
    const mu = mean.slice(),
      c = cov.map((row) => row.slice());
    const scale = (i) => data.scale[i % 2];
    check(Array.isArray(errors) && errors.length <= 128, 'samples');
    const draws = Array.from(errors, (w) => {
      check(Array.isArray(w) && w.length === size && Array.from(w).every(Number.isFinite), 'noise');
      return mean.map((v, i) => {
        let a = v;
        for (let k = 0; k <= i; k++) a += root[i][k] * w[k];
        return a;
      });
    });
    // Scalar Schur complements implement a block Gaussian update, in the
    // order observations arrived. Reuse the gain for all conditional draws.
    for (let i = 0; i < observed.length; i++) {
      if (observed[i] === null) continue;
      const r = (observed[i] - ref[i]) / scale(i);
      const row = c[i].slice();
      check(row[i] > 0, 'variance');
      const gain = row.map((v) => v / row[i]);
      for (const vector of [mu, ...draws]) {
        const delta = r - vector[i];
        for (let j = 0; j < size; j++) vector[j] += gain[j] * delta;
        vector[i] = r;
      }
      for (let j = 0; j < size; j++)
        for (let k = 0; k <= j; k++) {
          c[k][j] = c[j][k] = j === i || k === i ? 0 : c[j][k] - gain[j] * row[k];
        }
    }
    const physical = (v) => v.map((x, i) => ref[i] + scale(i) * x);
    const band = (v, a) => {
      const m = physical(v),
        radius = v.map((_, i) => {
          check(a[i][i] >= 0, 'variance');
          return data.z * scale(i) * Math.sqrt(a[i][i]);
        });
      return {
        mean: pairs(m),
        low: pairs(m.map((x, i) => x - radius[i])),
        high: pairs(m.map((x, i) => x + radius[i])),
      };
    };
    return {
      prior: band(mean, cov),
      updated: band(mu, c),
      draws: draws.map((v) => pairs(physical(v))),
      used: observed.filter(Number.isFinite).length,
      covariance: c,
    };
  }
  S.Condition = Object.freeze({ noise, forecast, count });
})(globalThis.HWMStudio);
