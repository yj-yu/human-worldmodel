/* Wrist only. The dial is a vector display projected from the case in
 * the same camera. Flexion moves the scanned hand around its joint.
 * The illustrative device and joint angle never feed the GRU. */
(function (S) {
  'use strict';
  const B = S.Body,
    M = S.WristMesh,
    C = S.WristSlice;
  const colors = Object.freeze(['#f5ba69', '#ff768e', '#74dbff', '#60ecd4']);
  const masks = Object.freeze({
    skin: [0.92, 0.1, 0.05, 0, 0, 0, 0, 0.1],
    mix: [0.44, 0.7, 0.93, 0, 0, 0, 0, 0.96],
    vessels: [0.19, 0.04, 0.19, 0, 0, 0, 0, 1],
    muscle: [0.12, 1, 0.55, 0, 0, 0, 0, 0.35],
    bones: [0.106, 0, 1, 0, 0, 0, 0, 0.02],
  });
  const digits = Object.freeze([1, 0, 1, 2]);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function camera(view, w, h) {
    const { yaw, pitch, zoom, mode, wide } = view;
    const face = mode === 'watch',
      sensor = mode === 'sensor';
    const slicing = mode === 'slice';
    const anchor = slicing
      ? [view.offset / 1000, 0.863, -0.004]
      : wide
        ? [0.004, 0.86, -0.015]
        : sensor
          ? M.mount(0, 0, 2, true)
          : face
            ? M.mount(4, 0, 5)
            : [0.062, 0.86, -0.015];
    const v = { ...B.initialView(), yaw, pitch };
    const f = B.frame(v, w, h),
      [x, y] = f.project(anchor);
    v.x = (w / 2 - x) / f.scale;
    v.y = (y - h / 2) / f.scale;
    const bounds = slicing
      ? [0.154, 0.135]
      : wide
        ? [0.394, 0.21]
        : sensor
          ? [0.138, 0.084]
          : face
            ? [0.226, 0.101]
            : [0.249, 0.166];
    v.zoom = (zoom * Math.min(w / bounds[0], h / bounds[1])) / f.scale;
    return v;
  }
  function dial(overlay, view, w, h, f, stats) {
    overlay.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const project = (x, y, z) => f.project(M.mount(x, y, z));
    const p = project(0, 0, 11),
      u = project(18, 0, 11),
      v = project(0, -18, 11);
    const ax = (u[0] - p[0]) / 100,
      ay = (u[1] - p[1]) / 100,
      bx = (v[0] - p[0]) / 100,
      by = (v[1] - p[1]) / 100;
    if (view.mode === 'sensor') {
      if (ax * by - ay * bx < 0.23 * (ax * ax + ay * ay)) {
        overlay.replaceChildren();
        return;
      }
      const points = [
        [-3.6, 0, '#85f0d5', -1, -1],
        [7.5, 0, '#fcd289', 1, 1],
      ];
      overlay.innerHTML = points
        .map(([a, b, c, side, up], i) => {
          const [x, y] = f.project(M.mount(a, b, -1, true));
          const px = clamp(x + side * Math.min(w * 0.24, 165), 18, w - 18),
            py = clamp(y + up * Math.min(h * 0.22, 60), 34, h - 34);
          return `<g fill="${c}"><path d="M${x} ${y}L${0.52 * px + 0.48 * x} ${py}H${px}" stroke="${c}" fill="none" stroke-width="1.2"/><circle cx="${x}" cy="${y}" r="4" fill="none" stroke="${c}" stroke-width="1.5"/><circle cx="${px}" cy="${py}" r="11.5"/><text x="${px}" y="${py + 4}" font-size="12" text-anchor="middle" fill="#0a1a26" font-weight="700">${i + 1}</text></g>`;
        })
        .join('');
      return;
    }
    if (view.mode !== 'watch' || !stats || ax * by - ay * bx < 0.28 * (ax * ax + ay * ay)) {
      overlay.replaceChildren();
      return;
    }
    const { signal, values, tick } = stats,
      value = values[tick][signal];
    const color = colors[signal];
    const list = values.map((r) => r[signal]),
      lo = Math.min(...list),
      hi = Math.max(...list);
    const path = list.map((q, i) => [
      -54 + (i * 108) / (list.length - 1),
      59 - ((q - lo) / Math.max(0.02, hi - lo) - 0.5) * 17,
    ]);
    const live = Number.isInteger(stats.clock);
    const num = value.toFixed(live ? digits[signal] : [1, 1, 2, 3][signal]);
    const stamp = live
      ? String(Math.floor(stats.clock / 60) % 24).padStart(2, '0') +
        ':' +
        String(stats.clock % 60).padStart(2, '0')
      : '+' + 5 * (tick + 1) + ' min';
    const data = path.map((xy, i) => (i ? 'L' : 'M') + xy.join(' ')).join(' ');
    // Keep all labels inside the circular rim. The arc tracks the time
    // index, never a physiological scale or a measured pulse waveform.
    overlay.innerHTML = `<g transform="matrix(${ax} ${ay} ${bx} ${by} ${p[0]} ${p[1]})">
      <circle r="99" fill="#08151f" fill-opacity=".94"/>
      <circle r="91" stroke="#253d4a" stroke-width="4" fill="none"/>
      <circle r="91" stroke="${color}" stroke-width="5" fill="none" transform="rotate(-90)" pathLength="12" stroke-dasharray="${live ? (stats.clock % 60) / 5 || 0.16 : tick + 1} 13" stroke-linecap="round"/>
      <g text-anchor="middle" font-family="system-ui, sans-serif" font-weight="650">
      <text font-size="21" y="-47" fill="${color}">${stamp}</text>
      <text font-size="${num.length >= 6 ? 39 : num.length === 5 ? 45 : 53}" y="7" fill="#f9ffff" font-weight="720">${num}</text>
      <text font-size="21" y="35" fill="#c1d3df">${S.WristModel.units[signal]}</text></g>
      <path d="${data}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle r="5" cx="${path[tick][0]}" cy="${path[tick][1]}" fill="#f7ffff"/>
      </g>`;
  }
  function create(host, software = false, onPart = () => {}, ko = false) {
    const box = host.ownerDocument.createElement('div');
    box.innerHTML = '<svg aria-hidden="true"></svg>';
    const svg = box.firstElementChild;
    svg.remove();
    box.className = 'wr-raster';
    const cap = svg.cloneNode(false);
    host.replaceChildren(box, cap, svg);
    const layers = M.data().layers;
    const scene = B.create(box, {
      rig: M.rig,
      studyLayers: layers,
      pixels: 660000,
      motionPixels: 145000,
      software,
    });
    const v = {
      yaw: 0.265,
      pitch: -0.35,
      zoom: 1,
      wide: false,
      mode: 'watch',
      layer: 'mix',
      angle: 13,
      offset: -36,
    };
    const controller = new AbortController(),
      points = new Map();
    let disposed = false,
      raf = 0,
      hi = 0,
      last = null,
      stats = null,
      clicked = null,
      selected = null;
    const edge = C.section(layers, C.fixed);
    let slice = C.section(layers, v.offset);
    function select(id) {
      selected = slice.parts.find((p) => p.id === id) || null;
      onPart(selected);
      if (last && v.mode === 'slice') {
        C.paint(cap, slice, last, masks[v.layer], selected?.id);
        C.label(svg, last, selected, ko);
      }
    }
    function render(fast = false) {
      const w = box.clientWidth,
        h = box.clientHeight;
      if (disposed || !w || !h) return;
      const slicing = v.mode === 'slice',
        cut = slicing ? slice : edge;
      last = scene.draw(
        camera(v, w, h),
        {
          levels: masks[v.layer],
          reveal: false,
          pose: M.pose(slicing ? 0 : v.angle, v.mode),
          plane: [1, 0, 0, -cut.depth],
        },
        fast,
      );
      if (last) {
        host.parentElement?.style.setProperty('--wr-mm', last.scale / 100 + 'px');
        C.paint(cap, cut, last, masks[v.layer], slicing ? selected?.id : null);
        if (slicing) C.label(svg, last, selected, ko);
        else dial(svg, v, w, h, last, stats);
      }
    }
    function refresh() {
      if (disposed || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        render(true);
        clearTimeout(hi);
        hi = setTimeout(() => render(), 115);
      });
    }
    function set(next) {
      if (Object.hasOwn(masks, next.layer)) v.layer = next.layer;
      if (['watch', 'sensor', 'bare', 'slice'].includes(next.mode) && v.mode !== next.mode) {
        if (v.mode === 'slice' || next.mode === 'slice') {
          const slicing = next.mode === 'slice';
          v.yaw = slicing ? -1.05 : 0.265;
          v.pitch = slicing ? -0.17 : -0.35;
          v.zoom = 1;
          v.wide = false;
          selected = null;
        }
        v.mode = next.mode;
      }
      if (Number.isFinite(next.offset) && C.clamp(next.offset) !== v.offset) {
        v.offset = C.clamp(next.offset);
        slice = C.section(layers, v.offset);
        selected = slice.parts.find((p) => p.id === selected?.id) || null;
      }
      if (typeof next.wide === 'boolean') v.wide = next.wide;
      if (Number.isFinite(next.angle)) v.angle = clamp(next.angle, -28, 41);
      if (Number.isFinite(next.yaw)) v.yaw = next.yaw;
      if (Number.isFinite(next.pitch)) v.pitch = clamp(next.pitch, -1.45, 1.45);
      if (v.mode === 'slice') v.yaw = clamp(v.yaw, -2.94, -0.2);
      if (Number.isFinite(next.zoom)) v.zoom = clamp(next.zoom, 0.6, 3.3);
      refresh();
    }
    function update(value) {
      stats = value;
      if (last && v.mode === 'watch' && !disposed) dial(svg, v, box.clientWidth, box.clientHeight, last, stats);
    }
    function reset() {
      set({
        yaw: v.mode === 'slice' ? -1.05 : 0.265,
        pitch: v.mode === 'slice' ? -0.17 : -0.35,
        zoom: 1,
        wide: false,
      });
    }
    function zoom(r) {
      set({ zoom: v.zoom * r });
    }
    function rotate(x, y) {
      set({ yaw: v.yaw + x, pitch: v.pitch + y });
    }
    function on(type, fn) {
      host.addEventListener(type, fn, { signal: controller.signal, passive: false });
    }
    on('pointerdown', (e) => {
      if (e.button !== 0 || points.size >= 2) return;
      clicked = points.size === 0 ? [e.clientX, e.clientY] : null;
      points.set(e.pointerId, [e.clientX, e.clientY]);
      host.setPointerCapture(e.pointerId);
    });
    on('pointermove', (e) => {
      const old = points.get(e.pointerId);
      if (!old) return;
      const current = [e.clientX, e.clientY];
      if (clicked && dist(clicked, current) > 4) clicked = null;
      points.set(e.pointerId, current);
      if (points.size === 1) rotate((old[0] - current[0]) * 0.009, (old[1] - current[1]) * 0.01);
      else {
        const other = Array.from(points.values()).find((p) => p !== current);
        const ratio = dist(current, other) / Math.max(5, dist(old, other));
        const a = midpoint(old, other),
          b = midpoint(current, other);
        zoom(ratio);
        rotate((a[0] - b[0]) * 0.007, (a[1] - b[1]) * 0.007);
      }
    });
    on('pointerup', (e) => {
      if (clicked && v.mode === 'slice' && points.has(e.pointerId))
        select(C.pick(cap, slice, e.clientX, e.clientY)?.id);
      clicked = null;
    });
    for (const name of ['lostpointercapture', 'pointercancel', 'pointerup'])
      on(name, (e) => points.delete(e.pointerId));
    on('wheel', (e) => {
      e.preventDefault();
      zoom(Math.exp(-0.0018 * e.deltaY));
    });
    on('dblclick', reset);
    on('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const action = {
        ArrowUp: () => rotate(0, 0.12),
        ArrowDown: () => rotate(0, -0.12),
        ArrowLeft: () => rotate(0.12, 0),
        ArrowRight: () => rotate(-0.12, 0),
        '+': () => zoom(1.23),
        '=': () => zoom(1.23),
        '-': () => zoom(1 / 1.23),
        0: reset,
      };
      if (Object.hasOwn(action, e.key)) {
        e.stopPropagation();
        e.preventDefault();
        action[e.key]();
      }
    });
    const size = new ResizeObserver(refresh);
    size.observe(box);
    render();
    return {
      set,
      update,
      reset,
      zoom,
      render,
      select,
      parts: () => slice.parts,
      info: () => ({ ...scene.info(), ...v, selected: selected?.id || null }),
      dispose() {
        if (disposed) return;
        disposed = true;
        controller.abort();
        points.clear();
        size.disconnect();
        cancelAnimationFrame(raf);
        clearTimeout(hi);
        scene.dispose();
        host.replaceChildren();
      },
    };
  }
  S.WristStage = Object.freeze({ create, camera, colors, digits, layers: Object.freeze(Object.keys(masks)) });
})(globalThis.HWMStudio);
