/* Choose real quantities in a private draft, then inspect individual
 * forecasts or compare two of them in the normal apartment player. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeComposer,
    F = S.HomeComposerView,
    G = S.HomeSweep;
  function markup(t) {
    const button = (id, ko, en, icon) =>
      `<button type="button" data-xs="${id}">${S.WorldView.icon(icon, 16)}<span>${t(ko, en)}</span></button>`;
    const axis = (id, ko, en) => `<div class="hxs-axis">
      <label for="hxs-${id}">${t(ko, en)}</label>
      <select id="hxs-${id}"></select>
      <select id="hxs-${id}step" aria-label="${t(ko + ' 간격', en + ' step')}"></select>
    </div>`;
    const side = (id) => `<div id="hxs-${id}" class="hxs-side">
        <div><b class="hc-${id.toLowerCase()}">${id}</b><span></span></div>
        <strong></strong><small></small>
      </div>`;
    return `<section id="hxs-study" aria-label="${t('변화 지도', 'Explore variations')}">
      <div class="hxs-head">${button('back', '편집', 'Edit', 'left')}
        <b>${t('변화 지도', 'Explore variations')}</b>
        <output id="hxs-count"></output>${button('csv', 'CSV', 'CSV', 'data')}
      </div>
      <div id="hxs-plan"></div>
      <div class="hxs-filters">
        ${axis('x', '가로', 'Across')}${axis('y', '세로', 'Down')}
        <label class="hxs-pick">${t('지표', 'Measure')}
          <select id="hxs-metric">${C.metrics.map(([id, ko, en]) => `<option value="${id}">${t(ko, en)}</option>`).join('')}</select>
        </label>
        <label class="hxs-pick">${t('기준', 'When')}
          <select id="hxs-mode">
            <option value="clock">${t('같은 경과 시간', 'Same elapsed minute')}</option>
            <option value="peak">${t('각 계획 최고치', 'Each peak')}</option>
            <option value="sample">${t('마지막 배뇨 시점', 'Last void')}</option>
            <option value="end">${t('각 계획 종료 시점', 'Each end')}</option>
          </select>
        </label>
      </div>
      <div id="hxs-status" role="status"></div>
      <div id="hxs-results" hidden>
        <label id="hxs-time" hidden><span></span><input id="hxs-seek" type="range" min="0" step="1"></label>
        <div class="hxs-board">
          <div class="hxs-left">
            <div id="hxs-guide"><span></span><b></b></div>
            <div id="hxs-table"></div>
            <div id="hxs-scale"><span></span><i></i><span></span></div>
            <div id="hxs-tip"></div>
          </div>
          <div class="hxs-right">
            <div class="hxs-pair">${side('A')}${side('B')}</div>
            <div id="hxs-gap"></div>
            <svg viewBox="0 0 330 90" id="hxs-lines" preserveAspectRatio="none" aria-hidden="true">
              <path stroke="#b7dceb2c" d="M5 10H325M5 45H325M5 80H325"/>
              <g></g>
              <circle r="3.6" fill="#ffda9f"/><circle r="3.6" fill="#91ffe0"/>
            </svg>
            <div id="hxs-bound"><span>0</span><span></span><span></span></div>
            <div id="hxs-card" aria-live="polite"></div>
          </div>
        </div>
        <div id="hxs-caution"></div>
        <div class="hxs-actions">${button('compare', '나란히 보기', 'Side by side', 'pair')}${button('apply', '선택한 문장 쓰기', 'Use selection', 'check')}</div>
      </div>
    </section>`;
  }
  function open(
    host,
    { l: { t, at }, original, project, largeMeal, errorText, compare, apply, save, initial, leave },
  ) {
    const sheet = host.closest('#hm-sheet');
    const scroll = sheet.scrollTop;
    host.dataset.sweep = 'true';
    host.insertAdjacentHTML('beforeend', markup(t));
    const panel = host.lastElementChild;
    const query = (k) => panel.querySelector(k);
    const el = (k) => query('#hxs-' + k);
    const btn = (k) => query('[data-xs="' + k + '"]');
    const slots = C.slots(original.text);
    const unit = (i) => (i < 0 ? '' : t(...C.ranges[slots[i].kind].slice(3)));
    const min = (m) => '+' + m + t('분', ' min');

    let closed = false,
      sequence = 0,
      grid,
      pick,
      ready = false,
      minute = original.samples.at(-1)?.at - original.start.at;
    if (!Number.isFinite(minute)) minute = original.length;
    let pending = false;
    const choice = (k) => Number(el(k).value);
    const isSample = !!original.samples.at(-1)?.ml;
    el('metric').value = isSample && initial === 'glucose' ? 'urinePct' : initial;
    el('mode').value = isSample ? 'sample' : 'peak';
    sheet.scrollTop = 0;
    btn('back').focus({ preventScroll: true });
    function dispose() {
      if (closed) return;
      closed = true;
      sequence++;
      panel.remove();
      delete host.dataset.sweep;
      sheet.scrollTop = scroll;
    }
    function exit() {
      dispose();
      leave();
    }
    function step(axis) {
      const slot = slots[choice(axis)];
      const box = el(axis + 'step');
      box.replaceChildren();
      box.hidden = !slot;
      if (!slot) return;
      for (const d of G.steps[slot.kind]) box.add(new Option('± ' + d + ' ' + unit(choice(axis)), d));
      box.value = String(G.spacing(slot));
    }
    for (const id of ['x', 'y']) {
      const list = el(id);
      if (id === 'y' && slots.length === 1) list.disabled = true;
      if (id === 'y') list.add(new Option(t('선택 안 함', 'None'), '-1'));
      for (const [i, s] of slots.entries()) {
        list.add(new Option(i + 1 + ' · ' + s.raw, i));
      }
      list.value = id === 'x' ? '0' : slots.length > 1 ? '1' : '-1';
      step(id);
      list.addEventListener('change', () => {
        const other = id === 'x' ? 'y' : 'x';
        if (choice(id) === choice(other)) {
          el(other).value = String(id === 'x' ? grid.x : grid.y >= 0 ? grid.y : (grid.x + 1) % slots.length);
          step(other);
        }
        step(id);
        run();
      });
      el(id + 'step').addEventListener('change', run);
    }
    const read = (cell) => G.read(cell, el('metric').value, el('mode').value, minute);
    function units() {
      const [key, ko, en, standard, precision] = C.metrics.find(([key]) => key === el('metric').value);
      const scale = key === 'urinePct' ? 1000 : 1;
      const digits = scale === 1 ? precision : 2;
      const unit = scale === 1 ? standard : 'mg/dL';
      return {
        key,
        name: t(ko, en),
        unit,
        digits,
        fmt: (v) => (v == null ? '—' : F.fmt(v * scale, digits)),
        scale,
      };
    }
    function coords(c) {
      return c.u + ' ' + unit(grid.x) + (grid.y >= 0 ? ' · ' + c.v + ' ' + unit(grid.y) : '');
    }
    function reason(cell) {
      switch (read(cell).reason) {
        case 'invalid':
          return errorText(new RangeError(cell.error));
        case 'noSample':
          return t('배출된 검체 없음', 'No collected void');
        case 'ended':
          return t('계획 종료 ', 'Ended ') + min(cell.run.length);
        case 'empty':
          return t('빈 방광', 'Empty bladder');
        default:
          return '';
      }
    }
    function stamp(cell, n) {
      return at(cell.run.clock, n) + ' · ' + min(n);
    }
    function markSentence(cell) {
      const box = el('plan');
      box.replaceChildren();
      let pos = 0;
      for (const [i, s] of C.slots(cell.text).entries()) {
        if (i !== grid.x && i !== grid.y) continue;
        const mark = document.createElement('mark');
        mark.textContent = s.raw;
        box.append(cell.text.slice(pos, s.start), mark);
        pos = s.end;
      }
      box.append(cell.text.slice(pos));
      box.title = cell.text;
    }
    function table() {
      const box = el('table');
      box.replaceChildren();
      const { X, Y, x, y } = grid;
      box.style.gridTemplateColumns = 'auto repeat(' + X.length + ',minmax(0,1fr))';
      function label(text) {
        const s = document.createElement('span');
        s.textContent = text;
        box.append(s);
      }
      label(unit(x) + ' →');
      for (const v of X) label(v);
      for (const [j, v] of Y.entries()) {
        label(y < 0 ? '' : v);
        for (let i = 0; i < X.length; i++) {
          const cell = grid.cells[j * X.length + i];
          const b = document.createElement('button');
          b.type = 'button';
          b.dataset.cell = cell.id;
          b.dataset.original = String(cell === grid.origin);
          box.append(b);
        }
      }
      el('guide').firstElementChild.textContent =
        t('가로 ', 'Across ') + unit(x) + (y >= 0 ? t(' · 세로 ', ' · Down ') + unit(y) : '');
    }
    function plot() {
      if (!ready) return;
      const { name, unit, digits, fmt } = units();
      el('guide').lastElementChild.textContent = name + ' · ' + unit;
      const clock = el('mode').value === 'clock';
      el('time').hidden = !clock;
      el('time').firstElementChild.textContent = min(minute);
      el('seek').setAttribute('aria-valuetext', min(minute));
      const values = grid.cells.map((q) => read(q).value).filter(Number.isFinite);
      const lo = values.length ? Math.min(...values) : null,
        hi = values.length ? Math.max(...values) : null;
      // Don't invent a dramatic gradient between equal rounded labels.
      const constant = fmt(lo) === fmt(hi);
      el('scale').firstElementChild.textContent = fmt(lo);
      el('scale').lastElementChild.textContent = fmt(hi);
      el('scale').dataset.constant = String(constant);
      el('tip').textContent = [
        t('A는 원문입니다. 다른 칸을 눌러 B를 고르세요.', 'A is the original. Select another cell for B.'),
        values.length !== grid.cells.length
          ? t('— 값 없음 · 눌러서 사유 확인', '— Missing · select to see why')
          : '',
        clock ? t('짧은 일정은 끝까지만 표시', 'No added rest in the grid') : '',
      ]
        .filter(Boolean)
        .join(' · ');
      for (const b of query('#hxs-table').querySelectorAll('button')) {
        const cell = grid.cells[+b.dataset.cell];
        const { value, at: n } = read(cell);
        const amount = fmt(value);
        b.textContent = amount;
        const title =
          coords(cell) +
          ' · ' +
          (value === null ? reason(cell) : amount + ' ' + unit + ' · ' + stamp(cell, n));
        b.title = title;
        b.setAttribute('aria-label', (cell === grid.origin ? 'A · ' : '') + title);
        b.dataset.missing = String(value === null);
        const weight = constant || value === null ? 0.5 : (value - lo) / (hi - lo);
        const low = [30, 56, 89],
          mid = [31, 129, 147],
          high = [164, 248, 193];
        const a = weight < 0.5 ? low : mid,
          c = weight < 0.5 ? mid : high,
          f = weight < 0.5 ? weight * 2 : weight * 2 - 1;
        b.style.setProperty(
          '--cell',
          'rgb(' + a.map((v, i) => Math.round(v + (c[i] - v) * f)).join(' ') + ')',
        );
        b.style.setProperty('--label', weight >= 0.5 ? '#000408' : '#ffffff');
        b.dataset.precise = String(amount.length > 5 || digits > 3);
      }
      details();
    }
    function plotLines() {
      const key = el('metric').value;
      const pair = pick.run ? [grid.origin, pick] : [grid.origin];
      const rows = pair.map((q) => q.run.traces[key]);
      const length = Math.max(...pair.map((c) => c.run.length), 1);
      const scale = C.scale(rows, key);
      const x = (n) => 5 + (320 * n) / length,
        y = (v) => 45 - 70 * scale(v);
      const lines = query('#hxs-lines g');
      lines.replaceChildren();
      const dots = panel.querySelectorAll('#hxs-lines>circle');
      dots[1].style.display = 'none';
      for (const [i, q] of pair.entries()) {
        const { at: n, value } = read(q);
        F.drawSeries(lines, C.path(rows[i], x, y, 90), i ? 'hc-b' : 'hc-a');
        F.point(dots[i], n == null ? 0 : x(n), y, value);
      }
      el('bound').children[1].textContent = t('A 점선 · B 실선', 'A dashed · B solid');
      el('bound').lastElementChild.textContent = min(length);
    }
    function details() {
      const { key, unit, fmt, digits, scale } = units();
      const origin = grid.origin;
      markSentence(pick);
      panel.dataset.pick = pick.id;
      panel.dataset.mode = el('mode').value;
      panel.dataset.metric = key;
      panel.dataset.minute = minute;
      const { value, at: n } = read(pick);
      panel.dataset.value = value ?? '';
      for (const b of el('table').querySelectorAll('button')) {
        const current = pick.id === +b.dataset.cell;
        b.setAttribute('aria-pressed', String(current));
        b.tabIndex = current ? 0 : -1;
      }
      for (const [id, c] of [
        ['A', origin],
        ['B', pick],
      ]) {
        const { value, at: n } = read(c);
        const box = el(id);
        box.querySelector('span').textContent = coords(c);
        box.querySelector('strong').textContent = fmt(value) + (value === null ? '' : ' ' + unit);
        box.querySelector('small').textContent = value === null ? reason(c) : stamp(c, n);
      }
      const delta = C.gap(read(origin).value, value);
      el('gap').textContent =
        t('차이 B−A', 'Difference B−A') +
        '    ' +
        F.difference(delta === null ? null : delta * scale, '', digits, t, unit);
      plotLines();
      const card = el('card');
      card.replaceChildren();
      const r = pick.run;
      const row = (label, content) => {
        const branch = document.createElement('div'),
          b = document.createElement('b');
        b.textContent = content;
        branch.append(label, b);
        card.append(branch);
      };
      if (r) {
        row(t('선택한 일정', 'Selected plan'), min(r.length) + ' · ' + F.fmt(r.distance, 1) + ' m');
        if (r.sample) {
          const s = r.sample;
          row(t('마지막 배뇨', 'Last void'), stamp(pick, s.at));
          row(t('배출', 'Voided'), F.volume(s.ml) + ' · ' + F.fmt(s.mg, 2) + ' mg');
          if (s.mgDl !== null) row(t('검체 요당', 'Sample'), F.fmt(s.mgDl / 1000, 5) + '% w/v');
        } else if (n !== null && C.urinary(key)) {
          row(t('방광 포도당량', 'Glucose mass'), F.fmt(r.traces.urineMass.series[n], 2) + ' mg');
          row(t('방광 잔량', 'Bladder'), F.volume(r.traces.bladder.series[n]));
        } else {
          row(t('최고 혈당', 'Peak glucose'), F.fmt(r.traces.glucose.peak, 1) + ' mg/dL');
          row(t('최고 심박수', 'Peak pulse'), F.fmt(r.traces.hr.peak, 0) + ' bpm');
        }
      }
      const notice = [
        t('가상 예측', 'Simulation'),
        grid.cells.some((c) => c.run?.large)
          ? t('큰 식사량은 검증 범위 밖', 'Large meals outside validation')
          : '',
        C.urinary(key)
          ? t('○ 배뇨 직전의 방광', '○ Bladder before a void')
          : key === 'bladder'
            ? t('배뇨 시점은 배출 후', 'Volume after any void')
            : '',
        t('나란히 보기에서는 선택한 B의 시각에 맞춥니다.', 'Side by side uses the selected B time.'),
      ];
      el('caution').textContent = notice.filter(Boolean).join(' · ');
      btn('compare').disabled = pending || !r || n === null || pick === origin;
      btn('apply').disabled = pending || !r || pick === origin;
      btn('csv').disabled = pending;
    }
    function select(id, focus) {
      pick = grid.cells[id];
      details();
      if (focus) query('[data-cell="' + id + '"]').focus();
    }
    const status = (s) => (el('status').textContent = s);
    function failed(e) {
      panel.dataset.state = 'error';
      panel.setAttribute('aria-busy', 'false');
      status(errorText(e));
      if (!(e instanceof RangeError)) console.error(e);
    }
    async function run() {
      const generation = ++sequence;
      panel.dataset.state = 'computing';
      panel.setAttribute('aria-busy', 'true');
      ready = pending = false;
      btn('csv').disabled = true;
      el('results').hidden = true;
      status(t('각 문장의 동선과 신체 반응을 계산 중…', 'Computing each route and response…'));
      try {
        const target = G.layout(original.text, choice('x'), choice('y'), choice('xstep'), choice('ystep'));
        grid = target;
        markSentence(grid.origin);
        const done = await G.compute(target, project, {
          original,
          largeMeal,
          cancelled: () => closed || generation !== sequence,
          progress: (i, n) => {
            el('count').textContent = i + ' / ' + n;
          },
        });
        if (!done || closed || generation !== sequence) return;
        if (!target.origin.run) throw new RangeError(target.origin.error);
        const length = Math.max(...target.cells.map((c) => c.run?.length ?? 0));
        minute = Math.min(minute, length);
        el('seek').max = length;
        el('seek').value = minute;
        pick = grid.origin;
        ready = true;
        status('');
        table();
        plot();
        el('results').hidden = false;
        panel.setAttribute('aria-busy', 'false');
        panel.dataset.state = 'ready';
      } catch (e) {
        if (!closed && generation === sequence) failed(e);
      }
    }
    el('seek').addEventListener('input', () => {
      minute = choice('seek');
      plot();
    });
    for (const id of ['metric', 'mode']) el(id).addEventListener('change', plot);
    el('table').addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -grid.X.length, ArrowDown: grid.X.length }[e.key];
      if (!d || !ready) return;
      e.preventDefault();
      const next = pick.id + d;
      if (next >= 0 && next < grid.cells.length) select(next, true);
    });
    panel.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled || closed) return;
      const action = b.dataset.xs;
      if (action === 'back') return exit();
      if (!ready) return;
      if (b.dataset.cell !== undefined) return select(+b.dataset.cell, false);
      if (action === 'csv') {
        const file = G.csv(grid, el('metric').value, el('mode').value, minute, pick);
        return save(new Blob([file], { type: 'text/csv;charset=utf-8' }), 'home-grid.csv');
      }
      if (action === 'apply') {
        exit();
        return apply(pick.text);
      }
      if (action === 'compare') {
        const selected = pick,
          id = sequence;
        const metric = el('metric').value;
        const pointer = read(selected).at;
        pending = true;
        details();
        try {
          const plan = await project(selected.text);
          if (closed || sequence !== id || pick !== selected) return;
          compare(C.align(plan, original), metric, pointer, () => {
            if (!closed) btn('compare').focus({ preventScroll: true });
          });
        } catch (e) {
          if (!closed && id === sequence) failed(e);
        } finally {
          if (!closed && id === sequence) {
            pending = false;
            details();
          }
        }
      }
    });
    run();
    return { dispose };
  }
  S.HomeSweepView = Object.freeze({ open });
})(globalThis);
