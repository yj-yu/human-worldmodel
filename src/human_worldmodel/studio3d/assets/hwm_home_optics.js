/* Window-local 8 s optical pulse demonstration. See tools/evidence/OPTICAL.md.
 * Only the illustrative signal generator reads the body's clock and rates.
 * The estimators see four 32 Hz channels, never a label or activity name. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const rate = 32,
    size = 256,
    first = 40,
    last = 210,
    count = last - first + 1,
    tau = Math.PI * 2;
  // Frozen on the exercise dataset in 9c79c95 before scoring PPG-DaLiA.
  const fit = {
    mean: [0.4773042444, 0.8563772494, 0.0830659944, 0.2443465037, 0.341640037, 0.3568044826, 0.4172350899],
    scale: [0.2205491265, 0.2408656293, 0.0928310944, 0.3261118585, 0.2221176339, 0.1153896972, 0.1345710017],
    intercept: -4.1235354048,
    coefficient: [
      -14.7838881727, 0.6413172356, 2.3414285701, -22.6856057817, 5.3667182615, -9.1239662626, 14.2515554776,
    ],
    median: 104.0180586907,
  };
  const types = Object.freeze(['optical', 'discount', 'learned']);
  let kernel;
  function tables() {
    if (kernel) return kernel;
    const cos = new Float64Array(size * count),
      sin = new Float64Array(size * count);
    for (let j = 0; j < size; j++) {
      const hann = 0.5 - 0.5 * Math.cos((tau * j) / (size - 1));
      for (let b = 0; b < count; b++) {
        const p = (tau * j * (first + b)) / (60 * rate);
        cos[b * size + j] = hann * Math.cos(p);
        sin[b * size + j] = hann * Math.sin(p);
      }
    }
    kernel = { cos, sin };
    return kernel;
  }
  function spectrum(signal, out) {
    const mid = (size - 1) / 2,
      x = new Float64Array(size);
    let sum = 0,
      moment = 0,
      square = 0,
      same = true;
    for (let j = 0; j < size; j++) {
      const a = signal[j];
      if (!Number.isFinite(a)) throw new RangeError('missing sensor');
      same &&= a === signal[0];
      sum += a;
      moment += (a - signal[0]) * (j - mid);
      square += (j - mid) ** 2;
    }
    if (same) return false;
    const mean = sum / size,
      slope = moment / square,
      { cos, sin } = tables();
    for (let j = 0; j < size; j++) x[j] = signal[j] - mean - slope * (j - mid);
    for (let b = 0; b < count; b++) {
      let re = 0,
        im = 0;
      for (let j = 0; j < size; j++) {
        re += x[j] * cos[b * size + j];
        im += x[j] * sin[b * size + j];
      }
      out[b] += re * re + im * im;
    }
    return true;
  }
  function normalize(power) {
    const hi = Math.max(...power);
    if (hi > 0) for (let i = 0; i < count; i++) power[i] /= hi;
    return power.indexOf(Math.max(...power));
  }
  function concentration(power, bin) {
    let total = 0,
      near = 0;
    for (let j = 0; j < count; j++) {
      total += power[j];
      if (Math.abs(j - bin) <= 5) near += power[j];
    }
    return total > 0 ? near / total : 0;
  }
  function estimate(channels) {
    if (channels?.length !== 4 || channels.some((v) => v?.length !== size))
      throw new RangeError('optical window');
    const p = new Float64Array(count),
      a = new Float64Array(count);
    if (!spectrum(channels[0], p)) throw new RangeError('flat optical signal');
    for (let i = 1; i <= 3; i++) spectrum(channels[i], a);
    const u = normalize(p),
      peak = normalize(a);
    const discount = p.map((v, i) => v / (1 + 9 * a[i]));
    const v = discount.indexOf(Math.max(...discount));
    const d = (v - u) / (last - first);
    const x = [p[v], a[u], a[v], d, Math.abs(d), concentration(p, u), concentration(a, peak)];
    const gain = x.reduce(
      (sum, f, i) => sum + ((f - fit.mean[i]) * fit.coefficient[i]) / fit.scale[i],
      fit.intercept,
    );
    const change = Math.abs(u - v) > 5 && gain > 0;
    return {
      optical: u + first,
      discount: v + first,
      learned: (change ? v : u) + first,
      gain,
      change,
      p,
      a,
      features: x,
    };
  }
  // Unitless illustration, no captured signal. The reflected wave and
  // respiratory modulation have intentionally fixed, illustrative shapes.
  function sample({ hr, breaths, cadence, artifact }) {
    if (
      ![hr, breaths, cadence, artifact].every(Number.isFinite) ||
      hr <= 0 ||
      breaths <= 0 ||
      cadence < first ||
      cadence > last ||
      artifact < 0 ||
      artifact > 200
    )
      throw new RangeError('pulse settings');
    const channels = Array.from({ length: 4 }, () => new Float64Array(size));
    const clean = new Float64Array(size),
      arm = new Float64Array(size);
    const r = artifact / 100;
    for (let j = 0; j < size; j++) {
      const t = j / rate;
      const lung = Math.sin((tau * t * breaths) / 60);
      const beat = (tau * t * hr) / 60 + 0.13 * lung;
      const phase = (tau * t * cadence) / 60 + 0.15 * Math.sin(2.5 * t + 0.41);
      clean[j] =
        (1 + 0.073 * lung) *
          (Math.sin(beat - 0.22) +
            0.394 * Math.sin(2 * beat - 0.88) +
            0.188 * Math.sin(3 * beat - 1.16) +
            0.125 * Math.sin(4 * beat - 1.33)) +
        0.16 * lung;
      arm[j] = r * (Math.sin(phase) + 0.27 * Math.cos(2 * phase - 0.48));
      channels[0][j] =
        clean[j] + arm[j] + 0.031 * Math.sin(53.25 * t) + 0.028 * Math.cos(39.7 * t + 0.3) + 0.018 * t;
      channels[1][j] = r * 0.48 * Math.cos(phase);
      channels[2][j] = r * (0.28 * Math.sin(phase - 0.34) + 0.2 * Math.cos(2 * phase));
      channels[3][j] = 1 + r * 0.27 * Math.sin(phase - 0.9);
    }
    const read = estimate(channels);
    return { hr, breaths, cadence, artifact, channels, arm, clean, ...read };
  }
  function csv(x, minute, key) {
    const fields = [
      'simulation_minute',
      'sample_seconds',
      'body_hr_bpm',
      'body_breaths_per_min',
      'motion_per_min',
      'assumed_motion_percent',
      'clean_relative',
      'motion_relative',
      'optical_relative',
      'ax_relative',
      'ay_relative',
      'az_relative',
      'optical_bpm',
      'discount_bpm',
      'learned_bpm',
      'displayed_method',
    ];
    const out = [fields.join(',')];
    for (let j = 0; j < size; j++) {
      const values = [
        minute,
        j / rate,
        x.hr,
        x.breaths,
        x.cadence,
        x.artifact,
        x.clean[j],
        x.arm[j],
        ...x.channels.map((v) => v[j]),
        ...types.map((k) => x[k]),
      ];
      out.push(
        [...values.map((v) => String(+v.toFixed(8))), types.includes(key) ? key : 'optical'].join(','),
      );
    }
    return new Blob([out.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeOptics = Object.freeze({ rate, size, first, last, types, sample, estimate, csv });
})(globalThis);
