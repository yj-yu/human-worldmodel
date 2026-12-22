/* State updates belong to this dialog. The only write to the main scene
 * is an explicit application of the body schedule. Journals, readings and
 * requested forecasts never enter the public URL or main application. */
(function (S) {
  'use strict';
  const V = S.TimelineView,
    I = S.TimelineSession,
    P = S.TimelinePlot;
  function create(dialog, st, data, actions) {
    const l = st.l,
      { t, at } = l,
      unit = V.min(t),
      icon = S.WorldView.icon;
    const root = dialog.querySelector('#ic-root'),
      $ = (k) => root.querySelector('#tl-' + k);
    const ic = (k) => root.querySelector('#ic-' + k),
      btn = (k) => root.querySelector('[data-ic="' + k + '"]');
    const text = (id, value) => {
      if ($(id).textContent !== String(value)) $(id).textContent = value;
    };
    const note = (id, value) => {
      text(id, value);
      $(id).hidden = !value;
    };
    const on = new AbortController(),
      { signal } = on;
    const session = I.create(st.result.current, st.assumed, st.minute, actions.analyze);
    const stage = S.IntakeStage.create(root, l, signal);
    const journal = S.TimelineJournal.create(
      root,
      l,
      session,
      {
        warn,
        open: (rows = true) => {
          choose('journal', rows);
        },
      },
      signal,
    );
    const personal = S.PersonalLab.create(
      root,
      l,
      session,
      {
        save: (...args) => actions.save(...args),
        open: () => choose('journal', false),
        resume: (data) => {
          if (session.review()) choose('journal', false);
          journal.resume(data);
        },
      },
      signal,
    );
    let v,
      s,
      page = data.feedback
        ? 'feedback'
        : data.training
          ? 'model'
          : data.local
            ? 'personal'
            : data.evidence
              ? 'study'
              : 'scene',
      key = data.training ? 'pulse' : 'glucose',
      band = true,
      offset = data.training ? 5 : 30,
      cursor = offset,
      partner = null,
      plot = null,
      run = null;
    let played = false,
      raf = 0,
      last = 0,
      resizing = 0,
      busy = false,
      serial = 0;
    const models = S.TimelineModels.create(
      root,
      l,
      session,
      {
        redraw: () => {
          if (page === 'model') draw(false);
        },
        seek: (delta) => move(delta),
        stop: () => {
          cancel();
          pause();
        },
        save: (...args) => actions.save(...args),
      },
      signal,
    );
    const feedback = S.FeedbackLab.create(root, l, actions, signal);
    const testing = () => page === 'model';
    const body = () => page === 'scene' || (testing() && !models.isJournal());
    const openTab = () => page === 'journal';
    const pressed = (k, state) => btn(k).setAttribute('aria-pressed', String(state));
    const time = (pos) => (body() ? at(s.run.start, s.at + pos) : at(v.stream.start, v.clock + pos));
    const validAt = (d) => Math.max(lo(), Math.min(hi(), d));
    const lo = () => Math.max(-(v.span || 120), body() ? -s.at : Math.min(0, 5 - v.clock));
    const hi = () => (v.a ? v.a.points.length * 5 : body() ? 120 : 0);
    const num = (x) => (x == null ? '—' : x.toFixed(2));
    function warn(code = '') {
      const box = ic('error');
      box.hidden = !code;
      box.textContent = code
        ? code === 'dose' && openTab()
          ? t(
              '식사 입력은 같은 5분당 탄수화물 150 g, 지방 60 g, 단백질 75 g까지입니다.',
              'Per start bin the limits are 150 g carbs, 60 g fat and 75 g protein.',
            )
          : V.message(l, code, actions.errorText)
        : '';
      if (code) box.scrollIntoView({ block: 'nearest' });
    }
    function pause() {
      cancelAnimationFrame(raf);
      raf = 0;
      btn('play').innerHTML = icon('play', 15);
      pressed('play', false);
      btn('play').setAttribute('aria-label', t('동작 재생', 'Play actions'));
    }
    function current() {
      if (!v || page === 'study') return;
      text('time', time(offset));
      text('offset', offset ? P.sign(offset) + unit : t('지금', 'Now'));
      $('scrub').value = offset;
      $('scrub').setAttribute('aria-valuetext', time(offset) + ' · ' + P.sign(offset) + unit);
      for (const d of [0, 15, 30, 60, 120]) {
        pressed('lead-' + d, d === offset);
        btn('lead-' + d).disabled = d > hi();
      }
      if (!v.a) return;
      if (v.pair) models.cursor(offset);
      plot?.move(offset);
      const future = offset > 0;
      const a = P.point(v, v.a, offset),
        b = P.point(v, v.b, offset);
      const value = future ? a?.[key] : P.history(v, offset, key);
      const other = future ? b?.[key] : null;
      text(
        'tag-a',
        future
          ? 'A · ' + (v.labels?.[0] ?? t('갱신 후', 'Updated'))
          : body()
            ? t('모의·입력', 'Input')
            : t('수신값', 'Reading'),
      );
      text(
        'tag-b',
        !future
          ? ''
          : v.labels
            ? 'B · ' + v.labels[1]
            : body()
              ? v.selected
                ? t('B · 생략', 'B · Omit')
                : v.compare === 'latest'
                  ? t('B · 측정 가림', 'B · No reading')
                  : s.plan
                    ? t('B · 계획 가림', 'B · Hidden')
                    : t('B · 계획 반영', 'B · Plan')
              : v.comparison === 'change'
                ? t('B · 갱신 전', 'B · Before')
                : v.b
                  ? 'B · #' + v.b.serial
                  : '',
      );
      text('tag-d', future ? 'A − B' : '');
      text('a', num(value));
      text('b', future ? num(other) : '');
      text(
        'd',
        value != null && other != null
          ? P.sign(Math.round((+num(value) - Number(num(other))) * 100) / 100)
          : future
            ? '—'
            : '',
      );
      text('unit', key === 'glucose' ? 'mg/dL' : 'bpm');
      const r = a?.[key + '_radius'];
      text(
        'limits',
        future && a
          ? 'A · 90%  ' + (value - r).toFixed(1) + ' – ' + (value + r).toFixed(1)
          : t('5분 구간', '5 min bin'),
      );
    }
    function move(amount, fast = false, dt = 0) {
      if (!v) return;
      cursor = validAt(amount);
      offset = validAt(Math.round(cursor / 5) * 5);
      current();
      if (body()) {
        const minute = Math.min(1441, s.at + cursor);
        stage.move(Math.floor(minute), minute % 1, fast, dt);
      }
    }
    function refresh() {
      if (page === 'study' || page === 'feedback' || page === 'personal' || !v) return;
      plot = P.plot($('plot'), v, key, band, l);
      current();
      if (body()) stage.draw();
    }
    function tick(ms) {
      if (!raf || signal.aborted) return;
      const dt = Math.min(0.14, (ms - last) / 1000);
      if (dt >= 0.024) {
        last = ms;
        const end = Math.min(1440, s.at + hi());
        const next = stage.advance(dt, end);
        if (next >= end) {
          pause();
          move(end - s.at);
          return;
        }
        move(next - s.at, true, dt);
      }
      raf = requestAnimationFrame(tick);
    }
    function play() {
      if (raf) {
        pause();
        move(offset);
        return;
      }
      if (!body() || document.hidden) return;
      if (cursor >= hi() || s.at + cursor >= 1440 || (cursor > 0 && !played)) move(testing() ? 0 : lo());
      played = true;
      stage.seek();
      last = performance.now();
      raf = requestAnimationFrame(tick);
      btn('play').innerHTML = icon('pause', 15);
      pressed('play', true);
      btn('play').setAttribute('aria-label', t('일시 정지', 'Pause'));
    }
    function scene() {
      if (run !== s.run || partner !== (v.partner || null)) {
        partner = v.partner || null;
        run = s.run;
        played = false;
        stage.update(run, '', partner);
      }
      const first = I.clock(run.start, 0),
        last = I.clock(run.start, 1440);
      const max = Math.min(
        last,
        Math.max(s.at, S.Dynamics.span(run.events) - ((run.start + S.Dynamics.span(run.events)) % 5)),
      );
      const now = $('now');
      now.min = first;
      now.max = max;
      now.value = s.at;
      now.setAttribute('aria-valuetext', time(0));
      text('issued', t('지금 ', 'Now ') + time(0));
      text('start', at(run.start, first));
      text('end', at(run.start, max));
      $('plan').checked = s.plan;
      $('mode').innerHTML = V.modes(l, s, v);
      $('mode').value = v.compare;
      const delta = v.selected ? v.clock - v.selected.action.start : null;
      note(
        'delay-label',
        delta == null ? '' : delta >= 0 ? delta + t('분 전', ' min ago') : -delta + t('분 뒤', ' min ahead'),
      );
      const entered = s.readings.some((x) => x != null);
      const named = entered
        ? t('현재 입력과 전신 모의 이력', 'Current inputs and simulated history')
        : t('전신 모의 이력', 'Simulated history');
      const warnings = [
        named,
        v.selected ? t('두 예측에 같은 센서값 사용', 'Same readings in A and B') : '',
        s.requested !== s.at ? t('가까운 5분 경계로 맞춤', 'Rounded to the nearest 5 min') : '',
        s.suggested ? t('문장 해석 확인 필요', 'Review inferred actions') : '',
        s.revision ? t('동작 수정 반영', 'Action edited') : '',
      ];
      text('basis', warnings.filter(Boolean).join(' · '));
      $('cgm').value = s.readings[0] ?? '';
      $('bpm').value = s.readings[1] ?? '';
      const actual = v.stream?.readings(v.clock);
      $('cgm').placeholder = actual ? num(actual[0]) : '—';
      $('bpm').placeholder = actual ? num(actual[1]) : '—';
      const focus = document.activeElement;
      const field = focus?.dataset.when,
        row = focus?.dataset.row;
      $('events').innerHTML = V.events(l, s, v, actions.assumption);
      if (field) root.querySelector(`[data-row="${row}"][data-when="${field}"]`)?.focus({ preventScroll: true });
      const omitted = v.ignored.map(({ e }) => l.eventName(e.kind));
      text(
        'notes',
        [
          t(
            '전신 시작 전 두 시간은 기준 혈당과 심박이 일정하다고 둡니다. 일지가 있는 것으로 가정합니다.',
            'The two hours before the scene assume constant baseline glucose and pulse and available diaries.',
          ),
          t(
            '센서 모델은 운동 종류와 지속 시간만 구별합니다. 식사 시간이 없으면 15분, 누락된 지방·단백질은 0 g으로 둡니다.',
            'The sensor model uses activity type and duration. Missing meal durations use 15 minutes. Missing fat or protein uses 0 g.',
          ),
          omitted.length ? t('전신 모의에만 반영 · ', 'Body simulation only · ') + omitted.join(', ') : '',
          t(
            '식사 시작 뒤에는 남은 양을 끝까지 반영합니다. 이후 계획을 가리면 다음 운동 구간은 입력하지 않습니다.',
            'Begun meals finish. Future activity bins are excluded when the plan is hidden.',
          ),
        ]
          .filter(Boolean)
          .join(' '),
      );
    }
    function draw(rows = true) {
      pause();
      s = session.state();
      models.show(testing());
      for (const k of Object.keys(V.tabs(t))) pressed('tab-' + k, k === page);
      ic('study').hidden = page !== 'study';
      $('personal').hidden = page !== 'personal';
      ic('work').hidden = page === 'study' || page === 'personal' || page === 'feedback';
      feedback.show(page === 'feedback');
      if (page === 'feedback') return;
      if (page === 'personal') {
        personal.draw();
        return;
      }
      if (page === 'study') {
        S.TimelineEvidence.render(root, l);
        return;
      }
      v = testing() ? models.draw(s, key) : body() ? session.view() : session.review();
      ic('body').hidden = !body();
      ic('prompt').hidden = !body();
      $('scene-controls').hidden = !body();
      $('journal').hidden = !openTab();
      $('archive').hidden = !openTab();
      btn('play').hidden = !body();
      btn('copy').hidden = !body() || testing();
      btn('apply').hidden = !body() || testing();
      btn('save').disabled = btn('copy').disabled = !v.stream;
      $('review').hidden = false;
      if (body()) scene();
      else if (openTab()) journal.render(key, rows);
      text('origin', time(0) + ' · ' + (key === 'glucose' ? 'mg/dL' : 'bpm'));
      for (const k of ['pulse', 'glucose']) pressed(k, key === k);
      pressed('band', band);
      $('chart').hidden = !v.a;
      if (!v.a) {
        for (const item of ['a', 'b', 'd', 'limits']) text(item, '');
      }
      btn('band').disabled = !v.a;
      $('mode').disabled = !v.a;
      note('blocked', v.warning ? V.message(l, v.warning, actions.errorText) : '');
      note(
        'warn',
        v.a
          ? V.warnings(
              t,
              [...new Set([...v.a.notes, ...(v.pair ? v.b.notes : [])])].filter(
                (k) =>
                  !k.startsWith('motion_') && !['local_model', 'local_training', 'synthetic_training'].includes(k),
              ),
            )
          : '',
      );
      $('scrub').min = lo();
      $('scrub').max = hi();
      const synthetic = v.stream?.simulatedThrough;
      text(
        'notice',
        body()
          ? testing()
            ? t(
                '가상 이력 · 비교 결과는 기록과 전신을 변경하지 않습니다.',
                'Simulated history · Previews leave journals and body settings unchanged.',
              )
            : t(
                '모의 연구용 · 적용하면 전신에 일정만 옮깁니다. 실행 취소 가능.',
                'Simulation · Only the schedule goes to the body. You can undo it.',
              )
          : synthetic
            ? t(
                '기록 시작부터 +' + synthetic + '분까지는 가상 이력입니다. 실제 관측과 구별하세요.',
                'The first ' + synthetic + ' minutes are simulated. Keep them separate from observations.',
              )
            : t(
                '개인 파일에는 측정값이 포함됩니다. 진단·치료에 사용할 수 없습니다.',
                'Personal files contain readings. No clinical use.',
              ),
      );
      if (openTab())
        note(
          'source',
          synthetic
            ? t(
                '전신 모의 이력 포함 · +' + synthetic + '분까지',
                'Simulated prefix · through +' + synthetic + ' min',
              )
            : t('개인 기록 · 출처 확인 필요', 'Local diary · check provenance'),
        );
      plot = P.plot($('plot'), v, key, band, l);
      move(offset);
    }
    function choose(next, rows = true) {
      if (next !== page) {
        journal.cancel();
        personal.cancel();
        offset = next === 'model' ? 5 : 30;
        if (next === 'model') {
          models.selectOrigin(page === 'journal' || page === 'personal');
          key = 'pulse';
        }
        if (next === 'journal' && !session.review()) {
          rows = true;
          if (session.view().stream) session.copy();
          else session.empty((session.state().run.start + session.state().at) % 1440);
        }
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
      }
      page = next;
      draw(rows);
    }
    function lock(state) {
      busy = state;
      root.setAttribute('aria-busy', String(state));
      for (const b of root.querySelectorAll('button[type="submit"]')) b.disabled = state;
      for (const k of ['save', 'apply', 'copy']) btn(k).disabled = state || (k !== 'apply' && !v?.stream);
    }
    function cancel() {
      if (!busy) return;
      session.cancel();
      serial++;
      lock(false);
    }
    async function submit(e) {
      e.preventDefault();
      if (busy) return;
      pause();
      warn();
      const form = e.target,
        id = ++serial;
      lock(true);
      try {
        if (form === ic('prompt')) {
          if (!(await session.prompt($('line').value)) || id !== serial || signal.aborted) return;
          offset = testing() ? 5 : 30;
          choose(testing() ? 'model' : 'scene');
        } else if (form === $('sensor')) {
          session.configure({ readings: ['cgm', 'bpm'].map((k) => ($(k).value ? $(k).valueAsNumber : null)) });
          draw();
        } else if (form === $('record')) {
          if (!(await journal.report()) || id !== serial || signal.aborted) return;
          journal.cancel();
          draw();
        } else if (form === $('action')) journal.post();
      } catch (e) {
        if (id === serial && !signal.aborted) warn(e.message);
      } finally {
        if (id === serial && !signal.aborted) lock(false);
      }
    }
    function command(k) {
      if (k === 'play') return play();
      if (k === 'home') return stage.reset();
      if (k.startsWith('layer-')) return stage.preset(k.slice(6));
      if (k.startsWith('tab-')) return choose(k.slice(4), false);
      if (k === 'weights' || k === 'save') {
        const weights = k === 'weights',
          content = weights ? S.ArrivalData.weights : v.stream.dump();
        const file = weights
          ? 'sensor_weights.json'
          : v.stream.simulatedThrough
            ? 'simulated-timeline.json'
            : 'private-timeline.json';
        return actions.save(new Blob([content], { type: 'application/json;charset=utf-8' }), file);
      }
      pause();
      if (k.startsWith('lead-')) return move(Number(k.slice(5)));
      if (k === 'glucose' || k === 'pulse') {
        key = k;
        draw(false);
        return;
      }
      if (k === 'band') {
        band = !band;
        draw(false);
        return;
      }
      if (k === 'reset') {
        $('line').value = '';
        session.reset();
        offset = 30;
        draw();
        return;
      }
      if (k === 'try') {
        $('line').value = V.hint(t);
        $('line').focus();
        return;
      }
      if (k === 'apply') return actions.apply(session.plan(s.at + cursor, key));
      if (k === 'clear') {
        session.configure({ readings: [null, null] });
        return draw();
      }
      if (k.startsWith('jump-')) {
        const { e } = s.events[Number(k.slice(5))];
        if (e.at - s.at > 120 || e.at - s.at < lo()) {
          session.configure({ at: e.at });
          offset = 0;
          draw();
        }
        move(e.at - session.state().at);
        return;
      }
      journal.command(k);
    }
    function changed(el) {
      if (['delay', 'lead', 'signal'].some((k) => el === $(k))) return S.TimelineEvidence.render(root, l);
      if (el.id?.startsWith('dx-')) return;
      if (el === $('future')) {
        session.policy(el.checked);
        draw(false);
        return;
      }
      if (!body()) return;
      if (el === $('now')) session.configure({ at: el.valueAsNumber });
      else if (el === $('mode')) session.configure({ compare: el.value });
      else if (el === $('plan')) session.configure({ plan: el.checked });
      else if (el.dataset.when) session.edit(+el.dataset.row, { [el.dataset.when]: el.valueAsNumber });
      else if (el === $('scrub')) {
        move(el.valueAsNumber);
        return;
      } else return;
      draw();
    }
    root.addEventListener(
      'click',
      (e) => {
        const target = e.target.closest('[data-ic]');
        if (!target || target.disabled) return;
        cancel();
        warn();
        try {
          command(target.dataset.ic);
        } catch (err) {
          warn(err.message);
        }
      },
      { signal },
    );
    root.addEventListener('submit', submit, { signal });
    root.addEventListener(
      'change',
      (e) => {
        if (e.target === $('file')) return;
        try {
          changed(e.target);
        } catch (err) {
          draw(false);
          warn(err.message);
        }
      },
      { signal },
    );
    root.addEventListener(
      'input',
      (e) => {
        if (e.target === $('file')) return;
        cancel();
        warn();
        if (e.target === $('scrub')) {
          pause();
          move(e.target.valueAsNumber, true);
        }
        if (e.target === $('now')) {
          pause();
          text('issued', t('지금 ', 'Now ') + at(s.run.start, e.target.valueAsNumber));
        }
      },
      { signal },
    );
    root.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' && e.target.dataset.when && !e.isComposing) {
          e.preventDefault();
          e.target.blur();
        }
      },
      { signal },
    );
    const area = $('plot');
    function select(e, fast) {
      if (plot) {
        pause();
        move(plot.at(e.clientX), fast);
      }
    }
    area.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isPrimary && plot) {
          area.setPointerCapture(e.pointerId);
          select(e, true);
        }
      },
      { signal },
    );
    for (const type of ['pointerup', 'pointermove'])
      area.addEventListener(
        type,
        (e) => {
          if (area.hasPointerCapture(e.pointerId)) select(e, type === 'pointermove');
        },
        { signal },
      );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) pause();
      },
      { signal },
    );
    const size = new ResizeObserver(() => {
      cancelAnimationFrame(resizing);
      resizing = requestAnimationFrame(() => {
        if (!signal.aborted) refresh();
      });
    });
    size.observe(ic('mesh'));
    size.observe(area);
    draw();
    if (data.text) {
      $('line').value = data.text;
      ic('prompt').requestSubmit();
    }
    return {
      dispose() {
        on.abort();
        serial++;
        pause();
        size.disconnect();
        cancelAnimationFrame(resizing);
        journal.dispose();
        stage.dispose();
        session.dispose();
        v = s = run = partner = plot = null;
      },
    };
  }
  S.TimelineLab = Object.freeze({ create });
})(globalThis.HWMStudio);
