/* Depth-aware material pass. The wall, folds, wet highlights and fine
 * vessel patterns are illustrative. Only the measured mesh carries mL. */
(function (S) {
  'use strict';
  const { abs, min, max, sqrt, floor, sin, exp } = Math;
  let seed = 8779;
  const tile = Float32Array.from(
    { length: 65536 },
    () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1,
  );
  function noise(x, y) {
    const a = floor(x),
      b = floor(y);
    let p = x - a,
      q = y - b;
    p *= p * (3 - 2 * p);
    q *= q * (3 - 2 * q);
    const l = a & 255,
      r = (a + 1) & 255,
      t = (b & 255) << 8,
      w = ((b + 1) & 255) << 8;
    return (
      (1 - q) * (tile[t + l] + p * (tile[t + r] - tile[t + l])) +
      q * (tile[w + l] + p * (tile[w + r] - tile[w + l]))
    );
  }
  // A smooth volume, sampled in material space. No projection seam
  // or collapsed texture when viewed edge-on.
  function lattice(i, p, q) {
    const a = tile[i & 65535],
      b = tile[(i + 271) & 65535];
    return (1 - q) * (a + p * (tile[(i + 1) & 65535] - a)) + q * (b + p * (tile[(i + 272) & 65535] - b));
  }
  function field(x, y, z) {
    const a = floor(x),
      b = floor(y),
      c = floor(z);
    let p = x - a,
      q = y - b,
      r = z - c;
    p *= p * (3 - 2 * p);
    q *= q * (3 - 2 * q);
    r *= r * (3 - 2 * r);
    const i = a + b * 271 + c * 5711;
    return (1 - r) * lattice(i, p, q) + r * lattice(i + 5711, p, q);
  }
  const clamp = (x) => min(1, max(0, x));
  function gleam(d) {
    const x = 1 + d * d;
    return 1 / (x * x);
  }
  const colors = [
    [0, 0, 0],
    [128, 165, 91],
    [229, 187, 98],
    [198, 160, 63],
    [179, 164, 79],
    [173, 161, 75],
    [200, 127, 101],
    [226, 158, 87],
    [244, 220, 127],
    [132, 58, 61],
    [96, 134, 31],
  ];
  // An illustrative network of tapered branches. Draw once into a
  // cylindrical map whose centre follows the undeformed atlas envelope.
  // These markings do not enter any anatomical count or flow estimate.
  let pattern;
  function makePattern(mesh) {
    const size = 1024,
      map = new Uint8Array(size * size),
      xScale = 16,
      yScale = size / 72;
    const M = S.BileMesh,
      A = mesh.axis,
      B = M.unit(M.cross(A, [0, 0, 1])),
      C = M.cross(A, B);
    const cx = new Float32Array(size),
      cy = cx.slice();
    const p = mesh.parts[0].rest;
    const bins = [];
    for (let off = 0; off < p.length; off += 3) {
      const q = M.point(p, off / 3);
      bins.push([M.dot(q, A), M.dot(q, B), M.dot(q, C)]);
    }
    for (let k = 0; k < size; k++) {
      const d = k / xScale;
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const [l, u, v] of bins) {
        const weight = 0.35 * (d - l) * (d - l);
        x0 = min(x0, u + weight);
        x1 = max(x1, u - weight);
        y0 = min(y0, v + weight);
        y1 = max(y1, v - weight);
      }
      cx[k] = (x0 + x1) * 0.5;
      cy[k] = (y0 + y1) * 0.5;
    }
    let state = 827791;
    const rand = () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    function stroke(u, v, r, alpha) {
      const X = u * xScale,
        Y = v * yScale,
        R = r * xScale,
        D = Math.ceil(R * 2.4);
      for (let i = max(0, floor(X) - D); i <= min(size - 1, floor(X) + D); i++)
        for (let j = floor(Y) - D; j <= floor(Y) + D; j++) {
          const d = ((i - X) ** 2 + (j - Y) ** 2) / (R * R);
          if (d > 6) continue;
          const index = i + ((j & 1023) << 10);
          map[index] = max(map[index], alpha / (1 + d + d * d * 0.45));
        }
    }
    function branch(x, y, dir, len, width, level) {
      const angle = rand() * 8;
      const step = 0.043;
      let child = 2 + 3 * rand(),
        side = rand() > 0.5 ? 1 : -1;
      let theta = dir;
      for (let k = 0; k < len; k += step) {
        const t = k / len,
          r = 0.051 + width * (1 - t * t);
        const light = 190 + 47 * sin(0.6 * k + angle);
        stroke(x, y, r, light * (0.9 + 0.05 * level) * min(1, (1 - t) * 6));
        theta += (dir - theta) * 0.014 + (rand() - 0.5) * 0.097;
        const bend = theta + 0.16 * sin(k * 1.46 + angle) + 0.084 * sin(k * 4.9);
        x += step * Math.cos(bend);
        y += step * sin(bend);
        if (level && k > child && t < 0.9) {
          branch(
            x,
            y,
            theta + side * (0.47 + rand() * 0.72),
            min((len - k) * 0.79, (5 + rand() * 13) * (level === 1 ? 0.4 : 1)),
            r * 0.45,
            level - 1,
          );
          child = k + 2 + rand() * 5;
          side *= -1;
        }
      }
    }
    branch(5, -25, 0.11, 56, 0.235, 2);
    branch(6, 12, -0.14, 53, 0.21, 2);
    branch(12, -25, -0.53, 34, 0.125, 1);
    branch(10, 12, 0.56, 38, 0.12, 1);
    return (x, y, z, bend) => {
      const s = x * A[0] + y * A[1] + z * A[2];
      if (s < 5 || s >= 63) return 0;
      const i = floor(s * xScale);
      const u = x * B[0] + y * B[1] + z * B[2] - cx[i],
        v = x * C[0] + y * C[1] + z * C[2] - cy[i];
      const j = floor((Math.atan2(v, u) * (72 / (2 * Math.PI)) + 0.22 * bend) * yScale);
      return (map[i + ((j & 1023) << 10)] / 255) * min(1, (s - 5) * 0.36);
    };
  }
  function paint(q, c, state, view, out, preview = false) {
    pattern ??= makePattern(state.mesh);
    const { w, h, z, nx, ny, nz, ids, mask, light, ghost, rear } = q;
    const { plane } = state;
    const { scale, ox, oy, X, Y, Z } = c;
    const rim = view.mode === 'body';
    const tap = max(1, Math.round(scale * (view.mode === 'organ' ? 3.6 : 1.6)));
    const taps = [tap, -tap, tap * w, -tap * w, tap * (w + 1), -tap * (w + 1), tap * (w - 1), tap * (1 - w)];
    const focal = view.focus || 0;
    const u0 = w * (rim ? 0.69 : 0.5);
    const soft = preview ? 4 : 8;
    for (let y = 0; y < h; y++) {
      const v = (oy - y - 0.5) / scale;
      const dy = (y - h * 0.46) / h;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const o = i * 4,
          id = ids[i];
        const dx = (x - u0) / w;
        const fog = 1 / (1 + dx * dx * 8 + dy * dy * 4.5);
        const dust = tile[((x + 31) & 255) + ((y & 255) << 8)];
        if (id === 0) {
          const ref = ghost[i];
          let b = 0;
          if (ref) {
            const k = max(1, Math.round(scale * 0.22));
            const border = !ghost[i - k] || !ghost[i + k] || !ghost[i - k * w] || !ghost[i + k * w];
            b = border ? 0.65 : 0.065 + (1 - fog) * 0.08;
          }
          if (!rim) {
            out[o] = 5 + 13 * fog + 53 * b + dust * 1.15;
            out[o + 1] = 13 + 25 * fog + 157 * b + dust * 1.18;
            out[o + 2] = 21 + 26 * fog + 148 * b + dust * 1.22;
            out[o + 3] = 255;
          } else {
            out[o] = 87;
            out[o + 1] = 211;
            out[o + 2] = 192;
            out[o + 3] = 255 * b;
          }
          continue;
        }
        const u = (x + 0.5 - ox) / scale;
        const behind = id >= 6 && id <= 9;
        const organ = id === 9 ? 740 : behind ? 360 : 0;
        const d = z[i] + organ;
        const a = u * X[0] + v * Y[0] + d * Z[0],
          b = v * Y[1] + d * Z[1],
          l = u * X[2] + v * Y[2] + d * Z[2];
        const sx = id === 1 ? q.tissue[i * 3] : a,
          sy = id === 1 ? q.tissue[i * 3 + 1] : b,
          sz = id === 1 ? q.tissue[i * 3 + 2] : l;
        const fine = preview ? 0 : field(sx * 3.25, sy * 3.25, sz * 3.25);
        const grain = preview ? 0 : field(sx * 0.93, sy * 0.93, sz * 0.93) + 0.45 * fine;
        const broad = field(sx * 0.18, sy * 0.16, sz * 0.17);
        let r, g, blue;
        if (id === 10) {
          const width = max(0, (mask[i] - 0.48) / scale);
          const deep = plane - rear[i];
          const thickness = q.front[i] - rear[i];
          const tangent = u * 0.75 + v * 0.66 + broad;
          const wall = 1.35 + 0.27 * broad + 0.12 * grain + 0.16 * sin(4.3 * tangent + 0.85 * grain);
          const dist = width - wall;
          const wrinkle = sin(4.9 * tangent + 2.9 * noise(u * 0.72, v * 0.48)) * 0.5 + 0.5;
          if (dist < 0) {
            const ratio = width / wall;
            const inner = gleam((ratio - 0.91) * 8);
            const band = gleam((ratio - 0.53) * 5.8);
            const outer = gleam(ratio * 4);
            const tex = grain * 8 + fine * 14 + broad * 21 + wrinkle * 14;
            r = 194 + tex - 52 * band + 27 * inner - 45 * outer;
            g = 113 + tex - 50 * band + 56 * inner + 50 * outer;
            blue = 65 + tex * 0.66 - 31 * band + 27 * inner + 39 * outer;
          } else {
            const bevel = gleam((dist - 0.24) * 4.2);
            const dark = 1 / (1 + dist * dist * 0.82);
            const tint = clamp(deep / 14);
            const gradient = clamp(0.48 + dy * 0.96 - dx * 0.5);
            const back = clamp(-nz[i]);
            const scatter = sin(2 * tangent + 4 * broad + grain) * 3.3 * (1 - tint);
            const depth = (1 - tint) * 0.72 + 0.28 * (1 - clamp(thickness / 35));
            const glint =
              gleam((v - 0.37 * u + 0.016 * u * u - 1.9 + 0.28 * broad) * 0.47) * gleam((u + 38) * 0.18);
            const bend =
              gleam((v - 0.38 * u + 0.019 * u * u + 0.2 - 0.18 * broad) * 2.4) * gleam((u + 42) * 0.34);
            const pool = clamp(
              0.23 +
                0.49 * gradient +
                0.46 * depth -
                0.39 * dark +
                0.035 * broad +
                0.012 * grain +
                0.14 * back,
            );
            const light = 2 * grain + scatter + 42 * glint + 121 * bend + 74 * bevel + 49 * wrinkle * dark;
            r = 37 + 153 * pool * pool + light + 29 * depth;
            g = 51 + 124 * pool + light - 25 * dark;
            blue = 19 + 11 * pool + light * 0.77 + 42 * glint + 8 * depth;
          }
        } else {
          const dx = nx[i],
            dy = ny[i],
            dz = nz[i];
          const iv = (dz < 0 ? -1 : 1) / sqrt(dx * dx + dy * dy + dz * dz + 1e-20);
          const px = dx * iv,
            py = dy * iv,
            pz = abs(dz * iv);
          const fuzz = 0.018 * grain + 0.006 * fine + 0.016 * broad;
          const h = clamp(-0.22 * px + 0.39 * py + 0.894 * pz + fuzz * 0.43);
          const source = clamp((-0.49 * px + 0.73 * py + 0.49 * pz + fuzz * 2 + 0.31) / 1.31);
          const flank = clamp(0.81 * px + 0.32 * py - 0.41 * pz);
          const edge = (1 - pz) ** 3;
          const ao = clamp(light[i]);
          const emboss = 1 + grain * 0.036 + fine * 0.018 + broad * 0.073;
          const brightness = (0.24 + 0.82 * source + 0.16 * flank) * (0.74 + 0.26 * ao) * emboss;
          const hot = h * h,
            h4 = hot * hot,
            h8 = h4 * h4,
            h16 = h8 * h8,
            h32 = h16 * h16;
          let spec = (h16 * 18 + h32 * 14 + h32 * h32 * 61) * (0.45 + 0.55 * ao);
          const side = flank ** 3;
          const fresnel = 18 * edge + 37 * side;
          const color = colors[id];
          r = color[0] * brightness;
          g = color[1] * brightness;
          blue = color[2] * brightness;
          if (id === 1) {
            // Veins follow the envelope under camera rotation.
            const hair = abs(field(0.31 * sx, 0.36 * sy, 0.29 * sz) + 0.08 * grain);
            const vein = pattern(sx, sy, sz, broad + 0.28 * grain) + 0.126 * gleam(28 * hair);
            const stripe = gleam((px + 0.295 + fuzz) * 15) * gleam((py - 0.33) * 2.5);
            const tone = brightness * vein;
            r += 31 * tone + 13 * source + 8 * fine;
            g -= 90 * tone;
            blue -= 30 * tone;
            spec += 48 * stripe + 26 * gleam((py - 0.68 + fuzz) * 27) * gleam((px + 0.18) * 3);
          } else if (behind) {
            spec *= 0.45;
            if (id === 7) {
              const lobes = field(1.22 * sx, 0.89 * sy, 0.95 * sz);
              r += 20 * lobes;
              g += 16 * lobes;
              blue += 9 * lobes;
            }
          }
          r += spec + fresnel * 0.6 + 10 * source;
          g += spec * 0.95 + fresnel;
          blue += spec * 0.81 + fresnel * 1.35 + 20 * side;
        }
        let obscured = 0;
        const gap = behind ? 4.5 : 1.5;
        for (let j = 0; j < soft; j++) {
          const offset = taps[j];
          if ((x < tap || x >= w - tap) && abs(((i + offset) % w) - x) > tap) continue;
          const diff = z[i + offset] - z[i];
          if (diff > gap) obscured += diff > 9 * gap ? 0.47 : clamp(diff / (3 * gap));
        }
        const ao = 1 - (0.58 * obscured) / soft;
        const dim = behind ? (id === 9 ? 0.69 : 0.86) : 1;
        const select = focal && (id === focal || (focal === 1 && id === 10));
        const brightness = dim * ao * (focal ? (select ? 1.13 : 0.58) : 1);
        out[o] = r * brightness + 4 + dust;
        out[o + 1] = g * brightness + 6 + dust;
        out[o + 2] = blue * brightness + 10 + dust;
        out[o + 3] = 255;
      }
    }
  }
  S.BileMaterial = Object.freeze({ paint });
})(globalThis.HWMStudio);
