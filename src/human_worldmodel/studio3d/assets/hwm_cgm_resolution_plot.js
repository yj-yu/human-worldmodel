/* One sensor clock. No line bridges a missing five-minute interval.
 * Mark only forecasts issued at or before the replay cursor. */
(function (S) {
  'use strict';
  const colors = { obs: '#cce4fb', local: '#5ce5cc', other: '#ffbf7b' };
  const cap = (x, a, b) => Math.max(a, Math.min(b, x));
  const point = (x, y) => x.toFixed(2) + ' ' + y.toFixed(2);
  function limits(values, minimum) {
    if (!values.length) return [70, 130];
    const low = Math.min(...values),
      high = Math.max(...values);
    const span = Math.max(minimum, (high - low) * 1.28);
    return [(low + high - span) / 2, (low + high + span) / 2];
  }
  function trail(points, x, y) {
    let last;
    return points
      .map((p) => {
        if (p.value === null) return '';
        const kind = p.at === last + 5 ? 'L' : 'M';
        last = p.at;
        return kind + point(x(p.at), y(p.value));
      })
      .join('');
  }
  function stub(panel, k, x, y, compact) {
    const a = panel.current;
    if (!a) return '';
    const value = a.values[k];
    const v = x(a.at),
      h = y(value.center);
    const local = k === 'local',
      tone = local ? colors.local : colors.other;
    const size = compact ? 3 : 4;
    const shape = local
      ? `<circle cx="${v}" cy="${h}" r="${size}" fill="${tone}"/>`
      : `<path d="M${v} ${h - 5}l5 5-5 5-5-5Z" fill="#132937" stroke="${tone}" stroke-width="1.7"/>`;
    return `<path d="M${point(x(a.from), y(a.origin))}L${point(v, h)}" fill="none" stroke="${tone}" stroke-width="${local ? 2.2 : 1.7}" stroke-dasharray="${local ? '4 3' : '2 4'}"/>${shape}`;
  }
  function spark(panel) {
    const a = panel.current,
      last = a?.from ?? Math.max(60, panel.inputs.at(-1)?.at ?? 60);
    const points = panel.inputs.filter((p) => p.at >= last - 30 && p.at <= last && p.value !== null);
    const values = points.map((p) => p.value);
    if (a) values.push(a.values.local.center);
    const [lo, hi] = limits(values, 8);
    const x = (at) => 4 + ((at - last + 30) / 45) * 139,
      y = (v) => 34 - (30 * (v - lo)) / (hi - lo);
    return `<path d="M4 19H144" stroke="#83aeb444" stroke-dasharray="3 4"/><path fill="none" d="${trail(points, x, y)}" stroke="${colors.obs}" stroke-width="1.6"/>
    ${points.map((p) => `<circle cx="${x(p.at)}" cy="${y(p.value)}" r="2.2" fill="${colors.obs}"/>`).join('')}
    ${stub(panel, 'local', x, y, true)}`;
  }
  function plot(panel, reference, band) {
    const { inputs, rows, current, age } = panel;
    const available = inputs.filter((p) => p.value !== null);
    const values = available.map((p) => p.value);
    for (const row of rows) {
      const { center, half } = row.values.local;
      values.push(center, row.values[reference].center);
      if (band) values.push(center - half, center + half);
    }
    let [low, high] = limits(values, 20);
    const step = Math.max(5, Math.ceil((high - low) / 20) * 5);
    // Use three or four labeled divisions and keep the scales legible on mobile.
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    const x = (t) => 42 + (t - 30) * 4.35;
    const y = (v) => 153 - ((v - low) * 138) / (high - low);
    const vlines = [30, 45, 60, 75, 90, 105, 120],
      cursor = x(cap(age, 30, 120));
    const levels = Array.from({ length: 1 + Math.round((high - low) / step) }, (_, i) => low + i * step);
    const grid =
      levels
        .map((v) => `<path d="M42 ${y(v)}H433.5"/><text x="36" y="${y(v) + 4}" text-anchor="end">${v}</text>`)
        .join('') +
      vlines
        .map((v) => `<path d="M${x(v)} 15V153"/><text x="${x(v)}" y="174" text-anchor="middle">${v}</text>`)
        .join('');
    const interval = band
      ? rows
          .map(
            ({ at, values: { local: p } }) =>
              `<rect x="${x(at) - 6.5}" width="13" y="${y(p.center + p.half)}" height="${y(p.center - p.half) - y(p.center + p.half)}" rx="5" class="h5-interval"/>`,
          )
          .join('')
      : '';
    const past = rows
      .filter((r) => r !== current)
      .map(
        ({ at, values }) =>
          `<circle cx="${x(at)}" cy="${y(values.local.center)}" r="3.45" fill="#132936" stroke="${colors.local}" stroke-width="1.7"/><path d="M${x(at)} ${y(values[reference].center) - 3.4}l3.4 3.4-3.4 3.4-3.4-3.4Z" fill="${colors.other}"/>`,
      )
      .join('');
    const errors = panel.scored
      .map(
        (r) =>
          `<path d="M${point(x(r.at), y(r.observed))}V${y(r.values.local.center)}" stroke="${colors.local}" stroke-width="1.4" opacity=".7"/>`,
      )
      .join('');
    const dots = available
      .map(
        (p) =>
          `<circle cx="${x(p.at)}" cy="${y(p.value)}" r="${p.at === available.at(-1)?.at ? 4.4 : 2.7}"/>`,
      )
      .join('');
    return `<g class="h5-grid">${grid}</g>
      <rect x="${cursor}" y="15" width="${433.5 - cursor}" height="138" fill="#4a849019"/>
      ${interval}
      <path d="M${cursor} 12V154" stroke="#e3f5fa" opacity=".52" stroke-dasharray="3 4"/>
      <path d="${trail(available, x, y)}" stroke="${colors.obs}" stroke-width="2.1" fill="none"/>
      ${errors}<g opacity=".82">${past}</g>${stub(panel, reference, x, y, false)}
      <g fill="${colors.obs}" class="h5-actual">${dots}</g>${stub(panel, 'local', x, y, false)}`;
  }
  S.CgmResolutionPlot = Object.freeze({ plot, spark });
})(globalThis.HWMStudio);
