/* Ground in the same metric frame as the body. The gait cycle supplies
 * phase and stride length. No wall clock, random motion or framebuffer read. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    TAU = 2 * Math.PI;
  const home = () => ({ ...S.Body.initialView(), pitch: -0.092 });
  const ease = (v) => Math.min(1, Math.max(0, v));
  const lerp = (a, b, k) => a.map((v, i) => v + k * (b[i] - v));
  function pads(pose) {
    const rig = S.GaitRig;
    const transform = (id, v) => (pose ? rig.point(pose.bones.subarray(8 * id, 8 * id + 8), v) : v);
    // Contact proxies in metres, following the ankle and toe joints independently.
    // The marker alone can switch from heel to forefoot during stance.
    const feet = [-1, 1].map((s, i) => {
      const id = rig.skeleton.first(s);
      const heel = transform(id + 2, [s * 0.062, 0.003, -0.059]);
      const ball = transform(id + 2, [s * 0.113, 0.003, 0.083]);
      const toe = transform(id + 3, [s * 0.134, 0.005, 0.124]);
      const stance = pose?.track || pose?.stairs ? !!pose.markers[i].stance : !pose?.riding;
      return {
        heel,
        ball,
        toe,
        stance,
        ankle: transform(id + 2, rig.skeleton.sidePoint('ankle', s)),
        knee: transform(id, rig.skeleton.sidePoint('knee', s)),
      };
    });
    return { feet, hip: transform(0, rig.skeleton.pelvis), head: transform(2, [0, 1.6, -0.025]) };
  }
  // Project a calibration mark moving one displayed stride per complete cycle.
  // There are eight repeating divisions, making the wrap at 100% continuous.
  function divisions(track) {
    const step = track.stride / 8;
    const shift = step * ((track.phase * 0.08) % 1);
    const n = Math.ceil(1.05 / step) + 1;
    return Array.from({ length: 2 * n + 1 }, (_, j) => (j - n) * step - shift).filter(
      (v) => Math.abs(v) < 1.02,
    );
  }
  // A transparent seat is drawn behind the articulated body. It is a
  // visual support in atlas coordinates, independent of the room model.
  function seat(ctx, frame, fold) {
    const opacity = ease(Math.min(1, fold * 2.1));
    if (!opacity) return;
    const project = (p) => frame.project(p);
    ctx.save();
    ctx.lineJoin = 'round';
    const edge = (ps, c, a, width, fill = false) => {
      ctx.beginPath();
      for (let i = 0; i < ps.length; i++) {
        const [x, y] = project(ps[i]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.globalAlpha = a * opacity;
      ctx.lineWidth = width;
      if (fill) {
        ctx.closePath();
        ctx.fillStyle = c;
        ctx.fill();
      } else {
        ctx.strokeStyle = c;
        ctx.stroke();
      }
    };
    const rim = (height, r = 0.046) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].flatMap(([x, z], j) =>
        Array.from({ length: 7 }, (_, i) => {
          const a = Math.PI * (1 + j / 2 + i / 12);
          return [x * (0.266 - r) + r * Math.cos(a), height, -0.365 + z * (0.222 - r) + r * Math.sin(a)];
        }),
      );
    const top = rim(0.426),
      low = rim(0.382);
    const line = Math.max(0.8, Math.min(2.1, frame.scale * 0.006));
    for (const side of [-1, 1]) {
      const x = side * 0.216;
      const slat = [
        [x, 0.382, -0.55],
        [x, 0.028, -0.579],
        [x, 0.012, -0.56],
        [x, 0.012, -0.18],
        [x, 0.028, -0.167],
        [x, 0.382, -0.192],
      ];
      edge(slat, '#142e42', 0.94, line * 3.8);
      edge(slat, '#81cde4', 0.45, line * 2);
      edge(
        slat.map(([a, b, c]) => [a + 0.005, b, c]),
        '#d7f3ff',
        0.55,
        0.72,
      );
    }
    edge(low, '#10283d', 0.81, 1, true);
    for (let j = 0; j < top.length; j++) {
      const i = (j + 1) % top.length;
      edge([top[j], top[i], low[i], low[j]], '#60a8bf', 0.24, 1, true);
    }
    edge(top, '#5bafc9', 0.36, 1, true);
    edge([...top, top[0]], '#9ddcea', 0.74, line);
    edge([...low, low[0]], '#4994b3', 0.6, line);
    edge(
      [
        [-0.171, 0.446, -0.489],
        [0.171, 0.446, -0.489],
      ],
      '#0e2537',
      0.38,
      line * 7,
    );
    ctx.restore();
  }
  function belt(point, degrees) {
    const a = (degrees * Math.PI) / 180;
    const c = Math.cos(a),
      s = Math.sin(a);
    return [point[0], point[1] * c - point[2] * s, point[1] * s + point[2] * c];
  }
  function panel(ctx, frame, pose, selection) {
    const { height: h, scale } = frame;
    let m = frame.m;
    if (pose?.incline) {
      const r = (pose.incline * Math.PI) / 180;
      const c = Math.cos(r),
        s = Math.sin(r);
      const base = frame.m;
      m = Array.from(base);
      for (let i = 0; i < 3; i++) {
        m[3 + i] = c * base[3 + i] - s * base[6 + i];
        m[6 + i] = s * base[3 + i] + c * base[6 + i];
      }
    }
    const origin = frame.project([0, 0, 0]);
    const down = m[5];
    if (down <= 0 || origin[1] < -1.65 * scale || origin[1] > h + 1.65 * scale * down) return;
    const alpha = ease((down - 0.002) / 0.05);
    const xy = (x, z) => [
      origin[0] + (m[0] * x + m[6] * z) * scale,
      origin[1] - (m[1] * x + m[7] * z) * scale,
    ];
    const draw = (points, rgb, a, line = 1, fill = false) => {
      if (!alpha || a <= 0) return;
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const [x, y] = xy(...points[i]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.globalAlpha = alpha * ease(a);
      if (fill) {
        ctx.fillStyle = rgb;
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = rgb;
        ctx.lineWidth = line;
        ctx.stroke();
      }
    };
    const light = (x, z, rx, rz, ink, a, angle = 0) => {
      if (!alpha || a <= 0) return;
      ctx.save();
      ctx.globalAlpha = alpha * ease(a);
      ctx.transform(m[0] * scale, -m[1] * scale, m[6] * scale, -m[7] * scale, ...origin.slice(0, 2));
      ctx.translate(x, z);
      ctx.rotate(angle);
      ctx.scale(rx, rz);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, ink);
      g.addColorStop(0.48, ink + '88');
      g.addColorStop(1, ink + '00');
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    const ring = (x, z, rad, c, a, offset = 0, to = TAU, line = 1) => {
      const steps = Math.max(10, Math.ceil((to - offset) * Math.sqrt(rad * scale) * 2.1));
      const points = Array.from({ length: steps + 1 }, (_, j) => {
        const u = offset + ((to - offset) * j) / steps;
        return [x + Math.cos(u) * rad, z + Math.sin(u) * rad];
      });
      draw(points, c, a, line);
    };
    const tint = '#67cde4',
      teal = '#66e8d0';
    const T = pose?.track;
    const scene = pose?.riding || pose?.stage;
    const size = T ? 0.48 : scene ? 0.585 : frame.columns === 3 ? 0.349 : 0.49;
    light(0, 0, size * 1.84, size * (T ? 2.4 : 1.69), '#348099', 0.23);
    if (T) {
      const side = 0.275;
      const border = 0.331;
      light(0, 0, 0.48, 1.04, '#2b8397', 0.25);
      for (const s of [-1, 1]) {
        const edge = side * s;
        for (let j = -11; j < 11; j++) {
          const a = 0.46 * ease((11.5 - Math.abs(j + 0.5)) / 6);
          draw(
            [
              [edge, j * 0.08],
              [edge, (j + 1) * 0.08],
            ],
            tint,
            a,
            1.18,
          );
          draw(
            [
              [s * border, j * 0.08],
              [s * border, (j + 1) * 0.08],
            ],
            tint,
            0.27 * a,
          );
        }
      }
      for (const z of divisions(T)) {
        const fade = ease((1.02 - Math.abs(z)) / 0.55);
        for (const s of [-1, 1]) {
          draw(
            [
              [side * s, z],
              [border * s, z],
            ],
            tint,
            0.58 * fade,
            1.5,
          );
          draw(
            [
              [s * 0.243, z],
              [s * 0.038, z],
            ],
            tint,
            0.15 * fade,
          );
        }
        draw(
          [
            [-0.014, z - 0.035],
            [0, z],
            [0.014, z - 0.035],
          ],
          tint,
          0.46 * fade,
          1.25,
        );
      }
    } else {
      // Etched arcs and orientation ticks lie on the support plane.
      ring(0, 0, size, tint, 0.31);
      ring(0, 0, size * 0.9, tint, 0.18);
      light(0, 0, size * 1.02, size * 1.02, '#47a4b5', 0.25);
      for (let j = 0; j < 48; j++) {
        const a = (j * TAU) / 48,
          c = Math.cos(a),
          s = Math.sin(a);
        const z = j % 6 === 0 ? 0.91 : 0.953;
        draw(
          [
            [size * c * z, size * s * z],
            [size * c * 0.991, size * s * 0.991],
          ],
          tint,
          j % 6 === 0 ? 0.53 : 0.23,
        );
      }
      for (const j of [0, 1, 2, 3]) {
        const phi = (j * TAU) / 4;
        ring(0, 0, size * 0.998, teal, 0.53, phi - 0.118, phi + 0.118, 1.65);
      }
      draw(
        [
          [-0.018, size * 0.81],
          [0, size * 0.87],
          [0.018, size * 0.81],
        ],
        teal,
        0.76,
        1.35,
      );
    }
    let { feet, hip, head } = pads(pose);
    if (pose?.incline) {
      const level = (p) => belt(p, pose.incline);
      feet = feet.map((row) =>
        Object.fromEntries(Object.entries(row).map(([k, p]) => [k, k === 'stance' ? p : level(p)])),
      );
      hip = level(hip);
      head = level(head);
    }
    const dark = '#01070e';
    // A broad oblique cast plus contact occlusion. Both soften with height.
    for (const p of [head, hip, ...feet.map((foot) => foot.knee)]) {
      const y = Math.max(0, p[1]);
      light(p[0] + y * 0.12, p[2] - y * 0.165, 0.163 + y * 0.18, 0.205 + y * 0.18, dark, 0.31 - y * 0.06);
    }
    if (pose?.riding) {
      for (const z of [-0.415, 0.46]) {
        light(0, z, 0.355, 0.115, dark, 0.69);
        for (const s of [-1, 1]) light(s * 0.226, z, 0.1, 0.08, dark, 0.87);
      }
    }
    if (pose?.seated) seat(ctx, frame, pose.seated);
    if (pose?.stage && pose.props) {
      light(-0.299, 0.245, 0.18, 0.18, dark, 0.86);
      light(-0.109, 0.236, 0.35, 0.35, dark, 0.36);
      light(0, -0.137, 0.27, 0.27, dark, 0.9);
    }
    for (const { heel, ball, toe, stance, ankle } of selection ? [feet[selection === 'R' ? 0 : 1]] : feet) {
      const dim = stance ? 1 : 0.55;
      const angle = -Math.atan2(ball[0] - heel[0], ball[2] - heel[2]);
      const center = lerp(heel, ball, 0.6);
      if (T && stance) {
        light(center[0], center[2], 0.118, 0.21, teal, 0.4, angle);
      }
      for (const p of [ankle, heel, center, ball, toe]) {
        const y = Math.max(0, p[1] - 0.006);
        const soft = y * 0.47;
        light(
          p[0] + 0.075 * y,
          p[2] - 0.125 * y,
          0.08 + soft,
          0.095 + soft,
          dark,
          (dim * 0.77) / (1 + y * 11),
          angle,
        );
      }
      if (T && stance && !selection) {
        // Paint a faint crescent near the loaded end of the foot. It is a
        // visual aid for a pose, not a measurement of plantar pressure.
        for (const p of [heel, ball, toe]) {
          if (p[1] > 0.035) continue;
          const k = ease((0.035 - p[1]) / 0.032);
          light(p[0], p[2], 0.073, 0.064, teal, 0.38 * k);
          ring(p[0], p[2], p === toe ? 0.029 : 0.048, teal, 0.68 * k, angle + 0.05, angle + 3.07);
        }
      }
    }
  }
  const reaches = new Map();
  function routes(pose) {
    if (!pose) return [];
    // This is a sample of reusable motion geometry, independent of the
    // browser frame rate. Scrubbing or jumping to a pose follows the same curve.
    // A full steady stride would draw a false trail during a start or stop.
    if (pose.track?.transition) return [];
    if (pose.track) {
      const frames = S.GaitRig.compile(pose.track.group);
      return [0, 1].map((i) => {
        const ankle = pose.markers[i].ankle;
        const path = [];
        for (let k = 36; k >= 1; k--) {
          const phase = S.GaitRig.loop(pose.track.phase - 1.75 * k),
            j = Math.floor(phase);
          const p = frames[j].markers[i].ankle,
            q = frames[(j + 1) % 100].markers[i].ankle;
          const v = lerp(p, q, phase - j);
          path.push(pose.incline ? belt(v, -pose.incline) : v);
        }
        return [...path, ankle];
      });
    }
    if (pose.riding) {
      return [-1, 1].map((s, i) => {
        const path = [];
        for (let k = 32; k >= 1; k--) {
          const theta = (TAU * (pose.phase - 1.85 * k)) / 100 + (s < 0 ? Math.PI : 0);
          path.push(S.PedalModel.leg(s, theta).pedal);
        }
        return [...path, pose.markers[i].pedal];
      });
    }
    if (pose.shape && pose.prop) {
      if (!reaches.has(pose.shape)) {
        reaches.set(
          pose.shape,
          Array.from({ length: 51 }, (_, j) => S.ReachRig.frame(pose.shape, j / 50, { room: false }).prop),
        );
      }
      const path = reaches.get(pose.shape);
      return [
        [...path.slice(Math.max(0, Math.floor(50 * pose.phase) - 15), Math.ceil(50 * pose.phase)), pose.prop],
      ];
    }
    return [];
  }
  function traces(ctx, frame, pose) {
    const paths = routes(pose);
    if (!paths.length) return;
    const ink = pose.prop ? '#ffca84' : '#6be9df';
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    const size = Math.max(0.66, Math.min(1.6, frame.scale / 260));
    for (const path of paths) {
      if (path.length < 2) continue;
      const pts = path.map(frame.project);
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      const pass = (a, width) => {
        ctx.globalAlpha = a;
        ctx.lineWidth = width * size;
        ctx.stroke();
      };
      for (let j = 1; j < pts.length; j++) {
        const weight = j / (pts.length - 1);
        const [x, y] = pts[j],
          [a, b] = pts[j - 1];
        if (Math.hypot(x - a, y - b) < 0.12) continue;
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(x, y);
        pass(weight * 0.074, 6.6);
        pass(weight * 0.69, 0.55 + weight);
        if ((pts.length - 1 - j) % 6 === 0) {
          ctx.globalAlpha = weight * 0.91;
          ctx.beginPath();
          ctx.arc(x, y, size * (1 + weight * 1.34), 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  function create(host, st) {
    const canvas = host.querySelector('#w-ground');
    const ctx = canvas.getContext('2d');
    let last = '',
      current;
    canvas.parentElement.classList.toggle('wg-rendered', !!ctx);
    function update(frame, poses, quick, selection = null) {
      if (!ctx) return;
      const floor = st.ground !== false && frame?.m[5] > 0.002;
      const trail = !selection && st.trail !== false && poses.some((p) => p?.track || p?.riding || p?.prop);
      const visible = !!frame && !st.section && !st.organs && (floor || trail);
      canvas.hidden = !visible;
      if (!visible) {
        last = '';
        return;
      }
      const pair = frame.columns ?? (st.pair ? 2 : 1),
        w = frame.width * pair,
        h = frame.height;
      const dpr = Math.min(quick ? 1.4 : 2, Math.max(1.6, root.devicePixelRatio || 1), 1800 / Math.max(w, h));
      const key = [
        ...frame.m,
        frame.width,
        frame.scale,
        frame.x,
        frame.y,
        pair,
        w,
        h,
        dpr,
        floor,
        trail,
        selection,
      ].join('/');
      if (last === key && poses.every((p, j) => p === current[j])) return;
      current = poses.slice();
      last = key;
      const cw = Math.max(1, Math.round(w * dpr)),
        ch = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      ctx.setTransform(cw / w, 0, 0, ch / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < pair; i++) {
        ctx.save();
        ctx.translate(i * frame.width, 0);
        ctx.beginPath();
        ctx.rect(0, 0, frame.width, h);
        ctx.clip();
        const pose = poses[pair === 2 ? i : 1];
        // A stair deck supplies its own moving support surfaces.
        if (floor && !pose?.stairs) panel(ctx, frame, pose, selection);
        if (trail) traces(ctx, frame, pose);
        ctx.restore();
      }
    }
    return { update };
  }
  S.Footing = Object.freeze({ home, pads, divisions, routes, panel, create });
})(globalThis);
