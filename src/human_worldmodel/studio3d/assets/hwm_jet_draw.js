/* Camera-space callouts on the original millimetre coordinates and a
 * local chart of the same rate profiles integrated by the two clocks. */
(function (S) {
  'use strict';
  const { min, max, round } = Math;
  const sides = ['left', 'right'],
    colors = { left: '#64eed8', right: '#86c7ff' };
  const clip = (x, a, b) => max(a, min(b, x));
  function init(canvas, w, h, ratio = 2) {
    const width = max(1, round(w * ratio)),
      height = max(1, round(h * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const c = canvas.getContext('2d');
    c.setTransform(width / w, 0, 0, height / h, 0, 0);
    c.clearRect(0, 0, w, h);
    c.textBaseline = 'middle';
    c.font = '600 12px system-ui,sans-serif';
    return c;
  }
  function line(c, ink, coords, width = 1) {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.beginPath();
    for (const p of coords) c.lineTo(...p);
    c.stroke();
  }
  function pill(c, x, y, name, ink) {
    const w = c.measureText(name).width + 16;
    c.fillStyle = '#071620ed';
    c.strokeStyle = ink + '69';
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(x - w / 2, y - 11, w, 22, 8);
    c.fill();
    c.stroke();
    c.textAlign = 'center';
    c.fillStyle = ink;
    c.fillText(name, x, y + 0.4);
  }
  function marker(c, x, y, ink, r = 4) {
    c.beginPath();
    c.arc(x, y, r + 3, 0, Math.PI * 2);
    c.fillStyle = ink + '46';
    c.fill();
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    c.strokeStyle = '#071620';
    c.lineWidth = 1.3;
    c.stroke();
  }
  const open = (x, y, w, h) => x > 3 && x < w - 3 && y > 25 && y < h - 23;
  function overlay(canvas, cam, scene, opts, l) {
    const { mode, w, h, project, scale } = cam;
    const { side, marks, active, u } = opts;
    const { t } = l;
    const c = init(canvas, w, h, opts.capture ? 3 : 2);
    const hits = [];
    const sugar = '#ffc76c';
    const ink = scene.glucose ? sugar : colors[side];
    function lineTag(p, title, color, dy = 0, dir = 0) {
      const [x, y] = project(p);
      if (!open(x, y, w, h)) return;
      const sign = dir || (x < w * 0.5 ? -1 : 1);
      const gap = c.measureText(title).width * 0.5 + 10;
      const edge = sign < 0 ? 12 + gap : w - 12 - gap;
      const v = clip(y + dy, 47, h - 50);
      if (Math.abs(edge - x) < gap + 8 && Math.abs(v - y) < 16) return;
      const d = edge - sign * (gap - 3);
      line(
        c,
        '#041624',
        [
          [x, y],
          [x + sign * 10, v],
          [d, v],
        ],
        2.5,
      );
      line(c, color, [
        [x, y],
        [x + sign * 10, v],
        [d, v],
      ]);
      marker(c, x, y, color, 3);
      pill(c, edge, v, title, color);
    }
    if (marks && mode === 'tube') {
      const path = scene[side],
        span = path.length;
      const v = active ? (active.front + active.back) / 2 : u;
      const loc = path.locate(v).p;
      if (active) lineTag(loc, active.inPipe.ml.toFixed(3) + ' mL', ink, -18, -1);
      const depth = clip(u + min(0.03, 7 / span), 0, 1);
      const sec = path.section(depth);
      const q = path.locate(depth),
        wave = S.JetMesh.signal(scene, side, depth);
      lineTag(
        S.Math.Vec3.scaleAndAdd(q.p, sec.b, q.radius * wave.scale, []),
        t('요관벽', 'Wall'),
        '#ffc198',
        23,
        1,
      );
      if (Math.abs(path.join - u) * span < (0.42 * h) / scale) {
        const [x, y] = project(path.outer);
        if (open(x, y, w, h)) {
          c.setLineDash([4, 5]);
          line(c, '#e19b6f', [
            [12, y],
            [w - 12, y],
          ]);
          c.setLineDash([]);
        }
      }
      c.fillStyle = '#b9d1e2';
      c.textAlign = 'right';
      c.fillText('↓ ' + t('방광', 'Bladder'), w - 15, 21);
    } else if (marks) {
      if (mode === 'outlet') {
        for (const k of sides) {
          const path = scene[k],
            color = colors[k];
          const [x, y] = project(path.outlet);
          const name = k === 'left' ? t('좌 L', 'L') : t('우 R', 'R');
          const rate = scene.f[k].flow.ml;
          if (open(x, y, w, h)) {
            hits.push({ x, y, side: k });
            const dx = x < w / 2 ? -1 : 1;
            const rx = clip(x + dx * min(63, w * 0.12), 28, w - 28),
              ry = clip(y + 39, 50, h - 44);
            c.setLineDash([2, 3]);
            line(c, color, [
              [x + dx * 7, y + 6],
              [rx, ry - 6],
            ]);
            c.setLineDash([]);
            pill(c, rx, ry, name + (rate > 0 ? ' •' : ''), color);
          }
        }
      } else {
        for (const k of sides) {
          const path = scene[k],
            color = colors[k];
          const p = path.locate(0.055).p;
          const [x, y] = project(p);
          if (open(x, y, w, h)) {
            hits.push({ x, y, side: k });
            lineTag(p, k === 'left' ? t('좌 L', 'L') : t('우 R', 'R'), color, mode === 'kidney' ? 27 : 21);
          }
          const band = k === side;
          if (mode === 'whole') {
            if (band) {
              const route = [];
              for (let i = 0; i <= 86; i++) route.push(project(path.locate(i / 86).p));
              c.setLineDash([3, 4]);
              line(c, color + '88', route, 1.2);
              c.setLineDash([]);
            }
            for (const item of scene.f[k].active) {
              const p = path.locate((item.front + item.back) * 0.5).p;
              const [x, y] = project(p);
              if (!open(x, y, w, h)) continue;
              const tint = scene.tag
                ? S.JetMesh.cueFor(scene,k,item.pulse)>0 ? sugar : color
                : scene.glucose ? sugar : color;
              marker(c, x, y, tint, band ? 4 : 3);
              hits.push({ x, y, side: k, track: true });
            }
            if (band && opts.detail === 'tube') {
              const [cx, cy] = project(path.locate(u).p);
              if (open(cx, cy, w, h)) {
                const radius = clip(scale * 16, 13, 42);
                c.beginPath();
                c.arc(cx, cy, radius, 0, 2 * Math.PI);
                c.lineWidth = 1.4;
                c.strokeStyle = '#f3fafb';
                c.stroke();
                hits.push({ x: cx, y: cy, side: k, track: true });
              }
            }
          }
        }
        if (mode === 'whole')
          lineTag(scene.state.center, scene.state.volume.toFixed(1) + ' mL', '#fff2cf', 30, 1);
      }
    }
    // Quantized lengths of a true scale bar under orthographic projection.
    const factor = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200]
      .filter((x) => scale * x <= min(84, w * 0.22))
      .at(-1);
    if (factor) {
      const y = h - 16,
        x = 15,
        n = scale * factor;
      line(
        c,
        '#051925',
        [
          [x, y - 4],
          [x, y],
          [x + n, y],
          [x + n, y - 4],
        ],
        4,
      );
      line(
        c,
        '#d1e5f4',
        [
          [x, y - 4],
          [x, y],
          [x + n, y],
          [x + n, y - 4],
        ],
        1.5,
      );
      c.fillStyle = '#d1e5f4';
      c.textAlign = 'left';
      c.shadowColor = '#04131e';
      c.shadowBlur = 4;
      c.fillText(factor + ' mm', x + n + 7, y);
      c.shadowBlur = 0;
    }
    return hits;
  }
  function windowAt(plan, at) {
    const span = min(plan.end, 110);
    const start = clip(at - span * 0.5, 0, plan.end - span);
    return { start, end: start + span, span };
  }
  const localX = (w, x) => clip((x - 38) / (w - 52), 0, 1);
  function trace(canvas, plan, f, time, side, l, fixed, size) {
    const { t } = l,
      w = size?.[0] ?? canvas.clientWidth,
      h = size?.[1] ?? canvas.clientHeight;
    if (w < 70 || h < 18) return;
    const c = init(canvas, w, h);
    const window = fixed || windowAt(plan, f.t),
      { start, end, span } = window;
    const x = (s) => 38 + (w - 52) * ((s - start) / span);
    const width = plan.cfg.width;
    const shown = sides.map((k) => plan[k].pulses.filter((p) => p.at <= end && p.finish >= start));
    const peak = max(1e-7, ...shown.flat().map((p) => (1.5 * p.ml) / width));
    const track = (h - 18) * 0.5;
    const step = w > 660 ? 15 : w > 415 ? 30 : 50;
    c.font = '500 11px system-ui,sans-serif';
    for (let z = Math.ceil(start / step) * step; z <= end; z += step) {
      const a = x(z);
      line(c, '#244052', [
        [a, 0],
        [a, h - 18],
      ]);
      c.fillStyle = '#a0bacc';
      c.textAlign = 'center';
      c.fillText(time(z).slice(0, 8), clip(a, 34, w - 27), h - 7);
    }
    sides.forEach((k, i) => {
      const y = (i + 1) * track - 1;
      const ink = colors[k];
      c.fillStyle = ink;
      c.textAlign = 'left';
      c.font = '600 11px system-ui,sans-serif';
      c.fillText(k === 'left' ? t('좌 L', 'L') : t('우 R', 'R'), 8, y - track * 0.39);
      line(c, side === k ? '#43677c' : '#274758', [
        [38, y],
        [w - 14, y],
      ]);
      c.save();
      c.beginPath();
      c.rect(38, 0, w - 52, h);
      c.clip();
      for (const p of shown[i]) {
        const height = ((track - 4) * 1.5 * p.ml) / (width * peak);
        const a = x(p.at),
          b = x(p.finish);
        c.beginPath();
        c.moveTo(a, y);
        c.quadraticCurveTo((a + b) * 0.5, y - 2 * height, b, y);
        c.fillStyle = ink + '75';
        c.fill();
        c.lineWidth = side === k ? 1.6 : 1.1;
        c.strokeStyle = ink;
        c.stroke();
      }
      c.restore();
    });
    for (const q of plan.alternative.events) {
      if (q.at < start || q.at > end) continue;
      const a = x(q.at);
      c.setLineDash([2, 2]);
      line(
        c,
        '#f7bc73',
        [
          [a, 0],
          [a, h - 16],
        ],
        1.5,
      );
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(a - 5, 0);
      c.lineTo(a, 7);
      c.lineTo(a + 5, 0);
      c.fillStyle = '#ffcb78';
      c.fill();
    }
    const a = x(f.t);
    line(
      c,
      '#f9fcff',
      [
        [a, 1],
        [a, h - 16],
      ],
      1.4,
    );
    marker(c, a, h - 18, '#f5f9ff', 2.6);
    return { ...window, peak };
  }
  S.JetDraw = Object.freeze({ overlay, trace, localX, windowAt, init, colors, clip, sides });
})(globalThis.HWMStudio);
