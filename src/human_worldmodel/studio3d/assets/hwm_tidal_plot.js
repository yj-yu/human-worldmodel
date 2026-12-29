/* Phase-aligned cyclic traces. The two time axes have distinct gestures.
 * Only the selected minute changes when the day chart is scrubbed. */
(function (S) {
  'use strict';
  const here = '#70e5d0',
    prior = '#efb678',
    edge = '#385064',
    muted = '#abc2d3';
  const keys = new WeakMap();
  const clamp = (x) => Math.min(1, Math.max(0, x));
  function frame(canvas) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 50 || h < 20) return null;
    const r = Math.min(window.devicePixelRatio || 1, 2),
      W = Math.round(w * r),
      H = Math.round(h * r);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }
  function paths(series) {
    if (keys.has(series)) return keys.get(series);
    const data = [series.prior, series.current].map((v) => {
      const flow = [],
        volume = [],
        out = [];
      for (let j = 0; j <= 100; j++) {
        const q = v.at(j / 100);
        flow.push(q.flow);
        volume.push(q.volume);
        out.push(q.tag.out);
      }
      return { flow, volume, out };
    });
    keys.set(series, data);
    return data;
  }
  function line(ctx, x, y, X, Y, color, lw = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(X, Y);
    ctx.stroke();
  }
  function dot(ctx, x, y, r, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#081521';
    ctx.stroke();
  }
  function text(ctx, v, x, y, align = 'left', color = muted) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(v, x, y);
  }
  function axis(w) {
    const pad = w < 290 ? 36 : 44,
      end = w - 12;
    return { pad, end, x: (f) => pad + f * (end - pad), at: (px) => clamp((px - pad) / (end - pad)) };
  }
  function draw(ctx, w, h, series, result, key, t) {
    const source = paths(series).map((a) => a[key]);
    const both = source[0].concat(source[1]);
    const min = Math.min(...both, 0),
      max = Math.max(key === 'out' ? 0.01 : 0.001, ...both);
    const { pad, end, x } = axis(w);
    const bottom = h - 21,
      top = 11,
      y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
    const cut = x(series.inspiratory);
    ctx.save();
    ctx.font = '11px system-ui,sans-serif';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#6df3df0b';
    ctx.fillRect(pad, top, cut - pad, bottom - top);
    ctx.fillStyle = '#8fcfff07';
    ctx.fillRect(cut, top, end - cut, bottom - top);
    const fmt = (v) => (v === 0 ? '0' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(key === 'out' ? 1 : 2));
    for (const v of min === 0 ? [0, max] : [min, 0, max]) {
      line(ctx, pad, y(v), end, y(v), v === 0 ? '#56748a' : edge);
      text(ctx, fmt(v), pad - 6, y(v) + 4, 'right');
    }
    line(ctx, cut, top, cut, bottom, '#7cacc2a6');
    text(ctx, key === 'flow' ? 'L/s' : key === 'out' ? 'mL' : 'L', 4, h - 3);
    text(ctx, '0', pad, h - 3, 'center');
    text(ctx, t('들숨 끝 41%', 'Turn 41%'), cut, h - 3, 'center');
    text(ctx, '100%', end, h - 3, 'right');
    for (const [i, arr] of source.entries()) {
      ctx.lineWidth = i ? 2.15 : 1.65;
      ctx.setLineDash(i ? [] : [4, 3]);
      ctx.strokeStyle = i ? here : prior;
      ctx.beginPath();
      arr.forEach((v, j) => ctx[j ? 'lineTo' : 'moveTo'](x(j / 100), y(v)));
      ctx.stroke();
    }
    const xx = x(result.phase);
    line(ctx, xx, top - 4, xx, bottom + 2, '#f1faffad', 1.2);
    const value = (a) => (key === 'out' ? a.tag.out : a[key]);
    dot(ctx, xx, y(value(result.prior)), 3.25, prior);
    dot(ctx, xx, y(value(result.sample)), 4, here);
    ctx.restore();
  }
  function render(canvas, ...args) {
    const r = frame(canvas);
    if (r) draw(r.ctx, r.w, r.h, ...args);
  }
  function day(canvas, state) {
    const r = frame(canvas);
    if (!r) return;
    const { ctx, w, h } = r;
    const { run, minute, reference, time } = state;
    const data = run.data.ventilation,
      m = Math.max(...data, 1);
    const x = (i) => 6 + ((w - 12) * i) / (run.n || 1),
      y = (v) => h - 20 - ((h - 29) * v) / m;
    ctx.save();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#81b5d2';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= run.n; i++) ctx[i ? 'lineTo' : 'moveTo'](x(i), y(data[i]));
    ctx.stroke();
    ctx.lineTo(x(run.n), y(0));
    ctx.lineTo(6, y(0));
    ctx.fillStyle = '#74bde019';
    ctx.fill();
    ctx.font = '11px system-ui,sans-serif';
    text(ctx, time(0), 4, h - 4);
    text(ctx, time(run.n), w - 5, h - 4, 'right');
    if (w > 196) text(ctx, 'L/min', w / 2, h - 4, 'center');
    for (const [i, color] of [
      [reference, prior],
      [minute, here],
    ]) {
      line(ctx, x(i), 4, x(i), h - 18, color, 1.45);
      dot(ctx, x(i), y(data[i]), i === minute ? 4.8 : 4, color);
    }
    ctx.restore();
  }
  S.TidalPlot = Object.freeze({ axis, render, draw, day });
})(globalThis.HWMStudio);
