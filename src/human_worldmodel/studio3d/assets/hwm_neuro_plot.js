/* Stacked axes with independent units. A single time cursor crosses both.
 * The input spline may have missing or irregular knots. Observed MRS
 * group means are shown as unconnected markers, never as patient traces.
 */
(function (S) {
  'use strict';
  const aqua = '#67e6d4',
    pink = '#ffa389',
    blue = '#9ebfff',
    gold = '#ffda92',
    soft = '#a3bace',
    ink = '#071828';
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  function draw(el, s) {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return () => 0;
    const ratio = Math.min(2, Math.max(1, devicePixelRatio || 1));
    if (el.width !== Math.round(w * ratio)) el.width = Math.round(w * ratio);
    if (el.height !== Math.round(h * ratio)) el.height = Math.round(h * ratio);
    const ctx = el.getContext('2d'),
      left = 39,
      right = w - 12,
      top = 7,
      bottom = h - 24;
    ctx.setTransform(el.width / w, 0, 0, el.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const X = (t) => left + (t * (right - left)) / Math.max(1, s.duration);
    const segment = (x, y, u, v, color, weight = 1) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
    };
    const text = (v, x, y, color = soft, align = 'right') => {
      ctx.fillStyle = color;
      ctx.font = '500 10.5px system-ui, sans-serif';
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(v, x, y);
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const dot = (x, y, color, r) => {
      ctx.fillStyle = color;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    };
    if (s.window) {
      ctx.fillStyle = '#f7d48a14';
      ctx.fillRect(X(s.here - 10), top, X(10) - left, bottom - top);
    }
    const split = top + (bottom - top) * 0.425;
    function lane(a, b, lines, cursor, unit, obs) {
      const values = lines.flatMap((l) => l.y);
      if (obs) values.push(...obs);
      const least = Math.min(...values, unit === 'delta' ? 0 : Infinity),
        most = Math.max(...values, unit === 'delta' ? 0 : -Infinity);
      const span = Math.max(most - least, unit === 'mg' ? 5 : unit === 'delta' ? 0.04 : 0.1);
      const lo = (least + most) / 2 - 0.63 * span,
        hi = lo + 1.26 * span;
      const Y = (y) => b - ((b - a) * (y - lo)) / (hi - lo);
      const fmt = (y) => y.toFixed(unit === 'mg' ? 0 : span < 0.095 ? 3 : span < 2 ? 2 : 1).replace('-', '−');
      for (const v of [least, most]) {
        if (most === least && v === most) break;
        const y = Y(v);
        segment(left, y, right, y, '#213b50');
        if (most - least >= span * 0.52) text(fmt(v), left - 6, y);
      }
      if (most - least < span * 0.52) text(fmt((least + most) * 0.5), left - 5, (a + b) * 0.5);
      if (lo < 0 && hi > 0) segment(left, Y(0), right, Y(0), '#597188');
      const main = lines.at(-1);
      function path(line) {
        ctx.beginPath();
        line.y.forEach((v, i) => {
          if (i) ctx.lineTo(X(line.t[i]), Y(v));
          else ctx.moveTo(X(line.t[i]), Y(v));
        });
      }
      const grad = ctx.createLinearGradient(0, a, 0, b);
      grad.addColorStop(0, main.color + '33');
      grad.addColorStop(1, main.color + '02');
      path(main);
      const floor = unit === 'delta' ? Y(0) : b;
      ctx.lineTo(X(main.t.at(-1)), floor);
      ctx.lineTo(X(main.t[0]), floor);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      for (const l of lines) {
        path(l);
        ctx.lineWidth = l.dash ? 1.5 : 2.15;
        ctx.strokeStyle = l.color;
        ctx.setLineDash(l.dash ? [4, 4] : []);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const x = X(s.here);
      if (obs) {
        obs.forEach((v, i) => {
          const a = X(main.t[i]),
            y = Y(v);
          if (main.t[i] === s.here) segment(a, Y(main.y[i]), a, y, gold, 1.6);
          dot(a, y, gold, main.t[i] === s.here ? 4.85 : 3.55);
        });
      }
      dot(x, Y(cursor), main.color, 4);
    }
    const ticks = w >= 345 ? 4 : 2;
    for (let i = 0; i <= ticks; i++) {
      const t = Math.round((s.duration * i) / ticks);
      if (!s.duration && i) continue;
      const x = X(t);
      segment(x, top, x, bottom, '#29435688');
      text(s.label(t), x, bottom + 13, soft, i === ticks ? 'right' : i ? 'center' : 'left');
    }
    const x = X(s.here);
    ctx.setLineDash([2, 3]);
    segment(x, top, x, bottom, '#d1e8fb');
    ctx.setLineDash([]);
    lane(top, split - 4, s.plasma, s.p, s.unit);
    segment(5, split + 4, w - 6, split + 4, '#31495c');
    lane(split + 12, bottom, s.brain, s.b, 'delta', s.observed);
    return (fraction) => Math.round(clamp((w * fraction - left) / (right - left), 0, 1) * s.duration);
  }
  function day(el, data, i, label, base = null) {
    const t = data.time,
      mg = data.plasma.map((x) => x * S.Plasma.mg);
    const top = [{ t, y: mg, color: aqua }];
    const bottom = [
      { t, y: data.instant, color: blue, dash: true },
      { t, y: data.lag, color: pink },
    ];
    if (base) {
      top.unshift({ t, y: base.plasma.map((x) => x * S.Plasma.mg), dash: true, color: blue });
      bottom[0].y = base.lag;
    }
    return draw(el, {
      duration: t.at(-1),
      here: i,
      label,
      unit: 'mg',
      plasma: top,
      brain: bottom,
      p: mg[i],
      b: data.lag[i],
    });
  }
  function study(el, data, i, variant) {
    const t = data.times,
      y = data.rows[variant].curve;
    const compare = variant === 'instant' ? 'lag' : 'instant';
    return draw(el, {
      duration: 120,
      here: t[i],
      window: data.clock === 'windows',
      label: (m) => m + '′',
      unit: 'mmol',
      plasma: [{ t: data.source.times, y: data.input, color: aqua }],
      brain: [
        { t, y: data.rows[compare].curve, color: blue, dash: true },
        { t, y, color: pink },
      ],
      p: data.plasma[i],
      b: y[i],
      observed: data.observed,
    });
  }
  S.NeuroPlot = Object.freeze({ day, study });
})(globalThis.HWMStudio);
