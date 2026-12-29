/* Local exports. History rows sum to the chosen specimen. Extremal
 * allocations are feasible examples, not confidence limits. */
(function (S) {
  'use strict';
  function csv(k, { plan, trace, pin, history, bounds }) {
    const cfg = plan.cfg,
      s = trace.v.source,
      q = pin.target;
    const fields = [
      'target',
      'at_s',
      'meal_index_0',
      'meal_s',
      'from_fraction',
      'to_fraction',
      'exchange_mg_kg_min',
      'trigger',
      'left_period_s',
      'right_period_s',
      'left_phase_pct',
      'right_phase_pct',
      'width_s',
      'travel_s',
      'left_pct',
      'delay_s',
      'target_ml',
      'total_glucose_mg',
      'marked_intake_mg',
      'mixed_mg',
      'low_mg',
      'high_mg',
    ];
    const common = [
      pin.cup ? 'cup' : pin.after ? 'residual' : 'bladder',
      pin.t,
      s.index,
      s.meal.at * 60,
      s.from,
      s.to,
      trace.v.r,
      cfg.mode,
      cfg.left,
      cfg.right,
      cfg.phaseL,
      cfg.phaseR,
      cfg.width,
      cfg.travel,
      cfg.share,
      plan.source.delay,
      q.ml,
      q.mg,
      pin.consumed,
      q.marked,
      bounds.low.mg,
      bounds.high.mg,
    ];
    if (k === 'pulses') {
      const head = [
        ...fields,
        'side',
        'index_0',
        'formed_from_s',
        'formed_to_s',
        'launch_s',
        'peak_s',
        'finish_s',
        'retained_fraction',
        'retained_ml',
        'retained_glucose_mg',
        'retained_marked_mg',
      ];
      const rows = [
        [
          ...common,
          'opening',
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          history.openingMl,
          history.opening,
          0,
        ],
      ];
      for (const { side, pulse: p, weight, ml, mg, marked } of history.rows)
        rows.push([
          ...common,
          side,
          p.index,
          p.from,
          p.to,
          p.launch,
          p.peak,
          p.finish,
          weight,
          ml,
          mg,
          marked,
        ]);
      return S.JetFiles.file(head, rows, 'meal-contributions');
    }
    const head = [
      ...fields,
      'from_s',
      'to_s',
      'weight',
      'renal_mg',
      'supply_mg',
      'input_marked_mg',
      'sink_mg',
      'pool_end_mg',
      'renal_mixed_mg',
      ...['low', 'high'].flatMap((key) =>
        ['renal', 'other', 'stock_end'].map((x) => key + '_' + x + '_marked_mg'),
      ),
    ];
    const { steps, low, high } = bounds;
    const rows = steps.map((z, i) => [
      ...common,
      z.from,
      z.to,
      z.weight,
      z.renal,
      z.supply,
      z.marked,
      z.sink,
      z.pool,
      z.mixed,
      ...[low, high].flatMap((a) => [a.exits[i], a.other[i], a.stock[i + 1]]),
    ]);
    if (!steps.length) rows.push([...common, 0, 0, 0, 0, 0, 0, 0, s.pool[0], 0, 0, 0, 0, 0, 0, 0]);
    return S.JetFiles.file(head, rows, 'meal-allocations');
  }
  // Capture both cameras synchronously while the WebGL buffers are
  // current. No name or text from the user's scenario enters the file.
  function image(frame, frames, bars, l, time, warning) {
    const { pin, bounds, trace, at, q, history, chosen } = frame;
    const { t } = l;
    const { source: s } = trace.v;
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1460;
    const c = canvas.getContext('2d');
    const white = '#f1f8ff',
      gold = '#ffd08c',
      mint = '#86eddb',
      dim = '#a9c4d6';
    function text(str, x, y, size = 24, color = white, bold = false, width = 1916) {
      c.font = (bold ? '680 ' : '500 ') + size + 'px system-ui, sans-serif';
      c.fillStyle = color;
      c.fillText(str, x, y, width);
    }
    function panel(x, y, w, h, fill = '#10293a') {
      c.beginPath();
      c.roundRect(x, y, w, h, 17);
      c.fillStyle = fill;
      c.fill();
    }
    c.fillStyle = '#071725';
    c.fillRect(0, 0, canvas.width, canvas.height);
    text('HUMAN WORLDMODEL    /    ' + t('가상 식사 표식', 'VIRTUAL MEAL MARK'), 62, 54, 22, mint, true);
    text(t('한 끼의 경로', 'Tracing one meal') + '    ·    ' + time(at), 60, 120, 48, white, true);
    const mark =
      t('식사 ', 'Meal ') +
      (s.index + 1) +
      '   /   ' +
      time(s.meal.at * 60) +
      '   ·   ' +
      (100 * s.from).toFixed(2) +
      '–' +
      (100 * s.to).toFixed(2) +
      '%';
    text(mark, 1040, 86, 28, white, true, 937);
    text(t('가정한 교환량 ', 'Assumed exchange ') + trace.v.r.toFixed(1) + ' mg/kg/min', 1040, 126, 24, dim);
    frames.forEach((d, i) => {
      const x = 60 + i * 666,
        y = 171,
        w = 646,
        h = 742;
      const g = c.createRadialGradient(x + w / 2, 500, 45, x + w / 2, 500, 500);
      g.addColorStop(0, '#24485f');
      g.addColorStop(1, '#0b2131');
      panel(x, y, w, h, g);
      text(d.name, x + 25, y + 42, 27, white, true, w - 48);
      text(d.info, x + 25, y + 76, 22, dim, false, w - 48);
      const z = Math.min(w / d.w, (h - 72) / d.h),
        dx = x + (w - d.w * z) / 2,
        dy = y + 80 + (h - 90 - d.h * z) / 2;
      for (const layer of [d.image, d.hud]) c.drawImage(layer, dx, dy, d.w * z, d.h * z);
    });
    const mx = 1402,
      x = 1430;
    panel(mx, 171, 586, 1045);
    const label = (str, y, size = 23, color = dim, bold = false) => text(str, x, y, size, color, bold, 526);
    const target = pin.target;
    const title = pin.cup
      ? t('고정 검체', 'Pinned specimen')
      : pin.after
        ? t('배뇨 직후', 'Residual')
        : t('고정 방광', 'Pinned bladder');
    label(title + '  ·  ' + time(pin.t), 226, 30, mint, true);
    label(target.ml.toFixed(2) + ' mL', 269);
    label(t('포도당 중 선택한 식사 몫', 'Fraction from selected intake'), 345, 24);
    label(target.share == null ? '—' : (target.share * 100).toFixed(2) + '%', 425, 73, gold, true);
    label(target.marked.toFixed(5) + ' / ' + target.mg.toFixed(5) + ' mg', 472, 29, white, true);
    label(t('질량 보존 범위', 'Mass balance range'), 555);
    label(bounds.low.mg.toFixed(5) + ' – ' + bounds.high.mg.toFixed(5) + ' mg', 604, 31, white, true);
    label(t('총 포도당 농도', 'Total glucose concentration'), 695);
    label(
      target.mgDl == null
        ? '—'
        : target.mgDl.toFixed(4) + ' mg/dL     ' + (target.mgDl / 1000).toFixed(6) + '% w/v',
      743,
      28,
      white,
      true,
    );
    label(t('표식 섭취량 대비', 'Recovered / marked intake'), 833);
    label(
      (pin.recovered == null ? '—' : (pin.recovered * 100).toFixed(6) + '%') +
        '    /    ' +
        (pin.consumed / 1000).toFixed(3) +
        ' g',
      882,
      31,
      white,
      true,
    );
    label(t('현재 몸속 표식량', 'Live marked amounts') + '    ·    ' + time(at), 983, 27, mint, true);
    label(
      t('위 · 소장', 'Stomach · bowel') +
        '    ' +
        (q.stomach / 1000).toFixed(2) +
        ' g   ·   ' +
        (q.intestine / 1000).toFixed(2) +
        ' g',
      1041,
      24,
      white,
    );
    label(t('혈중', 'Blood') + '    ' + (q.blood / 1000).toFixed(3) + ' g', 1097, 24, white);
    label(t('방광', 'Bladder') + '    ' + q.stored.toFixed(5) + ' mg', 1154, 24, white);
    const row = history.rows[chosen];
    const jet = row
      ? (row.side === 'left' ? t('좌', 'L') : t('우', 'R')) +
        '   ' +
        time(row.pulse.peak) +
        '   ·   ' +
        row.marked.toFixed(5) +
        ' mg'
      : '—';
    text(
      t('분출별 기여량', 'Retained per jet') + '    /    ' + t('선택', 'Selected') + '    ' + jet,
      60,
      972,
      28,
      white,
      true,
      1300,
    );
    c.drawImage(bars, 60, 1008, 1312, 192);
    text(
      warning ||
        t(
          '금색은 섭취한 탄수화물에 붙인 가상 표식입니다.',
          'Gold indicates a virtual mark on ingested carbohydrate.',
        ),
      60,
      1286,
      27,
      gold,
      true,
    );
    text(
      t(
        '모형 안에서 가능한 배분 범위입니다. 신뢰구간이나 개인의 검사 결과로 해석할 수 없습니다.',
        'Range of mass-conserving allocations, without statistical coverage or individual predictive validity.',
      ),
      60,
      1340,
      25,
      dim,
    );
    text(
      'BodyParts3D 4.0 © Database Center for Life Science  ·  adapted  ·  CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
      60,
      1412,
      21,
      dim,
    );
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve([b, 'meal-origins.png']) : reject(Error('PNG'))), 'image/png'),
    );
  }
  S.JetMealFiles = Object.freeze({ csv, image });
})(globalThis.HWMStudio);
