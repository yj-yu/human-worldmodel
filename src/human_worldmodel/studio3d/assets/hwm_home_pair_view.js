/* Compare two private forecasts with a shared scrubber and orbit. The
 * apartment renderer draws each pane using the same assets and GPU. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    J = S.HomeJourney,
    V = S.WorldView,
    C = S.HomeComposer,
    F = S.HomeComposerView;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const layers = S.HomeJourneyView.layers;
  function markup(t) {
    const btn = (k, ko, en, icon) => {
      const title = t(ko, en);
      return `<button type="button" data-hp="${k}" aria-label="${title}" title="${title}">${V.icon(icon, 17)}<span>${title}</span></button>`;
    };
    const pane = (
      id,
    ) => `<div class="hp-pane" id="hp-${id}" role="group" aria-label="${t('일정 ', 'Plan ') + id}">
     <canvas tabindex="0" aria-label="${id + ' · ' + t('두 장면 회전', 'Orbit both views')}"></canvas>
     <div class="hp-info"><b>${id}</b><time></time><span class="hp-plan"></span></div>
     <div class="hp-ink" hidden aria-hidden="true">
       <b>mg/dL</b><div><span>1000+</span><span>100</span><span>10</span><span>0</span><i></i></div>
     </div>
     <div class="hp-bottom"><div class="hp-place"></div><div class="hp-val"></div><div class="hp-mix" hidden></div><div class="hp-detail" hidden></div><div class="hp-mass" hidden><i></i><i></i><i></i></div><div class="hp-extra" hidden></div></div>
   </div>`;
    return `<section id="hm-journey" class="hp" aria-label="${t('두 일정의 몸 상태 비교', 'Compare the two forecasts')}">
     <header id="hp-head">
       ${btn('back', '편집', 'Edit', 'left')}
       <b id="hp-map-label" hidden>${t('두 일정의 동선 비교', 'Compare routes')}</b>
       <div id="hp-layers" role="group" aria-label="${t('두 장면의 레이어', 'Layer for both views')}">${layers.map(([id, icon, k, e]) => btn('mode-' + id, k, e, icon)).join('')}${btn('zoom', '방광 확대', 'Bladder zoom', 'lens')}</div>
       <div id="hp-optics">${btn('out', '축소', 'Zoom out', 'remove')}${btn('reset', '시점 초기화', 'Reset view', 'reset')}${btn('in', '확대', 'Zoom in', 'add')}</div>
     </header>
     <div id="hp-panes">${pane('A') + pane('B')}</div>
     <div id="hp-desk">
       <div id="hp-actions">
         <div id="hp-transport">${btn('prev', '이전 행동', 'Previous activity', 'back')}${btn('play', '재생', 'Play', 'play')}${btn('next', '다음 행동', 'Next activity', 'forward')}<b id="hp-now"></b></div>
         <div id="hp-compare"><select id="hp-metric" aria-label="${t('비교 지표', 'Measure')}">${C.metrics.map(([id, k, e]) => `<option value="${id}">${t(k, e)}</option>`).join('')}</select><b id="hp-delta"></b></div>
         <div id="hp-jumps">${btn('peak', '최대 차이', 'Largest gap', 'chart')}${btn('sample', '배뇨 시점', 'Voids', 'water')}</div>
       </div>
       <div id="hp-scale">
         <svg viewBox="0 0 800 80" preserveAspectRatio="none" aria-hidden="true">
           <path stroke="#91aebb35" d="M0 6H800M0 27H800M0 48H800"/>
           <g id="hp-curves"></g><g id="hp-bars"></g>
           <path id="hp-pointer" stroke="#f4ffffdd" stroke-width="1.25" vector-effect="non-scaling-stroke"></path>
           <circle id="hp-point-a" r="3.3" fill="#ffd28a"/><circle id="hp-point-b" r="3.3" fill="#91f7d6"/>
         </svg>
         <input type="range" min="0" step="1" id="hp-seek" aria-label="${t('시작부터 지난 시간 (분)', 'Elapsed minutes')}">
       </div>
       <div id="hp-foot"><span id="hp-start"></span><span id="hp-tip"></span><span id="hp-end"></span></div>
     </div>
   </section>`;
  }
  function create({ scope, aligned, metric, pointer, update, l, flat, weather, redraw, back, largeMeal }) {
    const { t } = l,
      study = S.HomePair.make(aligned);
    const { lanes, length, boundaries } = study;
    const sheet = scope.querySelector('#hm-sheet');
    const scroll = sheet.scrollTop;
    sheet.insertAdjacentHTML('beforeend', markup(t));
    const panel = sheet.lastElementChild;
    const el = (k) => panel.querySelector('#hp-' + k);
    const btn = (k) => panel.querySelector('[data-hp="' + k + '"]');
    const node = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    const say = (k, text) => node(el(k), text);
    const panes = lanes.map(({ plan }, i) => {
      const main = el(i ? 'B' : 'A');
      const by = (k) => main.querySelector('.hp-' + k);
      const caption = by('plan');
      node(caption, plan.text);
      caption.title = plan.text;
      return {
        main,
        clock: main.querySelector('time'),
        target: main.querySelector('canvas'),
        place: by('place'),
        value: by('val'),
        note: by('extra'),
        mix: by('mix'),
        ink: by('ink'),
        detail: by('detail'),
        bar: by('mass'),
      };
    });
    const minutes = (x) => '+' + x + t('분', ' min');
    const clock = (i, m) => l.at(lanes[i].plan.start.start, lanes[i].plan.start.at + m);
    const seek = el('seek');
    seek.max = length;
    const marks = [
      ...new Set(lanes.flatMap((row) => row.plan.samples.map((s) => s.at - row.plan.start.at))),
    ].sort((a, b) => a - b);
    btn('sample').hidden = !marks.length;
    const choice = el('metric');
    choice.value = metric;
    scope.dataset.journey = 'pair';
    sheet.scrollTop = 0;
    const smallPrint = t('가상 비교 · A 점선, B 실선 · Δ는 B−A', 'Simulation · A dashed, B solid · Δ is B−A');
    const rest = aligned.items
      .map((p, i) =>
        p.rest
          ? t(
              (i ? 'B' : 'A') + '에 휴식 ' + p.rest + '분 추가',
              (i ? 'B' : 'A') + ' includes ' + p.rest + ' min added rest',
            )
          : '',
      )
      .filter(Boolean);
    const caution = lanes.some(({ plan }) => largeMeal(plan.start, plan.result.jobs));
    const combined = [
      smallPrint,
      ...rest,
      caution ? t('큰 식사량은 검증 범위 밖', 'Large meal outside validation') : '',
    ]
      .filter(Boolean)
      .join(' · ');
    say('start', minutes(0));
    say('end', minutes(length));
    let mode = flat ? 'map' : C.urinary(metric) ? '4' : 'actor',
      solo = false,
      playing = false,
      last = null,
      drag = null;
    const orbit = { azimuth: 0, tilt: 0, zoom: 1 };
    const middle = (m) => Math.min(length, clamp(m, 0, length) + 0.5);
    let time = middle(Number.isFinite(pointer) ? pointer : study.opening(metric));
    let traces,
      unit,
      digits,
      cy,
      shown = -1;

    const x = (m) => (800 * m) / length;
    function shape(parent, attributes) {
      const path = document.createElementNS(parent.namespaceURI, 'path');
      for (const [k, v] of Object.entries(attributes)) path.setAttribute(k, v);
      parent.append(path);
    }
    for (const [i, lane] of lanes.entries()) {
      const y = 56 + i * 13;
      for (const s of lane.ribbon) {
        const left = x(s.start),
          right = x(s.end);
        shape(el('bars'), {
          d: `M${left} ${y}H${Math.max(left + 0.5, right - 1.5)}v9H${left}Z`,
          class: 'hp-' + (i ? 'b' : 'a') + ' hp-' + s.kind,
        });
      }
    }
    function setMetric(key) {
      metric = key;
      traces = study.signals(key);
      [, , , unit, digits] = C.metrics.find((q) => q[0] === key);
      const scale = C.scale(traces.rows, key);
      cy = (v) => 27 - 42 * scale(v);
      el('curves').replaceChildren();
      for (const [i, row] of traces.rows.entries()) {
        F.drawSeries(el('curves'), C.path(row, x, cy, 50), i ? 'hp-b' : 'hp-a');
      }
      btn('peak').disabled = traces.peak === null;
      if (C.urinary(key) && !flat && mode === 'actor') setMode('4');
      legend();
      shown = -1;
      numeric();
    }
    function numeric() {
      const m = Math.floor(time);
      if (m === shown) return;
      shown = m;
      panel.dataset.elapsed = m;
      panel.dataset.metric = metric;
      panel.dataset.delta = traces.gaps[m] ?? '';
      seek.value = String(m);
      say('now', minutes(m));
      say('delta', F.difference(traces.gaps[m], metric, digits, t, unit));
      const px = x(m);
      el('pointer').setAttribute('d', 'M' + px + ' 0V80');
      for (const [i, pane] of panes.entries()) {
        const row = traces.rows[i],
          value = row.series[m],
          mix = row.mix?.[m];
        F.point(el('point-' + (i ? 'b' : 'a')), px, cy, value);
        node(pane.clock, clock(i, m));
        node(pane.value, value === null ? '—' : F.fmt(value, digits) + ' ' + unit);
        pane.main.dataset.value = value ?? '';
        pane.mix.hidden = !mix;
        node(pane.mix, mix ? F.contents(mix, metric, t) : '');
      }

      let i = 0;
      for (const lane of lanes)
        for (const s of lane.ribbon) {
          el('bars').children[i++].classList.toggle('active', s.start <= m && m < s.end);
        }
      btn('prev').disabled = m <= 0;
      btn('next').disabled = m >= length;
      seek.setAttribute(
        'aria-valuetext',
        minutes(m) + ' · ' + panes.map((p, i) => (i ? 'B ' : 'A ') + p.value.textContent).join(' · '),
      );
    }
    function legend() {
      const urinary = mode === '4' && C.urinary(metric);
      if (!urinary) solo = false;
      btn('zoom').hidden = !urinary;
      btn('zoom').setAttribute('aria-pressed', String(solo));
      panel.dataset.zoom = String(solo);
      for (const pane of panes) pane.ink.hidden = !urinary;
      const note = C.urinary(metric)
        ? t('○ 배뇨 직전', '○ Before void') +
          (mode === '4'
            ? solo
              ? t(' · 색은 요당 농도', ' · Colour shows concentration')
              : t(' · 농도 색상 · 요관 한 칸은 1분', ' · Colour shows concentration · 1 min per band')
            : '') +
          ' · '
        : '';
      say('tip', note + combined);
      el('tip').title = note + combined;
    }
    function setMode(key) {
      mode = key;
      solo = false;
      legend();
      panel.dataset.mode = mode;
      el('map-label').hidden = !flat;
      el('layers').hidden = flat;
      el('optics').hidden = flat || mode === 'map';
      for (const [id] of layers) btn('mode-' + id).setAttribute('aria-pressed', String(id === mode));
      Object.assign(orbit, { azimuth: 0, tilt: 0, zoom: 1 });
    }
    function describe(pane, sample, i) {
      const { segment, specimen, at } = sample;
      const step = segment?.step;
      const where = step && S.HomeMap.station(step.job.id) ? S.HomeView.place(step.job.id, t) : '';
      const title = step
        ? J.title(step, t)
        : !segment
          ? t('비교 종료', 'End of comparison')
          : segment.kind === 'walk'
            ? t('이동 중', 'Walking')
            : t('비교용 휴식', 'Added rest');
      node(pane.place, [where, title !== where ? title : ''].filter(Boolean).join(' · '));
      const { detail, bar } = pane;
      detail.hidden = !['1', '3', '4'].includes(mode);
      bar.hidden = mode !== '3';
      const { data } = sample.scene;
      const show = (n, d = 1) => Number(n).toFixed(d);
      if (mode === '3') {
        const { grams, portions, scale } = study.digestion(i, shown);
        const names = [t('위', 'Stomach'), t('장', 'Gut'), t('흡수', 'Absorbed')];
        node(
          detail,
          t('탄수화물 ', 'Carbs ') + grams.map((value, j) => names[j] + ' ' + show(value) + ' g').join(' · '),
        );
        for (const [j, slice] of Array.from(bar.children).entries()) {
          slice.style.width = 100 * portions[j] + '%';
        }
        bar.title = t('공통 눈금 ', 'Common scale ') + show(scale) + ' g';
        pane.main.dataset.stomach = grams[0];
        pane.main.dataset.scale = scale;
      } else if (mode === '1') {
        node(
          detail,
          t('심박 ', 'Pulse ') +
            show(data.hr[at], 0) +
            ' bpm · ' +
            t('환기 ', 'Ventilation ') +
            show(data.ventilation[at]) +
            ' L/min',
        );
      } else if (mode === '4') {
        detail.hidden = !!specimen || metric === 'bladder' || C.urinary(metric);
        node(detail, t('방광 ', 'Bladder ') + show(data.bladder[at]) + ' mL');
      }
      pane.main.dataset.at = at;
      pane.main.dataset.action = step?.job.id ?? segment?.kind ?? 'end';
      pane.note.hidden = !specimen;
      if (specimen && C.urinary(metric)) {
        node(
          pane.note,
          (specimen.ml > 0
            ? t('○ 배뇨 직전 · 배출 ', '○ Before void · voided ')
            : t('배뇨 시도 · 배출 ', 'Attempt · voided ')) +
            F.volume(specimen.ml) +
            t(' · 잔량 ', ' · left ') +
            F.volume(specimen.remaining),
        );
      } else if (specimen) {
        const concentration = specimen.weightVolumePct;
        const value =
          concentration !== null ? ' · ' + t('요당 ', 'Glucose ') + concentration.toFixed(5) + '% w/v' : '';
        const left = sample.scene.shown.drain?.left;
        const live = Number.isFinite(left) ? t('현재 방광 ', 'Now ') + left.toFixed(0) + ' mL · ' : '';
        node(pane.note, live + t('배뇨 ', 'Void ') + F.volume(specimen.ml) + value);
        if (metric === 'bladder')
          node(
            pane.value,
            t('배뇨 후 ', 'After void ') + traces.rows[i].series[shown].toFixed(digits) + ' mL',
          );
      }
    }
    function render(paint, fallback) {
      const now = performance.now();
      if (fallback && !flat) {
        flat = true;
        setMode('map');
      }
      if (playing && last !== null) {
        time = Math.min(length, time + Math.min(0.28, (now - last) / 1000) * Math.max(1, length / 45));
        if (time === length) play(false);
      }
      last = now;
      numeric();
      for (const [i, lane] of lanes.entries()) {
        const pane = panes[i];
        const sample = lane.sample(time);
        describe(pane, sample, i);
        const { scene: s, cursor } = sample;
        const setup = lane.plan.result.setup;
        Object.assign(s, weather, {
          lights: setup?.lights ?? weather.lights,
          sky: setup?.sky ?? weather.sky,
        });
        const w = pane.target.clientWidth,
          h = pane.target.clientHeight;
        if (!w || !h) continue;
        const margin = Math.min(48, h * 0.12);
        const box = { x: 0, y: margin, width: w, height: h - 2 * margin };
        s.plan = mode === 'map';
        s.follow = !s.plan;
        if (s.plan) {
          s.mapFrame = box;
          s.mapDeck = lanes.some(({ plan }) => plan.track.deck);
        } else if (mode === 'actor') {
          s.comparing = true;
          s.orbit = orbit;
          s.actorFrame = box;
        } else {
          s.section = J.section(
            cursor,
            lane.ledger,
            Number(mode),
            { left: 0, right: 0, top: margin, bottom: margin },
            orbit,
          );
          if (mode === '4' && C.urinary(metric)) {
            // Pose may be mid-action. The contents are the minute's
            // immediately pre-void mixture on both curves and both bodies.
            const q = traces.rows[i].mix[shown];
            s.section.volume = q.ml;
            const tone = S.HomeTrace.tone(q.mgDl);
            const packets = S.Specimen.inFlight(lane.ledger, sample.at);
            s.section.trace = [tone, -1, 0, packets.length, ...packets.map((v) => S.HomeTrace.tone(v.mgDl))];
            const marker = pane.ink.querySelector('i');
            marker.hidden = tone < 0;
            marker.style.bottom = 100 * tone + '%';
            if (solo) {
              s.section.solo = true;
              s.section.selected = S.Body.anatomy().ranges.get('FJ3149').id;
              s.section.zoom *= 2.54;
            }
            // Reserve the same reading space on both short canvases
            // so the organ does not move when just one plan voids.
            if (h < 380) {
              s.section.frame.top = Math.min(32, h * 0.18);
              s.section.frame.bottom = Math.min(h < 245 ? 70 : 88, h * 0.44);
            }
          }
          if (mode === '3') {
            // Look down past the edge of a table so that eating and the
            // intestine remain visible together. Keep occlusion testing.
            if (s.action?.id === 'table') {
              s.section.tilt += 0.49;
              s.section.azimuth += 0.18;
            }
            s.section.intake = true;
            s.section.transit = study.digestion(i, shown).portions.slice(0, 2);
          }
          if (s.action?.kind === 'asleep') s.section.extended = false;
          if (s.guide && mode === '5') s.strideStudy = true;
        }
        paint(s, pane.target);
        pane.main.dataset.frameWidth = w;
        pane.main.dataset.frameHeight = h;
      }
      panel.dataset.rendered = shown;
      panel.dataset.layer = mode;
      panel.dataset.renderedZoom = String(solo);
    }
    function play(active) {
      if (active && time >= length) time = 0;
      playing = active;
      last = null;
      const control = btn('play'),
        name = active ? t('멈춤', 'Pause') : t('재생', 'Play');
      control.title = name;
      control.setAttribute('aria-label', name);
      control.innerHTML = V.icon(active ? 'pause' : 'play', 17);
      panel.dataset.playing = String(active);
      redraw();
    }
    function jump(m) {
      if (playing) play(false);
      time = middle(m);
      numeric();
      redraw();
    }
    function lens(azimuth, tilt, zoom) {
      if (mode === 'map') return;
      Object.assign(orbit, { azimuth, tilt: clamp(tilt, -0.65, 0.95), zoom: clamp(zoom, 0.75, 2.1) });
      redraw();
    }
    function magnify(f) {
      lens(orbit.azimuth, orbit.tilt, orbit.zoom * f);
    }
    panel.addEventListener('click', (e) => {
      const k = e.target.closest('[data-hp]')?.dataset.hp;
      if (!k) return;
      if (k === 'back') return back();
      if (k === 'zoom') {
        solo = !solo;
        legend();
        lens(0, 0, 1);
        return;
      }
      if (k === 'play') return play(!playing);
      if (k === 'prev') return jump(boundaries.findLast((x) => x < shown) ?? 0);
      if (k === 'next') return jump(boundaries.find((x) => x > shown) ?? length);
      if (k === 'peak' && traces.peak !== null) return jump(traces.peak);
      if (k === 'sample' && marks.length) return jump(marks.find((x) => x > shown) ?? marks[0]);
      if (k === 'out' || k === 'in') return magnify(k === 'in' ? 1.18 : 1 / 1.18);
      if (k === 'reset' || k.startsWith('mode-')) {
        setMode(k === 'reset' ? mode : k.slice(5));
        redraw();
      }
    });
    seek.addEventListener('input', () => jump(seek.valueAsNumber));
    choice.addEventListener('change', () => {
      setMetric(choice.value);
      for (const [i, lane] of lanes.entries()) describe(panes[i], lane.sample(time), i);
      redraw();
    });
    for (const { target } of panes) {
      target.addEventListener('pointerdown', (e) => {
        if (mode === 'map' || drag || e.button !== 0) return;
        target.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ...orbit };
      });
      target.addEventListener('pointermove', (e) => {
        if (drag?.id === e.pointerId)
          lens(
            drag.azimuth - 0.008 * (e.clientX - drag.x),
            drag.tilt + 0.007 * (e.clientY - drag.y),
            drag.zoom,
          );
      });
      target.addEventListener('lostpointercapture', () => {
        drag = null;
        redraw();
      });
      target.addEventListener(
        'wheel',
        (e) => {
          if (mode === 'map' || e.ctrlKey) return;
          e.preventDefault();
          magnify(Math.exp(-0.001 * e.deltaY));
        },
        { passive: false },
      );
      target.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          if (e.code === 'Space') {
            if (!e.repeat) play(!playing);
          } else jump(shown + (e.key === 'ArrowLeft' ? -1 : 1));
        }
      });
    }
    setMode(mode);
    setMetric(metric);
    btn('back').focus({ preventScroll: true });
    return {
      pair: render,
      get moving() {
        return playing || !!drag;
      },
      dispose() {
        playing = false;
        panel.remove();
        delete scope.dataset.journey;
        update(metric, Math.floor(time));
        sheet.scrollTop = scroll;
      },
    };
  }
  S.HomePairView = Object.freeze({ create });
})(globalThis);
