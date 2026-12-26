/* Public SPARC v5 field in micrometres. z increases into the optical stack.
 * The contours and type IV collagen traces are annotations, never extra assays. */
(function (S) {
  'use strict';
  const D = S.IsletData,
    [nx, ny, nz] = D.size,
    pitch = D.nativePitch;
  const count = nx * ny * nz,
    span = D.shape.map((v, i) => v * pitch[i]);
  // Central bands have 2-pixel pitch. The outer bands use 4 pixels.
  // Both the sampler and the renderer work in physical positions.
  const [first, last] = D.fine;
  const inner = (last - first) / 2;
  function coordinate(x, axis = 0) {
    if (axis === 2) return x;
    const u = x / pitch[axis];
    return (u + Math.max(0, Math.min(last - first, u - first))) / 4;
  }
  function physical(index) {
    const n = Math.max(0, Math.min(inner, index - first / 4));
    return (4 * index - 2 * n) * pitch[0];
  }
  const centers = Float64Array.from({ length: nx }, (_, i) => physical(i + 0.5));
  const widths = Float64Array.from({ length: nx }, (_, i) => physical(i + 1) - physical(i));
  function expand(text, delta = false) {
    const s = atob(text),
      out = new Uint8Array(count);
    let j = 0;
    for (let i = 0; i < s.length; ) {
      const code = s.charCodeAt(i++),
        n = (code & 127) + 1;
      if (code < 128) j += n;
      else {
        if (i + n > s.length) throw new RangeError('Incomplete section');
        for (let k = 0; k < n; k++) out[j++] = s.charCodeAt(i++);
      }
    }
    if (j !== out.length) throw new RangeError('Wrong field dimensions');
    if (delta) for (let i = 1; i < out.length; i++) if (i % nx) out[i] += out[i - 1];
    return out;
  }
  function decode() {
    const s = atob(D.traces);
    let i = 0;
    function read() {
      if (i + 2 > s.length) throw new RangeError('Missing coordinate');
      return s.charCodeAt(i++) + 256 * s.charCodeAt(i++);
    }
    const list = Array.from({ length: D.edges }, () =>
      Array.from({ length: read() }, () => [read() / 100 - 1, read() / 100 - 1, read() / 100 - 1, read() / 100]),
    );
    if (i !== s.length) throw new RangeError('Excess trace data');
    return list;
  }
  // Radius comes from the XML. Thin traces retain partial coverage near the
  // sample boundary. A repeated endpoint represents no physical path length.
  function raster(paths) {
    const result = new Uint8Array(count),
      margin = 1.25;
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          dz = b[2] - a[2],
          dd = b[3] - a[3];
        const sq = dx * dx + dy * dy + dz * dz;
        if (!sq) continue;
        const r = Math.max(a[3], b[3]) / 2 + margin;
        const lo = a.slice(0, 3).map((v, j) => Math.max(0, Math.floor(coordinate(Math.min(v, b[j]) - r, j))));
        const hi = a
          .slice(0, 3)
          .map((v, j) => Math.min(D.size[j], Math.ceil(coordinate(Math.max(v, b[j]) + r, j))));
        for (let z = lo[2]; z < hi[2]; z++) {
          const w = z + 0.5 - a[2];
          for (let y = lo[1]; y < hi[1]; y++) {
            const v = centers[y] - a[1];
            let at = (z * ny + y) * nx + lo[0];
            for (let x = lo[0]; x < hi[0]; x++, at++) {
              const u = centers[x] - a[0];
              const t = Math.min(1, Math.max(0, (dx * u + dy * v + dz * w) / sq));
              const distance = Math.sqrt((u - dx * t) ** 2 + (v - dy * t) ** 2 + (w - dz * t) ** 2);
              const cover = Math.min(1, 0.5 + ((a[3] + t * dd) / 2 - distance) / (2 * margin));
              if (cover > 0) result[at] = Math.max(result[at], Math.round(255 * cover));
            }
          }
        }
      }
    }
    return result;
  }
  let cached = null;
  function field() {
    if (cached) return cached;
    const rgba = new Uint8Array(count * 4);
    D.packed.forEach((s, c) => {
      const a = expand(s, c === 3);
      for (let i = 0; i < count; i++) rgba[4 * i + c] = a[i];
    });
    const vessel = raster(decode());
    return (cached = { rgba, vessel });
  }
  const home = () => ({
    yaw: -0.24,
    pitch: 0.36,
    focus: [211, 207, 25],
    zoom: 1,
    channels: [1, 1, 1, 0],
    region: 1,
    solid: true,
    exposure: 1,
    slab: 0,
    depth: 23,
  });
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  function planes(v) {
    const near = v.slab ? Math.max(0, v.depth - (v.slab === 2 ? 1 : 0)) : 0;
    const far = v.slab === 2 ? Math.min(nz, v.depth + 2) : nz;
    return { near, far };
  }
  function frame(width, height, v) {
    const u = Math.cos(v.yaw),
      s = Math.sin(v.yaw),
      b = Math.cos(v.pitch),
      a = Math.sin(v.pitch);
    const unit =
      (v.local ? Math.min(width / 162, height / 155) : Math.min(width / 300, height / 241)) * v.zoom;
    const right = [u, 0, -s],
      down = [-s * a, b, -u * a],
      front = [s * b, a, u * b];
    const { near, far } = planes(v);
    const f = v.focus;
    function ray(x, y) {
      return f.map((q, j) => q + (right[j] * (x - width / 2) + down[j] * (y - height / 2)) / unit);
    }
    function point(p) {
      const d = p.map((x, j) => x - f[j]);
      return [width / 2 + unit * dot(d, right), height / 2 + unit * dot(d, down), dot(d, front)];
    }
    return { near, far, width, height, unit, focus: f, right, down, front, point, ray };
  }
  function nearest(i, j, k) {
    return (k * ny + j) * nx + i;
  }
  function pick(v, view, x, y, crop = null) {
    const { rgba, vessel } = crop ?? field(),
      pos = view.ray(x, y);
    const { near, far, front } = view;
    let best = null,
      score = 0;
    for (let t = -640; t < 640; t += crop ? 0.26 : 0.6) {
      const px = pos[0] + t * front[0],
        py = pos[1] + t * front[1],
        pz = pos[2] + t * front[2];
      if (px < 0 || px >= span[0] || py < 0 || py >= span[1] || pz < near || pz >= far) continue;
      const [col, row] = crop ? crop.ij(px, py) : [Math.floor(coordinate(px)), Math.floor(coordinate(py))];
      if (crop && (col < 0 || row < 0 || col >= crop.shape[0] || row >= crop.shape[1])) continue;
      const plane = Math.floor(pz);
      const idx = crop ? (plane * crop.shape[1] + row) * crop.shape[0] + col : nearest(col, row, plane);
      if (v.region === 2 && rgba[4 * idx + 3] < 128) continue;
      const samples = [rgba[4 * idx], rgba[4 * idx + 1], rgba[4 * idx + 2], vessel[idx]];
      const strengths = samples.map((q, j) => q * v.channels[j]);
      const s = Math.max(...strengths);
      if (s > score) {
        score = s;
        const site = [(crop?.xs ?? centers)[col], (crop?.ys ?? centers)[row], plane + 0.5];
        best = { site, samples, plane, kind: strengths.indexOf(s) };
      }
    }
    return best;
  }
  S.Islet = Object.freeze({
    expand,
    decode,
    field,
    frame,
    planes,
    home,
    pick,
    span,
    coordinate,
    centers,
    widths,
  });
})(globalThis.HWMStudio);
