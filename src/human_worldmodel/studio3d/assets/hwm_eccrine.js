/* Orthographic millimetre cutaway of the atlas eccrine gland.
 * The surface, the vascular network and the duct share a depth buffer.
 * Cache the shaded face on camera changes. During movement only the visible
 * tubule and its illustrative surface bead need a fresh color pass.
 */
(function (S) {
  'use strict';
  const { sin, cos, min, max, sqrt, floor, abs, exp } = Math;
  const clip = (x) => min(1, max(0, x));
  const parts = ['epidermis', 'dermis', 'subcutis', 'arteriole', 'venule', 'ending', 'sweat'];
  const materials = [
    [241, 170, 123],
    [185, 110, 101],
    [234, 160, 58],
    [229, 57, 54],
    [61, 120, 208],
    [249, 202, 83],
    [44, 212, 194],
  ];
  const targets = [
    [0.8, 0.345, 0.1, 2.83],
    [0.471, 1.192, 0.375, 0.73],
    [0.64, 0.707, 0.49, 1.14],
    [0.935, -0.007, 0.56, 0.93],
  ];
  const initial = () => ({ yaw: 0.38, pitch: 0.26, detail: 0, layer: 0, zoom: 1 });
  const camera = (width, height, { yaw, pitch, detail, layer, zoom }) => {
    const [x, y, z, size] = detail === 0 && layer === 2 ? [0.827, 0.54, 0.514, 2.07] : targets[detail];
    const k = zoom * min(height / size, (width / size) * (detail === 0 ? (layer === 2 ? 1.66 : 1.19) : 1.06));
    const a = cos(yaw),
      b = sin(yaw),
      p = cos(pitch),
      q = sin(pitch);
    const right = [a, 0, -b],
      up = [-b * q, p, -a * q],
      forward = [b * p, q, a * p];
    const project = ([i, j, l]) => [
      width * 0.5 + k * ((i - x) * a - (l - z) * b),
      height * 0.5 - k * ((j - y) * p - q * ((i - x) * b + (l - z) * a)),
      (i - x) * forward[0] + (j - y) * q + (l - z) * forward[2],
    ];
    return { width, height, k, right, up, forward, x, y, z, project };
  };
  function transform(src, v, out) {
    const { k, x, y, z, right: r, up: u, forward: n, width, height } = v;
    for (let j = 0; j < src.length; j += 3) {
      const a = src[j] * 1000 - x,
        b = src[j + 1] * 1000 - y,
        c = src[j + 2] * 1000 - z;
      out[j] = width * 0.5 + k * (a * r[0] + c * r[2]);
      out[j + 1] = height * 0.5 - k * (a * u[0] + b * u[1] + c * u[2]);
      out[j + 2] = a * n[0] + b * n[1] + c * n[2];
    }
  }
  // Include back faces and lumen walls. Interpolate the fiber coordinates
  // from the frontmost triangle after visibility has been resolved.
  function raster(mesh, cam, layer, shadow = false) {
    const { width: w, height: h } = cam,
      n = w * h;
    const depth = new Float32Array(n).fill(-1e3);
    const face = shadow ? null : new Int32Array(n);
    const uv = shadow ? null : new Float32Array(n * 2);
    for (let key = layer === 2 ? 6 : layer === 1 ? 3 : 0; key < mesh.length; key++) {
      const { positions, indices } = mesh[key];
      const v = new Float32Array(positions.length);
      transform(positions, cam, v);
      for (let j = 0; j < indices.length; j += 3) {
        const first = indices[j] * 3,
          second = indices[j + 1] * 3,
          last = indices[j + 2] * 3;
        const x = v[first],
          y = v[first + 1],
          z = v[first + 2];
        const x1 = v[second],
          y1 = v[second + 1],
          x2 = v[last],
          y2 = v[last + 1];
        const l = max(0, Math.ceil(min(x, x1, x2))),
          r = min(w - 1, floor(max(x, x1, x2)));
        const t = max(0, Math.ceil(min(y, y1, y2))),
          b = min(h - 1, floor(max(y, y1, y2)));
        if (l > r || t > b) continue;
        const dx = x1 - x,
          dy = y1 - y,
          ex = x2 - x,
          ey = y2 - y;
        const area = dx * ey - dy * ex;
        if (abs(area) < 1e-7) continue;
        const iz = v[second + 2] - z,
          jz = v[last + 2] - z;
        const ua = ey / area,
          ub = -ex / area,
          va = -dy / area,
          vb = dx / area;
        for (let py = t; py <= b; py++) {
          let a = (l - x) * ua + (py - y) * ub,
            d = (l - x) * va + (py - y) * vb,
            index = py * w + l;
          for (let px = l; px <= r; px++, index++, a += ua, d += va) {
            if (a < -0.000004 || d < -0.000004 || a + d > 1.000004) continue;
            const p = z + a * iz + d * jz;
            if (depth[index] >= p) continue;
            depth[index] = p;
            if (!shadow) {
              face[index] = (key << 24) | j;
              uv[2 * index] = a;
              uv[2 * index + 1] = d;
            }
          }
        }
      }
    }
    return { depth, face, uv };
  }
  const shadowOffsets = [
    [-3, 0],
    [0, -3],
    [3, 0],
    [0, 3],
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [0, 0],
  ];
  function cast(map, x, y, z) {
    const { width: w, height: h, k, right: r, up: u, forward: f } = map.cam;
    x -= map.cam.x;
    y -= map.cam.y;
    z -= map.cam.z;
    const px = floor(w / 2 + k * (x * r[0] + z * r[2]) + 0.5);
    const py = floor(h / 2 - k * (x * u[0] + y * u[1] + z * u[2]) + 0.5);
    const d = x * f[0] + y * f[1] + z * f[2] + 0.0055;
    if (px <= 3 || px >= w - 3 || py <= 3 || py >= h - 3) return 0;
    const at = py * w + px;
    let block = 0;
    for (let j = 0; j < 9; j++) {
      const delta = map.depth[at + shadowOffsets[j][0] + w * shadowOffsets[j][1]] - d;
      if (delta > 0) block += min(1, delta * 90);
    }
    return block / 9;
  }
  // Short-range ambient contact under coils and between lobules.
  function contact(buffer, x, y, w, h, d, range, fx, fy, fz) {
    let occluded = 0;
    for (let i = 0; i < range.length; i++) {
      const [px, py, wx, wy] = range[i];
      if (px + x < 0 || px + x >= w || py + y < 0 || py + y >= h) continue;
      const q = buffer[(py + y) * w + px + x] - d;
      if (q < -0.1 || q > 0.26) continue;
      const r2 = wx * wx + wy * wy + q * q;
      occluded += max(0, (wx * fx + wy * fy + q * fz) / sqrt(r2) - 0.035) / (1 + 110 * r2);
    }
    return min(0.53, (1.72 * occluded) / range.length);
  }
  function directions(k) {
    return Array.from({ length: 24 }, (_, i) => {
      const a = i * 2.39996,
        r = max(1.5, k * (0.008 + 0.091 * (i / 24) ** 2));
      const x = Math.round(r * cos(a)),
        y = Math.round(r * sin(a));
      return [x, y, x / k, -y / k];
    });
  }
  const basis = (v, x, y, z) => v[0] * x + v[1] * y + v[2] * z;
  function field(x, y, z) {
    const a = sin(31 * x + 9 * y - 19 * z + 0.7 * sin(7 * y + 4 * x));
    const b = sin(62 * y + 5 * x + 14 * z + a * 0.7);
    return a * 0.5 + b * 0.3 + sin(104 * x - 118 * y + 37 * z) * 0.2;
  }
  function noise(x, y, z) {
    let c =
      Math.imul(floor(811 * x), 18713) ^ Math.imul(floor(817 * y), 28909) ^ Math.imul(floor(857 * z), 49321);
    c = Math.imul(c ^ (c >>> 15), 0x3d20adea);
    return (c & 65535) / 65535 - 0.5;
  }
  const circles = (x, y) => {
    const a = x - floor(x) - 0.5,
      b = y - floor(y) - 0.5;
    return a * a + b * b;
  };

  function shade(mesh, v, map, { depth, face, uv }, fast) {
    const { width: w, height: h, k, right, up, forward } = v;
    const rgba = new Uint8ClampedArray(w * h * 4),
      arc = [],
      ids = [];
    const light = map.cam.forward;
    const samples = directions(k);
    const hx = forward[0] + light[0],
      hy = forward[1] + light[1],
      hz = forward[2] + light[2];
    const hn = 1 / sqrt(hx * hx + hy * hy + hz * hz);
    for (let j = 0; j < h; j++) {
      const dy = (h / 2 - j) / k;
      for (let i = 0; i < w; i++) {
        const m = j * w + i,
          d = depth[m];
        if (d < -20) continue;
        const key = face[m] >>> 24,
          p = face[m] & 0xffffff;
        const { normals: n, indices, fibers: f } = mesh[key];
        const ci = indices[p],
          ai = indices[p + 1],
          bi = indices[p + 2];
        const a = uv[2 * m],
          b = uv[2 * m + 1],
          c = 1 - a - b;
        const dx = (i - w / 2) / k;
        const x = v.x + dx * right[0] + dy * up[0] + d * forward[0];
        const y = v.y + dy * up[1] + d * forward[1];
        const z = v.z + dx * right[2] + dy * up[2] + d * forward[2];
        let nx = c * n[3 * ci] + a * n[3 * ai] + b * n[3 * bi];
        let ny = c * n[3 * ci + 1] + a * n[3 * ai + 1] + b * n[3 * bi + 1];
        let nz = c * n[3 * ci + 2] + a * n[3 * ai + 2] + b * n[3 * bi + 2];
        const pos = c * f[4 * ci] + a * f[4 * ai] + b * f[4 * bi];
        const alt = c * f[4 * ci + 1] + a * f[4 * ai + 1] + b * f[4 * bi + 1];
        const s = c * f[4 * ci + 2] + a * f[4 * ai + 2] + b * f[4 * bi + 2];
        const tag = c * f[4 * ci + 3] + a * f[4 * ai + 3] + b * f[4 * bi + 3];
        const norm =
          (1 / sqrt(nx * nx + ny * ny + nz * nz + 0.000001)) * (basis(forward, nx, ny, nz) < 0 ? -1 : 1);
        nx *= norm;
        ny *= norm;
        nz *= norm;
        const fx = basis(right, nx, ny, nz),
          fy = basis(up, nx, ny, nz),
          fz = basis(forward, nx, ny, nz);
        const ao = fast ? 0 : contact(depth, i, j, w, h, d, samples, fx, fy, fz);
        const shadow = fast ? 0 : cast(map, x, y, z);
        const lambert = max(0, 0.24 + 0.76 * basis(light, nx, ny, nz));
        const rim = (1 - fz) ** 3;
        const spec = max(0, (nx * hx + ny * hy + nz * hz) * hn);
        let [r, g, blue] = materials[key];
        let gloss = key === 6 ? 74 : key > 2 ? 64 : 22;
        const u = x + 0.39 * z;
        const grain = fast ? 0 : noise(x, y, z);
        let tex = 1 + grain * 0.03;
        if (!fast) {
          if (key === 0) {
            // Epidermal layers follow the undulations at the dermal ridge.
            const corneal = clip((0.044 - alt) * 85);
            const ridge = field(x * 1.5, y, z);
            const flat = abs(tag) > 0.8;
            const row = (s * 0.95 + y * 0.05) * 48 + 0.2 * field(x * 4, y * 3, z);
            const core = circles(u * 48 + 0.45 * (floor(row) & 1) + ridge * 0.17, row + 0.17 * ridge);
            const cell = flat ? 0 : exp(-core * 54);
            tex += corneal * 0.087 - 0.19 * exp(-s * 60) + ridge * 0.044 - 0.22 * cell;
            g += corneal * 27 - 18 * cell;
            blue += corneal * 41 + 16 * cell;
            if (tag > 0.9) {
              const pore = exp(-((x - 0.47) ** 2 + (z - 0.375) ** 2) * 356);
              const groove = 0.54 + 0.46 * sin(51 * x + 14 * z + ridge * 1.35);
              tex -= 0.05 * groove ** 4 + 0.39 * pore;
              gloss = 61;
            }
          } else if (key === 1) {
            const long = field(x, y, z);
            const strand = sin(155 * y + 22 * x + 11 * z + 3.1 * long + sin(77 * x + 37 * z));
            const crossed = sin(87 * y - 44 * x + 10 * z + 1.5 * long);
            tex += 0.087 * long + 0.048 * strand + 0.035 * crossed + 0.082 * grain;
            const basal = exp(-max(0, alt) * 6.2);
            r += basal * 44;
            g += basal * 27;
            blue += basal * 11;
            gloss = 13;
          } else if (key === 2) {
            tex += 0.039 * field(x, y, z);
            if (tag > 2.5) {
              tex += 0.06 * alt;
              gloss = 55;
              g += 25;
              blue += 14;
            }
          } else if (key === 6) {
            const mouth = clip(tag - 1);
            const interior = pos * pos + alt * alt < 0.49;
            r += 36 * mouth;
            g += 9 * mouth;
            blue += 45 * mouth;
            const ring = Math.atan2(alt, pos);
            const row = s * 32;
            const cell = circles(
              row + sin(2 * ring) * 0.14,
              ring * (1.8 - 0.7 * mouth) + 0.5 * (floor(row) & 1),
            );
            tex +=
              0.044 * field(x, y, z) +
              0.058 * cos(6.28 * row + 0.21 * sin(7 * ring)) -
              0.158 * exp(-28 * cell);
            if (interior) tex *= 0.5;
          } else {
            tex += 0.063 * sin(s * 175 + 0.31 * sin(58 * y)) + 0.053 * field(x, y, z);
          }
        }
        const fill = 0.35 + 0.11 * fy + 0.135 * fz + 0.043 * fx;
        const diffuse = tex * (fill + lambert * 0.565 * (1 - 0.69 * shadow));
        const reflection =
          (fast ? 0 : gloss * (spec ** (key > 2 ? 38 : 22) + 0.26 * spec ** 7)) * (1 - 0.83 * shadow) +
          rim * (key === 6 ? 66 : 34);
        const ambient = 1 - ao;
        const p0 = 4 * m;
        rgba[p0] = (r * diffuse + reflection + 7 * (1 - lambert)) * ambient;
        rgba[p0 + 1] = (g * diffuse + reflection + fx * 6) * ambient;
        rgba[p0 + 2] = (blue * diffuse + reflection + 13 * rim + fx * 9 + 9 * (1 - lambert)) * ambient;
        rgba[p0 + 3] = 255;
        if (key === 6) {
          ids.push(p0);
          arc.push(s);
        }
      }
    }
    return { rgba, ids: new Uint32Array(ids), arc: new Float32Array(arc) };
  }

  // Illustration only. Arrow-like glints follow arclength from the blind
  // end to the open duct. Phase, contact angle and droplet size are visual
  // encodings. The heat solver has no single-gland or liquid film model.
  function animate(plate, pixels, rate, capacity, phase) {
    pixels.set(plate.rgba);
    if (!(rate > 0 && capacity > 0)) return;
    const { arc, ids, cam, depth, rgba } = plate;
    const amount = rate / (rate + 0.22);
    const pulse = 0.55 + 0.45 * amount;
    const travel = phase * (0.42 + amount * 0.72);
    for (let j = 0; j < arc.length; j++) {
      const at = ids[j];
      const wave = arc[j] * 1.31 - travel;
      const f = wave - floor(wave);
      const intensity = pulse * min(f * 6, 1) * max(0, 1 - abs(f - 0.39) * 4.1) ** 2;
      pixels[at] += intensity * 145;
      pixels[at + 1] += intensity * 55;
      pixels[at + 2] += intensity * 48;
    }
    // Spherical cap with a clipped base at the duct opening. Use the
    // projected depth of the front surface so that tissue can occlude it.
    const wet = clip(rate / capacity);
    const radius = (0.051 + 0.079 * wet + 0.034 * amount) * (0.978 + 0.022 * cos(6.283 * travel));
    const { width: w, height: h, k, up, forward } = cam;
    const ground = 0.21;
    const [cx, cy, cz] = cam.project([0.47, 1.241 - ground * radius, 0.375]);
    const size = radius * k;
    const l = max(0, Math.ceil(cx - size)),
      r = min(w - 1, floor(cx + size)),
      b = min(h - 1, floor(cy + size));
    for (let y = max(0, Math.ceil(cy - size)); y <= b; y++) {
      const ny = (cy - y) / size;
      for (let x = l; x <= r; x++) {
        const nx = (x - cx) / size,
          r2 = nx * nx + ny * ny;
        if (r2 >= 1) continue;
        const nz = sqrt(1 - r2),
          vertical = up[1] * ny + forward[1] * nz;
        const index = y * w + x;
        if (vertical < ground || depth[index] > cz + radius * nz) continue;
        const fade = clip((vertical - ground) * size + 0.5) * clip((1 - r2) * size);
        // Schlick approximation for a water-air interface (index ~1.33).
        const fresnel = 0.02 + 0.98 * (1 - nz) ** 5;
        const spot = exp(-64 * ((nx + 0.39) ** 2 + 1.64 * (ny - 0.612) ** 2));
        const band = exp(-340 * (ny - 0.825 + nx * nx * 0.52) ** 2) * clip(1.2 - abs(nx * 1.7));
        const soft = exp(-28 * ((nx - 0.57) ** 2 + (ny - 0.44) ** 2));
        const caustic = exp(-26 * (ny - 0.04 + 0.3 * nx ** 2) ** 2) * max(0, nx + 0.15);
        const bright = min(1, 1.28 * spot + 0.7 * band + 0.52 * soft + fresnel + 0.53 * caustic);
        const fx = Math.round(cx - size * 0.56 * nx),
          fy = Math.round(cy + size * (0.47 + 0.36 * ny));
        const sample = 4 * (fy * w + fx);
        const mix = fx >= 0 && fx < w && fy >= 0 && fy < h && rgba[sample + 3] === 255 ? 0.38 : 0;
        const light = clip(ny * 0.55 + 0.36 + nx * 0.15);
        const n = 4 * index;
        for (let q = 0; q < 3; q++) {
          const water = q === 0 ? 18 + light * 57 : q === 1 ? 123 + light * 81 : 154 + light * 99;
          const body = (1 - mix) * water + (mix ? mix * rgba[sample + q] : 0);
          pixels[n + q] = fade * ((1 - bright) * body + bright * 255) + (1 - fade) * rgba[n + q];
        }
        pixels[n + 3] = max(rgba[n + 3], fade * 255);
      }
    }
  }

  const LIGHT = { yaw: -0.57, pitch: 0.74, detail: 0, layer: 0, zoom: 0.78 };
  const cache = [null, null],
    shadows = [];
  function plate(view, width, height, fast = false) {
    const mesh = (cache[+fast] ??= Array.from(S.Skin.buildEccrineBlock(fast).values(), (p) => p.geometry));
    const cam = camera(width, height, view);
    const sun = camera(720, 720, LIGHT);
    if (!fast && !shadows[view.layer])
      shadows[view.layer] = { cam: sun, depth: raster(mesh, sun, view.layer, true).depth };
    const g = raster(mesh, cam, view.layer);
    const surface = shade(mesh, cam, shadows[view.layer] || { cam: sun }, g, fast);
    return { ...surface, cam, depth: g.depth, face: g.face, layer: view.layer };
  }
  S.Eccrine = { plate, initial, targets, parts, animate };
})(globalThis.HWMStudio);
