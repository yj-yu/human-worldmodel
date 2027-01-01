/* Read-only study samples and small, accessible SVG companions to the
 * numeric summaries. No user-provided text is interpolated into SVG. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    D = S.TrialTransferData.peak,
    { num, signed } = S.TrialCharts;
  const base = '#65e6cb',
    fit = '#a6b8ff',
    obs = '#ffba76';
  const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const path = (d, color, props = '') =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" ${props}/>`;
  const dot = (x, y, c, r = 4) =>
    `<circle cx="${x}" cy="${y}" r="${r}" stroke="#0e1e26" stroke-width="1.6" fill="${c}"/>`;
  const svg = (s, h = 164) =>
    `<svg viewBox="0 0 530 ${h}" width="100%" aria-hidden="true" focusable="false">${s}</svg>`;
  const line = (x1, y1, x2, y2, color = '#304455', dash = '') =>
    `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${color}" stroke-width="1.3" stroke-dasharray="${dash || 'none'}"/>`;
  const txt = (x, y, s, anchor = 'middle', c = '#a9c1d6') =>
    `<text x="${x}" y="${y}" fill="${c}" font-size="15" text-anchor="${anchor}">${s}</text>`;
  const map = (lo, hi, a, b) => (u) => +(a + ((u - lo) * (b - a)) / (hi - lo)).toFixed(2);
  const ticks = (lo, hi, n, fn) => series(n, (i) => fn(lo + ((hi - lo) * i) / (n - 1))).join('');
  const trace = (xs, x, y, vs) => 'M' + xs.map((u, i) => x(u) + ' ' + y(vs[i])).join('L');
  function timeline(row, week, cut, t) {
    const end = row.cfg.weeks,
      x = map(0, end, 53, 508);
    const data = [{ a1c: row.q.a1c, adjusted: row.q.a1c }, ...series(end, (i) => row.at(i + 1, cut))];
    const all = data.flatMap((v) => [v.a1c, v.adjusted]).concat(cut);
    const lo = Math.floor(Math.min(...all) * 2 - 0.25) / 2,
      hi = Math.ceil(Math.max(...all) * 2 + 0.25) / 2,
      y = map(lo, hi, 133, 10);
    let g =
      ticks(
        lo,
        hi,
        3,
        (v) => line(53, y(v), 508, y(v)) + txt(43, y(v) + 5, num(v, hi - lo >= 2 ? 1 : 2), 'end'),
      ) +
      [0, Math.round(end / 2), end].map((j) => txt(x(j), 157, j + t('주', 'w'))).join('') +
      line(53, y(cut), 508, y(cut), obs, '3 5') +
      line(x(week), 9, x(week), 133, fit, '4 4');
    const draw = (k, color, props = '') =>
      path(
        trace(
          data.map((_, i) => i),
          x,
          y,
          data.map((v) => v[k]),
        ),
        color,
        props,
      ) + dot(x(week), y(data[week][k]), color, 5);
    return svg(g + draw('adjusted', fit) + draw('a1c', base, 'stroke-dasharray="6 5"'));
  }
  function density(y, nominal) {
    const { cut, adjusted, sd } = y;
    const distance = Math.max(3 * sd, Math.abs(adjusted - cut) + 0.25);
    const lo = adjusted - distance,
      hi = adjusted + distance;
    const x = map(lo, hi, 26, 503),
      z = map(0, 1, 102, 12);
    const curve = (s, c) => {
      const f = (u) => z((nominal / s) * Math.exp(-0.5 * ((u - adjusted) / s) ** 2));
      const segment = (end) =>
        'M' +
        series(121, (i) => {
          const a = lo + ((end - lo) * i) / 120;
          return x(a) + ' ' + f(a);
        }).join('L');
      return `<path d="${segment(cut)}L${x(cut)} 102H26Z" fill="${c}" opacity=".21"/>` + path(segment(hi), c);
    };
    return svg(
      line(26, 102, 503, 102) +
        curve(sd, fit) +
        curve(nominal, base) +
        line(x(cut), 6, x(cut), 104, obs, '4 3') +
        ticks(lo, hi, 5, (v) => txt(x(v), 122, num(v, 1))),
      130,
    );
  }
  // Render an exact ordered series with limited vertices for large cohorts.
  function ranking(rows, index, cut) {
    const x = map(0, Math.max(rows.length - 1, 1), 34, 499),
      n = rows.length;
    const values = rows.map((r) => r.y.adjusted);
    const lo = Math.min(cut, values[0]) - 0.2,
      hi = Math.max(cut, values[n - 1]) + 0.2,
      y = map(lo, hi, 108, 8);
    const at = (i) => (n === 1 ? 266 : x(i));
    let g = line(30, y(cut), 505, y(cut), obs, '3 4') + txt(28, y(cut) + 5, num(cut, 1), 'end', obs);
    const ids = series(Math.min(n, 380), (i) =>
      Math.round(((n - 1) * i) / Math.max(1, Math.min(n, 380) - 1)),
    );
    g +=
      path(
        trace(
          ids,
          at,
          y,
          ids.map((i) => values[i]),
        ),
        base,
      ) +
      line(at(index), 4, at(index), 109, fit, '4 4') +
      dot(at(index), y(values[index]), fit, 6);
    return svg(
      g + txt(32, 128, num(values[0], 2) + '%', 'start') + txt(504, 128, num(values[n - 1], 2) + '%', 'end'),
      135,
    );
  }
  function markup(t) {
    return `<div id="xp-vp-tr-plasma" class="vp-lab" hidden>
    <div class="tr-space"><h4>${t('두 번째 농도 정점', 'The second peak')}</h4>${V.link('COHORT_PEAKS', t('출처', 'Sources'))}</div>
    <small>${t('건강한 성인 16명 · 5일째 5 mg씩 두 번 · 공개 평균 22개. 3D 인물과 시간 눈금만 공유합니다.', '16 healthy volunteers · Day 5 · Two 5 mg doses · 22 published means. Only the time axis is shared with the 3D profile.')}</small>
    <div class="tr-board">
     <div class="tr-space"><b>${t('혈장', 'Plasma')} · ng/mL</b>${V.select('vp-tr-method', t('검증 방식', 'Prediction method'), { delay: t('두 번째 흡수 지연', 'Delayed second input'), periodic: t('동일한 흡수', 'Identical inputs'), delay_extent: t('지연 + 유입량 변화', 'Delay + reduced input'), twice: t('2구획 기준식', 'Two-compartment reference') })}</div>
     <div class="tr-space"><span class="tr-legend"><i></i>${t('선택 식', 'Selected')}<i></i>${t('동일 흡수', 'Identical')}<i></i>${t('관측', 'Observed')}</span><b id="xp-vp-tr-point"></b></div>
     <div id="xp-vp-tr-curve" class="tr-plot"></div>
     <div class="tr-range tr-scale"><input type="range" id="xp-vp-tr-sample" min="0" max="21" step="1" value="14" aria-label="${t('가장 가까운 채혈 시점', 'Nearest plasma sample')}"><small>${t('채혈 순서', 'Sample index')}</small></div>
     <div class="tr-values" id="xp-vp-tr-sample-values"></div>
     <small id="xp-vp-tr-kernel"></small>
    </div>
    <div class="tr-board">
     <b>${t('평균 절대 오차 · ng/mL', 'Mean absolute error · ng/mL')}</b>
     <div class="tr-values" id="xp-vp-tr-mae"></div>
     <div id="xp-vp-tr-integral"></div>
     <small>${t('12시간 이후 10개 평균을 따로 채점했습니다. 면적은 공통 채혈 시계로 사다리꼴 적분했습니다.', 'The late score uses 10 samples strictly after hour 12. Areas use trapezoids on the shared sampling grid.')}</small>
    </div>
    <small>${t('첫 번째 입력은 같은 교차시험의 하루 한 번 평균을 이용합니다. 지연은 별도 식이 연구에서 가져온 가설입니다. 이 자료만으로 정점 차이의 원인이나 개인 반응은 알 수 없습니다.', 'The first input uses the once-daily mean of the same crossover. Delay is a hypothesis from another food study. The peak difference cannot establish its own cause or predict individual responses.')}</small>
    <div class="xp-links-row">${S.WorldView.research(t, 'trialTransfer')}</div>
    <details><summary>${t('공개 자료와 이용 조건', 'Data and license')}</summary><small>${D.source}</small></details>
   </div>`;
  }
  function samples({ node, html, set, val, listen, write, stats, t, moveTo, minute }) {
    const x = map(0, 24, 40, 504),
      y = map(0, 90, 171, 9),
      grid = D.hours;
    let last = -1,
      k = 'delay';
    function setPoint(i) {
      if (i === last) return;
      last = i;
      const h = grid[i],
        o = D.mean[i],
        s = D.curves[k][i];
      set('sample', i);
      const at = minute(h) + ' · ' + (i + 1) + '/22';
      write('point', at);
      node('sample').setAttribute('aria-valuetext', at);
      const marker = node('marker');
      if (marker) marker.setAttribute('transform', 'translate(' + x(h) + ' 0)');
      html(
        'sample-values',
        stats([
          [t('실측 평균', 'Observed'), num(o, 2), 2],
          [t('모의값', 'Model'), num(s, 2), 0],
          [t('모의 − 실측', 'Model − data'), signed(s - o, 2), 1],
        ]),
      );
    }
    const nearest = (h) => grid.reduce((j, v, i) => (Math.abs(v - h) < Math.abs(grid[j] - h) ? i : j), 0);
    function render(m) {
      k = val('method');
      const z = D.scores[k],
        f = D.scores.periodic;
      const graph =
        ticks(0, 90, 4, (h) => line(40, y(h), 504, y(h)) + txt(31, y(h) + 5, h, 'end')) +
        ticks(0, 24, 5, (h) => txt(x(h), 195, h + 'h')) +
        line(x(12), 5, x(12), 171, obs, '3 5') +
        (k === 'periodic' ? '' : path(trace(grid, x, y, D.curves.periodic), fit, 'stroke-dasharray="4 5"')) +
        path(trace(grid, x, y, D.curves[k]), base) +
        grid.map((h, i) => dot(x(h), y(D.mean[i]), obs, 4.4)).join('') +
        `<g id="xp-vp-tr-marker">${line(0, 4, 0, 171, '#e9f5fd', '4 3')}${dot(0, 171, '#e9f5fd', 4)}</g>`;
      html('curve', svg(graph, 202));
      html(
        'mae',
        stats([
          [t('전 구간', 'All samples'), num(z.all, 2), 1],
          [t('12 h 이후', 'After 12 h'), num(z.late, 2), 0],
          [
            t('동일 흡수 대비 후기 오차', 'Late vs identical'),
            signed(100 * (z.late / f.late - 1), 1) + '%',
            2,
          ],
        ]),
      );
      html(
        'integral',
        V.row(t('관측 면적', 'Observed AUC'), num(D.area, 2) + ' ng·h/mL') +
          V.row(t('계산 면적', 'Model AUC'), num(z.area, 2) + ' ng·h/mL') +
          V.row(t('면적 차이', 'AUC error'), signed(100 * (z.area / D.area - 1), 2) + '%'),
      );
      write(
        'kernel',
        {
          delay: t(
            '두 번째 입력의 시간을 늘리되 면적을 보존합니다. 후기 정점 높이와 시점은 여전히 다릅니다.',
            'Stretch the second input while preserving area. The late peak height and time still differ.',
          ),
          periodic: t(
            '12시간마다 같은 흡수 모양을 반복하면 초반과 후기 정점이 비슷해집니다.',
            'An identical input every 12 hours produces similar early and late peaks.',
          ),
          delay_extent: t(
            '별도 식이 연구에서 보고한 유입량 감소도 적용합니다. 후기 오차는 줄지만 하루 면적이 낮아집니다.',
            'Adds reduced availability from the food study. Late errors fall while daily exposure becomes too low.',
          ),
          twice: t(
            '공개된 생리 모형과 연구 평균 특성을 사용한 별도 기준선입니다.',
            'Separate reference from the published model using study-level characteristics.',
          ),
        }[k],
      );
      last = -1;
      setPoint(nearest(m / 60));
    }
    const select = (i) => moveTo(Math.round(grid[i] * 60));
    listen('sample', 'input', () => select(+val('sample')));
    listen('method', 'change', () => render(grid[Math.max(0, last)] * 60));
    listen('curve', 'click', (event) => {
      const bounds = node('curve').querySelector('svg').getBoundingClientRect();
      if (bounds.width > 0)
        select(nearest(((((event.clientX - bounds.left) * 530) / bounds.width - 40) * 24) / 464));
    });
    return { render, clock: (m) => setPoint(nearest(m / 60)) };
  }
  S.TrialReplayPlot = Object.freeze({ timeline, density, ranking, markup, samples });
})(globalThis.HWMStudio);
