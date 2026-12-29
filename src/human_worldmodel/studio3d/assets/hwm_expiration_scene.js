/* The air curve drives a relative display frame. Absolute expired volume and
 * the geometric change in these two reference lungs are different quantities. */
(function (S) {
  'use strict';
  const D = S.LungRender,
    M = S.ExpirationModel;
  const palette = [
    [220, 127, 123],
    [232, 150, 125],
    [176, 91, 106],
    [217, 122, 121],
    [182, 96, 101],
    [93, 147, 175],
    [49, 109, 137],
    [48, 121, 203],
    [225, 81, 83],
  ];
  const maximum = 2100;
  const initial = () => ({
    yaw: -0.28,
    pitch: 0.045,
    zoom: 1,
    focus: 0,
    selected: -1,
    fine: true,
    layer: 'stream',
    opacity: 0.32,
  });
  function frame(series, t) {
    if (series.frame) return series.frame(t);
    const sample = M.sample(series.trace, t);
    const prior = M.sample(series.prior, t);
    const reference = Math.max(0.001, series.trace[60], series.prior[60]);
    const remaining = Math.min(1, Math.max(0, 1 - sample.volume / reference));
    return { sample, prior, remaining, volume: maximum * remaining };
  }
  function settings(view, volume) {
    const mode = view.layer,
      stream = mode === 'stream' || mode === 'tree';
    const split = mode === 'separate';
    const state = {
      volume,
      maxDepth: maximum,
      mode: 'free',
      map: mode === 'lobes' || split ? 1 : 0,
      mapLimit: 0.75,
      split,
      selected: view.selected,
      airway: !split,
      vessels: mode === 'vessels' || mode === 'surface',
      opacity: mode === 'tree' ? 0 : mode === 'lobes' || split ? 1 : view.opacity,
      palette: stream ? palette : null,
      origin: view.center || [0, 1305, 10],
    };
    return { state, stream, extent: split ? 493 : 415 };
  }
  function create(host, canvas, redraw, extra = {}) {
    const dots = S.ExpirationTracers.create(canvas);
    const scene = D.create(host, redraw, { softwareMotion: 'auto', motionPixels: 101000, ...extra });
    let result = null,
      disposed = false;
    function draw(series, t, view, moving = false) {
      if (disposed) return;
      const { sample, prior, remaining, volume } = frame(series, t);
      const { state, stream, extent } = settings(view, volume);
      const site = view.station?.id === view.focus ? view.station : null;
      const tracked = view.track && stream && (site || dots.node(view.focus));
      if (tracked && result) {
        const L = S.Lung,
          f = new Float32Array(4),
          { cal } = result;
        L.field(cal.a, tracked.x, tracked.y, tracked.z, f);
        state.origin = [0, 0, 0];
        L.point(tracked.x, tracked.y, tracked.z, f, 0, L.frame(cal, volume), state.origin);
      }
      const render = scene.draw([state], view, extent, moving);
      if (!render) return;
      let m;
      if (stream) {
        m = dots.draw(render, volume, sample, view.selected, view.focus, moving, !!view.fine, site);
      } else dots.clear();
      const node = stream && view.focus > 0 ? dots.node(view.focus) : null;
      const focus = node && site ? { ...node, ...site } : node;
      result = {
        sample,
        prior,
        remaining,
        volume,
        markers: m?.count || 0,
        focus,
        station: site,
        anchor: m?.anchor,
        cal: render.calibration,
        ppm: render.ppm,
      };
      return result;
    }
    function pick(e) {
      const box = canvas.getBoundingClientRect();
      const node = dots.pick(e.clientX - box.left, e.clientY - box.top, 11);
      if (node) return { node: node.id, lobe: -1 };
      const id = scene.pick(e);
      return { node: 0, lobe: id >= 0 && id < 5 ? id : -1 };
    }
    return {
      draw,
      pick,
      refine: (inside) => (scene.canRefine(inside) ? scene.refine(inside) : false),
      node: (i) => dots.node(i),
      part: (i) => scene.part(i),
      template: scene.template,
      software: scene.software,
      dispose() {
        disposed = true;
        result = null;
        dots.clear();
        scene.dispose();
      },
    };
  }
  S.ExpirationScene = Object.freeze({ create, frame, initial, settings, maximum });
})(globalThis.HWMStudio);
