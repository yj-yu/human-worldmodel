/* Deferred shading for the whole-body depth window on CPUs. The moving
 * triangles come directly from BodyRay, in the same order. Only the
 * leading skin and closest underlying fragment require material evaluation.
 * No readback from the GPU or additional network or model assets. */
(function (S) {
  'use strict';
  const sat = (v) => Math.max(0, Math.min(1, v));
  function plane(n) {
    return { z: new Float32Array(n), tri: new Int32Array(n), u: new Float32Array(n), v: new Float32Array(n) };
  }
  function buffer(width, height) {
    const n = width * height;
    return {
      width,
      height,
      skin: plane(n),
      deep: plane(n),
      mask: new Float32Array(n),
      ids: new Uint16Array(n),
      image: new Uint8ClampedArray(4 * n),
    };
  }
  // One signed distance per pixel. Only the interior of the cylinder is cut.
  function aperture(buf, ap) {
    const { width: w, height: h, mask } = buf;
    mask.fill(0);
    if (!ap) return;
    const [cx, cy, r] = ap;
    const left = Math.max(0, Math.floor(cx - r)),
      right = Math.min(w, Math.ceil(cx + r));
    const top = Math.max(0, Math.floor(cy - r)),
      bottom = Math.min(h, Math.ceil(cy + r));
    for (let y = top; y < bottom; y++) {
      const dy = y + 0.5 - cy;
      for (let x = left; x < right; x++) {
        const dx = x + 0.5 - cx,
          dist = dx * dx + dy * dy;
        if (dist < r * r) mask[y * w + x] = 1 - Math.sqrt(dist) / r;
      }
    }
  }
  function surfaces(buf, f, rows, ap) {
    const { skin, deep, width: w, height: h, mask } = buf;
    skin.z.fill(-Infinity);
    deep.z.fill(-Infinity);
    aperture(buf, ap);
    const { scale: s, m } = f;
    const sx = w * 0.5 + s * f.x - 0.5,
      sy = h * 0.5 - s * f.y - 0.5;
    const ax = s * m[0],
      az = s * m[6],
      bx = -s * m[1],
      by = -s * m[4],
      bz = -s * m[7];
    const keep = ap?.[4] ?? -1,
      maxZ = ap?.[3] ?? Infinity;
    // Project bounding boxes before the indexed vertices. A conservative
    // one-pixel margin also admits edge-on faces at subpixel translations.
    function visible(b, k) {
      const x = (b[k] + b[k + 3]) * 0.5,
        y = (b[k + 1] + b[k + 4]) * 0.5 - 0.86,
        z = (b[k + 2] + b[k + 5]) * 0.5;
      const a = (b[k + 3] - b[k]) * 0.5,
        c = (b[k + 5] - b[k + 2]) * 0.5;
      const X = sx + ax * x + az * z,
        dx = Math.abs(ax) * a + Math.abs(az) * c;
      if (X + dx < -1 || X - dx > w) return false;
      const Y = sy + bx * x + by * y + bz * z;
      const dy = Math.abs(bx) * a + Math.abs(by) * (b[k + 4] - b[k + 1]) * 0.5 + Math.abs(bz) * c;
      return Y + dy >= -1 && Y - dy <= h;
    }
    for (let layer = 0; layer < rows.length; layer++) {
      const { z: depth, tri, u, v } = layer ? deep : skin;
      const row = rows[layer],
        { boxes, cap } = row;
      for (const run of row.runs) {
        if (!visible(run.box, 0)) continue;
        const { xyz: q, index, start, end } = run;
        const capZ = run.id === keep ? Infinity : maxZ;
        for (let j = start, k = run.first * 6; j < end; j += cap, k += 6) {
          if (!visible(boxes, k)) continue;
          const limit = Math.min(end, j + cap);
          for (let i = j; i < limit; i += 3) {
            const a = 3 * index[i],
              b = 3 * index[i + 1],
              c = 3 * index[i + 2];
            const x = q[a],
              y = q[a + 1] - 0.86,
              z = q[a + 2];
            const x1 = q[b] - x,
              y1 = q[b + 1] - q[a + 1],
              z1 = q[b + 2] - z;
            const x2 = q[c] - x,
              y2 = q[c + 1] - q[a + 1],
              z2 = q[c + 2] - z;
            const px = sx + ax * x + az * z,
              dx = ax * x1 + az * z1,
              ex = ax * x2 + az * z2;
            const lo = Math.max(0, Math.ceil(px + Math.min(0, dx, ex) - 1e-7));
            const hi = Math.min(w - 1, Math.floor(px + Math.max(0, dx, ex) + 1e-7));
            if (lo > hi) continue;
            const py = sy + bx * x + by * y + bz * z,
              dy = bx * x1 + by * y1 + bz * z1,
              ey = bx * x2 + by * y2 + bz * z2;
            const top = Math.max(0, Math.ceil(py + Math.min(0, dy, ey) - 1e-7));
            const bottom = Math.min(h - 1, Math.floor(py + Math.max(0, dy, ey) + 1e-7));
            if (top > bottom) continue;
            const det = dx * ey - dy * ex;
            if (Math.abs(det) < 1e-12) continue;
            const pz = m[2] * x + m[5] * y + m[8] * z;
            const dz = m[2] * x1 + m[5] * y1 + m[8] * z1,
              ez = m[2] * x2 + m[5] * y2 + m[8] * z2;
            const du = ey / det,
              dv = -dy / det,
              uu = -ex / det,
              vv = dx / det;
            const code = (layer << 24) | i;
            let a0 = (lo - px) * du + (top - py) * uu,
              b0 = (lo - px) * dv + (top - py) * vv;
            for (let r = top; r <= bottom; r++, a0 += uu, b0 += vv) {
              let l = a0,
                t = b0;
              for (let p = r * w + lo, last = r * w + hi; p <= last; p++, l += du, t += dv) {
                if (l < -1e-7 || t < -1e-7 || l + t > 1.0000001) continue;
                const d = pz + l * dz + t * ez;
                if (d <= depth[p] || (d > capZ && mask[p])) continue;
                depth[p] = d;
                tri[p] = code;
                u[p] = l;
                v[p] = t;
              }
            }
          }
        }
      }
    }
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

  // A pair of opposite depth samples cancels the gradient of a flat
  // surface. Favour nearby folds and fade distant self-occluders.
  function horizon(z, at, step, d, span) {
    const a = z[at - step] - d,
      b = z[at + step] - d;
    if (!Number.isFinite(a + b)) return 0;
    return sat(((a + b) * 0.58) / span - 0.05) * sat(1.12 - Math.max(a, b) * 8);
  }
  function shade(buf, f, rows, s, quick = false) {
    const { skin, deep, mask, image, ids, width: w, height: h } = buf;
    if (!quick) grain();
    const { m, scale } = f;
    const fine = sat((scale - 410) / 1090),
      detail = sat((scale - 1040) / 2700);
    const step = Math.max(1, Math.min(20, Math.round(scale * 0.0034))),
      span = step / scale;
    const selected = s.part,
      ap = s.aperture;
    // All output channels are shared scalars to keep the per-fragment loop
    // free of temporary arrays, closures or other allocations.
    let r = 0,
      g = 0,
      b = 0,
      id = 0;
    function material(target, i, x, y) {
      const code = target.tri[i],
        which = code >>> 24,
        face = code & 0xffffff;
      const { vertices: v, indices: q } = rows[which];
      const a = 12 * q[face],
        l = 12 * q[face + 1],
        h0 = 12 * q[face + 2];
      const u = target.u[i],
        t = target.v[i],
        p = 1 - u - t;
      const kind = v[a + 10] >> 12;
      id = v[a + 10] & 4095;
      const X = p * v[a] + u * v[l] + t * v[h0],
        Y = p * v[a + 1] + u * v[l + 1] + t * v[h0 + 1],
        Z = p * v[a + 2] + u * v[l + 2] + t * v[h0 + 2];
      let nx = p * v[a + 3] + u * v[l + 3] + t * v[h0 + 3];
      let ny = p * v[a + 4] + u * v[l + 4] + t * v[h0 + 4];
      let nz = p * v[a + 5] + u * v[l + 5] + t * v[h0 + 5];
      if (kind === 7 && s.pump) {
        const base = sat((1.338 - Y) / 0.092);
        const twist = s.pump * (0.18 * base * base * (3 - 2 * base) - 0.045),
          c = Math.cos(twist),
          d = Math.sin(twist);
        const xx = nx * c - nz * d;
        nz = nx * d + nz * c;
        nx = xx;
      } else if (kind === 6 && s.chest) {
        nx /= s.chest.x;
        ny /= s.chest.y;
        nz /= s.chest.z;
      }
      const vx = m[0] * nx + m[6] * nz,
        vy = m[1] * nx + m[4] * ny + m[7] * nz,
        vz = m[2] * nx + m[5] * ny + m[8] * nz;
      const inv = (vz < 0 ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-17);
      nx = vx * inv;
      ny = vy * inv;
      nz = vz * inv;
      const key = -0.62 * nx + 0.65 * ny + 0.44 * nz,
        rim = sat(0.88 * nx + 0.25 * ny - 0.34 * nz);
      const half = sat(-0.354 * nx + 0.377 * ny + 0.854 * nz),
        shine = half * half * half * half;
      const gloss = shine * shine * shine * shine,
        glint = gloss * gloss * gloss;
      const edge = (1 - nz) * (1 - nz);
      const rgb = v[a + 9];
      r = rgb >> 16;
      g = (rgb >> 8) & 255;
      b = rgb & 255;
      let texture = 0;
      let spec = kind === 2 ? 21 : kind === 3 ? 19 : kind === 1 ? 14 : 54;
      if (kind === 1) {
        r = 29 + 76 * edge;
        g = 82 + 124 * edge;
        b = 107 + 127 * edge;
      }
      if (!quick) {
        const broad = noise(X * 86, Y * 86, Z * 86),
          micro = noise(X * 406, Y * 406, Z * 406) * fine;
        texture = 0.112 * broad + 0.091 * micro;
        if (kind === 2) {
          // Project onto the plane perpendicular to the muscle's PCA axis.
          const fx = v[a + 6],
            fy = v[a + 7],
            fz = v[a + 8];
          const dot = fx * X + fy * Y + fz * Z;
          const xx = X - 0.955 * fx * dot,
            yy = Y - 0.955 * fy * dot,
            zz = Z - 0.955 * fz * dot;
          const bundle = noise(xx * 161, yy * 161, zz * 161);
          const warp = bundle * 0.76 + broad * 0.25;
          const strand = fine * noise(xx * 824 + warp, yy * 824, zz * 824 + warp);
          const fibril = detail * noise(xx * 1850 + 2 * warp, yy * 1850 + warp, zz * 1850);
          texture += bundle * 0.21 + strand * 0.39 + fibril * 0.37;
          spec *= 1 + strand;
          const white = sat(6 * (strand - 0.19) + 3 * (fibril - 0.12));
          r += 23 * white;
          g += 46 * white;
          b += 42 * white;
        } else if (kind === 6) {
          const tissue = noise(X * 219, Y * 219, Z * 219);
          const cluster = noise(X * 953 + tissue, Y * 953, Z * 953 + tissue);
          texture += 0.23 * tissue + 0.2 * detail * cluster;
          g += 17 * tissue;
          b += 11 * tissue;
        } else if (kind === 5 || kind === 7 || kind === 4) {
          const film = noise(X * 236 + broad, Y * 236, Z * 236);
          texture += 0.18 * film + 0.14 * detail * noise(X * 1080 + film, Y * 1080, Z * 1080 + film);
          spec *= 1 + 0.72 * film;
        } else if (kind === 1 || kind === 3) texture *= 0.64;
        if (target === deep && x >= step && x < w - step && y >= step && y < h - step) {
          const z = deep.z,
            d = z[i];
          texture -=
            0.184 * (horizon(z, i, step, d, span) + horizon(z, i, w * step, d, span)) +
            0.104 * (horizon(z, i, (w + 1) * step, d, span) + horizon(z, i, (w - 1) * step, d, span));
        }
      }
      const light = p * v[a + 11] + u * v[l + 11] + t * v[h0 + 11];
      const gain =
        (0.46 + 0.56 * sat((key + 0.16) / 1.16) + 0.14 * nz + 0.12 * rim + 0.07 * edge) *
        (0.58 + 0.42 * light) *
        (1 + texture);
      const hot = spec * (0.36 * gloss + 0.84 * glint);
      r = r * gain + hot + 11 * rim;
      g = g * gain + hot * 0.96 + 21 * rim + 8 * edge;
      b = b * gain + hot * 0.87 + 29 * rim + 16 * edge;
      if (kind === 1) {
        g += 39 * edge;
        b += 44 * edge;
      }
      if (kind === 7) r += 21 * s.pump;
      if (kind === 8) r += 8;
      if (kind === 5 && v[a + 8] === 4) {
        r += 63;
        g += 51;
        b += 19;
      }
      if (selected > 0) {
        if (id === selected) {
          r = 0.97 * r + 64;
          g = 0.92 * g + 57;
          b = 0.88 * b + 28;
        } else if (which !== s.focus) {
          const lum = (0.27 * r + 0.6 * g + 0.13 * b) * 0.31;
          r = r * 0.69 + 0.54 * lum;
          g = g * 0.69 + 0.76 * lum;
          b = b * 0.69 + 0.87 * lum;
        }
      }
      if (mask[i] > 0 && id !== selected) {
        const shade = 1 - 0.34 * sat(1 - mask[i] * 5) - 0.18 * sat((ap[3] - target.z[i]) / 0.114);
        r *= shade;
        g *= shade;
        b *= shade;
      }
    }
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const j = i << 2,
          under = deep.z[i] !== -Infinity,
          front = skin.z[i] > deep.z[i];
        if (!under && !front) {
          image[j] = image[j + 1] = image[j + 2] = image[j + 3] = ids[i] = 0;
          continue;
        }
        if (under) material(deep, i, x, y);
        if (front) {
          const R = r,
            G = g,
            B = b;
          material(skin, i, x, y);
          if (under) {
            const a = s.levels[0],
              b0 = 1 - a;
            r = a * r + b0 * R;
            g = a * g + b0 * G;
            b = a * b + b0 * B;
          }
        }
        ids[i] = id;
        image[j] = r;
        image[j + 1] = g;
        image[j + 2] = b;
        image[j + 3] = under ? 255 : Math.round(255 * s.levels[0]);
      }
    }
    return buf;
  }
  // Resolve high-contrast contacts on the display image only. Keep the
  // source depth, selected ID and source colour untouched for exact picks.
  function smoothEdges(buf, out) {
    const { width: w, height: h, image, ids } = buf;
    out.set(image);
    for (let y = 1; y < h - 1; y++) {
      for (let p = y * w + 1, last = p + w - 2; p < last; p++) {
        const id = ids[p];
        if (!id) continue;
        const a = ids[p - 1] !== id,
          b = ids[p + 1] !== id,
          c = ids[p - w] !== id,
          d = ids[p + w] !== id;
        if (!(a || b || c || d)) continue;
        const j = 4 * p;
        // A thin vessel can be only one pixel wide. Limit the sum of
        // weights and never mix transparent background into tissue.
        const weight = (a && b) || (c && d) ? 0.075 : 0.15;
        for (let k = j; k < j + 3; k++) {
          const value = image[k];
          let change = 0;
          if (a && ids[p - 1]) change += image[k - 4] - value;
          if (b && ids[p + 1]) change += image[k + 4] - value;
          if (c && ids[p - w]) change += image[k - 4 * w] - value;
          if (d && ids[p + w]) change += image[k + 4 * w] - value;
          out[k] = value + weight * change;
        }
      }
    }
  }

  function create(canvas) {
    const g = canvas.getContext('2d');
    let buf, data, last, source;
    return {
      draw(f, s) {
        const key = [
          f.width,
          f.height,
          f.scale,
          f.x,
          f.y,
          ...f.m,
          s.bladder,
          s.chest?.t,
          s.pump,
          s.part,
          s.focus,
          s.levels[0],
          s.aperture,
          s.draft,
        ].join('/');
        if (key === last && source === s.depthRay) return 0;
        if (f.width !== buf?.width || f.height !== buf?.height) {
          canvas.width = f.width;
          canvas.height = f.height;
          buf = buffer(f.width, f.height);
          data = g.createImageData(f.width, f.height);
        }
        const rows = s.depthRay.surfaceRows();
        surfaces(buf, f, rows, s.aperture);
        shade(buf, f, rows, s, s.draft);
        if (s.draft) data.data.set(buf.image);
        else smoothEdges(buf, data.data);
        g.putImageData(data, 0, 0);
        last = key;
        source = s.depthRay;
        return 1;
      },
      pick: (x, y) => buf?.ids[y * buf.width + x] || 0,
      dispose() {
        source = last = buf = data = null;
      },
    };
  }
  S.DepthRaster = Object.freeze({ create, buffer, surfaces, shade, smoothEdges });
})(globalThis.HWMStudio);
