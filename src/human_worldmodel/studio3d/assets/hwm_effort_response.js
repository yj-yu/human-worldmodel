/* Four half-minute responses to an announced action. No device access.
 * Keep the pre-action forecast, observations and later decisions distinct. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {}),
    D = S.EffortData;
  const fit = D.fit,
    weights = fit.matrix;
  const tasks = [
    [1, 2, 3],
    [4, 5, 6, 7],
    [8, 9],
    [11, 12, 13, 14],
    [15, 16, 17, 18],
    [19, 20, 21],
  ];
  const methods = ['lag', 'ridge', 'network', 'scalar', 'mean', 'last', 'target', 'instant', 'masked'];
  const updates = ['keep', 'pulse', 'joint', 'shift', 'repeat'];
  const check = (ok, key) => {
    if (!ok) throw new RangeError(key);
  };
  const positive = (x) => Number.isFinite(x) && x > 0;
  const clip = (x) => Math.max(-4, Math.min(4, x));
  const exact = (a, n) =>
    Array.isArray(a) &&
    a.length === n &&
    Array.from({ length: n }, (_, i) => Object.hasOwn(a, i)).every(Boolean);
  function task(code) {
    const i = tasks.findIndex((t) => t.includes(code));
    check(i >= 0, 'effort-action');
    return i;
  }
  function series(values, n) {
    check(exact(values, n) && values.every((a) => exact(a, 5) && a.every(positive)), 'effort-readings');
    return values.map((a) => a.slice());
  }
  function deep(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      for (const x of Object.values(obj)) deep(x);
      Object.freeze(obj);
    }
    return obj;
  }
  const avg = (rows) => rows[0].map((_, j) => rows.reduce((s, row) => s + row[j], 0) / rows.length);
  const sub = (a, b) => a.map((v, j) => v - b[j]);
  const standard = (row) => row.map((v, i) => clip(v / fit.scale[i]));
  function linear(z, m, b) {
    const offset = b ? 0 : 1;
    check(z.length + offset === m.length, 'effort-shape');
    const y = (b || m[0]).slice();
    for (let j = 0; j < z.length; j++) {
      const r = m[j + offset];
      for (let k = 0; k < y.length; k++) y[k] += z[j] * r[k];
    }
    return y;
  }
  function network(z, ensemble = weights.net) {
    return avg(
      ensemble.map(([h, o]) => {
        const hidden = linear(z, h.w, h.b).map(Math.tanh);
        return linear(hidden, o.w, o.b);
      }),
    );
  }
  function correct(prior, residual) {
    return prior.map((row, i) => row.map((v, j) => v + residual[i * 5 + j] * fit.scale[j]));
  }
  const allRows = (a, n = 4) => Array.from({ length: n }, () => a.slice());
  function clean(paths, flags) {
    for (const key in paths) {
      paths[key] = paths[key].map((row) =>
        row.map((v) => {
          check(Number.isFinite(v), 'effort-overflow');
          if (v < 1) flags[key] = (flags[key] || 0) + 1;
          return Math.max(1, v);
        }),
      );
    }
    return paths;
  }
  function terms(history, before, after) {
    check(task(before) === task(after), 'effort-kind');
    const from = fit.actions[before],
      to = fit.actions[after];
    const u = avg(history),
      d = sub(to, from);
    const trend = sub(avg(history.slice(2)), avg(history.slice(0, 2)));
    const z = [sub(u, fit.center), sub(u, from), sub(history[3], u), trend, d].flatMap(standard);
    const prior = fit.lag.map((g) => u.map((v, i) => v + g * d[i]));
    return { z, u, d, prior, to };
  }
  function issue(readings, before, after) {
    const history = series(readings, 4);
    const { z, u, d, prior, to } = terms(history, before, after);
    const flags = {};
    const first = clean(
      {
        mean: allRows(u),
        last: allRows(history[3]),
        target: allRows(to),
        instant: allRows(u.map((v, j) => v + d[j])),
        lag: prior,
        scalar: weights.gain.map((g) => g.map((v, j) => u[j] + v * d[j])),
        ridge: correct(prior, linear(z, weights.ridge)),
        masked: correct(allRows(u), linear(z.slice(0, 20).concat([0, 0, 0, 0, 0]), weights.ridge)),
        network: correct(prior, network(z)),
      },
      flags,
    );
    return deep({ before, after, history, first, flags, observed: null, revised: null, outcome: null });
  }
  function advance(state, samples) {
    check(!state.observed && !state.outcome, 'effort-sealed');
    const { z, prior } = terms(state.history, state.before, state.after);
    const tail = prior.slice(2);
    const partial = exact(samples, 2) && samples.every(positive);
    const observed = partial ? samples.map((p) => [null, null, null, null, p]) : series(samples, 2);
    const pulse = observed.map((x, i) => clip((x[4] - prior[i][4]) / fit.scale[4]));
    const flags = { ...state.flags };
    const paths = {
      keep: state.first.ridge.slice(2),
      pulse: correct(tail, linear([...z, ...pulse], weights.pulse)),
    };
    if (!partial) {
      const residuals = observed.map((row, i) => sub(row, prior[i]));
      const shift = avg(residuals);
      paths.shift = tail.map((row) => row.map((v, j) => v + shift[j]));
      paths.repeat = allRows(avg(observed), 2);
      paths.joint = correct(tail, linear(z.concat(residuals.flatMap(standard)), weights.joint));
    }
    return deep({ ...state, observed, revised: clean(paths, flags), flags });
  }
  function reveal(state, readings) {
    check(!state.outcome, 'effort-sealed');
    const outcome = state.observed ? [...state.observed, ...series(readings, 2)] : series(readings, 4);
    return deep({ ...state, outcome });
  }
  function save() {
    // Copy exactly the fitted population weights, regardless of local state.
    return JSON.stringify(fit, null, 2) + '\n';
  }
  deep(fit);
  // Pure operations shared with the unannounced, fixed-clock forecasts.
  S.EffortMath = deep({ series, check, exact, deep, avg, sub, linear, network, clean });
  S.EffortResponse = deep({ tasks, task, methods, updates, issue, advance, reveal, avg, save });
})(globalThis);
