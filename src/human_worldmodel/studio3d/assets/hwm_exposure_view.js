/* Exposure laboratory. Only fixed UI strings, numeric formatting and
 * enumerated option keys enter markup. Free inputs are read as numbers. */
(function (S) {
  'use strict';
  const E = S.Exposure,
    F = S.ExposureFlow,
    D = S.ExposureData;
  const btn = (id, label, attrs = '') => `<button type="button" id="xp-${id}" ${attrs}>${label}</button>`;
  const tabs = (t) => ({
    map: t('약물 분포', 'Distribution'),
    blood: t('혈액 성분', 'Blood'),
    kidney: t('신장과 표적', 'Kidney & target'),
    tracer: t('가상 물질', 'Tracer'),
    interactions: t('약물 상호작용', 'Interactions'),
    circulation: t('혈중 이동', 'Circulation'),
    paired: t('단독·병용', 'Paired studies'),
    cohort: t('가상 임상시험', 'Virtual trial'),
    response: t('혈당 반응', 'Glucose response'),
    forecast: t('관측값 보정', 'Forecast'),
    cases: t('사례 비교', 'Cases'),
    routes: t('배출 경로', 'Excretion'),
    evidence: t('오차 분석', 'Error analysis'),
  });
  const organs = (t) => ({
    vein: t('정맥', 'Venous'),
    artery: t('동맥', 'Arterial'),
    portal: t('간문맥', 'Portal'),
    lungs: t('폐', 'Lungs'),
    brain: t('뇌', 'Brain'),
    heart: t('심장', 'Heart'),
    gut: t('장', 'Intestine'),
    stomach: t('위', 'Stomach'),
    liver: t('간', 'Liver'),
    kidney: t('신장', 'Kidneys'),
    muscle: t('근육', 'Muscle'),
    fat: t('지방', 'Fat'),
    other: t('기타 조직', 'Other'),
  });
  const layers = (t) => ({
    body: t('전신', 'Body'),
    trunk: t('흉복부', 'Torso'),
    abdomen: t('복부', 'Abdomen'),
    blood: t('혈관', 'Vessel'),
    complex: t('운반체', 'Protein'),
    pocket: t('결합부', 'Pocket'),
    drug: t('약물', 'Drug'),
  });
  const pairs = (t) => ({
    rifampicin: t('리팜피신 1회', 'Rifampicin once'),
    probenecid: t('프로베네시드', 'Probenecid'),
    gemfibrozil: t('겜피브로질', 'Gemfibrozil'),
    verapamil: t('베라파밀', 'Verapamil'),
    warfarin: t('와파린', 'Warfarin'),
  });
  const group = (k, labels, attr = '') =>
    `<div class="xp-switch" ${attr}>${Object.entries(labels)
      .map(([v, title]) => `<button type="button" data-xp-${k}="${v}">${title}</button>`)
      .join('')}</div>`;
  const select = (id, label, opts) =>
    `<select id="xp-${id}" aria-label="${label}">${Object.entries(opts)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select>`;
  const readout = (id, name, unit, cls = '') =>
    `<div class="xp-stat ${cls}"><span>${name}</span><strong id="xp-${id}"></strong><small id="xp-${id}-unit">${unit}</small></div>`;
  const graph = (id, label) =>
    `<div class="xp-graph" id="xp-${id}" tabindex="0" aria-label="${label}"></div>`;
  const link = (key, s) => `<button type="button" class="xp-cite" data-xp-source="${key}">${s} ⓘ</button>`;
  const cite = (file, label) => link(file, label);
  const row = (label, value, cls = '') =>
    `<div class="xp-pair ${cls}"><span>${label}</span><b>${value}</b></div>`;
  const field = (id, name, unit, [lo, hi]) =>
    `<label class="xp-field">${name}<span><input type="number" step="any" id="xp-${id}" min="${lo}" max="${hi}" title="${lo}–${hi} ${unit}" inputmode="decimal" autocomplete="off" required><small>${unit}</small></span></label>`;
  const table = (head, rows) =>
    `<div class="xp-scroll"><table><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const controls = (t, id) =>
    `<div class="xp-row">${btn(id + '-apply', t('다시 계산', 'Recalculate'), 'class="xp-fill"')}${btn(id + '-reset', t('기준값', 'Defaults'))}</div>`;
  const legend = (texts) =>
    `<div class="xp-legend">${texts.map(([color, label]) => `<span style="--c:${S.ExposureGraph.palette[color]}">${label}</span>`).join('')}</div>`;
  const tracerFields = (t) => ({
    mg: [t('입력 질량', 'Input mass'), 'mg'],
    mw: [t('몰 질량', 'Molar mass'), 'g/mol'],
    absorbed: [t('문맥 진입률', 'Portal fraction'), '0–1'],
    unbound: [t('혈장 비결합률', 'Unbound fraction'), '0–1'],
    ka: [t('흡수 속도 상수', 'Absorption rate'), 'h⁻¹'],
    transit: [t('통과 속도 상수', 'Transit rate'), 'h⁻¹'],
    renal: [t('신장 제거 계수', 'Renal loss'), 'L/h'],
    hepatic: [t('간 제거 계수', 'Liver loss'), 'L/h'],
    scale: [t('조직 분배 계수', 'Partition factor'), '×'],
    slow: [t('저장 용량', 'Storage capacity'), 'L'],
    ps: [t('저장부 교환율', 'Exchange'), 'L/h'],
  });
  const flowFields = (t) => ({
    cardiac: [t('기본 혈류', 'Base flow'), '×'],
    work: [t('근육 혈류', 'Muscle flow'), '×'],
    kidney_k: [t('신장 분배', 'Kidney partition'), '×'],
    liver_k: [t('간 분배', 'Liver partition'), '×'],
  });
  function stage(t) {
    const home = t('시점 복원', 'Reset view'),
      angle = t('확대', 'Zoom in'),
      out = t('축소', 'Zoom out');
    return `<section id="xp-visual" class="xp-card">
 <div class="xp-row xp-header"><div><small id="xp-scene-title"></small><h3 id="xp-scene-name"></h3></div>
 <div class="xp-tools">${btn('out', '−', `aria-label="${out}" title="${out}"`)}${btn('in', '+', `aria-label="${angle}" title="${angle}"`)}${btn('home', S.WorldView.icon('undo', 15), `aria-label="${home}" title="${home}"`)}</div></div>
 <div id="xp-stage" role="group" tabindex="0" aria-label="${t('3D 모형. 드래그나 방향키로 회전하고 더하기와 빼기로 확대하거나 축소합니다.', '3D model. Drag or use arrow keys to rotate, plus or minus to zoom.')}">
 <div id="xp-body"></div><div id="xp-inset" hidden></div><div id="xp-tract" hidden></div>
 <svg id="xp-links" aria-hidden="true"></svg><div id="xp-labels"></div>
 <span id="xp-scale"></span><span id="xp-stamp"></span>
 </div>
 <div class="xp-inset">
 ${group('layer', layers(t), 'id="xp-layers"')}
 <div class="xp-scene-key" id="xp-key"></div>
 <div class="xp-line"></div>
 <div class="xp-row"><div class="xp-tools">${btn('play', t('재생', 'Play'), 'class="xp-fill"')}${select('speed', t('시간 배속', 'Clock speed'), { 6: t('6분/초', '6 min/s'), 30: t('30분/초', '30 min/s'), 120: t('2시간/초', '2 h/s') })}</div>
 <div id="xp-time-value"></div></div>
 <input type="range" id="xp-time" min="0" max="1440" step="1" aria-label="${t('마지막 투입 후 경과 시간(분)', 'Minutes since last input')}">
 <div class="xp-row xp-times">${btn('zero', '0 h')}${btn('peak', t('혈장 정점', 'Plasma peak'))}${btn('two', '2 h')}${btn('eight', '8 h')}${btn('end', '24 h')}</div>
 </div></section>`;
  }
  function studyControls(t) {
    return `<div id="xp-protocol" class="xp-row"><h3>${t('엠파글리플로진', 'Empagliflozin')}</h3>
 <div class="xp-tools">
 ${select('meal', t('식사 조건', 'Meal state'), { fast: t('공복', 'Fasted'), fed: t('식후', 'Fed') })}
 ${select('mg', t('연구 조건의 투입량', 'Study mass'), { 10: '10 mg', 25: '25 mg' })}
 ${select('events', t('투입 횟수', 'Input history'), { 1: t('첫 회', 'First'), 5: t('5일째', 'Day 5') })}
 ${select('hours', t('관찰 시간', 'Window'), { 24: '24 h', 72: '72 h' })}
 </div></div>
 <div id="xp-synthetic" class="xp-row" hidden><h3>${t('가상 추적 물질', 'Hypothetical tracer')}</h3>${btn('standard', t('엠파글리플로진 복원', 'Restore empagliflozin'))}</div>
 <small id="xp-history"></small>`;
  }
  function trace(t) {
    return `<section id="xp-trace" class="xp-card xp-inset">
 ${studyControls(t)}
 <div class="xp-stats">
 ${readout('plasma', t('정맥 혈장', 'Venous plasma'), 'ng/mL', 'xp-blue')}
 ${readout('free', t('비결합 혈장', 'Unbound plasma'), 'ng/mL', 'xp-mint')}
 ${readout('area', t('누적 노출량', 'Interval AUC'), 'ng·h/mL')}
 </div>
 <div class="xp-row"><small id="xp-y"></small>
 ${select('curve', t('시간 그래프', 'Time profile'), { blood: t('검체 농도', 'Blood samples'), organs: t('조직 분포', 'Distribution'), mass: t('질량 수지', 'Mass balance'), urine: t('요당 반응', 'Urine glucose') })}</div>
 ${graph('plot', t('모의 경과 시간', 'Simulation time'))}
 <div class="xp-row"><div id="xp-legend"></div><small id="xp-peak-value"></small></div>
 </section>`;
  }
  function sitePanel(t) {
    return `<section id="xp-sites" class="xp-card xp-inset">
 <div class="xp-row"><h3>${t('어디에 남았을까', 'Where does it remain?')}</h3>
 <div class="xp-tools">${select('organ', t('조직과 혈관', 'Compartment'), organs(t))}
 ${group('site', { muscle: 'A', fat: 'B' })}</div></div>
 <div id="xp-local"></div>
 <div class="xp-grid" id="xp-split"></div>
 <small id="xp-site-note"></small>
 <details><summary>${t('장기별 양과 질량 수지', 'Amounts & mass balance')}</summary><div class="xp-content" id="xp-ledger"></div></details>
 <details id="xp-flows"><summary>${t('혈류와 조직 분배 변경', 'Change flow and partitioning')}</summary><div class="xp-content">
 <div class="xp-grid">${Object.entries(flowFields(t))
   .map(([k, [label, u]]) => field(k, label, u, F.limits[k]))
   .join('')}</div>
 ${controls(t, 'flow')}
 <small>${t('근육 혈류를 바꾸면 총혈류도 바뀝니다. 실제 운동 시의 보상 반응은 생략했습니다.', 'Muscle flow changes total flow. Compensation during exercise is outside the experiment.')}</small>
 <div id="xp-circuit"></div></div></details></section>`;
  }
  function blood(t) {
    return `<section class="xp-card xp-inset" id="xp-blood" hidden>
 <div class="xp-row"><h3>${t('검체 속 약물', 'Drug in a sample')}</h3>
 ${select('vial', t('채혈 위치', 'Blood site'), { vein: t('정맥', 'Venous'), artery: t('동맥', 'Arterial'), portal: t('간문맥', 'Portal') })}</div>
 <div id="xp-vial-data"></div>
 ${group('filter', { all: t('표식 모두', 'All markers'), free: t('비결합', 'Unbound'), bound: t('단백질 결합', 'Bound'), none: t('표식 끄기', 'Hide markers') })}
 <small>${t('청록색은 혈장 비결합 약물, 금색은 단백질과 결합한 약물입니다. 표식은 크게 그렸으며 개수나 속도로 농도를 읽을 수 없습니다.', 'Teal indicates unbound drug and gold marks protein-bound drug. Symbols are enlarged. Counts and speed cannot be read as concentration.')}</small>
 <details id="xp-specimen"><summary>${t('혈구와 혈장 사이의 분배 변경', 'Change cell-to-plasma partition')}</summary>
 <div class="xp-content">
 ${select('ratio', t('문헌의 해석', 'Interpretation'), { ema: t('EMA · 혈장 대비 37%', 'EMA · 37% of plasma'), mass: t('혈구에 질량의 36.8%', '36.8% of mass in cells'), whole: t('전혈 / 혈장 0.66', 'Blood / plasma 0.66'), manual: t('직접 입력', 'Enter values') })}
 <div class="xp-grid">${field('hct', t('혈구용적률', 'Hematocrit'), '0–1', F.limits.hct)}${field('cells', t('혈구 / 혈장 농도', 'Cell / plasma'), '×', F.limits.cells)}</div>
 ${controls(t, 'sample')}
 <small>${t('세 해석은 혈구용적률 0.45에서 비교합니다. 이 가정은 혈중 총량과 이동에도 반영됩니다. 단백질 결합률과 별개입니다.', 'Compare three interpretations at hematocrit 0.45. This assumption affects circulating mass and transport independently of protein binding.')}</small>
 ${cite('BALANCE', t('검체와 단위 검토', 'Sample and unit audit'))}
 </div></details></section>`;
  }
  function renal(t) {
    return `<section class="xp-card xp-inset" id="xp-kidney" hidden>
 <div class="xp-row"><h3>${t('신장으로 들어간 뒤', 'At the kidney')}</h3>
 ${btn('target', t('결합부 확대', 'View binding pocket'))}</div>
 <div id="xp-renal-data"></div>
 <small>${t('혈장 농도로부터 추가 요당을 추정한 집단 모형입니다. 소변량과 혈당 되먹임, 결합률은 추정하지 않습니다.', 'A group fit relates plasma exposure to additional urinary glucose. It omits urine volume, feedback on blood glucose and target occupancy.')}</small>
 <details id="xp-pd-settings"><summary>${t('혈당과 여과량 변경', 'Change glucose and filtration')}</summary>
 <div class="xp-content">
 ${select('sugar', t('혈당 입력', 'Glucose input'), { fixed: t('고정 혈당', 'Fixed glucose'), day: t('현재 전신의 24시간 혈당', 'Current 24 h body trace') })}
 <div class="xp-grid">${field('glucose', t('고정 혈당', 'Glucose'), 'mg/dL', [40, 400])}${field('filtration', t('절대 여과율', 'Absolute GFR'), 'mL/min', [10, 180])}</div>
 <small id="xp-day-note"></small>
 ${controls(t, 'pd')}
 </div></details>
 <details><summary>${t('신기능과 약물 제거 가설', 'Kidney function & drug removal')}</summary>
 <div class="xp-content">
 ${select('mode', t('청소율 가설', 'Clearance hypothesis'), { unchanged: t('청소율 유지', 'Unchanged'), renal: t('신장 청소율만 변경', 'Renal path only'), power: t('전체 청소율 ∝ eGFR의 세제곱근', 'Total ∝ cube root of eGFR') })}
 ${field('egfr', t('체표면적 보정 eGFR', 'Indexed eGFR'), 'mL/min/1.73 m²', [15, 120])}
 <small>${t('약물 제거에만 쓰는 조건입니다. 위의 절대 여과율과 별도로 바뀝니다. 세제곱근 가설은 다른 연구에서 평균 오차를 키웠습니다.', 'Changes drug clearance only. Absolute glucose filtration is controlled separately. The cube-root rule increased average error in another study.')}</small>
 ${controls(t, 'renal')}
 ${cite('RENAL', t('신기능 전이 오차', 'Renal transfer errors'))}
 </div></details>
 </section>`;
  }
  function tracer(t) {
    return `<section class="xp-card xp-inset" id="xp-tracer" hidden>
 <div class="xp-row"><h3>${t('가상 물질의 물성', 'Tracer inputs')}</h3>${btn('real', t('참조 약물로', 'Reference drug'))}</div>
 <small>${t('장기 혈류와 질량 보존을 적용하는 단회 가설입니다. 입력한 계수로 물질의 정체나 약효, 독성, 결합 구조를 예측할 수 없습니다.', 'Single input with conservative organ flows. These assumed rates cannot predict identity, efficacy, toxicity or a binding structure.')}</small>
 <div class="xp-grid xp-tracer-fields">${Object.entries(tracerFields(t))
   .map(([k, [name, u]]) => field('tr-' + k, name, u, E.ranges[k]))
   .join('')}</div>
 ${controls(t, 'tracer')}
 <small>${t('문맥 진입률은 간 초회 통과 전입니다. 제거 계수는 장기 안의 농도에 곱합니다. 분자량은 몰 농도 환산에만 씁니다.', 'Portal entry precedes hepatic first pass. Loss coefficients act on local concentrations. Molar mass converts units only.')}</small>
 </section>`;
  }
  function interactions(t) {
    return `<div id="xp-interactions" class="xp-study" hidden>
 <section class="xp-card xp-inset">
 <div class="xp-row"><h3>${t('병용 시점별 농도비', 'Concentration ratio over time')}</h3>
 ${select('pair', t('엠파글리플로진과 함께 사용된 물질', 'Co-exposure in the study'), pairs(t))}</div>
 <div class="xp-row"><small id="xp-pair-study"></small>${btn('pair-next-study', t('단독·병용 3D 비교 →', 'Compare in 3D →'))}</div>
 <div class="xp-stats">${readout('pair-observed', t('관측 비', 'Observed'), '×', 'xp-gold')}${readout('computed', t('청소율 모형', 'Clearance model'), '×', 'xp-mint')}${readout('diff', t('모형 − 관측', 'Model − observation'), '×')}</div>
 <div class="xp-row"><b id="xp-pair-hour"></b> <small>${t('병용 / 단독 · 점을 누르면 이동', 'Combined / alone · Select a point')}</small></div>
 ${graph('ddi', t('연구의 채혈 시간', 'Study sampling time'))}
 ${legend([
   [1, t('집단 평균의 비', 'Ratio of group means')],
   [0, t('청소율 변화만 반영', 'Clearance change only')],
 ])}
 <div class="xp-row">${btn('pair-prev', t('이전', 'Previous'))}${btn('pair-worst', t('최대 절대 오차', 'Largest absolute error'))}${btn('pair-next', t('다음', 'Next'))}</div>
 <div id="xp-pair-summary"></div>
 </section>
 <section class="xp-card xp-inset">
 <h3>${t('차이가 생기는 구간', 'Where the model misses')}</h3>
 <div id="xp-explain"></div>
 <small>${t('별도 연구의 노출 면적비를 알려준 뒤, 제거만 바꾸어 시간별 비를 재현하는지 봅니다. 앞 화면의 실험값과 독립입니다.', 'With the study area ratio supplied, can changing clearance alone recover the time profile? This replay is independent of distribution settings.')}</small>
 <div class="xp-links-row">${cite('CURATED', t('원자료와 계산', 'Data and methods'))}${cite('BALANCE', t('기전의 한계', 'Mechanistic limits'))}${btn('ddi-save', 'CSV')}</div>
 </section></div>`;
  }
  function forecasts(t) {
    const names = Object.fromEntries(Object.entries(D.trials).map(([k, v]) => [k, `PMC${k} · n=${v.n}`]));
    return `<div id="xp-forecast" class="xp-study" hidden>
 <section class="xp-card xp-inset">
 <div class="xp-row"><h3>${t('다음 채혈값 예측', 'Predict the next samples')}</h3>
 ${select('trial', t('집단 연구', 'Group study'), names)}</div>
 <small id="xp-trial-name"></small>
 <div class="xp-stats">${readout('pred', t('보정 후', 'Updated'), 'ng/mL', 'xp-mint')}${readout('prior', t('초기 모형', 'Initial'), 'ng/mL')}${readout('obs', t('집단 관측', 'Observed'), 'ng/mL', 'xp-gold')}</div>
 <div class="xp-row"><b id="xp-pr-hour"></b><small id="xp-uncertainty"></small></div>
 <div id="xp-progress" role="status"></div>
 ${graph('predict', t('예측 그래프 시간', 'Prediction time'))}
 ${legend([
   [0, t('보정과 5~95% 범위', 'Updated & 5–95%')],
   [2, t('초기 모형 · 공개한 값', 'Initial & supplied')],
   [1, t('이후의 관측', 'Later samples')],
 ])}
 <div class="xp-row">${btn('pr-worst', t('가장 큰 오차', 'Largest miss'))}${btn('pr-next', t('다음 관측', 'Next sample'))}${btn('pr-end', '24 h')}${btn('pr-save', 'CSV')}</div>
 <small>${t('논문의 그래프에서 읽은 집단 평균입니다. 입력은 소수 둘째 자리까지 표시하고 원래 추출값으로 계산합니다. 띠는 가능한 모형의 범위입니다. 개인 예측 구간으로 해석할 수 없습니다.', 'Group means were read from published charts. The display rounds the inputs. The replay retains the original estimates. The band covers model variation. It cannot quantify an individual prediction interval.')}</small>
 </section>
 <section class="xp-card xp-inset">
 <h3>${t('언제까지 관측했나요?', 'How much history is available?')}</h3>
 ${group('count', { 0: t('없음', 'None'), 1: '1 h', 2: '2 h', 3: '4 h' })}
 <div class="xp-three" id="xp-entry">${D.circuits.reveal.map((v, i) => field('in' + i, v + ' h', 'ng/mL', [0.001, 5000])).join('')}</div>
 <div class="xp-row">${btn('condition', t('관측 반영', 'Update'), 'class="xp-fill"')}${btn('restore', t('원자료 복원', 'Restore report'))}</div>
 <small id="xp-custom-warn" role="status"></small>
 <div class="xp-line"></div>
 <div id="xp-scoring"></div>
 <div class="xp-links-row">${cite('REWEIGHT', t('보정 방법', 'Reweighting'))}${btn('results', t('다른 논문에서의 결과', 'Transfer results'))}</div>
 </section>
 </div>`;
  }
  function evidence(t) {
    return `<div id="xp-evidence" class="xp-study" hidden>
  <section class="xp-card xp-inset">
   <h3>${t('다른 논문에서도 도움이 될까', 'Does it work in other studies?')}</h3>
   <p>${t('모형을 고정한 후 별도 연구팀의 2026년 공개 자료에서 시험했습니다. 시점별 평균 농도와 예측의 절대 차이를 해당 곡선의 가장 큰 관측값으로 나누고 논문별로 같은 가중치를 줬습니다. 낮을수록 좋습니다.', 'After freezing the model, we tested it against an independent 2026 collection. Absolute error at each time is scaled by the highest observed mean on that curve. Publications have equal weight. Lower is better.')}</p>
   ${group('reveal', { 1: t('1시간까지', 'Through 1 h'), 2: t('2시간까지', 'Through 2 h'), 4: t('4시간까지', 'Through 4 h') })}
   <div id="xp-external"></div>
   <small>${t('보정에 쓰지 않은 시점만 24시간까지 채점했습니다. 시점마다 포함 가능한 논문과 남은 관측값 수가 다릅니다. 숫자는 참여자가 아닌 집단 평균 개수입니다.', 'Only subsequent points through 24 h are scored. Eligible publications and remaining points change with the cutoff. Counts refer to group means, not participants.')}</small>
   <div class="xp-links-row">${cite('CURATED', t('오차와 제외 기준', 'Errors & exclusions'))}${link('10.5281/zenodo.18480677', 'Alejandro et al. 2026')}</div>
  </section>
  <section class="xp-card xp-inset">
   <h3>${t('오차를 고친 뒤 다시 검증', 'Retest a proposed correction')}</h3>
   <div id="xp-retake"></div>
   <div class="xp-links-row">${cite('RENAL', t('신기능별 재검증', 'Renal retest'))}${btn('case', t('신장 모형 열기', 'Inspect kidneys'))}</div>
  </section>
  <section class="xp-card xp-inset xp-span">
   <h3>${t('근거와 해석 범위', 'Evidence and limits')}</h3>
   <div class="xp-links-row">
   ${cite('DEVELOPMENT', t('농도·요당 보정', 'Concentration and glucose'))}
   ${cite('REGIONAL', t('혈류와 질량 보존', 'Flow & conservation'))}
   ${cite('TRANSFER', t('임상시험 등록 결과', 'Trial registry results'))}
   ${cite('REPAIR', t('흡수 지연 오차', 'Input timing'))}
   ${cite('POSE', t('결합 구조', 'Bound structure'))}
   ${cite('BALANCE', t('상호작용과 검체', 'Interactions and blood samples'))}
   ${btn('dataset', t('요약 자료 JSON', 'Summary JSON'))}
   </div>
   <small>BodyParts3D · DBCLS · CC BY 4.0 · Zake et al. (2021), S2 · CC BY 4.0 · 7VSI · wwPDB · CC0 · Niu et al. (2022)</small>
   <small>${t('시뮬레이션은 장기별 평균 농도를 가정합니다. 측정된 조직 농도, 치료 효과나 부작용 확률을 나타내지 않습니다. 연구들 사이에 모집단, 식사, 분석법 차이가 있습니다.', 'Simulated tissues represent assumed compartment means. Tissue measurements, clinical efficacy and adverse-event probabilities are unavailable. Populations, meals and assays differ between studies.')}</small>
  </section>
 </div>`;
  }
  function markup({ t }) {
    return `<div id="xp-shell">
 <nav class="xp-row">${group('tab', tabs(t))}<small class="xp-only">${t('집단 연구용', 'Group research')}</small></nav>
 <div id="xp-source" popover="auto" aria-label="${t('연구 출처', 'Study sources')}">
 <div class="xp-row"><h3>${t('연구 출처', 'Study sources')}</h3>${btn('source-close', t('닫기', 'Close'))}</div>
 <div id="xp-bibliography"></div>
 </div>
 <div id="xp-alert" role="alert" hidden></div>
 <div id="xp-pairing">${stage(t)}
 <div id="xp-panel">${trace(t)}${sitePanel(t)}${blood(t)}${renal(t)}${tracer(t)}
 <div id="xp-actions" class="xp-row"><small id="xp-check"></small><div class="xp-tools">${btn('reset', t('실험 초기화', 'Reset lab'))}${btn('save', 'CSV')}</div></div>
 </div></div>
 ${interactions(t)}${S.ExposureCirculationUI.markup(t)}${S.ExposureCourseUI.markup(t)}${S.ExposurePetUI.markup(t)}${S.ExposurePairedUI.markup(t)}${S.ExposureResponseUI.markup(t)}${S.TrialView.markup(t)}${forecasts(t)}${S.ExposureReview.markup(t)}${S.ExposureRoutesUI.markup(t)}${evidence(t)}
 <small id="xp-caution">${t('연구용 시뮬레이션입니다. 개인의 진단, 투약, 병용 판단에 사용할 수 없습니다.', 'Research simulation. Unsuitable for diagnosis, dosing or decisions about combining medicines.')}</small>
 </div>`;
  }
  S.ExposureView = Object.freeze({
    markup,
    tabs,
    organs,
    layers,
    btn,
    group,
    select,
    graph,
    pairs,
    tracerFields,
    flowFields,
    link,
    row,
    cite,
    table,
    legend,
  });
})(globalThis.HWMStudio);
