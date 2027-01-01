/* PIONEER 2. The individual and the separately archived arm are distinct.
 * Fixed exposure histories for research. No clinical escalation policy. */
(function (S) {
  'use strict';
  const T = S.Trial,
    F = S.TrialFollowup;
  const bounds = Object.freeze({ ...S.TrialData.followup.bounds, duration: [1, 33], egfr: [60, 135] });
  function outside(q) {
    return Object.entries(bounds)
      .filter(([key, [a, b]]) => !(q[key] >= a && q[key] <= b))
      .map(([key]) => key);
  }
  function project(q) {
    const { p, predictions: z } = F.replay(q);
    const excluded = outside(q);
    // Remove the source-study prediction before adding only its fitted
    // discrepancy to the two prespecified target-study endpoints.
    const correction = excluded.length ? null : z.learned.offset - z.simulated;
    function predict(weeks, switched = true) {
      const result = T.pioneerResponse(p, weeks, switched);
      const eligible = switched && correction !== null && (weeks === 26 || weeks === 52);
      return { ...result, adjusted: eligible ? result.a1c + correction : null };
    }
    function day(index, switched = true) {
      const curve = T.pioneerKinetics(p, index, switched);
      const mg = switched && index >= 56 ? 25 : 10;
      const y = predict((index + 1) / 7, switched);
      return { q, p, y, day: index, mg, curve, carry: curve.initial - mg };
    }
    return { p, predict, day, excluded, unusual: !excluded.length && z.learned.unusual };
  }
  S.TrialPioneer = Object.freeze({ bounds, outside, project });
})(globalThis.HWMStudio);
