/* Line of sight through the whole-body triangle buffers. All coordinates
 * are reference metres, including signed camera depth (toward the viewer).
 * A hit is a surface crossing, never an inferred tissue thickness. */
(function (S) {
  'use strict';
  const B = S.Body,
    EPS = 1e-7;
  function onRay(frame, x, y, z = 0) {
    const { width, height, scale, m } = frame;
    const a = (x - width / 2) / scale - frame.x,
      b = (height / 2 - y) / scale - frame.y;
    return [a * m[0] + b * m[1] + z * m[2], 0.86 + b * m[4] + z * m[5], a * m[6] + b * m[7] + z * m[8]];
  }
  // Keep the scene graph's stable triangle IDs. Refit only at phase or
  // volume changes. Orbit and scoping reuse all the spatial bounds.
  function makeRow(layer, layerId, byId, lookup) {
    const index = layer.indices;
    const xyz = new Float32Array(layer.count * 3),
      runs = [];
    const cap = 96 * 3;
    let blocks = 0;
    for (let start = 0; start < index.length; ) {
      const id = layer.vertices[index[start] * 12 + 10] & 4095;
      let end = start + 3;
      while (end < index.length && (layer.vertices[index[end] * 12 + 10] & 4095) === id) end += 3;
      const run = { id, part: byId[id], first: blocks, start, end, index, xyz, box: new Float32Array(6) };
      blocks += Math.ceil((end - start) / cap);
      runs.push(run);
      lookup.set(run.part.key, run);
      start = end;
    }
    const boxes = new Float32Array(blocks * 6);
    let stamp = null,
      vertices = layer.vertices;
    function refit(chest, pump, volume) {
      const tract = layer.tract;
      const tag = [chest.t, layerId === 6 ? pump : 0, tract ? volume : 0].join('/');
      if (stamp === tag) return;
      const v = tract ? tract.project(volume, false).vertices : layer.vertices;
      vertices = v;
      const offsets = layer.vent.offsets;
      const tmp = new Float64Array(5);
      for (let j = 0, i = 0; j < v.length; j += 12, i += 3) {
        const k = i * 2;
        let x = Math.fround(v[j] + offsets[k] + chest.t * offsets[k + 3]);
        let y = Math.fround(v[j + 1] + offsets[k + 1] + chest.t * offsets[k + 4]);
        let z = Math.fround(v[j + 2] + offsets[k + 2] + chest.t * offsets[k + 5]);
        if (v[j + 10] >> 12 === 7 && pump) {
          B.pose(x, y, z, 7, pump, 0, tmp);
          x = tmp[0];
          y = tmp[1];
          z = tmp[2];
        }
        xyz[i] = x;
        xyz[i + 1] = y;
        xyz[i + 2] = z;
      }
      for (const { first, start, end, box } of runs) {
        box.fill(Infinity, 0, 3);
        box.fill(-Infinity, 3);
        for (let p = start, k = 6 * first; p < end; p += cap, k += 6) {
          const last = Math.min(p + cap, end);
          let left = Infinity,
            down = Infinity,
            back = Infinity,
            right = -Infinity,
            up = -Infinity,
            front = -Infinity;
          for (let j = p; j < last; j++) {
            const a = 3 * index[j],
              x = xyz[a],
              y = xyz[a + 1],
              z = xyz[a + 2];
            if (x < left) left = x;
            if (y < down) down = y;
            if (z < back) back = z;
            if (x > right) right = x;
            if (y > up) up = y;
            if (z > front) front = z;
          }
          boxes[k] = left;
          boxes[k + 1] = down;
          boxes[k + 2] = back;
          boxes[k + 3] = right;
          boxes[k + 4] = up;
          boxes[k + 5] = front;
          for (let i = 0; i < 3; i++) {
            box[i] = Math.min(box[i], boxes[k + i]);
            box[3 + i] = Math.max(box[3 + i], boxes[k + i + 3]);
          }
        }
      }
      stamp = tag;
    }
    // Re-evaluate one part without mutating the pooled live/paired layer.
    // The urinary buffer is appended to the organ layer. Its offset is in bytes.
    function alternative(run, chest, pump, volume) {
      const { start, end } = run;
      let first = Infinity,
        last = 0;
      for (let i = start; i < end; i++) {
        first = Math.min(first, index[i]);
        last = Math.max(last, index[i]);
      }
      const tract = run.part.group === 'urinary' || run.part.group === 'kidney' ? layer.tract : null;
      const v = tract ? tract.vertices(volume) : layer.vertices;
      const offset = tract ? tract.offset / Float32Array.BYTES_PER_ELEMENT : 0;
      const positions = new Float32Array(3 * (last - first + 1));
      const offsets = layer.vent.offsets;
      const delta = new Float32Array(last - first + 1);
      const tmp = new Float64Array(5);
      for (let i = first; i <= last; i++) {
        const j = i * 12 - offset,
          k = i * 6,
          t = 3 * (i - first);
        if ((v[j + 10] & 4095) !== run.id) continue;
        let x = Math.fround(v[j] + offsets[k] + chest.t * offsets[k + 3]);
        let y = Math.fround(v[j + 1] + offsets[k + 1] + chest.t * offsets[k + 4]);
        let z = Math.fround(v[j + 2] + offsets[k + 2] + chest.t * offsets[k + 5]);
        if (v[j + 10] >> 12 === 7 && pump) {
          B.pose(x, y, z, 7, pump, 0, tmp);
          x = tmp[0];
          y = tmp[1];
          z = tmp[2];
        }
        positions[t] = x;
        positions[t + 1] = y;
        positions[t + 2] = z;
        delta[i - first] = Math.hypot(
          positions[t] - xyz[3 * i],
          positions[t + 1] - xyz[3 * i + 1],
          positions[t + 2] - xyz[3 * i + 2],
        );
      }
      let shift = 0;
      for (let i = start; i < end; i++) shift = Math.max(shift, delta[index[i] - first]);
      return { positions, indices: index.subarray(start, end), first, shift };
    }
    return {
      alternative,
      refit,
      runs,
      boxes,
      cap,
      indices: index,
      ventOffsets: layer.vent.offsets,
      get vertices() {
        return vertices;
      },
    };
  }
  function overlaps(bounds, k, origin, dir) {
    let a = -Infinity,
      b = Infinity;
    for (let i = 0; i < 3; i++) {
      const d = dir[i],
        x = bounds[k + i] - origin[i] - EPS,
        y = bounds[k + i + 3] - origin[i] + EPS;
      if (Math.abs(d) < 1e-13) {
        if (x > 0 || y < 0) return false;
      } else {
        a = Math.max(a, (d > 0 ? x : y) / d);
        b = Math.min(b, (d > 0 ? y : x) / d);
        if (a > b) return false;
      }
    }
    return true;
  }
  function crossings(row, origin, dir, hits, only) {
    const [ox, oy, oz] = origin,
      [dx, dy, dz] = dir;
    for (const { part, box, first, start, end, index, xyz: q } of row.runs) {
      if ((only && part.key !== only) || !overlaps(box, 0, origin, dir)) continue;
      for (let j = start, k = first * 6; j < end; j += row.cap, k += 6) {
        if (!overlaps(row.boxes, k, origin, dir)) continue;
        const last = Math.min(j + row.cap, end);
        for (let i = j; i < last; i += 3) {
          const a = index[i] * 3,
            b = index[i + 1] * 3,
            c = index[i + 2] * 3;
          const x = q[a],
            y = q[a + 1],
            z = q[a + 2];
          const bx = q[b] - x,
            by = q[b + 1] - y,
            bz = q[b + 2] - z;
          const cx = q[c] - x,
            cy = q[c + 1] - y,
            cz = q[c + 2] - z;
          const px = dy * cz - dz * cy,
            py = dz * cx - dx * cz,
            pz = dx * cy - dy * cx;
          const det = bx * px + by * py + bz * pz;
          if (Math.abs(det) < 1e-16) continue;
          const hx = ox - x,
            hy = oy - y,
            hz = oz - z;
          const u = (hx * px + hy * py + hz * pz) / det;
          if (u < -EPS || u > 1 + EPS) continue;
          const vx = hy * bz - hz * by,
            vy = hz * bx - hx * bz,
            vz = hx * by - hy * bx;
          const v = (dx * vx + dy * vy + dz * vz) / det;
          if (v < -EPS || u + v > 1 + EPS) continue;
          const depth = (cx * vx + cy * vy + cz * vz) / det;
          hits.push({ part, depth, face: i, u, v });
        }
      }
    }
  }
  function build() {
    const { layers, byId } = B.anatomy();
    const draw = S.Thorax.layers(S.BodyTract.layers(S.BodyDigestive.layers(layers)));
    const lookup = new Map();
    const rows = draw.map((layer, i) => makeRow(layer, i, byId, lookup));
    let live = false;
    function set(beat, breath, tidal, volume) {
      const c = tidal > 0 ? S.Thorax.frame(breath, tidal) : S.Thorax.expansion(0);
      for (const row of rows) row.refit(c, B.wave(beat), volume);
      live = true;
    }
    function point({ key, face, u, v }) {
      const run = lookup.get(key);
      if (
        !run ||
        !Number.isInteger(face) ||
        face % 3 ||
        face < run.start ||
        face >= run.end ||
        !Number.isFinite(u + v)
      )
        return null;
      const { index, xyz } = run;
      const a = index[face] * 3,
        b = index[face + 1] * 3,
        c = index[face + 2] * 3;
      return [0, 1, 2].map((i) => xyz[a + i] * (1 - u - v) + xyz[b + i] * u + xyz[c + i] * v);
    }
    function through(frame, target, only = null) {
      const dir = [frame.m[2], frame.m[5], frame.m[8]];
      const [x, y] = frame.project(target);
      const origin = onRay(frame, x, y);
      const list = [];
      if (!live) return [];
      for (const row of rows) crossings(row, origin, dir, list, only);
      list.sort((a, b) => b.depth - a.depth || a.part.id - b.part.id || a.face - b.face);
      const unique = new Map();
      for (const hit of list) {
        const { part, depth, face, u, v } = hit;
        let seen = unique.get(part.id);
        if (!seen) {
          const anchor = { key: part.key, face, u, v };
          seen = {
            part,
            depth,
            anchor,
            point: point(anchor),
            distances: [],
            mm: 1000 * (list[0].depth - depth),
          };
          unique.set(part.id, seen);
        }
        const a = seen.distances;
        // An edge shared by two triangles yields a single contact.
        if (!a.length || Math.abs(a[a.length - 1] - depth) > EPS) a.push(depth);
      }
      return [...unique.values()];
    }
    function aim(frame, key) {
      const run = lookup.get(key);
      if (!run || !live) return null;
      const { box, index, xyz } = run;
      const center = [0, 1, 2].map((i) => (box[i] + box[i + 3]) / 2);
      let hit = through(frame, center, key)[0];
      if (hit) return center;
      // The centre of a curved rib or thin vessel can lie outside it.
      // Choose an actual face near the middle with appreciable projected area.
      const { m } = frame;
      const limit = Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) * 0.13;
      let best = 0,
        at = null;
      for (let face = run.start; face < run.end; face += 3) {
        const a = 3 * index[face],
          b = 3 * index[face + 1],
          c = 3 * index[face + 2];
        const x = xyz[a],
          y = xyz[a + 1],
          z = xyz[a + 2];
        const bx = xyz[b] - x,
          by = xyz[b + 1] - y,
          bz = xyz[b + 2] - z;
        const cx = xyz[c] - x,
          cy = xyz[c + 1] - y,
          cz = xyz[c + 2] - z;
        const area = Math.abs(
          (by * cz - bz * cy) * m[2] + (bz * cx - bx * cz) * m[5] + (bx * cy - by * cx) * m[8],
        );
        const d2 =
          (x + (bx + cx) / 3 - center[0]) ** 2 +
          (y + (by + cy) / 3 - center[1]) ** 2 +
          (z + (bz + cz) / 3 - center[2]) ** 2;
        const score = area / (d2 + limit * limit + 1e-12);
        if (score > best) {
          best = score;
          at = { key, face, u: 1 / 3, v: 1 / 3 };
        }
      }
      return at && point(at);
    }
    function alternative(key, { beat, breath, tidal, volume }) {
      const run = lookup.get(key);
      if (!live || !run) return null;
      const c = tidal > 0 ? S.Thorax.frame(breath, tidal) : S.Thorax.expansion(0);
      return rows[run.part.layer].alternative(run, c, B.wave(beat), volume);
    }
    return {
      set,
      through,
      aim,
      point,
      alternative,
      size: lookup.size,
      surfaceRows: () => (live ? rows : []),
    };
  }
  S.BodyRay = Object.freeze({ build, onRay });
})(globalThis.HWMStudio);
