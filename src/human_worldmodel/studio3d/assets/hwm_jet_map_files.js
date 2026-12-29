/* Model outputs only. No prompt text or personal identifiers in files. */
(function (S) {
  'use strict';
  function csv({ frame: f, book: b, gate, pick: p, draft: a, resolution }, kind) {
    const { pin, trace, history } = f,
      { source: s } = trace.v;
    const columns = [
      'target',
      'pin_s',
      'meal_index_0',
      'meal_s',
      'from_fraction',
      'to_fraction',
      'exchange_mg_kg_min',
      'prior_s',
    ];
    const fields = [
      pin.cup ? 'cup' : pin.after ? 'residual' : 'bladder',
      pin.t,
      s.index,
      s.meal.at * 60,
      s.from,
      s.to,
      b.c.r,
      gate.u,
    ];
    const stats = [
      'prior_percent',
      'target_ml',
      'total_mg',
      'marked_mg',
      'marked_fraction',
      'total_mg_dl',
      'retained_mean_min',
      'shift_min',
    ];
    const totals = (z) => [z.percent, z.ml, z.mg, z.marked, z.share, z.mgDl, z.center, z.delta];
    if (kind === 'sweep') {
      const sample = resolution || S.JetResolution.from(b, gate, pin);
      const interval = (i) => {
        const z = sample.at(i);
        return [sample.width, z?.low, z?.high, z?.direction];
      };
      const head = [
        ...columns,
        ...stats,
        'entry_mean_min',
        'zero_crossing_percent',
        'group_width_min',
        'shift_lower_min',
        'shift_upper_min',
        'grouped_sign',
      ];
      const rows = Array.from({ length: 101 }, (_, i) => [
        ...fields,
        ...totals(gate.at(i)),
        b.entry.center,
        gate.crossing,
        ...interval(i),
      ]);
      return S.JetFiles.file(head, rows, 'meal-prior-void');
    }
    const jet = history.rows[p?.j];
    const head = [
      ...columns,
      'minute_0',
      'from_s',
      'to_s',
      'selected_minute_0',
      'marked_entry_mg',
      'marked_retained_mg',
      'exchange_5_mg',
      'exchange_0_mg',
      'jet_side',
      'jet_index_0',
      'jet_peak_s',
      'via_jet_mg',
      'prior_percent',
      'changed_retained_mg',
    ];
    const rows = Array.from(b.c.minutes, (v, m) => [
      ...fields,
      m,
      60 * m,
      Math.min(60 * (m + 1), pin.t),
      p?.m,
      b.c.input[m],
      v,
      b.lo[m],
      b.hi[m],
      jet?.side,
      jet?.pulse.index,
      jet?.pulse.peak,
      jet ? p.row[m] : null,
      a.percent,
      a.minutes[m],
    ]);
    return S.JetFiles.file(head, rows, 'meal-entry');
  }
  function image(state) {
    const { frame, gate, draft, base, book, pick, clock, t, warning, time } = state;
    const { history, pin, trace } = frame,
      { source: s } = trace.v;
    const canvas = document.createElement('canvas');
    const w = 1072,
      h = 746,
      c = S.JetDraw.init(canvas, w, h, 2);
    const white = '#eaf5ff',
      dim = '#b3c9d6',
      violet = '#c3b0ff',
      gold = '#ffd08c',
      sea = '#76e6d4';
    const fmt = (v, n = 2) => (v == null ? '—' : v.toFixed(n));
    const pct = (v, n = 2) => (v == null ? '—' : fmt(100 * v, n) + '%');
    const shift = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, 3));
    const stamp = (z) => time(z).replace(/:00\.0$|\.0$/, '');
    const min = t('분', ' min');
    const label = (str, x, y, ink = dim, size = 13, bold = false, align = 'left', max = 1010) => {
      c.textAlign = align;
      c.fillStyle = ink;
      c.font = (bold ? 670 : 510) + ' ' + size + 'px system-ui,sans-serif';
      c.fillText(str, x, y, max);
    };
    function box(x, y, w, h, color) {
      c.beginPath();
      c.roundRect(x, y, w, h, 12);
      c.fillStyle = color;
      c.fill();
    }
    c.fillStyle = '#081722';
    c.fillRect(0, 0, w, h);
    label('HUMAN WORLDMODEL     /     METABOLISM', 30, 28, sea, 12, true);
    label(
      t('표본의 포도당은 언제 혈액에 들어왔을까?', 'When did the glucose in the sample enter the blood?'),
      30,
      62,
      white,
      23,
      true,
      'left',
      720,
    );
    const kind = pin.cup
      ? t('검체', 'Specimen')
      : pin.after
        ? t('배뇨 후', 'Residual')
        : t('방광', 'Bladder');
    label(kind + '    ' + stamp(pin.t), 1042, 56, gold, 20, true, 'right');
    const sub = [
      t('식사 ', 'Meal ') + clock(s.meal.at),
      t('섭취 구간 ', 'Intake interval ') + pct(s.from, 1) + '–' + pct(s.to, 1),
      t('표식 섭취 ', 'Marked intake ') + fmt(pin.consumed / 1000) + ' g',
      t('교환 ', 'Exchange ') + fmt(trace.v.r, 1) + ' mg/kg/min',
    ];
    label(sub.join('    /    '), 30, 93, dim, 13);
    c.save();
    c.translate(30, 121);
    S.JetMapPlot.panel(c, 602, 421, state);
    c.restore();
    const r = history.rows[pick?.j];
    const when = (m) => (m < 0 ? '—' : clock(m));
    const id = r ? (r.side === 'left' ? t('좌 ', 'L ') : t('우 ', 'R ')) + stamp(r.pulse.peak) : '—';
    label(
      t('유입 1분 → 분출 정점', 'Entry minute → jet peak') +
        '     ' +
        when(pick?.m ?? -1) +
        ' → ' +
        id +
        '    /    ' +
        (r ? fmt(1000 * pick.joint, 4) + ' µg' : '—'),
      30,
      568,
      white,
      15,
      true,
      'left',
      600,
    );
    label(
      t('유입량 최대 ', 'Peak entry ') +
        when(book.entry.peak) +
        '     ·     ' +
        t('표본 잔류량 최대 ', 'Peak retained ') +
        when(book.kept.peak) +
        '     ·     ' +
        t('한 칸 ', 'Bin ') +
        book.grid.step +
        min +
        ' × ' +
        book.grid.step +
        min,
      30,
      601,
      dim,
      13,
      false,
      'left',
      600,
    );
    box(654, 121, 388, 496, '#122737');
    label(
      t('추가 배뇨', 'Extra void') + '   ·   ' + stamp(gate.u) + '   /   ' + draft.percent + '%',
      674,
      149,
      violet,
      17,
      true,
    );
    label(
      t('당시 방광 ', 'Bladder then ') +
        fmt(gate.stock.ml) +
        ' mL    →    ' +
        t('추가 배출 ', 'Extra out ') +
        fmt((gate.stock.ml * draft.percent) / 100) +
        ' mL',
      674,
      179,
      white,
      13,
      false,
      'left',
      352,
    );
    const line = (i, a, b, d, hue = white) => {
      let y = 216 + i * 27;
      label(a, 674, y, dim, 12.5, false, 'left', 134);
      label(b, 910, y, hue, 13, true, 'right', 88);
      label(d, 1022, y, violet, 13, true, 'right', 99);
    };
    line(0, t('표본', 'Target'), t('원래', 'Original'), t('변경', 'Changed'));
    for (const [i, [key, label]] of [
      ['ml', t('소변 mL', 'Urine mL')],
      ['mg', t('총 포도당 mg', 'Glucose mg')],
      ['marked', t('표식 mg', 'Marked mg')],
      ['share', t('표식 비중', 'Marked share')],
      ['mgDl', t('총 농도 mg/dL', 'Total mg/dL')],
      ['delta', t('평균 차이 (분)', 'Mean Δ (min)')],
    ].entries()) {
      const f = (v) => (key === 'share' ? pct(v) : key === 'delta' ? shift(v) : fmt(v, key === 'ml' ? 2 : 4));
      line(i + 1, label, f(base[key]), f(draft[key]), key === 'delta' ? gold : white);
    }
    label(
      t('앞서 비운 비율과 평균 차이 (분)', 'Earlier fraction and mean Δ (min)'),
      674,
      420,
      white,
      13,
      true,
    );
    c.save();
    c.translate(673, 441);
    S.JetMapPlot.response(c, 349, 119, state);
    c.restore();
    label(
      gate.crossing == null
        ? t('평균 차이의 부호가 바뀌지 않습니다.', 'No change of sign over this range.')
        : t('평균 차이가 0이 되는 비율  ', 'Mean Δ is zero at  ') + fmt(gate.crossing, 3) + '%',
      674,
      578,
      gold,
      13,
      true,
      'left',
      350,
    );
    const span = state.resolution?.at(draft.percent);
    if (span) {
      label(
        t('집계 ', 'Bins ') +
          state.resolution.width +
          min +
          '  ·  ' +
          t('가능 범위 ', 'Δ range ') +
          shift(span.low) +
          ' … ' +
          shift(span.high) +
          min,
        674,
        603,
        white,
        12.3,
        true,
        'left',
        350,
      );
    }
    label(
      t(
        '평균 차이는 남은 표식과 전체 표식의 혈중 유입 시각 차이입니다. 주황 띠는 집계량만으로 방향을 판별할 수 없는 구간입니다.',
        'Mean Δ compares retained and all input times. The amber band shows where grouped masses leave the direction unresolved.',
      ),
      30,
      648,
      dim,
      13,
    );
    label(
      t(
        '칸은 남은 표식의 합입니다. 밝기는 질량의 제곱근을 따릅니다. 가로 점선은 추가 배뇨 시각입니다. 가상 실험으로 개인 예측에 쓸 수 없습니다.',
        'Cells sum retained mark on a square-root colour scale. The dashed horizontal line marks the extra void. Simulation only. No personal predictions.',
      ),
      30,
      678,
      dim,
      13,
    );
    label(
      warning ||
        t(
          '추가 배뇨는 원래 일정을 바꾸지 않고 배뇨 직후 잔량에서 계산합니다.',
          'The alternative removes a fraction of the residual after existing voids. The original day remains intact.',
        ),
      30,
      713,
      gold,
      13,
      true,
    );
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve([b, 'meal-entry-map.png']) : reject(Error('PNG'))), 'image/png'),
    );
  }
  S.JetMapFiles = Object.freeze({ csv, image });
})(globalThis.HWMStudio);
