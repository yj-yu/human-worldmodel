/* Two registered time axes. Only available bins are connected. The filled
 * area is a marginal prediction interval at each time, never a path test. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const channels = [0, 1],
    units = ['mg/dL', 'bpm'];
  const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
  const nearest = (x) => Math.max(5, Math.min(120, 5 * Math.round(x / 5)));
  const delta = (x) => (Math.abs(x) < 0.05 ? '0.0' : (x < 0 ? '−' : '+') + fmt(Math.abs(x)));
  const names = (t) => [t('센서 포도당', 'Sensor glucose'), t('맥박', 'Pulse')];
  const chart = (t, k) => `
   <section class="ca-trace ca-signal${k}" id="ca-trace${k}" aria-label="${names(t)[k]}">
    <div class="ca-reading">
      <h3>${icon(k ? 'pulse' : 'glucose', 16)}${names(t)[k]}</h3>
      <div class="ca-number"><output id="ca-y${k}" for="ca-offset"></output><span>${units[k]}</span></div>
      <div class="ca-range"><span>90%</span><strong id="ca-range${k}"></strong></div>
      <div class="ca-versus" id="ca-versus${k}"></div>
    </div>
    <div class="ca-plot"><svg id="ca-svg${k}" aria-hidden="true"></svg></div>
    <div class="ca-found" id="ca-found${k}" hidden></div>
   </section>`;
  function markup(t) {
    return `<div class="ca-charts">
     ${channels.map((k) => chart(t, k)).join('')}
     <div class="ca-legend">
       <span>${t('과거', 'History')}</span><span id="ca-solid"></span>
       <span id="ca-key">${t('기존 GRU', 'Original GRU')}</span><span>${t('90% 예측 범위', '90% range')}</span>
       <span id="ca-dots" hidden></span>
     </div>
   </div>`;
  }
  // Null bins break a line. Never join two partial histories across a gap.
  function lines(row, x, y) {
    return row
      .map((v, i) => (v === null ? '' : (i && row[i - 1] !== null ? 'L' : 'M') + x(i) + ' ' + y(v)))
      .join('');
  }
  function bounds(values) {
    const lo = Math.min(...values),
      hi = Math.max(...values);
    const step = hi - lo > 120 ? 20 : hi - lo > 55 ? 10 : 5;
    return [step * Math.floor((lo - 1) / step), step * Math.ceil((hi + 1) / step)];
  }
  function draw(el, k, out, lead, actual, t) {
    const width = Math.max(168, el.clientWidth),
      height = Math.max(101, el.clientHeight);
    const w = width - 18,
      left = 29,
      top = 10,
      h = height - 34;
    const past = out.history.slice(-13).map((p) => p[k]);
    const last = past.at(-1);
    const next = (path) => [last, ...path.map((r) => r[k])];
    const mid = next(out.point),
      low = next(out.lower),
      high = next(out.upper);
    const control = next(out.control ?? out.baseline);
    const reveal = actual?.map((r) => r[k]) || [];
    const [lo, hi] = bounds([...past, ...low, ...high, ...control, ...reveal].filter(Number.isFinite));
    const x = (i) => +(left + ((i + 12) * (w - left)) / 36).toFixed(2);
    const y = (v) => +(top + (h * (hi - v)) / (hi - lo)).toFixed(2);
    const j = lead / 5;
    const px = x(j);
    const point = (xx, yy, r, cls) =>
      '<circle cx="' + xx + '" cy="' + yy + '" r="' + r + '" class="' + cls + '"/>';
    const band = lines(high, x, y) + low.map((_, i) => 'L' + x(24 - i) + ' ' + y(low[24 - i])).join('') + 'Z';
    const time = (i, label) =>
      '<text x="' + x(i) + '" y="' + (height - 5) + '" text-anchor="middle">' + label + '</text>';
    const ticks = (width < 308 ? [-12, 0, 12, 24] : [-12, 0, 6, 12, 18, 24])
      .map((i) => time(i, i > 0 ? '+' + i * 5 : i < 0 ? '−60' : t('현재', 'Now')))
      .join('');
    el.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    el.innerHTML = `<defs><linearGradient id="ca-gradient${k}" x2="0%" y2="100%">
       <stop stop-color="currentColor" stop-opacity=".29"/><stop offset="1" stop-color="currentColor" stop-opacity=".06"/></linearGradient></defs>
       ${[lo, (lo + hi) / 2, hi].map((v) => '<text x="' + (left - 6) + '" text-anchor="end" y="' + (y(v) + 3) + '">' + Math.round(v) + '</text><path class="ca-rule" d="M' + left + ' ' + y(v) + 'H' + w + '"/>').join('')}
       ${ticks}
       <path class="ca-origin" d="M${x(0)} 3V${y(lo) + 4}"/>
       <path d="${band}" fill="url(#ca-gradient${k})"/>
       <path d="${lines(past, (i) => x(i - 12), y)}" class="ca-previous"/>
       ${past.map((v, i) => (v === null ? '' : point(x(i - 12), y(v), 1.55, 'ca-known'))).join('')}
       <path d="${lines(control, x, y)}" class="ca-control"/>
       <path d="${lines(mid, x, y)}" class="ca-middle"/>
       <path class="ca-cursor" d="M${px} 1V${y(lo) + 3}"/>
       <path class="ca-span" d="M${px} ${y(low[j])}V${y(high[j])}m-3 0h6M${px - 3} ${y(low[j])}h6"/>
       ${point(px, y(control[j]), 3, 'ca-other')}
       ${point(px, y(mid[j]), 7, 'ca-halo')}${point(px, y(mid[j]), 3.9, 'ca-dot')}
       ${reveal.map((v, i) => (v === null ? '' : point(x(i + 1), y(v), j === i + 1 ? 3.4 : 2.3, 'ca-observed'))).join('')}`;
  }
  function create(root, l, change) {
    const { t } = l;
    const q = (id) => root.querySelector('#ca-' + id);
    const plots = channels.map((k) => q('svg' + k));
    let state = null;
    const controller = new AbortController();
    const resize = new ResizeObserver(() => {
      if (state) render(...state);
    });
    for (const svg of plots) {
      resize.observe(svg);
      const pick = (e) => {
        const r = svg.getBoundingClientRect(),
          now = 29 + (r.width - 47) / 3;
        const at = nearest(((e.clientX - r.left - now) * 120) / (r.width - 18 - now));
        if (state && at !== state[1]) change(at);
      };
      svg.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button !== 0) return;
          svg.setPointerCapture(e.pointerId);
          pick(e);
        },
        { signal: controller.signal },
      );
      svg.addEventListener(
        'pointermove',
        (e) => {
          if (svg.hasPointerCapture(e.pointerId)) pick(e);
        },
        { signal: controller.signal },
      );
    }
    function render(out, lead, actual, recorded) {
      state = [out, lead, actual, recorded];
      const j = lead / 5 - 1;
      const original = t('기존 GRU', 'Original GRU'),
        day = t('하루 GRU', 'Day GRU');
      const against = out.local
        ? t('학습 전', 'Before')
        : out.control
          ? t('빈 일정', 'Empty plan')
          : out.arm === 'gru'
            ? day
            : original;
      q('solid').textContent = out.local ? t('학습 후', 'After') : out.arm === 'gru' ? original : day;
      q('key').textContent = against;
      const label = recorded ? t('측정값', 'Observed') : t('모의값', 'Simulated');
      q('dots').textContent = label;
      q('dots').hidden = !actual;
      for (const k of channels) {
        const p = out.point[j][k],
          lo = out.lower[j][k],
          hi = out.upper[j][k];
        const other = (out.control ?? out.baseline)[j][k];
        q('y' + k).textContent = fmt(p);
        q('range' + k).textContent = fmt(lo) + ' – ' + fmt(hi);
        q('versus' + k).textContent = against + ' ' + fmt(other) + ' (' + delta(p - other) + ')';
        const note = q('found' + k);
        note.hidden = !actual;
        const v = actual?.[j][k];
        note.textContent = !actual
          ? ''
          : v === null
            ? t('이 시점에 기록 없음', 'No value at this time')
            : label +
              ' ' +
              fmt(v) +
              ' ' +
              units[k] +
              ' · ' +
              t('절대오차 ', 'Absolute error ') +
              fmt(Math.abs(p - v)) +
              ' · ' +
              (v >= lo && v <= hi ? t('범위 안', 'In range') : t('범위 밖', 'Outside range'));
        draw(plots[k], k, out, lead, actual, t);
      }
    }
    return {
      render,
      clear() {
        state = null;
        for (const k of channels) {
          for (const key of ['y', 'range', 'versus', 'found', 'svg']) q(key + k).replaceChildren();
          q('found' + k).hidden = true;
        }
      },
      dispose() {
        controller.abort();
        resize.disconnect();
        state = null;
      },
    };
  }
  S.CalibrationChart = Object.freeze({ create, markup, names, fmt });
})(globalThis.HWMStudio);
