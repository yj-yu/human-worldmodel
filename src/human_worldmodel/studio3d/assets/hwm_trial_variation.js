/* Fixed observed profiles, paired random effects. Matches trials.variation.
 * Independent of the cohort, the atlas, storage and the DOM. */
(function (S) {
  'use strict';
  const T = S.Trial,
    D = S.TrialData.fasting;
  const offset = 1 << 20,
    count = 1024;
  const qs = [0.1, 0.5, 0.9];
  const assert = (ok, key) => {
    if (!ok) throw RangeError(key);
  };

  function fasting(a1c) {
    const [a, s, lo, hi] = D.scale,
      [c, w] = D.response;
    assert(Number.isFinite(a1c) && a1c >= lo && a1c <= hi, 'a1c');
    return D.weights.map(([b, k]) => c + w * (b + k * ((a1c - a) / s))).sort((x, y) => x - y);
  }
  function scenarios(q, options = {}) {
    const cfg = { ...T.standard, ...options },
      [lo, hi] = T.limits.fpg;
    // Deliberately omit any current FPG. No writes to the profile.
    const { age, female, height, bmi, duration, egfr, a1c, group, effects } = q;
    return fasting(a1c).map((fpg, i) => {
      let response = null;
      if (fpg >= lo && fpg <= hi) {
        const p = T.parameters({ age, female, height, bmi, duration, egfr, a1c, group, effects, fpg }, cfg);
        response = { ...T.response(p, cfg.mg, cfg.weeks), baseline: p.baseline * 18.0156 };
      }
      return { quantile: D.quantiles[i], fpg, response };
    });
  }
  function innovations(seed, source, n) {
    assert(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, 'seed');
    assert(Number.isInteger(n) && n >= 1 && n <= 8192, 'n');
    assert(['all', 'pk', 'response', 'fixed'].includes(source), 'source');
    return Array.from({ length: n }, (_, i) => {
      const z = T.draws(seed, offset + i).z.slice(6);
      if (source === 'response' || source === 'fixed') z.fill(0, 0, 3);
      if (source === 'pk' || source === 'fixed') z.fill(0, 3);
      return z;
    });
  }
  function distribution(values) {
    values.sort();
    return qs.map((p) => T.quantile(values, p));
  }
  function compare(original, current = original, options = {}) {
    const cfg = { ...T.standard, seed: T.defaults.seed, n: count, steady: true, source: 'all', ...options };
    const { seed, mg, steady, n } = cfg;
    const source = cfg.variable ? cfg.source : 'fixed';
    const z = innovations(seed, source, n);
    const run = (q) => z.map((effects) => T.parameters({ ...q, effects }, cfg));
    const a = run(original),
      b = original === current ? a : run(current);
    function endpoints(weeks) {
      const sim = (items) => items.map((p) => T.response(p, mg, weeks));
      const first = sim(a),
        second = a === b ? first : sim(b);
      return { flagged: second.filter((y) => y.a1c < 4).length, first, second };
    }
    function readout(i, j, key) {
      const left = new Float64Array(n),
        right = new Float64Array(n),
        delta = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        left[k] = i[k][key];
        right[k] = j[k][key];
        delta[k] = right[k] - left[k];
      }
      return { original: distribution(left), current: distribution(right), difference: distribution(delta) };
    }
    function atWeek(weeks) {
      const { flagged, first, second } = endpoints(weeks);
      return {
        flagged,
        deltaA1c: readout(first, second, 'deltaA1c'),
        deltaFpg: readout(first, second, 'deltaFpg'),
        auc: readout(first, second, 'auc'),
      };
    }
    let pk;
    function atHour(hour) {
      if (!pk) {
        const curves = (items) => items.map((p) => T.interval(p, mg, steady).read);
        const original = curves(a);
        pk = [original, a === b ? original : curves(b)];
      }
      const first = pk[0].map((f) => f(hour)),
        second = a === b ? first : pk[1].map((f) => f(hour));
      return { plasma: readout(first, second, 'plasma'), cumulative: readout(first, second, 'auc') };
    }
    // A marginal percentile at each time need not belong to one trajectory.
    function* trace(metric) {
      const kinetic = ['plasma', 'cumulative'].includes(metric);
      assert(kinetic || ['deltaA1c', 'deltaFpg'].includes(metric), 'metric');
      // Zoom in on lag and onset without undersampling the tail.
      const grid = kinetic
        ? [
            0,
            0.25,
            0.5,
            ...Array.from({ length: 30 }, (_, i) => 0.5 + (i + 1) / 12),
            ...Array.from({ length: 42 }, (_, i) => 3 + (i + 1) / 2),
          ]
        : [0, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, ...Array.from({ length: 52 }, (_, i) => i + 1)];
      for (const x of grid) {
        if (kinetic) yield { x, ...atHour(x)[metric] };
        else {
          const { first, second } = endpoints(x);
          yield { x, ...readout(first, second, metric) };
        }
      }
    }
    return { n, source, atWeek, atHour, trace, series: (metric) => Array.from(trace(metric)) };
  }
  S.TrialVariation = Object.freeze({ fasting, scenarios, compare, count, innovations });
})(globalThis.HWMStudio);
