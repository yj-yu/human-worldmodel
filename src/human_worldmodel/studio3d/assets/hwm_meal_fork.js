/* Two initial states × two continuations. See tools/evidence/DELAY.md.
 * The organ solver consumes schedule copies only. Neither measurements
 * nor outputs of a recurrent model can change body parameters. */
(function (S) {
  'use strict';
  const W = S.MealWorld,
    L = S.WorldRollout,
    R = S.Rollout,
    D = S.Delay;
  const { past, step, horizon } = R,
    span = past * step;
  const fail = (code) => {
    throw new RangeError(code);
  };
  const controls = S.CgmHistory;
  const models = Object.freeze({ original: R, delay: D, ...controls.engines });
  const names = Object.freeze(Object.keys(models));
  const refs = Object.freeze({
    original: 'delay',
    delay: 'original',
    last: 'original',
    masked: 'last',
    spaced: 'recent',
    recent: 'spaced',
  });
  function reference(name, other = 'auto') {
    if (!names.includes(name) || (other !== 'auto' && !names.includes(other))) fail('model');
    return other === 'auto' || other === name ? refs[name] : other;
  }
  function download(name) {
    if (!names.includes(name)) fail('model');
    if (name === 'original') return S.RolloutData.model;
    if (name === 'delay') return S.DelayData.model;
    if (name === 'masked')
      return {
        ...S.RolloutData.model,
        version: 'hwm-paired-gru-masked/1',
        baseline_sha256: S.RolloutData.model.source_fit_sha256,
        glucose_bins: controls.bins(name),
        mask: S.HistoryData.models.last.mask,
        usage:
          'Diagnostic only. Full history training. Hide all glucose before bin 23 at evaluation. No clinical or causal use.',
      };
    return S.HistoryData.models[name];
  }
  function readings(prefix, name) {
    if (!names.includes(name)) fail('model');
    const kept = controls.bins(name);
    return prefix.series.map(([g, p], i) => [kept && !kept.includes(i) ? null : g, p]);
  }
  const policies = Object.freeze(['F', 'T', 'H', 'M', 'A']);
  const scopes = Object.freeze(['meals', 'all']);
  const cellIds = ['A', 'B'];
  function start(pair) {
    const meals = pair.lanes[0].body.events.filter((e) => e.kind === 'meal');
    const first = meals.length ? Math.min(...meals.map((e) => e.at)) : 0;
    return Math.min(pair.n - span, pair.at ?? first);
  }
  // An action already underway (including sleep before minute zero) stays
  // with its initiating world. The solver validates the combined schedule.
  function join(pair, origin, i, j, scope) {
    if (!scopes.includes(scope) || ![i, j].every((k) => k === 0 || k === 1)) fail('branch');
    const a = pair.lanes[i].draft,
      b = pair.lanes[j].draft;
    if (i === j) return W.lane(a.events, a.assumptions);
    const future = (e) => e.at >= origin && e.kind !== 'sleep' && (scope === 'all' || e.kind === 'meal');
    const events = [],
      assumptions = [];
    for (const [n, draft] of [a, b].entries())
      draft.events.forEach((e, k) => {
        if (future(e) === (n === 1)) {
          events.push(e);
          assumptions.push(draft.assumptions[k]);
        }
      });
    return W.lane(events, assumptions);
  }
  // Respect missing fat or protein as a missing dose for the entire bin.
  // Hiding meals conceals their onsets too. Late large doses truncate only
  // the part of a forecast where that input would actually have been visible.
  function timeline(events, origin) {
    const log = L.actions(events, origin),
      missing = [],
      drinks = [];
    for (const e of events) {
      if (e.kind !== 'meal' || e.at < origin - span || e.at >= origin + horizon * step) continue;
      const index = Math.floor((e.at - origin) / step),
        offset = step * index;
      if (!W.isSolid(e)) drinks.push(offset);
      const unavailable = e.items ? S.Foods.total(e.items).missing : [];
      if (['fat', 'protein'].some((k) => e[k] == null || unavailable.includes(k))) {
        const bin = index < 0 ? log.past[past + index] : log.future[index];
        bin.dose_known = false;
        missing.push(offset);
      }
    }
    return { ...log, missing, drinks };
  }
  function cutoff(log, mode) {
    const used = (offset) => offset < 0 || mode === 'F' || mode === 'M';
    const visible = (offset) => offset < 0 || !['H', 'A'].includes(mode);
    const caps = log.clipped.filter((o) => used(o.offset)),
      drinks = log.drinks.filter(visible);
    const offset = Math.min(...caps.map((x) => x.offset), ...drinks);
    return { steps: Math.min(horizon, Math.max(0, offset / step)), offset, caps, drinks };
  }
  // Three user-defined end-of-bin levels. This optional thought experiment
  // uses fully synthetic readings. No interpolation of imported missing data.
  const anchors = Object.freeze([0, past - 7, past - 1]);
  function interpolate(points) {
    if (!Array.isArray(points) || points.length !== anchors.length) fail('anchors');
    for (const v of points) {
      if (!Array.isArray(v) || v.length !== 2 || !Number.isFinite(v[0]) || !Number.isFinite(v[1])) fail('bounds');
    }
    return L.checked(
      Array.from({ length: past }, (_, i) => {
        if (anchors.includes(i)) return points[anchors.indexOf(i)].slice();
        const k = i < anchors[1] ? 0 : 1;
        const f = (i - anchors[k]) / (anchors[k + 1] - anchors[k]);
        return points[k].map((v, j) => v + (points[k + 1][j] - v) * f);
      }),
    );
  }
  function history(lane, origin, readings) {
    const external = readings != null;
    const synthetic = external && !Array.isArray(readings);
    const source = synthetic ? 'manual' : external ? 'local_csv' : 'simulation';
    const series = synthetic
      ? interpolate(readings.knots)
      : external
        ? L.checked(readings)
        : L.simulated({ ...lane.body, data: lane.ledger.data }, origin);
    let outside = false;
    if (!external) {
      try {
        L.checked(series);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        outside = true;
      }
    }
    const log = timeline(lane.draft.events, origin),
      clock = (lane.body.start + origin) % 1440;
    const held = external ? 0 : Math.max(0, span - origin);
    const states = {};
    if (!outside && cutoff(log, 'H').steps) {
      for (const [key, m] of Object.entries(models)) states[key] = m.prime(clock, series, log.past);
    }
    return { series, external, source, held, log, clock, states, outside, last: series.at(-1) };
  }
  function cell(pair, origin, i, j, scope, mode, source) {
    let draft;
    try {
      draft = join(pair, origin, i, j, scope);
    } catch (e) {
      if (!(e instanceof RangeError) || !['count', 'overlap'].includes(e.message)) throw e;
      return { error: e.message, steps: 0 };
    }
    const log = timeline(draft.events, origin);
    const limit = cutoff(log, mode),
      steps = source.outside ? 0 : limit.steps;
    const predictions = {};
    if (steps) {
      const future = log.future.slice(0, steps);
      for (const [key, m] of Object.entries(models)) {
        if (!source.states[key]) fail('history');
        predictions[key] = m.forecast(source.states[key], future, mode);
      }
    }
    return { draft, log, limit, steps, predictions };
  }
  function compare(pair, origin = start(pair), { inputs = [null, null], mode = 'F', scope = 'meals' } = {}) {
    if (!Number.isInteger(origin) || origin < 0 || origin + span > pair.n) fail('time');
    if (!policies.includes(mode) || !scopes.includes(scope)) fail('policy');
    if (!Array.isArray(inputs) || inputs.length !== 2) fail('input');
    const rows = pair.lanes.map((lane, i) => {
      const prefix = history(lane, origin, inputs[i]);
      const plans = [0, 1].map((j) => cell(pair, origin, i, j, scope, mode, prefix));
      return { prefix, plans };
    });
    return { rows, origin, scope, mode };
  }
  function preview(pair, result, i) {
    const plans = result.rows[i].plans;
    if (plans.some((p) => p.error)) return null;
    // Only schedules cross this boundary, never CSV history or model output.
    return W.compare(
      { start: pair.start, n: pair.n, person: pair.lanes[i].body.person },
      plans[0].draft,
      plans[1].draft,
    );
  }
  function value(plan, model, at, k) {
    if (!names.includes(model) || ![0, 1].includes(k)) fail('channel');
    if (!Number.isInteger(at) || at < 1 || at > horizon) fail('horizon');
    return at <= plan.steps ? plan.predictions[model].values[at - 1][k] : null;
  }
  const difference = (a, b) => (a == null || b == null ? null : b - a);
  function matrix(result, model, at, k) {
    const rows = result.rows.map(({ plans, prefix }) => {
      const [a, b] = plans.map((p) => value(p, model, at, k)),
        last = prefix.last[k];
      return { a, b, gap: difference(a, b), change: [difference(last, a), difference(last, b)] };
    });
    const [a, b] = rows.map((r) => r.change);
    return {
      rows,
      direct: difference(a[0], b[1]),
      swapped: difference(a[1], b[0]),
      shared: rows.every((r) => r.gap != null) ? (rows[0].gap + rows[1].gap) / 2 : null,
    };
  }
  function directions(result, model, k) {
    const gaps = S.DelayData.test.minutes.map((at) => matrix(result, model, at / step, k).rows.map((r) => r.gap));
    if (gaps.flat().includes(null)) return null;
    const means = [0, 1].map((i) => gaps.reduce((a, row) => a + row[i], 0) / gaps.length);
    return means.map((v) => (Math.abs(v) <= 1e-8 ? 0 : Math.sign(v))).reduce((a, b) => a * b);
  }

  // Only derived forecasts, model version, relative time and support flags.
  // Empty numeric cells mean withheld. No log, local clock, raw sample or ID.
  function csv(result, selected = 'delay', other = 'auto') {
    const comparison = reference(selected, other);
    const versions = [comparison, selected].map((k) => [k, download(k).version]);
    const rows = [
      [
        'history',
        'continuation',
        'source',
        'held_minutes',
        'switch',
        'policy',
        'model',
        'horizon_min',
        'glucose_mg_dl',
        'pulse_bpm',
        'status',
      ],
    ];
    for (const [i, { prefix, plans }] of result.rows.entries()) {
      for (const [j, plan] of plans.entries()) {
        for (const [name, version] of versions) {
          for (let at = 1; at <= horizon; at++) {
            const status =
              plan.error ||
              (prefix.outside
                ? 'history_outside'
                : at <= plan.steps
                  ? 'ok'
                  : plan.limit.drinks.includes(plan.limit.offset)
                    ? 'drink'
                    : 'dose');
            const y = [0, 1].map((k) => value(plan, name, at, k)?.toFixed(6) ?? '');
            rows.push([
              cellIds[i],
              cellIds[j],
              prefix.source,
              prefix.held,
              result.scope,
              result.mode,
              version,
              at * step,
              ...y,
              status,
            ]);
          }
        }
      }
    }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.MealFork = Object.freeze({
    start,
    names,
    reference,
    download,
    readings,
    compare,
    preview,
    matrix,
    value,
    directions,
    anchors,
    interpolate,
    csv,
    step,
    horizon,
    span,
    scopes,
    policies,
  });
})(globalThis.HWMStudio);
