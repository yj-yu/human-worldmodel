/* One camera and cursor shared by a 3D surface and three orthogonal
 * reformats. Static images must cost no frames when the clock moves. */
(function (S) {
  'use strict';
  const M = S.NeuroMRI,
    C = S.NeuroCast,
    Marks = S.NeuroMarks;
  const canvas = () => document.createElement('canvas');
  function size(el, w, h) {
    if (el.width !== w) el.width = w;
    if (el.height !== h) el.height = h;
  }
  function annotation(el) {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return null;
    const sample = Math.max(1, Math.min(2, devicePixelRatio || 1, Math.sqrt(2e6 / (w * h))));
    size(el, Math.round(w * sample), Math.round(h * sample));
    const ctx = el.getContext('2d');
    ctx.setTransform(el.width / w, 0, 0, el.height / h, 0, 0);
    return { ctx, w, h };
  }
  function create(root, state, { onFrame, onStatus, onError }) {
    const screens = [0, 1, 2, 3].map((i) => root.querySelector(`[data-nr-screen="${i}"]`));
    const sections = M.axes.map((_, i) => Marks.slab(i)),
      layouts = [];
    let pending = 0,
      settle = 0,
      quick = false,
      disposed = false,
      fields = null,
      preview = null,
      full = null,
      ghost = null;
    let gpu = null,
      cpu = null,
      ctx = null,
      bitmap = null,
      projection = null,
      tag = '',
      lastMesh = null;
    let surface = canvas();
    function attach() {
      surface.className = 'nr-base';
      surface.setAttribute('aria-hidden', 'true');
      screens[3].before(surface);
    }
    function fallback() {
      if (disposed || cpu) return;
      surface.removeEventListener('webglcontextlost', fallback);
      gpu?.destroy();
      gpu = null;
      surface.remove();
      surface = canvas();
      attach();
      cpu = C.raster();
      ctx = surface.getContext('2d');
      tag = '';
      projection = null;
      request();
    }
    try {
      gpu = S.NeuroGPU.create(surface);
    } catch {}
    if (gpu) {
      attach();
      surface.addEventListener('webglcontextlost', fallback);
    } else fallback();
    function drawSurface({ ctx: overlay, w, h }, big) {
      if (!preview || !fields) {
        surface.hidden = true;
        Marks.overlay(overlay, w, h, state, null, big);
        projection = null;
        return;
      }
      const fast = quick || !full,
        mesh = fast ? preview : full;
      const zoom = fast ? (gpu ? 1 : 0.83) : Math.max(1.66, Math.min(2, devicePixelRatio || 1));
      const k = Math.min(zoom, Math.sqrt((fast ? 560000 : 1850000) / (w * h)));
      const W = Math.max(1, Math.round(w * k)),
        H = Math.max(1, Math.round(h * k));
      const { axis, point, layer, cut, side, yaw, pitch, panX, panY } = state;
      const signature = [
        W,
        H,
        layer,
        mesh.step,
        !!ghost,
        yaw,
        pitch,
        state.zoom,
        panX,
        panY,
        cut ? axis : -1,
        cut ? point[axis] : 0,
        cut ? side : 0,
      ].join('/');
      if (signature !== tag) {
        const frame = C.frame(W, H, state),
          field = layer === 't1' ? null : fields[layer];
        size(surface, W, H);
        if (gpu) {
          try {
            gpu.draw(fields.t1, mesh, frame, field, ghost);
          } catch {
            fallback();
            return;
          }
        } else {
          if (!bitmap || bitmap.width !== W || bitmap.height !== H) bitmap = ctx.createImageData(W, H);
          cpu.draw(fields.t1, mesh, frame, bitmap.data, field, ghost);
          ctx.putImageData(bitmap, 0, 0);
        }
        surface.hidden = false;
        projection = frame;
        tag = signature;
        lastMesh = mesh;
        onFrame();
      }
      Marks.overlay(overlay, w, h, state, projection, big);
    }
    function draw() {
      pending = 0;
      if (disposed) return;
      const areas = screens.map(annotation);
      for (let i = 0; i < 3; i++) {
        const a = areas[i];
        if (a) layouts[i] = sections[i](a.ctx, a.w, a.h, fields, state, state.primary === i);
      }
      if (areas[3]) drawSurface(areas[3], state.primary === 3);
      const i = M.index(state.point);
      onStatus({
        layer: state.layer,
        available: !!fields,
        ready: !!projection,
        detailed: lastMesh?.step === 1,
        triangles: lastMesh?.triangles || 0,
        backend: gpu ? 'WebGL 2' : 'CPU',
        worker: builder.worker(),
        codes: fields ? [fields.t1[i], fields.gm[i], fields.wm[i], fields.csf[i]] : null,
        inside: fields ? !!fields.t1[i] : false,
      });
    }
    function request(fast = false) {
      if (disposed) return;
      if (fast) {
        quick = true;
        clearTimeout(settle);
        settle = setTimeout(() => {
          quick = false;
          request();
        }, 138);
      }
      if (!pending) pending = requestAnimationFrame(draw);
    }
    const builder = S.NeuroBuilder.create({
      onFields: (data) => {
        fields = data;
        request();
      },
      onShape: (key, low, high, outline) => {
        if (key !== state.layer) return;
        preview = low;
        full = high;
        ghost = outline;
        request();
      },
      onError,
    });
    function select(key) {
      lastMesh = null;
      preview = null;
      full = null;
      ghost = null;
      projection = null;
      tag = '';
      surface.hidden = true;
      state.layer = key;
      builder.select(key);
      request();
    }
    function locate(i, u, v) {
      if (i !== 3)
        return (
          fields && layouts[i]?.cursor(u * screens[i].clientWidth, v * screens[i].clientHeight, state.point)
        );
      if (!projection) return null;
      const x = Math.floor(u * projection.width),
        y = Math.floor(v * projection.height);
      return gpu ? gpu.pick(x, y) : cpu.pick(projection, x, y);
    }
    function capture() {
      return full && !disposed ? { fields, mesh: full, ghost } : null;
    }
    const observer = new ResizeObserver(() => request());
    screens.forEach((c) => observer.observe(c));
    select(state.layer);
    function dispose() {
      disposed = true;
      builder.destroy();
      observer.disconnect();
      clearTimeout(settle);
      cancelAnimationFrame(pending);
      surface.removeEventListener('webglcontextlost', fallback);
      gpu?.destroy();
      surface.width = surface.height = 1;
      gpu = cpu = fields = preview = full = ghost = lastMesh = projection = bitmap = null;
    }
    return { select, request, locate, capture, dispose };
  }
  S.NeuroView = Object.freeze({ create });
})(globalThis.HWMStudio);
