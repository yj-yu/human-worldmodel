/* Missing baseline filtration. The fitted quantile model reads seven
 * observed variables, never the original eGFR. See trials.renal. */
(function (S) {
  'use strict';
  const T = S.Trial,
    D = S.TrialData.renal;
  const check = (yes, label) => {
    if (!yes) throw RangeError(label);
  };
  function levels(q, bun) {
    const x = {};
    for (const [key, [offset, scale, lo, hi]] of Object.entries(D.scale)) {
      const v = q[key];
      if (key === 'female') check(typeof v === 'boolean', 'sex');
      else check(Number.isFinite(v) && v >= lo && v <= hi, key);
      x[key] = (+v - offset) / scale;
    }
    check(Number.isInteger(q.age) && q.duration <= q.age - 20, 'age or duration');
    check(Number.isFinite(bun) && bun >= 2 && bun <= 75, 'BUN');
    const u = Math.log(bun / D.reference);
    const z = [1, x.age, x.age * x.age, x.female, x.height, x.bmi, x.a1c, x.duration, u, Math.max(0, u)];
    const [center, span] = D.response;
    return D.weights
      .map((row) => center + span * row.reduce((sum, w, j) => sum + w * z[j], 0))
      .sort((a, b) => a - b);
  }
  function scenarios(q, bun, options = {}) {
    const cfg = { ...T.standard, steady: true, ...options };
    const xs = levels(q, bun);
    const { age, female, height, bmi, duration, a1c, fpg, effects, id, group } = q;
    const [low, high] = T.limits.egfr;
    check(typeof cfg.steady === 'boolean', 'period');
    // Group and id travel with the displayed participant only.
    return xs.map((egfr, i) => {
      const row = { quantile: D.quantiles[i], egfr };
      if (egfr < low || egfr > high) return { ...row, curve: null, p: null, y: null };
      const person = {
        id,
        group,
        age,
        female,
        height,
        bmi,
        weight: bmi * (height / 100) ** 2,
        egfr,
        duration,
        a1c,
        fpg,
        effects,
      };
      const p = T.parameters(person, cfg);
      return {
        ...row,
        q: person,
        p,
        y: T.response(p, cfg.mg, cfg.weeks),
        curve: T.kinetics(p, cfg.mg, cfg.steady),
      };
    });
  }
  S.TrialRenal = Object.freeze({ levels, scenarios });
})(globalThis.HWMStudio);
