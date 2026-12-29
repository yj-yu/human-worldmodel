/* PDB 4J3W is a separate coordinate frame. All lengths below are in Å.
 * Link connectivity comes from the deposited tables, not inferred thresholds. */
(function (S) {
  'use strict';
  const data = S.GlucanData;
  const { abs, hypot, sin, cos, min, max, PI } = Math;
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, x) => a.map((v) => v * x);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const dist = (a, b) => hypot(...sub(a, b));
  const atoms = data.atoms.map(([ring, name, x, y, z, B], id) => ({
    id,
    ring,
    name,
    p: [x, y, z],
    B,
    oxygen: name.startsWith('O'),
  }));
  function distance(i, j) {
    return dist(atoms[i].p, atoms[j].p);
  }
  function angle(i, j, k) {
    const v = sub(atoms[i].p, atoms[j].p),
      w = sub(atoms[k].p, atoms[j].p);
    return (Math.acos(max(-1, min(1, dot(v, w) / hypot(...v) / hypot(...w)))) * 180) / PI;
  }
  const links = data.links.map(([i, j, k], index) => ({
    index,
    ids: [i, j, k],
    donor: atoms[i].ring,
    acceptor: atoms[j].ring,
    position: Number(atoms[j].name[1]),
    length: distance(i, j),
    second: distance(j, k),
    angle: angle(i, j, k),
  }));
  const branch = links.find((r) => r.position === 6);
  const linear = links.find((r) => r.acceptor === branch.acceptor && r.position === 4);
  const order = [branch, linear, ...links.filter((r) => r !== branch && r !== linear)];
  const ringAtoms = Array.from({ length: 6 }, (_, i) => atoms.filter((a) => a.ring === i + 1));
  const mean = (arr) => mul(arr.reduce(add), 1 / arr.length);
  const centers = ringAtoms.map((ring) => mean(ring.map((a) => a.p)));
  const tag = (i) => 'B' + atoms[i].ring + ' · ' + atoms[i].name;
  const label = (r) => 'α-1,' + r.position;
  function unpack({ shape, rle }) {
    const raw = atob(rle),
      grid = new Uint8Array(shape[0] * shape[1] * shape[2]);
    let idx = 0;
    for (let k = 0; k < raw.length; k++) {
      const q = raw.charCodeAt(k);
      if (q) grid[idx++] = q;
      else {
        const run = raw.charCodeAt(++k);
        if (!run) throw Error('Missing run length');
        idx += run;
      }
    }
    if (idx !== grid.length) throw Error('Incomplete local map');
    return grid;
  }
  // March the three orthogonal sets of slices. A missing sample excludes the
  // entire square. For a saddle, test the bilinear interpolant, not the diagonal
  // selected by the order of iteration. The half-open level set handles ties.
  function square(v0, v1, v2, v3, level, emit) {
    if (!(v0 && v1 && v2 && v3)) return;
    const a = v0 - level,
      b = v1 - level,
      c = v2 - level,
      d = v3 - level;
    const mask = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
    if (mask === 0 || mask === 15) return;
    const arm = (x, y) => {
      const t = x / (x - y);
      return t === 0 ? 0 : t;
    };
    if (mask === 1 || mask === 14) return emit(arm(a, b), 0, 0, arm(a, d));
    if (mask === 2 || mask === 13) return emit(arm(a, b), 0, 1, arm(b, c));
    if (mask === 4 || mask === 11) return emit(1, arm(b, c), arm(d, c), 1);
    if (mask === 8 || mask === 7) return emit(0, arm(a, d), arm(d, c), 1);
    if (mask === 3 || mask === 12) return emit(0, arm(a, d), 1, arm(b, c));
    if (mask === 6 || mask === 9) return emit(arm(a, b), 0, arm(d, c), 1);
    const u = arm(a, b),
      v = arm(b, c),
      w = arm(d, c),
      z = arm(a, d);
    if (a * c > b * d) {
      emit(u, 0, 1, v);
      emit(w, 1, 0, z);
    } else {
      emit(u, 0, 0, z);
      emit(w, 1, 1, v);
    }
  }
  let values = null,
    nearest = null,
    cached;
  function map() {
    if (values) return values;
    const m = data.map,
      [nx, ny] = m.shape;
    values = unpack(m);
    nearest = new Uint8Array(values.length);
    for (let i = 0; i < values.length; i++) {
      if (!values[i]) continue;
      const x = (i % nx) * m.spacing + m.origin[0],
        y = (Math.floor(i / nx) % ny) * m.spacing + m.origin[1],
        z = Math.floor(i / (nx * ny)) * m.spacing + m.origin[2];
      let best = Infinity;
      for (const atom of atoms) {
        const d = (atom.p[0] - x) ** 2 + (atom.p[1] - y) ** 2 + (atom.p[2] - z) ** 2;
        if (d < best) {
          best = d;
          nearest[i] = atom.ring;
        }
      }
    }
    return values;
  }
  function contours(sigma, link = null) {
    const m = data.map,
      level = 1 + sigma * m.perSigma;
    if (cached?.level === level && cached.link === link) return cached.segments;
    const grid = map();
    const segments = gridContours(
      m,
      grid,
      level,
      link && ((i) => nearest[i] === link.acceptor || nearest[i] === link.donor),
    );
    cached = { level, link, segments };
    return segments;
  }
  function gridContours(m, grid, level, keep = null) {
    const [nx, ny] = m.shape,
      strides = [1, nx, nx * ny];
    const segments = [],
      pos = [0, 0, 0],
      origin = [0, 0, 0];
    for (let f = 0; f < 3; f++) {
      const s = (f + 1) % 3,
        t = (f + 2) % 3,
        ds = strides[s],
        dt = strides[t];
      function emit(u0, v0, u1, v1) {
        if (abs(u0 - u1) + abs(v0 - v1) < 1e-6) return;
        const p = origin.slice(),
          q = origin.slice();
        p[s] += u0 * m.spacing;
        p[t] += v0 * m.spacing;
        q[s] += u1 * m.spacing;
        q[t] += v1 * m.spacing;
        segments.push([...p, ...q]);
      }
      for (let i = 0; i < grid.length; i++) {
        if (!grid[i]) continue;
        if (keep && !keep(i)) continue;
        pos[0] = i % nx;
        pos[1] = Math.floor(i / nx) % ny;
        pos[2] = Math.floor(i / (nx * ny));
        if (pos[s] === m.shape[s] - 1 || pos[t] === m.shape[t] - 1) continue;
        for (let j = 0; j < 3; j++) origin[j] = m.origin[j] + m.spacing * pos[j];
        square(grid[i], grid[i + ds], grid[i + ds + dt], grid[i + dt], level, emit);
      }
    }
    return segments;
  }
  function cameraBasis(yaw, pitch, roll = 0) {
    const a = cos(yaw),
      b = sin(yaw),
      p = cos(pitch),
      q = sin(pitch),
      c = cos(roll),
      s = sin(roll);
    const right = [a, 0, -b],
      up = [-b * q, p, -a * q],
      front = [b * p, q, a * p];
    return [add(mul(right, c), mul(up, s)), add(mul(right, -s), mul(up, c)), front];
  }
  // Fixed, proper rotations selected for a clear initial projection of each
  // oxygen bridge. Dragging turns the resulting frame in screen coordinates.
  const orientations = [
    [1.418, 0.24, 0.12],
    [-0.022, 0.96, 0.14],
    [-1.582, -0.36, 1.28],
    [2.738, -0.36, -0.1],
    [-0.262, -0.48, 0.59],
    [-1.822, -0.48, 1.04],
  ];
  const frames = new Map();
  function framing(link) {
    const index = link ? link.index : 5;
    if (frames.has(index)) return frames.get(index);
    const basis = cameraBasis(...orientations[index]);
    const subset = link ? atoms.filter((a) => a.ring === link.donor || a.ring === link.acceptor) : atoms;
    const limits = basis.map((unit) => {
      const pos = subset.map((a) => dot(a.p, unit)),
        low = min(...pos),
        high = max(...pos);
      return [(low + high) / 2, high - low];
    });
    const center = basis.map((unit, i) => mul(unit, limits[i][0])).reduce(add);
    const span = limits.map((row) => row[1]);
    const frame = { center, basis, span, subset };
    frames.set(index, frame);
    return frame;
  }
  function camera(width, height, view, link, solid = false) {
    const { center, basis, span, subset } = framing(link);
    const axes = cameraBasis(view.yaw, view.pitch).map((row) =>
      basis.map((u, i) => mul(u, row[i])).reduce(add),
    );
    const extra = solid ? 4.8 : 3.3;
    const scale = min(width / (span[0] + extra), height / (span[1] + extra)) * view.zoom;
    const dx = width * 0.5 + view.x * scale,
      dy = height * 0.5 - view.y * scale;
    const [right, up, front] = axes;
    function project(p) {
      const d = sub(p, center);
      return [dx + dot(right, d) * scale, dy - dot(up, d) * scale, dot(front, d) * scale];
    }
    const shown = new Set(subset.map((a) => a.id));
    const points = atoms.map((a) => (shown.has(a.id) ? project(a.p) : null));
    return { w: width, h: height, scale, center, axes, subset, points, project, span: max(...span), dx, dy };
  }
  S.Glucan = Object.freeze({
    data,
    atoms,
    links,
    branch,
    linear,
    order,
    ringAtoms,
    centers,
    label,
    tag,
    distance,
    angle,
    unpack,
    square,
    gridContours,
    contours,
    camera,
  });
})(globalThis.HWMStudio);
