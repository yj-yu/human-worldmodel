/* Shared transitions for the later paired-sensor GRUs. The original
 * rollout remains pinned for reproduction. Bin order and log masks come
 * from that implementation, including unknown and observed-empty logs. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    { step, past, horizon } = R;
  const sigmoid = (v) => 1 / (1 + Math.exp(-v));
  function dot(w, x, b) {
    for (let k = 0; k < w.length; k++) b += w[k] * x[k];
    return b;
  }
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
        z = gate(i + h.length),
        j = i + 2 * h.length;
      return z * old + (1 - z) * Math.tanh(input(j) + r * prior(j));
    });
  }
  function build(model, extension = null) {
    const { center, scale, hidden, net, version, baseline_sha256, glucose_bins: kept } = model;
    const base = S.RolloutData.model;
    if (
      baseline_sha256 !== base.source_fit_sha256 ||
      !version ||
      net.length !== base.net.length ||
      hidden !== base.hidden ||
      model.channels.length !== base.channels.length + (extension?.size || 0) ||
      base.channels.some((v, i) => model.channels[i] !== v)
    )
      throw new RangeError('paired model');
    if (
      kept &&
      (!Array.isArray(kept) ||
        kept.at(-1) !== past - 1 ||
        kept.some((v, i) => !Number.isInteger(v) || v < 0 || v >= past || (i > 0 && v <= kept[i - 1])))
    )
      throw new RangeError('glucose mask');
    function begin(clock) {
      return { ...R.begin(clock), version, ...extension?.start() };
    }
    // A bin containing a sensor update does not itself have a forecast.
    function transition(state, bin = {}, reading = [null, null], mode = 'F') {
      if (state.version !== version) throw new RangeError('different model');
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
      // Only measurements accepted in this bin may update optional sensor memory.
      const extra = extension?.advance(state, encoded, level, fresh);
      const features = extra?.features || [];
      const x = [...encoded, ...level, ...fresh, ...age.map((v) => v / past), ...features];
      const h = net.map((w, i) => update(w, state.h[i], x));
      const next = { ...extra?.state, version, h, level, age, clock: (state.clock + step) % 1440 };
      const estimate = fresh.some(Boolean)
        ? null
        : level.map((v, j) => {
            const sum = net.reduce((a, w, i) => a + dot(w['read.weight'][j], h[i], w['read.bias'][j]), 0);
            return center[j] + scale[j] * (v + sum / net.length);
          });
      return { state: next, estimate, features };
    }
    // Drop historical measurements before forward fill, age or freshness.
    // Missing or masked glucose never suppresses pulse in the same bin.
    function prime(clock, readings, bins = Array.from({ length: past }, () => ({}))) {
      if (!Array.isArray(readings) || readings.length !== past || !Array.isArray(bins) || bins.length !== past)
        throw new RangeError('history');
      let state = begin(clock - past * step);
      for (let i = 0; i < past; i++) {
        if (!Array.isArray(readings[i]) || readings[i].length !== 2 || bins[i] === undefined)
          throw new RangeError('history');
        const sample = kept && !kept.includes(i) ? [null, readings[i][1]] : readings[i];
        state = transition(state, bins[i], sample).state;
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
        if (extension) features.push(out.features);
        state = out.state;
      }
      return { values, features, state };
    }
    return Object.freeze({ begin, transition, prime, forecast, step, past, horizon, modes: R.modes });
  }
  S.SensorGRU = Object.freeze({ build });
})(globalThis.HWMStudio);
