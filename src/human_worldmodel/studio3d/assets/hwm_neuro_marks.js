/* Millimetre overlays. Only the anatomy and the user cursor share RAS
 * coordinates. The gold guide is a fixed example of a spectroscopy volume. */
(function (S) {
  'use strict';
  const M = S.NeuroMRI,
    C = S.NeuroCast;
  const gold = '#ffd585',
    mint = '#69f5e2',
    white = '#daeefe';
  function path(ctx, points, color, width = 1) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function dot(ctx, x, y, r, color, fill = false) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  function legend(ctx, s, x, y, color, size = 11, align = 'center') {
    ctx.save();
    ctx.font = `600 ${size}px system-ui,sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#04101edd';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.restore();
  }
  function scale(ctx, w, h, ppu, small) {
    const mm = [50, 20, 10, 5, 2, 1].find((d) => d * ppu < Math.min(w * 0.28, 115)) || 1;
    const x = small ? 9 : 16,
      y = h - (small ? 10 : 15),
      right = x + mm * ppu;
    const a = [
      [x, y - 3],
      [x, y + 2],
      [x, y],
      [right, y],
      [right, y - 3],
      [right, y + 2],
    ];
    path(ctx, a, '#030e17aa', 3.4);
    path(ctx, a, white, 1.2);
    legend(ctx, mm + ' mm', (x + right) / 2, y - 10, white, small ? 9 : 10);
  }
  function cursor(ctx, x, y, w, h, plane, big) {
    const r = big ? 6 : 3;
    const line = (p, q) => {
      path(ctx, [p, q], '#03141ccc', 2.5);
      path(ctx, [p, q], mint, 1);
    };
    const size = big ? 17 : 10;
    line([x - r, y], [plane ? 0 : x - size, y]);
    line([x + r, y], [plane ? w : x + size, y]);
    line([x, y - r], [x, plane ? 0 : y - size]);
    line([x, y + r], [x, plane ? h : y + size]);
    if (!plane) {
      ctx.lineWidth = 1.4;
      dot(ctx, x, y, r, mint);
      dot(ctx, x, y, 1.4, white, true);
    }
  }
  function guide(ctx, segments, big) {
    ctx.save();
    for (const line of segments) path(ctx, line, '#331a09bb', big ? 3 : 2);
    ctx.setLineDash(big ? [5, 3] : [3, 2]);
    for (const line of segments) path(ctx, line, gold, big ? 1.45 : 1);
    ctx.restore();
  }
  function compass(ctx, f, w, h) {
    const r = h > 320 && w > 330 ? 23 : 16,
      x = w - r - 19,
      y = h - r - 19;
    ctx.lineWidth = 1;
    dot(ctx, x, y, r + 13, '#04142390', true);
    dot(ctx, x, y, r + 13, '#a2c4d747');
    const end = (i, s) => [x + s * r * f.right[i], y - s * r * f.up[i]];
    const tones = ['#ffaea9', mint, '#9ccfff'];
    for (const i of [0, 1, 2]) {
      const head = f.eye[i] > 0 ? 1 : -1;
      const a = end(i, -head),
        b = end(i, head);
      if (Math.hypot(a[0] - x, a[1] - y) < r * 0.38) continue;
      path(ctx, [a, [x, y]], tones[i] + '70');
      path(ctx, [[x, y], b], tones[i], 1.8);
      for (const sign of [-1, 1]) {
        const p = end(i, sign * 1.24);
        legend(ctx, ['LR', 'PA', 'IS'][i][sign > 0 ? 1 : 0], ...p, tones[i], 10);
      }
    }
    dot(ctx, x, y, 2.4, white, true);
  }
  function overlay(ctx, w, h, state, frame, big) {
    ctx.clearRect(0, 0, w, h);
    if (!frame) return;
    const project = (p) => {
      const [x, y] = frame.project(p);
      return [(x * w) / frame.width, (y * h) / frame.height];
    };
    if (state.guide) {
      const pts = M.guide.corners.map(project);
      guide(
        ctx,
        M.guide.edges.map(([i, j]) => [pts[i], pts[j]]),
        big,
      );
    }
    if (state.cross) cursor(ctx, ...project(state.point), w, h, false, big);
    if (big && w >= 205 && h >= 137) {
      scale(ctx, w, h, (frame.scale * w) / frame.width, w < 385 || h < 210);
      compass(ctx, frame, w, h);
    }
  }
  // Cache the small 1 mm image. Only one slab changes as the slider moves.
  function source(fields, layer, axis, z, canvas) {
    const { width, height, data } = M.sections(fields.t1, axis, z);
    const map = layer === 't1' ? null : M.sections(fields[layer], axis, z).data;
    const tint = C.palette[layer].slice;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d'),
      image = ctx.createImageData(width, height),
      a = image.data;
    for (let i = 0; i < data.length; i++) {
      const L = data[i],
        mix = map ? (map[i] * 0.6) / 255 : 0;
      if (!L && !mix) continue;
      a[i * 4] = L * 0.935 * (1 - mix) + mix * tint[0];
      a[i * 4 + 1] = (L * 0.98 + 5) * (1 - mix) + mix * tint[1];
      a[i * 4 + 2] = (L * 0.99 + 12) * (1 - mix) + mix * tint[2];
      a[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }
  function slab(axis) {
    const canvas = document.createElement('canvas');
    let tag = '';
    return function (ctx, w, h, fields, state, big) {
      ctx.clearRect(0, 0, w, h);
      const { point: p, layer } = state,
        z = p[axis];
      const margin = big ? Math.min(32, w * 0.08, h * 0.09) : Math.min(13, w * 0.06, h * 0.09);
      const projection = M.layout(axis, w, h, margin);
      const { point, scale: ppu } = projection;
      if (!fields) return projection;
      if (tag !== layer + z) {
        source(fields, layer, axis, z, canvas);
        tag = layer + z;
      }
      const iw = canvas.width * ppu,
        ih = canvas.height * ppu;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, (w - iw) / 2, (h - ih) / 2, iw, ih);
      const { centre, half } = M.guide;
      if (state.guide && Math.abs(z - centre[axis]) <= half[axis]) {
        const a = point(centre.map((v, i) => v - half[i])),
          b = point(centre.map((v, i) => v + half[i]));
        ctx.fillStyle = '#ffce5a20';
        ctx.fillRect(...a, b[0] - a[0], b[1] - a[1]);
        guide(ctx, [[a, [a[0], b[1]], b, [b[0], a[1]], a]], big);
      }
      if (state.cross) cursor(ctx, ...point(p), w, h, true, big);
      if (big && w > 196 && h > 130) scale(ctx, w, h, ppu, w < 365 || h < 212);
      if (w > 84 && h > 63) {
        const inset = big ? 13 : 8,
          pos = [
            [inset, h / 2],
            [w - inset, h / 2],
            [w / 2, inset + 1],
            [w / 2, h - inset - 1],
          ];
        Array.from(M.axes[axis].labels).forEach((letter, i) =>
          legend(ctx, letter, ...pos[i], white, big ? 12 : 9),
        );
      }
      return projection;
    };
  }
  S.NeuroMarks = Object.freeze({ overlay, slab, legend });
})(globalThis.HWMStudio);
