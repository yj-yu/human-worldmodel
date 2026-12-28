/* Conditional post-bout forecasts. Input is a pair of anchors, never
 * a follow-up reading. The analysis uses 30 s means, playback uses the
 * instantaneous curve and its exact integral. See WALK_RETURN.md. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    A = S.WalkReturnData;
  const signals = ['hr', 'oxygen'];
  const methods = ['separate', 'shared', 'custom'];
  const endTime = 180;
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const limits = [
    [20, 250],
    [0.1, 150],
  ];
  function bouts(run) {
    return run.events.flatMap((e, index) => {
      if (!D.events[e.kind]?.exercise || !(e.duration > 0) || e.at + e.duration > run.n) return [];
      return [
        {
          index,
          kind: e.kind,
          start: e.at,
          end: e.at + e.duration,
          outside: e.kind !== 'walk' || e.duration < 3 || e.duration > 7 || !!e.grade,
        },
      ];
    });
  }
  function nearest(list, time) {
    let current = null,
      distance = Infinity;
    for (const e of list) {
      const gap = Math.max(0, e.start - time, time - e.end);
      if (gap < distance || (gap === distance && e.start === time)) {
        current = e;
        distance = gap;
      }
    }
    return current;
  }
  function anchors(run, bout, minute) {
    // With no exercise, start from two identical day values. A user may
    // supply both anchors explicitly without adding an event to the day.
    const start = bout?.start ?? minute,
      stop = bout?.end ?? minute;
    const point = (t) => signals.map((key) => run.data[key][t]);
    return {
      start,
      stop,
      before: point(start),
      end: point(stop),
      mass: run.person.mass,
      breaths: run.data.breaths[stop],
      tidal: run.data.tidal[stop],
    };
  }
  function clampAnchor(k, value) {
    if (!Number.isFinite(value) || !limits[k]) throw Error('Invalid return anchor');
    return clip(value, ...limits[k]);
  }
  function scenario(state, method = 'fixed', custom = A.fit_seconds.separate) {
    if (method !== 'fixed' && !methods.includes(method)) throw Error('Unknown return rule');
    const constants =
      method === 'fixed' ? A.decay_seconds : method === 'custom' ? custom : A.fit_seconds[method];
    if (constants.length !== 2 || !constants.every((t) => Number.isFinite(t) && t > 0))
      throw Error('Invalid time constant');
    const b = state.before,
      e = state.end;
    const tau = signals.map((_, j) => (e[j] < b[j] ? A.rise_seconds[j] : constants[j]));
    const value = (j, t) => b[j] + (e[j] - b[j]) * Math.exp(-t / tau[j]);
    const amount = (j, t) => (b[j] * t + (e[j] - b[j]) * tau[j] * -Math.expm1(-t / tau[j])) / 60;
    const mean = (j, at) => {
      if (!(at >= 15)) throw Error('Recovery window starts before the stop');
      return 2 * (amount(j, at + 15) - amount(j, at - 15));
    };
    function frame(t) {
      const beats = amount(0, t);
      // VO2 in mL/kg/min times the profile mass, integrated in minutes.
      // It is whole-body uptake. Neither lung volume nor arterial saturation.
      const litres = (amount(1, t) * state.mass) / 1000;
      return { hr: value(0, t), oxygen: value(1, t), beats, litres, phase: beats % 1 };
    }
    // Cumulative beats increase strictly at positive HR. Locate real
    // beat boundaries in elapsed seconds once for the rolling beat ruler.
    function ticks(until = endTime) {
      const times = [0];
      const count = amount(0, until);
      for (let i = 1; i <= count; i++) {
        let a = times.at(-1),
          b = until;
        for (let j = 0; j < 31; j++) {
          const m = 0.5 * (a + b);
          if (amount(0, m) < i) a = m;
          else b = m;
        }
        times.push((a + b) * 0.5);
      }
      return times;
    }
    return { method, tau, value, amount, mean, frame, ticks };
  }
  // Fraction retained in the 45–75 s window for z = exp(-30 / tau).
  function retention(z) {
    return z === 1 ? 1 : z === 0 ? 0 : (z * Math.sqrt(z) * (z - 1)) / Math.log(z);
  }
  function projection(b, e, u, v) {
    const d = Math.abs(e - b),
      dir = e >= b ? 1 : -1;
    const mid = dir * ((u + v) / 2 - b),
      gap = (dir * (u - v)) / 2,
      center = clip(mid, 0, d);
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 48; i++) {
      const z = (lo + hi) / 2;
      if (d * retention(z) * (1 + z) < 2 * center) lo = z;
      else hi = z;
    }
    const z = (lo + hi) / 2;
    const edge = center === 0 || center === d ? 0 : 0.5 * d * retention(z) * (1 - z);
    const gapFit = clip(gap, 0, edge);
    const outside = Math.abs(mid - center);
    return {
      single: outside + Math.abs(gap - edge),
      mixture: outside + Math.abs(gap - gapFit),
      nearest: [b + dir * (center + gapFit), b + dir * (center - gapFit)],
    };
  }
  // This retrospective check never feeds back into the forecasts. Minimize
  // the maximum absolute correction to two (or all four) summaries.
  function compatibility(b, e, u, v) {
    if (![b, e, u, v].every(Number.isFinite)) throw Error('Missing recovery summary');
    const pair = projection(b, e, u, v);
    let lo = 0,
      hi = pair.mixture;
    for (let i = 0; i < 42; i++) {
      const eps = (lo + hi) / 2;
      const up = b - eps <= e + eps && projection(b - eps, e + eps, u, v).mixture <= eps;
      const down = e - eps <= b + eps && projection(b + eps, e - eps, u, v).mixture <= eps;
      if (up || down) hi = eps;
      else lo = eps;
    }
    return { ...pair, movable: hi };
  }
  S.WalkReturn = Object.freeze({
    signals,
    methods,
    endTime,
    limits,
    bouts,
    nearest,
    anchors,
    clampAnchor,
    scenario,
    retention,
    compatibility,
  });
})(globalThis.HWMStudio);
