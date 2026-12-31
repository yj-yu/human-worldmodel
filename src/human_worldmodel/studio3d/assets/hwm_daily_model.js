/* Models frozen on HARTH before external evaluation. Six values per
 * sample, in g. Fourier coefficients never depend on a later block. */
(function (S) {
  'use strict';
  const { deep, check, exact, avg, linear, sub } = S.EffortMath;
  const { activity, change } = deep(S.DailyData);
  const modes = ['back', 'pair', 'future'];
  const width = 150;
  const bands = [1, 3, 6, 12, 30];
  const cache = [];
  function projection(k) {
    if (!cache[k]) {
      const c = new Float64Array(width),
        s = new Float64Array(width);
      for (let i = 0; i < width; i++) {
        const t = (2 * Math.PI * i * k) / width;
        c[i] = Math.cos(t);
        s[i] = Math.sin(t);
      }
      cache[k] = [c, s];
    }
    return cache[k];
  }
  function series(x, row) {
    let total = 0,
      low = x[0],
      high = low,
      diff = 0;
    for (let i = 0; i < width; i++) {
      const v = x[i];
      total += v;
      low = Math.min(low, v);
      high = Math.max(high, v);
      if (i) diff += (v - x[i - 1]) ** 2;
    }
    const mean = total / width;
    let sq = 0;
    for (let i = 0; i < width; i++) {
      x[i] -= mean;
      sq += x[i] ** 2;
    }
    row.push(mean, Math.sqrt(sq / width), low, high, Math.sqrt(diff / (width - 1)));
    for (let j = 0; j < 4; j++) {
      let power = 0;
      for (let k = bands[j]; k < bands[j + 1]; k++) {
        const [c, s] = projection(k);
        let a = 0,
          b = 0;
        for (let i = 0; i < width; i++) {
          a += x[i] * c[i];
          b += x[i] * s[i];
        }
        power += a * a + b * b;
      }
      row.push(Math.sqrt(2 * power) / width);
    }
    for (const lag of [10, 25, 50]) {
      let sum = 0;
      for (let i = lag; i < width; i++) sum += x[i] * x[i - lag];
      row.push(sum / Math.max(sq, 1e-12));
    }
    return sq;
  }
  const valid = (v) => Number.isFinite(v) && Math.abs(v) <= 32;
  function range(samples, offset, n, hz) {
    check(
      (hz === 50 || hz === 100) &&
        Array.isArray(samples) &&
        Number.isInteger(offset) &&
        offset >= 0 &&
        offset + n <= samples.length,
      'daily-block',
    );
    for (let i = offset; i < offset + n; i++) {
      check(exact(samples[i], 6) && samples[i].every(valid), 'daily-axis');
    }
  }
  function features(samples, hz = 50, offset = 0) {
    range(samples, offset, 3 * hz, hz);
    const row = [];
    for (const site of [0, 3]) {
      const signals = Array.from({ length: 4 }, () => new Float64Array(width));
      for (let i = 0; i < width; i++) {
        const index = offset + i * (hz / 50);
        let mag = 0;
        for (let j = 0; j < 3; j++) {
          const x = samples[index][site + j];
          const y = hz === 100 ? (x + samples[index + 1][site + j]) * 0.5 : x;
          signals[j][i] = y;
          mag += y * y;
        }
        signals[3][i] = Math.sqrt(mag);
      }
      const sq = signals.map((x) => series(x, row));
      for (const [a, b] of [
        [0, 1],
        [0, 2],
        [1, 2],
      ]) {
        let v = 0;
        for (let i = 0; i < width; i++) v += signals[a][i] * signals[b][i];
        row.push(v / Math.max(1e-12, Math.sqrt(sq[a] * sq[b])));
      }
    }
    return row;
  }
  function summary(row) {
    return [0, 51].map((i) => [
      Math.hypot(row[i + 1], row[i + 13], row[i + 25]),
      row[i],
      row[i + 12],
      row[i + 24],
    ]);
  }
  function standard(x, p, limit) {
    return p.center.map((c, j) => Math.max(-limit, Math.min(limit, (x[j] - c) / p.scale[j])));
  }
  function softmax(z) {
    const v = Math.max(...z);
    const p = z.map((x) => Math.exp(x - v)),
      sum = p.reduce((a, b) => a + b, 0);
    return p.map((y) => y / sum);
  }
  function predict(row, includeRaw = false) {
    check(exact(row, 102) && row.every(Number.isFinite), 'daily-features');
    const out = {};
    for (const key of modes) {
      const p = activity[key],
        z = standard(row, p, 6);
      const raw = avg(p.nets.map(([a, b, v, c]) => softmax(linear(linear(z, a, b).map(Math.tanh), v, c))));
      if (includeRaw) out[key + '_raw'] = raw;
      out[key] = softmax(raw.map((x) => p.inverse * Math.log(Math.max(1e-15, x))));
    }
    out.transition = linear(out.pair, activity.transition, Array(9).fill(0));
    return out;
  }
  function read(samples, hz = 50, offset = 0) {
    const row = features(samples, hz, offset);
    return { signal: summary(row), ...predict(row) };
  }

  // Change clock. Native sampling for each five-second RMS, including
  // high-rate streams. Each row is [RMS, mean x, mean y, mean z] per device.
  function bin(samples, hz = 50, offset = 0) {
    const n = 5 * hz;
    range(samples, offset, n, hz);
    return [0, 3].map((site) => {
      const mean = [0, 0, 0];
      for (let i = offset; i < offset + n; i++) {
        for (let j = 0; j < 3; j++) mean[j] += samples[i][site + j];
      }
      for (let j = 0; j < 3; j++) mean[j] /= n;
      let sq = 0;
      for (let i = offset; i < offset + n; i++) {
        for (let j = 0; j < 3; j++) sq += (samples[i][site + j] - mean[j]) ** 2;
      }
      return [Math.sqrt(sq / n), ...mean];
    });
  }
  const norm = (x) => Math.log1p(10 * Math.hypot(...x));
  const peak = (r) => r[0].map((_, j) => Math.max(...r.map((v) => v[j])));
  function contrast(x) {
    const tracks = [];
    for (let k = 3; k < x.length; k++) {
      const slow = sub(avg(x.slice(k, k + 3)), avg(x.slice(k - 3, k)));
      tracks.push([norm(slow), norm(sub(x[k], x[k - 1]))]);
    }
    const mid = peak(tracks.slice(3, 6));
    const out = tracks.flat().concat(mid, sub(mid, peak(tracks.slice(0, 3))));
    return tracks.length === 6 ? out : out.concat(sub(mid, peak(tracks.slice(6))));
  }
  function changes(bins, mode) {
    check(['now', 'later'].includes(mode) && exact(bins, mode === 'now' ? 9 : 12), 'daily-clock');
    check(
      bins.every((r) => exact(r, 2) && r.every((v) => exact(v, 4) && v.every(Number.isFinite) && v[0] >= 0)),
      'daily-rms',
    );
    const rms = [0, 1].map((i) => {
      const value = bins.map((row) => Math.log2(Math.max(1e-6, row[i][0])));
      const level = value.slice(0, 6).reduce((a, b) => a + b, 0) / 6;
      return contrast(value.map((x) => [Math.max(-3, Math.min(3, x - level))]));
    });
    const dir = [0, 1].map((i) => contrast(bins.map((row) => row[i].slice(1))));
    return { back: rms[0], pair: rms.concat(dir).flat() };
  }
  const dot = (z, w, b) => z.reduce((s, x, j) => s + x * w[j], b);
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  const score = (z, p) => dot(z, p.beta.slice(1), p.beta[0]);
  function detect(bins, mode) {
    const x = changes(bins, mode),
      p = change[mode];
    const old = S.OnsetData.fit[mode].waist;
    const baseline = score(standard(x.back, old, 5), old);
    const z = standard(x.pair, p.pair, 5);
    const network =
      p.pair.net.reduce((v, [a, b, w, c]) => v + sigmoid(dot(linear(z, a, b).map(Math.tanh), w, c[0])), 0) /
      p.pair.net.length;
    return {
      frozen: sigmoid(baseline),
      offset: sigmoid(baseline + p.offset),
      back: sigmoid(score(standard(x.back, p.back, 5), p.back)),
      pair: sigmoid(score(z, p.pair)),
      network,
    };
  }
  function save() {
    const { now, later } = S.OnsetData.fit;
    return (
      JSON.stringify({ activity, change, exercise: { now: now.waist, later: later.waist } }, null, 2) + '\n'
    );
  }
  S.DailyModel = deep({
    features,
    summary,
    predict,
    read,
    bin,
    changes,
    detect,
    save,
    actions: activity.activity,
  });
})(globalThis.HWMStudio);
