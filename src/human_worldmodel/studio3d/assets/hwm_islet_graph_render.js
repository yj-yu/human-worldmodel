/* Orthographic tube renderer. The pick buffer stores the generating segment
 * and its axis position at the visible surface, including rounded end caps. */
(function (S) {
  'use strict';
  const G = S.IsletGraph,
    I = S.Islet;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function camera(trip = null, yaw = 0.39, pitch = -0.81) {
    const points = trip?.steps.length
      ? trip.steps.map((q) => q.xyz)
      : G.graph().edges.flatMap((e) => e.line.points);
    const bounds = points.reduce(
      (b, p) => {
        for (let j = 0; j < 3; j++) {
          b[0][j] = Math.min(b[0][j], p[j]);
          b[1][j] = Math.max(b[1][j], p[j]);
        }
        return b;
      },
      [
        [Infinity, Infinity, Infinity],
        [-Infinity, -Infinity, -Infinity],
      ],
    );
    const focus = bounds[0].map((v, j) => (v + bounds[1][j]) / 2);
    const c = { focus, yaw, pitch, zoom: 1, slab: 0, depth: 0 };
    const frame = I.frame(300, 241, c);
    let w = 0,
      h = 0;
    for (const p of points) {
      const [x, y] = frame.point(p);
      w = Math.max(w, 2 * Math.abs(x - 150));
      h = Math.max(h, 2 * Math.abs(y - 120.5));
    }
    c.width = Math.max(w + 37, 30);
    c.height = Math.max(h + 53, 35);
    return c;
  }
  function frame(w, h, state) {
    const px = Math.min(w / state.width, h / state.height) * state.zoom;
    return I.frame(w, h, { ...state, zoom: px / Math.min(w / 300, h / 241) });
  }
  function buffers(w, h) {
    const n = w * h;
    return {
      w,
      h,
      depth: new Float32Array(n),
      hit: new Uint16Array(n),
      arc: new Float32Array(n),
      pixels: new Uint8ClampedArray(n * 4),
    };
  }
  // Maximize z(t) + sqrt(q(t)) over t in [0,1]. q is the squared radius
  // remaining in the viewing direction for the sphere centered at t.
  // Besides the stationary point both end spheres are always candidates.
  function capsule(out, a, b, r, s, id, start, size, marks, muted, tint) {
    const { w, h, depth, hit, arc, pixels } = out;
    const [x0, y0, z0] = a,
      dx = b[0] - x0,
      dy = b[1] - y0,
      dz = b[2] - z0,
      dr = s - r;
    const xMin = Math.max(0, Math.floor(Math.min(x0 - r, b[0] - s)));
    const xMax = Math.min(w - 1, Math.ceil(Math.max(x0 + r, b[0] + s)));
    const yMin = Math.max(0, Math.floor(Math.min(y0 - r, b[1] - s)));
    const yMax = Math.min(h - 1, Math.ceil(Math.max(y0 + r, b[1] + s)));
    const k = dx * dx + dy * dy - dr * dr,
      l = k + dz * dz;
    for (let j = yMin; j <= yMax; j++) {
      const y = j + 0.5 - y0;
      for (let i = xMin; i <= xMax; i++) {
        const x = i + 0.5 - x0,
          m = x * dx + y * dy + r * dr,
          c = r * r - x * x - y * y;
        let t = 0,
          z = c < 0 ? -Infinity : z0 + Math.sqrt(c);
        const end = c + 2 * m - k;
        if (end >= 0) {
          const v = z0 + dz + Math.sqrt(end);
          if (v > z) {
            t = 1;
            z = v;
          }
        }
        const det = m * m + k * c;
        if (det > 0 && l > 0) {
          // Rationalize the stationary point near k=0 for a nearly
          // view-aligned segment or a radius changing as fast as projection.
          const root = dz * Math.sqrt(det / l);
          const u = Math.abs(k) > 1e-8 ? (m + root) / k : (m * m - c * dz * dz) / (l * (m - root));
          if (u > 0 && u < 1) {
            const v = z0 + dz * u + Math.sqrt(det / l);
            if (v > z) {
              t = u;
              z = v;
            }
          }
        }
        const q = j * w + i;
        if (z <= depth[q]) continue;
        depth[q] = z;
        hit[q] = id;
        const d = (arc[q] = start + size * t);
        const radius = r + dr * t;
        const nx = (x - t * dx) / radius,
          ny = (y - t * dy) / radius,
          nz = (z - z0 - t * dz) / radius;
        const diffuse = Math.max(0, (-0.39 * nx - 0.64 * ny + 0.66 * nz + 0.24) / 1.24);
        const shine = Math.pow(Math.max(0, -0.21 * nx - 0.35 * ny + 0.913 * nz), 26);
        const rim = (1 - nz) * (1 - nz);
        const lit = (0.29 + diffuse * 0.79) * tint;
        const hot = marks && marks.some((range) => d >= range[0] - 1e-7 && d <= range[1] + 1e-7);
        const white = shine * (hot ? 105 : 62);
        const o = q * 4;
        if (hot) {
          pixels[o] = 255 * (lit + 0.15) + white;
          pixels[o + 1] = 154 * lit + 38 + white + 27 * rim;
          pixels[o + 2] = 63 * lit + 30 + white + 26 * rim;
        } else {
          const dim = muted ? 0.52 : 1;
          pixels[o] = dim * (52 * lit + 29 * rim + white) + 8;
          pixels[o + 1] = dim * (179 * lit + 52 * rim + white) + 19;
          pixels[o + 2] = dim * (183 * lit + 64 * rim + white) + 28;
        }
        pixels[o + 3] = 255;
      }
    }
  }
  function ranges(trip) {
    const m = new Map();
    if (trip)
      for (const { edge, begin, finish } of trip.legs) {
        if (!m.has(edge)) m.set(edge, []);
        m.get(edge).push([Math.min(begin, finish), Math.max(begin, finish)]);
      }
    return m;
  }
  function raster(out, view, trip, scale, solo = false, minimum = 0.58) {
    const { pixels, hit, depth } = out;
    depth.fill(-Infinity);
    hit.fill(0);
    pixels.fill(0);
    const trace = ranges(trip);
    for (const edge of G.graph().edges) {
      const selected = trace.get(edge);
      if (trip && solo && !selected && edge !== trip.a.edge && edge !== trip.b.edge) continue;
      const muted = trip && edge.group !== trip.a.edge.group;
      const project = (p) => {
        const q = view.point(p);
        q[2] *= -view.unit;
        return q;
      };
      const radius = (q) => Math.max(minimum, q[3] * 0.5 * scale * view.unit);
      const drawPart = (begin, end, origin, distance) => {
        const a = project(begin),
          b = project(end);
        const attenuation = clamp(0.87 + ((a[2] + b[2]) * 0.00048) / view.unit, 0.52, 1.12);
        capsule(
          out,
          a,
          b,
          radius(begin),
          radius(end),
          edge.path,
          origin,
          distance,
          selected,
          muted,
          attenuation,
        );
      };
      for (const part of edge.line.parts) {
        if (!(trip && solo)) {
          drawPart(part.a, part.b, part.start, part.size);
          continue;
        }
        for (const [lo, hi] of selected ?? []) {
          const u = Math.max(lo, part.start),
            v = Math.min(hi, part.start + part.size);
          if (u >= v) continue;
          const at = (d) => part.a.map((n, i) => n + ((part.b[i] - n) * (d - part.start)) / part.size);
          drawPart(at(u), at(v), u, v - u);
        }
      }
    }
    return out;
  }
  // Short-range image-space contact shading. The depth and ID buffers
  // remain untouched. Samples at a distant depth cannot darken the image.
  function shade({ w, h, depth, hit, pixels }, scale) {
    const near = Math.max(1, Math.round(1.6 * scale)),
      far = Math.max(2, Math.round(3.8 * scale));
    const taps = [
      -near,
      near,
      -near * w,
      near * w,
      -far * (w + 1),
      far * (w - 1),
      far * (w + 1),
      -far * (w - 1),
    ];
    for (let y = far; y < h - far; y++)
      for (let q = w * y + far; q < w * (y + 1) - far; q++) {
        if (!hit[q]) continue;
        let occluded = 0;
        for (let i = 0; i < taps.length; i++) {
          const r = q + taps[i];
          const d = depth[r] - depth[q];
          if (d <= 0 || d >= 45 * scale) continue;
          const layer = hit[q] === hit[r] ? 0.23 : 1;
          occluded += layer * Math.min(1, d / (i < 4 ? near : far)) * (1 - d / (45 * scale));
        }
        const weight = 1 - 0.082 * occluded;
        for (let j = 4 * q; j < q * 4 + 3; j++) pixels[j] *= weight;
      }
  }
  function pick(out, x, y, radius = 5) {
    const { w, h, hit, arc } = out;
    let best = Infinity,
      idx = -1;
    for (let j = Math.max(0, Math.floor(y - radius)); j <= Math.min(h - 1, Math.floor(y + radius)); j++)
      for (let i = Math.max(0, Math.floor(x - radius)); i <= Math.min(w - 1, Math.floor(x + radius)); i++) {
        const q = j * w + i;
        const d = (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2;
        if (hit[q] && d <= radius * radius && d < best) {
          best = d;
          idx = q;
        }
      }
    if (idx < 0) return null;
    const id = hit[idx],
      length = G.graph().lookup.get(id).length;
    return G.pin(id, clamp((100 * arc[idx]) / length, 0, 100));
  }
  S.IsletGraphRender = Object.freeze({ camera, frame, buffers, capsule, raster, shade, pick });
})(globalThis.HWMStudio);
