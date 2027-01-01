/* Evaluate only frozen forecasts. This reader sees rounded study means
 * and the corresponding archived predictions. There is no fitting or
 * choice of a preferred sampling time in the browser. */
(function (S) {
  'use strict';
  const { row, table, link, legend } = S.ExposureView;
  const { number: f, graph } = S.ExposureGraph;
  const cases = S.ExposureCases;
  const { abs } = Math;
  const pct = (x) => f(100 * x, 2) + '%';
  const sign = (x) => (x > 0 ? '+' : '') + f(x);
  const titles = (t) => ({
    severe: t('Sarashina · 중증', 'Sarashina · severe'),
    moderate: t('Sarashina · 중등도', 'Sarashina · moderate'),
    mild: t('Sarashina · 경증', 'Sarashina · mild'),
    normal: t('Sarashina · 정상', 'Sarashina · normal'),
    test_severe: t('Macha · 중증', 'Macha · severe'),
    test_moderate: t('Macha · 중등도', 'Macha · moderate'),
    test_mild: t('Macha · 경증', 'Macha · mild'),
    test_normal: t('Macha · 정상', 'Macha · normal'),
    zhao10: 'Zhao · 10 mg',
    zhao25: 'Zhao · 25 mg',
    chen_fast: t('Chen · 공복', 'Chen · fasted'),
    chen_fed: t('Chen · 식후', 'Chen · fed'),
    li_fast: t('Li · 공복 조건', 'Li · nominal fast'),
    li_fed: t('Li · 식후', 'Li · fed'),
    vera0: t('베라파밀 연구 · 단독', 'Verapamil study · alone'),
    shared: t('리팜피신 등 · 단독', 'Shared control · alone'),
    gem0: t('겜피브로질 연구 · 단독', 'Gemfibrozil study · alone'),
  });
  const modes = (t) => ({
    unchanged: t('신기능 조정 없음', 'No adjustment'),
    renal: t('신장만', 'Renal only'),
    power: t('세제곱근', 'Cube root'),
  });
  function evaluate(k, cut, mode, common = false) {
    if (!Object.hasOwn(cases, k)) throw RangeError('Study curve');
    const c = cases[k];
    if (!Object.hasOwn(c.models, mode) || ![1, 2, 4].includes(cut)) throw RangeError('Scenario');
    const model = c.models[mode][cut];
    const points = [],
      forecast = [];
    for (let i = 0; i < c.time.length; i++) {
      const h = c.time[i];
      const a = { h, y: c.observed[i], known: [1, 2, 4].includes(h) && h <= cut, i };
      points.push(a);
      if (h <= cut) continue;
      const j = forecast.length;
      const y = model.conditional[j];
      Object.assign(a, {
        prediction: y,
        prior: model.prior[j],
        low: model.low[j],
        high: model.high[j],
        typical: c.typical?.[i],
        error: y - a.y,
        preError: model.prior[j] - a.y,
        scored: !common || h > 4,
      });
      forecast.push(a);
    }
    if (forecast.length !== model.conditional.length) throw RangeError('Time correspondence');
    const rows = forecast.filter((a) => a.scored);
    const n = rows.length;
    const mean = (fn) => rows.reduce((s, v) => s + fn(v), 0) / n;
    const mae = mean((v) => abs(v.error));
    const prior = mean((v) => abs(v.preError));
    const inside = rows.filter((r) => r.y >= r.low && r.y <= r.high).length;
    const worst = rows.reduce((a, b) => (abs(a.error) >= abs(b.error) ? a : b));
    return {
      points,
      rows,
      worst,
      inside,
      n,
      mae,
      prior,
      bias: mean((v) => v.error),
      score: mae / c.peak,
      before: prior / c.peak,
      typical: c.typical ? mean((v) => abs(v.y - v.typical)) / c.peak : null,
    };
  }
  function csv(k, cut, mode, common) {
    const c = cases[k],
      r = evaluate(k, cut, mode, common);
    return (
      [
        'group,pmid,mg,indexed_egfr,cut_h,mechanism,start_exclusive_h,hour,observed_ng_ml,prior_ng_ml,predicted_ng_ml,residual_ng_ml,p05_ng_ml,p95_ng_ml,typical_ng_ml',
        ...r.rows.map((v) =>
          [
            k,
            c.pmid,
            c.mg,
            c.egfr ?? '',
            cut,
            mode,
            common ? 4 : cut,
            v.h,
            v.y,
            v.prior,
            v.prediction,
            Number(v.error.toFixed(6)),
            v.low,
            v.high,
            v.typical ?? '',
          ].join(','),
        ),
      ].join('\n') + '\n'
    );
  }
  function markup(t) {
    const controls = (k, opts) =>
      `<div class="xp-switch">${Object.entries(opts)
        .map(([v, label]) => `<button type="button" data-xp-${k}="${v}">${label}</button>`)
        .join('')}</div>`;
    const stat = (id, label, cls) =>
      `<div class="xp-stat xp-${cls}"><span>${label}</span><strong id="xp-case-${id}">—</strong><small>ng/mL</small></div>`;
    const btn = (id, label) => `<button type="button" id="xp-case-${id}">${label}</button>`;
    return `<div id="xp-cases" class="xp-study" hidden>
 <section class="xp-card xp-inset">
 <div class="xp-row"><h3>${t('연구군별 오차', 'Misses by study group')}</h3>
 <select id="xp-case-pick" aria-label="${t('논문과 연구군', 'Choose a group')}">${Object.entries(titles(t))
   .map(([k, s]) => `<option value="${k}">${s}</option>`)
   .join('')}</select></div>
 <small id="xp-case-ref"></small>
 <div class="xp-stats">
 ${stat('y', t('관측 평균', 'Observed mean'), 'gold')}
 ${stat('est', t('보정 후', 'Conditioned'), 'mint')}
 ${stat('e', t('예측 − 관측', 'Residual'), 'pale')}</div>
 <div class="xp-row"><b id="xp-case-hour"></b><small id="xp-case-band"></small></div>
 <div class="xp-graph" tabindex="0" id="xp-case-plot" aria-label="${t('채혈 시점', 'Sampling time')}"></div>
 ${legend([
   [0, t('예측 · 5~95% 범위', 'Prediction · 5–95%')],
   [1, t('관측', 'Observed')],
   [2, t('보정 전 · 입력값', 'Prior & inputs')],
 ])}
 <div class="xp-row">${btn('worst', t('최대 절대 오차', 'Largest miss'))}${btn('next', t('다음 시점', 'Next sample'))}${btn('last', t('마지막 채혈', 'Last draw'))}${btn('save', 'CSV')}</div>
 <p id="xp-case-take"></p>
 <small>${t('공개 논문에서 읽은 집단 평균과 고정된 예측을 비교합니다. 선은 채혈 시점끼리 연결한 것입니다. 노란 점은 보정에 쓰지 않았습니다.', 'Archived predictions and published group means. Lines connect draws. Gold observations were unavailable to the update.')}</small>
 </section>
 <section class="xp-card xp-inset">
 <div class="xp-row"><h3>${t('입력하는 시점', 'Supplied times')}</h3>${controls('cut', { 1: '1 h', 2: '1 + 2 h', 4: '1 + 2 + 4 h' })}</div>
 <div id="xp-case-renal">${controls('adjust', modes(t))}</div>
 <div class="xp-row"><b>${t('채점 구간', 'Scored window')}</b>${controls('window', { remaining: t('입력 이후', 'After input'), matched: t('4시간 이후 고정', 'Fixed after 4 h') })}</div>
 <div id="xp-case-score"></div>
 <div id="xp-case-common"></div>
 <small>${t('오차율은 각 시점의 절대 오차를 관측 최고치로 나눈 평균입니다. 고정 구간에서는 입력 개수를 바꿔도 같은 시점을 채점합니다.', 'Mean absolute error divided by the highest observed mean. The fixed window scores identical time points for each input count.')}</small>
 <details><summary>${t('시점별 수치 보기', 'Sample values')}</summary><div id="xp-case-table"></div></details>
 <div class="xp-links-row">${link('10.5281/zenodo.18480677', 'Alejandro et al. 2026')}${btn('study', t('논문별 검증 요약', 'Study-level summary'))}</div>
 </section></div>`;
  }
  function create({ q, t, on, click, text, group, press, signal, download, go }, initial) {
    const select = q('case-pick');
    if (Object.hasOwn(cases, initial)) select.value = initial;
    const g = graph(q('case-plot'), signal, show);
    let k = select.value,
      cut = 2,
      mode = 'unchanged',
      common = false,
      review,
      index;
    const tr = t('예측', 'Prediction'),
      pr = t('보정 전', 'Prior');
    function show(i) {
      index = i;
      g.cursor(i);
      const a = review.points[i];
      text('case-y', a.known || a.prediction != null ? f(a.y) : '—');
      text('case-est', a.prediction != null ? f(a.prediction) : '—');
      text('case-e', a.prediction != null ? sign(a.error) : '—');
      text(
        'case-hour',
        a.h +
          ' h · ' +
          (a.known ? t('보정 입력', 'Input') : a.scored ? t('채점', 'Scored') : t('채점 제외', 'Unscored')),
      );
      text('case-band', a.prediction == null ? '' : '5–95% · ' + f(a.low) + ' – ' + f(a.high) + ' ng/mL');
    }
    function reason(c) {
      if (k === 'li_fed')
        return t(
          '4~6시간 관측 평균은 25.5% 떨어졌습니다. 2시간까지 반영한 모형은 3.8%만 감소한다고 보았습니다. 4시간의 높은 값을 반영하자 6시간 예측이 더 올라갑니다.',
          'From 4 to 6 h the observed mean fell 25.5%. The model conditioned through 2 h projected a 3.8% fall. Incorporating the high 4 h value lifts the 6 h forecast farther above the measurement.',
        );
      if (k === 'gem0')
        return t(
          '겜피브로질 병용 시험의 식후 단독 조건입니다. 2시간까지만 보면 6시간의 감소를 놓칩니다. 마지막 자료는 23시간입니다.',
          'Fed reference arm without gemfibrozil. Two early samples miss the drop at 6 h. The final sample is at 23 h.',
        );
      if (k === 'shared')
        return t(
          '리팜피신과 프로베네시드 연구에 공통으로 쓰인 단독 조건입니다. 두 그림에서 읽은 값을 평균해 한 번만 셌습니다.',
          'One shared control for the rifampicin and probenecid comparisons. We averaged two graph readings and counted the group once.',
        );
      if (k === 'vera0')
        return t(
          '베라파밀 병용 시험의 단독 조건입니다. 시간별 농도는 별도 자료에서 가져왔습니다. 등록 자료의 최고 농도에는 단위가 불명확한 부분이 있습니다.',
          'Control in the verapamil study. Time-course data are independently curated. The registry unit for the peak is ambiguous.',
        );
      if (k === 'li_fast')
        return t(
          '공복 표기는 자료에 기록된 조건입니다. 식후로 가정하면 오차가 달라져 별도 검토가 필요합니다.',
          'The label follows the nominal fasted condition. Assuming a fed state instead changes the error.',
        );
      if (k === 'severe')
        return t(
          '2시간 혈중 농도가 낮아도 4시간에 더 높아질 수 있습니다. 초기 값만으로 흡수가 늦은 경우와 노출이 적은 경우를 구별하기 어렵습니다.',
          'A low 2 h value can precede a higher 4 h concentration. Early levels alone struggle to distinguish delayed entry from low exposure.',
        );
      if (k.startsWith('test_'))
        return t(
          '가설을 고정한 뒤 확인한 논문의 과거 50 mg 조건입니다. 24시간 오차가 작아져도 그 전 구간은 나빠질 수 있습니다.',
          'A historical 50 mg study condition, evaluated after the estimator was frozen. A better 24 h estimate can coexist with worse earlier errors.',
        );
      if (c.egfr != null)
        return t(
          '신기능별로 체표면적 보정 eGFR의 대표값을 사용했습니다. 청소율 가정에 따라 후기 농도와 보정에 쓰이는 가중치가 함께 달라집니다.',
          'An indexed eGFR represents each group. Changing clearance alters both the late profile and the weights given to early samples.',
        );
      if (k.startsWith('zhao'))
        return t(
          '제2형 당뇨병 연구의 첫 투입 조건입니다. 다른 집단의 적합도가 이 집단까지 이어지는지 점검합니다.',
          'First input from a type 2 diabetes study. Check whether calibration carries over to this population.',
        );
      return t(
        '생물학적 동등성 연구의 대조군입니다. 식사 조건과 투입량이 같은 다른 연구에서도 잔차의 방향이 반복되는지 살펴보세요.',
        'Reference product from a bioequivalence study. Compare residual directions under matching conditions across studies.',
      );
    }
    function update() {
      k = select.value;
      const c = cases[k],
        renal = c.egfr != null;
      q('case-renal').hidden = !renal;
      if (!renal) mode = 'unchanged';
      press('cut', cut);
      press('adjust', mode);
      press('window', common ? 'matched' : 'remaining');
      review = evaluate(k, cut, mode, common);
      const { points, rows, mae, prior, bias, score, before, inside, n, worst, typical } = review;
      q('case-ref').innerHTML =
        link('pmid:' + c.pmid, 'PMID ' + c.pmid) +
        ' · ' +
        c.mg +
        ' mg · ' +
        (c.meal === 'fed' ? t('식후', 'Fed') : t('공복', 'Fasted')) +
        (renal ? ' · eGFR ' + c.egfr + ' mL/min/1.73 m²' : '');
      const input = points.filter((p) => p.known);
      const obs = points.filter((p) => p.prediction != null);
      const lines = [
        { label: tr, y: points.map((p) => p.prediction ?? null), c: 0 },
        { label: pr, y: points.map((p) => p.prior ?? null), c: 2, dash: true },
      ];
      const marks = [...input, ...obs].map((a) => ({ t: a.h, y: a.y, known: a.known }));
      g.set(
        {
          hours: points.map((p) => p.h),
          lines,
          marks,
          band: { low: points.map((p) => p.low), high: points.map((p) => p.high) },
          origin: cut,
        },
        worst.i,
      );
      show(worst.i);
      text('case-take', reason(c));
      q('case-score').innerHTML =
        row(
          t('평균 절대 오차 · 보정 전 → 후', 'MAE · before → after'),
          f(prior, 2) + ' → ' + f(mae, 2) + ' ng/mL',
        ) +
        row(
          t('관측 최고치로 나눈 오차', 'Peak-normalized MAE'),
          pct(before) + ' → ' + pct(score),
          score <= before ? 'xp-mint' : 'xp-gold',
        ) +
        row(t('평균 편향', 'Mean bias'), sign(bias) + ' ng/mL') +
        row(t('5~95% 모형 범위 안', 'Inside the 5–95% band'), inside + ' / ' + n) +
        (typical == null
          ? ''
          : row(t('FDA 자료의 대표 모형', 'Typical model from FDA review'), pct(typical)));
      const headers = [t('4시간 이후', 'After 4 h'), '1 h', '1 + 2 h', '+ 4 h'];
      q('case-common').innerHTML =
        `<h4>${t('동일한 후기 시점에서의 오차율', 'Error at identical later times')}</h4>` +
        table(
          headers,
          Object.keys(c.models).map((m) => [
            modes(t)[m],
            ...[1, 2, 4].map((h) => pct(evaluate(k, h, m, true).score)),
          ]),
        );
      q('case-table').innerHTML = table(
        ['h', t('관측', 'Observed'), pr, tr, t('오차', 'Error')],
        rows.map((p) => [p.h, f(p.y), f(p.prior), f(p.prediction), sign(p.error)]),
      );
    }
    on(select, 'change', update);
    group('cut', (n) => {
      cut = Number(n);
      update();
    });
    group('window', (key) => {
      common = key === 'matched';
      update();
    });
    group('adjust', (key) => {
      mode = key;
      update();
    });
    click('case-worst', () => show(review.worst.i));
    click('case-next', () => show((review.rows.find((a) => a.i > index) || review.rows[0]).i));
    click('case-last', () => show(review.points.length - 1));
    click('case-study', () => go('evidence'));
    click('case-save', () => download(csv(k, cut, mode, common), 'hwm-' + k + '-' + mode + '-errors.csv'));
    update();
    return g;
  }
  S.ExposureReview = Object.freeze({ create, markup, evaluate, csv });
})(globalThis.HWMStudio);
