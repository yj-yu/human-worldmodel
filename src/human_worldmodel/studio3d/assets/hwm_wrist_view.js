/* All markup here comes from the packaged lexicon. Free text and
 * uploaded measurements are handled by the controller as data only. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    M = S.WristModel,
    W = S.WristWorld;
  const when = (k, title, body = title, cls = '') =>
    `<button type="button" data-wfc="${k}" aria-label="${title}" title="${title}" class="${cls}">${body}</button>`;
  const glyph = (k, txt, sym) => when(k, txt, icon(sym, 17));
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const option = (k, txt) => `<option value="${k}">${txt}</option>`;
  const pack = (id, values, labels) =>
    `<select id="wfc-${id}">${values.map((key, i) => option(key, labels[i])).join('')}</select>`;
  const title = (t) => t('손목 예측 · 다음 한 시간', 'Wrist forecast · The next hour');
  const names = (t) => [
    t('혈당', 'Glucose'),
    t('맥박', 'Pulse'),
    t('손목 온도', 'Wrist temp.'),
    t('전도도', 'Conductance'),
  ];
  const doses = (t) => [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein')];
  const gapNames = (t) => [
    t('온도와 전도도', 'Both signals'),
    t('모두 가리기', 'Neither'),
    t('온도만', 'Temperature only'),
    t('전도도만', 'Conductance only'),
    t('앞 30분', 'First half hour'),
    t('뒤 30분', 'Last half hour'),
  ];
  const comparisons = (t) => [
    t('피부 신호 제외', 'Hide skin signals'),
    t('앞으로 먹을 양 변경', 'Change planned portions'),
    t('모든 식사 기록 제외', 'Hide all food logs'),
    t('맥박 공백 해제', 'Restore recent pulse'),
    t('혈당 이력 제외', 'Hide glucose history'),
    t('식사 시계 · 혈당', 'Meal clock · Glucose'),
    t('미래 식사 정보', 'Future meal details'),
  ];
  const format = (v, j) => (v == null ? '—' : v.toFixed([1, 1, 2, 3][j]));
  const signed = (v, j) => (v === null ? '—' : (v > 0 ? '+' : '') + format(v, j));
  const minute = (v, t) => (v === 0 ? t('지금', 'Now') : (v > 0 ? '+' : '') + v + t('분', ' min'));
  function control(t) {
    const namesList = names(t);
    namesList[3] = t('전도도', 'EDA');
    return `<div id="wfc-preview">
    <div class="wfc-body">
      <div class="wfc-scene">
        <div id="wfc-stage" role="group" aria-label="${t('시계 · 방향키로 회전, 더하기와 빼기로 확대 또는 축소', 'Watch. Rotate with arrows, zoom with plus and minus')}" tabindex="0"></div>
        <div class="wfc-pin"><b id="wfc-pin">A</b><span id="wfc-device"></span></div>
        <div class="wfc-buttons">
          ${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}
          ${glyph('hand', t('팔 전체', 'Forearm'), 'hand')}${glyph('home', t('시야 초기화', 'Reset camera'), 'reset')}
        </div>
        <div class="wfc-buttons wfc-bottom">${when('sourceA', t('시계에 A 표시', 'A on dial'), 'A')}${when('sourceB', t('시계에 B 표시', 'B on dial'), 'B')}</div>
      </div>
      <div class="wfc-chart">
         ${S.MealClockView.summary(t)}
         <div id="wfc-signals">${rows(4, (i) => `<button type="button" data-wfc="axis${i}" style="--wfc-fg:${S.WristStage.colors[i]}"><span>${namesList[i]}</span><b id="wfc-level${i}"></b><small>${M.units[i]}</small></button>`)}</div>
         <div class="wfc-pair">
          <span id="wfc-point"></span><b id="wfc-a"></b><b id="wfc-b"></b>
          <strong id="wfc-diff"></strong>
         </div>
         <div class="wfc-plot"><svg id="wfc-graph" tabindex="0" role="group" aria-label="${t('이력과 예측 · 좌우 키로 시간 이동, 위아래로 이전 값 조절', 'History and forecast. Left and right move in time. Up and down change a past value.')}"></svg></div>
         <div class="wfc-time">${glyph('play', t('한 시간 재생', 'Play hour'), 'play')}<input id="wfc-tick" type="range" min="0" max="11" value="2" aria-label="${t('예측할 시각', 'Forecast time')}">
           ${[15, 30, 60].map((v) => when('go' + v, minute(v, t), '+' + v)).join('')}
         </div>
         <span id="wfc-history-note"></span>
      </div>
    </div>
    <div class="wfc-switch">
       <div class="wfc-controls">
         <label>${t('B에서 바꿀 조건', 'Compare B by')}${pack('mode', S.WristSession.modes, comparisons(t))}</label>
         ${S.MealClockView.fields(t)}
         <label>${t('A의 피부 신호', 'Skin in A')}${pack('skin', M.skinModes, gapNames(t))}</label>
         <label>${t('최근 맥박 공백', 'Hide recent pulse')}<select id="wfc-gap">${rows(12, (i) => option(i, i ? i * 5 + t('분', ' min') : t('없음', 'None')))}</select></label>
         <div class="wfc-flags">
            <label><input id="wfc-glucose" type="checkbox">${t('혈당 이력', 'CGM history')}</label>
            <label><input id="wfc-diary" type="checkbox">${t('식사 기록', 'Food log')}</label>
         </div>
       </div>
       ${S.MealClockView.controls(t)}
       <div id="wfc-dose">
         <label for="wfc-portion">${t('B 식사량', 'B portions')}</label>
         <input type="range" id="wfc-portion" min="0" max="200" step="1" value="0">
         <output id="wfc-percent" for="wfc-portion">0%</output>
         ${when('meals', t('식사 편집', 'Edit meals'))}
       </div>
       <p id="wfc-summary"></p>
       <div class="wfc-legend"><span id="wfc-in"></span>${when('history', t('기록 편집', 'Edit history'), icon('edit', 14) + t('기록 편집', 'Edit history'))}</div>
    </div>
  </div>`;
  }
  function input(t) {
    const label = names(t);
    const range = (j) => M.lower[j] + '–' + M.upper[j] + ' ' + M.units[j];
    return `<div id="wfc-edit" hidden>
 <section class="wfc-history">
   <div class="wfc-row"><h3>${t('직전 한 시간', 'Previous hour')}</h3>
    <div class="wfc-actions">
       ${when('template', t('빈 CSV 양식', 'CSV template'), icon('cloud', 15) + t('양식', 'Template'))}
       ${when('load', t('CSV 열기', 'Open CSV'), icon('folder', 15) + t('CSV 열기', 'Open CSV'))}
       <input hidden type="file" id="wfc-csv" accept=".csv,text/csv">
    </div>
   </div>
   <p>${t('시각은 각 5분 구간이 끝나는 때입니다. 빈칸은 결측이며 어두운 칸은 A에 쓰이지 않습니다.', 'Times mark the ends of five-minute bins. Blank cells are missing. Dimmed values are hidden from A. EDA is skin conductance.')}</p>
   <table><thead><tr><th scope="col">${t('분', 'min')}</th>${rows(4, (j) => `<th scope="col">${j === 2 ? t('손목 온도', 'Temp.') : j === 3 ? t('전도도', 'EDA') : label[j]}<small>${M.units[j]}</small></th>`)}</tr></thead>
   <tbody>${rows(12, (i) => `<tr><th scope="row">${W.offset(i)}</th>${rows(4, (j) => `<td><input type="number" aria-label="${minute(W.offset(i), t) + ' ' + label[j] + ' ' + range(j)}" title="${range(j)}" inputmode="decimal" id="wfc-x-${i}-${j}" data-hist="${i},${j}" min="${M.lower[j]}" max="${M.upper[j]}" step="any"></td>`)}</tr>`)}</tbody></table>
   <div class="wfc-fill"><label for="wfc-signal">${t('전체 구간에 적용', 'Set all bins')}</label>${pack('signal', [0, 1, 2, 3], label)}<input id="wfc-value" type="number" step="any" inputmode="decimal" aria-label="${t('가정한 값', 'Assumed level')}">${when('fill', t('채우기', 'Fill'))}</div>
   <details><summary>${t('CSV와 개인정보', 'CSV and privacy')}</summary>
    <p>${t('8,192바이트 이하 UTF-8 CSV. 양식의 12행과 단위를 유지하고, 맥박 값은 최소 한 개 남겨 주세요. 불러오면 전신에서 가져온 값과 식사 기록을 이 실험에서 지웁니다. 창을 닫으면 입력도 사라집니다.', 'UTF-8 CSV, at most 8,192 bytes. Keep the template’s 12 rows and units, including at least one pulse. Loading replaces the simulated history and clears meals in this experiment. Closing discards edits.')}</p>
    <p>${label.map((s, j) => s + ' ' + range(j)).join(' · ')}</p>
   </details>
 </section>
 <section class="wfc-schedule">
   <h3>${t('다음 한 시간의 식사', 'Food in the next hour')}</h3>
   <p>${t('먹기 시작할 5분 구간을 고르세요. 한 구간에 여러 끼가 있으면 영양소를 더합니다.', 'Choose the five-minute bin in which eating starts. Meals in a bin are added together.')}</p>
   <label>${t('시작 시각', 'Start time')}<select id="wfc-bin">${rows(12, (i) => option(i, minute(i * 5, t) + ' – ' + minute(i * 5 + 5, t)))}</select></label>
   <div class="wfc-nutrition">${rows(3, (j) => `<label for="wfc-grams${j}">${doses(t)[j]} (g)<input id="wfc-grams${j}" type="number" step="any" inputmode="decimal" min="0" max="${j === 0 ? 500 : 300}"></label>`)}</div>
   <div class="wfc-actions">${when('add', t('이 구간에 적용', 'Set this meal'), undefined, 'wfc-accent')}${when('drop', t('이 구간 삭제', 'Clear bin'))}</div>
   <div id="wfc-list"></div>
   <p>${t('한 구간에서 탄수화물 150 g, 지방 60 g, 단백질 75 g까지만 반영합니다. 양을 바꾸는 비교에서 B가 0%면 지금부터 식사 기록이 없는 계획입니다.', 'Per bin, the network accepts up to 150 g carbs, 60 g fat and 75 g protein. In portion mode, 0% in B means no planned meals from now on.')}</p>
   ${when('back', t('두 예측으로 돌아가기', 'Back to forecasts'), icon('chart', 17) + t('두 예측 보기', 'See forecasts'), 'wfc-accent')}
 </section>
 </div>`;
  }
  function markup({ t }) {
    return `<section id="wfc-root">
 <div class="wfc-head"><div class="wfc-group">
 ${[t('두 예측', 'Forecasts'), t('기록과 식사', 'Inputs'), t('외부 시험', 'Evaluation')].map((s, i) => when('tab' + i, s)).join('')}</div>
 <div class="wfc-actions">${when('clear', t('처음으로', 'Reset'), icon('reset', 15) + '<span>' + t('초기화', 'Reset') + '</span>')}
 ${when('save', t('예측 CSV 저장', 'Save forecasts as CSV'), icon('cloud', 15) + '<span>CSV</span>')}</div></div>
 <div id="wfc-live">
   <div class="wfc-top">
     <div class="wfc-text"><input type="text" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" id="wfc-line" autocomplete="off" spellcheck="false" placeholder="${t('맥박 78 피부 온도 33 전도도 0.7 초코파이 두 개', 'Pulse 78, wrist temp 33, EDA 0.7, eat a sandwich')}" aria-label="${t('가정할 값과 앞으로 먹을 음식', 'Assumed levels and food plan')}">${when('apply', t('실험에 적용', 'Apply to lab'), t('적용', 'Apply'), 'wfc-accent')}</div>
     <div id="wfc-origin"></div>
   </div>
   <p id="wfc-message" role="status" hidden></p><p id="wfc-bound" hidden></p>
   ${control(t)}
   ${input(t)}
   <div class="wfc-foot">
     <ul id="wfc-alert"></ul>
     <p id="wfc-limits"></p>
     <p>${t('전신 일정은 유지됩니다. 혈당 측정에는 별도 센서가 필요합니다. 이 예측은 진단이나 운동·투약 결정에 사용할 수 없습니다.', 'The body schedule stays unchanged. Glucose requires a separate sensor. Forecasts are unsuitable for diagnosis, exercise or medication decisions.')}</p>
   </div>
 </div>
 <div id="wfc-results" hidden>${S.MealClockStudy.mark(t)}<div id="wfc-original">${S.WristEvidence.markup(t)}</div></div>
 </section>`;
  }
  S.WristView = Object.freeze({
    title,
    markup,
    when,
    glyph,
    rows,
    option,
    pack,
    names,
    doses,
    gapNames,
    comparisons,
    format,
    signed,
    minute,
  });
})(globalThis.HWMStudio);
