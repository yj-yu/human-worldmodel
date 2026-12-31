/* Analytic section of a renal artery. Units are mm. Intersect actual
 * cylindrical surfaces, cut faces and annular ends with the camera rays.
 * Only the lumen diameter carries data. The layers and surface texture are
 * illustrative, and moving markers depict the section mean, not cells. */
(function (S) {
  'use strict';
  const { cos, sin, hypot, abs, max, min, atan2, sqrt, floor } = Math;
  const tau = 2 * Math.PI,
    half = 10.5,
    thickness = 0.66;
  const cap = (x, lo, hi) => max(lo, min(hi, x));
  let seed = 86631;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const grains = Float32Array.from({ length: 65536 }, () => random() - 0.5);
  function noise(u, v) {
    const a = floor(u),
      b = floor(v),
      t = u - a,
      w = v - b;
    const x = a & 255,
      x1 = (a + 1) & 255,
      y = (b & 255) << 8,
      y1 = ((b + 1) & 255) << 8;
    return (
      (1 - w) * (grains[y + x] + (grains[y + x1] - grains[y + x]) * t) +
      w * (grains[y1 + x] + (grains[y1 + x1] - grains[y1 + x]) * t)
    );
  }
  const particles = Array.from({ length: 194 }, (_, j) => {
    const a = tau * random(),
      r = 0.93 * sqrt(random());
    return {
      x: 2 * half * random() - half,
      y: r * sin(a),
      z: r * cos(a),
      strength: 0.33 + 0.69 * random(),
      width: j % 9 ? 0.67 + random() * 0.55 : 1.62,
    };
  });
  function camera(w, h, yaw, pitch, r) {
    const a = cos(yaw),
      s = sin(yaw),
      u = cos(pitch),
      v = sin(pitch);
    const X = [a, 0, -s],
      Y = [-s * v, u, -a * v],
      Z = [s * u, v, a * u];
    const extent = (i) => 2 * (abs(i) * half + sqrt(max(0, 1 - i * i)) * (r + thickness));
    const scale = min((w - 14) / extent(a), (h - 12) / extent(Y[0]));
    function project(x, y, z) {
      return [
        w / 2 + scale * (x * X[0] + z * X[2]),
        h / 2 - scale * (x * Y[0] + y * Y[1] + z * Y[2]),
        x * Z[0] + y * Z[1] + z * Z[2],
      ];
    }
    return { w, h, X, Y, Z, scale, project };
  }
  function shape(cam, canvas, r, opening, coarse) {
    const { w, h, X, Y, Z, scale } = cam;
    const d = coarse ? 0.72 : min(2.3, max(1.75, window.devicePixelRatio || 1), sqrt(710000 / w / h));
    const W = (canvas.width = Math.round(w * d)),
      H = (canvas.height = Math.round(h * d));
    const ctx = canvas.getContext('2d'),
      image = ctx.createImageData(W, H),
      rgba = image.data;
    const front = new Float32Array(W * H);
    front.fill(-1e3);
    const [a, b, c] = Z,
      A = b * b + c * c,
      R = r + thickness;
    const center = 0.77,
      start = center - opening / 2,
      end = center + opening / 2;
    const ys = sin(start),
      zs = cos(start),
      ye = sin(end),
      ze = cos(end);
    const x0 = -a > 0 ? -half : half;
    const cut0 = b * zs - c * ys,
      cut1 = c * ye - b * ze;
    let closest, kind;
    for (let i = 0, idx = 0; i < H; i++) {
      const y = ((0.5 - (i + 0.5) / H) * h) / scale;
      for (let j = 0; j < W; j++, idx++) {
        const x = (((j + 0.5) / W - 0.5) * w) / scale;
        const ix = x * X[0] + y * Y[0],
          iy = y * Y[1],
          iz = x * X[2] + y * Y[2];
        const B = iy * b + iz * c,
          C = iy * iy + iz * iz;
        const disc = B * B - A * (C - R * R);
        if (disc <= 0) continue;
        closest = -1e3;
        kind = 0;
        // An outward-facing outer wall and the inner-facing far wall.
        let t = (-B + sqrt(disc)) / A;
        if (abs(ix + t * a) <= half) {
          const q = iy + t * b,
            z = iz + t * c;
          if (q * zs - z * ys <= 0 || z * ye - q * ze <= 0) {
            closest = t;
            kind = 1;
          }
        }
        const inner = B * B - A * (C - r * r);
        if (inner > 0) {
          t = (-B - sqrt(inner)) / A;
          if (t > closest && abs(ix + t * a) <= half) {
            const q = iy + t * b,
              z = iz + t * c;
            if (q * zs - z * ys <= 0 || z * ye - q * ze <= 0) {
              closest = t;
              kind = 2;
            }
          }
        }
        if (abs(a) > 1e-6) {
          t = (x0 - ix) / a;
          if (t > closest) {
            const q = iy + t * b,
              z = iz + t * c,
              L = q * q + z * z;
            if (L >= r * r && L <= R * R && (q * zs - z * ys <= 0 || z * ye - q * ze <= 0)) {
              closest = t;
              kind = 3;
            }
          }
        }
        if (cut0 > 1e-6) {
          t = (iz * ys - iy * zs) / cut0;
          const q = (iy + t * b) * ys + (iz + t * c) * zs;
          if (t > closest && abs(ix + t * a) <= half && q >= r && q <= R) {
            closest = t;
            kind = 4;
          }
        }
        if (cut1 > 1e-6) {
          t = (iy * ze - iz * ye) / cut1;
          const q = (iy + t * b) * ye + (iz + t * c) * ze;
          if (t > closest && abs(ix + t * a) <= half && q >= r && q <= R) {
            closest = t;
            kind = 5;
          }
        }
        if (!kind) continue;
        front[idx] = closest;
        const q = ix + a * closest,
          l = iy + b * closest,
          z = iz + c * closest;
        const radius = hypot(l, z),
          u = atan2(l, z),
          height = (radius - r) / thickness;
        const normal = kind === 2 ? -1 : 1;
        let nx = 0,
          ny = (normal * l) / radius,
          nz = (normal * z) / radius;
        if (kind === 3) {
          nx = x0 / half;
          ny = nz = 0;
        } else if (kind === 4) {
          ny = zs;
          nz = -ys;
        } else if (kind === 5) {
          ny = -ze;
          nz = ye;
        }
        const base = q * 1.65;
        const n = noise(q * 0.69, 8 * u + 1.5),
          m = noise(q * 2.72, 21 * u + 1.8 * n);
        const fine = noise(q * 10.8, 42 * u + 7 * n + 2 * m);
        const rough = noise(31 * q, 98 * u + 13 * m + 3 * fine);
        const angle = u + 0.017 * n + 0.015 * m + 0.007 * fine;
        const lines = sin(97 * angle + sin(q * 0.68) * 1.92 + 5 * n);
        const plane = kind >= 3;
        const blend = plane ? 0.026 : 0.075;
        nx += blend * (fine + m * 0.85 + rough * 0.6);
        ny += blend * (n + fine * 0.6 + lines);
        nz += blend * (m - rough + lines * 0.35);
        const inv = 1 / (hypot(nx, ny, nz) || 1);
        nx *= inv;
        ny *= inv;
        nz *= inv;
        const eye = max(0, nx * a + ny * b + nz * c);
        const light = max(0, nx * 0.26 + ny * 0.82 + nz * 0.508);
        const back = max(0, nz * -0.33 - 0.63 * nx + ny * 0.702);
        const shine = max(0, (eye + light - 0.000001) / sqrt(2 + 2 * (a * 0.26 + b * 0.82 + c * 0.508)));
        const gloss = min(1, shine) ** (kind === 2 ? 52 : 39);
        const grain = 7 * n + 15 * m + 19 * fine + 16 * rough;
        let red, green, blue;
        if (kind === 1) {
          const thread = 15 * lines + 11 * sin(q * 1.6 + 41 * angle + 3 * n);
          const vein = abs(
            sin(3 * u + 0.3 * sin(base * 0.7 + u * 7) + 0.06 * sin(base * 2 + u * 6) + 0.05 * m),
          );
          const v = cap((0.038 - vein) * 34, 0, 1);
          const strand = 80 * max(0, noise(q * 0.49, u * 56 + 2 * sin(q * 0.83 + 6 * u) + n)) ** 2;
          red = 177 + grain + thread + 33 * n - 35 * v + strand;
          green = 75 + grain + thread * 0.72 + 28 * n - 46 * v + strand;
          blue = 60 + grain * 0.7 + thread * 0.6 + 25 * n - 31 * v + strand;
        } else if (kind === 2) {
          const fibre = 6 * lines + 14 * sin(66 * u + q * 2 + 7 * n + 3 * m);
          const flank = abs(sin((u - center) * 0.5));
          red = 130 + grain + fibre + 19 * n - 32 * flank;
          green = 25 + grain * 0.41 + fibre * 0.34;
          blue = 35 + grain * 0.47 + fibre * 0.32;
        } else {
          const v = height + 0.025 * m + 0.012 * fine;
          const edge = sin(v * 50 + 3 * n + 3 * m);
          const fuzz = noise(14 * (kind === 3 ? u * r : q), v * 23) * 35;
          red = 205 + fuzz + 17 * edge;
          green = 70 + fuzz + 13 * edge;
          blue = 65 + fuzz + 17 * edge;
          if (v < 0.13 || v > 0.77) {
            red = 237 + grain * 0.59;
            green = (v > 0.77 ? 164 : 143) + grain + edge * 14;
            blue = 112 + grain + edge * 12;
          }
          if (abs(v - 0.16) < 0.028 || abs(v - 0.72) < 0.022) {
            red = 157 + fuzz;
            green = 40 + fuzz;
            blue = 35 + fuzz;
          }
          if (height < 0.032 || height > 0.97) {
            red = 255;
            green = 202;
            blue = 158;
          }
        }
        const rim = (1 - eye) ** 3;
        const shade = (kind === 2 ? 0.58 : 0.59) + 0.48 * light + 0.14 * back + 0.06 * (m + fine);
        const spec = (kind === 2 ? 88 : 49) * gloss * (0.85 + 0.35 * rough) + rim * (kind === 2 ? 18 : 35);
        const k = 4 * idx;
        rgba[k] = red * shade + spec;
        rgba[k + 1] = green * shade + spec * 0.94 + rim * 11;
        rgba[k + 2] = blue * shade + spec * 0.88 + rim * 29;
        rgba[k + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    function seen(p) {
      const i = floor((p[0] / w) * W),
        j = floor((p[1] / h) * H);
      return i >= 0 && i < W && j >= 0 && j < H && front[j * W + i] < p[2] + 0.014;
    }
    return seen;
  }
  function stroke(ctx, pts, color, width) {
    ctx.beginPath();
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function canvas2(el, w, h) {
    const r = min(2.5, max(window.devicePixelRatio || 1, 1.75));
    if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) {
      el.width = Math.round(w * r);
      el.height = Math.round(h * r);
    }
    const ctx = el.getContext('2d');
    ctx.setTransform(el.width / w, 0, 0, el.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }
  function paint(ctx, cam, r, seen, data, physical) {
    const { project: p, scale } = cam;
    const { velocity, distance } = data;
    const pigment = physical ? '255,180,95' : '81,237,220';
    const mix = (a = 0.8) => 'rgba(' + pigment + ',' + a + ')';
    const dir = velocity < 0 ? -1 : 1;
    const length = min(3.8, abs(velocity) * 0.0038);
    ctx.lineCap = 'round';
    // Uniform plug displacement: the same integral of the area mean for
    // every tracer. Render only fragments in front of the opaque wall.
    for (const pt of particles) {
      const x = ((((pt.x + distance + half) % (2 * half)) + 2 * half) % (2 * half)) - half;
      const y = pt.y * r,
        z = pt.z * r;
      const head = p(x, y, z);
      const visible = seen(head);
      const span = min(length, half + dir * x);
      const tail = p(x - dir * span, y, z);
      const fade = cap((half - abs(x)) / 0.61, 0.08, 1) * pt.strength * (0.85 + 0.13 * pt.z);
      if (span > 0.01 && (visible || seen(tail))) {
        let u = tail,
          v = head;
        if (visible !== seen(tail)) {
          let a = 0,
            b = 1;
          for (let i = 0; i < 7; i++) {
            const t = (a + b) / 2,
              q = p(x - dir * span * t, y, z);
            if (seen(q) === visible) a = t;
            else b = t;
          }
          const split = p(x - dir * span * a, y, z);
          if (visible) u = split;
          else v = split;
        }
        const g = ctx.createLinearGradient(tail[0], tail[1], head[0], head[1]);
        g.addColorStop(0, mix(0));
        g.addColorStop(0.8, mix(0.68 * fade));
        g.addColorStop(1, mix(0.98 * fade));
        stroke(ctx, [u, v], g, pt.width);
      }
      if (visible) {
        ctx.fillStyle = pt.width > 1.5 ? 'rgba(248,255,254,' + fade + ')' : mix(fade);
        ctx.beginPath();
        ctx.arc(head[0], head[1], pt.width * 0.79, 0, tau);
        ctx.fill();
      }
    }
    // Proximal plane at 15 mm from the origin, inside a 21 mm window.
    ctx.save();
    let top = null;
    for (let j = 0; j < 120; j++) {
      const s = (tau * j) / 120,
        u = (tau * (j + 1)) / 120;
      const point = (t, rr) => p(0, rr * sin(t), rr * cos(t));
      const pos = point(s, r + thickness + 0.1);
      if (!top || pos[1] < top[1]) top = pos;
      const near = cam.Z[1] * sin(s) + cam.Z[2] * cos(s);
      const front = near >= 0;
      if (front || j % 3 === 1)
        stroke(ctx, [pos, point(u, r + thickness + 0.1)], mix(front ? 0.89 : 0.33), front ? 1.34 : 1);
      const inner = point(s, r * 0.98);
      if (seen(inner) && seen(point(u, r * 0.98))) stroke(ctx, [inner, point(u, r * 0.98)], mix(0.68), 1.14);
    }
    const center = p(0, 0, 0);
    if (seen(center)) {
      ctx.beginPath();
      for (let k = 0; k <= 64; k++) {
        const angle = (tau * k) / 64;
        let f = 0;
        for (let i = 1; i <= 22; i++) {
          if (!seen(p(0, (r * sin(angle) * i) / 22, (r * cos(angle) * i) / 22))) break;
          f = i / 22;
        }
        const xy = p(0, r * sin(angle) * f, r * cos(angle) * f);
        ctx.lineTo(xy[0], xy[1]);
      }
      ctx.closePath();
      ctx.fillStyle = mix(0.115);
      ctx.fill();
    }
    const dx = top[0] + (top[0] < cam.w * 0.55 ? 1 : -1) * min(67, cam.w * 0.14);
    const y = max(16, top[1] - 21);
    stroke(ctx, [top, [dx, y]], mix(0.8), 0.85);
    ctx.font = '600 11px system-ui,sans-serif';
    ctx.textAlign = dx < top[0] ? 'right' : 'left';
    ctx.fillStyle = '#d6fff7';
    ctx.shadowBlur = 3;
    ctx.shadowColor = '#011625';
    ctx.fillText('15 mm', dx + (dx < top[0] ? -4 : 4), y + 4);
    ctx.restore();
    const x = 15,
      y0 = cam.h - 15;
    stroke(
      ctx,
      [
        [x, y0 - 4],
        [x, y0],
        [x + 2 * scale, y0],
        [x + 2 * scale, y0 - 4],
      ],
      '#aec7d9',
      0.9,
    );
    ctx.fillStyle = '#aec7d9';
    ctx.font = '11px system-ui,sans-serif';
    ctx.fillText('2 mm', x + scale * 2 + 6, y0 + 2);
  }
  function create(solid, motion) {
    let previous = '',
      cam,
      seen;
    return {
      draw({ yaw, pitch, opening }, data, diameter, physical, coarse = false) {
        const w = solid.clientWidth,
          h = solid.clientHeight,
          r = diameter / 2;
        if (!(w > 10 && h > 12)) return;
        const signature = [w, h, yaw, pitch, opening, r, coarse].join('/');
        if (signature !== previous) {
          cam = camera(w, h, yaw, pitch, r);
          seen = shape(cam, solid, r, opening, coarse);
          previous = signature;
        }
        paint(canvas2(motion, w, h), cam, r, seen, data, physical);
      },
      dispose() {
        solid.width = motion.width = 0;
        cam = seen = null;
        previous = '';
      },
    };
  }
  S.RenalLens = Object.freeze({ create, camera });
})(globalThis.HWMStudio);
