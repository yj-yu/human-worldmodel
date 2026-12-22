/* A local transport lab. Only an explicit Apply command sends edited
 * settings, void events or the clock back to the whole body. The study
 * clock and sensor thought experiment never enter those actions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    D = S.Dynamics,
    P = S.Pathway,
    A = S.PathwayStage,
    H = S.PathwayPanels;
  const { button, strip, num, short, title, unit, field } = H;
  const tool = (key, icon, name) =>
    button(key, V.icon(icon, 17), 'aria-label="' + name + '" title="' + name + '"');
  const bodyMetric = {
    stomach: 'gut',
    intestine: 'gut',
    systemic: 'glucose',
    glucose: 'glucose',
    insulin: 'insulin',
    kidney: 'glucoseLoss',
    transit: 'bladder',
    bladder: 'bladder',
  };
  function markup({ t }) {
    const modes = [t('전체', 'All'), t('소화', 'Gut'), t('혈류', 'Blood'), t('요로', 'Urinary')];
    const tabs = [
      t('이동량', 'Fluxes'),
      t('신장 설정', 'Kidney'),
      t('학습 모델', 'Learning'),
      t('추적 실험', 'Tracers'),
    ];
    const pose = t(
      '드래그 또는 방향키로 회전, Shift로 이동, +와 −로 확대와 축소, Home으로 초기화',
      'Drag or use arrows to rotate. Shift to pan. + and − to zoom. Home resets.',
    );
    return `<div id="w-pathway">
  <section class="pf-display">
    <header class="pf-toolbar">${strip('mode', modes)}
      <div class="pf-strip pf-style">
        ${tool('delta', 'chart', t('비교 기준과의 차이', 'Color by change from reference'))}
        ${tool('tracers', 'pulse', t('경로 표시', 'Flow paths'))}
        ${tool('motion', 'pause', t('흐름 애니메이션', 'Animate flow cues'))}
        ${tool('labels', 'tag', t('수치 표시', 'Quantity labels'))}
      </div>
    </header>
    <div class="pf-space">
      <div id="pf-model" class="pf-geometry" role="img" tabindex="0" aria-label="${pose}" title="${pose}"></div>
      <canvas class="pf-glass" aria-hidden="true"></canvas>
      ${A.order.map((k) => `<button type="button" class="pf-point" data-pf-point="${k}" style="--pin:${A.color[k]}"><span>${title(t, k)}</span><b></b> <small>${unit(k)}</small></button>`).join('')}
    </div>
    <div class="pf-caption"><span id="pf-hit"></span><div class="pf-strip">
      ${tool('reset', 'reset', t('시점 복원', 'Reset view'))}${tool('plus', 'add', t('확대', 'Zoom in'))}${tool('minus', 'remove', t('축소', 'Zoom out'))}
      ${tool('pan', 'hand', t('끌어서 이동', 'Pan'))}${tool('back', 'rotate', t('반대편으로', 'Reverse view'))}
    </div></div>
    <div class="pf-playback">
      ${tool('prev', 'back', t('5분 전', 'Back 5 min'))}${tool('play', 'play', t('시간 재생', 'Play timeline'))}${tool('next', 'forward', t('5분 뒤', 'Ahead 5 min'))}
      <output id="pf-time"></output>
      <select aria-label="${t('사건으로 이동', 'Jump to event')}" id="pf-event"></select>
    </div>
    <input id="pf-minute" type="range" min="0" step="1" aria-label="${t('몸의 시각', 'Body clock')}">
    <div class="pf-bottom">
      <span id="pf-path-hint"></span>
      <label>${t('배뇨 비율', 'Void fraction')} <input id="pf-fraction" type="number" min="1" max="100" step="1" value="100" required> %</label>
      ${button('void', t('지금 배뇨', 'Void here'))}
    </div>
  </section>
  <section class="pf-analysis">
    ${strip('tab', tabs)}
    <div id="pf-results" tabindex="0">
      <div id="pf-toggle-fit" hidden><label class="pf-toggle"><input id="pf-learn-body" type="checkbox">${t('3D에서 학습 계수 시험', 'Try fitted coefficients in 3D')}</label>
      <small>${t('현재 전신 일정에서 고정식과 비교합니다. 시험용이며 전신에 저장되지 않습니다.', 'Compare against the fixed model on this schedule. This probe cannot be saved to the body.')}</small></div>
      <div id="pf-sheet"></div>
    </div>
    <div id="pf-error" role="alert" hidden></div>
    <div class="pf-deliver"><div><b id="pf-status"></b><small id="pf-note"></small></div>
    ${V.btn('pathway-time', t('전신에 적용', 'Apply to body'), t('전신에 적용', 'Apply to body') + V.icon('right', 17), 'w-primary')}</div>
  </section>
 <section id="t75-study" hidden aria-label="${t('포도당 음료 학습 실험', 'Glucose drink experiment')}"></section>
 <section id="sp-study" hidden aria-label="${t('검체 추적', 'Trace a specimen')}"></section>
 <section id="ucx-study" hidden aria-label="${t('요당 수집 실험', 'Timed urine collection')}"></section></div>`;
  }
  function create(dialog, l, st, opt = {}) {
    const { t, at, eventName } = l;
    const query = (s) => dialog.querySelector(s),
      el = (id) => query('#pf-' + id),
      control = (id) => query('[data-pf="' + id + '"]');
    const page = query('#w-pathway'),
      sheet = el('sheet'),
      slider = el('minute');
    const abort = new AbortController(),
      on = (kind, fn) => page.addEventListener(kind, fn, { signal: abort.signal });
    const { current, base } = st.result;
    const fixed = P.ledger(current),
      reference = P.ledger(base);
    const samples = fixed.renal.samples;
    const diets = current.events.filter((e) => e.kind === 'meal' && e.drinkRate === undefined);
    const chosen = {
      voided: 'bladder',
      bladder: 'bladder',
      glucoseLoss: 'kidney',
      gut: 'stomach',
      insulin: 'insulin',
    };
    let key = opt?.key || chosen[st.metric] || (samples.some((s) => s.at === st.minute) ? 'bladder' : 'glucose');
    if (!P.parts.includes(key)) key = 'glucose';
    let tab = opt?.tab ?? 0,
      mode = 0,
      m = opt?.minute ?? st.minute,
      arm = 'BR',
      mealIdx = Math.max(
        0,
        diets.findLastIndex((e) => e.at <= m),
      ),
      renal = D.kidney(current.person.renal),
      entries = current.events,
      profileTouched = false,
      dirty = false,
      fit = false,
      run = current,
      ledger = fixed,
      fitted = null,
      selected = null,
      playing = false,
      timer = 0,
      pending = 0,
      before = true,
      delta = false,
      pan = false,
      tracers = true,
      labels = true,
      motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const selectedName = () => (selected ? (l.ko ? selected.ko || selected.name : selected.name) : '');
    const names = () =>
      fit
        ? t('고정식', 'Fixed')
        : dirty
          ? t('변경 전', 'Before edit')
          : st.referencePerson
            ? t('설정 A', 'Profile A')
            : st.pinned
              ? t('고정 기준', 'Pinned')
              : t('휴식 기준', 'Rest');
    const active = () => (fit ? (fitted ??= P.ledger(run, true)) : ledger);
    const comparison = () => (fit ? ledger : dirty ? fixed : reference);
    const scene = A.create(query('.pf-space'), (k, part) => pick(k, part));
    const pressed = (k, b) => control(k)?.setAttribute('aria-pressed', String(!!b));
    const playSymbol = (id, active, label) => {
      const node = control(id);
      node.title = label;
      node.setAttribute('aria-label', label);
      node.innerHTML = V.icon(active ? 'pause' : 'play', 17);
    };
    function pick(k, part = null) {
      stop();
      selected = part;
      key = k;
      if (tab !== 0 && !(fit && tab === 2)) switchTab(0);
      else render(false, true);
    }
    function events() {
      el('event').innerHTML =
        `<option value="">${t('사건 이동', 'Jump to event')}</option>` +
        entries
          .slice()
          .sort((a, b) => a.at - b.at)
          .map(
            (e) =>
              `<option value="${e.at}" data-kind="${e.kind}">${at(current.start, e.at)} · ${eventName(e.kind)}</option>`,
          )
          .join('');
      slider.max = current.n;
    }
    function stop() {
      clearTimeout(timer);
      if (!playing) return;
      playing = false;
      playSymbol('play', false, t('시간 재생', 'Play timeline'));
    }
    function play() {
      if (playing) {
        stop();
        render();
        return;
      }
      if (m >= current.n) m = 0;
      playing = true;
      playSymbol('play', true, t('시간 정지', 'Pause timeline'));
      const step = () => {
        if (!playing || document.hidden || !dialog.open || m >= current.n) {
          stop();
          render();
          return;
        }
        // The solver is indexed in minutes. Shorten the last stride before
        // each scheduled void so that playback shows every specimen.
        const stopAt = ledger.renal.samples.find((s) => s.at > m)?.at ?? current.n;
        m = Math.min(stopAt, m + (current.n <= 120 ? 1 : 2));
        before = true;
        selected = null;
        const pause = m === stopAt;
        render(!pause);
        timer = setTimeout(step, pause ? 1050 : 155);
      };
      timer = setTimeout(step, 90);
    }
    function setTime(n, drag = false) {
      if (!Number.isFinite(n)) return;
      stop();
      m = Math.max(0, Math.min(current.n, Math.round(n)));
      before = true;
      render(drag);
    }
    function updateEvents() {
      const s = ledger.renal.samples.find((v) => v.at === m);
      control('void').disabled = !!s || m >= 1440 || entries.length >= D.maxEvents;
      el('fraction').disabled = control('void').disabled;
      if (s) el('fraction').value = s.percent;
      el('path-hint').textContent = delta
        ? t('감소는 파랑 · 증가는 주황', 'Lower in blue · higher in orange')
        : tracers
          ? t('점은 이동 방향만 표시', 'Dots indicate direction only')
          : t('모의 상태', 'Simulation');
    }
    function recalculate(moving = false) {
      const person = profileTouched ? D.personOf({ ...current.person, renal }) : current.person;
      dirty = entries !== current.events || JSON.stringify(person.renal) !== JSON.stringify(current.person.renal);
      run = dirty ? D.plan(person, entries, current.n, current.start) : current;
      ledger = dirty ? P.ledger(run) : fixed;
      fitted = null;
      render(moving);
    }
    function forecast() {
      const meal = diets[mealIdx];
      if (!meal) return;
      const sensor = el('sensor'),
        use = el('use-observation').checked;
      const { chart, note } = H.forecast(t, meal, use ? sensor.valueAsNumber : null);
      el('learn-chart').innerHTML = chart;
      el('support').innerHTML = note;
      query('.pf-observe').hidden = !use;
      el('sensor-value').textContent = num(sensor.valueAsNumber, 0, true) + ' mg/dL';
    }
    function preview() {
      const sample = P.portion(ledger, m);
      if (el('auto').checked) {
        const value = String(Number(((100 * ledger.renal.baseline) / renal.background).toFixed(3)));
        for (const input of sheet.querySelectorAll('[data-pf-renal="concentration"]')) input.value = value;
      }
      el('preview').innerHTML =
        field(t('혈당', 'Glucose'), num(ledger.data.glucose[m]), 'mg/dL') +
        field(sample.sample ? t('배뇨 전', 'Pre-void') : t('방광 부피', 'Bladder'), num(sample.volume, 1), 'mL') +
        field(t('요당 농도', 'Urine glucose'), num(sample.concentration, 2), 'mg/dL', 'id="pf-preview-urine"');
      control('compare').disabled =
        !profileTouched ||
        JSON.stringify(current.person.renal) === JSON.stringify(run.person.renal) ||
        !!query('.pf-field input:invalid');
    }

    function render(moving = false, reset = false) {
      const a = active();
      const option = {
        mode,
        key,
        selected: selected?.id,
        ledger: a,
        unchanged: a === fixed,
        base: comparison(),
        t: m,
        before,
        delta,
        labels,
        tracers,
        pan,
        motion,
      };
      slider.value = m;
      const when = at(current.start, m) + ' · +' + m + t('분', ' min');
      slider.setAttribute('aria-valuetext', when);
      el('time').textContent = when;
      updateEvents();
      for (const node of query('.pf-space').querySelectorAll('[data-pf-point]')) {
        const k = node.dataset.pfPoint;
        node.setAttribute('aria-pressed', String(key === k));
        if (k === 'bladder')
          node.querySelector('span').textContent = a.renal.samples.some((s) => s.at === m)
            ? t('검체 요당', 'Sample')
            : title(t, k);
        const v = a.series[k][m];
        node.querySelector('b').textContent = short(v, k);
        node.title = title(t, k, true) + ' · ' + short(v, k) + ' ' + unit(k);
      }
      const now = P.portion(a, m);
      const shown = before ? now.volume : now.residual;
      const clipped = shown < S.Urinary.low || shown > S.Urinary.high;
      const shape = clipped
        ? t('형상 한계', 'Shape limit') + ' ' + (shown < S.Urinary.low ? S.Urinary.low : S.Urinary.high) + ' mL'
        : '';
      const hint = now.sample
        ? t(before ? '배뇨 전' : '배뇨 후', before ? 'Pre-void' : 'Post-void') + ' · ' + num(shown, 0) + ' mL'
        : '';
      el('hit').textContent = [selectedName() || hint || title(t, key, true), shape].filter((x) => x).join(' · ');
      for (const [id, on] of Object.entries({ pan, labels, delta, tracers, motion })) pressed(id, on);
      control('motion').disabled = !tracers;
      el('model').classList.toggle('pf-pan', pan);
      for (let i = 0; i < 4; i++) {
        pressed('mode' + i, i === mode);
        pressed('tab' + i, i === tab);
      }
      el('status').textContent = fit
        ? t('3D · 학습 계수 시험', '3D · research probe')
        : dirty
          ? t('변경 미리보기', 'Previewing edits')
          : t('전신과 같은 조건', 'Body schedule');
      el('note').textContent = fit
        ? t('시험을 해제해야 적용됩니다.', 'Turn off the probe to apply.')
        : dirty
          ? t('적용 후 실행 취소 가능', 'Undo is available after applying.')
          : t('개인 검사 예측 불가', 'Research use only');
      const apply = query('[data-w="pathway-time"]');
      apply.disabled = !!query('.pf-field input:invalid') || fit;
      if (tab === 0) {
        const details = sheet.querySelector('details')?.open;
        const prior = document.activeElement?.closest('#pf-sheet [data-pf]')?.dataset.pf;
        sheet.innerHTML = H.balance(l, option, names());
        if (details && !reset) sheet.querySelector('details').open = true;
        if (prior && !reset) control(prior)?.focus({ preventScroll: true });
      }
      if (tab === 1) preview();
      if (reset) el('results').scrollTop = 0;
      scene.render(option, moving);
    }
    function switchTab(n, focus = false) {
      stop();
      if (tab === 1 && n !== 1 && query('.pf-field input:invalid')) {
        query('.pf-field input:invalid').reportValidity();
        return;
      }
      tab = n;
      if (tab !== 2) fit = false;
      el('learn-body').checked = fit;
      el('toggle-fit').hidden = tab !== 2 || !diets.length;
      if (tab === 1) sheet.innerHTML = H.renalFields(t, renal);
      else if (tab === 2) {
        sheet.innerHTML = H.learn(t, at, current, mealIdx);
        forecast();
      } else if (tab === 3) sheet.innerHTML = H.tracer(t, arm);
      render(false, true);
      if (focus) control('tab' + tab).focus({ preventScroll: true });
    }
    function renalInput(node) {
      stop();
      const id = node.dataset.pfRenal;
      const value = node.valueAsNumber;
      if (!node.validity.valid || !Number.isFinite(value)) {
        query('[data-w="pathway-time"]').disabled = true;
        control('compare').disabled = true;
        return;
      }
      for (const peer of sheet.querySelectorAll('[data-pf-renal="' + id + '"]'))
        if (peer !== node) peer.value = String(value);
      renal = D.kidney({ ...renal, [id]: value });
      profileTouched = true;
      recalculate(node.type === 'range');
    }
    function changeAuto() {
      const manual = !el('auto').checked;
      const input = el('concentration');
      if (manual) {
        const n = (100 * ledger.renal.baseline) / renal.background;
        input.value = String(Math.max(0, Math.min(5000, Number(n.toFixed(2)))));
        for (const item of sheet.querySelectorAll('[data-pf-renal="concentration"]')) item.disabled = false;
        renalInput(input);
      } else {
        delete renal.concentration;
        profileTouched = true;
        for (const item of sheet.querySelectorAll('[data-pf-renal="concentration"]')) item.disabled = true;
        recalculate();
      }
    }
    function addVoid() {
      if (!el('fraction').reportValidity() || control('void').disabled) return;
      stop();
      const event = D.makeEvent('void', m, { amount: el('fraction').valueAsNumber });
      entries = D.check([...entries, event]);
      key = 'bladder';
      before = true;
      selected = null;
      fit = false;
      mode = 3;
      events();
      recalculate();
      switchTab(0);
      control('when0')?.focus({ preventScroll: true });
    }
    function selectMode(n) {
      mode = n;
      selected = null;
      if (n === 1) key = 'stomach';
      if (n === 2) key = 'glucose';
      if (n === 3) key = 'bladder';
      render(false, true);
    }
    let experiment = null;
    function openTest(mode, visit = arm) {
      if (experiment) return;
      stop();
      cancelAnimationFrame(pending);
      pending = 0;
      const collection = mode === 'collection',
        specimen = mode === 'specimen';
      const body = query('.w-dialog-body'),
        node = query(specimen ? '#sp-study' : collection ? '#ucx-study' : '#t75-study');
      const trigger = control('test-' + mode) || control('test-scale');
      const scroll = body.scrollTop;
      const label = query('#w-title');
      const original = label.textContent;
      label.textContent = specimen
        ? t('검체 추적 · 신장에서 방광까지', 'Trace a specimen · kidney to bladder')
        : collection
          ? t('요당 수집 실험', 'Timed urine collection')
          : t('포도당 음료 실험 · 75 g', 'Glucose drink test · 75 g');
      page.classList.add('t75-active');
      node.hidden = false;
      body.scrollTop = 0;
      const back = () => {
        experiment.dispose();
        experiment = null;
        node.replaceChildren();
        node.hidden = true;
        page.classList.remove('t75-active');
        label.textContent = original;
        body.scrollTop = scroll;
        trigger?.focus({ preventScroll: true });
        render();
      };
      node.scrollTop = 0;
      experiment = specimen
        ? S.SpecimenLab.create(node, l, ledger, m, { dirty, end: opt?.end }, back)
        : collection
          ? S.CollectionLab.create(node, l, ledger, m, dirty, back)
          : S.TransitLab.create(
              node,
              l,
              current,
              m,
              { mode, visit, readings: opt?.readings, transfer: opt?.transfer },
              back,
            );
      (
        query('[data-gtp="edit"]') ||
        query(specimen ? '[data-rv="tuft"]' : collection ? '[data-ucx="manual"]' : '[data-t75="' + mode + '"]')
      ).focus({ preventScroll: true });
    }
    function click(e) {
      const marker = e.target.closest('[data-pf-point]');
      if (marker) return pick(marker.dataset.pfPoint);
      const plot = e.target.closest('[data-pf-plot]');
      if (plot) {
        const box = plot.getBoundingClientRect();
        return setTime(((((e.clientX - box.left) * 406) / box.width - 52) * current.n) / 340);
      }
      const node = e.target.closest('[data-pf]');
      if (!node || node.disabled) return;
      const id = node.dataset.pf;
      if (scene.action(id)) return;
      if (id === 'play') return play();
      if (id === 'prev' || id === 'next') return setTime(m + (id === 'next' ? 5 : -5));
      if (id.startsWith('mode')) return selectMode(Number(id[4]));
      if (id.startsWith('tab')) return switchTab(Number(id[3]));
      if (id === 'test-collection' || id === 'test-specimen') {
        const invalid = query('.pf-field input:invalid');
        if (invalid) return invalid.reportValidity();
        return openTest(id.slice(5));
      }
      if (id === 'test-fit' || id === 'test-scale' || id === 'test-update') return openTest(id.slice(5));
      if (id === 'flux') return switchTab(3, true);
      if (id === 'settings') return switchTab(1, true);
      if (id === 'void') return addVoid();
      if (id === 'restore' || id === 'revert') {
        stop();
        renal = D.kidney(id === 'restore' ? undefined : current.person.renal);
        profileTouched = id === 'restore';
        if (id === 'revert') {
          entries = current.events;
          events();
        }
        sheet.innerHTML = H.renalFields(t, renal);
        recalculate();
        return;
      }
      if (id === 'compare') {
        const apply = query('[data-w="pathway-time"]');
        if (!apply.disabled) {
          apply.dataset.compare = 'true';
          apply.click();
        }
        return;
      }
      if (id === 'delta') delta = !delta;
      if (id === 'labels') labels = !labels;
      if (id === 'tracers') tracers = !tracers;
      if (id === 'motion') {
        motion = !motion;
        playSymbol(
          'motion',
          motion,
          motion ? t('흐름 멈춤', 'Pause flow cues') : t('흐름 재생', 'Play flow cues'),
        );
      }
      if (id === 'pan') pan = !pan;
      if (id.startsWith('when')) before = id === 'when0';
      render();
    }
    function input(e) {
      const node = e.target;
      if (node === slider) {
        stop();
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(() => {
          pending = 0;
          setTime(slider.valueAsNumber, true);
        });
      } else if (node.dataset.pfRenal) renalInput(node);
      else if (node === el('auto')) changeAuto();
      else if (node === el('learn-body')) {
        fit = node.checked;
        render();
      } else if (node === el('sensor') || node === el('use-observation')) forecast();
    }
    function change(e) {
      const node = e.target;
      if (node === slider) {
        cancelAnimationFrame(pending);
        pending = 0;
        setTime(slider.valueAsNumber);
      } else if (node.dataset.pfRenal && node.type === 'range') render();
      else if (node === el('event') && node.value !== '') {
        const kind = node.options[node.selectedIndex].dataset.kind;
        if (kind === 'void') {
          key = 'bladder';
          mode = 3;
          selected = null;
        }
        if (kind === 'meal') {
          key = 'stomach';
          mode = 1;
          selected = null;
        }
        setTime(Number(node.value));
        node.value = '';
      } else if (node === el('arm')) {
        arm = node.value;
        sheet.innerHTML = H.tracer(t, arm);
        el('arm').focus({ preventScroll: true });
      } else if (node === el('meal')) {
        mealIdx = Number(node.value);
        el('use-observation').checked = false;
        forecast();
      }
    }
    on('click', click);
    on('input', input);
    on('change', change);
    events();
    playSymbol('motion', motion, motion ? t('흐름 멈춤', 'Pause flow cues') : t('흐름 재생', 'Play flow cues'));
    switchTab(tab);
    if (opt?.trace) openTest('specimen');
    else if (opt?.collection) openTest('collection');
    else if (opt?.transit) openTest(opt.transit, opt.transit === 'scale' ? 'FR' : 'BR');
    return {
      studyRecords: () => experiment?.records(),
      result: () => ({
        minute: m,
        metric: key === 'bladder' && ledger.renal.samples.some((s) => s.at === m) ? 'voided' : bodyMetric[key],
        events: entries,
        person: run.person,
        dirty,
        profileTouched,
      }),
      dispose() {
        experiment?.dispose();
        stop();
        cancelAnimationFrame(pending);
        abort.abort();
        scene.dispose();
      },
    };
  }
  S.PathwayLab = Object.freeze({ markup, create });
})(globalThis);
