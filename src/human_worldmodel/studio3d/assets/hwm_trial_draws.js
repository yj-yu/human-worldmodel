/* Portable repeated-dose parent PK experiment. The table of synthetic
 * trajectories is generated in memory only. The fixed retrospective
 * scores use a separately sampled Python bank (see cohort_kinetic_plan).
 * No individual clinical data, prescription or efficacy estimate. */
(function (S) {
  'use strict';
  const D = S.TrialDisposition,
    { uniform } = S.Trial;
  const { abs, min, max, PI, exp, expm1, log, log1p, cos, sin, sqrt } = Math;
  const seed = 73026733,
    n = 65536,
    count = 9,
    day = 42;
  const times = Object.freeze(Array.from({ length: count }, (_, i) => i / 2));
  const factors = [0, 0.368, 0.313, 0.619, 0.236, 0.391, 0.463, 0.603, 1.89].map((cv) =>
    sqrt(log1p(cv * cv)),
  );
  // log Gamma(s+1), s>=2. Shift the argument before Stirling's
  // expansion so the first omitted term is below double precision.
  function logGamma1(s) {
    let adj = 0;
    while (s < 12) {
      s++;
      adj -= log(s);
    }
    const p = 1 / s ** 2;
    const tail =
      1 / 12 +
      p * (-1 / 360 + p * (1 / 1260 + p * (-1 / 1680 + p * (1 / 1188 + p * (-691 / 360360 + p / 156)))));
    return (s + 0.5) * log(s) - s + 0.9189385332046727 + adj + tail / s;
  }
  const past = (x, s) => x > s && x - s - s * log(x / s) > 46;
  // Evaluate the lower gamma series with Kummer's transformation
  // for rate < loss. Both series consist of positive terms.
  function core(t, loss, rate, s, lg, tilt) {
    if (t === 0) return 0;
    const u = t * rate,
      x = (rate - loss) * t;
    if (past(x, s)) return exp(-loss * t + tilt);
    const head = s * log(u) - u - lg;
    if (x <= 0 && head < -46) return 0;
    let sum = 1,
      term = 1,
      offset = 0;
    for (let j = 1; j <= 8192; j++) {
      term *= x >= 0 ? x / (s + j) : (-x / j) * ((s + j - 1) / (s + j));
      sum += term;
      if (term <= sum * 1e-16) return exp(head + offset + (x < 0 ? x : 0)) * sum;
      if (term > 1e150) {
        offset += 150 * Math.LN10;
        term *= 1e-150;
        sum *= 1e-150;
      }
    }
    throw RangeError('Transit series');
  }
  // Once the tilted gamma upper tail is below exp(-46), every older
  // daily dose contributes a geometric residual. A negative tilt
  // argument requires explicit summation until the pulse vanishes.
  function response(loss, rate, s, lg, days) {
    const tilt = loss < rate ? -s * log1p(-loss / rate) : 0;
    let j = 1;
    while (j < days && !past(24 * j * (rate - loss), s) && !(rate <= loss && past(24 * j * rate, s))) j++;
    const residual =
      j === days || loss >= rate
        ? 0
        : (exp(-24 * j * loss + tilt) * expm1(-24 * loss * (days - j))) / expm1(-24 * loss);
    return (t) => {
      let v = residual === 0 ? 0 : residual * exp(-loss * t);
      for (let i = 0; i < j; i++) v += core(t + 24 * i, loss, rate, s, lg, tilt);
      return v;
    };
  }

  function normals(index) {
    if (!Number.isInteger(index) || index < 0 || index > 5000000) throw RangeError('Draw index');
    const z = new Float64Array(10);
    for (let i = 0; i < 10; i += 2) {
      const r = sqrt(-2 * log(uniform(seed, index >>> 1, i))) * (index % 2 ? -1 : 1);
      const a = 2 * PI * uniform(seed, index >>> 1, i + 1);
      z[i] = r * cos(a);
      z[i + 1] = r * sin(a);
    }
    return z;
  }
  // Independent truncations by rejection of the normal pair.
  function participant(index) {
    let age,
      weight,
      attempt = 0;
    do {
      const base = seed + 157 + attempt++ * 48271;
      const r = sqrt(-2 * log(uniform(base, index, 12))),
        a = 2 * PI * uniform(base, index, 13);
      age = 50.8 + 13.8 * r * cos(a);
      weight = 81 + 20.2 * r * sin(a);
    } while (age < 18 || age > 85 || weight < 40 || weight > 160);
    const u = uniform(seed, index, 17),
      female = uniform(seed, index, 18) < 15 / 48;
    return { age, weight, female, crcl: u < 0.25 ? 30 : u < 0.75 ? 60 : 90 };
  }
  // Nine random effects influence the parent. D3OG never feeds back
  // into parent concentration, so the two metabolite effects integrate out.
  function trajectory(q, z, days = day) {
    if (!Number.isInteger(days) || days < 1 || days > 84 || z.length < 9) throw RangeError('PK schedule');
    const p = D.parameters(q, q.crcl);
    const scale = (i) => exp(factors[i] * z[i]);
    const cl = p.formation * scale(1) + p.other * scale(2) + p.renal * scale(3);
    const vc = p.centralL * scale(4),
      vt = p.tissueL * scale(6),
      flow = p.flow * scale(5);
    const a = (cl + flow) / vc,
      b = flow / vt;
    const fast = (a + b + sqrt((a - b) ** 2 + (4 * b * flow) / vc)) / 2;
    const slow = ((cl / vc) * b) / fast,
      split = (fast - b) / (fast - slow);
    const nn = 5.45 * scale(8),
      s = nn + 2,
      rate = (nn + 1) / (0.475 * scale(7));
    const lg = logGamma1(s);
    const bio = 0.858 / (0.858 + 0.142 * exp((-0.111 / 0.142) * z[0]));
    const f = response(fast, rate, s, lg, days),
      g = response(slow, rate, s, lg, days);
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const t = times[i];
      out[i] = ((10000 * bio) / vc) * (split * f(t) + (1 - split) * g(t));
      if (!Number.isFinite(out[i]) || out[i] < 0) throw RangeError('Plasma');
    }
    return out;
  }
  function simulate(i, profile = null) {
    return trajectory(profile ?? participant(i), normals(i));
  }

  // Store only ephemeral simulation columns and four orderings. Target
  // values are never read while assigning likelihood weights.
  const targets = [5, 6, 7, 8],
    levels = [0.1, 0.5, 0.9];
  function allocate(size = n) {
    if (!Number.isInteger(size) || size < 2 || size > n) throw RangeError('Resolution');
    const cols = Array.from({ length: count }, () => new Float64Array(size));
    return { cols, size, progress: 0, order: new Map(), prior: [] };
  }
  function generate(state, profile, lim) {
    if (!Number.isInteger(lim) || lim < 1) throw RangeError('Batch size');
    const key = profile ? [profile.age, profile.weight, +profile.female, profile.crcl].join('/') : 'mixed';
    if (state.key !== undefined && state.key !== key) throw RangeError('Mixed profile');
    state.key = key;
    const start = state.progress,
      end = min(state.size, start + lim);
    for (let i = start; i < end; i++) {
      const row = simulate(i, profile);
      for (let j = 0; j < count; j++) state.cols[j][i] = row[j];
    }
    state.progress = end;
    return end;
  }
  function quantiles(col, ids, w, total) {
    let cdf = 0,
      next = 0;
    const out = [];
    for (let i = 0; i < ids.length && next < levels.length; i++) {
      const row = ids[i];
      cdf += w[row];
      while (next < levels.length && cdf >= levels[next] * total) {
        out.push(col[row]);
        next++;
      }
    }
    if (next !== levels.length) throw RangeError('Empty quantile');
    return out;
  }
  function indexColumn(bank, j) {
    if (bank.progress !== bank.size || !Number.isInteger(j) || j < 0 || j >= count)
      throw RangeError('Column');
    const a = bank.cols[j];
    if (!a.every((x) => x > 0 && Number.isFinite(x))) throw RangeError('Positive plasma required');
    let sorted;
    if (j > 4) {
      const ids = Uint32Array.from(a, (_, i) => i);
      ids.sort((x, y) => a[x] - a[y]);
      bank.order.set(j, ids);
      sorted = (i) => a[ids[i]];
    } else {
      const values = a.slice().sort();
      sorted = (i) => values[i];
    }
    bank.prior[j] = levels.map((f) => sorted(Math.ceil(bank.size * f) - 1));
    return bank;
  }
  function finish(bank) {
    for (let j = 0; j < count; j++) indexColumn(bank, j);
    return bank;
  }
  function estimate(bank, observed, assay = true) {
    if (
      bank.progress !== bank.size ||
      bank.order.size !== 4 ||
      !bank.prior[4] ||
      !Array.isArray(observed) ||
      observed.length !== 5 ||
      !Array.from(observed).every((x) => x === null || (Number.isFinite(x) && x >= 0 && x <= 1000))
    )
      throw RangeError('Draws');
    const w = new Float64Array(bank.size);
    let used = 0;
    for (let j = 0; j < 5; j++) {
      const y = observed[j];
      if (y === null) continue;
      used++;
      const a = bank.cols[j];
      for (let i = 0; i < bank.size; i++) {
        const v = 0.465 ** 2 + (0.207 * a[i]) ** 2;
        w[i] -= 0.5 * ((y - a[i]) ** 2 / v + log(v));
      }
    }
    let largest = -Infinity;
    for (let i = 0; i < w.length; i++) largest = max(largest, w[i]);
    let sum = 0,
      squares = 0;
    for (let i = 0; i < w.length; i++) {
      const a = (w[i] = exp(w[i] - largest));
      sum += a;
      squares += a * a;
    }
    const predictions = targets.map((j) => quantiles(bank.cols[j], bank.order.get(j), w, sum));
    const scale =
      observed[4] === null ? null : targets.map((j) => (bank.prior[j][1] * observed[4]) / bank.prior[4][1]);
    const laboratory = assay ? targets.map((j) => readings(bank.cols[j], bank.order.get(j), w, sum)) : null;
    return { used, ess: (sum * sum) / squares, share: 1 / sum, predictions, scale, laboratory };
  }

  // Normal CDF table, computed lazily. Integrate the normal density by
  // its positive CDF series and interpolate with endpoint derivatives.
  let phi, cdf;
  function normalTable() {
    phi = new Float64Array(801);
    cdf = new Float64Array(801);
    for (let i = 0; i <= 800; i++) {
      const x = i / 100;
      phi[i] = exp(-0.5 * x * x) / sqrt(2 * PI);
      let term = x,
        sum = x;
      for (let k = 3; k < 321 && term > sum * 1e-17; k += 2) {
        term *= (x * x) / k;
        sum += term;
      }
      cdf[i] = min(1, 0.5 + sum * phi[i]);
    }
  }
  function normal(z) {
    const x = abs(z) * 100;
    if (x >= 800) return z < 0 ? 0 : 1;
    const i = x | 0,
      u = x - i,
      v = 1 - u;
    const y =
      cdf[i] + u * u * (3 - 2 * u) * (cdf[i + 1] - cdf[i]) + 0.01 * u * v * (v * phi[i] - u * phi[i + 1]);
    return z < 0 ? 1 - y : y;
  }
  const sd = (x) => sqrt(0.465 ** 2 + (0.207 * x) ** 2);
  // Approximate the future assay CDF using a pair of quadrature points
  // per narrow concentration bin. Match total probability, mean and
  // variance within each bin. The reference implementation integrates all
  // components and performs an independent root search in Python.
  function readings(col, ids, w, total) {
    if (!cdf) normalTable();
    const mus = [],
      inv = [],
      weights = [];
    function add(mu, mass) {
      mus.push(mu);
      inv.push(1 / sd(mu));
      weights.push(mass);
    }
    for (let i = 0; i < ids.length; ) {
      const anchor = col[ids[i]],
        end = anchor + 0.004 * max(1, anchor);
      let count = 0,
        first = 0,
        second = 0;
      do {
        const ix = ids[i++],
          a = w[ix],
          v = col[ix] - anchor;
        count += a;
        first += v * a;
        second += v * v * a;
      } while (i < ids.length && col[ids[i]] <= end);
      if (count < total * 1e-19) continue;
      const x = first / count,
        mu = anchor + x,
        radius = sqrt(max(0, second / count - x * x));
      if (radius < 1e-11) add(mu, count);
      else {
        add(mu - radius, count / 2);
        add(mu + radius, count / 2);
      }
    }
    const upper = col[ids.at(-1)] * 4 + 5;
    return levels.map((level) => {
      let lo = 0,
        hi = upper;
      for (let pass = 0; pass < 38; pass++) {
        const mid = (lo + hi) / 2;
        let mass = 0;
        for (let i = 0; i < mus.length; i++) mass += weights[i] * normal((mid - mus[i]) * inv[i]);
        if (mass < level * total) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    });
  }
  // A demonstrator outside the 65,536 simulated support rows. The
  // selected person's physiological covariates are held fixed. Scenario
  // index controls random effects and independent lab error.
  function example(q, index) {
    if (!Number.isInteger(index) || index < 0 || index > 1e6) throw RangeError('Example');
    const id = 1000000 + index * 2;
    const truth = simulate(id, q);
    const labs = Array.from(truth, (c, i) => {
      const r = sqrt(-2 * log(uniform(seed + 3181, id, 2 * i)));
      const noise = r * cos(2 * PI * uniform(seed + 3181, id, 2 * i + 1));
      return +max(0, c + sd(c) * noise).toFixed(2);
    });
    return { truth: Array.from(truth), labs };
  }

  S.TrialDraws = Object.freeze({
    n,
    day,
    times,
    simulate,
    trajectory,
    normals,
    participant,
    allocate,
    generate,
    indexColumn,
    finish,
    estimate,
    example,
  });
})(globalThis.HWMStudio);
