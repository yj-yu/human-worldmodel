/* Longitudinal trial notebook. Inputs remain in this dialog. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    { care, drug } = S.TrialRecordData;
  const id = (s) => 'vp-rv-' + s;
  const btn = (s, title, attrs = '') => V.btn(id(s), title, attrs);
  const tabs = (s, values, attr = '') => V.group(id(s), values, attr);
  const select = (s, label, values) => V.select(id(s), label, values);
  const plot = (s) => `<div class="rv-plot" id="xp-vp-rv-${s}"></div>`;

  const bar = (t) => `<div id="xp-vp-rv-bar" class="vp-bar" hidden>
   <div class="rv-lockup"><b>${t('개인 경과', 'Visit records')}</b><small>${t('가상 인물과 임상 자료', 'Synthetic profile & trial data')}</small></div>
   ${tabs('section', { visits: t('검사 기록', 'Follow-up'), equity: t('집단별 검증', 'Group audit'), transport: t('혈장 추적', 'Blood PK'), oral: t('12주 혈당', '12 weeks'), pilot: t('오차 보정', 'Calibration') })}
 </div>`;
  function side(t) {
    return `<div id="xp-vp-rv-side" hidden>
    <div class="rv-blood" id="xp-vp-rv-field">
     <canvas id="xp-vp-rv-disc" aria-hidden="true"></canvas>
     <div class="rv-caption"><small id="xp-vp-rv-phase"></small><strong id="xp-vp-rv-assay"></strong><span id="xp-vp-rv-cell-tag"></span></div>
     <div class="rv-blood-nav">
     ${btn('cell', t('적혈구 확대', 'Red cells'), 'aria-expanded="false"')}
     <div id="xp-vp-rv-cell-nav" hidden>${btn('turn', t('회전', 'Rotate'))}${btn('flow', t('흐름 재생', 'Play flow'), 'aria-pressed="false"')}</div></div>
    </div>
    <div class="rv-tray">
      <div id="xp-vp-rv-phases">${tabs('phase', { 0: '', 1: '', 2: '' })}</div>
      <div id="xp-vp-rv-time" hidden>
       <div class="rv-inline"><b id="xp-vp-rv-clock"></b><span id="xp-vp-rv-ng"></span></div>
       ${btn('to-time', t('시점 조절', 'Adjust time'))}
      </div>
      <small id="xp-vp-rv-explain"></small>
      <small id="xp-vp-rv-detail" hidden>${t('적혈구 지름 약 7.8 μm. 모양과 흐름은 예시입니다. 세포 수와 색으로 HbA1c를 측정할 수 없습니다.', 'Red cells span about 7.8 μm. Motion and geometry are illustrative. Neither color nor counts measure HbA1c.')} ${V.link('pmid:4635577', 'Evans & Fung')}</small>
    </div>
   </div>`;
  }
  const field = (k, name, min, max, step = 'any', unit = '') =>
    `<label class="rv-field"><span>${name}</span><span><input aria-label="${name}" id="xp-vp-rv-${k}" type="number" step="${step}" min="${min}" max="${max}" required autocomplete="off" inputmode="${step === 1 ? 'numeric' : 'decimal'}">${unit ? `<small>${unit}</small>` : ''}</span></label>`;
  const drop = (k, label, values) =>
    `<label class="rv-select"><span>${label}</span>${select(k, label, values)}</label>`;
  function profile(t) {
    return `<details class="rv-profile" id="xp-vp-rv-profile">
     <summary><span id="xp-vp-rv-summary"></span><b>${t('조건 편집', 'Edit profile')}</b></summary>
     <div class="rv-inside">
     <div class="rv-compact">
     ${field('age', t('나이', 'Age'), 20, 79, 1, t('세', 'y'))}
     ${drop('female', t('기록된 성별', 'Recorded sex'), { f: t('여성', 'Female'), m: t('남성', 'Male') })}
     ${field('duration', t('유병기간', 'Duration'), 0, 59, 'any', t('년', 'y'))}
     ${field('height', t('키', 'Height'), 130, 208, 'any', 'cm')}
     ${field('weight', t('체중', 'Weight'), 30, 220, 'any', 'kg')}
     ${field('bmi', 'BMI', 18, 48)}
     ${drop('category', t('미국 조사 집단', 'US survey group'), S.TrialView.groups(t))}
     </div>
     <small>${t('집단명만 바꿔도 검사값은 같습니다. 모든 예측식에서 조사 집단을 제외합니다.', 'Changing the survey label preserves all measurements. All forecasts exclude this label.')}</small>
     <div class="rv-entry">
     <label for="xp-vp-rv-prompt">${t('가상 기록을 문장으로 입력', 'Describe a synthetic record')}</label>
     <div class="rv-inline"><textarea rows="2" id="xp-vp-rv-prompt" maxlength="256" spellcheck="false" autocomplete="off" placeholder="${t('58세 여성, BMI 27, HbA1c 8.5%, 중간 7.3%, 진단 6년', 'Female, age 58, BMI 27, HbA1c 8.5%, mid 7.3%, duration 6 years')}"></textarea>${btn('apply', t('적용', 'Apply'))}</div>
     <div class="rv-inline"><small>${t('이름·연락처 없이 예시 형식으로 입력하세요. 브라우저에서만 처리합니다.', 'Use labelled, fictional values only. Processed locally.')}</small><div class="xp-tools">${btn('example', t('예시 채우기', 'Example'))}${btn('undo', t('초기화', 'Reset'))}</div></div>
     <small id="xp-vp-rv-status" role="status"></small></div>
     </div></details>`;
  }

  const tag = (k, name, c = '') =>
    `<div class="rv-stat ${c}"><span id="xp-vp-rv-${k}-name">${name}</span><b id="xp-vp-rv-${k}"></b></div>`;
  const legend = (name, color = '') => `<span class="rv-key ${color}">${name}</span>`;
  const strip = (k, name, min, max, step = 1) =>
    `<label class="rv-extent"><span id="xp-vp-rv-${k}-name">${name}</span><input aria-label="${name}" id="xp-vp-rv-${k}" type="range" min="${min}" max="${max}" step="${step}"><b id="xp-vp-rv-${k}-value"></b></label>`;
  function careCitations(t) {
    return `<div class="rv-credit">${S.WorldView.research(t, 'trialRecords')} ${V.link('pmid:37773498', 'Gerber et al. · 2023')} ${V.link(care.source, 'Sharp · UIC INDIGO v1')} ${V.link('NCT02990299', 'NCT02990299')}</div>`;
  }
  function drugCitations(t) {
    return `<div class="rv-credit">${V.link('pmid:40386055', 'Kobuchi et al. · 2025')} ${V.link('pmid:41888924', 'ADDENDA · 2026')} ${V.link(drug.source.toLowerCase(), 'REDU v1 · CC BY-NC 4.0')} ${V.link('NCT02919345', 'NCT02919345')}</div>`;
  }
  const period = (k, t) => tabs(k, { 1: t('1년차', 'Year 1'), 2: t('2년차', 'Year 2') });
  function visits(t) {
    return `<div id="xp-vp-rv-visits" class="rv-stack">
    <div class="rv-hero">
     <div><span id="xp-vp-rv-horizon"></span><strong id="xp-vp-rv-result" aria-live="polite"></strong></div>
     <div class="rv-compare"><span id="xp-vp-rv-before"></span><b id="xp-vp-rv-shift"></b></div>
    </div>
    <small id="xp-vp-rv-quality"></small>
    <div class="rv-chart">
     ${plot('timeline')}
     <div class="rv-legend">${legend(t('입력값', 'Inputs'), 'blue')}${legend(t('시작 시 예측', 'At entry'), 'lilac')}${legend(t('현재 예측', 'Current'))}</div>
    </div>
    <div class="rv-controls">
     <div class="rv-inline">${period('year', t)}${tabs('program', { usual: t('통상 진료', 'Usual care'), active: t('약사·코치 지원', 'Pharmacist + coach') })}</div>
     <div class="rv-pair">
      ${field('mid', t('중간 HbA1c', 'Midpoint HbA1c'), 5, 14, 'any', '%')}
      <div>${strip('mid-slide', t('중간 검사', 'Midpoint'), 5, 14, 0.01)}
      <div class="rv-inline"><b id="xp-vp-rv-method"></b><div class="xp-tools">${btn('auto', t('예시', 'Example'))}${btn('empty', t('비우기', 'Clear'))}</div></div>
      </div>
     </div>
     <small id="xp-vp-rv-note"></small>
    </div>
    <details id="xp-vp-rv-changeset">
     <summary id="xp-vp-rv-change-name"></summary>
     <div id="xp-vp-rv-changes"></div>
     <small>${t('연차와 진료를 고정하고 선택한 가상 인물의 원래 정보와 비교합니다. 중간 검사가 있으면 원본은 모형 예시를 사용합니다. 이 검사를 거친 차이는 중간 검사 항목에 모았습니다. 선형식의 항목별 기여도이며 원인과 결과를 보여주지는 않습니다.', 'The original profile uses the same year and care, with a simulated midpoint if present. The midpoint term includes changes carried through the example lab. These are terms in the forecasting equation and have no causal interpretation.')}</small>
    </details>
    <div class="rv-anchor">
      <div class="rv-inline"><b>${t('시카고 임상시험의 평균 절대오차', 'Chicago trial · Mean absolute error')}</b><span id="xp-vp-rv-count"></span></div>
      <div class="rv-stats">${tag('mae-entry', t('시작 정보', 'Entry'), 'lilac')}${tag('mae-example', t('모형 예시', 'Simulated'), 'blue')}${tag('mae-update', t('실제 재검', 'Actual lab'))}</div>
      <small id="xp-vp-rv-compare"></small>
      <details>
       <summary id="xp-vp-rv-tails"></summary>
       <div id="xp-vp-rv-distribution"></div>
       <small>${t('예시를 넣은 경우도 각 참여자를 두 모형의 학습에서 모두 제외하고 평가했습니다. 실측값을 그대로 유지해도 비슷할 수 있습니다. 새 사람의 오차 범위를 보장하지 않습니다.', 'Both steps of the simulated-lab test excluded the person being scored. Carrying the latest reading forward can perform similarly. These error summaries cannot guarantee accuracy for a new person.')}</small>
      </details>
      <div class="rv-inline"><small>${t('실제 검사값으로 검증', 'Scored on actual lab tests')}</small>${btn('groups', t('집단별 검증 →', 'Group audit →'))}</div>
    </div>
    <div class="rv-inline"><small>${t('같은 가상 인물의 약물 분포', 'Follow a drug in this virtual participant')}</small>${btn('to-plasma', t('혈장 추적 →', 'Blood PK →'))}</div>
    <details id="xp-vp-rv-context">
     <summary>${t('생활 기록을 더하면 달라질까?', 'What changes with reported habits?')}</summary>
     ${strip('adherence', t('복약률', 'Adherence'), 0, 100)}
     ${strip('diet', t('식사 관리', 'Diet'), 0, 7, 0.5)}
     ${strip('exercise', t('운동', 'Exercise'), 0, 7, 0.5)}
     <div class="rv-stats">${tag('labs-only', t('검사 두 번·진료', 'Two labs + care'), 'blue')}${tag('with-profile', t('프로필 추가', 'With profile'))}${tag('with-context', t('생활 기록 추가', 'With habits'), 'lilac')}</div>
     <small id="xp-vp-rv-habits"></small>
    </details>
    <details><summary>${t('검사 시점과 모형의 한계', 'Timing and limitations')}</summary>
      <p>${t('시카고에서 성인 221명이 통상 진료와 약사·건강 코치 지원을 1년씩 순서를 바꿔 받았습니다. 선택한 기간의 진료를 바꾸면 이전·이후의 순서도 바뀝니다. 비교는 실제 개인의 인과효과를 뜻하지 않습니다.', 'In Chicago, 221 adults were assigned a year each of usual care and pharmacist and health coach support in random order. Changing current care switches the assigned sequence. Predictions cannot identify individual treatment effects.')}</p>
      <p>${t('나이와 유병기간은 등록 시점 값입니다. 2년차에는 각각 1년을 더합니다. 시작 검사는 선택한 기간의 첫 검사입니다. 화면 예측은 1년차 174명, 중간 검사 예시는 195명으로 학습했습니다. 실제 오차는 해당 인물의 자료를 학습에서 모두 뺀 뒤 계산했습니다.', 'Age and duration refer to enrollment. Year 2 adds one year to both. The starting test opens the selected year. The display uses 174 first years for forecasts and 195 for example midpoints. Each scored fit excluded the test participant entirely.')}</p>
    </details>
    ${careCitations(t)}
   </div>`;
  }

  const identity = (t) => ({
    african_american: t('아프리카계 미국인', 'African American'),
    latino_hispanic: t('라틴계·히스패닉계', 'Latino / Hispanic'),
  });
  const sex = (t) => ({ female: t('여성', 'Female'), male: t('남성', 'Male') });
  const age = (t) => ({ age_lt60: t('60세 미만', 'Under 60'), age_ge60: t('60세 이상', '60 or over') });
  function linkage(t) {
    return `<div id="xp-vp-rv-linkage" class="rv-stack" hidden>
      <div class="rv-inline">
       <div><span class="rv-eyebrow">CHICAGO · 12 / 18 / 24</span><h4>${t('다른 사람의 검사값을 넣으면?', 'What if the test belonged to someone else?')}</h4></div>
       ${tabs('estimator', { update: t('갱신 모형', 'Update model'), latest: t('최근값 유지', 'Carry latest') })}
      </div>
      <small>${t('2년차 검사 3회를 마친 156명 전체를 고정합니다. 같은 묶음 안에서 18개월 검사표만 임의로 재배정합니다. 묶음별 검사값 분포는 그대로입니다.', 'Fix the 156 people with all three second-year labs. Reassign only the month 18 tests within each block. Every block keeps its exact distribution of test values.')}</small>
      <div class="rv-wide">
       <div class="rv-stack">
        <div class="rv-hero">
         <div><span>${t('예상 평균 절대오차', 'Expected mean absolute error')}</span><strong id="xp-vp-rv-random"></strong></div>
         <div class="rv-compare"><span>${t('본인 검사 대비', 'Excess vs own lab')}</span><b id="xp-vp-rv-extra"></b></div>
        </div>
        <div class="rv-controls">
         ${drop('blocks', t('묶음을 나누는 조건', 'Form blocks by'), {
           care: t('진료 방식', 'Care alone'),
           demographic: t('진료와 인구 특성', 'Care + demographics'),
           start: t('진료와 시작 검사', 'Care + starting lab'),
           combined: t('진료, 인구 특성, 시작 검사', 'Care + demographics + starting lab'),
         })}
         ${strip('mix', t('섞을 확률', 'Shuffle chance'), 0, 100)}
         <small>${t('각 묶음 전체를 이 확률로 섞습니다. 그대로 돌아오거나 같은 값이 걸릴 수 있습니다.', 'Each block is shuffled with this probability. Some people can retain their own lab or draw the same value.')}</small>
        </div>
        <div class="rv-chart">
          <div class="rv-inline"><b>${t('묶음별 오차 비교', 'Error by blocking rule')}</b><small>MAE · ${t('%p', 'pp')}</small></div>
          <div id="xp-vp-rv-blocks-plot"></div>
          <div class="rv-legend">${legend(t('본인 검사', 'Own lab'))}${legend(t('추가 오차', 'Additional error'), 'peach')}</div>
        </div>
        <small>${t('인구 특성은 등록 당시 나이대(60세 기준), 기록된 성별, 연구의 자기보고 집단을 모두 사용합니다. 시작 검사인 12개월 HbA1c는 8%, 9%, 10%로 구분합니다.', 'Demographics combine enrollment age band (cut at 60), recorded sex and trial self-identification. Starting HbA1c at month 12 uses cut points of 8%, 9% and 10%.')}</small>
       </div>
       <div class="rv-anchor">
        <div class="rv-stats">${tag('own', t('본인 검사', 'Own lab'))}${tag('block-n', t('묶음 수', 'Blocks'), 'blue')}${tag('fraction', t('값이 바뀌는 비율', 'Value changed'), 'peach')}</div>
        <b>${t('오차가 커지는 두 이유', 'Two parts of the excess error')}</b>
        <div id="xp-vp-rv-terms"></div>
        <small>${t('먼저 본인 대신 묶음의 평균을 넣습니다. 그다음 평균 대신 임의의 검사값을 씁니다. 두 단계의 오차 변화를 합하면 전체 차이가 됩니다. 평균에는 본인도 포함합니다.', 'First replace the personal lab with the block mean, including the person. Then replace that mean with a shuffled reading. The two changes in error add to the total.')}</small>
        <b>${t('마지막 검사가 없는 16명을 포함하면', 'Including the 16 missing final tests')}</b>
        <div id="xp-vp-rv-bounds"></div>
        <small>${t('시작과 중간 검사가 있는 172명으로 묶음을 다시 만듭니다. 미관측 결과에 어떤 값을 넣어도 가능한 추가 오차의 범위입니다. 표본 추출의 불확실성은 별개입니다.', 'Rebuild the blocks using all 172 with both inputs. The bounds allow arbitrary missing outcomes. They do not measure sampling uncertainty.')}</small>
        <p>${t('사후 분석입니다. 실제 기록 오류율이나 진료의 인과효과를 추정하지 않습니다.', 'Exploratory analysis. It cannot estimate actual linkage error rates or causal effects of care.')}</p>
       </div>
      </div>
      ${careCitations(t)}
     </div>`;
  }
  function equity(t) {
    const all = { all: t('전체', 'All') };
    return `<div id="xp-vp-rv-equity" class="rv-stack" hidden>
    <div class="rv-inline"><div><span class="rv-eyebrow">CHICAGO · NCT02990299</span><h4>${t('어느 집단에서 추가 검사가 도움 됐을까?', 'Who gained from a second lab?')}</h4></div>${period('audit-year', t)}</div>
    <div class="rv-selects">
     ${drop('report', t('연구 참여자 자기보고', 'Self-identification'), { ...all, ...identity(t) })}
     ${drop('sex', t('기록된 성별', 'Recorded sex'), { ...all, ...sex(t) })}
     ${drop('band', t('등록 나이', 'Age at entry'), { ...all, ...age(t) })}
     ${btn('clear-groups', t('전체 보기', 'All groups'))}
    </div>
    <div class="rv-wide">
     <div class="rv-stack">
      <div class="rv-hero">
       <div><span>${t('평균 절대오차 변화', 'Change in mean absolute error')}</span><strong id="xp-vp-rv-difference"></strong></div>
       <div class="rv-compare"><span>${t('검사 완료 / 등록', 'Complete / enrolled')}</span><b id="xp-vp-rv-complete"></b></div>
      </div>
      <div id="xp-vp-rv-ci" role="status"></div>
      <div id="xp-vp-rv-audit-stats" class="rv-stats">
       ${tag('g-entry', t('시작 시 예측', 'Entry'), 'lilac')}${tag('g-update', t('검사 추가', 'Updated'))}${tag('g-latest', t('최근값 유지', 'Latest lab'), 'blue')}
       ${tag('g-bias', t('평균 편향', 'Mean bias'))}${tag('g-valid', t('검사 완료율', 'Completion'), 'blue')}${tag('g-cover', t('범위 내 관찰', 'Coverage'), 'blue')}
      </div>
      <small id="xp-vp-rv-coverage"></small>
      <div class="rv-anchor">
        <b>${t('집단 간 개선 폭 차이', 'Do gains differ across groups?')}</b>
        <div id="xp-vp-rv-gaps"></div>
        <small>${t('해당 연도 전체 집단끼리 직접 비교했습니다. 구간이 0을 포함하면 어느 집단에서 더 나은지 판단하기 어렵습니다.', 'Direct contrasts across all participants in this year. Intervals spanning zero leave the direction uncertain.')}</small>
      </div>
     </div>
     <div class="rv-anchor rv-chart">
      <div class="rv-inline"><b>${t('검사 추가 − 시작 시 예측', 'Updated − entry')}</b>${tabs('strata', { report: t('자기보고', 'Group'), sex: t('성별', 'Sex'), band: t('나이', 'Age') })}</div>
      <small id="xp-vp-rv-fixed"></small>
      ${plot('interval')}
      <div class="rv-legend">${legend(t('오차 감소', 'Lower error'))}${legend(t('오차 증가', 'Higher error'), 'peach')}</div>
      <small>${t('가로선은 같은 사람의 오차를 짝지은 95% 재표집 구간입니다. 분할 기준을 제외한 필터를 적용합니다.', 'Lines show paired 95% bootstrap intervals. Other filters stay fixed while the split dimension varies.')}</small>
      <div id="xp-vp-rv-ci-rows"></div>
     </div>
    </div>
    <small>${t('시카고 연구의 실제 검사 3회가 있는 참여자만 평가했습니다. 15명 미만 조합은 표시하지 않습니다. 자기보고 명칭은 모집 화면의 미국 조사 분류와 별개이며 예측식에 들어가지 않습니다. 집단별 오차로 치료효과나 생물학적 차이를 판단할 수 없습니다.', 'Scores require all three Chicago labs. Cells with fewer than 15 complete records are hidden. Trial self-identification is separate from the US survey labels and excluded from the predictors. Error differences cannot establish biology or treatment effects.')}</small>
    ${careCitations(t)}
   </div>`;
  }
  function oral(t) {
    return `<div id="xp-vp-rv-oral" class="rv-stack" hidden>
    <div class="rv-hero">
     <div><span>${t('12주 HbA1c 예측', 'Week 12 HbA1c')}</span><strong id="xp-vp-rv-end"></strong></div>
     <div class="rv-compare"><span>${t('다파글리플로진', 'Dapagliflozin')} · 10 mg</span><b id="xp-vp-rv-delta"></b></div>
    </div>
    <div class="rv-inline"><small>${t('이 화면은 혈당 예측용 약물 모형입니다.', 'This plasma model drives the HbA1c forecast.')}</small>${btn('to-d3og', t('혈장과 대사체 추적 →', 'Trace plasma and D3OG →'))}</div>
    <div class="rv-controls" id="xp-vp-rv-position">
     ${strip('day', t('연구 일차', 'Study day'), 1, 84)}
     ${strip('hour', t('복용 후', 'Elapsed'), 0, 1440)}
     <div class="rv-inline"><span id="xp-vp-rv-weight-tag"></span><div class="xp-tools">${btn('peak', t('정점', 'Peak'))}${btn('trough', t('24시간', '24 hours'))}</div></div>
    </div>
    <div class="rv-chart">
      <div class="rv-inline">${legend(t('혈장 농도', 'Plasma'), 'peach')}<b id="xp-vp-rv-pk-value"></b></div>
      ${plot('pk')}
      <div class="rv-inline">${legend(t('당화혈색소', 'HbA1c'))}<b id="xp-vp-rv-pd-value"></b></div>
      ${plot('pd')}
    </div>
    <small>${t('고정된 연구 예시로 하루 한 번 84일을 계산합니다. 체중은 청소율에, 시작 HbA1c는 반응 크기에 영향을 줍니다. 개인의 실제 농도, 장기별 축적과 안전성은 확인할 수 없습니다.', 'Simulation of a fixed once-daily study regimen for 84 days. Weight affects clearance. Starting HbA1c affects response. Actual blood levels, organ accumulation and safety are unknown.')}</small>
    <details><summary>${t('약물 수지와 노출량', 'Mass balance and exposure')}</summary>
     <div class="rv-stats">
      ${tag('depot', t('흡수 전', 'Depot'), 'peach')}${tag('central', t('중심 구획', 'Central'))}${tag('removed', t('제거', 'Eliminated'), 'blue')}
     </div>
     <div id="xp-vp-rv-mass"></div>
     <small>${t('하루 시작량은 앞선 날의 잔여량을 포함합니다. 생체이용률이 분리되지 않은 경구량 환산치입니다.', 'Day-start mass includes carryover. Amounts are oral-dose equivalents with bioavailability implicit.')}</small>
    </details>
    <div class="rv-anchor">
     <b>${t('브라질 시험에서 12주 뒤에는?', 'How close at week 12 in Brazil?')}</b>
     <div id="xp-vp-rv-validation"></div>
     <small>${t('메트포르민 병용군의 HbA1c로만 검증했습니다. 이 시험에는 약물 농도 측정값이 없습니다.', 'This test used HbA1c in the metformin combination arm. No drug concentrations were available for this comparison.')}</small>
     <div class="rv-inline"><small>ADDENDA · n = 46</small>${btn('calibrate', t('오차 보정 실험 →', 'Calibration →'))}</div>
    </div>
    ${drugCitations(t)}
   </div>`;
  }

  function pilot(t) {
    return `<div id="xp-vp-rv-pilot" class="rv-stack" hidden>
     <div class="rv-inline"><div><span class="rv-eyebrow">BRAZIL · ADDENDA</span><h4>${t('몇 명의 결과로 평균 오차를 보정할까?', 'How many outcomes would help calibration?')}</h4></div>${tabs('outcome', { a1c: 'HbA1c', fpg: t('공복혈당', 'Fasting glucose') })}</div>
     <div class="rv-selects">
      ${drop('arm', t('메트포르민 병용', 'With metformin'), { dapagliflozin: t('다파글리플로진', 'Dapagliflozin'), glibenclamide: t('글리벤클라미드', 'Glibenclamide') })}
      ${drop('model', t('예측 모형', 'Forecast'), { kinetics: t('약물 동태·반응', 'PK and response'), common: t('공통 변화량', 'Common change'), baseline: t('시작 검사', 'One lab'), labs: t('두 가지 검사', 'Both labs'), profile: t('검사·개인 특성', 'Labs + profile') })}
     </div>
     <div class="rv-wide">
      <div class="rv-stack">
       <div class="rv-hero">
        <div><span>${t('보정 시 예상 RMSE', 'Projected RMSE')}</span><strong id="xp-vp-rv-expected"></strong></div>
        <div class="rv-compare"><span>${t('보정 전 RMSE', 'Original RMSE')}</span><b id="xp-vp-rv-rmse"></b></div>
       </div>
       <div class="rv-controls">${strip('size', t('보정 인원', 'Pilot size'), 1, 45)}</div>
       <div class="rv-chart">
        ${plot('loss')}
        <div class="rv-legend">${legend(t('보정 후 예상', 'Projected'))}${legend(t('실측 오차', 'Original error'), 'lilac')}</div>
       </div>
       <small id="xp-vp-rv-pilot-note"></small>
      </div>
      <div class="rv-anchor">
       <b>${t('12주 변화량과 오차', 'Week 12 changes and errors')}</b>
       <div id="xp-vp-rv-comparison"></div>
       <small id="xp-vp-rv-model-note"></small>
       <p>${t('같은 군에서 임의로 일부를 뽑아 평균 오차를 구하고 다른 참여자의 예측에서 뺍니다. 그래프는 이 과정을 가능한 모든 표본에 적용했을 때 평균제곱오차의 제곱근입니다.', 'A random pilot from this arm supplies a mean error to subtract from predictions for other participants. The chart takes the square root after averaging squared error over all such splits.')}</p>
       <small>${t('동일 시험을 다시 나눈 탐색입니다. 새 병원에서의 성능이나 두 약 중 어떤 것이 나은지는 알 수 없습니다.', 'Exploratory reuse of a single trial. This cannot establish transport to another clinic or comparative efficacy.')}</small>
      </div>
     </div>
     <small>${t('Kimura-Medorima 및 Sposito, REDU 자료를 재분석했습니다. 두 검사의 완전 사례 수는 같지만 참여자는 일부 다릅니다. 비영리 연구용입니다.', 'Noncommercial research using Kimura-Medorima and Sposito, REDU. Both outcomes have the same number of pairs but slightly different participants.')}</small>
     <div class="rv-inline">${drugCitations(t)}${V.link('10.17632/9g3bvkyjzw.1', 'Aamir · SAFE-PAK · CC BY 4.0')}</div>
   </div>`;
  }
  function markup(t) {
    return `<section id="xp-vp-records" class="xp-card vp-pane" hidden>
    ${S.TrialPKCheckUI.nav(t, { tabs })}
    <div id="xp-vp-rv-shared" class="rv-stack">
     ${profile(t)}
     <div class="rv-base" id="xp-vp-rv-starting">
      ${field('start', t('시작 HbA1c', 'Starting HbA1c'), 6.5, 10.5, 'any', '%')}
      ${strip('start-slide', t('시작 검사', 'Starting test'), 6.5, 10.5, 0.01)}
     </div>
     <small id="xp-vp-rv-problem" role="alert" hidden></small>
     <small id="xp-vp-rv-outside" hidden></small>
    </div>
    <div id="xp-vp-rv-experiment" hidden>${tabs('experiment', { equity: t('집단별 오차', 'Group errors'), linkage: t('검사값 교환 실험', 'Shuffle labs') })}</div>
    ${visits(t)}${equity(t)}${linkage(t)}${S.TrialDispositionUI.markup(t, { btn, tabs, field, plot, strip, tag })}${oral(t)}${pilot(t)}
    ${S.TrialDrawUI.markup(t, { btn, tabs, field, plot })}
    ${S.TrialPKCheckUI.studies(t, { btn, tabs, drop, strip, tag, plot })}${S.TrialPKCheckUI.sampling(t, { btn, tabs, drop, plot, tag })}
    <div id="xp-vp-rv-bottom" class="rv-inline rv-mobile">${btn('go-body', t('3D와 적혈구 보기 ↓', '3D and red cells ↓'))}</div>
   </section>`;
  }
  S.TrialRecordView = Object.freeze({ bar, side, markup, identity, age, sex });
})(globalThis.HWMStudio);
