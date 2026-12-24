/* A window study inside the existing apartment. Lighting, fabric phase
 * and the draft controls are independent of the committed day. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.HomeAir,
    H = S.HomeDay;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const shots = [
    [[0.51, 1.32, -1.45], [-1.13, 0.99, -3.16], 1.02],
    [[-0.265, 0.868, -2.63], [0.264, 0.671, -3.51], 1.12],
    [[-3.092, 1.328, -2.272], [-4.27, 1.27, -3.299], 0.987],
  ];
  function lens(index, rect, height, angle, tilt, zoom) {
    const [from, target, base] = shots[index];
    const d = S.HomeMesh.sub(from, target);
    const radius = Math.hypot(...d);
    const yaw = Math.atan2(d[0], d[2]) + angle;
    const pitch = Math.asin(d[1] / radius) + tilt;
    const eye = S.HomeMesh.add(target, [
      Math.sin(yaw) * radius * Math.cos(pitch),
      radius * Math.sin(pitch),
      Math.cos(yaw) * radius * Math.cos(pitch),
    ]);
    const aspect = rect.width / rect.height;
    const span = (Math.tan(0.5 * base) * Math.max(1, Math.min(1.45, 0.91 / aspect))) / zoom;
    return { eye, target, body: true, fov: 2 * Math.atan((span * height) / rect.height) };
  }
  function forecast(day, room) {
    const gas = A.project(day, room);
    const particle = S.HomeParticles.project(day, room);
    return {
      duration: gas.length - 1,
      ppm: gas.at(-1),
      pm: particle.at(-1).indoor,
      ach: A.exchange(room),
      extra: ((A.exchange(room) - A.background) * A.volume) / 3.6,
    };
  }
  function markup(t, flat, room, curtains) {
    const icon = S.WorldView.icon;
    const btn = (id, label, inside = label, extra = '') =>
      `<button type="button" data-breeze="${id}" title="${label}" aria-label="${label}" ${extra}>${inside}</button>`;
    const slider = (
      id,
      name,
      min,
      max,
      step,
      value,
    ) => `<label for="hm-br-${id}"><span>${name}</span><output id="hm-br-${id}-label"></output>
  <input id="hm-br-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${name}"></label>`;
    const views = flat
      ? ''
      : `<nav aria-label="${t('카메라', 'Camera')}">${[t('거실', 'Room'), t('커튼', 'Curtain'), t('화분', 'Plant')].map((x, i) => btn(i, x, x, `aria-pressed="${i === 0}"`)).join('')}</nav>`;
    return `<div id="hm-journey" class="hm-breeze" role="dialog" aria-modal="true" aria-label="${t('창가 바람', 'Window breeze')}">
 <header class="hm-glass">${btn('back', t('돌아가기', 'Back'), icon('left', 18))}
 <strong>${icon('wind', 20)}${t('창가 바람', 'Window breeze')}</strong>
 <span>${t('미리 보기', 'Preview')}</span>
 ${views}
 ${btn('review', t('설정으로', 'Review'))}</header>
 <div id="hm-br-stage"></div>
 <section class="hm-glass" aria-label="${t('창문 조절', 'Window controls')}">
 <div class="hm-br-stats">
  <span>${t('추가 환기', 'Extra flow')} <b id="hm-br-ls"></b></span>
  <span id="hm-br-wait"></span>
  <span>CO₂ <b id="hm-br-gas"></b></span>
  <span>PM₂.₅ <b id="hm-br-pm"></b></span>
 </div>
 <div class="hm-br-fields">
 ${slider('gap', t('창 열기', 'Opening'), 0, 100, 1, room.opening)}
 ${slider('rate', t('최대 환기', 'Full exchange'), 1, 10, 0.5, room.maxAch)}
 ${slider('drape', t('커튼 펼침', 'Spread curtains'), 0, 100, 1, curtains)}
 </div>
 <div class="hm-br-controls">
 ${btn('play', t('재생', 'Play'), icon('play', 17))}
 ${slider('phase', t('바람', 'Breeze'), 0, 1200, 1, 0)}
 ${flat ? '' : btn('still', t('원래 시점', 'Reset view'), icon('focus', 18))}
 </div>
 <div class="hm-br-note"><span id="hm-br-ach"></span><span>${t('바람은 시각 효과 · 일지 유지', 'Illustrative motion · Diary unchanged')}</span></div>
 </section></div>`;
  }

  // The canvas fallback projects the very same drapery strips. It can
  // therefore play and scrub without building the rest of the 3D room.
  function elevation() {
    const mesh = S.HomeMesh.create();
    S.HomeRoom.curtains(mesh);
    const cloth = S.HomeBreeze.create(mesh.patches);
    const v = cloth.geometry.vertices;
    return (ctx, w, h, scene) => {
      const { mapFrame: area, opening } = scene;
      cloth.pose(S.HomeBreeze.sample(scene));
      const sc = Math.min((0.95 * w) / 6.48, (0.92 * area.height) / 2.79);
      ctx.save();
      ctx.fillStyle = '#14232b';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w * 0.5, area.y + area.height * 0.5);
      ctx.scale(sc, sc);
      ctx.translate(1.48, 1.32);
      const rect = (x, y, w, h, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, -y - h, w, h);
      };
      const sky = ctx.createLinearGradient(0, -2.6, 0, 0);
      sky.addColorStop(0, '#5e859b');
      sky.addColorStop(0.71, '#bdd0c7');
      sky.addColorStop(1, '#f3d6a3');
      rect(-4.51, 0, 6.06, 2.53, sky);
      for (let i = 0; i < 21; i++) {
        const x = -4.51 + i * 0.293;
        const height = 1.2 + 0.34 * Math.sin(i * 4.64);
        rect(x, 0, 0.2, height, '#59727e');
        for (let j = 0; j < height - 0.12; j += 0.135) rect(x + 0.038, j, 0.123, 0.063, '#8fa9b3');
      }
      for (let i = 0; i < 26; i++) rect(-4.5 + i * 0.239, 0, 0.018, 1.03, '#32464c');
      rect(-4.51, 1.03, 6.06, 0.047, '#344351');
      rect(-4.51, 0, 6.06, 2.53, '#c6e5ff48');
      const x = S.HomeMap.sash.origin;
      const gap = opening * 0.01 * S.HomeMap.sash.travel;
      rect(x, 0.08, gap, 2.38, '#24514b59');
      for (let i = 0; i <= 4; i++) rect(-4.543 + 1.515 * i, 0, 0.067, 2.58, '#3c4f57');
      rect(x + gap, 0.04, 0.046, 2.49, '#283a44');
      rect(x + gap - 0.03, 1.04, 0.056, 0.389, '#fff1bd');
      rect(-4.61, 0, 6.26, 0.079, '#3a4648');
      // A slight oblique projection shows the z travel of the hem.
      let base = 0;
      for (const { nx, ny } of mesh.patches) {
        function point(i, j) {
          const k = base + 13 * (i + j * (nx + 1));
          const z = v[k + 2] + 3.56;
          return [v[k] + 0.48 * z, -v[k + 1] + 0.19 * z];
        }
        for (let i = 0; i < nx; i++) {
          ctx.beginPath();
          for (let j = 0; j <= ny; j++) ctx.lineTo(...point(i, j));
          for (let j = ny; j >= 0; j--) ctx.lineTo(...point(i + 1, j));
          ctx.closePath();
          const warm = 79 + 12 * v[base + i * 13 + 3];
          ctx.fillStyle = ctx.strokeStyle = 'hsl(37 27% ' + warm + '%)';
          ctx.lineWidth = 0.008;
          ctx.fill();
          ctx.stroke();
        }
        base += 13 * (nx + 1) * (ny + 1);
      }
      rect(-4.63, 2.6, 6.3, 0.093, '#d5d0c1');
      ctx.restore();
    };
  }

  function create({ scope, day, room, t, flat, weather, redraw, back, review, auto, curtains }) {
    const sheet = scope.querySelector('#hm-sheet'),
      scroll = sheet.scrollTop;
    sheet.insertAdjacentHTML('beforeend', markup(t, flat, room, curtains));
    const panel = sheet.querySelector('#hm-journey');
    const el = (id) => panel.querySelector('#hm-br-' + id);
    const button = (k) => panel.querySelector('[data-breeze="' + k + '"]');
    const stage = el('stage');
    const plot = flat ? elevation() : null;
    const seek = el('phase');
    scope.dataset.journey = 'breeze';
    let angle = 0,
      tilt = 0,
      zoom = 1,
      index = 0,
      drag = null;
    let seconds = 0,
      last = null,
      playing = false;
    const duration = 12;
    const icon = S.WorldView.icon;
    const motion = root.matchMedia('(prefers-reduced-motion: reduce)');
    const media = () => {
      if (motion.matches) {
        run(false);
        redraw();
      }
    };
    motion.addEventListener('change', media);
    function run(on) {
      playing = on;
      if (playing && seconds >= duration) seconds = 0;
      last = null;
      panel.dataset.playing = String(on);
      const b = button('play');
      const name = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      b.innerHTML = icon(playing ? 'pause' : 'play', 17);
      b.title = name;
      b.setAttribute('aria-label', name);
    }
    function position() {
      seek.value = Math.round(seconds * 100);
      el('phase-label').textContent = seconds.toFixed(1) + ' s';
      seek.setAttribute('aria-valuetext', el('phase-label').textContent);
    }
    function change() {
      room = H.vent(room, el('gap').valueAsNumber, el('rate').valueAsNumber);
      const v = forecast(day, room);
      panel.dataset.opening = room.opening;
      curtains = el('drape').valueAsNumber;
      panel.dataset.curtains = curtains;
      el('drape-label').textContent = curtains + '%';
      el('drape').setAttribute('aria-valuetext', curtains + '%');
      panel.dataset.ach = v.ach;
      el('gap-label').textContent = room.opening + '%';
      el('rate-label').textContent = room.maxAch + t(' 회/시간', ' /h');
      el('gap').setAttribute('aria-valuetext', el('gap-label').textContent);
      el('rate').setAttribute('aria-valuetext', el('rate-label').textContent);
      el('ls').textContent = (v.extra < 10 ? v.extra.toFixed(1) : Math.round(v.extra)) + ' L/s';
      el('wait').textContent = v.duration
        ? t(v.duration + '분 쉬면', 'After ' + v.duration + ' min rest')
        : t('지금', 'Now');
      el('gas').textContent = Math.round(v.ppm) + ' ppm';
      el('pm').textContent = v.pm.toFixed(1) + ' µg/m³';
      el('ach').textContent = t('환기 ', 'Air exchange ') + Number(v.ach.toFixed(3)) + t(' 회/시간', ' /h');
    }
    function reset() {
      angle = tilt = 0;
      zoom = 1;
      panel.dataset.shot = index;
      if (!flat)
        for (let i = 0; i < shots.length; i++) button(i).setAttribute('aria-pressed', String(i === index));
    }
    function frame(w, h) {
      if (playing) {
        const tick = performance.now();
        if (last !== null) seconds = Math.min(duration, seconds + clamp((tick - last) * 0.001, 0, 0.25));
        last = tick;
        if (seconds >= duration) run(false);
        position();
      }
      const r = stage.getBoundingClientRect(),
        outer = scope.getBoundingClientRect();
      const rect = {
        x: r.left - outer.left,
        y: r.top - outer.top,
        width: r.width || w,
        height: r.height || h,
      };
      const { at } = day,
        data = day.run.data;
      const pose = S.HomeBreath.read(data, at, {
        elapsed: seconds,
        turns: (seconds * data.breaths[at]) / 60,
      });
      return {
        ...weather,
        shown: day,
        at,
        minute: day.start + at,
        temperature: room.temperature,
        humidity: room.humidity,
        air: room.air,
        opening: room.opening,
        maxAch: room.maxAch,
        weatherTime: seconds,
        curtains,
        p: S.HomeMap.stations.window[0],
        heading: 0,
        yaw: 0,
        pitch: 0,
        bob: 0,
        motion: pose,
        plan: flat,
        data,
        windowShot: !flat && lens(index, rect, h, angle, tilt, zoom),
        breezeProfile: plot,
        mapFrame: rect,
        dishes: H.dishQueue(day, at),
        pot: S.HomeHob.state(day, at),
      };
    }
    function click(key) {
      if (key === 'back') return back();
      if (key === 'review') return review(room, curtains);
      if (key === 'play') run(!playing);
      else if (key === 'still') reset();
      else if (/^[0-2]$/.test(key)) {
        index = Number(key);
        reset();
      }
      redraw();
    }
    panel.addEventListener('input', (e) => {
      e.stopPropagation();
      if (e.target === seek) {
        run(false);
        seconds = seek.valueAsNumber * 0.01;
        position();
      } else change();
      redraw();
    });
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-breeze]');
      if (!b) return;
      e.stopPropagation();
      click(b.dataset.breeze);
    });
    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        back();
      } else if (e.code === 'Space' && !e.target.closest('button')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) click('play');
      }
    });
    if (!flat) {
      stage.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        stage.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, angle, tilt };
      });
      stage.addEventListener('pointermove', (e) => {
        if (drag?.id !== e.pointerId) return;
        angle = clamp(drag.angle + (drag.x - e.clientX) * 0.0035, -0.27, 0.27);
        tilt = clamp(drag.tilt + (e.clientY - drag.y) * 0.0027, -0.22, 0.24);
        redraw();
      });
      stage.addEventListener('lostpointercapture', () => {
        drag = null;
        redraw();
      });
      stage.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          zoom = clamp(zoom * Math.exp(-0.0011 * e.deltaY), 0.78, 1.75);
          redraw();
        },
        { passive: false },
      );
    }
    function dispose() {
      playing = false;
      motion.removeEventListener('change', media);
      panel.remove();
      delete scope.dataset.journey;
      sheet.scrollTop = scroll;
    }
    reset();
    change();
    run(!!auto);
    position();
    button('play').focus({ preventScroll: true });
    return {
      frame,
      overlay() {},
      dispose,
      click,
      get moving() {
        return playing || !!drag;
      },
    };
  }
  S.HomeBreezeView = Object.freeze({ lens, forecast, create });
})(globalThis);
