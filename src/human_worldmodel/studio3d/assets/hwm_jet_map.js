/* Inspect a fixed specimen. Choosing a source minute moves the body
 * clock without moving the target or recomputing the upstream day. */
(function (S) {
  'use strict';
  const { clip } = S.JetDraw,
    U = S.JetSources;
  const fmt = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
  const percent = (v) => (v == null ? '—' : fmt(100 * v, 2) + '%');
  const sign = (v, d = 2) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, d));
  const micro = (mg) =>
    mg == null ? '—' : (mg > 0 && mg < 1e-6 ? (mg * 1000).toExponential(2) : fmt(mg * 1000, 3)) + ' µg';
  function plane({ t }) {
    return `<div id="jt-o-plane" class="jo-only">
 <div id="jt-o-chart" tabindex="0" role="group" aria-label="${t('혈중 유입과 요관 분출', 'Blood entry and jet peak')}" aria-describedby="jt-o-guide">
  <canvas id="jt-o-canvas"></canvas>
 </div>
 <div id="jt-o-readout"><span id="jt-o-route"></span><strong id="jt-o-amount"></strong></div>
 </div>`;
  }
  function cards({ t }) {
    const { btn } = S.JetMarkup;
    const button = (k, label, hint = label) =>
      btn('o-' + k, label, 'title="' + hint + '" aria-label="' + hint + '"');
    const input = (k, label) =>
      `<label class="jm-scale jo-range"><span>${label}</span><input id="jt-o-${k}" type="range" value="0" min="0" max="100" step="1"><output id="jt-o-${k}-v" for="jt-o-${k}"></output></label>`;
    const pair = (k, label) => `<div class="jt-ref"><span>${label}</span><b id="jt-o-${k}"></b></div>`;
    return `<section class="jt-summary jo-only" id="jt-o-pick">
  <div class="jt-line"><b>${t('혈중 유입 시각', 'Blood entry')}</b><span class="jt-advance"></span><small id="jt-o-pin"></small>${button('up', t('지도 ↑', 'Map ↑'))}</div>
  <div class="jo-peaks">
    ${btn('o-entry', '<span>' + t('유입량 최대', 'Peak entry') + '</span><b id="jt-o-entry-v"></b>')}
    ${btn('o-kept', '<span>' + t('잔류량 최대', 'Peak retained') + '</span><b id="jt-o-kept-v"></b>')}
  </div>
  ${input('minute', t('유입', 'Minute'))}
  <div class="jo-flow">
   ${pair('port', t('그 1분 유입 → 표본', 'Entered then → retained'))}
   ${pair('jet', t('분출 중 이 1분의 몫', 'Of selected jet'))}
  </div>
  <div class="jt-line jo-seek">${button('seek', t('유입 때로', 'To entry'))}${button('peak', t('분출 때로', 'To jet'))}${button('gate', t('추가 배뇨 ↓', 'Extra void ↓'))}</div>
 </section>
 <section class="jt-block jo-only" id="jt-o-prior">
  <div class="jt-line"><b>${t('한 번 더 비웠다면', 'One extra void')}</b><span class="jt-advance"></span>${S.JetMarkup.btn('q-view', t('3D 비교', 'Compare in 3D'))}${button('visit', t('당시 몸', 'Body then'))}</div>
  <small id="jt-o-stock"></small>
  <div>${input('when', t('시각', 'Time'))}${input('part', t('비율', 'Share'))}</div>
  <div class="jo-compare">
   <span id="jt-o-final"></span><span>${t('원래', 'Original')}</span><span>${t('추가 후', 'Changed')}</span>
   ${[
     ['ml', t('소변 mL', 'Urine mL')],
     ['marked', t('표식 mg', 'Marked mg')],
     ['share', t('표식 비중', 'Of glucose')],
     ['mgDl', t('총 mg/dL', 'Total mg/dL')],
     ['delta', t('평균 차이 (분)', 'Mean Δ (min)')],
   ]
     .map(([k, v]) => `<span>${v}</span><b id="jt-o-ref-${k}"></b><b id="jt-o-alt-${k}"></b>`)
     .join('')}
  </div>
  <div class="jo-response">
   <canvas id="jt-o-response" aria-hidden="true"></canvas>
   <b id="jt-o-cross"></b>
  </div>
  <div class="jo-recovery">
   <label for="jt-o-width">${t('기록 간격', 'Group entries by')}</label>
   <select id="jt-o-width" aria-describedby="jt-o-note">${S.JetResolution.widths.map((d) => `<option value="${d}">${d}${t('분', ' min')}</option>`).join('')}</select>
   <strong id="jt-o-decision" aria-live="polite"></strong>
   <div id="jt-o-span"></div>
   <small id="jt-o-window"></small>
   <small id="jt-o-note">${t('구간별 유입량과 회수량만 남겼을 때 가능한 평균 차이입니다. 방금 바꾼 비율에 적용되며, 구간 안에서 이동한 순서는 쓰지 않습니다.', 'Possible mean shifts at the selected withdrawal when only grouped input and recovery masses are known. Timing inside bins is discarded.')}</small>
  </div>
  <p id="jt-o-why"></p>
  <p>${t('원래 일정은 유지합니다. 이미 배뇨가 있으면 직후 잔량에서 빼고, 콩팥의 생산량은 그대로 둡니다.', 'The original day stays intact. Remove a fraction of the residual after any existing void. Kidney output stays fixed.')}</p>
  <div class="jt-line">${button('png', t('지도 PNG', 'Map PNG'))}${button('csv', t('유입 CSV', 'Entry CSV'))}${button('sweep', t('비교 CSV', 'Sweep CSV'))}</div>
 </section>
 <section class="jt-block jo-only" id="jt-o-how">
 <b>${t('지도 읽는 법', 'Reading the map')}</b>
 <p id="jt-o-guide">${t('좌우는 혈중 유입, 위아래는 분출 정점 시각입니다. 밝은 칸을 누르면 그 안에서 표본에 가장 많이 기여한 분출과 그 분출의 주된 유입 1분을 고릅니다. 방향키로 1분 또는 분출 하나씩 이동하고 Enter로 따라가세요.', 'Time of blood entry runs right and time of jet peak runs up. Tap a bright cell for its strongest jet and the leading minute for that jet in the cell. Arrow keys step by minute or jet. Enter follows the jet.')}</p>
 <p id="jt-o-bin"></p>
 <p>${t('위 곡선은 유입과 잔류의 최댓값을 각각 1로 맞춥니다. 보라색은 추가 배뇨 후를 원래 잔류 곡선과 같은 눈금으로 보여줍니다. 가로 점선은 추가 배뇨 시각입니다.', 'Entry and retained curves each scale to their own peak. Purple uses the original retained scale after an extra void. The dashed horizontal line marks that void on the jet clock.')}</p>
 <p id="jt-o-envelope"></p>
 <p>${t('표식 비중은 표본의 전체 포도당 중 선택한 식사에서 왔다고 계산한 몫입니다. 가상 표식만 사용합니다.', 'Share means the fraction of all glucose in the sample attributed to the selection. Marks are simulated.')}</p>
 </section>`;
  }
  function create(ui, l, opts) {
    const { t } = l,
      { el, on, set, pressed } = ui;
    const { time, clock, jump, refresh, save, status, follow, parcel } = opts;
    const page = el('meal-page'),
      E = (k) => el('o-' + k),
      write = (k, v) => set('o-' + k, v);
    const chart = E('chart'),
      canvas = E('canvas'),
      out = E('response');
    const stamp = (z) => time(z).replace(/:00\.0$|\.0$/, '');
    const minute = t('분', ' min');
    const kind = (p) =>
      p.cup ? t('검체', 'Specimen') : p.after ? t('잔류', 'Residual') : t('방광', 'Bladder');
    const shown = () => page.dataset.pane === 'map';
    let frame,
      book,
      gate,
      base,
      pick,
      draft,
      seen = -2,
      at = null,
      part = 100,
      spacing = 1,
      resolution,
      xy,
      dirty = true,
      w0,
      h0,
      r0,
      drag,
      disposed = false;
    const state = () => ({
      frame,
      book,
      gate,
      base,
      pick,
      draft,
      clock,
      time,
      t,
      resolution,
      changed: true,
      warning: opts.warning,
    });
    const twin = S.JetTwin.create(ui, l, { ...opts, state });
    const delta = (d) => (d == null ? '—' : sign(d) + minute);
    const scale = (k, v, label) => {
      const input = E(k);
      if (v !== +input.value) input.value = v;
      input.setAttribute('aria-valuetext', label);
      write(k + '-v', label);
    };
    function compare() {
      if (!gate) return;
      draft = gate.at(part);
      const { stock, crossing } = gate;
      const range = resolution.at(part);
      const missing = t('회수한 표식 없음', 'No recovered mark');
      const decision =
        range == null
          ? missing
          : range.direction === 0
            ? t('방향을 알 수 없음', 'Direction unresolved')
            : range.direction < 0
              ? t('더 이른 유입', 'Earlier entry')
              : t('더 늦은 유입', 'Later entry');
      E('decision').dataset.sign = range?.direction ?? '';
      write('decision', decision);
      write(
        'span',
        range
          ? t('가능한 차이   ', 'Mean Δ range   ') + sign(range.low) + ' – ' + sign(range.high) + minute
          : t('평균을 정의할 수 없습니다.', 'Mean undefined.'),
      );
      const band = resolution.windows.map(([x, y]) => fmt(x, 1) + '–' + fmt(y, 1) + '%').join(' · ');
      write('window', band ? t('주황 띠 · 방향 미정   ', 'Amber · unresolved at   ') + band : '');
      E('window').hidden = !band;
      Object.assign(page.dataset, {
        spacing: resolution.width,
        lower: range?.low ?? '',
        upper: range?.high ?? '',
        decision: range?.direction ?? '',
      });
      const r = (d) => fmt(d, 2);
      scale('when', at, clock(at));
      scale('part', part, part + '%');
      write(
        'stock',
        t('당시 방광 ', 'Bladder then ') +
          r(stock.ml) +
          ' mL · ' +
          t('추가 배출 ', 'Extra out ') +
          r((stock.ml * part) / 100) +
          ' mL',
      );
      for (const k of ['ml', 'marked', 'share', 'mgDl', 'delta']) {
        const show = (v) =>
          k === 'share' ? percent(v) : k === 'delta' ? sign(v) : fmt(v, k === 'ml' ? 2 : 4);
        write('ref-' + k, show(base[k]));
        write('alt-' + k, show(draft[k]));
      }
      write(
        'cross',
        crossing == null
          ? t('평균 차이가 반전되는 구간 없음', 'No reversal across this range')
          : t('평균 차이 0분 · ', 'Zero mean shift at ') + fmt(crossing, 2) + '%',
      );
      write(
        'why',
        t(
          '평균 차이 = 표본에 남은 표식의 평균 혈중 유입 시각 − 모든 표식의 평균 유입 시각. 음수면 더 일찍, 양수면 더 늦게 들어왔습니다.',
          'Mean Δ compares when the retained mark entered blood with all marked entry by the pin. Negative means earlier and positive means later.',
        ) +
          ' ' +
          t('원래 ', 'Original ') +
          delta(base.delta) +
          ' → ' +
          delta(draft.delta),
      );
      Object.assign(page.dataset, {
        prior: gate.u,
        fraction: part,
        cross: crossing,
        center: base.delta,
        shift: draft.delta,
        remain: draft.marked,
        proportion: draft.share,
      });
      dirty = true;
    }
    function earlier(m) {
      if (!frame.pin.t) {
        gate = draft = base = resolution = null;
        return;
      }
      at = clip(m, 0, book.c.n - 1);
      gate = U.earlier(frame.trace, frame.pin, book, at * 60);
      base = gate.at(0);
      resolution = S.JetResolution.from(book, gate, frame.pin, spacing);
      compare();
    }
    function inspect(m, j = -1) {
      const { grid: g, c } = book;
      pick = book.select(m, j);
      const k = pick?.j ?? -1,
        row = frame.history.rows[k],
        p = row?.pulse,
        ok = !!pick;
      const a = p ? stamp(p.peak) : '—',
        b = ok ? clock(m) : '—';
      const label = p ? (row.side === 'left' ? t('좌 ', 'L ') : t('우 ', 'R ')) + a : '—';
      scale('minute', ok ? m : 0, b);
      for (const key of ['entry', 'kept']) pressed('o-' + key, ok && m === book[key].peak);
      E('seek').disabled = !ok;
      E('peak').disabled = !p || p.peak < 0 || p.peak > frame.plan.end;
      const value = micro(pick?.joint);
      const fraction = c.jets[k] > 0 ? percent(pick.joint / c.jets[k]) : '—';
      write('route', b + ' → ' + label);
      write('amount', value);
      write('port', !ok ? '—' : fmt(c.input[m], 2) + ' mg → ' + micro(c.minutes[m]));
      write('jet', !row ? '—' : value + ' · ' + fraction);
      E('jet').title = t(
        '선택한 분출에 남은 표식 중 이 1분의 몫',
        'Of the selected jet’s retained mark, the share from this minute',
      );
      chart.setAttribute(
        'aria-label',
        t('혈중 유입 ', 'Entry ') + b + t(' · 분출 ', ' · Jet ') + label + ' · ' + value,
      );
      write(
        'bin',
        t('칸마다 ', 'Each cell spans ') +
          g.step +
          minute +
          ' × ' +
          g.step +
          minute +
          t(
            '의 합계입니다. 밝기는 질량의 제곱근에 비례합니다. 오른쪽 막대는 분출 시각별 합계입니다.',
            ' and sums retained mass. Colour follows the square root of mass. Right bars sum by jet time.',
          ),
      );
      Object.assign(page.dataset, { entry: ok ? m : -1, origin: k, joint: pick?.joint ?? 0 });
      dirty = true;
    }
    function build(o) {
      const previous = frame?.pin;
      frame = o;
      book = U.sheet(o.trace, o.pin, o.history);
      const { grid: g, c } = book;
      for (const k of ['entry', 'kept']) {
        const peak = book[k].peak;
        E(k).disabled = peak < 0;
        write(k + '-v', peak < 0 ? '—' : clock(peak));
      }
      E('minute').min = g.first;
      E('minute').max = E('when').max = Math.max(0, c.n - 1);
      E('minute').disabled = !c.n;
      write('pin', stamp(o.pin.t) + ' · ' + kind(o.pin));
      write('final', stamp(o.pin.t));
      write(
        'envelope',
        t(
          '교환량을 0~5 mg/kg/min로 바꿀 때 표본에 남는 표식 ',
          'Retained mark across 0–5 mg/kg/min of exchange ',
        ) +
          fmt(book.minimum, 4) +
          '–' +
          fmt(book.maximum, 4) +
          ' mg.',
      );
      E('prior').hidden = !c.n;
      E('gate').disabled = !c.n;
      earlier(previous?.t === o.pin.t && at != null ? at : c.n > 60 ? c.n - 60 : Math.floor(c.n / 2));
      Object.assign(page.dataset, { entryPeak: book.entry.peak, keptPeak: book.kept.peak, grid: g.count });
      if (!c.n) {
        for (const key of [
          'prior',
          'fraction',
          'cross',
          'center',
          'shift',
          'remain',
          'proportion',
          'lower',
          'upper',
          'spacing',
          'decision',
        ])
          delete page.dataset[key];
      }
      if (o.selected) return choose(o.chosen);
      const m = book.kept.peak >= 0 ? book.kept.peak : book.entry.peak >= 0 ? book.entry.peak : g.first;
      inspect(m);
      // Write back an actual pair on initial entry to align the histogram.
      seen = pick?.j ?? -1;
      if (seen !== o.chosen) parcel(seen, false);
    }
    function choose(j) {
      const { c, grid: g } = book;
      const m = j < 0 ? -1 : U.best(c.reverse(j));
      inspect(m >= 0 ? m : pick && pick.m >= g.first && pick.m < c.n ? pick.m : g.first, j);
      seen = j;
    }
    function focus(m, j = -1, fast = false) {
      if (!book?.c.n) return;
      const pos = clip(m, book.grid.first, book.c.n - 1);
      inspect(pos, j);
      seen = pick.j;
      parcel(seen, true);
      jump(Math.min(frame.pin.t, (pos + 0.5) * 60), fast);
    }
    function draw(o) {
      if (!shown()) return;
      if (frame?.pin !== o.pin) build(o);
      else {
        frame = o;
        if (o.chosen !== seen) choose(o.chosen);
      }
      const w = chart.clientWidth,
        h = chart.clientHeight,
        r = out.clientWidth;
      el('q-open').disabled = !gate;
      if (twin.active()) {
        if (!gate) {
          twin.toggle(false);
          return;
        }
        twin.draw();
        if (r > 0) {
          const a = out.clientHeight;
          if (a > 0 && (dirty || r !== r0)) {
            S.JetMapPlot.response(S.JetDraw.init(out, r, a), r, a, state());
            r0 = r;
            w0 = null;
            dirty = false;
          }
        }
        return;
      }
      if (w < 48 || h < 60) return;
      if (!dirty && w === w0 && h === h0 && r === r0) return;
      dirty = false;
      w0 = w;
      h0 = h;
      r0 = r;
      const data = state();
      xy = S.JetMapPlot.panel(S.JetDraw.init(canvas, w, h), w, h, data);
      if (r > 0 && gate) {
        const a = out.clientHeight;
        S.JetMapPlot.response(S.JetDraw.init(out, r, a), r, a, data);
      }
    }
    function point(e, fast) {
      if (!xy || !book?.c.n) return;
      const rect = chart.getBoundingClientRect();
      const h = S.JetMapPlot.hit(state(), xy, e.clientX - rect.left, e.clientY - rect.top);
      if (h) focus(h.m, h.j, fast);
    }
    on(chart, 'pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      drag = e.pointerId;
      chart.setPointerCapture(drag);
      point(e, false);
    });
    on(chart, 'pointermove', (e) => {
      if (drag === e.pointerId) point(e, true);
    });
    on(chart, 'lostpointercapture', () => (drag = null));
    on(chart, 'keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !pick) return;
      const { m, j } = pick;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        focus(m + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1), -1, e.repeat);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        let i = j,
          d = e.key === 'ArrowUp' ? 1 : -1;
        do {
          i += d;
        } while (i >= 0 && i < book.c.p && !pick.column[i]);
        if (i >= 0 && i < book.c.p) focus(m, i, e.repeat);
      } else if (e.key === 'Enter') follow();
      else if (e.key === 'Home') focus(book.grid.first);
      else if (e.key === 'End') focus(book.c.n - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    on(E('minute'), 'input', (e) => focus(+e.target.value, -1, true));
    on(E('width'), 'change', (e) => {
      spacing = +e.target.value;
      if (!gate) return;
      resolution = S.JetResolution.from(book, gate, frame.pin, spacing);
      compare();
      refresh();
    });
    on(E('when'), 'input', (e) => {
      earlier(+e.target.value);
      refresh();
    });
    on(E('part'), 'input', (e) => {
      part = +e.target.value;
      compare();
      refresh();
    });
    function align(card) {
      const info = page.querySelector('.jm-info'),
        target = getComputedStyle(info).overflowY === 'auto' ? info : el('area');
      target.scrollTop += card.getBoundingClientRect().top - target.getBoundingClientRect().top - 5;
    }
    async function download(k) {
      const key = E(k);
      key.disabled = true;
      try {
        const file = k === 'png' ? await S.JetMapFiles.image(state()) : S.JetMapFiles.csv(state(), k);
        if (!disposed) save(...file);
      } catch (e) {
        if (!disposed) status(t('저장할 수 없습니다.', 'Export failed.'));
      } finally {
        key.disabled = false;
      }
    }
    function command(k) {
      if (shown() && book) {
        if (twin.active() && k === 'm-results') {
          align(E('prior'));
          E('when').focus({ preventScroll: true });
          return true;
        }
        if (twin.command(k)) return true;
      }
      if (!k.startsWith('o-')) return false;
      if (!shown() || !book) return true;
      k = k.slice(2);
      if (k === 'entry' || k === 'kept') focus(book[k].peak);
      else if (k === 'seek' && pick) focus(pick.m, pick.j);
      else if (k === 'peak' && pick?.j >= 0) jump(frame.history.rows[pick.j].pulse.peak);
      else if (k === 'visit' && gate) jump(gate.u, false, true);
      else if (k === 'gate') {
        align(E('prior'));
        E('when').focus({ preventScroll: true });
        return true;
      } else if (['csv', 'sweep', 'png'].includes(k)) {
        download(k);
        return true;
      } else if (k !== 'up') return true;
      el('area').scrollTop = 0;
      if (k === 'up') chart.focus({ preventScroll: true });
      return true;
    }
    return {
      draw,
      shown,
      info: () => (twin.active() ? twin.info() : null),
      command,
      dispose() {
        disposed = true;
        twin.dispose();
      },
    };
  }
  S.JetMap = Object.freeze({ create, plane, cards });
})(globalThis.HWMStudio);
