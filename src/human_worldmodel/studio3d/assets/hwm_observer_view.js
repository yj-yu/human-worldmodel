/* Only fixed label strings and finite model outputs become markup.
 * User-entered text is never rendered as HTML or sent to a service. */
(function (S) {
  'use strict';
  const M = S.Observer,
    V = S.WorldView,
    C = S.ObserverScene;
  const num = (x) => x.toFixed(2),
    signed = C.nfmt;
  const units = ['mg/dL', 'µIU/mL'];
  const labels = (t) => [t('혈당', 'Glucose'), t('인슐린', 'Insulin')];
  const rules = (t) => ({
    replace: t('검사값 교체', 'Replace'),
    correct: t('학습 보정', 'Learned'),
    diagonal: t('같은 항목만 보정', 'Same assay only'),
    preserve: t('갱신 생략', 'Keep forecast'),
    zero: t('차이가 0', 'Zero difference'),
    start: t('식전 값 유지', 'Carry premeal'),
    hour: t('60분 값 유지', 'Carry 60 min'),
  });
  const diets = (t) => [
    t('고단백', 'High protein'),
    t('표준식', 'Standard'),
    t('고탄수화물', 'High carbohydrate'),
    t('고지방', 'High fat'),
  ];
  const periods = (t) => [t('저녁 − 점심', 'Dinner − lunch'), t('점심 − 아침', 'Lunch − breakfast')];
  const methodNames = (t) => [
    t('연속 예측 학습', 'Rollout fit'),
    t('한 시간씩 학습', 'Hourly fit'),
    t('매 시점 재시작', 'Measured restarts'),
  ];
  const meals = (t) => [t('점심', 'Lunch'), t('저녁', 'Dinner')];
  const title = (t) => t('같은 식사, 다른 반응', 'Same meal, different response');
  const button = (k, text, label = text) =>
    `<button type="button" data-ob="${k}" aria-label="${label}" title="${label}">${text}</button>`;
  const options = (values, items, index = 0) =>
    values.map((v, i) => `<option value="${v}"${i === index ? ' selected' : ''}>${items[i]}</option>`).join('');
  const toggle = (id, items, label) =>
    `<div class="ob-options" role="group" aria-label="${label}" id="ob-${id}">${items.map((v, i) => button(id + '-' + i, v)).join('')}</div>`;
  function markup({ t }) {
    const names = labels(t),
      sides = meals(t);
    const when = [t('식전', 'Premeal'), t('60분', '60 min')];
    const input = (side, j) => {
      const [lo, hi] = M.limits[j % 2];
      return `<input id="ob-n-${side}-${j}" data-field="${side}-${j}" type="number" step="any" inputmode="decimal" autocomplete="off" min="${lo}" max="${hi}" aria-label="${sides[side]} ${when[j >> 1]} ${names[j % 2]} (${units[j % 2]})" required>`;
    };
    return `<section id="ob-root">
      <div class="ob-bar">
        ${toggle('tab', [t('가상 실험', 'Try values'), t('실측 평가', 'Study data')], t('화면', 'Mode'))}
        <select id="ob-method" aria-label="${t('HuMet 학습법', 'HuMet fitting method')}">${options(M.methods, methodNames(t))}</select>
        ${V.btn('observer-csv', t('현재 표 CSV로 저장', 'Save the current comparison as CSV'), V.icon('data', 15) + '<span>CSV</span>', 'ob-download')}
      </div>
      <div id="ob-trial">
       <div class="ob-left">
        <div class="ob-head">
         <div><small>${t('120분 예측 · 저녁 − 점심', '120 min forecast · Dinner − lunch')}</small>
         <h3 id="ob-title"></h3></div>
         ${toggle('target', names, t('예측 항목', 'Prediction'))}
        </div>
        <section class="ob-figure">
         <div class="ob-focus">
          <div id="ob-probe"></div>
          ${button('home', V.icon('rotate', 16), t('시점 초기화', 'Restore camera'))}
         </div>
         <canvas id="ob-space" tabindex="0" role="img" aria-describedby="ob-drag"></canvas>
         <div class="ob-keys" role="group" aria-label="${t('예측면 표시', 'Forecast surfaces')}">
          ${button('show-both', t('함께 보기', 'Both'))}
          ${button('show-replace', rules(t).replace)}
          ${button('show-correct', rules(t).correct)}
         </div>
        </section>
        <small id="ob-drag">${t('점을 끌어 60분 값을 바꾸고, 빈 곳을 끌어 회전하세요. 흰 선에서는 두 예측이 같습니다.', 'Drag the marker to set readings or drag the field to rotate. White crossings mark equal predictions.')}</small>
        <div id="ob-compare"></div>
        <div class="ob-flag" id="ob-floor" role="status" hidden></div>
       </div>
       <div class="ob-right">
        <div class="ob-inline"><h4>${t('검사값 입력', 'Lab inputs')}</h4>${button('reset', t('예시 복원', 'Reset example'))}</div>
        <div class="ob-entry">
          <small>${t('그래프에서 바꿀 끼니', 'Edit on plot')}</small>
          ${toggle('side', sides, t('기준 식사', 'Active meal'))}
          ${[0, 1, 2, 3].map((j) => `<div class="ob-field"><span>${when[j >> 1]} ${names[j % 2]}</span><small>${units[j % 2]}</small></div>${input(0, j)}${input(1, j)}`).join('')}
        </div>
        <div class="ob-sliders">
          ${names.map((n, j) => `<label><span id="ob-scale-${j}"></span><input type="range" id="ob-slider-${j}" min="${M.limits[j][0]}" max="${M.limits[j][1]}" step="0.1"></label>`).join('')}
        </div>
        <div class="ob-inline ob-action">
         ${button('match', t('점심을 저녁에 복사', 'Copy lunch to dinner'))}
         ${button('confirm', t('예측값과 일치', 'Use forecast'), t('선택한 끼니의 60분 검사값을 예측값과 같게', 'Set the selected meal’s readings to the one-hour forecasts'))}
        </div>
        <div class="ob-ask">
         <input type="text" autocapitalize="off" id="ob-input" autocomplete="off" maxlength="800" aria-label="${t('두 끼의 혈당과 인슐린', 'Assays at each meal')}" placeholder="${t('저녁 혈당 120 인슐린 50', 'Dinner glucose 120 insulin 50')}">
         ${button('apply', t('입력', 'Apply'))}
        </div>
        <small id="ob-message" role="status"></small>
        <div class="ob-train">
         <div class="ob-inline">
          <label for="ob-penalty">${t('보정 계수 학습', 'Refit correction')}</label>
          <select id="ob-penalty">${options(
            M.doses,
            M.doses.map((x) => 'λ = ' + x + (x === 1 ? t(' · 기준', ' · fixed') : '')),
            1,
          )}</select>
         </div>
         <div id="ob-learning"></div>
         <details><summary>${t('계산과 가정', 'Calculation and assumptions')}</summary>
          <p>${t('각 끼니를 같은 영양 음료 입력으로 별도 계산합니다. 초기 젖산은 HuMet 점심 평균 11.11 mg/dL입니다. 끼니 사이의 소화나 실제 메뉴는 반영하지 않습니다.', 'Each meal starts separately with the same formula input. Initial lactate is the HuMet lunch mean of 11.11 mg/dL. No carryover or menu effects.')}</p>
          <p>${t('15명을 한 명씩 제외한 90개 오차 쌍의 합계로 보정 계수를 다시 학습합니다. λ가 크면 계수를 더 작게 제한합니다.', 'The fit uses cross-products from 90 error pairs, each generated with one of 15 people held out. Larger λ shrinks the coefficients.')}</p>
          <p>${t('교체는 검사값으로 다음 상태를 계산하고, 보정은 예상과 다른 만큼 다음 예측을 직접 수정합니다. 같은 항목만 보정하면 다른 검사의 기여를 뺍니다.', 'Replacement uses the assays as the next starting point. Correction adjusts the later forecast from the surprise. Same-assay correction removes the other assay’s contribution.')}</p>
          <p>${t('가상 수치입니다. 개인 예측, 투약 판단, 요당 추정에 쓸 수 없습니다. CSV에는 입력한 수치가 들어갑니다.', 'Hypothetical. No individual, dosing or urine estimates. The CSV includes entered values.')}</p>
         </details>
        </div>
       </div>
      </div>
      <div id="ob-archive" hidden>
        <div class="ob-left">
          <div class="ob-head">
            <div><small id="ob-cohort"></small><h3>${t('두 끼의 차이를 얼마나 맞혔나', 'Error in the difference between meals')}</h3></div>
          </div>
          <div class="ob-inline ob-filter">
            <select id="ob-diet" aria-label="${t('식단', 'Diet')}">${options(M.groups, diets(t))}</select>
            <select id="ob-period" aria-label="${t('비교할 두 끼', 'Pair of meals')}">${options(M.periods, periods(t))}</select>
            ${button('primary', t('주 비교', 'Primary test'))}
          </div>
          <div id="ob-evaluation"></div>
          <p>${t('개인마다 120분의 두 끼 차이를 예측한 뒤 실제 차이와 비교한 평균 절대오차입니다. 짧을수록 오차가 작습니다. 항목마다 눈금이 다릅니다.', 'Mean absolute error of each person’s predicted meal difference at 120 min. Shorter bars indicate lower error. Each assay has its own scale.')}</p>
          <div id="ob-intervals"></div>
        </div>
        <aside class="ob-right">
         <div><small>${t('사전에 정한 주 비교', 'Planned primary comparison')}</small>
         <h4>${t('고단백 · 저녁 − 점심 · 인슐린', 'High protein · Dinner − lunch · Insulin')}</h4></div>
         <div id="ob-principal"></div>
         <p>${t('90개 오차 쌍으로 보정한 뒤 예측 오차가 줄어든 사람은 3명입니다. 변화의 95% 구간은 0을 포함합니다.', 'The correction trained on 90 error pairs helped 3 people. The 95% interval for the change includes zero.')}</p>
         <p>${t('참가자마다 같은 식사를 4시간 간격으로 세 번 먹었습니다. 검사 기록이 모두 있는 쌍끼리 비교했습니다. 식단별로 참가자가 겹칠 수 있습니다.', 'Each person ate the same meal three times, four hours apart. Only complete pairs were compared. Participants can overlap across diets.')}</p>
         <p>${t('가상 실험 설정은 이 성적을 바꾸지 않습니다. λ = 1로 미리 고정했습니다. 95% 구간은 사람을 1만 번 다시 뽑아 계산했습니다.', 'Scores use the fixed λ = 1 model regardless of simulation edits. Intervals use 10,000 participant resamples at fixed weights.')}</p>
         <small>${t('혈당·인슐린 단위는 원자료 수치와 문헌에서 추정했습니다.', 'Units inferred from the scale and literature.')}<br>HuMet · Krug et al. & Weinisch et al.<br>Warwick · Eichenlaub et al. · CC BY 4.0<br>10.82444/warw.33817999.v1</small>
         ${V.btn('challenge-lab', t('혈당 곡선과 이자섬', 'Glucose curve and islet'), t('75 g 혈당 곡선', '75 g glucose curve') + V.icon('right', 14), 'ob-link')}
         ${V.btn('humet-lab', t('대사 학습', 'Metabolic lab'), t('대사 학습 열기', 'Open metabolic lab') + V.icon('right', 14), 'ob-link')}
        </aside>
      </div>
      <div class="ob-foot"><small>${t('소규모 연구용 모형 · 개인의 검사 결과나 요당 농도 추정에 사용할 수 없습니다.', 'Small research model. No clinical or urinary glucose estimates.')}</small></div>
    </section>`;
  }
  const row = (cells, kind = '') =>
    `<div class="ob-row ${kind}">${cells.map((v) => `<span>${v}</span>`).join('')}</div>`;
  function table(t, trial, j) {
    const head = row([t('갱신 방식', 'Update'), ...meals(t), periods(t)[0]], 'ob-h');
    return (
      head +
      ['replace', 'correct', 'preserve', 'diagonal']
        .map((k) =>
          row(
            [rules(t)[k], ...trial.pair.map((v) => num(v.outputs[k].final[j])), signed(trial.gap[k][j])],
            'ob-' + k,
          ),
        )
        .join('')
    );
  }
  function evaluation(t, a) {
    const top = [0, 1].map((j) => Math.max(...Object.values(a.errors).map((e) => e[j]), 0.001));
    const headers = labels(t).map((v, i) => v + ' <small>' + units[i] + '</small>');
    return [
      row([t('갱신 방식', 'Update'), ...headers], 'ob-h'),
      ...['replace', 'correct', 'preserve', 'diagonal', 'hour', 'start', 'zero'].map((k) =>
        row(
          [
            rules(t)[k],
            ...a.errors[k].map((v, j) => `<b>${num(v)}</b><i style="width:${(100 * v) / top[j]}%"></i>`),
          ],
          'ob-' + k,
        ),
      ),
    ].join('');
  }
  function interval(t, a) {
    return `<h4>${t('보정 오차 − 교체 오차', 'Learned error − replacement error')}</h4>
     <small>${t('음수면 보정한 쪽의 오차가 작습니다.', 'Negative values favor learned correction.')}</small>
     ${row([t('검사', 'Assay'), t('변화', 'Change'), t('95% 구간', '95% interval'), t('개선', 'Improved')], 'ob-h')}
     ${labels(t)
       .map((v, j) =>
         row([v, signed(a.change[j]), a.interval[j].map(signed).join(' … '), a.wins[j] + ' / ' + a.n]),
       )
       .join('')}`;
  }
  function fitNote(t, trial, side, j) {
    const s = trial.pair[side],
      f = s.outputs.correct;
    return `<small>HuMet · 15 ${t('명', 'people')} · 90 ${t('오차 쌍', 'error pairs')}</small>
     <p>${meals(t)[side]} · ${t('처음 예측', 'Original')} ${num(s.base[j])} ${units[j]}</p>
     ${labels(t)
       .map(
         (name, q) =>
           `<div class="ob-inline"><span>${name} ${signed(s.surprise[q])} ${units[q]}</span><b>${signed(f.terms[q][j])}</b></div>`,
       )
       .join('')}
     <div class="ob-inline ob-total"><span>${t('보정 후', 'Updated')}</span><b>${num(f.final[j])} ${units[j]}</b></div>`;
  }
  S.ObserverView = Object.freeze({ markup, title, labels, meals, units, table, evaluation, interval, fitNote });
})(globalThis.HWMStudio);
