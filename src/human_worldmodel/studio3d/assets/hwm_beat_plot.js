/* One time axis for tidal volume, beat onsets and ventricular volume.
 * Markers denote model cycle boundaries. Nothing here emulates an ECG. */
(function (S) {
  'use strict';
  const C = S.BeatClock;
  const fixed = '#64dfcc',
    coupled = '#ffb68b',
    sky = '#8fcaff',
    pale = '#daeaf7',
    muted = '#97b2ca';
  const font = (ctx, n, b = 500) => (ctx.font = b + ' ' + n + 'px system-ui, sans-serif');
  const margins = (w) => ({ x: Math.min(w * 0.151, 70), right: Math.min(23, w * 0.048) });
  function seek(width, pixel) {
    const { x, right } = margins(width);
    return 3 * Math.max(0, Math.min(1, (pixel - x) / (width - x - right)));
  }
  function paint(ctx, w, h, q, events, t, kind) {
    const { x: left, right } = margins(w),
      width = w - left - right,
      narrow = w < 480;
    const X = (p) => left + (width * p) / q.horizon;
    const airBase = h * 0.277,
      airPeak = h * 0.079;
    const a = h * 0.39,
      b = h * 0.525;
    const lower = h - 25,
      top = h * 0.64;
    const rate = kind === 'rate';
    const ab = rate ? Math.max(0.005, q.gain) : 1;
    const Y = (v) =>
      rate
        ? (lower + top) / 2 - ((v / q.hr - 1) * (lower - top)) / 2 / ab
        : lower - ((v - q.heart.empty) * (lower - top)) / q.stroke;
    const air = (f) => airBase - (airBase - airPeak) * f;
    ctx.save();
    ctx.fillStyle = '#0b1b2b';
    ctx.fillRect(0, 0, w, h);
    function line(x, y, r, d, color, lw = 1) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(r, d);
      ctx.stroke();
    }
    function text(value, x, y, color = muted, align = 'right', size = narrow ? 10 : 11, bold = 550) {
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      font(ctx, size, bold);
      ctx.fillText(value, x, y);
    }
    for (let i = 0; i < q.horizon; i++) {
      const x = X(i),
        end = X(i + q.breath.inspiratory);
      ctx.fillStyle = '#8ebee50b';
      ctx.fillRect(x, 3, end - x, lower);
      line(x, 4, x, lower + 5, '#3a5166');
      ctx.setLineDash([3, 4]);
      line(end, 4, end, lower + 2, '#46647e88');
      ctx.setLineDash([]);
      if (w > 538) {
        text(t('들숨', 'In'), (x + end) / 2, 10, sky, 'center', 10);
        text(t('날숨', 'Out'), (end + X(i + 1)) / 2, 10, muted, 'center', 10);
      }
    }
    for (let i = 0; i <= q.horizon; i++)
      text(
        (q.breath.seconds * i).toFixed(i ? 2 : 0) + ' s',
        X(i),
        h - 10,
        muted,
        i === q.horizon ? 'right' : 'center',
      );
    line(X(q.horizon), 3, X(q.horizon), lower + 5, '#3a5166');
    for (const y of [airBase, top, lower]) line(left, y, w - right, y, '#294056');
    line(left, a, w - right, a, '#64dfcc44');
    line(left, b, w - right, b, '#ffb68b44');
    text(t('폐', 'Air') + ' mL', left - 8, airBase - 4, sky);
    text(Math.round(q.depth), left - 8, airPeak, sky);
    text(narrow ? 'A' : t('A 고정', 'A Fixed'), left - 8, a, fixed);
    text(narrow ? 'B' : t('B 가변', 'B Vary'), left - 8, b, coupled);
    text(rate ? 'bpm' : t('좌심실', 'LV') + ' mL', left - 8, (top + lower) / 2, pale);
    text((rate ? q.hr * (1 + ab) : q.heart.full).toFixed(1), left - 8, top);
    text((rate ? q.hr * (1 - ab) : q.heart.empty).toFixed(1), left - 8, lower);
    const n = Math.ceil(Math.max(400, width * 1.5, 36 * q.horizon * q.ratio));
    const points = Array.from({ length: n + 1 }, (_, i) => C.sample(q, (i / n) * q.horizon));
    function path(ordinate, color, thickness, dash = false, fill = false) {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) ctx.lineTo(X(points[i].p), ordinate(points[i]));
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.lineJoin = 'round';
      if (dash) ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (fill) {
        const g = ctx.createLinearGradient(0, airPeak, 0, airBase);
        g.addColorStop(0, '#87c7ff55');
        g.addColorStop(1, '#87c7ff0c');
        ctx.lineTo(X(q.horizon), airBase);
        ctx.lineTo(left, airBase);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      }
    }
    path((v) => air(v.air.fraction), sky, 1.6, false, true);
    for (const event of events) {
      const u = X(event.fixed),
        v = X(event.coupled);
      line(u, a, v, b, '#83a4bb88', 1);
      line(u, a - 6, u, a + 4, fixed, 1.7);
      line(v, b - 4, v, b + 6, coupled, 1.7);
    }
    path((v) => Y(rate ? v.rate : v.ml), coupled, 2);
    path((v) => Y(rate ? q.hr : v.baseMl), fixed, 1.6, true);
    ctx.restore();
    return { X, Y, rate, air, a, b, top, lower };
  }
  function cursor(ctx, w, h, q, layout, frame, nearest) {
    const { X, Y, air, a, b, rate, lower } = layout,
      x = X(frame.p);
    ctx.save();
    function dot(cx, cy, color, r = 3) {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0b1b2b';
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#f1f8ffbb';
    ctx.fillRect(x - 0.65, 2, 1.3, lower + 4);
    if (nearest) {
      const u = X(nearest.fixed),
        v = X(nearest.coupled);
      ctx.beginPath();
      ctx.moveTo(u, a);
      ctx.lineTo(v, b);
      ctx.strokeStyle = '#d4ecff';
      ctx.lineWidth = 2;
      ctx.stroke();
      dot(u, a, fixed, 4.6);
      dot(v, b, coupled, 4.6);
    }
    dot(x, air(frame.air.fraction), sky, 4.3);
    dot(x, Y(rate ? q.hr : frame.baseMl), fixed, 4.8);
    dot(x, Y(rate ? frame.rate : frame.ml), coupled, 3.6);
    ctx.restore();
  }
  function create(canvas, t) {
    const layer = document.createElement('canvas');
    let memo, layout;
    return (q, events, frame, nearest, kind) => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const d = Math.min(3, Math.max(1.7, window.devicePixelRatio || 1));
      const key = [q, w, h, d, kind];
      if (!memo || key.some((v, i) => v !== memo[i])) {
        memo = key;
        canvas.width = layer.width = Math.round(w * d);
        canvas.height = layer.height = Math.round(h * d);
        const bg = layer.getContext('2d');
        bg.scale(layer.width / w, layer.height / h);
        layout = paint(bg, w, h, q, events, t, kind);
      }
      const dst = canvas.getContext('2d');
      dst.drawImage(layer, 0, 0);
      dst.save();
      dst.scale(canvas.width / w, canvas.height / h);
      cursor(dst, w, h, q, layout, frame, nearest);
      dst.restore();
    };
  }
  S.BeatPlot = Object.freeze({ seek, paint, cursor, create, fixed, coupled, sky });
})(globalThis.HWMStudio);
