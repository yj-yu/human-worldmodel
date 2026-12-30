/* Five-minute personal sensor forecasts. Same equations and packaged parameters
 * as learning/sensor_calibration.py. The checkpoint is global. All state and
 * the individual's reference exist for one call only. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    W = S.WorldRollout,
    model = S.CalibrationData;
  const { affine, recur, hidden } = S.PairedCell;
  const { center, scale, dose_scale_g: doses, dose_ceiling: cap } = S.RolloutData.model;
  const { step, past, horizon } = R;
  const day = 288,
    prior = 24;
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const limit = (v, x) => Math.max(-x, Math.min(x, v));
  const softplus = (x) => 0.03 + Math.max(x, 0) + Math.log1p(Math.exp(-Math.abs(x)));
  function reference(history) {
    check(Array.isArray(history) && history.length >= past && history.length <= day, 'history');
    W.checked(history.slice(-past));
    const count = [0, 0],
      sum = [0, 0],
      energy = [0, 0];
    for (const pair of history) {
      check(Array.isArray(pair) && pair.length === 2, 'pair');
      for (let k = 0; k < 2; k++) {
        const x = pair[k];
        if (x === null) continue;
        check(W.valid(x, k), 'bounds');
        count[k]++;
        sum[k] += x;
      }
    }
    const mean = sum.map((v, k) => v / count[k]);
    const level = mean.map((v, k) => center[k] + ((v - center[k]) * count[k]) / (count[k] + prior));
    for (const pair of history) {
      for (let k = 0; k < 2; k++) {
        if (pair[k] !== null) energy[k] += ((pair[k] - mean[k]) / scale[k]) ** 2;
      }
    }
    const size = energy.map(
      (v, k) =>
        scale[k] * Math.min(2, Math.max(0.45, Math.sqrt((v + prior * 0.75 ** 2) / (count[k] + prior)))),
    );
    return { center: level, scale: size, count };
  }

  function action(clock, bins, i) {
    if (bins == null) return R.encode(clock, {}, 'H');
    const row = bins[i];
    check(row && typeof row === 'object', 'action');
    const logged = R.encode(clock, row);
    if (logged[13])
      ['carb', 'fat', 'protein'].forEach((k, j) => {
        check(!(row[k] > cap * doses[j]), 'dose');
      });
    return logged;
  }
  // Each measured bin ends five minutes after its diary timestamp. No
  // decoder step can look at a later action or a future measurement.
  function design(history, clock, ref, before, after) {
    const z = history
      .slice(-past)
      .map((row) => row.map((v, k) => (v === null ? null : (v - ref.center[k]) / ref.scale[k])));
    const level = [0, 0],
      age = [past, past];
    return Array.from({ length: past + horizon }, (_, i) => {
      const a = action(clock + (i - past) * step, i < past ? before : after, i % past);
      const f = Array(14).fill(0);
      for (let k = 0; k < 2; k++) {
        const now = z[i]?.[k];
        if (now != null) {
          level[k] = now;
          age[k] = 0;
          f[k + 2] = 1;
          for (const [index, lag] of [
            [6, 1],
            [10, 3],
          ]) {
            const prev = z[i - lag]?.[k];
            if (prev != null) {
              f[index + k] = limit(now - prev, 4);
              f[index + 2 + k] = 1;
            }
          }
        } else age[k] = Math.min(past, age[k] + 1);
        f[k] = limit(level[k], 6);
        f[k + 4] = age[k] / past;
      }
      return a.concat(f.map(Math.fround));
    });
  }
  function forward(net, inputs) {
    let state = Array(hidden).fill(0);
    const out = [];
    for (const [i, x] of inputs.entries()) {
      state = recur(state, net, x);
      if (i >= past) {
        const y = affine(state, net['read.weight'], net['read.bias']);
        out.push(y.map((v, k) => (k < 2 ? v : softplus(v))));
      }
    }
    return out;
  }
  const blank = () =>
    Array.from({ length: past }, () => ({ meals_known: false, activity_known: false, sleep_known: false }));
  function predict(history, clock, { past: before = null, plan: after = null } = {}) {
    check(
      model.schema === 'hwm.sensor-calibration/1' &&
        model.recipe.hidden === hidden &&
        model.recipe.input_size === 30,
      'model',
    );
    check(Number.isInteger(clock) && clock >= 0 && clock < 1440, 'clock');
    for (const bins of [before, after])
      check(bins == null || (Array.isArray(bins) && bins.length === past), 'actions');
    const ref = reference(history);
    const mode = before == null ? (after == null ? 'blind' : 'future') : after == null ? 'past' : 'plan';
    const inputs = design(history, clock, ref, before, after);
    const values = model.net.map((net) => forward(net, inputs));
    const point = [],
      lower = [],
      upper = [];
    const factors = model.scales[mode].personal;
    const last = history.at(-1);
    for (let i = 0; i < horizon; i++) {
      const mean = (k) => values.reduce((t, curve) => t + curve[i][k], 0) / values.length;
      const mid = last.map((v, k) => v + ref.scale[k] * mean(k));
      point.push(mid);
      lower.push(mid.map((v, k) => v - ref.scale[k] * mean(k + 2) * factors[i][k]));
      upper.push(mid.map((v, k) => v + ref.scale[k] * mean(k + 4) * factors[i][k]));
    }
    return { point, lower, upper, reference: ref, mode };
  }
  // Run the original ensemble with exactly the same availability masks.
  function compare(history, clock, options = {}) {
    const result = predict(history, clock, options);
    const state = R.prime(clock, history.slice(-past), options.past ?? blank());
    const baseline = R.forecast(state, options.plan ?? blank()).values;
    return { ...result, baseline };
  }
  S.CalibratedSensors = Object.freeze({ predict, compare, reference, step, past, horizon, day });
})(globalThis.HWMStudio);
