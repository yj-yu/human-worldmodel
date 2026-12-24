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
  // Clip the whole projected rectangle, including the near plane. A person
  // can stand close enough that all four corners are off the screen.
  function polygon(m, { axis, at }, [l, b, r, t]) {
    let points = [
      [l, b],
      [l, t],
      [r, t],
      [r, b],
    ].map(([across, other]) => {
      const x = axis === 0 ? at : across,
        y = axis === 1 ? at : other,
        z = axis === 0 ? across : axis === 1 ? other : at;
      return [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    });
    for (const plane of [2, 0, 1]) {
      for (const sign of [-1, 1]) {
        if (!points.length) return [];
        const clipped = [];
        const side = (p) => p[3] + sign * p[plane];
        let a = points.at(-1),
          da = side(a);
        for (const b of points) {
          const db = side(b);
          if (da < 0 !== db < 0) clipped.push(a.map((v, i) => v + ((b[i] - v) * da) / (da - db)));
          if (db >= 0) clipped.push(b);
          a = b;
          da = db;
        }
        points = clipped;
      }
    }
    return points.map(([x, y, , w]) => [0.5 + (0.5 * x) / w, 0.5 + (0.5 * y) / w]);
  }
  // In plan view a full-height partition casts an interval on the plane
  // of the glass. Subtract just its centre line, inset at both ends.
  // The extra visible slivers keep the test conservative at door jambs.
  function openings(eye, { axis, at, panes }, walls = S.HomeMap.walls) {
    if (axis === 1) return panes;
    const depth = eye[axis],
      side = eye[2 - axis],
      span = at - depth;
    if (Math.abs(span) < 1e-6 || eye[1] < 0 || eye[1] > 2.72) return panes;
    const u = axis / 2,
      v = 1 - u;
    for (const w of walls) {
      let start, end;
      if (w[u + 2] - w[u] < w[v + 2] - w[v]) {
        // Face-on wall. All points project at a common depth.
        const f = ((w[u] + w[u + 2]) * 0.5 - depth) / span;
        if (f <= 0.00001 || f >= 0.99999) continue;
        start = side + (w[v] + 0.004 - side) / f;
        end = side + (w[v + 2] - 0.004 - side) / f;
      } else {
        // A return wall can straddle either the eye or the glass.
        const a = (w[u] + 0.004 - depth) / span,
          b = (w[u + 2] - 0.004 - depth) / span;
        const near = Math.max(0.00001, Math.min(a, b)),
          far = Math.min(0.99999, Math.max(a, b));
        if (near >= far) continue;
        const delta = (w[v] + w[v + 2]) * 0.5 - side;
        start = side + delta / (delta > 0 ? far : near);
        end = side + delta / (delta > 0 ? near : far);
      }
      if (start >= end) continue;
      const kept = [];
      for (const rect of panes) {
        const [l, b, r, t] = rect;
        if (start >= r || end <= l || b < 0 || t > 2.72) kept.push(rect);
        else {
          if (l < start) kept.push([l, b, start, t]);
          if (r > end) kept.push([end, b, r, t]);
        }
      }
      panes = kept;
      if (!panes.length) break;
    }
    return panes;
  }
  function aperture({ eye, vp }, bank) {
    const region = [1, 1, 0, 0];
    for (const rect of openings(eye, bank)) {
      for (const [x, y] of polygon(vp, bank, rect)) {
        region[0] = Math.min(region[0], x);
        region[1] = Math.min(region[1], y);
        region[2] = Math.max(region[2], x);
        region[3] = Math.max(region[3], y);
      }
    }
    return region[0] < region[2] && region[1] < region[3] ? region : null;
  }
  function bounds(points, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]) {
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
  // From inside this apartment every ray to the street crosses a north
  // or west window. Test a whole patch against the four planes through
  // the eye and the sides of each opening. The extra centimetre includes
  // the difference between the virtual glazing and the physical sill.
  function windowCones(eye) {
    const cones = [];
    for (const { axis, at, panes } of S.HomeMap.glazing) {
      const across = 2 - axis,
        range = eye[axis] - at;
      for (const [l, b, r, t] of panes) {
        const cone = [];
        function edge(i, limit, sign) {
          const slope = (limit - eye[i]) * sign;
          const n = [0, 0, 0];
          n[axis] = slope;
          n[i] = range * sign;
          const [a, b, c] = n;
          cone.push({
            a,
            b,
            c,
            d: -(a * eye[0] + b * eye[1] + c * eye[2]),
            x: a > 0 ? 3 : 0,
            y: b > 0 ? 4 : 1,
            z: c > 0 ? 5 : 2,
          });
        }
        edge(across, l - 0.01, 1);
        edge(across, r + 0.01, -1);
        edge(1, b - 0.01, 1);
        edge(1, t + 0.01, -1);
        cones.push(cone);
      }
    }
    return cones;
  }
  function throughWindow(box, cones) {
    for (let i = 0; i < cones.length; i++) if (!outside(box, cones[i])) return true;
    return false;
  }
  // Project the walking figure, the contact shadow and the full
  // sweep of the directional shadow down to the floor slab.
  function planFootprint(view, width, height, center, ray, direct, bodyBox) {
    const m = view.vp;
    let left = width,
      right = 0,
      bottom = height,
      top = 0;
    const grow = (x, y, z) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0.04) {
        left = bottom = 0;
        right = width;
        top = height;
        return;
      }
      const a = width * 0.5 * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w);
      const b = height * 0.5 * (1 + (m[1] * x + m[5] * y + m[9] * z + m[13]) / w);
      left = Math.min(left, a);
      right = Math.max(right, a);
      bottom = Math.min(bottom, b);
      top = Math.max(top, b);
    };
    // Apply the same 1.2 m distance cutoff as footShadow. Include
    // raised sills and a little of the floor slab below zero.
    for (const dx of [-1.21, 1.21])
      for (const dz of [-1.21, 1.21]) for (const y of [-0.32, 0.1]) grow(center[0] + dx, y, center[1] + dz);
    for (const x of [bodyBox[0] - 0.035, bodyBox[3] + 0.035])
      for (const y of [bodyBox[1] - 0.035, bodyBox[4] + 0.035])
        for (const z of [bodyBox[2] - 0.035, bodyBox[5] + 0.035]) {
          grow(x, y, z);
          if (direct) {
            // A room ray cannot travel more than 16 m. Bound near-
            // horizontal projections before they pass behind the lens.
            const d = Math.min(16, (y + 0.32) / Math.max(0.001, ray[1]));
            grow(x - d * ray[0], y - d * ray[1], z - d * ray[2]);
          }
        }
    return [left, bottom, right, top];
  }
  // Use whole 2x2 derivative quads with an extra edge margin for the
  // shadow filter. Both the old and the new position need repainting.
  function planRegion(box, prior, width, height) {
    const lower = (i) => Math.max(0, 2 * Math.floor(Math.min(box[i], prior[i]) * 0.5) - 4);
    const upper = (i, limit) => Math.min(limit, 2 * Math.ceil(Math.max(box[i], prior[i]) * 0.5) + 4);
    const x = lower(0),
      y = lower(1),
      w = upper(2, width) - x,
      h = upper(3, height) - y;
    return w > 0 && h > 0 ? [x, y, w, h] : null;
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
      return {
        box: b,
        layer: p.layer,
        street: p.m === S.HomeMesh.Mat.city,
        exact,
        fast,
        back,
        thin: p.city?.thin,
      };
    });
    const out = new Uint32Array(index);
    const walls = S.HomeMap.walls;
    // The caller uploads immediately. Reuse a single index array even when
    // the reflected and direct view are rendered back to back.
    function choose(
      { eye, vp },
      plan = false,
      quick = false,
      mirror = 0,
      frame = full,
      bank = null,
      deck = false,
    ) {
      const clip = planes(vp, frame);
      const [x, y, z] = eye;
      const indoor =
        !plan &&
        !mirror &&
        !bank?.exterior &&
        x >= -4.8 &&
        x <= 5 &&
        z >= -3.75 &&
        z <= 3.75 &&
        y > 0 &&
        y < 2.72;
      const cones = indoor ? windowCones(eye) : null;
      let n = 0;
      for (let i = 0; i < items.length; i++) {
        const o = items[i],
          b = o.box;
        if (
          plan &&
          (o.layer === 2 || (o.layer === 3 && (!deck || o.street)) || (o.layer === 1 && b[1] > 0.651))
        )
          continue;
        if (mirror && b[0] >= mirror) continue;
        if (
          bank &&
          (bank.axis === 1
            ? b[4] < 0.003
            : bank.exterior
              ? b[bank.axis] > bank.at - 0.025
              : o.layer === 3 || b[bank.axis + 3] < bank.at + 0.063)
        )
          continue;
        if (quick && o.thin) continue;
        if (outside(b, clip)) continue;
        if (cones && o.layer === 3 && !throughWindow(b, cones)) continue;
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
  S.HomeVisibility = Object.freeze({
    create,
    planFootprint,
    planRegion,
    bounds,
    planes,
    outside,
    hidden,
    openings,
    aperture,
    windowCones,
    throughWindow,
  });
})(globalThis);
