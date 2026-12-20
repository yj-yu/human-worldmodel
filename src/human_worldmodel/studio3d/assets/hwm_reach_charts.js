/* Marker-space forecasts and held-out errors have different denominators.
 * The live graph can hide the next observation without changing the filter. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.ReachStudy,
    W = S.ReachWeights;
  const colors = { action: '#77ead2', pooled: '#ffbd79', velocity: '#c5afff', clock: '#9badc3', hold: '#92c3f5' };
  const method = (key, t) =>
    ({
      action: t('동작을 알려줌', 'Known action'),
      pooled: t('동작을 가림', 'Without label'),
      velocity: t('속도 유지', 'Velocity'),
      hold: t('위치 유지', 'Last position'),
      clock: t('시간과 동작', 'Clock + label'),
    })[key];
  const dot = (k) => `<i style="--dot:${colors[k] || k}"></i>`;
  const signed = (x) => (x >= 0.5 ? '+' : '') + Math.round(x);
  const round = (x) => Number(x.toFixed(1));
  const time = (i) => (i / 10).toFixed(1);
  function plot({ run, horizon: h, index: i, show, axis: k }, t) {
    const { samples, track } = run;
    const j = i + h / 100,
      lo = Math.max(0, i - 24),
      target = samples[j],
      start = samples[i],
      pred = track[i].predictions[h];
    // Only observations available through i determine the chart unless
    // the operator explicitly chooses to reveal the future samples.
    const values = samples.slice(lo, show && target ? j + 1 : i + 1).map((p) => p[k]);
    values.push(pred.action[k], pred.pooled[k]);
    const bottom = Math.floor((Math.min(...values) - 17) / 50) * 50;
    const top = Math.ceil((Math.max(...values) + 17) / 50) * 50;
    const x = (r) => round(40 + (299 * (r - lo)) / (i - lo + 12)),
      y = (v) => round(12 + (115 * (top - v)) / (top - bottom));
    const now = x(i),
      then = x(j);
    const path = (from, to) =>
      samples
        .slice(from, to + 1)
        .map((p, a) => (a ? 'L' : 'M') + x(from + a) + ' ' + y(p[k]))
        .join(' ');
    const axis = t(['좌우', '높이', '앞뒤'], ['Lateral', 'Height', 'Forward'])[k];
    const legend = t('지금까지 관측', 'History');
    const length = (h / 1000).toFixed(1);
    const description = t(
      '아래 좌표는 처음 어깨 위치를 기준으로 합니다.',
      'Coordinates use the initial shoulder as origin.',
    );
    const points = ['action', 'pooled'];
    const origin = `${axis} ${signed(start[k])} mm`;
    return `<svg id="ar-plot" viewBox="0 0 355 151" role="img" aria-label="${origin} · ${description}">
     <rect x="${now}" y="6" width="${345 - now}" height="124" rx="4" fill="#2e5161" opacity=".2"/>
     ${[bottom, (bottom + top) / 2, top].map((n) => `<path d="M39 ${y(n)}H344" stroke="#355062" stroke-width=".8"/><text text-anchor="end" x="34" y="${y(n) + 3}">${n}</text>`).join('')}
     <path d="M${now} 9V131" stroke="#a6c6da" stroke-dasharray="3 3"/>
     <path d="${path(lo, i)}" fill="none" stroke="#bdd9f2" stroke-width="2.3" stroke-linejoin="round"/>
     ${points
       .map(
         (
           key,
         ) => `<path d="M${now} ${y(start[k])}L${then} ${y(pred[key][k])}" stroke="${colors[key]}" stroke-width="1.8" stroke-dasharray="4 2"/>
      <circle cx="${then}" cy="${y(pred[key][k])}" r="${key === 'action' ? 5.7 : 3.5}" fill="${colors[key]}" stroke="#142d3c"/>`,
       )
       .join('')}
     ${
       show && target
         ? `<path d="${path(i, j)}" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round" fill="none"/>
       <circle cx="${then}" cy="${y(target[k])}" r="6.6" stroke-width="1.6" fill="none" stroke="#fff"/>`
         : ''
     }
     <circle cx="${now}" cy="${y(start[k])}" r="3.6" fill="#fff" stroke="#102332"/>
     ${now > 102 ? `<text x="39" y="146">${time(lo)} s</text>` : ''}
     <text x="${now}" y="146" text-anchor="middle" fill="#dcecf8">${time(i)} s</text>
     <text x="${Math.max(then, now + 52)}" y="146" text-anchor="middle" fill="#a4cbce">+${length} s</text>
   </svg>
   <div class="ar-readout"><span>${dot('#bdd9f2')}${legend}</span><strong>${origin}</strong>
   <span>${show ? t('도달', 'Target') : t('다음 값 가림', 'Target hidden')}</span>
   ${show ? `<strong>${target ? signed(target[k]) + ' mm' : '—'}</strong>` : ''}</div>
   <div class="ar-legendline"><span>${t('예측 방법', 'Method')}</span><span>${axis} · mm</span><span>${t('3차원 오차', '3D error')} · mm</span></div>
   ${[...points, 'velocity']
     .map((key) => {
       const p = pred[key],
         available = show && target && p;
       return `<div class="ar-prediction"><span style="color:${colors[key]}">${dot(key)}${method(key, t)}</span><b>${p ? signed(p[k]) : '—'}</b>
       <b>${available ? L.error(p, target).toFixed(1) : '—'}</b></div>`;
     })
     .join('')}
   <p class="ar-micro">${!target ? t('기록 끝입니다. 앞쪽으로 이동하면 도달 위치와 비교할 수 있습니다.', 'Past the end of the record. Seek earlier to compare the target.') : t('처음 어깨 위치가 원점입니다. 점선은 예측한 끝점을 잇습니다. 오차는 세 축을 함께 계산합니다.', 'Origin at initial shoulder. Dashed lines connect predictions. Errors use all three axes.')}</p>`;
  }
  function bars(values, t) {
    const limit = Math.max(1, ...L.methods.map((key) => values[key]));
    return `<div class="ar-bars">${L.methods
      .map(
        (
          k,
        ) => `<div class="ar-bar"><span>${method(k, t)}</span><div><i style="width:${(100 * values[k]) / limit}%;background:${colors[k]}"></i></div>
    <b>${values[k].toFixed(2)}</b></div>`,
      )
      .join('')}</div>`;
  }
  function validation(h, t) {
    const s = W.score,
      e = s.error_mm[h],
      c = s.action_minus_pooled_500ms,
      range = c.interval_mm;
    const delta = e.action - e.pooled;
    const result =
      delta < 0
        ? t('동작을 알려주면 평균 오차가 줄었습니다.', 'The action label reduced the mean error.')
        : t(
            '동작을 알려주어도 평균 오차가 줄지 않았습니다.',
            'Giving the action label did not reduce the mean error.',
          );
    return `<div class="ar-study-lead">
   <span>${t('공통 모델 대비', 'vs pooled model')} · +${(h / 1000).toFixed(1)} s</span>
   <strong>${delta.toFixed(2).replace('-', '−')} <small>mm</small></strong>
   <p>${h === 200 ? t('속도만 유지한 예측이 가장 정확했습니다.', 'Extrapolating velocity had the smallest error.') : result}</p>
  </div>
  <div class="ar-stat-title"><b>${t('평균 3차원 오차', 'Mean 3D error')}</b><span>${t('작을수록 정확', 'Lower is better')} · mm</span></div>
  ${bars(e, t)}
  <p class="ar-note">${h === 500 ? t(`${s.people}명 중 ${c.smaller_error}명에서 개선됐습니다. 사람별 차이의 부트스트랩 95% 구간은 ${range[0].toFixed(2)}~${range[1].toFixed(2)} mm입니다.`, `${c.smaller_error} of ${s.people} improved. Paired participant bootstrap 95% interval ${range[0].toFixed(2)} to ${range[1].toFixed(2)} mm.`) : t('주 분석은 0.5초입니다. 다른 시간은 탐색 결과입니다.', 'The primary horizon is 0.5 s. Other horizons are exploratory.')}</p>
  <details class="ar-details"><summary>${t('측정 방법과 한계', 'Protocol and limitations')}</summary>
   <p>${t(`참가자 ${s.people}명, ${s.trials}회 동작. 한 사람의 모든 동작을 빼고 학습한 뒤 그 사람에게 적용하는 과정을 반복했습니다. ${e.origins.toLocaleString('en-US')}개 예측 시점의 거리를 시행별, 사람별 순으로 평균했습니다.`, `${s.people} people and ${s.trials} trials. Hold out every trial of one person, train on the rest and repeat for each person. The ${e.origins.toLocaleString('en-US')} origins were averaged within trials, then within people.`)}</p>
   <p>${t('두 추적기는 같은 손목·팔꿈치 기록을 봅니다. 한쪽은 동작 종류도 압니다. 속도 유지에는 직전 0.1초, 시간과 동작에는 학습 집단의 중앙 소요 시간을 씁니다.', 'Both trackers see the same wrist and elbow history. One also knows the action. Velocity uses the last 0.1 s. The clock uses the median training duration.')}</p>
   <p>${t('사과는 먹는 시늉입니다. 외부 검증, 손가락 힘, 삼킴, 음식량, 생리 반응은 이 비교에 포함되지 않습니다.', 'The bite was mimed. This comparison does not cover external validation, grip force, swallowing, intake or physiology.')}</p>
  </details>
  <p class="ar-cite">U-Limb · Averta et al. · CC0 1.0<br>Harvard Dataverse · 10.7910/DVN/FU3QZ9</p>`;
  }
  function summary({ run, horizon: h, local }, t) {
    const { count, mean } = run.stats[h];
    return `<div class="ar-stat-title"><b>${local ? t('이 파일 한 회', 'This recording') : t('이 모의 동작 한 회', 'This synthetic trial')}</b><span>${count} ${t('시점', 'origins')} · mm</span></div>
     ${bars(mean, t)}
     <p class="ar-micro">${t('0.5초부터 0.1초마다 예측한 거리 오차를 평균합니다.', 'Mean 3D distance every 0.1 s starting at 0.5 s.')}
     ${local ? t('파일은 이 탭의 메모리에만 남습니다.', 'File data stay in this tab’s memory.') : t('모형이 만든 신호입니다. 검증에 쓸 수 없습니다.', 'Model-generated samples. Unsuitable for validation.')}</p>`;
  }
  S.ReachCharts = Object.freeze({ plot, validation, summary });
})(globalThis);
