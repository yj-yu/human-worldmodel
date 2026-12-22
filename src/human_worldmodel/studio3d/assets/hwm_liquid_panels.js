/* Liquid-order workspace. Keep visit means and held-person errors distinct. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView,
    L = S.Liquid,
    db = S.LiquidData;
  const fields = {
    glucose: ['혈당 변화', 'Glucose change', 'mg/dL', 1],
    insulin: ['인슐린 변화', 'Insulin change', 'µU/mL', 1],
    stomach: ['위 잔량', 'Stomach', 'g', 2],
    intestine: ['소장 잔량', 'Intestine', 'g', 2],
    systemicRate: ['혈중 유입', 'Appearance', 'g/min', 3],
    absorbed: ['누적 흡수', 'Uptake to date', 'g', 2],
  };
  const label = (key, t) => t(...fields[key].slice(0, 2));
  const fmt = (v, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? (0).toFixed(d) : v.toFixed(d).replace('-', '−'));
  const signed = (v, d = 2) => (v > 0 && v >= 0.5 * 10 ** -d ? '+' : '') + fmt(v, d);

  const button = (id, text, content = text, extra = '') =>
    `<button type="button" data-lo="${id}" title="${text}" aria-label="${text}" ${extra}>${content}</button>`;
  const action = (id, title, img) => button(id, title, icon(img, 15));
  function tabs(t) {
    return `<div class="lo-toggle lo-tabs">${['plan', 'fit', 'score'].map((id, i) => button('tab-' + id, [t('조건', 'Inputs'), t('속도 학습', 'Fit rates'), t('공개 검증', 'Evaluation')][i])).join('')}</div>`;
  }
  function arm(t, id) {
    const fast = id === 'F';
    const title = fast ? t('위가 빠른 쪽', 'Faster stomach') : t('소장이 빠른 쪽', 'Faster intestine');
    return `<section class="lo-arm" data-side="${id}">
 <div class="lo-arm-head"><b>${id}</b><span id="lo-name-${id}">${title}</span></div>
 <div id="lo-stage-${id}" class="lo-stage" tabindex="0" role="group" aria-label="${id} · ${t('위와 십이지장 3D · 드래그 또는 화살표로 함께 회전', 'Stomach and duodenum · Drag or use arrows to turn both')}"></div>
 <div class="lo-arm-foot">
 <div><span>${t('위', 'Stomach')}</span><strong id="lo-g-${id}"></strong></div>
 <div><span>${t('소장', 'Intestine')}</span><strong id="lo-i-${id}"></strong></div>
 </div></section>`;
  }
  function strip(t) {
    return `<div class="lo-preview">
 <div class="lo-row lo-camera">
  <div class="lo-toggle">
    ${button('wall', t('절개', 'Cutaway'))}
    ${button('outer', t('혈관', 'Vessels'))}
  </div>
  <small id="lo-geometry"></small>
  <div class="lo-strip">${button('minus', t('축소', 'Zoom out'), '−')}${button('plus', t('확대', 'Zoom in'), '+')}${action('home', t('시점 복원', 'Reset camera'), 'reset')}</div>
 </div>
 <div class="lo-pair">${arm(t, 'F')}${arm(t, 'S')}</div>
 <div class="lo-row lo-caption"><small>${t('주황색은 전체 입력량 중 남은 비율 · 기준 크기 고정', 'Amber shows the share of total input remaining · Fixed anatomy')}</small></div>
 <div class="lo-time">
  <div class="lo-strip">${action('back', t('5분 전', 'Back 5 min'), 'back')}${action('play', t('시간 재생', 'Play timeline'), 'play')}${action('forward', t('5분 후', 'Forward 5 min'), 'forward')}</div>
  <input id="lo-clock" type="range" min="0" step="1" aria-label="${t('입력 시작부터 경과 분', 'Minutes from time zero')}">
  <output id="lo-minute" for="lo-clock"></output>
 </div>
 <div class="lo-charts">
  <div class="lo-row">
   <select id="lo-metric" aria-label="${t('비교할 수치', 'Compare metric')}">${Object.keys(fields)
     .map((k) => `<option value="${k}">${label(k, t)}</option>`)
     .join('')}</select>
   <span class="lo-focus"><b data-side="F" id="lo-left"></b><b data-side="S" id="lo-right"></b></span>
   <small id="lo-gap"></small>
  </div>
  <div id="lo-plot"></div>
  <div id="lo-selection" hidden></div>
 </div>
 </div>`;
  }
  function range(id, title, min, max, step = 1) {
    const unit = { amount: 'g', delay: 'min', duration: 'min', capacity: 'kcal/min' }[id];
    const result = unit
      ? `<label class="lo-edit"><input type="number" aria-label="${title} · ${unit}" data-set="${id}" id="lo-num-${id}" step="${id === 'amount' ? 'any' : step}" inputmode="${step < 1 ? 'decimal' : 'numeric'}"><small>${unit}</small></label>`
      : `<output for="lo-${id}" id="lo-out-${id}"></output>`;
    return `<div class="lo-range"><label for="lo-${id}">${title}</label><input type="range" id="lo-${id}" min="${min}" max="${max}" step="${step}">${result}</div>`;
  }
  function plan(t) {
    const hint = t('한 구간, 2분으로 바꾸기', 'Replace schedule with one 2 min load');
    return `<h3>${t('같은 혈당, 다른 위 잔량', 'Same glucose, different stomach contents')}</h3>
 <p>${t('두 모델의 위·소장 속도를 서로 바꿨습니다. 10 g에서 위 잔량을 비교한 뒤, 75 g을 선택하고 섭취 시간을 늘려 보세요.', 'The two models swap the rates of the stomach and intestine. Compare the stomach at 10 g, then select 75 g and slow the input.')}</p>
 <div class="lo-row"><b>${t('2분 입력', '2 min input')}</b><div class="lo-toggle">${[10, 25, 75].map((v) => button('load-' + v, hint + ' · ' + v + ' g', v + ' g')).join('')}</div></div>
 <section class="lo-box">
  <div class="lo-row"><select id="lo-meal" aria-label="${t('입력 구간', 'Input period')}"></select>
    <div class="lo-strip">${button('add', t('구간 추가', 'Add input'), t('+ 추가', '+ Add'))}${button('remove', t('구간 삭제', 'Delete input'), t('삭제', 'Delete'))}</div>
  </div>
  ${range('amount', t('포도당', 'Glucose'), 0.1, 360, 0.1)}
  ${range('duration', t('소요 시간', 'Duration'), 1, 120)}
  ${range('delay', t('시작 시각', 'Start'), 0, 1439)}
  <div id="lo-track"></div>
  <small id="lo-error" role="alert" hidden></small>
  <div class="lo-row"><small id="lo-total"></small>${button('round', t('입력 기록 초기화', 'Reset inputs'), t('기본 조건', 'Reset inputs'))}</div>
 </section>
 ${range('capacity', t('위 배출 상한', 'Delivery cap'), 1, 4, 0.1)}
 <div id="lo-status"></div>
 <div class="lo-row"><b>${t('두 속도의 공통 배율', 'Common rate scale')}</b>${button('apply', t('학습값 복원', 'Use fitted scale'))}</div>
 ${range('scale', 'q', 0.3, 1.25, 0.01)}
 <div id="lo-rates"></div>
 <p>${t('이 실험은 공복에서 시작합니다. 현재 전신의 식사나 신장 설정은 바뀌지 않습니다.', 'This fasted experiment leaves meals and kidney settings in the whole-body run unchanged.')}</p>
 <div class="lo-row lo-actions">${btn('liquid-csv', t('모의 경로 두 개를 분 단위로 저장', 'Export both simulated paths'), t('모의값 CSV', 'Simulation CSV'))}${btn('absorption-lab', t('현재 전신의 소장 융모', 'Villi in current whole-body run'), icon('lens', 15) + t('전신의 융모 3D', 'Villi in body'))}</div>`;
  }
  function inputs(t, dose) {
    const train = dose === 10;
    return `<fieldset class="lo-readings"><legend>${dose} g · ${train ? t('배율 학습', 'Fit scale') : t('두 순서 중 선택', 'Choose an order')}</legend>
 <div>${L.times.map((m) => `<label>+${m}<input type="number" aria-label="${dose} g · +${m} min · mg/dL" id="lo-y${dose}-${m}" inputmode="decimal" step="any" min="-1000" max="1000" required></label>`).join('')}</div>
 <div class="lo-row">${button('reset-' + dose, t('공개 평균 복원', 'Restore means'))}
 ${button('fit-' + dose, train ? t('다시 학습', 'Fit again') : t('순서 비교', 'Compare orders'), undefined, 'class="lo-primary"')}</div>
 <div id="lo-ready-${dose}" role="status"></div></fieldset>`;
  }
  function fit(t) {
    return `<h3>${t('어떤 속도 조합이 맞을까', 'Which rates fit the data?')}</h3>
 <p>${t('시간은 분, 수치는 공복 대비 혈당 변화량입니다. 공개 평균을 고쳐 가상 관측을 만들 수 있습니다. 입력은 기기 안에서만 계산합니다.', 'Minutes and glucose changes from fasting. Edit the study means to try hypothetical observations. Values stay on this device.')} <b>mg/dL</b></p>
 <p>${t('학습과 선택에는 시작 시점부터 2분간, 상한 4 kcal/min을 적용합니다. 재생 조건과 별개입니다.', 'Fitting and selection always use two minutes from time zero and 4 kcal/min, independent of playback.')}</p>
 ${inputs(t, 10)}
 <div class="lo-box" id="lo-landscape">
 <div class="lo-row"><b>${t('10 g 평균 곡선 오차', '10 g curve error')}</b><small>RMSE · mg/dL</small></div>
 <div id="lo-heat" role="group" aria-label="${t('속도 조합에 따른 오차', 'Error by rate pair')}"></div>
 <div class="lo-row lo-actions">${button('fixed', t('비율 고정', 'Fixed ratio'))}${button('free', t('두 속도 학습', 'Fit both rates'))}</div>
 <div id="lo-fit-info"></div>
 <p>${t('칸을 눌러 속도를 바꿔 보세요. 고정 비율은 96개 배율을 비교합니다. 두 속도를 따로 맞추면 가능한 171쌍의 순서를 바꿔도 10 g 오차가 같습니다.', 'Select a cell to try a rate pair. The fixed ratio compares 96 scales. When fitting both rates, each of the 171 pairs has the same 10 g error in either order.')}</p>
 </div>
 ${inputs(t, 25)}
 <p>${t('한 평균 곡선에서 오차가 작아져도 한 사람의 체질을 알아냈다고 할 수 없습니다. 75 g 기록은 공개 검증 탭에서 따로 채점합니다.', 'A smaller error on a mean curve cannot identify an individual mechanism. The 75 g outcomes are scored separately under Evaluation.')}</p>`;
  }
  function markup({ t }) {
    return `<div id="w-liquid">
 ${strip(t)}
 <section class="lo-panel">
  <div class="lo-header">
   <div class="lo-row"><small>${t('공개 실험 재분석 · 진단용 아님', 'Study reanalysis · No clinical use')}</small>
    <select id="lo-group" aria-label="${t('연구 집단', 'Study group')}"><option value="first">${t('집단 1', 'Group 1')} · 63.58 kg</option><option value="second">${t('집단 2', 'Group 2')} · 112.13 kg</option></select>
   </div>${tabs(t)}
  </div>
  <div id="lo-scroll"><div id="lo-plan">${plan(t)}</div><div id="lo-fit" hidden>${fit(t)}</div><div id="lo-score" hidden></div></div>
 </section>
 </div>`;
  }
  function score(t, group) {
    const row = db[group],
      g = row.score,
      h = row.otherScores,
      c = db.control;
    const measures = [
      ['selected', t('내 25 g 기록', 'Own 25 g visit')],
      ['blend', t('두 예측 평균', 'Equal blend')],
      ['others', t('다른 사람 기록', 'Other people')],
      ['default', t('전신 기본값', 'Default drink')],
      ['noChange', t('변화 없음', 'No change')],
    ];
    const [lo, hi] = g.conditional95;
    return `<h3>${t('두 번째 기록이 도움이 됐을까', 'Did another visit help?')}</h3>
 <p>${t('과거 연구의 참가자별 평가입니다. 입력을 고쳐도 이 결과는 그대로입니다. 위관을 통해 서로 다른 날 300 mL씩 주입한 기록을 썼습니다.', 'Fixed, per-person results from the published experiment. Your edits do not alter them. Each 300 mL load was given into the stomach on a different day.')}</p>
 <ol>
 <li><b>10 g</b> · ${t('본인을 뺀 11명에게서 공통 배율을 학습했습니다.', 'Fit the shared scale on 11 other people.')}</li>
 <li><b>25 g</b> · ${t('본인의 혈당 변화로 순서를 골랐습니다.', 'Use this person’s glucose change to choose the order.')} F ${row.choices.F} / S ${row.choices.S}</li>
 <li><b>75 g</b> · ${t('다른 날의 변화를 예측했습니다.', 'Predict changes on another day.')} n = ${g.people}</li>
 </ol>
 <div class="lo-result"><small>${t('선택 오차 − 두 예측 평균의 오차', 'Selection error − equal blend error')}</small>
 <strong>${signed(g.selectedMinusBlend, 3)} mg/dL</strong>
 <div>95% · [${signed(lo, 3)}, ${signed(hi, 3)}]</div>
 <div>${t('개선', 'Better')} ${g.better}　${t('동일', 'Same')} ${g.same}　${t('악화', 'Worse')} ${g.worse}</div>
 </div>
 <p>${group === 'first' ? t('주 분석에서 개선 여부는 불확실했습니다. 기본값이 두 방법보다 오차가 작았습니다.', 'The primary result is inconclusive. The default had lower error than either method.') : t('두 번째 집단은 추가 분석입니다. 평균보다는 조금 나아졌지만 다른 사람들로 고른 순서의 오차가 더 작았습니다.', 'Secondary group only. Selection beat the blend by a little. Choosing from other people had even lower error.')}</p>
 <table><caption>${t('평균 절대 오차 · 작을수록 좋음', 'Mean absolute error · Lower is better')}</caption><thead><tr><th>${t('방법', 'Method')}</th><th>75 g<br>${t('혈당', 'Glucose')}</th><th>75−25 g<br>${t('차이', 'Contrast')}</th><th>75 g<br>${t('인슐린', 'Insulin')}</th></tr></thead><tbody>
 ${measures.map(([k, title]) => `<tr><th>${title}</th><td>${fmt(g.mae[k])}</td><td>${fmt(h.glucoseDifference[k])}</td><td>${fmt(h.insulin[k])}</td></tr>`).join('')}</tbody></table>
 <p>${t('혈당과 두 날의 혈당 차이는 mg/dL, 인슐린은 µU/mL입니다. 95% 구간은 예측을 고정하고 사람 단위로 10,000회 재추출한 범위입니다.', 'Glucose and its two-visit contrast use mg/dL. Insulin uses µU/mL. The conditional 95% interval uses 10,000 person resamples of fixed forecasts.')}</p>
 <h3>${t('위 안에 얼마나 오래 남을까', 'How long does it stay?')}</h3>
 <p>${t('두 속도를 따로 학습한 경우', 'Fitting both rates separately')} ${row.diagonal}/${g.people} ${t('회 모두 두 값이 같은 상한에 닿았습니다.', 'folds reached the same upper boundary for both rates.')}</p>
 <p>${t('별도의 50 g 실험에서 위에 남은 표지 물질이 절반이 되는 데 평균', 'In a separate 50 g study, mean time to half gastric tracer retention was')} <b>${c.meanMinutes} ± ${c.seMinutes} min</b> (SE, n = ${c.participants}). ${t('첫 집단 모델의 잔량 반감기', 'First cohort model mass half-time')} F ${fmt(c.massHalfTime.F)} / S ${fmt(c.massHalfTime.S)} min. ${t('연령과 측정법이 다르고 오차가 커 개인의 장기 기능을 추정할 수 없습니다.', 'Ages and measures differ. The discrepancy limits interpretation of individual organ states.')}</p>
 <details><summary>${t('공개 논문과 데이터', 'Studies and data')}</summary>
 <p>Meyer-Gerspach et al. · 2016<br><code>10.1371/journal.pone.0150803</code><br><code>10.6084/m9.figshare.2743669.v2</code></p>
 <p>Pham et al. · 2019<br><code>10.3390/nu11112666</code></p></details>`;
  }
  S.LiquidPanels = Object.freeze({ markup, score, fields, label, fmt, signed, button });
})(globalThis.HWMStudio);
