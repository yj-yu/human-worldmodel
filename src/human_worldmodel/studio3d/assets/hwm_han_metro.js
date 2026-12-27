/* Complement the local OSM scene with selected distant outlines from
 * Overture. The same compressed positions are used for either park.
 * No tile requests, external decoder, or geolocation are used at runtime. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { clamp } = S.HanParks;
  const sites = new WeakMap();
  // Single-state byte rANS. The generator and the format description
  // live next to build_han_blocks.py. Both islands share the same data.
  const unpacked = new WeakMap();
  function unpack(layer, stride) {
    if (unpacked.has(layer)) return unpacked.get(layer);
    const { count, stream, encoding } = layer;
    const invalid = () => {
      throw new Error('Invalid Han scenery table');
    };
    if (encoding !== 'rans12' || !Number.isInteger(count) || count < 1 || count > 1000000) invalid();
    if (stride === 1 && count !== layer.width * layer.height) invalid();
    const bytes = atob(stream);
    if (bytes.length < 4 + stride * 512) invalid();
    let cursor = 0;
    function word() {
      const start = cursor;
      cursor += 2;
      return bytes.charCodeAt(start) + (bytes.charCodeAt(start + 1) << 8);
    }
    const low = 1 << 23;
    let state = word() + word() * 65536;
    if (state < low || state >= low * 256) invalid();
    const value = new Uint8Array(stride * 4096);
    const length = new Uint16Array(stride * 256),
      start = new Uint16Array(stride * 256);
    for (let col = 0; col < stride; col++) {
      let k = 0;
      for (let i = 0; i < 256; i++) {
        const n = word(),
          j = col * 256 + i;
        if (k + n > 4096) invalid();
        start[j] = k;
        length[j] = n;
        if (n) value.fill(i, col * 4096 + k, col * 4096 + k + n);
        k += n;
      }
      if (k !== 4096) invalid();
    }
    const data = new Uint8Array(count * stride);
    for (let i = 0; i < data.length; i++) {
      const col = i % stride;
      const code = state & 4095;
      const symbol = value[col * 4096 + code];
      const j = col * 256 + symbol;
      data[i] = symbol;
      state = length[j] * (state >>> 12) + code - start[j];
      while (state < low) {
        if (cursor >= bytes.length) invalid();
        state = state * 256 + bytes.charCodeAt(cursor++);
      }
    }
    if (state !== low || cursor !== bytes.length) invalid();
    if (stride === 8) {
      // Unwrap sorted southings, including the second site's visibility bit.
      let v = 0;
      for (let k = 2; k < data.length; k += 8) {
        v = (v + data[k] + (data[k + 1] << 8)) & 65535;
        data[k] = v;
        data[k + 1] = v >>> 8;
      }
    }
    unpacked.set(layer, data);
    return data;
  }
  // Preserve the published rect8 export on devices without WebGL too.
  function exportBlocks() {
    const data = unpack(S.HanBlocks, 8);
    let binary = '';
    for (let i = 0; i < data.length; i += 16384)
      binary += String.fromCharCode(...data.subarray(i, i + 16384));
    const { origin, units, credit, licence, release, format } = S.HanBlocks;
    return { origin, units, credit, licence, release, format, records: btoa(binary) };
  }

  // North-west corner of a WorldCover block grid, or of the DEM's grid
  // nodes. Keep angular scales separate for latitude and longitude.
  function coordinates(g, layer) {
    const { origin, units } = g.data;
    return [
      (origin[1] - layer.west) / layer.step,
      (layer.north - origin[0]) / layer.step,
      1 / (units[0] * layer.step),
      1 / (units[1] * layer.step),
    ];
  }
  function cover(g) {
    const data = S.HanCover,
      { width: w, height: h } = data;
    const [x, z, u, v] = coordinates(g, data);
    const packed = unpack(data, 1),
      pixels = new Uint8Array(4 * w * h);
    for (let k = 0; k < packed.length; k++) {
      const q = packed[k];
      pixels[k * 4] = (q >> 4) * 17;
      pixels[k * 4 + 1] = (q & 15) * 17;
      pixels[k * 4 + 3] = 255;
    }
    return { pixels, width: w, height: h, crop: [x / w, z / h, u / w, v / h] };
  }
  function surface(g) {
    if (sites.has(g)) return sites.get(g);
    const data = S.HanRelief,
      grid = atob(data.grid),
      { width: w, height: h } = data;
    const [ox, oz, dx, dz] = coordinates(g, data);
    const points = [];
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = (i - ox) / dx,
          z = (j - oz) / dz;
        const r = Math.max(Math.abs(x) / 2200, Math.abs(z) / 1730);
        const height = grid.charCodeAt(j * w + i) * data.unit;
        // The DSM includes roofs. Attenuate smaller returns above the river.
        const t = clamp((r - 1.06) / 0.44);
        const far = clamp((Math.hypot(x, z) - 5730) / 2380);
        const relief = Math.max(0, height - 39) * (1 - far) + height * far;
        const y = -4 + t * t * (3 - 2 * t) * (relief + far * 4);
        points.push([x, y, z]);
      }
    // Interpolate on the exact pair of triangles emitted by HanCity.relief.
    function sample(x, z) {
      const a = clamp(ox + x * dx, 0, w - 1.001),
        b = clamp(oz + z * dz, 0, h - 1.001);
      const i = Math.floor(a),
        j = Math.floor(b),
        k = j * w + i;
      const u = a - i,
        v = b - j;
      const y0 = points[k][1],
        y1 = points[k + w + 1][1];
      return u > v
        ? y0 * (1 - u) + points[k + 1][1] * (u - v) + y1 * v
        : y0 * (1 - v) + points[k + w][1] * (v - u) + y1 * u;
    }
    const record = { points, w, h, sample };
    sites.set(g, record);
    return record;
  }
  function dimensions(w, d, x, z) {
    // Render-only fallback for unreported heights. The source value
    // remains zero in the downloadable database.
    const r = (((Math.imul(x, 7321039) ^ Math.imul(z, 427419)) >>> 0) % 4141) / 4141;
    const a = w * d;
    const group = a < 80 ? 0 : a < 150 ? 1 : a < 275 ? 2 : a < 450 ? 3 : a < 730 ? 4 : 5;
    const levels = [1, 2, 3, 4, 5, 4][group] + Math.floor([3, 4, 6, 9, 12, 13][group] * r);
    return 3 * levels;
  }
  const instances = new WeakMap();
  function placements(g) {
    if (instances.has(g)) return instances.get(g);
    const { units, origin } = S.HanBlocks;
    const {
      units: [east, south],
      origin: [lat, lon],
    } = g.data;
    const sample = surface(g).sample,
      raw = unpack(S.HanBlocks, 8);
    const values = new Float32Array((raw.length / 8) * 7);
    let n = 0;
    const flag = g.nodeul ? 1 : 3;
    for (let k = 0; k < raw.length; k += 8) {
      if (!(raw[k + flag] & 128)) continue;
      const u = raw[k] + ((raw[k + 1] & 127) << 8) - 16384;
      const v = raw[k + 2] + ((raw[k + 3] & 127) << 8) - 16384;
      const x = (origin[1] - lon + u / units[0]) * east;
      const z = (lat - origin[0] + v / units[1]) * south;
      const w = raw[k + 4],
        d = raw[k + 5] & 127;
      const yaw = ((raw[k + 6] & 127) * Math.PI) / 128;
      const height = raw[k + 7] || dimensions(w, d, u, v);
      const ground = Math.max(4.58 + (g.nodeul ? S.HanNaru?.lift(x, z) || 0 : 0), sample(x, z));
      const base = ground > 5 ? Math.min(24, 0.35 * w) : 0;
      values[n++] = x;
      values[n++] = ground - base - 0.26;
      values[n++] = z;
      values[n++] = yaw;
      values[n++] = w;
      values[n++] = height + base;
      values[n++] = d;
    }
    const result = values.subarray(0, n);
    instances.set(g, result);
    return result;
  }
  // Seeded street planting and remote groves. WorldCover is aggregated and
  // supplies canopy density only. It never changes a route or a park's level.
  function greenery(g, clear, plant) {
    const { data } = g,
      c = S.HanCover,
      raw = unpack(c, 1);
    const [ox, oz, sx, sz] = coordinates(g, c);
    const sample = surface(g).sample;
    const r = H.random(g.nodeul ? 42681 : 3169);
    const { inside, pairs } = S.HanParks;
    const land = [...data.banks.map((q) => pairs(q)), ...S.HanHorizon.land(g).far].map((pts) => ({
      pts,
      b: H.bounds(pts),
    }));
    function onLand(x, z) {
      for (const { pts, b } of land) {
        if (x > b[0] && x < b[2] && z > b[1] && z < b[3] && inside([x, z], pts)) return true;
      }
      return false;
    }
    const occupied = new Set();
    function add(x, z, h, grove) {
      const k = Math.floor(x / 5) * 4096 + Math.floor(z / 5);
      if (occupied.has(k) || !onLand(x, z) || !clear([x, z])) return;
      occupied.add(k);
      plant(x, Math.max(4.58, sample(x, z)), z, h, grove);
    }
    for (const [id, w, ...coords] of data.roads) {
      if (w <= 0 || (w < 7 && id % 4 === 0)) continue;
      const pts = pairs(coords, 1).map((p) => H.at(p, 0));
      const height = 6 + r() * 5,
        step = 8.76 + r() * 4.74;
      for (const side of [-1, 1]) {
        const path = H.ribbon(pts, 0, (w * 0.5 + 3.2 + r() * 0.74) * side).map((q) => q[0]);
        H.along(
          path,
          step,
          ([x, , z]) => {
            const v = raw[Math.floor(oz + z * sz) * c.width + Math.floor(ox + x * sx)];
            const density = (v >> 4) / 15;
            if (r() < (w >= 8 ? 0.72 : 0.375) + density * 0.45)
              add(x, z, height * (0.81 + 0.38 * r()), false);
          },
          4.16,
        );
      }
    }
    const radius = 6440;
    for (let i = 0; i < raw.length; i++) {
      const tree = raw[i] >> 4;
      if (tree < 3) continue;
      const u = i % c.width,
        v = Math.floor(i / c.width);
      const x = (u + 0.5 - ox) / sx,
        z = (v + 0.5 - oz) / sz;
      const d = Math.hypot(x, z);
      if (d > radius || d < 566) continue;
      const amount = (d < 2650 ? 26 : 5) * (tree / 15) ** 1.24;
      const count = Math.floor(amount + r());
      for (let j = 0; j < count; j++) {
        add(x + (r() - 0.5) / sx, z + (r() - 0.5) / sz, 7 + r() * 10.5, true);
      }
    }
  }

  // Keep one indexed unit shell for all envelopes. Clip conservative
  // spheres to the active frustum before submitting a single instance batch.
  // The light and reflected views have their own frusta.
  function scene(g, upload) {
    const m = H.writer();
    m.box([0, 0, 0], 1, 1, 1, 0xffffff, H.M.city);
    return batch(placements(g), upload(m.finish(), 3), false);
  }
  function trees(records, upload) {
    const m = H.writer();
    S.HanGreen.card(m, [0, 0, 0], 1, 1, -7, 0xffffff, 0);
    return batch(new Float32Array(records), upload(m.finish(), 4), true);
  }
  // Both shapes stand on their local origin. The last attribute is a
  // packed colour on a billboard and its depth is zero.
  function batch(blocks, shape, leaf) {
    const visible = new Float32Array(blocks.length);
    const radius = new Float32Array(blocks.length / 7);
    for (let k = 0; k < blocks.length; k += 7) {
      radius[k / 7] = 0.5 * Math.hypot(blocks[k + 4], blocks[k + 5], leaf ? 0 : blocks[k + 6]);
    }
    function draw(u, vp, cutoff = 0) {
      const norm = (i) => Math.hypot(vp[i], vp[i + 4], vp[i + 8]);
      const fw = norm(3),
        fx = norm(0) + fw,
        fy = norm(1) + fw,
        fz = norm(2) + fw;
      let n = 0;
      for (let k = 0; k < blocks.length; k += 7) {
        const x = blocks[k],
          y = blocks[k + 1] + 0.5 * blocks[k + 5],
          z = blocks[k + 2];
        const r = radius[k / 7],
          w = x * vp[3] + y * vp[7] + z * vp[11] + vp[15];
        if (w < -r * fw || r < cutoff * w) continue;
        if (Math.abs(x * vp[0] + y * vp[4] + z * vp[8] + vp[12]) > w + fx * r) continue;
        if (Math.abs(x * vp[1] + y * vp[5] + z * vp[9] + vp[13]) > w + fy * r) continue;
        if (Math.abs(x * vp[2] + y * vp[6] + z * vp[10] + vp[14]) > w + fz * r) continue;
        for (let j = 0; j < 7; j++) visible[n++] = blocks[k + j];
      }
      if (n) {
        shape.place(visible.subarray(0, n));
        shape.draw(u);
      }
      return n / 7;
    }
    return { draw, count: blocks.length / 7 };
  }
  S.HanMetro = Object.freeze({ exportBlocks, cover, surface, placements, scene, trees, greenery });
})(globalThis.HWMStudio);
