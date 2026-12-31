/* The comparison uses one depth renderer with separate cameras, rigs,
 * heart phases and respiratory states. The references below the fibre
 * scale have their own physical axes. They never inherit a joint angle. */
(function (S) {
  'use strict';
  const B = S.Body,
    R = S.ReachRig,
    G = S.MealRideMicro;
  const modes = ['pair', 'body', 'digest', 'tract', 'leg', 'fiber', 'unit', 'glut'];
  const close = (k) => k === 'digest' || k === 'tract';
  const fine = (k) => k === 'fiber' || k === 'unit' || k === 'glut';
  const clip = (x, a, b) => Math.max(a, Math.min(x, b));
  const tab = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
  };
  const tau = 2 * Math.PI;
  function home(mode) {
    if (fine(mode)) return G.initial(mode);
    const [yaw, pitch] = {
      pair: [0, -0.105],
      body: [0.95, -0.127],
      leg: [1.18, -0.147],
      tract: [0.105, 0.042],
      digest: [-0.175, 0.118],
    }[mode];
    return { mode, yaw, pitch, zoom: 1 };
  }
  function camera(view, w, h, pose, index) {
    const { mode } = view;
    const pelvic = mode === 'tract',
      leg = mode === 'leg',
      pair = mode === 'pair';
    const seated = pose?.seated || 0;
    const yaw = view.yaw + (pair ? (index ? 0.97 : -0.97) : 0);
    const v = { ...view, yaw };
    let center = [0, 0.849, -0.105 * seated],
      span = 2.04,
      width = pair ? 1.22 : 1.26;
    if (close(mode)) {
      center = [0, pelvic ? 0.996 : 1.041, 0];
      if (pose) center = R.point(pose.bones.subarray(0, 8), center);
      span = pelvic ? 0.505 : 0.556;
      width = 0.475;
    } else if (leg) {
      const m = pose?.markers?.[1];
      if (m) center = m.knee.map((a, j) => 0.54 * a + 0.46 * m.hip[j]);
      else center = [0, 0.73, 0];
      span = 0.942;
      width = 0.952;
    }
    const base = B.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = base.project(center);
    return {
      ...v,
      x: 0.795 / 2 - x,
      y: y - 1.825 / 2,
      zoom: (view.zoom * Math.min(h / span, w / width)) / Math.min(h / 1.825, w / 0.795),
    };
  }
  function create(root, l, software, signal, repaint, select) {
    const { t } = l,
      q = (k) => root.querySelector('#mr-' + k);
    const surface = q('surface'),
      body = q('body'),
      micro = q('micro'),
      ruler = q('scale'),
      guides = q('guides');
    const floors = [q('floor0'), q('floor1')],
      pins = [q('pin0'), q('pin1')];
    const on = (el, k, fn, opts = {}) => el.addEventListener(k, fn, { ...opts, signal });
    let view = home('pair'),
      renderer,
      film,
      drag,
      labels = true,
      grids = [];
    function reset(k = view.mode) {
      view = home(k);
      grids = [];
      repaint();
    }
    function zoom(f) {
      view.zoom = clip(view.zoom * f, 0.6, 3.7);
      repaint(true);
    }
    function orbit(dx, dy) {
      view.yaw = (view.yaw + 0.009 * dx) % tau;
      view.pitch = clip(view.pitch + 0.008 * dy, -1.24, 1.24);
      repaint(true);
    }
    function ground(i, cam, key) {
      if (grids[i] === key) return;
      grids[i] = key;
      S.CycleBreathScene.backdrop(floors[i], cam, 'mr-shadow-' + i);
    }
    function mark(cam, marks) {
      const { width: w, height: h } = cam,
        shapes = [];
      guides.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      pins.forEach((el, i) => {
        const m = marks[i];
        el.hidden = true;
        if (!labels || !m) return;
        const [pt, name, line, link, ink] = m,
          [x, y] = cam.project(pt);
        if (x < 6 || y < 6 || x > w - 6 || y > h - 6) return;
        el.hidden = false;
        el.dataset.link = link;
        el.style.setProperty('--mark', ink);
        tab(el.firstElementChild, name);
        tab(el.lastElementChild, line);
        const right = i === 0;
        const edge = right ? w - el.offsetWidth - 10 : 10 + el.offsetWidth;
        const bend = right ? Math.max(x, edge - 16) : Math.min(x, edge + 16);
        const ty = clip(h * (right ? 0.271 : 0.704), w <= 375 ? 97 : 70, h - 45);
        if ((right ? x >= edge - 5 : x <= edge + 5) && Math.abs(ty - y) < 33) {
          el.hidden = true;
          return;
        }
        el.style.left = (right ? edge : 10) + 'px';
        el.style.top = ty + 'px';
        shapes.push(
          `<g stroke="${ink}"><path d="M${x} ${y}L${bend} ${ty}H${edge}" opacity=".7"/><circle cx="${x}" cy="${y}" r="7" opacity=".79"/><circle cx="${x}" cy="${y}" r="2.6" fill="${ink}"/></g>`,
        );
      });
      guides.innerHTML = shapes.join('');
    }
    function full(w, h, v, quick) {
      if (!renderer)
        renderer = B.create(body, {
          studio: true,
          thorax: true,
          digestive: true,
          tract: true,
          rig: R,
          pixels: 1300000,
          motionPixels: 173000,
          software,
          fallback: () => repaint(),
        });
      const { mode } = view,
        paired = mode === 'pair',
        closeup = close(mode);
      const width = paired ? w * 0.5 : w;
      const focus =
        mode === 'leg' ? (v.skin === 'skeleton' ? 'skeleton' : 'muscle') : closeup ? mode : v.skin;
      const minute = v.pair.start + v.minute;
      const sample = (i) => {
        const { pose, state } = v.frames[i];
        const clean = pose && closeup ? { ...pose, props: null } : pose;
        return {
          pose: clean,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          levels: B.presets[focus],
          reveal: focus === 'state',
          diaphragmOnly: focus === 'chest',
          beat: state.beat,
          breath: state.breath,
          tidal: state.tidal,
          gutMode: mode === 'digest' ? 'route' : null,
          tractOnly: mode === 'tract',
          bladder: v.pair.arms[i].data.bladder[minute],
        };
      };
      const right = sample(1);
      if (paired) {
        const left = sample(0);
        left.camera = camera(view, width, h, left.pose, 0);
        right.reference = left;
      }
      const cam = renderer.draw(camera(view, width, h, right.pose, 1), right, quick);
      if (!cam) return;
      const info = renderer.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangleCount);
      if (paired || mode === 'body') {
        const basis = [mode, w, h, view.yaw, view.pitch, view.zoom].join('/');
        if (paired)
          ground(0, B.frame(right.reference.camera, width, h), basis + '/' + right.reference.camera.x);
        ground(1, cam, basis + '/' + cam.x);
      }
      if (paired) return;
      const { pose, state } = v.frames[1],
        marker = pose?.markers?.[1];
      const site = (id) => S.BodyTract.center(renderer.find(id), right.bladder, pose, R);
      const red = '#ffa3a1',
        green = '#6de9cc',
        gold = '#ffc483';
      const thigh = marker ? marker.knee.map((x, k) => x * 0.45 + marker.hip[k] * 0.55) : site('FJ1433');
      const knee = marker?.knee || site('FJ1433');
      const toFiber = [thigh, t('근섬유', 'Fibre'), t('단면 확대', 'See inside'), 'fiber', gold];
      const toBlood = [site('FJ2428'), t('심장', 'Heart'), Math.round(state.hr) + ' bpm', 'body', red];
      const glucose = [
        site('FJ3411'),
        t('혈당', 'Glucose'),
        v.pair.arms[1].data.glucose[minute].toFixed(1) + ' mg/dL',
        'digest',
        green,
      ];
      if (mode === 'leg') {
        const joint = [
          knee,
          t('무릎', 'Knee'),
          Number.isFinite(marker?.flex) ? marker.flex.toFixed(0) + '°' : t('전신', 'Full body'),
          'body',
          green,
        ];
        mark(cam, [toFiber, joint]);
      } else if (mode === 'tract') {
        const bladder = [
          site('FJ3149'),
          t('방광 잔량', 'In bladder'),
          right.bladder.toFixed(1) + ' mL',
          'pair',
          gold,
        ];
        const kidney = [
          site('FJ3147'),
          t('누적 요당', 'Total to urine'),
          v.pair.arms[1].data.glucoseLoss[minute].toFixed(2) + ' mg',
          'digest',
          green,
        ];
        mark(cam, [kidney, bladder]);
      } else if (mode === 'digest') {
        const meal = v.pair.balance().meal[1];
        const stomach = [
          site('FJ2564'),
          t('위 · 탄수화물', 'Stomach'),
          meal.stomach[minute].toFixed(2) + ' g',
          'body',
          gold,
        ];
        const intestine = [
          site('FJ2616'),
          t('소장 · 탄수화물', 'Intestine'),
          meal.intestine[minute].toFixed(2) + ' g',
          'tract',
          green,
        ];
        mark(cam, [stomach, intestine]);
      } else
        mark(cam, [
          focus === 'circulation' || focus === 'chest' ? toBlood : glucose,
          [thigh, t('넓적다리', 'Thigh'), t('근육 확대', 'See muscle'), 'leg', gold],
        ]);
    }
    function paint(v, quick) {
      const w = surface.clientWidth,
        h = surface.clientHeight;
      if (signal.aborted || w < 40 || h < 58) return;
      const mode = view.mode,
        detail = fine(mode);
      const [a, b] = v.frames;
      Object.assign(surface.dataset, {
        layer: mode,
        seconds: v.seconds.toFixed(4),
        minute: String(v.minute),
        phase: b.phase.toFixed(5),
        rpm: String(b.pedal?.rpm ?? 0),
        a: activity(a),
        b: activity(b),
        labels: String(labels),
        posture: String(v.micro.posture),
        structure: String(v.micro.structure),
      });
      for (const [i, f] of [a, b].entries()) {
        const el = q('read' + i);
        el.hidden = mode !== 'pair';
        if (mode === 'pair') {
          tab(el.querySelector('span'), posture(f, t));
          tab(el.querySelector('b'), Math.round(f.state.hr) + ' bpm');
          tab(el.querySelector('small'), f.state.breaths.toFixed(1) + t(' 회/분', ' br/min'));
        }
      }
      body.hidden = detail;
      micro.hidden = !detail;
      floors[0].toggleAttribute('hidden', mode !== 'pair');
      floors[1].toggleAttribute('hidden', mode !== 'body' && mode !== 'pair');
      guides.toggleAttribute('hidden', detail || mode === 'pair' || !labels);
      if (detail || mode === 'pair') for (const pin of pins) pin.hidden = true;
      ruler.hidden = !labels || !detail;
      surface.dataset.tight = String(w < 454);
      if (!detail) return full(body.clientWidth, body.clientHeight, v, quick);
      film ??= G.create(micro, () => repaint());
      const cam = film.draw(view, { ...v.micro, beats: b.state.beats }, quick);
      if (!cam) return;
      const info = film.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangles);
      const max = Math.min(108, w * 0.255) / cam.scale;
      const power = 10 ** Math.floor(Math.log10(max));
      const size = power * (max >= 5 * power ? 5 : max >= 2 * power ? 2 : 1);
      ruler.style.width = size * cam.scale + 'px';
      tab(ruler, Number(size.toPrecision(3)) + (mode === 'glut' ? ' Å' : ' µm'));
    }
    for (const pin of pins) on(pin, 'click', () => select(pin.dataset.link));
    on(q('home'), 'click', () => reset());
    on(q('in'), 'click', () => zoom(1.2));
    on(q('out'), 'click', () => zoom(1 / 1.2));
    on(q('labels'), 'click', () => {
      labels = !labels;
      q('labels').setAttribute('aria-pressed', String(labels));
      repaint();
    });
    on(surface, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button,select')) return;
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
      repaint();
    });
    on(
      surface,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.target.closest('button,select')) return;
        e.preventDefault();
        zoom(Math.exp(-clip(e.deltaY, -120, 120) * 0.00165));
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      if (e.target !== surface) return;
      const u = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
      if (!u) return;
      e.preventDefault();
      e.stopPropagation();
      orbit(...u);
    });
    const observer = new ResizeObserver(() => repaint());
    observer.observe(surface);
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        renderer?.dispose();
        film?.dispose();
      },
      { once: true },
    );
    return { reset, paint };
  }
  function activity(f) {
    return f.pedal ? 'ergometer' : f.item ? (f.item.group.running ? 'run' : 'walk') : f.posture || 'neutral';
  }
  function posture(f, t) {
    const key = activity(f);
    return (
      {
        ergometer: t('페달링', 'Cycling'),
        run: t('달리기', 'Running'),
        walk: t('걷기', 'Walking'),
        seated: t('앉음', 'Seated'),
        rise: t('일어서기', 'Rising'),
        lower: t('앉는 중', 'Sitting'),
        drink: t('마시기', 'Drinking'),
      }[key] || t('기본 자세', 'Neutral')
    );
  }
  S.MealRideScene = Object.freeze({ create, home, modes, fine, posture, camera });
})(globalThis.HWMStudio);
