/* Reconstruct a single mixed withdrawal. The minute solver stays authoritative.
 * Shape is independent of the timing hypothesis. Fig 5 supplies a middle-90%
 * duration, Fig S2 only an implied active time. See tools/evidence/VOID_*.md. */
(function (S) {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const rate = S.HomeUroflow;
  const data = S.VoidCurveData;
  const timing = ['game', 'root', 'median', 'firstTime', 'firstRate', 'firstRoot'];
  const shapes = ['cosine', 'pooled'];
  const defaults = Object.freeze({ clock: 'game', shape: 'cosine', v0: 250, q0: 12 });
  function withdrawal(r, t, percent) {
    if (!Number.isInteger(t) || t < 0 || t >= r.volume.length) throw RangeError('minute');
    const actual = r.samples.find((sample) => sample.at === t);
    if (actual && (percent == null || percent === actual.percent)) return { ...actual, preview: false };
    percent ??= 100;
    if (!Number.isFinite(percent) || percent < 1 || percent > 100) throw RangeError('withdrawal %');
    const v = r.beforeVolume[t],
      g = r.beforeMass[t],
      ml = v * (percent / 100),
      mg = g * (percent / 100);
    const mgDl = v > 0 ? (100 * g) / v : null;
    return {
      at: t,
      percent,
      ml,
      mg,
      remaining: v - ml,
      residual: g - mg,
      mgDl,
      weightVolumePct: mgDl === null ? null : mgDl / 1000,
      preview: true,
    };
  }

  // Every withdrawal removes the same fraction of every cohort then present.
  // Walk *backwards* over arrivals. At any earlier boundary, first include
  // its own release in survival, then account for that minute's arrival.
  function inventory(r, t, percent) {
    const sample = withdrawal(r, t, percent),
      take = sample.percent / 100;
    const prior = new Map(r.samples.filter((s) => s.at < t).map((s) => [s.at, s.percent / 100]));
    let survival = 1;
    const rows = [],
      delay = r.settings.delay;
    for (let i = t; i >= 0; i--) {
      survival *= 1 - (prior.get(i) ?? 0);
      const origin = i - delay,
        kind = !i ? 'initial' : origin <= 0 ? 'transit' : 'formed';
      const water = i ? r.incoming[i] : r.settings.initial;
      const glucose = i ? r.delivered[i] : r.initialMass;
      const ml = water * survival,
        mg = glucose * survival;
      rows.push({
        kind,
        minute: i,
        origin: kind === 'formed' ? origin : null,
        water,
        glucose,
        survival,
        ml,
        mg,
        out: ml * take,
        released: mg * take,
      });
    }
    rows.reverse();
    return {
      sample,
      rows,
      delay,
      ml: r.beforeVolume[t],
      mg: r.beforeMass[t],
      transit: r.transitVolume[t],
      travelling: r.transitMass[t],
    };
  }

  // Compare a *formation* interval to the final inventory. Time limits
  // describe (start, end] in minutes. Pre-existing fluid is always separate.
  function split(state, start = 0, end = state.sample.at) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      end > state.sample.at
    )
      throw RangeError('formation window');
    const parts = ['initial', 'transit', 'earlier', 'window', 'later'].map((kind) => ({
      kind,
      ml: 0,
      mg: 0,
      out: 0,
      released: 0,
    }));
    for (const row of state.rows) {
      const bucket =
        parts[
          row.kind === 'initial'
            ? 0
            : row.kind === 'transit'
              ? 1
              : row.origin <= start
                ? 2
                : row.origin <= end
                  ? 3
                  : 4
        ];
      bucket.ml += row.ml;
      bucket.mg += row.mg;
      bucket.out += row.out;
      bucket.released += row.released;
    }
    for (const p of parts) {
      p.volumeShare = state.ml ? p.ml / state.ml : null;
      p.massShare = state.mg ? p.mg / state.mg : null;
    }
    return parts;
  }

  function invert(read, target) {
    if (target <= 0) return 0;
    if (target >= 1) return 1;
    let a = 0,
      b = 1;
    for (let i = 0; i < 54; i++) {
      const x = (a + b) / 2;
      if (read(x) < target) a = x;
      else b = x;
    }
    return (a + b) / 2;
  }

  // Unit-amplitude, unit-duration reference. Reuse the apartment integrator
  // so a change in the default pulse affects both replays identically.
  function original() {
    const p = rate.profile({ ml: rate.initial.mean, mg: 0, remaining: 0, residual: 0 });
    const read = (x) => rate.frame(p, x).fraction;
    return {
      start: invert(read, 0.05),
      end: invert(read, 0.95),
      peak: p.pulses[0].top,
      knots: [],
      at(x) {
        const v = rate.frame(p, x);
        return [v.fraction, v.rate / rate.initial.mean];
      },
    };
  }

  // Shape-preserving cubic over the empirical cumulative fractions. On
  // equal-length intervals the harmonic mean preserves monotonicity.
  // Extrapolate neither the fitted rise nor its derivative to the tails.
  // Join quadratic tails at 5% and 95% with matching velocities instead.
  function pooled(fraction) {
    const n = fraction.length - 1;
    if (n < 2 || fraction[0] !== 0.05 || fraction[n] !== 0.95) throw RangeError('curve endpoints');
    const slopes = Array.from({ length: n }, (_, i) => fraction[i + 1] - fraction[i]);
    if (slopes.some((x) => !(x > 0))) throw RangeError('curve must rise');
    const d = [slopes[0]];
    for (let i = 1; i < n; i++) d.push((2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i]));
    d.push(slopes[n - 1]);
    // Time in units of central duration. Areas under both ramps are 0.05.
    const left = 0.1 / (n * d[0]),
      right = 0.1 / (n * d[n]);
    const duration = 1 + left + right;
    const start = left / duration,
      end = (1 + left) / duration;
    const knots = Array.from({ length: n + 1 }, (_, i) => (left + i / n) / duration);
    const pieces = slopes.map((s, i) => [
      fraction[i],
      d[i],
      3 * s - 2 * d[i] - d[i + 1],
      d[i] + d[i + 1] - 2 * s,
    ]);
    let top = -1,
      peak = 0;
    for (let i = 0; i < n; i++) {
      const [, a, b, c] = pieces[i];
      for (const u of [0, 1, ...(c < 0 ? [clamp(-b / (3 * c))] : [])]) {
        const value = a + u * (2 * b + 3 * c * u);
        if (value > top) {
          top = value;
          peak = (left + (i + u) / n) / duration;
        }
      }
    }
    function at(x) {
      if (x < start) return [0.05 * (x / start) ** 2, (0.1 * x) / (start * start)];
      if (x > end) return [1 - 0.05 * ((1 - x) / (1 - end)) ** 2, (0.1 * (1 - x)) / (1 - end) ** 2];
      const pos = clamp(x * duration - left) * n;
      const i = Math.min(n - 1, Math.floor(pos)),
        u = pos - i;
      const [f, a, b, c] = pieces[i];
      return [f + u * (a + u * (b + u * c)), (a + u * (2 * b + u * 3 * c)) * n * duration];
    }
    return { start, end, peak, knots, at };
  }
  const curves = { cosine: original(), pooled: pooled(data.fraction) };

  function profile(sample, values = {}) {
    const { clock, shape, v0, q0 } = { ...defaults, ...values };
    if (!timing.includes(clock) || !shapes.includes(shape)) throw RangeError('void profile');
    if (!(Number.isFinite(v0) && v0 >= 10 && v0 <= 1000 && Number.isFinite(q0) && q0 >= 1 && q0 <= 60))
      throw RangeError('calibration');
    const game = rate.profile(sample);
    const { ml } = sample,
      curve = curves[shape],
      window = curve.end - curve.start;
    const empirical = clock === 'median' || clock === 'root';
    const calibrated = clock.startsWith('first');
    let total = game.total;
    if (ml) {
      if (empirical) total = (clock === 'median' ? data.seconds : data.scale * Math.sqrt(ml)) / window;
      else if (clock === 'firstTime') total = v0 / q0;
      else if (clock === 'firstRate') total = ml / q0;
      else if (clock === 'firstRoot') total = Math.sqrt(v0 * ml) / q0;
    }
    const outside = (empirical || shape === 'pooled') && (ml < data.limits[0] || ml > data.limits[1]);
    return {
      sample,
      clock,
      shape,
      v0,
      q0,
      game,
      calibrated,
      outside,
      total,
      start: total * curve.start,
      end: total * curve.end,
      central: total * window,
      peak: total * curve.peak,
    };
  }
  function frame(p, seconds) {
    if (!Number.isFinite(seconds)) throw RangeError('void seconds');
    if (!p.total || (p.clock === 'game' && p.shape === 'cosine')) return rate.frame(p.game, seconds);
    const t = clamp(seconds, 0, p.total);
    const [fraction, slope] = curves[p.shape].at(t / p.total);
    return rate.amounts(p.sample, t, clamp(fraction), (Math.max(0, slope) * p.sample.ml) / p.total);
  }
  function atFraction(p, value) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw RangeError('void fraction');
    return p.total * invert((x) => curves[p.shape].at(x)[0], value);
  }
  function trace(p) {
    const times = new Set([0, p.start, p.end, p.peak, p.total]);
    for (const x of curves[p.shape].knots) times.add(x * p.total);
    for (let i = 1; i < 180; i++) times.add(p.total * (i / 180));
    return Array.from(times)
      .sort((a, b) => a - b)
      .map((t) => frame(p, t));
  }
  function csv(p) {
    const sample = p.sample;
    const rows = [
      [
        'minute',
        'preview',
        'percent',
        'timing',
        'shape',
        'calibration_ml',
        'calibration_mean_ml_s',
        'time_s',
        'middle90_s',
        'rate_ml_s',
        'rate_mg_s',
        'out_ml',
        'out_glucose_mg',
        'left_ml',
        'left_glucose_mg',
        'sample_mg_dl',
        'sample_pct_wv',
        'left_mg_dl',
        'outside_figure_volume',
      ],
    ];
    for (const f of trace(p))
      rows.push([
        sample.at,
        +sample.preview,
        sample.percent,
        p.clock,
        p.shape,
        p.calibrated ? p.v0 : null,
        p.calibrated ? p.q0 : null,
        f.t,
        p.central,
        f.rate,
        f.mgSec,
        f.out,
        f.glucose,
        f.left,
        f.mass,
        f.cup,
        f.cup == null ? null : f.cup / 1000,
        f.bladder,
        +p.outside,
      ]);
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  function inventoryCsv(state) {
    const { sample: s } = state;
    const rows = [
      [
        'minute',
        'preview',
        'withdrawal_pct',
        'source',
        'formed_end_min',
        'arrival_min',
        'incoming_ml',
        'incoming_glucose_mg',
        'survival',
        'before_ml',
        'before_glucose_mg',
        'scheduled_ml',
        'scheduled_glucose_mg',
      ],
    ];
    for (const r of state.rows)
      rows.push([
        s.at,
        +s.preview,
        s.percent,
        r.kind,
        r.origin,
        r.minute,
        r.water,
        r.glucose,
        r.survival,
        r.ml,
        r.mg,
        r.out,
        r.released,
      ]);
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.VoidClock = Object.freeze({
    inventory,
    split,
    timing: Object.freeze(timing),
    shapes: Object.freeze(shapes),
    defaults,
    profile,
    frame,
    atFraction,
    trace,
    csv,
    inventoryCsv,
  });
})(globalThis.HWMStudio);
