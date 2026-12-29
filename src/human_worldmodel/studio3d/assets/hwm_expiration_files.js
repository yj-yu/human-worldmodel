(function (S) {
  'use strict';
  const D = S.ExpirationData,
    C = S.ExpirationChart;
  // Survey volumes and the normalized geometry have different units.
  // Hold one camera station and two optional material points fixed for
  // all rows. A ray can meet a different triangle as the template moves.
  function optical(series, { reference, nav }) {
    const P = S.AirwayProbe,
      T = S.AirwayTravel;
    const { cal, inspect, surface } = reference;
    const { d, path, pins, yaw, pitch, baseline } = nav;
    const lobe = ['RUL', 'RML', 'RLL', 'LUL', 'LLL'][path.lobe];
    const fields = [
      'geometry',
      'mesh',
      'deformation_mesh',
      'lobe',
      'terminal_node',
      'rest_route_mm',
      'yaw_rad',
      'pitch_rad',
      'display_radial_scale',
      'display_vertical_scale',
      'display_center_ray_mm',
      'ray_on_connector',
      'pin_A_x_mm',
      'pin_A_y_mm',
      'pin_A_z_mm',
      'pin_B_x_mm',
      'pin_B_y_mm',
      'pin_B_z_mm',
      'pin_A_mesh',
      'pin_B_mesh',
      'display_AB_mm',
      'first_AB_mm',
      'change_AB_mm',
    ];
    const number = (x) => (x == null ? '' : x.toFixed(6));
    const level = (a) => (a ? (a.full ? 'full' : 'base') : '');
    function row(seconds) {
      const { volume } = S.ExpirationScene.frame(series, seconds);
      const tr = T.stretch(cal, volume),
        cam = T.camera(path, d, tr, yaw, pitch);
      const hit = inspect.hit(cam, cam.front);
      const gap = pins.length === 2 ? P.span(...pins, tr) : null;
      const location = (a) => {
        if (!a) return ['', '', ''];
        const p = P.world(a, tr);
        p[1] += S.AirwayJoint.y;
        return p.map(number);
      };
      return [
        'atlas_simulation',
        level(surface),
        level(reference.basis ?? surface),
        lobe,
        path.tip,
        ...[cam.d, yaw, pitch, tr.scale, tr.vertical, hit?.range].map(number),
        hit ? Number(hit.patch) : '',
        ...location(pins[0]),
        ...location(pins[1]),
        level(pins[0]),
        level(pins[1]),
        number(gap),
        number(baseline),
        number(gap == null ? null : gap - baseline),
      ].join(',');
    }
    return { header: fields.join(','), row };
  }
  function csv(series, observation) {
    const { trace: a, prior: b } = series;
    const view = observation ? optical(series, observation) : null;
    const rows = [
      'seconds,segment,expired_L,previous_L,difference_L,increment_L,previous_increment_L,mean_flow_L_s,additional_L',
    ];
    if (view) rows[0] += ',' + view.header;
    const number = (v) => (v == null ? '' : v.toFixed(8));
    for (let i = 0; i <= 60; i++) {
      const da = i ? a[i] - a[i - 1] : null,
        db = i ? b[i] - b[i - 1] : null;
      const cols = [a[i], b[i], a[i] - b[i], da, db, i ? da * 10 : null, i >= 10 ? a[i] - a[10] : null];
      rows.push(
        [(i / 10).toFixed(1), i <= 10 ? 'input' : 'forecast', ...cols.map(number)].join(',') +
          (view ? ',' + view.row(i / 10) : ''),
      );
    }
    return rows.join('\n') + '\n';
  }
  function file(kind, state, series, config, observation) {
    if (kind === 'csv')
      return [
        new Blob([csv(series, observation)], { type: 'text/csv;charset=utf-8' }),
        observation ? 'hwm-expiration-inside.csv' : 'hwm-expiration.csv',
      ];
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
    const { sample, prior, inside } = result;
    const labels = inside ? S.AirwayMarkup.labels(t) : null;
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
    blit(
      inside
        ? t('날숨과 기도 안쪽', 'Expiration inside the airways')
        : t('날숨과 기관지', 'Expiration and airways'),
      24,
      35,
      20,
      '#e6f6ff',
      580,
    );
    blit('HUMAN WORLD MODEL    /    ' + t('합성 예시', 'SIMULATION'), 595, 31, 11, '#75e8d3', 600, 244);
    // Very wide enlarged views contain large empty lateral gutters. Preserve
    // both canvas transforms and clip only that empty margin at the home zoom.
    const fit = Math.min(428 / mesh.width, (inside ? 364 : 388) / mesh.height);
    const ratio =
      !inside && view.zoom <= 1 && !view.track
        ? Math.min(428 / Math.min(mesh.width, mesh.height), 388 / mesh.height)
        : fit;
    const w = mesh.width * ratio,
      h = mesh.height * ratio,
      x = 222 - w / 2,
      y = (inside ? 240 : 252) - h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 58, 432, 388);
    ctx.clip();
    for (const c of [mesh, overlay]) ctx.drawImage(c, x, y, w, h);
    ctx.restore();
    const detail = (view.layer === 'stream' || view.layer === 'tree') && view.fine;
    if (inside) {
      const mm = (a) => (a == null ? '–' : a.toFixed(1) + ' mm');
      const span =
        inside.span == null
          ? ''
          : '   ·   A–B ' + mm(inside.span) + '  (Δ ' + mm(inside.span - inside.baseline) + ')';
      blit(
        l.lobes[inside.lobe] +
          '   /   ' +
          labels.modes[inside.mode] +
          '   /   ' +
          t('입구부터 ', 'From inlet ') +
          mm(inside.cam.d),
        24,
        443,
        13,
        '#f5c78d',
        540,
        400,
      );
      blit(
        t('정면 벽 ', 'Wall ahead ') +
          mm(inside.range) +
          span +
          '    ·    ' +
          (inside.full ? t('상세', 'Full') : t('기본', 'Base')),
        24,
        465,
        12,
        '#b6d6e0',
        440,
        400,
      );
    } else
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
    blit(labels?.note || l.note, 24, 500, 11);
    blit(
      'CDC/NCHS NHANES 2007–2012   ·   BodyParts3D 3.0, © The Database Center for Life Science, CC BY 4.0   ·   Human World Model',
      24,
      517,
      10,
      '#829eaf',
    );
    return new Promise((ok, no) =>
      page.toBlob(
        (v) => (v ? ok([v, inside ? 'hwm-expiration-inside.png' : 'hwm-expiration.png']) : no(Error('PNG'))),
        'image/png',
      ),
    );
  }
  S.ExpirationFiles = Object.freeze({ file, csv, report, optical });
})(globalThis.HWMStudio);
