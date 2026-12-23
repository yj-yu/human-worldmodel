/* Inspect one minute of synthesized quiet standing. All display and motion
 * use one cursor. The day, scene controller, route and body clock stay put. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    Q = S.HomeSway;
  const palette = ['#ffca87', '#8be5cc', '#8acbff'];
  const regions = (t) => [t('골반', 'Pelvis'), t('어깨', 'Shoulders'), t('머리', 'Head')];
  function markup(t, btn) {
    const b = (k, label, text = label) => btn('stance-' + k, label, text);
    const names = regions(t),
      label = t('서 있는 자세', 'Quiet standing');
    return `<div id="hm-stance" hidden>
    <div id="hm-st-pins" aria-hidden="true">${names.map((name, i) => `<i style="--st-c:${palette[i]}"><span>${name}</span></i>`).join('')}</div>
    <button type="button" id="hm-st-field" hidden data-hm="stance-field" aria-label="${t('확대 그래프 닫기', 'Close enlarged plot')}"><canvas aria-hidden="true"></canvas>${S.WorldView.icon('close', 16)}</button>
    <section class="hm-glass" id="hm-st-card" aria-label="${label}">
    <header><strong>${label}</strong><small>${t('모의', 'Sim.')}</small>
    ${S.WorldView.research(t, 'standing')}
    ${b('csv', t('자세와 추정값 저장', 'Save motion and estimates'), 'CSV')}
    ${b('close', t('자세 보기 닫기 (Q)', 'Close standing view (Q)'), S.WorldView.icon('close', 17))}</header>
    <div id="hm-st-task" role="group" aria-label="${t('시야와 바닥 조건', 'Vision and surface')}">
      ${b('eyes', t('눈을 감고 서기', 'Stand with eyes closed'), '')}
      ${b('pad', t('폼 패드에서 서기', 'Stand on foam'), '')}
      ${b('profile', t('평소 머리 속도 조절', 'Set baseline head speed'), t('속도', 'Speed'))}
    </div>
    ${S.HomeSwayView.markup(t, b)}
    <div id="hm-st-live">
    <button type="button" id="hm-st-chart" data-hm="stance-field" aria-controls="hm-st-field" aria-label="${t('머리의 0.25초 이동 확대', 'Enlarge head motion over 0.25 s')}">
     <svg viewBox="-125 -85 250 170">
      <path d="M-119 0H119 M0 -79V79" stroke="#bed6e52d"/>
      <circle r="64" fill="none" stroke="#adced83b" stroke-dasharray="2 4"/>
      <circle r="32" fill="none" stroke="#adced82b" stroke-dasharray="2 4"/>
      <path fill="#acc6d8" d="M-3 -72L0 -78L3 -72Z M110 -3L116 0L110 3Z"/>
      <g fill="#afcbd8" font-size="10"><text x="7" y="-70">${t('앞', 'Front')}</text><text x="117" y="15" text-anchor="end">${t('오른쪽', 'Right')}</text>
      <text x="-117" y="76" id="hm-st-scale"></text><path d="M-116 58v4h32v-4" fill="none" stroke="currentColor"/></g>
      <path id="hm-st-trace" stroke="#eedfd8" fill="none" stroke-opacity=".85" stroke-dasharray="3 3" stroke-width="1.5" />
      ${palette.map((c, i) => `<g id="hm-st-site-${i}" stroke="${c}"><path fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/><circle r="4" fill="${c}" stroke="#152733" stroke-width="1.5"/></g>`).join('')}
      <path d="M-5 0L0 -5 5 0 0 5Z" fill="none" stroke="#fff" stroke-width="1.25" id="hm-st-ahead"/>
     </svg>
     <span id="hm-st-window">${t('최근 5초', 'Last 5 s')}</span>
     <i>${S.WorldView.icon('focus', 14)}</i>
    </button>
    <div id="hm-st-details">
     <div class="hm-st-values"><small>mm</small><small>${t('앞 +', 'Front +')}</small><small>${t('오른쪽 +', 'Right +')}</small>
      ${names.map((name, i) => `<span style="--st-c:${palette[i]}">${name}</span><b></b><b></b>`).join('')}</div>
     <div id="hm-st-error"><div>${t('머리 위치 오차 · 0.25초 전 예측', 'Head error · forecast 0.25 s ago')}</div>
     <span><i>◇</i> ${t('세 부위', 'Joint')}</span><b></b><span><i>□</i> ${t('머리 축별', 'Per axis')}</span><b></b></div>
    </div></div>
    <div class="hm-st-note">
     <div><span>${t('머리 평균 속도 · 1분', 'Mean head speed · 1 min')}</span><span>mm/s</span></div>
     <div><span>${t('모의', 'Sim')} <b id="hm-st-speed"></b></span><span>PDS · <span id="hm-st-people"></span> <b id="hm-st-observed"></b></span></div>
    </div>
    </section>
    <section class="hm-glass" id="hm-st-controls" aria-label="${t('동작 재생', 'Motion playback')}">
      ${b('play', t('재생', 'Play'), S.WorldView.icon('play', 15))}
      ${b('prev', t('0.25초 전', 'Back 0.25 s'), '−.25')}
      <output for="hm-st-position" id="hm-st-time"></output>
      <input id="hm-st-position" type="range" aria-label="${t('모의 동작 시각', 'Simulation time')}" min="0" max="1200" value="0" step="1"/>
      ${b('next', t('0.25초 후', 'Forward 0.25 s'), '+.25')}
      ${b('speed', t('재생 속도', 'Playback speed'), '1×')}
    </section></div>`;
  }
  const signed = (n) => (n >= 0.05 ? '+' : n <= -0.05 ? '−' : '') + Math.abs(n).toFixed(1);

  // Enlarge the last 250 ms. The crossing is the last *observed* head
  // position, not the most recent target. Both models start there.
  function displacement(canvas, clip, cursor, t) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const previous = cursor - Q.horizon;
    const then = clip.point(previous);
    const xy = (p) => [p[1] - then[5], then[4] - p[0]];
    const path = Array.from({ length: Q.horizon + 1 }, (_, i) => xy(clip.point(previous + i).slice(4)));
    const item = clip.read(cursor);
    const joint = xy(item.joint),
      separate = xy(item.separate);
    const points = [...path, joint, separate];
    const compact = h < 310 || w < 400;
    const left = w * 0.5,
      top = h * 0.5;
    const space = Math.max(6, Math.min(left - 26, top - (compact ? 33 : 53)));
    const furthest = Math.max(...points.map((p) => Math.hypot(...p)));
    const unit = furthest <= 2.8 ? 1 : furthest <= 5.6 ? 2 : 5;
    const step = space / 3;
    const k = step / unit;
    const ink = '#b8cfdf',
      observed = palette[2],
      model = palette[1],
      axis = palette[0];
    const dot = (x, y, r, color, border = '#0a1926') => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    function mark([x, y], color, diamond) {
      ctx.save();
      ctx.translate(k * x, k * y);
      if (diamond) ctx.rotate(Math.PI / 4);
      const r = compact ? 4 : 6;
      ctx.strokeStyle = color;
      ctx.lineWidth = compact ? 1.75 : 2.6;
      ctx.strokeRect(-r, -r, 2 * r, 2 * r);
      ctx.restore();
    }
    const line = (a, b, color, width = 1) => {
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    function text(s, x, y, align = 'left', bright = false) {
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = bright ? '#e1f0fc' : ink;
      ctx.font = (bright ? '600 ' : '500 ') + (compact ? 10 : bright ? 15 : 12) + 'px system-ui, sans-serif';
      ctx.fillText(s, x, y);
    }
    ctx.translate(left, top);
    line([-left + 14, 0], [left - 14, 0], '#cee6f942');
    line([0, -space - 8], [0, space + 8], '#cee6f942');
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, i * step, 0, Math.PI * 2);
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = '#b6d8f049';
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const margin = compact ? 11 : 19;
    text(t('머리 이동 · 0.25초', 'Head over 0.25 s'), -left + margin, -top + margin, 'left', true);
    text(t('앞', 'Front'), 0, -space - (compact ? 9 : 15), 'center');
    text(t('오른쪽', 'Right'), left - margin, compact ? -9 : -13, 'right');
    line([-left + margin, top - margin - 11], [-left + margin + step, top - margin - 11], ink, 1.5);
    text(unit + ' mm', -left + margin, top - margin);
    text(t('● 모의 위치', '● Simulated'), left - margin, top - margin, 'right', true);
    const tail = path.at(-1).map((x) => x * k);
    const start = path[0];
    ctx.setLineDash([3, 5]);
    for (const [p, color] of [
      [separate, axis],
      [joint, model],
    ]) {
      const target = p.map((x) => x * k);
      line(start, target, color + 'c0', 1.3);
      line(target, tail, color + 'a8', 1.1);
    }
    ctx.setLineDash([]);
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1].map((x) => x * k),
        q = path[i].map((x) => x * k);
      line(p, q, observed, compact ? 1.6 : 2.4);
      dot(...p, i === 1 ? 4 : 2.2, i === 1 ? '#0d2230' : observed, i === 1 ? '#f2faff' : '#122738');
    }
    dot(...tail, compact ? 3.5 : 5.2, observed);
    mark(separate, axis, false);
    mark(joint, model, true);
  }
  function create({ scope, t, signal, save, redraw, interactive }) {
    const panel = scope.querySelector('#hm-stance');
    const $ = (id) => panel.querySelector('#hm-st-' + id);
    const btn = (k) => panel.querySelector('[data-hm="stance-' + k + '"]');
    const slider = $('position'),
      play = btn('play'),
      step = Q.horizon;
    const nodes = Array.from(panel.querySelectorAll('.hm-st-values b'));
    const errors = Array.from($('error').querySelectorAll('b'));
    const pins = Array.from($('pins').children);
    const sites = palette.map((_, i) => [
      $('site-' + i).querySelector('path'),
      $('site-' + i).querySelector('circle'),
    ]);
    let clip = null,
      cursor = -1,
      sub = 0,
      running = false,
      speed = 1;
    const state = { azimuth: 0, tilt: 0, zoom: 1 };
    function expand(big) {
      $('field').hidden = !big;
      scope.dataset.displacement = String(big);
      const plot = $('chart');
      plot.setAttribute('aria-expanded', String(big));
      plot.title = big
        ? t('확대 그래프 닫기', 'Close enlarged plot')
        : t('머리의 0.25초 이동 확대', 'Enlarge head motion over 0.25 s');
      plot.setAttribute('aria-label', plot.title);
    }
    function chart(index, current) {
      const past = [];
      // At a fixed cursor every task has the same axes. Auto-scaling
      // one curve at a time would make larger excursions look smaller.
      let size = 5;
      const base = [];
      for (let i = index - Q.rate * 5; i <= index; i++) {
        past.push(clip.point(i));
        base.push(clips.get('OR').point(i));
        for (const task of clips.values()) {
          const p = task.point(i);
          for (let j = 0; j < 6; j += 2)
            size = Math.max(size, Math.abs(p[j]) / 2.25, Math.abs(p[j + 1]) / 3.45);
        }
      }
      for (const task of clips.values()) {
        const [front, right] = task.read(index).joint;
        size = Math.max(size, Math.abs(front) / 2.25, Math.abs(right) / 3.45);
      }
      const unit = Math.ceil(size / 2.5) * 2.5;
      const k = 32 / unit;
      $('scale').textContent = unit + ' mm';
      $('trace').setAttribute(
        'd',
        clip.condition === 'OR'
          ? ''
          : 'M' + base.map((p) => (k * p[5]).toFixed(2) + ' ' + (-k * p[4]).toFixed(2)).join('L'),
      );
      for (let j = 0; j < 3; j++) {
        const [line, dot] = sites[j],
          a = 2 * j;
        line.setAttribute(
          'd',
          'M' + past.map((p) => (k * p[a + 1]).toFixed(2) + ' ' + (-k * p[a]).toFixed(2)).join('L'),
        );
        dot.setAttribute('cx', current.now[a + 1] * k);
        dot.setAttribute('cy', -current.now[a] * k);
      }
      $('ahead').setAttribute('transform', `translate(${k * current.joint[1]} ${-k * current.joint[0]})`);
    }
    function seek(index) {
      index = Math.min(clip.count, Math.max(0, Math.round(index)));
      if (index === cursor) return;
      cursor = index;
      const item = clip.read(cursor);
      chart(cursor, item);
      nodes.forEach((b, i) => (b.textContent = signed(item.now[i])));
      errors.forEach((b, i) => (b.textContent = item.errors[i].toFixed(2) + ' mm'));
      panel.dataset.tick = slider.value = String(cursor);
      const label = (index / Q.rate).toFixed(2) + ' s';
      $('time').textContent = label;
      slider.setAttribute('aria-valuetext', label);
      btn('prev').disabled = index === 0;
      btn('next').disabled = index === clip.count;
    }
    function animate(active) {
      running = active;
      sub = 0;
      play.title = active ? t('일시 정지', 'Pause') : t('재생', 'Play');
      play.setAttribute('aria-label', play.title);
      play.setAttribute('aria-pressed', String(active));
      play.innerHTML = S.WorldView.icon(active ? 'pause' : 'play', 15);
    }
    const clips = new Map(),
      sources = new Map();
    const editor = S.HomeSwayView.create({
      $,
      btn,
      t,
      signal,
      redraw,
      pause: () => animate(false),
      change: (model, condition) => {
        choose(condition ?? clip.condition, cursor, model);
        redraw();
      },
    });
    let timer;
    function statistics() {
      const { people, speed } = Q.preset(clip.condition);
      const stat = $('speed');
      const format = (x) => x.toFixed(1);
      stat.textContent = $('projected').textContent = '…';
      $('observed').textContent = format(speed);
      $('people').textContent = t(people + '명', people + ' people');
      root.clearTimeout(timer);
      // Give the camera and slider the first frame. Cache short segments
      // between paints so generating the minute never blocks interaction.
      const current = clip;
      let i = 0;
      function prepare() {
        if (signal.aborted || clip !== current) return;
        const start = performance.now();
        do {
          const end = Math.min(current.count, i + 24);
          while (i < end) current.point(i++);
        } while (i < current.count && performance.now() - start < 6);
        if (i < current.count) timer = root.setTimeout(prepare, 8);
        else stat.textContent = $('projected').textContent = format(current.summary().headSpeed);
      }
      timer = root.setTimeout(prepare, 16);
    }
    signal.addEventListener('abort', () => root.clearTimeout(timer), { once: true });
    function choose(condition, index, model = clip?.model ?? null) {
      const seed = model?.seed ?? Q.seed;
      if (sources.get('OR')?.seed !== seed) sources.clear();
      if (!clips.size || clips.get('OR').model !== model)
        for (const c of S.HomeSwayView.tasks) {
          if (!sources.has(c)) sources.set(c, Q.source(0, c, seed));
          clips.set(c, Q.clip(0, c, model, sources.get(c)));
        }
      editor.update(model, condition);
      $('window').textContent =
        condition === 'OR' ? t('최근 5초', 'Last 5 s') : t('5초 · 점선은 기본', '5 s · dashed baseline');
      clip = clips.get(condition);
      cursor = -1;
      panel.dataset.condition = condition;
      const closed = condition[0] === 'C',
        foam = condition[1] === 'F';
      function toggle(k, on, name, current) {
        const b = btn(k);
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', name);
        b.title = name;
        b.textContent = current;
      }
      toggle(
        'eyes',
        closed,
        t('눈을 감고 서기', 'Stand with eyes closed'),
        closed ? t('눈 감음', 'Eyes closed') : t('눈 뜸', 'Eyes open'),
      );
      toggle(
        'pad',
        foam,
        t('6 cm 폼 패드 위에 서기', 'Stand on 6 cm foam pads'),
        foam ? t('폼 패드 · 6 cm', 'Foam · 6 cm') : t('단단한 바닥', 'Firm floor'),
      );
      statistics();
      seek(index);
    }
    function show(task = 'OR', baseline) {
      editor.edit(false, false);
      choose(task, 0, baseline == null ? null : Q.profile(baseline));
      Object.assign(state, { azimuth: 0, tilt: 0, zoom: 1 });
      scope.dataset.stance = 'true';
      panel.hidden = false;
      expand(scope.dataset.flat === 'true');
      animate(false);
      redraw();
    }
    function hide() {
      if (!clip) return;
      animate(false);
      expand(false);
      root.clearTimeout(timer);
      clip = null;
      scope.dataset.stance = 'false';
      panel.hidden = true;
      redraw();
    }
    function advance(dt) {
      if (!running) return false;
      sub += Math.min(0.25, dt) * speed * Q.rate;
      const step = Math.floor(sub);
      sub -= step;
      seek(cursor + step);
      if (cursor >= clip.count) animate(false);
      return running;
    }
    function move(index) {
      animate(false);
      seek(index);
      interactive();
    }
    function command(k) {
      if (!clip) return;
      if (editor.command(k)) return;
      if (k === 'eyes' || k === 'pad') {
        const [e, s] = clip.condition;
        const next = k === 'eyes' ? (e === 'O' ? 'C' : 'O') + s : e + (s === 'R' ? 'F' : 'R');
        animate(false);
        choose(next, cursor);
        return redraw();
      }
      if (k === 'field') {
        expand($('field').hidden);
        $('chart').focus({ preventScroll: true });
        return redraw();
      }
      if (k === 'csv')
        return save(
          new Blob([clip.csv()], { type: 'text/csv;charset=utf-8' }),
          clip.model
            ? `home-standing-${clip.condition}-${clip.model.mode}.csv`
            : clip.condition === 'OR'
              ? 'home-standing.csv'
              : 'home-standing-' + clip.condition + '.csv',
        );
      if (k === 'speed') {
        speed = speed === 1 ? 0.25 : speed === 0.25 ? 2 : 1;
        btn('speed').textContent = speed + '×';
      }
      if (k === 'play') {
        if (!running && cursor === clip.count) seek(0);
        animate(!running);
        redraw();
      }
      if (k === 'prev' || k === 'next') move(cursor + (k === 'prev' ? -step : step));
    }
    slider.addEventListener('input', () => move(slider.valueAsNumber), { signal });
    const stop = () => {
      if (running) {
        animate(false);
        redraw();
      }
    };
    root.addEventListener('blur', stop, { signal });
    document.addEventListener('visibilitychange', stop, { signal });
    function place(scene, w, h) {
      const card = $('card'),
        bar = $('controls');
      const top = scope.querySelector('.hm-top');
      const edge = top.offsetTop + top.offsetHeight + 4;
      const side = card.offsetWidth < w * 0.65;
      const bottom = side ? bar.offsetTop : Math.min(card.offsetTop, bar.offsetTop);
      const frame = { top: edge, bottom: h - bottom + 5, right: side ? w - card.offsetLeft + 3 : 0 };
      const field = $('field');
      if (!field.hidden) {
        const left = top.offsetLeft;
        Object.assign(field.style, {
          left: left + 'px',
          top: edge + 4 + 'px',
          width: Math.max(1, w - (frame.right || left) - left - (side ? 6 : 0)) + 'px',
          height: Math.max(1, bottom - edge - 12) + 'px',
        });
        displacement(field.querySelector('canvas'), clip, cursor, t);
      }
      if (scope.dataset.flat === 'true') return;
      // This is a view of an unloaded stance. Do not mutate a paused
      // delivery, arm reach or planted turn in the underlying day.
      Object.assign(scene, {
        tray: [],
        trayPlate: null,
        pivot: null,
        reach: null,
        guide: null,
        walking: false,
      });
      const elapsed = cursor / Q.rate;
      const { data, at } = scene;
      scene.motion = S.HomeBreath.read(data, at, { elapsed, turns: (elapsed * data.breaths[at]) / 60 });
      if (clip.condition[0] === 'C') {
        scene.motion.lid = 1;
        scene.motion.look = [0, 0];
      }
      const pad = clip.condition[1] === 'F' ? 0.051 : 0;
      scene.sway = {
        ...Q.pose(elapsed, clip.point(cursor)),
        condition: clip.condition,
        pad,
        profile: clip.model ? [clip.model.seed, clip.model.scale[clip.condition]].join('/') : '',
      };
      scene.stance = { ...state, frame };
      scene.follow = true;
      scene.plan = false;
    }
    function locate(scene, view) {
      const rig = S.HomeActor.floorPose(scene);
      const { torso, bend, lean, core } = S.HomeActor.trunk(scene, rig);
      const base = [rig.center[0], 0, rig.center[1]];
      const m = S.HomeMesh;
      const frame = m.basis(0, bend, -lean),
        axis = m.basis(-rig.angle, 0, 0);
      [[0, 0, 0], [0, 0.45, 0], core?.neck?.tip || [0, 0.684, -0.022]].forEach((site, i) => {
        const local = m.add(torso, m.apply(site, frame));
        const p = view.project(m.add(base, m.apply(local, axis)));
        const pin = pins[i];
        pin.hidden = !p || p[0] < 8 || p[1] < 8;
        if (p) {
          // Put the dot on the side of the head so the eyes remain visible.
          let x = p[0],
            y = p[1];
          if (i === 2) {
            const crown = view.project(m.add(base, m.apply(m.add(local, [0, 0.108, 0]), axis)));
            const radius = crown ? Math.min(90, Math.abs(p[1] - crown[1])) : 0;
            x -= radius + 6;
            y -= radius * 0.4;
          }
          pin.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
        }
      });
    }
    return {
      show,
      hide,
      command,
      advance,
      place,
      locate,
      state,
      get active() {
        return !!clip;
      },
      get adjusting() {
        return editor.active;
      },
      get playing() {
        return running;
      },
    };
  }

  // Resolve taps against the same tapered torso and skull capsules used
  // for contact shadows. Avoid turning an orbit drag into a selection.
  function hit(view, x, y, body) {
    const { origin: o, direction: d } = view.ray(x, y);
    for (const first of [0, 8]) {
      if (!body[first + 3]) continue;
      for (let i = 0; i <= 5; i++) {
        const t = i / 5,
          f = 1 - t;
        const a = f * body[first] + t * body[first + 4] - o[0];
        const b = f * body[first + 1] + t * body[first + 5] - o[1];
        const c = f * body[first + 2] + t * body[first + 6] - o[2];
        const r = f * body[first + 3] + t * body[first + 7];
        const depth = a * d[0] + b * d[1] + c * d[2];
        if (depth > 0 && a * a + b * b + c * c - depth * depth <= r * r) return true;
      }
    }
    return false;
  }
  S.HomeBalance = Object.freeze({ create, markup, hit });
})(globalThis);
