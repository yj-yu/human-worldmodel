/* The past is drawn only where observations exist. The forecast fork
 * starts from the last observed point if it is available at issue time. */
(function (S) {
  'use strict';
  const colors = Object.freeze({
    past: '#adc6dc',
    stream: '#69ebcb',
    window: '#ffb973',
    reset: '#c79aff',
    actual: '#a5ccff',
  });
  const num = (x, n = 1) => (Number.isFinite(x) ? x.toFixed(n) : '—');
  function axes(values, base) {
    const lo = Math.min(...values),
      hi = Math.max(...values);
    const target = Math.max(base, (hi - lo) * 1.12) / 4;
    const mag = 10 ** Math.floor(Math.log10(target));
    const step = mag * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * mag >= target);
    const a = Math.floor(((lo + hi) / 2 - step * 2) / step) * step;
    const n = a + step * 4 >= hi + step * 0.05 ? 4 : 5;
    return { ticks: Array.from({ length: n + 1 }, (_, i) => a + i * step), low: a, span: n * step };
  }
  function line(points, x, y, k) {
    let live = false;
    const d = points
      .map(([i, v]) => {
        if (!Number.isFinite(v)) {
          live = false;
          return '';
        }
        const op = live ? 'L' : 'M';
        live = true;
        return op + num(x(i), 2) + ' ' + num(y(v), 2);
      })
      .join('');
    const dash = k === 'window' ? '6 4' : k === 'reset' ? '2 5' : '';
    return `<path d="${d}" stroke="${colors[k]}" fill="none" stroke-width="${k === 'stream' ? 2.7 : k === 'window' ? 2 : 1.6}" ${dash ? 'stroke-dasharray="' + dash + '"' : ''}/>`;
  }
  function chart({ record, predictions, actual, reset, bridge }, k, minute, w0, h0) {
    const w = Math.max(205, Math.round(w0)),
      h = Math.max(115, Math.round(h0));
    const left = 36,
      right = w - 12,
      top = 11,
      bottom = h - 21;
    const steps = predictions.stream.length;
    const mid = left + (right - left) * (bridge ? 0.55 : 0.42);
    const x = (i) => mid + i * (i < 0 ? (mid - left) / 24 : (right - mid) / steps);
    const past = record.series.slice(-24).map((z, i) => [i - 23, z[k]]);
    const paths = { past };
    const last = past.at(-1);
    for (const key of [...(reset ? ['reset'] : []), 'stream', 'window']) {
      paths[key] = [last, ...predictions[key].map((z, i) => [i + 1, z[k]])];
    }
    // A saved prediction starts at A, an hour to the left of the new origin.
    // At T it joins its own trajectory, never the observed value at T.
    let archived = '';
    if (bridge) {
      paths.window[0] = [0, bridge.at(-1)[k]];
      const complete = [past[11], ...bridge.map((z, i) => [i - 11, z[k]])];
      paths.bridge = complete;
    }
    if (actual) paths.actual = actual.slice(0, steps).map((z, i) => [i + 1, z[k]]);
    const levels = Object.values(paths)
      .flat()
      .map((z) => z[1])
      .filter(Number.isFinite);
    const { ticks, low, span } = axes(levels, k ? 12 : 16);
    const y = (v) => bottom - ((v - low) * (bottom - top)) / span;
    const label = (a, v, anchor = 'middle', b = h - 4, fill = '#aac0d0') =>
      `<text x="${a}" y="${b}" text-anchor="${anchor}" fill="${fill}">${v}</text>`;
    const dot = (i, v, color, r, border) =>
      `<circle cx="${x(i)}" cy="${y(v)}" r="${r}" fill="${color}" stroke="${border}" stroke-width="1.3"/>`;
    const grid = ticks
      .map((v, i) => {
        const yy = y(v);
        const show = h >= 146 || i % 2 === 0;
        return (
          `<path d="M${left} ${yy}H${right}" stroke="#203e50"/>` +
          (show ? label(left - 6, Number(num(v, 1)), 'end', yy + 3) : '')
        );
      })
      .join('');
    const marks = bridge
      ? w >= 405
        ? [-24, -18, -12, -6, 0, 6, 12]
        : [-24, -12, 0, 6, 12]
      : w >= 442
        ? [-24, -12, 0, 6, 12, 18, 24]
        : [-24, 0, 12, 24];
    const axis = marks
      .map((i) =>
        label(
          x(i),
          i > 0 ? '+' + i * 5 : i < 0 ? '−' + -i * 5 : '0',
          i === steps ? 'end' : i === -24 ? 'start' : 'middle',
        ),
      )
      .join('');
    const focus = minute / 5;
    const shade = `<path d="M${mid} 6H${right}V${bottom}H${mid}Z" fill="#25675f" opacity=".16"/><path d="M${mid} 6V${bottom}" stroke="#a1bac7" stroke-dasharray="3 4" opacity=".8"/>`;
    const gap =
      record.restore === 12
        ? ''
        : `<path d="M${x(-12)} 6H${x(-record.restore)}V${bottom}H${x(-12)}Z" fill="#d7975a" opacity=".16"/>`;
    const cursor = `<path d="M${x(focus)} 4V${bottom}" stroke="#e0f1ff" opacity=".5"/>`;
    if (bridge) {
      archived =
        `<path d="M${x(-12)} 6V${bottom}" stroke="#ffb973" stroke-dasharray="3 4" opacity=".65"/>` +
        line(paths.bridge, x, y, 'window') +
        dot(-12, past[11][1], colors.window, 3.2, '#0b1a2b');
      delete paths.bridge;
    }
    const lines = Object.entries(paths)
      .map(([name, a]) => {
        if (name === 'actual')
          return a
            .map(([i, v]) => (v === null ? '' : dot(i, v, '#0a1e2e', i === focus ? 4 : 2.2, colors.actual)))
            .join('');
        if (name === 'past')
          return (
            line(a, x, y, name) +
            a.map(([i, v]) => (v === null ? '' : dot(i, v, colors.past, i === 0 ? 3 : 1.5, 'none'))).join('')
          );
        return line(a, x, y, name);
      })
      .join('');
    const markers = [...(reset ? ['reset'] : []), 'stream', 'window']
      .map((name) => dot(focus, paths[name][focus][1], colors[name], name === 'stream' ? 5.4 : 3.5, '#0b1a2b'))
      .join('');
    return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" data-start="${mid}" data-end="${right}" font-size="11" stroke-linecap="round" stroke-linejoin="round">${grid}${axis}${gap}${shade}${archived}${cursor}${lines}${markers}</svg>`;
  }
  S.StreamChart = Object.freeze({ colors, num, chart });
})(globalThis.HWMStudio);
