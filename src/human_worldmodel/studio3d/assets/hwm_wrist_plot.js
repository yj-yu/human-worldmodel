/* The graph shows 12 historical bins and 12 forecasts. The disclosed
 * flags determine the marks. A missing interval never becomes a line. */
(function (S) {
  'use strict';
  const { WristModel: M, WristView: V } = S,
    clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function plot(svg, locale, api) {
    const { t } = locale;
    let view = null,
      frozen = null,
      disposed = false,
      id = null;
    const size = new ResizeObserver(draw);
    size.observe(svg);
    function draw() {
      if (disposed || !svg.clientWidth) return;
      const { state, signal: j, tick, past } = api.read(),
        { a, b, history } = state;
      const w = svg.clientWidth,
        h = svg.clientHeight;
      const pad = 38,
        top = 23,
        end = h - 24,
        width = w - pad - 12;
      const x = (i) => pad + ((i + 1) * width) / 24;
      const levels = [...history, ...a.values, ...b.values].map((r) => r[j]).filter((v) => v !== null);
      const hi = Math.max(...levels),
        lo = Math.min(...levels),
        range = Math.max(hi - lo, [10, 7, 0.6, 0.1][j]);
      const high = frozen?.high ?? (hi + lo) / 2 + range * 0.6;
      const low = frozen?.low ?? (hi + lo) / 2 - range * 0.6;
      const y = (v) => end - ((v - low) * (end - top)) / (high - low);
      const axis = (v) => v.toFixed(j === 3 ? (high - low < 0.35 ? 2 : 1) : j === 2 ? 1 : 0);
      const line = (u, v, p, q, color, dp = '') =>
        `<path d="M${u} ${v} L${p} ${q}" fill="none" stroke="${color}" stroke-width="1" ${dp}/>`;
      const text = (u, v, s, color = '#9ab3c5', anchor = 'middle') =>
        `<text x="${u}" y="${v}" font-size="11" text-anchor="${anchor}" fill="${color}">${s}</text>`;
      const dot = (i, v, r, fill, stroke, border = 1.3) =>
        `<circle cx="${x(i)}" cy="${y(v)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${border}"/>`;
      const c = S.WristStage.colors[j],
        d = '#a8affa',
        grid = '#274354',
        base = '#0b1b29';
      const path = (rows, from, color, dashed = false) => {
        let cmd = '',
          active = false;
        rows.forEach((r, i) => {
          const v = r?.[j] ?? null;
          if (v !== null) cmd += (active ? 'L' : 'M') + x(i + from) + ' ' + y(v) + ' ';
          active = v !== null;
        });
        return `<path d="${cmd}" fill="none" stroke="${color}" stroke-width="2.1" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="4 4"' : ''}/>`;
      };
      const elements = [
        `<rect x="${x(11)}" width="${width / 2}" y="${top - 2}" height="${end - top + 2}" fill="${c}" opacity=".04"/>`,
        text(pad, 13, t('이력', 'History'), '#bcd2df', 'start'),
        text(x(23), 13, t('두 예측', 'Forecasts'), '#c6e5ee', 'end'),
      ];
      for (let i = 0; i < 3; i++) {
        const v = low + (high - low) * i * 0.5;
        elements.push(line(pad, y(v), x(23), y(v), grid), text(pad - 7, y(v) + 4, axis(v), '#acc4d5', 'end'));
      }
      elements.push(line(x(11), top - 4, x(11), end + 2, '#a6becd', 'stroke-dasharray="3 3"'));
      for (const i of [-1, 5, 11, 17, 23]) {
        const s = 5 * (i - 11);
        elements.push(
          text(
            x(i),
            h - 5,
            s === 0 ? t('지금', 'Now') : (s > 0 ? '+' : '') + s,
            undefined,
            i === -1 ? 'start' : i === 23 ? 'end' : 'middle',
          ),
        );
      }
      if (a.chosen.diary)
        for (const meal of state.log.meals) {
          const u = x(11 + meal.minute / 5);
          elements.push(
            line(u + 1, top - 2, u + 1, end, '#f6be654d', 'stroke-dasharray="2 3"'),
            `<path d="M${u - 3} ${top - 4}h8l-4 6z" fill="#ffc977"/>`,
          );
        }
      if (a.observed.some((r, i) => r[j] === null && b.observed[i][j] !== null))
        elements.push(path(b.observed, 0, d, true));
      elements.push(path(a.observed, 0, '#bcd5e2'));
      for (let i = 0; i < 12; i++) {
        const v = history[i][j];
        if (v === null) continue;
        const on = a.observed[i][j] !== null,
          other = b.observed[i][j] !== null;
        elements.push(dot(i, v, 3.2, on ? '#ddf3ff' : base, on ? '#c6e1f2' : other ? d : '#78909e'));
      }
      for (const [branch, color, dash] of [
        [a, c, false],
        [b, d, true],
      ]) {
        elements.push(path([branch.observed.at(-1), ...branch.values], 11, color, dash));
      }
      const hA = a.values[tick][j],
        hB = b.values[tick][j];
      elements.push(line(x(12 + tick), top - 3, x(12 + tick), end + 3, '#95bccc'));
      elements.push(dot(12 + tick, hB, 5.5, base, d, 2), dot(12 + tick, hA, 3.7, c, '#f6fcff'));
      if (past !== null) {
        elements.push(line(x(past), top - 2, x(past), end, '#94b2c2', 'stroke-dasharray="3 3"'));
        const point = history[past][j];
        if (point !== null) elements.push(dot(past, point, 6, base, '#fff', 2));
      }
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.dataset.cursor = past !== null ? String(S.WristWorld.offset(past)) : String((tick + 1) * 5);
      svg.innerHTML = elements.join('');
      view = {
        high,
        low,
        top,
        end,
        h,
        w,
        index: (px) => clamp(Math.round((24 * (px - pad)) / width) - 1, 0, 23),
        x,
        y,
      };
    }
    const coord = (e) => {
      const r = svg.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    function select(slot) {
      if (slot < 12) api.cursor(null, slot);
      else api.cursor(slot - 12, null);
    }
    function release(e) {
      if (e && e.pointerId !== id) return;
      id = null;
      frozen = null;
      draw();
    }
    api.on(svg, 'pointerdown', (e) => {
      if (id !== null || e.button !== 0 || !view) return;
      e.preventDefault();
      svg.focus({ preventScroll: true });
      id = e.pointerId;
      svg.setPointerCapture(id);
      const [px, py] = coord(e),
        slot = view.index(px);
      if (slot < 12) {
        const { state, signal: j } = api.read(),
          v = state.history[slot][j];
        if (v !== null && Math.abs(py - view.y(v)) < 14 && Math.abs(px - view.x(slot)) < 13)
          frozen = { ...view, slot, j, start: py };
      }
      select(slot);
    });
    api.on(svg, 'pointermove', (e) => {
      if (id !== e.pointerId || !view) return;
      const [px, py] = coord(e);
      if (!frozen) return select(view.index(px));
      if (Math.abs(py - frozen.start) < 2) return;
      const { slot, j, low, high, top, end } = frozen;
      const level = high - (high - low) * clamp((py - top) / (end - top), 0, 1);
      api.edit(slot, j, clamp(+V.format(level, j), M.lower[j], M.upper[j]));
    });
    for (const k of ['pointerup', 'lostpointercapture', 'pointercancel']) api.on(svg, k, release);
    api.on(svg, 'keydown', (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const { state, signal: j, past, tick } = api.read();
      const x = past ?? 12 + tick;
      if (e.key === 'Home') select(0);
      else if (e.key === 'End') select(23);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
        select(clamp(x + (e.key === 'ArrowRight' ? 1 : -1), 0, 23));
      else if (past !== null && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const value = state.history[past][j] ?? [110, 75, 32, 0.82][j];
        const step = [1, 1, 0.1, 0.01][j] * (e.shiftKey ? 5 : 1);
        api.edit(
          past,
          j,
          clamp(+V.format(value + (e.key === 'ArrowUp' ? step : -step), j), M.lower[j], M.upper[j]),
        );
      } else if (past !== null && ['Delete', 'Backspace'].includes(e.key)) api.edit(past, j, null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    return {
      draw,
      dispose() {
        disposed = true;
        size.disconnect();
      },
    };
  }
  S.WristPlot = Object.freeze({ plot });
})(globalThis.HWMStudio);
