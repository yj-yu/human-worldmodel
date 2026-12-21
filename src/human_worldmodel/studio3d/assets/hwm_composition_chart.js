/* Plot only the sampled times. In difference mode a zero-centred axis
 * separates the learned interaction from the background signal. */
(function (S) {
  'use strict';
  const palette = Object.freeze({ J: '#6de5c9', D: '#ffbc79', Z: '#a2bdd4', M: '#92bcff', A: '#c8a3ff' });
  function num(v, n = 1, signed = false) {
    const s = Math.abs(v).toFixed(n);
    return (+s && v < 0 ? '−' : +s && signed ? '+' : '') + s;
  }
  function geometry(width, height) {
    const w = Math.max(190, Math.round(width)),
      h = Math.max(100, Math.round(height));
    const l = 42,
      r = w - 11;
    return { w, h, l, r, x: (i) => l + ((r - l) * i) / 24 };
  }
  function lines(series, g, axis, diff) {
    const lo = Math.min(...series),
      hi = Math.max(...series);
    const amplitude = Math.max(Math.abs(lo), Math.abs(hi));
    const fixed = axis === 0 ? 12 : 10;
    const extent = diff ? Math.max(0.2, amplitude * 1.1) : Math.max(fixed, (hi - lo) * 1.17) / 2;
    const target = extent / 2;
    const unit = 10 ** Math.floor(Math.log10(target));
    const tick = unit * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((q) => q * unit >= target);
    const mid = diff ? 0 : (hi + lo) / 2;
    const bottom = diff ? -2 * tick : Math.floor((mid - 2 * tick) / tick) * tick;
    const count = diff || bottom + 4 * tick >= hi ? 4 : 5;
    const span = tick * count,
      top = 10,
      base = g.h - 18;
    const y = (v) => base - ((base - top) * (v - bottom)) / span;
    const digits = tick % 1 === 0 ? 0 : Math.abs(Math.round(tick * 10) - tick * 10) < 1e-6 ? 1 : 2;
    const levels = Array.from({ length: count + 1 }, (_, i) => bottom + i * tick);
    const grid = levels
      .map((v, i) => {
        const pos = y(v),
          zero = Math.abs(v) < 1e-8;
        const skip = g.h < 135 && i % 2 && !zero;
        return `<path d="M${g.l} ${pos}H${g.r}" stroke="${zero ? '#587289' : '#203f50'}"/>${skip ? '' : `<text x="${g.l - 7}" y="${pos + 3.5}" text-anchor="end" fill="#aec6d5">${num(v, digits)}</text>`}`;
      })
      .join('');
    return { base, y, grid };
  }
  function chart(sim, history, axis, minute, ref, diff, width, height) {
    const g = geometry(width, height),
      { x, w, h, l, r } = g;
    const values = sim.values;
    const prefix = history.at(-1)[axis];
    const points = (key) => [prefix, ...values[key].map((row) => row[axis])];
    const compare = [ref, 'J', 'D'];
    const delta = [0, ...sim.gap.map((row) => row[axis])];
    const { y, grid, base } = lines(diff ? delta : compare.flatMap(points), g, axis, diff);
    const index = minute / 5;
    const path = (row) => row.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2)).join('');
    const dots = (arr, colour, radius) =>
      `<circle cx="${x(index)}" cy="${y(arr[index])}" r="${radius}" fill="${colour}" stroke="#0b2030" stroke-width="1.3"/>`;
    const room =
      sim.both === null
        ? ''
        : `<path d="M${x(sim.both / 5 - 1)} 6V${base}H${r}V6Z" fill="#32766b" opacity=".16"/>`;
    const tick = (w < 400 ? [0, 12, 24] : [0, 6, 12, 18, 24])
      .map(
        (i) =>
          `<text x="${x(i)}" y="${h - 3}" text-anchor="${i === 24 ? 'end' : 'middle'}" fill="#9ab3c7">${i ? '+' + i * 5 : 0}</text>`,
      )
      .join('');
    const cursor = `<path d="M${x(index)} 5V${base}" stroke="#cee7f9" stroke-opacity=".55"/>`;
    let plot;
    if (diff) {
      plot =
        delta
          .slice(1)
          .map((v, j) => {
            const low = Math.min(y(0), y(v));
            const bw = (r - l) / 24;
            return `<rect x="${x(j) + 1.5}" y="${low}" width="${Math.max(2, bw - 3)}" height="${Math.abs(y(0) - y(v))}" rx="1.2" opacity="${j + 1 === index ? 1 : 0.65}" fill="${v >= 0 ? palette.J : palette.D}"/>`;
          })
          .join('') + dots(delta, '#effbff', 3.8);
    } else {
      plot = compare
        .map(
          (key) =>
            `<path d="${path(points(key))}" stroke="${palette[key]}" stroke-width="${key === 'J' ? 2.6 : key === 'D' ? 1.9 : 1.7}" ${key === 'D' ? 'stroke-dasharray="5 4"' : key === ref ? 'stroke-opacity=".82"' : ''} fill="none"/>`,
        )
        .join('');
      plot +=
        dots(points(ref), palette[ref], 3.1) +
        dots(points('J'), palette.J, 4.7) +
        dots(points('D'), palette.D, 3.1);
    }
    return `<svg viewBox="0 0 ${w} ${h}" data-left="${l}" data-right="${r}" aria-hidden="true" font-size="11" stroke-linejoin="round">${room}${grid}${tick}${cursor}${plot}</svg>`;
  }
  S.CompositionChart = Object.freeze({ chart, num, palette });
})(globalThis.HWMStudio);
