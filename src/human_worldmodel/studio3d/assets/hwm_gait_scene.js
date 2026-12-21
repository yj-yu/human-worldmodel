/* Project overlays with the same camera as the anatomy. Only the
 * walkway and running views combine force and marker timing. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig,
    B = S.Body;
  const clip = (n, l, h) => Math.max(l, Math.min(h, n));
  const presets = [
    [0.09, 1, 0.61, 0, 0, 0, 0, 0],
    [0.93, 0.06, 0.05, 0, 0, 0, 0, 0],
    [0.04, 1, 0.57, 0, 0, 0, 0, 0],
    [0, 0, 1, 0, 0, 0, 0, 0],
    [0.18, 0.21, 0.845, 0.18, 0.52, 0.81, 0.87, 0.75],
  ];
  const hues = ['#5de7da', '#ffb775'];
  const rateColor = (x) =>
    'rgb(' +
    R.tint(x)
      .map((n) => Math.round(n * 255))
      .join(',') +
    ')';
  const rigAngle = (side, back) => (side ? 1 : -1) * (back ? 2.28 : 1.18);
  function size(canvas, width, height) {
    const scale = Math.min(2, root.devicePixelRatio || 1),
      w = Math.round(width * scale),
      h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return ctx;
  }
  function path(c, arr, color, thickness = 1, fill = false) {
    c.beginPath();
    arr.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (fill) {
      c.fillStyle = color;
      c.fill();
      return;
    }
    c.strokeStyle = color;
    c.lineWidth = thickness;
    c.stroke();
  }
  function circle(c, [x, y], r, fill, stroke = '', w = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.lineWidth = w;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function treadmill(canvas, projection, pose, group, phase) {
    const { width, height, scale, project } = projection;
    const c = size(canvas, width, height);
    const pt = (x, z) => project([x, 0, z]);
    const span = Math.max(1.1, width / scale);
    const stride = R.displayStride(group);
    const shift = R.loop(phase) * 0.01 * stride;
    // Space the belt marks by an integer fraction of the stride so the
    // trailing and leading edges match at the loop boundary.
    const pitch = stride / 8;
    const ends = (x) => [pt(x, -span), pt(x, span)];
    const fade = c.createLinearGradient(0, 0, width, 0);
    for (const [p, a] of [
      [0, 0.02],
      [0.24, 0.44],
      [0.51, 0.73],
      [0.76, 0.44],
      [1, 0.02],
    ])
      fade.addColorStop(p, 'rgba(76,140,161,' + a + ')');
    c.globalAlpha = 0.16;
    path(c, [pt(-0.32, -span), pt(0.32, -span), pt(0.32, span), pt(-0.32, span)], fade, 1, true);
    c.globalAlpha = 0.48;
    for (let n = -Math.ceil(span / pitch); n <= Math.ceil(span / pitch); n++) {
      const z = n * pitch - (shift % pitch);
      path(c, [pt(-0.32, z), pt(0.32, z)], fade, 0.8);
      for (const sign of [-1, 1]) path(c, [pt(sign * 0.32, z), pt(sign * 0.36, z)], fade, 1.3);
    }
    for (const x of [-0.32, 0, 0.32]) path(c, ends(x), fade, x === 0 ? 0.75 : 1.25);
    c.globalAlpha = 1;
    for (const [i, m] of pose.markers.entries()) {
      const [x, y] = m.contact,
        z = 0.48 * m.ankle[2] + 0.52 * m.ball[2];
      const a = pt(x, z),
        head = pt(x, z + 0.14),
        theta = Math.atan2(head[1] - a[1], head[0] - a[0]);
      c.save();
      c.translate(a[0], a[1]);
      c.rotate(theta);
      c.scale(0.19 * scale * Math.max(0.47, Math.abs(projection.m[6])), Math.max(5, 0.033 * scale));
      const shade = c.createRadialGradient(0, 0, 0.08, 0, 0, 1);
      shade.addColorStop(0, '#000a');
      shade.addColorStop(1, '#0000');
      c.fillStyle = shade;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
      if (!m.stance || y > 0.003) continue;
      const q = pt(x, m.contact[2]),
        color = hues[i];
      const glow = c.createRadialGradient(q[0], q[1], 0, q[0], q[1], 0.083 * scale);
      glow.addColorStop(0, color + '79');
      glow.addColorStop(1, color + '00');
      circle(c, q, 0.083 * scale, glow);
      path(c, [pt(x, m.contact[2] - 0.048), pt(x, m.contact[2] + 0.048)], color, 2.2);
    }
  }
  function joints(ctx, projection, m, color, highlight) {
    const { project } = projection;
    const p = [m.hip, m.knee, m.ankle, m.ball].map(project);
    ctx.lineCap = 'round';
    path(ctx, p, '#081622b9', 4);
    path(ctx, p, color + 'c9', 1.5);
    p.forEach((q, i) => circle(ctx, q, i === highlight ? 5 : 3, '#071323', color, i === highlight ? 2 : 1.15));
  }
  function nameplate(ctx, projection, anchor, caption, accent, offset) {
    const [x, y] = anchor,
      { width: w, height: h } = projection;
    if (x < 0 || x > w || y < 0 || y > h) return;
    const font = h < 370 ? 11 : 12;
    ctx.font = '600 ' + font + 'px system-ui, sans-serif';
    const span = Math.ceil(ctx.measureText(caption).width) + 17;
    // Keep callouts out of the phase readout and camera controls.
    // Reserve one side throughout a stride so labels do not flicker
    // between edges when a muscle crosses the centre line.
    const narrow = w < 450;
    const left = x > span + 47 || w - x < span + 47;
    const side = left ? -1 : 1;
    const a = left ? 14 : w - span - 14;
    const b = clip(y + offset, left ? (narrow ? 120 : 141) : narrow ? 169 : 194, h - 24);
    const end = a + (left ? span : 0);
    if (Math.abs(x - end) > 22 || Math.abs(y - b) > 28) {
      path(ctx, [anchor, [end - side * 12, b], [end, b]], '#05111dbd', 3);
      path(ctx, [anchor, [end - side * 12, b], [end, b]], accent, 1);
      ctx.fillStyle = '#0a1a27ec';
      ctx.strokeStyle = accent + '89';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(a, b - 12, span, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2fafb';
      ctx.fillText(caption, a + span / 2, b + 0.4);
    }
    circle(ctx, anchor, 6.5, '#06192589', accent, 1.2);
    circle(ctx, anchor, 2.4, '#fff');
  }
  // At one body weight the vector is 0.43 m in display coordinates.
  // Its base travels from heel to forefoot. The source contains no
  // pressure-map anchor for this subject-independent reference scan.
  function vectors(c, projection, s, pose) {
    const { project } = projection;
    const { belt, motion } = s.group;
    for (const side of [1 - s.side, s.side]) {
      const force = [belt.lateral, belt.force, belt.anterior].map((a) => R.at(a.center[side], s.phase));
      if (force[1] < 1) continue;
      const m = pose.markers[side];
      const t = clip(
        R.loop(s.phase - (side ? motion.leftOn : 0), 100) / (side ? motion.leftStance : motion.stance),
        0,
        1,
      );
      const u = t * t * (3 - 2 * t);
      const at = [
        m.ankle[0] * (1 - u) + m.ball[0] * u,
        0,
        (m.ankle[2] - 0.035) * (1 - u) + (m.ball[2] + 0.02) * u,
      ];
      const tip = at.map((x, i) => x + force[i] * 0.0043);
      const a = project(at),
        b = project(tip);
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy);
      if (len < 3) continue;
      const color = hues[side],
        selected = side === s.side;
      c.save();
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.globalAlpha = selected ? 1 : 0.78;
      if (selected) {
        const ground = project([tip[0], 0, tip[2]]);
        const upright = project([at[0], tip[1], at[2]]);
        path(c, [a, b, upright], color + '25', 1, true);
        c.setLineDash([2, 4]);
        path(c, [a, upright, b], color + 'b4', 1.15);
        c.setLineDash([]);
        if (s.axis) {
          const i = s.axis === 1 ? 2 : 0;
          const comp = project(at.map((x, j) => (j === i ? tip[j] : x)));
          path(c, [a, comp], '#e9fcff', 2);
          circle(c, comp, 2, '#e9fcff');
          path(c, [comp, ground], color + '80', 1.2);
        }
      }
      c.translate(a[0], a[1]);
      c.rotate(Math.atan2(dy, dx));
      const h = Math.min(len * 0.45, selected ? 13 : 10);
      const w = selected ? 3.45 : 2.5;
      const arr = [
        [len, 0],
        [len - h, h * 0.44],
        [len - h * 0.78, 0],
        [len - h, -h * 0.44],
        [len, 0],
      ];
      path(
        c,
        [
          [0, 0],
          [len - h * 0.6, 0],
        ],
        '#001120bd',
        w + 3,
      );
      path(c, arr, '#001120cd', 2.5);
      path(
        c,
        [
          [0, 0],
          [len - h * 0.6, 0],
        ],
        color,
        w,
      );
      path(c, arr, color, 1, true);
      circle(c, [0, 0], 4.5, '#0a1928', color, 1.75);
      c.restore();
    }
  }

  function guides(canvas, s, projection, pose) {
    const { project, width, height } = projection;
    const c = size(canvas, width, height);
    if (!s.guide) return;
    if (s.tab === 2 && s.group.condition) vectors(c, projection, s, pose);
    const m = pose.markers[s.side],
      accent = hues[s.side];
    if (s.tab === 1 || s.mode === 3) {
      const trail = R.compile(s.group).map((f) => project(f.markers[s.side].ankle));
      c.setLineDash([2, 4]);
      path(c, [...trail, trail[0]], accent + 'a6', 1.45);
      c.setLineDash([]);
      joints(c, projection, m, accent, s.tab === 1 ? s.joint : -1);
    }
    if (s.tab === 1) {
      const key = ['hip', 'knee', 'ankle'][s.joint];
      nameplate(c, projection, project(m[key]), s.caption, accent, -32);
    } else if (s.tab === 0) {
      nameplate(c, projection, project(R.landmark(s.channel, pose)), s.caption, accent, -26);
    }
  }
  // The arrow starts at the supporting sole, not a measured centre of
  // pressure. Both channels use one scale, in units of body weight.
  function runningGuides(canvas, st, projection, pose) {
    const { width, height, project } = projection;
    const c = size(canvas, width, height);
    const { phase, group, side } = st;
    const f = group.model.force(phase);
    if (st.trace) {
      const points = R.compile(group);
      const trace = [];
      for (let k = 0; k < 100; k++) {
        const m = points[(k + Math.floor(phase)) % 100].markers[side];
        trace.push(project(m.ankle));
      }
      c.setLineDash([3, 5]);
      path(c, trace, hues[side] + '8c', 1.1);
      c.setLineDash([]);
      for (let k = 1; k <= 15; k++)
        path(c, [trace[83 + k], trace[84 + k]], hues[side] + Math.round(35 + 11 * k).toString(16), 0.8 + k / 9);
      if (st.baseline && st.baseline !== group) {
        const base = R.frame(st.baseline, phase).markers[side];
        c.setLineDash([4, 4]);
        path(c, [base.hip, base.knee, base.ankle, base.ball].map(project), '#e4edffa3', 1.4);
        c.setLineDash([]);
      }
      joints(c, projection, pose.markers[side], hues[side], st.joint);
    }
    if (st.vector && f.side && f.vertical > 0.01) {
      const id = f.side === 'R' ? 0 : 1;
      const pt = pose.markers[id].contact;
      const a = project([pt[0], 0, pt[2]]);
      const b = project([pt[0], 0.25 * f.vertical, pt[2] + 0.25 * f.forward]);
      const theta = Math.atan2(b[1] - a[1], b[0] - a[0]);
      c.lineCap = 'round';
      path(c, [a, b], '#08121eb0', 6);
      path(c, [a, b], hues[id], 2.8);
      circle(c, a, 4, '#0b1624', hues[id], 2);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 16) {
        const end = (d) => [b[0] - 11 * Math.cos(theta + d), b[1] - 11 * Math.sin(theta + d)];
        path(c, [end(0.45), b, end(-0.45)], hues[id], 2.8);
      }
    }
  }
  // The backdrop is attached to the finite floor in the same camera.
  // The anatomical angles and crank phase use a single projected pose.
  function cycleGuides(floor, guide, st, projection, pose) {
    const { width, height, project, scale } = projection,
      M = S.PedalModel;
    const base = size(floor, width, height),
      ctx = size(guide, width, height);
    const p = (x, z) => project([x, 0, z]);
    base.save();
    for (let i = -12; i <= 12; i++) {
      path(base, [p(i * 0.14, -2.2), p(i * 0.14, 2.2)], '#6493a42a', 0.65);
      path(base, [p(-2.2, i * 0.14), p(2.2, i * 0.14)], '#6493a42a', 0.65);
    }
    for (const z of [-0.415, 0.46])
      for (const s of [-1, 1]) {
        const [x, y] = p(s * 0.226, z),
          r = scale * 0.16;
        base.save();
        base.translate(x, y);
        base.scale(1, 0.23);
        const shadow = base.createRadialGradient(0, 0, 1, 0, 0, r);
        shadow.addColorStop(0, '#000c');
        shadow.addColorStop(1, '#0000');
        circle(base, [0, 0], r, shadow);
        base.restore();
      }
    base.restore();
    if (!st.trace) return;
    const side = st.side,
      s = side ? 1 : -1,
      m = pose.markers[side];
    const ring = [],
      ankles = [],
      knees = [];
    for (let i = 0; i <= 96; i++) {
      const q = M.leg(s, (2 * Math.PI * i) / 96);
      ring.push(project(q.pedal));
      ankles.push(project(q.ankle));
      knees.push(project(q.knee));
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    path(ctx, ring, '#6dc9e5bb', 1.4);
    ctx.setLineDash([2, 5]);
    path(ctx, ankles, '#87ffe68f', 1.3);
    path(ctx, knees, '#ffbd77ac', 1.5);
    ctx.setLineDash([]);
    const hip = project(m.hip),
      knee = project(m.knee),
      ankle = project(m.ankle),
      plate = project(m.pedal);
    path(ctx, [hip, knee, ankle, plate], '#021b22c7', 4);
    path(ctx, [hip, knee, ankle, plate], '#7debd7db', 1.8);
    path(ctx, [project(M.shaft), plate], '#b1e4ffdb', 1.6);
    for (const pt of [plate, hip, ankle]) circle(ctx, pt, 3.25, '#113341', '#9cfff0', 1.4);
    circle(ctx, knee, 10, '#ffb46938', '#ffc37c88', 0.8);
    circle(ctx, knee, 4.8, '#291f18', '#ffbf75', 2);
    // Outline the projected angle without using it for the numeric readout.
    const from = Math.atan2(hip[1] - knee[1], hip[0] - knee[0]);
    const to = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]);
    const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    ctx.beginPath();
    ctx.arc(knee[0], knee[1], clip(0.098 * scale, 16, 54), from, from + delta, delta < 0);
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = '#ffca7f';
    ctx.stroke();
  }
  function create(node, st, change, select, signal) {
    const running = !!st.group.running,
      riding = !!st.group.riding;
    const id = riding ? '#pd-' : running ? '#rn-' : '#gt-';
    const stage = node.querySelector(id + 'model'),
      floor = node.querySelector(id + 'belt'),
      guide = node.querySelector(id + 'guide');
    const body = B.create(stage, {
      rig: running || riding ? S.ReachRig : R,
      motionPixels: 157000,
      pixels: 864000,
    });
    stage.dataset.renderer = body.info().backend;
    function initial() {
      if (riding) return { yaw: 1.19, pitch: -0.156, zoom: 0.9, x: 0, y: -0.025 };
      return {
        yaw: rigAngle(
          st.side,
          st.tab === 0 && (st.group.condition ? [1, 2, 5, 6, 7].includes(st.muscle) : st.muscle >= 3),
        ),
        pitch: -0.11,
        zoom: 0.94,
        x: 0,
        y: 0.009,
      };
    }
    let view = initial(),
      projection;
    function draw(moving) {
      const base = riding ? S.PedalRig.frame(st.phase) : R.frame(st.group, st.phase);
      const pose = running ? S.ReachRig.walk(base) : base;
      pose.activity = !running && !riding && st.mode === 0;
      const levels = presets[st.mode].slice();
      const layers = [0, 1, 1, 2, 0];
      levels[layers[st.mode]] *= st.opacity;
      projection = body.draw(
        view,
        { pose, levels: riding && st.mode === 4 ? B.presets.state : levels, reveal: riding && st.mode === 4 },
        moving,
      );
      if (!projection) return;
      if (riding) return cycleGuides(floor, guide, st, projection, pose);
      treadmill(floor, projection, pose, st.group, st.phase);
      if (running) runningGuides(guide, st, projection, pose);
      else guides(guide, st, projection, pose);
    }
    function zoom(n, px = stage.clientWidth * 0.5, py = stage.clientHeight * 0.5) {
      const z = clip(view.zoom * n, 0.66, 4.4);
      if (projection && z !== view.zoom) {
        const d = (1 - view.zoom / z) / projection.scale;
        view.x = clip(view.x - (px - stage.clientWidth * 0.5) * d, -0.48, 0.48);
        view.y = clip(view.y + (py - stage.clientHeight * 0.5) * d, -0.84, 0.85);
      }
      view.zoom = z;
      change(true);
    }
    const rotate = (a, b) => {
      view.yaw += a;
      view.pitch = clip(view.pitch + b, -0.96, 0.86);
      change(true);
    };
    function adjust(k) {
      if (k === 'in' || k === 'out')
        return zoom(k === 'in' ? 1.22 : 1 / 1.22, stage.clientWidth / 2, stage.clientHeight * 0.71);
      if (k === 'legs') view = { ...view, zoom: 1.79, y: 0.38, x: 0, pitch: -0.07 };
      if (k === 'home') view = initial();
      if (k === 'side') view.yaw = (st.side ? 1 : -1) * Math.PI * 0.5;
      if (k === 'front') view.yaw = 0;
      if (k === 'back') view.yaw = Math.PI;
      if (k === 'face') view.yaw = initial().yaw;
      if (k === 'vector') view.yaw = (st.side ? 1 : -1) * (st.axis === 2 ? 0.26 : 1.31);
      change(true);
    }
    const on = (event, listener, options = {}) => stage.addEventListener(event, listener, { signal, ...options });
    const pointers = new Map();
    const separation = () => {
      const [a, b] = pointers.values();
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    let down = null;
    on('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down = pointers.size === 1 ? { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 } : null;
    });
    on('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      const dist = pointers.size === 2 ? separation() : 0;
      Object.assign(p, { x: e.clientX, y: e.clientY });
      if (dist > 3) {
        const [a, b] = pointers.values(),
          r = stage.getBoundingClientRect();
        zoom(separation() / dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      } else if (down?.pan) {
        view.x = clip(view.x + dx / (projection?.scale || 400), -0.48, 0.48);
        view.y = clip(view.y - dy / (projection?.scale || 400), -0.84, 0.85);
        change(true);
      } else rotate(-dx * 0.009, -dy * 0.007);
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
    });
    on('lostpointercapture', (e) => pointers.delete(e.pointerId));
    on('pointercancel', (e) => {
      pointers.delete(e.pointerId);
      down = null;
    });
    on('pointerup', (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (!pointers.size && down && !down.moved && !down.pan) {
        const r = stage.getBoundingClientRect();
        if ((running || riding) && projection) {
          const markers = (riding ? S.PedalRig.frame(st.phase) : R.frame(st.group, st.phase)).markers;
          let closest = 36,
            hit;
          for (const [i, m] of markers.entries())
            for (const [j, key] of ['hip', 'knee', 'ankle'].entries()) {
              const [x, y] = projection.project(m[key]),
                d = Math.hypot(x + r.left - e.clientX, y + r.top - e.clientY);
              if (d < closest) {
                hit = [j, i];
                closest = d;
              }
            }
          if (hit) select(...hit);
        } else if (!riding && !running) {
          const part = body.pick(e.clientX - r.left, e.clientY - r.top);
          const index = (st.group.emg.sites || R.parts).indexOf(part?.key);
          if (index >= 0) select(index);
        }
      }
      down = null;
    });
    on('contextmenu', (e) => e.preventDefault());
    on(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = stage.getBoundingClientRect();
        zoom(Math.exp(-clip(e.deltaY, -130, 130) * 0.0016), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    on('keydown', (e) => {
      if (e.key === 'ArrowRight') rotate(0.15, 0);
      else if (e.key === 'ArrowLeft') rotate(-0.15, 0);
      else if (e.key === 'ArrowDown') rotate(0, 0.11);
      else if (e.key === 'ArrowUp') rotate(0, -0.11);
      else if (e.key === '+' || e.key === '=') adjust('in');
      else if (e.key === '-') adjust('out');
      else if (e.key === '0') adjust('home');
      else return;
      e.preventDefault();
    });
    return { draw, adjust, info: body.info, dispose: body.dispose };
  }
  S.GaitScene = Object.freeze({ create, rateColor, hues });
})(globalThis);
