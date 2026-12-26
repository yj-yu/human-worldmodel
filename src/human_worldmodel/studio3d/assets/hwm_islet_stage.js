/* Cross-section explorer. The synthetic assay timeline never edits tissue. */
(function (S) {
  'use strict';
  const R = S.IsletRender,
    I = S.Islet,
    V = S.WorldView;
  const names = (t) => [
    t('콜라겐 IV', 'Collagen IV'),
    t('글루카곤', 'Glucagon'),
    t('평활근 액틴', 'Smooth muscle actin'),
    t('혈관 분할 경로', 'Traced vessels'),
  ];
  const btn = (key, label, body = label) =>
    `<button type="button" data-is="${key}" aria-label="${label}" title="${label}">${body}</button>`;
  const tool = (key, label, name) => btn(key, label, V.icon(name, 16));
  function markup(t) {
    const n = names(t);
    const section = t('단면 깊이', 'Section depth'),
      inward = t('확대', 'Zoom in'),
      outward = t('축소', 'Zoom out');
    const tag = t('사람 이자섬', 'Human islet');
    const controls = (id, label, items) =>
      `<div class="ch-pills" role="group" aria-label="${label}">${items.map((x, i) => btn(id + i, x)).join('')}</div>`;
    const slider = (id, label, min, max, value, step) =>
      `<div class="is-slider"><label for="is-${id}">${label}</label><output for="is-${id}" id="is-${id}-value"></output><input id="is-${id}" min="${min}" max="${max}" value="${value}" step="${step}" type="range"></div>`;
    return `<div class="is-stage">
  <div class="is-viewport">
    <canvas id="is-field" tabindex="0" aria-label="${t('이자섬 현미경. 방향키로 회전, +와 −로 확대와 축소, Enter로 중앙 선택, 0으로 초기화.', 'Islet microscopy. Arrows rotate, + and − zoom, Enter probes the center, 0 resets.')}"></canvas>
    <canvas id="is-wire" aria-hidden="true" hidden></canvas>
    <div class="is-id"><b>${tag}</b><span>SPARC · 43</span></div>
    <div class="is-tools">
     ${btn('less', outward, '−')}${btn('more', inward, '+')}${tool('reset', t('시점과 레이어 초기화', 'Reset view and layers'), 'reset')}
     <button type="button" data-ch="tab1" class="is-full" aria-label="${t('이자섬 크게 보기', 'Open islet explorer')}">${V.icon('focus', 16)}${t('확대', 'Explore')}</button>
    </div>
    <div id="is-pin" hidden></div>
    <div class="is-gauge"><span id="is-size"></span><span id="is-rule"></span></div>
    <div id="is-hint"></div>
    <output id="is-busy">${t('68개 단면 여는 중…', 'Opening 68 planes…')}</output>
  </div>
  <div class="is-summary"><span>${t('별도 조직 표본 · 예측과 무관', 'Separate tissue field · independent of forecasts')}</span><button data-ch="tab1" type="button">${t('레이어 탐색', 'Explore layers')} ${V.icon('more', 13)}</button></div>
  <div class="is-full-only">
    <div id="is-area" class="ch-line">
      <span><b>${t('원본 간격', 'Native spacing')}</b> · 106 × 106 × 68 µm</span>
      ${btn('guides', t('영역 윤곽', 'Crop bounds'))}
    </div>
    <div class="ch-line is-probe">
      <p id="is-point" aria-live="polite"></p>
      ${btn('target', t('선택 지점으로 이동', 'Center selected point'), V.icon('targets', 15) + t('초점', 'Focus'))}
    </div>
    <div class="ch-line is-guide"><span>${t('드래그로 회전 · 클릭으로 선택 · Shift를 누르고 끌어 이동', 'Drag to orbit · click to probe · Shift-drag to pan')}</span><span id="is-method"></span></div>
    <details><summary>${t('출처와 표시 방법', 'Source and display method')}</summary>
     <p>${t('독립된 사람 췌장 표본의 68개 형광 단면입니다. 인슐린이나 혈류를 촬영한 자료가 아닙니다. 글루카곤 염색의 밝기는 혈중 농도를 뜻하지 않습니다.', '68 fluorescence planes of a separate human pancreas specimen. The stains measure neither insulin nor flow. Glucagon brightness cannot give plasma concentration.')}</p>
     <p>${t('포인터는 시선상의 가장 강한 표시 신호를 선택합니다. 원점은 앞면 왼쪽 위입니다. 표면은 밝기 기준과 조명으로 그렸습니다. 이자섬 윤곽은 11개 층의 주석 사이를 보간했습니다.', 'The probe selects the strongest displayed signal on the ray. Origin is the front top left. Shaded surfaces use brightness thresholds. Islet outlines interpolate annotations from 11 planes.')}</p>
     <p>${t('세밀 단면을 열면 국소 3D로 선택 주변의 가로·세로 256픽셀을 관찰할 수 있습니다. 형광은 원본 픽셀 간격의 8비트 표시값입니다. 혈관 경로와 윤곽은 기존 주석 격자를 사용합니다.', 'After loading fine sections, choose Local 3D for a 256-pixel square at your point. Fluorescence uses 8-bit display values at the native spacing. Vessel paths and outlines keep the base annotation grid.')}</p>
     <p>Campbell-Thompson et al. · SPARC 43 v5 · 10.26275/fcrd-lbid · CC BY 4.0 · MBF Bioscience.<br>${t('표본 한 곳에서 공간 축소, 밝기 조정, 색 지정과 윤곽 보간을 수행했습니다.', 'One field with spatial binning, display windows, new colors and interpolated outlines.')}</p>
    </details>
  </div>
 </div>
 <aside class="is-layer-panel ch-aside">
   <div class="ch-line"><h3>${t('형광과 분할', 'Stains and tracing')}</h3>
    <div id="is-type">${controls('style', t('렌더링', 'Rendering'), [t('형광', 'Glow'), t('표면', 'Surface')])}</div>
   </div>
   <div class="is-layers">${n.map((x, i) => `<div>${btn('signal' + i, x, '<i></i>' + x + V.icon('check', 16))}${btn('solo' + i, x + t('만 표시', ' alone'), t('이것만', 'Solo'))}</div>`).join('')}</div>
   ${controls('region', t('표시 범위', 'Visible tissue'), [t('전체', 'All'), t('이자섬 강조', 'Highlight islet'), t('안쪽만', 'Inside only')])}
   <div class="ch-line is-scan-head"><h3>${t('깊이 탐색', 'Optical depth')}</h3>${btn('scan', t('단면 재생', 'Scan slices'), V.icon('play', 13) + t('단면 재생', 'Scan slices'))}</div>
   ${controls('slice', t('절단 방식', 'Section mode'), [t('전체 깊이', 'All planes'), t('앞면 제거', 'Peel'), t('얇게 자르기', 'Thin slab')])}
   ${slider('depth', section, 0, 67, 23, 1)}
   ${slider('zoom', t('배율', 'Zoom'), 0.45, 4, 1, 0.01)}
   ${slider('light', t('밝기', 'Brightness'), 0.3, 2.6, 1, 0.05)}
   <div id="is-lamp">${slider('lighting', t('조명 회전', 'Rotate light'), -180, 180, 0, 5)}</div>
   <p id="is-key">${t('예측 곡선과는 다른 연구에서 관찰한 한 표본입니다. 색과 밝기는 표시용입니다.', 'A fixed specimen from a separate study. Colors and brightness are for display.')}</p>
 </aside>`;
  }
  function create(root, t, save, initialSections) {
    const el = (id) => root.querySelector('#is-' + id);
    const find = (k) => root.querySelector('[data-is="' + k + '"]');
    const canvas = el('field'),
      points = new Map(),
      n = names(t);
    let v = I.home(),
      renderer,
      crop = null,
      localPoint = null,
      whole = null,
      guides = true,
      view,
      selection = null,
      disposed = false,
      live = true,
      scan = 0,
      raf = 0,
      settle = 0,
      full = false;
    let traceCamera = null,
      traceId = null;
    function focusTrace(curve, network) {
      if (network) {
        if (traceId !== 'network') {
          traceCamera ??= { focus: v.focus.slice(), zoom: v.zoom };
          traceId = 'network';
          v.focus = I.span.map((u) => u / 2);
          v.zoom = 0.53;
        }
        return;
      }
      if (!curve) {
        traceId = null;
        if (traceCamera && !crop) Object.assign(v, traceCamera);
        traceCamera = null;
        if (!crop) el('wire').hidden = true;
        return;
      }
      if (traceId !== curve.line.path) {
        traceCamera ??= { focus: v.focus.slice(), zoom: v.zoom };
        traceId = curve.line.path;
        Object.assign(v, S.IsletTraceRender.camera(curve.line));
      }
    }
    const sections = S.IsletSectionsLab.create(root, t, save, initialSections, (state, redraw) => {
      if (!state) {
        setLocal(null);
        cancel();
        sections.show(full, v, selection);
        if (!sections.active()) {
          focusTrace(null);
          sync();
        }
        root.closest('.w-dialog-body').scrollTop = 0;
        return;
      }
      const { probe, channels, curve, network } = state;
      const changed = traceId !== (network ? 'network' : (curve?.line.path ?? null));
      focusTrace(curve, network);
      selection =
        curve && !curve.samples
          ? null
          : {
              site: network?.site ?? curve?.site ?? probe.site,
              samples: curve?.samples ?? probe.samples,
              kind: -1,
              plane: probe.cell[2],
            };
      v.depth = probe.cell[2];
      v.channels = channels.slice();
      if (redraw || changed) sync();
      else marker();
    });
    function setLocal(data) {
      cancel();
      if (crop === data) return;
      crop = data;
      renderer?.dispose();
      renderer = view = null;
      points.clear();
      canvas.classList.remove('is-drag');
      root.dataset.local = String(!!crop);
      find('local').setAttribute('aria-pressed', String(!!crop));
      el('wire').hidden = !crop || !guides;
      if (!crop) {
        // Scrubbing clears the 3D pin. Return to that optical plane at
        // the last probed X/Y, even if the original view used all planes.
        if (!selection && localPoint) {
          const site = [localPoint[0], localPoint[1], v.depth + 0.5];
          selection = { site, kind: -1, plane: v.depth };
        }
        localPoint = null;
        v = { ...whole, channels: v.channels.slice(), depth: selection?.plane ?? v.depth };
        whole = null;
        return;
      }
      whole = v;
      localPoint = selection?.site ?? sections.current().probe.site;
      v = S.IsletCrop.camera(crop, v.channels, selection?.plane ?? v.depth);
      sections.local();
      root.closest('.w-dialog-body').scrollTop = 0;
    }
    function local() {
      const { grid, probe } = sections.current();
      if (!grid.native || !probe) return;
      const center = selection?.site ?? probe.site;
      focusTrace(null);
      if (crop) setLocal(null);
      setLocal(S.IsletCrop.build(grid, center));
      sync();
    }
    const profile = S.IsletProfile.create(root, t, (change) => {
      cancel();
      selection = null;
      if (change.all) {
        v = { ...I.home(), depth: v.depth };
      } else if (change.depth !== undefined) {
        // The coverage denominator includes the perimeter. Reveal it on
        // entering a section, then preserve the user's zoom while scrubbing.
        if (v.slab !== 2) {
          v.zoom = 0.55;
          v.focus = I.span.map((u) => u / 2);
        }
        v.region = 0;
        v.solid = false;
        v.exposure = 1.85;
        v.depth = change.depth;
        v.slab = 2;
      } else {
        v.channels =
          change.channel === null ? [1, 1, 1, 0] : v.channels.map((_, j) => Number(change.channel === j));
      }
      sync();
    });
    const clamp = (a, b, x) => Math.max(a, Math.min(b, x));
    const sel = (k, on) => find(k).setAttribute('aria-pressed', String(!!on));
    const setZoom = (z) => {
      v.zoom = clamp(0.45, 4, z);
    };
    function captions() {
      if (!crop && root.dataset.mode === '3') profile.refresh(v);
      sel('guides', guides);
      const label =
        v.slab === 0 ? t('전체 68장', '68 planes') : t('깊이 ', 'Depth ') + (v.depth + 1) + ' / 68';
      el('depth').value = v.depth;
      el('zoom').value = v.zoom;
      el('light').value = v.exposure;
      el('lighting').value = v.lighting ?? 0;
      el('lighting-value').textContent = el('lighting').value + '°';
      el('depth-value').textContent = v.depth + 1 + ' / 68';
      el('zoom-value').textContent = v.zoom.toFixed(2) + '×';
      el('light-value').textContent = Math.round(v.exposure * 100) + '%';
      el('hint').textContent = label + ' · ' + v.zoom.toFixed(1) + '×';
      sel('style0', !v.solid);
      sel('style1', v.solid);
      for (let i = 0; i < 3; i++) {
        sel('region' + i, v.region === i);
        sel('slice' + i, v.slab === i);
      }
      const count = v.channels.reduce((a, b) => a + b, 0);
      for (let i = 0; i < 4; i++) {
        sel('signal' + i, v.channels[i]);
        find('signal' + i).disabled = count === 1 && v.channels[i] === 1;
        sel('solo' + i, count === 1 && v.channels[i]);
      }
      const play = scan ? t('정지', 'Stop') : t('단면 재생', 'Scan slices');
      const b = find('scan');
      b.setAttribute('aria-label', play);
      b.title = play;
      b.innerHTML = V.icon(scan ? 'pause' : 'play', 13) + play;
      find('target').disabled = !selection;
    }
    function marker() {
      const p = selection && view ? view.point(selection.site) : null;
      const pin = el('pin');
      const { curve, network } = sections.current();
      if (network && view) {
        el('wire').hidden = false;
        S.IsletGraphPaint.preview(el('wire'), view, network);
      } else if (curve && view) {
        el('wire').hidden = !curve.guides;
        if (curve.guides) S.IsletTraceRender.outline(el('wire'), view, curve);
      }
      pin.hidden =
        !!network ||
        (curve?.guides ?? false) ||
        !p ||
        p[0] < 0 ||
        p[1] < 0 ||
        p[0] > view.width ||
        p[1] > view.height;
      if (!pin.hidden) {
        pin.style.left = p[0] + 'px';
        pin.style.top = p[1] + 'px';
      }
      el('point').textContent = selection
        ? (n[selection.kind] ?? t('단면 지점', 'Section point')) +
          '  ·  ' +
          selection.site.map((x) => x.toFixed(1)).join(' / ') +
          ' µm'
        : t('신호를 선택해 위치를 읽으세요.', 'Select signal to read x, y and z.');
      find('target').disabled = !selection;
    }
    function draw(fast) {
      if (disposed || !live || !canvas.clientWidth) return;
      if (!renderer) renderer = R.create(canvas, false, crop);
      const previewScale = full ? 1 : clamp(1, 1.9, (canvas.clientWidth / canvas.clientHeight) * 0.55);
      const shown = sections.active()
        ? { ...v, slab: 0, region: 0 }
        : previewScale === 1
          ? v
          : { ...v, zoom: v.zoom * previewScale };
      view = renderer.render(shown, fast);
      if (!view) return;
      if (crop && guides)
        S.IsletCrop.outline(el('wire'), view, crop, v, sections.current().anchor, selection);
      if (sections.active()) el('hint').textContent = t('전체 깊이 · 3D', 'Full depth · 3D');
      else if (!full)
        el('hint').textContent = v.slab
          ? t('단면 ', 'Planes ') + (view.near + 1) + '–' + view.far
          : t('68개 단면', '68 planes');
      const length =
        [5, 10, 20, 50, 100, 200, 400].filter((q) => view.unit * q <= Math.min(112, view.width * 0.27)).at(-1) ||
        5;
      el('size').textContent = length + ' µm';
      el('rule').style.width = length * view.unit + 'px';
      const cpu = canvas.dataset.renderer !== 'volume';
      el('type').hidden = cpu;
      el('lamp').hidden = cpu || !crop;
      el('method').textContent = cpu ? t('CPU · 신호 투영', 'CPU · Projection') : 'WebGL 2';
      el('busy').hidden = true;
      marker();
    }
    function refresh() {
      if (disposed || !live) return;
      clearTimeout(settle);
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          draw(true);
          if (!scan && !points.size) settle = setTimeout(() => draw(false), 190);
        });
    }
    function sync() {
      captions();
      refresh();
    }
    function cancel() {
      clearTimeout(scan);
      scan = 0;
    }
    function step() {
      if (!live || disposed || !full) return;
      v.slab = 2;
      selection = null;
      if (v.depth >= 67) {
        cancel();
        sync();
        return;
      }
      v.depth++;
      scan = setTimeout(step, 115);
      sync();
    }

    function choose(k) {
      const wasScanning = !!scan;
      cancel();
      const i = +k.at(-1);
      if (k === 'local') return local();
      if (k === 'guides') {
        guides = !guides;
        el('wire').hidden = !guides;
      } else if (k === 'scan') {
        if (!wasScanning) {
          if (v.depth >= 67) v.depth = -1;
          step();
          return;
        }
      } else if (k === 'reset') {
        traceId = null;
        v = crop ? S.IsletCrop.camera(crop, I.home().channels, v.depth) : I.home();
        selection = null;
        if (sections.active()) sections.show(full, v, null);
      } else if (k === 'less') setZoom(v.zoom / 1.25);
      else if (k === 'more') setZoom(v.zoom * 1.25);
      else if (k === 'target' && selection) {
        v.focus = selection.site.slice();
        setZoom(Math.max(1.65, v.zoom));
      } else if (k.startsWith('signal')) {
        v.channels[i] = 1 - v.channels[i];
        selection = null;
      } else if (k.startsWith('solo')) {
        v.channels = v.channels.map((_, j) => Number(i === j));
        selection = null;
      } else if (k.startsWith('slice')) {
        v.slab = i;
        selection = null;
      } else if (k.startsWith('region')) {
        v.region = i;
        selection = null;
      } else if (k.startsWith('style')) v.solid = Boolean(i);
      sync();
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-is]')?.dataset.is;
      if (key) choose(key);
    });
    for (const k of ['zoom', 'light', 'depth', 'lighting'])
      el(k).addEventListener('input', (e) => {
        cancel();
        const x = e.target.valueAsNumber;
        if (k === 'zoom') setZoom(x);
        if (k === 'light') v.exposure = x;
        if (k === 'lighting') v.lighting = x;
        if (k === 'depth') {
          v.depth = x;
          if (!v.slab) v.slab = 2;
          selection = null;
        }
        sync();
      });
    const orbit = (dx, dy) => {
      v.yaw -= dx * 0.009;
      v.pitch = clamp(-1.49, 1.49, v.pitch - dy * 0.009);
    };
    function pan(dx, dy) {
      if (!view) return;
      v.focus = v.focus.map((q, j) => {
        const first = crop?.origin[j] ?? 0;
        return clamp(
          first,
          first + (crop?.span[j] ?? I.span[j]),
          q - (dx * view.right[j] + dy * view.down[j]) / view.unit,
        );
      });
    }
    function probe(x, y) {
      if (!view) return;
      cancel();
      if (sections.active()) {
        const picked = I.pick({ ...v, region: 0 }, view, x, y);
        if (picked) sections.place(picked.site);
        return;
      }
      selection = I.pick(v, view, x, y, crop);
      if (selection && crop) {
        localPoint = selection.site;
        if (!v.slab) v.depth = selection.plane;
      }
      if (crop && guides)
        S.IsletCrop.outline(el('wire'), view, crop, v, sections.current().anchor, selection);
      captions();
      marker();
      if (!selection)
        el('point').textContent = t(
          '이 위치에는 선택할 표시 신호가 없습니다.',
          'No visible signal along this ray.',
        );
    }
    function position(e) {
      const b = canvas.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !view) return;
      const [x, y] = position(e);
      points.set(e.pointerId, { x, y, origin: [x, y], pan: e.shiftKey, moved: points.size > 0 });
      if (points.size > 1)
        points.forEach((q) => {
          q.moved = true;
        });
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-drag');
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = points.get(e.pointerId);
      if (!p || !view) return;
      const [x, y] = position(e);
      if (!p.moved && Math.hypot(x - p.origin[0], y - p.origin[1]) < 3) return;
      const peer = Array.from(points.values()).find((q) => q !== p);
      const dx = x - p.x,
        dy = y - p.y;
      if (peer) {
        const start = Math.hypot(p.x - peer.x, p.y - peer.y),
          end = Math.hypot(x - peer.x, y - peer.y);
        if (start > 5 && end > 5) setZoom((v.zoom * end) / start);
        pan(dx / 2, dy / 2);
      } else if (p.pan) pan(dx, dy);
      else orbit(dx, dy);
      p.x = x;
      p.y = y;
      p.moved = true;
      sync();
    });
    function release(e) {
      const p = points.get(e.pointerId);
      if (!p) return;
      points.delete(e.pointerId);
      if (!points.size) canvas.classList.remove('is-drag');
      if (!p.moved && e.type === 'pointerup') {
        if (!full) root.querySelector('[data-ch="tab1"]').click();
        else probe(...position(e));
      } else refresh();
    }
    for (const event of ['pointerup', 'lostpointercapture', 'pointercancel'])
      canvas.addEventListener(event, release);
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!full && !e.ctrlKey) return;
        e.preventDefault();
        setZoom(v.zoom * Math.exp(clamp(-0.32, 0.32, -e.deltaY * 0.002)));
        sync();
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const d = { ArrowDown: [0, 10], ArrowUp: [0, -10], ArrowLeft: [-10, 0], ArrowRight: [10, 0] }[e.key];
      if (d) {
        if (e.shiftKey) pan(...d);
        else orbit(...d);
        sync();
      } else if (e.key === '0') choose('reset');
      else if (['+', '=', '-'].includes(e.key)) choose(e.key === '-' ? 'less' : 'more');
      else if (e.key === 'Enter' && view) {
        if (full) probe(view.width / 2, view.height / 2);
        else root.querySelector('[data-ch="tab1"]').click();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const resize = new ResizeObserver(refresh);
    resize.observe(canvas);
    function show(active, expanded) {
      if (!expanded && crop) setLocal(null);
      const changed = live !== active || full !== expanded;
      live = active;
      full = expanded;
      if (!active || !expanded) cancel();
      if (!live) clearTimeout(settle);
      if (!crop) sections.show(full, v, selection);
      if (!sections.active()) focusTrace(null);
      if (changed) sync();
    }
    function dispose() {
      disposed = true;
      cancel();
      clearTimeout(settle);
      cancelAnimationFrame(raf);
      resize.disconnect();
      sections.dispose();
      renderer?.dispose();
    }
    captions();
    return { show, dispose, openSections: sections.enable, refreshProfile: () => profile.refresh(v) };
  }
  S.IsletStage = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
