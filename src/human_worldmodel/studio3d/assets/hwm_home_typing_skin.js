/* At the knuckles one palm loop opens into four finger loops. Each
 * neighbouring pair shares three web vertices. All coordinates here
 * are in the seated frame until the finished surface is instanced. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh;
  const mix = (a, b, u) => a + (b - a) * u;
  const smooth = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));
  function normalise(p, last) {
    const { points: a, nx, ny } = p,
      delta = 6 * (nx + 1);
    for (let j = 0; j <= last; j++) {
      for (let i = 0; i <= nx; i++) {
        const h = j * delta + 6 * i,
          l = h + (i ? -6 : 6 * (nx - 1)),
          r = h + (i === nx ? 6 * (1 - nx) : 6);
        const b = j ? h - delta : h,
          f = j < ny ? h + delta : h;
        const u = a[r] - a[l],
          v = a[r + 1] - a[l + 1],
          w = a[r + 2] - a[l + 2];
        const x = a[f] - a[b],
          y = a[f + 1] - a[b + 1],
          z = a[f + 2] - a[b + 2];
        const dx = v * z - w * y,
          dy = w * x - u * z,
          dz = u * y - v * x;
        const mag = Math.hypot(dx, dy, dz);
        if (mag < 1e-11) continue;
        a[h + 3] = dx / mag;
        a[h + 4] = dy / mag;
        a[h + 5] = dz / mag;
      }
    }
  }
  function join(hand, fingers, elbow, coarse) {
    const { side, sx, sz, wrist } = hand;
    if (side < 0) fingers.reverse();
    const n = fingers[0].nx,
      span = n / 2 - 2,
      end = 4 * span;
    const nx = 2 * end + 4,
      ny = coarse ? 15 : 31,
      offset = 6 * ny * (nx + 1);
    const points = new Float32Array((ny + 1) * (nx + 1) * 6);
    const palm = { nx, ny, points, m: M.Mat.skin, color: fingers[0].color, region: 20 };
    const axis = M.unit(M.sub(wrist, elbow));
    const lateral = M.unit([-axis[2], 0, axis[0]]);
    const dorsal = M.cross(lateral, axis);
    // Continue the cuff seamlessly. The cross section flattens and
    // broadens beyond the wrist while the thumb side rolls under.
    for (let j = 0; j <= ny; j++) {
      const q = j / ny,
        dist = (q - 0.43) * 130;
      const u = smooth((q - 0.18) / 0.46),
        v = smooth((q - 0.47) / 0.53);
      const center = 86 - 24 * v;
      for (let i = 0; i <= nx; i++) {
        const c = i % nx,
          onEdge = c === end + 1 || c === nx - 1;
        const top = c <= end;
        const line = top ? c : 2 * end + 2 - c;
        const cross = onEdge ? (c === end + 1 ? 1 : -1) : ((line / end) * 2 - 1) * 0.975;
        const k = side * cross;
        const a = onEdge ? 0 : (top ? 1 : -1) * Math.sqrt(1 - cross * cross);
        const at = (j * (nx + 1) + i) * 6;
        // Nest the proximal rows inside the tapered watch arm. Return
        // to the full palm before the wrist and all finger contacts.
        const width = (33 - 2 * smooth(q / 0.36)) * (side < 0 ? 0.67 + 0.33 * smooth((dist + 18) / 18) : 1);
        const length = center + cross * side * (31 + 12.4 * smooth((q - 0.4) / 0.42));
        const thumb = Math.max(0, -k) * Math.sin(v * Math.PI);
        let x = side * (length - 4.3 * thumb) + sx;
        const arch = onEdge ? 0 : (top ? 1 : -1) * Math.sqrt(1 - Math.pow(Math.abs(cross), 3.55));
        let y = 833 + 3.7 * v - 2.48 * k * v + arch * (24.9 - 9.9 * v) - thumb * 3.1;
        const z = -205 - dist + sz - 1.7 * v * (1 - k * k);
        // Four low ridges fan out from a narrow carpus. The receiving
        // tendons continue across the shell regardless of finger flexion.
        if (top) {
          let relief = 0;
          for (let d = 0; d < 4; d++) {
            const lateral = mix((d - 1.5) * 0.278, (d - 1.5) * 0.495, v);
            const t = (k - lateral) * 10.6;
            relief += Math.exp(-t * t);
          }
          y += v * (1.36 * relief - 0.32);
        }
        for (let l = 0; l < 3; l++) {
          const start = wrist[l] + dist * axis[l] + width * (cross * lateral[l] + a * dorsal[l]);
          const next = l === 0 ? x : l === 1 ? y : z;
          points[at + l] = 0.001 * mix(start, next, u);
        }
      }
    }
    normalise(palm, ny);
    for (const [k, p] of fingers.entries()) {
      const h = 6 * (n + 1),
        link = coarse ? 5 : 7;
      const a = p.points;
      for (let i = 0; i <= n; i++) {
        const s = i % n,
          edge = s === 0 || s === n / 2;
        const t = s > 0 && s < n / 2;
        const x = k * span + (edge ? (s ? span : 0) : t ? s - 1 : n - 1 - s);
        const web = edge && x > 0 && x < end;
        const index = edge ? (x === end ? end + 1 : nx - 1) : t ? x : 2 * end + 2 - x;
        const q = offset + 6 * index;
        const start = web
          ? [0, 1, 2].map(
              (l) =>
                (points[offset + 6 * x + l] + points[offset + 6 * (2 * end + 2 - x) + l]) / 2 -
                (l === 2 ? 0.007 : 0),
            )
          : points.subarray(q, q + 3);
        const final = h * link + i * 6;
        for (let j = 0; j < link; j++) {
          const r = j / link,
            b = 1 - r;
          const ptr = j * h + i * 6;
          for (let l = 0; l < 3; l++) {
            const endPoint = a[final + l];
            const endTangent = (a[final + h + l] - endPoint) * link;
            const begin = l === 2 ? -0.041 : 0.54 * (endPoint - start[l]);
            const arc = mix(start[l], endPoint, smooth(r)) + r * b * (b * begin - r * endTangent);
            const peak = l === 1 ? Math.max(0, Math.sin((2 * Math.PI * s) / n)) : 0;
            a[ptr + l] = arc + 0.0024 * peak * Math.sin(Math.PI * r) ** 2;
          }
        }
      }
      normalise(p, link);
      // Duplicate the endpoints at the seam. Average adjoining normals so
      // the surface remains continuous under the key light.
      for (let i = 1; i < n; i++) {
        if (i === n / 2) continue;
        const x = k * span + (i < n / 2 ? i - 1 : n - 1 - i);
        const u = offset + 6 * (i < n / 2 ? x : 2 * end + 2 - x);
        const v = i * 6;
        const blend = M.unit([3, 4, 5].map((j) => points[u + j] + a[v + j]));
        for (let j = 0; j < 3; j++) points[u + 3 + j] = a[v + 3 + j] = blend[j];
      }
    }
    for (let k = 1; k < 4; k++) {
      const a = fingers[k - 1].points,
        b = fingers[k].points;
      for (const [u, v] of [
        [n / 2 - 1, 1],
        [n / 2, 0],
        [n / 2 + 1, n - 1],
      ]) {
        const blend = M.unit([3, 4, 5].map((j) => a[u * 6 + j] + b[v * 6 + j]));
        for (let j = 0; j < 3; j++) {
          a[u * 6 + 3 + j] = b[v * 6 + 3 + j] = blend[j];
          if (!v) b[n * 6 + 3 + j] = blend[j];
          else points[offset + 6 * (v === 1 ? k * span : 2 * end + 2 - k * span) + 3 + j] = blend[j];
        }
      }
    }
    return palm;
  }
  function draw(m, hand, coarse = false, elbow = null) {
    const { side, digits } = hand;
    const mesh = M.create(),
      fingers = [];
    for (const [index, d] of digits.entries()) {
      const thumb = !index;
      const path = d.points.map((p, j) => [...p, d.r * [1.3, 1.086, 0.98, 1][j]]);
      const dorsal = thumb ? [-side * 0.84, 0.69, -0.24] : [0, 0.52, -0.93];
      const y = S.HomeTyping.top - S.HomeTyping.travel * d.press;
      const contact = d.approach > 0.85 ? (q) => [q[0], Math.max(y, q[1]), q[2]] : null;
      const start = mesh.patches.length;
      S.HomeAvatar.digit(mesh, path, dorsal, thumb, contact, coarse);
      const skin = mesh.patches[start];
      skin.region = 21;
      const steps = coarse ? 2 : 5;
      skin.weft = Array.from({ length: skin.ny + 1 }, (_, j) =>
        j <= 4
          ? 0.04 * j
          : j >= 4 + 3 * steps
            ? 0.76 + 0.04 * (j - 4 - 3 * steps)
            : 0.16 + (0.2 * (j - 4)) / steps,
      );
      for (const i of [1, 2]) {
        const nail = mesh.patches[start + i];
        nail.region = 22;
        nail.margin = i === 1 ? [0, 0.916] : [0.916, 0.084];
      }
      if (!thumb) fingers.push(skin);
    }
    const from = elbow ? elbow.map((x) => x * 1000) : [side * 150, 801, 43];
    const palm = join(hand, fingers, from, coarse);
    m.instance([palm, ...mesh.patches], true);
  }
  S.HomeTypingSkin = Object.freeze({ draw });
})(globalThis);
