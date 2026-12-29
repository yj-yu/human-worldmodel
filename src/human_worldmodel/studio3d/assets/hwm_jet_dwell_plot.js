/* A time-by-time pairing of the same retained mass. Both marginal
 * histograms have fixed scales when switching couplings. Bin the image,
 * not the mass returned by pointer and keyboard queries. */
(function (S) {
  'use strict';
  const blue = '#8cbbf7',
    violet = '#b3a3ff',
    amber = '#ffb878',
    mint = '#61ded2';
  function layout(w, h, grid) {
    const x = 31,
      y = 25,
      right = w - 5,
      bottom = h - 18;
    const a = grid.first,
      c = grid.last + 1 - a;
    const sx = (right - x) / c,
      sy = (bottom - y) / c;
    const X = (i) => x + (i - a) * sx,
      Y = (j) => y + (j - a) * sy;
    return {
      x,
      y,
      right,
      bottom,
      X,
      Y,
      sx,
      sy,
      a,
      c,
      point(px, py) {
        return [a + (px - x) / sx - 0.5, a + (py - y) / sy - 0.5];
      },
    };
  }
  function plot(canvas, grid, sheet, stamp) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 80 || h < 60) return null;
    const z = S.JetDraw.init(canvas, w, h, 2);
    const box = layout(w, h, grid),
      { x, y, right, bottom, X, Y, sx, sy, a, c } = box;
    z.fillStyle = '#081929';
    z.fillRect(x, y, right - x, bottom - y);
    z.beginPath();
    z.moveTo(x, y);
    z.lineTo(right, bottom);
    z.lineTo(x, bottom);
    z.closePath();
    z.fillStyle = '#152c40';
    z.fill();
    const nx = Math.min(c, Math.floor((right - x) * 2)),
      ny = Math.min(c, Math.floor((bottom - y) * 2));
    const W = (right - x) / nx,
      H = (bottom - y) / ny;
    const cells = new Float64Array(nx * ny),
      long = new Float64Array(cells.length);
    let max = 0;
    sheet.each((i, j, v) => {
      const k = Math.floor(((i - a + 0.5) * nx) / c) + nx * Math.floor(((j - a + 0.5) * ny) / c);
      cells[k] += v;
      max = Math.max(max, cells[k]);
      if (j - i >= sheet.d) long[k] += v;
    });
    function ink(from, to, v) {
      const q = Math.log1p((128 * v) / max) / Math.log(129);
      return 'rgb(' + from.map((b, i) => Math.round(b + (to[i] - b) * Math.sqrt(q))).join(',') + ')';
    }
    const cold = [17, 40, 59],
      short = [255, 170, 112],
      far = [73, 230, 207];
    const ramp = new Map();
    for (let r = 0; r < ny; r++) {
      for (let t = 0; t < nx; t++) {
        const k = r * nx + t,
          v = cells[k];
        if (!(v > 0)) continue;
        const share = Math.round((8 * long[k]) / v);
        const level = Math.max(1, Math.round(360 * Math.sqrt(v / max)));
        const code = share * 400 + level;
        let shade = ramp.get(code);
        if (!shade) {
          shade = ink(
            cold,
            short.map((q, j) => q + ((far[j] - q) * share) / 8),
            max * (level / 360) ** 2,
          );
          ramp.set(code, shade);
        }
        z.fillStyle = shade;
        // Quantize the rectangle's outer edges on a 2x backing grid.
        const l = Math.round(2 * (x + t * W)),
          u = Math.round(2 * (y + r * H));
        z.fillRect(
          l / 2,
          u / 2,
          (Math.round(2 * (x + (t + 1) * W)) - l) / 2,
          (Math.round(2 * (y + (r + 1) * H)) - u) / 2,
        );
      }
    }
    const M = Math.max(...grid.entry, ...grid.renal);
    // Outline supplies across the top and exits along the left edge.
    function band(key, horiz, color) {
      z.beginPath();
      z.moveTo(horiz ? x : x - 3, horiz ? y - 3 : y);
      for (let i = a; i < a + c; i++) {
        const v = grid[key][i] / M;
        z.lineTo(horiz ? X(i + 0.5) : x - 3 - 23 * v, horiz ? y - 3 - 19 * v : Y(i + 0.5));
      }
      z.lineTo(horiz ? right : x - 3, horiz ? y - 3 : bottom);
      z.lineWidth = 1.25;
      z.strokeStyle = color;
      z.stroke();
      z.fillStyle = color + '66';
      z.fill();
    }
    band('entry', true, blue);
    band('renal', false, violet);
    z.beginPath();
    z.moveTo(x, y);
    z.lineTo(right, bottom);
    z.strokeStyle = '#6890ab77';
    z.lineWidth = 1;
    z.stroke();
    if (sheet.d < c) {
      z.beginPath();
      z.setLineDash([2, 3]);
      z.moveTo(x, Y(a + sheet.d - 0.5));
      z.lineTo(X(a + c - sheet.d + 0.5), bottom);
      z.strokeStyle = '#ecf8ffad';
      z.stroke();
      z.setLineDash([]);
    }
    z.font = '500 11px system-ui,sans-serif';
    z.fillStyle = '#abc3da';
    const labels = c > 4 ? 3 : 2;
    for (let k = 0; k < labels; k++) {
      const j = Math.round(a + (c * k) / (labels - 1));
      z.textAlign = k === 0 ? 'left' : k === labels - 1 ? 'right' : 'center';
      z.fillText(stamp(j), X(j), bottom + 10, (right - x) / labels - 4);
    }
    z.textAlign = 'right';
    z.font = 'bold 11.5px system-ui,sans-serif';
    z.fillStyle = mint;
    z.fillText(
      '≥ ' +
        sheet.d +
        '    ' +
        ((100 * sheet.hist.subarray(sheet.d).reduce((p, q) => p + q, 0)) / grid.mg).toFixed(1) +
        '%',
      right - 7,
      y + 13,
      (right - x) * 0.62,
    );
    z.fillStyle = amber;
    z.fillText(
      '< ' +
        sheet.d +
        '    ' +
        ((100 * sheet.hist.subarray(0, sheet.d).reduce((p, q) => p + q, 0)) / grid.mg).toFixed(1) +
        '%',
      right - 7,
      y + 31,
      (right - x) * 0.62,
    );
    return { w, h, ...box };
  }
  function hover(el, box, hit, minute) {
    const { w, h, x, y, right, bottom, X, Y, sx, sy } = box;
    const z = S.JetDraw.init(el, w, h, 2);
    const u = X(hit.i + 0.5),
      v = Y(hit.j + 0.5);
    z.strokeStyle = '#e2f4ffb0';
    z.lineWidth = 1;
    z.setLineDash([3, 3]);
    z.beginPath();
    z.moveTo(u, 1);
    z.lineTo(u, bottom);
    z.moveTo(2, v);
    z.lineTo(right, v);
    z.stroke();
    z.setLineDash([]);
    z.fillStyle = blue;
    z.fillRect(u - 1.2, 1, 2.4, y - 2);
    z.fillStyle = violet;
    z.fillRect(2, v - 1.2, x - 3, 2.4);
    z.beginPath();
    z.arc(u, v, Math.min(8, Math.max(4, 0.5 * Math.min(sx, sy) + 1)), 0, 2 * Math.PI);
    z.lineWidth = 4;
    z.strokeStyle = '#00152c';
    z.stroke();
    z.lineWidth = 1.6;
    z.strokeStyle = '#fafaff';
    z.stroke();
    // The body is at a bin boundary. The blue and violet selectors
    // denote intervals, so they stay at cell centers during playback.
    if (minute != null && minute >= box.a && minute <= box.a + box.c) {
      const x0 = X(minute),
        y0 = Y(minute);
      z.beginPath();
      z.moveTo(x0 - 4.5, 2);
      z.lineTo(x0 + 4.5, 2);
      z.lineTo(x0, 11);
      z.closePath();
      z.moveTo(2, y0 - 4.5);
      z.lineTo(2, y0 + 4.5);
      z.lineTo(11, y0);
      z.closePath();
      z.strokeStyle = '#071421';
      z.lineWidth = 2.8;
      z.stroke();
      z.fillStyle = '#ffd284';
      z.fill();
    }
  }
  S.JetDwellPlot = Object.freeze({ plot, hover, layout });
})(globalThis.HWMStudio);
