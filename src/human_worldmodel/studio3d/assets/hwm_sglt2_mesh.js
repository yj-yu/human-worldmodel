/* Experimental human SGLT2-MAP17 reference poses in nm. Read the
 * measured C-alpha positions offline. Never connect across missing
 * coordinates or interpolate one experimental state into another.
 * Data, credits and exclusions in tools/evidence/TUBULE_GEOMETRY.md. */
(function (S) {
  'use strict';
  const { structures, nmPerUnit, common } = S.Sglt2Data;
  const { Vec3: V, lerp, clamp } = S.Math;
  const { builder, ball, line, point, samples } = S.MicroMesh;
  const { PI, cos, sin, abs, round, min, max, floor } = Math;
  const tau = 2 * PI;
  const kind = Object.freeze({
    carrier: 30,
    helper: 31,
    carbon: 32,
    oxygen: 33,
    fluorine: 34,
    ion: 35,
    bond: 36,
    head: 37,
    tail: 38,
  });
  const cleavage = 0.06;
  const cache = new Map();
  function read(raw) {
    const bytes = atob(raw.xyz);
    const bits = new DataView(Uint8Array.from(bytes, (c) => c.charCodeAt(0)).buffer);
    let offset = 0;
    function coordinate() {
      const p = Array.from({ length: 3 }, (_, j) => bits.getInt16(offset + 2 * j, true) * nmPerUnit);
      offset += 6;
      return p;
    }
    const paths = [],
      resolved = new Map();
    for (const chain of ['A', 'B']) {
      const helices = raw.helix[chain];
      for (const [start, length] of raw.segments[chain]) {
        const rows = [];
        for (let j = start; j < start + length; j++) {
          const pos = coordinate();
          const row = {
            chain,
            index: j,
            pos,
            helix: helices.some(([l, h]) => j >= l && j <= h),
            shift: null,
          };
          rows.push(row);
          if (chain === 'A') resolved.set(j, row);
        }
        paths.push(rows);
      }
    }
    const atoms = Object.fromEntries(raw.markers.map((k) => [k, coordinate()]));
    if (offset !== bytes.length) throw RangeError('Coordinate count');
    return { pdb: raw.pdb, paths, resolved, atoms, rmsd: raw.rmsd, resolution: raw.resolution };
  }
  function structure(id) {
    if (!structures.some((r) => r.pdb === id)) throw RangeError('SGLT2 structure');
    if (!cache.size) {
      for (const row of structures) cache.set(row.pdb, read(row));
      const first = cache.get('9KKQ');
      let count = 0;
      for (const [index, ref] of first.resolved) {
        if (structures.some(({ pdb }) => !cache.get(pdb).resolved.has(index))) continue;
        count++;
        for (const st of cache.values()) {
          const row = st.resolved.get(index);
          row.shift = V.length(V.sub(row.pos, ref.pos));
        }
      }
      if (count !== common) throw RangeError('Coordinate correspondence');
    }
    return cache.get(id);
  }
  // Ribbon sweeps pass through every resolved C-alpha. Consecutive
  // binormals align the broad edge along a helix. Blend onto a narrow
  // circular trace in loops to avoid arbitrary sharp twists.
  function ribbon(b, rows, low) {
    const per = low ? 2 : 5,
      sides = low ? 6 : 10;
    const points = rows.map((r) => r.pos);
    const centers = samples(points, per),
      end = centers.length - 1;
    const mat = rows[0].chain === 'A' ? kind.carrier : kind.helper;
    const wide = rows.map((r, i) => (r.helix ? 1 : 0.12 * (+!!rows[i - 1]?.helix + +!!rows[i + 1]?.helix)));
    let previous;
    const path = centers.map((center, j) => {
      const lo = centers[max(0, j - 1)],
        hi = centers[min(end, j + 1)];
      const front = V.normalize(V.sub(hi, lo));
      const a = V.sub(center, centers[max(0, j - per)]),
        c = V.sub(centers[min(end, j + per)], center);
      let axis = V.cross(a, c);
      if (V.lengthSq(axis) < 1e-8 || V.lengthSq(V.cross(axis, front)) < 1e-8)
        axis = previous || (abs(front[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      if (previous && V.dot(axis, previous) < 0) axis = V.negate(axis);
      let right = V.normalize(V.cross(V.cross(front, axis), front));
      const i = min(rows.length - 2, floor(j / per)),
        f = j / per - i;
      const strength = lerp(wide[i], wide[i + 1], f);
      if (previous && V.lengthSq(V.cross(front, previous)) > 0.002) {
        const transported = V.normalize(V.cross(V.cross(front, previous), front));
        right = V.normalize(V.lerp(transported, right, 0.15 + 0.59 * strength));
      }
      previous = right;
      const up = V.cross(front, right);
      const left = rows[i],
        next = rows[i + 1],
        move =
          left.shift === null || next.shift === null
            ? f < 0.5
              ? left.shift
              : next.shift
            : lerp(left.shift, next.shift, f);
      return {
        center,
        right,
        up,
        front,
        w: 0.059 + 0.109 * strength,
        h: 0.059 - 0.018 * strength,
        seq: (left.index + f) / 672,
        move: move ?? -1,
      };
    });
    b.patch(
      sides,
      end + 2,
      (u, v) => {
        const j = round(v * (end + 2)) - 1;
        const ring = path[clamp(j, 0, end)];
        const xy = j < 0 || j > end ? ring.center : point(ring, ring.w * cos(u * tau), ring.h * sin(u * tau));
        return [xy, mat, ring.seq, ring.move];
      },
      true,
      3,
    );
  }
  function ligand(st, low) {
    const b = builder(),
      atoms = st.atoms;
    if (!atoms.C1) return null;
    for (const [name, center] of Object.entries(atoms)) {
      const type =
        name === 'NA'
          ? kind.ion
          : name.startsWith('C')
            ? kind.carbon
            : name.startsWith('O')
              ? kind.oxygen
              : kind.fluorine;
      ball(
        b,
        type,
        center,
        name === 'NA' ? 0.119 : name.startsWith('C') ? 0.069 : 0.061,
        low ? 10 : 22,
        low ? 8 : 14,
      );
    }
    // Only covalent bonds of A1EFW. Neither Na nor any protein atom is
    // part of this graph. Hydrogens and unresolved atoms are not drawn.
    for (const key of [
      'C1C2',
      'C2C3',
      'C3C4',
      'C4C5',
      'C5O5',
      'O5C1',
      'C5C6',
      'C1O1',
      'C2O2',
      'C3O3',
      'C4F4',
      'C6O6',
    ]) {
      line(b, kind.bond, [atoms[key.slice(0, 2)], atoms[key.slice(2)]], 0.024, low ? 6 : 12);
    }
    return b.finish();
  }
  // Fixed illustration cut, kept in model coordinates through rotation.
  // Clip triangles against the plane, interpolating normals and display
  // attributes at new edges. Never cut the experimental ligand markers.
  function clip(mesh, z) {
    const p = [],
      n = [],
      a = [],
      idx = [],
      seen = new Map();
    const { positions: P, normals: N, values: A, indices: I } = mesh;
    function vertex(i, j = i) {
      const key = i === j ? i : Math.min(i, j) + ':' + Math.max(i, j);
      if (seen.has(key)) return seen.get(key);
      const k = p.length / 3;
      seen.set(key, k);
      const t = i === j ? 0 : clamp((z - P[3 * i + 2]) / (P[3 * j + 2] - P[3 * i + 2]), 0, 1);
      for (let b = 0; b < 3; b++) {
        const l = 3 * i + b,
          r = 3 * j + b;
        p.push(lerp(P[l], P[r], t));
        n.push(lerp(N[l], N[r], t));
        a.push(lerp(A[l], A[r], t));
      }
      if (i !== j) {
        const offset = n.length - 3;
        const length = Math.hypot(n[offset], n[offset + 1], n[offset + 2]);
        for (let b = offset; b < n.length; b++) n[b] /= length;
      }
      return k;
    }
    for (let j = 0; j < I.length; j += 3) {
      const poly = [];
      for (let h = 0; h < 3; h++) {
        const i = I[j + h],
          r = I[j + ((h + 1) % 3)];
        const left = P[3 * i + 2] <= z,
          right = P[3 * r + 2] <= z;
        if (left) poly.push(vertex(i));
        if (left !== right) poly.push(vertex(i, r));
      }
      for (let i = 1; i < poly.length - 1; i++) idx.push(poly[0], poly[i], poly[i + 1]);
    }
    return {
      positions: new Float32Array(p),
      normals: new Float32Array(n),
      values: new Float32Array(a),
      indices: new Uint32Array(idx),
    };
  }
  function build(id, low = false) {
    const st = structure(id);
    const b = builder();
    for (const path of st.paths) ribbon(b, path, low);
    const whole = b.finish();
    return {
      whole,
      ligand: ligand(st, low),
      section() {
        return (this.cut ??= clip(whole, cleavage));
      },
    };
  }
  S.Sglt2Mesh = Object.freeze({
    read,
    ribbon,
    structure,
    build,
    kind,
    cleavage,
    ids: structures.map((r) => r.pdb),
    common,
  });
})(globalThis.HWMStudio);
