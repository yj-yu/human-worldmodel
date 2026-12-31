/* SVG plots use the same continuous phase as the rig and keyboard slider. */
(function (S) {
  'use strict';
  const P = S.JointPower,
    amber = '#ffbc76',
    blue = '#69d8ff',
    white = '#f5fbff',
    green = '#77efd2';
  const fixed = (x, n = 1) => (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toFixed(n).replace('-', '−');
  const sign = (x, n = 2) => (x >= 0.5 * 10 ** -n ? '+' : '') + fixed(x, n);
  const tone = (x) => (x > 0.005 ? amber : x < -0.005 ? blue : '#c6d8e5');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const scaled = (r, k) => r.map((x) => x * k);
  const avg = (r) => r.reduce((a, b) => a + b, 0) / r.length;
  function trace(run, j, mode, mass, spread, reveal, t) {
    if (mode === 'work')
      return {
        lines: [scaled(run.work[j].gain, mass), scaled(run.work[j].loss, mass)],
        colors: [amber, blue],
        labels: [t('생성 누적', 'Generated'), t('흡수 누적', 'Absorbed')],
        unit: mass === 1 ? 'J/kg' : 'J',
        positive: true,
      };
    if (mode === 'moment' || mode === 'angle') {
      const angle = mode === 'angle';
      return {
        lines: [scaled(run[mode][j], angle ? 1 : mass)],
        labels: [angle ? t('평균 관절각', 'Mean angle') : t('평균 모멘트', 'Mean moment')],
        colors: [green],
        unit: angle ? '°' : mass === 1 ? 'N·m/kg' : 'N·m',
      };
    }
    const actual = run.actual && reveal;
    const lines = [scaled(run.power[j], mass), scaled(run.base[j], mass)];
    const labels = [
      run.b ? t('예측', 'Prediction') : t('선택 경사', 'Selected slope'),
      run.b ? t('보정 전', 'Before calibration') : t('평지', 'Level'),
    ];
    if (actual) {
      lines.push(scaled(run.actual[j], mass));
      labels.push(t('다른 연구 평균', 'Other lab mean'));
    }
    if (run.degrees === 0) {
      labels[0] = t('평지', 'Level');
      labels.pop();
      lines.pop();
    }
    return {
      lines,
      labels,
      colors: [white, '#a6bdd7', green],
      unit: mass === 1 ? 'W/kg' : 'W',
      signed: true,
      band: spread && !run.b ? [scaled(run.p10[j], mass), scaled(run.p90[j], mass)] : null,
    };
  }
  function scaleStep(a) {
    const v = 10 ** Math.floor(Math.log10(a));
    return v * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * v >= a) ?? 10);
  }
  function draw(node, model, run, phase) {
    const w = Math.max(218, node.clientWidth),
      h = Math.max(111, node.clientHeight);
    const { lines, colors, positive, signed, band } = model;
    const all = [...lines.flat(), ...(band?.flat() || [])];
    const min = Math.min(0, ...all),
      max = Math.max(0.000001, ...all),
      step = scaleStep((max - min) / (h < 158 ? 3.1 : 4.1));
    const lo = positive ? 0 : Math.floor(min / step) * step,
      hi = Math.ceil(max / step) * step;
    const decimals = step >= 10 ? 0 : step >= 0.1 ? 1 : 2;
    const cap = (x) =>
      Number(x.toFixed(decimals + 1))
        .toString()
        .replace('-', '−');
    const pad = 10 + 7 * Math.max(3, cap(lo).length, cap(hi).length);
    const x = (p) => pad + (p * (w - pad - 15)) / 100,
      y = (z) => 12 + ((hi - z) * (h - 35)) / (hi - lo);
    const path = (r, reversed = false) =>
      r
        .map((v, i) => {
          const j = reversed ? r.length - i - 1 : i;
          return x((100 * j) / (r.length - 1)).toFixed(2) + ' ' + y(r[j]).toFixed(2);
        })
        .join('L');
    const key = node.id + '-tint';
    const at0 = y(0),
      zero = clamp((at0 - 12) / (h - 35), 0, 1);
    const shapes = [
      `<defs><linearGradient id="${key}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="12" y2="${h - 23}">
     <stop offset="${zero}" stop-color="${amber}"/><stop offset="${zero}" stop-color="${blue}"/>
   </linearGradient></defs>`,
    ];
    if (run)
      shapes.push(`<path d="M${x(0)} 12H${x(run.support)}V${h - 23}H${x(0)}Z" fill="#a0d5ef" opacity=".042"/>
     <path d="M${x(run.support)} 12V${h - 23}" stroke="#a0d5ef" stroke-dasharray="2 4" opacity=".33"/>`);
    for (let i = Math.round(lo / step); i <= Math.round(hi / step); i++) {
      const a = i * step;
      shapes.push(
        `<path d="M${pad} ${y(a)}H${w - 15}" stroke="${i ? '#2a4354' : '#628198'}" stroke-width="${i ? 0.7 : 1}"/><text x="${pad - 7}" y="${y(a) + 3.7}" text-anchor="end">${cap(a)}</text>`,
      );
    }
    for (const a of [0, 25, 50, 75, 100])
      shapes.push(
        `<path d="M${x(a)} 12V${h - 23}" stroke="#2a4354" stroke-width=".65"/><text x="${x(a)}" y="${h - 6}" text-anchor="middle">${a}${a === 100 ? '%' : ''}</text>`,
      );
    if (band)
      shapes.push(`<path d="M${path(band[0])}L${path(band[1], true)}Z" fill="#95bde3" opacity=".15"/>`);
    const main = 'M' + path(lines[0]),
      ink = signed ? 'url(#' + key + ')' : colors[0];
    if (signed || lines.length === 1)
      shapes.push(`<path d="${main}V${at0}H${x(0)}Z" fill="${ink}" opacity=".16"/>`);
    for (let i = 1; i < lines.length; i++)
      shapes.push(
        `<path d="M${path(lines[i])}" stroke="${colors[i]}" stroke-width="${signed && i === 1 ? 1.6 : 2.15}" stroke-dasharray="${signed ? (i === 1 ? '5 4' : '2 4') : 'none'}" stroke-linejoin="round" stroke-linecap="round"/>`,
      );
    shapes.push(
      `<path d="${main}" stroke="${ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
    node.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" fill="none">${shapes.join('')}<g><path d="M0 8V${h - 20}" stroke="#e3f4ff" opacity=".7"/>${lines.map((_, i) => `<circle r="${i ? 3.2 : 4.7}" stroke="#0b1623" stroke-width="1.8"/>`).join('')}</g></svg>`;
    const cursor = node.querySelector('svg>g:last-child');
    function move(at) {
      cursor.setAttribute('transform', 'translate(' + x(at) + ' 0)');
      lines.forEach((r, i) => {
        const z = P.at(r, at),
          c = cursor.children[i + 1];
        c.setAttribute('cy', String(y(z)));
        c.setAttribute('fill', signed && !i ? tone(z) : colors[i]);
      });
    }
    move(phase);
    return {
      move,
      phase: (px) => clamp(((px - node.getBoundingClientRect().left - pad) * 100) / (w - 15 - pad), 0, 100),
    };
  }
  function legend(model, t) {
    const lines = model.labels.map(
      (text, i) =>
        `<span style="--line-hue:${model.colors[i]}" class="${model.signed ? 'jp-ref-' + i : ''}">${text}</span>`,
    );
    if (model.band) lines.push(`<span class="jp-band">${t('10~90백분위', '10th–90th')}</span>`);
    return lines.join('');
  }
  S.JointPowerPlot = Object.freeze({ sign, fixed, tone, amber, blue, green, trace, draw, legend, avg });
})(globalThis.HWMStudio);
