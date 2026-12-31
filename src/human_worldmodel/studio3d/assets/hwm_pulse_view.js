/* One simulated minute supplies the period and stroke. The two traces
 * are normalized separately. White is the computed propagation time,
 * not a Lagrangian particle or a measurement of arterial pressure. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const active = (st) =>
    st.studyMode === 'pulse' || st.studyMode === 'meal-flow' || S.PerfusionView.active(st);
  const sites = [
    [15, 5],
    [22, 8],
    [36, 38],
    [48, 54],
    [44, 50],
    [45, 51],
    [29, 29],
  ];
  const controls = [
    ['목', 'Neck'],
    ['손목', 'Wrist'],
    ['신장', 'Renal'],
    ['발목', 'Ankle'],
    ['다리', 'Leg'],
    ['골반', 'Pelvis'],
    ['복부', 'Gut'],
  ];
  // Every regional card leads to a representative artery. The leg
  // region has two probes. Keep the ankle if it was already selected.
  const regions = [0, 1, 3, 5, 5, 4, 2];
  const fraction = (x) => x - Math.floor(x);
  function curve(run, site) {
    const n = 192;
    const p = Array.from({ length: n + 1 }, (_, i) => run.at(site.id, site.u, i / n).delta);
    const lo = Math.min(...p),
      hi = Math.max(...p);
    const path = p
      .map(
        (x, i) =>
          (i ? 'L' : 'M') + ((300 * i) / n).toFixed(2) + ' ' + (31 - (28 * (x - lo)) / (hi - lo)).toFixed(2),
      )
      .join('');
    // Refine the graph cursor within the peak's bin on a periodic trace.
    const at = p.indexOf(hi),
      a = p[(at + n - 1) % n] - hi,
      b = p[(at + 1) % n] - hi;
    const shift = a + b === 0 ? 0 : (0.5 * (a - b)) / (a + b);
    return { path, peak: (fraction((at + shift) / n) * 60000) / run.hr, low: lo, high: hi };
  }
  const top = (h) => (h < 160 ? 18 : h < 320 ? 34 : 47);
  const centerY = (h, dock) => (h - dock + top(h)) / 2;
  function initial() {
    return { ...S.Body.initialView(), yaw: -0.08 };
  }
  function camera(v, w, h, dock, focus, span = w, extentX = 0.38, extentY = 0.32) {
    const available = Math.max(20, h - top(h) - dock - 3);
    const scale =
      v.zoom *
      (focus ? Math.min(span / extentX, available / extentY) : Math.min(span / 0.74, available / 1.79));
    const cam = { ...v, x: 0, y: 0, zoom: scale / Math.min(w / 0.795, h / 1.825) };
    const [x, y] = S.Body.frame(cam, w, h).project(focus ?? [0, 0.857, 0]);
    cam.x = v.x + (span / 2 - x) / scale;
    cam.y = v.y + (y - centerY(h, dock)) / scale;
    return cam;
  }
  // A tap on a mapped vessel reveals its own route. The two sides have
  // distinct geometry and need not have identical arrival times.
  function markup(t) {
    const title = t('대동맥에서 동맥 말단까지 한 박자', 'One beat through the systemic arteries');
    return `<section id="w-pulse" aria-label="${title}" hidden>
     <svg id="wpl-lines" aria-hidden="true">${[0, 1].map((k) => `<g class="wpl-${k}"><path/><circle r="3.3"/><circle r="7.5"/></g>`).join('')}</svg>
     <button type="button" data-w="pulse-heart" id="wpl-root" class="wpl-card wpl-0" title="${t('같은 박자의 심장 단면', 'Heart section at this instant')}">
       <span>${t('대동맥', 'Aorta')}</span>
       <span><b id="wpl-output"></b> L/min</span><small id="wpl-rate"></small>
       <small>${icon('pulse', 13)}${t('심장 단면', 'Heart')}</small>
     </button>
     <button type="button" data-w="pulse-focus" id="wpl-probe" class="wpl-card wpl-1">
       <span id="wpl-name"></span>
       <span><b id="wpl-arrival"></b> ms</span>
       <small id="wpl-flow"></small><small id="wpl-aim"></small>
     </button>
     <div id="wpl-dock">
      <div class="wpl-row">
       <button id="wpl-side" data-w="pulse-side" type="button"></button>
       ${controls.map(([ko, en], i) => btn('pulse-site-' + i, t(ko, en))).join('')}
      </div>
      <div id="wpl-guide"><button id="wpl-map" data-w="pulse-open-map" type="button">${t('혈류 분배', 'Regions')}</button><button id="wpl-tip" type="button" data-w="pulse-peak"></button><span id="wpl-time"></span></div>
      <button type="button" id="wpl-part" data-w="pulse-clear" hidden></button>
      <div id="wpl-strip">
       <svg viewBox="0 0 300 34" preserveAspectRatio="none" aria-hidden="true">
          <path id="wpl-launch"/><path id="wpl-local"/><circle id="wpl-top" r="2.7" cy="3"/><path id="wpl-point" d="M0 0V34"/>
          <path id="wpl-now" d="M0 0V34"/>
       </svg>
       <input type="range" id="wpl-phase" min="0" max="1000" value="0" step="1" aria-label="${title}">
      </div>
      <div class="wpl-row wpl-actions">
        <button data-w="pulse-play" id="wpl-play" type="button"></button>
        ${btn('pulse-slow', t('8배 느리게', 'Eighth speed'), '⅛×')}
        ${btn('pulse-zero', t('박출 시작', 'Ejection onset'), t('시작', 'Start'))}
        ${btn('pulse-arrive', t('흰색 표시 · 이론 전파 시간으로 이동', 'White marker · go to theoretical arrival'), t('도달', 'Arrival'))}
        ${btn('pulse-settings', t('맥파 속도와 혈관 보기', 'Wave speed and vessels'), icon('sliders', 14) + '<span id="wpl-scale"></span>', '', 'aria-controls="wpl-settings"')}
      </div>
      <div id="wpl-settings" hidden>
       <label for="wpl-speed">${t('전파 속도', 'Wave speed')}</label>
       <input type="range" id="wpl-speed" min="75" max="125" step="1" value="100">
       <output for="wpl-speed" id="wpl-factor"></output>
       ${btn('pulse-default', t('기준 속도로 복원', 'Reference speed'), '1×')}
       <div class="wpl-row">
         ${btn('pulse-branches', t('주변 혈관', 'Other vessels'))}
         ${btn('pulse-boost', t('굵기 강조', 'Thicken'))}
       </div>
      </div>
     </div>
   </section>`;
  }
  function create(host, st, actions) {
    const { t, ko } = st.l,
      root = host.querySelector('#w-pulse');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const button = (k) => root.querySelector('[data-w="pulse-' + k + '"]');
    const press = (k, v) => button(k).setAttribute('aria-pressed', String(!!v));
    let index = 1,
      right = false,
      emphasis = true,
      branches = false,
      speed = 100,
      focus = false,
      settings = false;
    let state = null,
      run = null,
      site,
      dock = 0,
      inset = 0,
      side = 0,
      signature = '',
      peak;
    const sample = () => S.ChestView.read(st.result.current, st.minute, st.breath, st.beat);
    function clear() {
      st.part = null;
      st.focus = -1;
    }
    function fit() {
      st.view = initial();
      st.pan = false;
      clear();
    }
    const distribution = S.PerfusionView.create(host, st, fit);
    const regional = () => S.PerfusionView.active(st);
    const meal = S.MealFlowView.create(host, st, fit, actions);
    const feeding = () => S.MealFlowView.active(st);
    function route(value) {
      if (value === 'food') return value;
      if (value === 'map' && st.studyMode === 'pulse') return 'map' + regions[index];
      if (value !== 'current') return value.startsWith('map') ? value : Number(value);
      if (regional() && regions[index] !== distribution.selected())
        return sites[distribution.selected() === 5 ? 4 : regions.indexOf(distribution.selected())][
          Number(right)
        ];
      return sites[index][Number(right)];
    }
    function open(id) {
      st.studyMode = 'pulse';
      st.slowPulse ??= true;
      st.labels = true;
      st.tall = false;
      focus = settings = false;
      if (id === 'food') return meal.open();
      if (typeof id === 'string' && id.startsWith('map')) {
        distribution.open(id.length === 4 ? Number(id[3]) : undefined);
        return;
      }
      index = sites.findIndex((pair) => pair.includes(id));
      if (index < 0) throw RangeError('Unknown pulse site');
      if (sites[index][0] !== sites[index][1]) right = sites[index][1] === id;
      fit();
    }
    function point(phase) {
      actions.play(false);
      st.motion = false;
      const v = S.HeartView.seek(sample(), st.beat, phase);
      st.breath = v.breath;
      st.beat = phase;
    }
    function slider(el) {
      if (!active(st)) return false;
      if (el.id === 'wpl-phase') point(el.valueAsNumber / 1000);
      else if (el.id === 'wpl-speed') {
        point(st.beat);
        speed = el.valueAsNumber;
      } else return false;
      return true;
    }
    function command(k) {
      if (!active(st)) return false;
      if (feeding()) return meal.command(k);
      if (regional()) return distribution.command(k);
      if (k === 'pulse-slow') st.slowPulse = !st.slowPulse;
      else if (k === 'pulse-play') st.motion = !st.motion;
      else if (k === 'pulse-arrive') point(Math.min(1, (run.hr * state.arrival) / 60000));
      else if (k === 'pulse-peak') point((run.hr * peak) / 60000);
      else if (k === 'pulse-zero') point(0);
      else if (k === 'pulse-focus') {
        focus = !focus;
        fit();
      } else if (k === 'pulse-boost') emphasis = !emphasis;
      else if (k === 'pulse-branches') branches = !branches;
      else if (k === 'pulse-clear') clear();
      else if (k === 'pulse-default') speed = 100;
      else if (k === 'pulse-settings') settings = !settings;
      else if (k === 'pulse-side' || /^pulse-site-[0-6]$/.test(k)) {
        if (k === 'pulse-side') right = !right;
        else index = Number(k.at(-1));
        clear();
        if (focus) fit();
      } else return false;
      return true;
    }
    function header(q, id) {
      site = S.PulseMesh.mesh().locations.get(id);
      ui.name.textContent = ko ? site.ko : site.en;
      const left = curve(run, S.PulseMesh.mesh().locations.get(1)),
        rightCurve = curve(run, site);
      ui.launch.setAttribute('d', left.path);
      ui.local.setAttribute('d', rightCurve.path);
      peak = rightCurve.peak;
      ui.top.setAttribute('cx', ((peak * q.hr) / 200).toFixed(2));
      const ms = run.at(id, site.u, 0).ms;
      ui.arrival.textContent = Math.round(ms);
      ui.point.setAttribute('transform', 'translate(' + ((ms * q.hr) / 200).toFixed(2) + ' 0)');
      ui.output.textContent = q.output.toFixed(1);
      ui.rate.textContent = Math.round(q.hr) + ' bpm';
      ui.probe.title = t('이론 전파 시간 · 순간 유량', 'Theoretical travel time · instantaneous flow');
      ui.aim.innerHTML = icon('targets', 13) + (focus ? t('전신 보기', 'Full body') : t('확대', 'Focus'));
      const paired = sites[index][0] !== sites[index][1];
      const side = paired ? (right ? t('오른쪽', 'Right') : t('왼쪽', 'Left')) : t('단일', 'Single');
      ui.side.disabled = !paired;
      ui.side.title = paired ? t('좌우 바꾸기', 'Switch sides') : t('단일 복강동맥', 'Single celiac artery');
      ui.side.setAttribute('aria-label', side + ' · ' + ui.side.title);
      ui.side.innerHTML =
        (paired ? icon('swap', 12) : '') +
        '<span>' +
        side +
        '</span><small>' +
        (paired ? (right ? t('우', 'R') : t('좌', 'L')) : '—') +
        '</small>';
      ui.settings.hidden = !settings;
      ui.guide.hidden = !!st.part;
      ui.part.hidden = !st.part;
      if (st.part) {
        ui.part.textContent = (ko ? st.part.ko : st.part.name) + ' · ' + st.part.key + '   ×';
        ui.part.title = t('선택 해제', 'Clear selection');
      }
      ui.speed.value = speed;
      ui.factor.textContent = (speed / 100).toFixed(2) + '×';
      ui.speed.setAttribute('aria-valuetext', ui.factor.textContent);
      ui.scale.textContent = speed === 100 ? '' : ui.factor.textContent;
      button('settings').setAttribute(
        'aria-label',
        t('전파 속도와 혈관 보기 · ', 'Wave speed and vessels · ') + ui.factor.textContent,
      );
      ui.play.innerHTML =
        icon(st.motion ? 'pause' : 'play', 13) + (st.motion ? t('정지', 'Pause') : t('재생', 'Play'));
      ui.map.dataset.fixed = String(!distribution.enabled());
      ui.map.dataset.high = String(q.output > S.PerfusionData.maxOutput);
      ui.map.textContent =
        q.output > S.PerfusionData.maxOutput
          ? t('범위 초과', 'High flow')
          : distribution.enabled()
            ? t('혈류 분배', 'Regions')
            : t('저항 고정', 'Fixed');
      ui.map.title = t('같은 시각의 부위별 평균 혈류량 보기', 'Open regional mean flows at this instant');
      ui.map.setAttribute('aria-label', ui.map.textContent + ' · ' + ui.map.title);
      ui.strip.title = t(
        '분홍색은 대동맥, 청록색은 선택한 동맥입니다. 두 파형의 세로축을 각각 맞췄습니다.',
        'Pink aorta and teal probe, each scaled to its own pressure range',
      );
      ui.tip.textContent = t('정점 ', 'Peak ') + Math.round(peak) + ' ms';
      ui.tip.title = t(
        '청록색 점 · 선택한 혈관의 상대 압력이 가장 높은 순간으로 이동',
        'Teal dot · go to maximum pressure in the selected artery',
      );
      ui.phase.setAttribute('aria-description', ui.strip.title);
      ui.phase.title =
        ui.strip.title +
        ' · ' +
        t(
          '흰색 점선은 이론 도달, 실선은 현재 시점',
          'Dashed line for theoretical arrival, white cursor for current time',
        );
      press('play', st.motion);
      press('slow', st.slowPulse);
      press('branches', branches);
      press('boost', emphasis);
      press('focus', focus);
      press('settings', settings);
      button('settings').setAttribute('aria-expanded', String(settings));
      for (let i = 0; i < sites.length; i++) press('site-' + i, i === index);
      ui.root.hidden = ui.probe.hidden = !st.labels;
    }
    function tick() {
      if (!feeding()) meal.hide();
      if (!regional()) distribution.hide();
      if (!active(st)) {
        state = null;
        root.hidden = true;
        return;
      }
      root.hidden = regional() || feeding();
      if (feeding()) {
        const v = meal.tick(sample(), speed / 100);
        state = v.state;
        run = v.run;
        dock = v.dock;
        side = inset = v.side;
        signature = '';
        return;
      }
      const q = sample(),
        id = sites[index][Number(right)];
      const current = S.Perfusion.calculate(
        st.result.current,
        st.minute,
        speed / 100,
        distribution.enabled(),
      );
      run = current.run;
      const d = current.drive;
      if (regional()) {
        const map = distribution.tick(q, run, d);
        state = map.state;
        dock = map.dock;
        side = inset = map.side;
        signature = '';
        return;
      }
      const stamp = [
        id,
        q.hr,
        q.stroke,
        d.legShare,
        d.restFraction,
        d.enabled,
        speed,
        focus,
        emphasis,
        branches,
        settings,
        st.motion,
        st.labels,
        st.slowPulse,
        st.part?.id,
      ].join('/');
      if (stamp !== signature) {
        signature = stamp;
        header(q, id);
      }
      const m = run.at(id, site.u, st.beat);
      const elapsed = (60000 * st.beat) / q.hr;
      ui.flow.textContent = m.flow.toFixed(1) + ' mL/s';
      ui.time.textContent = Math.round(elapsed) + ' / ' + Math.round(60000 / q.hr) + ' ms';
      ui.now.setAttribute('transform', 'translate(' + (300 * st.beat).toFixed(2) + ' 0)');
      ui.phase.value = String(Math.round(st.beat * 1000));
      ui.phase.setAttribute(
        'aria-valuetext',
        ui.time.textContent +
          ' · ' +
          ui.name.textContent +
          ' ' +
          ui.flow.textContent +
          ' · ' +
          ui.tip.textContent,
      );
      press('peak', Math.abs(elapsed - peak) < 0.01);
      press('zero', fraction(st.beat) === 0);
      press('arrive', Math.abs(elapsed - m.ms) < 0.01);
      state = {
        minute: q.minute,
        phase: st.beat,
        breath: q.phase,
        elapsed,
        hr: q.hr,
        stroke: q.stroke,
        output: q.output,
        arrival: m.ms,
        flow: m.flow,
        mean: m.mean,
        regional: d.enabled,
        legShare: S.Perfusion.distribution(run)[5].share,
        pressureChange: m.delta,
        peak,
        id,
        key: site.key,
        scale: speed / 100,
        slow: st.slowPulse,
        playing: st.motion,
        emphasis,
        branches,
        focus,
        part: st.part?.key ?? null,
      };
      // In landscape reserve space beside the controls for the whole body.
      const wide = getComputedStyle(ui.dock).getPropertyValue('--alongside').trim() === '1';
      dock = wide ? 0 : ui.dock.offsetHeight;
      side = wide ? ui.dock.offsetWidth + 5 : 0;
      inset = side + (wide && st.labels ? ui.probe.offsetWidth + 4 : 0);
    }
    function annotate(f) {
      if (!state) return;
      if (feeding()) return meal.annotate(f, dock, side);
      if (regional()) return distribution.annotate(f, dock, side);
      const { project, width: w, height: h } = f,
        topY = top(h),
        usable = h - dock - topY;
      const points = [project(S.PulseMesh.mesh().locations.get(1).point), project(site.point)];
      const probeLeft = focus ? right : points[1][0] < w / 2;
      const cards = [ui.root, ui.probe];
      for (let i = 0; i < 2; i++) {
        const card = cards[i],
          line = ui.lines.children[i],
          p = points[i];
        const left = !side && (i ? probeLeft : !probeLeft);
        const x = left ? card.offsetWidth : w - side - card.offsetWidth;
        const y = topY + usable * (side ? (i ? 0.75 : 0.25) : i ? 0.55 : 0.28);
        card.style.left = left ? '0' : 'auto';
        card.style.right = left ? 'auto' : side + 'px';
        card.style.top = y + 'px';
        const hidden =
          !st.labels ||
          usable < 64 ||
          p[0] < 2 ||
          p[0] >= w - side - 2 ||
          p[1] < topY - 10 ||
          p[1] > h - dock;
        line.style.display = hidden ? 'none' : '';
        if (!hidden) {
          const [a, b] = p;
          line.firstElementChild.setAttribute(
            'd',
            'M' + x + ' ' + y + ' H' + (x + 0.35 * (a - x)) + ' L' + a + ' ' + b,
          );
          for (let j = 1; j < 3; j++) {
            line.children[j].setAttribute('cx', a);
            line.children[j].setAttribute('cy', b);
          }
          const lag = Math.abs(state.elapsed - state.arrival * i);
          line.lastElementChild.setAttribute('opacity', String(Math.max(0.18, 1 - lag / 40)));
        }
      }
    }
    return {
      open,
      command,
      tick,
      slider,
      annotate,
      fit,
      route,
      options: () =>
        !state
          ? null
          : feeding()
            ? { run, emphasis: true, branches: false, hot: meal.site(), tissues: meal.volume() }
            : { run, emphasis, branches, tissues: regional() ? distribution.volume() : null },
      rate: () => (feeding() ? state?.hr : undefined),
      centerX: (w) => (w - inset) / 2,
      centerY: (h) => centerY(h, dock),
      camera: (w, h) => {
        const [target, sx, sy] = feeding()
          ? meal.target()
          : regional()
            ? (distribution.target() ?? [])
            : [focus ? site.point : null];
        return camera(st.view, w, h, dock, target, w - inset, sx, sy);
      },
      info: () => (state ? { ...state } : null),
    };
  }
  S.PulseView = Object.freeze({ active, create, markup, initial, camera, curve });
})(globalThis.HWMStudio);
