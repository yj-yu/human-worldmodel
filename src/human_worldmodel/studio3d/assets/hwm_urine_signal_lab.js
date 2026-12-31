/* Two measured urine spots. Only the plasma chart has hourly readings.
 * The right-hand estimates use the pooled fit. Accuracy in the evidence
 * tab comes from independent predictions for each held-out participant. */
(function (S) {
  'use strict';
  const D = S.UrineSignalData,
    M = S.UrineSignal,
    A = S.UrineSignalDay;
  const { icon } = S.WorldView;
  const keys = (t) => ({
    mean: t('음료·시각별 평균', 'Protocol mean'),
    start: t('섭취 전 혈당', 'Starting glucose'),
    glucose: t('1시간까지 혈당', 'Glucose through 1 h'),
    blood: t('1시간 혈당과 인슐린', 'Glucose + insulin to 1 h'),
    hour2: t('2시간 혈당과 인슐린', 'Glucose + insulin to 2 h'),
    spot: t('시작 소변 신호', 'Initial urine signal'),
    both: t('시작 소변과 혈당', 'Initial urine + glucose'),
    panel: t('시작 소변·혈당·인슐린', 'Urine + glucose + insulin'),
    kernel: t('비선형 혈당 모형', 'Nonlinear glucose model'),
    carry: t('변화 없음', 'No change'),
  });
  const labels = (t) => [
    t('포도당 음료', 'Glucose drink'),
    t('초콜릿 액상식', 'Chocolate meal'),
    t('지방 강화식', 'Added fat'),
  ];
  const protocol = (t) => [
    t('3일차 08:00 · 포도당 75 g에 해당하는 음료', 'Day 3 at 08:00 · 75 g glucose equivalent'),
    t(
      '3일차 12:00 · 하루 필요 열량의 ⅓에 해당하는 초콜릿 액상식',
      'Day 3 at noon · chocolate formula, ⅓ of daily energy',
    ),
    t(
      '4일차 08:00 · 체표면적 1 m²당 지방 35 g을 목표로 한 음료',
      'Day 4 at 08:00 · target of 35 g fat per m² of body surface',
    ),
  ];
  const hour = (h, t) => (h ? '+' + h + t('시간', ' h') : t('섭취 전', 'Before'));
  const num = (v, p = 3) => v.toFixed(p);
  const times = (v) => num(v) + '×';
  const pct = (v) => (v - 1 > 0 ? '+' : '') + num((v - 1) * 100, 1) + '%';
  const diff = (v) => (v > 0 ? '+' : '') + num(v, 5);
  const tabs = (k, names) =>
    names.map((n, i) => `<button type="button" data-u4h-${k}="${i}">${n}</button>`).join('');
  function markup({ t }) {
    return `<div id="u4h-shell">
    <nav class="u4h-group" aria-label="${t('소변 비교', 'Urine comparison')}">
      ${tabs('tab', [icon('chart', 15) + t('실측과 예측', 'Measurements'), icon('pair', 15) + t('예측 성능', 'Errors'), icon('void', 16) + t('내 일정 3D', 'My day · 3D'), icon('chart', 15) + t('혈당 복원', '75 g test'), icon('pulse', 15) + t('부하 예측', 'Forecast')])}
    </nav>
    <section id="u4h-research">
     <div class="u4h-row u4h-intro">
       <div><h3>${t('4시간 뒤 소변 속 포도당 신호', 'Urine glucose signal after four hours')}</h3>
       <p>HuMet · ${t('건강한 젊은 남성 15명 · 신호를 보정한 질량분석 검사', '15 healthy young men · normalized mass spectrometry signal')}</p></div>
       <div class="u4h-group">${tabs('drink', labels(t))}</div>
     </div>
     <div id="u4h-demo" class="u4h-pair">
      <div class="u4h-panel">
        <div class="u4h-row"><h3>${t('실제로 측정한 변화', 'Observed changes')}</h3><b class="u4h-mint">U₄ / U₀</b></div>
        <p id="u4h-protocol"></p>
        <div class="u4h-read"><div><strong id="u4h-observed"></strong><small>${t('4시간 뒤 / 섭취 전 중앙값', 'Median of 4 h / before')}</small></div>
          <div id="u4h-rises"></div>
        </div>
        <div id="u4h-spots"></div>
        <p class="u4h-key">${t('같은 사람의 섭취 전 신호를 1로 놓습니다. 1~3시간에는 소변을 측정하지 않았습니다. mg/dL이나 배설량으로 환산할 수 없습니다.', 'Each person starts at 1. There were no urine measurements at hours 1–3. These signals cannot give mg/dL or excreted mass.')}</p>
        <div class="u4h-divider"></div>
        <div class="u4h-row"><h3>${t('같은 시기의 혈액 검사', 'Plasma measurements')}</h3>
          <div class="u4h-group">${tabs('analyte', [t('혈당', 'Glucose'), t('인슐린', 'Insulin')])}</div>
        </div>
        <div class="u4h-row"><span id="u4h-unit"></span><span id="u4h-window"></span></div>
        <div id="u4h-blood"></div>
        <div id="u4h-x"></div>
        <div class="u4h-legend"><span>${t('실측 중앙값', 'Median')}</span><span>${t('중간 50%', 'Middle 50%')}</span><span>${t('모형 입력', 'Model inputs')}</span></div>
        <p id="u4h-warning" class="u4h-dim"></p>
      </div>
      <div class="u4h-panel">
        <div class="u4h-row"><h3>${t('입력을 바꾸면', 'Adjust the inputs')}</h3><button id="u4h-reset" type="button">${icon('undo', 14)}${t('중앙값', 'Medians')}</button></div>
        <label class="u4h-row"><span>${t('사용할 정보', 'Use')}</span><select id="u4h-model">${Object.keys(
          M.enabled,
        )
          .map((k) => `<option value="${k}">${keys(t)[k]}</option>`)
          .join('')}</select></label>
        <div id="u4h-fields"></div>
        <p id="u4h-input-note" class="u4h-dim"></p>
        <div id="u4h-prediction" aria-live="polite"></div>
        <div id="u4h-distribution"></div>
        <div class="u4h-legend"><span>${t('실측 중앙값', 'Median')}</span><span>${t('중간 50%', 'Middle 50%')}</span><span>${t('예측', 'Forecast')}</span></div>
        <div id="u4h-comparison"></div>
        <div class="u4h-row"><button type="button" id="u4h-score">${t('다른 방법과 비교', 'Compare errors')}${icon('more', 12)}</button><button type="button" id="u4h-csv">${t('예측 CSV', 'Forecast CSV')}</button></div>
        <p class="u4h-dim">${t('화면은 15명 전체로 맞춘 식을 사용합니다. 오차는 한 명의 기록을 전부 제외한 뒤 그 사람을 예측해 계산했습니다.', 'The interactive fit uses all 15 participants. Errors come from refitting with each test person left out.')}</p>
      </div>
     </div>
     <div class="u4h-pair" id="u4h-validation" hidden>
      <section class="u4h-panel">
        <h3>${t('45번의 변화 중 몇 번을 맞혔을까', 'Direction in 45 paired comparisons')}</h3>
        <p>${t('검사 신호가 증가한 37건과 감소한 8건을 따로 셉니다. 표의 마지막 열은 선택한 음료 15건의 오차입니다.', 'Rises and decreases are scored separately. The last column uses the 15 pairs from the selected drink.')}</p>
        <div id="u4h-results"></div>
        <p class="u4h-dim">${t('오차는 변화 배수에 밑이 2인 로그를 취한 뒤 구한 평균 절대오차입니다. 두 배로 어긋나면 오차는 1입니다.', 'Mean absolute error is on log₂ ratios. A factor-of-two miss gives error 1.')}</p>
        <p class="u4h-key">${t('1시간 혈당 모형은 매번 증가를 예측했습니다. 37건을 맞혔지만, 항상 증가한다고 답해도 같은 결과입니다.', 'The one-hour glucose model predicted a rise every time. Always guessing a rise also gets 37 right.')}</p>
        <p id="u4h-delta"></p>
      </section>
      <section class="u4h-panel">
       <h3>${t('변화와 마지막 값은 다른 질문입니다', 'Change and final value')}</h3>
       <p>${t('시작 소변과 혈당을 함께 쓰는 모형을 두 기준으로 평가했습니다. 변화 기준은 사람마다 다른 시작점이 그대로 유지된다고 봅니다. 마지막 값 기준은 바로 4시간 뒤 값을 예측합니다.', 'We test the same combined model against two averages. The change benchmark carries each starting difference forward. The endpoint benchmark predicts the four-hour signal directly.')}</p>
       <div id="u4h-compare"></div>
       <p>${t('검사 신호 자체로 보면 시작점 정보를 더할 때의 이득은 기준에 따라 줄어듭니다. 크레아티닌으로 나눈 값과 크레아티닌 단독으로는 오차 차이가 반대로 바뀝니다.', 'The apparent benefit for glucose shrinks under the endpoint benchmark. The error contrast changes sign for glucose divided by creatinine and for creatinine alone.')}</p>
       <p class="u4h-dim">${t('첫날 금식 중 5회 신호의 기하평균을 기준으로 삼았습니다. 개인별 출발값이 목표 변화량에도 포함됩니다. 작은 한 집단에 대한 관찰입니다.', 'The reference is the geometric mean of five day-one fasting spots. The starting spot is also part of the target change. This is a small single cohort.')}</p>
       <details><summary>${t('검사 방법과 출처', 'Assay and sources')}</summary>
        <p>${t('삼투질 농도와 분석일 중앙값으로 보정한 LC-MS 피크입니다. 240회 소변 채취 중 세 쌍의 시점만 사용했습니다. 같은 날 정오의 검체가 두 식사에 걸쳐 쓰입니다.', 'LC-MS peaks were normalized by osmolality and run-day median. Three pairs of times were selected from 240 collections. Day-three noon is shared by two comparisons.')}</p>
        <p>HuMet · Krug et al. · DOI 10.1096/fj.11-198093<br>Weinisch et al. · DOI 10.1016/j.celrep.2024.114416<br>tools/evidence/URINE_SIGNAL.md</p>
       </details>
      </section>
     </div>
    </section>
    ${A.markup(t)}
    ${S.SparseLab.markup(t)}
    ${S.LoadForecastLab.markup(t)}
    <p id="u4h-endnote" class="u4h-bottom">${t('검사 신호와 내 일정의 모의 농도는 별개입니다. 이 연구로 음식별 요당이나 개인의 검사 결과를 예측할 수 없습니다.', 'Study signals and simulated concentrations use separate scales. This research cannot identify a food’s contribution or predict your clinical test.')}</p>
   </div>`;
  }

  function chart(fig, t, d, analyte) {
    const w = Math.max(210, Math.round(fig.clientWidth));
    const h = w < 375 ? 154 : 174,
      rows = D.fit.plasmaQuartiles.map((q) => q[d.j].map((x) => x[analyte]));
    const step = analyte ? 10 : 20;
    const floor = step * Math.floor((Math.min(...rows[0]) - 0.6) / step);
    const lo = Math.max(0, floor),
      hi = step * Math.ceil((Math.max(...rows[2]) + 0.6) / step);
    const range = Array.from({ length: 1 + Math.round((hi - lo) / step) }, (_, i) => lo + step * i);
    const gap = (w - 31) / 5,
      x = (i) => 29 + gap * (i + 0.5),
      y = (v) => 14 + ((h - 23) * (hi - v)) / (hi - lo);
    const observations = rows[1].map((v, i) => {
      const p = d.x[(analyte ? 'i' : 'g') + i];
      return `<rect x="${x(i) - 10}" width="20" y="${y(rows[2][i])}" height="${y(rows[0][i]) - y(rows[2][i])}" rx="4" fill="#24495a"/>
       <circle cx="${x(i)}" cy="${y(v)}" r="4" fill="var(--mint)" stroke="#172736" stroke-width="1.5"/>
       ${Number.isFinite(p) ? `<rect x="${x(i) - 7}" width="14" height="14" y="${y(p) - 7}" fill="none" stroke="var(--hold)" stroke-width="1.9" rx="2"/>` : ''}`;
    });
    fig.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${t('혈액 검사 중앙값과 사분위수', 'Plasma medians and quartiles')}">
      ${range.map((v) => `<path d="M27 ${y(v)}H${w}" stroke="#263e50"/><text x="21" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      ${
        Object.keys(d.x).some((k) => k[0] === (analyte ? 'i' : 'g'))
          ? `<rect x="28" width="${gap * (1 + d.hour)}" y="1" height="${h - 3}" rx="4" fill="#e19a5611"/>
      <path d="M${29 + gap * (1 + d.hour)} 0V${h}" stroke="#b48b68" stroke-dasharray="3 5"/>`
          : ''
      }
      ${observations.join('')}</svg>`;
  }
  function whisker(d, t) {
    const [lo, mid, hi] = d.folds;
    const min = Math.min(1, d.ratio, lo) - 0.06,
      max = Math.max(hi, d.ratio) + 0.06;
    const x = (v) => (100 * (v - min)) / (max - min);
    return `<div class="u4h-scale" role="img" aria-label="${t('4시간 뒤 변화 배수의 사분위수와 예측', 'Quartiles and forecast of four-hour fold change')}">
      <i style="left:${x(lo)}%;width:${x(hi) - x(lo)}%"></i>
      <b style="left:${x(mid)}%"></b><em style="left:${x(d.ratio)}%"></em>
      <span style="left:${x(1)}%">1×</span>
     </div>
     <div class="u4h-row"><span>${t('실측 25~75백분위', 'Observed quartiles')}</span><b>${times(lo)} – ${times(hi)}</b></div>`;
  }
  function validation(t, j, key, put) {
    const { scores, controls } = D;
    const label = keys(t);
    const model = ['carry', 'mean', 'start', 'glucose', 'kernel', 'blood', 'hour2', 'spot', 'both', 'panel'];
    const row = (k) => {
      const v = scores[k];
      return `<tr class="${k === key ? 'u4h-selected' : ''}"><th scope="row">${label[k]}</th><td>${v.up}/37</td><td>${v.down}/8</td><td>${num(v.mae, 4)}</td><td>${num(v.byDrink[j], 4)}</td></tr>`;
    };
    put(
      'results',
      `<table><thead><tr><th>${t('방법', 'Method')}</th><th>${t('증가', 'Up')}</th><th>${t('감소', 'Down')}</th><th>${t('전체', 'All')}</th><th>${t('선택', 'Drink')}</th></tr></thead>
    <tbody>${model.map(row).join('')}</tbody></table>
    <p class="u4h-dim">${t('선택한 음료', 'Selected drink')} · ${labels(t)[j]}</p>`,
    );
    const [delta, a, b] = scores.glucose.vsMean;
    put(
      'delta',
      t(
        '음료·시각별 평균과 비교한 오차 차이는 ',
        'Compared with the protocol average, the difference in error was ',
      ) +
        `<b>${diff(delta)}</b> · ${t('15명 기준 95% 구간', '95% interval over 15 people')} [${diff(a)}, ${diff(b)}]`,
    );
    const names = {
      glucose: t('포도당', 'Glucose'),
      ratio: t('포도당 / 크레아티닌', 'Glucose / creatinine'),
      creatinine: t('크레아티닌', 'Creatinine'),
    };
    const c = controls.glucose;
    put(
      'compare',
      `<table><thead><tr><th>${t('오차', 'Error')}</th><th>${t('평균 변화', 'Mean change')}</th><th>${t('보정', 'Combined')}</th><th>${t('평균 최종값', 'Mean end')}</th></tr></thead><tbody>
      ${Object.entries(names)
        .map(
          ([k, n]) =>
            `<tr><th scope="row">${n}</th>${['average', 'combined', 'endpoint'].map((m) => `<td>${num(controls[k][m], 5)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table>
      <div class="u4h-key">${t('포도당 신호 오차 차이', 'Error contrast for glucose')}<b>${diff(c.combined - c.average)} → ${diff(c.combined - c.endpoint)}</b></div>`,
    );
  }
  function create(dialog, l, st, config, save) {
    const { t } = l;
    const root = dialog.querySelector('#u4h-shell');
    const q = (id) => root.querySelector('#u4h-' + id),
      nodes = (key) => [...root.querySelectorAll('[data-u4h-' + key + ']')];
    const put = (id, val) => (q(id).innerHTML = val),
      text = (id, val) => (q(id).textContent = val);
    const abort = new AbortController();
    const on = (node, kind, fn) => node.addEventListener(kind, fn, { signal: abort.signal });
    const connect = (key, fn) => nodes(key).forEach((el, i) => on(el, 'click', () => fn(i)));
    const press = (key, index) =>
      nodes(key).forEach((el, i) => el.setAttribute('aria-pressed', String(i === index)));
    let j = config.drink ?? 0,
      key = config.model ?? 'glucose',
      analyte = 0,
      day = null,
      load = null,
      forecast = null,
      stage = null,
      active = 0;
    let input = M.fixture(j),
      d = null;
    function choose(k) {
      active = k;
      press('tab', k);
      q('research').hidden = k >= 2;
      q('endnote').hidden = k >= 3;
      q('forecast').hidden = k !== 4;
      q('load').hidden = k !== 3;
      root.dataset.tab = String(k);
      q('demo').hidden = k !== 0;
      q('validation').hidden = k !== 1;
      q('day').hidden = k !== 2;
      if (k !== 2) day?.pause();
      if (k !== 3) load?.pause();
      if (k !== 4) forecast?.pause();
      if (k === 2 || k === 3 || k === 4) {
        const dest = k === 2 ? q('day-stage') : root.querySelector(k === 3 ? '#us-stage' : '#lf-stage');
        if (dest !== q('3d').parentElement) dest.append(q('3d'));
        stage ??= S.RenalStage.create(q('3d'), t, { tract: true });
        if (k === 2) {
          if (day) day.refresh();
          else day = A.create(root, l, st, config, save, stage);
        } else if (k === 4) {
          if (forecast) forecast.refresh();
          else forecast = S.LoadForecastLab.create(root, l, st, config, save, stage);
        } else if (load) load.refresh();
        else load = S.SparseLab.create(root, l, config, save, stage);
      }
      if (k === 0) plot();
    }
    function fields() {
      const attr = (field) => {
        const [lo, , hi] = M.quartiles(j, field);
        const name =
          field[0] === 'u'
            ? t('시작 신호 / 기준 신호', 'Initial / fasting signal')
            : hour(Number(field[1]), t) +
              ' · ' +
              (field[0] === 'g' ? t('혈당', 'Glucose') : t('인슐린', 'Insulin'));
        const unit = field[0] === 'u' ? '×' : field[0] === 'g' ? 'mg/dL' : 'µU/mL';
        return `<label for="u4h-${field}"><span>${name}</span>
        <input type="range" id="u4h-${field}" min="0" max="1000" step="1" value="${Math.round((1000 * (input[field] - lo)) / (hi - lo))}" data-u4h-input="${field}">
        <output for="u4h-${field}" id="u4h-${field}-now"></output><small>${unit}</small></label>`;
      };
      put('fields', M.enabled[key].map(attr).join(''));
      q('fields').hidden = key === 'mean';
      text(
        'input-note',
        key === 'mean'
          ? t(
              '각 실험의 로그 변화량 평균을 다시 배수로 표시합니다.',
              'Mean log change for this drink, expressed as a ratio.',
            )
          : t(
              '슬라이더는 15명의 25~75백분위 범위입니다. 기본값은 지표별 중앙값을 조합한 예시입니다.',
              'Each slider spans the observed quartiles. Defaults combine group medians in a synthetic example.',
            ) +
              (M.enabled[key].includes('u0')
                ? t(
                    ' 기준 신호는 같은 사람의 첫날 금식 소변 5회 신호의 기하평균입니다.',
                    ' The reference is the same person’s geometric mean over five fasting samples on day one.',
                  )
                : ''),
      );
      q('model').value = key;
    }

    function plot() {
      if (active !== 0 || !d) return;
      const unit = analyte ? 'µU/mL' : 'mg/dL';
      text('unit', unit);
      text(
        'window',
        !Object.keys(d.x).some((k) => k[0] === (analyte ? 'i' : 'g'))
          ? t('이 항목은 입력에서 제외', 'Not used as an input')
          : hour(d.hour, t) + t('까지 입력', ' cutoff'),
      );
      put(
        'x',
        D.fit.plasmaQuartiles[1][j]
          .map((v, i) => `<div><b>${num(v[analyte], analyte ? 2 : 1)}</b><small>${hour(i, t)}</small></div>`)
          .join(''),
      );
      press('analyte', analyte);
      chart(q('blood'), t, d, analyte);
    }
    function show() {
      d = M.predict(j, key, input);
      for (const [k, v] of Object.entries(d.x)) {
        const s = num(v, k === 'u0' ? 3 : k[0] === 'g' ? 1 : 2);
        text(k + '-now', s);
        q(k).setAttribute('aria-valuetext', s);
      }
      const [, mid] = d.folds;
      const rises = D.observed.rise[j],
        n = D.fit.people;
      put(
        'rises',
        `<span>${t('증가', 'Up')} <b>${rises}</b> · ${t('감소', 'Down')} <b>${n - rises}</b></span>
       <div aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < rises ? 'up' : ''}"></i>`).join('')}</div>`,
      );
      text('observed', times(mid));
      text('protocol', protocol(t)[j]);
      put(
        'spots',
        [0, 1, 2, 3, 4]
          .map(
            (h) => `<div class="${h && h < 4 ? 'gap' : ''}"><small>${hour(h, t)}</small>
       <b>${h === 0 ? '1×' : h === 4 ? times(mid) : '—'}</b></div>`,
          )
          .join(''),
      );
      text(
        'warning',
        j === 1
          ? t(
              '이 액상식은 포도당 실험 직후에 제공됐습니다. 초코파이를 먹은 결과로 볼 수 없습니다.',
              'The liquid meal followed the glucose test. It cannot tell us what happens after eating a chocolate snack.',
            )
          : t(
              '실험 순서, 섭취 시각과 앞서 먹은 음식의 영향을 구분할 수 없습니다.',
              'The sequence, clock and prior intake are confounded.',
            ),
      );
      put(
        'prediction',
        `<div><strong>${times(d.ratio)}</strong><small>${t('4시간 뒤 신호 예측', 'Forecast after 4 h')}</small></div>
      <div><b>${pct(d.ratio)}</b><small>${t('시작 신호 대비', 'vs initial signal')}</small></div>`,
      );
      put('distribution', whisker(d, t));
      const r = D.scores[key],
        f = D.scores.mean;
      put(
        'comparison',
        `<div class="u4h-row"><span>${t('전체 45건 오차 · log₂', 'All 45 · log₂ MAE')}</span><b>${num(r.mae, 5)}</b></div>
       <div class="u4h-row"><span>${t('음료·시각별 평균만 쓴 오차', 'Protocol mean error')}</span><b>${num(f.mae, 5)}</b></div>
       <div class="u4h-row"><span>${t('감소를 맞힌 횟수', 'Decreases identified')}</span><b>${r.down} / 8</b></div>
       ${d.final ? `<div class="u4h-row"><span>${t('4시간 뒤 / 금식 기준', '4 h / fasting reference')}</span><b>${times(d.final)}</b></div>` : ''}`,
      );
      plot();
      validation(t, j, key, put);
    }
    function restore() {
      input = M.fixture(j);
      press('drink', j);
      fields();
      show();
    }
    connect('tab', choose);
    connect('drink', (i) => {
      j = i;
      restore();
    });
    connect('analyte', (i) => {
      analyte = i;
      plot();
    });
    on(q('model'), 'change', () => {
      key = q('model').value;
      if (!M.enabled[key].some((k) => k[0] === 'i')) analyte = 0;
      fields();
      show();
    });
    on(q('reset'), 'click', restore);
    on(q('score'), 'click', () => {
      choose(1);
      root.scrollIntoView({ block: 'start' });
    });
    on(q('fields'), 'input', (e) => {
      const k = e.target.dataset.u4hInput;
      if (!k) return;
      const [a, , b] = M.quartiles(j, k);
      input[k] = a + ((b - a) * e.target.valueAsNumber) / 1000;
      if (k[0] !== 'u') analyte = Number(k[0] === 'i');
      show();
    });
    on(q('csv'), 'click', () =>
      save(new Blob([M.csv(d)], { type: 'text/csv;charset=utf-8' }), 'hwm-humet-signal.csv'),
    );
    const observer = new ResizeObserver(() => {
      if (active === 0 && d) chart(q('blood'), t, d, analyte);
    });
    observer.observe(q('blood'));
    restore();
    choose(config.tab || 0);
    return {
      dispose() {
        observer.disconnect();
        abort.abort();
        day?.dispose();
        load?.dispose();
        forecast?.dispose();
        stage?.dispose();
        d = null;
      },
    };
  }
  S.UrineSignalLab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
