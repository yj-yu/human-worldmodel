/* Draw in screen pixels so that labels stay legible on a phone. The
 * shaded bounds use the same ordinate as both simulated trajectories. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const point = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
  const colors = { sparse: '#ffb566', path: '#65edd4' };
  const amount = (model, i) => model.initialMass + model.total[i];
  function axis(maximum) {
    if (maximum < 1e-8) return 1;
    const e = 10 ** Math.floor(Math.log10(maximum / 4));
    return 4 * e * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * 4 * e >= maximum - 1e-10);
  }
  function tick(x) {
    return x >= 1000 ? +(x / 1000).toFixed(1) + 'k' : String(+x.toPrecision(4));
  }
  function chart(t, r, key, width, showLimits) {
    const g = key === 'glucose',
      phone = width < 520;
    const { n, settings } = r.path;
    const bands = showLimits && r.upper;
    const w = Math.max(240, width);
    const h = g ? (phone ? 151 : 180) : phone ? 107 : 125;
    const top = 12,
      bottom = h - (g ? 7 : 23);
    const left = phone ? 34 : 43,
      right = w - (phone ? 14 : 19);
    const value = (s, i) => (g ? s.g[i] : amount(s, i));
    const models = [r.sparse, r.path, ...(bands ? [r.upper] : [])];
    const high = g
      ? Math.max(300, axis(Math.max(...models.map((s) => Math.max(...s.g)))))
      : axis(Math.max(...models.map((s) => s.collected)));
    const x = (i) => left + ((right - left) * i) / n;
    const y = (v) => bottom - ((bottom - top) * v) / high;
    const under = [],
      over = [];
    const count = Math.min(n, phone ? 4 : 6);
    const ticks = [...new Set(Array.from({ length: count + 1 }, (_, i) => Math.round((n * i) / count)))];
    for (const i of ticks) {
      under.push(`<path d="M${x(i)} ${top}V${bottom}" stroke="#223e52"/>`);
      if (!g) under.push(`<text x="${x(i)}" y="${h - 6}" text-anchor="middle">${i}</text>`);
    }
    const steps = g ? 4 : 2;
    for (let j = 0; j <= steps; j++) {
      const v = (j * high) / steps;
      under.push(`<path d="M${left} ${y(v)}H${right}" stroke="${j ? '#294357' : '#49667b'}" />
        <text x="${left - 7}" y="${y(v) + 3.5}" text-anchor="end">${tick(v)}</text>`);
    }
    const line = (k) => Array.from(r[k].g, (_, i) => point(x(i), y(value(r[k], i))));
    if (bands)
      under.push(
        `<polygon data-ucx-band="${key}" points="${line('lower').concat(line('upper').reverse()).join(' ')}" fill="#5195e3" fill-opacity=".19" stroke="#5688b5" stroke-width=".8"/>`,
      );
    if (g) {
      const threshold = y(settings.threshold);
      const label = t('역치 ', 'Threshold ') + Number(settings.threshold.toFixed(1));
      under.push(`<path d="M${left} ${threshold}H${right}" stroke="#d9acc6" stroke-dasharray="3 4" opacity=".87"/>
        <text x="${right - 5}" y="${threshold - 6}" text-anchor="end" stroke="#0a1d2e" stroke-width="3" paint-order="stroke" fill="#e9b8d3">${label}</text>`);
    }
    for (const k of ['path', 'sparse'])
      under.push(
        `<polyline data-ucx-line="${k}" fill="none" stroke="${colors[k]}" stroke-width="${k === 'path' ? 3.4 : 2.4}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${k === 'path' ? 'none' : '6 5'}" points="${line(k).join(' ')}"/>`,
      );
    if (g) {
      // Dense readings still need a visible mark at each time.
      if (r.indices.length > 60)
        over.push(
          `<path d="${r.indices.map((i) => 'M' + point(x(i), y(r.path.g[i])) + 'h.02').join('')}" fill="none" stroke="#f4fbff" stroke-linecap="round" stroke-width="2.4"/>`,
        );
      const ids = r.indices.length > 60 ? [0, n] : r.indices;
      for (const i of ids)
        over.push(
          `<circle cx="${x(i)}" cy="${y(r.path.g[i])}" r="4.2" fill="#10222e" stroke="#f5faff" stroke-width="2"/>`,
        );
      if (r.input.source !== 'body')
        for (const [i, v] of r.input.points) {
          over.push(
            `<circle class="ucx-handle" data-ucx-handle="${i}" cx="${x(i)}" cy="${y(v)}" r="11" fill="transparent"/>`,
          );
          if (!r.indices.includes(i))
            under.push(
              `<path d="M${x(i)} ${y(v) - 6}l6 6-6 6-6-6Z" stroke="#0a2027" stroke-width="1.6" fill="${colors.path}"/>`,
            );
        }
    } else {
      for (const [i] of r.input.voids || [])
        over.push(
          `<path d="M${x(i)} ${top}v${bottom - top}" stroke="#d9acc6" stroke-dasharray="2 3"/><path d="M${x(i) - 4} ${bottom + 1}h8l-4 -6Z" fill="#e9b8d3"/>`,
        );
    }
    const label = g
      ? t('가정한 혈당과 관측점을 연결한 혈당, mg/dL', 'Assumed and interpolated plasma glucose in mg/dL')
      : t('초기량과 새로 방광에 도달한 포도당의 합, mg', 'Initial and newly delivered urinary glucose, mg');
    const marks = ['path', 'sparse']
      .map(
        (k) =>
          `<circle data-ucx-dot="${k}" r="${k === 'path' ? 5 : 3.5}" fill="${colors[k]}" stroke="#0c1a28" stroke-width="1.5"/>`,
      )
      .join('');
    const svg = `<svg class="ucx-chart" role="img" aria-label="${label}" viewBox="0 0 ${w} ${h}" data-ucx-chart="${key}">
      ${under.join('')}<g class="ucx-cursor" pointer-events="none"><path d="M0 ${top}V${bottom}" stroke="#effbff" stroke-dasharray="2 3"/>${marks}</g>${over.join('')}</svg>`;
    const time = (px) => Math.round(Math.max(0, Math.min(1, (px - left) / (right - left))) * n);
    const glucose = (py) => Math.max(40, Math.min(300, Math.round((high * (bottom - py)) / (bottom - top))));
    function cursor(container, i) {
      const marker = container.querySelector('.ucx-cursor');
      marker.setAttribute('transform', 'translate(' + x(i) + ',0)');
      for (const dot of marker.querySelectorAll('[data-ucx-dot]')) {
        const k = dot.dataset.ucxDot;
        dot.setAttribute('cy', y(value(r[k], i)));
      }
    }
    return { svg, time, glucose, cursor, w, h };
  }

  // Keep a fixed scale over the manual flow slider's entire range.
  // Fluid hue never encodes a test result.
  function cylinder(ml, capacity) {
    const cap = 100 * Math.max(1, Math.ceil(Math.max(ml - 1e-8, capacity) / 100)),
      top = 82 - (68 * ml) / cap;
    const ticks = Array.from({ length: 17 }, (_, j) => {
      const y = 82 - (68 * j) / 16;
      return `<path d="M35 ${y}h-${j % 4 ? 4 : 9}" stroke="#eaf8ff" opacity="${j % 4 ? 0.5 : 0.95}" stroke-width="1"/>`;
    }).join('');
    return `<svg viewBox="0 -12 62 114" aria-hidden="true" class="ucx-cylinder" data-ucx-cap="${cap}"><defs>
      <linearGradient id="ucx-glass"><stop stop-color="#99e0fa" stop-opacity=".65"/><stop offset=".18" stop-color="#a4dffa" stop-opacity=".19"/><stop offset=".5" stop-color="#77c5f4" stop-opacity=".04"/><stop offset=".83" stop-color="#9ee6ff" stop-opacity=".22"/><stop offset="1" stop-color="#9ee6ff" stop-opacity=".6"/></linearGradient>
      <linearGradient id="ucx-liquid"><stop stop-color="#b06c35"/><stop offset=".22" stop-color="#edbd6b"/><stop offset=".55" stop-color="#e0a653"/><stop offset=".95" stop-color="#ab6323"/></linearGradient>
      </defs>
      <text x="31" y="0" text-anchor="middle" font-size="12" fill="#acc8d8">${cap} mL</text>
      <ellipse cx="30" cy="96" rx="24" ry="4" fill="#020815" opacity=".7"/>
      <path d="M22 83V90L9 93v2q22 5 43 0v-2l-14-3v-7Z" fill="url(#ucx-glass)" stroke="#78a9c3" stroke-width=".7"/>
      <path d="M14 8V82Q14 88 30 88T46 82V8" fill="#122937" stroke="#92bed4"/>
      <path d="M16 ${top}V81Q16 86 30 86T44 81V${top}" fill="url(#ucx-liquid)"/>
      <ellipse cx="30" cy="${top}" rx="14" ry="2.8" fill="#ffdc88" stroke="#fff5bc" stroke-width=".65"/>
      <path d="M14 8V82Q14 88 30 88T46 82V8Z" fill="url(#ucx-glass)"/>
      <path d="M18 10V80M43 11V81" stroke="#defaff" opacity=".6"/>
      ${ticks}<ellipse cx="30" cy="8" rx="17" ry="3" stroke="#b8eeff" fill="#243d4f"/>
      <ellipse cx="30" cy="8" rx="14.5" ry="1.6" fill="#081724"/>
    </svg>`;
  }
  S.CollectionCharts = Object.freeze({ chart, cylinder, amount });
})(globalThis);
