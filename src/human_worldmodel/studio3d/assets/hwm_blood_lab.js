/* The marker study never writes to the apartment, the tissue or the
 * existing challenge input. Changing a marker updates all four forecasts. */
(function (S) {
  'use strict';
  const B = S.BloodResponse,
    T = S.BloodTrain,
    V = S.BloodView;
  function create(root, t, params, save, explore, stage) {
    const el = (id) => root.querySelector('#br-' + id),
      button = (id) => root.querySelector('[data-br="' + id + '"]');
    const labels = V.names(t),
      showing = () => root.dataset.mode === '3';
    const caption = el('caption');
    root.querySelector('.is-stage').appendChild(caption);
    let pack = B.reference(),
      x,
      q,
      j = 0,
      section = params.section || 0,
      disposed = false,
      generation = 0;
    const range = (k) => [
      Math.min(pack.cuts[0][k], pack.model.center[k]),
      Math.max(pack.cuts[4][k], pack.model.center[k]),
    ];
    const examples = () => [3, 1, 1, 3].map((r, i) => pack.cuts[r][i]);
    function renderPlot() {
      if (!disposed && q && showing() && !section) V.plot(el('plot'), t, j, pack, q);
    }
    const resize = new ResizeObserver(renderPlot);
    resize.observe(el('plot'));
    let mask = 15;
    const readings = () => x.map((v, k) => (mask & (1 << k) ? v : null));
    const missing = t('미관측', 'Missing');
    const studySelect = el('score-set');
    const chips = Array.from({ length: 16 }, (_, i) => button('mask' + i));
    const describe = (m) => labels.filter((_, i) => m & (1 << i)).join(', ') || t('입력 없음', 'No readings');
    function sources() {
      studySelect.replaceChildren();
      if (pack.subsets)
        studySelect.add(new Option(t('한 명씩 제외', 'Leave one out') + ' · ' + pack.model.n, 'fit'));
      if (test?.subsets) {
        const title = test.example ? t('합성 평가', 'Synthetic test') : t('내 평가 파일', 'Evaluation CSV');
        studySelect.add(new Option(title + ' · ' + test.n, 'test'));
        studySelect.value = 'test';
      }
      const ready = studySelect.length > 0;
      el('combinations').hidden = !ready;
      if (!ready) el('combinations').open = false;
      studySelect.disabled = studySelect.length < 2;
      comparison();
    }
    function comparison() {
      const group = studySelect.value;
      const scores = group === 'test' ? test?.subsets : pack.subsets;
      if (!scores || !group) return;
      const row = scores[mask].mae;
      const details = el('combinations');
      details.dataset.cohort = group;
      const caption = labels[j] + ' · ' + row[j + 1].toFixed(3);
      el('score').textContent = (group === 'test' ? t('별도 평가 · ', 'Test · ') : '') + caption;
      el('picked').textContent =
        describe(mask) + ' → ' + caption + t(' · 종합 ', ' · Overall ') + row[0].toFixed(3);
      chips.forEach((chip, m) => {
        const error = scores[m].mae[j + 1].toFixed(3);
        const title = describe(m) + ' → ' + labels[j] + ' · ' + error;
        chip.setAttribute('aria-pressed', String(m === mask));
        chip.setAttribute('aria-label', title);
        chip.title = title;
        chip.querySelector('b').textContent = error;
      });
    }
    studySelect.addEventListener('change', comparison);
    function selectMask(m) {
      if (!pack.reduced) return;
      mask = m;
      note('notice', '');
      update();
    }
    function inspect() {
      const focus = el('results');
      focus.style.setProperty('--br-active', V.colors[j]);
      focus.dataset.mask = mask;
      comparison();
      focus.dataset.marker = S.BloodData.markers[j];
      for (const k of B.ids) button('pick' + k).setAttribute('aria-pressed', String(j === k));
      el('name').textContent = labels[j];
      el('origin').textContent = q.carry[j] === null ? t('공복 기준', 'Reference') : t('입력', 'Input');
      const avg = V.fold(q.common[j]);
      const end = V.fold(q.context[j]);
      el('formula').textContent = avg + ' → ' + end;
      el('terms').innerHTML = V.terms(t, q, j);
      const bounds = B.errorBand(pack, q, j);
      el('band').textContent = bounds
        ? t('세로 띠 · 실제 ÷ 예측, 가운데 80% ', 'Bar · middle 80% of observed ÷ predicted ') +
          bounds.map(V.fold).join(' – ') +
          t(' · 개인 범위 아님', ' · cohort errors')
        : t('표시할 검증 구간이 없습니다.', 'No validation band is available.');
      renderPlot();
    }
    function update() {
      q = B.observe(pack, readings());
      const count = q.carry.filter((v) => v !== null).length;
      el('count').textContent = count + ' / 4';
      button('center').disabled = !mask;
      button('switch').textContent = count === 4 ? t('모두 해제', 'Clear') : t('모두 사용', 'Use all');
      for (const k of B.ids) {
        const input = el('x' + k),
          [lo, hi] = range(k);
        const pos = hi - lo > 1e-10 ? (x[k] - lo) / (hi - lo) : 0.5;
        const used = q.carry[k] !== null;
        el('use' + k).checked = used;
        input.hidden = !used;
        input.parentNode.querySelector('.br-omitted').hidden = used;
        input.disabled = !used || hi - lo < 1e-10;
        input.value = used ? String(Math.round(pos * 1000)) : '0';
        input.setAttribute('aria-valuetext', used ? V.fold(x[k]) : missing);
        input.title = used ? V.fold(lo) + ' – ' + V.fold(hi) : missing;
        input.style.setProperty('--br-x', used ? pos * 100 + '%' : '0%');
        const read = el('read' + k);
        read.textContent = used ? V.fold(x[k]) : '—';
        read.disabled = input.disabled;
        read.title = input.title;
        read.setAttribute(
          'aria-label',
          labels[k] + ' ' + (used ? V.fold(x[k]) + t(' 직접 입력', ' edit value') : missing),
        );
        el('value' + k).textContent = V.fold(q.context[k]);
        const diff = V.sign(100 * Math.expm1(q.context[k] - q.common[k])) + '%';
        el('change' + k).textContent = t('평균 대비 ', 'vs mean ') + diff;
      }
      inspect();
    }
    let test = null;
    function validation() {
      const separate = el('pop').value === 'test';
      button('test-clear').hidden = !test;
      button('test-report').hidden = !separate;
      el('test-status').hidden = !separate && !el('test-status').classList.contains('br-error');
      el('coverage').textContent =
        el('pop').value === 'transfer'
          ? t('혈당과 인슐린 두 지표를 사용한 검증입니다.', 'This comparison uses glucose and insulin.')
          : t(
              '아래는 네 지표를 모두 쓴 결과입니다. 조합별 오차는 반응 비교에서 확인하세요.',
              'Full-panel scores below. See Response for errors by input set.',
            );
      el('coverage').hidden = !el('pop').value || !pack.reduced;
      el('table').innerHTML = V.evidence(t, pack, el('pop').value, test);
    }
    function evaluate(body, example = false) {
      const metrics = body ? T.assess(pack.model, body, example, pack.reduced) : null;
      test = metrics;
      const select = el('pop');
      select.querySelector('option[value="test"]')?.remove();
      if (test) {
        const label = test.example ? t('합성 평가', 'Synthetic test') : t('내 평가 파일', 'Evaluation CSV');
        select.add(new Option(label + ' · ' + test.n, 'test'));
        select.value = 'test';
        note(
          'test-status',
          label + t(' · 고정한 계수로 평가했습니다.', ' · evaluated with fixed coefficients.'),
        );
      } else {
        select.selectedIndex = 0;
        note('test-status', '');
      }
      select.hidden = select.length <= 1 && !test;
      validation();
      sources();
    }
    function note(id, text, bad = false) {
      el(id).textContent = text;
      if (id === 'test-status') el(id).hidden = !text;
      el(id).classList.toggle('br-error', bad);
    }
    function load(study) {
      pack = study;
      mask = 15;
      el('guide').textContent = pack.reduced
        ? t(
            '선택한 검사만 씁니다. 공복은 1배입니다. 숫자를 눌러 바꾸세요.',
            'Use checked readings only. Fasting is 1×. Tap a value to edit.',
          )
        : t(
            '이전 JSON은 네 지표를 모두 사용합니다. 일부만 쓰려면 원본 CSV로 다시 학습하세요.',
            'This older JSON needs all four readings. Refit from CSV to enable subsets.',
          );
      button('switch').hidden = !pack.reduced;
      for (const k of B.ids) {
        el('use' + k).disabled = !pack.reduced;
        el('edit' + k).hidden = true;
        el('read' + k).hidden = false;
      }
      const imported = pack.kind === 'imported';
      const title =
        pack.kind === 'public'
          ? 'SUGAR'
          : pack.kind === 'synthetic'
            ? t('합성 예제', 'Synthetic')
            : imported
              ? t('불러온 계수', 'Imported')
              : t('기기 내 학습', 'Local');
      root.dataset.blood = pack.kind;
      el('source').textContent = title + ' · n = ' + pack.model.n;
      el('pop').replaceChildren();
      const populations = V.populations(t);
      for (const key of Object.keys(pack.scores))
        el('pop').add(new Option(pack.kind === 'public' ? populations[key] : title, key));
      el('range').textContent = imported
        ? t('조절 범위 · 학습 평균에서 ±2 표준편차 이내', 'Range · up to two SDs from the training mean')
        : t('조절 범위 · 학습 자료의 5~95백분위', 'Sliders span training percentiles 5–95');
      el('matrix').innerHTML = V.coefficients(t, pack);
      note('notice', '');
      note(
        'fit-status',
        title +
          ' · ' +
          pack.model.n +
          (imported
            ? t(
                '명 기준 · 검증 기록은 없습니다. 검증 탭에서 새 자료로 평가하세요.',
                ' people · no scores in file. Use Validation to score new data.',
              )
            : t('명으로 계수 계산 · 한 명씩 제외해 검증', ' people · scored one held-out person at a time')),
      );
      evaluate(null);
      x = examples();
      update();
    }
    const transfer = S.BloodTransferView.create(root, t, download);
    const curve = S.BloodCurveLab.create(root, t, params, download);
    let showDepth = !!params.depth;
    function profile() {
      const comparing = section === 3 || section === 4;
      const open = !comparing && (showDepth || section !== 0);
      el('main').hidden = comparing;
      el('input').hidden = open || comparing;
      if (showing()) {
        stage.show(!comparing, false);
        if (section === 3) transfer.show();
        if (section === 4) curve.show();
      }
      button('depth').hidden = section !== 0;
      button('depth').setAttribute('aria-pressed', String(showDepth));
      button('depth').textContent = showDepth ? t('30분 입력', 'Readings') : t('단면별 보기', 'Depth');
      root.querySelector('#ip-card').hidden = !open;
      if (open && showing()) stage.refreshProfile();
    }
    function mode(n) {
      section = n;
      for (const [i, key] of ['results', 'validation', 'train', 'transfer', 'curve'].entries()) {
        el(key).hidden = i !== n;
        button('mode' + i).setAttribute('aria-pressed', String(i === n));
      }
      root.dataset.transfer = String(n === 3);
      root.dataset.bloodCurve = String(n === 4);
      button('csv').disabled = false;
      profile();
      button('csv').hidden = n !== 0 && n !== 3 && n !== 4;
      button('csv').setAttribute(
        'aria-label',
        n === 4
          ? t('혈액 곡선 CSV', 'Blood curve CSV')
          : n === 3
            ? t('집단별 보정 실험 CSV', 'Transfer errors CSV')
            : t('120분 예측 CSV', '120 min forecast CSV'),
      );
      if (showing()) root.closest('.w-dialog-body').scrollTop = 0;
      renderPlot();
    }
    function download(body, name, type = 'text/csv') {
      save(new Blob([body], { type: type + ';charset=utf-8' }), name);
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-br]')?.dataset.br;
      if (!key || !showing()) return;
      if (key.startsWith('pick')) {
        j = +key.at(-1);
        inspect();
      } else if (key.startsWith('mask')) selectMask(+key.slice(4));
      else if (key === 'switch') selectMask(mask === 15 ? 0 : 15);
      else if (key === 'combinations') download(T.combinations(pack, test), 'blood-input-errors.csv');
      else if (key.startsWith('mode')) mode(+key.at(-1));
      else if (key === 'islet' || key === 'sections') explore(key === 'sections');
      else if (key === 'depth') {
        showDepth = !showDepth;
        profile();
      } else if (key === 'center' || key === 'reset') {
        if (key === 'reset') {
          mask = 15;
          x = examples();
        } else x = x.map((v, k) => (mask & (1 << k) ? pack.model.center[k] : v));
        note('notice', '');
        update();
      } else if (key === 'sample' || key === 'public') {
        generation++;
        load(key === 'sample' ? T.train(T.sample(), 'synthetic') : B.reference());
      } else if (key === 'upload') el('file').click();
      else if (key === 'restore') el('model-file').click();
      else if (key === 'test-file') el('eval-file').click();
      else if (key === 'test-demo' || key === 'test-clear') {
        generation++;
        evaluate(key === 'test-demo' ? T.sample(true) : null, true);
      } else if (key === 'test-report' && test) download(T.report(pack, test), 'blood-evaluation.csv');
      else if (key === 'template') download(T.sample(), 'synthetic-75g-panels.csv');
      else if (key === 'csv' && section === 3) transfer.exportCSV();
      else if (key === 'csv' && section === 4) curve.exportCSV();
      else if (key === 'csv') download(B.csv(pack, readings()), 'blood-response-' + pack.kind + '.csv');
      else if (key === 'json')
        download(
          JSON.stringify(S.BloodPortable.exportModel(pack), null, 2) + '\n',
          'blood-fit-' + pack.kind + '.json',
          'application/json',
        );
    });
    // Range controls remain keyboard accessible. Exact edits use the same log
    // domain, without snapping the entered value to a slider step.
    for (const k of B.ids) {
      const read = el('read' + k),
        box = el('edit' + k);
      const use = el('use' + k);
      use.addEventListener('change', () => selectMask(use.checked ? mask | (1 << k) : mask & ~(1 << k)));
      let start;
      read.addEventListener('click', () => {
        const [lo, hi] = range(k);
        const low = Math.exp(lo),
          high = Math.exp(hi);
        const inward = (v, fn) => fn(v * 1e5) / 1e5;
        const limits =
          high - low > 0.00003 ? [inward(low, Math.ceil), inward(high, Math.floor)] : [low, high];
        note('notice', labels[k] + ' · ' + limits.join(' – ') + '×');
        start = String(Number(Math.exp(x[k]).toPrecision(8)));
        box.value = start;
        read.hidden = true;
        box.hidden = false;
        box.focus({ preventScroll: true });
        box.select();
      });
      function finish(apply, focus) {
        if (box.hidden || disposed) return;
        const text = box.value.trim();
        read.hidden = false;
        box.hidden = true;
        if (apply && text !== start) {
          const number = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? +text : NaN;
          const [lo, hi] = range(k),
            v = Math.log(number);
          if (!Number.isFinite(v) || v < lo - 1e-12 || v > hi + 1e-12) {
            note(
              'notice',
              el('notice').textContent +
                t(' · 범위를 확인하세요. 이전 값을 유지했습니다.', ' · Out of range. Previous value kept.'),
              true,
            );
            if (focus) read.focus({ preventScroll: true });
            return;
          }
          x[k] = Math.max(lo, Math.min(hi, v));
          update();
        }
        note('notice', '');
        if (focus) read.focus({ preventScroll: true });
      }
      box.addEventListener('blur', () => finish(true, false));
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(e.key === 'Enter', true);
        }
      });
    }
    el('input').addEventListener('input', (e) => {
      if (e.target.dataset.brIndex === undefined) return;
      const k = +e.target.dataset.brIndex;
      if (!(mask & (1 << k))) return;
      const [lo, hi] = range(k);
      x[k] = lo + ((hi - lo) * e.target.valueAsNumber) / 1000;
      note('notice', '');
      update();
    });
    el('pop').addEventListener('change', validation);
    async function readFile(e) {
      const restoring = e.target === el('model-file'),
        evaluating = e.target === el('eval-file');
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const slot = ++generation;
      const message = {
        model: t(
          '이 앱에서 내려받은 75 g 네 지표 모델 JSON을 선택하세요.',
          'Use a four-marker 75 g model JSON exported by this app.',
        ),
        modelSize: t('모델은 32 KiB 이하여야 합니다.', 'The model must be at most 32 KiB.'),
        size: t('한 파일에 3~3,000명, 1 MiB까지 가능합니다.', 'Supply 3–3,000 people and at most 1 MiB.'),
        columns: t(
          '예제 CSV의 열 이름과 순서를 확인하세요.',
          'Check column names and order against the example.',
        ),
        person: t(
          '한 사람당 한 줄, 서로 다른 익명 코드로 입력하세요.',
          'Use one row per person and unique anonymous codes.',
        ),
        measure: t(
          '각 행에는 양수 12개가 필요합니다. 단위와 소수점을 확인하세요.',
          'Each row needs 12 positive values. Check units and decimal points.',
        ),
      };
      try {
        if (restoring && file.size > S.BloodPortable.bytes) throw new RangeError('modelSize');
        if (file.size > T.bytes) throw new RangeError('size');
        const body = await file.text();
        if (disposed || slot !== generation) return;
        if (evaluating) evaluate(body);
        else load(restoring ? S.BloodPortable.restore(body) : T.train(body));
      } catch (err) {
        if (disposed || slot !== generation) return;
        note(
          evaluating ? 'test-status' : 'fit-status',
          (message[err.message] || t('자료를 읽을 수 없습니다.', 'Cannot read this file.')) +
            (evaluating
              ? t(' 평가 상태를 유지했습니다.', ' No scores changed.')
              : t(' 이전 모델을 유지했습니다.', ' The previous fit is unchanged.')),
          true,
        );
      }
    }
    for (const input of ['file', 'model-file', 'eval-file']) el(input).addEventListener('change', readFile);
    load(pack);
    if (params.bad) {
      note(
        'notice',
        t(
          '예시를 표시합니다. ‘혈액 반응 30분 혈당 1.7배’처럼 배수로 입력하세요.',
          'Showing the example. Try “Blood response 30 min glucose 1.7x”.',
        ),
        true,
      );
    } else if (params.entered) {
      if (params.entered.every((v, i) => v === null || (v >= range(i)[0] && v <= range(i)[1]))) {
        // Keep inactive controls as editable examples only. No unreported
        // reading enters the reduced model, chart, or exported observations.
        mask = params.entered.reduce((m, v, i) => (v === null ? m : m | (1 << i)), 0);
        x = params.entered.map((v, i) => v ?? x[i]);
        j = params.entered.findIndex((v) => v !== null);
        if (params.entered.includes(null))
          note(
            'notice',
            t(
              '입력한 관측값만 사용했습니다. 다른 검사를 켜면 예시가 추가됩니다.',
              'Only named readings are used. Enabling other markers adds example values.',
            ),
          );
        update();
      } else
        note(
          'notice',
          t('입력 범위를 벗어나 예시를 유지했습니다.', 'Out of slider range. Showing the original example.'),
          true,
        );
    }
    mode(section);
    return {
      display() {
        profile();
        renderPlot();
      },
      dispose() {
        disposed = true;
        generation++;
        resize.disconnect();
        transfer.dispose();
        curve.dispose();
      },
    };
  }
  S.BloodLab = Object.freeze({ create });
})(globalThis.HWMStudio);
