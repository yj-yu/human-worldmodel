/* Open schedules A and B. The shared prefix of consumed nutrients
 * yields one checkpoint. The physical ledgers remain independent of
 * all sensor weights and local records. See docs/31-meal-world.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    F = S.FoodFilter,
    W = S.FoodFilterData,
    M = S.MealMemory;
  const methods = Object.freeze(['population', 'adaptive', 'scale', 'available', 'label']);
  const check = (valid, message = 'meal') => {
    if (!valid) throw new RangeError(message);
  };
  const isSolid = (e) => e.kind === 'meal' && e.drinkRate === undefined;
  const clone = (v) => structuredClone(v);
  const fields = ['amount', 'fat', 'protein', 'fiber', 'sugars', 'moisture'];
  const kg = (x) => Number(x.toFixed(6));
  function lane(events, assumptions = events.map(() => [])) {
    const list = D.check(events);
    check(list.length === assumptions.length && assumptions.every(Array.isArray), 'assumptions');
    return { events: list, assumptions: clone(assumptions) };
  }
  function enter(text, options, base = null, after = 0) {
    check(typeof text === 'string' && text.trim().length, 'empty');
    const plan = S.ScenarioPrompt.parse(text, { ...options, after, mealParsed: true });
    check(plan.ok, plan.error || 'parse');
    check(plan.start === options.start, 'clock');
    check(!plan.keep && plan.events.length > 0 && (!plan.view || plan.view === 'pathway-lab'), 'parse');
    check(
      plan.events.every((e) => e.at >= after),
      'past',
    );
    return lane([...(base?.events || []), ...plan.events], [...(base?.assumptions || []), ...plan.assumptions]);
  }
  function update(old, i, event, guesses = []) {
    const { events, assumptions } = clone(old);
    check(Number.isInteger(i) && i >= 0 && i <= events.length, 'index');
    if (event) {
      events[i] = event;
      assumptions[i] = guesses;
    } else {
      check(i < events.length, 'index');
      events.splice(i, 1);
      assumptions.splice(i, 1);
    }
    return lane(events, assumptions);
  }
  function edit(old, i, settings) {
    const prev = old.events[i];
    check(prev && isSolid(prev), 'index');
    const event = { ...prev };
    const changed = [];
    for (const [key, v] of Object.entries(settings)) {
      check([...fields, 'duration', 'at', 'gi'].includes(key) && Number.isFinite(v), key);
      if (v === event[key] || (key === 'duration' && v === 0 && !event.duration)) continue;
      event[key] = v;
      changed.push(key);
    }
    if (changed.some((k) => fields.includes(k))) delete event.items;
    return update(
      old,
      i,
      event,
      old.assumptions[i].filter(
        (k) => !changed.includes(k) && (event.items || !['portion', 'recipe'].includes(k)),
      ),
    );
  }
  function portion(old, i, ratio) {
    const e = old.events[i];
    check(e && isSolid(e) && Number.isFinite(ratio) && ratio > 0, 'portion');
    if (ratio === 1) return clone(old);
    const nutrients = Object.fromEntries(fields.filter((k) => e[k] != null).map((k) => [k, kg(e[k] * ratio)]));
    if (e.items) {
      const items = e.items.map((item) => ({ ...item, grams: Number((item.grams * ratio).toFixed(2)) }));
      const value = S.Foods.meal(items, e.duration || 0, e.gi);
      return update(
        old,
        i,
        D.makeEvent('meal', e.at, value),
        old.assumptions[i].filter((k) => k !== 'portion'),
      );
    }
    return edit(old, i, nutrients);
  }
  function selected(list, t) {
    let first = -1,
      last = -1;
    list.forEach((e, i) => {
      if (!isSolid(e)) return;
      if (first < 0 || list[first].at > e.at) first = i;
      if (e.at <= t && (last < 0 || list[last].at <= e.at)) last = i;
    });
    return last < 0 ? first : last;
  }
  // A proposed comparison derives only from the current user inputs.
  // The starting B portion is explicit in the editor and reversible.
  function initial(run, t, assumptions, request = {}) {
    const a = request.a || lane(run.events, assumptions);
    let b = request.b,
      scaled = false;
    const i = selected(a.events, t);
    if (!b && i >= 0) {
      try {
        b = portion(a, i, 0.5);
        scaled = true;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
      }
    }
    return { a, b: b || clone(a), scaled };
  }
  function difference(a, b) {
    const sorted = (x) => x.events.slice().sort((l, r) => l.at - r.at);
    const first = sorted(a),
      second = sorted(b);
    for (let i = 0; i < Math.max(first.length, second.length); i++) {
      if (JSON.stringify(first[i]) !== JSON.stringify(second[i]))
        return Math.min(first[i]?.at ?? Infinity, second[i]?.at ?? Infinity);
    }
    return null;
  }
  // The population model was fitted at about 50 g total carbohydrate.
  // Show extrapolation prominently. End the learned trace at an
  // unsupported intake instead of reducing the grams or removing a meal.
  function intake(list) {
    const gaps = new Set(),
      outside = new Set(),
      solid = [];
    let stop = Infinity,
      reason = '',
      labelEnd = Infinity;
    const meals = list.filter((e) => e.kind === 'meal').sort((a, b) => a.at - b.at);
    for (const e of meals) {
      if (
        !isSolid(e) ||
        e.amount < 1 ||
        e.amount > 160 ||
        meals.reduce((s, q) => (q.at <= e.at && q.at > e.at - 120 ? s + q.amount : s), 0) > 160
      ) {
        stop = e.at;
        reason = !isSolid(e) ? 'drink' : 'dose';
        break;
      }
      const missing = e.items ? S.Foods.total(e.items).missing : [];
      for (const [j, k] of fields.slice(0, 5).entries()) {
        if (e[k] === undefined || missing.includes(k)) {
          gaps.add(k);
          if (k === 'sugars') labelEnd = Math.min(labelEnd, e.at);
        }
        const [lo, hi] = W.support[j];
        if (e[k] != null && (e[k] < lo || e[k] > hi)) outside.add(k);
      }
      solid.push({
        kind: 'meal',
        at: e.at,
        duration: e.duration || 0,
        amount: e.amount,
        fiber: e.fiber ?? 0,
        protein: e.protein ?? 0,
        fat: e.fat ?? 0,
        sugars: e.sugars ?? 0,
      });
    }
    return {
      meals: solid,
      stop,
      reason,
      labelEnd,
      gaps: [...gaps],
      outside: [...outside],
      timing: solid.some((e) => e.duration),
      multiple: meals.length > 1,
      count: meals.length,
      context: list.filter((e) => e.kind !== 'meal').length,
    };
  }
  function profiles(lanes, n, at, kind) {
    const [a, b] = lanes.map((l) => l.intake.meals);
    const split = at ?? n;
    const shared = F.trace(kind, a, split);
    return [a, b].map((meals) => {
      const tail = F.trace(kind, meals, n, shared.state);
      return shared.rows.slice(0, -1).concat(tail.rows);
    });
  }
  function run(input, person, start, n) {
    const draft = lane(input.events, input.assumptions);
    const body = { person, start, n, events: draft.events };
    const ledger = S.Pathway.ledger(body);
    const info = intake(draft.events);
    return { draft, body, ledger, intake: info };
  }
  function compare(source, left, right) {
    const start = source.start,
      person = D.personOf(source.person),
      n = Math.max(source.n, D.span(left.events, right.events));
    const lanes = [left, right].map((e) => run(e, person, start, n));
    const at = difference(lanes[0].draft, lanes[1].draft);
    for (const key of ['available', 'label', 'macros']) {
      const rows = profiles(lanes, n, at, key);
      for (let i = 0; i < 2; i++) lanes[i][key] = rows[i];
    }
    return { lanes, n, at, start };
  }
  function response(lane, key, weights) {
    check(methods.includes(key), 'model');
    const model = ['available', 'label'].includes(key) ? key : 'macros';
    const fit = model === 'macros' ? weights[key] : W.weights[model],
      info = lane.intake;
    const end = model === 'label' ? Math.min(info.stop, info.labelEnd) : info.stop;
    return lane[model].map((row, t) => (t > end ? null : F.predict(row, fit)));
  }
  function signals(pair, method, weights = M.weights(M.initial())) {
    return pair.lanes.map((lane) => {
      const { ledger: l } = lane;
      return {
        ...l.series,
        glucose: l.data.glucose,
        filled: l.renal.beforeVolume,
        hr: l.data.hr,
        sensor: response(lane, method, weights),
        population: response(lane, 'population', weights),
      };
    });
  }
  function patch(pair, t, key) {
    check(Number.isInteger(t) && t >= 0 && t <= pair.n, 'time');
    const [a, b] = pair.lanes;
    const metric =
      {
        hr: 'hr',
        stomach: 'gut',
        intestine: 'gut',
        insulin: 'insulin',
        bladder: 'bladder',
        volume: 'bladder',
        filled: 'bladder',
        released: 'voided',
      }[key] || 'glucose';
    return {
      preview: { before: a.body, after: b.body, assumptions: b.draft.assumptions, at: pair.at ?? 0 },
      tick: t,
      key: metric,
      mealPair: true,
    };
  }

  // Generate an optional practice log by re-integrating isolated variants
  // of the selected input, with fixed profile and no other activities.
  // The labels are synthetic circulating concentrations. Never measured CGM.
  function practice(pair) {
    const candidates = pair.lanes
      .flatMap((l) => l.draft.events.filter(isSolid))
      .filter((e) => e.amount >= 1 && e.amount <= 160);
    check(candidates.length, 'practice');
    const rows = [];
    for (let j = 0; j < 8; j++) {
      const e = candidates[j % candidates.length];
      const max = Math.min(160 / e.amount, 90 / (e.fat || 1), 120 / (e.protein || 1), 50 / (e.fiber || 1), 1.34);
      const min = Math.max(1 / e.amount, 0.67);
      const ratio = min + (max - min) * ((j * 0.618033988749895 + 0.5) % 1);
      const [amount, fat, protein, fiber] = fields.slice(0, 4).map((k) => kg((e[k] || 0) * ratio));
      const duration = e.duration || 0;
      const variant = D.makeEvent('meal', 0, { amount, fat, protein, fiber, duration, gi: e.gi });
      const run = {
        person: pair.lanes[0].body.person,
        events: [variant],
        n: 120,
        start: (pair.start + e.at) % 1440,
      };
      const y = D.metabolism(run).data.glucose;
      const at = j * 1440;
      const row = [
        at,
        at + 120,
        amount,
        fat,
        protein,
        fiber,
        duration,
        ...[0, 60, 120].map((t) => Number(y[t].toFixed(3))),
      ];
      M.episode(row);
      rows.push(row);
    }
    return [M.header, ...rows.map((x) => x.join(','))].join('\r\n') + '\r\n';
  }
  const columns = {
    sensor: 'sensor_delta_mg_dl',
    population: 'population_delta_mg_dl',
    glucose: 'blood_mg_dl',
    hr: 'pulse_bpm',
    insulin: 'insulin_microU_ml',
    consumed: 'available_eaten_g',
    stomach: 'stomach_g',
    intestine: 'intestinal_g',
    absorbed: 'absorbed_g',
    systemic: 'appearance_g_min',
    kidney: 'excreted_mg_min',
    transit: 'ureters_mg',
    filled: 'bladder_before_ml',
    volume: 'bladder_after_ml',
    mass: 'bladder_after_mg',
    bladder: 'urine_before_mg_dl',
    voided: 'voided_ml',
    released: 'voided_mg',
  };
  function csv(pair, method, data, completed, source) {
    check(
      methods.includes(method) &&
        ['simulation', 'file', 'manual', 'none'].includes(source) &&
        Number.isInteger(completed) &&
        completed >= 0,
      'model',
    );
    const header = [
      'minute',
      'side',
      'method',
      'records',
      'source',
      'outside_nutrient_range',
      'stop_reason',
      'missing_fields',
      'nonmeal_events',
      'meal_count',
      'custom_duration',
      'unsupported_after_min',
      ...Object.values(columns),
      'voided_pct_wv',
    ];
    const rows = [header.join(',')];
    for (let i = 0; i < 2; i++) {
      const { intake: info } = pair.lanes[i];
      const stop = method === 'label' ? Math.min(info.labelEnd, info.stop) : info.stop;
      const values = data[i];
      for (let t = 0; t <= pair.n; t++) {
        const point = Object.keys(columns).map((k) => (values[k][t] == null ? '' : values[k][t].toFixed(7)));
        const sample = values.voided[t] > 0 ? values.bladder[t] / 1000 : null;
        rows.push(
          [
            t,
            i ? 'B' : 'A',
            method,
            completed,
            source,
            +!!info.outside.length,
            Number.isFinite(stop)
              ? method === 'label' && info.labelEnd < info.stop
                ? 'sugars'
                : info.reason
              : '',
            info.gaps.join('|'),
            info.context,
            info.count,
            +info.timing,
            Number.isFinite(stop) ? stop : '',
            ...point,
            sample === null ? '' : sample.toFixed(10),
          ].join(','),
        );
      }
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.MealWorld = Object.freeze({
    lane,
    enter,
    update,
    edit,
    portion,
    isSolid,
    selected,
    initial,
    difference,
    intake,
    compare,
    response,
    signals,
    methods,
    patch,
    practice,
    csv,
  });
})(globalThis);
