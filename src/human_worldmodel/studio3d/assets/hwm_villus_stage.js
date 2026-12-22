/* Microscopic view over the shared body clock. The only signal is the
 * whole-intestine rate. Motion is an optional direction cue in screen space. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    R = S.TissueRenderer,
    G = S.VillusGeometry,
    { clamp } = S.Math;
  const ui = [
    ['cut', '절개', 'Section'],
    ['skin', '표면', 'Surface'],
    ['plexus', '혈관', 'Plexus'],
    ['pit', '음와', 'Crypt'],
  ];
  const layers = [
    ['wall', '#ffbb8e', '상피', 'Wall'],
    ['blood', '#ff8271', '혈관', 'Blood'],
    ['lymph', '#c5ef8f', '중심림프관', 'Lacteal'],
    ['crypt', '#f4adbb', '음와', 'Crypts'],
    ['field', '#8dabc0', '주변', 'Field'],
  ];
  const names = {
    20: ['장 상피 표면', 'Epithelial surface'],
    21: ['상피 단면', 'Epithelial section'],
    22: ['상피세포 핵', 'Epithelial nucleus'],
    23: ['점막 고유판', 'Lamina propria'],
    24: ['음와 내강 쪽', 'Crypt lumen side'],
    25: ['모세혈관', 'Capillaries'],
    26: ['세동맥', 'Arteriole'],
    27: ['세정맥', 'Venule'],
    28: ['중심림프관', 'Central lacteal'],
    30: ['주변 융모', 'Adjacent villi'],
    31: ['음와 주변 조직', 'Pericryptal tissue'],
  };
  const button = (id, title, inside = '') =>
    `<button data-vi="${id}" type="button" aria-label="${title}" title="${title}">${inside || title}</button>`;
  function markup(t) {
    const tool = (id, ko, en, key) => button(id, t(ko, en), icon(key, 16));
    return `<div class="vi-toolbar">
     <div class="vi-strip">${ui.map(([id, ko, en]) => button(id, t(ko, en))).join('')}</div>
     <div class="vi-strip vi-tools">
      ${tool('flow', '흡수 방향 표시', 'Show uptake direction', 'pulse')}
      ${tool('pan', '이동 모드', 'Pan mode', 'hand')}
      ${tool('out', '축소', 'Zoom out', 'remove')}
      ${tool('in', '확대', 'Zoom in', 'add')}
      ${tool('home', '시점 초기화', 'Reset view', 'focus')}
     </div></div>
   <div id="vi-space">
     <canvas id="vi-mesh" tabindex="0" role="group" aria-label="${t('융모 3D · 화살표로 회전, Shift와 함께 이동, +와 −로 확대와 축소', '3D villus · arrow keys orbit, Shift pans, + and − zoom')}"></canvas>
     <canvas id="vi-glow" aria-hidden="true"></canvas>
     <svg id="vi-notes" aria-hidden="true"></svg>
     ${button('labels', t('구조 이름 표시', 'Label visible tissue'), icon('tag', 14) + '<span id="vi-selection" role="status"></span>')}<span id="vi-factor"></span>
     <div id="vi-scale"></div>
     <div id="vi-live"></div>
   </div>
   <div class="vi-layers">
    <div>${layers.map(([id, color, ko, en]) => button(id, t(ko, en), `<i style="--tone:${color}"></i>${t(ko, en)}`)).join('')}</div>
    <label>${t('절개각', 'Cut')} <input id="vi-cut" type="range" min="0" max="250" step="5" value="145"><output for="vi-cut" id="vi-angle">145°</output></label>
   </div>`;
  }
  function create(host, t) {
    const get = (id) => host.querySelector('#vi-' + id);
    const press = (key, on) => host.querySelector('[data-vi="' + key + '"]').setAttribute('aria-pressed', on);
    const ctl = new AbortController();
    const on = (x, k, f, opts = {}) => x.addEventListener(k, f, { ...opts, signal: ctl.signal });
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let canvas = get('mesh'),
      engine,
      projection,
      pan = false,
      disposed = false,
      visible = true;
    const overlay = get('glow'),
      ctx = overlay.getContext('2d');
    const config = { height: 450, depth: 130, angle: 145 };
    const v = {
      yaw: -0.14,
      pitch: 0.135,
      zoom: 1,
      dx: 0,
      dy: 0,
      section: 320,
      opening: 320,
      phase: -1,
      selected: -1,
      signal: [0, 0, 0],
      hidden: [],
    };
    let scene = null,
      mode = 'cut',
      motion = !media.matches,
      rate = 0,
      stamp = '',
      busy = false;
    let settle = 0,
      frame = 0,
      particles = 0,
      change = 0,
      relight = 0;
    const magnification = () => {
      get('factor').textContent = v.zoom.toFixed(1) + '×';
    };
    const picked = () => {
      get('selection').textContent = t(
        ...(names[v.selected] || ['십이지장 융모 · 모식도', 'Duodenal villus · schematic']),
      );
    };
    const enabled = (key) => !v.hidden.includes(key);
    const orbit = S.TissueOrbit.create(host, on, () => ({ v, canvas, pan, projection, engine }), {
      queue,
      home: () => focus('home'),
      magnification,
      picked,
    });
    function toolbar() {
      for (const [key] of ui) press(key, mode === key);
      for (const [key] of layers) press(key, enabled(key));
      for (const [key, val] of [
        ['pan', pan],
        ['flow', motion],
      ])
        press(key, val);
      canvas.classList.toggle('vi-pan', pan);
      get('cut').value = config.angle;
      get('cut').disabled = !enabled('wall');
      get('angle').textContent = config.angle + '°';
      magnification();
      picked();
    }
    function focus(key) {
      if (key !== 'home') {
        mode = key;
        config.angle = key === 'skin' ? 0 : 145;
        v.hidden = key === 'plexus' ? ['wall', 'field', 'crypt', 'lymph'] : key === 'pit' ? ['field'] : [];
      }
      const d = config.depth,
        h = config.height;
      const poses = {
        plexus: { zoom: 1.12, pitch: 0.08 },
        skin: { pitch: 0.34, yaw: 0.56 },
        pit: { yaw: 0.07, pitch: 0.11, zoom: 2.55, dx: -69, dy: h * 0.25 + (d - 130) * 0.03, selected: 24 },
      };
      Object.assign(v, { yaw: -0.14, pitch: 0.135, zoom: 1, dx: 0, dy: 0, selected: -1 }, poses[key] || {});
      pan = false;
      toolbar();
      queue();
    }
    function resetGeometry() {
      const next = [config.height, config.depth, config.angle].join('/');
      if (next === stamp) return;
      const updated = G.build(config);
      if (scene) for (const mesh of scene.meshes) engine.release(mesh);
      stamp = next;
      scene = updated;
      v.extent = scene.extent;
      canvas.dataset.geometry = stamp;
      canvas.dataset.triangles = scene.meshes.reduce((n, m) => n + m.indices.length / 3, 0);
    }
    // Direction glyphs are projected onto a separate transparent canvas.
    // Keep the lit surfaces cached during playback. Never put a glyph on
    // the back of the specimen, an empty field or a hidden blood network.
    function flow(time) {
      particles = 0;
      const w = overlay.width,
        h = overlay.height;
      ctx.clearRect(0, 0, w, h);
      if (
        disposed ||
        document.hidden ||
        !visible ||
        !projection ||
        !motion ||
        !rate ||
        !enabled('blood') ||
        !enabled('wall') ||
        busy
      )
        return;
      const unit = projection.unit * G.drawScale,
        rad = clamp(unit * 2.45, 1.65, 5.5);
      const light = rate / (0.27 + rate);
      const ca = Math.cos(v.yaw),
        sa = Math.sin(v.yaw);
      let drawn = 0;
      for (const [i, c] of scene.channels.entries()) {
        if (!c.inWall || ca * Math.cos(c.a) - sa * Math.sin(c.a) < -0.31) continue;
        const [x0, y0] = projection.point(c.entry),
          [x1, y1] = projection.point(c.end);
        const dx = x1 - x0,
          dy = y0 - y1;
        if (Math.hypot(dx, dy) < rad * 4) continue;
        const a = (time / 2150 + i * 0.61803) % 1,
          x = x0 + dx * a,
          y = h - y0 + dy * a;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        drawn++;
        const opacity = Math.sin(a * Math.PI) * (0.27 + 0.73 * light);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 4.6);
        g.addColorStop(0, 'rgba(255,255,206,.98)');
        g.addColorStop(0.21, 'rgba(255,235,131,.93)');
        g.addColorStop(0.44, 'rgba(255,193,67,.36)');
        g.addColorStop(1, 'rgba(255,188,52,0)');
        ctx.globalAlpha = opacity;
        ctx.strokeStyle = '#ffdf88';
        ctx.lineWidth = rad * 0.54;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dx * 0.12, y - dy * 0.12);
        ctx.stroke();
        ctx.fillStyle = g;
        ctx.fillRect(x - rad * 5, y - rad * 5, rad * 10, rad * 10);
      }
      ctx.globalAlpha = 1;
      if (drawn) particles = requestAnimationFrame(flow);
    }
    let autoLabels = true,
      labels = true,
      lastLabels = '';
    function annotate(width, height) {
      const small = width < 565;
      const allowed = autoLabels ? !small : labels;
      press('labels', allowed);
      const layer = get('notes');
      if (!allowed || busy) {
        layer.replaceChildren();
        lastLabels = '';
        return;
      }
      const key = [
        stamp,
        width,
        height,
        projection.width,
        projection.height,
        v.yaw,
        v.pitch,
        v.zoom,
        v.dx,
        v.dy,
        ...v.hidden,
      ].join('|');
      if (lastLabels === key) return;
      lastLabels = key;
      const box = small ? 76 : 112,
        targets = [];
      function add(id, ko, en, x, y, left, color) {
        targets[id] = { id, name: t(ko, en), x: width * x, y: height * y, left, color, best: Infinity };
      }
      add(25, '모세혈관', small ? 'Capillary' : 'Capillaries', 0.43, 0.24, true, '#ff9b90');
      add(20, '상피', 'Epithelium', 0.57, 0.19, false, '#ffce97');
      add(28, '중심림프관', small ? 'Lacteal' : 'Central lacteal', 0.53, 0.51, false, '#d2ef90');
      add(24, '음와', 'Crypt', 0.34, 0.78, true, '#f5add0');
      if (!small) {
        add(26, '세동맥', 'Arteriole', 0.44, 0.56, true, '#ff8873');
        add(27, '세정맥', 'Venule', 0.57, 0.81, false, '#84c8ff');
      }
      const { width: w, height: h } = projection;
      const map = engine.visible();
      // Use the closest visible interior pixel for each target. Read one ID
      // image per settled camera, even when animating the uptake cues.
      for (let row = 2; row < h - 2; row += 2) {
        const y = height - ((row + 0.5) * height) / h;
        for (let col = 2; col < w - 2; col += 2) {
          const i = row * w + col,
            id = map[i],
            target = targets[id];
          if (!target || map[i - 1] !== id || map[i + 1] !== id || map[i + w] !== id || map[i - w] !== id)
            continue;
          const x = ((col + 0.5) * width) / w;
          if (x < box + 18 || x > width - box - 18) continue;
          const d = (x - target.x) ** 2 + (y - target.y) ** 2;
          if (d < target.best) {
            target.best = d;
            target.p = [x, y];
          }
        }
      }
      let html = '';
      for (const target of targets) {
        if (!target?.p || target.best > (height * 0.238) ** 2) continue;
        const [x, y] = target.p,
          left = target.left,
          dy = target.y;
        const x0 = left ? 10 : width - box - 10,
          x1 = left ? x0 + box : x0;
        const corner = x1 + 0.38 * (x - x1);
        const c = target.color;
        html += `<g data-label="${target.id}">
        <path d="M${x1} ${dy}H${corner}L${x} ${y}" stroke="${c}" stroke-width="1" opacity=".82" fill="none"/>
        <circle cx="${x}" cy="${y}" r="3.25" fill="${c}" stroke="#0b1c29" stroke-width="1.25"/>
        <rect x="${x0}" y="${dy - 13}" width="${box}" height="26" rx="6" fill="#091b29" fill-opacity=".9" stroke="#375260"/>
        <text x="${x0 + box / 2}" y="${dy + 4}" fill="${c}" text-anchor="middle" font-size="${small ? 10.4 : 12}">${target.name}</text>
       </g>`;
      }
      layer.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      layer.innerHTML = html;
    }
    function paint(time) {
      frame = 0;
      if (disposed || document.hidden || !visible) return;
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      resetGeometry();
      const budget = engine.accelerated ? (busy ? 252000 : 1320000) : busy ? 114000 : 365000;
      const density = Math.min(
        busy || !engine.accelerated ? 1 : Math.min(2, Math.max(1.65, devicePixelRatio)),
        Math.sqrt(budget / (width * height)),
      );
      const w = Math.max(2, Math.round(width * density)),
        h = Math.max(2, Math.round(height * density));
      projection = engine.render(v, w, h, scene.meshes, stamp);
      annotate(width, height);
      const scale = (width / w) * projection.unit * G.drawScale;
      const len = [200, 100, 50, 20, 10, 5, 2, 1].find((d) => d * scale < Math.min(width * 0.24, 96)) || 1;
      get('scale').style.width = len * scale + 'px';
      get('scale').textContent = len + ' µm';
      if (overlay.width !== w) overlay.width = w;
      if (overlay.height !== h) overlay.height = h;
      cancelAnimationFrame(particles);
      flow(time);
      canvas.dataset.backend = engine.accelerated ? 'WebGL2' : 'Canvas';
    }
    function queue(quick = false) {
      if (disposed) return;
      if (quick) {
        busy = true;
        clearTimeout(settle);
        settle = setTimeout(() => {
          busy = false;
          queue();
        }, 152);
      }
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function rebuild(next) {
      Object.assign(config, next);
      clearTimeout(change);
      // Geometry changes only after dragging settles. The new dimensions
      // never feed the systemic solver.
      change = setTimeout(() => queue(), 88);
      toolbar();
    }
    on(get('cut'), 'input', (e) => {
      const angle = e.target.valueAsNumber;
      mode = angle ? 'cut' : 'skin';
      rebuild({ angle });
    });
    on(host, 'click', (e) => {
      const key = e.target.closest('[data-vi]')?.dataset.vi;
      if (!key) return;
      if (key === 'home' || ui.some(([id]) => key === id)) return focus(key);
      if (key === 'labels') {
        labels = autoLabels ? canvas.clientWidth < 565 : !labels;
        autoLabels = false;
      } else if (key === 'in' || key === 'out') orbit.zoom(key === 'in' ? 1.3 : 1 / 1.3);
      else if (key === 'flow') motion = !motion;
      else if (key === 'pan') pan = !pan;
      else if (layers.some(([k]) => k === key)) {
        if (enabled(key) && v.hidden.length === layers.length - 1) return;
        v.hidden = enabled(key) ? [...v.hidden, key] : v.hidden.filter((k) => k !== key);
        v.selected = -1;
        mode = '';
      }
      toolbar();
      queue();
    });
    on(media, 'change', () => {
      if (media.matches) motion = false;
      toolbar();
      queue();
    });
    on(document, 'visibilitychange', () => queue());
    function software() {
      if (disposed) return;
      const replacement = canvas.cloneNode(false);
      canvas.replaceWith(replacement);
      canvas = replacement;
      engine = R.create(canvas, true, S.VillusMaterial);
      orbit.clear();
      queue();
    }
    try {
      engine = R.create(canvas, false, S.VillusMaterial);
      if (engine.accelerated) on(canvas, 'webglcontextlost', software);
    } catch {
      software();
    }
    const observer = new ResizeObserver(() => queue());
    observer.observe(get('space'));
    const visibility = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      queue();
    });
    visibility.observe(get('space'));
    toolbar();
    queue();
    return {
      update(value, arm, quick) {
        const old = v.signal[0];
        rate = value;
        v.signal[0] = value / (0.27 + value);
        const tag = get('live');
        tag.textContent = arm + '  ·  ' + value.toFixed(3) + ' g/min';
        tag.dataset.arm = arm;
        tag.title = t('소장 전체의 모의 흡수 속도', 'Modeled whole-intestine uptake');
        if (Math.abs(old - v.signal[0]) > 0.0001 || (old === 0) !== (value === 0)) {
          clearTimeout(relight);
          if (quick) relight = setTimeout(() => queue(), 210);
          else queue();
          if (quick && projection) {
            cancelAnimationFrame(particles);
            flow(performance.now());
          }
        }
      },
      dimensions: (height, depth) => rebuild({ height, depth }),
      dispose() {
        disposed = true;
        ctl.abort();
        observer.disconnect();
        visibility.disconnect();
        cancelAnimationFrame(frame);
        cancelAnimationFrame(particles);
        clearTimeout(settle);
        clearTimeout(change);
        clearTimeout(relight);
        engine.dispose();
        scene = null;
      },
    };
  }
  S.VillusStage = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
