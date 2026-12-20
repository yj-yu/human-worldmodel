/* Conditional group model for level running. See tools/evidence/RUNNING.md.
 * One row is a mean same-foot cycle in 100 bins. The pose is separately
 * fitted to marker paths and is never read back as a laboratory target. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    { angles: fit, native } = S.RunData;
  const { period, prefix_pct: prefix, harmonics: n } = fit;
  const basis = Array.from({ length: period }, (_, i) => {
    const h = Array.from({ length: n }, (_, k) => (2 * Math.PI * (k + 1) * i) / period);
    return [1, ...h.map(Math.cos), ...h.map(Math.sin)];
  });
  const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
  function reconstruct(coefficients, offset) {
    return coefficients[0].map((row, j) => {
      const weights = row.map((v, k) => v + offset * coefficients[1][j][k]);
      return basis.map((b) => dot(weights, b));
    });
  }
  const gravity = 9.80665;
  // Integrate a piecewise-linear acceleration exactly within each
  // support bin. Impose periodic velocity and position at the next
  // strike. Flight is a separate, zero-support interval.
  function integrateAxis(values, vertical, stance, period) {
    const h = stance / 100;
    const acceleration = values.map((v) => gravity * (v - vertical));
    let v = 0,
      x = 0;
    const series = acceleration.map((a, j) => {
      const dt = j < 100 ? h : period - stance;
      const slope = ((acceleration[j + 1] ?? a) - a) / dt;
      const entry = { x, v, a, slope };
      x += dt * (v + dt * (a / 2 + (dt * slope) / 6));
      v += dt * (a + (dt * slope) / 2);
      return entry;
    });
    const drift = x / period;
    return (time) => {
      const k = Math.min(100, Math.floor(time / h));
      const { x, v, a, slope } = series[k];
      const t = time - k * h;
      return {
        load: k === 100 ? 0 : values[k] + ((values[k + 1] - values[k]) * t) / h,
        position: x + t * (v + t * (a / 2 + (t * slope) / 6)) - drift * time,
        velocity: v + t * (a + (t * slope) / 2) - drift,
      };
    };
  }
  function support(source, cadence, duty) {
    const dv = source / 3.6 - native.center_m_s;
    const period = 60 / cadence,
      stance = 2 * period * duty;
    const shape = native.support[0].map((row, j) => row.map((v, k) => v + native.support[1][j][k] * dv));
    const area = (row) => row.reduce((a, v) => a + v, 0) / 100;
    const up = shape[0].map((v) => Math.max(0, v));
    const scale = area(up) * duty * 2;
    const y = up.map((v) => v / scale);
    const bias = area(shape[1]) / area(up);
    const z = shape[1].map((v, i) => v / scale - y[i] * bias);
    const vertical = integrateAxis(y, 1, stance, period);
    const forward = integrateAxis(z, 0, stance, period);
    return (phase) => {
      if (!Number.isFinite(phase)) throw new RangeError('runPhase');
      const p = ((phase % 100) + 100) % 100;
      const time = (period * (p % 50)) / 50;
      const u = vertical(time),
        w = forward(time);
      return {
        side: time >= stance ? null : p < 50 ? 'R' : 'L',
        vertical: u.load,
        forward: w.load,
        height: u.position,
        advance: w.position,
        rise: u.velocity,
        surge: w.velocity,
      };
    };
  }
  const head = (curve) => curve.map((row) => prefix.map((i) => row[i]));
  function predict(speed, observed = null, wind = 0) {
    const tempo = S.Dynamics.levelRun(speed, wind);
    const dv = tempo.source / 3.6 - fit.center_m_s;
    const prior = reconstruct(fit.speed, dv);
    const baseline = head(prior);
    let conditional = prior,
      rms = 0;
    if (observed !== null) {
      if (!Array.isArray(observed) || observed.length !== 3) throw new RangeError('jointObservation');
      const residuals = [];
      for (let j = 0; j < 3; j++) {
        const row = observed[j];
        if (!Array.isArray(row) || row.length !== prefix.length) throw new RangeError('jointObservation');
        for (let k = 0; k < prefix.length; k++) {
          if (!Number.isFinite(row[k]) || Math.abs(row[k]) > 180) throw new RangeError('jointObservation');
          residuals.push(row[k] - baseline[j][k]);
        }
      }
      rms = Math.sqrt(dot(residuals, residuals) / residuals.length);
      conditional = prior.map((row, j) => row.map((v, k) => v + dot(fit.gain[period * j + k], residuals)));
    }
    return {
      speed,
      wind,
      ...tempo,
      force: support(tempo.source, tempo.cadence, tempo.duty),
      baseline,
      prior,
      conditional,
      rms,
      conditioned: observed !== null,
    };
  }
  function markerCycle(source) {
    const values = reconstruct(native.motion, source / 3.6 - native.center_m_s);
    return Object.fromEntries(native.order.map((key, i) => [key, values[i]]));
  }
  S.RunModel = Object.freeze({ predict, markerCycle, prefix: Object.freeze(prefix.slice()) });
})(globalThis);
