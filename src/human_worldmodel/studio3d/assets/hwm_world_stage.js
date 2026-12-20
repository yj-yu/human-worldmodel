/* Whole-body stage. All pointer and annotation coordinates are CSS pixels. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const { icon, btn, tool, metricLayer, scales, palette, unit } = S.WorldView;
  const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const order = [0, 1, 2, 3, 5, 6, 7, 4];
  function initial() {
    return {
      view: B.initialView(),
      levels: B.presets.state.slice(),
      preset: 'state',
      reveal: true,
      cut: 0,
      part: null,
      focus: -1,
      delta: false,
      pan: false,
      labels: true,
      solo: null,
      motion: null,
      beat: 0,
      breath: 0.38,
      zoomed: false,
    };
  }
  function signalKeys(st) {
    const keys = [...B.metrics];
    // The skeleton is a stationary anatomical landmark. Neither physical
    // loading nor a change in bone biology is inferred from energy use.
    keys[2] = null;
    keys[metricLayer[st.metric]] = st.metric;
    return keys;
  }
  function layers(st) {
    const { t, name } = st.l;
    const keys = signalKeys(st);
    const preset = (key) =>
      btn(
        'preset-' + key,
        name(key === 'skeleton' ? 'bone' : key),
        '',
        'w-chip',
        `aria-pressed="${key === st.preset}"`,
      );
    const solo = t('이 레이어만 보기', 'Isolate layer'),
      restore = t('조합 복원', 'Restore layers');
    return `<div class="w-row w-head"><h2>${t('보는 방식', 'View presets')}</h2>${btn('preset-state', t('처음으로', 'Reset'), icon('reset', 14) + t('초기화', 'Reset'), 'w-text-button')}</div>
      <div class="w-presets">${Object.keys(B.presets).map(preset).join('')}</div>
      <div class="w-row w-head"><h2>${t('레이어 불투명도', 'Layer opacity')}</h2>${btn('blend', t('부위별 투시', 'Anatomical reveal'), '', 'w-chip', `aria-pressed="${st.reveal}"`)}</div>
      ${st.reveal ? `<label class="w-cut">${t('골격', 'Bone')}<input id="w-cut" type="range" min="-380" max="380" step="5" value="${Math.round(st.cut * 1000)}" aria-label="${t('투시 경계 이동', 'Move reveal boundary')}">${t('근육', 'Muscle')}</label>` : ''}
      <div class="w-tissues">${order
        .map((i) => {
          const label = name(B.keys[i]),
            pct = Math.round(st.levels[i] * 100),
            key = keys[i];
          return `<div class="w-tissue" data-tissue-row="${i}" style="--tone:${B.colors[i]}">
          <div class="w-row">
            ${btn('toggle-' + i, label, icon(pct ? 'show' : 'hide', 17) + label, 'w-layer-label', `aria-pressed="${!!pct}"`)}
            ${btn('solo-' + i, st.solo?.index === i ? restore : solo, st.solo?.index === i ? t('복원', 'Restore') : t('단독', 'Solo'), 'w-only', `aria-pressed="${st.solo?.index === i}"`)}
          </div>
          <div class="w-row">
           <input aria-label="${label + ' ' + t('불투명도', 'opacity')}" type="range" min="0" max="100" step="1" value="${pct}" data-opacity="${i}">
           <output>${pct}%</output>
          </div>
          ${st.delta ? (key ? `<button class="w-correlate" type="button" data-w="metric-${key}">${name(key)} <span data-change="${key}"></span> ${unit(key)}</button>` : `<small>${t('고정 해부 기준', 'Static reference')}</small>`) : ''}
        </div>`;
        })
        .join('')}</div>
      <p class="w-note">${t('투시를 켜면 장기가 보이도록 부위별로 투명도를 조절합니다. 색은 레이어와 연결한 전신 수치입니다. 국소 측정값은 제공하지 않습니다.', 'Reveal adjusts opacity by region to show organs. Colors refer to linked whole-body metrics. Local measurements are unavailable.')}</p>`;
  }
  function stage(host, st, actions) {
    const $ = (id) => host.querySelector('#w-' + id);
    const { t, name, ko } = st.l;
    const el = $('surface');
    const body = B.create(el, {
      fallback: () => actions.toast(t('기본 3D 보기로 전환했습니다.', 'Switched to software 3D.')),
    });
    if (st.motion == null)
      st.motion = !body.info().software && !root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointers = new Map();
    let projection,
      frameId = 0,
      finishTimer = 0,
      coarse = false,
      dragged = false,
      start,
      lastTap = null,
      disposed = false,
      last = 0,
      drawn = 0;
    let pinsKey = '',
      lastYaw = NaN,
      fitted = null;
    const button = (key) => host.querySelector('[data-w="' + key + '"]');
    const set = (key, v) => button(key).setAttribute('aria-pressed', String(v));
    const setLabel = (key, label) => {
      const b = button(key);
      b.title = label;
      b.setAttribute('aria-label', label);
    };
    const scenes = [
      'system-integumentary',
      'system-muscular',
      'system-skeletal',
      'brain',
      'system-digestive',
      'lungs',
      'heart',
      'system-cardiovascular',
    ];
    function status() {
      $('preset-name').textContent = name(st.preset === 'skeleton' ? 'bone' : st.preset);
      set('difference', st.delta);
      set('natural', !st.delta);
      set('pan', st.pan);
      set('labels', st.labels);
      set('motion', st.motion);
      set('expand', st.expanded);
      setLabel('expand', st.expanded ? t('패널 표시', 'Show panels') : t('화면 확장', 'Expand view'));
      el.dataset.pan = String(st.pan);
      host.querySelector('.w-guide').innerHTML = st.delta
        ? `<span class="w-cool">${t('감소', 'Less')}</span><i></i><span class="w-warm">${t('증가', 'More')}</span> · ${t('기준 대비 · 지표별 척도', 'vs reference · per metric')}`
        : st.pan
          ? t('드래그로 이동 · 휠이나 두 손가락으로 확대', 'Drag to pan · Scroll or pinch to zoom')
          : t('드래그로 회전 · 두 번 눌러 확대', 'Drag to rotate · Double-tap to zoom');
      selected();
    }
    function selected() {
      const p = st.part;
      $('part').hidden = !p;
      if (!p) return;
      const heading = ko ? p.ko : p.name;
      $('part').innerHTML = `<div class="w-part-title"><strong></strong><small></small></div>
        ${tool('center-part', t('구조를 화면 중앙에 확대', 'Frame structure'), 'targets')}
        ${btn('detail', t('아틀라스에서 열기', 'View in atlas'), icon('cube', 16) + `<span>${t('상세', 'Atlas')}</span>`, 'w-add')}
        ${tool('deselect', t('선택 해제', 'Clear selection'), 'close')}`;
      $('part').querySelector('strong').textContent = heading;
      $('part').querySelector('small').textContent = [name(B.keys[p.layer]), p.fma, p.key].join(' · ');
    }
    function makePins() {
      const keys = signalKeys(st);
      const pts = [
        [5, 'lung-right-upper', 0, -0.043],
        [6, 'FJ2428', 1, -0.006],
        [4, 'FJ2564', 0, 0.094],
        [1, 'FJ1433M', 1, 0.044],
      ];
      if (st.metric === 'pressure') pts[0] = [3, 'FJ1833', 0, 0.041];
      if (metricLayer[st.metric] === 7) pts[3] = [7, 'FJ2103', 1, 0];
      if (metricLayer[st.metric] === 0) pts[3] = [0, null, 1, 0.02];
      const coords = pts.filter(([i]) => st.levels[i] > 0.035);
      const signature = coords.map(([i, part]) => keys[i] + part).join('|');
      if (signature === pinsKey) return;
      pinsKey = signature;
      const pins = $('pins'),
        leaders = $('leaders');
      pins.innerHTML = '';
      leaders.innerHTML = '';
      for (const [i, p, side, offset] of coords) {
        const k = keys[i],
          tone = palette[k];
        const label = name(k);
        pins.insertAdjacentHTML(
          'beforeend',
          btn(
            'metric-' + k,
            label,
            `<small>${label}</small><span><b data-w-read="${k}"></b> <em>${unit(k)}</em></span><span class="w-diff" data-change="${k}"></span>`,
            'w-pin ' + (side ? 'w-east' : 'w-west'),
            `style="--tone:${tone}" data-anchor="${p || ''}" data-offset="${offset}" data-side="${side}"`,
          ),
        );
        leaders.insertAdjacentHTML(
          'beforeend',
          `<g stroke="${tone}" fill="none"><path opacity=".68"/><circle r="6" opacity=".48"/><circle r="2.6" fill="${tone}" stroke="none"/></g>`,
        );
      }
    }
    function position() {
      if (!projection) return;
      const { width: w, height: h, project } = projection;
      const invisible = !st.labels || coarse || st.view.zoom > 1.57 || h < 247 || w < 273;
      $('leaders').hidden = invisible;
      $('pins').hidden = invisible;
      // hidden is not reflected for SVG in some browsers.
      $('leaders').style.display = invisible ? 'none' : 'block';
      const phi = (st.view.yaw * 180) / Math.PI;
      const face = Math.round(((phi % 360) + 360) / 90) % 4;
      if (phi !== lastYaw) {
        lastYaw = phi;
        $('axis').innerHTML =
          `<i style="transform:rotate(${-phi}deg)"></i>${t(['정면', '좌측', '후면', '우측'], ['Front', 'Left', 'Back', 'Right'])[face]}`;
      }
      if (invisible) return;
      const pins = $('pins').children,
        lines = $('leaders').children;
      const lastY = [-100, -100];
      for (let j = 0; j < pins.length; j++) {
        const pin = pins[j],
          group = lines[j],
          side = Number(pin.dataset.side);
        const xyz = body.find(pin.dataset.anchor)?.bounds.center || [0.181, 0.657, 0.016];
        const [targetX, targetY] = project(xyz);
        const W = pin.offsetWidth,
          H = pin.offsetHeight;
        const left = pin.offsetLeft;
        const y = clip(
          Math.max(lastY[side] + H + 6, targetY + Number(pin.dataset.offset) * h),
          H / 2 + (h < 310 ? 32 : 42),
          h - H / 2 - 2,
        );
        const hide = targetY < 0 || targetY > h || targetX < 0 || targetX > w || y < lastY[side] + H + 4;
        pin.style.visibility = hide ? 'hidden' : 'visible';
        group.style.display = hide ? 'none' : '';
        if (hide) continue;
        lastY[side] = y;
        pin.style.top = y - H / 2 + 'px';
        const sx = left + (side ? 0 : W),
          ex = sx + (targetX - sx) * 0.49;
        group.children[0].setAttribute('d', `M${sx} ${y}H${ex}L${targetX} ${targetY}`);
        for (let k = 1; k <= 2; k++) {
          group.children[k].setAttribute('cx', targetX);
          group.children[k].setAttribute('cy', targetY);
        }
      }
    }

    function render() {
      if (!st.active || disposed || !el.clientWidth || !el.clientHeight) return;
      const { current, base } = st.result;
      const effects = signalKeys(st).map((k) =>
        k ? clip((current.data[k][st.minute] - base.data[k][st.minute]) / scales[k], -1, 1) : 0,
      );
      projection = body.draw(
        st.view,
        {
          levels: st.levels,
          effects,
          delta: st.delta,
          focus: st.focus,
          part: st.part?.id || 0,
          cut: st.cut,
          reveal: st.reveal,
          beat: st.beat,
          breath: st.breath,
        },
        coarse,
      );
      position();
    }
    function tick(now) {
      frameId = 0;
      if (!st.active || st.suspended || document.hidden || disposed || !st.motion || coarse) return;
      const delta = last ? Math.min((now - last) / 1000, 0.35) : 0;
      last = now;
      const { data } = st.result.current;
      st.beat = (st.beat + (delta * data.hr[st.minute]) / 60) % 1;
      st.breath = (st.breath + (delta * data.breaths[st.minute]) / 60) % 1;
      if (now - drawn > (body.info().software ? 220 : 34)) {
        drawn = now;
        render();
      }
      frameId = requestAnimationFrame(tick);
    }
    function startMotion() {
      if (st.motion && !st.suspended && !frameId && st.active && !document.hidden && !disposed) {
        last = 0;
        frameId = requestAnimationFrame(tick);
      }
    }
    function sync() {
      status();
      makePins();
      render();
      startMotion();
    }
    function move(end = false) {
      coarse = !end;
      if (finishTimer) clearTimeout(finishTimer);
      if (!end) finishTimer = setTimeout(() => move(true), 165);
      render();
      if (end) startMotion();
    }
    function reset() {
      fitted = null;
      st.view = B.initialView();
      st.pan = false;
      st.part = null;
      st.focus = -1;
      sync();
    }
    function zoom(factor, x = el.clientWidth / 2, y = el.clientHeight / 2) {
      if (!projection) return;
      const v = st.view,
        k = clip(v.zoom * factor, 0.65, 18) / v.zoom;
      v.x += ((x - el.clientWidth / 2) / projection.scale) * (1 / k - 1);
      v.y -= ((y - el.clientHeight / 2) / projection.scale) * (1 / k - 1);
      v.zoom *= k;
      fitted = null;
    }
    function centerPart(p) {
      if (!p || !projection) return;
      if (p.layer === 0) return reset();
      const v = st.view;
      const point = B.frame({ ...v, x: 0, y: 0 }, el.clientWidth, el.clientHeight);
      const [x, y] = point.project(p.bounds.center);
      v.x = (el.clientWidth / 2 - x) / point.scale;
      v.y = (y - el.clientHeight / 2) / point.scale;
      v.zoom = clip(
        (((0.55 * Math.min(el.clientWidth, el.clientHeight)) / point.scale) * v.zoom) / p.bounds.maxExtent,
        1.35,
        13,
      );
      fitted = p;
      move(true);
    }
    const point = (e) => {
      const box = el.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    function pick(x, y) {
      if (coarse) move(true);
      const p = body.pick(x, y);
      st.part = p;
      st.focus = p?.layer ?? -1;
      if (p) {
        const metric = signalKeys(st)[p.layer];
        if (metric) actions.metric(metric, false);
      }
      selected();
      render();
      return p;
    }
    function turn(dx, dy) {
      const v = st.view;
      v.yaw = (v.yaw + dx) % (Math.PI * 2);
      v.pitch = clip(v.pitch + dy, -1.38, 1.38);
      if (fitted) {
        const p = B.frame({ ...v, x: 0, y: 0 }, el.clientWidth, el.clientHeight);
        const [x, y] = p.project(fitted.bounds.center);
        v.x = (el.clientWidth / 2 - x) / p.scale;
        v.y = (y - el.clientHeight / 2) / p.scale;
      }
    }
    function pan(dx, dy) {
      fitted = null;
      if (!projection) return;
      st.view.x = clip(st.view.x + dx / projection.scale, -1.15, 1.15);
      st.view.y = clip(st.view.y - dy / projection.scale, -1.15, 1.15);
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 2) return;
      el.setPointerCapture(e.pointerId);
      start = point(e);
      pointers.set(e.pointerId, start);
      dragged = pointers.size > 1;
      el.classList.add('w-held');
    });
    el.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev || !projection) return;
      const pos = point(e);
      if (!dragged && distance(pos, start) < 4) return;
      dragged = true;
      const dx = pos[0] - prev[0],
        dy = pos[1] - prev[1];
      if (pointers.size === 2) {
        const other = Array.from(pointers.values()).find((p) => p !== prev);
        if (!other) return;
        const ratio = Math.max(5, distance(other, pos)) / Math.max(5, distance(other, prev));
        zoom(ratio, (other[0] + prev[0]) / 2, (other[1] + prev[1]) / 2);
        pan(dx / 2, dy / 2);
      } else if (st.pan || e.shiftKey || e.buttons & 6) pan(dx, dy);
      else turn(-dx * 0.012, -dy * 0.009);
      pointers.set(e.pointerId, pos);
      move();
    });
    function release(e) {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      el.classList.remove('w-held');
      if (dragged || e.type !== 'pointerup') {
        lastTap = null;
        if (coarse) move(true);
        return;
      }
      const pos = point(e);
      if (lastTap && performance.now() - lastTap.at < 420 && distance(lastTap.pos, pos) < 22) {
        if (st.view.zoom > 1.9) reset();
        else if (st.part && st.part.layer !== 0) centerPart(st.part);
        else {
          zoom(2.6, ...pos);
          move(true);
        }
        lastTap = null;
      } else {
        pick(...pos);
        lastTap = { pos, at: performance.now() };
      }
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, release);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const speed = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
        zoom(Math.exp(clip(-e.deltaY * speed * (e.ctrlKey ? 0.009 : 0.00155), -0.46, 0.46)), ...point(e));
        move();
      },
      { passive: false },
    );
    el.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === '0') {
        reset();
        return;
      }
      if (['=', '+', '-'].includes(k)) zoom(k === '-' ? 0.8 : 1.25);
      else if (k.startsWith('Arrow')) {
        const dx = Number(k === 'ArrowRight') - Number(k === 'ArrowLeft');
        const dy = Number(k === 'ArrowDown') - Number(k === 'ArrowUp');
        if (e.shiftKey || st.pan) pan(dx * 25, dy * 25);
        else turn(-0.15 * dx, -0.12 * dy);
      } else return;
      e.preventDefault();
      move();
    });
    function preset(k) {
      st.levels = B.presets[k].slice();
      st.reveal = k === 'state';
      st.cut = 0;
      st.preset = k;
      st.part = null;
      st.solo = null;
      st.focus = -1;
      if (['deep', 'circulation'].includes(k) && st.view.zoom < 1.1 && k === 'deep') {
        st.view = { ...B.initialView(), zoom: 1.89, y: -0.369 };
      } else if (fitted || k === 'state' || st.view.zoom > 1.65) {
        st.view = B.initialView();
      }
      fitted = null;
    }
    function custom() {
      st.solo = null;
      st.preset = 'custom';
      st.part = null;
      st.focus = -1;
    }
    function slider(input) {
      if (input.id === 'w-cut') st.cut = Number(input.value) / 1000;
      else if (input.hasAttribute('data-opacity')) {
        const i = Number(input.dataset.opacity);
        const row = input.closest('[data-tissue-row]');
        custom();
        st.levels[i] = Number(input.value) / 100;
        row.querySelector('output').textContent = input.value + '%';
        const toggle = row.querySelector('.w-layer-label');
        toggle.setAttribute('aria-pressed', String(st.levels[i] > 0));
        toggle.querySelector('svg').outerHTML = icon(st.levels[i] ? 'show' : 'hide', 17);
        $('preset-name').textContent = name('custom');
        for (const b of $('layers').querySelectorAll('.w-presets button,.w-only'))
          b.setAttribute('aria-pressed', 'false');
        makePins();
        selected();
        actions.values();
      } else return false;
      render();
      return true;
    }
    function command(k) {
      if (k === 'home') reset();
      else if (k === 'zoom-in' || k === 'zoom-out') {
        zoom(k === 'zoom-in' ? 1.37 : 1 / 1.37);
        move(true);
      } else if (k === 'center-part') centerPart(st.part);
      else if (k === 'detail' && st.part) {
        const p = st.part;
        location.hash = p.key.startsWith('lung-') ? 'lungs' : p.layer === 0 ? scenes[0] : p.key;
      } else if (k === 'deselect') {
        st.part = null;
        st.focus = -1;
        fitted = null;
      } else if (k === 'turn') turn(Math.PI * 0.5, 0);
      else if (k === 'natural' || k === 'difference') st.delta = k === 'difference';
      else if (k === 'blend') {
        custom();
        st.reveal = !st.reveal;
      } else if (k === 'labels' || k === 'pan' || k === 'motion') st[k] = !st[k];
      else if (k === 'expand') st.expanded = !st.expanded;
      else if (k.startsWith('preset-')) preset(k.slice(7));
      else if (k.startsWith('toggle-')) {
        const i = Number(k.slice(7));
        custom();
        st.levels[i] = st.levels[i] ? 0 : 1;
      } else if (k.startsWith('solo-')) {
        const i = Number(k.slice(5));
        const before = st.solo || {
          levels: st.levels.slice(),
          preset: st.preset,
          reveal: st.reveal,
          view: { ...st.view },
        };
        if (st.solo?.index === i) {
          Object.assign(st, {
            levels: before.levels,
            preset: before.preset,
            reveal: before.reveal,
            view: before.view,
            solo: null,
            focus: -1,
            part: null,
          });
        } else {
          st.solo = { ...before, index: i };
          st.levels = B.keys.map((_, k) => Number(i === k));
          st.preset = 'custom';
          st.reveal = false;
          st.focus = i;
          st.part = null;
          st.view = B.initialView();
          if (i === 6) centerPart(body.find('FJ2428'));
          if (i === 3) st.view = { ...st.view, zoom: 3.5, y: -0.74 };
          if (i === 4) st.view = { ...st.view, zoom: 2.15, y: -0.285 };
          if (i === 5) st.view = { ...st.view, zoom: 3.1, y: -0.485 };
          actions.layer(i);
        }
        fitted = null;
      } else return false;
      return true;
    }
    const resize = new ResizeObserver(() => {
      // The initial observation normally follows an already sized sync().
      if (
        st.active &&
        !disposed &&
        (projection?.width !== el.clientWidth || projection?.height !== el.clientHeight)
      )
        render();
    });
    resize.observe(el);
    return {
      sync,
      command,
      slider,
      render,
      startMotion,
      makePins,
      info: body.info,
      dispose() {
        disposed = true;
        resize.disconnect();
        cancelAnimationFrame(frameId);
        clearTimeout(finishTimer);
        body.dispose();
      },
    };
  }
  S.WorldStage = Object.freeze({ initial, layers, stage, signalKeys });
})(globalThis);
