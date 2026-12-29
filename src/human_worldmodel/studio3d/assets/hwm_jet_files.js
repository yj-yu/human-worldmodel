/* Local exports contain only model outputs and the settings of this
 * experiment. Never include prompt text or a person identifier. */
(function (S) {
  'use strict';
  function file(head, rows, stem) {
    const body = [head, ...rows].map((row) => row.map((x) => x ?? '').join(',')).join('\r\n') + '\r\n';
    return [new Blob([body], { type: 'text/csv;charset=utf-8' }), stem + '.csv'];
  }
  function csv(name, plan, f, after, grid) {
    const cfg = plan.cfg;
    const header = [
      'trigger',
      'left_period_s',
      'right_period_s',
      'left_phase_pct',
      'right_phase_pct',
      'duration_s',
      'travel_s',
      'left_pct',
      'delay_s',
      'at_s',
    ];
    const common = [
      cfg.mode,
      cfg.left,
      cfg.right,
      cfg.phaseL,
      cfg.phaseR,
      cfg.width,
      cfg.travel,
      cfg.share,
      plan.source.delay,
      f.t,
    ];
    const sample = (x) => {
      const value = x.mgDl ?? (x.ml > 1e-9 ? (x.mg * 100) / x.ml : null);
      return [x.ml, x.mg, value, value == null ? null : value / 1000];
    };
    if (name === 'grid-save') {
      const head = [
        ...header,
        'trial_left_pct',
        'trial_right_pct',
        'pre_ml',
        'pre_mg',
        'pre_mg_dl',
        'pre_pct_wv',
      ];
      return file(
        head,
        grid.map((p) => [...common, p.phaseL, p.phaseR, ...sample(p)]),
        'ureter-grid',
      );
    }
    if (name === 'ledger-save') {
      const cols = ['stage', 'volume_ml', 'glucose_mg', 'mg_dl', 'pct_wv'];
      const stages = [
        'initial_bladder',
        'initial_path',
        'produced',
        'held',
        'waiting',
        'ureters',
        'bladder',
        'withdrawn',
      ];
      const rows = S.JetGrid.ledger(plan, f, { t: (_, b) => b }, after).map(([_, v], j) => [
        stages[j],
        ...sample(v),
      ]);
      rows.push(
        ['fixed_bladder', ...sample(after ? f.fixed.after : f.fixed.before)],
        ['residual', ...sample(f.balance)],
      );
      if (f.bladder.event) rows.push(['specimen', ...sample(f.bladder.event.out)]);
      return file(
        [...header, 'at_void', 'readout', ...cols],
        rows.map((x) => [...common, +!!f.bladder.event, after ? 'after' : 'before', ...x]),
        'ureter-balance',
      );
    }
    const pulses = [...plan.left.pulses, ...plan.right.pulses].sort((a, b) => a.at - b.at);
    const head = [
      'side',
      'parcel',
      'formed_from_s',
      'formed_through_s',
      'launch_s',
      'first_arrival_s',
      'peak_s',
      'finish_s',
      'volume_ml',
      'glucose_mg',
      'mg_dl',
      'pct_wv',
      'peak_ml_s',
      'entered_ml',
      'admitted_ml',
    ];
    return file(
      [...header, ...head],
      pulses.map((p) => {
        const through = (s) => p.ml * S.Jets.cdf((f.t - s) / cfg.width);
        return [
          ...common,
          p.side,
          p.index + 1,
          p.from,
          p.to,
          p.launch,
          p.at,
          p.peak,
          p.finish,
          ...sample(p),
          (1.5 * p.ml) / cfg.width,
          through(p.launch),
          through(p.at),
        ];
      }),
      'ureter-jets',
    );
  }
  function picture(frames, plan, f, shown, clock, l, dye, warning, after, side) {
    const { t } = l;
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1350;
    const c = canvas.getContext('2d');
    const muted = '#a9c6d6',
      a = '#86efdc',
      b = '#98c8fd';
    function text(s, x, y, size = 26, ink = '#edf7fc', bold = false, w = 1760) {
      c.fillStyle = ink;
      c.font = (bold ? '700 ' : '500 ') + size + 'px system-ui,sans-serif';
      c.fillText(s, x, y, w);
    }
    c.fillStyle = '#07141f';
    c.fillRect(0, 0, 1920, 1350);
    text(t('두 콩팥에서 방광까지', 'From kidneys to bladder'), 64, 78, 41, '#f7fdff', true);
    text('Human Worldmodel   /   ' + clock(f.t), 1310, 77, 31, a, true);
    const double = frames.length === 2,
      extent = 1200,
      gap = 18;
    const first = double
      ? Math.max(438, Math.min(565, (extent * frames[0].w) / (frames[0].w + frames[1].w)))
      : extent;
    frames.forEach((item, i) => {
      const x = 64 + (i ? first + gap : 0),
        w = i ? extent - first - gap : first,
        y = 128,
        h = 712;
      const g = c.createRadialGradient(
        x + w / 2,
        y + h * 0.48,
        1,
        x + w / 2,
        y + h * 0.48,
        Math.max(w, h) * 0.65,
      );
      g.addColorStop(0, '#1d394c');
      g.addColorStop(1, '#0b1c2b');
      c.fillStyle = g;
      c.beginPath();
      c.roundRect(x, y, w, h, 20);
      c.fill();
      const z = Math.min((w - 14) / item.w, (h - 92) / item.h);
      for (const img of [item.image, item.hud])
        c.drawImage(
          img,
          x + (w - item.w * z) / 2,
          y + 82 + (h - 84 - item.h * z) / 2,
          item.w * z,
          item.h * z,
        );
      text(item.name, x + 22, y + 35, 26, '#eff4ff', true, w - 44);
      text(item.info, x + 22, y + 67, 21, muted, false, w - 44);
    });
    const x = 1320,
      plot = document.createElement('canvas');
    const { span, peak } = S.JetDraw.trace(plot, plan, f, clock, side, l, null, [600, 88]);
    text(
      t('양쪽 분출', 'Ureter jets') +
        '    ·    ' +
        span +
        ' s    ·    ' +
        t('세로축', 'Vertical scale') +
        '   0 – ' +
        peak.toFixed(3) +
        ' mL/s',
      64,
      885,
      23,
      muted,
    );
    c.drawImage(plot, 64, 900, extent, 176);
    const q = plan.cfg,
      unit = shown.mgDl == null ? '—' : shown.mgDl.toFixed(4) + ' mg/dL';
    const small = (s, y) => text(s, x, y, 24, muted, false, 534);
    const large = (s, y, col) => text(s, x, y, 35, col, true, 534);
    small(
      t('방광 용적', 'Bladder volume') +
        (f.bladder.event
          ? after
            ? t(' · 배뇨 직후', ' · after void')
            : t(' · 배뇨 직전', ' · before void')
          : ''),
      190,
    );
    large(shown.ml.toFixed(2) + ' mL', 244, a);
    small(t('포도당 질량과 농도', 'Glucose mass and concentration'), 315);
    large(shown.mg.toFixed(4) + ' mg', 363, '#ffcd85');
    large(unit, 421, '#ffcd85');
    small(shown.mgDl == null ? t('비어 있음', 'Empty') : (shown.mgDl / 1000).toFixed(6) + ' % w/v', 472);
    small(t('좌우 순간 유량', 'Left and right flow'), 561);
    large('L   ' + f.left.flow.ml.toFixed(3) + ' mL/s', 617, a);
    large('R   ' + f.right.flow.ml.toFixed(3) + ' mL/s', 672, b);
    small(
      t('분출 기준', 'Trigger') +
        ' · ' +
        (q.mode === 'time' ? t('시간이 지나면', 'Regular interval') : t('기준량이 차면', 'Fill to a target')),
      773,
    );
    small('L / R    ' + q.left + ' / ' + q.right + ' s    ·    ' + q.phaseL + ' / ' + q.phaseR + '%', 826);
    small(
      t('이동', 'Travel') + '  ' + q.travel + ' s    ·    ' + t('분출', 'Jet') + '  ' + q.width + ' s',
      878,
    );
    small(t('왼쪽 비율', 'Left share') + '  ' + q.share + '%', 935);
    small(dye ? t('포도당 농도로 채색', 'Glucose tint') : t('좌우 흐름으로 채색', 'Flow tint'), 990);
    text(
      warning || t('현재 입력에서 계산한 가상 상태', 'Synthetic day from the current inputs'),
      64,
      1144,
      28,
      '#ffce94',
      true,
    );
    text(
      t(
        '가상 요관과 배출구 · 방광 형상은 40–550 mL로 제한 · 개인 검사 결과로 사용할 수 없습니다.',
        'Modelled ureters and outlets · shape limited to 40–550 mL · unsuitable for individual assessment.',
      ),
      64,
      1201,
      26,
      muted,
    );
    text(
      'BodyParts3D 4.0 © Database Center for Life Science  ·  adapted  ·  CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
      64,
      1278,
      22,
      muted,
    );
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve([b, 'ureter-view.png']) : reject(Error('PNG'))), 'image/png'),
    );
  }
  S.JetFiles = Object.freeze({ file, csv, picture });
})(globalThis.HWMStudio);
