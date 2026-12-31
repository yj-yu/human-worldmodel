/* The rider, chest, sampled airway and flow wheel share a deterministic
 * clock. The macro views are registered to the animated body. */
(function (S) {
  'use strict';
  const B = S.Body,
    H = S.ExerciseStepMask,
    G = S.GasRender,
    T = S.Thorax;
  const { point, mix, sub, mul, add, unit } = S.GaitRig.skeleton;
  const modes = ['body', 'mask', 'meter', 'chest', 'sac', 'leg'];
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const face = (k) => k === 'mask' || k === 'meter';
  const start = (mode) => {
    if (mode === 'sac') return G.initial(mode);
    const [yaw, pitch] = {
      body: [0.92, -0.125],
      mask: [0.7, -0.072],
      meter: [1.017, -0.267],
      chest: [-0.33, 0.179],
      leg: [1.11, -0.058],
    }[mode];
    return { mode, yaw, pitch, zoom: 1 };
  };
  function centered(view, w, h, target, span, across) {
    const base = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = base.project(target);
    return {
      ...view,
      x: 0.795 / 2 - x,
      y: y - 1.825 / 2,
      zoom: (view.zoom * Math.min(h / span, w / across)) / Math.min(h / 1.825, w / 0.795),
    };
  }
  function camera(view, w, h, pose) {
    const head = pose.bones.subarray(16, 24);
    switch (view.mode) {
      case 'mask':
        return centered(view, w, h, point(head, [-0.001, 1.589, 0.045]), 0.349, 0.318);
      case 'meter': {
        const a = H.anchors(pose);
        return centered(view, w, h, mix(a.sample, a.screen, 0.49), 0.19, 0.239);
      }
      case 'chest':
        return centered(view, w, h, point(pose.bones.subarray(8, 16), [0, 1.25, -0.009]), 0.494, 0.465);
      case 'leg':
        return centered(view, w, h, [0, 0.523, 0.07], 1.1, 1.05);
      default:
        // Leave room for orbit controls above the rider on short stages.
        const extra = clamp((465 - h) / 185, 0, 1) * 0.22;
        return centered(view, w, h, [0, 0.881 + extra / 2, 0.026], 2.081 + extra, 1.39);
    }
  }
  function create(root, l, signal, software, redraw, choose) {
    const { t } = l,
      q = (id) => root.querySelector('#ys-' + id);
    const surface = q('stage'),
      host = q('mesh'),
      micro = q('sac'),
      floor = q('floor'),
      guide = q('guide'),
      scale = q('scale');
    const pins = [q('pin1'), q('pin2')];
    const on = (node, key, fn, options) => node.addEventListener(key, fn, { ...options, signal });
    let body = null,
      film = null,
      view = start('body'),
      drag = null,
      tags = true,
      grid = '';
    const teal = '#64ede1',
      amber = '#ffbe7b',
      red = '#ff9487';
    const txt = (node, val) => {
      if (node.textContent !== val) node.textContent = val;
    };
    function reset(mode = view.mode) {
      if (!modes.includes(mode)) throw new RangeError('scene');
      view = start(mode);
      grid = '';
      redraw();
    }
    function orbit(dx, dy) {
      view.yaw = (view.yaw + 0.008 * dx) % (Math.PI * 2);
      view.pitch = clamp(view.pitch + 0.007 * dy, -1.29, 1.29);
      redraw(true);
    }
    function zoom(factor) {
      view.zoom = clamp(view.zoom * factor, 0.61, 3.8);
      redraw(true);
    }
    function attach(cam, pin, k, line, paths) {
      if (!tags || !line) {
        pin.hidden = true;
        return;
      }
      const { width: w, height: h, project } = cam;
      const [p, name, value, link, color, offset] = line;
      const [x, y] = project(p);
      if (x < 1 || x > w || y < 1 || y > h) {
        pin.hidden = true;
        return;
      }
      pin.hidden = false;
      pin.dataset.next = link;
      txt(pin.firstElementChild, name);
      txt(pin.lastElementChild, value);
      pin.style.setProperty('--pin', color);
      const right = k === 0,
        gap = w < 385 ? 6 : 12;
      const edge = right ? w - gap - pin.offsetWidth : gap + pin.offsetWidth;
      const ty = clamp(h * offset, 72, h - 55);
      pin.style.left = (right ? edge : gap) + 'px';
      pin.style.top = ty + 'px';
      const elbow = right ? Math.max(x, edge - 17) : Math.min(x, edge + 17);
      paths.push(
        `<path d="M${x} ${y}L${elbow} ${ty}H${edge}" stroke="${color}" opacity=".73"/><circle cx="${x}" cy="${y}" r="7" stroke="${color}" opacity=".64"/><circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`,
      );
    }
    function wind(cam, a, air) {
      // Short arrows are direction cues. They carry no molecule count.
      const dir = unit(sub(a.screen, a.sample));
      const project = (d) => cam.project(add(a.screen, mul(dir, d)));
      const [x, y] = project(0.004),
        [x1, y1] = project(0.048);
      const dx = x1 - x,
        dy = y1 - y,
        len = Math.hypot(dx, dy);
      if (len < 19 || Math.abs(air.flow) < 20) return '';
      const size = clamp(len / 7, 3, 7);
      const u = dx / len,
        v = dy / len,
        s = air.rising ? -1 : 1;
      const distance = 1 - ((air.volume / 650) % 1);
      const lines = [];
      for (let i = 0; i < 4; i++) {
        const f = (i + distance) / 4,
          bx = x + dx * f,
          by = y + dy * f;
        const opacity = Math.min(1, Math.abs(air.flow) / 860) * Math.sin(Math.PI * f);
        const wing = (side) => [bx - size * (u * s + side * v), by - size * (v * s - side * u)].join(' ');
        lines.push(
          `<path opacity="${opacity}" stroke="${air.rising ? teal : amber}" stroke-width="2.2" stroke-linecap="round" d="M${wing(-1)}L${bx} ${by}L${wing(1)}"/>`,
        );
      }
      return lines.join('');
    }
    function paint(f, skin, gap, quick) {
      const w = surface.clientWidth,
        h = surface.clientHeight;
      if (w < 40 || h < 60 || signal.aborted) return;
      quick = quick || !!drag;
      const mode = view.mode,
        sac = mode === 'sac',
        close = face(mode);
      const valid = f.playable;
      surface.dataset.layer = mode;
      surface.dataset.seconds = f.seconds.toFixed(3);
      surface.dataset.watts = String(f.watts);
      host.hidden = sac || !valid;
      micro.hidden = !sac || !valid;
      scale.hidden = !sac || !valid || !tags;
      q('stop').hidden = valid;
      floor.toggleAttribute('hidden', mode !== 'body' || !valid);
      guide.toggleAttribute('hidden', sac || !valid || !tags);
      if (sac || !valid) for (const pin of pins) pin.hidden = true;
      if (!valid) return;
      const { air } = f;
      surface.dataset.crank = air.crank.toFixed(3);
      surface.dataset.beat = air.beat.toFixed(5);
      surface.dataset.cycle = air.cycle.toFixed(5);
      surface.dataset.inhale = air.rising ? '1' : '0';
      if (sac) {
        film ??= G.create(micro, () => redraw());
        const cam = film.draw(
          view,
          {
            phase: air.phase,
            transit: air.beat - Math.floor(air.beat),
            valid: true,
            track: false,
            inflation: T.expansion(air.volume).t,
          },
          quick,
        );
        if (!cam) return;
        surface.dataset.backend = film.info().backend;
        surface.dataset.triangles = String(film.info().triangles);
        const a = Math.min(w * 0.22, 105) / cam.scale,
          b = 10 ** Math.floor(Math.log10(a));
        const size = b * (a / b >= 5 ? 5 : a / b >= 2 ? 2 : 1);
        scale.style.width = size * cam.scale + 'px';
        txt(scale, +size.toPrecision(3) + ' µm');
        return;
      }
      body ??= B.create(host, {
        studio: true,
        thorax: true,
        rig: H.rig,
        software,
        pixels: 1320000,
        motionPixels: 176000,
        fallback: () => redraw(),
      });
      let pose = S.PedalRig.frame(air.crank);
      if (close || mode === 'chest') pose.props = null;
      if (close || mode === 'body') {
        pose = H.wear(pose, air, mode === 'meter' ? gap : 0, close && !quick);
        pose.closeMask = close;
      }
      const chest = mode === 'chest';
      const levels = close
        ? [1, 0, 0, 1, 0, 0, 0, 0]
        : chest
          ? B.presets.chest
          : mode === 'leg' && skin === 'state'
            ? B.presets.muscle
            : B.presets[skin];
      const cam = body.draw(
        camera(view, w, h, pose),
        {
          pose,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          levels,
          skinStudy: close ? H.study : null,
          reveal: mode === 'body' && skin === 'state',
          diaphragmOnly: chest,
          beat: air.beat,
          breath: air.cycle,
          tidal: air.depth,
        },
        quick,
      );
      if (!cam) return;
      const info = body.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangleCount);
      if (info.shaderErrors?.length) surface.dataset.error = 'shader';
      if (mode === 'body') {
        const key = [w, h, view.yaw, view.pitch, view.zoom].join('/');
        if (grid !== key) {
          grid = key;
          S.CycleBreathScene.backdrop(floor, cam, 'ys-shadow');
        }
      }
      if (!tags) return;
      const paths = [];
      const a = close || mode === 'body' ? H.anchors(pose) : {};
      if (close) paths.push(wind(cam, a, air));
      const find = (id) => {
        const part = body.find(id);
        return S.ReachRig.anchor(part, pose, T.center(part, T.expansion(air.volume)));
      };
      const m = pose.markers[1];
      const meter = [
        a.screen,
        t('유량계', 'Flow meter'),
        (air.flow / 1000).toFixed(2) + ' L/s',
        'meter',
        teal,
        0.285,
      ];
      const lung = [
        find('lung-right-upper'),
        t('폐와 횡격막', 'Lungs'),
        f.row[3].toFixed(1) + t(' 회/분', ' /min'),
        'chest',
        teal,
        0.67,
      ];
      const pedal = [m.pedal, t('페달 토크', 'Torque'), f.torque.toFixed(1) + ' N·m', 'leg', amber, 0.735];
      const heart = [find('FJ2428'), t('심장', 'Heart'), Math.round(f.row[4]) + ' bpm', 'body', red, 0.278];
      const rows =
        mode === 'body'
          ? [
              [
                a.seal,
                t('호흡 마스크', 'Mask'),
                (f.row[2] / f.row[3]).toFixed(2) + ' L',
                'mask',
                teal,
                0.257,
              ],
              lung,
            ]
          : mode === 'chest'
            ? [heart, [lung[0], t('폐포', 'Air sacs'), lung[2], 'sac', teal, 0.725]]
            : mode === 'leg'
              ? [
                  [m.knee, t('무릎 굽힘', 'Knee flexion'), Math.round(m.flex) + '°', 'body', amber, 0.275],
                  pedal,
                ]
              : mode === 'mask'
                ? [
                    meter,
                    [
                      a.sample,
                      t('호기 CO₂', 'Expired CO₂'),
                      f.flow.feCO2.toFixed(1) + '%',
                      'chest',
                      amber,
                      0.76,
                    ],
                  ]
                : [
                    [
                      a.wheel,
                      t('회전 날개', 'Rotor'),
                      air.rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale'),
                      'mask',
                      air.rising ? teal : amber,
                      0.286,
                    ],
                    [a.screen, t('유량', 'Flow'), meter[2], 'mask', teal, 0.744],
                  ];
      guide.setAttribute('viewBox', `0 0 ${w} ${h}`);
      pins.forEach((pin, i) => attach(cam, pin, i, rows[i], paths));
      guide.innerHTML = paths.join('');
    }

    for (const pin of pins) on(pin, 'click', () => choose(pin.dataset.next));
    on(q('reset'), 'click', () => reset());
    on(q('in'), 'click', () => zoom(1.19));
    on(q('out'), 'click', () => zoom(1 / 1.19));
    on(q('labels'), 'click', () => {
      tags = !tags;
      q('labels').setAttribute('aria-pressed', String(tags));
      if (!tags) for (const el of pins) el.hidden = true;
      redraw();
    });
    on(surface, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button,input,select')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      surface.setPointerCapture(e.pointerId);
    });
    on(surface, 'pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    on(surface, 'lostpointercapture', () => {
      drag = null;
      redraw();
    });
    on(
      surface,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.target.closest('button,select')) return;
        e.preventDefault();
        zoom(Math.exp(-clamp(e.deltaY, -95, 95) * 0.0018));
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      if (e.target !== surface) return;
      const d = { ArrowLeft: [-13, 0], ArrowRight: [13, 0], ArrowUp: [0, -13], ArrowDown: [0, 13] }[e.key];
      if (d) orbit(...d);
      else if (e.key === '0') reset();
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.19 : 1.19);
      else return;
      e.stopPropagation();
      e.preventDefault();
    });
    const observer = new ResizeObserver(() => redraw());
    observer.observe(surface);
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        film?.dispose();
        body?.dispose();
      },
      { once: true },
    );
    return { paint, reset };
  }
  S.ExerciseStepScene = Object.freeze({ modes, create, camera, start });
})(globalThis.HWMStudio);
