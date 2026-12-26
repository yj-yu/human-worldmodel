/* Three-marker study. Values are a made-up example, independent of the
 * portable response fit, the compartment model and the microscopy sample. */
(function (S) {
  'use strict';
  const C = S.BloodCurve,
    D = S.BloodCurveData;
  const names = (t) => [t('혈당', 'Glucose'), t('인슐린', 'Insulin'), t('총 GLP-1', 'Total GLP-1')];
  const minute = (t, n) => n + t('분', ' min');
  const options = (t) => ({
    joint: t('세 지표 함께', 'Joint model'),
    own: t('같은 지표만', 'Same marker'),
    latest: t('마지막 세 수치', 'Latest panel'),
    fasting: t('공복 세 수치', 'Fasting panel'),
    change: t('공복 대비 변화', 'Ratios to fasting'),
    median: t('시점별 중앙값', 'Time median'),
    carry: t('마지막 값 유지', 'Carry forward'),
  });
  const fmt = (n) =>
    !Number.isFinite(n)
      ? '—'
      : n === 0
        ? '0.0'
        : Math.abs(n) < 0.01 || Math.abs(n) >= 10000
          ? n.toExponential(1)
          : n.toFixed(Math.abs(n) < 10 ? 2 : 1);
  const delta = (n) => (Math.abs(n) < 0.005 ? '0' : (n < 0 ? '−' : '+') + fmt(Math.abs(n)));
  const btn = (key, body, title = '') =>
    `<button type="button" data-bc="${key}"${title ? ' aria-label="' + title + '"' : ''}>${body}</button>`;
  function steps(t, key, label, values) {
    return `<div class="ch-pills bc-${key}" role="group" aria-label="${label}">${values.map((n) => btn(key + n, minute(t, n))).join('')}</div>`;
  }
  function table(t, labels) {
    return `<div class="bc-grid">
   <div class="bc-units"><span>${t('분', 'min')}</span>${labels.map((v, j) => `<span>${v}<small>${D.units[j]}</small></span>`).join('')}</div>
   ${D.times
     .map(
       (n, i) => `<div id="bc-row${i}" class="bc-draw">
     <span>${String(n).replace('-', '−')}</span>
     ${labels.map((name, j) => `<input id="bc-in${i}${j}" inputmode="decimal" autocomplete="off" maxlength="10" spellcheck="false" aria-describedby="bc-note" aria-label="${minute(t, n)} · ${name} (${D.units[j]})" data-draw="${i}" data-marker="${j}" type="text">`).join('')}
   </div>${i === 2 ? `<div id="bc-average"><span>${t('평균', 'Mean')}</span>${labels.map((name, j) => `<b id="bc-b${j}"></b>`).join('')}</div>` : ''}`,
     )
     .join('')}
   </div>`;
  }
  function markup(t) {
    const labels = names(t),
      choices = options(t);
    const prev = t('관측 시점', 'Observed through');
    return `<section id="br-curve" hidden aria-label="${t('세 지표 예측 곡선', 'Three-marker trajectories')}">
   <section class="bc-entry">
    <div class="bc-control">
     <div class="ch-line"><h3>${prev}</h3>${btn('reset', S.WorldView.icon('reset', 13) + t('예시 복원', 'Reset'))}</div>
     ${steps(t, 'at', prev, [30, 60, 90])}
    </div>
    <div class="bc-editor">
     <div class="ch-line bc-mode">
      <b>${t('가상 채혈값', 'Example draws')}</b>
      <label>${t('공복', 'Fasting')}<select id="bc-baseline">
      <option value="mean">${t('세 번 평균', 'Three-draw mean')}</option>
      <option value="zero">${t('0분만', '0 min only')}</option>
      </select></label>
     </div>
     ${table(t, labels)}
     <div class="bc-adjust">
      <div class="ch-line"><b id="bc-label"></b><span id="bc-span"></span></div>
      <input type="range" min="0" max="1000" step="1" id="bc-slide" aria-labelledby="bc-label" aria-describedby="bc-span">
     </div>
     <p id="bc-note" role="status"></p>
     <label class="bc-check"><input type="checkbox" id="bc-reveal">${t('이후 예시도 열어 비교하기', 'Reveal later example draws for comparison')}</label>
     <p id="bc-later" hidden>${t('분홍색 수치는 비교용입니다. 예측 계산에 쓰지 않습니다.', 'Pink readings are used only for comparison. They are withheld from every prediction.')}</p>
     <div class="bc-origin"><b>SUGAR · ${D.n}${t('명', ' people')}</b><span>75 g OGTT · ${t('연구용 예시', 'Research example')}</span></div>
     <p>${t('공개 자료로 학습한 별도 모델입니다. 내 CSV나 집 상태와 연결되지 않습니다.', 'This public fit is independent of your CSV and the apartment.')}</p>
    </div>
   </section>
   <section class="bc-forecast">
    ${S.BloodBandsView.markup(t, labels, choices)}
    <div class="bc-output">
     <div class="ch-line bc-heading"><h3>${t('예측 시점', 'Forecast for')}</h3>
      ${steps(t, 'to', t('예측할 시각', 'Target draw'), [60, 90, 120])}
     </div>
     <div class="bc-cards" role="group" aria-label="${t('곡선을 볼 지표', 'Marker to inspect')}">${labels.map((name, j) => btn('look' + j, `<span>${name}<svg id="bc-mini${j}" viewBox="0 0 48 20" aria-hidden="true"></svg></span><b id="bc-level${j}"></b> <small>${D.units[j]}</small>`)).join('')}</div>
     <p id="bc-invalid" role="alert" hidden></p>
     <div id="bc-display">
       <div class="bc-figure">
       <div class="ch-line bc-chart-title"><b id="bc-metric"></b><label>${t('비교', 'Compare')}
        <select id="bc-compare">${C.methods
          .slice(1)
          .map((k) => `<option value="${k}">${choices[k]}</option>`)
          .join('')}</select></label></div>
       <svg id="bc-plot" role="img" aria-label="${t('가상 입력과 이후 예측', 'Synthetic inputs and forecasts')}"></svg>
       <div class="bc-key"><span>${t('입력', 'Input')}</span><span>${t('세 지표', 'Joint')}</span><span id="bc-key"></span><span id="bc-past"></span><span id="bc-answer" hidden>${t('비교값', 'Held out')}</span></div>
       </div>
       <div class="bc-values" aria-live="polite" aria-atomic="true">
        <div><span>${t('세 지표', 'Joint')}</span><b id="bc-joint"></b></div>
        <div><span id="bc-other"></span><b id="bc-comp"></b></div>
        <div><span id="bc-reference"></span><b id="bc-prev"></b></div>
        <div id="bc-truth" hidden><span>${t('비교값', 'Held out')}</span><b id="bc-actual"></b></div>
       </div>
       <div class="ch-line bc-score"><span id="bc-mae"></span>
        <label><input id="bc-band" type="checkbox">${t('오차 폭', 'Error range')}</label></div>
       <p id="bc-bound" hidden></p>
       <p id="bc-diff" hidden></p>
     </div>
    </div>
    <div class="bc-revision">
      <section id="bc-why">
       <div class="ch-line"><h3 id="bc-change"></h3><b id="bc-revised"></b></div>
       <div id="bc-bars"></div>
       <p id="bc-insight"></p>
      </section>
      <details class="bc-about">
       <summary>${t('계산과 자료 출처', 'Methods and sources')}</summary>
       <p>${t('공복과 선택한 시점까지의 혈당·인슐린·총 GLP-1으로 이후 각 농도를 직접 예측합니다. 지표를 함께 쓴 모델과 하나씩 쓴 모델의 전체 오차 차이는 불확실했습니다.', 'Forecast each later concentration directly from fasting and the readings through the selected time. The overall advantage of combining markers over fitting each separately was inconclusive.')}</p>
       <p>${t('30분에는 학습 집단의 기하평균이 기준입니다. 그 뒤에는 직전 예측과 새 입력의 로그 차이에 회귀계수를 곱합니다. 막대 세 값의 합은 예측 농도가 변한 비율의 자연로그입니다. 생리적 인과 효과를 뜻하지 않습니다.', 'At 30 min the reference is the training geometric mean. Later, multiply each new log reading minus its previous log forecast by its coefficient. The bars sum to the log ratio of new to reference forecast. They cannot establish physiological causes.')}</p>
       <p>${t('오차는 91명을 한 명씩 제외해 계산한 평균 절대 오차입니다. 오차 폭은 같은 시점·지표의 로그 잔차 10~90백분위를 현재 예측에 적용한 예시입니다. 개인의 검사 결과나 질환을 판단할 수 없습니다.', 'MAE is mean absolute error with each of 91 people left out in turn. The range applies the 10th and 90th percentiles of held-out log residuals to this estimate. It has no individual coverage guarantee or diagnostic use.')}</p>
       <p>${D.credit}</p>
      </details>
    </div>
   </section>
 </section>`;
  }
  S.BloodCurveView = Object.freeze({ names, minute, options, fmt, delta, markup });
})(globalThis.HWMStudio);
