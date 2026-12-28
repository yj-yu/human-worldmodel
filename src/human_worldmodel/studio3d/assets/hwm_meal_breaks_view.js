/* The playhead belongs to a simulation, never to an observed participant.
 * Keep study summaries immutable while the user edits the paired days. */
(function (S) {
  'use strict';
  const M = S.MealBreaks;
  const btn = (name, title, label = title) => S.WorldView.btn('mv-duo-break-' + name, title, label);
  const fmt = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d).replace('-', '−');
  const clock = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const labels = (t) => ({
    insulin: t('인슐린', 'Insulin'),
    glucose: t('혈당', 'Glucose'),
  });
  const stages = (t) => ({
    seated: t('앉기', 'Sitting'),
    rise: t('일어서기', 'Rising'),
    lower: t('앉는 중', 'Sitting down'),
    walk: t('걷기', 'Walking'),
  });
  const inputs = (t) => ({
    interval: [t('걷기 간격', 'Interval'), t('분', 'min'), 30, 120, 1],
    duration: [t('한 번에', 'Duration'), t('분', 'min'), 1, 15, 1],
    grade: [t('경사', 'Grade'), '%', 0, 15, 0.5],
    speed: [t('속도', 'Speed'), 'km/h', 2, 6.5, 0.1],
    carbs: [t('두 끼 탄수화물', 'Total carbs'), 'g', 40, 300, 1],
    gi: [t('혈당지수', 'GI'), '', 35, 90, 1],
  });
  function dock(t) {
    const input = ([field, [name, unit, min, max, step]]) => {
      const bounds = `min="${min}" max="${max}" step="${step}"`;
      return `<div class="wmb-param">
      <label for="wmv-break-num-${field}">${name}</label>
      <input type="number" inputmode="decimal" data-meal-quantity id="wmv-break-num-${field}" ${bounds} aria-label="${name} ${unit}">
      <small>${unit}</small><input type="range" aria-label="${name} ${unit}" id="wmv-break-side-${field}" ${bounds}></div>`;
    };
    const params = Object.entries(inputs(t));
    return `<div id="wmb-dock">
      <div class="wmb-heading"><b>${t('걷기 조건', 'Walking breaks')}</b>${btn('reset', t('걷기 조건 복원', 'Restore settings'), t('초기화', 'Reset'))}</div>
      ${S.WalkDayView.settings(t)}
      <p id="wmb-plan"></p>
      ${params.slice(0, 4).map(input).join('')}
      ${S.WalkDayView.dock(t)}
      <div class="wmb-standard"><div class="wmb-heading"><b>${t('두 몸의 식사', 'Meals for both')}</b><small>${t('동일 조건', 'Matched')}</small></div>
      <div class="wmb-food">${btn('start', t('아침 식사', 'Breakfast'), `<small>08:00 · ${t('아침', 'Meal')}</small><b id="wmb-first-g"></b>`)}
      ${btn('snack', t('간식 시각', 'Snack time'), `<small>12:00 · ${t('간식', 'Snack')}</small><b id="wmb-second-g"></b>`)}</div>
      ${params.slice(4).map(input).join('')}
      <p>${t('가상 프로필에 적용합니다. 내 일정은 그대로 유지됩니다.', 'Applies to the simulated profile. Your original day is preserved.')}</p>
      </div>
      ${btn('return', t('내 일정으로 돌아가기', 'Return to my day'))}
    </div>`;
  }
  function quick(t) {
    return `<span class="wmb-quick">${S.WorldView.btn('mv-duo-day-drink', t('물을 추가한 시각', 'Go to drink'), t('물', 'Drink'))}${S.WorldView.btn('mv-duo-day-before', t('물 추가 후 배뇨 직전', 'Before the next void'), t('배뇨 전', 'Pre-void'))}${btn('rise', t('일어서는 순간', 'Stand up'), t('기립', 'Rise'))}${btn('walk', t('걷는 도중', 'Mid-walk'), t('걷기', 'Walk'))}${btn('end', t('일정 끝', 'End of schedule'), t('끝', 'End'))}</span>`;
  }
  function header(t) {
    return `<section class="wmb" id="wmb-header">
    <div><b>${t('식후 6시간', 'After breakfast')}</b><small id="wmb-count"></small></div>
    <div id="wmb-sub"></div>
    ${S.MealTempoView.panel(t)}
    ${S.MotionSipView.panel(t)}
    ${S.MotionBiteView.panel(t)}
    ${S.BiteTraceView.panel(t)}
    <div class="wmb-transport">
     ${btn('start', t('일정 시작', 'Start of schedule'), t('시작', 'Start'))}
     <select id="wmv-break-bout" aria-label="${t('걷기 구간으로 이동', 'Go to a walking break')}"></select>
     ${btn('snack', t('간식 시각', 'Snack time'), t('간식', 'Snack'))}${S.WorldView.btn('mv-duo-day-void', t('다음 배뇨 시각', 'Go to the next void'), t('배뇨', 'Void'), 'wwd-only')}${btn('finish', t('일정 끝', 'End of schedule'), t('끝', 'End'))}
    </div>
    </section>`;
  }
  function board(t) {
    return `<div class="wmb" id="wmb-board">
    ${S.WalkDayView.settings(t, true)}
    <div class="wmb-actions">${btn('before', t('걷기 직전', 'Before'))}${btn('during', t('걷는 중', 'Walk'))}${btn('after', t('다시 앉기', 'Sit down'))}${btn('skip', t('다음 구간', 'Next'))}</div>
    <p id="wmb-hint"></p>
    ${S.WalkDayView.panel(t)}
    <section class="wmb-output">
    <div class="wmb-title"><b>${t('6시간 총면적 변화', '6-hour area change')}</b><small>(B / A − 1) × 100</small></div>
    <div class="wmb-total" id="wmb-person"></div>
    </section>
    <details id="wmb-adjust">
     <summary>${t('걷기와 식사 수치 조정', 'Adjust walks and meals')}</summary>
     ${Object.entries(inputs(t))
       .map(
         ([field, [name, , min, max, step]]) =>
           `<label for="wmv-break-${field}"><span>${name}</span><b id="wmb-${field}"></b><input type="range" id="wmv-break-${field}" min="${min}" max="${max}" step="${step}"></label>`,
       )
       .join('')}
     <p>${t('두 몸에 같은 식사를 줍니다. 탄수화물·단백질·지방은 아침에 ⅔, 4시간 뒤 간식에 ⅓로 나눕니다.', 'Both bodies get identical meals. Two thirds of each nutrient at breakfast, one third with a snack four hours later.')}</p>
     <div class="wwd-only wwd-compact">
       <label for="wmv-break-anchor-mini">${t('간격 기준', 'Count from')}</label>
       <select id="wmv-break-anchor-mini"></select>
       ${S.WorldView.btn('walk-day-example', t('초코파이 예문 넣기', 'Insert Choco Pie prompt'))}
     </div>
     ${btn('reset', t('초기화', 'Restore settings'))}
    </details>
    ${S.WorldView.btn('mv-duo-day-open', t('내 일정에 걷기 추가', 'Add walks to my day'), '', 'wmb-standard')}
    <section class="wmb-public">
    <div class="wmb-title"><b>${t('공개 교차시험', 'Crossover trial')}</b><small>n = ${S.MealBreakEvidence.n}</small></div>
    <div class="wmb-caption">${t('고정 조건 · 30분마다 2분 · 경사 10%', 'Fixed · 2 min every 30 min · 10% grade')}</div>
    <div id="wmb-observed"></div>
    <p>${t('모델은 인슐린 감소 폭을 작게 추정했습니다. 혈당 실측 구간은 0을 포함합니다.', 'The model underestimated the insulin reduction. The observed glucose interval spans zero.')}</p>
    <details><summary>${t('무엇을 비교했나요?', 'What was compared?')}</summary>
    <p>${t('18명이 같은 식사를 한 서로 다른 날에 앉아서 지내거나 시속 5 km로 11회 걸었습니다. 각 사람의 6시간 총면적 비율을 기하평균했습니다. 가로선은 참가자 재표집 95% 구간입니다.', 'Eighteen people sat or took 11 breaks at 5 km/h on separate days with matched meals. We report geometric means of paired total area ratios. Whiskers show 95% participant bootstrap intervals.')}</p>
    <p>${t('나이·키·체중을 넣어도 나머지 17명의 평균에 비해 개인별 오차가 뚜렷하게 줄지 않았습니다. 그래프의 모든 분 단위 값은 모의값입니다.', 'Age, height and mass gave no clear personal advantage over the mean of the other 17. Every minute on the chart is simulated.')}</p>
    <p>${t('식사 분배·자세 전환은 가정입니다. 공통 화장실 이동은 생략했습니다. 개인 상태나 치료 판단에 사용할 수 없습니다.', 'Meal split and transitions are approximations. Shared bathroom trips are omitted. These results cannot guide personal care.')}</p></details>
    <small>Peddie et al. · 2021 · CC BY 4.0</small>
    ${S.WorldView.research(t, 'sitting')}
    </section>
    <p id="wmb-model-limit"></p>
    <p id="wmb-warning"></p>
    </div>`;
  }
  function bands(trial, x, span) {
    const bars = trial.walks
      .map(
        (e) =>
          `<rect x="${x(e.at * 60)}" y="3" width="${Math.max(1, x((e.at + e.duration) * 60) - x(e.at * 60))}" height="100" fill="#ffb35e" opacity=".23"/>`,
      )
      .join('');
    const meals = trial.meals
      .map(
        (e) =>
          `<rect x="${x(e.at * 60)}" y="3" width="${Math.max(1, x((e.at + (e.duration || 0)) * 60) - x(e.at * 60))}" height="100" fill="#82f5da" opacity=".08"/>`,
      )
      .join('');
    if (trial.day)
      return (
        meals +
        bars +
        (trial.drink
          ? `<path d="M${x(trial.drink.at * 60)} 3v100" stroke="#68ccff" stroke-width="1.8"/>`
          : '') +
        trial.samples
          .map(
            (s) =>
              `<path d="M${x(s.at * 60)} 3v100" stroke="#bd96f5" stroke-width="1.1" stroke-dasharray="2 3"/>`,
          )
          .join('')
      );
    const ticks = M.draws
      .filter((m) => m * 60 >= span.from && m * 60 <= span.to)
      .map((m) => `<path d="M${x(m * 60)} 3v4" stroke="#d4c9ff" stroke-width="1.6"/>`)
      .join('');
    return meals + bars + ticks;
  }
  function chart(entry, t) {
    const [key, name] = entry;
    const data = S.MealBreakEvidence[key];
    const left = (v) => Math.min(99, Math.max(1, 100 + 2 * v - 10));
    const lines = [
      [t('실측', 'Observed'), data.observed_percent],
      [t('모델', 'Model'), data.model_percent],
    ];
    return `<div class="wmb-chart"><strong>${name}</strong>${lines
      .map(
        ([title, [point, low, high]]) =>
          `<div class="wmb-ci"><span>${title}</span><div aria-hidden="true"><i style="left:${left(low)}%;width:${left(high) - left(low)}%"></i><b style="left:${left(point)}%"></b></div>
     <em title="${fmt(low, 2)}% – ${fmt(high, 2)}%">${fmt(point, 2)}%</em></div>`,
      )
      .join('')}
     <small>${t('실측 95% 구간', 'Observed 95% interval')}  ${fmt(lines[0][1][1], 1)} – ${fmt(lines[0][1][2], 1)}%</small></div>`;
  }
  function render(host, t, model, key) {
    const q = (k) => host.querySelector('#wmb-' + k);
    const trial = model.trial;
    const { options: o, walks } = trial;
    const day = !!trial.day;
    const onlyWater = day && o.mode === 'water';
    const custom = !day && Object.entries(M.defaults).some(([k, v]) => o[k] !== v);
    const flag = host.querySelector('#wmv-break-title');
    flag.textContent = day ? t('내 일정', 'My day') : t('식후 6시간', 'Meals · 6h');
    q('header').querySelector('b').textContent = day
      ? o.mode === 'walk'
        ? t('걷기 추가', 'Added walks')
        : o.mode === 'water'
          ? t('물 추가', 'Water')
          : t('물과 걷기', 'Both')
      : t('식후 6시간', 'After breakfast');
    q('board').querySelector('.wmb-output b').textContent = day
      ? t('일정 총면적 변화', 'Area over day')
      : t('6시간 총면적 변화', '6-hour area change');
    q('adjust').querySelector('summary').textContent = day
      ? t('걷기 수치 조정', 'Adjust walks')
      : t('걷기와 식사 수치 조정', 'Adjust walks and meals');
    for (const el of host.querySelectorAll(
      '.wmb-actions button,.wmb-quick [data-w=mv-duo-break-rise],.wmb-quick [data-w=mv-duo-break-walk]',
    ))
      el.disabled = !walks.length;
    host.querySelector('[data-w="mv-duo-day-void"]').disabled = !trial.samples?.length;
    const quick = host.querySelector('.wmb-quick');
    quick.dataset.drink = String(!!trial.drink && onlyWater);
    if (onlyWater && trial.drink) {
      const next = quick.querySelector('[data-w=mv-duo-day-before]');
      const edge = S.WalkDay.checkpoint(trial.a, trial.drink);
      next.textContent =
        edge.voidAt !== null ? t('배뇨 전', 'Pre-void') : '+' + (edge.minute - trial.drink.at) + t('분', 'm');
      next.title =
        t('이 시각으로 이동 ', 'Go to ') + S.LiveMotionPlot.time(trial.a, 60 * edge.minute).slice(0, 5);
      next.setAttribute('aria-label', next.title);
    }
    if (q('dock'))
      q('dock').querySelector('.wmb-heading b').textContent = day
        ? t('B에만 추가', 'Add to B only')
        : t('걷기 조건', 'Walking breaks');
    if (day) S.WalkDayView.render(host, t, trial);
    q('count').textContent = onlyWater
      ? trial.drink
        ? trial.drink.amount + ' mL'
        : t('추가 안 됨', 'Skipped')
      : t(
          '걷기 ' + walks.length + '회 · 총 ' + walks.length * o.duration + '분',
          walks.length + ' walks · ' + walks.length * o.duration + ' min',
        );
    q('sub').textContent =
      (day && trial.drink
        ? t('물 ', 'Water ') + trial.drink.amount + ' mL · +' + trial.drink.at + t('분', ' min') + ' · '
        : t('모의값 · ', 'Model · ')) +
      (onlyWater ? '' : o.speed + ' km/h · ' + o.grade + '% · ') +
      (day ? trial.a.n + t('분', ' min') : t('탄수화물 ', 'carbs ') + o.carbs + ' g');
    q('hint').textContent = day
      ? trial.drink
        ? t('하늘색은 물 추가, 보라색은 배뇨 시각입니다.', 'Blue marks added water. Purple marks voids.')
        : trial.blocked
          ? t('선택한 시각에 물을 추가할 수 없습니다.', 'Cannot add water at this time.')
          : !walks.length
            ? t('이 조건에서 추가할 자리가 없습니다.', 'No time slots for these walks.')
            : t(
                '주황 띠는 추가 걷기, 보라색 선은 배뇨 시각입니다.',
                'Amber bands mark added walks. Purple lines mark voids.',
              )
      : t(
          '주황 띠는 걷기, 위쪽 눈금은 채혈 예정 시각입니다.',
          'Amber bands mark walks. Top ticks indicate planned blood draws.',
        );
    q('person').innerHTML =
      `<small>${day ? t('1분 간격 · 모의값', '1-min grid · model') : custom ? t('변경한 조건 · 모의값', 'Edited schedule · model') : t('내 설정 · 모의값', 'My profile · model')}</small>${Object.entries(
        labels(t),
      )
        .map(([k, name]) =>
          btn(
            'metric-' + k,
            name,
            `<span>${name}</span><strong>${fmt(M.effect(trial, k).percent, 2)}%</strong>`,
          ),
        )
        .join('')}`;
    for (const k of M.endpoints)
      q('person')
        .querySelector('[data-w="mv-duo-break-metric-' + k + '"]')
        .setAttribute('aria-pressed', String(key === k));
    q('observed').innerHTML = Object.entries(labels(t))
      .map((x) => chart(x, t))
      .join('');
    const ref = S.Incline.reference(o.speed, o.grade);
    q('model-limit').textContent =
      t('자세 기준 ', 'Pose reference ') +
      ref.speed.toFixed(2) +
      ' km/h · ' +
      ref.degrees.toFixed(2) +
      '°' +
      t(' · 지면 경사에 맞춰 합성. 근전도 없음.', ' · adapted to the slope. No EMG.') +
      (ref.limited
        ? t(
            ' 경사 보행 자료의 속도 범위를 벗어나 자세에는 경계값을 씁니다.',
            ' Pose uses the nearest boundary because the requested speed is outside the data.',
          )
        : '');
    q('warning').textContent = host.querySelector('#wcmp-warning').textContent;
    if (day && q('dock'))
      q('plan').textContent = onlyWater
        ? ''
        : t(
            'B에만 ' + o.interval + '분마다 ' + o.duration + '분 추가 · ' + walks.length + '회',
            'B adds ' + o.duration + ' min every ' + o.interval + ' min · ' + walks.length + ' walks',
          );
    if (!day && q('dock')) {
      q('first-g').textContent = (o.carbs * o.share).toFixed(1) + ' g';
      q('second-g').textContent = (o.carbs * (1 - o.share)).toFixed(1) + ' g';
      q('plan').textContent = t(
        'A는 앉기 · B는 ' + o.interval + '분마다 ' + o.duration + '분 걷기',
        'A sits · B walks ' + o.duration + ' min every ' + o.interval + ' min',
      );
    }
    if (trial.tempo) {
      const { first, second } = trial.tempo;
      flag.textContent = t('먹는 시간', 'Meal duration');
      q('header').querySelector('b').textContent = t('같은 한 끼', 'Same meal');
      q('count').textContent = 'A ' + first + t('분', ' min') + ' · B ' + second + t('분', ' min');
      q('sub').textContent = t('시작 시각과 영양량 고정 · 모의값', 'Matched start and nutrients · simulated');
      q('hint').textContent = t(
        '다른 식사, 운동과 배뇨 시각은 같습니다.',
        'Other meals, activities and voids occur at the same times.',
      );
      if (q('dock'))
        q('dock').querySelector('.wmb-heading b').textContent = t('비교 조건 전환', 'Switch comparison');
    }
    const menu = host.querySelector('#wmv-break-bout');
    menu.disabled = !walks.length;
    const slots = walks.map((e) => e.at).join(',');
    if (menu.dataset.interval !== slots) {
      menu.replaceChildren(...walks.map((e, i) => new Option(i + 1 + ' · +' + clock(e.at), String(i))));
      menu.dataset.interval = slots;
    }
    for (const [field, [, unit]] of Object.entries(inputs(t))) {
      if (day && !Object.hasOwn(S.WalkDay.fields, field)) continue;
      const el = host.querySelector('#wmv-break-' + field),
        v = field === 'gi' ? Math.round(o.gi * 100) : o[field];
      el.value = String(v);
      const number = host.querySelector('#wmv-break-num-' + field);
      const range = host.querySelector('#wmv-break-side-' + field);
      if (number && range) {
        range.value = number.value = String(v);
        range.setAttribute('aria-valuetext', (v + ' ' + unit).trim());
      }
      q(field).textContent = (v + ' ' + unit).trim();
      el.setAttribute('aria-valuetext', q(field).textContent);
    }
  }
  function current(trial, seconds) {
    if (!trial.walks.length) return -1;
    return Math.max(
      0,
      trial.walks.findLastIndex((e) => 60 * e.at - 2 <= seconds),
    );
  }
  function jump(trial, seconds, k) {
    const index = current(trial, seconds),
      e = trial.walks[index];
    if (k === 'finish' || k === 'end') return trial.a.n * 60;
    if (k === 'start') return 0;
    if (!e) return;
    const start = e.at * 60,
      end = start + e.duration * 60;
    return {
      snack: trial.day ? undefined : 240 * 60,
      rise: start - 0.54,
      before: start - 2,
      walk: (start + end) / 2,
      during: (start + end) / 2,
      after: end + 0.69,
      skip: trial.walks.find((w) => w.at * 60 > seconds + 2)?.at * 60 + 5 || trial.walks[0].at * 60 + 5,
    }[k];
  }
  function update(host, model, row, t) {
    const trial = model.trial;
    const e = host.querySelector('#wmv-break-bout');
    const index = current(trial, row.seconds);
    if (e.selectedIndex !== index) e.selectedIndex = index;
    if (trial.day) return S.WalkDayView.update(host, trial, row, t);
    const key = row.second.posture || 'walk';
    const text = stages(t)[key] + (key === 'walk' ? ' · ' + trial.options.speed + ' km/h' : '');
    const title = host.querySelector('#wcmp-b-title');
    if (title.textContent !== text) title.textContent = text;
  }
  function info(model, row) {
    const trial = model.trial;
    return {
      options: { ...trial.options },
      count: trial.walks.length,
      index: current(trial, row.seconds),
      posture: row.second.posture || 'walk',
      leftPosture: row.first.posture || 'walk',
      ...(trial.day
        ? {
            day: true,
            drink: trial.drink ? { ...trial.drink } : null,
            blocked: trial.blocked,
            skipped: trial.skipped.map((e) => ({ ...e })),
            samples: trial.samples.map((s) => s.at),
          }
        : {}),
      reference: S.Incline.reference(trial.options.speed, trial.options.grade).speed,
      changes: Object.fromEntries(M.endpoints.map((k) => [k, M.effect(trial, k).percent])),
    };
  }
  S.MealBreaksView = Object.freeze({ dock, quick, header, board, render, bands, update, jump, info, inputs });
})(globalThis.HWMStudio);
