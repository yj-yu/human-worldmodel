/* One posed reference atlas. Pin positions, organ views, breathing, heart
 * and walking come from the existing body and movement solvers. All masses
 * refer to the selected meal. CGM values never alter this renderer. */
(function (S) {
  'use strict';
  const B = S.Body;
  const J = S.JetMealScene;
  const Panel = S.MealGesturePanel;
  const { icon } = S.WorldView;
  const layers = ['state', 'digest', 'circulation'];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function markup(t) {
    const button = (key, text, symbol) =>
      `<button type="button" id="mu-${key}" title="${text}" aria-label="${text}">${icon(symbol, 16)}</button>`;
    const names = [t('전신', 'Body'), t('소화관', 'Digestion'), t('혈관', 'Vessels')];
    const description = t(
      '가상 인체 · 드래그나 화살표로 회전, +와 −로 확대와 축소, 0으로 초기화',
      'Simulated body · Drag or use arrows to rotate, + and − to zoom, 0 to reset',
    );
    return `<section class="tg-visual" id="mu-visual" hidden>
     ${Panel.prep(t)}
     <div class="mu-level tg-tabs" role="group" aria-label="${t('인체 레이어', 'Body layers')}">
      ${layers.map((key, i) => `<button type="button" data-mu-layer="${key}" aria-pressed="${i === 0}">${icon(['human', 'meal', 'vessels'][i], 14)}${names[i]}</button>`).join('')}
      <button type="button" id="mu-micro">${icon('glucose', 14)}${t('조직액', 'Tissue')}</button>
     </div>
     <div id="mu-scene-time"></div>
     <div id="mu-stage"><div class="mu-aura"></div>
       <div id="mu-mesh" tabindex="0" role="img" aria-label="${description}"></div>
       <svg id="mu-guides" aria-hidden="true"></svg>
       ${[0, 1, 2].map((i) => `<button id="mu-pin${i}" type="button" class="mu-pin" hidden><span></span><b></b></button>`).join('')}
       <button type="button" id="mu-sensor" class="mu-pin mu-right" hidden><span>CGM</span><b>${t('센서 끝','Sensor tip')} ›</b></button>
       ${Panel.open(t)}
       <button id="mu-motion" type="button" aria-pressed="false"></button>
       <div class="tg-camera">
         ${button('pins', t('표시점', 'Labels'), 'show')}
         ${button('in', t('확대', 'Zoom in'), 'add')}
         ${button('out', t('축소', 'Zoom out'), 'remove')}
         ${button('home', t('시점 초기화', 'Reset view'), 'reset')}
       </div>
     </div>
     ${Panel.controls(t)}
     <div class="mu-fine">
       <span id="mu-elapsed"></span><input id="mu-fine" type="range" min="0" step="1" max="120" value="60" aria-label="${t('식후 전신 모의 시간, 분 단위', 'Body simulation, minutes after meal onset')}">
       <span id="mu-breaths"></span>
     </div>
     <button id="mq-strip" type="button" hidden></button>
     ${S.MealPairView.glance(t, 'macro')}
     ${S.CgmResolutionView.strip(t,'macro')}
     <div class="mu-mass">
        <div><b>${t('가용 탄수화물', 'Available carbohydrate')}</b><span id="mu-consumed"></span></div>
        <div id="mu-bar" aria-hidden="true">${['stomach', 'intestine', 'absorbed'].map((key) => `<i class="mu-${key}" id="mu-fill-${key}"></i>`).join('')}</div>
        <div class="mu-amounts">${['stomach', 'intestine', 'absorbed'].map((key, i) => `<div class="mu-${key}"><span>${[t('위', 'Stomach'), t('소장', 'Small intestine'), t('누적 흡수', 'Absorbed')][i]}</span><b id="mu-${key}"></b></div>`).join('')}</div>
     </div>
    </section>`;
  }
  function create(root, l, software, openMicro, interrupt) {
    const { t } = l;
    const control = new AbortController();
    const q = (k) => root.querySelector('#mu-' + k);
    const mesh = q('mesh'),
      host = q('visual');
    const on = (el, e, f, extra = {}) => el.addEventListener(e, f, { ...extra, signal: control.signal });
    const click = (k, f) => on(q(k), 'click', f);
    const anchors = {
      pulse: [1, t('심박', 'Heart rate'), ' bpm', 'circulation', '#fe9c9d'],
      stomach: [3, t('위', 'Stomach'), ' g', 'digest', '#ffd18e'],
      intestine: [4, t('소장', 'Small intestine'), ' g', 'digest', '#95c9ff'],
      blood: [11, t('혈중 모의값', 'Blood model'), ' mg/dL', 'circulation', '#f5aebf'],
    };
    const pins = [q('pin0'), q('pin1'), q('pin2')];
    const fields = {
      state: ['pulse', 'stomach', 'intestine'],
      digest: ['stomach', 'intestine'],
      circulation: ['pulse', 'blood'],
    };
    let layer = 'state',
      view = J.home(layer),
      renderer = null,
      lap = null,
      sample = null,
      motion = null;
    let playing = false,
      offset = 0,
      last = 0,
      frame = 0,
      timer = 0,
      visible = false,
      dead = false,
      dirty = false,
      labels = true;
    const pointers = new Map();
    const detail = Panel.create(root, l, control.signal, {
      pause: () => animate(false),
      paint: queue,
      interrupt,
    });
    function connect(cam, pose) {
      const w = cam.width,
        h = cam.height;
      const tight = w < 400 || h < 300;
      const guides = q('guides'),
        paths = [];
      guides.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      const sensing = sample.five && layer === 'state';
      const control = q('sensor');
      control.hidden = true;
      if (sensing && labels) {
        const { origin: [x, y], art } = S.CgmResolutionScene.project(cam, pose);
        if (x > 3 && x < w - 3 && y > 3 && y < h - 5) {
          paths.push(art);
          if (view.zoom <= 1.56 && h >= 202) {
            const sy = Math.max(73, .227 * h);
            control.hidden = false;
            control.style.top = sy + 'px';
            const ax = w - control.offsetWidth - (tight ? 9 : 19);
            if (x > ax - 9 && Math.abs(y - sy) < 28) control.hidden = true;
            else paths.push(`<g class="h5-projection"><path stroke="#6cf2d8" d="M${ax} ${sy}H${ax-13}L${x} ${y}"/><circle cx="${x}" cy="${y}" r="8.6" stroke="#70ffe2"/><circle cx="${x}" cy="${y}" r="11.5" stroke="#5be6d478"/></g>`);
          }
        }
      }
      pins.forEach((el, i) => {
        const k = fields[layer][i];
        el.hidden = !labels || !k || view.zoom > 1.56;
        if (el.hidden) return;
        const [part, name, unit, , tone] = anchors[k];
        const node = renderer.find(S.BodyResponseMesh.sites[part][1]);
        if (!node) {
          el.hidden = true;
          return;
        }
        const [x, y] = cam.project(S.BodyTract.center(node, 0, pose, S.ReachRig));
        if (x < 3 || x > w - 3 || y < 3 || y > h - 5) {
          el.hidden = true;
          return;
        }
        const right = k === 'stomach' || k === 'blood';
        el.classList.toggle('mu-right', right);
        el.style.setProperty('--tone', tone);
        el.firstElementChild.textContent = name;
        el.lastElementChild.textContent = sample[k].toFixed(k === 'pulse' ? 0 : 1) + unit;
        const f = (
          layer === 'state' ? [0.165, sensing ? 0.565 : 0.388, 0.61] : layer === 'digest' ? [0.205, 0.67] : [0.18, 0.58]
        )[i];
        const sy = Math.min(h - 60, Math.max(28, h * f));
        el.style.top = sy + 'px';
        const ax = right ? w - el.offsetWidth - (tight ? 9 : 19) : el.offsetWidth + (tight ? 9 : 19);
        if ((right ? x > ax - 8 : x < ax + 8) && Math.abs(y - sy) < 27) {
          el.hidden = true;
          return;
        }
        const joint = ax + (right ? -1 : 1) * Math.min(32, Math.abs(ax - x) * 0.33);
        paths.push(
          `<path stroke="${tone}" d="M${ax} ${sy}H${joint}L${x} ${y}"/><circle cx="${x}" cy="${y}" r="4.8" stroke="${tone}"/><circle cx="${x}" cy="${y}" r="2" fill="${tone}"/>`,
        );
      });
      guides.innerHTML = paths.join('');
    }
    function paint(quick) {
      const w = mesh.clientWidth,
        h = mesh.clientHeight;
      if (!visible || dead || !sample || w < 60 || h < 100) return;
      if (!renderer) {
        renderer = B.create(mesh, {
          studio: true,
          thorax: true,
          digestive: true,
          rig: S.ReachRig,
          pixels: 1180000,
          motionPixels: 143000,
          software,
          fallback: () => queue(),
        });
      }
      if (detail.active()) return detail.draw(renderer, w, h, quick);
      const now = sample.minute * 60 + offset;
      const frame = motion.frame(Math.min(60 * lap.body.n, now));
      const { pose, state } = frame;
      const beyond = Math.max(0, now - 60 * lap.body.n);
      const digestive = layer === 'digest';
      if (pose?.riding && layer !== 'state') pose.props = null;
      const camera = J.view(view, w, h, pose, { inspect: true });
      const snapshot = {
        pose,
        immutablePose: true,
        liveMotion: true,
        highDetail: !quick,
        levels: B.presets[layer],
        beat: state.beat + (beyond * sample.pulse) / 60,
        breath: state.breath + (beyond * sample.breaths) / 60,
        tidal: state.tidal,
        reveal: layer === 'state',
        gutMode: digestive ? 'route' : null,
      };
      const cam = renderer.draw(camera, snapshot, quick);
      const info = renderer.info();
      mesh.dataset.backend = info.backend;
      mesh.dataset.triangles = String(info.triangleCount);
      mesh.dataset.layer = layer;
      mesh.dataset.minute = String(sample.minute);
      mesh.dataset.phase = offset.toFixed(3);
      mesh.dataset.activity = frame.pedal
        ? 'pedaling'
        : frame.item
          ? frame.item.group.running ? 'running' : 'walking'
          : 'rest';
      if (cam) connect(cam, pose);
    }
    function render(ms) {
      frame = 0;
      if (!visible || dead) return;
      const due = !last || ms - last >= (mesh.dataset.backend === 'Canvas 2D' ? 100 : 40);
      if (playing && due) {
        if (last) {
          const elapsed = Math.min(0.25, (ms - last) / 1000);
          if (detail.active()) {
            if (!detail.advance(elapsed)) {
              animate(false);
              return;
            }
          } else offset = (offset + elapsed) % 60;
        }
        last = ms;
      }
      if (dirty || (playing && due)) {
        dirty = false;
        paint(playing || !!timer || pointers.size > 0);
      }
      if (playing) frame = requestAnimationFrame(render);
    }
    function queue(quick = false) {
      if (!visible || dead) return;
      if (quick) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          timer = 0;
          queue();
        }, 170);
      }
      dirty = true;
      if (!frame) frame = requestAnimationFrame(render);
    }
    function animate(enabled) {
      last = 0;
      playing = !!enabled;
      if (playing && detail.active()) detail.begin();
      q('motion').setAttribute('aria-pressed', String(playing));
      q('motion').innerHTML =
        icon(playing ? 'pause' : 'play', 14) +
        (playing ? t('멈춤', 'Pause') : detail.active() ? t('재생', 'Play') : t('몸 움직임', 'Motion'));
      queue();
    }
    let positioned = false;
    function reset() {
      if (detail.active()) {
        detail.reset();
        return queue();
      }
      positioned = false;
      view = J.home(layer);
      // A three-quarter view keeps stride and arm swing visible. Never
      // change it while seeking or undo a user's orbit during playback.
      if (
        layer === 'state' &&
        lap?.body.events.some(
          (e) => ['walk', 'run'].includes(e.kind) && e.at < lap.start + 120 && e.at + e.duration > lap.start,
        )
      )
        view.yaw = 0.74;
      queue();
    }
    function orbit() {
      if (detail.active()) return detail.view();
      positioned = true;
      return view;
    }
    function rotate(x, y) {
      const camera = orbit();
      camera.yaw += x;
      camera.pitch = clamp(camera.pitch + y, -1.3, 1.3);
      queue(true);
    }
    function zoom(factor) {
      const camera = orbit();
      camera.zoom = clamp(camera.zoom * factor, 0.67, 3.5);
      queue(true);
    }
    function select(key) {
      layer = key;
      for (const b of root.querySelectorAll('[data-mu-layer]'))
        b.setAttribute('aria-pressed', String(b.dataset.muLayer === key));
      reset();
    }
    for (const el of root.querySelectorAll('[data-mu-layer]'))
      on(el, 'click', () => select(el.dataset.muLayer));
    for (const [i, pin] of pins.entries()) on(pin, 'click', () => select(anchors[fields[layer][i]][3]));
    click('motion', () => animate(!playing));
    click('in', () => zoom(1.25));
    click('out', () => zoom(0.8));
    click('home', reset);
    click('pins', () => {
      labels = !labels;
      q('pins').setAttribute('aria-pressed', String(labels));
      queue();
    });
    click('micro', () => openMicro());
    click('sensor', () => openMicro('tip'));
    q('pins').setAttribute('aria-pressed', 'true');
    animate(false);
    on(document, 'visibilitychange', () => {
      if (document.hidden) animate(false);
    });
    on(mesh, 'keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const command = {
        ArrowUp: () => rotate(0, 0.09),
        ArrowDown: () => rotate(0, -0.09),
        ArrowLeft: () => rotate(-0.15, 0),
        ArrowRight: () => rotate(0.15, 0),
        '+': () => zoom(1.25),
        '=': () => zoom(1.25),
        '-': () => zoom(0.8),
        0: reset,
      }[e.key];
      if (!command) return;
      e.preventDefault();
      e.stopPropagation();
      command();
    });
    on(mesh, 'pointerdown', (e) => {
      if (e.button !== 0 || pointers.size >= 2) return;
      mesh.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on(mesh, 'pointermove', (e) => {
      const a = pointers.get(e.pointerId);
      if (!a) return;
      const b = [e.clientX, e.clientY];
      pointers.set(e.pointerId, b);
      if (pointers.size === 1) rotate(0.009 * (b[0] - a[0]), 0.009 * (b[1] - a[1]));
      else {
        const other = Array.from(pointers.values()).find((p) => p !== b);
        const dist = (p) => Math.max(6, Math.hypot(other[0] - p[0], other[1] - p[1]));
        zoom(dist(b) / dist(a));
      }
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(mesh, ev, (e) => {
        if (pointers.delete(e.pointerId)) queue();
      });
    on(
      mesh,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        zoom(Math.exp(-e.deltaY * 0.0014));
      },
      { passive: false },
    );
    on(mesh, 'dblclick', reset);
    const resize = new ResizeObserver(() => queue());
    resize.observe(mesh);
    function show(flag) {
      host.hidden = !flag;
      visible = flag;
      if (!flag) {
        pointers.clear();
        detail.close();
        animate(false);
        cancelAnimationFrame(frame);
        frame = 0;
        clearTimeout(timer);
        timer = 0;
      } else queue();
    }
    function update(next, row, moving = false, recipe) {
      if (sample?.minute !== row.minute) detail.close();
      detail.update(next, recipe);
      if (next !== lap) {
        lap = next;
        if (!positioned) reset();
        motion = S.LiveMotion.body(lap.body);
        offset = 0;
      }
      if (sample?.minute !== row.minute) offset = 0;
      sample = row;
      q('elapsed').textContent = '+' + row.age + t('분', ' min');
      q('breaths').textContent = t('호흡 ', 'Breaths ') + row.breaths.toFixed(1) + t('회/분', '/min');
      const bike = lap.body.events.find(
        (e) => e.kind === 'ergometer' && row.minute >= e.at && row.minute < e.at + e.duration,
      );
      q('scene-time').textContent =
        t('전신 모의', 'Body model') +
        ' · ' +
        l.at(lap.body.start, row.minute) +
        ' · ' +
        t('심박 ', 'Pulse ') +
        row.pulse.toFixed(0) +
        ' bpm' +
        (bike ? ' · ' + (bike.rpm ? bike.rpm + ' rpm' : t('화면 75 rpm', '75 rpm visual')) : '');
      for (const k of ['stomach', 'intestine', 'absorbed']) {
        q(k).textContent = row[k].toFixed(2) + ' g';
        q('fill-' + k).style.width = clamp((100 * row[k]) / row.total, 0, 100) + '%';
      }
      q('consumed').textContent =
        t('섭취 ', 'Consumed ') +
        Number(row.consumed.toFixed(2)) +
        ' / ' +
        Number(row.total.toFixed(2)) +
        ' g';
      queue(moving);
    }
    return {
      show,
      update,
      dispose() {
        dead = true;
        show(false);
        resize.disconnect();
        control.abort();
        renderer?.dispose();
        renderer = motion = sample = lap = null;
      },
    };
  }
  S.MealUpdateBody = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
