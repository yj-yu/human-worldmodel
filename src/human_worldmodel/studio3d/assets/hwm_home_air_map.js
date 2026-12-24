/* Integrate streaks from the conservative face fluxes. Interpolate
 * the normal component only, so it cannot cross a sealed wall. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.HomeRoomFlow,
    V = S.HomeAirVolume;
  const inside = (a, x) => x >= a.faces[0] && x < a.faces[a.n];
  function sampler(field) {
    const { n, from, to, dir, areas, X, Y, Z, iof } = R.mesh();
    const velocities = new Float64Array(6 * n);
    for (let e = 0; e < from.length; e++) {
      const v = field.F[e] / areas[e],
        d = dir[e] * 2;
      velocities[from[e] * 6 + d + 1] = velocities[to[e] * 6 + d] = v;
    }
    for (let j = 0; j < Y.n; j++)
      for (let i = 0; i < X.n; i++) {
        const a = iof(i, j, 0);
        velocities[6 * a + 4] = (field.inlet[a] - field.outlet[a]) / (X.widths[i] * Y.widths[j]);
      }
    const lerp = (a, x, i, grid) =>
      velocities[a] + ((velocities[a + 1] - velocities[a]) * (x - grid.faces[i])) / grid.widths[i];
    return ([x, y, z]) => {
      if (!inside(X, x) || !inside(Y, y) || !inside(Z, z)) return null;
      const i = X.index(x),
        j = Y.index(y),
        k = Z.index(z),
        base = iof(i, j, k) * 6;
      return [lerp(base, x, i, X), lerp(base + 2, y, j, Y), lerp(base + 4, z, k, Z)];
    };
  }
  const offset = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k, p[2] + v[2] * k];
  function lines(field) {
    if (!field.q) return [];
    const v = sampler(field),
      { x, y, X, Y, Z } = R.mesh();
    const out = [];
    for (const side of [1, -1]) {
      const flow = side === 1 ? field.inlet : field.outlet;
      for (let a = 0; a < X.n * Y.n; a++) {
        if (!flow[a]) continue;
        // Each point represents one intersected boundary face.
        let p = [x[a], y[a], Z.faces[0] + 0.001],
          seconds = 0;
        const path = [[p, 0]];
        for (let n = 0; n < 150 && seconds < 180; n++) {
          const velocity = v(p);
          if (!velocity) break;
          const speed = Math.hypot(...velocity);
          if (speed < 0.0002) break;
          const dt = Math.min(2, 0.041 / speed),
            mid = v(offset(p, velocity, dt * 0.5 * side));
          if (!mid) break;
          p = offset(p, mid, dt * side);
          if (!v(p)) break;
          seconds += dt;
          path.push([p, seconds]);
        }
        if (path.length > 2) out.push({ path, seconds, side });
      }
    }
    return out;
  }
  function drawLines(ctx, paths, project, now, compact) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const dark = '#05294170';
    for (const { path, side } of paths) {
      const points = path.map(([p, s]) => [project(p), s]);
      const trace = (tint, width) => {
        ctx.beginPath();
        for (const [[x, y]] of points) ctx.lineTo(x, y);
        ctx.lineWidth = width;
        ctx.strokeStyle = tint;
        ctx.stroke();
      };
      trace(dark, compact ? 1.55 : 2.35);
      trace(side === 1 ? '#ddfbff99' : '#ffe2b37c', compact ? 0.68 : 1);
      const gap = 26;
      const head = (((now * side) % gap) + gap + 7) % gap;
      for (let i = 1; i < points.length; i++) {
        const [[x, y], s] = points[i];
        const distance = ((((head - s) * side) % gap) + gap) % gap;
        if (distance > 5) continue;
        const [a, b] = points[i - 1][0];
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(x, y);
        ctx.globalAlpha = (1 - distance / 5) * 0.9;
        ctx.strokeStyle = side > 0 ? '#e5ffff' : '#ffdeac';
        ctx.lineWidth = compact ? 1.8 : 2.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  function paintSlice(ctx, project, f) {
    const { X, Y, Z, iof } = R.mesh(),
      j = Y.index(f.y);
    for (let i = 0; i < X.n; i++)
      for (let k = 0; k < Z.n; k++) {
        const u = f.scale.f(f.values[iof(i, j, k)]);
        ctx.fillStyle = 'rgba(' + V.tone(u).join(',') + ',' + (0.37 + 0.25 * u) + ')';
        ctx.beginPath();
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          const [x, y] = project([X.faces[i + a], f.y, Z.faces[k + b]]);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
  }
  function paint(canvas, w, h, view, area, field, markers, paths, now) {
    const d = Math.min(2, root.devicePixelRatio || 1);
    const cols = Math.round(w * d),
      rows = Math.round(h * d);
    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols;
      canvas.height = rows;
    }
    const ctx = canvas.getContext('2d'),
      compact = area.width < 575 || area.height < 341;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!field) return [];
    const project = view.project;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.width, area.height);
    ctx.clip();
    if (!field.drawn) paintSlice(ctx, project, field);
    drawLines(ctx, paths, project, now, compact);
    const pins = [];
    const bounded = (x, a, b) => Math.max(a, Math.min(b, x));
    for (const m of markers) {
      const { x, y, z, index } = m.place;
      const [sx, sy] = project([x, y, z]),
        [tx, ty] = project([x, 0.02, z]);
      if (sx < area.x || sx > area.x + area.width || sy < area.y || sy > area.y + area.height) continue;
      const active = m.active || m.body;
      const ink = m.body ? '#b85025' : 'rgb(' + V.tone(field.scale.f(field.values[index])).join(',') + ')';
      const font = (active ? 730 : 570) + ' ' + (compact ? 11 : 13) + 'px system-ui,sans-serif';
      ctx.font = font;
      const text = m.label + '  ' + m.value;
      const width = ctx.measureText(text).width + (compact ? 18 : 25),
        height = compact ? 23 : 29;
      const left = bounded(sx - width / 2, area.x + 2, area.x + area.width - width - 2);
      let top = bounded(sy - height - (compact ? 9 : 18), area.y + 2, area.y + area.height - height - 2);
      // A stationary sampler can share the breathing cell. Locate the
      // route badge on the other side without moving its anchor.
      if (m.body && pins.length) {
        const p = pins[0];
        if (
          Math.abs(p.x - left - width / 2) < (p.width + width) / 2 + 4 &&
          Math.abs(p.y - top - height / 2) < height + 5
        ) {
          const below = p.y + p.height / 2 + 5;
          top = below + height < area.y + area.height ? below : p.y - p.height / 2 - 5 - height;
        }
      }
      if (
        !active &&
        pins.some(
          (p) =>
            Math.abs(p.x - left - width / 2) < (p.width + width) / 2 + 3 &&
            Math.abs(p.y - top - height / 2) < height + 4,
        )
      )
        continue;
      pins.push({
        id: m.id,
        x: left + width / 2,
        y: top + height / 2,
        width,
        height,
        sx,
        sy,
        body: m.body ? m.place : null,
      });
      ctx.strokeStyle = '#efffffaa';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx, top > sy ? top : top + height);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, active ? 5 : 3.3, 0, 2 * Math.PI);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = '#f4ffff';
      ctx.lineWidth = 1.45;
      ctx.stroke();
      if (active) {
        ctx.beginPath();
        ctx.arc(sx, sy, 8.8, 0, 2 * Math.PI);
        ctx.strokeStyle = '#ffffff9c';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.roundRect(left, top, width, height, compact ? 7 : 9);
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#00000064';
      ctx.fillStyle = m.body ? '#ffe0ae' : active ? '#edfcff' : '#0c2131ef';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = active ? '#fff' : '#e0ffff6e';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(left + (compact ? 7 : 10), top + height / 2, compact ? 2.8 : 4, 0, 2 * Math.PI);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillStyle = active ? '#0c2131' : '#f3faff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = font;
      ctx.fillText(text, left + (compact ? 13 : 18), top + height / 2 + 0.6);
    }
    ctx.restore();
    return pins;
  }
  function pick(view, field, px, py) {
    if (!view.ray) return view.ground(px, py);
    const { origin: o, direction: d } = view.ray(px, py);
    if (d[1] > -0.005) return null;
    const k = (field.y - o[1]) / d[1];
    return [o[0] + k * d[0], o[2] + k * d[2]];
  }
  S.HomeAirMap = Object.freeze({ sampler, lines, paint, pick });
})(globalThis);
