/* Two observed prefixes, one common meal. No sensor input or forecast
 * from this tab is written to the physical simulation. */
(function (S) {
  'use strict';
  const R = S.RepeatTrainer;
  const times = [35, 40, 45, 50, 55, 60];
  const defaults = [98, 102, 110, 98, 110, 110];
  const signed = (v) => (v >= 0.005 ? '+' : '') + (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2)).replace('-', '−');
  const button = (id, text, cls = '') => `<button type="button" id="rp-${id}" class="${cls}">${text}</button>`;
  function markup(t) {
    const labels = [t('식전', 'Before'), '+10', '+15'];
    const rows = [t('첫날', 'Day 1'), t('둘째 날', 'Day 2')];
    return `<section id="ic-repeats" hidden aria-labelledby="rp-heading">
    <div class="rp-row">
      <h3 id="rp-heading">${t('같은 한 끼, 다른 두 날', 'One meal on two days')}</h3>
      <button type="button" id="rp-open" aria-expanded="false" aria-controls="rp-training">
        <span id="rp-source">${t('합성 자료 학습 중…', 'Fitting sample…')}</span><strong>${t('모델 학습', 'Train model')}</strong>${S.WorldView.icon('down', 14)}
      </button>
    </div>
    ${trainer(t)}
    <p id="rp-note" role="status" hidden></p>
    <p id="rp-meal"></p>
    <div id="rp-controls">
      <div class="rp-matrix">
        <span>CGM · mg/dL</span>${labels.map((v) => `<span>${v}</span>`).join('')}
        ${rows.map((name, i) => `<b>${name}</b>${labels.map((key, j) => `<input required type="number" step="any" inputmode="decimal" autocomplete="off" min="40" max="400" aria-label="${name} · ${key} · mg/dL" id="rp-in-${3 * i + j}" value="${defaults[3 * i + j]}">`).join('')}`).join('')}
      </div>
      <div class="rp-row rp-edit"><span id="rp-origin"></span>
       ${button('swap', t('두 날 바꾸기', 'Swap days'))}${button('reset', t('초깃값', 'Reset'))}</div>
    </div>
    <p id="rp-invalid" role="status" hidden></p>
    <div id="rp-output" hidden>
     <div class="rp-row rp-modes">
       <div class="rp-seg"><button type="button" id="rp-compare" aria-pressed="true">${t('둘째 날 − 첫날', 'Day 2 − day 1')}</button>
        <button type="button" id="rp-level" aria-pressed="false">${t('하루씩', 'By day')}</button></div>
       <span>${t('각 날 +15분 대비', 'From +15 each day')} · mg/dL</span>
     </div>
     <div id="rp-readout" class="rp-row" aria-live="polite"></div>
     <div id="rp-chart"></div>
     <div class="rp-points">${times.map((c) => `<button type="button" id="rp-point-${c}" aria-pressed="false">+${c}</button>`).join('')}</div>
     <p id="rp-outside" hidden>${t('개별 예측이 입력 범위 40~400 mg/dL를 벗어났습니다. 외삽에 주의하세요.', 'Some individual estimates are outside 40–400 mg/dL. Treat this extrapolation with caution.')}</p>
    </div>
   </section>`;
  }
  function tools(t) {
    return `<section id="ic-repeats-tools" hidden>
     <div id="rp-scores" hidden></div>
     <p>${t('두 날의 15분까지를 보고 30분에 예측합니다. 각 날을 따로 예측해 뺀 값과 두 날의 차이를 직접 학습한 값을 비교하세요. 모의실험용이며 진료에 쓸 수 없습니다.', 'Both prefixes through +15 are known at issue, +30. Compare subtracting two forecasts with learning their difference directly. Research only, with no clinical use.')}</p>
     <details id="rp-about"><summary>${t('두 방법이 왜 다를까요?', 'Why do the two methods differ?')}</summary>
       <p>${t('각 날의 변화는 성분과 초반 센서로 계산합니다. 두 날의 성분은 같아 뺄셈에서 사라집니다. 차이만 직접 학습할 때는 짝을 이룬 식사끼리의 센서 변화에 맞춥니다. 같은 성분이라도 종류나 섭취 속도가 다른 식사는 구별하지 못합니다.', 'Individual estimates use nutrients and early readings. The common nutrient terms cancel when subtracting. The direct model learns from paired differences in early state. It cannot distinguish foods or rates with identical nutrients and readings.')}</p>
       <p>${t('다른 공개 연구 두 곳에서 두 모형의 순위가 바뀌었습니다. 어느 쪽도 개인별 개선을 보장하지 않습니다. 현재 3D와 방광은 공통 일정을 따릅니다. 두 날의 가정한 센서값과 학습 결과는 연동되지 않습니다.', 'The ranking changed between two public studies. Neither method guarantees a better personal forecast. The 3D body and bladder use the common plan without either set of sensor values or forecasts.')}</p>
     </details>
   </section>`;
  }
  function trainer(t) {
    return `<section id="rp-training" hidden>
    <p>${t('참여자와 식사 조성을 함께 제외해 검증한 뒤 모두 사용해 다시 학습합니다. 합성 예제로 시작합니다.', 'Hold out both person and composition for scoring, then refit on all rows. Starts with synthetic data.')}</p>
    <div class="rp-row rp-actions">
     ${button('example', t('합성 144끼로 학습', 'Fit 144 synthetic meals'), 'ic-action')}
     ${button('template', t('예제 CSV 받기', 'Example CSV'))}
     ${button('fit', t('내 CSV로 학습', 'Fit my CSV'))}
     ${button('load', t('모델 불러오기', 'Load model'))}
    </div>
    <input id="rp-csv-file" type="file" accept=".csv,text/csv" hidden><input id="rp-json-file" type="file" accept=".json,application/json" hidden>
    <details id="rp-help"><summary>${t('반복 식사 CSV 만드는 법', 'Preparing repeated meals')}</summary>
      <p>${t('식사마다 한 행, source는 local로 설정합니다. person은 익명 정수, start_min은 경과 분입니다. 같은 사람의 시작 간격은 65분 이상이어야 합니다.', 'Use one row per meal and local as source. Enter an anonymous integer for person and elapsed minutes for start_min, at least 65 minutes apart per person.')}</p>
      <p>${t('탄수화물 10~150 g, 지방 0~60 g, 단백질 0~75 g. 직전과 +10, +15, +35부터 +60까지 5분 간격의 값 아홉 개가 필요합니다. 각 구간의 중앙값은 40~400 mg/dL입니다.', 'Carbs 10–150 g, fat 0–60 g, protein 0–75 g. Use nine 5-minute medians at baseline, +10, +15, then +35 through +60, in 40–400 mg/dL.')}</p>
      <p>${t('같은 사람의 세 성분이 같은 행을 시간순으로 두 개씩 짝짓습니다. 한 사람과 한 조성을 제외해도 다른 짝이 남아야 합니다. 실명과 날짜는 넣지 마세요. 이용 권한이 있는 자료만 쓰세요.', 'Pair consecutive visits with matching nutrients per person. Other pairs must remain after holding out the tested person and composition. Use authorized records without names or dates.')}</p>
      <p>CSV · 2,000 ${t('행', 'rows')} · 512 KiB / JSON · 16 KiB</p>
    </details>
    <div id="rp-working" class="rp-row" hidden><progress max="1" value="0" aria-label="${t('학습 진행률', 'Training progress')}"></progress>${button('cancel', t('취소', 'Cancel'))}</div>
    <div id="rp-downloads" class="rp-row rp-actions" hidden>
      ${button('save-model', t('모델 받기', 'Save model'))}${button('save-report', t('검증 결과', 'Save scores'))}
      ${button('clear', t('지우기', 'Clear'))}
    </div>
    <p>${t('이 창 안에서만 계산합니다. 닫으면 학습과 입력이 지워집니다. 내려받은 모델과 결과는 개인 자료로 보관하세요.', 'Files stay local. Closing the dialog clears inputs and weights. Keep downloaded models and scores private.')}</p>
   </section>`;
  }

  function chart(w, series, names, t) {
    const width = Math.max(258, Math.round(w)),
      h = 150;
    const vals = [0, ...series.flat()];
    const digits = Math.max(...vals.map((v) => Math.abs(v))) < 10 ? 2 : 1;
    const lo = Math.min(...vals),
      hi = Math.max(...vals);
    const range = Math.max(0.6, hi - lo);
    const step = 10 ** Math.floor(Math.log10(range / 3));
    const tick = [1, 2, 2.5, 5, 10].find((v) => step * v >= range / 4) * step;
    const a = Math.min(-1, Math.floor(lo / tick)),
      b = Math.max(1, Math.ceil(hi / tick));
    const x = (i) => 48 + ((width - 72) * i) / 5;
    const y = (v) => 14 + (120 * (b - v / tick)) / (b - a);
    const num = (v) => (Math.abs(v) >= 10000 ? (v / 1000).toFixed(0) + 'k' : Number(v.toFixed(digits)));
    const paths = series
      .map((values, j) => {
        const path = values.map((v, i) => x(i) + ' ' + y(v)).join(' L');
        return `<g class="rp-series-${j}"><path fill="none" d="M${path}" stroke-width="2" stroke-dasharray="${j ? '5 4' : 'none'}" stroke-linejoin="round"/>
       ${values.map((v, i) => (j ? `<rect x="${x(i) - 3}" y="${y(v) - 3}" width="6" height="6" stroke-width="1.7"/>` : `<circle cx="${x(i)}" cy="${y(v)}" r="3.6"/>`)).join('')}</g>`;
      })
      .join('');
    let grid = '';
    for (let k = a; k <= b; k++) {
      const v = k * tick;
      grid += `<path d="M40 ${y(v)} H${width - 10}" stroke="${k ? '#294254' : '#7796ad'}" stroke-dasharray="${k ? '2 4' : 'none'}"/>
        <text x="34" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#aecadb">${num(v)}</text>`;
    }
    const desc = series
      .map((values, k) => names[k] + ' ' + values.map((v, i) => '+' + times[i] + ' ' + signed(v)).join(', '))
      .join('. ');
    return `<svg width="100%" viewBox="0 0 ${width} ${h}" role="img" aria-label="${t('센서 변화', 'Sensor changes')} · mg/dL · ${desc}">
      ${grid}
      <path id="rp-marker" d="M0 7 V143" stroke="#9ec0d3" stroke-dasharray="3 3"/>${paths}
    </svg>`;
  }
  function scores(t, r) {
    if (!r)
      return `<p>${t('외부 모델 · 파일에 검증 결과가 없습니다. 출처는 파일이 제공한 표시입니다.', 'Imported model without scores. Source label supplied by the file.')}</p>`;
    const digits = (v) => v.rmse.toFixed(2);
    const row = (v, keys) => keys.map((k) => `<span>${digits(v[k])}</span>`).join('');
    const cols = ['zero', 'subtracted', 'direct'];
    const delta = r.repeat.direct.rmse - r.repeat.zero.rmse;
    const line =
      Math.abs(delta) < 0.005
        ? t('0 기준과 오차가 비슷합니다.', 'RMSE is similar to the zero reference.')
        : delta > 0
          ? t(
              '이 검증에서는 차이를 0으로 두는 편이 더 정확했습니다.',
              'Zero difference was more accurate in this test.',
            )
          : t(
              '이 검증에서는 차이를 직접 학습한 오차가 0 기준보다 작았습니다.',
              'Direct training beat zero difference in this test.',
            );
    return `<div class="rp-row"><strong>${t('분리 검증', 'Held-out test')}</strong>
     <span>${r.paired_people}${t('명', ' people')} · ${r.pairs}${t('쌍', ' pairs')} · RMSE · mg/dL</span></div>
    <div class="rp-grid"><span>${t('기준 시점', 'Reference')}</span><span>${t('차이 0', 'Zero')}</span><span>${t('따로 예측', 'Subtract')}</span><span>${t('직접 학습', 'Direct')}</span>
    <b>+15${t('분', ' min')}</b>${row(r.repeat, cols)}
    <b>+35${t('분', ' min')}</b>${row(r.after_35, cols)}</div>
    <p id="rp-verdict">${line} ${t('직접 학습으로 개선된 참여자', 'People improved by direct training')} ${r.improved} / ${r.paired_people}</p>
    <details><summary>${t('개별 예측과 검증 방법', 'Single visits and testing')}</summary>
     <p>${r.people}${t('명', ' people')} · ${r.visits}${t('끼', ' meals')} · ${r.compositions}${t('가지 구성', ' compositions')} · ${r.folds}${t('회 분리', ' holdouts')}</p>
     <div class="rp-grid"><span>${t('한 끼', 'One meal')}</span><span>${t('성분', 'Food')}</span><span>${t('센서', 'State')}</span><span>${t('둘 다', 'Both')}</span>
     <b>+15${t('분', ' min')}</b>${row(r.single, ['nutrients', 'state', 'joint'])}</div>
     <p>${t('검증할 사람과 같은 조성의 식사를 모두 훈련에서 제외했습니다. 사람마다 같은 비중이며 작을수록 좋습니다. +15분에서 +35~60분까지 변화를 채점합니다. +35분 기준은 예측 후 구간만 다시 비교한 결과로, +35분 측정값은 예측에 쓰지 않습니다.', 'Withheld the tested person and all meals of that composition. Each person counts equally. Lower is better. Score changes from +15 to +35…60. The +35 row compares later changes only. The +35 measurement is withheld from forecasts.')}</p>
    </details>`;
  }

  function create(root, t, signal, { save, seek }) {
    const $ = (k) => root.querySelector('#rp-' + k);
    const on = (key, fn, type = 'click') => $(key).addEventListener(type, fn, { signal });
    const csvButton = root.querySelector('[data-ic=csv]');
    const inputs = defaults.map((_, i) => $('in-' + i));
    let loaded,
      job,
      visible = false,
      started = false,
      meal,
      forecast,
      levels = false;
    let history, baseline;
    let time = 0,
      selected = -1,
      width = 0,
      summary,
      names;
    function note(message = '', warn = false) {
      const el = $('note');
      el.classList.toggle('rp-caution', warn);
      el.hidden = !message;
      el.textContent = message;
    }
    function open(flag) {
      $('training').hidden = !flag;
      $('open').setAttribute('aria-expanded', String(flag));
    }
    function move(value) {
      time = value;
      if (!visible || !forecast) return;
      const j = Math.max(0, Math.min(5, Math.floor((time - 35) / 5)));
      if (selected === j) return;
      selected = j;
      $('readout').innerHTML =
        `<strong>+${times[j]}${t('분', ' min')}</strong>${names.map((label, k) => `<span class="rp-label-${k}">${label} <b>${signed(summary[k][j])}</b></span>`).join('')}`;
      $('marker').setAttribute('transform', 'translate(' + (48 + ((width - 72) * j) / 5) + ' 0)');
      times.forEach((v, i) => $('point-' + v).setAttribute('aria-pressed', String(j === i)));
    }
    function draw() {
      if (!visible || !forecast) return;
      names = levels
        ? [t('첫날', 'Day 1'), t('둘째 날', 'Day 2')]
        : [t('직접 학습', 'Direct'), t('따로 예측', 'Subtracted')];
      summary = levels ? [forecast.first, forecast.second] : [forecast.direct, forecast.subtracted];
      width = Math.max(258, $('chart').clientWidth);
      $('chart').innerHTML = chart(width, summary, names, t);
      selected = -1;
      move(time);
    }
    const values = () => inputs.map((field) => field.valueAsNumber);
    function update() {
      if (!visible) return;
      let error = '';
      forecast = undefined;
      $('origin').textContent =
        baseline != null && [inputs[0], inputs[3]].every((el) => el.valueAsNumber === baseline)
          ? t('식전 입력 반영 · 나머지는 가정', 'Baseline copied · Assumed follow-up')
          : t('가정한 센서값 · 각 5분 구간', 'Assumed readings · 5 min bins');
      const ok =
        meal.local.length === 1 &&
        meal.local[0].at < 5 &&
        meal.total[0] >= 10 &&
        meal.total.every((v, i) => v <= [150, 60, 75][i]);
      $('controls').hidden = !ok;
      if (!ok)
        error = t(
          '식사 한 건을 시작 5분 이내에 입력하세요. 탄수화물 10~150 g, 지방 0~60 g, 단백질 0~75 g까지 지원합니다.',
          'Use one meal in the first five minutes. Carbs 10–150 g, fat 0–60 g and protein 0–75 g.',
        );
      else if (!loaded) {
        if (!job)
          error = t(
            '모델 학습을 열어 예제를 실행하거나 저장한 모델을 불러오세요.',
            'Open Train model to fit an example or load a saved model.',
          );
      } else if (inputs.some((e) => !e.validity.valid || !e.value.trim())) {
        error = t('센서값 여섯 개를 40~400 mg/dL로 채워 주세요.', 'Enter all six readings in 40–400 mg/dL.');
      } else {
        const v = values();
        forecast = R.compare(loaded.model, meal.total, v.slice(0, 3), v.slice(3));
        const out = (series, x) => series.some((q) => x + q < 40 || x + q > 400);
        $('outside').hidden = !out(forecast.first, v[2]) && !out(forecast.second, v[5]);
      }
      $('invalid').hidden = !error;
      $('invalid').textContent = error;
      $('output').hidden = !forecast;
      csvButton.disabled = !forecast;
      if (!forecast) {
        $('chart').replaceChildren();
        $('readout').replaceChildren();
      }
      draw();
    }
    function setup(v, show, s) {
      visible = show;
      meal = v;
      if (!show) return;
      // A new, explicit history provides a shared starting point once. Preserve
      // both follow-up readings and any changes made during tab switches.
      if (history !== s.history) {
        history = s.history;
        const pre = history.at(-1);
        baseline = s.source !== 'body' && Number.isFinite(pre) && pre >= 40 && pre <= 400 ? pre : null;
        if (baseline != null) inputs[0].value = inputs[3].value = baseline;
      }
      $('meal').textContent =
        t('공통 식사 · ', 'Shared meal · ') +
        S.IntakeView.labels(t)
          .map((label, i) => label + ' ' + S.IntakeView.m(v.total[i]) + ' g')
          .join(' · ');
      if (!started) {
        started = true;
        prepare();
      }
      update();
    }
    function refresh() {
      const label =
        loaded?.model.source === 'synthetic'
          ? t('합성', 'Synthetic')
          : loaded
            ? t('로컬', 'Local')
            : t('미선택', 'No model');
      $('source').textContent = label + (loaded?.report ? ' · ' + loaded.report.visits + t('끼', ' meals') : '');
      $('scores').hidden = !loaded;
      $('scores').innerHTML = loaded ? scores(t, loaded.report) : '';
      $('downloads').hidden = !loaded;
      $('save-report').hidden = !loaded?.report;
      update();
    }
    function busy(on) {
      $('training').setAttribute('aria-busy', String(on));
      $('working').hidden = !on;
      $('working').querySelector('progress').value = 0;
      for (const k of ['example', 'fit', 'load', 'clear', 'save-model', 'save-report']) $(k).disabled = on;
    }
    function invalid(err, json) {
      const messages = {
        model: t(
          '반복 비교용 hwm.cgm-repeat.v1 모델을 선택하세요. 최대 16 KiB입니다.',
          'Choose a hwm.cgm-repeat.v1 model, up to 16 KiB.',
        ),
        size: t('최대 2,000행, 512 KiB입니다.', 'Maximum 2,000 rows and 512 KiB.'),
        mix: t('local과 synthetic을 섞을 수 없습니다.', 'Keep local and synthetic records separate.'),
        meal: t('성분의 양과 단위를 확인하세요.', 'Check nutrient amounts and units.'),
        sensor: t('센서값은 40~400 mg/dL입니다.', 'CGM must be in 40–400 mg/dL.'),
        overlap: t(
          '같은 사람의 기록은 65분 이상 간격을 두세요.',
          'Separate visits by at least 65 minutes per person.',
        ),
        pairs: t(
          '한 사람이 같은 성분을 두 번 먹은 짝이 없습니다.',
          'No person has two visits with matching nutrients.',
        ),
        split: t(
          '검증할 사람과 식사 조성을 빼면 다른 훈련용 기록이나 짝이 남지 않습니다.',
          'No independent training visits or pairs remain after exclusions.',
        ),
      };
      const key = json ? 'model' : err.message;
      return (
        (err.line ? String(err.line) + t('행 · ', ' · ') : '') +
        (Object.hasOwn(messages, key)
          ? messages[key]
          : t(
              '예제 CSV와 열 순서 및 값을 비교하세요.',
              'Check the format and column order against the example CSV.',
            ))
      );
    }

    async function prepare(file, json = false) {
      if (job || signal.aborted) return;
      const task = new AbortController();
      job = task;
      busy(true);
      note(
        json
          ? t('모델 확인 중…', 'Checking model…')
          : t('참여자와 조성을 분리해 학습 중…', 'Training with person and composition held out…'),
      );
      try {
        if (file?.size > (json ? R.modelBytes : R.maxBytes)) throw RangeError('size');
        const text = file ? await file.text() : S.RepeatSample;
        if (job !== task) return;
        const result = json
          ? { model: R.local(text) }
          : await R.train(text, {
              signal: task.signal,
              progress: (f) => {
                $('working').querySelector('progress').value = f;
              },
            });
        if (job !== task) return;
        loaded = result;
        note(file ? t('새 모델로 갱신했습니다.', 'Updated using the new model.') : '');
      } catch (e) {
        if (job === task) note(invalid(e, json), true);
      } finally {
        if (job === task) {
          job = undefined;
          busy(false);
          refresh();
        }
      }
    }
    function cancel() {
      job?.abort();
      job = undefined;
    }
    function reset() {
      baseline = null;
      inputs.forEach((el, i) => (el.value = defaults[i]));
      update();
    }
    function choose(mode) {
      levels = mode;
      $('compare').setAttribute('aria-pressed', String(!levels));
      $('level').setAttribute('aria-pressed', String(levels));
      draw();
    }
    function exportFile(kind) {
      const item = loaded?.[kind];
      if (item)
        save(
          new Blob([JSON.stringify(item, null, kind === 'model' ? 0 : 2) + '\n'], { type: 'application/json' }),
          'repeat-' + loaded.model.source + '.hwm-' + kind + '.json',
        );
    }
    function csv() {
      if (!visible || !forecast) return null;
      return (
        [
          'minute,ref_min,day_1_change,day_2_change,subtracted_change,direct_change,model_source',
          ...times.map((v, i) =>
            [
              v,
              15,
              forecast.first[i],
              forecast.second[i],
              forecast.subtracted[i],
              forecast.direct[i],
              loaded.model.source,
            ].join(','),
          ),
        ].join('\n') + '\n'
      );
    }
    times.forEach((m) => on('point-' + m, () => seek(m)));
    inputs.forEach((el) => el.addEventListener('input', update, { signal }));
    on('reset', reset);
    on('swap', () => {
      const before = inputs.map((e) => e.value);
      inputs.forEach((e, i) => (e.value = before[(i + 3) % 6]));
      update();
    });
    on('level', () => choose(true));
    on('compare', () => choose(false));
    on('open', () => open($('training').hidden));
    on('example', () => prepare());
    on('cancel', () => {
      cancel();
      busy(false);
      refresh();
      note(t('학습을 취소했습니다.', 'Training cancelled.'));
    });
    on('template', () =>
      save(new Blob([S.RepeatSample], { type: 'text/csv;charset=utf-8' }), 'repeat-example.hwm-episodes.csv'),
    );
    for (const [id, type] of [
      ['fit', 'csv'],
      ['load', 'json'],
    ]) {
      const key = type + '-file';
      on(id, () => $(key).click());
      on(
        key,
        () => {
          const file = $(key).files[0];
          $(key).value = '';
          if (file) prepare(file, type === 'json');
        },
        'change',
      );
    }
    on('save-model', () => exportFile('model'));
    on('save-report', () => exportFile('report'));
    on('clear', () => {
      loaded = undefined;
      reset();
      refresh();
      note(t('반복 비교 모델과 센서값을 지웠습니다.', 'Repeat model cleared. Assumed readings reset.'));
    });
    signal.addEventListener(
      'abort',
      () => {
        cancel();
        loaded = forecast = summary = meal = history = baseline = undefined;
        $('csv-file').value = $('json-file').value = '';
        inputs.forEach((el) => (el.value = ''));
      },
      { once: true },
    );
    return {
      setup,
      move,
      csv,
      resize() {
        if (visible && forecast && width !== Math.max(258, $('chart').clientWidth)) draw();
      },
    };
  }
  S.RepeatView = Object.freeze({ markup, tools, create });
})(globalThis.HWMStudio);
