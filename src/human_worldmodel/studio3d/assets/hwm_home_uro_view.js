/* Local, read-only replay of one of the apartment's committed samples.
 * No callback here advances the day, changes an event or runs another visit. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.HomeUroflow;
  const fmt = (v, n = 2) => (v == null ? '—' : v.toFixed(n));
  const ms = (v) => fmt(v, v > 0 && v < 0.1 ? 3 : 2);
  const num = (v) => (v === 0 ? '0' : String(+v.toPrecision(4)));
  function label(t) {
    return t('배뇨 과정', 'Void replay');
  }
  function trigger(t, at = '', cls = 'hm-uro-link') {
    return S.HomeView.btn(
      'uro' + (at === '' ? '' : '-' + at),
      t('배뇨 과정 다시 보기', 'Replay urine flow'),
      S.WorldView.icon('play', 14) + label(t),
      cls,
    );
  }
  function markup(day, l) {
    const { t } = l,
      { icon } = S.WorldView,
      rows = U.samples(day);
    const b = (action, title, content, extra = '') =>
      `<button type="button" data-uro="${action}" title="${title}" aria-label="${title}" ${extra}>${content || title}</button>`;
    if (!rows.length)
      return `<p>${t('아직 채취한 검체가 없습니다. 화장실에서 소변을 본 뒤 기록에서 시간별 요속과 포도당 변화를 살펴보세요.', 'No sample yet. Visit the toilet, then open your journal to inspect the flow and glucose over time.')}</p>${S.HomeView.action('uro-visit', t('화장실로', 'Go to toilet'), 'void', 'hm-go')}`;
    const knob = (id, name, min, max, step) => `<label for="hu-${id}"><span>${name}</span>
  <input type="range" id="hu-${id}" min="${min}" max="${max}" step="${step}" value="${U.initial[id]}"/>
  <output for="hu-${id}" id="hu-${id}-v"></output></label>`;
    const item = (id, name, unit) =>
      `<div><span>${name}</span><strong id="hu-${id}"></strong> <small>${unit}</small></div>`;
    const guide = t(
      '드래그해 회전 · 휠로 확대 · 방향키와 +, −',
      'Drag to rotate · wheel to zoom · arrows and +, −',
    );
    return `<section id="hm-uro">
  <div class="hu-which"><select id="hu-sample" aria-label="${t('기록된 모의 검체', 'Recorded simulated sample')}">
  ${rows
    .reverse()
    .map(
      (s) =>
        `<option value="${s.at}">${l.at(day.start, s.at)} · ${fmt(s.ml, 1)} mL · ${s.percent}% ${t('비움', 'voided')}</option>`,
    )
    .join('')}</select>
  <div>${icon('clock', 14)} ${t('초 단위 모의 재생 · 집 시계 고정', 'Simulated seconds · clock held')}</div></div>
  <div class="hu-pair">
   <div id="hu-space" class="pf-space"><div class="pf-geometry" id="hu-model" tabindex="0" role="img" title="${guide}" aria-label="${guide}"></div><canvas class="pf-glass" aria-hidden="true"></canvas>
    <div class="hu-modes">${b('section', t('방광 단면', 'Section'))}${b('tract', t('요로 전체', 'Urinary tract'))}${b('reset', t('시점 초기화', 'Reset view'), icon('reset', 15))}</div>
    <div class="hu-shell"><span>${t('방광에 남음', 'In bladder')}</span> <strong id="hu-volume"></strong> mL<small id="hu-clip"></small></div>
   </div>
   <div class="hu-curve">
    <div class="hu-top">${item('rate', t('요속', 'Flow'), 'mL/s')}${item('out', t('배출량', 'Voided'), 'mL')}${item('glucose', t('나온 포도당', 'Glucose out'), 'mg')}</div>
    <div id="hu-plot" aria-hidden="true">
     <svg viewBox="0 0 480 136" preserveAspectRatio="none" width="100%" height="100%">
     <defs><linearGradient id="hu-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#59ead9" stop-opacity=".32"/><stop offset="1" stop-color="#59ead9" stop-opacity=".035"/></linearGradient></defs>
     <path d="M8 15H472 M8 71H472 M8 127H472" stroke="#dfefff32" fill="none" stroke-dasharray="4 5"/>
     <rect id="hu-gap-bar" x="0" y="5" width="0" height="122" fill="#b5cdde14"/>
     <path id="hu-fill" fill="url(#hu-fade)"/><path id="hu-speed" stroke="#71ffe4" stroke-width="2.25" fill="none"/>
     <path id="hu-total" stroke="#ffce84" stroke-width="2" fill="none"/>
     <path id="hu-now" stroke="#ecfaffaa" stroke-width="1.2"/>
     <circle id="hu-dot" r="4.3" stroke="#102532" stroke-width="2" fill="#8fffe9"/>
     <circle id="hu-dot2" r="4.3" stroke="#102532" stroke-width="2" fill="#ffce84"/>
     </svg>
    </div>
    <div class="hu-axes"><span id="hu-maximum"></span><time id="hu-clock"></time><span id="hu-target"></span></div>
    <input type="range" min="0" max="10000" step="1" id="hu-time" aria-label="${t('재생 시점', 'Replay time')}"/>
    <div class="hu-actions">${b('play', t('재생', 'Play'))}${b('start', t('직전', 'Before'))}${b('peak', t('최고점', 'Peak'))}${b('end', t('직후', 'After'))}${b('speed', t('배속 바꾸기', 'Change speed'), '1×')}</div>
    <p id="hu-message" hidden></p>
   </div>
  </div>
  <div class="hu-bottom">
   <div class="hu-balance">
    <div class="hu-mix"><span>${t('검체 농도', 'Sample glucose')}</span><strong id="hu-mix"></strong></div>
    <table><thead><tr><th>${t('모의 값', 'Simulated')}</th><th>mL</th><th>mg</th><th>mg/dL</th></tr></thead>
    <tbody>${[t('처음', 'Initial'), t('방광', 'Bladder'), t('검체', 'Sample')].map((name, i) => `<tr><th scope="row">${name}</th>${['v', 'm', 'c'].map((k) => `<td id="hu-${k}${i}"></td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="hu-mass"><i id="hu-colored"></i></div>
    <div id="hu-flux"></div>
   </div>
   <div class="hu-config">
    ${knob('mean', t('평균 요속', 'Mean flow'), 2, 30, 0.01)}
    ${knob('peak', t('최고점 위치', 'Peak at'), 15, 80, 1)}
    ${knob('gap', t('중간 정지', 'Pause'), 0, 8, 0.5)}
    <div class="hu-actions">${b('default', t('기본값', 'Defaults'))}${b('csv', t('곡선 저장', 'Export curve'), icon('folder', 14) + ' CSV')}<b id="hu-duration"></b></div>
   </div>
  </div>
  <p id="hu-caption"></p>
  <details class="hu-info"><summary>${t('이 속도와 농도는 어떻게 정했나요?', 'Where do the speed and concentration come from?')}</summary>
  <p>${t('처음 표시하는 11.47 mL/s는 Javid 등(2023)의 남성 500명 연구 표 2에 나온 평균입니다. 다른 1,000명 연구의 통계에 대입해 보니 이 상수를 쓴 평균 요속의 오차(RMSE)는 3.25 mL/s, 본문 회귀식은 6.02 mL/s였습니다. 개인의 요속을 추정할 근거로는 부족합니다.', 'The starting 11.47 mL/s is a group average from Table 2 in Javid et al. (2023, 500 men). On summaries from another study of 1,000 males, average-flow RMSE was 3.25 mL/s for this constant and 6.02 mL/s for the text equation. Neither establishes an individual speed.')}</p>
  <p>${t('흐를 때의 평균과 검체 부피로 시간을 정합니다. 완만한 곡선의 최고 요속은 가정한 평균의 두 배입니다. 정지를 넣으면 60%와 40%를 두 번에 나눠 비웁니다. 기록한 1분의 첫 시점에서 이미 빠져나간 양을 펼쳐 보여주며, 표시 시간이 1분을 넘어도 물이나 포도당을 새로 더하지 않습니다.', 'Flow time is volume divided by the assumed active mean. Each smooth pulse peaks at twice that rate. A pause splits output 60/40. This reconstructs the withdrawal at the start of a one-minute visit, adding no inflow even when the illustration exceeds a minute.')}</p>
  ${S.WorldView.research(t, 'flow')}
  ${S.WorldView.urineEvidence(t)}
  </details>
  </section>`;
  }
  // The section follows the same cut and affine transformation as the rig.
  // Join the actual mesh intersections into a closed loop in template space.
  function outline(edges) {
    const index = ([x, y]) => x.toFixed(6) + '/' + y.toFixed(6);
    const adjacent = new Map();
    for (const pair of edges) {
      for (let i = 0; i < 2; i++) {
        const id = index(pair[i]);
        if (!adjacent.has(id)) adjacent.set(id, []);
        adjacent.get(id).push(pair[1 - i]);
      }
    }
    if (adjacent.size !== edges.length) return [];
    const points = [edges[0][0]];
    let last = '',
      here = index(points[0]);
    for (let i = 0; i < edges.length; i++) {
      const next = adjacent.get(here)?.find((p) => index(p) !== last);
      if (!next) return [];
      last = here;
      here = index(next);
      if (here === index(points[0])) return points.length === edges.length ? points : [];
      points.push(next);
    }
    return [];
  }

  function overlay(ctx, view, shape, before, contour) {
    const { scale, width: w, height: h, project } = view;
    ctx.save();
    if (shape.section && view.m[8] > 0.2 && contour.length) {
      function path(state, factor) {
        const trace = new Path2D();
        const [cx, cy, cz] = state.center,
          [sx, sy] = state.scale;
        for (const [x, y] of contour) {
          const [u, v] = project([(cx + factor * sx * x) / 1000, (cy + factor * sy * y) / 1000, cz / 1000]);
          trace.lineTo(u, v);
        }
        trace.closePath();
        return trace;
      }
      if (before.shown === before.volume && before.volume - shape.shown > 0.1) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#e3f3ff9c';
        ctx.lineWidth = 1.35;
        ctx.stroke(path(before, 1));
        ctx.setLineDash([]);
      }
      // Only depict the contents while the geometry can carry that volume.
      // Tint the whole exposed lumen. No air/fluid boundary is assumed.
      if (shape.shown === shape.volume) {
        const lumen = path(shape, shape.inner);
        const [cx, cy] = project(shape.center.map((a) => a / 1000));
        const rx = (shape.size[0] * scale) / 2000,
          ry = (shape.size[1] * scale) / 2000;
        ctx.save();
        ctx.clip(lumen);
        const liquid = ctx.createLinearGradient(cx, cy - ry, cx + 0.1 * rx, cy + ry);
        liquid.addColorStop(0, '#cbfbfda0');
        liquid.addColorStop(0.18, '#54d3c4b0');
        liquid.addColorStop(0.65, '#076b75db');
        liquid.addColorStop(1, '#00afa7e6');
        ctx.fillStyle = liquid;
        ctx.fillRect(0, 0, w, h);
        ctx.shadowBlur = Math.max(5, ry * 0.27);
        ctx.shadowColor = '#60ffe9';
        ctx.strokeStyle = '#b8fff1';
        ctx.lineWidth = 1.6;
        ctx.stroke(lumen);
        const ray = ctx.createRadialGradient(
          cx - 0.34 * rx,
          cy - 0.34 * ry,
          1,
          cx - 0.34 * rx,
          cy - 0.34 * ry,
          0.76 * ry,
        );
        ray.addColorStop(0, '#e6ffff72');
        ray.addColorStop(1, '#54fffa00');
        ctx.fillStyle = ray;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
    const mm = [50, 20, 10, 5, 2, 1].find((x) => (x * scale) / 1000 < w * 0.23) || 1;
    const b = w - 13,
      a = b - (mm * scale) / 1000;
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#c2eafaad';
    ctx.beginPath();
    ctx.moveTo(a, h - 8);
    ctx.lineTo(a, h - 2);
    ctx.moveTo(a, h - 5);
    ctx.lineTo(b, h - 5);
    ctx.moveTo(b, h - 8);
    ctx.lineTo(b, h - 2);
    ctx.stroke();
    ctx.fillStyle = '#cce8fa';
    ctx.font = '11px system-ui,sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(mm + ' mm', b, h - 12);
    ctx.restore();
  }

  function create(host, day, l, save, at) {
    const panel = host.querySelector('#hm-uro');
    if (!panel) return null;
    const { t } = l;
    const $ = (id) => panel.querySelector('#hu-' + id);
    const button = (id) => panel.querySelector('[data-uro="' + id + '"]');
    const set = (id, value) => {
      if ($(id).textContent !== value) $(id).textContent = value;
    };
    const rows = U.samples(day),
      ledger = S.Pathway.ledger(day.run);
    const abort = new AbortController(),
      { signal } = abort;
    const scene = S.PathwayStage.create(
      $('space'),
      (_, part) => {
        $('model').title = l.ko ? part.ko || part.name : part.name;
      },
      { sections: true },
    );
    const contour = outline(S.Urinary.contour(S.PathwayMesh.build().bladder, 2));
    const options = { ...U.initial };
    let sample = rows.find((z) => z.at === at) ?? rows.at(-1);
    let p,
      before,
      target,
      section = true,
      speed = 1,
      cursor = 0,
      stamp = 0,
      frame = 0,
      drag = null;
    const clock = (x) => ms(x) + ' s';
    const x = (t) => 8 + (464 * t) / (p.total || 1);
    const y = (v) => 127 - (112 * v.rate) / (p.mean * 2);
    const totalY = (v) => 127 - 112 * v.fraction;
    const dot = (id, x0, y0) => {
      $(id).setAttribute('cx', x0);
      $(id).setAttribute('cy', y0);
    };
    function chart() {
      const points = U.trace(p);
      const path = (get) => 'M' + points.map((v) => fmt(x(v.t)) + ' ' + fmt(get(v))).join('L');
      const d = path(y);
      $('speed').setAttribute('d', d);
      $('fill').setAttribute('d', d + 'Z');
      $('total').setAttribute('d', path(totalY));
      $('gap-bar').setAttribute('x', p.gap ? x(p.pulses[0].end) : 0);
      $('gap-bar').setAttribute('width', (464 * p.gap) / (p.total || 1));
      set('target', fmt(sample.ml, 1) + ' mL');
      set('maximum', (p.total ? fmt(2 * p.mean) : '0') + ' mL/s');
    }
    function draw(moving = false) {
      const v = U.frame(p, cursor);
      const now = x(v.t);
      $('now').setAttribute('d', `M${now} 5V127`);
      dot('dot', now, y(v));
      dot('dot2', now, totalY(v));
      $('time').value = Math.round((10000 * v.t) / (p.total || 1));
      const tick = ms(v.t) + ' / ' + clock(p.total);
      $('time').setAttribute('aria-valuetext', tick);
      set('clock', tick);
      set('rate', fmt(v.rate));
      set('out', fmt(v.out, 1));
      set('glucose', num(v.glucose));
      set('volume', fmt(v.left, 1));
      const clipped = v.left < 40 || v.left > 550;
      const shape = v.left < 40 ? 40 : 550;
      set(
        'clip',
        clipped
          ? t('그림만 ' + shape + ' mL · 외벽만 표시', 'Shell only · drawn at ' + shape + ' mL')
          : section
            ? t('청록색은 내용물', 'Teal indicates contents') +
              (before.volume - v.left > 0.1 && before.volume === before.shown
                ? t(' · 점선은 직전 크기', ' · dashed initial size')
                : '')
            : '',
      );
      set('v1', fmt(v.left, 2));
      set('m1', num(v.mass));
      set('c1', fmt(v.bladder));
      set('v2', fmt(v.out, 2));
      set('m2', num(v.glucose));
      set('c2', fmt(v.cup));
      set(
        'flux',
        t('포도당 유출', 'Glucose outflow') +
          ' ' +
          num(v.mgSec) +
          ' mg/s · ' +
          t('검체', 'Collected') +
          ' ' +
          fmt(v.fraction * 100, 1) +
          '%',
      );
      $('colored').style.width = 100 * v.fraction + '%';
      Object.assign(panel.dataset, {
        at: sample.at,
        seconds: v.t,
        volume: v.left,
        mg: v.mass,
        fraction: v.fraction,
        section,
        total: p.total,
      });
      scene.render(
        {
          ledger,
          base: ledger,
          t: sample.at,
          mode: 3,
          key: 'bladder',
          volume: v.left,
          section,
          target: section ? target : null,
          overlay: (ctx, view, shape) => overlay(ctx, view, shape, before, contour),
          labels: false,
          tracers: false,
          pan: false,
          motion: false,
          delta: false,
        },
        moving,
      );
    }
    function running(active) {
      cancelAnimationFrame(frame);
      frame = 0;
      panel.dataset.running = String(active);
      const caption = active ? t('멈춤', 'Pause') : t('재생', 'Play');
      const buttonPlay = button('play');
      buttonPlay.setAttribute('aria-label', caption);
      buttonPlay.title = caption;
      buttonPlay.innerHTML = S.WorldView.icon(active ? 'pause' : 'play', 14) + caption;
      if (active) {
        stamp = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function tick(time) {
      frame = 0;
      if (signal.aborted) return;
      if (document.hidden || !panel.isConnected) return running(false);
      if (time - stamp < 1000 / 30) {
        frame = requestAnimationFrame(tick);
        return;
      }
      cursor = Math.min(p.total, cursor + (speed * (time - stamp)) / 1000);
      stamp = time;
      draw(cursor < p.total);
      if (cursor < p.total) frame = requestAnimationFrame(tick);
      else running(false);
    }
    function change(next = sample, reset = false) {
      running(false);
      const old = reset || !p?.total ? 0 : cursor / p.total;
      sample = next;
      p = U.profile(sample, options);
      before = S.PathwayMesh.pose(sample.ml + sample.remaining, true);
      target = [
        ...before.center.map((n) => n / 1000),
        Math.max(86, before.size[1] * 1.49) / 1000,
        Math.max(112, before.size[0] * 1.31) / 1000,
      ];
      cursor = p.total * old;
      $('sample').value = sample.at;
      const units = { mean: fmt(p.mean) + ' mL/s', peak: p.peak + '%', gap: fmt(options.gap, 1) + ' s' };
      for (const k of Object.keys(options)) {
        $(k).value = options[k];
        $(k).setAttribute('aria-valuetext', units[k]);
        set(k + '-v', units[k]);
      }
      button('section').setAttribute('aria-pressed', section);
      button('tract').setAttribute('aria-pressed', !section);
      for (const node of panel.querySelectorAll('input, .hu-actions button')) node.disabled = !p.total;
      $('message').hidden = !!p.total;
      set(
        'message',
        t(
          '빈 검체에는 시간이나 농도를 부여하지 않습니다.',
          'No duration or concentration for an empty sample.',
        ),
      );
      set('duration', (p.gap ? clock(p.active) + ' + ' + fmt(p.gap, 1) + ' s · ' : '') + clock(p.total));
      set('v0', fmt(sample.ml + sample.remaining));
      set('m0', num(sample.mg + sample.residual));
      set('c0', fmt(sample.mgDl));
      set(
        'mix',
        sample.mgDl == null ? '—' : fmt(sample.mgDl) + ' mg/dL · ' + fmt(sample.weightVolumePct, 5) + '% w/v',
      );
      const excess = S.HomeDay.mealGroups(day, sample.at).some((g) => g.amount > 160 + 1e-9);
      set(
        'caption',
        (excess
          ? t('한 끼 탄수화물 160 g 초과 · 검증 범위 밖. ', 'Meal over 160 g carbs · out of range. ')
          : '') +
          (p.total > 60
            ? t('예시 시간이 방문 1분을 넘습니다. ', 'Illustration exceeds the one-minute visit. ')
            : '') +
          t(
            '완전히 섞였다고 가정해 속도를 바꿔도 최종 포도당량과 농도는 같습니다. 빈 곳은 —로 표시합니다. 실제 검사나 음식별 당 추적에는 쓸 수 없습니다.',
            'Complete mixing keeps final glucose mass and concentration fixed as speed changes. A dash means no fluid. This cannot diagnose or trace sugar to a food.',
          ),
      );
      chart();
      draw();
    }
    function seek(r, moving = false) {
      if (frame) running(false);
      cursor = Math.min(p.total, Math.max(0, r));
      draw(moving);
    }
    panel.addEventListener(
      'click',
      (e) => {
        const k = e.target.closest('button')?.dataset.uro;
        if (!k) return;
        if (k === 'play') {
          if (cursor >= p.total) seek(0);
          return running(!frame);
        }
        if (k === 'start' || k === 'end' || k === 'peak')
          return seek(k === 'start' ? 0 : k === 'end' ? p.total : p.pulses[0].top);
        if (k === 'speed') {
          speed = speed === 1 ? 4 : speed === 4 ? 0.25 : 1;
          button(k).textContent = speed + '×';
          button(k).setAttribute('aria-label', button(k).title + ' · ' + speed + '×');
          return;
        }
        if (k === 'csv')
          return save(
            new Blob([U.csv(p)], { type: 'text/csv;charset=utf-8' }),
            'simulated-void-' + sample.at + '.csv',
          );
        if (k === 'default') {
          Object.assign(options, U.initial);
          return change();
        }
        if (k === 'section' || k === 'tract') {
          section = k === 'section';
          button('section').setAttribute('aria-pressed', section);
          button('tract').setAttribute('aria-pressed', !section);
        }
        scene.action('reset');
        draw();
      },
      { signal },
    );
    panel.addEventListener(
      'input',
      (e) => {
        const id = e.target.id.slice(3);
        if (id === 'time') return seek((e.target.valueAsNumber * p.total) / 10000, true);
        if (Object.hasOwn(options, id)) {
          options[id] = e.target.valueAsNumber;
          change();
        }
      },
      { signal },
    );
    $('sample').addEventListener(
      'change',
      (e) =>
        change(
          rows.find((z) => z.at === Number(e.target.value)),
          true,
        ),
      { signal },
    );
    $('time').addEventListener('change', () => draw(), { signal });
    const plot = $('plot');
    function scrub(e) {
      const rect = plot.getBoundingClientRect();
      seek(((((e.clientX - rect.left) * 480) / rect.width - 8) * p.total) / 464, true);
    }
    plot.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 || !p.total || drag !== null) return;
        drag = e.pointerId;
        plot.setPointerCapture(drag);
        scrub(e);
      },
      { signal },
    );
    plot.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId === drag) scrub(e);
      },
      { signal },
    );
    plot.addEventListener(
      'lostpointercapture',
      (e) => {
        if (drag === e.pointerId) {
          drag = null;
          draw();
        }
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && frame) running(false);
      },
      { signal },
    );
    change();
    return {
      dispose() {
        abort.abort();
        cancelAnimationFrame(frame);
        scene.dispose();
      },
    };
  }
  S.HomeUroView = Object.freeze({ create, markup, label, trigger, outline });
})(globalThis);
