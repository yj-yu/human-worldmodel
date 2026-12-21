/* A lab has a private history and a future plan. A change is committed
 * only if both branches have usable past pulse readings. Imported rows,
 * local edits and the simulation itself never write back to each other. */
(function (S) {
  'use strict';
  const M = S.WristModel,
    W = S.WristWorld,
    { bins } = M;
  const modes = Object.freeze(['skin', 'plan', 'food', 'gap', 'glucose', 'clock', 'future']);
  function check(ok, key) {
    if (!ok) throw new RangeError(key);
  }
  function scaledPlan(events, at, factor) {
    check(Number.isInteger(factor) && factor >= 0 && factor <= 200, 'portion');
    const out = [];
    for (const e of events) {
      if (e.kind !== 'meal' || e.at < at || e.at >= at + 60) out.push(e);
      else if (factor > 0)
        out.push({
          ...e,
          amount: e.amount * (factor / 100),
          fat: (e.fat ?? 0) * (factor / 100),
          protein: (e.protein ?? 0) * (factor / 100),
        });
    }
    return out;
  }
  function evaluate(predict, s, at) {
    check(modes.includes(s.mode), 'comparison');
    const log = W.diary(s.events, at);
    if (s.mode === 'clock') return S.MealClock.mix(predict, s, log);
    if (s.mode === 'future') return S.MealClock.future(predict, s, log);
    if (s.mode !== 'plan') {
      const result = W.compare(predict, s.history, log, s.policy, s.mode);
      return { ...result, policy: result.a.chosen, log, other: log };
    }
    const policy = M.policy({ ...s.policy, diary: true });
    const other = W.diary(scaledPlan(s.events, at, s.portion), at);
    const a = predict(s.history, log.items, policy),
      b = predict(s.history, other.items, policy);
    check(a.count[1] && b.count[1], 'pulse');
    return {
      log,
      other,
      a,
      b,
      policy,
      mode: s.mode,
      identical: a.values.every((r, i) => r.every((x, j) => x === b.values[i][j])),
    };
  }
  function create(run, at, predict, analyze) {
    let now,
      token = 0,
      active = true;
    const bounds = W.history(run, at);
    const initial = () => ({
      history: bounds.values.map((x) => x.slice()),
      events: run.events.slice(),
      mode: 'skin',
      policy: M.policy(),
      source: 'simulation',
      held: bounds.held,
      portion: 0,
      against: 'shared',
      custom: 50,
      report: 'past',
      assumed: [false, false, true, true],
      edited: [false, false, false, false],
      notes: [],
      suggested: false,
    });
    // Reject stale imports and late language suggestions, including any
    // received after closing the lab. Never mutate the current state in place.
    function apply(change, expected) {
      if (!active || (expected != null && expected !== token)) return null;
      token++;
      const state = { ...now, ...change };
      const view = evaluate(predict, state, at);
      now = { ...state, clock: null, ...view };
      return now;
    }
    function configure(patch) {
      check(
        Object.keys(patch).every((k) => ['mode', 'policy', 'portion', 'against', 'custom', 'report'].includes(k)),
        'policy',
      );
      if (Object.hasOwn(patch, 'against')) check(S.MealClock.comparators.includes(patch.against), 'comparison');
      if (Object.hasOwn(patch, 'custom'))
        check(Number.isInteger(patch.custom) && patch.custom >= 0 && patch.custom <= 100, 'comparison');
      if (Object.hasOwn(patch, 'report')) check(S.MealClock.reports.includes(patch.report), 'comparison');
      if (Object.hasOwn(patch, 'portion')) scaledPlan([], at, patch.portion);
      const policy = M.policy({ ...now.policy, ...patch.policy });
      return apply({ ...patch, policy });
    }
    function edit(index, signal, value, fill = false) {
      check(
        Number.isInteger(index) &&
          index >= 0 &&
          index < bins &&
          Number.isInteger(signal) &&
          signal >= 0 &&
          signal < 4,
        'time',
      );
      check(value === null || M.valid(value, signal), 'bounds');
      const history = now.history.map((row, i) =>
        row.map((x, j) => (signal === j && (i === index || fill) ? value : x)),
      );
      const edited = now.edited.slice();
      edited[signal] = true;
      const assumed = now.assumed.slice();
      if (fill) assumed[signal] = value !== null;
      return apply({ history, edited, assumed });
    }
    function foodMode() {
      return now.mode === 'clock' || now.mode === 'future' ? now.mode : 'plan';
    }
    function shift(bin) {
      check(now.mode === 'clock' || now.mode === 'future', 'comparison');
      return apply({ events: S.MealClock.shift(now.events, at, bin) });
    }
    function meal(bin, grams) {
      const events = W.editMeal(now.events, at, bin, grams);
      return apply({ events, mode: foodMode(), policy: { ...now.policy, diary: true } });
    }
    async function load(file) {
      if (!active) return null;
      const id = ++token;
      check(file && file.size > 0 && file.size <= 8192, 'size');
      const raw = await file.text();
      if (!active || id !== token) return null;
      const history = W.parse(raw);
      // Unrelated simulator meal times and its placeholder skin values must
      // not leak into the user clock. Never widen the gap automatically.
      return apply(
        {
          ...initial(),
          // Keep a food comparison when every required bin is available.
          mode:
            history.every((r) => r[0] !== null && r[1] !== null) && ['clock', 'future'].includes(now.mode)
              ? now.mode
              : 'skin',
          source: 'csv',
          history,
          held: 0,
          assumed: Array(4).fill(false),
          events: [],
          policy: M.policy({ gap: 0, glucose: history.some((r) => r[0] !== null) }),
        },
        id,
      );
    }
    async function prompt(text) {
      if (!active) return null;
      const id = ++token;
      const result = await W.proposal(text, { ...run, events: now.events }, at, analyze);
      if (!active || id !== token) return null;
      const history = now.history.map((row) => row.map((v, j) => result.values[j] ?? v));
      const assumed = now.assumed.map((x, j) => result.values[j] !== null || x);
      const policy = { ...now.policy };
      if (result.values[0] !== null) policy.glucose = true;
      const base = { history, assumed, policy, notes: result.notes, suggested: !!result.suggested };
      if (!result.events) return apply(base, id);
      // Compare only the future meal amount. Use the disclosed CGM and
      // recent pulse whenever available. A missing reading remains missing.
      policy.gap = 0;
      policy.diary = true;
      policy.glucose = history.some((row) => row[0] !== null);
      return apply({ ...base, events: result.events, mode: foodMode(), portion: 0 }, id);
    }
    function csv() {
      if (now.mode === 'clock') return S.MealClock.csv(now);
      if (now.mode === 'future') {
        const label = now.report;
        return (
          W.csv(now)
            .trimEnd()
            .split('\r\n')
            .map((line, i) => {
              if (!i) return line + ',bin_diary,future_diary';
              const plan = i % 2 ? 'full' : label;
              const bin = plan === 'first15' ? (i <= 6 ? 'full' : 'empty') : plan;
              return line + ',' + bin + ',' + plan;
            })
            .join('\r\n') + '\r\n'
        );
      }
      const lines = W.csv(now).trimEnd().split('\r\n');
      return (
        lines
          .map(
            (line, i) =>
              line + ',' + (!i ? 'future_meal_percent' : now.mode === 'plan' && i % 2 === 0 ? now.portion : 100),
          )
          .join('\r\n') + '\r\n'
      );
    }
    apply(initial());
    return {
      state: () => now,
      reset: () => apply(initial()),
      configure,
      edit,
      meal,
      shift,
      load,
      prompt,
      csv,
      cancelPending() {
        token++;
      },
      dispose() {
        active = false;
        token++;
        now = null;
      },
    };
  }
  S.WristSession = Object.freeze({ create, modes, scaledPlan, evaluate });
})(globalThis.HWMStudio);
