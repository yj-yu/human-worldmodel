/* Discrete issued CGM predictions start at +45. The only dense curve is the
 * simulation. Future mock outcomes are an independent, opt-in comparison. */
(function (S) {
  'use strict';
  const stops = Array.from({ length: 9 }, (_, i) => i * 15);
  function create(svg, seek) {
    const ctrl = new AbortController();
    let snapshot = null,
      axis = null,
      down = null;
    function plot(s) {
      snapshot = s;
      const w = svg.clientWidth,
        h = svg.clientHeight;
      if (!w || !h || !s) return;
      const { actual, base, readings, out, age, band } = s;
      const visible = band && out.low;
      const ys = [
        ...base,
        ...readings,
        ...out.center,
        ...(actual || []),
        ...(visible ? [...out.low, ...out.high] : []),
      ];
      const lo = Math.min(0, ...ys),
        hi = Math.max(0, ...ys);
      const step =
        [1, 2, 5, 10, 15, 20, 25, 35, 50, 75, 100, 150, 200, 300, 500].find((n) => hi - lo <= n * 4.3) ??
        1000;
      const floor = step * Math.floor(lo / step),
        top = step * Math.ceil(hi / step);
      const left = w < 350 ? 31 : 36,
        width = w - left - 16,
        height = h - 31;
      const x = (t) => left + (t * width) / 120,
        y = (v) => 9 + ((top - v) * height) / Math.max(top - floor, step);
      axis = { left, width };
      const path = (times, values, reverse = false) => {
        const pts = times.map((t, i) => x(t).toFixed(2) + ' ' + y(values[i]).toFixed(2));
        return (reverse ? pts.reverse() : pts).join(' L');
      };
      const marker = (t, v, r, color) =>
        `<circle cx="${x(t)}" cy="${y(v)}" r="${r}" fill="${color}" stroke="#0d1b2a" stroke-width="1.4"/>`;
      const parts = [
        `<rect x="${left}" y="6" width="${x(out.cutoff) - left}" height="${height + 5}" fill="#fec673" opacity=".058"/>`,
      ];
      for (let v = floor; v <= top; v += step)
        parts.push(
          `<path d="M${left} ${y(v)}h${width}" stroke="${v ? '#2b4254' : '#66859b'}"/><text x="${left - 6}" y="${y(v) + 3.6}" text-anchor="end">${String(v).replace('-', '−')}</text>`,
        );
      for (const t of stops)
        if (w >= 365 || t % 30 === 0)
          parts.push(`<text x="${x(t)}" y="${h - 5}" text-anchor="middle">${t}</text>`);
      if (visible)
        parts.push(
          `<path d="M${path(out.time, out.high)} L${path(out.time, out.low, true)}Z" fill="#65e3d7" opacity=".145"/>`,
        );
      parts.push(
        `<path d="M${x(out.cutoff)} 5V${h - 21}" stroke="#face8b" stroke-dasharray="3 4" opacity=".7"/>`,
      );
      parts.push(`<path d="M${x(age)} 5V${h - 21}" stroke="#d9ecf5" stroke-dasharray="2 3"/>`);
      parts.push(
        `<path d="M${path(
          base.map((_, i) => i),
          base,
        )}" fill="none" stroke="#95b2d5" stroke-width="1.9" stroke-dasharray="6 3"/>`,
      );
      if (actual)
        parts.push(`<path d="M${path(out.time, actual)}" fill="none" stroke="#e2adfc" stroke-width="2"/>`);
      parts.push(
        `<path d="M${path(out.time, out.center)}" fill="none" stroke="#61ead5" stroke-width="2.35" stroke-linejoin="round"/>`,
      );
      for (const [i, v] of out.center.entries()) {
        const t = out.time[i];
        if (actual) parts.push(marker(t, actual[i], t === age ? 4.9 : 2.9, '#e2adfc'));
        parts.push(marker(t, v, age === t ? 5.4 : 3.7, '#61ead5'));
      }
      parts.push(marker(age, base[age], 4.25, '#95b2d5'));
      for (const [i, v] of readings.entries()) parts.push(marker(15 * i, v, 4.5, '#ffd08c'));
      svg.innerHTML = parts.join('');
    }
    const on = (e, fn) => svg.addEventListener(e, fn, { signal: ctrl.signal });
    const move = (e) => {
      if (down !== e.pointerId || !axis) return;
      const pos = e.clientX - svg.getBoundingClientRect().left;
      const age = 15 * Math.max(0, Math.min(8, Math.round((8 * (pos - axis.left)) / axis.width)));
      if (age !== snapshot?.age) seek(age);
    };
    on('pointerdown', (e) => {
      if (e.button !== 0 || down !== null) return;
      down = e.pointerId;
      svg.setPointerCapture(down);
      move(e);
    });
    on('pointermove', move);
    for (const e of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(e, (ev) => {
        if (ev.pointerId === down) down = null;
      });
    const resize = new ResizeObserver(() => plot(snapshot));
    resize.observe(svg);
    function clear() {
      snapshot = axis = down = null;
      svg.replaceChildren();
    }
    return {
      plot,
      clear,
      dispose() {
        clear();
        ctrl.abort();
        resize.disconnect();
      },
    };
  }
  S.MealUpdatePlot = Object.freeze({ create });
})(globalThis.HWMStudio);
