/* A single camera frame backs hit-testing, the projected centerline overlay,
   the millimeter scale and both renderers. Pointers never supply source IDs. */
(function (S) {
  'use strict';
  const C = S.KidneyCamera,
    { clamp } = C;
  const point = (e, box) => [e.clientX - box.left, e.clientY - box.top];
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const center = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function create(q, t, opts, software, choose, text) {
    const host = q('viewport'),
      layer = q('art'),
      guide = q('guide'),
      tag = q('tag');
    const hover = q('hover'),
      ruler = q('ruler');
    const spine = C.build(t.display),
      surface = S.KidneyDensity.build(t.display);
    const { chains, offsets } = spine;
    const d = t.display;
    let camera = C.start(),
      canvas,
      engine,
      hardware = false,
      raf = 0,
      timer = 0,
      dead = false;
    let field,
      flags,
      clock,
      instant = -1,
      view,
      actual,
      active;
    const pointers = new Map(),
      controller = new AbortController();
    const listen = (el, kind, fn) =>
      el.addEventListener(kind, fn, { signal: controller.signal, passive: false });
    function install(gpu) {
      if (canvas) canvas.removeEventListener('webglcontextlost', lost);
      engine?.dispose();
      engine = null;
      if (gpu) {
        canvas = document.createElement('canvas');
        try {
          engine = S.KidneyGL.create(canvas, t, spine, surface);
        } catch {
          engine = null;
        }
      }
      hardware = Boolean(engine);
      if (hardware) canvas.addEventListener('webglcontextlost', lost);
      else {
        canvas = document.createElement('canvas');
        engine = S.KidneyRaster.create(canvas, t, spine, surface);
      }
      host.dataset.renderer = hardware ? 'webgl2' : '2d';
      layer.replaceChildren(canvas);
    }
    function lost() {
      if (dead || !hardware) return;
      install(false);
      request(true);
    }
    function annotate() {
      const { position, unit, w, h, z0 } = view;
      const mm =
        [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].filter((r) => r * unit <= Math.min(88, w * 0.24)).at(-1) || 0.1;
      ruler.textContent = mm + ' mm';
      ruler.style.width = mm * unit + 'px';
      q('zoom').textContent = camera.zoom.toFixed(1) + '×';
      guide.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      const i = field.selected,
        p = position(...spine.center(i));
      const max = opts.cut ? z0 + (50 - opts.cut) * 1.04 * unit : 1e7;
      const inFrame = p[0] >= 2 && p[0] < w - 2 && p[1] >= 1 && p[1] < h - 1;
      const r = clamp(unit * t.radius[i] * 0.001 * field.scale + 6, 8, 42);
      const marked = opts.pin && inFrame && p[2] <= max;
      let route = '';
      if (opts.trace) {
        for (let j = i; j >= 0; j = t.parent[j]) {
          let start = true;
          for (let n = offsets[j]; n < offsets[j + 1]; n++) {
            const [x, y, z] = position(...C.point(spine.xyz, chains[n]));
            if (z > max) {
              start = true;
              continue;
            }
            route += (start ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
            start = false;
          }
        }
      }
      let svg = route
        ? `<path d="${route}" stroke="#001825" stroke-width="4"/><path d="${route}" stroke="#ffe3ad" stroke-width="1.7" stroke-dasharray="5 4"/>`
        : '';
      tag.hidden = !marked;
      if (marked) {
        const [x, y] = p;
        const right = x < w * 0.54;
        const label = text(i, false, true);
        if (tag.textContent !== label) tag.textContent = label;
        const width = tag.offsetWidth,
          height = tag.offsetHeight;
        const u = clamp(x + (right ? r + 22 : -width - r - 22), 6, w - width - 6);
        const v = clamp(y + (y < h * 0.35 ? r + 18 : -r - height - 20), 8, h - height - 12);
        tag.style.transform = `translate(${u}px,${v}px)`;
        const tx = right ? u : u + width,
          ty = v + height / 2;
        const k = r / Math.max(0.01, Math.hypot(tx - x, ty - y));
        const ring = `<circle cx="${x}" cy="${y}" r="${r}"/><path d="M${x + k * (tx - x)} ${y + k * (ty - y)}L${tx} ${ty}"/>`;
        svg += `<g stroke="#071828" stroke-width="3" opacity=".7">${ring}</g><g stroke="#ffe3ad" stroke-width="1.25">${ring}</g>`;
      }
      if (opts.probe != null) {
        const [x, y, z] = position(...spine.center(opts.probe));
        const scale = clamp(unit * t.radius[opts.probe] * 0.001 + 5, 7, 39);
        if (z <= max) {
          const key = '#' + t.id[opts.probe];
          const onRight = x < w * 0.54;
          svg += `<circle cx="${x}" cy="${y}" r="${scale}" stroke="#81f9ff" stroke-width="2"/>
            <text x="${x + (onRight ? scale + 5 : -scale - 5)}" y="${y + 4}" text-anchor="${onRight ? 'start' : 'end'}" fill="#95f7fa" font-size="12" font-weight="600" stroke-width="3" stroke="#061726" paint-order="stroke">${key}</text>`;
        }
      }
      guide.innerHTML = svg;
      host.dataset.marked = marked ? 'yes' : opts.pin ? (p[2] > max ? 'cut' : 'offstage') : 'no';
    }
    function render(quick) {
      if (dead || !field || !host.isConnected) return;
      const w = host.clientWidth,
        h = host.clientHeight;
      if (w < 4 || h < 4) return;
      const budget = hardware ? (quick ? 700000 : 2400000) : quick ? 186000 : 1050000;
      const ratio = Math.min(
        quick ? (hardware ? 1.08 : 0.83) : Math.max(1.46, window.devicePixelRatio || 1),
        Math.sqrt(budget / (w * h)),
        4096 / w,
        4096 / h,
      );
      view = C.project(camera, w, h);
      actual = C.project(camera, Math.max(2, Math.round(w * ratio)), Math.max(2, Math.round(h * ratio)));
      try {
        engine.draw(actual, opts, field, flags, quick, clock, instant);
      } catch (err) {
        if (!hardware) throw err;
        install(false);
        return render(quick);
      }
      annotate();
      host.dataset.quality = quick ? 'draft' : 'full';
    }
    function request(quick = true) {
      hover.hidden = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
      if (dead || !field) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        render(quick);
        if (quick) timer = setTimeout(() => request(false), hardware ? 80 : 145);
      });
    }
    function pick(pt, r) {
      if (!actual || !view || dead) return null;
      const scale = actual.w / view.w,
        x = pt[0] * scale,
        y = (pt[1] * actual.h) / view.h;
      const span = Math.ceil(r * scale);
      let closest = Infinity,
        result = null;
      engine.hits(Math.round(x), Math.round(y), span, (id, a, b) => {
        if (id >= d.size) return;
        const tip = id >= d.paths;
        const offset = Math.hypot(x - a, y - b);
        if (offset > span) return;
        // On the superimposed layer choose vessels over background points.
        const cost = offset + (tip && opts.layer !== 'ends' ? span + 1 : 0);
        if (cost < closest) {
          closest = cost;
          result = { index: d.owner[id], context: id >= t.n, tip };
        }
      });
      return result;
    }
    function zoom(factor, at) {
      const w = host.clientWidth,
        h = host.clientHeight;
      const then = C.project(camera, w, h);
      camera.zoom = clamp(camera.zoom * factor, 0.5, 30);
      const now = C.project(camera, w, h);
      if (at && then.unit > 0) {
        camera.x += (at[0] - w / 2) * (1 / now.unit - 1 / then.unit);
        camera.y += (at[1] - h / 2) * (1 / now.unit - 1 / then.unit);
      }
    }
    function move(x, y, pan) {
      if (!view) return;
      if (pan) {
        camera.x += x / view.unit;
        camera.y += y / view.unit;
      } else {
        camera.yaw += x * 0.008;
        camera.pitch = clamp(camera.pitch + y * 0.008, -1.565, 1.565);
      }
    }
    function aim(i = field.selected) {
      const [cx, cy, cz] = spine.center(i);
      camera = {
        ...camera,
        cx,
        cy,
        cz,
        x: 0,
        y: 0,
        zoom: clamp(40 / (spine.length[i] + 0.003 * t.radius[i]), 2.3, 23),
      };
    }
    function run(id) {
      if (!field) return;
      if (id === 'reset') camera = C.start();
      if (id === 'focus') aim();
      if (id === 'in' || id === 'out') zoom(id === 'in' ? 1.32 : 1 / 1.32);
      if (id === 'turn') camera.yaw += Math.PI;
      request();
    }
    function coords(e) {
      return point(e, host.getBoundingClientRect());
    }
    listen(host, 'pointerdown', (e) => {
      if ((e.button !== 0 && e.button !== 1) || !view) return;
      host.focus({ preventScroll: true });
      host.setPointerCapture(e.pointerId);
      const xy = coords(e);
      pointers.set(e.pointerId, xy);
      active = { start: xy, moved: pointers.size > 1, pan: e.shiftKey || e.button === 1 || opts.pan };
      hover.hidden = true;
      host.dataset.drag = 'yes';
    });
    let probeFrame = 0;
    function probe(xy) {
      if (dead || !view || pointers.size || raf) return;
      const chosen = pick(xy, 5);
      hover.hidden = !chosen;
      host.dataset.hit = chosen ? 'yes' : 'no';
      if (!chosen) return;
      hover.textContent = text(chosen.index, chosen.context, false);
      const x = clamp(xy[0] + 14, 4, view.w - hover.offsetWidth - 5);
      const y = xy[1] + hover.offsetHeight + 22 < view.h ? xy[1] + 16 : xy[1] - hover.offsetHeight - 18;
      hover.style.transform = `translate(${x}px,${y}px)`;
    }
    listen(host, 'pointermove', (e) => {
      const xy = coords(e),
        prev = pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === 'mouse' && !pointers.size) {
          cancelAnimationFrame(probeFrame);
          probeFrame = requestAnimationFrame(() => probe(xy));
        }
        return;
      }
      pointers.set(e.pointerId, xy);
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const p = center(prev, other),
          n = center(xy, other);
        move(n[0] - p[0], n[1] - p[1], true);
        zoom(Math.max(6, length(xy, other)) / Math.max(6, length(prev, other)), n);
      } else {
        if (!active.moved && length(active.start, xy) < 4) return;
        const p = active.moved ? prev : active.start;
        move(xy[0] - p[0], xy[1] - p[1], active.pan || e.shiftKey);
      }
      active.moved = true;
      request();
    });
    function finish(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) return;
      host.dataset.drag = 'no';
      if (active.moved) request(false);
      else if (e.type === 'pointerup') {
        const hit = pick(coords(e), e.pointerType === 'mouse' ? 7 : 14);
        if (hit) choose(hit.index, hit.context);
      }
      active = null;
    }
    for (const key of ['pointerup', 'lostpointercapture', 'pointercancel']) listen(host, key, finish);
    listen(host, 'pointerleave', () => {
      cancelAnimationFrame(probeFrame);
      hover.hidden = true;
    });
    listen(host, 'dblclick', (e) => {
      const hit = pick(coords(e), 8);
      if (hit) aim(hit.index);
      else zoom(1.7, coords(e));
      request();
    });
    listen(host, 'wheel', (e) => {
      if (!view || (e.ctrlKey && e.deltaMode !== 0)) return;
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 14 : 1) * 0.0017, -0.35, 0.35)), coords(e));
      request();
    });
    listen(host, 'keydown', (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const key = e.key;
      if (key === 'ArrowLeft' || key === 'ArrowRight') move(key === 'ArrowLeft' ? -17 : 17, 0, e.shiftKey);
      else if (key === 'ArrowUp' || key === 'ArrowDown') move(0, key === 'ArrowUp' ? -17 : 17, e.shiftKey);
      else if (['+', '-', '=', '0', 'f', 'F'].includes(key))
        run(key === '0' ? 'reset' : key.toLowerCase() === 'f' ? 'focus' : key === '-' ? 'out' : 'in');
      else return;
      e.preventDefault();
      e.stopPropagation();
      request();
    });
    install(!software);
    const size = new ResizeObserver(() => request());
    size.observe(host);
    function update(f, mask, travel, at, quick = true) {
      field = f;
      flags = mask;
      clock = travel;
      instant = clock ? at : -1;
      request(quick);
    }
    function play(at) {
      if (!clock || !view || dead) return;
      instant = at;
      if (!raf) engine.play(at);
    }
    function dispose() {
      dead = true;
      controller.abort();
      size.disconnect();
      cancelAnimationFrame(probeFrame);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', lost);
      engine.dispose();
    }
    return { update, run, play, request, dispose };
  }
  S.KidneyScene = Object.freeze({ create });
})(globalThis.HWMStudio);
