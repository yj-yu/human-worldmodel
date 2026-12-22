/* All local edits are proposals. The only write to the simulator is
 * an explicit application of the checked physical schedule. */
(function (S) {
  'use strict';
  const V = S.IntakeView,
    P = S.IntakePlot,
    I = S.IntakeSession;
  const { f, m, signed } = V;
  function create(dialog, st, data, actions) {
    const l = st.l,
      { t, at } = l,
      root = dialog.querySelector('#ic-root');
    const $ = (id) => root.querySelector('#ic-' + id);
    const btn = (k) => root.querySelector('[data-ic="' + k + '"]');
    const stamp = (k, v) => {
      const n = $(k);
      if (n.textContent !== v) n.textContent = v;
    };
    const note = (k, v) => {
      stamp(k, v);
      $(k).hidden = !v;
    };
    const on = new AbortController(),
      { signal } = on;
    const session = I.create(st.result.current, st.assumed, st.minute, actions.analyze);
    const stage = S.IntakeStage.create(root, l, signal);
    const passage = S.PassageView.create(root, l, signal, {
      session,
      save: actions.save,
      seek: (m) => {
        pause();
        move(m);
      },
      redraw: (landing) => {
        cancel();
        render(false, false, landing);
      },
    });
    const repeat = S.RepeatView.create(root, t, signal, {
      save: actions.save,
      seek: (m) => {
        pause();
        move(m);
      },
    });
    const hint = $('line').placeholder;
    const applyLabel = btn('apply').innerHTML,
      baseLabel = root.querySelector('.ic-stamp span').innerHTML;
    const noteLabel = root.querySelector('.ic-footer p'),
      baseNote = noteLabel.textContent;
    const cap = () => (page === 'passage' || page === 'repeats' ? 60 : 120);
    let displayedPlan = '';
    let page = data.evidence ? 'study' : data.repeats ? 'repeats' : data.passage ? 'passage' : 'plan',
      gone = false,
      s,
      v,
      p,
      plot,
      peak = 0,
      time = data.repeats ? 60 : 0;
    let active = false,
      last = 0,
      animation = 0,
      request = 0,
      ready = false,
      draft = false;
    const min = t('분', ' min'),
      labels = V.labels(t);
    const amounts = (xs) => xs.map((x, i) => labels[i] + ' ' + m(x)).join(' · ') + ' g';
    const labelClock = (k) => at(s.start, s.origin + k);
    const cls = (k) => new RangeError(k);
    function warn(code = '') {
      note('error', code ? V.error(l, code, actions.errorText) : '');
      if (code) $('error').scrollIntoView({ block: 'nearest' });
    }
    function pause() {
      cancelAnimationFrame(animation);
      active = false;
      animation = 0;
      btn('play').innerHTML = S.WorldView.icon('play', 15);
      btn('play').setAttribute('aria-label', t('동작 재생', 'Play actions'));
      btn('play').setAttribute('aria-pressed', 'false');
    }
    function current() {
      if (page === 'study') return;
      const label = '+' + time + min;
      stamp('time', labelClock(time));
      stamp('offset', label);
      $('timebar').value = time;
      $('timebar').setAttribute('aria-valuetext', label + ' · ' + labelClock(time));
      if (page === 'repeats') return repeat.move(time);
      if (passage.ready) {
        passage.move(time);
        return;
      }
      plot?.move(time);
      if (p) {
        const a = p.a[time],
          b = p.b[time];
        stamp('a', f(a.value));
        stamp('b', f(b.value));
        stamp('delta', signed(a.value - b.value));
        stamp('intake', t('먹은 양 A · ', 'Intake A · ') + amounts(a.grams));
        if ($('assumptions').open) {
          const extra = p.revision?.[time].shift ?? 0;
          stamp(
            'terms',
            t('A 시작 ', 'A start ') +
              f(s.history.at(-1)) +
              ' · ' +
              t('이력과 시계 ', 'History and time ') +
              signed(a.drift) +
              ' · ' +
              a.byNutrient.map((x, i) => labels[i] + ' ' + signed(x)).join(' · ') +
              (p.revision ? ' · ' + t('보정 ', 'Correction ') + signed(extra) : '') +
              ' mg/dL',
          );
        }
        if (page === 'update' && p.u != null) {
          const row = p.revision?.[time];
          stamp(
            'innovation',
            row
              ? t('센서 보정 ', 'Sensor correction ') +
                  signed(row.shift) +
                  ' mg/dL · ' +
                  t('보정 전 ', 'Before ') +
                  f(row.logged) +
                  ' / ' +
                  f(row.first) +
                  ' mg/dL'
              : t('아직 센서 보정 없음 · ', 'No sensor correction · ') +
                  t('경계 예측 ', 'Boundary forecast ') +
                  f(p.first[p.u].value) +
                  ' mg/dL',
          );
        }
      } else {
        stamp('a', '');
        stamp('b', '');
        stamp('delta', '');
        stamp('intake', '');
        stamp('terms', '');
        stamp('innovation', '');
      }
    }
    function move(pos, quick = false, dt = 0) {
      const next = Math.min(cap(), Math.max(0, pos));
      time = Math.floor(next);
      current();
      stage.move(s.origin + time, next - time, quick, dt);
    }
    function tick(ms) {
      if (!active || gone) return;
      const dt = Math.min(0.14, (ms - last) / 1000);
      if (dt >= 0.024) {
        last = ms;
        const next = stage.advance(dt, s.origin + cap()) - s.origin;
        if (next >= cap()) {
          pause();
          move(cap());
          return;
        }
        move(next, true, dt);
      }
      animation = requestAnimationFrame(tick);
    }
    function play() {
      if (active) {
        pause();
        move(time);
        return;
      }
      if (time === cap()) move(0);
      stage.seek();
      last = performance.now();
      active = true;
      btn('play').innerHTML = S.WorldView.icon('pause', 15);
      btn('play').setAttribute('aria-label', t('일시 정지', 'Pause actions'));
      btn('play').setAttribute('aria-pressed', 'true');
      animation = requestAnimationFrame(tick);
    }
    function refreshPlot() {
      if (page === 'repeats') {
        plot = null;
        repeat.resize();
        return;
      }
      if (passage.ready) {
        plot = null;
        passage.resize();
        return;
      }
      plot = P.plot($('plot'), l, p, s.reading);
    }
    function compare() {
      const updates = page === 'update' && !!v.correction;
      p = page === 'passage' || page === 'repeats' ? null : P.compare(v, updates);
      $('compare').hidden = !p;
      $('against').hidden = updates;
      $('values').hidden = !p;
      $('plot').hidden = !p;
      $('mode').value = s.mode;
      $('tag-a').textContent = updates
        ? 'A · ' + t('두 번째까지', 'Through second')
        : 'A · ' + t('입력 일정', 'Your plan');
      $('tag-b').textContent = 'B · ' + (updates ? t('첫 섭취만', 'First only') : V.modes(t)[s.mode]);
      const q = V.notice(l, s, v);
      note('blocked', page === 'repeats' ? '' : q.msg);
      stamp('notes', q.notes);
      stamp('dose', t('총량 · ', 'Total · ') + amounts(updates ? S.IntakeModel.total(p.aa) : v.total));
      if (page !== 'repeats') btn('csv').disabled = !v.a;
      if (p) {
        peak = P.peak(p);
        btn('peak').disabled = !peak;
        btn('peak').textContent = peak
          ? t('최대 차이 ', 'Max gap ') + '+' + peak + min
          : t('같은 예측', 'Same path');
      }
      refreshPlot();
    }
    function past() {
      const k = {
        body: t('전신 모의', 'Simulated'),
        flat: t('일정한 가정값', 'Constant'),
        series: t('직접 입력', 'Local readings'),
      };
      stamp(
        'source',
        k[s.source] +
          ' · ' +
          s.history.filter(Number.isFinite).length +
          '/24 · ' +
          t('마지막 ', 'Last ') +
          f(s.history.at(-1)) +
          ' mg/dL' +
          (s.source === 'body' && s.origin < 120
            ? ' · ' + t('시작 이전 기준값 ', 'Baseline fill ') + (120 - s.origin) + min
            : ''),
      );
      $('spark').innerHTML = P.history(s.history);
      $('series').value =
        s.source === 'flat'
          ? String(s.history[23])
          : s.history.map((x) => (x == null ? '-' : String(m(x)))).join(' ');
    }
    function correction() {
      const ok = !!v.correction;
      $('update-fields').hidden = !ok;
      note('innovation', '');
      if (!ok) {
        stamp('pivot', t('두 번째 섭취가 필요합니다.', 'A second start is needed.'));
        stamp(
          'comment',
          t(
            '일정에서 첫 식사를 나누거나 섭취를 추가하세요. 두 번째 시작은 +5분 이후여야 하며 학습 입력 상한을 지켜야 합니다.',
            'Split the first meal or add one on Schedule. Use a second start at +5 or later within the study limits.',
          ),
        );
        return;
      }
      stamp('pivot', t('두 번째 시작 ', 'Second start ') + labelClock(v.second) + ' · +' + v.second + min);
      stamp('when', labelClock(v.u) + ' · ' + t('가정한 센서값', 'Assumed CGM'));
      $('reading').value = s.reading ?? '';
      $('innovation').hidden = false;
      stamp(
        'comment',
        t(
          'A는 두 번째까지, B는 첫 섭취만 사용합니다. 이후의 섭취는 전신에만 남습니다. 흰 점은 입력한 센서값입니다. 그 시점의 오차를 30분 시정수로 줄여 이후 두 경로에 더합니다. 음영은 다음 여섯 구간입니다.',
          'A uses the first two starts and B only the first. Later food stays on the body timeline. A white marker shows the entered CGM. Both paths add the residual after that point with a 30-minute decay constant. Shading covers up to six subsequent bins.',
        ) + (v.u > 90 ? t(' 120분에서 잘립니다.', ' Truncated at 120 minutes.') : ''),
      );
    }

    function editor() {
      const focus = document.activeElement,
        field = focus?.dataset.field ? focus.id : null;
      stamp('origin', 'A · ' + labelClock(0) + ' → ' + labelClock(120));
      $('gap').value = s.interval;
      $('entries').innerHTML = V.entries(s, l, actions.assumption);
      if (field) root.querySelector('#' + field)?.focus({ preventScroll: true });
      btn('add').disabled = s.meals.length + s.kept.length >= S.Dynamics.maxEvents;
      const listing = s.kept.map(({ e, notes }) =>
        [at(s.start, e.at), l.eventName(e.kind), l.eventLine(e), actions.assumption(notes, e.kind, l)]
          .filter(Boolean)
          .join(' '),
      );
      note('kept', listing.length ? t('전신에 유지 · ', 'Kept in body · ') + listing.join(' / ') : '');
      note('issue', v.issue ? V.error(l, v.issue, actions.errorText) : '');
      btn('apply').disabled = !v.events || draft;
    }
    function render(rebuild = true, edit = true, landing) {
      if (gone) return;
      pause();
      s = session.state();
      v = session.view();
      for (const k of Object.keys(V.tabs(t))) btn('tab-' + k).setAttribute('aria-pressed', k === page);
      root.dataset.page = page;
      const paired = page === 'repeats';
      $('study').hidden = page !== 'study';
      $('work').hidden = page === 'study';
      $('repeats').hidden = $('repeats-tools').hidden = !paired;
      $('line').placeholder = paired ? t('혈당 100 초코파이 두 개 먹기', 'CGM 100 eat 50 g of carbs') : hint;
      repeat.setup(v, paired, s);
      if (page === 'study') {
        ready = false;
        return;
      }
      $('edits').hidden = page !== 'plan';
      $('past').hidden = page !== 'past';
      $('update').hidden = page !== 'update';
      const showing = page === 'passage';
      $('timebar').max = cap();
      $('passage').hidden = $('passage-tools').hidden = !showing || !!v.warning;
      $('assumptions').hidden = $('amounts').hidden = showing || paired;
      passage.setup(s, v, showing);
      const branch = passage.current;
      btn('apply').innerHTML = branch
        ? S.WorldView.icon('group', 15) + t('B 일정으로 전신 보기', 'Open B in body')
        : applyLabel;
      root.querySelector('.ic-stamp span').innerHTML = branch
        ? 'B &nbsp; / &nbsp; ' + t('중단 후 전신 모의', 'Stopped intake')
        : paired
          ? t('공통 일정 · 전신 모의', 'Shared plan · Body')
          : baseLabel;
      noteLabel.textContent = branch
        ? t(
            'B의 중단된 음식 일정만 적용합니다. 센서 가정값과 경로는 저장하지 않습니다.',
            'Only the interrupted B schedule is applied. Sampled and entered readings stay in this dialog.',
          )
        : paired
          ? t(
              '일정만 전신에 적용합니다. CSV에는 두 날의 센서 예측이 들어갑니다.',
              'Only the shared plan enters the body. CSV includes the two sensor forecasts.',
            )
          : baseNote;
      const identity = JSON.stringify([s.start, s.origin, v.issue, branch?.trial.after.events ?? v.events]);
      if (rebuild || identity !== displayedPlan) {
        stage.update(branch?.trial.after ?? session.body(), v.issue ? V.error(l, v.issue, actions.errorText) : '');
        displayedPlan = identity;
      }
      if (edit || !ready) editor();
      past();
      correction();
      compare();
      move(landing?.() ?? time);
      ready = true;
    }
    function replaceTab(next) {
      page = next;
      if (next === 'repeats') time = 60;
      if (next === 'update' && v?.u != null) time = Math.min(120, v.u + 30);
      render(false, false);
      dialog.querySelector('.w-dialog-body').scrollTop = 0;
    }
    function working(value) {
      draft = value;
      root.setAttribute('aria-busy', value);
      root.querySelector('button[type="submit"]').disabled = value;
      btn('apply').disabled = value || !session.view()?.events;
    }
    async function propose() {
      const value = $('line').value;
      const id = ++request;
      warn();
      pause();
      working(true);
      try {
        const route = I.request(value);
        const input =
          route?.passage || (!route && page === 'passage')
            ? S.PassageView.extract(route?.text ?? value)
            : { text: value };
        const proposal = input.prefix && !input.text ? session.state() : await session.prompt(input.text);
        if (!proposal || gone || request !== id) return;
        if (input.prefix) passage.stage(input.prefix);
        if (route?.repeats) page = 'repeats';
        else if (route?.passage) page = 'passage';
        else if (page !== 'passage' && page !== 'repeats') page = 'plan';
        time = input.prefix
          ? 5 * input.prefix.length
          : page === 'repeats'
            ? 60
            : Math.min(120, session.state().meals[0]?.at ?? 0);
        render();
      } catch (e) {
        if (id === request && !gone) warn(e.message);
      } finally {
        if (!gone && id === request) working(false);
      }
    }
    function cancel() {
      request++;
      session.cancel();
      working(false);
    }
    function change(el) {
      if (el.id === 'ic-timebar') return;
      if (!el.dataset.field && !['ic-mode', 'ic-gap'].includes(el.id)) return;
      warn();
      pause();
      cancel();
      try {
        if (el.id === 'ic-mode') {
          session.configure({ mode: el.value });
          render(false, false);
          return;
        }
        if (!el.value.trim() || !el.validity.valid)
          throw cls(
            el.id === 'ic-gap' ? 'offset' : { duration: 'eating', at: 'offset' }[el.dataset.field] || 'quantity',
          );
        const x = el.valueAsNumber;
        if (el.id === 'ic-gap') {
          session.configure({ interval: x });
          render(false, false);
          return;
        }
        const i = Number(el.dataset.i),
          k = el.dataset.field;
        if (k === 'weight') session.weight(i, x);
        else session.edit(i, { [k]: x });
        if (k === 'at') time = x;
        render();
      } catch (e) {
        warn(e.message);
        if (el.dataset.field) {
          const a = s.meals[Number(el.dataset.i)],
            k = el.dataset.field;
          el.value = k === 'weight' ? a.items[0].grams : m(a[k] ?? 0);
        } else if (el.id === 'ic-gap') el.value = s.interval;
      }
    }
    function command(key) {
      warn();
      if (key === 'play') return play();
      if (key.startsWith('layer-')) return stage.preset(key.slice(6));
      if (key === 'home') return stage.reset();
      if (key.startsWith('tab-')) return replaceTab(key.slice(4));
      if (key === 'csv' && page === 'repeats') {
        const output = repeat.csv();
        if (output) actions.save(new Blob([output], { type: 'text/csv;charset=utf-8' }), 'repeat-forecasts.csv');
        return;
      }
      if (key === 'csv' && passage.ready)
        return actions.save(new Blob([passage.csv()], { type: 'text/csv;charset=utf-8' }), 'sensor-visits.csv');
      if (key === 'csv')
        return actions.save(new Blob([session.csv()], { type: 'text/csv;charset=utf-8' }), 'intake-paths.csv');
      pause();
      if (key === 'peak') return move(peak);
      if (key.startsWith('jump-')) return move(s.meals[Number(key.slice(5))].at);
      if (key === 'apply') return actions.apply(passage.plan(session.plan(time)));
      cancel();
      try {
        if (key === 'history' || key === 'resetHistory') {
          if (key === 'history') session.history($('series').value);
          else session.resetHistory();
          render(false, false);
          return;
        }
        if (key === 'correct' || key === 'clear') {
          session.configure({ reading: key === 'correct' ? $('reading').valueAsNumber : null });
          if (time <= v.u) time = Math.min(120, v.u + 30);
          render(false, false);
          return;
        }
        const [what, index] = key.split('-'),
          i = Number(index);
        if (key === 'add') {
          session.add();
          time = session.state().meals.at(-1).at;
        } else if (what === 'remove') session.remove(i);
        else if (what === 'split') {
          session.divide(i);
          time = session.state().meals[i + 1].at;
        } else if (what === 'numeric') session.numeric(i);
        else if (key === 'reset') {
          page = 'plan';
          session.reset();
          time = 0;
          $('line').value = '';
          stage.reset();
        } else return;
        render();
        if (key === 'add') $('at-' + (s.meals.length - 1))?.focus();
        else if (what === 'split') $('at-' + (i + 1))?.focus();
        else if (what === 'numeric') $('amount-' + i)?.focus();
        else if (what === 'remove') btn('add').focus({ preventScroll: true });
      } catch (e) {
        warn(e.message);
      }
    }
    function select(e) {
      if (!plot) return;
      pause();
      move(plot.toTime(e.clientX), e.type !== 'pointerup');
    }
    $('plot').addEventListener(
      'pointerdown',
      (e) => {
        if (e.isPrimary && plot) {
          $('plot').setPointerCapture(e.pointerId);
          select(e);
        }
      },
      { signal },
    );
    $('plot').addEventListener(
      'pointermove',
      (e) => {
        if ($('plot').hasPointerCapture(e.pointerId)) select(e);
      },
      { signal },
    );
    $('plot').addEventListener(
      'pointerup',
      (e) => {
        if ($('plot').hasPointerCapture(e.pointerId)) select(e);
      },
      { signal },
    );
    $('assumptions').addEventListener(
      'toggle',
      () => {
        if (!gone && ready) current();
      },
      { signal },
    );
    $('prompt').addEventListener(
      'submit',
      (e) => {
        e.preventDefault();
        propose();
      },
      { signal },
    );
    root.addEventListener(
      'click',
      (e) => {
        const target = e.target.closest('[data-ic]');
        if (target && !target.disabled) command(target.dataset.ic);
      },
      { signal },
    );
    root.addEventListener(
      'change',
      (e) => {
        if (e.target === $('timebar')) move(time);
        else change(e.target);
      },
      { signal },
    );
    root.addEventListener(
      'input',
      (e) => {
        if (e.target === $('timebar')) {
          pause();
          move(e.target.valueAsNumber, true);
        } else if (draft) cancel();
      },
      { signal },
    );
    root.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        if (e.target === $('reading')) {
          e.preventDefault();
          command('correct');
        } else if (e.target.dataset.field || e.target === $('gap')) {
          e.preventDefault();
          e.target.blur();
        }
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
    let resizeId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(resizeId);
      resizeId = requestAnimationFrame(() => {
        if (gone || !ready) return;
        refreshPlot();
        current();
        stage.draw();
      });
    });
    ro.observe($('mesh'));
    ro.observe($('plot'));
    ro.observe($('passage'));
    ro.observe($('repeats'));
    if (data.text) $('line').value = data.text;
    render();
    if (data.text) propose();
    return {
      dispose() {
        gone = true;
        pause();
        on.abort();
        ro.disconnect();
        cancelAnimationFrame(resizeId);
        stage.dispose();
        session.dispose();
      },
    };
  }
  S.IntakeLab = Object.freeze({ create });
})(globalThis.HWMStudio);
