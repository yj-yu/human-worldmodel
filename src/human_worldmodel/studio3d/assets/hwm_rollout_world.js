/* Map world minutes to the physical inputs of the trained GRUs.
 * The only path from the mechanistic solution is the *past* synthetic
 * paired history. For external histories no value from run.data is read. */
(function (S) {
  'use strict';
  const R = S.Rollout;
  const { step, past, horizon } = R;
  const header = 'offset_min,glucose_mg_dl,pulse_bpm';
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const valid = (x, i) => Number.isFinite(x) && x >= (i ? 35 : 40) && x <= (i ? 220 : 400);
  const cells = (length, f) => Array.from({ length }, (_, i) => f(i));
  function checked(rows) {
    check(Array.isArray(rows) && rows.length === past, 'rows');
    const count = [0, 0];
    const copy = cells(past, (i) => {
      const pair = rows[i];
      check(Array.isArray(pair) && pair.length === 2, 'pair');
      return cells(2, (k) => {
        const value = pair[k];
        if (value === null) return null;
        check(valid(value, k), 'bounds');
        count[k]++;
        return value;
      });
    });
    check(count.every((k) => k >= 18) && copy.at(-1).every(Number.isFinite), 'coverage');
    return copy;
  }
  function parse(raw) {
    check(typeof raw === 'string' && raw.length <= 8192, 'rows');
    const lines = raw.trim().split(/\r?\n/);
    check(lines.shift() === header, 'header');
    check(lines.length === past, 'rows');
    return checked(
      lines.map((line, i) => {
        const fields = line.split(',').map((s) => s.trim());
        check(fields.length === 3 && fields.shift() === String((i - past) * step), 'offset');
        return fields.map((s) => {
          if (s === '') return null;
          check(/^\d+(?:\.\d+)?$/.test(s), 'bounds');
          return Number(s);
        });
      }),
    );
  }
  function template() {
    return [header, ...cells(past, (i) => String((i - past) * step) + ',,')].join('\r\n') + '\r\n';
  }
  function simulated(run, at, length = past) {
    check(Number.isInteger(length) && length >= 1 && length <= 288, 'history');
    return cells(length, (i) =>
      ['glucose', 'hr'].map((name) => {
        const values = cells(step, (j) => {
          const minute = at + (i - length) * step + j;
          return minute < 0 ? run.person[name] : run.data[name][minute];
        });
        values.sort((a, b) => a - b);
        return values[Math.floor(step / 2)];
      }),
    );
  }
  const movement = {
    walk: 'walk',
    run: 'run',
    ergometer: 'cycle',
    cycle: 'cycle',
    lift: 'strength',
    wash: 'other',
    dishes: 'other',
    cook: 'other',
    sleep: 'sleep',
    asleep: 'sleep',
  };
  function actions(events, at, side = 'plan') {
    const start = at - past * step,
      end = at + horizon * step;
    const slices = cells(past + horizon, () => ({}));
    const ignored = new Set();
    let zeros = false;
    for (const e of events) {
      const a = e.kind === 'sleep' ? -60 * e.amount - (e.awake ?? 0) : e.at;
      const b = e.kind === 'sleep' ? -(e.awake ?? 0) : a + (e.duration || 1);
      if (a >= end || b <= start) continue;
      // Omission and missing-nutrient notices must obey the same diary mask.
      if (side === 'past' && a >= at) continue;
      if (side === 'future' && (e.kind === 'meal' ? a < at : b <= at)) continue;
      if (e.kind === 'meal') {
        // The recording encodes the entire dose at its timestamp.
        if (a < start) continue;
        const bin = slices[Math.floor((a - start) / step)];
        bin.meal = true;
        bin.carb = (bin.carb || 0) + e.amount;
        bin.fat = (bin.fat || 0) + (e.fat ?? 0);
        bin.protein = (bin.protein || 0) + (e.protein ?? 0);
        zeros ||= e.fat === undefined || e.protein === undefined;
        continue;
      }
      if (!Object.hasOwn(movement, e.kind)) {
        ignored.add(e.kind);
        continue;
      }
      const k = movement[e.kind];
      for (let i = Math.max(0, Math.floor((a - start) / step)); i < slices.length; i++) {
        const t = start + i * step;
        if (t >= b || (side === 'past' && t >= at)) break;
        if (side === 'future' && t < at) continue;
        const overlap = Math.min(b, t + step) - Math.max(a, t);
        if (overlap > 0) slices[i][k] = Math.min(1, (slices[i][k] || 0) + overlap / step);
      }
    }
    const { dose_ceiling, dose_scale_g } = S.RolloutData.model;
    const clipped = slices.flatMap((bin, i) =>
      ['carb', 'fat', 'protein'].flatMap((key, j) => {
        const limit = dose_scale_g[j] * dose_ceiling;
        return bin[key] > limit ? [{ offset: (i - past) * step, key, grams: bin[key], limit }] : [];
      }),
    );
    return { past: slices.slice(0, past), future: slices.slice(past), ignored: [...ignored], clipped, zeros };
  }
  function origin(run, at, readings) {
    check(Number.isInteger(at) && at >= 0 && at <= run.n, 'time');
    const external = readings != null,
      history = external ? checked(readings) : simulated(run, at);
    const clock = (run.start + at) % 1440;
    const log = actions(run.events, at);
    return {
      at,
      clock,
      external,
      history,
      held: external ? 0 : Math.max(0, past * step - at),
      log,
      outside: history.some((row) => row.some((v, j) => v !== null && !valid(v, j))),
      state: R.prime(clock, history, log.past),
    };
  }
  function fromRun(run, at, readings, mode = 'F') {
    const o = origin(run, at, readings);
    const { values, state: terminal } = R.forecast(o.state, o.log.future, mode);
    return { ...o, mode, values, terminal };
  }
  function compare(run, at, { readings, mode = 'H', changed } = {}) {
    const o = origin(run, at, readings);
    const right = changed ? actions(changed.events, at) : o.log;
    if (changed) {
      check(run.start === changed.start && changed.n >= at, 'history');
      check(
        right.past.every((v, i) => {
          const x = R.encode(0, v);
          return R.encode(0, o.log.past[i]).every((n, j) => n === x[j]);
        }),
        'history',
      );
    }
    const policy = changed ? 'F' : mode;
    const a = R.forecast(o.state, o.log.future, 'F').values;
    const b = R.forecast(o.state, right.future, policy).values;
    return { ...o, right, policy, a, b };
  }
  // Omitted inputs, defaults and dose limits must refer only to the
  // announced actions when the past diary is masked.
  function futureOnly(log, events, at, pastBins = []) {
    return {
      ...log,
      past: pastBins,
      ignored: log.ignored.filter((k) =>
        events.some((e) => e.kind === k && e.at + (e.duration || 1) > at && e.at < at + horizon * step),
      ),
      clipped: log.clipped.filter((item) => item.offset >= 0),
      zeros: events.some(
        (e) =>
          e.kind === 'meal' &&
          e.at >= at &&
          e.at < at + horizon * step &&
          (e.fat === undefined || e.protein === undefined),
      ),
    };
  }
  // A replay trains on unannounced futures and no past diary. The learned
  // change is identical across both branches, so it cannot invent a learned
  // effect of an intervention. Never replace a simulated organ state.
  function compareLearned(run, at, frame, { mode = 'H', changed } = {}) {
    check(frame?.at === 0 && frame.clock === (run.start + at) % 1440, 'clock');
    const p = compare(run, at, { readings: frame.history, mode, changed });
    const hidden = () => ({ meals_known: false, activity_known: false, sleep_known: false });
    const pastBins = cells(past, hidden);
    const state = R.prime(p.clock, p.history, pastBins);
    const reference = R.forecast(state, cells(horizon, hidden), 'H').values;
    const delta = reference.map((pair, i) =>
      pair.map((base, k) => {
        check(base === frame.fixed[i][k], 'anchor');
        const d = frame.linear[i][k] - base;
        check(Number.isFinite(d) && Math.abs(d) <= S.RolloutData.model.scale[k] + 1e-8, 'adjustment');
        return d;
      }),
    );
    const corrected = (bins, mask) => {
      const plain = R.forecast(state, bins, mask).values;
      return plain.map((pair, i) => pair.map((v, k) => v + delta[i][k]));
    };
    const log = futureOnly(p.log, run.events, at, pastBins),
      right = futureOnly(p.right, changed?.events || run.events, at, pastBins);
    return {
      ...p,
      state,
      log,
      right,
      delta,
      prior: frame.prior,
      a: corrected(log.future, 'F'),
      b: corrected(right.future, p.policy),
    };
  }
  // Recompute one day of the current world's actions for a local exercise.
  // Missing and out-of-domain readings are never clipped to look eligible.
  function practice(run) {
    const day = S.Dynamics.plan(run.person, run.events, 1440, run.start);
    return S.SensorReplay.sensorRows(
      cells(288, (i) => {
        const end = step * (i + 1) - 1440;
        const values = ['glucose', 'hr'].map((key, k) => {
          const v = cells(step, (j) => day.data[key][i * step + j]).sort((a, b) => a - b)[2];
          return valid(v, k) ? v : null;
        });
        return [end, end, ...values];
      }),
    );
  }
  function outsideChannels(...paths) {
    // Report extrapolation without clipping the predictions or their errors.
    return [0, 1].filter((k) => paths.some((branch) => branch?.some((row) => !valid(row[k], k))));
  }
  // This file excludes the input readings. Forecasts may still be sensitive.
  function csv(result) {
    const label = result.policy === 'F' ? 'changed' : result.policy;
    return (
      [
        'end_min,history_source,a_mode,b_mode,a_glucose_mg_dl,b_glucose_mg_dl,a_pulse_bpm,b_pulse_bpm',
        ...result.a.map(([g, p], i) =>
          [
            (i + 1) * step,
            result.delta ? 'local_linear' : result.external ? 'file' : 'simulated',
            'F',
            label,
            ...[g, result.b[i][0], p, result.b[i][1]].map((v) => v.toFixed(4)),
          ].join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  S.WorldRollout = Object.freeze({
    fromRun,
    actions,
    valid,
    checked,
    simulated,
    compare,
    compareLearned,
    futureOnly,
    practice,
    outsideChannels,
    parse,
    template,
    csv,
  });
})(globalThis.HWMStudio);
