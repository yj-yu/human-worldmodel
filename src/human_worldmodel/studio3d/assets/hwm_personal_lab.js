/* Private readout workspace. Public study summaries and private records
 * never supply inputs to each other. Fits are rebuilt from immutable issues. */
(function (S) {
  'use strict';
  const V = S.PersonalView,
    A = S.PersonalReadout;
  function create(root, l, session, ui, signal) {
    const { t, at } = l,
      panel = root.querySelector('#tl-personal');
    const $ = (id) => panel.querySelector('#lc-' + id);
    const btn = (k) => panel.querySelector('[data-lc="' + k + '"]');
    const channel = () => $('channel').value;
    const lead = () => Number($('lead').value);
    const units = () => (channel() === 'pulse' ? 'bpm' : 'mg/dL');
    const journal = () => session.review()?.stream;
    const imported = () => $('source').value === 'csv';
    let mode = 'study',
      stream = null,
      rows = [],
      state = null,
      index = Infinity,
      running = null;
    const note = (value) => {
      $('message').textContent = value;
    };
    const showError = (err) => {
      const errors = {
        localRows: t(
          'CSV의 크기, 행 수, 빈칸과 숫자를 확인하세요.',
          'Check CSV size, row count and numeric fields.',
        ),
        localSensorHeader: t(
          '센서 CSV 첫 줄은 센서 양식과 같아야 합니다.',
          'Use the header from the sensor template.',
        ),
        localHeader: t('행동 CSV의 첫 줄과 행 수를 확인하세요.', 'Check the action CSV header and row count.'),
        localMinute: t(
          '0분 이전의 상대 분을 사용하세요. 받은 시각은 기록된 시각보다 빠를 수 없습니다.',
          'Use minutes up to zero. Receipt cannot precede the recorded time.',
        ),
        day: t('기준 시각을 5분 단위로 지정하세요.', 'Use a five-minute boundary for minute zero.'),
        localDuration: t(
          '행동 길이는 양의 정수 분이며 0분까지 끝나야 합니다.',
          'Use whole positive minutes for actions ending by minute zero.',
        ),
        localCoverage: t(
          '두 센서가 모두 있는 마지막 칸과 두 시간 중 각각 18칸 이상이 필요합니다.',
          'Need at least 18 of 24 readings and a complete last pair at a half-hour issue.',
        ),
        localKind: t(
          '행동 종류를 확인하세요. 식사 외에는 영양소 칸을 비워 주세요.',
          'Check the action type. Leave nutrient cells empty except for meals.',
        ),
        localBounds: t(
          '센서 범위는 혈당 40~400, 맥박 35~220입니다.',
          'Input ranges are 40–400 for glucose and 35–220 for pulse.',
        ),
        localDose: t('탄수화물·지방·단백질 g을 모두 입력하세요.', 'Supply all three nutrient amounts in grams.'),
        dose: t('같은 5분에 시작한 영양소의 합이 한도를 넘습니다.', 'Combined meals exceed an onset limit.'),
        large: t(
          '기록이 너무 길거나 수정이 많습니다. 더 짧은 기간을 선택하세요.',
          'Too many records or long rewinds. Select a shorter period.',
        ),
        duplicate: t('같은 칸에 센서값이 중복됐습니다.', 'The same reading was supplied twice.'),
        simulation: t('모의 이력은 학습에서 제외합니다.', 'Simulated histories are excluded.'),
        measurements: t('실측 이력인지 먼저 확인하세요.', 'Confirm that these are measurements first.'),
        journal: t(
          '기록 이어가기에서 실제 기록을 열거나 센서 CSV를 선택하세요.',
          'Open a measured journal or select a sensor CSV.',
        ),
        missing: t('센서 CSV를 선택하세요.', 'Select the sensor CSV.'),
        empty: t(
          '예측 이력이 부족합니다. 계획을 가린 채 두 시간 이상의 이력에서 30분 이상을 예측하세요.',
          'No eligible issues. Hide future plans and issue at least 30 minutes from an adequate two-hour history.',
        ),
      };
      note(errors[err.message] || t('입력과 시간 범위를 확인하세요.', 'Check the input and time range.'));
    };
    function clear(files = false) {
      if (running) running.abort();
      running = null;
      stream = state = null;
      index = Infinity;
      rows = [];
      $('confirm').checked = false;
      if (files) $('sensor').value = $('diary').value = '';
      for (const k of ['now', 'plot', 'about', 'errors', 'selected', 'outcome']) $(k).replaceChildren();
      $('slide').removeAttribute('aria-valuetext');
      $('slide').max = '0';
      $('slide').value = '0';
      note('');
    }
    function controls() {
      $('files').hidden = !imported();
      $('current').hidden = imported();
      const m = journal();
      $('state').textContent = !m
        ? t('아직 연 기록이 없습니다.', 'No open journal.')
        : m.simulatedThrough
          ? t('모의 이력이 포함되어 학습할 수 없습니다.', 'A simulated prefix prevents fitting.')
          : t('기록한 예측 ', 'Archived forecasts · ') + m.forecasts.length;
      const possible = imported() ? Boolean($('sensor').files.length) : Boolean(m && !m.simulatedThrough);
      $('confirm').disabled = !possible || !!running;
      btn('fit').disabled = !possible || !$('confirm').checked || !!running;
      btn('clear').disabled = !(
        stream ||
        running ||
        $('sensor').files.length ||
        $('diary').files.length ||
        $('confirm').checked
      );
      btn('clear').textContent = running ? t('중단', 'Cancel') : t('보정 지우기', 'Clear fit');
      btn('open').hidden = !imported();
      panel.setAttribute('aria-busy', String(!!running));
    }
    function plot() {
      if (state && stream && !panel.hidden && mode === 'private') V.graph($('plot'), l, state, stream.start);
    }
    function reveal() {
      if (!stream || !state) return;
      const r = rows.find(
        (row) => row.serial === state.focus.serial && row.signal === channel() && row.end - row.at === lead(),
      );
      if (!r) return;
      if (r.measured == null) {
        $('outcome').textContent = t(
          '이 목표 시각의 측정값이 아직 없습니다.',
          'No measurement for this target in the journal yet.',
        );
        return;
      }
      const observed = r.measured.toFixed(2) + ' ' + units();
      const error = (p) => Math.abs(r.measured - p.point).toFixed(2);
      $('outcome').textContent =
        t('나중에 받은 관측 ', 'Later reading ') +
        observed +
        ' · ' +
        t('수신 ', 'Received ') +
        at(stream.start, r.received) +
        ' · ' +
        t('이 한 건의 절대오차 · 공용 ', 'This issue’s absolute error · fixed ') +
        error(r.fixed) +
        t(', 행동 ', ', actions ') +
        error(r.action) +
        ' ' +
        units();
    }
    function results() {
      $('outcome').replaceChildren();
      const filtered = rows.filter((r) => r.signal === channel() && r.end - r.at === lead());
      const m = filtered.length;
      $('person').hidden = !m;
      $('empty').hidden = !!m;
      if (!m) {
        state = null;
        if (stream)
          note(
            t(
              '선택한 시차의 예측이 없습니다. 다른 시차를 선택하세요.',
              'No forecasts for this lead. Choose another lead.',
            ),
          );
        return;
      }
      note('');
      const i = Math.min(m, Math.max(0, index)),
        all = i === m;
      state = A.stats(rows, channel(), lead(), all ? Infinity : filtered[i].serial);
      const z = state.focus,
        time = (k) => at(stream.start, k);
      const { view, table } = V.individual(t, state, units());
      const source = imported() ? t('CSV 재생', 'CSV replay') : t('불러온 기록', 'Journal');
      const diary = stream.diary
        .map((yes, i) => [t('식사', 'Food'), t('활동', 'Movement')][i] + (yes ? ' ✓' : ' —'))
        .join(' · ');
      $('about').textContent =
        source + ' · ' + diary + ' · #' + z.serial + ' · ' + time(z.at) + ' → ' + time(z.end) + ' · ' + units();
      $('now').innerHTML = view;
      $('errors').innerHTML = table;
      const status = all
        ? t('지금까지 수신한 모든 결과', 'All available outcomes')
        : t('선택한 예측을 냈을 때', 'At issue') + ' · ' + (i + 1) + ' / ' + m;
      $('selected').textContent =
        status +
        ' · ' +
        t('당시 학습 ', 'Prior updates ') +
        z.prior +
        ' · ' +
        t('최근 24건까지 발행 순서로 표시', 'Up to 24 forecasts in issue order');
      $('slide').max = m;
      $('slide').value = i;
      $('slide').setAttribute('aria-valuetext', status);
      btn('back').disabled = i === 0;
      btn('end').disabled = btn('next').disabled = all;
      plot();
    }
    function draw() {
      if (!imported() && stream && journal() !== stream) clear();
      btn('study').setAttribute('aria-pressed', String(mode === 'study'));
      btn('private').setAttribute('aria-pressed', String(mode === 'private'));
      $('private').hidden = mode !== 'private';
      $('study').hidden = $('which').hidden = mode !== 'study';
      $('unit').textContent = units();
      if (mode === 'study') {
        V.population(t, $, [channel(), lead(), $('sample').value].join('/'));
      } else {
        controls();
        results();
      }
    }

    async function fit() {
      if (running) return;
      if (!$('confirm').checked) return showError(new Error('measurements'));
      const job = new AbortController();
      running = job;
      controls();
      try {
        let source = journal();
        if (imported()) {
          const sensor = $('sensor').files[0],
            diary = $('diary').files[0];
          if (!sensor) throw new Error('missing');
          if (sensor.size > S.SensorReplay.MAX_BYTES || diary?.size > 262144) throw new Error('large');
          const clock = $('clock').valueAsNumber / 60000;
          const texts = await Promise.all([sensor.text(), diary?.text()]);
          if (job.signal.aborted) return;
          source = await S.LocalJournal.fromCSV(...texts, clock, {
            signal: job.signal,
            onProgress: (p) => note(t('기록 재생 중 ', 'Replaying ') + p + '%'),
          });
        }
        if (job.signal.aborted) return;
        if (!source) throw new Error('journal');
        const output = A.review(source, { measured: true });
        if (!output.length) throw new Error('empty');
        rows = output;
        stream = source;
        index = Infinity;
        $('confirm').checked = false;
        results();
      } catch (err) {
        if (!job.signal.aborted) showError(err);
      } finally {
        if (running === job) {
          running = null;
          controls();
        }
      }
    }
    function cancel() {
      if (running) {
        running.abort();
        running = null;
        note(t('중단했습니다.', 'Cancelled.'));
        controls();
      }
    }
    function command(k) {
      if (k === 'fit') return fit();
      if (k === 'clear') {
        clear(true);
        draw();
        return;
      }
      if (k === 'sensor-template' || k === 'diary-template') {
        const meals = k === 'diary-template';
        const template = meals ? S.LocalJournal.header + '\r\n' : S.SensorReplay.template(7);
        return ui.save(
          new Blob([template], { type: 'text/csv;charset=utf-8' }),
          meals ? 'action-log.csv' : 'sensor-history.csv',
        );
      }
      if (k === 'study' || k === 'private') {
        cancel();
        mode = k;
        draw();
        return;
      }
      if (k === 'journal') {
        cancel();
        ui.open();
        return;
      }
      if (!stream) return;
      if (k === 'outcome') return reveal();
      if (k === 'open') return ui.resume(stream.dump());
      if (k === 'download')
        return ui.save(
          new Blob([stream.dump()], { type: 'application/json;charset=utf-8' }),
          'private-timeline.json',
        );
      const i = Number($('slide').value);
      if (k === 'end') index = Infinity;
      else if (k === 'back' || k === 'next') index = i + (k === 'back' ? -1 : 1);
      else return;
      results();
    }
    panel.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest('[data-lc]');
        if (b && !b.disabled) command(b.dataset.lc);
      },
      { signal },
    );
    panel.addEventListener(
      'change',
      (e) => {
        const node = e.target;
        if (node.type === 'file') e.stopPropagation();
        if (node === $('slide')) return;
        if (node === $('confirm')) {
          controls();
          return;
        }
        if (['sensor', 'diary', 'source', 'clock'].some((k) => node === $(k))) clear(node === $('source'));
        index = Infinity;
        draw();
      },
      { signal },
    );
    $('slide').addEventListener(
      'input',
      () => {
        index = Number($('slide').value);
        results();
      },
      { signal },
    );
    const observer = new ResizeObserver(plot);
    observer.observe($('plot'));
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        clear(true);
      },
      { once: true },
    );
    return Object.freeze({ draw, cancel });
  }
  S.PersonalLab = Object.freeze({ create });
})(globalThis.HWMStudio);
