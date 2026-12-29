/* One evenly sampled respiratory trace and a single binary QRS channel.
 * This module does not read files, send requests or use persistent storage.
 * Match the native sample boundaries in tools/evidence/beat_model.py. */
(function (S) {
  'use strict';
  const fileLimit = 48 * 1024 * 1024;
  function fail(code) {
    throw RangeError('beat-' + code);
  }
  function clock(rate) {
    if (!Number.isInteger(rate) || rate < 4 || rate > 5000) fail('rate');
  }
  function valid(v) {
    return typeof v === 'number' && (Number.isNaN(v) || Math.abs(v) <= 1e9);
  }
  const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/;
  function parse(text, rate) {
    clock(rate);
    if (typeof text !== 'string' || text.length > fileLimit) fail('length');
    const e = text.indexOf('\n');
    if (e < 0 || text.slice(0, e).trim().toLowerCase() !== 'resp,beat') fail('header');
    const resp = new Float64Array(300 * rate);
    const beats = [];
    let n = 0,
      pos = e + 1;
    // Read one line at a time. Splitting an entire 5 kHz file into arrays
    // of strings incurs considerable extra memory on mobile browsers.
    while (pos < text.length) {
      let end = text.indexOf('\n', pos);
      if (end < 0) end = text.length;
      if (n >= resp.length) fail('length');
      if (end - pos > 96) fail('row');
      const row = text.slice(pos, end).trim();
      const i = row.indexOf(',');
      if (i < 0) fail('row');
      const value = row.slice(0, i).trim(),
        tag = row.slice(i + 1).trim();
      if (value && !decimal.test(value)) fail('row');
      if (tag !== '0' && tag !== '1') fail('row');
      const amplitude = value ? Number(value) : NaN;
      if (!valid(amplitude)) fail('row');
      resp[n] = amplitude;
      if (tag === '1') {
        if (beats.length >= 3000) fail('beats');
        beats.push(n);
      }
      n++;
      pos = end + 1;
    }
    if (!n) fail('length');
    return { rate, resp: resp.subarray(0, n), beats };
  }
  function rows({ rate, resp, beats }) {
    clock(rate);
    const N = resp.length;
    if (!N || N > 300 * rate) fail('length');
    if (beats.length > 3000) fail('beats');
    const sums = new Float64Array(N + 1),
      gaps = new Uint32Array(N + 1);
    const base = Number.isFinite(resp[0]) ? resp[0] : 0;
    for (let i = 0; i < N; i++) {
      const v = resp[i];
      if (!valid(v)) fail('row');
      const missing = Number.isNaN(v);
      sums[i + 1] = sums[i] + (missing ? 0 : v - base);
      gaps[i + 1] = gaps[i] + Number(missing);
    }
    for (let i = 0; i < beats.length; i++) {
      const t = beats[i];
      if (!Number.isInteger(t) || t < 0 || t >= N || (i && t <= beats[i - 1])) fail('beats');
    }
    const short = Math.round(rate / 4),
      long = rate * 6;
    const lags = [1, 3, 5, 7].map((x) => Math.round((x * rate) / 4));
    const windows = lags.concat(lags.map((x) => x + 10 * rate));
    function contrast(end) {
      if (end < long || gaps[end] !== gaps[end - long]) return NaN;
      return (sums[end] - sums[end - short]) / short - (sums[end] - sums[end - long]) / long;
    }
    const ms = (i) => ((beats[i + 1] - beats[i]) * 1000) / rate;
    const block = () => ({ triggers: 0, available: 0, rows: [] });
    const train = block(),
      test = block();
    for (let i = 0; i < beats.length; i++) {
      const sample = beats[i];
      if (sample < rate * 20 || sample >= rate * 260) continue;
      const dest = sample < rate * 120 ? train : test;
      dest.triggers++;
      if (i + 1 === beats.length || (dest === train && beats[i + 1] >= 120 * rate)) continue;
      dest.available++;
      if (i < 12) continue;
      const values = windows.map((lag) => contrast(sample - lag));
      if (values.some((x) => !Number.isFinite(x))) continue;
      const history = Array.from({ length: 12 }, (_, j) => ms(i - j - 1));
      dest.rows.push({ sample, history, fresh: values.slice(0, 4), delayed: values.slice(4), target: ms(i) });
    }
    return { rate, train, test };
  }
  // Generate actual threshold crossings of a noisy oscillator, with a
  // separately sampled respiration channel. A delay after calibration
  // affects only the virtual belt. It cannot change the hidden beat times.
  function synthetic({
    hr = 70,
    rate = 14,
    gain = 0.04,
    peak = 0.205,
    lag = 0,
    fs = 250,
    noise = 18,
    seed = 271,
  } = {}) {
    clock(fs);
    if (
      ![hr, rate, gain, peak, lag, noise, seed].every(Number.isFinite) ||
      hr < 20 ||
      hr > 300 ||
      rate < 1 ||
      rate > 120 ||
      gain < 0 ||
      gain > 0.2 ||
      peak < 0 ||
      peak > 1 ||
      lag < 0 ||
      lag > 5 ||
      noise < 0 ||
      noise > 90
    )
      fail('parameters');
    const resp = new Float64Array(fs * 300),
      beats = [];
    const a = 2 * Math.PI;
    let state = seed >>> 0;
    const rand = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const phase = (t) => (t * rate) / 60 + 0.11 * Math.sin((a * t) / 31) + 0.18 * Math.sin((a * t) / 71);
    let cycle = 0.3,
      threshold = 1;
    for (let i = 0; i < resp.length; i++) {
      const t = i / fs,
        instant = t < 120 ? t : t - lag;
      const swing = 0.9 + 0.12 * Math.sin((a * instant) / 49);
      resp[i] =
        swing * S.Lung.sample({ inspiratory: 0.41, seconds: 60 / rate, depth: 1 }, phase(instant)).fraction +
        0.025 * (rand() - 0.5);
      const pulse = 1 + gain * Math.cos(a * (phase(t) - peak));
      cycle += ((hr / 60) * pulse * (1 + 0.018 * Math.sin((a * t) / 67))) / fs;
      if (cycle >= threshold) {
        beats.push(i);
        cycle -= threshold;
        const residual = Math.sqrt(3) * (rand() + rand() + rand() + rand() - 2) * noise;
        threshold = 1 + Math.max(-0.4, Math.min(0.4, (residual * hr) / 60000));
      }
    }
    return { rate: fs, resp, beats };
  }
  function example(input) {
    const { resp, beats } = input;
    if (resp.length > 150000) fail('length');
    let j = 0;
    const lines = ['resp,beat'];
    for (let i = 0; i < resp.length; i++) {
      const beat = beats[j] === i;
      if (beat) j++;
      lines.push((Number.isNaN(resp[i]) ? '' : resp[i]) + ',' + Number(beat));
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.BeatRows = Object.freeze({ parse, rows, synthetic, example, fileLimit });
})(globalThis.HWMStudio);
