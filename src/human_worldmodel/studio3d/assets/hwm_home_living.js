/* An optional game controller. Simulate each reachable first action, then
 * compare at a common future minute. No predicted state becomes history.
 * Targets and weights describe the game, never nutritional or medical goals. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    M = S.HomeMap;
  // Initial value, minimum and maximum. Targets for activity and food count
  // recent history so a restart cannot silently forget a just-finished meal.
  const fields = Object.freeze({
    minutes: [60, 5, 180],
    energy: [50, 0, 120],
    carbs: [25, 0, 60],
    retained: [80, 0, 250],
    bladder: [220, 100, 500],
    roomCO2: [500, 450, 1000],
    pressure: [60, 25, 90],
  });
  const positive = (n) => Math.max(n, 0);
  function start(day, options = {}) {
    const search = options.search === undefined ? 'full' : options.search;
    if (!['full', 'compare', 'shortlist'].includes(search)) throw new RangeError('homeGoal');
    const goal = {};
    for (const [k, [base, lo, hi]] of Object.entries(fields)) {
      const v = options[k] === undefined ? base : options[k];
      if (!Number.isInteger(v) || v < lo || v > hi) throw new RangeError('homeGoal');
      goal[k] = v;
    }
    if (day.at + goal.minutes > 1440) throw new RangeError('time');
    const food = options.food === undefined ? 'all' : options.food;
    if (!['all', 'leftovers', ...S.Foods.labels].includes(food)) throw new RangeError('food');
    const tidy = options.tidy === undefined ? true : options.tidy;
    if (typeof tidy !== 'boolean') throw new RangeError('homeGoal');
    const history = options.history === undefined ? false : options.history;
    const duration = options.duration === undefined ? false : options.duration;
    if (typeof history !== 'boolean' || typeof duration !== 'boolean') throw new RangeError('homeGoal');
    const mode = options.mode === undefined ? 'off' : options.mode;
    const preference = options.preference === undefined ? 60 : options.preference;
    if (
      !['off', 'weekday', 'weekend'].includes(mode) ||
      !Number.isInteger(preference) ||
      preference < 0 ||
      preference > 100
    )
      throw new RangeError('homeGoal');
    return {
      goal,
      ...(options.airBudget !== undefined ? { airBudget: S.HomeAirGoal.validate(options.airBudget) } : {}),
      ...(search !== 'full' ? { search } : {}),
      food,
      tidy,
      mode,
      history: mode !== 'off' && history,
      ...(mode !== 'off' && history && duration ? { duration: true } : {}),
      preference,
      start: day.at,
      end: day.at + goal.minutes,
      since: Math.max(0, day.at - 120),
    };
  }
  // Count only the swallowed part of a meal intersecting the interval.
  // A plate offered, a future event or an interruption is not a second dose.
  function intake(day, since) {
    let grams = 0;
    for (const e of day.events) {
      if (e.kind !== 'meal' || e.at >= day.at) continue;
      const n = e.duration || 1;
      const overlap = Math.min(day.at, e.at + n) - Math.max(since, e.at);
      grams += (e.amount * positive(overlap)) / n;
    }
    return grams;
  }
  function state(day, plan) {
    const value = (key) => H.value(day, key);
    return {
      energy: value('energy') - H.value(day, 'energy', plan.since),
      carbs: intake(day, plan.since),
      retained: value('retained'),
      bladder: value('bladder'),
      roomCO2: value('roomCO2'),
      pressure: value('pressure'),
      dishes: H.sinkLoad(day).minutes,
    };
  }
  // All losses are dimensionless. A small deadband discourages chasing
  // fluctuations in the relative fluid stock. The other limits are one-sided.
  function losses(v, goal) {
    return {
      energy: positive(goal.energy - v.energy) / 46,
      carbs: positive(goal.carbs - v.carbs) / 25,
      retained: positive(Math.abs(v.retained - goal.retained) - 45) / 145,
      bladder: positive(v.bladder - goal.bladder) / 65,
      roomCO2: positive(v.roomCO2 - goal.roomCO2) / 56,
      pressure: positive(v.pressure - goal.pressure) / 6,
    };
  }
  function candidates(day, plan, now, previous, useDiary) {
    const remaining = plan.end - day.at;
    const options = [];
    function add(id, kind, input, pickup) {
      options.push({ id, input: { kind, ...input }, ...(pickup ? { pickup } : {}) });
    }
    add('wait', 'rest', { duration: Math.min(15, remaining) });
    add('sofa', 'rest', { duration: Math.min(15, remaining) });
    if (useDiary) add('desk', 'rest', { duration: Math.min(15, remaining) });
    if (remaining >= 10) add('bed', 'asleep', { duration: Math.min(20, remaining) });
    if (now.energy < plan.goal.energy) {
      for (const [amount, duration] of [
        [50, 5],
        [75, 10],
        [100, 15],
      ]) {
        if (duration <= remaining) add('bike', 'ergometer', { amount, duration });
      }
    }
    const recent = (kind, span) =>
      day.events.some((e) => e.kind === kind && e.at < day.at && e.at + (e.duration || 1) > day.at - span);
    // Limit repetitive actions even when the virtual goal is unreachable.
    if (!recent('water', 20) && !recent('coffee', 20)) {
      for (const amount of [125, 250]) add('sink', 'water', { amount, duration: 2 });
    }
    if (plan.tidy && now.dishes > 0) {
      add('sink', 'dishes', {
        amount: S.Dynamics.events.dishes.value,
        duration: Math.min(now.dishes, remaining, S.Dynamics.maxDuration('dishes')),
      });
    }
    const need = plan.goal.carbs - now.carbs;
    if (need >= 1) {
      const plates = H.leftovers(day);
      for (const { at, source, left } of plates) {
        const n = Math.min(
          15,
          left,
          remaining,
          Math.floor(((need + 0.01) * source.duration) / source.amount),
        );
        if (n >= 1) add('table', 'meal', H.resume(day, at, n));
      }
      // Try a whole or half serving from the same public menu used in
      // the fridge. Carry all composition fields into the body solver.
      if (!recent('meal', 20) && plan.food !== 'leftovers') {
        const F = S.Foods;
        for (const id of plan.food === 'all' ? F.labels : [plan.food]) {
          for (const units of [1, 0.5]) {
            const meal = F.meal([F.entry(id, units)]);
            if (meal.amount <= need + 3 && meal.duration <= remaining) add('table', 'meal', meal, 'fridge');
          }
        }
      }
    }
    if (!recent('void', 10)) add('toilet', 'void', { amount: 100 });
    const last = day.log.findLast((row) => row.id !== 'walk');
    if (last?.action?.kind === 'void') add('basin', 'wash', { amount: 2, duration: 1 });
    // A window change itself has no duration. Require elapsed time before
    // revisiting the sash so no choice can form a zero-time cycle.
    if (remaining > 1 && previous?.job.id !== 'window') {
      for (const opening of [0, 50, 100]) {
        if (opening !== day.opening) add('window', 'window', { opening });
      }
    }
    return options;
  }
  // Follow the same floor graph, including the tray approach. Crossing
  // the 75 m boundary can change both the clock and the preferred action.
  function route(position, job, trace = null) {
    let p = position;
    const legs = [],
      outdoor = [];
    function move(to) {
      const path = job.id === 'balcony' ? M.route(p, to, 100) : M.route(p, to);
      if (!path) throw new RangeError('distance');
      if (trace) trace.push(path);
      const leg = M.walkLine(p, path);
      if (leg.outdoor) outdoor[legs.length] = leg.outdoor;
      p = path.at(-1) ?? p;
      legs.push(leg.metres);
    }
    if (job.id !== 'wait') {
      if (job.pickup) move(M.stations[job.pickup][0]);
      move(job.pickup ? S.HomeTray.approach : M.station(job.id)[0]);
    }
    return { legs, position: p, ...(outdoor.length ? { outdoor } : {}) };
  }
  function visit(day, position, job) {
    const room = job.cadr === undefined ? day : S.HomeAirGoal.apply(day, job);
    const next = H.project(room, route(position, job), job);
    return { day: next.day, position: next.position };
  }
  function menu(day, position, plan, previous) {
    if (day.at >= plan.end) return null;
    const now = state(day, plan);
    const horizon = Math.min(1440, day.at + 30);
    const pattern =
      plan.mode === 'off' ? null : S.HomeRhythm.forecast(day, plan.mode, day.at, plan.history, plan.duration);
    const useDiary = pattern && plan.preference > 0;
    // All options start at one location. Serving sizes, workloads and
    // window settings do not change the route to the same destination.
    const routes = new Map();
    const rows = [];
    for (const job of candidates(day, plan, now, previous, useDiary)) {
      try {
        const path = job.id + '/' + (job.pickup || '');
        if (!routes.has(path)) routes.set(path, route(position, job));
        const { end, agenda, evaluate } = H.prepare(day, routes.get(path), job, horizon);
        if (end > plan.end) continue;
        const { opening } = agenda;
        const metres = agenda.metres - day.metres;
        const carbs = intake(agenda, plan.since);
        const dishes = H.sinkLoad(agenda).minutes;
        rows.push({ job, end, metres, opening, carbs, dishes, evaluate });
      } catch (err) {
        // Keep feasible options when an extra event would exhaust a log,
        // the day is about to end or an approach is unavailable.
        if (
          !(
            err instanceof RangeError &&
            ['count', 'time', 'distance', 'sleepOverlap', 'overlap'].includes(err.message)
          )
        )
          throw err;
      }
    }
    const base = rows.find((r) => r.job.id === 'wait');
    if (!base) throw new RangeError('count');
    const air = plan.airBudget ? S.HomeAirGoal.prepare(day, plan, horizon) : null;
    return { day, plan, now, pattern, horizon, rows, base, ...(air ? { air } : {}) };
  }
  function assess(
    { day, plan, now, pattern },
    { job, end, metres, opening, carbs, dishes },
    values,
    air = null,
  ) {
    const { energy, retained, bladder, roomCO2, pressure } = values;
    const after = { energy, carbs, retained, bladder, roomCO2, pressure, dishes };
    const cost = losses(after, plan.goal);
    const kind = job.input.kind;
    // Prefer sitting on the sofa to standing still. A move should buy a
    // measurable improvement. Wash after using the toilet if possible.
    cost.comfort = job.id === 'wait' || job.id === 'desk' ? 0.069 : 0;
    cost.hands =
      job.id === 'basin'
        ? 0
        : day.log.findLast((row) => row.id !== 'walk')?.action?.kind === 'void'
          ? 1.5
          : 0;
    // Reward clearing existing plates. Do not penalize a meal
    // for creating a plate that is not ready for washing yet.
    cost.cleanup = plan.tidy ? Math.min(now.dishes, after.dishes) / 15 : 0;
    cost.opening = opening * 0.00065;
    if (air) {
      // Game weights. One point per additional µg of excess, and a
      // modest preference for a lower flow at equal feasibility.
      cost.particles = air.excess + air.cadr / 3000;
      job = { ...job, cadr: air.cadr };
    }
    cost.effort = metres * 0.009 + (kind === 'rest' ? 0 : 0.074);
    // This explicitly chosen game preference favours longer matches
    // to the 15-minute population distribution. Other gets no bonus.
    // A two-minute drink gets at most 2/15 of the food preference.
    const neutral = Object.values(cost).reduce((a, b) => a + b, 0);
    let noHistoryScore, noDurationScore;
    if (pattern && plan.preference) {
      const R = S.HomeRhythm;
      const label = R.category(job.id, kind);
      const j = R.names.indexOf(label);
      const span = label === 'other' ? 0 : Math.min(15, job.input.duration || 0);
      const term = (values) => (plan.preference / 100) * (1 - (values[j] * span) / 15);
      cost.rhythm = term(pattern.probabilities);
      if (pattern.previous) noHistoryScore = neutral + term(pattern.baseline);
      if (pattern.previousMinutes) noDurationScore = neutral + term(pattern.historyProbabilities);
    }
    const score = neutral + (cost.rhythm || 0);
    return {
      job,
      end,
      metres,
      after,
      ...(air ? { air } : {}),
      cost,
      score,
      neutral,
      noHistoryScore: noHistoryScore ?? score,
      ...(plan.duration ? { noDurationScore: noDurationScore ?? score } : {}),
    };
  }
  function rank(day, position, plan, previous) {
    const group = menu(day, position, plan, previous);
    if (!group) return null;
    const { now, horizon, pattern } = group;
    const attempt = plan.search ? (S.HomeSearch?.screen(group) ?? { reason: 'model' }) : null;
    const rows =
      attempt?.rows ??
      group.rows.map((row) => {
        const future = row.evaluate();
        return assess(group, row, state(future, plan), group.air?.estimate(future));
      });
    const search = attempt
      ? { mode: plan.search, total: group.rows.length, checked: rows.length, reason: attempt.reason ?? null }
      : null;
    // Desk work is offered only with the diary. Keep the comparison
    // identical to the unassisted menu at this same time and place.
    const unaided = rows
      .filter((r) => r.job.id !== 'desk')
      .reduce((a, b) => (!a || a.neutral > b.neutral ? b : a), null);
    // Resolve equal costs in the original invitation order for both fits.
    const noHistory = rows.reduce((a, b) => (!a || a.noHistoryScore > b.noHistoryScore ? b : a), null);
    const noDuration =
      plan.duration && rows.reduce((a, b) => (a.noDurationScore > b.noDurationScore ? b : a));
    rows.sort((a, b) => a.score - b.score);
    const best = rows[0];
    const base = rows.find((r) => r.job.id === 'wait');
    if (!base) throw new RangeError('count');
    const reason = Object.keys(best.cost)
      .filter((k) => !['comfort', 'effort', 'rhythm'].includes(k))
      .sort((a, b) => base.cost[b] - best.cost[b] - (base.cost[a] - best.cost[a]))[0];
    return {
      at: day.at,
      horizon,
      now,
      rows,
      ...(search ? { search } : {}),
      ...(group.air ? { air: group.air.current } : {}),
      best,
      base,
      pattern,
      mode: plan.mode,
      history: plan.history,
      ...(plan.duration ? { duration: true, noDuration } : {}),
      preference: plan.preference,
      unaided,
      noHistory,
      reason: best !== unaided ? 'rhythm' : best.job.input.kind === 'rest' ? 'comfort' : reason,
    };
  }
  // Re-check quiet time in 15 min steps, merging adjacent identical rests.
  // A single continuous rest gets one sit/stand cycle, even on a long run.
  function decide(day, position, plan, previous) {
    const choice = rank(day, position, plan, previous);
    // The remote setting is held only through the next real action.
    // Re-read the outdoor signal even between two consecutive rests.
    if (plan.airBudget || choice?.best.job.input.kind !== 'rest' || (plan.mode !== 'off' && plan.preference))
      return choice;
    const { best } = choice;
    while (best.end < plan.end) {
      const trial = visit(day, position, best.job);
      let follow;
      try {
        follow = rank(trial.day, trial.position, plan, best).best;
      } catch (e) {
        if (e.message === 'count') break;
        throw e;
      }
      if (follow.job.id !== best.job.id) break;
      best.job.input.duration += follow.job.input.duration;
      best.end = follow.end;
    }
    return choice;
  }
  S.HomeLiving = Object.freeze({ fields, start, state, route, visit, menu, assess, decide });
})(globalThis);
