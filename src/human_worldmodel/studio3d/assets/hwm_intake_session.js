/* A private schedule for the two-hour intake lab. Only a checked schedule
 * can go back to Dynamics. CGM inputs here are independent of the person,
 * the organ solver and the main page's measurements. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    F = S.Foods,
    M = S.IntakeModel;
  const modes = Object.freeze(['merged', 'first', 'split', 'spread', 'midpoint', 'fixed', 'none']);
  const check = (ok, key) => {
    if (!ok) throw new RangeError(key);
  };
  const levels = Object.freeze(['amount', 'fat', 'protein']);
  const limits = Object.freeze([150, 60, 75]);
  const isMeal = (e) => e.kind === 'meal';
  const grams = (e) => levels.map((k) => e[k] ?? 0);
  const order = (x, y) => x.at - y.at;
  const when = (origin, e) => e.at >= origin && e.at < origin + 120;
  const prefix = /^(?:섭취\s*간격|식사\s*간격|intake timing|meal spacing)(?=[\s,:|]|$)[\s,:|]*/iu;
  const passage = /^(?:(?:식후\s*)?센서\s*경로|첫\s*도달|(?:sensor|cgm) paths|first visit)(?=[\s,:|]|$)[\s,:|]*/iu;
  const repeats = /^(?:두\s*날\s*비교|반복\s*식사|repeat(?:ed)? meals?|compare days)(?=[\s,:|]|$)[\s,:|]*/iu;
  function request(s) {
    if (typeof s !== 'string' || s.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const line = s.trim().normalize('NFKC');
    if (repeats.test(line)) return { text: line.replace(repeats, ''), source: s, repeats: true };
    if (passage.test(line)) return { text: line.replace(passage, ''), source: s, passage: true };
    return prefix.test(line) ? { text: line.replace(prefix, ''), source: s } : null;
  }
  function parse(raw) {
    check(typeof raw === 'string' && raw.length <= 1024, 'history');
    const tokens = raw.trim().split(/[\s,|;]+/);
    check(tokens.length === 1 || tokens.length === 24, 'history');
    const values = tokens.map((x) =>
      /^(-|na|null)$/i.test(x) ? null : /^\d+(?:\.\d+)?$/.test(x) ? Number(x) : NaN,
    );
    const h = values.length === 1 ? Array(24).fill(values[0]) : values;
    check(M.validHistory(h), 'history');
    return { history: h, source: values.length === 1 ? 'flat' : 'series' };
  }
  function anchor(events, start, tick) {
    const meals = events.filter(isMeal).sort(order);
    const m = meals.find((e) => e.at + (e.duration ?? 15) > tick) ?? meals.at(-1);
    const origin = m?.at ?? Math.min(1320, tick);
    return Math.max(0, origin - ((start + origin) % 5));
  }
  function snapshot(run, assumed, tick, origin = anchor(run.events, run.start, tick)) {
    check(Number.isInteger(origin) && origin >= 0 && origin < 1440, 'time');
    const entries = run.events.map((e, i) => ({ e, notes: assumed?.[i] ?? [] }));
    const kept = entries.filter(({ e }) => !isMeal(e) || !when(origin, e));
    const meals = entries
      .filter(({ e }) => isMeal(e) && when(origin, e))
      .map(({ e, notes }) => ({
        ...e,
        at: e.at - origin,
        duration: e.duration ?? 15,
        notes: e.duration ? notes : [...notes.filter((k) => k !== 'duration'), 'duration'],
      }))
      .sort(order);
    const history = S.WorldRollout.simulated(run, origin).map(([g]) => g);
    return {
      origin,
      meals,
      kept,
      history,
      source: 'body',
      person: run.person,
      start: run.start,
      mode: meals.length > 1 ? 'merged' : 'split',
      interval: 30,
      reading: null,
      suggested: false,
    };
  }
  function nutrition(meal, changes) {
    const changed = levels.filter((k) => Object.hasOwn(changes, k));
    check(
      Object.keys(changes).every((k) => [...levels, 'at', 'duration'].includes(k)),
      'quantity',
    );
    check(!changed.length || (!meal.items && !meal.drinkRate), 'locked');
    const notes = meal.notes.filter(
      (k) =>
        !(k === 'duration' && changes.duration !== undefined) &&
        !(changed.includes('amount') && ['amount', 'portion'].includes(k)),
    );
    const e = { ...meal, ...changes, notes };
    check(Number.isInteger(e.at) && e.at >= 0 && e.at < 120, 'offset');
    check(Number.isInteger(e.duration) && e.duration > 0, 'eating');
    D.check([e]);
    return e;
  }
  // Recompute the recipe if the label can represent both halves exactly.
  // If either part rounds off a nutrient, leave the original recipe intact.
  function portion(meal, f, at, duration) {
    const { notes, items, gi } = meal;
    const values = { ...meal, at, duration, notes: notes.slice() };
    if (items) {
      const recipe = items.map((a) => F.entry(a.id, f * a.grams, 'grams'));
      const label = F.meal(recipe, duration, gi);
      check(
        items.every((it, i) => Math.abs(it.grams * f - recipe[i].grams) < 1e-7) &&
          F.fields.every((k) => Math.abs((meal[k] ?? 0) * f - (label[k] ?? 0)) < 1e-7),
        'rounding',
      );
      Object.assign(values, label);
    } else {
      for (const k of F.fields) if (meal[k] != null) values[k] = meal[k] * f;
    }
    return nutrition(values, {});
  }
  function custom(e) {
    const { at, duration, amount, gi, notes } = e;
    return { kind: 'meal', at, duration, amount, gi, notes, fat: e.fat ?? 0, protein: e.protein ?? 0 };
  }
  function replaceRecipe(e, weight) {
    check(e.items?.length === 1, 'food');
    const label = F.meal([F.entry(e.items[0].id, weight, 'grams')], e.duration, e.gi);
    return nutrition({ kind: 'meal', at: e.at, notes: e.notes.filter((k) => k !== 'portion'), ...label }, {});
  }
  function split(meal, gap) {
    const second = meal.at + gap;
    check(second < 120, 'offset');
    const minutes = Math.max(1, Math.ceil(meal.duration / 2));
    return [portion(meal, 0.5, meal.at, minutes), portion(meal, 0.5, second, minutes)];
  }
  function alternative(items, mode, gap) {
    check(modes.includes(mode), 'comparison');
    if (mode !== 'split' || !items.length) return M.alternatives(items, mode);
    const [m, ...rest] = M.alternatives(items, 'timed');
    const a = { ...m, grams: m.grams.map((x) => x / 2), minutes: Math.ceil(m.minutes / 2) };
    return [a, { ...a, at: m.at + gap }, ...rest].sort(order);
  }
  function compile(s) {
    const { kept, meals, origin } = s;
    check(kept.length + meals.length <= D.maxEvents, 'count');
    const rows = kept
      .concat(meals.map(({ notes, ...e }) => ({ e: { ...e, at: e.at + origin }, notes })))
      .sort((a, b) => order(a.e, b.e));
    const assumptions = rows.map((r) => r.notes.slice());
    const local = meals.map((e) => ({ at: e.at, minutes: e.duration, grams: grams(e) })).sort(order);
    const total = M.total(local);
    let events = null,
      issue = '';
    try {
      events = D.check(rows.map((r) => r.e));
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      issue = e.message;
    }
    return { events, assumptions, local, total, issue };
  }
  function compute(s) {
    check(Number.isInteger(s.interval) && s.interval >= 1 && s.interval < 120, 'offset');
    const basis = compile(s),
      { local, total } = basis;
    const against = alternative(local, s.mode, s.interval);
    const second = local.find((a) => a.at > local[0].at)?.at;
    const u = second >= 5 ? 5 * Math.floor(second / 5) : null;
    const warning = total.some((x, i) => x > limits[i] + 1e-8)
      ? 'limit'
      : !local.length
        ? 'empty'
        : !M.validHistory(s.history)
          ? 'history'
          : '';
    const prefix = { ...basis, against, second, u, warning, correction: null };
    if (warning) return { ...prefix, a: null, b: null };
    const run = (items) => M.run(s.history, s.start + s.origin, items, { stepMin: 1 });
    const a = run(local),
      b = run(against);
    if (u === null) {
      check(s.reading == null, 'second');
      return { ...prefix, a, b };
    }
    // Only the first and second starts are announced in this comparison.
    // A subsequent start remains hidden even if present elsewhere in the draft.
    const first = run(M.alternatives(local, 'first'));
    const both = run(local.filter((e) => e.at <= second));
    const revision = s.reading == null ? null : M.revision(first, both, u, s.reading);
    return { ...prefix, a, b, correction: { both, first, revision } };
  }
  function csv(s, v) {
    check(v.a, 'forecast');
    const out = [
      'minute,trained_grid,comparison,a_cgm_mg_dl,b_cgm_mg_dl,a_carb_g,a_fat_g,a_protein_g,b_carb_g,b_fat_g,b_protein_g,a_history_clock_change_mg_dl,a_carb_change_mg_dl,a_fat_change_mg_dl,a_protein_change_mg_dl,correction_min,correction_input_mg_dl,first_mg_dl,through_second_mg_dl,correction_mg_dl,updated_first_mg_dl,updated_through_second_mg_dl',
    ];
    const fixed = (x) => x.toFixed(6);
    for (const [t, a] of v.a.entries()) {
      const b = v.b[t],
        r = v.correction?.revision?.[t];
      out.push(
        [
          t,
          Number(t > 0 && t % 5 === 0),
          s.mode,
          ...[a.value, b.value, ...a.grams, ...b.grams, a.drift, ...a.byNutrient].map(fixed),
          ...(v.correction
            ? [
                v.u,
                s.reading ?? '',
                fixed(v.correction.first[t].value),
                fixed(v.correction.both[t].value),
                ...(r ? [r.shift, r.revised_first, r.revised_logged].map(fixed) : ['', '', '']),
              ]
            : Array(7).fill('')),
        ].join(','),
      );
    }
    return out.join('\r\n') + '\r\n';
  }
  function create(run, assumed, tick, analyze) {
    let active = true,
      token = 0,
      state = null,
      result = null;
    let simulated;
    const update = (change, expected) => {
      if (!active || (expected != null && token !== expected)) return null;
      token++;
      const candidate = { ...state, ...change };
      const v = compute(candidate);
      state = candidate;
      result = v;
      return state;
    };
    function restart(source = run, notes = assumed, at = tick, change = {}) {
      const next = snapshot(source, notes, at);
      const ok = update({ ...next, ...change });
      if (ok) simulated = next.history;
      return ok;
    }
    function meals(xs, mode) {
      return update({ meals: xs, reading: null, mode: mode ?? state.mode });
    }
    function edit(i, fn) {
      check(Number.isInteger(i) && !!state.meals[i], 'meal');
      return meals(state.meals.map((e, j) => (i === j ? fn(e) : e)));
    }
    function add() {
      const last = state.meals.slice().sort(order).at(-1);
      const at = last ? Math.min(119, last.at + Math.max(state.interval, last.duration)) : 0;
      const e = {
        ...D.makeEvent('meal', at, { amount: 25, fat: 0, protein: 0, duration: 15 }),
        notes: ['amount', 'gi', 'duration'],
      };
      return meals([...state.meals, e], 'merged');
    }
    function divide(i) {
      check(!!state.meals[i], 'meal');
      const rows = state.meals.slice();
      rows.splice(i, 1, ...split(rows[i], state.interval));
      return meals(rows, 'merged');
    }
    function configure(change) {
      check(
        Object.keys(change).every((k) => ['interval', 'mode', 'reading'].includes(k)),
        'comparison',
      );
      if (Object.hasOwn(change, 'mode')) {
        check(modes.includes(change.mode), 'comparison');
        change = { ...change, reading: null };
      }
      if (change.reading != null) check(!result.warning && result.u !== null, 'second');
      return update(change);
    }
    function body() {
      if (!result.events) return null;
      const n = Math.min(1440, Math.max(state.origin + 120, D.span(result.events)));
      return D.plan(state.person, result.events, n, state.start);
    }
    function plan(t) {
      check(!!result.events, result.issue);
      check(Number.isInteger(t) && t >= 0 && t <= 120, 'time');
      return {
        events: result.events,
        assumptions: result.assumptions,
        start: state.start,
        focus: 'glucose',
        inspect: Math.min(1440, state.origin + t),
        origin: state.origin,
      };
    }
    async function prompt(raw) {
      if (!active) return null;
      const id = ++token;
      const line = request(raw)?.text ?? raw;
      const { values, rest } = S.WristWorld.assumptions(line);
      check(
        values.slice(1).every((x) => x === null),
        'onlyGlucose',
      );
      const initial = values[0] == null ? {} : parse(String(values[0]));
      if (!rest) return update({ ...initial, reading: null }, id);
      const next = await analyze(rest, { start: state.start, after: 0, height: run.person.height });
      if (!active || token !== id) return null;
      check(next.ok, next.error || 'text');
      check(!next.keep && next.events?.some(isMeal), 'needMeal');
      const source = D.plan(run.person, next.events, D.span(next.events), next.start);
      return restart(source, next.assumptions, 0, { ...initial, suggested: !!next.suggested });
    }
    restart();
    return Object.freeze({
      state: () => state,
      view: () => result,
      body,
      plan,
      prompt,
      add,
      divide,
      configure,
      remove: (i) => {
        check(!!state.meals[i], 'meal');
        return meals(state.meals.filter((_, j) => j !== i));
      },
      edit: (i, patch) => edit(i, (e) => nutrition(e, patch)),
      weight: (i, g) => edit(i, (e) => replaceRecipe(e, g)),
      numeric: (i) => edit(i, custom),
      history: (raw) => update({ ...parse(raw), reading: null }),
      resetHistory: () => update({ history: simulated, source: 'body', reading: null }),
      csv: () => csv(state, result),
      reset: () => restart(),
      cancel: () => {
        token++;
      },
      dispose() {
        token++;
        active = false;
        state = result = simulated = null;
      },
    });
  }
  S.IntakeSession = Object.freeze({
    create,
    request,
    parse,
    snapshot,
    compute,
    alternative,
    compile,
    grams,
    limits,
    modes,
  });
})(globalThis.HWMStudio);
