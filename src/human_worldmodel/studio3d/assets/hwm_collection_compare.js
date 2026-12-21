/* What can the observation times establish about a timed collection?
 * All proposed glucose paths use the same water delivery and void history.
 * The extrema apply to minute knots and linear interpolation between them. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.Collection;
  const floor = 40,
    ceiling = 300,
    tolerance = 1e-8;
  function capture(ledger, end) {
    if (!Number.isInteger(end) || end < 1 || end > ledger.n) throw new RangeError('window');
    const r = ledger.renal;
    // t=0 starts just after any void, and t=end stops immediately before one.
    // Fully empty at the end even if the schedule only requests a partial void.
    const visits = r.samples.filter((s) => s.at > 0 && s.at < end);
    const settings = { ...r.settings, initial: r.volume[0] };
    const mg = visits.reduce((s, v) => s + v.mg, r.beforeMass[end]);
    const ml = visits.reduce((s, v) => s + v.ml, r.beforeVolume[end]);
    const final = r.samples.find((s) => s.at === end);
    return {
      source: 'body',
      renal: settings,
      points: Array.from(ledger.data.glucose.slice(0, end + 1), (g, i) => [i, g]),
      deliveredMl: r.incoming.slice(1, end + 1),
      voids: visits.map((s) => [s.at, s.percent]),
      reference: {
        mg,
        ml,
        lastMg: r.beforeMass[end],
        lastMl: r.beforeVolume[end],
        percent: final?.percent ?? null,
      },
    };
  }
  function limits(path) {
    let speed = 0;
    const inRange = path.every(([i, g], k) => {
      if (k) {
        const [j, h] = path[k - 1];
        speed = Math.max(speed, Math.abs(g - h) / (i - j));
      }
      return g >= floor && g <= ceiling;
    });
    return { inRange, speed };
  }
  // In each gap the fastest allowed rise from the left and fall to the
  // right meet at the upper envelope. The lower envelope reverses them.
  // The two paths are attained simultaneously at all integer knots.
  function envelope(readings, speed) {
    C.interpolate(readings);
    if (!Number.isFinite(speed) || speed < 0 || speed > 1000) throw new RangeError('speed');
    const need = limits(readings);
    if (!need.inRange || need.speed > speed + tolerance) return { reason: need.inRange ? 'speed' : 'range', need };
    const lo = [readings[0]],
      hi = [readings[0]];
    for (let j = 1; j < readings.length; j++) {
      const [a, g] = readings[j - 1],
        [b, h] = readings[j];
      for (let i = a + 1; i < b; i++) {
        lo.push([i, Math.max(floor, g - speed * (i - a), h - speed * (b - i))]);
        hi.push([i, Math.min(ceiling, g + speed * (i - a), h + speed * (b - i))]);
      }
      lo.push(readings[j]);
      hi.push(readings[j]);
    }
    return { lo, hi, need };
  }
  function compare(input, observed = [], speed = 2) {
    const { points, renal, deliveredMl, voids = [] } = input;
    const simulate = (p) => C.collect(p, renal, deliveredMl, voids);
    const path = simulate(points),
      { n } = path;
    if (!Array.isArray(observed) || observed.some((i) => !Number.isInteger(i) || i < 0 || i > n))
      throw new RangeError('observation');
    const indices = Array.from(new Set([0, ...observed, n])).sort((a, b) => a - b);
    const readings = indices.map((i) => [i, path.g[i]]);
    const sparse = simulate(readings);
    const { lo, hi, need, reason } = envelope(readings, speed);
    const actual = limits(points);
    const admissible = actual.inRange && actual.speed <= speed + tolerance;
    const lower = lo ? simulate(lo) : null,
      upper = hi ? simulate(hi) : null;
    const volume = new Float64Array(n + 1);
    volume[0] = path.settings.initial;
    for (let t = 1; t <= n; t++) volume[t] = volume[t - 1] + (deliveredMl?.[t - 1] ?? path.settings.background);
    return { input, indices, speed, need, reason, actual, admissible, path, sparse, lower, upper, volume };
  }
  function records(result) {
    const { input, indices, speed, path, volume, admissible, reason } = result;
    const { source, points, voids = [], reference } = input;
    const controls = path.settings;
    const knots = new Set(points.map(([i]) => i)),
      pins = new Set(indices);
    const fractions = new Map(voids);
    fractions.set(path.n, 100);
    const fields = [
      'glucose_mg_dL',
      'formed_mg',
      'delivered_mg',
      'cumulative_new_mg',
      'held_before_void_mg',
      'void_mg',
      'void_mg_dL',
      'void_pct_wv',
      'pooled_mg',
      'pooled_mg_dL',
    ];
    const curves = ['path', 'sparse', 'lower', 'upper'];
    const header = [
      'minute',
      'input',
      'knot',
      'revealed',
      'max_change_mg_dL_min',
      'envelope_min_mg_dL',
      'envelope_max_mg_dL',
      'path_admissible',
      'bounds_feasible',
      'filtration_ml_min',
      'threshold_mg_dL',
      'trace_percent',
      'delay_min',
      'baseline_ml_min',
      'initial_ml',
      'initial_mg',
      'delivered_ml',
      'held_before_void_ml',
      'void_percent',
      'void_ml',
      'pooled_ml',
      'body_total_at_end_mg',
      ...curves.flatMap((k) => fields.map((f) => k + '_' + f)),
    ];
    const lines = [header.join(',')];
    for (let i = 0; i <= path.n; i++) {
      const pct = fractions.get(i) ?? 0;
      const row = [
        i,
        source === 'body' ? 'body' : 'manual',
        +knots.has(i),
        +pins.has(i),
        speed,
        floor,
        ceiling,
        +admissible,
        +!reason,
        controls.filtration,
        controls.threshold,
        controls.trace,
        controls.delay,
        controls.background,
        controls.initial,
        path.initialMass,
        i ? volume[i] - volume[i - 1] : 0,
        path.volume[i],
        pct,
        (path.volume[i] * pct) / 100,
        volume[i],
        i === path.n ? reference?.mg : null,
      ];
      for (const k of curves) {
        const r = result[k];
        if (!r) {
          row.length += fields.length;
          continue;
        }
        const total = r.initialMass + r.total[i];
        const density = pct ? (100 * r.mass[i]) / r.volume[i] : null;
        row.push(
          r.g[i],
          r.formed[i],
          r.incoming[i],
          r.total[i],
          r.mass[i],
          (r.mass[i] * pct) / 100,
          density,
          pct ? density / 1000 : null,
          total,
          volume[i] ? (100 * total) / volume[i] : null,
        );
      }
      lines.push(row.map((x) => (typeof x === 'number' ? Number(x.toFixed(10)) : x)).join(','));
    }
    return {
      name: 'urine-collection-' + (source === 'body' ? 'body' : 'manual') + '.csv',
      blob: new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
    };
  }
  S.CollectionCompare = Object.freeze({ capture, envelope, compare, records, floor, ceiling });
})(globalThis);
