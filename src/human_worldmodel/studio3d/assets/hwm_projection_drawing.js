/* Orthographic overlays, section and one-dimensional material profile. */
(function (S) {
  'use strict';
  const colors = S.ProjectionPixels.colors;
  function display(canvas) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 1 || h < 1) return null;
    const dpr = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const c = canvas.getContext('2d');
    c.setTransform(width / w, 0, 0, height / h, 0, 0);
    c.clearRect(0, 0, w, h);
    return { c, w, h };
  }
  function film(canvas, rgba, frame) {
    const { width: w, height: h } = frame;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  }
  function line(c, x, y, u, v, color, width = 1, dash = []) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function label(c, msg, x, y, color = '#a7c5d8', align = 'left', size = 11) {
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.font = '600 ' + size + 'px system-ui, sans-serif';
    c.fillText(msg, x, y);
  }
  function dot(c, x, y, color) {
    c.beginPath();
    c.arc(x, y, 6, 0, Math.PI * 2);
    c.strokeStyle = '#101c2b';
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 1.4;
    c.stroke();
    c.beginPath();
    c.arc(x, y, 1.6, 0, Math.PI * 2);
    c.fillStyle = '#fff';
    c.fill();
  }
  function scaleBar(c, x, y, unit, limit) {
    const number = [200, 100, 50, 20, 10, 5, 2, 1].find((n) => n * unit < limit) || 1;
    const w = number * unit;
    for (let i = 0; i <= 4; i++)
      line(c, x + (w * i) / 4, y - (i === 0 || i === 4 ? 5 : 3), x + (w * i) / 4, y, '#b6d0d9');
    line(c, x, y, x + w, y, '#b6d0d9');
    label(c, number + ' mm', x, y - 14, '#b6d0d9', 'left', 10);
  }
  function hud(canvas, frame, col, row, heading, overlay, delta) {
    const scene = display(canvas);
    if (!scene) return;
    const { c, w, h } = scene,
      x = ((col + 0.5) * w) / frame.width,
      y = ((row + 0.5) * h) / frame.height;
    const edge = w < 210 ? 8 : 14,
      unit = (frame.scale * w) / frame.width / 1000;
    const sides = Math.abs(frame.m[0]) > 0.65 ? (frame.m[0] > 0 ? 'RL' : 'LR') : frame.m[6] < 0 ? 'AP' : 'PA';
    c.save();
    c.shadowColor = '#040c19';
    c.shadowBlur = 3;
    label(c, heading, edge, 18, '#cee6f1', 'left', w < 225 ? 10 : 12);
    if (w > 214) label(c, overlay, w - edge, 18, '#8eadbf', 'right', 10);
    scaleBar(c, edge, h - 13, unit, Math.min(0.26 * w, 92));
    if (delta) {
      label(c, '−', w - edge - 38, h - 18, '#49dafb', 'center', 13);
      label(c, '+', w - edge - 4, h - 18, '#ffac6f', 'center', 13);
      const p = c.createLinearGradient(w - edge - 30, 0, w - edge - 12, 0);
      p.addColorStop(0, '#43bee5');
      p.addColorStop(0.5, '#263548');
      p.addColorStop(1, '#ff9062');
      line(c, w - edge - 30, h - 18, w - edge - 12, h - 18, p, 4);
    }
    for (let side = 0; side < 2; side++) {
      const at = side ? w - edge : edge;
      label(c, sides[side], at, h * 0.48, '#b3ccdb', 'center', 11);
      for (let offset = -4; offset <= 4; offset++)
        if (offset) {
          const y = h * 0.48 + offset * 10;
          line(c, at - 2, y, at + 2, y, '#5d8199', 0.75);
        }
    }
    c.restore();
    const tone = '#6fefd8';
    if (row >= 0 && row < frame.height) {
      line(c, 0, y, w, y, '#0b1926a1', 1.8, [4, 4]);
      line(c, 0, y, w, y, '#7cf2dfc9', 0.85, [4, 4]);
      if (col >= 0 && col < frame.width) {
        line(c, x, y - 14, x, y - 7, tone);
        line(c, x, y + 7, x, y + 14, tone);
        dot(c, x, y, tone);
      }
    }
  }
  // Keep the mm aspect ratio. Depth increases towards the observer, so the
  // near side sits at the top. The transverse axis is the one on the film.
  function section(canvas, frame, lineData, probe, col, other, t) {
    const scene = display(canvas);
    if (!scene) return null;
    const { c, w, h } = scene;
    const seg = lineData.sections,
      mm = 1000 / frame.scale;
    let left = Infinity,
      right = -Infinity,
      back = Infinity,
      front = -Infinity;
    for (const arr of [seg, other?.sections || []])
      for (let i = 0; i < arr.length; i += 4) {
        left = Math.min(left, arr[i]);
        right = Math.max(right, arr[i] + 1);
        front = Math.max(front, arr[i + 2]);
        back = Math.min(back, arr[i + 3]);
      }
    if (right < left) {
      label(
        c,
        t('몸 안쪽으로 측정점을 옮겨 보세요', 'Choose a point inside the body'),
        w / 2,
        h / 2,
        '#a2bfcf',
        'center',
      );
      return null;
    }
    const k = Math.min((h - 28) / Math.max(20, front - back), (w - 16) / ((right - left) * mm));
    const px = mm * k,
      ox = w / 2 - ((left + right) * px) / 2,
      oy = h / 2 + ((front + back) * k) / 2;
    const axis = (x) => ox + x * px,
      depth = (z) => oy - z * k;
    for (let i = -20; i <= 20; i++) {
      const y = depth(i * 50);
      if (y > 0 && y < h) line(c, 0, y, w, y, '#203243', 0.65);
    }
    for (let i = 0; i < seg.length; i += 4) {
      const x = axis(seg[i]),
        m = seg[i + 1],
        y = depth(seg[i + 2]);
      c.fillStyle = m === 0 ? '#476078' : colors[m];
      c.fillRect(x, y, px + 0.41, k * (seg[i + 2] - seg[i + 3]) + 0.15);
    }
    if (other) {
      c.fillStyle = '#ffecbb9e';
      const a = other.sections;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i + 1] === 0 || a[i + 1] === 6) continue;
        const x = axis(a[i]);
        if (Math.floor(x / 2) % 2 === 0)
          for (const n of [2, 3]) c.fillRect(x, depth(a[i + n]), px + 0.1, 1.17);
      }
    }
    const cx = axis(col + 0.5),
      cy = depth(1000 * probe);
    line(c, cx, 3, cx, h - 3, '#091323bf', 2.6);
    line(c, cx, 3, cx, h - 3, '#94f9dd', 1.1);
    if (cx >= 0 && cx < w && cy > 2 && cy < h - 2) dot(c, cx, cy, '#88f1dc');
    label(c, t('가까움', 'Near'), 9, 11, '#a6bdc9', 'left', 10);
    label(c, t('멀어짐', 'Far'), 9, h - 11, '#a6bdc9', 'left', 10);
    return {
      locate(x, y) {
        return {
          col: Math.max(0, Math.min(frame.width - 1, Math.floor((x - ox) / px))),
          depth: (oy - y) / k / 1000,
        };
      },
    };
  }
  function stripe(canvas, spans, other = []) {
    const scene = display(canvas);
    if (!scene || (!spans.length && !other.length)) return;
    const { c, w, h } = scene;
    const all = spans.concat(other);
    const near = Math.max(...all.map((s) => s.near)),
      far = Math.min(...all.map((s) => s.far));
    const step = w / Math.max(1e-9, near - far);
    const draw = (items, y, height) => {
      for (const s of items) {
        c.fillStyle = colors[s.material];
        c.fillRect((near - s.near) * step, y, (s.near - s.far) * step, height);
      }
    };
    if (other.length) {
      draw(spans, 1, h * 0.6);
      c.globalAlpha = 0.6;
      draw(other, h * 0.73, h * 0.27);
    } else draw(spans, 1, h - 2);
  }
  S.ProjectionDrawing = Object.freeze({ film, hud, section, stripe });
})(globalThis.HWMStudio);
