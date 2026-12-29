/* Projection, lengths and view clipping use one orthonormal frame. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    { mean, dot, add, sub, mix, mul, face } = G;
  const { max, min } = Math;
  function view(mode = 'whole', i = 0) {
    const pair = mode === 'pair',
      pocket = mode === 'pocket';
    return {
      mode,
      i: pair && i < 1 ? 2 : i,
      form: 0,
      contact: 0,
      tm: pair ? 7 : 0,
      yaw: pocket ? -1.02 : pair ? -0.32 : 0.38,
      pitch: pocket ? 0.32 : pair ? 0.43 : 0.19,
      zoom: pocket ? (i ? 1 : 1.12) : 1,
      x: 0,
      y: 0,
      space: false,
      membrane: true,
      cut: !pair,
      labels: true,
      water: false,
      overlay: false,
      map: false,
      sigma: 1,
      contacts: true,
      isolate: pair,
      reference: true,
      a: 29,
      b: 290,
      showSugar: true,
    };
  }
  function framing(v) {
    const q = G.pose(v.i);
    if (v.aim) return v.aim;
    if (v.mode === 'whole') return [0, -2, 0];
    if (v.mode === 'pocket') return v.i === 0 ? q.site : G.pocket(v.i).center;
    if (v.a === 29 && v.b === 290 && v.tm === 7) return [0, 2.6, 0];
    const ref = G.pose(1);
    const ctr = mean(ref.chain.filter((r) => r.tm === v.tm).map((r) => r.ca.p));
    return mix(ctr, mix(ref.by[v.a].ca.p, ref.by[v.b].ca.p, 0.5), 0.66);
  }
  function camera(v, w, h) {
    const [r, u, f] = face(v.yaw, v.pitch),
      whole = v.mode === 'whole',
      pair = v.mode === 'pair';
    const q = G.pose(v.i),
      pk = G.pocket(v.i, v.form);
    const scale =
      min(w / (whole ? 75 : pair ? 39 : v.i ? 24 : 20), h / (whole ? 81 : pair ? 48 : v.i ? 21 : 17)) *
      v.zoom;
    const aim = add(framing(v), add(mul(r, v.x), mul(u, v.y)));
    function project(p) {
      const x = p[0] - aim[0],
        y = p[1] - aim[1],
        z = p[2] - aim[2];
      return [
        w / 2 + scale * (x * r[0] + y * r[1] + z * r[2]),
        h / 2 - scale * (x * u[0] + y * u[1] + z * u[2]),
        (x * f[0] + y * f[1] + z * f[2]) * scale,
      ];
    }
    const center = whole ? q.site : pair ? mix(q.by[v.a].ca.p, q.by[v.b].ca.p, 0.5) : pk.center;
    const clip = project(center);
    const radius = v.cut ? (whole ? 8.0 : pair ? 8 : 4.6) * scale : 0;
    const selected = whole ? v.highlight : !pair ? (pk.contacts[v.contact] || pk.contacts[0]).b.n : 0;
    const atoms = q.by[selected]?.atoms;
    const keep = atoms ? [atoms[0].id, atoms[atoms.length - 1].id] : [-1, -1];
    const maxId = q.protein.length,
      range = 112 * scale;
    return {
      w,
      h,
      r,
      u,
      f,
      scale,
      aim,
      project,
      clip,
      radius,
      maxId,
      keep,
      range,
      span: whole ? 24 : pair ? 17 : 8,
    };
  }
  function drag(v, dx, dy) {
    v.yaw -= dx * 0.009;
    v.pitch = max(-1.56, min(1.56, v.pitch + dy * 0.009));
  }
  function pan(v, dx, dy, scale) {
    v.x -= dx / scale;
    v.y += dy / scale;
  }
  function dolly(v, k) {
    v.zoom = max(0.45, min(6, v.zoom * k));
  }
  S.Glut3Camera = Object.freeze({ view, camera, framing, drag, pan, dolly });
})(globalThis.HWMStudio);
