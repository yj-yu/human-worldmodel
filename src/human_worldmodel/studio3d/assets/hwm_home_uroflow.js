/* Seconds within a completed void. The solver has already transferred the
 * sample at one minute boundary. This read-only profile never adds influx,
 * changes the withdrawal or advances the apartment clock. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  // Illustrative starting speed only (Javid et al., Table 2, Qavg).
  // See tools/evidence/FLOW.md for why we avoid the regression equations.
  const initial = Object.freeze({ mean: 11.47, peak: 35, gap: 0 });
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function request(s) {
    return /^(?:(?:최근\s*|마지막\s*)?(?:(?:소변|배뇨)\s*(?:과정|재생|흐름|기록|속도|곡선)|요속(?:\s*곡선)?)(?:\s*(?:다시\s*보기|보기|재생|보여\s*줘|확인))?|(?:(?:replay|open|show(?: me)?)\s+)?(?:(?:the|my)\s+)?(?:(?:last|latest)\s+)?(?:uroflow(?:\s+curve)?|urine flow|void(?:ing)?\s+(?:history|replay|curve|flow)))[.!? ]*$/iu.test(
      s.trim(),
    );
  }

  function samples(day) {
    return day.run.samples.filter((s) => s.at <= day.at);
  }

  function profile(sample, { mean = initial.mean, peak = initial.peak, gap = 0 } = {}) {
    if (
      ![mean, peak, gap].every(Number.isFinite) ||
      mean < 2 ||
      mean > 30 ||
      peak < 15 ||
      peak > 80 ||
      gap < 0 ||
      gap > 8
    )
      throw RangeError('flow profile');
    if (![sample.ml, sample.mg, sample.remaining, sample.residual].every((x) => Number.isFinite(x) && x >= 0))
      throw RangeError('flow sample');
    const active = sample.ml / mean;
    if (!active) gap = 0;
    const pulses = [];
    function pulse(start, duration, base, share) {
      pulses.push({
        start,
        duration,
        top: start + (duration * peak) / 100,
        end: start + duration,
        base,
        share,
      });
    }
    if (gap) {
      pulse(0, 0.6 * active, 0, 0.6);
      pulse(0.6 * active + gap, 0.4 * active, 0.6, 0.4);
    } else if (active) pulse(0, active, 0, 1);
    return { sample, mean, peak, gap, active, total: active + gap, pulses };
  }

  // Normalized raised cosine. Its integral over a rising limb of width w
  // is x - w*sin(pi*x/w)/pi. Mirror about the end for the falling limb.
  function wave(p, t) {
    if (t <= 0 || p.total === 0) return [0, 0];
    if (t >= p.total) return [1, 0];
    for (const { start, top, end, base, share } of p.pulses) {
      if (t <= start) return [base, 0];
      if (t >= end) continue;
      const rising = t < top;
      const w = rising ? top - start : end - top;
      const x = rising ? t - start : end - t;
      const phi = (Math.PI * x) / w;
      const area = (x - (w * Math.sin(phi)) / Math.PI) / p.active;
      const fraction = base + (rising ? area : share - area);
      return [clamp(fraction, base, base + share), p.mean * (1 - Math.cos(phi))];
    }
    return [1, 0];
  }

  function frame(p, seconds) {
    if (!Number.isFinite(seconds)) throw RangeError('flow seconds');
    const t = clamp(seconds, 0, p.total);
    const [fraction, rate] = wave(p, t);
    return amounts(p.sample, t, fraction, rate);
  }

  function amounts(s, t, fraction, rate) {
    const out = s.ml * fraction,
      glucose = s.mg * fraction;
    const left = s.remaining + s.ml * (1 - fraction),
      mass = s.residual + s.mg * (1 - fraction);
    const mgDl = s.ml > 0 ? (100 * s.mg) / s.ml : null;
    return {
      t,
      fraction,
      rate,
      out,
      glucose,
      left,
      mass,
      mgSec: s.ml > 0 ? (rate * s.mg) / s.ml : 0,
      cup: out > 0 ? mgDl : null,
      bladder: left > 0 ? (100 * mass) / left : null,
    };
  }

  function trace(p) {
    // Include analytic peak(s) and both sides of the pause, even when
    // durations are short. These knots are also present in the CSV.
    const times = [0, p.total];
    for (const { start, end, top } of p.pulses) {
      times.push(start, top, end);
      for (let j = 1; j < 120; j++) times.push(start + ((end - start) * j) / 120);
    }
    return times
      .sort((a, b) => a - b)
      .filter((x, i, arr) => !i || x - arr[i - 1] > p.total * 1e-12)
      .map((x) => frame(p, Math.abs(x - p.total) <= p.total * 1e-12 ? p.total : x));
  }

  function csv(p) {
    const pct = (x) => (x === null ? null : x / 1000);
    const rows = [
      [
        'sim_sample_minute',
        'mean_active_ml_s',
        'time_to_peak_pct',
        'pause_s',
        'elapsed_s',
        'rate_ml_s',
        'glucose_rate_mg_s',
        'voided_ml',
        'voided_glucose_mg',
        'bladder_ml',
        'bladder_glucose_mg',
        'cup_mg_dl',
        'cup_pct_w_v',
        'bladder_mg_dl',
        'bladder_pct_w_v',
      ],
    ];
    for (const v of trace(p))
      rows.push([
        p.sample.at,
        p.mean,
        p.peak,
        p.gap,
        v.t,
        v.rate,
        v.mgSec,
        v.out,
        v.glucose,
        v.left,
        v.mass,
        v.cup,
        pct(v.cup),
        v.bladder,
        pct(v.bladder),
      ]);
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.HomeUroflow = Object.freeze({ request, initial, samples, profile, frame, amounts, trace, csv });
})(globalThis);
