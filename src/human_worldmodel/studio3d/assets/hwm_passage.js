/* A causal Gaussian process for the residuals around the intake model.
 * At a new issue use the prefix of CGM, then independent, fresh innovations.
 * Methods, transfer failures and reproducible checks in tools/evidence/PASSAGE.md. */
(function (S) {
  'use strict';
  const N = 12,
    count = 4096;
  const check = (ok, why = 'passage') => {
    if (!ok) throw RangeError(why);
  };
  const array = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const zeros = (n) => new Float64Array(n);
  const data = S.PassageData;
  // Never let a locally fitted model replace public weights or share their
  // factor cache. Only checked immutable objects can enter the local cache.
  const factors = new WeakMap([[data, new Map()]]);
  function local(text) {
    check(typeof text === 'string' && text.length <= 32768 && new TextEncoder().encode(text).byteLength <= 32768);
    const m = JSON.parse(text);
    check(m && m.format === 'hwm.cgm-path.v1' && ['synthetic', 'local'].includes(m.source));
    check(Object.keys(m).sort().join(',') === 'format,second,source,weights');
    const vector = (v, n, limit) =>
      Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && Math.abs(x) <= limit);
    const w = m.weights,
      a = m.second;
    check(vector(w, 21, 204) && w.reduce((s, x) => s + x * x, 0) <= 204 ** 2);
    check(Array.isArray(a) && a.length === N && a.every((r) => vector(r, N, 1e8)));
    check(a.every((r, i) => r.every((x, j) => x === a[j][i])));
    a.forEach(Object.freeze);
    Object.freeze(a);
    Object.freeze(w);
    Object.freeze(m);
    factors.set(m, new Map());
    check(factor('full', m).every((r, i) => r[i] >= 0.00099));
    factor('adjacent', m);
    return m;
  }
  let grid;
  function normals() {
    if (grid) return grid;
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    const shift = primes.map((p) => Math.sqrt(p) % 1);
    function coord(i, j) {
      const p = primes[j];
      let f = 0,
        scale = 1 / p;
      while (i) {
        f += (i % p) * scale;
        i = Math.floor(i / p);
        scale /= p;
      }
      return (f + shift[j]) % 1;
    }
    grid = zeros(N * count);
    for (let i = 0; i < count / 2; i++)
      for (let j = 0; j < N; j += 2) {
        const r = Math.sqrt(-2 * Math.log(coord(i + 1, j)));
        const theta = 2 * Math.PI * coord(i + 1, j + 1);
        const k = i * N + j;
        grid[k] = r * Math.cos(theta);
        grid[k + 1] = r * Math.sin(theta);
        grid[k + (count * N) / 2] = -grid[k];
        grid[k + (count * N) / 2 + 1] = -grid[k + 1];
      }
    return grid;
  }
  function factor(mode, model = data) {
    check(factors.has(model));
    const basis = factors.get(model);
    const matrix = model.second;
    if (basis.has(mode)) return basis.get(mode);
    check(['full', 'adjacent', 'independent'].includes(mode));
    const l = array(N, () => zeros(N));
    for (let i = 0; i < N; i++) {
      if (mode === 'independent' || i === 0) l[i][i] = Math.sqrt(matrix[i][i]);
      else if (mode === 'adjacent') {
        const k = matrix[i][i - 1] / matrix[i - 1][i - 1];
        for (let j = 0; j < i; j++) l[i][j] = l[i - 1][j] * k;
        l[i][i] = Math.sqrt(matrix[i][i] - k * matrix[i][i - 1]);
      } else {
        for (let j = 0; j <= i; j++) {
          let a = matrix[i][j];
          for (let m = 0; m < j; m++) a -= l[i][m] * l[j][m];
          l[i][j] = j === i ? Math.sqrt(a) : a / l[j][j];
        }
      }
      check(l[i][i] > 0);
    }
    basis.set(mode, l);
    return l;
  }
  // Standard normal CDF. Positive series times the density, symmetric in x.
  function phi(x) {
    if (Math.abs(x) > 8.3) return x > 0 ? 1 : 0;
    const v = x * x;
    let sum = x,
      a = x;
    for (let i = 3; i < 281; i += 2) {
      a *= v / i;
      if (sum + a === sum) break;
      sum += a;
    }
    return Math.max(0, Math.min(1, 0.5 + (Math.exp(-0.5 * v) * sum) / Math.sqrt(2 * Math.PI)));
  }
  // Resolve the known innovations in chronological order. Keeping the lower
  // right block is exact only for an unbroken prefix of measurements.
  function condition(values, observed, l) {
    const h = observed.length;
    const z = zeros(h),
      mu = values.slice(),
      sd = Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < Math.min(i, h); j++) mu[i] += l[i][j] * z[j];
      if (i < h) {
        z[i] = (observed[i] - mu[i]) / l[i][i];
        mu[i] = observed[i];
      } else {
        for (let j = h; j <= i; j++) sd[i] += l[i][j] ** 2;
        sd[i] = Math.sqrt(sd[i]);
      }
    }
    return { mu, sd };
  }
  // Reuse all residual paths within a validation fold. This also keeps
  // first-visit scoring independent from the interactive chart.
  function scorer(model, mode) {
    const l = factor(mode, model),
      z = normals(),
      errors = zeros(count * N);
    for (let k = 0; k < errors.length; k += N)
      for (let i = 0; i < N; i++) {
        let v = 0;
        for (let j = 0; j <= i; j++) v += l[i][j] * z[k + j];
        errors[k + i] = v;
      }
    return (changes, rise) => {
      const first = zeros(N);
      for (let k = 0; k < errors.length; k += N) {
        for (let i = 0; i < N; i++)
          if (changes[i] + errors[k + i] >= rise) {
            first[i] += 1 / count;
            break;
          }
      }
      for (let i = 1; i < N; i++) first[i] += first[i - 1];
      return first;
    };
  }
  // Reorder exact readings ahead of gaps, without assuming an elapsed
  // unknown is below the threshold. Rotate columns back to a triangular
  // factor. Orthogonal rotations leave the joint error distribution intact.
  function reordered(lower, order) {
    if (order.every((k, i) => k === i)) return lower;
    const m = order.map((k) => lower[k].slice());
    for (let i = 0; i < N; i++) {
      for (let j = N - 1; j > i; j--) {
        if (!m[i][j]) continue;
        const r = Math.hypot(m[i][i], m[i][j]),
          c = m[i][i] / r,
          s = m[i][j] / r;
        m[i][i] = r;
        m[i][j] = 0;
        for (let k = i + 1; k < N; k++) {
          const x = m[k][i],
            y = m[k][j];
          m[k][i] = c * x + s * y;
          m[k][j] = c * y - s * x;
        }
      }
      if (m[i][i] < 0) for (let k = i; k < N; k++) m[k][i] *= -1;
      check(Number.isFinite(m[i][i]) && m[i][i] > 0, 'unstable');
    }
    return m;
  }
  const gap = '?';
  function paths(values, observed = [], memory = 'full', model = data) {
    check(Array.isArray(values) && values.length === N + 1 && [...values].every(Number.isFinite));
    check(
      Array.isArray(observed) &&
        observed.length <= N &&
        [...observed].every((v) => v === gap || (Number.isFinite(v) && v >= 40 && v <= 400)),
      'reading',
    );
    const prefix = observed.slice();
    const exact = [],
      unknown = [];
    for (let i = 0; i < N; i++) {
      if (i < prefix.length && prefix[i] !== gap) exact.push(i);
      else unknown.push(i);
    }
    const order = exact.concat(unknown),
      h = exact.length;
    const l = reordered(factor(memory, model), order);
    const result = condition(
      order.map((i) => values[i + 1]),
      exact.map((i) => prefix[i]),
      l,
    );
    const mu = [],
      sd = [];
    order.forEach((i, j) => {
      mu[i] = result.mu[j];
      sd[i] = result.sd[j];
    });
    check(mu.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6) && sd.every(Number.isFinite), 'unstable');
    const noise = normals();
    const start = values[0];
    const samples = zeros(count * N);
    for (let k = 0; k < samples.length; k += N)
      for (let j = 0; j < N; j++) {
        let q = result.mu[j];
        for (let a = h; a <= j; a++) q += l[j][a] * noise[k + a - h];
        samples[k + order[j]] = q;
      }
    function path(index) {
      check(Number.isInteger(index) && index >= 0 && index < count);
      return [start, ...samples.subarray(N * index, N * (index + 1))];
    }
    function visit(rise = 20) {
      check(Number.isFinite(rise) && rise > 0 && Number.isFinite(start + rise), 'rise');
      const target = start + rise,
        first = Array(N).fill(0);
      if (memory === 'independent') {
        let alive = 1;
        for (let i = 0; i < N; i++) {
          const below = sd[i] === 0 ? Number(mu[i] < target) : phi((target - mu[i]) / sd[i]);
          first[i] = alive * (1 - below);
          alive *= below;
        }
      } else {
        for (let k = 0; k < samples.length; k += N) {
          for (let j = 0; j < N; j++)
            if (samples[k + j] >= target) {
              first[j] += 1 / count;
              break;
            }
        }
      }
      let p = 0;
      const by = first.map((f) => Math.min(1, (p += f)));
      const already = prefix.length ? by[prefix.length - 1] : 0;
      const ifNoVisit = already >= 1 ? null : by.slice(prefix.length).map((x) => (x - already) / (1 - already));
      return { target, first, by, none: 1 - by[N - 1], already, ifNoVisit };
    }
    return { start, observed: prefix, memory, mu: [start, ...mu], sd: [0, ...sd], path, visit };
  }
  function compute(history, minute, actions, observed = [], memory = 'full', params = data) {
    const model = S.IntakeModel;
    check(Array.isArray(actions));
    check(data.weights.every((w, i) => w === model.weights[i]));
    check(factors.has(params));
    const rows = model.run(history, minute, actions, { horizon: 60, w: params.weights });
    check(
      model.total(actions).every((v, i) => v <= data.scale_grams[i] * 3 + 1e-8),
      'limit',
    );
    return paths(
      rows.map((r) => r.value),
      observed,
      memory,
      params,
    );
  }
  // Hold innovations and readings fixed when editing future ingestion.
  // No calculated glucose enters the mechanistic solver as a measurement.
  function cut(s, v, body, minute, readings, memory, params = data) {
    const t = s.origin + minute;
    check(
      Number.isInteger(minute) && minute >= 5 && minute <= 60 && minute % 5 === 0 && minute >= readings.length * 5,
      'past',
    );
    check(v.events && body && t < 1440, 'time');
    const trial = S.WorldSession.intervene(body, t, { mode: 'stop', stop: ['meal'], history: v.assumptions });
    const actions = trial.after.events
      .filter((e) => e.kind === 'meal' && e.at >= s.origin && e.at < s.origin + 120)
      .map((e) => ({ at: e.at - s.origin, minutes: e.duration, grams: S.IntakeSession.grams(e) }));
    const forecast = compute(s.history, s.start + s.origin, actions, readings, memory, params);
    const removed = S.IntakeModel.total(actions).map((g, i) => v.total[i] - g);
    check(
      removed.some((x) => x > 0),
      'inactive',
    );
    return { trial, actions, forecast, removed, minute };
  }
  S.Passage = Object.freeze({ paths, compute, cut, count, local, scorer, gap });
})(globalThis.HWMStudio);
