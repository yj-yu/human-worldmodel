/* Draw a scrubbed time series once per revision, with a cheap playhead.
 * The holdout line is another integration of the first command. */
(function (S) {
  'use strict';
  function create(root, t, signal, seek) {
    const $ = (id) => root.querySelector('#rh-' + id),
      plot = $('plot'),
      ctx = plot.getContext('2d');
    let cache = null,
      drag = null,
      width = 1;
    const left = 2,
      right = 2,
      top = 12,
      bottom = 23;
    const text = (x, y, a, color, align = 'center') => {
      ctx.textAlign = align;
      ctx.fillStyle = color;
      ctx.fillText(a, x, y);
    };
    function draw(walk, s, compare) {
      const cw = plot.clientWidth,
        h = plot.clientHeight,
        { plan } = walk;
      if (!cw || !h || !ctx) return;
      const span = plan.duration;
      const key = [cw, h, compare, walk];
      width = cw - left - right;
      const x = (u) => left + (u / span) * width;
      const y = (m) => top + (h - top - bottom) * (1 - m / walk.ceiling);
      if (!cache || key.some((a, i) => a !== cache[i])) {
        cache = key;
        plot.width = 2 * cw;
        plot.height = 2 * h;
        ctx.scale(2, 2);
        const trace = ({ color = '#72f4d1', hold = false } = {}) => {
          ctx.beginPath();
          const n = Math.max(cw, Math.ceil(span * 27));
          for (let j = 0; j <= n; j++) {
            const u = (j * span) / n;
            ctx.lineTo(x(u), y(plan.at(u, hold).volume));
          }
          ctx.strokeStyle = color;
          ctx.lineWidth = hold ? 1.55 : 1.95;
          if (hold) ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (hold) return;
          const fade = ctx.createLinearGradient(0, top, 0, h - bottom);
          fade.addColorStop(0, 'rgba(69,228,203,.26)');
          fade.addColorStop(1, 'rgba(69,228,203,.03)');
          ctx.fillStyle = fade;
          ctx.lineTo(x(span), y(0));
          ctx.lineTo(x(0), y(0));
          ctx.fill();
        };
        ctx.fillStyle = '#254352';
        for (let j = 0; j <= 2; j++) ctx.fillRect(left, y((walk.ceiling * j) / 2), width, 0.77);
        const pitch = 60 / walk.plan.segments[0].c.cadence;
        const skip = Math.max(1, Math.ceil((span * 4) / (pitch * width)));
        for (let j = 0; j <= span / pitch; j += skip) {
          ctx.fillStyle = j % 2 ? '#57849a' : '#92b2c2';
          ctx.fillRect(x(pitch * j), y(0) + 1, 1.3, j % 2 ? 3 : 6);
        }
        if (compare && plan.segments.length > 1) trace({ hold: true, color: '#f6b781' });
        trace();
        ctx.font = '500 10.5px system-ui,sans-serif';
        const ticks = cw < 470 ? 4 : 6;
        for (let i = 0; i <= ticks; i++) {
          const u = (span * i) / ticks;
          text(
            x(u),
            h - 3,
            Number(u.toFixed(1)) + ' s',
            '#9bb8ca',
            i === 0 ? 'left' : i === ticks ? 'right' : 'center',
          );
        }
        let last = -100;
        for (const seg of plan.segments) {
          const a = x(seg.at);
          ctx.fillStyle = '#c2edf055';
          ctx.fillRect(a, top - 1, 1, h - top - bottom + 1);
          if (a - last > 49 && a < cw - 31) {
            text(a, 9, Number(seg.c.steps.toFixed(2)) + t('걸음', ' steps'), '#bfe7ea', 'left');
            last = a;
          }
        }
      }
      const px = x(s.t) + 'px';
      $('head').style.left = px;
      $('marker').style.left = px;
      $('marker').style.top = y(s.volume) + 'px';
    }
    function move(e) {
      if (drag !== e.pointerId) return;
      seek(Math.max(0, Math.min(1, (e.clientX - plot.getBoundingClientRect().left - left) / width)));
    }
    plot.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 || drag != null) return;
        drag = e.pointerId;
        plot.setPointerCapture(drag);
        move(e);
      },
      { signal },
    );
    plot.addEventListener('pointermove', move, { signal });
    plot.addEventListener(
      'lostpointercapture',
      () => {
        drag = null;
      },
      { signal },
    );
    return { draw };
  }
  S.RhythmPlot = Object.freeze({ create });
})(globalThis.HWMStudio);
