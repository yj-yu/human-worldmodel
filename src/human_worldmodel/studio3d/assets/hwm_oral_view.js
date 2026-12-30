/* Read-only observer on a live, coupled day. The selected oral tracer,
 * camera and motion are independent of the day and its simulated clock.
 * See tools/evidence/ORAL_LABEL.md and docs/90-meal-tracer.md. */
(function (S) {
  'use strict';
  const M = S.OralMap,
    L = S.OralLabel,
    { btn, icon } = S.WorldView;
  const active = (st) => st.studyMode === 'oral';
  const button = (name, label, body, css) => btn('ol-' + name, label, body, css);
  const tool = (name, label, symbol) => button(name, label, icon(symbol, 16), 'wol-icon');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const tone = '#ffca70';
  const num = (x, d = 2, sign = false) => {
    if (!Number.isFinite(x)) return '—';
    const s = Math.abs(x).toFixed(d);
    if (!+s && x !== 0 && Math.abs(x) > 1e-9) return (x < 0 ? '−' : '') + '<' + (10 ** -d).toFixed(d);
    return (!+s ? '' : x < 0 ? '−' : sign ? '+' : '') + s;
  };
  const fmt = (x, d = 2, sign = false) =>
    num(x, d, sign)
      .replace(/^([^0-9.]*\d+\.\d*?)0+$/, '$1')
      .replace(/\.$/, '');
  const pct = (x) => (x == null ? '—' : fmt(100 * x, 1) + '%');
  const mg = (x, d = 3) => fmt(x, d) + ' mg';
  const title = (t, i, sample) => (i === 5 && sample ? t('배뇨 시료', 'Void sample') : t(...M.sites[i].name));
  const ratio = (x, y) => (y > 1e-10 ? clamp(x / y, 0, 1) : null);
  const frac = (x) => clamp(100 * (x || 0), 0, 100).toFixed(4) + '%';
  function markup(t) {
    const side = (i) =>
      button(
        'pick-' + i,
        t(...M.sites[i].name),
        '<span></span><strong></strong><small></small><i></i>',
        'wol-pin',
      );
    return `<section id="w-oral" aria-label="${t('식사 포도당 추적', 'Trace meal glucose')}" hidden>
      <div id="wol-top">
        <strong>${icon('glucose', 17)}<span>${t('식사 표식', 'Meal tracer')}</span></strong>
        <select id="wol-meal" aria-label="${t('표식할 식사', 'Meal to mark')}"></select>
        <div role="group" aria-label="${t('관찰 범위', 'View scale')}">
          ${button('full', t('전신', 'Body'))}${button('trunk', t('복부', 'Torso'))}${tool('focus', t('선택한 부위 확대', 'Inspect selected site'), 'lens')}
        </div>
        ${tool('motion', t('경로와 몸의 동작 재생 또는 정지', 'Play or pause routes and body motion'), 'play')}
        ${tool('close', t('기본 화면으로', 'Return to body'), 'close')}
      </div>
      <div id="wol-field">
        <canvas id="wol-traces" aria-hidden="true"></canvas>
        ${S.OralProbe.field(t)}
        <div id="wol-pins">${[0, 1, 2, 3, 4, 5].map(side).join('')}</div>
        <div id="wol-note"><span>${t('가상 표식', 'Virtual mark')}</span><span>${t('그 외', 'Other')}</span></div>
        <div id="wol-warning" hidden>${t('실험 범위 초과', 'Beyond study')}</div>
        <div id="wol-empty" hidden><p></p>${btn('digest-edit', t('식사 추가', 'Add a meal'))}</div>
      </div>
      ${S.OralProbe.dock(t)}
      <div id="wol-foot">
        <div class="wol-row">
          <select id="wol-site" aria-label="${t('관찰 지점', 'Tracking site')}"></select>
          <span id="wol-read"></span><b id="wol-unit"></b>
          <span id="wol-share"></span>
          ${button('detail', t('현재 장기 자세히 보기', 'Inspect this system'), icon('more', 15), 'wol-icon')}
        </div>
        <div id="wol-chart"><canvas id="wol-plot" aria-hidden="true"></canvas>
          <input id="wol-time" type="range" min="0" step="1" aria-label="${t('관찰 시각', 'Observation time')}">
        </div>
        <div class="wol-row">
          <time id="wol-now"></time>
          ${button('start', t('식사 시작', 'Meal start'))}
          ${button('peak', t('표식 최대', 'Peak mark'))}
          ${button('void', t('배뇨', 'Void'))}
          ${button('dye', t('표식과 해부색 전환', 'Toggle tracer colors'), icon('glucose', 14) + '<span>' + t('표식', 'Mark') + '</span>')}
        </div>
      </div>
    </section>`;
  }
  function panel(t) {
    const row = (k, ko, en) => `<div class="wol-row"><span>${t(ko, en)}</span><b id="wol-${k}"></b></div>`;
    const slider = (
      k,
      ko,
      en,
      min,
      max,
      step,
    ) => `<label class="wol-row" for="wol-${k}"><span>${t(ko, en)}</span><b id="wol-${k}Text"></b></label>
      <input id="wol-${k}" type="range" min="${min}" max="${max}" step="${step}">`;
    return `<header class="wol-row"><strong id="wol-head">${t('식사 표식', 'Meal tracer')}</strong>
      <time id="wol-clock"></time>${button('csv', t('시료와 표식 기록 저장', 'Export sample and tracer'), 'CSV')}</header>
      <p id="wol-missing" hidden></p>
      <div id="wol-results">
        <article>
          <div class="wol-row"><strong id="wol-target"></strong><span id="wol-fluid"></span></div>
          <div id="wol-specimen">
            <div id="wol-ring" aria-hidden="true"><b></b></div>
            <div><span>${t('선택한 식사 표식', 'Marked glucose')}</span><strong id="wol-marked"></strong><span id="wol-total"></span></div>
          </div>
          ${button('lumen', t('시료를 점으로 확대해 형성 시각 보기', 'Inspect origins in 3D'), icon('lens', 14) + t('시료 확대', 'Inspect sample'))}
          ${row('strength', '전체 요당 농도', 'Total urine glucose')}
          ${row('weight', '질량 / 부피', 'Mass / volume')}
          <div id="wol-stack" aria-hidden="true"><i></i><i></i></div>
          ${row('old', '시작할 때 있던 양', 'Opening inventory')}
          ${row('rest', '시작 후 형성 · 무표식', 'Formed later · unmarked')}
          <p>${t('표식 비율의 분모는 시료 속 포도당입니다. 개인의 식사 기원은 요당만으로 알 수 없습니다.', 'Shares use sample glucose as denominator. Urine glucose alone cannot identify a food source.')}</p>
        </article>
        <div id="wol-caution" hidden>${t('한 끼 탄수화물 160 g 초과. 혈당과 요당은 실험 범위 밖의 추정치입니다.', 'Over 160 g in one meal. Blood and urine glucose are extrapolations.')}</div>
        <div class="wol-block">
          <div class="wol-row"><strong>${t('같은 혈당에서', 'Same glucose curve')}</strong>${button('reset', t('교체량 초기화', 'Reset exchange'), icon('reset', 13))}</div>
          ${slider('rate', '추가 교체량', 'Extra exchange', 0, 5, 0.05)}
          <div class="wol-row"><span>${t('균일 혼합', 'Well mixed')}</span><b id="wol-mixed"></b></div>
          <div id="wol-range" aria-hidden="true"><i></i></div>
          <div class="wol-row"><span id="wol-lo"></span><span>${t('배분 가능 범위', 'Feasible allocation')}</span><span id="wol-hi"></span></div>
          <p>${t('같은 양을 더하고 빼면 총혈당은 같아도 표식은 희석됩니다. 범위는 혈액에서 섞이는 방식을 모를 때의 계산 한계입니다.', 'Equal input and loss dilute the mark at fixed glucose. The range relaxes mixing in blood. It is not a confidence interval.')}</p>
        </div>
        <div id="wol-portion" class="wol-block">
          <div class="wol-row"><strong>${t('먹은 구간 선택', 'Mark part of the meal')}</strong>${button('all', t('전체', 'All'))}</div>
          <div id="wol-bites" role="group" aria-label="${t('균등 시간 구간', 'Equal intervals')}"></div>
          <p id="wol-cut"></p>
          <details>
            <summary>${t('세부 구간 조절', 'Fine adjustment')}</summary>
            ${slider('from', '시작', 'From', 0, 99, 1)}
            ${slider('to', '끝', 'To', 1, 100, 1)}
          </details>
        </div>
        <div class="wol-block" id="wol-what">
          <strong>${t('한 끼 전체가 없었다면', 'Without this whole meal')}</strong>
          ${row('without', '식사 제외 시 요당', 'Sample without meal')}
          ${row('impact', '식사로 인한 차이', 'With minus without')}
          ${row('delta', '혈당 차이', 'Blood glucose change')}
          <p>${t('다른 조건은 유지하고 이 식사만 통째로 뺀 날을 다시 계산합니다. 이 차이는 표식량과 다를 수 있습니다.', 'The same day is simulated without the entire meal. Its effect may differ from the marked mass.')}</p>
        </div>
        <details id="wol-account">
          <summary>${t('표식의 이동과 계산 가정', 'Marked mass and assumptions')}</summary>
          ${row('absorbed', '소장 흡수 누적', 'Absorbed')}
          ${row('arrival', '전신 유입 누적', 'Systemic entry')}
          ${row('pool', '혈중에 남은 양', 'Circulating')}
          ${row('used', '소변 외 소실 누적', 'Other loss')}
          ${row('travel', '요관 이동 중', 'In transit')}
          ${row('held', '방광에 남은 양', 'Retained in bladder')}
          ${row('gone', '누적 배출', 'Voided to date')}
          <p>${t('소화 가능한 탄수화물 중 흡수된 양의 80%를 포도당으로 전신에 넣습니다. 혈중은 분포 공간 모형입니다. 콩팥 색은 요당 생성 비율, 요관은 이동 중인 양을 뜻합니다. 배뇨 시 3D 방광은 배뇨 직전이고 잔량은 직후입니다.', '80% of absorbed digestible carbohydrate enters a modeled glucose space. Renal color shows the marked share of excretion, ureters show the traveling stock. The bladder is drawn before voiding. Retention is measured after.')}</p>
          <p>${t('색은 각 부위에서 표식이 차지하는 비율입니다. 점은 이동 방향을 설명하며 개수나 속도는 측정값이 아닙니다. 임상용으로 쓸 수 없습니다.', 'Color shows the local share under assumed mixing. Dots illustrate direction. Counts and speeds are illustrative. No clinical use.')}</p>
        </details>
        ${S.WorldView.research(t, 'tracer')}
        ${S.WorldView.research(t, 'visits')}
        <div id="wol-links">${btn('hv-open',t('간소엽', 'Lobule'))}${btn('tu-open', t('재흡수', 'Reabsorption'))}${btn('vo-open', t('배뇨 과정', 'Voiding'))}${btn('rx-open', t('몸의 반응', 'Effects'))}</div>
      </div>`;
  }

  function context(canvas) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      k = Math.min(2, window.devicePixelRatio || 1);
    if (w <= 1 || h <= 1) return null;
    const width = Math.round(w * k),
      height = Math.round(h * k);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const g = canvas.getContext('2d');
    g.setTransform(width / w, 0, 0, height / h, 0, 0);
    g.clearRect(0, 0, w, h);
    return { w, h, g };
  }
  function create(host, st, actions, point, repaint) {
    const { t, at, eventLine } = st.l,
      root = host.querySelector('#w-oral'),
      board = host.querySelector('#w-oralBoard');
    board.innerHTML = panel(t);
    const ui = Object.fromEntries(
      [root, board].flatMap((e) =>
        Array.from(e.querySelectorAll('[id^=wol-]'), (el) => [el.id.slice(4), el]),
      ),
    );
    const tools = Object.fromEntries(
      [root, board].flatMap((e) =>
        Array.from(e.querySelectorAll('[data-w^=ol-]'), (el) => [el.dataset.w.slice(3), el]),
      ),
    );
    const pins = [...ui.pins.children],
      clock = (m) => at(run.start, m);
    const probe = S.OralProbe.create(ui, st, actions, context, mg);
    const prior = st.oral;
    let selected = prior?.selected ?? -1,
      index = prior?.index ?? 2,
      focus = prior?.focus ?? 0,
      level = focus,
      r = prior?.r ?? 0;
    let from = prior?.from ?? 0,
      to = prior?.to ?? 1,
      natural = prior?.natural ?? false;
    let original = prior?.original ?? false,
      phase = prior?.phase ?? 16,
      routePhase = prior?.routePhase ?? 0;
    let run = null,
      meals = [],
      audit = null,
      book = null,
      view = null,
      scene = null,
      track = null,
      pose = null,
      poseStamp = '';
    let head = 0,
      foot = 0,
      step = 0,
      disposed = false,
      stamp = '',
      size = '',
      error = '',
      bites = 0,
      plotKey = '';
    const centerY = (h) => (h + head - foot) / 2;
    const anchor = (i) => point(S.BodyResponseMesh.sites[M.sites[i].area][1], pose);
    const write = (el, value) => {
      if (el.textContent !== value) el.textContent = value;
    };
    const pressed = (el, value) => el.setAttribute('aria-pressed', String(value));
    const state = () => ({ selected, index, focus, r, from, to, natural, original, phase, routePhase });
    function bladder() {
      const d = st.result.current;
      const event = d.samples.find((e) => e.at === st.minute);
      return event ? event.ml + event.remaining : d.data.bladder[st.minute];
    }
    function reload() {
      const old = meals[selected];
      run = st.result.current;
      meals = run.events.filter((e) => e.kind === 'meal');
      if (old) {
        const match = meals.findIndex((e) => JSON.stringify(e) === JSON.stringify(old));
        selected = match;
        if (match < 0) {
          from = 0;
          to = 1;
        }
      }
      if (!meals[selected]) {
        selected = 0;
        for (let i = 1; i < meals.length; i++)
          if (meals[i].at <= st.minute && meals[i].at >= meals[selected].at) selected = i;
      }
      ui.meal.replaceChildren(...meals.map((e, i) => new Option(clock(e.at) + ' · ' + eventLine(e), i)));
      ui.meal.disabled = !meals.length;
      ui.site.replaceChildren(...M.sites.map((s, i) => new Option(t(...s.name), i)));
      ui.time.max = run.n;
      audit = run.person.renal && meals.length ? S.TractView.metabolism(run) : null;
      book = view = null;
      poseStamp = '';
      build();
    }
    function build() {
      stamp = plotKey = '';
      view = null;
      error = !run.person.renal
        ? t(
            '연동된 콩팥 모형을 사용하는 일정에서만 추적할 수 있습니다.',
            'Tracing requires a day with the coupled renal model.',
          )
        : meals.length
          ? ''
          : t(
              '추적할 식사가 없습니다. 식사를 추가하면 같은 하루에서 추적할 수 있습니다.',
              'Add a meal to track its glucose on this day.',
            );
      if (error) {
        book = null;
        bites = 0;
        return;
      }
      const meal = meals[selected];
      ui.meal.value = String(selected);
      ui.meal.title = ui.meal.selectedOptions[0].textContent;
      const timed = !!meal.duration && !meal.drinkRate;
      if (!timed) {
        from = 0;
        to = 1;
      }
      ui.portion.hidden = !timed;
      const piece = meal.items?.length === 1 ? meal.items[0] : null;
      const n = piece ? piece.grams / S.Foods.record(piece.id).grams : 0;
      const split = timed ? (Number.isInteger(n) && n >= 2 && n <= 12 ? n : Math.min(6, meal.duration)) : 0;
      if (split !== bites) {
        bites = split;
        ui.bites.style.setProperty('--count', Math.min(6, bites));
        ui.bites.innerHTML = Array.from({ length: bites }, (_, j) =>
          button('piece-' + j, t('구간 ', 'Interval ') + (j + 1) + ' / ' + bites, String(j + 1)),
        ).join('');
      }
      const old = book?.source;
      const source =
        old && old.index === selected && old.from === from && old.to === to
          ? old
          : L.source(run, selected, { from, to, audit });
      const without = old?.meal === meal ? book.without : L.omit(source);
      book = M.build(source, audit, r, without);
    }
    function portion() {
      const m = meals[selected];
      if (!m.duration || m.drinkRate) return;
      for (let i = 0; i < bites; i++)
        pressed(ui.bites.children[i], from === i / bites && to === (i + 1) / bites);
      pressed(tools.all, from === 0 && to === 1);
      ui.from.max = Math.ceil(to * 100 - 1e-8) - 1;
      ui.to.min = Math.floor(from * 100 + 1e-8) + 1;
      ui.from.value = Math.floor(from * 100 + 1e-8);
      ui.to.value = Math.ceil(to * 100 - 1e-8);
      write(ui.fromText, pct(from));
      write(ui.toText, pct(to));
      const minutes = fmt(from * m.duration, 2) + '–' + fmt(to * m.duration, 2) + t('분', ' min');
      const g = fmt(book.source.part.available, 2) + ' g';
      write(
        ui.cut,
        minutes +
          ' · ' +
          t('소화 가능 탄수화물 ', 'digestible carbs ') +
          g +
          ' · ' +
          t('일정한 속도 가정', 'uniform intake'),
      );
    }
    function sample() {
      const { record: f, difference: d } = view;
      const m = st.minute,
        v = book.v,
        a = book.source.part;
      write(ui.clock, clock(m));
      write(ui.target, f.scheduled ? t('배뇨 시료', 'Void sample') : t('현재 방광', 'Bladder now'));
      write(ui.fluid, fmt(f.sample.ml, 1) + ' mL');
      const amount = f.tagged.mg,
        rem = Math.max(0, f.sample.mg - f.opening - amount);
      ui.ring.style.setProperty('--portion', frac(f.fraction));
      write(ui.ring.firstChild, pct(f.fraction));
      write(ui.marked, mg(amount));
      write(ui.total, t('전체 ', 'Total ') + mg(f.sample.mg));
      write(ui.strength, f.sample.mgDl === null ? '—' : fmt(f.sample.mgDl, 3) + ' mg/dL');
      write(ui.weight, f.sample.pct === null ? '—' : fmt(f.sample.pct, 6) + '% w/v');
      write(ui.old, mg(f.opening));
      write(ui.rest, mg(rem));
      ui.stack.children[0].style.width = frac(f.fraction);
      ui.stack.children[1].style.width = frac(ratio(f.opening, f.sample.mg));
      ui.stack.style.opacity = f.sample.mg > 0 ? '1' : '0';
      ui.rate.value = r;
      write(ui.rateText, fmt(r, 2) + ' mg/kg/min');
      tools.reset.disabled = r === 0;
      write(ui.mixed, mg(amount));
      write(ui.lo, mg(f.low));
      write(ui.hi, mg(f.high));
      ui.range.firstChild.style.left = frac(ratio(amount - f.low, f.high - f.low));
      ui.range.style.opacity = f.high - f.low < 1e-8 ? '.35' : '1';
      write(ui.without, mg(d.withoutMeal.mg));
      write(ui.impact, fmt(d.mg, 3, true) + ' mg');
      write(ui.delta, fmt(d.glucose, 2, true) + ' mg/dL');
      write(ui.absorbed, fmt(a.absorbed[m], 4) + ' g');
      write(ui.arrival, mg(a.absorbed[m] * S.Dynamics.systemicFraction * 1000));
      write(ui.pool, mg(v.blood[m]));
      write(ui.used, mg(v.other[m]));
      write(ui.travel, mg(v.inFlight[m]));
      write(ui.held, mg(v.stored[m]));
      write(ui.gone, mg(v.voided[m]));
      ui.warning.hidden = ui.caution.hidden = !S.TractView.beyondMeals(run, m);
      portion();
    }
    function update() {
      const m = st.minute;
      ui.empty.hidden = ui.missing.hidden = !!book;
      ui.results.hidden = ui.foot.hidden = ui.note.hidden = !book;
      tools.csv.disabled = !book;
      tools.focus.disabled = !book;
      write(ui.head, t('식사 표식', 'Meal tracer'));
      write(ui.clock, clock(m));
      for (const [j, key] of ['full', 'trunk', 'focus'].entries()) pressed(tools[key], j === focus);
      pressed(tools.motion, st.motion);
      pressed(tools.dye, !natural);
      const k = st.motion ? 'pause' : 'play';
      if (tools.motion.dataset.icon !== k) {
        tools.motion.dataset.icon = k;
        tools.motion.innerHTML = icon(k, 16);
      }
      if (!book) {
        probe.update(false);
        write(ui.missing, error);
        write(ui.empty.firstChild, error);
        ui.empty.lastChild.hidden = !run.person.renal;
        ui.warning.hidden = true;
        return;
      }
      view = M.read(book, m);
      const { record, row } = view;
      sample();
      for (const [i, pin] of pins.entries()) {
        const { tag, total, fraction } = row[i],
          name = title(t, i, record.scheduled),
          label = fmt(tag, 3) + ' ' + M.sites[i].unit;
        pressed(pin, i === index);
        write(pin.children[0], name);
        write(pin.children[1], label);
        write(pin.children[2], pct(fraction));
        pin.style.setProperty('--share', frac(fraction));
        pin.dataset.empty = String(total < 1e-10);
        const full =
          name + ' · ' + label + ' / ' + fmt(total, 3) + ' ' + M.sites[i].unit + ' · ' + pct(fraction);
        pin.title = full;
        pin.setAttribute('aria-label', full);
      }
      const where = M.sites[index],
        current = row[index];
      write(ui.site.options[5], title(t, 5, record.scheduled));
      ui.site.value = index;
      const d = index < 3 ? 2 : 3;
      write(ui.read, fmt(current.tag, d));
      write(ui.unit, ' / ' + fmt(current.total, d) + ' ' + where.unit);
      write(ui.share, pct(current.fraction));
      ui.time.value = m;
      ui.time.setAttribute('aria-valuetext', clock(m) + ' · ' + pins[index].title);
      write(ui.now, clock(m));
      const next = book.voids.find((x) => x > m) ?? book.voids[0];
      tools.void.hidden = next == null;
      write(tools.void, t('배뇨', 'Void') + (next == null ? '' : ' ' + clock(next)));
      tools.peak.disabled = book.series[index].first == null;
      const probing = index === 5 && focus === 2 && !natural;
      probe.update(probing, book, record);
      pressed(tools.lumen, probing);
      ui.foot.hidden = probing;
      ui.note.hidden = natural || probing;
      root.dataset.natural = String(natural);
      root.dataset.zoom = String(focus);
      plotKey = '';
    }

    function plot() {
      const key = [ui.plot.clientWidth, ui.plot.clientHeight, devicePixelRatio].join('/');
      if (key === plotKey) return;
      plotKey = key;
      const ctx = context(ui.plot);
      if (!ctx) return;
      const { g, w, h } = ctx,
        i = index,
        m = st.minute;
      const high = book.series[i].high || 1;
      const X = (j) => 2 + ((w - 4) * j) / run.n,
        Y = (y) => h - 3 - ((h - 10) * y) / high;
      const band = (a, b, c) => {
        g.fillStyle = c;
        g.fillRect(a, 0, b - a, h);
      };
      g.lineJoin = g.lineCap = 'round';
      const meal = meals[selected];
      band(X(meal.at + from * (meal.duration || 1)), X(meal.at + to * (meal.duration || 1)), '#fbc97416');
      g.fillStyle = '#c5edff18';
      for (const j of [0.25, 0.5, 0.75]) g.fillRect(0, Y(high * j), w, 1);
      const area = (k, rgb, color) => {
        const gradient = g.createLinearGradient(0, 2, 0, h);
        gradient.addColorStop(0, rgb + '69');
        gradient.addColorStop(1, rgb + '13');
        g.beginPath();
        for (let j = 0; j <= run.n; j++) {
          const l = X(j),
            v = Y(book.days[j][i][k]);
          if (!j) g.moveTo(l, v);
          else g.lineTo(l, v);
        }
        g.strokeStyle = color;
        g.lineWidth = k === 'tag' ? 1.85 : 1.4;
        g.stroke();
        g.lineTo(w - 2, h);
        g.lineTo(2, h);
        g.closePath();
        g.fillStyle = gradient;
        g.fill();
      };
      area('total', '#5386bf', '#89c8ee');
      area('tag', '#ffb043', tone);
      if (w > 215 && h >= 35) {
        g.font = '11px system-ui, sans-serif';
        g.textBaseline = 'top';
        g.lineWidth = 2.6;
        g.fillStyle = '#cbdeed';
        g.strokeStyle = '#0b2037de';
        for (const j of [0, run.n]) {
          const label = clock(j),
            x = j ? w - g.measureText(label).width - 4 : 4;
          if (Math.abs(X(m) - (x + 14)) > 27) {
            g.strokeText(label, x, 1);
            g.fillText(label, x, 1);
          }
        }
      }
      for (const j of book.voids) {
        const x = X(j);
        g.fillStyle = '#79ddcf';
        g.fillRect(x - 1, 0, 2, 4);
      }
      const x = X(m);
      g.strokeStyle = '#fff9ec';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
      for (const k of ['total', 'tag']) {
        g.beginPath();
        g.arc(x, Y(view.row[i][k]), 3.4, 0, 2 * Math.PI);
        g.fillStyle = k === 'tag' ? tone : '#9bd8ff';
        g.fill();
        g.lineWidth = 1.45;
        g.strokeStyle = '#0d1e2a';
        g.stroke();
      }
    }
    function fit() {
      st.view = {
        ...S.Body.initialView(),
        yaw:
          focus === 2 && index === 3
            ? Math.PI + 0.12
            : focus === 1 && index >= 3
              ? 0.26
              : focus > 0
                ? -0.23
                : track?.group.riding
                  ? -1.1
                  : track?.group.running
                    ? -0.65
                    : -0.14,
        pitch: focus === 1 ? 0.04 : -0.02,
      };
      st.pan = false;
      st.part = null;
      st.focus = -1;
    }
    function stop() {
      cancelAnimationFrame(step);
      step = 0;
    }
    function glide(next) {
      stop();
      const v = st.view,
        previous = level;
      focus = next;
      stamp = '';
      fit();
      const goal = st.view;
      if (!book || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        level = next;
        return;
      }
      const delta = Math.atan2(Math.sin(goal.yaw - v.yaw), Math.cos(goal.yaw - v.yaw));
      st.view = v;
      const start = performance.now();
      const animate = (now) => {
        step = 0;
        if (!active(st) || disposed) return;
        const q = clamp((now - start) / 540, 0, 1),
          u = q * q * (3 - 2 * q);
        level = previous * (1 - u) + next * u;
        st.view = {
          x: v.x * (1 - u),
          y: v.y * (1 - u),
          zoom: v.zoom * (1 - u) + u,
          yaw: v.yaw + delta * u,
          pitch: v.pitch * (1 - u) + goal.pitch * u,
        };
        repaint();
        if (q < 1) step = requestAnimationFrame(animate);
      };
      step = requestAnimationFrame(animate);
    }
    function camera(w, h) {
      const v = st.view,
        site = M.sites[index];
      const center0 = [0, track?.group.riding ? 0.83 : 0.865, 0];
      const trunk = pose ? S.ReachRig.point(pose.bones.subarray(0, 8), [0, 1.085, 0]) : [0, 1.085, 0];
      const organ = anchor(index);
      const a = Math.min(1, level),
        b = Math.max(0, level - 1);
      const center = center0.map((p, i) => (1 - a) * p + (a - b) * trunk[i] + b * organ[i]);
      const height = Math.max(40, h - head - foot - 4);
      const width = track?.group.riding ? 1.67 : track?.group.running ? 1.15 : 0.79;
      const whole = Math.min(Math.max(10, w - 12) / width, height / 1.81);
      const zoom = Math.min(Math.max(40, w - 14) / 0.54, height / 0.68);
      const span =
        index === 5
          ? Math.max(0.117, Math.max(...S.BodyTract.shape(bladder()).size) * 0.00133)
          : S.BodyResponseMesh.sites[site.area][2];
      const close = Math.min(Math.max(40, w - 24), height) / span;
      const scale = v.zoom * whole ** (1 - a) * zoom ** (a - b) * close ** b;
      const basis = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = basis.project(center);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function annotate(projection) {
      if (!active(st)) return;
      const ctx = context(ui.traces);
      const hidden =
        !book || !st.labels || focus === 2 || st.view.zoom > 1.65 || !ctx || ctx.h < 191 || ctx.w < 336;
      ui.pins.hidden = hidden;
      if (!ctx || !book) return;
      const { g, w, h } = ctx;
      if (!natural) M.draw(g, projection, book.v, st.minute, index, level, pose, routePhase, head);
      if (!ui.history.hidden) probe.paint(g, projection, pose, head, level);
      else plot();
      if (hidden) return;
      // Keep callouts outside the moving silhouette. Sort vertically by
      // anatomy within each side, with gutters for the legend and warning.
      for (const [n, i] of [2, 0, 1, 3, 4, 5].entries()) {
        const pin = pins[i],
          right = n >= 3,
          j = n % 3;
        const [x, y0] = projection.project(anchor(i)),
          y = y0 - head;
        const ph = pin.offsetHeight,
          pw = pin.offsetWidth;
        const top = 3 + ((h - ph - 32) * j) / 2;
        pin.style.top = 'calc(' + 50 * j + '% + ' + (3 - ((ph + 32) * j) / 2) + 'px)';
        pin.style.left = right ? 'auto' : '5px';
        pin.style.right = right ? '5px' : 'auto';
        if (x < 0 || x > w || y < 0 || y > h) continue;
        const start = right ? w - pw - 5 : pw + 5,
          end = top + ph / 2;
        const point = right ? Math.max(x, start - 26) : Math.min(x, start + 26);
        const color = view.row[i].fraction > 0 && !natural ? tone : '#83c4e9';
        g.globalAlpha = i === index ? 0.97 : 0.49;
        g.lineWidth = i === index ? 1.35 : 1;
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(start, end);
        g.lineTo(point, end);
        g.lineTo(x, y);
        g.stroke();
        if (i === index) {
          g.beginPath();
          g.arc(x, y, 7.5, 0, 2 * Math.PI);
          g.stroke();
        }
        g.beginPath();
        g.arc(x, y, i === index ? 3.2 : 2.2, 0, 2 * Math.PI);
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = 1;
      }
    }
    function choose(i, zoom = false) {
      if (!M.sites[i]) return;
      const old = index;
      index = i;
      if (zoom || focus === 2) glide(2);
      else if (focus === 1 && old >= 3 !== i >= 3) glide(1);
    }
    function save() {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([L.csv(book.v, st.minute)], { type: 'text/csv;charset=utf-8' }),
      );
      link.download = 'meal-tracer-' + (selected + 1) + '-' + st.minute + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    function command(k) {
      if (!active(st)) return false;
      if (k === 'home') k = 'ol-full';
      if (k === 'motion') k = 'ol-motion';
      if (!k.startsWith('ol-')) return false;
      k = k.slice(3);
      if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (focus || st.view.zoom !== 1) glide(0);
        else actions.command('preset-state');
      } else if (k === 'full') glide(0);
      else if (k === 'trunk') glide(1);
      else if (k === 'motion') st.motion = !st.motion;
      else if (!book) return false;
      else if (k === 'lumen') {
        if (focus === 2 && index === 5 && !natural) glide(0);
        else {
          natural = false;
          index = 5;
          glide(2);
        }
      } else if (k === 'source-full') glide(0);
      else if (probe.command(k)) return true;
      else if (k === 'dye') natural = !natural;
      else if (k === 'focus') glide(focus === 2 ? 0 : 2);
      else if (k.startsWith('pick-')) {
        const i = Number(k.slice(5));
        choose(i, index === i);
      } else if (k === 'reset') {
        r = 0;
        build();
      } else if (k === 'all') {
        from = 0;
        to = 1;
        build();
      } else if (k.startsWith('piece-')) {
        const j = Number(k.slice(6));
        if (!Number.isInteger(j) || j < 0 || j >= bites) return false;
        from = j / bites;
        to = (j + 1) / bites;
        build();
      } else if (k === 'peak') actions.setTime(book.series[index].peak);
      else if (k === 'start') actions.setTime(meals[selected].at);
      else if (k === 'void' && book.voids.length) {
        choose(5);
        actions.setTime(book.voids.find((x) => x > st.minute) ?? book.voids[0]);
      } else if (k === 'detail') actions.command(M.sites[index].detail);
      else if (k === 'csv') save();
      else return false;
      return true;
    }
    function slider(el) {
      if (!active(st) || !book) return false;
      if (el === ui.time) {
        actions.play(false);
        actions.setTime(el.valueAsNumber);
      } else if (el === ui.bin) probe.select(el.valueAsNumber);
      else if (el === ui.site) choose(Number(el.value));
      else if (el === ui.meal) {
        const j = Number(el.value);
        if (!meals[j]) return false;
        selected = j;
        from = 0;
        to = 1;
        build();
      } else if (el === ui.rate) {
        r = el.valueAsNumber;
        build();
      } else if (el === ui.from || el === ui.to) {
        if (el === ui.from) from = el.valueAsNumber / 100;
        else to = el.valueAsNumber / 100;
        build();
      } else return false;
      return true;
    }
    function tick() {
      const on = active(st);
      root.hidden = board.hidden = !on;
      if (!on) return;
      if (run !== st.result.current) reload();
      const key = [st.minute, index, selected, focus, natural, st.motion, r, from, to].join('/');
      if (stamp !== key) {
        update();
        stamp = key;
      }
      track = S.WorldStride.sample(run, st.minute);
      const joint = [phase, st.minute, track?.speed, track?.cadence].join('/');
      if (poseStamp !== joint) {
        pose = track ? S.ReachRig.walk(S.WorldStride.makePose(track, phase)) : null;
        poseStamp = joint;
      }
      st.oral = { ...state(), cursor: probe.cursor() };
      scene = M.options(view?.row, index, level, pose, natural);
      head = ui.field.offsetTop;
      foot = root.clientHeight - head - ui.field.clientHeight;
      size = [root.clientWidth, root.clientHeight, head, foot];
    }
    function advance(dt) {
      const data = run.data,
        m = st.minute;
      st.beat = (st.beat + (dt * data.hr[m]) / 60) % 1;
      st.breath = (st.breath + (dt * data.breaths[m]) / 60) % 1;
      if (track) phase = S.WorldStride.advance(phase, track, dt * 0.62);
      routePhase = (routePhase + dt * 0.36) % 1;
      return false;
    }
    function open(fromGait) {
      actions.play(false);
      original = st.motion;
      st.motion = false;
      st.studyMode = 'oral';
      st.labels = true;
      st.tall = false;
      index = st.result.current.samples.some((e) => e.at === st.minute) ? 5 : 2;
      selected = -1;
      meals = [];
      from = 0;
      to = 1;
      focus = level = r = routePhase = 0;
      natural = false;
      phase = fromGait ?? 16;
      run = null;
      track = S.WorldStride.sample(st.result.current, st.minute);
      fit();
    }
    function close() {
      stop();
      root.hidden = board.hidden = true;
      st.motion = original;
      st.oral = null;
      probe.update(false);
      scene = book = run = view = audit = null;
      meals = [];
    }
    return {
      open,
      locate: probe.locate,
      close,
      tick,
      advance,
      annotate,
      command,
      slider,
      camera,
      centerY,
      bladder,
      fit: () => glide(0),
      centerX: (w) => w / 2,
      center: () => anchor(index),
      bodyAt: () => false,
      dual: () => false,
      options: () => (active(st) ? scene || {} : {}),
      pick: (p) => {
        if (!book) return;
        const i = M.sites.findIndex((s) => s.area === S.BodyResponseMesh.code(p));
        if (i >= 0) choose(i, index === i);
      },
      info: () =>
        active(st)
          ? {
              ...state(),
              minute: st.minute,
              level,
              site: M.sites[index].id,
              size,
              motion: st.motion,
              meals: meals.length,
              error,
              sample: view?.record.sample,
              marked: view?.record.tagged,
              fraction: view?.record.fraction,
              low: view?.record.low,
              high: view?.record.high,
              difference: view?.difference.mg,
              signals: view?.row,
              probe: probe.info(),
              track: !!track,
              bites,
            }
          : null,
      dispose: () => {
        disposed = true;
        stop();
      },
    };
  }
  S.OralView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
