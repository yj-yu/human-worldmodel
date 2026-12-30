/* A viewer clock for one existing fitted meal path. Each stop reads
 * a time from the selected gesture, conditional crossing table, or actual
 * paired pulse history. It never schedules an intake or edits the solver. */
(function (S) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, u) => a + (b - a) * u;
  const smooth = (x) => ((x = clamp(x, 0, 1)), x * x * (3 - 2 * x));
  const lerp = (a, b, u) => a.map((v, i) => mix(v, b[i], u));
  const keyed = (k) => ['reach', 'teeth', 'chew', 'swallow', 'passage'].includes(k);
  function compile(table, pin, selected, route) {
    if (!table || !pin || !(pin.t > 0) || !Number.isFinite(pin.t) || !(table.mg > 0))
      throw new RangeError('A positive retained mark is required');
    const clips = [];
    let end = 0,
      last = 0,
      transit = null;
    function shot(key, layer, a, b, duration) {
      if (![a, b, duration].every(Number.isFinite) || duration <= 0 || b + 1e-8 < a)
        throw RangeError('Invalid transition ' + key);
      a = clamp(a, last, pin.t);
      b = clamp(b, a, pin.t);
      // Keep every cut, including End, addressable by the millisecond slider.
      const stop = Math.round((end + duration) * 1000) / 1000;
      const cut = {
        index: clips.length,
        key,
        layer,
        a,
        b,
        start: end,
        duration: stop - end,
        stop,
        gap: a - last,
      };
      clips.push(cut);
      last = b;
      end = cut.stop;
      return cut;
    }
    const d = Object.fromEntries(table.keys.map((k) => [k, table.quantile(k)]));
    // Select a mouthful only if it could be shown by this day's own
    // gesture clock before the fixed target. Never invent a measured mass.
    const p = selected && selected.touch <= pin.t ? selected : null;
    if (p) {
      shot('reach', 'bite', p.start, p.chew, 6.5);
      if (p.chew < p.swallow && p.chew < pin.t) {
        const cut = Math.min(p.chew + 4 * p.cycle, mix(p.chew, p.swallow, 0.55));
        shot('teeth', 'mouth', p.chew, cut, clamp(cut - p.chew, 1.6, 4));
        if (cut < pin.t) {
          // Skip repetitive middle cycles rather than speeding up the jaw.
          const start = Math.max(cut, p.swallow - 4 * p.cycle);
          shot('chew', 'mouth', start, p.swallow, clamp(p.swallow - start, 1.6, 4));
        }
      }
      if (p.swallow < pin.t) shot('swallow', 'mouth', p.swallow, p.handoff, 2.65);
      if (S.JetBolus.available(p, pin.t)) {
        transit = S.BitePassage.program(p);
        shot('passage', 'passage', p.handoff, p.handoff, transit.end * 0.74);
      }
    } else {
      const a = Math.max(0, d.intake.from);
      shot('intake', 'state', a, Math.min(a + 7, d.intake.to), 4.6);
    }
    // The jump from posed food to conditional stocks changes the quantity
    // being followed. No attempt is made to identify the bite in the cup.
    const pulse = route?.pulse;
    const visitPulse = !!(
      pulse &&
      route.marked > 0 &&
      pulse.at > last + 0.01 &&
      pulse.launch < pin.t &&
      pulse.at <= pin.t
    );
    const until = visitPulse ? Math.max(last, pulse.launch) : pin.t;
    function window(key, layer, center, span, duration) {
      if (until <= last || center < last || center > until) return;
      const a = Math.max(last, center - span * 0.5);
      const b = Math.min(until, center + span * 0.5);
      if (b - a >= 0.01) shot(key, layer, a, b, duration);
    }
    window('gastric', 'gastric', d.gastric.to, 60 / 3.12, 5.5);
    if (d.entry.to - last > 45) window('digest', 'digest', mix(last, d.entry.to, 0.5), 24, 3.4);
    window('blood', 'circulation', d.entry.to, 6, 4.4);
    if (d.renal.to - last > 40) window('tract', 'tract', mix(last, d.renal.to, 0.72), 12, 3.4);
    window('kidney', 'kidney', d.renal.to, 9, 3.8);
    if (visitPulse) {
      const a = Math.max(last, pulse.launch, 0);
      if (a < pulse.at - 0.02) shot('tube', 'tube', a, pulse.at, clamp((pulse.at - a) * 0.22, 2.5, 6));
      if (pulse.at < pin.t) shot('jet', 'outlet', pulse.at, Math.min(pin.t, pulse.finish + 0.35), 3.4);
    }
    if (!visitPulse && last < d.arrival.to) window('arrival', 'outlet', d.arrival.to, 6, 3.2);
    if (pin.t - last > 0.1) shot('fill', 'outlet', last, pin.t, clamp((pin.t - last) / 420, 2.2, 6));
    shot('target', 'outlet', pin.t, pin.t, 4.8);
    function read(time) {
      if (!Number.isFinite(time)) throw RangeError('Invalid viewer clock');
      time = clamp(time, 0, end);
      const cut = clips.find((c) => time < c.stop) ?? clips.at(-1);
      const u = clamp((time - cut.start) / cut.duration, 0, 1);
      const { key, layer } = cut;
      const at = u === 1 ? cut.b : mix(cut.a, cut.b, key === 'fill' ? smooth(u) : u);
      const tracked = key === 'tube' || key === 'jet';
      const bolus =
        key === 'passage'
          ? {
              ...transit.read(transit.end * u),
              track: u > 0.245,
              approach: smooth((u - 0.11) / 0.27),
              q: transit.q,
            }
          : null;
      const bite = keyed(key);
      return {
        time,
        cut,
        u,
        key,
        layer,
        at,
        after: !!pin.after && at === pin.t,
        clip: bite ? p : null,
        dental: key === 'teeth',
        bolus,
        route: tracked ? route : null,
        inside: layer === 'mouth' || layer === 'passage',
        phase: table.at(at),
      };
    }
    return { clips, end, read, pin, table, route: visitPulse ? route : null, focus: p, transit };
  }
  // The display interval caps background stalls. Scrubs reconstruct from
  // absolute seconds and replays never accumulate physical state.
  function session(path) {
    let elapsed = 0,
      speed = 1,
      running = false,
      previous = null;
    function pause() {
      running = false;
      previous = null;
    }
    function toggle() {
      if (running) {
        pause();
        return;
      }
      if (elapsed >= path.end) elapsed = 0;
      running = true;
      previous = null;
    }
    function seek(s) {
      if (!Number.isFinite(s)) throw RangeError('Invalid tour position');
      pause();
      elapsed = clamp(s, 0, path.end);
    }
    function skip(i) {
      if (!Number.isInteger(i) || i < 0 || i >= path.clips.length) throw RangeError('Invalid chapter');
      seek(path.clips[i].start);
    }
    function rate(x) {
      if (![0.5, 1, 2].includes(x)) throw RangeError('Invalid tour speed');
      speed = x;
      previous = null;
    }
    function advance(ms) {
      if (!Number.isFinite(ms)) throw RangeError('Invalid frame time');
      if (running) {
        if (previous != null)
          elapsed = Math.min(path.end, elapsed + speed * clamp((ms - previous) / 1000, 0, 0.48));
        previous = ms;
        if (elapsed >= path.end) pause();
      }
      return { ...path.read(elapsed), running, speed };
    }
    return { path, toggle, seek, skip, rate, pause, advance };
  }
  const labels = (t) => ({
    intake: t('식사', 'Meal'),
    reach: t('손에서 입으로', 'Hand to mouth'),
    teeth: t('치열', 'Teeth'),
    chew: t('씹기', 'Chewing'),
    swallow: t('삼키기', 'Swallowing'),
    passage: t('식도 통과', 'Esophagus'),
    gastric: t('위 단면', 'Stomach section'),
    digest: t('위와 소장', 'Stomach and bowel'),
    blood: t('혈관', 'Circulation'),
    tract: t('요로', 'Urinary tract'),
    kidney: t('콩팥', 'Kidneys'),
    tube: t('요관 단면', 'Ureter section'),
    jet: t('분출', 'Jet'),
    arrival: t('방광 유입', 'Arrival'),
    fill: t('방광', 'Bladder'),
    target: t('고정 시점', 'Pinned time'),
  });
  function markup({ t }) {
    const btn = (k, name, label = name) =>
      S.JetMarkup.btn('z-' + k, name, 'aria-label="' + label + '" title="' + label + '"');
    const title = t('몸속 여정 재생', 'Play body journey');
    const seek = t('여정의 재생 시간', 'Journey playback position');
    return `<section class="jf-only" id="jt-z-panel" aria-label="${title}" hidden>
      <div id="jt-z-info">
       <span id="jt-z-day"></span>
       <b id="jt-z-amount"></b>
       <span id="jt-z-note"></span>
      </div>
      <div id="jt-z-line">
       <div id="jt-z-cuts" aria-hidden="true"></div>
       <input id="jt-z-time" aria-label="${seek}" type="range" min="0" step="0.001" value="0">
      </div>
      <div id="jt-z-controls">
       ${btn('play', t('재생', 'Play'))}
       <label id="jt-z-at" for="jt-z-time"></label>
       <div id="jt-z-move">
        ${btn('prev', '‹', t('이전 장면', 'Previous chapter'))}
        <select id="jt-z-select" aria-label="${t('장면 선택', 'Select chapter')}"></select>
        ${btn('next', '›', t('다음 장면', 'Next chapter'))}
       </div>
       <select id="jt-z-rate" aria-label="${t('재생 속도', 'Playback speed')}">
        <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option>
       </select>
       ${btn('inspect', t('직접 보기', 'Inspect'), t('재생을 끝내고 현재 시점에서 탐색', 'Leave playback and explore this moment'))}
      </div>
    </section>`;
  }
  function message(t, frame, cue, path) {
    const k = cue.key;
    const { pin } = path,
      part = frame.trace.v.source.part;
    const now = Math.min(frame.trace.v.source.n, Math.floor(frame.at / 60));
    const stock = path.table.bins[cue.phase],
      q = frame.q;
    const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
    const fmt = (v, n, u) => (v == null ? '—' : v.toFixed(n) + ' ' + u);
    const grams = (v) => fmt(v, 2, 'g');
    const mg = (v) => fmt(v, 3, 'mg');
    const ml = (v) => fmt(v, 1, 'mL');
    const amount = pin.cup ? t('검체', 'Sample') : t('고정량', 'Pinned');
    const mark = t('고정한 표식', 'Retained mark');
    if (k === 'passage')
      return [
        t('위 도달 ', 'In stomach ') +
          pct(cue.bolus.entered) +
          (cue.bolus.grams != null ? ' · ' + grams(cue.bolus.inStomach) : ''),
        t('참고 시계 +', 'Reference +') +
          cue.bolus.time.toFixed(2) +
          t('초 · 젤리 약 2 g', ' s · ~2 g jelly'),
      ];
    if (cue.clip) {
      const p = cue.clip,
        a = p.read(frame.at),
        d = p.dose;
      if (k === 'reach')
        return [
          d
            ? t('한입 ', 'Bite ') + (p.i + 1) + ' / ' + p.plan.count + ' · ' + grams(d.grams)
            : t('대표 동작', 'Bite example'),
          d?.sugars != null
            ? t('한입 당류 ', 'Sugars in bite ') + grams(d.sugars)
            : t('모의 한입', 'Illustrative portion'),
        ];
      if (k === 'teeth' || k === 'chew')
        return [
          t('앞니 이동 ', 'Incisor ') + fmt(a.gap, 1, 'mm'),
          t('씹기 ', 'Chew ') + a.ordinal + ' / ' + p.count + t(' · 모의 동작', ' · illustrated'),
        ];
      return [
        d ? t('입안 ', 'In mouth ') + grams(a.mouth) : t('한입 삼킴', 'Swallow'),
        d ? t('삼킨 양 ', 'Swallowed ') + grams(a.taken) : t('모의 동작', 'Illustration'),
      ];
    }
    if (k === 'gastric' || k === 'digest')
      return [
        t('위 ', 'Stomach ') +
          grams(part.stomach[now]) +
          t(' · 소장 ', ' · Bowel ') +
          grams(part.intestine[now]),
        t('선택 구간의 탄수화물', 'Carbs in selected intake'),
      ];
    if (k === 'blood')
      return [
        t('모의 혈당 ', 'Model glucose ') + fmt(frame.trace.v.source.data.glucose[now], 1, 'mg/dL'),
        t('혈중 식사 유래량 ', 'Meal in blood pool ') + grams(q.blood / 1000),
      ];
    if (k === 'kidney' || k === 'tract')
      return [
        t('콩팥 통과 ', 'Past kidneys ') + mg(stock[4] + stock[5]),
        t('고정한 식사 유래량 중 ', 'Of meal mark at target ') + mg(path.table.mg),
      ];
    if (cue.route) {
      const x = cue.route,
        p = x.pulse,
        side = x.side === 'left' ? t('왼쪽', 'Left') : t('오른쪽', 'Right');
      return [
        side + ' · ' + fmt(p.ml, 3, 'mL'),
        k === 'tube'
          ? t('이동 ', 'Travel ') + fmt(cue.at - p.launch, 1, 's')
          : t('고정량에 기여 ', 'Retained ') + mg(x.marked),
      ];
    }
    if (k === 'fill' || k === 'arrival')
      return [
        t('저장량 ', 'Stored ') + ml(q.bladder.ml),
        t('현재 총 포도당 ', 'Current glucose ') + mg(q.bladder.mg),
      ];
    if (k === 'target')
      return [
        amount + ' ' + ml(pin.target.ml) + ' · ' + fmt(pin.target.mgDl, 2, 'mg/dL'),
        (pin.target.mgDl == null ? '' : (pin.target.mgDl / 1000).toFixed(5) + '% w/v · ') +
          t('포도당 중 식사 몫 ', 'Meal share of glucose ') +
          pct(pin.target.share),
      ];
    return [t('탄수화물 ', 'Carbs ') + grams(part.available), mark + ' ' + mg(path.table.mg)];
  }
  function create(ui, l, opts, inspect) {
    const { t } = l,
      { on, el, root, set } = ui;
    const get = (k) => el('z-' + k),
      put = (k, v) => set('z-' + k, v);
    const panel = get('panel'),
      select = get('select'),
      slider = get('time'),
      options = labels(t);
    let active = null,
      cue = null;
    function hide() {
      if (!active) return;
      active.pause();
      active = cue = null;
      panel.hidden = true;
      delete root.dataset.tour;
      el('f-tour').setAttribute('aria-expanded', 'false');
    }
    function finish(focus = false) {
      if (!active) return false;
      const here = cue;
      hide();
      if (here) inspect(here);
      if (focus) el(here?.bolus ? 'e-play' : 'f-tour').focus({ preventScroll: true });
      opts.refresh();
      return true;
    }
    function open(path) {
      hide();
      active = session(path);
      opts.play(false);
      const cuts = get('cuts');
      cuts.replaceChildren();
      select.replaceChildren();
      for (const shot of path.clips) {
        const title = shot.key === 'target' && path.pin.cup ? t('검체', 'Sample') : options[shot.key];
        select.add(new Option(shot.index + 1 + ' · ' + title, String(shot.index)));
        const part = document.createElement('i');
        part.style.flex = String(shot.duration);
        cuts.append(part);
      }
      panel.hidden = false;
      root.dataset.tour = 'true';
      el('f-tour').setAttribute('aria-expanded', 'true');
      get('rate').value = '1';
      slider.max = path.end;
      active.toggle();
      el('area').scrollTop = 0;
      get('play').focus({ preventScroll: true });
      opts.refresh();
    }
    function command(k) {
      if (!active) return false;
      if (k === 'play') k = 'z-play';
      if (!k.startsWith('z-')) {
        if (['m-cues', 'f-stats', 'f-marks'].includes(k) || /^(minus|plus|reset)-[236]$/.test(k))
          return false;
        hide();
        return false;
      }
      const key = k.slice(2);
      if (key === 'inspect') return finish(true);
      if (key === 'play') active.toggle();
      if ((key === 'next' || key === 'prev') && cue) {
        active.skip(clamp(cue.cut.index + (key === 'next' ? 1 : -1), 0, active.path.clips.length - 1));
      }
      opts.refresh();
      return true;
    }
    function seek(fast) {
      if (!active) return;
      active.seek(slider.valueAsNumber);
      opts.refresh(fast);
    }
    on(slider, 'keydown', (e) => {
      if (!active || e.altKey || e.metaKey || e.ctrlKey) return;
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowUp: 1, ArrowRight: 1 }[e.key];
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) command('z-play');
        return;
      }
      if (!step) return;
      e.preventDefault();
      active.seek(slider.valueAsNumber + step * (e.shiftKey ? 1 : 0.1));
      opts.refresh();
    });
    on(slider, 'input', () => seek(true));
    on(slider, 'change', () => seek(false));
    on(select, 'change', () => {
      if (active) {
        active.skip(+select.value);
        opts.refresh();
      }
    });
    on(get('rate'), 'change', () => {
      if (active) {
        active.rate(+get('rate').value);
        opts.refresh();
      }
    });
    on(document, 'visibilitychange', () => {
      if (active && document.hidden) {
        active.pause();
        opts.refresh();
      }
    });
    function before(ms) {
      if (!active) return null;
      cue = active.advance(ms);
      return cue;
    }
    function draw(frame) {
      if (!active || !cue) return;
      const { path } = active;
      const { running, time, cut } = cue;
      if (path.pin !== frame.pin || Math.abs(cue.at - frame.at) > 1e-6) {
        hide();
        return;
      }
      const [amount, note] = message(t, frame, cue, path);
      const label = running ? t('정지', 'Pause') : time >= path.end ? t('다시', 'Replay') : t('재생', 'Play');
      const elapsed = time.toFixed(1) + ' s';
      const day = opts.time(frame.at) + (cue.bolus ? t(' 고정', ' held') : '');
      put('amount', amount);
      put('note', note);
      put('day', day);
      put('at', elapsed);
      put('play', label);
      get('play').title = label;
      get('play').setAttribute('aria-label', label);
      get('prev').disabled = cut.index === 0;
      get('next').disabled = cut.index === path.clips.length - 1;
      slider.value = time;
      slider.setAttribute('aria-valuetext', elapsed + ' · ' + options[cue.key] + ' · ' + day);
      select.value = String(cut.index);
      const cuts = get('cuts').children;
      for (let i = 0; i < cuts.length; i++) {
        const f = i < cut.index ? 1 : i === cut.index ? cue.u : 0;
        cuts[i].style.setProperty('--progress', 100 * f + '%');
      }
      Object.assign(panel.dataset, {
        second: time,
        end: path.end,
        at: cue.at,
        journeyChapter: cue.key,
        index: cut.index,
        playing: running,
        rate: cue.speed,
        reference: cue.bolus?.time ?? '',
        entered: cue.bolus?.entered ?? '',
        target: path.pin.t,
        pulse: cue.route?.pulse.index ?? '',
        side: cue.route?.side ?? '',
      });
      if (running) {
        frame.moving = true;
        opts.refresh();
      }
    }
    return { open, hide, finish, command, before, draw, current: () => cue, pause: () => active?.pause() };
  }

  // Apply camera animation relative to the user's existing lens. Never
  // mutate the camera shared with a manual inspection or a subsequent run.
  function lens(view, shot) {
    if (!shot) return view;
    const { key, u } = shot;
    const rotation = {
      teeth: [-0.27, 0.25],
      chew: [-0.08, 0.075],
      swallow: [0.075, -0.03],
      gastric: [-0.14, 0.42],
      digest: [0.29, -0.3],
      blood: [-0.52, 0.1],
      tract: [0.41, 0.025],
      kidney: [0.13, -0.49],
      tube: [0.01, 0.28],
      jet: [0.15, -0.04],
      arrival: [0.14, -0.04],
      fill: [-0.04, -0.23],
      target: [-0.23, 0],
      passage: [0.14, -0.14],
    }[key];
    if (!rotation) return view;
    const w = smooth(u);
    const zoom =
      key === 'gastric'
        ? 0.97 + 0.12 * w
        : key === 'digest'
          ? 0.97 + 0.11 * w
          : key === 'blood'
            ? 0.95 + 0.14 * w
            : 1;
    return { ...view, yaw: view.yaw + mix(rotation[0], rotation[1], w), zoom: view.zoom * zoom };
  }
  function reach(view, w, h, pose, shot) {
    const q = smooth((shot.u - 0.105) / 0.71),
      v = {
        ...view,
        yaw: view.yaw - 1.43 * (1 - smooth(shot.u / 0.855)),
        pitch: view.pitch - 0.047 * (1 - q),
      };
    const head = S.GaitRig.point(pose.bones.subarray(16, 24), [0, 1.517, 0.042]);
    const point = lerp([0, 0.685, -0.1], lerp([0, 1.107, -0.306], head, 0.31), q);
    const [x, y] = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825).project(point);
    const scale = Math.min((w - 22) / mix(0.9, 0.427, q), (h - 22) / mix(1.494, 0.455, q));
    return {
      ...v,
      x: view.x + 0.795 / 2 - x,
      y: view.y + y - 1.825 / 2,
      zoom: (view.zoom * scale) / Math.min(w / 0.795, h / 1.825),
    };
  }
  S.JetTour = Object.freeze({ compile, session, markup, create, reach, lens, message });
})(globalThis.HWMStudio);
