/* A shared continuous state for arbitrary overlapping nutrient inputs.
 * The three parallel delay banks are features, not organs. Each receives
 * exactly the same grams. Never sum their amounts across banks.
 * External study and weights in tools/evidence/INTAKE.md. */
(function (S) {
  'use strict';
  const { fit } = S.IntakeData;
  const scale = Object.freeze([...fit.scale_grams]);
  const delays = Object.freeze([...fit.peak_min]);
  const weights = Object.freeze([...fit.readout]);
  const peak = Math.exp(2) / 2;
  function check(ok, key) {
    if (!ok) throw new RangeError(key);
  }
  function vector(n) {
    return Array(n).fill(0);
  }
  function validHistory(h) {
    return (
      Array.isArray(h) &&
      h.length === 24 &&
      [...h].every((v) => v === null || (Number.isFinite(v) && v >= 40 && v <= 400)) &&
      h.filter(Number.isFinite).length >= 18 &&
      Number.isFinite(h[23])
    );
  }
  function summary(history, minute) {
    check(validHistory(history) && Number.isFinite(minute), 'history');
    const avg = (xs) => {
      const q = xs.filter(Number.isFinite);
      return q.reduce((s, x) => s + x, 0) / q.length;
    };
    const recent = avg(history.slice(-3)),
      earlier = avg(history.slice(0, -3));
    const theta = (Math.PI * (minute % 1440)) / 720;
    return [
      1,
      (history[23] - 110) / 25,
      (history[23] - recent) / 10,
      (recent - earlier) / 25,
      Math.sin(theta),
      Math.cos(theta),
    ];
  }
  function normalize(actions) {
    check(Array.isArray(actions) && actions.length <= 500, 'actions');
    return [...actions]
      .map((action) => {
        check(action && typeof action === 'object', 'actions');
        const { at, minutes, grams } = action;
        check(
          Number.isFinite(at) &&
            at >= 0 &&
            Number.isFinite(minutes) &&
            minutes >= 0 &&
            Number.isFinite(at + minutes) &&
            (!minutes || at + minutes > at),
          'interval',
        );
        check(
          Array.isArray(grams) && grams.length === 3 && [...grams].every((x) => Number.isFinite(x) && x >= 0),
          'grams',
        );
        return { at, minutes, grams: grams.slice() };
      })
      .sort((a, b) => a.at - b.at);
  }
  function total(actions) {
    return scale.map((_, j) => actions.reduce((s, a) => s + a.grams[j], 0));
  }
  function alternatives(inputs, kind) {
    const actions = normalize(inputs);
    if (!actions.length || kind === 'timed') return actions;
    const { at } = actions[0],
      grams = total(actions);
    switch (kind) {
      case 'first':
        return actions.filter((a) => a.at === at);
      case 'none':
        return [];
      case 'merged':
        return [{ at, minutes: 15, grams }];
      case 'spread': {
        const end = Math.max(...actions.map((a) => a.at + a.minutes));
        return [{ at, minutes: end - at, grams }];
      }
      case 'midpoint':
        return actions
          .map((a) => ({ at: a.at + a.minutes / 2, minutes: 0, grams: a.grams }))
          .sort((a, b) => a.at - b.at);
      case 'fixed':
        return actions.map((a) => ({ ...a, minutes: 15 }));
      default:
        throw new RangeError('comparison');
    }
  }
  // P(n,x) for the first four positive integer shapes. Sum the right tail
  // for small x so sub-minute integration does not subtract two near-ones.
  function flow(dt, delay) {
    const k = 2 / delay,
      a = dt * k,
      q = Math.exp(-a);
    const e = [];
    if (a < 0.75) {
      let v = q,
        tail = 0;
      for (let j = 1; j <= 4; j++) {
        v *= a / j;
        e.push(v);
      }
      for (let j = 5; j <= 23; j++) {
        v *= a / j;
        tail += v;
      }
      for (let j = 3; j >= 0; j--) {
        tail += e[j];
        e[j] = tail;
      }
    } else {
      let term = q,
        sum = q;
      for (let j = 1; j <= 4; j++) {
        e.push(1 - sum);
        term *= a / j;
        sum += term;
      }
    }
    return { a, k, q, e };
  }
  function empty() {
    return { delivered: vector(3), banks: delays.map(() => ({ x: vector(9), out: vector(3) })) };
  }
  function step(memory, dt, u) {
    const { delivered, banks } = memory;
    for (let j = 0; j < 3; j++) delivered[j] += dt * u[j];
    for (let i = 0; i < 3; i++) {
      const { x, out } = banks[i];
      const { a, k, q, e } = flow(dt, delays[i]);
      for (let j = 0; j < 3; j++) {
        const first = x[j],
          second = x[3 + j],
          last = x[6 + j],
          rate = u[j] / k;
        out[j] += first * e[2] + second * e[1] + last * e[0] + u[j] * dt * e[2] - 3 * rate * e[3];
        x[j] = q * first + rate * e[0];
        x[3 + j] = q * (second + a * first) + rate * e[1];
        x[6 + j] = q * (last + a * second + 0.5 * a * a * first) + rate * e[2];
      }
    }
  }
  function read(memory, cov, initial, t, w, design) {
    const slow = -Math.expm1(-t / 60),
      fast = (t / 15) * Math.exp(1 - t / 15);
    let drift = 0;
    for (let j = 0; j < 6; j++) drift += 25 * cov[j] * (slow * w[j] + fast * w[6 + j]);
    // Export the same state used by the live readout when learning locally.
    const features = design ? [...cov.map((q) => q * slow), ...cov.map((q) => q * fast)] : null;
    const byNutrient = vector(3);
    for (const [i, { x, out }] of memory.banks.entries()) {
      for (let j = 0; j < 3; j++) {
        const accounted = x[j] + x[3 + j] + x[6 + j] + out[j];
        check(Math.abs(accounted - memory.delivered[j]) < 1e-8, 'balance');
        if (features) features.push((peak * x[6 + j]) / scale[j]);
        byNutrient[j] += (25 * peak * x[6 + j] * w[12 + 3 * i + j]) / scale[j];
      }
    }
    const value = initial + drift + byNutrient.reduce((a, b) => a + b, 0);
    check(Number.isFinite(value), 'response');
    return { t, value, drift, byNutrient, grams: memory.delivered.slice(), ...(features ? { features } : {}) };
  }

  // Only boundaries and observed history enter an issued path. Future sensor
  // readings can be introduced later as a separately labeled revision.
  function run(history, minute, actions, { stepMin = 5, horizon = 120, w = weights, design = false } = {}) {
    check(Array.isArray(w) && w.length === 21 && [...w].every(Number.isFinite), 'weights');
    check(
      Number.isInteger(stepMin) &&
        stepMin > 0 &&
        Number.isInteger(horizon) &&
        horizon > 0 &&
        horizon <= 120 &&
        !(horizon % stepMin),
      'clock',
    );
    const cov = summary(history, minute);
    const items = normalize(actions);
    const boundaries = new Set();
    for (let t = 0; t <= horizon; t += stepMin) boundaries.add(t);
    for (const a of items) {
      if (a.at <= horizon) boundaries.add(a.at);
      if (a.at + a.minutes <= horizon) boundaries.add(a.at + a.minutes);
    }
    const state = empty(),
      rows = [];
    let last = 0;
    for (const t of [...boundaries].sort((a, b) => a - b)) {
      if (t > last) {
        const rate = vector(3);
        for (const a of items)
          if (a.at <= last && last < a.at + a.minutes) {
            for (let i = 0; i < 3; i++) rate[i] += a.grams[i] / a.minutes;
          }
        step(state, t - last, rate);
      }
      for (const a of items)
        if (a.at === t && !a.minutes) {
          for (let i = 0; i < 3; i++) {
            state.delivered[i] += a.grams[i];
            for (const bank of state.banks) bank.x[i] += a.grams[i];
          }
        }
      if (t % stepMin === 0) rows.push(read(state, cov, history[23], t, w, design));
      last = t;
    }
    return rows;
  }
  function revision(first, logged, u, observed) {
    check(
      Number.isInteger(u) && u >= 0 && u <= 120 && Number.isFinite(observed) && observed >= 40 && observed <= 400,
      'reading',
    );
    const before = first.find((r) => r.t === u);
    check(
      before &&
        first.length === logged.length &&
        first.every((r, i) => logged[i].t === r.t && (r.t > u || Math.abs(r.value - logged[i].value) < 1e-9)),
      'past',
    );
    const residual = observed - before.value;
    return first.map((r, j) => {
      const shift = r.t > u ? residual * Math.exp(-(r.t - u) / 30) : 0;
      return {
        t: r.t,
        first: r.value,
        logged: logged[j].value,
        shift,
        revised_first: r.value + shift,
        revised_logged: logged[j].value + shift,
      };
    });
  }
  S.IntakeModel = Object.freeze({ run, revision, validHistory, total, alternatives, weights });
})(globalThis.HWMStudio);
