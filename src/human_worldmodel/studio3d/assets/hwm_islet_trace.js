/* Frames along positive-length segments of the SPARC collagen IV traces.
 * Units are µm from the same field edge as the orthogonal probe. Trace
 * order is the file's annotation order. No flow or lumen is inferred. */
(function (S) {
  'use strict';
  const Q = S.IsletSections,
    I = S.Islet;
  const axes = [0, 1, 2];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => axes.map((i) => a[i] - b[i]);
  const unit = (a) => {
    const m = Math.hypot(...a);
    if (!(m > 0)) throw new RangeError('Degenerate trace direction');
    return a.map((v) => v / m);
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const clamp = (x, hi) => Math.max(0, Math.min(hi, x));
  const radians = Math.PI / 180;
  // Rotate the previous basis through the shortest turn. Unlike a Frenet
  // frame this remains defined for straight portions and inflections.
  function transport(previous, axis) {
    if (!previous) {
      // Begin in the projected +X direction unless parallel to X.
      const a = Math.abs(axis[0]) < 0.96 ? [1, 0, 0] : [0, 1, 0];
      return unit(
        sub(
          a,
          axis.map((v) => v * dot(a, axis)),
        ),
      );
    }
    const { t, u } = previous;
    const c = dot(t, axis),
      k = cross(t, axis),
      v = cross(k, u);
    // At an exact reversal choose a half turn around u.
    const w = c > -1 + 1e-10 ? cross(k, v).map((x, i) => u[i] + v[i] + x / (1 + c)) : u;
    return unit(
      sub(
        w,
        axis.map((x) => x * dot(w, axis)),
      ),
    );
  }
  function build(path, points) {
    const parts = [];
    let length = 0,
      turn = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        delta = sub(b, a);
      const size = Math.hypot(...delta);
      if (!size) continue;
      const t = unit(delta);
      const last = parts.at(-1);
      const angle = last ? Math.acos(Math.min(1, Math.max(-1, dot(t, last.t)))) / radians : 0;
      const u = transport(last, t);
      parts.push({ segment: i, start: length, size, a, b, t, u, v: cross(t, u), angle });
      turn = Math.max(turn, angle);
      length += size;
    }
    const chord = points.length ? Math.hypot(...sub(points.at(-1), points[0])) : 0;
    return { path, parts, points, length, chord, turn };
  }
  let lines;
  function paths() {
    return (lines ??= I.decode().map((p, i) => build(i + 1, p)));
  }
  function path(id) {
    const line = Number.isInteger(id) && paths()[id - 1];
    if (!line?.length) throw new RangeError('No direction for this trace');
    return line;
  }
  function distance(line, nearest) {
    const part = line.parts.find((p) => p.segment === nearest.segment);
    if (!part || line.path !== nearest.path) throw new RangeError('Unrelated trace');
    return part.start + clamp(nearest.t, 1) * part.size;
  }
  // Optionally turn the observation plane smoothly between segment
  // midpoints. At a junction both sides use the same angular bisector.
  // Only the camera frame tilts. Positions, arc lengths and annotation
  // diameters remain on the unsmoothed, piecewise linear polyline.
  function orient(parts, index, frac) {
    const part = parts[index],
      other = parts[index + (frac < 0.5 ? -1 : 1)];
    if (!other || frac === 0.5) return part;
    const c = dot(part.t, other.t);
    if (c > 1 - 1e-12 || c < -1 + 1e-10) return part;
    const theta = Math.acos(c),
      alpha = theta * Math.abs(frac - 0.5);
    const a = Math.sin(theta - alpha) / Math.sin(theta),
      b = Math.sin(alpha) / Math.sin(theta);
    const t = unit(part.t.map((x, k) => a * x + b * other.t[k]));
    const u = transport(part, t);
    return { t, u, v: cross(t, u) };
  }
  function frame(line, d, angle = 0, continuous = false) {
    if (!Number.isFinite(d) || !Number.isFinite(angle) || !line.length)
      throw new RangeError('Invalid trace frame');
    d = clamp(d, line.length);
    // Take the outgoing direction at a vertex, the incoming one at the end.
    let lo = 0,
      hi = line.parts.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >>> 1;
      if (line.parts[m].start <= d) lo = m;
      else hi = m;
    }
    const part = line.parts[lo];
    const { a, b, segment } = part,
      frac = clamp((d - part.start) / part.size, 1);
    const center = axes.map((i) => a[i] + frac * (b[i] - a[i]));
    const diameter = a[3] + frac * (b[3] - a[3]);
    const c = Math.cos(angle * radians),
      s = Math.sin(angle * radians);
    const basis = continuous ? orient(line.parts, lo, frac) : part;
    const t = basis.t;
    const u = basis.u.map((x, i) => x * c + basis.v[i] * s);
    const v = cross(t, u);
    return { path: line.path, segment, d, frac, angle, center, t, u, v, diameter, continuous };
  }
  function point(f, x = 0, y = 0) {
    return f.center.map((p, k) => p + f.u[k] * x + f.v[k] * y);
  }
  // Interpolate between physical voxel centres, including the change
  // between 4- and 2-pixel bins. Extend edge samples to the field edge only.
  // Never blend the fourth (annotation) channel as a fluorescence stain.
  function sampler(grid = Q.grid) {
    const read = grid.reader();
    const centers = axes.map((k) => Float64Array.from({ length: grid.size[k] }, (_, i) => grid.center(i, k)));
    const low = [0, 0, 0],
      high = [0, 0, 0],
      weight = [0, 0, 0],
      bin = [0, 0, 0];
    function bracket(x, k) {
      if (!(x >= 0 && x < I.span[k])) return false;
      const scale = centers[k],
        last = scale.length - 1;
      const cell = (bin[k] = clamp(Math.floor(grid.edge(x, k) + 1e-9), last));
      const left = x < scale[cell] ? cell - 1 : cell;
      const a = (low[k] = Math.max(0, left)),
        b = (high[k] = Math.min(last, left + 1));
      weight[k] = a === b ? 0 : (x - scale[a]) / (scale[b] - scale[a]);
      return true;
    }
    function sample(x, y, z, out) {
      if (!bracket(x, 0) || !bracket(y, 1) || !bracket(z, 2)) return false;
      let cyan = 0,
        amber = 0,
        pink = 0;
      for (let k = 0; k < 8; k++) {
        const w =
          (k & 1 ? weight[0] : 1 - weight[0]) *
          (k & 2 ? weight[1] : 1 - weight[1]) *
          (k & 4 ? weight[2] : 1 - weight[2]);
        if (!w) continue;
        const word = read(k & 1 ? high[0] : low[0], k & 2 ? high[1] : low[1], k & 4 ? high[2] : low[2]);
        cyan += w * (word & 255);
        amber += w * ((word >>> 8) & 255);
        pink += w * ((word >>> 16) & 255);
      }
      out[0] = cyan;
      out[1] = amber;
      out[2] = pink;
      out[3] = read(bin[0], bin[1], bin[2]) >>> 24;
      return true;
    }
    function at(p) {
      const out = [];
      return sample(...p, out) ? out : null;
    }
    return { grid, at, sample };
  }
  // The cursor is a separate row, even when it happens to lie on a
  // sampled point. The other rows include both ends and use <=0.5 µm
  // intervals. No path value depends on displayed channels or exposure.
  function csv(line, reader, cursor, x = 0, y = 0) {
    const { angle, continuous } = cursor;
    const header = [
      'source_doi',
      'row',
      'sampling',
      'orientation',
      'trace_1based',
      'segment_1based',
      'fraction',
      'arc_um',
      'length_um',
      'chord_um',
      'rotation_deg',
      'u_um',
      'v_um',
      'x_um',
      'y_um',
      'z_um',
      'axis_x',
      'axis_y',
      'axis_z',
      'u_x',
      'u_y',
      'u_z',
      'v_x',
      'v_y',
      'v_z',
      'annotation_diameter_um',
      'in_field',
      'interpolated_collagen_iv_display',
      'interpolated_glucagon_display',
      'interpolated_actin_display',
      'trace_mask_display',
    ];
    const rows = [header.join(',')];
    const fmt = (a) => a.toFixed(8);
    function append(role, f, u, v) {
      const p = point(f, u, v),
        s = reader.at(p);
      rows.push(
        [
          S.IsletData.source,
          role,
          reader.grid.native ? 'native' : 'binned',
          continuous ? 'continuous' : 'segment',
          line.path,
          f.segment,
          ...[
            f.frac,
            f.d,
            line.length,
            line.chord,
            angle,
            u,
            v,
            ...p,
            ...f.t,
            ...f.u,
            ...f.v,
            f.diameter,
          ].map(fmt),
          s ? 1 : 0,
          ...(s ? s.map(fmt) : ['', '', '', '']),
        ].join(','),
      );
    }
    append('cursor', cursor, x, y);
    const n = Math.ceil(line.length * 2);
    for (let j = 0; j <= n; j++) append('trace', frame(line, (j * line.length) / n, angle, continuous), 0, 0);
    return rows.join('\r\n') + '\r\n';
  }
  S.IsletTrace = Object.freeze({ build, paths, path, point, distance, frame, sampler, csv });
})(globalThis.HWMStudio);
