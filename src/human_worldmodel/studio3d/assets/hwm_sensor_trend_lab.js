/* A throw-away comparison. Private files are never linked to the body,
 * stored in the Studio timeline, logged, or included in model downloads. */
(function (S) {
  'use strict';
  const V = S.SensorTrendView,
    P = S.SensorTrendPlot,
    R = S.SensorTrendSeries,
    M = S.SensorTrendModel;
  const { table, num, pct, sign } = V;
  const requestKey = (k) => (k === 'neural' ? 'neural' : k === 'conditional' ? 'conditional' : 'none');
  const iso = (n) => Number(n.toFixed(4)).toString();
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(t);
    const controller = new AbortController(),
      { signal } = controller;
    const q = (id) => root.querySelector('#qt-' + id);
    const set = (key, text) => (q(key).textContent = text);
    const on = (el, k, fn) => el.addEventListener(k, fn, { signal });
    const click = (key, fn) => on(q(key), 'click', fn);
    const all = (k) => [...root.querySelectorAll('[data-qt-' + k + ']')];
    const choice = (k, take) =>
      all(k).forEach((el) =>
        el.setAttribute('aria-pressed', String(take === el.getAttribute('data-qt-' + k))),
      );
    const choose = (k, fn) =>
      all(k).forEach((el) => on(el, 'click', () => fn(el.getAttribute('data-qt-' + k))));
    const shell = root.querySelector('#tg-shell'),
      board = root.querySelector('.qt-board');
    const scene = S.SensorTrendScene.create(root, t, signal, software);
    const original = st.result.current,
      clock = q('clock');
    const example = S.MealRideView.example(t);
    let series,
      at = 0,
      manual = null,
      past,
      issue,
      outcome,
      range = 'none',
      when = 'recent',
      tab = 'forecast',
      operation = 0;
    let audit = null,
      activity = '';
    const ix = () => series.indices[at];
    const file = () => series.kind === 'file';
    const privateView = () => file() || !!manual;
    const value = (i) => q('g' + i);
    function showError(message = '') {
      set('error', message);
      q('error').hidden = !message;
    }
    function paint() {
      if (!issue || signal.aborted) return;
      if (tab === 'forecast' && q('plot').clientWidth) P.recent(q('plot'), t, past, issue, range, outcome);
      if (privateView() && q('history').clientWidth) P.history(q('history'), t, past);
    }
    function page(key) {
      tab = key;
      for (const name of ['forecast', 'setup', 'results']) q(name).hidden = key !== name;
      choice('tab', key);
      paint();
    }
    function group(key) {
      when = key;
      choice('group', key);
      q('strata').innerHTML = V.strata(t, c, key, issue.group);
      set(
        'warning',
        key === 'recent'
          ? t(
              '강조한 행은 현재까지 알려진 직전 15분 변화에 해당합니다. 집단의 포함률을 개인 확률로 해석할 수 없습니다.',
              'The highlighted row uses the change already observed. These group results are not individual probabilities.',
            )
          : t(
              '다음 변화로 나눈 결과는 사후 분석입니다. 향후 15분에 15 mg/dL 이상 바뀐 경우 스탠퍼드의 가변 폭 포함률은 44.0%였습니다. 예측 때는 어느 행에 해당할지 모릅니다.',
              'This groups by the outcome. For subsequent changes of at least 15 mg/dL, variable coverage at Stanford was 44.0%. The row is unknown when issuing a forecast.',
            ),
      );
    }
    function bands(key) {
      range = requestKey(key);
      choice('range', range);
      const v = issue.values[range];
      set(
        'range-note',
        v
          ? num(v.lo) +
              ' – ' +
              num(v.hi) +
              ' mg/dL · ' +
              (range === 'conditional'
                ? t(
                    '가변 폭. 마드리드 포함률 86.1%, 스탠퍼드 89.4%.',
                    'Variable. Madrid 86.1%, Stanford 89.4% covered.',
                  )
                : t(
                    '전날 변동에 비례. 마드리드 포함률 93.5%, 스탠퍼드 88.9%.',
                    'Earlier variability. Madrid 93.5%, Stanford 88.9% covered.',
                  )) +
              (outcome
                ? ' ' +
                  (outcome.rows[range].covered
                    ? t('이번 값 포함', 'Inside this time')
                    : t('이번 값은 범위 밖', 'Outside this time'))
                : '')
          : t(
              '범위 표시를 켜면 신경망이 예상한 값의 위아래 폭을 비교할 수 있습니다.',
              'Compare two interval widths around the same neural estimate.',
            ),
      );
      paint();
    }
    function answer() {
      const disabled = !!manual || ix() + 1 >= series.data.length;
      q('reveal').disabled = disabled;
      q('reveal').setAttribute('aria-pressed', String(!!outcome));
      set('reveal', outcome ? t('다시 가리기', 'Hide next') : t('다음 값 확인', 'Reveal next'));
      set(
        'answer',
        manual
          ? t('입력값을 바꿔 채점을 멈췄습니다.', 'No scoring on edited inputs.')
          : disabled
            ? t('기록이 여기서 끝납니다.', 'End of series.')
            : !outcome
              ? t('15분 뒤 값은 가려져 있습니다.', 'The next reading is hidden.')
              : (file() ? t('다음 기록 ', 'Next record ') : t('모의값 ', 'Simulated ')) +
                num(outcome.target) +
                ' mg/dL · ' +
                t('선형 오차 ', 'Linear error ') +
                sign(outcome.rows.adaptive.error) +
                t(' · 신경망 오차 ', ' · Neural error ') +
                sign(outcome.rows.neural.error),
      );
      q('answer').classList.toggle('qt-verified', !!outcome);
      const z = issue.profile,
        shift = issue.values.neural.center - issue.values.adaptive.center;
      q('detail').innerHTML =
        `<p>${z.present} / 95 · ${t('중앙값 ', 'Median ')}${num(z.median)} mg/dL · ${z.count + t('개 국소 학습 구간', ' local windows')}</p><p>${t('현재값 + 선형 변화 + 학습한 보정량', 'Current + local change + learned correction')}</p>
        <div class="qt-formula">${num(z.now, 2)} ${sign(issue.values.adaptive.center - z.now, 2)} ${sign(shift, 2)} ≈ ${num(issue.values.neural.center, 2)}</div>` +
        table(
          [c.metric, t('예측', 'Estimate'), t('오차', 'Error')],
          M.points.map((k) => [
            c[k],
            num(issue.values[k].center, 2),
            outcome ? sign(outcome.rows[k].error, 2) : '—',
          ]),
        ) +
        `<p>${t(
          '단위 mg/dL. 오차는 예측에서 다음 값을 뺀 수치입니다. 현재까지의 기록으로 세 계수를 맞추고, 12개 입력으로 신경망 보정을 계산합니다. 입력 고정 비교에서는 계수와 변동 크기를 기준값으로 바꿉니다.',
          'In mg/dL. Error is forecast minus next reading. The local fit uses three coefficients. The neural correction uses 12 inputs. The fixed-input check substitutes reference coefficients and variability.',
        )}</p>`;
      bands(range);
    }
    function render() {
      showError();
      outcome = null;
      const index = ix(),
        min = R.minute(series, index);
      past = R.past(series.data, index, manual);
      issue = M.forecast(past);
      shell.dataset.kind = manual ? 'manual' : series.kind;
      shell.dataset.index = index;
      const read = (offset) =>
        file() ? '+' + (min + offset) + t('분', ' min') : S.WorldView.clock(series.day.start + min + offset);
      const prev = series.indices[at - 1],
        next = series.indices[at + 1];
      clock.max = series.indices.length - 1;
      clock.value = at;
      clock.disabled = !!manual || series.indices.length === 1;
      clock.setAttribute('aria-valuetext', read(0));
      q('prev').disabled = !!manual || at === 0;
      q('next').disabled = !!manual || next === undefined;
      set('prev', '−' + (prev !== undefined ? 15 * (index - prev) : 15));
      set('next', '+' + (next !== undefined ? 15 * (next - index) : 15));
      set(
        'source',
        manual
          ? t('수치 실험', 'Edited')
          : file()
            ? t('로컬 기록', 'Local CSV')
            : t('가상 센서', 'Virtual sensor'),
      );
      set('origin', 'mg/dL · ' + t('직전 ', 'last ') + sign(issue.profile.delta));
      set('now-title', read(0) + ' → ' + read(15));
      set('now', num(issue.profile.now));
      set(
        'now-sub',
        manual ? t('입력값', 'Input') : file() ? t('기록값', 'Stored') : t('모의 조직액', 'Model fluid'),
      );
      for (const k of ['adaptive', 'neural']) {
        const p = issue.values[k].center;
        set(k, num(p));
        set(k + '-sub', 'Δ ' + sign(p - issue.profile.now));
      }
      for (let i = 0; i < 6; i++) value(i).value = iso(past[95 + i]);
      q('undo').disabled = !manual;
      q('audit').disabled = !!manual;
      q('audit-results').hidden = !!manual;
      q('private').hidden = !privateView();
      q('clear').disabled = !privateView();
      q('recalc').disabled = file();
      if (privateView()) {
        set(
          'private-title',
          manual
            ? t('바꾼 값으로 모의 예측', 'Forecast with edited readings')
            : t('기록에서만 계산', 'Local series only'),
        );
        set(
          'private-note',
          t(
            '직전 25시간 · 빈 구간은 연결하지 않습니다. 입력값으로 내장이나 혈액 상태를 역산하지 않습니다.',
            'Last 25 h. Gaps are left open. No anatomy or blood state is inferred from readings.',
          ),
        );
        set(
          'hist-detail',
          issue.profile.present +
            ' / 95 · ' +
            issue.profile.count +
            t('개 학습 구간', ' local windows') +
            ' · ' +
            t('중앙값 ', 'median ') +
            num(issue.profile.median) +
            ' mg/dL',
        );
      } else {
        set('private-title', '');
        set('private-note', '');
        set('hist-detail', '');
        q('history').replaceChildren();
      }
      scene.update(privateView() ? null : series, min);
      const person = series.day?.person;
      set(
        'context',
        person
          ? activity +
              ' ' +
              t('가상 프로필 ', 'Virtual profile ') +
              iso(person.height) +
              ' cm · ' +
              iso(person.mass) +
              ' kg · ' +
              t('공복 기준 ', 'fasting ') +
              iso(person.glucose) +
              ' mg/dL.'
          : activity,
      );
      group(when);
      answer();
    }
    function begin(input, label, minute = 0) {
      operation++;
      audit = null;
      manual = null;
      series = input;
      activity = label;
      q('file').value = '';
      at = R.locate(input, minute);
      q('audit-results').replaceChildren();
      if (!file()) {
        q('tau').value = series.path.tau;
        q('carbs').value = series.grams;
      }
      render();
      page('forecast');
    }
    function parameters() {
      if (!q('tau').checkValidity() || !q('carbs').checkValidity()) throw new RangeError('parameters');
      const tau = q('tau').valueAsNumber,
        grams = q('carbs').valueAsNumber;
      if (!Number.isFinite(tau) || !Number.isInteger(grams)) throw new RangeError('parameters');
      return [tau, grams];
    }
    function useDay() {
      q('prompt').value = '';
      begin(R.world(original), t('현재 전신의 일정입니다.', 'Uses the current Studio schedule.'), st.minute);
    }
    function simulate(raw) {
      q('prompt').value = raw;
      try {
        const input = R.enter(raw, original, ...parameters());
        const meal = input.day.events.find((e) => e.kind === 'meal');
        const message =
          t('입력한 조건 ', 'Schedule ') +
          input.day.events.length +
          (meal ? ' · ' + t('첫 식사 탄수화물 ', 'First meal carbs ') + iso(meal.amount) + ' g' : '') +
          t(' · 빠진 양이나 속도는 기본값을 사용합니다.', ' · Unspecified amounts and speeds use defaults.');
        begin(input, message, (meal?.at ?? input.day.events[0]?.at ?? 0) + 45);
      } catch (e) {
        // An invalid deep link needs a labelled fallback. A failed edit keeps the previous series.
        if (!series) {
          useDay();
          q('prompt').value = raw;
        }
        page('setup');
        showError(
          e.message === 'parameters'
            ? t('시정수 7.1~20.5분, 탄수화물 0~360 g을 입력하세요.', 'Use 7.1–20.5 min and 0–360 g.')
            : t(
                '문장을 적용하지 못해 이전 결과를 유지합니다. 예시처럼 시간과 양을 넣어 주세요.',
                'The sentence could not be applied. Previous results remain. Try including times and quantities.',
              ),
        );
      }
    }
    function review() {
      if (manual) return;
      audit ??= R.audit(series.data);
      const { scored, issued, stats } = audit;
      const rows = ['adaptive', 'neural', 'conditional', 'hold', 'trend'];
      q('audit-results').innerHTML =
        `<p>${file() ? t('로컬 기록', 'Local CSV') : t('가상 센서', 'Virtual series')} · ${t('채점 ', 'Scored ')}${scored} / ${issued} · mg/dL</p>` +
        (scored
          ? table(
              [c.metric, 'MAE', c.width, c.coverage],
              rows.map((k) => [c[k], num(stats[k].mae, 2), num(stats[k].width, 1), pct(stats[k].coverage)]),
            ) +
            `<p>${t(
              'MAE는 평균 절대오차입니다. 신경망의 두 행은 구간의 폭만 다릅니다. 이 한 시계열에서 확인한 결과이며 개인 정확도를 보증하지 않습니다.',
              'MAE is mean absolute error. The neural rows differ only in interval width. One replay cannot establish personal accuracy.',
            )}</p>`
          : t('15분 뒤에 측정값이 있는 시점이 없습니다.', 'No issue has a reading 15 minutes later.'));
    }
    async function loadFile(f) {
      q('file').value = '';
      if (!f) return;
      const token = ++operation;
      try {
        if (f.size > R.limit) throw new RangeError('size');
        const raw = await f.text();
        if (token !== operation || signal.aborted) return;
        const parsed = R.file(raw);
        begin(
          parsed,
          t(
            '로컬 자료를 사용합니다. 가상 센서와 연결되지 않습니다.',
            'Using local data, isolated from the simulation.',
          ),
          1500,
        );
      } catch (e) {
        if (token !== operation || signal.aborted) return;
        const detail = {
          history: t('측정값이 충분한 예측 시점이 없습니다.', 'No issue has enough recorded history.'),
          rows: t('101~1,441행이 필요합니다.', 'Use 101 to 1,441 readings.'),
          header: t('첫 행은 minute,glucose 입니다.', 'Use minute,glucose as the header.'),
          level: t('센서 범위는 20~600 mg/dL입니다.', 'Values must be 20–600 mg/dL.'),
          size: t('64 KiB 이하의 파일만 읽습니다.', 'Files must be at most 64 KiB.'),
        }[e.message];
        showError(
          t('파일을 적용하지 않았습니다. ', 'File was not applied. ') +
            (detail ||
              t(
                '열, 숫자 형식, 15분 간격을 확인하세요.',
                'Check columns, numeric values and 15 min spacing.',
              )),
        );
      }
    }
    choose('tab', (key) => {
      showError();
      page(key);
    });
    choose('range', bands);
    choose('group', group);
    click('simulate', () => simulate(q('prompt').value));
    click('example', () => {
      q('tau').value = 9.7;
      q('carbs').value = 195;
      simulate(example);
    });
    click('day', useDay);
    click('clear', useDay);
    click('reset-local', useDay);
    click('recalc', () => {
      if (file()) return;
      try {
        begin(R.world(series.day, ...parameters()), activity, R.minute(series, ix()));
      } catch {
        showError(t('시정수 7.1~20.5분, 탄수화물 0~360 g을 입력하세요.', 'Use 7.1–20.5 min and 0–360 g.'));
      }
    });
    on(q('prompt'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        simulate(q('prompt').value);
      }
    });
    const seek = (i) => {
      if (manual || !Number.isInteger(i) || i < 0 || i >= series.indices.length) return;
      at = i;
      render();
    };
    click('prev', () => seek(at - 1));
    click('next', () => seek(at + 1));
    on(clock, 'input', () => seek(Number(clock.value)));
    click('apply', () => {
      const a = Array.from({ length: 6 }, (_, i) => value(i).valueAsNumber);
      if (!a.every(M.valid))
        return showError(
          t('6개의 값을 모두 20~600 mg/dL로 입력하세요.', 'Use six readings in 20–600 mg/dL.'),
        );
      manual = a;
      render();
    });
    click('undo', () => {
      manual = null;
      render();
    });
    click('reveal', () => {
      if (manual) return;
      const y = series.data[ix() + 1];
      if (!M.valid(y)) {
        set('answer', t('다음 15분 값이 비어 있어 채점하지 않습니다.', 'Missing next reading. No score.'));
        return;
      }
      outcome = outcome ? null : M.grade(issue, y);
      answer();
    });
    click('audit', review);
    click('choose', () => q('file').click());
    on(q('file'), 'change', (e) => loadFile(e.target.files[0]));
    click('template', () =>
      save(new Blob([R.example()], { type: 'text/csv;charset=utf-8' }), 'hwm-example-sensor.csv'),
    );
    click('weights', () =>
      save(new Blob([S.SensorTrendData.raw], { type: 'application/json' }), 'sensor_trend_fit.json'),
    );
    const resize = new ResizeObserver(paint);
    resize.observe(board);
    resize.observe(q('private'));
    q('prompt').value = example;
    if (options.run) {
      begin(
        R.world(options.run),
        t(
          '식후 운동 비교에서 연 가상 센서입니다.',
          'Simulated series from the meal and exercise comparison.',
        ),
        options.minute,
      );
      q('prompt').value = '';
    } else if (options.day) useDay();
    else simulate(options.text || example);
    if (options.layer) scene.change(options.layer);
    if (options.results) page('results');
    return {
      dispose() {
        operation++;
        controller.abort();
        resize.disconnect();
        series = manual = past = issue = outcome = audit = null;
        q('file').value = '';
        for (let i = 0; i < 6; i++) value(i).value = '';
        shell.remove();
      },
    };
  }
  S.SensorTrendLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
