/* One line segment per actually scored interval. The phase plot rotates the
 * three values themselves. It never uses a synthetic time interpolation. */
(function (S) {
  'use strict';
  const colors = {
    observed: '#65e5c6',
    issued: '#ffb574',
    updated: '#b4a2fa',
    hourly: '#ffb574',
    trajectory: '#b4a2fa',
    A: '#62cfef',
    B: '#ffc07e',
    gap: '#65e5c6',
    memory: '#ffb574',
    refit: '#b4a2fa',
  };
  const soft = '#acc2d2',
    grid = '#284253';
  const num = (x, sign = false, dp = 2) => {
    const v = Number(x.toFixed(dp));
    return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + Math.abs(v).toFixed(dp);
  };
  const unit = (i) => (i === 1 ? 'µU/mL' : 'mg/dL');
  const names = (t) => [t('혈당', 'Glucose'), t('인슐린', 'Insulin'), t('젖산', 'Lactate')];
  const point = (p) =>
    p
      .slice(0, 2)
      .map((v) => numRaw(v))
      .join(',');
  const numRaw = (v) => Math.round(v * 100) / 100;
  const poly = (pts, color, width = 1, extra = '') =>
    `<polyline points="${pts.map(point).join(' ')}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  const text = (x, y, value, c = soft, anchor = 'middle', size = 12) =>
    `<text x="${numRaw(x)}" y="${numRaw(y)}" text-anchor="${anchor}" fill="${c}" font-size="${size}">${value}</text>`;
  const dot = ([x, y], r, c, extra = '') =>
    `<circle cx="${numRaw(x)}" cy="${numRaw(y)}" r="${r}" fill="${c}" ${extra}/>`;
  const plot = (w, h, body) =>
    `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" width="${w}" height="${h}">${body}</svg>`;
  const diamond = ([x, y], c) =>
    poly(
      [
        [x, y - 5],
        [x + 5, y],
        [x, y + 5],
        [x - 5, y],
        [x, y - 5],
      ],
      c,
      2,
    );
  function span(values, includeZero) {
    let lo = Math.min(...values),
      hi = Math.max(...values);
    if (includeZero) {
      lo = Math.min(0, lo);
      hi = Math.max(0, hi);
    }
    const range = Math.max(1, hi - lo),
      power = 10 ** Math.floor(Math.log10(range / 4));
    const tick = power * [1, 2, 2.5, 5, 10].find((v) => power * v >= range / 4);
    lo = tick * Math.floor(lo / tick);
    hi = tick * Math.ceil(hi / tick);
    if (hi - lo < 1e-8) {
      lo -= tick;
      hi += tick;
    }
    return { lo, hi, tick };
  }
  const leftPad = 43,
    rightPad = 24;
  function horizontal(w, h, steps) {
    return leftPad + (w - leftPad - rightPad) * (h / steps);
  }
  function nearest(w, x, steps = 4) {
    return Math.min(steps, Math.max(0, Math.round(((x - leftPad) * steps) / (w - leftPad - rightPad))));
  }
  function timeline(t, { result, index, train, h }, w, height) {
    const keys = result.keys || (train ? ['A', 'B'] : ['gap', 'memory', 'refit']);
    const raw = keys.map((k) => result[k].map((row) => row[index]));
    const samples = raw.flat();
    if (result.applied)
      for (const k of keys)
        for (const path of [result.inputs[k], result.prior[k]]) samples.push(...path.map((row) => row[index]));
    const { lo, hi, tick } = span(samples, !train && (!result.target || result.target === 'paired'));
    const steps = raw[0].length - 1;
    const bottom = height - 31,
      y = (v) => bottom - ((bottom - 20) * (v - lo)) / (hi - lo),
      x = (j) => horizontal(w, j, steps),
      end = x(steps);
    let body = '';
    for (let k = 0; k <= Math.round((hi - lo) / tick); k++) {
      const v = lo + k * tick;
      const label = String(numRaw(v)).replace('-', '−');
      body += poly(
        [
          [leftPad, y(v)],
          [end, y(v)],
        ],
        Math.abs(v) < 1e-8 ? '#536e82' : grid,
        1,
      );
      body += text(leftPad - 10, y(v) + 4, label, soft, 'end');
    }
    for (let j = 0; j <= steps; j++) {
      body += text(
        x(j),
        height - 8,
        result.external ? S.HumetExternal.stamp(t, j) : `${12 + j}:00`,
        j === h ? '#efffff' : soft,
        'middle',
        w < 340 ? 11 : 12,
      );
      if (j === h) {
        body += `<rect x="${x(j) - 9}" y="8" width="18" height="${bottom - 3}" rx="9" fill="#aad9ef" opacity=".065"/>`;
        body += poly(
          [
            [x(j), 8],
            [x(j), bottom + 5],
          ],
          '#7693a8',
          1,
          'stroke-dasharray="2 5"',
        );
      }
    }
    if (result.applied) {
      for (const k of keys) {
        const first = result.prior[k].map((v, j) => [x(j), y(v[index])]);
        body += poly(first, colors[k], 1.8, 'stroke-dasharray="4 5" opacity=".5" data-original="' + k + '"');
      }
    }
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i],
        c = colors[key],
        pts = raw[i].map((v, j) => [x(j), y(v)]);
      if (key === 'updated') {
        const original = [x(1), y(result.issued[1][index])];
        body += poly([original, pts[1]], c, 2, 'stroke-dasharray="2 3"');
      }
      const dash = key === 'refit' || key === 'trajectory' || key === 'updated' ? 'stroke-dasharray="6 5"' : '';
      if (result.applied) {
        for (let j = 1; j < pts.length; j++) {
          const start = [x(j - 1), y(result.inputs[key][j - 1][index])],
            segment = [start, pts[j]];
          body += poly(segment, c, 7, 'opacity=".07"') + poly(segment, c, i === 0 ? 2.65 : 2.2);
          if (start[1] !== pts[j - 1][1]) {
            body +=
              poly([pts[j - 1], start], c, 1.6, 'stroke-dasharray="2 3" data-correction="' + key + '"') +
              diamond(start, c);
          }
        }
      } else {
        if (i === 0 || train) body += poly(pts, c, 7, 'opacity=".07"');
        body += poly(key === 'updated' ? pts.slice(1) : pts, c, i === 0 ? 2.65 : 2.2, dash);
      }
      pts.forEach((p, j) => {
        if (key === 'updated' && !j) return;
        if (j === h) body += dot(p, 10, c, 'opacity=".14"');
        const r = j === h ? 5 : 3.3;
        if (key === 'refit' || key === 'B' || key === 'trajectory' || key === 'updated')
          body += `<rect x="${p[0] - r}" y="${p[1] - r}" width="${2 * r}" height="${2 * r}" rx="1" fill="#102232" stroke="${c}" stroke-width="2"/>`;
        else body += dot(p, r, c, 'stroke="#0d1925" stroke-width="1.5"');
      });
    }
    return plot(w, height, body);
  }

  // A projective camera in normalized assay space, with a depth-sorted pair of paths.
  function phase({ result, yaw, pitch, h }, w, height) {
    const lanes = result.keys || ['A', 'B'];
    // Keep a shared frame for both observed and unmodified population means.
    // Widen an axis only if the edited trajectory leaves that frame.
    const coord = (v, j) => (result.external ? [v[0], v[1], j * 60] : v);
    const axes = result.external
      ? [0, 1, 2].map((i) =>
          i === 2
            ? { lo: 0, hi: 120 }
            : span(
                lanes.flatMap((k) => result[k].map((v) => v[i])),
                result.target === 'paired',
              ),
        )
      : (result.target === 'paired'
          ? [
              [-10, 15],
              [-15, 15],
              [-5, 5],
            ]
          : [
              [70, 130],
              [0, 65],
              [8, 18],
            ]
        ).map(([low, high], i) => {
          const values = lanes.flatMap((k) => result[k].map((r) => r[i]));
          if (result.applied)
            for (const k of lanes)
              for (const path of [result.inputs[k], result.prior[k]]) values.push(...path.map((v) => v[i]));
          return {
            lo: Math.min(low, Math.floor(Math.min(...values))),
            hi: Math.max(high, Math.ceil(Math.max(...values))),
          };
        });
    const xspan = Math.min(2.45, Math.max(1, w / height));
    const scale = (p) => p.map((v, i) => (2 * (v - axes[i].lo)) / (axes[i].hi - axes[i].lo) - 1);
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    function rotate([x, y, z]) {
      x *= xspan;
      const u = x * cy + z * sy,
        d = z * cy - x * sy,
        depth = d * cp + y * sp,
        f = 1 / (1 - depth / 11);
      return [u * f, (d * sp - y * cp) * f, depth];
    }
    const all = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) all.push(rotate([x, y, z]));
    const bounds = [0, 1].map((i) => {
      const v = all.map((r) => r[i]);
      return [Math.min(...v), Math.max(...v)];
    });
    const factor = Math.min(
      (w - 72) / (bounds[0][1] - bounds[0][0]),
      (height - 38) / (bounds[1][1] - bounds[1][0]),
    );
    const project = (v) => {
      const [x, y, z] = rotate(v);
      return [
        w / 2 + factor * (x - (bounds[0][0] + bounds[0][1]) / 2),
        height / 2 + factor * (y - (bounds[1][0] + bounds[1][1]) / 2),
        z,
      ];
    };
    const line = (p, q, c, width = 1, attr = '') => poly([project(p), project(q)], c, width, attr);
    const origin = [-1, -1, -1];
    let body = `<polygon points="${[origin, [1, -1, -1], [1, -1, 1], [-1, -1, 1]].map((v) => point(project(v))).join(' ')}" fill="#18394c" opacity=".4"/>`;
    for (let j = 0; j <= 8; j++) {
      const v = -1 + j / 4;
      body += line([-1, -1, v], [1, -1, v], grid) + line([v, -1, -1], [v, -1, 1], grid);
      if (j % 2 === 0) {
        body += line([-1, v, -1], [1, v, -1], grid, 0.9) + line([-1, v, -1], [-1, v, 1], grid, 0.9);
      }
    }
    const axisColors = ['#87d6f4', '#ffca92', '#bdaeff'];
    for (let i = 0; i < 3; i++) {
      const end = origin.slice();
      end[i] = 1;
      body += line(origin, end, axisColors[i], 1.55);
      const [x, y] = project(end);
      body += dot([x, y], 3, axisColors[i]);
      body += text(x, y + (i === 1 ? -7 : 15), 'XYZ'[i], axisColors[i]);
    }
    const objects = [],
      selected = [];
    for (const k of lanes) {
      const c = colors[k],
        pts = result[k].map((v, j) => scale(coord(v, j))),
        v = pts[h];
      if (result.applied) {
        const first = result.prior[k].map((v) => project(scale(v)));
        body += poly(first, c, 1.7, 'stroke-dasharray="3 5" opacity=".52" data-original="' + k + '"');
      }
      if (k !== 'updated' || h) body += line([v[0], -1, v[2]], v, c, 1.2, 'stroke-dasharray="3 4" opacity=".7"');
      for (let j = 0; j < pts.length; j++) {
        if (k === 'updated' && !j) continue;
        const p = project(pts[j]);
        if (k === 'updated' && j === 1) {
          body += line(scale(coord(result.issued[1], 1)), pts[1], c, 1.7, 'stroke-dasharray="3 3"');
        } else if (j) {
          const a = project(result.applied ? scale(result.inputs[k][j - 1]) : pts[j - 1]),
            ab = [a, p];
          if (result.applied && result.inputs[k][j - 1].some((x, i) => x !== result[k][j - 1][i])) {
            body += poly([project(pts[j - 1]), a], c, 1.8, 'stroke-dasharray="2 3" data-correction="' + k + '"');
            objects.push({ z: a[2] + 0.08, html: diamond(a, c) });
          }
          objects.push({
            z: (p[2] + a[2]) / 2,
            html:
              poly(ab, c, 9, 'opacity=".08"') +
              poly(
                ab,
                c,
                j <= h ? 2.8 : 1.7,
                k === 'updated'
                  ? 'stroke-dasharray="6 5"'
                  : j <= h
                    ? ''
                    : result.applied
                      ? 'opacity=".8"'
                      : 'stroke-dasharray="4 5" opacity=".66"',
              ),
          });
        }
        const r = j === h ? 6 : 3.8;
        const mark =
          dot(p, r, c, 'stroke="#0d1822" stroke-width="1.5"') +
          dot([p[0] - r * 0.25, p[1] - r * 0.35], r * 0.32, '#fff', 'opacity=".8"');
        if (j === h) selected.push({ k, c, p, mark });
        else objects.push({ z: p[2] + 0.08, html: mark });
      }
    }
    body += objects
      .sort((a, b) => a.z - b.z)
      .map((o) => o.html)
      .join('');
    if (result.keys) {
      for (const { p, c, mark } of selected) {
        body += dot(p, 12, c, 'opacity=".13"') + mark;
      }
      return { html: plot(w, height, body), axes };
    }
    selected.sort((a, b) => a.p[0] - b.p[0]);
    for (const item of selected) {
      const { k, c, p, mark } = item,
        dir = item === selected[0] ? -1 : 1,
        anchor = [p[0] + dir * 23, p[1]];
      body += dot(p, 13, c, 'opacity=".15"') + poly([p, anchor], c, 1.1) + mark;
      body += dot(anchor, 10, c) + text(anchor[0], anchor[1] + 4, k, '#102032');
    }
    return { html: plot(w, height, body), axes };
  }
  S.HumetChart = Object.freeze({ num, unit, names, colors, timeline, nearest, phase });
})(globalThis.HWMStudio);
