/* A local fork of one meal and the surrounding day. All controls here
 * affect B only. Exiting restores the original path, pin and day clock. */
(function (S) {
  'use strict';
  const Scene = S.JetBranchScene;
  const fields = ['grams', 'water', 'threshold'];
  const tables = [
    'glucose',
    'stomach',
    'intestine',
    'blood',
    'ml',
    'mg',
    'mgDl',
    'percent',
    'marked',
    'share',
  ];
  function names({ t }) {
    return {
      glucose: t('혈당', 'Blood glucose'),
      stomach: t('위 표식', 'Stomach mark'),
      intestine: t('소장 표식', 'Bowel mark'),
      blood: t('혈중 표식', 'Blood mark'),
      ml: t('부피', 'Volume'),
      mg: t('포도당', 'Glucose'),
      mgDl: t('농도', 'Concentration'),
      percent: t('농도', 'Glucose'),
      marked: t('표식량', 'Marked'),
      share: t('표식 비율', 'Marked share'),
    };
  }
  function markup(l) {
    const { t } = l,
      { opt, btn } = S.JetMarkup;
    const b = (k, label, props = '') => btn('b-' + k, label, props);
    const title = names(l);
    const motion = S.JetDiningView.markup(l, b);
    function field(k, label, unit) {
      return `<div class="jb-field" id="jt-b-field-${k}">
     <label for="jt-b-${k}" id="jt-b-label-${k}">${label}</label>
     <input type="range" aria-labelledby="jt-b-label-${k}" id="jt-b-slide-${k}" step="any">
     <input type="number" inputmode="decimal" id="jt-b-${k}" aria-labelledby="jt-b-label-${k} jt-b-unit-${k}" step="any" required>
     <span id="jt-b-unit-${k}">${unit}</span>
    </div>`;
    }
    const arm = (k, title) => `<div class="jb-arm jb-${k}">
    <div><b>${k.toUpperCase()}</b><span>${title}</span><strong id="jt-b-${k}-dose"></strong></div>
    <div><output id="jt-b-${k}-score"></output><small id="jt-b-${k}-unit"></small></div>
    <small id="jt-b-${k}-extra" class="jb-extra"></small>
   </div>`;
    const row = (k, i) => `${i === 4 ? '<b class="jb-sub" id="jt-b-sample"></b>' : ''}
  <div class="jb-row" id="jt-b-row-${k}">
   <span>${title[k]} <i>${['mg/dL', 'g', 'g', 'g', 'mL', 'mg', 'mg/dL', '% w/v', 'mg', '%'][i]}</i></span>
   <span id="jt-b-a-${k}"></span><span id="jt-b-b-${k}"></span><b id="jt-b-d-${k}"></b>
  </div>`;
    return `<div class="jb-head">
    ${b('close', '← <span>' + t('돌아가기', 'Back') + '</span>', 'aria-label="' + t('비교 닫기', 'Close comparison') + '"')}
    <strong>${t('몸 비교', 'Two bodies')}</strong>
    <span id="jt-b-title"></span>
    <span class="jb-spacer"></span>
    <span id="jt-b-limit" role="status" aria-describedby="jt-b-range"></span>
    ${b('export', 'CSV', 'title="' + t('두 조건의 수치 저장', 'Export both days') + '"')}
   </div>
   <div class="jb-stage">
    ${motion.nav}
    <div class="jb-layers jb-normal">
     ${[
       ['state', '전신', 'Full body'],
       ['digest', '소화', 'Gut'],
       ['circulation', '혈관', 'Blood'],
       ['tract', '요로', 'Urinary'],
     ]
       .map(([k, ko, en]) => b(k, t(ko, en), 'aria-pressed="false"'))
       .join('')}
     ${motion.button}
     <span class="jb-spacer"></span>
     ${b(
       'map',
       t('색상 지도', '<span>Signal map</span><span class="jb-short">Map</span>'),
       'aria-pressed="false" aria-label="' + t('색상 지도', 'Signal map') + '"',
     )}
    </div>
    <div class="jb-pair">
      ${arm('a', t('원래 식사', 'Original'))}${arm('b', t('조절한 식사', 'Edited'))}
    </div>
    <div id="jt-b-stage"><span id="jt-b-bound" hidden></span></div>
    ${motion.caption}
    <div class="jb-key">
     <span id="jt-b-metric-name"></span>
     <span id="jt-b-legend"><span id="jt-b-low"></span><i></i><span id="jt-b-high"></span></span>
     <strong id="jt-b-gap"></strong>
    </div>
   </div>
   <div class="jb-smallnav">
    ${b('chart', t('곡선', 'Chart'))}${b('inputs', t('조건 조절', 'Edit B'))}${b('readings', t('수치', 'Results'))}
    <span class="jb-spacer"></span><strong id="jt-b-mobile-time"></strong>
   </div>
   <div class="jb-dashboard">
    <div class="jb-controls">
     <div class="jb-line jb-section">
      <b>B</b><strong>${t('조건 조절', 'Edit conditions')}</strong>
      <span class="jb-spacer"></span>
      ${b('write', t('문장 입력', 'Type B'), 'aria-expanded="false" aria-controls="jt-b-compose"')}
      ${b('restore', t('A와 같게', 'Match A'))}
     </div>
     <div id="jt-b-compose" hidden>
      <label for="jt-b-line">${t('A에서 바꿀 조건만 입력하세요.', 'Start from A. Enter only the changes.')}</label>
      <div class="jb-line">
       <input id="jt-b-line" type="text" autocomplete="off" maxlength="160" spellcheck="false" enterkeyhint="done" aria-describedby="jt-b-feedback">
       ${b('enter', t('적용', 'Apply'))}
      </div>
     </div>
     <div class="jb-line jb-doses">
      ${b('zero', t('식사 빼기', 'No meal'))}${b('single', '')}${b('half', t('절반', 'Half'))}
      <span class="jb-spacer"></span><span id="jt-b-macros"></span>
     </div>
     ${field('grams', t('식사량', 'Food'), 'g')}
     ${field('water', t('추가 물', 'Add water'), 'mL')}
     ${field('threshold', t('콩팥 역치', 'Threshold'), 'mg/dL')}
     <p role="status" id="jt-b-feedback"></p>
     <small id="jt-b-note"></small>
    </div>
    <div class="jb-results">
     ${S.JetEffectsView.markup(l, b)}
     <div class="jb-row jb-labels">
      <strong id="jt-b-clock"></strong><b>A</b><b>B</b><b>B − A</b>
     </div>
     ${motion.rows}
     ${tables.map(row).join('')}
     <div class="jb-decomp">
      <b>${t('농도 변화 분해', 'Concentration change')}</b>
      <span id="jt-b-math"></span>
     </div>
     <details id="jt-b-basis">
      <summary>${t('표식과 계산 가정', 'Mark and assumptions')}</summary>
      <p id="jt-b-range"></p>
      <p id="jt-b-context"></p>
      ${motion.note}
      <p>${t('표식은 선택한 식사 구간에서 유래한 양의 추정치입니다. B − A는 두 하루를 다시 계산한 차이입니다. 표식 비율 차이는 %p입니다.', 'The mark estimates origin in the selected meal interval. B − A compares two forward runs. The difference in shares uses percentage points.')}</p>
      <p>${t('전신 화면과 채취 시각을 맞춥니다. 여기서는 요관을 통한 유입을 분출 단위로 다시 계산해, 시각에 따라 양과 농도가 다를 수 있습니다.', 'Collection times match the main view. Here the model recomputes arrivals in ureteral pulses. Volume and concentration can differ at the same time.')}</p>
      <p>${t('두 조건 모두 같은 시각과 비율로 배뇨합니다. 농도는 100 × 포도당(mg) ÷ 부피(mL)입니다. 총량과 부피를 바꾸는 두 순서의 차이를 평균했습니다. 빈 검체는 —로 표시합니다.', 'Both days use the same void times and percentages. Concentration is 100 × mg / mL. The split averages the two orders of replacing mass and volume. Empty samples have no concentration (—).')}</p>
      <p>${t('링과 색은 두 곡선의 공통 범위를 따릅니다. 방광 부피는 모양에 반영되며 위 크기는 식사량을 뜻하지 않습니다. 이 가상 실험은 개인 검사를 대신하지 않습니다.', 'Rings and colors use the same range for both curves. Bladder shape responds to volume. Stomach size does not indicate dose. This simulation cannot predict your test result.')}</p>
     </details>
    </div>
   </div>
   <div class="jb-scope">
    <div class="jb-line jb-bar">
     ${motion.cue}
     <select id="jt-b-metric" aria-label="${t('비교 수치', 'Compare metric')}">${Object.entries(Scene.metrics)
       .map(([k, m]) => opt(k, t(...m.names)))
       .join('')}</select>
     <span class="jb-spacer"></span>
     <span id="jt-b-kind"></span><strong id="jt-b-now"></strong>
    </div>
    <div id="jt-b-graph">
     <canvas id="jt-b-plot" aria-hidden="true"></canvas>
     <input type="range" id="jt-b-time" min="0" step="1" aria-label="${t('두 몸의 공통 시각', 'Time on both days')}">
    </div>
    <div class="jb-line jb-row-tools">
     ${b('play', t('재생', 'Play'))}
     ${motion.speed}
     <select id="jt-b-rate" aria-label="${t('재생 배속', 'Playback speed')}">
      ${[1, 60, 300, 900].map((x) => opt(x, x + '×')).join('')}
     </select>
     <span class="jb-spacer"></span>
     ${b('start', t('식사 시작', 'Meal start'))}
     ${b('pin', t('고정점', 'Pin'))}
     ${b('switch', t('직후', 'After'))}
    </div>
   </div>`;
  }

  function create(ui, l, opts, layer, journey) {
    const D = S.JetDraw,
      { t } = l,
      { root, el, on } = ui,
      { time, play, refresh, save } = opts;
    const get = (k) => el('b-' + k),
      put = (k, value) => ui.set('b-' + k, String(value));
    const press = (k, value) => ui.pressed('b-' + k, value);
    const stamp = (t) => time(t).replace(/:00\.0$|\.0$/, '');
    const short = (x) => String(Number(x.toFixed(3)));
    const panel = document.createElement('div');
    panel.id = 'jt-b-panel';
    panel.tabIndex = -1;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', t('두 몸의 식사량 비교', 'Compare two bodies'));
    panel.hidden = true;
    panel.innerHTML = markup(l);
    root.appendChild(panel);
    const stage = get('stage'),
      device = el('view-2'),
      parent = device.parentNode,
      next = device.nextSibling;
    const oldName = device.getAttribute('aria-label');
    const number = Scene.number;
    const labels = {
      cup: t('검체', 'Sample'),
      residual: t('배뇨 후', 'Residual'),
      bladder: t('방광', 'Bladder'),
    };
    const slide = get('time'),
      selector = get('metric');
    const dining = S.JetDiningView.create({
      t,
      panel,
      get,
      put,
      press,
      slide,
      seek,
      tab,
      time,
      refresh,
      pause,
    });
    const modes = ['state', 'digest', 'circulation', 'tract'];
    let source,
      lab,
      pair,
      points,
      metric,
      pin,
      scene,
      origin,
      mode = 'state',
      map = false,
      at = 0,
      after = false;
    let invoker,
      prevMs = null,
      playing = false,
      visible = false,
      timer = 0,
      lastField;
    const active = () => visible;
    const clock = () => ({ t: at, after });
    const effects = S.JetEffectsView.create({
      on,
      panel,
      t,
      get,
      put,
      save,
      pause,
      clock,
      refresh,
      stamp,
      number,
    });
    function pause() {
      prevMs = null;
      playing = false;
    }
    function seek(t, post = false, fast = false) {
      pause();
      at = dining.clamp(D.clip(t, 0, pair.a.plan.end));
      after = post;
      refresh(fast);
    }
    function tab(k) {
      panel.dataset.panel = k;
      for (const b of ['chart', 'inputs', 'readings']) press(b, b === k);
      panel.querySelector('.jb-dashboard').scrollTop = 0;
      refresh();
    }
    function choose(key, layerKey) {
      metric = Scene.values(key, points);
      selector.value = key;
      mode = layerKey ?? (mode === 'state' ? 'state' : metric.mode);
      for (const k of modes) press(k, mode === k);
      put('metric-name', t(...metric.names));
      put('low', metric.bottom.toFixed(metric.ticks));
      put('high', metric.top.toFixed(metric.ticks));
      panel.dataset.layer = mode;
      panel.dataset.metric = key;
      refresh();
    }
    function identities() {
      for (const k of ['a', 'b']) {
        const arm = pair[k];
        put(k + '-dose', short(arm.grams) + ' g');
        const extra = [];
        if (pair.b.water) extra.push('+' + short(arm.water) + ' mL');
        if (pair.b.threshold !== pair.a.threshold)
          extra.push(t('역치 ', 'Threshold ') + short(arm.threshold) + ' mg/dL');
        put(k + '-extra', extra.join('\n'));
        get(k + '-extra').title = (pair.b.water ? t('추가 물 ', 'Extra water ') : '') + extra.join(' · ');
      }
      const a = pair.a;
      const amount = pair.b.meal?.amount ?? 0;
      put('macros', t('탄수 ', 'Carbs ') + short(amount) + ' g');
      const high = !!opts.warning || amount > 160;
      panel.dataset.extrapolated = String(high);
      put(
        'limit',
        high
          ? t('탄수화물 160\u00a0g 초과 · 외삽', 'Carbs over 160\u00a0g · extrapolated')
          : t('가상 모델', 'Simulation'),
      );
      // The two labels on the bodies may show food mass. The warning uses
      // carbohydrate in any meal of either day, including unedited meals.
      const meals =
        t('선택한 끼니의 탄수화물', 'Carbohydrate in the selected meal') +
        ' · A ' +
        short(a.meal.amount) +
        '\u00a0g · B ' +
        short(amount) +
        '\u00a0g';
      const scope = high
        ? t(
            '하루 중 한 끼라도 탄수화물이 160\u00a0g을 넘으면 외삽으로 표시합니다. 이 기준으로 개인의 안전한 섭취량을 정할 수 없습니다.',
            'The model flags extrapolation when any meal on either day exceeds 160\u00a0g of carbohydrate. This flag cannot establish a safe intake for an individual.',
          )
        : t('두 조건 모두 가상 실험입니다.', 'Both days are simulated.');
      put('range', meals + '. ' + scope);
      get('limit').title = get('range').textContent;
      const food = S.Dynamics.offered(a.meal);
      const name = food.items ? S.Foods.describe(food.items, t) : t('탄수화물', 'Carbohydrate');
      const partial = !!a.meal.offer;
      const title = stamp(origin) + ' · ' + name;
      put('title', title);
      get('title').title = title;
      const label = source.v.source;
      put(
        'context',
        title +
          (partial ? t(' · 일부만 섭취', ' · partial meal') : '') +
          ' · ' +
          t('표식 ', 'Mark ') +
          short(100 * label.from) +
          '–' +
          short(100 * label.to) +
          '% · ' +
          t('교환 ', 'Exchange ') +
          short(source.v.r) +
          ' mg/kg/min · A ' +
          t('역치 ', 'threshold ') +
          short(a.threshold) +
          ' mg/dL',
      );
      put(
        'note',
        t(
          '식사 시간 고정 · 물은 시작할 때 추가 · 역치는 하루 전체에 적용',
          'Timing fixed · Water added at meal start · Threshold applies all day',
        ),
      );
    }
    function fieldsToArm(arm) {
      for (const k of fields) {
        get(k).value = arm[k];
        get('slide-' + k).value = arm[k];
        get(k).removeAttribute('aria-invalid');
      }
      put('feedback', '');
      panel.dataset.draft = 'false';
      effects.draft();
      get('export').disabled = get('motion-save').disabled = false;
    }
    function solve(edits) {
      clearTimeout(timer);
      timer = 0;
      pause();
      try {
        const nextPair = lab.solve(edits);
        const rows = nextPair.series();
        pair = nextPair;
        points = rows;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return false;
      }
      fieldsToArm(pair.b);
      compose(false);
      dining.update(pair, at);
      effects.update(lab, pair);
      identities();
      choose(metric?.key ?? 'glucose', mode);
      return true;
    }
    function invalid(k) {
      panel.dataset.draft = 'invalid';
      effects.draft();
      get('export').disabled = get('motion-save').disabled = true;
      if (k) get(k).setAttribute('aria-invalid', 'true');
      put(
        'feedback',
        k === 'water' && source.v.source.run.events.length >= S.Dynamics.maxEvents
          ? t('일정이 가득 찼습니다. 화면은 이전 결과입니다.', 'Day is full. Showing previous results.')
          : t(
              '입력 범위를 확인하세요. 이전 결과를 표시합니다.',
              'Check the input range. Previous results shown.',
            ),
      );
    }
    function apply() {
      clearTimeout(timer);
      timer = 0;
      const edits = {};
      for (const k of fields) {
        const input = get(k),
          v = input.valueAsNumber;
        if (
          !input.validity.valid ||
          !Number.isFinite(v) ||
          (k === 'water' && v !== 0 && v < S.Dynamics.events.water.min)
        )
          return invalid(k);
        edits[k] = v;
      }
      if (!solve(edits)) invalid(lastField);
    }
    function change(k, fromSlider) {
      pause();
      const input = get(k),
        bar = get('slide-' + k);
      if (fromSlider) {
        const v = bar.valueAsNumber;
        input.value =
          k === 'water' && v < 10
            ? 0
            : v >= +bar.max
              ? bar.max
              : k === 'grams' && lab.settings.max < 20
                ? +v.toFixed(2)
                : Math.min(+bar.max, Math.round(v));
      }
      if (input.validity.valid) bar.value = input.valueAsNumber;
      lastField = k;
      clearTimeout(timer);
      panel.dataset.draft = 'true';
      effects.draft();
      get('export').disabled = get('motion-save').disabled = true;
      put('feedback', t('이전 값 표시 중…', 'Previous results shown…'));
      timer = setTimeout(apply, fromSlider ? 145 : 620);
    }
    let pending = opts.variant;
    const line = get('line');
    function compose(open) {
      const editor = get('compose');
      editor.hidden = !open;
      if (open) editor.append(get('feedback'));
      else get('note').before(get('feedback'));
      get('write').setAttribute('aria-expanded', String(open));
      line.value = '';
      line.removeAttribute('aria-invalid');
      get('enter').disabled = true;
      if (open) {
        pause();
        line.focus({ preventScroll: true });
      }
    }
    function requestChange(request) {
      try {
        return !!request && solve(S.JetBranch.edits(source.v.source.meal, request));
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return false;
      }
    }
    function showChoice(request) {
      const focus = request?.focus;
      if (!focus) return;
      if (dining.active()) dining.exit();
      if (focus === 'bite' || focus === 'mouth') {
        if (dining.command('dine', at)) {
          if (focus === 'mouth') dining.command('food-mouth', at);
        } else {
          tab('inputs');
          put(
            'feedback',
            t(
              '이 식사는 한입 동작이 없습니다. 하루 수치를 표시합니다.',
              'No bite motion for this meal. Showing the day.',
            ),
          );
        }
      } else {
        command('b-' + focus);
        tab('chart');
      }
    }
    function rejected() {
      tab('inputs');
      invalid();
      put(
        'feedback',
        t(
          '변경 전 수치입니다. 식사는 g 또는 %, 물은 mL로 입력하세요.',
          'No change. Use g or % for food and mL for water.',
        ),
      );
    }
    function enterText() {
      if (!line.value.trim()) return;
      const request = S.JetInput.comparison(line.value, true)?.variant;
      if (!requestChange(request)) {
        rejected();
        line.setAttribute('aria-invalid', 'true');
        line.focus({ preventScroll: true });
        return;
      }
      get('write').focus({ preventScroll: true });
      showChoice(request);
    }
    on(line, 'input', () => {
      line.removeAttribute('aria-invalid');
      get('enter').disabled = !line.value.trim();
      if (panel.dataset.draft === 'invalid') fieldsToArm(pair.b);
      const dirty = !!line.value.trim();
      panel.dataset.draft = String(dirty);
      effects.draft();
      get('export').disabled = get('motion-save').disabled = dirty;
    });
    on(line, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        enterText();
      }
    });
    function open(frame, from) {
      if (visible) return;
      journey.pause();
      play(false);
      pause();
      invoker = from;
      scene = Scene.create(layer.compare(), t, choose);
      const first = source !== frame.trace;
      source = frame.trace;
      origin = source.v.source.meal.at * 60;
      pin = frame.pin;
      slide.max = source.plan.end;
      const request = pending;
      pending = null;
      compose(false);
      let refused = false;
      if (first) {
        lab = S.JetBranch.create(source);
        mode = 'state';
        map = false;
        metric = null;
        const { settings, original } = lab;
        put('label-grams', settings.weighed ? t('식사량', 'Food') : t('탄수화물', 'Carbs'));
        const threshold = S.Dynamics.renalLimits.threshold;
        const maxWater = S.Dynamics.events.water.max;
        for (const [k, min, max] of [
          ['grams', 0, settings.max],
          ['water', 0, maxWater],
          ['threshold', threshold.min, threshold.max],
        ]) {
          for (const el of [get(k), get('slide-' + k)]) {
            el.min = min;
            el.max = max;
          }
        }
        get('single').hidden = !settings.unit || settings.unit > settings.max;
        if (!get('single').hidden) put('single', settings.unit + ' g');
        line.placeholder = t('절반만, 물 350mL 추가', 'Half and 350 mL extra water');
        if (request) {
          refused = !requestChange(request);
          if (refused) solve(original);
        } else if (!solve({ ...original, grams: settings.grams / 2 })) solve(original);
        get('rate').value = '300';
      } else fieldsToArm(pair.b);
      get('basis').open = false;
      visible = true;
      root.dataset.branch = 'true';
      panel.hidden = false;
      stage.appendChild(device);
      device.setAttribute(
        'aria-label',
        t(
          '같은 시각의 두 몸. 함께 회전하고 확대합니다.',
          'Two bodies at the same time. Orbit and zoom together.',
        ),
      );
      tab('chart');
      seek(pin.t, pin.after);
      panel.focus({ preventScroll: true });
      if (refused) rejected();
      else showChoice(request);
    }
    function close() {
      if (!visible) return;
      pause();
      visible = false;
      dining.exit();
      effects.close();
      clearTimeout(timer);
      timer = 0;
      if (next?.parentNode === parent) parent.insertBefore(device, next);
      else parent.prepend(device);
      device.setAttribute('aria-label', oldName);
      panel.hidden = true;
      delete root.dataset.branch;
      scene = null;
      refresh();
      const back = el(invoker);
      (back?.offsetWidth ? back : el('b-open')).focus({ preventScroll: true });
    }
    function report(point) {
      const cell = (r, k, delta = false) => {
        const val = r[k];
        const sign = (n, d) => number(n, d, delta);
        if (['stomach', 'intestine', 'blood'].includes(k)) return sign(val / 1000, 2);
        if (k === 'percent') return sign(r.mgDl === null ? null : r.mgDl / 1000, 5);
        if (k === 'share') return sign(val == null ? null : 100 * val, 1);
        return sign(val, k === 'mgDl' || k === 'mg' || k === 'marked' ? 2 : 1);
      };
      for (const k of tables) {
        put('a-' + k, cell(point.a, k));
        put('b-' + k, cell(point.b, k));
        put('d-' + k, cell(point.delta, k, true));
      }
      const math = point.concentration;
      put(
        'math',
        math
          ? t('총량 ', 'Mass ') +
              number(math.mass, 2, true) +
              '  ·  ' +
              t('부피 ', 'Volume ') +
              number(math.volume, 2, true) +
              ' mg/dL'
          : t('빈 검체에서는 계산할 수 없습니다.', 'Undefined with an empty sample.'),
      );
      put('sample', labels[point.a.kind]);
      put('clock', stamp(at));
    }
    function advance(ms) {
      if (!playing) return;
      if (prevMs !== null) {
        const clip = dining.limits();
        const end = clip?.end ?? pair.a.plan.end;
        const next = at + (Math.max(0, ms - prevMs) * (clip?.speed ?? Number(get('rate').value))) / 1000;
        // Land exactly on the requested target even if a frame was late.
        if (!clip && at < pin.t && next >= pin.t) seek(pin.t, pin.after);
        else if (next >= end) seek(end);
        else {
          at = next;
          after = false;
        }
      }
      prevMs = ms;
    }
    function draw(moving) {
      if (!visible || !stage.clientWidth) return;
      const now = pair.at(at, after);
      const { low, high } = S.Urinary;
      const limited = ['a', 'b'].filter((k) => now[k].volume < low || now[k].volume > high);
      const action = dining.active();
      const visibleLimit =
        limited.length > 0 && (action ? action === 'state' : mode === 'state' || mode === 'tract');
      get('bound').hidden = !visibleLimit;
      if (visibleLimit)
        put(
          'bound',
          limited.join(' · ').toUpperCase() +
            t(' 방광 모양 한계 ', ' bladder shape limited to ') +
            low +
            '–' +
            high +
            ' mL',
        );
      const isPin = at === pin.t && after === pin.after;
      const post = now.a.kind === 'residual';
      const sample = now.a.kind !== 'bladder';
      const when = stamp(at);
      put('kind', labels[now.a.kind]);
      put('now', when);
      put('mobile-time', when);
      put(
        'pin',
        stamp(pin.t) + (pin.cup ? t(' 검체', ' cup') : pin.after ? t(' 잔류', ' after') : t(' 고정', ' pin')),
      );
      get('pin').disabled = isPin;
      get('switch').hidden = !!action || !sample;
      put('switch', post ? t('검체', 'Cup') : t('직후', 'After'));
      get('start').disabled = at === origin && !after;
      for (const k of ['a', 'b']) {
        put(k + '-score', metric.format(now[k]));
        put(k + '-unit', metric.unit);
      }
      put('gap', 'B − A  ' + metric.format(now.delta, true) + ' ' + metric.unit);
      slide.value = at;
      slide.setAttribute('aria-valuetext', when + ' · ' + labels[now.a.kind]);
      put('play', playing ? t('정지', 'Pause') : t('재생', 'Play'));
      press('play', playing);
      press('map', map);
      report(now);
      effects.draw();
      if (action) {
        const poses = dining.draw(at);
        scene.render(pair, metric, now, action, false, moving || playing, poses);
      } else {
        Scene.chart(get('plot'), points, metric, pin, now, time, origin);
        scene.render(pair, metric, now, mode, map, moving || playing);
      }
      Object.assign(panel.dataset, {
        second: at,
        after,
        playing,
        map,
        material: now.a.kind,
        grams: pair.b.grams,
        water: pair.b.water,
        threshold: pair.b.threshold,
        reference: pair.a.grams,
        pin: pin.t,
        left: now.a.mgDl ?? '',
        right: now.b.mgDl ?? '',
        difference: now.delta.mgDl ?? '',
        mass: now.concentration?.mass ?? '',
        volume: now.concentration?.volume ?? '',
        aBlood: now.a.glucose,
        bBlood: now.b.glucose,
        aMl: now.a.ml,
        bMl: now.b.ml,
      });
      if (playing) refresh();
    }
    function command(k) {
      if (!visible) return false;
      if (/^(plus|minus|reset)-2$/.test(k)) return layer.command(k);
      if (k === 'play') k = 'b-play';
      if (!k.startsWith('b-')) return true;
      k = k.slice(2);
      if (k === 'close') {
        close();
        return true;
      }
      if (k === 'write') {
        clearTimeout(timer);
        timer = 0;
        fieldsToArm(pair.b);
        compose(get('compose').hidden);
        return true;
      }
      if (k === 'enter') {
        enterText();
        return true;
      }
      if (effects.command(k) || dining.command(k, at)) return true;
      if (k === 'play') {
        if (playing) pause();
        else {
          const clip = dining.limits();
          if (at >= (clip?.end ?? pair.a.plan.end)) seek(clip?.start ?? 0);
          playing = true;
          prevMs = null;
        }
      } else if (k === 'pin') seek(pin.t, pin.after);
      else if (k === 'switch') seek(at, !after);
      else if (k === 'start') seek(origin);
      else if (['chart', 'inputs', 'readings'].includes(k)) tab(k);
      else if (k === 'map') map = !map;
      else if (modes.includes(k)) {
        const field =
          k === 'state' || metric.mode === k
            ? metric.key
            : { digest: 'stomach', circulation: 'glucose', tract: 'storedDl' }[k];
        choose(field, k);
      } else if (k === 'restore') solve(lab.original);
      else if (['single', 'zero', 'half'].includes(k)) {
        const grams = k === 'single' ? lab.settings.unit : k === 'zero' ? 0 : lab.settings.grams / 2;
        lastField = 'grams';
        get('grams').value = grams;
        apply();
      } else if (k === 'export' || k === 'motion-save') {
        pause();
        try {
          save(...(k === 'motion-save' ? dining.csv(at) : S.JetBranch.csv(pair, pin, clock(), points)));
        } catch (e) {
          put('feedback', t('저장할 수 없습니다.', 'Export failed.'));
        }
      }
      refresh();
      return true;
    }
    on(selector, 'change', () => choose(selector.value));
    for (const k of fields) {
      for (const bar of [true, false]) {
        const field = get((bar ? 'slide-' : '') + k);
        on(field, 'input', () => change(k, bar));
        on(field, 'change', () => {
          if (timer) apply();
        });
        if (!bar)
          on(field, 'keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              apply();
            }
          });
      }
    }
    on(slide, 'input', () =>
      seek(dining.active() ? dining.point(slide.valueAsNumber) : slide.valueAsNumber, false, true),
    );
    on(slide, 'change', () => refresh());
    on(slide, 'keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        command('play');
      }
      if ((dining.active() || e.shiftKey) && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = dining.active() ? (e.shiftKey ? 1 : 0.05) : 60;
        seek(at + (e.key === 'ArrowLeft' ? -step : step), false, true);
      }
    });
    on(
      // A breakpoint may hide the previously focused mobile tab.
      // Escape must still return to the path, even from document.body.
      document,
      'keydown',
      (e) => {
        if (visible && root.isConnected && !e.isComposing && e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          if (!get('compose').hidden) {
            fieldsToArm(pair.b);
            compose(false);
            get('write').focus({ preventScroll: true });
          } else close();
        }
      },
      { capture: true },
    );
    const dialog = root.closest('dialog');
    if (dialog)
      on(
        dialog,
        'cancel',
        (e) => {
          if (!visible || !e.cancelable) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          close();
        },
        { capture: true },
      );
    on(document, 'visibilitychange', () => {
      if (document.hidden && visible) {
        pause();
        refresh();
      }
    });
    return {
      open,
      active,
      advance,
      draw,
      command,
      dispose() {
        effects.close();
        clearTimeout(timer);
        visible = false;
        scene = null;
      },
    };
  }
  S.JetBranchView = Object.freeze({ create });
})(globalThis.HWMStudio);
