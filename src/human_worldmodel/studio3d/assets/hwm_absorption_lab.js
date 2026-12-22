/* Linked absorption lab. A is always the current body. B is a local
 * coefficient probe. Leaving the lab can move the clock but never installs B. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView,
    A = S.Absorption,
    D = S.Dynamics;
  const metrics = ['uptake', 'intestine', 'appearance', 'glucose', 'insulin', 'urine'];
  const accounts = ['consumed', 'stomach', 'intestine', 'absorbed', 'systemic', 'unassigned'];
  const armColors = { A: '#6ce4d0', B: '#ffbf81' };
  const button = (key, name, inside = '') =>
    `<button type="button" data-va="${key}" title="${name}" aria-label="${name}">${inside || name}</button>`;
  const fixed = (x, n) => (Number.isFinite(x) ? x.toFixed(n).replace(/^-/, '−') : '—');
  const num = (v, d) => fixed(v, d).replace(/^−(0(?:\.0+)?)$/, '$1');
  const diff = (v, d) => (v > 0 && Number(v.toFixed(d)) > 0 ? '+' + num(v, d) : num(v, d));
  const name = (t, k) => t(...A.fields[k].slice(0, 2));
  const unit = (k) => A.fields[k][2];
  const places = (k) => A.fields[k][3];
  function markup({ t }) {
    return `<div id="w-absorption"><div class="va-stage">
    ${S.VillusStage.markup(t)}
    <div class="va-scrub">
     <div class="va-row">
      <div class="va-strip">
      ${button('earlier', t('5분 전', '5 min earlier'), icon('back', 15))}
      ${button('play', t('시간 재생', 'Play timeline'), icon('play', 15))}
      ${button('later', t('5분 후', '5 min later'), icon('forward', 15))}
      </div>
      <output id="va-when" for="va-clock"></output>
      <select id="va-jump" aria-label="${t('사건으로 이동', 'Jump to event')}"></select>
     </div>
     <input id="va-clock" type="range" min="0" step="1" aria-label="${t('일정 시작부터 경과 분', 'Minutes since schedule start')}">
     <div class="va-row va-footer">
       <span>${t('흡수 표시는 소장 전체의 모의값', 'Uptake represents the whole intestine')}</span>
       ${btn('va-time', t('전신을 이 시각으로', 'Set body clock'), t('전신을 이 시각으로', 'Set body clock') + icon('right', 15), 'va-body')}
     </div>
    </div>
   </div>
   <section class="va-report">
     <div class="va-tabs va-strip">${button('response', t('전신 변화', 'Body response'))}${button('account', t('식사별 이동', 'By meal'))}${button('shape', t('형태와 근거', 'Morphology'))}</div>
     <div id="va-content">
      <div id="va-empty" hidden><p>${t('현재 일정에 식사가 없습니다. 음식과 섭취 시간을 지정하면 소장과 혈중 이동량이 바뀝니다.', 'No meal in this schedule. Add food and an intake time to see the modeled uptake.')}</p>${btn('add-meal', t('식사 추가', 'Add meal'), '', 'w-primary')}</div>
      <div id="va-sim"><div id="va-warn"></div>
       <div id="va-head" class="va-row">
        <select id="va-metric" aria-label="${t('그래프 항목', 'Graph variable')}">${[...new Set([...metrics, ...accounts, 'excreted'])].map((k) => `<option value="${k}">${name(t, k)}</option>`).join('')}</select>
        <div id="va-arms" class="va-strip">${button('A', t('A · 현재 전신', 'A · Current body'), t('A 현재', 'A Body'))}${button('B', t('B · 가상 계수', 'B · Hypothetical coefficient'), t('B 실험', 'B Probe'))}</div>
       </div>
       <div class="va-row va-hero"><span><strong id="va-number"></strong> <small id="va-unit"></small></span><span id="va-delta"></span></div>
       <div id="va-chart"></div>
       <div id="va-model">
        <div class="va-row"><b>${t('B · 흡수 계수 변경', 'B · Change uptake coefficient')}</b>${button('reset', t('초기화', 'Reset'), icon('reset', 14) + t('초기화', 'Reset'))}</div>
        <label class="va-range"><span>${t('적용 시점', 'Start')}</span><input type="range" id="va-from" min="0" step="1"><output id="va-boundary" for="va-from"></output></label>
        <label class="va-range"><span>${t('기준 대비', 'Multiplier')}</span><input type="range" id="va-factor" min="50" max="150" step="1" value="100"><output id="va-relative" for="va-factor"></output></label>
        <div class="va-row"><small id="va-k"></small>${button('now', t('이 시각부터', 'Start here'))}</div>
       </div>
       <div id="va-response">
         <div id="va-data"></div>
         <div id="va-void"></div>
         ${btn('va-path', t('전신 A의 포도당 경로', 'Body A glucose pathways'), icon('pulse', 15) + t('전신 A의 포도당 경로', 'Body A glucose pathways') + icon('more', 15), 'va-link')}
       </div>
       <div id="va-account" hidden>
         <label class="va-row">${t('탄수화물 출처', 'Carbohydrate source')}<select id="va-meal"></select></label>
         <p id="va-description"></p><div id="va-measures"></div>
         <p>${t('식이섬유를 뺀 탄수화물을 셉니다. 위와 소장 잔량에 흡수 누계를 더하면 섭취 누계입니다. 흡수된 양은 혈중 유입 80%와 미배정 20%로 한 번만 나눕니다.', 'Available carbohydrate excludes fiber. Stomach plus intestine plus absorbed equals consumed. The model splits uptake once into systemic appearance (80%) and unassigned mass (20%).')}</p>
         ${btn('va-gastric', t('전신 A의 위와 소화', 'Body A stomach and digestion'), icon('stomach', 15) + t('전신 A의 위와 소화', 'Body A stomach and digestion') + icon('more', 15), 'va-link')}
       </div>
       <p>${t('B는 선택한 분부터 소장 전체의 속도 상수만 바꾸는 가정입니다. 전신에는 A가 남습니다. 두 경로 모두 진단이나 투약에 사용할 수 없습니다.', 'B changes the intestinal rate constant from the selected minute. The body keeps A. Both paths are simulations unsuitable for diagnosis or dosing.')}</p>
       ${btn('liquid-lab', t('포도당 음료로 위와 소장의 속도 구분하기', 'Can a glucose drink distinguish the rates?'), icon('stomach', 15) + t('위와 소장 학습', 'Fit liquid rates') + icon('more', 15), 'va-link')}
       ${btn('va-csv', t('전체 일정의 분 단위 비교 저장', 'Export minute-by-minute comparison'), t('전체 일정 A와 B 내려받기 · CSV', 'Export full timeline A and B · CSV'), 'va-link')}
      </div>
      <div id="va-shape" hidden>${dimensions(t)}</div>
     </div>
   </section></div>`;
  }
  function dimensions(t) {
    function source(id, title) {
      const record = S.SourcesData.items.find((r) => r.id === 'pmid:' + id);
      const label = document.createElement('span');
      const text = (s) => {
        label.textContent = s;
        return label.innerHTML;
      };
      return `<details><summary>${title}</summary><p>${text(record.title)} · ${record.year}</p>
       <code>DOI ${text(record.doi)}</code><p>${text(t(record.ko, record.en))}</p></details>`;
    }
    const range = (key, title) => {
      const [lo, val, hi] = S.VillusGeometry.limits[key];
      return `<label class="va-range"><span>${title}</span><input type="range" min="${lo}" max="${hi}" value="${val}" step="1" id="va-${key}"><output for="va-${key}" id="va-${key}-value">${val} µm</output></label>`;
    };
    return `<div class="va-row"><h3>${t('십이지장 단면', 'Duodenal section')}</h3>${button('median', t('중앙값 복원', 'Reset medians'))}</div>
   ${range('height', t('융모 높이', 'Height'))}${range('depth', t('음와 깊이', 'Depth'))}
   <p>${t('건강한 성인 23명의 중앙값에서 시작합니다. 조절 범위는 각 길이의 중간 50%입니다. 두 길이는 독립적으로 바뀌며 흡수량을 결정하지 않습니다.', 'Start at the medians for 23 healthy adults. Each control spans the middle 50% for that length. Lengths are independent and have no effect on uptake.')}</p>
   ${source(39941117, t('원문 표 4 · 조직 치수', 'Table 4 · Histological dimensions'))}
   <h3>${t('절개와 레이어', 'Section and layers')}</h3>
   <p>${t('드래그로 회전하고 휠이나 두 손가락으로 확대합니다. 이동 모드나 Shift로 위치를 바꾸고, 구조를 누르면 이름을 확인할 수 있습니다.', 'Drag to orbit, scroll or pinch to zoom. Use Pan or Shift to move. Select a structure to identify it.')}</p>
   <p>${t('붉은 세동맥과 푸른 세정맥 사이가 모세혈관망입니다. 녹색 중심림프관은 따로 분리해 볼 수 있습니다. 형태와 혈관 배치는 절차적으로 그린 단면입니다.', 'The red arteriole and blue venule connect to the capillary network. Isolate the green central lacteal by toggling layers. Tissue and vessels are generated geometry.')}</p>
   ${source(39800235, t('미세혈관 3D 분석 · 8명', '3D microvasculature · 8 people'))}
   <h3>${t('수치와 움직임', 'Reading the motion')}</h3>
   <p>${t('금빛 점은 포도당이 상피에서 모세혈관으로 이동하는 방향을 보여줍니다. 밝기는 소장 전체의 흡수 속도에 따라 바뀝니다. 점의 수와 이동 속도로 융모 하나의 흡수량을 계산할 수 없습니다.', 'Gold dots show the direction from the epithelium toward blood. Brightness follows whole-intestine uptake. Dot count and speed cannot give the flux of one villus.')}</p>
   <p>${t('소장 흡수 속도는 잔량에 속도 상수를 곱한 순간값입니다. 신장 배설은 직전 1분 동안의 양입니다. 방광 농도는 그 시각에 배뇨하기 직전 값입니다.', 'Intestinal uptake is instantaneous mass times the rate constant. Renal excretion covers the preceding minute. Bladder glucose is sampled before any void at that minute.')}</p>
   ${source(32829466, t('포도당 수송체 종설', 'Intestinal glucose transport review'))}`;
  }
  function create(dialog, l, st, opt = {}) {
    const { t, at } = l;
    const host = dialog.querySelector('#w-absorption');
    const get = (k) => host.querySelector('#va-' + k);
    const control = (k) => host.querySelector('[data-va="' + k + '"]');
    const onPress = (k, x) => control(k).setAttribute('aria-pressed', String(x));
    const body = st.result.current,
      { start, n } = body;
    const a = A.trace(body);
    const first = a.rows[0]?.event.at ?? 0;
    const original = Math.min(first + 15, n);
    const restrict = (x) => Math.max(0, Math.min(n, Math.round(x)));
    let m = restrict(opt.minute ?? st.minute),
      from = original,
      factor = 1,
      arm = 'A',
      metric = 'uptake';
    let b = a,
      tab = 'response',
      running = false,
      timer = 0;
    const one = Number.isInteger(opt.meal) && a.rows[opt.meal] ? opt.meal : -1;
    const stage = S.VillusStage.create(host, t);
    const ctl = new AbortController();
    const on = (el, k, f) => el.addEventListener(k, f, { signal: ctl.signal });
    const time = (m) => at(start, m) + ' · +' + m + t('분', ' min');
    const both = () => [
      ['A', a],
      ['B', b],
    ];
    const optText = (v, label) => new Option(label, String(v));
    get('clock').max = n;
    get('from').max = n;
    get('meal').add(optText(-1, t('모든 식사', 'All meals')));
    for (const [i, row] of a.rows.entries()) {
      get('meal').add(optText(i, at(start, row.event.at) + ' · ' + num(row.available, 1) + ' g'));
    }
    get('meal').value = one;
    get('jump').add(optText('', t('사건으로 이동', 'Jump to event')));
    for (const e of body.events) get('jump').add(optText(e.at, at(start, e.at) + ' · ' + l.eventName(e.kind)));
    get('empty').hidden = !!a.rows.length;
    get('warn').textContent = body.events.some((e) => e.kind === 'meal' && e.amount > 160)
      ? t(
          '한 끼 탄수화물이 160 g을 넘습니다. 모형 실험 범위를 벗어납니다.',
          'A meal exceeds 160 g carbohydrate. This extrapolates beyond the model experiments.',
        )
      : '';
    if (get('warn').textContent) {
      const flag = document.createElement('span');
      flag.className = 'va-flag';
      flag.textContent = t('실험 범위 밖', 'Extrapolated');
      dialog.querySelector('#w-title').append(flag);
    }
    function valuesFor(x, key, idx) {
      if (idx < 0) return x.series[key];
      const r = x.rows[idx];
      if (key === 'systemic' || key === 'unassigned')
        return Float64Array.from(
          r.absorbed,
          (v) => v * (key === 'systemic' ? D.systemicFraction : 1 - D.systemicFraction),
        );
      if (key === 'uptake' || key === 'appearance')
        return Float64Array.from(
          r.intestine,
          (v, i) => v * x.coefficients[i] * (key === 'uptake' ? 1 : D.systemicFraction),
        );
      return r[key];
    }
    function fillTable(root, keys, idx) {
      if (!root.firstChild)
        root.innerHTML =
          `<div class="va-columns"><span>${t('모의값', 'Simulated')}</span><span>A</span><span>B</span><span>B − A</span></div>` +
          keys
            .map(
              (k) =>
                `<button class="va-columns" type="button" data-var="${k}"><span>${name(t, k)} <small>${unit(k)}</small></span><b></b><b></b><b></b></button>`,
            )
            .join('');
      for (const el of root.querySelectorAll('[data-var]')) {
        const k = el.dataset.var,
          d = places(k);
        el.setAttribute('aria-pressed', metric === k);
        const av = valuesFor(a, k, idx)[m],
          bv = valuesFor(b, k, idx)[m];
        const delta = Number.isFinite(av) && Number.isFinite(bv) ? bv - av : null;
        const cells = el.querySelectorAll('b');
        cells[0].textContent = num(av, d);
        cells[1].textContent = num(bv, d);
        cells[2].textContent = Number.isFinite(delta) ? diff(delta, d) : '—';
      }
    }
    function specimen() {
      const el = get('void'),
        r = a.renal;
      el.hidden = !r.samples.length;
      if (el.hidden) return;
      const sample = r.samples.find((v) => v.at >= m) ?? r.samples.at(-1);
      const x = sample.at;
      const concentration = (v) =>
        Number.isFinite(v) ? fixed(v, 2) + ' mg/dL · ' + fixed(v / 1000, 5) + '% w/v' : '—';
      const title =
        at(start, x) +
        ' · ' +
        (x === m
          ? t('지금 배뇨', 'Void now')
          : x > m
            ? t('다음 배뇨', 'Next void')
            : t('마지막 배뇨', 'Last void'));
      el.innerHTML =
        `<div class="va-row"><b>${title}</b>${button('void', t('검체 시각으로', 'Go to sample'), fixed(sample.ml, 1) + ' mL ' + icon('right', 14))}</div>` +
        both()
          .map(
            ([key, q]) =>
              `<div class="va-row"><b>${key}</b><span>${concentration(q.renal.voided[x] > 0 ? q.renal.concentration[x] : null)}</span></div>`,
          )
          .join('');
      control('void').dataset.at = x;
    }
    function refresh(quick = false) {
      get('clock').value = m;
      get('clock').setAttribute('aria-valuetext', time(m));
      get('when').textContent = time(m);
      host.dataset.arm = arm;
      host.dataset.minute = m;
      const selected = arm === 'A' ? a : b;
      stage.update(selected.series.uptake[m], arm, quick);
      if (tab === 'shape') return;
      const idx = tab === 'account' ? Number(get('meal').value) : -1;
      const d = places(metric);
      get('metric').value = metric;
      onPress('A', arm === 'A');
      onPress('B', arm === 'B');
      const values = both().map(([key, q]) => ({
        data: valuesFor(q, metric, idx),
        tint: armColors[key],
        name: key + (key === 'A' ? t(' 현재', ' Body') : t(' 실험', ' Probe')),
        dash: key !== arm,
      }));
      const va = values[0].data[m],
        vb = values[1].data[m];
      get('number').textContent = num(arm === 'A' ? va : vb, d);
      get('unit').textContent = unit(metric);
      get('delta').textContent =
        'B − A   ' + (Number.isFinite(va) && Number.isFinite(vb) ? diff(vb - va, d) : '—');
      get('chart').innerHTML = S.PathwayPanels.plot({
        tracks: factor === 1 ? [values[+(arm === 'B')]] : arm === 'A' ? values : values.reverse(),
        hi: n,
        tick: m,
        units: unit(metric),
        digits: d,
        markers: [from],
        aria: name(t, metric),
        id: 'uptake',
      });
      get('boundary').textContent = '+' + from + t('분', ' min');
      get('from').value = from;
      get('from').setAttribute('aria-valuetext', time(from));
      get('factor').value = Math.round(100 * factor);
      get('relative').textContent = Math.round(100 * factor) + '%';
      get('k').textContent =
        at(start, from) + ' · ' + num(D.uptakeRate, 3) + ' → ' + num(D.uptakeRate * factor, 4) + ' /min';
      if (idx >= 0) get('description').textContent = l.eventLine(a.rows[idx].event);
      else get('description').textContent = t('모든 식사의 합계', 'Totals from all meals');
      if (tab === 'response') {
        fillTable(get('data'), metrics, -1);
        specimen();
      } else fillTable(get('measures'), accounts, idx);
    }
    function select(key) {
      tab = key;
      for (const id of ['shape', 'response', 'account']) {
        onPress(id, key === id);
        get(id).hidden = key !== id;
      }
      get('sim').hidden = key === 'shape';
      get('empty').hidden = !!a.rows.length || key === 'shape';
      if (key !== 'shape') {
        const allowed = [...accounts, 'uptake', 'appearance'];
        for (const opt of get('metric').options)
          opt.hidden = opt.disabled = tab === 'account' && !allowed.includes(opt.value);
        if (key === 'account' && !allowed.includes(metric)) metric = 'intestine';
      }
      get('content').scrollTop = 0;
      refresh();
    }
    function playback(value) {
      clearTimeout(timer);
      running = value;
      const title = running ? t('시간 정지', 'Pause timeline') : t('시간 재생', 'Play timeline');
      const el = control('play');
      el.setAttribute('aria-label', title);
      el.title = title;
      el.innerHTML = icon(running ? 'pause' : 'play', 15);
      if (!running) return;
      if (m === n) m = 0;
      function step() {
        if (document.hidden || !dialog.open || m >= n) return playback(false);
        const next = Math.min(...[from, ...body.events.map((e) => e.at), n].filter((i) => i > m));
        m = Math.min(next, m + (n > 240 ? 2 : 1));
        refresh(true);
        timer = setTimeout(step, m === next ? 970 : 155);
      }
      step();
    }
    function scrub(value, quick = false) {
      playback(false);
      m = restrict(value);
      refresh(quick);
    }
    function change(x, y) {
      playback(false);
      from = x;
      factor = y;
      b = factor === 1 ? a : A.trace(body, from, factor);
      arm = factor === 1 ? 'A' : 'B';
      refresh(true);
    }
    function size(h, d) {
      get('height').value = h;
      get('depth').value = d;
      get('height-value').textContent = h + ' µm';
      get('depth-value').textContent = d + ' µm';
      stage.dimensions(h, d);
    }
    on(host, 'click', (e) => {
      const node = e.target.closest('[data-va]');
      const key = node?.dataset.va;
      const variable = e.target.closest('[data-var]')?.dataset.var;
      if (variable) {
        metric = variable;
        refresh();
      }
      if (['response', 'account', 'shape'].includes(key)) select(key);
      else if (key === 'A' || key === 'B') {
        arm = key;
        refresh();
      } else if (key === 'earlier' || key === 'later') scrub(m + (key === 'later' ? 5 : -5));
      else if (key === 'play') playback(!running);
      else if (key === 'void') scrub(Number(node.dataset.at));
      else if (key === 'reset') change(original, 1);
      else if (key === 'now') change(m, factor);
      else if (key === 'median') size(450, 130);
    });
    on(host, 'input', (e) => {
      const target = e.target;
      if (target === get('clock')) scrub(target.valueAsNumber, true);
      else if (target === get('from')) change(target.valueAsNumber, factor);
      else if (target === get('factor')) change(from, target.valueAsNumber / 100);
      else if (target === get('depth') || target === get('height'))
        size(get('height').valueAsNumber, get('depth').valueAsNumber);
    });
    on(host, 'change', (e) => {
      const target = e.target;
      if (target === get('jump') && target.value !== '') {
        scrub(Number(target.value));
        target.value = '';
      } else if (target === get('metric')) {
        metric = target.value;
        refresh();
      } else if (target === get('meal')) refresh();
    });
    function chart(e) {
      const svg = get('chart').querySelector('svg'),
        mat = svg?.getScreenCTM();
      if (!mat) return;
      const x = new DOMPoint(e.clientX, e.clientY).matrixTransform(mat.inverse()).x;
      scrub(((x - 52) * n) / 340, true);
    }
    on(get('chart'), 'pointerdown', (e) => {
      if (!e.target.closest('svg') || e.button !== 0) return;
      get('chart').setPointerCapture(e.pointerId);
      chart(e);
    });
    on(get('chart'), 'pointermove', (e) => {
      if (get('chart').hasPointerCapture(e.pointerId)) chart(e);
    });
    select(one < 0 ? 'response' : 'account');
    return {
      minute: () => m,
      meal: () => Number(get('meal').value),
      records: () => new Blob([A.records(a, b, from, factor)], { type: 'text/csv;charset=utf-8' }),
      dispose() {
        clearTimeout(timer);
        ctl.abort();
        stage.dispose();
      },
    };
  }
  S.AbsorptionLab = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
