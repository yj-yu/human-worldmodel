/* Orthogonal fluorescence sections. Only nearest-bin values are displayed.
 * The crosshair gap leaves the actual sample visible. Rings and diamonds
 * are projections of 3D points and are separate from the intensity layer. */
(function (S) {
  'use strict';
  const I = S.Islet,
    Q = S.IsletSections;
  const colors = ['#55ecdd', '#ffb348', '#ff7eb5', '#c5adff'];
  const axes = ['X', 'Y', 'Z'];
  // Additive display palette. The inspector always reports the unscaled bytes.
  const tint = [
    [0.12, 1.07, 1.05],
    [1.91, 1.06, 0.18],
    [1.48, 0.45, 0.91],
    [0.54, 0.42, 0.9],
  ];
  function colorTable(channels, gain) {
    return channels.map((on, c) => {
      const lut = new Float32Array(256 * 3);
      if (on)
        for (let i = 1; i <= 255; i++) for (let k = 0; k < 3; k++) lut[i * 3 + k] = tint[c][k] * i * gain;
      return lut;
    });
  }
  function paint(target, pane, layout, cell, g, lut) {
    const { width: w, height: h } = target;
    const rows = new Int32Array(h),
      cols = new Int32Array(w);
    const { unit, start } = layout;
    const { u, v } = pane;
    const map = (arr, k, dim) => {
      for (let i = 0; i < arr.length; i++) {
        const physical = start[k] + (dim * (i + 0.5)) / arr.length / unit;
        arr[i] = Math.min(g.size[k] - 1, Math.max(0, Math.floor(g.edge(physical, k))));
      }
    };
    map(rows, v, pane.h);
    map(cols, u, pane.w);
    const pixel = target.data;
    const [a, b, c, d] = lut;
    const pos = cell.slice();
    // A cached reader returns one packed 32-bit word in display channel order.
    const read = g.reader();
    for (let y = 0, i = 0; y < h; y++) {
      pos[v] = rows[y];
      let old = -1;
      for (let x = 0; x < w; x++, i += 4) {
        if (cols[x] === old) {
          pixel[i] = pixel[i - 4];
          pixel[i + 1] = pixel[i - 3];
          pixel[i + 2] = pixel[i - 2];
          pixel[i + 3] = 255;
          continue;
        }
        old = pos[u] = cols[x];
        const signal = read(pos[0], pos[1], pos[2]);
        const l = 3 * (signal & 255),
          m = 3 * ((signal >>> 8) & 255),
          n = 3 * ((signal >>> 16) & 255),
          q = 3 * (signal >>> 24);
        const red = a[l] + b[m] + c[n] + d[q];
        const green = a[l + 1] + b[m + 1] + c[n + 1] + d[q + 1];
        const blue = a[l + 2] + b[m + 2] + c[n + 2] + d[q + 2];
        // Compress highlights together so overlaps keep their hues.
        const tone = 1 / Math.sqrt(1 + (Math.max(red, green, blue) / 240) ** 2);
        pixel[i] = 3 + tone * red;
        pixel[i + 1] = 9 + tone * green;
        pixel[i + 2] = 15 + tone * blue;
        pixel[i + 3] = 255;
      }
    }
  }
  function overlay(ctx, pane, layout, state) {
    const { x, y, w, h, name, u, v, project } = pane;
    const { probe, anchor, showTrace } = state;
    const [cx, cy] = project(probe.site);
    const compact = layout.size < 420;
    const s = compact ? 4 : 7;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.lineWidth = 1;
    ctx.shadowColor = '#010711';
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(Math.max(x, cx - s), cy);
    ctx.moveTo(Math.min(x + w, cx + s), cy);
    ctx.lineTo(x + w, cy);
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, Math.max(y, cy - s));
    ctx.moveTo(cx, Math.min(y + h, cy + s));
    ctx.lineTo(cx, y + h);
    ctx.strokeStyle = '#ccf7ff94';
    ctx.stroke();
    function link(point, color, diamond) {
      const [ax, ay] = project(point);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      if (diamond) {
        const r = compact ? 3 : 5;
        ctx.moveTo(ax, ay - r);
        ctx.lineTo(ax + r, ay);
        ctx.lineTo(ax, ay + r);
        ctx.lineTo(ax - r, ay);
        ctx.closePath();
      } else ctx.arc(ax, ay, s, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (showTrace) link(probe.trace.point, colors[3], true);
    if (anchor) link(anchor.site, '#ffc870', false);
    ctx.beginPath();
    ctx.arc(cx, cy, s, 0, Math.PI * 2);
    ctx.strokeStyle = '#efffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Move the label to the opposite corner if it would cover the probe.
    const small = Math.min(w, h) < 83 || compact;
    const label = name + (u === 0 && v === 1 ? '   ' + (probe.cell[2] + 1) + ' / 68' : '');
    ctx.font = '600 ' + (small ? '10' : '12') + 'px system-ui,sans-serif';
    const dx = small ? 5 : 10;
    const width = ctx.measureText(label).width + 10;
    const height = small ? 16 : 20;
    const left = x + dx;
    const top = cy < y + dx + height + 9 && cx < left + width + 9 ? y + h - height - dx : y + dx;
    ctx.fillStyle = '#061724dc';
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = '#e8faff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, left + 5, top + height / 2);
    ctx.restore();
    ctx.strokeStyle = '#284153';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  function scale(ctx, view) {
    const { offset, unit, size } = view;
    const room = size - offset;
    const length = [1, 2, 5, 10, 20, 50].filter((d) => unit * d <= room * 0.78).at(-1) || 1;
    const cx = offset + room / 2,
      cy = cx,
      width = unit * length;
    ctx.save();
    ctx.fillStyle = '#102131';
    ctx.fillRect(offset, offset, room, room);
    ctx.strokeStyle = '#dff9ff';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx - width / 2, cy - 7);
    ctx.lineTo(cx - width / 2, cy - 2);
    ctx.lineTo(cx + width / 2, cy - 2);
    ctx.lineTo(cx + width / 2, cy - 7);
    ctx.stroke();
    ctx.font = '500 ' + (room < 56 ? 9 : room < 90 ? 11 : 13) + 'px system-ui,sans-serif';
    ctx.fillStyle = '#dff9ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(length + ' µm', cx, cy + 9);
    ctx.restore();
  }
  function renderer(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const cache = [];
    function draw(layout, state) {
      const { size } = layout;
      // Render one texel per physical sample or more, then let the canvas
      // antialias small overviews. A plane changes only along its normal.
      const dpr = Math.max(1, Math.min(2, devicePixelRatio || 1));
      const w = Math.round(size * dpr);
      if (canvas.width !== w || canvas.height !== w) {
        canvas.width = w;
        canvas.height = w;
      }
      ctx.setTransform(w / size, 0, 0, w / size, 0, 0);
      ctx.fillStyle = '#06121e';
      ctx.fillRect(0, 0, size, size);
      const { probe, grid, channels, gain } = state;
      const lut = colorTable(channels, gain);
      layout.panes.forEach((p, i) => {
        const n = 3 - p.u - p.v;
        const minRes = grid === Q.grid ? I.widths[100] : S.IsletData.nativePitch[0];
        const res = Math.max(dpr, 1 / (minRes * layout.unit));
        const width = Math.ceil(p.w * res);
        const height = Math.ceil(p.h * res);
        const key = [
          width,
          height,
          layout.start[p.u],
          layout.start[p.v],
          layout.unit,
          probe.cell[n],
          gain,
          ...channels,
        ].join(':');
        let tile = cache[i];
        if (!tile || tile.key !== key || tile.grid !== grid) {
          const frame = tile?.frame || document.createElement('canvas');
          if (frame.width !== width) frame.width = width;
          if (frame.height !== height) frame.height = height;
          const pen = frame.getContext('2d');
          const target =
            tile?.target?.width === width && tile.target.height === height
              ? tile.target
              : pen.createImageData(width, height);
          paint(target, p, layout, probe.cell, grid, lut);
          pen.putImageData(target, 0, 0);
          tile = cache[i] = { frame, key, grid, target };
        }
        ctx.drawImage(tile.frame, p.x, p.y, p.w, p.h);
        overlay(ctx, p, layout, state);
      });
      scale(ctx, layout);
    }
    return { draw };
  }
  S.IsletSectionsRender = Object.freeze({ renderer, paint, colors, colorTable, axes });
})(globalThis.HWMStudio);
