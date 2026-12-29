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
  function create(scope, player, callbacks, signal, t) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    let canvas = $('surface');
    const floor = S.HomePlan.surface(redraw, signal);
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
    const walkingTime = { elapsed: 0, turns: 0, beats: 0 };
    let ticking = false;
    function motionTime(s) {
      const { data, at } = callbacks.state();
      walkingTime.elapsed += s;
      walkingTime.turns += (s * data.breaths[at]) / 60;
      walkingTime.beats += (s * data.hr[at]) / 60;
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
        anchored() ||
        (!$('organs').hidden && !$('breath').hidden) ||
        (!flat &&
          !renderer.software &&
          (plan || view?.body || view?.ownBody || (view && R.mirrorPlane(view))))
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
    const preference = root.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = preference.matches;
    const pace = S.HomeBreath.idlePace();
    let idleMode = 'auto',
      poseTimer = 0;
    function endPose() {
      clearTimeout(poseTimer);
      pace.step(0, false);
      if (scope.dataset.idleMotion === 'true') scope.dataset.idleMotion = 'false';
    }
    function setIdle(value) {
      if (!['off', 'auto', 'on'].includes(value)) return;
      idleMode = value;
      endPose();
      redraw();
    }
    // An open window may use the visual clock in stationary first person.
    // Replays, measurements and the P clock own their frames.
    function canPose() {
      return (
        renderer &&
        !signal.aborted &&
        !document.hidden &&
        document.hasFocus() &&
        pace.permitted(idleMode, reduced, renderer.software, root.navigator?.connection?.saveData) &&
        !ticking &&
        !preview &&
        !walkHold &&
        !onMove() &&
        !player.walking &&
        !drag &&
        !touch.size &&
        !balance.active &&
        !eye.active &&
        !forehead.active &&
        !dew.active &&
        !watch.active &&
        !night.active &&
        !section.active &&
        !shirt.active &&
        (portrait || (!plan && (player.follow || view?.ownBody || rail?.value > 0))) &&
        !blocked() &&
        !callbacks.busy() &&
        $('organs').hidden &&
        document.activeElement !== $('input')
      );
    }
    on(preference, 'change', () => {
      reduced = preference.matches;
      endPose();
      redraw();
    });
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
      delete canvas.dataset.pull;
      if (!hovered) return;
      hovered = '';
      canvas.removeAttribute('data-over');
      hint.hidden = true;
      ghost.removeAttribute('d');
    }
    function grab(x, y, touch = false) {
      if (
        flat ||
        !view ||
        plan ||
        view.body ||
        preview ||
        onMove() ||
        callbacks.busy() ||
        !rail ||
        rail.start != null ||
        !M.reachable(player.p, 'window')
      )
        return null;
      return P.grip(view, x, y, rail.value, touch);
    }
    function describe(id, x, y) {
      if (!id || drag || onMove() || !view || preview || blocked() || callbacks.busy()) return clearHint();
      const pull = id === 'window' && !!grab(x, y);
      if (hovered !== id || pull !== (canvas.dataset.pull === 'true')) {
        clearHint();
        if (pull) canvas.dataset.pull = 'true';
        const climate = id === 'climate';
        const purifier = id === 'purifier';
        const stance = id === 'stance',
          wrist = id === 'wrist';
        let detail = '';
        if (wrist) detail = 'H';
        else if (stance) detail = 'Q';
        else if (pull) detail = t('좌우로 밀기', 'Drag sideways');
        else if (purifier) {
          const { indoor, cadr } = callbacks.state().cleaner;
          detail = S.HomeParticleView.level(indoor) + ' · ' + S.HomeParticleView.air(cadr);
        } else if (climate) {
          const env = callbacks.state();
          detail = env.temperature + '°C · ' + V.climateText(env);
        } else {
          const route = M.directions(player.p, id);
          if (!route) return;
          const { metres, line } = route;
          if (metres > 0.05) {
            ghost.setAttribute('d', line);
            detail = metres.toFixed(1) + ' m';
          } else detail = t('사용', 'Use');
        }
        hovered = id;
        canvas.dataset.over = id;
        const title = wrist
          ? t('손목시계', 'Wristwatch')
          : stance
            ? t('서 있는 자세', 'Quiet standing')
            : purifier
              ? t('공기청정기', 'Air purifier')
              : climate
                ? t('실내 환경', 'Room settings')
                : V.place(id, t);
        hint.innerHTML =
          S.WorldView.icon(
            wrist ? 'clock' : stance ? 'profile' : purifier ? 'wind' : climate ? 'sliders' : V.iconAt[id],
            16,
          ) +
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
    const section = S.HomeSectionView.create(scope, t, signal, redraw, interactive, callbacks.save);
    const shirt = S.HomeShirt.create(scope, t, signal, callbacks.save, redraw, shirtAction);
    let failed = false;
    let portrait = null,
      swallow = null,
      chew = null,
      keyStudy = null;
    const balance = S.HomeBalance.create({ scope, t, signal, redraw, interactive, save: callbacks.save });
    const eye = S.HomePupil.create({ scope, t, signal, redraw, interactive, save: callbacks.save });
    const watch = S.HomeWatch.create({ scope, t, signal, redraw, interactive, save: callbacks.save });
    const night = S.HomeNightView.create({ scope, t, signal, redraw, interactive, save: callbacks.save });
    const forehead = S.HomeForeheadView.create({
      scope,
      t,
      signal,
      redraw,
      interactive,
      save: callbacks.save,
      shirt,
    });
    const dew = S.HomeDewView.create({ scope, t, signal, redraw, interactive, save: callbacks.save });
    const showDew = (command = '', options) => showInspector(dew, command, options);
    const showForehead = (command = '', options) => showInspector(forehead, command, options);
    const showWrist = (command = '', options) => showInspector(watch, command, options);
    const showNight = (command = '', options) => showInspector(night, command, options);
    function showInspector(tool, command, options) {
      if (command === 'close' || (!options && !command && tool.active)) {
        hideSection();
        return wake();
      }
      if (command) {
        if (!tool.active) return;
        if (tool === dew && command === 'zoom') {
          Object.assign(portrait, { zoom: portrait.zoom > 1.5 ? 1 : 2.15, azimuth: 0, tilt: 0 });
          return redraw();
        }
        if (tool === dew && command.startsWith('room'))
          Object.assign(portrait, { zoom: 1, azimuth: 0, tilt: 0 });
        if (tool === forehead && command === 'zoom') {
          Object.assign(portrait, { zoom: portrait.zoom >= 1.7 ? 1 : 2.1, tilt: 0, azimuth: 0 });
          return redraw();
        }
        if (command === 'view' || (tool === night && ['face', 'wide', 'clock'].includes(command)))
          Object.assign(portrait, { azimuth: 0, tilt: 0, zoom: 1 });
        return tool.command(command);
      }
      if (
        preview ||
        player.target ||
        player.path.length ||
        callbacks.busy() ||
        blocked() ||
        player.walking ||
        onMove()
      )
        return;
      hideSection();
      if (!$('organs').hidden) callbacks.inside();
      chair.reset();
      clearHint();
      const mode = tool === dew ? 'dew' : tool === night ? 'night' : tool === forehead ? 'forehead' : 'wrist';
      portrait = { [mode]: true, azimuth: 0, tilt: 0, zoom: 1 };
      tool.show(callbacks.state(), options, reduced, !!flat);
      renderer?.rig.reset();
      wake();
    }
    const anchored = () => !!portrait || section.active || balance.active;
    function showPupil(command = '', options) {
      if (command === 'close' || (!options && !command && eye.active)) {
        hideSection();
        return wake();
      }
      if (eye.active && eye.task.command(command)) return;
      if (command === 'A' || command === 'B') return eye.choose(command);
      if (command === 'zoom' && eye.active) {
        Object.assign(portrait, { zoom: portrait.zoom >= 1.8 ? 1 : 2.2, azimuth: 0, tilt: 0 });
        return redraw();
      }
      if (
        preview ||
        player.target ||
        player.path.length ||
        callbacks.busy() ||
        blocked() ||
        player.walking ||
        onMove()
      )
        return;
      hideSection();
      if (!$('organs').hidden) callbacks.inside();
      chair.reset();
      clearHint();
      portrait = { eye: true, azimuth: 0, tilt: 0, zoom: 1 };
      eye.show({ ...player, ...callbacks.state() }, options);
      renderer?.rig.reset();
      wake();
    }
    function showStance(command = '', task, baseline) {
      if (command === 'close' || (!command && balance.active)) {
        hideSection();
        return wake();
      }
      if (command) return balance.command(command);
      if (
        preview ||
        player.target ||
        player.path.length ||
        callbacks.busy() ||
        blocked() ||
        player.walking ||
        onMove()
      )
        return;
      hideSection();
      if (!$('organs').hidden) callbacks.inside();
      clearHint();
      balance.show(task, baseline);
      renderer?.rig.reset();
      wake();
    }
    function bodyTarget(x, y) {
      if (
        !(
          !flat &&
          !plan &&
          (view?.body || view?.ownBody) &&
          !player.walking &&
          !player.target &&
          !player.path.length &&
          !callbacks.busy() &&
          !preview &&
          !anchored()
        )
      )
        return null;
      if (renderer.wristAt(view, x, y)) return 'wrist';
      return view.body && renderer.standingAt(view, x, y) ? 'stance' : null;
    }
    function showFace() {
      if (flat) return;
      if (portrait && !portrait.shirt && !portrait.eye && !portrait.forehead) return hideSection();
      hideSection();
      if (!$('organs').hidden) callbacks.inside();
      chair.reset();
      clearHint();
      portrait = { azimuth: 0, tilt: 0, zoom: 1 };
      scope.dataset.portrait = 'true';
      $('portrait').setAttribute('aria-pressed', 'true');
      renderer.rig.reset();
      redraw();
    }
    function showShirt(request) {
      if (shirt.active && !request) return hideSection();
      hideSection();
      if (!$('organs').hidden) callbacks.inside();
      chair.reset();
      clearHint();
      if (!flat) portrait = { shirt: true, azimuth: Math.PI, tilt: 0, zoom: 1 };
      shirt.show(callbacks.state().shown, request);
      renderer?.rig.reset();
      redraw();
    }
    function shirtAction(k) {
      if (!shirt.active) return;
      if (k === 'close') return hideSection();
      if (k === 'front' || k === 'back') {
        if (!portrait?.shirt) return;
        shirt.select(-1);
        Object.assign(portrait, { azimuth: k === 'back' ? Math.PI : 0, tilt: 0, zoom: 1 });
        renderer.rig.reset();
        redraw();
        return;
      }
      shirt.change(k);
    }
    function faceFrame(w, h) {
      const rect = scope.getBoundingClientRect();
      const motion = $('motion').getBoundingClientRect();
      const controls = scope.querySelector('.hm-top').getBoundingClientRect();
      const readout = scope.querySelector('.hm-readout').getBoundingClientRect();
      const overlap = readout.width > w * 0.45;
      const top = Math.max(controls.bottom, overlap ? readout.bottom : 0) - rect.top + 5;
      const bottom = motion.height ? rect.bottom - motion.top : Math.min(107, h * 0.18);
      const left = !overlap && readout.width > w * 0.253 ? readout.right - rect.left : 0;
      return { top, bottom, left };
    }
    function hideSection() {
      eye.hide();
      forehead.hide();
      dew.hide();
      watch.hide();
      night.hide();
      if (balance.active) {
        balance.hide();
        renderer?.rig.reset();
      }
      swallow?.reset();
      chew?.reset();
      keyStudy?.reset();
      shirt.hide();
      if (portrait) {
        if (
          ['#world/face', '#world/pupil', '#world/forehead', '#world/dew', '#world/wipe'].includes(
            root.location?.hash,
          )
        ) {
          try {
            root.history.replaceState(root.history.state, '', '#world/home');
          } catch {
            // A read-only offline document can still change cameras.
          }
        }
        portrait = null;
        scope.dataset.portrait = 'false';
        $('portrait').setAttribute('aria-pressed', 'false');
        renderer?.rig.reset();
        redraw();
      }
      if (!section.active) return;
      section.show(false);
      renderer?.rig.reset();
    }
    function cutaway(k = 'section') {
      if (failed && !flat) return;
      if (portrait || balance.active) hideSection();
      if (k === 'section-detail') {
        hideSection();
        callbacks.inside(section.detail());
        return;
      }
      if (k === 'section') {
        keyStudy.reset();
        if (section.active) return hideSection();
        if (!$('organs').hidden) {
          // Carry the current organ system into the posed lens.
          const mode = [0, 3, 2, 4, 4, 1][Number($('organs').dataset.mode)] ?? 0;
          callbacks.inside();
          section.command('section-' + mode);
        }
        clearHint();
        chair.reset();
      }
      section.command(k);
    }
    let stillPlan = null;
    function discardPlan() {
      stillPlan?.image.dispose();
      stillPlan = null;
      delete scope.dataset.planReturns;
    }
    function fallback() {
      discardPlan();
      hideSection();
      weatherStop();
      endPose();
      clearHint();
      if (flat || signal.aborted) return;
      const c = canvas.cloneNode();
      canvas.replaceWith(c);
      canvas = c;
      flat = S.HomePlan.overhead(c, floor);
      renderer?.dispose();
      renderer = null;
      plan = true;
      scope.dataset.flat = 'true';
      section.planView();
      scope.removeAttribute('data-quick');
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
    const chair = S.HomeChairLens.create(
      scope,
      t,
      signal,
      () => {
        if (!preview || preview.cfg.id !== 'sofa' || flat) return null;
        hideSection();
        if (!preview.paused) pause(true);
        if (!inspecting()) inspect();
        return S.HomeChair.frame({ ...preview.cfg, phase: preview.fraction });
      },
      redraw,
    );
    let previousFace, returnToSection, beforeDetail;
    chew = S.HomeChew.create({
      scope,
      t,
      signal,
      redraw,
      save: callbacks.save,
      begin() {
        if (flat || !preview?.paused || blocked() || !$('organs').hidden) return null;
        const bite = S.HomeChew.focus(preview.cfg, preview.fraction);
        if (!bite) return null;
        if (shirt.active) hideSection();
        previousFace = portrait;
        returnToSection = section.active;
        if (!portrait) showFace();
        // Look in from the side opposite the feeding hand.
        portrait = { azimuth: -1.34, tilt: -0.185, zoom: 1.28 };
        return bite;
      },
      closeUp(on) {
        if (on) beforeDetail = portrait;
        portrait = on ? { snack: true, azimuth: 0, tilt: 0, zoom: 1 } : beforeDetail;
        renderer?.rig.reset();
        redraw();
      },
      restore() {
        if (previousFace) portrait = previousFace;
        else {
          hideSection();
          if (returnToSection) cutaway();
        }
        renderer?.rig.reset();
      },
    });
    let beforeSwallow;
    swallow = S.HomeSwallowView.create({
      scope,
      t,
      signal,
      redraw,
      interactive,
      save: callbacks.save,
      select: (i) => preview && S.HomeSwallow.portion(preview.cfg, preview.fraction, i),
      begin() {
        if (!preview?.paused || blocked() || !$('organs').hidden) return null;
        const item = S.HomeSwallow.portion(preview.cfg, preview.fraction);
        if (!item) return null;
        chew.stop();
        beforeSwallow = portrait;
        portrait = { azimuth: 0, tilt: 0, zoom: 1 };
        renderer?.rig.reset();
        return item;
      },
      restore() {
        portrait = beforeSwallow;
        renderer?.rig.reset();
        redraw();
      },
      view() {
        if (swallow.active()) Object.assign(portrait, { azimuth: 0, tilt: 0, zoom: 1 });
        redraw();
      },
    });
    let originalView;
    keyStudy = S.HomeKeys.create({
      scope,
      t,
      signal,
      redraw,
      save: callbacks.save,
      begin() {
        if (!preview?.cfg.typing || blocked() || !$('organs').hidden) return null;
        hideSection();
        if (!preview.paused) pause(true);
        originalView = { orbit: preview.orbit, plan, zoom, follow: player.follow };
        return { clip: preview.cfg.typing, fraction: preview.fraction, flat: !!flat };
      },
      angle(i) {
        if (flat || !preview) return;
        preview.orbit =
          i === 2
            ? null
            : i === 1
              ? { azimuth: 1.94, tilt: -0.55, zoom: 1 }
              : { azimuth: 0, tilt: 0, zoom: 1 };
        player.follow = i !== 2;
        plan = false;
        zoom = 1;
        renderer?.rig.reset();
      },
      restore() {
        if (!originalView) return;
        if (preview) preview.orbit = originalView.orbit;
        plan = !!flat || originalView.plan;
        zoom = originalView.zoom;
        player.follow = originalView.follow;
        originalView = null;
        renderer?.rig.reset();
      },
      sound(clip, a, b) {
        if (!preview?.review) callbacks.sound.action({ id: 'desk', typing: clip }, a, b);
      },
    });
    const onMove = () =>
      !walkHold && !!(player.path.length || player.target || keys.size || stick || (preview && !preview.paused));
    function neutral() {
      clearHint();
      keys.clear();
      stick = null;
      drag = null;
      dial = null;
      delete canvas.dataset.knob;
      delete canvas.dataset.sliding;
      touch.clear();
      pad.firstElementChild.style.transform = '';
    }
    // Fast turns are easier to follow from a still overhead camera.
    // Keep the saved lens intact. A deliberate camera switch takes
    // priority for the rest of this fast stretch.
    let fastView = null,
      chosenView = false;
    function paceView() {
      const fast = !flat && player.target === 'walk' && callbacks.strollSpeed() >= 12;
      if (!fast) chosenView = false;
      const overhead = fast && !chosenView && !walkHold;
      if (overhead && !plan) {
        fastView = { zoom };
        plan = true;
        zoom = 1;
      } else if (!overhead && fastView) {
        zoom = fastView.zoom;
        fastView = null;
        plan = !!player.plan;
        renderer?.rig.reset();
      }
    }
    function cancel() {
      if (balance.active || eye.active || forehead.active || dew.active || watch.active || night.active)
        hideSection();
      swallow.reset();
      if (chew.active()) chew.reset(true);
      keyStudy.reset();
      walkHold = false;
      walkOrbit = null;
      neutral();
      P.stop(player);
      paceView();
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
    // Replacing unchanged text invalidates the time and camera bars on
    // every frame, even on a stationary visit. Keep those nodes alive.
    function setLabel(id, text) {
      const node = $(id);
      if (node.textContent !== text) node.textContent = text;
    }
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
      setLabel('support', label);
      shoes.setAttribute('aria-pressed', String(!!walkOrbit.feet));
    }
    function updateLens(close) {
      $('step-tools').hidden = !(close && walkOrbit && !preview && !anchored());
      if (!preview || flat) chew.reset();
      if (!preview) swallow.reset();
      swallow.enable(preview?.paused && ['meal', 'water', 'coffee'].includes(preview.cfg.kind));
      keyStudy.enable(!!preview?.cfg.typing);
      chair.enable(!!preview && preview.cfg.id === 'sofa' && !flat);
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
    let bow = null;
    function canLook() {
      return (
        !flat &&
        !plan &&
        !player.follow &&
        !anchored() &&
        !inspecting() &&
        !preview &&
        !player.target &&
        !player.path.length &&
        !callbacks.busy() &&
        !callbacks.journey?.() &&
        !rail?.start &&
        scope.dataset.carrying === '0' &&
        $('organs').hidden
      );
    }
    function look() {
      if (!canLook() || blocked()) return;
      clearHint();
      const from = player.pitch;
      player.pitch = from < -1.22 ? P.initial().pitch : P.lookDown;
      zoom = 1;
      bow = reduced || renderer.software ? null : { from, to: player.pitch, start: performance.now() };
      redraw();
    }
    function glance(scene) {
      if (!bow) return;
      if (bow.to !== player.pitch || !canLook() || reduced) {
        bow = null;
        return;
      }
      const t = clamp((performance.now() - bow.start) / 340, 0, 1);
      scene.pitch = bow.from + (bow.to - bow.from) * t * t * (3 - 2 * t);
      if (t < 1) redraw();
      else bow = null;
    }
    function nearest() {
      return M.passage(player.p) ? 'inside' : M.nearest(player.p, plan ? undefined : player.yaw);
    }
    function pickRoom(x, y) {
      const opening = callbacks.passage();
      return flat ? P.floorPick(view.ground(x, y), opening) : P.pick(view, x, y, plan, opening);
    }
    function updateLabels(w, h) {
      const close = inspecting();
      const active = anchored() || close || (!plan && player.follow);
      updateLens(close);
      const currentPose = preview?.cfg.pose || player;
      const currentWalk =
        player.target === 'walk' && !preview && !anchored() ? callbacks.strollProgress() : null;
      const live = (flat || plan) && !!currentWalk;
      const trail = $('footpath');
      if (live) {
        S.HomeJourneyMap.paintWalk(trail, w, h, currentWalk, view, !!flat);
        trail.hidden = false;
      } else if (!trail.hidden) {
        trail.hidden = true;
        trail.width = trail.height = 1;
      }
      const [a, b] = currentPose.p;
      const path = [currentPose.p, ...player.path];
      $('route').setAttribute('d', path.map(([x, z], i) => (i ? 'L' : 'M') + x + ' ' + z).join(''));
      $('me').setAttribute('transform', `translate(${a} ${b}) rotate(${(currentPose.heading * 180) / Math.PI})`);
      setLabel('room', V.placeName(currentPose.p, t));
      const near = preview ? null : nearest();
      Object.assign(scope.dataset, {
        x: a.toFixed(4),
        z: b.toFixed(4),
        near: near || '',
        balcony: String(M.outside(currentPose.p)),
        target: player.target || '',
        mode: flat ? 'flat' : active ? 'follow' : plan ? 'plan' : 'first',
        orbit: close ? lensState().azimuth.toFixed(3) : '',
        scale: close ? lensState().zoom.toFixed(3) : '',
        arm: view.distance?.toFixed(3) || '',
      });
      setLabel(
        'view',
        plan && !close && !anchored()
          ? player.follow
            ? t('따라가기', 'Follow')
            : t('눈높이', 'Walk')
          : t('집 전체', 'Overview'),
      );
      const c = scope.querySelector('[data-hm="camera"]');
      c.setAttribute('aria-pressed', String(active));
      c.title = active
        ? t('눈높이로 보기 (C)', 'First person (C)')
        : t('캐릭터 따라가기 (C)', 'Follow character (C)');
      c.setAttribute('aria-label', c.title);
      setLabel('camera', active ? t('눈높이', 'First person') : t('3인칭', 'Follow'));
      const glanceButton = $('glance');
      glanceButton.hidden = !canLook();
      const down = !glanceButton.hidden && player.pitch < -1.22;
      scope.dataset.feet = String(down);
      const title = down ? t('정면 보기 (L)', 'Look ahead (L)') : t('발밑 보기 (L)', 'Look down (L)');
      if (glanceButton.title !== title) {
        glanceButton.title = title;
        glanceButton.setAttribute('aria-label', title);
        setLabel('look', down ? t('정면', 'Ahead') : t('발밑', 'Feet'));
      }
      const moving = !!(player.target || preview || player.path.length);
      // The overview already has a button at every station.
      const show = (anchored() || moving || plan ? '' : near) || '';
      const outside = M.outside(player.p) && show === 'inside';
      const key = outside ? 'deck' : show;
      if (key !== current) {
        current = key;
        $('near').innerHTML = show
          ? V.btn(
              'use-' + show,
              V.place(show, t),
              `<kbd>E</kbd> ${V.place(show, t)} ${S.WorldView.icon('more', 16)}`,
              'hm-glass',
            )
          : '';
        if (outside)
          $('near').insertAdjacentHTML(
            'beforeend',
            '<span class="hm-deck-air">' +
              V.btn('deck-weather', t('날씨 변경', 'Change weather'), '', 'hm-glass') +
              V.btn(
                'exposure',
                t('실내와 발코니의 미세먼지 비교', 'Compare indoor and balcony exposure'),
                S.WorldView.icon('wind', 16) + t('들숨 비교', 'Compare air'),
                'hm-glass',
              ) +
              '</span>',
          );
      }
      if (outside) {
        const sky = scope.dataset.sky;
        const control = $('near').querySelector('[data-hm="deck-weather"]');
        if (control.dataset.sky !== sky) {
          control.dataset.sky = sky;
          const name =
            V.weatherName(sky, t) + ' · ' + t('다음 날씨 ', 'Change to ') + V.weatherName(V.nextSky(sky), t);
          control.title = name;
          control.setAttribute('aria-label', name);
          control.innerHTML = V.weatherIcon(sky);
        }
      }
      $('near').hidden = !show;
      for (const [id, label] of Object.entries(labels)) {
        const station = M.stations[id],
          at = station[1],
          pos = view.project(
            id === 'window' && !plan
              ? [at[0], at[1] + 0.46, at[2]]
              : view.body
                ? [at[0], at[1] + 0.178, at[2]]
                : at,
          );
        let visible = !!pos && !live && !preview && !anchored();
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
    // Physical travel is visual. It never consumes a body minute.
    let rail = null,
      held = null;
    function slide(scene) {
      const to = scene.opening,
        now = performance.now();
      const R = S.HomeReach;
      // Only pose a person who has actually reached the pull. A clock
      // adjustment elsewhere in the home can still move the glazing.
      const near =
        !flat &&
        !plan &&
        !preview &&
        !scene.walking &&
        !scene.pivot &&
        Math.cos(scene.heading) > 0.9999999 &&
        M.dist(scene.p, M.stations.window[0]) < 0.0001;
      const routed = scope.dataset.stage === 'opening';
      if (reduced || !rail || plan || flat || drag?.sash || scene.adjustWindow) {
        rail = { value: to, target: to };
      } else if (rail.target !== to) {
        const grasp = near && routed;
        const duration = grasp ? R.duration(rail.value, to) * 1000 : 260 + Math.abs(to - rail.value) * 5.9;
        rail = { value: rail.value, from: rail.value, target: to, start: now, duration, grasp };
      }
      if (rail.start != null) {
        const f = clamp((now - rail.start) / rail.duration, 0, 1);
        if (f >= 1) rail = { value: to, target: to };
        else {
          if (near && rail.grasp && routed) {
            scene.reach = R.frame(rail.from, to, (now - rail.start) / 1000);
            rail.value = scene.reach.opening;
          } else rail.value = rail.from + (to - rail.from) * f * f * (3 - 2 * f);
          redraw();
        }
      }
      if (!near || routed) held = null;
      else if (drag?.sash || scene.previewPull) {
        scene.reach = R.pose(rail.value);
        held = now;
      } else if (held != null) {
        if (reduced || now - held >= 505) held = null;
        else {
          scene.reach = R.pose(rail.value, 1 - (now - held) / 505);
          redraw();
        }
      }
      scene.opening = rail.value;
      scope.dataset.reach = String(Math.round((scene.reach?.level || 0) * 1000) / 1000);
      scope.dataset.slide = String(Math.round(rail.value * 10) / 10);
      return rail.start != null || (!!scene.reach && !scene.adjustWindow && !drag);
    }
    function draw(moving = false, dt = Infinity) {
      if (signal.aborted || document.hidden || scope.dataset.park) return;
      paceView();
      const start = performance.now();
      clearTimeout(poseTimer);
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return endPose();
      if (swallow?.active() && swallow.project(w, h, !!flat) && view && scope.dataset.mode) {
        endPose();
        return;
      }
      const editor = callbacks.editor?.();
      if (
        stillPlan &&
        (editor !== stillPlan.editor ||
          w !== stillPlan.w ||
          h !== stillPlan.h ||
          stillPlan.ratio !== root.devicePixelRatio ||
          stillPlan.glossy !== renderer?.info().glossy)
      )
        discardPlan();
      const journey = callbacks.journey?.();
      if (journey) {
        $('glance').hidden = true;
        endPose();
        // Render both candidates with the existing apartment, meshes,
        // light probes and organ atlas. Present each result in its own
        // pane before the next render overwrites the WebGL drawing buffer.
        const animate = journey.moving || moving;
        function paint(s, target = canvas) {
          s.fabric = shirt.fabric;
          s.curtains ??= callbacks.curtains?.();
          if (flat) view = flat.draw(s, target);
          else {
            if (target !== canvas) renderer.rig.reset();
            if (s.section && S.HomeLimbs.active(s.section)) s.section.rig = renderer.inspectPose(s, animate);
            view = R.camera(target.clientWidth, target.clientHeight, s, renderer.rig, Infinity);
            renderer.render(view, s, animate, target);
          }
          if (target !== canvas) {
            if (target.width !== canvas.width || target.height !== canvas.height) {
              target.width = canvas.width;
              target.height = canvas.height;
            }
            target.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0);
          }
        }
        if (journey.pair) journey.pair(paint, !!flat);
        else paint(journey.frame(w, h));
        if (!flat) {
          const info = renderer.info();
          scope.dataset.lit = String(info.ready);
          scope.dataset.gloss = String(info.glossy);
          scope.dataset.sunMaps = String(info.sunMaps);
          scope.dataset.breezeMaps = String(info.stripMaps);
          scope.toggleAttribute('data-quick', info.quick);
        }
        // A direct link can open a preview before the first room frame.
        if (!scope.dataset.mode) updateLabels(w, h);
        if (!journey.pair) journey.overlay(w, h, view);
        if (journey.moving) redraw();
        return;
      }
      const course = callbacks.course?.();
      if (course) {
        endPose();
        clearTimeout(rainTimer);
        const box = course.frame();
        if (!box.width || !box.height) return;
        const editing = {
          ...player,
          ...callbacks.state(),
          fabric: shirt.fabric,
          plan: true,
          mapFrame: box,
          mapDeck: true,
          zoom: 1,
          path: [],
          walking: false,
          curtains: callbacks.curtains?.(),
          weatherTime: 0,
          breezeTime: 0,
        };
        if (flat) view = flat.draw(editing);
        else {
          view = R.camera(w, h, editing, renderer.rig);
          renderer.render(view, editing, false);
          const info = renderer.info();
          scope.dataset.lit = String(info.ready);
          scope.dataset.gloss = String(info.glossy);
          scope.toggleAttribute('data-quick', info.quick);
        }
        if (!scope.dataset.mode) updateLabels(w, h);
        course.align(view, box);
        return;
      }
      if (stillPlan) {
        view = stillPlan.view;
        stillPlan.image.show();
        scope.removeAttribute('data-quick');
        scope.dataset.planReturns = String(renderer.info().returns);
        return;
      }
      const scene = {
        ...player,
        ...preview?.cfg.pose,
        ...callbacks.state(),
        plan,
        zoom,
        fabric: shirt.fabric,
      };
      if (drag?.sash) scene.opening = drag.sash.value;
      if (slide(scene)) moving = true;
      scope.dataset.carrying = String(scene.tray?.length || 0);
      glance(scene);
      scope.dataset.trayGrams = String(scene.trayPlate?.grams || 0);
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
        scene.studying = chair.active();
        strideView(scene);
      }
      if (preview) {
        scene.action = {
          ...preview.cfg,
          phase: swallow.phase() ?? chew.phase() ?? chair.phase(preview.cfg.facing, preview.fraction),
          ...keyStudy.override(),
        };
        S.HomeClip.objects(scene, preview.fraction);
        if (
          !anchored() &&
          !scene.orbit &&
          !plan &&
          (!reduced || preview.review || preview.cfg.hold) &&
          !player.follow
        ) {
          const pose = S.HomeActor.seat(scene.action.id, scene.action.kind);
          if (scene.action.transfer) {
            Object.assign(scene, S.HomeBed.eye(S.HomeBed.frame(scene.action), scene.pitch));
          } else if (scene.action.bath) {
            Object.assign(scene, S.HomeBath.eye(S.HomeBath.frame(scene.action), scene.pitch));
          } else if (scene.action.id === 'sofa') {
            Object.assign(scene, S.HomeChair.eye(S.HomeChair.frame(scene.action), scene.pitch));
          } else if (pose) {
            const w = Math.min(1, Math.sin(Math.PI * preview.fraction) * 2.3);
            const s =
              preview.review ||
              preview.cfg.hold ||
              preview.cfg.kind === 'wash' ||
              preview.cfg.id === 'sink' ||
              preview.cfg.id === 'hob' ||
              preview.cfg.typing ||
              preview.cfg.plate?.bites ||
              preview.cfg.plate?.portions
                ? 1
                : w * w * (3 - 2 * w);
            scene.p = scene.p.map((x, i) => x + s * (pose.p[i] - x));
            scene.height = 1.54 + s * (pose.height - 1.54);
            const angle = pose.yaw - scene.yaw;
            scene.yaw += s * Math.atan2(Math.sin(angle), Math.cos(angle));
            scene.pitch += s * (pose.pitch - scene.pitch);
            if (scene.action.typing) {
              scene.zoom = zoom * (w / h > 1 ? 0.82 : 0.93);
              if (h <= 620) scene.pitch = -0.76;
            }
            if (scene.action.id === 'sink' && scene.action.kind === 'water')
              scene.pitch += 0.305 * S.HomeKitchen.describe(scene.action).reach;
            if (scene.action.kind === 'cook') {
              scene.pitch = h <= 600 ? -1.11 : -1.013;
              scene.zoom = zoom * (w / h > 1 ? 1.367 : 1.08);
            }
            if (scene.action.kind === 'dishes') {
              scene.pitch = h <= 620 ? -1.229 : -1.146;
              scene.zoom = zoom * (w / h > 1 ? 1.24 : 1.044);
            }
            if (scene.action.plate?.portions) {
              const { reach } = S.HomeKitchen.describe(scene.action);
              scene.pitch = (h <= 620 ? -0.96 : -0.83) + 0.19 * reach;
              scene.zoom = zoom * (w / h > 1 ? 1.08 : 0.98);
            }
            if (scene.action.id === 'table' && scene.action.plate?.bites) {
              // Frame the entire plate above the seek controls, including
              // during a partial replay and on short touch screens.
              scene.pitch = h <= 620 ? -1.04 : -0.88;
              scene.zoom = zoom * (w / h > 1 ? 1.14 : 1.04);
            }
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
      const posing = !!(!scene.cabinet && !scene.tray?.length && !scene.reach && !scene.pivot && canPose());
      const delta = pace.step(start, posing);
      if (delta) motionTime(delta);
      if (scope.dataset.idleMotion !== String(posing)) scope.dataset.idleMotion = String(posing);
      const time = preview ? preview.track(preview.fraction, scene.at) : walkingTime;
      scene.breezeTime = reduced ? 0 : time.elapsed;
      scene.reduced = reduced;
      scene.fastWalk = plan && player.target === 'walk' && !walkHold && callbacks.strollSpeed() >= 12;
      const body = S.HomeBreath.read(scene.data, scene.at, time);
      const idle = ticking && !preview && !walkHold && !player.walking;
      if (!preview && !player.walking && !posing && (!idle || reduced)) {
        body.lid = 0;
        body.look = [0, 0];
      }
      scene.motion = callbacks.breathe(body, scene.data, scene.at, time.elapsed, !onMove() && !idle);
      scene.resting = idle && !reduced;
      if (watch.active || night.active) {
        scene.motion = { ...scene.motion, lid: 0, look: [0, -0.09] };
        scene.resting = false;
      } else if (eye.active || forehead.active || dew.active) {
        scene.motion = { ...scene.motion, lid: 0, look: [0, 0] };
        scene.resting = false;
      } else if (balance.active) balance.place(scene, w, h);
      else if (
        !preview &&
        !scene.walking &&
        !scene.pivot &&
        !scene.reach &&
        !scene.tray?.length &&
        !flat &&
        !reduced
      ) {
        scene.sway = S.HomeSway.pose(walkingTime.elapsed);
      }
      if (swallow.active()) {
        if (!flat) swallow.place(scene, portrait, w);
      } else if (night.active) night.place(scene, portrait, w, h, reduced);
      else if (watch.active) watch.place(scene, portrait, w, h, reduced);
      else if (dew.active && !scene.cabinet) dew.place(scene, portrait, w, h);
      else if (forehead.active && !scene.cabinet) forehead.place(scene, portrait, w, h);
      else if (eye.active && !flat && !scene.cabinet) {
        scene.portrait = eye.place(portrait, w, h);
        scene.plan = false;
        scene.follow = true;
      } else if (portrait && !eye.active && !scene.cabinet) {
        const frame = faceFrame(w, h);
        scene.portrait = {
          ...portrait,
          autoFocus: !portrait.shirt,
          frame: portrait.shirt ? shirt.frame(w, h, frame) : frame,
          waterMap: portrait.shirt && shirt.map,
          panel: portrait.shirt ? shirt.selected : -1,
        };
        scene.plan = false;
        scene.follow = true;
      }
      if (section.active && !scene.cabinet && !swallow.active()) {
        let beats = walkingTime.beats;
        if (preview) {
          preview.pulse ??= S.HomeBreath.track(
            scene.data.hr,
            preview.cfg.at,
            preview.cfg.kept,
            preview.seconds,
            preview.timeline,
          );
          beats = preview.pulse(preview.fraction, scene.at).turns;
        }
        const held = section.inspect(
          scene.shown,
          time.elapsed,
          scene.motion,
          beats,
          !onMove() && !idle && !blocked(),
          scene.action,
          player,
        );
        if (held) {
          if (held.walk) Object.assign(scene, held.walk);
          if (held.pedalTurn != null) scene.action.pedalTurn = held.pedalTurn;
          scene.motion = held.motion;
          beats = held.beats;
        }
        scene.section = section.snapshot(
          scene.shown,
          scene.motion,
          beats,
          w,
          h,
          scene.action?.kind === 'asleep',
        );
        scene.plan = false;
        scene.follow = true;
      }
      if (
        !flat &&
        scene.follow &&
        !scene.plan &&
        !anchored() &&
        !scene.orbit &&
        (!scene.action || scene.action.bath || scene.action.transfer) &&
        !scene.tray?.length &&
        !scene.cabinet
      ) {
        const top = scope.querySelector('.hm-top');
        const readout = scope.querySelector('.hm-readout');
        const dock = scope.querySelector('.hm-bottom');
        scene.followFrame = {
          top:
            Math.max(
              top.offsetTop + top.offsetHeight,
              readout.offsetWidth > w * 0.5 ? readout.offsetTop + readout.offsetHeight : 0,
            ) / h,
          bottom: 1 - (scene.action?.bath || scene.action?.transfer ? $('motion') : dock).offsetTop / h,
        };
        if ((scene.action?.bath || scene.action?.transfer) && !$('organs').hidden) {
          // Reserve an unobstructed lane between the organ panel and
          // the transport. In landscape the panel moves to the left.
          const box = $('organs').getBoundingClientRect(),
            rect = scope.getBoundingClientRect();
          const frame = scene.followFrame;
          if (box.width > w * 0.55) {
            frame.top = Math.min(0.79 - frame.bottom, (box.bottom - rect.top + 6) / h);
            frame.side = 0;
          } else {
            const right = box.right - rect.left;
            frame.side = box.left - rect.left < 0.2 * w ? -right / w : (rect.right - box.left) / w;
            if (frame.side > 0 && w > 900) frame.side *= 0.65;
          }
        }
      }
      if (player.target && player.target !== 'walk') scene.highlight = [...M.station(player.target)[1], 0.63];
      scope.dataset.mapped = String(floor.ready);
      const picker = $('locator');
      if (picker) floor.stamp(picker, scene);
      if (!flat && !plan && !anchored()) floor.stamp($('inset'), scene);
      if (flat && eye.active) scene.eyeDiagram = eye.place(portrait, w, h);
      if (flat) view = flat.draw(scene);
      else {
        const movingView =
          moving ||
          (posing && renderer.software) ||
          (anchored() && scene.resting) ||
          !!scene.lightDrag ||
          (scene.cabinet && scene.cabinet < 1);
        if (scene.section && S.HomeLimbs.active(scene.section)) {
          const rig = renderer.inspectPose(scene, movingView);
          section.joints(scene.section, rig);
        }
        if (keyStudy.active() && !flat) {
          const outer = scope.getBoundingClientRect();
          const motion = $('motion').getBoundingClientRect();
          const top = scope.querySelector('.hm-top').getBoundingClientRect().bottom - outer.top + 6;
          const aside = motion.left - outer.left > w * 0.45;
          const bottom = aside ? h - 8 : motion.top - outer.top - 6;
          scene.keyFrame = {
            x: 6,
            y: top,
            width: (aside ? motion.left - outer.left : w) - 12,
            height: Math.max(80, bottom - top),
          };
          if (!scene.orbit) scene.pitch = -0.24;
        }
        const lens = scene.device
          ? S.HomeParticleView.lens(scene.device, w, h)
          : scene.outlook && S.HomeSunView.lens(scene.outlook);
        if (lens) {
          scene.plan = false;
          scene.highlight = null;
          view = R.camera(w, h, lens);
        } else view = R.camera(w, h, scene, renderer.rig, reduced ? Infinity : dt);
        scope.dataset.outlook = lens ? scene.outlook || '' : '';
        scope.dataset.device = scene.device;
        const wet = scene.sky === 'rain' || scene.sky === 'snow';
        clearTimeout(rainTimer);
        cancelAnimationFrame(rainFrame);
        const animate = wet && !scene.plan && !scene.cabinet && !reduced && !walkHold && !preview?.paused;
        if (!animate) weatherLast = null;
        scene.weatherTime = animate ? weatherTick(performance.now()) : weatherTime;
        renderer.render(view, scene, movingView || view.settling);
        if (
          editor &&
          renderer.software &&
          !wet &&
          !movingView &&
          !view.settling &&
          !scene.cabinet &&
          !anchored()
        ) {
          const image = renderer.retain();
          if (image)
            stillPlan = {
              image,
              editor,
              view,
              w,
              h,
              ratio: root.devicePixelRatio,
              glossy: renderer.info().glossy,
            };
        }
        if (scene.stance) balance.locate(scene, view);
        if (scene.cabinet) showShelves(view, scene.cabinet === 1);
        const info = renderer.info();
        scope.toggleAttribute('data-quick', info.quick);
        if (info.section === false && !failed) {
          failed = true;
          scope.dataset.sectionError = 'true';
          hideSection();
          if ($('organs').hidden) callbacks.inside();
        }
        if (animate && info.weatherMotion) weatherIdle();
        scope.dataset.planUpdates = String(info.planHits);
        scope.dataset.planDraw = info.planFraction.toFixed(4);
        scope.dataset.windows = String(info.windows);
        scope.dataset.streetWeather = String(!!info.streetWeather);
        scope.dataset.outside = scene.sky;
        scope.dataset.lit = String(info.ready);
        scope.dataset.gloss = String(info.glossy);
        scope.dataset.shadows = String(info.shadows);
        scope.dataset.sunMaps = String(info.sunMaps);
        scope.dataset.breezeMaps = String(info.stripMaps);
      }
      if (callbacks.sound.level && !preview?.review) {
        const yaw = flat || scene.plan ? 0 : Math.atan2(view.vp[8], view.vp[0]);
        const filling = scene.action?.id === 'sink' && scene.action.kind === 'water';
        const tap =
          !preview || preview.paused
            ? 0
            : filling
              ? S.HomeKitchen.describe(scene.action).tap
              : scene.action?.kind === 'dishes'
                ? S.HomeDishes.wet(scene.action.phase)
                : scene.action?.kind === 'wash'
                  ? S.HomeWash.wet(scene.action.phase)
                  : 0;
        callbacks.sound.listen({
          p: scene.strideStudy ? player.p : scene.p,
          yaw,
          sky: scene.sky,
          air: scene.air,
          opening: scene.opening,
          tap,
          source: filling || scene.action?.kind === 'dishes' ? S.HomeCup.sink.spout : undefined,
        });
      }
      if (moving || onMove() || preview || view.settling) clearHint();
      updateLabels(w, h);
      if (rail?.start == null && scope.dataset.stage === 'opening') callbacks.windowReady();
      if (posing && !frame) {
        const delay = pace.delay(performance.now() - start, renderer.software, !!portrait);
        poseTimer = setTimeout(() => {
          if (canPose()) redraw();
          else endPose();
        }, delay);
      }
    }
    function redraw() {
      if (signal.aborted || frame || document.hidden) return;
      frame = requestAnimationFrame(tick);
    }
    // A slider or wheel can change the frame while the walk and body
    // clocks are paused. Keep the cheap path until the last input has
    // actually reached the screen. Do not call settle() for a scrub.
    // The light map and reflection probes arrive in separate callbacks.
    // On software renderers coalesce these initial draws at motion cost,
    // then issue the full frame on the same idle path as a scrub.
    let samplingInput = !!renderer?.software,
      finishInput = 0;
    function interactive() {
      if (renderer?.software) {
        samplingInput = true;
        clearTimeout(finishInput);
        finishInput = 0;
      }
      redraw();
    }
    if (renderer?.software) {
      // ResizeObserver fires after animation frames. A pending portrait
      // would already have committed a full desktop pass by then.
      on(root, 'resize', interactive);
      on(scope, 'click', (e) => {
        const action = e.target.closest('[data-hm]')?.dataset.hm;
        if (
          ['portrait', 'inside', 'section', 'camera'].includes(action) ||
          /^section-(?:[0-9]+|side|ribs|reset)$/.test(action)
        )
          interactive();
      }, { capture: true });
    }
    on(scope, 'input', (e) => {
      if (
        [
          'hm-key-scrub',
          'hm-peel',
          'hm-aperture',
          'hm-cycle-track',
          'hm-chew-scrub',
          'hm-sw-time',
          'hm-chair-phase',
          'hm-bed-phase',
          'hm-bp-seek',
          'hm-stride',
          'hm-seek',
          'hm-wrist-at',
          'hm-wrist-moment',
          'hm-wrist-force',
          'hm-wrist-cadence',
          'hm-wrist-artifact',
          'hm-journey-seek',
          'hm-journey-flow',
          'hp-seek',
          'hm-opening',
          'hm-br-phase',
          'hm-br-gap',
          'hm-br-drape',
          'hm-drape',
          'hm-br-rate',
        ].includes(e.target.id)
      )
        interactive();
    });
    function finishSampling(ms = 175) {
      if (!samplingInput || finishInput) return;
      finishInput = setTimeout(() => {
        finishInput = 0;
        if (signal.aborted || document.hidden) return;
        if (renderer?.previewPending()) return finishSampling(460);
        samplingInput = false;
        redraw();
      }, ms);
    }
    function tick(now) {
      frame = 0;
      if (scope.dataset.park) {
        weatherStop();
        return;
      }
      if (signal.aborted || document.hidden) return;
      // The local WebP decoders wake this loop on either success or
      // failure. Do not queue intermediate room draws with missing light.
      if (renderer?.preparing()) return;
      if (renderer?.pending()) return redraw();
      const dt = last ? Math.max(0, (now - last) / 1000) : 1 / 60;
      last = now;
      if (eye.active && blocked()) eye.task.stop();
      const active = onMove(),
        sampling =
          night.advance(dt, reduced, blocked()) ||
          watch.advance(dt, reduced, blocked()) ||
          forehead.advance(dt, reduced, blocked()) ||
          dew.advance(dt, reduced, blocked()) ||
          eye.task.advance(dt) ||
          balance.advance(dt) ||
          swallow.advance(dt) ||
          chew.advance(dt) ||
          chair.advance(dt) ||
          keyStudy.advance(dt);
      if (preview && !preview.paused) {
        const state = preview,
          before = state.fraction;
        state.fraction =
          reduced && !state.review && !state.cfg.hold
            ? state.end
            : Math.min(state.end, state.fraction + Math.min(0.24, (dt * state.rate) / state.seconds));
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
        const stroll = player.target === 'walk';
        const speed = stroll ? callbacks.strollSpeed() : 1;
        // Keep each collision, doorway crossing and ledger update small.
        // Never accelerate an action that follows the final walking leg.
        const destination = player.target;
        const { seconds, count } = P.stepWindow(destination, dt, speed);
        for (let i = 0; i < count; i++) {
          const before = player.p;
          const { m, arrived, outdoor } = P.step(
            player,
            seconds,
            controls,
            plan && !fastView,
            reduced,
            callbacks.passage(),
          );
          if (m && !callbacks.move(m, outdoor)) {
            player.p = before;
            cancel();
            return;
          }
          if (m) {
            motionTime(m / S.HomeDay.speed);
            if (speed === 1) callbacks.sound.step(player, m);
          }
          if (arrived) callbacks.arrive(arrived);
          else if (stroll && !player.target) {
            callbacks.interruptedWalk();
            return;
          }
          if (arrived || player.target !== destination || walkHold) break;
        }
      }
      draw(sampling || active || !!drag || samplingInput, dt);
      finishSampling();
      if (sampling || onMove() || view?.settling) redraw();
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
      if (!P.go(player, id, point, approach, callbacks.passage())) return false;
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
      hideSection();
      if ((!preview && !player.target) || flat) return;
      if (!(preview?.paused || walkHold)) pause(true);
      chair.reset();
      const next = lensState() ? null : { azimuth: 0, tilt: 0, zoom: 1 };
      if (preview) preview.orbit = next;
      else walkOrbit = next;
      renderer?.rig.reset();
      redraw();
    }
    function orbit(dx, dy, factor = 1) {
      if (!anchored()) {
        if ((!preview && !player.target) || flat) return;
        if (!inspecting()) inspect();
      }
      const lens = balance.active
        ? balance.state
        : portrait || (section.active ? section.state : lensState());
      lens.azimuth += dx;
      lens.tilt = clamp(lens.tilt + dy, -0.72, 1.12);
      lens.zoom = clamp(lens.zoom * factor, section.active ? 0.42 : 0.62, section.active ? 3.75 : 2.22);
      if (drag) redraw();
      else interactive();
    }
    function toggle(camera = false) {
      if (player.target === 'walk' && !flat) {
        fastView = null;
        chosenView = true;
      }
      keyStudy.reset();
      if (anchored()) {
        hideSection();
        if (preview) preview.orbit = null;
        walkOrbit = null;
        player.follow = plan = false;
        player.plan = false;
        if (!camera) player.plan = plan = true;
        zoom = 1;
        return;
      }
      chair.reset();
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
      const sofa = cfg.id === 'sofa';
      if (sofa || cfg.bath || cfg.transfer) cfg = { ...cfg, facing: cfg.pose?.heading ?? player.heading };
      const { seated, timeline, seconds, end } = S.HomeClip.clock(cfg);
      const { follow, heading } = player;
      preview = {
        rate: cfg.transfer && !review ? 2 : 1,
        timeline,
        end,
        cfg,
        seconds,
        review,
        // Canvas2D forces a plan on screen even if the saved view is 3D.
        original: review ? { follow, heading, zoom, plan: player.plan } : null,
        fraction: review ? (seated ? seated.seek(0.285) : 0.285 * end) : 0,
        paused: review || !!cfg.hold,
        update: timeline
          ? (phase, paused) =>
              update(
                timeline.read(phase),
                paused,
                phase,
                cfg.bath ? S.HomeBath.reading(cfg, phase, seated.times) : null,
                cfg.transfer ? { times: seated.times, rate: preview.rate } : null,
              )
          : update,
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
      if (!value) chair.reset();
      swallow.reset();
      chew.reset();
      keyStudy.reset();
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
    const blocked = () => !!scope.dataset.park || !$('sheet').hidden;
    const wake = () => {
      if (!blocked()) canvas.focus({ preventScroll: true });
    };
    function manual() {
      if (balance.active || eye.active || forehead.active || dew.active || watch.active || night.active)
        hideSection();
      if (callbacks.busy() || player.path.length) callbacks.interrupt();
    }
    function keydown(e) {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || signal.aborted) return;
      if (swallow.active()) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          swallow.reset(true);
        } else if (e.code === 'Space' && !e.target.closest?.('button,a,select')) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) swallow.toggle();
        } else if (!flat && !e.target.closest?.('input,button,a,select')) {
          const d = {
            ArrowLeft: [-0.14, 0],
            ArrowRight: [0.14, 0],
            ArrowUp: [0, 0.105],
            ArrowDown: [0, -0.105],
            Equal: [0, 0, 1.15],
            Minus: [0, 0, 1 / 1.15],
          }[e.code];
          if (d) {
            e.preventDefault();
            orbit(...d);
          }
        }
        return;
      }
      if (drag?.sash) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          neutral();
          redraw();
        }
        return;
      }
      if (keyStudy.active() && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        keyStudy.reset(true);
        return;
      }
      if (e.target.id === 'hm-key-input') return;
      if (
        !blocked() &&
        preview?.cfg.typing &&
        e.code === 'KeyT' &&
        !e.target.closest?.('textarea,select,input:not([type=range])')
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) keyStudy.active() ? keyStudy.reset(true) : keyStudy.start();
        return;
      }
      if (keyStudy.active() && e.code === 'Space' && !e.target.closest?.('button,select')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) keyStudy.toggle();
        return;
      }
      if (chew.active() && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        chew.reset(true);
        return;
      }
      if (!blocked() && e.key === 'Escape' && !$('organs').hidden) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.inside();
        return;
      }
      if (!blocked() && (anchored() || shirt.active) && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (balance.active && balance.adjusting) balance.command('done');
        else hideSection();
        return;
      }
      if (chair.active() && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        chair.reset(true);
        return;
      }
      if (e.key === 'Escape' && (blocked() || callbacks.busy() || player.path.length)) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.interrupt();
        return;
      }
      if (!blocked() && e.code === 'KeyY' && !e.target.closest?.('input,textarea,select')) {
        e.preventDefault();
        if (!e.repeat) showDew();
        return;
      }
      if (dew.active && e.code !== 'Escape') {
        if (e.target.closest?.('input,textarea,select')) return;
        if (!blocked() && e.code === 'Space' && !e.target.closest?.('button,a,summary')) {
          e.preventDefault();
          if (!e.repeat) dew.command('play');
          return;
        }
        if (e.code === 'KeyE' || e.code === 'KeyP') return;
      }
      if (!blocked() && e.code === 'KeyJ' && !e.target.closest?.('input,textarea,select')) {
        e.preventDefault();
        if (!e.repeat) showForehead();
        return;
      }
      if (forehead.active) {
        if (e.target.closest?.('input,select,textarea')) return;
        if (!blocked() && e.code === 'Space' && !e.target.closest?.('button,a,summary')) {
          e.preventDefault();
          if (!e.repeat) forehead.command('play');
          return;
        }
        if (e.code === 'KeyE' || e.code === 'KeyP') return;
      }
      if (!blocked() && e.code === 'KeyN' && !e.target.closest?.('input,textarea,select')) {
        e.preventDefault();
        if (!e.repeat) showNight();
        return;
      }
      if (night.active) {
        if (e.target.closest?.('input,textarea,select')) return;
        if (e.code === 'Space' && !e.target.closest?.('a,button')) {
          e.preventDefault();
          if (!e.repeat) night.command('play');
          return;
        }
        if (!/^(?:Arrow(?:Left|Right|Up|Down)|Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(e.code)) return;
      }
      if (!blocked() && e.code === 'KeyH' && (watch.active || !e.target.closest?.('input,textarea,select'))) {
        e.preventDefault();
        if (!e.repeat) showWrist();
        return;
      }
      if (watch.active) {
        if (e.code === 'KeyP' || e.code === 'KeyE') return;
        if (e.code === 'Space' && !e.target.closest?.('button,select,textarea,input,a')) {
          e.preventDefault();
          if (!e.repeat) watch.command('play');
          return;
        }
      }
      if (!blocked() && e.code === 'KeyI' && (eye.active || !e.target.closest?.('input,textarea,select'))) {
        e.preventDefault();
        if (!e.repeat) showPupil();
        return;
      }
      if (
        eye.active &&
        eye.task.active() &&
        !blocked() &&
        e.code === 'Space' &&
        !e.target.closest?.('button,select,textarea,input:not(#hm-tr-seek):not(#hm-tr-obs),a')
      ) {
        e.preventDefault();
        if (!e.repeat) eye.task.command('play');
        return;
      }
      if (eye.active && (e.code === 'KeyP' || e.code === 'KeyE')) return;
      if (
        !blocked() &&
        e.code === 'KeyQ' &&
        (balance.active || !e.target.closest?.('input,textarea,select'))
      ) {
        e.preventDefault();
        if (!e.repeat) showStance();
        return;
      }
      if (balance.active) {
        if (e.code === 'Space' && !e.target.closest?.('button')) {
          e.preventDefault();
          if (!e.repeat) balance.command('play');
          return;
        }
        if (e.target.id === 'hm-st-position' || e.target.id === 'hm-st-base') return;
        if (e.code === 'KeyE' || e.code === 'KeyP') return;
      }
      if (e.target.id === 'hm-stride-place' && e.code === 'KeyX') {
        e.preventDefault();
        if (!e.repeat) hideSection();
        return;
      }
      if (e.target.id === 'hm-cycle-track') {
        if (e.code === 'KeyX') {
          e.preventDefault();
          if (!e.repeat) hideSection();
        } else if (e.code === 'Space') {
          e.preventDefault();
          if (!e.repeat) cutaway('section-pulse');
        }
        return;
      }
      if ((preview || player.target) && e.code === 'Space' && !e.target.closest?.('button,select')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) chew.active() ? chew.toggle() : chair.active() ? chair.toggle() : pause();
        return;
      }
      if (
        blocked() ||
        e.target.closest?.(
          'input:not(#hm-key-scrub):not(#hm-seek):not(#hm-stride):not(#hm-chair-phase):not(#hm-chew-scrub):not(#hm-peel),textarea,select:not(#hm-structure):not(#hm-shirt-pick)',
        )
      )
        return;
      if (e.target.id === 'hm-shirt-pick' && e.code !== 'KeyG') return;
      if ((e.target.id === 'hm-structure' || e.target.id === 'hm-peel') && e.code !== 'KeyX') return;
      if (e.code === 'KeyL' && canLook()) {
        e.preventDefault();
        if (!e.repeat) look();
        return;
      }
      if (e.code === 'KeyG') {
        e.preventDefault();
        if (!e.repeat) showShirt();
        return;
      }
      if (e.code === 'KeyB' && !flat) {
        e.preventDefault();
        if (!e.repeat) showFace();
        return;
      }
      if (e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) callbacks.flow();
        return;
      }
      if (e.code === 'KeyX' && (flat || !failed)) {
        e.preventDefault();
        if (!e.repeat) cutaway();
        return;
      }
      if (e.code === 'KeyO') {
        e.preventDefault();
        if (!e.repeat) {
          hideSection();
          callbacks.inside();
        }
        return;
      }
      if (e.target.closest?.('#hm-organs') && (e.defaultPrevented || e.code.startsWith('Arrow'))) return;
      if ((preview || player.target) && !flat && e.code === 'KeyZ') {
        e.preventDefault();
        if (!e.repeat) inspect();
        return;
      }
      if (
        ['hm-key-scrub', 'hm-seek', 'hm-stride', 'hm-chair-phase', 'hm-chew-scrub'].includes(e.target.id) &&
        !['KeyV', 'KeyC'].includes(e.code)
      )
        return;
      if (anchored() || inspecting() || (walkHold && !flat)) {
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
        if (e.code === 'KeyV' || e.code === 'KeyC') {
          if (renderer?.software) interactive();
          toggle(e.code === 'KeyC');
        } else if (!callbacks.busy()) callbacks.use(nearest());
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
      if (keys.delete(e.code)) {
        // A final onMove frame may still be in flight. Present the
        // stopped pose before committing to a full room resolve.
        if (renderer?.software) interactive();
        settle();
      }
    });
    on(root, 'focus', redraw);
    on($('input'), 'focus', endPose);
    on($('input'), 'blur', redraw);
    on(root, 'blur', () => {
      endPose();
      neutral();
      settle();
    });
    on(document, 'visibilitychange', () => {
      weatherStop();
      endPose();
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
      if (anchored() || inspecting() || ((preview?.paused || walkHold) && !flat && !plan))
        return orbit(0, 0, factor);
      zoom = clamp(zoom * factor, 1, plan ? 2.4 : 1.68);
      interactive();
    }
    let dial = null;
    function cleanerPress(e) {
      if (!view || e.button !== 0 || dial || flat || !scope.dataset.device) return;
      const [x, y] = point(e),
        shot = scope.dataset.device;
      const command = P.cleanerHit(view, x, y, shot);
      if (command === null) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      dial = { id: e.pointerId, x, y, shot, command, initial: $('cadr').valueAsNumber };
      if (typeof command === 'number') callbacks.operate(command);
    }
    function followDial(e) {
      if (!view || !scope.dataset.device) return;
      const [x, y] = point(e),
        hit = P.cleanerHit(view, x, y, scope.dataset.device);
      const rotate = typeof hit === 'number';
      if (!dial) {
        if (e.pointerType === 'mouse') canvas.dataset.knob = rotate ? 'grab' : hit ? 'pointer' : '';
      } else if (e.pointerId === dial.id && typeof dial.command === 'number' && rotate)
        callbacks.operate(hit);
    }
    function endDial(e) {
      const own = dial;
      dial = null;
      const [x, y] = point(e);
      if (!$('cleaner') || scope.dataset.device !== own.shot) return;
      if (e.type !== 'pointerup') {
        if (typeof own.command === 'number') callbacks.operate(own.initial);
      } else if (typeof own.command !== 'number' && Math.hypot(x - own.x, y - own.y) < 8) {
        callbacks.operate(own.command);
      }
    }
    function inputs() {
      on(
        canvas,
        'wheel',
        (e) => {
          if (!blocked() && !drag?.sash && !dew.wipe.painting) {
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
          if ($('cleaner')) return cleanerPress(e);
          if (scope.dataset.pantry !== 'true') callbacks.dismiss();
          return;
        }
        if (
          e.button !== 0 ||
          (!anchored() && preview && (flat || (!inspecting() && (plan || !preview.paused))))
        )
          return;
        wake();
        canvas.setPointerCapture(e.pointerId);
        const [x, y] = point(e);
        if (dew.active && dew.wipe.down(view, e.pointerId, x, y, renderer?.glassProbe)) {
          e.preventDefault();
          return;
        }
        touch.set(e.pointerId, [x, y]);
        if (touch.size === 2) {
          gesture = M.dist(...touch.values());
          if (drag?.sash) redraw();
          delete canvas.dataset.sliding;
          drag = null;
        } else if (touch.size === 1) {
          const sash = !anchored() && grab(x, y, e.pointerType !== 'mouse');
          if (sash) canvas.dataset.sliding = 'true';
          drag = { id: e.pointerId, x, y, d: 0, sash };
        }
      });
      on(canvas, 'pointermove', (e) => {
        if (dew.active && dew.wipe.move(view, e.pointerId, ...point(e))) return;
        if ($('cleaner')) return followDial(e);
        if (!touch.has(e.pointerId)) {
          if (
            !anchored() &&
            e.pointerType === 'mouse' &&
            !e.buttons &&
            view &&
            !onMove() &&
            !preview &&
            !blocked()
          ) {
            const [x, y] = point(e);
            describe(bodyTarget(x, y) ?? pickRoom(x, y)?.id, x, y);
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
        if (!drag || drag.id !== e.pointerId) return;
        const dx = x - drag.x,
          dy = y - drag.y;
        drag.x = x;
        drag.y = y;
        drag.d += Math.hypot(dx, dy);
        if (drag.d <= 4 || (plan && !anchored() && !inspecting())) return;
        if (drag.sash) {
          drag.sash.value = P.pull(view, x, y, drag.sash);
          redraw();
          return;
        }
        if (anchored() || preview || walkHold) {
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
        if (dew.active && dew.wipe.end(e.pointerId, e.type === 'pointerup' && !blocked())) return;
        if (dial?.id === e.pointerId) return endDial(e);
        touch.delete(e.pointerId);
        if (!drag || drag.id !== e.pointerId) return;
        const clicked = e.type === 'pointerup' && drag.d <= 4;
        const { sash } = drag;
        delete canvas.dataset.sliding;
        drag = null;
        if (sash && !clicked) {
          if (e.type === 'pointerup' && !blocked() && !callbacks.busy()) callbacks.window(sash.value);
          redraw();
          return;
        }
        settle();
        if (
          watch.active &&
          clicked &&
          view &&
          !flat &&
          !watch.wide &&
          !blocked() &&
          S.HomeWatchRig.hit(view, ...point(e))
        )
          watch.command('next');
        if (portrait?.shirt && clicked && view && !blocked()) {
          const [x, y] = point(e);
          shirt.select(renderer.shirtAt(x / canvas.clientWidth, 1 - y / canvas.clientHeight));
        }
        if (portrait || balance.active) return;
        if (section.active) {
          if (!flat && clicked && view && !blocked()) {
            const [x, y] = point(e);
            section.pick(x / canvas.clientWidth, 1 - y / canvas.clientHeight);
          }
          return;
        }
        if (!clicked || !view || preview || callbacks.busy() || blocked()) return;
        const [x, y] = point(e);
        const hit = bodyTarget(x, y);
        if (hit === 'wrist') return showWrist();
        if (hit === 'stance') return showStance();
        const pick = pickRoom(x, y);
        if (pick?.id === 'purifier') callbacks.purifier();
        else if (pick?.id === 'climate') callbacks.climate();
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
    // Restore the composition at the new aspect ratio before the full
    // multisampled redraw. A stretched old frame hides the bed on rotation.
    const observer = new ResizeObserver(interactive);
    observer.observe(scope);
    signal.addEventListener(
      'abort',
      () => {
        weatherStop();
        endPose();
        observer.disconnect();
        cancelAnimationFrame(frame);
        clearTimeout(still);
        clearTimeout(finishInput);
        discardPlan();
        renderer?.dispose();
      },
      { once: true },
    );
    redraw();
    return {
      redraw,
      discardPlan,
      rest,
      cancel,
      go,
      action,
      pause,
      inspect,
      showFace,
      showPupil,
      forehead,
      showForehead,
      dew,
      showDew,
      showWrist,
      showNight,
      showStance,
      shirt,
      showShirt,
      shirtAction,
      section: cutaway,
      sectionView: () => (section.active ? section.settings() : null),
      resumeSection(saved) {
        if (saved && (flat ? saved.slice && saved.mode < 5 : !failed)) section.restore(saved);
      },
      hideSection,
      study: chair.start,
      inspectBite: () => chew.start(true),
      inspectSwallow: () => swallow.start(),
      seek,
      bed(action, fraction) {
        if (!preview?.cfg.transfer) return;
        if (action === 'speed') {
          preview.rate = { 0.5: 1, 1: 2, 2: 4, 4: 0.5 }[preview.rate];
          preview.update(preview.fraction, preview.paused);
          return;
        }
        const { times } = preview.timeline;
        const point = times.cuts.find((c) => c.stage === action);
        if (point) preview.fraction = (point.start + point.seconds * 0.5) / times.length;
        else if (Number.isFinite(fraction)) preview.fraction = clamp(fraction, 0, 1);
        else return;
        interactive();
        pause(true);
      },
      bite(direction) {
        if (!preview?.timeline?.step) return;
        preview.fraction = preview.timeline.step(preview.fraction, direction);
        pause(true);
      },
      wake,
      look,
      toggle,
      restore,
      get idle() {
        return (
          !eye.active &&
          !forehead.active &&
          !dew.active &&
          !watch.active &&
          !night.active &&
          !balance.active &&
          !onMove() &&
          !drag &&
          !touch.size &&
          !preview
        );
      },
      get flat() {
        return !!flat;
      },
      setIdle,
      get idleMode() {
        return flat ? null : idleMode;
      },
      diagnostics: () => renderer?.info(),
    };
  }
  S.HomeScene = Object.freeze({ create });
})(globalThis);
