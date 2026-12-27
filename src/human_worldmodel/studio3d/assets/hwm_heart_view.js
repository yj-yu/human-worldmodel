/* A single beat at the selected simulation minute. Atlas areas and cast
 * volumes are reported in their own scale, separately from simulated SV. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const { modes } = S.BodyHeart;
  const cycle = (x) => x - Math.floor(x);
  const isCut = (k) => k === 'four' || k === 'short';
  const axes = { valves: [-0.689, 0.483, -0.519], casts: [0.4, 0.4, 0.9], surface: [-0.12, 0.1, 0.99] };
  const span = {
    four: [0.115, 0.139],
    short: [0.116, 0.112],
    valves: [0.093, 0.1],
    casts: [0.114, 0.13],
    surface: [0.137, 0.126],
  };
  const origin = [0.02, 1.303, 0.034];
  function initial(mode) {
    const [x, y, z] = axes[mode] ?? S.BodyHeart.plane(mode).map((v) => -v);
    return { ...S.Body.initialView(), yaw: Math.atan2(x, z), pitch: -Math.asin(y / Math.hypot(x, y, z)) };
  }
  // The view state stores zoom relative to a fitted heart. Recompute
  // the physical scale on resize and orbit around a point in the septum.
  const top = (h) => (h < 320 ? 40 : 53);
  const centerY = (h, dock) => (h + top(h) - dock - 4) / 2;
  function camera(v, w, h, mode, dock) {
    const [width, height] = span[mode];
    const room = isCut(mode) || mode === 'casts' ? Math.min(112, w * 0.186) : 8;
    const scale = v.zoom * Math.min((w - 2 * room) / width, Math.max(50, h - dock - 4 - top(h)) / height);
    const view = { ...v, x: 0, y: 0, zoom: scale / Math.min(w / 0.795, h / 1.825) };
    const [x, y] = S.Body.frame(view, w, h).project(origin);
    view.x = v.x + (w / 2 - x) / scale;
    view.y = v.y + (y - centerY(h, dock)) / scale;
    return view;
  }
  function seek(q, from, to) {
    if (![from, to].every((x) => Number.isFinite(x) && x >= 0 && x <= 1))
      throw RangeError('Heartbeat cursor');
    const seconds = ((to - from) * 60) / q.hr;
    return { seconds, beat: to, breath: cycle(q.phase + (seconds * q.rate) / 60) };
  }
  function path() {
    return Array.from(
      { length: 201 },
      (_, i) => (i ? 'L' : 'M') + i * 1.5 + ' ' + (4 + 24 * S.Ventricle.wave(i / 200)).toFixed(2),
    ).join('');
  }
  function markup(t) {
    const title = t('한 박자 동안의 좌심실 모의 용적', 'Simulated LV volume during one beat');
    const names = [
      t('네 방', '4CH'),
      t('단축', 'SAX'),
      t('판막', 'Valves'),
      t('내강', 'Cavities'),
      t('표면', 'Surface'),
    ];
    const hints = [
      t('심장의 네 방 단면', 'Four-chamber section'),
      t('심실 단축 단면', 'Short-axis section'),
      t('판막과 유두근', 'Valves and papillary muscles'),
      t('심방과 심실의 내부 공간', 'Chamber casts'),
      t('심근과 관상혈관', 'Myocardium and coronary vessels'),
    ];
    return `<section id="w-heart" hidden aria-label="${title}">
      <svg id="wh-lines" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<g class="wh-chamber wh-${i % 2}"><path/><circle r="2.8"/></g>`).join('')}</svg>
      ${[t('좌심실', 'LV'), t('우심실', 'RV'), t('좌심방', 'LA'), t('우심방', 'RA')].map((name, i) => `<div class="wh-tag wh-${i % 2}" hidden><span>${name}</span><span><b></b> <small></small></span></div>`).join('')}
      <div id="wh-dock">
        <div class="wh-switch">${modes.map((m, i) => btn('heart-' + m, hints[i], names[i])).join('')}</div>
        <div class="wh-plane">
         <span id="wh-note"></span>
         <label id="wh-cut">${t('깊이', 'Depth')} <input id="wh-depth" type="range" min="-24" max="24" step="1" value="0" aria-label="${t('기준면에서 거리', 'Offset from reference plane')}"><output id="wh-mm" for="wh-depth"></output></label>
         <button id="wh-part" type="button" data-w="heart-clear" hidden></button>
        </div>
        <div class="wh-track">
         <div class="wh-vital"><span>${t('좌심실 모의', 'LV model')}</span><span><b id="wh-ml"></b> mL</span></div>
         <div id="wh-strip"><svg viewBox="0 0 300 32" preserveAspectRatio="none" aria-hidden="true">
           <path fill="#f7778423" d="${path()}V32H0Z"/><path id="wh-curve" d="${path()}"/>
           <path id="wh-mark" d="M0 0 V32"/>
          </svg>
          <input id="wh-phase" type="range" min="0" max="1000" value="0" step="1" aria-label="${title}">
         </div>
         <div class="wh-vital"><span id="wh-hr"></span><span id="wh-time"></span></div>
        </div>
        <div class="wh-controls">
          <button type="button" data-w="heart-play" id="wh-play"></button>
          ${btn('heart-slow', t('느리게 재생', 'Slow motion'), '¼×')}
          ${btn('heart-ed', t('이완기 말', 'End diastole'), t('이완 끝', 'End diastole'))}
          ${btn('heart-es', t('수축기 말', 'End systole'), t('수축 끝', 'End systole'))}
          ${btn('heart-pulse', t('맥파 전파 보기', 'See pulse travel'), t('맥파', 'Pulse'), 'wh-pulse')}
        </div>
      </div>
    </section>`;
  }
  function create(host, st, actions) {
    const { t, ko } = st.l;
    const root = host.querySelector('#w-heart');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(3), el]));
    const tags = [...root.querySelectorAll('.wh-tag')],
      lines = [...ui.lines.children];
    const button = (k) => root.querySelector('[data-w="heart-' + k + '"]');
    const press = (key, on) => button(key).setAttribute('aria-pressed', String(on));
    const sample = () => S.ChestView.read(st.result.current, st.minute, st.breath, st.beat);
    let state = null,
      stamp = '',
      dock = 0;
    function open(mode) {
      if (!modes.includes(mode)) throw RangeError('Heart view');
      st.tall = false;
      st.studyMode = mode;
      st.heartDepth = 0;
      st.view = initial(mode);
      st.part = null;
      st.pan = false;
      st.focus = -1;
      st.labels = true;
    }
    function options() {
      return modes.includes(st.studyMode) ? { mode: st.studyMode, depth: st.heartDepth } : null;
    }
    function point(x) {
      const q = seek(sample(), st.beat, x);
      actions.play(false);
      st.motion = false;
      st.beat = q.beat;
      st.breath = q.breath;
    }
    function slider(el) {
      if (!modes.includes(st.studyMode)) return false;
      if (el.id === 'wh-phase') point(el.valueAsNumber / 1000);
      else if (el.id === 'wh-depth' && isCut(st.studyMode)) {
        st.heartDepth = el.valueAsNumber;
        st.part = null;
        st.focus = -1;
        actions.play(false);
        st.motion = false;
      } else return false;
      return true;
    }
    function command(k) {
      if (!modes.includes(st.studyMode)) return false;
      if (k === 'heart-play') st.motion = !st.motion;
      else if (k === 'heart-slow') st.slowBreath = !st.slowBreath;
      else if (k === 'heart-ed' || k === 'heart-es') point(k === 'heart-ed' ? 0 : S.Ventricle.peak);
      else return false;
      return true;
    }
    function update(q) {
      const k = st.studyMode;
      const part = st.part;
      ui.cut.hidden = !isCut(k) || !!part;
      ui.note.hidden = !!part;
      ui.part.hidden = !part;
      if (part) {
        const name = ko ? part.ko : part.name;
        ui.part.textContent = name + ' · ' + part.key + '   ×';
        ui.part.title = name + ' · ' + part.key + ' · ' + t('선택 해제', 'Clear selection');
      }
      ui.note.textContent = isCut(k)
        ? t('참조 단면', 'Atlas section')
        : k === 'valves'
          ? t('판막과 유두근 · 개폐는 모의하지 않음', 'Valves & papillary muscles · no opening model')
          : k === 'casts'
            ? t('참조 내강 용적', 'Atlas chamber volumes')
            : t('심근과 관상혈관', 'Myocardium & coronary vessels');
      root.dataset.mode = k;
      ui.hr.textContent = Math.round(q.hr) + ' bpm';
      ui.ml.parentNode.title =
        t('1회 박출량 ', 'Stroke volume ') + q.stroke.toFixed(1) + ' mL · ' + q.output.toFixed(1) + ' L/min';
      const label = st.motion ? t('정지', 'Pause') : t('재생', 'Play');
      ui.play.innerHTML = icon(st.motion ? 'pause' : 'play', 13) + label;
      for (const name of modes) press(name, k === name);
      press('slow', !!st.slowBreath);
      press('play', !!st.motion);
      ui.depth.value = String(st.heartDepth);
      ui.mm.textContent = (st.heartDepth > 0 ? '+' : '') + st.heartDepth + ' mm';
      ui.depth.setAttribute('aria-valuetext', ui.mm.textContent);
    }
    function tick() {
      if (!modes.includes(st.studyMode)) {
        state = null;
        root.hidden = true;
        return;
      }
      root.hidden = false;
      const q = sample(),
        beat = st.beat;
      const frame = S.BodyHeart.scene(st.studyMode, S.Ventricle.wave(beat), st.heartDepth);
      const key = [q.hr, q.stroke, frame.mode, frame.depth, st.part?.id, st.motion, st.slowBreath].join('/');
      if (stamp !== key) {
        stamp = key;
        update(q);
      }
      ui.ml.textContent = q.ventricle.toFixed(1);
      ui.time.textContent = ((60 * beat) / q.hr).toFixed(2) + ' / ' + (60 / q.hr).toFixed(2) + ' s';
      ui.mark.setAttribute('transform', 'translate(' + (300 * beat).toFixed(2) + ' 0)');
      ui.phase.value = Math.round(1000 * beat);
      ui.phase.setAttribute('aria-valuetext', ui.time.textContent + ' · ' + ui.ml.textContent + ' mL');
      press('ed', cycle(beat) === 0);
      press('es', beat === S.Ventricle.peak);
      state = {
        minute: q.minute,
        phase: beat,
        breath: q.phase,
        hr: q.hr,
        stroke: q.stroke,
        full: q.full,
        empty: q.empty,
        ventricle: q.ventricle,
        mode: frame.mode,
        depth: frame.depth,
        pump: frame.pump,
        areas: frame.cap?.areas.slice() ?? null,
        cast: frame.read.ml.slice(),
        ratio: frame.read.leftFraction,
        part: st.part?.key ?? null,
        playing: !!st.motion,
        slow: !!st.slowBreath,
      };
      dock = ui.dock.offsetHeight;
    }
    function annotate(f) {
      if (!state) return;
      const { width: w, height: h } = f;
      const { mode, pump, depth, areas, cast } = state;
      const frame = S.BodyHeart.scene(mode, pump, depth);
      const { clip, cap } = frame;
      const enabled = !!st.labels && (!!cap || mode === 'casts') && st.view.zoom < 1.6;
      const front = -(clip[0] * f.m[2] + clip[1] * f.m[5] + clip[2] * f.m[8]);
      const height = h - dock - top(h);
      // Keep the numerical labels when orbiting. Suppress pointers on
      // the reverse face or when a point lies outside the visible frame.
      const points = enabled
        ? (cap
            ? cap.markers
            : S.CardiacMotion.keys.map((k) => {
                const m = S.CardiacMotion.model();
                return m.point(m.byKey.get(k).bounds.center, pump);
              })
          ).map((p) => p && f.project(p))
        : [];
      const mid = h - dock - height * 0.5;
      const y0 = Math.min(96, height * 0.235);
      const swap = mode === 'short';
      for (let i = 0; i < tags.length; i++) {
        const tag = tags[i],
          line = lines[i],
          p = points[i];
        const amount = (areas ?? cast)[i];
        const hide = !p || amount < 0.05 || height < 79 || w < 245;
        if (tag.hidden !== hide) tag.hidden = hide;
        if (hide) {
          line.style.display = 'none';
          continue;
        }
        const left = !!(i % 2) !== swap;
        const edge = Math.min(94, w * 0.18);
        const x = left ? edge : w - edge;
        const y = mid + (i < 2 ? y0 : -y0);
        tag.style.left = left ? '0' : 'auto';
        tag.style.right = left ? 'auto' : '0';
        tag.style.top = y + 'px';
        tag.querySelector('b').textContent = amount.toFixed(1);
        tag.querySelector('small').textContent = areas ? 'cm²' : 'mL';
        const lead =
          cap && front > 0.5 && p[0] > edge + 4 && p[0] < w - edge - 4 && p[1] > 32 && p[1] < h - dock;
        line.style.display = lead ? '' : 'none';
        if (lead) {
          const [u, v] = p;
          line.firstElementChild.setAttribute(
            'd',
            'M' + x + ' ' + y + ' H' + (x + 0.39 * (u - x)) + ' L' + u + ' ' + v,
          );
          line.lastElementChild.setAttribute('cx', u);
          line.lastElementChild.setAttribute('cy', v);
        }
      }
    }
    return {
      open,
      tick,
      slider,
      options,
      command,
      annotate,
      centerY: (h) => centerY(h, dock),
      camera: (w, h) => camera(st.view, w, h, st.studyMode, dock),
      info: () =>
        state ? { ...state, areas: state.areas?.slice() ?? null, cast: state.cast.slice() } : null,
    };
  }
  S.HeartView = Object.freeze({ initial, camera, seek, path, markup, create });
})(globalThis.HWMStudio);
