/* Local input and rendering loop. Stop on blur, release all controls on
 * disposal. A stationary scene redraws on change, except for the optional
 * rain and snow pass which reuses cached window coverage. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap,
    R = S.HomeRender,
    P = S.HomePlayer,
    V = S.HomeView;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function overhead(canvas) {
    const ctx = canvas.getContext('2d');
    let project;
    const draw = (scene) => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const compact = h <= 532 && !scene.previewSun;
      const k = Math.min(w / 10.6, compact ? (h - 128) / 7.9 : h / 9.8),
        cx = w * 0.5 - 0.1 * k,
        cy = compact ? (h - 12) / 2 : h * 0.49;
      const r = Math.min(2, root.devicePixelRatio || 1);
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(h * r);
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.fillStyle = '#1d292e';
      ctx.fillRect(0, 0, w, h);
      project = ([x, , z]) => [cx + x * k, cy + z * k, 1];
      const rect = ([a, b, c, d], fill, line = false) => {
        ctx.fillStyle = fill;
        ctx.fillRect(cx + a * k, cy + b * k, (c - a) * k, (d - b) * k);
        if (line) {
          ctx.strokeStyle = '#947b61';
          ctx.strokeRect(cx + a * k, cy + b * k, (c - a) * k, (d - b) * k);
        }
      };
      rect(M.extent, '#ddc2a1');
      rect([1.96, 0.83, 5, 3.75], '#d6e3e0');
      rect([-0.96, -3.24, 0.9, -0.43], '#f5e9d7');
      rect([2, -3.75, 5, 0.71], '#e9cfae');
      for (const a of M.walls) rect(a, '#584b42');
      for (const [name, b] of Object.entries(M.furniture)) {
        const padded = ['bed', 'sofa', 'stool', 'toilet', 'basin'].includes(name);
        rect(b, padded ? '#fff7e7' : '#b18560', true);
      }
      ctx.beginPath();
      ctx.setLineDash([6, 3]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#116154';
      for (const point of [scene.p, ...scene.path]) ctx.lineTo(cx + point[0] * k, cy + point[1] * k);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      ctx.translate(cx + scene.p[0] * k, cy + scene.p[1] * k);
      ctx.rotate(scene.heading);
      if (scene.tray?.length) {
        const size = Math.max(32, k * 0.51);
        const offset = -Math.max(16, k * 0.35);
        ctx.fillStyle = '#986438';
        ctx.fillRect(-size / 2, offset - size * 0.32, size, size * 0.64);
        ctx.fillStyle = '#ffe3bd';
        for (const slot of S.HomeTray.layout(scene.tray)) {
          ctx.beginPath();
          ctx.arc(
            slot.x * size * 2,
            offset + slot.z * size * 2,
            slot.diameter * size * 0.74 * slot.scale,
            0,
            2 * Math.PI,
          );
          ctx.fill();
        }
      }
      ctx.fillStyle = '#115e5c';
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(9, k * 0.26), Math.max(7, k * 0.203), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#422f23';
      ctx.beginPath();
      ctx.arc(0, -2, Math.max(5, k * 0.126), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return { project, ground: (x, y) => [(x - cx) / k, (y - cy) / k] };
    };
    return { draw };
  }
  function create(scope, player, callbacks, signal, t) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    let canvas = $('surface');
    const pad = $('pad'),
      keys = new Set(),
      touch = new Map();
    const on = (node, type, fn, opts = {}) => node.addEventListener(type, fn, { signal, ...opts });
    let renderer = null,
      flat,
      view,
      plan = !!player.plan,
      drag = null,
      stick = null,
      gesture = 0;
    let openedAt = null;
    let rainTimer = 0,
      rainFrame = 0,
      weatherTime = 0,
      weatherLast = null;
    function weatherStop() {
      clearTimeout(rainTimer);
      cancelAnimationFrame(rainFrame);
      weatherLast = null;
    }
    function weatherTick(now) {
      if (weatherLast !== null) weatherTime += Math.min(0.25, Math.max(0, (now - weatherLast) * 0.001));
      weatherLast = now;
      return weatherTime;
    }
    // Between body updates the wet windows can animate from cached
    // surfaces. Never enter the movement loop or run a background clock.
    function weatherIdle() {
      if (!renderer || signal.aborted || document.hidden || frame || walkHold || preview?.paused) return;
      rainTimer = setTimeout(
        () => {
          rainFrame = requestAnimationFrame((now) => {
            if (!renderer || signal.aborted || document.hidden || frame || walkHold || preview?.paused) return;
            if (renderer.animateWeather(weatherTick(now))) weatherIdle();
          });
        },
        renderer.software ? 65 : 21,
      );
    }
    const walkingTime = { elapsed: 0, turns: 0 };
    let ticking = false;
    function motionTime(s) {
      const { data, at } = callbacks.state();
      walkingTime.elapsed += s;
      walkingTime.turns += (s * data.breaths[at]) / 60;
    }
    // Share the foreground clock. No extra timers, no background motion.
    // A clock tick need not draw the apartment if the person is off screen.
    function rest(ready, seconds) {
      const changed = ready !== ticking;
      ticking = ready;
      if (changed) redraw();
      if (!ready || !seconds || reduced || preview || player.walking || onMove()) return;
      motionTime(seconds);
      if (
        (!$('organs').hidden && !$('breath').hidden) ||
        (!flat &&
          !renderer.software &&
          (plan || view?.body || (view && R.mirrorPlane(view, canvas.clientWidth, canvas.clientHeight))))
      )
        redraw();
    }
    let frame = 0,
      last = 0,
      still = 0,
      preview = null,
      walkHold = false,
      walkOrbit = null,
      current = '',
      zoom = 1;
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const labels = Object.fromEntries(
      Object.entries(M.stations).map(([id, s]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.hm = 'go-' + id;
        b.setAttribute('aria-label', t(...s[2]));
        b.tabIndex = -1;
        b.innerHTML = S.WorldView.icon(V.iconAt[id], 15) + `<span>${t(...s[2])}</span>`;
        b.hidden = true;
        $('markers').appendChild(b);
        return [id, b];
      }),
    );
    // Only visible objects get a hint. Cache a destination's route while the
    // cursor moves over it. There are no walking or clock effects on hover.
    const hint = $('hint'),
      ghost = $('path-hint');
    let hovered = '',
      width = 0,
      height = 0;
    function clearHint() {
      if (!hovered) return;
      hovered = '';
      canvas.removeAttribute('data-over');
      hint.hidden = true;
      ghost.removeAttribute('d');
    }
    function describe(id, x, y) {
      if (!id || drag || onMove() || !view || preview || blocked() || callbacks.busy()) return clearHint();
      if (hovered !== id) {
        clearHint();
        const climate = id === 'climate';
        let detail = '';
        if (climate) {
          const env = callbacks.state();
          detail = env.temperature + '°C · ' + V.climateText(env);
        } else {
          const path = M.route(player.p, M.stations[id][0]);
          if (!path) return;
          const points = [player.p, ...path];
          const metres = path.reduce((d, p, i) => d + M.dist(p, points[i]), 0);
          if (metres > 0.05) {
            ghost.setAttribute('d', points.map(([x, z], i) => (i ? 'L' : 'M') + x + ' ' + z).join(''));
            detail = metres.toFixed(1) + ' m';
          } else detail = t('사용', 'Use');
        }
        hovered = id;
        canvas.dataset.over = id;
        const title = climate ? t('실내 환경', 'Room settings') : V.place(id, t);
        hint.innerHTML =
          S.WorldView.icon(climate ? 'sliders' : V.iconAt[id], 16) +
          '<b>' +
          title +
          '</b><span>' +
          detail +
          '</span>';
        hint.hidden = false;
        width = hint.offsetWidth;
        height = hint.offsetHeight;
      }
      hint.style.left = clamp(x + 15, 8, canvas.clientWidth - width - 8) + 'px';
      hint.style.top = (y + height + 26 > canvas.clientHeight ? y - height - 15 : y + 16) + 'px';
    }
    for (const [id, b] of Object.entries(labels)) {
      on(b, 'pointermove', (e) => {
        if (e.pointerType === 'mouse') describe(id, ...point(e));
      });
      on(b, 'pointerleave', clearHint);
    }
    function fallback() {
      weatherStop();
      clearHint();
      if (flat || signal.aborted) return;
      const c = canvas.cloneNode();
      canvas.replaceWith(c);
      canvas = c;
      flat = overhead(c);
      renderer?.dispose();
      renderer = null;
      plan = true;
      scope.dataset.flat = 'true';
      scope.dataset.pantry = 'false';
      $('shelves').hidden = true;
      if (view) {
        inputs();
        redraw();
      }
    }
    try {
      renderer = R.create(canvas, () => redraw());
    } catch {
      fallback();
    }
    if (!renderer) fallback();
    on(canvas, 'webglcontextlost', () => fallback());
    const onMove = () =>
      !walkHold && !!(player.path.length || player.target || keys.size || stick || (preview && !preview.paused));
    function neutral() {
      clearHint();
      keys.clear();
      stick = null;
      drag = null;
      touch.clear();
      pad.firstElementChild.style.transform = '';
    }
    function cancel() {
      walkHold = false;
      walkOrbit = null;
      neutral();
      P.stop(player);
      if (preview?.original) {
        const original = preview.original;
        plan = !!flat || original.plan;
        zoom = original.zoom;
        Object.assign(player, { plan: original.plan, follow: original.follow, heading: original.heading });
        renderer?.rig.reset();
      }
      preview = null;
      last = 0;
      // Clear the old activity's controls before publishing idle state,
      // even while a slow GPU is still drawing the last view.
      updateLens(false);
      scope.dataset.carrying = '0';
      redraw();
    }
    // Scrub a single stride on a copy of the camera scene. Never seek
    // the navigation controller, step the body clock or emit footfalls.
    const stride = $('stride'),
      shoes = $('shoes');
    on(stride, 'input', () => {
      if (!walkOrbit) return;
      walkOrbit.percent = stride.valueAsNumber;
      redraw();
    });
    on(shoes, 'click', () => {
      if (!walkOrbit) return;
      walkOrbit.feet = !walkOrbit.feet;
      redraw();
    });
    function strideView(scene) {
      if (!walkOrbit || preview) return;
      scene.walking = true;
      scene.guide = scene.pivot = null;
      const percent = walkOrbit.percent;
      if (percent != null) scene.phase = (0.25 + percent / 100) * 2 * Math.PI;
      const value = percent ?? Math.round(((scene.phase / (2 * Math.PI) + 0.75) % 1) * 100);
      const [left, right] = S.HomeGait.frame(scene.phase).feet;
      const support = left.swing ? t('오른발', 'Right') : right.swing ? t('왼발', 'Left') : t('양발', 'Both');
      const label = support + ' · ' + value + '%';
      stride.value = String(value);
      stride.setAttribute('aria-valuetext', label);
      $('support').textContent = label;
      shoes.setAttribute('aria-pressed', String(!!walkOrbit.feet));
    }
    function updateLens(close) {
      $('step-tools').hidden = !(close && walkOrbit && !preview);
      const lens = $('inspect');
      lens.hidden = (!preview && !player.target) || !!flat;
      scope.querySelector('[data-hm="undo"]').hidden = !lens.hidden;
      lens.setAttribute('aria-pressed', String(close));
      lens.title = close
        ? t('원래 시점으로 돌아가기 (Z)', 'Restore view (Z)')
        : t('행동 확대 (Z)', 'Action close-up (Z)');
      lens.setAttribute('aria-label', lens.title);
      scope.dataset.closeup = String(close);
    }
    function updateLabels(w, h) {
      const close = inspecting();
      const active = close || (!plan && player.follow);
      updateLens(close);
      const currentPose = preview?.cfg.pose || player;
      const [a, b] = currentPose.p;
      const path = [currentPose.p, ...player.path];
      $('route').setAttribute('d', path.map(([x, z], i) => (i ? 'L' : 'M') + x + ' ' + z).join(''));
      $('me').setAttribute('transform', `translate(${a} ${b}) rotate(${(currentPose.heading * 180) / Math.PI})`);
      $('room').textContent = V.placeName(currentPose.p, t);
      const near = preview ? null : M.nearest(player.p, plan ? undefined : player.yaw);
      Object.assign(scope.dataset, {
        x: a.toFixed(4),
        z: b.toFixed(4),
        near: near || '',
        target: player.target || '',
        mode: flat ? 'flat' : active ? 'follow' : plan ? 'plan' : 'first',
        orbit: close ? lensState().azimuth.toFixed(3) : '',
        scale: close ? lensState().zoom.toFixed(3) : '',
        arm: view.distance?.toFixed(3) || '',
      });
      $('view').textContent =
        plan && !close
          ? player.follow
            ? t('따라가기', 'Follow')
            : t('눈높이', 'Walk')
          : t('집 전체', 'Overview');
      const c = scope.querySelector('[data-hm="camera"]');
      c.setAttribute('aria-pressed', String(active));
      c.title = active
        ? t('눈높이로 보기 (C)', 'First person (C)')
        : t('캐릭터 따라가기 (C)', 'Follow character (C)');
      c.setAttribute('aria-label', c.title);
      $('camera').textContent = active ? t('눈높이', 'First person') : t('3인칭', 'Follow');
      const moving = !!(player.target || preview || player.path.length);
      const show = (moving || (plan && h <= 532) ? '' : near) || '';
      if (show !== current) {
        current = show;
        $('near').innerHTML = show
          ? V.btn(
              'use-' + show,
              V.place(show, t),
              `<kbd>E</kbd> ${V.place(show, t)} ${S.WorldView.icon('more', 16)}`,
              'hm-glass',
            )
          : '';
      }
      $('near').hidden = !show;
      for (const [id, label] of Object.entries(labels)) {
        const station = M.stations[id],
          at = station[1],
          pos = view.project(view.body ? [at[0], at[1] + 0.178, at[2]] : at);
        let visible = !!pos && !preview;
        if (!plan) {
          // A single unobtrusive marker in walking view. Keep it off the
          // far side of the bathroom and bedroom walls.
          const line = M.room(player.p) === M.room(station[0]) || (player.p[0] < 1.84 && station[0][0] < 1.84);
          visible = visible && line && (id === player.target || (!moving && id === near));
        }
        if (visible) {
          const [x, y] = pos;
          visible = x > 10 && x < w - 10 && y > 16 && y < h - 14;
          if (visible) {
            label.style.left = x + 'px';
            label.style.top = y + 'px';
            label.dataset.active = String(id === player.target || id === near);
          }
        }
        label.hidden = !visible;
      }
    }
    function showShelves(view, ready) {
      const shelf = $('shelves');
      if (!ready) {
        shelf.hidden = true;
        return;
      }
      for (const { id, x, y, width, height } of S.HomePantry.targets(view)) {
        const b = shelf.querySelector(`[data-hm="pick-${id}"]`);
        Object.assign(b.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
      }
      shelf.hidden = false;
    }
    function draw(moving = false, dt = Infinity) {
      if (signal.aborted || document.hidden) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const scene = { ...player, ...preview?.cfg.pose, ...callbacks.state(), plan, zoom };
      scope.dataset.carrying = String(scene.tray?.length || 0);
      scope.dataset.sunMinute = String(scene.sunMinute ?? scene.minute);
      if (scene.tray?.length && !plan) {
        // Keep the tray and both wrists in view without changing the
        // saved heading, pitch or zoom. Turn toward the table at the end.
        if (player.walking || player.pivot) scene.yaw = scene.heading;
        scene.pitch = -0.53;
      }
      if (!flat && scene.pantry) {
        const time = performance.now();
        openedAt ??= time;
        scene.plan = scene.follow = false;
        scene.cabinet = reduced ? 1 : clamp((time - openedAt) / 580, 0.001, 1);
        if (scene.cabinet < 1) redraw();
      } else openedAt = null;
      if (inspecting()) {
        scene.plan = false;
        scene.follow = true;
        scene.orbit = lensState();
        strideView(scene);
      }
      if (preview) {
        scene.action = { ...preview.cfg, phase: preview.fraction };
        if (!scene.orbit && !plan && (!reduced || preview.review || preview.cfg.hold) && !player.follow) {
          const pose = S.HomeActor.seat(scene.action.id, scene.action.kind);
          if (pose) {
            const w = Math.min(1, Math.sin(Math.PI * preview.fraction) * 2.3);
            const s =
              preview.review || preview.cfg.hold || preview.cfg.kind === 'wash' || preview.cfg.id === 'sink'
                ? 1
                : w * w * (3 - 2 * w);
            scene.p = scene.p.map((x, i) => x + s * (pose.p[i] - x));
            scene.height = 1.54 + s * (pose.height - 1.54);
            const angle = pose.yaw - scene.yaw;
            scene.yaw += s * Math.atan2(Math.sin(angle), Math.cos(angle));
            scene.pitch += s * (pose.pitch - scene.pitch);
            if (scene.action.id === 'sink') scene.pitch += 0.305 * S.HomeKitchen.describe(scene.action).reach;
          }
        }
      }
      if (preview)
        preview.track ??= S.HomeBreath.track(
          scene.data.breaths,
          preview.cfg.at,
          preview.cfg.kept,
          preview.seconds,
          preview.timeline,
        );
      const time = preview ? preview.track(preview.fraction, scene.at) : walkingTime;
      const body = S.HomeBreath.read(scene.data, scene.at, time);
      const idle = ticking && !preview && !walkHold && !player.walking;
      if (!preview && !player.walking && (!idle || reduced)) body.lid = 0;
      scene.motion = callbacks.breathe(body, scene.data, scene.at, time.elapsed, !onMove() && !idle);
      scene.resting = idle && !reduced;
      if (player.target) scene.highlight = [...M.stations[player.target][1], 0.63];
      if (flat) view = flat.draw(scene);
      else {
        view = R.camera(w, h, scene, renderer.rig, reduced ? Infinity : dt);
        const wet = scene.sky === 'rain' || scene.sky === 'snow';
        clearTimeout(rainTimer);
        cancelAnimationFrame(rainFrame);
        const animate = wet && !scene.plan && !scene.cabinet && !reduced && !walkHold && !preview?.paused;
        if (!animate) weatherLast = null;
        scene.weatherTime = animate ? weatherTick(performance.now()) : weatherTime;
        renderer.render(
          view,
          scene,
          moving || !!scene.lightDrag || view.settling || (scene.cabinet && scene.cabinet < 1),
        );
        if (scene.cabinet) showShelves(view, scene.cabinet === 1);
        const info = renderer.info();
        if (animate && info.weatherMotion) weatherIdle();
        scope.dataset.windows = String(info.windows);
        scope.dataset.outside = scene.sky;
        scope.dataset.lit = String(info.ready);
        scope.dataset.gloss = String(info.glossy);
        scope.dataset.shadows = String(info.shadows);
        scope.dataset.sunMaps = String(info.sunMaps);
      }
      if (callbacks.sound.level && !preview?.review) {
        const yaw = flat || scene.plan ? 0 : Math.atan2(view.vp[8], view.vp[0]);
        const filling = scene.action?.id === 'sink' && scene.action.kind === 'water';
        const tap =
          !preview || preview.paused
            ? 0
            : filling
              ? S.HomeKitchen.describe(scene.action).tap
              : scene.action?.kind === 'wash'
                ? S.HomeWash.wet(scene.action.phase)
                : 0;
        callbacks.sound.listen({
          p: scene.p,
          yaw,
          sky: scene.sky,
          air: scene.air,
          tap,
          source: filling ? S.HomeCup.sink.spout : undefined,
        });
      }
      if (moving || onMove() || preview || view.settling) clearHint();
      updateLabels(w, h);
    }
    function redraw() {
      if (signal.aborted || frame || document.hidden) return;
      frame = requestAnimationFrame(tick);
    }
    function tick(now) {
      frame = 0;
      if (signal.aborted || document.hidden) return;
      const dt = last ? Math.max(0, (now - last) / 1000) : 1 / 60;
      last = now;
      const active = onMove();
      if (preview && !preview.paused) {
        const state = preview,
          before = state.fraction;
        state.fraction =
          reduced && !state.review && !state.cfg.hold
            ? state.end
            : Math.min(state.end, state.fraction + Math.min(0.24, dt / state.seconds));
        if (!state.review && !(reduced && !state.cfg.hold))
          callbacks.sound.action(state.cfg, before, state.fraction);
        if (state.fraction === state.end && state.review) state.paused = true;
        state.update(state.fraction, state.paused);
        if (state.fraction === state.end && !state.review) {
          neutral();
          preview = null;
          updateLens(false);
          state.finish();
        }
      } else if (active) {
        const pressed = (...codes) => Number(codes.some((k) => keys.has(k)));
        const controls = {
          forward: pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown') + (stick?.z || 0),
          right: pressed('KeyD') - pressed('KeyA') + (stick?.x || 0),
          spin: pressed('ArrowRight') - pressed('ArrowLeft'),
          tilt: pressed('KeyF') - pressed('KeyR'),
        };
        const before = player.p;
        const { m, arrived } = P.step(player, dt, controls, plan, reduced);
        if (m && !callbacks.move(m)) {
          player.p = before;
          cancel();
          return;
        }
        if (m) {
          motionTime(m / S.HomeDay.speed);
          callbacks.sound.step(player, m);
        }
        if (arrived) callbacks.arrive(arrived);
      }
      draw(active || !!drag, dt);
      if (onMove() || view?.settling) redraw();
      else {
        if (active || drag) settle();
        last = 0;
      }
    }
    function settle() {
      clearTimeout(still);
      still = setTimeout(() => {
        if (!onMove() && !drag) {
          if (!walkHold) {
            player.bob = 0;
            player.walking = false;
          }
          callbacks.still();
          redraw();
        }
      }, 113);
    }
    function go(id, point = null, approach = null) {
      if (!P.go(player, id, point, approach)) return false;
      walkHold = false;
      walkOrbit = null;
      redraw();
      return true;
    }
    const lensState = () => preview?.orbit || walkOrbit;
    function inspecting() {
      return !!(lensState() && !flat);
    }
    function inspect() {
      if ((!preview && !player.target) || flat) return;
      if (!(preview?.paused || walkHold)) pause(true);
      const next = lensState() ? null : { azimuth: 0, tilt: 0, zoom: 1 };
      if (preview) preview.orbit = next;
      else walkOrbit = next;
      renderer?.rig.reset();
      redraw();
    }
    function orbit(dx, dy, factor = 1) {
      if ((!preview && !player.target) || flat) return;
      if (!inspecting()) inspect();
      const lens = lensState();
      lens.azimuth += dx;
      lens.tilt = clamp(lens.tilt + dy, -0.72, 1.12);
      lens.zoom = clamp(lens.zoom * factor, 0.62, 2.22);
      redraw();
    }
    function toggle(camera = false) {
      if (inspecting()) {
        if (preview) preview.orbit = null;
        walkOrbit = null;
        if (camera) {
          player.follow = false;
          plan = false;
        } else plan = true;
        player.plan = plan;
        zoom = 1;
        renderer?.rig.reset();
        redraw();
        return;
      }
      clearHint();
      if (flat) {
        callbacks.flat();
        return;
      }
      if (camera) {
        player.follow = plan || !player.follow;
        if (!player.follow && !player.walking && !player.pivot) player.heading = player.yaw;
        plan = false;
      } else plan = !plan;
      player.plan = plan;
      zoom = 1;
      redraw();
    }
    function restore() {
      cancel();
      plan = !!flat || !!player.plan;
      zoom = 1;
      renderer?.rig.reset();
      redraw();
    }
    // The displayed clock may move both ways. Only finishing a new action
    // can call the commit callback. A replay never has one.
    function action(cfg, update, finish = null) {
      P.stop(player);
      neutral();
      const review = finish === null;
      const seconds =
        cfg.kind === 'wash'
          ? S.HomeWash.seconds
          : cfg.kind === 'water'
            ? (cfg.id === 'sink' ? 4.6 : 3.05) * S.HomeCup.cycles(cfg)
            : cfg.kind === 'asleep'
              ? 4.6
              : cfg.kind === 'ergometer'
                ? 2.8
                : cfg.kind === 'rest'
                  ? 2
                  : 2.8 * Math.min(4, cfg.foods?.length || 1);
      const { follow, heading } = player;
      const timeline = cfg.kind === 'water' ? S.HomeCup.timeline(cfg) : null;
      const end = timeline?.end ?? 1;
      preview = {
        timeline,
        end,
        cfg,
        seconds,
        review,
        // Canvas2D forces a plan on screen even if the saved view is 3D.
        original: review ? { follow, heading, zoom, plan: player.plan } : null,
        fraction: review ? 0.285 * end : 0,
        paused: review || !!cfg.hold,
        update: timeline ? (phase, paused) => update(timeline.read(phase), paused, phase) : update,
        finish,
      };
      last = 0;
      preview.update(preview.fraction, preview.paused);
      redraw();
    }
    function pause(value = !(preview?.paused || walkHold)) {
      if (!preview) {
        if (!player.target) return;
        walkHold = value;
        if (!value) walkOrbit = null;
        callbacks.halt(value);
        last = 0;
        redraw();
        return;
      }
      if (!value && preview.review && preview.fraction === preview.end) preview.fraction = 0;
      preview.paused = value;
      last = 0;
      preview.update(preview.fraction, value);
      redraw();
    }
    function seek(fraction) {
      if (!preview || !Number.isFinite(fraction)) return;
      const t = clamp(fraction, 0, 1);
      preview.fraction = preview.timeline ? preview.timeline.seek(t) : t;
      pause(true);
    }
    const blocked = () => !$('sheet').hidden;
    const wake = () => {
      if (!blocked()) canvas.focus({ preventScroll: true });
    };
    function manual() {
      if (callbacks.busy() || player.path.length) callbacks.interrupt();
    }
    function keydown(e) {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || signal.aborted) return;
      if (!blocked() && e.key === 'Escape' && !$('organs').hidden) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.inside();
        return;
      }
      if (e.key === 'Escape' && (blocked() || callbacks.busy() || player.path.length)) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.interrupt();
        return;
      }
      if ((preview || player.target) && e.code === 'Space' && !e.target.closest?.('button')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) pause();
        return;
      }
      if (blocked() || e.target.closest?.('input:not(#hm-seek):not(#hm-stride),textarea,select')) return;
      if (e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) callbacks.flow();
        return;
      }
      if (e.code === 'KeyO') {
        e.preventDefault();
        if (!e.repeat) callbacks.inside();
        return;
      }
      if (e.target.closest?.('#hm-organs') && (e.defaultPrevented || e.code.startsWith('Arrow'))) return;
      if ((preview || player.target) && !flat && e.code === 'KeyZ') {
        e.preventDefault();
        if (!e.repeat) inspect();
        return;
      }
      if (['hm-seek', 'hm-stride'].includes(e.target.id) && !['KeyV', 'KeyC'].includes(e.code)) return;
      if (inspecting() || (walkHold && !flat)) {
        const motion = {
          ArrowLeft: [-0.14, 0],
          ArrowRight: [0.14, 0],
          ArrowUp: [0, 0.105],
          ArrowDown: [0, -0.105],
          Equal: [0, 0, 1.15],
          NumpadAdd: [0, 0, 1.15],
          Minus: [0, 0, 1 / 1.15],
          NumpadSubtract: [0, 0, 1 / 1.15],
        }[e.code];
        if (motion) {
          e.preventDefault();
          orbit(...motion);
          return;
        }
      }
      if (e.code === 'KeyV' || e.code === 'KeyE' || e.code === 'KeyC') {
        e.preventDefault();
        if (e.repeat) return;
        if (e.code === 'KeyV' || e.code === 'KeyC') toggle(e.code === 'KeyC');
        else if (!callbacks.busy()) callbacks.use(M.nearest(player.p, plan ? undefined : player.yaw));
        return;
      }
      if (!/^(?:Arrow(?:Left|Right|Up|Down)|Key[WASDRF])$/.test(e.code)) return;
      e.preventDefault();
      manual();
      keys.add(e.code);
      redraw();
    }
    on(root, 'keydown', keydown);
    on(root, 'keyup', (e) => {
      if (keys.delete(e.code)) settle();
    });
    on(root, 'blur', () => {
      neutral();
      settle();
    });
    on(document, 'visibilitychange', () => {
      weatherStop();
      neutral();
      last = 0;
      if (!document.hidden) redraw();
    });
    function point(e) {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }
    function adjust(factor) {
      clearHint();
      if (inspecting() || ((preview?.paused || walkHold) && !flat && !plan)) return orbit(0, 0, factor);
      zoom = clamp(zoom * factor, 1, plan ? 2.4 : 1.68);
      redraw();
    }
    function inputs() {
      on(
        canvas,
        'wheel',
        (e) => {
          if (!blocked()) {
            e.preventDefault();
            adjust(Math.exp(-e.deltaY * 0.0014));
          }
        },
        { passive: false },
      );
      on(canvas, 'pointerleave', clearHint);
      on(canvas, 'pointerdown', (e) => {
        clearHint();
        if (blocked()) {
          if (scope.dataset.pantry !== 'true') callbacks.dismiss();
          return;
        }
        if (e.button !== 0 || (preview && (flat || (!inspecting() && (plan || !preview.paused))))) return;
        wake();
        canvas.setPointerCapture(e.pointerId);
        const [x, y] = point(e);
        touch.set(e.pointerId, [x, y]);
        if (touch.size === 2) {
          gesture = M.dist(...touch.values());
          drag = null;
        } else if (touch.size === 1) drag = { id: e.pointerId, x, y, d: 0 };
      });
      on(canvas, 'pointermove', (e) => {
        if (!touch.has(e.pointerId)) {
          if (e.pointerType === 'mouse' && !e.buttons && view && !flat && !onMove() && !preview && !blocked()) {
            const [x, y] = point(e);
            describe(P.pick(view, x, y, plan)?.id, x, y);
          }
          return;
        }
        const [x, y] = point(e);
        touch.set(e.pointerId, [x, y]);
        if (touch.size === 2) {
          const d = M.dist(...touch.values());
          if (d > 8 && gesture > 8) adjust(d / gesture);
          gesture = d;
          return;
        }
        if (!drag || drag.id !== e.pointerId || (plan && !inspecting())) return;
        const dx = x - drag.x,
          dy = y - drag.y;
        drag.x = x;
        drag.y = y;
        drag.d += Math.hypot(dx, dy);
        if (drag.d <= 4) return;
        if (preview || walkHold) {
          const k = 3.8 / Math.max(304, Math.min(canvas.clientWidth, canvas.clientHeight));
          return orbit(-dx * k, dy * k);
        }
        if (callbacks.busy() || player.path.length) {
          callbacks.interrupt();
          return;
        }
        turn(dx, dy);
      });
      function turn(dx, dy) {
        const k = 2.1 / Math.max(320, Math.min(canvas.clientHeight, canvas.clientWidth));
        P.turn(player, -dx * k, -dy * k);
        redraw();
      }
      function end(e) {
        touch.delete(e.pointerId);
        if (!drag || drag.id !== e.pointerId) return;
        const clicked = e.type === 'pointerup' && drag.d <= 4;
        drag = null;
        settle();
        if (!clicked || !view || preview || callbacks.busy() || blocked()) return;
        const [x, y] = point(e);
        const pick = flat ? { point: view.ground(x, y), id: null } : P.pick(view, x, y, plan);
        if (pick?.id === 'climate') callbacks.climate();
        else if (pick) callbacks.request(pick.id, pick.point);
      }
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(canvas, ev, end);
    }
    inputs();
    function joystick(e) {
      const r = pad.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        z = e.clientY - r.top - r.height / 2;
      const d = Math.max(r.width * 0.3, Math.hypot(x, z));
      stick = { id: e.pointerId, x: x / d, z: -z / d };
      pad.firstElementChild.style.transform = `translate(${(x / d) * 23}px,${(z / d) * 23}px)`;
      redraw();
    }
    on(pad, 'pointerdown', (e) => {
      if (blocked()) return;
      manual();
      pad.setPointerCapture(e.pointerId);
      joystick(e);
    });
    on(pad, 'pointermove', (e) => {
      if (stick?.id === e.pointerId) joystick(e);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(pad, ev, (e) => {
        if (stick?.id === e.pointerId) {
          stick = null;
          pad.firstElementChild.style.transform = '';
          settle();
        }
      });
    const observer = new ResizeObserver(redraw);
    observer.observe(scope);
    signal.addEventListener(
      'abort',
      () => {
        weatherStop();
        observer.disconnect();
        cancelAnimationFrame(frame);
        clearTimeout(still);
        renderer?.dispose();
      },
      { once: true },
    );
    redraw();
    return {
      redraw,
      rest,
      cancel,
      go,
      action,
      pause,
      inspect,
      seek,
      wake,
      toggle,
      restore,
      get idle() {
        return !onMove() && !drag && !touch.size && !preview;
      },
      get flat() {
        return !!flat;
      },
      diagnostics: () => renderer?.info(),
    };
  }
  S.HomeScene = Object.freeze({ create });
})(globalThis);
