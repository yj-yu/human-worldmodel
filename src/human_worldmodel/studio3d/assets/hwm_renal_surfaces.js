/* One synthetic renal corpuscle in micrometres and a separate bilateral
 * BodyParts3D urinary tract in millimetres. See tools/atlas/README.md.
 * Phase is only an illustration of flow direction. It carries no flux. */
(function (S) {
  'use strict';
  const { cross, sub, dot, normalize, scale, scaleAndAdd } = S.Math.Vec3;
  const tau = 2 * Math.PI;
  function orthogonal(d, t) {
    const seed = t || (Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1]);
    return normalize(scaleAndAdd(seed, d, -dot(seed, d)));
  }
  function unpack(row, i) {
    return scale(row.slice(i, i + 3), 1 / 64);
  }

  function surface(layer) {
    const p = [],
      t = [],
      data = [];
    function addPoint(point, kind, light, v = 0, f = 0) {
      p.push(point[0], point[1], point[2]);
      data.push(kind, light, v, f);
    }
    // No seam across the perimeter. The two poles are discrete vertices.
    function join(a, b, width, reverse = false, closed = true) {
      for (let j = 0; j < width - (closed ? 0 : 1); j++) {
        const k = (j + 1) % width;
        if (reverse) t.push(a + j, b + j, a + k, b + j, b + k, a + k);
        else t.push(a + j, a + k, b + j, b + j, a + k, b + k);
      }
    }
    function sphere(o, u, v, d, size, kind, seed) {
      const [x, y, z] = size,
        rows = 9,
        cols = 14;
      const pole = p.length / 3;
      addPoint(scaleAndAdd(o, d, -z), kind, 0.42, 0, seed);
      for (let j = 1; j < rows; j++) {
        const h = (tau * (j / rows - 0.5)) / 2;
        const a = p.length / 3;
        for (let k = 0; k < cols; k++) {
          const angle = (tau * k) / cols;
          const lobes = 1 + 0.085 * Math.sin(3 * angle + tau * seed + h) * Math.cos(h);
          const point = scaleAndAdd(o, d, z * Math.sin(h));
          scaleAndAdd(point, u, x * lobes * Math.cos(h) * Math.cos(angle), point);
          scaleAndAdd(point, v, y * lobes * Math.cos(h) * Math.sin(angle), point);
          addPoint(point, kind, 0.74 + 0.23 * Math.sin(h), j / rows, seed);
          if (j === 1) t.push(pole, a + ((k + 1) % cols), a + k);
        }
        if (j > 1) join(a - cols, a, cols);
      }
      const top = p.length / 3;
      addPoint(scaleAndAdd(o, d, z), kind, 1, 1, seed);
      for (let k = 0; k < cols; k++) t.push(top, top - cols + k, top - cols + ((k + 1) % cols));
    }
    function finish() {
      const positions = new Float32Array(p),
        indices = new Uint32Array(t);
      return {
        layer,
        positions,
        indices,
        normals: S.Math.computeSmoothNormals(positions, indices),
        data: new Float32Array(data),
      };
    }
    return { sphere, addPoint, join, finish, count: () => p.length / 3 };
  }
  // Interpolate on a path anchored to a single exposed capillary surface.
  // Round local corners without straightening the path through a nearby loop.
  function process(points, obj, seed) {
    const cols = 7;
    const guide = [points[0]];
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      guide.push(scaleAndAdd(a, sub(b, a), 0.27), scaleAndAdd(a, sub(b, a), 0.73));
    }
    guide.push(points.at(-1));
    let last;
    for (let j = 0; j < guide.length; j++) {
      const v = j / (guide.length - 1),
        r = 1.64 * (1 - v) ** 2 + 0.29 - 0.235 * (j === guide.length - 1);
      const d = normalize(sub(guide[Math.min(j + 1, guide.length - 1)], guide[Math.max(0, j - 1)]));
      const u = orthogonal(d, last),
        side = cross(d, u),
        base = obj.count();
      last = u;
      for (let k = 0; k < cols; k++) {
        const th = (tau * k) / cols;
        const point = scaleAndAdd(guide[j], u, r * Math.cos(th));
        scaleAndAdd(point, side, r * Math.sin(th), point);
        obj.addPoint(point, 8, 0.77 + v * 0.1, v, seed);
      }
      if (j) obj.join(base - cols, base, cols);
    }
  }
  function epithelium() {
    const pod = surface('cells');
    S.GlomerularCast.cells.forEach((row, index) => {
      const o = unpack(row, 0),
        d = normalize(unpack(row, 3)),
        u = orthogonal(d, unpack(row, 6)),
        v = cross(d, u);
      const seed = (index * 0.618033988749895) % 1;
      pod.sphere(o, u, v, d, [5.2 + 1.6 * seed, 4.47, 3.57 + 0.47 * seed], 7, seed);
      for (let j = 9; j < row.length; j += 21) {
        const points = Array.from({ length: 7 }, (_, k) => unpack(row, j + k * 3));
        process(points, pod, seed);
      }
    });
    return pod.finish();
  }
  // A cutaway parietal sheet with a smooth transition to an open proximal
  // tubule. Cross-sections of the tubule narrow towards its lumen.
  function capsule() {
    const o = surface('shell'),
      cols = 112;
    function point(x, y, z, r, rot, v, h, amount = 1) {
      const fold =
        0.41 * Math.sin(12 * h + v * 10) + 0.21 * Math.cos(19 * h - v * 17) + 0.09 * Math.sin(26 * h - v * 45);
      const R = r + amount * fold,
        b = R * Math.cos(h);
      return [x - b * Math.sin(rot), y + b * Math.cos(rot), z + R * Math.sin(h)];
    }
    // Opening for both arterioles at the vascular pole.
    for (let j = 0; j <= 68; j++) {
      const a = 0.51 + ((Math.PI - 0.51 - 0.325) * j) / 68;
      for (let k = 0; k < cols; k++)
        o.addPoint(point(-112 * Math.cos(a), 0, 0, 112 * Math.sin(a), 0, j / 68, (tau * k) / cols), 9, 1, j / 68);
      if (j) o.join((j - 1) * cols, j * cols, cols);
    }
    const stations = [];
    for (const [x, r, u] of [
      [106.14, 35.76, 35.46],
      [107, 32.6, 31.6],
      [108, 29.5, 27],
      [109.5, 26.5, 22],
      [111.5, 24.7, 18],
      [114, 23.2, 14.8],
      [117, 22.6, 13],
    ]) {
      stations.push({ x, y: 0, z: 0, r, u, angle: 0 });
    }
    for (let j = 0; j <= 48; j++) {
      const s = j / 48;
      stations.push({
        x: 118 + 71 * s,
        y: 9.45 * (Math.cos(3.6 * s) - 1),
        z: 13 * s * s * s,
        r: 22.7 + 0.87 * Math.sin(j * 0.19),
        u: 12.6 + 0.53 * Math.sin(j * 0.19),
        angle: -0.48 * Math.sin(3.6 * s),
      });
    }
    function sample(station, h, t) {
      const { x, y, z, angle, r, u } = station;
      const v = (x - 106) / 83;
      return point(x, y, z, r + (u - r) * t, angle, 1 + v, h);
    }
    // Semi-annular sections with a true cut surface on both sides.
    function strip(rows, columns, fn, flip = false) {
      const start = o.count();
      for (let i = 0; i <= rows; i++) {
        for (let j = 0; j <= columns; j++) fn(i, j / columns);
        if (i) o.join(start + (i - 1) * (columns + 1), start + i * (columns + 1), columns + 1, flip, false);
      }
    }
    const last = stations.length - 1;
    function add(i, a, t, k) {
      const st = stations[i];
      o.addPoint(
        sample(st, (1 + a) * Math.PI, t),
        k,
        t === 1 && k === 11 ? 0.74 : 1,
        (st.x - 106) / 83,
        k === 18 ? t : a,
      );
    }
    for (const t of [0, 1]) {
      strip(last, cols / 2, (i, a) => add(i, a, t, 10 + t), !!t);
      strip(last, 9, (i, w) => add(i, t, w, 18), !t);
    }
    strip(9, cols / 2, (j, a) => add(last, a, j / 9, 18));
    return o.finish();
  }
  function tuft() {
    const { positions, indices, normals, uv, extra } = S.AtlasRenderer.decodeGlomerulus();
    const data = new Float32Array(2 * extra.length);
    for (let i = 0; i < extra.length; i += 2) {
      data[2 * i] = extra[i];
      data[2 * i + 1] = uv[i + 1];
      data[2 * i + 2] = extra[i + 1] / 255;
    }
    return { layer: 'blood', positions, indices, normals, data };
  }
  // Urinary surfaces can change volume without moving the other organs.
  // Keep anatomical coordinates in mm and use the common centre for rotation.
  function tract() {
    const u = S.Urinary,
      bladder = u.template(3),
      centre = [0, 1006, 0];
    const meshes = [],
      moving = [];
    const all = u
      .anatomy()
      .filter((a) => a.type !== 4)
      .concat([bladder]);
    for (const part of all) {
      const { type, light, faces, xyz } = part;
      const positions = new Float32Array(xyz.length),
        indices = new Uint32Array(faces);
      const data = new Float32Array(4 * light.length);
      const layer = ['vessels', 'kidneys', 'ureters', 'vessels', 'reservoir', 'reservoir'][type];
      for (let i = 0; i < light.length; i++) {
        data[i * 4] = type + 12;
        data[i * 4 + 1] = light[i];
        data[i * 4 + 2] = Math.max(0, Math.min(1, (1127 - xyz[i * 3 + 1]) / 231));
      }
      const mesh = { positions, indices, data, layer };
      meshes.push(mesh);
      function rebuild(s) {
        const local = type === 4 ? u.shell(bladder, s) : xyz;
        const pt = [];
        for (let i = 0; i < local.length; i += 3) {
          if (type === 2) {
            u.distal(local[i], local[i + 1], local[i + 2], s, pt);
            for (let j = 0; j < 3; j++) positions[i + j] = pt[j] - centre[j];
          } else for (let j = 0; j < 3; j++) positions[i + j] = local[i + j] - centre[j];
        }
        mesh.normals = S.Math.computeSmoothNormals(positions, indices);
      }
      if (type === 2 || type === 4) moving.push({ mesh, rebuild });
      else rebuild();
    }
    function fill(volume) {
      const s = u.shape(bladder, volume);
      for (const part of moving) part.rebuild(s);
      return moving.map((a) => a.mesh);
    }
    fill(150);
    return { meshes, fill };
  }
  function corpuscle() {
    return { meshes: [tuft(), epithelium(), capsule()] };
  }
  S.TissueGeometry = Object.freeze({ surface, orthogonal });
  S.RenalSurfaces = Object.freeze({ corpuscle, tract });
})(globalThis.HWMStudio);
