/* GRU student of the apartment simulator, using one exact quiet-rest
 * endpoint. Candidate scores never replace a physical transition.
 * See tools/evidence/HOME_FORECAST.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    X = S.HomeForecast,
    L = S.HomeLiving;
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  function affine(x, weight, bias, act = false) {
    const y = new Array(bias.length);
    for (let i = 0; i < y.length; i++) {
      let value = bias[i];
      const w = weight[i];
      for (let j = 0; j < x.length; j++) value += w[j] * x[j];
      y[i] = act ? value * sigmoid(value) : value;
    }
    return y;
  }
  // PyTorch GRU gate order is reset, update, new. The reset gate
  // multiplies the recurrent affine output, including its bias.
  function memory(history, w) {
    const state = new Array(16).fill(0);
    for (const input of history) {
      const a = affine(input, w['memory.weight_ih_l0'], w['memory.bias_ih_l0']);
      const b = affine(state, w['memory.weight_hh_l0'], w['memory.bias_hh_l0']);
      for (let i = 0; i < 16; i++) {
        const reset = sigmoid(a[i] + b[i]);
        const update = sigmoid(a[i + 16] + b[i + 16]);
        const candidate = Math.tanh(a[i + 32] + reset * b[i + 32]);
        state[i] = candidate + update * (state[i] - candidate);
      }
    }
    return state;
  }
  // Encode a single start once. The readout is anchored so that a
  // zero intervention exactly reproduces the in-place rest calculation.
  function predictor(current, context, history, rest, w = S.HomeForecastData.weights) {
    const shared = [
      ...context,
      ...history.at(-1),
      ...rest.map((v, i) => (v - current[i]) / X.scale[i]),
      ...memory(history, w),
    ];
    function map(action) {
      const a = affine(shared.concat(action), w['mapping.0.weight'], w['mapping.0.bias'], true);
      const b = affine(a, w['mapping.2.weight'], w['mapping.2.bias'], true);
      return affine(b, w['mapping.4.weight'], w['mapping.4.bias']);
    }
    const baseline = map(new Array(19).fill(0));
    return (action) => map(action).map((v, i) => rest[i] + (v - baseline[i]) * X.scale[i]);
  }
  const bounds = {
    age: [20, 65],
    mass: [47.5, 108],
    height: [151, 196],
    hr: [48, 84],
    fitness: [25, 61],
    glucose: [76, 112],
  };
  // Explicit operating limits for this game experiment. The controls
  // allow wider ranges, where we keep the whole menu and full solver.
  function fallback({ day, plan, horizon, rows }) {
    if (plan.airBudget) return 'particles';
    if (!X || !S.HomeForecastData?.weights || (plan.search === 'shortlist' && !S.HomeForecastData.screen))
      return 'model';
    if (day.at + 30 !== horizon) return 'horizon';
    if (plan.mode !== 'off' && plan.preference) return 'diary';
    if (plan.search === 'shortlist' && rows.length <= 4) return 'small';
    if (day.humidity < 20 || day.humidity > 95 || day.at > 200 || day.entry.at !== 0) return 'history';
    const p = day.person;
    for (const [key, value] of Object.entries(p)) {
      // Resting output changes the flow and stroke traces only. Neither
      // is a model input, a target, nor a term of the game score.
      if (key === 'thermalSweat' || key === 'flow') continue;
      if (key === 'renal') {
        const defaults = S.HomeForecastData.renal;
        if (
          !defaults ||
          Object.keys(value).length !== Object.keys(defaults).length ||
          Object.entries(defaults).some(([k, v]) => value[k] !== v)
        )
          return 'profile';
        if (plan.search === 'shortlist' && !S.HomeForecastData.demo) return 'profile';
        continue;
      }
      const limits = bounds[key];
      if (limits ? !(value >= limits[0] && value <= limits[1]) : S.Dynamics.profile[key]?.value !== value)
        return 'profile';
    }
    for (const e of day.events) {
      if (!['water', 'meal', 'heat', 'ergometer', 'void', 'sleep'].includes(e.kind)) return 'history';
      if (
        (e.kind === 'water' && e.amount > 650) ||
        (e.kind === 'ergometer' && (e.duration > 36 || e.amount > 165)) ||
        (e.kind === 'sleep' && (e.amount < 4 || e.amount > 10 || e.awake > 1100)) ||
        (e.kind === 'meal' &&
          (!S.Dynamics.offered(e).items || e.amount > 85 || e.duration > 25 || e.gi !== 0.65 || e.drinkRate))
      )
        return 'history';
    }
    return null;
  }
  function named(values) {
    return Object.fromEntries(X.keys.map((k, i) => [k, values[i]]));
  }
  function propose(group, rest) {
    const { day, plan, rows, base } = group;
    const predict = predictor(X.read(day, plan), X.context(day), X.history(day), rest);
    const estimates = rows.map((row) => {
      const output = predict(X.action(day, row));
      const score = L.assess(group, row, named(output)).score;
      if (!Number.isFinite(score) || !output.every(Number.isFinite)) throw new RangeError('forecast');
      return { row, output, score };
    });
    const order = estimates.slice().sort((a, b) => a.score - b.score);
    let remaining = 3;
    order.forEach((entry, i) => {
      entry.rank = i + 1;
      entry.keep = entry.row === base || remaining > 0;
      if (entry.row !== base) remaining--;
    });
    return estimates;
  }
  function screen(group) {
    const { rows, base, plan } = group;
    const reason = fallback(group);
    if (reason) return { reason };
    const rest = X.read(base.evaluate(), plan);
    let ranked;
    try {
      ranked = propose(group, rest);
    } catch {
      // A bad optional model must never disable a valid decision. The
      // authoritative solver runs outside the catch so its errors surface.
      return {
        reason: 'model',
        rows: rows.map((row) =>
          L.assess(group, row, row === base ? named(rest) : L.state(row.evaluate(), plan)),
        ),
      };
    }
    const keep = plan.search === 'shortlist' ? ranked.filter((v) => v.keep) : ranked;
    return {
      rows: keep.map(({ row, output, score, rank, keep }) => {
        const actual = row === base ? rest : X.read(row.evaluate(), plan);
        const checked = L.assess(group, row, named(actual));
        return { ...checked, model: { output, score, rank, keep, actual } };
      }),
    };
  }
  S.HomeSearch = Object.freeze({ predictor, propose, screen, fallback });
})(globalThis);
