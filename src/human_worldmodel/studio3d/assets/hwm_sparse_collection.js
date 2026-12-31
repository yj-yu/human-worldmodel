/* A retrospective 75 g challenge, independent of the simulated day.
 * Only visible plasma samples enter the interpolators. The observed
 * endpoint is indispensable. See tools/evidence/SPARSE_COLLECTION.md. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    C = S.Collection,
    { models } = S.SparseData;
  const times = [0, 30, 60, 90, 120],
    masks = { ends: [0, 4], t30: [0, 1, 4], t60: [0, 2, 4], t90: [0, 3, 4], five: [0, 1, 2, 3, 4] };
  const profile = Object.freeze({ filtration: 120, threshold: 190, trace: 0.03, delay: 5, background: 0.8 });
  const methods = ['line', 'template', 'ridge'];
  const valid = (v) => Number.isFinite(v) && v >= 40 && v <= 400;
  function inputs(mask, visible) {
    const idx = Object.hasOwn(masks, mask) && masks[mask];
    if (!idx || !Array.isArray(visible) || visible.length !== idx.length || !Array.from(visible).every(valid))
      throw new RangeError('Use the selected draws only, 40–400 mg/dL');
    return idx.map((k, j) => [times[k], visible[j]]);
  }
  function reconstruct(mask, visible) {
    const points = inputs(mask, visible),
      idx = masks[mask];
    const chord = C.interpolate(points),
      line = times.map((t) => chord[t]);
    // Keep the originally typed readings bit-for-bit at the knots.
    idx.forEach((k, i) => {
      line[k] = visible[i];
    });
    if (mask === 'five') return { line, points, outside: [] };
    const f = models[mask],
      template = line.slice(),
      ridge = line.slice();
    const z = visible.map((v, j) => (v - f.mean[j]) / f.sd[j]);
    const outside = idx.filter((_, j) => Math.abs(z[j]) > 2);
    let h = 0;
    for (let j = 0; j < times.length; j++) {
      if (idx.includes(j)) continue;
      const mu = line[j] + f.offset[h];
      template[j] = Math.max(0, mu);
      ridge[j] = Math.max(0, mu + z.reduce((p, v, k) => p + v * f.beta[k][h], 0));
      h++;
    }
    return { line, template, ridge, points, outside };
  }
  // A continuous extremum may turn between minutes. Clip at 120−delay
  // before integrating, preserving flat zero stretches of the lower path.
  function limits(points, speed, settings) {
    if (!Number.isFinite(speed) || speed < 0 || speed > 15) throw new RangeError('slope');
    let need = 0;
    for (let i = 1; i < points.length; i++) {
      const [a, x] = points[i - 1],
        [b, y] = points[i];
      need = Math.max(need, Math.abs(y - x) / (b - a));
    }
    if (need > speed + 1e-10) return { need, compatible: false };
    function extreme(sign) {
      const g0 = points[0][1],
        path = [[0, g0]];
      let mg = settings.delay * C.rate(g0, g0, settings);
      function add(t, g) {
        const [a, x] = path.at(-1);
        if (t <= a + 1e-10) return;
        const span = Math.min(t, 120 - settings.delay) - a;
        if (span > 0) mg += span * C.rate(x, Math.max(0, x + ((g - x) * span) / (t - a)), settings);
        path.push([t, g]);
      }
      for (let j = 1; j < points.length; j++) {
        const [a, x] = points[j - 1],
          [b, y] = points[j];
        if (speed > 0) {
          const cross = (a + b + (sign * (y - x)) / speed) / 2;
          const g = x + sign * (cross - a) * speed;
          if (sign < 0 && g < 0) {
            add(a + x / speed, 0);
            add(b - y / speed, 0);
          } else add(Math.max(a, Math.min(b, cross)), Math.max(0, g));
        }
        add(b, y);
      }
      return { mg, path };
    }
    return { need, compatible: true, lower: extreme(-1), upper: extreme(1) };
  }
  function solve(mask, visible, method = 'ridge', renal = {}, speed = 3) {
    if (
      !methods.includes(method) ||
      !renal ||
      typeof renal !== 'object' ||
      Array.isArray(renal) ||
      Object.keys(renal).some((k) => !Object.hasOwn(profile, k))
    )
      throw new RangeError('method or renal control');
    const settings = D.kidney({ ...profile, ...renal, initial: 0 });
    const curves = reconstruct(mask, visible),
      points = curves.points;
    const selected = mask === 'five' ? 'line' : method;
    const paths = {};
    const knots = (v) => v.map((g, i) => [times[i], g]);
    for (const k of methods) if (curves[k]) paths[k] = C.collect(knots(curves[k]), settings);
    const active = paths[selected],
      empty = points[0],
      last = points.at(-1);
    const chord = mask === 'ends' ? paths.line : C.collect([empty, last], settings);
    const noTrace = C.collect(knots(curves[selected]), { ...settings, trace: 0 });
    const bounds = limits(points, speed, settings);
    const volume = active.waterTotal;
    return {
      mask,
      method: selected,
      curves,
      paths,
      chord,
      bounds,
      speed,
      volume,
      spill: noTrace.collected,
      trace: Math.max(0, active.collected - noTrace.collected),
      ...timeline(active),
    };
  }
  // The forecast and retrospective reconstruction both use the same
  // delayed transport and mass balance. A forecast has no end assay.
  function timeline(active) {
    if (active.n !== 120 || active.settings.initial !== 0 || active.samples.length !== 1)
      throw new RangeError('One final collection required');
    const formedPrefix = new Float64Array(121);
    for (let k = 1; k <= 120; k++) formedPrefix[k] = formedPrefix[k - 1] + active.formed[k];
    return {
      active,
      settings: active.settings,
      formedPrefix,
      initial: D.filtrationAt(active.g[0], active.settings).excreted,
    };
  }
  // For a sample at t, the delay line stores the last d minutes of
  // production. At t=0 all d minutes come from the fasting state.
  function at(run, t) {
    if (!Number.isInteger(t) || t < 0 || t > 120) throw new RangeError('minute');
    const { active: p, settings: s, formedPrefix, initial } = run;
    const movingMg = Math.max(
      0,
      (s.delay - Math.min(t, s.delay)) * initial + formedPrefix[t] - formedPrefix[Math.max(0, t - s.delay)],
    );
    const g = p.g[t],
      filtered = ((t ? (g + p.g[t - 1]) * 0.5 : g) * s.filtration) / 100;
    const rate = t ? p.formed[t] : initial;
    const moving = { ml: s.delay * s.background, mg: movingMg },
      stock = { ml: p.volume[t], mg: p.mass[t] };
    const source = { ml: s.background, mg: rate };
    const concentration = (v) => (v.ml > 0 ? (100 * v.mg) / v.ml : null);
    // Slot 0 stores the delay, slot 1 the bladder, then one value per
    // minute of urine in transit, most proximal first. Empty is distinct
    // from an actual sample whose measured concentration is zero.
    const tint = (mgDl) => (mgDl === null ? -1 : Math.min(1, Math.log10(1 + mgDl) / 3));
    const stain = new Float32Array(17);
    stain[0] = s.delay;
    stain[1] = tint(concentration(stock));
    stain[2] = tint(concentration(source));
    for (let j = 1; j < s.delay; j++)
      stain[2 + j] = tint((100 * (t - j <= 0 ? initial : p.formed[t - j])) / s.background);
    return {
      t,
      g,
      stain,
      filtered,
      returned: Math.max(0, filtered - rate),
      rate,
      delivered: p.incoming[t],
      source,
      moving,
      stock,
      solute: [concentration(stock), concentration(moving), concentration(source)],
    };
  }
  function csv(run) {
    const { settings: s, active: p } = run;
    const rows = [
      [
        'scenario',
        'mask',
        'method',
        't_min',
        'draw_mg_dl',
        'plasma_mg_dl',
        'filtration_ml_min',
        'threshold_mg_dl',
        'trace_percent',
        'delay_min',
        'urine_ml_min',
        'filtered_mg_min',
        'reabsorbed_mg_min',
        'excretion_mg_min',
        'transit_mg',
        'arriving_mg',
        'bladder_mg',
        'bladder_ml',
        'bladder_mg_dl',
        'bladder_percent_wv',
        'endpoints_mg',
      ],
    ];
    for (let t = 0; t <= 120; t++) {
      const h = at(run, t);
      rows.push([
        'conditional_75g',
        run.mask,
        run.method,
        t,
        run.curves.points.find(([m]) => m === t)?.[1] ?? '',
        p.g[t],
        s.filtration,
        s.threshold,
        s.trace,
        s.delay,
        s.background,
        h.filtered,
        h.returned,
        h.rate,
        h.moving.mg,
        h.delivered,
        h.stock.mg,
        h.stock.ml,
        h.solute[0] ?? '',
        h.solute[0] === null ? '' : h.solute[0] / 1000,
        run.chord.mass[t],
      ]);
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  function request(text) {
    const s = String(text)
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[.?!。]+$/, '');
    if (/^(?:75\s*g\s*(?:요당|혈당)\s*(?:연구|검증)|75\s*g\s*study)$/.test(s))
      return { tab: 3, page: 'study' };
    const hit = s.match(
      /^(?:(?:75\s*g\s*)?(?:혈당\s*복원|채혈\s*비교|요당\s*복원)|(?:75\s*g\s*)(?:혈당|요당|glucose|collection)|glucose reconstruction)(?:\s+(.+))?$/,
    );
    if (!hit) return null;
    if (!hit[1] || /^(?:보여\s*줘|실험|보기)$/.test(hit[1])) return { tab: 3 };
    const chunks = hit[1]
      .replace(/\s*mg\s*\/\s*dl$/, '')
      .trim()
      .split(/(?:\s*,\s*|\s+)/);
    const mask = { 2: 'ends', 3: 't60', 5: 'five' }[chunks.length];
    if (!mask || chunks.some((k) => !/^\d{2,3}(?:\.\d{1,3})?$/.test(k) || !valid(Number(k))))
      return { invalid: true };
    return { tab: 3, mask, visible: chunks.map(Number) };
  }
  S.SparseCollection = Object.freeze({
    reconstruct,
    solve,
    timeline,
    at,
    csv,
    request,
    masks,
    methods,
    profile,
    times,
  });
})(globalThis.HWMStudio);
