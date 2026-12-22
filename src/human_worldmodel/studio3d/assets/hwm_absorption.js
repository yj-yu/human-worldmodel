/* Whole-organ readouts from the exact same schedule as the body.
 * The angular cut, microgeometry and camera never enter either audit. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const fields = {
    uptake: ['소장 흡수 속도', 'Intestinal uptake', 'g/min', 3, 'uptake_g_min'],
    appearance: ['혈중 유입 속도', 'Systemic appearance', 'g/min', 3, 'appearance_g_min'],
    intestine: ['소장 잔량', 'In intestine', 'g', 2, 'intestine_g'],
    glucose: ['혈당', 'Glucose', 'mg/dL', 1, 'glucose_mg_dl'],
    insulin: ['인슐린', 'Insulin', 'µU/mL', 1, 'insulin_uU_ml'],
    urine: ['방광 내 요당 농도', 'Bladder glucose', 'mg/dL', 2, 'bladder_mg_dl'],
    consumed: ['섭취 누계', 'Consumed', 'g', 2, 'consumed_g'],
    stomach: ['위 잔량', 'In stomach', 'g', 2, 'stomach_g'],
    absorbed: ['흡수 누계', 'Absorbed', 'g', 2, 'absorbed_g'],
    systemic: ['혈중 유입 누계', 'In circulation to date', 'g', 2, 'cumulative_appearance_g'],
    unassigned: ['흡수 후 미배정', 'Unassigned', 'g', 2, 'unassigned_g'],
    excreted: ['신장 배설 속도', 'Renal excretion', 'mg/min', 3, 'excreted_mg_last_minute'],
  };
  function trace(run, at = 0, factor = 1) {
    const { rows, mass, data, renal } =
      factor === 1 && at === 0 ? D.metabolism(run) : D.uptakeExperiment(run, at, factor);
    const coefficients = Float64Array.from(mass.systemicRate, (_, i) => D.uptakeRate * (i < at ? 1 : factor));
    const series = {
      ...mass,
      uptake: Float64Array.from(mass.systemicRate, (x) => x / D.systemicFraction),
      appearance: mass.systemicRate,
      glucose: data.glucose,
      insulin: data.insulin,
      urine: renal.concentration,
      excreted: renal.excreted,
      unassigned: Float64Array.from(mass.absorbed, (x, i) => x - mass.systemic[i]),
    };
    return { rows, series, coefficients, renal };
  }
  function records(a, b, from, factor) {
    const round = (v) => (Number.isFinite(v) ? Number(v.toFixed(10)) : '');
    const rows = [
      [
        'simulation',
        'minute',
        'change_minute',
        'target_multiplier',
        'uptake_coefficient_per_min',
        ...Object.values(fields).map((x) => x[4]),
        'before_void_ml',
        'void_ml',
        'void_glucose_mg',
        'void_glucose_mg_dl',
        'void_glucose_pct_w_v',
      ],
    ];
    for (let i = 0; i < a.coefficients.length; i++) {
      for (const [arm, x] of [
        ['A', a],
        ['B', b],
      ]) {
        const r = x.renal;
        const c = r.voided[i] > 0 ? r.concentration[i] : null;
        rows.push([
          arm,
          i,
          from,
          arm === 'A' ? 1 : factor,
          round(x.coefficients[i]),
          ...Object.keys(fields).map((key) => round(x.series[key][i])),
          round(r.beforeVolume[i]),
          round(r.voided[i]),
          round(r.released[i]),
          round(c),
          round(c === null ? null : c / 1000),
        ]);
      }
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.Absorption = Object.freeze({ trace, records, fields });
})(globalThis.HWMStudio);
