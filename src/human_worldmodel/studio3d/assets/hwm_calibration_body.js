/* The atlas is a spatial reference. Only the illustrative beat frequency
 * is driven by a forecast. No sensor value changes tissue geometry. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const modes = ['body', 'blood', 'four'];
  const marker = [
    [-0.199, 1.214, 0.02],
    [0.025, 1.3, 0.043],
  ];
  function markup(t) {
    const label = t(
      '인체 모형 · 드래그나 화살표로 회전, +와 −로 확대와 축소, 0으로 초기화',
      'Body model · drag or use arrows to rotate, + and − to zoom, 0 to reset',
    );
    const tool = (id, name, symbol) =>
      '<button type="button" id="ca-' +
      id +
      '" title="' +
      name +
      '" aria-label="' +
      name +
      '">' +
      icon(symbol, 16) +
      '</button>';
    return (
      '<div class="ca-anatomy">' +
      '<div class="ca-layers" role="group" aria-label="' +
      t('해부 레이어', 'Anatomy layer') +
      '">' +
      modes
        .map(
          (mode, i) =>
            '<button type="button" data-ca-layer="' +
            mode +
            '" aria-pressed="' +
            !i +
            '">' +
            icon(['human', 'vessels', 'pulse'][i], 15) +
            [t('전신', 'Body'), t('혈관', 'Vessels'), t('심장 단면', 'Heart slice')][i] +
            '</button>',
        )
        .join('') +
      '<button type="button" id="ca-tissue">' +
      icon('glucose', 15) +
      t('피부 센서', 'Skin sensor') +
      '</button></div>' +
      '<div class="ca-space">' +
      '<div class="ca-orbit"></div><div id="ca-mesh" role="img" aria-label="' +
      label +
      '" tabindex="0"></div>' +
      '<svg id="ca-guides" aria-hidden="true"></svg>' +
      [0, 1]
        .map(
          (i) =>
            '<div class="ca-tag ca-signal' +
            i +
            '" aria-hidden="true" id="ca-tag' +
            i +
            '"><span>' +
            (i ? 'BPM' : 'CGM') +
            '</span><b></b></div>',
        )
        .join('') +
      '<div class="ca-heart-key" hidden><span>' +
      t('심장 네 방', 'Four chambers') +
      '</span><b id="ca-frequency"></b></div>' +
      '<div class="ca-camera">' +
      tool('out', t('축소', 'Zoom out'), 'remove') +
      tool('in', t('확대', 'Zoom in'), 'add') +
      tool('zero', t('시점 초기화', 'Reset view'), 'reset') +
      '</div>' +
      '<div class="ca-plane" hidden><label for="ca-depth">' +
      t('단면', 'Slice') +
      '</label><input id="ca-depth" type="range" min="-16" max="16" value="0" step="1"><output for="ca-depth">0 mm</output></div>' +
      '</div><div class="ca-animate"><button type="button" id="ca-beat" aria-pressed="false"></button><span>' +
      t('박동 속도만 반영한 예시', 'Illustrative timing only') +
      '</span></div></div>'
    );
  }
  function create(root, l, software) {
    const { t } = l;
    const q = (id) => root.querySelector('#ca-' + id);
    const mesh = q('mesh'),
      stage = mesh.parentElement;
    const controller = new AbortController();
    const on = (node, type, listener, extra = {}) =>
      node.addEventListener(type, listener, { ...extra, signal: controller.signal });
    const B = S.Body;
    let model,
      mode = modes[0],
      view = B.initialView(),
      projection = null,
      depth = 0;
    let rate = 0,
      phase = 0.12,
      start = 0,
      prev = 0,
      playing = false,
      frame = 0,
      dirty = false,
      disposed = false,
      settle = 0;
    const fingers = new Map();
    const tags = marker.map((_, i) => q('tag' + i));
    const cut = () => mode === 'four';
    const camera = () =>
      cut() ? S.HeartView.camera(view, mesh.clientWidth, mesh.clientHeight, 'four', 46) : view;
    function connectors() {
      const w = mesh.clientWidth,
        h = mesh.clientHeight;
      q('guides').setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      q('guides').innerHTML = marker
        .map((p, i) => {
          const tag = tags[i];
          const [x, y] = projection.project(p);
          tag.hidden = cut() || x < 5 || y < 5 || x > w - 5 || y > h - 5;
          if (tag.hidden) return '';
          const edge = i ? w - tag.offsetWidth - 10 : tag.offsetWidth + 10;
          const cy = clamp(h * (i ? 0.2 : h < 280 ? 0.44 : 0.55), 36, h - 40);
          tag.style.top = cy + 'px';
          const bend = edge + (i ? -1 : 1) * Math.min(24, w * 0.05);
          return (
            '<g class="ca-signal' +
            i +
            '"><path d="M' +
            edge +
            ' ' +
            cy +
            'H' +
            bend +
            'L' +
            x +
            ' ' +
            y +
            '"/><circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="7"/><circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="2.6"/></g>'
          );
        })
        .join('');
    }
    function render(quick = false) {
      if (disposed || !mesh.clientWidth || !mesh.clientHeight) return;
      if (!model) {
        model = B.create(mesh, {
          studio: true,
          thorax: true,
          cardiac: true,
          software,
          pixels: 1100000,
          motionPixels: 145000,
          fallback: () => queue(false),
        });
        mesh.dataset.engine = model.info().backend;
      }
      const snapshot = {
        levels: mode === 'blood' ? B.presets.circulation : B.presets.state,
        heart: cut() ? { mode: 'four', depth } : null,
        beat: phase,
        tidal: 0,
        breath: 0.38,
        reveal: mode === 'body',
        liveMotion: true,
        highDetail: cut() && !quick,
      };
      projection = model.draw(camera(), snapshot, quick);
      if (projection) connectors();
      mesh.dataset.layer = mode;
      mesh.dataset.phase = phase.toFixed(4);
    }
    function paint(ts) {
      frame = 0;
      if (disposed) return;
      if (playing) {
        if (start) phase = (phase + (Math.min(ts - start, 500) * rate) / 60000) % 1;
        start = ts;
      }
      if (dirty || !playing || ts - prev >= (model?.info().software ? 110 : 35)) {
        render(playing || fingers.size > 0);
        dirty = false;
        prev = ts;
      }
      if (playing) frame = requestAnimationFrame(paint);
    }
    function queue(urgent = true) {
      if (disposed) return;
      dirty ||= urgent;
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function play(enabled) {
      playing = enabled && rate > 0;
      start = 0;
      q('beat').setAttribute('aria-pressed', String(playing));
      q('beat').innerHTML =
        icon(playing ? 'pause' : 'play', 15) +
        (playing ? t('일시 정지', 'Pause') : t('박동 재생', 'Play beat'));
      queue();
    }
    function reset() {
      view = cut() ? S.HeartView.initial('four') : B.initialView();
      depth = 0;
      q('depth').value = '0';
      stage.querySelector('output').textContent = '0 mm';
      queue();
    }
    function zoom(factor) {
      view.zoom = clamp(view.zoom * factor, 0.7, cut() ? 2.5 : 3.8);
      queue();
    }
    function rotate(yaw, pitch) {
      view.yaw += yaw;
      view.pitch = clamp(view.pitch + pitch, -1.53, 1.53);
      queue();
    }
    const pinch = () => {
      const [a, b] = fingers.values();
      return Math.max(4, Math.hypot(a.x - b.x, a.y - b.y));
    };
    on(mesh, 'pointerdown', (e) => {
      if (e.button !== 0 || fingers.size >= 2) return;
      mesh.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    on(mesh, 'pointermove', (e) => {
      const prev = fingers.get(e.pointerId);
      if (!prev) return;
      const scale = fingers.size === 2 ? pinch() : 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (scale) zoom(pinch() / scale);
      else rotate((e.clientX - prev.x) * 0.012, (e.clientY - prev.y) * 0.009);
    });
    const up = (e) => {
      if (fingers.delete(e.pointerId)) queue();
    };
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture']) on(mesh, key, up);
    on(
      mesh,
      'wheel',
      (e) => {
        if (!e.ctrlKey && document.activeElement !== mesh) return;
        e.preventDefault();
        zoom(Math.exp(-0.002 * clamp(e.deltaY, -120, 120)));
      },
      { passive: false },
    );
    on(mesh, 'keydown', (e) => {
      const moves = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
      if (Object.hasOwn(moves, e.key)) rotate(...moves[e.key]);
      else if (['+', '='].includes(e.key)) zoom(1.18);
      else if (e.key === '-') zoom(1 / 1.18);
      else if (e.key === '0' || e.key === 'Home') reset();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    on(q('in'), 'click', () => zoom(1.18));
    on(q('out'), 'click', () => zoom(1 / 1.18));
    on(q('zero'), 'click', reset);
    on(q('beat'), 'click', () => play(!playing));
    on(q('depth'), 'input', () => {
      depth = q('depth').valueAsNumber;
      stage.querySelector('output').textContent = depth + ' mm';
      queue();
    });
    const layers = root.querySelectorAll('[data-ca-layer]');
    for (const b of layers)
      on(b, 'click', () => {
        mode = b.dataset.caLayer;
        for (const other of layers) other.setAttribute('aria-pressed', String(b === other));
        for (const el of stage.querySelectorAll('.ca-plane,.ca-heart-key')) el.hidden = !cut();
        reset();
      });
    const resize = new ResizeObserver(() => {
      clearTimeout(settle);
      settle = setTimeout(() => queue(), 38);
    });
    resize.observe(mesh);
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) play(false);
    });
    play(false);
    return {
      pause: () => play(false),
      update(pair) {
        const reading = pair ?? [null, null];
        rate = S.WorldRollout.valid(reading[1], 1) ? reading[1] : 0;
        q('beat').disabled = !rate;
        if (!rate && playing) play(false);
        q('frequency').textContent = rate ? rate.toFixed(1) + ' bpm' : '—';
        for (const [k, el] of tags.entries()) {
          el.querySelector('b').textContent = reading[k]?.toFixed(1) ?? '—';
        }
        if (projection) connectors();
      },
      dispose() {
        disposed = true;
        controller.abort();
        resize.disconnect();
        clearTimeout(settle);
        cancelAnimationFrame(frame);
        model?.dispose();
      },
    };
  }
  S.CalibrationBody = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
