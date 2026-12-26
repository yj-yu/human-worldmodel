/* Edit one uncommitted circuit in two views. The small diagram uses
 * its SVG transform. The full editor uses the live camera's floor ray.
 * Nothing in this controller moves the avatar or advances the day. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap,
    V = S.HomeView;
  function create(scope, t, change, redraw) {
    const get = (id) => scope.querySelector('#hm-' + id);
    const board = get('course-board'),
      tile = board.parentElement,
      pins = get('course-pins'),
      lines = get('course-line'),
      help = get('course-help'),
      tools = get('course-tools'),
      expand = get('course-expand'),
      panel = get('stroll');
    const [x0, z0, x1, z1] = M.inset(true);
    const small = pins.getAttribute('viewBox');
    const moves = [];
    let points = [],
      cursor = M.spawn.slice(),
      showCursor = false,
      problem = '',
      drag = null,
      consume = false,
      large = false,
      lens = null,
      last = null;
    function project(p) {
      if (!lens) return p;
      const [x, y] = lens.view.project([p[0], 0, p[1]]);
      return [(x - lens.x) / lens.unit, (y - lens.y) / lens.unit];
    }
    function pick(e) {
      if (large) {
        if (!lens) return null;
        const outer = scope.getBoundingClientRect();
        return lens.view.ground(e.clientX - outer.left, e.clientY - outer.top);
      }
      const matrix = pins.getScreenCTM();
      if (!matrix) return null;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      return [q.x, q.y];
    }
    function paint() {
      if (large && !lens) return;
      const scale = lens ? Math.max(0.55, Math.min(1.2, 53 / lens.unit)) : 1;
      const mark = (q, i) => {
        const [x, y] = project(q);
        const color = M.outside(q) ? '#ffd082' : '#90ffdf';
        const held = i === drag?.i;
        return `<g transform="translate(${x} ${y}) scale(${scale})" data-pin="${i + 1}" opacity="${held ? 0.5 : 1}">
          <circle cy=".035" r=".415" fill="#06181f" opacity=".35"/>
          <circle r=".345" stroke="#102631" stroke-width=".10" fill="${color}"/>
          <text y=".143" font-size=".412" font-weight="800" text-anchor="middle" fill="#102631">${i + 1}</text>
        </g>`;
      };
      const [x, y] = project(cursor);
      const cross =
        showCursor || drag
          ? `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke-linecap="round">
          <circle r=".34" stroke="#0c1f2a" stroke-width=".085"/>
          <g stroke="${blocked(cursor, drag?.i) ? '#ff8870' : '#f7fffd'}" stroke-width=".05">
            <circle r=".34"/><path d="M-.22 0h.44M0 -.22v.44"/>
          </g>
        </g>`
          : '';
      pins.innerHTML = points.map(mark).join('') + cross;
    }
    function route() {
      if (large && !lens) return;
      lines.innerHTML = last ? V.courseLine(last.start, last.walk, last.approach, project) : '';
    }
    function cue() {
      const n = points.length;
      get('course-count').textContent = t('경유지 ', 'Pins ') + n + ' / ' + M.waypointLimit;
      get('pin-undo').disabled = !moves.length;
      get('pin-clear').disabled = !n;
      const hint =
        n === 0
          ? t('빈 바닥을 두 곳 이상 누르세요.', 'Tap two or more clear spots on the floor.')
          : n === 1
            ? t('두 번째 지점을 누르면 경로가 보입니다.', 'Tap a second point to see the route.')
            : large
              ? t(
                  '숫자를 끌어 옮기세요. 순서대로 반복해 걷습니다.',
                  'Drag a number to move it. Walk the points in order, then repeat.',
                )
              : t('표시한 순서대로 반복해서 걷습니다.', 'Walk the points in order, then repeat.');
      help.textContent = problem || hint;
      help.dataset.invalid = String(!!problem);
      paint();
    }
    function blocked(q, ignore) {
      if (!M.free(q, M.radius, 100))
        return t('가구와 벽을 피해 빈 바닥을 누르세요.', 'Pick clear floor away from furniture and walls.');
      if (points.some((p, i) => i !== ignore && M.dist(q, p) < 0.65))
        return t('다른 점과 65 cm 이상 띄워 주세요.', 'Leave at least 65 cm between points.');
      return '';
    }
    function update(next, remember = true) {
      if (remember) {
        moves.push(points);
        if (moves.length > 40) moves.shift();
      }
      points = next;
      problem = '';
      showCursor = false;
      change();
    }
    function put(q, index = null) {
      if (!q) return;
      q = q.map((v) => Math.round(v * 1000) / 1000);
      cursor = q;
      problem =
        index === null && points.length >= M.waypointLimit
          ? t('여덟 곳까지 정할 수 있습니다.', 'Up to eight points fit on a route.')
          : blocked(q, index);
      if (problem) {
        showCursor = true;
        cue();
        return;
      }
      const next = points.slice();
      next[index ?? points.length] = q;
      update(next);
    }
    function hit(e) {
      const matrix = pins.getScreenCTM();
      if (!matrix) return -1;
      let best = -1,
        r = Math.max(15, Math.min(22, (lens?.unit || 0) * 0.33));
      points.forEach((p, i) => {
        const a = new DOMPoint(...project(p)).matrixTransform(matrix);
        const d = Math.hypot(a.x - e.clientX, a.y - e.clientY);
        if (d < r) {
          r = d;
          best = i;
        }
      });
      return best;
    }
    board.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      consume = false;
      if (!large || !lens) return;
      const i = hit(e);
      if (i === -1) return;
      board.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, i, startX: e.clientX, startY: e.clientY };
      cursor = points[i];
      showCursor = false;
      consume = true;
      board.dataset.drag = 'true';
      paint();
    });
    board.addEventListener('pointermove', (e) => {
      if (!large || !lens) return;
      if (!drag) {
        if (e.pointerType === 'mouse') board.dataset.pin = String(hit(e) >= 0);
        return;
      }
      if (drag.id !== e.pointerId) return;
      const q = pick(e);
      if (q) {
        cursor = q;
        const issue = blocked(q, drag.i);
        help.textContent =
          issue ||
          drag.i + 1 + ' · ' + V.placeName(q, t) + ' · ' + q.map((n) => n.toFixed(2)).join(', ') + ' m';
        help.dataset.invalid = String(!!issue);
        paint();
      }
    });
    function drop(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { i, startX, startY } = drag;
      drag = null;
      delete board.dataset.drag;
      if (e.type === 'pointerup' && Math.hypot(e.clientX - startX, e.clientY - startY) > 4) {
        const q = pick(e);
        if (q && M.dist(points[i], q) > 0.06) return put(q, i);
      }
      cue();
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
      board.addEventListener(name, drop);
    board.addEventListener('click', (e) => {
      if (e.detail && consume) {
        consume = false;
        return;
      }
      put(e.detail ? pick(e) : cursor);
    });

    board.addEventListener('keydown', (e) => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!Object.hasOwn(delta, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const d = delta[e.key],
        step = e.shiftKey ? 0.05 : 0.25;
      cursor = [
        Math.max(x0, Math.min(x1, cursor[0] + d[0] * step)),
        Math.max(z0, Math.min(z1, cursor[1] + d[1] * step)),
      ];
      showCursor = true;
      problem = '';
      cue();
      help.textContent =
        (!blocked(cursor)
          ? V.placeName(cursor, t) + t(' · Enter로 추가', ' · Enter to add')
          : t('막힌 위치', 'Blocked')) +
        ' · ' +
        cursor.map((v) => v.toFixed(2)).join(', ') +
        ' m';
    });

    get('pin-clear').addEventListener('click', () => {
      if (points.length) update([]);
    });
    get('pin-undo').addEventListener('click', () => {
      if (moves.length) update(moves.pop(), false);
    });
    function selection(active) {
      get('course-key').hidden = active;
      board.hidden = tools.hidden = !active;
      pins.toggleAttribute('hidden', !active);
      if (!active) return null;
      cue();
      return points.map((p) => p.slice());
    }
    function path(data) {
      last = data;
      route();
    }
    function bounds(value) {
      for (const svg of [pins, lines]) svg.setAttribute('viewBox', value);
    }
    function label() {
      expand.textContent = large ? t('작게', 'Shrink') : t('크게 편집', 'Enlarge');
      expand.setAttribute('aria-expanded', String(large));
    }
    label();
    function mode(active) {
      if (active === large) return;
      drag = null;
      consume = false;
      delete board.dataset.pin;
      delete board.dataset.drag;
      large = active;
      lens = null;
      tile.removeAttribute('data-ready');
      scope.toggleAttribute('data-drawing', large);
      if (large) {
        get('sheet').before(tile);
        get('sheet').scrollTop = 0;
      } else {
        panel.insertBefore(tile, tools);
        bounds(small);
        route();
      }
      label();
      cue();
      redraw();
      if (large) board.focus({ preventScroll: true });
    }
    expand.addEventListener('click', () => mode(!large));
    function frame() {
      const outer = scope.getBoundingClientRect(),
        box = tile.getBoundingClientRect();
      return { x: box.left - outer.left, y: box.top - outer.top, width: box.width, height: box.height };
    }
    function align(view, box) {
      // SVG distances are in metres at the centre of the room. Project
      // each endpoint separately to keep perspective at both edges.
      const unit = Math.max(1, Math.abs(view.project([1, 0, 0])[0] - view.project([0, 0, 0])[0]));
      lens = { ...box, view, unit };
      bounds(`0 0 ${box.width / unit} ${box.height / unit}`);
      paint();
      route();
      tile.dataset.ready = 'true';
      tile.style.setProperty('--hm-route-ink', Math.min(6, unit * 0.095) + 'px');
    }
    return {
      selection,
      path,
      mode,
      frame,
      align,
      get large() {
        return large;
      },
      dispose() {
        mode(false);
      },
    };
  }
  S.HomeCourse = Object.freeze({ create });
})(globalThis);
