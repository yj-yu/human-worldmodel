/* An opt-in game objective in µg of outdoor-origin PM2.5 carried in
 * inspired air. Not a limit on personal health or a deposition model.
 * Only the current outside level is available to the planner. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    P = S.HomeParticles;
  const max = 600;
  function validate(budget) {
    if (!Number.isFinite(budget) || !Number.isInteger(budget * 10) || budget < 0.1 || budget > 999)
      throw new RangeError('homeAirBudget');
    return budget;
  }
  function apply(day, job) {
    return job.cadr === undefined ? day : S.HomeDay.vent(day, day.opening, day.maxAch, day.ambient, job.cadr);
  }
  function prepare(day, plan, horizon) {
    const { at } = day,
      now = P.read(day),
      outdoor = now.outdoor;
    const spent = now.inspired - P.read(day, plan.start).inspired;
    const end = Math.min(plan.end, horizon);
    const remaining = Math.max(0, plan.airBudget - spent);
    // Spread the remaining budget over the remaining game minutes. A
    // previous excess never produces negative air or a negative allowance.
    const allowance = (remaining * (end - at)) / (plan.end - at);
    const current = {
      at,
      end,
      spent,
      allowance,
      outdoor,
      indoor: now.indoor,
      cadr: now.cadr,
      budget: plan.airBudget,
    };
    function estimate(future) {
      // Ignore boundary values on the simulated suffix. They may include
      // future archive observations. Only opening times and simulated
      // ventilation, including walking and the quiet tail, are used here.
      const segments = future.log.slice(day.log.length).filter((row) => row.at < end);
      const v = future.run.data.ventilation;
      function trial(cadr) {
        let indoor = current.indoor,
          mass = 0;
        for (const row of segments) {
          const rates = P.rates({ ...row, cadr });
          for (let i = row.at; i < Math.min(row.end, end); i++) {
            const next = P.step(rates, indoor, outdoor, v[i], v[i + 1]);
            indoor = next.indoor;
            mass += next.inspired;
          }
        }
        return { cadr, mass, indoor };
      }
      // A larger CADR gives no greater concentration at any time, with
      // equal supply, window sequence and nonnegative initial mass. The
      // integral against the same positive ventilation is monotone too.
      const off = trial(0);
      let choice = off,
        lo = 0;
      if (off.mass > allowance) {
        choice = trial(max);
        if (choice.mass <= allowance) {
          while (choice.cadr > lo + 1) {
            const test = trial(Math.floor((choice.cadr + lo) / 2));
            if (test.mass > allowance) lo = test.cadr;
            else choice = test;
          }
        }
      }
      const excess = Math.max(0, choice.mass - allowance);
      return { ...choice, off: off.mass, offIndoor: off.indoor, excess };
    }
    return { current, estimate };
  }
  // Replay the actually completed actions with filtration disabled only
  // from the start of autoplay. Use the same measured boundary, breath and
  // window sequence. Never feed this retrospective comparison to a choice.
  function account(day, plan) {
    const start = plan.start,
      last = Math.min(day.at, plan.end);
    const initial = P.read(day, start);
    const v = day.run.data.ventilation;
    let unfiltered = initial.indoor,
      off = 0,
      throughput = 0;
    const rows = [];
    function log(at) {
      const r = P.read(day, at);
      rows.push({
        at,
        mass: r.inspired - initial.inspired,
        indoor: r.indoor,
        outdoor: r.outdoor,
        cadr: r.cadr,
        off,
        offIndoor: unfiltered,
        throughput,
      });
    }
    log(start);
    for (const row of day.log) {
      if (row.end <= start || row.at >= last) continue;
      const rates = P.rates({ ...row, cadr: 0 });
      for (let t = Math.max(start, row.at); t < Math.min(last, row.end); t++) {
        const state = P.step(rates, unfiltered, rows.at(-1).outdoor, v[t], v[t + 1]);
        unfiltered = state.indoor;
        off += state.inspired;
        throughput += row.cadr / 60;
        log(t + 1);
      }
    }
    return rows;
  }
  S.HomeAirGoal = Object.freeze({ validate, apply, prepare, account });
})(globalThis);
