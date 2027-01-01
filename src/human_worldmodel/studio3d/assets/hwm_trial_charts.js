/* Interaction and drawing for synthetic trial profiles. */
(function (S) {
  'use strict';
  const { max, min, ceil, floor, round, abs, log1p } = Math;
  const palette = ['#5ee1c8', '#94baff', '#ffbf77', '#ea9cce', '#b9dd8d'];
  const num = (x, d = 1) =>
    Number(x)
      .toFixed(d)
      .replace(/^-0(?:\.0+)?$/, (s) => s.slice(1))
      .replace('-', '−');
  const signed = (x, d = 2) => (x > 0 && +x.toFixed(d) > 0 ? '+' : '') + num(x, d);
  const id = (n) => 'S' + String(n).padStart(4, '0');
  const digits = (key) => (key === 'deltaA1c' || key === 'a1c' ? 2 : key === 'auc' || key === 'age' ? 0 : 1);
  const value = (row, k) => (row.y[k] !== undefined && k !== 'a1c' ? row.y[k] : row.q[k]);
  const groupIndex = (row, split) =>
    split === 'age'
      ? row.q.age < 45
        ? 0
        : row.q.age < 65
          ? 1
          : 2
      : split === 'sex'
        ? +!row.q.female
        : row.q.group;
  const units = (key, t) =>
    ({
      age: t('세', 'y'),
      bmi: 'kg/m²',
      fpg: 'mg/dL',
      egfr: 'mL/min/1.73m²',
      a1c: '%',
      deltaA1c: t('%p', 'pp'),
      deltaFpg: 'mg/dL',
      auc: 'ng·h/mL',
    })[key];
  function slot(a, b, w) {
    const step = 10 ** floor(Math.log10(max(b - a, 0.1) / w));
    const stride = ([1, 2, 2.5, 5, 10].find((n) => n * step >= (b - a) / w) || 10) * step;
    const lo = floor(a / stride) * stride,
      hi = max(lo + stride, ceil(b / stride) * stride);
    return {
      lo,
      hi,
      values: Array.from({ length: round((hi - lo) / stride) + 1 }, (_, i) => lo + stride * i),
    };
  }
  function displayTick(x) {
    return abs(x) > 9999 ? num(x / 1000, 1) + 'k' : String(+x.toFixed(3)).replace('-', '−');
  }
  function cloud(host, t, onPick, onChoose, signal) {
    const canvas = host.querySelector('canvas'),
      ctx = canvas.getContext('2d'),
      tip = host.querySelector('output');
    let current,
      points = [],
      index = 0;
    function draw() {
      if (!current || !host.clientWidth || !host.clientHeight) return;
      const { rows, split, axis, metric } = current;
      const w = host.clientWidth,
        h = host.clientHeight,
        dpr = min(2, window.devicePixelRatio || 1);
      const X = rows.map((v) => value(v, axis)),
        Y = rows.map((v) => value(v, metric));
      const x0 = min(...X),
        x1 = max(...X),
        dx = x0 === x1 ? max(1, x1 * 0.05) : 0;
      const y0 = min(0, ...Y),
        y1 = max(0, ...Y);
      const xs = slot(x0 - dx, x1 + dx, w < 400 ? 4 : 7),
        ys = slot(y0 === y1 ? -0.1 : y0, y1, 4);
      const left = 47,
        right = w - 17,
        top = 26,
        bottom = h - 30;
      const x = (v) => left + ((right - left) * (v - xs.lo)) / (xs.hi - xs.lo);
      const y = (v) => bottom - ((bottom - top) * (v - ys.lo)) / (ys.hi - ys.lo);
      canvas.width = round(w * dpr);
      canvas.height = round(h * dpr);
      ctx.scale(dpr, dpr);
      ctx.font = '11px system-ui,sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#9db9cd';
      ctx.strokeStyle = '#223d50';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const v of ys.values) {
        ctx.moveTo(left, y(v));
        ctx.lineTo(right, y(v));
        ctx.textAlign = 'right';
        ctx.fillText(displayTick(v), left - 8, y(v));
      }
      for (const v of xs.values) {
        ctx.moveTo(x(v), top);
        ctx.lineTo(x(v), bottom);
        ctx.textAlign = 'center';
        ctx.fillText(displayTick(v), x(v), bottom + 15);
      }
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillText('↑ ' + units(metric, t), 8, 11);
      ctx.textAlign = 'right';
      ctx.fillText(units(axis, t) + ' →', w - 8, 11);
      const radius = rows.length < 200 ? 3.6 : rows.length > 1400 ? 1.9 : 2.75;
      const dot = (a, b, r) => {
        ctx.beginPath();
        ctx.arc(a, b, r, 0, Math.PI * 2);
        ctx.fill();
      };
      points = rows.map((row, i) => ({ a: x(X[i]), b: y(Y[i]), color: palette[groupIndex(row, split)] }));
      ctx.globalAlpha = rows.length > 1500 ? 0.55 : 0.78;
      for (const p of points) {
        ctx.fillStyle = p.color;
        dot(p.a, p.b, radius);
      }
      ctx.globalAlpha = 1;
      const p = points[index];
      if (!p) return;
      ctx.strokeStyle = '#ddfaff8c';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(left, p.b);
      ctx.lineTo(p.a, p.b);
      ctx.lineTo(p.a, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [radius, color] of [
        [7, '#ffffff'],
        [5.5, '#0d1f32'],
        [3.7, p.color],
      ]) {
        ctx.fillStyle = color;
        dot(p.a, p.b, radius);
      }
      canvas.setAttribute('aria-valuemax', rows.length);
      canvas.setAttribute('aria-valuenow', index + 1);
      canvas.setAttribute('aria-valuetext', label(index));
    }
    function label(i) {
      const { rows, metric, axis } = current;
      return (
        id(rows[i].q.id) +
        ' · ' +
        [axis, metric].map((k) => num(value(rows[i], k), digits(k)) + ' ' + units(k, t)).join('  /  ')
      );
    }
    function nearest(e) {
      const rect = canvas.getBoundingClientRect(),
        a = e.clientX - rect.left,
        b = e.clientY - rect.top;
      let best = -1,
        d = Infinity;
      points.forEach((p, i) => {
        const z = (p.a - a) ** 2 + (p.b - b) ** 2;
        if (z < d) {
          d = z;
          best = i;
        }
      });
      return best;
    }
    function hide() {
      tip.hidden = true;
    }
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const i = nearest(e);
        if (i < 0) return;
        tip.hidden = false;
        tip.textContent = label(i);
        tip.style.left = max(3, min(points[i].a + 10, host.clientWidth - tip.offsetWidth - 3)) + 'px';
        tip.style.top = (points[i].b < 50 ? points[i].b + 12 : points[i].b - tip.offsetHeight - 10) + 'px';
      },
      { signal },
    );
    canvas.addEventListener('pointerleave', hide, { signal });
    canvas.addEventListener(
      'click',
      (e) => {
        hide();
        const i = nearest(e);
        if (i >= 0) onPick(i);
      },
      { signal },
    );
    canvas.addEventListener(
      'dblclick',
      (e) => {
        e.preventDefault();
        onChoose();
      },
      { signal },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onChoose();
          return;
        }
        const dest = {
          ArrowRight: index + 1,
          ArrowLeft: index - 1,
          ArrowUp: index + 1,
          ArrowDown: index - 1,
          Home: 0,
          End: points.length - 1,
          PageUp: index + 10,
          PageDown: index - 10,
        };
        if (!Object.hasOwn(dest, e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        onPick(max(0, min(dest[e.key], points.length - 1)));
      },
      { signal },
    );
    const resize = new ResizeObserver(draw);
    resize.observe(host);
    signal.addEventListener('abort', () => resize.disconnect(), { once: true });
    return (data, i) => {
      current = data;
      index = i;
      hide();
      draw();
    };
  }
  function chart(host, lines, domain, at, t, mode) {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (w < 60 || h < 30) return;
    const px = mode === 'plasma',
      L = px ? 4 : 38,
      R = w - 5,
      top = 8,
      base = h - (px ? 6 : 24),
      all = lines.flatMap((v) => v.series.map((x) => x.y));
    const lo = min(...all, 0),
      hi = max(...all, 0);
    const x = (v) => L + ((R - L) * v) / domain,
      y = (v) => base - ((base - top) * (v - lo)) / max(1e-6, hi - lo);
    let s = '';
    if (!px) {
      for (const v of [0, lo / 2, lo]) {
        s += `<path stroke="#253e51" d="M${L} ${y(v)}H${R}"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${num(v, mode === 'deltaA1c' ? 2 : 1)}</text>`;
      }
      for (const week of [0, 12, 24, 36, 52])
        s += `<text x="${x(week)}" y="${base + 17}" text-anchor="${week === 52 ? 'end' : 'middle'}">${week}${t('주', 'w')}</text>`;
    }
    for (const { series, color, dashed } of lines) {
      const d = series.map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(2) + ' ' + y(p.y).toFixed(2)).join('');
      if (px && !dashed) s += `<path d="${d}L${R} ${base}H${L}Z" fill="${color}" opacity=".11"/>`;
      s += `<path stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" d="${d}" ${dashed ? 'stroke-dasharray="4 4"' : ''}/>`;
    }
    s += `<line x1="${x(at.x)}" x2="${x(at.x)}" y1="${top}" y2="${base}" stroke="#c4edf7" stroke-dasharray="3 2"/><circle cx="${x(at.x)}" cy="${y(at.y)}" r="4" fill="#eafffe" stroke="${at.color || '#3cdec7'}" stroke-width="2"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${s}</svg>`;
    const line = host.querySelector('line'),
      point = host.querySelector('circle');
    return (a, b) => {
      const left = x(a);
      line.setAttribute('x1', left);
      line.setAttribute('x2', left);
      point.setAttribute('cx', left);
      point.setAttribute('cy', y(b));
    };
  }
  let sites;
  function overlay(t, q, sample) {
    const E = S.ExposureScene;
    const parts = [['vein', 'gut'], ['kidney']];
    return {
      key: 'trial',
      names: { vein: t('혈장', 'Plasma'), kidney: 'eGFR', gut: t('흡수 전', 'Depot') },
      parts: { body: parts, trunk: parts, abdomen: [['gut'], ['kidney']] },
      points: {},
      label(key) {
        return {
          vein: num(sample.plasma) + ' ng/mL',
          gut: num(sample.depot, 2) + ' mg',
          kidney: num(q.egfr),
        }[key];
      },
      tints(focus, mode) {
        sites ??= E.mapSites(['vein', 'gut', 'kidney'], (p) => {
          const k = E.site(p);
          return ['vein', 'artery', 'portal'].includes(k) ? 'vein' : k;
        });
        const u = min(1, log1p(sample.plasma / 12) / log1p(400 / 12));
        const v = min(1, sample.depot / 25);
        const rgba = new Float32Array([
          0.18 + 0.82 * u,
          0.67 + 0.15 * u,
          0.95 - 0.64 * u,
          focus === 'vein' ? 1 : 0.92,
          0.38 + 0.47 * v,
          0.82,
          0.7 - 0.37 * v,
          focus === 'gut' ? 1 : 0.58,
          0.5,
          0.71,
          0.99,
          focus === 'kidney' ? 1 : 0.82,
        ]);
        const levels =
          mode === 'body'
            ? [0.245, 0.087, 0.23, 0.085, 0.32, 0.28, 0.92, 0.82]
            : mode === 'trunk'
              ? [0.046, 0.023, 0.075, 0.024, 0.135, 0.145, 1, 0.95]
              : [0.062, 0.034, 0.102, 0.035, 0.44, 0.12, 0.88, 0.71];
        return { ...sites, rgba, levels };
      },
    };
  }
  S.TrialCharts = Object.freeze({ overlay, chart, cloud, value, units, num, signed, digits, id, palette });
})(globalThis.HWMStudio);
