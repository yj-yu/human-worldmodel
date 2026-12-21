/* Learn a rider-specific moment curve from completed reference settings.
 * Separate from motion synthesis and the whole-body oxygen equations.
 * Equations and the omitted rider/setting evaluation in PEDAL_TRANSFER.md.
 * Each call starts with the population prior. No persistence or network. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    P = S.PedalModel;
  const K = 13,
    N = 3 * K,
    TAU = 2 * Math.PI;
  const vector = (n) => new Float64Array(n);
  const rows = (n, m) => Array.from({ length: n }, () => vector(m));
  const array = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const key = (r) => r.watts + '/' + r.rpm;
  function design(w, c) {
    if (!P.supported(w, c)) throw new RangeError('setting');
    return [1, (P.torque(w, c) - 25) / 10, (c / 80) ** 2 - 1];
  }
  function unpack(data, n) {
    const a = rows(n, n);
    if (data.length !== (n * (n + 1)) / 2) throw new RangeError('covariance');
    let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) a[i][j] = a[j][i] = data[k++];
    return a;
  }
  // Orthonormal for the mean over 360 equally spaced phases.
  const basis = array(K, (k) =>
    Float64Array.from({ length: 360 }, (_, i) => {
      if (!k) return 1;
      const f = k % 2 ? Math.cos : Math.sin;
      return Math.SQRT2 * f((Math.ceil(k / 2) * TAU * i) / 360);
    }),
  );
  function compress(trace) {
    if (trace?.length !== 360 || !trace.every(Number.isFinite)) throw new RangeError('curve');
    const out = vector(K);
    for (let k = 0; k < K; k++) {
      for (let j = 0; j < 360; j++) out[k] += trace[j] * basis[k][j];
      out[k] /= 360;
    }
    return out;
  }
  function expand(coeff) {
    const raw = coeff.map((v, i) => v * (i ? Math.SQRT2 : 1));
    return (theta) => P.series(raw, theta);
  }
  function combine(x, bank) {
    return Float64Array.from({ length: K }, (_, i) => x[0] * bank[0][i] + x[1] * bank[1][i] + x[2] * bank[2][i]);
  }
  // In-place Cholesky factorization, multiple right-hand sides.
  function solve(a, rhs) {
    for (let i = 0; i < K; i++)
      for (let j = 0; j <= i; j++) {
        let v = a[i][j];
        for (let k = 0; k < j; k++) v -= a[i][k] * a[j][k];
        if (i === j && !(v > 0)) throw new RangeError('covariance');
        a[i][j] = i === j ? Math.sqrt(v) : v / a[j][j];
      }
    for (const b of rhs) {
      for (let i = 0; i < K; i++) {
        for (let j = 0; j < i; j++) b[i] -= a[i][j] * b[j];
        b[i] /= a[i][i];
      }
      for (let i = K - 1; i >= 0; i--) {
        for (let j = i + 1; j < K; j++) b[i] -= a[j][i] * b[j];
        b[i] /= a[i][i];
      }
    }
  }
  function condition(m, V, R, x, error) {
    const cross = rows(N, K),
      innovation = error.slice();
    for (let j = 0; j < K; j++) {
      for (let b = 0; b < 3; b++) {
        innovation[j] -= x[b] * m[b][j];
        for (let i = 0; i < N; i++) cross[i][j] += x[b] * V[i][b * K + j];
      }
    }
    const system = R.map((row) => row.slice());
    for (let i = 0; i < K; i++)
      for (let j = 0; j < K; j++) for (let b = 0; b < 3; b++) system[i][j] += x[b] * cross[b * K + i][j];
    const gain = cross.map((row) => row.slice());
    solve(system, gain);
    for (let i = 0; i < N; i++) {
      const result = m[Math.floor(i / K)];
      for (let k = 0; k < K; k++) result[i % K] += gain[i][k] * innovation[k];
      for (let j = 0; j <= i; j++) {
        let v = V[i][j];
        for (let k = 0; k < K; k++) v -= gain[i][k] * cross[j][k];
        V[i][j] = V[j][i] = v;
      }
    }
  }
  function learn(refs = [], weights = S.PedalTransferData.weights, slopes = true) {
    if (!Array.isArray(refs) || refs.length > 2 || new Set(refs.map(key)).size !== refs.length)
      throw new RangeError('references');
    const m = rows(3, K),
      V = unpack(weights.prior, N),
      R = unpack(weights.noise, K);
    if (!slopes) for (let i = 0; i < N; i++) V[i].fill(0, i < K ? K : 0);
    const carry = vector(K),
      copy = vector(K);
    const used = refs.map(key);
    for (const ref of refs) {
      const x = design(ref.watts, ref.rpm);
      const observed = compress(ref.moment),
        expected = combine(x, weights.mean);
      const residual = observed.map((v, i) => v - expected[i]);
      for (let k = 0; k < K; k++) {
        copy[k] += observed[k] / refs.length;
        carry[k] += residual[k] / refs.length;
      }
      condition(m, V, R, x, residual);
    }
    return Object.freeze({
      count: used.length,
      predict(watts, rpm) {
        if (!P.supported(watts, rpm)) return null;
        const x = design(watts, rpm),
          pop = combine(x, weights.mean),
          offset = combine(x, m);
        return {
          used: used.includes(key({ watts, rpm })),
          population: expand(pop),
          copy: used.length ? expand(copy) : null,
          carry: used.length ? expand(pop.map((v, i) => v + carry[i])) : null,
          adaptive: expand(pop.map((v, i) => v + offset[i])),
        };
      },
    });
  }
  S.PedalLearning = Object.freeze({ learn });
})(globalThis);
