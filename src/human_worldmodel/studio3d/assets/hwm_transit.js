/* Independent minute steps for the 75 g drink experiment.
 * The 12 pools here are distributed delays. They are not organ masses.
 * Experimental fits never write into the whole-body glucose solver.
 * See tools/evidence/TRANSIT_PROTOCOL.md and TRANSIT.md. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {});
  const rates = [4 / 25, 4 / 72, 4 / 130];
  const sum = (a) => a.reduce((v, x) => v + x, 0);
  const finite = (x) => Number.isFinite(x) && x >= 0;
  // d=(1,b,e). Every value uses only events before the test drink.
  function history(carbs, watts) {
    if (
      !carbs ||
      !watts ||
      carbs.length !== watts.length ||
      !Number.isInteger(carbs.length) ||
      carbs.length > 1440
    )
      throw new RangeError('history');
    let b = 0,
      e = 0;
    for (let i = 0; i < carbs.length; i++) {
      if (!finite(carbs[i]) || !finite(watts[i])) throw new RangeError('exposure');
      b = b * Math.exp(-1 / 180) + carbs[i] / 25;
      e = e * Math.exp(-1 / 60) + watts[i] / 6000;
    }
    return [1, b, e];
  }
  function parameters(theta, d, scale = 1) {
    if (
      ![6, 14].includes(theta?.length) ||
      !theta.every(Number.isFinite) ||
      d?.length !== 3 ||
      d[0] !== 1 ||
      !d.every(finite) ||
      !finite(scale) ||
      !scale
    )
      throw new RangeError('model');
    const w = (theta.length - 2) / 4;
    const linear = (i) => sum(theta.slice(i * w, (i + 1) * w).map((v, j) => v * d[j]));
    const logits = [linear(0), 0, linear(1)],
      largest = Math.max(...logits);
    const temp = logits.map((v) => Math.exp(v - largest));
    const weights = temp.map((x) => x / sum(temp));
    const fraction = scale / (1 + 0.25 * Math.exp(-theta.at(-2)));
    const volume = 1.88 * Math.exp(theta.at(-1)) * scale;
    const k = 0.03 * Math.exp(linear(2)),
      h = 0.018 * Math.exp(linear(3));
    if (
      ![...weights, fraction, volume, k, h].every(finite) ||
      fraction > 1 ||
      !volume ||
      !fraction ||
      k >= 1 ||
      h >= 1
    )
      throw new RangeError('model range');
    return { weights, fraction, volume, k, h };
  }
  function initial() {
    return { pools: new Float64Array(12), glucose: 0, delay: 0, consumed: 0, appeared: 0, unassigned: 0 };
  }
  function outflow(state) {
    return rates.reduce((total, p, i) => total + p * state.pools[4 * i + 3], 0);
  }
  function advance(model, state, grams) {
    if (!finite(grams)) throw new RangeError('intake');
    const { k, h, weights, fraction, volume } = model;
    const { pools, glucose, delay } = state;
    const next = new Float64Array(12);
    for (let c = 0; c < 3; c++) {
      let feed = weights[c] * grams;
      for (let j = 4 * c; j < 4 * c + 4; j++) {
        const flow = pools[j] * rates[c];
        next[j] = pools[j] - flow + feed;
        feed = flow;
      }
    }
    const total = outflow(state),
      r = total * fraction;
    return {
      pools: next,
      glucose: glucose + (1000 * r) / (76 * volume) - k * glucose - h * delay,
      delay: delay + (glucose - delay) / 25,
      consumed: state.consumed + grams,
      appeared: state.appeared + r,
      unassigned: state.unassigned + (total - r),
    };
  }
  const windowMinutes = 120;
  function predict(theta, d, scale = 1) {
    const model = parameters(theta, d, scale);
    let s = initial();
    const result = { model };
    for (const k of ['rate', 'glucose', 'inTransit', 'consumed', 'appeared', 'unassigned'])
      result[k] = new Float64Array(windowMinutes + 1);
    let error = 0;
    for (let t = 0; t <= windowMinutes; t++) {
      result.rate[t] = model.fraction * outflow(s);
      result.inTransit[t] = sum(s.pools);
      for (const k of ['glucose', 'consumed', 'appeared', 'unassigned']) result[k][t] = s[k];
      error = Math.max(error, Math.abs(s.consumed - s.appeared - s.unassigned - result.inTransit[t]));
      if (t < windowMinutes) s = advance(model, s, t < 5 ? 15 : 0);
    }
    if (!(error < 1e-9) || !result.glucose.every(Number.isFinite)) throw new RangeError('conservation');
    return { ...result, error };
  }
  S.Transit = Object.freeze({ initial, advance, history, parameters, predict, windowMinutes });
})(globalThis);
