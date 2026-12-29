/* Paths in reference millimetres inside the BodyParts3D 3.0 trachea and bronchi.
 * Terminal counts are for this illustration only. Relative lobar weights come
 * from the neutral display deformation. The tracer clock is intentionally slow.
 * See tools/atlas/AIRWAY.md for the assumptions and containment checks. */
(function (S) {
  'use strict';
  const D = S.AirwayData,
    L = S.Lung;
  const slow = 1 / 50,
    spacing = 0.00042;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function unpack() {
    const binary = atob(D.tree);
    if (binary.length !== D.nodes * 12) throw Error('Airway data');
    const v = new DataView(Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer);
    const nodes = [];
    for (let i = 0; i < D.nodes; i++) {
      const read = (j) => v.getInt16(i * 12 + j * 2, true);
      const up = read(0),
        lobe = read(5);
      if ((i === 0 ? up !== -1 : up < 0 || up >= i) || lobe < -1 || lobe >= 5 || read(4) <= 0)
        throw Error('Airway topology');
      nodes.push({
        id: i,
        up,
        x: read(1) / 100,
        y: D.y + read(2) / 100,
        z: read(3) / 100,
        r: read(4) / 100,
        lobe,
        weight: 0,
        cost: 0,
        distance: 0,
        branchCount: 0,
        mask: 0,
      });
    }
    return nodes;
  }
  // Optional volume-filling illustration. Its indices follow all 2,010
  // reference points. The parent asset remains immutable and usable alone.
  function extend(nodes) {
    const d = S.AirwayDistalData;
    const binary = atob(d.tree),
      v = new DataView(Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer);
    if (d.parents !== nodes.length || binary.length !== 8 * d.sizes.reduce((a, b) => a + b, 0))
      throw Error('Distal size');
    let offset = 0;
    const read = () => {
      const a = v.getInt16(offset, true);
      offset += 2;
      return a;
    };
    d.sizes.forEach((count, lobe) => {
      for (let i = 0; i < count; i++) {
        const id = nodes.length,
          up = read();
        if (up < 1 || up >= id) throw Error('Invalid branch');
        nodes[up].lobe = -1;
        nodes.push({
          id,
          up,
          x: read() / 100,
          y: d.y + read() / 100,
          z: read() / 100,
          r: 0,
          lobe,
          weight: 0,
          cost: 0,
          distance: 0,
          branchCount: 0,
          mask: 0,
        });
      }
    });
  }
  function prepare(cal, fine = false) {
    if (cal.mode !== 'free' || cal.shares.length !== 5) throw Error('Use the neutral display frame');
    const nodes = unpack();
    if (fine) extend(nodes);
    const counts = [0, 0, 0, 0, 0];
    for (const a of nodes) if (a.lobe >= 0) counts[a.lobe]++;
    const fields = new Float32Array(nodes.length * 4);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const a = nodes[i];
      L.field(cal.a, a.x, a.y, a.z, fields, 4 * i);
      if (a.lobe >= 0) {
        a.mask = 1 << a.lobe;
        a.weight = cal.shares[a.lobe] / counts[a.lobe];
        a.branchCount = 1;
      }
      if (!a.mask || !(a.weight > 0)) throw Error('Disconnected airway');
      if (i >= D.nodes) a.r = 0.225 * Math.cbrt(a.branchCount);
      if (a.up >= 0) {
        const b = nodes[a.up];
        b.mask |= a.mask;
        b.weight += a.weight;
        b.branchCount += a.branchCount;
      }
    }
    if (Math.abs(nodes[0].weight - 1) > 1e-8) throw Error('Flow shares do not sum to one');
    const paths = [],
      tips = nodes.filter((a) => a.lobe >= 0);
    for (const a of nodes.slice(1)) {
      const b = nodes[a.up];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      a.distance = b.distance + d;
      // Frustum in mm³, scaled by the share routed through the child.
      // Cost is cumulative whole-tree volume for the tracer animation.
      const r = a.id >= D.nodes ? Math.min(b.r, a.r * 1.5) : b.r;
      const dv = (Math.PI * d * (a.r * a.r + r * r + a.r * r)) / 3e6;
      a.cost = b.cost + dv / a.weight;
    }
    let total = 0,
      limit = 0;
    for (const tip of tips) {
      const ids = [];
      for (let i = tip.id; i >= 0; i = nodes[i].up) ids.push(i);
      ids.reverse();
      total += tip.weight;
      limit = Math.max(limit, tip.cost);
      paths.push({ ids, cdf: total, tip });
    }
    return { nodes, paths, fields, cal, limit, counts, fine };
  }
  // Use the same material coordinates, stretch, camera and origin as the mesh.
  // A projected coordinate has a third (camera-depth) component even in Canvas 2D.
  function project(tree, cal, volume, cam, origin, out) {
    const { nodes, fields } = tree;
    const f = L.frame(cal, volume),
      q = [0, 0, 0],
      p = out?.length === nodes.length * 3 ? out : new Float32Array(nodes.length * 3);
    const { m, width, height, scale } = cam;
    for (let i = 0, j = 0; i < nodes.length; i++, j += 3) {
      const a = nodes[i];
      L.point(a.x, a.y, a.z, fields, i * 4, f, q);
      const x = q[0] - origin[0],
        y = q[1] - origin[1],
        z = q[2] - origin[2];
      p[j] = width * 0.5 + scale * (x * m[0] + y * m[3] + z * m[6]);
      p[j + 1] = height * 0.5 - scale * (x * m[1] + y * m[4] + z * m[7]);
      p[j + 2] = x * m[2] + y * m[5] + z * m[8];
    }
    return p;
  }
  // In a tapered segment the volume fraction is cubic in the distance
  // fraction. The inverse avoids subtraction of almost equal radii.
  function fill(a, b, t) {
    const r = a + t * (b - a);
    return t * (a * a + a * r + r * r) / (a * a + a * b + b * b);
  }
  function advance(a, b, f) {
    if (f <= 0 || f >= 1 || a === b) return f;
    const r = Math.cbrt((1 - f) * a ** 3 + f * b ** 3);
    return f * (a * a + a * b + b * b) / (a * a + a * r + r * r);
  }
  function locate(nodes, ids, v, tapered = false) {
    let lo = 0,
      hi = ids.length - 1;
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1;
      if (v < nodes[ids[k]].cost) hi = k;
      else lo = k;
    }
    const a = nodes[ids[lo]],
      b = nodes[ids[hi]];
    const f = clamp((v - a.cost) / (b.cost - a.cost), 0, 1);
    return { k: lo, t: tapered ? advance(a.r, b.r, f) : f, a: a.id, b: b.id };
  }
  function select(paths, value) {
    let a = 0,
      b = paths.length - 1;
    while (a < b) {
      const k = (a + b) >> 1;
      if (value < paths[k].cdf) b = k;
      else a = k + 1;
    }
    return paths[a];
  }
  // Frame-rate independent. A marker uses one root-to-tip itinerary throughout.
  // Every cross section receives the same weighted sequence in volume space.
  function markers(tree, volume, active, emit, transport = null) {
    const { paths, limit, nodes } = tree;
    const progress = transport ? transport.progress : volume * slow;
    const start = Math.floor(progress / spacing) + 1,
      stop = Math.ceil((progress + limit) / spacing);
    for (let i = start; i < stop; i++) {
      const color = (i + 0.5) * 0.6180339887498949;
      const path = select(paths, color - Math.floor(color)),
        d = i * spacing - progress;
      if (d >= path.tip.cost || (active >= 0 && path.tip.lobe !== active)) continue;
      emit(path, d, locate(nodes, path.ids, d, !!transport), i);
    }
  }
  function nearest(tree, p, x, y, radius, active = -1) {
    let winner = null,
      best = radius * radius;
    for (let i = 1; i < tree.nodes.length; i++) {
      const a = tree.nodes[i],
        k = i * 3,
        j = a.up * 3;
      if (active >= 0 && !(a.mask & (1 << active))) continue;
      const dx = p[k] - p[j],
        dy = p[k + 1] - p[j + 1];
      const t = clamp(((x - p[j]) * dx + (y - p[j + 1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = (x - p[j] - t * dx) ** 2 + (y - p[j + 1] - t * dy) ** 2;
      if (d < best) {
        best = d;
        winner = a;
      }
    }
    return winner;
  }
  function branch(tree, id) {
    const route = [];
    for (let j = id; j > 0; j = tree.nodes[j].up) route.push(j);
    return route;
  }
  S.AirwayRoutes = Object.freeze({ slow, spacing, prepare, project, fill, advance, locate, markers, nearest, branch });
})(globalThis.HWMStudio);
