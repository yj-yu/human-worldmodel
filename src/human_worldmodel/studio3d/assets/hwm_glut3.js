/* Human GLUT3 N43T. Each case is one archived chain. The two sugar
 * placements in 4ZW9 are alternatives, unlike the two units of maltose. */
(function (S) {
  'use strict';
  const { templates, spans, cases, map } = S.Glut3Data;
  const { hypot, sqrt, cos, sin } = Math;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => hypot(a[0], a[1], a[2]);
  const unit = (a) => mul(a, 1 / (norm(a) || 1));
  const distance = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mean = (pts) => mul(pts.reduce(add), 1 / pts.length);
  const rms = (ns) => sqrt(ns.reduce((s, v) => s + v * v, 0) / ns.length);
  const face = (yaw, pitch) => {
    const c = cos(yaw),
      s = sin(yaw),
      u = cos(pitch),
      v = sin(pitch);
    return [
      [c, 0, -s],
      [-s * v, u, -c * v],
      [s * u, v, c * u],
    ];
  };
  const cache = [],
    matrix = new Map();
  const transform = (d, v) => d.axes.map((row, k) => dot(row, v) + d.shift[k]);
  const tag = (p) => p.aa[0] + p.aa.slice(1).toLowerCase() + p.n;
  const title = (a) => (a.type === 'protein' ? tag(a) + ' · ' + a.name : a.aa + a.n + ' · ' + a.name);
  function pose(i) {
    if (!Number.isInteger(i) || !cases[i]) throw new RangeError('GLUT3 structure');
    if (cache[i]) return cache[i];
    const d = cases[i],
      bytes = Uint8Array.from(atob(d.atoms), (c) => c.charCodeAt(0)),
      buf = new DataView(bytes.buffer);
    const chain = [],
      by = {},
      all = [],
      protein = [],
      bonds = [],
      rings = [],
      waters = [];
    const alt = new Map(d.alt.map(([n, k, a, o]) => [n + k, [a, o]]));
    let offset = 0;
    const point = d.origin.slice();
    function atom(aa, n, k, raw, B, occ, label, type) {
      const obj = {
        id: all.length + 1,
        type,
        name: k,
        aa,
        n,
        el: k[0],
        p: transform(d, raw),
        raw,
        B,
        occ,
        alt: label,
      };
      all.push(obj);
      return obj;
    }
    function join(aa, atoms, relations) {
      const named = Object.fromEntries(atoms.map((a) => [a.name, a]));
      const pairs = relations.map(([q, r]) => [atoms[q], atoms[r]]);
      return { aa, n: atoms[0].n, atoms, named, bonds: pairs };
    }
    for (const code of d.residues) {
      const [aa, names, links] = templates[code],
        n = d.first + chain.length;
      const members = names.map((name) => {
        for (let j = 0; j < 3; j++) point[j] += buf.getInt16(offset + j * 2, true);
        const B = buf.getUint16(offset + 6, true) / 100;
        offset += 8;
        const [a, o] = alt.get(n + name) || ['', 1];
        return atom(
          aa,
          n,
          name,
          point.map((v) => v / 1000),
          B,
          o,
          a,
          'protein',
        );
      });
      const rr = join(aa, members, links);
      rr.ca = rr.named.CA;
      rr.tm = spans.findIndex(([l, h]) => l <= n && n <= h) + 1;
      rr.helical = d.helices.some(([l, h]) => n >= l && n <= h);
      if (chain.length) bonds.push([by[n - 1].named.C, rr.named.N]);
      bonds.push(...rr.bonds);
      chain.push(rr);
      by[n] = rr;
      protein.push(...members);
    }
    if (offset !== buf.byteLength) throw Error('GLUT3 coordinates');
    for (const q of d.ligand) {
      const [aa, names, edges] = templates[q.topology];
      const atoms = q.atoms.map(([k, x, y, z, B, occ, label], j) => {
        if (names[j] !== k) throw Error('Sugar topology');
        return atom(aa, q.number, k, [x, y, z], B, occ, label, 'sugar');
      });
      rings.push({ ...join(aa, atoms, edges), fit: q.rscc, rsr: q.rsr });
    }
    for (const [n, x, y, z, B, occ, label] of d.waters)
      waters.push(atom('HOH', n, 'O', [x, y, z], B, occ, label, 'water'));
    const maltose = d.link.map(([a, name, b, k]) => [rings[a - 1].named[name], rings[b - 1].named[k]]);
    const site = mean(rings[0].atoms.map((a) => a.p));
    return (cache[i] = { i, d, chain, by, all, protein, bonds, rings, maltose, waters, site });
  }
  const pockets = new Map();
  function pocket(i, form = 0) {
    const q = pose(i);
    if (i !== 0) form = 0;
    if (![0, 1].includes(form)) throw RangeError('Glucose placement');
    const k = i * 2 + form;
    if (pockets.has(k)) return pockets.get(k);
    const rings = i === 0 ? [q.rings[form]] : q.rings;
    const sugar = rings.flatMap((r) => r.atoms),
      links = rings.flatMap((r) => r.bonds).concat(q.maltose);
    const positions = sugar.map((a) => a.p);
    const contacts = [],
      near = [];
    for (const r of q.chain) {
      let smallest = Infinity;
      for (const v of sugar)
        for (const b of r.atoms) {
          const gap = distance(v.p, b.p);
          if (gap < smallest) smallest = gap;
          if (gap <= 3.5 && v.el === 'O' && (b.el === 'N' || b.el === 'O')) contacts.push({ a: v, b, gap });
        }
      if (smallest <= 6.5) near.push({ r, gap: smallest });
    }
    const order = (x, y) => x.a.id - y.a.id || x.gap - y.gap;
    contacts.sort(order);
    const value = { rings, sugar, links, contacts, near, center: mean(positions) };
    pockets.set(k, value);
    return value;
  }
  // Displacements use the shared 4ZWB reference. Pair distances are invariant
  // even if the user rotates the scene or changes the alignment convention.
  function compare(i, j = 1) {
    const id = i * 4 + j;
    if (!Number.isInteger(i) || !Number.isInteger(j) || !cases[i] || !cases[j])
      throw RangeError('Structure pair');
    if (matrix.has(id)) return matrix.get(id);
    const q = pose(i),
      target = pose(j);
    const lengths = Array.from({ length: 468 }, (_, k) => distance(q.by[k + 3].ca.p, target.by[k + 3].ca.p));
    const tm = spans.map(([a, b]) => rms(lengths.slice(a - 3, b - 2)));
    const v = { lengths, tm, total: rms(lengths), peak: lengths.indexOf(Math.max(...lengths)) + 3 };
    matrix.set(id, v);
    return v;
  }
  function between(i, a = 29, b = 290) {
    const q = pose(i);
    if (!q.by[a] || !q.by[b]) throw RangeError('Missing residue');
    return distance(q.by[a].ca.p, q.by[b].ca.p);
  }
  let density, wire;
  function contours(level = 1) {
    if (!Number.isFinite(level) || level < 0.5 || level > 4) throw RangeError('Map level');
    if (wire?.level === level) return wire.coords;
    density ??= S.Glucan.unpack(map);
    const segments = S.Glucan.gridContours(map, density, 1 + level * map.perSigma);
    const coords = segments.map((s) => [transform(cases[0], s.slice(0, 3)), transform(cases[0], s.slice(3))]);
    wire = { level, coords };
    return coords;
  }
  S.Glut3 = Object.freeze({
    spans,
    cases,
    pose,
    pocket,
    compare,
    between,
    contours,
    tag,
    title,
    transform,
    add,
    sub,
    mul,
    mix,
    dot,
    cross,
    norm,
    unit,
    distance,
    mean,
    face,
  });
})(globalThis.HWMStudio);
