(function (S) {
  'use strict';
  const M = S.ExpirationModel;
  const colors = ['#f7bc7b', '#83c8ff', '#71e5ce'];
  function transform(width) {
    const pad = width < 346 ? 29 : 33,
      end = width - 14,
      ratio = (end - pad) / 6;
    return { pad, end, x: (t) => pad + t * ratio, at: (v) => Math.max(0, Math.min(6, (v - pad) / ratio)) };
  }
  const flow = (a, i) => (i < 60 ? (a[i + 1] - a[i]) * 10 : 0);
  function background(ctx, w, h, r, rate) {
    const { x, pad, end } = transform(w);
    const top = 11,
      bottom = h - 22,
      ascent = bottom - top;
    const { trace: a, prior: b } = r;
    const val = (arr, j) => (rate ? flow(arr, j) : arr[j]);
    let hi = 0.01,
      lo = 0;
    for (let i = 0; i <= 60; i++) {
      hi = Math.max(hi, val(a, i), val(b, i));
      lo = Math.min(lo, val(a, i), val(b, i));
    }
    hi = Math.ceil(hi);
    lo = Math.floor(lo);
    const y = (v) => bottom - ((v - lo) / (hi - lo)) * ascent;
    ctx.save();
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#83c8ff0c';
    ctx.fillRect(pad, top, x(1) - pad, ascent);
    ctx.fillStyle = '#9bb6c9';
    ctx.strokeStyle = '#284052';
    for (const v of [hi, (hi + lo) / 2, lo]) {
      ctx.fillText(v.toFixed(Number.isInteger(v) ? 0 : 1), pad - 7, y(v));
      ctx.beginPath();
      ctx.moveTo(pad, y(v));
      ctx.lineTo(end, y(v));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 6; i++) ctx.fillText(i + (i === 6 ? ' s' : ''), x(i), bottom + 14);
    ctx.fillStyle = '#a7bfcd';
    ctx.textAlign = 'left';
    ctx.fillText(rate ? 'L/s' : 'L', 4, top + 16);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = '#6b9cba';
    ctx.beginPath();
    ctx.moveTo(x(1), top - 3);
    ctx.lineTo(x(1), bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    function path(arr, from, to) {
      ctx.beginPath();
      ctx.moveTo(x(from / 10), y(val(arr, from)));
      for (let i = from + 1; i <= to; i++) {
        if (rate) ctx.lineTo(x(i / 10), y(val(arr, i - 1)));
        ctx.lineTo(x(i / 10), y(val(arr, i)));
      }
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [from, to, id] of [
      [0, 10, 1],
      [10, 60, 2],
    ]) {
      path(a, from, to);
      const fill = ctx.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, colors[id] + '33');
      fill.addColorStop(1, colors[id] + '03');
      ctx.lineTo(x(to / 10), y(0));
      ctx.lineTo(x(from / 10), y(0));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      path(a, from, to);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = colors[id];
      ctx.stroke();
    }
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = colors[0];
    ctx.setLineDash([4, 4]);
    path(b, 0, 60);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return { x, y, top, bottom };
  }
  function cursor(ctx, { x, y, top, bottom }, { trace: a, prior: b }, seconds, rate) {
    ctx.save();
    ctx.lineCap = 'round';
    const u = x(seconds);
    ctx.strokeStyle = '#b5d5e8b0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(u, top - 4);
    ctx.lineTo(u, bottom);
    ctx.stroke();
    for (const [arr, color] of [
      [b, colors[0]],
      [a, colors[seconds > 1 ? 2 : 1]],
    ]) {
      const sample = M.sample(arr, seconds);
      const v = y(rate ? sample.flow : sample.volume);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#061221';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(u, v, arr === a ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  function draw(ctx, w, h, r, seconds, rate) {
    cursor(ctx, background(ctx, w, h, r, rate), r, seconds, rate);
  }
  const plots = new WeakMap();
  function render(canvas, series, seconds, rate) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpi = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const W = Math.round(w * dpi),
      H = Math.round(h * dpi);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    // A running clock moves only the two sample points. Rebuild axes,
    // labels and both curves on edits, a unit change or a display resize.
    let plot = plots.get(canvas);
    const key = [w, h, W, H, rate].join('/');
    if (!plot || plot.series !== series || key !== plot.key) {
      const layer = plot?.layer || document.createElement('canvas');
      layer.width = W;
      layer.height = H;
      const g = layer.getContext('2d');
      g.setTransform(W / w, 0, 0, H / h, 0, 0);
      plot = { layer, key, series, range: background(g, w, h, series, rate) };
      plots.set(canvas, plot);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(plot.layer, 0, 0);
    ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
    cursor(ctx, plot.range, series, seconds, rate);
  }
  S.ExpirationChart = Object.freeze({ transform, render, draw, colors });
})(globalThis.HWMStudio);
