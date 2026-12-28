/* Reconstruct a nominal day between whole-minute observations. Independent of
 * wall time, meshes and the comparison study. At each boundary the upstream
 * state, targets and time constants come from Dynamics' ordinary step. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const bounded = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const frac = (x) => x - Math.floor(x);
  function value(term, t) {
    const { from, to, tau } = term;
    // A switch from a calibrated cycle to another effort resets a correction
    // in one discrete step. No time constant was estimated for this reset.
    if (tau === null) return from + (to - from) * t;
    return t === 0 ? from : to + (from - to) * Math.exp(-t / tau);
  }
  // The antiderivatives use minutes. A rate in beats/min integrates to
  // beats. expm1 keeps tiny seeks close to an interval boundary stable.
  function area(term, t) {
    const { from, to, tau } = term;
    if (tau === null) return t * (from + 0.5 * (to - from) * t);
    return to * t - (from - to) * tau * Math.expm1(-t / tau);
  }
  function squareArea(term, t) {
    const { from, to, tau } = term;
    const d = from - to;
    return (
      to * to * t - 2 * to * d * tau * Math.expm1(-t / tau) - 0.5 * d * d * tau * Math.expm1((-2 * t) / tau)
    );
  }
  const drive = (u) => u * (17 + 13 * u);
  // With a negative cycling correction only, the breathing drive can touch
  // zero. Each summand is monotone within the interval. Use endpoint bounds
  // to integrate signed pieces exactly, subdividing only uncertain pieces.
  function breathsAdded(c, u, t) {
    const integral = (x) => area(c, x) + 17 * area(u, x) + 13 * squareArea(u, x);
    function piece(a, b, ca, cb, ua, ub, depth) {
      const top = Math.max(ca, cb) + Math.max(ua, ub);
      if (top <= 0 || b === a) return 0;
      if (Math.min(ca, cb) + Math.min(ua, ub) >= 0) return Math.max(0, integral(b) - integral(a));
      const m = (a + b) * 0.5,
        cm = value(c, m),
        um = drive(value(u, m));
      if ((b - a) * top < 1e-13 || depth >= 28) return (b - a) * Math.max(0, cm + um);
      return piece(a, m, ca, cm, ua, um, depth + 1) + piece(m, b, cm, cb, um, ub, depth + 1);
    }
    if (c.from >= 0 && c.to >= 0) return Math.max(0, integral(t));
    return piece(0, t, c.from, value(c, t), drive(u.from), drive(value(u, t)), 0);
  }
  // Integrate the additional oxygen equivalent above 65% of reserve. The
  // main simulation caps reserve below one, so there is at most one crossing.
  function highDemand(u, t) {
    const threshold = 0.65;
    const a = u.from,
      b = value(u, t);
    if (Math.max(a, b) <= threshold) return 0;
    const primitive = (x) => squareArea(u, x) - threshold * area(u, x);
    if (Math.min(a, b) >= threshold) return primitive(t);
    const k = bounded(-u.tau * Math.log((threshold - u.to) / (a - u.to)), 0, t);
    return Math.max(0, a < threshold ? primitive(t) - primitive(k) : primitive(k));
  }
  const totals = ['beats', 'breathCount', 'oxygenL', 'airL', 'steps'];
  function integrate(bin, person, t) {
    const { pulse, walk, cycle, uptake, heat, stress } = bin;
    const extra = 4 * area(stress, t) + 1.8 * area(heat, t);
    const ml = (person.fitness - 3.5) * person.mass;
    const net = Math.max(0, ml * area(uptake, t));
    return {
      beats: area(pulse, t),
      breathCount: person.breaths * t + area(walk, t) + extra + breathsAdded(cycle, uptake, t),
      oxygenL: (3.5 * person.mass * t + net) / 1000,
      airL:
        (person.tidal * (person.breaths * t + extra) + 25 * net + ml * (8 / 0.35) * highDemand(uptake, t)) /
        1000,
      steps: bin.cadence * t,
    };
  }
  function compile(run) {
    const { n, person, data } = run;
    const { intervals, activationAt } = D.cardioIntervals(run);
    const duration = n * 60;
    const prefix = [Object.fromEntries(totals.map((key) => [key, 0]))];
    for (let i = 0; i < n; i++) {
      const bin = intervals[i];
      bin.cadence = data.stepRate[i + 1];
      const change = integrate(bin, person, 1);
      for (const key of totals) change[key] += prefix[i][key];
      prefix.push(change);
    }
    function locate(seconds) {
      if (!Number.isFinite(seconds)) throw new RangeError('Seconds must be finite');
      const s = bounded(seconds, 0, duration);
      const index = Math.min(n - 1, Math.floor(s / 60));
      return { s, index, t: (s - index * 60) / 60, bin: intervals[index] };
    }
    function count({ index, t, bin }) {
      if (t === 0) return { ...prefix[index] };
      if (t === 1) return { ...prefix[index + 1] };
      const a = integrate(bin, person, t);
      for (const key of totals) a[key] += prefix[index][key];
      return a;
    }
    function frame(seconds) {
      const loc = locate(seconds);
      const { index, t, bin, s } = loc;
      const sum = count(loc);
      const { mass } = person;
      const hr = value(bin.pulse, t);
      const u = value(bin.uptake, t),
        net = (person.fitness - 3.5) * u;
      const stress = value(bin.stress, t),
        warmth = value(bin.heat, t);
      const extra = 4 * stress + 1.8 * warmth;
      const walking = value(bin.walk, t);
      const cycling = value(bin.cycle, t);
      const breaths = person.breaths + walking + Math.max(0, cycling + drive(u)) + extra;
      const { tidal, ventilation } = D.breathVolumes(
        person.tidal,
        person.breaths,
        breaths,
        (net * mass) / 1000,
        u,
        extra,
      );
      const flow =
        person.flow +
        (person.flowGain * net * mass) / 1000 +
        0.9 * stress +
        0.7 * warmth +
        0.18 * activationAt(index + t);
      return {
        seconds: s,
        minute: Math.floor(s / 60),
        interval: index,
        hr,
        oxygen: 3.5 + net,
        breaths,
        tidal,
        ventilation,
        flow,
        stroke: (1000 * flow) / hr,
        o2Pulse: ((3.5 + net) * mass) / hr,
        cadence: s === duration ? 0 : bin.cadence,
        beat: frac(sum.beats),
        breath: frac(sum.breathCount),
        ...sum,
        cycleReset: bin.cycle.tau === null && bin.cycle.from !== 0,
      };
    }
    function between(from, to) {
      const a = count(locate(from)),
        b = count(locate(to));
      for (const key of totals) b[key] -= a[key];
      return b;
    }
    // Invert the phase integral, not the instantaneous rate. This keeps
    // beat ticks attached to the same contraction after a seek or speed change.
    function crossing(key, target) {
      if (!['beats', 'breathCount', 'steps'].includes(key) || !Number.isFinite(target))
        throw new RangeError('Crossing');
      if (target < 0 || target > prefix[n][key]) return null;
      if (target === 0) return 0;
      let l = 0,
        r = n;
      while (l + 1 < r) {
        const m = (l + r) >> 1;
        if (prefix[m][key] < target) l = m;
        else r = m;
      }
      const bin = intervals[l],
        offset = target - prefix[l][key];
      if (target === prefix[r][key]) return 60 * r;
      if (key === 'steps') return 60 * (l + offset / bin.cadence);
      let a = 0,
        b = 1;
      for (let i = 0; i < 33; i++) {
        const t = (a + b) * 0.5;
        const y = key === 'beats' ? area(bin.pulse, t) : integrate(bin, person, t).breathCount;
        if (y < offset) a = t;
        else b = t;
      }
      return 60 * (l + 0.5 * (a + b));
    }
    return Object.freeze({ duration, frame, between, crossing });
  }
  S.CardioClock = Object.freeze({ compile });
})(globalThis.HWMStudio);
