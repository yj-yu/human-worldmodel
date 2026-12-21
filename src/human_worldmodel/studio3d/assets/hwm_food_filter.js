/* A causal response filter for changes in interstitial glucose.
 * Delayed signals are regression features. They carry no organ mass.
 * See tools/evidence/FOOD_TRANSFER_PROTOCOL.md. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {});
  const dimensions = Object.freeze({ total: 1, available: 1, macros: 4, label: 5, index: 1 });
  const decays = [20, 50, 105].map((peak) => {
    const k = 2 / peak;
    return [k, Math.exp(-k)];
  });
  const normal = Math.exp(2) / 2;

  function dim(kind) {
    if (typeof kind !== 'string' || !Object.hasOwn(dimensions, kind)) throw new RangeError('food filter');
    return dimensions[kind];
  }
  function vector(v, size) {
    if (!Array.isArray(v) || v.length !== size) throw new RangeError('dimension');
    for (const n of v) if (!Number.isFinite(n)) throw new RangeError('non-finite signal');
    return v;
  }
  function field(n) {
    if (!Number.isFinite(n) || n < 0 || n > 10000) throw new RangeError('composition');
    return n;
  }
  function features(kind, meal) {
    dim(kind);
    const c = field(meal.amount);
    if (c <= 0) throw new RangeError('carbohydrate');
    if (kind === 'total') return [c / 50];
    const fiber = field(meal.fiber);
    if (c <= fiber) throw new RangeError('fiber');
    const dose = (c - fiber) / 50;
    if (kind === 'available') return [dose];
    // Glycemic index on the glucose=100 scale. Never substitute Dynamics.gi.
    if (kind === 'index') {
      const index = field(meal.index);
      if (index <= 0 || index > 100) throw new RangeError('population index');
      return [(dose * index) / 65];
    }
    const ratio = (v, h) => (dose * (field(v) - h * c)) / (v + h * c);
    const inputs = [dose, ratio(meal.fat, 0.2), ratio(meal.protein, 0.2), ratio(fiber, 0.2)];
    if (kind === 'label') {
      if (field(meal.sugars) + fiber > c + 1e-8) throw new RangeError('sugars');
      inputs.push(ratio(meal.sugars, 0.5));
    }
    return inputs;
  }
  function frame(kind) {
    return { kind, minute: 0, cells: new Array(dim(kind) * 9).fill(0) };
  }
  function checked(state) {
    if (!Number.isSafeInteger(state?.minute) || state.minute < 0) throw new RangeError('time');
    return vector(state.cells, dim(state.kind) * 9);
  }
  // Use only the input in the minute just consumed. The same state can
  // fork into any number of futures with independent input streams.
  function step(state, input) {
    const prior = checked(state);
    vector(input, dim(state.kind));
    const cells = [];
    for (const u of input) {
      for (const [k, q] of decays) {
        const i = cells.length,
          a = prior[i] + u,
          b = prior[i + 1];
        cells.push(q * a, q * (b + k * a), q * (prior[i + 2] + k * b + 0.5 * k * k * a));
      }
    }
    const next = { kind: state.kind, minute: state.minute + 1, cells };
    checked(next);
    return next;
  }
  function basis(state) {
    const cells = checked(state);
    return Array.from({ length: cells.length / 3 }, (_, j) => normal * cells[3 * j + 2]);
  }
  function predict(row, coefficients) {
    vector(coefficients, row.length);
    const y = row.reduce((s, v, j) => s + v * coefficients[j], 0);
    if (!Number.isFinite(y)) throw new RangeError('response');
    return y;
  }
  function schedule(kind, meals) {
    const n = dim(kind);
    const list = Array.from(meals, (e) => {
      const { kind: event, at, duration = 0 } = e;
      if (
        event !== 'meal' ||
        !Number.isSafeInteger(at) ||
        at < 0 ||
        !Number.isInteger(duration) ||
        duration < 0 ||
        duration > 120
      )
        throw new RangeError('meal time');
      return [{ kind: event, at, duration }, features(kind, e)];
    });
    return (minute) => {
      if (!Number.isSafeInteger(minute) || minute < 0) throw new RangeError('time');
      const u = new Array(n).fill(0);
      for (const [e, v] of list) {
        const rate = S.Dynamics.intakeRate(e, minute, 1);
        if (rate) for (let j = 0; j < n; j++) u[j] += rate * v[j];
      }
      return u;
    };
  }
  // Absolute schedule, inclusive initial and final output. Pass an
  // unfinished meal again when resuming. Only its remaining bins enter.
  function trace(kind, meals, until, state = frame(kind)) {
    if (
      kind !== state.kind ||
      !Number.isSafeInteger(until) ||
      until < state.minute ||
      until - state.minute > 10080
    )
      throw new RangeError('horizon');
    const eat = schedule(kind, meals),
      rows = [basis(state)];
    while (state.minute < until) {
      state = step(state, eat(state.minute));
      rows.push(basis(state));
    }
    return { state, rows };
  }
  function curve(kind, meals, until, weights = S.FoodFilterData?.weights[kind], start) {
    const { state, rows } = trace(kind, meals, until, start);
    return { state, values: rows.map((row) => predict(row, weights)) };
  }
  S.FoodFilter = Object.freeze({ dim, features, frame, step, basis, predict, schedule, trace, curve });
})(globalThis);
