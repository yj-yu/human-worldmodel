/* A rolling track has a separate issue clock and outcome clock.
 * Never use invisible targets or future commands for a forecast, a
 * simulated beat or a what-if branch. Units match EffortRun. */
(function (S) {
  'use strict';
  const { deep, check } = S.EffortMath,
    R = S.EffortRun,
    M = S.RollingEffort,
    D = S.RollingData;
  const pairs = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v, k)]));
  const cache = new Map();
  function pack({ key = null, n = null, source, frames }) {
    check(frames.length > 0 && frames.length <= 16, 'clock-length');
    const start = frames[0].issued - 15,
      end = frames.at(-1).issued + 105;
    check(start >= -120 && start <= 0 && start % 15 === 0 && end <= 225, 'clock-range');
    frames.forEach((record, i) => check(record.issued === start + (i + 1) * 15, 'clock-spacing'));
    return deep({ key, n, source, start, end, frames });
  }
  function group(key) {
    check(Object.hasOwn(D.replay, key), 'clock-group');
    if (!cache.has(key)) {
      const { n, frames } = D.replay[key];
      const list = frames.map(({ issued, history, ratios, forecasts, target }) => ({
        history,
        issued,
        emg: ratios.slice(0, 8),
        motion: ratios.slice(8),
        paths: pairs(forecasts, (v) => v.mean),
        errors: pairs(forecasts, (v) => v.mae),
        flags: {},
        target,
      }));
      cache.set(key, pack({ key, n, source: 'held', frames: list }));
    }
    return cache.get(key);
  }
  function personal(issued, history, signals, target = []) {
    const values = M.issue(history, signals);
    return deep({ issued, ...values, target: target.map((row) => row.slice()) });
  }
  function from(run) {
    if (run.locked) return group(run.key);
    const { state, sensor } = run;
    // The four known bins end at zero. Any second-minute entries are
    // withheld here until their end times in visible().
    return pack({ source: 'local', frames: [personal(15, state.history, sensor, state.outcome?.slice(2))] });
  }
  function visible(frame, now) {
    const { issued, emg, motion, history, paths, flags } = frame;
    const count = Math.max(0, Math.min(2, Math.floor((now - issued - 45) / 30)));
    const target = count ? frame.target.slice(0, count) : [];
    const errors = pairs(paths, (v, k) =>
      target.map((row, i) => {
        const mae = frame.errors?.[k]?.[i];
        return mae ?? row.map((x, j) => Math.abs(v[i][j] - x));
      }),
    );
    return { issued, emg, motion, history, paths, flags, target, errors };
  }
  function current(list, t, trial) {
    if (trial && t >= trial.issued && t < trial.issued + 15) return trial;
    return list.findLast((x) => x.issued <= t);
  }
  function lookup(list, t, rule, trial, seed) {
    // A modified reading affects only its two future target intervals.
    const active =
      trial && t >= trial.issued + 45 && t < trial.issued + 105
        ? trial
        : list.findLast((x) => t >= x.issued + 45 && t < x.issued + 105);
    if (active) {
      const i = t < active.issued + 75 ? 0 : 1;
      const method = Object.hasOwn(active.paths, rule) ? rule : 'history';
      return { rates: active.paths[method][i], rule: method, from: active.issued, branch: active === trial };
    }
    const previous = current(list, t, null);
    return { rates: previous?.history.at(-1) ?? seed, rule: 'prior', from: null, branch: false };
  }
  function lastMeasured(list, t, seed, start) {
    let rates = seed,
      from = start;
    // The two target windows can overlap those in earlier forecasts.
    // Use one reading per endpoint and advance only on a completed bin.
    for (const f of list) {
      if (f.issued > t) break;
      const end = f.issued - 15;
      if (end > from) {
        from = end;
        rates = f.history.at(-1);
      }
      for (let i = 0; i < f.target.length; i++) {
        const at = f.issued + 75 + 30 * i;
        if (at <= t && at > from) {
          from = at;
          rates = f.target[i];
        }
      }
    }
    return { rates, rule: 'recorded', from, branch: false };
  }
  function vitals(track, list, seconds, method, trial, measured) {
    const integral = [0, 0, 0, 0, 0],
      seed = track.frames[0].history.at(-1);
    const at = (t) =>
      measured
        ? lastMeasured(list, t, seed, track.start)
        : lookup(list, Math.min(t, track.end - 1e-6), method, trial, seed);
    for (let t = track.start; t < seconds; t += 15) {
      const dt = Math.min(15, seconds - t) / 60;
      const { rates } = at(t);
      for (let k = 0; k < 5; k++) integral[k] += dt * rates[k];
    }
    const row = at(seconds);
    return { ...row, ...R.vitals(row.rates, integral) };
  }
  function snapshot(track, seconds, { method = 'fusion', pin = null, trial = null, measured = false } = {}) {
    const { start, end, n, key, source } = track;
    check(
      M.methods.includes(method) && Number.isFinite(seconds) && seconds >= start && seconds <= end,
      'clock-step',
    );
    const list = [];
    for (const frame of track.frames) {
      if (frame.issued > seconds) break;
      list.push(visible(frame, seconds));
    }
    const latest = list.at(-1) ?? null;
    const focus = list.find((x) => x.issued === pin) ?? latest;
    const test = trial && trial.issued <= seconds ? trial : null;
    if (test)
      check(
        list.some((x) => x.issued === test.issued && x.history === test.anchor),
        'clock-trial',
      );
    const active = focus && Object.hasOwn(focus.paths, method) ? method : 'history';
    const captured = current(list, seconds, measured ? null : test);
    const emg = captured?.emg ?? null,
      motion = captured?.motion ?? null;
    // A sensor value is a 15 s summary. Do not keep reusing it during
    // the unobserved follow-up after the last available measurement.
    const fresh = captured && seconds < captured.issued + 15;
    const measures = {
      heat: fresh ? emg : null,
      emg: fresh ? emg : null,
      motion: fresh ? motion : null,
      trace: [],
    };
    const item = test && test.issued === focus?.issued ? test : null;
    return {
      start,
      end,
      seconds,
      n,
      key,
      source,
      method: active,
      requested: method,
      list,
      focus,
      latest,
      trial: item,
      edited: test,
      measures,
      measured,
      ...vitals(track, list, seconds, method, test, measured),
    };
  }
  function experiment(frame, emg, motion) {
    check(!!frame, 'clock-missing');
    const typical = M.issue(frame.history, frame);
    const changed = M.issue(frame.history, { emg, motion });
    return deep({ ...changed, issued: frame.issued, anchor: frame.history, typical });
  }
  function csv(v) {
    const rows = [
      [
        'source',
        'contributors',
        'as_of_s',
        'issued_s',
        'start_s',
        'end_s',
        'kind',
        'method',
        'quantity',
        'unit',
        'value',
      ],
    ];
    const names = D.fit.channels,
      units = ['mL/min', 'mL/min', 'L/min', 'breaths/min', 'bpm'];
    for (const f of v.list) {
      const at = f.issued;
      function add(kind, key, time, signal, unit, value, width = 30) {
        if (value == null) return;
        rows.push([
          v.source,
          v.n ?? '',
          v.seconds,
          at,
          time,
          time + width,
          kind,
          key,
          signal,
          unit,
          +value.toFixed(8),
        ]);
      }
      function append(arr, kind, key, offset = 45) {
        arr.forEach((row, i) =>
          row.forEach((x, j) => add(kind, key, at + offset + 30 * i, names[j], units[j], x)),
        );
      }
      function sensors(x, tag) {
        for (const [k, labels] of [
          ['emg', D.fit.muscles],
          ['motion', D.fit.sites],
        ]) {
          x[k]?.forEach((value, j) =>
            add(tag, k, at - 15, labels[j], 'fold_vs_prior_minute', 2 ** value, 15),
          );
        }
      }
      append(f.history, 'input', 'past', -135);
      sensors(f, 'signal');
      for (const [rule, data] of Object.entries(f.paths)) {
        append(data, 'forecast', rule);
        append(f.errors[rule], v.source === 'held' ? 'participant_mae' : 'absolute_error', rule);
      }
      append(f.target, 'observed', '');
      if (v.edited?.issued === at) {
        sensors(v.edited, 'modified');
        for (const [tag, branch] of [
          ['population', v.edited.typical],
          ['modified_forecast', v.edited],
        ]) {
          for (const [rule, data] of Object.entries(branch.paths)) append(data, tag, rule);
        }
      }
    }
    return rows.map((x) => x.join(',')).join('\n') + '\n';
  }
  S.RollingRun = deep({ group, from, snapshot, experiment, csv });
})(globalThis.HWMStudio);
