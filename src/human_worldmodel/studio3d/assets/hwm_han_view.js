/* One off-line walk in the native apartment dialog. The map, the camera,
 * the cursor and the trial all use a distance along the same polyline. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const P = S.HanParks,
    R = S.HanRoute,
    C = S.HanCamera,
    M = S.HanMap,
    U = S.HanControls;
  const { clamp, gap } = P;
  const { icon, button, ms, distance, dest } = U;
  const names = ['nodeul', 'seonyudo'];
  const controls = ['orbit', 'eye', 'follow', 'map'];
  const clocks = [480, 780, 1121, 1220];
  const pi = Math.PI;
  const replaceHash = (hash) => {
    try {
      root.history.replaceState(root.history.state, '', hash);
    } catch {
      /* An opaque file export may keep the original hash. */
    }
  };
  function create({ scope, day, l, park, minutes, spot, light: initialLight, save, back, record }) {
    const { t } = l;
    const panel = document.createElement('div');
    panel.id = 'hm-han';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', t('한강 산책', 'Han River walk'));
    panel.innerHTML = U.markup(t);
    scope.append(panel);
    const abort = new AbortController(),
      signal = abort.signal;
    const on = (target, k, fn, opts = {}) => target.addEventListener(k, fn, { ...opts, signal });
    const $ = (id) => panel.querySelector('#han-' + id);
    const btn = (k) => panel.querySelector('[data-han="' + k + '"]');
    const touch = $('touch'),
      pop = $('pop'),
      card = $('card'),
      canvas = $('gl'),
      overlay = $('plan');
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let g,
      trial,
      graph,
      camera,
      view,
      scene = null,
      flat = false,
      dead = false,
      requested = true;
    let selected = '',
      drawer = '',
      append = false,
      labels = true,
      clean = false;
    let nodes = [],
      vistas = [],
      clock = 0,
      light = -1,
      speed = 8,
      playing = false,
      manual = 0;
    let timer = 0,
      token = 0,
      drawId = 0,
      noticeId = 0,
      still = 0,
      prev = 0;
    let painted = '',
      lastDraw = -Infinity;
    let slow = false,
      rendered = false,
      settle = false,
      previous = '',
      lastTurn = '',
      transition = null;
    let startAt = null,
      didDrag = false,
      pinch = null,
      door = null,
      swaps = new Map();
    const pointers = new Map();
    function notice(message, delay = 3800) {
      clearTimeout(noticeId);
      $('alert').hidden = !message;
      $('alert').textContent = message;
      if (message)
        noticeId = setTimeout(() => {
          $('alert').hidden = true;
        }, delay);
    }
    const label = (p) => t(p.ko, p.en);
    const choice = (id) => g.names.find((n) => n.code === id);
    const lookout = () => vistas.find((n) => '@' + n.key === selected);
    const dayAt = () => day.start + trial.minute();
    const lightAt = () => (light < 0 ? dayAt() : clocks[light]);
    const minutesAt = () => l.at(day.start, trial.minute());

    let owned = '',
      opening = false;
    const hash = () => R.link(g, choice(selected), lookout(), light);
    function syncHash() {
      if (opening || signal.aborted) return;
      const next = hash();
      if (owned === next) return;
      // Respect navigation to another application panel while we close.
      if (owned && root.location.hash !== owned) return;
      if (root.location.hash !== next) replaceHash(next);
      owned = next;
    }
    function open(entry) {
      opening = true;
      owned = '';
      pause();
      dismiss(false);
      clean = false;
      flat = dead;
      requested = !dead;
      selected = '';
      light = entry.light ?? -1;
      transition = null;
      if (g?.key !== entry.park) load(entry.park, entry.minutes);
      else camera = C.initial(g);
      const spot = entry.spot;
      const vista = vistas.find((v) => R.spotCode(g, v) === spot);
      if (vista) observe(vista);
      else if (choice(spot)) focus(spot);
      // A direct visit should open at the selected view without a fly-over.
      if (transition) {
        camera = transition.to;
        transition = null;
      }
      if (!flat && !scene) openGL();
      opening = false;
      refresh(true);
      queue();
      touch.focus({ preventScroll: true });
    }
    const displayMode = () => (flat || !scene ? 'map' : camera.mode);
    const pressed = (key, value) => btn(key).setAttribute('aria-pressed', String(value));
    const mark = (key, caption, inner) => {
      const b = btn(key);
      b.title = caption;
      b.setAttribute('aria-label', caption);
      b.innerHTML = inner;
    };
    function disposeGL() {
      if (scene) scene.dispose();
      scene = null;
      painted = '';
      lastDraw = -Infinity;
    }
    function twoD() {
      disposeGL();
      dead = true;
      requested = false;
      flat = true;
      camera = C.initial(g);
      transition = null;
      const active = lookout() || choice(selected);
      if (active) {
        camera.center = active.anchor.slice();
        camera.zoom = lookout() ? 1.38 : 3.2;
      }
      $('busy').hidden = true;
      canvas.hidden = true;
      notice(t('이 기기에서 평면 지도로 산책할 수 있습니다.', 'This device can use the park map.'), 5100);
      queue();
    }
    function openGL() {
      clearTimeout(timer);
      const id = ++token;
      if (dead || flat || scene || !requested) return;
      $('busy').hidden = false;
      // Display a usable vector map first, even on slow software renderers.
      timer = setTimeout(() => {
        if (signal.aborted || id !== token || flat || dead) return;
        try {
          scene = S.HanRender.create(canvas, g);
          if (!scene) {
            twoD();
            return;
          }
          slow = scene.info().software;
          rendered = false;
          queue();
        } catch {
          twoD();
        }
      }, 65);
    }
    function positions() {
      const a = $('names');
      a.hidden = false;
      a.replaceChildren();
      nodes = [];
      const priority = g.nodeul
        ? [
            'stage',
            'yard',
            'wood',
            'sunset',
            'river',
            'bridge',
            'east',
            'cross',
            'ichon',
            'skyway',
            'roof',
            'hall',
            'terrace',
            'court',
          ]
        : [
            'white',
            'pond',
            'pavilion',
            'shade',
            'stage',
            'gate',
            'time',
            'view',
            'park',
            'water',
            'gallery',
            'ivy',
            'bamboo',
            'brick',
          ];
      for (const q of [...priority.map(choice), ...g.landmarks]) {
        const p = document.createElement(q.code ? 'button' : 'span');
        if (q.code) {
          p.type = 'button';
          p.dataset.han = 'pin-' + q.code;
          p.title = t('둘러보기', 'Look around') + ' · ' + label(q);
          p.className = 'han-name';
        } else p.className = 'han-far';
        p.textContent = label(q);
        a.append(p);
        nodes.push({ q, p, w: p.offsetWidth, h: p.offsetHeight });
      }
    }
    function placeLabels(orbit, marker) {
      const a = $('names');
      a.hidden = !!(clean || !labels || !orbit || transition || view.h < 360);
      if (a.hidden) return;
      const width = view.w,
        small = width < 670,
        top = small ? 116 : 76;
      const cut = small ? view.h - 169 : view.h - 130;
      const boxes = [
        [
          0,
          0,
          $('place').offsetWidth + (small ? 10 : 42),
          $('place').getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 13,
        ],
      ];
      if (marker && marker[2] > 0)
        boxes.push([marker[0] - 15, marker[1] - 19, marker[0] + 15, marker[1] + 17]);
      const near = !view.map && view.distance < 97;
      for (const item of nodes) {
        const { q, p } = item;
        const screen = view.project(q.anchor || q.p);
        if (!screen || near || selected === q.code || (small && !q.code)) {
          p.hidden = true;
          continue;
        }
        const [x, y] = screen;
        const h = item.h || 27,
          w = item.w || 84;
        const dx = w / 2 + 5,
          dz = q.code ? 19 : 3;
        const left = x - dx,
          right = x + dx,
          bottom = y - dz + 6,
          above = bottom - h - 8;
        const skip =
          left < 9 ||
          right > width - 13 ||
          above < top ||
          bottom > cut ||
          (right > width - 79 && bottom > view.h * 0.24 && above < view.h * 0.74) ||
          boxes.some(([a, b, c, d]) => left < c && right > a && above < d && bottom > b);
        p.hidden = skip;
        if (skip) continue;
        p.style.left = Math.round(x) + 'px';
        p.style.top = Math.round(y - dz) + 'px';
        boxes.push([left, above, right, bottom]);
      }
    }
    function load(k, n = null) {
      if (!names.includes(k)) throw new RangeError('park');
      pause();
      dismiss(false);
      notice('');
      // A path refers to this exact graph. Restore both together after a switch.
      if (g) swaps.set(g.key, { g, trial, append });
      disposeGL();
      transition = null;
      selected = '';
      if (swaps.has(k)) ({ g, trial, append } = swaps.get(k));
      else {
        g = P.create(k);
        trial = S.HanWalk.make(g, day, n);
        append = false;
      }
      camera = C.initial(g);
      vistas = S.HanDistrict.vistas(g);
      graph = M.create(g);
      panel.dataset.park = k;
      scope.dataset.park = k;
      for (const name of names) pressed(name, k === name);
      previous = lastTurn = '';
      rendered = false;
      delete panel.dataset.device;
      delete panel.dataset.frames;
      delete panel.dataset.quality;
      positions();
      refresh(true);
      queue();
      openGL();
      touch.focus({ preventScroll: true });
    }
    function refresh(force = false) {
      const mode = displayMode(),
        map = mode === 'map';
      const vista = lookout();
      const p = choice(selected) || vista;
      const c = [g.key, selected, labels, clean, mode, playing, light, !!dead, trial.mode, trial.goal].join(
        '/',
      );
      if (force || c !== previous) {
        previous = c;
        syncHash();
        if (p && !vista) panel.dataset.place = p.code;
        else delete panel.dataset.place;
        pressed('share', drawer === 'share');
        panel.dataset.mode = mode;
        panel.dataset.clean = String(clean);
        for (const k of controls) {
          pressed(k, k === mode);
          btn(k).disabled = dead && k !== 'map';
        }
        btn('restore').hidden = !clean;
        pressed('vistas', drawer === 'vistas');
        pressed('labels', labels);
        pressed('route', drawer === 'route');
        pressed('light', drawer === 'light');
        btn('in').disabled = btn('out').disabled = mode === 'eye';
        mark(
          'play',
          playing ? t('산책 일시정지', 'Pause walk') : t('산책 재생', 'Play walk'),
          icon(playing ? 'pause' : 'play', 18),
        );
        $('title').textContent = p ? label(p) : dest(g.key, t);
        const coords = (p ? P.coordinate(g, p.anchor) : g.data.origin).map((x) => x.toFixed(4));
        $('subtitle').textContent = coords[0] + '° N   ' + coords[1] + '° E';
        btn('visit').hidden = !p || !!vista;
        btn('vistas').hidden = !!p && !vista;
        btn('prev-view').hidden = btn('next-view').hidden = !vista;
        if (vista) panel.dataset.vista = vista.key;
        else delete panel.dataset.vista;
        btn('speed').textContent = speed + '×';
        $('name').textContent =
          trial.mode === 'tour'
            ? t('섬 한 바퀴', 'Island loop')
            : trial.mode === 'time'
              ? t('시간 산책', 'Timed walk')
              : trial.goal
                ? '→ ' + label(choice(trial.goal))
                : t('나의 경로', 'Custom walk');
        if (trial.path.length > 0)
          $('length').textContent = distance(trial.path.length) + ' · ' + ms(trial.path.length);
        $('sim').textContent = trial.issue
          ? t('둘러보기만 가능 · 오늘의 시간 한도', 'View only · Day limit')
          : trial.short
            ? t('남은 시간까지 미리 보기', 'Limited to time left')
            : t('가상 산책 · 미리 보기', 'Simulated walk · Preview');
        btn('inset').title = map ? t('3D 장면으로', 'Show 3D scene') : t('지도 보기', 'Show map');
        if (dead) btn('inset').title = t('경로 보기', 'Show route');
      }
      const current = trial.at;
      const len = trial.path.length;
      const pct = len ? clamp(current / len) : 0;
      panel.dataset.metres = current.toFixed(3);
      panel.dataset.length = len.toFixed(3);
      panel.dataset.play = String(playing);
      panel.dataset.minute = String(trial.minute());
      panel.dataset.preview = String(!!trial.future);
      panel.dataset.light = String(lightAt());
      const seek = $('seek');
      seek.value = Math.round(1000 * pct);
      seek.style.setProperty('--done', (100 * pct).toFixed(2) + '%');
      const show = distance(current);
      seek.setAttribute('aria-valuetext', show + ' · ' + minutesAt());
      $('progress').textContent = show + ' · ' + ms(current);
      btn('record').disabled = !!trial.issue || current < 0.01;
      const turn = trial.minute() + '/' + light;
      if (force || turn !== lastTurn) {
        lastTurn = turn;
        $('hr').textContent = trial.reading('hr').walk.toFixed(0);
        $('sugar').textContent = trial.reading('glucose').walk.toFixed(1);
        $('time').textContent = light < 0 ? minutesAt() : l.at(0, clocks[light]);
        if (drawer === 'body') card.innerHTML = U.body(trial, t, l, day);
      }
    }

    function frame(now) {
      drawId = 0;
      if (signal.aborted || document.hidden || !g) return;
      const dt = prev ? Math.min(0.45, (now - prev) * 0.001) : 0;
      prev = now;
      const w = panel.clientWidth,
        h = panel.clientHeight;
      if (!w || !h) return;
      const reading = playing || manual;
      if (reading) {
        const d = trial.at + dt * S.HomeDay.speed * (manual || speed);
        trial.seek(d);
        clock += dt;
        if (d >= trial.path.length || (d <= 0 && manual < 0)) pause();
      }
      if (transition) {
        const { from, to, at } = transition;
        const t = clamp((now - at) / 558);
        const u = t * t * (3 - 2 * t);
        const step = (a, b) => a + (b - a) * u;
        camera.center = P.mix(from.center, to.center, u);
        camera.distance = step(from.distance, to.distance);
        camera.indoor = step(from.indoor || 0, to.indoor || 0);
        camera.yaw = from.yaw + u * Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
        camera.pitch = step(from.pitch, to.pitch);
        if (t >= 1) {
          camera = to;
          transition = null;
        }
      }
      const quick = !!(playing || manual || pointers.size || transition || settle);
      const mode = displayMode(),
        map = mode === 'map';
      const pose = trial.pose();
      // Keep the CPU fallback from queuing multiple expensive frames in a single drag.
      if (!map && slow && quick && now - lastDraw < 84) {
        queue();
        return;
      }
      const shift = [0, h < 530 ? -0.035 : w < 650 ? -0.028 : -0.032];
      view = C.optic(g, camera, pose, w, h, map, shift, scene?.sight);
      refresh();
      const orbit = map || mode === 'orbit';
      // Keep the highlighted path on the plan and high, unselected overviews.
      // Hide the whole layer in landmark views so an old composited route
      // cannot persist even when there are no new pixels to paint.
      const routeVisible = map || (orbit && !selected && view.distance > 166 && camera.pitch > 0.33);
      const marker = orbit && !selected && (map || view.distance > 48) ? view.project(pose.p) : null;
      const mark = marker && marker[0] > -10 && marker[0] < w + 10 && marker[1] > -14 && marker[1] < h + 24;
      overlay.hidden = !map && (clean || !(routeVisible || mark));
      const c = overlay.hidden ? null : M.fit(overlay, w, h);
      canvas.hidden = map;
      if (map) graph.draw(c, view, lightAt() % 1440 < 340 || lightAt() % 1440 >= 1190);
      else {
        try {
          // Menus and labels are separate from the retained scene.
          const stamp = [view.vp, w, h, mode, lightAt(), clock, pose.p, pose.yaw, !!reading, quick].join('|');
          if (painted !== stamp) {
            scene.draw(view, {
              time: lightAt() % 1440,
              clock,
              pose,
              eye: mode === 'eye',
              walking: !!reading,
              moving: quick,
            });
            painted = stamp;
            lastDraw = now;
          }
          const stats = scene.info();
          if (!rendered) {
            $('busy').hidden = true;
            rendered = true;
            panel.dataset.device = stats.software ? 'software' : 'gpu';
          }
          panel.dataset.frames = String(stats.frames);
          panel.dataset.quality = quick ? 'motion' : 'detail';
        } catch {
          twoD();
          return;
        }
      }
      if (!clean) {
        if (routeVisible || mark)
          M.ink(c, view, trial, pose, {
            marker: mark,
            line: routeVisible,
            done: trial.at === trial.path.length,
          });
        placeLabels(orbit && !lookout() && (map || camera.pitch > 0.24), mark ? marker : null);
        const size = M.scale(view);
        const bar = $('scale');
        bar.hidden = !map;
        if (map) {
          bar.textContent = size.metres + ' m';
          bar.style.width = size.length + 'px';
        }
        $('compass').setAttribute('transform', 'rotate(' + (-view.yaw * 180) / pi + ' 20 20)');
        if (map && lookout()) M.pinpoint(c, view, lookout());
        M.inset($('mini'), g, graph, trial, pose, orbit && !selected, lookout());
      }
      if (playing || manual || transition) queue();
      else if (quick && !pointers.size) finishSoon();
    }
    function queue() {
      if (!drawId && !signal.aborted && !document.hidden) drawId = requestAnimationFrame(frame);
    }
    function finishSoon() {
      if (still) return;
      still = setTimeout(() => {
        still = 0;
        settle = false;
        queue();
      }, 175);
    }
    function motion() {
      transition = null;
      settle = true;
      clearTimeout(still);
      still = 0;
      queue();
      finishSoon();
    }
    function pause() {
      playing = false;
      manual = 0;
      prev = 0;
      if (g) queue();
    }
    function play() {
      if (playing || manual) {
        pause();
        return;
      }
      if (trial.at >= trial.path.length - 0.001) trial.seek(0);
      if (drawer === 'record' || drawer === 'route' || drawer === 'light') dismiss(false);
      if (selected && !flat) mode('follow');
      selected = '';
      playing = true;
      prev = 0;
      queue();
    }
    function change(to) {
      syncHash();
      if (reduced || slow || flat || camera.mode !== 'orbit' || !scene) {
        transition = null;
        camera = to;
      } else transition = { from: { ...camera }, to, at: performance.now() };
      queue();
    }
    function mode(next) {
      if (next !== 'map' && dead) {
        notice(t('이 기기에서는 지도를 사용할 수 있습니다.', 'Use Map on this device.'));
        return;
      }
      const before = camera.mode,
        wasFlat = flat;
      flat = next === 'map';
      transition = null;
      if (lookout() && (flat || next === 'orbit')) {
        observe(lookout());
        if (flat) $('busy').hidden = true;
        else if (!scene) openGL();
        return;
      }
      selected = '';
      if (flat) {
        if (before !== 'orbit') {
          camera.center = trial.pose().p;
          camera.zoom = 3;
        } else camera.zoom = clamp(g.view[2] / camera.distance, 0.42, 11);
        camera.mode = 'orbit';
        $('busy').hidden = true;
      } else {
        if (next === 'orbit') {
          camera.indoor = 0;
          if (before !== 'orbit') {
            camera.center = trial.pose().p;
            camera.distance = 122;
            camera.pitch = 0.55;
          } else if (wasFlat) camera.distance = clamp(g.view[2] / camera.zoom, 9, 2600);
        }
        camera.mode = next;
        camera.turn = 0;
        if (!scene) openGL();
      }
      queue();
    }
    function observe(v) {
      if (!v) return;
      pause();
      dismiss(false);
      selected = '@' + v.key;
      const center = flat ? v.anchor : v.center;
      change({
        ...C.initial(g),
        center: center.slice(),
        yaw: v.yaw,
        distance: v.distance,
        pitch: v.pitch,
        zoom: v.key === 'yeouido' ? 0.69 : 1.38,
      });
    }
    function focus(id) {
      const place = choice(id);
      if (!place) return;
      pause();
      dismiss(false);
      selected = id;
      const to = C.initial(g);
      to.center = place.anchor.slice();
      to.zoom = 3.2;
      to.yaw = place.yaw;
      to.distance = place.range;
      to.pitch = 0.462;
      if (g.nodeul) {
        if (id === 'yard')
          Object.assign(to, {
            center: P.nodeulFrame.point(6, 9, 14),
            pitch: 0.275,
            yaw: 2.54,
            distance: 162,
          });
        if (id === 'skyway')
          Object.assign(to, {
            center: P.nodeulFrame.point(88, -24, 20),
            pitch: 0.18,
            yaw: 1.06,
            distance: 119,
          });
        const lens = S.HanPavilions.lens(id);
        if (lens) {
          if (!flat) Object.assign(to, C.viewpoint(lens.eye, lens.target));
          to.zoom = 7.4;
        }
        if (id === 'bridge') Object.assign(to, { pitch: 0.187, yaw: 1.27, distance: 156 });
      } else {
        if (id === 'white') Object.assign(to, { pitch: 0.11, yaw: 1.78, distance: 187 });
        if (id === 'gate')
          Object.assign(to, { pitch: 0.091, yaw: -1.105, distance: 22, center: [135.43, 11.72, 96.73] });
        const lens = S.HanGarden.lens(id);
        if (lens) {
          if (!flat) Object.assign(to, C.viewpoint(lens.eye, lens.target));
          to.zoom = id === 'time' ? 6 : 11;
        }
        if (id === 'pavilion') Object.assign(to, { pitch: 0.19, yaw: 0.39, distance: 25 });
      }
      change(to);
    }
    function edit(point, last = false) {
      pause();
      if (!trial.go(point, last)) {
        notice(t('이미 도착했거나 남은 산책 시간이 없습니다.', 'Already there or no walking time left.'));
        return;
      }
      dismiss(false);
      selected = '';
      if (camera.mode === 'orbit') {
        const a = trial.pose().p,
          b = point.p;
        change({
          ...camera,
          indoor: 0,
          center: P.mix(a, b, 0.5),
          distance: clamp(2.1 * gap(a, b), 127, 1050),
          pitch: 0.67,
          zoom: clamp(458 / (gap(a, b) + 18), 0.64, 3.4),
        });
      }
      notice(t('경로를 변경했습니다', 'Route changed') + ' · ' + distance(trial.path.length));
      refresh(true);
      queue();
    }
    function zoom(factor, x, y) {
      if (flat && view?.map) {
        const before = view.ground(x, y);
        camera.zoom = clamp(camera.zoom * factor, 0.32, 19);
        const after = C.optic(g, camera, trial.pose(), view.w, view.h, true, [
          0,
          view.h < 530 ? -0.035 : view.w < 650 ? -0.028 : -0.032,
        ]).ground(x, y);
        move(before, after);
      } else if (camera.mode === 'orbit') camera.distance = clamp(camera.distance / factor, 6, 3290);
      else if (camera.mode === 'follow') camera.follow = clamp(camera.follow / factor, 2.28, 11);
      motion();
    }
    function move(from, to) {
      if (!from || !to) return;
      const [x, , z] = camera.center;
      camera.center = [
        clamp(x + from[0] - to[0], -2100, 2100),
        g.ground,
        clamp(z + from[1] - to[1], -1600, 1600),
      ];
    }
    function drag(dx, dy, pan = false, x = 0, y = 0) {
      if (!view) return;
      if (flat || (pan && camera.mode === 'orbit')) {
        move(view.ground(x - dx, y - dy), view.ground(x, y));
      } else if (camera.mode === 'orbit') {
        camera.yaw -= dx * 0.0064;
        camera.pitch = clamp(camera.pitch + dy * 0.004, camera.indoor ? -0.34 : 0.045, 1.535);
      } else {
        camera.turn += dx * 0.005;
        if (camera.mode === 'eye') camera.eyeTilt = clamp(camera.eyeTilt + dy * 0.004, -1.22, 1.23);
        else camera.lift = clamp(camera.lift + dy * 0.004, 0.04, 1.16);
      }
      motion();
    }

    function dismiss(focus = true) {
      const prev = door;
      pop.hidden = true;
      drawer = '';
      door = null;
      delete panel.dataset.drawer;
      card.replaceChildren();
      if (focus && prev) (prev.isConnected ? prev : touch).focus({ preventScroll: true });
      if (g) refresh(true);
    }
    function linkPanel() {
      const place = choice(selected) || lookout();
      const site = dest(g.key, t);
      const title = place ? site + ' · ' + label(place) : site;
      const current = new URL(root.location.href);
      const path = hash();
      // Strip search parameters, authentication and the local file path.
      const url = /^https?:$/.test(current.protocol) ? current.origin + current.pathname + path : path;
      card.innerHTML = `<div class="han-kicker"></div>
      <p>${t('장소의 기본 구도와 선택한 조명을 공유합니다. 보행 경로와 신체 수치는 링크에 들어가지 않습니다.', 'Shares the preset view and lighting. Your walk and body readings stay private.')}</p>
      <div class="han-url"><input type="text" id="han-url" aria-label="${t('장소 링크', 'View link')}" readonly>
      ${button('copy', t('링크 복사', 'Copy link'), icon('link') + t('복사', 'Copy'))}</div>
      <p id="han-copy-result" role="status"></p>`;
      card.querySelector('.han-kicker').textContent = title;
      const input = $('url');
      input.value = url;
      input.onclick = () => input.select();
      if (url === path)
        $('copy-result').textContent = t(
          '로컬 파일에서는 주소 뒤에 붙일 부분만 복사합니다.',
          'Local files share only the part after the page address.',
        );
    }
    async function copyLink() {
      const input = $('url'),
        result = $('copy-result');
      if (!input || !result) return;
      try {
        await root.navigator.clipboard.writeText(input.value);
        result.textContent = t('링크를 복사했습니다.', 'Link copied.');
      } catch {
        if (!input.isConnected) return;
        input.focus({ preventScroll: true });
        input.select();
        result.textContent = t('선택된 주소를 복사하세요.', 'Copy the selected address.');
      }
    }
    function show(which) {
      if (drawer === which) {
        dismiss();
        return;
      }
      pause();
      door = document.activeElement;
      const title = {
        body: t('몸 상태 비교', 'Body comparison'),
        route: t('장소와 경로', 'Places & route'),
        vistas: t('한강 전망', 'River views'),
        record: t('산책 기록', 'Add this walk'),
        light: t('빛과 시간대', 'Light and time'),
        share: t('장소 링크', 'Share view'),
        about: t('조작과 출처', 'Controls and credits'),
      }[which];
      drawer = which;
      panel.dataset.drawer = which;
      pop.querySelector('h3').textContent = title;
      pop.setAttribute('aria-label', title);
      const actions = {
        share: linkPanel,
        vistas: () => {
          card.innerHTML = U.views(vistas, lookout(), t);
        },
        route: () => {
          card.innerHTML = U.route(g, trial, t);
          $('append').checked = append;
          U.legs(card, g, trial, append);
        },
        light: () => {
          const keys = [
            t('하루 시각', 'Day clock'),
            t('아침', 'Morning'),
            t('낮', 'Afternoon'),
            t('해 질 녘', 'Dusk'),
            t('밤', 'Night'),
          ];
          card.innerHTML =
            '<div class="han-lights">' +
            keys
              .map((label, i) =>
                button(
                  'clock-' + i,
                  label,
                  `<span class="han-swatch han-l${i}"></span> ${label} <small>${i ? l.at(0, clocks[i - 1]) : minutesAt()}</small>`,
                  'aria-pressed="' + (light === i - 1) + '"',
                ),
              )
              .join('') +
            '</div><p>' +
            t(
              '장면 조명만 바꿉니다. 일출·일몰은 예시 날짜의 서울 태양 위치로 계산합니다.',
              'Lighting only. Solar position uses the example date in Seoul.',
            ) +
            '</p>';
        },
        about: () => {
          card.innerHTML = U.help(g, t);
        },
        body: () => {
          card.innerHTML = U.body(trial, t, l, day);
        },
        record: () => {
          if (trial.at < 0.01 || trial.issue) return;
          const length = distance(trial.at, true);
          const gain = trial.minute() - day.at;
          card.innerHTML = `<div class="han-kicker">${dest(g.key, t)} · ${minutesAt()}</div><p class="han-big">${length} <span>+${gain} ${t('분', 'min')}</span></p>
       <p>${t('여기까지 걸은 거리를 하루에 반영하고 집으로 돌아갑니다. 75m 미만의 남은 거리는 다음 걷기로 이어집니다. 집에서 이 작업을 되돌릴 수 있습니다.', 'Add only the walk so far and return home. Partial minutes carry into the next walk. You can undo the change at home.')}</p>
       ${button('apply', t('반영하고 집으로', 'Add & return home'))}
       ${button('dismiss', t('계속 둘러보기', 'Keep exploring'))}`;
        },
      };
      actions[which]();
      pop.hidden = false;
      card.scrollTop = 0;
      refresh(true);
      pop.querySelector('button').focus({ preventScroll: true });
    }
    function newTour(n = null) {
      trial.tour(n);
      append = false;
      dismiss();
      selected = '';
      camera = C.initial(g);
      notice(n ? n + t('분 산책', ' min walk') : t('한 바퀴로 돌아왔습니다.', 'Back on the loop.'));
      refresh(true);
      queue();
    }
    function cleanMode(value) {
      clean = value;
      dismiss(false);
      touch.focus({ preventScroll: true });
      queue();
    }
    function csv(text, name) {
      save(new Blob([text], { type: 'text/csv;charset=utf-8' }), g.key + '-' + name + '.csv');
    }
    on(panel, 'click', (e) => {
      const b = e.target.closest('button[data-han]');
      if (!b || b.disabled) return;
      const k = b.dataset.han;
      if (names.includes(k)) {
        if (k !== g.key) load(k);
        return;
      }
      if (controls.includes(k)) {
        dismiss(false);
        mode(k);
        return;
      }
      if (k.startsWith('look-')) return observe(vistas.find((v) => v.key === k.slice(5)));
      if (k === 'next-view' || k === 'prev-view') {
        const i = vistas.indexOf(lookout());
        return observe(vistas[(i + vistas.length + (k === 'next-view' ? 1 : -1)) % vistas.length]);
      }
      if (k.startsWith('pin-')) return focus(k.slice(4));
      if (k.startsWith('place-')) return focus(k.slice(6));
      if (k.startsWith('go-')) return edit(choice(k.slice(3)), append);
      if (k.startsWith('clock-')) {
        light = Number(k.slice(6)) - 1;
        dismiss();
        queue();
        return;
      }
      if (k === 'home') return back();
      if (k === 'apply') {
        if (drawer === 'record' && !trial.issue && trial.at >= 0.01)
          record(trial.adopt(), dest(g.key, t), distance(trial.at, true));
        return;
      }
      if (k === 'clean' || k === 'restore') return cleanMode(k === 'clean');
      if (k === 'dismiss') return dismiss();
      if (k === 'labels') {
        labels = !labels;
        queue();
        return;
      }
      if (k === 'credits') {
        if (drawer !== 'about') show('about');
        card.scrollTop = $('attribution').offsetTop - card.offsetTop;
        return;
      }
      if (k === 'database') {
        const credit = '© OpenStreetMap contributors · www.openstreetmap.org/copyright';
        const licence = 'ODbL 1.0 · opendatacommons.org/licenses/odbl/1-0/';
        const data = JSON.stringify({
          credit,
          licence,
          ...S.HanData,
          spans: S.HanSpans,
          blocks: S.HanBlocks,
        });
        return save(new Blob([data], { type: 'application/json' }), 'seoul-islands-osm.json');
      }
      if (k === 'copy') return copyLink();
      if (
        k === 'share' ||
        k === 'vistas' ||
        k === 'route' ||
        k === 'record' ||
        k === 'light' ||
        k === 'about' ||
        k === 'body'
      )
        return show(k);
      if (k === 'visit' && choice(selected)) return edit(choice(selected), false);
      if (k === 'csv') return csv(R.csv(g, trial.path, day), 'walk');
      if (k === 'vital-csv') return csv(trial.report(), 'body');
      if (k === 'inset') return dead ? show('route') : mode(flat ? 'orbit' : 'map');
      if (k === 'loop') return newTour();
      if (k === 'undo') {
        if (trial.undo()) {
          selected = '';
          dismiss();
          camera = C.initial(g);
          queue();
        }
        return;
      }
      if (k === 'play') return play();
      if (k === 'end') {
        pause();
        if (drawer === 'record' || drawer === 'route' || drawer === 'light') dismiss(false);
        trial.seek(trial.path.length);
        queue();
        return;
      }
      if (k === 'speed') {
        const rates = [1, 4, 8, 24, 60, 120];
        speed = rates[(rates.indexOf(speed) + 1) % rates.length];
        refresh(true);
        return;
      }
      if ((k === 'in' || k === 'out') && view)
        return zoom(k === 'in' ? 1.36 : 1 / 1.36, view.w * 0.5, view.h * 0.5);
      if (k === 'north') {
        if (flat) return;
        if (camera.mode === 'orbit') change({ ...camera, yaw: 0 });
        else {
          camera.turn = -trial.pose().yaw;
          queue();
        }
      }
      if (k === 'reset') {
        selected = '';
        change(C.initial(g));
      }
      if (k === 'locate') {
        selected = '';
        const so = { ...C.initial(g), zoom: 5.17, center: trial.pose().p, distance: 108, pitch: 0.72 };
        change(so);
      }
    });
    on(panel, 'submit', (e) => {
      if (e.target.id !== 'han-duration') return;
      e.preventDefault();
      e.stopPropagation();
      newTour($('minutes').valueAsNumber);
    });
    on(panel, 'change', (e) => {
      if (e.target.id === 'han-append') {
        append = e.target.checked;
        U.legs(card, g, trial, append);
      }
    });
    on($('seek'), 'input', (e) => {
      pause();
      trial.seek(trial.path.length * (e.target.valueAsNumber / 1000));
      if (drawer === 'record' || drawer === 'route' || drawer === 'light') dismiss(false);
      if (selected && !flat && !dead) mode('follow');
      motion();
    });
    function local(e) {
      const box = touch.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    }
    function fingers() {
      const [a, b] = pointers.values();
      return { length: Math.max(1, gap(a, b)), x: (a[0] + b[0]) * 0.5, y: (a[1] + b[1]) * 0.5 };
    }
    on(touch, 'contextmenu', (e) => e.preventDefault());
    on(touch, 'pointerdown', (e) => {
      if (!view || e.button > 2) return;
      if (drawer) dismiss(false);
      touch.focus({ preventScroll: true });
      touch.setPointerCapture(e.pointerId);
      const p = local(e);
      if (!pointers.size) {
        startAt = p;
        didDrag = false;
      }
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        pinch = fingers();
        didDrag = true;
      }
    });
    on(touch, 'pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size > 1 && pinch) {
        const q = fingers();
        if (camera.mode === 'orbit') drag(q.x - pinch.x, q.y - pinch.y, true, q.x, q.y);
        zoom(q.length / pinch.length, q.x, q.y);
        pinch = q;
      } else {
        if (!didDrag && gap(startAt, p) <= 4) return;
        didDrag = true;
        drag(p[0] - prev[0], p[1] - prev[1], !!(e.buttons & 6) || e.shiftKey, p[0], p[1]);
      }
    });
    function up(e) {
      if (!pointers.delete(e.pointerId)) return;
      pinch = null;
      if (pointers.size) return;
      if (!didDrag && e.type === 'pointerup' && !clean && view && e.button === 0) {
        const [x, y] = local(e);
        const hit = !overlay.hidden && C.closest(g, view, x, y, flat ? 29 : 16);
        if (hit && (flat || (camera.mode === 'orbit' && view.distance > 48))) edit(hit, e.shiftKey);
        else if (selected) {
          selected = '';
          queue();
        } else if (camera.mode !== 'orbit') play();
      }
      finishSoon();
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) on(touch, k, up);
    on(
      touch,
      'wheel',
      (e) => {
        e.preventDefault();
        const [x, y] = local(e);
        zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 14 : 1) * 0.00181, -0.69, 0.69)), x, y);
      },
      { passive: false },
    );

    function keydown(e) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (drawer) dismiss();
        else if (clean) cleanMode(false);
        else if (playing || manual) pause();
        else if (selected) {
          selected = '';
          change(C.initial(g));
        } else back();
        return;
      }
      if (e.target.closest?.('input,textarea,select') || drawer) return;
      if (e.code === 'Space' && e.target.closest?.('button,a')) return;
      if (
        ![
          'ArrowRight',
          'ArrowLeft',
          'ArrowUp',
          'ArrowDown',
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'Equal',
          'Minus',
          'Space',
        ].includes(e.code)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Space') {
        if (!e.repeat) play();
        return;
      }
      if (e.code === 'KeyW' || e.code === 'KeyS') {
        if (e.repeat) return;
        pause();
        const direction = e.code === 'KeyW' ? 1 : -1;
        if (selected && !dead) mode('follow');
        trial.seek(trial.at + 0.4 * direction);
        manual = (e.shiftKey ? 8 : 1) * direction;
        queue();
        return;
      }
      if (!view) return;
      if (e.code === 'Equal' || e.code === 'Minus') {
        zoom(e.code === 'Equal' ? 1.27 : 0.78, view.w * 0.5, view.h * 0.5);
        return;
      }
      const dx =
        e.code === 'KeyA' || e.code === 'ArrowLeft'
          ? -1
          : e.code === 'KeyD' || e.code === 'ArrowRight'
            ? 1
            : 0;
      const dy = e.code === 'ArrowUp' ? -1 : e.code === 'ArrowDown' ? 1 : 0;
      if (flat) drag(-36 * dx, -36 * dy, true, view.w * 0.5, view.h * 0.5);
      else drag(dx * (camera.mode === 'orbit' ? -22 : 22), dy * 19);
    }
    on(root, 'keydown', keydown, { capture: true });
    on(
      root,
      'keyup',
      (e) => {
        if (manual && (e.code === 'KeyW' || e.code === 'KeyS')) pause();
      },
      { capture: true },
    );
    on(document, 'visibilitychange', () => {
      if (document.hidden) pause();
      else queue();
    });
    on(root, 'blur', () => {
      if (manual) pause();
      pointers.clear();
    });
    on(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      twoD();
    });
    const size = new ResizeObserver(() => {
      if (g) queue();
    });
    size.observe(panel);
    function dispose() {
      abort.abort();
      size.disconnect();
      cancelAnimationFrame(drawId);
      for (const id of [timer, still, noticeId]) clearTimeout(id);
      token++;
      disposeGL();
      pointers.clear();
      swaps.clear();
      panel.remove();
      delete scope.dataset.park;
      if (owned && root.location.hash === owned) replaceHash('#world/home');
    }
    try {
      open({ park, minutes, spot, light: initialLight });
    } catch (err) {
      dispose();
      throw err;
    }
    return { dispose, open };
  }
  S.HanView = Object.freeze({ create });
})(globalThis);
