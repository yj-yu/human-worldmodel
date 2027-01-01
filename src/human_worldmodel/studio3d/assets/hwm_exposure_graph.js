/* Shared SVG axes. The cursor follows actual sampling times on sparse
 * study curves, and the one-minute grid in the flow experiment. */
(function (S) {
  'use strict';
  const { max, min, round, floor, abs } = Math;
  const palette = ['#68eddd', '#ffc071', '#91bafa', '#e6a7fd', '#f18f9a'];
  const number = (x, d = 1) => (abs(x) >= 1e5 ? x.toExponential(2) : x.toFixed(d));
  const compact = (x) => number(x, x >= 1000 ? 0 : x >= 10 ? 1 : x >= 1 ? 2 : 3);
  function limit(values) {
    const bound = max(...values, 1e-4);
    const n = 10 ** floor(Math.log10(bound));
    return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * n >= bound) || 10) * n;
  }
  function closest(xs, t) {
    let a = 0,
      b = xs.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (xs[m] > t) b = m;
      else a = m;
    }
    return abs(xs[a] - t) <= abs(xs[b] - t) ? a : b;
  }
  function graph(node, signal, seek) {
    const on = (k, fn) => node.addEventListener(k, fn, { signal });
    let source,
      index = 0,
      drag = null,
      project;
    const set = (x) => Number(x).toFixed(2);
    const x0 = 46,
      xPad = 16,
      y0 = 14,
      bottom = 26;
    function redraw() {
      if (!source || node.clientWidth < 2 || node.clientHeight < 2) return;
      const { hours, lines, band, marks, origin, ref } = source;
      const w = max(256, node.clientWidth),
        h = max(130, node.clientHeight);
      const width = w - x0 - xPad,
        height = h - y0 - bottom;
      const axis = source.axis,
        start = axis ? hours[0] : 0,
        end = axis ? hours.at(-1) : max(24, hours.at(-1));
      const vals = lines.flatMap((l) => l.y).filter(Number.isFinite);
      if (band) vals.push(...band.high.filter(Number.isFinite));
      if (marks) vals.push(...marks.map((p) => p.y));
      if (ref != null) vals.push(ref);
      let low = 0,
        high = limit(vals);
      if (source.tight && vals.length) {
        if (band) vals.push(...band.low.filter(Number.isFinite));
        // Leave space for markers at both limits, including negative differences.
        const a = min(...vals),
          b = max(...vals);
        const step = limit([max(2, (b - a) / 3.2)]);
        low = Math.floor(((a + b) / 2 - 2 * step) * 2) / 2;
        high = low + 4 * step;
      }
      if (source.ratios && vals.length) {
        // Ratios close to 1 need room for both a baseline and nearby markers.
        const step = limit([max(0.05, (max(...vals) - min(...vals)) / 3.4)]);
        low = max(0, Math.floor((min(...vals) - step * 0.06) / step) * step);
        high = low + 4 * step;
        if (high < max(...vals) + 0.01) high += step;
      }
      // A labeled, optional log(1 + h) axis keeps time zero and the long
      // renal tail in view. The inverse is also used for pointer input.
      const early = source.early === true,
        scaledEnd = early ? Math.log1p(end) : end - start;
      const timeAt = (fraction) => (early ? Math.expm1(fraction * scaledEnd) : start + fraction * scaledEnd);
      const x = (t) => x0 + (width * (early ? Math.log1p(t) : t - start)) / scaledEnd,
        y = (v) => y0 + height * (1 - (v - low) / (high - low));
      const tickFormat = (v) =>
        v === 0
          ? '0'
          : v >= 10
            ? String(+v.toFixed(1))
            : abs(v) < 0.01
              ? v.toExponential(0)
              : String(+v.toFixed(3));
      const parts = [];
      for (let i = 0; i <= 4; i++) {
        const v = low + ((high - low) * i) / 4,
          b = set(y(v));
        parts.push(
          `<path class="xp-rule" d="M${x0} ${b}h${width}"/><text text-anchor="end" x="${x0 - 7}" y="${Number(b) + 4}">${tickFormat(v)}</text>`,
        );
      }
      const steps =
        end === 47 || end === 48
          ? early
            ? w < 410
              ? [0, 1, 4, 12, 24, end]
              : [0, 0.5, 1, 2, 4, 8, 12, 24, end]
            : w < 410
              ? [0, 12, 24, 36, end]
              : [0, 6, 12, 18, 24, 30, 36, 42, end]
          : early
            ? end === 96
              ? w < 421
                ? [0, 1, 3, 8, 24, 96]
                : [0, 0.5, 1, 2, 4, 8, 12, 24, 48, 96]
              : w < 421
                ? [0, 1, 2, 4, 8, 12, 24]
                : [0, 0.5, 1, 2, 4, 6, 8, 12, 18, 24]
            : end === 96
              ? w < 421
                ? [0, 24, 48, 72, 96]
                : [0, 12, 24, 36, 48, 60, 72, 84, 96]
              : end === 72
                ? [0, 12, 24, 36, 48, 60, 72]
                : w < 421
                  ? [0, 4, 8, 12, 18, 24]
                  : [0, 2, 4, 8, 12, 16, 20, 24];
      for (const a of axis ? (w < 460 ? axis.small : axis.ticks) : steps) {
        const b = set(x(a));
        parts.push(
          `<text text-anchor="middle" x="${b}" y="${h - 6}">${a}${a === end ? (axis ? axis.suffix : 'h') : ''}</text>`,
        );
      }
      if (origin != null && origin > 0) {
        parts.push(
          `<rect x="${x0}" y="${y0}" width="${x(origin) - x0}" height="${height}" fill="#9abaff" opacity=".08"/><path stroke="#9abaff" opacity=".57" d="M${x(origin)},${y0}v${height}"/>`,
        );
      }
      if (ref != null)
        parts.push(
          `<path stroke="#e4f2ff" stroke-dasharray="4 4" opacity=".73" d="M${x0},${y(ref)}h${width}"/>`,
        );
      // Decimate dense lines only for display. Keep both extrema and
      // endpoints of every pixel bucket, in order.
      function keyPoints(series) {
        const step = Math.ceil(hours.length / (1.5 * width));
        if (step <= 1) return hours.map((_, i) => i);
        const list = [0];
        for (let i = 1; i < hours.length - 1; i += step) {
          let lo = i,
            hi = i;
          for (let j = i + 1; j < min(hours.length - 1, i + step); j++) {
            if (series[j] < series[lo]) lo = j;
            if (series[j] > series[hi]) hi = j;
          }
          list.push(min(lo, hi));
          if (lo !== hi) list.push(max(lo, hi));
        }
        list.push(hours.length - 1);
        return list;
      }
      if (source.residuals)
        for (const p of marks || []) {
          const residual = lines[0].y[closest(hours, p.t)];
          if (!Number.isFinite(residual) || p.known) continue;
          parts.push(
            `<path d="M${x(p.t)},${y(p.y)}V${y(residual)}" stroke="${palette[1]}" opacity=".76" stroke-dasharray="2 2"/>`,
          );
        }
      const path = (v, indices) => indices.map((i) => set(x(hours[i])) + ',' + set(y(v[i]))).join(' ');
      if (source.previous) {
        const ids = hours.map((_, i) => i);
        const back = ids.slice().reverse();
        const old = source.previous;
        const zero = hours.map(() => 0);
        for (const [top, base, fill] of [
          [old, zero, palette[3]],
          [lines[0].y, old, palette[0]],
        ]) {
          parts.push(
            `<polygon points="${path(top, ids)} ${path(base, back)}" fill="${fill}" opacity="${top === old ? 0.52 : 0.16}"/>`,
          );
        }
      }
      if (band) {
        const ids = hours.map((_, i) => i).filter((i) => hours[i] >= origin && Number.isFinite(band.low[i]));
        parts.push(
          `<polygon fill="${palette[0]}" opacity=".14" points="${path(band.high, ids)} ${path(band.low, ids.reverse())}"/>`,
        );
      }
      for (const l of [...lines].reverse()) {
        const ids = (l.discrete ? hours.map((_, i) => i) : keyPoints(l.y)).filter((i) =>
          Number.isFinite(l.y[i]),
        );
        if (ids.length && !l.discrete)
          parts.push(
            `<polyline points="${path(l.y, ids)}" fill="none" stroke="${palette[l.c]}" stroke-linejoin="round" stroke-width="${l.c === 0 ? 2.5 : 1.85}" ${l.dash ? 'stroke-dasharray="4 4"' : ''}/>`,
          );
        if (l.points || l.discrete)
          for (const i of ids)
            parts.push(
              `<circle cx="${x(hours[i])}" cy="${y(l.y[i])}" r="3.1" fill="${palette[l.c]}" stroke="#0e2031"/>`,
            );
      }
      for (const p of marks || []) {
        const a = set(x(p.t)),
          b = set(y(p.y));
        parts.push(
          p.known
            ? `<path d="M${a},${b}l-4,0 4,-4 4,4 -4,4 -4,-4Z" fill="${palette[p.color] || palette[2]}"/>`
            : `<circle cx="${a}" cy="${b}" r="${p.open ? 4.9 : 3.65}" fill="${p.open ? 'none' : '#112638'}" stroke="${palette[p.color] || '#ffbf6b'}" stroke-width="1.9"/>`,
        );
      }
      node.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${parts.join('')}<path class="xp-guide" d="M0,${y0}v${height}" stroke="#e6f6ff" opacity=".75"/>${lines.map((l) => `<circle class="xp-dot" r="4" fill="${palette[l.c]}" stroke="#0a1927" stroke-width="1.6"/>`).join('')}</svg>`;
      project = {
        x,
        y,
        width,
        w,
        h,
        timeAt,
        line: node.querySelector('.xp-guide'),
        dots: node.querySelectorAll('.xp-dot'),
      };
      cursor(index);
    }
    function cursor(i) {
      index = i;
      if (!project || !source) return;
      const { hours, lines } = source,
        { x, y, line, dots } = project;
      const time = hours[i];
      line.setAttribute('transform', 'translate(' + x(time) + ',0)');
      dots.forEach((e, j) => {
        const v = lines[j].y[i];
        e.style.display = Number.isFinite(v) ? '' : 'none';
        if (Number.isFinite(v)) {
          e.setAttribute('cx', x(time));
          e.setAttribute('cy', y(v));
        }
      });
      node.setAttribute('aria-valuenow', time.toFixed(3));
      node.setAttribute(
        'aria-valuetext',
        Number(time.toFixed(3)) +
          (source.axis ? ' ' + source.axis.unit + ' · ' : ' h · ') +
          lines
            .map((l) => (Number.isFinite(l.y[i]) ? l.label + ' ' + compact(l.y[i]) : ''))
            .filter(Boolean)
            .join(' · '),
      );
    }
    function move(e) {
      if (!source || !project) return;
      const r = node.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * project.w,
        py = ((e.clientY - r.top) / r.height) * project.h;
      let t = project.timeAt((px - x0) / project.width);
      // Snap to the nearest study symbol only inside its hit region.
      if (source.snap) {
        let radius = e.pointerType === 'touch' ? 16 : 9;
        for (const mark of source.marks) {
          const distance = Math.hypot(project.x(mark.t) - px, project.y(mark.y) - py);
          if (distance <= radius) {
            t = mark.t;
            radius = distance;
          }
        }
      }
      seek(closest(source.hours, t));
    }
    on('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = e.pointerId;
      node.setPointerCapture(e.pointerId);
      move(e);
    });
    on('pointermove', (e) => {
      if (drag === e.pointerId) move(e);
    });
    on('lostpointercapture', () => (drag = null));
    on('keydown', (e) => {
      if (!source) return;
      const inc = e.shiftKey ? 10 : 1;
      const maxIndex = source.hours.length - 1;
      const j = {
        Home: 0,
        End: maxIndex,
        ArrowRight: index + inc,
        ArrowUp: index + inc,
        ArrowDown: index - inc,
        ArrowLeft: index - inc,
      }[e.key];
      if (!Number.isFinite(j)) return;
      e.preventDefault();
      seek(max(0, min(j, maxIndex)));
    });
    const size = new ResizeObserver(redraw);
    size.observe(node);
    node.setAttribute('role', 'slider');
    return {
      set(s, i = 0) {
        source = s;
        index = i;
        node.setAttribute('aria-valuemin', s.hours[0]);
        node.setAttribute('aria-valuemax', s.hours.at(-1));
        project = null;
        redraw();
      },
      cursor,
      dispose() {
        size.disconnect();
        source = project = null;
      },
    };
  }
  S.ExposureGraph = Object.freeze({ graph, closest, palette, number, compact });
})(globalThis.HWMStudio);
