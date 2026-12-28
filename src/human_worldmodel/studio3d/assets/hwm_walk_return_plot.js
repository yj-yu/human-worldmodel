/* Charts for conditioned exercise recovery. All coordinates refer to
 * whole-body measurements, independent of the camera or selected mesh. */
(function (S) {
  'use strict';
  const M = S.WalkReturn,
    A = S.WalkReturnData;
  const fmt = (j, x) => x.toFixed(j ? 2 : 1);
  const unit = (j) => (j ? 'mL/kg/min' : 'bpm');
  const label = (t, j) => (j ? t('산소 섭취량', 'Oxygen uptake') : t('심박수', 'Heart rate'));
  function chart(t, index) {
    return `<div class="wrt-curve">
     <div class="wrt-legend"><b>${label(t, index)} <small>${unit(index)}</small></b><em id="wrt-delta${index}"></em></div>
     <div class="wrt-scrub">
      <svg id="wrt-plot${index}" viewBox="0 0 280 96" preserveAspectRatio="none" aria-hidden="true"></svg>
      <input type="range" aria-label="${label(t, index)} · ${t('운동 후 초', 'seconds after exercise')}" id="wrt-seek${index}" min="0" max="180" step="1">
     </div></div>`;
  }
  function draw(svg, j, models, t) {
    let lo = Infinity,
      hi = -Infinity;
    for (const m of models)
      for (const s of [0, 180]) {
        const y = m.value(j, s);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    const margin = Math.max(j ? 0.25 : 1, (hi - lo) * 0.135);
    hi += margin;
    lo = Math.max(0, lo - margin);
    const x = (s) => 43 + (227 * s) / 180,
      y = (v) => 73 - (65 * (v - lo)) / (hi - lo);
    const times = [0, 60, 120, 180];
    const path = (m) =>
      Array.from(
        { length: 91 },
        (_, i) => (i ? 'L' : 'M') + x(2 * i).toFixed(2) + ' ' + y(m.value(j, 2 * i)).toFixed(2),
      ).join('');
    svg.innerHTML = `<g fill="#96b0c3" font-size="11.5">
    <text x="0" y="13">${fmt(j, hi)}</text><text x="0" y="75">${fmt(j, lo)}</text>
    ${times.map((s) => `<path d="M${x(s)} 8v65" stroke="#2b3f53"/><text x="${x(s)}" y="91" text-anchor="${s === 180 ? 'end' : 'middle'}">${s}${s === 180 ? t('초', 's') : ''}</text>`).join('')}</g>
    <path d="M43 8h227M43 73h227" stroke="#2d4254"/>
    <path d="${path(models[1])}" class="wrt-ink1"/>
    <path d="${path(models[0])}" class="wrt-ink0" stroke-dasharray="5 3"/>
    <line y1="4" y2="78" stroke="#e3f3ff" stroke-opacity=".48" stroke-dasharray="3 2"/>
    <circle class="wrt-dot1" r="4"/><circle class="wrt-dot0" r="3"/>`;
    const line = svg.querySelector('line'),
      dots = svg.querySelectorAll('circle');
    return (s, rows) => {
      line.setAttribute('x1', x(s));
      line.setAttribute('x2', x(s));
      rows.forEach((r, k) => {
        dots[1 - k].setAttribute('cx', x(s));
        dots[1 - k].setAttribute('cy', y(r[M.signals[j]]));
      });
    };
  }
  function hull(t, j, b, e, u, v, result) {
    const pad = Math.max(j ? 0.45 : 2, 0.11 * (Math.max(b, e, u, v) - Math.min(b, e, u, v)));
    const lo = Math.max(0, Math.min(b, e, u, v) - pad),
      hi = Math.max(b, e, u, v) + pad;
    const x = (q) => 54 + (164 * (q - lo)) / (hi - lo),
      y = (q) => 176 - (164 * (q - lo)) / (hi - lo);
    const path = Array.from({ length: 129 }, (_, k) => {
      const z = k / 128,
        a = M.retention(z) * (e - b);
      return (k ? 'L' : 'M') + x(b + a).toFixed(2) + ' ' + y(b + z * a).toFixed(2);
    }).join('');
    const [p, r] = result.nearest;
    return `<svg class="wrt-hull" viewBox="0 0 257 214" aria-hidden="true">
    <g fill="#9eb9cb" font-size="11.5">
     <path fill="none" d="M54 12H218V176H54ZM136 12V176M54 94H218" stroke="#294253"/>
     <text x="46" y="16" text-anchor="end">${fmt(j, hi)}</text><text x="46" y="178" text-anchor="end">${fmt(j, lo)}</text>
     <text x="6" y="97">${t('90초', '90 s')}</text>
     <text x="54" y="194">${fmt(j, lo)}</text><text x="218" y="194" text-anchor="end">${fmt(j, hi)}</text>
     <text x="136" y="208" text-anchor="middle">${t('60초', '60 s')} · ${unit(j)}</text>
    </g>
    <path d="${path}Z" fill="#6ed5c0" fill-opacity=".32" stroke="#5fc8b6" stroke-width="1.4"/>
    <path d="${path}" fill="none" stroke="#95f7da" stroke-width="2.3"/>
    <path d="M${x(u)} ${y(v)} L${x(p)} ${y(r)}" stroke="#ffe2a9" stroke-dasharray="3 2"/>
    <circle cx="${x(p)}" cy="${y(r)}" r="4.1" class="wrt-dot0"/>
    <circle cx="${x(u)}" cy="${y(v)}" r="6" stroke="#ffbf6d" stroke-width="2.3" fill="none"/>
    </svg>`;
  }
  function evidence(t) {
    const transfer = A.scores.transfer;
    const range = (j) => A.intervals.map((pair) => pair[j].toFixed(j ? 3 : 2).replace('-', '−')).join(' ~ ');
    const errors = (table, j) => `<table>
     <caption>${label(t, j)} · ${unit(j)}</caption>
     <thead><tr><th>${t('시간', 'Time')}</th><th>n</th><th>${t('기본', 'Day')}</th><th>${t('학습', 'Fit')}</th><th>${t('절반', 'Half')}</th></tr></thead>
     <tbody>${Object.entries(table)
       .map(
         ([s, row]) =>
           `<tr><th>${s}${t('초', 's')}</th><td>${row.bouts}</td>${['fixed', 'separate', 'half'].map((k) => `<td>${row.mae[k][j].toFixed(j ? 3 : 2)}</td>`).join('')}</tr>`,
       )
       .join('')}</tbody>
     </table>`;
    return `<h3>${t('다른 보행 자료에서의 오차', 'Errors on the other walking study')}</h3>
     <p>${t('심박수와 산소 섭취량을 각각 학습했습니다. 23개 참여자 코드의 125구간으로 학습한 뒤 별도 자료에 그대로 적용했습니다.', 'Fit each signal on 125 bouts from 23 participant codes, then applied both fits unchanged in a separate release.')}</p>
     <p>${t('각 시점 전후 15초 평균의 평균 절대오차입니다. n은 구간 수, 절반은 운동 전후 두 값의 단순 평균입니다.', 'Mean absolute errors for 30 s windows centred at each time. n counts bouts. Half is the midpoint of the two anchors.')}</p>
     ${[0, 1].map((j) => errors(transfer, j) + `<p>${t('60초 오차 차이의 95% 구간', '95% interval for error difference at 60 s')}<br>${t('학습 − 기본', 'Fit − day rule')} · ${range(j)} ${unit(j)}</p>`).join('')}
     <p class="wrt-note">${t('두 구간 모두 0을 포함합니다. 120초에서는 기본식이 더 정확했습니다. 개인 예측이나 훈련 평가에는 쓸 수 없습니다.', 'Both intervals include zero. The day rule did better at 120 s. Do not use for personal predictions or fitness assessment.')}</p>
     <details><summary>${t('개발 자료에서 한 사람씩 제외', 'Holding out each development code')}</summary>
       ${[0, 1].map((j) => errors(A.scores.held_out, j)).join('')}
     </details>
     <p>${t('운동 시작 전 60초와 끝나기 전 30초의 실측 평균을 제공한 비교입니다. 화면의 하루 모의값은 각 순간의 값입니다. 두 자료에서 사람의 중복은 확인되지 않았습니다.', 'The study supplied 60 s pre-bout and 30 s end-bout averages. Day inputs here are instantaneous. Participant overlap between releases is unknown.')}</p>
     <p class="wrt-sources">REDATA · CC BY 4.0<br>Biancardi, Bona & Parada (2025) · 10.60895/redata/gxgohs<br>Torres, Biancardi & Fábrica (2025) · 10.60895/redata/mzjkha</p>`;
  }
  S.WalkReturnPlot = Object.freeze({ fmt, unit, label, chart, draw, hull, evidence });
})(globalThis.HWMStudio);
