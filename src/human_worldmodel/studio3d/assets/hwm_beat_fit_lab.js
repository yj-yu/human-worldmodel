/* Private, opt-in local fitting. A selected file is never sent or kept
 * in storage. Changing the data source invalidates earlier scores. */
(function (S) {
  'use strict';
  const R = S.BeatRows,
    F = S.BeatFit,
    V = S.BeatFitView;
  function create(host, l, { save, current, software, initial }) {
    const { t } = l;
    const el = (k) => host.querySelector('#btf-' + k);
    const btn = (k) => host.querySelector('[data-btf="' + k + '"]');
    const set = (k, v) => (el(k).textContent = v);
    const control = new AbortController();
    const on = (e, k, cb) => e.addEventListener(k, cb, { signal: control.signal });
    const placeholder = t(
      '신호를 선택하고 학습 또는 평가를 실행하세요.',
      'Choose a signal, then fit or evaluate a model.',
    );
    const preview = V.createPreview(host, l, { software, initial });
    let demo = true,
      report,
      model,
      disposed = false,
      revision = 0,
      busy = false,
      origin;
    const ms = (v) => v.toFixed(2) + ' ms';
    const plot = el('plot'),
      position = el('row');
    const predicted = () => el('method').value;
    el('method').value = 'fresh';
    el('noise').value = 18;
    el('lag').value = 0;
    function reset() {
      revision++;
      model = null;
      report = null;
      preview.clear();
      position.removeAttribute('aria-valuetext');
      el('results').hidden = true;
      el('no-result').hidden = false;
      delete host.dataset.rows;
      delete host.dataset.delta;
      delete host.dataset.locked;
      set('name', '');
      set('notice', '');
      set('no-result', placeholder);
      el('table').replaceChildren();
      for (const k of [
        'mae-a',
        'mae-b',
        'coverage',
        'count',
        'current',
        'delta',
        'observed',
        'predicted',
        'elapsed',
      ])
        set(k, '');
      plot.width = plot.width;
      position.max = 0;
      position.value = 0;
    }
    function locks() {
      btn('fit').disabled = busy;
      btn('frozen').disabled = busy || !el('json').files.length;
      host.setAttribute('aria-busy', String(busy));
    }
    function source(value) {
      reset();
      demo = value;
      host.dataset.mode = demo ? 'synthetic' : 'local';
      btn('synthetic').setAttribute('aria-pressed', String(demo));
      btn('local').setAttribute('aria-pressed', String(!demo));
      el('own').hidden = demo;
      el('demo').hidden = !demo;
      if (demo) el('input').value = '';
      origin = current();
      values();
      locks();
    }
    function values() {
      for (const k of ['lag', 'noise']) set(k + '-out', el(k).value + ' ms');
      const q = origin;
      btn('sync').hidden = !demo || ['gain', 'peak', 'hr', 'rate'].every((k) => q[k] === current()[k]);
      set(
        'origin',
        q.hr.toFixed(1) +
          ' bpm · ' +
          q.rate.toFixed(1) +
          t(' 회/분 호흡', ' breaths/min') +
          ' · ±' +
          (q.gain * 100).toFixed(2) +
          t('% · 최고점 ', '% · peak ') +
          (q.peak * 100).toFixed(1) +
          '% · 250 Hz',
      );
    }
    const simulation = () =>
      R.synthetic({
        hr: origin.hr,
        rate: origin.rate,
        gain: origin.gain,
        peak: origin.peak,
        noise: el('noise').valueAsNumber,
        lag: el('lag').valueAsNumber / 1000,
      });
    function read() {
      if (!report || disposed || host.hidden) return;
      const index = position.valueAsNumber;
      const key = predicted();
      const row = report.observed[index];
      const selected = (row.sample / model.rate).toFixed(3) + ' s';
      const error = Math.abs(row.predictions[key] - row.target);
      set('current', selected + ' · ' + t('오차 ', 'error ') + ms(error));
      position.setAttribute('aria-valuetext', el('current').textContent);
      V.chart(plot, report.observed, model.rate, key, index);
      preview.show(row.target, row.predictions[key]);
    }
    function show(block, loaded) {
      el('results').hidden = false;
      el('no-result').hidden = true;
      host.dataset.rows = String(report.observed.length);
      host.dataset.delta = String(report.delta);
      host.dataset.locked = String(loaded);
      const title = demo ? t('가상 호흡과 박동', 'Simulated trace') : t('이 기기의 기록', 'Local recording');
      const method = loaded
        ? model.synthetic
          ? t('저장한 가상 계수', 'Saved synthetic fit')
          : t('저장한 계수', 'Saved fit')
        : t('새로 학습', 'New fit');
      set('name', title + ' · ' + method);
      set('count', model.rate + ' Hz · ' + t('평가 ', 'Test ') + report.observed.length);
      set('mae-a', ms(report.mae.history));
      set('mae-b', ms(report.mae.fresh));
      set('delta', (report.delta > 0 ? '+' : '') + ms(report.delta));
      const names = V.methods(t);
      el('table').replaceChildren(
        ...F.methods.map((key) => {
          const line = document.createElement('div'),
            left = document.createElement('span'),
            right = document.createElement('b');
          left.textContent = names[key];
          right.textContent = ms(report.mae[key]);
          line.append(left, right);
          line.dataset.method = key;
          return line;
        }),
      );
      const support = loaded
        ? t('기존 학습 구간 ', 'Previously fitted on ') + model.n
        : t('학습 20~120초 ', 'Fit 20–120 s ') + block.train.rows.length + '/' + block.train.triggers;
      set(
        'coverage',
        support +
          ' · ' +
          t('평가 120~260초 ', 'Test 120–260 s ') +
          block.test.rows.length +
          '/' +
          block.test.triggers +
          ' · ' +
          t('300~2,000 ms 조건을 만족한 평가 구간 ', 'Test rows meeting the 300–2,000 ms rule ') +
          report.regular,
      );
      position.max = report.observed.length - 1;
      position.value = Math.floor(report.observed.length / 2);
      set(
        'notice',
        loaded
          ? t('불러온 계수를 그대로 평가했습니다.', 'Evaluated the imported model unchanged.')
          : t(
              '학습한 계수를 고정하고 이후 박동을 평가했습니다.',
              'Scored later beats with the fitted model held fixed.',
            ),
      );
      read();
    }
    function message(error) {
      const messages = {
        'beat-length': t('300초 이하, 48 MiB 이하의 신호를 넣으세요.', 'Use at most 300 seconds and 48 MiB.'),
        'beat-rate': t('주파수는 4~5,000 사이 정수입니다.', 'Use a whole sample rate from 4 to 5,000 Hz.'),
        'beat-header': t(
          '첫 줄에 resp,beat 두 열만 입력하세요.',
          'Expected just resp,beat in the first row.',
        ),
        'beat-row': t(
          '호흡 신호는 숫자 또는 빈칸, 박동 표시는 0 또는 1이어야 합니다.',
          'Use a number or blank for RESP and 0 or 1 for the beat.',
        ),
        'beat-beats': t(
          '한 채널의 박동을 3,000개까지 넣으세요.',
          'Use up to 3,000 beat annotations from one channel.',
        ),
        'beat-json': t('저장했던 박동 모델 JSON을 선택하세요.', 'Select a saved beat model JSON file.'),
        'beat-model': t(
          '박동 모델 형식이나 숫자를 확인하세요.',
          'Check the beat model format and numeric values.',
        ),
        'beat-train': t(
          '20~120초에 온전한 학습 구간이 40개 이상 필요합니다.',
          'At least 40 complete calibration rows are required in 20–120 s.',
        ),
        'beat-test': t(
          '120~260초에 온전한 평가 구간이 50개 이상 필요합니다.',
          'At least 50 complete test rows are required in 120–260 s.',
        ),
        'beat-mismatch': t(
          '모델과 기록의 표본 주파수가 다릅니다.',
          'Model and recording sample rates differ.',
        ),
        'beat-input': t('먼저 호흡과 박동 CSV를 선택하세요.', 'Choose a respiration and beats CSV first.'),
      };
      return (
        messages[error.message] ?? t('이 기록을 계산할 수 없습니다.', 'Could not evaluate this recording.')
      );
    }
    async function evaluate(loaded) {
      if (busy || disposed) return;
      reset();
      const token = revision;
      busy = true;
      locks();
      set('notice', t('기기에서 계산 중…', 'Computing locally…'));
      try {
        let frozen = null;
        if (loaded) {
          const f = el('json').files[0];
          if (!f || f.size > 65536) throw RangeError('beat-json');
          const text = await f.text();
          if (disposed || token !== revision) return;
          try {
            frozen = F.validate(JSON.parse(text));
          } catch {
            throw RangeError('beat-model');
          }
        }
        let input;
        if (demo) input = simulation();
        else {
          const f = el('input').files[0];
          if (!f) throw RangeError('beat-input');
          if (f.size > R.fileLimit) throw RangeError('beat-length');
          const text = await f.text();
          if (disposed || token !== revision) return;
          input = R.parse(text, el('rate').valueAsNumber);
        }
        const block = R.rows(input);
        model = frozen ?? F.fit(block, demo);
        report = F.score(model, block);
        show(block, loaded);
        if (!host.hidden && btn('settings').offsetWidth) {
          host.scrollTop = 0;
          if (!demo || host.contains(document.activeElement)) el('results').focus({ preventScroll: true });
        }
      } catch (error) {
        if (!disposed && revision === token) {
          reset();
          set('notice', message(error));
          set('no-result', message(error));
        }
      } finally {
        busy = false;
        if (!disposed) locks();
      }
    }
    on(host, 'click', (e) => {
      const item = e.target.closest('[data-btf]');
      if (!item || item.disabled) return;
      const k = item.dataset.btf;
      if (k === 'sync' && demo) {
        origin = current();
        values();
        evaluate(false);
      } else if (k === 'settings') {
        btn(demo ? 'synthetic' : 'local').focus({ preventScroll: true });
        host.scrollTop +=
          btn('local').closest('aside').getBoundingClientRect().top - host.getBoundingClientRect().top;
      } else if (k === 'clear') {
        el('input').value = el('json').value = '';
        reset();
        locks();
        set(
          'notice',
          t(
            '기기의 파일은 그대로 두고 화면의 기록과 결과를 지웠습니다.',
            'Cleared the in-app record and results. Files on disk are unchanged.',
          ),
        );
      } else if (k === 'synthetic' || k === 'local') source(k === 'synthetic');
      else if (k === 'fit' || k === 'frozen') evaluate(k === 'frozen');
      else if (k === 'example')
        save(
          new Blob([R.example(simulation())], { type: 'text/csv;charset=utf-8' }),
          'beat-example-250hz.csv',
        );
      else if (report) {
        if (k === 'weights') save(...F.file(model));
        else if (k === 'export') save(...F.table(report, model.rate));
        else if (k === 'play') preview.start();
        else if (k === 'front') preview.front();
        else if (k === 'worst') {
          const error = (v) => Math.abs(v.predictions[predicted()] - v.target);
          position.value = report.observed.reduce(
            (best, v, i, arr) => (error(v) > error(arr[best]) ? i : best),
            0,
          );
          read();
        }
      }
    });
    for (const k of ['lag', 'noise', 'rate'])
      on(el(k), 'input', () => {
        reset();
        values();
      });
    for (const k of ['input', 'json'])
      on(el(k), 'change', () => {
        reset();
        locks();
      });
    on(el('time'), 'input', () => {
      preview.pause();
      preview.draw();
    });
    on(el('layer'), 'change', () => preview.draw());
    on(position, 'input', read);
    on(el('method'), 'change', read);
    on(plot, 'pointerdown', (e) => {
      if (e.button !== 0 || !report) return;
      const rect = plot.getBoundingClientRect();
      position.value = V.pick(report.observed, model.rate, e.clientX - rect.left, rect.width);
      read();
    });
    const resize = () => {
      if (report && !disposed && !host.hidden) {
        V.chart(plot, report.observed, model.rate, predicted(), position.valueAsNumber);
        preview.draw();
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(plot);
    on(document, 'visibilitychange', () => {
      if (document.hidden) preview.pause();
    });
    source(true);
    evaluate(false);
    return {
      resize() {
        values();
        resize();
      },
      pause: preview.pause,
      dispose() {
        disposed = true;
        report = model = null;
        revision++;
        observer.disconnect();
        control.abort();
        preview.dispose();
      },
    };
  }
  S.BeatFitLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
