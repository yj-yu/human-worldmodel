/* Millimetre coordinates in the BodyParts3D urinary subset. The outer
 * ureters include branching calyces. Track only their single trunk. */
(function (S) {
  'use strict';
  const U = S.Urinary,
    V = S.Math.Vec3;
  function slice(row, y) {
    const { xyz: v, faces: f } = row;
    // Stitch the intersection by mesh edge, independent of face order.
    const nodes = new Map();
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3,
        b = f[i + 1] * 3,
        c = f[i + 2] * 3;
      const A = v[a + 1] > y,
        B = v[b + 1] > y,
        C = v[c + 1] > y;
      if (A === B && B === C) continue;
      if (A !== B) join(a, b, B === C ? a : b, c);
      else join(a, c, b, c);
    }
    function node(a, b) {
      const id = Math.min(a, b) * v.length + Math.max(a, b);
      let dot = nodes.get(id);
      if (!dot) {
        const u = (y - v[a + 1]) / (v[b + 1] - v[a + 1]);
        dot = { x: v[a] + u * (v[b] - v[a]), z: v[a + 2] + u * (v[b + 2] - v[a + 2]), next: [] };
        nodes.set(id, dot);
      }
      return dot;
    }
    function join(a, b, c, d) {
      const p = node(a, b),
        q = node(c, d);
      p.next.push(q);
      q.next.push(p);
    }
    let x = 0,
      z = 0,
      a = 0,
      first;
    for (const start of nodes.values()) {
      if (start.seen) continue;
      if (first) return null;
      first = start;
      let p = start,
        prev;
      do {
        if (p.seen || p.next.length !== 2) throw Error('Open ureter section');
        p.seen = true;
        const q = p.next[0] === prev ? p.next[1] : p.next[0];
        const w = p.x * q.z - q.x * p.z;
        a += w;
        x += (p.x + q.x) * w;
        z += (p.z + q.z) * w;
        prev = p;
        p = q;
      } while (p !== start);
    }
    return Math.abs(a) > 1e-6 ? { point: [x / (3 * a), y, z / (3 * a)], area: Math.abs(a) / 2 } : null;
  }

  // Intersect the trunk with the closed bladder template. Its wall
  // does not encode open orifices. Keep the triangle and barycentric
  // coordinates of the crossing when the lumen changes volume.
  function crossing(row, from, to) {
    const d = V.sub(to, from, []);
    const { xyz: p, faces: f } = row;
    const a = [],
      edge = [],
      other = [],
      h = [],
      s = [],
      q = [];
    let best = Infinity,
      mark;
    for (let j = 0; j < f.length; j += 3) {
      for (let k = 0; k < 3; k++) {
        a[k] = p[3 * f[j] + k];
        edge[k] = p[3 * f[j + 1] + k] - a[k];
        other[k] = p[3 * f[j + 2] + k] - a[k];
      }
      V.cross(d, other, h);
      const det = V.dot(edge, h);
      if (Math.abs(det) < 1e-10) continue;
      V.sub(from, a, s);
      const u = V.dot(s, h) / det;
      if (u < 0 || u > 1) continue;
      V.cross(s, edge, q);
      const v = V.dot(d, q) / det,
        t = V.dot(other, q) / det;
      if (v >= 0 && u + v <= 1 && t > 0 && t <= 1 && t < best) {
        best = t;
        mark = {
          index: j,
          weights: [1 - u - v, u, v],
          offset: from.map((x, i) => x + d[i] * t - row.center[i]),
        };
      }
    }
    return mark;
  }

  function trunk(row) {
    const { xyz } = row;
    let lo = 1;
    for (let i = 4; i < xyz.length; i += 3) if (xyz[i] < xyz[lo]) lo = i;
    const tip = Array.from(xyz.subarray(lo - 1, lo + 2));
    const rings = [];
    // Keep planes away from quantized vertices. The first disconnected
    // section is the end of the common lumen on both atlas sides.
    for (let y = tip[1] + 0.279; y < tip[1] + 320; y += 1) {
      const section = slice(row, y);
      if (!section) break;
      rings.push(section);
    }
    if (rings.length < 120) throw Error('Short ureter trunk');
    rings.reverse();
    const points = rings.map(({ point }, i) =>
      i && i < rings.length - 1
        ? point.map((x, k) => (rings[i - 1].point[k] + 2 * x + rings[i + 1].point[k]) / 4)
        : point,
    );
    const radii = rings.map(({ area }, i) => {
      const a = points[Math.max(i - 1, 0)],
        b = points[Math.min(i + 1, points.length - 1)];
      // Oblique sections are longer in the slicing plane.
      return Math.sqrt((area * Math.abs(a[1] - b[1])) / (Math.PI * V.distance(a, b)));
    });
    let mark;
    for (let i = points.length - 2; i >= 0; i--) {
      mark = crossing(U.reference(), points[i], points[i + 1]);
      if (!mark) continue;
      points.length = radii.length = i + 1;
      break;
    }
    if (!mark) throw Error('Missing bladder crossing');
    const top = points[0][1];
    return { row, tip, mark, points, radii, top };
  }
  let cached;
  function reference() {
    if (!cached) {
      const rows = U.anatomy();
      const side = (id) => trunk(rows.find((r) => r.part.key === id));
      cached = { left: side('FJ3144'), right: side('FJ3146') };
    }
    return cached;
  }

  function bind(source, state) {
    const mouth = S.JetTrigone.continuation(state, source);
    const { outlet, neck, inward } = mouth;
    const outer = mouth.points[0];
    const points = source.points.map(([x, y, z]) => U.distal(x, y, z, state, []));
    const count = points.length;
    if (V.distance(points.at(-1), outer) > 0.01) points.push(outer);
    const contact = points.length - 1;
    points.push(...mouth.points.slice(1));
    const arc = [0];
    for (let i = 1; i < points.length; i++) arc.push(arc[i - 1] + V.distance(points[i - 1], points[i]));
    const length = arc.at(-1);
    function locate(u) {
      const d = Math.min(1, Math.max(0, u)) * length;
      let l = 0,
        r = points.length - 1;
      while (r - l > 1) {
        const m = (l + r) >> 1;
        if (arc[m] <= d) l = m;
        else r = m;
      }
      const v = (d - arc[l]) / (arc[r] - arc[l]);
      const before = source.radii[l] ?? 1.9,
        after = source.radii[r] ?? 1.9;
      return { p: V.lerp(points[l], points[r], v, []), radius: before + (after - before) * v };
    }
    function fraction(y) {
      const f = Math.min(count - 1, Math.max(0, source.top - y)),
        i = Math.floor(f);
      return (arc[i] + (f - i) * (arc[i + 1] - arc[i])) / length;
    }
    // Parallel transport keeps the section open on the same side even
    // around bends where the path nearly parallels the front axis.
    let frames;
    const tangent = (u) => V.normalize(V.sub(locate(u + 0.012).p, locate(u - 0.012).p, []), []);
    const across = (front, t) => V.normalize(V.cross(front, t, []), []);
    function section(u) {
      if (!frames) {
        frames = [];
        let c = [0, 0, 1];
        for (let i = 0; i <= 120; i++) {
          const t = tangent(i / 120);
          c = V.cross(t, across(c, t), []);
          frames.push(c);
        }
      }
      const s = Math.min(1, Math.max(0, u)) * 120,
        i = Math.min(119, Math.floor(s));
      const t = tangent(u),
        b = across(V.lerp(frames[i], frames[i + 1], s - i, []), t);
      return { ...locate(u), t, b, c: V.cross(t, b, []) };
    }
    const join = arc[contact] / length;
    return {
      state,
      outlet,
      outer,
      neck,
      inward,
      join,
      seat: mouth.mark,
      source,
      points,
      arc,
      count,
      length,
      locate,
      fraction,
      section,
    };
  }
  S.JetPath = Object.freeze({ slice, reference, bind });
})(globalThis.HWMStudio);
