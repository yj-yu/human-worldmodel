/* What can grouped entry and recovered masses alone tell us?
 * See MEAL_RESOLUTION.md. Bounds keep the recovered units in BOTH
 * means. Their endpoints relax the simulation within each time bin. */
(function (S) {
  'use strict';
  const widths = Object.freeze([1, 5, 15, 30, 60]);
  const tol = 1e-9;
  // Find the zeros of a quadratic from three samples in [0,1]. After
  // multiplication by recovered mass each limit is at most quadratic.
  function roots(read) {
    const c = read(0),
      u = read(0.5),
      v = read(1);
    const a = 2 * (v - u + (c - u)),
      b = v - c - a;
    const tiny = 1e-13 * Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
    if (Math.abs(a) <= tiny) return Math.abs(b) <= tiny ? [] : [-c / b];
    const d = b * b - 4 * a * c;
    if (d < 0) return [];
    const q = -0.5 * (b + Math.sign(b || 1) * Math.sqrt(d));
    return q === 0 ? [-b / (2 * a)] : [q / a, c / q];
  }
  function create(input, original, after, seconds, width = 1) {
    const n = input.length,
      end = seconds / 60;
    if (
      !widths.includes(width) ||
      !(end >= 0 && n === Math.ceil(end)) ||
      original.length !== n ||
      after.length !== n
    )
      throw RangeError('Entry bin specification');
    function moments(values) {
      let mass = 0,
        time = 0,
        radius = 0;
      for (let i = 0; i < n; i++) {
        const v = values[i];
        if (!(Number.isFinite(v) && v >= 0 && v <= input[i] + 2e-7))
          throw RangeError('Entry recovery outside input');
        const l = Math.floor(i / width) * width,
          h = (Math.min(l + width, end) - l) / 2;
        mass += v;
        time += v * (l + h);
        radius += v * h;
      }
      return { mass, time, radius };
    }
    const all = moments(input),
      a = moments(original),
      b = moments(after);
    const mean = all.mass > 0 ? all.time / all.mass : null;
    const mix = (f, k) => (1 - f) * a[k] + f * b[k];
    function limits(f) {
      const mass = mix(f, 'mass');
      if (!(mass > 0 && mean != null)) return null;
      const r = mix(f, 'radius');
      const center = mix(f, 'time') / mass - mean;
      const spread = Math.max(0, (r / mass) * (1 - mass / all.mass) + (all.radius - r) / all.mass);
      const low = center - spread,
        high = center + spread;
      return { low, high, center, direction: high < -tol ? -1 : low > tol ? 1 : 0 };
    }
    function at(percent) {
      if (!Number.isFinite(percent) || percent < 0 || percent > 100)
        throw RangeError('Entry withdrawal range');
      return limits(percent / 100);
    }
    const windows = [];
    if (a.mass > 0 && mean != null) {
      const numerator = (f, d) => {
        const mass = mix(f, 'mass'),
          r = mix(f, 'radius');
        return mix(f, 'time') - mean * mass + d * (r + ((all.radius - 2 * r) * mass) / all.mass);
      };
      const cuts = [
        0,
        1,
        ...[-1, 1].flatMap((sign) => roots((f) => numerator(f, sign))).filter((t) => t > 0 && t < 1),
      ].sort((x, y) => x - y);
      for (let i = 1; i < cuts.length; i++) {
        const l = cuts[i - 1],
          r = cuts[i];
        if (r - l < 1e-11 || limits((l + r) / 2)?.direction !== 0) continue;
        if (windows.length && Math.abs(windows.at(-1)[1] - 100 * l) < 1e-7) windows.at(-1)[1] = 100 * r;
        else windows.push([100 * l, 100 * r]);
      }
    }
    return { at, windows, width, mean };
  }
  function from(book, gate, pin, width = 1) {
    return create(book.c.input, book.c.minutes, gate.at(100).minutes, pin.t, width);
  }
  S.JetResolution = Object.freeze({ create, from, widths });
})(globalThis.HWMStudio);
