/* Integrate a bounded within-breath rate. Each whole breath advances both
 * heart clocks by exactly the same number of cycles. This is a local visual
 * comparison, independent of the one-interval forecasting benchmark. */
(function (S) {
  'use strict';
  const tau = 2 * Math.PI;
  // Treat a phase recovered from an inverted beat time as the boundary
  // it came from. In particular 0.9999999999999999 belongs to the next beat.
  const snap = (x) => {
    const k = Math.round(x);
    return Math.abs(x - k) <= 8 * Number.EPSILON * Math.max(1, Math.abs(x)) ? k : x;
  };
  const unit = (x) => {
    const y = snap(x);
    return y - Math.floor(y);
  };
  // Calibration only, from tools/evidence/beat_development.json (37
  // traces). Amplitudes are fractions. The peak position is illustrative.
  const amplitudes = Object.freeze([0.01083457, 0.02025151, 0.03881732]);
  const horizon = 3;
  function create({ hr, stroke, rate, depth, origin = 0, gain = amplitudes[1], peak = 0.205 }) {
    if (
      ![hr, stroke, rate, depth, origin, gain, peak].every(Number.isFinite) ||
      hr < 1 ||
      hr > 400 ||
      rate < 1 ||
      rate > 120 ||
      gain < 0 ||
      gain > 0.2 ||
      peak < 0 ||
      peak > 1
    )
      throw RangeError('Beat comparison');
    const heart = S.Ventricle.beat(hr, stroke);
    const breath = S.Lung.breath(rate, depth);
    const ratio = hr / rate;
    return {
      hr,
      stroke,
      rate,
      depth,
      origin: unit(origin),
      gain,
      peak,
      heart,
      breath,
      ratio,
      horizon,
      seconds: horizon * breath.seconds,
    };
  }
  function fromDay(run, minute, controls = {}) {
    if (!Number.isInteger(minute) || minute < 0 || minute > run.n) throw RangeError('Beat minute');
    const d = run.data;
    return create({
      origin: controls.origin,
      gain: controls.gain,
      peak: controls.peak,
      hr: d.hr[minute],
      stroke: d.stroke[minute],
      rate: d.breaths[minute],
      depth: d.tidal[minute],
    });
  }
  // p is a continuous count of breaths. The product form of the
  // integrated cosine vanishes exactly at every breath boundary.
  function count(q, p) {
    const f = unit(p);
    const displacement = (q.gain * Math.sin(Math.PI * f) * Math.cos(Math.PI * f - tau * q.peak)) / Math.PI;
    return q.origin + q.ratio * (p + displacement);
  }
  // The temporal offset is bounded by gain/π breaths. Monotonicity holds
  // even at the largest supported gain. Works before t = 0 and after the
  // last frame to recover the full interval spanning either boundary.
  function occurrence(q, id) {
    if (!Number.isInteger(id)) throw RangeError('Beat number');
    const base = snap((id - q.origin) / q.ratio);
    if (q.gain === 0 || Number.isInteger(base)) return base;
    const extent = q.gain / Math.PI;
    let a = base - extent,
      b = base + extent;
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      const n = count(q, m);
      if (n === id) return m;
      if (n < id) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }
  function interval(q, id) {
    const fixed = snap((id - q.origin) / q.ratio);
    const coupled = occurrence(q, id);
    const until = occurrence(q, id + 1);
    const ms = q.breath.seconds * 1000;
    return {
      id,
      fixed,
      coupled,
      until,
      offset: (coupled - fixed) * ms,
      fixedMs: q.heart.period,
      coupledMs: q.gain ? (until - coupled) * ms : q.heart.period,
    };
  }
  function events(q) {
    const first = Math.ceil(q.origin);
    const last = Math.floor(snap(q.origin + q.horizon * q.ratio));
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => interval(q, i + first));
  }
  function sample(q, p) {
    if (!Number.isFinite(p) || p < 0 || p > q.horizon) throw RangeError('Beat time');
    const phase = unit(p);
    const air = S.Lung.sample(q.breath, phase);
    const fixed = q.origin + p * q.ratio;
    const coupled = count(q, p);
    const rate = q.hr * (1 + q.gain * Math.cos(tau * (phase - q.peak)));
    return {
      p,
      phase,
      air,
      rate,
      time: p * q.breath.seconds,
      fixed,
      coupled,
      baseBeat: unit(fixed),
      beat: unit(coupled),
      baseMl: S.Ventricle.ml(q.heart, fixed),
      ml: S.Ventricle.ml(q.heart, coupled),
    };
  }
  function nearest(list, p) {
    return list.reduce(
      (best, x) => (!best || Math.abs(x.coupled - p) < Math.abs(best.coupled - p) ? x : best),
      null,
    );
  }
  // Find a clearly separated pair of chamber poses. Refine the largest
  // sampled difference in mL locally, without changing either clock.
  function contrast(q, fallback = 0) {
    if (!q.gain) return fallback;
    function gap(p) {
      const a = S.Ventricle.wave(q.origin + p * q.ratio);
      return Math.abs(a - S.Ventricle.wave(count(q, p)));
    }
    const steps = Math.max(768, Math.ceil(q.horizon * q.ratio * 96));
    const step = q.horizon / steps;
    let best = 0,
      at = fallback;
    for (let i = 1; i < steps; i++) {
      const d = gap(i * step);
      if (d > best) {
        best = d;
        at = i * step;
      }
    }
    if (!best) return fallback;
    let lo = Math.max(0, at - step),
      hi = Math.min(q.horizon, at + step);
    for (let i = 0; i < 22; i++) {
      const a = (lo * 2 + hi) / 3,
        b = (lo + hi * 2) / 3;
      if (gap(a) < gap(b)) lo = a;
      else hi = b;
    }
    const p = (lo + hi) / 2;
    return gap(p) > best ? p : at;
  }
  S.BeatClock = Object.freeze({
    amplitudes,
    create,
    fromDay,
    count,
    occurrence,
    interval,
    events,
    sample,
    nearest,
    contrast,
  });
})(globalThis.HWMStudio);
