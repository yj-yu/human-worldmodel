/* Explore the digitized field. Movement follows an annotation distance
 * parameter, with no time, velocity or flow implied. */
(function (S) {
  'use strict';
  const G = S.IsletGraph,
    Q = S.IsletSections,
    R = S.IsletGraphRender,
    V = S.WorldView;
  const um = (n) => n.toFixed(1) + ' µm';
  const button = (key, title, body = title) =>
    `<button type="button" data-ig="${key}" title="${title}" aria-label="${title}">${body}</button>`;
  function markup(t) {
    const label = t(
      '눌러 끝점 선택 · 끌거나 방향키로 회전 · Shift와 함께 끌어 이동 · 두 손가락으로 확대',
      'Tap to set a pin. Drag or use arrows to orbit. Shift-drag to pan. Pinch to zoom.',
    );
    const route = t('기록 경로', 'Traced route');
    const reset = V.icon('reset', 14);
    const pin = (key) => key.toUpperCase();
    const adjust = (key) => `<div class="ig-placement">
     ${button('edit' + key, t(pin(key) + ' 편집', 'Edit ' + pin(key)), pin(key))}
     <select id="ig-trace-${key}" aria-label="${t(pin(key) + '의 경로 번호', 'Trace for ' + pin(key))}"></select>
     <input id="ig-offset-${key}" type="range" min="0" max="100" step=".1" aria-label="${t(pin(key) + '의 경로상 위치', 'Position on trace ' + pin(key))}">
     <output id="ig-value-${key}" for="ig-offset-${key}"></output>
   </div>`;
    return `<section id="ig-main" aria-label="${t('연결 경로 3D', '3D trace network')}">
     <div class="ig-map">
       <canvas id="ig-field" tabindex="0" aria-label="${label}"></canvas>
       <canvas id="ig-wire" aria-hidden="true"></canvas>
       <span id="ig-hint" hidden></span>
       <div class="ig-pins">${button('a', t('A 위치 찍기', 'Place A'))}${button('b', t('B 위치 찍기', 'Place B'))}</div>
       <div class="ig-view">${button('out', t('축소', 'Zoom out'), '−')}${button('in', t('확대', 'Zoom in'), '+')}${button('camera', t('전체 맞춤', 'Fit field'), reset)}</div>
     </div>
     <div class="ig-strip">
        ${button('fit', t('경로 확대', 'Fit route'))}
        ${button('solo', t('선택만', 'Isolate'))}
        ${button('guide', t('안내선', 'Guide'))}
        ${button('chord', t('직선', 'Chord'))}
        ${button('junctions', t('분기점', 'Junctions'))}
        <label>${t('굵기', 'Width')}<select id="ig-width">
           <option value="1">1×</option><option value="1.5" selected>1.5×</option><option value="2">2×</option><option value="3">3×</option>
        </select></label>
     </div>
     <p id="ig-note">${label}</p>
     <div id="ig-profile-box">
       <div class="ch-line"><b>${t('기록 지름', 'Trace diameter')} · µm</b><span id="ig-current"></span></div>
       <canvas id="ig-profile" aria-label="${t('거리에 따른 지름', 'Diameter along route')}" role="img"></canvas>
       <div class="ig-seek">
         ${button('prev', t('이전 경로', 'Previous trace'), '‹')}
         <input id="ig-at" min="0" max="10000" type="range" value="5000" step="1" aria-label="${t('연결 경로를 따라 이동', 'Move along the route')}">
         ${button('next', t('다음 경로', 'Next trace'), '›')}
         <output id="ig-distance" for="ig-at"></output>
       </div>
     </div>
     <p id="ig-warning" role="status" hidden></p>
   </section>
   <section class="ch-aside" id="ig-info">
     <div class="ch-line"><h3>${t('두 지점 연결', 'Connect two pins')}</h3>
       <div class="ig-pair">${button('swap', t('A와 B 교환', 'Swap A and B'), 'A ⇄ B')}${button('reset', t('처음으로', 'Reset'), reset)}</div>
     </div>
     <div class="ig-endpoints">${adjust('a')}${adjust('b')}</div>
     <div class="ig-stats">
       <span>${route}<strong id="ig-length"></strong></span>
       <span>${t('직선거리', 'Straight')}<strong id="ig-straight"></strong></span>
       <span>${t('연결 틈', 'Gaps')}<strong id="ig-gap"></strong></span>
     </div>
     <div class="ch-line ig-popup"><span id="ig-group"></span>${button('far', t('A에서 가장 먼 끝', 'Farthest from A'))}</div>
     <div class="ig-leg">
       <select id="ig-leg" aria-label="${t('지나는 경로 목록', 'Traces along the route')}"></select>
       ${button('slice', t('여기 단면', 'Cross-section') + ' ›')}
     </div>
     <p id="ig-status" role="status"></p>
     <details><summary>${t('연결과 거리 기준', 'Connections and distances')}</summary>
       <p>${t('회전하거나 확대해도 길이는 3차원 원래 좌표에서 계산합니다. 주황색은 XML에서 이어진 중심선을 양방향으로 따라 잰 최단 경로입니다. 우측 표본 위의 선은 위치 안내용입니다.', 'Lengths use physical 3D coordinates at every zoom. Gold shows the shortest undirected path on explicit XML connections. The overlay on the tissue indicates position.')}</p>
       <p>${t('분홍 표시와 틈은 연결된 선 끝의 좌표 차이입니다. 이 거리를 경로 길이와 지름 그래프에서 제외합니다. 굵기는 보기용 배율입니다. 혈관 내경이나 혈류를 재는 기능이 아닙니다.', 'Pink marks show mismatched endpoints. Gaps are excluded from length and the diameter graph. Width is a visual scale. Neither lumen size nor blood flow was measured.')}</p>
       <p>${S.IsletGraphData.credit}</p>
     </details>
   </section>`;
  }
  function create(root, t, save, shared, refresh, section) {
    const el = (id) => root.querySelector('#ig-' + id),
      button = (id) => root.querySelector('[data-ig="' + id + '"]');
    const field = el('field'),
      plot = el('profile'),
      distance = el('at'),
      legs = el('leg');
    const sides = ['a', 'b'];
    const state = {
      a: null,
      b: null,
      width: 1.5,
      guide: true,
      solo: false,
      junctions: false,
      chord: false,
      revision: 0,
      editing: 'b',
    };
    let open = false,
      disposed = false,
      fast = false,
      gesture = null,
      playhead = null,
      timer = 0;
    const paint = S.IsletGraphPaint.renderer(field, el('wire'), plot);
    let pending = 0;
    function render() {
      pending = 0;
      if (open && !disposed) paint.draw(state, fast);
    }
    function draw(motion = false) {
      if (!open || disposed) return;
      // Invalidate the ready flag in the same turn as the camera
      // change. A pending frame still contains the previous ID map.
      field.dataset.paint = 'pending';
      fast = motion;
      clearTimeout(timer);
      if (fast) timer = setTimeout(() => draw(false), 170);
      if (!pending) pending = requestAnimationFrame(render);
    }
    const watch = new ResizeObserver(() => draw());
    watch.observe(field);
    watch.observe(plot);
    const pressed = (id, on) => button(id).setAttribute('aria-pressed', String(on));
    function choose(key) {
      state.editing = key;
      for (const k of sides) {
        pressed(k, k === key);
        pressed('edit' + k, k === key);
      }
      field.dataset.edit = key;
    }
    function cursor(d) {
      const { trip } = state;
      state.cursor = trip ? G.locate(trip, d) : null;
      state.site = (state.cursor?.point ?? state[state.editing].point).center;
      shared.probe = Q.read(Q.locate(state.site, shared.grid), shared.grid);
      refresh();
    }
    function rebuild(fraction = 0.5) {
      state.revision++;
      const { a, b } = state;
      const trip = (state.trip = G.route(a, b));
      if (!trip?.length) state.solo = false;
      for (const id of ['fit', 'solo', 'prev', 'next', 'chord']) button(id).disabled = !trip?.length;
      if (!trip?.length) state.chord = false;
      for (const k of sides) {
        const p = state[k];
        el('trace-' + k).value = String(p.edge.path);
        el('offset-' + k).value = String(p.percent);
        el('value-' + k).textContent = Number(p.percent.toFixed(1)) + '%';
        el('offset-' + k).setAttribute('aria-valuetext', um(p.d) + ' / ' + um(p.edge.length));
        field.dataset[k] = String(p.edge.path);
        button(k).textContent = k.toUpperCase() + ' · ' + p.edge.path;
      }
      el('profile-box').hidden = !trip?.length;
      el('straight').textContent = um(G.dist(a.point.center, b.point.center));
      el('length').textContent = trip ? um(trip.length) : '—';
      el('gap').textContent = trip ? trip.gap.toFixed(2) + ' µm' : '—';
      el('gap').dataset.active = String(!!trip?.gap);
      field.dataset.connected = String(!!trip);
      field.dataset.length = trip ? trip.length.toFixed(6) : '';
      field.dataset.gaps = trip ? String(trip.gaps.length) : '';
      const group = (id) => t('그룹 ', 'Group ') + id;
      el('group').textContent = trip
        ? group(a.edge.group) + ' · ' + trip.legs.length + t('개 경로', ' traces')
        : group(a.edge.group) + ' / ' + group(b.edge.group);
      el('status').textContent = trip?.length
        ? t(
            '기록된 연결만 따라갑니다. 혈류 방향이나 속도는 알 수 없습니다.',
            'Only recorded joins are used. No flow direction or speed is known.',
          )
        : trip
          ? t('기록 경로 길이가 0입니다. 한쪽 끝을 움직여 보세요.', 'Zero traced distance. Move either pin.')
          : t(
              '두 경로에 기록된 연결이 없습니다. A에서 가장 먼 끝으로 다시 연결할 수 있습니다.',
              'No connection was recorded. Choose the farthest endpoint from A to find a route.',
            );
      el('status').dataset.empty = String(!trip?.length);
      legs.replaceChildren();
      if (trip?.length) {
        legs.append(
          ...trip.legs.map(
            (l, i) => new Option(`${i + 1} / ${trip.legs.length} · № ${l.edge.path} · ${um(l.size)}`, i),
          ),
        );
      } else
        legs.add(new Option(trip ? t('기록 경로 0 µm', '0 µm traced') : t('연결 경로 없음', 'No route'), ''));
      legs.disabled = !trip?.length;
      cursor(trip ? trip.length * fraction : 0);
    }
    function placePin(key, p, advance = false) {
      el('warning').hidden = true;
      state[key] = p;
      choose(!advance ? key : key === 'a' ? 'b' : 'a');
      rebuild();
    }
    function farthest() {
      const seen = G.search(state.a);
      let far;
      for (const hit of seen.values()) if (!far || hit.cost > far.cost) far = hit;
      return G.pin(far.edge.path, far.finish ? 100 : 0);
    }
    function reset(initial) {
      state.a = G.pin(initial?.a ?? 50, initial?.from ?? 100);
      state.b = initial?.local ? farthest() : G.pin(initial?.b ?? 248, initial?.to ?? 0);
      Object.assign(state, {
        camera: R.camera(),
        width: 1.5,
        guide: true,
        chord: false,
        solo: false,
        junctions: false,
      });
      el('width').value = '1.5';
      choose('b');
      el('warning').hidden = !initial?.invalid;
      if (initial?.invalid)
        el('warning').textContent = t(
          '번호나 위치를 읽지 못해 예시를 열었습니다. “이자섬 연결 50 100% 248 0%”처럼 입력하세요.',
          'Example shown. Try “islet network 50 100% 248 0%”.',
        );
      rebuild();
    }
    function enter(initial) {
      open = true;
      shared.network = state;
      if (!state.a) {
        for (const k of sides)
          el('trace-' + k).append(
            ...G.graph().edges.map((edge) => new Option(`№ ${edge.path} · ${um(edge.length)}`, edge.path)),
          );
        reset(initial);
      } else cursor(state.cursor?.at ?? 0);
    }
    function update() {
      const { trip, cursor: at } = state;
      choose(state.editing);
      for (const k of ['solo', 'guide', 'junctions', 'chord']) pressed(k, state[k]);
      button('slice').disabled = !at;
      legs.value = trip?.length ? String(at.index) : '';
      if (at) {
        field.dataset.path = String(at.edge.path);
        field.dataset.arc = at.point.d.toFixed(6);
        field.dataset.at = at.at.toFixed(6);
        if (trip.length) {
          distance.value = String(Math.round((10000 * at.at) / trip.length));
          el('distance').textContent = um(at.at);
          distance.setAttribute('aria-valuetext', um(at.at) + ' / ' + um(trip.length));
          el('current').textContent = '№ ' + at.edge.path + ' · ' + um(at.point.diameter);
          button('prev').disabled = at.index <= 0;
          button('next').disabled = at.index >= trip.legs.length - 1;
        }
      } else {
        delete field.dataset.path;
        delete field.dataset.arc;
        delete field.dataset.at;
      }
      draw();
    }
    function trace() {
      const at = state.cursor;
      if (at) section({ path: at.edge.path, percent: Math.min(100, (100 * at.point.d) / at.edge.length) });
    }
    function leg(index) {
      const hit = state.trip?.legs[index];
      if (hit) cursor(hit.at + hit.size / 2);
    }
    function changeView(fast = false) {
      hint.hidden = true;
      state.revision++;
      draw(fast);
    }
    function zoom(factor, x = 0, y = 0) {
      const c = state.camera,
        v = paint.view();
      const next = Math.min(12, Math.max(0.42, c.zoom * factor));
      if (v) {
        const ratio = (1 - c.zoom / next) / v.unit;
        c.focus = c.focus.map((u, j) => u + ratio * (x * v.right[j] + y * v.down[j]));
      }
      c.zoom = next;
      changeView(true);
    }
    root.addEventListener('click', (e) => {
      const action = e.target.closest('[data-ig]')?.dataset.ig;
      if (!action || !open) return;
      if (sides.includes(action) || action.startsWith('edit')) {
        choose(action.at(-1));
        if (!state.trip) cursor(0);
        return;
      }
      if (action === 'reset') return reset();
      if (action === 'far') return placePin('b', farthest());
      if (action === 'swap') {
        const trip = state.trip;
        [state.a, state.b] = [state.b, state.a];
        return rebuild(trip?.length ? 1 - state.cursor.at / trip.length : 0.5);
      }
      if (action === 'prev' || action === 'next')
        return leg(state.cursor.index + (action === 'prev' ? -1 : 1));
      if (action === 'slice') return trace();
      if (action === 'out' || action === 'in') return zoom(action === 'out' ? 0.8 : 1.25);
      if (action === 'fit' || action === 'camera') {
        state.camera = R.camera(action === 'fit' ? state.trip : null);
        return changeView();
      }
      if (['solo', 'guide', 'chord', 'junctions'].includes(action)) {
        state[action] = !state[action];
        if (action === 'solo') state.revision++;
        update();
      }
    });
    for (const k of sides) {
      const input = el('offset-' + k),
        select = el('trace-' + k);
      const set = () => placePin(k, G.pin(+select.value, input.valueAsNumber));
      input.addEventListener('input', set);
      select.addEventListener('change', set);
    }
    el('width').addEventListener('change', () => {
      state.width = +el('width').value;
      changeView();
    });
    legs.addEventListener('change', () => leg(+legs.value));
    distance.addEventListener('input', () => cursor((state.trip.length * distance.valueAsNumber) / 10000));
    const position = (e) => {
      const b = field.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const touches = new Map(),
      hint = el('hint');
    function cluster() {
      const [[x, y], [u, v]] = touches.values();
      return {
        x: (x + u) / 2 - field.clientWidth / 2,
        y: (y + v) / 2 - field.clientHeight / 2,
        separation: Math.max(2, Math.hypot(x - u, y - v)),
      };
    }
    function pickAt(x, y, radius) {
      if (pending) {
        cancelAnimationFrame(pending);
        render();
      }
      return paint.pick(x, y, radius);
    }
    function hover(e) {
      hint.hidden = true;
      if (e.pointerType === 'touch' || e.buttons || !open) return;
      const [x, y] = position(e),
        point = pickAt(x, y, 3);
      if (!point) return;
      hint.textContent = '№ ' + point.edge.path + ' · ' + um(point.d) + ' / ' + um(point.edge.length);
      hint.hidden = false;
      hint.style.left = Math.max(4, Math.min(field.clientWidth - hint.offsetWidth - 5, x + 11)) + 'px';
      hint.style.top = field.offsetTop + Math.max(4, y > 60 ? y - 35 : y + 17) + 'px';
    }
    field.addEventListener('pointerleave', () => (hint.hidden = true));
    field.addEventListener('pointerdown', (e) => {
      if (!open || touches.size >= 2 || e.button !== 0 || !paint.view()) return;
      hint.hidden = true;
      const [x, y] = position(e);
      touches.set(e.pointerId, [x, y]);
      field.setPointerCapture(e.pointerId);
      const c = state.camera,
        v = R.frame(field.clientWidth, field.clientHeight, c);
      if (touches.size === 2) gesture = { pinch: cluster(), c, v, moved: true };
      else {
        // Retain the hit under the press, even if a higher resolution
        // redraw settles while the pointer is held over two tubes.
        const pin = pickAt(x, y, e.pointerType === 'touch' ? 10 : 3);
        gesture = { id: e.pointerId, x, y, moved: false, c, pan: e.shiftKey, v, pin };
      }
    });
    field.addEventListener('pointermove', (e) => {
      if (!open || !gesture) return hover(e);
      if (!touches.has(e.pointerId)) return;
      const [x, y] = position(e),
        { c, v, pinch, pan } = gesture;
      touches.set(e.pointerId, [x, y]);
      if (pinch) {
        const now = cluster();
        const zoom = Math.max(0.42, Math.min(12, (c.zoom * now.separation) / pinch.separation));
        const dx = pinch.x - (now.x * c.zoom) / zoom,
          dy = pinch.y - (now.y * c.zoom) / zoom;
        state.camera = {
          ...c,
          zoom,
          focus: c.focus.map((u, j) => u + (dx * v.right[j] + dy * v.down[j]) / v.unit),
        };
        return changeView(true);
      }
      const dx = x - gesture.x,
        dy = y - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
      gesture.moved = true;
      if (pan)
        state.camera = {
          ...c,
          focus: c.focus.map((s, i) => s - (dx * v.right[i] + dy * v.down[i]) / v.unit),
        };
      else
        state.camera = {
          ...c,
          yaw: c.yaw + dx * 0.009,
          pitch: Math.max(-1.56, Math.min(1.56, c.pitch + dy * 0.009)),
        };
      changeView(true);
    });
    function finish(e) {
      if (!open || !gesture || !touches.delete(e.pointerId)) return;
      if (touches.size) {
        const [[id, [x, y]]] = touches;
        const c = state.camera;
        gesture = { id, x, y, moved: true, c, v: R.frame(field.clientWidth, field.clientHeight, c) };
        return;
      }
      const click = !gesture.moved && e.type === 'pointerup';
      const { pin } = gesture;
      gesture = null;
      if (!click) return draw();
      if (pin) placePin(state.editing, pin, true);
    }
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'])
      field.addEventListener(kind, finish);
    field.addEventListener(
      'wheel',
      (e) => {
        if (!open) return;
        const [x, y] = position(e);
        zoom(
          Math.exp(Math.max(-0.34, Math.min(0.34, -e.deltaY * 0.0015))),
          x - field.clientWidth / 2,
          y - field.clientHeight / 2,
        );
        e.preventDefault();
        e.stopPropagation();
      },
      { passive: false },
    );
    field.addEventListener('keydown', (e) => {
      if (!open || e.altKey || e.ctrlKey || e.metaKey) return;
      const c = state.camera;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') c.yaw += (e.key === 'ArrowLeft' ? -1 : 1) * 0.13;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        c.pitch = Math.max(-1.56, Math.min(1.56, c.pitch + (e.key === 'ArrowUp' ? -1 : 1) * 0.13));
      else if (e.key === '0') state.camera = R.camera();
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.8 : 1.25);
      else if (e.key === 'Enter') trace();
      else return;
      e.preventDefault();
      e.stopPropagation();
      changeView(e.repeat);
    });
    function seek(e) {
      if (!open || playhead !== e.pointerId || !state.trip?.length) return;
      const b = plot.getBoundingClientRect();
      const ratio = (e.clientX - b.left - 38) / (b.width - 53);
      cursor(state.trip.length * ratio);
    }
    plot.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !open || playhead !== null) return;
      playhead = e.pointerId;
      plot.setPointerCapture(e.pointerId);
      seek(e);
    });
    plot.addEventListener('pointermove', seek);
    plot.addEventListener('lostpointercapture', () => (playhead = null));
    function close() {
      if (!open) return;
      open = false;
      gesture = playhead = null;
      touches.clear();
      hint.hidden = true;
      shared.network = null;
      clearTimeout(timer);
      cancelAnimationFrame(pending);
      pending = 0;
      delete field.dataset.paint;
      paint.clear();
    }
    return {
      enter,
      close,
      update,
      place(site) {
        const nearest = Q.nearest(site),
          edge = G.graph().lookup.get(nearest.path);
        const d = S.IsletTrace.distance(edge.line, nearest);
        placePin(state.editing, G.pin(edge.path, Math.min(100, (100 * d) / edge.length)), true);
      },
      csv() {
        const { a, b, trip, cursor } = state;
        const body = G.csv(a, b, trip, cursor?.at);
        save(
          new Blob([body], { type: 'text/csv;charset=utf-8' }),
          'islet-network-' + a.edge.path + '-' + b.edge.path + '.csv',
        );
      },
      dispose() {
        disposed = true;
        close();
        watch.disconnect();
      },
    };
  }
  S.IsletNetwork = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
