/* Small indexed parametric meshes in metres. Each rectangular patch owns a
 * filtered light-map chart. The browser and the offline baker use this file. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {}),
    pi = Math.PI;
  const Mat = Object.freeze({
    paint: 0,
    oak: 1,
    veneer: 2,
    linen: 3,
    floor: 4,
    tile: 5,
    brass: 6,
    metal: 7,
    bulb: 8,
    stone: 9,
    mirror: 10,
    print: 11,
    display: 12,
    rug: 13,
    leaf: 14,
    city: 15,
    ceramic: 16,
    water: 17,
    art: 18,
    flame: 19,
    skin: 20,
    nail: 21,
    hair: 22,
    iris: 23,
    face: 24,
    chrome: 25,
    jet: 26,
    foam: 27,
    knit: 28,
    sleeve: 29,
    denim: 30,
    chocolate: 31,
  });
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const scale = (a, k) => a.map((v) => v * k);
  const unit = (a) => scale(a, 1 / (Math.hypot(...a) || 1));
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const apply = ([x, y, z], [a, b, c]) => [0, 1, 2].map((i) => a[i] * x + b[i] * y + c[i] * z);
  function basis(turn, roll, pitch) {
    const c = Math.cos(turn),
      s = Math.sin(turn),
      a = Math.cos(roll),
      b = Math.sin(roll),
      e = Math.cos(pitch),
      f = Math.sin(pitch);
    return [
      [c * a + s * f * b, e * b, -s * a + c * f * b],
      [-c * b + s * f * a, e * a, s * b + c * f * a],
      [s * e, -f, c * e],
    ];
  }
  // On software renderers the moving canvas is only about 450 pixels
  // across. Reuse a coarser sample of fixed character details until the
  // camera settles. Retain seam endpoints and smooth high-detail normals.
  const movingMeshes = new WeakMap();
  function simplified(parts) {
    if (movingMeshes.has(parts)) return movingMeshes.get(parts);
    const mesh = parts.map((p) => {
      const x = p.nx,
        y = p.ny;
      const step = p.sampleStep || 2;
      const nx = Math.min(x, Math.max(6, Math.round(x / step)));
      const ny = Math.min(y, Math.max(2, Math.round(y / step)));
      if (nx === x && ny === y) return p;
      const points = new Float32Array((nx + 1) * (ny + 1) * 6);
      const materialUV = p.materialUV && new Float32Array((nx + 1) * (ny + 1) * 2);
      const weft = p.weft && Array.from({ length: ny + 1 }, (_, j) => p.weft[Math.round((j * y) / ny)]);
      let n = 0;
      for (let j = 0; j <= ny; j++) {
        const offset = (x + 1) * Math.round((j * y) / ny);
        for (let i = 0; i <= nx; i++) {
          const a = 6 * (offset + Math.round((i * x) / nx));
          if (materialUV) {
            materialUV[n / 3] = p.materialUV[a / 3];
            materialUV[n / 3 + 1] = p.materialUV[a / 3 + 1];
          }
          for (let k = 0; k < 6; k++) points[n++] = p.points[a + k];
        }
      }
      return { ...p, nx, ny, points, materialUV, weft, sampleStep: 2 };
    });
    movingMeshes.set(parts, mesh);
    return mesh;
  }
  function create(seed = 1839, coarse = false) {
    const sides = (n) => (coarse ? Math.min(n, Math.max(6, Math.round(0.58 * n))) : n);
    const patches = [];
    let pos = [0, 0, 0],
      frame = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      layer = 0,
      density = 1;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    function group(x, y, z, turn, draw, roll = 0, pitch = 0) {
      align([x, y, z], basis(turn, roll, pitch), draw);
    }
    // Local axes supplied by a rigid limb or an accessory.
    function align(origin, axes, draw) {
      const p = pos,
        r = frame;
      pos = add(p, apply(origin, r));
      frame = axes.map((q) => apply(q, r));
      draw();
      frame = r;
      pos = p;
    }
    // 1 walls, 2 ceiling/pendants, 3 scenery. Only kitchenware and other
    // small objects explicitly reduce their texel density.
    function part(id, draw, d = 1) {
      const old = layer,
        k = density;
      layer = id;
      density = d;
      draw();
      density = k;
      layer = old;
    }
    // Pose a prebuilt surface without tessellating its curved profiles again.
    // group() supplies an orthonormal frame. Positions and normals share it.
    function instance(parts, prepared = false, distant = false, size = 1, deform = null) {
      if (!prepared) {
        // The face in a moving, wide software view covers very few
        // pixels. Keep the seam endpoints at each cached resolution.
        if (distant) parts = simplified(parts);
        if (coarse) parts = simplified(parts);
      }
      const [[a, b, c], [d, e, f], [g, h, k]] = frame;
      const [x, y, z] = pos;
      for (const patch of parts) {
        const src = deform?.(patch) ?? patch.points,
          points = new Float32Array(src.length);
        for (let i = 0; i < src.length; i += 6) {
          const u = size * src[i],
            v = size * src[i + 1],
            w = size * src[i + 2],
            m = src[i + 3],
            n = src[i + 4],
            o = src[i + 5];
          points[i] = x + a * u + d * v + g * w;
          points[i + 1] = y + b * u + e * v + h * w;
          points[i + 2] = z + c * u + f * v + k * w;
          points[i + 3] = a * m + d * n + g * o;
          points[i + 4] = b * m + e * n + h * o;
          points[i + 5] = c * m + f * n + k * o;
        }
        const posed = { ...patch, points, layer };
        // Keep every pore attached to its rest-pose vertex while chewing.
        if (patch.m === Mat.face) posed.faceChart = patch.points;
        patches.push(posed);
      }
    }
    // Interpolate meshes with identical topology in the same local frame.
    // Decimate before blending on a moving software canvas, so the same
    // seam samples meet and every intermediate normal has unit length.
    function blend(from, to, t, distant = false, deform = null) {
      if (distant) {
        from = simplified(from);
        to = simplified(to);
      }
      if (coarse) {
        from = simplified(from);
        to = simplified(to);
      }
      const parts = from.map((p, j) => {
        const a = p.points,
          b = to[j].points;
        const points = new Float32Array(a.length);
        for (let k = 0; k < a.length; k += 6) {
          for (let c = k; c < k + 6; c++) points[c] = a[c] + (b[c] - a[c]) * t;
          const x = points[k + 3],
            y = points[k + 4],
            z = points[k + 5];
          const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
          points[k + 3] = x * s;
          points[k + 4] = y * s;
          points[k + 5] = z * s;
        }
        return { ...p, points };
      });
      instance(parts, true, distant, 1, deform);
    }
    function patch(nx, ny, w, h, color, m, fn) {
      const points = [];
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const [p, n] = fn(i / nx, j / ny, i, j);
          points.push(...add(pos, apply(p, frame)), ...apply(n, frame));
        }
      patches.push({ nx, ny, w: w * density, h: h * density, color, m, layer, points });
    }
    function box(x, y, z, w, h, d, col, m = 0, r = 0, segments = 2) {
      const o = [x, y, z],
        sizes = [w, h, d],
        radius = Math.min(r, 0.49 * Math.min(w, h, d));
      const n = r ? segments * 2 + 1 : 1;
      function along(i, span) {
        if (i <= segments) return (radius ? (i / segments) * radius : 0) - span / 2;
        return span / 2 - ((n - i) / segments) * radius;
      }
      for (let k = 0; k < 3; k++)
        for (const sign of [-1, 1]) {
          const a = (k + 1) % 3,
            b = (k + 2) % 3;
          patch(n, n, sizes[a], sizes[b], col, m, (u, v, i, j) => {
            const q = [0, 0, 0];
            q[k] = sign * sizes[k] * 0.5;
            q[a] = r ? along(i, sizes[a]) : (u - 0.5) * sizes[a];
            q[b] = r ? along(j, sizes[b]) : (v - 0.5) * sizes[b];
            if (!r) {
              const normal = [0, 0, 0];
              normal[k] = sign;
              return [add(o, q), normal];
            }
            const t = q.map((val, i) => Math.sign(val) * Math.min(Math.abs(val), sizes[i] * 0.5 - radius));
            const normal = unit(sub(q, t));
            return [add(add(o, t), scale(normal, radius)), normal];
          });
          if (radius) patches.at(-1).rounded = segments;
          else patches.at(-1).solid = true;
        }
    }
    // A profile runs from the lower axis, around the outside and back
    // down its inner wall. Split at a crease to keep porcelain lips sharp.
    function lathe(x, y, z, profile, col, m = 0, steps = 24, aspect = 1) {
      steps = sides(steps);
      const l = profile.length - 1;
      const width = 2 * pi * Math.max(...profile.map((p) => p[0]));
      const height = profile.slice(1).reduce((d, v, i) => d + Math.hypot(...sub(v, profile[i])), 0);
      patch(steps, l, width, height, col, m, (u, v, i, j) => {
        const a = 2 * pi * u,
          c = Math.cos(a),
          s = Math.sin(a),
          [r, t] = profile[j];
        const [dr, dy] = sub(profile[Math.min(l, j + 1)], profile[Math.max(0, j - 1)]);
        return [
          [x + r * c, y + t, z + aspect * r * s],
          r < 0.00001 ? [0, Math.sign(-dr), 0] : unit([dy * c, -dr, (dy * s) / aspect]),
        ];
      });
      patches.at(-1).spin = true;
    }
    function ball(x, y, z, rx, ry, rz, col, m = 0, n = 16) {
      n = sides(n);
      patch(n, Math.ceil(n * 0.625), pi * 2 * Math.max(rx, rz), pi * ry, col, m, (u, v) => {
        const a = 2 * pi * u,
          b = pi * (v - 0.5),
          c = Math.cos(b) * Math.cos(a),
          s = Math.cos(b) * Math.sin(a),
          t = Math.sin(b);
        return [[x + rx * c, y + ry * t, z + rz * s], unit([c / rx, t / ry, s / rz])];
      });
      patches.at(-1).spin = true;
    }
    function rod(a, b, r, col, m = 0, n = 10, r2 = r, cap = true) {
      n = sides(n);
      const diff = sub(b, a),
        l = Math.hypot(...diff),
        axis = unit(diff),
        side = unit(cross(axis, Math.abs(axis[1]) < 0.8 ? [0, 1, 0] : [0, 0, 1])),
        up = cross(axis, side);
      const normal = (u) => add(scale(side, Math.cos(u * 2 * pi)), scale(up, Math.sin(u * 2 * pi)));
      patch(n, 1, 2 * pi * Math.max(r, r2), l, col, m, (u, v) => {
        const q = normal(u);
        return [add(v ? b : a, scale(q, v ? r2 : r)), unit(add(q, scale(axis, (r - r2) / l)))];
      });
      patches.at(-1).spin = true;
      if (cap)
        for (const [p, size, dir] of [
          [a, r, -1],
          [b, r2, 1],
        ]) {
          patch(n, 1, size * 2 * pi, size, col, m, (u, v) => [
            v ? add(p, scale(normal(u), size)) : p,
            scale(axis, dir),
          ]);
          patches.at(-1).spin = true;
        }
    }
    function post(x, y, z, r, h, c, m = 0, n = 18, r2 = r) {
      rod([x, y, z], [x, y + h, z], r, c, m, n, r2);
    }
    function arc(x, y, z, rx, rz, r, col, m = 0, lo = 0, hi = pi * 2, n = 24) {
      n = sides(n);
      patch(n, coarse ? 5 : 8, (hi - lo) * Math.max(rx, rz), 2 * pi * r, col, m, (u, v) => {
        const a = lo + (hi - lo) * u,
          b = v * 2 * pi,
          c = Math.cos(a),
          s = Math.sin(a),
          t = Math.cos(b),
          q = Math.sin(b);
        return [
          [x + (rx + t * r) * c, y + q * r, z + (rz + t * r) * s],
          [t * c, q, t * s],
        ];
      });
      patches.at(-1).spin = true;
    }
    const world = (p) => add(pos, apply(p, frame));
    function stream(y, z, base, flow, t) {
      if (flow < 0.003 || y <= base) return;
      const r = 0.00565 * Math.sqrt(flow),
        tau = pi * 2;
      // Fall from the mouth of the spout. Conservation of volume gives
      // radius proportional to the inverse square root of jet speed.
      const speed = 0.862;
      const radius = (h) => r * Math.sqrt(speed / Math.sqrt(speed ** 2 + 2 * 9.81 * h));
      const depth = y - base;
      patch(coarse ? 7 : 14, coarse ? 5 : 13, tau * r, depth, 0x8abec8, Mat.jet, (u, v) => {
        const a = u * tau,
          h = depth * v,
          pulse = 56 * t - 236 * h;
        const w = radius(h) * (1 + 0.057 * Math.sin(a * 3 + pulse) + 0.038 * Math.cos(a * 5 - pulse));
        const x = Math.cos(a),
          d = Math.sin(a);
        return [
          [w * x, y - h, z + w * d],
          [x, 0.112 * Math.sin(2 * a + pulse), d],
        ];
      });
      const ink = 0xdaf6fb;
      for (let i = 0; i < 5; i++) {
        const h = depth * ((0.1 + 0.21 * i + 5.84 * t) % 1);
        const a = i * 2.4 + t * 1.38,
          w = radius(h);
        ball(
          w * 0.9 * Math.sin(a),
          y - h,
          z + w * 0.9 * Math.cos(a),
          w * 0.26,
          w * 1.15,
          w * 0.26,
          ink,
          Mat.jet,
          6,
        );
      }
    }
    return {
      patches,
      random,
      patch,
      group,
      align,
      part,
      world,
      instance,
      blend,
      box,
      rod,
      post,
      arc,
      ball,
      lathe,
      stream,
    };
  }
  function layout(patches, size = 2048, rate = 52) {
    // Sorting uses rounded integer extents. Small trig differences across
    // engines must not move one patch to another tile.
    const entries = patches
      .filter((p) => p.layer !== 3)
      .map((p, index) => {
        const length = (d) => Math.max(2, 1 + Math.round((Math.round(d * 10000) * rate) / 10000));
        const w = length(p.w),
          h = length(p.h);
        return { index, p, w: Math.max(w, h), h: Math.min(w, h), flip: h > w };
      })
      .sort((a, b) => b.h - a.h || a.index - b.index);
    let x = 0,
      y = 0,
      row = 0,
      code = 1;
    for (const e of entries) {
      const { w, h, p, flip } = e;
      if (x + w + 2 > size) {
        y += row;
        x = 0;
        row = 0;
      }
      p.uv = [x + 1, y + 1, w, h, flip];
      code = (Math.imul(31, code) + w * 5 + h * 7 + e.index * 13 + (flip ? 1 : 0)) >>> 0;
      x += w + 2;
      row = Math.max(row, h + 2);
    }
    return { size, rate, used: y + row, code };
  }
  function arrays(patches, size = 2048) {
    let count = 0,
      faces = 0;
    for (const p of patches) {
      count += (p.nx + 1) * (p.ny + 1);
      faces += 2 * p.nx * p.ny;
    }
    const vertices = new Float32Array(count * 13),
      indices = new Uint32Array(faces * 3);
    let offset = 0,
      n = 0;
    for (const {
      points,
      color: c,
      m,
      nx,
      ny,
      layer,
      uv,
      margin,
      ribbed,
      region,
      faceChart,
      materialUV,
      city,
      weft,
    } of patches) {
      const [x, y, w, h, flip] = uv || [0, 0, 1, 1, false];
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const k = offset + (nx + 1) * j + i,
            p = k * 13,
            q = (k - offset) * 6;
          for (let t = 0; t < 6; t++) vertices[p + t] = points[q + t];
          vertices[p + 6] = ((c >> 16) & 255) / 255;
          vertices[p + 7] = ((c >> 8) & 255) / 255;
          vertices[p + 8] = (c & 255) / 255;
          vertices[p + 9] = m;
          vertices[p + 10] = layer;
          // The character has no baked room light. Use those attributes
          // for shader coordinates on the moving surfaces.
          if (layer === 4 && m === Mat.hair) {
            // The combed direction belongs to the ribbon, even where it
            // covers less than one pixel. Keep it with each vertex to
            // avoid estimating tangents across unrelated strands.
            const a = q - (j ? 6 * (nx + 1) : 0);
            const b = q + (j < ny ? 6 * (nx + 1) : 0);
            const dx = points[b] - points[a],
              dy = points[b + 1] - points[a + 1],
              dz = points[b + 2] - points[a + 2];
            const f = 0.5 / Math.sqrt(Math.max(1e-18, dx * dx + dy * dy + dz * dz));
            vertices[p + 6] = 0.5 + dx * f;
            vertices[p + 7] = 0.5 + dy * f;
            vertices[p + 8] = 0.5 + dz * f;
            vertices[p + 11] = 2 * (region || 0) + i / nx;
            // A whole ribbon has the same chestnut swatch. Its
            // luminance index and the local longitudinal coordinate
            // share a float without increasing the vertex stride.
            vertices[p + 12] = 2 * (c >> 16) + j / ny;
          } else if (layer === 3 && city) {
            // Full floors and windows in the facade's local frame. City
            // styles occupy disjoint spans of at most 31 columns.
            const { kind, bays, floors, side, seed } = city;
            // A multisampled edge can interpolate outside the triangle.
            // Keep cutout leaves clear of the neighbouring road material.
            vertices[p + 11] =
              kind === 6
                ? 200.5 + (i / nx - 0.5) * sprayWidth(j / ny)
                : 32 * kind + bays * (side ? j / ny : i / nx);
            vertices[p + 12] = 32 * seed + floors * (side ? i / nx : j / ny);
          } else if (layer === 4 && m === Mat.display) {
            // Interpolate texture coordinates in the display plane. A fan
            // has many vertices at the centre but a single centre texel.
            const angle = (2 * pi * i) / nx;
            vertices[p + 11] = (j / ny) * Math.cos(angle);
            vertices[p + 12] = (j / ny) * Math.sin(angle);
          } else if (layer === 4 && materialUV) {
            vertices[p + 11] = materialUV[q / 3];
            vertices[p + 12] = materialUV[q / 3 + 1];
          } else if (layer === 4 && faceChart) {
            // The source face coordinates are still in the local head frame.
            vertices[p + 11] = 1000 * faceChart[q];
            vertices[p + 12] = 1000 * faceChart[q + 1];
          } else if (layer === 4) {
            vertices[p + 11] = 2 * (region || (ribbed ? 1 : 0)) + i / nx;
            vertices[p + 12] = weft ? weft[j] : margin ? margin[0] + (j / ny) * margin[1] : j / ny;
          } else {
            vertices[p + 11] = (x + 0.5 + (w - 1) * (flip ? j / ny : i / nx)) / size;
            vertices[p + 12] = (y + 0.5 + (h - 1) * (flip ? i / nx : j / ny)) / size;
          }
          if (i < nx && j < ny) {
            const b = k + 1,
              d = k + nx + 1;
            indices[n++] = k;
            indices[n++] = b;
            indices[n++] = d;
            indices[n++] = d;
            indices[n++] = b;
            indices[n++] = d + 1;
          }
        }
      offset += (nx + 1) * (ny + 1);
    }
    return { vertices, indices };
  }
  // Convert selected patches into contiguous draw ranges without
  // copying vertices or rebuilding the index buffer for another camera.
  function ranges(patches, accept) {
    const blocks = [];
    let at = 0;
    for (const p of patches) {
      const count = p.nx * p.ny * 6;
      if (accept(p)) {
        const last = blocks.at(-1);
        if (last && last[0] + last[1] === at) last[1] += count;
        else blocks.push([at, count]);
      }
      at += count;
    }
    return blocks;
  }
  // Trim empty corners of the sprig texture. The chart and the geometry
  // use the same cross section, so this never stretches a twig sideways.
  const sprayWidth = (v) => (v === 0 ? 0.46 : v === 1 ? 0.62 : 1);
  S.HomeMesh = Object.freeze({
    sprayWidth,
    Mat,
    create,
    layout,
    arrays,
    ranges,
    basis,
    apply,
    unit,
    add,
    sub,
    cross,
    scale,
  });
})(globalThis);
