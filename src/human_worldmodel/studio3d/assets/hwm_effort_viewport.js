/* Shared camera, pointer and keyboard controls for the two exercise
 * instruments. The controller never advances the physiological clock. */
(function (S) {
  'use strict';
  const B = S.Body;
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  function centered(view, w, h, target, span, across) {
    const base = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = base.project(target);
    return {
      ...view,
      x: 0.795 / 2 - x,
      y: y - 1.825 / 2,
      zoom: (view.zoom * Math.min(h / span, w / across)) / Math.min(h / 1.825, w / 0.795),
    };
  }

  function create(root, signal, redraw, choose, modes, start, pinCount = 2) {
    const q = (id) => root.querySelector('#ys-' + id);
    const surface = q('stage'),
      guide = q('guide');
    const pins = Array.from({ length: pinCount }, (_, i) => q('pin' + (i + 1)));
    const on = (node, key, fn, options) => node.addEventListener(key, fn, { ...options, signal });

    let view = start('body'),
      tags = true,
      drag = null;
    const txt = (node, val) => {
      if (node.textContent !== val) node.textContent = val;
    };
    function reset(mode = view.mode) {
      if (!modes.includes(mode)) throw new RangeError('scene');
      view = start(mode);
      redraw();
    }
    function orbit(dx, dy) {
      view.yaw = (view.yaw + 0.008 * dx) % (Math.PI * 2);
      if (view.mode === 'section') view.yaw = clamp(view.yaw, -1.32, 1.32);
      view.pitch = clamp(view.pitch + 0.007 * dy, -1.29, 1.29);
      redraw(true);
    }
    function zoom(factor) {
      view.zoom = clamp(view.zoom * factor, 0.61, 3.8);
      redraw(true);
    }
    function attach(cam, pin, k, line, paths) {
      if (!tags || !line) {
        pin.hidden = true;
        return;
      }
      const { width: w, height: h, project } = cam;
      const [p, name, value, link, color, offset] = line;
      const [x, y] = project(p);
      if (x < 1 || x > w || y < 1 || y > h) {
        pin.hidden = true;
        return;
      }
      pin.hidden = false;
      pin.dataset.next = link;
      txt(pin.firstElementChild, name);
      txt(pin.lastElementChild, value);
      pin.style.setProperty('--pin', color);
      const right = k % 2 === 0,
        gap = w < 385 ? 6 : 12;
      const edge = right ? w - gap - pin.offsetWidth : gap + pin.offsetWidth;
      const ty = clamp(h * offset, 72, h - 55);
      pin.style.left = (right ? edge : gap) + 'px';
      pin.style.top = ty + 'px';
      const elbow = right ? Math.max(x, edge - 17) : Math.min(x, edge + 17);
      paths.push(
        `<path d="M${x} ${y}L${elbow} ${ty}H${edge}" stroke="${color}" opacity=".73"/><circle cx="${x}" cy="${y}" r="7" stroke="${color}" opacity=".64"/><circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`,
      );
    }

    function guideLines(cam, rows, paths = []) {
      guide.setAttribute('viewBox', '0 0 ' + cam.width + ' ' + cam.height);
      pins.forEach((pin, i) => attach(cam, pin, i, rows[i], paths));
      guide.innerHTML = paths.join('');
    }
    for (const pin of pins) on(pin, 'click', () => choose(pin.dataset.next));
    on(q('reset'), 'click', () => reset());
    on(q('in'), 'click', () => zoom(1.19));
    on(q('out'), 'click', () => zoom(1 / 1.19));
    on(q('labels'), 'click', () => {
      tags = !tags;
      q('labels').setAttribute('aria-pressed', String(tags));
      if (!tags) for (const el of pins) el.hidden = true;
      redraw();
    });
    on(surface, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button,input,select')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      surface.setPointerCapture(e.pointerId);
    });
    on(surface, 'pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    on(surface, 'lostpointercapture', () => {
      drag = null;
      redraw();
    });
    on(
      surface,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.target.closest('button,select')) return;
        e.preventDefault();
        zoom(Math.exp(-clamp(e.deltaY, -95, 95) * 0.0018));
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      if (e.target !== surface) return;
      const d = { ArrowLeft: [-13, 0], ArrowRight: [13, 0], ArrowUp: [0, -13], ArrowDown: [0, 13] }[e.key];
      if (d) orbit(...d);
      else if (e.key === '0') reset();
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.19 : 1.19);
      else return;
      e.stopPropagation();
      e.preventDefault();
    });

    const observer = new ResizeObserver(() => redraw());
    observer.observe(surface);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    return {
      reset,
      pins,
      guideLines,
      txt,
      get view() {
        return view;
      },
      get tags() {
        return tags;
      },
      get dragging() {
        return !!drag;
      },
    };
  }
  S.EffortViewport = Object.freeze({ centered, create });
})(globalThis.HWMStudio);
