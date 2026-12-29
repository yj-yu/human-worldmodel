/* All readouts come from coordinates in Å. Only their leaders use pixels. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    { max, min, hypot, round } = Math;
  const gold = '#ffd078',
    mint = '#75f0da',
    blue = '#9bdbff',
    white = '#f2f8ff';
  const clamp = (n, a, b) => max(a, min(n, b));
  const atomTag = (a) =>
    a.aa === 'HOH'
      ? 'HOH ' + a.n
      : a.type === 'protein'
        ? G.tag(a) + ' ' + a.name
        : a.aa + a.n + ' ' + a.name;
  function selection(v) {
    const q = G.pose(v.i),
      pk = G.pocket(v.i, v.form);
    if (v.mode === 'pair') return [q.by[v.a].ca, q.by[v.b].ca];
    if (v.points?.length) return v.points.map((id) => q.all[id - 1]);
    if (v.mode === 'pocket') {
      const focus = pk.contacts[v.contact] || pk.contacts[0];
      return [focus.a, focus.b];
    }
    return [];
  }
  const angstrom = (n) => n.toFixed(2) + ' Å';
  function header(v) {
    const { d } = G.pose(v.i);
    return d.pdb + ' ' + d.protein;
  }
  function draw(ctx, c, v, t, ratio = 1) {
    const { w: W, h: H } = c,
      w = W / ratio,
      h = H / ratio;
    const project = (p) => c.project(p).map((x) => x / ratio);
    const chosen = selection(v),
      pair = v.mode === 'pair',
      compact = w < 293 || h < 225,
      small = w < 185 || h < 153;
    const color = pair ? (v.i === 1 ? mint : '#ffab82') : !v.i && v.form ? blue : gold;
    ctx.save();
    ctx.scale(ratio, ratio);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.textBaseline = 'middle';
    const size = small ? 10 : compact ? 11 : 12,
      pad = small ? 6 : compact ? 8 : 14;
    const font = (s = 0, weight = 580) => {
      ctx.font = weight + ' ' + (size + s) + 'px system-ui, sans-serif';
    };
    const label = (text, x, y, ink, align = 'left') => {
      ctx.textAlign = align;
      ctx.fillStyle = ink;
      ctx.fillText(text, x, y + 0.1);
    };
    const occupied = [];
    const box = (x, y, width, height, stroke = false) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, width, height, 6);
      else ctx.rect(x, y, width, height);
      ctx.fillStyle = 'rgba(4,16,28,.87)';
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = 'rgba(170,216,242,.19)';
        ctx.stroke();
      }
      occupied.push([x - 3, y - 4, width + 6, height + 8]);
    };
    const trace = (x1, y1, x2, y2, stroke, width = 1) => {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    const tag = header(v),
      band = small ? 18 : 23;
    if (pair || v.labels) {
      font();
      const title = tag + (w > 350 ? '   ·   ' + G.pose(v.i).d.resolution + ' Å' : '');
      const width = ctx.measureText(title).width + 14;
      box(pad, pad, width, band);
      label(title, pad + 7, pad + band / 2, pair ? color : white);
      if (chosen.length === 2) {
        const value = angstrom(G.distance(chosen[0].p, chosen[1].p));
        font(1, 680);
        const rw = ctx.measureText(value).width + 14;
        const x = width + rw + 3 * pad <= w ? w - pad - rw : pad;
        const y = x === pad ? pad + band + 2 : pad;
        box(x, y, rw, band);
        label(value, x + rw / 2, y + band / 2, color, 'center');
      }
    }
    // Select a round-number scale bar in physical coordinates, including on export.
    const scale = c.scale / ratio,
      limit = min(80, w * 0.26);
    const target = limit / scale,
      unit = 10 ** Math.floor(Math.log10(target));
    const span = (target >= 5 * unit ? 5 : target >= 2 * unit ? 2 : 1) * unit;
    const len = scale * span;
    const bottom = h - pad,
      sw = max(len, small ? 30 : 38);
    font(-1);
    box(pad - 3, bottom - 29, sw + 12, 32);
    const x0 = pad + 3 + (sw - len) / 2;
    label(Number(span.toPrecision(2)) + ' Å', pad + 3 + sw / 2, bottom - 18, white, 'center');
    trace(x0, bottom - 6, x0 + len, bottom - 6, white, 1.25);
    for (const x of [x0, x0 + len]) trace(x, bottom - 9, x, bottom - 3, white, 1.25);
    if (v.mode === 'pocket' && !v.i && v.map) {
      font();
      const txt = v.sigma.toFixed(1) + ' σ',
        tw = ctx.measureText(txt).width + 14;
      box(w - pad - tw, bottom - band, tw, band);
      label(txt, w - pad - 7, bottom - band / 2, blue, 'right');
    }
    // Axis convention from the TM termini. The arrow rotates with the molecule.
    if (v.mode === 'whole' && v.labels && !compact) {
      const x = w - pad - 26,
        y = bottom - 33,
        u = c.r[1],
        d = -c.u[1];
      const o = t('세포 밖', 'Outside'),
        aw = max(60, ctx.measureText(o).width + 12);
      box(x - aw / 2, y - 24, aw, 62);
      font(-1);
      trace(x, y, x + u * 17, y + d * 17, mint, 1.5);
      ctx.fillStyle = mint;
      ctx.beginPath();
      ctx.arc(x + u * 17, y + d * 17, 3, 0, 2 * Math.PI);
      ctx.fill();
      trace(x, y, x - u * 17, y - d * 17, '#91aec8', 1.2);
      label(o, x, y + 27, mint, 'center');
    }
    if (!v.labels) {
      ctx.restore();
      return;
    }
    const objects = [];
    function spot(p, name, ink, rad) {
      const [x, y] = project(p);
      if (x < 0 || x > w || y < 0 || y > h) return;
      const r = clamp(rad * scale + 2, 4, 32);
      objects.push({ x, y, r, ink, name });
    }
    if (chosen.length) {
      chosen.forEach((a, j) => {
        const name = pair
          ? G.tag(a)
          : a.type === 'sugar' && v.mode === 'pocket' && !v.points?.length
            ? (v.i ? a.n + '·' : '') + a.name
            : atomTag(a);
        const radius = pair
          ? 0.88
          : v.mode === 'whole'
            ? v.space
              ? 1.65
              : 1.05
            : a.type === 'sugar'
              ? 0.47
              : 0.36;
        spot(a.p, name, j === 0 || pair ? color : mint, radius);
      });
    } else {
      const pk = G.pocket(v.i, v.form);
      const title = v.i ? t('맥아당', 'Maltose') : (v.form ? 'β' : 'α') + ' · ' + t('포도당', 'Glucose');
      spot(pk.center, title, color, 3.3);
    }
    if ((v.points?.length === 2 && !pair) || (v.mode === 'pocket' && !v.contacts && chosen.length === 2)) {
      const [[ax, ay], [bx, by]] = chosen.map((a) => project(a.p));
      ctx.setLineDash([4, 3]);
      trace(ax, ay, bx, by, gold, 1.3);
      ctx.setLineDash([]);
    }
    // Candidate label locations fan away from the second atom. Reject overlapping
    // plaques and the projected atoms themselves before drawing a leader.
    for (const { x, y, r, ink } of objects) {
      occupied.push([x - r - 3, y - r - 3, 2 * r + 6, 2 * r + 6]);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    font(0, 620);
    if (v.mode === 'pocket') {
      const edge = clamp(scale * 0.52, 3, 27);
      for (const atom of G.pocket(v.i, v.form).sugar) {
        const [x, y] = project(atom.p);
        occupied.push([x - edge, y - edge, 2 * edge, 2 * edge]);
      }
    }
    for (const [j, { x, y, r, ink, name }] of objects.entries()) {
      if (small && pair) continue;
      const other = objects[1 - j];
      let dx = other ? x - other.x : x - w * 0.5,
        dy = other ? y - other.y : y - h * 0.5;
      if (!other && v.mode === 'whole') {
        dx = 1;
        dy = -0.22;
      }
      const start = Math.atan2(dy, dx),
        tw = ctx.measureText(name).width + 13,
        th = band;
      if (tw > w - 2 * pad) continue;
      let best = null;
      for (const delta of [0, 0.51, -0.51, 1.02, -1.02, 1.56, -1.56, 2.15, -2.15, Math.PI]) {
        const a = start + delta;
        const offset = r + (compact ? 12 : 28);
        const bx = clamp(x + Math.cos(a) * (offset + tw * 0.5) - tw * 0.5, pad, w - pad - tw);
        const by = clamp(y + Math.sin(a) * (offset + th * 0.5) - th * 0.5, pad, h - pad - th);
        const tx = clamp(x, bx, bx + tw),
          ty = clamp(y, by, by + th);
        const distance = hypot(tx - x, ty - y);
        if (distance < r + 1) continue;
        const clash = occupied.some(([u, v, b, d]) => bx < u + b && bx + tw > u && by < v + d && by + th > v);
        if (clash) continue;
        const score = Math.abs(delta) * 5 + Math.abs(distance - offset) * 0.6;
        if (!best || score < best.score) best = { bx, by, tx, ty, distance, score };
      }
      if (!best) continue;
      const { bx, by, tx, ty, distance } = best;
      const sx = x + ((tx - x) * r) / distance,
        sy = y + ((ty - y) * r) / distance;
      trace(sx, sy, tx, ty, '#041221cf', 2.6);
      trace(sx, sy, tx, ty, ink, 1.1);
      box(bx, by, tw, th, true);
      label(name, bx + tw / 2, by + th / 2, ink, 'center');
    }
    ctx.restore();
  }
  S.Glut3Marks = Object.freeze({ draw, selection, header, atomTag, angstrom });
})(globalThis.HWMStudio);
