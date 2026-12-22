/* Bilingual controls for a single four-hour window. No file contents,
 * dates, labels supplied by a user or file names enter the markup. */
(function (S) {
  'use strict';
  const V = S.WorldView;
  const icon = V.icon;
  function label(t, k) {
    return {
      both: t('둘 다', 'Both'),
      glucose: t('CGM만', 'CGM only'),
      pulse: t('맥박만', 'Pulse only'),
      none: t('최초 예측', 'Original'),
      hold: t('최근 값 유지', 'Hold last'),
    }[k];
  }
  const button = (k, title, body = '', css = '') =>
    `<button type="button" title="${title}" aria-label="${title}" data-fb="${k}" class="${css}">${body || title}</button>`;
  const file = (k, title) =>
    `<input id="fb-${k}" type="file" accept=".json,application/json" aria-label="${title}" hidden>`;
  function markup(t) {
    const count = S.DynamicsExample.origins.length;
    return `<section id="fb-root" hidden>
 <div class="fb-head">
   <div><h3>${t('새 측정이 예측을 바꿀까?', 'What changes with new readings?')}</h3>
   <p id="fb-caption"></p></div>
   <div class="fb-files">
   ${button('settings', t('기록과 모델', 'Data and model'), icon('folder', 16) + t('기록과 모델', 'Data and model'))}
   ${button('save', t('보이는 결과 CSV', 'Export visible rows'), icon('cloud', 14) + ' CSV')}
   </div>
 </div>
 <div id="fb-settings" hidden>
  <div class="fb-config">
    <div><b>${t('평가 구간', 'Test window')}</b>
    <div class="fb-line">
    ${button('records', t('기록 열기', 'Load window'))}${file('archive', t('로컬 4시간 구간', 'Local four-hour window'))}
    ${button('sample', t('예제로 복귀', 'Use example'))}
    ${button('download', t('예제 구간 받기', 'Get example window'))}</div>
    <p>${t('구간 파일에는 4시간의 시각, 측정과 행동이 들어 있습니다. 로컬 파일은 이 창에서만 읽습니다.', 'Each file contains four hours of times, readings and actions. Imported files stay in this dialog.')}</p></div>
    <div><b>${t('센서 모델', 'Sensor model')}</b>
    <div class="fb-line">
    <select id="fb-engine" aria-label="${t('가중치', 'Weights')}">
     <option value="example">${t('합성 학습', 'Synthetic fit')}</option>
     <option value="public">${t('공개 모델', 'Public model')}</option>
     <option id="fb-local" value="local" disabled>${t('내 모델', 'My model')}</option>
    </select>
    ${button('model', t('가중치 열기', 'Load weights'))}${file('weights', t('학습 모델 파일', 'Model file'))}
    </div><p id="fb-pin"></p></div>
  </div>
  <details><summary>${t('학습과 평가 파일 만들기', 'Prepare the model and evaluation file')}</summary>
    <p>${t('프로젝트 환경에서 실행하세요. 내 CSV를 쓸 때는 sample 줄을 생략하고 나머지 두 줄에 같은 입력 파일을 넣습니다.', 'Run inside the project. For your own CSV, skip sample and use the identical input in the other two commands.')}</p>
    <pre tabindex="0">python -m human_worldmodel.learning.dynamics_training sample demo.hwm-streams.csv
python -m human_worldmodel.learning.dynamics_training fit demo.hwm-streams.csv demo.hwm-dynamics.json
python -m human_worldmodel.learning.dynamics_training window demo.hwm-streams.csv demo.hwm-window.json --index 61</pre>
    <p>${t('평가 구간은 1번부터 시작합니다. 같은 원본, 행 순서와 분할을 사용했을 때만 학습과 평가가 분리됩니다. 명령이 만든 파일과 CSV는 비공개로 관리하세요.', 'Evaluation indices start at 1. Holdout applies only with matching input, row order and split. Keep all files and exported CSV private.')}</p>
  </details>
  ${button('clear', t('가져온 파일 모두 해제', 'Clear imported files'))}
 </div>
 <div id="fb-message" role="status" hidden></div>
 <div class="fb-toolbar">
  <div id="fb-picker"><label for="fb-index">${t('합성 구간', 'Example')}</label>
   ${button('prev', t('이전 구간', 'Previous window'), '‹')}
   <input type="number" id="fb-index" min="1" max="${count}" step="1" inputmode="numeric" value="61"><span>/ ${count}</span>
   ${button('next', t('다음 구간', 'Next window'), '›')}</div>
  <b id="fb-private" hidden>${t('가져온 구간', 'Imported window')}</b>
  <select id="fb-policy" aria-label="${t('미래의 일지', 'Future diary')}">
    <option value="plan">${t('이후 일지 포함', 'Future diary known')}</option>
    <option value="unplanned">${t('이후 일지 가리기', 'Future diary hidden')}</option>
    <option value="blind">${t('모든 일지 가리기', 'All diaries hidden')}</option>
  </select>
  <select id="fb-horizon" aria-label="${t('평가할 시점', 'Target time')}">
    <option value="12">${t('60분 시점', 'At +60 min')}</option>
    <option value="24">${t('120분 시점', 'At +120 min')}</option>
  </select>
 </div>
 <div id="fb-board">
  <div class="fb-graph">
    <div class="fb-label"><div>${button('glucose', 'CGM')}${button('pulse', t('맥박', 'Pulse'))}</div>
     <b id="fb-unit"></b>
     ${button('band', t('90% 범위', '90% band'))}</div>
    <div id="fb-chart" title="${t('그래프를 눌러 공개 시각을 바꿉니다.', 'Click a time to move the release cursor.')}"></div>
    <div class="fb-legend"><span>${t('관측', 'Observed')}</span><span>${t('최초 예측', 'Original')}</span><span id="fb-legend"></span></div>
    <div class="fb-control">
      <div class="fb-line">
      ${button('first', t('처음으로', 'Rewind'), icon('reset', 14))}
      ${button('back', t('5분 이전', 'Back 5 min'), '−5')}
      <input id="fb-step" type="range" min="0" max="11" value="6" step="1" aria-label="${t('측정을 받을 시점', 'Release readings through')}">
      ${button('forward', t('다음 5분 공개', 'Reveal next 5 min'), '+5')}
      ${button('play', t('한 칸씩 재생', 'Play arrivals'), icon('play', 16), 'ic-action')}
      </div>
      <div id="fb-now" aria-live="polite"></div>
      <p id="fb-activity"></p>
    </div>
  </div>
  <div class="fb-card">
     <div class="fb-target"><b id="fb-target"></b><span id="fb-actual"></span></div>
     <div id="fb-outlook"></div>
     <div id="fb-compare"></div>
     ${button('peek', t('목표 시각의 값 보기', 'Reveal target'), '', 'ic-action')}
     <p id="fb-change"></p>
  </div>
 </div>
 <p id="fb-limit"></p>
 <details id="fb-more"><summary>${t('5분별 예측과 도착한 측정', 'Forecasts and arrivals by bin')}</summary><div id="fb-table"></div></details>
 <details id="fb-study"><summary>${t('공개 기록에서 확인한 결과', 'Evidence from public recordings')}</summary><div id="fb-results"></div></details>
 </section>`;
  }
  function activity(row, t) {
    const motion = [
      t('걷기', 'Walk'),
      t('달리기', 'Run'),
      t('자전거', 'Cycle'),
      t('근력 운동', 'Strength'),
      t('기타', 'Other'),
      t('수면', 'Sleep'),
    ];
    const items = [];
    if (!row) return t('일지를 가렸습니다.', 'Diary hidden.');
    if (row[0] === null) items.push(t('식사 미기록', 'Food unknown'));
    else if (row.slice(0, 3).some((v) => v > 0))
      items.push(
        [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein')]
          .map((a, i) => a + ' ' + Number(row[i].toFixed(1)) + ' g')
          .join(' · '),
      );
    if (row[3] === null) items.push(t('활동 미기록', 'Motion unknown'));
    else
      row.slice(3).forEach((v, j) => {
        if (v > 0) items.push(motion[j] + (v < 1 ? ' ' + Math.round(v * 100) + '%' : ''));
      });
    return items.join(' · ') || t('새 식사·활동 없음', 'No new meal or activity');
  }
  const value = (x, dec = 1) => (x == null ? '—' : x.toFixed(dec));
  const signed = (x) => (x > 0 ? '+' : '') + value(x, 2);
  function changes({ t, mask, key, series, end, answer, history, arrived }) {
    const idx = key === 'glucose' ? 0 : 1;
    const last = arrived.findLast((x) => x[idx] !== null)?.[idx] ?? history.at(-1)[idx];
    const rows = ['none', 'glucose', 'pulse', 'both', 'hold'];
    const head = `<div class="fb-col"><span>${t('센서 갱신', 'Updates')}</span><span>${t('예측', 'Forecast')}</span><span>${t('절대오차', 'Abs. error')}</span></div>`;
    return (
      head +
      rows
        .map((k) => {
          const x = k === 'hold' ? last : series[k][end - 1][key];
          const item = `<span>${label(t, k)}</span><b>${value(x)}</b><span>${answer === null ? '—' : value(Math.abs(x - answer), 2)}</span>`;
          return k === 'hold'
            ? `<div class="fb-col fb-hold">${item}</div>`
            : `<button type="button" class="fb-col" data-fb="mask-${k}" aria-pressed="${mask === k}">${item}</button>`;
        })
        .join('')
    );
  }
  function table({ t, series, arrived, key, answer, mask, end, clock, origin }) {
    const index = key === 'glucose' ? 0 : 1;
    const head = [
      t('시각', 'Time'),
      t('최초', 'Initial'),
      t('예측', 'Forecast'),
      t('관측', 'Observed'),
      t('절대오차', 'Abs. error'),
    ];
    return `<table><thead><tr>${head.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${series[mask]
      .slice(0, end)
      .map((p, i) => {
        const measured = i === end - 1 ? answer : (arrived[i]?.[index] ?? null);
        const columns = [
          clock(origin + 5 * (i + 1)),
          value(series.none[i][key]),
          value(p[key]),
          value(measured),
          measured === null ? '—' : value(Math.abs(p[key] - measured), 2),
        ];
        return `<tr>${columns.map((a) => '<td>' + a + '</td>').join('')}</tr>`;
      })
      .join('')}</tbody></table>`;
  }
  function evidence(t) {
    const msg = t(
      '첫 30분의 맥박을 알면 60분 뒤 혈당을 더 잘 맞힐까?',
      'Does 30 minutes of pulse improve the +60 min CGM forecast?',
    );
    const detail = t(
      '혈당만 갱신한 모델에 맥박을 더했을 때 CGM 평균절대오차가 얼마나 변했는지 비교했습니다. 음수이면 오차가 작아졌습니다. 아래는 브르노 44명으로 학습한 고정 모델의 별도 연구 결과입니다. 위의 예제나 가져온 파일은 사용하지 않습니다.',
      'Change in CGM mean absolute error after adding pulse to CGM updates. Negative means a smaller error. These separate results come from a frozen fit on 44 Brno participants. This table never uses the active example or imported files.',
    );
    const diary = t('기록 일지 포함', 'Diary available'),
      blind = t('일지 없음', 'No diary');
    const rows = [
      ['Brno', diary, 4535, '−0.092', '−0.168, −0.017'],
      ['Duke', diary, 3795, '+0.250', '+0.192, +0.309'],
      ['Brno', blind, 4535, '−0.114', '−0.193, −0.041'],
      ['Duke', blind, 3795, '+0.247', '+0.194, +0.298'],
      ['Glucdict', blind, 1791, '+0.129', '−0.038, +0.294'],
    ];
    return `<h4>${msg}</h4><p>${detail}</p><table><thead><tr>${[t('자료', 'Source'), t('일지', 'Diary'), t('구간', 'Starts'), 'Δ mg/dL', '95%'].map((v) => '<th>' + v + '</th>').join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('')}</tbody></table>
 <p>${t(
   '브르노 12명, 듀크 15명, Glucdict 현지 시각 기준 13개 기록 폴더를 단위로 10,000회 재표집했습니다. 구간은 겹칩니다. 듀크에서는 활동 일지가 없으며 이후 일지는 사후 정보입니다. 맥박을 더했을 때 일관된 개선이 재현되지 않았습니다. 자세한 분석은 저장소의 tools/evidence/FEEDBACK.md에 있습니다.',
   '10,000 paired resamples over 12 Brno participants, 15 at Duke and 13 Glucdict folders with local clocks. Windows overlap. Duke lacks activity logs. Future diaries use hindsight. Adding pulse did not consistently improve error. See tools/evidence/FEEDBACK.md in the repository.',
 )}</p>`;
  }
  S.FeedbackView = Object.freeze({ markup, evidence, changes, activity, table, value, signed, label });
})(globalThis.HWMStudio);
