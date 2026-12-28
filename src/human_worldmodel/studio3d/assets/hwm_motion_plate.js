/* Static inspection of the two independent orthographic views. Lengths in
 * the reference anatomy are metres. Read the settled renderer, never the
 * viewport or an interpolated preview, when exporting a PNG. */
(function (S) {
  'use strict';
  const accent = ['#6ce5d0', '#ffc37a'];
  const clean = (x) =>
    String(x ?? '')
      .replace(/\s+/gu, ' ')
      .trim();
  function ruler(scale, available) {
    if (!(scale > 0 && available > 0 && Number.isFinite(scale) && Number.isFinite(available)))
      throw new RangeError('ruler extent');
    const mm = (1000 * available) / scale;
    const base = 10 ** Math.floor(Math.log10(mm));
    const length = base * (mm / base >= 5 ? 5 : mm / base >= 2 ? 2 : 1);
    const pixels = (length * scale) / 1000;
    return {
      pixels,
      mm: length,
      text:
        length >= 1000
          ? length / 1000 + ' m'
          : length >= 10
            ? length / 10 + ' cm'
            : Number(length.toPrecision(3)) + ' mm',
    };
  }
  function caption(ctx, x, y, text, color, font, width, align = 'left', weight = 500) {
    ctx.font = `${weight} ${font}px "Pretendard", "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const source = clean(text);
    // Ellipsize by code point. Do not squeeze digits of the ruler or timestamp.
    let label = source;
    if (ctx.measureText(label).width > width) {
      let lo = 0,
        hi = source.length;
      const letters = Array.from(source);
      while (hi - lo > 1) {
        const mid = Math.floor((hi + lo) / 2);
        if (ctx.measureText(letters.slice(0, mid).join('') + '…').width > width) hi = mid;
        else lo = mid;
      }
      label = letters.slice(0, lo).join('') + '…';
    }
    ctx.fillText(label, x, y);
  }
  function render(source, meta, t) {
    const { canvas, scales } = source;
    const columns = scales.length;
    const col = canvas.width / columns;
    const ratio = canvas.height / meta.height;
    const y = Math.max(0, Math.floor(meta.top * ratio));
    const h = Math.min(canvas.height - y, Math.round((meta.height - meta.top - meta.bottom) * ratio));
    const w = canvas.width;
    if (h < 4 || col < 80) throw RangeError('empty body frame');
    const r = Math.max(0.48, Math.min(2.25, w / 1220, col / 490));
    const head = Math.round(98 * r),
      foot = Math.round(102 * r),
      space = Math.round(24 * r);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h + head + foot;
    const ctx = out.getContext('2d', { alpha: false });
    ctx.fillStyle = '#091726';
    ctx.fillRect(0, 0, w, out.height);
    const label = (x, y, s, c, n, width, align, weight) =>
      caption(ctx, x, y, s, c, n * r, width, align, weight);
    const end = w - space;
    label(space, 25 * r, 'HUMAN WORLDMODEL', '#85e8d5', 17, 0.42 * w, 'left', 680);
    label(end, 25 * r, meta.time, '#e2edf8', 19, w * 0.49, 'right', 600);
    const base = head + h;
    scales.forEach((scale, i) => {
      const offset = i * col,
        x = offset + space,
        edge = offset + col - space;
      const tint = accent[i],
        d = meta.panes[i];
      const pane = ctx.createRadialGradient(
        offset + col * 0.5,
        head + 0.44 * h,
        0,
        offset + col * 0.5,
        head + 0.44 * h,
        Math.max(col * 0.64, h * 0.69),
      );
      pane.addColorStop(0, '#153745');
      pane.addColorStop(1, '#0a1c2d');
      ctx.fillStyle = pane;
      ctx.fillRect(offset, head, col, h);
      label(x, 67 * r, d.title, '#f0f8ff', 25, col - 2 * space, 'left', 620);
      ctx.fillStyle = tint;
      ctx.fillRect(offset, head - 3 * r, col, 3 * r);
      const rule = ruler(scale, Math.min(col * 0.19, 128 * r));
      const b = edge - rule.pixels,
        mid = base + 33 * r;
      ctx.lineWidth = Math.max(1, 1.8 * r);
      ctx.strokeStyle = '#b8d2e5';
      ctx.beginPath();
      ctx.moveTo(b, mid);
      ctx.lineTo(edge, mid);
      for (const s of [b, edge]) {
        ctx.moveTo(s, mid - 6 * r);
        ctx.lineTo(s, mid + 6 * r);
      }
      ctx.stroke();
      label(b - 9 * r, mid, rule.text, '#bed6e9', 16, 78 * r, 'right', 560);
      label(x, mid, d.note, tint, 19, b - 88 * r - x, 'left', 630);
    });
    // The cropped image has exactly the original draw-buffer dimensions.
    ctx.drawImage(canvas, 0, y, w, h, 0, head, w, h);
    // The trace is drawn on its own transparent plane over the field.
    if (meta.overlay) ctx.drawImage(meta.overlay, 0, head, w, h);
    if (columns > 1) {
      ctx.fillStyle = '#406075';
      ctx.fillRect(col - 1, head, 2, h);
    }
    ctx.fillStyle = '#2b4357';
    ctx.fillRect(space, base + 59 * r, w - 2 * space, r);
    const by = 'BodyParts3D · © The Database Center for Life Science · CC BY 4.0';
    label(space, base + 80 * r, by, '#a5bed4', 14, w * 0.625);
    label(
      end,
      base + 80 * r,
      t('표준 인체 · 모의값 · 진단용 아님', 'Reference body · simulation only'),
      '#b4cfe2',
      15,
      w * 0.32,
      'right',
    );
    return out;
  }

  function create(root, t, toast) {
    const el = (id) => root.querySelector('#' + id);
    const text = (id) => clean(el(id)?.textContent);
    const btn = (k) => root.querySelector('[data-w=mv-' + k + ']');
    const hd = btn('hd');
    const marks = [el('wmv-scale-a'), el('wmv-scale-b')];
    let enabled = false,
      requested = false,
      last = null;
    function set(v, download = false) {
      enabled = !!v;
      requested = download;
      hd.setAttribute('aria-pressed', String(enabled));
      root.dataset.hd = String(enabled);
      last = null;
      for (const m of marks) m.hidden = true;
    }
    function describe(ctx, columns) {
      const { clock, layer, passage, bite, trace } = ctx;
      const phase = text('wmv-phase'),
        sub = text('wmv-time');
      let time = clock;
      if (passage) time += '  /  ' + t('식도 ', 'Transit ') + sub;
      else if (bite) time += '  /  ' + t('한입 ', 'Bite ') + sub;
      else if (ctx.liquid) time += '  /  ' + t('물 ', 'Water ') + sub;
      else if (trace) time += '  /  ' + t('모의 표식 경로', 'Model tracer');
      const panes = ['a', 'b'].slice(0, columns).map((k, i) => {
        const name = text('wcmp-' + k + '-title');
        const label =
          (columns === 1 ? '' : k.toUpperCase() + '   ') + (columns === 1 ? layer : name || layer);
        if (trace)
          return {
            title: label + '  ·  ' + phase,
            note: t('모의 표식  ', 'Model tag  ') + text('wbt-' + k + '-amount'),
          };
        if (passage)
          return {
            title: [name, ctx.order].filter(Boolean).join(' · '),
            note: text(i ? 'wbite-gap' : 'wbite-which'),
          };
        if (ctx.liquid) return { title: label, note: text('wsip-' + k.toUpperCase()) };
        if (ctx.urinary) return { title: label, note: text('wdr-' + k + '-volume') };
        if (ctx.split) {
          const sides = Array.from(el('wms-tools').querySelectorAll('select')).map((v) =>
            clean(v.selectedOptions[0]?.textContent),
          );
          const combined = sides.filter(Boolean).join(' / ');
          return { title: columns === 1 ? combined : label, note: columns === 1 ? phase : combined };
        }
        if (bite)
          return {
            title: [name, i ? '' : layer].filter(Boolean).join(' · '),
            note: text(i ? 'wbite-gap' : 'wbite-which'),
          };
        const metric =
          columns === 2 ? [text('wcmp-' + k + '-value'), text('wcmp-' + k + '-unit')].join(' ').trim() : '';
        return {
          title: label,
          note: columns === 1 ? phase : metric ? text('wcmp-quantity') + '   ' + metric : layer,
        };
      });
      const overlay = trace ? root.querySelector('#wbt-overlay canvas') : null;
      return { time, panes, top: ctx.top, bottom: ctx.bottom, height: ctx.height, overlay };
    }
    function failed() {
      toast(
        t(
          '3D 장면을 저장할 수 없습니다. 화면 크기를 줄여 다시 시도해 주세요.',
          'Could not save this view. Try a smaller window.',
        ),
      );
    }
    function download(source, ctx) {
      try {
        const plate = render(source, describe(ctx, source.scales.length), t);
        const file = 'body-' + ctx.clock.replace(/[^0-9]/g, '') + '.png';
        plate.toBlob((blob) => {
          if (!blob) return failed();
          const link = document.createElement('a');
          link.download = file;
          link.href = URL.createObjectURL(blob);
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        }, 'image/png');
      } catch (e) {
        failed();
      }
    }
    function finish(source, ctx) {
      if (!enabled) return;
      if (!source) {
        // Dragging, trajectory playback and frame interpolation use a much
        // smaller drawing buffer. Hide stale scales until the view settles.
        for (const m of marks) if (!m.hidden) m.hidden = true;
        last = null;
        return;
      }
      const { canvas, scales } = source;
      const factor = root.clientWidth / canvas.width;
      const col = root.clientWidth / scales.length;
      const bars = scales.map((scale) => ruler(scale * factor, Math.min(col * 0.23, 98)));
      for (const [i, m] of marks.entries()) {
        const bar = bars[i];
        m.hidden = !bar;
        if (!bar) continue;
        m.style.width = bar.pixels + 'px';
        m.textContent = bar.text;
      }
      last = { width: canvas.width, height: canvas.height, bars };
      if (requested) {
        requested = false;
        download(source, ctx);
      }
    }
    return {
      set,
      finish,
      show: () => enabled,
      info: () => ({ enabled, frame: last }),
    };
  }
  S.MotionPlate = Object.freeze({ create, ruler });
})(globalThis.HWMStudio);
