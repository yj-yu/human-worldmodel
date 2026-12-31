/* A forecast vintage is never backfilled with later observations.
 * Group replay contains means of leave-one-person-out predictions.
 * Local mode computes new predictions with population weights. */
(function (S) {
  'use strict';
  const M = S.EffortResponse,
    E = S.EarlyResponse,
    D = S.EffortData,
    A = S.EarlyData;
  const start = -120,
    end = 120;
  const groups = Object.freeze([
    '11-13',
    '13-14',
    '14-12',
    '1-3',
    '5-4',
    '6-7',
    '7-6',
    '8-9',
    '15-16',
    '19-20',
  ]);
  const own = (o, k) => Object.hasOwn(o, k);
  const check = (ok, key = 'input') => {
    if (!ok) throw new RangeError('effort-' + key);
  };
  const first = Object.freeze([
    'lag',
    'ridge',
    'network',
    'scalar',
    'instant',
    'last',
    'mean',
    'target',
    'masked',
  ]);
  const early = Object.freeze(['emg', 'motion', 'fusion', 'shared']);
  const minute = Object.freeze(['pulse', 'joint', 'shift', 'repeat']);
  const hidden = (k) => 'blind' + k[0].toUpperCase() + k.slice(1);
  const repeat = (row, n = 4) => Array.from({ length: n }, () => row.slice());
  const means = (box) => Object.fromEntries(Object.entries(box).map(([k, v]) => [k, v.mean]));
  const bounds = Object.freeze(
    [
      [10, 10000],
      [10, 12500],
      [1, 300],
      [2, 100],
      [20, 260],
    ].map(Object.freeze),
  );
  function validate(rows) {
    check(
      Array.isArray(rows) &&
        rows.every(
          (row) =>
            Array.isArray(row) &&
            row.every((v, j) => Number.isFinite(v) && v >= bounds[j]?.[0] && v <= bounds[j]?.[1]),
        ),
      'range',
    );
    for (const row of rows) check(row.length === 5 && S.Gas.budget(row[2], row[3], row[0], row[1]), 'budget');
    return rows;
  }
  function freeze(x) {
    if (x && typeof x === 'object' && !Object.isFrozen(x)) {
      for (const v of Object.values(x)) freeze(v);
      Object.freeze(x);
    }
    return x;
  }
  freeze(D.replay);
  function group(key = groups[0]) {
    check(groups.includes(key), 'group');
    const r = D.replay[key],
      e = A.replay[key];
    const { before, after, history } = r;
    const state = {
      before,
      after,
      history,
      first: means(r.first),
      flags: {},
      observed: r.observed.slice(0, 2),
      outcome: r.observed,
      revised: means(r.revised),
    };
    const sensor = { issued: means(e.forecasts), emg: e.emg, motion: e.motion, trace: e.trace, flags: {} };
    return freeze({ key, state, sensor, locked: true });
  }
  function local(before, after, history = repeat(D.fit.actions[before] ?? [])) {
    const state = M.issue(validate(history), before, after);
    return freeze({ key: null, locked: false, state, sensor: E.forecast(state) });
  }
  function sense(run, { emg, motion }) {
    check(
      !run.locked &&
        !run.state.observed &&
        !run.state.outcome &&
        !run.sensor.emg &&
        !run.sensor.motion &&
        (emg || motion),
      'sealed',
    );
    return freeze({
      ...run,
      sensor: E.forecast(run.state, { emg: emg && E.ratios(emg, 8), motion: motion && E.ratios(motion, 4) }),
    });
  }
  function advance(run, readings) {
    check(!run.locked, 'locked');
    if (Array.isArray(readings) && readings.every(Number.isFinite)) {
      check(
        readings.every((v) => v >= bounds[4][0] && v <= bounds[4][1]),
        'range',
      );
    } else validate(readings);
    return freeze({ ...run, state: M.advance(run.state, readings) });
  }
  function finish(run, readings) {
    check(!run.locked && run.state.observed, 'locked');
    return freeze({ ...run, state: M.reveal(run.state, validate(readings)) });
  }
  function signals(sensor, seconds) {
    const n = Math.max(0, Math.min(15, Math.floor(seconds)));
    const available = n === 15;
    const trace = sensor.trace?.slice(0, n) ?? [];
    return {
      n,
      trace,
      emg: available ? sensor.emg : null,
      motion: available ? sensor.motion : null,
      heat: available ? sensor.emg : (trace.at(-1) ?? null),
    };
  }
  function snapshot(run, seconds, options = {}) {
    check(Number.isFinite(seconds) && seconds >= start && seconds <= end, 'time');
    const { state, sensor, locked, key } = run;
    const { history, before, after } = state;
    const initial = options.initial ?? 'lag',
      update = options.update ?? 'off',
      input = options.input ?? 'off';
    const blind = !!options.blind;
    check(
      first.includes(initial) &&
        (early.includes(input) || input === 'off') &&
        (minute.includes(update) || update === 'off'),
      'method',
    );
    const completed = Math.max(0, Math.floor(seconds / 30));
    const observed = (state.outcome ?? state.observed ?? []).slice(0, completed);
    const measures = signals(sensor, seconds);
    const models = {};
    const add = (rule, when, data, source, flag = 0) => {
      if (!data || seconds < when) return;
      const offset = 4 - data.length;
      const mae = locked ? source()[rule].mae.slice(0, Math.max(0, completed - offset)) : null;
      models[rule] = { rule, when, offset, data, mae, flag };
    };
    if (!blind) for (const k of first) add(k, 0, state.first[k], () => D.replay[key].first, state.flags[k]);
    for (const rule of ['ridge', ...early]) {
      if (rule === 'ridge' && !blind) continue;
      const k = blind ? hidden(rule) : rule;
      add(k, rule === 'ridge' ? 0 : 15, sensor.issued[k], () => A.replay[key].forecasts, sensor.flags[k]);
    }
    // Minute feedback includes the commanded action. Never offer it in
    // an unknown-command comparison, even after pulse is revealed.
    if (!blind)
      for (const k of minute) add(k, 60, state.revised?.[k], () => D.replay[key].revised, state.flags[k]);
    const base = models[blind ? 'blindRidge' : initial];
    const readout = models[blind ? hidden(input) : input];
    const active = models[update] ?? readout ?? base;
    const reference =
      active !== base
        ? active === readout
          ? models[blind ? 'blindRidge' : 'ridge']
          : models[active.rule === 'shift' ? 'lag' : 'ridge']
        : blind
          ? null
          : models[initial === 'lag' ? 'network' : 'lag'];
    const current = (i) => {
      if (i < 0) return history[4 + i];
      return active?.data[i - active.offset] ?? base?.data[i - base.offset] ?? M.avg(history);
    };
    const i = Math.min(3, Math.floor(seconds / 30));
    const rates = current(i);
    // Integrate the displayed bin rates. The unknown-action model has
    // no first-minute prediction. Its animation coasts at the past mean.
    const integral = [0, 0, 0, 0, 0],
      sum = [0, 0, 0, 0, 0];
    for (let k = -4; k <= i; k++) {
      const dt = Math.min(30, seconds - k * 30) / 60;
      current(k).forEach((v, j) => {
        integral[j] += v * dt;
        if (k >= 0) sum[j] += v * dt;
      });
    }
    const { flow, playable, air } = vitals(rates, integral);
    return {
      flow,
      playable,
      key,
      locked,
      before,
      after,
      seconds,
      history,
      measures,
      observed,
      completed,
      models,
      base,
      active,
      reference,
      blind,
      air,
      rates,
      index: i,
      sum: blind || seconds < 0 ? null : sum,
      rule: i < 0 ? 'history' : blind && i < 2 ? 'coast' : i >= active.offset ? active.rule : base.rule,
    };
  }
  function vitals(rates, integral) {
    const frac = (v) => v - Math.floor(v);
    const [oxygen, carbon, ventilation, breaths, hr] = rates;
    const air = {
      hr,
      breaths,
      ventilation,
      oxygen,
      carbon,
      tidal: (1000 * ventilation) / breaths,
      beat: frac(integral[4]),
      breath: frac(integral[3]),
      beats: integral[4],
      cycles: integral[3],
    };
    const flow = S.Gas.budget(ventilation, breaths, oxygen, carbon);
    const playable =
      !!flow &&
      air.tidal >= 50 &&
      air.tidal <= 6000 &&
      rates.every((v, j) => v >= bounds[j][0] && v <= bounds[j][1]);
    return { flow, playable, air };
  }
  function score(view, model, metric, since = 0) {
    check(Number.isInteger(metric) && metric >= 0 && metric <= 4);
    const errors = [];
    if (model) {
      model.data.forEach((row, i) => {
        if (model.offset + i < since) return;
        const target = view.observed[model.offset + i]?.[metric];
        if (target != null) errors.push(model.mae?.[i]?.[metric] ?? Math.abs(target - row[metric]));
      });
    }
    return { n: errors.length, mae: errors.length ? errors.reduce((s, x) => s + x) / errors.length : null };
  }
  function csv(view) {
    const { key, locked, before, after, seconds, models, observed, measures } = view;
    const list = [
      [
        'source',
        'n',
        'before',
        'after',
        'as_of_s',
        'kind',
        'issued_s',
        'rule',
        'start_s',
        'end_s',
        'signal',
        'unit',
        'value',
      ],
    ];
    const units = ['mL/min', 'mL/min', 'L/min', 'breaths/min', 'bpm'];
    const push = (kind, at, rule, s, t, k, u, v) => {
      if (v == null) return;
      list.push([
        locked ? 'participant_means' : 'local',
        locked ? D.replay[key].n : '',
        before,
        view.blind ? 'hidden' : after,
        seconds,
        kind,
        at,
        rule,
        s,
        t,
        k,
        u,
        +v.toFixed(8),
      ]);
    };
    const series = (kind, rows, offset, at = '', rule = '') =>
      rows.forEach((row, i) => {
        const s = 30 * (offset + i);
        row.forEach((v, j) => push(kind, at, rule, s, s + 30, D.fit.channels[j], units[j], v));
      });
    series('history', view.history, -4);
    series('observed', observed, 0);
    for (const m of Object.values(models)) {
      series('forecast', m.data, m.offset, m.when, m.rule);
      if (m.mae) series('participant_mae', m.mae, m.offset, m.when, m.rule);
    }
    const extra = (values, names, k, a, b) =>
      values?.forEach((v, j) => push(k, b, '', a, b, names[j], 'fold_vs_prior_minute', 2 ** v));
    measures.trace.forEach((row, i) => extra(row, A.fit.muscles, 'emg_trace', i, i + 1));
    extra(measures.emg, A.fit.muscles, 'emg', 0, 15);
    extra(measures.motion, A.fit.sites, 'acceleration_rms', 0, 15);
    return list.map((row) => row.join(',')).join('\n') + '\n';
  }
  S.EffortRun = Object.freeze({
    start,
    end,
    groups,
    first,
    early,
    minute,
    bounds,
    vitals,
    group,
    local,
    sense,
    advance,
    finish,
    snapshot,
    score,
    csv,
  });
})(globalThis.HWMStudio);
