/* An inspection surface on a proposed future. Deliberately holds no
 * reference to the walking controller, diary setters or playback clock. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    J = S.HomeJourney,
    V = S.WorldView,
    B = S.HomeView;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const layers = [
    ['map', 'cube', '동선', 'Route'],
    ['actor', 'profile', '인물', 'Actor'],
    ['1', 'pulse', '심폐', 'Chest'],
    ['3', 'meal', '소화', 'Gut'],
    ['4', 'water', '비뇨', 'Urinary'],
    ['5', 'group', '골격', 'Bones'],
  ];
  const stats = [
    ['hr', '심박수', 'Pulse', 'bpm', 0],
    ['glucose', '혈당', 'Glucose', 'mg/dL', 1],
    ['gut', '위장 탄수화물', 'Gut carbs', 'g', 1],
    ['bladder', '방광', 'Bladder', 'mL', 1],
  ];
  function markup(track, t, flat, intake) {
    const btn = (key, caption, html = '', extra = '') => B.btn('journey-' + key, caption, html, '', extra);
    const icon = V.icon;
    const preset = (step, i) => {
      const { reason, job } = step,
        title = J.title(step, t);
      return btn(
        'stop-' + i,
        i + 1 + ' · ' + title,
        `<i>${i + 1}</i>${icon(reason === 'tidy' ? 'dishes' : B.iconAt[job.id] || 'clock', 15)}<span>${title}</span>`,
        `data-job="${reason}" aria-pressed="false"`,
      );
    };
    return `<div id="hm-journey" class="hm-schedule" role="region" aria-label="${t('계획 미리 보기', 'Plan preview')}">
 <canvas id="hm-journey-path" aria-hidden="true"></canvas>
 <div id="hm-journey-head">
  <div class="hm-j-switch hm-glass">
    ${btn('back', t('계획으로 돌아가기', 'Back to plan'), icon('left', 17) + `<span>${t('계획', 'Plan')}</span>`)}
    <span id="hm-journey-badge">${t('가상 예측', 'Forecast')}</span>
    <b id="hm-journey-time"></b>
  </div>
  <div id="hm-journey-layers" class="hm-glass" role="group" aria-label="${t('시점과 레이어', 'Camera and layers')}" ${flat ? 'hidden' : ''}>
   ${layers.map(([k, g, ko, en]) => btn('layer-' + k, t(ko, en), icon(g, 16) + `<span>${t(ko, en)}</span>`, `aria-pressed="${k === 'map'}"`)).join('')}
  </div>
  <div class="hm-j-tools hm-glass">
   ${btn('reset', t('처음으로', 'Rewind'), icon('reset', 17))}
   ${track.day.at > track.start.at ? btn('air-open', t('공기 지도', 'Air map'), icon('wind', 17) + '<span>' + t('공기', 'Air') + '</span>', 'aria-expanded="false" aria-controls="hm-journey-air"') : ''}
   ${intake.length ? btn('food-open', t('섭취량 추적', 'Trace food'), icon('meal', 17) + '<span>' + t('섭취', 'Food') + '</span>', 'aria-expanded="false" aria-controls="hm-journey-food"') : ''}
   ${track.day.at > track.start.at ? btn('trace-open', t('요당 추적', 'Trace urine glucose'), icon('water', 17) + '<span>' + t('요당', 'Urine') + '</span>', 'aria-expanded="false" aria-controls="hm-journey-trace"') : ''}
   ${btn('branch', t('이 시각부터 다른 행동 비교', 'Compare a new plan from here'), icon('swap', 17) + '<span>' + t('여기서 바꾸기', 'What if?') + '</span>', 'aria-expanded="false"')}
   ${btn('csv', t('가상 계획 CSV', 'Forecast CSV'), icon('folder', 16) + '<span>CSV</span>')}
  </div>
 </div>
 <div id="hm-journey-measures" class="hm-glass">${stats
   .map(
     ([k, ko, en, u]) => `<div data-key="${k}">
    <span>${t(ko, en)}<i aria-hidden="true"> ↗</i></span><b></b><small>${u}</small>
    <button type="button"></button>
    <svg viewBox="0 0 92 28" aria-hidden="true"><path></path><path></path><circle r="2.6"></circle></svg>
 </div>`,
   )
   .join('')}</div>
 ${
   track.day.at > track.start.at
     ? `<aside id="hm-journey-trace" hidden aria-label="${t('계획의 소변과 포도당', 'Urine and glucose in the plan')}">
   <div id="hm-journey-sample" role="group" aria-label="${t('포도당 농도와 양', 'Glucose concentration and mass')}">
     <div><span id="hm-journey-sample-title"></span><strong id="hm-journey-sample-ml"></strong></div>
     <div class="hm-j-glucose"><b id="hm-journey-sample-value" title="${t('질량·부피 백분율은 100 mL에 든 포도당의 g 수입니다.', 'Weight/volume percent is grams of glucose per 100 mL.')}"></b><span id="hm-journey-mass"></span></div>
     <div id="hm-journey-until"></div>
     <div id="hm-journey-drain" hidden>
      <label for="hm-journey-flow">${t('배뇨 시간', 'Flow time')}<span id="hm-journey-flow-stamp"></span></label>
      <div class="hm-j-wave">
       <svg viewBox="0 0 300 32" preserveAspectRatio="none" aria-hidden="true"><path></path><path></path><line y1="0" y2="32"></line></svg>
       <input id="hm-journey-flow" type="range" min="0" max="1000" step="1" value="0" aria-label="${t('배뇨 시간 이동', 'Scrub the void')}">
      </div>
     </div>
     <div class="hm-j-samples">
     <div id="hm-journey-visits" role="group" aria-label="${t('검체 시각', 'Collection times')}"></div>
     ${btn('trace-flow-csv', t('이 배뇨의 시간별 유량 CSV', 'Export the selected flow curve'), t('유량 CSV', 'Flow CSV'), 'hidden')}
     </div>
   </div>
   ${S.HomeTrace.markup(t, btn, 'journey')}
   <small>${t('모의 수치 · 표시한 포도당의 음식별 출처는 알 수 없습니다.', 'Simulated. Glucose cannot be traced to a particular food.')}</small>
 </aside>`
     : ''
 }
 ${intake.length ? S.HomeIntakeView.markup(t, btn, flat) : ''}
 ${track.day.at > track.start.at ? S.HomeAirViewMap.markup(t, btn, flat) : ''}
 <div id="hm-journey-bottom">
   <div id="hm-journey-context"><span class="hm-glass" id="hm-journey-readout"></span></div>
   <div id="hm-journey-controller" class="hm-glass">
    <div class="hm-j-heading">
     <strong id="hm-journey-caption"></strong><span id="hm-journey-distance"></span>
    </div>
    <div class="hm-j-playhead">
     ${btn('play', t('계획 재생', 'Play route'), icon('play', 18))}
     ${btn('earlier', t('1분 전', 'Previous minute'), '−1')}
     <div>
      <div id="hm-journey-track" aria-hidden="true">${track.stops.map((s) => `<i data-job="${s.step.reason}" style="width:${(100 * (s.finish - s.begin)) / track.seconds}%"></i>`).join('')}</div>
      <input id="hm-journey-seek" type="range" min="0" max="${track.seconds}" step="any" value="0" aria-label="${t('계획 시간 이동', 'Seek through plan')}">
     </div>
     ${btn('later', t('1분 후', 'Next minute'), '+1')}
     ${btn('speed', t('재생 속도', 'Playback speed'), '1×')}
    </div>
    <div id="hm-journey-stops" role="group" aria-label="${t('행동 선택', 'Choose an action')}">${track.stops.map((s, i) => preset(s.step, i)).join('')}</div>
   </div>
 </div>
 </div>`;
  }
  function graphs(box, track, l, seek) {
    const from = track.start.at,
      to = track.day.at;
    const series = stats.map(([key, ko, en, u, digits]) => {
      const el = box.querySelector('[data-key="' + key + '"]');
      const values = Array.from({ length: to - from + 1 }, (_, i) =>
        S.HomeDay.value(track.day, key, from + i),
      );
      const hi = Math.max(...values),
        lo = Math.min(...values);
      const jump = el.querySelector('button');
      const peak = from + values.indexOf(hi);
      const when = l.at(track.start.start, peak);
      const title =
        l.t(ko, en) +
        ' · ' +
        l.t('최고점으로 이동', 'Jump to peak') +
        ' · ' +
        Number(hi.toFixed(digits)) +
        ' ' +
        u +
        ' · ' +
        when;
      jump.title = title;
      jump.setAttribute('aria-label', title);
      jump.addEventListener('click', () => seek(J.seek(track, peak)));
      const y = (v) => (hi === lo ? 14 : clamp(24 - (20 * (v - lo)) / (hi - lo), 3, 25));
      const point = (i, v) => [(3 + (86 * i) / Math.max(1, to - from)).toFixed(2), y(v).toFixed(2)];
      const points = values.map((v, i) => point(i, v).join(','));
      const [ahead, past] = el.querySelectorAll('path');
      ahead.setAttribute('d', 'M' + points.join('L'));
      const dot = el.querySelector('circle'),
        number = el.querySelector('b');
      return (d, at) => {
        const v = key === 'bladder' && d.drain ? d.drain.left : S.HomeDay.value(d, key, at);
        const i = at - from,
          [x, h] = point(i, v);
        past.setAttribute('d', 'M' + [...points.slice(0, i), x + ',' + h].join('L'));
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', h);
        number.textContent = String(Number(v.toFixed(digits)));
      };
    });
    let lastData = null,
      lastDrain,
      last = -1;
    return (s) => {
      if (lastData === s.data && last === s.at && lastDrain === s.shown.drain?.left) return;
      lastDrain = s.shown.drain?.left;
      for (const draw of series) draw(s.shown, s.at);
      last = s.at;
      lastData = s.data;
    };
  }

  function routeTrace({ track, el, button, clock, panel, t, flat, seek, layer, pause, save }) {
    const route = S.HomeTrace.journey(track);
    if (!route) return null;
    const { result, visits } = route;
    const stamp = (_, at) => clock(at);
    const trace = S.HomeTrace.create({
      el,
      btn: button,
      t,
      flat,
      stamp,
      form: panel,
      prefix: 'journey',
      initial: false,
    });
    const pane = el('trace');
    const output = el('sample');
    const scale = el('flow');
    let active = -1,
      sampled = null,
      lastFrame;
    // Each collection has its own volume, concentration and clock.
    // Keep samples reachable even when an earlier void emptied the mark.
    const picker = el('visits');
    picker.hidden = !visits.length;
    picker.innerHTML = visits
      .map((a, i) =>
        S.HomeView.btn(
          'journey-visit-' + i,
          t('배뇨 ', 'Void ') + (i + 1) + ' · ' + clock(a.at),
          '<span>' + clock(a.at) + '</span>',
          '',
          'aria-pressed="false"',
        ),
      )
      .join('');
    scale.addEventListener('input', () => {
      if (sampled) seek(route.position(sampled.at, scale.valueAsNumber / 1000));
    });
    const wave = el('drain').querySelector('svg');
    const line = wave.querySelector('line');
    let previousProfile;
    function flowChart(profile, view) {
      if (profile !== previousProfile) {
        const samples = S.HomeUroflow.trace(profile);
        const peak = Math.max(0.01, ...samples.map((d) => d.rate));
        const path = samples
          .map(
            ({ t, rate }, i) =>
              (i ? 'L' : 'M') +
              ((300 * t) / profile.total).toFixed(2) +
              ' ' +
              (31 - (29 * rate) / peak).toFixed(2),
          )
          .join('');
        const [area, stroke] = wave.querySelectorAll('path');
        area.setAttribute('d', path + 'V32H0Z');
        stroke.setAttribute('d', path);
        previousProfile = profile;
      }
      const x = String((300 * view.t) / profile.total);
      line.setAttribute('x1', x);
      line.setAttribute('x2', x);
    }
    function close(focus = false) {
      trace.toggle(false);
      lastFrame = null;
      pane.hidden = true;
      if (focus) button('trace-open').focus({ preventScroll: true });
    }
    function open(answer = false) {
      trace.toggle(true);
      pane.scrollTop = 0;
      pane.hidden = false;
      const at = trace.set(result);
      if (!flat) layer('4');
      const visit = Number.isInteger(answer)
        ? visits.find((entry) => entry.at === answer)
        : answer && visits[0];
      seek(visit ? route.position(visit.at, 1) : route.position(at));
      (visit ? scale : button('trace-origin')).focus({ preventScroll: true });
    }
    function click(key, frame) {
      if (key === 'trace-open') {
        if (trace.open) {
          close(true);
          seek(frame.seconds);
        } else open();
        return;
      }
      if (!trace.open) return;
      if (key === 'trace-close') {
        close(true);
        seek(frame.seconds);
        return;
      }
      if (key.startsWith('visit-')) {
        const v = visits[Number(key.slice(6))];
        if (v) seek(route.position(v.at, 1));
        return;
      }
      const id = key.slice(6);
      pause();
      if (id === 'flow-csv') {
        if (sampled) save(S.HomeUroflow.csv(sampled.cfg.bath), 'home-flow-' + sampled.at + '.csv');
        return;
      }
      lastFrame = null;
      trace.command(
        id,
        frame.at,
        (at) => {
          // A new mark, a lens change or a tap on a travelling minute
          // must preserve the exact same point in a partial drain.
          if (['lens', 'mark'].includes(id) || id.startsWith('cell-')) return seek(frame.seconds);
          seek(route.position(at, id === 'sample' ? 1 : id === 'arrival' ? 0 : null));
        },
        save,
        [result],
      );
    }
    function draw(frame) {
      if (!trace.open) return;
      const { at } = frame;
      const drain = route.drain(frame);
      // Walking, chewing and pedalling have many camera frames for one
      // unchanged minute. Flow time is the continuously changing exception.
      if (lastFrame && lastFrame.at === at && lastFrame.drain === drain?.t) return;
      lastFrame = { at, drain: drain?.t };
      trace.draw(result, at, drain);
      const { q, sample } = trace.state;
      const index = visits.findIndex((a) => a.at === at);
      if (index !== active) {
        active = index;
        [...picker.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
      }
      sampled = visits[index] ?? null;
      const next = visits.find((a) => a.at === sample);
      const profile = sampled?.cfg.bath;
      const fluid = profile?.sample;
      const view = drain ?? (profile && S.HomeUroflow.frame(profile, profile.total));
      const concentration = fluid?.mgDl;
      const amount = view?.out;
      const fmt = (v, d) => (v == null ? '—' : v.toFixed(d));
      const label = el('sample-title');
      const value = el('sample-value');
      const volume = el('sample-ml');
      const mL = fmt(amount ?? q.mixture.ml, 1) + ' mL';
      const level = fluid ? (amount > 0 ? concentration : null) : q.mixture.mgDl;
      const mg = fluid ? view.glucose : q.mixture.mg;
      label.textContent = fluid
        ? t('누적 배출량 · 포도당', 'Voided so far · Glucose')
        : t('방광 잔량 · 포도당', 'In bladder · Glucose');
      el('mass').textContent = fmt(mg, 2) + ' mg';
      output.dataset.mg = mg;
      value.textContent = level == null ? '—' : fmt(level, 2) + ' mg/dL · ' + fmt(level / 1000, 5) + '% w/v';
      volume.textContent = mL;
      output.dataset.ml = amount ?? q.mixture.ml;
      output.dataset.mgDl = level ?? '';
      const enabled = !!(profile?.total > 0);
      el('drain').hidden = !enabled;
      button('trace-flow-csv').hidden = !enabled;
      if (enabled) {
        flowChart(profile, view);
        scale.value = Math.round((1000 * view.t) / profile.total);
        const label =
          fmt(view.t, 1) + ' / ' + fmt(profile.total, 1) + ' s · ' + view.rate.toFixed(1) + ' mL/s';
        el('flow-stamp').textContent = label;
        scale.setAttribute('aria-valuetext', label + ' · ' + mL);
      }
      el('until').hidden = !!fluid;
      if (!fluid)
        el('until').textContent = next
          ? t('도착 후 첫 배뇨 ', 'First void after arrival ') + clock(next.at)
          : t('도착 후 계획 안에 배뇨 없음', 'No void after arrival in this plan');
    }
    return {
      open,
      close,
      click,
      draw,
      apply: trace.apply,
      get visible() {
        return trace.open;
      },
    };
  }
  function create({ scope, track, l, flat, redraw, back, save, weather, choice, inspect = false }) {
    const { t } = l;
    const sheet = scope.querySelector('#hm-sheet');
    const scroll = sheet.scrollTop;
    const items = track.day.at > track.start.at ? S.HomeIntake.choices(track) : [];
    const portion = inspect?.food && S.HomeIntake.selection(items, track.start.at, inspect.food);
    sheet.insertAdjacentHTML('beforeend', markup(track, t, flat, items));
    const panel = sheet.lastElementChild;
    const el = (k) => panel.querySelector('#hm-journey-' + k);
    const button = (k) => panel.querySelector('[data-hm="journey-' + k + '"]');
    const slider = el('seek'),
      canvas = el('path'),
      play = button('play');
    const chart = graphs(el('measures'), track, l, seek),
      ledgers = new WeakMap();
    let mode = 'map',
      time = 0,
      playing = false,
      previous = null,
      speed = 1;
    let pins = [],
      box = null,
      orbit = { azimuth: 0, tilt: 0, zoom: 1 };
    let cursor = J.sceneAt(track, 0),
      drag = null,
      active = -1;
    let branch = null,
      visibleTrack = track;
    scope.dataset.journey = mode;
    sheet.scrollTop = 0;
    function say(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    const clock = (n) => l.at(track.start.start, n);
    const exportRows = (text, name) =>
      choice.save(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);
    const tracer = routeTrace({
      track,
      el,
      button,
      clock,
      panel,
      t,
      flat,
      seek,
      layer,
      pause,
      save: exportRows,
    });
    const intake = S.HomeIntakeView.create({
      track,
      items,
      el,
      panel,
      button,
      t,
      flat,
      seek,
      layer,
      clock,
      pause,
      redraw,
      save: exportRows,
      urine: (at) => tracer?.open(at),
    });
    const air = S.HomeAirViewMap.create({
      track,
      t,
      panel,
      el,
      button,
      clock,
      save: exportRows,
      redraw,
      seek,
      layer,
      flat,
      pause,
    });
    function pause() {
      playing = false;
      previous = null;
      play.innerHTML = V.icon('play', 18);
      play.title = t('계획 재생', 'Play route');
      play.setAttribute('aria-label', play.title);
      panel.dataset.playing = 'false';
    }
    function toggle() {
      air?.resetBreath();
      intake?.gastric.close();
      if (playing) pause();
      else {
        if (time >= track.seconds) time = 0;
        playing = true;
        previous = null;
        play.innerHTML = V.icon('pause', 18);
        play.title = t('일시 정지', 'Pause');
        play.setAttribute('aria-label', play.title);
        panel.dataset.playing = 'true';
      }
      redraw();
    }
    function seek(value) {
      air?.resetBreath();
      intake?.gastric.close();
      pause();
      time = clamp(value, 0, track.seconds);
      redraw();
    }
    function jump(index) {
      const s = track.stops[index];
      if (!s) return;
      const a = s.action;
      const f = s.step.reason === 'cook' ? 0.64 : s.step.reason === 'drink' ? 0.71 : 0.5;
      seek(s.arrive + f * a.duration);
    }
    function layer(k) {
      if (flat || !layers.some((row) => row[0] === k)) return;
      if (air?.visible && k !== 'map') air.close();
      if (tracer?.visible && k !== '4') tracer.close();
      if (intake?.visible && k !== '3') intake.close();
      button('layer-' + mode).setAttribute('aria-pressed', 'false');
      mode = k;
      scope.dataset.journey = mode;
      button('layer-' + mode).setAttribute('aria-pressed', 'true');
      orbit = { azimuth: 0, tilt: 0, zoom: ['3', '1'].includes(mode) ? 0.81 : 1 };
      pins = [];
      redraw();
    }
    function closeBranch() {
      branch?.dispose();
      branch = null;
      button('branch').setAttribute('aria-expanded', 'false');
      focusBranch();
      redraw();
    }
    function focusBranch() {
      button('branch').focus({ preventScroll: true });
    }
    function beginBranch() {
      air?.close();
      tracer?.close();
      intake?.close();
      pause();
      const frame = J.sceneAt(track, time);
      branch = S.HomeBranchView.create({
        panel,
        track,
        frame,
        l,
        weather,
        redraw,
        exit: closeBranch,
        ...choice,
      });
      button('branch').setAttribute('aria-expanded', 'true');
      redraw();
    }
    function click(key) {
      const kind = key.slice(8);
      if (kind === 'branch') return branch ? closeBranch() : beginBranch();
      if (kind === 'back') return branch ? branch.back() : back();
      if (branch) {
        if (kind === 'csv') return branch.csv();
        if (kind.startsWith('layer-')) return layer(kind.slice(6));
        if (kind.startsWith('branch-')) return branch.click(kind.slice(7));
        return;
      }
      if (kind.startsWith('air-')) {
        if (kind === 'air-open' && !air?.visible) {
          if (tracer?.visible) tracer.close();
          if (intake?.visible) intake.close();
        }
        return air?.click(kind.slice(4));
      }
      if (kind === 'food-open' || kind === 'trace-open') air?.close();
      if (kind.startsWith('food-')) {
        if (kind === 'food-open' && tracer?.visible) tracer.close();
        return intake?.click(kind);
      }
      if (kind === 'trace-open') intake?.close();
      if (kind.startsWith('trace-') || kind.startsWith('visit-')) return tracer?.click(kind, cursor);
      if (kind === 'reset') return seek(0);
      if (kind === 'csv') return save(track.day);
      if (kind === 'speed') {
        speed = speed === 1 ? 2 : speed === 2 ? 4 : speed === 4 ? 0.5 : 1;
        button('speed').textContent = speed + '×';
        return;
      }
      if (kind === 'play') return toggle();
      if (kind === 'earlier' || kind === 'later')
        return seek(J.seek(track, cursor.at + (kind === 'later' ? 1 : -1)));
      if (kind.startsWith('stop-')) return jump(Number(kind.slice(5)));
      if (kind === 'layer-map' && air?.visible) return air.close(true);
      if (kind.startsWith('layer-')) return layer(kind.slice(6));
    }
    function readout(frame) {
      const { clip, scene, seconds, metres, at } = frame;
      const { stop, kind, target, carrying } = clip;
      const { index, step } = stop;
      const inPlace = kind === 'action' || kind === 'look';
      const name = J.title(step, t);
      const caption =
        inPlace || step.job.id === 'walk'
          ? name
          : (carrying ? t('쟁반 들고 이동', 'Carry tray') : t('이동', 'Walk')) + ' · ' + B.place(target, t);
      // The model readings use the previous whole minute. Show the
      // fractional serving time as well so a half-eaten portion is legible.
      const within = scene.action?.plate
        ? Math.max(
            0,
            Math.min(59, Math.floor(60 * (scene.action.kept * frame.clock - (at - clip.at)) + 1e-6)),
          )
        : null;
      const now = clock(at) + (within === null ? '' : ':' + String(within).padStart(2, '0'));
      say(el('time'), now);
      say(el('caption'), index + 1 + ' / ' + track.stops.length + '  ' + caption);
      say(
        el('distance'),
        metres.toFixed(1) +
          ' m · ' +
          (at - track.start.at) +
          ' / ' +
          (track.day.at - track.start.at) +
          t('분', ' min'),
      );
      slider.value = seconds;
      const desc = now + ' · ' + caption;
      if (slider.getAttribute('aria-valuetext') !== desc) slider.setAttribute('aria-valuetext', desc);
      panel.style.setProperty('--head', (100 * seconds) / track.seconds + '%');
      button('earlier').disabled = at === track.start.at;
      button('later').disabled = at === track.day.at;
      chart(scene);
      Object.assign(panel.dataset, {
        at: String(at),
        stop: String(index),
        clip: kind,
        carrying: String(carrying),
      });
      if (active !== index) {
        active = index;
        for (const stop of track.stops)
          button('stop-' + stop.index).setAttribute('aria-pressed', String(stop.index === index));
        const b = button('stop-' + index),
          row = el('stops');
        if (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)
          row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
        if (b.offsetTop < row.scrollTop || b.offsetTop + b.offsetHeight > row.scrollTop + row.clientHeight)
          row.scrollTop = b.offsetTop - (row.clientHeight - b.offsetHeight) / 2;
      }
      const values = [];
      if (inPlace && step.reason === 'bike') values.push(step.job.input.amount + ' W');
      if (inPlace && step.reason === 'drink')
        values.push(Math.round(frame.clock * step.job.input.amount) + ' / ' + step.job.input.amount + ' mL');
      if (inPlace && scene.action?.plate) {
        const p = scene.action.plate;
        const food = S.HomeServing.weight(p, frame.clock);
        values.push(Math.round(food.grams) + ' / ' + Math.round(p.grams) + ' g');
        if (p.portions) {
          const dish = S.HomeKitchen.describe(scene.action);
          values.push(t('한입 ', 'Bite ') + (dish.state.i + 1) + ' / ' + p.portions);
          if (dish.thermal?.remaining)
            values.push(t('그릇 ', 'Bowl ') + dish.thermal.temp.toFixed(1) + ' °C');
        } else if (food.sugars !== null)
          values.push(t('당류 ', 'Sugars ') + Number(food.sugars.toFixed(1)) + ' g');
      }
      if (inPlace && step.reason === 'tidy')
        values.push(
          t('남은 설거지 ', 'Dishes left · ') + S.HomeDay.sinkLoad(clip.day, at).minutes + t('분', ' min'),
        );
      if (inPlace && step.reason === 'window')
        values.push(t('창문 ', 'Window ') + Math.round(scene.opening) + '%');
      if (inPlace && step.reason === 'watch')
        values.push(
          step.job.gate.metric === 'roomCO2'
            ? 'CO₂ ' + Math.round(S.HomeDay.value(scene.shown, 'roomCO2')) + ' ppm'
            : l.name(step.job.gate.metric) +
                ' ' +
                V.value(step.job.gate.metric, S.HomeDay.value(scene.shown, step.job.gate.metric)) +
                ' ' +
                V.unit(step.job.gate.metric),
        );
      if (scene.pot) values.push(t('냄비 ', 'Pot ') + scene.pot.temp.toFixed(1) + ' °C');
      if (scene.pot?.power) values.push(Math.round(scene.pot.power) + ' W');
      if (inPlace && step.temp !== undefined)
        values.push(t('첫술 ', 'First bite ') + step.temp.toFixed(1) + ' °C');
      if (scene.shown.drain) {
        const { out, glucose } = scene.shown.drain;
        values.push(
          t('배출 누계 ', 'Collected ') + out.toFixed(1) + ' mL',
          t('총량 약 ', 'Total ≈ ') + Math.round(scene.action.bath.sample.ml) + ' mL',
          t('포도당 ', 'Glucose ') + glucose.toFixed(2) + ' mg',
        );
      } else if (inPlace && step.reason === 'bladder') {
        const urine = clip.day.run.samples.at(-1);
        if (urine) values.push(t('소변 ', 'Urine ') + Math.round(urine.ml) + ' mL');
        if (urine?.mgDl != null)
          values.push(
            t('포도당 ', 'Glucose ') + urine.mgDl.toFixed(2) + ' mg/dL',
            urine.weightVolumePct.toFixed(5) + '% w/v',
          );
      }
      if (!values.length) values.push(B.placeName(scene.p, t), scene.temperature + '°C');
      say(el('readout'), values.join('  ·  '));
    }
    function viewport(w, h) {
      const base = panel.getBoundingClientRect();
      if (branch) {
        const head = el('head').getBoundingClientRect();
        const pane = branch.el.getBoundingClientRect();
        const side = getComputedStyle(branch.el).position === 'absolute';
        const y = clamp(head.bottom - base.top + 5, 0, 0.43 * h);
        const width = side ? Math.max(96, pane.left - base.left - 5) : w;
        const height = Math.max(72, (side ? h : pane.top - base.top) - y - 4);
        return { x: 0, y, width, height };
      }
      if (tracer?.visible || intake?.visible || air?.visible) {
        const pane = el(air?.visible ? 'air' : intake?.visible ? 'food' : 'trace').getBoundingClientRect();
        const head = el('head').getBoundingClientRect();
        const side = pane.width < 0.8 * w;
        const strip = el('measures').getBoundingClientRect();
        const y = Math.max(head.bottom, flat ? strip.bottom : 0) - base.top + 3;
        const end = el('bottom').getBoundingClientRect().top;
        const width = side ? pane.left - base.left - 4 : w;
        const height = (side ? end : pane.top) - base.top - y - 4;
        return { x: 0, y, width: Math.max(90, width), height: Math.max(65, height) };
      }
      const side = getComputedStyle(el('measures')).position === 'absolute';
      const top = el(side ? 'head' : 'measures').getBoundingClientRect().bottom - base.top;
      const bottom = base.bottom - el('bottom').getBoundingClientRect().top;
      const y = clamp(top + 1, 0, 0.38 * h);
      const height = Math.max(h - y - bottom - 2, h * 0.32);
      return { x: 0, y, width: w, height };
    }
    function frame(w, h) {
      const now = performance.now();
      if (playing && previous !== null) {
        time = Math.min(track.seconds, time + Math.min(0.22, (now - previous) / 1000) * speed);
        if (time >= track.seconds) pause();
      }
      previous = now;
      const view = branch?.view;
      visibleTrack = view?.track ?? track;
      cursor = view?.frame ?? J.sceneAt(track, time);
      const { scene: s } = cursor;
      Object.assign(s, view?.weather ?? weather);
      say(el('badge'), view ? view.title + ' · ' + t('가상 예측', 'Forecast') : t('가상 예측', 'Forecast'));
      if (view) {
        say(el('time'), clock(cursor.at));
        panel.dataset.at = cursor.at;
        panel.dataset.stop = cursor.clip.stop.index;
        panel.dataset.clip = cursor.clip.kind;
        panel.dataset.carrying = cursor.clip.carrying;
      } else readout(cursor);
      tracer?.draw(cursor);
      intake?.draw(cursor);
      air?.draw(cursor);
      box = viewport(w, h);
      if (air?.face) {
        s.plan = false;
        s.follow = true;
        s.portrait = {
          ...orbit,
          air: true,
          autoFocus: true,
          frame: { left: box.x, right: w - box.width - box.x, top: box.y, bottom: h - box.height - box.y },
        };
      } else if (mode === 'map') {
        if (air?.visible && !flat) s.airLens = orbit;
        s.mapFrame = box;
        s.mapDeck = !!visibleTrack.deck && !air?.visible;
        panel.dataset.deck = String(s.mapDeck);
      } else {
        s.plan = false;
        s.follow = true;
        if (mode === 'actor') {
          s.orbit = orbit;
          s.actorFrame = box;
        } else {
          const run = s.shown.run;
          if (!ledgers.has(run)) ledgers.set(run, S.Pathway.ledger(run));
          s.section = J.section(
            cursor,
            ledgers.get(run),
            Number(mode),
            { left: box.x, right: w - box.width - box.x, top: box.y, bottom: h - box.height - box.y },
            orbit,
          );
          tracer?.apply(s.section);
          intake?.apply(s.section);
          if (s.action?.kind === 'asleep') s.section.extended = false;
          if (s.guide && mode === '5') s.strideStudy = true;
        }
      }
      return s;
    }
    function overlay(w, h, view) {
      if (air?.visible) return air.overlay(canvas, w, h, view, box);
      if (mode === 'map') pins = S.HomeJourneyMap.paint(canvas, w, h, visibleTrack, cursor, view, box, t);
      else if (canvas.width) canvas.width = 0;
    }

    slider.addEventListener('input', () => seek(slider.valueAsNumber));
    panel.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (branch) branch.back();
        else if (air?.visible) air.close(true);
        else if (tracer?.visible) tracer.click('trace-close', cursor);
        else if (intake?.gastric.active) intake.gastric.close(true);
        else if (intake?.visible) intake.close(true);
        else back();
        return;
      }
      if (branch) {
        e.stopPropagation();
        return;
      }
      if (e.target.closest('select')) return;
      if (intake?.gastric.active && e.code === 'Space' && !e.target.closest('button')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) intake.gastric.click('play');
        return;
      }
      if (e.code === 'Space' && !e.target.closest('button')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) toggle();
      }
      if (
        e.target === slider &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Home') seek(0);
        else if (e.key === 'End') seek(track.seconds);
        else seek(time + ((['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * track.seconds) / 240);
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, azimuth: orbit.azimuth, tilt: orbit.tilt };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id || (mode === 'map' && (!air?.visible || flat))) return;
      orbit.azimuth = drag.azimuth + 0.009 * (e.clientX - drag.x);
      orbit.tilt = clamp(drag.tilt + 0.007 * (e.clientY - drag.y), -0.65, 0.95);
      redraw();
    });
    canvas.addEventListener('lostpointercapture', () => {
      drag = null;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = canvas.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      const tap = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7;
      drag = null;
      if (!tap || mode !== 'map') return;
      if (air?.visible) return air.select(x, y);
      const pin = pins.findLast(
        (p) => Math.abs(p.x - x) <= p.width / 2 + 3 && Math.abs(p.y - y) <= p.height / 2 + 3,
      );
      if (pin) {
        if (branch) branch.select(pin.i);
        else jump(pin.i);
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (mode === 'map' && (!air?.visible || flat)) return;
        e.preventDefault();
        orbit.zoom = clamp(orbit.zoom * Math.exp(-0.0016 * e.deltaY), 0.77, 1.84);
        redraw();
      },
      { passive: false },
    );
    function dispose() {
      playing = false;
      branch?.dispose();
      air?.dispose();
      intake?.dispose();
      panel.remove();
      delete scope.dataset.journey;
      sheet.scrollTop = scroll;
    }
    pause();
    if (inspect?.air && air) air.open(inspect.air);
    else if (portion && intake) {
      intake.open(portion);
      if (inspect.gastric) intake.gastric.open();
    } else if (!inspect?.food && inspect && tracer) tracer.open(inspect === 'sample');
    else button('back').focus({ preventScroll: true });
    return {
      frame,
      overlay,
      dispose,
      click,
      get moving() {
        return playing || !!intake?.gastric.moving || !!air?.moving;
      },
    };
  }
  S.HomeJourneyView = Object.freeze({ create, layers });
})(globalThis);
