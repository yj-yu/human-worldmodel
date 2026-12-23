/* Anatomical flow viewer. The surface renderer, leader lines and flow
 * cues share the same camera. Cues indicate pathway and direction only.
 * They do not simulate individual molecules or encode blood velocity. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    P = S.PathwayMesh;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const order = ['systemic', 'kidney', 'transit', 'bladder', 'glucose', 'stomach', 'insulin', 'intestine'];
  const layer = {
    systemic: 3,
    kidney: 5,
    transit: 6,
    bladder: 6,
    glucose: 7,
    stomach: 1,
    insulin: 4,
    intestine: 2,
  };
  const caps = [1, 60, 15, 1, 20, 1, 200, 45];
  const color = {
    water: '#7bdfff',
    stomach: '#ffb598',
    intestine: '#ffc580',
    systemic: '#65f5da',
    glucose: '#ff8586',
    insulin: '#ffe27a',
    kidney: '#f99986',
    transit: '#81ddff',
    bladder: '#89ede8',
  };
  const sites = {
    glucose: [0.022, 1.312, 0.064],
    stomach: [0.068, 1.188, 0.075],
    intestine: [0.061, 0.993, 0.07],
    insulin: [0.024, 1.123, 0.033],
    kidney: [-0.066, 1.098, 0.008],
  };
  const volumes = [
    [0.18, 0.93, 0.76, 0.61, 0.94, 1, 1, 0.98],
    [0.11, 1, 1, 0.25, 0.88, 0.05, 0.03, 0.28],
    [0.1, 0.13, 0.1, 0.49, 1, 0.38, 0.08, 1],
    [0.12, 0.035, 0.025, 0.04, 0.05, 1, 1, 0.88],
  ];
  const centers = [
    [0, 1.132, 0.023, 0.664, 0.39],
    [0, 1.073, 0.05, 0.42, 0.34],
    [0, 1.199, 0.026, 0.457, 0.34],
    [0, 1.027, 0.006, 0.38, 0.29],
  ];
  function origin(mode = 0) {
    return {
      yaw: [0.15, -0.16, -0.29, 0.09][mode],
      pitch: [0.025, 0.15, 0.095, 0.08][mode],
      zoom: 1,
      dx: 0,
      dy: 0,
    };
  }
  function camera(position, w, h, mode = 0, labels = true, target = null) {
    const { yaw, pitch, zoom, dx, dy } = position;
    const [cx, cy, cz, high, wide] = target || centers[mode];
    const margin = labels ? Math.min(125, 0.23 * w) : 10;
    const fit = Math.min(Math.max(100, w - 2 * margin) / wide, (h - 9) / high);
    const view = { yaw, pitch, zoom: (zoom * fit) / Math.min(w / 0.795, h / 1.825), x: 0, y: 0 };
    const f = B.frame(view, w, h),
      [x, y] = f.project([cx, cy, cz]);
    view.x = (w / 2 - x) / f.scale + dx;
    view.y = (y - h / 2) / f.scale + dy;
    return view;
  }
  function snapshot(ledger, base, t, { mode, key, before, delta, selected, tracking }) {
    const levels = volumes[mode].slice();
    const { renal, series } = ledger;
    const pose = P.pose(before ? renal.beforeVolume[t] : renal.volume[t], mode === 3);
    const effects = levels.map(() => 0);
    if (tracking && mode === 1) {
      // The two signs select the renderer's warm and cool palettes here.
      // Magnitude is a fraction of this meal's consumed available carbs.
      // Unassigned uptake must never light up a specific blood vessel.
      const m = ledger.mass,
        total = m.consumed[t];
      if (total > 0) {
        effects[1] = clamp(m.stomach[t] / total, 0, 1);
        effects[2] = -clamp(m.intestine[t] / total, 0, 1);
      }
      return {
        levels,
        effects,
        pose,
        focus: selected ? layer[key] : -1,
        part: selected || 0,
        delta: true,
        reveal: false,
        beat: 0,
      };
    }
    for (const name of order) {
      const a = base.series[name][t],
        b = series[name][t],
        i = layer[name];
      if (a == null || b == null) continue;
      const norm = clamp((b - a) / caps[i], -1, 1);
      if (Math.abs(norm) > Math.abs(effects[i]) || name === key) effects[i] = norm;
    }
    if (key === 'transit' || key === 'bladder') {
      const a = base.series[key][t],
        b = series[key][t];
      effects[6] = a === null || b === null ? 0 : clamp((b - a) / (key === 'transit' ? 1 : 20), -1, 1);
    }
    // A selected layer should remain visible under more superficial organs.
    const focus = layer[key];
    if (mode === 0 && ['kidney', 'transit', 'bladder', 'insulin', 'systemic'].includes(key)) {
      levels[1] = key === 'insulin' ? 0.28 : 0.5;
      levels[2] = focus === 6 ? 0.41 : 0.53;
      levels[3] = focus === 3 ? 0.86 : 0.45;
    }
    return { levels, effects, pose, focus, part: selected || 0, delta, reveal: false, beat: 0 };
  }
  function thumbnail(host, side) {
    const renderer = B.create(host, { studyLayers: P.build().studyLayers, rig: P.rig });
    const view = camera({ ...origin(), zoom: 1.48, dy: 0.039 }, side, side, 0, false);
    renderer.draw(view, { pose: P.pose(240), levels: [0.07, 1, 0.93, 0.8, 1, 1, 1, 0.94], reveal: false });
    return renderer;
  }
  function sample(line, t) {
    const j = clamp(t, 0, 1) * (line.length - 1),
      i = Math.min(line.length - 2, Math.floor(j)),
      k = j - i;
    return [(1 - k) * line[i][0] + k * line[i + 1][0], (1 - k) * line[i][1] + k * line[i + 1][1]];
  }
  function stroke(ctx, pts, c, w) {
    ctx.beginPath();
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    for (let i = 0; i < pts.length; i++) i ? ctx.lineTo(pts[i][0], pts[i][1]) : ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  function disc(ctx, x, y, r, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function flow(ctx, points, c, phase, power) {
    if (points.length < 2 || power <= 0) return;
    stroke(ctx, points, 'rgba(3,17,28,.57)', 3);
    stroke(ctx, points, c + '98', 1.35);
    const count = points.length > 20 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const t = (phase + i / count) % 1;
      const [x, y] = sample(points, t);
      ctx.globalAlpha = (0.6 + power * 0.4) * Math.min(1, 12 * t, 12 * (1 - t));
      const part = Math.min(0.045, 1.2 / points.length);
      stroke(ctx, [sample(points, t - part), [x, y]], c, 2.2);
      disc(ctx, x, y, 5, c + '36');
      disc(ctx, x, y, 2.6, c + '77');
      disc(ctx, x, y, 1.44, '#fff8ef');
    }
    ctx.globalAlpha = 1;
  }
  function pathways(view, pose, { ledger, t, mode, liquid }) {
    const { routes } = P.build(),
      pts = [];
    const add = (name, tint, power) => {
      let path = routes[name];
      if (name.startsWith('down')) path = P.shifted(path, pose);
      pts.push([path.map(view.project), color[tint], clamp(power, 0, 1)]);
    };
    // The apartment can use the same organ geometry for a water
    // ledger. Never light a water path using a carbohydrate flux.
    if (liquid) {
      if (mode === 1 || mode === 0) {
        add('intake', 'water', liquid.intake);
        add('portal', 'water', liquid.absorption);
      }
      if (mode !== 1) {
        for (const path of ['left', 'right']) add(path, 'water', liquid.formation / 2);
        for (const path of ['downLeft', 'downRight']) add(path, 'bladder', liquid.arrival / 2);
      }
      return pts;
    }
    if (mode !== 3) {
      if (mode !== 2) add('intake', 'stomach', ledger.mass.consumed[t] - (ledger.mass.consumed[t - 1] || 0));
      add('portal', 'systemic', ledger.mass.systemicRate[t] * 2);
    }
    if (mode !== 1) {
      add('aorta', 'glucose', ledger.data.glucose[t] / 160);
      add('left', 'glucose', ledger.renal.filtered[t] / 180);
      add('right', 'glucose', ledger.renal.filtered[t] / 180);
      if (mode !== 2) {
        for (const id of ['downLeft', 'downRight']) add(id, 'transit', ledger.renal.incoming[t] / 2);
      }
    }
    return pts;
  }

  const visible = [
    order,
    ['stomach', 'intestine', 'systemic', 'insulin'],
    ['systemic', 'insulin', 'glucose', 'kidney'],
    ['kidney', 'transit', 'bladder'],
  ];
  function leaders(surface, frame, pose, options) {
    const { height: h, width: w, project } = frame;
    const { downRight, portal } = P.build().routes;
    const points = {
      ...sites,
      transit: P.shifted([downRight[Math.floor(downRight.length * 0.48)]], pose)[0],
      systemic: portal[portal.length - 3],
      bladder: pose.center.map((x) => x * 0.001),
    };
    const lists = [[], []];
    const nodes = surface.querySelectorAll('[data-pf-point]');
    for (const node of nodes) {
      const key = node.dataset.pfPoint;
      const [x, y] = project(points[key]);
      node.hidden = !options.labels || !visible[options.mode].includes(key) || x < 0 || x > w || y < 0 || y > h;
      if (node.hidden) continue;
      const left = order.indexOf(key) < 4;
      const reverse = frame.m[0] < 0;
      lists[Number(left === reverse)].push({ key, x, y, node });
    }
    const pins = [];
    lists.forEach((items, side) => {
      if (!items.length) return;
      items.sort((a, b) => a.y - b.y);
      const gap = Math.min((h - 10) / items.length, items[0].node.offsetHeight + Math.min(14, h * 0.016));
      let floor = gap * 0.5 + 5;
      for (let i = 0; i < items.length; i++) {
        const { key, node, x, y } = items[i];
        const ty = clamp(y, floor, h - 5 - gap * (items.length - i - 0.5));
        const tx = side ? w - node.offsetWidth - 7 : 7;
        const edge = side ? tx : tx + node.offsetWidth;
        node.style.transform = `translate(${Math.round(tx)}px,${Math.round(ty - node.offsetHeight / 2)}px)`;
        const run = Math.min(22, Math.abs(edge - x) * 0.44);
        pins.push({
          key,
          x,
          y,
          line: [
            [x, y],
            [x + Math.sign(edge - x) * run, ty],
            [edge, ty],
          ],
        });
        floor = ty + gap;
      }
    });
    return pins;
  }
  function create(surface, pick, { sections = false } = {}) {
    const abort = new AbortController();
    const on = (node, name, fn, opts = {}) => node.addEventListener(name, fn, { ...opts, signal: abort.signal });
    const model = surface.querySelector('.pf-geometry'),
      glass = surface.querySelector('.pf-glass');
    const renderer = B.create(model, {
      studyLayers: sections ? P.comparisonLayers() : P.build().studyLayers,
      rig: P.rig,
      pixels: 860000,
      motionPixels: 165000,
    });
    const ctx = glass.getContext('2d');
    let state,
      position = origin(),
      projection,
      arcs = [],
      pins = [],
      drawId = 0,
      tickId = 0,
      last = 0,
      phase = 0.45,
      needsFull = false,
      disposed = false;
    function paint(currentPose) {
      if (!projection) return;
      const { width: w, height: h, scale } = projection;
      const r = Math.min(2, Math.max(1, root.devicePixelRatio || 1));
      if (glass.width !== Math.round(w * r) || glass.height !== Math.round(h * r)) {
        glass.width = Math.round(w * r);
        glass.height = Math.round(h * r);
      }
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = ctx.lineCap = 'round';
      if (state.tracers) {
        for (const [points, c, power] of arcs) flow(ctx, points, c, phase, power);
      }
      for (const { line, key, x, y } of pins) {
        const active = key === state.key;
        const c = color[key];
        stroke(ctx, line, '#00101b78', 2.7);
        stroke(ctx, line, c + (active ? 'ed' : '9d'), active ? 1.6 : 1);
        if (active) disc(ctx, x, y, 10, c + '42');
        disc(ctx, x, y, active ? 5 : 3.8, '#0b2332');
        disc(ctx, x, y, active ? 3.6 : 2.38, c);
        disc(ctx, x, y, 1.1, 'white');
      }
      if (sections && state.overlay) state.overlay(ctx, projection, currentPose);
      else if (h >= 300) {
        const mm = [100, 50, 20, 10, 5].find((n) => n * scale * 0.001 < Math.min(83, w * 0.2)) || 5;
        const x = (w - mm * scale * 0.001) * 0.5,
          b = w - x,
          y = h - 9;
        ctx.shadowColor = '#010a12';
        ctx.shadowBlur = 4;
        ctx.fillStyle = '#abccdf';
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(mm + ' mm', w * 0.5, y - 4);
        stroke(
          ctx,
          [
            [x, y - 3],
            [x, y],
            [b, y],
            [b, y - 3],
          ],
          '#b9d9e5',
          1,
        );
        ctx.shadowBlur = 0;
      }
    }
    function tick(time) {
      tickId = 0;
      if (!state || !state.tracers || !state.motion || document.hidden || disposed || !model.clientWidth) return;
      if (time - last >= 32) {
        phase = (phase + Math.min(80, time - last) * 0.00022) % 1;
        last = time;
        paint();
      }
      tickId = requestAnimationFrame(tick);
    }
    function animate() {
      if (!tickId && state?.tracers && state.motion && !document.hidden && !disposed)
        tickId = requestAnimationFrame(tick);
    }
    function draw(moving = false) {
      if (disposed || !state || !model.clientWidth || !model.clientHeight) return;
      const { ledger, base, t, mode, labels } = state;
      const view = camera(position, model.clientWidth, model.clientHeight, mode, labels, state.target);
      const data = snapshot(ledger, base, t, state);
      if (sections && mode === 3) {
        // The replay supplies an instantaneous inventory. Leave both
        // minute ledgers untouched. Keep a fixed camera as the shell shrinks.
        data.pose = P.pose(state.volume, true);
        if (state.section) {
          data.pose.section = true;
          data.levels.fill(0);
          data.levels[6] = 1;
          data.plane = [0, 0, -1, data.pose.center[2] / 1000 + 1e-6];
        }
      }
      projection = renderer.draw(view, data, moving);
      if (!projection) return;
      arcs = state.tracers ? pathways(projection, data.pose, state) : [];
      pins = leaders(surface, projection, data.pose, state);
      paint(data.pose);
      animate();
    }
    function queue(final) {
      needsFull = needsFull || final;
      if (!drawId)
        drawId = requestAnimationFrame(() => {
          drawId = 0;
          draw(!needsFull);
          needsFull = false;
        });
    }
    const pointers = new Map();
    let gesture = null,
      wheel;
    const distance = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const local = (e) => {
      const box = model.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    function zoom(factor, point) {
      const p = projection;
      const z = clamp(position.zoom * factor, 0.72, 3.6);
      if (point && p) {
        const gain = (1 - position.zoom / z) / p.scale;
        position.dx = clamp(position.dx - (point[0] - p.width * 0.5) * gain, -0.14, 0.14);
        position.dy = clamp(position.dy + (point[1] - p.height * 0.5) * gain, -0.24, 0.24);
      }
      position.zoom = z;
    }
    on(model, 'pointerdown', (e) => {
      if (e.button !== 0 || pointers.size >= 2) return;
      const point = local(e);
      pointers.set(e.pointerId, point);
      model.setPointerCapture(e.pointerId);
      const two = pointers.size === 2;
      gesture = {
        point,
        initial: { ...position },
        moved: two,
        gap: two ? Math.max(1, distance([...pointers.values()])) : 0,
        pan: e.shiftKey || state.pan,
      };
    });
    on(model, 'pointermove', (e) => {
      if (!pointers.has(e.pointerId) || !gesture || !projection) return;
      const point = local(e);
      pointers.set(e.pointerId, point);
      const {
        point: [x, y],
        initial: from,
        pan,
        gap,
      } = gesture;
      const dx = point[0] - x,
        dy = point[1] - y;
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
      gesture.moved = true;
      if (pointers.size === 2)
        position.zoom = clamp((from.zoom * distance([...pointers.values()])) / gap, 0.72, 3.6);
      else if (pan) {
        position.dx = clamp(from.dx + dx / projection.scale, -0.19, 0.19);
        position.dy = clamp(from.dy - dy / projection.scale, -0.25, 0.25);
      } else {
        position.yaw = from.yaw - dx * 0.009;
        position.pitch = clamp(from.pitch - dy * 0.008, -1.1, 1.1);
      }
      queue(false);
    });
    function up(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) {
        gesture = { point: [...pointers.values()][0], initial: { ...position }, pan: state.pan, moved: true };
        return;
      }
      if (!gesture?.moved && e.type === 'pointerup') {
        const part = renderer.pick(...local(e));
        if (part && P.signal(part)) pick(P.signal(part), part);
      } else queue(true);
      gesture = null;
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) on(model, event, up);
    on(
      model,
      'wheel',
      (e) => {
        if (e.ctrlKey) return;
        e.preventDefault();
        zoom(Math.exp(clamp(-e.deltaY * 0.0015, -0.24, 0.24)), local(e));
        queue(false);
        clearTimeout(wheel);
        wheel = setTimeout(() => queue(true), 130);
      },
      { passive: false },
    );
    function action(cmd) {
      if (cmd === 'reset') position = origin(state.mode);
      else if (cmd === 'plus' || cmd === 'minus') zoom(cmd === 'plus' ? 1.2 : 1 / 1.2);
      else if (cmd === 'back') position.yaw += Math.PI;
      else if (cmd === 'left' || cmd === 'right') position.yaw += (cmd === 'left' ? 1 : -1) * 0.22;
      else if (cmd === 'up' || cmd === 'down')
        position.pitch = clamp(position.pitch + (cmd === 'up' ? 1 : -1) * 0.14, -1.1, 1.1);
      else return false;
      queue(true);
      return true;
    }
    on(model, 'keydown', (e) => {
      const cmd = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        '+': 'plus',
        '=': 'plus',
        '-': 'minus',
        Home: 'reset',
      }[e.key];
      if (cmd && action(cmd)) e.preventDefault();
    });
    const observer = new ResizeObserver(() => queue(true));
    observer.observe(model);
    on(document, 'visibilitychange', animate);
    return {
      action,
      info: renderer.info,
      render(next, moving = false) {
        if (state?.mode !== next.mode) position = origin(next.mode);
        state = next;
        draw(moving);
      },
      dispose() {
        disposed = true;
        observer.disconnect();
        abort.abort();
        clearTimeout(wheel);
        cancelAnimationFrame(tickId);
        cancelAnimationFrame(drawId);
        renderer.dispose();
      },
    };
  }
  S.PathwayStage = Object.freeze({ create, thumbnail, snapshot, camera, origin, order, color, pathways, flow });
})(globalThis);
