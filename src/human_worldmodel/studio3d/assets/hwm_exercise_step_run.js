/* Conditioning a model locally never alters the day. A completed interval
 * from the world is an integral, not a future snapshot at the playhead. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    M = S.ExerciseStepModel;
  const modes = Object.freeze(['action', 'neural', 'blind', 'hold', 'mean']);
  const limits = Object.freeze(
    [
      [0.1, 6],
      [0.05, 7],
      [4, 200],
      [4, 90],
      [30, 240],
    ].map(Object.freeze),
  );
  const bins = [0, 1, 2, 3];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const frac = (v) => v - Math.floor(v);
  const between = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const watts = (v) => Number.isInteger(v) && between(v, 75, 190);
  const rpm = (v) => Number.isInteger(v) && between(v, 50, 110);
  const next = (w) => Math.min(190, w === 75 ? 100 : w + 30);
  const step = (from, to) => watts(from) && watts(to) && to >= from && to <= nextMax(from);
  function nextMax(from) {
    return Math.min(from + 30, 190);
  }
  function requireInput(b, key) {
    if (!b) throw new RangeError(key);
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const lead =
      /^(?:(?:운동|자전거|페달)\s*(?:부하\s*)?반응|부하\s*변화|(?:exercise|cycling|cycle|power)\s+(?:step|response|change))(?=$|\s|[:：])/iu;
    const raw = text.trim().normalize('NFKC');
    if (!lead.test(raw)) return null;
    const body = raw.replace(lead, '').trim().replace(/^:\s*/, '');
    if (!body) return {};
    const res =
      /^(\d{2,3})\s*(?:W(?:atts?)?|와트)\s*(?:(?:에서|→|->|to)\s*(\d{2,3})\s*(?:W(?:atts?)?|와트)(?:으?로)?|유지|hold)(?:\s*[,·]?\s*(?:at\s+)?(\d{2,3})\s*(?:rpm|회전))?$/iu.exec(
        body,
      );
    if (!res || !step(+res[1], +(res[2] ?? res[1])) || (res[3] && !rpm(+res[3]))) return { invalid: true };
    return { from: +res[1], to: +(res[2] ?? res[1]), rpm: +(res[3] ?? 75) };
  }
  function gas(row) {
    const [u, c, v, r] = row;
    return [u, c, v, r].every((x) => Number.isFinite(x) && x > 0)
      ? S.Gas.budget(v, r, u * 1000, c * 1000)
      : null;
  }
  function valid(row) {
    return (
      Array.isArray(row) &&
      row.length === 5 &&
      limits.every(([a, b], j) => between(row[j], a, b)) &&
      !!gas(row)
    );
  }

  function integrate(run, end) {
    requireInput(Number.isInteger(end) && end >= 2 && end <= run.n, 'minute');
    const clock = S.CardioClock.compile(run);
    const t = (end - 2) * 60;
    return bins.map((i) => {
      const v = clock.between(t + 30 * i, t + 30 * (i + 1));
      // The existing fixed respiratory exchange assumption. The underlying
      // world has no observed CO₂. Display this assumption explicitly.
      return [2 * v.oxygenL, 1.7 * v.oxygenL, 2 * v.airL, 2 * v.breathCount, 2 * v.beats];
    });
  }
  function generated(person = {}, from = 100, cadence = 75, ratio = 0.85) {
    requireInput(watts(from) && rpm(cadence) && between(ratio, 0.6, 1.4), 'load');
    const bout = (at, amount, duration) => D.makeEvent('ergometer', at, { amount, rpm: cadence, duration });
    const path = [bout(0, 75, 5)];
    if (from > 75) {
      for (const w of [100, 130, 160])
        if (w < from) path.push(bout(path.at(-1).at + path.at(-1).duration, w, 2));
      path.push(bout(path.at(-1).at + path.at(-1).duration, from, 2));
    }
    const minute = path.at(-1).at + path.at(-1).duration;
    const history = integrate(D.plan(person, path, minute), minute);
    for (const row of history) row[1] = ratio * row[0];
    return { kind: 'profile', from, rpm: cadence, ratio, history, minute, stages: path.map((e) => e.amount) };
  }

  function ride(run, minute, kind = 'day') {
    if (!run || !Number.isFinite(minute)) return null;
    const at = Math.floor(minute);
    let best = null;
    for (const e of run.events) {
      if (e.kind !== 'ergometer' || e.duration < 2 || !watts(e.amount) || !rpm(e.rpm ?? 75)) continue;
      const end = clamp(at, e.at + 2, e.at + e.duration),
        diff = Math.abs(end - at);
      if (!best || diff < best.diff || (diff === best.diff && end < best.end)) best = { e, end, diff };
    }
    if (!best) return null;
    const { e, end } = best;
    return {
      kind,
      from: e.amount,
      rpm: e.rpm ?? 75,
      assumed: e.rpm === undefined,
      ratio: 0.85,
      minute: end,
      requested: at,
      clock: run.start + end,
      history: integrate(run, end),
    };
  }
  function custom(from, cadence, h) {
    requireInput(watts(from) && rpm(cadence), 'load');
    requireInput(Array.isArray(h) && h.length === 4 && bins.every((i) => valid(h[i])), 'history');
    return { kind: 'manual', from, rpm: cadence, history: h.map((r) => r.slice()) };
  }
  function solve(source, to = next(source.from), observations = []) {
    const { from, history } = source;
    requireInput(step(from, to) && rpm(source.rpm), 'load');
    requireInput(history.length === 4 && bins.every((i) => valid(history[i])), 'history');
    requireInput(
      Array.isArray(observations) && observations.length <= 4 && Array.from(observations).every(valid),
      'observation',
    );
    const observed = observations.map((r) => r.slice());
    const path = [...bins.map(() => from), ...bins.map(() => to)];
    const base = path.map(() => from);
    const cases = {};
    for (const mode of [...modes, 'mechanical']) {
      cases[mode] = {
        ...M.replay(history, path, mode, observed),
        control: M.rollout(history, 4, mode, base),
      };
    }
    return { source, to, observed, cases, path };
  }

  // Reported means of individual predictions from held-out folds.
  // Advancing the reveal never fits a model to pooled observations.
  function trial(load = 130, revealed = 0, stage = false) {
    const group = S.ExerciseStepData.context.stages[load];
    requireInput(Number.isInteger(load) && !!group && [0, 2, 4].includes(revealed), 'trial');
    const { from, to, n, history, observed, scores } = group;
    const control = group[stage ? 'stage' : 'action'].map((row) => row.slice());
    const update = group[stage ? 'updated_stage' : 'updated'];
    const initial = control.map((row) => row.slice());
    const series = revealed ? control.slice(0, 2).concat(update.map((row) => row.slice())) : initial;
    const read = observed.slice(0, revealed).map((row) => row.slice());
    const errors = read.map((r, i) => series[i].map((v, j) => v - r[j]));
    return {
      source: {
        kind: 'trial',
        history: history.map((row) => row.slice()),
        from,
        n,
        rpm: 75,
        assumed: true,
        stage,
      },
      observed: read,
      to,
      scores: revealed === 4 ? scores : null,
      cases: { action: { series, initial, control, errors, completed: read.length } },
      path: [...bins.map(() => from), ...bins.map(() => to)],
    };
  }

  // Draw a C¹ transition from preceding mean to new mean with zero
  // change in integrated area. Shorten the lead-in for a steep drop so
  // the small compensating lobe stays positive. No following bin used.
  function smooth(old, now, u) {
    if (old === now || u >= 1) return [now, u * now];
    const a = Math.min(0.25, (0.45 * now) / Math.max(old, now));
    const d = old - now;
    if (u < a) {
      const x = u / a;
      return [now + d * (1 - x) ** 2 * (1 + 2 * x), now * u + d * a * (x - x ** 3 + 0.5 * x ** 4)];
    }
    const v = (u - a) / (1 - a),
      tau = Math.PI * 2;
    return [
      now - ((d * a) / (1 - a)) * Math.sin(Math.PI * v) ** 2,
      now * u + 0.5 * d * a * (1 - v + Math.sin(tau * v) / tau),
    ];
  }
  // The geometry uses a smooth display clock. Numbers, plots, errors and
  // downloads always refer to the instrument bins. Seeking is stateless.
  function play(result, mode, arm = 'B') {
    requireInput(modes.includes(mode) && ['A', 'B', 'initial'].includes(arm), 'mode');
    const { source, observed } = result,
      branch = result.cases[mode];
    requireInput(!!branch, 'mode');
    const comparison = arm === 'A';
    const means =
      arm === 'initial'
        ? branch.initial
        : comparison
          ? branch.control
          : branch.series.map((row, i) => observed[i] ?? row);
    const initial = source.history[3];
    const work = comparison && source.kind !== 'trial' ? source.from : result.to;
    const integral = [initial.map(() => 0)];
    for (const row of means) {
      const prev = integral.at(-1);
      integral.push(row.map((v, j) => prev[j] + v / 2));
    }
    function frame(seconds) {
      requireInput(between(seconds, 0, 120), 'seconds');
      const i = Math.min(3, Math.floor(seconds / 30)),
        u = seconds / 30 - i;
      const prior = means[i - 1] ?? initial,
        row = means[i];
      const status = arm === 'B' && i < observed.length ? 'observed' : 'forecast';
      const reading = {
        seconds,
        i,
        row,
        status,
        watts: work,
        rpm: source.rpm,
        kJ: (work * seconds) / 1000,
        torque: (work * 30) / (source.rpm * Math.PI),
        playable: false,
      };
      if (!valid(row) || !valid(prior)) return reading;
      const pairs = row.map((v, j) => smooth(prior[j], v, u));
      const rates = pairs.map((a) => a[0]),
        flow = gas(rates);
      if (!flow) return reading;
      const totals = pairs.map((a, j) => integral[i][j] + a[1] / 2);
      const cycle = totals[3],
        turn = (seconds * source.rpm) / 60;
      const depth = (1000 * rates[2]) / rates[3];
      const b = S.Lung.breath(rates[3], depth);
      const air = {
        ...S.Lung.sample(b, cycle),
        cycle,
        phase: frac(cycle),
        beat: totals[4],
        crank: 100 * frac(turn),
        seconds,
        depth,
        period: b.seconds,
      };
      return { ...reading, playable: true, air, totals, flow, rates, extended: depth > 3000 };
    }
    return { means, frame, work };
  }

  function csv(result) {
    requireInput(['profile', 'manual', 'day', 'meal'].includes(result.source.kind), 'aggregate');
    const fields = ['vo2_L_min', 'vco2_L_min', 've_L_min', 'breaths_min', 'pulse_bpm'];
    const lines = [['source', 'arm', 'model', 'kind', 'start_s', 'end_s', 'W', 'rpm', ...fields].join(',')];
    const { source, observed, cases, to } = result;
    const write = (arm, mode, key, w, rows, offset = 0) =>
      rows.forEach((row, i) => {
        const s = 30 * i + offset;
        lines.push(
          [
            source.kind,
            arm,
            mode,
            key,
            s,
            s + 30,
            w,
            source.rpm,
            ...fields.map((_, j) => (Number.isFinite(row[j]) ? row[j].toFixed(8) : '')),
          ].join(','),
        );
      });
    write('AB', '', 'history', source.from, source.history, -120);
    for (const [mode, data] of Object.entries(cases)) {
      write('A', mode, 'initial', source.from, data.control);
      write('B', mode, 'initial', to, data.initial);
      if (observed.length) {
        write('B', mode, 'updated', to, data.series);
        write('B', mode, 'forecast_minus_input', to, data.errors);
      }
    }
    write('B', '', 'input', to, observed);
    return lines.join('\r\n') + '\r\n';
  }

  S.ExerciseStepRun = Object.freeze({
    modes,
    limits,
    watts,
    rpm,
    next,
    nextMax,
    step,
    request,
    gas,
    valid,
    integrate,
    generated,
    ride,
    custom,
    solve,
    trial,
    play,
    csv,
  });
})(globalThis.HWMStudio);
