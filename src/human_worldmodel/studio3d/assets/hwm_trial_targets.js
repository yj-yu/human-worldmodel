/* HbA1c responder rates. Equal-weight version of trials.threshold.
 * Paired model effects and the unknown pairing of residual outcomes
 * answer separate questions. No patient records or saved inputs. */
(function (S) {
  'use strict';
  const T = S.Trial,
    { normal } = S.TrialLevels,
    V = S.TrialVariation;
  const { min, max, floor } = Math;
  const assert = (ok, k) => {
    if (!ok) throw RangeError(k);
  };
  const inside = (x, a, b) => Number.isFinite(x) && a <= x && x <= b;
  const clip = (x) => min(1, max(0, x));
  const below = (v, limit, sd) => (!sd ? +(v < limit) : v === limit ? 0.5 : normal((limit - v) / sd));
  const flat = (v) => v.every((x) => x === v[0]);
  function draws(b, d) {
    assert(b.length > 0 && b.length <= 8192 && b.length === d.length, 'draws');
    let sum = 0;
    const base = new Float64Array(b.length),
      changes = new Float64Array(b.length);
    for (let i = 0; i < b.length; i++) {
      assert(inside(b[i], ...T.limits.a1c) && inside(d[i], -64, 64), 'measurement');
      base[i] = b[i];
      changes[i] = d[i];
      sum += d[i];
    }
    return { b: base, d: changes, n: b.length, mean: flat(changes) ? changes[0] : sum / b.length };
  }
  function cohort(rows) {
    return draws(
      rows.map((r) => r.q.a1c),
      rows.map((r) => r.y.deltaA1c),
    );
  }
  function profile(q, options = {}) {
    const cfg = { ...T.standard, seed: T.defaults.seed, ...options };
    const z = V.innovations(cfg.seed, cfg.variable ? 'all' : 'fixed', V.count);
    const d = z.map(
      (effects) => T.response(T.parameters({ ...q, effects }, cfg), cfg.mg, cfg.weeks).deltaA1c,
    );
    return draws(new Float64Array(V.count).fill(q.a1c), d);
  }

  // Independent assignment of changes to baselines. At SD zero the order
  // of addition matters for ties. At positive SD deposit on the same grid
  // as Python, then integrate over the occupied pairs of grid cells.
  function product({ b, d, n }, limit, drift, sd) {
    if (sd === 0) {
      const sorted = d.slice().sort();
      let count = 0;
      for (const v of b) {
        let l = 0,
          r = n;
        while (l < r) {
          const m = (l + r) >>> 1;
          if (v + sorted[m] + drift < limit) l = m + 1;
          else r = m;
        }
        count += l;
      }
      return count / (n * n);
    }
    const step = sd / 256;
    function deposit(v) {
      const origin = min(...v),
        size = floor((max(...v) - origin) / step) + 2;
      const weights = new Float64Array(size);
      for (const x of v) {
        const u = (x - origin) / step,
          j = floor(u),
          a = u - j;
        weights[j] += 1 - a;
        weights[j + 1] += a;
      }
      const idx = [];
      for (let j = 0; j < size; j++) if (weights[j]) idx.push(j);
      return { origin, weights, idx };
    }
    const u = deposit(b),
      v = deposit(d);
    const start = u.origin + v.origin;
    const cdf = new Float64Array(u.weights.length + v.weights.length - 1);
    for (let k = 0; k < cdf.length; k++) cdf[k] = below(start + k * step + drift, limit, sd);
    // The CDF rounds to 1 in the left tail. Below the other tail,
    // probabilities past nine SDs affect the result by less than 2e-19.
    // Both cut points move left as the baseline increases.
    let sum = 0,
      prefix = n,
      lo = v.idx.length,
      hi = v.idx.length;
    const last = (limit - start - drift + 9 * sd) / step;
    for (const i of u.idx) {
      while (lo && cdf[i + v.idx[lo - 1]] !== 1) prefix -= v.weights[v.idx[--lo]];
      while (hi && i + v.idx[hi - 1] > last) hi--;
      let z = prefix;
      for (let k = lo; k < hi; k++) {
        const j = v.idx[k];
        z += cdf[i + j] * v.weights[j];
      }
      sum += u.weights[i] * z;
    }
    return clip(sum / (n * n));
  }
  function background({ drift = 0, sd = 0.6, weeks = 24 } = {}) {
    assert(
      inside(sd, 0, 2) && (!sd || sd >= 0.05) && inside(drift, -1, 1) && inside(weeks, 0, 52),
      'background',
    );
    return weeks === 0 ? { drift: 0, sd: 0 } : { drift, sd };
  }
  function evaluate(sample, options = {}) {
    const { b, d, n, mean } = sample;
    const { sd, drift } = background(options);
    const ref = new Float64Array(n),
      end = new Float64Array(n),
      common = new Float64Array(n);
    let flagged = 0;
    for (let i = 0; i < n; i++) {
      ref[i] = b[i] + drift;
      end[i] = b[i] + d[i] + drift;
      common[i] = b[i] + mean + drift;
      if (end[i] < 4) flagged++;
    }
    function rates(limit) {
      assert(inside(limit, 6, 9), 'limit');
      let c = 0,
        a = 0;
      for (let i = 0; i < n; i++) {
        c += below(ref[i], limit, sd);
        a += below(end[i], limit, sd);
      }
      return { control: clip(c / n), linked: clip(a / n) };
    }
    function compare(limit) {
      const { control, linked } = rates(limit);
      let avg = 0,
        lowA = 0,
        highA = 0,
        indA = 0,
        lowC = 0,
        highC = 0,
        indC = 0;
      for (let i = 0; i < n; i++) {
        const c = below(ref[i], limit, sd),
          a = below(end[i], limit, sd);
        avg += below(common[i], limit, sd);
        lowA += max(0, a - c);
        highA += min(a, 1 - c);
        indA += a * (1 - c);
        lowC += max(0, c - a);
        highC += min(c, 1 - a);
        indC += c * (1 - a);
      }
      const bounds = (l, h, v) => ({ min: l / n, max: h / n, independent_errors: v / n });
      return {
        control,
        linked,
        mean: clip(avg / n),
        independent: flat(b) || flat(d) ? linked : product(sample, limit, drift, sd),
        mean_change_pp: mean,
        only_active: bounds(lowA, highA, indA),
        only_control: bounds(lowC, highC, indC),
      };
    }
    const steps = () => [ref.slice().sort(), end.slice().sort()];
    return { rates, compare, n, sd, drift, flagged, steps };
  }
  S.TrialTargets = Object.freeze({ cohort, profile, draws, evaluate, background, below });
})(globalThis.HWMStudio);
