/* One control surface for the optical frame. Distance and breath time have
 * independent play controls. Editing a curve never advances the camera. */
(function (S) {
  'use strict';
  const A = S.AirwayNavigation,
    T = S.AirwayTravel;
  function create({ root, el, btn, c, t, l, scene, ui, refresh, pause, notice }) {
    const lang = S.AirwayMarkup.labels(t),
      view = c.view;
    const original = el('screen').getAttribute('aria-label');
    const say = (a, text) => {
      if (a.textContent !== text) a.textContent = text;
    };
    const toggle = (key, ok) => btn(key).setAttribute('aria-pressed', String(!!ok));
    const option = (id, value) => {
      if (el(id).value !== String(value)) el(id).value = String(value);
    };
    const title = (key, v) => {
      btn(key).title = v;
      btn(key).setAttribute('aria-label', v);
    };
    const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let space,
      rider,
      g,
      n,
      last = 0,
      oldPath,
      oldLobe,
      oldMoving,
      resume,
      first = true;
    const active = () => view.layer === 'inside';
    const running = () => active() && n.goal != null;
    function sync() {
      if (view.selected !== n.path.lobe) {
        view.selected = n.path.lobe;
        ui.layers();
      }
      const path = n.path;
      if (path !== oldPath) {
        const list = g.byLobe[path.lobe];
        if (oldLobe !== path.lobe) {
          el('aw-tip').replaceChildren(...list.map((p, i) => new Option(`${i + 1} / ${list.length}`, p.id)));
          oldLobe = path.lobe;
        }
        option('aw-tip', path.id);
        el('distance').max = path.end;
        el('mm').max = path.end.toFixed(1);
        el('aw-stops').replaceChildren(
          ...A.stops(path)
            .slice(1, -1)
            .map((v) => {
              const tick = document.createElement('i');
              tick.style.left = (100 * v) / path.end + '%';
              return tick;
            }),
        );
        say(el('aw-route'), l.lobes[path.lobe] + ' · ' + (list.indexOf(path) + 1) + ' / ' + list.length);
        say(el('aw-count'), path.end.toFixed(1) + ' mm');
        oldPath = path;
      }
      option('aw-mode', n.mode);
      toggle('aw-tracers', n.air);
      toggle('aw-measure', n.measure);
      toggle('aw-clearview', n.minimal);
      title('aw-clearview', n.minimal ? t('안내 보이기', 'Show guides') : t('안내 숨기기', 'Hide guides'));
      root.dataset.guides = String(!n.minimal);
      root.dataset.measure = String(n.measure);
      root.dataset.insideMode = String(n.mode);
      btn('aw-clear').disabled = !n.pins.length;
    }
    function place(d) {
      if (!Number.isFinite(d)) return;
      if (d > n.path.end + 0.051 || d < 0)
        notice(
          t('선택한 경로의 범위로 맞췄습니다. ', 'Clipped to the route. ') +
            '0 – ' +
            n.path.end.toFixed(1) +
            ' mm',
        );
      rider.seek(d);
    }
    function enter(q = {}) {
      const already = active();
      // Only the nearest ancestor on the reference tree has an inner view.
      let id = view.focus,
        distal = false;
      while (!already && id >= S.AirwayData.nodes) {
        id = scene.node(id)?.up || 0;
        distal = true;
      }
      if (!space) {
        space = S.AirwayViewport.create(el('lumen'), el('overlay'), scene, refresh);
        rider = space.rider;
        g = rider.graph;
        n = rider.nav;
      }
      if (!already && (!resume || resume !== view.station || n.path.lobe !== view.selected)) {
        rider.open(id, view.selected);
        rider.measure(false);
      }
      if (q.lobe != null) rider.head(g.choose(0, q.lobe, n.path));
      if (q.distance != null) place(q.distance);
      if (q.mode != null) n.mode = q.mode;
      if (distal)
        notice(
          t(
            '추정 가지에 연결된 참조 경로로 이동했습니다.',
            'Moved to the nearest parent on the reference airway.',
          ),
        );
      view.layer = 'inside';
      view.track = false;
      view.selected = n.path.lobe;
      el('lobe').options[0].disabled = true;
      el('screen').setAttribute('aria-label', lang.keys);
      say(el('caution'), lang.note);
      ui.layers();
      if (!already) ui.tab('route');
      sync();
      refresh();
    }
    function leave() {
      rider.stop();
      const at = T.station(n.path, n.d);
      // Keep the point inside its segment. Rounding to the nearest node
      // would move the locator and change the displayed arc length.
      view.focus = at.edge.id;
      view.station = {
        id: at.edge.id,
        t: at.t,
        x: at.point[0],
        y: at.point[1] + S.AirwayJoint.y,
        z: at.point[2],
        distance: n.d,
        remaining: n.path.ids.slice(at.i + 1),
      };
      view.selected = n.path.lobe;
      view.zoom = Math.min(view.zoom, 1.18);
      resume = view.station;
      el('lobe').options[0].disabled = false;
      el('screen').setAttribute('aria-label', original);
      say(el('caution'), l.note);
      root.dataset.gliding = 'false';
      notice();
    }
    function destination(path) {
      notice();
      if (rider.head(path))
        notice(t('두 경로가 갈라지는 곳으로 돌아왔습니다.', 'Returned to the shared fork.'));
      sync();
      refresh();
    }
    function choose(id) {
      if (id >= 0) destination(g.choose(0, id, n.path));
      else option('lobe', n.path.lobe);
    }
    function pick(e) {
      if (n.measure) pause();
      space.pick(e);
      sync();
      refresh();
    }
    function pin() {
      if (!n.measure) rider.measure(true);
      n.minimal = false;
      const r = el('overlay').getBoundingClientRect();
      pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    }
    function move(value, preview) {
      rider.seek(n.d + value);
      refresh(preview);
    }
    function play() {
      last = performance.now();
      rider.sweep();
    }
    function action(key) {
      const id = key.slice(3);
      notice();
      if (id === 'play') play();
      else if (id === 'prev' || id === 'next') {
        last = performance.now();
        rider.step(id === 'next' ? 1 : -1, !reduced());
      } else if (id.startsWith('choice-') || id.startsWith('alt-')) {
        last = performance.now();
        rider.branch(Number(id.at(-1)), !reduced());
      } else if (id === 'back') rider.lookBack();
      else if (id === 'reset') rider.home();
      else if (id === 'tracers') n.air = !n.air;
      else if (id === 'measure') {
        n.minimal = false;
        rider.measure(!n.measure);
        if (n.measure) {
          pause();
          rider.stop();
        }
      } else if (id === 'clear') rider.measure(true);
      else if (id === 'center') return pin();
      else if (id === 'clearview') n.minimal = !n.minimal;
      sync();
      refresh();
    }
    function keyboard(e) {
      if (!active() || e.target !== el('screen') || e.altKey || e.ctrlKey || e.metaKey) return false;
      const k = e.key.toLowerCase(),
        inc = e.shiftKey ? 10 : 2.5;
      const operations = {
        arrowup: () => move(inc, true),
        w: () => move(inc, true),
        arrowdown: () => move(-inc, true),
        s: () => move(-inc, true),
        pageup: () => action('aw-next'),
        pagedown: () => action('aw-prev'),
        home: () => place(0),
        end: () => place(n.path.end),
        m: () => action('aw-measure'),
        1: () => action('aw-alt-0'),
        2: () => action('aw-alt-1'),
        enter: pin,
        b: () => action('aw-back'),
        g: () => action('aw-play'),
        a: () => rider.aim(-0.13, 0),
        d: () => rider.aim(0.13, 0),
        i: () => rider.aim(0, 0.13),
        k: () => rider.aim(0, -0.13),
      };
      if (!Object.hasOwn(operations, k)) return false;
      e.preventDefault();
      if (!e.repeat || !['g', 'enter', 'b', 'm', '1', '2', 'pageup', 'pagedown'].includes(k)) operations[k]();
      refresh(e.repeat);
      return true;
    }
    function change(a) {
      if (!active()) return;
      if (a.id === 'xp-aw-tip') destination(g.paths[Number(a.value)]);
      if (a.id === 'xp-aw-mode') {
        n.mode = Number(a.value);
        sync();
        refresh();
      }
      if (a.id === 'xp-mm') {
        place(a.valueAsNumber);
        a.value = n.d.toFixed(1);
        refresh();
      }
    }
    function tick(stamp) {
      if (!running()) return;
      rider.tick((stamp - last) / 1000);
      last = stamp;
    }
    function paint(moving) {
      first = false;
      return space.draw(c.run, c.time, moving);
    }
    return {
      active,
      enter,
      leave,
      paint,
      first: () => first,
      action,
      choose,
      keyboard,
      pick,
      move,
      place,
      change,
      running,
      tick,
      reset: () => rider.home(),
      stop: () => rider?.stop(),
      aim: (x, y) => rider.aim(x, y),
      zoom: (k) => rider.zoom(k),
      read: (frame) =>
        S.AirwayRead.update({
          root,
          el,
          btn,
          t,
          l,
          lang,
          n,
          g,
          frame,
          toggle,
          say,
          option,
          title,
          running,
          updatePlayback(value) {
            const changed = oldMoving !== value;
            oldMoving = value;
            return changed;
          },
        }),
      observation: () => active() && space?.observation(),
      dispose: () => space?.dispose(),
    };
  }
  S.AirwayControls = Object.freeze({ create });
})(globalThis.HWMStudio);
