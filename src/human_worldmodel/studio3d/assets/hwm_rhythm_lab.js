/* A forkable short view into the active walk. It never changes the parent
 * schedule. Main state, manual entries, and reported study means are separate. */
(function (S) {
  'use strict';
  const R = S.Rhythm,
    V = S.RhythmView,
    E = S.RhythmEvidence,
    L = S.RhythmLanguage;
  const num = (x, n = 3) => Number(x.toFixed(n));
  function create(dialog, st, data, save) {
    const { t } = st.l,
      root = dialog.querySelector('#rh-root'),
      controller = new AbortController(),
      { signal } = controller;
    const $ = (k) => root.querySelector('#rh-' + k),
      button = (k) => root.querySelector(`[data-rh="${k}"]`);
    const press = (k, value) => button(k)?.setAttribute('aria-pressed', String(value));
    const text = (k, v) => {
      const el = $(k);
      if (el.textContent !== v) el.textContent = v;
    };
    const on = (el, k, fn) => el.addEventListener(k, fn, { signal });
    const keys = S.RhythmData.model.channels;
    const allowMotion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let mode = 'scene',
      moving = false,
      now = 0,
      last = 0,
      raf = 0,
      frame = 0,
      comparing = true;
    let walk,
      history = [],
      loaded = -1,
      adjusting = false,
      selected = 'q';
    let script = { changes: [{ at: 0, steps: 5 }], speed: null, custom: null };
    const stage = S.RhythmScene.create(root, t, signal, () => draw());
    const plot = S.RhythmPlot.create(root, t, signal, (f) => seek(f * walk.plan.duration));
    const names = V.names(t),
      units = V.units(t);
    function error(key = '') {
      $('error').hidden = !key;
      if (!key) return;
      const messages = {
        length: t('최대 480자, 16개 지시까지 입력할 수 있습니다.', 'Up to 480 characters and 16 commands.'),
        speed: t(
          '속도는 문장 처음에 한 번만 2.8–4.4 km/h로 입력하세요.',
          'Enter a single speed from 2.8 to 4.4 km/h at the start.',
        ),
        steps: t('한 호흡당 3–8걸음을 입력하세요.', 'Use 3–8 steps per breath.'),
        time: t(
          '변경 시점을 순서대로 입력하세요. 마지막 변경 시각은 120초 미만입니다.',
          'Give each switch a later time, before 120 s.',
        ),
      };
      text(
        'error',
        messages[key] ??
          t('한 가지 속도로 걸을 때의 지시만 입력하세요. 예시 — ', 'Enter cues for one walking speed. Try “') +
            V.intro(t) +
            t('', '”.'),
      );
    }
    function prep(next) {
      const base = R.walking(st, next.speed, next.custom);
      const cadence = next.sync?.cadence ?? base.cadence;
      if (next.sync) base.item.cadence = cadence;
      const plan = R.program(base.free, cadence, next.changes, next.sync?.origin, base.cadence);
      const ceiling = Math.max(...plan.segments.map((s) => s.c.depth)) * 1.035;
      return { ...base, plan, ceiling };
    }
    const current = () => walk.plan.at(now);
    function revision(next, time = now, remember = true) {
      const ready = prep(next);
      if (remember) {
        history.push({ script, now });
        if (history.length > 50) history.shift();
      }
      error();
      script = next;
      $('text').value = script.prompt ?? '';
      walk = ready;
      now = Math.min(walk.plan.duration, Math.max(0, time));
      loaded = -1;
      $('position').max = walk.plan.duration;
      $('speed').value = walk.speed;
      $('speed').disabled = walk.custom || !!next.sync;
      $('link').hidden = !next.sync;
      text(
        'linked',
        next.sync
          ? next.sync.at +
              ' s · ' +
              next.sync.label +
              ' · ' +
              next.sync.cadence.toFixed(2) +
              ' ' +
              units.cadence +
              (next.changes.length > 1 ? t(' · 지시 변경 모의', ' · Edited commands') : '')
          : '',
      );
      text('length', walk.plan.duration + ' s');
      text('km', walk.speed.toFixed(1) + ' km/h');
      const origin = walk.custom
        ? t('직접 입력', 'Manual')
        : walk.live
          ? t('현재 보행', 'Active walk')
          : t('모의 보행 5분', 'Walk at 5 min');
      text(
        'free',
        (next.sync ? t('기준 · ', 'Baseline · ') : '') +
          origin +
          ' · ' +
          walk.cadence.toFixed(1) +
          ' ' +
          units.cadence,
      );
      button('undo').disabled = !history.length;
      button('hold').disabled = script.changes.length === 1;
      press('hold', comparing && script.changes.length > 1);
      $('tags').innerHTML = script.changes
        .map(({ at, steps }, i) => V.b('at-' + i, num(at) + ' s · ' + num(steps) + t('걸음', ' steps')))
        .join('');
      $('feedback').reset();
      text('contrast', '');
      draw(adjusting);
    }
    function segment(s) {
      loaded = s.i;
      const { steps, mean, outside, interpolated } = s.c;
      $('steps').value = steps;
      text('n', String(num(steps)));
      for (const k of S.RhythmData.model.steps) press('step-' + k, k === steps);
      for (const [i] of script.changes.entries()) press('at-' + i, s.i === i);
      if (document.activeElement !== $('next'))
        $('next').value = steps > 5 ? Math.max(3, num(steps - 2, 1)) : Math.min(8, num(steps + 2, 1));
      text(
        'cue',
        t('목표 리듬  ', 'Cue  ') +
          (s.c.hz * 60).toFixed(1) +
          ' ' +
          units.b +
          '  ·  ' +
          Math.round(s.c.depth) +
          ' mL' +
          t(' 표시', ' shown'),
      );
      for (const k of [...keys, 'v']) text('m-' + k, mean[k].toFixed(V.digits(k)));
      const prompts = [];
      if (outside.length) {
        const items = outside.map((k) => (k === 'frequency' ? t('신호 주파수', 'frequency') : names[k]));
        prompts.push(t('관찰 범위 밖 · ', 'Outside range · ') + items.join(', '));
      }
      if (interpolated) prompts.push(t('걸음 수 보간', 'Interpolated cue'));
      if (!prompts.length) prompts.push(t('일정한 지시에서의 평균 추정', 'Steady command estimate'));
      text('range', prompts.join(' · '));
      $('range').classList.toggle('rh-warn', !!outside.length);
      const scope = [
        script.sync && script.sync.key !== 'arbitrary'
          ? t(
              '시작 리듬은 안내 신호에서 가져왔습니다. 발 위치와 공기량은 모의값입니다.',
              'Cue phase sets the initial rhythm. Foot position and volume are simulated.',
            )
          : t(
              '가상의 시점에서 시작합니다. 공개 자료에서 이 방식의 가슴 움직임 방향 일치율은 48.73%였습니다.',
              'Synthetic starting phase. Belt direction agreement in the public study was 48.73% with this start.',
            ),
        t('전신과 폐는 각각 끌어 회전합니다.', 'Drag each view to rotate.'),
        t('폐의 유량과 리듬 전환은 연구용 모의입니다.', 'Airflow and cue changes are simulated.'),
        walk.ceiling / 1.035 > 2500
          ? t('전신은 2.5 L, 확대는 3 L에서 표시를 제한합니다.', 'Body motion caps at 2.5 L, detail at 3 L.')
          : '',
      ];
      text('scope', scope.filter(Boolean).join(' '));
    }
    function draw(quick = false) {
      if (signal.aborted || mode !== 'scene' || !walk) return;
      const s = current();
      if (loaded !== s.i) segment(s);
      const active = now > 0 && now < R.maxDuration - 0.001;
      button('change').disabled = now >= R.maxDuration - 0.001;
      text(
        'switch',
        active
          ? t('이 시점 뒤의 지시를 교체합니다.', 'Replaces commands from here.')
          : now === 0
            ? t('곡선에서 바꿀 시점을 고르세요.', 'Pick a time on the curve to switch.')
            : t('끝에 도달했습니다.', 'At the end.'),
      );
      $('position').value = now;
      text('time', now.toFixed(2) + ' s');
      text('count', s.state.steps.toFixed(1));
      text('step', t('걸음', 'steps'));
      text('ml', String(Math.round(s.volume)));
      text(
        'direction',
        Math.abs(s.flow) < 3
          ? t('팽창량', 'Expansion')
          : s.flow > 0
            ? t('들숨 · 팽창량', 'Inhale · expansion')
            : t('날숨 · 팽창량', 'Exhale · expansion'),
      );
      text('flow', (s.flow > 5 ? '+' : '') + (Math.abs(s.flow) < 5 ? 0 : s.flow / 1000).toFixed(2));
      plot.draw(walk, s, comparing);
      stage.draw(walk, s, moving || quick);
    }
    function tick(ts) {
      raf = 0;
      if (!moving || signal.aborted) return;
      const dt = last ? Math.max(0, Math.min(0.32, (ts - last) / 1000)) : 0;
      last = ts;
      const rate = { normal: 1, half: 0.5, quarter: 0.25, twice: 2 }[$('rate').value];
      now = Math.min(walk.plan.duration, now + dt * rate);
      if (now >= walk.plan.duration) {
        play(false);
        draw();
        return;
      }
      draw();
      raf = requestAnimationFrame(tick);
    }
    function play(value) {
      moving = value;
      dialog.classList.toggle('rh-playing', value);
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      if (value) {
        if (now >= walk.plan.duration) now = 0;
        raf = requestAnimationFrame(tick);
      }
      const label = value ? t('일시 정지', 'Pause') : t('동작 재생', 'Play motion');
      const el = button('play');
      el.title = label;
      el.setAttribute('aria-label', label);
      el.innerHTML = S.WorldView.icon(value ? 'pause' : 'play', 17);
      press('play', value);
    }
    function seek(t, quick = false) {
      play(false);
      now = Math.min(walk.plan.duration, Math.max(0, t));
      draw(quick);
    }
    function submit(raw, init = false) {
      try {
        const parsed = L.parse(raw);
        const { append, speed } = parsed;
        const changes = append ? L.edit(script.changes, now, parsed.changes) : parsed.changes;
        const next = {
          changes,
          speed: speed ?? script.speed,
          custom: speed == null ? script.custom : null,
          sync: append && now > 0 && speed == null ? script.sync : null,
          prompt: append ? '' : raw,
        };
        revision(next, append ? now : 0, !init);
        play(allowMotion());
        draw();
        return true;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        error(e.message);
        return false;
      }
    }
    function displayResults(k) {
      selected = k;
      for (const key of [...keys, 'v']) press('metric-' + key, key === k);
      $('results').innerHTML = E.capture(t, k);
    }
    function baseline() {
      const currentInput = { ...walk.free, cadence: walk.cadence };
      for (const k of ['cadence', ...keys]) $('base-' + k).value = num(currentInput[k], 4);
      const label = walk.custom
        ? t('직접 입력한 평균입니다.', 'These are your entered averages.')
        : walk.live
          ? t('현재 전신 시계의 보행 상태입니다.', 'Using the active minute of the body clock.')
          : t(
              '현재 전신의 설정으로 별도 평지 보행을 모의한 5분 시점입니다.',
              'Using minute five of a separate level walk with the current body profile.',
            );
      text(
        'base-note',
        label +
          ' ' +
          t(
            '연구에서는 자유롭게 걸은 120–240초 평균을 사용했습니다. 기준을 직접 고정하면 속도 슬라이더가 잠깁니다.',
            'The study used free-walking averages at 120–240 s. Manual values lock the speed slider.',
          ),
      );
      $('estimates').innerHTML = E.baseline(t, walk, current());
      text('contrast', '');
    }
    function detach() {
      history = history.filter((v) => !v.script.sync);
      if (script.sync) {
        play(false);
        revision({ ...script, sync: null }, 0, false);
      }
      button('undo').disabled = !history.length;
    }
    function attach(sync) {
      play(false);
      revision({ ...script, changes: [{ at: 0, steps: sync.steps }], prompt: '', sync }, 0);
      page('scene');
      button('play').focus({ preventScroll: true });
    }
    S.RhythmRecord.create($('record'), t, signal, attach, detach);
    function page(value) {
      mode = value;
      if (value !== 'scene') play(false);
      for (const k of ['scene', 'baseline', 'record', 'evidence']) {
        press(k, value === k);
        $(k === 'scene' ? 'live' : k).hidden = value !== k;
      }
      if (value === 'evidence') {
        if (!$('results')) $('evidence').innerHTML = E.evidence(t);
        displayResults(selected);
      } else if (value === 'baseline') baseline();
      else draw();
      dialog.querySelector('.w-dialog-body').scrollTop = 0;
    }
    function adjust(k, value, remember = true) {
      play(false);
      const step = k === 'steps';
      const changes = step
        ? script.changes.map((v, i) => (i === current().i ? { ...v, steps: value } : v))
        : script.changes;
      revision(
        {
          ...script,
          sync: step && current().i > 0 ? script.sync : null,
          changes,
          prompt: '',
          speed: step ? script.speed : value,
        },
        now,
        remember,
      );
    }
    on(root, 'submit', (e) => {
      e.preventDefault();
      const row = (g) => Object.fromEntries(keys.map((k) => [k, $(g + '-' + k).valueAsNumber]));
      if (e.target === $('prompt')) submit($('text').value);
      if (e.target === $('inputs')) {
        revision({ ...script, custom: { ...row('base'), cadence: $('base-cadence').valueAsNumber } });
        page('scene');
      }
      if (e.target === $('feedback'))
        $('contrast').innerHTML = E.feedback(t, walk, current(), $('extra').value, row('early'));
    });
    on($('feedback'), 'input', () => text('contrast', ''));
    on($('position'), 'input', (e) => seek(e.target.valueAsNumber, true));
    on($('position'), 'change', () => draw());
    on($('text'), 'focus', () => {
      if (moving) {
        play(false);
        draw();
      }
    });
    on($('next'), 'focus', () => {
      if (moving) {
        play(false);
        draw();
      }
    });
    for (const k of ['steps', 'speed']) {
      on($(k), 'input', (e) => {
        const remember = !adjusting;
        adjusting = true;
        adjust(k, e.target.valueAsNumber, remember);
      });
      on($(k), 'change', () => {
        adjusting = false;
        draw();
      });
    }
    on(root, 'click', (e) => {
      const k = e.target.closest('[data-rh]')?.dataset.rh;
      if (!k) return;
      if (['scene', 'record', 'evidence', 'baseline'].includes(k)) page(k);
      else if (k === 'check-local') page('record');
      else if (k === 'see-study') page('evidence');
      else if (k === 'unlink') detach();
      else if (k === 'forget' || k === 'follow') return;
      else if (k === 'edit') page('baseline');
      else if (k === 'play') {
        play(!moving);
        draw();
      } else if (k === 'restart') seek(0);
      else if (k === 'hold') {
        comparing = !comparing;
        press('hold', comparing);
        draw();
      } else if (k === 'download') {
        save(
          new Blob([JSON.stringify(S.RhythmData.model) + '\n'], { type: 'application/json' }),
          'hwm-rhythm-1.json',
        );
      } else if (k === 'clear') {
        $('feedback').reset();
        text('contrast', '');
      } else if (k === 'restore') {
        revision({ ...script, custom: null });
        baseline();
      } else if (k === 'undo' && history.length) {
        const entry = history.pop();
        play(false);
        revision(entry.script, entry.now, false);
      } else if (k === 'change') {
        const steps = $('next').valueAsNumber;
        if (!$('next').checkValidity() || !Number.isFinite(steps)) {
          error('steps');
          return;
        }
        try {
          const at = Math.round(now * 1000) / 1000;
          const changes = L.edit(script.changes, at, [{ at: 0, steps }]);
          revision({ ...script, sync: at > 0 ? script.sync : null, changes, prompt: '' }, at);
          play(allowMotion());
          draw();
        } catch (ex) {
          if (!(ex instanceof RangeError)) throw ex;
          error(ex.message);
        }
      } else if (k.startsWith('at-')) seek(script.changes[Number(k.slice(3))].at);
      else if (k.startsWith('step-')) adjust('steps', Number(k.slice(5)));
      else if (k.startsWith('metric-')) displayResults(k.slice(7));
      else stage.set(k);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden && moving) {
        play(false);
        draw();
      }
    });
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => draw());
    });
    observer.observe($('scene'));
    observer.observe($('rail'));
    if (data.record) mode = 'record';
    else if (data.evidence) mode = 'evidence';
    else if (!data.text) play(allowMotion());
    else play(false);
    revision(script, 0, false);
    if (data.text) {
      $('text').value = data.text;
      submit(data.text, true);
    }
    page(mode);
    return {
      dispose() {
        controller.abort();
        observer.disconnect();
        cancelAnimationFrame(frame);
        cancelAnimationFrame(raf);
        stage.dispose();
      },
    };
  }
  S.RhythmLab = Object.freeze({ create });
})(globalThis.HWMStudio);
