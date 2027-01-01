/* Urinary collection view. Native bilateral surfaces and projection are
 * shared with the specimen lab. Labels are estimates for combined organs.
 * Kidney hue encodes newly formed urine, separate from tissue concentration.
 */
(function (S) {
  'use strict';
  const R = S.RenalRenderer,
    { max, min, round } = Math;
  function create(host, links, scale, stage, t, signal, cpu, redraw) {
    let engine,
      canvas,
      last = '',
      closed = false;
    function start(low) {
      if (closed) return;
      const replacement = document.createElement('canvas');
      host.replaceChildren(replacement);
      canvas = replacement;
      try {
        engine = R.create(canvas, low);
        if (engine.accelerated)
          canvas.addEventListener(
            'webglcontextlost',
            () => {
              start(true);
              redraw();
            },
            { signal, once: true },
          );
      } catch (e) {
        if (low) throw e;
        start(true);
      }
    }
    function annotate(proj, w, h, s, tr, focus) {
      const tight = w < 435;
      const side = tight ? 5 : 14,
        bw = min(tight ? 88 : 114, w * 0.31);
      const short = (x) => (x >= 10 ? x.toFixed(1) : x.toFixed(2));
      function pin(points, right, fraction, caption, number, color) {
        const x = right ? w - side - bw : side,
          y = h * fraction;
        let path = '',
          dots = '';
        const ux = right ? x : x + bw,
          elbow = right ? ux - 10 : ux + 10;
        for (const point of points) {
          const [px, py] = proj.point(point);
          const a = (px * w) / proj.width,
            b = h - (py * h) / proj.height;
          if (a < 2 || a > w - 2 || b < 2 || b > h - 2) continue;
          path += `M${ux} ${y} H${elbow} L${a} ${b}`;
          dots += `<circle cx="${a}" cy="${b}" r="3.25" style="fill:${color}"/>`;
        }
        if (!path) return '';
        return `<path d="${path}" style="stroke:${color};stroke-opacity:.8"/>${dots}<g transform="translate(${x} ${y})"><rect y="-23" width="${bw}" height="46" rx="8" fill="#081928" fill-opacity=".94" stroke="#365166"/><text x="${bw / 2}" y="-5" fill="${color}" font-size="${tight ? 10 : 11.5}">${caption}</text><text x="${bw / 2}" y="11" fill="#f3fbff" font-weight="650" font-size="${tight ? 10.5 : 13}">${number}</text></g>`;
      }
      let svg = '';
      if (focus.zoom < 1.6) {
        svg += pin(
          [[-53, 93, 2]],
          false,
          0.14,
          t('신장 배출', 'Renal loss'),
          short(s.flows[2]) + ' mg/h',
          '#7ce5dc',
        );
        svg += pin(
          [[58, 108, -9]],
          true,
          0.29,
          t('새 소변', 'New urine'),
          short(tr.source) + ' mg/L',
          '#ffc989',
        );
        svg += pin(
          [[-35, -13, 27]],
          false,
          0.57,
          t('요관 이동 중', 'In transit'),
          short(tr.moving * 1000) + ' μg',
          '#ffd39c',
        );
        svg += pin(
          [[4, -110, -7]],
          true,
          0.79,
          t('방광', 'Bladder') + ' ' + round(tr.ml) + ' mL',
          short(tr.mgL) + ' mg/L',
          '#94e8ff',
        );
      }
      if (svg !== last || !links.childElementCount) {
        links.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        links.innerHTML = svg;
        last = svg;
      }
    }
    function draw(view, { row, urinary, seconds, moving }, w, h, quick) {
      if (!urinary) return;
      if (!engine) start(cpu);
      const cap = engine.accelerated ? (quick ? 295000 : 1170000) : quick ? 116000 : 397000;
      const dpr = min(quick ? 1 : 2, devicePixelRatio || 1, Math.sqrt(cap / (w * h)));
      view.ml = urinary.ml;
      view.stain = urinary.stain;
      view.phase = moving ? (seconds / 3.4) % 1 : -1;
      const proj = engine.render(view, max(2, round(w * dpr)), max(2, round(h * dpr)));
      stage.dataset.engine = engine.accelerated ? 'WebGL 2' : 'cpu';
      annotate(proj, w, h, row, urinary, view);
      const px = (proj.unit * w) / proj.width;
      const bar = [100, 50, 20, 10, 5, 2, 1].find((x) => px * x < min(w * 0.21, 91)) || 1;
      scale.style.width = bar * px + 'px';
      scale.textContent = bar + ' mm';
    }
    return {
      draw,
      dispose() {
        closed = true;
        engine?.dispose();
      },
    };
  }
  S.ExposureTract = Object.freeze({ create });
})(globalThis.HWMStudio);
