/* Train only inside the open comparison. No uploaded files or histories
 * outside this panel. Both schedules use the exact same learned weights. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    M = S.MealMemory,
    W = S.MealWorld,
    C = S.MealChart;
  const methodNames = (t) => ({
    zero: t('변화 0', 'Zero change'),
    mean: t('이전 평균', 'Past mean'),
    population: t('집단 학습', 'Population'),
    scale: t('크기 보정', 'Scale only'),
    adaptive: t('개인 학습', 'Personal fit'),
    label: t('당류 포함', 'With sugars'),
    available: t('가용 탄수화물', 'Available carbs'),
  });
  const btn = (key, label, attrs = '') => `<button type="button" data-mwt="${key}" ${attrs}>${label}</button>`;
  const props = (t) => [
    t('시작 (분)', 'Start (min)'),
    t('도착 (분)', 'Ready (min)'),
    t('탄수화물 g', 'Carbs g'),
    t('지방 g', 'Fat g'),
    t('단백질 g', 'Protein g'),
    t('식이섬유 g', 'Fiber g'),
    t('섭취 (분)', 'Eating (min)'),
    t('식전 기준', 'Baseline'),
    '+60 min',
    '+120 min',
  ];
  function manual(t) {
    return `<details id="mw-manual"><summary>${t('한 끼씩 직접 기록', 'Enter one meal')}</summary>
      <form id="mw-observe" autocomplete="off">
       <p>${t('먼저 두 시각을 입력하세요. 식전 기준과 식후 60분, 120분의 CGM은 mg/dL입니다.', 'Enter both times. Baseline, 60 min and 120 min CGM are in mg/dL.')}</p>
       <div class="mw-nums">
        ${props(t)
          .map(
            (title, j) =>
              `<label>${title}<input type="number" inputmode="decimal" min="0" placeholder="—" data-mwt-field="${j}" step="${[0, 1, 6].includes(j) ? 1 : 'any'}" required></label>`,
          )
          .join('')}
       </div>
       <div class="mw-between">${btn('copy-food', t('A의 식사 성분', 'Use meal A'))}<button type="submit" id="mw-enter-log">${t('기록 추가', 'Add entry')}</button></div>
       <small>${t('첫 추가 때 연습·파일 기록은 수동 기록으로 교체됩니다.', 'The first entry replaces a practice or file history.')}</small>
      </form>
    </details>`;
  }
  function markup({ t }) {
    return `<section id="mw-train" hidden>
     <div class="mw-between"><h3>${t('이전 식사로 배우기', 'Learn from past meals')}</h3>${btn('clear', t('기록 지우기', 'Clear'))}</div>
     <p>${t('한 사람의 이전 식사와 CGM으로 두 예측을 바꿉니다. 장기와 요당 계산은 그대로입니다. 기록은 창을 닫으면 사라집니다.', 'Learn from one person’s earlier meals and CGM. Organ and urine simulations stay unchanged. Closing clears history.')}</p>
     <div class="mw-training-options">${btn('practice', V.icon('play', 15) + t('모의 기록으로 연습', 'Simulate logs'))}${btn('file', V.icon('folder', 15) + t('CSV 학습', 'Train on CSV'))}</div>
     <input type="file" accept=".csv,text/csv" id="mw-file" hidden>
     <div id="mw-train-message" role="status"></div>
     <div id="mw-experience" hidden>
      <div class="mw-between"><strong id="mw-source"></strong><b id="mw-progress"></b></div>
      <div class="mw-trainer">
       ${btn('back', V.icon('left', 14), `aria-label="${t('한 끼 되돌리기', 'Unlearn one meal')}"`)}
       <input id="mw-cursor" type="range" min="0" step="1" aria-label="${t('학습에 사용한 식사 수', 'Number of training meals')}">
       ${btn('next', V.icon('right', 14), `aria-label="${t('다음 한 끼 학습', 'Learn the next meal')}"`)}
       ${btn('end', t('끝으로', 'Last'))}
      </div>
      <div id="mw-last"></div>
      <div class="mw-between mw-score-bar"><b>${t('평균 절대오차', 'Mean absolute error')}</b><span>mg/dL</span></div>
      <div id="mw-scores"></div>
      <p>${t('이전 기록이 하나 이상일 때 낸 예측을 채점합니다. 두 끼 차이는 앞선 끼니를 예측할 때의 가중치를 고정합니다. 낮을수록 오차가 작습니다.', 'We score forecasts made with at least one prior record. Each pair uses the weights from before its first meal. Lower is better.')}</p>
     </div>
     ${manual(t)}
     <details><summary>${t('CSV 양식과 시간 규칙', 'CSV template and timing')}</summary>
       <p>${t('기록 시작부터 지난 분을 씁니다. 각 시작은 직전 시작보다 180분 초과 뒤여야 합니다. 두 결과를 모두 받은 도착 시각은 시작 후 120분부터입니다.', 'Use elapsed minutes on one clock. Starts must be over 180 min apart in chronological order. Supply the minute both readings are available, at least 120 min after each start.')}</p>
       <code>${M.header}</code>
       <p>${t('성분은 g입니다. 섭취 시간은 1~120분, 기본 분포는 0입니다. 혈당은 mg/dL입니다. 1~1,000행, 256 KiB까지. 식별 정보 없이 모든 열을 숫자로 채우세요.', 'Use grams and mg/dL. Eating time is 1–120 min, or 0 for default intake. Provide 1–1,000 rows up to 256 KiB. Numbers only. Omit identifiers.')}</p>
       <div class="mw-training-options">${V.btn('meal-template', t('빈 양식 내려받기', 'Download template'), t('빈 양식', 'Template'))}
       ${V.btn('meal-example', t('현재 식사로 만든 모의 기록', 'Synthetic log from current meals'), t('모의 기록', 'Example log'))}</div>
     </details>
     <p class="mw-privacy">${t('이 창 안에서만 계산합니다. 닫으면 이력과 가중치가 사라집니다. 비교 CSV에는 예측값이 들어갑니다.', 'Computed in this dialog. Closing it clears history and weights. Comparison CSV includes forecast values.')}</p>
    </section>`;
  }
  function evidence({ t }) {
    const r = S.MealMemoryData,
      e = S.FoodFilterData.evaluation;
    const names = methodNames(t);
    const tab = (head, rows) =>
      `<table><thead><tr>${head.map((v) => `<th>${v}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const main = r.brno.after3;
    const num = (v) => C.number(v, 2);
    return `<section id="mw-evidence" hidden>
      <h3>${t('내 기록이어야 할까?', 'Does matching the person help?')}</h3>
      <p>${t('브르노 51명에서 앞선 세 끼로 학습한 뒤 네 번째와 다섯 번째 식사 반응 차이를 예측했습니다. 식후 60·120분 평균 절대오차입니다.', 'For 51 people in Brno, learn from three meals and predict the difference between meals 4 and 5. Mean absolute errors at 60 and 120 minutes.')}</p>
      <div class="mw-highlight"><b>${num(r.primary.delta)}</b> mg/dL
       <small>${t('본인 기록 − 다른 사람 기록', 'Own minus other histories')}<br>${r.primary.limits.map(num).join(' ~ ')} · ${r.primary.improved} / ${r.primary.people} ${t('개선', 'improved')}</small>
      </div>
      ${tab(
        [t('오차 · mg/dL', 'MAE · mg/dL'), t('브르노', 'Brno'), t('듀크', 'Duke')],
        ['population', 'other_adaptive', 'scale', 'adaptive', 'zero'].map((k) => [
          k === 'other_adaptive'
            ? t('다른 사람', 'Another person')
            : k === 'zero'
              ? t('차이 0', 'Zero gap')
              : names[k],
          num(main.mae[k]),
          num(r.duke.after3.mae[k]),
        ]),
      )}
      <p>${t('브르노에서는 차이가 없다고 가정한 쪽의 오차가 조금 작았습니다. 구간은 사람 단위 재표집의 가운데 95%입니다. 듀크는 9명입니다. 여섯 끼 뒤의 비교에서는 개인화 이점이 불확실했습니다.', 'A zero difference had slightly less error in Brno. The interval shows the middle 95% of recipient resamples. Duke had nine people. After six meals the advantage of matching was uncertain.')}</p>
      <h3>${t('두 음식도 처음이라면', 'Two unfamiliar foods')}</h3>
      <p>${t('스탠퍼드 36명에서 식후 15~120분의 두 음식 간 변화 차이를 비교했습니다. 매번 한 사람을 제외했고, 새 음식 시험은 두 음식도 모두 뺐습니다.', 'Meal difference error at 15–120 minutes in 36 Stanford participants. Hold out one person. In the new-food test also withhold both foods.')}</p>
      ${tab(
        [t('오차 · mg/dL', 'MAE · mg/dL'), t('익숙한 음식', 'Familiar'), t('새 음식', 'New')],
        ['available', 'macros', 'label'].map((k) => [
          names[k] || t('주요 성분', 'Macros'),
          num(e.familiar[k].mae),
          num(e.wu[k].mae),
        ]),
      )}
      <p>${t('주요 성분은 총 탄수화물·지방·단백질·식이섬유입니다. 모두 탄수화물 약 50 g인 일곱 음식으로 학습했습니다. 복합 일정·섭취 속도·장기와 요당은 이 검증에 포함되지 않습니다.', 'Macros includes carbs, fat, protein and fiber. All seven training meals contained about 50 g of carbs. This test did not cover complex schedules, eating rates, organs or urine.')}</p>
      <small>Wu et al. · Stanford CGM · Table S6<br>Šaclová et al. · BUT CGM 1.0.0 · CC BY 4.0<br>Cho et al. · BIG IDEAs Lab 1.1.3 · ODC-By 1.0<br>tools/evidence/MEAL_MEMORY.md<br>tools/evidence/FOOD_TRANSFER.md</small>
    </section>`;
  }

  function create(host, on, l, ui) {
    const { t } = l,
      a = (id) => host.querySelector('#mw-' + id),
      names = methodNames(t);
    const input = a('file'),
      bar = a('cursor');
    const fields = [...host.querySelectorAll('[data-mwt-field]')];
    let source = 'none',
      records = [],
      steps = [],
      completed = 0,
      token = 0;
    const sourceNames = {
      none: t('학습 전', 'Prior'),
      simulation: t('모의 기록', 'Synthetic'),
      file: t('CSV 기록', 'CSV records'),
      manual: t('직접 입력', 'Manual'),
    };
    function error(e) {
      const line = e.row ? t(e.row + '행 · ', 'Row ' + e.row + ' · ') : '';
      const message = {
        numbers: t('빠짐없이 숫자로 채워 주세요.', 'Fill in all numeric fields.'),
        header: t('열 이름과 순서를 양식과 맞춰 주세요.', 'Use the template column names in order.'),
        time: t(
          '시작 간격은 180분 초과, 결과 도착은 시작 120분 이후입니다.',
          'Separate starts by over 180 min. Results arrive at least 120 min after each start.',
        ),
        glucose: t('CGM은 20~600 mg/dL입니다.', 'CGM must be 20–600 mg/dL.'),
        food: t(
          '탄수화물 1~160, 지방 0~90, 단백질 0~120, 식이섬유 0~50 g과 0~120분을 확인하세요.',
          'Check carbs 1–160, fat 0–90, protein 0–120, fiber 0–50 g and 0–120 min.',
        ),
        practice: t('탄수화물 1~160 g의 고형식을 먼저 넣으세요.', 'First add a meal with 1–160 g of carbs.'),
        size: t('256 KiB 이하의 파일을 선택하세요.', 'Use a file up to 256 KiB.'),
        length: t('한 번에 1~1,000끼를 입력하세요.', 'Provide 1–1,000 episodes.'),
      }[e.message];
      a('train-message').textContent =
        line + (message || t('기록을 읽을 수 없습니다.', 'Unable to load records.'));
    }
    const score = (v, n) => (n ? C.number(v, 2) : '—');
    function showCursor(j) {
      completed = j;
      const entry = steps[j];
      if (!entry) return;
      const { levels, pairs } = entry;
      bar.value = j;
      for (const key of ['back', 'next', 'end']) {
        host.querySelector(`[data-mwt="${key}"]`).disabled = key === 'back' ? j === 0 : j === records.length;
      }
      a('progress').textContent = j + ' / ' + records.length;
      const last = a('last');
      if (j) {
        const row = entry.changes;
        const print = (c) => c.map((v) => C.number(v, 1, true)).join('   /   ');
        last.innerHTML = `<b>#${entry.index + 1} · +${entry.at} min</b>
          <span>${t('예측 시 이력 ', 'Trained on ')}${entry.history}${t('끼', ' meals')}</span>
          <span>${t('개인 예측', 'Issued')}<b>${print(entry.guess.adaptive)}</b></span>
          <span>${source === 'simulation' ? t('전신 모의', 'Simulation') : t('입력값', 'Logged')}<b>${print(row)}</b></span>
          <small>Δ mg/dL · 60 / 120 min</small>`;
      } else
        last.textContent = t('첫 관측 전에는 집단 모델과 같습니다.', 'The initial fit is the population model.');
      const title = [
        t('예측', 'Forecast'),
        t('한 끼', 'Single') + ' · ' + levels.count,
        t('차이', 'Gap') + ' · ' + pairs.count,
      ];
      a('scores').innerHTML = `<table><thead><tr>${title.map((x) => `<th>${x}</th>`).join('')}</tr></thead>
       <tbody>${M.methods.map((k) => `<tr><td>${names[k]}</td><td>${score(levels.errors[k], levels.count)}</td><td>${score(pairs.errors[k], pairs.count)}</td></tr>`).join('')}</tbody></table>`;
      ui.train(entry.weights, j, source);
    }
    function set(log, type) {
      const snapshots = M.replay(log);
      token++;
      steps = snapshots;
      source = type;
      records = log;
      a('source').textContent = sourceNames[source];
      a('experience').hidden = false;
      a('train-message').textContent =
        source === 'simulation'
          ? t(
              '현재 식사의 양을 바꿔 만든 8끼의 가상 혈당입니다. 실제 CGM 정확도를 평가할 수 없습니다.',
              'Eight synthetic blood glucose curves from portion changes. Unsuitable for evaluating actual CGM accuracy.',
            )
          : t('기록을 반영했습니다.', 'History updated.');
      bar.max = records.length;
      showCursor(records.length);
    }
    function fill(row) {
      fields.forEach((node, j) => {
        node.value = row[j] ?? '';
      });
    }
    function resetFields() {
      const start = source === 'manual' ? records.at(-1).start + 1440 : 0;
      fill([start, start + 120, null, null, null, null, 0]);
    }
    function clear() {
      token++;
      records = [];
      steps = [];
      completed = 0;
      source = 'none';
      input.value = '';
      a('experience').hidden = true;
      a('last').replaceChildren();
      a('scores').replaceChildren();
      a('source').textContent = a('progress').textContent = '';
      resetFields();
      a('train-message').textContent = t(
        '기록과 개인 가중치를 지웠습니다.',
        'History and personal weights cleared.',
      );
      ui.train(M.weights(M.initial()), 0, source);
    }
    on(bar, 'input', () => showCursor(bar.valueAsNumber));
    on(input, 'change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      const id = ++token;
      try {
        if (file.size > M.bytes) throw new RangeError('size');
        const text = await file.text();
        if (token !== id) return;
        set(M.parse(text), 'file');
        resetFields();
      } catch (e) {
        if (token === id) error(e);
      }
    });
    on(a('observe'), 'submit', (e) => {
      e.preventDefault();
      const rows = source === 'manual' ? records : [];
      try {
        const next = M.episode(
          fields.map((node) => node.valueAsNumber),
          rows.at(-1)?.start,
        );
        set([...rows, next], 'manual');
        resetFields();
        fields[2].focus();
      } catch (e) {
        error(e);
      }
    });
    on(host, 'click', (e) => {
      const cmd = e.target.closest('[data-mwt]')?.dataset.mwt;
      if (!cmd) return;
      try {
        if (cmd === 'file') input.click();
        else if (cmd === 'clear') clear();
        else if (cmd === 'practice') {
          set(M.parse(W.practice(ui.pair())), 'simulation');
          resetFields();
        } else if (cmd === 'copy-food') {
          const d = ui.pair().lanes[0].draft;
          const meal = d.events[W.selected(d.events, ui.time())];
          if (!meal || meal.amount < 1 || meal.amount > 160) throw new RangeError('practice');
          const row = [meal.amount, meal.fat, meal.protein, meal.fiber, meal.duration || 0];
          row.forEach((v, i) => {
            fields[i + 2].value = v ?? '';
          });
        } else if (cmd === 'back') showCursor(Math.max(0, completed - 1));
        else if (cmd === 'next') showCursor(Math.min(steps.length - 1, completed + 1));
        else if (cmd === 'end') showCursor(steps.length - 1);
      } catch (err) {
        error(err);
      }
    });
    resetFields();
    return {
      error,
      dispose() {
        token++;
        records = [];
        steps = [];
        input.value = '';
        fill([]);
      },
    };
  }
  S.MealTraining = Object.freeze({ create, markup, evidence, methodNames });
})(globalThis);
