/* Guided walking. A controller supplies steps per breath. A rotating state
 * predicts chest timing. A different regression estimates steady averages.
 * The readout for animation relates these clocks under an explicit assumption.
 * See docs/57-rhythm.md. No lookup of group outcomes at inference. */
(function (S) {
  'use strict';
  const model = S.RhythmData.model,
    { channels, ranges } = model;
  const tau = 2 * Math.PI,
    cycle = (a) => a - Math.floor(a);
  const depthSeconds = 3;
  const limits = {
    speed: ranges.speed,
    steps: [3, 8],
    cadence: [60, 150],
    b: [6, 60],
    q: [5, 80],
    o: [4, 40],
    h: [40, 190],
  };
  function check(value, key) {
    if (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1]) throw new RangeError(key);
    return value;
  }
  function validate(x) {
    for (const k of channels) {
      if (k === 'h' && x[k] === null) continue;
      if (!(Number.isFinite(x[k]) && x[k] > 0)) throw new RangeError(k);
    }
  }
  function volume(y) {
    validate(y);
    return { ...y, v: y.q / y.b };
  }
  function forecast(free, cadence, steps, method = 'command', early = null) {
    check(steps, 'steps');
    check(cadence, 'cadence');
    validate(free);
    if (!Object.hasOwn(model.fit, method)) throw new RangeError('method');
    const { b, q } = free;
    const design = [1, Math.log(b / 20), Math.log(q / 20), Math.log(cadence / 100)];
    if (method !== 'context') design.push(Math.log(steps / 5), Math.abs(Math.log(cadence / (steps * b))));
    if (method === 'update') validate(early ?? {});
    const y = {};
    model.fit[method].forEach((weights, i) => {
      const k = channels[i];
      if (free[k] === null || (method === 'update' && early[k] === null)) {
        y[k] = null;
        return;
      }
      if (method === 'update') design[6] = Math.log(early[k] / free[k]);
      y[k] = free[k] * Math.exp(weights.reduce((total, a, j) => total + a * design[j], 0));
    });
    return volume(y);
  }
  // Fixed uses a previous, separate four-step bout. Successive uses the
  // immediately previous measured bout. Never recycle a predicted value here.
  function transfer(anchor, steps, previous = null) {
    validate(anchor);
    check(steps, 'steps');
    if (previous == null && steps < 5) throw new RangeError('steps');
    const k = previous == null ? model.slopes.fixed : model.slopes.successive;
    const x = Math.log(steps / check(previous ?? 4, 'steps'));
    return volume(
      Object.fromEntries(channels.map((c, j) => [c, anchor[c] === null ? null : anchor[c] * Math.exp(x * k[j])])),
    );
  }
  function target([s, d], hz) {
    const [a, b, u, v] = model.phase.coefficients,
      z = (hz - 0.35) / 0.2;
    return [(a + u * z) * s + (b + v * z) * d, (a + u * z) * d - (b + v * z) * s];
  }
  function initial(hz) {
    const [a, b] = target([1, 0], hz);
    const amplitude = Math.hypot(a, b);
    // Begin at minimum expansion. The starting phase is synthetic.
    return { cue: [-a / amplitude, b / amplitude], chest: [-amplitude, 0] };
  }
  function transition({ cue, chest }, hz, dt) {
    if (!Number.isFinite(dt) || dt < 0 || !(hz > 0 && Number.isFinite(hz))) throw new RangeError('time');
    const force = target(cue, hz),
      keep = Math.exp(-model.phase.decay * dt),
      angle = tau * hz * dt;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const rotate = ([x, y]) => [c * x + s * y, c * y - s * x];
    return { chest: rotate(chest.map((x, i) => keep * x + (1 - keep) * force[i])), cue: rotate(cue) };
  }
  function controls(free, cadence, steps, freeCadence = cadence) {
    const hz = cadence / (steps * 60),
      mean = forecast(free, freeCadence, steps);
    const limits = { ...free, cadence: freeCadence, frequency: hz, v: free.q / free.b };
    const outside = Object.keys(limits).filter(
      (k) =>
        limits[k] != null && Object.hasOwn(ranges, k) && (limits[k] < ranges[k][0] || limits[k] > ranges[k][1]),
    );
    return {
      steps,
      cadence,
      hz,
      mean,
      outside,
      depth: (1000 * mean.q) / (60 * hz),
      interpolated: !Number.isInteger(steps),
    };
  }
  function start(c, origin = null) {
    let state = initial(c.hz);
    if (origin) {
      const cue = origin.cue;
      if (
        !Array.isArray(cue) ||
        cue.length !== 2 ||
        !cue.every(Number.isFinite) ||
        Math.abs(Math.hypot(...cue) - 1) > 1e-6
      )
        throw new RangeError('cue');
      const chest = origin.chest ?? target(cue, c.hz);
      if (
        !Array.isArray(chest) ||
        chest.length !== 2 ||
        !chest.every(Number.isFinite) ||
        Math.hypot(...chest) < 1e-6
      )
        throw new RangeError('chest');
      state = { cue: cue.slice(), chest: chest.slice() };
    }
    return { ...state, depth: c.depth, steps: 0, beat: c.mean.h == null ? null : 0 };
  }
  function advance(state, c, dt) {
    const next = transition(state, c.hz, dt);
    return {
      ...next,
      depth: c.depth + (state.depth - c.depth) * Math.exp(-dt / depthSeconds),
      steps: state.steps + (c.cadence * dt) / 60,
      beat: c.mean.h == null ? null : state.beat + (c.mean.h * dt) / 60,
    };
  }
  function readout(state, c) {
    const {
      depth,
      chest: [x, y],
      cue,
    } = state;
    const [u, v] = target(cue, c.hz);
    const lambda = model.phase.decay,
      omega = tau * c.hz;
    const dx = omega * y + lambda * (u - x),
      dy = -omega * x + lambda * (v - y);
    const norm = Math.hypot(x, y);
    const fill = (1 + x / norm) / 2,
      dFill = (y * (dx * y - x * dy)) / (2 * norm ** 3);
    const phi = cycle(Math.atan2(y, -x) / tau);
    return {
      state,
      c,
      fill,
      depth,
      volume: fill * depth,
      flow: depth * dFill + (fill * (c.depth - depth)) / depthSeconds,
      phi,
      bodyBreath: phi < 0.5 ? phi * 0.82 : 0.41 + (phi - 0.5) * 1.18,
      beat: state.beat == null ? null : cycle(state.beat),
      gait: 100 * cycle(state.steps / 2),
      limit: depth > 3000,
      bodyLimit: depth > 2500,
    };
  }
  // No integration step, frame rate, ordered seeking or future values
  // enter the calculation. Actions change the derivative, never the state.
  const maxActions = 16,
    maxDuration = 120;
  function program(free, cadence, changes, origin = null, freeCadence = cadence) {
    check(cadence, 'cadence');
    if (!Array.isArray(changes) || !changes.length || changes.length > maxActions || changes[0].at !== 0)
      throw new RangeError('program');
    const segments = [];
    for (const { at, steps } of changes) {
      const prior = segments.at(-1);
      if (!Number.isFinite(at) || at >= maxDuration || (prior && at <= prior.at)) throw new RangeError('time');
      const c = controls(free, cadence, steps, freeCadence);
      const state = prior ? advance(prior.state, prior.c, at - prior.at) : start(c, origin);
      segments.push({ at, c, state });
    }
    function at(t, hold = false) {
      if (!Number.isFinite(t) || t < 0 || t > maxDuration) throw new RangeError('time');
      const i = hold ? 0 : segments.findLastIndex((s) => s.at <= t);
      const seg = segments[i];
      return { ...readout(advance(seg.state, seg.c, t - seg.at), seg.c), i, t };
    }
    return {
      at,
      segments,
      duration: Math.max(24, Math.min(maxDuration, Math.ceil((segments.at(-1).at + 6) / 6) * 6)),
    };
  }
  function walking(st, speed, override = null) {
    const D = S.Dynamics;
    const current = st.result?.current;
    const move = S.WorldStride.motionAt(current?.events, st.minute);
    const available = move?.kind === 'walk' && move.amount >= ranges.speed[0] && move.amount <= ranges.speed[1];
    speed = check(speed ?? (available ? move.amount : 4), 'speed');
    const live = available && speed === move.amount;
    const run = live ? current : D.plan(st.person, [D.makeEvent('walk', 0, { amount: speed, duration: 6 })], 6);
    const minute = live ? st.minute : 5;
    const item = S.WorldStride.sample(run, minute);
    const data = run.data;
    const free = {
      b: data.breaths[minute],
      q: data.ventilation[minute],
      o: data.oxygen[minute],
      h: data.hr[minute],
    };
    const cadence = override?.cadence ?? item.cadence;
    if (override) {
      for (const k of channels) free[k] = check(override[k], k);
      check(cadence, 'cadence');
    }
    return {
      free: volume(free),
      item: { ...item, cadence },
      cadence,
      speed,
      live: !!live,
      custom: !!override,
      minute,
    };
  }
  S.Rhythm = Object.freeze({
    forecast,
    transfer,
    target,
    initial,
    transition,
    controls,
    start,
    advance,
    readout,
    program,
    walking,
    maxDuration,
    maxActions,
    limits,
    depthSeconds,
  });
})(globalThis.HWMStudio);
