/* Finish the full-resolution, depth-sorted anatomical image in software.
 * Colour is stored straight in ImageData. Geometry and picking are sampled
 * at the pixel centre and must never be filtered. */
(function (S) {
  'use strict';
  const sat = (v) => Math.max(0, Math.min(1, v));
  function ease(t) {
    t = sat(t);
    return t * t * (3 - 2 * t);
  }

  // Across an axis-aligned edge there is nothing to reconstruct. Near
  // steps exchange a small fraction of coverage in BOTH directions, with
  // a smaller weight for isolated strands. The weight is symmetric at the
  // two endpoints so the filter cannot flood the image with background.
  function edge(ids, i, j, d) {
    const a = ids[i],
      b = ids[j];
    if (a === b) return 0;
    const p = ids[i - d] === a && ids[j - d] === b;
    const q = ids[i + d] === a && ids[j + d] === b;
    if (p && q) return 0;
    const across = j - i;
    const isolated = (a && ids[i - across] !== a) || (b && ids[j + across] !== b);
    if (isolated) return 0.068;
    return p || q ? 0.142 : 0.186;
  }

  function resolve(data, ids, w, h, scratch) {
    if (w < 3 || h < 3) return;
    scratch.set(data);
    // A separate scratch image prevents an order-dependent smear. No
    // horizontal tap may cross the end of a scanline.
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const a = ids[i];
        if (ids[i - 1] === a && ids[i + 1] === a && ids[i - w] === a && ids[i + w] === a) continue;
        const l = x > 1 ? edge(ids, i, i - 1, w) : 0,
          r = x + 2 < w ? edge(ids, i, i + 1, w) : 0,
          u = y > 1 ? edge(ids, i, i - w, 1) : 0,
          d = y + 2 < h ? edge(ids, i, i + w, 1) : 0;
        const side = l + r + u + d;
        if (!side) continue;
        const q = 4 * i,
          stride = 4 * w;
        const center = (1 - side) * scratch[q + 3],
          left = l * scratch[q - 1],
          right = r * scratch[q + 7],
          top = u * scratch[q + 3 - stride],
          bottom = d * scratch[q + 3 + stride],
          alpha = center + left + right + top + bottom;
        if (alpha < 0.5) continue;
        for (let k = q; k < q + 3; k++) {
          data[k] =
            (center * scratch[k] +
              left * scratch[k - 4] +
              right * scratch[k + 4] +
              top * scratch[k - stride] +
              bottom * scratch[k + stride]) /
            alpha;
        }
        data[q + 3] = alpha;
      }
    }
  }

  // Match the radii and falloff of the fragment shader in metres.
  // Opposite rays reject an ordinary slope. A missing neighbour or a
  // separate structure far in front of a surface cannot occlude a fold.
  function elevation(d, r2) {
    if (d >= 0.023) return 0;
    const c = d / Math.sqrt(d * d + r2);
    return d <= 0.009 ? c : c * (1 - ease((d - 0.009) / 0.014));
  }
  function pit(ids, z, i, d, s, r2) {
    if (!ids[i + s] || !ids[i - s]) return 0;
    const a = z[i + s] - d,
      b = z[i - s] - d;
    if (a + b <= 0) return 0;
    return sat(elevation(a, r2) + elevation(b, r2) - 0.09);
  }
  function ring(ids, z, i, d, w, s, k, step2, diag2) {
    return (
      pit(ids, z, i, d, s, step2) +
      pit(ids, z, i, d, w * s, step2) +
      pit(ids, z, i, d, (w - 1) * k, diag2) +
      pit(ids, z, i, d, (w + 1) * k, diag2)
    );
  }
  function shadows({ width: w, height: h, scale }) {
    const a = Math.max(1, Math.round(0.00165 * scale)),
      b = Math.max(a + 1, Math.round(0.00445 * scale));
    const p = Math.max(1, Math.round(a * 0.707)),
      q = Math.max(1, Math.round(b * 0.707));
    const stepA = (a / scale) ** 2,
      stepB = (b / scale) ** 2,
      da = 2 * (p / scale) ** 2,
      db = 2 * (q / scale) ** 2;
    return (buffer, i, x, y) => {
      const room = Math.min(x, w - x - 1, y, h - y - 1);
      if (room < a) return 0;
      const { ids, depth: z } = buffer,
        d = z[i];
      return (
        0.165 * ring(ids, z, i, d, w, a, p, stepA, da) +
        (room < b ? 0 : 0.085 * ring(ids, z, i, d, w, b, q, stepB, db))
      );
    };
  }

  // Repeatable value noise. Sampling the original material point keeps
  // the fine pattern attached to moving tissue during orbit or pulsation.
  let field;
  function grain() {
    if (field) return;
    field = new Float32Array(64 * 64 * 64);
    let seed = 812873;
    for (let i = 0; i < field.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      field[i] = seed / 4294967296;
    }
  }
  function noise(x, y, z) {
    const a = Math.floor(x),
      b = Math.floor(y),
      c = Math.floor(z);
    x -= a;
    y -= b;
    z -= c;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    z *= z * (3 - 2 * z);
    const i = a & 63,
      j = (a + 1) & 63,
      k = (b & 63) << 6,
      l = ((b + 1) & 63) << 6,
      h = (c & 63) << 12,
      n = ((c + 1) & 63) << 12;
    const A = 1 - x,
      B = 1 - y;
    return (
      (1 - z) *
        (B * (A * field[h + k + i] + x * field[h + k + j]) +
          y * (A * field[h + l + i] + x * field[h + l + j])) +
      z *
        (B * (A * field[n + k + i] + x * field[n + k + j]) +
          y * (A * field[n + l + i] + x * field[n + l + j]))
    );
  }

  // Keep triangle number and two 16-bit barycentric coordinates for
  // one layer at a time. Sample the undeformed material position, avoiding
  // camera-space grain as the body turns or breathes. The renderer consumes
  // the attachment before reusing it for the next layer.
  function surface(buffer, source, hit, { scale, m }) {
    grain();
    const { ids, rgba } = buffer,
      { indices } = source,
      v = source.bindSource?.vertices ?? source.vertices;
    const normals = source.vertices;
    for (let i = 0; i < ids.length; i++) {
      if (!ids[i]) continue;
      const face = hit[2 * i],
        uv = hit[2 * i + 1],
        a = 12 * indices[face];
      const kind = v[a + 10] >> 12;
      if (!source.swallow && kind !== 2 && kind !== 3 && kind !== 4 && kind !== 5 && kind !== 6 && kind !== 7) continue;
      const b = 12 * indices[face + 1],
        c = 12 * indices[face + 2];
      const U = (uv & 65535) / 65535,
        V = (uv >>> 16) / 65535,
        W = 1 - U - V;
      const X = W * v[a] + U * v[b] + V * v[c],
        Y = W * v[a + 1] + U * v[b + 1] + V * v[c + 1],
        Z = W * v[a + 2] + U * v[b + 2] + V * v[c + 2];
      // A grazing surface covers fewer pixels per unit length. Attenuate
      // unresolved bands instead of aliasing them into speckled edges.
      const nx = W * normals[a + 3] + U * normals[b + 3] + V * normals[c + 3],
        ny = W * normals[a + 4] + U * normals[b + 4] + V * normals[c + 4],
        nz = W * normals[a + 5] + U * normals[b + 5] + V * normals[c + 5];
      const density = scale * sat(Math.abs(nx * m[2] + ny * m[5] + nz * m[8])),
        texture = ease((density - 88) / 348),
        fine = ease((density - 465) / 1290),
        detail = ease((density - 1300) / 2580);
      if (source.swallow) {
        if (kind === 31) S.MouthMesh.shade(rgba, i*4, v[a+8], X,Y,Z, density/scale, scale);
        else S.SwallowMesh.shade(rgba, i*4, kind, v[a+8], X,Y,Z, density/scale, scale, source.swallow.level);
        continue;
      }
      const wide = noise(X * 86, Y * 86, Z * 86);
      const tiny = fine ? fine * noise(X * 406, Y * 406, Z * 406) : 0;
      let tone = 1 + 0.108 * wide + 0.094 * tiny;
      let fleck = 0;
      if (kind === 2) {
        // The axis is a principal direction estimated from the mesh. It
        // suggests the grain of a muscle, not an observed fibre pathway.
        const fx = v[a + 6],
          fy = v[a + 7],
          fz = v[a + 8];
        const along = 0.955 * (fx * X + fy * Y + fz * Z);
        const x = X - fx * along,
          y = Y - fy * along,
          z = Z - fz * along;
        const bundle = noise(x * 161, y * 161, z * 161);
        const warp = bundle * 0.76 + wide * 0.25;
        const strand = fine ? fine * noise(x * 824 + warp, y * 824, z * 824 + warp) : 0;
        const thread = detail ? detail * noise(x * 1850 + 2 * warp, y * 1850 + warp, z * 1850) : 0;
        tone += 0.23 * bundle + 0.39 * strand + 0.36 * thread;
        fleck = 39 * ease(5.8 * (strand - 0.18) + 3.2 * (thread - 0.11));
      } else if (kind === 3) {
        tone = 1 + 0.54 * (tone - 1);
      } else if (kind === 6) {
        const cluster = noise(219 * X, 219 * Y, 219 * Z);
        tone += 0.224 * cluster;
        if (detail) tone += 0.185 * detail * noise(953 * X + cluster, 953 * Y, 953 * Z + cluster);
        fleck = 13 * cluster;
      } else {
        const film = noise(236 * X + wide, 236 * Y, 236 * Z);
        tone += 0.175 * film;
        if (detail) tone += 0.152 * detail * noise(1080 * X + film, 1080 * Y, 1080 * Z + film);
      }
      const q = 4 * i;
      tone = 1 + (tone - 1) * texture;
      fleck *= texture;
      rgba[q] = rgba[q] * tone + 0.48 * fleck;
      rgba[q + 1] = rgba[q + 1] * tone + fleck;
      rgba[q + 2] = rgba[q + 2] * tone + 0.88 * fleck;
    }
  }
  function create(n) {
    let hit;
    const scratch = new Uint8ClampedArray(4 * n);
    return {
      begin() {
        return (hit ??= new Uint32Array(2 * n));
      },
      finish(buffer, source, frame) {
        surface(buffer, source, hit, frame);
      },
      shadows,
      resolve(image, ids) {
        resolve(image.data, ids, image.width, image.height, scratch);
      },
    };
  }
  S.BodyFinish = Object.freeze({ create, shadows, edge, resolve, grain, noise });
})(typeof window !== 'undefined' ? window.HWMStudio : globalThis.HWMStudio);
