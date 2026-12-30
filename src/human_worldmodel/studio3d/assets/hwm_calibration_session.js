/* Time-aligned local replay for the calibrated sensor model.
 * Never infer delivery from a measurement's position in the file. A value
 * can be used as an outcome after it arrives without revising an earlier issue. */
(function (S) {
  'use strict';
  const C = S.CalibratedSensors,
    R = S.SensorReplay,
    W = S.WorldRollout;
  const { step, day, past, horizon } = C;
  const cells = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const clock = (m) => ((m % 1440) + 1440) % 1440;
  const channels = [0, 1];
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const match =
      /^(?:ai\s*보정|센서\s*보정|실측\s*보정|개인\s*센서\s*보정|calibrate(?:\s+sensors)?|sensor\s+calibration)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        input.trim(),
      );
    return match ? { text: match[1] || '' } : null;
  }
  function read(raw) {
    return record(R.parse(raw), 'file');
  }
  function practice(run) {
    return record(W.practice(run), 'practice');
  }
  function record({ start, arrivals }, kind) {
    const values = new Map();
    for (const { end, received, pair } of arrivals) {
      if (!values.has(end)) values.set(end, [null, null]);
      const row = values.get(end);
      channels.forEach((k) => {
        if (pair[k] !== null) row[k] = { received, value: pair[k] };
      });
    }
    function at(end, through) {
      const row = values.get(end);
      return channels.map((k) => (row?.[k]?.received <= through ? row[k].value : null));
    }
    // Eligibility depends only on the two hours ending at this historical issue.
    function eligible(atMinute) {
      if (!Number.isInteger(atMinute) || atMinute % step || atMinute > 0 || atMinute - start < past * step)
        return false;
      if (!at(atMinute, atMinute).every(Number.isFinite)) return false;
      const hits = [0, 0];
      for (let i = 0; i < past; i++)
        at(atMinute - i * step, atMinute).forEach((v, k) => {
          if (v !== null) hits[k]++;
        });
      return hits[0] >= 18 && hits[1] >= 18;
    }
    function latest(through = 0) {
      check(Number.isInteger(through) && through <= 0, 'time');
      for (let t = step * Math.floor(through / step); t >= start + past * step; t -= step)
        if (eligible(t)) return t;
      return null;
    }
    function issue(now, minute) {
      check(Number.isInteger(now) && now >= 0 && now < 1440, 'clock');
      check(eligible(minute), 'coverage');
      const n = Math.min(day, (minute - start) / step);
      const history = cells(n, (i) => at(minute + (i + 1 - n) * step, minute));
      return { history, clock: clock(now + minute), at: minute, held: 0, kind };
    }
    function outcomes(minute) {
      check(eligible(minute), 'coverage');
      return cells(horizon, (i) => at(minute + (i + 1) * step, 0));
    }
    check(latest() !== null, 'coverage');
    // Materialize only delivered observations, relative to a selected cutoff.
    // The residual learner cannot inspect this recording's continuation.
    function prefix(through) {
      check(
        Number.isInteger(through) && through <= 0 && through % step === 0 && through - start >= past * step,
        'time',
      );
      return {
        start: start - through,
        arrivals: arrivals
          .filter((event) => event.received <= through)
          .map(({ end, received, pair }) => ({
            end: end - through,
            received: received - through,
            pair: pair.slice(),
          })),
      };
    }
    return Object.freeze({ start, latest, issue, outcomes, eligible, prefix });
  }
  function simulated(run, at) {
    check(Number.isInteger(at) && at >= 0 && at <= run.n, 'time');
    const n = Math.min(day, Math.max(past, Math.floor(at / step)));
    const history = W.simulated(run, at, n);
    return { history, clock: clock(run.start + at), at, held: Math.max(0, past * step - at), kind: 'sim' };
  }
  // Read the simulator's continuation only after the user asks to reveal it.
  function outcomes(run, at) {
    check(Number.isInteger(at) && at >= 0 && at <= run.n, 'time');
    return cells(horizon, (i) => {
      const end = at + (i + 1) * step;
      return end <= run.n ? W.simulated(run, end, 1)[0] : [null, null];
    });
  }
  function options(mode, log) {
    if (mode === 'blind') return {};
    check(log && ['past', 'plan', 'future', 'edit'].includes(mode), 'policy');
    const before = mode === 'plan' || mode === 'past',
      after = mode !== 'past';
    if (log.clipped.some((v) => (v.offset < 0 ? before : after))) throw new RangeError('dose');
    return { past: before ? log.past : null, plan: after ? log.future : null };
  }
  function compare(context, mode = 'blind', log = null, recent = false, arm = 'personal') {
    check(arm === 'personal' || arm === 'gru', 'model');
    // Never attach the simulator's behavior history to an imported recording.
    check(context.kind === 'sim' || !['past', 'plan'].includes(mode), 'policy');
    const opts = options(mode, log);
    const history = recent ? context.history.slice(-past) : context.history;
    const prediction = C.compare(history, context.clock, opts);
    let control = null;
    if (mode === 'edit') {
      const blank = C.compare(history, context.clock, { plan: cells(horizon, () => ({})) });
      control = arm === 'personal' ? blank.point : blank.baseline;
    }
    const outside = W.outsideChannels(prediction.point, prediction.baseline, ...(control ? [control] : []));
    if (arm === 'personal') return { ...prediction, arm, history, control, outside };
    const point = prediction.baseline;
    const widths = S.CalibrationData.scales[prediction.mode].gru;
    const edge = (sign) => point.map((pair, i) => pair.map((v, k) => v + sign * widths[i][k]));
    const recentRows = history.slice(-past);
    const signals = channels.map((k) => recentRows.map((pair) => pair[k]).filter((v) => v !== null));
    const reference = {
      center: signals.map((a) => a.reduce((x, y) => x + y, 0) / a.length),
      count: signals.map((a) => a.length),
    };
    return {
      arm,
      mode: prediction.mode,
      history: recentRows,
      point,
      baseline: prediction.point,
      lower: edge(-1),
      upper: edge(1),
      control,
      outside,
      reference,
    };
  }
  function edit(events) {
    check(Array.isArray(events) && events.length, 'action');
    check(
      events.every((e) => e.at >= 0 && e.at + (e.duration || 1) <= step * horizon && e.kind !== 'sleep'),
      'horizon',
    );
    const logged = W.actions(S.Dynamics.check(events), 0);
    check(!logged.ignored.length, 'action');
    options('edit', logged);
    return logged;
  }
  function numbers({ carb = 0, fat = 0, protein = 0, start = 0, duration = 0 }) {
    const row = [carb, fat, protein, start, duration];
    check(
      row.every((n) => Number.isInteger(n) && n >= 0) && start % step === 0 && duration % step === 0,
      'action',
    );
    check(start + duration <= step * horizon, 'horizon');
    check(carb <= 150 && fat <= 60 && protein <= 75, 'dose');
    check(carb || (!fat && !protein), 'action');
    const events = [];
    if (carb) events.push(S.Dynamics.makeEvent('meal', 0, { amount: carb, fat, protein }));
    if (duration) events.push(S.Dynamics.makeEvent('walk', start, { duration }));
    return edit(events);
  }

  function studyRow(minutes) {
    return {
      minutes,
      issues: 0,
      pairs: 0,
      channels: channels.map(() => ({ mae: 0, baseline: 0, last: 0, coverage: 0, width: 0 })),
    };
  }
  // At most 48 origins in the last day. Fix the models before revealing labels.
  // A label must exist for both channels to enter a paired comparison.
  function* evaluate(record, now, recent = false, arm = 'personal', local = null) {
    const result = [30, 60, 120].map(studyRow);
    const first = Math.max(-1440, Math.ceil((record.start + step * past) / 30) * 30);
    for (let at = first; at <= -30; at += 30) {
      if (record.eligible(at)) {
        const source = record.issue(now, at);
        const out = local
          ? { ...local.get(at), history: source.history }
          : compare(source, 'blind', null, recent, arm);
        check(out.point && out.baseline, 'coverage');
        const truth = record.outcomes(at);
        for (const row of result) {
          if (at + row.minutes > 0) continue;
          row.issues++;
          const j = row.minutes / step - 1;
          const y = truth[j];
          if (y.some((v) => v === null)) continue;
          row.pairs++;
          for (const k of channels) {
            const q = row.channels[k];
            q.mae += Math.abs(y[k] - out.point[j][k]);
            q.baseline += Math.abs(y[k] - out.baseline[j][k]);
            q.last += Math.abs(y[k] - out.history.at(-1)[k]);
            q.coverage += Number(y[k] >= out.lower[j][k] && y[k] <= out.upper[j][k]);
            q.width += out.upper[j][k] - out.lower[j][k];
          }
        }
      }
      yield 1 - (Math.abs(at) - 30) / Math.abs(first);
    }
    for (const row of result) {
      for (const q of row.channels) {
        for (const k of Object.keys(q)) q[k] = row.pairs ? q[k] / row.pairs : null;
      }
    }
    return result;
  }
  // No original readings, local dates, clock, meal text or file names.
  function csv(context, result) {
    const fields = [
      'lead_min',
      'source',
      'mode',
      'history_min',
      'held_min',
      'model',
      'comparison',
      'comparison_history_min',
      'tissue_tau_min',
    ];
    for (const unit of ['cgm_mg_dl', 'pulse_bpm']) {
      for (const key of ['point', 'lower90', 'upper90', 'comparison', 'empty_plan'])
        fields.push(unit + '_' + key);
    }
    const lines = result.point.map((pair, i) => {
      const line = [
        (i + 1) * step,
        context.tau ? 'sim_fluid' : context.kind,
        result.control ? 'edited_future' : result.mode,
        result.history.length * step,
        context.held,
        result.arm + (result.local ? '_adapt' : '_frozen'),
        (result.local ? result.arm : result.arm === 'personal' ? 'gru' : 'personal') + '_frozen',
        (result.local ? result.history.length : result.arm === 'gru' ? context.history.length : past) * step,
        context.tau ?? '',
      ];
      for (const k of channels) {
        for (const path of [result.point, result.lower, result.upper, result.baseline, result.control])
          line.push(path ? path[i][k].toFixed(4) : '');
      }
      return line.join(',');
    });
    return [fields.join(','), ...lines, ''].join('\r\n');
  }
  S.CalibrationSession = Object.freeze({
    request,
    read,
    practice,
    simulated,
    outcomes,
    compare,
    edit,
    numbers,
    evaluate,
    csv,
  });
})(globalThis.HWMStudio);
