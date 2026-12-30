/* Own a copy of the renal flux history. Only Return changes the minute
 * on the body. The alternative clocks and learned fits stay inside this lab. */
(function (S) {
  'use strict';
  const { clip, sides } = S.JetDraw,
    J = S.Jets;
  const fmt = (v, n = 2) => (v == null ? '—' : v.toFixed(n));
  const percent = (v) => (v == null ? '—' : fmt(v / 1000, 6) + ' % w/v');
  const pad = (x) => String(x).padStart(2, '0');
  function create(root, l, opts) {
    const { t } = l;
    const stop = new AbortController();
    const on = (el, event, fn, opt = {}) => el.addEventListener(event, fn, { ...opt, signal: stop.signal });
    const el = (k) => root.querySelector('#jt-' + k);
    function set(k, text) {
      const e = el(k);
      if (e.textContent !== text) e.textContent = text;
    }
    const pressed = (k, x) => el(k).setAttribute('aria-pressed', String(x));
    const ui = { root, on, el, set, pressed };
    const { run, save } = opts;
    const audit = S.Dynamics.metabolism(run),
      source = audit.renal;
    let plan = J.create(source, opts.changes);
    let at = clip(opts.minute * 60, 0, plan.end),
      tab = 'watch',
      detail = 'outlet',
      side = 'left';
    let target = null,
      track = true,
      u = 0.5,
      lockedU = 0.5,
      dye = false,
      vessels = true,
      marks = true,
      after = false;
    let disposed = false,
      frame = 0,
      motion = false,
      settle = 0,
      playing = false,
      prevMs = null,
      drag = null,
      lastWindow;
    let scene,
      lastT = -1,
      lastPlan,
      active,
      study = null,
      meal = null;
    const time = (z) => {
      const d = Math.round(z * 10);
      const m = Math.floor(d / 600),
        ds = d - m * 600;
      return opts.clock(m) + ':' + pad(Math.floor(ds / 10)) + '.' + (ds % 10);
    };
    const warning = run.events.some((e) => e.kind === 'meal' && e.amount > 160)
      ? t(
          '탄수화물 160 g을 넘는 식사가 있습니다. 비교 범위를 벗어나 개인 예측에 쓸 수 없습니다.',
          'A meal exceeds 160 g of carbohydrate. This extrapolation cannot predict personal results.',
        )
      : '';
    const stage = S.JetStage.create(ui, l, command, refresh);
    const grid = S.JetGrid.create(ui, l, params);
    const trace = el('trace'),
      cursor = el('timing');
    const flowTime = el('slider'),
      event = el('event');
    flowTime.max = plan.end;
    cursor.setAttribute('aria-valuemax', plan.end);
    el('rate').value = '1';
    set('start', opts.clock(0));
    set('end', opts.clock(plan.end / 60));
    set('note', warning);
    set('grid-warning', warning);
    const events = plan.alternative.events;
    event.innerHTML =
      S.JetMarkup.opt('', events.length ? t('배뇨 시각', 'Voids') : t('배뇨 없음', 'No void')) +
      events.map((x) => S.JetMarkup.opt(x.at, opts.clock(x.at / 60) + ' · ' + x.percent + '%')).join('');
    event.disabled = !events.length;
    function status(s) {
      set('status', s);
      el('status').hidden = !s;
    }
    function play(on) {
      playing = !!on;
      prevMs = null;
      set('play', playing ? t('일시 정지', 'Pause') : t('재생', 'Play'));
      pressed('play', playing);
    }
    function refresh(fast = false) {
      if (disposed) return;
      motion = fast === true;
      if (motion && !playing) {
        clearTimeout(settle);
        settle = setTimeout(() => refresh(), 185);
      }
      root.dataset.pending = 'true';
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function jump(seconds, fast = false, post = false) {
      target = null;
      after = post;
      play(false);
      at = clip(seconds, 0, plan.end);
      refresh(fast);
    }
    function params(changes) {
      play(false);
      target = null;
      after = false;
      plan = J.create(source, { ...plan.cfg, ...changes });
      refresh();
    }
    function panel(name) {
      play(false);
      target = null;
      const tube = name === 'tube';
      if (tube) detail = 'tube';
      tab = tube ? 'watch' : name;
      if (tab === 'study' && !study) study = S.SecondCup.create(ui, l, save);
      if (tab === 'meal' && !meal) {
        meal = S.JetMeal.create(ui, l, {
          ...opts,
          time,
          warning,
          audit,
          play,
          refresh,
          jump,
          status,
          clockState,
          replay,
          chooseSide: command,
        });
        for (const k of [
          'view-2',
          'view-3',
          'view-4',
          'view-5',
          'view-6',
          'j-graph',
          'd-matrix',
          'm-bars',
          'o-chart',
          'o-response',
        ])
          resize.observe(el(k));
      }
      for (const k of ['watch', 'grid', 'study', 'meal']) {
        pressed(k, tab === k);
        el(k + '-page').hidden = tab !== k;
      }
      root.dataset.tab = tab;
      el('live').hidden = tab === 'study';
      el('apply').hidden = tab === 'study';
      set(
        'source',
        tab === 'study'
          ? 'NHANES · 5,149'
          : tab === 'meal'
            ? t('가상 식사 표식 · 두 요관 모형', 'Virtual mark · Pulsed model')
            : t('오늘의 입력 · 가상 모델', 'Current day · Simulation'),
      );
      el('area').scrollTop = 0;
      if (tab === 'grid') after = false;
      status('');
      refresh();
    }
    // Prefer the selected parcel until it exits. The time always stays in
    // the current day, even if the first observed jet began before time zero.
    function pick(f) {
      const leg = f[side],
        list = leg.active;
      return (target && list.find((x) => x.pulse === target)) || list[0] || null;
    }
    function upcoming() {
      const list = plan[side].pulses;
      const valid = (p) => p.peak <= plan.end && p.launch >= 0;
      return list.find((p) => valid(p) && p.peak >= at - 1e-6) || list.findLast(valid);
    }
    function next(dir) {
      const q = plan[side].pulses;
      return dir > 0
        ? q.find((p) => p.peak > at + 1e-6 && p.peak <= plan.end)
        : q.findLast((p) => p.peak < at - 1e-6 && p.peak >= 0);
    }
    function replay(p, channel, start, fast = false) {
      // Pin a specific parcel even if the other side has an earlier jet.
      target = p;
      side = channel;
      track = true;
      after = false;
      at = clip(
        start ? p.launch + Math.min(0.15, plan.cfg.width * 0.05) : p.launch + plan.cfg.travel / 2,
        0,
        plan.end,
      );
      play(start);
      if (p.peak <= at || p.peak > plan.end) target = null;
      refresh(fast);
    }
    function clockState() {
      return { plan, at, after, side, active, u, target, playing, moving: playing || motion };
    }
    function read(needScene = true) {
      const f = plan.at(at);
      if (!f.bladder.event) after = false;
      active = pick(f);
      if (track) u = active ? (active.front + active.back) * 0.5 : 0.5;
      else u = lockedU;
      if (
        needScene &&
        (lastT !== at || lastPlan !== plan || scene?.glucose !== dye || scene?.after !== after)
      ) {
        scene = S.JetMesh.create(plan, f, { after, glucose: dye });
        scene.after = after;
        lastT = at;
        lastPlan = plan;
      }
      return f;
    }
    function visual(capture = false) {
      return stage.draw(scene, {
        side,
        active,
        detail,
        u,
        vessels,
        marks,
        capture,
        moving: !capture && (playing || motion),
      });
    }
    const pair = (label, value) => `<div class="jt-ref"><span>${label}</span><b>${value}</b></div>`;
    function summary(f) {
      const q = f.bladder,
        stock = after ? q.after : q.before,
        base = after ? f.fixed.after : f.fixed.before;
      const prefix = side === 'left' ? t('왼쪽', 'Left') : t('오른쪽', 'Right');
      set('volume', fmt(stock.ml));
      set(
        'pocket-when',
        q.event
          ? after
            ? t('배뇨 직후', 'After void')
            : t('배뇨 직전', 'Before void')
          : t('방광', 'Bladder'),
      );
      set('pocket-volume', fmt(stock.ml) + ' mL');
      set('pocket-sugar', stock.mgDl == null ? '—' : fmt(stock.mgDl, 4) + ' mg/dL');
      set('sugar', stock.mgDl == null ? '—' : fmt(stock.mgDl, 4) + ' mg/dL');
      set('percent', percent(stock.mgDl));
      set('mass', fmt(stock.mg, 4) + ' mg');
      set('reference', fmt(base.ml) + ' mL · ' + (base.mgDl == null ? '—' : fmt(base.mgDl, 4) + ' mg/dL'));
      const clamped = Math.abs(scene.state.shown - stock.ml) > 0.00001;
      set('clamp', clamped ? t('형상만 ', 'Shape only ') + fmt(scene.state.shown, 0) + ' mL' : '');
      set(
        'side-label',
        q.event
          ? after
            ? t('배뇨 직후', 'After void')
            : t('배뇨 직전', 'Before void')
          : t('두 요관 모형', 'Pulsed model'),
      );
      el('after').hidden = !q.event;
      set('after', after ? t('배뇨 전 보기', 'Before void') : t('배뇨 후 보기', 'After void'));
      set(
        'void',
        q.event ? `${t('배출', 'Void')} ${fmt(q.event.out.ml)} mL · ${fmt(q.event.out.mg, 4)} mg` : '',
      );
      for (const k of sides) {
        pressed(k, k === side);
        set('rate-' + k, fmt(f[k].flow.ml, 3) + ' mL/s');
      }
      const leg = f[side],
        p = active?.pulse;
      set('channel', prefix + ' · ' + t('요관', 'Ureter'));
      set('packet', active ? '#' + (p.index + 1) : t('이동 중인 묶음 없음', 'No packet in transit'));
      const path = scene[side];
      el('journey').style.setProperty('--u', fmt(u * 100, 2) + '%');
      el('journey').style.setProperty('--join', fmt(path.join * 100, 2) + '%');
      el('journey').style.setProperty('--tone', dye ? '#ffce8b' : S.JetDraw.colors[side]);
      el('journey').hidden = !active && detail !== 'tube';
      const later = next(1);
      el('parcel').innerHTML = active
        ? pair(t('한 묶음', 'Parcel'), fmt(p.ml, 3) + ' mL · ' + fmt(p.mg, 4) + ' mg') +
          pair(t('이번 도착량', 'Admitted'), fmt(active.left * 100, 1) + '%') +
          pair(t('분출 정점', 'Peak'), time(p.peak))
        : pair(t('다음 분출 정점', 'Next peak'), later ? time(later.peak) : '—');
      set(
        'p-origin',
        !active
          ? ''
          : p.from < 0
            ? t('시작 전 생성분 포함', 'Includes prior production')
            : t('생성', 'Formed') + ' ' + time(p.from) + ' – ' + time(p.to),
      );
      set(
        'how',
        dye
          ? t('포도당 농도가 높을수록 금색에 가까워집니다.', 'Higher glucose gives a more golden tint.')
          : t(
              '청록은 왼쪽, 파랑은 오른쪽입니다. 좌우는 몸 기준입니다.',
              'Teal marks the body’s left. Blue marks its right.',
            ),
      );
      el('balance').innerHTML = S.JetGrid.ledger(plan, f, l, after)
        .slice(2, 6)
        .map(([s, a]) => pair(s, fmt(a.ml, 3) + ' mL · ' + fmt(a.mg, 4) + ' mg'))
        .join('');
      set(
        'ledger',
        t('도착 전 합계', 'In transit') +
          '  ' +
          fmt(f.transit.ml, 3) +
          ' mL · ' +
          fmt(f.transit.mg, 4) +
          ' mg',
      );
      el('position').hidden = detail !== 'tube';
      el('u').value = Math.round(u * 1000);
      set('location', fmt(path.length * u, 1) + ' / ' + fmt(path.length, 1) + ' mm');
      pressed('lock', track);
      for (const k of ['whole', 'outlet', 'tube', 'kidney']) pressed(k, k === detail);
      pressed('vessels', vessels);
      pressed('marks', marks);
      pressed('dye', dye);
      el('follow').disabled = !upcoming();
      pressed('follow', !!target);
      el('pair').dataset.detail = detail;
    }

    function paint(ms) {
      frame = 0;
      if (disposed) return;
      if (tab !== 'study') {
        // A tour reads an absolute day position per frame. Set the pulse
        // before sampling the bilateral model so lens, HUD and ledger agree.
        const cue = tab === 'meal' ? meal.before(ms) : null;
        if (cue) {
          at = cue.at;
          after = cue.after;
          target = cue.route?.pulse ?? null;
          if (cue.route) {
            side = cue.route.side;
            track = true;
          }
        }
        if (playing) {
          if (prevMs != null)
            at = clip(at + Math.min(0.5, (ms - prevMs) / 1000) * Number(el('rate').value), 0, plan.end);
          prevMs = ms;
          const limit = tab === 'meal' ? meal.stopAt() : null;
          if (limit && at >= limit.to) {
            at = limit.to;
            after = limit.after;
            target = null;
            play(false);
          }
          if (target && at >= target.peak) {
            at = target.peak;
            target = null;
            detail = 'outlet';
            play(false);
          }
          if (at === plan.end) play(false);
        }
        // The meal view builds its own marked geometry. Do not build
        // a second invisible urinary surface for each movie frame.
        const f = read(tab !== 'meal');
        if (tab === 'grid') grid.draw(plan, f);
        else if (tab === 'meal') meal.draw(clockState());
        else {
          summary(f);
          visual();
        }
        const stamp = time(at);
        set('time', stamp);
        flowTime.value = at;
        cursor.setAttribute('aria-valuenow', at.toFixed(3));
        for (const field of [flowTime, cursor]) field.setAttribute('aria-valuetext', stamp);
        root.dataset.second = String(at);
        el('prev').disabled = !next(-1);
        el('next').disabled = !next(1);
        lastWindow = cue ? null : S.JetDraw.trace(trace, plan, f, time, side, l, drag?.window);
        if (lastWindow) set('limit', t('유량', 'Flow') + ' 0 – ' + lastWindow.peak.toFixed(3) + ' mL/s');
        if (playing) refresh();
      }
      root.dataset.ready = 'true';
      root.dataset.pending = String(playing);
      root.dataset.detail = detail;
    }
    async function image() {
      const key = el('image');
      key.disabled = true;
      try {
        const f = read();
        const blob = await S.JetFiles.picture(
          visual(true),
          plan,
          f,
          after ? f.bladder.after : f.bladder.before,
          time,
          l,
          dye,
          warning,
          after,
          side,
        );
        if (!disposed) save(...blob);
      } catch (e) {
        if (!disposed) status(t('PNG를 저장할 수 없습니다.', 'PNG export failed.'));
      } finally {
        key.disabled = false;
        refresh();
      }
    }
    function command(k) {
      if (disposed) return;
      if (['watch', 'grid', 'study', 'meal'].includes(k)) return panel(k);
      if (tab === 'study') return study.command(k);
      if (tab === 'meal' && meal.command(k)) return;
      if (stage.command(k)) return;
      if (k === 'apply') return opts.apply(Math.round(at / 60));
      if (k === 'play') {
        if (at >= plan.end && !playing) at = 0;
        play(!playing);
      } else if (k === 'less' || k === 'more') return jump(at + (k === 'less' ? -1 : 1));
      else if (k === 'prev' || k === 'next') {
        const dest = next(k === 'prev' ? -1 : 1);
        if (dest) return jump(dest.peak);
      } else if (k === 'after') {
        play(false);
        after = !after;
      } else if (k === 'dye') dye = !dye;
      else if (k === 'marks') marks = !marks;
      else if (k === 'vessels') vessels = !vessels;
      else if (k === 'lock') {
        track = !track;
        lockedU = u;
        target = null;
      } else if (k === 'defaults') return params(J.defaults);
      else if (k === 'sync') return params({ phaseL: 0, phaseR: 0 });
      else if (k === 'inspect') return panel('watch');
      else if (sides.includes(k)) {
        target = null;
        side = k;
      } else if (k === 'follow') {
        if (target) {
          target = null;
          play(false);
        } else {
          const item = upcoming();
          if (!item) return;
          detail = 'tube';
          replay(item, side, true);
        }
        pressed('follow', !!target);
      } else if (['outlet', 'tube', 'kidney', 'whole'].includes(k)) {
        detail = k;
        target = null;
      } else if (k === 'image') {
        play(false);
        return image();
      } else if (['csv', 'grid-save', 'ledger-save'].includes(k)) {
        play(false);
        const f = read();
        save(...S.JetFiles.csv(k, plan, f, after, k === 'grid-save' ? plan.sweep(at) : []));
      }
      refresh();
    }
    on(root, 'click', (e) => {
      const b = e.target.closest('[data-jt]');
      if (b && !b.disabled) command(b.dataset.jt);
    });
    on(el('u'), 'input', (e) => {
      lockedU = Number(e.target.value) / 1000;
      target = null;
      track = false;
      refresh(true);
    });
    on(el('u'), 'change', () => refresh());
    on(flowTime, 'input', () => jump(+flowTime.value, true));
    on(flowTime, 'change', () => jump(+flowTime.value));
    on(event, 'change', () => {
      if (event.value !== '') jump(+event.value);
      event.value = '';
    });
    function point(e) {
      const r = trace.getBoundingClientRect();
      const q = drag.window;
      let z = q.start + S.JetDraw.localX(r.width, e.clientX - r.left) * q.span;
      for (const e of events) if (Math.abs(e.at - z) < (3 * q.span) / (r.width - 52)) z = e.at;
      jump(Math.round(z * 10) / 10, true);
    }
    on(cursor, 'pointerdown', (e) => {
      if (e.button || drag || !lastWindow) return;
      cursor.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, window: lastWindow };
      point(e);
    });
    on(cursor, 'pointermove', (e) => {
      if (e.pointerId === drag?.id) point(e);
    });
    on(cursor, 'lostpointercapture', (e) => {
      if (e.pointerId === drag?.id) {
        drag = null;
        refresh();
      }
    });
    on(root, 'keydown', (e) => {
      if (tab === 'study' || e.ctrlKey || e.metaKey || e.altKey) return;
      const v = e.target;
      if (
        v === cursor &&
        ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)
      ) {
        const sign = ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1;
        jump(
          e.key === 'End'
            ? plan.end
            : e.key === 'Home'
              ? 0
              : Math.round((at + (e.shiftKey ? 1 : 0.1) * sign) * 10) / 10,
          true,
        );
      } else if ((v === cursor || v === flowTime || v.classList.contains('jt-view')) && e.key === ' ')
        command('play');
      else return;
      e.stopPropagation();
      e.preventDefault();
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) {
        play(false);
        refresh();
      }
    });
    const resize = new ResizeObserver(() => refresh());
    for (const k of ['view-0', 'view-1', 'timing']) resize.observe(el(k));
    panel(['map', 'journey', 'dwell', 'body', 'tour', 'compare'].includes(opts.tab) ? 'meal' : (opts.tab ?? 'watch'));
    return {
      minute: () => Math.round(at / 60),
      info: () => (tab === 'meal' ? meal.info() : stage.info()),
      dispose() {
        disposed = true;
        stop.abort();
        clearTimeout(settle);
        cancelAnimationFrame(frame);
        resize.disconnect();
        stage.dispose();
        meal?.dispose();
      },
    };
  }
  S.JetLab = Object.freeze({ create, markup: S.JetMarkup.markup });
})(globalThis.HWMStudio);
