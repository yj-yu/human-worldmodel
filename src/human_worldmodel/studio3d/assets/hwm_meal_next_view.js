/* One-step segments always start from an available reading. A gap is
 * visible until a new complete set of input readings is available. */
(function (S) {
  'use strict';
  const A = S.MealNextData,
    M = S.MealNextModel;
  const { icon } = S.WorldView;
  const { number } = S.FruitView;
  function name(t, key) {
    return {
      hold: t('마지막 값 유지', 'Hold last'),
      local: t('개인 보정', 'Local fit'),
      pooled: t('공통 학습', 'Population'),
      trend: t('직전 추세 ½', 'Half-trend'),
    }[key];
  }
  function modes(t) {
    return `<div id="mq-modes" class="tg-tabs" role="group" aria-label="${t('예측 갱신 시점', 'Update timing')}" hidden>
   <button id="mq-fixed" aria-pressed="true" type="button">${t('60분에 고정', 'Fixed at 60 min')}</button>
   <button id="mq-rolling" aria-pressed="false" type="button">${t('15분씩 갱신', 'Update every 15 min')}</button>
  </div>`;
  }
  function pickers(t) {
    const picker = (id, label) =>
      `<label><span>${label}</span><select id="mq-${id}">${['hold', 'local', 'pooled', 'trend'].map((k) => `<option value="${k}">${name(t, k)}</option>`).join('')}</select></label>`;
    return `<div id="mq-pick" hidden>
   <p>${t('새 센서값이 도착할 때마다 다음 15분만 예측합니다. 지난 예측은 그대로 남습니다.', 'Forecast the next 15 min as each CGM reading arrives. Earlier predictions stay in place.')}</p>
   <div class="md-pair mp-picks">${picker('method', t('예측', 'Forecast'))}${picker('compare', t('비교', 'Comparator'))}</div>
   <div id="mq-context" hidden><label for="mq-mid">${t('+45분 센서값', 'CGM at +45 min')}
   <input id="mq-mid" type="number" step="any" min="20" max="600" inputmode="decimal" placeholder="mg/dL" autocomplete="off"></label>
   <p id="mq-hint"></p></div>
  </div>`;
  }
  function inspector(t) {
    return `<details id="mq-why" hidden><summary>${t('다음 값은 어떻게 정했나요?', 'What moved the forecast?')} ${icon('down', 14)}</summary>
   <div id="mq-math"></div>
   <p>${t('최근 차이 두 개와 평소 수준의 차이를 합산합니다. 변화량은 최대 ±60 mg/dL로 제한합니다.', 'The model adds two recent changes and the difference from the prior level after weighting each one. The step is capped at ±60 mg/dL.')}</p>
 </details>`;
  }
  function study(t) {
    return `<div id="mq-appendix" hidden>
  <div class="mu-card">
   <div class="mu-row"><b>${t('다음 15분의 오차', 'Next 15 min error')}</b>
    <div class="tg-tabs" role="group" aria-label="${t('검증 자료', 'Study cohort')}"><button type="button" data-mq-site="brno">${t('브르노', 'Brno')}</button><button type="button" data-mq-site="duke">${t('듀크', 'Duke')}</button></div>
   </div>
   <div id="mq-metrics" class="md-pair"></div>
   <p id="mq-verdict"></p>
   <p>${t('듀크에서 개인 보정의 평균 절대오차는 마지막 값 유지보다 1.15 mg/dL 작았습니다. 차이의 95% 구간은 −2.33에서 +0.26이어서 개선을 확정하기 어렵습니다.', 'In Duke, local MAE was 1.15 mg/dL below holding the last value. The 95% interval for the difference (−2.33 to +0.26) includes zero.')}</p>
   <div id="mq-boundary"><b>${t('센서와 손끝 혈당은 다릅니다', 'CGM and fingerstick results differ')}</b>
    <p>${t(`상하이 제1형 당뇨군 ${A.device.people}명의 ${A.device.checks}개 기록에서 마지막 값 유지와 비교한 개인 보정 오차입니다.`, `Local minus hold MAE on ${A.device.checks} paired rows from ${A.device.people} people with type 1 diabetes in Shanghai.`)}</p>
    <div><span>${t('센서', 'CGM')} <b>${number(A.device.sensor, 2)}</b></span><span>${t('손끝', 'Fingerstick')} <b>${number(A.device.meter, 2)}</b></span><small>mg/dL</small></div>
    <p>${t('센서에 대한 오차가 줄어도 손끝 혈당에 대한 오차는 커졌습니다. 두 기기의 측정 시각은 다를 수 있습니다. 건강 판단에 사용하지 마세요.', 'Error fell against CGM and rose against fingerstick readings. Measurement times may differ. Do not use for medical decisions.')}</p>
   </div>
  </div>
  <div class="mu-row mu-export">${S.WorldView.research(t, 'mealNext')}<button id="mq-csv" type="button" disabled>${icon('cloud', 14)}${t('갱신 CSV', 'Rolling CSV')}</button></div>
  <details id="mq-explain"><summary>${t('필요한 기록과 학습 방법', 'Data and training')}${icon('down', 14)}</summary>
    <p>${t('개인 보정은 60분에 직전 하루의 기록으로 세 개의 계수를 한 번 학습합니다. 브르노 58명의 578끼에서 학습한 계수를 출발점으로 씁니다.', 'The local fit adapts three coefficients once at 60 min using the preceding day. Its starting point was trained on 578 Brno meals in 58 people.')}</p>
    <p>${t('식전 하루의 15분 구간 95개 중 76개 이상이 필요합니다. 네 구간이 연속된 묶음이 32개 이상이어야 합니다. 45분 값은 (40, 45]분의 마지막 기록입니다. 비어 있으면 직접 넣을 수 있습니다.', 'Supply 76 of 95 earlier quarter hours, with at least 32 complete runs of four. The +45 input uses the last reading in (40, 45] min. You can fill it in if missing.')}</p>
    <p>${t('마지막 값 유지는 방금 관측한 값, 직전 추세 ½는 이전 변화량의 절반을 더한 값입니다. 90% 구간은 각 시점에 따로 적용합니다. 네 점을 함께 덮는 구간과 다릅니다.', 'Hold repeats the latest reading. Half-trend adds half of the previous change. The 90% band is for one forecast at a time. Joint coverage of all four is a separate measure.')}</p>
    <p>${t('기록과 개인 계수는 이 탭에서만 계산합니다. CSV에는 입력에서 파생된 예측값이 담깁니다. 혈액·장기·소변의 모의값에는 영향을 주지 않습니다.', 'Readings and local coefficients stay in this tab. CSV forecasts reflect your inputs. They do not change simulated blood, organs or urine.')}</p>
    <button type="button" id="mq-weights">${icon('cloud', 14)}${t('공통 계수 받기', 'Download common fit')}</button>
  </details>
 </div>`;
  }
  function metrics(t, site, first, second, slot) {
    const stats = A.scores[site];
    const card = (k) => {
      const v = stats.methods[k];
      return `<div><b>${name(t, k)}</b><strong>${v.mae.toFixed(2)} <small>mg/dL</small></strong>
    <span>+${A.model.issues[slot] + 15}${t('분 오차', ' min MAE')} ${v.point_mae[slot].toFixed(2)}</span>
    <span>${t('포함률', 'Coverage')} ${(v.coverage * 100).toFixed(1)}%</span>
    <span>${t('평균 폭', 'Width')} ${v.width.toFixed(1)}</span></div>`;
    };
    const label =
      site === 'duke' ? t('외부 검증', 'External test') : t('참여자 교차 검증', 'Held-out people');
    return {
      cards: card(first) + card(second),
      note:
        label +
        ' · ' +
        t(
          `${stats.people}명 ${stats.meals}끼 · 각 사람에 같은 비중을 둔 평균 절대오차입니다.`,
          `${stats.people} people, ${stats.meals} meals · MAE with equal weight per person.`,
        ),
    };
  }
  function terms(t, key, point) {
    const texts = [
      t('직전 15분', 'Last 15 min'),
      t('그 전 15분', '15 min before'),
      t('평소와 차이', 'Prior level gap'),
    ];
    const max = Math.max(1, ...point.parts.map(Math.abs));
    return `<b>${name(t, key)} · +${point.from} → +${point.at}${t('분', ' min')} · mg/dL</b>${point.parts.map((v, i) => `<div><span>${texts[i]}</span><i><em style="left:${50 + (Math.min(0, v) * 49) / max}%;width:${(Math.abs(v) * 49) / max}%;background:${v < 0 ? '#ffb48d' : '#6ce1d2'}"></em></i><strong>${number(v, 2)}</strong></div>`).join('')}
 <p>${t('식전 대비', 'From baseline')} ${number(point.origin)} → ${number(point.center)} · ${t('다음 15분', 'Next 15 min')} ${number(point.change, 2)}</p>`;
  }
  function chart(age, series, control, start, truth, bands) {
    const points = series.filter(Boolean),
      others = control.filter(Boolean);
    const values = [
      0,
      start,
      ...truth.filter(Number.isFinite),
      ...others.map((p) => p.center),
      ...points.flatMap((p) =>
        bands && p.half !== null ? [p.center - p.half, p.center + p.half] : [p.center],
      ),
    ];
    const low = 5 * Math.floor((Math.min(...values) - 3) / 5),
      high = 5 * Math.ceil((Math.max(...values) + 3) / 5);
    const x = (t) => 46 + 5.8 * (t - 60),
      y = (v) => 12 + (127 * (high - v)) / (high - low);
    const ticks = [60, 75, 90, 105, 120];
    const labels = y(0) > 27 && y(0) < 124 ? [high, 0, low] : [high, low];
    const current = Math.min(120, 60 + 15 * Math.floor((age - 60) / 15));
    const tickColor = (at) => (at <= age ? '#d4e1ee' : at === current + 15 ? '#8ff0df' : '#8197ab');
    function links(list, k, dash) {
      return list
        .map(
          (p) =>
            `<path d="M${x(p.from)} ${y(p.origin)} L${x(p.at)} ${y(p.center)}" stroke="${k}" stroke-dasharray="${dash}" stroke-width="2.3"/>`,
        )
        .join('');
    }
    return `<rect x="46" y="12" width="${x(age) - 46}" height="127" fill="#13364c"/>
  ${current < 120 ? `<rect x="${x(current)}" y="12" width="87" height="127" fill="#133133" opacity=".73"/>` : ''}
  <path d="M46 12H394M46 139H394 ${ticks.map((t) => 'M' + x(t) + ' 12V139').join('')}" stroke="#324d61"/>
  <path d="M46 ${y(0)}H394" stroke="#667e90" stroke-dasharray="3 4"/>
  <g fill="#c3d6e7" font-size="13">
   ${labels.map((n) => `<text x="36" y="${y(n)}" dy="4" text-anchor="end">${n}</text>`).join('')}
   ${ticks.map((t) => `<text x="${x(t)}" y="162" text-anchor="middle" fill="${tickColor(t)}">+${t}</text>`).join('')}
  </g>
  <path d="M${x(age)} 6V145" stroke="#d6e5ee" stroke-width="1.25"/>
  ${
    bands
      ? points
          .filter((p) => p.half !== null)
          .map(
            (p) =>
              `<rect x="${x(p.at) - 6}" y="${y(p.center + p.half)}" width="12" height="${y(p.center - p.half) - y(p.center + p.half)}" fill="#d1a7fe3d" stroke="#bc9dda" rx="5"/>`,
          )
          .join('')
      : ''
  }
  <g class="mq-first">${links(points, '#d6b3ff', 'none')}</g>
  <g class="mq-second">${links(others, '#8ccfff', '5 4')}</g>
  ${others.map((p) => `<rect x="${x(p.at) - 4.7}" y="${y(p.center) - 4.7}" width="9.4" height="9.4" fill="#8ccfff" stroke="#0d1728"/>`).join('')}
  ${points.map((p) => `<circle cx="${x(p.at)}" cy="${y(p.center)}" r="6" fill="none" stroke="#d6b3ff" stroke-width="2.2"/>`).join('')}
  <circle cx="46" cy="${y(start)}" r="4.2" fill="#ffd486"/>
  <g class="mp-observed" fill="#ffcf79" stroke="#22170b">
    ${truth.map((v, i) => (Number.isFinite(v) ? `<path d="M${x(ticks[i + 1])} ${y(v) - 5}l5 5-5 5-5-5Z"/>` : '')).join('')}
  </g>`;
  }
  S.MealNextView = Object.freeze({ modes, pickers, study, inspector, terms, metrics, name, chart });
})(globalThis.HWMStudio);
