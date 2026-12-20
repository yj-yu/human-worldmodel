/* Compare a prospective meal readout with local sensor observations.
 * This panel never writes to the active simulation or measurement list. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.MealSensor,
    B = S.SensorRecords,
    G = S.SensorChart,
    W = S.SensorWeights;
  const { icon, btn } = S.WorldView;
  const control = (key, content, attrs = '') =>
    `<button type="button" data-sense="${key}" ${attrs}>${content}</button>`;
  const methods = (t) => ({
    fixed_update: t('기존 생리식 + 최근 관측', 'Physical model + recent residual'),
    timing: t('학습 · 시각과 센서', 'Learned · timing + sensor'),
    action: t('학습 · 성분까지', 'Learned · with nutrients'),
    last: t('마지막 관측 유지', 'Latest reading'),
    fixed: t('기존 생리식', 'Physical model'),
    kinetic_update: t('학습 계수 + 최근 관측', 'Fitted model + recent residual'),
  });
  const nutrition = (t) => [
    ['amount', t('탄수화물', 'Carbs'), 0.1, 360],
    ['fat', t('지방', 'Fat'), 0, 90],
    ['protein', t('단백질', 'Protein'), 0, 120],
    ['fiber', t('섬유질', 'Fiber'), 0, 50],
  ];
  function markup({ t }) {
    return `<section id="os-lab">
    <div class="os-left">
     <div class="os-top">
        <label>${icon('meal', 16)}<select id="os-meal" aria-label="${t('식사 선택', 'Meal')}"></select></label>
        <span id="os-source"></span>
     </div>
     <div class="os-plot">
      <div class="os-heading">
       <div><h3>${t('식전 대비 센서 변화', 'Sensor change from baseline')}</h3><span>mg/dL</span></div>
       <span class="os-seen"><i></i>${t('입력', 'Input')} <b id="os-count"></b></span>
      </div>
      <div id="os-graph"></div>
      <div class="os-player">
       ${control('prior', icon('back', 15), 'title="' + t('관측 전', 'Before readings') + '" aria-label="' + t('관측 전', 'Before readings') + '"')}
       <label for="os-cut">${t('관측 시점', 'Data through')}</label>
       <input id="os-cut" type="range" min="0" max="30" step="1" value="30">
       <output id="os-at" for="os-cut"></output>
       ${control('end', icon('forward', 15), 'title="' + t('30분까지 보기', 'Through 30 min') + '" aria-label="' + t('30분까지 보기', 'Through 30 min') + '"')}
      </div>
     </div>
     <div class="os-result">
       <div id="os-methods" role="group" aria-label="${t('예측 방법 선택', 'Highlight a predictor')}"></div>
       <div id="os-band"></div>
       <div id="os-explain"></div>
     </div>
     <div class="os-bar">
       ${control('reveal', icon('show', 15) + t('이후 값 보기', 'Reveal targets'))}
       ${btn('os-export', t('예측 CSV 저장', 'Save forecast CSV'), icon('import', 16) + t('예측 CSV', 'Forecast CSV'))}
     </div>
    </div>
    <div class="os-right">
      <div class="os-tabs">
       ${control('chart', icon('chart', 15) + t('예측', 'Forecast'))}
       ${control('data', t('입력과 관측', 'Inputs'))}
       ${control('study', t('실측 검증', 'Validation'))}
      </div>
      <div class="os-scroll">
       <div id="os-fields">
         <div class="os-flex">
           <label for="os-baseline">${t('식전 기준', 'Baseline')} <small>mg/dL</small></label>
           <input type="number" id="os-baseline" min="20" max="600" step="any" inputmode="decimal">
         </div>
         <div id="os-baseline-type"></div>
         <div class="os-flex"><h3>${t('식후 센서 기록', 'Post-meal readings')}</h3>
          ${control('clear', t('비우기', 'Clear'))}</div>
         <div id="os-readlist"></div>
         <div class="os-form">
          <label>${t('경과 시간 · 분', 'Time · min')}<input id="os-minute" type="number" inputmode="decimal" min="0.01" max="30" step="any"></label>
          <label>${t('측정값', 'Reading')} · mg/dL<input id="os-value" type="number" min="20" max="600" step="any" inputmode="decimal"></label>
          ${control('add', t('추가', 'Add'))}
         </div>
         <div class="os-file-bar">
           ${control('simulation', icon('pulse', 15) + t('전신 모의값', 'Simulated'))}
           ${control('current', t('차트 기록', 'Chart data'))}
           ${control('open', icon('folder', 15) + t('CSV 열기', 'Open CSV'))}
           <input type="file" accept=".csv,text/csv" id="os-file" hidden>
         </div>
         <div id="os-message" role="status"></div>
         <details id="os-schema">
           <summary>${t('CSV 양식과 시각 기준', 'CSV format and timing')}</summary>
           <p>${t('열은 minute,glucose 두 개입니다. 식사 시작이 0분이고 단위는 mg/dL입니다. −15분 이상 0분 미만의 두 시점 이상 또는 0분 기준값, 그리고 0분 초과 30분 이하의 기록을 넣으세요.', 'Use minute,glucose with time in minutes relative to meal onset and glucose in mg/dL. Supply two times in [−15,0) or a baseline at zero, then at least one reading in (0,30].')}</p>
           <p>${t('같은 시각은 중앙값으로 합칩니다. 60·120분에서 ±2.5분 안에 가장 가까운 기록은 결과 비교에만 사용합니다. 최대 301행, 64 KiB입니다. 식별 정보를 넣지 마세요.', 'Repeated times use their median. Only the nearest reading within 2.5 min of each target is used to check a prediction. Up to 301 rows, 64 KiB. Omit identifiers.')}</p>
           ${btn('os-example', t('가상 기록 양식 받기', 'Download synthetic template'), icon('import', 16) + t('가상 기록 CSV 양식', 'Example CSV'))}
         </details>
         <div class="os-flex os-separate">
           <h3>${t('식사 성분', 'Meal composition')} <small>g</small></h3>${control('undo', icon('reset', 14) + t('원래 성분', 'Restore'))}
         </div>
         <div class="os-nutrients">
           ${nutrition(t)
             .map(
               ([key, title, min, max]) =>
                 `<label>${title}<input type="number" id="os-${key}" min="${min}" max="${max}" step="any" inputmode="decimal"></label>`,
             )
             .join('')}
         </div>
         <div id="os-macro-note" role="status"></div>
         <p id="os-context"></p>
         <p class="os-privacy">${t('여기서 편집한 값은 닫으면 지워집니다. 원래 일정과 측정값, 장기 모형은 유지됩니다.', 'Local edits are forgotten on close. The original scenario, saved chart readings and organ simulation are unchanged.')}</p>
       </div>
       <div id="os-study" hidden></div>
      </div>
    </div>
   </section>`;
  }

  function evidence(t) {
    const ext = W.external,
      dev = W.development;
    const pair = ext.difference;
    const row = (k, label) => `<div class="os-score">
     <span>${label}</span><strong>${dev.methods[k].mae[2].toFixed(2)}</strong><strong>${ext.methods[k].mae[2].toFixed(2)}</strong>
   </div>`;
    const c = ext.methods.action;
    return `<h3>${t('식사 성분을 더 알려주면', 'What does composition add?')}</h3>
   <div class="os-big"><strong>${G.sign(pair.difference[2], 2)}</strong> mg/dL</div>
   <b>${t('브르노에서 평균 절대오차가 늘었습니다.', 'Mean absolute error increased in Brno.')}</b>
   <p>${t('같은 센서 이력으로 비교한 95% 구간', '95% paired interval with the same readings')} ${G.sign(pair.lower[2], 2)} ~ ${G.sign(pair.upper[2], 2)}. ${t('58명 중 24명은 오차가 줄었습니다.', 'Error fell in 24 of 58 people.')}</p>
   <div class="os-score os-th"><span>${t('오차', 'MAE')} · mg/dL</span><span>${t('개발', 'Dev.')}</span><span>${t('외부', 'Test')}</span></div>
   ${Object.entries(methods(t))
     .map(([k, label]) => row(k, label))
     .join('')}
   <p>${t('스탠퍼드와 듀크 43명·270끼로 학습했습니다. 개발 오차는 한 사람씩 제외해 측정했습니다. 외부 시험은 브르노 58명·652끼입니다.', 'Training used 43 people and 270 meals at Stanford and Duke. Development excludes each person in turn. External testing used 58 people and 652 meals in Brno.')}</p>
   <p>${t('식전 대비 변화량을 예측합니다. 30분까지 관측하고 60분, 120분을 채점해 사람별로 평균합니다.', 'Forecast change from baseline using readings through 30 min. Average the 60- and 120-min errors by person.')}</p>
   <h4>${t('식사 탄수화물별 오차 변화', 'Error change by carbohydrate amount')}</h4>
   ${['below_40', '40_to_80', 'over_80']
     .map((k, i) => {
       const z = W.strata[k]['action-timing'].difference[2];
       return `<div class="os-diff"><span>${['< 40 g', '40–80 g', '> 80 g'][i]}</span><span><i style="left:${50 + Math.min(z, 0) * 10}%;width:${Math.abs(z) * 10}%;background:${z > 0 ? '#ffb67f' : '#81e4d0'}"></i></span><b>${G.sign(z, 2)}</b></div>`;
     })
     .join('')}
   <p>${t('단위는 mg/dL입니다. 같은 사람이 여러 구간에 포함됩니다. 이 수치만으로 개인별 식사량이나 행동 효과를 판단할 수 없습니다.', 'Units are mg/dL. The same person can appear in multiple groups. These comparisons cannot determine a personal target or causal effect.')}</p>
   <h4>${t('성분 모델의 90% 예측 구간', '90% bands with nutrients')}</h4>
   ${[60, 120].map((v, i) => `<div class="os-flex"><span>${G.minute(t, v)}</span><b>${(c.coverage[i] * 100).toFixed(1)}%</b><span>${t('폭 ', 'width ')}${c.width[i].toFixed(1)} mg/dL</span></div>`).join('')}
   <p>${t('외부 관측이 예측 구간 안에 든 비율과 평균 전체 폭입니다. 정맥혈·요당의 정확도를 뜻하지 않습니다.', 'External coverage and mean full width. These results address sensor change only. Plasma and urine require their own validation.')}</p>
   <div class="os-privacy">${W.credit.join('<br>')}</div>`;
  }

  function create(dialog, st, options = {}) {
    const { t, at } = st.l;
    const run = st.result.current;
    const lab = dialog.querySelector('#os-lab'),
      get = (id) => lab.querySelector('#os-' + id);
    const action = (k) => lab.querySelector('[data-sense="' + k + '"]');
    const list = run.events.filter((e) => e.kind === 'meal' && e.drinkRate === undefined);
    const free = !list.length;
    if (free) list.push(S.Dynamics.makeEvent('meal', 0));
    const ref = options.event || 0;
    const initial = options.explicit
      ? list.length - 1
      : options.event != null
        ? ref
        : Math.max(
            0,
            list.findLastIndex((e) => e.at <= st.minute),
          );
    let original, event, record, loaded, projection;
    let method = 'fixed_update',
      cutoff = 0,
      revealed = false,
      alternate = false;
    let ended = false,
      revision = 0;
    const nutrient = nutrition(t);
    const label = {
      simulated: t('전신 모의값', 'Simulated'),
      prompt: t('문장 입력', 'From prompt'),
      readings: t('차트 기록', 'Chart readings'),
      demo: t('가상 기록 양식', 'Example file'),
      file: t('로컬 CSV', 'Local CSV'),
      edited: t('모의값 편집', 'Edited simulation'),
      modified: t('기록 편집', 'Edited record'),
      manual: t('직접 입력', 'Entered here'),
    };
    const explain = {
      fixed_update: t(
        '기존 생리식에 최근 관측과의 차이를 더합니다. 45분이 지나면 이 보정이 약 37% 남습니다.',
        'The most recent residual adjusts the physical forecast. About 37% of the adjustment remains after 45 minutes.',
      ),
      timing: t(
        '식사 시작 시각과 센서 기록을 봅니다. 식사 성분을 바꿔도 이 예측은 그대로입니다.',
        'Uses elapsed time and sensor readings. Editing the nutrients leaves this prediction unchanged.',
      ),
      action: t(
        '같은 이력에 영양 성분이 소화와 혈당에 미치는 모의 효과를 더합니다. 외부 시험에서는 오차가 커졌습니다.',
        'Adds the modeled nutrient response to the same history. Error increased in external testing.',
      ),
    };
    function sourceName() {
      return label[record.kind] + (alternate ? t(' · 성분 변경', ' · nutrients edited') : '');
    }
    function message(m = '') {
      get('message').textContent = m;
    }
    function editTime(minute) {
      if (minute != null) get('minute').value = minute;
      const v = record.points.find((p) => p.minute === get('minute').valueAsNumber);
      get('value').value = v && v.minute <= cutoff ? v.glucose : '';
      action('add').textContent = v ? t('수정', 'Update') : t('추가', 'Add');
    }
    function setTab(key) {
      action('study').setAttribute('aria-pressed', String(key === 'study'));
      action('data').setAttribute('aria-pressed', String(key === 'data'));
      get('study').hidden = key !== 'study';
      get('fields').hidden = key === 'study';
      lab.querySelector('.os-scroll').scrollTop = 0;
    }
    function inputs() {
      get('baseline').value = record.baseline;
      get('baseline-type').textContent = {
        median: t('식사 직전 15분의 중앙값', 'Median in the 15 minutes before eating'),
        zero: t('식사 시작 시점의 값', 'Reading at meal onset'),
        assumed: t('가정한 식전값입니다. 직접 수정할 수 있습니다.', 'Assumed baseline. You can edit it.'),
        manual: t('직접 입력한 기준값', 'User-supplied baseline'),
      }[record.source];
      const points = record.points.filter((p) => p.minute <= 30);
      editTime([5, 10, 15, 20, 25, 30].find((n) => !points.some((p) => p.minute === n)) ?? 30);
      action('current').hidden = !loaded;
      action('simulation').hidden = free;
    }
    function samples() {
      const points = record.points.filter((p) => p.minute <= 30);
      get('readlist').innerHTML =
        points
          .map((p, i) => {
            const when = G.minute(t, p.minute);
            if (p.minute > cutoff) {
              const title = when + t('까지 관측', ' · Include through here');
              return `<span class="os-sample os-pending">${control('include-' + i, `<small>${axis(p.minute)}</small>${icon('forward', 14)}`, 'title="' + title + '" aria-label="' + title + '"')}</span>`;
            }
            const title = when + ' · ' + p.glucose + ' mg/dL';
            return `<span class="os-sample">
            ${control('pick-' + i, `<small>${axis(p.minute)}</small><b>${G.num(p.glucose)}</b>`, 'title="' + title + '"')}
            ${control('delete-' + i, icon('close', 12), 'aria-label="' + title + t(' 삭제', ' remove') + '"')}
            </span>`;
          })
          .join('') ||
        `<p>${t('0분 초과 30분 이하의 값을 한 개씩 넣어 보세요.', 'Enter one reading at a time, after 0 through 30 min.')}</p>`;
    }
    function axis(value) {
      return G.num(value) + t('분', ' min');
    }
    function current() {
      return { record, projection, method, revealed };
    }
    function graph() {
      const graph = get('graph');
      if (!ended && projection && graph.clientWidth > 20)
        graph.innerHTML = G.graph(
          t,
          current(),
          Math.max(250, graph.clientWidth),
          Math.max(145, graph.clientHeight),
        );
    }
    function show() {
      projection = A.project(event, record.baseline, record.points, cutoff);
      const rows = projection.targets();
      const view = current();
      get('cut').value = String(cutoff);
      get('at').value = G.minute(t, cutoff);
      get('cut').setAttribute('aria-valuetext', get('at').value);
      get('count').textContent = projection.count;
      get('source').textContent = sourceName();
      const focus = document.activeElement?.dataset.sense;
      const table = get('methods');
      table.innerHTML = G.table(t, view);
      if (focus?.startsWith('method-')) action(focus)?.focus({ preventScroll: true });
      get('band').innerHTML = G.interval(t, view);
      const note = rows[0].outside
        ? t(
            '일부 성분이 학습 범위 밖입니다. 수치는 외삽입니다.',
            'Outside the nutrient ranges seen in training. These values extrapolate.',
          )
        : rows[0].band[method]
          ? t('구간 폭과 외부 포함률은 실측 검증 탭에 있습니다.', 'See Validation for coverage and width.')
          : method === 'fixed_update'
            ? ''
            : t(
                '구간은 30분까지 두 시점 이상과 25분 초과 관측이 있어야 표시합니다.',
                'Bands need 2+ readings through minute 30, including one after minute 25.',
              );
      const description =
        method === 'fixed_update' && !projection.count
          ? t(
              '아직 관측을 반영하지 않은 생리식입니다. 표의 행을 눌러 방법을 바꿔 보세요.',
              'No readings used yet. Choose a row to compare predictors.',
            )
          : explain[method];
      get('explain').innerHTML =
        `<p>${description}</p>${note ? '<p class="' + (rows[0].outside ? 'os-warning' : '') + '">' + note + '</p>' : ''}`;
      const available = A.times.some((v) => B.later(record, v));
      action('reveal').disabled = !available || alternate;
      action('reveal').setAttribute('aria-pressed', String(revealed));
      action('reveal').innerHTML =
        icon(revealed ? 'hide' : 'show', 15) +
        (alternate
          ? t('성분 변경 중', 'Nutrients edited')
          : !available
            ? t('이후 값 없음', 'No targets')
            : revealed
              ? t('이후 값 가리기', 'Hide targets')
              : record.kind === 'simulated' || record.kind === 'edited'
                ? t('모의 결과 보기', 'Reveal simulation')
                : t('이후 값 보기', 'Reveal targets'));
      samples();
      graph();
    }
    function replace(next, tick) {
      revision++;
      record = next;
      cutoff =
        tick == null
          ? Math.min(
              30,
              Math.ceil(Math.max(0, ...record.points.filter((p) => p.minute <= 30).map((p) => p.minute))),
            )
          : tick;
      revealed = false;
      message();
      inputs();
      show();
    }
    function composition() {
      for (const [k] of nutrient) get(k).value = event[k] ?? 0;
      action('undo').disabled = !alternate;
      get('macro-note').textContent = alternate
        ? t(
            '같은 기록에 다른 성분을 가정했습니다. 원래 식사와 비교 점수는 분리됩니다.',
            'Same readings, different assumed nutrients. Target scoring is disabled.',
          )
        : '';
    }

    function select(index, opt = {}) {
      get('meal').value = index;
      get('meal').title = get('meal').selectedOptions[0].textContent;
      event = original = list[index];
      alternate = false;
      composition();
      const base = free ? 90 : Number(run.data.glucose[event.at].toFixed(1));
      const direct = B.manual(A.validGlucose(base) ? base : 90);
      loaded = free ? null : B.existing(run, event, st.points);
      if (loaded && !A.validGlucose(loaded.baseline)) loaded = null;
      get('context').textContent =
        (free
          ? t(
              '일정에 고형식이 없어 별도 입력으로 열었습니다. ',
              'No solid meal on the schedule. Using standalone inputs. ',
            )
          : '') +
        t(
          '이 식사만 72 kg 기준 몸에서 계산합니다. 3D 전신 모의값에는 운동과 다른 일정의 영향도 들어갑니다.',
          'The predictors use this meal alone in a 72 kg reference body. Simulated readings from the whole body can include exercise and other events.',
        );
      if (opt.baseline != null || opt.points?.length) {
        replace({
          kind: 'prompt',
          baseline: opt.baseline ?? direct.baseline,
          source: opt.baseline != null ? 'manual' : 'assumed',
          points: opt.points || [],
        });
      } else if (loaded && !opt.explicit) replace(loaded, 30);
      else if (free) replace(direct);
      else {
        try {
          replace(B.reference(run, event), Math.max(0, Math.min(30, st.minute - event.at)));
        } catch {
          replace(direct);
        }
      }
    }
    function macro() {
      const values = {};
      for (const [key] of nutrient) values[key] = get(key).valueAsNumber;
      try {
        const [edited] = S.Dynamics.check([S.Dynamics.makeEvent('meal', original.at, values)]);
        alternate = nutrient.some(([k]) => (edited[k] ?? 0) !== (original[k] ?? 0));
        event = alternate ? edited : original;
        revealed = false;
        composition();
        show();
      } catch {
        composition();
        get('macro-note').textContent = t(
          '이전 값을 유지합니다. 입력 범위와 섬유질이 탄수화물보다 적은지 확인하세요.',
          'Kept previous values. Check the ranges and keep fiber below carbs.',
        );
      }
    }
    function add() {
      const minute = get('minute').valueAsNumber;
      try {
        if (!minute) throw RangeError('time');
        replace(B.edit(record, minute, get('value').valueAsNumber), Math.max(cutoff, Math.ceil(minute)));
        message(t('기록 반영 · ', 'Reading added · ') + G.minute(t, minute));
      } catch {
        message(
          t(
            '시간은 0분 초과 30분 이하, 값은 20~600 mg/dL입니다.',
            'Use times in (0,30] and values of 20–600 mg/dL.',
          ),
        );
      }
    }
    function move(to) {
      cutoff = to;
      editTime();
      message();
      revealed = false;
      show();
    }
    get('cut').addEventListener('input', (e) => move(e.target.valueAsNumber));
    get('meal').addEventListener('change', (e) => select(Number(e.target.value)));
    get('minute').addEventListener('change', () => editTime());
    get('baseline').addEventListener('change', (e) => {
      try {
        replace(B.edit(record, 0, e.target.valueAsNumber), cutoff);
      } catch {
        e.target.value = record.baseline;
        message(t('식전 기준은 20~600 mg/dL입니다.', 'Use a baseline of 20–600 mg/dL.'));
      }
    });
    get('value').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        add();
      }
    });
    for (const [k] of nutrient) get(k).addEventListener('change', macro);
    get('file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const id = ++revision;
      try {
        if (file.size > B.limit) throw RangeError('size');
        const record = B.read(await file.text());
        if (ended || revision !== id) return;
        replace(record, 30);
        message(t('이 창에서만 기록을 사용합니다.', 'File loaded for this panel only.'));
      } catch (err) {
        if (ended || revision !== id) return;
        const detail = {
          header: t('첫 행은 minute,glucose 입니다.', 'Use minute,glucose as header.'),
          size: t('최대 64 KiB입니다.', 'File limit is 64 KiB.'),
          length: t('1~301행의 관측을 넣으세요.', 'Provide 1 to 301 observations.'),
          time: t('시점 범위는 −15~122.5분입니다.', 'Times must lie within −15 to 122.5 min.'),
          level: t('기록 범위는 20~600 mg/dL입니다.', 'Use values between 20 and 600 mg/dL.'),
          baseline: t(
            '식전 두 시점 또는 0분의 값이 필요합니다.',
            'Supply a baseline at 0 or two earlier readings.',
          ),
          prefix: t('식후 30분 이내의 관측이 필요합니다.', 'Supply a reading in (0,30].'),
        };
        message(
          t('기존 값 유지 · ', 'Input unchanged · ') +
            (detail[err.message] || t('두 열 모두 숫자로 넣으세요.', 'Both columns require numbers.')),
        );
      }
    });
    lab.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-sense]');
      if (!b || b.disabled) return;
      const [key, arg] = b.dataset.sense.split('-');
      switch (key) {
        case 'data':
        case 'study':
          setTab(key);
          if (getComputedStyle(lab.querySelector('.os-tabs')).position === 'sticky')
            get(key === 'study' ? 'study' : 'fields').scrollIntoView({ block: 'start' });
          break;
        case 'chart':
          lab.scrollIntoView({ block: 'start' });
          get('cut').focus({ preventScroll: true });
          break;
        case 'method':
          method = arg;
          show();
          break;
        case 'end':
          move(30);
          break;
        case 'prior':
          move(0);
          break;
        case 'reveal':
          revealed = !revealed;
          show();
          break;
        case 'include':
          move(Math.ceil(record.points[Number(arg)].minute));
          action('pick-' + arg)?.focus({ preventScroll: true });
          break;
        case 'pick':
          editTime(record.points[Number(arg)].minute);
          get('value').focus();
          get('value').select();
          break;
        case 'delete':
          replace(B.edit(record, record.points[Number(arg)].minute, null), cutoff);
          get('minute').focus({ preventScroll: true });
          break;
        case 'add':
          add();
          break;
        case 'clear':
          replace(
            B.manual(
              free
                ? 90
                : A.validGlucose(run.data.glucose[original.at])
                  ? Number(run.data.glucose[original.at].toFixed(1))
                  : 90,
            ),
          );
          break;
        case 'current':
          if (loaded) replace(loaded, 30);
          break;
        case 'open':
          get('file').click();
          break;
        case 'simulation':
          try {
            replace(B.reference(run, original), 30);
          } catch {
            message(t('모의값이 센서 입력 범위를 벗어납니다.', 'Simulated values exceed the input range.'));
          }
          break;
        case 'undo':
          event = original;
          alternate = revealed = false;
          composition();
          show();
          break;
      }
    });
    get('study').innerHTML = evidence(t);
    get('meal').innerHTML = list
      .map((e, i) => {
        const food = e.items ? S.Foods.describe(e.items, t) : t('탄수화물 ', 'Carbs ') + G.num(e.amount) + ' g';
        return `<option value="${i}">${free ? t('별도 식사 입력', 'Standalone meal') : at(run.start, e.at) + ' · ' + food}</option>`;
      })
      .join('');
    get('meal').disabled = list.length === 1;
    setTab('data');
    select(initial, options);
    const resize = new ResizeObserver(graph);
    resize.observe(get('graph'));
    return {
      records(sample) {
        const text = sample ? B.template() : B.csv(projection, record, revealed);
        return {
          name: sample ? 'meal-example.csv' : 'meal-forecast.csv',
          blob: new Blob([text], { type: 'text/csv;charset=utf-8' }),
        };
      },
      dispose() {
        ended = true;
        revision++;
        resize.disconnect();
        loaded = projection = record = null;
      },
    };
  }
  S.SensorLab = Object.freeze({ markup, create });
})(globalThis);
