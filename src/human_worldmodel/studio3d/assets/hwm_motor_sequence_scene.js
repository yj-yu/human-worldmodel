/* The chart, focus pose and MRI surface share a clock. The MRI is
 * held at the latest nominal acquisition. Gaps are never interpolated. */
(function (S) {
  'use strict';
  const M = S.MotorSequence,
    A = S.MotorMaps,
    I = S.MotorInput,
    E = S.MotorEffector;
  const { palette } = S.MotorSequenceMarkup;
  const real = '#76e1d4',
    est = '#ffc483';
  function chart(canvas) {
    const bg = document.createElement('canvas');
    const ctx = canvas.getContext('2d'),
      g = bg.getContext('2d');
    let key, left, span, x, y;
    function paint(s) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (w < 10 || h < 10) return;
      const ratio = Math.max(1, Math.min(devicePixelRatio || 1, 2));
      const next = [w, h, ratio, s.rev, s.target].join('/');
      const read = (rows, i) => rows[i]?.[s.target];
      if (next !== key) {
        key = next;
        canvas.width = bg.width = Math.ceil(w * ratio);
        canvas.height = bg.height = Math.ceil(h * ratio);
        left = w < 420 ? 30 : 40;
        span = w - left - 12;
        x = (t) => left + (span * t) / M.end;
        const vals = s.a.flatMap((_, i) => [
          read(s.a, i),
          read(s.b, i),
          s.q1?.[i]?.[s.target - 4],
          s.q3?.[i]?.[s.target - 4],
        ]);
        const hi = Math.ceil(2 * Math.max(0.4, ...vals.filter(Number.isFinite).map(Math.abs))) / 2;
        const top = 22,
          base = h - 16,
          half = (base - top) * 0.5;
        y = (v) => top + half * (1 - v / hi);
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.font = '10px ui-monospace, monospace';
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillStyle = '#96b2c3';
        g.fillText('pp', left - 7, 8);
        for (const v of [-hi, 0, hi]) {
          const k = Math.round(y(v)) + 0.5;
          g.strokeStyle = v ? '#263e50' : '#456172';
          g.fillStyle = '#a9bdcb';
          g.fillText((v > 0 ? '+' : '') + v, left - 7, k);
          g.beginPath();
          g.moveTo(left, k);
          g.lineTo(x(M.end), k);
          g.stroke();
        }
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        for (let t = 0; t < M.end; t += w > 550 ? 300 : 600) {
          g.fillStyle = '#94adbd';
          g.fillText(t / 10 + 's', x(t), h);
          g.fillStyle = '#1c3445';
          g.fillRect(x(t), top, 1, base - top);
        }
        g.fillStyle = '#1c3345';
        g.fillRect(left, 3, span, 10);
        for (const [a, n, k] of s.blocks)
          if (k) {
            g.fillStyle = palette[k];
            g.fillRect(x(a), 3, Math.max(0.5, (n * span) / M.end - 0.8), 10);
            g.fillStyle = palette[k] + '0d';
            g.fillRect(x(a), 15, (n * span) / M.end, base - 15);
          }
        const path = (rows, column, color, ribbon) => {
          g.lineWidth = 1.8;
          g.strokeStyle = color;
          g.fillStyle = color + '26';
          g.lineJoin = 'round';
          g.lineCap = 'round';
          for (let i = 0; i < M.N; ) {
            if (rows[i]?.[column] == null) {
              i++;
              continue;
            }
            const first = i;
            g.beginPath();
            for (; i < M.N && rows[i]?.[column] != null; i++) g.lineTo(x(i * M.step), y(rows[i][column]));
            if (ribbon) {
              for (let j = i - 1; j >= first; j--) g.lineTo(x(j * M.step), y(ribbon[j][column]));
              g.closePath();
              g.fill();
            } else {
              if (i === first + 1) g.lineTo(x(first * M.step) + 0.5, y(rows[first][column]));
              g.stroke();
            }
          }
        };
        if (s.q1) path(s.q1, s.target - 4, real, s.q3);
        path(s.a, s.target, real);
        path(s.b, s.target, est);
        if (s.edit) {
          g.fillStyle = '#faad777a';
          s.counts.forEach((n, i) => {
            if (!n) g.fillRect(x(i * M.step), base - 3, span / M.N + 0.1, 3);
          });
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bg.width, bg.height);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#fbfeffb8';
      ctx.fillRect(x(s.tick) - 0.6, 0, 1.2, h - 14);
      for (const [rows, color] of [
        [s.a, real],
        [s.b, est],
      ]) {
        const v = read(rows, s.at);
        if (v == null) continue;
        ctx.beginPath();
        ctx.arc(x(s.at * M.step), y(v), 3.8, 0, Math.PI * 2);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = '#0b1621';
        ctx.fillStyle = color;
        ctx.fill();
        ctx.stroke();
      }
    }
    return { paint, tick: (u) => (span ? Math.round(((u - left) * M.end) / span) : 0) };
  }

  function create(root, s, signal, { t, onFrame, region, scrub }) {
    const by = (id) => root.querySelector('#msq-' + id);
    const plot = chart(by('plot')),
      ctx = by('brain').getContext('2d');
    const part = E.create(by('part')),
      scene = S.MotorRender.scene(S.MotorTimeRender.project);
    const lens = { primary: 3 },
      view = {
        primary: 3,
        mode: 'predicted',
        at: 0,
        background: 'reference',
        point: A.ijk(A.g.tasks[0].peak),
        highlight: false,
      };
    let body,
      bodySize,
      stopMesh,
      maps,
      coarse,
      full,
      partCode = 0,
      raf = 0,
      fast = false,
      settled,
      failed = false,
      brainKey;
    function human() {
      const node = by('whole'),
        size = node.clientWidth + '/' + node.clientHeight;
      if (!node.clientWidth || !node.clientHeight || bodySize === size) return;
      body ??= S.Body.create(node, { pixels: 151000, software: true });
      const f = body.draw({ ...S.Body.initialView(), yaw: 0, zoom: 1.03 }, { levels: S.Body.presets.state });
      if (!f) return;
      bodySize = size;
      for (let i = 0; i < 5; i++) {
        const p =
          i === 4
            ? [0, 1.542, 0.087]
            : body.find(['FJ3246', 'FJ3354', 'FJ3247', 'FJ3355'][i])?.bounds?.center;
        if (!p) continue;
        const [x, y] = f.project(p);
        const b = root.querySelector('[data-sq="body' + (i + 1) + '"]');
        b.style.left = x + 'px';
        b.style.top = y + node.offsetTop + 'px';
        b.hidden = false;
      }
    }
    function paint() {
      raf = 0;
      if (signal.aborted || !s.a) return;
      plot.paint(s);
      if (s.side !== partCode) {
        if (!partCode || E.family(partCode) !== E.family(s.side)) E.reset(lens, s.side);
        partCode = s.side;
      }
      const cycle = s.side === s.move.code ? s.move.phase : 0;
      part.draw(lens, partCode, cycle, s.layer, fast || s.playing);
      human();
      if (!maps) return;
      const shape = (fast && coarse) || full || coarse;
      view.fieldKey = [s.rev, s.at, s.source].join(':');
      const key = [
        view.fieldKey,
        view.yaw,
        view.pitch,
        view.zoom,
        view.panX,
        view.panY,
        view.highlight && view.point,
        shape?.step,
        fast,
        ctx.canvas.clientWidth,
        ctx.canvas.clientHeight,
      ].join('/');
      if (key !== brainKey && ctx.canvas.clientWidth && ctx.canvas.clientHeight) {
        view.output = [s.field || Array(7).fill(null)];
        scene.paint(ctx, maps, view, shape, fast);
        brainKey = key;
      }
      root.dataset.ready = failed ? 'error' : String(Boolean(shape));
      root.dataset.quality = shape?.step === 1 ? 'full' : shape ? 'preview' : 'points';
      root.dataset.faces = String(shape?.triangles || 0);
      by('loading').hidden = !!shape && !failed;
      onFrame();
    }
    function schedule(quick = false) {
      if (signal.aborted) return;
      clearTimeout(settled);
      fast = quick;
      if (quick) settled = setTimeout(() => schedule(), 160);
      if (!raf) raf = requestAnimationFrame(paint);
    }
    function orbit() {
      I.camera(view);
      Object.assign(view, { pitch: 1.02, yaw: 0.17, zoom: 0.91, highlight: false });
      schedule();
    }
    function home() {
      E.reset(lens, s.side);
      schedule();
    }
    function select(j) {
      view.highlight = true;
      view.point = A.ijk(A.g.tasks[j].peak);
      schedule();
    }
    function probe(i, u, v) {
      if (!maps || !s.field) return;
      const p = scene.pick(u, v, view);
      if (!p) return;
      const j = maps.byId.get(A.index(p));
      if (j === undefined) return;
      view.point = p;
      view.highlight = true;
      region(maps.site[j].group);
      schedule();
    }
    function locate(i, u, v) {
      const picked = part.pick(s.side, u, v);
      const label = picked?.name
        ?.replace(/\b(?:left|right)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (label) by('pick').textContent = label;
    }
    const step = (_, n) => scrub(s.tick + M.step * n);
    I.attach(ctx.canvas, 3, view, signal, { step, locate: probe, schedule, swap: orbit, reset: orbit });
    I.attach(by('pose'), 3, lens, signal, { step, locate, schedule, swap: home, reset: home });
    const graph = by('plot');
    function seek(e) {
      scrub(plot.tick(e.clientX - graph.getBoundingClientRect().left));
    }
    graph.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button) return;
        graph.setPointerCapture(e.pointerId);
        seek(e);
      },
      { signal },
    );
    graph.addEventListener(
      'pointermove',
      (e) => {
        if (graph.hasPointerCapture(e.pointerId)) seek(e);
      },
      { signal },
    );
    const sizes = new ResizeObserver(() => schedule());
    for (const el of [ctx.canvas, graph, by('whole'), by('pose')]) sizes.observe(el);
    function error() {
      if (signal.aborted) return;
      failed = true;
      root.dataset.ready = 'error';
      by('loading').hidden = false;
      by('loading').textContent = t('3D 자료를 열지 못했습니다.', 'Cannot open 3D data.');
    }
    orbit();
    Promise.all([A.load(), S.NeuroMRI.load()])
      .then(([d, t1]) => {
        if (signal.aborted) return;
        maps = S.MotorTime.unpack(d, []);
        schedule();
        stopMesh = A.contour(
          t1,
          (shape) => {
            if (shape.step === 1) full = shape;
            else coarse = shape;
            schedule();
          },
          error,
          true,
        );
      })
      .catch(error);
    return {
      schedule,
      home,
      orbit,
      select,
      clearSelection() {
        view.highlight = false;
      },
      error,
      dispose() {
        sizes.disconnect();
        cancelAnimationFrame(raf);
        clearTimeout(settled);
        stopMesh?.();
        part.dispose();
        body?.dispose();
      },
    };
  }
  S.MotorSequenceScene = Object.freeze({ create, real, est });
})(globalThis.HWMStudio);
