/* Passive labels on the original minute model. The meal clock is
 * uniform in intake, while hand/plate phases need not be. Nothing in
 * this viewer adds a second meal, predicts a different glucose curve
 * or assigns a food of origin to urinary glucose. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    P = S.HomeServing;
  function choices(track) {
    const { day } = track;
    const list = [];
    const meals = day.run.events.filter((e) => e.kind === 'meal');
    for (const [index, event] of meals.entries()) {
      if (!event.duration || event.drinkRate || event.at >= day.at) continue;
      const source = D.offered(event);
      if (!(D.mealKinetics(source).available > 1e-8)) continue;
      const visit = day.log.find((q) => q.at === event.at && q.action?.kind === 'meal');
      const prior =
        visit?.resumeAt === undefined
          ? 0
          : (S.HomeDay.leftovers(day, event.at).find((q) => q.at === visit.resumeAt)?.eaten ?? 0);
      const plate = P.plan(event, prior, visit?.id);
      const pieces = !!(plate?.bites || plate?.portions);
      const count = pieces ? Math.ceil(P.index(plate, 1)) : event.duration;
      const start = event.at,
        end = start + event.duration;
      list.push({ index, start, end, count, source, plate, pieces, resumed: prior > 0 });
    }
    // Keep the solver index for replay even when the imported day lists
    // meals out of chronological order.
    return list.sort((a, b) => a.start - b.start);
  }
  function selection(items, first, which) {
    if (!items.length) throw new RangeError('foodTraceSyntax');
    // Prefer the proposed meals over the retained history. If we only
    // have the past, resume at the most recent intake.
    const next = items.findIndex((item) => item.end > first);
    const index = which === 'last' || next < 0 ? items.length - 1 : next;
    const count = items[index].count;
    const number = which === 'last' ? count : which === 'first' || which == null ? 1 : which;
    if (!Number.isInteger(number) || number < 1 || number > count) throw new RangeError('foodTraceRange');
    return { index, number };
  }
  function inspect(track, meal, number) {
    if (!Number.isInteger(number) || number < 1 || number > meal.count) throw new RangeError('portion');
    const { day } = track;
    const { index, start, end, plate, pieces, count, source } = meal;
    const edge = (i) => (pieces ? P.atIndex(plate, i) : i / count);
    const from = edge(number - 1),
      to = edge(number);
    const row = D.pacedPortion(day.run.events, day.at, index, from, to);
    const a = start + (end - start) * from,
      b = start + (end - start) * to;
    const fraction = (b - a) / source.duration;
    const amount = plate ? plate.grams * fraction : null;
    const sugars = source.sugars == null ? null : source.sugars * fraction;
    const begins = Math.floor(a + 1e-8),
      done = Math.ceil(b - 1e-8);
    const mass = row.available;
    let peak = begins,
      error = 0;
    for (let at = 0; at <= day.at; at++) {
      if (row.systemicRate[at] > row.systemicRate[peak]) peak = at;
      error = Math.max(
        error,
        Math.abs(row.stomach[at] + row.intestine[at] + row.absorbed[at] - row.consumed[at]),
      );
    }
    const read = (at) => {
      if (!Number.isInteger(at) || at < 0 || at > day.at) throw new RangeError('time');
      const consumed = row.consumed[at],
        stomach = row.stomach[at],
        intestine = row.intestine[at],
        absorbed = row.absorbed[at];
      const pending = Math.max(0, mass - consumed);
      const systemic = row.systemic[at];
      return {
        at,
        pending,
        consumed,
        solid: row.solid[at],
        liquid: row.liquid[at],
        stomach,
        intestine,
        absorbed,
        systemic,
        unassigned: absorbed - systemic,
        rate: row.systemicRate[at] * 1000,
        signal: [stomach / mass, intestine / mass],
      };
    };
    return { row, meal, number, a, b, amount, sugars, mass, begins, done, peak, error, read };
  }
  const fixed = (x) => (x == null ? '' : Number(x.toFixed(10)));
  function csv(track, label, baseline, clock) {
    const { day, start } = track;
    const { meal, number, a, b, amount, sugars, mass } = label;
    const record = [
      'day_minute,local_time,meal_number,meal_start,meal_end,portion_unit,portion_number,portion_count,from_minute,to_minute,food_g,declared_sugars_g,available_g,pending_g,consumed_g,stomach_solid_g,stomach_liquid_g,stomach_g,intestine_g,absorbed_g,systemic_g,unassigned_absorbed_g,systemic_rate_mg_per_min,comparison_portion,comparison_absorbed_g,whole_body_glucose_mg_dL,whole_body_insulin_uU_mL',
    ];
    for (let m = start.at; m <= day.at; m++) {
      const q = label.read(m),
        other = baseline?.read(m);
      record.push(
        [
          m,
          clock(m),
          meal.index + 1,
          meal.start,
          meal.end,
          meal.pieces ? 'bite' : 'minute',
          number,
          meal.count,
          ...[
            a,
            b,
            amount,
            sugars,
            mass,
            q.pending,
            q.consumed,
            q.solid,
            q.liquid,
            q.stomach,
            q.intestine,
            q.absorbed,
            q.systemic,
            q.unassigned,
            q.rate,
            baseline?.number,
            other?.absorbed,
            day.run.data.glucose[m],
            day.run.data.insulin[m],
          ].map(fixed),
        ].join(','),
      );
    }
    return record.join('\r\n') + '\r\n';
  }
  S.HomeIntake = Object.freeze({ choices, selection, inspect, csv });
})(globalThis);
