/* Orthographic tilt table in metres. The chassis stays in world space.
 * The mattress, atlas and landmarks share one rigid transform about a hinge.
 * Positive depth points towards the viewer. */
(function (S) {
  'use strict';
  const DEG = Math.PI / 180,
    floor = -1.035,
    offset = 0.165;
  const { sin, cos, abs, min, max } = Math;
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
  const norm = (p) => p.map((x) => x / (Math.hypot(...p) || 1));
  const signs = [-1, 1];
  const corners = (x, y, z) =>
    signs.flatMap((a) => signs.flatMap((b) => signs.map((c) => [x * a, y * b, z * c])));
  function camera(w, h, degree, view) {
    const a = degree * DEG,
      yaw = view.yaw,
      e = view.pitch;
    const right = [cos(yaw), 0, -sin(yaw)],
      up = [-sin(yaw) * sin(e), cos(e), -cos(yaw) * sin(e)],
      near = cross(right, up);
    const rotate = (p) => [dot(p, right), dot(p, up), dot(p, near)];
    const width = [0, 0, -1],
      long = [-cos(a), sin(a), 0],
      front = [sin(a), cos(a), 0];
    const local = ([x, y, z]) => [
      front[0] * (z + offset) + long[0] * y,
      front[1] * (z + offset) + long[1] * y,
      -x,
    ];
    const basis = [...rotate(width), ...rotate(long), ...rotate(front)];
    // Include the inclined plate, tips, wheels and full chassis in the fit.
    const cloud = [
      ...corners(0.363, 0.928, 0.15).map(local),
      ...corners(0.675, 0.087, 0.309).map((v) => add(v, [-0.125, floor + 0.087, 0])),
    ].map(rotate);
    const bounds = (i) => {
      const b = cloud.map((p) => p[i]);
      return [max(...b) - min(...b), 0.5 * (min(...b) + max(...b))];
    };
    const [span, cx] = bounds(0),
      [rise, cy] = bounds(1);
    const scale = min((w - min(52, w * 0.095)) / span, (h - 22) / rise) * view.zoom;
    const project = (r) => [w / 2 + (r[0] - cx) * scale, h / 2 - (r[1] - cy) * scale, r[2]];
    const world = (p) => project(rotate(p));
    const table = (p) => world(local(p));
    const origin = rotate(local([0, 0, 0]));
    const body = {
      yaw: 0,
      pitch: 0,
      basis,
      x: origin[0] - cx,
      y: origin[1] - cy,
      zoom: scale / min(w / 0.795, h / 1.825),
    };
    return { body, scale, world, table, near, w, h, degree, local };
  }
  function brush(canvas, w, h) {
    const d = Math.min(2.6, Math.max(1.65, window.devicePixelRatio || 1));
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }
  function path(ctx, points) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
  }
  function stroke(ctx, pts, color, width = 1) {
    path(ctx, pts);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function shadow(ctx, p, a, b, color) {
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.transform(a[0] - p[0], a[1] - p[1], b[0] - p[0], b[1] - p[1], 0, 0);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(2,9,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const steel = [130, 159, 177],
    light = [195, 217, 226],
    dark = [41, 59, 74],
    brace = [75, 106, 126],
    ice = [53, 218, 201],
    pad = [32, 65, 83];
  const tint = (rgb, f, p = 0) => 'rgb(' + rgb.map((v) => Math.round(min(255, v * f + p))).join(',') + ')';
  function paint(ctx, c, foreground) {
    const { scale: m, world: W, table: T, near, local } = c;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Ground plane with 25 cm graduations, stationary contact shadows.
    for (let k = -11; k <= 11; k++) {
      const coord = k / 4;
      const colour = k % 4 ? '#7aa5c211' : '#93c4dc1c';
      stroke(ctx, [W([-3, floor, coord]), W([3, floor, coord])], colour, 0.7);
      stroke(ctx, [W([coord, floor, -3]), W([coord, floor, 3])], colour, 0.7);
    }
    shadow(ctx, W([-0.12, floor, 0]), W([1.22, floor, 0]), W([-0.12, floor, 0.77]), '#010710ee');
    // Hard-surface geometry. Shade world-space face normals and sort the
    // visible polygons within each assembly, including the rounded side walls.
    let faces = [];
    const key = norm([-0.55, 0.86, 0.62]),
      shine = norm(add(near, key));
    function face(points, base) {
      const n = norm(cross(add(points[1], points[0], -1), add(points[2], points[0], -1)));
      if (dot(n, near) < 0.00001) return;
      const v = points.map(W),
        z = v.reduce((s, q) => s + q[2], 0) / v.length;
      const f = 0.55 + 0.47 * max(0, dot(n, key)) + 0.085 * n[1];
      const glint = (base === pad ? 10 : 44) * max(0, dot(n, shine)) ** 14;
      faces.push({ v, z, base, f, glint });
    }
    function finish() {
      faces.sort((a, b) => a.z - b.z);
      for (const { v, base, f, glint } of faces) {
        path(ctx, v);
        ctx.closePath();
        const minY = min(...v.map((p) => p[1])),
          maxY = max(...v.map((p) => p[1]));
        const g = ctx.createLinearGradient(0, minY, 0, maxY + 0.1);
        g.addColorStop(0, tint(base, f * 1.09, glint + 6));
        g.addColorStop(1, tint(base, f * 0.88, glint));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = tint(base, f * 1.12, glint + 6);
        ctx.lineWidth = 0.47;
        ctx.stroke();
      }
      faces = [];
    }
    function hull(a, b, clr) {
      face([...a].reverse(), clr);
      face(b, clr);
      a.forEach((v, i) => {
        const j = (i + 1) % a.length;
        face([v, a[j], b[j], b[i]], clr);
      });
    }
    function box(center, dims, clr, P = (x) => x, r = 0) {
      const [x, y, z] = dims.map((v) => 0.5 * v);
      const ring = [];
      if (r) {
        for (let i = 0; i < 4; i++)
          for (let k = 0; k <= 4; k++) {
            const a = ((i + k / 4) * Math.PI) / 2;
            ring.push([
              (i === 1 || i === 2 ? -1 : 1) * (x - r) + r * cos(a),
              (i >= 2 ? -1 : 1) * (y - r) + r * sin(a),
            ]);
          }
      } else ring.push([-x, -y], [x, -y], [x, y], [-x, y]);
      const end = (t) => ring.map(([u, v]) => P(add(center, [u, v, t])));
      hull(end(-z), end(z), clr);
    }
    function tube(a, b, r, clr, K = 14) {
      const axis = norm(add(b, a, -1)),
        u = norm(cross(axis, abs(axis[1]) < 0.82 ? [0, 1, 0] : [1, 0, 0])),
        v = cross(axis, u);
      const end = (p) =>
        Array.from({ length: K }, (_, j) => {
          const q = (j * Math.PI * 2) / K;
          return add(add(p, u, r * cos(q)), v, r * sin(q));
        });
      hull(end(a), end(b), clr);
    }
    // Casters, cross members and the hydraulic lift.
    const axles = [-0.686, 0.43];
    for (const sx of axles)
      for (const j of signs) {
        const sy = floor + 0.044,
          sz = j * 0.254;
        shadow(ctx, W([sx, floor, sz]), W([sx + 0.112, floor, sz]), W([sx, floor, sz + 0.075]), '#01050ad6');
        tube([sx, sy, sz - 0.021], [sx, sy, sz + 0.021], 0.044, dark, 18);
        tube([sx, sy, sz - 0.024], [sx, sy, sz + 0.024], 0.025, steel);
        tube([sx, sy, sz - 0.026], [sx, sy, sz + 0.026], 0.01, brace);
        box([sx, sy + 0.043, sz], [0.028, 0.061, 0.033], steel);
      }
    finish();
    for (const x of axles) box([x, floor + 0.125, 0], [0.094, 0.06, 0.59], steel);
    box([-0.129, floor + 0.124, 0], [1.22, 0.075, 0.23], brace);
    box([-0.151, floor + 0.168, 0], [1.03, 0.022, 0.19], light);
    box([-0.23, floor + 0.22, 0], [0.382, 0.1, 0.224], steel);
    box([-0.23, floor + 0.274, 0], [0.32, 0.011, 0.237], dark);
    finish();
    for (const j of signs) {
      const arm = j * 0.094;
      tube([-0.32, floor + 0.263, arm], [-0.15, -0.322, arm], 0.05, brace);
      tube([-0.16, -0.354, arm], [-0.015, -0.036, arm], 0.031, light);
      tube([-0.51, floor + 0.17, arm], [-0.3, -0.614, arm], 0.024, dark);
      tube([-0.3, -0.614, arm], [-0.124, -0.359, arm], 0.014, steel);
      tube([-0.071, -0.11, arm], [0.124, floor + 0.18, arm], 0.026, steel);
    }
    tube([0, 0, -0.21], [0, 0, 0.21], 0.082, dark, 24);
    tube([0, 0, -0.23], [0, 0, 0.23], 0.058, light, 24);
    tube([0, 0, -0.235], [0, 0, 0.235], 0.035, brace, 24);
    tube([0, 0, -0.24], [0, 0, 0.24], 0.012, ice);
    finish();
    box([0, 0, -0.221], [0.365, 1.46, 0.073], brace, local, 0.036);
    for (const j of signs) box([j * 0.304, 0, -0.194], [0.042, 1.655, 0.06], steel, local, 0.012);
    finish();
    box([0, 0.014, -0.181], [0.7, 1.805, 0.044], light, local, 0.045);
    finish();
    box([0, 0.014, -0.154], [0.694, 1.793, 0.014], dark, local, 0.045);
    finish();
    box([0, 0.014, -0.129], [0.672, 1.788, 0.044], pad, local, 0.049);
    finish();
    // Inlaid scale, stitched edge, contact shade and a contoured headrest.
    path(
      ctx,
      [
        [0, -0.864, -0.106],
        [0.306, -0.864, -0.106],
        [0.334, -0.835, -0.106],
        [0.334, 0.865, -0.106],
        [0.301, 0.905, -0.106],
        [-0.301, 0.905, -0.106],
        [-0.334, 0.865, -0.106],
        [-0.334, -0.835, -0.106],
        [-0.306, -0.864, -0.106],
      ].map(T),
    );
    ctx.save();
    ctx.clip();
    const highlight = ctx.createLinearGradient(
      ...T([-0.33, 0, -0.106]).slice(0, 2),
      ...T([0.33, 0, -0.106]).slice(0, 2),
    );
    ['#63b4cd34', '#0f2437cb', '#091b30e1', '#15283ab0', '#79a4b637'].forEach((v, i) =>
      highlight.addColorStop(i / 4, v),
    );
    ctx.fillStyle = highlight;
    ctx.fillRect(0, 0, c.w, c.h);
    for (const [x, y, rx, ry] of [
      [0, 0.224, 0.31, 0.69],
      [0, 0.635, 0.139, 0.203],
      ...[1, -1].flatMap((z) => [
        [z * 0.112, -0.47, 0.133, 0.64],
        [z * 0.235, 0.18, 0.077, 0.47],
      ]),
    ]) {
      shadow(ctx, T([x, y, -0.104]), T([x + rx, y, -0.104]), T([x, y + ry, -0.104]), '#01080ff0');
    }
    for (const j of signs) {
      stroke(ctx, [T([j * 0.324, -0.871, -0.105]), T([j * 0.324, 0.873, -0.105])], '#9ec4cf61', 0.75);
      for (let i = -33; i < 34; i++)
        stroke(
          ctx,
          [T([0.32 * j, i * 0.025, -0.103]), T([(i % 4 ? 0.311 : 0.299) * j, i * 0.025, -0.103])],
          i % 4 ? '#9ecfda6a' : '#b2e6ebcd',
          i % 4 ? 0.55 : 0.9,
        );
    }
    ctx.restore();
    box([0, 0.746, -0.094], [0.289, 0.257, 0.029], [46, 84, 101], local, 0.043);
    finish();
    shadow(ctx, T([0, 0.75, -0.077]), T([0.158, 0.75, -0.077]), T([0, 0.858, -0.077]), '#061a28ec');
    for (const j of signs) {
      for (const y of [0.535, -0.34]) {
        box([j * 0.349, y, -0.147], [0.036, 0.143, 0.061], brace, local, 0.01);
        box([j * 0.349, y, -0.114], [0.038, 0.061, 0.009], ice, local, 0.005);
      }
      tube(local([j * 0.369, -0.34, -0.153]), local([j * 0.369, 0.535, -0.153]), 0.011, light, 10);
    }
    finish();
    // The entire plate is behind the sole plane. Only composite it over
    // the atlas if the sightline reaches this plane from the foot end.
    if (c.body.basis[5] < 0) ctx = foreground;
    box([0, -0.877, -0.019], [0.537, 0.033, 0.352], steel, local, 0.012);
    finish();
    if (c.body.basis[5] < 0) return;
    for (let i = -8; i < 9; i++) {
      stroke(
        ctx,
        [T([0.028 * i, -0.859, -0.116]), T([0.028 * i, -0.859, 0.125])],
        '#354f61',
        max(0.8, 0.006 * m),
      );
    }
  }
  const marks = [
    [0, 1.59, 0.034],
    [0.02, 1.303, 0.034],
    [0.086, 0.095, 0.034],
  ];
  const delta = (i) => marks[i][1] - marks[1][1];
  const point = (cam, i) => {
    const [x, y, z] = marks[i];
    return cam.table([x, y - 0.86, z]);
  };
  function pointers(ctx, c, t, reading) {
    const { w, h } = c;
    const head = point(c, 0),
      heart = point(c, 1),
      foot = point(c, 2);
    // Attach labels to the same points as the atlas. Stack the two captions
    // in opposite corners for narrow screens or a nearly horizontal view.
    const small = w < 385;
    for (const [i, P] of [
      [0, head],
      [2, foot],
      [1, heart],
    ]) {
      const [x, y] = P;
      const color = ['#80e6fa', '#ff927e', '#efc17d'][i];
      const v = S.TiltModel.column(c.degree, delta(i));
      const nearZero = Math.abs(v.mmHg) < 0.05;
      const rise = Math.round(v.cm);
      const label =
        [t('머리', 'Head'), t('심장', 'Heart'), t('발목', 'Ankle')][i] +
        (i === 1 ? '' : ' ' + (rise > 0 ? '+' : '') + rise + ' cm');
      const value =
        i === 1
          ? Math.round(reading) + ' bpm'
          : (nearZero ? '0' : (v.mmHg > 0 ? '+' : '−') + abs(v.mmHg).toFixed(1)) + ' mmHg';
      if (i === 1 && small) continue;
      const side = i === 1 ? (head[0] < foot[0] ? 1 : -1) : (i === 0) === head[0] < foot[0] ? -1 : 1;
      const dx = side === 1 ? w - 10 : 10;
      const end = side === 1 ? w - (small ? 71 : 83) : small ? 71 : 83;
      const ly =
        i === 1
          ? min(h - 92, max(92, y))
          : i === 0
            ? max(24, min(h * 0.32, y - 36))
            : min(h - 24, max(0.72 * h, y + 38));
      const my = ly + (i === 2 ? 19 : -19);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      stroke(
        ctx,
        [
          [x, y],
          [end, my],
          [dx, my],
        ],
        color + 'aa',
        1,
      );
      ctx.fillStyle = '#071b28';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(x, y, 3.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = side === 1 ? 'right' : 'left';
      ctx.font = '600 ' + (small ? 10 : 11) + 'px system-ui,sans-serif';
      ctx.shadowColor = '#041422';
      ctx.shadowBlur = 4;
      ctx.fillStyle = color;
      ctx.fillText(label, dx, ly - 4);
      ctx.font = '600 ' + (small ? 10 : 12) + 'px system-ui,sans-serif';
      ctx.fillStyle = '#e8f5ff';
      ctx.fillText(value, dx, ly + 11);
      ctx.shadowBlur = 0;
    }
  }
  S.TiltRig = Object.freeze({ camera, brush, paint, pointers, point, delta });
})(globalThis.HWMStudio);
