/* Predicted sensors in five-minute bins. This graph has its own time
 * origin. No points are interpolated over missing data or held-out doses. */
(function (S) {
  'use strict';
  const F = S.MealFork;
  const tone = ['#ffba72', '#62f4d4'],
    muted = '#a5bdcf';
  const fmt = S.MealChart.number;
  function create(host, on, l, seek) {
    const { t, at } = l;
    let current,
      handle = 0,
      locate;
    const render = () => {
      if (!current || !host.clientWidth || !host.clientHeight) return;
      const { row, model, channel: k, reference, origin, mode } = current;
      const w = host.clientWidth,
        h = host.clientHeight,
        compact = w < 440;
      const horizon = F.horizon,
        lo = -(horizon - 1);
      const history = row.prefix.series.map((p) => p[k]);
      const compare = current.comparison;
      const observed = F.readings(row.prefix, model).map((pair) => pair[k]);
      const restricted = observed.some((v, i) => v === null && history[i] !== null);
      const forecast = (m) =>
        row.plans.map((p) => Array.from({ length: horizon }, (_, i) => F.value(p, m, i + 1, k)));
      const values = forecast(model),
        prior = reference ? forecast(compare) : [];
      const all = [...history, ...values.flat(), ...prior.flat()].filter(Number.isFinite);
      const bottom = h - 25,
        top = 29,
        left = 42,
        right = w - 21;
      const spread = Math.max(10, Math.max(...all) - Math.min(...all)),
        center = (Math.max(...all) + Math.min(...all)) / 2;
      const min = center - spread * 0.62,
        max = center + spread * 0.62;
      const zero = left + 0.34 * (right - left);
      const x = (i) => (i < 0 ? zero + (i / -lo) * (zero - left) : zero + (i / horizon) * (right - zero));
      const y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
      locate = (px) => Math.max(1, Math.min(horizon, Math.round((horizon * (px - zero)) / (right - zero))));
      const svg = [
        `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
   <rect width="${zero}" height="${h}" fill="#253b4d" opacity=".33"/>`,
      ];
      const line = (x, y, a, b, c, extra = '') =>
        svg.push(`<path d="M${x} ${y}L${a} ${b}" fill="none" stroke="${c}" ${extra}/>`);
      const text = (x, y, v, c = muted, anchor = 'middle') =>
        svg.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${c}" font-size="11.5">${v}</text>`);
      for (let i = 0; i <= 3; i++) {
        const v = min + ((max - min) * i) / 3;
        line(left, y(v), right, y(v), '#263f54');
        text(left - 7, y(v) + 4, fmt(v, 1), muted, 'end');
      }
      line(zero, 18, zero, bottom, '#7696ae', 'stroke-dasharray="3 4"');
      text(
        11,
        16,
        (row.prefix.source === 'manual' ? t('가상', 'Manual') : row.prefix.external ? 'CSV' : t('모의', 'Sim.')) +
          ' · ' +
          observed.filter(Number.isFinite).length +
          '/' +
          history.length,
        '#c0d4e5',
        'start',
      );
      const ticks = compact ? [lo, 0, 12, 24] : [lo, -12, 0, 6, 12, 18, 24];
      for (const i of ticks) {
        text(
          x(i),
          h - 7,
          i === 0 ? at(origin, 0) : i < 0 ? '−' + -i * 5 : '+' + i * 5,
          i === 0 ? '#edf9ff' : muted,
        );
      }
      function trace(v, start, c, width, dash = '') {
        let d = '',
          open = false;
        for (let i = 0; i < v.length; i++) {
          if (v[i] == null) {
            open = false;
            continue;
          }
          d += (open ? 'L' : 'M') + x(i + start).toFixed(2) + ' ' + y(v[i]).toFixed(2);
          open = true;
        }
        if (d)
          svg.push(
            `<path d="${d}" fill="none" stroke="${c}" stroke-linecap="round" stroke-width="${width}" ${dash}/>`,
          );
      }
      trace(history, lo, restricted ? '#537085' : '#b5d1e6', restricted ? 1.3 : 1.95);
      history.forEach((v, i) => {
        if (v === null) return;
        const used = observed[i] !== null;
        const radius = i === history.length - 1 ? 3.4 : used && restricted ? 2.75 : 1.65;
        svg.push(
          `<circle data-used="${used}" cx="${x(i + lo)}" cy="${y(v)}" r="${radius}" fill="${used ? '#d6edff' : '#1b303e'}" stroke="${used ? '#d6edff' : '#67869b'}" stroke-width=".8"/>`,
        );
      });
      for (const [j, plan] of row.plans.entries()) {
        if (!plan.log || mode === 'H' || mode === 'A') continue;
        plan.log.future.forEach((b, i) => {
          if (b.meal)
            svg.push(
              `<rect x="${x(i)}" y="${6 + 7 * j}" width="${Math.max(4, x(i + 1) - x(i) - 1)}" height="4.5" rx="2" fill="${tone[j]}"/>`,
            );
        });
      }
      prior.forEach((v, j) =>
        trace([history.at(-1), ...v], 0, tone[j], 1.6, 'stroke-dasharray="3 5" opacity=".68"'),
      );
      const same = values[0].every((v, i) => v === values[1][i]);
      values.forEach((v, j) => {
        trace([history.at(-1), ...v], 0, tone[j], 2.45, j && same ? 'stroke-dasharray="6 7"' : '');
        const stop = v.findIndex((a) => a === null);
        if (stop > 0)
          svg.push(`<rect x="${x(stop) - 3}" y="${y(v[stop - 1]) - 3}" width="6" height="6" fill="${tone[j]}"/>`);
      });
      if (!values.flat().some(Number.isFinite)) {
        text((zero + right) / 2, (bottom + top) / 2, t('예측 범위 밖', 'Forecast withheld'), '#ffcf8a');
      }
      const i = current.tick;
      line(x(i), 17, x(i), bottom, '#e9f3fe', 'opacity=".7" stroke-dasharray="2 3"');
      values.forEach((v, j) => {
        const value = v[i - 1];
        if (value != null)
          svg.push(
            `<circle cx="${x(i)}" cy="${y(value)}" r="${j ? 4.4 : 5}" fill="${tone[j]}" stroke="#071a26" stroke-width="2"/>`,
          );
      });
      host.innerHTML = svg.join('') + '</svg>';
    };
    function schedule() {
      if (!handle)
        handle = requestAnimationFrame(() => {
          handle = 0;
          render();
        });
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    let drag = null;
    const select = (e) => {
      if (current && locate) seek(locate(e.clientX - host.getBoundingClientRect().left));
    };
    on(host, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = e.pointerId;
      host.setPointerCapture(drag);
      select(e);
    });
    on(host, 'pointermove', (e) => {
      if (e.pointerId === drag) select(e);
    });
    on(host, 'lostpointercapture', () => {
      drag = null;
    });
    return {
      draw(data, label) {
        current = data;
        host.setAttribute('aria-label', label);
        schedule();
      },
      clear() {
        current = null;
        host.replaceChildren();
      },
      dispose() {
        current = null;
        cancelAnimationFrame(handle);
        resize.disconnect();
      },
    };
  }
  S.MealForkChart = Object.freeze({ create });
})(globalThis.HWMStudio);
