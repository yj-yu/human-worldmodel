/* Absolute mass per arrival. Channels share the same vertical scale,
 * including when one side is silent. All times use the specimen's day. */
(function (S) {
  'use strict';
  const { colors, init, clip } = S.JetDraw;
  function create(ui, l, { time, select, replay }) {
    const { el, on } = ui,
      { t } = l;
    const canvas = el('m-hist'),
      slider = el('m-bars');
    let rows = [],
      X,
      picked = -1,
      hold;
    function render(model, now, output = null) {
      const { history, chosen, pin } = model;
      rows = history.rows;
      picked = chosen;
      const n = rows.length;
      slider.setAttribute('aria-disabled', String(!n));
      slider.tabIndex = n ? 0 : -1;
      slider.setAttribute('aria-valuemax', String(Math.max(1, n)));
      const p = rows[picked];
      slider.setAttribute('aria-valuenow', String(picked + 1 || 1));
      slider.setAttribute(
        'aria-valuetext',
        p
          ? (p.side === 'left' ? t('좌', 'Left') : t('우', 'Right')) +
              ' ' +
              time(p.pulse.peak) +
              ' · ' +
              p.marked.toFixed(5) +
              ' mg'
          : t('기여 없음', 'No arrivals'),
      );
      const w = output ? 656 : slider.clientWidth,
        h = output ? 96 : slider.clientHeight;
      if (w < 32 || h < 28) return;
      const c = init(output || canvas, w, h),
        low = Math.max(0, (rows[0]?.pulse.peak || 0) - 12),
        high = Math.max(pin.t, (rows.at(-1)?.pulse.peak || 0) + 12, low + 1);
      const W = w - 40,
        zero = Math.round((h - 16) / 2),
        cap = zero - 2;
      X = (x) => 20 + (W * (x - low)) / (high - low);
      c.textAlign = 'center';
      c.font = '600 11px system-ui';
      c.fillStyle = '#264357';
      c.fillRect(18, zero, w - 31, 1);
      const max = history.strongest?.marked || 1;
      for (const k of ['left', 'right']) {
        const dir = k === 'left' ? -1 : 1;
        c.fillStyle = colors[k];
        c.fillText(k === 'left' ? t('좌', 'L') : t('우', 'R'), 8, zero + dir * cap * 0.55);
        c.globalAlpha = 0.05;
        c.fillRect(18, zero + dir, w - 31, dir * cap);
        c.globalAlpha = 1;
        const thickness = clip((W * model.trace.plan.cfg[k] * 0.74) / (high - low), 1, 15);
        for (let i = 0; i < n; i++) {
          const r = rows[i];
          if (r.side !== k) continue;
          const x = X(r.pulse.peak),
            height = dir * Math.max(1, (cap * r.marked) / max);
          c.globalAlpha = r.marked ? 0.88 : 0.3;
          c.fillRect(x - thickness / 2, zero + dir, thickness, height);
        }
        c.globalAlpha = 1;
      }
      c.font = '11px system-ui';
      c.fillStyle = '#b8cddd';
      const stamps = Math.max(2, Math.floor(w / 119));
      for (let j = 0; j < stamps; j++) {
        const a = j / (stamps - 1);
        const text = time(low + (high - low) * a).split('.')[0];
        const half = c.measureText(text).width / 2;
        const x = clip(20 + a * W, half, w - half);
        c.fillText(text, x, h - 6);
      }
      if (now >= low && now <= high) {
        const x = X(now);
        c.fillStyle = '#ffffff';
        c.fillRect(x - 0.8, 1, 1.6, h - 16);
      }
      if (p) {
        const x = X(p.pulse.peak),
          dir = p.side === 'left' ? -1 : 1;
        c.fillStyle = '#ffca86';
        c.fillRect(x - 1.3, zero, 2.6, dir * cap);
        c.beginPath();
        c.arc(x, zero + dir * Math.min(cap - 3, Math.max(4, (cap * p.marked) / max)), 4.2, 0, 2 * Math.PI);
        c.strokeStyle = '#472e10';
        c.lineWidth = 1.2;
        c.fill();
        c.stroke();
      }
      if (!history.strongest) {
        c.fillStyle = '#c4dfed';
        c.font = '12px system-ui';
        c.fillText(t('이 시점까지 도착한 표식 없음', 'No mark collected by this time'), w / 2, zero - 9);
      }
    }
    function choose(e, fast = false) {
      if (!rows.length || !X) return;
      const a = slider.getBoundingClientRect();
      const side = e.clientY - a.top < (a.height - 16) * 0.5 ? 'left' : 'right';
      let min = Infinity,
        i = 0;
      for (const [j, row] of rows.entries()) {
        const penalty = row.side === side ? 0 : 11;
        const distance = Math.abs(X(row.pulse.peak) + a.left - e.clientX) + penalty;
        if (distance < min) {
          min = distance;
          i = j;
        }
      }
      if (!fast || picked !== i) select(i, fast);
    }
    on(slider, 'pointerdown', (e) => {
      if (e.button || hold != null || !rows.length) return;
      slider.setPointerCapture(e.pointerId);
      hold = e.pointerId;
      choose(e, true);
    });
    on(slider, 'pointermove', (e) => {
      if (e.pointerId === hold) choose(e, true);
    });
    on(slider, 'pointerup', (e) => {
      if (e.pointerId === hold) {
        hold = null;
        choose(e);
      }
    });
    on(slider, 'lostpointercapture', (e) => {
      if (e.pointerId === hold) hold = null;
    });
    on(slider, 'keydown', (e) => {
      if (!rows.length || e.altKey || e.metaKey || e.ctrlKey) return;
      const k = e.key;
      if (k === 'Enter' || k === ' ') replay();
      else if (k === 'Home' || k === 'End') select(k === 'Home' ? 0 : rows.length - 1);
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k))
        select(
          clip(
            picked + (['ArrowLeft', 'ArrowDown'].includes(k) ? -1 : 1) * (e.shiftKey ? 10 : 1),
            0,
            rows.length - 1,
          ),
        );
      else return;
      e.stopPropagation();
      e.preventDefault();
    });
    return { render };
  }
  S.JetMealPlot = Object.freeze({ create });
})(globalThis.HWMStudio);
