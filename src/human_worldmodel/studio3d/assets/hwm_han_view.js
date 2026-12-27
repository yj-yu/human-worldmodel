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
  function create({
    scope,
    day,
    l,
    park,
    minutes,
    plan,
    spot,
    light: initialLight,
    setting: initialSetting,
    save,
    back,
    record,
  }) {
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
      visitorStart = 0,
      vesselTime = 0,
      pace = 1,
      cue = null,
      light = -1,
      setting = 'park',
      ambient = false,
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
    const tracking = () => lookout()?.visitor;
    const visitorTime = () => (tracking()?.vessel ? vesselTime : clock - visitorStart);
    function markerAt(v) {
      if (!v?.visitor) return v;
      const { p, yaw } = v.visitor.at(visitorTime());
      return { ...v, anchor: p, heading: yaw };
    }
    const dayAt = () => day.start + trial.minute();
    const lightAt = () => (light < 0 ? dayAt() : clocks[light]);
    const minutesAt = () => l.at(day.start, trial.minute());

    let owned = '',
      opening = false;
    const theatre = () => (g.nodeul ? 'terrace' : 'stage');
    const hash = () => R.link(g, choice(selected), lookout(), light, setting);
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
      setting = entry.setting || 'park';
      ambient = false;
      const spot = entry.spot;
      const vista = vistas.find((v) => R.spotCode(g, v) === spot);
      if (vista) observe(vista);
      else if (choice(spot)) focus(spot);
      const planned = entry.plan && trial.itinerary(entry.plan);
      if (planned) routeOverview();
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
      if (planned) show('route');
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
      ambient = false;
      requested = false;
      flat = true;
      if (!camera.overview) camera = C.initial(g);
      transition = null;
      const active = markerAt(lookout()) || choice(selected);
      if (active) {
        if (selected === theatre() && setting === 'festival') {
          camera.center = S.HanStage.lens(g, true).target;
          camera.zoom = g.nodeul ? 8.4 : 12;
        } else {
          camera.center = active.anchor.slice();
          camera.zoom = lookout() ? 1.38 : 3.2;
        }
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
      arrivals = null;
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
      // Include new bank destinations even when a pin isn't preferred
      // above the island names at wide zoom.
      const rest = g.names.filter((n) => !priority.includes(n.code));
      for (const q of [...priority.map(choice), ...rest, ...g.landmarks]) {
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
    // The route buttons live at walkable graph positions, which may
    // differ from landmark anchors. Repeated visits are separate seeks.
    let arrivals = null,
      visits = [];
    function arrangeStops(boxes, top, cut) {
      if (arrivals !== trial.arrivals) {
        for (const { pin } of visits) pin.remove();
        arrivals = trial.arrivals;
        visits = [];
        for (const [i, v] of arrivals.entries()) {
          if (v.at > trial.path.length + 0.001) break;
          const pin = document.createElement('button');
          const name = v.code ? label(choice(v.code)) : t('지도 지점', 'Map point');
          const title = i + 1 + ' · ' + name + ' · ' + ms(v.at);
          pin.type = 'button';
          pin.className = 'han-waypoint';
          pin.dataset.han = 'arrive-' + i;
          pin.title = title;
          pin.setAttribute('aria-label', title);
          pin.textContent = i + 1;
          $('names').append(pin);
          visits.push({ pin, at: v.at, code: v.code, p: R.sample(trial.path, v.at).p });
        }
      }
      if (!visits.length) return;
      const used = new Set();
      const left = drawer === 'route' && !pop.hidden ? pop.offsetLeft + pop.offsetWidth + 6 : 7;
      for (const { pin, p, at, code } of visits) {
        pin.hidden = true;
        const screen = view.project(p);
        if (!screen || selected || (!view.map && view.distance < 166)) continue;
        const [x, y] = screen;
        if (x < left || x > view.w || y < 0 || y > view.h) continue;
        // Place a short leader around the walker, then try the other
        // side or a second ring when visits land on the same footway.
        for (let k = 0; k < 16; k++) {
          const angle = (-0.5 + ((k % 4) * 2 + (k % 8 >= 4 ? 1 : 0)) * 0.25) * pi;
          const d = k < 8 ? 39 : 64;
          const cx = x + Math.cos(angle) * d,
            cy = y + Math.sin(angle) * d;
          const l = cx - 17,
            r = cx + 17,
            b = cy + 17,
            u = cy - 17;
          if (
            l < left ||
            r > view.w - 9 ||
            u < top ||
            b > cut ||
            (r > view.w - 75 && b > view.h * 0.24 && u < view.h * 0.74) ||
            boxes.some(([a, t, c, z]) => l < c && r > a && u < z && b > t)
          )
            continue;
          pin.style.left = cx.toFixed(1) + 'px';
          pin.style.top = cy.toFixed(1) + 'px';
          pin.style.setProperty('--lead', d - 14 + 'px');
          pin.style.setProperty('--dir', angle + pi + 'rad');
          pin.dataset.reached = String(at <= trial.at + 0.001);
          pin.hidden = false;
          boxes.push([l, u, r, b]);
          if (code) used.add(code);
          break;
        }
      }
      return used;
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
      const used = arrangeStops(boxes, top, cut);
      const near = !view.map && view.distance < 97;
      for (const item of nodes) {
        const { q, p } = item;
        const screen = view.project(q.anchor || q.p);
        if (!screen || near || used?.has(q.code) || selected === q.code || (small && !q.code)) {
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
      setting = 'park';
      ambient = false;
      cue = null;
      vesselTime = 0;
      pace = 1;
      if (swaps.has(k)) ({ g, trial, append } = swaps.get(k));
      else {
        g = P.create(k);
        trial = S.HanWalk.make(g, day, n);
        append = false;
      }
      camera = C.initial(g);
      vistas = [
        ...S.HanDistrict.vistas(g),
        ...S.HanBridges.vistas(g),
        ...S.HanWalkers.strolls(g),
        ...S.HanCruise.vistas(g),
      ];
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
      const c = [
        g.key,
        selected,
        cue?.phase,
        cue?.at,
        labels,
        clean,
        mode,
        playing,
        light,
        setting,
        ambient,
        !!dead,
        trial.mode,
        trial.goal,
      ].join('/');
      if (force || c !== previous) {
        previous = c;
        shotBounds = null;
        syncHash();
        if (p && !vista) panel.dataset.place = p.code;
        else delete panel.dataset.place;
        panel.dataset.setting = setting;
        panel.dataset.ambient = String(ambient);
        const show = setting === 'festival',
          venue = selected === theatre();
        const eventLabel = show
          ? t('평소 풍경', 'Everyday park')
          : t('가상 야간 공연', 'Virtual evening show');
        mark(
          'event',
          eventLabel,
          icon(show ? 'park' : 'stage', 17) +
            '<span>' +
            (show ? t('평소 풍경', 'Everyday') : t('가상 공연', 'Show')) +
            '</span>',
        );
        btn('event').hidden = !!vista || (!!p && !venue);
        pressed('event', show);
        const hint = ambient ? t('풍경 일시정지', 'Pause scene') : t('풍경만 재생', 'Animate scene only');
        mark('animate', hint, icon(ambient ? 'pause' : 'play', 15));
        const drill = g.nodeul && ['pitch', 'practice'].includes(selected) && setting !== 'quiet';
        const stop = S.HanTransit.isStop(selected);
        for (const [b, prev] of [
          ['prev-view', true],
          ['next-view', false],
        ]) {
          const text = vista?.visitor?.vessel
            ? prev
              ? t('이전 유람선 시점', 'Previous cruise view')
              : t('다음 유람선 시점', 'Next cruise view')
            : vista?.visitor
              ? prev
                ? t('이전 산책길', 'Previous path')
                : t('다음 산책길', 'Next path')
              : prev
                ? t('이전 전망', 'Previous view')
                : t('다음 전망', 'Next view');
          btn(b).title = text;
          btn(b).setAttribute('aria-label', text);
        }
        const phase = stop && !ambient && cue?.at === clock ? cue.phase : '';
        $('service').hidden = map || !stop;
        $('channel').hidden = !vista?.visitor?.vessel;
        btn('pace').hidden = map;
        if (stop) panel.dataset.transit = phase || 'moving';
        else delete panel.dataset.transit;
        for (const k of ['approach', 'berth', 'leaving']) pressed('bus-' + k, phase === k);
        const road =
          stop ||
          ['bridge', 'ichon', 'suite', 'urban', 'gardenview', 'atrium', 'south', 'coffee', 'tea'].includes(
            selected,
          );
        const pool = !g.nodeul && ['lily', 'pond', 'water', 'filter', 'reed'].includes(selected);
        btn('animate').hidden =
          map ||
          (!ambient && !vista?.visitor && !vista?.bridge && !drill && !road && !pool && (!venue || !show));
        if (vista?.visitor?.vessel)
          mark(
            'animate',
            ambient ? t('유람선 일시정지', 'Pause cruise') : t('유람선 재생', 'Play cruise'),
            icon(ambient ? 'pause' : 'play', 15) +
              '<span>' +
              (ambient ? t('정지', 'Pause') : t('재생', 'Play')) +
              '</span>',
          );
        else if (vista?.visitor)
          mark(
            'animate',
            ambient
              ? t('동행 일시정지', 'Pause tracking')
              : setting === 'quiet'
                ? t('산책로 보기', 'Preview path')
                : t('산책객 동행 재생', 'Follow visitor'),
            icon(ambient ? 'pause' : 'play', 15) +
              '<span>' +
              (ambient ? t('정지', 'Pause') : setting === 'quiet' ? t('재생', 'Play') : t('동행', 'Follow')) +
              '</span>',
          );
        else if (vista?.bridge)
          mark(
            'animate',
            hint,
            icon(ambient ? 'pause' : 'play', 15) +
              '<span>' +
              (ambient ? t('정지', 'Pause') : t('재생', 'Play')) +
              '</span>',
          );
        pressed('animate', ambient);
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
        $('title').textContent =
          show && venue
            ? g.nodeul
              ? t('잔디마당 무대', 'Nodeul stage')
              : t('원형소극장', 'Amphitheatre')
            : p
              ? label(p)
              : dest(g.key, t);
        const coords = (p ? P.coordinate(g, markerAt(p).anchor) : g.data.origin).map((x) => x.toFixed(4));
        $('subtitle').textContent = coords[0] + '° N   ' + coords[1] + '° E';
        if (vista?.visitor?.vessel)
          $('subtitle').textContent = t('한강 유람선 · 가상 운항', 'River cruise · Simulation');
        else if (vista?.visitor)
          $('subtitle').textContent =
            setting === 'quiet'
              ? t('산책로 시점 · 사람 없이', 'Footpath · Empty')
              : t('산책객 동행 · 가상 풍경', 'Follow a visitor · Simulated');
        btn('visit').hidden = !p || !!vista;
        const walkLabel =
          show && venue
            ? g.nodeul
              ? t('스탠드로 걷기', 'Walk to stand')
              : t('극장으로 걷기', 'Walk to theatre')
            : t('여기로 걷기', 'Walk here');
        mark('visit', walkLabel, icon('walk') + walkLabel);
        btn('vistas').hidden = !!p && !vista;
        btn('prev-view').hidden = btn('next-view').hidden = !vista;
        if (vista?.visitor) panel.dataset.tracking = U.viewGroup(vista);
        else delete panel.dataset.tracking;
        if (vista) panel.dataset.vista = vista.key;
        else delete panel.dataset.vista;
        btn('speed').textContent = speed + '×';
        $('name').textContent = trial.mode.startsWith('shore')
          ? label(g.shoreTrip)
          : trial.mode === 'tour'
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
            : show
              ? t('가상 공연 · 산책 미리 보기', 'Virtual show · Walk preview')
              : t('가상 산책 · 미리 보기', 'Simulated walk · Preview');
        btn('inset').title = map ? t('3D 장면으로', 'Show 3D scene') : t('지도 보기', 'Show map');
        if (dead) btn('inset').title = t('경로 보기', 'Show route');
      }
      if (vista?.visitor?.vessel) {
        const { reach } = S.HanCruise.course(g);
        const metres = (vesselTime * S.HanCruise.speed) % reach;
        const sail = $('sail');
        const max = Math.floor(reach);
        sail.max = max;
        sail.value = Math.min(max, Math.round(metres));
        sail.style.setProperty('--done', ((metres / reach) * 100).toFixed(2) + '%');
        const number = distance(metres);
        sail.setAttribute('aria-valuetext', number + ' / ' + distance(reach));
        $('nautical').textContent = number;
        btn('pace').textContent = pace + '×';
      }
      const current = trial.at;
      const len = trial.path.length;
      const pct = len ? clamp(current / len) : 0;
      panel.dataset.checkpoints = String(trial.arrivals.length);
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

    // The toolbar can wrap above the subject on narrow phones. Measure
    // its real edge in panel coordinates, including the chosen language.
    let shotBounds = null;
    function visitorBounds(w, h) {
      if (clean) return null;
      if (shotBounds?.w === w && shotBounds.h === h) return shotBounds;
      const rect = panel.getBoundingClientRect();
      const controls = $('title-actions').getBoundingClientRect();
      const place = $('title').getBoundingClientRect();
      shotBounds = S.HanWalkers.composition(
        w,
        h,
        Math.max(controls.right, place.right) - rect.left,
        $('nav').getBoundingClientRect().left - rect.left,
        $('lenses').getBoundingClientRect().bottom - rect.top,
        (tracking()?.vessel ? $('channel').getBoundingClientRect().bottom : controls.bottom) - rect.top,
        $('bottom').getBoundingClientRect().top - rect.top,
      );
      return shotBounds;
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
      const live = ambient && !reading && !flat && !!scene;
      if (live) clock += dt;
      if (live || reading) vesselTime += dt * (tracking()?.vessel ? pace : 1);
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
      if (
        !map &&
        ((slow && quick && now - lastDraw < 84) || (live && !quick && now - lastDraw < (slow ? 126 : 40)))
      ) {
        queue();
        return;
      }
      const shift = [0, h < 530 ? -0.035 : w < 650 ? -0.028 : -0.032];
      if (camera.overview && camera.mode === 'orbit') {
        const left = drawer === 'route' && w >= 790 ? pop.offsetLeft + pop.offsetWidth + 28 : 0;
        shift[0] = (left - (left ? 46 : 0)) / (2 * w);
        M.overview(g, camera, trial.path, w, h, left);
      }
      const visitor = tracking();
      if (visitor) panel.dataset.visitorTime = visitorTime().toFixed(3);
      else delete panel.dataset.visitorTime;
      refresh();
      view =
        visitor && !map
          ? (visitor.vessel ? S.HanCruise.follow : S.HanWalkers.follow)(
              g,
              visitor,
              visitorTime(),
              camera,
              w,
              h,
              shift,
              scene?.sight,
              visitorBounds(w, h),
            )
          : C.optic(g, camera, pose, w, h, map, shift, scene?.sight);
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
      if (map) graph.draw(c, view, lightAt() % 1440 < 340 || lightAt() % 1440 >= 1190, false, setting);
      else {
        try {
          // Menus and labels are separate from the retained scene.
          const trafficTime = cue ? scene.cue(cue.code, cue.phase) + clock - cue.at : clock;
          const stamp = [
            view.vp,
            trafficTime,
            vesselTime,
            w,
            h,
            mode,
            lightAt(),
            setting,
            clock,
            pose.p,
            pose.yaw,
            !!reading,
            quick,
            live,
          ].join('|');
          if (painted !== stamp) {
            scene.draw(view, {
              time: lightAt() % 1440,
              clock,
              trafficTime,
              visitorTime: clock - visitorStart,
              vesselTime,
              setting,
              pose: visitor ? null : pose,
              eye: mode === 'eye',
              walking: !!reading,
              moving: quick || (live && slow),
              ambient: live && !quick && !visitor,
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
          panel.dataset.quality = quick || live ? 'motion' : 'detail';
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
        const pin = markerAt(lookout());
        if (map && pin) M.pinpoint(c, view, pin);
        M.inset($('mini'), g, graph, trial, pose, orbit && !selected, pin, setting);
      }
      if (playing || manual || transition || live) queue();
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
      ambient = false;
      playing = true;
      prev = 0;
      queue();
    }
    function change(to) {
      syncHash();
      if (reduced || slow || flat || camera.mode !== 'orbit' || !scene || camera.tracking || to.tracking) {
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
      if (next !== 'orbit' && next !== 'map') camera.overview = false;
      const before = camera.mode,
        wasFlat = flat;
      flat = next === 'map';
      if (flat) ambient = false;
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
      const onBoard = v.visitor?.vessel && tracking()?.vessel;
      if (v.visitor && selected !== '@' + v.key && !onBoard) {
        visitorStart = clock;
        ambient = false;
      } else if (!v.visitor && tracking()) ambient = false;
      selected = '@' + v.key;
      const center = flat ? markerAt(v).anchor : v.center;
      change({
        ...C.initial(g),
        center: center.slice(),
        tracking: !!v.visitor,
        yaw: v.yaw,
        distance: v.distance,
        indoor: v.indoor || 0,
        narrow: v.narrow,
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
        const lens = S.HanPavilions.lens(id) || S.HanNaru.lens(id, g);
        if (lens) {
          if (!flat) Object.assign(to, C.viewpoint(lens.eye, lens.target, lens.portrait));
          to.zoom = id === 'urban' || id === 'gardenview' || id === 'atrium' ? 11 : 7.4;
        }
        if (id === 'bridge') Object.assign(to, { pitch: 0.187, yaw: 1.27, distance: 156 });
      } else {
        if (id === 'white') Object.assign(to, { pitch: 0.11, yaw: 1.78, distance: 187 });
        if (id === 'gate')
          Object.assign(to, { pitch: 0.091, yaw: -1.105, distance: 22, center: [135.43, 11.72, 96.73] });
        const lens = S.HanGarden.lens(id) || S.HanYanghwa.lens(id);
        if (lens) {
          if (!flat) Object.assign(to, C.viewpoint(lens.eye, lens.target, lens.portrait));
          // At the window there is room to back up just enough on
          // portrait screens to keep both cups on the sill in frame.
          if (id === 'window' && !flat) to.indoor = 0.732;
          to.zoom = id === 'time' || id === 'pier' ? 6 : 11;
        }
        if (id === 'pavilion') Object.assign(to, { pitch: 0.19, yaw: 0.39, distance: 25 });
      }
      const platform = S.HanTransit.lens(g, id);
      if (platform) {
        ambient = false;
        cue = { code: id, phase: 'berth', at: clock };
        if (!flat) Object.assign(to, C.viewpoint(platform.eye, platform.target, platform.portrait));
        to.zoom = 9;
      }
      if (id === theatre() && (!g.nodeul || setting === 'festival')) {
        const { eye, target } = S.HanStage.lens(g, setting === 'festival');
        if (flat) to.center = target.slice();
        else Object.assign(to, C.viewpoint(eye, target));
        to.zoom = g.nodeul ? 8.4 : 12;
      }
      change(to);
    }
    function routeOverview() {
      selected = '';
      ambient = false;
      transition = null;
      camera = { ...C.initial(g), pitch: 1.24, yaw: 0, overview: true };
      syncHash();
    }
    function planFromInput() {
      const raw = $('find').value;
      return R.itinerary(g, raw) || R.request(raw, g)?.plan;
    }
    function usePlan() {
      const plan = planFromInput();
      if (!plan || !trial.itinerary(plan, append)) return;
      append = false;
      dismiss(false);
      routeOverview();
      show('route');
      queue();
    }
    function checkpoint(index) {
      const v = trial.arrivals[index];
      if (!v || v.at > trial.path.length + 0.001) return;
      pause();
      ambient = false;
      trial.seek(v.at);
      if (v.code) focus(v.code);
      else {
        selected = '';
        dismiss(false);
        change({ ...C.initial(g), center: trial.pose().p, distance: 94, zoom: 6.25, pitch: 0.76 });
      }
      refresh(true);
      queue();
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
          narrow: null,
          overview: false,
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
      camera.overview = false;
      if (flat && view?.map) {
        const before = view.ground(x, y);
        camera.zoom = clamp(camera.zoom * factor, 0.32, 19);
        const after = C.optic(g, camera, trial.pose(), view.w, view.h, true, [
          0,
          view.h < 530 ? -0.035 : view.w < 650 ? -0.028 : -0.032,
        ]).ground(x, y);
        move(before, after);
      } else if (tracking()?.vessel)
        camera.distance =
          tracking().vessel === 'cruise'
            ? clamp(camera.distance / factor, 26, 95)
            : clamp(camera.distance / factor, 0.54, 1.39);
      else if (tracking()) camera.distance = clamp(camera.distance / factor, 1.61, 9);
      else if (camera.mode === 'orbit') camera.distance = clamp(camera.distance / factor, 6, 3290);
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
      camera.overview = false;
      if (!view) return;
      if (flat || (pan && camera.mode === 'orbit' && !tracking())) {
        move(view.ground(x - dx, y - dy), view.ground(x, y));
      } else if (camera.mode === 'orbit') {
        camera.yaw -= dx * 0.0064;
        const deck = tracking()?.vessel && tracking().vessel !== 'cruise';
        camera.pitch = deck
          ? clamp(camera.pitch + dy * 0.004, -0.69, 0.84)
          : clamp(camera.pitch + dy * 0.004, camera.indoor ? -0.34 : 0.045, 1.535);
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
      if (g && trial.arrivals.length) queue();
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
      <p>${t('장소의 기본 구도와 선택한 시간대, 공원 풍경을 공유합니다. 보행 경로와 신체 수치는 링크에 들어가지 않습니다.', 'Shares the preset view, lighting and park activity. Your walk and body readings stay private.')}</p>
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
        light: t('공원 풍경과 시간대', 'Park and time'),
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
          card.innerHTML = U.route(g, trial, t, l, day);
          $('append').checked = append;
          U.legs(card, g, trial, append);
        },
        light: () => {
          const settings = [
            ['quiet', t('사람 없이', 'Empty')],
            ['park', t('평소', 'Everyday')],
            ['festival', t('가상 공연', 'Show')],
          ];
          const active = setting === 'festival';
          const glimpse = g.nodeul
            ? t('노들섬 잔디마당', 'Nodeul Yard')
            : t('선유도 원형소극장', 'Seonyudo Amphitheatre');
          const mood = `<div class="han-kicker">${t('공원 풍경', 'Activity')}</div>
             <div class="han-settings">${settings.map(([key, label]) => button('scene-' + key, label, label, 'aria-pressed="' + (setting === key) + '"')).join('')}</div>
             <small>${glimpse} · ${t('공연과 방문객은 가상 연출입니다.', 'The show and visitors are fictional.')}</small>
             <div class="han-preview">${button('venue', t('장면 보기', 'View scene'), icon('eye', 16) + (active ? t('무대 보기', 'View stage') : t('관람석 보기', 'View seats')))}
               ${button('ambient', t('풍경만 재생', 'Animate scene only'), icon(ambient ? 'pause' : 'play', 15) + (ambient ? t('풍경 정지', 'Pause scene') : t('풍경 재생', 'Animate')), dead ? 'disabled' : 'aria-pressed="' + ambient + '"')}</div>
             <div class="han-companion">${button('cruise', t('유람선 타기', 'Board cruise'), icon('ship', 16) + t('유람선 타기', 'Board cruise') + icon('nextView', 14), dead ? 'disabled' : '')}</div>
             <div class="han-companion">${button('stroll', t('산책객 따라가기', 'Follow a visitor'), icon('walk', 16) + t('산책객 따라가기', 'Follow a visitor') + icon('nextView', 14), dead || setting === 'quiet' ? 'disabled' : '')}</div>
             <small>${t('풍경만 재생하면 걷는 거리와 몸의 시간은 그대로입니다.', 'Scene playback keeps the walk and the body clock on hold.')}</small>
             <div class="han-kicker">${t('빛과 시간대', 'Lighting')}</div>`;
          const keys = [
            t('하루 시각', 'Day clock'),
            t('아침', 'Morning'),
            t('낮', 'Afternoon'),
            t('해 질 녘', 'Dusk'),
            t('밤', 'Night'),
          ];
          card.innerHTML =
            mood +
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
      if (trial.arrivals.length) queue();
      pop.querySelector('button').focus({ preventScroll: true });
    }
    function newTour(n = null, shore = !!n && trial.mode.startsWith('shore')) {
      trial.tour(n, true, shore);
      append = false;
      dismiss();
      selected = '';
      camera = C.initial(g);
      if (shore) Object.assign(camera, g.shoreTrip.camera, { center: g.shoreTrip.camera.center.slice() });
      notice(
        n
          ? n + t('분 산책', ' min walk')
          : shore
            ? label(g.shoreTrip) + ' · ' + distance(trial.path.length)
            : t('한 바퀴로 돌아왔습니다.', 'Back on the loop.'),
      );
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
      if (k === 'pace') {
        pace = pace === 1 ? 4 : pace === 4 ? 8 : 1;
        return queue();
      }
      if (!dead && (k === 'cruise' || (k === 'stroll' && setting !== 'quiet'))) {
        flat = false;
        if (!scene) openGL();
        return observe(vistas.find((v) => v.key === k));
      }
      if (k.startsWith('look-')) return observe(vistas.find((v) => v.key === k.slice(5)));
      if (k === 'next-view' || k === 'prev-view') {
        const v = lookout();
        const group = vistas.filter((entry) => U.viewGroup(entry) === U.viewGroup(v));
        const i = group.indexOf(v);
        return observe(group[(i + group.length + (k === 'next-view' ? 1 : -1)) % group.length]);
      }
      if (k.startsWith('pin-')) return focus(k.slice(4));
      if (k === 'route-example') {
        const field = $('find');
        field.value = g.nodeul
          ? t('노들스탠드를 거쳐 한강대교까지', 'Nodeul Stand → Hangang Bridge')
          : t('매점 앞을 지나 양화선착장까지', 'Kiosk → Yanghwa pier');
        filterPlaces();
        field.focus({ preventScroll: true });
        $('proposal').scrollIntoView({ block: 'nearest' });
        return;
      }
      if (k === 'use-plan') return usePlan();
      if (k === 'show-route') {
        dismiss(false);
        routeOverview();
        refresh(true);
        queue();
        return;
      }
      if (k.startsWith('arrive-')) return checkpoint(Number(k.slice(7)));
      if (k.startsWith('checkpoint-')) return checkpoint(Number(k.slice(11)));
      if (k.startsWith('place-')) return focus(k.slice(6));
      if (k.startsWith('go-')) return edit(choice(k.slice(3)), append);
      if (k === 'event' || k.startsWith('scene-') || k === 'venue') {
        const value =
          k === 'event'
            ? setting === 'festival'
              ? 'park'
              : 'festival'
            : k === 'venue'
              ? setting
              : k.slice(6);
        if (!['park', 'quiet', 'festival'].includes(value)) return;
        const frameShow = value === 'festival' || setting === 'festival';
        setting = value;
        ambient = false;
        if (k === 'event' && value === 'festival') light = 3;
        if (k === 'venue' || frameShow) {
          if (!dead) {
            flat = false;
            if (!scene) openGL();
          }
          focus(theatre());
        } else {
          pause();
          dismiss();
        }
        refresh(true);
        queue();
        return;
      }
      if (k.startsWith('bus-') && !$('service').hidden) {
        pause();
        ambient = false;
        cue = { code: selected, phase: k.slice(4), at: clock };
        refresh(true);
        queue();
        return;
      }
      if (k === 'ambient' || k === 'animate') {
        if (dead) return;
        pause();
        ambient = !ambient;
        if (flat) {
          flat = false;
          if (!scene) openGL();
        }
        dismiss();
        queue();
        return;
      }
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
          blocks: S.HanMetro.exportBlocks(),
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
      if (k === 'shore' && g.shoreTrip) return newTour(null, true);
      if (k === 'undo') {
        if (trial.undo()) {
          selected = '';
          dismiss();
          if (trial.arrivals.length) routeOverview();
          else camera = C.initial(g);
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
        if (tracking())
          return change({
            ...camera,
            yaw: -tracking().at(visitorTime()).yaw - pi * (tracking().vessel === 'wake' ? 1.5 : 0.5),
          });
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
    on(panel, 'input', (e) => {
      if (e.target.id === 'han-find') filterPlaces();
    });
    on(panel, 'change', (e) => {
      if (e.target.id === 'han-append') {
        append = e.target.checked;
        filterPlaces();
        U.legs(card, g, trial, append);
      }
    });
    on($('sail'), 'input', (e) => {
      if (!tracking()?.vessel) return;
      pause();
      ambient = false;
      vesselTime = e.target.valueAsNumber / S.HanCruise.speed;
      if (flat) camera.center = markerAt(lookout()).anchor;
      motion();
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
        if (hit && (flat || (!tracking() && camera.mode === 'orbit' && view.distance > 48)))
          edit(hit, e.shiftKey);
        else if (tracking() && !flat) {
          pause();
          ambient = !ambient;
          queue();
        } else if (selected) {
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

    function filterPlaces() {
      const plan = planFromInput();
      const preview = plan && trial.draft(plan, append);
      const proposed = $('proposal');
      proposed.hidden = !preview;
      proposed.innerHTML = U.proposal(g, preview, t);
      const hits = preview ? [] : R.search(g, $('find').value);
      const picked = new Set(hits);
      const rows = $('results').children;
      for (let i = 0; i < g.names.length; i++) rows[i].hidden = !picked.has(g.names[i]);
      $('count').textContent = preview
        ? t('경로', 'Route')
        : hits.length
          ? t(hits.length + '곳', String(hits.length))
          : t('결과 없음', 'No matches');
      return hits;
    }
    function keydown(e) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      if (drawer === 'route' && e.target.id === 'han-find') {
        if (e.key === 'Escape' && e.target.value) {
          e.preventDefault();
          e.stopImmediatePropagation();
          e.target.value = '';
          filterPlaces();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          const hits = filterPlaces();
          if (!$('proposal').hidden) return usePlan();
          if (hits.length === 1) focus(hits[0].code);
          else if (hits.length) btn('place-' + hits[0].code).focus();
          return;
        }
      }
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (drawer) dismiss();
        else if (clean) cleanMode(false);
        else if (playing || manual) pause();
        else if (ambient) {
          ambient = false;
          queue();
        } else if (selected) {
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
        if (!e.repeat && (tracking() || lookout()?.bridge) && !flat) {
          pause();
          ambient = !ambient;
          queue();
        } else if (!e.repeat) play();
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
      open({ park, minutes, plan, spot, light: initialLight, setting: initialSetting });
    } catch (err) {
      dispose();
      throw err;
    }
    return { dispose, open };
  }
  S.HanView = Object.freeze({ create });
})(globalThis);
