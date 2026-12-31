/* Two linked views of a 75 g experiment. Optional downloads are
 * assembled locally. All early draws are optional. */
(function (S) {
  'use strict';
  const M = S.LoadForecast,
    D = S.LoadForecastData,
    G = S.LoadForecastGraph;
  const { icon } = S.WorldView;
  const { number: num, signed, percent, row } = G;
  const fields = ['fasting', 'age', 'bmi', 'a1c', 30, 60, 90, 120];
  const key = (k) => (typeof k === 'number' ? 'glucose' : k);
  const renal = [
    ['filtration', 55, 180, 1, 'mL/min'],
    ['threshold', 135, 230, 1, 'mg/dL'],
    ['background', 0.2, 3, 0.05, 'mL/min'],
    ['delay', 0, 15, 1, 'min'],
    ['trace', 0, 0.12, 0.01, '%'],
  ];
  const minutes = (m, t) => '+' + m + t('분', ' min');
  function markup(t) {
    const b = (id, name) => `<button type="button" id="lf-${id}">${name}</button>`;
    const labels = [
      t('공복', 'Fasting'),
      t('나이', 'Age'),
      'BMI',
      'HbA1c %',
      ...D.clock.map((v) => v + t('분', ' min')),
    ];
    const field = (id) => {
      const [lo, hi] = M.range[key(id)];
      const n = fields.indexOf(id);
      const hint = labels[n] + ' · ' + lo + '–' + hi + ([0, 4, 5, 6, 7].includes(n) ? ' mg/dL' : '');
      return `<label><span>${labels[n]}</span>
      <input type="number" inputmode="decimal" autocomplete="off" id="lf-${id}" min="${lo}" max="${hi}" step="any" aria-label="${hint}" title="${hint}" placeholder="${id === 120 ? t('채점', 'Score') : n > 2 ? '—' : ''}">
     </label>`;
    };
    const names = [
      t('여과율', 'Filtration'),
      t('넘침 시작', 'Onset'),
      t('소변량', 'Urine flow'),
      t('통과 시간', 'Delay'),
      t('미량 배설', 'Trace'),
    ];
    const control = (
      [id, lo, hi, step, unit],
      i,
    ) => `<label>${names[i]} <output id="lf-o-${id}" for="lf-r-${id}"></output> ${unit}
      <input type="range" id="lf-r-${id}" min="${lo}" max="${hi}" step="${step}" aria-label="${names[i]} · ${unit}"></label>`;
    return `<section id="u4h-forecast" hidden>
    <div class="u4h-pair" id="lf-main">
     <section class="u4h-panel" id="lf-right" tabindex="-1">
      <div class="u4h-row"><h3>${t('75 g 부하 예측', '75 g glucose forecast')}</h3>
       <div class="u4h-group">${b('profile', t('내 몸', 'Body'))}${b('example', t('60분 예시', '1 h example'))}${b('study', t('검증', 'Studies') + icon('more', 12))}</div></div>
      <div class="lf-fields">${fields.slice(0, 4).map(field).join('')}</div>
      <div class="u4h-row lf-draw-label"><b>${t('추가 채혈', 'Optional draws')} · mg/dL</b><span id="lf-origin"></span></div>
      <div id="lf-draws" class="lf-fields">${fields.slice(4).map(field).join('')}</div>
      <div class="lf-helper"><span>${t('빈칸은 추정합니다. 120분은 채점에만 씁니다.', 'Blank values are estimated. 120 min only scores the forecast.')}</span>${b('erase', t('채혈 지우기', 'Clear draws'))}</div>
      <p id="lf-invalid" role="status"></p>
      <div id="lf-out">
       <section class="lf-emphasis" aria-live="polite">
        <div><small>${t('120분 혈당 예측', 'Forecast at 120 min')}</small><strong><span id="lf-point"></span> <small>mg/dL</small></strong></div>
        <div><small>${t('80% 목표 구간', 'Target 80% range')}</small><b id="lf-range"></b><small id="lf-coverage"></small></div>
       </section>
       <div id="lf-compare"></div>
       <p id="lf-score" role="status"></p>
       <div class="lf-method"><div class="u4h-group">${b('GP', t('신경망 + 채혈', 'Network + draws'))}${b('G', t('혈당만', 'Glucose only'))}</div>
        <span>${t('노르웨이 53명 학습', 'Trained in Norway · 53')}</span></div>
       <div id="lf-plot"></div>
       <div id="lf-legend"></div>
       <div id="lf-shape">
        <div class="u4h-row"><b>${t('120분은 그대로, 중간 경로만 바꾸기', 'Keep the endpoint, vary the path')}</b>
         ${b('zero', t('원래대로', 'Reset'))}</div>
        <div class="lf-shift">
         <select id="lf-knot" aria-label="${t('바꿀 미측정 시점', 'Hidden time to vary')}"></select>
         <input id="lf-offset" type="range" min="-2" max="2" step=".05" value="0" aria-label="${t('숨은 혈당 경로의 표준편차 이동', 'Change hidden path in standard deviations')}">
         <output for="lf-offset" id="lf-dev"></output></div>
        <p id="lf-change"></p>
       </div>
       <p id="lf-warning"></p>
       <button type="button" class="lf-mobile" id="lf-go">${t('3D 여과와 모의 소변 보기', 'See filtration and simulated sample')} ↓</button>
       <details id="lf-nets"><summary>${t('공복 신경망과 HbA1c 비교', 'Fasting network and HbA1c')}</summary><div id="lf-baselines"></div></details>
      </div>
     </section>
     <section id="lf-left" tabindex="-1" class="u4h-panel">
      <div class="u4h-row"><h3>${t('혈액에서 소변까지', 'From blood to urine')}</h3><b class="u4h-orange" id="lf-now"></b></div>
      <div id="lf-stage"></div>
      <div class="lf-scale"><span>${t('요당', 'Urine glucose')} · mg/dL</span><div><i></i><div><span>0</span><span>9</span><span>99</span><span>999+</span></div></div></div>
      <div class="lf-scrub">${b('play', t('재생', 'Play'))}
       <input type="range" aria-label="${t('포도당 부하 후 시간', 'Minutes since the drink')}" min="0" max="120" step="1" id="lf-seek">
       <output id="lf-minute" for="lf-seek"></output></div>
      <div class="lf-emphasis" id="lf-sample"></div>
      <div class="lf-rates">${[t('여과', 'Filtered'), t('재흡수', 'Reabsorbed'), t('소변으로', 'Excreted'), t('방광 안', 'In bladder')].map((name, i) => `<div><small>${name}</small><b id="lf-v${i}"></b><small>${i === 3 ? 'mg' : 'mg/min'}</small></div>`).join('')}</div>
      <p class="u4h-dim">${t('시작할 때 방광을 비웠다고 가정합니다. 그림과 소변 수치는 모의실험 결과입니다. 개인 검사나 일반 음식의 반응으로 해석할 수 없습니다.', 'Starts with an empty bladder. Urine values and images are simulated. The test cannot predict clinical results or an ordinary meal response.')}</p>
      <details id="lf-renal"><summary>${t('신장·소변 설정', 'Kidney and urine settings')}</summary>
       <div>${renal.map(control).join('')}${b('renal-reset', t('기본값', 'Defaults'))}</div></details>
      <button type="button" class="lf-mobile" id="lf-back">↑ ${t('혈당 곡선으로', 'Back to glucose')}</button>
     </section>
    </div>
    <section id="lf-accuracy" hidden>
     <div class="u4h-row u4h-intro"><h3>${t('75 g 예측 검증', '75 g forecast checks')}</h3>${b('resume', t('예측 화면으로', 'Back to forecast'))}</div>
     <div id="lf-results" class="u4h-pair"></div>
    </section>
    <div class="u4h-row lf-files"><p>${t('기기 안에서만 계산합니다. CSV에는 입력한 값이 포함됩니다.', 'Runs locally. CSV includes your inputs.')}</p>
     <div class="u4h-group">${b('csv', t('분별 CSV', 'Minute CSV'))}${b('model', t('모델 JSON', 'Model JSON'))}</div></div>
   </section>`;
  }
  function create(root, { t }, st, config, save, stage) {
    const q = (id) => root.querySelector('#lf-' + id),
      put = (id, markup) => {
        q(id).innerHTML = markup;
      };
    const text = (id, v) => {
      q(id).textContent = v;
    };
    const abort = new AbortController();
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal: abort.signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const active = () => !root.querySelector('#u4h-forecast').hidden && !q('main').hidden;
    const go = (id) => {
      q(id).focus({ preventScroll: true });
      q(id).scrollIntoView({ block: 'start' });
    };
    const unit = ' mg/dL';
    let method = 'GP',
      origin = '',
      run = null,
      plot = null,
      score = null,
      frame = 0;
    function pause() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      text('play', t('재생', 'Play'));
      q('play').setAttribute('aria-pressed', 'false');
    }
    function tick(quick = false) {
      if (!run || !active()) return;
      const m = q('seek').valueAsNumber;
      const p = S.SparseCollection.at(run, m);
      text('now', minutes(m, t) + ' · ' + num(p.g) + unit);
      text('minute', m + t('분', ' min'));
      [p.filtered, p.returned, p.rate, p.stock.mg].forEach((v, i) => text('v' + i, num(v, i === 2 ? 3 : 2)));
      plot?.move(m);
      stage.update(p, null, quick);
    }
    function play() {
      if (!run) return;
      if (frame) {
        pause();
        tick();
        return;
      }
      const slider = q('seek'),
        start = performance.now(),
        from = slider.valueAsNumber === 120 ? 0 : slider.valueAsNumber;
      text('play', t('정지', 'Pause'));
      q('play').setAttribute('aria-pressed', 'true');
      slider.value = from;
      tick(true);
      const step = (at) => {
        if (!active() || !run) {
          pause();
          return;
        }
        const m = Math.min(120, from + Math.floor((at - start) / 100));
        if (m !== slider.valueAsNumber) {
          slider.value = m;
          tick(m < 120);
        }
        if (m === 120) pause();
        else frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }
    function draw() {
      if (!run || !active()) return;
      plot = G.chart(q('plot'), t, run, score?.endpoint);
      plot?.move(q('seek').valueAsNumber);
    }
    function settings() {
      const out = {};
      for (const [id] of renal) {
        const slider = q('r-' + id);
        text('o-' + id, slider.value);
        out[id] = slider.valueAsNumber;
      }
      return out;
    }
    function defaults() {
      for (const [id] of renal) q('r-' + id).value = S.SparseCollection.profile[id];
    }
    function editing(all = false) {
      origin = t('직접 입력', 'Edited');
      if (all) {
        q('offset').value = 0;
        q('knot').replaceChildren();
      }
      render(true);
    }
    function read() {
      const input = {},
        readings = {};
      let issue = '',
        endpoint = null;
      for (const id of fields) {
        const el = q(id),
          bad = el.validity.badInput;
        const blank = el.value === '' && !bad,
          optional = id === 'a1c' || typeof id === 'number';
        const valid = blank ? optional : !bad && M.valid(key(id), el.valueAsNumber);
        el.setAttribute('aria-invalid', String(!valid));
        if (typeof id === 'number') el.parentElement.classList.toggle('lf-known', valid && !blank);
        if (!valid) {
          const message = el.title;
          if (id === 120) endpoint = NaN;
          else issue ||= message;
          continue;
        }
        if (blank) continue;
        if (id === 120) endpoint = el.valueAsNumber;
        else if (typeof id === 'number') readings[id] = el.valueAsNumber;
        else input[id] = el.valueAsNumber;
      }
      return { input, readings, issue, endpoint };
    }
    function assessment(f, endpoint) {
      score = Number.isFinite(endpoint) ? M.compare(f, endpoint) : null;
      if (!score) {
        text(
          'score',
          endpoint === null ? '' : t('채점에는 40~400 mg/dL를 입력하세요.', 'Use 40–400 mg/dL to score.'),
        );
        return;
      }
      const delta = signed(score.error) + unit;
      put(
        'score',
        `<b>${t('120분 입력', '120 min check')} ${num(endpoint)}</b> · ${t('예측 − 입력 ', 'Forecast − entered ')}${delta} · ${score.within ? t('구간 안', 'In range') : t('구간 밖', 'Outside')}${f.midpoint === null ? '' : ' · ' + t('단순평균 오차 ', 'Mean error ') + signed(score.midpoint)}`,
      );
    }
    function benchmarks(f) {
      const names = [
        t('공복 신경망', 'Survey net'),
        t('추가 채혈 전', 'Before draws'),
        t('단순평균', 'Simple mean'),
      ];
      put(
        'compare',
        [f.prior, f.original[3], f.midpoint]
          .map((v, i) => `<div><small>${names[i]}</small><b>${num(v)}</b></div>`)
          .join(''),
      );
      const entry = (key, name) => {
        const v = f.nets[key];
        return row(
          name,
          v ? num(v.mid) + ' (' + num(v.lo) + '–' + num(v.hi) + ')' : t('미입력', 'Not entered'),
        );
      };
      put(
        'baselines',
        entry('fasting_net', t('공복 혈당만', 'Fasting only')) +
          entry('body_net', t('+ 나이·BMI', '+ age and BMI')) +
          entry('a1c_net', '+ HbA1c') +
          `<p class="u4h-dim">${t('미국 NHANES의 약 2시간 뒤 혈당과 보정한 80% 목표 구간입니다. 신경망 연계 모델은 나이와 BMI를 포함한 가운데 예측값만 사용합니다. HbA1c는 이 비교에서만 쓰입니다. 단순평균은 공복과 마지막 추가 채혈값의 평균입니다.', 'NHANES forecasts near two hours with calibrated 80% target ranges. Only the middle model’s point forecast enters the network + draws fit. HbA1c affects this comparison alone. Simple mean averages fasting and the last added draw.')}</p>`,
      );
    }
    function pivot(f) {
      const available = f.hidden.filter((t) => t < 120),
        input = q('knot');
      q('shape').hidden = !available.length;
      const old = input.value ? Number(input.value) : null;
      if (input.dataset.mask !== f.mask || !input.options.length) {
        const preferred = [60, 90, 30].find((v) => available.includes(v));
        input.replaceChildren(...available.map((v) => new Option(minutes(v, t), String(v))));
        if (preferred) input.value = preferred;
        input.dataset.mask = f.mask;
        q('offset').value = 0;
        return preferred ?? null;
      }
      return old;
    }
    function populate(run) {
      const { f, pivot, amount, center, active, values } = run;
      const { threshold } = run.settings;
      const nominal = D.transfer.sugar.masks[f.mask][f.method];
      text('point', num(f.point[3]));
      text('range', num(f.lo[3]) + ' – ' + num(f.hi[3]));
      text('coverage', t('SUGAR 포함률 ', 'SUGAR coverage ') + percent(nominal.coverage));
      for (const id of ['GP', 'G']) q(id).setAttribute('aria-pressed', String(method === id));
      for (const [j, t] of D.clock.entries()) if (t < 120) q(t).placeholder = num(f.point[j]);
      const warnings = [];
      if (f.outside || f.distant.length || run.extreme)
        warnings.push(
          t(
            '학습 자료의 중심에서 멀어 오차가 클 수 있습니다.',
            'Values far from the training center can have large errors.',
          ),
        );
      if (f.input.a1c !== undefined)
        warnings.push(
          t(
            'HbA1c 결과는 아래 공복 모델 비교에서만 바뀝니다.',
            'HbA1c changes only the fasting comparison below.',
          ),
        );
      warnings.push(
        t(
          'SUGAR에서 실제 180 이상 ' +
            nominal.high +
            '명 중 ' +
            nominal.aboveHigh +
            '명은 상한을 넘었습니다.',
          nominal.aboveHigh + ' of ' + nominal.high + ' SUGAR outcomes ≥180 were above the upper bound.',
        ),
      );
      text('warning', warnings.join(' '));
      const legend = (name, k) => `<span class="lf-${k}">${name}</span>`;
      put(
        'legend',
        legend(t('입력', 'Input'), 'entry') +
          legend(t('추정', 'Estimate'), 'fit') +
          legend(t('시점별 구간', 'Pointwise'), 'band') +
          (f.seen.length ? legend(t('채혈 전', 'Before draws'), 'start') : '') +
          (score ? legend(t('채점', 'Check'), 'test') : '') +
          (amount ? legend(t('가정', 'What if'), 'alt') : '') +
          legend(t('배설 최대 ', 'Peak loss ') + num(Math.max(...active.formed), 3) + ' mg/min', 'bars') +
          legend(t('넘침 ', 'Onset ') + threshold, 'threshold'),
      );
      text('dev', signed(amount, 2) + ' σ');
      if (pivot !== null) {
        const j = D.clock.indexOf(pivot);
        text(
          'change',
          minutes(pivot, t) +
            ' · ' +
            num(f.point[j]) +
            ' → ' +
            num(values[j]) +
            unit +
            ' · ' +
            t('요당 ', 'Mass ') +
            num(center.collected, 2) +
            ' → ' +
            num(active.collected, 2) +
            ' mg',
        );
      }
      put(
        'sample',
        `<div><small>${amount ? t('가정 경로 · 120분 모의 채뇨', 'Alternate · simulated 120 min sample') : t('120분 모의 채뇨', 'Simulated 120 min sample')}</small><strong>${num(active.collected, 2)} <small>mg</small></strong></div>
      <div><small>${num(active.waterTotal)} mL · ${num(active.mgDl / 1000, 5)}% w/v</small><b>${num(active.mgDl, 2)} <small>mg/dL</small></b></div>`,
      );
      q('sample').classList.toggle('lf-variation', !!amount);
    }
    function render(quick = false) {
      pause();
      const { input, readings, endpoint, issue } = read();
      text('origin', origin);
      text('invalid', issue ? t('입력 범위 · ', 'Input range · ') + issue : '');
      q('out').hidden = q('left').hidden = !!issue;
      q('csv').disabled = !!issue || Number.isNaN(endpoint);
      if (issue) {
        run = score = plot = null;
        put('plot', '');
        for (const time of [30, 60, 90]) q(time).placeholder = '—';
        return;
      }
      const f = M.forecast(input, readings, method);
      const knot = pivot(f);
      run = M.simulate(f, { pivot: knot, amount: q('offset').valueAsNumber, renal: settings() });
      assessment(f, endpoint);
      benchmarks(f);
      populate(run);
      draw();
      tick(quick);
    }
    function seed({ input, readings = {}, endpoint = null }, source) {
      origin = source;
      method = 'GP';
      const values = { ...input, ...readings, 120: endpoint };
      for (const id of fields) q(id).value = values[id] ?? '';
      q('offset').value = 0;
      q('knot').replaceChildren();
      q('seek').value = Object.keys(readings).at(-1) ?? 60;
      defaults();
      render();
    }
    const profile = () => seed({ input: M.body(st.person) }, t('전신 모델', 'Body profile'));
    const example = () =>
      seed(
        { input: { fasting: 90, age: 35, bmi: 25 }, readings: { 60: 210 } },
        t('가상 예시', 'Synthetic example'),
      );
    function showStudy(open, scroll = true) {
      pause();
      q('accuracy').hidden = !open;
      q('main').hidden = open;
      q('csv').hidden = open;
      if (open) put('results', G.display(t, run?.f.mask || 'base', method));
      else {
        draw();
        tick();
      }
      if (scroll) {
        root.scrollIntoView({ block: 'start' });
        q(open ? 'resume' : 'study').focus({ preventScroll: true });
      }
    }
    for (const id of fields) on(q(id), 'input', () => editing(false));
    for (const k of ['GP', 'G'])
      click(k, () => {
        method = k;
        q('offset').value = 0;
        render();
      });
    for (const [id] of renal) on(q('r-' + id), 'input', () => render(true));
    click('renal-reset', () => {
      defaults();
      render();
    });
    click('profile', profile);
    click('example', example);
    click('erase', () => {
      for (const k of D.clock) q(k).value = '';
      editing(true);
    });
    click('study', () => showStudy(true));
    click('resume', () => showStudy(false));
    click('play', play);
    click('zero', () => {
      q('offset').value = 0;
      render();
    });
    click('go', () => go('left'));
    click('back', () => go('right'));
    on(q('seek'), 'input', () => {
      pause();
      tick(true);
    });
    on(q('seek'), 'change', () => tick());
    on(q('offset'), 'input', () => render(true));
    on(q('offset'), 'change', () => tick());
    on(q('knot'), 'change', () => {
      q('offset').value = 0;
      render();
    });
    on(q('plot'), 'pointerdown', (e) => {
      if (!plot || e.button !== 0) return;
      pause();
      q('seek').value = plot.pick(e.clientX - q('plot').getBoundingClientRect().left);
      tick();
    });
    click('csv', () => {
      if (run && !q('csv').disabled)
        save(
          new Blob([M.csv(run, score?.endpoint ?? null)], { type: 'text/csv;charset=utf-8' }),
          'hwm-75g-forecast.csv',
        );
    });
    click('model', () =>
      save(
        new Blob([JSON.stringify(D, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-75g-frozen-models.json',
      ),
    );
    on(document, 'visibilitychange', () => {
      if (document.hidden) pause();
    });
    const observer = new ResizeObserver(draw);
    observer.observe(q('plot'));
    if (config.test) seed(config.test, t('문장 입력', 'Prompt'));
    else if (config.example) example();
    else profile();
    if (config.page === 'accuracy') showStudy(true, false);
    return {
      pause,
      refresh() {
        draw();
        tick();
      },
      dispose() {
        pause();
        abort.abort();
        observer.disconnect();
        for (const id of fields) {
          q(id).value = '';
          q(id).placeholder = '';
        }
        run = plot = score = null;
      },
    };
  }
  S.LoadForecastLab = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
