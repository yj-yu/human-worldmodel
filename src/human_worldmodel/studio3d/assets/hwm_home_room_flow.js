/* Conservative transport in the apartment. SI units internally.
 * This is a passive scalar experiment. The prescribed window circulation
 * is a hypothesis. It does not reconstruct wind or the occupant's airways. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap,
    A = S.HomeAir;
  const make = (n) => new Float64Array(n);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sum = (xs) => xs.reduce((s, x) => s + x, 0);
  const mid = (a, b) => (a + b) * 0.5;
  function axis(start, segments) {
    const faces = [start];
    for (const [end, count] of segments) {
      const a = faces.at(-1);
      for (let i = 1; i < count; i++) faces.push(mix(a, end, i / count));
      faces.push(end);
    }
    const centers = faces.slice(1).map((v, i) => mid(faces[i], v));
    const widths = faces.slice(1).map((v, i) => v - faces[i]);
    const index = (x) =>
      clamp(
        faces.findLastIndex((v) => v <= x),
        0,
        centers.length - 1,
      );
    return { faces, centers, widths, index, n: centers.length };
  }
  function geometry() {
    const [x0, z0, x1, z1] = M.extent,
      [north, middle, south] = M.walls;
    const divider = mid(north[0], north[2]);
    // Partitions have zero thickness for this calculation. They
    // block links except inside the two actual door openings.
    const transom = 2.19;
    const X = axis(x0, [
      [M.sash.origin, 7],
      [M.sash.origin + M.sash.travel, 2],
      [divider, 5],
      [x1, 6],
    ]);
    const Y = axis(0, [
      [transom, 5],
      [2.72, 1],
    ]);
    const Z = axis(z0, [
      [north[3], 7],
      [middle[1], 2],
      [middle[3], 3],
      [south[1], 2],
      [z1, 2],
    ]);
    const { n: nx } = X,
      { n: ny } = Y,
      { n: nz } = Z,
      n = nx * ny * nz;
    const x = make(n),
      y = make(n),
      z = make(n),
      volume = make(n);
    const iof = (i, j, k) => i + nx * (j + ny * k);
    const cell = (px, py, pz) => iof(X.index(px), Y.index(py), Z.index(pz));
    const from = [],
      to = [],
      dir = [],
      g = [],
      areas = [];
    function face(a, b, d, area, dist) {
      from.push(a);
      to.push(b);
      dir.push(d);
      areas.push(area);
      g.push(area / dist);
    }
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = iof(i, j, k),
            dx = X.widths[i],
            dy = Y.widths[j],
            dz = Z.widths[k];
          x[a] = X.centers[i];
          y[a] = Y.centers[j];
          z[a] = Z.centers[k];
          volume[a] = dx * dy * dz;
          if (i > 0) {
            const partition = X.faces[i] === divider;
            const door =
              y[a] < transom &&
              ((z[a] > north[3] && z[a] < middle[1]) || (z[a] > middle[3] && z[a] < south[1]));
            if (!partition || door) face(a - 1, a, 0, dy * dz, mid(dx, X.widths[i - 1]));
          }
          if (j > 0) face(a - nx, a, 1, dx * dz, mid(dy, Y.widths[j - 1]));
          if (k > 0 && !(Z.faces[k] === middle[1] && x[a] > divider))
            face(a - nx * ny, a, 2, dx * dy, mid(dz, Z.widths[k - 1]));
        }
    if (Math.abs(sum(volume) - A.volume) > 1e-8) throw Error('room volume');
    return {
      n,
      x,
      y,
      z,
      volume,
      cell,
      iof,
      X,
      Y,
      Z,
      divider,
      transom,
      from: Int16Array.from(from),
      to: Int16Array.from(to),
      dir: Uint8Array.from(dir),
      g: Float64Array.from(g),
      areas: Float64Array.from(areas),
    };
  }
  let grid;
  const mesh = () => (grid ??= geometry());
  // Tensor interpolation on the nonuniform grid. Along each axis, split
  // the containing cell at its centre. At each corner of that half-cell
  // interpolate from the incident centres, restricted to the component
  // linked by open faces at the corner. Thus opposite sides of a solid
  // wall keep separate values while two open neighbours agree at the face.
  function interpolation(t) {
    const links = Array.from({ length: t.n }, () => []);
    for (let l = 0; l < t.from.length; l++) {
      const a = t.from[l],
        b = t.to[l];
      links[a].push(b);
      links[b].push(a);
    }
    function split(grid, x, stride) {
      const i = grid.index(x),
        u = grid.centers[i],
        sign = x < u ? -1 : 1,
        j = i + sign;
      if (j < 0 || j >= grid.n) return { fraction: 0 };
      const f = grid.faces[Math.max(i, j)];
      return {
        fraction: clamp((x - u) / (f - u), 0, 1),
        weight: (f - u) / (grid.centers[j] - u),
        offset: sign * stride,
      };
    }
    return (x, y, z) => {
      if (![x, y, z].every(Number.isFinite)) throw new RangeError('probe location');
      const cell = t.cell(x, y, z);
      const axes = [split(t.X, x, 1), split(t.Y, y, t.X.n), split(t.Z, z, t.X.n * t.Y.n)];
      const weights = new Map();
      for (let mask = 0; mask < 8; mask++) {
        let basis = 1;
        for (let i = 0; i < 3; i++) {
          const f = axes[i].fraction;
          basis *= mask & (1 << i) ? f : 1 - f;
        }
        if (!basis) continue;
        const corners = new Map([[cell, 1]]);
        for (const [i, axis] of axes.entries()) {
          if (!(mask & (1 << i))) continue;
          for (const [id, w] of [...corners]) {
            corners.set(id, (1 - axis.weight) * w);
            corners.set(id + axis.offset, axis.weight * w);
          }
        }
        let sum = 0;
        const connected = new Set([cell]);
        for (const here of connected) {
          sum += corners.get(here);
          for (const k of links[here]) if (corners.has(k)) connected.add(k);
        }
        for (const id of connected) {
          const w = (basis * corners.get(id)) / sum;
          weights.set(id, (weights.get(id) || 0) + w);
        }
      }
      return [...weights];
    };
  }
  let locate;
  function stencil(x, y, z) {
    return (locate ??= interpolation(mesh()))(x, y, z);
  }
  function sample(values, weights) {
    let value = 0;
    for (const [i, w] of weights) value += values[i] * w;
    return value;
  }
  // Split the clear aperture into a lower inlet and upper outlet of
  // equal flow, weighted by face area. Project the momentum preference
  // onto the graph of open faces to remove divergence at each cell.
  function wind(room, reverse = false) {
    const t = mesh(),
      { n, x, y, z, X, Y, Z, iof, from, to, dir, g, areas } = t;
    const m = from.length,
      F = make(m),
      inlet = make(n),
      outlet = make(n);
    const vx = make(n),
      vy = make(n),
      vz = make(n);
    const { origin, travel } = M.sash;
    const width = (travel * room.opening) / 100;
    const q = ((A.exchange(room) - A.background) * A.volume) / 3600;
    const field = { F, q, inlet, outlet, vx, vy, vz, iterations: 0, residual: 0 };
    if (!q) return field;
    if (!Number.isFinite(q) || q < 0 || width <= 0 || width > travel) throw new RangeError('ventilation');
    for (let i = 0; i < X.n; i++)
      for (let j = 0; j < Y.n; j++) {
        const w = Math.max(0, Math.min(origin + width, X.faces[i + 1]) - Math.max(origin, X.faces[i]));
        const h = Math.max(0, Math.min(2.34, Y.faces[j + 1]) - Math.max(0.19, Y.faces[j]));
        const a = iof(i, j, 0);
        (y[a] < Y.faces[3] ? inlet : outlet)[a] = w * h;
      }
    const inc = q / sum(inlet),
      out = q / sum(outlet);
    const b = make(n),
      diag = make(n);
    for (let i = 0; i < n; i++) {
      inlet[i] *= inc;
      outlet[i] *= out;
      b[i] = inlet[i] - outlet[i];
      if (b[i]) vz[i] = (0.5 * b[i]) / (Y.widths[Y.index(y[i])] * X.widths[X.index(x[i])]);
    }
    // A lower jet tends to continue inside before turning. Decay its
    // preferred momentum over two metres. This length is an assumption.
    for (let e = 0; e < m; e++) {
      const i = from[e],
        j = to[e],
        w = g[e];
      diag[i] += w;
      diag[j] += w;
      if (dir[e] !== 2) continue;
      const first = i % (X.n * Y.n);
      F[e] = (inlet[first] - 0.2 * outlet[first]) * Math.exp(-(mid(z[i], z[j]) - Z.faces[0]) / 2);
      b[i] -= F[e];
      b[j] += F[e];
    }
    // Jacobi-preconditioned conjugate gradients on the Neumann
    // Laplacian. The right side has zero sum by construction.
    const p = make(n),
      r = b.slice(),
      d = make(n),
      ad = make(n);
    let norm = 0;
    for (let i = 0; i < n; i++) {
      d[i] = r[i] / diag[i];
      norm += r[i] * d[i];
    }
    for (let k = 0; k < 420; k++) {
      ad.fill(0);
      for (let e = 0; e < m; e++) {
        const i = from[e],
          j = to[e],
          v = g[e] * (d[i] - d[j]);
        ad[i] += v;
        ad[j] -= v;
      }
      let energy = 0;
      for (let i = 0; i < n; i++) energy += d[i] * ad[i];
      const alpha = norm / energy;
      let next = 0;
      for (let i = 0; i < n; i++) {
        p[i] += alpha * d[i];
        r[i] -= alpha * ad[i];
        next += (r[i] * r[i]) / diag[i];
      }
      field.iterations = k + 1;
      if (next < 1e-24 * q * q) break;
      for (let i = 0; i < n; i++) d[i] = r[i] / diag[i] + (next / norm) * d[i];
      norm = next;
    }
    const vectors = [vx, vy, vz];
    for (let e = 0; e < m; e++) {
      const i = from[e],
        j = to[e],
        v = vectors[dir[e]];
      const delta = g[e] * (p[i] - p[j]);
      F[e] += delta;
      b[i] -= delta;
      b[j] += delta;
      v[i] += (0.5 * F[e]) / areas[e];
      v[j] += (0.5 * F[e]) / areas[e];
    }
    field.residual = b.reduce((s, v) => Math.max(s, Math.abs(v)), 0);
    if (!(field.residual < 1e-10 * q)) throw new Error('room continuity');
    if (reverse) {
      field.inlet = outlet;
      field.outlet = inlet;
      for (const a of [F, vx, vy, vz]) for (let i = 0; i < a.length; i++) a[i] = -a[i];
    }
    return field;
  }
  const mean = (a) => {
    const { n, volume } = mesh();
    let total = 0;
    for (let i = 0; i < n; i++) total += volume[i] * a[i];
    return total / A.volume;
  };
  function state(ppm, pm) {
    if (!Number.isFinite(ppm) || !Number.isFinite(pm) || ppm < 0 || pm < 0)
      throw new RangeError('room state');
    const { n } = mesh();
    // A fixed sampler in each cell sees the very same timed ventilation.
    // This passive integral never removes particles from the room.
    return { co2: make(n).fill(ppm), pm: make(n).fill(pm), inspired: make(n) };
  }
  // One pair of conservative donor-cell transports on the same
  // graph. Each interior transfer is computed once and applied with
  // opposite signs. Every individual forward step has nonnegative weights.
  function transport(room, diffusion = 0.012, reverse = false) {
    const { cadr = 0 } = room;
    if (!(cadr >= 0 && cadr <= 1000 && diffusion >= 0 && diffusion <= 0.1))
      throw new RangeError('room transport');
    const P = S.HomeParticles;
    const { n, volume, from, to, g, cell } = mesh();
    const field = wind(room, reverse),
      { F, inlet, outlet } = field;
    const m = from.length,
      left = make(m),
      right = make(m);
    const exhaust = make(n),
      supply = make(n),
      entry = make(n),
      wall = make(n),
      rate = make(n);
    const filter = cell(M.cleaner.x, M.cleaner.h * 0.5, M.cleaner.z);
    for (let e = 0; e < m; e++) {
      left[e] = diffusion * g[e] + Math.max(0, F[e]);
      right[e] = diffusion * g[e] + Math.max(0, -F[e]);
      rate[from[e]] += left[e];
      rate[to[e]] += right[e];
    }
    const clean = cadr / 3600;
    for (let i = 0; i < n; i++) {
      const leak = (A.background * volume[i]) / 3600;
      exhaust[i] = leak + outlet[i];
      supply[i] = (leak + inlet[i]) * A.outside;
      entry[i] = P.penetration * leak + inlet[i];
      wall[i] = (volume[i] * P.surface) / 3600;
      rate[i] = (rate[i] + exhaust[i] + wall[i] + (i === filter ? clean : 0)) / volume[i];
    }
    const limit = Math.max(...rate);
    const full = Math.max(1, Math.ceil((60 * limit) / 0.94));
    const fullH = Float64Array.from(volume, (v) => 60 / full / v);
    const dg = make(n),
      dp = make(n),
      predG = make(n),
      predP = make(n);
    function begin(data, source, ambient, first, last, litres0 = 0, litres1 = litres0, minutes = 1) {
      if (
        !(
          minutes > 0 &&
          minutes <= 1 &&
          Number.isInteger(source) &&
          source >= 0 &&
          source < n &&
          [ambient, first, last, litres0, litres1].every((v) => Number.isFinite(v) && v >= 0)
        )
      )
        throw new RangeError('room driver');
      // Re-start the stable Heun grid at each doorway crossing so
      // each side uses its own one-sided breathing and source rates.
      const steps = Math.ceil(full * minutes),
        seconds = 60 * minutes;
      const dt = seconds / steps;
      const h = minutes === 1 ? fullH : Float64Array.from(volume, (v) => dt / v);
      const { co2, pm, inspired } = data;
      const before = inspired[source];
      const slope = (litres1 - litres0) / steps;
      const norm = (0.001 * minutes) / steps;
      let filtered = 0,
        outG = 0,
        outP = 0,
        surface = 0,
        area = 0;
      function flux(co2, pm, sourceRate) {
        const scrub = pm[filter] * clean;
        filtered += scrub;
        let gasLoss = 0,
          dustLoss = 0,
          deposit = 0;
        for (let i = 0; i < n; i++) {
          const gOut = co2[i] * exhaust[i],
            pOut = pm[i] * exhaust[i],
            deposited = pm[i] * wall[i];
          gasLoss += gOut;
          dustLoss += pOut;
          deposit += deposited;
          dg[i] = supply[i] - gOut;
          dp[i] = ambient * entry[i] - pOut - deposited;
        }
        outG += gasLoss;
        outP += dustLoss;
        surface += deposit;
        // L/min to ppm m³/s
        dg[source] += (sourceRate * 1000) / 60;
        dp[filter] -= scrub;
        for (let e = 0; e < m; e++) {
          const i = from[e],
            j = to[e],
            a = left[e],
            b = right[e];
          const gas = a * co2[i] - b * co2[j],
            dust = a * pm[i] - b * pm[j];
          dg[i] -= gas;
          dg[j] += gas;
          dp[i] -= dust;
          dp[j] += dust;
        }
      }
      // Only yield at full step boundaries. Both trajectories can reuse
      // the scratch arrays, including when they have the same opening.
      let cursor = 0;
      return function resume(deadline = Infinity) {
        // SSPRK(2,2) (Heun). Both forward steps obey the same positivity
        // restriction. Average their boundary fluxes with identical weights.
        for (let k = cursor; k < steps; k++) {
          flux(co2, pm, mix(first, last, k / steps));
          for (let i = 0; i < n; i++) {
            predG[i] = co2[i] + h[i] * dg[i];
            predP[i] = pm[i] + h[i] * dp[i];
          }
          flux(predG, predP, mix(first, last, (k + 1) / steps));
          // Second-order dense output C(u)=C0+u·b+u²·c, 0 ≤ u ≤ 1.
          // Its midpoint Bézier control is (C0 + predictor)/2, so it
          // stays nonnegative. Integrate C(u) times a linear breathing
          // rate exactly, including the cubic term. L × µg/m³ → µg.
          const v = litres0 + k * slope;
          const m0 = norm * (v + slope / 2),
            m1 = norm * (v / 2 + slope / 3),
            m2 = norm * (v / 3 + slope / 4);
          for (let i = 0; i < n; i++) {
            co2[i] = 0.5 * (co2[i] + predG[i] + h[i] * dg[i]);
            const a = pm[i],
              b = predP[i] - a,
              c = 0.5 * (h[i] * dp[i] - b);
            inspired[i] += m0 * a + m1 * b + m2 * c;
            if (i === source) area += a + 0.5 * b + c / 3;
            pm[i] = a + b + c;
          }
          if (deadline !== Infinity && (k & 7) === 7 && k + 1 < steps && performance.now() >= deadline) {
            cursor = k + 1;
            return null;
          }
        }
        cursor = steps;
        return {
          emitted: mid(first, last) * 1000 * minutes,
          gasIn: sum(supply) * seconds,
          gasOut: outG * (dt / 2),
          dustIn: sum(entry) * ambient * seconds,
          dustOut: outP * (dt / 2),
          deposited: surface * (dt / 2),
          filtered: filtered * (dt / 2),
          near: area / steps,
          passed: inspired[source] - before,
        };
      };
    }
    const advance = (...args) => begin(...args)();
    return { field, steps: full, dt: 60 / full, limit, filter, diffusion, advance, begin };
  }
  S.HomeRoomFlow = Object.freeze({ mesh, wind, mean, state, transport, stencil, sample });
})(globalThis);
