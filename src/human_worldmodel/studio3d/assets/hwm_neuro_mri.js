/* Anatomical reference in millimetres RAS+. One cursor, three sections,
 * one projection. T1 display codes are not concentration measurements. */
(function installMRI(S) {
  'use strict';
  const meta = S.NeuroVolume.meta;
  const size = Object.freeze(meta.size.slice()),
    origin = Object.freeze(meta.origin.slice());
  const [nx, ny, nz] = size;
  const stride = nx * ny;
  const last = Object.freeze(origin.map((v, i) => v + size[i] - 1));
  const midpoint = Object.freeze(last.map((v, i) => (v + origin[i]) * 0.5));
  // The papers give physical dimensions. One reports a midline placement.
  // Neither supplies a transform into this atlas. Keep the guide fixed,
  // independent of where the user puts the cursor or the simulated time.
  const centre = Object.freeze([0, -82, 13]);
  const half = Object.freeze([15, 10, 15]);
  const corners = Object.freeze(
    Array.from({ length: 8 }, (_, i) =>
      Object.freeze(centre.map((v, j) => v + (i & (1 << j) ? 1 : -1) * half[j])),
    ),
  );
  const edges = [];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 8; i++) if (!(i & (1 << j))) edges.push(Object.freeze([i, i | (1 << j)]));
  Object.freeze(edges);
  const guide = Object.freeze({
    centre,
    half,
    corners,
    edges,
    ml: half.reduce((a, b) => a * b * 2, 1) / 1000,
  });
  const axes = Object.freeze([
    Object.freeze({ h: 1, v: 2, key: 'sagittal', labels: 'APSI' }),
    Object.freeze({ h: 0, v: 2, key: 'coronal', labels: 'LRSI' }),
    Object.freeze({ h: 0, v: 1, key: 'axial', labels: 'LRAP' }),
  ]);
  function snap(p) {
    return origin.map((v, i) =>
      Math.max(v, Math.min(last[i], Math.round(Number.isFinite(p[i]) ? p[i] : centre[i]) || 0)),
    );
  }
  function index(point) {
    const [x, y, z] = point.map((v, i) => Math.round(v) - origin[i]);
    return x >= 0 && x < nx && y >= 0 && y < ny && z >= 0 && z < nz ? x + y * nx + z * stride : -1;
  }
  function contains(p) {
    return centre.every((c, i) => Math.abs(c - p[i]) <= half[i]);
  }

  function reconstruct(residual) {
    if (residual.length !== stride * nz) throw new Error('Unexpected T1 grid');
    const a = residual.slice();
    // The crop includes a zero plane on every side. Each reference is
    // already decoded. Storing in the Uint8Array performs the modulo step.
    for (let z = 1; z < nz; z++)
      for (let y = 1; y < ny; y++) {
        let i = z * stride + y * nx + 1;
        for (let x = 1; x < nx; x++, i++) {
          const pred =
            a[i - 1] +
            a[i - nx] +
            a[i - stride] -
            a[i - 1 - nx] -
            a[i - 1 - stride] -
            a[i - nx - stride] +
            a[i - 1 - nx - stride];
          a[i] += pred < 0 ? 0 : pred > 255 ? 255 : pred;
        }
      }
    let occupied = 0;
    for (let i = 0; i < a.length; i++) if (a[i]) occupied++;
    if (occupied !== meta.support) throw new Error('Unexpected T1 mask');
    return a;
  }
  let ready, maps;
  function decode(encoded) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
    const bytes = atob(encoded);
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < out.length; i++) out[i] = bytes.charCodeAt(i);
    return out;
  }
  async function unpack(encoded) {
    const buffer = decode(encoded);
    const reader = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(reader).arrayBuffer());
  }
  function load() {
    return (ready ??= unpack(S.NeuroVolume.deflate)
      .then(reconstruct)
      .catch((e) => {
        ready = null;
        throw e;
      }));
  }

  function expand(t1, packed) {
    if (packed.length !== 2 * meta.support) throw Error('Unexpected tissue grid');
    const gm = new Uint8Array(t1.length),
      wm = new Uint8Array(t1.length),
      csf = new Uint8Array(t1.length);
    let j = 0;
    for (let i = 0; i < t1.length; i++) {
      if (!t1[i]) continue;
      const b = packed[j++];
      gm[i] = (b & 15) * 17;
      wm[i] = (b >> 4) * 17;
      csf[i] = (packed[j++] & 15) * 17;
    }
    if (j !== packed.length) throw Error('Unexpected brain support');
    return Object.freeze({ t1, gm, wm, csf });
  }
  function fields() {
    return (maps ??= Promise.all([load(), unpack(S.NeuroVolume.probabilities)])
      .then(([a, p]) => expand(a, p))
      .catch((e) => {
        maps = null;
        throw e;
      }));
  }

  function sections(a, axis, location) {
    const dims = [1, nx, stride],
      { h, v } = axes[axis];
    const start = index(snap(origin.map((o, i) => (i === axis ? location : o))));
    const w = size[h],
      height = size[v],
      buf = new Uint8Array(w * height);
    for (let j = 0; j < height; j++) {
      let k = start + (height - 1 - j) * dims[v] + (axis === 0 ? (w - 1) * dims[h] : 0);
      const step = axis === 0 ? -dims[h] : dims[h];
      for (let i = 0; i < w; i++, k += step) buf[j * w + i] = a[k];
    }
    return { width: w, height, data: buf };
  }
  function layout(axis, w, h, margin = 12) {
    const { h: across, v: up } = axes[axis];
    const scale = Math.max(0.001, Math.min((w - 2 * margin) / size[across], (h - 2 * margin) / size[up]));
    const horizontal = axis === 0 ? -scale : scale;
    const x = w * 0.5 - horizontal * midpoint[across],
      y = h * 0.5 + scale * midpoint[up];
    const point = (p) => [x + horizontal * p[across], y - scale * p[up]];
    function cursor(u, v, from) {
      const next = from.slice();
      next[across] = (u - x) / horizontal;
      next[up] = (y - v) / scale;
      return snap(next);
    }
    return { x, y, scale, horizontal, point, cursor };
  }
  S.NeuroMRI = Object.freeze({
    installMRI,
    size,
    origin,
    last,
    midpoint,
    guide,
    axes,
    load,
    fields,
    unpack,
    expand,
    reconstruct,
    index,
    snap,
    contains,
    sections,
    layout,
  });
})(globalThis.HWMStudio);
