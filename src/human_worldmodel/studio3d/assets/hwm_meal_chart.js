/* Each display value is a sample from a simulated ledger or the
 * explicitly selected sensor model. Missing values break the line. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const fields = (t) => ({
    sensor: [t('CGM 변화', 'CGM change'), 'mg/dL', 1],
    glucose: [t('혈당', 'Blood glucose'), 'mg/dL', 1],
    stomach: [t('위 잔량', 'Stomach'), 'g', 1],
    intestine: [t('소장 잔량', 'Small intestine'), 'g', 1],
    consumed: [t('가용 탄수화물 섭취', 'Available carbs eaten'), 'g', 1],
    absorbed: [t('누적 흡수', 'Absorbed'), 'g', 1],
    systemic: [t('혈중 유입', 'Appearance'), 'g/min', 3],
    insulin: [t('인슐린', 'Insulin'), 'µU/mL', 1],
    hr: [t('심박수', 'Heart rate'), 'bpm', 0],
    kidney: [t('요당 생성', 'Glucose excretion'), 'mg/min', 3],
    transit: [t('요관 내 포도당', 'In ureters'), 'mg', 3],
    filled: [t('배뇨 전 부피', 'Pre-void volume'), 'mL', 1],
    volume: [t('방광 잔량', 'Post-void volume'), 'mL', 1],
    bladder: [t('요당 농도', 'Urine glucose'), 'mg/dL', 3],
    released: [t('배출한 포도당', 'Voided glucose'), 'mg', 3],
  });
  function number(v, d = 1, sign = false) {
    if (v == null) return '—';
    const n = Number(v.toFixed(d));
    return ((sign && n > 0 ? '+' : '') + n.toFixed(d)).replace('-', '−');
  }
  const colors = ['#ffba72', '#62f4d4', '#d0b3ff'];
  function series(v, k) {
    const y = v.map((x) => x[k]);
    return [...y, Array.from(y[0], (x, i) => (x === null || y[1][i] === null ? null : y[1][i] - x))];
  }
  function peak(row, start, end) {
    let best = null;
    for (let t = start; t <= end; t++)
      if (row[t] != null && (best === null || Math.abs(row[t]) > Math.abs(row[best]))) best = t;
    return best;
  }
  function create(el, on, l, seek) {
    let data,
      frame,
      active = null;
    const { t, at } = l;
    const ratio = (x, min, max) => Math.max(min, Math.min(max, x));
    function render() {
      if (!data || !el.clientWidth || !el.clientHeight) return;
      const { pair, first, last, idx, values, prior, key } = data;
      const w = el.clientWidth,
        h = el.clientHeight;
      const [, unit, d] = fields(t)[key];
      const main = idx.map((i) => values[i]);
      const all = prior ? main.concat(idx.map((i) => prior[i])) : main;
      const bins = all.flatMap((y) => Array.from(y.slice(first, last + 1))).filter(Number.isFinite);
      const bottom = h - 24,
        top = 20;
      const low = bins.length ? Math.min(...bins) : 0;
      const high = bins.length ? Math.max(...bins) : 0;
      const floor = key === 'sensor' || idx[0] === 2 ? Math.min(0, low) : low;
      const ceiling = key === 'sensor' || idx[0] === 2 ? Math.max(0, high) : high;
      const margin = Math.max(10 ** -d, (ceiling - floor) * 0.1);
      const min = floor - margin,
        max = ceiling + margin;
      const left = d >= 3 ? 54 : 45,
        right = w - 22;
      const x = (m) => left + ((right - left) * (m - first)) / (last - first);
      const y = (v) => top + ((bottom - top) * (max - v)) / (max - min);
      frame = { x, y, left, right, min, max };
      let graph = '';
      const point = (u, v, label, align = 'middle', color = '#a8bfd2') =>
        `<text x="${u}" y="${v}" text-anchor="${align}" font-size="11.5" fill="${color}">${label}</text>`;
      const edge = (x1, y1, x2, y2, color = '#294053', dash = '') =>
        `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${color}" stroke-dasharray="${dash}"/>`;
      const tickCount = h < 134 ? 2 : 3;
      for (let j = 0; j <= tickCount; j++) {
        const v = floor + ((ceiling - floor) * j) / tickCount;
        graph += point(left - 8, y(v) + 4, number(v, d === 0 && ceiling - floor < tickCount ? 1 : d), 'end');
        graph += edge(left, y(v), right, y(v));
        if (ceiling === floor) break;
      }
      if (floor < 0 && ceiling > 0) graph += edge(left, y(0), right, y(0), '#8ba4bb', '4 4');
      const maxTicks = Math.max(2, Math.min(8, Math.floor((right - left) / 65)));
      const step =
        [15, 30, 60, 90, 120, 180, 240, 360, 480, 720].find((s) => (last - first) / s <= maxTicks) || 720;
      const tick = (m) => point(x(m), h - 5, S.WorldView.clock(pair.start + m));
      for (let m = first; m < last; m += step) {
        if (x(last) - x(m) > 49) graph += tick(m);
      }
      graph += tick(last);
      // Marks show where isolated meals were evaluated. They are not
      // observations on these schedules, nor confidence intervals.
      const dots = new Map();
      if (key === 'sensor') {
        const times = data.personal ? [60, 120] : [15, 30, 45, 60, 75, 90, 105, 120];
        for (const [i, { intake }] of pair.lanes.entries()) {
          if (intake.count !== 1 || !intake.meals.length) continue;
          for (const t of times) {
            const m = intake.meals[0].at + t;
            if (m < first || m > last || values[i][m] == null) continue;
            dots.set(m, (dots.get(m) || 0) | (1 << i));
            graph += `<circle data-eval="${i}" cx="${x(m)}" cy="${i * 7 + 4}" r="1.85" stroke="${colors[i]}" fill="#0c1b29"/>`;
          }
        }
        for (const [m, mask] of dots) {
          if (mask !== 3 && idx[0] === 2) continue;
          if (![60, 120].includes(m - pair.lanes[mask === 2 ? 1 : 0].intake.meals[0].at)) continue;
          graph += edge(x(m), top - 4, x(m), bottom, '#39576a', '2 4');
        }
      }
      for (const [side, lane] of pair.lanes.entries()) {
        for (const e of lane.draft.events) {
          const start = Math.max(first, e.at),
            end = Math.min(last, e.at + (e.duration || 1));
          if (start > last || end < first) continue;
          const color = colors[side];
          const y = side * 7 + 2;
          if (e.kind === 'void') graph += `<path d="M${x(e.at) - 4} ${y}h8l-4 6z" fill="${color}"/>`;
          else if (e.kind === 'meal' || e.duration)
            graph += `<rect x="${x(start)}" y="${y}" width="${Math.max(3, x(end) - x(start))}" height="4" rx="2" fill="${color}" opacity="${e.kind === 'meal' ? 1 : 0.38}"/>`;
        }
      }
      if (pair.at > first && pair.at <= last)
        graph += edge(x(pair.at), top - 5, x(pair.at), bottom, '#bba7e5', '3 3');
      function path(row, i, old) {
        let line = '',
          open = false;
        for (let j = first; j <= last; j++) {
          if (row[j] == null) {
            open = false;
            continue;
          }
          line += (open ? 'L' : 'M') + x(j).toFixed(2) + ' ' + y(row[j]).toFixed(2);
          open = true;
        }
        if (line)
          graph += `<path d="${line}" fill="none" stroke="${colors[i]}" stroke-width="${old ? 1.65 : 2.45}" stroke-linecap="round" stroke-linejoin="round" ${old ? 'opacity=".58" stroke-dasharray="5 5"' : ''}/>`;
      }
      if (prior) for (const i of idx) path(prior[i], i, true);
      for (const i of idx) path(values[i], i, false);
      graph += `<g data-marker><line y1="14" y2="${bottom}" stroke="#d8e9f4" opacity=".64" stroke-dasharray="3 3" />${idx.map((i) => `<circle r="4.8" stroke="#08131c" stroke-width="2" fill="${colors[i]}"/>`).join('')}</g>`;
      if (!main.some((row) => Array.from(row.slice(first, last + 1)).some(Number.isFinite)))
        graph += point(
          (left + right) / 2,
          h / 2,
          t('이 구간은 계산 범위 밖입니다', 'Outside the response model'),
          'middle',
          '#ffcf90',
        );
      el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${graph}</svg>`;
      el.setAttribute(
        'aria-label',
        fields(t)[key][0] + ' · ' + unit + ' · ' + at(pair.start, first) + ' – ' + at(pair.start, last),
      );
      mark(data.minute);
    }
    function mark(minute) {
      if (!data) return;
      data.minute = minute;
      if (!frame) return;
      const group = el.querySelector('[data-marker]');
      group.setAttribute('transform', `translate(${frame.x(minute)},0)`);
      for (const [j, circle] of group.querySelectorAll('circle').entries()) {
        const v = data.values[data.idx[j]][minute];
        circle.setAttribute('visibility', v == null ? 'hidden' : 'visible');
        if (v != null) circle.setAttribute('cy', frame.y(v));
      }
    }
    function scrub(event) {
      if (!frame || !data) return;
      const u = event.clientX - el.getBoundingClientRect().left;
      const r = ratio((u - frame.left) / (frame.right - frame.left), 0, 1);
      seek(Math.round(data.first + r * (data.last - data.first)));
    }
    on(el, 'pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      active = e.pointerId;
      el.setPointerCapture(active);
      scrub(e);
    });
    on(el, 'pointermove', (e) => {
      if (active === e.pointerId) scrub(e);
    });
    on(el, 'lostpointercapture', () => {
      active = null;
    });
    const resize = new ResizeObserver(render);
    resize.observe(el);
    return {
      draw(config) {
        data = config;
        render();
      },
      mark,
      dispose() {
        resize.disconnect();
      },
    };
  }
  S.MealChart = Object.freeze({ create, number, fields, series, peak });
})(globalThis);
