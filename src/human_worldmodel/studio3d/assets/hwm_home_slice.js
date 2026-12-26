/* Registered apartment sections in millimetres. +X is anatomical left,
 * +Y is superior and +Z is anterior. The reference is the atlas hip
 * height, never a measurement on the person using the simulator. */
(function (S) {
  'use strict';
  const H = S.HomeSection,
    A = H.anchor;
  const basis = [
    [
      [0, 0, -1],
      [0, 1, 0],
      [1, 0, 0],
    ],
    [
      [1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  ];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const relative = ([x, y, z]) => [x * 1000, (y - A) * 1000, z * 1000];
  function axes(axis, tilt = 0) {
    if (!Number.isInteger(axis) || !basis[axis] || !Number.isFinite(tilt) || Math.abs(tilt) > 60)
      throw new RangeError('Plane');
    const [u, v, n] = basis[axis],
      a = (tilt * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return { u: u.slice(), v: v.map((x, i) => x * c - n[i] * s), n: n.map((x, i) => x * c + v[i] * s) };
  }
  function limits(mode, i) {
    return [i === 7 && mode === 1 ? 279 : -129, i === 7 && mode === 4 ? 280 : 557];
  }
  function projectBox(box, mode, i, frame) {
    const lo = relative(box.lo),
      hi = relative(box.hi);
    const [start, end] = limits(mode, i);
    lo[1] = Math.max(start, lo[1]);
    hi[1] = Math.min(end, hi[1]);
    if (lo[1] > hi[1]) return null;
    const interval = (row) =>
      [0, 1].map((k) => row.reduce((a, v, j) => a + v * (v >= 0 === (k === 0) ? lo : hi)[j], 0));
    return [interval(frame.u), interval(frame.v), interval(frame.n)];
  }
  // The bladder and distal ureters extend past their reference boxes.
  // Use both extrema of the monotone axis scales. Keep the view steady
  // even while fluid is draining.
  let urinaryRange;
  function urinaryBounds() {
    if (urinaryRange) return urinaryRange;
    const boxMap = new Map(),
      layer = H.anatomy().layers[6];
    for (const volume of [S.Urinary.low, S.Urinary.high]) {
      const { vertices: v } = S.PathwayMesh.rig.deform(layer, S.PathwayMesh.pose(volume));
      for (let i = 0; i < v.length; i += 12) {
        const id = v[i + 10] % 4096;
        if (!boxMap.has(id)) boxMap.set(id, { lo: [10, 10, 10], hi: [-10, -10, -10] });
        const { lo, hi } = boxMap.get(id);
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], v[i + j]);
          hi[j] = Math.max(hi[j], v[i + j]);
        }
      }
    }
    urinaryRange = boxMap;
    return boxMap;
  }
  function support(state, frame, only = 0) {
    const { mode, refined } = state;
    const { bounds } = H.anatomy(refined);
    const range = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ];
    for (const [i, parts] of H.catalog(mode)) {
      for (const part of parts) {
        if (only && part.id !== only) continue;
        let box = (i === 6 ? urinaryBounds() : bounds[i]).get(part.id);
        if (i === 6 && only === S.HomeLumen.id() && state.slice?.fit && Number.isFinite(state.volume)) {
          // Explicit focus can follow the current shape, while the
          // full-system view retains a fixed scale through a withdrawal.
          const { center, size } = S.PathwayMesh.pose(state.volume);
          box = {
            lo: center.map((x, k) => (x - size[k] / 2) * 0.001),
            hi: center.map((x, k) => (x + size[k] / 2) * 0.001),
          };
        }
        const span = projectBox(box, mode, i, frame);
        if (!span) continue;
        for (let a = 0; a < 3; a++) {
          range[a][0] = Math.min(range[a][0], span[a][0]);
          range[a][1] = Math.max(range[a][1], span[a][1]);
        }
      }
    }
    return Number.isFinite(range[0][0]) ? range : null;
  }
  function pose(state) {
    const { axis, tilt, offset, reverse } = state.slice;
    const f = axes(axis, tilt);
    if (!Number.isFinite(offset)) throw new RangeError('Depth');
    const [x, y, z] = f.n,
      sgn = reverse ? -1 : 1;
    return { ...f, axis, tilt, offset, reverse, clip: [-x * sgn, y * sgn, -z * sgn, 0.001 * offset * sgn] };
  }
  function model(f, u, v) {
    return [0, 1, 2].map((i) => (u * f.u[i] + v * f.v[i] + f.offset * f.n[i]) * 0.001 + (i === 1 ? A : 0));
  }
  // A strict half-open test and one intersection object per undirected
  // source edge avoid pinholes between adjacent triangles. Never snap
  // spatially close but topologically distinct contours together.
  function cross(layer, index, mode, frame, parts, only = 0, pump = 0, air = 0) {
    const [low, high] = limits(mode, index);
    const { indices, vertices: src } = layer,
      N = src.length / 12;
    const cache = storage(layer),
      { xyz, d } = cache,
      tmp = [0, 0, 0, 0, 0];
    const { n, u, v, offset } = frame;
    for (let k = 0, j = 0; k < N; k++, j += 12) {
      let x = src[j],
        y = src[j + 1],
        z = src[j + 2];
      const kind = Math.floor(src[j + 10] / 4096);
      if (kind === 6 || kind === 7) {
        S.Body.pose(x, y, z, kind, pump, air, tmp);
        x = tmp[0];
        y = tmp[1];
        z = tmp[2];
      }
      x *= 1000;
      y = (y - A) * 1000;
      z *= 1000;
      xyz[k * 3] = x;
      xyz[k * 3 + 1] = y;
      xyz[k * 3 + 2] = z;
      d[k] = n[0] * x + n[1] * y + n[2] * z - offset;
    }
    const hits = new Map();
    function intersection(a, b) {
      if (d[a] === 0) b = a;
      if (d[b] === 0) a = b;
      const key = a < b ? a * N + b : b * N + a;
      const saved = hits.get(key);
      if (saved) return saved;
      const t = a === b ? 0 : d[a] / (d[a] - d[b]);
      a *= 3;
      b *= 3;
      const p = [0, 1, 2].map((j) => xyz[a + j] + (xyz[b + j] - xyz[a + j]) * t);
      const q = { x: dot(u, p), y: dot(v, p), up: p[1] };
      hits.set(key, q);
      return q;
    }
    function add(a, b, srcIndex) {
      const k = srcIndex * 12,
        code = src[k + 7],
        id = src[k + 10] % 4096;
      if ((only && id !== only) || (code === 4 && index === 7 && H.omitPortal(mode))) return;
      if (a === b || Math.min(a.up, b.up) > high || Math.max(a.up, b.up) < low) return;
      if (a.up < low || a.up > high || b.up < low || b.up > high) {
        const bound = (p) =>
          p.up < low || p.up > high ? interpolate(a, b, (clamp(p.up, low, high) - a.up) / (b.up - a.up)) : p;
        [a, b] = [bound(a), bound(b)];
      }
      if (a.x === b.x && a.y === b.y) return;
      let part = parts.get(id);
      if (!part) {
        part = { id, index, kind: Math.floor(src[k + 10] / 4096), color: src[k + 9], lines: [] };
        parts.set(id, part);
      }
      part.lines.push([a, b]);
    }
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k],
        b = indices[k + 1],
        c = indices[k + 2];
      const x = d[a] > 0,
        y = d[b] > 0,
        z = d[c] > 0;
      if (x === y && y === z) continue;
      if (x === y) add(intersection(c, a), intersection(c, b), a);
      else if (x === z) add(intersection(b, c), intersection(b, a), a);
      else add(intersection(a, b), intersection(a, c), a);
    }
  }
  const buffers = new WeakMap();
  function storage(layer) {
    let q = buffers.get(layer.indices);
    if (!q) {
      const n = layer.vertices.length / 12;
      q = { d: new Float64Array(n), xyz: new Float64Array(3 * n) };
      buffers.set(layer.indices, q);
    }
    return q;
  }
  function interpolate(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, up: a.up + (b.up - a.up) * t };
  }
  // Work on closed cross-sections only. Use even-odd intervals to leave
  // holes transparent, including nested contours with the same winding.
  function fill(part) {
    const { lines } = part;
    const degree = new Map(),
      events = new Map();
    const add = (y, edge) => {
      if (!events.has(y)) events.set(y, []);
      events.get(y).push(edge);
    };
    let length = 0,
      loX = Infinity,
      hiX = -Infinity,
      loY = Infinity,
      hiY = -Infinity;
    for (const [a, b] of lines) {
      for (const p of [a, b]) {
        degree.set(p, (degree.get(p) || 0) + 1);
        loX = Math.min(loX, p.x);
        hiX = Math.max(hiX, p.x);
        loY = Math.min(loY, p.y);
        hiY = Math.max(hiY, p.y);
      }
      const len = Math.hypot(a.x - b.x, a.y - b.y);
      length += len;
      if (a.y === b.y) continue;
      const [p, q] = a.y < b.y ? [a, b] : [b, a];
      const edge = { p, q, incline: (q.y - p.y) / len };
      add(p.y, edge);
      add(q.y, edge);
    }
    part.range = [
      [loX, hiX],
      [loY, hiY],
    ];
    part.length = length;
    part.area = null;
    part.quads = [];
    part.issue = 'open';
    part.crossings = 0;
    for (const count of degree.values())
      if (count !== 2) {
        if (count > 2) part.issue = 'branch';
        return part;
      }
    const levels = Array.from(events.keys()).sort((a, b) => a - b);
    const active = new Set(),
      quads = [];
    let area = 0;
    function at({ p, q }, y) {
      if (y === p.y) return p.x;
      if (y === q.y) return q.x;
      return p.x + (q.x - p.x) * ((y - p.y) / (q.y - p.y));
    }
    // Some derived surfaces fold back on themselves between scan lines.
    // Split at every order reversal before pairing the boundaries.
    function strip(row, low, high, check) {
      for (const e of row) {
        e.first = at(e, low);
        e.last = at(e, high);
      }
      if (check) {
        const cuts = new Set();
        for (let i = 0; i < row.length; i++)
          for (let j = i + 1; j < row.length; j++) {
            const dx = row[i].first - row[j].first,
              dy = row[i].last - row[j].last;
            if (dx * dy >= 0) continue;
            const z = low + ((high - low) * dx) / (dx - dy);
            if (z > low && z < high) cuts.add(z);
          }
        if (cuts.size) {
          part.crossings += cuts.size;
          const split = [low, ...Array.from(cuts).sort((a, b) => a - b), high];
          for (let i = 1; i < split.length; i++) strip(row, split[i - 1], split[i], false);
          return;
        }
      }
      row.sort((a, b) => a.first + a.last - (b.first + b.last));
      for (let i = 1; i < row.length; i += 2) {
        const l = row[i - 1],
          r = row[i];
        const bottom = Math.max(0, r.first - l.first),
          top = Math.max(0, r.last - l.last);
        const a = 0.5 * (bottom + top) * (high - low);
        if (a < 1e-13) continue;
        area += a;
        quads.push({
          low,
          high,
          a: l.first,
          b: r.first,
          c: l.last,
          d: r.last,
          left: l.incline,
          right: r.incline,
        });
      }
    }
    for (let k = 1; k < levels.length; k++) {
      const low = levels[k - 1],
        high = levels[k];
      for (const edge of events.get(low)) {
        if (edge.q.y === low) active.delete(edge);
        else active.add(edge);
      }
      if (active.size % 2) return part;
      strip(Array.from(active), low, high, true);
    }
    if (area > 0) {
      part.quads = quads;
      part.area = area;
      part.issue = '';
    }
    return part;
  }
  function contains(part, x, y) {
    if (part.area == null) return false;
    let inside = false;
    for (const [a, b] of part.lines)
      if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) inside = !inside;
    return inside;
  }
  function intersect(state) {
    const frame = pose(state),
      parts = new Map();
    const { mode, pump, air, volume, selected, solo } = state;
    const { layers } = H.anatomy(state.refined);
    for (const i of H.sets[mode][1]) {
      const layer =
        i === 6
          ? S.PathwayMesh.rig.deform(layers[i], S.PathwayMesh.pose(volume, H.omitPortal(mode)))
          : layers[i];
      cross(layer, i, mode, frame, parts, solo ? selected : 0, pump, air);
    }
    return finalize(frame, parts, selected, volume);
  }
  function finalize(frame, parts, selected, volume) {
    const shapes = Array.from(parts.values(), (shape) => (shape.quads ? shape : fill(shape))).sort(
      (p, q) => (q.area ?? 0) - (p.area ?? 0) || p.id - q.id,
    );
    const last = parts.get(selected);
    if (last) shapes.push(shapes.splice(shapes.indexOf(last), 1)[0]);
    // A derived fluid face keeps the same anatomical ID as its wall.
    // Do not count it twice when selecting parts or adding areas.
    const bladder = parts.get(S.HomeLumen.id());
    const inner = bladder && S.HomeLumen.cut(bladder, frame, volume);
    const faces = inner ? shapes.flatMap((p) => (p === bladder ? [p, inner] : [p])) : shapes;
    return { frame, parts, shapes, faces };
  }
  // A triangle stream on this very plane is sent through the same
  // projection, colour, ID and occlusion paths as the posed atlas.
  function vertices({ frame, shapes, faces = shapes }, previous) {
    const n = faces.reduce((total, p) => total + p.quads.length, 0) * 72;
    const out = previous?.length >= n ? previous : new Float32Array(Math.max(2048, Math.ceil(1.12 * n)));
    let at = 0;
    const { u, v, n: normal, offset } = frame;
    for (const p of faces) {
      const dye = p.color,
        code = 4096 * p.kind + p.id;
      function corner(x, y, left, right) {
        for (let i = 0; i < 3; i++)
          out[at++] = 0.001 * (u[i] * x + v[i] * y + normal[i] * offset) + (i === 1 ? A : 0);
        // Distances in mm to the edges of this interval, for the cut rim.
        out[at++] = left;
        out[at++] = right;
        out[at++] = p.fluid ? 1 : 0;
        out[at++] = 0;
        out[at++] = 0;
        out[at++] = 0;
        out[at++] = dye;
        out[at++] = code;
        out[at++] = p.index;
      }
      for (const { low, high, a, b, c, d, left, right } of p.quads) {
        const btm = b - a,
          top = d - c;
        if (btm > 0) {
          corner(a, low, 0, btm * right);
          corner(b, low, btm * left, 0);
          corner(c, high, 0, top * right);
        }
        if (top > 0) {
          corner(c, high, 0, top * right);
          corner(b, low, btm * left, 0);
          corner(d, high, top * left, 0);
        }
      }
    }
    return { pool: out, cap: out.subarray(0, at) };
  }
  function create() {
    let key, previous, pool, stationary;
    function cut(state) {
      const { mode, selected, solo, refined, pump, air, volume, slice } = state;
      const next = [mode, selected, solo, refined, slice.axis, slice.tilt, slice.offset, slice.reverse].join(
        '/',
      );
      const { layers } = H.anatomy(refined);
      const mobile = [0, 1, 2, 4].includes(mode);
      const dynamic = [
        next,
        mobile ? pump : 0,
        mode === 0 || mode === 1 ? air : 0,
        mode === 0 || mode === 4 ? volume : 0,
      ].join('/');
      if (key === dynamic) return previous;
      const frame = pose(state);
      if (!stationary || stationary.key !== next) {
        const parts = new Map();
        for (const i of H.sets[mode][1]) {
          if (i === 6 || i === 7 || i === 8) continue;
          cross(layers[i], i, mode, frame, parts, solo ? selected : 0);
        }
        for (const shape of parts.values()) fill(shape);
        stationary = { key: next, parts };
      }
      const parts = new Map(stationary.parts);
      for (const i of H.sets[mode][1]) {
        if (i !== 6 && i !== 7 && i !== 8) continue;
        const layer =
          i === 6
            ? S.PathwayMesh.rig.deform(layers[i], S.PathwayMesh.pose(volume, H.omitPortal(mode)))
            : layers[i];
        cross(layer, i, mode, frame, parts, solo ? selected : 0, pump, air);
      }
      const result = finalize(frame, parts, selected, volume);
      const mesh = vertices(result, pool);
      pool = mesh.pool;
      key = dynamic;
      previous = { ...result, cap: mesh.cap };
      return previous;
    }
    return {
      cut,
      clear() {
        key = previous = pool = stationary = null;
      },
    };
  }

  S.HomeSlice = Object.freeze({
    axes,
    support,
    pose,
    model,
    cross,
    fill,
    contains,
    intersect,
    vertices,
    create,
  });
})(globalThis.HWMStudio);
