/* Inspect one swallow while the independent household clock stays paused.
 * The time/depth plot and the posed organ share one analytic state. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    W = S.HomeSwallow;
  function markup(t, btn) {
    const b = (id, label, body = label, extra = '') => btn('sw-' + id, label, body, '', extra);
    const icon = (name) => S.WorldView.icon(name, 16);
    return `<section id="hm-sw" hidden aria-label="${t('삼킴 · 식도에서 위까지', 'Swallow · Esophagus to stomach')}">
      <header class="hm-glass"><strong>${t('삼킴', 'Swallow')}</strong><label id="hm-sw-item"><span id="hm-sw-name"></span><select id="hm-sw-select" aria-label="${t('한입 또는 한 모금 선택', 'Choose a bite or sip')}"></select></label>
        ${b('solo', t('장기만 보기', 'Isolate organs'), icon('focus'), 'aria-pressed="false"')}
        ${b('view', t('시점 초기화', 'Reset camera'), icon('undo'))}
        ${b('csv', t('삼킴 기록 저장', 'Save swallow as CSV'), 'CSV')}
        ${b('close', t('멈춘 동작으로 돌아가기', 'Back to the paused action'), icon('close'))}</header>
      <div id="hm-sw-schema">
       <canvas id="hm-sw-projection" width="456" height="912" tabindex="0" aria-label="${t('식도와 위 · 드래그하거나 좌우 화살표로 회전', 'Esophagus and stomach · Drag or use left and right arrows to rotate')}"></canvas>
      </div>
      <div id="hm-sw-board" class="hm-glass">
       <div class="hm-sw-split">
        <div><span>${t('식도에 남은 양', 'In esophagus')}</span><output id="hm-sw-left"></output></div>
        <div><span>${t('위에 도착한 양', 'In stomach')}</span><output id="hm-sw-in"></output></div>
       </div>
       <div id="hm-sw-bar"><i></i></div>
       <div id="hm-sw-flow">
        <div id="hm-sw-bands">${[t('상부', 'Upper'), t('중부', 'Middle'), t('하부', 'Lower')].map((name, i) => b('jump-' + i, name + t('로 이동', ' esophagus'), name + ' <span></span>')).join('')}</div>
        <div id="hm-sw-plot">
         <svg preserveAspectRatio="none" viewBox="0 0 300 99" role="img" aria-label="${t('가로축은 시간, 세로축은 식도 위쪽부터 아래쪽까지의 상대 위치', 'Time across, depth down the esophagus')}">
           <path id="hm-sw-track"/><path id="hm-sw-core"/><path id="hm-sw-line"/>
           <path d="M0 33H300M0 66H300" stroke="#dbefef55" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
         </svg><div id="hm-sw-now"></div>
        </div>
       </div>
       <div id="hm-sw-playback">
        ${b('play', t('재생', 'Play'), icon('play'))}
        <input id="hm-sw-time" type="range" min="0" step="0.01" aria-label="${t('식도 상부 신호 정점 이후 초', 'Seconds since proximal peak')}"/>
        <output id="hm-sw-stamp" for="hm-sw-time"></output>
        ${b('end', t('90% 도착으로 이동', 'Jump to 90% cleared'), '90%')}
       </div>
       <div class="hm-sw-label"><span id="hm-sw-type"></span>
         ${b('info', t('연구와 가정', 'Study & assumptions'), icon('info'), 'aria-expanded="false" aria-controls="hm-sw-notes"')}</div>
       <div id="hm-sw-clocks" role="group" aria-label="${t('식도 90% 비움 시간', '90% emptying time')}">
         ${['Q1', t('중앙', 'Median'), 'Q3'].map((name, i) => b('clock-' + i, name, name + ' <b></b>')).join('')}
       </div>
       <p id="hm-sw-limit">${t('한입을 가정한 모의 분포 · 신체 시계 정지', 'Illustrative distribution · Body paused')}</p>
       <div id="hm-sw-notes" hidden>
        <p>${t('식도 상부 신호가 최대일 때부터 식도 전체 신호가 90% 비워질 때까지의 시간입니다. 건강한 성인 33명 중 29명이 물 15 mL, 31명이 젤리 약 2 g을 삼켰고 27명은 두 조건에 모두 참여했습니다. 앉은 자세의 결과를 사용합니다.', 'Time from peak signal in the upper esophagus to 90% clearance of the whole esophagus. Of 33 healthy adults, 29 swallowed 15 mL of water, 31 about 2 g of jelly, and 27 did both. We use the seated measurements.')}</p>
        <p>${t('Q1·중앙·Q3는 초록의 25·50·75백분위입니다. 음식에는 젤리, 음료에는 물의 시간을 빌렸습니다. 부위별 양과 벽의 움직임은 예시입니다. 개인의 삼킴 기능이나 흡수량은 알 수 없습니다.', 'Q1, median and Q3 use the abstract’s 25th, 50th and 75th percentiles. Food uses jelly times and drinks use water times. Regional amounts and wall motion are illustrative. This does not measure swallowing function or absorption.')}</p>
        <span>Sood et al. · Indian J Nucl Med 2020<br>DOI ${W.reference.doi}</span>
       </div>
      </div>
     </section>`;
  }

  // In isolation and on machines without WebGL, keep the original
  // indexed geometry and depth test. Only the projection and lighting
  // change. Body.rasterize shares the 8-value vertex layout with the
  // gastric lab. All positions stay in the undeformed atlas frame.
  function projector(canvas) {
    const g = canvas.getContext('2d');
    const mesh = S.HomeSection.esophagus(),
      v = mesh.vertices;
    const p = new Float32Array((v.length / 12) * 8);
    const w = canvas.width,
      h = canvas.height;
    const image = g.createImageData(w, h);
    const layer = { depth: new Float32Array(w * h), ids: new Uint16Array(w * h), rgba: image.data };
    const smooth = (a, b, x) => {
      const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    const ink = [
      [255, 177, 57],
      [59, 199, 247],
    ];
    const coat = [
      [221, 108, 89],
      [196, 89, 82],
    ];
    return (signal, angle) => {
      const [tail, width, arrived, liquid] = signal;
      const pigment = ink[liquid];
      const s = Math.sin(angle),
        c = Math.cos(angle);
      const scale = h / 0.381;
      const extent = 84 * Math.sqrt(arrived);
      image.data.fill(0);
      for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
        let x = v[i],
          z = v[i + 2];
        const y = v[i + 1];
        const tube = (v[i + 10] & 4095) === mesh.id;
        let strength = 0,
          pinch = 0;
        const texture =
          Math.sin(677 * x - 231 * z + 419 * y + Math.sin(247 * z)) * 0.035 +
          0.028 * Math.cos(350 * x + 135 * y + 307 * z);
        if (tube) {
          const u = (mesh.top - y) / mesh.height;
          const r = Math.min(1, Math.max(0, (u - tail) / width));
          strength = 4 * r * (1 - r);
          const delta = (u - tail + 0.028) / 0.048;
          pinch = Math.exp(-delta * delta);
          const expand =
            ((liquid ? 0.39 : 0.56) * strength - 0.395 * pinch) *
            smooth(0, 0.043, u) *
            (1 - smooth(0.945, 1, u));
          x += v[i + 6] * expand;
          z += v[i + 8] * expand;
        } else if (arrived > 0) {
          const dist = 1000 * Math.hypot(x - 0.028, 1.12 * (y - 1.198), 0.77 * (z - 0.033));
          strength = smooth(0, 0.087, arrived) * (1 - smooth(extent - 15, extent + 9, dist + texture * 49));
        }
        const dx = x - 0.035,
          dz = z - 0.037;
        p[j] = w * 0.5 + scale * (dx * c - dz * s);
        p[j + 1] = h * 0.5 - scale * (y - 1.293);
        p[j + 2] = dx * s + dz * c;
        const nz = s * v[i + 3] + c * v[i + 5],
          sign = nz < 0 ? -1 : 1;
        const nx = (c * v[i + 3] - s * v[i + 5]) * sign,
          ny = v[i + 4] * sign;
        const diffuse = Math.max(0, 0.655 * Math.abs(nz) + 0.61 * ny - 0.446 * nx);
        const spec = Math.pow(Math.max(0, 0.912 * Math.abs(nz) + 0.335 * ny - 0.236 * nx), 33);
        const rim = Math.pow(1 - Math.min(1, Math.abs(nz)), 2.3);
        const shade = (0.413 + 0.735 * diffuse + texture + 0.137 * rim) * (1 - 0.3 * pinch);
        const tint = coat[+tube];
        for (let k = 0; k < 3; k++) {
          p[j + 3 + k] =
            (tint[k] + (pigment[k] - tint[k]) * 0.91 * strength) * shade +
            0.245 * strength * pigment[k] +
            spec * 86 +
            rim * (k === 0 ? 6 : 21);
        }
        p[j + 6] = p[j + 7] = 1;
      }
      S.Body.rasterize(mesh, p, w, h, layer);
      g.putImageData(image, 0, 0);
    };
  }
  function create({ scope, t, signal, redraw, interactive, save, begin, select, restore, view }) {
    const panel = scope.querySelector('#hm-sw'),
      $ = (key) => panel.querySelector('#hm-sw-' + key),
      btn = (key) => panel.querySelector('[data-hm="sw-' + key + '"]');
    const on = (target, type, fn) => target.addEventListener(type, fn, { signal });
    const entry = scope.querySelector('[data-hm="sw-open"]');
    const fromBite = scope.querySelector('[data-hm="sw-bite"]');
    const slider = $('time'),
      plot = $('plot');
    const bands = [0, 1, 2].map((i) => btn('jump-' + i));
    const clocks = [0, 1, 2].map((i) => btn('clock-' + i));
    const play = btn('play');
    let item = null,
      q = 1,
      running = false,
      current = null,
      prior,
      drag = null;
    const rotor = $('projection');
    let solo = false,
      spin = -0.245,
      swipe,
      paint = null;
    const setAngle = (a) => {
      spin = a;
      rotor.dataset.angle = a.toFixed(4);
      redraw();
    };
    function project(w, h, flat) {
      const isolated = flat || solo;
      panel.dataset.isolate = String(isolated);
      btn('solo').setAttribute('aria-pressed', String(isolated));
      if (!isolated) return false;
      const box = $('board').getBoundingClientRect(),
        rect = scope.getBoundingClientRect();
      const stacked = box.width > w * 0.58;
      const right = stacked ? 8 : rect.right - box.left + 12;
      const bottom = stacked ? rect.bottom - box.top + 8 : 10;
      const top = panel.querySelector('header').offsetHeight + 25;
      const room = Math.max(35, h - top - bottom);
      const area = $('schema');
      area.style.inset = top + 'px ' + right + 'px ' + bottom + 'px 8px';
      rotor.style.height = Math.min(room, (w - right - 10) * 2) + 'px';
      paint ??= projector(rotor);
      paint(current.signal, spin);
      return true;
    }
    on(btn('solo'), 'click', () => {
      solo = !solo;
      swipe = null;
      setAngle(-0.245);
    });
    on(rotor, 'pointerdown', (e) => {
      if (swipe || e.button !== 0) return;
      swipe = { id: e.pointerId, x: e.clientX, a: spin };
      rotor.setPointerCapture(e.pointerId);
    });
    on(rotor, 'pointermove', (e) => {
      if (swipe?.id === e.pointerId) setAngle(swipe.a + (e.clientX - swipe.x) * 0.018);
    });
    on(rotor, 'lostpointercapture', () => {
      swipe = null;
    });
    on(rotor, 'keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      setAngle(e.key === 'Home' ? -0.245 : spin + (e.key === 'ArrowRight' ? 0.18 : -0.18));
    });
    const active = () => !!item;
    const number = (n) => Number(n.toFixed(2));
    const pct = (x) => (100 * x).toFixed(1) + '%';
    const amount = (f) => (item.amount == null ? pct(f) : number(f * item.amount) + ' ' + item.unit);
    function animate(value) {
      running = value;
      const msg = value ? t('일시 정지', 'Pause') : t('재생', 'Play');
      play.innerHTML = S.WorldView.icon(value ? 'pause' : 'play', 16);
      play.setAttribute('aria-pressed', String(value));
      play.setAttribute('aria-label', msg);
      play.title = msg;
    }
    function set(seconds) {
      current = W.sample(item.type, seconds, q);
      const { time, regions, left, entered, end } = current;
      $('left').textContent = amount(left);
      $('in').textContent = amount(entered);
      for (let i = 0; i < 3; i++) bands[i].firstElementChild.textContent = pct(regions[i]);
      panel.style.setProperty('--sw-remaining', pct(left));
      panel.style.setProperty('--sw-progress', (100 * time) / end + '%');
      const stamp = time.toFixed(2) + ' s';
      $('stamp').textContent = stamp;
      slider.value = time;
      slider.setAttribute(
        'aria-valuetext',
        [stamp, t('식도 ', 'Esophagus ') + amount(left), t('위 ', 'Stomach ') + amount(entered)].join(' · '),
      );
      Object.assign(panel.dataset, {
        time: time.toFixed(5),
        quartile: String(q + 1),
        entered: entered.toFixed(7),
        amount: item.amount ?? '',
        unit: item.unit || '',
      });
    }
    function choose(seconds) {
      if (!item) return;
      animate(false);
      set(seconds);
      interactive();
    }
    function clock(at, seconds) {
      q = at;
      for (let i = 0; i < 3; i++) clocks[i].setAttribute('aria-pressed', String(i === q));
      slider.max = W.reference.seated[item.type][q];
      choose(seconds);
    }
    function toggle() {
      if (!item) return;
      if (!running && current.time >= current.end) set(0);
      animate(!running);
      redraw();
    }
    function graph() {
      const end = W.reference.seated[item.type][q];
      const trace = Array.from({ length: 121 }, (_, i) => W.sample(item.type, (end * i) / 120, q));
      const curve = (f) =>
        trace.map(({ tail, width }, i) => 2.5 * i + ',' + ((tail + f * width) * 99).toFixed(3));
      const band = (a, b) => 'M' + [...curve(a), ...curve(b).reverse()].join('L') + 'Z';
      $('track').setAttribute('d', band(0, 1));
      $('core').setAttribute('d', band(0.21, 0.79));
      $('line').setAttribute('d', 'M' + curve(0.5).join('L'));
      trace.forEach((r, i) => {
        for (let k = 0; k < 3; k++)
          if (i === 0 || r.regions[k] > +bands[k].dataset.peak) {
            bands[k].dataset.peak = r.regions[k];
            bands[k].dataset.phase = i / 120;
          }
      });
    }
    function notes(open) {
      $('notes').hidden = !open;
      btn('info').setAttribute('aria-expanded', String(open));
      if (open) $('notes').scrollIntoView({ block: 'nearest' });
      else $('board').scrollTop = 0;
      redraw();
    }
    function name() {
      const text = item.type === 'liquid' ? t('한 모금', 'Sip') : t('한입', 'Bite');
      const count = item.index == null ? '' : ' ' + (item.index + 1) + ' / ' + item.count;
      $('name').textContent = text + count + (item.amount == null ? '' : ' · ' + amount(1));
      panel.dataset.portion = String(item.index == null ? '' : item.index + 1);
      panel.dataset.cup = String(item.cup == null ? '' : item.cup + 1);
      if (item.count > 1) $('select').value = String(item.index);
    }
    on($('select'), 'change', () => {
      if (!item || !item.count) return;
      const i = $('select').selectedIndex;
      if (i < 0 || i >= item.count) return;
      const next = select(i);
      if (!next) return;
      item = next;
      name();
      choose(current.time);
    });
    function start(button = entry, direct = false) {
      if (item) return;
      item = begin();
      if (!item) return;
      prior = button;
      solo = false;
      spin = -0.245;
      swipe = null;
      rotor.dataset.angle = spin.toFixed(4);
      q = 1;
      scope.dataset.swallow = 'true';
      panel.dataset.texture = item.type;
      panel.hidden = false;
      $('board').scrollTop = 0;
      const liquid = item.type === 'liquid';
      const source = liquid ? t('물 15 mL', '15 mL water') : t('젤리 약 2 g', '~2 g jelly');
      $('type').textContent = t('90% 비움 · 앉아서 ', 'T90 · Seated · ') + source;
      const menu = $('select');
      menu.hidden = !(item.count > 1);
      menu.replaceChildren();
      if (!menu.hidden)
        for (let i = 0; i < item.count; i++) {
          const label =
            (liquid ? t('한 모금', 'Sip') : t('한입', 'Bite')) + ' ' + (i + 1) + ' / ' + item.count;
          menu.add(new Option(label, String(i)));
        }
      name();
      for (let i = 0; i < 3; i++)
        clocks[i].firstElementChild.textContent = W.reference.seated[item.type][i].toFixed(1) + ' s';
      graph();
      clock(q, direct ? 4.35 : 0);
      slider.focus({ preventScroll: true });
    }
    function reset(focus = false) {
      if (!item) return;
      item = current = drag = null;
      running = false;
      panel.hidden = true;
      delete scope.dataset.swallow;
      notes(false);
      restore();
      if (focus) prior?.focus({ preventScroll: true });
    }
    function advance(dt) {
      if (!running) return false;
      set(current.time + Math.min(dt, 0.2));
      if (current.time >= current.end) animate(false);
      return running;
    }
    function place(scene, portrait, w) {
      const box = $('board').getBoundingClientRect(),
        rect = scope.getBoundingClientRect();
      const bottom = box.width > w * 0.58;
      const frame = bottom
        ? { top: panel.querySelector('header').offsetHeight + 18, bottom: rect.bottom - box.top + 12 }
        : { right: rect.right - box.left + 14, top: 58, bottom: 15 };
      scene.portrait = null;
      scene.section = {
        ...S.HomeSectionView.neutral(),
        ...portrait,
        frame,
        mode: 3,
        transit: [0, 0],
        volume: 0,
        air: 1,
        pump: 0,
        swallow: current.signal,
      };
      scene.plan = false;
      scene.follow = true;
    }
    function point(e) {
      const bounds = plot.getBoundingClientRect();
      choose(((e.clientX - bounds.left) / bounds.width) * current.end);
    }
    on(plot, 'pointerdown', (e) => {
      if (e.button !== 0 || drag != null || !item) return;
      drag = e.pointerId;
      plot.setPointerCapture(drag);
      point(e);
    });
    on(plot, 'pointermove', (e) => {
      if (item && e.pointerId === drag) point(e);
    });
    on(plot, 'lostpointercapture', () => {
      drag = null;
    });
    on(slider, 'input', () => choose(slider.valueAsNumber));
    on(entry, 'click', () => start());
    on(fromBite, 'click', () => start(fromBite));
    on(play, 'click', toggle);
    on(btn('end'), 'click', () => choose(current.end));
    on(btn('csv'), 'click', () => {
      if (item) save(W.csv(item, q), 'home-swallow.csv');
    });
    on(btn('view'), 'click', () => {
      setAngle(-0.245);
      view();
    });
    on(btn('info'), 'click', () => notes($('notes').hidden));
    on(btn('close'), 'click', () => reset(true));
    for (let i = 0; i < 3; i++) {
      on(bands[i], 'click', () => choose(current.end * Number(bands[i].dataset.phase)));
      on(clocks[i], 'click', () => clock(i, current.time));
    }
    function stop() {
      if (running) animate(false);
    }
    on(root, 'blur', stop);
    on(document, 'visibilitychange', stop);
    return {
      active,
      start: () => start(entry, true),
      reset,
      toggle,
      advance,
      project,
      place,
      phase: () => item?.phase,
      enable: (shown) => {
        entry.hidden = !shown;
      },
    };
  }
  S.HomeSwallowView = Object.freeze({ markup, create });
})(globalThis);
