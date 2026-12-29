/* A one-way observer. No signal here updates the simulated blood pool,
 * urinary ledger, tissue probabilities or anatomical coordinates.
 * Arrays are in minutes and mmol/L, in the units of the two plotted axes.
 */
(function (S) {
  'use strict';
  const { fit, groups, sha256 } = S.NeuroStudyData;
  const names = Object.freeze(['zero', 'instant', 'shift', 'lag', 'timing', 'amplitude']);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  function params(model, clock) {
    const f = fit[clock];
    if (!Object.hasOwn(fit, clock) || !names.includes(model))
      throw new RangeError('Unknown transfer or clock');
    if (model === 'timing') return { minutes: f.lag.minutes, gain: f.instant.gain };
    if (model === 'amplitude') return { minutes: 0, gain: f.lag.gain };
    return { ...f[model] };
  }
  // Any interval may cut through input ramps. Split at both observations
  // and output boundaries, including fractional-minute translated knots.
  function run(times, plasma, query, model, p) {
    if (
      times.length !== plasma.length ||
      !times.length ||
      times[0] !== 0 ||
      times.some((v, i) => !Number.isFinite(v) || !Number.isFinite(plasma[i]) || (i && v <= times[i - 1])) ||
      query.some((v, i) => !Number.isFinite(v) || v < 0 || v > times.at(-1) || (i && v <= query[i - 1])) ||
      !names.includes(model) ||
      ![p.gain, p.minutes].every((v) => Number.isFinite(v) && v >= 0)
    )
      throw new RangeError('Invalid glucose schedule');
    const delay = model === 'shift' ? p.minutes : 0,
      tau = model === 'lag' || model === 'timing' ? p.minutes : 0,
      gain = model === 'zero' ? 0 : p.gain;
    let j = 0,
      t = 0,
      brain = 0,
      left = 0;
    const knots = Array.from(times, (x) => x + delay);
    const end = [],
      average = [];
    for (const u of query) {
      let area = 0;
      while (t < u) {
        const next = Math.min(u, t < delay ? delay : knots[j + 1]);
        const h = next - t;
        let right = 0;
        if (next > delay) {
          const fraction = (next - knots[j]) / (knots[j + 1] - knots[j]);
          right = gain * (plasma[j] - plasma[0] + fraction * (plasma[j + 1] - plasma[j]));
        }
        // Exact response and integral of τ b' = g ΔP - b on this ramp.
        let change = right - brain;
        if (tau > 0) {
          const f = -Math.expm1(-h / tau);
          change = (left - brain) * f + (right - left) * (1 - (f * tau) / h);
        }
        area += (left + right) * h * 0.5 - tau * change;
        brain += change;
        t = next;
        left = right;
        if (j + 1 < knots.length - 1 && t === knots[j + 1]) j++;
      }
      const width = u - (query[end.length - 1] || 0);
      end.push(brain);
      average.push(width > 0 ? area / width : brain);
    }
    return { end, average };
  }
  function day(series, p = params('lag', 'windows')) {
    const time = Array.from({ length: series.length }, (_, j) => j);
    const plasma = Array.from(series, (n) => n / S.Plasma.mg);
    const lag = run(time, plasma, time, 'lag', p).end;
    const instant = run(time, plasma, time, 'instant', params('instant', 'windows')).end;
    return { time, plasma, lag, instant };
  }
  function study(key, clock = 'windows', scale = 'printed', align = 'ticks') {
    if (
      !Object.hasOwn(groups, key) ||
      !['windows', 'endpoints'].includes(clock) ||
      !['printed', 'times10'].includes(scale) ||
      !['ticks', 'ordinal', 'first', 'split'].includes(align)
    )
      throw new RangeError('Unknown comparison');
    const g = groups[key],
      visit = g.observedAt[0] === 5;
    const factor = visit && scale === 'times10' ? 10 : 1;
    const input = g.plasma.map((x) => x * factor);
    const times = g.observedAt.slice(-12);
    const observed = g.observed.slice(-12);
    const observations = times.map((t) => [t]);
    if (visit && align === 'ordinal') {
      for (let i = 0; i < 12; i++) {
        observed[i] = g.observed[i];
        observations[i] = [g.observedAt[i]];
      }
    } else if (visit && align === 'first') {
      observed[0] = g.observed[0];
      observations[0] = [5];
    } else if (visit && align === 'split') {
      observed[0] = (g.observed[0] + g.observed[1]) / 2;
      observations[0] = [5, 10];
    }
    const rows = {};
    for (const model of names) {
      const p = params(model, clock);
      const response = run(g.times, input, times, model, p);
      const curve = clock === 'windows' ? response.average : response.end;
      const delta = curve.map((v, i) => v - observed[i]),
        error = delta.map(Math.abs);
      rows[model] = {
        ...p,
        curve,
        mae: mean(error),
        bias: mean(delta),
        early: mean(error.slice(0, 6)),
        late: mean(error.slice(6)),
      };
    }
    const plasma = run(g.times, input, times, 'instant', { gain: 1, minutes: 0 }).end.map(
      (x) => x + input[0],
    );
    return {
      key,
      clock,
      align: visit ? align : 'ticks',
      factor,
      visit,
      times,
      plasma,
      input,
      observations,
      observed,
      rows,
      source: g,
    };
  }
  S.NeuroResponse = Object.freeze({ params, names, day, study, run, sha256, groups });
})(globalThis.HWMStudio);
