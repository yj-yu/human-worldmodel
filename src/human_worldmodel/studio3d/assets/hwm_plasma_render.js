/* Nanometre viewport. The dolly uses one rigid camera rotation, including
 * the chosen molecule and all its neighbours. There is no atom morph. */
(function (S) {
  'use strict';
  const P = S.Plasma,
    G = P.solids;
  const { min, max, abs, pow, sqrt, cos, sin, acos, hypot, PI } = Math;
  const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  const inv = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const mul = (a, b) => {
    const r = new Array(9);
    for (let i = 0; i < 9; i++) {
      const j = i % 3,
        k = i - j;
      r[i] = a[k] * b[j] + a[k + 1] * b[j + 3] + a[k + 2] * b[j + 6];
    }
    return r;
  };
  // Shortest camera rotation including the half-turn case.
  function quaternion(m) {
    const a = m[0],
      b = m[4],
      c = m[8];
    const q = [1 + a + b + c, 1 + a - b - c, 1 - a + b - c, 1 - a - b + c];
    const k = q.indexOf(max(...q));
    const signs = [
      [0, m[7] - m[5], m[2] - m[6], m[3] - m[1]],
      [m[7] - m[5], 0, m[1] + m[3], m[2] + m[6]],
      [m[2] - m[6], m[1] + m[3], 0, m[5] + m[7]],
      [m[3] - m[1], m[2] + m[6], m[5] + m[7], 0],
    ][k];
    const t = sqrt(q[k]) * 2;
    return signs.map((v, i) => (i === k ? t / 4 : v / t));
  }
  function between(a, b, f) {
    if (f <= 0) return a;
    if (f >= 1) return b;
    const p = quaternion(a),
      q = quaternion(b),
      d = dot(p, q);
    const q2 = d < 0 ? q.map((v) => -v) : q;
    const t = acos(min(1, abs(d)));
    if (t < 1e-7) return a;
    const [w, x, y, z] = p.map((v, i) => (v * sin((1 - f) * t) + q2[i] * sin(f * t)) / sin(t));
    return [
      1 - 2 * y * y - 2 * z * z,
      2 * (x * y - z * w),
      2 * (x * z + y * w),
      2 * (x * y + z * w),
      1 - 2 * x * x - 2 * z * z,
      2 * (y * z - x * w),
      2 * (x * z - y * w),
      2 * (y * z + x * w),
      1 - 2 * x * x - 2 * y * y,
    ];
  }
  const smooth = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  const matrix = (pose) => P.rotation(pose.pitch, pose.yaw, 0);
  const line = (ctx, a, b, color, r = 1) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineWidth = r;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  function block(ctx, at, side) {
    const v = Array.from({ length: 8 }, (_, i) => at(...[1, 2, 4].map((i0) => side * (i & i0 ? 0.5 : -0.5))));
    for (const a of [1, 2, 4]) {
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) {
        if (i & a) continue;
        const b = i + a,
          p = v[i],
          q = v[b],
          front = p[2] + q[2] > 0;
        line(ctx, p, q, front ? '#94efea99' : '#69bec34d', front ? 1.2 : 1);
        for (let j = 1; j < 10; j++) {
          const n = j * 0.1;
          ctx.fillStyle = '#97ece590';
          ctx.fillRect(p[0] + (q[0] - p[0]) * n - 0.65, p[1] + (q[1] - p[1]) * n - 0.65, 1.3, 1.3);
        }
      }
    }
    for (const p of v) {
      ctx.fillStyle = p[2] > 0 ? '#a0e7db' : '#5294a2';
      ctx.beginPath();
      ctx.arc(p[0], p[1], 2, 0, 2 * PI);
      ctx.fill();
    }
  }
  function scaleBar(ctx, w, h, scale) {
    const ref = min(w * 0.28, 132) / scale;
    const n = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].filter((q) => q <= ref).at(-1) || 0.05;
    const width = n * scale,
      start = 17,
      y = h - 18;
    ctx.save();
    ctx.lineCap = 'square';
    ctx.font = '600 12px system-ui';
    ctx.fillStyle = '#cfebf4';
    ctx.shadowColor = '#082135';
    ctx.shadowBlur = 5;
    const label = n < 1 ? Math.round(n * 100) / 10 + ' Å' : n + ' nm';
    ctx.fillText(label, start, y - 8);
    line(ctx, [start, y], [start + width, y], '#ccecf3', 2);
    for (const x of [start, start + width]) line(ctx, [x, y - 3], [x, y + 3], '#d8f5f6', 1.5);
    ctx.restore();
    return n;
  }
  function nearest(field) {
    let best = Infinity,
      k = null;
    for (let j = 0; j < field.count; j++) {
      const p = field.points[j],
        d = p.x * p.x + p.y * p.y + p.z * p.z;
      if (d < best) {
        best = d;
        k = j;
      }
    }
    return k;
  }
  function camera(w, h, field, state) {
    const selected = field.points[state.selected],
      L = field.side,
      f = selected ? state.progress : 0,
      aim = selected ? mul(matrix(state.detail), inv(selected.r)) : null;
    const r = selected ? between(matrix(state.box), aim, smooth((f - 0.18) / 0.76)) : matrix(state.box);
    const size = min(w, h),
      base = (0.68 * size * state.box.zoom) / L;
    const scale = base * pow((size * 0.892 * state.detail.zoom) / base, smooth(f));
    const a = smooth(f / 0.39),
      cx = a * (selected?.x || 0),
      cy = a * (selected?.y || 0),
      cz = a * (selected?.z || 0);
    const proj = (x, y, z) => [w * 0.5 + x * scale, h * 0.5 - y * scale, z * scale];
    const at = (x, y, z) => proj(...P.rotate(r, x - cx, y - cy, z - cz));
    return { w, h, r, f, scale, at, selected, side: L };
  }
  function sampleShape(cam, field, state, buffer, ratio, moving) {
    const { w, h, scale, at, f } = cam;
    const model = state.form;
    const sticks = state.space ? 0 : smooth((f - 0.56) / 0.38);
    const base = [0.17, 0.152, 0.11],
      ends = [0.056, 0.053, 0.034];
    const colors = [9, 10, 8],
      dots = [];
    let drawn = 0;
    const focus = state.selected;
    buffer.shapes(w, h, ratio, (sphere, stick, d) => {
      const unit = scale * d;
      for (let i = 0; i < field.count; i++) {
        const p = field.points[i],
          center = at(p.x, p.y, p.z),
          selected = i === focus,
          near = selected && f > 0.72;
        const bound = scale * 0.63;
        if (center[0] < -bound || center[0] > w + bound || center[1] < -bound || center[1] > h + bound)
          continue;
        if (!selected && f > 0.25) {
          const reach = field.side * (1 - smooth((f - 0.25) / 0.57));
          if (abs(center[2]) > scale * reach || f > 0.82) continue;
        }
        const pts = [];
        const key = selected && f === 1 && model ? model : p.key;
        if (selected && f === 1) {
          const keyPose = matrix(state.detail);
          for (const g of G[key]) {
            const [x, y, z] = P.rotate(keyPose, ...g);
            pts.push([(w * 0.5 + x * scale * 0.1) * d, (h * 0.5 - y * scale * 0.1) * d, z * unit * 0.1]);
          }
        } else {
          for (const v of p.offsets) {
            const [x, y, z] = P.rotate(cam.r, ...v);
            pts.push([(center[0] + x * scale) * d, (center[1] - y * scale) * d, (center[2] + z * scale) * d]);
          }
        }
        if (selected) for (const pt of pts) dots.push(pt.map((v) => v / d));
        if (selected && sticks > 0.06)
          for (const [j, k] of G.bonds) {
            const active = (j === 0 && k === 6) || (j === 6 && k === 19);
            const tone = (j) => (j >= 12 ? 8 : j >= 6 ? 5 : 4);
            stick(pts[j], pts[k], unit * 0.019, active ? 6 : tone(j), active ? 6 : tone(k), j, k);
          }
        drawn++;
        for (let j = 0; j < 24; j++) {
          const group = j < 6 ? 0 : j < 12 ? 1 : 2;
          const radius = base[group] + (selected ? (ends[group] - base[group]) * sticks : 0);
          let tone = colors[group];
          if (near && j === 0) tone = 2;
          if (near && j === 6) tone = 3;
          if (near && j === 19) tone = 11;
          sphere(pts[j], radius * unit, tone, f === 1 ? j : i);
        }
      }
      return {
        shade: unit > 25 ? unit * (1.38 - 0.38 * sticks) * 0.1 : 0,
        coarse: moving,
        span: f < 0.93 ? unit * field.side : 0,
      };
    });
    return { dots, drawn };
  }
  // Keep labels outside projected atom discs. A leader is penalised for
  // crossing a nearer atom, even when both candidate labels fit.
  function anchor(dots, id, w, h, scale, space, other) {
    const [x, y] = dots[id],
      start = Math.atan2(y - h * 0.5, x - w * 0.5);
    let best = Infinity,
      result;
    for (let i = 0; i < 20; i++) {
      const theta = start + PI * i * 0.1,
        dx = cos(theta),
        dy = sin(theta);
      for (const factor of [0.16, 0.24, 0.33, 0.43, 0.58]) {
        const dist = max(39, factor * min(w, h));
        let px = x + dist * dx,
          py = y + dist * dy;
        if (px < 23 || px > w - 23 || py < 18 || py > h - 17 || (px < 128 && py > h - 63)) continue;
        if (other && abs(other[0] - px) < 45 && abs(other[1] - py) < 28) continue;
        let score = dist * 0.024 - 1.54 * cos(theta - start) + 0.54 * abs(dy);
        for (let j = 0; j < dots.length; j++) {
          const [a, b] = dots[j],
            rad = scale * (space ? (j < 12 ? 0.17 : 0.11) : j < 12 ? 0.056 : 0.034);
          const gap = hypot(max(0, abs(a - px) - 20), max(0, abs(b - py) - 13)) - rad;
          if (gap < 2) score += 14 + max(0, -gap);
          if (j === id) continue;
          const t = min(dist, max(0, (a - x) * dx + (b - y) * dy));
          const d = hypot(a - x - t * dx, b - y - t * dy);
          score += 2.4 * max(0, 1 - d / (rad + 3));
        }
        if (score < best) {
          best = score;
          result = [px, py];
        }
      }
    }
    return result;
  }
  function mark(ctx, x, y, name, [x0, y0], accent) {
    const col = accent ? '#ffd286' : '#c7f5f2';
    ctx.lineCap = 'round';
    line(ctx, [x, y], [x0, y0], '#06182adb', 3);
    line(ctx, [x, y], [x0, y0], col, 1);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * PI);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#11242d';
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(x0 - 18, y0 - 11, 36, 22, 5);
    ctx.fillStyle = '#082033ed';
    ctx.fill();
    ctx.strokeStyle = accent ? '#c28d47' : '#41778b';
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, x0, y0 + 0.25);
  }
  function microscope() {
    const pane = document.createElement('canvas'),
      renderer = S.GlucanRender.raster(pane);
    let stamp = null,
      focus;
    function draw(ctx, cam, state) {
      const { w, h, at, selected, scale, f, r } = cam;
      focus = null;
      if (w < 515 || h < 352 || w / h < 1.19 || !selected || f > 0.15) return;
      const [a, b] = at(selected.x, selected.y, selected.z);
      if (a < 0 || b < 0 || a > w || b > h) return;
      const radius = Math.round(min(85, max(49, (w - h) * 0.3)));
      const x = w - radius - 18,
        y = radius + 18;
      const mag = (1.58 * radius) / scale;
      if (hypot(x - a, y - b) < radius * 1.9 || mag < 2.25) return;
      const key = [state.selected, selected.key, ...r, radius].join('/');
      if (stamp !== key || selected !== focusItem) {
        focusItem = selected;
        stamp = key;
        renderer.shapes(2 * radius, 2 * radius, 2, (sphere, _, d) => {
          const unit = 1.58 * radius * d;
          for (let i = 0; i < 24; i++) {
            const [u, v, z] = P.rotate(r, ...selected.offsets[i]);
            sphere(
              [radius * d + u * unit, radius * d - v * unit, z * unit],
              unit * (i < 6 ? 0.17 : i < 12 ? 0.152 : 0.11),
              i < 6 ? 9 : i < 12 ? 10 : 8,
              i,
            );
          }
          return { shade: 0.11 * unit, span: 1.4 * unit };
        });
      }
      ctx.save();
      ctx.globalAlpha = 1 - smooth(f / 0.15);
      ctx.setLineDash([3, 5]);
      line(ctx, [a, b], [x, y], '#f6cc8999', 1.25);
      ctx.setLineDash([]);
      const bg = ctx.createRadialGradient(x, y, 1, x, y, radius);
      bg.addColorStop(0, '#284d61');
      bg.addColorStop(1, '#0b1c2c');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * PI);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#98c9bd';
      ctx.stroke();
      ctx.drawImage(pane, x - radius, y - radius, radius * 2, radius * 2);
      ctx.font = '600 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#071e2ee8';
      ctx.beginPath();
      ctx.roundRect(x - 48, y + radius - 9, 96, 23, 7);
      ctx.fill();
      ctx.fillStyle = '#ffe0a7';
      ctx.fillText(selected.key + '   ×' + mag.toFixed(1), x, y + radius + 7);
      ctx.restore();
      focus = { x, y, radius, id: state.selected };
    }
    let focusItem;
    const hit = (x, y) => (focus && hypot(focus.x - x, focus.y - y) < focus.radius ? focus.id : null);
    return { draw, hit };
  }
  function create(canvas) {
    const inset = microscope();
    const page = document.createElement('canvas'),
      buffer = S.GlucanRender.raster(page);
    const ctx = canvas.getContext('2d');
    let details;
    function draw(field, state, w, h, dpr, moving = false) {
      if (!w || !h) return null;
      const cam = camera(w, h, field, state);
      const { scale, f } = cam,
        active = state.selected;
      const pixels = moving ? 410000 : 2000000;
      const rel = min(moving ? 1.22 : 2.15, max(moving ? 1 : 1.6, dpr), sqrt(pixels / (w * h)));
      const width = max(1, Math.round(w * rel)),
        height = max(1, Math.round(h * rel));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(rel, 0, 0, rel, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const l = max(w, h) * 0.68;
      const sky = ctx.createRadialGradient(w * 0.45, h * 0.39, 0, w * 0.5, h * 0.5, l);
      sky.addColorStop(0, '#19435a');
      sky.addColorStop(0.53, '#102e43');
      sky.addColorStop(1, '#061525');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      if (f < 0.58) {
        ctx.globalAlpha = 1 - smooth(f / 0.58);
        block(ctx, cam.at, field.side);
      }
      ctx.restore();
      const { dots, drawn } = sampleShape(cam, field, state, buffer, rel, moving);
      ctx.drawImage(page, 0, 0, w, h);
      inset.draw(ctx, cam, state);
      ctx.save();
      if (f === 1 && dots.length) {
        const k = state.atom ?? 6;
        const pair = k === 0 ? 6 : 0;
        const labels = state.labels ? [k, pair] : [];
        let other;
        for (const j of labels) {
          const a = dots[j];
          if (a[0] >= 0 && a[0] < w && a[1] >= 0 && a[1] < h && buffer.pick(a[0], a[1], 1) === j) {
            const target = anchor(dots, j, w, h, scale, state.space, other);
            if (!target) continue;
            mark(ctx, a[0], a[1], G.names[j], target, j === k);
            other = target;
          }
        }
      } else if (f < 0.75 && active != null && dots.length) {
        const p = cam.selected,
          [x, y] = cam.at(p.x, p.y, p.z);
        ctx.strokeStyle = '#ffd38d';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(x, y, 0.54 * scale + 7, 0, 2 * PI);
        ctx.stroke();
      }
      ctx.restore();
      const unit = scaleBar(ctx, w, h, scale);
      return (details = { unit, scale, dots, drawn });
    }
    return {
      draw,
      pick: (x, y, limit) => inset.hit(x, y) ?? buffer.pick(x, y, limit),
      current: () => details,
    };
  }
  S.PlasmaRender = Object.freeze({ create, between, nearest, camera });
})(globalThis.HWMStudio);
