/* Model uncertainty from incomplete glucose measurements.
 * Only reads the active pathway ledger. All edits live inside this view.
 * See docs/28-urine-collection.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    W = S.CollectionCompare,
    G = S.CollectionCharts,
    V = S.WorldView,
    D = S.Dynamics;
  const fmt = (v, d = 2) => (v === null ? '—' : v.toFixed(d));
  const min = (t, i) => i + t('분', ' min');
  const cmd = (k, content, attrs = '') => `<button type="button" data-ucx="${k}" ${attrs}>${content}</button>`;
  const label = (s) => `aria-label="${s}" title="${s}"`;
  function slider(k, name, low, high, step, v, u = '') {
    return `<label class="ucx-slide"><span>${name}</span><input type="range" id="ucx-${k}" min="${low}" max="${high}" step="${step}" value="${v}" aria-label="${name} ${u}"><output id="ucx-${k}-out" for="ucx-${k}"></output></label>`;
  }
  function fields(t) {
    return ['threshold', 'filtration', 'trace', 'delay', 'initial', 'concentration']
      .map((k) => {
        const f = D.renalLimits[k];
        return `<label><span>${t(...V.renalLabels[k])}</span><input type="number" min="${f.min}" max="${f.max}" step="${k === 'delay' ? 1 : 'any'}" value="${f.value ?? 0}" data-ucx-renal="${k}" id="ucx-${k}" required><small>${f.unit}</small></label>`;
      })
      .join('');
  }
  function markup(t, when, available) {
    const chart = (key, name, unit) =>
      `<div class="ucx-chart-head"><b>${name}</b><small>${unit}</small><output id="ucx-read-${key}"></output></div><div class="ucx-plot" id="ucx-plot-${key}"></div>`;
    const csv = t('모의 혈당과 수집 기록 저장', 'Export simulated glucose and collection history');
    return `<header class="ucx-bar">
      ${cmd('back', V.icon('left', 15) + '<span>3D</span>', label(t('3D 경로로 돌아가기', 'Back to 3D pathways')))}
      <div class="pf-strip">
        ${cmd('manual', t('직접 그리기', 'Draw path'))}
        ${cmd('copy', V.icon('copy', 14) + '<span>' + t('전신 ', 'Body ') + when + '</span>', (available ? '' : 'disabled ') + label(t('3D의 이 시각까지 복사', 'Copy up to this time in 3D')))}
      </div>
      <div>${cmd('reset', V.icon('reset', 15), label(t('실험 초기화', 'Reset experiment')))}
      ${V.btn('collection-export', csv, V.icon('data', 15) + '<span>CSV</span>', 'ucx-export')}</div>
    </header>
    <div class="ucx-layout">
     <div class="ucx-main">
      <div class="ucx-key">
        <span class="ucx-a">A · ${t('관측점 연결', 'Between readings')}</span>
        <span class="ucx-b">B · <span id="ucx-path-label"></span></span>
        <span class="ucx-white">${t('관측점', 'Revealed')}</span>
        <label><input type="checkbox" id="ucx-shade" checked>${t('가능 범위', 'Bounds')}</label>
      </div>
      <div class="ucx-frame">
        ${chart('glucose', t('혈당', 'Plasma glucose'), 'mg/dL')}
        ${chart('mass', t('누적 요당', 'Pooled glucose'), 'mg')}
      </div>
      <div class="ucx-time">
        ${cmd('play', V.icon('play', 16), label(t('시간 재생', 'Play timeline')))}
        <output id="ucx-now" for="ucx-minute"></output>
        <input type="range" id="ucx-minute" min="0" max="120" value="60" step="1" aria-label="${t('분 선택', 'Select minute')}">
        ${cmd('observe', t('이 시각 관측', 'Reveal here'))}
      </div>
      <div class="ucx-counts" id="ucx-counts"></div>
      <div class="ucx-collection">
        <div id="ucx-pooled"></div>
        <div id="ucx-vial"></div>
        <div id="ucx-summary"></div>
      </div>
      <details id="ucx-shots"><summary>${t('각 배뇨 시료 보기', 'Inspect each specimen')}</summary><div id="ucx-specimens"></div></details>
      <div id="ucx-disclosure"></div>
     </div>
     <div class="ucx-settings">
       <section id="ucx-editor">
        <div class="ucx-flex"><h3>${t('혈당 경로 그리기', 'Draw glucose path')}</h3>
          <select id="ucx-duration" aria-label="${t('시간 축 변경, 분', 'Rescale timeline, minutes')}">
           ${[30, 60, 90, 120, 180, 210, 240, 360].map((i) => `<option value="${i}">${min(t, i)}</option>`).join('')}
          </select></div>
        <div class="ucx-glucose"><label for="ucx-value" id="ucx-at"></label>
         <input type="number" id="ucx-value" min="40" max="300" step="any" required><small>mg/dL</small>
         ${cmd('delete', t('점 삭제', 'Remove'))}
        </div>
        <input type="range" min="40" max="300" step=".1" id="ucx-bend" aria-label="${t('선택한 분의 혈당', 'Glucose at selected minute')}">
        <div class="ucx-jump" id="ucx-jump"></div>
        <p>${t('분을 고르고 혈당을 조절해 점을 추가하세요. 이미 그린 점은 위아래로 끌 수 있습니다.', 'Choose a minute and set glucose to add a point. Drag any existing point vertically.')}</p>
       </section>
       <section id="ucx-import" hidden></section>
       <section>
        <div class="ucx-flex"><h3 id="ucx-number"></h3><div class="ucx-actions">${cmd('ends', t('양끝만', 'Ends'))}${cmd('all', t('매분', 'All minutes'))}</div></div>
        <div class="ucx-limit-box">
          <div>${t('가능한 총량', 'Possible total')} <small>mg</small></div>
          <b id="ucx-interval" role="status"></b>
          <div id="ucx-rail"></div>
          <p id="ucx-reason"></p>
        </div>
        ${slider('speed', t('분당 최대 변화', 'Max change / min'), 0, 10, 0.05, 2, 'mg/dL')}
        <p>${t('매분 40~300 mg/dL 안에서 관측점과 변화폭을 지킨 경우입니다. 확률이나 신뢰구간을 뜻하지 않습니다.', 'Bounds use exact readings, the speed limit and 40–300 mg/dL at each minute. No probability is assigned.')}</p>
       </section>
       <section id="ucx-pool">
        <h3>${t('소변 수집', 'Urine collection')}</h3>
        ${slider('flow', t('분당 유입량', 'Flow / min'), 0.2, 3, 0.05, 0.8, 'mL')}
        <label class="ucx-check"><input type="checkbox" id="ucx-split">${t('중간에 한 번 배뇨', 'Add an earlier void')}</label>
        <div id="ucx-voids" hidden>
        ${slider('split-time', t('배뇨 시각', 'Void time'), 1, 119, 1, 60, t('분', 'min'))}
        ${slider('percent', t('배뇨 비율', 'Void fraction'), 1, 100, 1, 100, '%')}
        </div>
        <details id="ucx-advanced"><summary>${t('신장과 초기 상태', 'Kidney and initial contents')}</summary>
         <div class="ucx-fields">${fields(t)}</div>
         <label class="ucx-check"><input type="checkbox" id="ucx-auto" checked>${t('처음 혈당으로 초기 농도 계산', 'Use starting glucose for initial concentration')}</label>
         <p>${t('여과량은 절대 mL/min, 유입량은 방광에 도착한 소변입니다. 같은 혈당에서 요당 계산만 달라집니다.', 'Filtration is absolute mL/min. Flow refers to urine entering the bladder. These controls leave plasma glucose fixed.')}</p>
        </details>
       </section>
     </div>
    </div>
    <div class="ucx-foot">
      <details><summary>${t('공개 조사와 모델은 얼마나 다를까', 'How do the simulations compare with public studies?')}</summary>
        <div class="ucx-study-notes">
         <div><strong>120 min · 20.0 mg</strong><p>${t('장쑤 조사에서 정상 내당능 3,243명의 중앙값입니다. 사분위수는 6.3~48.0 mg입니다. 75 g 음료를 마신 별도 전신 모의 결과는 4.94 mg입니다.', 'Median and quartiles in 3,243 participants with normal glucose tolerance in Jiangsu, 6.3–48.0 mg. A separate 75 g body simulation gives 4.94 mg.')}</p></div>
         <div><strong>210 min · 5.58 / 3.42 mg/dL</strong><p>${t('다른 연구의 두 집단 평균 농도입니다. 각각 22명, 34명입니다. 각 시료의 부피가 있어야 총량으로 바꿀 수 있습니다.', 'Mean concentrations in two groups of 22 and 34 in a different study. Conversion to mass requires the corresponding sample volumes.')}</p></div>
         <div><strong>${t('연구용 수학 실험', 'Model experiment')}</strong><p>${t('기본 예시는 조사 평균 두 점에 가상의 중간값을 넣었습니다. 개인의 검사 수치나 임상 범위로 해석할 수 없습니다.', 'The initial example connects two group means with an invented midpoint. No personal or clinical interpretation.')}</p></div>
        </div>
        <p>Chen et al. 2021 · Jainandunsing et al. 2016 · tools/evidence/COLLECTION.md</p>
      </details>
    </div>`;
  }
  function sampleRow(k, s) {
    return `<div class="ucx-result"><b class="ucx-${k.toLowerCase()}">${k}</b>
      <b data-ucx-qty="mg">${fmt(s.mg)}</b>
      <b data-ucx-qty="mgDl">${fmt(s.mgDl)}</b>
      <span data-ucx-qty="pct">${fmt(s.mgDl / 1000, 5)}</span></div>`;
  }
  function table(t, a, b) {
    return (
      `<div class="ucx-result ucx-units"><span></span><small>${t('총량', 'Mass')} · mg</small><small>mg/dL</small><small>% w/v</small></div>` +
      sampleRow('A', a) +
      sampleRow('B', b)
    );
  }
  function renderSamples(t, r, id) {
    const { path, sparse } = r;
    const pooled = (m) => ({ mg: m.collected, mgDl: m.mgDl });
    id('pooled').innerHTML = `<strong>${min(t, path.n)} · ${t('모든 시료의 합', 'Pooled sample')}</strong>
     <span>${path.samples.length}${t('회', path.samples.length === 1 ? ' void' : ' voids')} · <b>${fmt(path.waterTotal, 1)} mL</b></span>`;
    id('vial').innerHTML = G.cylinder(
      path.waterTotal,
      path.settings.initial + path.n * D.renalLimits.background.max,
    );
    id('summary').innerHTML = table(t, pooled(sparse), pooled(path));
    id('specimens').innerHTML = path.samples
      .map(
        (s, i) => `<div class="ucx-shot">
      <span>${min(t, s.at)} · ${fmt(s.ml, 1)} mL</span>${table(t, sparse.samples[i], s)}</div>`,
      )
      .join('');
    id('disclosure').innerHTML =
      `<p>${t('누적량은 초기 포도당과 방광에 도달한 양의 합입니다. 중간 배뇨도 모두 모으고 마지막에는 전량을 비웁니다. 농도는 합친 부피로 나눕니다.', 'Pooled mass includes starting contents and all arrivals. Keep every sample and fully empty at the end. Concentration uses total volume.')}</p>` +
      (r.input.reference
        ? `<p>${t('전신 적분값', '3D integration')} ${fmt(r.input.reference.mg, 4)} mg · B ${fmt(path.collected, 4)} mg. ${t('B는 1분 간격 혈당 사이를 직선으로 이으므로 전신 계산과 차이가 날 수 있습니다.', 'B uses straight segments between minute readings. The body integrates within each step.')}</p>`
        : '') +
      `<p>${t('가상 실험이며 개인의 검사값을 예측할 수 없습니다. CSV에 두 경로의 수치가 포함됩니다.', 'Research simulation only. CSV includes both simulated paths. No personal predictions.')}</p>`;
  }
  function renderBounds(t, r, id) {
    const { lower, upper, path, need, reason, admissible, actual } = r;
    const inc = (x) => Math.ceil(x * 100 - 1e-7) / 100;
    const msg =
      reason === 'range'
        ? t('관측점 중 40~300을 벗어나는 값이 있습니다.', 'A reading is outside 40–300 mg/dL.')
        : reason === 'speed'
          ? t(
              '관측점을 잇는 데 분당 약 ' + inc(need.speed) + ' mg/dL 이상이 필요합니다.',
              'Readings require a change of about ' + inc(need.speed) + ' mg/dL per minute or more.',
            )
          : !actual.inRange
            ? t(
                'B의 일부가 40~300을 벗어나 범위에 포함되지 않습니다.',
                'B leaves 40–300 and falls outside the path assumptions.',
              )
            : !admissible
              ? t(
                  'B는 분당 최대 ' + inc(actual.speed) + ' mg/dL 변해 이 가정을 벗어납니다.',
                  'B changes by up to ' + inc(actual.speed) + ' mg/dL per minute and exceeds this limit.',
                )
              : t('A와 B 모두 조건을 만족합니다.', 'Both paths meet the assumptions.');
    id('number').textContent = t('관측점 ' + r.indices.length + '개', r.indices.length + ' readings');
    id('reason').textContent = msg;
    id('reason').parentNode.classList.toggle('ucx-warn', !admissible);
    id('interval').textContent = reason
      ? t('조건 불일치', 'Infeasible')
      : fmt(lower.collected) +
        (Math.abs(lower.collected - upper.collected) < 1e-8 ? '' : ' – ' + fmt(upper.collected));
    const rail = id('rail');
    rail.hidden = !!reason;
    if (!reason) {
      const w = upper.collected - lower.collected;
      const pct = (v) => Math.max(0, Math.min(100, w < 1e-9 ? 50 : (100 * (v - lower.collected)) / w));
      rail.innerHTML = `<i style="left:${pct(r.sparse.collected)}%"></i>${admissible ? `<b style="left:${pct(path.collected)}%"></b>` : ''}`;
    }
  }
  function create(node, l, ledger, minute, dirty, back) {
    const { t, at } = l,
      when = at(ledger.start, minute);
    const q = (k) => node.querySelector(k),
      id = (k) => q('#ucx-' + k),
      button = (k) => q('[data-ucx="' + k + '"]');
    const abort = new AbortController(),
      on = (target, k, fn) => target.addEventListener(k, fn, { signal: abort.signal });
    const initial = () => ({
      points: [
        [0, 90.091],
        [60, 210],
        [120, 99.1001],
      ],
      pins: [],
      n: 120,
      m: 60,
      speed: 2,
      renal: D.kidney({ initial: 0 }),
      split: false,
      time: 60,
      percent: 100,
    });
    const manual = initial();
    const ok =
      minute >= 1 &&
      ledger.data.glucose.slice(0, minute + 1).every((g) => Number.isFinite(g) && g >= 0 && g <= 1000);
    const captured = ok ? W.capture(ledger, minute) : null;
    const body = ok ? { ...captured, n: minute, m: Math.round(minute / 2), pins: [], speed: 2 } : null;
    const manualInput = () => ({
      source: 'manual',
      points: manual.points,
      renal: manual.renal,
      voids: manual.split ? [[manual.time, manual.percent]] : [],
    });
    node.innerHTML = markup(t, when, ok);
    let state = manual,
      result,
      timer = 0,
      drag = null;
    const plots = {},
      keys = ['glucose', 'mass'];
    const isBody = () => state === body;
    function clock() {
      const { m, n } = state;
      const locked = m === 0 || m === n;
      const seen = result.indices.includes(m);
      const current = min(t, m);
      id('minute').value = m;
      id('minute').setAttribute('aria-valuetext', current);
      id('now').textContent = '+' + current;
      const toggle = button('observe');
      toggle.disabled = locked;
      toggle.textContent = locked
        ? t('고정 관측점', 'Fixed reading')
        : seen
          ? t('관측 숨기기', 'Hide reading')
          : t('이 시각 관측', 'Reveal here');
      toggle.setAttribute('aria-pressed', String(seen));
      for (const key of keys) {
        const get = (k) => (key === 'glucose' ? result[k].g[m] : G.amount(result[k], m));
        const a = fmt(get('sparse'), key === 'glucose' ? 1 : 2),
          b = fmt(get('path'), key === 'glucose' ? 1 : 2);
        id('read-' + key).innerHTML = `<span>A ${a}</span><b>B ${b}</b>`;
        plots[key].cursor(id('plot-' + key), m);
      }
      const { path } = result;
      const density = path.volume[m] ? (100 * path.mass[m]) / path.volume[m] : null;
      const voidNow = path.samples.some((s) => s.at === m);
      id('counts').innerHTML = `<span>${voidNow ? t('배뇨 직전', 'Pre-void') : t('방광 속', 'Bladder')} · B</span>
        <span>${fmt(path.volume[m], 1)} mL</span><span>${fmt(path.mass[m])} mg</span><span>${fmt(density)} mg/dL</span>`;
      if (!isBody()) {
        const v = path.g[m];
        id('at').textContent = current + ' · B';
        if (document.activeElement !== id('value')) id('value').value = Number(fmt(v, 4));
        id('bend').value = v;
        button('delete').disabled = locked || !manual.points.some(([i]) => i === m);
        for (const b of id('jump').querySelectorAll('button'))
          b.setAttribute('aria-pressed', String(+b.dataset.at === m));
      }
    }
    function draw() {
      if (!result || !node.clientWidth) return;
      for (const key of keys) {
        const box = id('plot-' + key);
        plots[key] = G.chart(t, result, key, box.clientWidth, id('shade').checked);
        box.innerHTML = plots[key].svg;
      }
      clock();
    }
    function render() {
      const bodyMode = isBody();
      result = W.compare(bodyMode ? body : manualInput(), state.pins, state.speed);
      const { n } = state;
      const press = (k, b) => button(k).setAttribute('aria-pressed', String(b));
      press('manual', !bodyMode);
      press('copy', bodyMode);
      id('editor').hidden = id('pool').hidden = bodyMode;
      id('import').hidden = !bodyMode;
      id('minute').max = n;
      id('path-label').textContent = bodyMode ? t('전신 경로', 'Body path') : t('그린 경로', 'Drawn path');
      button('all').disabled = result.indices.length === n + 1;
      button('ends').disabled = result.indices.length === 2;
      id('speed').value = state.speed;
      id('speed-out').textContent = fmt(state.speed) + ' mg/dL';
      if (bodyMode) {
        const renal = body.renal;
        const t0 = at(ledger.start, 0);
        id('import').innerHTML =
          `<h3>${dirty ? t('3D 미리보기', '3D preview') : t('전신 복사본', 'Body copy')}</h3>
          <b>${t0} → ${when} · ${min(t, n)}</b>
          <p>${t('시작 직후부터 선택 시각 직전까지의 배뇨와 분당 혈당·소변 유입량을 복사했습니다. 3D에 반영되지 않습니다.', 'Copied prior voids, minute glucose and urine arrivals through this time. The 3D body stays unchanged.')}</p>
          <p>${t('초기 소변', 'Initial urine')} ${fmt(renal.initial, 1)} mL · ${t('역치', 'Threshold')} ${renal.threshold} mg/dL · ${t('지연', 'Delay')} ${min(t, renal.delay)}</p>
          ${body.reference.percent !== null && body.reference.percent !== 100 ? `<p>${t('선택 시각의 원래 배뇨는 ', 'At this minute the schedule releases ')}${body.reference.percent}%. ${t('여기서는 전량을 수집합니다.', 'Here the final sample empties the bladder.')}</p>` : ''}`;
      } else {
        id('duration').value = n;
        const touched = q('#ucx-jump :focus')?.dataset.at;
        id('jump').innerHTML = manual.points.map(([i]) => cmd('jump', min(t, i), `data-at="${i}"`)).join('');
        if (touched) q('[data-at="' + touched + '"]')?.focus({ preventScroll: true });
        id('voids').hidden = !state.split;
        id('split').checked = state.split;
        id('split-time').max = n - 1;
        for (const [k, v, u] of [
          ['flow', manual.renal.background, ' mL'],
          ['split-time', state.time, t('분', ' min')],
          ['percent', state.percent, '%'],
        ]) {
          id(k).value = v;
          id(k + '-out').textContent = (k === 'flow' ? fmt(v) : v) + u;
        }
        const auto = manual.renal.concentration === undefined;
        id('auto').checked = auto;
        id('concentration').disabled = auto;
        for (const k of ['threshold', 'filtration', 'trace', 'delay', 'initial', 'concentration']) {
          if (document.activeElement !== id(k)) id(k).value = manual.renal[k] ?? Number(fmt(startingDensity(), 4));
        }
      }
      draw();
      renderSamples(t, result, id);
      renderBounds(t, result, id);
    }
    function startingDensity() {
      return (100 * D.filtrationAt(manual.points[0][1], manual.renal).excreted) / manual.renal.background;
    }
    function stop() {
      if (timer) clearInterval(timer);
      timer = 0;
      const b = button('play'),
        name = t('시간 재생', 'Play timeline');
      b.innerHTML = V.icon('play', 16);
      b.setAttribute('aria-label', name);
      b.title = name;
    }
    function play() {
      if (timer) return stop();
      if (state.m === state.n) state.m = 0;
      clock();
      const b = button('play'),
        name = t('시간 멈춤', 'Pause timeline');
      b.innerHTML = V.icon('pause', 16);
      b.setAttribute('aria-label', name);
      b.title = name;
      const step = Math.ceil(state.n / 150);
      timer = setInterval(() => {
        if (document.hidden) return stop();
        const event = result.path.samples.find((s) => s.at > state.m);
        state.m = Math.min(state.n, state.m + step, event?.at ?? state.n);
        clock();
        if (state.m === state.n) stop();
      }, 95);
    }
    function edit(v) {
      if (isBody() || !Number.isFinite(v) || v < 40 || v > 300) return;
      const entry = manual.points.find(([i]) => i === manual.m);
      if (entry) entry[1] = v;
      else {
        manual.points.push([manual.m, v]);
        manual.points.sort(([a], [b]) => a - b);
      }
      render();
    }
    function scale(n) {
      if (n === manual.n) return;
      const at = (i) => Math.round((i * n) / manual.n);
      const points = manual.points.map(([i, v]) => [at(i), v]);
      if (points.some(([i], k) => k && points[k - 1][0] === i)) {
        id('duration').value = manual.n;
        id('duration').setCustomValidity(
          t(
            '같은 분에 두 점이 겹칩니다. 먼저 중간 점을 줄이세요.',
            'Two points would coincide. Remove intermediate points first.',
          ),
        );
        id('duration').reportValidity();
        id('duration').setCustomValidity('');
        return;
      }
      manual.points = points;
      manual.pins = [...new Set(manual.pins.map(at))].filter((i) => i > 0 && i < n);
      manual.time = Math.max(1, Math.min(n - 1, at(manual.time)));
      manual.m = at(manual.m);
      manual.n = n;
    }
    on(node, 'click', (e) => {
      const b = e.target.closest('button[data-ucx]');
      if (!b || b.disabled) return;
      const k = b.dataset.ucx;
      if (k === 'back') return back();
      if (k === 'play') return play();
      stop();
      if (k === 'manual') state = manual;
      if (k === 'copy' && body) state = body;
      if (k === 'reset') {
        Object.assign(manual, initial());
        if (body) Object.assign(body, { m: Math.round(minute / 2), speed: 2, pins: [] });
        state = manual;
        id('shade').checked = true;
      }
      if (k === 'observe') {
        const i = state.m;
        if (i <= 0 || i >= state.n) return;
        state.pins = state.pins.includes(i) ? state.pins.filter((j) => j !== i) : [...state.pins, i];
      }
      if (k === 'all') state.pins = Array.from({ length: state.n - 1 }, (_, i) => i + 1);
      if (k === 'ends') state.pins = [];
      if (k === 'jump') {
        state.m = +b.dataset.at;
        return clock();
      }
      if (k === 'delete' && state.m && state.m < manual.n)
        manual.points = manual.points.filter(([i]) => i !== manual.m);
      render();
    });
    on(node, 'input', (e) => {
      stop();
      const el = e.target,
        v = el.valueAsNumber;
      if (el === id('minute')) {
        state.m = v;
        return clock();
      }
      if (el === id('shade')) return draw();
      if (el === id('speed')) state.speed = v;
      else if (isBody()) return;
      else if (el === id('value') || el === id('bend')) {
        if (el.validity.valid) edit(v);
        return;
      } else if (el === id('duration')) scale(+el.value);
      else if (el === id('flow')) manual.renal.background = v;
      else if (el === id('split')) manual.split = el.checked;
      else if (el === id('split-time')) manual.time = v;
      else if (el === id('percent')) manual.percent = v;
      else if (el === id('auto')) {
        if (el.checked) delete manual.renal.concentration;
        else
          manual.renal.concentration = Math.min(
            D.renalLimits.concentration.max,
            Number(fmt(startingDensity(), 4)),
          );
      } else if (el.dataset.ucxRenal) {
        if (!el.validity.valid || !Number.isFinite(v)) return;
        manual.renal = D.kidney({ ...manual.renal, [el.dataset.ucxRenal]: v });
      } else return;
      render();
    });
    on(node, 'focusout', (e) => {
      const el = e.target;
      // Never leave uncommitted invalid text beside a valid curve.
      if (el.type !== 'number' || el.validity.valid) return;
      if (el === id('value')) el.value = Number(fmt(result.path.g[state.m], 4));
      else if (el.dataset.ucxRenal)
        el.value = manual.renal[el.dataset.ucxRenal] ?? Number(fmt(startingDensity(), 4));
    });
    function pointer(e, first = false) {
      const box = drag.box.getBoundingClientRect();
      const p = plots[drag.key];
      if (drag.handle !== null) {
        state.m = drag.handle;
        if (!first) return edit(p.glucose(((e.clientY - box.top) * p.h) / box.height));
      } else state.m = p.time(((e.clientX - box.left) * p.w) / box.width);
      clock();
    }
    on(node, 'pointerdown', (e) => {
      const svg = e.target.closest('[data-ucx-chart]');
      if (!svg || !e.isPrimary || e.button !== 0) return;
      stop();
      const box = svg.parentNode,
        handle = e.target.dataset.ucxHandle;
      box.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        box,
        key: svg.dataset.ucxChart,
        handle: handle === undefined || isBody() ? null : +handle,
      };
      pointer(e, true);
    });
    on(node, 'pointermove', (e) => {
      if (drag?.id === e.pointerId) pointer(e);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(node, event, (e) => {
        if (drag?.id === e.pointerId) drag = null;
      });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    const observer = new ResizeObserver(() => {
      if (!abort.signal.aborted && id('plot-glucose').clientWidth !== plots.glucose?.w) draw();
    });
    observer.observe(id('plot-glucose'));
    render();
    return {
      records: () => W.records(result),
      dispose() {
        clearInterval(timer);
        observer.disconnect();
        abort.abort();
      },
    };
  }
  S.CollectionLab = Object.freeze({ create });
})(globalThis);
