/* Half-minute averages in the original instruments' units. No wall clock,
 * user identifiers or future physiology enter the frozen update.
 * See tools/evidence/exercise_step_model.py for the independent NumPy path. */
(function (S) {
  'use strict';
  const fit = JSON.parse(S.ExerciseStepData.raw);
  const modes = Object.freeze(['action', 'neural', 'blind', 'mechanical', 'mean', 'hold', 'joint', 'own']);
  const channels = Object.freeze(fit.channels.slice());
  const dt = fit.duration;
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const gas = range(4),
    full = range(5);
  const active = (m) => ['action', 'neural', 'mechanical'].includes(m);
  const dot = (x, w, b) => x.reduce((v, a, j) => v + a * w[j], b);
  const vector = (v, n, ok) =>
    Array.isArray(v) && v.length === n && range(n).every((i) => Number.isFinite(v[i]) && ok(v[i]));
  function requireData(valid, name) {
    if (!valid) throw new RangeError(name);
  }
  function check(h, steps, mode, w) {
    requireData(modes.includes(mode), 'mode');
    requireData(Number.isInteger(steps) && steps >= 1 && steps <= 4, 'steps');
    const partial = mode === 'own' || mode === 'joint';
    const cols = partial && h?.[0]?.length === 4 ? 4 : 5;
    requireData(
      Array.isArray(h) && h.length === 4 && gas.every((i) => vector(h[i], cols, (x) => x > 0)),
      'history',
    );
    if (active(mode))
      requireData(
        vector(w, 4 + steps, (x) => x >= 75 && x <= 190),
        'power',
      );
  }

  // Latest level, three chronological differences, current load and its
  // four differences. The last difference contains this step's action.
  function design(h, cols, w) {
    const x = cols.map((j) => h[3][j] / fit.level[j]);
    for (let i = 1; i < 4; i++) for (const j of cols) x.push((h[i][j] - h[i - 1][j]) / fit.change[j]);
    if (w) {
      x.push(w[3] / 100);
      for (let i = 1; i < 5; i++) x.push((w[i] - w[i - 1]) / 30);
    }
    return x;
  }
  function predict(id, x) {
    const model = fit.models[id];
    const z = x.map((v, i) => v - model.center[i]);
    if (model.slope) {
      const out = model.offset.slice();
      z.forEach((v, i) => model.slope[i].forEach((a, j) => (out[j] += a * v)));
      return out;
    }
    const votes = model.networks.map((net) => {
      let v = z;
      net.forEach(([weights, bias], i) => {
        v = weights.map((row, j) => dot(v, row, bias[j]));
        if (i + 1 < net.length) v = v.map(Math.tanh);
      });
      return v;
    });
    return votes[0].map((v, j) => (v + votes[1][j]) / 2);
  }
  function advance(h, mode, w) {
    const cols = mode === 'joint' || mode === 'own' ? gas : full;
    const dy =
      mode === 'own'
        ? gas.map((j) => predict(channels[j], design(h, [j]))[0])
        : predict(mode, design(h, cols, w));
    return dy.map((v, j) => Math.max(0, h[3][j] + v * fit.change[j]));
  }
  function demand(h, w) {
    // Exact bin means under a first-order 45 s response. The unknown
    // resting and cadence terms are anchored using the four preceding bins.
    const decay = Math.exp(-dt / 45);
    let y = 0.0108 * w[0];
    const means = w.map((power) => {
      const steady = 0.0108 * power,
        error = y - steady;
      y = steady + error * decay;
      return steady + error * (45 / dt) * (1 - decay);
    });
    const anchor = h.reduce((sum, row, i) => sum + (row[0] - means[i]) / 4, 0);
    return means.slice(4).map((v) => [v + anchor]);
  }

  function rollout(h, steps, mode, w) {
    check(h, steps, mode, w);
    if (mode === 'mechanical') return demand(h, w);
    if (mode === 'mean' || mode === 'hold') {
      const y = mode === 'hold' ? h[3] : full.map((j) => h.reduce((sum, row) => sum + row[j] / 4, 0));
      return range(steps).map(() => y.slice());
    }
    let state = h.slice();
    return range(steps).map((i) => {
      const y = advance(state, mode, active(mode) ? w.slice(i, i + 5) : null);
      state = [...state.slice(1), y];
      return y;
    });
  }

  // One vintage per new reading. Preserve issued forecasts and errors.
  // Only completed bins can move the origin. Return the original two
  // minutes as well, so an update can be checked against the initial path.
  function replay(h, w, mode, observed = []) {
    check(h, 4, mode, w);
    requireData(
      Array.isArray(observed) &&
        observed.length <= 4 &&
        range(observed.length).every((i) => vector(observed[i], 5, (v) => v > 0)),
      'observation',
    );
    const history = h.concat(observed);
    const vintages = range(Math.min(4, observed.length + 1)).map((i) =>
      rollout(history.slice(i, i + 4), 4 - i, mode, active(mode) ? w.slice(i) : null),
    );
    const series = range(4).map((i) => {
      const origin = Math.min(i, observed.length);
      return vintages[origin][i - origin].slice();
    });
    return {
      initial: vintages[0],
      series,
      errors: observed.map((row, i) => series[i].map((v, j) => v - row[j])),
      completed: observed.length,
    };
  }
  S.ExerciseStepModel = Object.freeze({ channels, dt, modes, rollout, replay });
})(globalThis.HWMStudio);
