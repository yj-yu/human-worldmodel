/* Fork a timed intake without giving either branch an earlier meal total.
 * CGM paths are statistical readouts. They never enter the blood, kidney
 * or bladder equations. See tools/evidence/PORTION_PROTOCOL.md. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    M = S.IntakeModel;
  const limits = [150, 60, 75],
    scale = [50, 20, 25];
  const weights = Object.fromEntries(Object.entries(S.PortionData).map(([k, v]) => [k, Object.freeze([...v])]));
  const ensure = (ok, key) => {
    if (!ok) throw new RangeError(key);
  };
  function mixed(actions) {
    const flow = Array.from({ length: 120 }, () => [0, 0, 0]);
    const meals = actions.map(({ at, minutes, grams }) => {
      ensure(Number.isInteger(at) && at >= 0 && Number.isInteger(minutes) && minutes > 0, 'interval');
      for (let i = at; i < Math.min(120, at + minutes); i++) {
        for (let j = 0; j < 3; j++) flow[i][j] += grams[j] / minutes;
      }
      return { kind: 'meal', at, duration: minutes, amount: grams[0], fat: grams[1], protein: grams[2] };
    });
    const delay = D.mealDelay(meals, 120);
    // State by nutrient. These auxiliary fat and protein filters have
    // the same timing as carbohydrate only by experimental design.
    const rows = [Array(9).fill(0)];
    for (let i = 0; i < 120; i++) {
      const state = rows[i];
      const next = state.slice();
      for (let j = 0; j < 3; j++) {
        const rate = flow[i][j] / scale[j];
        const v = [state[j], state[j + 3], state[j + 6]];
        const slope = (age, previous = [0, 0, 0]) => {
          const solid = 0.01 * (v[0] + age * previous[0]);
          const release = (0.0654 * (v[1] + age * previous[1])) / delay[2 * (i + age)];
          const uptake = 0.06 * (v[2] + age * previous[2]);
          return [0.8 * rate - solid, 0.2 * rate + solid - release, release - uptake];
        };
        const a = slope(0),
          b = slope(0.5, a),
          c = slope(0.5, b),
          d = slope(1, c);
        for (let k = 0; k < 3; k++) next[k * 3 + j] += (a[k] + 2 * b[k] + 2 * c[k] + d[k]) / 6;
      }
      rows.push(next);
    }
    return rows;
  }
  function estimate(history, clock, actions, parameters = weights) {
    // IntakeModel normalizes, sorts and validates timing and grams.
    const delay = M.run(history, clock, actions, { stepMin: 1, w: parameters.delay });
    ensure(
      M.total(actions).every((v, j) => v <= limits[j] + 1e-9),
      'dose',
    );
    const memory = mixed(actions);
    const background = M.run(history, clock, [], { stepMin: 1, w: parameters.running });
    return delay.map(({ t, value }) => ({
      t,
      delay: value,
      running: background[t].value + 25 * memory[t].reduce((s, v, k) => s + v * parameters.running[k + 12], 0),
    }));
  }
  function interrupted(trial) {
    return trial?.removed.find(
      (e) => e.kind === 'meal' && e.duration && e.at < trial.at && e.at + e.duration > trial.at,
    );
  }
  function compare(trial) {
    const first = interrupted(trial);
    if (!first) return null;
    const start = first.at;
    const meals = (side) => side.events.filter((e) => e.kind === 'meal' && e.at >= start && e.at < start + 120);
    const list = [meals(trial.before), meals(trial.after)];
    const source = trial.before;
    const past = source.events.some(
      (e) => e.kind === 'meal' && e.at < start && e.at + (e.duration || 46) > start - 120,
    );
    const flags = {
      held: Math.max(0, 120 - start),
      previous: past,
      missing: list.some((items) => items.some((e) => e.fat == null || e.protein == null)),
      movement: [trial.before, trial.after].some((r) =>
        r.events.some((e) => D.events[e.kind].exercise && e.at < start + 120 && e.at + e.duration > start),
      ),
    };
    if (list.some((items) => items.some((e) => !e.duration || e.drinkRate))) return { start, warning: 'type' };
    const input = list.map((items) =>
      items.map((e) => ({ at: e.at - start, minutes: e.duration, grams: [e.amount, e.fat || 0, e.protein || 0] })),
    );
    if (input.some((xs) => M.total(xs).some((v, j) => v > limits[j] + 1e-9))) return { start, warning: 'dose' };
    const history = Array.from(
      { length: 24 },
      (_, i) =>
        Array.from({ length: 5 }, (_, j) => {
          const t = start - 120 + 5 * i + j;
          return t < 0 ? source.person.glucose : source.data.glucose[t];
        }).sort((a, b) => a - b)[2],
    );
    if (!M.validHistory(history)) return { start, warning: 'history' };
    const [a, b] = input.map((xs) => estimate(history, source.start + start, xs));
    const end = trial.at - start;
    for (let i = 0; i <= end; i++) {
      for (const k of ['running', 'delay']) ensure(Math.abs(a[i][k] - b[i][k]) < 1e-8, 'history');
    }
    return { start, end, flags, a, b };
  }
  S.Portion = Object.freeze({ interrupted, compare, estimate, mixed });
})(globalThis.HWMStudio);
