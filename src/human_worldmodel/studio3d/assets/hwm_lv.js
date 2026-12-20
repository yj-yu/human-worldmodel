/* Registered ventricular means and constrained deformation.
 * Public data and assumptions are documented in tools/evidence/README.md.
 * All model-space lengths are millimetres, all volumes mL. This is a
 * kinematic construction, not a myocardial mechanics or pressure solver.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const { groups, volume, cmr, echo } = S.LVData;
  const spokes = 48;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  const tau = Math.PI * 2;
  const high = Math.max(...volume),
    low = Math.min(...volume);
  const trace = [high, ...volume, high];
  const count = trace.length - 1;
  const duration = 20 * count;
  const peak = trace.indexOf(low) / count;
  // Periodically close the drawing at its sampled maximum. Shape-preserving
  // Hermite slopes avoid overshoot at the two filling waves and end systole.
  const ordinates = trace.map((v) => (high - v) / (high - low));
  const slopes = ordinates.map((y, i) => {
    const a = y - ordinates[(i + count - 1) % count],
      b = ordinates[(i + 1) % count] - y;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  function wave(cycle) {
    const x = (cycle - Math.floor(cycle)) * count;
    const k = Math.min(count - 1, Math.floor(x)),
      t = x - k,
      u = 1 - t;
    return (
      (1 + 2 * t) * u * u * ordinates[k] +
      t * u * u * slopes[k] +
      (1 + 2 * u) * t * t * ordinates[k + 1] -
      t * t * u * slopes[k + 1]
    );
  }
  function beat(hr, stroke, ef = (100 * (high - low)) / high) {
    if (![hr, stroke, ef].every(Number.isFinite) || hr <= 0 || stroke <= 0 || ef <= 0 || ef >= 100)
      throw RangeError('beat');
    const full = (100 * stroke) / ef;
    return { hr, stroke, ef, full, empty: full - stroke, output: (hr * stroke) / 1000, period: 60000 / hr };
  }
  const sample = beat(60000 / duration, high - low);
  function ml(state, cycle) {
    return state.full - state.stroke * wave(cycle);
  }
  function decode(group) {
    const { rows, sign } = group;
    const bin = atob(group.points),
      len = rows * spokes + 1;
    if (bin.length !== len * 12) throw Error('LV coordinates');
    const xyz = new Float64Array(len * 6);
    for (let k = 0; k < xyz.length; k++) {
      const n = bin.charCodeAt(k * 2) | (bin.charCodeAt(2 * k + 1) << 8);
      xyz[k] = (n > 32767 ? n - 65536 : n) / 100;
    }
    const side = [],
      rim = [];
    for (let j = 0; j < spokes; j++) {
      const i = (j + 1) % spokes;
      side.push(0, 1 + i, 1 + j);
      for (let r = 0; r < rows - 1; r++) {
        const a = 1 + r * spokes + j,
          b = 1 + r * spokes + i;
        side.push(a, b + spokes, a + spokes, a, b, b + spokes);
      }
      const a = len - spokes + j,
        b = len - spokes + i;
      rim.push(a + len, b + len, b, a + len, b, a);
    }
    return { group, sign, xyz, len, rows, side: new Uint16Array(side), rim: new Uint16Array(rim) };
  }

  // Sum signed tetrahedra. Moving the origin to the mean of the 48 rim
  // points makes every triangle of the virtual closing fan contribute zero.
  function sideVolume(g, v, offset = 0) {
    const { len, side, sign } = g;
    const start = 3 * (len - spokes) + offset;
    let x = 0,
      y = 0,
      z = 0;
    for (let a = start; a < start + 3 * spokes; a += 3) {
      x += v[a];
      y += v[a + 1];
      z += v[a + 2];
    }
    x /= spokes;
    y /= spokes;
    z /= spokes;
    let sum = 0;
    for (let j = 0; j < side.length; j += 3) {
      const a = side[j] * 3 + offset,
        b = side[j + 1] * 3 + offset,
        c = side[j + 2] * 3 + offset;
      const ax = v[a] - x,
        ay = v[a + 1] - y,
        az = v[a + 2] - z;
      const bx = v[b] - x,
        by = v[b + 1] - y,
        bz = v[b + 2] - z;
      const cx = v[c] - x,
        cy = v[c + 1] - y,
        cz = v[c + 2] - z;
      sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    return (sum * sign) / 6000;
  }

  function sum(g, v, faces, offset, outer = 1) {
    let total = 0;
    for (let j = 0; j < faces.length; j += 3) {
      const a = 3 * (faces[j] + offset),
        b = 3 * (faces[j + 1] + offset),
        c = 3 * (faces[j + 2] + offset);
      const sa = a >= g.len * 3 ? outer : 1,
        sb = b >= g.len * 3 ? outer : 1,
        sc = c >= g.len * 3 ? outer : 1;
      const ax = v[a] * sa,
        ay = v[a + 1],
        az = v[a + 2] * sa;
      const bx = v[b] * sb,
        by = v[b + 1],
        bz = v[b + 2] * sb;
      const cx = v[c] * sc,
        cy = v[c + 1],
        cz = v[c + 2] * sc;
      total += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    return (total * g.sign) / 6000;
  }
  // Closed shell: the endocardial and epicardial rims are not coplanar.
  // A single connecting strip avoids treating two different caps as one.
  function tissue(g, v) {
    return sum(g, v, g.side, g.len) - sum(g, v, g.side, 0) + sum(g, v, g.rim, 0);
  }
  function rescale(v, begin, end, factor) {
    for (let i = begin; i < end; i += 3) {
      v[i] *= factor;
      v[i + 2] *= factor;
    }
  }
  function model(which = 0) {
    const g = decode(groups[which]);
    g.wall = tissue(g, g.xyz);
    g.cavity = sideVolume(g, g.xyz);
    if (Math.abs(g.cavity - g.group.volume) > 0.001 || g.wall <= 0) throw Error('LV topology');
    g.points = new Float64Array(g.xyz.length);
    return g;
  }

  // Equal x/z scaling of the inner surface multiplies the cavity volume by
  // the square of the scale. For the outer wall the shared annulus mixes
  // inner and outer vertices. Its signed volume is quadratic in the outer
  // scale. Solve the positive root for a constant volume of wall tissue.
  function pose(g, cycle, state = sample) {
    const { xyz, len, points: v, side, rim } = g;
    const pump = wave(cycle),
      volume = state.full - state.stroke * pump;
    const shorten = (pump * Math.abs(cmr.longitudinal[0])) / 100;
    const base = -Math.abs(echo.base[0]),
      apex = Math.abs(echo.apex[0]);
    for (let i = 0; i < len; ) {
      const next = i === 0 ? 1 : i + spokes;
      let yMean = 0;
      for (let j = i; j < next; j++) yMean += xyz[3 * j + 1];
      const s = clip(yMean / ((next - i) * xyz[1]), 0, 1);
      const theta = (pump * (base + (apex - base) * s) * tau) / 360;
      // With the apex toward the viewer (-Y), positive angles are CCW.
      const co = Math.cos(theta),
        si = Math.sin(theta);
      for (let j = i; j < next; j++) {
        for (let k = 3 * j; k < v.length; k += len * 3) {
          const x = xyz[k],
            y = xyz[k + 1],
            z = xyz[k + 2];
          v[k] = co * x - si * z;
          v[k + 2] = si * x + co * z;
          // Displace paired material points together along the long axis.
          v[k + 1] = y - (xyz[3 * j + 1] - xyz[1]) * shorten;
        }
      }
      i = next;
    }
    const radial = Math.sqrt(volume / sideVolume(g, v));
    rescale(v, 0, len * 3, radial);
    const zero = sum(g, v, rim, 0, 0);
    const pos = sum(g, v, rim, 0, 1),
      neg = sum(g, v, rim, 0, -1);
    const a = sum(g, v, side, len) + 0.5 * (pos + neg) - zero;
    const b = 0.5 * (pos - neg);
    const c = zero - sum(g, v, side, 0) - g.wall;
    const outer = (Math.sqrt(b * b - 4 * a * c) - b) / (2 * a);
    rescale(v, len * 3, v.length, outer);
    g.volume = volume;
    g.pump = pump;
    g.length = -xyz[1] * (1 - shorten);
    g.base = xyz[1] * shorten;
    g.angle = (apex - base) * pump;
    return v;
  }

  // True plane/triangle intersections. The half-open edge convention
  // retains each crossing once, even when the plane goes through a vertex.
  function contour(g, y, outer = false) {
    const p = g.points,
      f = g.side,
      offset = outer ? g.len * 3 : 0;
    const xy = [];
    let area = 0;
    for (let i = 0; i < f.length; i += 3) {
      let x = 0,
        z = 0,
        u = 0,
        v = 0,
        crossings = 0;
      for (let k = 0; k < 3; k++) {
        const a = f[i + k] * 3 + offset,
          b = f[i + ((k + 1) % 3)] * 3 + offset;
        const ya = p[a + 1],
          yb = p[b + 1];
        if (ya < y === yb < y) continue;
        const t = (y - ya) / (yb - ya);
        const q = p[a] + (p[b] - p[a]) * t,
          r = p[a + 2] + (p[b + 2] - p[a + 2]) * t;
        if (ya < y) {
          x = q;
          z = r;
        } else {
          u = q;
          v = r;
        }
        crossings++;
      }
      if (crossings === 2) {
        area += x * v - z * u;
        xy.push(x, z, u, v);
      }
    }
    return { segments: xy, area: Math.abs(area) * 0.5 };
  }
  function section(g, fraction) {
    if (!(fraction >= 0.12 && fraction <= 0.9)) throw RangeError('plane');
    const y = g.base - fraction * g.length;
    return { y, inner: contour(g, y), outer: contour(g, y, true) };
  }
  S.Ventricle = Object.freeze({
    spokes,
    groups,
    cmr,
    echo,
    sample,
    trace,
    peak,
    wave,
    beat,
    ml,
    model,
    pose,
    section,
    sideVolume,
    tissue,
  });
})(globalThis);
