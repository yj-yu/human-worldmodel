/* A separate perspective pass keeps the outer model and camera intact.
 * Only the active scene draws. Registered overlays and exports share one pose. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel,
    P = S.AirwayProbe;
  // Keep the deformation used to place the first mark, even if a finer
  // surface arrives in between taps. The camera and exported points use
  // this same transform. Clearing the marks releases the calibration.
  function register(previous, state, pinned) {
    if (!previous) return state;
    const source = state.surface.full ? state : (previous.source ?? previous);
    if (!pinned || previous.cal === source.cal) return source;
    return { ...source, source, cal: previous.cal, basis: previous.basis ?? previous.surface };
  }
  function create(host, overlay, outer, refresh) {
    const source = outer.template(true);
    const graph = T.graph(S.AirwayRoutes.prepare(source.setup('free')));
    const rider = S.AirwayNavigation.create(graph),
      nav = rider.nav;
    const spray = S.AirwayFlow.spray(graph),
      map = S.AirwayMap.create(source, graph.tree);
    const prepared = new WeakMap();
    let disposed = false,
      canvas,
      gpu,
      pixels,
      last,
      exam,
      reference,
      quality = 95000;
    function attach(accelerate) {
      const node = document.createElement('canvas');
      node.setAttribute('aria-hidden', 'true');
      canvas = node;
      if (accelerate) {
        try {
          gpu = S.AirwayGL.create(node);
        } catch (error) {
          console.warn('Airway camera', error);
        }
        if (!gpu) return attach(false);
        node.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            if (disposed) return;
            gpu = null;
            attach(false);
            refresh();
          },
          { once: true },
        );
      }
      host.dataset.backend = gpu ? 'gl' : 'cpu';
      host.replaceChildren(node);
    }
    attach(!outer.software());
    function resources(model) {
      if (!prepared.has(model)) {
        const surface = S.AirwayShell.surface(model);
        prepared.set(model, { surface, inspect: P.examiner(surface), cal: model.setup('free') });
      }
      return prepared.get(model);
    }
    function software(state, cam, W, H, focal, mode, points, moving) {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (canvas.width !== W || canvas.height !== H || !pixels) {
        canvas.width = W;
        canvas.height = H;
        pixels = ctx.createImageData(W, H);
      }
      state.cpu ??= S.AirwayRaster.raster(state.surface);
      const start = performance.now();
      const shot = state.cpu.draw(cam, W, H, focal);
      S.AirwayMaterial.shade(shot, pixels.data, mode);
      if (points) S.AirwayFlow.composite(shot, pixels.data, points);
      ctx.putImageData(pixels, 0, 0);
      if (moving) {
        const ms = performance.now() - start;
        if (ms < 26 || ms > 66)
          quality = Math.max(48000, Math.min(210000, Math.round(quality * (ms < 26 ? 1.18 : 0.82))));
      }
    }
    function draw(series, seconds, moving) {
      const w = overlay.clientWidth,
        h = overlay.clientHeight;
      if (disposed || !w || !h) return;
      const frame = S.ExpirationScene.frame(series, seconds);
      const state = resources(outer.template(!gpu && moving));
      // Once loaded, use one examination surface for every readout. A smaller
      // preview can change the pixels but must never shift a pin or ray depth.
      reference = register(reference, state, nav.pins.length > 0);
      const { cal } = reference,
        { surface } = state;
      const cam = T.camera(nav.path, nav.d, T.stretch(cal, frame.volume), nav.yaw, nav.pitch);
      const focal = Math.max(0.61 * Math.min(w, h), 0.392 * Math.max(w, h)) * nav.zoom;
      const budget = gpu ? (moving ? 1350000 : 2750000) : moving ? quality : 780000;
      const dpr = Math.min(
        2,
        Math.max(1, window.devicePixelRatio || 1) * (moving ? 1 : 1.5),
        Math.sqrt(budget / (w * h)),
      );
      const W = Math.max(1, Math.round(w * dpr)),
        H = Math.max(1, Math.round(h * dpr)),
        f = focal * (W / w);
      const particles = nav.air ? spray.create(cam, frame.sample, W, H, f) : null;
      if (gpu) {
        if (!gpu.draw(surface, cam, W, H, f, nav.mode, particles)) return;
      } else software(state, cam, W, H, f, nav.mode, particles, moving);
      exam = reference.inspect;
      last = S.AirwayHUD.draw(overlay, graph, map, nav, cam, exam, reference.surface.full, focal, moving);
      host.dataset.quality = surface.full ? 'full' : 'base';
      return {
        ...frame,
        cal,
        markers: (particles?.length || 0) / 5,
        focus: cam.at.edge,
        inside: {
          ...last,
          mode: nav.mode,
          air: nav.air,
          baseline: nav.baseline,
          route: nav.path.id,
          tip: nav.path.tip,
          lobe: nav.path.lobe,
        },
      };
    }
    function pick(e) {
      if (!last) return;
      const r = overlay.getBoundingClientRect();
      const x = ((e.clientX - r.left) * last.w) / r.width,
        y = ((e.clientY - r.top) * last.h) / r.height;
      const node = nav.minimal ? null : map.pick(x, y);
      if (node !== null) {
        if (node) rider.open(node.id);
        return;
      }
      const a = (x - last.w * 0.5) / last.focal,
        b = (last.h * 0.5 - y) / last.focal;
      if (nav.measure) {
        rider.stop();
        rider.pin(exam.hit(last.cam, P.ray(last.cam, a, b)), last.cam.transform);
      } else {
        const u = Math.sin(nav.pitch),
          v = Math.cos(nav.pitch);
        rider.aim(Math.atan2(a, v - b * u), Math.atan2(u + b * v, Math.hypot(a, v - b * u)) - nav.pitch);
      }
    }
    return {
      rider,
      draw,
      pick,
      observation: () => reference && { reference, nav },
      dispose() {
        disposed = true;
        gpu?.dispose();
        canvas?.remove();
        gpu = pixels = last = exam = reference = null;
      },
    };
  }
  S.AirwayViewport = Object.freeze({ create, register });
})(globalThis.HWMStudio);
