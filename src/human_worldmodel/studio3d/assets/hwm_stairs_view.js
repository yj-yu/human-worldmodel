/* Korean and English controls for a short traverse, the entire
 * exposure and the separately identified crossover comparison. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    C = S.StairsRun,
    D = S.Dynamics,
    M = S.MealStairsData,
    A = S.StairsData;
  const { num, signed } = S.StairsPlot;
  const { icon } = V;
  const btn = (id, name, content = name, extra = '') =>
    `<button type="button" id="ys-${id}" aria-label="${name}" title="${name}" ${extra}>${content}</button>`;
  const glyph = (id, name, key, extra) => btn(id, name, icon(key, 17), extra);
  const group = (kind, names) =>
    Object.entries(names)
      .map(([key, name]) => `<button type="button" data-st-${kind}="${key}">${name}</button>`)
      .join('');
  const menu = (id, name, items) =>
    `<select id="ys-${id}" aria-label="${name}" title="${name}">${Object.entries(items)
      .map(([k, x]) => `<option value="${k}">${x}</option>`)
      .join('')}</select>`;
  const range = (id, name, min, max, step = 1) =>
    `<input type="range" id="ys-${id}" aria-label="${name}" min="${min}" max="${max}" step="${step}">`;
  function words({ t, stairWay }) {
    return {
      tabs: {
        motion: t('움직임', 'Motion'),
        body: t('몸의 반응', 'Response'),
        meal: t('식후 실험', 'Meal trial'),
        study: t('검증', 'Evidence'),
      },
      layers: {
        body: t('전신', 'Body'),
        feet: t('발 디딤', 'Feet'),
        knee: t('무릎', 'Knee'),
        muscle: t('근육', 'Muscle'),
        vessels: t('혈관', 'Vessels'),
        chest: t('심폐', 'Chest'),
      },
      skins: {
        kit: t('운동복', 'Kit'),
        state: t('투시', 'Layered'),
        skeleton: t('골격', 'Skeleton'),
        muscle: t('근육', 'Muscle'),
        circulation: t('혈관', 'Vessels'),
        digest: t('소화기', 'Digestion'),
      },
      ways: { up: stairWay('up'), down: stairWay('down'), both: stairWay('both') },
      modes: { flight: t('네 단 보기', 'Four risers'), loop: t('전체 운동', 'Full bout') },
      unit: { glucose: 'mg/dL', insulin: 'µIU/mL' },
      organ: { glucose: t('포도당', 'Glucose'), insulin: t('인슐린', 'Insulin') },
      base: { seated: t('앉기 대비', 'vs sitting'), fast: t('공복 대비', 'vs fasting') },
      joints: { Knee: t('무릎', 'Knee'), Hip: t('엉덩관절', 'Hip'), Ankle: t('발목', 'Ankle') },
      soil: t('양발의 지지 구간과 무릎 각도', 'Knee angle and foot support'),
      how: t(
        '시선 회전은 드래그와 방향키, 확대와 축소는 +와 −, 시점 복원은 0',
        'Drag or use arrows to turn. Zoom with plus and minus. Reset with 0.',
      ),
      steps: t('걸음/분', 'steps/min'),
      minutes: t('분', 'min'),
      signals: t('계단이 있는 일정과 없는 일정', 'Schedules with and without this stair bout'),
    };
  }
  function scene(t, c) {
    return `<section class="ys-view">
  <nav class="ys-views" aria-label="${t('3D 신체 레이어', '3D body layers')}">${group('layer', c.layers)}</nav>
  <div id="ys-stage" tabindex="0" role="group" aria-label="${c.how}">
    <div id="ys-mesh" aria-hidden="true"></div><div id="ys-sac" aria-hidden="true" hidden></div>
    <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
    <div id="ys-read"><span id="ys-badge"></span><strong id="ys-headline"></strong></div>
    <div id="ys-tools">${menu('skin', t('전신 레이어', 'Body layer'), c.skins)}
      ${glyph('labels', t('표지', 'Labels'), 'pin', 'aria-pressed="true"')}
      ${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}${glyph('reset', t('시점 복원', 'Reset view'), 'reset')}</div>
    ${[1, 2].map((i) => `<button type="button" id="ys-pin${i}" class="ys-pin" hidden><span></span><b></b></button>`).join('')}
    <span id="ys-scale" hidden></span>
    <div id="ys-pick" role="status" hidden></div>
  </div>
  <div class="ys-bottom">
   <div class="ys-between st-options">
     <div class="ys-row">${group('mode', c.modes)}</div>
     <div class="ys-row" id="ys-tools-extra">
      ${btn('rails', t('난간', 'Rail'), undefined, 'aria-pressed="true"')}
      ${btn('arc', t('각도선', 'Angle'), undefined, 'aria-pressed="true" hidden')}
      <label id="ys-alpha" hidden><span></span>${range('opacity', t('레이어 불투명도', 'Layer opacity'), 6, 100)}</label>
      <span id="ys-chest" hidden></span>
     </div>
   </div>
   <div class="ys-between ys-caption"><span id="ys-hint"></span><span id="ys-effort"></span></div>
   <div id="ys-live">
     <div><span>${t('심박수', 'Pulse')}</span><b id="ys-pulse"></b></div>
     <div><span>${t('호흡수', 'Breathing')}</span><b id="ys-air"></b></div>
     <div><span>VO₂ <small>mL/kg/min</small></span><b id="ys-o2"></b></div>
     <div><span>${t('누적 걸음', 'Steps')}</span><b id="ys-total"></b></div>
   </div>
   <div class="ys-player">
     ${glyph('play', t('재생', 'Play'), 'play', 'aria-pressed="false"')}
     <div class="ys-clock">${range('time', t('동작 위치, 초', 'Motion time in seconds'), 0, 3, 0.001)}<span id="ys-ticks"></span></div>
     <output id="ys-seconds" for="ys-time"></output>
     ${menu('speed', t('재생 속도', 'Playback rate'), { '.25': '¼×', '.5': '½×', '1.0': '1×', '2.0': '2×', '5.0': '5×' })}
   </div>
  </div>
 </section>`;
  }
  function field(id, name, unit, min, max) {
    return `<label class="st-setting" for="ys-${id}"><span>${name}</span>
 <span><input type="number" id="ys-${id}" step="1" min="${min}" max="${max}" required aria-label="${name} (${unit})">${unit}</span></label>${range(id + '-slide', name + ' · ' + unit, min, max)}`;
  }
  function controls({ t }, c) {
    return `<section class="ys-section" id="ys-settings">
   <div class="ys-between"><h3>${t('계단 설정', 'Stair settings')}</h3>
    ${menu('load', t('시뮬레이션 기준', 'Scenario source'), { single: t('계단만', 'Stairs only'), day: t('현재 일정', 'Current day') })}</div>
   <div class="ys-row st-ways" aria-label="${t('진행 방향', 'Travel direction')}">${group('way', c.ways)}</div>
   <div class="st-settings">
    <div>${field('height', t('한 단 높이', 'Riser'), 'mm', D.stairRise.min, D.stairRise.max)}</div>
    <div>${field('rate', t('걸음 빈도', 'Cadence'), c.steps, D.events.stairs.min, D.events.stairs.max)}</div>
    <div>${field('length', t('시간', 'Duration'), c.minutes, 1, D.maxDuration('stairs'))}</div>
   </div>
   <div class="ys-between st-heights"><span>${t('실측 높이', 'Measured heights')} · mm</span><div class="ys-row">${group('size', Object.fromEntries(S.StairsRig.sizes.map((x) => [x, x])))}</div></div>
   <div id="ys-event" class="ys-between" hidden><label for="ys-which">${t('편집할 구간', 'Bout to edit')}</label>${menu('which', t('계단 구간 선택', 'Choose a bout'), {})}
    <label for="ys-offset">${t('시작 후', 'Start after')} <input id="ys-offset" type="number" min="0" max="1439" step="1" required> ${c.minutes}</label>
   </div>
   <p id="ys-proxy" class="ys-small"></p>
   <div id="ys-halves" class="ys-row" hidden>${group('half', { up: t('전반 오르기', 'First half up'), down: t('후반 내려가기', 'Second half down') })}</div>
 </section>`;
  }
  function angles(t, c) {
    return `<section class="ys-section" id="ys-angles">
   <div class="ys-between"><h3>${t('무릎 굽힘', 'Knee flexion')}</h3>
   ${btn('target', t('오른쪽 실측 기준', 'Right reference'), '<i></i>' + t('오른쪽 실측 기준', 'Right reference'), 'aria-pressed="true"')}</div>
   <div class="st-legs">${['r', 'l']
     .map(
       (id, i) => `<div class="st-leg">
     <div><span>${i ? t('왼쪽', 'Left') : t('오른쪽', 'Right')}</span><span id="ys-${id}-support"></span></div>
     <div><strong id="ys-${id}-angle"></strong><span id="ys-${id}-ref"></span></div>
   </div>`,
     )
     .join('')}</div>
   <svg class="st-chart" id="ys-knees" role="img" aria-label="${c.soil}"></svg>
   <div class="ys-between st-walk">
     <div class="ys-row">${btn('previous', t('이전 디딤', 'Previous step'), icon('back', 14) + t('이전', 'Back'))}${btn('next', t('다음 디딤', 'Next step'), t('다음', 'Next') + icon('right', 14))}</div>
     <span id="ys-cap"></span>
   </div>
   <p class="ys-small">${t('곡선을 눌러 움직임을 살펴보세요. 실선은 3D 자세, 점선은 오른 무릎의 집단 기준, 아래 막대는 양발의 지지 구간입니다.', 'Select a time on the plot. Solid lines follow the 3D pose. Dashes show the group reference for the right knee. The strips show foot support.')}</p>
 </section>`;
  }
  function response({ t, name }, c) {
    const sig = Object.fromEntries(C.metrics.map((k) => [k, name(k)]));
    return `<section class="ys-section" id="ys-response" hidden>
 <div class="ys-between"><h3>${t('같은 하루에서 비교', 'Same-day comparison')}</h3>${menu('metric', t('변화 지표', 'Signal'), sig)}</div>
 <div class="st-legs st-signals">
  <div class="st-leg"><div><span>${t('계단 포함', 'With stairs')}</span><span id="ys-unit"></span></div><strong id="ys-with"></strong></div>
  <div class="st-leg"><div><span>${t('해당 구간 제외', 'Omit this bout')}</span><span id="ys-unit-b"></span></div><strong id="ys-without"></strong></div>
 </div>
 <svg class="st-chart" id="ys-series" role="img" aria-label="${c.signals}"></svg>
 <div class="ys-between"><span id="ys-at"></span><b id="ys-change"></b></div>
 <div class="ys-row st-scrub">${range('sample', t('전신을 읽을 시점, 분', 'Day sample in minutes'), 0, 1)}${btn('end', t('종료 시점', 'Bout end'))}</div>
 <p class="ys-small st-warn" id="ys-outside" hidden>${t('운동 구간 밖입니다. 3D와 그 아래 수치는 마지막으로 본 운동 시점에 멈춰 있습니다.', 'Outside this bout. The 3D view and its readings stay at the last exercise instant.')}</p>
 <p class="ys-small">${t('음영은 계단 구간입니다. 3D 재생 중에는 가장 가까운 1분 단위 값을 표시합니다.', 'Shading marks the stair bout. The chart follows the nearest minute during playback.')}</p>
 </section>
 <section class="ys-section" id="ys-cost" hidden>
  <div class="ys-between"><h3>${t('몸에 걸리는 부하', 'Work and heat')}</h3><span id="ys-mass"></span></div>
  <div class="st-grid">
    ${Object.entries({
      riseTotal: t('오른 높이', 'Height climbed'),
      dropTotal: t('내려온 높이', 'Height descended'),
      demand: t('산소 요구량', 'Oxygen demand'),
      power: t('중력에 한 일률', 'Power against gravity'),
      metabolic: t('대사율', 'Metabolic rate'),
      heat: t('열 발생률', 'Heat production'),
    })
      .map(([id, k]) => `<div><span>${k}</span><b id="ys-${id}"></b></div>`)
      .join('')}
  </div>
  <p id="ys-capacity"></p><p class="ys-small">${t('높이는 계획한 속도 기준입니다. 내려갈 때는 중력이 몸을 움직여 흡수하는 에너지가 더해집니다. 왕복은 양방향의 평균 부하를 씁니다.', 'Height uses the requested pace. During descent, work absorbed from gravity adds heat. A round trip averages the two workloads.')}</p>
 </section>`;
  }
  function meal(t, c) {
    return `<section class="ys-section" id="ys-trial" hidden>
   <div class="ys-between"><h3>${t('식사를 마치고 30분 뒤', '30 minutes after finishing')}</h3><span class="ys-kicker">650 kcal · n = 31</span></div>
   <p>${t('아침을 먹고 계단을 왕복한 날과 앉아 있던 날을 비교한 교차 실험입니다. 각 운동은 채혈 2분 전에 끝났습니다.', 'Crossover study of a breakfast followed by stair exercise or sitting. Each bout ended two minutes before the blood draw.')}</p>
   <div class="ys-between st-compare"><div class="ys-row">${group('chem', c.organ)}</div><div class="ys-row">${group('base', c.base)}</div></div>
   <div class="ys-row st-dose">${group('dose', Object.fromEntries(C.doses.slice(1).map((d) => [d, d + ' ' + c.minutes])))}</div>
   <div class="st-legs st-study">
    <div class="st-leg"><div><span id="ys-source"></span><span id="ys-study-unit"></span></div><strong id="ys-observed"></strong></div>
    <div class="st-leg"><div><span>${t('고정한 예측', 'Frozen forecast')}</span><span id="ys-model-unit"></span></div><strong id="ys-forecast"></strong></div>
   </div>
   <svg class="st-chart" id="ys-published" role="img" aria-label="${t('네 조건에서 관찰한 차이와 모델 예측', 'Observed and forecast changes in four conditions')}"></svg>
   <div class="ys-between"><span id="ys-study-basis"></span><b id="ys-study-error"></b></div>
   <p class="st-warn" id="ys-study-note"></p>
   <p id="ys-study-detail" class="ys-small"></p>
   <details><summary>${t('출처와 가정', 'Source and assumptions')}</summary>
    <p>Moore et al. (2024) · ${M.source} · CC BY 4.0</p>
    <p>${t('논문 수치를 확인하기 전에 예측과 판정 기준을 저장했습니다. 제목으로 결과의 방향은 알고 있었습니다. 앉기 대비는 논문 본문, 공복 대비는 그림에서 읽은 근삿값입니다. 범위는 그림 판독 오차이며 개인 분포가 아닙니다.', 'The forecasts and criteria were saved before reading numerical outcomes. The title revealed direction. Contrasts with sitting use printed values. Fasting changes are estimates from the figures. Their ranges describe reading precision only.')}</p>
    <p>${t('15분 식사와 GI 65를 가정했습니다. 탄수화물 53%, 지방 33%, 단백질 14%입니다. 평균 나이 23.7세, 69.6 kg, 170.7 cm를 한 사람으로 근사했습니다. 계단 높이 150 mm, 분당 100걸음으로 계산했습니다.', 'Assumed 15 minutes to eat and GI 65. Energy shares were 53% carbohydrate, 33% fat and 14% protein. One profile represents the means of 23.7 years, 69.6 kg and 170.7 cm. We used a 150 mm rise and 100 steps/min.')}</p>
    <p>${t('고정한 계산식', 'Frozen calculations')} · ${M.plan.slice(0, 12)}</p>
   </details>
   ${btn('trial-file', t('논문과 예측 CSV', 'Study and forecasts CSV'), icon('cloud', 15) + t('실험 대조 CSV', 'Study comparison CSV'))}
  </section>`;
  }
  function table(headers, values) {
    return `<table><thead><tr>${headers.map((v) => `<th>${v}</th>`).join('')}</tr></thead><tbody>${values.map((r) => `<tr>${r.map((v, i) => (i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function evidence(t, c) {
    const p = A.patella;
    return `<section class="ys-section" id="ys-evidence" hidden>
  <h3>${t('내려가기를 따로 학습하면?', 'Can descent be learned separately?')}</h3>
  <p>${t('참가자 한 명과 중간 높이 두 개를 매번 학습에서 뺐습니다. 양 끝 높이의 내려가기 곡선을 보간해, 오르기를 거꾸로 재생하고 박자를 맞춘 경우와 비교했습니다.', 'Each fold held out one participant and both middle heights. We interpolated the endpoint descents and compared them with reversed climbs aligned in time.')}</p>
  <div class="ys-between"><span class="ys-kicker">${t('관절각 평균 절대 오차', 'Mean absolute angle error')}</span>${menu('joint', t('검증할 관절', 'Joint to check'), c.joints)}</div>
  <div id="ys-validation"></div>
  <p id="ys-joint-delta"></p>
  <p class="ys-small">${t('10명, 전체 1,902보행 주기 중 미리 정한 중간 구간 101개의 내려가기를 평가했습니다. 화면의 동작에는 검증을 마친 뒤 전체 자료를 썼습니다. 상체와 손은 별도로 합성했습니다.', 'Ten participants, 1,902 strides overall. The test used 101 descents of the designated middle segment. Display poses use the full sample after evaluation. Arm, hand and trunk motion is illustrative.')}</p>
  <p>Reznick et al. (2021) · ${A.source}</p>
  <h3>${t('무릎뼈는 얼마나 회전할까?', 'How far does the kneecap turn?')}</h3>
  ${table(
    [t('무릎 굽힘', 'Knee'), t('측정 변화', 'Observed'), t('3D 자세', 'Atlas'), '65%'],
    p.knee.map((v, i) => [
      v + '°',
      num(p.change[i]) + '°',
      num(p.methods.blend.prediction[i]) + '°',
      num(p.methods.ct.prediction[i]) + '°',
    ]),
  )}
  <p>${t('별도 대조군 10명의 넙다리뼈 대비 회전을 0° 기준으로 읽었습니다. 30°, 60°, 90° 평균 절대 오차가 65% 규칙에서 20.05°, 기존 혼합식에서 7.94°여서 기존 식을 유지했습니다.', 'In a separate group of 10 controls, rotation relative to the femur was read from 0°. Mean absolute error at 30°, 60° and 90° was 20.05° for the 65% rule and 7.94° for the retained blend.')}</p>
  <p>Cai · 10.6084/m9.figshare.5302204.v1 · CC BY 4.0<br>Lin et al. (2019) · 10.1186/s12891-019-2456-9</p>
  <h3>${t('접촉과 해부 구조', 'Contact and anatomy')}</h3>
  <p>${t('양발과 계단을 22,416개 자세에서 확인했습니다. 접촉으로 표시한 구간에서 바닥과 신발 간 최대 간격은 1.93 mm입니다. 연속적인 충돌 방지, 관절 하중, 통증이나 혈류를 검증한 결과는 아닙니다.', 'We checked shoes and treads at 22,416 poses. Maximum gap during marked contact was 1.93 mm. These discrete checks cannot validate continuous clearance, joint load, pain or blood flow.')}</p>
  <p class="ys-small">BodyParts3D · The Database Center for Life Science · CC BY 4.0</p>
 </section>`;
  }
  function markup(l) {
    const { t } = l,
      c = words(l);
    return `<div id="ys-shell" class="stairs-lab">
 ${scene(t, c)}
 <section class="ys-side">
 <nav class="ys-nav" aria-label="${t('계단 설정과 결과', 'Stair settings and results')}">${group('tab', c.tabs)}</nav>
 <div class="ys-board">
 <p id="ys-alert" role="alert" hidden></p>
 ${controls(l, c)}${angles(t, c)}${response(l, c)}${meal(t, c)}${evidence(t, c)}
 <section class="ys-section" id="ys-run">
  <div class="ys-between"><h3 id="ys-run-title"></h3>${btn('apply', t('하루에서 비교', 'Compare in day'), icon('fork', 15) + t('하루에서 비교', 'Compare in day'), 'data-w="stairs-apply"')}</div>
  <p id="ys-run-note" class="ys-small"></p>
 </section>
 <div class="ys-foot"><div class="ys-row">
  ${btn('angles-file', t('관절각 CSV', 'Angles CSV'))}${btn('day-file', t('하루 비교 CSV', 'Daily CSV'))}
  ${S.WorldView.research(t, 'stairs')}
 </div><p>${t('연구용 시뮬레이션입니다. 개인의 혈당이나 심장 반응을 보장할 수 없습니다. 내보낸 파일에는 현재 설정과 시뮬레이션 수치가 포함됩니다.', 'Research simulation. Personal glucose and cardiac responses are uncertain. Exports include current settings and simulated values.')}</p></div>
 </div></section></div>`;
  }
  S.StairsView = Object.freeze({ words, markup, table });
})(globalThis.HWMStudio);
