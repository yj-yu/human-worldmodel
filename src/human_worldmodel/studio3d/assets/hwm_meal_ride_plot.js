/* The two simulated trajectories use a common axis and a common cursor.
 * Draw each run, including a step at each withdrawal. Published samples
 * have their own tables and never appear on this time axis. */
(function (S) {
  'use strict';
  const V = S.WorldView;
  const n = 120,
    h = 119,
    left = 45,
    right = 14,
    top = 12,
    bottom = 99;
  function layout(pair, key, width) {
    const w = Math.max(234, Math.round(width)),
      span = w - left - right;
    const series = pair.arms.map(({ data }) => data[key].slice(pair.start, pair.start + n + 1));
    const withdrawn =
      key === 'bladder'
        ? pair.arms.flatMap((run) =>
            run.samples
              .filter((v) => v.at > pair.start && v.at <= pair.start + n)
              .map((v) => v.ml + v.remaining),
          )
        : [];
    const high = Math.max(...series[0], ...series[1], ...withdrawn),
      low = Math.min(...series[0], ...series[1]);
    const step = Math.max(0.02, 0.1 * (high - low), key === 'glucoseLoss' ? 0.01 : 0.5);
    const a = Math.max(0, low - step),
      b = high + step;
    const x = (i) => left + (span * i) / n;
    const y = (v) => top + ((bottom - top) * (b - v)) / (b - a);
    const clamp = (x) => Math.min(n, Math.max(0, x));
    const minute = (fraction) => Math.round(clamp(((fraction * w - left) * n) / span));
    const chart = (j, i) => [x(i), y(series[j][i])];
    return { w, x, y, chart, series, a, b, minute, width: span };
  }
  function plot(host, pair, key) {
    const L = layout(pair, key, host.clientWidth),
      { x, y, series, w, a, b } = L;
    const bands = pair.rows.map(
      ({ offset: o, duration: d }) =>
        `<rect x="${x(o)}" y="${top}" width="${x(d) - x(0)}" height="${bottom - top}"/>`,
    );
    const value = (v) => Number(v.toFixed(b - a < 0.25 ? 3 : b - a < 4 ? 2 : b - a < 15 ? 1 : 0)).toString();
    const grid = [0, 0.5, 1].map((r) => {
      const v = a + r * (b - a),
        cy = y(v);
      return `<path d="M${x(0)} ${cy} H${x(n)}"/><text x="${left - 7}" y="${cy + 3.2}" text-anchor="end">${value(v)}</text>`;
    });
    const ticks = [0, 30, 60, 90, 120].map(
      (i) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle">${i}</text>`,
    );
    const paths = series.map((s, j) => {
      let d = '';
      for (let i = 0; i < s.length; i++) {
        if (i && key === 'bladder') {
          const sample = pair.sample(i)[j];
          if (sample) d += 'L' + x(i) + ' ' + y(s[i] + sample.ml);
        }
        d += (i ? ' L' : 'M') + x(i) + ' ' + y(s[i]);
      }
      return d;
    });
    const visits = pair.arms[0].samples
      .filter((v) => v.at >= pair.start && v.at <= pair.start + n)
      .map((v) => `<path d="M${x(v.at - pair.start) - 3.3} 3h6.6l-3.3 6z" fill="#ffcd7b"/>`);
    host.innerHTML = `<svg aria-hidden="true" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
   <g fill="#5bacc1" opacity=".18">${bands.join('')}</g>
   <g class="mr-gridlines">${grid.join('')}${ticks.join('')}</g>
   ${visits.join('')}
   <g fill="none" stroke-linejoin="round"><path stroke="var(--b)" stroke-width="2.5" d="${paths[1]}"/><path stroke="var(--a)" stroke-width="1.85" stroke-dasharray="5 3" d="${paths[0]}"/></g>
   <g id="mr-head"><path d="M0 ${top - 2}V${bottom}" stroke="#eef6fe" opacity=".65"/>
   <circle r="4.4" fill="var(--a)"/><circle r="3.6" fill="var(--b)"/></g></svg>`;
    const head = host.querySelector('#mr-head');
    function update(i) {
      head.setAttribute('transform', `translate(${x(i)} 0)`);
      head.querySelectorAll('circle').forEach((c, j) => c.setAttribute('cy', y(series[j][i])));
      const [first, second] = series.map((s) => s[i]);
      const data = V.pairedValues(
        key,
        first,
        second,
        key === 'glucoseLoss' ? 3 : Math.abs(second - first) < 0.16 ? 2 : 1,
      );
      host.setAttribute('aria-valuenow', String(i));
      host.setAttribute(
        'aria-valuetext',
        '+' + i + ' min · A ' + data.before + ' · B ' + data.after + ' ' + V.unit(key),
      );
      return data;
    }
    return { update, minute: L.minute };
  }
  S.MealRidePlot = Object.freeze({ layout, plot });
})(globalThis.HWMStudio);
