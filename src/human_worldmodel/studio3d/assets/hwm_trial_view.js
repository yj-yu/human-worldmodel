/* Static strings only. No participant input is interpreted as markup. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    T = S.Trial;
  const id = (k) => 'vp-' + k;
  const btn = (k, label, attrs) => V.btn(id(k), label, attrs);
  const switcher = (key, items) => V.group(id(key), items);
  const select = (k, name, items) => V.select(id(k), name, items);
  const field = (k, text, unit = '', integer = false, limits = T.limits[k]) => {
    const [a, b] = limits;
    return `<label class="vp-input"><span>${text}${k === 'egfr' ? ' <small>(' + unit + ')</small>' : ''}</span><span><input id="xp-vp-${k}" type="number" min="${a}" max="${b}" step="${integer ? 1 : 'any'}" title="${a}–${b} ${unit}" inputmode="${integer ? 'numeric' : 'decimal'}" autocomplete="off" required><small>${k === 'egfr' ? '' : unit}</small></span></label>`;
  };
  const groups = (t) => ({
    hispanic: t('히스패닉계', 'Hispanic'),
    white: t('비히스패닉 백인', 'NH White'),
    black: t('비히스패닉 흑인', 'NH Black'),
    asian: t('비히스패닉 아시아계', 'NH Asian'),
    other: t('기타·다인종', 'Other / multiracial'),
  });
  const groupInfo = (t) =>
    t(
      '미국 조사 응답에 따른 인종·민족 범주입니다. 집단별 체격과 검사값을 함께 표집하며 집단 이름은 약효 계산에 쓰지 않습니다.',
      'US survey race and Hispanic origin categories. NH means non-Hispanic. Recruitment can change the distribution of measurements. The drug equations ignore these labels.',
    );
  const range = (k, label, min, max, step, v) =>
    `<input id="xp-vp-${k}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${label}">`;
  const read = (k, label, unit) =>
    `<div><span>${label}</span><strong id="xp-vp-${k}">—</strong><small>${unit}</small></div>`;
  function protocol(t) {
    return `<section id="xp-vp-protocol" class="vp-bar">
  <div class="vp-studybar">
   <div class="vp-study-title"><b>${t('엠파글리플로진', 'Empagliflozin')}</b><small>${t('위약 대비 · 연구용', 'vs placebo · Research')}</small></div>
   <div id="xp-vp-dose-controls">${switcher('mg', { 10: '10 mg', 25: '25 mg' })}</div>
   <small id="xp-vp-r-schedule" hidden>${t('위약 · 10 · 25 mg', 'Placebo · 10 · 25 mg')}</small>
   <div class="vp-follow"><output id="xp-vp-week" for="xp-vp-weeks"></output>${range('weeks', t('추적 기간, 주', 'Follow-up in weeks'), 0, 52, 1, 24)}</div>
   ${btn('advanced', t('모형 설정', 'Model options'), 'aria-controls="xp-vp-options" aria-expanded="false"')}
  </div>
  <div hidden id="xp-vp-options">
   <div class="vp-fields">
   <label>${t('배경 요법', 'Background')}${select('background', t('배경 요법', 'Background therapy'), { none: t('공통 배경', 'Common baseline'), metformin: t('메트포르민', 'Metformin'), 'metformin+su': t('메트포르민 + SU', 'Metformin + SU'), pioglitazone: t('피오글리타존', 'Pioglitazone') })}</label>
   <label>${t('흡연 이력', 'Smoking status')}${select('smoking', t('흡연 이력', 'Smoking status'), { never: t('비흡연', 'Never'), former: t('과거', 'Former'), current: t('현재', 'Current') })}</label>
   <label>${t('미관측 개인차', 'Latent variability')}${select('variability', t('개인차 계산', 'Between-person variability'), { on: t('논문 분산 적용', 'Study variance'), off: t('고정 효과만', 'Fixed effects') })}</label>
   <label>${t('공복혈당 기준', 'Glucose baseline')}${select('baseline', t('기준 공복혈당', 'Fasting glucose basis'), { latent: t('논문 추정식', 'Study equation'), measured: t('입력값 그대로', 'Input directly') })}</label></div>
   <small>${t('같은 사람에게 두 조건을 적용한 모형 내 차이입니다. 하루 한 번, 같은 배경 치료를 가정합니다. SU는 설포닐우레아입니다. 부작용이나 개인의 치료 효과를 예측하지 않습니다.', 'Each synthetic person is evaluated under both conditions with the same background and daily protocol. SU means sulfonylurea. This does not establish clinical benefit or safety.')}</small>
  </div></section>`;
  }
  function body(t) {
    const tag = t('가상 인물', 'Virtual participant');
    return `<section id="xp-vp-view" class="xp-card">
  <div class="vp-person-head">
   <div class="xp-tools">${btn('prev', '‹', `aria-label="${t('이전 가상 인물', 'Previous participant')}"`)}<strong id="xp-vp-id"></strong>${btn('next', '›', `aria-label="${t('다음 가상 인물', 'Next participant')}"`)}</div>
   <span id="xp-vp-demographic"></span>
  </div>
  ${S.TrialScreenUI.person(t)}
  ${S.TrialMatchingUI.scene()}
  ${S.TrialJointUI.scene(t)}
   ${S.TrialTransferUI.scene(t)}
  ${S.TrialRenalUI.scene(t)}
  <div id="xp-vp-mount"></div>
  <div class="vp-scene-bar">${switcher('layer', { body: t('전신', 'Body'), trunk: t('혈관', 'Vessels'), abdomen: t('복부', 'Abdomen') })}
   <div class="xp-tools">${btn('zoom-out', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${btn('zoom-in', '+', `aria-label="${t('확대', 'Zoom in')}"`)}${btn('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset view')}"`)}</div>
  </div>
  ${S.TrialRecordView.side(t)}
  <div class="vp-detail">
   <div class="xp-row"><small id="xp-vp-site"></small>${select('period', t('혈장 관찰 시기', 'Plasma window'), { repeat: t('반복 투여', 'Steady state'), first: t('첫 투여', 'First exposure') })}</div>
   <div class="vp-plasma"><b id="xp-vp-now"></b><span>ng/mL</span><span id="xp-vp-at"></span><small id="xp-vp-peak"></small></div>
   <div id="xp-vp-hour-graph" class="vp-plot" aria-hidden="true"></div>
   <small id="xp-vp-o-live" hidden><b id="xp-vp-o-current"></b><span id="xp-vp-o-compared"></span><span id="xp-vp-o-ref">${t('A · 가상 원본', 'A · Reference')}</span></small>
   ${S.TrialRenalUI.live()}
   <small id="xp-vp-pn-live" hidden></small>
   <div class="vp-seek">${btn('play', t('재생', 'Play'))}${range('minute', t('투여 후 분', 'Minutes from event'), 0, 1440, 1, 90)}<small>24 h</small></div>
   <small id="xp-vp-anatomy"></small>
   <details><summary>${t('흡수·분포·제거 수지', 'Absorption & mass balance')}</summary><div id="xp-vp-mass"></div>
   <small>${t('경구량 환산 mg입니다. 생체이용률은 분리하지 않습니다. 말초 구획에서 개별 장기의 농도는 알 수 없습니다.', 'Oral-dose equivalents in mg. Bioavailability is implicit. A peripheral compartment cannot resolve concentrations in specific organs.')}</small></details>
   <label class="vp-person-select"><span>${tag}</span>${range('index', tag, 1, 500, 1, 1)}</label>
   ${btn('to-editor', t('개인 조건 편집 ↑', 'Edit individual ↑'), 'class="vp-jump"')}
  </div>
 </section>`;
  }
  function recruitment(t) {
    const labels = groups(t);
    return `<section id="xp-vp-design" class="xp-card vp-pane" hidden>
   <div class="xp-row"><h3>${t('모집 조건', 'Recruitment')}</h3>${btn('defaults', t('기본값', 'Defaults'))}</div>
   <div class="vp-fields">
   ${field('n', t('모집 인원', 'Participants'), '', true, [1, 5000])}
   ${field('seed', t('난수 시드', 'Seed'), '', true, [0, 4294967295])}
   ${field('low', t('최소 연령', 'Minimum age'), t('세', 'y'), true, [20, 79])}
   ${field('high', t('최대 연령', 'Maximum age'), t('세', 'y'), true, [20, 79])}
   <label>${t('기록된 성별', 'Recorded sex')}${select('sex', t('성별 모집 비중', 'Recruitment by sex'), { survey: t('조사 분포', 'Survey mix'), half: t('여성·남성 반반', 'Equal shares'), f: t('여성만', 'Female only'), m: t('남성만', 'Male only'), custom: t('비율 지정', 'Set share') })}</label>
   <div id="xp-vp-ratio-box" hidden>${field('ratio', t('여성 비중', 'Female share'), '%', false, [0, 100])}</div>
   <label>${t('인종·민족 구성', 'Race and origin')}${select('mix', t('인종·민족 구성', 'Race and origin mix'), { survey: t('조사 분포', 'Survey mix'), balanced: t('다섯 집단 균등', 'Five equal groups'), custom: t('비중 지정', 'Custom shares'), ...labels })}</label>
   </div>
   <div id="xp-vp-weights" hidden><div class="vp-fields">${T.groups.map((k, i) => field('mix-' + i, labels[k], '', false, [0, 100])).join('')}</div>
    <small>${t('상대 비중입니다. 합이 100이 아니어도 자동으로 정규화합니다.', 'Relative weights are normalized to sum to one.')}</small></div>
   <label>${t('검사값 생성', 'Generate measurements')}${select('model', t('생성 모형', 'Sampling model'), { joint: t('공동 분포 · 조사 집단 반영', 'Joint distribution by survey group'), pooled: t('연령·성별만 반영', 'Age and sex only'), independent: t('각 검사값 독립 추출', 'Independent marginals') })}</label>
   <small>${t('20세 이후 당뇨 진단을 보고한 20~79세 성인 자료입니다. 입력 비중은 표집 확률이며 실제 인원은 달라집니다. 두 연령을 같게 하면 한 나이로 고정됩니다.', 'Adults aged 20–79 reporting diabetes diagnosed at 20 or later. Shares are probabilities. Set both ages equal to fix age.')}</small>
   <small>${groupInfo(t)}</small>
   <small id="xp-vp-s-redraw" hidden>${t('새 집단을 만들면 기존 선별이 해제됩니다.', 'Generating a new pool clears the current screen.')}</small>
   <div class="vp-alert" id="xp-vp-design-error" role="alert" hidden></div>
   <div class="xp-row">${btn('shuffle', t('새 시드', 'New seed'))}<div class="xp-tools">${btn('cancel', t('취소', 'Cancel'))}${btn('apply', t('집단 생성', 'Generate cohort'), 'class="xp-fill"')}</div></div>
  </section>`;
  }
  function summary(t) {
    return `<section id="xp-vp-overview" class="xp-card vp-pane">
  <div class="xp-row"><div><h3 id="xp-vp-count"></h3><small id="xp-vp-design-note"></small></div>
   <div class="xp-tools">${btn('remember', t('비교용 고정', 'Pin results'))}${btn('design-open', t('모집 설정', 'Recruitment'), 'class="xp-fill"')}</div></div>
  <div class="xp-row vp-x-switch">${switcher('x-lens', { scatter: t('개인 분포', 'Scatter'), cells: t('교차 비교', 'Cross groups'), targets: t('도달률', 'Response rates') })}<small id="xp-vp-x-context"></small></div>
  ${S.TrialCellsUI.markup(t)}
  <div id="xp-vp-t-cohort" hidden>${S.TrialTargetsUI.markup(t)}</div>
  <div id="xp-vp-scatter">
  <div class="vp-readings" id="xp-vp-summary">
   ${read('h', t('HbA1c 변화', 'HbA1c change'), t('%p · 평균', 'pp · mean'))}
   ${read('f', t('공복혈당 변화', 'FPG change'), 'mg/dL')}
   ${read('auc', t('혈장 노출 AUC', 'Plasma AUC'), 'ng·h/mL')}
  </div>
  <small id="xp-vp-interval"></small>
  <div id="xp-vp-pinned" class="vp-note" hidden></div>
  <div class="vp-axes">
  ${select('axis', t('가로축', 'Horizontal axis'), { fpg: t('공복혈당', 'FPG'), egfr: 'eGFR', age: t('연령', 'Age'), bmi: 'BMI', a1c: t('초기 HbA1c', 'Initial HbA1c'), auc: t('노출 AUC', 'AUC') })}
  <span>×</span>
  ${select('value', t('세로축', 'Vertical axis'), { deltaA1c: 'Δ HbA1c', deltaFpg: t('Δ 공복혈당', 'Δ FPG'), auc: 'AUC' })}
  ${select('split', t('집단 나누기', 'Color and compare by'), { age: t('연령별', 'Age'), sex: t('성별', 'Sex'), group: t('인종·민족별', 'Race and origin') })}</div>
  <div class="vp-plot" id="xp-vp-cloud"><canvas tabindex="0" role="slider" aria-label="${t('가상 인물 분포. 방향키로 대상자를 변경합니다.', 'Synthetic study participants. Use the arrow keys to select.')}" aria-valuemin="1"></canvas><output hidden></output></div>
  <div class="xp-row vp-selected"><b id="xp-vp-dot"></b>${btn('edit-open', t('개인 조건 변경 →', 'Edit individual →'))}</div>
  <div id="xp-vp-breakdown"></div>
  <small id="xp-vp-break-note"></small><small id="xp-vp-coverage"></small>
  <div class="xp-row"><small>${t('점 하나가 한 사람입니다. 클릭해서 3D에서 살펴보세요.', 'Select a dot to inspect that participant in 3D.')}</small>${btn('export', t('합성 집단 CSV', 'Synthetic CSV'))}</div>
  </div>
  <div class="vp-alert" id="xp-vp-tail" hidden></div>
  </section>`;
  }
  function individual(t) {
    return `<section id="xp-vp-individual" class="xp-card vp-pane" hidden>
   <div class="xp-row"><h3 id="xp-vp-edit-title"></h3>${btn('restore', t('원본 복원', 'Restore profile'))}</div>
   ${S.TrialVariationUI.intro(t)}
   <div id="xp-vp-editor" class="vp-lab">
   <small>${t('가상 인물 한 명의 조건을 바꿔 비교합니다. 변경값은 이 창에서만 사용하며 집단 통계와 내보내기에는 포함하지 않습니다.', 'Edit one synthetic participant. Changes stay in this window, separate from cohort statistics and CSV export.')}</small>
   <div id="xp-vp-inputs" class="vp-fields">
   ${field('age', t('연령', 'Age'), t('세', 'y'), true)}
   <label>${t('기록된 성별', 'Recorded sex')}${select('female', t('개인의 기록된 성별', 'Individual recorded sex'), { f: t('여성', 'Female'), m: t('남성', 'Male') })}</label>
   ${field('height', t('키', 'Height'), 'cm')}
   ${field('weight', t('체중', 'Weight'), 'kg', false, [25, 220])}
   ${field('bmi', 'BMI', 'kg/m²')}
   ${field('duration', t('진단 후 기간', 'Since diagnosis'), t('년', 'y'))}
   ${field('a1c', t('초기 HbA1c', 'Initial HbA1c'), '%')}
   ${field('fpg', t('공복혈당', 'Fasting glucose'), 'mg/dL')}
   <div id="xp-vp-f-masked" hidden><span>${t('공복혈당', 'Fasting glucose')}</span><b>${t('입력값 제외', 'Masked')}</b></div>
   ${field('egfr', 'eGFR', 'mL/min/1.73m²')}
   <div id="xp-vp-z-masked" hidden><span>eGFR</span><b>${t('입력값 제외', 'Masked')}</b></div>
   <label>${t('조사상 인종·민족', 'Survey group')}${select('category', t('개인의 조사 집단', 'Individual survey group'), groups(t))}</label>
   </div>
   <small>${t('조사상 인종·민족만 바꿔도 측정값은 유지됩니다. 이름표는 약효에 영향을 주지 않습니다.', 'Changing a survey label here keeps all measurements fixed. The label has no direct drug effect.')}</small>
   <details id="xp-vp-renal"><summary>${t('크레아티닌으로 eGFR 계산', 'Calculate eGFR from creatinine')}</summary><div class="xp-row">${field('creatinine', t('혈청 크레아티닌', 'Serum creatinine'), 'mg/dL', false, [0.2, 8])}${btn('calculate', t('추정치 적용', 'Use estimate'))}</div>
    <small>${t('현재 나이와 성별을 사용하는 인종 계수 없는 CKD-EPI 2021 식입니다. 다시 계산할 때만 적용됩니다.', 'CKD-EPI 2021 without race. Uses age and recorded sex at the time you press the button.')}</small></details>
   </div>
   <div class="vp-alert" id="xp-vp-edit-error" role="alert" hidden></div>
   <div id="xp-vp-pair" class="vp-lab">
   <div class="xp-row"><small id="xp-vp-edit-note" role="status"></small>${btn('typical', t('무작위 효과 끄기', 'Turn off random effects'))}</div>
   <div id="xp-vp-counter"></div>
   ${btn('compare-inputs', t('이 값으로 성별만 달리해 비교 →', 'Hold these values and vary recorded sex →'))}
   <small>${t('종료값은 초기값에 위약 대비 차이만 더한 값입니다. 자연 경과나 대조군 변화는 포함하지 않습니다.', 'The end value adds only the placebo-adjusted contrast to baseline. The model omits background drift and control-arm changes.')}</small>
   <div class="xp-row">${switcher('trajectory', { deltaA1c: 'Δ HbA1c', deltaFpg: t('Δ 공복혈당', 'Δ FPG') })}<small id="xp-vp-track-note"></small></div>
   <div id="xp-vp-track" class="vp-plot"></div>
   <section id="xp-vp-attribution" class="vp-note" hidden><b>${t('어떤 값이 결과를 바꿨나', 'What changed the result?')}</b>
   <div id="xp-vp-effects"></div>
   <small>${t('수정 순서에 따른 차이를 모든 순서에서 평균했습니다. 연령과 진단 후 기간은 함께 바꿉니다. 표의 합은 반올림 전 모형 차이이며 실제 원인을 뜻하지 않습니다.', 'Averages over all orders of editing. Age and duration move together. Contributions sum to the modeled difference before rounding. This does not identify real causes.')}</small>
   </section>
   <div class="vp-alert" id="xp-vp-edit-tail" hidden></div>
   <small>${t('체중과 키로 BMI를 구합니다. 이 모형에서 체격은 BMI로 반영됩니다. 혈중 노출은 신장 기능이 낮을수록 늘어도 혈당 반응은 줄어들 수 있습니다.', 'Height and weight determine BMI, the model’s size variable. Lower filtration can increase exposure while reducing the glucose response.')}</small>
   </div>
   <div id="xp-vp-targets" hidden></div>
   ${S.TrialVariationUI.markup(t)}
   ${S.TrialRenalUI.markup(t)}
   ${S.TrialFollowupUI.markup(t)}
   ${S.TrialPioneerUI.markup(t)}
   ${S.TrialTransferUI.markup(t)}
   ${S.TrialLevelsUI.markup(t)}
  </section>`;
  }
  function evidence(t) {
    return `<section id="xp-vp-evidence" class="xp-card vp-pane" hidden>
   <div class="xp-row"><h3>${t('실제 임상시험과 비교', 'Registered trial comparison')}</h3><div class="xp-links-row">${S.WorldView.research(t, 'virtualTrials')}${V.link('COHORT', t('논문·근거', 'Sources'))}</div></div>
   ${switcher('check', { overall: t('시험 평균', 'Trial means'), korea: t('도달률 검증', 'Response rates'), within: t('하위집단', 'Subgroups'), repeat: t('다시 모집', 'Resample'), paths: t('개인 오차', 'Profile errors'), calibration: t('채혈 예측', 'Plasma checks') })}
   ${S.TrialResponderUI.markup(t)}
   ${S.TrialPathsUI.markup(t)}
   ${S.TrialCalibrationUI.markup(t)}
   <div id="xp-vp-repeat" hidden>
    <div class="xp-row"><h4>${t('시험을 다시 하면 얼마나 달라질까?', 'How far could new trial results move?')}</h4>${V.link('COHORT_DISPERSION', t('사후 분석', 'Post hoc'))}</div>
    <p>${t('10건의 공개 시험과 같은 군별 인원으로 가상 인물을 매번 새로 모집했습니다. 막대는 2만 회 모의 결과의 중앙 95%입니다. 점은 등록 자료의 군별 평균을 뺀 값입니다.', 'We recruited new synthetic participants for each of 20,000 repeats using reported arm sizes from ten trials. Bars span the middle 95% of repeats. Dots mark differences between registered arm means.')}</p>
    <div class="vp-axes">
      ${select('repeat-pair', t('비교할 군', 'Contrast'), { '25-10': '25 mg − 10 mg', '10-0': t('10 mg − 위약', '10 mg − placebo'), '25-0': t('25 mg − 위약', '25 mg − placebo') })}
      ${select('repeat-sd', t('개인별 배경 표준편차', 'Background change SD'), { base: t('배경 SD 0.60%p', 'Background SD 0.60 pp'), zero: t('배경 SD 0', 'Background SD 0'), wide: t('배경 SD 1.00%p', 'Background SD 1.00 pp') })}
    </div>
    <div id="xp-vp-repeat-plot"></div>
    <div id="xp-vp-repeat-note" class="vp-note"></div>
    <small>${t('위약군 271명의 12주 표준편차 0.60%p를 기본값으로 두었습니다. 이 범위는 단순 군 평균, 완전 추적, 독립 모집을 가정합니다. 실제 공변량 보정과 결측, 모형 자체의 오차를 반영하지 않으며 임상 신뢰구간이나 성공 확률로 해석할 수 없습니다.', 'Default 0.60 pp comes from 271 placebo participants at week 12. Ranges assume unadjusted means, complete follow-up and independent recruitment. They omit covariate adjustment, missingness and model error. They cannot establish clinical confidence limits or probabilities of success.')}</small>
   </div>
   <div id="xp-vp-within" hidden>
     <div class="xp-row"><h4>${t('하위집단 차이도 맞을까?', 'Do subgroup differences agree?')}</h4>${V.link('pmid:31692244', t('Sone 외 · 그림 S2', 'Sone et al. · Fig S2'))}</div>
     <p>${t('NCT02589639 · 일본 인슐린 병용 시험의 16주 HbA1c를 다시 살펴봅니다. 전체 결과를 본 뒤 하위집단 예측을 고정하고 논문의 수치와 비교했습니다.', 'NCT02589639 · Week 16 HbA1c, add-on to insulin in Japan. We knew the overall results before locking the subgroup forecasts and reading the numerical estimates.')}</p>
     <div class="vp-axes">
     ${select('stratum', t('하위집단 기준', 'Baseline characteristic'), { age: t('연령', 'Age'), female: t('성별', 'Sex'), bmi: 'BMI', a1c: t('초기 HbA1c', 'Initial HbA1c'), egfr: 'eGFR' })}
     ${select('spec', t('비교 모형', 'Predictions'), { registry: t('기존 예측', 'Original'), expanded: t('검사값 추가', 'Extra baselines'), constant: t('집단 차이 0', 'No gradient') })}
     </div>
     <div id="xp-vp-within-plot"></div>
     <div id="xp-vp-within-note" class="vp-note"></div>
     <small>${t('같은 사람이 여러 분류에 포함되고 대조군도 공유합니다. 인종·민족별 효과나 개인 효과는 여기서 검증할 수 없습니다. 추가 검사값은 BMI, eGFR, 공복혈당, 진단 후 기간의 평균입니다.', 'Participants recur across splits and controls are shared. This cannot validate individual effects or differences by race and origin. Extra baseline means are BMI, eGFR, fasting glucose and disease duration.')}</small>
   </div>
   <div id="xp-vp-overall">
   <p>${t('공개된 고정 용량 시험 10건의 17개 비교입니다. 각 시험의 기초 특성에 맞춘 예측값을 먼저 고정했습니다. 이 표는 위에서 바꾼 가상 인물과 별개입니다.', 'Seventeen contrasts in ten public fixed-dose studies. We locked predictions matched to reported baselines before reading the HbA1c results. This historical comparison is independent of the interactive settings.')}</p>
   <div id="xp-vp-scores"></div>
   <div class="vp-evidence-grid"><div><div class="xp-row"><b>${t('위약 대비 HbA1c 변화', 'HbA1c change vs placebo')}</b><small>${t('%p · 행을 선택하세요', 'pp · Select a row')}</small></div><div id="xp-vp-rows"></div></div>
   <div id="xp-vp-reading"><div id="xp-vp-explain"></div>
    <div class="xp-links-row">${V.link('COHORT_GLUCOSE', t('공복·식후 분석', 'Fasting and meal checks'))}${V.link('COHORT_FIT', t('모집 자료', 'Sampling data'))}</div>
    <div id="xp-vp-survey"></div>
   </div></div></div>
  </section>`;
  }
  function markup(t) {
    return `<section id="xp-cohort" hidden>
   <div class="vp-top">
    <div>${btn('return', t('← 약물 실험실', '← Drug lab'))}<h3>${t('가상 임상시험', 'Virtual trial')}</h3><small>${t('합성 성인 · 혈장과 혈당', 'Synthetic adults · Plasma & glucose')}</small></div>
    ${switcher('page', { overview: t('집단 탐색', 'Cohort'), design: t('모집 설정', 'Recruit'), screening: t('후보 선별', 'Screen'), individual: t('한 사람', 'Individual'), records: t('경과 예측', 'Visits'), matching: t('두 집단 비교', 'Compare A/B'), joint: t('집단 오차', 'Group gaps'), parallel: t('무작위 배정', 'Randomize'), evidence: t('실측 대조', 'Validation') })}
   </div>
   ${protocol(t)}
   ${S.TrialLevelsUI.bar(t)}
   ${S.TrialFollowupUI.bar(t)}
   ${S.TrialPioneerUI.bar(t)}
   ${S.TrialTransferUI.bar(t)}
   ${S.TrialRecordView.bar(t)}
   ${S.TrialScreenUI.banner(t)}
   <div class="vp-jump">${btn('to-main', t('집단 결과 보기 ↓', 'View cohort ↓'))}${btn('to-scene', t('3D와 혈장 농도 보기 ↓', 'View 3D & plasma ↓'))}</div><div class="vp-layout">${body(t)}${summary(t)}${recruitment(t)}${S.TrialScreenUI.markup(t)}${individual(t)}${S.TrialRecordView.markup(t)}${S.TrialMatchingUI.markup(t)}${S.TrialJointUI.markup(t)}${S.TrialParallelUI.markup(t)}${evidence(t)}</div>
   <small class="vp-caption">${t('실험용 가상 집단입니다. 개인 진단·약 선택·복용량 결정에 사용할 수 없습니다. 3D 형상은 공통 해부 모형입니다.', 'Research simulation only. Unsuitable for diagnosis, drug selection or dosing. The atlas geometry is shared.')}</small>
   </section>`;
  }
  S.TrialView = Object.freeze({ markup, groups, groupInfo, id });
})(globalThis.HWMStudio);
