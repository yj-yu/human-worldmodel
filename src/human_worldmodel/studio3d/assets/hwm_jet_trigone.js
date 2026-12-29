/* Modelled outlets on the bladder floor. The BodyParts3D shell has no
 * segmented openings. See tools/evidence/JETS.md for dimensional choices. */
(function (S) {
  'use strict';
  const V = S.Math.Vec3,
    U = S.Urinary;
  const sub = (a, b) => V.sub(a, b, []),
    unit = (v) => V.normalize(v, []),
    cross = (a, b) => V.cross(a, b, []);

  // The reference bladder is star shaped about its bounding-box centre.
  // The three cofactors of each radial triangle give the edge tests for
  // a ray. Walk across adjacent triangles, keeping the last hit as a hint.
  function build() {
    const { xyz, faces, center } = U.reference();
    const points = Array.from({ length: xyz.length / 3 }, (_, i) =>
      sub(xyz.subarray(3 * i, 3 * i + 3), center),
    );
    let low = 0;
    for (let i = 1; i < points.length; i++) if (points[i][1] < points[low][1]) low = i;
    const edges = new Map(),
      next = new Int32Array(faces.length),
      inv = [];
    let home = 0;
    for (let i = 0; i < faces.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const k = i + j,
          a = faces[i + ((j + 1) % 3)],
          b = faces[i + ((j + 2) % 3)],
          c = faces[k];
        const key = Math.min(a, b) * points.length + Math.max(a, b);
        if (edges.has(key)) {
          const other = edges.get(key);
          next[k] = other - (other % 3);
          next[other] = i;
          edges.delete(key);
        } else edges.set(key, k);
        const n = cross(points[a], points[b]);
        const det = V.dot(n, points[c]);
        if (det <= 0) throw Error('Bladder orientation');
        inv.push(V.scale(n, 1 / det, []));
        if (c === low) home = i;
      }
    }
    if (edges.size) throw Error('Open trigone mesh');
    function cast(direction, index = home) {
      let step = 0;
      // Fall back to an exhaustive scan if the edge search cycles near a vertex.
      for (let p = -3; p < faces.length; ) {
        if (step++ > 160) {
          p += 3;
          if (p >= faces.length) break;
          index = p;
        }
        const a = V.dot(direction, inv[index]),
          b = V.dot(direction, inv[index + 1]),
          c = V.dot(direction, inv[index + 2]);
        const lo = Math.min(a, b, c);
        if (lo >= -1e-9) {
          const total = a + b + c;
          return {
            index,
            weights: [a / total, b / total, c / total],
            offset: V.scale(direction, 1 / total, []),
          };
        }
        index = next[index + (lo === a ? 0 : lo === b ? 1 : 2)];
      }
      throw Error('Missed bladder triangle');
    }
    return { cast, pole: points[low], home, normals: S.Math.computeSmoothNormals(xyz, faces) };
  }
  let cached;
  const lookup = () => (cached ??= build());
  const pos = (state, mark, factor = 1) =>
    state.center.map((v, i) => v + mark.offset[i] * state.scale[i] * factor);
  const dist = 25;
  // A common 25 mm chord from the inferior pole, on two posterolateral
  // arcs. We use no pressure-volume conversion or individual sex parameter.
  function seat(state, left) {
    const { cast, pole, home } = lookup();
    const neck = pos(state, { offset: pole }, state.inner);
    const dir = unit(pole);
    const lateral = [left ? 0.52 : -0.52, 0, -Math.sqrt(1 - 0.52 ** 2)];
    let lo = 0,
      hi = Math.PI,
      index = home,
      mark,
      outlet;
    for (let k = 0; k < 29; k++) {
      const angle = (lo + hi) / 2;
      const ray = V.scaleAndAdd(V.scale(dir, Math.cos(angle), []), lateral, Math.sin(angle), []);
      mark = cast(ray, index);
      outlet = pos(state, mark, state.inner);
      index = mark.index;
      if (V.distance(outlet, neck) < dist) lo = angle;
      else hi = angle;
    }
    // Smooth atlas normals, transported by the inverse transpose.
    const { normals } = lookup(),
      { faces } = U.reference();
    const inward = unit(
      state.scale.map(
        (scale, k) =>
          -mark.weights.reduce((sum, w, i) => sum + w * normals[3 * faces[index + i] + k], 0) / scale,
      ),
    );
    return { mark, neck, outlet, inward };
  }
  // Trace a continuation from the first contact on the atlas to a lower
  // aperture. Stay on the exterior until the short terminal wall passage.
  function continuation(state, source) {
    const { cast } = lookup(),
      left = source.row.part.key === 'FJ3144';
    const mouth = seat(state, left);
    const a = unit(source.mark.offset),
      b = unit(mouth.mark.offset);
    const trace = [];
    let last = source.mark.index;
    for (let i = 0; i <= 48; i++) {
      const q = cast(V.lerp(a, b, i / 48, []), last);
      last = q.index;
      trace.push({ point: pos(state, q), q });
    }
    let length = 0;
    for (let j = trace.length - 1; j >= 0; j--) {
      const t = trace[j];
      if (j + 1 < trace.length) length += V.distance(trace[j + 1].point, t.point);
      t.remaining = length;
    }
    const lift = Math.min(1.55, length / 18);
    const points = trace.map(({ remaining, point, q }, i) => {
      if (i === 0) return point;
      const outside = Math.min(1, (length - remaining) / 6, remaining / 12);
      const below = 1 - Math.min(1, remaining / 12);
      const factor = 1 + (outside * lift) / V.distance(point, state.center) - (1 - state.inner) * below;
      return pos(state, q, factor);
    });
    return { ...mouth, points };
  }
  S.JetTrigone = Object.freeze({ seat, continuation, dist });
})(globalThis.HWMStudio);
