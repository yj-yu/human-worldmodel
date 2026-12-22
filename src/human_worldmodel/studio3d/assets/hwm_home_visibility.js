/* Software WebGL spends most of a moving frame processing geometry.
 * Build draw indices from the original vertices and light-map charts.
 * Never drop a patch based on its centre or on a guessed room number. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const full = [-1, -1, 1, 1];

  // Four homogeneous side planes, optionally restricted to the mirror
  // rectangle, and the near and far planes. Test the support point of
  // the whole box against each one. Touching a plane stays visible.
  function planes(m, frame = full) {
    const list = [];
    for (let i = 0; i < 3; i++) {
      for (const sign of [1, -1]) {
        const u = i === 2 ? 1 : sign > 0 ? -frame[i] : frame[i + 2];
        const col = (j) => sign * m[i + j * 4] + u * m[3 + j * 4];
        const a = col(0),
          b = col(1),
          c = col(2);
        list.push({ a, b, c, d: col(3), x: a > 0 ? 3 : 0, y: b > 0 ? 4 : 1, z: c > 0 ? 5 : 2 });
      }
    }
    return list;
  }
  function outside(box, clip) {
    for (let i = 0; i < clip.length; i++) {
      const q = clip[i];
      if (q.a * box[q.x] + q.b * box[q.y] + q.c * box[q.z] + q.d < -0.0005) return true;
    }
    return false;
  }
  // Every corner must project into the same solid segment of a partition.
  // Openings between segments, exterior geometry, mirrors and the dollhouse
  // view are deliberately conservative.
  function hidden(box, eye, walls) {
    if (box[1] < 0 || box[4] > 2.72) return false;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i],
        x = w[2] - w[0] < w[3] - w[1];
      const u = x ? 0 : 2,
        v = 2 - u,
        at = x ? 0 : 1,
        from = 1 - at;
      const plane = (w[at] + w[at + 2]) * 0.5,
        a = plane - eye[u];
      if (a > 0 ? box[u] <= plane + 0.001 : box[u + 3] >= plane - 0.001) continue;
      const near = w[from] + 0.001,
        far = w[from + 2] - 0.001;
      const s = a / (box[u] - eye[u]),
        t = a / (box[u + 3] - eye[u]);
      const lo = box[v] - eye[v],
        hi = box[v + 3] - eye[v];
      if (eye[v] + Math.min(s * lo, t * lo) > near && eye[v] + Math.max(s * hi, t * hi) < far) return true;
    }
    return false;
  }
  function bounds(points) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < points.length; i += 6)
      for (let j = 0; j < 3; j++) {
        b[j] = Math.min(b[j], points[i + j]);
        b[j + 3] = Math.max(b[j + 3], points[i + j]);
      }
    return b;
  }
  // Preserve all profile rows on a cup and both boundaries of a bevel.
  // Neighbouring box faces must choose exactly the same edge vertices.
  function draft(p, base, exact) {
    const { nx, ny, rounded, spin } = p;
    const bevel = rounded > 1;
    const step = spin && nx >= 12 && !(nx % 2) ? 2 : 1;
    if (!bevel && step === 1) return exact;
    const edge = [0, rounded, rounded + 1, nx];
    const cuts = (n) => Array.from({ length: n + 1 }, (_, i) => i);
    const u = bevel ? edge : cuts(nx / step).map((i) => step * i),
      v = bevel ? edge : cuts(ny);
    const indices = new Uint32Array((u.length - 1) * (v.length - 1) * 6);
    let k = 0;
    for (let j = 1; j < v.length; j++) {
      const row = base + v[j - 1] * (nx + 1),
        next = base + v[j] * (nx + 1);
      for (let i = 1; i < u.length; i++) {
        const a = u[i - 1],
          b = u[i];
        indices[k++] = row + a;
        indices[k++] = row + b;
        indices[k++] = next + a;
        indices[k++] = next + a;
        indices[k++] = row + b;
        indices[k++] = next + b;
      }
    }
    return indices;
  }
  function create(patches, geometry) {
    let index = 0,
      base = 0;
    const items = patches.map((p) => {
      const count = p.nx * p.ny * 6;
      const exact = geometry.indices.subarray(index, index + count);
      const fast = draft(p, base, exact);
      base += (p.nx + 1) * (p.ny + 1);
      index += count;
      const b = bounds(p.points);
      let back = null;
      if (p.solid) {
        const [x, y, z, a, d, c] = p.points;
        back = [a, d, c, -x * a - y * d - z * c];
      }
      return { box: b, layer: p.layer, exact, fast, back };
    });
    const out = new Uint32Array(index);
    const walls = S.HomeMap.walls;
    // The caller uploads immediately. Reuse a single index array even when
    // the reflected and direct view are rendered back to back.
    function choose({ eye, vp }, plan = false, quick = false, mirror = 0, frame = full, bank = null) {
      const clip = planes(vp, frame);
      const [x, y, z] = eye;
      const indoor = !plan && !mirror && x >= -4.8 && x <= 5 && z >= -3.75 && z <= 3.75 && y > 0 && y < 2.72;
      let n = 0;
      for (let i = 0; i < items.length; i++) {
        const o = items[i],
          b = o.box;
        if (plan && (o.layer === 2 || o.layer === 3 || (o.layer === 1 && b[1] > 0.651))) continue;
        if (mirror && b[0] >= mirror) continue;
        if (bank && (o.layer === 3 || b[bank.axis + 3] < bank.at + 0.063)) continue;
        if (outside(b, clip)) continue;
        const a = o.back;
        if (quick && indoor && a && a[0] * x + a[1] * y + a[2] * z + a[3] < -0.0001) continue;
        if (quick && indoor && hidden(b, eye, walls)) continue;
        const indices = quick ? o.fast : o.exact;
        out.set(indices, n);
        n += indices.length;
      }
      return out.subarray(0, n);
    }
    return { choose };
  }
  S.HomeVisibility = Object.freeze({ create, bounds, planes, outside, hidden });
})(globalThis);
