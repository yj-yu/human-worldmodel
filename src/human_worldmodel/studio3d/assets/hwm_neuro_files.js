/* The anatomical PNG carries no physiological value. The time-series
 * export is separate and carries no attribution to a voxel. */
(function (S) {
  'use strict';
  const R = S.NeuroResponse;
  function csv(name, header, rows) {
    const data =
      [
        header,
        ...rows.map((r) =>
          r.map((v) => (typeof v === 'number' ? Number(v.toFixed(10)) : (v ?? ''))).join(','),
        ),
      ].join('\r\n') + '\r\n';
    return [new Blob([data], { type: 'text/csv;charset=utf-8' }), name + '.csv'];
  }
  function day(start, data, base, p, minute) {
    return csv(
      'conditional-brain-change',
      'model,elapsed_min,clock_min_from_midnight_day0,selected,plasma_mg_dl,plasma_mmol_l,change_mmol_l,instant_mmol_l,gain,tau_min,reference_mg_dl,reference_change_mmol_l,fit_sha256',
      data.time.map((i) => [
        'simulation_clamp_extrapolation',
        i,
        start + i,
        Number(i === minute),
        data.plasma[i] * S.Plasma.mg,
        data.plasma[i],
        data.lag[i],
        data.instant[i],
        p.gain,
        p.minutes,
        base ? base.plasma[i] * S.Plasma.mg : null,
        base?.lag[i],
        R.sha256,
      ]),
    );
  }
  function study(d) {
    const src = d.source,
      meta = [d.key, src.n, src.doi, d.clock, d.factor, d.align, R.sha256];
    const columns = R.names.map((k) => k + '_mmol_l');
    const rows = [
      ...src.times.map((m, i) => [
        ...meta,
        'plasma',
        m,
        src.plasma[i],
        d.input[i],
        null,
        null,
        ...columns.map(() => null),
      ]),
      ...src.observedAt.map((m, i) => [
        ...meta,
        'mrs',
        m,
        null,
        null,
        m,
        src.observed[i],
        ...columns.map(() => null),
      ]),
      ...d.times.map((m, i) => [
        ...meta,
        'matched',
        m,
        null,
        d.plasma[i],
        d.observations[i].join('+'),
        d.observed[i],
        ...R.names.map((k) => d.rows[k].curve[i]),
      ]),
    ];
    return csv(
      'occipital-' + d.key + '-' + d.clock + '-' + d.align + '-x' + d.factor,
      'group,n,doi,clock,plasma_factor,alignment,fit_sha256,series,minute,printed_plasma_mmol_l,input_mmol_l,mrs_minutes,observed_change_mmol_l,' +
        columns.join(','),
      rows,
    );
  }
  // Re-render from the full fields so a small phone can still export a
  // legible plate. This also leaves any GPU picking buffers untouched.
  function plate(data, v, t, names, layers) {
    const { fields, mesh, ghost } = data;
    const W = 2080,
      H = 1542,
      w = 1000,
      h = 620;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d'),
      theme = '#86e6d9';
    function text(value, x, y, size = 20, color = '#b4cada', weight = 500) {
      ctx.font = `${weight} ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(value, x, y);
    }
    ctx.fillStyle = '#06131f';
    ctx.fillRect(0, 0, W, H);
    text('HUMAN WORLD MODEL    /    ' + layers[v.layer], 32, 50, 32, '#e9f6ff', 650);
    text(
      'MNI152NLin2009cAsym    ·    1 mm    ·    RAS+    [ ' + v.point.join(',  ') + ' ] mm',
      1028,
      49,
      25,
      theme,
    );
    const active =
      v.layer === 't1'
        ? t('T1 표시 등치면', 'T1 display isosurface') + ' 150.5'
        : t('조직 확률 등치면', 'Tissue probability surface') + ' 0.5';
    text(active + '   ·   ' + mesh.triangles.toLocaleString('en-US') + ' △', 32, 90, 20);
    text(
      v.guide
        ? t(
            '금색 상자   ·   후두엽 18 mL 예시 위치',
            'Gold box    ·    illustrative 18 mL occipital placement',
          )
        : t('회색조 배경   ·   T1 MRI', 'Grayscale background    ·    T1 MRI'),
      1028,
      90,
      20,
      '#ffd78c',
    );
    const draw = document.createElement('canvas');
    draw.width = w;
    draw.height = h;
    const context = draw.getContext('2d');
    const render = document.createElement('canvas');
    render.width = w;
    render.height = h;
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 1050 : 30,
        y = 118 + Math.floor(i / 2) * 645,
        axis = [3, 0, 1, 2][i];
      const grad = ctx.createRadialGradient(x + w / 2, y + h / 2, 48, x + w / 2, y + h / 2, 595);
      grad.addColorStop(0, '#143344');
      grad.addColorStop(1, '#081827');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      if (axis === 3) {
        const f = S.NeuroCast.frame(w, h, v);
        const image = context.createImageData(w, h);
        S.NeuroCast.raster().draw(
          fields.t1,
          mesh,
          f,
          image.data,
          v.layer === 't1' ? null : fields[v.layer],
          ghost,
        );
        context.putImageData(image, 0, 0);
        ctx.drawImage(draw, x, y);
        const o = render.getContext('2d');
        o.setTransform(2, 0, 0, 2, 0, 0);
        S.NeuroMarks.overlay(o, w / 2, h / 2, v, f, true);
        ctx.drawImage(render, x, y);
      } else {
        context.save();
        context.scale(1.8, 1.8);
        S.NeuroMarks.slab(axis)(context, w / 1.8, h / 1.8, fields, v, true);
        context.restore();
        ctx.drawImage(draw, x, y);
      }
      const caption =
        axis === 3
          ? v.cut
            ? '3D    /    ' + names[v.axis]
            : '3D'
          : names[axis] + '    /    ' + 'XYZ'[axis] + '  ' + v.point[axis] + ' mm';
      text(caption, x + 18, y + 34, 19, '#dbebff', 600);
    }
    text(
      t(
        '표준 뇌 영상입니다. 색상은 해부 구조를 구분하며 포도당을 측정하지 않습니다.',
        'Population template. Colour identifies anatomical layers. MRI does not measure glucose here.',
      ),
      32,
      1453,
      22,
      '#dfedf8',
      550,
    );
    text(
      'Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University.',
      32,
      1492,
      19,
    );
    text(
      'MNI ICBM 152 nonlinear Asymmetric 2009c    ·    LicenseRef-HPND-MNI    ·    TemplateFlow    /    Masked, quantized and rendered for display',
      32,
      1522,
      17,
    );
    return canvas;
  }
  S.NeuroFiles = Object.freeze({ day, study, plate });
})(globalThis.HWMStudio);
