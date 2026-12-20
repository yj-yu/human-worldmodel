/* Sensor changes for one meal. Keep the physical ledger immutable.
 * See tools/evidence/SENSOR_PROTOCOL.md and sensor_model.py.
 * Two filters share the same observations and gains. Only one receives
 * the nutrient contribution of the reference physical equations. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    W = S.SensorWeights,
    M = W.model;
  const times = Object.freeze([60, 120]);
  const methods = Object.freeze(['fixed_update', 'timing', 'action']);
  const gains = Object.freeze(['timing', 'action']);
  const dot = (v, x) => v.reduce((z, w, i) => z + w * x[i], 0);
  const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const validGlucose = (v) => inRange(v, 20, 600);
  const vector = () => Array(1 + W.peaks.length).fill(0);
  function basis(t) {
    return [1, ...W.peaks.map((p) => (t / p) ** 4 * Math.exp(4 - (4 * t) / p))];
  }
  function interp(a, t) {
    const k = Math.floor(t);
    return k === t ? a[k] : a[k] + (t - k) * (a[k + 1] - a[k]);
  }
  function prior(event) {
    if (event?.kind !== 'meal' || event.drinkRate !== undefined) throw RangeError('meal');
    const { fixed } = S.Pathway.study(event);
    const outside = [event.amount, event.fat ?? 0, event.protein ?? 0, event.fiber ?? 0].some(
      (v, i) => !inRange(v, ...W.limits[i]),
    );
    const rho = Math.exp(-1 / 15);
    let lag = 0;
    const action = fixed.map((x, i) => {
      const u = x - M.reference[i];
      if (i) lag = rho * lag + (1 - rho) * u;
      return (M.nutrient[0] * u + M.nutrient[1] * (u - lag)) / 40;
    });
    return { fixed, action, outside };
  }
  function tracker(event, baseline) {
    if (!validGlucose(baseline)) throw RangeError('baseline');
    const { fixed, action, outside } = prior(event);
    const latent = [vector(), vector()];
    let covariance = M.covariance.map((r) => r.slice());
    let latest = 0,
      count = 0,
      residual = 0;
    function distribution(t) {
      const b = basis(t);
      const v = covariance.map((row) => dot(row, b));
      const variance = 25 + dot(b, v);
      const mean = dot(M.mean, b);
      return {
        v,
        variance,
        timing: mean + dot(latent[0], b),
        action: mean + dot(latent[1], b) + interp(action, t),
      };
    }
    function observe(minute, glucose) {
      if (!inRange(minute, 0, 30) || minute <= latest || !validGlucose(glucose)) throw RangeError('reading');
      const p = distribution(minute);
      const gain = p.v.map((x) => x / p.variance);
      const delta = glucose - baseline;
      gains.forEach((name, i) => {
        latent[i] = latent[i].map((x, k) => x + gain[k] * (delta - p[name]));
      });
      covariance = covariance.map((row, i) => row.map((x, k) => x - gain[i] * p.v[k]));
      residual = delta - interp(fixed, minute);
      latest = minute;
      count++;
    }
    function forecast(minute, cutoff = latest) {
      if (!inRange(cutoff, latest, 30) || !inRange(minute, cutoff, 120)) throw RangeError('forecast');
      const p = distribution(minute),
        base = interp(fixed, minute),
        h = times.indexOf(minute);
      const band = {};
      if (!outside && h !== -1 && cutoff === 30 && latest > 25 && count >= 2) {
        for (const k of gains) band[k] = W.q[k][h] * Math.sqrt(p.variance);
      }
      return {
        minute,
        count,
        latest: count ? latest : null,
        outside,
        fixed: base,
        fixed_update: base + residual * Math.exp((latest - minute) / 45),
        timing: p.timing,
        action: p.action,
        band,
      };
    }
    return Object.freeze({ observe, forecast });
  }
  // The stream is relative to meal onset. A later reading cannot affect
  // any earlier state, even when the file contains the whole trajectory.
  function project(event, baseline, readings, cutoff) {
    if (!inRange(cutoff, 0, 30) || !Array.isArray(readings)) throw RangeError('forecast');
    const f = tracker(event, baseline);
    let count = 0;
    for (const r of readings) {
      if (!Number.isFinite(r?.minute)) throw RangeError('reading');
      if (r.minute <= cutoff) {
        f.observe(r.minute, r.glucose);
        count++;
      }
    }
    return Object.freeze({
      baseline,
      cutoff,
      count,
      at: (t) => f.forecast(t, cutoff),
      targets: () => times.map((t) => f.forecast(t, cutoff)),
    });
  }
  function median(values) {
    const a = values.slice().sort((a, b) => a - b);
    const i = Math.floor(a.length / 2);
    return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
  }
  function baselineOf(points) {
    const before = points.filter((p) => inRange(p.minute, -15, 0) && p.minute < 0);
    if (before.length >= 2) return { baseline: median(before.map((r) => r.glucose)), source: 'median' };
    const zero = points.find((p) => p.minute === 0);
    return zero ? { baseline: zero.glucose, source: 'zero' } : null;
  }
  // WorldSession has checked, unique observations in absolute minutes.
  function fromSession(event, samples, minute, baseline) {
    if (event?.kind !== 'meal' || !Number.isInteger(minute) || event.at > minute) throw RangeError('meal');
    const cutoff = Math.min(30, minute - event.at);
    const stream = samples
      .filter((r) => r.minute <= minute && r.minute <= event.at + 30 && r.minute >= event.at - 15)
      .map((r) => ({ minute: r.minute - event.at, glucose: r.value }));
    const pre = baseline === undefined ? baselineOf(stream) : { baseline, source: 'manual' };
    if (!pre) throw RangeError('baseline');
    const p = project(
      event,
      pre.baseline,
      stream.filter((r) => r.minute > 0),
      cutoff,
    );
    return { ...pre, at: event.at, cutoff, units: 'delta mg/dL', targets: p.targets() };
  }
  S.MealSensor = Object.freeze({
    methods,
    times,
    validGlucose,
    tracker,
    project,
    baselineOf,
    fromSession,
    median,
  });
})(globalThis);
