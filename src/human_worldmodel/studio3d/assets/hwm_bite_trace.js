/* Tag the selected fraction of a scheduled intake in each of two days.
 * Both schedules keep their own glucose, movements and renal flows.
 * A marker is a bookkeeping assumption. No extra dose enters the run. */
(function (S) {
  'use strict';
  const L = S.OralLabel,
    M = S.OralMap;
  const route = '#world/motion/compare/day/digestion';
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    const tail = line.match(
      /(?:^|[,，;。]\s*(?:(?:그리고|then|and)\s+)?|\s+(?:그리고|then|and)\s+)(?:(?:(첫|마지막|\d{1,4}\s*번째)\s*)?한\s*입(?:의|을)?\s*(?:소화(?:\s*과정)?|몸속\s*경로)(?:\s*(?:추적|보기))?(?:해(?:줘|주세요)|\s*(?:를|을)?\s*보여\s*(?:줘|주세요))?|(?:please\s+)?(?:trace|show|follow)(?:\s+me)?(?:\s+the)?\s+digestion\s+of\s+(?:the\s+)?(?:(first|last|\d{1,4}(?:st|nd|rd|th))\s+)?(?:one\s+|a\s+)?bite(?:\s+(\d{1,4}))?)$/iu,
    );
    if (!tail) return null;
    const prefix = line.slice(0, tail.index).trim();
    const which = tail[1] ?? tail[2] ?? tail[3];
    if (tail[2] && tail[3]) return null;
    const ordinal = !which
      ? null
      : /^(마지막|last)$/i.test(which)
        ? -1
        : /^(첫|first)$/i.test(which)
          ? 1
          : parseInt(which, 10);
    if (ordinal === 0) return null;
    const day = prefix ? S.WalkDay.request(prefix) : null;
    return { ...(day ?? { text: prefix }), ordinal };
  }
  function available(trial, selection) {
    return !!(
      trial?.day &&
      trial.a.person.renal &&
      trial.b.person.renal &&
      (trial.tempo || (selection && selection.plan.carbs > 0))
    );
  }
  // WalkDay stably sorts the comparison by time and only appends drinks
  // and walks, or changes the duration of one identified meal. Original
  // events may be unsorted and include tied meals.
  function indices(trial, index) {
    const a = trial.a.events;
    const meal = a[index];
    if (meal?.kind !== 'meal') throw RangeError('meal event');
    const other = trial.b.events.filter((e) => e.kind === 'meal');
    const left = a.slice(0, index).filter((e) => e.kind === 'meal').length;
    const right = a.filter(
      (e, i) => e.kind === 'meal' && (e.at < meal.at || (e.at === meal.at && i < index)),
    ).length;
    const peer = other[right];
    const shifted = trial.tempo?.index === index;
    if (
      !peer ||
      peer.at !== meal.at ||
      peer.amount !== meal.amount ||
      (shifted
        ? meal.duration !== trial.tempo.first ||
          peer.duration !== trial.tempo.second ||
          JSON.stringify({ ...meal, duration: peer.duration }) !== JSON.stringify(peer)
        : peer.duration !== meal.duration)
    )
      throw RangeError('paired meals');
    return [left, right];
  }
  function book(run, index, plan, i) {
    if (!Number.isInteger(i) || i < 0 || i >= plan.count) throw RangeError('bite number');
    const dose = plan.dose(i);
    const audit = S.TractView.metabolism(run);
    const src = L.source(run, index, { from: dose?.from ?? 0, to: dose?.to ?? 1, audit });
    const path = M.observe(src, audit);
    return { ...path, i, dose, amount: src.part.available };
  }
  function compare(trial, selection, peer = null, prior = null) {
    if (!available(trial, selection)) return null;
    if (trial.tempo) {
      selection = S.MealTempo.selection(trial);
      peer = null;
    }
    const { index, plan, i } = selection;
    const [j, k] = indices(trial, index);
    const same = prior?.trial === trial && prior.index === index;
    const make = (side, run, meal, n) =>
      same && prior[side].i === n ? prior[side] : book(run, meal, plan, n);
    const a = make('a', trial.a, j, i);
    const b = make('b', trial.b, k, peer ?? i);
    const post = plan.minutes ? plan.at + plan.minutes + 30 : null;
    const voids = a.voids.filter((t) => t > plan.at);
    return { trial, index, plan, a, b, voids, post: post !== null && post <= trial.a.n ? post : null };
  }
  function at(book, t, limits = true) {
    const { v, source, days, amount } = book;
    const { part, renal, data } = source;
    if (!Number.isInteger(t) || t < 0 || t > source.n) throw RangeError('minute');
    const current = days[t];
    const scheduled = renal.voided[t] > 0;
    const ml = scheduled ? renal.voided[t] : renal.beforeVolume[t];
    const urine = S.Specimen.portion(ml, current[5].total);
    const record = limits ? L.frame(v, t) : null;
    const consumed = part.consumed[t];
    const portions = [Math.max(0, amount - consumed), part.stomach[t], part.intestine[t], part.absorbed[t]];
    const systemic = part.absorbed[t] * S.Dynamics.systemicFraction;
    return {
      minute: t,
      amount,
      portions,
      consumed,
      systemic,
      blood: v.blood[t] / 1000,
      other: v.other[t] / 1000,
      kidney: v.excreted[t],
      inFlight: v.inFlight[t],
      stored: v.stored[t],
      released: v.released[t],
      voided: v.voided[t],
      glucose: data.glucose[t],
      current,
      scheduled,
      urine,
      limits: record ? [record.low, record.high] : null,
    };
  }
  function peak(book, site) {
    const s = book.series[site];
    return s.first === null ? null : s.peak;
  }
  function csv(pair) {
    const rows = [
      [
        'condition',
        'minute',
        'meal_minute',
        'meal_duration_min',
        'bite',
        'bite_count',
        'from_fraction',
        'to_fraction',
        'digestible_g',
        'pending_g',
        'stomach_g',
        'small_bowel_g',
        'absorbed_g',
        'systemic_input_g',
        'tagged_pool_g',
        'other_output_g',
        'tagged_renal_mg_per_min',
        'tagged_in_flight_mg',
        'tagged_bladder_after_mg',
        'tagged_withdrawn_mg',
        'tagged_voided_total_mg',
        'model_glucose_mg_dL',
        'scheduled_void',
        'sample_or_bladder_mL',
        'sample_or_bladder_mg',
        'sample_or_bladder_pct_w_v',
        'void_feasible_tag_low_mg',
        'void_feasible_tag_high_mg',
        'sample_or_bladder_mg_dL',
        'passive_tag_in_sample_or_bladder_mg',
      ],
    ];
    for (let t = 0; t <= pair.trial.a.n; t++)
      for (const k of ['a', 'b']) {
        const book = pair[k],
          d = book.dose;
        // Reverse tracing is linear in the elapsed day. Run it only
        // for actual specimens during export, never for every minute.
        const r = at(book, t, book.source.renal.voided[t] > 0);
        rows.push([
          k.toUpperCase(),
          t,
          pair.plan.at,
          pair.trial.tempo
            ? k === 'a'
              ? pair.trial.tempo.first
              : pair.trial.tempo.second
            : pair.plan.minutes || '',
          d ? book.i + 1 : '',
          d ? pair.plan.count : '',
          book.source.from,
          book.source.to,
          r.amount,
          ...r.portions,
          r.systemic,
          r.blood,
          r.other,
          r.kidney,
          r.inFlight,
          r.stored,
          r.released,
          r.voided,
          r.glucose,
          +r.scheduled,
          r.urine.ml,
          r.urine.mg,
          r.urine.pct,
          ...(r.limits ?? ['', '']),
          r.urine.mgDl,
          r.current[5].tag,
        ]);
      }
    return (
      rows
        .map((row) => row.map((v) => (typeof v === 'number' ? Number(v.toPrecision(13)) : v)).join(','))
        .join('\r\n') + '\r\n'
    );
  }
  S.BiteTrace = Object.freeze({ route, request, available, indices, compare, at, peak, csv });
})(globalThis.HWMStudio);
