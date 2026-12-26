(function (S) {
  'use strict';
  const M = S.Challenge,
    V = S.WorldView,
    D = S.ChallengeData;
  const title = (t) => t('75 g 혈당 곡선과 이자섬', '75 g glucose curve and islet');
  const units = ['mg/dL', 'µIU/mL'];
  const labels = (t) => [t('혈당', 'Glucose'), t('인슐린', 'Insulin')];
  const when = (t, k) => (k ? k * 30 + t('분', ' min') : t('공복', 'Fasting'));
  const button = (id, text, label = text) =>
    `<button data-ch="${id}" type="button" aria-label="${label}">${text}</button>`;
  const group = (id, label, items) =>
    `<div id="ch-${id}" class="ch-pills" role="group" aria-label="${label}">${items.map((v, i) => button(id + i, v)).join('')}</div>`;
  const f = (v) => Number(v).toFixed(2);
  const sign = (x) => (Math.abs(x) < 0.005 ? '0.00' : (x > 0 ? '+' : '−') + f(Math.abs(x)));
  const spans = (x) => '[' + x.map(sign).join(', ') + ']';
  function inputTable(t) {
    const fields = labels(t);
    const cell = (k, j) => {
      const [a, b] = M.limits[j];
      const id = k + '-' + j,
        info = when(t, k) + ' ' + fields[j];
      const check = `<input type="checkbox" id="ch-on-${id}" data-ch-use="${id}" aria-label="${info + t(' 사용', ' included')}">`;
      return `<div class="ch-value" data-channel="${j}">${k ? check : ''}<input type="number" required data-ch-field="${id}" id="ch-n-${id}" min="${a}" max="${b}" step="any" autocomplete="off" inputmode="decimal" aria-label="${info} (${units[j]})" /></div>`;
    };
    const row = (k) =>
      `<div class="ch-fields" id="ch-row-${k}">${k < 4 ? button('cut' + k, when(t, k), when(t, k) + t('까지 반영', ' cutoff')) : `<span>${when(t, k)}</span>`}${cell(k, 0)}${cell(k, 1)}</div>`;
    return `<div class="ch-fields ch-fields-head"><span>${t('시점', 'Time')}</span>${fields.map((v, i) => `<span>${v}<small>${units[i]}</small></span>`).join('')}</div>${[0, 1, 2, 3].map(row).join('')}
   <div id="ch-inspect"><label><input id="ch-reveal" type="checkbox">${t('120분 결과와 비교', 'Check the 120 min result')}</label>
     <div id="ch-outcome" hidden>${row(4)}<p id="ch-error"></p></div>
   </div>`;
  }
  const mark = (cls, text) => `<span class="ch-mark ${cls}">${text}</span>`;
  function markup({ t }) {
    const inputs = t('검사값 입력', 'Assay inputs');
    const app = t('브라우저 학습', 'Fit in this browser');
    const tab = group('tab', title(t), [
      t('예측 실험', 'Forecast'),
      t('이자섬 3D', '3D islet'),
      t('외부 평가', 'Evidence'),
      t('혈액 반응', 'Blood response'),
      t('췌장 3D', 'Pancreas'),
    ]);
    const methods = [
      t('두 검사 · 변화 포함', 'Both with change'),
      t('두 검사 · 변화 제외', 'Both without change'),
      t('혈당만', 'Glucose only'),
    ];
    return `<section id="ch-root" data-mode="0">
   <div class="ch-bar">${tab}
    ${S.BloodView.toolbar(t)}
    ${S.PancreasView.toolbar(t)}
    ${S.IsletSectionsLab.toolbar(t)}
    <span id="ch-load">${t('가상 검사 · 개인 진단 불가', 'Hypothetical test · research only')}</span>
    ${V.btn('challenge-csv', t('현재 예측 CSV', 'Current forecast CSV'), V.icon('data', 14) + ' CSV', 'ch-download')}
   </div>
   ${S.PancreasView.markup(t)}
   <div class="ch-layout">
    <div id="ch-trajectory">
     <div class="ch-line ch-top">
      <div><small id="ch-issue"></small><div class="ch-est"><strong id="ch-estimate"></strong> <span id="ch-unit"></span></div></div>
      ${group('signal', t('예측 항목', 'Signal'), labels(t))}
     </div>
     <div class="ch-line ch-comparison">
      <span id="ch-delta"></span><span id="ch-band"></span>
     </div>
     <canvas id="ch-graph" tabindex="0"></canvas>
     <div class="ch-legend">
      ${mark('ch-observed', t('입력', 'Input'))}
      ${mark('ch-future', t('예측', 'Forecast'))}
      ${mark('ch-earlier', t('이전 예측', 'Previous'))}
      ${mark('ch-bounds', t('오차 범위', 'Error band'))}
      ${mark('ch-answer', t('120분 입력', '120 min result'))}
     </div>
     <div class="ch-scrub">
      ${button('play', V.icon('play', 14), t('관측 재생', 'Replay updates'))}
      ${group(
        'at',
        t('검사 반영 시점', 'Forecast at'),
        [0, 1, 2, 3].map((k) => when(t, k)),
      )}
     </div>
     <div class="ch-line ch-helper"><span>${t('점은 위아래로, 시각은 좌우로 움직이세요.', 'Drag a dot vertically or scrub time horizontally.')}</span>${button('edit', t('입력 수정', 'Edit values'))}</div>
     <div id="ch-alert" role="status" hidden></div>
    </div>
    ${S.IsletStage.markup(t)}
    ${S.IsletSectionsLab.markup(t)}
    ${S.BloodView.markup(t)}
    <aside id="ch-settings" class="ch-aside">
      <div id="ch-mini"><span id="ch-mini-value"></span>${button('back', V.icon('chart', 14) + t('그래프', 'Chart'), t('그래프로 돌아가기', 'Back to chart'))}</div>
      <div class="ch-line"><h3>${inputs}</h3>${button('reset', t('가상 예시 복원', 'Reset example'))}</div>
      <div class="ch-entry">
       <input id="ch-input" maxlength="800" autocomplete="off" aria-label="${t('수치로 새 검사 만들기', 'New test from readings')}" placeholder="${t('30분 혈당 154, 한 시간 인슐린 78', '30 min glucose 154, 1 hour insulin 78')}" />
       ${button('apply', t('적용', 'Apply'))}
      </div>
      <div id="ch-message" role="status"></div>
      ${inputTable(t)}
      <p id="ch-info"></p>
      <div class="ch-fit">
       <div class="ch-line"><h3>${app}</h3><span>${t('57명 · 228구간', '57 people · 228 steps')}</span></div>
       <div class="ch-choice">
        <select id="ch-method" aria-label="${t('모델 변수', 'Model inputs')}">${methods.map((v, i) => `<option value="${M.methods[i]}">${v}</option>`).join('')}</select>
        <select id="ch-penalty" aria-label="${t('릿지 벌점', 'Ridge penalty')}">${M.penalties.map((v) => `<option value="${v}"${v === M.reference ? ' selected' : ''}>λ = ${v}</option>`).join('')}</select>
       </div>
       <p id="ch-training"></p>
       <details><summary>${t('다음 30분을 계산한 계수', 'Weights for the next 30 minutes')}</summary><div id="ch-weights"></div></details>
      </div>
      <p class="ch-note">${t('이 실험은 75 g 부하만 다룹니다. 다른 식사, 요당, 개인 진단에는 적용할 수 없습니다.', 'Fixed 75 g load only. Unsuitable for mixed meals, urine glucose or diagnosis.')}</p>
      ${V.btn('observer-lab', t('두 끼 비교', 'Compare two meals'), t('같은 식사 두 번 비교', 'Compare two identical meals') + V.icon('more', 14), 'ch-related')}
    </aside>
   </div>
   <div id="ch-evidence">${evidence(t)}</div>
  </section>`;
  }
  function coefficients(t, fit) {
    const names = [0, 30, 60, 90].map((v) => v + ' → ' + (v + 30) + t('분', ' min'));
    const ref = [t('공복', 'Fasting'), t('공복 대비', 'From baseline'), t('직전 변화', 'Last change')];
    const titles = names.concat(...ref.map((k) => labels(t).map((n) => k + ' · ' + n)));
    const header = [t('변수', 'Feature'), ...labels(t).slice(0, fit.dim)];
    const line = (r) =>
      `<div style="--ch-cols:${fit.dim}">${r.map((x) => '<span>' + x + '</span>').join('')}</div>`;
    const slopes = M.slopes(fit);
    return `<div class="ch-coeff">${line(header)}${D.train.rows[fit.key].map((i) => line([titles[i], ...fit.weights[i].slice(0, fit.dim).map((v) => v.toFixed(4))])).join('')}</div>
    <p>${t('혈당에서 100을 빼고 40으로 나눕니다. 인슐린은 log((1+값)/11)로 바꿉니다. 공복 기준에 시간대별 절편과 위 항들의 합을 더합니다.', 'Transform glucose to (G−100)/40 and insulin to log((1+I)/11). Add the clock offset and weighted terms to the fasting state.')}</p>
    ${slopes ? `<p>${t('60분에 예측한 120분 혈당에 대한 인슐린 로그 입력별 기울기입니다. 공복, 30분, 60분 순서로 ', 'Slopes of the 120-minute glucose forecast at 60 minutes per log insulin input, from fasting to 60 min, are ')}${slopes.map(sign).join(' / ')} mg/dL. ${t('0 하한이 작동하지 않을 때의 식이며 투약 효과를 뜻하지 않습니다.', 'Applies with no clipping. No drug effect is estimated.')}</p>` : ''}`;
  }

  function evidence(t) {
    const { primary: p, mae, byIssue, secondary, exchange, refit } = D.evaluation;
    const order = [
      ['last', t('60분 값 유지', 'Last value')],
      ['midpoint', t('공복과 60분의 평균', 'Average of fasting and 60 min')],
      ['glucose', t('혈당만 학습', 'Glucose only')],
      ['direct', t('120분 직접 예측', 'Direct forecast')],
      ['full', t('기준 모델', 'Reference model')],
      ['levels', t('직전 변화 항 제외', 'Without last change')],
    ];
    const loss = t('평균 절대 오차', 'Mean absolute error');
    const n = p.n;
    const curve = order
      .map(
        ([k, name]) =>
          `<div class="ch-score ${k === 'full' ? 'ch-main' : ''}"><span>${name}</span><div><i style="width:${(100 * mae[k][0]) / mae.last[0]}%"></i></div><b>${f(mae[k][0])}</b></div>`,
      )
      .join('');
    const cols = [
      t('반영 시점', 'Through'),
      t('혈당', 'Glucose'),
      t('인슐린', 'Insulin'),
      t('혈당 범위 내', 'G in band'),
    ];
    const row = (r) => `<div>${r.map((x) => '<span>' + x + '</span>').join('')}</div>`;
    const table =
      row(cols) +
      [0, 1, 2, 3]
        .map((k) => {
          const q = byIssue[30 * k];
          return row([when(t, k), f(q.mae[0]), f(q.mae[1]), q.contained[0] + ' / ' + n]);
        })
        .join('');
    const mid = secondary.midpoint;
    return `<div class="ch-findings">
    <div class="ch-survey">
     <div class="ch-line"><h3>${t('60분에서 120분 혈당 예측', 'Forecast glucose from 60 to 120 min')}</h3><b>SUGAR · n = ${n}</b></div>
     <div class="ch-result">${f(p.last)} <span>→</span> ${f(p.mae)} <small>mg/dL</small></div>
     <p>${t('마지막 값을 유지할 때보다 72명에서 개선, 23명에서 악화됐습니다.', 'Compared with the last value, 72 improved and 23 worsened.')} ${t('오차 차이', 'MAE change')} ${sign(p.change)} · 95% ${spans(p.interval)}</p>
     <div class="ch-rank"><b>${loss} · mg/dL</b>${curve}</div>
     <p>${t('간단한 두 시점 평균과의 차이', 'Difference from the two-point average')} ${sign(mid[0])} · 95% ${spans(mid[1])}. ${t('구간에 0이 들어갑니다. 변화 항을 빼도 오차는 비슷했습니다.', 'This interval includes zero. Omitting the change term gave similar error.')}</p>
     <h4>${t('같은 120분, 다른 예측 시점', 'One endpoint, four forecast times')}</h4>
     <div class="ch-grid">${table}</div>
     <p>${t('혈당 mg/dL, 인슐린 µIU/mL 기준 오차입니다. 60분에 계산한 120분 혈당 범위는 평균 폭이 78.50 mg/dL입니다. 인슐린은 평균 24.69 µIU/mL 낮게 나왔습니다.', 'MAE in mg/dL and µIU/mL. The 60→120 glucose band averaged 78.50 mg/dL in width. Insulin was 24.69 µIU/mL too low on average.')}</p>
    </div>
    <aside class="ch-aside">
     <h3>${t('인슐린은 언제 중요했나', 'When did insulin matter?')}</h3>
     <p>${t('결과를 본 뒤 한 탐색 분석입니다. 각자의 혈당은 그대로 두고 인슐린만 다른 사람과 바꿨다가 원래대로 돌렸습니다.', 'Exploratory follow-up. Glucose stayed fixed while we exchanged and restored each person’s insulin readings.')}</p>
     <div class="ch-stat"><b>${f(exchange.late)} mg/dL</b>${t('본인 기록을 돌려줄 때 줄어든 오차 3.31 중 30→60분 로그 변화에 배정된 부분입니다.', 'Of the 3.31 error reduction after restoring the original history, this part was attributed to the 30→60 min log change.')}</div>
     <div class="ch-stat"><b>${f(-refit.late)} mg/dL</b>${t('혈당 회귀식에 같은 변화만 추가해 다시 학습했을 때의 오차 감소입니다.', 'Error reduction after adding only that change to a refitted glucose regression.')}</div>
     <p>${t('고정된 모델이 의존하는 정보와 다시 학습할 때의 개선을 구분해야 합니다. 채혈 권고나 인슐린의 인과 효과를 제시하지 않습니다.', 'Reliance on a feature differs from its added value after refitting. No sampling recommendation or causal effect follows.')}</p>
     <h4>${t('자료와 한계', 'Sources and scope')}</h4>
     <p>${t('노르웨이 57명 학습 · 별도 연구 SUGAR 95명 평가. 누락 없는 사례만 포함했습니다. 단위는 추정했고, 사람 단위의 1만 회 재표집은 학습 불확실성을 반영하지 않습니다. 화면에서 바꾼 값은 이 결과에 들어가지 않습니다.', 'Trained on 57 Norwegian records and tested on 95 complete SUGAR records. Units inferred. The 10,000 person resamples condition on training. Editing the example cannot change these scores.')}</p>
     <p class="ch-credit">Isaksen et al. · 10.18710/KRYLXN · CC0<br>A. Ahmadi · 10.6084/m9.figshare.24978102.v1 · CC BY 4.0<br>${t('두 공개 자료로 재계산한 집계치', 'Aggregate reanalysis of both archives')}</p>
    </aside>
  </div>`;
  }
  S.ChallengeView = Object.freeze({ title, markup, coefficients, labels, units, when, f, sign });
})(globalThis.HWMStudio);
