/* A common deformation for BodyParts3D 3.0 lobes, airways and vessels.
 * The calibration is for the increase in enclosed volume. Neither the
 * volume of the surface at rest nor the axis lengths are measured FRC.
 * Adapted MR spirometry summaries from Barrau et al., CC BY 4.0.
 * See tools/evidence/README.md and docs/14-world-state.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const { imaging: study } = S.BreathData;
  const RADIAL = 0.42;
  const LIMIT = 3000;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const clip = (v, a, b) => Math.min(b, Math.max(a, v));
  const weights = [2, 3, 4, 0, 1].map((i) => study.lobes[i][0]);
  const total = sum(weights);

  function breath(rate, depth, inspiratory = 0.41) {
    if (
      ![rate, depth, inspiratory].every(Number.isFinite) ||
      rate <= 0 ||
      depth <= 0 ||
      inspiratory <= 0 ||
      inspiratory >= 1
    )
      throw new RangeError('breath');
    return { rate, depth, inspiratory, seconds: 60 / rate, ventilation: (rate * depth) / 1000 };
  }
  function sample(b, t) {
    const phase = t - Math.floor(t);
    const rising = phase < b.inspiratory;
    const segment = rising ? b.inspiratory : 1 - b.inspiratory;
    const time = (rising ? phase : 1 - phase) / segment;
    const angle = Math.PI * clip(time, 0, 1);
    const fraction = 0.5 - 0.5 * Math.cos(angle);
    const flow = ((rising ? 1 : -1) * Math.PI * Math.sin(angle) * b.depth) / (2 * segment * b.seconds);
    return { rising, fraction, volume: fraction * b.depth, flow };
  }

  // The anterior-posterior coordinate in this atlas, in metres. A coronal plane here
  // splits the resting mesh into two equal-volume regions (within 0.02%
  // at either resolution). It moves with the same material during inhalation.
  const PLANE = -0.007785;
  function posterior(v, f) {
    // Project onto x,z. The added cap on a constant-z plane contributes
    // nothing to integral(y * normal_y dArea). Clip each crossing facet
    // and integrate its linear y by the three barycentric weights.
    const w = new Float64Array(v.length / 3);
    for (let i = 0; i < f.length; i += 3) {
      let a = f[i],
        b = f[i + 1],
        c = f[i + 2];
      const za = v[a * 3 + 2],
        zb = v[b * 3 + 2],
        zc = v[c * 3 + 2];
      const pa = za < PLANE,
        pb = zb < PLANE,
        pc = zc < PLANE;
      const n = Number(pa) + Number(pb) + Number(pc);
      if (!n) continue;
      const unit = (((zb - za) * (v[3 * c] - v[3 * a]) - (zc - za) * (v[3 * b] - v[3 * a])) * 1000) / 6;
      if (n > 1) {
        w[a] += unit;
        w[b] += unit;
        w[c] += unit;
        if (n === 3) continue;
      }
      // Isolate the vertex on its own side of the plane.
      if (pa === pb) {
        const swap = a;
        a = c;
        c = swap;
      } else if (pa === pc) {
        const swap = a;
        a = b;
        b = swap;
      }
      const z = v[3 * a + 2],
        j = (PLANE - z) / (v[3 * b + 2] - z),
        k = (PLANE - z) / (v[3 * c + 2] - z);
      const tri = unit * j * k * (n === 1 ? 1 : -1);
      w[a] += tri * (3 - j - k);
      w[b] += tri * j;
      w[c] += tri * k;
    }
    return w;
  }
  // For a fixed x,z projection the signed volume of an indexed closed
  // surface is exactly linear in the y coordinates, including the motion
  // of the fissures. Compute each y coefficient just once.
  // The reference geometry is immutable. Keep one immutable set of
  // integrals per decoded mesh, independent of pose, resolution switches
  // and subsequent model construction. Never key by lobe number alone.
  const integrals = new WeakMap();
  function surface(geometry) {
    if (integrals.has(geometry)) return integrals.get(geometry);
    const { positions: v, indices: f } = geometry;
    const w = new Float64Array(v.length / 3);
    for (let i = 0; i < f.length; i += 3) {
      const a = 3 * f[i],
        b = 3 * f[i + 1],
        c = 3 * f[i + 2];
      // Input positions are metres. The derivative has units mL/mm.
      w[f[i]] += ((v[b + 2] * v[c] - v[b] * v[c + 2]) * 1000) / 6;
      w[f[i + 1]] += ((v[c + 2] * v[a] - v[c] * v[a + 2]) * 1000) / 6;
      w[f[i + 2]] += ((v[a + 2] * v[b] - v[a] * v[b + 2]) * 1000) / 6;
    }
    const coefficients = [0, 0, 0, 0, 0];
    const back = posterior(v, f);
    const pc = [0, 0, 0, 0, 0];
    let base = 0,
      posteriorBase = 0;
    for (let i = 0; i < w.length; i++) {
      const x = v[3 * i] * 1000,
        y = v[3 * i + 1] * 1000,
        z = v[3 * i + 2] * 1000;
      const q = 1455 - y,
        side = 0.5 - 0.5 * Math.tanh(x / 22),
        anterior = (z - 15) / 90;
      const under = -160 - 1.4 * (z - 15);
      const hinge = soft(under + q) - soft(under);
      const right = -w[i] * side,
        left = -w[i] * (1 - side);
      base += w[i] * (y - 1320);
      coefficients[0] += right * q;
      coefficients[1] += right * q * anterior;
      coefficients[2] += right * hinge;
      coefficients[3] += left * q;
      coefficients[4] += left * q * anterior;
      posteriorBase += back[i] * (y - 1320);
      const br = -back[i] * side,
        bl = -back[i] * (1 - side);
      pc[0] += br * q;
      pc[1] += br * q * anterior;
      pc[2] += br * hinge;
      pc[3] += bl * q;
      pc[4] += bl * q * anterior;
    }
    if (base < 100 || !Number.isFinite(base)) throw new Error('lung surface');
    const result = Object.freeze({
      base,
      coefficients: Object.freeze(coefficients),
      posteriorBase,
      pc: Object.freeze(pc),
    });
    integrals.set(geometry, result);
    return result;
  }
  const soft = (x) => 14 * Math.log1p(Math.exp(x / 14));
  const logistic = (x) => 1 / (1 + Math.exp(-x / 14));
  function solve(rows) {
    const a = rows.map((r) => r.slice()),
      n = a.length;
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let i = col + 1; i < n; i++) if (Math.abs(a[i][col]) > Math.abs(a[pivot][col])) pivot = i;
      [a[col], a[pivot]] = [a[pivot], a[col]];
      const x = a[col][col];
      if (!Number.isFinite(x) || Math.abs(x) < 1e-9) throw new Error('lung calibration');
      for (let k = col; k <= n; k++) a[col][k] /= x;
      for (let i = 0; i < n; i++)
        if (i !== col) {
          const q = a[i][col];
          for (let j = col; j <= n; j++) a[i][j] -= q * a[col][j];
        }
    }
    return a.map((row) => row[n]);
  }

  // The supine case constrains five lobar changes simultaneously. Its
  // anterior-posterior gradient is a result. In prone we have no lobar
  // targets. Fit the reported whole-lung gradient and total volume only.
  function calibrate(lobes, mode) {
    const base = sum(lobes.map((l) => l.base));
    const posteriorBase = sum(lobes.map((l) => l.posteriorBase));
    let a;
    if (mode === 'supine')
      a = solve(
        lobes.map(({ base: b, coefficients }, i) => [...coefficients, (base * weights[i]) / total - RADIAL * b]),
      );
    else if (mode === 'prone') {
      // Interpret "15% higher" as a ratio of mean volume increments
      // in equal volumes. This is a geometric rendering constraint.
      const relative = 1 + study.gravity[1][0] / 100;
      const postTarget = (base * posteriorBase) / (posteriorBase + relative * (base - posteriorBase));
      function row(key, target) {
        return [
          sum(lobes.map((l) => l[key][0] + l[key][3])),
          sum(lobes.map((l) => l[key][1] + l[key][4])),
          target,
        ];
      }
      const [b, c] = solve([
        row('coefficients', base * (1 - RADIAL)),
        row('pc', postTarget - RADIAL * posteriorBase),
      ]);
      a = [b, c, 0, b, c];
    } else {
      a = [1, 0, 0, 1, 0];
      const current = sum(lobes.map((l) => sum(l.coefficients.map((v, j) => v * a[j]))));
      a = a.map((x) => (x * (1 - RADIAL) * base) / current);
    }
    const shares = lobes.map((l) => (RADIAL * l.base + sum(l.coefficients.map((v, i) => v * a[i]))) / base);
    if (shares.some((v) => !Number.isFinite(v) || v < 0) || Math.abs(sum(shares) - 1) > 1e-8)
      throw new Error('lobar volumes');
    const posteriorShare =
      (RADIAL * posteriorBase + sum(lobes.map((l) => sum(l.pc.map((v, i) => v * a[i]))))) / base;
    const posteriorRatio = (posteriorShare * (base - posteriorBase)) / ((1 - posteriorShare) * posteriorBase);
    return { a, base, shares, mode, posteriorBase, posteriorShare, posteriorRatio };
  }
  function field(a, x, y, z, out, index = 0) {
    // Vertical displacement and its spatial derivatives. Smooth transition
    // across the mediastinum, continuous at every surface interface.
    const q = Math.max(0, 1455 - y),
      h = Math.tanh(x / 22),
      r = 0.5 - 0.5 * h;
    const w = (z - 15) / 90,
      u = -160 - 1.4 * (z - 15);
    const right = a[0] + a[1] * w,
      left = a[3] + a[4] * w;
    const aR = right * q + a[2] * (soft(u + q) - soft(u));
    const aL = left * q;
    out[index] = r * aR + (1 - r) * aL;
    out[index + 1] = (-(1 - h * h) * (aR - aL)) / 44;
    out[index + 2] = q > 0 ? r * (right + a[2] * logistic(u + q)) + (1 - r) * left : 0;
    out[index + 3] = ((r * a[1] + (1 - r) * a[4]) * q) / 90 - 1.4 * r * a[2] * (logistic(u + q) - logistic(u));
    return out;
  }
  function frame(cal, volume) {
    const delta = clip(volume, 0, LIMIT);
    const area = 1 + (RADIAL * delta) / cal.base;
    return { radius: Math.sqrt(area), shift: delta / (area * cal.base), delta };
  }
  function point(x, y, z, f, j, { radius, shift }, out) {
    out[0] = x * radius;
    out[1] = y - shift * f[j];
    out[2] = (z + 39) * radius - 39;
    return out;
  }
  // A material coordinate for an illustrative inhalation pulse. Compute
  // distances on the fixed parent triangles once. On a folded branch,
  // straight-line distance from the carina can decrease downstream.
  // Each parent corner is shared by all four-child refinements.
  const paths = new WeakMap();
  function routes(base, trachea) {
    if (paths.has(base)) return paths.get(base);
    const { positions: p, indices: f } = base.geometry;
    const n = base.count;
    const links = new Int32Array(n).fill(-1);
    const next = new Int32Array(f.length);
    const distance = new Float64Array(n).fill(Infinity);
    const queue = new Uint32Array(n),
      pending = new Uint8Array(n);
    let start = 0,
      end = 0;
    // Each incidence links a vertex to both neighbours in this triangle.
    // There can be at most n entries waiting for relaxation at any time.
    for (let i = 0; i < f.length; i++) {
      next[i] = links[f[i]];
      links[f[i]] = i;
    }
    function relax(i, d) {
      if (d >= distance[i]) return;
      distance[i] = d;
      if (!pending[i]) {
        pending[i] = 1;
        queue[end++ % n] = i;
      }
    }
    for (let i = 0; i < n; i++) {
      const y = p[3 * i + 1] * 1000;
      if (trachea) {
        if (y >= 1490) relax(i, Math.max(0, 1495 - y));
      } else {
        // Separate right and left components start near the bifurcation.
        // Join to the displayed length of the trachea in atlas mm.
        const d = Math.hypot(p[3 * i] * 1000, y - 1384, p[3 * i + 2] * 1000 + 5);
        if (d < 12) relax(i, 112 + d);
      }
    }
    while (start < end) {
      const a = queue[start++ % n],
        j = a * 3;
      pending[a] = 0;
      for (let k = links[a]; k >= 0; k = next[k]) {
        const offset = k - (k % 3);
        for (let r = offset; r < offset + 3; r++) {
          if (k === r) continue;
          const b = f[r],
            u = b * 3;
          if (distance[b] <= distance[a]) continue;
          const x = p[j] - p[u],
            y = p[j + 1] - p[u + 1],
            z = p[j + 2] - p[u + 2];
          relax(b, distance[a] + 1000 * Math.sqrt(x * x + y * y + z * z));
        }
      }
    }
    const values = Float32Array.from(distance, (v) => (Number.isFinite(v) ? v : -1));
    paths.set(base, values);
    return values;
  }
  function airwayPath(mesh) {
    const { batch, base } = mesh;
    const dist = routes(base, mesh.id === 5);
    if (batch.count === base.count) return dist;
    if (paths.has(batch)) return paths.get(batch);
    // For each split face the first three children preserve opposite
    // corner indices. Average the two endpoint values at each midpoint.
    const f = batch.geometry.indices;
    const result = new Float32Array(batch.count).fill(-1);
    result.set(dist);
    const size = base.geometry.indices.length;
    if (f.length !== 4 * size) throw Error('Unexpected airway subdivision');
    for (let i = 0; i < size; i += 3) {
      const a = f[i],
        b = f[size + i + 1],
        c = f[2 * size + i + 2];
      if (dist[a] < 0 || dist[b] < 0 || dist[c] < 0) continue;
      result[f[i + 1]] = (dist[a] + dist[b]) * 0.5;
      result[f[i + 2]] = (dist[a] + dist[c]) * 0.5;
      result[f[size + i + 2]] = (dist[b] + dist[c]) * 0.5;
    }
    paths.set(batch, result);
    return result;
  }
  function model(reduced = false, study = S.AtlasRenderer.pulmonaryStudy()) {
    const meshes = study.parts.map((p, id) => ({
      id,
      key: p.key,
      name: p.name,
      ko: p.ko,
      fma: p.fma,
      base: study.motion.get(p.group),
      batch: (reduced ? study.motion : study.groups).get(p.group),
    }));
    const lobes = meshes.slice(0, 5).map((m) => surface(m.batch.geometry));
    const cache = new Map();
    return {
      meshes,
      lobes,
      setup(mode = 'free') {
        if (!cache.has(mode)) cache.set(mode, calibrate(lobes, mode));
        return cache.get(mode);
      },
    };
  }
  S.Lung = Object.freeze({ model, airwayPath, sample, breath, frame, point, field, study, LIMIT });
})(globalThis);
