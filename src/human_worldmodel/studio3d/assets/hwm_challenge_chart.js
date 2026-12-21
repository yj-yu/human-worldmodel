/* Preserve the preceding issuance when an assay becomes available. Lines
 * connect 30-minute samples without inserting extra observations. */
(function (S) {
  'use strict';
  const colors = ['#64e0cf', '#ffbd7c'];
  function draw(canvas, t, trial, j, outcome, locked = null) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return null;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / w, canvas.height / h);
    const { current: a, prior: b } = trial;
    const color = colors[j];
    const left = w < 360 ? 36 : 43,
      right = w < 360 ? 18 : 25,
      top = 20,
      bottom = h - 29;
    const lower = Math.min(
      ...a.path.map((r) => r[j]),
      ...b.path.map((r) => r[j]),
      ...(a.band?.map((r) => r?.[j][0] ?? Infinity) || []),
      outcome ?? Infinity,
    );
    const lo = locked?.lo ?? (j ? 0 : Math.min(50, Math.max(0, 10 * Math.floor((lower - 4) / 10))));
    const max = Math.max(
      80,
      ...a.path.map((r) => r[j]),
      ...b.path.map((r) => r[j]),
      ...(a.band?.map((r) => r?.[j][1] || 0) || []),
      outcome ?? 0,
    );
    const magnitude = 10 ** Math.floor(Math.log10((max - lo) / 3));
    const step =
      ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10].find((v) => 3 * v * magnitude >= max - lo) || 10) * magnitude;
    const hi = locked?.hi ?? lo + 3 * step;
    const x = (i) => left + ((w - left - right) * i) / 4;
    const y = (q) => top + (bottom - top) * (1 - (q - lo) / (hi - lo));
    const fromY = (y) => lo + ((bottom - y) * (hi - lo)) / (bottom - top);
    const pos = (v, i) => [x(i), y(v[j])];
    const text = (v, u, z, style, align = 'center') => {
      ctx.fillStyle = style;
      ctx.textAlign = align;
      ctx.fillText(v, u, z);
    };
    function line(points, stroke, width = 1, pattern = []) {
      ctx.beginPath();
      ctx.setLineDash(pattern);
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function circle(p, r, fill, stroke, thickness = 1.6) {
      ctx.beginPath();
      ctx.arc(...p, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.lineWidth = thickness;
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    }
    const end = a.cut,
      colorText = '#aabfd0';
    ctx.fillStyle = '#071522';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1129387d';
    ctx.fillRect(x(0), top, x(end) - x(0), bottom - top);
    ctx.font = (w < 375 ? '10.5' : '11.5') + 'px system-ui,sans-serif';
    ctx.textBaseline = 'middle';
    for (let k = 0; k < 4; k++) {
      const val = lo + ((hi - lo) * k) / 3,
        py = y(val);
      line(
        [
          [x(0), py],
          [x(4), py],
        ],
        '#23394b',
      );
      text(Number(val.toFixed(1)), x(0) - 7, py, colorText, 'right');
    }
    for (let i = 0; i <= 4; i++) {
      const selected = end === i;
      line(
        [
          [x(i), top],
          [x(i), bottom],
        ],
        selected ? '#819cae' : '#253849',
        1,
        selected ? [3, 3] : [],
      );
      text(
        i ? i * 30 + (w > 430 ? t('분', 'm') : '') : t('공복', '0'),
        x(i),
        h - 13,
        selected ? '#fff' : colorText,
      );
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top - 9, w, bottom - top + 18);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const lineA = a.path.map(pos),
      lineB = b.path.map(pos);
    if (a.band) {
      const ribbon = [lineA[end]];
      for (let i = end + 1; i < 5; i++) ribbon.push([x(i), y(a.band[i][j][1])]);
      for (let i = 4; i > end; i--) ribbon.push([x(i), y(a.band[i][j][0])]);
      ctx.beginPath();
      ribbon.forEach(([u, v], i) => (i ? ctx.lineTo(u, v) : ctx.moveTo(u, v)));
      ctx.closePath();
      ctx.fillStyle = color + '20';
      ctx.fill();
      const p = x(4),
        [lower, upper] = a.band[4][j].map(y);
      line(
        [
          [p - 4, lower],
          [p + 4, lower],
          [p, lower],
          [p, upper],
          [p - 4, upper],
          [p + 4, upper],
        ],
        color + '76',
        1,
      );
    }
    if (end) {
      line(lineB.slice(end - 1), '#94a6c0', 1.65, [2, 4]);
      for (const point of lineB.slice(end)) circle(point, 2.25, '#8ea1ba');
    }
    line(lineA.slice(0, end + 1), color, 2.5);
    line(lineA.slice(end), color, 2.4, [6, 4]);
    lineA.forEach((p, i) => {
      const observed = a.input[i]?.[j] != null;
      if (observed || i === 4) circle(p, i === 4 ? 10 : 8, color + '1b');
      circle(
        p,
        observed || i === 4 ? 4.8 : 3.15,
        observed ? color : '#071522',
        i === 4 ? '#fff' : color,
        i === 4 ? 2.1 : 1.6,
      );
    });
    if (outcome !== null) {
      const py = y(outcome),
        px = x(4);
      line(
        [
          [px, py - 5],
          [px + 5, py],
          [px, py + 5],
          [px - 5, py],
          [px, py - 5],
        ],
        '#ea9dd4',
        2.4,
      );
    }
    ctx.restore();
    canvas.dataset.cursor = lineA[end].map(Math.round).join(',');
    return { lo, hi, x, y, fromY, points: lineA, cut: end };
  }
  S.ChallengeChart = Object.freeze({ colors, draw });
})(globalThis.HWMStudio);
