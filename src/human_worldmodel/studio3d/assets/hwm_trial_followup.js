/* SAFE-PAK research replay. Simulated assignment and assumed later visit only.
 * Separate a pre-study physiological forecast from a same-study regression. */
(function (S) {
  'use strict';
  const T = S.Trial,
    D = S.TrialData.followup;
  const defaults = Object.freeze({
    active: true,
    week12: null,
    biguanide: true,
    su: false,
    dpp4: false,
    insulin: false,
    smoking: 'never',
    sensitivity: false,
  });
  function outside(q) {
    return Object.entries(D.bounds)
      .filter(([k, [lo, hi]]) => !(q[k] >= lo && q[k] <= hi))
      .map(([k]) => k);
  }
  function unusual(s, z) {
    const v = z.map((x, k) => x - s.center[k]);
    let j = 0,
      score = 0;
    for (let a = 0; a < v.length; a++)
      for (let b = a; b < v.length; b++) score += (a === b ? 1 : 2) * v[a] * v[b] * s.matrix[j++];
    return score > s.p95;
  }
  const dot = (beta, z) => z.reduce((s, x, i) => s + beta[i + 1] * x, beta[0]);
  function replay(q, options = {}) {
    const cfg = { ...defaults, ...options };
    for (const k of ['active', 'biguanide', 'su', 'dpp4', 'insulin', 'sensitivity'])
      if (typeof cfg[k] !== 'boolean') throw RangeError(k);
    const { active, week12, biguanide, su, dpp4, insulin, smoking, sensitivity } = cfg;
    if (week12 !== null && !(Number.isFinite(week12) && week12 >= D.week12[0] && week12 <= D.week12[1]))
      throw RangeError('week 12');
    const background = biguanide ? (su ? 'metformin+su' : 'metformin') : 'none';
    const p = T.parameters(q, { variable: false, measured: false, smoking, background });
    const inc = (w) => (active ? (T.response(p, 10, w).deltaA1c + T.response(p, 25, w).deltaA1c) * 0.5 : 0);
    const first = inc(12),
      delta = inc(24),
      obs = week12 !== null,
      model = D.model;
    const predictions = {
      outside: outside(q),
      simulated12: q.a1c + first,
      simulated: q.a1c + delta,
      common: q.a1c + (active ? model.common : 0),
      last: week12,
      updated: obs ? week12 + delta - first : null,
      learned: null,
    };
    if (!predictions.outside.length) {
      const m = sensitivity ? model.sensitivity : model.all;
      const parts = { ...q, biguanide, su, dpp4, insulin };
      const z = model.features.map((k, i) => +parts[k] / model.units[i]).concat(+active);
      const z12 = z.concat(week12);
      predictions.learned = {
        n: m.n,
        simple: dot(m.simple, [q.a1c, +active]),
        full: dot(m.full, z),
        offset: delta + dot(m.offset, z),
        unusual: unusual(m.baseline_support, z),
        visit: obs ? dot(m.visit, z12) : null,
        unusual_visit: obs ? unusual(m.followup_support, z12) : null,
      };
    }
    const curve = (w) => {
      if (!Number.isFinite(w) || w < 0 || w > 24) throw RangeError('week');
      const diff = inc(w);
      return { simulated: q.a1c + diff, updated: obs && w >= 12 ? week12 + diff - first : null };
    };
    return { p, predictions, curve };
  }
  S.TrialFollowup = Object.freeze({ defaults, outside, replay });
})(globalThis.HWMStudio);
