/* Read-only projection cursor. It can compare two phases at one minute,
 * including both sides of a void, without editing the day simulation. */
(function (S) {
  'use strict';
  const P = S.ProjectionPhysics,
    B = S.Body;
  const presets = Object.freeze({
    whole: [[0, 0.86, 0], 0.74, 1.83, [-0.061, 1.33, 0.015]],
    head: [[0, 1.589, 0], 0.254, 0.305, [-0.026, 1.572, 0.025]],
    chest: [[0, 1.295, 0], 0.48, 0.402, [-0.061, 1.33, 0.015]],
    abdomen: [[0, 1.096, 0], 0.445, 0.347, [-0.055, 1.095, -0.006]],
    pelvis: [[0, 0.898, 0], 0.446, 0.34, [0, 0.899, 0.007]],
    hand: [[-0.272, 0.81, 0.034], 0.222, 0.295, [-0.263, 0.83, 0.037]],
    knees: [[0, 0.46, 0], 0.327, 0.277, [-0.08, 0.46, 0.021]],
    feet: [[0, 0.083, 0.032], 0.374, 0.235, [-0.074, 0.044, -0.04]],
  });
  const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function region(name) {
    const [center, w, h, probe] = presets[name] || presets.whole;
    return { center: center.slice(), probe: probe.slice(), w, h, zoom: 1, yaw: 0, pitch: 0 };
  }
  function camera(v, width, height, anchor = null) {
    const scale = Math.min(width / v.w, height / v.h) * v.zoom;
    const view = {
      x: 0,
      y: 0,
      yaw: v.yaw,
      pitch: v.pitch,
      zoom: scale / Math.min(width / 0.795, height / 1.825),
    };
    const { m } = B.frame(view, width, height);
    const [x, y, z] = v.center;
    view.x = -m[0] * x - m[6] * z;
    view.y = -m[1] * x - m[4] * (y - 0.86) - m[7] * z;
    const frame = B.frame(view, width, height);
    if (!anchor) return frame;
    // Centre a detector pixel on the same anatomical point in both
    // layouts. Move the optical centre by at most half a detector pixel.
    // Quantize the tiny shift so a pick on the same grid reuses its plane.
    const [u, r] = frame.project(anchor);
    const offset = (x) => Math.round((Math.floor(x + 1e-10) + 0.5 - x) * 1e9) * 1e-9;
    view.x += offset(u) / scale;
    view.y -= offset(r) / scale;
    return B.frame(view, width, height);
  }
  function pan(v, frame, dx, dy) {
    const { m, scale } = frame;
    v.center = v.center.map((x, i) =>
      clip(x + (-m[3 * i] * dx + m[3 * i + 1] * dy) / scale, i === 1 ? 0 : -0.42, i === 1 ? 1.73 : 0.42),
    );
  }
  function zoom(v, frame, ratio, u = frame.width / 2, r = frame.height / 2) {
    const old = v.zoom;
    v.zoom = clip(old * ratio, 0.7, 18);
    const d = 1 - old / v.zoom;
    pan(v, frame, (frame.width / 2 - u) * d, (frame.height / 2 - r) * d);
  }
  function pose(run, source, minute, before, beat, breath, settings) {
    const a = source.point(minute, before, beat, breath);
    const q = S.ChestView.read(run, minute, breath, beat);
    const { shown } = S.Thorax.frame(breath, a.tidal);
    // Keep the assumed *lobe* tissue volume fixed while the affine lung
    // template expands. This is before any airway or bone overlap clipping.
    const c = S.Thorax.expansion(0);
    const rest = S.Thorax.reference().base * c.x * c.y * c.z;
    const gas = (settings.gas * rest + shown) / (rest + shown);
    const mu = P.coefficients(settings.energy, settings.cortical, gas);
    const event = source.samples.get(minute);
    return {
      ...a,
      gas,
      mu,
      rest,
      shown,
      inspired: q.inspired,
      peak: q.peak,
      flow: q.airflow,
      ventricle: q.ventricle,
      hr: run.data.hr[minute],
      rate: q.rate,
      glucose: run.data.glucose[minute],
      drawn: Math.min(a.volume, S.Urinary.high),
      mass: source.value('sugar', minute, before),
      concentration: source.value('concentration', minute, before),
      ratio: source.value('ratio', minute, before),
      voided: event?.ml ?? null,
      id: [a.beat, a.breath, a.tidal, a.volume].join('/'),
    };
  }
  function focus(frame, col, row, segments) {
    // Track the chosen structure through an orbit instead of following
    // screen coordinates. Within a class select the longest chord.
    const order = [0, 2, 4, 5, 6, 3, 1];
    let selected = null;
    for (const s of segments) {
      if (
        !selected ||
        order[s.material] > order[selected.material] ||
        (s.material === selected.material && s.near - s.far > selected.near - selected.far)
      )
        selected = s;
    }
    const z = selected ? (selected.near + selected.far) / 2000 : 0;
    return S.BodyRay.onRay(frame, col + 0.5, row + 0.5, z);
  }
  function create(run, st) {
    const source = S.DepthSignals.source(run);
    let ray, model;
    const cache = new Map();
    const initial = clip(st.minute ?? 0, 0, run.n);
    const control = {
      minute: initial,
      before: source.samples.has(initial),
      beat: st.beat ?? 0.115,
      breath: st.breath ?? 0.41,
      energy: 60,
      cortical: 0.45,
      gas: 0.7,
      gain: 1,
      match: false,
      mode: 'film',
    };
    function read(state = control) {
      return pose(run, source, state.minute, state.before, state.beat, state.breath, control);
    }
    function geometry(state) {
      if (cache.has(state.id)) {
        const value = cache.get(state.id);
        cache.delete(state.id);
        cache.set(state.id, value);
        return value;
      }
      ray ??= S.BodyRay.build();
      let value;
      if (model?.hasFluid !== state.volume > 0) {
        model = S.ProjectionGeometry.compile(ray, state);
        value = model.first;
      } else value = model.pose(state);
      cache.set(state.id, value);
      if (cache.size > 2) cache.delete(cache.keys().next().value);
      return value;
    }
    function packet(camera, current, ref, row, style) {
      const shape = (v) => v && { id: v.id, geometry: geometry(v), mu: v.mu };
      const { width, height, x, y, scale, m } = camera;
      return {
        camera: { width, height, x, y, scale, m },
        current: shape(current),
        baseline: shape(ref),
        row,
        style,
      };
    }
    return { source, control, read, packet, geometry };
  }
  S.ProjectionModel = Object.freeze({ presets, region, camera, pan, zoom, clip, pose, focus, create });
})(globalThis.HWMStudio);
