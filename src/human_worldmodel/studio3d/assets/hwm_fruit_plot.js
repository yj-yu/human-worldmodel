/* Charts use the measured clock for the two held-out comparisons.
 * The custom simulator owns the only minute-by-minute curve. */
(function (S) {
  'use strict';
  const { clamp } = S.Math;
  const colors = { observed: '#f5d19b', solver: '#92aece', corrected: '#65ead7' };
  function create(svg, seek) {
    let state = null,
      held = null,
      axis = null;
    const control = new AbortController();
    function render(result, index, band, fit) {
      state = { result, index, band, fit };
      const w = svg.clientWidth,
        h = svg.clientHeight;
      if (!w || !h) return;
      const left = w < 360 ? 27 : 34,
        right = 17,
        top = 10,
        bottom = 23;
      const width = w - left - right,
        height = h - top - bottom;
      const edit = result.section === 'edit';
      const keys = edit ? (fit ? ['solver', 'corrected'] : ['solver']) : ['solver', 'corrected', 'observed'];
      const rows = keys.flatMap((k) => result[k]);
      if (!edit && band) rows.push(...result.low, ...result.high);
      const low = Math.min(0, ...rows),
        high = Math.max(0, ...rows);
      const step = [2, 5, 10, 15, 20, 25, 30, 40, 50, 100].find((v) => high - low <= 4.1 * v) ?? 100;
      const floor = step * Math.floor((low - 0.001) / step),
        roof = step * Math.ceil((high + 0.001) / step);
      const clock = result.clock;
      axis = { clock, left, width };
      const x = (t) => left + (t * width) / 120;
      const y = (a) => top + ((roof - a) * height) / (roof - floor);
      const pos = (t, v) => x(t).toFixed(2) + ' ' + y(v).toFixed(2);
      const points = (key, forward = true) => {
        const p = result[key].map((v, i) => pos(clock[i], v));
        return (forward ? p : p.reverse()).join(' L');
      };
      const parts = [];
      for (let n = floor; n <= roof; n += step) {
        parts.push(
          `<path d="M${left} ${y(n)}h${width}" stroke="${n ? '#2c4254' : '#6c869a'}"/><text x="${left - 6}" y="${y(n) + 3.8}" text-anchor="end">${String(n).replace('-', '−')}</text>`,
        );
      }
      for (const t of [0, 15, 30, 45, 60, 90, 120]) {
        parts.push(`<text x="${x(t)}" y="${h - 5}" text-anchor="middle">${t}</text>`);
      }
      if (!edit && band) {
        parts.push(`<path d="M${points('high')} L${points('low', false)}Z" fill="#ffd296" opacity=".13"/>`);
      }
      const cursor = x(clock[index]);
      parts.push(
        `<path d="M${cursor} ${top - 5}V${h - bottom + 4}" stroke="#d0e0ee" opacity=".65" stroke-dasharray="2 3"/>`,
      );
      for (const key of keys) {
        const color = colors[key];
        const faint = key === 'solver' && keys.length > 1;
        parts.push(
          `<path fill="none" stroke="${color}" stroke-width="${faint ? 1.7 : 2.35}" ${faint ? 'stroke-dasharray="6 4"' : ''} stroke-linecap="round" stroke-linejoin="round" d="M${points(key)}"/>`,
        );
        if (key === 'observed')
          for (const [i, t] of clock.entries())
            parts.push(
              `<circle cx="${x(t)}" cy="${y(result[key][i])}" r="3.55" fill="${color}" stroke="#182738" stroke-width="1.5"/>`,
            );
      }
      for (const [j, key] of keys.entries()) {
        const v = y(result[key][index]),
          r = index === 0 && keys.length > 1 ? 7.5 - 2.4 * j : 4.9;
        parts.push(
          `<circle cx="${cursor}" cy="${v}" r="${r}" fill="${colors[key]}" stroke="#0d1d2a" stroke-width="1.6"/>`,
        );
      }
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.innerHTML = parts.join('');
    }
    const on = (key, fn) => svg.addEventListener(key, fn, { signal: control.signal });
    function pick(e) {
      if (!axis) return;
      const { clock, left, width } = axis;
      const minute = 120 * clamp((e.clientX - svg.getBoundingClientRect().left - left) / width, 0, 1);
      let k = 0;
      for (let i = 1; i < clock.length; i++)
        if (Math.abs(clock[i] - minute) < Math.abs(clock[k] - minute)) k = i;
      if (k !== state.index) seek(k);
    }
    on('pointerdown', (e) => {
      if (e.button || held !== null) return;
      held = e.pointerId;
      svg.setPointerCapture(held);
      pick(e);
    });
    on('pointermove', (e) => {
      if (held === e.pointerId) pick(e);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(type, (e) => {
        if (e.pointerId === held) held = null;
      });
    const observer = new ResizeObserver(() => {
      if (state) render(state.result, state.index, state.band, state.fit);
    });
    observer.observe(svg);
    return {
      render,
      dispose() {
        state = axis = null;
        control.abort();
        observer.disconnect();
      },
    };
  }
  S.FruitPlot = Object.freeze({ create });
})(globalThis.HWMStudio);
