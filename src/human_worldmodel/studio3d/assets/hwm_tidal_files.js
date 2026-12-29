/* Export phase samples, never the prompt, dated events or profile fields.
 * Use separate seconds columns for the two minutes being compared. */
(function (S) {
  'use strict';
  const fields = [
    'minute_index',
    'seconds',
    'rate_min',
    'tidal_mL',
    'ventilation_L_min',
    'expansion_mL',
    'inward_flow_L_s',
    'tag_target_mL',
    'tag_entered_mL',
    'tag_central_mL',
    'tag_distal_mL',
    'tag_returned_mL',
    'tag_balance_error_mL',
    'inlet_fraction',
    'oxygen_uptake_mL_min',
    'co2_output_mL_min',
  ];
  const num = (v) => (v == null ? '' : v.toFixed(8));
  function values(row, sample) {
    const g = row.gas,
      v = sample.tag;
    return [
      row.minute,
      ...[
        sample.seconds,
        g.rr,
        g.tidal,
        g.ve,
        sample.volume * 1000,
        sample.flow,
        row.tag.dose,
        v.put,
        v.central,
        v.distal,
        v.out,
        v.residual,
        v.inlet,
        g.u,
        g.flow ? g.c : null,
      ].map(num),
    ];
  }
  function csv(series, observation, view = {}) {
    const { current, prior } = series;
    const { fixed, tail, pool, capacity } = current.tag.options;
    const optical = observation ? S.ExpirationFiles.optical(series, observation) : null;
    const station = observation ? S.AirwayTravel.station(observation.nav.path, observation.nav.d) : null;
    const focus = station?.edge || (view.focus ? S.AirwayTag.central().tree.nodes[view.focus] : null);
    const position = station ?? (view.station?.id === focus?.id ? view.station : null);
    const rows = [
      [
        'phase',
        'direction',
        'tag_mode',
        'tag_requested_mL',
        'tag_clipped',
        'reference_tag_clipped',
        'reference_tag_start_pct',
        'reference_tag_end_pct',
        'tag_start_pct',
        'tag_end_pct',
        'initial_distal_mL',
        'central_storage_pct',
        'central_storage_mL',
        'shown_expansion_mL',
        'shape_clipped',
        ...fields,
        ...fields.map((k) => 'reference_' + k),
        'edge_id',
        'edge_fraction',
        'share',
        'local_inward_flow_mL_s',
        'local_tag_fraction',
        ...['RUL', 'RML', 'RLL', 'LUL', 'LLL'].flatMap((k) => [
          k + '_central_mL',
          k + '_distal_mL',
          k + '_returned_mL',
        ]),
      ].join(',') + (optical ? ',' + optical.header : ''),
    ];
    for (let j = 0; j <= 100; j++) {
      const phase = j / 100,
        s = series.seconds * phase,
        result = series.frame(s),
        sample = result.sample;
      const site = series.station({ sample, focus, station: position });
      const row = [
        phase.toFixed(2),
        j === 0 || j === 41 || j === 100 ? 'turn' : sample.rising ? 'in' : 'out',
        fixed ? (tail ? 'last' : 'first') : 'share',
        fixed || '',
        Number(current.tag.clipped),
        Number(prior.tag.clipped),
        num(prior.tag.start),
        num(prior.tag.end),
        num(current.tag.start),
        num(current.tag.end),
        pool,
        capacity,
        num(current.tag.capacity),
        num(result.volume),
        Number(result.clipped),
        ...values(current, sample),
        ...values(prior, result.prior),
        focus?.id ?? '',
        site ? num(position?.t ?? 1) : '',
        num(site?.weight),
        site ? num(site.flow * 1000) : '',
        num(site?.fraction),
        ...sample.tag.byLobe.flatMap((q) => [q.central, q.distal, q.out].map(num)),
      ];
      rows.push(row.join(',') + (optical ? ',' + optical.row(s) : ''));
    }
    return rows.join('\n') + '\n';
  }
  function file(series, observation, view) {
    return [
      new Blob([csv(series, observation, view)], { type: 'text/csv;charset=utf-8' }),
      'hwm-tidal-air.csv',
    ];
  }
  function report(host, overlay, series, view, result, l, t, state) {
    const mesh = Array.from(host.querySelectorAll('canvas')).find((v) => v.style.display !== 'none');
    if (!mesh?.width || !mesh.height || !result) throw Error('Missing frame');
    const { sample, inside, phase } = result;
    const tag = sample.tag,
      o = series.current.tag.options,
      q = series.current.gas;
    const page = document.createElement('canvas');
    page.width = 1800;
    page.height = 1180;
    const g = page.getContext('2d');
    g.scale(2, 2);
    const light = '#e7f6ff',
      mint = '#73e3ce',
      amber = '#ffc37b',
      muted = '#a6bfcd',
      blue = '#88c2ff';
    const say = (v, x, y, size = 12, c = muted, bold = 460, w = 831) => {
      g.fillStyle = c;
      g.font = bold + ' ' + size + 'px system-ui,sans-serif';
      g.fillText(v, x, y, w);
    };
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    box(0, 0, 900, 590, '#071522');
    say(t('한 호흡 안에서 공기 따라가기', 'Following air through a breath'), 22, 36, 20, light, 650, 448);
    say('HUMAN WORLDMODEL   /   ' + t('가상 표식', 'PASSIVE LABEL'), 661, 33, 11, mint, 650, 219);
    const bg = g.createRadialGradient(229, 240, 10, 229, 240, 300);
    bg.addColorStop(0, '#183747');
    bg.addColorStop(1, '#071522');
    box(17, 57, 432, 349, bg);
    const z = Math.min(432 / mesh.width, 349 / mesh.height),
      w = z * mesh.width,
      h = z * mesh.height;
    for (const c of [mesh, overlay]) g.drawImage(c, 233 - w / 2, 231.5 - h / 2, w, h);
    const mm = (v) => (v == null ? '–' : v.toFixed(2) + ' mm');
    const site = series.station(result);
    const d = inside?.cam.d ?? result.focus?.distance;
    say(
      (inside ? l.lobes[inside.lobe] : l.layers[view.layer]) +
        (d == null ? '' : '   ·   ' + t('입구부터 ', 'From inlet ') + mm(d)),
      24,
      428,
      13,
      amber,
      610,
      420,
    );
    if (inside)
      say(
        t('정면 거리 ', 'Forward ray ') +
          mm(inside.range) +
          (inside.span == null
            ? ''
            : '  ·  A–B  ' + mm(inside.span) + '   Δ ' + mm(inside.span - inside.baseline)),
        24,
        450,
        12,
        muted,
        480,
        412,
      );
    else
      say(t('91개 모형 경로 · 금색은 표시한 공기', '91 atlas paths · Gold samples the tagged air'), 24, 450);
    const tagPercent = (100 * series.current.at(1).tag.out) / series.current.tag.dose;
    if (site)
      say(
        t('선택 지점', 'At station') +
          '   ' +
          (site.flow * 1000).toFixed(1) +
          ' mL/s  ·  ' +
          t('표식 ', 'Tag ') +
          (100 * site.fraction).toFixed(1) +
          '%',
        24,
        473,
        12,
        light,
        500,
        411,
      );
    say(
      (o.fixed
        ? (o.tail ? t('마지막 ', 'Last ') : t('처음 ', 'First ')) + o.fixed + ' mL'
        : t('표시 구간 ', 'Intake ') + o.start + '–' + o.end + '%') +
        '   ·   ' +
        t('이번 날숨에서 회수 ', 'Return by end ') +
        tagPercent.toFixed(1) +
        '%',
      24,
      502,
      14,
      amber,
      600,
      423,
    );
    say(
      t('기도 저장량 ', 'Airways ') +
        series.current.tag.capacity.toFixed(1) +
        ' mL (' +
        o.capacity +
        '%)   ·   ' +
        t('끝 너머 초기량 ', 'Initial distal ') +
        o.pool +
        ' mL',
      24,
      524,
      12,
      muted,
      450,
      425,
    );
    const x = 471;
    const times =
      state.time(state.minute) +
      '    ' +
      q.rr.toFixed(1) +
      '/min   ×   ' +
      (q.tidal / 1000).toFixed(3) +
      ' L   =   ' +
      q.ve.toFixed(2) +
      ' L/min';
    say(times, x, 75, 16, light, 620, 401);
    say(state.time(state.minute) + t(' 현재', ' Current'), x, 105, 12, mint, 600);
    say(state.time(state.reference) + t(' 기준', ' Baseline'), x + 119, 105, 12, amber, 600);
    say(t('같은 주기 비율', 'Phase-aligned'), x + 269, 105, 12, muted, 510, 124);
    const draw = (key, top, title) => {
      say(title, x, top, 12, light, 590);
      g.save();
      g.translate(x, top + 8);
      S.TidalPlot.draw(g, 402, 94, series, result, key, t);
      g.restore();
    };
    draw('flow', 129, t('유량 · 들숨이 양수', 'Flow · positive inward'));
    draw('out', 254, t('되돌아온 표식 누적량', 'Cumulative returned label'));
    say(
      (phase === 1 ? t('날숨 끝', 'End exhale') : sample.rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale')) +
        '   ' +
        sample.seconds.toFixed(3) +
        ' s   ·   ' +
        sample.flow.toFixed(2) +
        ' L/s   ·   ' +
        sample.volume.toFixed(3) +
        ' L',
      x,
      387,
      15,
      light,
      600,
      401,
    );
    say(t('지금까지 들어온 표식량 ', 'Label admitted ') + tag.put.toFixed(2) + ' mL', x, 418, 13, amber, 600);
    let left = x;
    box(left, 433, 401, 9, '#1b3041');
    for (const [j, k] of ['central', 'distal', 'out'].entries()) {
      const color = [amber, blue, mint][j],
        dx = (401 * tag[k]) / series.current.tag.dose;
      box(left, 433, dx, 9, color);
      left += dx;
      say(
        [t('기도 안', 'Central'), t('끝 너머', 'Beyond ends'), t('다시 나옴', 'Returned')][j],
        x + j * 137,
        467,
        12,
        color,
        580,
      );
      say(tag[k].toFixed(2) + ' mL', x + j * 137, 490, 15, light, 600, 126);
    }
    say(
      t('표식량  현재 ', 'Tag  current ') +
        series.current.tag.dose.toFixed(1) +
        t('  ·  기준 ', '  ·  baseline ') +
        series.prior.tag.dose.toFixed(1) +
        ' mL' +
        (series.current.tag.clipped || series.prior.tag.clipped
          ? t('  ·  들숨량까지만', '  ·  limited by intake')
          : ''),
      x,
      521,
      12,
      muted,
      480,
      399,
    );
    box(22, 538, 856, 1, '#314a5c');
    say(
      (inside
        ? S.AirwayMarkup.labels(t).note +
          t(' · 표식 회수와 산소 섭취는 별도 계산', ' · Tag return and O₂ uptake are independent')
        : l.note) + (q.tidal > S.Lung.LIMIT ? t(' · 그림은 3 L까지', ' · Shape capped at 3 L') : ''),
      24,
      560,
      11,
      muted,
      470,
      850,
    );
    say(
      'BodyParts3D 3.0 © The Database Center for Life Science · CC BY 4.0 · ' +
        t('재구성 · 가상 시뮬레이션', 'Adapted · Synthetic simulation'),
      24,
      578,
      10,
      '#87a6b8',
    );
    return new Promise((resolve, reject) =>
      page.toBlob((v) => (v ? resolve([v, 'hwm-tidal-air.png']) : reject(Error('PNG'))), 'image/png'),
    );
  }
  S.TidalFiles = Object.freeze({ csv, file, report });
})(globalThis.HWMStudio);
