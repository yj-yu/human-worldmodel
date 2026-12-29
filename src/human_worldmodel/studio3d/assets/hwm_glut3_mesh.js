/* Static articulated ribbons in Å. Scene geometry is built once per structural
 * choice, never by moving atoms between the four deposited coordinate sets. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    { add, sub, mul, mix, dot, cross, unit, distance } = G;
  const { sin, cos, PI, hypot, max, min, abs, floor, sqrt } = Math;
  const tau = 2 * PI,
    X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
  const palette = {
    first: '#2bbab9',
    second: '#f38255',
    firstCoil: '#64d8d0',
    secondCoil: '#ffc194',
    soft: '#45758a',
    dusk: '#466078',
    mist: '#7990ad',
    seam: '#346e87',
    crown: '#477b9a',
    tail: '#2e516c',
    lipid: '#518ba6',
    neck: '#356782',
    carbon: '#92adca',
    oxygen: '#fa5448',
    nitrogen: '#497ddd',
    sulfur: '#ffd451',
    sugar: '#ffc34b',
    sweet: '#ff683f',
    water: '#55c3ed',
    target: '#5df2dc',
    match: '#ffcf65',
    mark: '#fff2b1',
    alpha: '#f5c061',
    beta: '#8ed4ff',
    sky: '#55cbe8',
    overlay: '#aba0e5',
    pivot: '#f5f7eb',
    m1: '#98dabc',
    m2: '#43caba',
    m3: '#6da2db',
    m4: '#ffbc62',
    m5: '#ff784a',
  };
  const colors = Object.values(palette).map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)));
  const K = Object.fromEntries(Object.keys(palette).map((n, i) => [n, i]));
  const vdw = { C: 1.7, O: 1.52, N: 1.55, S: 1.8 };
  const atomColor = { C: K.carbon, O: K.oxygen, N: K.nitrogen, S: K.sulfur };
  const frame = (t) => {
    const a = unit(cross(abs(t[1]) < 0.82 ? Y : X, t));
    return [a, cross(t, a)];
  };
  const reject = (a, dir) => unit(sub(a, mul(dir, dot(a, dir))));
  function batch() {
    const verts = [],
      indices = [],
      balls = [],
      wires = [];
    const point = (p, n, c, id) => {
      verts.push(...p, ...n, c, id);
      return verts.length / 8 - 1;
    };
    function ball(p, r, c, id = 0) {
      balls.push(p[0], p[1], p[2], r, c, id);
    }
    function wire(p, q, c) {
      wires.push(...p, c, ...q, c);
    }
    function band(a, b, n) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        indices.push(a + i, b + i, b + j, a + i, b + j, a + j);
      }
    }
    function segment(p, q, r, c, id = 0, n = 8) {
      const t = unit(sub(q, p)),
        [a, b] = frame(t);
      const k = verts.length / 8;
      for (const v of [p, q])
        for (let i = 0; i < n; i++) {
          const dir = add(mul(a, cos((tau * i) / n)), mul(b, sin((tau * i) / n)));
          point(add(v, mul(dir, r)), dir, c, id);
        }
      band(k, k + n, n);
    }
    function dash(p, q, r, c, id = 0) {
      const n = max(3, Math.round(distance(p, q) / (0.19 + r * 4)));
      for (let j = 0; j < n; j++) {
        const a = mix(p, q, (j + 0.15) / n),
          b = mix(p, q, (j + 0.68) / n);
        segment(a, b, r, c, id, 6);
        ball(a, r, c, id);
        ball(b, r, c, id);
      }
    }
    function finish() {
      return {
        vertices: new Float32Array(verts),
        indices: new Uint32Array(indices),
        spheres: new Float32Array(balls),
        wires: new Float32Array(wires),
      };
    }
    return { point, ball, wire, band, segment, dash, finish };
  }
  // Interpolate the C-alpha trace with cubic Hermite curves. A rotation-minimising
  // frame turns towards the inferred helix axis, keeping the broad faces continuous.
  function ribbon(b, chain, color, thin = false) {
    const n = chain.length;
    if (n < 2) return;
    const raw = (i) => chain[max(0, min(n - 1, i))].ca.p;
    const smooth = chain.map((v, i) => {
      if (!i || i === n - 1) return raw(i);
      const c = v.helical ? 0.16 : 0.13;
      return add(mul(raw(i), 1 - 2 * c), mul(add(raw(i - 1), raw(i + 1)), c));
    });
    const p = (i) => smooth[max(0, min(n - 1, i))];
    const deriv = (i) => mul(sub(p(i + 1), p(i - 1)), 0.5);
    const axis = (i) => unit(sub(p(i + 2), p(i - 2)));
    const fraction = (i) =>
      [-1, 0, 1].reduce((a, j) => a + (chain[i + j]?.helical ? (j === 0 ? 0.5 : 0.25) : 0), 0);
    let last = -1,
      parallel;
    const steps = thin ? 3 : 5,
      m = thin ? 7 : 12;
    for (let z = 0; z <= (n - 1) * steps; z++) {
      const i = min(n - 2, floor(z / steps)),
        u = z / steps - i;
      const a = p(i),
        q = p(i + 1),
        v = deriv(i),
        w = deriv(i + 1);
      const center = add(
        mix(a, q, u * u * (3 - 2 * u)),
        add(mul(v, u * (u - 1) * (u - 1)), mul(w, u * u * (u - 1))),
      );
      const forward = unit(
        add(mul(sub(q, a), 6 * u * (1 - u)), add(mul(v, 3 * u * u - 4 * u + 1), mul(w, 3 * u * u - 2 * u))),
      );
      const h = (1 - u) * fraction(i) + u * fraction(i + 1);
      const long = reject(mix(axis(i), axis(i + 1), u), forward);
      if (!parallel) parallel = frame(forward)[0];
      let across = reject(parallel, forward);
      if (dot(across, across) < 0.5) across = frame(forward)[0];
      if (dot(long, long) > 0.9) {
        across = unit(mix(across, dot(across, long) < 0 ? mul(long, -1) : long, h * 0.8));
      }
      parallel = across;
      const outer = unit(cross(across, forward));
      const thickness = thin ? 0.26 : 0.475 - h * 0.135,
        breadth = thin ? 0.26 : 0.475 + h * 1.02;
      const residue = chain[u < 0.5 ? i : i + 1],
        kind = color(residue);
      let start;
      for (let j = 0; j < m; j++) {
        const cs = cos((tau * j) / m),
          sn = sin((tau * j) / m);
        const dir = unit(add(mul(across, cs / breadth), mul(outer, sn / thickness)));
        const pos = add(center, add(mul(across, cs * breadth), mul(outer, sn * thickness)));
        const k = b.point(pos, dir, kind, residue.ca.id);
        if (!j) start = k;
      }
      if (last !== -1) b.band(last, start, m);
      else b.ball(center, thickness, kind, residue.ca.id);
      if (z === (n - 1) * steps) b.ball(center, thickness, kind, residue.ca.id);
      last = start;
    }
  }
  // The head groups and tails give scale and orientation. Leave a viewing gap
  // through the front and a generous exclusion zone around all resolved atoms.
  let lipids;
  function withMembrane(m) {
    if (!lipids) {
      const b = batch();
      membrane(b);
      lipids = b.finish();
    }
    const join = (a, b) => {
      const out = new a.constructor(a.length + b.length);
      out.set(a);
      out.set(b, a.length);
      return out;
    };
    // Put the reusable bilayer first. It needs no index remapping on a sugar change.
    const indices = join(lipids.indices, m.indices),
      shift = lipids.vertices.length / 8;
    for (let i = lipids.indices.length; i < indices.length; i++) indices[i] += shift;
    return {
      indices,
      vertices: join(lipids.vertices, m.vertices),
      spheres: join(lipids.spheres, m.spheres),
      wires: m.wires,
    };
  }
  function membrane(b) {
    let seed = 7214132;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (const sign of [-1, 1]) {
      for (let i = -10; i <= 10; i++)
        for (let j = -9; j <= 9; j++) {
          const x = 5.6 * i + 2.8 * (j % 2) + next() - 0.5,
            z = j * 5 + next() - 0.5;
          const radius = hypot(x, z);
          if (radius > 51 || radius < 30 || (z > 9 && abs(x) < 27)) continue;
          const y = (17.8 + 1.1 * cos(x / 9) * sin(z / 8) + 0.8 * next()) * sign;
          const center = [x, y, z];
          b.ball(center, 2.03 + next() * 0.25, next() < 0.7 ? K.crown : K.lipid);
          const joint = [x + 0.8 * next(), y - 3 * sign, z + 0.75 * next()];
          b.ball(joint, 1.16, K.neck);
          b.segment(center, joint, 0.94, K.neck, 0, 6);
          for (const side of [-1, 1]) {
            let prev = joint;
            for (let k = 1; k <= 3; k++) {
              const target = [
                x + side * (1.13 + 0.64 * next()) + sin(z * 0.18 + k * 0.71),
                joint[1] * (1 - k * 0.306),
                z + side * (0.55 + 0.58 * next()) + cos(x * 0.19 + k),
              ];
              b.segment(prev, target, 0.61, K.tail, 0, 5);
              b.ball(target, 0.61, K.tail);
              prev = target;
            }
          }
        }
    }
  }
  function sticks(b, atoms, links, tone, radius, rod) {
    for (const a of atoms) b.ball(a.p, (radius * vdw[a.el]) / 1.65, tone(a), a.id);
    for (const [a, c] of links) {
      const mid = mix(a.p, c.p, 0.5);
      b.segment(a.p, mid, rod, tone(a), a.id, 10);
      b.segment(mid, c.p, rod, tone(c), c.id, 10);
    }
  }
  function sugar(b, q, pk, form, mode, overlay) {
    const overview = mode === 'whole';
    const shade = (a) =>
      a.name === 'O1' && q.i === 0 ? K.mark : a.el === 'O' ? K.sweet : q.i === 0 && form ? K.beta : K.sugar;
    sticks(b, pk.sugar, pk.links, shade, overview ? 0.91 : 0.49, overview ? 0.36 : 0.174);
    if (overlay && q.i === 0 && !overview) {
      const other = q.rings[1 - form];
      const c = form ? K.alpha : K.beta;
      for (const [a, d] of other.bonds) b.segment(a.p, d.p, 0.061, c, a.id);
      for (const a of other.atoms) b.ball(a.p, a.name === 'O1' ? 0.26 : 0.104, c, a.id);
    }
  }
  function pocket(b, q, pk, v) {
    const focus = pk.contacts[v.contact] || pk.contacts[0];
    const residues = new Set(pk.contacts.map((z) => z.b.n));
    for (const { r, gap } of pk.near) {
      const featured = r.n === focus.b.n,
        active = residues.has(r.n);
      if (!active && gap > 4.8) continue;
      if (v.isolate && !featured) continue;
      if (!active) {
        for (const a of r.atoms) b.ball(a.p, 0.235, K.dusk, a.id);
        for (const [a, d] of r.bonds) b.segment(a.p, d.p, 0.095, K.dusk, a.id, 6);
        continue;
      }
      const tone = (a) => (a.el === 'C' ? (featured ? K.target : K.carbon) : atomColor[a.el]);
      sticks(b, r.atoms, r.bonds, tone, featured ? 0.385 : 0.316, featured ? 0.146 : 0.112);
    }
    if (v.contacts)
      for (const t of pk.contacts) {
        if (v.isolate && t.b.n !== focus.b.n) continue;
        const selected = t === focus;
        b.dash(t.a.p, t.b.p, selected ? 0.063 : 0.03, selected ? K.match : K.sky, t.b.id);
      }
    if (v.water) for (const a of q.waters) b.ball(a.p, 0.36, K.water, a.id);
    if (v.map && q.i === 0) for (const [a, c] of G.contours(v.sigma)) b.wire(a, c, K.sky);
  }
  function build(v) {
    const b = batch(),
      q = G.pose(v.i),
      pk = G.pocket(v.i, v.form);
    const overview = v.mode === 'whole';
    if (overview) {
      const tone = (r) =>
        r.n === v.highlight
          ? K.match
          : r.tm === v.tm && v.tm
            ? K.target
            : r.n <= 236
              ? r.helical
                ? K.first
                : K.firstCoil
              : r.helical
                ? K.second
                : K.secondCoil;
      if (v.space) {
        for (const a of q.protein)
          b.ball(a.p, vdw[a.el], a.el === 'C' ? tone(q.by[a.n]) : atomColor[a.el], a.id);
      } else ribbon(b, q.chain, tone);
    } else if (v.mode === 'pair') {
      const cmp = G.compare(v.i);
      const helix = v.tm || 7;
      const selected = (r) => r.tm === helix;
      const pos = v.i === 1 ? K.first : K.second;
      const tone = (r) => (selected(r) ? pos : r.tm === 1 ? K.m1 : K.soft);
      if (!v.isolate) ribbon(b, q.chain, tone);
      else {
        const spans = new Set([helix, q.by[v.a].tm, q.by[v.b].tm]);
        for (const tm of spans)
          if (tm)
            ribbon(
              b,
              q.chain.filter((r) => r.tm === tm),
              tone,
            );
        // A measured residue in a linker still needs its local trace.
        if (spans.has(0)) {
          let loop = [];
          for (const r of q.chain) {
            if (!r.tm && (Math.abs(r.n - v.a) <= 4 || Math.abs(r.n - v.b) <= 4)) loop.push(r);
            else if (loop.length) {
              ribbon(b, loop, tone);
              loop = [];
            }
          }
          ribbon(b, loop, tone);
        }
      }
      if (v.reference && v.i !== 1) {
        const ref = G.pose(1);
        ribbon(b, ref.chain.filter(selected), () => K.target, true);
        for (const r of q.chain.filter(selected)) {
          if (cmp.lengths[r.n - 3] < 0.55) continue;
          b.segment(ref.by[r.n].ca.p, r.ca.p, 0.069, K.match, r.ca.id, 6);
        }
      }
      const a = q.by[v.a]?.ca,
        b2 = q.by[v.b]?.ca;
      if (a && b2) {
        b.dash(a.p, b2.p, 0.116, K.match);
        for (const x of [a, b2]) b.ball(x.p, 0.76, K.match, x.id);
      }
    } else pocket(b, q, pk, v);
    if (v.mode !== 'pair' || v.showSugar) sugar(b, q, pk, v.form, v.mode, v.overlay);
    const scene = b.finish();
    return overview && v.membrane ? withMembrane(scene) : scene;
  }
  S.Glut3Mesh = Object.freeze({ K, colors, build, batch, palette, vdw, ribbon });
})(globalThis.HWMStudio);
