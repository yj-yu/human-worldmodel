/* Only synthetic frames may leave the anatomy comparison. Table times
 * refer to the first displayed inhale, independent of wall clock time. */
(function (S) {
  'use strict';
  const C = S.BeatClock;
  const fields =
    'simulated_minute,mean_bpm,breaths_per_min,tidal_ml,stroke_ml,gain_fraction,peak_fraction,origin_cycles';
  const params = (q, m) => [m, q.hr, q.rate, q.depth, q.stroke, q.gain, q.peak, q.origin];
  function csv(q, m, series = false) {
    const base = params(q, m);
    const lines = [
      fields +
        (series
          ? ',time_s,breaths,phase,lung_change_ml,lung_flow_ml_per_s,fixed_cycles,varying_cycles,varying_bpm,fixed_lv_ml,varying_lv_ml,delta_lv_ml'
          : ',cycle_id,fixed_onset_s,varying_onset_s,shift_ms,fixed_interval_ms,varying_interval_ms,varying_next_s,next_beyond_plot,display_beat'),
    ];
    const put = (row) =>
      lines.push([...base, ...row].map((x) => (Number.isInteger(x) ? x : x.toFixed(9))).join(','));
    if (series) {
      // At least 100 samples per second, including the exact endpoint.
      const n = Math.ceil(q.seconds * 100);
      for (let i = 0; i <= n; i++) {
        const v = C.sample(q, (q.horizon * i) / n);
        put([
          v.time,
          v.p,
          v.phase,
          v.air.volume,
          v.air.flow,
          v.fixed,
          v.coupled,
          v.rate,
          v.baseMl,
          v.ml,
          v.ml - v.baseMl,
        ]);
      }
    } else {
      const dt = q.breath.seconds;
      for (const [i, e] of C.events(q).entries())
        put([
          e.id,
          e.fixed * dt,
          e.coupled * dt,
          e.offset,
          e.fixedMs,
          e.coupledMs,
          e.until * dt,
          Number(e.until > q.horizon),
          i + 1,
        ]);
    }
    return lines.join('\r\n') + '\r\n';
  }
  function file(q, m, series = false) {
    return [
      new Blob([csv(q, m, series)], { type: 'text/csv;charset=utf-8' }),
      series ? 'beat-frames.csv' : 'beat-intervals.csv',
    ];
  }
  const frameText = (n) => (n >= 0.05 ? '+' : '') + (Math.abs(n) < 0.05 ? 0 : n).toFixed(1);
  function report({ q, m, frame, events, event, layer, label, clock, media, t, kind }) {
    const P = S.BeatPlot;
    const page = document.createElement('canvas');
    page.width = 1920;
    page.height = 1496;
    const ctx = page.getContext('2d');
    ctx.scale(2, 2);
    const muted = '#adc4d7',
      ink = '#e2f2fc';
    function text(s, x, y, n = 13, c = ink, b = 540, max = 908, align = 'left') {
      ctx.fillStyle = c;
      ctx.font = b + ' ' + n + 'px system-ui,sans-serif';
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(s, x, y, max);
    }
    const box = (x, y, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };
    box(0, 0, 960, 748, '#091727');
    text('HUMAN WORLDMODEL    /    ' + t('호흡과 박동', 'BREATH & BEAT'), 26, 25, 13, P.sky, 690);
    text(
      t('가상 비교', 'SIMULATION') +
        '     ' +
        clock(m) +
        '   ·   ' +
        label +
        '   ·   ' +
        frame.time.toFixed(3) +
        ' s',
      934,
      25,
      12,
      muted,
      530,
      470,
      'right',
    );
    const { canvas } = media;
    const height = 297,
      scale = Math.min(902 / canvas.width, height / canvas.height);
    const drawW = canvas.width * scale;
    for (const [i, title] of [
      t('A   일정한 심박', 'A   Fixed rate'),
      t('B   호흡에 따른 변화', 'B   Breath-linked'),
    ].entries()) {
      const left = 26 + i * 458;
      box(left, 48, 450, 362, '#102339');
      text(title, left + 14, 68, 15, i ? P.coupled : P.fixed, 700);
      const value =
        [q.hr, frame.rate][i].toFixed(1) +
        ' bpm     ' +
        t('좌심실 ', 'LV ') +
        [frame.baseMl, frame.ml][i].toFixed(1) +
        ' mL';
      text(value, left + 436, 68, 14, ink, 590, 250, 'right');
      const h = canvas.height * scale,
        w = drawW / 2;
      ctx.drawImage(
        canvas,
        (i * canvas.width) / 2,
        0,
        canvas.width / 2,
        canvas.height,
        left + (450 - w) / 2,
        87 + (height - h) / 2,
        w,
        h,
      );
      if (media.mm) {
        const k = (canvas.width / canvas.clientWidth) * media.mm * scale;
        const unit = [200, 100, 50, 20, 10, 5, 2, 1].find((z) => z * k < 85);
        if (unit) {
          box(left + 15, 395, unit * k, 1.4, '#a3bfd4');
          text(unit + ' mm', left + 22 + unit * k, 395, 10, muted);
        }
      }
    }
    text(
      t('좌심실 부피 차이', 'LV volume difference') + '   ' + frameText(frame.ml - frame.baseMl) + ' mL',
      26,
      430,
      15,
      P.coupled,
      650,
    );
    if (event)
      text(
        '#' +
          (events.indexOf(event) + 1) +
          '     ' +
          t('박동 시점 차이 ', 'Onset shift ') +
          frameText(event.offset) +
          ' ms     ' +
          t('다음 간격 ', 'Next interval ') +
          event.fixedMs.toFixed(1) +
          '  →  ' +
          event.coupledMs.toFixed(1) +
          ' ms',
        934,
        430,
        13,
        ink,
        520,
        550,
        'right',
      );
    ctx.save();
    ctx.translate(25, 448);
    const layout = P.paint(ctx, 910, 177, q, events, t, kind);
    P.cursor(ctx, 910, 177, q, layout, frame, event);
    ctx.restore();
    text(
      t('평균 심박수 ', 'Mean ') +
        q.hr.toFixed(1) +
        ' bpm    ·    ' +
        q.rate.toFixed(1) +
        t(' 회/분 호흡', ' breaths/min') +
        '    ·    ' +
        t('변동 폭 ', 'Amplitude ') +
        '±' +
        (q.gain * 100).toFixed(2) +
        '%    ·    ' +
        t('최고 심박 시점 ', 'Rate peak ') +
        (q.peak * 100).toFixed(1) +
        '%',
      26,
      647,
      13,
    );
    text(
      t(
        '초기 위상과 변동 폭을 가정한 세 번의 모의 호흡입니다. 심전도나 실제 환자의 예측값이 아닙니다.',
        'Three simulated breaths with assumed timing and amplitude. No recorded ECG or individual forecast.',
      ),
      26,
      672,
      12,
      muted,
    );
    const attribution =
      layer === 'wall'
        ? 'Cho Kim et al. · UKBB mean, Hofrichter et al. (2021)'
        : 'BodyParts3D ' +
          (layer === 'chest' || layer === 'whole' ? '3.0' : '4.0') +
          ' © The Database Center for Life Science';
    text(
      attribution +
        '  ·  Yan et al. (2021)  ·  ' +
        t('3D 재구성', '3D adaptation') +
        '  ·  CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
      26,
      698,
      10.6,
      muted,
    );
    text(
      'Fantasia 1.0.0, Iyengar et al. · PhysioNet · ODC-By 1.0   /   yj-yu.github.io/human-worldmodel/research/beat.html',
      26,
      722,
      10.6,
      muted,
    );
    return new Promise((resolve, reject) =>
      page.toBlob(
        (blob) => (blob ? resolve([blob, 'breath-and-beat.png']) : reject(Error('PNG'))),
        'image/png',
      ),
    );
  }
  S.BeatFiles = Object.freeze({ file, csv, report, frameText });
})(globalThis.HWMStudio);
