/* Static arm means and model traces. Only the explicit replay command
 * transfers an intervention to the scenario. No observed values transfer. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const data = S.PostmealData;
  const ratio = (v) => v.toFixed(2).replace('-', '−');
  const signed = (v, decimals = 1) => (v > 0 ? '+' : '') + v.toFixed(decimals).replace('-', '−');
  const byArm = (arms, line) =>
    line === 'delta' ? arms[1].map((v, j) => v - arms[0][j]) : arms[line === 'walk' ? 1 : 0];
  function schedule(index, mode, point) {
    const { meal, speed } = data.cases[index];
    const event = D.makeEvent('meal', 0, { ...meal, duration: mode === 'model' ? 0 : 10 });
    return {
      events: [event, D.makeEvent('walk', 15, { amount: speed, duration: 30 })],
      pinned: [{ ...event }],
      signal: 'glucose',
      trialMinute: point * 15,
      mealTrial: { early: mode === 'quick' },
    };
  }
  function create({ t, chip, table, stats, chart, key, mins }) {
    let index = 3,
      point = 2,
      mode = 'model',
      line = 'delta';
    const modes = {
      model: t('기본', 'Standard'),
      timed: t('10분 식사', '10 min meal'),
      quick: t('10분 + 초반 반응', '10 min + early'),
    };
    const lines = { delta: t('걷기 − 앉기', 'Walk − sit'), walk: t('걷기', 'Walk'), sit: t('앉기', 'Sit') };
    const labels = [
      '50.6 g',
      '100.8 g',
      t('포도당 75 g', '75 g drink'),
      t('혼합식 75 g', '75 g mixed'),
      'A · 69.56 g',
      'B · 69.64 g',
    ];
    const scale = () => (line === 'delta' ? [-40, 40] : [70, 160]);
    const control = (id, items, selected) =>
      `<div class="w-study-switch">${Object.entries(items)
        .map(([k, label]) => chip('pw-' + id + '-' + k, label, k === selected))
        .join('')}</div>`;
    const current = () => data.cases[index];
    function minute() {
      const row = current();
      const a = byArm(row.observed, line)[point],
        b = byArm(row[mode], line)[point];
      const exact =
        point === 2 ||
        (row.source === 0 && point === 8) ||
        (row.source === 1 && point === 3) ||
        (row.source > 1 && !point);
      const f = (v) => (line === 'delta' ? signed(v) : v.toFixed(1));
      return `<div class="mw-minute"><b>${mins(point * 15)}</b>${stats([
        [exact ? t('본문 평균', 'Text mean') : t('그림 추정', 'Figure ≈'), f(a)],
        [t('모의', 'Model'), f(b)],
        [t('모의 − 연구', 'Model − study'), signed(b - a)],
      ])}</div>`;
    }
    function study() {
      const x = current(),
        c = x.meal,
        p = x.person;
      const [lo, hi] = scale();
      const sugar = byArm(x.observed, line),
        series = byArm(x[mode], line);
      const suffix = mode === 'model' ? x.score.mae : mode === 'quick' ? x.quickError : x.timedError;
      const names = [
        t('탄수화물 양', 'Carbohydrate dose'),
        t('음료와 혼합식', 'Drink vs mixed'),
        t('아침 식사 A', 'Breakfast A'),
        t('아침 식사 B', 'Breakfast B'),
      ];
      return `<div class="w-meal-walk">
    <div class="mw-choices">${labels.map((label, i) => chip('pw-food-' + i, i < 4 ? i + 1 + ' · ' + label : label, index === i)).join('')}</div>
    <div class="mw-recipe"><strong>${names[x.source]} · n = ${x.n}</strong><span>${t('탄수화물', 'Carbs')} ${c.amount} g · ${t('단백질', 'Protein')} ${c.protein} g · ${t('지방', 'Fat')} ${c.fat} g</span></div>
    <div class="w-study-side">${control('line', lines, line)}<small>${t('손끝 혈당', 'Capillary glucose')} · mg/dL</small></div>
    ${control('mode', modes, mode)}
    <div class="w-study-side">${key(t('연구 평균', 'Study mean'), modes[mode])}<span class="mw-legend">${t('걷기 15~45분', 'Walk 15–45 min')}</span></div>
    ${chart(
      series,
      sugar.map((y, i) => [i, y]),
      [
        [0, 0],
        [2, 30],
        [4, 60],
        [6, 90],
        [8, 120],
      ],
      lo,
      hi,
      point,
      lines[line] +
        t(
          ' · 식사 후 경과 분에 따른 모의값과 보고 평균',
          ' · simulated and reported values by minute after breakfast',
        ),
    )}
    <input type="range" id="w-pw-tick" min="0" max="8" value="${point}" aria-label="${t('아침 식사 후 경과 시간', 'Minutes from breakfast')}" aria-valuetext="${mins(point * 15)}">
    <output id="w-pw-observed" aria-live="polite">${minute()}</output>
    <p class="mw-note">${t('걷기 − 앉기 평균 절대오차', 'Walk − sit MAE')} <b>${ratio(suffix)} mg/dL</b> · ${t('30~120분의 7개 지점 평균', '7 samples at 30–120 min')}</p>
    <div class="mw-replay">${t('전신 비교', '3D replay')} · 09:00 · ${modes[mode]} · ${x.speed} km/h ${x.source < 2 ? t('(가정)', '(assumed)') : ''}
    <small>${t('내 신체 설정으로 두 조건을 다시 계산합니다. 시각과 식후 걷기 옵션이 바뀝니다. 실행 취소로 되돌릴 수 있습니다.', 'Recalculates both arms with your profile. Changes start time and the early response option. Undo restores them.')}</small></div>
    <p>${t('분석에 쓴 가상 성인', 'Study simulation')} · ${p.age}${t('세', ' yr')} · ${p.mass} kg · ${p.height} cm · GI ${Math.round(100 * c.gi)} · ${t('공복', 'Fasting')} 90 mg/dL</p>
    <details><summary>${t('두 시간의 혈당값과 근거', 'Glucose values and sources')}</summary>
    ${table(
      [t('분', 'Min'), t('앉기', 'Sit'), t('걷기', 'Walk'), t('차이', 'Diff.'), t('모의 차이', 'Model Δ')],
      x.observed[0].map((v, i) => [
        15 * i,
        v.toFixed(1),
        x.observed[1][i].toFixed(1),
        signed(x.observed[1][i] - v),
        signed(x[mode][1][i] - x[mode][0][i]),
      ]),
    )}
    <p>${t('같은 사람이 두 조건에 참여했습니다. 30분 값은 본문에서, 나머지는 본문 또는 그래프에서 읽었습니다. 걷기 시작 전부터 두 조건의 평균은 달랐습니다. 한 사람의 변화와 집단 평균은 다를 수 있습니다.', 'The same participants completed both arms. The text gives the 30 min values. Other points come from text or plots. The two means differ even before walking. Group changes can differ from individual responses.')}</p>
    <p>${t('초반 반응은 여섯 식사 조건에 맞춘 실험식입니다. 섭취 시간은 두 논문 모두 10분으로 가정했습니다. 첫 논문에서 10분 이내에 먹도록 했고, 둘째 논문은 시간을 명시하지 않았습니다.', 'The early response is fitted to these six breakfasts. The timed options assume 10 min for eating. The first paper allowed up to 10 min. The second did not specify intake time.')}</p>
    <small>Bellini et al. · ${x.source < 2 ? '10.3390/nu14051080' : '10.3390/ijerph20010253'} · Fig. ${[2, 3, 2, 4][x.source]}a · CC BY 4.0</small></details>
    ${checks()}
   </div>`;
    }
    function checks() {
      const rows = ['summary', 'timed', 'quick'].map((k, i) => {
        const s = data[k];
        return [Object.values(modes)[i], ratio(s.mae), ratio(s.seated), ratio(s.walking)];
      });
      const tr = S.WalkTransfer;
      const groups = [tr.finger.mean, tr.sensor.mean];
      return `<details><summary>${t('여섯 조건 전체의 오차', 'Error across all six meals')}</summary>
    <p>${t('집단별로 7개 시점의 절대오차를 평균한 뒤 여섯 조건을 같은 비중으로 합쳤습니다. 단위는 mg/dL입니다.', 'Mean absolute error in mg/dL. Seven points per breakfast and equal weight per condition.')}</p>
    ${table([t('계산', 'Model'), t('차이', 'Diff.'), lines.sit, lines.walk], rows)}
    <p>${t('기본 모형은 30분·45분에 걷기 효과를 작게 추정합니다. 60분 이후에는 걷는 날의 혈당이 더 높아진 조건도 있습니다.', 'The standard model understates the early effect at 30 and 45 min. Some walking means were higher than the seated arm from 60 min onward.')}</p>
    ${table(
      [t('걷기 − 앉기', 'Walk − sit'), t('연구', 'Study'), modes.model, t('초반 반응', 'Early')],
      ['early', 'late'].map((k, i) => [
        i ? mins('60–120') : mins('30, 45'),
        signed(data.summary[k]),
        signed(data.summary[k + 'Model']),
        signed(data.quick[k + 'Model']),
      ]),
    )}
   </details>
   <details><summary>${t('다른 두 연구에서도 맞았나요?', 'How did it transfer?')}</summary>
   <p>${t('다른 두 연구의 두 시간 평균 혈당 차이입니다. 식사 시간을 지정하고 초반 반응만 켜고 껐습니다. 각 연구에 걷기 조건이 두 개씩 있습니다.', 'Changes in two-hour mean glucose vs sitting. We fixed eating time and toggled the early response. Two walking conditions per study.')}</p>
   ${table(
     [t('평균 절대오차', 'MAE · mg/dL'), t('끄기', 'Off'), t('켜기', 'On')],
     groups.map((g, i) => [
       i ? t('센서 · 16명', 'Sensor · 16') : t('손끝 · 12명', 'Finger · 12'),
       ratio(g.timed.mae),
       ratio(g.quick.mae),
     ]),
   )}
   <p>${t('손끝 혈당은 감소 폭을 여전히 작게 추정했고 센서 오차는 거의 같았습니다. 이 실험식을 근거로 운동 시간이나 치료를 결정할 수 없습니다.', 'The fingertip response was still underestimated. Sensor error barely changed. These comparisons cannot determine when to exercise or how to treat a condition.')}</p>
   ${table(
     [t('걷기 조건', 'Walking'), t('연구', 'Study'), t('끄기', 'Off'), t('켜기', 'On')],
     groups.flatMap((g, i) =>
       g.observed.map((o, j) => [
         (i ? t('센서', 'Sensor') : t('손끝', 'Finger')) + ' ' + (j ? t('나중', 'later') : t('직후', 'early')),
         signed(o),
         signed(g.timed.model[j]),
         signed(g.quick.model[j]),
       ]),
     ),
   )}
   <small>${t('손끝 · 포도당 섭취 직후 10분 또는 30분 뒤 30분 걷기', 'Finger · 10 min immediately or 30 min starting 30 min after drink')}<br>Hashimoto et al. · 10.1038/s41598-025-07312-y</small>
   <small>${t('센서 · 식사 직후 또는 30분 뒤 30분 걷기. 그림에서 읽은 근삿값입니다.', 'Sensor · 30 min immediately or 30 min after breakfast. Approximate bar heights.')}<br>Solomon et al. · 10.1007/s00424-019-02300-4 · CC BY 4.0</small>
   </details>`;
    }
    function action(k) {
      const id = k.split('-').at(-1);
      if (k.startsWith('study-pw-food-') && data.cases[+id]) index = +id;
      if (k.startsWith('study-pw-mode-') && Object.hasOwn(modes, id)) mode = id;
      if (k.startsWith('study-pw-line-') && Object.hasOwn(lines, id)) line = id;
    }
    function input(el, dialog) {
      point = el.valueAsNumber;
      el.setAttribute('aria-valuetext', mins(point * 15));
      const panel = dialog.querySelector('.w-meal-walk');
      const marker = panel.querySelector('.w-study-chart');
      const target = marker.querySelector('[data-study-tick="' + point + '"]');
      const b = marker.querySelector('b');
      target.append(marker.querySelector('em'), b);
      const [lo, hi] = scale();
      b.style.top = (100 * (hi - byArm(current()[mode], line)[point])) / (hi - lo) + '%';
      panel.querySelector('#w-pw-observed').innerHTML = minute();
    }
    return { study, action, input, replay: () => schedule(index, mode, point) };
  }
  S.MealWalk = Object.freeze({ create, schedule, byArm });
})(globalThis);
