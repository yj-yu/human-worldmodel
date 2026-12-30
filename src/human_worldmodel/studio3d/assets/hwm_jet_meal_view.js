/* One locked specimen above a moving day. All labels on the left
 * follow the clock. Only an explicit choice can change the target. */
(function (S) {
  'use strict';
  function markup(l) {
    const { t } = l,
      { btn, opt, stage } = S.JetMarkup;
    const journey = S.JetJourneyView.markup(l);
    const focus = S.JetFocus.markup(l);
    const dwell = S.JetDwellView.markup(l);
    const button = (key, label, title = label) =>
      btn('m-' + key, label, 'title="' + title + '" aria-label="' + title + '"');
    const help = t(
      '좌우 방향키로 한 묶음씩 이동합니다. Enter로 분출까지 따라갑니다.',
      'Arrow keys select a parcel. Enter follows it to its peak.',
    );
    const menu = (key, title, values) =>
      `<select id="jt-m-${key}" aria-label="${title}" title="${title}">${values.map(([k, a, b]) => opt(k, t(a, b))).join('')}</select>`;
    const line = (key, label) => `<div class="jt-ref"><span>${label}</span><b id="jt-m-${key}"></b></div>`;
    const range = (key, a, b) =>
      `<label class="jm-scale"><span>${t(a, b)}</span><input type="range" min="0" max="100" step="1" id="jt-m-${key}"><output for="jt-m-${key}" id="jt-m-${key}-v"></output></label>`;
    const body = t('전신', 'Body'),
      zoom = t('확대', 'Detail');
    return `
 <div class="jm-work">
  ${focus.head}
  <div class="jt-line jm-tools">
   <div class="jt-line jm-switch">${button('main', body)}${button('detail', zoom)}</div>
   ${menu('system', t('전신 레이어', 'Body layer'), [
     ['state', '전신 · 종합', 'Full body'],
     ['digest', '소화', 'Digestion'],
     ['circulation', '혈액 순환', 'Circulation'],
     ['tract', '비뇨계', 'Urinary tract'],
     ['muscle', '근육', 'Muscles'],
     ['skeleton', '골격', 'Skeleton'],
   ])}
   ${menu('mode', t('확대 영역', 'Detailed view'), [
     ['auto', '자동 확대', 'Auto focus'],
     ['whole', '두 요관', 'Both ureters'],
     ['kidney', '콩팥', 'Kidneys'],
     ['tube', '요관 단면', 'Ureter section'],
     ['outlet', '방광 안', 'Bladder'],
   ])}
   ${journey.button}
   ${dwell.button}
   ${button('map', '<span class="jo-label">'+t('유입 지도','Entry map')+'</span><span class="jo-short">'+t('지도','Map')+'</span>', t('혈중 유입과 요관 분출 시각 비교', 'Compare blood entry and jet peak times'))}
   ${btn('q-open',t('3D 비교','Pair 3D'), 'class="jo-only" aria-pressed="false" title="'+t('두 방광을 같은 시점에서 비교','Compare both bladder sections at the same scale')+'"')}
   ${button('cues','<span class="jo-label">'+t('표식','Marks')+'</span><svg width="16" height="16" viewBox="0 0 20 20" class="jo-short" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="5" cy="14" r="3"/><path d="m7 12 7-7H19M12 9H19"/></svg>', t('경로와 수치 표시', 'Show paths and values'))}
   ${button('results', '↓', t('고정한 검체와 식사 구간 보기', 'View pinned target and meal intervals'))}
   <span class="jt-advance"></span><span id="jt-m-now"></span>
  </div>
  <div id="jt-m-pair">${stage(2, t, t('식사 뒤 전신 상태', 'Whole body after a meal'))}${stage(3, t, t('표식이 든 소변의 이동', 'Transport of the labelled fraction'))}${S.JetMap.plane(l)}${S.JetTwin.stages(l)}${journey.ledger}${focus.stage}</div>
  ${focus.actions}
  ${journey.chart}
  <div class="jm-cook" id="jt-m-cook" hidden>
   <label for="jt-m-draft">${t('무엇을 언제 먹었나요?', 'What did you eat, and when?')}</label>
   <div class="jt-line"><input type="text" id="jt-m-draft" autocomplete="off" maxlength="${S.ScenarioPrompt.MAX_LENGTH - 24}">${button('run', t('일정에 추가', 'Add to day'))}</div>
   <small>${t('예시 문장을 고쳐서 식사나 운동, 배뇨 시점을 함께 입력하세요.', 'Edit the example to combine meals, exercise and voids.')}</small>
  </div>
  <div class="jm-bars" id="jt-m-bars-box">
   <div class="jt-line jm-actions">
    ${button('best', t('가장 큰 기여', 'Largest'), t('이 검체에 표식이 가장 많이 남은 묶음', 'Parcel contributing the most marked mass'))}
    <strong id="jt-m-sel"></strong><span class="jt-advance"></span>
    ${button('prev', '‹', t('검체에 기여한 이전 묶음', 'Previous contribution'))}
    ${button('next', '›', t('검체에 기여한 다음 묶음', 'Next contribution'))}
    ${btn('m-replay', t('따라가기', 'Follow'))}
   </div>
   <div id="jt-m-bars" tabindex="0" role="slider" aria-valuemin="1" aria-label="${t('도착 시각별 표식 기여량', 'Contributions by arrival time')}" aria-description="${help}">
    <canvas id="jt-m-hist"></canvas></div>
   <div class="jt-line jm-pin">
    ${menu('pick', t('고정할 검체나 방광 시점', 'Specimen or bladder time to pin'), [])}
    ${button('pin', t('현재 고정', 'Pin now'), t('현재 시각의 검체 또는 방광을 기준으로 고정', 'Pin the specimen or bladder at this time'))}
    ${button('back', t('복귀', 'Return'), t('고정한 검체 시각으로 이동', 'Seek to the pinned time'))}
    <span class="jt-advance"></span><small id="jt-m-sub"></small>
   </div>
  </div>
 </div>
 <div class="jt-info jm-info">
  ${dwell.card}
  ${S.JetMap.cards(l)}
  <section class="jt-block" id="jt-m-empty" hidden><strong>${t('표식이 없습니다', 'No meal mark')}</strong>
   <p id="jt-m-hint"></p>${button('compose', t('상황 입력으로', 'Back to prompt'))}
  </section>
  <section class="jt-summary" id="jt-m-card">
   <div class="jt-line"><b id="jt-m-tick"></b><span class="jt-advance"></span><small id="jt-m-ml"></small>${button('up', '3D ↑', t('전신과 요관으로 복귀', 'Return to body and ureter views'))}</div>
   <div class="jm-figure"><strong id="jt-m-share"></strong><span>${t('포도당 중 선택한 식사 몫', 'of glucose from selection')}</span></div>
   <div class="jm-dose" aria-hidden="true"><i id="jt-m-band"></i><b id="jt-m-marker"></b></div>
   ${line('mass', t('표식 / 총 포도당', 'Marked / total'))}
   ${line('sugar', t('전체 농도', 'Total concentration'))}
   ${line('recovery', t('표식 섭취량 대비', 'Of marked intake'))}
   ${line('intake', t('이때까지 먹은 표식', 'Marked intake to pin'))}
   <small id="jt-m-interval"></small>
   <p class="jt-caution" id="jt-m-warning"></p>
   ${btn('b-open', t('두 몸으로 식사량 비교', 'Compare meal sizes in 3D'))}
  </section>
  <section class="jt-block" id="jt-m-mark">
   <div class="jt-line"><b>${t('표식 붙이기', 'Mark a meal')}</b>
   <span class="jt-advance"></span>${button('start', t('섭취 시점', 'Intake time'))}</div>
   ${menu('meal', t('추적할 식사', 'Meal to trace'), [])}
   <div id="jt-m-piece">
    <div id="jt-m-cuts"></div>
    ${range('from', '시작', 'From')}${range('to', '끝', 'To')}
    <small id="jt-m-size"></small>
   </div>
   <label class="jt-line jm-mix">${t('가정한 교환량', 'Assumed exchange')}
   <span class="jt-advance"></span><output id="jt-m-r-v" for="jt-m-r"></output>
   <input type="range" id="jt-m-r" min="0" max="5" step="0.1" value="0"></label>
   <p>${t('혈중에 표식 없는 포도당을 더하고 같은 양을 빼 봅니다. 혈당과 요당 총량이 같아도 계산한 출처는 달라질 수 있습니다.', 'Add unmarked glucose to the blood and remove an equal amount. The calculated origin can change while blood and urine totals stay fixed.')}</p>
  </section>
  <section class="jt-block" id="jt-m-stats">
   <div class="jt-line"><b>${t('몸에 남은 표식', 'Live mark')}</b><span class="jt-advance"></span><small id="jt-m-at"></small></div>
   ${[
     ['consumed', '누적 섭취', 'Intake'],
     ['stomach', '위', 'Stomach'],
     ['intestine', '소장', 'Small bowel'],
     ['first', '첫 통과 중 전신에 미도달', 'First pass'],
     ['blood', '혈중', 'Circulating'],
     ['other', '기타 경로로 나감', 'Other exits'],
     ['held', '콩팥 지연', 'Renal delay'],
     ['waiting', '요관 입구 대기', 'Waiting'],
     ['pipe', '요관 안', 'In ureters'],
     ['stored', '방광', 'In bladder'],
     ['removed', '이미 배출', 'Voided'],
     ['balance', '질량 수지 잔차', 'Balance error'],
   ]
     .map(([id, a, b]) => line('live-' + id, t(a, b)))
     .join('')}
  </section>
  <section class="jt-block" id="jt-m-contribution">
   <b>${t('선택한 분출', 'Selected jet')}</b>
   ${line('formed', t('생성 시각', 'Production'))}
   ${line('jet', t('분출 정점', 'Peak'))}
   ${line('kept', t('남은 비율', 'Retained'))}
   ${line('weight', t('남은 포도당', 'Glucose retained'))}
   ${line('part', t('그중 표식', 'Of which marked'))}
   <p>${t('막대 높이는 각 분출에서 고정한 검체나 방광에 도달해 남은 표식량입니다. 도착 도중 채취한 양과 앞선 배뇨도 반영합니다.', 'Each bar shows the marked mass retained from one jet at the pinned time. Partial arrivals and earlier withdrawals count.')}</p>
  </section>
  <section class="jt-block jt-foot">
   <div class="jt-line" id="jt-m-download">
    ${button('png', t('그림 PNG', 'PNG'))}
    ${button('pulses', t('기여 CSV', 'Jets CSV'))}
    ${button('bounds', t('범위 CSV', 'Bounds CSV'))}
   </div>
   <p>${t('금색이 짙을수록 표식 비중이 큽니다. 소화·혈류의 빛은 이동 방향을, 요관의 점은 실제 모형 속 묶음의 위치를 가리킵니다.', 'Gold indicates the marked fraction. Sparks indicate direction in the gut and blood. Dots on the ureters follow modelled parcel positions.')}</p>
   <p>${t('전신은 지금 시각을 따라갑니다. 한 번 고정한 검체는 시간을 되감아도 바뀌지 않습니다.', 'The body follows the clock. Rewinding leaves the pinned sample in place.')}</p>
   <p>${t('가상 실험입니다. 개인의 혈당이나 요당을 예측할 수 없습니다.', 'Simulation only. This cannot predict personal blood or urine glucose.')}</p>
   <details><summary>${t('계산과 표시 방법', 'How to read this view')}</summary>
    <p>${t('두 요관의 분출을 반영하면 같은 시각에도 기본 전신 모형과 검체의 양이 조금 달라질 수 있습니다.', 'Timing arrivals as individual jets can slightly change the sample totals compared with the world clock.')}</p>
    <p>${t('표식은 식사의 소화 가능한 탄수화물을 구분하는 가상 표지입니다. 섭취 구간은 시간에 비례해 나눕니다. 수치는 포도당 환산 질량입니다.', 'A virtual mark identifies the digestible carbohydrate in the selected meal. Intervals divide a paced meal by time. Amounts are glucose equivalents.')}</p>
    <p>${t('흰 눈금은 잘 섞인다고 가정한 값입니다. 금색 띠는 흐름과 질량을 보존하는 다른 배분의 범위입니다. 신뢰구간이 아닙니다.', 'The white tick assumes full mixing. The gold band spans allocations conserving flow and mass. It is not a confidence interval.')}</p>
    <p>${t('드래그로 회전, Shift를 누르면 이동, 휠이나 두 손가락으로 확대하세요. 표식 옆 장기를 누르면 관련 레이어를 볼 수 있습니다.', 'Drag to rotate, Shift to pan, wheel or pinch to zoom. Tap a labelled organ to switch layers.')}</p>
    <small>BodyParts3D 4.0 © DBCLS · ${t('재구성', 'Adapted')} · CC BY 4.0 · creativecommons.org/licenses/by/4.0/</small>
   </details>
  </section>
 </div>`;
  }
  S.JetMealView = Object.freeze({ markup });
})(globalThis.HWMStudio);
