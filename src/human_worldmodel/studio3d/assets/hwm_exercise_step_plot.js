/* Horizontal spans show half-minute averages. Only the moving cursor
 * has within-bin time. Height is the individual channel's own unit. */
(function (S) {
  'use strict';
  const x0 = 45,
    width = 484,
    top = 23,
    height = 113;
  const x = (t) => x0 + (width * (120 + t)) / 240;
  const wave = ['#74d8ff', '#ffc18c', '#75edc9', '#b2adff', '#ff968f'];
  const n = (v) => Number(v.toFixed(2));
  const fmt = (v, j) => (Number.isFinite(v) ? v.toFixed(j < 2 ? 3 : 1) : '—');
  const sign = (v, j) => {
    if (!Number.isFinite(v)) return '—';
    const val = Number(fmt(v, j));
    return (val < 0 ? '−' : val > 0 ? '+' : '') + fmt(Math.abs(val), j);
  };
  const plan = (result, mode) => {
    const { source, cases, observed } = result;
    const branch = cases[mode],
      trial = source.kind === 'trial',
      revised = observed.length > 0;
    return {
      left: source.history,
      a: revised ? branch.initial : branch.control,
      b: branch.series,
      observed,
      revised,
      trial,
    };
  };
  function chart(t, result, mode, j, narrow) {
    const { left, a, b, observed, revised, trial } = plan(result, mode);
    const yValues = left.concat(a, b, observed).map((row) => row[j]);
    const high = Math.max(...yValues),
      low = Math.min(...yValues);
    const pad = Math.max([0.032, 0.032, 0.64, 0.6, 1.5][j], (high - low) * 0.16);
    const lo = Math.max(0, low - pad),
      hi = high + pad;
    const y = (v) => n(top + (height * (hi - v)) / (hi - lo));
    const face = narrow ? 18 : 13;
    const text = (tx, ty, label, align = 'middle', tone = '#a5bed3', size = face) =>
      `<text x="${tx}" y="${ty}" text-anchor="${align}" fill="${tone}" font-size="${size}">${label}</text>`;
    const mid = x(0),
      edge = x(120);
    const color = wave[j],
      gold = '#ffbb7a',
      pale = '#a4bacc';
    const lines = [
      `<rect x="${mid}" y="${top}" width="${edge - mid}" height="${height}" fill="${color}" fill-opacity=".047"/>`,
      `<rect id="ys-bin" x="${mid}" y="${top}" width="${width / 8}" height="${height}" fill="${color}" fill-opacity=".08"/>`,
      text(x(-60), 15, t('앞선 2분', 'Prior 2 min'), 'middle', pale, face - 1),
      text(
        x(60),
        15,
        trial ? t('검사 다음 2분', 'Next 2 min') : t('부하 선택 이후', 'After the choice'),
        'middle',
        color,
        face - 1,
      ),
    ];
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4;
      lines.push(`<path d="M${x0} ${y(v)}H${edge}" stroke="#243d50" fill="none"/>`);
      if (i % 2 === 0)
        lines.push(text(x0 - 6, y(v) + 4, v.toFixed(j < 2 ? 2 : 1), 'end', pale, narrow ? 15 : 12));
    }
    for (let i = -4; i <= 4; i++) {
      const pos = x(i * 30);
      lines.push(
        `<path d="M${pos} ${top}v${height}" stroke="${i === 0 ? '#7290a5' : '#2d475b'}" stroke-dasharray="${i ? '2 4' : '4 3'}"/>`,
      );
      if (!(i % 2) || !narrow)
        lines.push(
          text(
            pos,
            158,
            (i > 0 ? '+' : i < 0 ? '−' : '') + Math.abs(i * 30),
            'middle',
            i === 0 ? '#fbfeff' : pale,
          ),
        );
    }
    function series(rows, origin, tone, kind) {
      const alpha = kind === 'a' && trial && !revised ? 0 : 1;
      let prior;
      rows.forEach((row, i) => {
        const pos = origin + 30 * i,
          cy = y(row[j]),
          cx = x(pos + 15);
        const dotted = kind === 'a';
        const left = x(pos) + 1,
          right = x(pos + 30) - 1;
        if (prior !== undefined)
          lines.push(
            `<path d="M${x(pos)} ${prior}V${cy}" fill="none" stroke="${tone}" stroke-width="1.4" opacity="${0.45 * alpha}"/>`,
          );
        lines.push(
          `<path d="M${left} ${cy}H${right}" fill="none" stroke="${tone}" stroke-width="${dotted ? 2.35 : 2.9}" opacity="${alpha}" ${dotted ? 'stroke-dasharray="6 4"' : ''}/>`,
        );
        if (kind === 'observed')
          lines.push(
            `<path d="M${cx} ${cy - 6}l6 6 -6 6 -6 -6Z" fill="#edf7ff" stroke="#0c2034" stroke-width="1.35"/>`,
          );
        else if (dotted)
          lines.push(
            `<rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" fill="${tone}" opacity="${alpha}"/>`,
          );
        else
          lines.push(
            `<circle cx="${cx}" cy="${cy}" r="3.75" stroke="#0c1a26" stroke-width="1.2" fill="${tone}"/>`,
          );
        prior = cy;
      });
    }
    series(left, -120, pale, 'past');
    series(a, 0, gold, 'a');
    series(b, 0, color, 'b');
    series(observed, 0, '#ecf6ff', 'observed');
    if (observed.length && observed.length < 4) {
      const xnew = x(30 * observed.length);
      lines.push(
        `<path d="M${xnew} ${top}v${height}" fill="none" stroke="#eaf8ff" stroke-width="1.4" stroke-dasharray="4 2"/>`,
      );
    }
    lines.push(
      `<g id="ys-tick" fill="#fff"><path d="M0 20V139" fill="none" stroke="#eefaff" opacity=".66"/><path d="M-4 18h8l-4 6ZM-4 141h8l-4 -6Z"/></g>`,
    );
    return lines.join('');
  }
  function at(node, seconds) {
    node.querySelector('#ys-tick')?.setAttribute('transform', `translate(${n(x(seconds))} 0)`);
    node.querySelector('#ys-bin')?.setAttribute('x', x(Math.min(3, Math.floor(seconds / 30)) * 30));
  }
  function seek(node, clientX) {
    const rect = node.getBoundingClientRect();
    const u = (550 * (clientX - rect.left)) / rect.width;
    return Math.max(0, Math.min(120, Math.round((240 * (u - x0)) / width - 120)));
  }
  S.ExerciseStepPlot = Object.freeze({ fmt, sign, wave, plan, chart, at, seek });
})(globalThis.HWMStudio);
