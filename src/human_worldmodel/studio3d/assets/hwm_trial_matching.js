/* Paired recruitment. Two designs share random draws, never a real person's
 * hidden outcomes. Fixed measurements overwrite draws without imputation.
 * Matches trials/matching.py. */
(function (S) {
  'use strict';
  const T = S.Trial,
    H = S.TrialTargets;
  const count = 1024,
    offset = 1 << 22;
  const traits = S.TrialData.generator.traits;
  const endpoints = ['deltaA1c', 'deltaFpg', 'auc', 'a1c', 'rate', 'control', 'gap'];
  const check = (ok, k) => {
    if (!ok) throw RangeError(k);
  };
  const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const inside = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  function settings(a, b, opts) {
    for (const p of [a, b]) {
      check(integer(p.age, 20, 79) && typeof p.female === 'boolean', 'demography');
      check(integer(p.group, 0, T.groups.length - 1), 'group');
    }
    const { seed = T.defaults.seed, n = count, fixed = {}, mode = 'joint', limit = 7 } = opts;
    check(integer(n, 1, 8192) && integer(seed, 0, 4294967295), 'sampling');
    check(['joint', 'pooled', 'independent'].includes(mode), 'mode');
    check(inside(limit, 6, 9), 'limit');
    check(fixed && typeof fixed === 'object' && !Array.isArray(fixed), 'fixed');
    for (const [k, v] of Object.entries(fixed))
      check(traits.includes(k) && inside(v, ...T.limits[k]), 'measurement');
    check(!Object.hasOwn(fixed, 'duration') || fixed.duration <= Math.min(a.age, b.age) - 20, 'duration');
    return { seed, n, mode, limit, fixed };
  }
  function summary(rows, part, key) {
    const differences = new Float64Array(rows.length);
    let a = 0,
      b = 0,
      delta = 0,
      higher = 0,
      lower = 0,
      direct = 0,
      measurements = 0;
    rows.forEach((row, i) => {
      const x = row.a[part][key],
        y = row.b[part][key];
      const d = y - x;
      differences[i] = d;
      a += x;
      b += y;
      delta += d;
      higher += +(d > 0);
      lower += +(d < 0);
      if (part === 'y') {
        direct += row.direct[key];
        measurements += d - row.direct[key];
      }
    });
    differences.sort();
    const n = rows.length;
    return {
      a: a / n,
      b: b / n,
      difference: delta / n,
      quantiles: [0.1, 0.5, 0.9].map((p) => T.quantile(differences, p)),
      higher: higher / n,
      lower: lower / n,
      ...(part === 'y' ? { direct: direct / n, measurements: measurements / n } : {}),
    };
  }
  function compare(a, b, options = {}) {
    const cfg = { ...T.standard, ...options };
    const { seed, n, mode, limit, fixed } = settings(a, b, cfg);
    const { sd, drift } = H.background(cfg);
    const keys = traits.filter((k) => Object.hasOwn(fixed, k));
    let one = 0;
    const below = [0, 0],
      rows = [];
    function run(q) {
      const p = T.parameters(q, cfg),
        y = T.response(p, cfg.mg, cfg.weeks);
      y.rate = H.below(y.a1c + drift, limit, sd);
      y.control = H.below(q.a1c + drift, limit, sd);
      y.gap = y.rate - y.control;
      return { q, p, y };
    }
    function draw(v, i, z) {
      const q = T.condition(i + 1, v.age, v.female, v.group, z, mode);
      for (const key of keys) q[key] = fixed[key];
      q.weight = q.bmi * (q.height / 100) ** 2;
      return run(q);
    }
    // Change age and sex at A's measurements, and again at B's.
    // A long duration may invalidate one of the two substitution orders.
    function cross(v, c) {
      const { age, female, group } = c.q;
      if (v.q.duration > age - 20) return null;
      return run({ ...v.q, age, female, group }).y;
    }
    for (let i = 0; i < n; i++) {
      const { z } = T.draws(seed, offset + i),
        left = draw(a, i, z),
        right = draw(b, i, z);
      const atLeft = cross(left, right),
        atRight = cross(right, left),
        times = +!!atLeft + +!!atRight;
      check(times > 0, 'incompatible');
      if (times === 1) one++;
      const direct = {};
      for (const key of endpoints)
        direct[key] =
          ((atLeft ? atLeft[key] - left.y[key] : 0) + (atRight ? right.y[key] - atRight[key] : 0)) / times;
      rows.push({ a: left, b: right, direct });
      if (left.y.a1c < 4) below[0]++;
      if (right.y.a1c < 4) below[1]++;
    }
    function aggregate(keys, part) {
      return Object.fromEntries(keys.map((k) => [k, summary(rows, part, k)]));
    }
    return {
      n,
      mode,
      fixed: keys,
      one_order: one,
      below_four: below,
      endpoints: aggregate(endpoints, 'y'),
      inputs: aggregate([...traits, 'weight'], 'q'),
      rows,
    };
  }
  S.TrialMatching = Object.freeze({ count, compare });
})(globalThis.HWMStudio);
