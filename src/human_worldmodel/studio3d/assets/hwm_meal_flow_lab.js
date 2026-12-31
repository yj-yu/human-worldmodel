/* Compare the mean-flow fit, the two renal boundary conditions and
 * held-out group summaries. Sliders are local. No schedule is rewritten. */
(function (S) {
  'use strict';
  const M = S.MealFlow,
    D = S.MealFlowData;
  const { btn, icon } = S.WorldView;
  const digits = [2, 3, 0];
  const number = (x, i) => x.toFixed(digits[i]);
  const delta = (x, d = 0) => (Number(x.toFixed(d)) > 0 ? '+' : '') + Number(x.toFixed(d)).toFixed(d);
  const names = (t) => [
    t('심박수', 'Heart rate'),
    t('심박출량', 'Cardiac output'),
    t('상장간막동맥', 'Mesenteric · SMA'),
  ];
  const labels = (t) => [t('시간', 'Time'), t('열량 포함', 'Time + kcal')];
  const phases = (a, fn) => Array.from({ length: 121 + a.duration }, (_, i) => fn(i));
  const rows = (a) =>
    phases(a, (time) => [
      time,
      ...M.scheduled(a.kcal, time, a.duration, 'clock'),
      ...M.scheduled(a.kcal, time, a.duration, 'dose'),
    ]);
  function summaryCsv() {
    const table = [['outcome', 'unit', 'study_summary', 'observed_change', 'clock_change', 'energy_change']];
    for (const [i, key] of D.outputs.entries()) {
      const v = D.external[key];
      v.order.forEach((title, j) =>
        table.push([key, D.units[i], title, v.observed[j], v.clock[j], v.dose[j]]),
      );
    }
    return table.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  function curveCsv(a) {
    const table = [
      [
        'minute_from_start',
        'meal_kcal',
        'intake_minutes',
        'profile',
        ...['clock', 'energy'].flatMap((k) =>
          ['bpm', 'L_per_min', 'SMA_mL_per_min'].map((u) => k + '_delta_' + u),
        ),
      ],
    ];
    for (const [time, ...r] of rows(a))
      table.push([
        time,
        a.kcal,
        a.duration || '',
        a.duration ? 'uniform' : 'scheduled_default',
        ...r.map((v) => v.toFixed(6)),
      ]);
    return table.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  const papers = (t) => ({
    Balks: [
      'Balks',
      '650 kcal · 30 min',
      t(
        '19명. 대동맥 뿌리에서 얻은 평균 1회 박출량과 평균 심박수의 곱으로 분당 유량을 근사했습니다. 600–700 kcal 중간값을 썼습니다.',
        '19 people. Cardiac output was approximated by multiplying mean aortic bulb stroke volume by mean heart rate. Energy uses the midpoint of 600–700 kcal.',
      ),
      '10.1002/jmri.70405',
    ],
    Muller15: [
      'Muller',
      '800 kcal · 15 min',
      t(
        '14명. 15분과 30분에 보고한 최고 심박수 변화가 같습니다. 섭취에 15분이 걸렸다고 가정했습니다. 800 kcal는 외삽입니다.',
        '14 people. The same peak pulse change was reported at 15 and 30 minutes. We assumed 15 minutes to eat. 800 kcal is an extrapolation.',
      ),
      '10.1159/000200952',
    ],
    Muller30: [
      'Muller',
      '800 kcal · 30 min',
      t(
        '14명. 오른쪽 신장 혈류 변화는 작았습니다. 섭취에 15분이 걸렸다고 가정했습니다. 800 kcal는 학습 범위를 벗어납니다.',
        '14 people. The reported change in right renal flow was small. We assumed a 15-minute meal. 800 kcal exceeds the training range.',
      ),
      '10.1159/000200952',
    ],
    Siebner: [
      'Siebner',
      '398 kcal · ' + t('최고', 'peak'),
      t(
        '젊은 성인 17명. 각자 도달한 최고 변화의 평균과 집단 모형이 예측한 45분 이내 최고 변화는 서로 다른 요약치입니다.',
        '17 young adults. We compare the average of individual peaks with the peak of the group curve over 45 minutes. These summaries can differ.',
      ),
      '10.1038/s41598-024-58111-w',
    ],
    Gasbjerg: [
      'Gasbjerg',
      '300 kcal · ' + t('평균', 'mean'),
      t(
        '남성 10명, 포도당 섭취 전후 평균 차이입니다. 물을 마셨을 때의 차이도 빼면 377 mL/min입니다. 예측은 10–90분에 10분마다 구해 평균했습니다.',
        '10 men. Mean after glucose minus baseline. Subtracting the water response gives 377 mL/min. Predictions average 10 to 90 minutes at 10-minute intervals.',
      ),
      '10.1002/nbm.70348',
    ],
  });
  function markup({ t }) {
    const range = (k, label, lo, hi) =>
      `<label class="mfx-control" for="mfx-${k}"><span>${label}</span><input type="range" id="mfx-${k}" min="${lo}" max="${hi}" step="1"><output id="mfx-${k}-value" for="mfx-${k}"></output></label>`;
    return `<div id="mfx-shell">
   <div class="mfx-subnav">${names(t)
     .map(
       (label, i) =>
         `<button data-mfx-index="${i}" type="button"><span>${label}</span><small>${D.units[i]}</small></button>`,
     )
     .join('')}
      ${btn('pulse-open-food', t('일정의 식후 혈류로 이동', 'See meal flow in the scheduled day'), icon('vessels', 16) + t('전신 3D', 'Body 3D') + icon('more', 13))}
   </div>
   <div class="mfx-pair">
   <section class="mfx-panel">
    <div class="mfx-row"><h3>${t('한 끼를 바꾸면', 'Change one meal')}</h3>
     <button id="mfx-reset" type="button">${t('처음 값', 'Reset')} ${icon('undo', 13)}</button></div>
    <p id="mfx-source"></p>
    <div class="mfx-fields">${range('kcal', t('열량', 'Energy'), 239, 717)}${range('duration', t('먹는 시간', 'Intake'), 0, 15)}${range('time', t('시작 후', 'From start'), 0, 135)}</div>
    <div class="mfx-row"><b id="mfx-axis"></b><button id="mfx-curve" type="button">${t('예측 CSV', 'Curve CSV')}</button></div>
    <div id="mfx-chart">
     <div id="mfx-scale"><span></span><span></span><span>0</span></div>
     <div id="mfx-inside"><svg viewBox="0 0 500 140" preserveAspectRatio="none" aria-hidden="true">
       <rect width="0" height="140" id="mfx-intake"/>
       <path d="M0 1H500M0 70H500M0 139H500" id="mfx-grid"/>
       <path id="mfx-clock"/><path id="mfx-dose"/>
       <path d="M0 0V140" id="mfx-cursor"/><circle id="mfx-pa" r="4"/><circle id="mfx-pb" r="4"/>
     </svg>
     <div id="mfx-x"></div>
     </div>
    </div>
    <div class="mfx-row" id="mfx-est"><span class="mfx-time"></span><span class="mfx-energy"></span></div>
    <h4>${t('두 신장 혈류를 유지한다면', 'Holding both kidneys at baseline')}</h4>
    <table id="mfx-hold"></table><p id="mfx-foot"></p>
    ${btn("meal-heart",t("식후 맥박을 직접 보정하기","Update breakfast pulse from a reading"),icon("pulse",14)+t("식후 맥박 예측","Breakfast pulse forecast")+icon("more",12))}
   </section>
   <section class="mfx-panel">
    <div class="mfx-row"><h3>${t('다른 연구에서의 오차', 'Errors in other studies')}</h3>
      <button id="mfx-download" type="button">${t('대조표 CSV', 'Studies CSV')}</button>
    </div>
    <p id="mfx-question"></p>
    <div id="mfx-scores"></div>
    <p class="mfx-note">${t('평균 절대오차가 작을수록 측정치에 가깝습니다. 논문마다 같은 비중을 줬습니다.', 'Lower mean absolute error is closer to measured values. Each study has equal weight.')}</p>
    <h4 id="mfx-legend"></h4>
    <div id="mfx-studies"></div>
    <div class="mfx-info" id="mfx-detail" aria-live="polite"></div>
    <details><summary>${t('학습 자료와 한계', 'Training data and limits')}</summary><div id="mfx-method">
      <p>${t('혼합식, 쌀 푸딩, 포도당 연구 세 건의 집단 평균 변화를 사용했습니다. 세 가지 상승·감쇠 곡선을 음수가 아닌 가중치로 합쳤습니다. 열량 모형은 섭취량에 따라 곡선의 크기도 바꿉니다.', 'We used group changes after mixed meals, rice pudding and glucose. Both fits combine three rise-and-decay curves with nonnegative weights. The energy fit also scales them with meal size.')}</p>
      <p>${t('장 동맥 학습 자료는 여성 8명입니다. 가장 큰 식사의 그림을 적분하면 61.0 L로 보고치 47.7 L와 다릅니다. 개인차와 운동 중 식사 효과는 검증하지 않았습니다.', 'Only eight women contributed to SMA training. The largest-meal plot integrates to 61.0 L versus 47.7 L reported. Individual responses and combined exercise and eating remain untested.')}</p>
      <p>${t('전신에서 열량을 추정할 때 입력한 소화 가능 탄수화물과 단백질은 g당 4 kcal, 지방은 9 kcal를 씁니다. 누락된 영양소는 제외합니다.', 'Scheduled energy uses 4 kcal/g for available carbohydrate and protein and 9 kcal/g for fat. Missing nutrients are omitted.')}</p>
      <p>Sidery &amp; Macdonald · 10.1079/bjn19940190<br>Hlebowicz · 10.1186/1475-2891-10-26<br>Nürnberger · 10.1186/1475-2840-2-7</p>
     </div></details>
   </section></div></div>`;
  }
  function create(dialog, { t, at }, st, current, save) {
    const shell = dialog.querySelector('#mfx-shell');
    const q = (k) => shell.querySelector('#mfx-' + k);
    const day = st.result.current;
    const minute = st.minute;
    const initial = current?.meal ?? M.select(day, minute);
    const local = initial?.status === 'ok';
    const start = local
      ? { kcal: initial.kcal, duration: initial.duration, time: initial.time }
      : { kcal: 478, duration: 10, time: 40 };
    const speed = current?.scale ?? 1;
    const modes = ['clock', 'dose'];
    let a = { ...start },
      index = 2;
    const stop = new AbortController();
    const on = (el, name, f) => el.addEventListener(name, f, { signal: stop.signal });
    const formatted = (value) => number(value, index);
    const rankNames = labels(t);
    const unit = () => D.units[index];
    const title = () => names(t)[index];
    const titleWithUnit = () => title() + ' · ' + unit();
    const yLabels = () => [q('scale').children[0], q('scale').children[1]];
    function study(j) {
      const record = D.external[D.outputs[index]];
      const key = record.order[j];
      const [author, condition, note, doi] = papers(t)[key];
      for (const b of q('studies').children) b.setAttribute('aria-pressed', String(b.dataset.study === key));
      q('detail').innerHTML = `<b>${author} · ${condition}</b>
       <p>${note}</p><small>DOI ${doi}</small>`;
    }
    function evidence() {
      const v = D.external[D.outputs[index]];
      const opts = [t('변화 없음', 'No change'), ...rankNames];
      const scores = [v.mae.none, v.mae.clock, v.mae.dose];
      const minimum = Math.min(...scores);
      q('scores').innerHTML = scores
        .map(
          (value, j) =>
            `<div data-best="${value === minimum}"><span>${opts[j]}</span><strong>${formatted(value)}</strong><small>${unit()}</small></div>`,
        )
        .join('');
      q('question').textContent = [
        t(
          '열량을 쓰면 평균 오차는 줄었지만 MRI 연구에서 심박 증가를 크게 잡았습니다.',
          'Using energy improved mean error but overshot the pulse rise in the MRI study.',
        ),
        t(
          '두 연구에서 모두 시간만 쓴 모형이 열량을 쓴 모형보다 가까웠습니다.',
          'In both studies the time-only fit was closer than the energy fit.',
        ),
        t(
          '세 비교 모두 시간만 쓴 모형의 오차가 더 작았습니다.',
          'In all three comparisons the time-only model was closer.',
        ),
      ][index];
      q('legend').innerHTML =
        `<span>${t('시작 대비 변화', 'Change')} · ${unit()}</span><span>${t('보고값', 'Reported')}</span><span class="mfx-time">${rankNames[0]}</span><span class="mfx-energy">${rankNames[1]}</span>`;
      const upper = Math.max(...v.observed, ...v.clock, ...v.dose);
      q('studies').innerHTML = v.order
        .map((key, j) => {
          const [author, condition] = papers(t)[key];
          const three = [v.observed[j], v.clock[j], v.dose[j]];
          return `<button type="button" data-study="${key}">
         <span>${author}<small>${condition}</small></span>
         ${three.map((value, i) => `<b>${formatted(value)}<i style="width:${(100 * value) / upper}%"></i></b>`).join('')}
         </button>`;
        })
        .join('');
      study(0);
    }
    on(q('studies'), 'click', (e) => {
      const el = e.target.closest('[data-study]');
      if (el) study(D.external[D.outputs[index]].order.indexOf(el.dataset.study));
    });
    function graph(curves) {
      const top = Math.max(...curves.flatMap((r) => [r[index + 1], r[index + 4]]));
      const ymax = Math.ceil(top * [1, 10, 0.01][index]) / [1, 10, 0.01][index];
      const x = (time) => (time * 500) / (a.duration + 120);
      const y = (value) => 139 - (138 * value) / ymax;
      for (const [j, mode] of modes.entries()) {
        const i = index + 1 + 3 * j;
        const path = curves
          .map((r, k) => (k ? 'L' : 'M') + x(k).toFixed(2) + ' ' + y(r[i]).toFixed(2))
          .join('');
        q(mode).setAttribute('d', path);
        const v = curves[a.time][i];
        const dot = q(j ? 'pb' : 'pa');
        dot.setAttribute('cx', x(a.time));
        dot.setAttribute('cy', y(v));
        q('est').children[j].innerHTML = rankNames[j] + ' <strong>+' + formatted(v) + '</strong> ' + unit();
      }
      q('axis').textContent = 'Δ ' + titleWithUnit();
      q('intake').setAttribute('width', x(a.duration));
      q('cursor').setAttribute('transform', 'translate(' + x(a.time) + ' 0)');
      yLabels().forEach((el, i) => (el.textContent = Number((ymax / (i + 1)).toFixed(2))));
      q('x').innerHTML = [0, 30, 60, 90, 120 + a.duration]
        .map((k, i) => `<span style="left:${x(k) / 5}%">${k}${i === 4 ? t('분', ' min') : ''}</span>`)
        .join('');
    }
    function distribution() {
      const estimates = modes.map((k) => M.preview(day, minute, k, a.kcal, a.time, a.duration, speed));
      const [c, d] = estimates;
      const base = c.before;
      const text = (r, v) => delta(r - v);
      const values = (label, f) =>
        `<tr><th scope="row">${label}</th>${estimates.map((r) => `<td>${f(r)}</td>`).join('')}</tr>`;
      q('hold').innerHTML =
        `<thead><tr><th scope="col">Δ mL/min</th>${rankNames.map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
     <tbody>${values(t('심장 전체', 'Heart · total'), (r) => text(r.after.output, base.output))}
       ${values(t('장 동맥', 'Gut artery'), (r) => text(r.after.sma, base.sma))}
       ${values(t('신장 · 저항 유지', 'Kidneys · same loads'), (r) => text(r.passive.kidneys, base.kidneys))}
       ${values(t('신장 · 혈류 유지', 'Kidneys · same flow'), (r) => text(r.kept.kidneys, base.kidneys))}
       ${values(t('그때의 저항 · 좌 / 우', 'Required load · L / R'), (r) => r.keptRatios.map((v) => v.toFixed(2) + '×').join(' / '))}
     </tbody>`;
      const textAt = at(day.start, minute);
      q('foot').textContent =
        t(
          '일정 ' +
            textAt +
            '의 심박출량 ' +
            (base.output / 1000).toFixed(2) +
            ' L/min과 양쪽 신장 ' +
            Math.round(base.kidneys) +
            ' mL/min을 기준으로 고정했습니다. 저항 배율은 신장 혈류를 유지하는 데 필요한 계산값입니다.',
          'Baseline held at ' +
            textAt +
            ' with ' +
            (base.output / 1000).toFixed(2) +
            ' L/min cardiac output and ' +
            Math.round(base.kidneys) +
            ' mL/min renal flow. Load factors are calculated to maintain each kidney’s flow.',
        ) +
        (c.exercise ? t(' 이 시점은 운동과 겹칩니다.', ' Activity overlaps this minute.') : '') +
        (c.high || d.high ? t(' 운동 자료의 최고 유량을 넘습니다.', ' Above the exercise flow range.') : '');
    }
    const inputs = ['kcal', 'duration', 'time'];
    function paint() {
      q('time').max = 120 + a.duration;
      inputs.forEach((k) => {
        const label =
          k === 'kcal'
            ? Number(a.kcal.toFixed(2)) + ' kcal'
            : k === 'duration' && !a.duration
              ? t('기본 분포', 'Default')
              : a[k] + t('분', ' min');
        q(k).value = a[k];
        q(k).setAttribute('aria-valuetext', label);
        q(k + '-value').textContent = label;
      });
      q('source').textContent =
        (local
          ? t('일정의 한 끼에서 시작합니다. ', 'Starting from the selected meal. ')
          : t(
              '현재 적용 가능한 식사가 없어 478 kcal 예시로 시작합니다. ',
              'No eligible meal now. Starting from a 478 kcal example. ',
            )) +
        t('변경은 이 화면에만 적용됩니다.', 'Changes stay in this panel.') +
        (a.duration
          ? ''
          : t(
              ' 섭취 시간 미지정 시 소화 모형의 섭취 분포를 씁니다.',
              ' Unspecified intake uses the digestion model’s meal profile.',
            ));
      graph(rows(a));
      distribution();
    }
    function select(i) {
      index = i;
      shell
        .querySelectorAll('[data-mfx-index]')
        .forEach((el) => el.setAttribute('aria-pressed', String(i === Number(el.dataset.mfxIndex))));
      evidence();
      paint();
    }
    inputs.forEach((k) =>
      on(q(k), 'input', () => {
        const value = q(k).valueAsNumber;
        // 1 MJ is 239.005736... kcal. The first whole-number slider
        // tick represents the exact training boundary.
        a[k] = k === 'kcal' ? Math.max(M.limits[0], value) : value;
        a.time = Math.min(a.time, 120 + a.duration);
        paint();
      }),
    );
    shell
      .querySelectorAll('[data-mfx-index]')
      .forEach((el) => on(el, 'click', () => select(Number(el.dataset.mfxIndex))));
    on(q('reset'), 'click', () => {
      a = { ...start };
      paint();
    });
    const download = (text, name) => save(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);
    on(q('curve'), 'click', () => download(curveCsv(a), 'hwm-meal-flow-curve.csv'));
    on(q('download'), 'click', () => download(summaryCsv(), 'hwm-meal-flow-external.csv'));
    select(index);
    return { dispose: () => stop.abort() };
  }
  S.MealFlowLab = Object.freeze({ markup, create, summaryCsv, curveCsv });
})(globalThis.HWMStudio);
