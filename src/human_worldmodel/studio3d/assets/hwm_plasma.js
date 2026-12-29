/* Ideal glucose number density and a periodic, dilute reference suspension.
 * This clock does not advance the metabolism, and there is no organ feedback.
 * Unit choices and solution references are in tools/atlas/GLUCOPYRANOSE.md. */
(function (S) {
  'use strict';
  const mg = 18.0156,
    example = 18.0182,
    NA = 6.02214076e23,
    diffusivity = 0.67;
  const solids = S.GlucopyranoseData;
  const { floor, round, sqrt, log, sin, cos, PI } = Math;
  const sizes = [10, 20, 30, 50];
  function sample(mmol, side = 50) {
    if (!Number.isFinite(mmol) || mmol < 0 || !sizes.includes(side))
      throw new RangeError('Invalid concentration or volume');
    const volume = side ** 3 * 1e-24,
      mean = mmol * 1e-3 * NA * volume,
      n = round(mean);
    if (n > 12000) throw new RangeError('Microscope range');
    // A balanced series retains its prefix as the concentration changes.
    const alpha = round(n * 0.36);
    return { side, mmol, mg: mg * mmol, volume, mean, n, alpha, beta: n - alpha };
  }
  function uniform(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normal(rand) {
    let saved;
    return () => {
      if (saved !== undefined) {
        const value = saved;
        saved = undefined;
        return value;
      }
      const a = rand() * 2 * PI,
        r = sqrt(-2 * log(1 - rand()));
      saved = r * sin(a);
      return r * cos(a);
    };
  }
  const wrap = (u, side) => u - side * floor(u / side + 0.5);
  function rotation(x, y, z) {
    const cx = cos(x),
      sx = sin(x),
      cy = cos(y),
      sy = sin(y),
      cz = cos(z),
      sz = sin(z);
    return [
      cz * cy,
      cz * sy * sx - sz * cx,
      cz * sy * cx + sz * sx,
      sz * cy,
      sz * sy * sx + cz * cx,
      sz * sy * cx - cz * sx,
      -sy,
      cy * sx,
      cy * cx,
    ];
  }
  function rotate(r, x, y, z) {
    return [r[0] * x + r[1] * y + r[2] * z, r[3] * x + r[4] * y + r[5] * z, r[6] * x + r[7] * y + r[8] * z];
  }
  function field(side, seed = 281211) {
    const places = uniform(seed),
      gauss = normal(uniform(seed + 1)),
      points = [];
    let time = 0,
      count = 0;
    function set(mmol) {
      const state = sample(mmol, side);
      count = state.n;
      while (points.length < count) {
        const i = points.length;
        const at = () => side * (places() - 0.5);
        const x = at(),
          y = at(),
          z = at();
        const key = round(0.36 * (i + 1)) > round(0.36 * i) ? 'GLC' : 'BGC';
        // Uniform orientation in SO(3). Save the rotated ideal offsets in nm.
        const r = rotation(2 * PI * places(), Math.asin(2 * places() - 1), 2 * PI * places());
        const offsets = solids[key].map((v) => rotate(r, ...v).map((c) => c * 0.1));
        points.push({ x, y, z, r, key, offsets });
      }
      return state;
    }
    function advance(ns) {
      if (!Number.isFinite(ns) || ns < 0) throw new RangeError('Invalid microscope time');
      if (!ns) return;
      const d = sqrt(2 * diffusivity * ns);
      for (let i = 0; i < count; i++) {
        const p = points[i];
        p.x = wrap(p.x + gauss() * d, side);
        p.y = wrap(p.y + gauss() * d, side);
        p.z = wrap(p.z + gauss() * d, side);
      }
      time += ns;
    }
    return {
      points,
      side,
      set,
      advance,
      get time() {
        return time;
      },
      get count() {
        return count;
      },
    };
  }
  S.Plasma = Object.freeze({
    mg,
    example,
    NA,
    diffusivity,
    solids,
    sizes: Object.freeze(sizes),
    sample,
    rotation,
    rotate,
    field,
  });
})(globalThis.HWMStudio);
