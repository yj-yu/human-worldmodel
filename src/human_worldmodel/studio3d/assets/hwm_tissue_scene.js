/* Cutaway orbit, live projected annotations and a scale in the current
 * coordinate frame. Display motion never advances the simulated body's clock. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const { clamp } = S.Math;
  const modes = ['skin', 'tip', 'capillary', 'molecule'];
  function markup(t, standalone = false) {
    const tool = (id, label, symbol) =>
      `<button id="tg-${id}" type="button" aria-label="${label}" title="${label}">${icon(symbol, 16)}</button>`;
    return `<section id="tg-visual" class="tg-visual">
   <div class="tg-level tg-tabs" role="group" aria-label="${t('확대 단계', 'Detail level')}">
   <button id="mu-whole" type="button" hidden>${icon('human', 14)}${t('전신', 'Body')}</button>
   ${modes.map((m, i) => `<button type="button" data-tg-mode="${m}" aria-pressed="${i === 0}"><small>0${i + 1}</small>${[t('피부 단면', 'Skin'), t('감지부', 'Sensor tip'), t('모세혈관', 'Capillary'), t('포도당', 'Glucose')][i]}</button>`).join('')}
   </div>
   <div id="fg-scene-tag" hidden></div>
   <div id="tg-stage">
     <div id="tg-mesh" tabindex="0" role="img" aria-label="${t('3D 단면 · 드래그 또는 화살표 회전, +와 −로 확대와 축소, 0으로 초기화', '3D model · drag or use arrows to rotate, + and − to zoom, 0 to reset')}"></div>
     <svg id="tg-guide" aria-hidden="true"></svg>
     ${[0, 1, 2].map((i) => `<span class="tg-pin" id="tg-pin${i}" hidden></span>`).join('')}
     <div class="tg-scale"><i id="tg-rule"></i><span id="tg-size"></span></div>
     <div class="tg-camera">
       ${tool('labels', t('위치 표시', 'Labels'), 'show')}
       ${tool('zoom-in', t('확대', 'Zoom in'), 'add')}
       ${tool('zoom-out', t('축소', 'Zoom out'), 'remove')}
       ${tool('zero', t('시점 초기화', 'Reset view'), 'reset')}
     </div>
   </div>
   <div class="tg-optics">
   <button type="button" id="tg-motion" aria-pressed="false"></button>
   <button type="button" id="tg-peel" aria-pressed="false">${t('피부층 숨기기', 'Hide skin')}</button>
   <div class="tg-tabs" id="tg-anomers" hidden>
      <button type="button" data-tg-anomer="GLC" aria-pressed="false">α</button>
      <button type="button" data-tg-anomer="BGC" aria-pressed="true">β</button>
   </div>
   <button type="button" id="tg-solid" aria-pressed="false" hidden>${t('공간 채움', 'Space filling')}</button>
   <span id="tg-flow"></span>
   </div>
   <div class="tg-meta"><strong id="tg-heading"></strong><span id="tg-caption"></span></div>
   ${standalone ? '' : S.MealProbe.markup(t) + S.MealPairView.glance(t, 'micro') + S.CgmResolutionView.strip(t, 'micro')}
   </section>`;
  }
  function create(root, t) {
    const q = (id) => root.querySelector('#tg-' + id),
      host = q('mesh'),
      R = S.TissueRender,
      M = S.TissueMesh;
    const controller = new AbortController(),
      on = (el, type, fn, options = {}) =>
        el.addEventListener(type, fn, { ...options, signal: controller.signal });
    const tip = M.probePoint(0.935);
    const tab = Array.from(root.querySelectorAll('[data-tg-mode]'));
    const variants = Array.from(root.querySelectorAll('[data-tg-anomer]'));
    const pins = [0, 1, 2].map((i) => q('pin' + i));
    const axes = { skin: [1, '1 mm'], tip: [10, '100 µm'], capillary: [5, '5 µm'], molecule: [2, '0.2 nm'] };
    const fingers = new Map();
    const initial = (mode) => ({ ...R.initial(mode), peel: false, anomer: 'BGC', solid: false });
    let view = initial('skin'),
      labels = true,
      playing = false,
      closed = false,
      dirty = false;
    let phase = 1.35,
      last = 0,
      frame = 0,
      timer = 0,
      sample = null;
    const renderer = R.create(host, () => request(false));
    const text = {
      skin: [
        t('피부와 피하조직', 'Skin and subcutaneous tissue'),
        t(
          '청록색 끝이 조직액을 감지하는 위치입니다. 기기와 조직의 모양은 설명을 위해 단순화했습니다.',
          'The teal tip marks the tissue fluid sensing site. Device and tissue shapes are schematic.',
        ),
      ],
      tip: [
        t('센서 끝과 주변 조직', 'Tissue around the sensor tip'),
        t(
          '기기와 지방세포를 단순화한 단면입니다. 청록색 점은 조직액 속 포도당을 나타내며 크기와 개수는 예시입니다.',
          'Schematic section through a filament and fat cells. Teal dots stand for glucose in tissue fluid. Size and count are illustrative.',
        ),
      ],
      capillary: [
        t('혈관 벽을 사이에 둔 교환', 'Exchange across the capillary wall'),
        t(
          '청록색 점은 포도당의 양방향 이동을 확대한 표시입니다. 이동 방향의 비중만 농도 차이에 따라 바뀝니다.',
          'Enlarged dots illustrate exchange in both directions. Only their directional balance reflects the concentration difference.',
        ),
      ],
      molecule: [
        t('D-포도당 · C₆H₁₂O₆', 'D-glucose · C₆H₁₂O₆'),
        t(
          '산소는 빨강, 탄소는 파랑, 수소는 흰색입니다. α와 β는 1번 탄소의 수산기 방향이 다릅니다.',
          'Oxygen is red, carbon blue, hydrogen white. The hydroxyl on carbon 1 changes orientation between α and β.',
        ),
      ],
    };
    function annotations() {
      if (view.mode === 'skin')
        return [
          [t('진피', 'Dermis'), [-2.01, 0.65, 0.41], 0, 0.25],
          [view.peel ? t('혈관', 'Vessel') : t('피하조직', 'Subcutis'), [-1.57, -2.1, 0.56], 0, 0.64],
          [t('센서 끝', 'Sensor tip'), tip, 1, 0.77],
        ];
      if (view.mode === 'tip')
        return [
          [t('혈관', 'Vessel'), S.TissueTip.branch(0.78, -1), 0, 0.13],
          [t('접점', 'Contact'), S.TissueTip.surface(13, 9, 1.05), 1, 0.32],
          [t('조직액', 'Tissue fluid'), S.TissueTip.surface(-4, 11.9, 2.79), 0, 0.73],
        ];
      if (view.mode === 'capillary')
        return [
          sample?.paired
            ? [t('혈액 ', 'Blood ') + sample.blood.toFixed(1), M.vesselPoint(1.12, -0.51, 3.4), 0, 0.13]
            : [t('적혈구', 'Red cell'), M.vesselCenter(-8.56 + ((phase * 4.5) % 8.56)), 0, 0.12],
          [t('혈관 벽', 'Vessel wall'), M.vesselPoint(7, Math.PI + 0.22, 5.26), 1, 0.34],
          sample?.paired
            ? [t('조직액 ', 'Fluid ') + sample.fluid.toFixed(1), [-2, -4.82, 1.7], 0, 0.76]
            : [t('조직액', 'Tissue fluid'), [-3.5, -4.82, 1.7], 0, 0.76],
        ];
      const p = S.GlucopyranoseData[view.anomer];
      return [
        ['C1', p[0], 1, 0.26],
        ['O5', p[10], 0, 0.27],
        ['O1', p[6], 1, 0.69],
      ];
    }
    function connect(cam) {
      const [scale, unit] = axes[view.mode];
      let size = cam.scale * scale,
        k = 1;
      while (size > cam.w * 0.23) {
        size *= 0.5;
        k *= 0.5;
      }
      while (size < 32 && size < cam.w * 0.11) {
        size *= 2;
        k *= 2;
      }
      q('rule').style.width = size + 'px';
      const [number, suffix] = unit.split(' ');
      q('size').textContent = +(Number(number) * k).toFixed(3) + ' ' + suffix;
      const svg = q('guide'),
        parts = [];
      const w = cam.w,
        h = cam.h;
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      const entries = annotations();
      for (const [i, n] of pins.entries()) {
        const [label, xyz, side, fraction] = entries[i];
        const [x, y] = cam.project(xyz);
        n.hidden = !labels || x < 0 || x > w || y < 0 || y > h || Math.cos(view.yaw) < -0.04;
        if (n.hidden) continue;
        if (label !== n.textContent) n.textContent = label;
        n.classList.toggle('tg-right', !!side);
        const y2 = Math.max(18, Math.min(h - 25, h * fraction)),
          x2 = side ? w - 12 - n.offsetWidth : 12 + n.offsetWidth;
        n.style.top = y2 + 'px';
        if (Math.abs(x - x2) < 18 && Math.abs(y - y2) < 16) {
          n.hidden = true;
          continue;
        }
        const joint = x2 + (side ? -1 : 1) * Math.min(24, Math.abs(x2 - x) * 0.37);
        parts.push(
          `<g class="tg-site${i}"><path d="M${x2} ${y2}H${joint}L${x} ${y}"/><circle cx="${x}" cy="${y}" r="4.7"/><circle cx="${x}" cy="${y}" r="1.5"/></g>`,
        );
      }
      svg.innerHTML = parts.join('');
    }
    function draw(quick) {
      if (closed || !sample || !host.clientWidth || !host.clientHeight) return;
      const cam = renderer.draw(view, { ...sample, phase }, quick);
      const info = renderer.info();
      host.dataset.mode = view.mode;
      host.dataset.triangles = String(info.triangles);
      host.dataset.clock = phase.toFixed(3);
      if (cam) connect(cam);
    }
    function paint(now) {
      frame = 0;
      const due = !last || now - last >= (host.dataset.backend === 'cpu' ? 73 : 38);
      if (playing && due) {
        const step = last ? Math.min(0.16, (now - last) / 1000) : 0;
        phase += step;
        if (view.mode === 'molecule') view.yaw += step * 0.49;
        last = now;
      }
      if (dirty || (due && playing)) {
        dirty = false;
        draw(playing || fingers.size > 0 || !!timer);
      }
      if (playing && !closed) frame = requestAnimationFrame(paint);
    }
    function request(quick = false) {
      if (closed) return;
      if (quick) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          timer = 0;
          request();
        }, 190);
      }
      dirty = true;
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function motion(active) {
      playing = active;
      last = 0;
      q('motion').setAttribute('aria-pressed', String(active));
      q('motion').innerHTML =
        icon(active ? 'pause' : 'play', 14) +
        (active
          ? t('정지', 'Pause')
          : view.mode === 'molecule'
            ? t('회전', 'Rotate')
            : view.mode === 'skin'
              ? t('감지 위치', 'Sensing site')
              : view.mode === 'tip'
                ? t('입자 재생', 'Play tracers')
                : t('교환 재생', 'Play flow'));
      request();
    }
    function update(value) {
      const old = sample;
      sample = value;
      const paired = sample.paired && view.mode !== 'molecule';
      const title = paired ? t('현재 모의값 · mg/dL', 'Simulated now · mg/dL') : text[view.mode][0];
      if (q('heading').textContent !== title) q('heading').textContent = title;
      const number = S.Plasma.sample(sample.fluid / 18.0156, 50).mean;
      const label =
        view.mode === 'molecule'
          ? t('50 nm 정육면체에 평균 ', 'Mean per 50 nm cube ') + number.toFixed(1) + t('개', '')
          : view.mode === 'skin' || view.mode === 'tip'
            ? t('조직액 ', 'Fluid ') + sample.fluid.toFixed(1) + ' mg/dL'
            : Math.abs(sample.rate) < 0.005
              ? t('평형에 가까움', 'Near equilibrium')
              : sample.rate > 0
                ? t('모의 순이동 · 혈액 → 조직액', 'Net model flow · Blood → tissue')
                : t('모의 순이동 · 조직액 → 혈액', 'Net model flow · Tissue → blood');
      if (q('flow').textContent !== label) q('flow').textContent = label;
      if (!old || view.mode !== 'molecule') request();
    }
    function select(mode) {
      view = initial(mode);
      phase = 1.35;
      motion(false);
      for (const el of tab) el.setAttribute('aria-pressed', String(mode === el.dataset.tgMode));
      for (const el of variants) el.setAttribute('aria-pressed', String(el.dataset.tgAnomer === view.anomer));
      q('peel').hidden = mode !== 'skin' && mode !== 'tip';
      q('peel').textContent = mode === 'tip' ? t('지방층 숨기기', 'Hide fat') : t('피부층 숨기기', 'Hide skin');
      q('peel').setAttribute('aria-pressed', 'false');
      q('solid').setAttribute('aria-pressed', 'false');
      q('solid').hidden = q('anomers').hidden = mode !== 'molecule';
      q('heading').textContent = text[mode][0];
      q('caption').textContent = text[mode][1];
      if (sample) update(sample);
    }
    function zoom(factor) {
      view.zoom = clamp(view.zoom * factor, 0.67, 2.8);
      request(true);
    }
    function rotate(yaw, pitch) {
      view.yaw += yaw;
      view.pitch = clamp(view.pitch + pitch, -1.5, 1.5);
      request(true);
    }
    function reset() {
      Object.assign(view, R.initial(view.mode));
      request();
    }
    for (const el of tab) on(el, 'click', () => select(el.dataset.tgMode));
    for (const el of variants)
      on(el, 'click', () => {
        view.anomer = el.dataset.tgAnomer;
        for (const button of variants) button.setAttribute('aria-pressed', String(button === el));
        request();
      });
    on(q('peel'), 'click', () => {
      view.peel = !view.peel;
      q('peel').setAttribute('aria-pressed', String(view.peel));
      q('peel').textContent = view.mode === 'tip'
        ? view.peel ? t('지방층 복원', 'Restore fat') : t('지방층 숨기기', 'Hide fat')
        : view.peel ? t('피부층 복원', 'Restore skin') : t('피부층 숨기기', 'Hide skin');
      request();
    });
    on(q('solid'), 'click', () => {
      view.solid = !view.solid;
      q('solid').setAttribute('aria-pressed', String(view.solid));
      request();
    });
    on(q('motion'), 'click', () => motion(!playing));
    on(q('zoom-in'), 'click', () => zoom(1.2));
    on(q('zoom-out'), 'click', () => zoom(1 / 1.2));
    on(q('zero'), 'click', reset);
    q('labels').setAttribute('aria-pressed', 'true');
    on(q('labels'), 'click', () => {
      labels = !labels;
      q('labels').setAttribute('aria-pressed', String(labels));
      request();
    });
    on(host, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.key) {
        case 'ArrowUp':
          rotate(0, 0.115);
          break;
        case 'ArrowDown':
          rotate(0, -0.115);
          break;
        case 'ArrowLeft':
          rotate(-0.115, 0);
          break;
        case 'ArrowRight':
          rotate(0.115, 0);
          break;
        case '=':
        case '+':
          zoom(1.2);
          break;
        case '-':
          zoom(1 / 1.2);
          break;
        case '0':
          reset();
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    });
    on(host, 'pointerdown', (e) => {
      if (e.button !== 0 || fingers.size >= 2) return;
      host.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on(host, 'pointermove', (e) => {
      const p = fingers.get(e.pointerId);
      if (!p) return;
      const x = e.clientX,
        y = e.clientY;
      if (fingers.size === 2) {
        const other = Array.from(fingers.values()).find((f) => f !== p);
        const d = (a, b) => Math.max(16, Math.hypot(a - other[0], b - other[1]));
        zoom(d(x, y) / d(...p));
      } else rotate((p[0] - x) * 0.007, (y - p[1]) * 0.007);
      fingers.set(e.pointerId, [x, y]);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(host, event, (e) => {
        if (fingers.delete(e.pointerId)) request();
      });
    on(
      host,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0019));
      },
      { passive: false },
    );
    on(document, 'visibilitychange', () => {
      if (document.hidden) motion(false);
    });
    const resize = new ResizeObserver(() => request(true));
    resize.observe(host);
    select('skin');
    return {
      update,
      select,
      pause: () => motion(false),
      dispose() {
        closed = true;
        playing = false;
        controller.abort();
        resize.disconnect();
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        renderer.dispose();
      },
    };
  }
  S.TissueScene = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
