/* Two bipolar channel guides on the reference scalp. The midsagittal
 * placement is illustrative. Sleep Cassette has no participant coordinates.
 * See tools/evidence/SLEEP.md for the reference frame and conventions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const names = ['Fpz', 'Cz', 'Pz', 'Oz'];
  const pairs = ['Fpz–Cz', 'Pz–Oz'];
  const colors = ['#6befe2', '#ffb77f'];
  const mid = -0.001,
    cy = 1.598,
    cz = -0.008;
  const unit = (v) => {
    const l = Math.hypot(...v);
    if (!(l > 0)) throw Error('Degenerate scalp frame');
    return v.map((c) => c / l);
  };
  const delta = (a, b) => a.map((v, i) => v - b[i]);
  const move = (a, d, k) => a.map((v, i) => v + k * d[i]);

  // Intersect each triangle with the plane through the nasal midline.
  // Sample the outer envelope with a fan from the cranial interior.
  function meridian(body) {
    const p = body.ranges.get('FJ2810'),
      { indices: f, vertices: v } = body.layers[0];
    const segments = [];
    const end = p.layerStart + 3 * p.m;
    for (let j = p.layerStart; j < end; j += 3) {
      if (v[12 * f[j] + 1] < 1.51) continue;
      const cuts = [];
      for (let k = 0; k < 3; k++) {
        const a = 12 * f[j + k],
          b = 12 * f[j + ((k + 1) % 3)];
        if (v[a] < mid === v[b] < mid) continue;
        const t = (mid - v[a]) / (v[b] - v[a]);
        const at = (i) => v[a + i] + t * (v[b + i] - v[a + i]);
        cuts.push([at(1) - cy, at(2) - cz]);
      }
      if (cuts.length === 2) segments.push(cuts);
    }
    const start = Math.atan2(0.013, 0.101),
      endAngle = Math.PI - Math.atan2(0.008, 0.102);
    const curve = [],
      length = [0];
    for (let i = 0; i <= 256; i++) {
      const angle = start + ((endAngle - start) * i) / 256;
      const y = Math.sin(angle),
        z = Math.cos(angle);
      let radius = 0;
      for (const [[a, b], [c, d]] of segments) {
        const u = a * z - b * y,
          w = c * z - d * y;
        if (u < 0 === w < 0) continue;
        const t = u / (u - w);
        radius = Math.max(radius, (a + t * (c - a)) * y + (b + t * (d - b)) * z);
      }
      if (radius < 0.065 || radius > 0.15) throw Error('Scalp reference outside expected range');
      const q = [mid, cy + radius * y, cz + radius * z];
      if (i) length.push(length[i - 1] + Math.hypot(...delta(q, curve[i - 1])));
      curve.push(q);
    }
    const total = length[length.length - 1];
    function at(s) {
      const d = Math.min(1, Math.max(0, s)) * total;
      const j = Math.max(
        1,
        length.findIndex((x) => x >= d),
      );
      return move(curve[j - 1], delta(curve[j], curve[j - 1]), (d - length[j - 1]) / (length[j] - length[j - 1]));
    }
    function site(s) {
      const t = unit(delta(at(s + 0.022), at(s - 0.022)));
      const normal = [0, -t[2], t[1]];
      const point = at(s);
      return { point, t, normal, top: move(point, normal, 0.008) };
    }
    return { total, site, at };
  }

  // Build a fine tube and paired, ringed pads on their own layers. These
  // are lab annotations only. They never enter atlas picking or body state.
  function sensors(path, index) {
    const v = [],
      f = [];
    const id = 3800 + index,
      rgb = parseInt(colors[index].slice(1), 16);
    function ring(p, ex, ey, radius, n, paint, slope, join, count) {
      const start = v.length / 12;
      for (let j = 0; j < count; j++) {
        const a = (j * 2 * Math.PI) / count;
        const e = ex.map((c, k) => c * Math.cos(a) + ey[k] * Math.sin(a));
        const vertex = move(p, e, radius);
        const normal = e.map((c, k) => c * Math.cos(slope) + n[k] * Math.sin(slope));
        v.push(...vertex, ...normal, 0, 1, 0, paint, 3 * 4096 + id, 0.99);
        if (!join) continue;
        const x = start + j,
          b = start + ((j + 1) % count);
        f.push(x - count, b - count, x, x, b - count, b);
      }
    }
    const right = [1, 0, 0];
    const [start, stop] = index ? [0.7, 0.9] : [0.1, 0.5];
    for (let i = 0; i <= 80; i++) {
      const { point, normal, t } = path.site(start + ((stop - start) * i) / 80);
      ring(move(point, normal, 0.0029), right, normal, 0.00115, t, rgb, 0, i > 0, 10);
    }
    for (const s of [start, stop]) {
      const { point, t, normal } = path.site(s);
      const disc = (r, h, paint, slope, join = true) =>
        ring(move(point, normal, h / 1000), right, t, r / 1000, normal, paint, slope, join, 28);
      disc(6.9, -1, 0x162b39, 0, false);
      disc(6.9, 2.3, 0x405668, 0);
      disc(6.3, 3.1, 0xb0d9de, 1);
      disc(5.9, 3.15, 0xb0d9de, 1.57);
      disc(5.7, 3.22, 0x152c3c, 1.5);
      disc(5.6, 4.55, 0x152c3c, 0);
      disc(5.25, 5.3, rgb, 0.66);
      disc(4.25, 5.85, rgb, 1.45);
      disc(3.9, 5.9, 0x1c3045, 1.54);
      disc(3.1, 6.22, 0x1c3045, 1.56);
      disc(2.45, 6.8, rgb, 1.04);
      disc(1.5, 7.25, 0xf2fcff, 1.38);
      const center = v.length / 12;
      v.push(...move(point, normal, 0.0073), ...normal, 0, 1, 0, 0xe0ffff, 3 * 4096 + id, 1);
      for (let j = 0; j < 28; j++) f.push(center - 28 + j, center - 28 + ((j + 1) % 28), center);
    }
    return {
      vertices: new Float32Array(v),
      indices: new Uint32Array(f),
      count: v.length / 12,
      triangles: f.length / 3,
    };
  }

  function cranial(layer, blood, parts) {
    const v = layer.vertices,
      f = layer.indices;
    const mapped = new Int32Array(layer.count).fill(-1);
    const indices = [],
      vertices = [];
    for (let j = 0; j < f.length; j += 3) {
      if (blood && parts[v[f[j] * 12 + 10] & 4095].group !== 'cerebral arteries') continue;
      if (Math.max(v[12 * f[j] + 1], v[12 * f[j + 1] + 1], v[12 * f[j + 2] + 1]) < 1.408) continue;
      for (let k = 0; k < 3; k++) {
        const a = f[j + k];
        if (mapped[a] === -1) {
          mapped[a] = vertices.length / 12;
          for (let n = 0; n < 12; n++) vertices.push(v[a * 12 + n]);
        }
        indices.push(mapped[a]);
      }
    }
    return {
      vertices: new Float32Array(vertices),
      indices: new Uint32Array(indices),
      count: vertices.length / 12,
      triangles: indices.length / 3,
    };
  }
  let saved;
  function geometry() {
    if (saved) return saved;
    const body = B.anatomy(),
      path = meridian(body);
    const empty = { vertices: new Float32Array(0), indices: new Uint32Array(0), count: 0, triangles: 0 };
    const layers = body.layers.map((l, i) => ([0, 2, 3, 7].includes(i) ? cranial(l, i === 7, body.byId) : empty));
    layers[6] = sensors(path, 0);
    layers[5] = sensors(path, 1);
    const sites = [0.1, 0.5, 0.7, 0.9].map(path.site);
    saved = { layers, path, sites };
    return saved;
  }
  function camera(yaw, pitch, w, h, zoom = 1) {
    const v = { ...B.initialView(), yaw, pitch };
    const f = B.frame(v, w, h);
    const [x, y] = f.project([mid, 1.603, -0.003]);
    return {
      ...v,
      x: (w / 2 - x) / f.scale,
      y: (y - h / 2) / f.scale,
      zoom: (Math.min(w / 0.305, h / 0.313) * zoom) / f.scale,
    };
  }
  function state(lead, mode = 0) {
    const levels = [
      [0.46, 0, 0.04, 1, 0, 1, 1, 0.94],
      [0.79, 0, 0, 0.56, 0, 1, 1, 0.09],
      [0.07, 0, 0.99, 0.08, 0, 1, 1, 0.07],
    ][mode];
    levels[lead ? 6 : 5] = 0.58;
    return { levels, reveal: mode === 0 };
  }
  S.SleepHead = Object.freeze({ geometry, camera, state, colors, pairs, names });
})(globalThis);
