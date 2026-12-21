/* One observed state per recording. Never treat estimated measurements as
 * fresh inputs. An update and a branch are pure functions of their prefix. */
(function (S) {
  'use strict';
  const R = S.Rollout;
  const models = { ...S.StreamData.models };
  if (S.RevisionData) models.summary = S.RevisionData.model;
  const { past, horizon, step } = R;
  const clip = (z) => Math.max(-3, Math.min(3, z));
  const decay = 2 ** (-1 / 144);
  const extension = {
    size: 6,
    start: () => ({ moments: Array(6).fill(0) }),
    advance(state, encoded, level, fresh) {
      const moments = state.moments.map((x) => x * decay);
      for (let j = 0; j < 2; j++)
        if (fresh[j]) {
          const z = clip(level[j]);
          moments[j] += z;
          moments[j + 2] += z * z;
          moments[j + 4]++;
        }
      return { state: { moments }, features: moments.map((z, i) => z / (24 + moments[4 + (i % 2)])) };
    },
  };
  const engines = Object.freeze(
    Object.fromEntries(
      Object.entries(models).map(([name, m]) => [name, S.SensorGRU.build(m, m.moments ? extension : null)]),
    ),
  );
  const check = (value, name) => {
    if (!value) throw new RangeError(name);
  };
  const validate = (name) => check(Object.hasOwn(engines, name), 'model');
  const blank = () => Array.from({ length: horizon }, () => ({}));
  const config = (basic = false) => (basic ? ['stream_basic', 'window_basic'] : ['stream', 'window']);
  function begin(name, clock) {
    validate(name);
    return engines[name].begin(clock);
  }
  function update(name, state, pair, bin = {}, policy = 'H') {
    validate(name);
    check(Array.isArray(pair) && pair.length === 2, 'reading');
    return engines[name].transition(state, bin, pair, policy).state;
  }
  function predict(name, state, actions = blank(), policy = 'H') {
    validate(name);
    return engines[name].forecast(state, actions, policy).values;
  }
  function recent(name, clock, history, actions = null, policy = 'H') {
    validate(name);
    check(history.length === past && (!actions || actions.length === past), 'history');
    let state = begin(name, clock - past * step);
    for (let i = 0; i < past; i++) state = update(name, state, history[i], actions?.[i], policy);
    return state;
  }
  // Summary and Stream share only measurement-derived state at the boundary.
  // Each ensemble has its own weights. The GRU for Summary starts from zero.
  function summary(boundary, history) {
    check(history.length === past && boundary.moments?.length === 6, 'history');
    const initial = begin('summary', boundary.clock);
    const { level, age, moments } = boundary;
    let state = { ...initial, level: level.slice(), age: age.slice(), moments: moments.slice() };
    for (const pair of history) state = update('summary', state, pair);
    return state;
  }
  function support(rows) {
    const counts = [0, 1].map((j) => rows.slice(-past).filter((pair) => pair[j] !== null).length);
    return {
      counts,
      eligible: rows.length >= past && counts.every((n) => n >= 18) && rows.at(-1).every((v) => v !== null),
      restorable: rows.length >= past && rows.slice(-13).every((pair) => pair.every((v) => v !== null)),
    };
  }
  function levels(state) {
    if (!state.moments) return null;
    return [0, 1].map((j) => {
      const n = state.moments[j + 4];
      if (n < 1e-8) return null;
      const mean = state.moments[j] / n;
      const sd = Math.sqrt(Math.max(0, state.moments[j + 2] / n - mean ** 2));
      return {
        mean: S.RolloutData.model.center[j] + mean * S.RolloutData.model.scale[j],
        sd: sd * S.RolloutData.model.scale[j],
        count: n,
      };
    });
  }
  S.Stream = Object.freeze({ config, begin, update, predict, recent, summary, support, levels, blank });
})(globalThis.HWMStudio);
