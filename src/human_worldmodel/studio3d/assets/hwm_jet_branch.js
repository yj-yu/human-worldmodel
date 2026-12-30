/* One changed meal in a copy of this day. The two clocks share wall
 * time and void decisions, never the formation, pulse or mixing curves.
 * A label tells us about provenance, not a removable dose effect. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    F = S.Foods;
  const positive = (x) => Number.isFinite(x) && x > 0;
  const ratio = (a, b) => (b > 0 ? a / b : null);
  function mass(meal) {
    if (!meal) return 0;
    const offer = D.offered(meal);
    return offer.items
      ? F.total(offer.items).weight * (meal.offer ? meal.duration / offer.duration : 1)
      : meal.amount;
  }
  // The editor uses grams actually eaten. Rebuild a weighed recipe from
  // the food table, including rounding and missing macros. Partial meals
  // retain the same interruption time and unrounded fraction of the offer.
  function portion(meal, grams) {
    const original = mass(meal);
    if (grams === original) return meal;
    if (grams === 0) return null;
    if (!positive(grams)) throw RangeError('grams');
    const e = D.offered(meal),
      factor = grams / original;
    const change = { duration: e.duration, gi: e.gi, drinkRate: e.drinkRate };
    if (e.items) {
      const items = e.items.map(({ id, grams }) => F.entry(id, grams * factor, 'grams'));
      const summary = F.total(items);
      Object.assign(change, summary.numeric, { items });
    } else {
      for (const key of ['amount', ...Object.keys(D.ingredients), ...Object.keys(D.mealDetails)]) {
        if (e[key] != null) change[key] = e[key] * factor;
      }
      change.amount = meal.offer ? (grams * e.duration) / meal.duration : grams;
    }
    const [whole] = D.check([D.makeEvent('meal', e.at, change)]);
    return meal.offer ? D.serve(whole, meal.duration) : whole;
  }
  function limits(meal) {
    const base = mass(meal),
      offer = D.offered(meal);
    // Locate the last supported dose at a 0.01 g step. Different foods
    // reach the protein, fat, carbohydrate or ingredient limits first.
    let lo = Math.floor(100 * base),
      hi = 1 + 100 * (offer.items ? 2000 * offer.items.length : D.events.meal.max);
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      try {
        portion(meal, mid / 100);
        lo = mid;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        hi = mid;
      }
    }
    return {
      grams: base,
      max: Math.max(base, lo / 100),
      weighed: !!offer.items,
      unit: offer.items?.length === 1 ? F.record(offer.items[0].id).grams : null,
    };
  }
  function select(items, at, collecting) {
    // A meal starting at collection cannot have contributed to that sample.
    let choice = 0,
      latest = -1;
    items.forEach((e, i) => {
      if ((collecting ? e.at * 60 < at : e.at * 60 <= at) && e.at >= latest) {
        choice = i;
        latest = e.at;
      }
    });
    return choice;
  }
  // Interpret counts against the *selected* recipe. Never guess a serving
  // weight for a mixed dish or a carbohydrate-only event.
  function edits(meal, { dose, water = 0, threshold }) {
    if (!meal) throw RangeError('meal');
    let grams = mass(meal);
    if (dose) {
      const { n, unit, id } = dose;
      const items = D.offered(meal).items;
      if (id && (items?.length !== 1 || items[0].id !== id)) throw RangeError('foodUnit');
      if (!Number.isFinite(n) || n < 0) throw RangeError('grams');
      if (unit === '%') grams *= n / 100;
      else if (unit === 'g') grams = n;
      else {
        if (items?.length !== 1) throw RangeError('foodUnit');
        const food = F.record(items[0].id);
        if (unit === 'box' ? !food.box : !(id && unit === 'portion') && !food.unit.includes(unit))
          throw RangeError('foodUnit');
        grams = n === 0 ? 0 : F.entry(items[0].id, n, unit === 'box' ? 'box' : 'portion').grams;
      }
    }
    return { grams, water, ...(threshold == null ? {} : { threshold }) };
  }
  function substitute(list, meal, variant, water) {
    const events = [];
    for (const event of list) {
      if (event !== meal) {
        events.push(event);
        continue;
      }
      if (variant) events.push(variant);
      if (water !== 0) events.push(D.makeEvent('water', meal.at, { amount: water }));
    }
    return D.check(events);
  }
  // Before replacing the current day, validate the proposed B with the
  // same event limits, interruption fractions and units as the slider.
  function preview(list, minute, request) {
    const items = list.filter((e) => e.kind === 'meal');
    const collecting = list.some((e) => e.kind === 'void' && e.at === minute);
    const meal = items[select(items, minute * 60, collecting)];
    const patch = edits(meal, request);
    return substitute(list, meal, portion(meal, patch.grams), patch.water);
  }
  function inputs(trace, edits = {}) {
    const { run, meal } = trace.v.source;
    const { grams = mass(meal), water = 0, threshold = run.person.renal.threshold } = edits;
    if (Object.keys(edits).some((k) => !['grams', 'water', 'threshold'].includes(k)))
      throw RangeError('branch');
    const variant = portion(meal, grams);
    const person = { ...run.person, renal: D.kidney({ ...run.person.renal, threshold }) };
    const events = substitute(run.events, meal, variant, water);
    return { grams: mass(variant), meal: variant, water, threshold, person, events };
  }
  function value(data, t) {
    const i = Math.floor(t / 60),
      u = t / 60 - i;
    return u === 0 ? data[i] : data[i] + (data[i + 1] - data[i]) * u;
  }
  function read(arm, t, after = false) {
    const { run, plan, trace } = arm;
    const mark = trace?.at(t, after);
    // A removed meal has no source index. Do not silently switch its
    // label to the next meal in the schedule.
    const frame = mark?.frame ?? plan.at(t);
    const { event, before, after: residual } = frame.bladder;
    const stock = after ? residual : before;
    const sample = !after && event ? event.out : stock;
    const tagged = mark?.target.marked ?? 0;
    const glucose = value(run.data.glucose, t);
    return {
      t,
      after,
      kind: !event ? 'bladder' : after ? 'residual' : 'cup',
      glucose,
      hr: value(run.data.hr, t),
      stomach: mark?.stomach ?? 0,
      intestine: mark?.intestine ?? 0,
      blood: mark?.blood ?? 0,
      markedGlucose: (mark?.bloodShare ?? 0) * glucose,
      formed: frame.formed.mg,
      volume: stock.ml,
      stored: stock.mg,
      storedDl: stock.mgDl,
      ml: sample.ml,
      mg: sample.mg,
      mgDl: sample.mgDl,
      marked: tagged,
      share: ratio(tagged, sample.mg),
      recovered: ratio(tagged, mark?.consumed),
      balance: mark?.balance ?? 0,
    };
  }
  const columns = [
    'glucose',
    'hr',
    'stomach',
    'intestine',
    'blood',
    'markedGlucose',
    'formed',
    'volume',
    'stored',
    'storedDl',
    'ml',
    'mg',
    'mgDl',
    'marked',
    'share',
    'recovered',
  ];
  function change(a, b) {
    const out = {};
    for (const k of columns) out[k] = a[k] == null || b[k] == null ? null : b[k] - a[k];
    return out;
  }
  // Symmetric two-factor identity, averaging the two possible orders
  // of replacing mass and volume in 100 M / V. It describes the readings
  // and does not identify a physiological or causal mechanism.
  function split(a, b) {
    if (!(a.ml > 0 && b.ml > 0)) return null;
    return {
      mass: 50 * (b.mg - a.mg) * (1 / a.ml + 1 / b.ml),
      volume: 50 * (a.mg + b.mg) * (1 / b.ml - 1 / a.ml),
    };
  }
  function create(trace) {
    const { run, index, meal, from, to } = trace.v.source;
    const settings = limits(meal);
    const original = { grams: settings.grams, water: 0, threshold: run.person.renal.threshold };
    const a = { ...original, meal, run, plan: trace.plan, trace };
    function solve(edits) {
      const candidate = inputs(trace, edits);
      let b = a;
      if (candidate.threshold !== a.threshold || candidate.water !== 0 || candidate.meal !== meal) {
        const next = D.plan(candidate.person, candidate.events, run.n, run.start);
        const audit = D.metabolism(next);
        const plan = S.Jets.create(audit.renal, trace.plan.cfg);
        const other = candidate.meal
          ? S.JetTrace.create(next, plan, { index, from, to, exchange: trace.v.r, audit })
          : null;
        b = {
          grams: candidate.grams,
          meal: candidate.meal,
          water: candidate.water,
          threshold: candidate.threshold,
          run: next,
          plan,
          trace: other,
        };
      }
      function at(t, after = false) {
        const left = read(a, t, after),
          right = b === a ? left : read(b, t, after);
        return { t, after, a: left, b: right, delta: change(left, right), concentration: split(left, right) };
      }
      function series() {
        // Include both sides of each void. Plotting uses bladder content
        // and concentration, never a continuous stream of urine samples.
        const points = [];
        for (let i = 0; i <= run.n; i++) {
          const point = at(i * 60);
          points.push(point);
          if (point.a.kind === 'cup') points.push(at(i * 60, true));
        }
        return points;
      }
      // Keep the exact requested dose. The summed weight of individually
      // rounded foods cannot always reproduce the same mixture.
      const request = Object.freeze({
        grams: edits?.grams ?? original.grams,
        water: b.water,
        threshold: b.threshold,
      });
      return { a, b, at, series, request };
    }
    return { settings, original, solve };
  }
  // No prompt, food names or participant identifiers. A blank field
  // denotes an undefined ratio, not a measured zero.
  function csv(pair, pin, cursor, series = pair.series()) {
    const { index, meal, from, to } = pair.a.trace.v.source;
    const { cfg, source } = pair.a.plan;
    const head = [
      'day_second',
      'arm',
      'material',
      'after_void',
      'pinned',
      'cursor',
      'meal_index_0',
      'meal_second',
      'window_from',
      'window_to',
      'exchange_mg_kg_min',
      'trigger',
      'left_period_s',
      'right_period_s',
      'left_phase_pct',
      'right_phase_pct',
      'width_s',
      'travel_s',
      'left_pct',
      'delay_s',
      'dose_unit',
      'dose_g',
      'carb_g',
      'sugars_g',
      'protein_g',
      'fat_g',
      'fiber_g',
      'moisture_g',
      'added_water_ml',
      'threshold_mg_dl',
      'glucose_mg_dl',
      'hr_bpm',
      'marked_stomach_mg',
      'marked_intestine_mg',
      'marked_blood_mg',
      'marked_blood_mg_dl',
      'formed_glucose_mg',
      'bladder_ml',
      'bladder_mg',
      'bladder_mg_dl',
      'target_ml',
      'target_mg',
      'target_mg_dl',
      'marked_target_mg',
      'marked_fraction',
      'recovered_fraction',
      'target_pct_wv',
      'balance_mg',
      'b_minus_a_mass_term_mg_dl',
      'b_minus_a_volume_term_mg_dl',
    ];
    const same = (x, y) => x.t === y.t && x.after === y.after;
    const samples = series.slice();
    for (const x of [pin, cursor]) if (!samples.some((y) => same(x, y))) samples.push(pair.at(x.t, x.after));
    samples.sort((x, y) => x.t - y.t || Number(x.after) - Number(y.after));
    const rows = [];
    const weighed = !!D.offered(meal).items;
    for (const item of samples)
      for (const k of ['a', 'b']) {
        const arm = pair[k],
          q = item[k],
          food = arm.meal;
        rows.push([
          q.t,
          k.toUpperCase(),
          q.kind,
          +q.after,
          +same(q, pin),
          +same(q, cursor),
          index,
          meal.at * 60,
          from,
          to,
          pair.a.trace.v.r,
          cfg.mode,
          cfg.left,
          cfg.right,
          cfg.phaseL,
          cfg.phaseR,
          cfg.width,
          cfg.travel,
          cfg.share,
          source.delay,
          weighed ? 'food' : 'carb',
          arm.grams,
          food?.amount ?? 0,
          food?.sugars,
          food?.protein,
          food?.fat,
          food?.fiber,
          food?.moisture,
          arm.water,
          arm.threshold,
          ...columns.map((field) => q[field]),
          q.mgDl === null ? null : q.mgDl / 1000,
          q.balance,
          item.concentration?.mass,
          item.concentration?.volume,
        ]);
      }
    return S.JetFiles.file(head, rows, 'hwm-body-comparison');
  }
  S.JetBranch = Object.freeze({
    create,
    columns: Object.freeze(columns),
    inputs,
    mass,
    csv,
    edits,
    preview,
    select,
    read,
  });
})(globalThis.HWMStudio);
