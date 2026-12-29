/* One local clock drives geometry, tracers, charts, readouts and reports.
 * Only the explicit Apply time action hands a preview back to the day. */
(function (S) {
  'use strict';
  const M = S.ExpirationModel,
    I = S.ExpirationInput,
    A = S.ExpirationScene,
    F = S.ExpirationFiles,
    D = S.ExpirationData;
  function create(root, { t }, { save, start = {}, daily = null }) {
    const base = S.ExpirationUI.labels(t);
    const l = daily ? S.TidalUI.labels(t, base) : base;
    const el = (id) => root.querySelector('#xp-' + id),
      btn = (id) => root.querySelector('[data-xp="' + id + '"]');
    const abort = new AbortController(),
      { signal } = abort;
    const on = (node, name, action) => node.addEventListener(name, action, { signal });
    const c = {
      view: A.initial(),
      daily: daily ? S.TidalRead.origin(daily) : null,
      method: 'joint',
      config: { penalty: {} },
      state: I.start(),
      time: 0.17,
      rate: false,
      large: false,
      playing: false,
      tab: 'edit',
      run: null,
      kind() {
        return ['memory', 'blend'].includes(c.method) ? 'history' : c.method;
      },
      custom() {
        const k = c.kind(),
          m = D.training[k];
        const mix = c.method === 'memory' ? 'alpha' : c.method === 'blend' ? 'blend' : null;
        return (
          !!m &&
          ((c.config.penalty[k] ?? m.penalty) !== m.penalty ||
            (mix != null && (c.config[mix] ?? D[mix]) !== D[mix]))
        );
      },
    };
    if (daily) c.view.fine = false;
    const ui = S.ExpirationRead.create({ root, el, btn, t, l, c }),
      view = c.view;
    let disposed = false,
      raf = 0,
      still = 0,
      preview = false,
      last = 0,
      result,
      refined = 0,
      path = 0;
    const scene = A.create(el('mesh'), el('overlay'), () => refresh());
    const inside = S.AirwayControls.create({ root, el, btn, c, t, l, scene, ui, refresh, pause, notice });
    const tidal = daily
      ? S.TidalControls.create({ c, el, on, pause, seek, toggle, refresh, ui, notice, scene })
      : null;
    const duration = () => (daily ? c.run.seconds : 6);
    function notice(msg = '', error = false) {
      const panel = el('notice');
      panel.hidden = !msg;
      panel.textContent = msg;
      panel.dataset.error = String(error);
    }
    function paint(moving, exporting = false) {
      if (inside.active() && inside.first() && !exporting && !moving) {
        moving = true;
        clearTimeout(still);
        still = setTimeout(() => refresh(), 125);
      }
      result = inside.active() ? inside.paint(moving) : scene.draw(c.run, c.time, view, moving);
      if (result) {
        ui.clock(result);
        if (result.inside) inside.read(result.inside);
      }
      root.dataset.pending = String(moving);
      const resolution = inside.active() ? 2 : 1;
      if (result && refined < resolution) {
        refined = resolution;
        // CPU exteriors may enter the interior long after first paint. Keep
        // the embedded surface usable if the connection has since gone away.
        if (navigator.onLine === false) root.dataset.refinement = 'deferred';
        else {
          delete root.dataset.refinement;
          Promise.resolve(scene.refine(inside.active())).catch(() => {
            if (!disposed) root.dataset.refinement = 'unavailable';
          });
        }
      }
    }
    function tick(stamp) {
      raf = 0;
      if (disposed) return;
      if (c.playing) {
        const dt = Math.max(0, stamp - last) / 1000;
        last = stamp;
        c.time = Math.min(duration(), c.time + dt * Number(el('speed').value));
        if (c.time >= duration()) {
          c.playing = false;
          ui.play();
          preview = false;
        }
      }
      inside.tick(stamp);
      paint(c.playing || preview || inside.running());
      if (c.playing || inside.running()) raf = requestAnimationFrame(tick);
    }
    function refresh(moving = false) {
      if (disposed) return;
      clearTimeout(still);
      preview = moving;
      if (moving && !c.playing) still = setTimeout(() => refresh(), 125);
      root.dataset.pending = 'true';
      if (!raf) raf = requestAnimationFrame(tick);
    }
    function pause() {
      if (!c.playing) return;
      c.playing = false;
      ui.play();
    }
    function toggle() {
      if (c.playing) pause();
      else {
        if (c.time >= duration()) c.time = 0;
        last = performance.now();
        c.playing = true;
        ui.play();
      }
      refresh();
    }
    function seek(time, moving = false) {
      pause();
      c.time = daily ? time : Math.round(time * 1000) / 1000;
      refresh(moving);
    }
    function recalculate(moving = false) {
      c.run = M.run(c.state.inputs, c.method, c.config);
      ui.displays();
      refresh(moving);
    }
    function change(fn, moving = false) {
      try {
        const state = fn(c.state);
        pause();
        c.state = state;
        notice();
        recalculate(moving);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        ui.displays();
        notice(l.errors[e.message] || l.errors.bin, true);
      }
    }
    function chooseMethod(value) {
      c.method = value;
      el('trained').textContent = '';
      notice();
      recalculate();
    }
    function reset() {
      if (inside.active()) {
        inside.reset();
        refresh();
        return;
      }
      const { yaw, pitch, zoom } = A.initial();
      Object.assign(view, { yaw, pitch, zoom, track: false });
      refresh();
    }
    function clear() {
      view.focus = 0;
      view.station = null;
      if (view.track) reset();
    }
    function lobe(id) {
      if (inside.active()) return inside.choose(id);
      clear();
      view.selected = id;
      ui.layers();
      refresh();
    }
    function layer(id, q) {
      if (id === 'inside') return inside.enter(q);
      if (inside.active()) inside.leave();
      if (!['stream', 'tree'].includes(id)) clear();
      view.layer = id;
      ui.layers();
      refresh();
    }
    function pick(event) {
      if (!result) return;
      if (inside.active()) return inside.pick(event);
      const point = scene.pick(event);
      if (!point.node) {
        if (view.focus) {
          clear();
          refresh();
        } else lobe(point.lobe === view.selected ? -1 : point.lobe);
        return;
      }
      view.station = null;
      view.focus = point.node;
      refresh();
    }
    // Take a reproducible walk between terminal branches. Keep the selected lobe.
    function trace(next) {
      if (!['stream', 'tree'].includes(view.layer)) layer('stream');
      if (!scene.node(0)) paint(false);
      if (!scene.node(0)) return;
      if (next || !view.focus) {
        const tips = [];
        for (let i = 1, a; (a = scene.node(i)); i++) {
          if (a.lobe >= 0 && (view.selected < 0 || view.selected === a.lobe)) tips.push(i);
        }
        if (!tips.length) return;
        const j = Math.floor(tips.length * ((0.127 + path++ * 0.61803398875) % 1));
        view.station = null;
        view.focus = tips[j] === view.focus ? tips[(j + 1) % tips.length] : tips[j];
      }
      if (!next) focus();
      else refresh();
    }
    function focus() {
      if (!view.focus) return;
      view.track = true;
      view.zoom = Math.max(view.zoom, 2.85);
      refresh();
    }
    const motion = S.ExpirationGestures.attach({
      el,
      signal,
      view,
      refresh,
      pick,
      seek,
      scrubTime: tidal?.secondsAt,
      toggle,
      reset,
      inside,
    });
    function prompt(raw) {
      const q = I.parse(raw);
      change((state) => I.apply(state, q));
      if (q.error) return;
      if (q.layer) layer(q.layer, q);
      if (q.tab) ui.tab(q.tab);
    }
    function train() {
      const lambda = Number(el('lambda').value);
      const kind = c.kind();
      M.train(kind, lambda);
      c.config.penalty[kind] = lambda;
      recalculate();
      el('trained').textContent =
        l.methods[c.method] + ' · λ ' + lambda + ' · ' + t('계수 다시 계산 완료', 'Coefficients refit');
    }
    async function download(kind) {
      try {
        notice();
        if (kind === 'png') {
          pause();
          inside.stop();
          paint(false, true);
          const report = daily ? S.TidalFiles.report : F.report;
          const item = await report(
            el(inside.active() ? 'lumen' : 'mesh'),
            el('overlay'),
            c.run,
            view,
            result,
            l,
            t,
            daily ? c.daily : c.custom(),
          );
          if (!disposed) save(...item);
        } else {
          if (kind === 'csv' && inside.active() && !inside.observation()) paint(false, true);
          if (daily) save(...S.TidalFiles.file(c.run, inside.observation(), view));
          else save(...F.file(kind, c.state, c.run, c.config, inside.observation()));
        }
      } catch (e) {
        if (!disposed)
          notice(
            t(
              '파일을 만들 수 없습니다. 화면을 확인한 뒤 다시 시도하세요.',
              'Unable to save. Check the viewer and try again.',
            ),
            true,
          );
      }
    }
    const actions = {
      play: toggle,
      rewind: () => seek(0),
      camera: reset,
      in: () => motion.zoom(1.22),
      out: () => motion.zoom(1 / 1.22),
      turn: () => motion.rotate(Math.PI / 2, 0),
      route: () => trace(false),
      other: () => trace(true),
      focus,
      clear: () => {
        clear();
        refresh();
      },
      fine: () => {
        view.fine = !view.fine;
        if (!view.fine && view.focus >= S.AirwayData.nodes) clear();
        ui.layers();
        refresh();
      },
      clean: () => {
        c.large = !c.large;
        ui.layers();
        refresh();
      },
      reset: () => {
        el('prompt').value = '';
        change((s) => I.start(s.profile));
      },
      next: () => {
        change((s) => I.advance(s, c.run));
        seek(0.17);
      },
      numbers: () => {
        const n = el('numbers');
        n.hidden = !n.hidden;
        btn('numbers').setAttribute('aria-expanded', String(!n.hidden));
        if (!n.hidden) n.querySelector('input').focus();
      },
      fit: train,
      defaults: () => {
        c.config = { penalty: {} };
        chooseMethod(c.method);
      },
    };
    on(root, 'click', (e) => {
      const b = e.target.closest('[data-xp]');
      if (!b) return;
      const k = b.dataset.xp;
      if (daily && k.startsWith('td-')) tidal.action(k.slice(3));
      else if (Object.hasOwn(actions, k)) actions[k]();
      else if (k.startsWith('layer-')) layer(k.slice(6));
      else if (k === 'aw-return') layer('stream');
      else if (k.startsWith('aw-') && inside.active()) inside.action(k);
      else if (k.startsWith('lobe-')) {
        const i = Number(k.slice(5));
        lobe(i === view.selected ? -1 : i);
      } else if (k.startsWith('tab-')) {
        ui.tab(k.slice(4));
        if (result) ui.clock(result);
      } else if (k.startsWith('test-')) chooseMethod(k.slice(5));
      else if (k === 'flow' || k === 'volume') {
        if (daily) return tidal.setPlot(k);
        c.rate = k === 'flow';
        ui.chart();
        if (result) ui.clock(result);
      } else if (['model', 'python', 'csv', 'json', 'png'].includes(k)) download(k);
    });
    if (!daily)
      on(el('text'), 'submit', (e) => {
        e.preventDefault();
        prompt(el('prompt').value);
      });
    on(root, 'input', (e) => {
      const a = e.target;
      if (a.hasAttribute('data-bin')) change((s) => I.edit(s, Number(a.dataset.bin), a.valueAsNumber), true);
      else if (a.id === 'xp-shape') change((s) => I.shape(s, a.valueAsNumber / 100), true);
      else if (a.id === 'xp-horizon') seek(1 + a.valueAsNumber / 10, true);
      else if (a.id === 'xp-distance' && inside.active()) {
        inside.place(a.valueAsNumber);
        refresh(true);
      } else if (a.id === 'xp-time') seek((a.valueAsNumber / 1000) * (daily ? duration() : 1), true);
      else if (a.id === 'xp-opacity') {
        view.opacity = a.valueAsNumber / 100;
        refresh(true);
      } else if (a.id === 'xp-mix') {
        c.config[c.method === 'memory' ? 'alpha' : 'blend'] = a.valueAsNumber / 100;
        recalculate(true);
      }
    });
    on(root, 'change', (e) => {
      const a = e.target;
      if (a.hasAttribute('data-ml')) change((s) => I.edit(s, Number(a.dataset.ml), a.valueAsNumber));
      else if (a.id === 'xp-previous') change((s) => I.earlier(s, a.valueAsNumber));
      else if (a.id === 'xp-current') change((s) => I.current(s, a.valueAsNumber));
      else if (a.id === 'xp-profile') change(() => I.start(Number(a.value)));
      else if (a.id === 'xp-lobe') lobe(Number(a.value));
      else if (a.id === 'xp-stat' || a.id === 'xp-following') ui.review();
      else if (a.id === 'xp-method') chooseMethod(a.value);
      else if (a.id === 'xp-lambda')
        el('trained').textContent = t('재학습을 누르면 적용됩니다.', 'Press Refit to apply.');
      else if (a.type === 'range') refresh();
      else inside.change(a);
    });
    on(root, 'keydown', (e) => {
      if (e.key === 'Enter' && e.target.type === 'number') {
        e.preventDefault();
        e.target.blur();
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) {
        inside.stop();
        pause();
        refresh();
      }
    });
    on(window, 'online', () => {
      if (disposed || !root.dataset.refinement) return;
      refined = 0;
      refresh();
    });
    const observer = new ResizeObserver(() => {
      refresh();
      if (daily && c.tab === 'day') ui.day();
    });
    for (const id of ['screen', 'chart']) observer.observe(el(id));
    ui.tab(start.tab || (daily ? 'day' : 'edit'));
    ui.chart();
    ui.play();
    ui.layers();
    if (daily) tidal.measure();
    else recalculate();
    if (start.inside) layer('inside', daily?.route);
    if (daily) ui.tab(start.tab || 'day');
    if (!daily && start.text) {
      el('prompt').value = start.text;
      prompt(start.text);
    }
    return {
      dispose() {
        disposed = true;
        observer.disconnect();
        abort.abort();
        clearTimeout(still);
        cancelAnimationFrame(raf);
        result = null;
        inside.dispose();
        scene.dispose();
      },
    };
  }
  S.ExpirationLab = Object.freeze({ markup: S.ExpirationUI.markup, create });
})(globalThis.HWMStudio);
