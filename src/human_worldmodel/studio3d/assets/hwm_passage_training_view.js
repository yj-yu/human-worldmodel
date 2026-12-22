/* Local training belongs to one open dialog. Nothing persists on its own. */
(function (S) {
  'use strict';
  const { pct } = S.PassagePlot;
  function toggle(t) {
    return `<button type="button" id="fp-training-toggle" aria-controls="fp-training" aria-expanded="false"><span id="fp-source"></span><strong>${t('모델 학습', 'Train model')}</strong>${S.WorldView.icon('down', 14)}</button>`;
  }
  function markup(t) {
    const button = (id, label, c = '') => `<button type="button" id="fp-${id}" class="${c}">${label}</button>`;
    return `<section id="fp-training" hidden aria-labelledby="fp-train-heading">
    <div class="fp-train-top"><strong id="fp-train-heading">${t('식후 센서 모델 학습', 'Fit a meal response model')}</strong>
      <span>${t('이 기기에서만', 'On this device')}</span></div>
    <p>${t('식전·식후 각 2시간의 5분 단위 기록을 씁니다. 원본과 모델을 전송하지 않습니다. 창을 닫으면 세션을 지웁니다.', 'Use 5-minute readings for two hours before and after each meal. Files stay on this device. Close the dialog to clear the session.')}</p>
    <div class="fp-train-actions">${button('train-demo', t('합성 80끼로 학습', 'Fit 80 synthetic meals'), 'ic-action')}
    ${button('template', t('예제 CSV 받기', 'Example CSV'))}
    ${button('pick-csv', t('내 CSV로 학습', 'Fit my CSV'))}
    ${button('pick-json', t('모델 불러오기', 'Load model'))}</div>
    <input id="fp-meals-file" type="file" accept=".csv,text/csv" hidden>
    <input id="fp-model-file" type="file" accept=".json,application/json" hidden>
    <details id="fp-how"><summary>${t('CSV 작성 방법과 한계', 'CSV format and limits')}</summary>
    <p>${t('식사 한 건에 한 행입니다. 예제 열 순서를 유지하고 source를 local로 바꾸세요. person은 익명 정수로, start_min은 첫날 자정 이후 누적 분으로 씁니다. 시작 구간은 5분에 맞춥니다.', 'Keep the example columns and one row per isolated meal. Use local for source, an anonymous integer for person and elapsed minutes since a local midnight for start_min. Align starts to a 5-minute grid.')}</p>
    <p>${t('offset_min은 구간 내 시작 분, duration_min은 먹은 시간입니다. 탄수화물 10~150 g, 지방 0~60 g, 단백질 0~75 g. 앞뒤 2시간에 다른 음식이 없는 식사만 씁니다.', 'Use offset_min within the first bin and duration_min for time eating. Carbs 10–150 g, fat 0–60 g, protein 0–75 g. Exclude other intake within two hours either side.')}</p>
    <p>${t('센서는 시간순으로 40~400 mg/dL입니다. 결측은 비웁니다. 식전 마지막 포함 18칸, 식후 20칸 이상이 필요합니다. 첫 1시간이 온전한 식사로 채점합니다.', 'Use 40–400 mg/dL in time order. Leave gaps blank. Include the last premeal bin, at least 18 premeal and 20 postmeal bins, with a complete first hour for evaluation.')}</p>
    <p>${t('개인 식별자는 넣지 마세요. 사용 권한이 있는 자료만 쓰세요.', 'Omit identifying details. Use only authorized data.')} CSV · 5,000 ${t('끼', 'meals')} · 4 MiB / JSON · 32 KiB</p></details>
    <div id="fp-working" hidden><progress max="1" value="0" aria-label="${t('학습 진행률', 'Training progress')}"></progress>${button('cancel-fit', t('취소', 'Cancel'))}</div>
    <p id="fp-train-note" role="status" hidden></p>
    <div id="fp-candidate" hidden>
      <div id="fp-result"></div>
      <p id="fp-risk">${t('개인 기록으로 만든 모델과 결과 파일에는 민감한 정보가 남을 수 있습니다.', 'Fitted parameters and results can retain sensitive information.')}</p>
      <div class="fp-train-actions">${button('use', t('이 모델로 탐색', 'Use this model'), 'ic-action')}
      ${button('save-model', t('모델 받기', 'Save model'))}
      ${button('save-report', t('검증 결과', 'Save scores'))}
      ${button('forget', t('지우기', 'Discard'))}</div>
    </div>
    <p>${t('첫 도달 탭의 센서 예측만 바뀝니다. 3D 전신 계산과 공개 연구 결과는 그대로입니다.', 'Only the first-visit sensor forecast changes. The 3D body solver and published study stay fixed.')}</p>
  </section>
  <div id="fp-contrast" hidden><span id="fp-delta"></span>${button('restore', t('공개 모델로', 'Use public model'))}<p id="fp-outside" hidden>${t('예측 평균이 센서 입력 범위 40~400 mg/dL를 벗어났습니다. 외삽에 주의하세요.', 'The predicted mean leaves the input range of 40–400 mg/dL. Treat this extrapolation with caution.')}</p></div>`;
  }
  function report(t, source, r) {
    const label = source === 'synthetic' ? t('합성 예제', 'Synthetic') : t('로컬 자료', 'Local data');
    if (!r)
      return `<strong>${label} · JSON</strong><p>${t('검증 점수가 없는 외부 매개변수입니다. 출처 표시는 파일이 제공한 값입니다.', 'Imported parameters without scores. The source label is supplied by the file.')}</p>`;
    const method =
      r.split === 'person' ? t('사람별 분리', 'Held-out people') : t('최근 25% 분리', 'Later 25% held out');
    const row = (name, value) => `<div><span>${name}</span><b>${value.toFixed(5)}</b></div>`;
    return `<strong>${label} · ${r.people}${t('명', ' people')} · ${r.meals}${t('끼', ' meals')}</strong>
  <p>${method} · ${r.scored_meals}${t('끼 평가', ' meals scored')}${r.embargoed ? ' · ' + r.embargoed + t('끼 경계 제외', ' excluded near split') : ''}</p>
  <div class="fp-train-scores">${row(t('전체 이력', 'Full history'), r.full_score)}${row(t('직전 오차', 'Last error'), r.adjacent_score)}${row(t('빈도만', 'Frequency'), r.frequency_score)}</div>
  <p>${t('검증용으로 뺀 식사의 누적확률 오차입니다. 낮을수록 좋습니다.', 'Held-out mean Brier scores. Lower is better.')}</p>
  <p>${t('+60분까지 20 mg/dL 상승 · 예측 ', '+20 mg/dL by +60 · Forecast ')}${pct(r.predicted_by_60)} · ${t('관측 ', 'Observed ')}${pct(r.observed_by_60)}</p>
  ${r.rank_warning ? `<p class="fp-caution">${t('훈련 묶음 중 12끼 이하인 경우가 있어 경로가 불안정할 수 있습니다.', 'At most 12 complete meals in a training split. Paths may be unstable.')}</p>` : ''}
  <p>${t('검증을 마친 뒤 전체 기록으로 다시 학습했습니다.', 'Refitted on all records after evaluation.')}</p>`;
  }
  function explain(t, err) {
    const messages = {
      size: t('최대 4 MiB, 식사 5,000건까지 가능합니다.', 'Use up to 4 MiB and 5,000 meals.'),
      header: t('예제와 같은 CSV 열 이름과 순서가 필요합니다.', 'Use the example CSV header and column order.'),
      fields: t(
        '값과 열 개수, 시간, 익명 번호를 확인하세요.',
        'Check numbers, fields, times and anonymous codes.',
      ),
      meal: t(
        '시간이나 영양소가 학습 범위를 벗어납니다.',
        'Timing or nutrient amount outside the training range.',
      ),
      bins: t('센서 범위나 결측 구간을 확인하세요.', 'Check missing or out-of-range sensor bins.'),
      overlap: t(
        '같은 사람의 식사가 중복되거나 간격이 2시간 미만입니다.',
        'Some meals overlap or are less than two hours apart.',
      ),
      mix: t('합성 자료와 로컬 자료를 한 파일에 섞지 마세요.', 'Keep synthetic and local data separate.'),
      split: t(
        '학습과 평가 양쪽에 첫 1시간이 온전한 식사가 필요합니다.',
        'Need complete first hours on both sides of the split.',
      ),
      embargo: t(
        '학습과 평가 사이에 4시간 간격을 둘 수 없습니다.',
        'No training meals left after a four-hour gap.',
      ),
      json: t(
        '모델 파일을 확인하세요. hwm.cgm-path.v1, 최대 32 KiB입니다.',
        'Check model file. Expected hwm.cgm-path.v1 up to 32 KiB.',
      ),
    };
    return (
      (err.line ? String(err.line) + t('행 · ', ' · ') : '') +
      (Object.hasOwn(messages, err.message) ? messages[err.message] : t('파일을 확인하세요.', 'Check the file.'))
    );
  }
  function create(root, t, signal, { save, redraw }) {
    const $ = (k) => root.querySelector('#fp-' + k);
    const on = (k, fn, event = 'click') => $(k).addEventListener(event, fn, { signal });
    let active, candidate, job;
    function note(value = '', warn = false) {
      const el = $('train-note');
      el.hidden = !value;
      el.classList.toggle('fp-caution', warn);
      el.textContent = value;
    }
    function expand(open) {
      $('training').hidden = !open;
      $('training-toggle').setAttribute('aria-expanded', String(open));
    }
    function refresh() {
      const source = active?.source;
      const title =
        source === 'synthetic'
          ? t('합성 모델', 'Synthetic')
          : source === 'local'
            ? t('로컬 모델', 'Local model')
            : t('공개 · 브르노', 'Public · Brno');
      $('source').textContent = title;
      $('training-toggle').classList.toggle('fp-custom', !!active);
      $('contrast').hidden = !active;
      $('candidate').hidden = !candidate;
      $('result').innerHTML = candidate ? report(t, candidate.model.source, candidate.report) : '';
      $('save-report').hidden = !candidate?.report;
      $('use').disabled = !candidate || candidate.model === active;
      $('use').textContent =
        active && candidate?.model === active ? t('사용 중', 'In use') : t('이 모델로 탐색', 'Use this model');
    }
    function select(model) {
      active = model;
      note();
      refresh();
      expand(false);
      $('training-toggle').focus({ preventScroll: true });
      redraw();
      if (root.clientWidth < 900) root.querySelector('.fp-options').scrollIntoView({ block: 'start' });
      else $('training-toggle').scrollIntoView({ block: 'nearest' });
    }
    function warn() {
      active = undefined;
      refresh();
      expand(true);
      note(
        t(
          '이 관측에서 수치가 불안정해 공개 모델로 돌아왔습니다.',
          'Unstable forecast at this prefix. Restored the public model.',
        ),
        true,
      );
    }
    function compare(custom, reference, projected) {
      if (!active) return;
      const change = 100 * (custom - reference);
      $('delta').textContent =
        t('같은 일정 · +60분 도달 · 공개 ', 'Same plan · By +60 · Public ') +
        pct(reference) +
        ' → ' +
        pct(custom) +
        ' (' +
        (change > 0 ? '+' : '') +
        change.toFixed(1) +
        t('%p)', ' pp)');
      const outside = projected.some((x) => x < 40 || x > 400);
      $('outside').hidden = !outside;
    }
    function busy(value) {
      $('working').hidden = !value;
      $('working').querySelector('progress').value = 0;
      $('training').setAttribute('aria-busy', String(value));
      for (const k of ['pick-csv', 'pick-json', 'train-demo', 'forget', 'use']) $(k).disabled = value;
      if (!value) refresh();
    }
    const cancel = () => {
      job?.abort();
      job = undefined;
    };
    signal.addEventListener(
      'abort',
      () => {
        cancel();
        active = candidate = undefined;
        $('meals-file').value = $('model-file').value = '';
      },
      { once: true },
    );
    async function prepare(file, json = false) {
      if (job || signal.aborted) return;
      const task = new AbortController();
      job = task;
      busy(true);
      note(
        json
          ? t('모델 확인 중…', 'Checking model…')
          : t('검증 후 모델을 학습합니다…', 'Evaluating and refitting…'),
      );
      try {
        if (file?.size > (json ? 32768 : S.PassageTrainer.maxBytes)) throw RangeError('size');
        const text = file ? await file.text() : S.MealSample;
        if (job !== task) return;
        const result = json
          ? { model: S.Passage.local(text) }
          : await S.PassageTrainer.train(text, {
              signal: task.signal,
              progress: (v) => {
                $('working').querySelector('progress').value = v;
              },
            });
        if (job !== task) return;
        candidate = result;
        note(
          t(
            '새 모델이 준비됐습니다. 사용할 때까지 현재 예측을 유지합니다.',
            'Ready. The forecast stays unchanged until you apply the model.',
          ),
        );
      } catch (e) {
        if (job === task) note(explain(t, json ? RangeError('json') : e), true);
      } finally {
        if (job === task) {
          job = undefined;
          busy(false);
        }
      }
    }
    on('training-toggle', () => expand($('training').hidden));
    on('train-demo', () => prepare());
    on('cancel-fit', () => {
      cancel();
      busy(false);
      note(t('학습을 취소했습니다.', 'Cancelled.'));
    });
    for (const [format, id] of [
      ['csv', 'meals-file'],
      ['json', 'model-file'],
    ]) {
      on('pick-' + format, () => $(id).click());
      on(
        id,
        () => {
          const file = $(id).files[0];
          $(id).value = '';
          if (file) prepare(file, format === 'json');
        },
        'change',
      );
    }
    on('template', () =>
      save(new Blob([S.MealSample], { type: 'text/csv;charset=utf-8' }), 'demo.hwm-episodes.csv'),
    );
    function download(kind, indent) {
      const o = candidate?.[kind];
      if (o)
        save(
          new Blob([JSON.stringify(o, null, indent) + '\n'], { type: 'application/json' }),
          candidate.model.source + '.hwm-' + kind + '.json',
        );
    }
    on('save-model', () => download('model', 0));
    on('save-report', () => download('report', 2));
    on('use', () => {
      if (candidate) select(candidate.model);
    });
    on('restore', () => select());
    on('forget', () => {
      candidate = undefined;
      select();
    });
    refresh();
    return {
      get model() {
        return active;
      },
      warn,
      compare,
    };
  }
  S.PassageTrainingView = Object.freeze({ toggle, markup, create });
})(globalThis.HWMStudio);
