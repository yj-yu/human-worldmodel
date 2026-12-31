/* BodyParts3D v4.0 © The Database Center for Life Science, CC BY 4.0.
 * Six original surfaces, using the same atlas IDs and triangles throughout.
 * Local millimetres from an attachment vertex on the gallbladder neck.
 * This illustrative deformation fits one volume. No measured shape field. */
(function (S) {
  'use strict';
  const biliaryIds = '2817 3080 3079 3096 3123 2573';
  const biliaryRecords = '';
  const keys = biliaryIds.split(' ').map((n) => 'FJ' + n);
  const point = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
  const sub = (a, b) => a.map((v, k) => v - b[k]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => Math.sqrt(dot(a, a));
  const unit = (a) => {
    const d = norm(a) || 1;
    return a.map((x) => x / d);
  };
  const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function volume(p, faces) {
    let total = 0;
    for (let j = 0; j < faces.length; j += 3) {
      const a = 3 * faces[j],
        b = 3 * faces[j + 1],
        c = 3 * faces[j + 2];
      total +=
        p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
        p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
        p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    return total / 6000;
  }
  function normals(part) {
    const { p, faces, n } = part;
    n.fill(0);
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i] * 3,
        b = faces[i + 1] * 3,
        c = faces[i + 2] * 3;
      const u = p[b] - p[a],
        v = p[b + 1] - p[a + 1],
        w = p[b + 2] - p[a + 2];
      const r = p[c] - p[a],
        s = p[c + 1] - p[a + 1],
        t = p[c + 2] - p[a + 2];
      const x = v * t - w * s,
        y = w * r - u * t,
        z = u * s - v * r;
      // Area weighting avoids amplifying extremely small atlas facets.
      for (let j = 0; j < 3; j++) {
        const k = 3 * faces[i + j];
        n[k] += x;
        n[k + 1] += y;
        n[k + 2] += z;
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const r = 1 / (Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2) || 1);
      n[i] *= r;
      n[i + 1] *= r;
      n[i + 2] *= r;
    }
  }
  function near(a, b) {
    let best = Infinity,
      index = 0,
      other = 0;
    for (let i = 0; i < a.length; i += 3)
      for (let j = 0; j < b.length; j += 3) {
        const d = (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2;
        if (d < best) {
          best = d;
          index = i / 3;
          other = j / 3;
        }
      }
    return { index, other, distance: Math.sqrt(best) };
  }
  function far(p, start) {
    let max = -1,
      index = 0;
    for (let i = 0; i < p.length; i += 3) {
      const d = (p[i] - start[0]) ** 2 + (p[i + 1] - start[1]) ** 2 + (p[i + 2] - start[2]) ** 2;
      if (d > max) {
        max = d;
        index = i / 3;
      }
    }
    return index;
  }
  function part(raw, origin, id) {
    const { positions, indices, normals, uvs } = raw.geometry;
    const rest = Float64Array.from(positions, (x, i) => x * 1000 - origin[i % 3]);
    return {
      key: raw.key,
      id,
      name: raw.name,
      ko: raw.ko,
      atlas: raw.id,
      p: rest.slice(),
      rest,
      faces: indices,
      n: normals.slice(),
      ao: Float32Array.from({ length: raw.n }, (_, i) => uvs[i * 2 + 1]),
    };
  }
  // Longitudinal coordinate s increases from the fixed neck to the fundus.
  // Stretch along s has strictly positive derivative. Each transverse
  // plane has one positive radial scale, avoiding a pinch at the neck.
  function deformation(sac, axis) {
    const { p, rest, faces } = sac;
    const along = new Float64Array(p.length),
      across = along.slice();
    for (let i = 0; i < p.length; i += 3) {
      const s = dot(point(rest, i / 3), axis);
      const t = Math.max(0, Math.min(1, (s - 4) / 13));
      const w = t * t * (3 - 2 * t);
      const integral = s > 17 ? s - 10.5 : 13 * t ** 3 * (1 - 0.5 * t);
      for (let k = 0; k < 3; k++) {
        across[i + k] = (rest[i + k] - s * axis[k]) * w;
        along[i + k] = integral * axis[k];
      }
    }
    const native = volume(rest, faces);
    if (!(native > 16 && native < 18)) throw Error('Biliary atlas orientation');
    function warp(r) {
      const a = r ** 0.55 - 1;
      for (let i = 0; i < p.length; i++) p[i] = rest[i] + (r - 1) * across[i] + a * along[i];
      return volume(p, faces);
    }
    // The signed volume is trilinear in vertex positions. All axial
    // displacements are parallel, so it is linear in axial displacement
    // and at most quadratic in radial displacement. Solve that polynomial.
    function coefficients(h) {
      function value(w) {
        for (let i = 0; i < p.length; i++) p[i] = rest[i] + w * across[i] + h * along[i];
        return volume(p, faces);
      }
      const v = value(0),
        a = value(-0.5),
        b = value(0.5);
      return [v, b - a, 2 * (a + b - 2 * v)];
    }
    const r0 = coefficients(0),
      r1 = coefficients(1);
    p.set(rest);
    const evalAt = (c, w) => c[0] + w * (c[1] + w * c[2]);
    function estimate(r) {
      const base = evalAt(r0, r - 1);
      return base + (r ** 0.55 - 1) * (evalAt(r1, r - 1) - base);
    }
    // The fixed neck encloses ~0.244 mL even at the lowest scale.
    let previous;
    function set(ml) {
      if (!Number.isFinite(ml) || ml < 0.25 || ml > 95)
        throw RangeError('Biliary volume outside display range');
      if (ml === previous) return sac;
      let lo = 0.003,
        hi = 3;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) * 0.5;
        if (estimate(mid) < ml) lo = mid;
        else hi = mid;
      }
      const r = (lo + hi) / 2;
      const actual = warp(r);
      if (Math.abs(actual - ml) > 1e-6) throw Error('Biliary volume fit failed');
      normals(sac);
      previous = ml;
      sac.ml = actual;
      sac.scale = r;
      return sac;
    }
    return { native, set, estimate };
  }
  // Cross-section centres along the small cystic duct and then down the
  // common trunk. These are direction guides and are never flow sensors.
  function route(small, trunk) {
    const join = near(small.p, trunk.p);
    function sections(mesh, k, step, start, end, sigma) {
      const v = mesh.p;
      const out = [];
      for (let pos = start; pos >= end; pos -= step) {
        const sum = [0, 0, 0];
        let total = 0;
        for (let i = 0; i < v.length; i += 3) {
          const g = (v[i + k] - pos) / sigma;
          if (Math.abs(g) > 3) continue;
          const w = Math.exp(-0.5 * g * g);
          total += w;
          for (let j = 0; j < 3; j++) sum[j] += v[i + j] * w;
        }
        if (total > 0) out.push(sum.map((x) => x / total));
      }
      return out;
    }
    const y = point(trunk.p, join.other)[1];
    const end = point(trunk.p, far(trunk.p, [0, 25, 0]))[1];
    const path = [[0, 0, 0], ...sections(small, 1, 0.75, 0, y, 0.85), ...sections(trunk, 1, 1, y, end, 1.65)];
    const arc = [0];
    for (let i = 1; i < path.length; i++) arc.push(arc[i - 1] + norm(sub(path[i], path[i - 1])));
    function at(t) {
      const d = Math.max(0, Math.min(1, t)) * arc.at(-1);
      let i = 1;
      while (i < path.length - 1 && d > arc[i]) i++;
      return mix(path[i - 1], path[i], (d - arc[i - 1]) / (arc[i] - arc[i - 1] || 1));
    }
    return { length: arc.at(-1), at, path };
  }
  function create() {
    const bytes = biliaryRecords ? Uint8Array.from(atob(biliaryRecords), (x) => x.charCodeAt(0)) : null;
    const source = S.AtlasRenderer.studySurfaces(keys, bytes);
    const raw = keys.map((key) => source.find((v) => v.key === key));
    const anchor = near(raw[0].geometry.positions, raw[1].geometry.positions);
    const origin = point(raw[0].geometry.positions, anchor.index).map((x) => 1000 * x);
    const parts = raw.map((r, i) => part(r, origin, i + 1));
    const [sac, cyst, trunk] = parts;
    const tip = far(sac.p, [0, 0, 0]),
      axis = unit(point(sac.p, tip));
    const model = deformation(sac, axis);
    const mirror = { ...sac, p: sac.rest.slice(), n: sac.n.slice() };
    const fast = deformation(mirror, axis);
    let context;
    function tissue() {
      if (context) return context;
      context = [];
      for (const p of S.DigestiveData.parts()) {
        if (p.key === 'FJ2629' || p.key === 'FJ2630')
          context.push(part(p, origin, p.key === 'FJ2629' ? 7 : 8));
      }
      const body = S.Body.anatomy();
      for (const p of body.ranges.values()) {
        if (p.group !== 'liver' || !p.m) continue;
        const { vertices: v, indices: f } = body.layers[p.layer];
        const first = p.layerVertex,
          n = p.n;
        const read = (shift) =>
          Float32Array.from(
            { length: n * 3 },
            (_, i) => v[12 * (first + Math.floor(i / 3)) + (i % 3) + shift],
          );
        const geometry = {
          positions: read(0),
          normals: read(3),
          uvs: Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? v[(first + (i >> 1)) * 12 + 11] : 0)),
          indices: f.slice(p.layerStart, p.layerStart + p.m * 3).map((i) => i - first),
        };
        context.push(part({ ...p, geometry }, origin, 9));
      }
      return context;
    }
    return {
      parts,
      origin,
      axis,
      tip,
      anchor: anchor.index,
      route: route(cyst, trunk),
      tissue,
      native: model.native,
      at: model.set,
      baseline: fast.set,
    };
  }
  // Exact area of a plane through the deformed surface. The signed line
  // integral adds each loop, including negative orientations for holes.
  function section({ p, faces }, normal, depth) {
    const d = new Float64Array(p.length / 3);
    for (let i = 0; i < d.length; i++)
      d[i] = p[i * 3] * normal[0] + p[i * 3 + 1] * normal[1] + p[i * 3 + 2] * normal[2] - depth;
    function hit(a, b) {
      const i = Math.min(a, b),
        j = Math.max(a, b);
      const f = d[i] / (d[i] - d[j]);
      return mix(point(p, i), point(p, j), f);
    }
    let area = 0,
      perimeter = 0;
    for (let j = 0; j < faces.length; j += 3) {
      const a = faces[j],
        b = faces[j + 1],
        c = faces[j + 2];
      const u = d[a] < 0,
        v = d[b] < 0,
        w = d[c] < 0;
      if (u === v && v === w) continue;
      const x = u && !v ? hit(a, b) : v && !w ? hit(b, c) : hit(c, a);
      const y = !u && v ? hit(a, b) : !v && w ? hit(b, c) : hit(c, a);
      area += dot(cross(x, y), normal);
      perimeter += norm(sub(x, y));
    }
    return { area: Math.abs(area) / 2, perimeter };
  }
  S.BileMesh = Object.freeze({ section, create, keys, point, sub, dot, mix, norm, cross, unit, volume });
})(globalThis.HWMStudio);
