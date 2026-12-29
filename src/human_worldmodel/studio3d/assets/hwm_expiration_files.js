(function (S) {
  'use strict';
  const D = S.ExpirationData,
    C = S.ExpirationChart;
  function csv({ trace: a, prior: b }) {
    const rows = [
      'seconds,segment,expired_L,previous_L,difference_L,increment_L,previous_increment_L,mean_flow_L_s,additional_L',
    ];
    const number = (v) => (v == null ? '' : v.toFixed(8));
    for (let i = 0; i <= 60; i++) {
      const da = i ? a[i] - a[i - 1] : null,
        db = i ? b[i] - b[i - 1] : null;
      const cols = [a[i], b[i], a[i] - b[i], da, db, i ? da * 10 : null, i >= 10 ? a[i] - a[10] : null];
      rows.push([(i / 10).toFixed(1), i <= 10 ? 'input' : 'forecast', ...cols.map(number)].join(','));
    }
    return rows.join('\n') + '\n';
  }
  function file(kind, state, series, config) {
    if (kind === 'csv')
      return [new Blob([csv(series)], { type: 'text/csv;charset=utf-8' }), 'hwm-expiration.csv'];
    if (kind === 'python')
      return [
        new Blob([S.ExpirationPython], { type: 'text/x-python;charset=utf-8' }),
        'expiration_predict.py',
      ];
    if (kind !== 'json' && kind !== 'model') throw Error('Unknown file');
    const { inputs, step, source, profile } = state;
    const data = {
      ...D,
      demo: {
        inputs,
        method: series.method,
        config,
        step,
        source,
        profileIndex: profile,
        purpose: 'Synthetic experiment only. No individual clinical interpretation.',
      },
    };
    return [
      new Blob([JSON.stringify(data) + '\n'], { type: 'application/json' }),
      'hwm-expiration-model.json',
    ];
  }
  function report(host, overlay, series, view, result, l, t, custom) {
    const mesh = Array.from(host.querySelectorAll('canvas')).find((c) => c.style.display !== 'none');
    if (!mesh?.width || !result) throw Error('Missing scene');
    const { sample, prior } = result;
    const page = document.createElement('canvas');
    page.width = 1720;
    page.height = 1060;
    const ctx = page.getContext('2d');
    ctx.scale(2, 2);
    const blit = (text, x, y, size = 12, color = '#a2c1cd', bold = 400, max = 815) => {
      ctx.fillStyle = color;
      ctx.font = bold + ' ' + size + 'px system-ui, sans-serif';
      ctx.fillText(text, x, y, max);
    };
    const fill = (x, y, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };
    fill(0, 0, 860, 530, '#071421');
    const radial = ctx.createRadialGradient(225, 220, 10, 225, 220, 290);
    radial.addColorStop(0, '#1a3746');
    radial.addColorStop(1, '#071421');
    fill(0, 56, 444, 400, radial);
    blit(t('날숨과 기관지', 'Expiration and airways'), 24, 35, 20, '#e6f6ff', 580);
    blit('HUMAN WORLD MODEL    /    ' + t('합성 예시', 'SIMULATION'), 595, 31, 11, '#75e8d3', 600, 244);
    // Very wide enlarged views contain large empty lateral gutters. Preserve
    // both canvas transforms and clip only that empty margin at the home zoom.
    const fit = Math.min(428 / mesh.width, 388 / mesh.height);
    const ratio =
      view.zoom <= 1 && !view.track
        ? Math.min(428 / Math.min(mesh.width, mesh.height), 388 / mesh.height)
        : fit;
    const w = mesh.width * ratio,
      h = mesh.height * ratio,
      x = 222 - w / 2,
      y = 252 - h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 58, 432, 388);
    ctx.clip();
    for (const c of [mesh, overlay]) ctx.drawImage(c, x, y, w, h);
    ctx.restore();
    const detail = (view.layer === 'stream' || view.layer === 'tree') && view.fine;
    blit(
      l.layers[view.layer] +
        (detail ? t(' · 가는 가지는 추정', ' · Synthetic distal branches') : '') +
        '   /   ' +
        (view.selected >= 0 ? l.lobes[view.selected] : t('전체 폐', 'Both lungs')),
      24,
      465,
      12,
      '#9abccd',
      420,
      400,
    );
    blit(
      l.methods[series.method] + (custom ? t(' · 조정한 설정', ' · Modified settings') : ''),
      456,
      74,
      15,
      '#e6f5fb',
      540,
      377,
    );
    for (const [u, key, val, c] of [
      [456, t('첫 1초', 'First 1 s'), series.trace[10], C.colors[1]],
      [583, t('이후 5초', 'Next 5 s'), series.estimate[49], C.colors[2]],
      [718, t('합계', 'Total'), series.trace[60], '#eef8ff'],
    ]) {
      blit(key, u, 101);
      blit(val.toFixed(3) + ' L', u, 125, 18, c, 560);
    }
    function graph(rate, top) {
      ctx.save();
      ctx.translate(445, top);
      C.draw(ctx, 391, 99, series, sample.seconds, rate);
      ctx.restore();
    }
    graph(false, 150);
    graph(true, 262);
    for (const [k, name] of [l.before, l.early, l.late].entries()) {
      const x = 459 + k * 120;
      fill(x, 379, 18, 2, C.colors[k]);
      blit(name, x + 23, 384, 11);
    }
    blit(
      sample.seconds.toFixed(3) +
        ' s     ' +
        sample.flow.toFixed(2) +
        ' L/s     ' +
        sample.volume.toFixed(3) +
        ' L',
      456,
      417,
      17,
      '#dff8f5',
      540,
    );
    blit(
      t('직전 시도 같은 시점', 'Previous effort at this time') + '   ' + prior.volume.toFixed(3) + ' L',
      456,
      439,
      12,
    );
    blit(
      series.support.any
        ? l.errors.limits
        : t(
            '폐 운동은 두 시도의 6초 총량에 맞춘 상대 표시입니다.',
            'Motion is scaled to the larger of the two totals.',
          ),
      456,
      462,
      11,
      series.support.any ? '#f7bc7b' : '#96b8c9',
      420,
      382,
    );
    fill(24, 480, 812, 0.7, '#325064');
    blit(l.note, 24, 500, 11);
    blit(
      'CDC/NCHS NHANES 2007–2012   ·   BodyParts3D 3.0, © The Database Center for Life Science, CC BY 4.0   ·   Human World Model',
      24,
      517,
      10,
      '#829eaf',
    );
    return new Promise((ok, no) =>
      page.toBlob((v) => (v ? ok([v, 'hwm-expiration.png']) : no(Error('PNG'))), 'image/png'),
    );
  }
  S.ExpirationFiles = Object.freeze({ file, csv, report });
})(globalThis.HWMStudio);
