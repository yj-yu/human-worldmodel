/* Private inputs stay in the lifetime of this dialog. No writing to the
 * world, navigation state, persistent storage or model download. */
(function (S) {
  'use strict';
  const L = S.CalibrationSession,
    V = S.CalibrationView,
    W = S.WorldRollout;
  const { icon, clock } = S.WorldView;
  function message(key, t) {
    const notes = {
      coverage: t(
        '최근 2시간 중 각 신호가 18칸 이상이고 마지막 두 값이 모두 제때 도착한 시점이 필요합니다.',
        'Each signal needs 18 of the last 24 bins and both final readings must have arrived.',
      ),
      bounds: t(
        '입력 단위를 확인하세요. 포도당 40–400 mg/dL, 맥박 35–220 bpm 범위만 읽습니다.',
        'Check units. Supported inputs are 40–400 mg/dL and 35–220 bpm.',
      ),
      duplicate: t(
        '한 시점에 같은 신호가 두 번 들어 있습니다.',
        'A signal was supplied twice for the same end time.',
      ),
      header: t('양식의 열 제목 네 개를 그대로 사용하세요.', 'Use the four headers in the template.'),
      rows: t('CSV 양식과 파일 크기를 확인하세요.', 'Check the CSV format and file size.'),
      time: t(
        '종료 시각은 5분 간격으로, 도착 시각은 종료 시각 이후부터 0분까지 입력하세요.',
        'Use five-minute ends and arrivals between the bin end and zero.',
      ),
      dose: t(
        'AI 입력 한도는 5분당 탄수화물 150 g, 지방 60 g, 단백질 75 g입니다. 양을 줄여 계산하지 않았습니다. 큰 식사는 전신에서 모의하세요.',
        'The model accepts up to 150 g of carbs, 60 g of fat and 75 g of protein per five minutes. No dose was clipped. Use the main simulation for larger meals.',
      ),
      horizon: t(
        '앞으로 120분 안에 끝나는 일정만 입력하세요.',
        'Use a plan ending within the next 120 minutes.',
      ),
      action: t(
        '식사나 걷기, 달리기, 자전거 같은 활동을 입력하세요. 다른 조건은 전신에서 실험하세요.',
        'Try a meal, walking, running or cycling. Use the main simulation for other conditions.',
      ),
    };
    return Object.hasOwn(notes, key)
      ? notes[key]
      : t('입력값과 단위를 확인하세요.', 'Check the inputs and units.');
  }
  function describe(log, mode, l) {
    if (mode === 'blind' || !log) return '';
    const { t } = l;
    const bins = mode === 'past' ? log.past : mode === 'plan' ? [...log.past, ...log.future] : log.future;
    const lines = [];
    const foods = bins.filter((b) => b.meal);
    if (foods.length) {
      const total = ['carb', 'fat', 'protein'].map((key) =>
        Number(foods.reduce((x, b) => x + (b[key] ?? 0), 0).toFixed(1)),
      );
      lines.push(t('탄수화물·지방·단백질 ', 'Carbs, fat, protein ') + total.join(' / ') + ' g');
    }
    for (const k of ['walk', 'run', 'cycle', 'strength', 'other', 'sleep']) {
      const n = bins.reduce((x, b) => x + (b[k] ?? 0), 0) * 5;
      if (!n) continue;
      const label = k === 'other' ? t('기타 활동', 'Other activity') : l.name(k === 'strength' ? 'lift' : k);
      lines.push(label + ' ' + Number(n.toFixed(1)) + t('분', ' min'));
    }
    if (!lines.length) lines.push(t('입력한 활동이나 식사 없음', 'No logged activity or meal'));
    if (foods.length && log.zeros)
      lines.push(t('누락된 지방·단백질은 0 g 가정', 'Missing fat or protein set to zero'));
    if (log.ignored.length)
      lines.push(t('AI에서 제외한 항목 수 ', 'Excluded event types ') + log.ignored.length);
    if (mode === 'edit') lines.push(t('빈 일정과 비교한 가정입니다.', 'Compared with a known empty plan.'));
    return lines.join(' · ');
  }
  function create(dialog, st, args, save, software) {
    let run = st.result.current,
      at = st.minute,
      observation = null,
      tissue = null;
    const l = st.l,
      { t } = l;
    const root = dialog.querySelector('#ca-shell');
    const q = (id) => root.querySelector('#ca-' + id);
    const controller = new AbortController();
    const on = (node, key, listener) => node.addEventListener(key, listener, { signal: controller.signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const inform = (id, text = '') => {
      q(id).textContent = text;
      q(id).hidden = !text;
    };
    const charts = S.CalibrationChart.create(root, l, seek);
    const body = S.CalibrationBody.create(root, l, software);
    const sources = root.querySelectorAll('[data-ca-src]');
    const offsets = root.querySelectorAll('[data-ca-step]');
    const origins = root.querySelectorAll('[data-ca-origin]');
    let record = null,
      now = 0,
      positions = [],
      context = null,
      out = null,
      actual = null,
      log = null;
    let arm = 'gru',
      serial = 0,
      training = false;
    const arms = root.querySelectorAll('[data-ca-arm]');
    let lead = 60,
      mode = 'blind',
      closed = false,
      version = 0,
      job = 0,
      work = null;
    const uploaded = () => context?.kind === 'file';
    const csv = (text, file) => save(new Blob([text], { type: 'text/csv;charset=utf-8' }), file + '.csv');
    function resetScores() {
      serial++;
      cancelAnimationFrame(job);
      work?.return();
      work = null;
      q('evaluate').disabled = false;
      q('scores').replaceChildren();
      q('progress').textContent = '';
    }
    function seek(next) {
      if (!out) return;
      lead = next;
      const minutes = '+' + lead + t('분', ' min');
      q('offset').value = String(next);
      q('offset').setAttribute('aria-valuetext', minutes);
      q('offset').style.setProperty('--past', ((lead - 5) / 115) * 100 + '%');
      q('instant').textContent = clock(context.clock);
      q('stamp').textContent = l.at(context.clock, lead);
      q('lead').textContent = minutes;
      for (const b of offsets) b.setAttribute('aria-pressed', String(Number(b.dataset.caStep) === lead));
      body.update(out.point[next / 5 - 1]);
      charts.render(out, lead, actual, uploaded());
      if (out.local) {
        const [g, p] = out.prior[lead / 5 - 1];
        inform(
          'learn-note',
          t(
            '이 시점의 오차 학습 · 포도당 ' + g + '건, 맥박 ' + p + '건 · 출발 시점을 바꾸면 초기화',
            'Earlier errors at this lead · CGM ' + g + ', pulse ' + p + ' · resets when the origin moves',
          ),
        );
      }
      const button = q('reveal'),
        edited = mode === 'edit';
      const span = record ? -context.at : run.n - at;
      const label = uploaded()
        ? t('측정값', 'Observations')
        : observation
          ? t('조직액 모의값', 'Fluid simulation')
          : t('전신 모의값', 'Simulation');
      button.setAttribute('aria-pressed', String(Boolean(actual)));
      button.innerHTML =
        icon(actual ? 'hide' : 'show', 16) +
        label +
        (actual ? t(' 숨기기', ' · Hide') : t(' 대조', ' · Reveal'));
      button.disabled = edited || span < 5;
      q('report').textContent = edited
        ? t('편집한 일정에는 비교할 관측값이 없습니다.', 'An edited future has no observed counterpart.')
        : span < 5
          ? t('과거로 이동하면 대조할 수 있습니다.', 'Move to an earlier origin to compare.')
          : actual
            ? t('나중 값은 오차 계산에만 사용합니다.', 'Later values enter scoring only.')
            : uploaded()
              ? t('현재 예측에 이후 값은 쓰지 않았습니다.', 'Future readings are held out.')
              : t('실측 검증과 구분되는 모의 비교입니다.', 'Compares simulated values only.');
    }
    function controls() {
      for (const b of arms) b.setAttribute('aria-pressed', String(b.dataset.caArm === arm));
      const active = Boolean(out?.local);
      q('train').setAttribute('aria-pressed', String(active));
      q('train').innerHTML =
        icon(training ? 'close' : active ? 'undo' : 'ai', 15) +
        (training
          ? t('학습 중지', 'Stop training')
          : active
            ? t('학습 해제', 'Undo training')
            : t('오차 학습', 'Learn errors'));
      q('train').disabled = !out || q('short').checked;
      q('tissue').disabled = training;
      q('train').hidden = !record || mode !== 'blind';
      q('use-day').hidden = !!record;
      q('audit').hidden = !record || mode !== 'blind';
      if (record && mode === 'blind' && q('short').checked)
        inform(
          'learn-note',
          t(
            '오차를 학습하려면 개인 기준값 아래의 두 시간 제한을 해제하세요.',
            'Clear the two-hour limit in Personal reference to learn errors.',
          ),
        );
      q('validation').innerHTML = V.evidence(t, arm, active);
      q('evaluate').disabled = training || !out;
      q('csv').disabled = training || !out;
    }
    function calculate(local = null) {
      resetScores();
      training = false;
      actual = null;
      inform('learn-note');
      q('policy').value = mode;
      inform('error');
      try {
        out = L.compare(context, mode, log, q('short').checked, arm);
        if (local) out = { ...out, ...local };
        controls();
      } catch (error) {
        out = null;
        controls();
        charts.clear();
        inform('conditions');
        body.update(null);
        q('forecast').hidden = true;
        root.querySelector('.ca-reference').hidden = true;
        q('csv').disabled = true;
        inform('error', message(error.message, t));
        return;
      }
      q('forecast').hidden = false;
      root.querySelector('.ca-reference').hidden = false;
      inform('conditions', describe(log, mode, l));
      if (out.outside.length)
        inform(
          'error',
          t(
            '예측 중 학습 입력 범위를 벗어난 값이 있습니다.',
            'Some predicted values exceed the input limits.',
          ),
        );
      V.reference(root, context, out, l);
      seek(lead);
    }
    for (const b of arms)
      on(b, 'click', () => {
        if (arm === b.dataset.caArm) return;
        arm = b.dataset.caArm;
        q('short').checked = false;
        calculate();
      });
    click('train', async () => {
      if (!out || !record || mode !== 'blind' || q('short').checked) return;
      if (training || out.local) {
        calculate();
        return;
      }
      resetScores();
      training = true;
      controls();
      const token = serial;
      const stop = () => closed || token !== serial;
      const progress = (v) => {
        if (!stop())
          inform(
            'learn-note',
            t('도착 순서대로 학습 중 ', 'Learning in delivery order ') + Math.floor(100 * v) + '%',
          );
      };
      progress(0);
      try {
        const learned = await S.CalibrationFeedback.fit(record, now, context.at, arm, { progress, stop });
        if (stop()) return;
        const path = learned?.get(context.at);
        if (!path) throw new RangeError('coverage');
        calculate(path);
      } catch (e) {
        if (stop()) return;
        calculate();
        inform(
          'error',
          t(
            '학습을 완료하지 못했습니다. 보정 전 값을 표시합니다.',
            'Learning failed. Showing the unadjusted estimate.',
          ),
        );
      }
    });
    function choose(minute) {
      context = record ? record.issue(now, minute) : L.simulated(run, at);
      const file = uploaded();
      mode = 'blind';
      log = null;
      q('trial').hidden = true;
      inform('action-error');
      q('query').value = '';
      q('rewind').hidden = !record;
      q('clear').hidden = !file;
      q('audit').hidden = !record;
      q('source').textContent = file
        ? t('로컬 센서', 'Local sensors')
        : record
          ? t('모의 기록', 'Simulated log')
          : t('전신 모의', 'Simulated body');
      q('note').textContent = record
        ? t('0분 기준 ', 'File end ') + clock(now) + ' · ' + t('서버 전송 없음', 'On device')
        : context.held
          ? t(
              '모의 ' + at + '분 · 앞 ' + context.held + '분은 초기값',
              at + ' min simulated · ' + context.held + ' min at initial values',
            )
          : t('선택한 시각까지의 전신 기록', 'Through the selected body time');
      if (observation) {
        context.tau = observation.tau;
        q('source').textContent = t('조직액 모의', 'Tissue fluid');
        q('note').textContent =
          'τ ' +
          context.tau +
          t('분 · ', ' min · ') +
          clock(context.clock) +
          (context.held ? t(' · 초기값 ' + context.held + '분', ' · ' + context.held + ' min filled') : '');
      }
      for (const b of sources)
        b.setAttribute('aria-pressed', String(!observation && b.dataset.caSrc === context.kind));
      for (const option of q('policy').options) {
        if (!['edit', 'blind'].includes(option.value)) option.disabled = !!record;
      }
      if (record) {
        q('origin').value = String(positions.indexOf(minute));
        const label =
          minute === 0 ? t('마지막 시각', 'File end') : Math.abs(minute) + t('분 전', ' min earlier');
        q('back-label').textContent = label;
        q('origin').setAttribute('aria-valuetext', label);
        for (const b of origins) b.disabled = record.latest(Number(b.dataset.caOrigin)) === null;
      }
      calculate();
    }
    function cancelRead() {
      version++;
      q('file').value = '';
      q('pick').disabled = false;
      q('upload').hidden = true;
      inform('file-error');
    }
    function source(next = null, stamp = 0, alternative = null) {
      observation = alternative;
      run = observation?.proxy ?? st.result.current;
      at = observation?.minute ?? st.minute;
      cancelRead();
      resetScores();
      record = next;
      now = stamp;
      positions = [];
      q('audit').open = false;
      q('short').checked = false;
      q('now').value = '';
      for (const field of q('trial').querySelectorAll('input')) field.value = field.defaultValue;
      if (record) {
        for (let i = record.start + 120; i <= 0; i += 5) if (record.eligible(i)) positions.push(i);
        q('origin').max = String(positions.length - 1);
        q('origin').disabled = positions.length === 1;
      }
      choose(record?.latest(-120) ?? record?.latest() ?? at);
    }
    for (const b of sources)
      on(b, 'click', () => {
        const key = b.dataset.caSrc;
        if (key === 'file') {
          cancelRead();
          q('upload').hidden = false;
          q('now').value = clock(record ? now : run.start + at);
          q('now').focus();
        } else if (key === 'practice') {
          try {
            source(L.practice(st.result.current), st.result.current.start);
          } catch (e) {
            inform('error', message(e.message, t));
          }
        } else source();
      });
    click('clear', () => source());
    click('cancel', cancelRead);
    click('template', () => csv(S.SensorReplay.template(), 'five-minute-sensors'));
    click('pick', () => {
      if (q('now').reportValidity()) q('file').click();
    });
    on(q('file'), 'change', async () => {
      const file = q('file').files[0];
      q('file').value = '';
      if (!file) return;
      const token = ++version;
      const stamp = q('now').valueAsNumber / 60000;
      q('pick').disabled = true;
      try {
        if (file.size > S.SensorReplay.MAX_BYTES) throw new RangeError('rows');
        const text = await file.text();
        if (closed || token !== version) return;
        source(L.read(text), stamp);
      } catch (e) {
        if (token === version && !closed) inform('file-error', message(e.message, t));
      } finally {
        if (token === version && !closed) q('pick').disabled = false;
      }
    });
    on(q('origin'), 'input', () => choose(positions[q('origin').valueAsNumber]));
    for (const b of origins) on(b, 'click', () => choose(record.latest(Number(b.dataset.caOrigin))));
    on(q('short'), 'change', () => {
      resetScores();
      calculate();
    });
    on(q('offset'), 'input', () => seek(q('offset').valueAsNumber));
    for (const b of offsets) on(b, 'click', () => seek(Number(b.dataset.caStep)));
    click('reveal', () => {
      if (!out || mode === 'edit') return;
      actual = actual ? null : record ? record.outcomes(context.at) : L.outcomes(run, at);
      seek(lead);
    });
    on(q('policy'), 'change', () => {
      mode = q('policy').value;
      log = mode === 'blind' ? null : W.actions(run.events, at, mode);
      q('trial').hidden = true;
      calculate();
    });
    function experiment() {
      inform('action-error');
      q('trial').hidden = false;
      q('query').focus({ preventScroll: true });
      q('trial').scrollIntoView({ block: 'nearest' });
    }
    function apply(text) {
      inform('action-error');
      try {
        let next;
        if (text) {
          const entry = S.ScenarioPrompt.parse(q('query').value.trim(), {
            start: context.clock,
            after: 0,
            height: run.person.height,
          });
          if (!entry.ok || entry.keep || !entry.events?.length) throw new RangeError('action');
          if (entry.start !== context.clock) throw new RangeError('horizon');
          next = L.edit(entry.events);
        } else {
          const inputs = Array.from(q('numbers').querySelectorAll('input'));
          if (!inputs.every((input) => input.reportValidity())) return;
          next = L.numbers(
            Object.fromEntries(inputs.map((input) => [input.id.slice(3), input.valueAsNumber])),
          );
        }
        mode = 'edit';
        log = next;
        q('trial').hidden = true;
        calculate();
        q('experiment').focus({ preventScroll: true });
        q('forecast').scrollIntoView({ block: 'nearest' });
      } catch (e) {
        inform('action-error', message(e.message, t));
      }
    }
    click('experiment', experiment);
    click('cancel-trial', () => {
      q('trial').hidden = true;
      q('experiment').focus();
    });
    click('parse', () => apply(true));
    click('apply', () => apply(false));
    on(q('trial'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) {
        e.preventDefault();
        e.stopPropagation();
        apply(e.target === q('query'));
      }
    });
    click('csv', () => {
      if (out && !training) csv(L.csv(context, out), 'hwm-forecast');
    });
    click('weights', () =>
      save(
        new Blob([JSON.stringify(S.CalibrationData)], { type: 'application/json' }),
        'hwm-sensor-calibration-v1.json',
      ),
    );
    click('evaluate', async () => {
      if (!record || training || !out) return;
      resetScores();
      q('evaluate').disabled = true;
      const token = serial;
      const stop = () => closed || token !== serial;
      const progress = (v) => {
        if (!stop()) q('progress').textContent = t(' 오차 학습 ', ' Learning ') + Math.floor(100 * v) + '%';
      };
      let local = null;
      if (out.local) {
        try {
          progress(0);
          local = await S.CalibrationFeedback.fit(record, now, 0, arm, { progress, stop });
          if (stop()) return;
        } catch (e) {
          if (stop()) return;
          resetScores();
          q('progress').textContent = t('평가할 수 없습니다.', 'Evaluation unavailable.');
          return;
        }
      }
      work = L.evaluate(record, now, q('short').checked, arm, local);
      function tick() {
        if (!work || stop()) return;
        const item = work.next();
        if (!item.done) {
          q('progress').textContent = ' ' + Math.round(100 * item.value) + '%';
          job = requestAnimationFrame(tick);
          return;
        }
        work = null;
        q('scores').innerHTML = V.scores(item.value, l, arm, !!local);
        q('progress').textContent = uploaded()
          ? t(' 측정값 대조', ' Sensor replay')
          : t(' 모의값 대조', ' Simulated replay');
        q('evaluate').disabled = false;
      }
      tick();
    });
    for (const [id, other] of [
      ['method', 'audit'],
      ['audit', 'method'],
    ]) {
      on(q(id), 'toggle', () => {
        if (!q(id).open) return;
        q(other).open = false;
        q(id).scrollIntoView({ block: 'nearest' });
      });
    }
    function openTissue(options = {}) {
      if (tissue || training || closed) return;
      cancelRead();
      resetScores();
      body.pause();
      const title = dialog.querySelector('#w-title');
      const oldTitle = title.textContent;
      const pane = root.parentElement;
      const scroll = pane.scrollTop;
      dialog.classList.add('tg-dialog');
      title.textContent = t('혈액에서 조직액으로', 'From blood to tissue');
      root.hidden = true;
      root.insertAdjacentHTML('afterend', S.TissueView.markup(t));
      const shell = dialog.querySelector('#tg-shell');
      function leave(next) {
        if (closed || !tissue) return;
        tissue.dispose();
        tissue = null;
        shell.remove();
        dialog.classList.remove('tg-dialog');
        title.textContent = oldTitle;
        root.hidden = false;
        if (next && !uploaded()) source(null, 0, next);
        else if (out) seek(lead);
        pane.scrollTop = next ? 0 : scroll;
        q('tissue').focus({ preventScroll: true });
      }
      tissue = S.TissueLab.create(shell, st, { ...options, observation, hasFile: uploaded(), software }, save, leave);
      pane.scrollTop = 0;
    }
    click('tissue', () => openTissue());
    source();
    if (args.tissue) openTissue(args);
    else if (args.text) {
      q('query').value = args.text;
      experiment();
      apply(true);
    }
    return {
      dispose() {
        closed = true;
        version++;
        controller.abort();
        resetScores();
        tissue?.dispose();
        observation = tissue = null;
        charts.dispose();
        body.dispose();
        positions = [];
        record = context = log = out = actual = null;
        root.replaceChildren();
      },
    };
  }
  S.CalibrationLab = Object.freeze({ create });
})(globalThis.HWMStudio);
