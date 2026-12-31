/* A local comparison at the current whole-body minute. This module never
 * writes a day, event or sensor forecast. See tools/evidence/MEAL_FLOW.md.
 * Output and SMA flow in the network balance are both in mL/min.
 */
(function (S) {
  'use strict';
  const P = S.PulseWave;
  const id = 34;
  const limits = Object.freeze([1000 / 4.184, 3000 / 4.184]);
  const modes = Object.freeze(['off', 'clock', 'dose']);
  const check = (ok) => {
    if (!ok) throw RangeError('Meal circulation');
  };
  const fit = S.MealFlowData;
  const factors = fit.params.map(([a, b]) => {
    const peak = a * Math.log1p(b / a);
    return [a, b, 1 / (-Math.expm1(-peak / a) * Math.exp(-peak / b))];
  });
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  function energy(e) {
    // The schedule stores amounts consumed, even after an early stop.
    // Unknown optional macros are not imputed. Fibre is not a glucose dose.
    const available = e.amount - (e.fiber ?? 0);
    const value = 4 * (available + (e.protein ?? 0)) + 9 * (e.fat ?? 0);
    check(e.kind === 'meal' && available > 0 && Number.isFinite(value) && value > 0);
    return value;
  }
  // Protocols with an instantaneous intake (e.g. a timed challenge)
  // and scheduled solids with an unspecified eating time are distinct.
  let feed;
  function scheduled(kcal, minute, duration, mode) {
    if (duration) return curve(kcal, minute, duration, mode);
    if (!feed) {
      const source = { kind: 'meal', amount: 1, at: 0 };
      const portion = Array.from({ length: 120 }, (_, i) => S.Dynamics.intakeRate(source, i));
      check(Math.abs(sum(portion) - 1) < 1e-10 && portion.every((v) => v >= 0));
      feed = portion.slice(0, portion.findLastIndex((v) => v > 0) + 1);
    }
    return integrate(kcal, minute, 0, mode, feed);
  }
  function curve(kcal, minute, duration = 0, mode = 'clock') {
    return integrate(kcal, minute, duration, mode, null);
  }
  function integrate(kcal, minute, duration, mode, portions) {
    check(
      modes.includes(mode) &&
        Number.isFinite(kcal) &&
        kcal >= 0 &&
        Number.isFinite(minute) &&
        Number.isInteger(duration) &&
        duration >= 0 &&
        duration <= 1440,
    );
    if (kcal === 0 || minute <= 0 || mode === 'off') return [0, 0, 0];
    const x = mode === 'clock' ? 1 : kcal / fit.basisKcal;
    const count = portions?.length ?? (duration || 1);
    const z = factors.map(([a, b, scale]) => {
      let v = 0;
      for (let j = 0; j < count; j++) {
        const time = minute - (duration || portions ? j + 0.5 : 0);
        if (time <= 0) break;
        v -= Math.expm1(-time / a) * Math.exp(-time / b) * (portions?.[j] ?? 1);
      }
      return (v * scale * x) / (portions ? 1 : count);
    });
    if (mode === 'dose') z.push(x * z[2]);
    return fit[mode].map((row) => row.reduce((s, q, j) => s + q * z[j], 0));
  }
  // Comparison is for one selected meal. Another eating event can coexist
  // in the day. We never add two independent fits on top of one another.
  function select(day, t, pick = null) {
    const meals = day.events.filter((e) => e.kind === 'meal').sort((a, b) => a.at - b.at);
    if (!meals.length) return null;
    const index =
      Number.isInteger(pick) && pick >= 0 && pick < meals.length
        ? pick
        : Math.max(
            0,
            meals.findLastIndex((e) => e.at <= t),
          );
    const e = meals[index],
      duration = e.duration || 0,
      kcal = energy(e),
      time = t - e.at;
    const overlap = meals.some((o) => o !== e && o.at <= t && t <= o.at + (o.duration || 0) + 120);
    const status = time < 0 ? 'before' : time > duration + 120 ? 'late' : supported(kcal, duration);
    return { index, count: meals.length, kcal, at: e.at, duration, time, overlap, status };
  }
  function cuts(fractions, output) {
    const branches = fractions.map((v) => v * output);
    const regions = S.Perfusion.regions.map(({ ids }) => sum(ids.map((k) => branches[k])));
    return {
      output,
      regions,
      branches,
      sma: branches[id],
      kidneys: regions[3],
      legs: regions[5],
      outside: output - branches[id],
    };
  }
  // The rest of the linear network seen by one terminal is equivalent to
  // a source and a series resistance. Doubling the terminal identifies
  // R/(R+Rth). Invert the resulting one-port at the NEW total output.
  function balance(model, base, extra, delta) {
    check(
      Number.isFinite(base) &&
        Number.isFinite(extra) &&
        Number.isFinite(delta) &&
        base > 0 &&
        base + extra > 0,
    );
    const initial = P.meanFractions(model);
    const before = cuts(initial, base),
      output = base + extra;
    const target = before.sma + delta;
    check(target > 0 && target < output);
    const share = target / output;
    let ratio = 1,
      next = model,
      after = before;
    if (extra || delta) {
      const twice = P.meanFractions(P.scaleLoad(model, id, 2));
      const weight = initial[id] / twice[id] - 1;
      check(weight > 0 && weight < 1);
      ratio = 1 + (initial[id] / share - 1) / weight;
      check(Number.isFinite(ratio) && ratio > 0);
      next = P.scaleLoad(model, id, ratio);
      after = cuts(P.meanFractions(next), output);
    }
    const error = sum(after.regions) - output,
      miss = after.sma - target;
    check(Math.abs(error) < 1e-6 && Math.abs(miss) < 1e-6 && after.regions.every((q) => q > 0));
    return { before, after, model: next, ratio, error, miss };
  }

  // Compare the same mesenteric target with two renal boundary conditions.
  // Every perturbation below satisfies the unmodified interior equations,
  // root inflow and untouched outlet conditions. Combine three solutions
  // to meet the three desired outlet flows, then recover their loads.
  function linear(a, b) {
    const n = b.length;
    const rows = a.map((r, i) => [...r, b[i]]);
    for (let j = 0; j < n; j++) {
      let p = j;
      for (let k = j + 1; k < n; k++) if (Math.abs(rows[k][j]) > Math.abs(rows[p][j])) p = k;
      [rows[j], rows[p]] = [rows[p], rows[j]];
      const pivot = rows[j][j];
      check(Math.abs(pivot) > 1e-12);
      for (let k = j; k <= n; k++) rows[j][k] /= pivot;
      for (let i = 0; i < n; i++) {
        if (i === j) continue;
        const weight = rows[i][j];
        for (let k = j; k <= n; k++) rows[i][k] -= rows[j][k] * weight;
      }
    }
    return rows.map((r) => r[n]);
  }
  function preserve(model, before, output, target) {
    const terminals = [id, 36, 38];
    const ref = P.dc(model);
    const trials = terminals.map((k) => P.dc(P.scaleLoad(model, k, 2)));
    const aims = [target, before.branches[36], before.branches[38]].map((x) => x / output);
    check(sum(aims) < 1);
    const coefficients = linear(
      terminals.map((k) => trials.map((t) => t.flow[k] - ref.flow[k])),
      terminals.map((k, i) => aims[i] - ref.flow[k]),
    );
    const ratios = terminals.map((k, i) => {
      const pressure =
        ref.pressure[k] + sum(trials.map((t, j) => coefficients[j] * (t.pressure[k] - ref.pressure[k])));
      return pressure / (aims[i] * model.rows[k].load.resistance);
    });
    const next = terminals.reduce((m, k, i) => P.scaleLoad(m, k, ratios[i]), model);
    const after = cuts(P.meanFractions(next), output);
    const error = sum(after.regions) - output;
    const miss = Math.max(...terminals.map((k, i) => Math.abs(after.branches[k] - aims[i] * output)));
    check(miss < 1e-6 && Math.abs(error) < 1e-6 && after.regions.every((q) => q > 0));
    return { before, after, model: next, ratio: ratios[0], renal: ratios.slice(1), error, miss };
  }
  function supported(kcal, duration) {
    return kcal < limits[0] || kcal > limits[1] ? 'size' : duration > 15 ? 'duration' : 'ok';
  }
  // Solve cycle means separately, so a slider does not need to evaluate
  // the full set of harmonics to ask a counterfactual question.
  function evaluate(day, t, mode, meal, speed, hold) {
    check(modes.includes(mode));
    const drive = S.Perfusion.drive(day, t, true);
    const status = meal?.status ?? 'empty';
    const raw = day.data.hr[t];
    const active = status === 'ok' && mode !== 'off';
    const [dh, dq, ds] = active ? scheduled(meal.kcal, meal.time, meal.duration, mode) : [0, 0, 0];
    const base = drive.output * 1000;
    const model = P.recruit(P.tree(speed), drive.legShare, drive.restFraction);
    const passive = balance(model, base, 1000 * dq, ds);
    const kept = active ? preserve(model, passive.before, passive.after.output, passive.after.sma) : passive;
    const { model: next, ...summary } = hold ? kept : passive;
    const hr = raw + dh,
      stroke = summary.after.output / hr;
    return {
      model: next,
      drive,
      info: {
        ...summary,
        hold,
        passive: passive.after,
        kept: kept.after,
        keptRatios: kept.renal ?? [1, 1],
        minute: t,
        mode,
        status,
        active,
        meal,
        baseline: raw,
        baseStroke: day.data.stroke[t],
        hr,
        stroke,
        output: summary.after.output / 1000,
        exercise: drive.activity !== 'rest',
        high: drive.high || summary.after.output / 1000 > S.PerfusionData.maxOutput,
      },
    };
  }
  function preview(day, t, mode, kcal, time, duration, speed = 1, hold = false) {
    check(
      Number.isFinite(kcal) &&
        supported(kcal, duration) === 'ok' &&
        Number.isInteger(duration) &&
        duration >= 0 &&
        Number.isInteger(time) &&
        time >= 0 &&
        time <= duration + 120,
    );
    return evaluate(day, t, mode, { kcal, time, duration, status: 'ok' }, speed, hold).info;
  }
  function solve(day, t, mode = 'clock', pick = null, speed = 1, hold = false) {
    const { model, drive, info } = evaluate(day, t, mode, select(day, t, pick), speed, hold);
    const run = info.active
      ? P.response(model, info.hr, info.stroke)
      : P.solve(info.baseline, info.baseStroke, speed, drive.legShare, drive.restFraction);
    const mean = run.q[run.width * run.model.rows[id].first] * 60;
    const regions = S.Perfusion.distribution(run);
    const agreement = Math.max(
      Math.abs(mean - info.after.sma),
      ...regions.map(({ litres }, i) => Math.abs(litres * 1000 - info.after.regions[i])),
    );
    check(agreement < 1e-5);
    return { run, drive, info: { ...info, agreement } };
  }
  S.MealFlow = Object.freeze({
    id,
    limits,
    modes,
    energy,
    select,
    curve,
    scheduled,
    balance,
    preserve,
    supported,
    preview,
    solve,
  });
})(globalThis.HWMStudio);
