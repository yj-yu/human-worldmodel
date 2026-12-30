/* A single clock for the hand, digestive system, circulation, ureter
 * and selected specimen. The chart is conditioned on the fixed target. */
(function (S) {
  'use strict';
  const J = S.JetJourney;
  const colors = ['#8298b5', '#ffc06d', '#f18564', '#f5668c', '#a59af7', '#56dcce'];
  const actions = (t) => [
    t('섭취', 'Intake'),
    t('위 배출', 'Gastric'),
    t('혈중', 'Blood'),
    t('콩팥', 'Kidney'),
    t('방광', 'Bladder'),
    t('고정점', 'Target'),
  ];
  const stages = (t) => [
    t('섭취 전', 'Pending'),
    t('위', 'Stomach'),
    t('소장', 'Intestine'),
    t('혈액', 'Blood'),
    t('이동 중', 'In transit'),
    t('방광', 'Bladder'),
  ];
  const fmt = (v) => (v === 0 ? '0' : v < 0.00005 ? '<0.0001' : v.toFixed(v < 0.1 ? 4 : 3));
  function markup({ t }) {
    const b = (k, label, props = '') => S.JetMarkup.btn('j-' + k, label, props);
    const large = S.JetFocus.markup({ t });
    const span = (id, label) => `<span id="jt-j-${id}">${label}</span>`;
    return {
      button: b(
        'open',
        t('경로', 'Path'),
        'title="' + t('검체부터 거슬러 보기', 'Rewind from the specimen') + '" aria-pressed="false"',
      ),
      ledger: `<section id="jt-j-card" hidden>
  <div class="jj-title"><b id="jt-j-title"></b><small id="jt-j-date"></small></div>
  <strong id="jt-j-mg"></strong>
  <div class="jj-list">${stages(t)
    .map(
      (name, i) =>
        `<div style="--ink:${colors[i]}"><span>${name}</span><b id="jt-j-v${i}"></b><i><i id="jt-j-b${i}"></i></i></div>`,
    )
    .join('')}</div>
  <small id="jt-j-clock"></small>
  <div class="jj-opts">${b('bite', t('한입', 'Bite'))}${b('inside', t('입안', 'Inside'))}${b('full', t('전신', 'Body'))}${b('jet', t('분출', 'Jet'))}</div>
 </section>`,
      chart: `<section id="jt-j-guide" hidden>
  <div class="jj-line"><b id="jt-j-caption"></b><span class="jt-advance"></span>${large.launch}${b('rewind', t('처음부터', 'Replay'))}${b('csv', 'CSV')}</div>
  <div id="jt-j-graph" tabindex="0" role="slider" aria-label="${t('최종 표식의 위치', 'Location of the retained mark')}" aria-valuemin="0"><canvas id="jt-j-chart"></canvas></div>
  <div id="jt-j-select">${actions(t)
    .map((v, i) =>
      b('step-' + i, span('a' + i, v) + '<b id="jt-j-t' + i + '"></b>', 'style="--ink:' + colors[i] + '"'),
    )
    .join('')}</div>
  <small id="jt-j-note"></small></section>`,
    };
  }
  function plot(canvas, table, ix, first, stamp, previous) {
    const host = canvas.parentElement,
      w = host.clientWidth,
      h = host.clientHeight;
    if (w < 10 || h < 10) return;
    if (previous && previous.table === table && previous.ix === ix && previous.w === w && previous.h === h)
      return previous;
    const c = S.JetDraw.init(canvas, w, h, 2),
      inset = 7,
      top = 5,
      floor = h - 21;
    const X = (i) => inset + ((w - inset * 2) * (i - first)) / (table.n - first);
    const Y = (i, k) => floor - ((floor - top) * table.total[table.keys[k]][i]) / table.mg;
    c.fillStyle = '#263d52';
    c.fillRect(inset, top, w - inset * 2, floor - top);
    // Steps reflect closed bins. The last, partial bin has its own label.
    for (let k = 0; k < 5; k++) {
      const color = colors[k + 1];
      c.beginPath();
      c.moveTo(X(first), floor);
      for (let i = first; i < table.n; i++) {
        c.lineTo(X(i), Y(i, k));
        c.lineTo(X(i + 1), Y(i, k));
      }
      c.lineTo(X(table.n), Y(table.n, k));
      c.lineTo(X(table.n), floor);
      c.closePath();
      const g = c.createLinearGradient(0, top, 0, floor);
      g.addColorStop(0, color);
      g.addColorStop(1, color + 'd9');
      c.fillStyle = '#102432';
      c.fill();
      c.fillStyle = g;
      c.fill();
      c.lineWidth = 0.9;
      c.strokeStyle = '#102635a8';
      c.stroke();
    }
    c.font = '530 ' + (w < 360 ? 10 : 11) + 'px system-ui,sans-serif';
    const count = w < 400 ? 3 : w < 600 ? 5 : 7;
    c.fillStyle = '#aec5d8';
    for (let i = 0; i < count; i++) {
      const j = Math.round(first + ((table.n - first) * i) / (count - 1));
      if (i !== 0 && i !== count - 1 && table.n - first < count) continue;
      const x = X(j);
      c.textAlign = !i ? 'left' : i === count - 1 ? 'right' : 'center';
      c.fillText(stamp(table.time(j)), x, floor + 12, Math.min(80, w / count - 3));
      c.fillRect(x, floor, 1, 3);
    }
    const x = X(Math.max(ix, first));
    c.fillStyle = '#0a1629b0';
    c.fillRect(x - 2, top, 4, floor - top);
    c.fillStyle = '#f8fdff';
    c.fillRect(x - 0.8, top, 1.6, floor - top);
    c.beginPath();
    c.arc(x, top, 3.4, 0, Math.PI * 2);
    c.fill();
    return { table, ix, w, h };
  }

  function create(ui, l, opts, layer) {
    const { el, on, pressed, set } = ui,
      { t } = l,
      { run, refresh, play, jump, save, replay, time } = opts;
    const page = el('meal-page'),
      get = (k) => el('j-' + k),
      write = (k, v) => set('j-' + k, v);
    const graph = get('graph');
    const stamp = (z) => time(z).replace(/:00\.0$|\.0$/, '');
    let graphFrame,
      cached,
      enabled = false,
      last,
      table,
      first = 0,
      ticks = [],
      motion,
      meals,
      focus,
      sequence,
      dental = false,
      inside = false,
      whole = false,
      segment = null,
      chosen = null,
      visitAt = null,
      rate,
      route;
    const title = actions(t);
    const bolus = S.JetBolus.create(ui, l, opts);
    const tour = S.JetTour.create(ui, l, opts, (cue) => {
      segment = chosen = visitAt = null;
      whole = false;
      inside = cue.inside;
      dental = cue.dental;
      explorer.keep(cue.clip ? null : cue.layer);
      if (cue.bolus) bolus.open(cue.clip, cue.bolus);
    });
    const explorer = S.JetFocus.create(
      ui,
      l,
      opts,
      (k) => (k === 'm-cues' ? layer.command(k) : command(k)),
      bolus,
      tour,
    );
    function visit(p, t, view, fast = false) {
      if (!explorer.enabled() || !table || !p) return;
      tour.hide();
      segment = chosen = visitAt = null;
      focus = p;
      if (view === 'passage') bolus.open(p);
      else bolus.close();
      if (view) {
        explorer.follow(view === 'passage');
        whole = false;
        inside = view !== 'bite';
        dental = view === 'teeth';
      }
      if (Number(el('rate').value) > 1) el('rate').value = '1';
      jump(t, fast, t === last.t && last.after);
    }
    const bites = S.JetBites.create(ui, l, visit);
    const dwell = S.JetDwellView.create(ui, l, opts, (stage, minute) => {
      segment = null;
      whole = false;
      chosen = stage;
      visitAt = table.time(minute);
      jump(visitAt, false, minute === table.n && last.after);
    });
    function prepare(frame) {
      if (last === frame.pin) return;
      tour.hide();
      bolus.close();
      last = frame.pin;
      table = J.create(frame.trace, last, frame.history);
      focus = segment = chosen = visitAt = null;
      if (!table) return;
      const { source } = frame.trace.v;
      const { meal, from, to } = source;
      first = Math.max(
        0,
        table.mass.intake.findIndex((x) => x > 0),
      );
      const steps = table.keys.map((k) => table.quantile(k));
      ticks = steps.map((p) => p.to).concat(last.t);
      const B = S.MotionBite;
      if (!motion) {
        motion = S.SitMotion.compile(run, true);
        meals = B.clips({ a: run, b: run, day: true }, motion, motion);
      }
      const group = meals.find((p) => run.events[p.index] === meal);
      sequence = S.JetBites.series(group, from, to, last.t, steps[0].from + 30);
      focus = sequence.initial;
      dental = false;
      bites.reset(sequence);
      for (const [i, at] of ticks.entries()) {
        const k = get('step-' + i),
          p = steps[i];
        const info = p
          ? t('절반이 지난 구간', 'Median interval') + ' ' + stamp(p.from) + ' – ' + stamp(p.to)
          : stamp(at);
        k.title = info;
        k.setAttribute('aria-label', title[i] + ' · ' + info);
        write('t' + i, stamp(at));
        k.dataset.second = at;
      }
      write('a5', last.cup ? t('검체', 'Sample') : t('고정', 'Target'));
      write('mg', fmt(table.mg) + ' mg');
      write('title', last.cup ? t('검체 속 표식', 'In specimen') : t('고정한 표식', 'At target'));
      write('date', stamp(last.t));
      graph.setAttribute('aria-valuemax', table.n);
      get('bite').hidden = !focus;
      get('jet').hidden = !frame.history.strongest;
      page.dataset.conditional = table.mg;
    }
    function select(i, fast = false) {
      if (!table) return;
      segment = null;
      chosen = null;
      jump(table.time(i), fast, i === table.n && last.after);
    }
    function toggle(turn) {
      enabled = turn;
      get('guide').hidden = get('card').hidden = !turn;
      pressed('j-open', turn);
      if (turn) {
        rate = el('rate').value;
        page.dataset.path = 'body';
        layer.command('m-main');
        el('area').scrollTop = 0;
        page.querySelector('.jm-info').scrollTop = 0;
        if (!table && last) jump(last.t, false, last.after);
        if (table) {
          inside = dental = whole = false;
          if (focus) {
            chosen = null;
            jump(focus.touch);
          } else select(Math.round((first + table.n) * 0.5));
        }
      } else {
        segment = chosen = null;
        dwell.render(null);
        explorer.close(false);
        delete page.dataset.path;
        for (const k of ['conditional', 'journeyStage', 'journeyLayer', 'journeyMinute'])
          delete page.dataset[k];
        el('rate').value = rate;
        play(false);
      }
      refresh();
    }
    function setPoint(e, fast) {
      if (!enabled || !table) return;
      const { x, width } = graph.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - x - 7) / (width - 14)));
      select(first + Math.round(ratio * (table.n - first)), fast);
    }
    on(graph, 'pointerdown', (e) => {
      if (e.button === 0) {
        graph.setPointerCapture(e.pointerId);
        graph.focus({ preventScroll: true });
        setPoint(e, true);
      }
    });
    on(graph, 'pointermove', (e) => {
      if (graph.hasPointerCapture(e.pointerId)) setPoint(e, true);
    });
    on(graph, 'pointerup', (e) => {
      if (graph.hasPointerCapture(e.pointerId)) setPoint(e, false);
    });
    on(graph, 'keydown', (e) => {
      if (!table || !enabled) return;
      const i = table.at(opts.clockState().at),
        step = e.shiftKey ? 10 : 1;
      const j = {
        Home: first,
        End: table.n,
        ArrowLeft: i - step,
        ArrowRight: i + step,
        ArrowUp: i + step,
        ArrowDown: i - step,
      }[e.key];
      if (j == null) return;
      e.preventDefault();
      e.stopPropagation();
      select(Math.max(0, Math.min(table.n, j)));
    });
    function command(k) {
      if (k === 'j-open') {
        if (!enabled && cached) prepare(cached);
        toggle(!enabled);
        return true;
      }
      if (!enabled) return false;
      if (explorer.enabled() && k === 'f-tour' && table) {
        bolus.close();
        segment = chosen = visitAt = null;
        inside = dental = whole = false;
        explorer.follow(true);
        tour.open(S.JetTour.compile(table, last, focus, route));
        return true;
      }
      if (tour.command(k)) return true;
      if (explorer.enabled() && k === 'f-passage') {
        if (bolus.active()) {
          bolus.close(true);
          refresh();
        } else if (S.JetBolus.available(focus, last.t)) visit(focus, focus.handoff, 'passage');
        return true;
      }
      if (bolus.command(k) || explorer.command(k) || dwell.command(k)) return true;
      if (['less', 'more', 'next', 'prev', 'after', 'now', 'apply'].includes(k)) segment = chosen = null;
      if (
        [
          'm-main',
          'm-detail',
          'm-map',
          'm-start',
          'm-replay',
          'm-back',
          'm-best',
          'm-next',
          'm-prev',
        ].includes(k)
      ) {
        toggle(false);
        return false;
      }
      if (!k.startsWith('j-')) return false;
      if (!table) return true;
      const key = k.slice(2),
        o = opts.clockState();
      if (key === 'csv')
        save(new Blob([J.csv(table)], { type: 'text/csv;charset=utf-8' }), 'meal-transit.csv');
      if (key === 'full') {
        whole = !whole;
        refresh();
      }
      if (key === 'inside') {
        inside = !inside;
        dental = false;
        whole = false;
        refresh();
      }
      if (key.startsWith('step-')) {
        const i = +key.slice(5);
        chosen = i;
        visitAt = null;
        segment = null;
        whole = false;
        jump(ticks[i], false, i === 5 && last.after);
        el('area').scrollTop = 0;
      }
      if (key === 'jet' && route) {
        segment = 'jet';
        chosen = null;
        whole = false;
        el('rate').value = '1';
        replay(route.pulse, route.side, true);
      }
      if (key === 'bite' && focus) {
        if (o.playing && segment === 'bite') {
          play(false);
          refresh();
          return true;
        }
        segment = 'bite';
        whole = false;
        chosen = null;
        el('rate').value = '1';
        jump(focus.start);
        play(true);
      }
      if (key === 'rewind') {
        if (o.playing) {
          play(false);
          refresh();
          return true;
        }
        segment = 'run';
        whole = false;
        chosen = null;
        el('rate').value = '60';
        jump(first * 60);
        play(true);
      }
      return true;
    }
    function stop() {
      if (!enabled || !table || !segment) return null;
      const to = segment === 'bite' && focus ? Math.min(focus.end, last.t) : last.t;
      return { to, after: to === last.t && last.after };
    }
    function draw(frame) {
      cached = frame;
      if (!enabled) return;
      prepare(frame);
      const { at, pin, history, playing } = frame;
      route = history.strongest;
      dwell.render(table, at);
      if (!table) {
        explorer.close(false);
        get('card').hidden = true;
        page.dataset.path = 'empty';
        write(
          'caption',
          last.target.marked > 0
            ? t('남은 표식이 표시 한계 이하입니다.', 'Retained mark below display limit.')
            : t('이 시각에는 남은 표식이 없습니다.', 'No retained mark at this time.'),
        );
        write(
          'note',
          t(
            '검체나 식사를 바꾸거나 경로를 닫고 더 늦은 시각을 고정하세요.',
            'Change meal or specimen, or close Path to pin a later time.',
          ),
        );
        for (const k of ['conditional', 'journeyStage', 'journeyLayer', 'journeyMinute'])
          delete page.dataset[k];
        return;
      }
      page.dataset.conditional = table.mg;
      if (!playing && segment !== 'jet') segment = null;
      get('card').hidden = false;
      if (playing || chosen == null || (visitAt ?? ticks[chosen]) !== at) chosen = visitAt = null;
      const ix = table.at(at);
      const stock = table.bins[ix];
      let phase =
        chosen ??
        Math.max(
          0,
          ticks.findLastIndex((v) => v <= at),
        );
      const large = explorer.enabled();
      const cue = large ? tour.current() : null;
      if (large && !cue && chosen == null && segment !== 'bite') focus = sequence.at(at) ?? focus;
      const bite = cue
        ? !!cue.clip
        : chosen == null && focus && at >= focus.start && at <= focus.end && at <= last.t;
      const sample = bite || large ? motion.frame(at) : null;
      const mouth = bite && sample.pose?.seated;
      const close = mouth && !whole && !explorer.fixed();
      const passage = cue ? cue.bolus : large ? bolus.draw(focus, last.t, close, frame) : null;
      const teeth = cue ? cue.dental : dental;
      const cutaway = cue ? cue.inside : inside;
      // In the large view idle time is seated, with the day rig's
      // existing chair transitions, sips and walking intervals.
      let eating = large ? sample.pose : null,
        swallowFrame = null;
      if (mouth) {
        eating = S.MotionBite.pose(sample.pose, focus, at);
        if (close && cutaway) {
          swallowFrame = passage
            ? S.SwallowMesh.solid(passage)
            : S.MouthMesh.frame(focus.read(at), large && teeth);
          eating = { ...eating, props: null };
        }
        phase = 0;
      }
      const parcel = segment === 'jet' && route && at >= route.pulse.launch && at <= route.pulse.peak;
      const detail = !whole && !close && (parcel || phase >= 4);
      const layerMode = passage
        ? 'passage'
        : whole
          ? 'state'
          : close
            ? cutaway
              ? 'mouth'
              : 'bite'
            : phase === 0 || phase === 1
              ? 'digest'
              : phase === 2
                ? 'circulation'
                : 'tract';
      page.dataset.path = detail ? 'detail' : 'body';
      page.dataset.journeyStage = String(phase);
      page.dataset.journeyMinute = ix;
      page.dataset.journeyLayer = detail ? (parcel && frame.target ? 'tube' : 'outlet') : layerMode;
      get('inside').hidden = !mouth;
      pressed('j-full', whole);
      pressed('j-inside', inside && close);
      pressed('j-bite', segment === 'bite' && playing);
      pressed('j-jet', !!parcel);
      write('bite', segment === 'bite' && playing ? t('정지', 'Pause') : t('한입', 'Bite'));
      write('rewind', playing ? t('정지', 'Pause') : t('처음부터', 'Replay'));
      write('clock', stamp(table.time(ix)) + t(' 기준 · mg', ' · mg'));

      for (let i = 0; i < 6; i++) {
        const x = stock[i];

        write('v' + i, fmt(x));
        get('v' + i).dataset.mg = x;
        get('b' + i).style.width = (100 * x) / table.mg + '%';
        pressed('j-step-' + i, visitAt == null && i === phase);
      }
      const header =
        visitAt != null
          ? t('선택한 시간 구간의 끝', 'End of selected interval')
          : mouth
            ? t('한입 예시', 'Bite illustration') +
              (focus.plan.mapped ? ' ' + (focus.i + 1) + ' / ' + focus.plan.count : '')
            : parcel
              ? t('기여량이 가장 큰 분출', 'Largest contributing jet')
              : phase === 5
                ? t('고정 시각', 'Pinned time')
                : chosen == null
                  ? t('검체에 남는 표식의 위치', 'Route of the retained mark')
                  : t('절반이 지난 구간의 끝', 'End of median interval');
      write('caption', header);
      write(
        'note',
        at > pin.t
          ? t('그래프는 고정 시각에서 끝납니다.', 'Chart ends at the fixed target.')
          : t(
              '고정한 표식만 1분씩 되짚습니다. 한입 동작은 예시입니다.',
              'Minute bins for the retained mark only. Bite timing is illustrative.',
            ),
      );
      graph.setAttribute('aria-valuenow', ix);
      graph.setAttribute('aria-valuetext', stamp(table.time(ix)));
      graphFrame = plot(get('chart'), table, ix, first, stamp, graphFrame);
      frame.journey = {
        phase,
        layer: layerMode,
        eating,
        swallowFrame,
        stock,
        clip: mouth ? focus : null,
        bolus: passage,
        cue,
        dental: !!(close && cutaway && large && teeth),
        detail: parcel && frame.target ? 'tube' : 'outlet',
        title: mouth ? t('한입', 'Bite') : title[phase],
        stamp: passage ? t('젤리 기준 +', 'Jelly +') + passage.time.toFixed(2) + ' s' : stamp(table.time(ix)),
      };
      if (large) bites.draw(focus, at, !!mouth && !passage && !cue);
      if (cue) tour.draw(frame);
      explorer.draw(frame, frame.journey, detail, mouth, table);
    }
    return {
      draw,
      command,
      stop,
      before: tour.before,
      pause() {
        tour.pause();
        bolus.pause();
      },
      afterBody: explorer.afterBody,
      dispose: explorer.dispose,
      init(frame) {
        prepare(frame);
        toggle(true);
        if (table && (opts.tab === 'body' || opts.tab === 'tour')) {
          command('j-step-3');
          explorer.open(true);
          if (opts.tab === 'tour') {
            route = frame.history.strongest;
            command('f-tour');
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) tour.command('z-play');
          }
        }
        if (opts.tab === 'dwell' && table) {
          command('j-step-2');
          dwell.open(true);
        }
      },
    };
  }
  S.JetJourneyView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
