/* A pace history is two decaying sums. No arm, visit, clock time or
 * observed group outcome is passed to the state transition. Only the
 * optional study overlay below knows the published timing of the walks. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    data = S.BreaksData,
    models = ['light', 'both', 'duration', 'moderate'];
  const keys = Object.keys(data.channels);
  const q = data.time_constants.map((m) => Math.exp(-1 / m));
  const gain = q.map((v) => (1 - v) / (1 - v ** data.duration_scale) / data.speed_scale);
  const maximum = data.times.at(-1);
  function need(ok, message) {
    if (!ok) throw new RangeError(message);
  }
  function step(state, speed) {
    need(Array.isArray(state) && state.length === q.length && state.every(Number.isFinite), 'state');
    need(Number.isFinite(speed) && speed >= 0 && speed <= D.events.walk.max, 'walk');
    return q.map((v, i) => state[i] * v + speed * gain[i]);
  }
  function solve(input, method = 'light', target = 'raw') {
    need(models.includes(method) && ['raw', 'change'].includes(target), 'model');
    need(input.length > 0 && input.length <= maximum, 'time');
    const state = [[0, 0]];
    const series = Object.fromEntries(keys.map((k) => [k, [0]]));
    const filtered = [];
    const weight = Object.fromEntries(keys.map((k) => [k, data.channels[k][target].weights[method]]));
    for (const v of input) {
      need(Number.isFinite(v) && v >= 0 && v <= D.events.walk.max, 'walk');
      const next = step(state.at(-1), v && method === 'duration' ? data.speed_scale : v);
      state.push(next);
      for (const k of keys) {
        const [a, b] = weight[k],
          value = next[0] * a + next[1] * b;
        if (k === 'hr') {
          // Five samples ending at this boundary, with no action effect before the fork.
          filtered.push(value);
          if (filtered.length > 5) filtered.shift();
          series.hr.push(filtered.reduce((sum, n) => sum + n, 0) / 5);
        } else series[k].push(value);
      }
    }
    return { state, series };
  }
  function trace(events, n = maximum) {
    need(Number.isInteger(n) && n > 0 && n <= maximum, 'time');
    const v = new Float64Array(n);
    for (const e of D.check(events)) {
      need(e.kind === 'walk' && !e.grade, 'level');
      need(e.at + e.duration <= n, 'window');
      v.fill(e.amount, e.at, e.at + e.duration);
    }
    return v;
  }
  // Match the whole schedule by active minute, including every quiet minute.
  // For other schedules the measured comparison is deliberately absent.
  function match(track) {
    if (track.length !== maximum) return null;
    if (!track.some(Boolean)) return 0;
    for (const [j, speed] of [3.2, 6].entries()) {
      if (track.every((v, i) => v === (i >= 50 && i % 50 < 5 ? speed : 0))) return j + 1;
    }
    return null;
  }
  function observation(paths, key, target, t) {
    if (
      !data.times.includes(t) ||
      paths.length !== 2 ||
      paths.some((p) => p.arm === null) ||
      paths[0].arm === paths[1].arm
    )
      return null;
    const rows = paths.map((p) => data.channels[key].levels[p.arm]);
    const at = data.times.indexOf(t) + 1;
    const [a, b] = rows.map((row) => row[at] - (target === 'change' ? row[0] : 0));
    return b - a;
  }
  function branch(events, n, method, target) {
    const speed = trace(events, n);
    return { ...solve(speed, method, target), arm: match(speed), speed };
  }
  function forecast(pair, method = 'light', target = 'raw') {
    const paths = pair.tracks.map((events) => branch(events, pair.n, method, target));
    // A shared bout of exercise violates the uninterrupted sitting contrast.
    if (pair.sharedExercise) for (const path of paths) path.arm = null;
    const differences = Object.fromEntries(
      keys.map((k) => [k, paths[1].series[k].map((v, i) => v - paths[0].series[k][i])]),
    );
    return { paths, method, target, differences };
  }
  S.Breaks = Object.freeze({
    step,
    solve,
    trace,
    branch,
    match,
    observation,
    forecast,
    keys: Object.freeze(keys),
    models: Object.freeze(models),
    maximum,
  });
})(globalThis.HWMStudio);
