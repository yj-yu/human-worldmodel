/* A two-hour, two-sensor GRU with ongoing intake. See DELAY_PROTOCOL.md.
 * The pinned original in hwm_rollout.js stays reproducible. Reuse its
 * action masks and initial hidden shapes. Never convert these features to mass. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    F = S.FoodFilter;
  const { center, scale, hidden, net, filter, baseline_sha256 } = S.DelayData.model;
  const { step, past, horizon } = R;
  if (baseline_sha256 !== S.RolloutData.model.source_fit_sha256) throw new RangeError('paired model');
  const pulse = Array.from({ length: filter.minute_count }, (_, i) =>
    S.Dynamics.intakeRate({ kind: 'meal', at: 0 }, i, 1),
  );
  function begin(clock) {
    return { ...R.begin(clock), filter: F.frame('macros'), pending: [] };
  }
  // Pending entries store only drives already revealed at their bin starts.
  // A hidden future cannot cancel the unfinished portion of a historical pulse.
  function consume(state, encoded) {
    let current = state.filter;
    const pending = state.pending.slice(),
      drive = encoded.slice(2, 6);
    if (drive.some(Boolean)) pending.push({ at: current.minute, drive });
    for (let i = 0; i < step; i++) {
      const u = [0, 0, 0, 0];
      for (const meal of pending) {
        const weight = pulse[current.minute - meal.at];
        if (weight) for (let k = 0; k < 4; k++) u[k] += weight * meal.drive[k];
      }
      current = F.step(current, u);
    }
    return { filter: current, pending: pending.filter((e) => current.minute - e.at < pulse.length) };
  }
  function dot(w, x, b) {
    for (let k = 0; k < w.length; k++) b += w[k] * x[k];
    return b;
  }
  const sigmoid = (v) => 1 / (1 + Math.exp(-v));
  function update(w, h, x) {
    const wi = w['state.weight_ih_l0'],
      bi = w['state.bias_ih_l0'];
    const wh = w['state.weight_hh_l0'],
      bh = w['state.bias_hh_l0'];
    const input = (i) => dot(wi[i], x, bi[i]),
      prior = (i) => dot(wh[i], h, bh[i]);
    const gate = (i) => sigmoid(input(i) + prior(i));
    return h.map((old, i) => {
      const r = gate(i),
        z = gate(i + hidden),
        j = i + 2 * hidden;
      return z * old + (1 - z) * Math.tanh(input(j) + r * prior(j));
    });
  }
  function transition(state, bin = {}, reading = [null, null], mode = 'F') {
    if (!Array.isArray(reading) || reading.length !== 2) throw new RangeError('reading');
    const age = state.age.map((n) => Math.min(past, n + 1)),
      level = state.level.slice(),
      fresh = [0, 0];
    for (let j = 0; j < 2; j++) {
      const v = reading[j];
      if (v === null) continue;
      if (!Number.isFinite(v) || v <= 0 || v > 1000) throw new RangeError('reading');
      level[j] = (v - center[j]) / scale[j];
      fresh[j] = 1;
      age[j] = 0;
    }
    const encoded = R.encode(state.clock, bin, mode);
    const eating = consume(state, encoded),
      features = F.basis(eating.filter);
    const x = [...encoded, ...level, ...fresh, ...age.map((v) => v / past), ...features];
    const h = net.map((w, i) => update(w, state.h[i], x));
    const next = { ...eating, h, level, age, clock: (state.clock + step) % 1440 };
    const estimate = fresh.some(Boolean)
      ? null
      : level.map((v, j) => {
          const sum = net.reduce((a, w, i) => a + dot(w['read.weight'][j], h[i], w['read.bias'][j]), 0);
          return center[j] + scale[j] * (v + sum / net.length);
        });
    return { state: next, estimate, features };
  }
  function prime(clock, readings, bins = Array.from({ length: past }, () => ({}))) {
    if (!Array.isArray(readings) || readings.length !== past || !Array.isArray(bins) || bins.length !== past)
      throw new RangeError('history');
    let state = begin(clock - past * step);
    for (let i = 0; i < past; i++) {
      if (!Array.isArray(readings[i]) || bins[i] === undefined) throw new RangeError('history');
      state = transition(state, bins[i], readings[i]).state;
    }
    return state;
  }
  function forecast(state, bins, mode = 'F') {
    if (!Array.isArray(bins) || bins.length < 1 || bins.length > horizon) throw new RangeError('horizon');
    const values = [],
      features = [];
    for (const b of bins) {
      if (b === undefined) throw new RangeError('bin');
      const out = transition(state, b, [null, null], mode);
      values.push(out.estimate);
      features.push(out.features);
      state = out.state;
    }
    return { values, features, state };
  }
  S.Delay = Object.freeze({ begin, transition, prime, forecast, step, past, horizon, modes: R.modes });
})(globalThis.HWMStudio);
