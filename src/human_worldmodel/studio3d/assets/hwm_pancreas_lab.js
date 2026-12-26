/* Keep each probe in the atlas frame across rotations and changes of layer. */
(function (S) {
  'use strict';
  const P = S.Pancreas,
    C = S.PancreasSlice,
    V = S.PancreasView;
  function create(root, t, params, save, navigate) {
    const el = (id) => root.querySelector('#pn-' + id);
    const btn = (k) => root.querySelector('[data-pn="' + k + '"]');
    const set = (k, on) => btn(k).setAttribute('aria-pressed', String(on));
    const stage = el('stage'),
      canvas = el('image'),
      marks = el('marks');
    const slider = el('x'),
      partMenu = el('part');
    let ctx = null;
    let view = P.initial(),
      data = null,
      sample = null,
      cut = null,
      guide = false;
    let active = false,
      disposed = false,
      loading = false,
      renderer = null;
    let timer = 0,
      raf = 0,
      motion = false;
    let level = 1,
      anchor = null,
      planeMap = null;
    const camera = () => P.frame(view, stage.clientWidth, stage.clientHeight);
    const globalPoint = (p) => p.map((x, i) => x + P.center[i]);
    function area(k) {
      const value = cut.area(k);
      return value === null ? '—' : value.toFixed(k === 'FJ2629' ? 1 : 2) + ' mm²';
    }
    // Keep the original atlas for distances. Only draw/pick on the half
    // actually shown. Reuse the cut while changing camera or lighting.
    let clipped = null;
    function shown() {
      if (view.mode !== 3) return data;
      if (!clipped) clipped = S.PancreasCut.clip(data, cut, view.face);
      return clipped;
    }
    function cutCamera(align = false) {
      view.mode = 3;
      view.yaw = view.face * (align ? Math.PI / 2 : 1.08);
      view.pitch = align ? 0 : 0.175;
      view.pan = [0, 0];
      const ctr = C.planeFrame(cut, 320, 160, null, 1).point(160, 80);
      const c = camera(),
        [x, y] = c.project(ctr);
      const bias = align ? 0 : view.face * 13;
      view.pan = [(c.width / 2 - x) / c.scale + bias, (c.height / 2 - y) / c.scale];
    }
    function probe3D(x, y) {
      const hit = P.pick(shown(), view, camera(), x, y);
      if (hit?.cap) hit.point[0] = cut.x;
      // Selecting the curved surface of a cut organ should not eat into
      // the remaining half. The explicit To point command moves the cut.
      select(hit, view.mode !== 3 || hit?.cap);
    }
    function slideTo(x) {
      guide = view.mode !== 3;
      set('guide', guide);
      if (view.mode === 3) {
        const c = camera(),
          delta = x - cut.x;
        pan(-delta * c.scale * c.right[0], delta * c.scale * c.up[0]);
      }
      slice(x);
      explainProbe();
      if (view.mode === 3) draw(true);
    }
    let geometry = null;
    function readVolume() {
      const A = S.PancreasCut;
      const gland = data.byKey.get('FJ2629');
      const full = A.volume(gland);
      const kept = A.volume(shown().byKey.get('FJ2629'));
      return { gland, full, kept, side: view.face > 0 ? 'right' : 'left' };
    }
    function redrawMeter() {
      if (!active || !cut || view.mode !== 3) return;
      const { gland, full, kept } = readVolume();
      if (geometry?.gland !== gland) {
        geometry = { gland, series: S.PancreasCut.profile(gland, ...C.span(data)) };
      }
      el('kept').textContent =
        view.face > 0 ? t('오른쪽 실질', 'Right portion') : t('왼쪽 실질', 'Left portion');
      const value = (kept / 1000).toFixed(1) + ' cm³ · ' + Math.round((100 * kept) / full) + '%';
      el('volume').textContent = value;
      el('saw').setAttribute(
        'aria-valuetext',
        el('offset').textContent + ' · ' + el('kept').textContent + ' ' + value,
      );
      V.profile(el('profile'), geometry.series, cut.x, view.face, cut.area('FJ2629'));
    }
    function redrawPlane() {
      if (!active || !cut) return;
      const anterior = view.mode === 3 ? -view.face : 1;
      el('plane').dataset.anterior = anterior > 0 ? 'right' : 'left';
      planeMap = V.plane(el('plane'), t, cut, sample, level, anchor, anterior);
      V.overlay(marks, t, view, cut, sample, guide);
      redrawMeter();
    }
    function slice(x) {
      clipped = null;
      cut = C.section(data, x);
      anchor = sample && Math.abs(sample.point[0] - x) < 1e-5 ? sample.point : null;
      const position = x + P.center[0];
      el('saw').value = slider.value = String(position);
      el('saw').setAttribute('aria-valuetext', position.toFixed(1) + ' mm');
      el('offset').textContent = position.toFixed(1) + ' mm';
      slider.setAttribute('aria-valuetext', position.toFixed(1) + ' mm');
      el('level').textContent = 'X ' + position.toFixed(1) + ' mm';
      el('area').textContent = area('FJ2629');
      el('duct').textContent = t('췌관 ', 'Duct ') + area('FJ2630');
      el('plane').setAttribute(
        'aria-label',
        t('시상 단면 · 실질 ', 'Sagittal plane · pancreas ') +
          area('FJ2629') +
          ' · ' +
          el('duct').textContent +
          t(
            ' · 좌우로 단면 이동, Enter로 가운데에서 가장 가까운 윤곽 선택',
            ' · Left and right move the plane, Enter picks the contour nearest its centre',
          ),
      );
      stage.dataset.plane = position.toFixed(3);
      redrawPlane();
    }
    function explainProbe() {
      const note = el('probe-note');
      const removed = sample && view.mode === 3 && (sample.point[0] - cut.x) * view.face > 1e-5;
      const text = removed
        ? t(
            '선택한 점은 잘라 낸 쪽에 있습니다. 선택점으로 돌아가면 다시 볼 수 있습니다.',
            'The probe lies in the removed half. Choose To point to bring it back.',
          )
        : sample?.cap
          ? t(
              '절단면 위에서 고른 점부터 원래 췌관 표면까지의 3D 거리입니다.',
              '3D distance from the cut-face probe to the original duct surface.',
            )
          : t(
              '모든 층의 단면입니다. 윤곽선을 눌러 췌관까지의 최단 거리를 재세요.',
              'Tap a contour on this all-layer section to measure the shortest distance to the duct.',
            );
      if (note.textContent !== text) note.textContent = text;
    }
    function controls() {
      explainProbe();
      for (let i = 0; i < 4; i++) set('mode' + i, view.mode === i);
      for (let i = 0; i < P.groups.length; i++)
        set('layer' + i, view.solo ? P.groups[i].includes(view.solo) : view.layers[i]);
      for (let j = 0; j < 3; j++) set('scale' + j, j === level);
      stage.dataset.scale = String(level);
      set('guide', guide);
      set('solo', !!view.solo);
      btn('solo').disabled = btn('locate').disabled = !sample;
      btn('solo').textContent = view.solo ? t('복원', 'Restore') : t('단독 보기', 'Isolate');
      el('power').textContent = view.zoom.toFixed(1) + '×';
      el('light').value = String(Math.round((view.light * 180) / Math.PI));
      el('angle').textContent = el('light').value + '°';
      el('radius').value = String(view.radius);
      el('size').textContent = view.radius + ' mm';
      const lens = view.mode === 1 && view.layers[0] && !view.solo;
      el('radius').disabled = !lens;
      el('tip').textContent =
        (lens
          ? t('원 안을 끌어 투시창 이동 · 밖은 회전', 'Drag inside to move the window, outside to rotate')
          : t('끌어 회전', 'Drag to rotate')) +
        t(' · 탭으로 측정 · 두 손가락으로 확대와 이동', ' · Tap to measure · Pinch and pan');
      const cutting = view.mode === 3;
      const orientation = cutting && view.face === 1 ? 'left' : 'right';
      if (el('plane').dataset.anterior !== orientation) redrawPlane();
      root.querySelector('.pn-cut-tools').hidden = !cutting;
      root.querySelector('.pn-views').hidden = cutting;
      el('radius').parentElement.hidden = cutting;
      el('strip').hidden = !cutting;
      redrawMeter();
      if (cutting)
        el('tip').textContent = t(
          '실질 단면적 곡선을 끌어 절단 위치를 바꾸세요. 색이 채워진 쪽의 부피가 표시됩니다.',
          'Drag the area curve to move the cut. Volume refers to the coloured side.',
        );
      btn('retry').hidden = loading || data.detail;
      el('status').textContent = loading
        ? t('세밀하게 불러오는 중', 'Loading detail')
        : data.detail
          ? t('원본 메시', 'Full mesh')
          : t('기본 메시', 'Overview');
      el('count').textContent = data.triangles.toLocaleString('en-US') + t('개 삼각형', ' triangles');
      stage.dataset.resolution = data.detail ? 'full' : 'overview';
      stage.dataset.mode = ['surface', 'window', 'inside', 'cut'][view.mode];
      stage.dataset.face = cutting ? String(view.face) : '';
      stage.dataset.kind = sample ? (sample.cap ? 'cut' : 'surface') : '';
      stage.dataset.solo = view.solo || '';
      stage.dataset.part = sample?.part.key || '';
    }
    function paint() {
      raf = 0;
      if (!active || disposed || !stage.clientWidth || !stage.clientHeight) return;
      const w = stage.clientWidth,
        h = stage.clientHeight;
      if (!renderer) {
        try {
          renderer = S.PancreasGL.renderer();
        } catch {
          renderer = null;
        }
        renderer ||= S.PancreasCPU.renderer();
      }
      const budget = motion ? 195000 : renderer.gl ? 1600000 : 940000;
      const ratio = Math.min(
        motion ? 0.92 : Math.max(1.52, Math.min(window.devicePixelRatio || 1, 2)),
        Math.sqrt(budget / (w * h)),
      );
      const width = Math.max(1, Math.round(w * ratio)),
        height = Math.max(1, Math.round(h * ratio));
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width;
        canvas.height = height;
      }
      const c = P.frame(view, width, height);
      ctx ||= canvas.getContext('2d', { alpha: false });
      const display = shown();
      el('empty').hidden = view.mode !== 3 || display.parts.some((p) => P.visible(view, p));
      const args = [ctx, display, view, c, motion, sample?.part.key];
      try {
        renderer.render(...args);
      } catch (err) {
        if (!renderer.gl) throw err;
        renderer.dispose();
        renderer = S.PancreasCPU.renderer();
        renderer.render(...args);
      }
      stage.dataset.renderer = renderer.gl ? 'webgl2' : 'cpu';
      stage.dataset.light = String(Math.round((view.light * 180) / Math.PI));
      stage.dataset.fast = String(motion);
      V.overlay(marks, t, view, cut, sample, guide);
    }
    function draw(fast = false) {
      if (!active || disposed) return;
      clearTimeout(timer);
      motion = fast;
      if (fast) timer = setTimeout(() => draw(false), 180);
      // Controls change before the next paint. Do not advertise the
      // previous canvas as a settled frame for these settings.
      if (!raf) {
        delete stage.dataset.fast;
        raf = requestAnimationFrame(paint);
      }
    }

    function select(hit, link = true) {
      const duct = data.byKey.get('FJ2630');
      sample = hit ? { ...hit, near: P.nearest(duct, hit.point) } : null;
      partMenu.value = sample?.part.key || '';
      partMenu.title = partMenu.selectedOptions[0]?.text || '';
      el('distance').textContent = sample ? sample.near.distance.toFixed(2) + ' mm' : '—';
      if (!sample) view.solo = null;
      if (link && sample) slice(sample.point[0]);
      else redrawPlane();
      controls();
      draw();
    }
    function landmark(key) {
      if (!key) return select(null);
      const part = data.byKey.get(key);
      const c = camera(),
        mid = C.bounds(part).mid;
      const [x, y] = c.project(mid);
      // A bounding-box centre can be in empty space in a curved vessel.
      // Find the closest projected vertex and use its front intersection.
      let best = Infinity,
        point = null;
      for (let i = 0; i < part.n; i++) {
        const q = P.at(part, i),
          p = c.project(q),
          d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
        if (d < best) {
          best = d;
          point = q;
        }
      }
      const target = c.project(point);
      const hit = P.pick(data, { ...view, solo: key }, c, target[0], target[1]) || { point, part };
      reveal(hit);
      select(hit);
    }
    function content(study) {
      const old = sample;
      const initial = !data;
      data = study;
      if (initial) {
        const names = V.layers(t);
        partMenu.replaceChildren(
          new Option(t('화면을 누르거나 목록에서 선택', 'Tap or choose a surface'), ''),
        );
        P.groups.forEach((keys, i) => {
          const group = document.createElement('optgroup');
          group.label = names[i];
          for (const key of keys) {
            const p = data.byKey.get(key);
            group.append(new Option(t(p.ko, p.name) + ' · ' + key, key));
          }
          partMenu.append(group);
        });
      }
      const [lo, hi] = C.span(data);
      el('saw').min = slider.min = String(lo + P.center[0]);
      el('saw').max = slider.max = String(hi + P.center[0]);
      const prev = cut?.x;
      if (old) {
        const part = data.byKey.get(old.part.key);
        const next = P.nearest(part, old.point).other;
        const follow = Math.abs(prev - old.point[0]) < 1e-5;
        if (!follow) slice(prev);
        select({ part, point: next }, follow);
      } else {
        slice(prev ?? -12);
        if (initial) {
          const key = P.keys.includes(params.structure)
            ? params.structure
            : params.duct
              ? 'FJ2630'
              : 'FJ2629';
          landmark(key);
          if (params.cutaway) {
            view.zoom = 1.55;
            cutCamera();
            controls();
          }
        } else select(null, false);
      }
    }
    async function refine() {
      if (disposed || loading || data.detail) return;
      loading = true;
      controls();
      // Leave the overview fully interactive on network/decoding failure.
      const full = await P.native().catch(() => null);
      loading = false;
      if (disposed) return;
      if (full) content(full);
      else controls();
    }
    function csv() {
      const point = sample ? globalPoint(sample.point) : ['', '', ''];
      const other = sample ? globalPoint(sample.near.other) : ['', '', ''];
      const tissue = view.mode === 3 ? readVolume() : null;
      const row = [
        'BodyParts3D v4.0 DBCLS CC BY 4.0',
        data.detail ? 'reference' : 'overview',
        sample?.part.key || '',
        ...point,
        ...other,
        sample?.near.distance ?? '',
        cut.x + P.center[0],
        cut.area('FJ2629') ?? '',
        cut.area('FJ2630') ?? '',
        sample ? (sample.cap ? 'cut' : 'surface') : '',
        tissue?.side ?? '',
        tissue?.kept ?? '',
        tissue?.full ?? '',
      ];
      const head =
        'source,resolution,selected_key,point_x_mm,point_y_mm,point_z_mm,nearest_duct_x_mm,nearest_duct_y_mm,nearest_duct_z_mm,distance_mm,plane_x_mm,parenchyma_area_mm2,duct_area_mm2,point_kind,retained_side,retained_mm3,parenchyma_mm3';
      const text = head + '\n' + row.map((v) => (typeof v === 'number' ? v.toFixed(6) : v)).join(',') + '\n';
      save(new Blob([text], { type: 'text/csv;charset=utf-8' }), 'pancreas-section.csv');
    }

    function orbit(dx, dy) {
      view.yaw += dx * 0.008;
      view.pitch = P.clip(view.pitch + dy * 0.008, -Math.PI / 2, Math.PI / 2);
    }
    function pan(dx, dy) {
      const c = camera();
      view.pan = [
        P.clip(view.pan[0] + dx / c.scale, -108, 108),
        P.clip(view.pan[1] + dy / c.scale, -120, 120),
      ];
    }
    function moveLens(dx, dy) {
      const c = camera();
      const x = P.clip(c.lens[0] + dx, 4, c.width - 4),
        y = P.clip(c.lens[1] + dy, 4, c.height - 4);
      view.focus = P.step(c, view.focus, x - c.lens[0], y - c.lens[1]);
      view.mode = 1;
      view.layers[0] = true;
      view.solo = null;
    }
    function zoom(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
      P.zoom(view, stage.clientWidth, stage.clientHeight, x, y, factor);
      el('power').textContent = view.zoom.toFixed(1) + '×';
    }
    function reset() {
      view = P.initial();
      clipped = null;
      guide = false;
      if (sample) view.focus = sample.point.slice();
      controls();
      draw();
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-pn]')?.dataset.pn;
      if (!key || !active) return;
      if (key === 'islet' || key === 'blood') return navigate(key);
      if (key === 'reset') return reset();
      if (key === 'csv') return csv();
      if (key === 'retry') return refine();
      if (key.startsWith('scale')) {
        level = +key.at(-1);
        anchor = sample && Math.abs(sample.point[0] - cut.x) < 1e-5 ? sample.point : null;
        redrawPlane();
        controls();
        return;
      }
      if (key === 'flip' || key === 'align') {
        if (key === 'flip') {
          view.face *= -1;
          clipped = null;
        }
        cutCamera(key === 'align');
      } else if (key.startsWith('mode')) {
        const from = view.mode;
        view.mode = +key.at(-1);
        if (view.mode === 3) {
          guide = false;
          if (from !== 3) view.zoom = 1.55;
          cutCamera();
        } else {
          view.solo = null;
          view.layers[0] = true;
          if (from === 3) {
            const init = P.initial();
            Object.assign(view, { yaw: init.yaw, pitch: init.pitch, zoom: 1, pan: [0, 0] });
          }
        }
      } else if (key.startsWith('layer')) {
        const i = +key.at(-1);
        if (view.solo) {
          view.layers = P.groups.map((group) => group.includes(view.solo));
          view.solo = null;
        }
        view.layers[i] = !view.layers[i];
        if (!view.layers.some(Boolean)) view.layers = P.groups.map(() => true);
        if (sample && !P.visible(view, sample.part)) select(null);
      } else if (key === 'solo' && sample) {
        view.solo = view.solo ? null : sample.part.key;
      } else if (key === 'locate' && sample) {
        const [x, y] = camera().project(sample.point);
        pan(stage.clientWidth / 2 - x, stage.clientHeight / 2 - y);
        view.focus = sample.point.slice();
        guide = true;
        slice(sample.point[0]);
      } else if (key === 'guide') guide = !guide;
      else if (['in', 'out'].includes(key)) zoom(key === 'in' ? 1.25 : 0.8);
      else if (['front', 'back', 'above'].includes(key)) {
        view.yaw = key === 'back' ? Math.PI : 0;
        view.pitch = key === 'above' ? Math.PI / 2 : 0;
        view.pan = [0, 0];
      }
      controls();
      draw();
    });
    function reveal(hit) {
      if (view.solo) view.solo = hit.part.key;
      view.layers[hit.part.layer] = true;
      view.focus = hit.point.slice();
      const c = camera(),
        [x, y] = c.project(hit.point);
      if (x < 15 || x > c.width - 15 || y < 43 || y > c.height - 43) pan(c.width / 2 - x, c.height / 2 - y);
    }
    function probeHere(u, v, reach) {
      if (!active || !planeMap) return;
      const hit = C.probe(cut, planeMap.point(u, v), reach / planeMap.scale);
      if (!hit) {
        el('probe-note').textContent = t(
          '단면의 색 윤곽선을 눌러 보세요.',
          'Tap a coloured contour to move the probe.',
        );
        return;
      }
      reveal(hit);
      guide = true;
      select(hit, false);
    }
    const plane = el('plane');
    plane.addEventListener('click', (e) => {
      const box = plane.getBoundingClientRect();
      probeHere(
        e.clientX - box.left - plane.clientLeft,
        e.clientY - box.top - plane.clientTop,
        e.pointerType === 'touch' ? 18 : 12,
      );
    });
    plane.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === 'Enter') probeHere(plane.clientWidth / 2, plane.clientHeight / 2, Infinity);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const next = slider.valueAsNumber + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.1 : 1);
        slider.value = String(next);
        slider.dispatchEvent(new Event('input'));
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    partMenu.addEventListener('change', () => landmark(partMenu.value));
    for (const target of [slider, el('saw')])
      target.addEventListener('input', () => slideTo(target.valueAsNumber - P.center[0]));
    for (const name of ['radius', 'light'])
      el(name).addEventListener('input', (e) => {
        const val = e.target.valueAsNumber;
        if (name === 'radius') view.radius = val;
        else view.light = (val * Math.PI) / 180;
        controls();
        draw(true);
      });
    const points = new Map();
    const xy = (e) => {
      const b = canvas.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    let action = null;
    function fingers() {
      const [a, b] = points.values();
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1])];
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (!active || e.button !== 0 || points.size >= 2) return;
      const [x, y] = xy(e);
      points.set(e.pointerId, [x, y]);
      canvas.setPointerCapture(e.pointerId);
      if (points.size === 2) action = { kind: 'pinch', last: fingers(), moved: true };
      else {
        const inside = view.mode === 1 && !view.solo && view.layers[0] && camera().through(x, y);
        action = { kind: e.shiftKey ? 'pan' : inside ? 'scope' : 'orbit', x, y, moved: false };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!active || !points.has(e.pointerId) || !action) return;
      const [x, y] = xy(e);
      points.set(e.pointerId, [x, y]);
      if (action.kind === 'pinch') {
        const next = fingers(),
          [px, py, r] = action.last;
        if (r > 3 && next[2] > 3) zoom(next[2] / r, px, py);
        pan(next[0] - px, next[1] - py);
        action.last = next;
      } else {
        const dx = x - action.x,
          dy = y - action.y;
        if (!action.moved && Math.hypot(dx, dy) < 4) return;
        action.moved = true;
        action.x = x;
        action.y = y;
        if (action.kind === 'scope') moveLens(dx, dy);
        else if (action.kind === 'orbit') orbit(dx, dy);
        else pan(dx, dy);
      }
      draw(true);
    });
    function finish(e) {
      if (!points.has(e.pointerId)) return;
      const click = e.type === 'pointerup' && !action?.moved;
      points.delete(e.pointerId);
      if (points.size) {
        const [x, y] = points.values().next().value;
        action = { x, y, kind: 'pan', moved: true };
      } else {
        action = null;
        if (active && click) probe3D(...xy(e));
        if (active) draw();
      }
    }
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(key, finish);
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!active) return;
        e.preventDefault();
        zoom(Math.exp(P.clip(-e.deltaY * 0.0016, -0.45, 0.45)), ...xy(e));
        draw(true);
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      if (!active || e.ctrlKey || e.metaKey) return;
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
      if (dir) {
        const [dx, dy] = dir;
        if (e.shiftKey) moveLens(dx * 9, dy * 9);
        else orbit(dx * 12, dy * 12);
      } else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.84 : 1.19);
      else if (e.key === 'Enter') probe3D(stage.clientWidth / 2, stage.clientHeight / 2);
      else if (e.key === 'Home') reset();
      else return;
      e.preventDefault();
      e.stopPropagation();
      controls();
      draw(e.repeat);
    });
    const size = new ResizeObserver(() => {
      if (active) {
        redrawPlane();
        draw();
      }
    });
    size.observe(stage);
    size.observe(el('plane'));
    size.observe(el('profile'));
    function show(on) {
      active = on;
      if (on) {
        if (!data) {
          content(P.overview());
          refine();
        }
        redrawPlane();
        controls();
        draw();
      } else {
        points.clear();
        action = null;
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }
    return {
      show,
      dispose() {
        show(false);
        disposed = true;
        size.disconnect();
        renderer?.dispose();
      },
    };
  }
  S.PancreasLab = Object.freeze({ create });
})(globalThis.HWMStudio);
