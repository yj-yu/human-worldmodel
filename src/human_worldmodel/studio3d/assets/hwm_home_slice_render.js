/* Physical projection for a linked inset. The orientation remains stable
 * when the room camera or the removed half changes. */
(function (S) {
  'use strict';
  const R = S.HomeSlice;
  const tint = (p) =>
    p.fluid
      ? '#2fc9c1'
      : p.kind === 7
        ? '#dc625c'
        : p.kind === 6
          ? '#c17d87'
          : p.index === 6
            ? '#e5ab59'
            : p.kind === 8
              ? p.color >> 16 > ((p.color >> 0) & 255)
                ? '#cc5d5b'
                : '#619acc'
              : '#' + Math.round(p.color).toString(16).padStart(6, '0');
  function view(w, h, range) {
    const [[a, b], [c, d]] = range;
    const scale = Math.min((w - 40) / Math.max(24, b - a), (h - 34) / Math.max(24, d - c));
    const x = w * 0.5 - (a + b) * 0.5 * scale,
      y = h * 0.5 + (c + d) * 0.5 * scale;
    return { w, h, scale, x, y, point: (u, v) => [x + u * scale, y - v * scale] };
  }
  function pick(chart, diagram, x, y, r = 4) {
    const u = (x - chart.x) / chart.scale,
      v = (chart.y - y) / chart.scale;
    let nearest = null,
      threshold = (r / chart.scale) ** 2;
    for (let k = diagram.shapes.length - 1; k >= 0; k--) {
      const p = diagram.shapes[k];
      if (R.contains(p, u, v)) return p.id;
      for (const [a, b] of p.lines) {
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.min(1, Math.max(0, ((u - a.x) * dx + (v - a.y) * dy) / (dx * dx + dy * dy)));
        const d = (u - a.x - t * dx) ** 2 + (v - a.y - t * dy) ** 2;
        if (d < threshold) {
          threshold = d;
          nearest = p.id;
        }
      }
    }
    return nearest;
  }
  function draw(canvas, state, diagram, range, t) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 53 || h < 45) return null;
    const c = canvas.getContext('2d'),
      dpr = Math.max(1.5, Math.min(3, globalThis.devicePixelRatio || 1));
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const f = view(w, h, range);
    const { x, y, scale } = f;
    c.setTransform(W / w, 0, 0, H / h, 0, 0);
    c.clearRect(0, 0, w, h);
    const grid =
      scale < 0.56 ? 50 : scale < 1.25 ? 25 : scale < 3.4 ? 10 : scale < 7.1 ? 5 : scale < 18 ? 2 : 1;
    const spacing = grid * scale;
    c.beginPath();
    for (let a = x % spacing; a < w; a += spacing) {
      c.moveTo(a, 0);
      c.lineTo(a, h);
    }
    for (let b = y % spacing; b < h; b += spacing) {
      c.moveTo(0, b);
      c.lineTo(w, b);
    }
    c.strokeStyle = '#72aeb11a';
    c.lineWidth = 0.7;
    c.stroke();
    c.save();
    c.translate(x, y);
    c.scale(scale, -scale);
    c.lineCap = 'round';
    for (const p of diagram.faces) {
      const active = p.id === state.selected;
      const color = tint(p);
      if (p.area !== null) {
        c.beginPath();
        for (const { low, high, a, b, c: x0, d } of p.quads) {
          c.moveTo(a, low);
          c.lineTo(b, low);
          c.lineTo(d, high);
          c.lineTo(x0, high);
          c.closePath();
        }
        const [lo, hi] = p.range[1];
        const gradient = c.createLinearGradient(0, lo, 0, hi);
        gradient.addColorStop(0, color + (active ? 'd9' : '86'));
        gradient.addColorStop(1, color + (active ? 'ff' : 'cb'));
        c.fillStyle = gradient;
        c.fill();
      }
      c.beginPath();
      for (const [a, b] of p.lines) {
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
      }
      c.lineWidth = (active ? 1.9 : 1.02) / scale;
      c.strokeStyle = p.fluid ? '#adfdf2' : active ? '#ffe6a7' : p.issue ? '#ff9ead' : color;
      c.stroke();
    }
    c.restore();
    const labels = [
      [t('앞', 'A'), t('뒤', 'P'), t('위', 'S'), t('아래', 'I')],
      [t('오', 'R'), t('왼', 'L'), t('앞', 'A'), t('뒤', 'P')],
      [t('오', 'R'), t('왼', 'L'), t('위', 'S'), t('아래', 'I')],
    ][diagram.frame.axis];
    c.font = '600 10px system-ui,sans-serif';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = '#051824';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#c7d7e2';
    function label(s, x, y) {
      c.strokeText(s, x, y);
      c.fillText(s, x, y);
    }
    label(labels[0], 11, h / 2);
    label(labels[1], w - 11, h / 2);
    label(labels[2], w / 2, 9);
    label(labels[3], w / 2, h - 9);
    const len = grid * (spacing * 2 < w * 0.255 ? 2 : 1),
      end = 11 + len * scale;
    c.beginPath();
    c.moveTo(11, h - 10);
    c.lineTo(11, h - 6);
    c.lineTo(end, h - 6);
    c.lineTo(end, h - 10);
    c.stroke();
    c.lineWidth = 1.4;
    c.strokeStyle = '#dff5ff';
    c.stroke();
    c.strokeStyle = '#051824';
    c.lineWidth = 3;
    c.textAlign = 'left';
    label(len + ' mm', 10, h - 17);
    if (!diagram.shapes.length) {
      c.textAlign = 'center';
      label(t('이 위치에 단면 없음', 'No section at this depth'), w / 2, h / 2);
    }
    return f;
  }
  function csv(state, diagram, at) {
    const { frame: f, faces } = diagram;
    const rows = [
      [
        'model_minute',
        'axis',
        'tilt_deg',
        'offset_from_reference_mm',
        'removed_side',
        'pump_phase_value',
        'respiration_deflation',
        'bladder_ml',
        'bladder_shape_ml',
        'hip_y_mm',
        'system',
        'surface',
        'mesh',
        'selected',
        'closed',
        'issue',
        'crossings',
        'even_odd_area_mm2',
        'outline_mm',
        'region',
        'line',
        'x0_mm',
        'y0_mm',
        'z0_mm',
        'x1_mm',
        'y1_mm',
        'z1_mm',
      ],
    ];
    const shown = S.PathwayMesh.pose(state.volume).shown.toFixed(6);
    for (const p of faces) {
      const part = S.Body.anatomy().byId[p.id];
      const start = [
        at,
        ['sagittal', 'axial', 'coronal'][f.axis],
        f.tilt,
        f.offset,
        f.reverse ? 'negative' : 'positive',
        state.pump.toFixed(8),
        state.air.toFixed(8),
        state.volume.toFixed(6),
        shown,
        S.HomeSection.anchor * 1000,
        state.mode,
        part.key,
        state.refined && p.index === 4 ? 'native' : 'standard',
        +(state.selected === p.id),
        +(p.area !== null),
        p.issue,
        p.crossings,
        p.area?.toFixed(8) ?? '',
        p.length.toFixed(8),
        p.fluid ? 'urine' : 'outer',
      ];
      for (const [i, line] of p.lines.entries()) {
        rows.push([
          ...start,
          i + 1,
          ...line.flatMap(({ x, y }) => R.model(f, x, y).map((v) => (v * 1e3).toFixed(8))),
        ]);
      }
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.HomeSliceRender = Object.freeze({ view, pick, draw, csv });
})(globalThis.HWMStudio);
