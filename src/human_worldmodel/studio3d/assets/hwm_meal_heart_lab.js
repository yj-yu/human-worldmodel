/* Local-only pulse updates. No identifiers, device connections or storage.
 * A forecast is issued using a prefix. Unmasking held measurements only
 * scores that forecast. Changing the prefix explicitly issues another one. */
(function (S) {
  'use strict';
  const M = S.MealHeart,
    D = S.MealHeartData,
    G = S.MealHeartGraph;
  const { btn, icon } = S.WorldView;
  const { at, signed, pct, fixed } = G;
  const equipment = (t) => [
    'CGMacros · ' + t('손목', 'wrist'),
    'BUT CGM · ECG',
    'BIG IDEAs · ' + t('손목', 'wrist'),
  ];
  const label = (id, html, attr = '') => `<button type="button" id="hbp-${id}" ${attr}>${html}</button>`;
  const list = (k, names) =>
    names.map((s, i) => `<button type="button" data-hbp-${k}="${i}">${s}</button>`).join('');
  const names = (t) => [t('예측 설정', 'Forecast'), t('기록 비교', 'My data'), t('실제 성능', 'Evidence')];
  const example = () => ({ minute: 480, kcal: 448, baseline: 74, readings: [86] });
  function markup({ t }) {
    const number = (j, html) =>
      `<label><span>${html}</span><input type="number" id="hbp-value-${j}" min="30" max="220" step="any" inputmode="decimal" autocomplete="off" placeholder="bpm"></label>`;
    const level = {
      four: t('네 방', '4 chambers'),
      short: t('단축', 'Short axis'),
      surface: t('표면', 'Surface'),
      casts: t('심장 안쪽', 'Cavities'),
    };
    return `<div id="hbp-shell">
     <div id="hbp-hero" class="hbp-panel">
      <div class="hbp-row hbp-top">
       <div><strong id="hbp-mode"></strong><small id="hbp-origin"></small></div>
       <div class="hbp-row">${label('controls', t('설정', 'Inputs'))}${label('home', icon('undo', 15), `aria-label="${t('심장 각도 초기화', 'Reset camera')}"`)}${label('play', t('재생', 'Play'))}</div>
      </div>
      <div id="hbp-projection">
       <div id="hbp-stage" tabindex="0" role="img" aria-label="${t('3D 심장. 드래그나 방향키로 돌리세요.', '3D heart. Drag or use arrow keys to rotate.')}"></div>
       <div id="hbp-big" aria-live="polite" aria-atomic="true"></div>
      </div>
      <div class="hbp-row hbp-anatomy">
        <div class="hbp-group">${Object.entries(level)
          .map(([k, v]) => `<button type="button" data-hbp-layer="${k}">${v}</button>`)
          .join('')}</div>
        <label><span>${t('깊이', 'Depth')}</span><input id="hbp-depth" type="range" min="-24" max="24" value="0" step="1" aria-label="${t('심장 절단 깊이 (mm)', 'Heart cut offset (mm)')}"></label>
      </div>
      <p class="hbp-dim">${t('드래그로 회전하세요. 선택한 맥박은 3D 심장의 박동 속도에만 반영됩니다.', 'Drag to rotate. The selected rate sets the beat clock only.')}</p>
     </div>
     <section id="hbp-plot" class="hbp-panel">
       <div class="hbp-row"><h3>${t('두 시간의 맥박', 'Two hours of pulse')}</h3>${label('export', t('예측 CSV', 'Forecast CSV'))}</div>
       <div class="hbp-legend"><span>${t('입력·측정', 'Readings')}</span><span>${t('시작 예측', 'Initial')}</span><span id="hbp-key"></span></div>
       <div id="hbp-graph"></div>
       <div id="hbp-time">${list(
         'point',
         G.times.map((m) => `<span>${at(m, t)}</span><b>—</b>`),
       )}</div>
       <div id="hbp-foot"></div>
       <p id="hbp-uncertainty" class="hbp-dim"></p>
     </section>
     <aside id="hbp-tools" class="hbp-panel">
      <div id="hbp-jump" class="hbp-row"><output id="hbp-next" aria-live="polite"></output>${label('back', t('그래프 ↑', 'Chart ↑'))}</div>
      <nav class="hbp-group" aria-label="${t('실험 메뉴', 'Pulse tools')}">${list('tab', names(t))}</nav>
      <div id="hbp-context" class="hbp-row"><b id="hbp-source"></b>${label('reset', icon('undo', 13) + ' ' + t('예시로', 'Example'))}</div>
      <div id="hbp-issue" hidden role="alert"></div>
      <section id="hbp-tab-0">
       <div class="hbp-row"><h3>${t('표준 아침 셰이크', 'Standard breakfast shake')}</h3><input id="hbp-start" type="time" min="05:00" max="10:59" step="60" aria-label="${t('섭취 시작 시각', 'Meal start')}" autocomplete="off"></div>
       <div id="hbp-food" class="hbp-group">${list(
         'food',
         D.model.recipes.map(([n]) => `<b>${n}</b> kcal`),
       )}</div>
       <p id="hbp-macros"></p>
       <div class="hbp-divider"></div>
       <h3>${t('언제까지 측정했나요?', 'Readings available through')}</h3>
       <div class="hbp-group" id="hbp-end">${list(
         'end',
         G.times.slice(0, 4).map((m) => at(m, t)),
       )}</div>
       <div id="hbp-pulse">${[t('식전 15분', '15 min before'), t('20~29분', '20–29 min'), t('50~59분', '50–59 min'), t('80~89분', '80–89 min')].map((s, j) => number(j, s)).join('')}</div>
       <p class="hbp-dim" id="hbp-help"></p>
       <div class="hbp-divider"></div>
       <div class="hbp-row"><h3>${t('다음 맥박 예측', 'Next readings')}</h3>${label('to-study', t('모델별 오차', 'Model errors') + icon('more', 12))}</div>
       <div class="hbp-group" id="hbp-method">${list('model', [t('학습 보정', 'Correction'), t('신경망', 'Neural nets'), t('최근 값', 'Last rate')])}</div>
       <label class="hbp-row hbp-select"><span>${t('전체 모델', 'All models')}</span><select id="hbp-select"></select></label>
       <p id="hbp-note"></p>
       <p class="hbp-dim">${t('아침 식사 관찰 자료로 학습했습니다. 연구용 추정치이므로 진단이나 치료에 사용할 수 없습니다.', 'Research estimate from breakfast observations. Do not use for diagnosis or treatment.')}</p>
      </section>
      <section id="hbp-tab-1" hidden>
       <h3>${t('예측을 먼저, 측정값은 나중에', 'Forecast first, reveal later')}</h3>
       <p>${t('다섯 구간의 맥박 중앙값을 넣거나 분 단위 CSV를 붙여 넣으세요. 기록은 이 창을 닫으면 사라집니다.', 'Enter median rates for up to five windows or paste minute data. Closing the panel discards these inputs.')}</p>
       <div class="hbp-row"><b id="hbp-record-meal"></b>${label('edit', t('식사 설정', 'Meal settings'))}</div>
       <div id="hbp-summaries">${G.times.map((m, j) => `<label><span>${at(m, t)}</span><input id="hbp-summary-${j}" type="number" inputmode="decimal" min="30" max="220" placeholder="—" step="any" autocomplete="off"></label>`).join('')}</div>
       <div class="hbp-row"><span class="hbp-dim">${t('식전은 필수 · 30~220 bpm', 'Baseline required · 30–220 bpm')}</span>${label('use', t('값 적용', 'Use values'))}</div>
       <details id="hbp-csv"><summary>${t('분 단위 CSV로 입력', 'Paste a minute CSV')}</summary>
        <p>${t('첫 줄은 minute,bpm입니다. 식사 시작 기준 −15~119분 정수와 30~220 bpm만 입력하세요. 이름과 날짜는 빼세요.', 'Use minute,bpm as the header. Enter integer minutes −15 to 119 relative to the start and 30–220 bpm. Omit names and dates.')}</p>
        <textarea id="hbp-data" aria-label="${t('분과 맥박', 'Minute and pulse')}" placeholder="minute,bpm&#10;-15,74&#10;-14,76" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
        <div class="hbp-row">${label('dummy', t('합성 예시', 'Synthetic CSV'))}${label('load', t('중앙값 계산', 'Read medians'))}</div>
        <p>${t('중복된 분은 먼저 중앙값으로 합칩니다. 식전 15분 중 10분, 식후 각 구간 10분 중 7분 이상이 필요합니다.', 'Duplicate minutes are combined by median. We require 10 of 15 minutes before and 7 of 10 per window after.')}</p>
       </details>
       <span id="hbp-feedback" role="status"></span>
       <div id="hbp-review" hidden>
        <div class="hbp-row"><h3>${t('예측 시점', 'At forecast time')}</h3>${label('clear', t('기록 지우기', 'Clear data'))}</div>
        <div class="hbp-group" id="hbp-checkpoints">${list(
          'end',
          G.times.slice(0, 4).map((m) => at(m, t)),
        )}</div>
        <div id="hbp-scan"></div>
        ${label('reveal', t('이후 측정값 공개', 'Reveal later readings'))}
        <div id="hbp-grade"></div>
       </div>
       <p class="hbp-dim">${t('이 화면에서만 계산합니다. 예측 CSV를 내려받으면 보정에 쓴 값도 파일에 담깁니다.', 'Calculations stay in this panel. Exported CSVs include the values supplied to the forecast.')}</p>
      </section>
      <section id="hbp-tab-2" hidden>
       <h3>${t('다른 사람의 기록으로 검증', 'Held-out participants')}</h3>
       <p>${t('표준 셰이크로 학습한 보정과 신경망을 다른 두 연구의 아침 식사에도 적용했습니다.', 'We trained on standard shakes and tested the same predictors on breakfasts in two other studies.')}</p>
       <div id="hbp-evidence"></div>
       <details><summary>${t('학습과 자료 출처', 'Training and licenses')}</summary>
         <p>${t('참여자 한 명의 전체 기록을 뺀 채 학습·평가했습니다. 다른 두 연구에는 전체 학습 계수를 적용했습니다. 최근 맥박을 입력한 신경망은 입력 8개, 은닉 유닛 8개, 출력 3개를 사용합니다.', 'Each CGMacros test person was excluded throughout fitting. We transferred a pooled fit to two other releases. The neural ensemble uses eight inputs, eight hidden units and three outputs per network.')}</p>
         <p>${t('당일 활동과 센서 차이가 섞여 있습니다. 음식의 인과 효과는 분리되지 않습니다.', 'Activity and sensor differences also influence the readings. These estimates cannot isolate food effects.')}</p>
         <p>Gutierrez-Osuna et al. · CGMacros 1.0.0 · CC BY-NC-SA 4.0<br> DOI ${D.sources.cgmacros} · ${D.model.licenseURL}<br>
         Saclova et al. · BUT CGM 1.0.0 · CC BY 4.0<br> DOI ${D.sources.brno}<br>
         Cho et al. · BIG IDEAs 1.1.3 · ODC-By 1.0<br> DOI ${D.sources.duke}</p>
       </details>
       <div class="hbp-row"><small>${D.model.documentation}</small>${label('weights', t('모델 JSON', 'Model JSON'))}</div>
      </section>
      <div class="hbp-row hbp-end"><span>${t('비상업 연구용', 'Noncommercial research')} · CC BY-NC-SA 4.0</span>${btn('meal-flow-study', t('식후 혈류 실험', 'Open meal flow'), icon('vessels', 14) + t('식후 혈류', 'Meal flow') + icon('more', 11))}</div>
     </aside>
   </div>`;
  }

  function evidence(t, k, chosen) {
    // Score each algorithm on the same horizons for the selected issuance time.
    const point = Math.max(k, 1),
      r = D.studies.map((d) => d.scores[point - 1]);
    const header = ['CGMacros', 'BUT CGM', 'BIG IDEAs'];
    const num = (v) => v.toFixed(2);
    const row = (key, f, c = '') =>
      `<tr class="${c}"><th scope="row">${key}</th>${r.map((v, i) => `<td>${f(v, i)}</td>`).join('')}</tr>`;
    const table = (lines) =>
      `<table><thead><tr><th scope="col">${t('기록', 'Study')}</th>${header.map((n) => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${lines}</tbody></table>`;
    const options = G.order.filter((key) => key in r[0].mae),
      n = G.names(t);
    const past = G.times[point];
    const rates = D.studies.map((d) => d.bands.updated);
    return `<p>${t('식후 ' + past + '분 기준 · ' + (past + 30) + (point < 3 ? '~120' : '') + '분까지의 평균 절대오차입니다. 각 사람의 비중은 같습니다. 낮을수록 정확합니다.', 'At +' + past + ' min. Mean absolute error at ' + (past + 30) + (point < 3 ? '–120' : '') + ' min with equal weight per person. Lower is better.')}</p>
     ${table(row(t('사람 / 끼니', 'People / meals'), (_, i) => D.studies[i].people + ' / ' + D.studies[i].meals) + row(t('센서', 'Sensor'), (_, i) => equipment(t)[i].split(' · ')[1]) + options.map((key) => row(n[key], (s) => num(s.mae[key]), key === chosen ? 'hbp-chosen' : '')).join(''))}
     <span class="hbp-dim">bpm · ${t('분당 박동 수', 'beats per minute')}</span>
     <p class="hbp-callout">${t('30분 측정으로 시작 예측은 개선됐습니다. 최근 값 유지와 단순 평균까지 모두 이긴다는 사전 기준은 통과하지 못했습니다.', 'The 30-minute update improved the start forecast. It failed the pre-set test against both the last reading and the simple average.')}</p>
     <h4>${t('30분 보정 범위에 실제로 들어온 비율', 'Coverage after the 30-minute update')}</h4>
     ${table(row(t('한 시점씩', 'Per time'), (_, i) => pct(rates[i].mean)) + row(t('세 시점 모두', 'All three'), (_, i) => pct(rates[i].whole)))}
     <p class="hbp-dim">${t('60·90·120분마다 90% 포함을 목표로 했습니다. 브르노 심전도의 세 시점이 모두 범위에 들어온 비율은 절반 정도였습니다.', 'The target was 90% at each time. In Brno, only about half the ECG episodes fell inside all three bands.')}</p>
     <details><summary>${t('시작 예측과의 차이', 'Difference from the start forecast')}</summary>
      <p>${t('학습 보정 오차에서 시작 예측 오차를 뺐습니다. 괄호 안은 사람 단위로 다시 추출한 95% 구간입니다.', 'Correction minus initial error. Brackets give 95% intervals resampled by person.')}</p>
      ${r.map((v, i) => `<div class="hbp-row"><span>${header[i]}</span><b>${num(v.comparison.ridge[0])} [${v.comparison.ridge.slice(1).map(num).join(', ')}]</b></div>`).join('')}
     </details>`;
  }
  function create(dialog, { t }, config, save, software) {
    const root = dialog.querySelector('#hbp-shell');
    const q = (id) => root.querySelector('#hbp-' + id);
    const nodes = (tag) => [...root.querySelectorAll('[data-hbp-' + tag + ']')];
    const input = (i) => q('value-' + i);
    const field = (j) => q('summary-' + j);
    const controller = new AbortController(),
      { signal } = controller;
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal });
    const bind = (id, fn) => on(q(id), 'click', fn);
    const bindGroup = (name, fn) =>
      nodes(name).forEach((el) => on(el, 'click', () => fn(Number(el.getAttribute('data-hbp-' + name)))));
    const press = (name, i) =>
      nodes(name).forEach((el) =>
        el.setAttribute('aria-pressed', String(Number(el.getAttribute('data-hbp-' + name)) === i)),
      );
    const scene = S.MealHeartScene.create(root, t, software, signal);
    const names = G.names(t);
    let tab = 0,
      point = 2,
      recipe = 1,
      k = 1,
      key = 'updated',
      f = null;
    let held = null,
      shown = false,
      origin = 'demo';
    let generated = '';
    const select = (i) => {
      tab = i;
      press('tab', i);
      for (let n = 0; n < 3; n++) q('tab-' + n).hidden = i !== n;
    };
    const jump = (id) => q(id).scrollIntoView({ block: 'start' });
    bind('controls', () => jump('tools'));
    bind('back', () => jump('plot'));
    bindGroup('tab', select);
    bind('to-study', () => select(2));
    bind('edit', () => select(0));
    const candidates = ['updated', 'neural', 'last'];
    function review() {
      q('review').hidden = !held;
      q('grade').innerHTML = '';
      if (!held) return;
      const later = held.values.slice(k + 1);
      const text = held.counts
        ? t('구간별 기록(분) ', 'Minutes per window ') + held.counts.join(' · ')
        : t('직접 입력한 중앙값', 'Entered medians');
      q('scan').textContent = text;
      q('reveal').disabled = !f || !later.some(Number.isFinite);
      q('reveal').textContent = shown
        ? t('이후 값 숨기기', 'Hide later readings')
        : t('이후 측정값 공개', 'Reveal later readings');
      if (!shown || !f) return;
      const rows = [];
      let score = 0,
        before = 0;
      later.forEach((x, i) => {
        if (!Number.isFinite(x)) return;
        const j = k + i;
        const y = f.predictions[key][i];
        rows.push(
          `<tr><th scope="row">${at(G.times[j + 1], t)}</th><td>${fixed(x)}</td><td>${fixed(y)}</td><td>${signed(y - x)}</td></tr>`,
        );
        score += Math.abs(y - x);
        before += Math.abs(f.before[j] - x);
      });
      if (!rows.length) return;
      q('grade').innerHTML =
        `<table><thead><tr><th>${t('구간', 'Time')}</th><th>${t('측정', 'Actual')}</th><th>${t('예측', 'Forecast')}</th><th>${t('예측−측정', 'Error')}</th></tr></thead><tbody>${rows.join('')}</tbody></table>
      <p>${t('평균 절대오차 · 시작 예측 ', 'Mean absolute error · initial ')}${fixed(before / rows.length)} → <b>${fixed(score / rows.length)} bpm</b> · ${names[key]}</p>`;
    }
    function draw() {
      if (!f) return;
      const v = G.series(f, key, shown ? held?.values : null);
      const r = v[point],
        early = r.i < 0;
      G.graphic(q('graph'), t, v, k, point);
      press('point', point);
      nodes('point').forEach((button, j) => {
        const value = fixed(v[j].value);
        button.querySelector('b').textContent = value;
        button.dataset.hbpKind = j <= k ? 'past' : 'future';
        button.setAttribute(
          'aria-label',
          [at(v[j].m, t), j <= k ? t('입력', 'Input') : names[key], value + ' bpm'].join(' '),
        );
      });
      const time = M.clock(f.minute + r.m);
      const title = early ? t('입력 맥박', 'Input rate') : t('예측 맥박', 'Forecast');
      q('big').innerHTML =
        `<span>${time} · ${at(r.m, t)}</span><small>${title}</small><strong>${fixed(r.value)}</strong><b>bpm</b>
        <div>${t('식전 대비', 'vs baseline')} <em>${signed(r.value - f.baseline)}</em></div>`;
      q('key').textContent = names[key];
      const window = point ? r.m - 10 + '–' + (r.m - 1) : '−15–−1';
      q('foot').innerHTML = `<span>${window}${t('분 중앙값', ' min median')}</span>
       ${point ? `<span>${t('시작 예측', 'Initial')} <b>${fixed(r.base)}</b></span>` : ''}
       ${!early && Number.isFinite(r.measured) ? `<span>${t('측정', 'Actual')} <b>${fixed(r.measured)}</b></span>` : ''}
       ${r.width ? `<span>${t('오차 범위', 'Band')} <b>${fixed(r.value - r.width)}–${fixed(r.value + r.width)}</b></span>` : ''}`;
      const band = f.bands[key];
      const valid = M.validRate(r.value);
      const c =
        f.k === 1 && key === 'updated'
          ? t(
              '30분 보정 후 실제 맥박이 범위 안에 든 비율은 CGMacros 89.2%, 브르노 71.2%, 듀크 93.1%였습니다.',
              'Coverage averaged 89.2% on CGMacros, 71.2% in Brno and 93.1% at Duke.',
            )
          : t(
              '시작 예측의 60~120분 오차 분포를 사용합니다.',
              'Widths use errors at 60 to 120 minutes for the initial forecast.',
            );
      q('uncertainty').textContent = !valid
        ? t(
            '센서 허용 범위를 벗어난 추정치라 재생을 중지했습니다.',
            'Playback paused because this rate exceeds the sensor range.',
          )
        : band
          ? t(
              '세로 막대는 학습 자료에서 정한 범위입니다. ',
              'Vertical bars use training-set error widths. ',
            ) + c
          : t(
              '이 조건의 오차 범위는 검증하지 않았습니다. 선은 각 구간을 이어 줍니다.',
              'No band tested for this choice. Lines connect separate windows.',
            );
      scene.set(r.value);
    }

    function explain() {
      const tips = {
        ridge: t(
          '식전 맥박, 시작 시각, 열량과 세 영양소로 추정합니다.',
          'Uses pre-meal rate, local time, energy and three macronutrients.',
        ),
        carry: t('식전 맥박을 계속 유지한다고 봅니다.', 'Holds the baseline rate at every target.'),
        context: t(
          '음식 정보 없이 식전 맥박과 시각으로 추정합니다.',
          'Uses only baseline pulse and clock time.',
        ),
        neural: t(
          '첫 30분을 본 신경망 5개의 평균입니다. 브르노 연구에서 선형 보정보다 오차가 1.40 bpm 컸습니다.',
          'Average of five networks given the 30-minute rate. Error was 1.40 bpm higher than the linear correction in Brno.',
        ),
        last: t('마지막 측정값이 유지된다고 봅니다.', 'Holds the last reading fixed.'),
        average: t('식전과 가장 최근 측정값의 중간입니다.', 'Halfway between baseline and the latest rate.'),
        direct: t(
          '측정한 모든 구간을 한꺼번에 넣어 학습한 선형 회귀입니다.',
          'A linear model trained jointly on all observed windows.',
        ),
        half: t(
          '최근 측정값과 시작 예측 차이의 절반을 남은 시점에 더합니다.',
          'Adds half the latest error to each remaining forecast.',
        ),
        noFood: t(
          '음식 정보를 입력에서 뺀 보정 방법입니다.',
          'Applies a separate correction trained without food inputs.',
        ),
      };
      if (key === 'updated') {
        const gains = D.model.fit.updates[k].food;
        const add = f.predictions.updated[0] - f.predictions.ridge[0],
          when = (k + 1) * 30;
        const terms = f.errors
          .map((err, i) => '(' + signed(err) + ') × ' + gains[i][0].toFixed(2))
          .join(' + ');
        q('note').innerHTML =
          `${t('실측값과 최초 예측의 차이를 식후 ' + when + '분 예측에 반영합니다.', 'Observed minus initial rates adjust the +' + when + ' min forecast.')}
        <b>${terms} ≈ ${signed(add)} bpm</b>`;
      } else q('note').textContent = tips[key];
    }
    function refresh() {
      const time = M.minute(q('start').value),
        baseline = input(0).valueAsNumber;
      const readings = Array.from({ length: k }, (_, j) => input(j + 1).valueAsNumber);
      const [kcal, c, p, l] = D.model.recipes[recipe];
      press('food', recipe);
      q('macros').textContent = t(
        '탄수화물 ' + c + ' · 단백질 ' + p + ' · 지방 ' + l + ' g',
        'Carb ' + c + ' · Protein ' + p + ' · Fat ' + l + ' g',
      );
      q('record-meal').textContent = (M.validTime(time) ? M.clock(time) : '—') + ' · ' + kcal + ' kcal';
      const source = {
        demo: t('가상 예시', 'Synthetic example'),
        test: t('합성 CSV', 'Synthetic CSV'),
        record: t('이 창에서만 처리', 'Local record'),
        custom: t('입력한 값', 'Entered values'),
        edit: t('예시 편집', 'Edited example'),
      };
      q('origin').textContent = source[origin];
      q('source').textContent = source[origin] + '  /  ' + at(k * 30, t);
      q('source').dataset.local = held ? '1' : '0';
      const ok = M.validTime(time) && [baseline, ...readings].every(M.validRate);
      q('issue').hidden = ok;
      q('issue').textContent = ok
        ? ''
        : t(
            '시작은 05:00~10:59, 활성 구간은 모두 30~220 bpm으로 입력하세요.',
            'Use 05:00–10:59 and 30–220 bpm in every active window.',
          );
      q('plot').classList.toggle('hbp-invalid', !ok);
      q('plot').inert = !ok;
      q('next').textContent = t('입력 확인', 'Check inputs');
      q('export').disabled = !ok;
      q('select').disabled = !ok;
      for (let j = 0; j <= 3; j++) {
        const e = input(j);
        e.parentElement.hidden = j > k;
        e.readOnly = !!held;
      }
      q('pulse').style.setProperty('--cols', k + 1);
      press('end', k);
      for (const el of nodes('end')) {
        const j = Number(el.dataset.hbpEnd);
        el.disabled = !!held && !held.values.slice(0, j + 1).every(M.validRate);
      }
      nodes('model').forEach((el, j) => (el.disabled = !ok || !k || (j === 1 && k !== 1)));
      const prompt = t(
        '신경망은 30분까지 입력하면 선택할 수 있습니다.',
        'Neural comparison is available at +30 min only.',
      );
      q('help').textContent = held
        ? t('기록 비교에서 새 기록을 넣거나 지울 수 있습니다.', 'Edit or clear readings in My data.')
        : prompt + ' ' + t('각 칸에 중앙값을 넣으세요.', 'Enter one median per window.');
      shown = false;
      if (!ok) {
        f = null;
        scene.set(0);
        q('big').innerHTML = '';
        q('note').textContent = '';
        q('evidence').innerHTML = evidence(t, k, '');
        q('mode').textContent = t('입력 확인', 'Check inputs');
        review();
        return;
      }
      f = M.forecast({ minute: time, kcal, baseline, readings });
      if (!Object.hasOwn(f.predictions, key)) key = k ? 'updated' : 'ridge';
      q('select').innerHTML = G.order
        .filter((name) => name in f.predictions)
        .map((name) => `<option value="${name}">${names[name]}</option>`)
        .join('');
      q('select').value = key;
      press('model', candidates.indexOf(key));
      if (f.typical.includes(false)) {
        q('issue').hidden = false;
        q('issue').textContent = t(
          '학습 기록의 가운데 90%를 벗어난 입력입니다. 이 조건의 신뢰도는 낮을 수 있습니다.',
          'An input falls outside the middle 90% of training records. Predictions may be unreliable.',
        );
      }
      q('next').textContent = at(30 * (k + 1), t) + ' · ' + fixed(f.predictions[key][0]) + ' bpm';
      q('mode').textContent = names[key];
      q('evidence').innerHTML = evidence(t, k, key);
      explain();
      draw();
      review();
    }
    function setEnd(i) {
      const change = k !== i;
      k = i;
      point = k + 1;
      if (held) for (let j = 0; j <= 3; j++) input(j).value = j <= k ? held.values[j] : '';
      if (!held && origin === 'demo')
        for (let j = 1; j <= 3; j++) input(j).value = j <= k ? [86, 82, 89][j - 1] : '';
      if (change && (key === 'ridge' || (key === 'neural' && k !== 1))) key = k ? 'updated' : 'ridge';
      refresh();
      if (!f && !held && tab === 0)
        for (let j = 0; j <= k; j++)
          if (!M.validRate(input(j).valueAsNumber)) {
            input(j).focus();
            break;
          }
    }
    bindGroup('end', setEnd);
    bindGroup('point', (i) => {
      point = i;
      draw();
    });
    const change = () => {
      if (origin === 'demo') origin = 'edit';
      refresh();
    };
    on(q('start'), 'input', change);
    for (let j = 0; j <= 3; j++) on(input(j), 'input', change);
    bindGroup('food', (i) => {
      recipe = i;
      change();
    });
    bindGroup('model', (i) => {
      key = candidates[i];
      refresh();
    });
    on(q('select'), 'change', () => {
      key = q('select').value;
      refresh();
    });
    function clear() {
      held = null;
      shown = false;
      generated = '';
      for (let j = 0; j < 5; j++) field(j).value = '';
      q('feedback').textContent = '';
      q('csv').open = false;
      q('data').value = '';
      q('scan').textContent = '';
      q('grade').innerHTML = '';
    }
    function start(v, model, demo) {
      clear();
      origin = demo ? 'demo' : 'custom';
      recipe = D.model.recipes.findIndex((row) => row[0] === v.kcal);
      k = v.readings.length;
      point = k + 1;
      key = k ? model : 'ridge';
      q('start').value = M.clock(v.minute);
      for (let j = 0; j <= 3; j++) input(j).value = [v.baseline, ...v.readings][j] ?? '';
      refresh();
    }
    const reset = () => {
      start(example(), 'updated', true);
      select(0);
    };
    bind('reset', reset);
    bind('clear', () => {
      start(example(), 'updated', true);
      q('feedback').textContent = t('기록을 지웠습니다.', 'Record cleared.');
    });
    function accept(record, demo = false) {
      held = record;
      origin = demo ? 'test' : 'record';
      generated = '';
      for (let j = 0; j < 5; j++) field(j).value = '';
      q('csv').open = false;
      q('data').value = '';
      q('feedback').textContent = t(
        '적용했습니다. 이후 수치는 공개할 때까지 숨깁니다.',
        'Loaded. Future rates stay hidden until revealed.',
      );
      key = 'updated';
      setEnd(M.validRate(held.values[1]) ? 1 : 0);
    }
    function fail(text) {
      q('feedback').textContent =
        text + (held ? t(' 이전 기록은 유지됩니다.', ' Previous record retained.') : '');
    }
    bind('use', () => {
      const v = G.times.map((m, j) =>
        field(j).validity.badInput ? NaN : field(j).value === '' ? null : field(j).valueAsNumber,
      );
      if (!M.validRate(v[0]) || v.some((x) => x !== null && !M.validRate(x)))
        return fail(
          t('식전 값과 30~220 bpm 범위를 확인하세요.', 'Check baseline and the allowed 30–220 bpm range.'),
        );
      accept({ values: v });
    });
    bind('dummy', () => {
      generated =
        'minute,bpm\n' +
        Array.from({ length: 135 }, (_, i) =>
          [i - 15, Math.round(79 + Math.sin(i * 0.075) * 6 + Math.cos(i * 1.6) * 3)].join(','),
        ).join('\n');
      q('data').value = generated;
    });
    bind('load', () => {
      const csv = q('data').value;
      let record;
      try {
        record = M.parse(csv);
      } catch (e) {
        return fail(
          e.message === 'coverage'
            ? t('식전 15분 중 최소 10분이 필요합니다.', 'Supply at least 10 of 15 baseline minutes.')
            : t('두 열의 형식, 분 범위와 맥박을 확인하세요.', 'Check column format, minute range and pulse.'),
        );
      }
      accept(record, csv === generated);
    });
    bind('reveal', () => {
      if (!f || !held) return;
      shown = !shown;
      review();
      draw();
    });
    bind('weights', () =>
      save(
        new Blob([JSON.stringify(D.model, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-breakfast-pulse.json',
      ),
    );
    bind('export', () => {
      if (f) save(new Blob([M.csv(f)], { type: 'text/csv;charset=utf-8' }), 'hwm-breakfast-forecast.csv');
    });
    const observer = new ResizeObserver(() => {
      if (f) G.graphic(q('graph'), t, G.series(f, key, shown ? held?.values : null), k, point);
    });
    observer.observe(q('graph'));
    start(config.input || example(), config.model || 'updated', !config.input);
    select(config.tab || 0);
    if (config.tab && matchMedia('(max-width:880px)').matches) jump('tools');
    return {
      dispose() {
        controller.abort();
        observer.disconnect();
        scene.dispose();
        clear();
        f = null;
        for (let j = 0; j <= 3; j++) input(j).value = '';
      },
    };
  }
  S.MealHeartLab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
