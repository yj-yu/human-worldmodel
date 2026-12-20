/* Replay wrist observations in their original marker coordinates.
 * Every prediction consumes just the prefix through its origin.
 * Rendered joint centers have no role in prediction or scoring. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.Reach,
    W = S.ReachWeights;
  const horizons = [200, 500, 1000];
  const methods = ['action', 'pooled', 'velocity', 'hold', 'clock'];
  const header = 't_s,wrist_x_mm,wrist_y_mm,wrist_z_mm,elbow_x_mm,elbow_y_mm,elbow_z_mm';
  const limit = 65536;
  const xyz = (a) => a.slice(0, 3);
  const error = (v, b) => Math.hypot(v[0] - b[0], v[1] - b[1], v[2] - b[2]);
  const ensure = (ok, label) => {
    if (!ok) throw new RangeError(label);
  };
  function readCSV(text) {
    ensure(typeof text === 'string' && text.length <= limit, 'size');
    const lines = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    ensure(lines.shift().trim() === header, 'header');
    ensure(lines.length >= 16 && lines.length <= 301, 'rows');
    return lines.map((line, i) => {
      const row = line.split(',').map((v) => v.trim());
      ensure(row.length === 7 && row.every((x) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)), 'number');
      const [t, ...a] = row.map(Number);
      ensure(Math.abs(t - 0.1 * i) < 1e-5, 'time');
      ensure(
        a.every((x) => Number.isFinite(x) && Math.abs(x) <= 1600),
        'markers',
      );
      return a;
    });
  }
  function writeCSV(samples) {
    return (
      header +
      '\n' +
      samples.map((p, i) => [(0.1 * i).toFixed(1), ...p.map((x) => x.toFixed(6))].join(',')).join('\n') +
      '\n'
    );
  }
  // A delay inserted AFTER the chosen sample freezes the synthetic source.
  // No forecaster is told about the delay or the selected pace.
  function synthetic(task, pace = 2, delayAt = null) {
    const seconds = W.models[task]?.durations[pace];
    ensure(Number.isInteger(pace) && Number.isFinite(seconds), 'pace');
    const count = Math.floor(seconds / W.step + 1e-8) + 1;
    ensure(delayAt == null || (Number.isInteger(delayAt) && delayAt >= 0 && delayAt < count), 'time');
    const phases = Array.from({ length: count + (delayAt == null ? 0 : 5) }, (_, i) => {
      const steps = delayAt == null ? i : i - Math.min(5, Math.max(0, i - delayAt));
      return Math.min(1, (steps * W.step) / seconds);
    });
    return { phases, samples: phases.map((t) => H.sample(task, t).x.slice(0, 6)) };
  }
  // Match the tabulated 101-point clock comparator in arm_motion.py.
  function clock(task, at) {
    const progress = Math.min(1, at / W.models[task].durations[2]) * W.bins;
    const a = Math.floor(progress),
      b = Math.min(a + 1, W.bins);
    const p = H.sample(task, a / W.bins),
      q = H.sample(task, b / W.bins);
    return xyz(p.x).map((x, k) => x + (progress - a) * (q.x[k] - x));
  }
  function predict(task, samples) {
    const tracker = H.tracker(task),
      blind = H.tracker('pooled');
    let previous;
    return samples.map((m, i) => {
      const phase = tracker.observe(i, m);
      blind.observe(i, m);
      const hold = xyz(m),
        predictions = {};
      for (const h of horizons) {
        const seconds = h / 1000;
        predictions[h] = {
          hold,
          action: tracker.forecast(h),
          pooled: blind.forecast(h),
          clock: clock(task, i * W.step + seconds),
          velocity: previous ? hold.map((x, k) => x + ((x - previous[k]) * seconds) / W.step) : null,
        };
      }
      previous = hold;
      return { phase, predictions };
    });
  }
  function evaluate(task, samples) {
    ensure(samples.length >= 16 && samples.length <= 301, 'rows');
    const track = predict(task, samples);
    // Scoring is deliberately a second pass. The first eligible origin
    // is 0.5 s and all five methods share the very same target rows.
    const stats = {};
    for (const h of horizons) {
      const delta = h / 100;
      let count = 0;
      const sums = Object.fromEntries(methods.map((k) => [k, 0]));
      for (let i = 5; i + delta < samples.length; i++) {
        count++;
        for (const k of methods) sums[k] += error(samples[i + delta], track[i].predictions[h][k]);
      }
      stats[h] = { count, mean: Object.fromEntries(methods.map((k) => [k, sums[k] / count])) };
    }
    return { task, samples, track, stats };
  }
  function resultCSV(run, h) {
    ensure(horizons.includes(h), 'horizon');
    const axes = ['x', 'y', 'z'];
    const prefix = ['origin_s', 'target_s', 'eligible', 'method'];
    const fields = ['prediction', 'target'].flatMap((k) => axes.map((axis) => k + '_' + axis + '_mm'));
    const rows = [[...prefix, ...fields, 'error_mm'].join(',')];
    run.track.forEach((point, i) => {
      const j = i + h / 100;
      const target = run.samples[j];
      if (!target) return;
      for (const k of methods) {
        const p = point.predictions[h][k];
        if (!p) continue;
        const values = [...p, ...xyz(target), error(p, target)].map((x) => x.toFixed(6));
        rows.push([(i * 0.1).toFixed(1), (j * 0.1).toFixed(1), Number(i >= 5), k, ...values].join(','));
      }
    });
    return rows.join('\n') + '\n';
  }
  S.ReachStudy = Object.freeze({
    horizons,
    methods,
    header,
    limit,
    readCSV,
    writeCSV,
    synthetic,
    predict,
    evaluate,
    resultCSV,
    error,
  });
})(globalThis);
