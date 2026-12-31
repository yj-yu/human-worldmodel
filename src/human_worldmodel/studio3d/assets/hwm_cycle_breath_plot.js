/* One illustrative cycle with its signed flow-volume loop. The analytic
 * flow is the derivative of the same volume shown by the posed lungs. */
(function (S) {
  'use strict';
  const { breath, sample } = S.Lung;
  const signed = (x, n = 2) =>
    Math.abs(x) < 0.5 * 10 ** -n ? (0).toFixed(n) : (x > 0 ? '+' : '−') + Math.abs(x).toFixed(n);
  function sweep(row, reference) {
    if (!row.playable) throw RangeError('breath');
    const b = breath(row.frequency, row.tidal * 1000);
    const ref = reference?.playable ? breath(reference.frequency, reference.tidal * 1000) : null;
    // Hold both axes fixed when flipping between earlier and higher effort.
    const peak = (r) => sample(r, r.inspiratory / 2).flow;
    const max = Math.max(peak(b), ref ? peak(ref) : 0);
    const seconds = Math.max(b.seconds, ref?.seconds || 0);
    const volume = Math.max(b.depth, ref?.depth || 0);
    const project = (phase, s, curve = b) => ({
      x: 13 + (210 * phase * curve.seconds) / seconds,
      y: 98 - (71 * s.volume) / volume,
      u: 267 + (115 * s.volume) / volume,
      v: 62 - (36 * s.flow) / max,
    });
    const segment = (a, z, curve = b) => {
      const pts = Array.from({ length: 81 }, (_, i) => {
        const k = a + ((z - a) * i) / 80;
        return project(k, sample(curve, k), curve);
      });
      const path = (x, y) =>
        pts.map((p, i) => (i ? 'L' : 'M') + p[x].toFixed(2) + ' ' + p[y].toFixed(2)).join(' ');
      return { volume: path('x', 'y'), flow: path('u', 'v') };
    };
    return {
      depth: volume / 1000,
      peakX: project(b.inspiratory, sample(b, b.inspiratory)).x.toFixed(3),
      reference: ref ? [segment(0, ref.inspiratory, ref), segment(ref.inspiratory, 1, ref)] : [],
      rise: segment(0, b.inspiratory),
      fall: segment(b.inspiratory, 1),
      project,
      seconds,
      max,
    };
  }
  function markup(t, s) {
    const trace = (d, color) =>
      `<path d="${d}" stroke="${color}" stroke-width="2.35" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
    const color = '#6ee9d2',
      peach = '#ffab88';
    const mark = (x, y, label, anchor = 'start') =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}">${label}</text>`;
    const end = 'L' + s.peakX + ' 98Z';
    const a = s.rise.volume + end,
      b = s.fall.volume + end;
    const ghost = s.reference.map((q) => q.volume + ' ' + q.flow).join(' ');
    return `<svg viewBox="0 0 396 122" aria-hidden="true">
    <defs><linearGradient id="cb-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="white" stop-opacity=".19"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
    <mask id="cb-fade"><rect x="0" width="396" y="25" height="74" fill="url(#cb-fill)"/></mask></defs>
    <g fill="none" stroke="#47718b" stroke-opacity=".47"><path d="M13 28H223M13 63H223M13 98H223M267 62H382"/><path stroke-dasharray="2 3" d="M${s.peakX} 26V98 M267 26V98 M382 26V98"/></g>
    <path d="M245 12V109" stroke="#294153"/>
    <g fill="#bacddb" font-size="11.5">${mark(13, 14, t('기준 대비 부피', 'Volume change'))}${mark(223, 14, s.depth.toFixed(2) + ' L', 'end')}${mark(13, 115, '0 s')}${mark(223, 115, s.seconds.toFixed(2) + ' s', 'end')}
     ${mark(267, 14, t('유량', 'Flow'))}${mark(382, 14, '+' + (s.max / 1000).toFixed(1) + ' L/s', 'end')}${mark(267, 115, '0 L')}${mark(382, 115, s.depth.toFixed(2) + ' L', 'end')}</g>
    <g mask="url(#cb-fade)"><path d="${a}" fill="${color}"/><path d="${b}" fill="${peach}"/></g>
    <path d="${ghost}" stroke="#a0afc3" opacity=".84" stroke-width="1.65" stroke-dasharray="4 4" fill="none"/>
    ${trace(s.rise.volume, color)}${trace(s.fall.volume, peach)}
    ${trace(s.rise.flow, color)}${trace(s.fall.flow, peach)}
    <path id="cb-needle" d="M0 22V99" stroke="#dbeffc" stroke-width="1" stroke-dasharray="3 2"/>
    <g fill="white" stroke="#1a4f60" stroke-width="1.8"><circle id="cb-dot" r="4.4"/><circle id="cb-loop" r="4.4"/></g></svg>`;
  }
  function chart(host, t, row, reference) {
    const data = sweep(row, reference);
    host.innerHTML = markup(t, data);
    const id = (k) => host.querySelector('#cb-' + k);
    const line = id('needle'),
      dot = id('dot'),
      loop = id('loop');
    const move = (el, x, y) => el.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    return (air) => {
      const { x, y, u, v } = data.project(air.phase, air);
      move(line, x, 0);
      move(dot, x, y);
      move(loop, u, v);
    };
  }
  S.CycleBreathPlot = Object.freeze({ chart, sweep, signed });
})(globalThis.HWMStudio);
