/* Aggregate diagnostics only, never selected profiles or assay values. */
(function (S) {
  'use strict';
  const { table, row, btn, link, select } = S.ExposureView,
    { num } = S.TrialCharts;
  const d = S.TrialData.levels;
  const labels = (t) => [
    t('다른 사람 평균만', 'Other visits only'),
    t('본인 6 h 반영', 'Use own 6 h'),
    t('본인 2 + 6 h 경로 재평가', 'Reweight at 2 + 6 h'),
  ];
  const colors = ['#ffbe79', '#5decd4', '#b0bbff'];
  const methods = ['constant', 'anchor', 'both'];
  function markup(t) {
    const last = d.hours.at(-1);
    const point = {
      prior: t('채혈 전', 'Prior'),
      early: '2 h',
      latest: '6 h',
      both: '2 + 6 h',
      scale6: t('6 h 배율', 'Scale to 6 h'),
      healthy6: t('건강인 6 h 배율', 'Healthy shape at 6 h'),
    };
    const u = d.urine;
    return `<section id="xp-vp-calibration" hidden>
    <div class="xp-row"><h4>${t('두 번 채혈한 뒤, 실제로 얼마나 맞았나', 'How well did two early samples work?')}</h4>
     <div class="xp-links-row">${link('COHORT_LEVELS', t('논문·자료', 'Study data'))}${btn('vp-cal-lab', t('모의 채혈 해 보기 ↗', 'Simulate sampling ↗'))}</div>
    </div>
    <p>${t('건강한 성인 16명이 저녁과 7일 뒤 아침에 각각 10 mg을 한 번씩 복용했습니다. 같은 방문에서 2·6시간 수치를 보고 8·10·12·24시간의 농도 128개를 예측했습니다. 시기마다 따로 계산했습니다.', 'Sixteen healthy adults received one 10 mg dose in the evening and another in the morning seven days later. We used 2 h and 6 h samples to forecast 128 later readings at 8, 10, 12 and 24 h. We analyzed each period separately.')}</p>
    <div class="vp-cal-panels">
     <section>
      <div class="xp-row"><h4>${t('첫 검증 · 기준 미달', 'Initial test · Failed')}</h4><small>${t('보정 전', 'Before calibration')}</small></div>
      <div class="vp-readings">
       <div><span>${t('평균 절대오차', 'Mean absolute error')}</span><strong>${num(d.models.both[1], 2)}</strong><small>ng/mL · ${t('채혈 전', 'Prior')} ${num(d.models.prior[1], 2)}</small></div>
       <div><span>${t('로그 RMSE', 'Log RMSE')}</span><strong>${num(d.models.both[0], 4)}</strong><small>${t('채혈 전', 'Prior')} ${num(d.models.prior[0], 4)}</small></div>
       <div><span>24 h · P10–90</span><strong>${last.covered} / ${last.n}</strong><small>${t('범위에 들어온 수', 'Readings in range')}</small></div>
      </div>
      <p>${t('농도 단위의 오차는 줄었지만 농도 비율로 평가한 로그 오차는 커졌습니다. 24시간 시점 하나가 전체 제곱 로그오차의', 'Absolute errors fell while log error, based on concentration ratios, rose. The 24 h point accounted for')} ${num(100 * d.share, 1)}%${t('를 차지했습니다.', ' of squared log error.')}</p>
      ${table(
        ['h', t('MAE 전 → 후', 'MAE pre → post'), t('예측 / 실측', 'Pred. / obs.'), 'P10–90'],
        d.hours.map((h) => [
          h.hour,
          num(h.before, 2) + ' → ' + num(h.after, 2),
          num(h.ratio, 2) + '×',
          h.covered + ' / ' + h.n,
        ]),
      )}
      <small>${t('MAE 단위는 ng/mL, 비율은 기하평균입니다. 마지막 열은 모형의 중앙 80% 범위에 든 실측값입니다. 24시간에는 나머지 값이 모두 하한보다 낮았습니다.', 'MAE in ng/mL. Ratios are geometric means. The last column counts measurements in the middle 80% range. All misses at 24 h were below the lower limit.')}</small>
      <details><summary>${t('다른 방법과 비교', 'Compare all forecasts')}</summary>
       ${table(
         [t('사용한 값', 'Inputs'), t('로그 RMSE', 'Log RMSE'), 'MAE'],
         Object.entries(point).map(([k, label]) => [label, num(d.models[k][0], 4), num(d.models[k][1], 2)]),
       )}
       <small>${t('여기서는 32,768개 경로와 공통 기초 조건을 썼습니다. 한 사람 화면은 선택한 가상 인물의 조건에서 4,096개 경로를 씁니다.', 'This check used 32,768 paths with common baseline assumptions. The individual view uses 4,096 paths at the selected profile.')}</small>
      </details>
     </section>
     <section>
      <div class="xp-row"><h4>${t('사후 분석 · 다른 사람에게서 배우기', 'Post hoc · Learning from other visits')}</h4>${link('COHORT_RECALIBRATION', t('비교 자료', 'Sources'))}</div>
      <p>${t('예측할 한 사람을 통째로 빼고 같은 시기의 다른 사람들로 시점별 오차를 보정했습니다. 몇 명을 참고할지 바꿔 보세요.', 'We held out one entire visit and learned a separate correction at each time using others in that period. Vary the number of other visits.')}</p>
      <div class="vp-axes">${select('vp-cal-period', t('시험 시기', 'Study period'), { all: t('두 시기 종합', 'Both periods'), evening: t('첫 방문 · 저녁', 'First · Evening'), morning: t('둘째 방문 · 아침', 'Second · Morning') })}<small>${t('로그 RMSE · 낮을수록 근접', 'Log RMSE · Lower is closer')}</small></div>
      <div id="xp-vp-cal-plot" aria-hidden="true"></div>
      <label class="vp-adjust"><span>${t('참고 인원', 'Other visits')}</span><input type="range" min="1" max="15" step="1" value="15" id="xp-vp-cal-n"><output for="xp-vp-cal-n" id="xp-vp-cal-count"></output></label>
      <div id="xp-vp-cal-list"></div>
      <small>${t('가능한 모든 조합에서 제곱 로그오차를 평균한 뒤 제곱근을 구했습니다. 적정 모집 인원을 정하는 그래프가 아닙니다.', 'Root of the average squared log error over all subsets. This curve cannot determine a study size.')}</small>
      <div class="vp-note" id="xp-vp-cal-swap"></div>
     </section>
    </div>
    <div class="vp-alert">${t('동일한 건강인 16명으로 진행한 후향적 비교입니다. 저녁과 아침의 순서가 고정되어 식사·시간·순서 효과를 구분할 수 없습니다. 사후 보정값은 시뮬레이터에 적용하지 않습니다.', 'A retrospective comparison in the same 16 volunteers. Meals, timing and sequence cannot be separated. The simulator uses no corrections learned from this study.')}</div>
    <details><summary>${t('요당 자료를 왜 제외했나요?', 'Why exclude the urine data?')}</summary>
     <p>${t(`공개된 소변 표에서 같은 시간대의 인접한 표본 ${u.pairs}쌍 중 ${u.row}쌍이 앞 행의 누적값에 다음 표본의 값을 더한 것과 일치합니다. 이 중 ${u.formulas}쌍은 수식으로도 확인했습니다. 표본 순서에 따라 결과가 달라져 개인별 24시간 배설량을 검증할 수 없습니다.`, `In ${u.row} of ${u.pairs} adjacent pairs, cumulative values equal the preceding row plus the next sample in the same interval. ${u.formulas} formulas explicitly do this. The result changes with row order and cannot validate 24 h excretion for an individual.`)} ${link('COHORT_URINE_AUDIT', t('표 출처', 'Worksheets'))}</p>
    </details>
   </section>`;
  }
  // Responsive view box with a stable axis across periods and sample counts.
  function plot(curves, k) {
    const x = (i) => 36 + 22 * i,
      y = (v) => 156 - 240 * v;
    const points = (values) => values.map((v, i) => x(i) + ',' + y(v)).join(' ');
    return `<svg viewBox="0 0 362 180" width="100%" fill="none" font-size="11">
   ${[0, 0.15, 0.3, 0.45, 0.6].map((a) => `<path d="M36 ${y(a)}H345" stroke="#29475a"/><text x="27" y="${y(a) + 4}" fill="#b9cddd" text-anchor="end">${num(a, 2)}</text>`).join('')}
   ${[1, 4, 8, 12, 15].map((a) => `<text x="${x(a - 1)}" y="173" text-anchor="middle" fill="#b9cddd">${a}</text>`).join('')}
   <path d="M${x(k)} 10V156" stroke="#e2f9ff" stroke-opacity=".7" stroke-dasharray="3 3"/>
   ${methods.map((key, i) => `<polyline points="${points(curves[key])}" stroke="${colors[i]}" stroke-width="2.5" stroke-dasharray="${['6 3', 'none', '2 2'][i]}"/><circle cx="${x(k)}" cy="${y(curves[key][k])}" r="4.5" fill="${colors[i]}" stroke="#051824" stroke-width="1.5"/>`).join('')}
   </svg>`;
  }
  function create({ node, t, on }) {
    const slider = node('cal-n'),
      period = node('cal-period');
    function render() {
      const k = +slider.value - 1;
      const data = d.local[period.value],
        names = labels(t);
      node('cal-count').textContent = slider.value + ' / 15';
      node('cal-plot').innerHTML = plot(data.curves, k);
      node('cal-list').innerHTML = methods
        .map((key, i) => row(`<i style="--cal:${colors[i]}"></i>${names[i]}`, num(data.curves[key][k], 4)))
        .join('');
      const suffix = k === 14 ? '' : t('15명일 때 · ', 'At 15 · ');
      const swap = num(data.swap, 3),
        self = num(data.curves.anchor.at(-1), 3);
      node('cal-swap').innerHTML = `<b>${suffix}${t('6시간 값을 바꿔 본 결과', 'Swapping 6 h samples')}</b>
      <p>${t(`자기 값을 쓰면 로그 RMSE는 ${self}, 다른 사람의 값을 주면 ${swap}입니다. 보정은 두 경우 모두 나머지 15명으로 했습니다.`, `Log RMSE was ${self} using the matching value and ${swap} using someone else’s. Both use corrections from the other 15 visits.`)}</p>
      ${row(t('다른 사람 평균만 → 본인 6 h · MAE', 'Mean only → Own 6 h · MAE'), num(data.mae.constant, 2) + ' → ' + num(data.mae.anchor, 2) + ' ng/mL')}`;
    }
    on(slider, 'input', render);
    on(period, 'change', render);
    return render;
  }
  S.TrialCalibrationUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
