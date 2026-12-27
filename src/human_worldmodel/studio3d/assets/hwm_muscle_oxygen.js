/* NIRS and earlobe lactate are separate cohort summaries. The current
 * crank angle never enters the measurement model. See MUSCLE_OXYGEN.md. */
(function (S) {
  'use strict';
  const data = S.MuscleOxygenData;
  const sites = Object.freeze(['FJ1442', 'FJ1395', 'FJ1397', 'FJ1439']);
  const modes = Object.freeze(['sites', 'muscle', 'blood', 'bone']);
  function read(index, fixed = false, bin = null) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index > 6 ||
      (bin !== null && (!Number.isInteger(bin) || bin < 0 || bin > 5))
    )
      throw RangeError('Cycling interval');
    const curve = data.cohorts[fixed ? 1 : 0],
      row = curve[index];
    return {
      index,
      fixed,
      bin,
      power: row.power,
      lactate: row.lactate,
      curve,
      level: row.sites.map((s) => s.level),
      delta: row.sites.map((s) => (bin === null ? s.delta : s.trace[bin])),
      start: bin === null ? 108 : bin * 30,
      end: bin === null ? 168 : (bin + 1) * 30,
    };
  }
  // A single workload matches only a reference intensity, never an entire protocol.
  function workload(day, minute) {
    const effort = day?.events?.find(
      (e) => e.kind === 'ergometer' && minute > e.at && minute <= e.at + e.duration,
    );
    if (!effort) return null;
    const power = effort.amount / day.person.mass;
    return {
      watts: effort.amount,
      power,
      rpm: effort.rpm ?? null,
      index: power >= 1 && power <= 4 ? Math.round((power - 1) * 2) : null,
    };
  }
  // Compose an explicit progressive ride with the existing day solver.
  // Never scale, trim or replace an out-of-range stage to make the ride fit.
  function ramp(day, minute, index) {
    const end = Math.max(minute, ...day.events.map((e) => e.at + (e.duration || 0)));
    const D = S.Dynamics;
    const steps = read(index)
      .curve.slice(0, index + 1)
      .map((r, i) =>
        D.makeEvent('ergometer', end + 3 * i, {
          duration: 3,
          rpm: 90,
          amount: r.power * day.person.mass,
        }),
      );
    try {
      D.check([...day.events, ...steps]);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      return { error: e.message };
    }
    return { steps, start: end, end: end + steps.length * 3 };
  }
  function color(change) {
    const t = Math.min(1, Math.abs(change) / 30) ** 0.62;
    const end = change < 0 ? [1, 0.21, 0.13] : [0.035, 0.96, 0.82];
    return [0.74, 0.77, 0.75].map((v, i) => v + t * (end[i] - v));
  }
  // Reference geometry starts the *left* pedal at the top. Present
  // percentages from right top dead centre in the right-leg detail.
  function pose(percent) {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw RangeError('Right crank');
    return S.PedalRig.frame((percent + 50) % 100);
  }
  S.MuscleOxygen = Object.freeze({ read, sites, modes, workload, color, pose, ramp });
})(globalThis.HWMStudio);
