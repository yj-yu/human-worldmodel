/* Grass near the lens. Recover the beds from the same triangle surfaces
 * used by the scene. The camera changes the range, never the plant sites. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M } = H;
  const cell = 0.56,
    radius = 21;
  // Walk horizontal slices of the triangle in grid units. Half-open
  // intervals let neighbouring triangles share a diagonal without a gap.
  function raster(v, a, b, c, write) {
    if (v[a + 2] > v[b + 2]) [a, b] = [b, a];
    if (v[b + 2] > v[c + 2]) [b, c] = [c, b];
    if (v[a + 2] > v[b + 2]) [a, b] = [b, a];
    const lo = v[a + 2] / cell,
      mid = v[b + 2] / cell,
      hi = v[c + 2] / cell;
    const x = v[a] / cell,
      y = v[b] / cell,
      z = v[c] / cell;
    for (let j = Math.ceil(lo); j < hi; j++) {
      const left = x + ((z - x) * (j - lo)) / (hi - lo);
      const right = j < mid ? x + ((y - x) * (j - lo)) / (mid - lo) : y + ((z - y) * (j - mid)) / (hi - mid);
      write(j, Math.ceil(Math.min(left, right)), Math.ceil(Math.max(left, right)));
    }
  }
  function field(g, mesh) {
    const { vertices: v, indices: s } = mesh;
    const faces = [],
      zones = [null];
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (let k = 0; k < s.length; k += 3) {
      const a = s[k] * 12;
      if (v[a + 9] !== M.grass) continue;
      const y = v[a + 1],
        b = s[k + 1] * 12,
        c = s[k + 2] * 12;
      if (y !== v[b + 1] || y !== v[c + 1] || Math.abs(y - g.ground) > 0.31) continue;
      let zone = zones.findIndex(
        (q) => q && q.y === y && q.r === v[a + 6] && q.g === v[a + 7] && q.b === v[a + 8],
      );
      if (zone < 0) zone = zones.push({ y, r: v[a + 6], g: v[a + 7], b: v[a + 8] }) - 1;
      faces.push({ a, b, c, zone });
      left = Math.min(left, v[a], v[b], v[c]);
      right = Math.max(right, v[a], v[b], v[c]);
      top = Math.min(top, v[a + 2], v[b + 2], v[c + 2]);
      bottom = Math.max(bottom, v[a + 2], v[b + 2], v[c + 2]);
    }
    if (!faces.length) return null;
    const x0 = Math.floor(left / cell) - 2,
      z0 = Math.floor(top / cell) - 2;
    const w = Math.ceil(right / cell) - x0 + 3,
      h = Math.ceil(bottom / cell) - z0 + 3;
    const id = (i, j) => (j - z0) * w + i - x0;
    const map = new Uint8Array(w * h);
    faces.sort((a, b) => zones[a.zone].y - zones[b.zone].y);
    for (const { a, b, c, zone } of faces)
      raster(v, a, b, c, (j, i, end) => map.fill(zone, id(i, j), id(end, j)));
    // Exclude paving, structural slabs, water and planting containers.
    // Upper walks leave the garden floor beneath them intact.
    for (let k = 0; k < s.length; k += 3) {
      const a = s[k] * 12,
        m = v[a + 9];
      if (m === M.grass || m === M.leaf || m === M.bark) continue;
      const b = s[k + 1] * 12,
        c = s[k + 2] * 12;
      const y = Math.min(v[a + 1], v[b + 1], v[c + 1]);
      const high = Math.max(v[a + 1], v[b + 1], v[c + 1]);
      if (y > g.ground + 0.61 || high < g.ground - 0.33) continue;
      if (
        Math.max(v[a], v[b], v[c]) < left ||
        Math.min(v[a], v[b], v[c]) > right ||
        Math.max(v[a + 2], v[b + 2], v[c + 2]) < top ||
        Math.min(v[a + 2], v[b + 2], v[c + 2]) > bottom
      )
        continue;
      raster(v, a, b, c, (j, start, end) => {
        if (j < z0 || j >= z0 + h) return;
        for (let i = Math.max(x0, start); i < Math.min(x0 + w, end); i++) {
          const at = id(i, j),
            q = zones[map[at]];
          if (q && high > q.y - 0.006 && y < q.y + 0.246) map[at] = 0;
        }
      });
    }
    function bed(i, j) {
      if (i <= x0 || j <= z0 || i >= x0 + w - 1 || j >= z0 + h - 1) return null;
      const k = id(i, j),
        z = map[k];
      if (!z || !map[k - w] || !map[k + w] || !map[k - 1] || !map[k + 1]) return null;
      return zones[z];
    }
    return { bed, x0, z0, w, h };
  }

  // Vary the lean and tip colour within a tuft. Bases are slightly
  // buried. Quarter turns keep the square packing from opening cracks.
  function tuft() {
    const m = H.writer(),
      rnd = H.random(7491);
    for (let iz = 0; iz < 5; iz++)
      for (let ix = 0; ix < 5; ix++) {
        const x = cell * ((ix + rnd()) * 0.2 - 0.5),
          z = cell * ((iz + rnd()) * 0.2 - 0.5);
        const seed = H.tau * rnd(),
          height = 0.032 + 0.035 * rnd();
        for (let j = 0; j < 5; j++) {
          const a = seed + j * 2.411 + 0.56 * rnd(),
            s = Math.sin(a),
            c = Math.cos(a);
          const w = 0.0036 + 0.0048 * rnd(),
            h = height * (0.63 + 0.43 * rnd());
          const q = 0.042 * rnd(),
            r = h * (0.14 + 0.77 * rnd());
          const px = x + c * q,
            pz = z + s * q;
          const n = H.unit([-0.44 * c, 0.78, -0.44 * s]);
          const gain = 0.86 + 0.32 * rnd(),
            dry = rnd() > 0.94;
          const color = H.rgb(dry ? 0xffc782 : 0xeaffdf, gain);
          const i = m.vertex([px + s * w, -0.007, pz - c * w], n, color, M.grassBlade, -1, 0);
          m.vertex([px - s * w, -0.007, pz + c * w], n, color, M.grassBlade, 1, 0);
          m.vertex([px + r * c, h, pz + r * s], n, color, M.grassBlade, 0, 1);
          m.tri(i, i + 1, i + 2);
        }
      }
    return m.finish();
  }
  function clearings(g, { vertices: v, indices: s }) {
    const zones = [];
    for (let k = 0; k < s.length; k += 3) {
      const a = s[k] * 12;
      if (v[a + 9] !== M.fabric || v[a + 4] < 0.85) continue;
      const b = s[k + 1] * 12,
        c = s[k + 2] * 12;
      const x = (v[a] + v[b] + v[c]) / 3,
        z = (v[a + 2] + v[b + 2] + v[c + 2]) / 3;
      if (Math.abs(v[a + 1] - g.ground) < 0.1) zones.push([x, z]);
    }
    return zones;
  }
  function create(g, mesh, upload) {
    const grid = field(g, mesh);
    if (!grid) return null;
    let buffer = null;
    const reach = Math.ceil(radius / cell);
    const matrix = new Float32Array((reach * 2 + 1) ** 2 * 7);
    function scan({ eye, vp }, cover = []) {
      let count = 0;
      if (Math.abs(eye[1] - g.ground) > radius + 0.32) return 0;
      const u = Math.round(eye[0] / cell),
        v = Math.round(eye[2] / cell);
      const min = Math.max(grid.x0, u - reach),
        max = Math.min(grid.x0 + grid.w - 1, u + reach);
      const low = Math.max(grid.z0, v - reach),
        high = Math.min(grid.z0 + grid.h - 1, v + reach);
      const norm = (i) => 0.49 * Math.hypot(vp[i], vp[i + 4], vp[i + 8]);
      const a = norm(0) + norm(3),
        b = norm(1) + norm(3),
        c = norm(2) + norm(3);
      for (let j = low; j <= high; j++)
        for (let i = min; i <= max; i++) {
          const q = grid.bed(i, j);
          if (!q) continue;
          const x = i * cell,
            z = j * cell,
            y = q.y;
          if ((eye[0] - x) ** 2 + (eye[2] - z) ** 2 + (eye[1] - y) ** 2 > radius ** 2) continue;
          const w = x * vp[3] + y * vp[7] + z * vp[11] + vp[15];
          if (
            Math.abs(x * vp[0] + y * vp[4] + z * vp[8] + vp[12]) > w + a ||
            Math.abs(x * vp[1] + y * vp[5] + z * vp[9] + vp[13]) > w + b ||
            Math.abs(x * vp[2] + y * vp[6] + z * vp[10] + vp[14]) > w + c
          )
            continue;
          if (cover.length && cover.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 4.28)) continue;
          const hash = (Math.imul(i, 7127117) ^ Math.imul(j, 29368813)) >>> 0;
          const scale = 0.84 + (0.24 * ((hash >>> 5) & 255)) / 255;
          matrix[count++] = x;
          matrix[count++] = y;
          matrix[count++] = z;
          matrix[count++] = Math.PI * 0.5 * ((hash >>> 5) & 3);
          matrix[count++] = scale * q.r;
          matrix[count++] = scale * q.g;
          matrix[count++] = scale * q.b;
        }
      return count;
    }
    function draw(u, view, cover) {
      const n = scan(view, cover);
      if (!n) return;
      if (!buffer) buffer = upload(tuft(), 8);
      buffer.place(matrix.subarray(0, n));
      buffer.draw(u);
    }
    return { draw, grid };
  }

  // A repeatable 2.56 m patch below the upright grass. Trace several
  // curved leaves from each crown, from a dark root to a sunlit tip.
  // Wrap each dab so the texture also tiles under mip filtering.
  const size = 512;
  function thatch() {
    const rnd = H.random(290374);
    const data = new Uint8Array(size * size * 4);
    const mask = size - 1;
    for (let i = 0; i < data.length; i += 4) {
      const c = 44 + 46 * rnd();
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = 0.83 * c;
      data[i + 3] = 255;
    }
    for (let j = 0; j < 9800; j++) {
      const x = size * rnd(),
        z = size * rnd(),
        seed = H.tau * rnd();
      const tone = 0.79 + 0.39 * rnd();
      const push = Math.sin(x * 0.095 + 2.25 * Math.cos(z * 0.068));
      for (let k = 0; k < 7; k++) {
        const angle = seed + k * 2.41 + 0.71 * rnd(),
          dx = Math.cos(angle),
          dz = Math.sin(angle);
        const dry = rnd() < 0.054;
        const length = 4 + Math.floor(11 * rnd());
        const curl = (rnd() - 0.5) * 0.67;
        const gain = tone * (0.64 + 0.68 * rnd());
        const red = dry ? 1.35 : 0.73 + 0.41 * rnd(),
          blue = dry ? 0.62 : 0.81 + 0.28 * rnd();
        for (let t = 0; t < length; t++) {
          const a = t / length;
          const u = x + t * (dx + push * 0.64 - a * dz * curl);
          const v = z + t * (dz + a * dx * curl);
          const value = gain * (88 + 100 * a);
          const at = 4 * ((Math.floor(v) & mask) * size + (Math.floor(u) & mask));
          data[at] = Math.min(255, value * red);
          data[at + 1] = Math.min(255, value);
          data[at + 2] = Math.min(255, value * blue);
        }
      }
    }
    return data;
  }
  S.HanMeadow = Object.freeze({ cell, radius, create, field, tuft, clearings, thatch, size });
})(globalThis.HWMStudio);
