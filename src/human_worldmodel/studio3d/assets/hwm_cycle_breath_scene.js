/* A single time sample drives the pedal rig, chest, heart and capillary
 * inset. The lung field is volume constrained in the unposed atlas.
 * Flow cues show bed turnover, not a local velocity or cell measurement. */
(function (S) {
  'use strict';
  const B = S.Body,
    T = S.Thorax,
    R = S.ReachRig,
    P = S.PedalModel,
    G = S.GasRender;
  const tau = 2 * Math.PI;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const modes = ['body', 'chest', 'sac', 'vessel', 'leg'];
  const fine = (k) => k === 'sac' || k === 'vessel';
  function home(mode) {
    if (fine(mode)) return G.initial(mode);
    const [yaw, pitch] = { body: [1.04, -0.14], chest: [-0.22, 0.19], leg: [1.06, -0.05] }[mode];
    return { yaw, pitch, zoom: 1, mode };
  }
  function frame(view, w, h, focus) {
    const { mode, zoom } = view;
    const [target, height, width] =
      mode === 'chest'
        ? [focus, 0.493, 0.448]
        : mode === 'leg'
          ? [[0, 0.534, 0.041], 1.12, 1.09]
          : [[0, 0.866, 0.007], 2.025, 1.237];
    const base = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = base.project(target);
    return {
      ...view,
      x: 0.795 / 2 - x,
      y: y - 1.825 / 2,
      zoom: (zoom * Math.min(h / height, w / width)) / Math.min(h / 1.825, w / 0.795),
    };
  }
  function backdrop(svg, cam, shadowId = 'cb-shadow') {
    const { project, width: w, height: h, scale } = cam;
    const f = (x, z) =>
      project([x, 0, z])
        .slice(0, 2)
        .map((x) => x.toFixed(2))
        .join(' ');
    const points = (r, theta) => f(r * Math.cos(theta), r * Math.sin(theta));
    const ring = (r) =>
      Array.from({ length: 86 }, (_, i) => (i ? ' L' : 'M') + points(r, (tau * i) / 86)).join('') + ' Z';
    const lines = [];
    for (let i = 0; i < 60; i++) {
      const phi = (tau * i) / 60;
      lines.push('M' + points(0.837, phi) + 'L' + points(i % 5 === 0 ? 0.798 : 0.821, phi));
    }
    const shadow = (x) => {
      const [cx, cy] = project([x, 0, 0]);
      return `<ellipse cx="${cx}" cy="${cy}" rx="${scale * 0.69}" ry="${scale * 0.084}" fill="url(#${shadowId})"/>`;
    };
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = `<defs><radialGradient id="${shadowId}"><stop stop-color="#01060f" stop-opacity=".89"/><stop offset="1" stop-color="#01060f" stop-opacity="0"/></radialGradient></defs>
    <path d="${ring(0.85)}" fill="#24516d" fill-opacity=".17" stroke="#6799bc" stroke-opacity=".43"/>
    <g fill="none" stroke="#6196bc"><path d="${ring(0.745) + ring(0.713)}" stroke-opacity=".21"/><path d="${lines.join(' ')}" stroke-opacity=".57"/></g>${shadow(0)}`;
  }
  function create(root, l, software, signal, repaint, select) {
    const { t } = l;
    const q = (id) => root.querySelector('#cb-' + id),
      surface = q('surface'),
      base = q('body'),
      micro = q('micro');
    const guides = q('guides'),
      floor = q('floor'),
      pins = [q('pin0'), q('pin1')],
      ruler = q('scale');
    const on = (el, key, fn, options = {}) => el.addEventListener(key, fn, { ...options, signal });
    let view = home('body'),
      body = null,
      film = null,
      labels = true,
      grid = '',
      dragging = null;
    function reset(k = view.mode) {
      view = home(k);
      grid = '';
      repaint();
    }
    function zoom(factor) {
      view.zoom = clip(view.zoom * factor, 0.64, 3.75);
      repaint(true);
    }
    function orbit(x, y) {
      view.yaw = (view.yaw + x * 0.009) % tau;
      view.pitch = clip(view.pitch + y * 0.008, -1.27, 1.27);
      repaint(true);
    }
    function mark(cam, marks) {
      const w = cam.width,
        h = cam.height;
      const shapes = [];
      guides.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      pins.forEach((el, i) => {
        const item = marks[i];
        if (!labels || !item) {
          el.hidden = true;
          return;
        }
        const { point, name, line, link, color } = item;
        const [x, y] = cam.project(point);
        if (!(x > 4 && x < w - 4 && y > 6 && y < h - 6)) {
          el.hidden = true;
          return;
        }
        el.hidden = false;
        if (el.dataset.next !== link || el.firstElementChild.textContent !== name) {
          el.dataset.next = link;
          el.firstElementChild.textContent = name;
          el.style.setProperty('--cb-signal', color);
        }
        if (el.lastElementChild.textContent !== line) el.lastElementChild.textContent = line;
        const right = i === 0;
        const ty = clip(h * (right ? 0.259 : 0.691), w <= 480 ? 104 : 78, h - 48);
        const edge = right ? w - 10 - el.offsetWidth : 10 + el.offsetWidth;
        el.style.top = ty + 'px';
        el.style.left = (right ? edge : 10) + 'px';
        const bend = right ? Math.max(x, edge - 18) : Math.min(x, edge + 18);
        shapes.push(
          `<path d="M${x} ${y} L${bend} ${ty} H${edge}" stroke="${color}" opacity=".68"/><circle cx="${x}" cy="${y}" r="7" stroke="${color}" opacity=".74"/><circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`,
        );
      });
      guides.innerHTML = shapes.join('');
    }
    function whole(w, h, v, quick) {
      if (!body)
        body = B.create(base, {
          studio: true,
          thorax: true,
          rig: R,
          pixels: 1270000,
          motionPixels: 183000,
          software,
          fallback: () => repaint(),
        });
      const { air, watts, rpm, hr, row, skin } = v;
      const pose = S.PedalRig.frame(air.crank);
      const chest = T.expansion(air.volume);
      const find = (id) => {
        const part = body.find(id);
        return R.anchor(part, pose, T.center(part, chest));
      };
      const center = R.anchor(body.find('FJ2428'), pose, [0, 1.249, -0.016]);
      const close = view.mode === 'chest',
        leg = view.mode === 'leg';
      // The handlebar and computer would occlude the heart and diaphragm.
      if (close) pose.props = null;
      const preset = close
        ? [0.074, 0.94, 0.2, 0.025, 0.034, 0.87, 1, 0.135]
        : leg
          ? B.presets[skin === 'skeleton' ? 'skeleton' : 'muscle']
          : B.presets[skin];
      const cam = body.draw(
        frame(view, w, h, center),
        {
          pose,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          levels: preset,
          reveal: !leg && !close && skin === 'state',
          diaphragmOnly: close,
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
      const key = [w, h, view.yaw, view.pitch, view.zoom, view.mode].join('/');
      if (!leg && !close && key !== grid) {
        grid = key;
        backdrop(floor, cam);
      }
      const m = pose.markers[1];
      const lung = {
        point: find('lung-right-upper'),
        name: close ? t('폐포 보기', 'Air sacs') : t('폐와 횡격막', 'Lungs'),
        line: row.frequency.toFixed(1) + t(' 회/분', ' /min'),
        link: close ? 'sac' : 'chest',
        color: '#70efde',
      };
      const beat = {
        point: find('FJ2428'),
        name: t('심장과 혈류', 'Blood flow'),
        line: Math.round(hr) + ' bpm',
        link: 'vessel',
        color: '#ff948b',
      };
      const knee = {
        point: m.knee,
        name: t('무릎', 'Knee'),
        line: m.flex.toFixed(0) + '°',
        link: 'body',
        color: '#f6bc73',
      };
      const pedal = {
        point: m.pedal,
        name: t('페달 토크', 'Crank torque'),
        line: P.torque(watts, rpm).toFixed(1) + ' N·m',
        link: leg ? 'body' : 'leg',
        color: '#f5bd79',
      };
      mark(cam, leg ? [knee, pedal] : [lung, close ? beat : pedal]);
    }
    function paint(v, quick) {
      const w = surface.clientWidth,
        h = surface.clientHeight;
      if (w < 30 || h < 50 || signal.aborted) return;
      const mode = view.mode,
        detail = fine(mode);
      surface.dataset.layer = mode;
      surface.dataset.seconds = v.air.seconds.toFixed(4);
      surface.dataset.rpm = String(v.rpm);
      surface.dataset.phase = v.air.crank.toFixed(4);
      surface.dataset.volume = v.air.volume.toFixed(3);
      surface.dataset.watts = String(v.watts);
      floor.toggleAttribute('hidden', mode !== 'body');
      base.hidden = detail;
      micro.hidden = !detail;
      guides.toggleAttribute('hidden', detail || !labels);
      ruler.hidden = !detail || !labels;
      if (!detail) return whole(w, h, v, quick);
      for (const el of pins) el.hidden = true;
      if (!film) film = G.create(micro, () => repaint());
      const cycles = v.air.seconds / v.bed.seconds;
      const cam = film.draw(
        view,
        {
          phase: v.air.phase,
          transit: cycles - Math.floor(cycles),
          valid: true,
          track: false,
          inflation: T.expansion(v.air.volume).t,
        },
        quick,
      );
      if (!cam) return;
      const info = film.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangles);
      const max = Math.min(w * 0.25, 100) / cam.scale;
      const baseSize = 10 ** Math.floor(Math.log10(max));
      const um = baseSize * (max >= 5 * baseSize ? 5 : max >= 2 * baseSize ? 2 : 1);
      ruler.style.width = um * cam.scale + 'px';
      ruler.textContent = Number(um.toPrecision(3)) + ' µm';
    }
    for (const pin of pins) on(pin, 'click', () => select(pin.dataset.next));
    on(q('home'), 'click', () => reset());
    on(q('in'), 'click', () => zoom(1.18));
    on(q('out'), 'click', () => zoom(1 / 1.18));
    on(q('labels'), 'click', () => {
      labels = !labels;
      q('labels').setAttribute('aria-pressed', String(labels));
      repaint();
    });
    on(surface, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button,select')) return;
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
      surface.setPointerCapture(e.pointerId);
    });
    on(surface, 'pointermove', (e) => {
      if (dragging?.id !== e.pointerId) return;
      orbit(e.clientX - dragging.x, e.clientY - dragging.y);
      dragging.x = e.clientX;
      dragging.y = e.clientY;
    });
    on(surface, 'lostpointercapture', () => {
      dragging = null;
      repaint();
    });
    on(
      surface,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.target.closest('button,select')) return;
        e.preventDefault();
        zoom(Math.exp(-clip(e.deltaY, -120, 120) * 0.0016));
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      if (e.target !== surface) return;
      const v = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
      if (!v) return;
      orbit(...v);
      e.stopPropagation();
      e.preventDefault();
    });
    const observer = new ResizeObserver(() => repaint());
    observer.observe(surface);
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        body?.dispose();
        film?.dispose();
      },
      { once: true },
    );
    return { paint, reset };
  }
  S.CycleBreathScene = Object.freeze({ create, modes, backdrop });
})(globalThis.HWMStudio);
