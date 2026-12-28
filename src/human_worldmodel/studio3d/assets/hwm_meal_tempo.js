/* Meal duration as a paired intervention. Keep the original wall clock,
 * portions, absorption parameters, other events and sampling times fixed.
 * Both panels use the day solver. The independent trained CGM readout is
 * evaluated on its own five-minute grid and never drives renal flux. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const route = '#world/motion/compare/day/tempo';
  const valid = (m) => Number.isInteger(m) && m >= 1 && m <= 120;
  const check = (ok, k) => {
    if (!ok) throw RangeError(k);
  };
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > 480) return null;
    const input = raw
      .normalize('NFKC')
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    const tail = input.match(
      /(?:^|[,，;。]\s*(?:(?:그리고|and|then)\s+)?|\s+(?:그리고|and|then)\s+)(?:(?:먹는\s*시간|식사\s*(?:시간|속도)|섭취\s*시간)\s*(?:을|은|이)?\s*(\d{1,3})\s*분?\s*(?:과|와|이랑|하고|대|vs\.?|\/|→)\s*(\d{1,3})\s*분\s*(?:으로\s*)?(?:비교(?:해(?:\s*줘|\s*주세요)?)?|차이\s*보여\s*(?:줘|주세요))|(?:please\s+)?compare\s+(?:eating\s+(?:over|in)|(?:meal|eating)\s+(?:duration|time)s?\s*(?:of)?)\s*(\d{1,3})\s*(?:min(?:ute)?s?)?\s*(?:and|vs\.?|versus|with|\/)\s*(\d{1,3})\s*min(?:ute)?s?)$/iu,
    );
    if (!tail) return null;
    const first = Number(tail[1] ?? tail[3]),
      second = Number(tail[2] ?? tail[4]);
    if (!valid(first) || !valid(second)) return null;
    return { text: input.slice(0, tail.index).trim(), options: { mode: 'tempo', first, second } };
  }
  function candidates(run) {
    return run.events
      .flatMap((e, index) => {
        // Retiming a fraction of an interrupted meal would change its
        // denominator. Drink-only and mixed meals need separate timing rules.
        if (
          e.kind !== 'meal' ||
          !(e.amount > 0) ||
          e.offer ||
          e.drinkRate ||
          e.items?.some((r) => S.Foods.record(r.id)?.unit?.[1] === 'glass')
        )
          return [];
        const prior = run.events.some(
          (p) =>
            p !== e &&
            (D.events[p.kind].exercise || ['meal', 'asleep', 'void'].includes(p.kind)) &&
            p.at <= e.at &&
            p.at + (p.duration || 1) > e.at,
        );
        if (prior) return [];
        // Do not schedule a new intake through a subsequent meal, exercise,
        // bathroom stop or sleep. Retain all of their original timestamps.
        const ends = run.events.filter(
          (p) =>
            p !== e &&
            p.at > e.at &&
            (D.events[p.kind].exercise || ['meal', 'asleep', 'void'].includes(p.kind)),
        );
        const max = Math.min(120, run.n - e.at, ...ends.map((p) => p.at - e.at));
        if (max < 1 || e.duration > max) return [];
        return [{ index, at: e.at, max, first: e.duration ?? Math.min(15, max), inferred: !e.duration }];
      })
      .sort((a, b) => a.at - b.at);
  }
  function resolve(run, changes = {}) {
    const list = candidates(run);
    const chosen = changes.meal == null ? list[0] : list.find((m) => m.index === changes.meal);
    check(chosen && run.person.renal, 'tempo-meal');
    const { index, at, max, inferred } = chosen;
    const first = changes.first ?? chosen.first;
    const second =
      changes.second ?? (max > first ? Math.min(max, 2 * first) : Math.max(1, Math.round(first / 2)));
    check(valid(first) && valid(second) && Math.max(first, second) <= max, 'tempo-time');
    return { index, at, max, first, second, inferred, choices: list };
  }
  function schedule(run, changes, defaults) {
    check(
      Object.keys(changes).every(
        (k) => Object.hasOwn(defaults, k) || ['meal', 'first', 'second', 'anchor'].includes(k),
      ),
      'tempo-option',
    );
    const tempo = resolve(run, changes);
    const { at, index, first, second } = tempo;
    const options = { ...defaults, mode: 'tempo', meal: index, first, second, anchor: at };
    const meals = run.events.filter((e) => e.kind === 'meal').sort((a, b) => a.at - b.at);
    return { options, day: true, tempo, meals, drink: null, blocked: null, walks: [], skipped: [] };
  }
  function days(source, spec) {
    const { index, first, second } = spec.tempo;
    function changed(minutes, sort) {
      const list = source.events.map((e, i) =>
        i === index ? D.makeEvent('meal', e.at, { ...e, duration: minutes }) : e,
      );
      if (sort) list.sort((p, q) => p.at - q.at);
      return D.plan(source.person, list, source.n, source.start);
    }
    return [changed(first, false), changed(second, true)];
  }
  function selection(trial) {
    const { index } = trial.tempo;
    const plan = S.MotionBite.layout(trial.a.events[index]);
    check(plan, 'tempo-layout');
    // Trace the whole labelled dose. The number of visible gestures can
    // differ between durations. Never match bites from unlike partitions.
    return { index, i: 0, plan: { ...plan, mapped: false, count: 1, dose: () => null } };
  }
  // This readout predicts CGM bins, unlike the minute blood-glucose state.
  // No simulated or measured value at the first intake or later is an input.
  const training = S.IntakeData.fit.train;
  function sensor({ a, b, tempo }) {
    const at = tempo.at;
    const origin = at - ((a.start + at) % 5);
    if (origin < 0) return { origin, reason: 'history' };
    const setup = (run) => S.IntakeSession.snapshot(run, null, origin, origin);
    const x = setup(a),
      y = setup(b);
    if (!S.IntakeModel.validHistory(x.history)) return { origin, reason: 'history' };
    const local = [x, y].map((s) => S.IntakeSession.compile(s).local);
    const total = S.IntakeModel.total(local[0]);
    if (total.some((v, j) => v < training.grams_min[j] - 1e-8 || v > training.grams_max[j] + 1e-8))
      return { origin, reason: 'limit' };
    const [one, two] = local.map((items) => S.IntakeModel.run(x.history, x.start + origin, items));
    const values = one
      .slice(1)
      .map((v, i) => {
        const p = two[i + 1];
        return { minute: origin + v.t, a: v.value, b: p.value, difference: p.value - v.value };
      })
      .filter((v) => v.minute >= at && v.minute <= a.n);
    return { origin, reason: values.length ? '' : 'horizon', values };
  }
  function crossing(curve, key) {
    let previous = null;
    for (const row of curve) {
      const value = row[key];
      if (!Number.isFinite(value) || Math.abs(value) < 1e-6) continue;
      if (previous && Math.sign(previous[key]) !== Math.sign(value)) return [previous.minute, row.minute];
      previous = row;
    }
    return null;
  }
  function compute(trial) {
    const { a, b, tempo } = trial;
    const { at, first, second } = tempo;
    const model = sensor(trial);
    const indexed = new Map((model.values || []).map((s) => [s.minute, s]));
    const limit = Math.min(at + 120, a.n);
    function read(minute) {
      check(Number.isInteger(minute) && minute >= 0 && minute <= a.n, 'tempo-minute');
      const blood = [a.data.glucose[minute], b.data.glucose[minute]];
      const cgm = indexed.get(minute);
      return {
        minute,
        elapsed: minute - at,
        since: [minute - at - first, minute - at - second],
        blood,
        delta: blood[1] - blood[0],
        cgm: cgm ? [cgm.a, cgm.b] : null,
        sensorDelta: cgm?.difference ?? null,
      };
    }
    const curve = Array.from({ length: limit - at + 1 }, (_, i) => read(i + at));
    const after = [first, second].map((duration, i) => {
      const minute = at + duration + 30;
      return minute <= a.n ? { minute, value: read(minute).blood[i] } : null;
    });
    return {
      at,
      limit,
      read,
      curve,
      after,
      reason: model.reason,
      origin: model.origin,
      change: crossing(curve, 'delta'),
      sensorChange: crossing(curve, 'sensorDelta'),
    };
  }
  function csv(pair, model) {
    const { index, at, first, second } = pair.trial.tempo;
    const { start, events } = pair.trial.a;
    const meal = events[index];
    const header = [
      'minute',
      'clock_minutes_since_midnight',
      'meal_event_index',
      'meal_start_min',
      'meal_carbs_g',
      'meal_sugars_g',
      'meal_available_g',
      'elapsed_from_first_min',
      'duration_a_min',
      'duration_b_min',
      'from_finish_a_min',
      'from_finish_b_min',
      'glucose_a_mg_dl',
      'glucose_b_mg_dl',
      'delta_b_minus_a_mg_dl',
      'cgm_bin_end_min',
      'trained_cgm_a_mg_dl',
      'trained_cgm_b_mg_dl',
      'trained_delta_b_minus_a_mg_dl',
      'trained_unavailable',
    ];
    const fields = [
      'consumed_g',
      'pending_g',
      'stomach_g',
      'small_bowel_g',
      'absorbed_g',
      'sample_mL',
      'sample_glucose_mg',
      'sample_mg_dL',
      'sample_percent_w_v',
    ];
    const rows = [[...header, ...['a', 'b'].flatMap((k) => fields.map((f) => k + '_' + f))]];
    for (let t = 0; t <= pair.trial.a.n; t++) {
      const p = model.read(t);
      const records = [pair.a, pair.b].flatMap((book) => {
        const s = S.BiteTrace.at(book, t, false);
        return [
          s.consumed,
          ...s.portions,
          ...(s.scheduled ? [s.urine.ml, s.urine.mg, s.urine.mgDl, s.urine.pct] : [null, null, null, null]),
        ];
      });
      rows.push([
        t,
        (start + t) % 1440,
        index,
        at,
        meal.amount,
        meal.sugars,
        pair.a.amount,
        p.elapsed,
        first,
        second,
        ...p.since,
        ...p.blood,
        p.delta,
        p.cgm ? t : null,
        ...(p.cgm || [null, null]),
        p.sensorDelta,
        model.reason,
        ...records,
      ]);
    }
    const lines = rows.map((r) => r.map((v) => (Number.isFinite(v) ? +v.toFixed(10) : (v ?? ''))).join(','));
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.MealTempo = Object.freeze({
    route,
    request,
    candidates,
    resolve,
    schedule,
    days,
    selection,
    training,
    compute,
    csv,
  });
})(globalThis.HWMStudio);
