/* One physical probe shared by the three orthogonal sections. Coordinates
 * are measured from the front, top, left edge, including half a bin. */
(function (S) {
  'use strict';
  const D = S.IsletData,
    I = S.Islet;
  const axes = [0, 1, 2];
  const bound = (x, max) => Math.max(0, Math.min(max, x));
  const grid = {
    size: D.size,
    edge: I.coordinate,
    center: (i, axis) => (axis === 2 ? i + 0.5 : I.centers[i]),
    width: (i, axis) => (axis === 2 ? 1 : I.widths[i]),
    reader() {
      const { rgba, vessel } = I.field();
      return (x, y, z) => {
        const idx = (z * D.size[1] + y) * D.size[0] + x,
          i = 4 * idx;
        return rgba[i] | (rgba[i + 1] << 8) | (rgba[i + 2] << 16) | (vessel[idx] << 24);
      };
    },
    sample([x, y, z]) {
      const idx = (z * D.size[1] + y) * D.size[0] + x;
      const { rgba, vessel } = I.field();
      return [rgba[idx * 4], rgba[idx * 4 + 1], rgba[idx * 4 + 2], vessel[idx]];
    },
  };
  function locate(point, g = grid) {
    // A binned center is exactly on a native edge. Discard roundoff on
    // that edge so switching grids is deterministic on both axes.
    return axes.map((k) => bound(Math.floor(g.edge(point[k], k) + 1e-9), g.size[k] - 1));
  }
  const position = (cell, g = grid) => cell.map((i, k) => g.center(i, k));
  // Project onto finite, positive-length segments, not just the sampled
  // vertices or a potentially thick voxelized approximation of the tubes.
  let lines;
  function nearest(site, paths = (lines ??= I.decode())) {
    let sq = Infinity,
      result;
    for (let j = 0; j < paths.length; j++) {
      const p = paths[j];
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i];
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          dz = b[2] - a[2];
        const n = dx * dx + dy * dy + dz * dz;
        if (!n) continue;
        const x = site[0] - a[0],
          y = site[1] - a[1],
          z = site[2] - a[2];
        const t = bound((x * dx + y * dy + z * dz) / n, 1);
        const d = (x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2;
        if (d < sq) {
          sq = d;
          result = {
            path: j + 1,
            segment: i,
            t,
            point: [a[0] + t * dx, a[1] + t * dy, a[2] + t * dz],
            distance: Math.sqrt(d),
          };
        }
      }
    }
    return result;
  }
  function read(cell, g = grid) {
    if (
      cell.length !== 3 ||
      !axes.every((i) => Number.isInteger(cell[i]) && cell[i] >= 0 && cell[i] < g.size[i])
    )
      throw new RangeError('Section index');
    const site = position(cell, g);
    const widths = cell.map((x, k) => g.width(x, k));
    return {
      cell: cell.slice(),
      site,
      widths,
      sampling: g.native ? 'native' : 'binned',
      samples: g.sample(cell),
      trace: nearest(site),
    };
  }
  function length(a, b) {
    return Math.hypot(...a.map((x, k) => x - b[k]));
  }
  function csv(probe, anchor) {
    const one = (q) => q.map((x) => x.toFixed(6));
    const row = (label, item) => [
      D.source,
      label,
      item.sampling,
      ...one(item.site),
      item.cell[2] + 1,
      ...one(item.widths),
      ...item.samples.slice(0, 3),
      item.trace.path,
      item.trace.segment,
      item.trace.t.toFixed(8),
      ...one(item.trace.point),
      item.trace.distance.toFixed(6),
      anchor ? length(anchor.site, item.site).toFixed(6) : '',
    ];
    const out = [
      [
        'source_doi',
        'role',
        'sampling',
        'x_um',
        'y_um',
        'z_um',
        'plane_1based',
        'width_x_um',
        'width_y_um',
        'width_z_um',
        'display_collagen_iv_u8',
        'display_glucagon_u8',
        'display_actin_u8',
        'trace_1based',
        'segment_1based',
        'fraction',
        'trace_x_um',
        'trace_y_um',
        'trace_z_um',
        'distance_to_centerline_um',
        'distance_to_anchor_um',
      ],
    ];
    if (anchor) out.push(row('anchor', anchor));
    out.push(row('probe', probe));
    return out.map((line) => line.join(',')).join('\n') + '\n';
  }
  // Front, side and top views share both lateral axes. One pixel covers
  // the same physical length in every direction, even at high zoom.
  function layout(size, focus, zoom) {
    const span = I.span[0] / zoom;
    const depth = Math.min(span, I.span[2]);
    const lengths = [span, span, depth];
    const start = lengths.map((s, i) => bound(focus[i] - s / 2, I.span[i] - s));
    const gap = size < 440 ? 5 : 8;
    const unit = (size - gap) / (span + depth);
    const offset = gap + unit * span;
    const panes = [
      [0, 1, 0, 0],
      [2, 1, offset, 0],
      [0, 2, 0, offset],
    ].map(([u, v, x, y]) => ({
      u,
      v,
      x,
      y,
      w: unit * lengths[u],
      h: unit * lengths[v],
      name: 'XYZ'[u] + 'XYZ'[v],
      project(point) {
        return [x + (point[u] - start[u]) * unit, y + (point[v] - start[v]) * unit];
      },
    }));
    function at(x, y, pane) {
      return pane || panes.find((p) => x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h);
    }
    function pick(p, x, y, cell, g = grid) {
      const pos = position(cell, g);
      pos[p.u] = start[p.u] + bound(x - p.x, p.w) / unit;
      pos[p.v] = start[p.v] + bound(y - p.y, p.h) / unit;
      return locate(pos, g);
    }
    return { size, start, lengths, gap, unit, offset, panes, at, pick };
  }
  S.IsletSections = Object.freeze({ grid, locate, position, nearest, read, length, csv, layout });
})(globalThis.HWMStudio);
