/* Curves sample the same scenario clock as the moving scan. */
(function (S) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  function time(run, seconds, precision = false) {
    const tick = Math.floor(seconds * 10 + 1e-7) + run.start * 600;
    return (
      pad(Math.floor(tick / 36000) % 24) +
      ':' +
      pad(Math.floor(tick / 600) % 60) +
      ':' +
      pad(Math.floor(tick / 10) % 60) +
      (precision ? '.' + (tick % 10) : '')
    );
  }
  function delta(s) {
    const ticks = Math.floor(Math.abs(s) * 10 + 1e-7);
    const n = Math.floor(ticks / 10);
    const units = pad(Math.floor(n / 60)) + ':' + pad(n % 60);
    if (!ticks) return units;
    return (s < 0 ? '−' : '+') + units + (n < 10 ? '.' + (ticks % 10) : '');
  }
  const metrics = (t) => ({
    hr: [t('심박수', 'Heart rate'), 'bpm', 1, '#ff8a96'],
    breaths: [t('호흡수', 'Breathing'), t('회/분', '/min'), 1, '#78e4cd'],
    oxygen: [t('산소 섭취', 'Oxygen uptake'), 'mL/kg/min', 2, '#89cbff'],
    flow: [t('심박출량', 'Cardiac output'), 'L/min', 2, '#f4ad92'],
    stroke: [t('회당 박출량', 'Stroke volume'), 'mL', 1, '#ffadb7'],
    ventilation: [t('분당 환기량', 'Ventilation'), 'L/min', 2, '#89dfdb'],
    tidal: [t('일회 호흡량', 'Tidal volume'), 'mL', 0, '#80bbf4'],
    o2Pulse: [t('산소 맥박', 'O₂ pulse'), t('mL/회', 'mL/beat'), 2, '#b0c9ff'],
    cadence: [t('분당 걸음', 'Cadence'), t('걸음/분', 'steps/min'), 0, '#f1bc77'],
  });
  const layers = (t) => ({
    state: t('전신', 'Whole'),
    muscle: t('근육', 'Muscles'),
    skeleton: t('골격', 'Bones'),
    circulation: t('혈관', 'Vessels'),
    chest: t('심폐', 'Chest'),
    tract: t('요로', 'Urinary'),
  });
  function plot(el, session, range, key, meta, run) {
    const { from, to, zero, bout } = range;
    const n = Math.min(480, Math.max(180, Math.ceil((to - from) / 2)));
    // Include exact event boundaries even in a 24-hour plot. Put a
    // separate sample just before each abrupt cadence change.
    const knots = new Set([from, to]);
    for (let k = 1; k < n; k++) knots.add(from + ((to - from) * k) / n);
    for (const b of session.bouts)
      for (const q of [b.start * 60, b.end * 60]) {
        if (q >= from && q <= to) knots.add(q);
        if (q > from && q <= to && key === 'cadence') knots.add(q - 0.001);
      }
    const values = [...knots].sort((a, b) => a - b).map((q) => [q, session.clock.frame(q)[key]]);
    const low = Math.min(...values.map((row) => row[1])),
      high = Math.max(...values.map((row) => row[1]));
    const padding = Math.max(0.11 * (high - low), Math.abs(high) * 0.04, 0.1);
    const min = low - padding,
      max = high + padding;
    const x = (v) => 7 + (306 * (v - from)) / (to - from);
    const y = (v) => 90 - (73 * (v - min)) / (max - min);
    const path = values
      .map(([s, v], i) => (i ? 'L' : 'M') + x(s).toFixed(3) + ' ' + y(v).toFixed(2))
      .join('');
    const line = (x0) => `<path d="M${x0} 7V94" fill="none" stroke="#7794a7" stroke-dasharray="3 4"/>`;
    const bands = session.bouts
      .map((b) => {
        const start = Math.max(from, b.start * 60),
          stop = Math.min(to, b.end * 60);
        return start < stop
          ? `<rect x="${x(start)}" y="7" width="${x(stop) - x(start)}" height="87" fill="#679abb" opacity=".13"/>`
          : '';
      })
      .join('');
    el.style.setProperty('--line', meta[3]);
    el.innerHTML = `<svg viewBox="0 0 320 117" role="img" aria-label="${meta[0]} · ${meta[1]}">
    <defs><linearGradient id="wmv-water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    ${bands}<path d="M7 94H313M7 51H313M7 7H313" stroke="#335166" stroke-width=".6"/>
    ${bout ? line(x(zero)) : ''}
    <path d="${path}L313 94H7Z" fill="url(#wmv-water)"/>
    <path d="${path}" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round"/>
    <g fill="#a7bdcc" font-size="11.5"><text x="7" y="110">${time(run, from)}</text>
    <text x="313" y="110" text-anchor="end">${time(run, to)}</text></g>
    <path data-cursor d="M0 7V94" stroke="#f0fff9" stroke-width="1"/>
    <circle data-current r="4.2" fill="currentColor" stroke="#0b1b27" stroke-width="1.6"/>
   </svg>`;
    const cursor = el.querySelector('[data-cursor]'),
      dot = el.querySelector('[data-current]');
    return (state) => {
      const q = x(state.seconds).toFixed(2);
      cursor.setAttribute('transform', 'translate(' + q + ' 0)');
      dot.setAttribute('cx', q);
      dot.setAttribute('cy', y(state[key]).toFixed(2));
    };
  }
  function strip(svg, session, from, to) {
    // Six seconds of counted cycles, never an ECG trace.
    const labels = ['beats', 'breathCount', 'steps'];
    let left = -Infinity,
      right = -Infinity,
      ticks;
    const paths = [...svg.querySelectorAll('path')];
    return (seconds) => {
      if (seconds < left || seconds > right) {
        left = Math.max(from, seconds - 2);
        right = Math.min(to, left + 8);
        ticks = session.marks(right, right - left + 6);
      }
      labels.forEach((key, i) => {
        const end = i * 11 + 9;
        paths[i].setAttribute(
          'd',
          ticks[key]
            .filter((t) => t > seconds - 6 && t <= seconds)
            .map((t) => 'M' + (298 + 49 * (t - seconds)).toFixed(2) + ' ' + end + 'v-7')
            .join(''),
        );
      });
    };
  }
  S.LiveMotionPlot = Object.freeze({ metrics, layers, time, delta, plot, strip });
})(globalThis.HWMStudio);
