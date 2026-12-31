/* A one-way collection experiment for assumed plasma paths.
 * Interpolate in concentration, then integrate the nonlinear kidney law.
 * Nothing here updates glucose or changes the state of the main simulator.
 * See tools/evidence/COLLECTION_PROTOCOL.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  function prepare(points) {
    if (!Array.isArray(points) || points.length < 2 || points.length > 1441) throw new RangeError('samples');
    let prev = -1;
    for (const row of points) {
      if (!Array.isArray(row) || row.length !== 2) throw new RangeError('point');
      const [at, g] = row;
      if (!Number.isInteger(at) || at <= prev || at > 1440 || !Number.isFinite(g) || g < 0 || g > 1000)
        throw new RangeError('point');
      prev = at;
    }
    if (points[0][0] !== 0) throw new RangeError('baseline');
    const values = new Float64Array(prev + 1);
    for (let j = 1; j < points.length; j++) {
      const [start, first] = points[j - 1],
        [end, last] = points[j];
      for (let t = start; t <= end; t++) values[t] = first + (last - first) * ((t - start) / (end - start));
    }
    return values;
  }
  // On each piece of the spill curve Simpson's rule integrates the
  // quadratic exactly. Split first so a threshold crossing is not missed.
  function operator(settings) {
    const threshold = settings.threshold;
    // Recover the mean saturation from the same law at 100 mL/min and
    // zero trace, so the split stays in step with the whole-body solver.
    const mean = D.filtrationAt(0, { filtration: 100, trace: 0 }).maximum;
    const high = 2 * mean - threshold;
    const loss = (g) => D.filtrationAt(g, settings).excreted;
    return (a, b) => {
      if (a === b) return loss(a);
      const lo = Math.min(a, b),
        hi = Math.max(a, b),
        cuts = [lo];
      if (lo < threshold && threshold < hi) cuts.push(threshold);
      if (lo < high && high < hi) cuts.push(high);
      cuts.push(hi);
      let total = 0;
      for (let i = 1; i < cuts.length; i++) {
        const x = cuts[i - 1],
          y = cuts[i];
        total += ((y - x) * (loss(x) + 4 * loss((x + y) / 2) + loss(y))) / 6;
      }
      return total / (hi - lo);
    };
  }
  // Start empty by default. deliveredMl counts millilitres of urine delivered
  // per minute, never the oral intake volume. Explicit prior contents are
  // mixed before removal. All removed samples together span the window.
  function collect(points, renal = {}, deliveredMl = null, voids = []) {
    const g = prepare(points),
      n = g.length - 1;
    if (!renal || Array.isArray(renal) || typeof renal !== 'object') throw new RangeError('renal');
    const settings = D.kidney({ initial: 0, ...renal });
    const { delay, initial, background, threshold } = settings;
    const rate = operator(settings);
    if (
      deliveredMl !== null &&
      (deliveredMl.length !== n || !Array.from(deliveredMl).every((x) => Number.isFinite(x) && x > 0))
    )
      throw new RangeError('flow');
    if (!Array.isArray(voids)) throw new RangeError('voids');
    const visits = new Map();
    let last = 0;
    for (const row of voids) {
      if (!Array.isArray(row) || row.length !== 2) throw new RangeError('visit');
      const [at, percent] = row;
      if (
        !Number.isInteger(at) ||
        at <= last ||
        at >= n ||
        !Number.isFinite(percent) ||
        !(percent > 0 && percent <= 100)
      )
        throw new RangeError('visit');
      visits.set(at, percent / 100);
      last = at;
    }
    visits.set(n, 1);
    const formed = new Float64Array(n + 1),
      incoming = new Float64Array(n + 1),
      mass = new Float64Array(n + 1),
      volume = new Float64Array(n + 1),
      total = new Float64Array(n + 1);
    const start = rate(g[0], g[0]);
    const initialMass =
      initial * (settings.concentration === undefined ? start / background : settings.concentration / 100);
    const samples = [];
    let held = initialMass,
      ml = initial;
    mass[0] = held;
    volume[0] = ml;
    for (let t = 1; t <= n; t++) {
      formed[t] = rate(g[t - 1], g[t]);
      incoming[t] = t <= delay ? start : formed[t - delay];
      total[t] = total[t - 1] + incoming[t];
      held += incoming[t];
      ml += deliveredMl === null ? background : deliveredMl[t - 1];
      mass[t] = held;
      volume[t] = ml;
      const fraction = visits.get(t);
      if (fraction) {
        samples.push({ at: t, mg: held * fraction, ml: ml * fraction, mgDl: ml ? (100 * held) / ml : null });
        held *= 1 - fraction;
        ml *= 1 - fraction;
      }
    }
    const collected = sum(samples.map((s) => s.mg)),
      waterTotal = sum(samples.map((s) => s.ml));
    const balance = Math.max(
      Math.abs(collected - initialMass - total[n]),
      Math.abs(waterTotal - initial - (deliveredMl === null ? n * background : sum(deliveredMl))),
    );
    if (!Number.isFinite(balance) || balance > 1e-6) throw new RangeError('balance');
    // Bound on newly delivered glucose if the plasma path stays below
    // threshold. It excludes the contents already in the bladder.
    const bound =
      g[0] <= threshold ? Math.min(delay, n) * start + Math.max(0, n - delay) * rate(threshold, threshold) : null;
    return {
      settings,
      g,
      n,
      formed,
      incoming,
      mass,
      volume,
      total,
      initialMass,
      bound,
      collected,
      waterTotal,
      mgDl: waterTotal ? (100 * collected) / waterTotal : null,
      samples,
      balance,
    };
  }
  // Continuous bounds can have fractional-minute corners. Use the same
  // exact integral as the integer sampling clock, including both bends.
  function rate(a, b, renal = {}) {
    if (![a, b].every((v) => Number.isFinite(v) && v >= 0)) throw new RangeError('endpoint');
    return operator(D.kidney(renal))(a, b);
  }
  S.Collection = Object.freeze({ collect, rate, interpolate: prepare });
})(globalThis);
