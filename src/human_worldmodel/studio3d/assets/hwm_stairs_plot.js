/* A shared time axis for the fitted pose and the published group
 * reference. The day plot retains the native one-minute chemistry. */
(function (S) {
  'use strict';
  const C = S.StairsRun;
  const amber = '#ffd896',
    mint = '#6ce8d6',
    blue = '#8ecbfa',
    white = '#e1e8f5',
    grid = '#2d4255';
  const pos = (x) => Number(x.toFixed(2));
  const num = (v, n = 1) => v.toFixed(n).replace('-', '−');
  const signed = (v, n = 1) => (v >= 0.5 * 10 ** -n ? '+' : '') + num(v, n);
  function clock(seconds, decimal = false) {
    const cs = Math.round(seconds * (decimal ? 100 : 1));
    const s = decimal ? Math.floor(cs / 100) : cs;
    return (
      Math.floor(s / 60) +
      ':' +
      String(s % 60).padStart(2, '0') +
      (decimal ? '.' + String(cs % 100).padStart(2, '0') : '')
    );
  }
  function line(x1, y1, x2, y2, ink = grid, style = '') {
    return `<line x1="${pos(x1)}" y1="${pos(y1)}" x2="${pos(x2)}" y2="${pos(y2)}" stroke="${ink}" ${style}/>`;
  }
  function label(x, y, s, anchor = 'start', color = '#abc1d5') {
    return `<text fill="${color}" x="${pos(x)}" y="${pos(y)}" text-anchor="${anchor}">${s}</text>`;
  }
  function curve(points, ink, dash = false) {
    return `<path d="M${points.map(([x, y]) => pos(x) + ' ' + pos(y)).join('L')}" fill="none" stroke="${ink}" stroke-width="${dash ? 1.5 : 2.1}" stroke-linejoin="round" stroke-linecap="round" ${dash ? 'stroke-dasharray="4 4"' : ''}/>`;
  }
  function sheet(el, h, left, right, domain, fn) {
    const w = Math.max(230, Math.floor(el.clientWidth));
    el.setAttribute('viewBox', `0 0 ${w} ${h}`);
    el.style.height = h + 'px';
    const [a, b] = domain;
    const end = w - right,
      span = end - left;
    const x = (i) => left + (span * (i - a)) / (b - a);
    const [marks, colors, y] = fn(left, end, x, w);
    el.innerHTML =
      marks +
      `<g class="st-hair">${line(0, 4, 0, h - 19, '#e8f5ff', 'stroke-opacity=".65"')}
 ${colors.map((c) => `<circle stroke="#081722" r="4" fill="${c}"/>`).join('')}</g>`;
    const pin = el.querySelector('.st-hair');
    const dots = [...pin.querySelectorAll('circle')];
    return {
      position(px) {
        const r = el.getBoundingClientRect();
        return a + (b - a) * Math.max(0, Math.min(1, (((px - r.left) * w) / r.width - left) / span));
      },
      set(v, ...values) {
        pin.setAttribute('transform', 'translate(' + pos(x(v)) + ' 0)');
        dots.forEach((d, i) => d.setAttribute('cy', pos(y(values[i]))));
      },
    };
  }
  function knees(el, t, win, ref = true) {
    const data = C.trajectory(win),
      len = win.length;
    const h = 171;
    return sheet(el, h, 36, 14, [0, len], (left, right, x, w) => {
      const y = (v) => 118 - 0.832 * v;
      let out = '';
      for (const angle of [0, 30, 60, 90, 120]) {
        out += line(left, y(angle), right, y(angle)) + label(left - 7, y(angle) + 4, angle + '°', 'end');
      }
      const ticks = win.g.loop ? [0, len / 2, len] : win.g.ends.map((s) => s / win.rate);
      for (let j = 0; j < ticks.length; j++) {
        const u = ticks[j];
        out += line(x(u), 9, x(u), 148, grid, 'stroke-dasharray="2 3"');
        if (!j || j === ticks.length - 1 || w > 325 || j % 2 === 0)
          out += label(
            x(u),
            165,
            j === 0 ? '0' : num(u, 2) + (j === ticks.length - 1 ? ' s' : ''),
            j === 0 ? 'start' : j === ticks.length - 1 ? 'end' : 'middle',
          );
      }
      for (const [i, color] of [
        [1, mint],
        [0, amber],
      ]) {
        const base = 130 + 12 * i;
        out += label(left - 7, base + 3, i ? t('좌', 'L') : t('우', 'R'), 'end', color);
        out += line(left, base, right, base, grid, 'stroke-width="5"');
        let start = null;
        for (let j = 0; j <= data.length; j++) {
          if (j < data.length && data[j].legs[i].stance) start ??= data[j].sec;
          else if (start !== null) {
            out += line(
              x(start),
              base,
              x(j < data.length ? data[j].sec : len),
              base,
              color,
              'stroke-width="5"',
            );
            start = null;
          }
        }
        out += curve(
          data.map((r) => [x(r.sec), y(r.legs[i].flex)]),
          color,
        );
      }
      if (ref)
        out += curve(
          data.map((r) => [x(r.sec), y(r.legs[0].reference[1])]),
          white,
          true,
        );
      return [out, [amber, mint], y];
    });
  }
  function response(el, t, pair, k) {
    const rows = C.series(pair, k);
    const h = 150,
      a = rows[0].at,
      b = rows.at(-1).at;
    const all = rows.flatMap((r) => [r.with, r.without]);
    let lo = Math.min(...all),
      hi = Math.max(...all);
    const gap = Math.max(k === 'insulin' || k === 'flow' ? 0.2 : 1, 0.11 * (hi - lo));
    hi += gap;
    lo = Math.max(0, lo - gap);
    return sheet(el, h, 46, 14, [a, b], (left, right, x, w) => {
      const y = (v) => 122 - (107 * (v - lo)) / (hi - lo);
      let out = `<rect x="${x(pair.e.at)}" y="9" width="${x(pair.end) - x(pair.e.at)}" height="113" fill="#31897e" opacity=".24"/>`;
      for (let i = 0; i <= 3; i++) {
        const v = lo + (i / 3) * (hi - lo);
        out +=
          line(left, y(v), right, y(v)) +
          label(left - 7, y(v) + 4, num(v, hi - lo < 2 ? 2 : hi < 80 ? 1 : 0), 'end');
      }
      for (let i = 0; i <= 3; i++) {
        const at = Math.round(a + ((b - a) * i) / 3);
        out += label(
          x(at),
          143,
          signed(at - pair.e.at, 0) + (i === 3 ? t('분', ' min') : ''),
          i === 0 ? 'start' : i === 3 ? 'end' : 'middle',
        );
      }
      out += curve(
        rows.map((r) => [x(r.at), y(r.without)]),
        blue,
        true,
      );
      out += curve(
        rows.map((r) => [x(r.at), y(r.with)]),
        mint,
      );
      return [out, [mint, blue], y];
    });
  }
  function trial(el, t, k, delta, duration) {
    const rows = C.doses.map((d) => C.readout(d, k, delta));
    const low = k === 'glucose' ? -20 : -8,
      high = delta ? 1 : k === 'glucose' ? 50 : 50;
    const w = Math.max(218, Math.floor(el.clientWidth)),
      h = 160;
    el.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const start = 48,
      end = w - 16;
    const x = (v) => start + ((end - start) * (v - low)) / (high - low);
    let out = '';
    const labels = delta ? [low, low / 2, 0] : [low, 0, 25, 50];
    for (const v of labels) {
      out += line(x(v), 3, x(v), 136, v === 0 ? '#92adc7' : grid) + label(x(v), 154, signed(v, 0), 'middle');
    }
    rows.forEach(({ duration: d, forecast: f, observed: o }, i) => {
      const y = 18 + i * 33;
      if (d === duration)
        out += `<rect x="1" y="${y - 15}" width="${w - 2}" height="30" rx="6" fill="#6cc9f7" opacity=".11"/>`;
      out += label(
        6,
        y + 4,
        d ? d + t('분', ' m') : t('앉기', 'Sit'),
        'start',
        d === duration ? white : blue,
      );
      out += line(x(o), y, x(f), y, '#7390a6', 'stroke-width="2"');
      out += `<circle cx="${x(o)}" cy="${y}" r="5" fill="${amber}" stroke="#0a1422"/><path d="M${x(f)} ${y - 6}l6 6 -6 6 -6 -6Z" fill="${mint}" stroke="#082227"/>`;
    });
    el.innerHTML = out;
  }
  S.StairsPlot = Object.freeze({ num, signed, clock, knees, response, trial });
})(globalThis.HWMStudio);
