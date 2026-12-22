/* Marker prediction in mm relative to initial acromion. The phase
 * tracker consumes past motion, never lab images or future frames.
 * Figure retargeting has its own geometric constraints in reach_rig. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    W = S.ReachWeights;
  const { omega, bins, step, scale, decay, diffusion } = W;
  const count = bins + 1;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function modelFor(task) {
    if (task === 'pooled') return W.pooled;
    if (!Object.hasOwn(W.models, task)) throw new RangeError('task');
    return W.models[task];
  }
  // State coordinates are position in mm and derivative per unit phase.
  // Solve an arbitrary fraction of one control interval exactly.
  function integrate(x, v, g, h) {
    const k = omega * h,
      r = Math.exp(-k);
    for (let j = 0; j < x.length; j++) {
      const d = x[j] - g[j],
        u = v[j];
      x[j] = g[j] + r * ((1 + k) * d + h * u);
      v[j] = r * ((1 - k) * u - k * omega * d);
    }
  }
  function reset(task) {
    const model = modelFor(task);
    return { task, phase: 0, x: model.initial.slice(), v: model.initial.map(() => 0) };
  }
  // Multiplication can round the representable value just below a knot up
  // to an integer (0.049999999999999996 * 100 === 5). Compare to the
  // stored phase itself so neither a cache lookup nor a step skips ahead.
  function controlIndex(t) {
    const near = Math.round(t * bins);
    return near / bins > t ? near - 1 : near;
  }
  function advance(state, phase, goal = state.task) {
    if (!Number.isFinite(phase) || phase < state.phase || phase > 1) throw new RangeError('phase');
    const { drive } = modelFor(goal);
    const x = state.x.slice(),
      v = state.v.slice();
    let t = state.phase;
    for (let i = controlIndex(t); i < bins && t < phase; i++) {
      const end = Math.min(phase, (i + 1) / bins);
      if (end > t) integrate(x, v, drive[i], end - t);
      t = end;
    }
    return { task: goal, phase, x, v };
  }
  const cache = new Map();
  function rollout(task) {
    if (!cache.has(task)) {
      const states = [reset(task)];
      for (let i = 1; i <= bins; i++) states.push(advance(states.at(-1), i / bins));
      cache.set(task, states);
    }
    return cache.get(task);
  }
  function sample(task, phase) {
    if (!Number.isFinite(phase)) throw new RangeError('phase');
    const t = clamp(phase);
    return advance(rollout(task)[controlIndex(t)], t);
  }
  // A small posterior over five possible paces x 101 progress bins.
  // Reuse the observation-independent transition across recordings.
  const transitions = new Map();
  function kernel(task) {
    if (!transitions.has(task)) {
      const speeds = modelFor(task).durations;
      const matrix = speeds.map((duration) => {
        const a = new Float64Array(count * count);
        for (let i = 0; i < count; i++) {
          const m = i + (step * bins) / duration;
          let sum = 0;
          for (let j = 0; j < count; j++) {
            const d = (j - m) / diffusion;
            sum += a[i * count + j] = Math.exp(-0.5 * d * d);
          }
          for (let j = 0; j < count; j++) a[i * count + j] /= sum;
        }
        return a;
      });
      transitions.set(task, matrix);
    }
    return transitions.get(task);
  }
  function tracker(task) {
    const model = modelFor(task),
      speeds = model.durations;
    const matrix = kernel(task),
      path = rollout(task);
    let posterior = speeds.map(() => {
      const p = new Float64Array(count);
      p[0] = 1 / speeds.length;
      return p;
    });
    let current = null,
      n = 0;
    function observe(index, measurement) {
      if (index !== n) throw new RangeError('time');
      if (
        !Array.isArray(measurement) ||
        measurement.length !== 6 ||
        !Array.from(measurement).every((x) => Number.isFinite(x) && Math.abs(x) <= 1600)
      )
        throw new RangeError('markers');
      const log = path.map(({ x }) => {
        let sum = 0;
        for (let j = 0; j < 6; j++) sum += ((x[j] - measurement[j]) / scale[j < 3 ? 0 : 1]) ** 2;
        return -0.5 * sum;
      });
      const peak = Math.max(...log);
      const likelihood = log.map((x) => Math.exp(x - peak));
      let total = 0;
      const next = posterior.map((prior, s) => {
        const p = new Float64Array(count);
        if (n) {
          const T = matrix[s];
          for (let i = 0; i < count; i++) {
            const a = prior[i];
            if (!a) continue;
            for (let j = 0; j < count; j++) p[j] += T[i * count + j] * a;
          }
        } else p.set(prior);
        for (let i = 0; i < count; i++) total += p[i] *= likelihood[i];
        return p;
      });
      if (!(total > 0)) throw new RangeError('markers');
      let position = 0;
      for (const p of next) for (let i = 0; i < count; i++) position += i * (p[i] /= total);
      posterior = next;
      current = measurement.slice(0, 3);
      n++;
      return position / bins;
    }
    function forecast(milliseconds) {
      if (current === null) throw new RangeError('empty');
      if (![200, 500, 1000].includes(milliseconds)) throw new RangeError('horizon');
      const h = milliseconds / 1000,
        w = Math.exp(-h / decay);
      const wrist = [0, 0, 0];
      posterior.forEach((p, k) => {
        const delta = (h * bins) / speeds[k];
        for (let i = 0; i < count; i++) {
          const at = Math.min(bins, i + delta);
          const j = Math.floor(at),
            mix = at - j;
          const a = path[j].x,
            b = path[Math.min(j + 1, bins)].x;
          for (let d = 0; d < 3; d++)
            wrist[d] += p[i] * (a[d] + mix * (b[d] - a[d]) + (current[d] - path[i].x[d]) * w);
        }
      });
      return wrist;
    }
    return Object.freeze({ observe, forecast });
  }
  S.Reach = Object.freeze({ reset, advance, sample, tracker });
})(globalThis);
