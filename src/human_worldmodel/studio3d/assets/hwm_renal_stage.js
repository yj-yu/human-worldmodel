/* Orbit and selection are local to this window. No interaction rewrites
 * a body measurement. Explanatory labels use whole-kidney quantities. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    R = S.RenalRenderer,
    { clamp } = S.Math;
  const anatomy = [
    ['들세동맥', 'Afferent arteriole'],
    ['유입 팽대부', 'Afferent chamber'],
    ['유입 분지', 'Conduit vessel'],
    ['여과 모세혈관', 'Filtration capillary'],
    ['첫 유출 분지', 'First efferent branch'],
    ['유출 팽대부', 'Efferent chamber'],
    ['날세동맥', 'Efferent arteriole'],
    ['족세포', 'Podocyte'],
    ['족세포 돌기', 'Major podocyte process'],
    ['보먼주머니', 'Bowman’s capsule'],
    ['근위세뇨관', 'Proximal tubule'],
    ['세뇨관 내강', 'Tubular lumen'],
    ['정맥', 'Vein'],
    ['신장', 'Kidney'],
    ['요관', 'Ureter'],
    ['동맥', 'Artery'],
    ['방광', 'Bladder'],
    ['요도', 'Urethra'],
    ['세뇨관 단면', 'Tubule section'],
  ];
  const surfaces = [
    [
      ['blood', '#fc7b71', '혈관', 'Blood'],
      ['cells', '#f3da96', '족세포', 'Podocytes'],
      ['shell', '#76c2dd', '주머니·세뇨관', 'Capsule & tubule'],
    ],
    [
      ['vessels', '#ff8b84', '혈관', 'Vessels'],
      ['kidneys', '#ec9e88', '신장', 'Kidneys'],
      ['ureters', '#f8c572', '요관', 'Ureters'],
      ['reservoir', '#6fddcf', '방광·요도', 'Bladder & outlet'],
    ],
  ];
  const button = (k, content, aria = '') =>
    `<button type="button" data-rv="${k}" ${aria ? 'aria-label="' + aria + '" title="' + aria + '"' : ''}>${content}</button>`;
  function markup(t) {
    const tool = (k, icon, ko, en) => button(k, V.icon(icon, 16), t(ko, en));
    const hint = t(
      '드래그 또는 방향키로 회전 · Shift로 이동 · +와 −로 확대와 축소 · Home으로 복원 · 구조를 눌러 선택',
      'Drag or use arrows to orbit. Shift to pan, + and − to zoom, Home to reset. Pick a structure.',
    );
    return `<div class="rv-tools"><div class="rv-cluster">
   ${button('tuft', t('사구체', 'Glomerulus'))}${button('tract', t('요로', 'Urinary tract'))}
   </div>
   <div class="rv-actions">
    ${tool('pulse', 'pulse', '흐름 방향 애니메이션', 'Animate flow direction')}
    ${tool('pan', 'hand', '이동 모드', 'Pan mode')}
    ${tool('less', 'remove', '축소', 'Zoom out')}${tool('more', 'add', '확대', 'Zoom in')}
    ${tool('reset', 'reset', '시점과 단면 복원', 'Reset view and slice')}
   </div></div>
  <div class="rv-space" id="rv-space">
   <canvas id="rv-mesh" tabindex="0" role="img" aria-label="${hint}" title="${hint}"></canvas>
   <svg id="rv-leaders" style="display:none" aria-hidden="true"></svg>
   <div class="rv-mark"><span id="rv-tag"></span><b id="rv-pick" aria-live="polite"></b></div>
   <div id="rv-scale"></div><span id="rv-factor"></span>
  </div>
  <div id="rv-layers"></div>
  <div id="rv-controls"><label><span>${t('앞면 제거', 'Cut depth')}</span><input id="rv-slice" type="range" min="0" max="100" step="1" value="0"><output id="rv-depth" for="rv-slice"></output></label>
   <label><span>${t('주머니 열기', 'Open capsule')}</span><input id="rv-window" type="range" min="0" max="100" step="1"><output id="rv-open" for="rv-window"></output></label>
   <span hidden id="rv-volume"></span></div>
   <div id="rv-hint"></div>`;
  }
  function create(host, t) {
    const get = (k) => host.querySelector('#rv-' + k),
      cmd = (k) => host.querySelector('[data-rv="' + k + '"]');
    const abort = new AbortController();
    const on = (obj, key, fn, opts = {}) => obj.addEventListener(key, fn, { ...opts, signal: abort.signal });
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const poses = [R.origin(), R.origin(true)];
    let v = poses[0],
      canvas = get('mesh'),
      engine,
      projection,
      state,
      pan = false,
      visible = true;
    let raf = 0,
      final = 0,
      motion = !media.matches,
      last = 0,
      phase = 0,
      active = false,
      disposed = false;
    const label = (key, b) => cmd(key).setAttribute('aria-pressed', String(b));
    const where = () =>
      t(
        ...(anatomy[v.selected] ||
          (v.tract ? ['양쪽 신장과 방광', 'Both kidneys and bladder'] : ['모세혈관 그물', 'Capillary tuft'])),
      );
    const movements = new Map();
    const settings = () => surfaces[+v.tract];
    // The factor is camera state. A focus change can come from the
    // keyboard while the canvas is outside the observed scrollport.
    function magnification() {
      get('factor').textContent = v.zoom.toFixed(1) + '×';
    }
    function toolbar() {
      magnification();
      for (const [k, x] of [
        ['pulse', motion],
        ['pan', pan],
        ['tuft', !v.tract],
        ['tract', v.tract],
      ])
        label(k, x);
      canvas.classList.toggle('rv-pan', pan);
      const l = get('layers');
      if (l.dataset.view !== String(v.tract)) {
        const choices = v.tract
          ? [
              ['kidney', '신장 확대', 'Kidneys'],
              ['bladder', '방광 확대', 'Bladder'],
            ]
          : [
              ['pole', '혈관극', 'Vascular pole'],
              ['cell', '족세포', 'Podocyte'],
              ['neck', '세뇨관', 'Tubule'],
            ];
        const name = t('확대 위치', 'Focus');
        l.innerHTML =
          settings()
            .map(([k, c, ko, en]) => button(k, '<i style="background:' + c + '"></i>' + t(ko, en)))
            .join('') +
          `<select id="rv-focus" aria-label="${name}"><option value="" disabled>${name}</option><option value="default">${t('전체', 'Overview')}</option>${choices.map(([id, ko, en]) => `<option value="${id}">${t(ko, en)}</option>`).join('')}</select>`;
        get('focus').value = '';
        l.dataset.view = String(v.tract);
      }
      for (const [key] of settings()) {
        const on = !v.hidden.includes(key);
        label(key, on);
        cmd(key).disabled = on && v.hidden.length === settings().length - 1;
      }
      get('window').parentElement.hidden = v.tract;
      get('volume').hidden = !v.tract;
      get('slice').value = v.slice || 0;
      get('depth').textContent = (v.slice || 0) + '%';
      get('window').value = (124 - v.opening) / 2.5;
      get('open').textContent = get('window').value + '%';
      get('tag').textContent = v.tract
        ? t('전신 좌표 · mm', 'Both kidneys · mm')
        : t('합성 모형 · µm', 'Illustration · µm');
      get('pick').textContent = where();
      get('hint').textContent = v.tract
        ? t(
            '방광의 청록색은 선택한 검체 중 방광에 모인 부피 비율입니다. 흐름은 방향만 나타냅니다.',
            'Bladder tint shows the fraction of the target volume already there. Motion indicates direction only.',
          )
        : t(
            '구조를 누르면 이름이 보입니다. 한 사구체의 예시이며 빛은 흐름 방향만 나타냅니다.',
            'Pick a structure to identify it. One illustrative glomerulus. Highlights show flow direction only.',
          );
    }
    let lastLabels = '';
    // The bilateral numbers refer to both organs. Canonical landmarks
    // move with the atlas and serve as leaders, never as measurement sites.
    function annotate(width, height, here) {
      const svg = get('leaders');
      const canLabel = v.tract && !v.slice && v.zoom < 1.32 && width >= 302 && height >= 220;
      svg.style.display = canLabel ? 'block' : 'none';
      if (!canLabel) {
        if (svg.childElementCount) svg.replaceChildren();
        lastLabels = '';
        return;
      }
      const tx = (p) => {
        const [x, y] = projection.point(p);
        return [(x * width) / projection.width, height * (1 - y / projection.height)];
      };
      const small = width < 505;
      const left = small ? 10 : 25;
      const box = small ? 86 : 117;
      const modelWidth = (projection.unit * width) / projection.width;
      const gap = Math.max(14, Math.min(49, width * 0.07));
      let html = '';
      const callout = (layer, xy, dir, baseY, color, line, number) => {
        if (v.hidden.includes(layer)) return;
        const cx = dir < 0 ? left : width - left - box,
          cy = baseY * height;
        const start = dir < 0 ? cx + box : cx;
        const candidates = xy.map(tx).filter(([x, y]) => x > 4 && x < width - 4 && y > 4 && y < height - 4);
        if (!candidates.length) return;
        const joints = candidates
          .map(
            ([x, y]) =>
              `<path d="M${start} ${cy} H${start - dir * gap * 0.55} L${x} ${y}" stroke="${color}" stroke-opacity=".66" stroke-width=".95" fill="none"/><circle cx="${x}" cy="${y}" r="2.7" fill="${color}" stroke="#0f2231"/>`,
          )
          .join('');
        html += `${joints}<g transform="translate(${cx},${cy})"><rect width="${box}" height="45" y="-23" rx="6" fill="#071620" fill-opacity=".84" stroke="#284252"/>
  <text x="9" y="-6" fill="${color}" font-size="${small ? 10 : 11.5}">${line}</text>
  <text x="9" y="12" fill="#f8fdff" font-size="${small ? 11.5 : 13.5}" font-weight="600">${number}</text></g>`;
      };
      if (modelWidth * 92 + box + left < width * 0.56) {
        const mass = here.t ? here.source.mg.toFixed(3) : '—';
        callout(
          'kidneys',
          [
            [-53, 93, 2],
            [58, 108, -9],
          ],
          1,
          0.24,
          '#feb194',
          t('양쪽 신장 · 배설', 'Both · excreted'),
          mass + ' mg',
        );
        callout(
          'ureters',
          [
            [31, -9, 28],
            [-35, -13, 27],
          ],
          -1,
          0.54,
          '#ffca79',
          t('이동하는 소변', 'In transit'),
          here.moving.ml.toFixed(2) + ' mL',
        );
        callout(
          'reservoir',
          [[4, -110, -7]],
          1,
          0.79,
          '#82e9d9',
          t('방광 전체', 'In bladder'),
          here.stock.ml.toFixed(1) + ' mL',
        );
      }
      if (html !== lastLabels) {
        svg.innerHTML = html;
        lastLabels = html;
      }
    }
    function paint(time) {
      raf = 0;
      if (!visible || disposed || !state || document.hidden) return;
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(
        engine.accelerated ? (active ? 1 : Math.max(1.5, Math.min(2, devicePixelRatio))) : 1,
        Math.sqrt(
          (engine.accelerated ? (active ? 245000 : 1120000) : active ? 105000 : 342000) / (width * height),
        ),
      );
      const w = Math.max(2, Math.round(width * ratio)),
        h = Math.max(2, Math.round(height * ratio));
      const { here, trace } = state;
      v.ml = here.stock.ml;
      const fraction = (x, n) => (n ? clamp(x / n, 0, 1) : 0);
      v.signal = [
        fraction(here.inBladder.ml, trace.sample.ml),
        fraction(here.enRoute.ml, here.moving.ml),
        fraction(here.delta.ml, here.source.ml),
      ];
      if (motion && last) phase = (phase + Math.min(120, time - last) / 4600) % 1;
      last = time;
      v.phase = motion ? phase : -1;
      projection = engine.render(v, w, h);
      annotate(width, height, here);
      const per = (projection.unit * width) / w;
      const len = [100, 50, 20, 10, 5, 2, 1].find((x) => per * x < Math.min(width * 0.23, 99)) || 1;
      get('scale').style.width = len * per + 'px';
      get('scale').textContent = len + (v.tract ? ' mm' : ' µm');
      if (motion) {
        alarm = setTimeout(() => queue(), engine.accelerated ? 39 : 73);
      }
    }
    let alarm = 0;
    function queue(quick = false) {
      if (disposed) return;
      clearTimeout(alarm);
      if (quick) {
        active = true;
        clearTimeout(final);
        final = setTimeout(() => {
          active = false;
          queue();
        }, 130);
      }
      if (!raf) raf = requestAnimationFrame(paint);
    }
    function jump(choice) {
      const pose = R.origin(v.tract);
      const style = {
        pole: {
          yaw: 0.32,
          pitch: -0.07,
          dx: 45,
          dy: 0,
          zoom: 1.87,
          section: 29,
          slice: 39,
          hidden: ['shell', 'cells'],
          selected: 1,
        },
        cell: { yaw: -0.04, pitch: 0.06, dx: 43, dy: -14, zoom: 4.75, selected: 7 },
        neck: { yaw: -0.06, pitch: 0.128, dx: -114, dy: 4, zoom: 2.13, selected: 11 },
        kidney: { yaw: 0.21, pitch: 0.13, dx: 0, dy: -102, zoom: 1.68, selected: 13 },
        bladder: { yaw: -0.48, pitch: 0.18, dx: 5, dy: 108, zoom: 2.72, selected: 16 },
      };
      Object.assign(v, pose, style[choice] || {});
      v.slice = style[choice]?.slice || 0;
      pan = false;
      get('focus').value = '';
      toolbar();
      queue();
    }
    function action(key) {
      if (key === 'tuft' || key === 'tract') v = poses[+(key === 'tract')];
      else if (key === 'pan') pan = !pan;
      else if (key === 'more' || key === 'less') zoom(key === 'more' ? 1.3 : 1 / 1.3);
      else if (key === 'pulse') motion = !motion;
      else if (key === 'reset') return jump('default');
      else if (settings().some(([k]) => k === key)) {
        v.hidden = v.hidden.includes(key) ? v.hidden.filter((k) => k !== key) : [...v.hidden, key];
        v.selected = -1;
      } else return;
      toolbar();
      queue();
    }
    function zoom(factor, x = 0, y = 0) {
      const next = clamp(v.zoom * factor, 0.7, v.tract ? 6 : 11);
      const unit = R.project(v, canvas.clientWidth, canvas.clientHeight).unit;
      v.dx = clamp(v.dx - ((1 - v.zoom / next) * x) / unit, -214, 214);
      v.dy = clamp(v.dy + ((1 - v.zoom / next) * y) / unit, -230, 230);
      v.zoom = next;
      magnification();
    }
    function move(x, y, panning) {
      const unit = R.project(v, canvas.clientWidth, canvas.clientHeight).unit;
      if (panning) {
        v.dx = clamp(v.dx + x / unit, -214, 214);
        v.dy = clamp(v.dy - y / unit, -230, 230);
      } else {
        v.yaw += 0.009 * x;
        v.pitch = clamp(v.pitch + 0.009 * y, -1.55, 1.55);
      }
    }
    on(host, 'keydown', (e) => {
      if (e.target !== canvas) return;
      const k = e.key;
      if (['+', '=', '-', '_'].includes(k)) zoom(['-', '_'].includes(k) ? 0.83 : 1.2);
      else if (k === 'Home') jump('default');
      else if (k.startsWith('Arrow'))
        move(
          (Number(k === 'ArrowRight') - Number(k === 'ArrowLeft')) * 16,
          (Number(k === 'ArrowDown') - Number(k === 'ArrowUp')) * 16,
          e.shiftKey || pan,
        );
      else return;
      e.stopPropagation();
      e.preventDefault();
      queue(true);
    });
    const point = (e) => {
      const b = canvas.getBoundingClientRect();
      return [e.clientX - b.left - b.width * 0.5, e.clientY - b.top - b.height * 0.5];
    };
    on(
      host,
      'wheel',
      (e) => {
        if (e.target !== canvas) return;
        e.preventDefault();
        zoom(Math.exp(-0.0013 * clamp(e.deltaY * (e.deltaMode === 1 ? 25 : 1), -250, 250)), ...point(e));
        queue(true);
      },
      { passive: false },
    );
    let drag = null;
    const distance = () => {
      const [a, b] = movements.values();
      return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    on(host, 'pointerdown', (e) => {
      if (e.target !== canvas || e.button !== 0) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      const cur = point(e);
      movements.set(e.pointerId, cur);
      drag = movements.size === 1 ? cur : null;
    });
    on(host, 'pointermove', (e) => {
      if (!movements.has(e.pointerId)) return;
      const prev = movements.get(e.pointerId);
      const d = movements.size === 2 ? distance() : 0;
      const cur = point(e);
      if (drag && Math.hypot(drag[0] - cur[0], drag[1] - cur[1]) < 4) return;
      movements.set(e.pointerId, cur);
      drag = null;
      if (d) {
        const [a, b] = movements.values();
        zoom(distance() / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      } else move(cur[0] - prev[0], cur[1] - prev[1], e.shiftKey || pan);
      queue(true);
    });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(host, kind, (e) => {
        if (!movements.delete(e.pointerId)) return;
        if (drag && kind === 'pointerup' && projection) {
          const [x, y] = point(e);
          const coord = (a, n) => clamp(Math.floor(a * n), 0, n - 1);
          v.selected = engine.pick(
            coord(0.5 + x / canvas.clientWidth, projection.width),
            coord(0.5 - y / canvas.clientHeight, projection.height),
          );
          get('pick').textContent = where();
          queue();
        }
        drag = null;
      });
    on(host, 'input', (e) => {
      if (e.target === get('slice')) {
        v.slice = e.target.valueAsNumber;
        v.section = v.slice ? (v.tract ? 196 : 125) * (1 - 0.02 * v.slice) : 320;
      } else if (e.target === get('window')) v.opening = 124 - 2.5 * e.target.valueAsNumber;
      else return;
      toolbar();
      queue(true);
    });
    on(host, 'change', (e) => {
      if (e.target === get('focus')) jump(e.target.value);
    });
    on(host, 'click', (e) => {
      const button = e.target.closest('[data-rv]');
      if (button && !button.disabled) action(button.dataset.rv);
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
      engine = R.create(canvas, true);
      movements.clear();
      drag = null;
      queue();
    }
    try {
      engine = R.create(canvas);
      if (engine.accelerated) on(canvas, 'webglcontextlost', software);
    } catch {
      software();
    }
    const observer = new ResizeObserver(() => queue());
    observer.observe(get('space') || host);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      queue();
    });
    intersection.observe(host);
    toolbar();
    return {
      update(here, trace, quick = false) {
        state = { here, trace };
        const { low, high } = S.Urinary;
        const shown = clamp(here.stock.ml, low, high);
        get('volume').textContent =
          shown === here.stock.ml
            ? t('방광 ', 'Bladder ') + shown.toFixed(1) + ' mL'
            : t('형상 한계 ', 'Shape limit ') + shown + ' mL';
        queue(quick);
      },
      dispose() {
        disposed = true;
        clearTimeout(alarm);
        clearTimeout(final);
        cancelAnimationFrame(raf);
        abort.abort();
        observer.disconnect();
        intersection.disconnect();
        engine.dispose();
      },
    };
  }
  S.RenalStage = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
