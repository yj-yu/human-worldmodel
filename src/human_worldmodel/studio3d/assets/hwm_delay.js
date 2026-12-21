/* A two-hour, two-sensor GRU with ongoing intake. See DELAY_PROTOCOL.md.
 * The pinned original in hwm_rollout.js stays reproducible. Reuse its
 * action masks and initial hidden shapes. Never convert these features to mass. */
(function (S) {
  'use strict';
  const F = S.FoodFilter,
    { filter } = S.DelayData.model;
  const { step } = S.Rollout;
  const pulse = Array.from({ length: filter.minute_count }, (_, i) =>
    S.Dynamics.intakeRate({ kind: 'meal', at: 0 }, i, 1),
  );
  // Pending entries store only drives already revealed at their bin starts.
  // A hidden future cannot cancel the unfinished portion of a historical pulse.
  function consume(state, encoded) {
    let current = state.filter;
    const pending = state.pending.slice(),
      drive = encoded.slice(2, 6);
    if (drive.some(Boolean)) pending.push({ at: current.minute, drive });
    for (let i = 0; i < step; i++) {
      const u = [0, 0, 0, 0];
      for (const meal of pending) {
        const weight = pulse[current.minute - meal.at];
        if (weight) for (let k = 0; k < 4; k++) u[k] += weight * meal.drive[k];
      }
      current = F.step(current, u);
    }
    return { filter: current, pending: pending.filter((e) => current.minute - e.at < pulse.length) };
  }
  S.Delay = S.SensorGRU.build(S.DelayData.model, {
    size: 12,
    start: () => ({ filter: F.frame('macros'), pending: [] }),
    advance(state, encoded) {
      const eating = consume(state, encoded);
      return { state: eating, features: F.basis(eating.filter) };
    },
  });
})(globalThis.HWMStudio);
