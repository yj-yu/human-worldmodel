/* One stored schedule and three independent research views. Only the
 * clock and the explicit replay actions can change the main workspace. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.Gastric,
    M = S.GastricData,
    D = S.Dynamics,
    { button, panels } = S.GastricPanels,
    { icon } = S.WorldView;
  const tabs = ['flow', 'scan', 'motion', 'drink'];
  const bound = (x, a, b) => Math.max(a, Math.min(b, x));
  function markup({ t }) {
    return `<section id="w-gastric">
    <header class="gm-header"><div class="gm-group">
     ${[t('내 식사', 'My meal'), t('위 부피 MRI', 'MRI volume'), t('위 수축', 'Contractions'), t('음료 실험', 'Drink trials')].map((label, i) => button('tab-' + tabs[i], label, false)).join('')}
    </div>
    <small>${t('연구용 모형 · 진단 및 투약에 사용할 수 없습니다', 'Research simulation · no diagnosis or dosing')}</small>
    </header>
    <div class="gm-side">
     <div class="gm-scene">
      <div id="gm-stage" tabindex="0" role="group" aria-label="${t('위 3D · 드래그나 화살표로 회전, 휠로 확대', '3D stomach · drag or use arrows to rotate, scroll to zoom')}"></div>
      <div class="gm-top">
       <div class="gm-group">
        ${button('view-wall', t('절개', 'Cutaway'), false)}
        ${button('view-outer', t('외벽', 'Outer'), false)}
        ${button('view-volume', t('내용물', 'Contents'), false)}
       </div>
       <div class="gm-group gm-tools">
        ${button('out', t('축소', 'Zoom out'), null, icon('remove', 15))}
        ${button('in', t('확대', 'Zoom in'), null, icon('add', 15))}
        ${button('home', t('처음 시점으로', 'Reset view'), null, icon('focus', 15))}
       </div>
      </div>
      <div id="gm-probe" hidden><i></i><output></output></div>
      <div class="gm-hero" id="gm-key"></div>
      <div id="gm-scale"></div>
      <div class="gm-surface">
        <div class="gm-group gm-tools">${button('play', t('재생', 'Play'), null, icon('play', 14))}${button('speed', t('수축 재생 속도', 'Wave speed'), null, '1×')}</div>
        <div class="gm-phase">
          <div class="gm-row"><b id="gm-period"></b><small id="gm-frame"></small></div>
          <input type="range" id="gm-phase" min="0" max="1000" value="300" aria-label="${t('한 번의 수축 주기', 'Phase of a contraction')}">
        </div>
      </div>
     </div>
     <div class="gm-caption">
      <label id="gm-open">${t('절개 깊이', 'Cut depth')}<input type="range" id="gm-cut" min="-24" max="28" value="3"></label>
      ${button('arteries', t('위동맥', 'Gastric arteries'), false)}<span id="gm-hint"></span>
     </div>
    </div>
    <aside id="gm-info">
     <div id="gm-panel"></div>
     <details class="gm-source"><summary>${t('3D 모형은 어떻게 만들었나요?', 'About the 3D model')}</summary>
      <p>${t('BodyParts3D 4.0의 위·식도·십이지장 표면을 부드럽게 나누고 위벽을 덧그렸습니다. 외벽에서 위동맥을 켜면 좌우 위동맥의 일부가 보입니다. 잘린 혈관 끝은 분기 전체를 보여주지 않습니다. 주름·잔혈관과 벽 두께는 표현을 위한 가정입니다.', 'Smoothed stomach, esophagus and duodenum from BodyParts3D 4.0. Outer view optionally shows segments of the left and right gastric arteries with truncated ends. Folds, fine vessels and wall thickness are illustrative.')}</p>
      <p>${t('MRI 평균 부피는 900 mL의 가상 위 안에 평평한 경계면을 두어 나타냅니다. 절개와 외벽에서는 경계 아래에 색을 입힙니다. 실제 음식물의 위치와 형태는 이와 다릅니다. 위가 좁아진 만큼 위쪽을 넓혀 부피를 보존합니다. 수축 파형은 별도 실험에서 고형식을 먹은 뒤 캡슐을 삼킨 시각 기준 4~7분 구간을 사용합니다. 위 수축 탭에서 다른 조건을 선택할 수 있습니다.', 'The MRI view holds the equivalent group volume below a flat plane in a 900 mL reference stomach. The wall views tint that region. Position and shape are illustrative. Fundus dilation balances the contraction. The default wave uses a separate solid-meal study recorded 4–7 min after capsule ingestion. Choose another timing under Contractions.')}</p>
      <small>BodyParts3D · © The Database Center for Life Science · CC BY 4.0</small>
     </details>
    </aside>
   </section>`;
  }
  function create(dialog, l, st, opt = {}) {
    const { t } = l,
      host = dialog.querySelector('#w-gastric');
    const $ = (k) => host.querySelector('#gm-' + k);
    const b = (k) => host.querySelector('[data-gm="' + k + '"]');
    const stage = $('stage'),
      abort = new AbortController();
    const on = (el, key, fn, extra = {}) => el.addEventListener(key, fn, { ...extra, signal: abort.signal });
    const rows = D.digestion(st.events, st.result.current.n);
    const minute = opt.minute ?? st.minute;
    const now = rows.reduce(
      (at, r, i) =>
        r.event.at <= minute && (rows[at].event.at > minute || rows[at].event.at < r.event.at) ? i : at,
      0,
    );
    const x = {
      rows,
      meal: rows[opt.meal] ? opt.meal : now,
      minute,
      tab: rows.length ? 'flow' : 'scan',
      scan: 1,
      reference: 0,
      scanMinute: 120,
      upright: false,
      recipe: 0,
      motion: 0,
      drink: 1,
      drinkGroup: 0,
      outcome: 0,
      sample: 2,
    };
    const info = panels(l, st, x);
    const initial = () => ({ yaw: -0.19, pitch: x.tab === 'scan' ? -0.28 : 0.08, zoom: 1.03 });
    let view = initial(),
      phase = 0.35,
      mode = 'wall',
      cut = 3,
      arteries = false,
      playing = false,
      speed = 1,
      frame = 0,
      last = 0,
      disposed = false;
    const renderer = S.GastricRenderer.create(stage, draw);
    const hands = new Map();
    const scale = (n) => [20, 10, 5, 2].find((k) => k * n < 90) || 1;
    const ref = G.create(renderer.software ? 1 : 2);
    const relaxed = G.slice(G.update(ref, ref.meshes[0].raw, 0, null).meshes[0]);
    function section(mesh) {
      const canvas = $('slice'),
        w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== w * 2 || canvas.height !== h * 2) {
        canvas.width = w * 2;
        canvas.height = h * 2;
      }
      const g = canvas.getContext('2d'),
        s = G.slice(mesh);
      g.setTransform(2, 0, 0, 2, w, h);
      g.clearRect(-w, -h, w * 2, h * 2);
      const a = Math.min(w, h) / 53;
      for (const [i, p] of [relaxed, s].entries()) {
        g.strokeStyle = i ? '#72eed6' : '#7794a5';
        g.lineWidth = i ? 1.6 : 1;
        g.setLineDash(i ? [] : [2.5, 3]);
        g.beginPath();
        for (const [y, z, yy, zz] of p.lines) {
          g.moveTo(z * a, -(y + 45) * a);
          g.lineTo(zz * a, -(yy + 45) * a);
        }
        g.stroke();
      }
      $('area').textContent = s.cm2.toFixed(1) + ' cm²';
      $('ratio').textContent = ((100 * s.cm2) / relaxed.cm2).toFixed(1) + ' %';
    }
    let options = {},
      shot,
      probe,
      tap;
    function hideProbe() {
      probe = null;
      $('probe').hidden = true;
    }
    function pin(state) {
      if (!probe) return;
      const [a, b, z] = state.project(...probe.at());
      const node = $('probe');
      node.hidden = a < 0 || b < 0 || a > stage.clientWidth || b > stage.clientHeight || !Number.isFinite(z);
      if (node.hidden) return;
      const label = node.querySelector('output');
      node.style.left = a + stage.offsetLeft + 'px';
      node.style.top = b + stage.offsetTop + 'px';
      label.style.left = bound(a - label.offsetWidth / 2, 4, stage.clientWidth - label.offsetWidth - 4) - a + 'px';
      label.style.top = b < 59 ? '17px' : '-42px';
    }
    function identify(e) {
      hideProbe();
      if (!shot) return;
      const r = stage.getBoundingClientRect();
      probe = shot.pick(e.clientX - r.left, e.clientY - r.top);
      if (!probe) return;
      const names = [
        '',
        t('위 바깥쪽', 'Outer stomach'),
        t('위 안쪽', 'Stomach lining'),
        t('위벽 단면', 'Wall section'),
        t('식도', 'Esophagus'),
        t('십이지장', 'Duodenum'),
        t('등가 부피', 'Equivalent volume'),
        probe.organ === 3 ? t('왼위동맥', 'Left gastric artery') : t('오른위동맥', 'Right gastric artery'),
        t('부피 기준면', 'Gauge plane'),
      ];
      const measurement = probe.type === 5 ? options.intestine : probe.organ === 0 ? options.stomach : null;
      let label = names[probe.type];
      if (measurement != null)
        label +=
          ' · ' +
          (measurement * 100).toFixed(1) +
          '% ' +
          t(probe.type === 5 ? '소장' : '잔량', probe.type === 5 ? 'intestine' : 'left');
      else if (probe.type === 6 || probe.type === 8) label += ' · ' + Math.round(options.ml) + ' mL';
      $('probe').querySelector('output').textContent = label;
      if (mode === 'volume') play(false);
      pin(shot);
    }
    function draw() {
      if (disposed) return;
      const m = M.motion[x.motion];
      const state = renderer.draw(
        { ...options, phase, mode, cut, motion: m, arteries },
        view,
        playing || hands.size > 0,
      );
      if (!state) return;
      shot = state;
      pin(state);
      if (x.tab === 'motion') section(state.state.meshes[0]);
      const length = scale(state.ppm),
        seconds = (phase * 60) / m.cpm[0];
      $('scale').textContent = length + ' mm';
      $('scale').style.width = length * state.ppm + 'px';
      $('frame').textContent = seconds.toFixed(1) + ' / ' + (60 / m.cpm[0]).toFixed(1) + ' s';
      $('phase').value = String(Math.round(phase * 1000));
      $('phase').setAttribute('aria-valuetext', seconds.toFixed(1) + ' s');
    }
    function animate(time) {
      frame = 0;
      if (!playing || disposed) return;
      if (!document.hidden && (!last || time - last >= 1000 / (renderer.software ? 15 : 40) - 1)) {
        if (last)
          phase = (phase + (Math.min(0.35, (time - last) / 1000) * M.motion[x.motion].cpm[0] * speed) / 60) % 1;
        last = time;
        draw();
      }
      frame = requestAnimationFrame(animate);
    }
    function play(value) {
      if (value && mode === 'volume') hideProbe();
      playing = value;
      last = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      const label = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      b('play').title = label;
      b('play').setAttribute('aria-label', label);
      b('play').innerHTML = icon(playing ? 'pause' : 'play', 14);
      if (playing) frame = requestAnimationFrame(animate);
      else draw();
    }
    function update() {
      hideProbe();
      const values = info.update();
      if (values) {
        const [a, z] = x.axis;
        $('point').style.left = (100 * (values.pos - a)) / Math.max(1, z - a) + '%';
        $('time').textContent = values.label;
        $('minute').setAttribute('aria-valuetext', values.label);
        $('values').innerHTML = values.values;
        $('mass').innerHTML = values.mass;
        if ($('sugar')) $('sugar').innerHTML = values.sugar;
      }
      let head = t('참조 해부', 'Reference anatomy'),
        stat = '',
        u = '',
        note = '';
      options = {};
      if (x.tab === 'scan') {
        options.upright = x.upright;
        options.ml = G.measured(M.volume.arms[x.scan], x.scanMinute);
        if (mode !== 'volume') options.comparison = G.measured(M.volume.arms[x.reference], x.scanMinute);
        head = t('등가 부피', 'Equivalent volume');
        stat = (x.scanMinute ? '≈ ' : '') + Math.round(options.ml);
        u = 'mL';
        note =
          (x.upright ? t('바로 섬', 'Upright') : t('바로 누움', 'Supine')) +
          ' · ' +
          (mode === 'volume'
            ? t('눈금 10 mm · 기준 공간 900 mL', '10 mm scale · 900 mL cavity')
            : t('노랑은 선택한 식사, 파랑은 기준 식사', 'Gold for selected meal, blue for reference'));
      } else if (x.tab === 'motion') {
        options.section = 0.2;
        head = t('전파 속도', 'Wave speed');
        stat = M.motion[x.motion].speed[0].toFixed(2);
        u = 'mm/s';
        note = t('민트색 선 · 단면을 계산한 위치', 'Mint line · section plane');
      } else {
        const meal = x.tab === 'flow' ? x.rows[x.meal] : x.beverage;
        if (meal) {
          const tick = x.tab === 'flow' ? x.minute : values.pos;
          options.stomach = meal.stomach[tick] / meal.available;
          options.intestine = meal.intestine[tick] / meal.available;
          head = t('위의 탄수화물 · 모의', 'Stomach carbs · model');
          stat = meal.stomach[tick].toFixed(1);
          u = 'g';
        }
        note = t('기준 크기 고정 · 호박색은 부위별 잔량 비율', 'Fixed size · amber shows the fraction remaining');
      }
      $('key').innerHTML = `<small>${head}</small><strong>${stat}</strong> ${u}`;
      if (options.comparison)
        $('key').innerHTML +=
          `<small class="gm-alt">${t('기준', 'Ref')} ${Math.round(options.comparison)} mL</small>`;
      $('hint').textContent = note;
      const movement = M.motion[x.motion];
      $('period').textContent =
        (movement.arm ? t('액상', 'Liquid') : t('고형', 'Solid')) +
        ' · ' +
        t('캡슐 후 ', 'Capsule +') +
        movement.minute +
        t('분', ' min') +
        ' · ' +
        movement.cpm[0] +
        t('회/분', '/min');
      draw();
    }
    function syncView() {
      for (const k of ['wall', 'outer', 'volume']) b('view-' + k).setAttribute('aria-pressed', String(k === mode));
      $('open').hidden = mode !== 'wall';
      b('arteries').hidden = mode !== 'outer';
      b('arteries').setAttribute('aria-pressed', String(arteries));
    }
    function panel(focus) {
      if (x.tab === 'drink') {
        const trial = info.trial();
        x.beverage = D.digestion(trial.events, 180)[0];
      }
      for (const k of tabs) b('tab-' + k).setAttribute('aria-pressed', String(k === x.tab));
      b('view-volume').hidden = x.tab !== 'scan';
      syncView();
      const open = focus?.startsWith('tab-')
        ? []
        : Array.from($('panel').querySelectorAll('details'), (el) => el.open);
      $('panel').innerHTML = info.render();
      $('panel')
        .querySelectorAll('details')
        .forEach((el, i) => (el.open = !!open[i]));
      if (focus) b(focus)?.focus({ preventScroll: true });
      update();
    }
    function scrub(n) {
      const node = $('minute');
      const v = bound(Math.round(n), +node.min, +node.max);
      node.value = v;
      if (x.tab === 'flow') x.minute = v;
      else if (x.tab === 'scan') x.scanMinute = v;
      else x.sample = v;
      update();
    }
    function orbit(dx, dy, f = 1) {
      hideProbe();
      view.yaw += dx;
      view.pitch = bound(view.pitch + dy, -1.53, 1.53);
      view.zoom = bound(view.zoom * f, 0.65, 3.35);
      draw();
    }
    on(host, 'input', (e) => {
      if (e.target === $('minute')) scrub(e.target.valueAsNumber);
      else if (e.target === $('phase')) {
        if (mode === 'volume') hideProbe();
        phase = e.target.valueAsNumber / 1000;
        play(false);
      } else if (e.target === $('cut')) {
        hideProbe();
        cut = e.target.valueAsNumber;
        draw();
      }
    });
    on(host, 'click', (e) => {
      const chart = e.target.closest('.gm-plot');
      if (chart) {
        const r = chart.getBoundingClientRect(),
          [a, z] = x.axis;
        const pos = a + ((z - a) * (e.clientX - r.left)) / r.width;
        const t = info.times();
        scrub(
          x.tab === 'drink' ? t.reduce((i, v, j) => (Math.abs(pos - v) < Math.abs(t[i] - pos) ? j : i), 0) : pos,
        );
        $('minute').focus({ preventScroll: true });
        return;
      }
      const k = e.target.closest('button[data-gm]')?.dataset.gm;
      if (!k) return;
      hideProbe();
      const [action, value] = k.split('-'),
        i = Number(value);
      switch (action) {
        case 'home':
          view = initial();
          draw();
          return;
        case 'out':
          return orbit(0, 0, 1 / 1.18);
        case 'in':
          return orbit(0, 0, 1.18);
        case 'speed':
          speed = speed === 1 ? 3 : speed === 3 ? 6 : 1;
          b(k).textContent = speed + '×';
          return;
        case 'play':
          return play(!playing);
        case 'view':
          mode = value;
          syncView();
          return update();
        case 'arteries':
          arteries = !arteries;
          syncView();
          return update();
        case 'tab':
          x.tab = value;
          mode = 'wall';
          view = initial();
          $('info').scrollTop = 0;
          break;
        case 'meal':
          x.meal = i;
          x.minute = Math.min(dataEnd(), x.rows[i].event.at + 30);
          break;
        case 'base':
          x.reference = i;
          break;
        case 'scan':
          x.scan = i;
          x.recipe = 0;
          if (i === x.reference) x.reference = (i + 1) % 3;
          break;
        case 'posture':
          x.upright = !!i;
          break;
        case 'recipe':
          x.recipe = i;
          break;
        case 'state':
          x.motion = 2 * i + (x.motion % 2);
          break;
        case 'when':
          x.motion = 2 * Math.floor(x.motion / 2) + i;
          break;
        case 'route':
          x.drink = i ? 3 : 1;
          x.sample = 2;
          x.outcome = 0;
          break;
        case 'cohort':
          x.drinkGroup = i;
          break;
        case 'dose':
          x.drink = i;
          break;
        case 'oral':
          x.drink = 3 + i;
          break;
        case 'outcome':
          x.outcome = i;
          x.sample = Math.min(x.sample, info.times().length - 1);
          break;
        default:
          return;
      }
      panel(k);
    });
    function dataEnd() {
      return st.result.current.n;
    }
    const distance = () => {
      const [a, b] = Array.from(hands.values());
      return Math.hypot(b[0] - a[0], b[1] - a[1]);
    };
    on(stage, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      tap = hands.size ? null : [e.clientX, e.clientY];
      stage.setPointerCapture(e.pointerId);
      hands.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on(stage, 'pointermove', (e) => {
      const v = hands.get(e.pointerId);
      if (!v) return;
      if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 5) tap = null;
      const before = hands.size === 2 ? distance() : 0;
      hands.set(e.pointerId, [e.clientX, e.clientY]);
      if (before > 1) orbit(0, 0, distance() / before);
      else if (hands.size === 1) orbit((v[0] - e.clientX) * 0.01, (e.clientY - v[1]) * 0.01);
    });
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(stage, k, (e) => {
        if (!hands.delete(e.pointerId)) return;
        draw();
        if (k === 'pointerup' && tap) identify(e);
        tap = null;
      });
    on(
      stage,
      'wheel',
      (e) => {
        e.preventDefault();
        orbit(0, 0, Math.exp(-0.0015 * bound(e.deltaY, -280, 280)));
      },
      { passive: false },
    );
    on(stage, 'keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === ' ') play(!playing);
      else if (e.key === '0') {
        view = initial();
        draw();
      } else if (['+', '=', '-'].includes(e.key)) orbit(0, 0, e.key === '-' ? 1 / 1.2 : 1.2);
      else if (e.key.startsWith('Arrow'))
        orbit(
          e.key === 'ArrowLeft' ? 0.13 : e.key === 'ArrowRight' ? -0.13 : 0,
          e.key === 'ArrowUp' ? -0.13 : e.key === 'ArrowDown' ? 0.13 : 0,
        );
      else return;
      e.preventDefault();
    });
    const observer = new ResizeObserver(draw);
    observer.observe(stage);
    panel();
    play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    return {
      trial: info.trial,
      minute: () => x.minute,
      meal: () => (x.tab === 'flow' ? x.meal : -1),
      dispose() {
        disposed = true;
        abort.abort();
        observer.disconnect();
        cancelAnimationFrame(frame);
        renderer.dispose();
      },
    };
  }
  S.GastricLab = Object.freeze({ create, markup });
})(globalThis);
