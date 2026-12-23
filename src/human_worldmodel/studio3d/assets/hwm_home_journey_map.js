/* Floor tracks use the same camera projection as the visible room. Each
 * stop has a numbered pin. Repeated visits fan out from one physical point. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  function layout(stops, project, area, current, labels) {
    const pins = [],
      w = area.width,
      h = area.height;
    const compact = w < 610 || h < 335;
    const gap = compact ? 5 : 7;
    const bounded = (v, a, b) => Math.min(Math.max(v, a), b);
    // Keep each destination under the pointer when the actor changes stop.
    const points = stops.map((s) => project(s.p));
    for (const stop of stops) {
      const i = stop.index,
        [x, y] = points[i];
      const label = compact || !labels ? '' : labels[i];
      const width = label ? labels.widths[i] + 46 : compact ? 24 : 30;
      const height = compact ? 24 : 30;
      const sign = x < area.x + w / 2 ? -1 : 1;
      let best = null;
      for (let ring = 0; ring <= stops.length + 1; ring++) {
        for (const dx of [0, sign, -sign]) {
          for (const dy of [-1, 1]) {
            const sx = bounded(
              x + dx * (width * 0.54 + 7),
              area.x + width / 2 + 3,
              area.x + w - width / 2 - 3,
            );
            const sy = bounded(
              y + dy * (height * (dx ? 0.35 : 0.94) + ring * (height + gap)),
              area.y + height / 2 + 3,
              area.y + h - height / 2 - 3,
            );
            const overlap = pins.filter(
              (p) =>
                Math.abs(p.x - sx) < (p.width + width) / 2 + gap &&
                Math.abs(p.y - sy) < (p.height + height) / 2 + gap,
            ).length;
            // Reserve the rings on the floor, particularly in a tight room.
            const covered = points.some(
              ([px, py]) => Math.abs(px - sx) < width / 2 + 9 && Math.abs(py - sy) < height / 2 + 10,
            );
            const cost =
              (covered ? 180 : 0) +
              overlap * 10000 +
              Math.hypot(sx - x, sy - y) * 1.3 +
              Math.abs(sx - x) * 0.15 +
              (dy > 0 ? 7 : 0);
            if (!best || best.cost > cost)
              best = { x: sx, y: sy, from: [x, y], width, height, i, label, cost };
          }
        }
        if (best.cost < 180 || (ring > 1 && best.cost < 10000)) break;
      }
      pins.push(best);
    }
    return pins.sort((a, b) => Number(a.i === current) - Number(b.i === current));
  }
  const line = (c, points, width, color, dash = []) => {
    if (points.length < 2) return;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.strokeStyle = color;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.setLineDash(dash);
    c.lineWidth = width;
    c.stroke();
    c.setLineDash([]);
  };
  function dot(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  function paint(canvas, w, h, track, sample, view, area, t) {
    const d = Math.min(2, root.devicePixelRatio || 1);
    const cols = Math.round(w * d),
      rows = Math.round(h * d);
    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols;
      canvas.height = rows;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { stops } = track,
      step = sample.clip.stop,
      active = step.index;
    const project = ([x, z]) => view.project([x, 0.048, z]);
    const colors = { dark: '#0a2430d4', active: '#93ffdb', prior: '#91dac5', next: '#fff9df' };
    const dots = stops.map((stop) => stop.points.map(project));
    for (const [pass, lines] of [
      [0, dots],
      [1, dots],
    ]) {
      for (const [i, path] of lines.entries()) {
        if (i === active) continue;
        const old = i < active;
        line(
          ctx,
          path,
          pass ? 2.2 : 4.8,
          pass ? (old ? colors.prior : colors.next) : '#11202b9c',
          old ? [] : [2, 7],
        );
      }
    }
    const current = dots[active];
    line(ctx, current, 8, colors.dark);
    line(ctx, current, 4.2, colors.active);
    const [px, py] = project(sample.scene.p);
    ctx.strokeStyle = colors.dark;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(px, py, 13, 10, 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = colors.active;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.font = '600 12px system-ui, sans-serif';
    const labels = stops.map((s) => S.HomeJourney.title(s.step, t));
    labels.widths = labels.map((label) => ctx.measureText(label).width);
    const pins = layout(stops, project, area, active, labels);
    for (const pin of pins) {
      const { from, x, y } = pin;
      line(ctx, [from, [x, y]], 3.2, colors.dark);
      line(ctx, [from, [x, y]], 1.25, '#feffecdd');
      dot(ctx, ...from, 4, colors.dark);
      dot(ctx, ...from, 2, '#f5fff6');
    }
    for (const pin of pins) {
      const { x, y, width, height, i, label } = pin;
      const chosen = i === active,
        done = i < active;
      const left = x - width / 2;
      ctx.shadowBlur = 7;
      ctx.shadowColor = '#12212a61';
      ctx.shadowOffsetY = 2;
      ctx.beginPath();
      ctx.roundRect(left, y - height / 2, width, height, height / 2);
      ctx.fillStyle = chosen ? colors.active : '#102430ef';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = chosen ? '#092c34' : '#c8ede243';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      const cx = label ? left + 15 : x;
      if (label) dot(ctx, cx, y, 10, chosen ? '#143832' : '#e7fff317');
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = chosen && !label ? '#11342f' : done || chosen ? colors.active : '#fafdfc';
      ctx.fillText(String(i + 1), cx, y + 0.5);
      if (label) {
        ctx.fillStyle = chosen ? '#0b312c' : done ? '#bcd8d4' : '#fff';
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, left + 31, y + 0.5);
      }
    }
    return pins;
  }
  S.HomeJourneyMap = Object.freeze({ layout, paint });
})(globalThis);
