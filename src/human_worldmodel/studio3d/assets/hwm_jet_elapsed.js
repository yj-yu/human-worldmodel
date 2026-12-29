/* Continuous elapsed time for the existing well-mixed, piecewise
 * linear pool. The sample is fixed. This never changes a flow, the
 * trajectory, or the delivery clock. See MEAL_CONTINUOUS.md. */
(function (S) {
  'use strict';
  // Gauss-Legendre, eight nodes on [-1,1]. Split at the breakpoints
  // of both the renal clock and the lagged input clock before use.
  const x = [
    -0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498, 0.1834346424956498,
    0.525532409916329, 0.7966664774136267, 0.9602898564975363,
  ];
  const w = [
    0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.362683783378362, 0.362683783378362,
    0.3137066458778873, 0.2223810344533745, 0.1012285362903763,
  ];
  // H = integral(input / pool). Old fraction, rather than old mass,
  // is attenuated by exp(-H). Time arguments below are in seconds.
  function within(z, t) {
    const s = (t - z.a) / z.dt;
    return z.flat ? z.ratio * s : z.multiplier * Math.log1p(z.delta * s);
  }
  function fraction(z, h) {
    return z.open + (z.open - z.source) * Math.expm1(-h);
  }
  function prepare(clock) {
    const { steps, r, massKg } = clock;
    if (!(steps.length > 0 && Number.isFinite(massKg) && massKg > 0 && r >= 0 && r <= 5))
      throw RangeError('Invalid continuous clock');
    let f = 0,
      prefix = 0,
      previous = 0;
    return steps.map((piece) => {
      const { a, b, b0, b1, supply, marked, urine, l, r: right, m } = piece;
      const dt = b - a,
        input = supply + (massKg * r * dt) / 60;
      if (
        !(
          dt > 0 &&
          a === previous &&
          b0 > 0 &&
          b1 > 0 &&
          marked >= 0 &&
          marked <= input &&
          urine >= 0 &&
          l >= 0 &&
          right >= 0 &&
          l + right <= 1 + 1e-10 &&
          Number.isInteger(m) &&
          m >= 0 &&
          m < clock.n
        )
      )
        throw RangeError('Invalid flux segment');
      const change = b1 - b0,
        ratio = input / b0,
        delta = change / b0,
        flat = Math.abs(delta) < 1e-14;
      const z = {
        a,
        b,
        dt,
        m,
        b0,
        b1,
        open: f,
        prefix,
        ratio,
        delta,
        flat,
        multiplier: flat ? 0 : input / change,
        source: input ? marked / input : 0,
        rate: (urine * (l + right)) / dt,
      };
      const h = within(z, b);
      prefix += h;
      f = fraction(z, h);
      if (!(Number.isFinite(prefix) && Number.isFinite(z.rate) && f >= -1e-12 && f <= 1 + 1e-12))
        throw RangeError('Invalid pool fraction');
      previous = b;
      return z;
    });
  }
  // At loss time t, keep only the fraction already present at
  // s = t - lag. No later label contributes to this integral.
  function measure(steps, lag, byMinute) {
    let i = 0,
      j = 0,
      total = 0;
    while (i < steps.length && j < steps.length) {
      const early = steps[i],
        exit = steps[j],
        stop = early.b + lag;
      const a = Math.max(early.a + lag, exit.a),
        b = Math.min(stop, exit.b);
      if (b > a && exit.rate > 0 && (early.open > 0 || early.source > 0)) {
        const mid = (a + b) * 0.5,
          half = (b - a) * 0.5;
        const prior = early.prefix - exit.prefix;
        let sum = 0;
        for (let k = 0; k < x.length; k++) {
          const t = mid + half * x[k];
          const h = within(early, t - lag);
          const loss = prior + h - within(exit, t);
          sum += w[k] * fraction(early, h) * Math.exp(Math.min(0, loss));
        }
        const value = half * exit.rate * sum;
        if (byMinute) byMinute[exit.m] += value;
        total += value;
      }
      if (stop <= exit.b) i++;
      if (exit.b <= stop) j++;
    }
    return total;
  }
  // Retained renal mass after t per unit of marked fraction at t,
  // with no new label. A reverse sweep shares all future work between
  // frames. Restricting to this sample does not reweight surviving
  // entry times relative to one another in a homogeneous pool.
  function future(z, t, h) {
    const half = (z.b - t) * 0.5,
      mid = (z.b + t) * 0.5;
    let collected = 0;
    if (z.rate && half)
      for (let k = 0; k < x.length; k++) {
        collected += w[k] * Math.exp(h - within(z, mid + half * x[k]));
      }
    return collected * half * z.rate + z.after * Math.exp(h - within(z, z.b));
  }
  function inventory(steps) {
    let after = 0;
    for (let j = steps.length - 1; j >= 0; j--) {
      const z = steps[j];
      z.after = after;
      after = future(z, z.a, 0);
    }
    const locate = (t) => {
      let a = 0,
        b = steps.length - 1;
      while (a < b) {
        const m = (a + b) >>> 1;
        if (steps[m].b <= t) a = m + 1;
        else b = m;
      }
      return steps[a];
    };
    const end = steps.at(-1).b;
    return (at) => {
      if (!(at >= 0 && at <= end && Number.isFinite(at))) throw RangeError('Inventory time');
      const z = locate(at),
        h = within(z, at),
        f = fraction(z, h);
      const pool = z.b0 + ((z.b1 - z.b0) * (at - z.a)) / z.dt;
      const mg = pool * f,
        retained = f * future(z, at, h);
      // The share is conditional on a nonempty marked stock.
      function share(age) {
        if (!(Number.isFinite(age) && age >= 0)) throw RangeError('Inventory age');
        if (!mg) return null;
        if (!age) return 1;
        if (age >= at) return 0;
        const time = at - age,
          early = locate(time);
        const g = within(early, time);
        const value = (fraction(early, g) * Math.exp(early.prefix - z.prefix + g - h)) / f;
        if (!(value >= -1e-10 && value <= 1 + 1e-9)) throw RangeError('Inventory share');
        return Math.max(0, Math.min(1, value));
      }
      return { at, pool, mg, retained, share };
    };
  }
  function create(clock) {
    const { n, mg } = clock;
    if (!(Number.isInteger(n) && n > 0 && mg > 0 && Number.isFinite(mg)))
      throw RangeError('Empty continuous sample');
    const steps = prepare(clock),
      end = steps.at(-1).b;
    const zero = measure(steps, 0);
    if (!(Math.abs(zero - mg) <= 1e-9 * mg + 1e-12 && zero > 0)) throw RangeError('Continuous tail balance');
    function evaluate(seconds, byMinute) {
      if (!(Number.isFinite(seconds) && seconds >= 0)) throw RangeError('Invalid delay');
      if (seconds >= end) return 0;
      const share = measure(steps, seconds, byMinute) / zero;
      if (!(share >= 0 && share <= 1 + 1e-9)) throw RangeError('Invalid tail share');
      return Math.min(1, share);
    }
    function tail(seconds) {
      return evaluate(seconds);
    }
    function profile(seconds) {
      const renal = new Float64Array(n);
      const share = evaluate(seconds, renal);
      return { seconds, share, renal, mg: zero * share };
    }
    // A discrete median restricts its continuous counterpart to
    // a two-minute bracket. Fall back to the full horizon for ties.
    let cached;
    function median(bin) {
      if (cached != null) return cached;
      let lo = 0,
        hi = end;
      if (Number.isInteger(bin) && bin >= 0 && bin < n) {
        const a = Math.max(0, (bin - 1) * 60),
          b = Math.min(end, (bin + 1) * 60);
        if (tail(a) > 0.5 && tail(b) <= 0.5) {
          lo = a;
          hi = b;
        }
      }
      while (hi - lo > 1e-6) {
        const mid = (lo + hi) * 0.5;
        if (tail(mid) > 0.5) lo = mid;
        else hi = mid;
      }
      cached = (lo + hi) * 0.5;
      return cached;
    }
    return { n, mg: zero, end, tail, profile, median, inventory: inventory(steps) };
  }
  // Controllers share one immutable specimen clock per pinned sample.
  const clocks = new WeakMap();
  function cached(clock) {
    if (!clocks.has(clock)) clocks.set(clock, create(clock));
    return clocks.get(clock);
  }
  S.JetElapsed = Object.freeze({ create, cached });
})(globalThis.HWMStudio);
