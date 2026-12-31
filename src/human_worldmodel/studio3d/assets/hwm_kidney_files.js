/* Numeric exports contain no text prompt, meal record or subject profile. */
(function (S) {
  'use strict';
  const D = S.KidneyData;
  function parameters(t, f, ui, clock, coupling) {
    return (
      JSON.stringify(
        {
          format: 'hwm.renal-case.v1',
          model: D.revision,
          source: D.source,
          credit: D.credit,
          derivative: 'Reduced model and sampled positions. Supplied hydraulic lengths.',
          inlet_mmHg: f.inlet,
          outlet_mmHg: S.Kidney.outlet,
          selected_source_id: t.id[f.selected],
          diameter_ratio: f.scale,
          reference: { inlet_mmHg: t.baseField.inlet, diameter_ratio: 1 },
          systemic: coupling,
          flow_mL_min: f.total,
          flow_cv: f.cv,
          filtration: {
            note: 'Supply feasibility only. No clinical interpretation.',
            affine_mL_min: f.affine,
            ...S.Kidney.supply(t, f, ui.plasma),
          },
          arterial_transport: clock
            ? {
                capacity_mL: clock.capacity,
                mean_s: clock.mean,
                median_s: clock.quantile(0.5),
                mark_time_s: ui.time,
                arrived_fraction: clock.fraction(ui.time),
                end: 'distal arterial tips',
              }
            : null,
        },
        null,
        2,
      ) + '\n'
    );
  }
  function csv(t, f, clock) {
    const base = t.baseField;
    const rows = [
      [
        'source_id',
        'parent_source_id',
        'represented_outlets',
        'length_um',
        'diameter_um',
        'reference_diameter_um',
        'pressure_mmHg',
        'reference_pressure_mmHg',
        'flow_mL_min',
        'reference_flow_mL_min',
        'outlet_flow_group_mL_min',
        'mean_speed_mm_s',
      ],
    ];
    if (clock) rows[0].push('edge_time_s', 'distal_arrival_s');
    rows[0].push('source_doi', 'adapted_from');
    for (let i = 0; i < t.n; i++) {
      const row = [
        t.id[i],
        i ? t.id[t.parent[i]] : '',
        t.count[i],
        t.length[i],
        2 * t.radius[i] * (i === f.selected ? f.scale : 1),
        2 * t.radius[i],
        f.pressure[i],
        base.pressure[i],
        f.flow[i],
        base.flow[i],
        f.tail[i],
        S.KidneyBoard.speed(f, t, i),
      ];
      if (clock) row.push(clock.delay[i], clock.arrival[i]);
      row.push(D.source, '"' + D.credit + '"');
      rows.push(row);
    }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.KidneyFiles = Object.freeze({ parameters, csv });
})(globalThis.HWMStudio);
