/* Five-second sensor playback shares the 3D clock with the exercise lab.
 * Local summaries drive only the overlay and the change detector. */
(function (S) {
  'use strict';
  const T = S.OnsetTrack,
    V = S.OnsetView,
    P = S.EffortPlot;
  function create({ root, q, t, c, get, options, signal, refresh, stop, save, compare, current }) {
    let source = null,
      local = null,
      sample = false,
      track = null,
      selected = 0;
    let stamp = '',
      request = 0,
      open = !!options.onsetFile;
    let key = options.onsetModel ?? 'both';
    const el = (id) => q('os-' + id);
    const text = (id, x) => {
      if (el(id).textContent !== x) el(id).textContent = x;
    };
    const tell = (x) => {
      text('error', x);
      el('error').hidden = !x;
    };
    const on = (node, event, fn) => node.addEventListener(event, fn, { signal });
    const click = (id, fn) => on(el(id), 'click', fn);
    const csv = (body, name) => save(new Blob([body], { type: 'text/csv;charset=utf-8' }), name);
    const alt = (k) => (k < 8 ? 'site' + k : 'pod' + (k - 8));
    function update() {
      const { run } = get();
      if (source !== run) {
        if (source) {
          request++;
          local = null;
          sample = false;
          tell('');
        }
        source = run;
      }
      const next = local ?? (run.locked ? T.group(run.key) : null);
      if (!next) open = true;
      if (next !== track) {
        track = next;
        stamp = '';
        if (track) {
          selected = track.source === 'local' ? 0 : 8;
          const methods = V.methods(t, track.kind);
          if (!Object.hasOwn(methods, key)) key = Object.keys(methods)[0];
          el('model').innerHTML = P.options(methods);
          el('span').innerHTML = track.frames
            .map((f, i) => `<option value="${i}">${V.span(f.issued - 15, f.issued, track.offset)}</option>`)
            .join('');
        } else open = true;
      }
    }
    function getView() {
      update();
      return track ? T.snapshot(track, get().time, selected) : null;
    }
    function add(v) {
      const x = getView();
      if (!x) return { ...v, onset: null, measures: { heat: null, motion: null, emg: null, trace: [] } };
      return { ...v, onset: x, measures: T.signals(x) };
    }
    function fileBox() {
      el('open').setAttribute('aria-expanded', String(open));
      el('user').hidden = !open;
      el('forget').disabled = !local;
      const kind = el('kind').value;
      const emg = t(
        '근전도는 좌우 8개씩 정류·평활 진폭의 5초 평균입니다.',
        'For EMG use 5 s mean envelope amplitudes for eight muscles per side.',
      );
      const acc = t(
        '가속도는 각 축의 평균을 뺀 3축 벡터의 5초 RMS입니다.',
        'Use the 5 s RMS magnitude after subtracting the mean of each acceleration axis.',
      );
      text(
        'format',
        [
          kind === 'emg' || kind === 'both' ? emg : '',
          kind !== 'emg' ? acc : '',
          t(
            '첫 열은 5, 10, 15…초입니다. 빠진 칸과 0은 허용하지 않습니다.',
            'The first column runs 5, 10, 15… seconds. Values must be positive and complete.',
          ),
        ]
          .filter(Boolean)
          .join(' '),
      );
    }
    function sync() {
      update();
      stamp = '';
      fileBox();
      el('main').hidden = !track;
      if (!track) {
        text(
          'source',
          t(
            '이 운동에는 5초 기록이 없습니다. 양식을 불러오거나 집단 예시를 선택하세요.',
            'No five-second readings for this exercise. Load a file or choose a recorded example.',
          ),
        );
        return;
      }
      el('span').value = String(selected);
      el('model').value = key;
      el('prev').disabled = selected === 0;
      el('next').disabled = selected + 1 === track.frames.length;
      el('old').hidden = !!local;
      if (local)
        q('cohort').textContent = t(
          '이 동작은 신호 위치를 보여 주는 예시입니다. 센서 파일로 동작을 추정하지 않습니다.',
          'The selected motion illustrates sensor locations. The file does not determine the pose.',
        );
      el('cards').classList.toggle('os-two', !!local);
      const source = sample ? t('가상 예시', 'Synthetic') : t('기기 파일', 'Local file');
      text(
        'source',
        local
          ? source +
              ' · ' +
              (track.end + 30) +
              ' s · ' +
              t(
                '측정 시각은 파일 기준입니다. 선택 구간을 3D의 0~15초에 맞춥니다. 동작과 심폐 수치는 기존 예시입니다.',
                'Times use your file clock. The selected interval aligns to 0–15 s in 3D. Motion and vital signs still illustrate the exercise example.',
              )
          : t(
              '학습에서 한 명씩 제외한 뒤 계산한 전환 확률의 평균입니다.',
              'Mean switch probabilities from held-out participants.',
            ),
      );
    }
    function jump(delta, camera = null) {
      if (!track) return;
      const at = track.source === 'local' ? 0 : track.frames[selected].issued - 15;
      refresh(at + delta, 'clock', false, camera);
    }
    function select(i) {
      if (!Number.isInteger(i) || !track?.frames[i]) return;
      selected = i;
      jump(15);
    }
    function card(id, prob) {
      const button = el(id);
      button.querySelector('strong').textContent = V.pct(prob);
      button.style.setProperty('--progress', ((prob ?? 0) * 100).toFixed(3) + '%');
      button.setAttribute(
        'aria-pressed',
        String(prob != null && id !== 'old' && (id === 'later') === !!el('later').dataset.ready),
      );
    }
    function paint(v) {
      const x = v.onset;
      if (!x) return;
      const { site, recorder, layer } = get();
      const probe = layer === 'sensors' ? 8 + recorder : site;
      const token = [key, selected, Math.floor(x.time / 5), layer, probe].join('/');
      q('badge').textContent = local
        ? t('센서만 · 5초', 'Sensors only · 5 s')
        : t('5초 신호', '5 s signals') + ' · n = ' + x.n;
      if (local)
        q('method').textContent = v.measured
          ? t('예시 심폐 · 관측', 'Demo vitals · observed')
          : t('예시 심폐 · 예측', 'Demo vitals · model');
      if (token === stamp) return;
      stamp = token;
      const f = x.focus;
      el('later').dataset.ready = f.later ? 'yes' : '';
      card('old', f.original);
      card('now', f.now?.[key]);
      card('later', f.later?.[key]);
      el('later').disabled = !x.delay;
      text('stamp', t('판정', 'Decision') + ' · ' + V.stamp(f.issued, x.offset));
      text(
        'later-at',
        x.delay
          ? t('추가 관측', 'Recheck') + ' · ' + V.stamp(f.issued + 15, x.offset)
          : t('추가 15초 없음', 'Incomplete follow-up'),
      );
      el('chart').innerHTML = V.chart(t, x, key, c, probe);
      el('latest').disabled = !x.list.length;
      text(
        'at',
        v.measures.at == null
          ? t('선택 구간 밖', 'Outside interval')
          : V.stamp(v.measures.at - x.offset, x.offset),
      );
      const focus = root.ownerDocument.activeElement?.closest('[data-os-probe]')?.dataset.osProbe;
      el('matrix').innerHTML = V.matrix(t, c, x, probe);
      if (focus != null)
        el('matrix')
          .querySelector('[data-os-probe="' + focus + '"]')
          ?.focus({ preventScroll: true });
      const steps = el('steps');
      const index = root.ownerDocument.activeElement?.dataset.osAt;
      steps.innerHTML = Array.from({ length: 7 }, (_, i) => {
        const d = 5 * i,
          at = x.anchor + d;
        const active = x.time >= at && x.time < at + 5;
        return `<button type="button" data-os-at="${d}" aria-pressed="${active}" aria-label="${V.stamp(at, x.offset)}" ${at > x.end ? 'disabled' : ''}>${String(at + x.offset).replace('-', '−')}</button>`;
      }).join('');
      if (index != null) steps.querySelector('[data-os-at="' + index + '"]')?.focus({ preventScroll: true });

      q('how').textContent = local
        ? t(
            '동작과 심폐 수치는 예시입니다. 파일은 해당 위치의 신호와 전환 감지에만 사용합니다.',
            'Motion and vital signs are illustrative. Only the sensor overlay and detector use the file.',
          )
        : t(
            '동작은 재구성했습니다. 5초 신호는 선택한 구간 직전 30초와 비교합니다. 감지 결과는 운동을 바꾸지 않습니다.',
            'Motion reconstructed. Five-second values use the 30 s before the selected interval. Scores leave activity unchanged.',
          );
    }
    function apply(track, synthetic) {
      local = track;
      sample = synthetic;
      tell('');
      open = false;
      update();
      const candidates = T.indices[track.kind];
      const pos = track.kind === 'both' ? 2 : candidates[0];
      jump(15, alt(pos));
    }
    function error(e) {
      const messages = {
        'onset-header': t(
          '열 이름과 순서를 양식과 맞춰 주세요.',
          'Match the column names and order to the template.',
        ),
        'onset-spacing': t(
          '열 개수와 시각을 확인하세요. 5초 간격이며 빈 행을 허용하지 않습니다.',
          'Check column counts and times. Use 5 s spacing with no blank rows.',
        ),
        'onset-value': t(
          '모든 측정 칸에 0보다 큰 숫자를 넣어 주세요.',
          'Fill every measurement with a positive number.',
        ),
        'onset-size': t('파일 크기는 최대 1 MiB입니다.', 'Maximum file size is 1 MiB.'),
        'onset-range': t('45초 이상, 1시간 이내의 기록을 사용하세요.', 'Use 45 seconds to one hour of data.'),
      };
      tell(
        messages[e?.message] ??
          t(
            '파일을 읽지 못했습니다. 기존 기록을 유지합니다.',
            'Could not read this file. The previous selection is unchanged.',
          ),
      );
    }
    click('open', () => {
      open = !open;
      fileBox();
    });
    on(el('kind'), 'change', fileBox);
    click('form', () => csv(T.template(el('kind').value), 'hwm-synthetic-5s-' + el('kind').value + '.csv'));
    click('example', () => {
      request++;
      apply(T.local(T.parse(T.template(el('kind').value))), true);
    });
    click('forget', () => {
      request++;
      local = null;
      sample = false;
      tell('');
      el('file').value = '';
      update();
      if (track) jump(15, 'emg');
      else refresh();
    });
    on(el('file'), 'change', async () => {
      const file = el('file').files?.[0];
      el('file').value = '';
      if (!file) return;
      const token = ++request;
      stop();
      try {
        if (file.size > T.limit) throw new RangeError('onset-size');
        const body = await file.text();
        if (signal.aborted || token !== request || !current()) return;
        apply(T.local(T.parse(body)), false);
      } catch (e) {
        if (!signal.aborted && token === request && current()) error(e);
      }
    });
    on(el('model'), 'change', () => {
      key = el('model').value;
      refresh();
    });
    on(el('span'), 'change', () => select(+el('span').value));
    click('prev', () => select(selected - 1));
    click('next', () => select(selected + 1));
    click('old', () => jump(15));
    click('now', () => jump(15));
    click('later', () => jump(30));
    click('latest', () => {
      const v = getView();
      if (!v?.list.length) return;
      select(v.list.length - 1);
    });
    click('compare', () => compare(key, !!getView()?.focus.later));
    on(el('matrix'), 'click', (e) => {
      const b = e.target.closest('[data-os-probe]');
      if (!b) return;
      const camera = alt(+b.dataset.osProbe);
      const col = e.target.closest('[data-os-cell]')?.dataset.osCell;
      const x = getView();
      if (col != null && +col >= 6 && x.anchor + (+col - 5) * 5 <= x.end) jump((+col - 5) * 5, camera);
      else if (T.signals(x).at == null) jump(15, camera);
      else refresh(get().time, 'clock', false, camera);
      const stage = q('stage');
      if (stage.getBoundingClientRect().top < 0)
        stage.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    on(el('chart'), 'click', (e) => {
      const svg = el('plot'),
        matrix = svg?.getScreenCTM();
      if (!matrix || !svg.contains(e.target)) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      const col = Math.round((pt.x - 48) / Number(svg.dataset.gap));
      if (col >= 0 && col < +svg.dataset.length) select(+svg.dataset.start + col);
    });
    on(el('steps'), 'click', (e) => {
      const b = e.target.closest('[data-os-at]');
      if (b) jump(+b.dataset.osAt);
    });
    function exportScores() {
      stop();
      const x = getView();
      if (x) csv(T.csv(x), 'hwm-change-' + (x.time + x.offset).toFixed(2) + 's.csv');
    }
    click('export', exportScores);
    click('weights', () =>
      save(new Blob([S.EffortOnset.save()], { type: 'application/json' }), 'hwm-effort-onset.json'),
    );
    signal.addEventListener(
      'abort',
      () => {
        request++;
        track = source = local = null;
      },
      { once: true },
    );
    function camera() {
      update();
      if (!track) return 'body';
      const { site, recorder, layer } = get();
      const possible = T.indices[track.kind];
      const k = layer === 'sensors' ? 8 + recorder : site;
      // On return, a waist-only recording still needs the waist view.
      if (local) return alt(possible.includes(k) ? k : possible[0]);
      return 'emg';
    }
    return { sync, add, paint, camera, exportScores };
  }
  S.OnsetLab = Object.freeze({ create });
})(globalThis.HWMStudio);
