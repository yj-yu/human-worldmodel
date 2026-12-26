/* Native-pitch volumes are local windows of the measured field. Origin,
 * extent and probe coordinates stay in the coordinate system of the stack. */
(function (S) {
  'use strict';
  const I = S.Islet,
    D = S.IsletData,
    Q = S.IsletSections;
  const side = 256;
  function build(g, site) {
    if (!g?.native) throw new RangeError('Select the native display grid first');
    const pitch = D.nativePitch[0];
    const shape = [side, side, g.size[2]];
    const center = Q.locate(site, g);
    const start = center.map((x, k) => (k === 2 ? 0 : Math.max(0, Math.min(x - side / 2, g.size[k] - side))));
    const origin = start.map((x, k) => x * D.nativePitch[k]);
    const span = shape.map((x, k) => x * D.nativePitch[k]);
    const axis = (k) => Float64Array.from({ length: side }, (_, j) => g.center(start[k] + j, k));
    const xs = axis(0),
      ys = axis(1);
    const widths = new Float64Array(side).fill(pitch);
    const count = side * side * shape[2];
    const rgba = new Uint8Array(count * 4),
      vessel = new Uint8Array(count);
    const lookup = g.reader(),
      field = I.field();
    const cols = Int32Array.from(xs, (x) => Math.floor(I.coordinate(x)));
    const rows = Int32Array.from(ys, (y) => Math.floor(I.coordinate(y)));
    for (let z = 0, i = 0; z < shape[2]; z++) {
      for (let y = 0; y < side; y++) {
        const base = (z * D.size[1] + rows[y]) * D.size[0];
        for (let x = 0; x < side; x++, i++) {
          const pix = lookup(x + start[0], y + start[1], z);
          rgba[4 * i] = pix;
          rgba[4 * i + 1] = pix >>> 8;
          rgba[4 * i + 2] = pix >>> 16;
          // Both types of annotations retain their original grid.
          rgba[4 * i + 3] = field.rgba[4 * (base + cols[x]) + 3];
          vessel[i] = pix >>> 24;
        }
      }
    }
    const midpoint = origin.map((x, k) => x + 0.5 * span[k]);
    function ij(x, y) {
      return [Math.floor(x / pitch) - start[0], Math.floor(y / pitch) - start[1]];
    }
    return { shape, origin, span, xs, ys, widths, start, midpoint, rgba, vessel, ij };
  }
  function camera(data, channel, depth) {
    return {
      ...I.home(),
      local: true,
      focus: data.midpoint.slice(),
      yaw: -0.38,
      pitch: 0.44,
      region: 0,
      channels: channel.slice(),
      depth,
    };
  }
  function outline(canvas, f, data, v, anchor, selected) {
    const pen = canvas.getContext('2d');
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(f.width * ratio),
      height = Math.round(f.height * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    pen.setTransform(width / f.width, 0, 0, height / f.height, 0, 0);
    pen.clearRect(0, 0, f.width, f.height);
    const corner = (i, z) =>
      f.point([data.origin[0] + (i & 1) * data.span[0], data.origin[1] + ((i >> 1) & 1) * data.span[1], z]);
    function line(a, b, color, w = 1) {
      pen.strokeStyle = color;
      pen.lineWidth = w;
      pen.beginPath();
      pen.moveTo(a[0], a[1]);
      pen.lineTo(b[0], b[1]);
      pen.stroke();
    }
    const near = '#aadcef67',
      far = '#94ccdf38';
    for (let i = 0; i < 4; i++) {
      const top = corner(i, 0),
        bottom = corner(i, data.span[2]);
      line(top, bottom, top[2] < 0 ? near : far);
      for (const j of [1, 2])
        if (!(i & j)) {
          const a = corner(i + j, 0),
            b = corner(i + j, data.span[2]);
          line(top, a, near);
          line(bottom, b, far);
          if (v.slab) line(corner(i, v.depth + 0.5), corner(i + j, v.depth + 0.5), '#ffca7aa0', 1.3);
        }
    }
    // Do not project anchors outside the physical crop or clipped slab.
    if (
      anchor &&
      anchor.site[2] >= f.near &&
      anchor.site[2] < f.far &&
      anchor.site.every((x, i) => x >= data.origin[i] && x < data.origin[i] + data.span[i])
    ) {
      const p = f.point(anchor.site);
      pen.strokeStyle = '#ffca7a';
      pen.lineWidth = 1.3;
      pen.beginPath();
      pen.arc(p[0], p[1], 6, 0, Math.PI * 2);
      pen.stroke();
      if (selected) {
        pen.setLineDash([4, 4]);
        line(p, f.point(selected.site), '#ffca7a', 1.3);
        pen.setLineDash([]);
      }
    }
  }
  S.IsletCrop = Object.freeze({ build, camera, side, outline });
})(globalThis.HWMStudio);
