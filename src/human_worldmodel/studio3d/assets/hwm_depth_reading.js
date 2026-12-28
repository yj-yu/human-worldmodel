/* Organ-linked signals use the same minute and the same event boundary
 * as the surface model. A pin compares times in one run, never two people. */
(function (S) {
  'use strict';
  const { btn, icon, pairedValues, value } = S.WorldView,
    Signals = S.DepthSignals,
    Outline = S.DepthOutline;
  const action = (key, label, html = '') => btn('dp-' + key, label, html);
  function field(t) {
    return `<div id="wdp-gauge"><span></span><b></b><small></small></div>
   <div id="wdp-legend" hidden></div>`;
  }
  function board(t) {
    return `<section id="wdp-signal" aria-label="${t('같은 하루의 두 시각', 'Two times in this day')}">
   <div class="wdp-row"><small id="wdp-scope"></small><select id="wdp-channel" aria-label="${t('비교할 지표', 'Metric to compare')}"></select></div>
   <div class="wdp-row" id="wdp-points">
    <div><time id="wdp-at"></time><strong id="wdp-current"></strong></div>
    <div><time id="wdp-pinned"></time><strong id="wdp-prior"></strong></div>
   </div>
   <div class="wdp-row" id="wdp-change"></div>
   <div id="wdp-scrub">
    <canvas id="wdp-chart" aria-hidden="true"></canvas>
    <input id="wdp-clock" type="range" min="0" step="1" aria-label="${t('시뮬레이션 시각 조절', 'Jump to simulation minute')}">
   </div>
   <div class="wdp-row" id="wdp-markers">
    ${action('hold', t('현재 시각과 동작을 기준으로 고정', 'Pin the current minute and motion'), icon('targets', 14) + t('기준 고정', 'Pin'))}
    ${action('restore', t('기준 시각으로 이동', 'Go to the reference time'), t('기준으로', 'Go to pin'))}
    ${action('peak', t('최댓값으로 이동', 'Show the highest value'), t('최댓값', 'Peak'))}
   </div>
   <div class="wdp-row" id="wdp-event"></div>
   <div class="wdp-row" id="wdp-void">
    ${action('pre', t('배뇨 직전', 'Before void'))}
    ${action('post', t('배뇨 직후', 'After void'))}
    ${action('visit', t('다음 배뇨 시각', 'Next void time'), icon('void', 14) + t('배뇨', 'Void'))}
   </div>
   <div class="wdp-row" id="wdp-ghost">
    ${action('ghost', t('고정한 때의 모형 외곽선', 'Reference silhouette'), t('기준 윤곽', 'Outline'))}
    <span id="wdp-shift"></span>
   </div>
   <p id="wdp-reason"></p>
   <div id="wdp-cycle">
    <div class="wdp-row">
     <span id="wdp-title"></span>
     ${action('cycle', t('한 주기의 양 끝을 고정해 비교', 'Compare the two endpoints of a cycle'), t('한 주기 비교', 'Compare phases'))}
    </div>
    <input type="range" id="wdp-phase" min="0" max="1000" step="1" aria-label="${t('동작 한 주기 안에서 이동', 'Move within one cycle')}">
    <div class="wdp-row"><strong id="wdp-phasevalue"></strong><small id="wdp-phaseprior"></small></div>
    <small id="wdp-physics"></small>
   </div>
   <p id="wdp-bound"></p>
  </section>`;
  }
  function create(st, actions, ui, tools, context) {
    const { t, at } = st.l;
    let book, live, desc, curve, reference, outlined, shape, oldPlot, latest, items;
    function text(el, words) {
      if (el.textContent !== words) el.textContent = words;
    }
    const press = (el, state) => el.setAttribute('aria-pressed', String(state));
    const when = (record) =>
      at(book.run.start, record.t) +
      (book.samples.has(record.t) && urinary ? (record.pre ? t(' 직전', ' pre') : t(' 직후', ' post')) : '');
    let urinary = false;
    function time() {
      const d = st.depth;
      if (book?.run !== st.result.current) {
        book = Signals.source(st.result.current);
        // Recalculating a scenario must not silently compare with the old run.
        if (d.held?.t > book.run.n) d.held = null;
        oldPlot = latest = shape = '';
      }
      if (st.minute !== d.preAt || !book.samples.has(st.minute)) d.preAt = null;
      return book.volume(st.minute, st.minute === d.preAt);
    }
    function reset() {
      book = live = desc = curve = reference = outlined = shape = oldPlot = latest = items = null;
      urinary = false;
    }
    let changes = [],
      cycle = null;
    function cycleReadout(part, now, ref) {
      cycle = Signals.cycle(part, book.run, now, ref);
      ui.cycle.hidden = !cycle;
      if (!cycle) return;
      const heart = cycle.key === 'beat';
      const label = heart ? t('좌심실 추정 부피', 'Modeled LV volume') : t('들숨 증가량', 'Inspired volume');
      const ml = (v) => value('stored', v, 1) + ' mL';
      const phase = value('steps', 100 * cycle.phase, 1) + '%';
      text(ui.title, label);
      ui.phase.value = Math.round(cycle.phase * 1000);
      ui.phase.setAttribute(
        'aria-label',
        heart ? t('심장 주기', 'Cardiac phase') : t('호흡 주기', 'Breathing phase'),
      );
      ui.phase.setAttribute('aria-valuetext', phase + ' · ' + ml(cycle.current));
      text(ui.phasevalue, ml(cycle.current) + ' · ' + phase);
      text(ui.phaseprior, t('기준 ', 'Ref ') + ml(cycle.prior));
      text(
        ui.physics,
        heart
          ? t(
              '평균 박출률을 가정한 추정치입니다. 심장 표면은 수축 시점만 따릅니다.',
              'Uses a fixed ejection fraction. The surface tracks contraction timing only.',
            )
          : cycle.clipped
            ? t('폐의 화면 팽창은 2,500 mL까지만 반영됩니다.', 'Lung expansion is drawn up to 2,500 mL.')
            : t('두 폐를 합친 날숨 끝 대비 변화입니다.', 'Both lungs combined, relative to end expiration.'),
      );
      tools.cycle.title = heart
        ? t(
            '호흡을 고정하고 이완기 말과 수축기 말을 비교',
            'Compare end diastole with end systole at fixed respiration',
          )
        : t(
            '박동을 고정하고 날숨 끝과 들숨 끝을 비교',
            'Compare end expiration with end inspiration at a fixed heartbeat phase',
          );
    }
    // A changing contextual signal does not itself imply a deformation.
    // Isolate each physical input at the current values of the other two.
    function drivers(ray, part, now, ref) {
      const items = [];
      if (now.breath !== ref.breath || now.tidal !== ref.tidal)
        items.push(['breathing', { breath: ref.breath, tidal: ref.tidal }]);
      if (part.layer === 6 && now.beat !== ref.beat) items.push(['contraction', { beat: ref.beat }]);
      if (urinary && now.volume !== ref.volume) items.push(['filling', { volume: ref.volume }]);
      return items
        .filter(
          ([, input]) => items.length === 1 || ray.alternative(part.key, { ...now, ...input }).shift > 1e-7,
        )
        .map(([key]) => key);
    }
    function sync(part, ray) {
      const d = st.depth;
      const options = Signals.channels(part);
      const transfer = d.context?.key === part.key ? d.context.signal : null;
      if (transfer && !options.includes(transfer)) options.push(transfer);
      const group = options.join('/');
      if (group !== items) {
        items = group;
        if (d.group !== group || !options.includes(d.signal)) d.signal = transfer ?? options[0];
        d.group = group;
        ui.channel.replaceChildren(
          ...options.map((key) => new Option(Signals.description(key, st.l).name, key)),
        );
      }
      const key = d.signal;
      urinary = part.group === 'urinary';
      const pre = st.minute === d.preAt;
      live = book.read(key, st.minute, pre, st.beat, st.breath, d.held);
      const { ref, at: now, current, prior, event, delta } = live;
      desc = Signals.description(key, st.l);
      const { name, unit, digits, scope } = desc;
      curve = book.series(key);
      ui.channel.value = key;
      const short = (v) => (v == null ? '—' : value(key, v, digits));
      const num = (v) => (v == null ? '—' : short(v) + ' ' + unit);
      const compact = now.pre
        ? t('배뇨 직전', 'Pre-void')
        : event && urinary
          ? t('배뇨 직후', 'Post-void')
          : '';
      const prefix = compact && urinary ? compact : scope;
      text(ui.gauge.children[0], prefix + ' · ' + name);
      text(ui.gauge.children[1], num(current));
      const paired = delta == null ? null : pairedValues(key, prior, current, digits);
      const change = paired ? paired.delta + ' ' + unit : '—';
      const label = when(ref);
      text(
        ui.gauge.children[2],
        paired
          ? label + '  ' + paired.delta
          : urinary
            ? current == null
              ? t('저장액 없음', 'No stored fluid')
              : t('기준 농도 없음', 'No reference concentration')
            : current == null
              ? t('이전 구간 없음', 'No earlier interval')
              : t('기준 구간 없음', 'No reference interval'),
      );
      text(ui.scope, scope);
      text(ui.at, when(now));
      text(ui.pinned, label);
      text(ui.current, num(current));
      text(ui.prior, num(prior));
      const what = live.pair
        ? now.pre
          ? t('직후 대비', 'Change vs post-void')
          : t('직전 대비', 'Change vs pre-void')
        : t('기준과 차이', 'Change from reference');
      text(ui.change, what + '   ' + change);
      press(tools.hold, !!d.held);
      text(
        tools.hold.querySelector('svg')?.nextSibling ?? tools.hold,
        d.held ? t('고정 해제', 'Unpin') : t('기준 고정', 'Pin'),
      );
      tools.hold.setAttribute('aria-label', d.held ? t('고정 해제', 'Unpin') : tools.hold.title);
      tools.peak.disabled = !curve.peak;
      tools.peak.title = curve.peak ? when(curve.peak) + ' · ' + num(curve.peak.x) : '';
      ui.clock.max = book.run.n;
      ui.clock.value = st.minute;
      ui.clock.setAttribute('aria-valuetext', when(now) + ' · ' + num(current));
      tools.pre.hidden = tools.post.hidden = !event;
      tools.visit.hidden = !book.samples.size || (book.samples.size === 1 && !!event);
      ui.void.hidden = !urinary || !book.samples.size;
      press(tools.pre, pre);
      press(tools.post, !pre);
      ui.event.hidden = !urinary || !event;
      if (urinary && event) {
        const line =
          event.mgDl == null
            ? t('시료 없음', 'No sample')
            : t('배출액 ', 'Sample ') +
              value('stored', event.ml, 1) +
              ' mL · ' +
              value('sugar', event.mg, 2) +
              ' mg · ' +
              value('concentration', event.mgDl, 2) +
              ' mg/dL';
        text(ui.event, line);
      }
      const out = (v) => v < S.Urinary.low || v > S.Urinary.high;
      let note = '';
      if (urinary && (out(now.volume) || out(ref.volume)))
        note = t(
          '40~550 mL 밖에서는 모형 크기만 한계값에 고정됩니다.',
          'Mesh volume is limited to 40–550 mL. Readings retain the actual simulated volumes.',
        );
      if (urinary && (current == null || prior == null))
        note = t('빈 방광의 농도는 정의되지 않습니다. ', 'An empty bladder has no concentration. ') + note;
      if (!urinary && ['filtered', 'reabsorbed', 'excreted'].includes(key) && (!st.minute || !ref.t))
        note = t(
          '시작 직전의 1분은 시뮬레이션하지 않습니다.',
          'There is no interval before the first minute.',
        );
      if (key === 'glucoseLoss' || key === 'diuresis' || key === 'voided')
        note = st.l.info(key) + (note ? ' ' + note : '');
      if (d.held && !note)
        note = t(
          '고정한 시각과 위상을 현재 일정에서 비교합니다.',
          'Comparing the pinned minute and motion phase in this run.',
        );
      text(ui.bound, note);
      ui.bound.hidden = !note;
      const allow =
        (d.held || live.pair || part.layer === 5 || part.layer === 6 || part.key === 'FJ3149') &&
        part.layer !== 0;
      const meshKey = [
        part.key,
        now.beat,
        now.breath,
        now.tidal,
        now.volume,
        ref.beat,
        ref.breath,
        ref.tidal,
        ref.volume,
        !!allow,
      ].join('/');
      if (meshKey !== shape) {
        shape = meshKey;
        reference = allow ? ray.alternative(part.key, ref) : null;
        changes = reference?.shift > 0.00005 ? drivers(ray, part, now, ref) : [];
        outlined = false;
      }
      const moved = reference?.shift > 0.00005;
      const show = !!moved && d.overlap !== false;
      ui.ghost.hidden = !allow;
      press(tools.ghost, d.overlap !== false);
      const shift = reference?.shift * 1000;
      text(
        ui.shift,
        moved
          ? t('표면 최대 이동 ', 'Max vertex shift ') + shift.toFixed(1) + ' mm'
          : t('표면 이동 0.05 mm 이하', 'Shift ≤ 0.05 mm'),
      );
      const kinds = {
        breathing: t('호흡', 'breathing'),
        contraction: t('심장 수축', 'cardiac contraction'),
        filling: t('방광 충만도', 'bladder filling'),
      };
      text(
        ui.reason,
        changes.length
          ? t('표면에 반영된 변화 · ', 'Motion from ') + changes.map((key) => kinds[key]).join(' + ')
          : '',
      );
      ui.reason.hidden = !changes.length;
      cycleReadout(part, now, ref);
      ui.legend.hidden = !show;
      let source = label;
      if (cycle && now.t === ref.t && now[cycle.key] !== ref[cycle.key]) {
        const phase = ref[cycle.key] % 1;
        const heart = cycle.key === 'beat';
        source =
          phase === 0
            ? heart
              ? t('이완기 말', 'End diastole')
              : t('날숨 끝', 'End expiration')
            : Math.abs(phase - cycle.peak) < 1e-6
              ? heart
                ? t('수축기 말', 'End systole')
                : t('들숨 끝', 'End inspiration')
              : (heart ? t('심장 주기 ', 'Cardiac phase ') : t('호흡 주기 ', 'Breath phase ')) +
                value('steps', 100 * phase, 1) +
                '%';
      }
      text(ui.legend, t('기준 윤곽  ', 'Outline  ') + source);
      latest = show;
    }
    function annotate(g, f, w, h, top) {
      if (!live || !book) return;
      if (latest && reference) {
        const stamp = [w, h, top, f.x, f.y, f.scale, ...f.m].join('/');
        if (outlined?.stamp !== stamp) {
          outlined = { stamp, grid: Outline.mask(reference, f, w, h, top, 1.55) };
        }
        Outline.draw(g, outlined.grid);
      }
      const state = [
        ui.chart.clientWidth,
        ui.chart.clientHeight,
        devicePixelRatio,
        live.key,
        live.at.t,
        live.at.pre,
        live.ref.t,
        live.ref.pre,
      ].join('/');
      if (state === oldPlot) return;
      const box = context(ui.chart);
      if (!box) return;
      oldPlot = state;
      plot(box);
    }
    function plot({ g, w, h }) {
      const { n, start } = book.run;
      const { points, low, high } = curve;
      const { current, prior } = live;
      const X = (v) => 8 + ((w - 16) * v) / Math.max(1, n);
      const Y = (v) => (high === low ? (h - 17) / 2 : h - 24 - ((h - 33) * (v - low)) / (high - low));
      const line = (x, y, a, b, c, l = 1) => {
        g.strokeStyle = c;
        g.lineWidth = l;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(a, b);
        g.stroke();
      };
      const marker = (t, v, c) => {
        const x = X(t);
        line(x, 4, x, h - 18, c);
        if (v == null) return;
        g.lineWidth = 2;
        g.strokeStyle = c;
        g.fillStyle = '#102334';
        g.beginPath();
        g.arc(x, Y(v), 3.6, 0, 2 * Math.PI);
        g.fill();
        g.stroke();
      };
      for (let j = 0; j < 3; j++) line(8, 9 + ((h - 33) * j) / 2, w - 8, 9 + ((h - 33) * j) / 2, '#41657870');
      for (const minute of book.samples.keys())
        if (urinary) line(X(minute), 4, X(minute), h - 16, '#dca8f496', 1.5);
      g.lineWidth = 1.8;
      g.strokeStyle = '#74dacc';
      g.beginPath();
      let breakLine = true;
      for (const { t, x } of points) {
        if (x == null) {
          breakLine = true;
          continue;
        }
        if (breakLine) g.moveTo(X(t), Y(x));
        else g.lineTo(X(t), Y(x));
        breakLine = false;
      }
      g.stroke();
      marker(live.ref.t, prior, '#ffd381');
      marker(live.at.t, current, '#9affea');
      g.fillStyle = '#abc9db';
      g.font = '11px system-ui';
      g.textAlign = 'left';
      g.fillText(at(start, 0), 6, h - 3);
      g.textAlign = 'right';
      g.fillText(at(start, n), w - 6, h - 3);
    }
    function jump(q, phase = false) {
      const d = st.depth;
      st.motion = false;
      if (phase) {
        st.beat = q.beat;
        st.breath = q.breath;
      }
      d.preAt = q.pre ? q.t : null;
      actions.setTime(q.t);
    }
    function command(k) {
      if (k === 'cycle' && cycle) {
        const key = cycle.key;
        st.depth.held = { ...live.at, [key]: 0 };
        st.depth.overlap = true;
        st.motion = false;
        st[key] = cycle.peak;
      } else if (k === 'pre' || k === 'post') {
        if (!live.event) return false;
        jump({ t: st.minute, pre: k === 'pre' });
      } else if (k === 'visit') {
        const visits = [...book.samples.keys()];
        if (!visits.length) return false;
        jump({ t: visits.find((q) => q > st.minute) ?? visits[0], pre: true });
      } else if (k === 'peak' && curve.peak) jump(curve.peak);
      else if (k === 'restore') jump(live.ref, true);
      else if (k === 'ghost') st.depth.overlap = st.depth.overlap === false;
      else if (k === 'hold') st.depth.held = st.depth.held ? null : { ...live.at };
      else return false;
      return true;
    }
    function slider(el) {
      if (el === ui.channel) st.depth.signal = el.value;
      else if (el === ui.phase && cycle) {
        st.motion = false;
        st[cycle.key] = el.valueAsNumber / 1000;
      } else if (el === ui.clock) jump({ t: el.valueAsNumber, pre: false });
      else return false;
      return true;
    }
    function info() {
      return live
        ? {
            ...live,
            held: !!st.depth.held,
            volume: live.at.volume,
            unit: desc.unit,
            peak: curve.peak,
            movementMm: reference ? reference.shift * 1000 : null,
            outline: !!latest,
            active: live.event && urinary ? (live.at.pre ? 'pre' : 'post') : 'current',
            changes,
            cycle,
            scope: desc.id,
          }
        : null;
    }
    return { time, sync, command, slider, annotate, reset, info };
  }
  S.DepthReading = Object.freeze({ field, board, create });
})(globalThis.HWMStudio);
