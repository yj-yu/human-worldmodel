/* Which actual cue histories informed this number? The question is about
 * pooled training rows, never a confidence or a count of distinct people. */
(function (S) {
  'use strict';
  const T = S.MotorTime,
    { D, dt } = T;
  function analyze(sequence, method, beta) {
    const span = T.memory(method);
    const reference = new Map();
    // Scan-start zero padding is also used by the fitted linear filters.
    const key = (x, i) =>
      x
        .slice(Math.max(0, i + 1 - span), i + 1)
        .join('')
        .padStart(span, '0');
    const first = D.visits[0].people;
    T.cues.forEach((_, i) => {
      const h = key(T.cues, i);
      reference.set(h, (reference.get(h) || 0) + first[i]);
    });
    const coefficients = T.coefficients(method, beta);
    const transfer = Array.from({ length: span }, (_, j) =>
      Array.from({ length: 4 }, (_, c) => {
        if (!c) return 0;
        const { w, k } = T.tap(coefficients, method, j, c);
        return k * ((w[0] + w[1]) / 2 - (w[2] + w[3]) / 2);
      }),
    );
    const rows = Array.from(sequence, (_, i) => ({
      count: reference.get(key(sequence, i)) || 0,
      terms: transfer.map((values, j) => values[sequence[i - j] || 0]),
    }));
    const gaps = rows.map(({ count }) => Number(!count));
    const unknown = T.blocks(gaps).filter((b) => b.cue);
    return {
      rows,
      span,
      unknown,
      unsupported: gaps.reduce((a, v) => a + v, 0),
      restCount: reference.get('0'.repeat(span)) || 0,
      max: Math.max(0.001, ...transfer.flat().map(Math.abs)),
      size: first.reduce((a, v) => a + v, 0),
      different: [...reference.values()].filter(Boolean).length,
    };
  }

  function nextGap(report, at) {
    return report.unknown.find((b) => b.start > at)?.start ?? report.unknown[0]?.start ?? at;
  }
  function mark(ctx, report, start, bottom, dx, count) {
    ctx.save();
    ctx.strokeStyle = '#ffb078';
    ctx.lineWidth = 1.5;
    for (const b of report.unknown) {
      if (b.start >= count) break;
      const left = start + b.start * dx,
        right = start + Math.min(count, b.end) * dx;
      ctx.fillStyle = '#fa895a24';
      ctx.fillRect(left, 0, right - left, bottom);
      ctx.beginPath();
      ctx.moveTo(left, 1.5);
      ctx.lineTo(right, 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }
  function markup(t) {
    return `<section id="mtx-support">
      <details id="mtx-detail">
        <summary id="mtx-same"></summary>
        <div id="mtx-balance"></div>
        <div id="mtx-impact"></div>
        <p id="mtx-description"></p>
        <p>${t('시작 전 입력은 0입니다. 횟수는 첫 방문의 유효한 시점을 중복 포함해 셉니다. 같은 사람과 같은 지시가 반복됩니다. 이 수치로 예측의 정확도를 판단할 수 없습니다.', 'Inputs before the start are zero. Counts include repeated frames from the same people and repeated cues on visit one. They give no estimate of accuracy.')}</p>
      </details>
      <button data-mtx="gap" type="button" hidden></button>
    </section>`;
  }
  function paint(root, s, names, t, format, palette) {
    const report = s.history;
    const row = report.rows[s.at];
    const el = (id) => root.querySelector('#mtx-' + id);
    root.dataset.matches = String(row.count);
    root.dataset.unseen = String(report.unsupported);
    const key = el('same');
    key.textContent = row.count
      ? t('같은 지시 이력 · ' + row.count + '회', 'Matching history · ' + row.count + ' frames')
      : t('학습에 없던 지시 이력', 'Unseen cue history');
    const gap = root.querySelector('[data-mtx=gap]');
    gap.hidden = !s.edit || !report.unsupported;
    if (!gap.hidden)
      gap.textContent = t(
        '자료에 없는 구간 ' + report.unsupported * dt + '초 · 다음으로 →',
        report.unsupported * dt + ' s unseen · Next orange span →',
      );
    const box = el('detail');
    if (!box.open) return;
    const proof = el('balance');
    const w = 256 / report.span;
    const fmt = (v) => format(v, 3);
    const pp = t('%p', ' pp');
    const history = Array.from(row.terms, (v, j) => ({
      v,
      lag: j * dt,
      frame: s.at - j,
      cue: s.sequence[s.at - j] || 0,
    }));
    const top = history.reduce((a, b) => (Math.abs(a.v) >= Math.abs(b.v) ? a : b));
    const total = s.output[s.at][6] - s.rest;
    const note = t('시간별 기여도 합계 ', 'Sum of cue terms ') + fmt(total) + pp;
    const description = (h) =>
      t(h.lag + '초 전 · ' + names[h.cue], h.lag + ' s ago · ' + names[h.cue]) + '  ' + fmt(h.v) + pp;
    const accessible = history
      .filter((h) => h.v)
      .map(description)
      .join(', ');
    const bars = history
      .reverse()
      .map(({ v, cue, frame, lag }, i) => {
        const x = 2.5 + i * w,
          width = Math.min(28, w - 3),
          height = (Math.abs(v) * 28) / report.max;
        const y = v < 0 ? 31 : 31 - height;
        const hue = palette[cue];
        return `<g transform="translate(${x + (w - 3 - width) / 2} 0)">
       <title>${frame < 0 ? t('시작 전', 'Before scan') : description({ v, cue, lag })}</title>
       <rect width="${width}" height="${height}" rx="1.7" y="${y}" fill="${hue}"/>
       <rect width="${width}" height="4" rx="2" y="65" opacity="${frame < 0 ? 0.18 : 1}" fill="${hue}"/>
      </g>`;
      })
      .join('');
    const left =
      report.span > 1 ? t((report.span - 1) * dt + '초 전', (report.span - 1) * dt + ' s ago') : '';
    proof.innerHTML = `<svg viewBox="0 0 260 88" role="img" aria-label="${note + ' ' + accessible}">
      <path d="M1 31H259" stroke="#98adbe" stroke-dasharray="2 3"/>${bars}
      <g fill="#a8c0d2" font-size="11"><text x="1" y="84">${left}</text>
      <text text-anchor="end" x="259" y="84">${t('현재', 'Now')}</text></g></svg>`;
    el('impact').textContent = top.v
      ? t('가장 큰 기여 · ', 'Largest term · ') + description(top)
      : t('모든 지시 항이 0입니다.', 'All cue terms are zero.');
    el('description').textContent =
      t(
        '최근 ' +
          report.span +
          '시점의 지시가 일치한 횟수입니다. 모두 휴식은 ' +
          report.restCount +
          '회입니다. 위쪽 막대는 손 − 발 예측을 높이고 아래쪽은 낮춥니다. ',
        'Counts match the last ' +
          report.span +
          ' cue steps. All rest matched ' +
          report.restCount +
          ' times. Upward bars increase the hand minus foot prediction, downward bars decrease it. ',
      ) +
      note +
      '.';
  }
  S.MotorHistory = Object.freeze({ analyze, nextGap, mark, markup, paint });
})(globalThis.HWMStudio);
