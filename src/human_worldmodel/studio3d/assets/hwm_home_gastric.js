/* One motility cycle at fixed atlas volume. The ten MRI windows
 * constrain a wave, not a meal's volume or an individual's emptying.
 * All sections are evaluated in the same material space as the mesh. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.Gastric;
  const positions = Object.freeze([-5.8, 4.2, 14.2]);
  const steps = 200;
  const doi = '10.1016/j.ijpx.2026.100557';
  const profiles = new Map();
  const waves = new Map();
  function study(index) {
    if (!Number.isInteger(index) || !S.GastricCycles[index]) throw new RangeError('gastric study');
    if (!waves.has(index)) {
      const record = S.GastricCycles[index];
      const sites = positions.map((x, i) => ({ x, depth: G.amplitude(record.slices[i] / 100) }));
      waves.set(index, { ...record, sites });
    }
    return waves.get(index);
  }
  // A cycle starts relaxed at the middle section and ends there.
  function signal(index, phase, mark = 1, wall = true) {
    if (
      !(
        Number.isFinite(phase) &&
        phase >= 0 &&
        phase <= 1 &&
        Number.isInteger(mark) &&
        positions[mark] !== undefined
      )
    )
      throw new RangeError('gastric cycle');
    const motion = study(index),
      period = 60 / motion.cpm[0];
    const offset = 0.5 - positions[1] / (period * motion.speed[0]);
    return {
      index,
      phase,
      at: phase * period,
      period,
      mark,
      x: positions[mark],
      wall: !!wall,
      motion,
      angle: (phase === 1 ? 0 : phase) + offset,
      key: [index, phase, mark, +!!wall],
    };
  }
  function profile(index) {
    if (profiles.has(index)) return profiles.get(index);
    const { motion, period } = signal(index, 0);
    const stomach = G.create(2).meshes[0];
    const columns = positions.map((x) => {
      const sample = G.antralSection(stomach, x);
      const rest = sample(0, null);
      const section = (phase) => sample(signal(index, phase).angle, motion);
      const areas = Array.from({ length: steps }, (_, i) => section(i / steps).cm2);
      // Median of the largest 10% of areas. The repeated endpoint
      // belongs in the plot and CSV only, never twice in this statistic.
      const sorted = areas.slice().sort((a, b) => b - a);
      const ref = (sorted[9] + sorted[10]) / 2;
      const reduction = (area) => Math.max(0, 1 - area / ref);
      const mean = areas.reduce((sum, a) => sum + reduction(a), 0) / steps;
      const peak = areas.indexOf(sorted[steps - 1]) / steps;
      const read = (phase) => {
        const { lines, cm2 } = section(phase);
        return { lines, cm2, reduction: reduction(cm2) };
      };
      areas.push(areas[0]);
      return { x, rest, ref, areas, reduction, mean, peak, read };
    });
    const info = { index, columns, motion, period };
    profiles.set(index, info);
    return info;
  }
  // Use the identical closed surface for the distance/area readouts and
  // the animated wall. The display's lip sits outside this lumen.
  function surface() {
    const state = G.create(2);
    const views = new Map();
    let angle, index, current;
    function frame(s) {
      if (current && index === s.index && angle === s.angle && current.wall === s.wall) return current;
      G.update(state, state.geo.base, s.angle, s.motion);
      if (!views.has(s.wall))
        views.set(s.wall, S.GastricRenderer.topology(state, s.wall ? 'wall' : 'outer', 0, false, 310));
      const mesh = S.GastricRenderer.update(state, views.get(s.wall));
      index = s.index;
      angle = s.angle;
      current = { wall: s.wall, mesh };
      return current;
    }
    return { frame, state };
  }
  const f = (x) => Number(x.toFixed(9));
  function csv(index) {
    const { columns, motion: m, period } = profile(index);
    const rows = [
      'study_meal,scan_start_min_after_capsule,scan_end_min_after_capsule,group_n,cycles_per_min,apparent_speed_mm_s,timing_source,study_mean_occlusion_pct,occlusion_source,model_s,phase,section_index,atlas_x_mm,area_cm2,reference_cm2,reduction_pct,mean_reduction_pct,doi',
    ];
    for (let i = 0; i <= steps; i++) {
      for (const [k, c] of columns.entries()) {
        const a = c.areas[i];
        rows.push(
          [
            m.arm ? 'liquid' : 'solid',
            m.start,
            m.minute,
            12,
            m.cpm[0],
            m.speed[0],
            m.cpm.length > 1 ? 'text' : 'figure',
            m.slices[k],
            k === 0 && m.occlusion.length > 1 ? 'text' : 'figure',
            f((period * i) / steps),
            i / steps,
            k + 1,
            c.x,
            f(a),
            f(c.ref),
            f(100 * c.reduction(a)),
            f(100 * c.mean),
            doi,
          ].join(','),
        );
      }
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.HomeGastric = Object.freeze({ positions, steps, doi, signal, profile, surface, csv });
})(globalThis);
