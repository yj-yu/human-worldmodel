/* A common mm/s axis. A repeat recording is added as a scoring overlay
 * only. All peak jumps use the same 10 ms grid as the fit. */
(function (S) {
  'use strict';
  const M = S.RenalMRI;
  const colors = {
    model: '#66edda',
    network: '#ffb561',
    mean: '#cadbf1',
    source: '#85afff',
    repeat: '#ffa1ca',
  };
  const dash = { mean: '4 5', network: '9 3', source: '1 4', repeat: '3 3' };
  function render(host, fit, net, repeat, source) {
    const series = { network: net.curves[fit.side], mean: fit.mean };
    if (source) series.source = fit.source;
    if (repeat) series.repeat = M.curve(repeat);
    series.model = fit.predicted;
    const keys = Object.keys(series);
    const data = Object.values(series).flatMap((c) => c.values);
    const w = Math.max(190, host.clientWidth),
      h = Math.max(130, host.clientHeight);
    const a = w < 300 ? 34 : 42,
      b = w - 14,
      top = 14,
      bottom = h - 24;
    const high = Math.max(25, ...data),
      low = Math.min(0, ...data);
    const step = (high - low) / 4,
      power = 10 ** Math.floor(Math.log10(step));
    const dy = power * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((d) => d * power >= step);
    const hi = Math.ceil(high / dy) * dy,
      lo = Math.floor(low / dy) * dy;
    const x = (t) => a + ((t - 50) * (b - a)) / 600,
      y = (v) => bottom - ((v - lo) * (bottom - top)) / (hi - lo);
    const xy = (v, i) => x(M.grid[i]).toFixed(1) + ',' + y(v).toFixed(2);
    let svg = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">`;
    if (net.period < 650) {
      const r = x(net.period);
      svg += `<rect x="${r}" y="${top}" width="${b - r}" height="${bottom - top}" fill="#ffb56118"/><path d="M${r} ${top}V${bottom}" stroke="#ffb561aa" stroke-dasharray="2 3"/><text x="${r - 3}" y="10" text-anchor="end" style="fill:#ffca89">R₂</text>`;
    }
    for (let v = lo; v <= hi + 0.0001; v += dy) {
      svg += `<path d="M${a} ${y(v)}H${b}" stroke="${v ? '#799fba32' : '#7297b287'}"/><text x="${a - 6}" y="${y(v) + 3.4}" text-anchor="end">${v.toFixed(0)}</text>`;
    }
    for (let j = 50; j <= 650; j += w > 348 ? 100 : 200)
      svg += `<path d="M${x(j)} ${top}V${bottom}" stroke="#86a3b544" stroke-dasharray="2 4"/><text x="${x(j)}" y="${bottom + 17}" text-anchor="middle">${j}</text>`;
    for (const k of keys) {
      const c = series[k],
        current = k === 'model',
        color = colors[k];
      const position = c.values.map(xy).join(' ');
      if (current)
        svg += `<polygon points="${a},${y(0)} ${position} ${b},${y(0)}" fill="${color}" opacity=".08"/>`;
      svg += `<polyline points="${position}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-dasharray="${dash[k] || 'none'}" stroke-width="${current ? 2.7 : k === 'mean' ? 1.8 : 2.05}" stroke-linecap="round"/>`;
      if (current || k === 'network') {
        const u = x(c.delay),
          v = y(c.peak);
        svg += `<path d="M${u - 4} ${v}l4 -4 4 4 -4 4Z" fill="${color}" stroke="#091a28"/>`;
      }
    }
    host.innerHTML =
      svg +
      `<g id="rm-cursor"><path d="M0 ${top - 3}V${bottom}" stroke="#cce3ffaf"/>${keys.map((k) => `<circle r="${k === 'model' ? 4.7 : 3.7}" fill="${colors[k]}" stroke="#091a28" stroke-width="1.5"/>`).join('')}</g></svg>`;
    const cursor = host.querySelector('g');
    const dots = [...cursor.querySelectorAll('circle')];
    return {
      at(ms) {
        cursor.setAttribute('transform', `translate(${x(ms).toFixed(2)},0)`);
        keys.forEach((k, i) => dots[i].setAttribute('cy', y(series[k].at(ms).velocity).toFixed(2)));
        host.setAttribute('aria-valuenow', Math.round(ms));
      },
      time(px) {
        const rect = host.getBoundingClientRect();
        return Math.max(
          50,
          Math.min(650, Math.round(50 + (600 * (((px - rect.left) * w) / rect.width - a)) / (b - a))),
        );
      },
    };
  }
  S.RenalMRIGraph = Object.freeze({ render, colors });
})(globalThis.HWMStudio);
