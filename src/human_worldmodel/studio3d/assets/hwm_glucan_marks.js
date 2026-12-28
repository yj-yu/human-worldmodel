/* Annotation coordinates share the atom renderer's orthographic projection. */
(function (S) {
  'use strict';
  const G = S.Glucan;
  const { hypot, min, max, cos, sin, PI, abs } = Math;
  const gold = '#ffd190',
    mint = '#84efdc',
    white = '#edf7ff',
    ink = '#05131eef';
  const clamp = (n, a, b) => max(a, min(b, n));
  const distance = (state) => (state.picks.length === 2 ? G.distance(...state.picks) : null);
  function measure(state) {
    const ids = state.picks;
    if (ids.length === 0) return '';
    return (
      ids.map(G.tag).join('  ↔  ') + (ids.length === 2 ? '   ' + distance(state).toFixed(3) + ' Å' : '')
    );
  }
  function draw(canvas, cam, state, dpr, t) {
    const w = cam.w,
      h = cam.h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    const small = w < 475 || h < 315,
      tiny = w < 320 || h < 222;
    const focus = state.picks.length ? state.picks : G.links[state.link].ids;
    const color = state.picks.length ? mint : gold;
    const width = tiny ? 45 : small ? 57 : 72,
      height = tiny ? 18 : small ? 22 : 26;
    const sz = tiny ? 10 : small ? 11.4 : 12.5;
    const points = cam.points;
    const shown = focus.filter(
      (i) =>
        points[i] && points[i][0] > 1 && points[i][0] < w - 1 && points[i][1] > 1 && points[i][1] < h - 1,
    );
    const taken = [];
    function line(x, y, a, b, tone, n) {
      c.beginPath();
      c.strokeStyle = tone;
      c.lineWidth = n;
      c.moveTo(x, y);
      c.lineTo(a, b);
      c.stroke();
    }
    function circle(x, y, r, col, sw) {
      c.beginPath();
      c.arc(x, y, r, 0, 2 * PI);
      if (sw) {
        c.strokeStyle = col;
        c.lineWidth = sw;
        c.stroke();
      } else {
        c.fillStyle = col;
        c.fill();
      }
    }
    function box(x, y, l, h, r, fill, stroke) {
      c.beginPath();
      c.roundRect(x - l / 2, y - h / 2, l, h, r);
      c.fillStyle = fill;
      c.fill();
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = 1;
        c.stroke();
      }
    }
    function write(s, x, y, col, size, maxw) {
      c.font = '600 ' + size + 'px system-ui,sans-serif';
      c.fillStyle = col;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(s, x, y + 0.5, maxw);
    }
    if (state.picks.length === 2 && points[focus[0]] && points[focus[1]]) {
      const [a, b] = focus.map((i) => points[i]);
      line(a[0], a[1], b[0], b[1], ink, 3.6);
      c.setLineDash([4, 3]);
      line(a[0], a[1], b[0], b[1], mint, 1.8);
      c.setLineDash([]);
    }
    if ((state.names || state.picks.length) && h >= 122) {
      const solid = state.style === 'solid';
      const radius = cam.scale * (solid ? 1.13 : state.style === 'map' ? 0.38 : 0.5);
      const margin = small ? 6 : 12;
      const low = margin + height / 2,
        high = h - margin - height / 2;
      for (const id of shown) {
        const idx = focus.indexOf(id),
          [x, y] = points[id];
        const text = tiny ? G.tag(id).replace(' · ', ' ') : G.tag(id);
        const size = min(max(2.65 * radius, small ? 47 : 77), max(49, min(h, w) * 0.38));
        const angle = state.picks.length ? (idx === 0 ? -2.44 : 0.66) : [-0.86, 2.95, 0.93][idx];
        let best = null,
          cost = Infinity;
        for (let k = 0; k < 30; k++) {
          const a = angle + (2 * PI * k) / 30;
          const cx = clamp(x + cos(a) * size, margin + width / 2, w - margin - width / 2);
          const cy = clamp(y + sin(a) * size, low, high);
          const d = hypot(cx - x, cy - y);
          const ax = width * 0.5,
            ay = height * 0.5;
          let loss = (1 - cos(a - angle)) * 7 + max(0, size * 0.73 - d);
          if (d < radius * 0.85 + ay) loss += 90;
          // Reserve the corners for the physical scale and the colour key.
          if (
            cy + ay > h - (small ? 37 : 46) &&
            (cx - ax < min(127, w * 0.25 + 36) || cx + ax > w - (small ? 146 : 189))
          )
            loss += 2200;
          for (const p of taken) {
            if (abs(p[0] - cx) < width + 5 && abs(p[1] - cy) < height + 5) loss += 2000;
          }
          for (const atom of cam.subset) {
            const pos = points[atom.id];
            const dx = max(0, abs(cx - pos[0]) - ax),
              dy = max(0, abs(cy - pos[1]) - ay);
            const gap = max(0, radius + 4 - hypot(dx, dy));
            const selected = focus.includes(atom.id);
            loss += gap * (selected ? 7 : 0.21);
            if (selected && atom.id !== id) {
              const f = clamp(((pos[0] - x) * (cx - x) + (pos[1] - y) * (cy - y)) / max(d * d, 0.001), 0, 1);
              const offset = hypot(pos[0] - x - f * (cx - x), pos[1] - y - f * (cy - y));
              loss += max(0, radius * 0.82 - offset) * 3;
            }
          }
          if (loss < cost) {
            best = [cx, cy];
            cost = loss;
          }
        }
        if (!best || cost > 1950) continue;
        const [cx, cy] = best;
        taken.push(best);
        line(x, y, cx, cy, ink, 3.2);
        line(x, y, cx, cy, color, 1.15);
        circle(x, y, 3.4, ink);
        circle(x, y, 2.3, color);
        box(cx, cy, width, height, 6, ink, color + '99');
        write(text, cx, cy, color, sz, width - 7);
      }
    }
    const maxWidth = min(h < 122 ? 46 : 86, w * (h < 122 ? 0.16 : 0.25)),
      v = maxWidth / cam.scale,
      base = 10 ** floorLog(v);
    const unit = ([5, 2, 1].find((x) => x * base <= v) || 1) * base,
      len = cam.scale * unit;
    const cy = h - (h < 122 ? 8 : small ? 14 : 20),
      cx = small ? 14 : 19;
    box(cx + len / 2, cy - 5, len + 20, h < 122 ? 24 : small ? 30 : 37, 7, '#061321c9');
    line(cx, cy, cx + len, cy, white, 1.65);
    for (const x of [cx, cx + len]) line(x, cy - 4, x, cy + 2, white, 1.6);
    write(
      Number(unit.toPrecision(3)) + ' Å',
      cx + len / 2,
      cy - (small ? 11 : 13),
      white,
      small ? 10 : 11.7,
      max(30, len + 9),
    );
  }
  function floorLog(x) {
    return Math.floor(Math.log10(x));
  }
  S.GlucanMarks = Object.freeze({ draw, measure, distance });
})(globalThis.HWMStudio);
