/* Paired five-minute transition. One state, independent futures. No DOM,
 * storage, network, wall time or future physiology. Matches rollout_model.py.
 * Training weights and attribution live in hwm_rollout_data.js. */
(function (S) {
  'use strict';
  const { model } = S.RolloutData;
  const {
    center,
    scale,
    hidden,
    net,
    bin_minutes: step,
    history_bins: past,
    future_bins: horizon,
    dose_scale_g: dose,
    dose_ceiling: cap,
  } = model;
  const modes = ['F', 'H', 'T', 'M', 'A'];
  const movement = ['walk', 'run', 'cycle', 'strength', 'other', 'sleep'];
  const intake = ['carb', 'fat', 'protein'];
  const keys = new Set([
    'meal',
    ...intake,
    ...movement,
    'meals_known',
    'dose_known',
    'activity_known',
    'sleep_known',
  ]);
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const period = (m) => ((m % 1440) + 1440) % 1440;
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  function affine(v, w, b) {
    return w.map((row, j) => {
      let y = b[j];
      for (let k = 0; k < row.length; k++) y += row[k] * v[k];
      return y;
    });
  }
  function recur(h, weights, x) {
    const a = affine(x, weights['state.weight_ih_l0'], weights['state.bias_ih_l0']);
    const b = affine(h, weights['state.weight_hh_l0'], weights['state.bias_hh_l0']);
    return h.map((value, i) => {
      const j = i + hidden,
        k = j + hidden;
      const r = sigmoid(a[i] + b[i]),
        z = sigmoid(a[j] + b[j]);
      return z * value + (1 - z) * Math.tanh(a[k] + r * b[k]);
    });
  }
  function begin(clock) {
    check(Number.isInteger(clock), 'clock');
    return { clock: period(clock), h: net.map(() => Array(hidden).fill(0)), level: [0, 0], age: [past, past] };
  }
  // Physical inputs. A null log and a known log with no entries have
  // different encodings. Suppress both the missing values and their flags.
  function encode(clock, bin = {}, mode = 'F') {
    check(modes.includes(mode), 'policy');
    check(Number.isInteger(clock), 'clock');
    check(
      bin && typeof bin === 'object' && !Array.isArray(bin) && Object.keys(bin).every((k) => keys.has(k)),
      'action',
    );
    const number = (k, max = Infinity) => {
      const value = Object.hasOwn(bin, k) ? bin[k] : 0;
      check(Number.isFinite(value) && value >= 0 && value <= max, 'action');
      return value;
    };
    const flag = (k, absent) => {
      const v = Object.hasOwn(bin, k) ? bin[k] : absent;
      check(typeof v === 'boolean' || v === 1 || v === 0, 'flag');
      return !!v;
    };
    const meal = flag('meal', false),
      grams = intake.map((k) => number(k));
    check(meal || !grams.some(Boolean), 'dose');
    const m = !['H', 'A'].includes(mode) && flag('meals_known', true);
    const d = m && mode !== 'T' && flag('dose_known', true);
    const motion = !['H', 'M'].includes(mode);
    const a = motion && flag('activity_known', true),
      s = motion && flag('sleep_known', true);
    const theta = (2 * Math.PI * period(clock)) / 1440;
    return [
      Math.sin(theta),
      Math.cos(theta),
      Number(m && meal),
      ...grams.map((v, i) => (d ? Math.min(cap, v / dose[i]) : 0)),
      ...movement.map((k) => number(k, 1) * Number(k === 'sleep' ? s : a)),
      +m,
      +d,
      +a,
      +s,
    ];
  }
  // At a measured step update state only. The estimate for that same
  // interval must have been generated from a separate unmeasured step.
  function transition(state, bin = {}, reading = [null, null], mode = 'F') {
    check(Array.isArray(reading) && reading.length === 2, 'reading');
    const level = state.level.slice(),
      age = state.age.map((v) => Math.min(past, v + 1)),
      fresh = [0, 0];
    for (let i = 0; i < 2; i++) {
      const r = reading[i];
      if (r === null) continue;
      check(Number.isFinite(r) && r > 0 && r <= 1000, 'reading');
      level[i] = (r - center[i]) / scale[i];
      age[i] = 0;
      fresh[i] = 1;
    }
    const x = [...encode(state.clock, bin, mode), ...level, ...fresh, ...age.map((v) => v / past)];
    const h = net.map((w, i) => recur(state.h[i], w, x));
    const next = { h, age, level, clock: period(state.clock + step) };
    if (fresh.some(Boolean)) return { state: next, estimate: null };
    const y = net.map((w, i) => affine(h[i], w['read.weight'], w['read.bias']));
    const estimate = level.map(
      (v, j) => center[j] + scale[j] * (v + y.reduce((acc, row) => acc + row[j], 0) / y.length),
    );
    return { state: next, estimate };
  }
  // clock is the forecast origin. Bin -1 ends there. Blank values remain
  // missing until a finite measurement replaces them.
  function prime(clock, readings, bins = Array.from({ length: past }, () => ({}))) {
    check(
      Array.isArray(readings) && readings.length === past && Array.isArray(bins) && bins.length === past,
      'history',
    );
    let state = begin(clock - past * step);
    for (let i = 0; i < past; i++) {
      check(i in readings && i in bins, 'history');
      state = transition(state, bins[i], readings[i]).state;
    }
    return state;
  }
  function forecast(start, bins, mode = 'F') {
    check(Array.isArray(bins) && bins.length > 0 && bins.length <= horizon, 'horizon');
    let state = start;
    const values = Array.from(bins, (b) => {
      const out = transition(state, b, [null, null], mode);
      state = out.state;
      return out.estimate;
    });
    return { values, state };
  }
  // Shared PyTorch-compatible 32-unit cell. No mutable model state.
  S.PairedCell = Object.freeze({ affine, recur, hidden });
  S.Rollout = Object.freeze({
    begin,
    encode,
    transition,
    prime,
    forecast,
    modes: Object.freeze(modes),
    step,
    past,
    horizon,
  });
})(globalThis.HWMStudio);
