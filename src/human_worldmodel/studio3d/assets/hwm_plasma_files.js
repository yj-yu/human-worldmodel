/* Export the actual series, the locked lab evaluation, or the selected view. */
(function (S) {
  'use strict';
  const { Plasma: P, Appearance: A } = S;
  const fix = (v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v);
  function table(columns, rows, file) {
    const txt = [columns, ...rows.map((row) => row.map(fix).join(','))].join('\r\n') + '\r\n';
    return [new Blob([txt], { type: 'text/csv;charset=utf-8' }), file + '.csv'];
  }
  function point(mmol, side) {
    const p = P.sample(mmol, side);
    return [mmol, p.mg, side, p.volume * 1e21, p.mean, p.n, p.alpha, p.beta];
  }
  function day(run, series, side, manual) {
    const raw = manual != null;
    const rows = raw
      ? [[null, null, ...point(manual / P.mg, side), null, null, null, null, null, null]]
      : Array.from(run.data.glucose, (v, m) => {
          const s = series.renal.samples.find((s) => s.at === m);
          return [
            m,
            run.start + m,
            ...point(v / P.mg, side),
            series.mass.absorbed[m],
            series.mass.systemicRate[m],
            s?.ml,
            s?.mg,
            s?.mgDl,
            s?.weightVolumePct,
          ];
        });
    return table(
      'minute,clock_min,mmol_L,mg_dL,side_nm,volume_zL,expected_glucose,display_count,illustrative_alpha,illustrative_beta,absorbed_g,systemic_g_min,void_ml,urine_glucose_mg,urine_mg_dL,urine_percent_w_v',
      rows,
      raw ? 'plasma-manual' : 'plasma-simulation',
    );
  }
  function curves(arm, key, side) {
    const report = A.score(),
      g = report.glucose[arm],
      r = report.rate[arm],
      d = A.data.curves[arm];
    return table(
      'source_doi,group,model,glucose_n,rate_n,minute,trapezoid_min,observed_mmol_L,estimate_mmol_L,observed_delta_mg_dL,estimate_delta_mg_dL,rate_unit,observed_rate,model_g_min,observed_share,model_share,observed_rate_lo,observed_rate_hi,side_nm,expected_from_mean,expected_from_fit,training_doi,license',
      g.t.map((t, i) => {
        const z = A.reading(arm, key, i);
        return [
          d.study === 'nichol' ? '10.3390/nu12010029' : '10.1093/ajcn/nqz017',
          arm,
          key,
          d.n.glucose,
          d.n.rate,
          t,
          r.w[i],
          z.observed,
          z.predicted,
          g.obs[i],
          g.fits[key]?.values[i],
          r.unit,
          z.rate,
          z.gPerMin,
          z.observedShare,
          z.predictedShare,
          r.lo[i],
          r.hi[i],
          side,
          P.sample(z.observed, side).mean,
          z.predicted == null ? null : P.sample(z.predicted, side).mean,
          '10.15125/bath-00608',
          'CC BY 4.0',
        ];
      }),
      'appearance-' + arm + '-' + key,
    );
  }
  function summary() {
    const rows = [];
    for (const [kind, values] of Object.entries(A.score())) {
      for (const [key, group] of Object.entries(values)) {
        for (const [m, v] of Object.entries(group.errors)) {
          rows.push([
            key,
            kind,
            m,
            kind === 'rate' ? 'timing_TV' : 'MAE_mg_dL',
            v,
            group.peaks?.observed,
            group.peaks?.[m],
            ...(m === 'joint' ? [group.delta, ...group.limits] : [null, null, null]),
          ]);
        }
      }
    }
    return table(
      'group,outcome,model,metric,error,observed_peak_min,predicted_peak_min,joint_minus_glucose,bound_lo,bound_hi',
      rows,
      'appearance-comparison',
    );
  }
  async function png(source, title, values, sourceText) {
    const out = document.createElement('canvas'),
      ctx = out.getContext('2d');
    const w = (out.width = 1600),
      vh = Math.min(1540, Math.round((w * source.height) / source.width)),
      h = (out.height = vh + 270);
    ctx.fillStyle = '#0b2031';
    ctx.fillRect(0, 0, w, h);
    const bar = Math.min(w, (vh * source.width) / source.height);
    ctx.drawImage(source, (w - bar) / 2, 144, bar, vh);
    ctx.fillStyle = '#67e4ce';
    ctx.font = '700 32px system-ui';
    ctx.fillText('HUMAN WORLDMODEL     /     ' + title, 44, 59, w - 88);
    ctx.fillStyle = '#f0f8fd';
    ctx.font = '600 37px system-ui';
    ctx.fillText(values, 44, 114, w - 88);
    ctx.fillStyle = '#e7f2fb';
    ctx.font = '500 30px system-ui';
    ctx.fillText(sourceText, 44, h - 73, w - 88);
    ctx.fillStyle = '#9eb7c9';
    ctx.font = '500 25px system-ui';
    ctx.fillText(
      'wwPDB CCD · GLC / BGC     ·     Ideal geometry     ·     Positions and solution composition are illustrative',
      44,
      h - 29,
      w - 88,
    );
    return [await new Promise((resolve) => out.toBlob(resolve)), 'plasma-glucose.png'];
  }
  S.PlasmaFiles = Object.freeze({ day, curves, summary, png });
})(globalThis.HWMStudio);
