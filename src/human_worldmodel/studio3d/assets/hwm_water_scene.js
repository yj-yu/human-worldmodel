/* The camera, measurements, pick rays and annotations all use millimetres.
 * Only the duration of the jet illustration comes from Doppler. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.Urinary;
  const duration = 6.24;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mint = '#73ecde',
    amber = '#ffcb82';
  function prepare(canvas, width, height) {
    const r = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const w = Math.round(width * r),
      h = Math.round(height * r);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const g = canvas.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, width, height);
    g.lineJoin = g.lineCap = 'round';
    g.font = '600 11px system-ui,sans-serif';
    g.textBaseline = 'middle';
    return g;
  }
  function dot(g, [x, y], r, c) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  }
  function line(g, pts, color, w = 1) {
    g.beginPath();
    g.lineWidth = w;
    g.strokeStyle = color;
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  function label(g, txt, x, y, width, color = '#e0edf4') {
    const w = g.measureText(txt).width + 16;
    const px = clamp(x, w / 2 + 3, width - w / 2 - 3);
    g.fillStyle = 'rgba(6,22,34,.86)';
    g.beginPath();
    g.roundRect(px - w / 2, y - 10, w, 20, 6);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = color;
    g.fillText(txt, px, y + 0.4);
    return [px - w / 2, y - 10, w, 20];
  }
  function ruler(g, width, height, ppm) {
    const mm = [100, 50, 20, 10, 5, 2, 1].find((d) => d * ppm < Math.min(80, width * 0.2)) || 1;
    const x = 15,
      y = height - 13;
    g.fillStyle = '#acc5d6';
    g.textAlign = 'left';
    g.font = '500 10px system-ui,sans-serif';
    g.shadowColor = '#031523';
    g.shadowBlur = 4;
    g.fillText(mm + ' mm', x, y - 10);
    line(
      g,
      [
        [x, y - 3],
        [x, y],
        [x + ppm * mm, y],
        [x + ppm * mm, y - 3],
      ],
      '#acc5d6',
    );
    g.shadowBlur = 0;
  }
  function measuring(g, p, w, h) {
    const { front, rear, out, length, thickness } = p.calipers;
    const a = p.project(...rear),
      b = p.project(...front),
      d = p.project(...out);
    const mid = (a[0] + b[0]) / 2,
      y0 = (a[1] + b[1]) / 2;
    line(g, [a, b], 'rgba(0,24,39,.75)', 4.5);
    line(g, [a, b], mint, 1.85);
    for (const v of [a, b, d]) dot(g, v, 3.8, '#0a2534');
    line(g, [b, d], '#152538', 4.5);
    line(g, [b, d], amber, 2.5);
    dot(g, a, 2.55, mint);
    dot(g, b, 2.2, mint);
    dot(g, d, 2.15, amber);
    if (mid > 0 && mid < w && y0 > 0 && y0 < h)
      label(g, length.toFixed(1) + ' mm', mid, clamp(y0 - 18, 16, h - 17), w, mint);
    if (d[0] > 0 && d[0] < w && d[1] > 0 && d[1] < h) {
      const y = clamp(d[1] - 46, 22, h - 20);
      const x = clamp(d[0] + 24, 45, w - 45);
      line(g, [d, [x, y]], '#0b2334', 3.3);
      line(g, [d, [x, y]], amber, 1.3);
      label(g, thickness.toFixed(2) + ' mm', x, y, w, amber);
    }
  }
  function jet(g, p, ms) {
    const t = ms / (duration * 1000),
      s = p.s,
      a = p.origin;
    const [dx, dy, dz] = s.size.map((x) => x * s.inner);
    const at = (f, r = 0, k = 0) =>
      p.project(
        a[0] + dx * (0.22 * f + 0.038 * Math.cos(k) * r),
        a[1] + dy * (0.28 * f + 0.13 * f * (1 - f) + 0.052 * Math.sin(k) * r),
        a[2] + (s.center[2] - 0.019 * dz - a[2]) * f,
      );
    const from = at(0),
      rad = clamp(dx * 0.014 * p.ppm, 2, 10);
    dot(g, from, rad * 1.38, 'rgba(65,28,33,.75)');
    dot(g, from, rad * 0.9, '#89f0ff');
    const head = clamp(t * 8, 0, 1),
      tail = clamp((t - 0.8) * 5, 0, 1);
    if (t <= 0 || t >= 1) return;
    g.save();
    g.globalAlpha = Math.min(1, 12 * t, 10 * (1 - t));
    const curve = Array.from({ length: 31 }, (_, i) => at(tail + ((head - tail) * i) / 30));
    g.shadowColor = '#0db7ff';
    g.shadowBlur = rad * 3;
    line(g, curve, 'rgba(13,121,202,.38)', rad * 3);
    g.shadowBlur = 0;
    line(g, curve, 'rgba(88,226,255,.78)', rad);
    for (let i = 0; i < 146; i++) {
      const f = (i * 0.61803398875 + ms * (0.0007 + (0.0004 * (i % 7)) / 7)) % 1;
      if (f < tail || f > head) continue;
      const r = (0.17 + f * 1.4) * (0.51 + 0.49 * Math.sin(i * 2.008));
      const alpha = (0.25 + 0.72 * (1 - f)) * (0.9 + 0.1 * Math.sin(i * 5));
      dot(
        g,
        at(f, r, i * 1.43 + t * 5),
        rad * (0.13 + (i % 4) * 0.079),
        i % 5 ? `rgba(194,255,255,${alpha})` : `rgba(30,148,255,${alpha})`,
      );
    }
    g.restore();
  }
  function pins(g, pr, w, h, t, items, o) {
    if (o.mode > 0 || w < 300 || h < 236) return;
    const c = pr.s.center;
    const targets = [
      [5, [-62, 1108, 12], t('오른쪽 신장', 'R kidney')],
      [4, [63, 1126, 5], t('왼쪽 신장', 'L kidney')],
      [43, U.distal(-33.76, 971.51, 11.31, pr.s, []), t('요관', 'Ureter')],
      [45, [c[0] + 0.19 * pr.s.size[0], c[1], c[2] + 0.37 * pr.s.size[2]], t('방광', 'Bladder')],
      [44, [-0.4, 818.82, 88.1], t('요도', 'Urethra')],
    ];
    if (o.vessels && h > 325) targets.splice(2, 0, [1, [6.58, 1042.46, 37.05], t('복부 대동맥', 'Aorta')]);
    for (const [id, q, text] of targets) {
      const [x, y] = pr.project(...q),
        right = x > w * 0.5;
      if (x < 24 || x > w - 24 || y < 15 || y > h - 18) continue;
      const color = o.selected === id ? mint : '#d0e4ec';
      const half = g.measureText(text).width * 0.5 + 8;
      const x2 = right ? w - half - 15 : half + 15;
      const y2 = Math.max(right ? 69 : h < 380 ? 94 : 119, y + (id === 44 ? -8 : right ? 10 : -10));
      if (
        items.some(
          ({ rect: [l, top, width] }) =>
            x2 + half > l - 6 && x2 - half < l + width + 6 && Math.abs(y2 - top - 10) < 26,
        )
      )
        continue;
      if (Math.abs(x - x2) < half + 8 || y2 < 12 || y2 > h - 15 || (!right && y2 > h - 46)) continue;
      line(
        g,
        [
          [x, y],
          [x + (right ? 1 : -1) * Math.min(28, Math.max(12, Math.abs(y2 - y))), y2],
          [x2, y2],
        ],
        'rgba(171,220,243,.63)',
        1,
      );
      dot(g, [x, y], 3.6, '#092436');
      dot(g, [x, y], 2.15, color);
      items.push({ id, rect: label(g, text, x2, y2, w, color) });
    }
  }
  function create(stage, canvas, t, signal, pick, jetClock) {
    const engine = S.UrinaryRenderer.create(stage, () => request(false));
    const pointers = new Map();
    let view,
      o,
      projection,
      labels = [],
      down,
      frame,
      finalDraw,
      jetFrame,
      ms = 0,
      disposed = false;
    const listen = (name, fn, options = {}) => stage.addEventListener(name, fn, { ...options, signal });
    function home() {
      const [yaw, pitch, zoom] = [
        [0.104, 0.045, 0.975],
        [0.14, 0.08, 0.963],
        [0, -0.035, 1.06],
        [-Math.PI / 2, 0, 1.06],
      ][o.mode];
      view = { yaw, pitch, zoom, x: 0, y: 0 };
    }
    function overlay() {
      if (!projection || disposed) return;
      const { width: w, height: h } = stage.getBoundingClientRect();
      const g = prepare(canvas, w, h),
        p = projection;
      labels = [];
      if (o.mode === 2) jet(g, p, ms);
      if (o.guides) {
        if (o.mode === 3) measuring(g, p, w, h);
        else pins(g, p, w, h, t, labels, o);
      }
      ruler(g, w, h, p.ppm);
    }
    function request(moving = false) {
      if (disposed || !o) return;
      finalDraw = !moving;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        projection = engine.draw(o, view, !finalDraw);
        if (!projection) return;
        overlay();
      });
    }
    function halt(reset = false) {
      cancelAnimationFrame(jetFrame);
      jetFrame = 0;
      if (reset) ms = 0;
      jetClock(ms, false);
    }
    function startJet() {
      if (jetFrame) {
        halt();
        return;
      }
      if (ms >= duration * 1000) ms = 0;
      const began = performance.now() - ms;
      const advance = (now) => {
        ms = clamp(now - began, 0, duration * 1000);
        overlay();
        if (ms >= duration * 1000) return halt();
        jetClock(ms, true);
        jetFrame = requestAnimationFrame(advance);
      };
      jetFrame = requestAnimationFrame(advance);
    }
    function draw(options, moving = false) {
      const change = options.mode !== o?.mode;
      o = { ...options };
      if (change) {
        halt(true);
        home();
      }
      request(moving);
    }
    function rotate(dx, dy) {
      view.yaw += dx * 0.009;
      const aim = o.mode === 3 ? -Math.PI / 2 : 0;
      if (o.mode >= 2) view.yaw = clamp(view.yaw, aim - 0.93, aim + 0.93);
      view.pitch = clamp(view.pitch + dy * 0.009, -1.18, 1.18);
    }
    function pan(dx, dy) {
      if (!projection) return;
      const size = [228, 128, 72, 72][o.mode];
      view.x = clamp(view.x + dx / projection.ppm, -size, size);
      view.y = clamp(view.y + dy / projection.ppm, -size, size);
    }
    function zoom(f, x = 0, y = 0) {
      const z = clamp(view.zoom * f, 0.64, 4.8),
        q = view.zoom / z - 1;
      pan(q * x, q * y);
      view.zoom = z;
    }
    function control(id) {
      if (id === 'home') home();
      else if (id === 'in' || id === 'out') zoom(id === 'in' ? 1.26 : 1 / 1.26);
      else if (id === 'jet') {
        startJet();
        return;
      } else return;
      request(false);
    }
    const separation = () => {
      const [a, b] = pointers.values();
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };
    listen('pointerdown', (e) => {
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down = pointers.size === 1 ? { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 } : null;
    });
    listen('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x,
        dy = e.clientY - prev.y;
      const d = pointers.size === 2 ? separation() : 0;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (d) {
        const [a, b] = pointers.values(),
          r = stage.getBoundingClientRect();
        zoom(separation() / d, (a.x + b.x - r.width) / 2 - r.left, (a.y + b.y - r.height) / 2 - r.top);
        pan(dx / 2, dy / 2);
      } else if (down) {
        if (Math.hypot(prev.x - down.x, prev.y - down.y) > 4) down.moved = true;
        if (!down.moved) return;
        if (down.pan) pan(dx, dy);
        else rotate(dx, dy);
      }
      request(true);
    });
    listen('pointerup', (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (down && !down.moved && !down.pan && projection && o.mode < 2) {
        const r = stage.getBoundingClientRect();
        const x = e.clientX - r.left,
          y = e.clientY - r.top;
        const found = labels.find(({ rect: [a, b, w, h] }) => x >= a && x <= a + w && y >= b && y <= b + h);
        pick(found?.id || projection.hit(x, y)?.id || 0);
      }
      down = null;
      request();
    });
    listen('lostpointercapture', (e) => {
      if (pointers.delete(e.pointerId)) {
        down = null;
        request();
      }
    });
    listen('contextmenu', (e) => e.preventDefault());
    listen('dblclick', () => control('home'));
    listen(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = stage.getBoundingClientRect();
        zoom(
          Math.exp(-clamp(e.deltaY, -130, 130) * 0.0017),
          e.clientX - r.left - r.width / 2,
          e.clientY - r.top - r.height / 2,
        );
        request(false);
      },
      { passive: false },
    );
    listen('keydown', (e) => {
      const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
      if (d) {
        if (e.shiftKey) pan(...d);
        else rotate(...d);
      } else if (['+', '=', '-', '0'].includes(e.key)) {
        control(e.key === '0' ? 'home' : e.key === '-' ? 'out' : 'in');
      } else return;
      e.preventDefault();
      e.stopPropagation();
      request();
    });
    const observer = new ResizeObserver(() => request());
    observer.observe(stage);
    return {
      control,
      draw,
      halt,
      dispose() {
        disposed = true;
        observer.disconnect();
        cancelAnimationFrame(frame);
        cancelAnimationFrame(jetFrame);
        engine.dispose();
      },
    };
  }
  S.WaterScene = Object.freeze({ duration, create });
})(globalThis);
