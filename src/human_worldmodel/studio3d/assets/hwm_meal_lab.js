/* A synchronized view of two meal schedules and a local research
 * readout. The only path to the world is the explicit Apply action. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    C = S.MealChart,
    W = S.MealWorld,
    M = S.MealMemory,
    T = S.MealTraining,
    E = S.MealEditor,
    G = S.MealForkLab;
  const btn = (key, label, attrs = '') => `<button type="button" data-mw="${key}" ${attrs}>${label}</button>`;
  const tool = (key, symbol, title, attr = '') =>
    btn(key, V.icon(symbol, 16), `title="${title}" aria-label="${title}" ${attr}`);
  const viewNames = (t) => [t('장기', 'Organs'), t('소화', 'Digest'), t('혈관', 'Vessels'), t('요로', 'Urinary')];
  const tabs = (t) => ({
    editor: t('일정 편집', 'Schedules'),
    forecast: t('연속 예측', 'Forecast'),
    train: t('기록 학습', 'Training'),
    evidence: t('실측 검증', 'Evidence'),
  });
  const card = (j) => `<section class="mw-badge mw-lane-${j}">
    <div><i>${j ? 'B' : 'A'}</i><b id="mw-cap-${j}"></b></div>
    <strong id="mw-physical-${j}"></strong> <small data-mw-physical-unit></small>
    <span id="mw-secondary-${j}"></span></section>`;
  function markup(l) {
    const { t } = l,
      names = T.methodNames(t);
    return `<div id="mw-lab">
      <main id="mw-main">
       <header class="mw-between">
        <div class="mw-strip">${viewNames(t)
          .map((n, i) => btn('view' + i, n))
          .join('')}</div>
        <div class="mw-tools">
         ${tool('color', 'pulse', t('B에서 A 대비 변화 강조', 'Tint B by change from A'), 'aria-pressed="false"')}
         ${tool('arcs', 'targets', t('흐름 안내선', 'Flow cues'), 'aria-pressed="true"')}
         ${tool('section', 'group', t('같은 깊이로 자르기', 'Slice both bodies'), 'aria-pressed="false"')}
         ${tool('zoomOut', 'remove', t('축소', 'Zoom out'))}
         ${tool('zoomIn', 'add', t('확대', 'Zoom in'))}
         ${tool('center', 'reset', t('시야 초기화', 'Reset camera'))}
        </div>
       </header>
       <div id="mw-anatomy">
        <div id="mw-orbit" tabindex="0" role="group" aria-label="${t('A와 B의 장기. 드래그 또는 화살표로 함께 회전합니다.', 'Paired anatomy. Drag or press arrow keys to orbit both.')}">
         <div class="mw-loading">${t('장기 불러오는 중…', 'Loading anatomy…')}</div><div id="mw-mesh"></div><canvas id="mw-flow" aria-hidden="true"></canvas>
        </div>
        ${card(0)}${card(1)}
        <div id="mw-caption"></div>
        <div id="mf-conflict" hidden>${t('겹치거나 너무 많은 행동이 있어 이 행의 두 몸은 비교할 수 없습니다.', 'This pair cannot be displayed. Check for overlapping or excess events.')}</div>
        <div id="mw-bladder" class="mw-strip" hidden>${btn('before', t('배뇨 전', 'Pre-void'))}${btn('after', t('배뇨 후', 'Post-void'))}</div>
        <label id="mw-section-controls" hidden>${t('관상면', 'Coronal')} <input type="range" id="mw-depth" min="-65" max="152" value="35" step="1"><output for="mw-depth">35 mm</output></label>
       </div>
       ${G.stage(l)}
       <div class="mw-metrics">
        <select id="mw-key" aria-label="${t('변화 지표', 'Trace')}">${Object.entries(C.fields(t))
          .map(([key, [name]]) => `<option value="${key}">${name}</option>`)
          .join('')}</select>
        <div id="mw-shots">
          ${['A', 'B', 'B − A'].map((s, j) => `<span class="mw-val mw-lane-${j}">${s} <b id="mw-number-${j}"></b></span>`).join('')}
          <small id="mw-unit"></small>
        </div>
        <div class="mw-strip">${btn('both', 'A · B')}${btn('gap', 'B − A')}</div>
       </div>
       <div id="mw-plot" role="img"></div>
       <div class="mw-clock">
        ${tool('play', 'play', t('시간 재생', 'Play timeline'))}
        <time id="mw-clock"></time>
        <input id="mw-minute" type="range" min="0" step="1" aria-label="${t('두 일정의 시각', 'Time in both schedules')}">
        ${btn('peak', t('최대 차이', 'Max gap'))}
        ${btn('void', V.icon('void', 14) + t('배뇨', 'Void'), 'hidden')}
       </div>
       <div class="mw-fit">
        <label for="mw-method">${t('CGM 모델', 'CGM model')}</label>
        <select id="mw-method">${W.methods.map((k) => `<option value="${k}">${names[k]}</option>`).join('')}</select>
        <b id="mw-hist"></b>
        <span id="mw-legend"></span>
        ${V.btn('meal-export', t('두 일정의 예측 CSV', 'Both forecast curves as CSV'), V.icon('import', 15) + 'CSV')}
       </div>
       <div id="mw-caution"></div>
       <div id="mw-samples" hidden></div>
      </main>
      <aside id="mw-side">
       <div id="mw-tabs" class="mw-strip">${Object.entries(tabs(t))
         .map(([key, n]) => btn(key, n))
         .join('')}${tool('top', 'up', t('그래프로', 'Back to graph'))}</div>
       <div id="mw-scroll">${E.markup(l)}${G.markup(l)}${T.markup(l)}${T.evidence(l)}</div>
      </aside>
    </div>`;
  }

  function create(dialog, st, request) {
    const l = st.l,
      { t, at } = l,
      source = st.result.current,
      host = dialog.querySelector('#mw-lab'),
      get = (id) => host.querySelector('#mw-' + id),
      button = (key) => host.querySelector(`[data-mw="${key}"]`),
      { number: num } = C,
      fields = C.fields(t),
      abort = new AbortController(),
      on = (node, event, handler, opts = {}) =>
        node.addEventListener(event, handler, { ...opts, signal: abort.signal }),
      press = (id, v) => button(id).setAttribute('aria-pressed', String(v));
    const initial = W.initial(
      source,
      st.minute,
      source.events.map((_, j) => st.assumed[j] || []),
      request,
    );
    let pair = W.compare(source, initial.a, initial.b),
      minute = st.minute,
      key = 'sensor',
      method = 'population',
      chartData,
      values,
      prior,
      index = 0,
      history = 0,
      historySource = 'none',
      weights = M.weights(M.initial()),
      diff = false,
      peak,
      playing = false,
      playId = 0,
      nextTick = 0,
      activeTab = '',
      original = null,
      projectedRow = 0,
      sampleTimes = [],
      nextSample = [],
      first = 0,
      last = pair.n,
      color = false,
      section = false,
      arcs = true,
      before = false;
    const body = dialog.querySelector('.w-dialog-body');
    const side = matchMedia('(max-width: 940px)');
    const samples = () =>
      [...new Set(pair.lanes.flatMap((x) => x.ledger.renal.samples.map((s) => s.at)))].sort((a, b) => a - b);
    const isLimited = () => pair.lanes.some((l) => l.intake.reason);
    const personal = () => method === 'adaptive' || method === 'scale';
    if (request.a) {
      const ref = pair.lanes.flatMap((v) => v.draft.events.filter(W.isSolid));
      minute =
        pair.lanes[0].ledger.renal.samples[0]?.at ??
        samples()[0] ??
        Math.min(pair.n, Math.min(...ref.map((e) => e.at)) + 60);
    }
    if (isLimited()) {
      key = samples().length ? 'bladder' : 'glucose';
      if (samples().length) minute = pair.lanes[0].ledger.renal.samples[0]?.at ?? samples()[0];
    }
    if (key === 'bladder') index = 3;
    const stage = S.MealStage.create(get('orbit'), on, clicked),
      plot = C.create(get('plot'), on, l, seek);
    if (index) stage.action('view', index);
    function clicked(value) {
      key = value;
      if (original) projection.markBody(key);
      if (key === 'filled' || key === 'volume') before = key === 'filled';
      updatePlot();
    }
    function tab(id) {
      const old = activeTab;
      if (old === id) return;
      if (id === 'forecast' && old === 'editor' && !editor.ready()) return;
      stop();
      if (old === 'forecast') {
        projection.close();
        ({ pair, minute, key, index, before } = original);
        original = null;
        stage.action('view', index);
        updatePlot();
      }
      activeTab = id;
      for (const k of Object.keys(tabs(t))) {
        press(k, k === id);
        get(k).hidden = k !== id;
      }
      get('scroll').scrollTop = 0;
      if (id === 'forecast') {
        original = { pair, minute, key, index, before };
        if (key === 'sensor') key = 'glucose';
        projection.open(pair, minute);
      }
    }
    function caution() {
      const lessons = [];
      const x = pair.lanes.map((v) => v.intake);
      const missing = new Set(x.flatMap((info) => info.gaps).filter((k) => k !== 'sugars'));
      const props = { protein: t('단백질', 'protein'), fiber: t('식이섬유', 'fiber'), fat: t('지방', 'fat') };
      const targets = (check) => x.flatMap((v, j) => (check(v) ? [j ? 'B' : 'A'] : [])).join('·');
      const excess = targets((v) => v.reason === 'dose'),
        drink = targets((v) => v.reason === 'drink');
      const lack = targets((v) => Number.isFinite(v.labelEnd));
      if (excess)
        lessons.push(
          excess +
            t(
              ' · 탄수화물 범위 밖. 한 끼 1~160 g, 2시간 합 160 g까지 CGM을 표시합니다.',
              ' · CGM stops outside 1–160 g carbs per meal or over 160 g in two hours.',
            ),
        );
      if (drink)
        lessons.push(drink + t(' · 포도당 음료부터 CGM을 생략합니다.', ' · CGM stops at glucose drinks.'));
      if (method === 'label' && lack)
        lessons.push(lack + t(' · 당류 미상부터 CGM을 생략합니다.', ' · CGM stops at unknown sugar grams.'));
      if (x.some((v) => v.outside.some((k) => k !== 'sugars' || method === 'label') || v.multiple || v.timing)) {
        lessons.push(
          t('양·성분·섭취 시간이 학습 조건과 다릅니다.', 'Composition or timing outside training conditions.'),
        );
      }
      if (missing.size)
        lessons.push(
          [...missing].map((k) => props[k]).join('·') +
            t(' 누락분은 0 g으로 가정합니다.', ' missing amounts assumed zero.'),
        );
      if (key === 'sensor') {
        lessons.push(
          t(
            'CGM 변화는 식사만 반영합니다. 집단 학습은 탄수화물 약 50 g 기준입니다.',
            'Meal-only CGM change. Population fit near 50 g carbs.',
          ),
        );
        const time = personal() ? '60·120' : '15–120';
        lessons.push(
          x.some((v) => v.count === 1 && v.meals.length && !(method === 'label' && Number.isFinite(v.labelEnd)))
            ? t('○ 한 끼의 평가 시각 · ' + time + '분', '○ Single-meal tests · ' + time + ' min')
            : t('한 끼 식후 ' + time + '분만 평가했습니다.', 'Tested at ' + time + ' min after one meal.'),
        );
      } else
        lessons.push(
          t(
            '장기 수치는 전신 모의값입니다. CGM 학습은 장기에 반영되지 않습니다.',
            'Organs use the body model independently of CGM training.',
          ),
        );
      if (
        key !== 'sensor' &&
        (index === 3 || ['kidney', 'transit', 'volume', 'filled', 'bladder', 'released'].includes(key))
      ) {
        lessons.push(t('개인의 요당을 예측할 수 없습니다.', 'Urinary glucose is unvalidated for individuals.'));
      }
      const node = get('caution');
      node.classList.toggle('mw-warning', !!(excess || drink || (method === 'label' && lack)));
      node.textContent = lessons.join(' ');
    }
    function setup() {
      first = 0;
      last = pair.n;
      sampleTimes = samples();
      nextSample = pair.lanes.map((l) => l.ledger.renal.samples);
      get('samples').hidden = !sampleTimes.length;
      button('void').hidden = !sampleTimes.length;
      get('minute').max = last;
      button('color').disabled = section;
      button('arcs').disabled = section;
      const delta = pair.at;
      get('legend').textContent = [
        delta === null ? t('동일 일정', 'Identical') : t('갈림 ', 'Split ') + at(pair.start, delta),
        method !== 'population' && key === 'sensor' ? t('점선은 집단 모델', 'Dashed · population') : '',
      ]
        .filter(Boolean)
        .join('  ·  ');
      const sel = get('method');
      for (const k of ['scale', 'adaptive']) sel.querySelector(`option[value="${k}"]`).disabled = !history;
      sel.value = method;
      get('hist').textContent =
        historySource === 'none'
          ? t('기록 없음', 'No logs')
          : (historySource === 'simulation' ? t('모의 ', 'Sim. ') : '') + history + t('끼', ' meals');
    }
    function sampleInfo() {
      const area = get('samples');
      if (area.hidden) return;
      for (const [j, list] of nextSample.entries()) {
        let entry = area.children[j];
        if (!entry) {
          entry = document.createElement('button');
          entry.type = 'button';
          entry.className = 'mw-lane-' + j;
          area.append(entry);
        }
        const s = list.findLast((v) => v.at <= minute) || list[0];
        entry.disabled = !s;
        entry.dataset.mwSample = s?.at ?? '';
        entry.setAttribute('aria-pressed', String(s?.at === minute));
        const text = s
          ? t('배뇨 ', 'Void ') +
            at(pair.start, s.at) +
            ' · ' +
            num(s.mg, 3) +
            ' mg / ' +
            num(s.ml, 1) +
            ' mL · ' +
            (s.weightVolumePct === null ? '—' : num(s.weightVolumePct, 5) + '% w/v')
          : t('배뇨 없음', 'No void');
        const label = (j ? 'B' : 'A') + '  ' + text;
        if (entry.textContent !== label) entry.textContent = label;
      }
    }
    function show(moving = false) {
      const [, unit, d] = fields[key];
      const time = at(pair.start, minute);
      get('minute').value = minute;
      get('minute').setAttribute('aria-valuetext', time);
      get('clock').textContent = time;
      get('unit').textContent = unit;
      for (let i = 0; i < 3; i++)
        get('number-' + i).textContent = num(values[i][minute], d, i === 2 || key === 'sensor');
      const volume = before ? 'filled' : 'volume';
      const physical = key === 'sensor' ? (index === 3 ? volume : index === 1 ? 'stomach' : 'glucose') : key;
      get('bladder').hidden = index !== 3 || !sampleTimes.length;
      press('before', before);
      press('after', !before);
      const [label, u, digits] = fields[physical];
      host.querySelectorAll('[data-mw-physical-unit]').forEach((n) => {
        n.textContent = u;
      });
      for (const i of [0, 1]) {
        const row = chartData[i];
        get('cap-' + i).textContent = label;
        get('cap-' + i).title = label;
        get('physical-' + i).textContent = num(row[physical][minute], digits);
        const other = index === 3 ? volume : physical === 'glucose' ? 'absorbed' : 'glucose';
        const secondary = physical === other ? 'bladder' : other;
        const [name, unit, d] = fields[secondary];
        get('secondary-' + i).textContent = name + ' ' + num(row[secondary][minute], d) + ' ' + unit;
      }
      const mode =
        color && !section
          ? t('B 파랑 감소 · 주황 증가', 'B blue lower · orange higher')
          : t('전신 모형', 'Body model');
      const { low, high } = S.Urinary;
      const clipped = chartData.some((row) => row[volume][minute] < low || row[volume][minute] > high);
      const guide =
        index === 3 || (index === 0 && clipped && key !== 'sensor')
          ? [
              index === 3 ? t('농도는 배뇨 전', 'Concentration before void') : '',
              clipped ? t('방광 모양 ', 'Bladder shape ') + low + '–' + high + ' mL' : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : t('장기 선택 · 선은 방향만 표시', 'Pick organ · lines show direction');
      get('caption').textContent = original
        ? '3D · ' +
          (projectedRow ? 'B' : 'A') +
          t(' 이력 · ', ' history · ') +
          mode +
          (clipped && index === 3 ? ' · ' + guide : '')
        : mode + '  ·  ' + guide;
      sampleInfo();
      stage.render(pair, minute, physical, moving, before);
      plot.mark(minute);
    }

    function updatePlot(moving = false) {
      if (original) {
        if (key === 'sensor') key = 'glucose';
        projection.markBody(key);
      }
      setup();
      chartData = W.signals(pair, method, weights);
      values = C.series(chartData, key);
      peak = C.peak(values[2], first, last);
      prior = key === 'sensor' && method !== 'population' ? C.series(chartData, 'population') : null;
      get('key').value = key;
      button('peak').disabled = peak == null || values[2][peak] === 0;
      press('both', !diff);
      press('gap', diff);
      viewNames(t).forEach((_, j) => press('view' + j, index === j));
      plot.draw({ pair, first, last, idx: diff ? [2] : [0, 1], values, prior, key, personal: personal(), minute });
      caution();
      show(moving);
    }
    function set(next, at, moving = false) {
      stop();
      const fresh = W.compare(source, ...next);
      projection.reset();
      pair = fresh;
      minute = Math.max(0, Math.min(pair.n, at ?? minute));
      updatePlot(moving);
    }
    function train(fit, n, type) {
      weights = fit;
      history = n;
      historySource = type;
      method = history ? 'adaptive' : 'population';
      key = 'sensor';
      updatePlot();
    }
    function seek(at) {
      stop();
      minute = Math.max(0, Math.min(at, pair.n));
      show(true);
    }
    function play(on) {
      const label = on ? t('정지', 'Pause') : t('시간 재생', 'Play timeline');
      button('play').innerHTML = V.icon(on ? 'pause' : 'play', 16);
      button('play').setAttribute('aria-label', label);
      button('play').title = label;
      playing = on;
    }
    function stop() {
      if (!playing) return;
      play(false);
      cancelAnimationFrame(playId);
      show();
    }
    function tick(time) {
      if (!playing) return;
      if (time >= nextTick) {
        minute = Math.min(last, minute + Math.max(1, Math.round((time - nextTick) / 65) + 1));
        show(true);
        nextTick = time + 65;
        if (minute === last) return stop();
      }
      playId = requestAnimationFrame(tick);
    }
    function action(k) {
      if (k === 'play') {
        if (playing) return stop();
        if (minute === last) {
          minute = first;
          show();
        }
        play(true);
        nextTick = performance.now() + 65;
        playId = requestAnimationFrame(tick);
        return;
      }
      if (k === 'peak' && peak != null) return seek(peak);
      if (k === 'void') {
        seek(sampleTimes.find((m) => m > minute) ?? sampleTimes[0]);
        index = 3;
        key = 'bladder';
        stage.action('view', 3);
        updatePlot();
        return;
      }
      if (k === 'top') {
        body.scrollTop = 0;
        return;
      }
      if (Object.hasOwn(tabs(t), k)) {
        tab(k);
        return;
      }
      if (k === 'before' || k === 'after') {
        before = k === 'before';
        if (key === 'volume' || key === 'filled') {
          key = before ? 'filled' : 'volume';
          updatePlot();
        } else show();
        return;
      }
      if (k === 'both' || k === 'gap') {
        diff = k === 'gap';
        updatePlot();
        return;
      }
      if (k.startsWith('view')) {
        index = Number(k.slice(4));
        stage.action('view', index);
        key = ['sensor', 'stomach', 'glucose', 'bladder'][index];
        updatePlot();
        return;
      }
      if (k === 'section') {
        section = !section;
        press('section', section);
        press('color', color && !section);
        press('arcs', arcs && !section);
        get('section-controls').hidden = !section;
        button('arcs').disabled = button('color').disabled = section;
        stage.action('color', !section && color);
        stage.action('cut', section ? get('depth').valueAsNumber : null);
        show();
        return;
      }
      if (k === 'color') {
        color = !color;
        press(k, color);
        stage.action(k, color);
        show();
        return;
      }
      if (k === 'arcs') {
        arcs = !arcs;
        press(k, arcs);
        stage.action(k, arcs);
        return;
      }
      stage.action(k);
    }
    on(host, 'click', (e) => {
      const id = e.target.closest('[data-mw]')?.dataset.mw;
      if (id) action(id);
      const sample = e.target.closest('[data-mw-sample]')?.dataset.mwSample;
      if (sample) {
        seek(Number(sample));
        action('view3');
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    on(get('depth'), 'input', (e) => {
      const n = e.target.valueAsNumber;
      get('section-controls').querySelector('output').textContent = n + ' mm';
      stage.action('cut', n);
    });
    on(get('key'), 'change', (e) => clicked(e.target.value));
    on(get('method'), 'change', (e) => {
      method = e.target.value;
      key = 'sensor';
      updatePlot();
    });
    on(get('minute'), 'input', (e) => seek(e.target.valueAsNumber));
    const ui = {
      start: pair.start,
      person: source.person,
      time: () => minute,
      initial: minute,
      scaled: initial.scaled,
      drafts: () => pair.lanes.map((l) => l.draft),
      limit: (d) => S.Dynamics.span(d.events),
      pair: () => pair,
      seek,
      set,
      train,
    };
    const editor = E.create(get('editor'), on, l, ui),
      training = T.create(get('train'), on, l, ui),
      projection = G.create(host, on, l, {
        organ: clicked,
        show(next, at, row) {
          const changed = pair !== next && next !== null;
          projectedRow = row;
          minute = at;
          if (!next) return;
          pair = next;
          if (changed) updatePlot();
          else show(true);
        },
        use(lanes, time) {
          tab('editor');
          editor.replace(lanes, time);
        },
      });
    updatePlot();
    tab(request.learn ? 'train' : request.forecast ? 'forecast' : 'editor');
    if ((request.learn || request.forecast) && side.matches) {
      requestAnimationFrame(() => {
        if (host.isConnected) body.scrollTop = get('side').offsetTop - host.offsetTop;
      });
    }
    return {
      result: () => (!original && editor.ready() ? W.patch(pair, minute, key) : null),
      records(k) {
        if (k.startsWith('meal-fork-')) return projection.records(k);
        let text, name;
        if (k === 'meal-export') {
          name = 'hwm-meal-pair.csv';
          text = W.csv(pair, method, chartData, history, historySource);
        } else {
          const sample = k === 'meal-example';
          try {
            name = sample ? 'hwm-simulated-meals.csv' : 'hwm-meals.csv';
            text = sample ? W.practice(pair) : M.header + '\r\n';
          } catch (e) {
            training.error(e);
            return null;
          }
        }
        return { blob: new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }), name };
      },
      dispose() {
        abort.abort();
        cancelAnimationFrame(playId);
        stage.dispose();
        plot.dispose();
        training.dispose();
        projection.dispose();
      },
    };
  }
  S.MealLab = Object.freeze({ create, markup });
})(globalThis);
