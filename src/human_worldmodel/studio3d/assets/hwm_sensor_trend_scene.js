/* Both cameras use the very same motion sample and skin transform.
 * The illustration can replay the seconds leading up to the issue.
 * Zooming never advances the clock or reveals a future measurement. */
(function (S) {
  'use strict';
  const B = S.Body,
    H = S.SensorTrendPatch,
    R = S.ReachRig;
  const { icon } = S.WorldView;
  const bound = (v, a, b) => Math.min(b, Math.max(a, v));
  const modes = ['pair', 'body', 'arm', 'open'];
  function markup(t) {
    const tool = (key, title, symbol) =>
      `<button type="button" id="qt-${key}" title="${title}" aria-label="${title}">${icon(symbol, 15)}</button>`;
    const captions = [t('함께', 'Both'), t('전신', 'Body'), t('센서', 'Arm'), t('분해', 'Parts')];
    return `<section class="tg-visual" id="qt-visual">
     <div class="tg-tabs qt-views" role="group" aria-label="${t('보기', 'Views')}">
     ${modes.map((m, j) => `<button type="button" aria-pressed="${!j}" data-qt-view="${m}">${captions[j]}</button>`).join('')}
     <button type="button" id="qt-micro">${icon('glucose', 14)} ${t('조직', 'Tissue')}</button>
     </div>
     <div id="qt-stage" data-mode="pair">
      <div id="qt-pose" aria-hidden="true"></div>
      <div id="qt-mesh" tabindex="0" role="img" aria-label="${t('팔에 붙인 모의 센서. 드래그 또는 화살표로 회전, +와 −로 확대 축소, 0으로 복원', 'Model with an arm patch. Drag or use arrows to orbit, + and − to zoom, 0 to reset')}"></div>
      <span id="qt-activity" class="qt-float"></span><span id="qt-implant" class="qt-float"></span>
      <div id="qt-unit"><i></i><span></span></div>
      <div id="qt-tools">
       <button type="button" id="qt-play" aria-pressed="false"></button>
       ${tool('zoom-in', t('확대', 'Zoom in'), 'add')}
       ${tool('zoom-out', t('축소', 'Zoom out'), 'remove')}
       ${tool('home', t('시점 복원', 'Reset camera'), 'reset')}
      </div>
     </div>
     <label id="qt-parts" hidden>
       <span>${t('부품 간격', 'Part spacing')}</span>
       <input type="range" id="qt-gap" min="0" max="100" value="100" step="10">
       <output for="qt-gap" id="qt-offset">100%</output>
     </label>
     <div id="qt-physical">
       <div><span>${t('혈액', 'Blood')}</span><b id="qt-blood"></b></div>
       <div><span>${t('조직액', 'Fluid')}</span><b id="qt-fluid"></b></div>
       <div><span>${t('조직액 변화율', 'Fluid rate')}</span><b id="qt-rate"></b></div>
     </div>
     <div id="qt-schematic"></div>
    </section>${S.TissueScene.markup(t, true)}`;
  }
  function frame(view, width, height, center, span, across) {
    const flat = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = flat.project(center);
    const ratio = Math.min(width / across, height / span) / Math.min(width / 0.795, height / 1.825);
    return { ...view, x: 0.795 / 2 - x, y: y - 1.825 / 2, zoom: view.zoom * ratio };
  }
  function camera(mode, pose, view, w, h, spacing = 1) {
    if (mode === 'body') {
      const sit = pose.seated || 0;
      return frame(
        { yaw: 0.88 + view.yaw, pitch: -0.1 + view.pitch, zoom: view.zoom },
        w,
        h,
        [0, 0.858, -0.09 * sit],
        h < 335 ? 2.73 : h < 415 ? 2.5 : 2.24,
        1.34,
      );
    }
    const open = mode === 'open';
    const mark = S.CgmResolutionScene.landmark();
    const center = R.anchor(mark, pose);
    const tip = R.anchor(mark, pose, H.housing(open ? spacing : 0).center);
    const normal = tip.map((x, i) => x - center[i]);
    const side = Math.atan2(normal[0], normal[2]);
    const tilt = Math.asin(bound(-normal[1] / Math.hypot(...normal), -1, 1));
    const aim = center.map((x, i) => x + normal[i] * (open ? 0.46 : 0.66));
    return frame(
      { yaw: side + (open ? -1.23 : -0.36) + view.yaw, pitch: tilt - 0.205 + view.pitch, zoom: view.zoom },
      w,
      h,
      aim,
      open ? 0.099 : 0.084,
      open ? 0.092 : 0.063,
    );
  }
  function create(root, t, signal, software) {
    const q = (id) => root.querySelector('#qt-' + id);
    const stage = q('stage'),
      host = q('mesh'),
      body = q('visual'),
      micro = root.querySelector('#tg-visual'),
      back = root.querySelector('#mu-whole');
    const on = (el, event, fn, opts) => el.addEventListener(event, fn, { ...opts, signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const tabs = [...root.querySelectorAll('[data-qt-view]')];
    const initial = () => ({ yaw: 0, pitch: 0, zoom: 1 });
    let mode = 'pair',
      view = initial(),
      full,
      tissue,
      series,
      minute,
      fluid,
      motion;
    let id = 0,
      settle = 0,
      moving = false,
      playing = false,
      start = null,
      close = false;
    const fingers = new Map();
    const put = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    micro.hidden = true;
    back.hidden = false;
    function updateText() {
      const qtext =
        mode === 'open'
          ? t(
              '가상 분해도입니다. 접착부부터 기판과 덮개까지 간격을 조절합니다. 0%에서 조립됩니다.',
              'Illustrative cutaway. Adjust the space between adhesive, board and cover. 0% assembles them.',
            )
          : t(
              '상완 센서는 가상 장치입니다. 혈액과 조직액은 모의값입니다.',
              'An illustrative patch on the upper arm. Blood and tissue fluid are simulated.',
            );
      const p = series?.day?.person;
      put(
        q('schematic'),
        (p
          ? t('가상 프로필 ', 'Virtual profile ') +
            p.height +
            ' cm · ' +
            p.mass +
            ' kg · ' +
            t('공복 기준 ', 'fasting ') +
            p.glucose +
            ' mg/dL. '
          : '') + qtext,
      );
      q('parts').hidden = mode !== 'open';
      put(q('implant'), mode === 'open' ? t('분해도', 'Exploded') : t('상완부', 'Upper arm'));
      q('play').innerHTML =
        icon(playing ? 'pause' : 'play', 15) + (playing ? t('멈춤', 'Pause') : t('직전 8초', 'Last 8 s'));
      q('play').setAttribute('aria-pressed', String(playing));
      q('play').disabled = !(minute > 0);
      tabs.forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.qtView === mode)));
    }
    function paint(ms) {
      id = 0;
      if (!series || close || signal.aborted) return;
      const w = host.clientWidth,
        h = host.clientHeight;
      if (w < 84 || h < 80) return;
      const pair = mode === 'pair',
        width = pair ? w / 2 : w,
        quick = moving || playing;
      let time = minute * 60;
      if (playing) {
        start ??= ms;
        const elapsed = (ms - start) * 0.001;
        if (elapsed >= 8) {
          playing = false;
          start = null;
          updateText();
        } else time -= 8 - elapsed;
      }
      motion ??= S.LiveMotion.body(series.day, true);
      full ??= B.create(host, {
        studio: true,
        thorax: true,
        rig: { ...R, skinStudy: H.skinStudy },
        pixels: 1400000,
        motionPixels: 180000,
        software,
        fallback: () => queue(),
      });
      const sample = motion.frame(Math.max(0, time)),
        s = sample.state;
      const spacing = mode === 'open' ? q('gap').valueAsNumber / 100 : 0;
      // At macro scale only the device is visible. Avoid a second copy of
      // a chair or bike mesh for every intermediate cutaway position.
      const pose = mode === 'open' && sample.pose ? { ...sample.pose, props: null } : sample.pose;
      const active = H.attach(pose, spacing);
      const snapshot = {
        pose: active,
        skinStudy: mode === 'body' ? null : S.CgmResolutionScene.landmark(),
        immutablePose: true,
        liveMotion: true,
        highDetail: !quick,
        levels: mode === 'body' ? B.presets.state : [1, 0, 0, 0, 0, 0, 0, 0],
        reveal: mode === 'body',
        beat: s.beat,
        breath: s.breath,
        tidal: s.tidal,
      };
      if (pair) {
        const main = { yaw: 0.33 * view.yaw, pitch: 0.3 * view.pitch, zoom: 1 };
        snapshot.reference = {
          ...snapshot,
          skinStudy: null,
          camera: camera('body', active, main, width, h),
          levels: B.presets.state,
          reveal: true,
        };
      }
      const cam = full.draw(camera(mode, active, view, width, h, spacing), snapshot, quick);
      if (!cam) return;
      const info = full.info();
      Object.assign(stage.dataset, {
        backend: info.backend,
        triangles: info.triangleCount,
        mode,
        spacing,
        minute,
        time: time.toFixed(3),
        rpm: sample.pedal?.rpm || 0,
      });
      put(q('activity'), S.MealRideScene.posture(sample, t) + ' · ' + Math.round(s.hr) + ' bpm');
      const rule = q('unit');
      const mm = mode === 'body' ? 200 : 10;
      const size = (cam.scale * mm) / 1000;
      rule.hidden = size < 15 || size > width * 0.56;
      rule.firstElementChild.style.width = size + 'px';
      put(rule.lastElementChild, mm === 200 ? '20 cm' : '10 mm');
      if (playing) queue();
    }
    function queue(quick = false) {
      if (signal.aborted) return;
      if (quick) {
        moving = true;
        clearTimeout(settle);
        settle = setTimeout(() => {
          moving = false;
          queue();
        }, 135);
      }
      if (!id) id = requestAnimationFrame(paint);
    }
    function stop() {
      start = null;
      playing = false;
      fingers.clear();
      tissue?.pause();
    }
    function change(key) {
      stop();
      close = key === 'micro';
      body.hidden = close;
      micro.hidden = !close;
      if (close) {
        tissue ??= S.TissueScene.create(root, t);
        tissue.select('skin');
        if (fluid) tissue.update(fluid);
      } else {
        mode = key;
        view = initial();
        stage.dataset.mode = mode;
        updateText();
        queue();
      }
    }
    function update(state, at) {
      stop();
      if (!state) {
        series = motion = fluid = null;
        body.hidden = micro.hidden = true;
        return;
      }
      if (series?.day !== state.day) motion = null;
      series = state;
      minute = at;
      fluid = { ...S.TissueSignal.sample(series.path, minute), paired: true };
      put(q('blood'), fluid.blood.toFixed(1) + ' mg/dL');
      put(q('fluid'), fluid.fluid.toFixed(1) + ' mg/dL');
      put(q('rate'), (fluid.rate > 0 ? '+' : '') + fluid.rate.toFixed(2) + ' mg/dL/min');
      micro.hidden = !close;
      body.hidden = close;
      updateText();
      if (close) tissue.update(fluid);
      else queue();
    }
    const zoom = (x) => {
      view.zoom = bound(view.zoom * x, 0.48, 3.2);
      queue(true);
    };
    const orbit = (x, y) => {
      view.yaw = (view.yaw + 0.008 * x) % (2 * Math.PI);
      view.pitch = bound(view.pitch + 0.008 * y, -1.21, 1.21);
      queue(true);
    };
    const reset = () => {
      view = initial();
      queue();
    };
    tabs.forEach((el) => on(el, 'click', () => change(el.dataset.qtView)));
    click('micro', () => {
      change('micro');
      back.focus({ preventScroll: true });
    });
    on(back, 'click', () => {
      change(mode);
      q('micro').focus({ preventScroll: true });
    });
    click('zoom-in', () => zoom(1.23));
    click('zoom-out', () => zoom(1 / 1.23));
    click('home', reset);
    on(q('gap'), 'input', () => {
      const value = q('gap').value;
      put(q('offset'), value + '%');
      q('gap').setAttribute('aria-valuetext', value + '%');
      queue(true);
    });
    click('play', () => {
      if (!minute) return;
      playing = !playing;
      start = null;
      updateText();
      queue();
    });
    on(host, 'keydown', (e) => {
      const f = {
        ArrowLeft: () => orbit(-15, 0),
        ArrowRight: () => orbit(15, 0),
        ArrowUp: () => orbit(0, -15),
        ArrowDown: () => orbit(0, 15),
        '+': () => zoom(1.15),
        '=': () => zoom(1.15),
        '-': () => zoom(1 / 1.15),
        0: reset,
      };
      if (!Object.hasOwn(f, e.key) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      f[e.key]();
    });
    on(host, 'dblclick', reset);
    on(
      host,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        zoom(Math.exp(-0.00125 * e.deltaY));
      },
      { passive: false },
    );
    on(host, 'pointerdown', (e) => {
      if (e.button !== 0 || fingers.size >= 2) return;
      host.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on(host, 'pointermove', (e) => {
      const a = fingers.get(e.pointerId);
      if (!a) return;
      const b = [e.clientX, e.clientY];
      fingers.set(e.pointerId, b);
      if (fingers.size === 1) orbit(b[0] - a[0], b[1] - a[1]);
      else {
        const other = Array.from(fingers.values()).find((x) => x !== b);
        const length = (p) => Math.max(12, Math.hypot(p[0] - other[0], p[1] - other[1]));
        zoom(length(b) / length(a));
      }
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(host, event, (e) => fingers.delete(e.pointerId));
    const observer = new ResizeObserver(() => queue());
    observer.observe(host);
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        clearTimeout(settle);
        cancelAnimationFrame(id);
        tissue?.dispose();
        full?.dispose();
        series = motion = fluid = null;
      },
      { once: true },
    );
    return { update, change };
  }
  S.SensorTrendScene = Object.freeze({ markup, create, camera });
})(globalThis.HWMStudio);
