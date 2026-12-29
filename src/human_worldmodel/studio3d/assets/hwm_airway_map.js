/* Anterior locator. Project the five atlas lobe meshes once and apply
 * the same piecewise stretch as the central graph to the inset image. */
(function (S) {
  'use strict';
  const R = S.AirwayRoutes;
  const width = 300,
    height = 320,
    top = 201,
    anchor = 155;
  function lobes(model) {
    const canvas = document.createElement('canvas');
    const W = (canvas.width = 2 * width),
      H = (canvas.height = 2 * height);
    const ctx = canvas.getContext('2d'),
      image = ctx.createImageData(W, H);
    const depths = new Float32Array(W * H).fill(-1);
    for (const { id, batch } of model.meshes.slice(0, 5)) {
      const { positions: p, normals: n, indices: f } = batch.geometry;
      const tint = S.ExpirationTracers.ink[id]
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16));
      for (let k = 0; k < f.length; k += 3) {
        const a = 3 * f[k],
          b = 3 * f[k + 1],
          c = 3 * f[k + 2];
        const x = W * 0.5 + 2000 * p[a] - 0.5,
          y = 2 * (top + 1300) - 2000 * p[a + 1] - 0.5;
        const u = 2000 * (p[b] - p[a]),
          v = 2000 * (p[a + 1] - p[b + 1]);
        const m = 2000 * (p[c] - p[a]),
          q = 2000 * (p[a + 1] - p[c + 1]);
        const det = u * q - v * m;
        if (Math.abs(det) < 1e-7) continue;
        const left = Math.max(0, Math.ceil(x + Math.min(0, u, m))),
          right = Math.min(W - 1, Math.floor(x + Math.max(0, u, m)));
        const first = Math.max(0, Math.ceil(y + Math.min(0, v, q))),
          last = Math.min(H - 1, Math.floor(y + Math.max(0, v, q)));
        for (let j = first; j <= last; j++)
          for (let i = left; i <= right; i++) {
            const t = ((i - x) * q - (j - y) * m) / det,
              s = ((j - y) * u - (i - x) * v) / det,
              r = 1 - s - t;
            if (r < 0 || s < 0 || t < 0) continue;
            const index = W * j + i,
              d = r * p[a + 2] + t * p[b + 2] + s * p[c + 2];
            if (d < depths[index]) continue;
            depths[index] = d;
            const nz = r * n[a + 2] + t * n[b + 2] + s * n[c + 2];
            const ny = r * n[a + 1] + t * n[b + 1] + s * n[c + 1];
            const shade = 0.68 + 0.2 * ny + 0.18 * (1 - nz) + 0.8 * d;
            for (let e = 0; e < 3; e++) image.data[index * 4 + e] = (14 + 0.79 * tint[e]) * shade;
            image.data[index * 4 + 3] = 125;
          }
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
  function create(model, tree) {
    const shell = lobes(model),
      p = new Float32Array(3 * tree.nodes.length);
    let box;
    function draw(ctx, cam, path, w, h) {
      if (h < 152 || w < 246) {
        box = null;
        return;
      }
      const size = Math.floor(Math.min(w * 0.26, h * 0.322, 165)),
        hh = Math.round(size * 1.17);
      const right = w - Math.min(13, w * 0.022),
        left = right - size,
        y = Math.min(14, h * 0.028);
      box = { left, y, right, bottom: y + hh, size };
      const u = size / 356,
        cx = (right + left) * 0.5,
        cy = y + hh * 0.5 + 3;
      const { scale: r, vertical: s } = cam.transform;
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(left, y, size, hh, 12);
      else ctx.rect(left, y, size, hh);
      ctx.fillStyle = 'rgba(4,15,28,.75)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#c5f6ff45';
      ctx.stroke();
      ctx.clip();
      const Y = (v) => cy - u * (v > anchor ? v : anchor + (v - anchor) * s);
      const X = (v) => cx + v * r * u;
      const cut = top - anchor,
        a = X(-width / 2),
        length = width * r * u;
      ctx.drawImage(shell, 0, 0, 2 * width, 2 * cut, a, Y(top), length, cut * u + 0.1);
      ctx.drawImage(
        shell,
        0,
        2 * cut,
        2 * width,
        2 * (height - cut),
        a,
        Y(anchor),
        length,
        (height - cut) * s * u,
      );
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#c3d7e197';
      ctx.lineWidth = Math.max(0.46, u * 1.45);
      ctx.beginPath();
      for (const v of tree.nodes) {
        const j = v.id * 3,
          k = v.up * 3;
        p[j] = X(v.x);
        p[j + 1] = Y(v.y - 1300);
        if (v.up < 0) continue;
        ctx.moveTo(p[k], p[k + 1]);
        ctx.lineTo(p[j], p[j + 1]);
      }
      ctx.stroke();
      ctx.lineWidth = 1 + u * 3.1;
      ctx.strokeStyle = '#ffce83';
      ctx.beginPath();
      for (const i of path.ids) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
      ctx.stroke();
      const x = cx + cam.eye[0] * u,
        y0 = cy - cam.eye[1] * u;
      ctx.fillStyle = '#d4e7f0';
      ctx.font = '600 ' + Math.max(9, 0.078 * size) + 'px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('R', left + size * 0.14, y + size * 0.16);
      ctx.fillText('L', right - size * 0.14, y + size * 0.16);
      ctx.translate(x, y0);
      if (Math.hypot(cam.front[0], cam.front[1]) > 0.15) {
        ctx.rotate(Math.atan2(-cam.front[1], cam.front[0]));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 12 + size * 0.061, -0.53, 0.53);
        ctx.closePath();
        ctx.fillStyle = '#ffefae9e';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 2.4 + 0.014 * size, 0, 2 * Math.PI);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#132134';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return box;
    }
    function pick(x, y) {
      if (!box || x < box.left || x > box.right || y < box.y || y > box.bottom) return null;
      return R.nearest(tree, p, x, y, Math.max(10, 0.07 * box.size)) || false;
    }
    return { draw, pick };
  }
  S.AirwayMap = Object.freeze({ create });
})(globalThis.HWMStudio);
