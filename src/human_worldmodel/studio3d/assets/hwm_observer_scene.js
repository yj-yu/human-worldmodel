/* Orthographic slice through the two-assay observation space.
 * The horizontal plane z=0 means equal dinner and lunch predictions.
 * Its projection has an analytic inverse, including after rotation. */
(function (S) {
  'use strict';
  const O = S.Observer;
  const colors = { replace: '#ffb16d', correct: '#63e7de' };
  const keys = ['replace', 'correct'];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const home = () => ({ yaw: -0.66, pitch: 0.46 });
  function surface(result, side, j) {
    const { pair, model } = result,
      other = pair[1 - side],
      sign = side === 0 ? -1 : 1;
    const value = (key, g, i) =>
      sign * (Math.max(0, O.read(model, pair[side], key, j, g, i)) - other.outputs[key].final[j]);
    const sample = (key, x, y) => value(key, 125 + 75 * x, 65 + 65 * y);
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => keys.map((k) => Math.abs(sample(k, x, y)))));
    const step = Math.max(...corners) > 65 ? 20 : 5;
    const range = Math.max(step, Math.ceil(Math.max(...corners) / step) * step);
    return { sample, range };
  }
  function projection(w, h, angle, plot) {
    const c = Math.cos(angle.yaw),
      s = Math.sin(angle.yaw),
      p = Math.sin(angle.pitch);
    const len = Math.abs(c) + Math.abs(s);
    // The two surfaces share one frame. Fit their union, including zero and
    // possible clipping kinks on the domain edges. The active readings do
    // not change this framing while the probe moves.
    let low = -len * p,
      high = len * p;
    const height = 0.85;
    if (plot)
      for (let a = -1; a <= 1; a += 1 / 16)
        for (const [x, y] of [
          [a, -1],
          [a, 1],
          [-1, a],
          [1, a],
        ]) {
          for (const k of keys) {
            const v = (x * s - y * c) * p - (plot.sample(k, x, y) / plot.range) * height;
            low = Math.min(low, v);
            high = Math.max(high, v);
          }
        }
    const small = w < 470;
    const visibleHeight = h - (small ? 57 : 74);
    const size = Math.min((w - (small ? 42 : 88)) / (2 * len), visibleHeight / (high - low));
    const across = Math.min((w - (small ? 42 : 106)) / (2 * len), size * 1.38);
    const origin = [w / 2 + (small ? 5 : 10), h / 2 + (small ? 4 : 11) - (size * (high + low)) / 2];
    const forward = (x, y, z = 0) => {
      const depth = x * s - y * c;
      return [
        origin[0] + (x * c + y * s) * across,
        origin[1] + (depth * p - z * height) * size,
        depth * Math.cos(angle.pitch) + height * z * p,
      ];
    };
    const inverse = (px, py) => {
      const u = (px - origin[0]) / across,
        v = (py - origin[1]) / (size * p);
      return [c * u + s * v, s * u - c * v];
    };
    return { forward, inverse, heightPerUnit: plot ? (height * size) / plot.range : null };
  }
  const nfmt = (x) => (Math.abs(x) < 0.005 ? '0.00' : (x > 0 ? '+' : '−') + Math.abs(x).toFixed(2));
  function draw(canvas, t, result, side, j, angle, visible) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 110 || h < 105) return null;
    const ratio = clamp(window.devicePixelRatio || 1, 1, 2.5);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const { sample, range } = surface(result, side, j);
    const { forward: project, inverse, heightPerUnit } = projection(w, h, angle, { sample, range });
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const tiny = w < 470;
    const font = tiny ? 10 : 12;
    const trace = (arr, close = false) => {
      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) ctx[i ? 'lineTo' : 'moveTo'](arr[i][0], arr[i][1]);
      if (close) ctx.closePath();
    };
    const drawLine = (points, color, width = 1, dash = []) => {
      trace(points);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const dot = (p, r, color, stroke, line = 1.5) => {
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = line;
        ctx.stroke();
      }
    };
    function text(str, x, y, color, weight = 500, px = font) {
      ctx.font = weight + ' ' + px + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const d = ctx.measureText(str).width / 2;
      const tx = clamp(x, d + 4, w - 4 - d),
        ty = clamp(y, px, h - px);
      ctx.strokeStyle = '#081520db';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeText(str, tx, ty);
      ctx.fillStyle = color;
      ctx.fillText(str, tx, ty);
    }
    const edges = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const points = edges.map(([x, y]) => project(x, y));
    trace(points, true);
    const haze = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, Math.min(w, h) * 0.54);
    haze.addColorStop(0, '#425e7869');
    haze.addColorStop(1, '#15283933');
    ctx.fillStyle = haze;
    ctx.fill();
    for (let k = -5; k <= 5; k++) {
      const a = k / 5;
      const tint = k === 0 ? '#688299b5' : '#5c728d42';
      drawLine([project(a, -1), project(a, 1)], tint, k === 0 ? 1 : 0.75);
      drawLine([project(-1, a), project(1, a)], tint, k === 0 ? 1 : 0.75);
    }
    drawLine([...points, points[0]], '#708ba5bc');
    // A fixed ruler avoids a disappearing corner label as the plot rotates.
    const step = range >= 60 ? 20 : range >= 18 ? 10 : 5;
    const tick = heightPerUnit * step;
    const xAxis = tiny ? 15 : 27;
    const half = tiny ? 23 : 40;
    const len = Math.max(1, Math.floor(half / tick));
    const titleY = h * 0.53;
    if (len * tick < h * 0.38) {
      drawLine(
        [
          [xAxis, titleY - len * tick],
          [xAxis, titleY + len * tick],
        ],
        '#68839a',
        1,
      );
      for (let k = -len; k <= len; k++) {
        const y = titleY - k * tick;
        drawLine(
          [
            [xAxis - 3, y],
            [xAxis + 3, y],
          ],
          '#8aa1b5',
          1.1,
        );
      }
      text('+' + step * len, xAxis, titleY - len * tick - 10, '#aec5db', 600);
      text('−' + step * len, xAxis, titleY + len * tick + 10, '#aec5db', 600);
    }
    const active = visible === 'both' ? keys : [visible];
    const count = tiny ? 16 : 24;
    const nodes = Array.from({ length: count + 1 }, (_, i) => (2 * i) / count - 1);
    const tiles = [];
    const agree = [];
    const point = (k, x, y) => project(x, y, sample(k, x, y) / range);
    for (const key of active) {
      const mesh = nodes.map((x) => nodes.map((y) => point(key, x, y)));
      for (let a = 0; a < count; a++)
        for (let b = 0; b < count; b++) {
          const p = [mesh[a][b], mesh[a + 1][b], mesh[a + 1][b + 1], mesh[a][b + 1]];
          const z = sample(key, (nodes[a] + nodes[a + 1]) * 0.5, (nodes[b] + nodes[b + 1]) * 0.5) / range;
          tiles.push({
            key,
            p,
            depth: p.reduce((v, d) => v + d[2], 0),
            z,
            edge: a === 0 || b === 0 || a === count - 1 || b === count - 1,
          });
        }
    }
    tiles.sort((a, b) => a.depth - b.depth);
    ctx.lineJoin = 'round';
    for (const { key, p, z, edge } of tiles) {
      const blue = key === 'correct';
      trace(p, true);
      ctx.fillStyle = blue ? '#19c9bd' : '#ff8a42';
      ctx.globalAlpha = (visible === 'both' ? 0.19 : 0.31) + 0.094 * z;
      ctx.fill();
      ctx.strokeStyle = colors[key];
      ctx.lineWidth = edge ? 0.82 : 0.55;
      ctx.globalAlpha = (edge ? 0.58 : 0.34) + 0.12 * z;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const key of active) {
      for (const a of [-1, 1]) {
        drawLine(
          nodes.map((x) => point(key, x, a)),
          colors[key] + 'bc',
          1.15,
        );
        drawLine(
          nodes.map((y) => point(key, a, y)),
          colors[key] + 'bc',
          1.15,
        );
      }
    }
    // Draw crossings of the two displayed (floored) responses, interpolating
    // within each grid cell. Do not turn a region of equality into a line.
    if (visible === 'both') {
      const delta = (x, y) => sample('replace', x, y) - sample('correct', x, y);
      for (let a = 0; a < count; a++)
        for (let b = 0; b < count; b++) {
          const quad = [
            [a, b],
            [a + 1, b],
            [a + 1, b + 1],
            [a, b + 1],
          ].map(([x, y]) => [nodes[x], nodes[y], delta(nodes[x], nodes[y])]);
          const hit = [];
          for (const [i, [x, y, d]] of quad.entries()) {
            const [xx, yy, e] = quad[(i + 1) % 4];
            if (d >= 0 === e >= 0) continue;
            const q = d / (d - e);
            hit.push(point('correct', x + (xx - x) * q, y + (yy - y) * q));
          }
          if (hit.length === 2) agree.push(hit);
        }
      for (const line of agree) drawLine(line, '#eefaffae', 1.4);
    }

    function baseAxis(label, op, hi, lo) {
      const a = op(1),
        b = op(-1);
      const beyond = (p) => [p[0] + (p[0] - w / 2) * 0.16, p[1] + (p[1] - h / 2) * 0.22];
      const [x, y] = beyond(a);
      text(label + ' ' + hi, x, y, '#cbe0f2', 600);
      if (!tiny) {
        const [xx, yy] = beyond(b);
        text(lo, xx, yy, '#92aac0');
      }
    }
    baseAxis(t('혈당', 'Glucose'), (v) => project(v, 0), 200, 50);
    baseAxis(t('인슐린', 'Insulin'), (v) => project(0, v), 130, 0);
    const [g, i] = result.pair[side].measurement,
      x = (g - 125) / 75,
      y = (i - 65) / 65;
    const marker = project(x, y);
    for (const p of [project(x, 1), project(x, -1), project(1, y), project(-1, y)])
      drawLine([p, marker], '#dae8fa99', 1, [2, 3]);
    const spots = active
      .map((key) => ({ p: point(key, x, y), key, gap: result.gap[key][j] }))
      .sort((a, b) => a.p[1] - b.p[1]);
    const stalk = [marker, ...spots.map((v) => v.p)].sort((a, b) => a[1] - b[1]);
    drawLine(stalk, '#020c18e0', 4);
    drawLine(stalk, '#fafcff', 1.7);
    dot(marker, 10, '#dbe9ff26', '#eeeeff70');
    dot(marker, 3, '#ffffff', '#102235', 1);
    const labelWidth = tiny ? 57 : 67;
    const left = marker[0] > w * 0.58 || (marker[0] > w * 0.4 && Math.cos(angle.yaw) < 0);
    let top = -1e6;
    for (const { p, key, gap } of spots) {
      const color = colors[key];
      ctx.shadowColor = color;
      ctx.shadowBlur = 11;
      dot(p, 5.4, color, '#f6fbff', 1.6);
      ctx.shadowBlur = 0;
      const mid = clamp(
        p[0] + (left ? -1 : 1) * (labelWidth / 2 + (tiny ? 12 : 22)),
        labelWidth / 2 + 5,
        w - labelWidth / 2 - 5,
      );
      const py = clamp(Math.max(p[1], top + 26), 15, h - (spots.length > 1 && top < 0 ? 41 : 15));
      top = py;
      drawLine([p, [mid, py]], color, 1.05);
      ctx.beginPath();
      ctx.roundRect(mid - labelWidth / 2, py - 10, labelWidth, 20, 6);
      ctx.fillStyle = '#071524f5';
      ctx.fill();
      ctx.strokeStyle = color + '88';
      ctx.lineWidth = 1;
      ctx.stroke();
      text(nfmt(gap), mid, py, color, 720, tiny ? 11 : 13);
    }
    return { marker, spots, inverse, range, tiles: tiles.length };
  }
  S.ObserverScene = Object.freeze({ home, projection, surface, draw, colors, nfmt });
})(globalThis.HWMStudio);
