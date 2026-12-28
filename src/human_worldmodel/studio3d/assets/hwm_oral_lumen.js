/* Magnified composition of bladder glucose in the original 3D lumen.
 * A dot is 1/200 of the represented mass, not a molecule or a measured
 * location. Its origin is a stratified draw from the formation ledger. */
(function (S) {
  'use strict';
  const count = 200;
  let shared;
  function radical(i, base) {
    let z = 0;
    for (let s = 1 / base; i > 0; i = Math.floor(i / base), s /= base) z += s * (i % base);
    return z;
  }
  // Quasi-uniform positions in the unscaled, closed reference. Reuse
  // them under the same affine volume change as the wall and cavity.
  function cloud(src) {
    const radius = S.VoidMesh.shellRadius(src);
    const density = [];
    for (let i = 1; i < 10000 && density.length < count; i++) {
      const p = [2, 3, 5].map(
        (base, k) => src.min[k] + radical(i, base) * (src.max[k] - src.min[k]) - src.center[k],
      );
      if (radius(...p) > 0.913) continue;
      if (density.some((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < 17)) continue;
      density.push(p);
    }
    if (density.length !== count) throw RangeError('Bladder mark positions');
    return density;
  }

  // Rebuild the visible silhouette of the inner shell after projection.
  // Each undirected edge has two oppositely oriented incident triangles.
  function geometry() {
    if (shared) return shared;
    const src = S.Urinary.reference(),
      f = src.faces;
    const relative = src.xyz.map((value, i) => value - src.center[i % 3]);
    const opposites = new Map(),
      edges = [];
    const n = relative.length / 3;
    for (let i = 0; i < f.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = f[i + j],
          b = f[i + ((j + 1) % 3)];
        const other = opposites.get(b * n + a);
        if (other == null) opposites.set(a * n + b, i / 3);
        else {
          edges.push(a, b, i / 3, other);
          opposites.delete(b * n + a);
        }
      }
    if (opposites.size) throw Error('Unclosed lumen');
    return (shared = { relative, points: cloud(src), faces: f, edges: Uint32Array.from(edges) });
  }

  function project(projection, state, pose, top = 0) {
    const center = state.center.map((x) => x / 1000),
      bone = pose?.bones.subarray(0, 8);
    const at = (p) => projection.project(bone ? S.ReachRig.point(bone, p) : p);
    const origin = at(center);
    const axes = state.scale.map((s, k) => {
      const q = center.slice();
      q[k] += (s * state.inner) / 1000;
      return at(q).map((v, j) => v - origin[j]);
    });
    origin[1] -= top;
    const coordinate = (k, a, b, c) => origin[k] + a * axes[0][k] + b * axes[1][k] + c * axes[2][k];
    const { relative: v, points, edges, faces: f } = geometry();
    const xy = new Float64Array((v.length * 2) / 3);
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let i = 0, j = 0; i < v.length; i += 3) {
      const x = coordinate(0, v[i], v[i + 1], v[i + 2]),
        y = coordinate(1, v[i], v[i + 1], v[i + 2]);
      xy[j++] = x;
      xy[j++] = y;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const face = new Uint8Array(f.length / 3);
    for (let i = 0; i < f.length; i += 3) {
      const a = 2 * f[i],
        b = 2 * f[i + 1],
        c = 2 * f[i + 2];
      face[i / 3] = +((xy[b] - xy[a]) * (xy[c + 1] - xy[a + 1]) > (xy[b + 1] - xy[a + 1]) * (xy[c] - xy[a]));
    }
    const outgoing = new Map();
    for (let j = 0; j < edges.length; j += 4) {
      const front = face[edges[j + 2]];
      if (front === face[edges[j + 3]]) continue;
      const a = edges[j + 1 - front],
        b = edges[j + front];
      if (!outgoing.has(a)) outgoing.set(a, []);
      outgoing.get(a).push(b);
    }
    const rings = [];
    while (outgoing.size) {
      const first = outgoing.keys().next().value,
        line = [];
      let a = first;
      do {
        line.push([xy[2 * a], xy[2 * a + 1]]);
        const list = outgoing.get(a),
          b = list.pop();
        if (!list.length) outgoing.delete(a);
        a = b;
      } while (a !== first);
      rings.push(line);
    }
    const dots = points
      .map(([a, b, c], id) => ({
        id,
        x: coordinate(0, a, b, c),
        y: coordinate(1, a, b, c),
        z: coordinate(2, a, b, c),
      }))
      .sort((a, b) => a.z - b.z);
    const width = maxX - minX,
      height = maxY - minY;
    const radius = Math.max(1.4, Math.min(15, Math.sqrt(width * height) * 0.014));
    return { dots, rings, width, height, minX, minY, radius };
  }

  function composition(v, record) {
    const { t, target, tagged, sample, opening } = record;
    const delay = v.source.renal.settings.delay;
    const last = Math.max(0, t - delay);
    const total = [opening],
      marked = [0],
      other = [0];
    for (let i = 1; i <= last; i++) {
      const w = target.contribution[i];
      total.push(w * v.source.renal.excreted[i]);
      marked.push(w * v.excreted[i]);
      other.push(Math.max(0, total[i] - marked[i]));
    }
    const masses = [tagged.mg, opening, Math.max(0, sample.mg - opening - tagged.mg)];
    const assignments = [];
    const shares = masses.map((x) => (sample.mg > 0 ? (count * x) / sample.mg : 0));
    const counts = shares.map((x) => Math.floor(x));
    const order = [0, 1, 2].sort((a, b) => shares[b] - counts[b] - (shares[a] - counts[a]));
    const wanted = sample.mg > 0 ? count : 0;
    const deficit = wanted - counts[0] - counts[1] - counts[2];
    for (let i = 0; i < deficit; i++) counts[order[i]]++;
    const bins = [marked, null, other];
    for (const [k, n] of counts.entries()) {
      let j = 0,
        cum = 0;
      for (let i = 0; i < n; i++) {
        const quantile = (masses[k] * (i + 0.5)) / n;
        if (k !== 1) while (j < last && cum < quantile) cum += bins[k][++j];
        assignments.push({ kind: k, origin: j });
      }
    }
    let primary = record.peak;
    if (primary === null)
      for (let j = 1; j <= last; j++) {
        if (total[j] > 0 && (primary === null || total[j] > total[primary])) primary = j;
      }
    return {
      total,
      marked,
      other,
      last,
      delay,
      counts,
      assignments,
      primary: primary ?? 0,
      peak: Math.max(...total.slice(1), 0),
    };
  }

  const colors = [
    ['#fff8d8', '#ffd264', '#ef7f16', '#8a390e'],
    ['#e2f4ff', '#a9c4e1', '#7697b3', '#394c6c'],
    ['#deffff', '#68e1eb', '#30a3da', '#124572'],
  ];
  function draw(g, model, ledger, origin) {
    const { rings, dots, minX, minY, width, height, radius: r } = model;
    const x = minX + width * 0.47,
      y = minY + height * 0.45,
      R = Math.max(width, height) * 0.65;
    const rim = new Path2D();
    for (const ring of rings) {
      rim.moveTo(...ring[0]);
      for (let j = 1; j < ring.length; j++) rim.lineTo(...ring[j]);
      rim.closePath();
    }
    g.save();
    const liquid = g.createRadialGradient(x, y, R * 0.07, x, y, R);
    liquid.addColorStop(0, '#123a53ee');
    liquid.addColorStop(0.57, '#0b233bf4');
    liquid.addColorStop(0.73, '#0b3e53ed');
    liquid.addColorStop(1, '#76e6e9db');
    g.lineWidth = Math.min(4, r * 0.74);
    g.strokeStyle = '#dcfaff97';
    g.stroke(rim);
    g.fillStyle = liquid;
    g.fill(rim);
    g.clip(rim);
    const span = dots.at(-1).z - dots[0].z || 1;
    for (const p of dots) {
      const { id, x, y, z } = p,
        entry = ledger.assignments[id];
      if (!entry) break;
      const depth = (z - dots[0].z) / span;
      const a = r * (0.8 + 0.32 * depth),
        highlight = entry.origin === origin;
      const colorset = colors[entry.kind];
      g.globalAlpha = highlight ? 1 : 0.48 + 0.51 * depth;
      if (highlight && origin !== 0) {
        g.beginPath();
        g.arc(x, y, a * 1.65, 0, Math.PI * 2);
        g.lineWidth = Math.max(1, a * 0.27);
        g.strokeStyle = '#fffade';
        g.stroke();
      }
      const grad = g.createRadialGradient(x - 0.31 * a, y - 0.38 * a, a * 0.09, x, y, a);
      grad.addColorStop(0, colorset[0]);
      grad.addColorStop(0.36, colorset[1]);
      grad.addColorStop(0.81, colorset[2]);
      grad.addColorStop(1, colorset[3]);
      g.beginPath();
      g.arc(x, y, a, 0, Math.PI * 2);
      g.fillStyle = grad;
      g.fill();
    }
    g.globalAlpha = 1;
    g.lineWidth = r * 1.5;
    g.strokeStyle = '#82d7ef31';
    g.stroke(rim);
    g.restore();
  }
  function pick(model, ledger, x, y) {
    if (!model || !ledger?.assignments.length) return null;
    let near = null,
      d = Math.max(10, model.radius * 1.6);
    for (let i = model.dots.length - 1; i >= 0; i--) {
      const p = model.dots[i],
        delta = Math.hypot(p.x - x, p.y - y);
      if (delta < d) {
        d = delta;
        near = ledger.assignments[p.id];
      }
    }
    return near;
  }
  S.OralLumen = Object.freeze({ count, geometry, project, composition, pick, draw });
})(globalThis.HWMStudio);
