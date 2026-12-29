/* Signed site projection and time-domain plot. The plot reads the
 * regional statistics, never the quantized display volume. */
(function (S) {
  'use strict';
  const T = S.MotorTime,
    M = S.MotorMaps,
    { N, D, dt } = T;
  const palette = ['#728ea0', '#f2c278', '#80d9c7', '#d3acff'];
  const measuredColor = '#77dfd2',
    modelColor = '#ffbe72';
  function rgba(v) {
    const l = Math.min(1, Math.abs(v));
    const low = v < 0 ? [105, 75, 188] : [183, 60, 77],
      high = v < 0 ? [80, 221, 255] : [255, 216, 88];
    return [...low.map((a, i) => a + (high[i] - a) * Math.sqrt(l)), Math.min(252, 42 + l * 360)];
  }
  const swatches = Array.from({ length: 255 }, (_, i) => rgba((i - 127) / 50));
  function value(data, state, i) {
    return state.mode === 'recorded'
      ? T.sample(data, state.visit, state.at, i).value
      : state.output[state.at][data.site[i].group];
  }
  function project(data, f, s, pixels, ids, peaks, distances) {
    ids.fill(-1);
    peaks.fill(0);
    const r = Math.max(1.2, 1.1 * f.scale),
      r2 = r * r,
      w = f.width;
    for (let i = 0; i < data.site.length; i++) {
      const v = value(data, s, i);
      if (v == null) continue;
      const { xyz, id } = data.site[i];
      const [cx, cy] = f.project(xyz);
      const L = Math.max(0, Math.ceil(cx - r - 0.5)),
        R = Math.min(w - 1, cx + r - 0.5);
      const top = Math.max(0, Math.ceil(cy - r - 0.5)),
        bottom = Math.min(f.height - 1, cy + r - 0.5);
      const color = swatches[127 + M.clamp(Math.round(v * 50), -127, 127)];
      const strength = Math.min(65535, Math.round(Math.abs(v) * 10000));
      for (let y = top; y <= bottom; y++) {
        for (let x = L, n = y * w + L; x <= R; x++, n++) {
          const d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
          if (d > r2 || peaks[n] > strength || (peaks[n] === strength && ids[n] !== -1 && distances[n] <= d))
            continue;
          ids[n] = id;
          distances[n] = d;
          peaks[n] = strength;
          const z = 1.07 - (0.26 * d) / r2;
          pixels[4 * n] = z * color[0];
          pixels[4 * n + 1] = z * color[1];
          pixels[4 * n + 2] = z * color[2];
          pixels[4 * n + 3] = color[3] * Math.min(1, 2.1 - (1.75 * d) / r2);
        }
      }
    }
  }
  function graph(canvas, s, t) {
    const { width: w, height: h } = canvas.getBoundingClientRect();
    if (!w || !h) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.max(1.5, Math.min(2.5, devicePixelRatio || 1));
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const obs = D.visits[s.visit],
      reference = !s.edit;
    const start = 45,
      end = w - 14,
      count = T.frames(s),
      dx = (end - start) / count;
    const short = h < 103,
      top = short ? 7 : 12,
      bottom = h - (short ? 33 : 51),
      band = bottom + (short ? 6 : 9),
      thickness = short ? 10 : 16;
    const lim = Math.max(
      0.5,
      Math.ceil(
        4 *
          Math.max(
            ...s.output.map((y) => Math.abs(y[6])),
            ...(reference ? [...obs.q1, ...obs.q3].map((v) => Math.abs(v)) : [Math.abs(s.rest)]),
          ),
      ) / 4,
    );
    const x = (i) => start + dx * (i + 0.5),
      y = (v) => top + ((1 - v / lim) * (bottom - top)) / 2;
    const line = (x0, y0, x1, y1, color, width = 1) => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    ctx.font = short ? '10px system-ui' : '11px system-ui';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (const v of [lim, 0, -lim]) {
      ctx.fillStyle = '#b0c4d4';
      if (v !== 0 || bottom - top >= 28) ctx.fillText(v === 0 ? '0' : v.toFixed(2), start - 8, y(v));
      line(start, y(v), end, y(v), v === 0 ? '#4d6478' : '#273f54');
    }
    const each = [15, 30, 60, 120, 240].find((step) => (dx * step) / dt >= 53) || 240;
    for (let sec = 0; sec < count * dt; sec += each) {
      const pos = start + (dx * sec) / dt;
      line(pos, top, pos, band + thickness, '#213549');
      ctx.textAlign = 'center';
      ctx.fillStyle = '#aec4d4';
      ctx.fillText(Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), pos, h - (short ? 6 : 10));
    }
    ctx.fillStyle = '#9ab7cb';
    ctx.textAlign = 'right';
    ctx.fillText(t('지시', 'Cue'), start - 8, band + thickness / 2);
    ctx.fillStyle = '#1b3247';
    ctx.fillRect(start, band, end - start, thickness);
    for (const b of T.blocks(s.sequence)) {
      if (b.start >= count) break;
      if (!b.cue) continue;
      ctx.fillStyle = palette[b.cue];
      ctx.fillRect(start + dx * b.start, band, (Math.min(count, b.end) - b.start) * dx, thickness);
    }
    if (reference) {
      let i = 0;
      while (i < N) {
        if (obs.q1[i] === null) {
          i++;
          continue;
        }
        const a = i;
        ctx.beginPath();
        ctx.moveTo(x(i), y(obs.q1[i]));
        while (i < N && obs.q1[i] !== null) {
          ctx.lineTo(x(i), y(obs.q1[i]));
          i++;
        }
        for (let j = i - 1; j >= a; j--) ctx.lineTo(x(j), y(obs.q3[j]));
        ctx.closePath();
        ctx.fillStyle = '#5bdcc429';
        ctx.fill();
      }
    }
    if (s.edit) S.MotorHistory.mark(ctx, s.history, start, bottom, dx, count);
    const stroke = (series, color, width) => {
      ctx.beginPath();
      let open = false;
      for (let i = 0; i < count; i++) {
        if (series[i] === null) {
          open = false;
          continue;
        }
        if (open) ctx.lineTo(x(i), y(series[i]));
        else ctx.moveTo(x(i), y(series[i]));
        open = true;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.stroke();
      const v = series[s.at];
      if (v === null) return;
      ctx.beginPath();
      ctx.arc(x(s.at), y(v), 3.7, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#081624';
      ctx.stroke();
    };
    line(x(s.at), top - 5, x(s.at), band + thickness + 2, '#e8f5ffdf', 1.3);
    if (reference)
      stroke(
        obs.median.map((row) => row[6]),
        measuredColor,
        1.5,
      );
    else {
      ctx.setLineDash([4, 4]);
      stroke(Array(count).fill(s.rest), measuredColor, 1.5);
      ctx.setLineDash([]);
    }
    stroke(
      s.output.map((row) => row[6]),
      modelColor,
      2,
    );
    return (u) => Math.min(count - 1, T.limit((u * w - start) / dx - 0.5));
  }
  S.MotorTimeRender = Object.freeze({ palette, project, graph, value });
})(globalThis.HWMStudio);
