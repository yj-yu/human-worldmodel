/* Fixed clinical comparisons. Do not read the editable synthetic
 * participant, current simulation or any linked patient data. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    C = S.TrialCharts;
  const { num, signed } = C;
  const data = S.TrialData.responders;
  const [lee, lim] = data.korea;
  const pct = (x) => num(x, 2) + '%';
  const select = (k, t, opts) => V.select('vp-k-' + k, t, opts);
  function markup(t) {
    const trials = { [lim]: 'Lim · 2026 · ' + lim, [lee]: 'Lee · 2026 · ' + lee };
    for (const [id, s] of Object.entries(data.designs))
      if (!s.pmid) trials[id] = id + ' · ' + s.week + t('주', 'w');
    return `<section id="xp-vp-korea" hidden>
    <div class="vp-k-top">
    <div><h4>${t('목표 도달률은 얼마나 맞았을까?', 'How closely did the rates match?')}</h4><small>${t('먼저 고정한 예측과 실제 시험 결과입니다. 개인 편집과 모집 설정의 영향을 받지 않습니다.', 'Fixed forecasts compared with published study results. Independent of edits and cohort settings.')}</small></div>
    <div class="xp-links-row">${V.btn('vp-k-open', t('모의 실험으로', 'Simulate rates'))}${S.WorldView.research(t, 'trialResponse')}${V.link('COHORT_KOREA', t('한국 시험', 'Korean trials'))}${V.link('COHORT_THRESHOLD', t('기존 4건', 'Earlier studies'))}</div></div>
    <div class="vp-k-controls">
      <label>${t('비교 시험', 'Study')}${select('study', t('시험 선택', 'Select study'), trials)}</label>
      <label>${t('HbA1c 기준', 'HbA1c cutoff')}${select('limit', t('HbA1c 기준', 'HbA1c cutoff'), { '7.0': '< 7.0%', 6.5: '< 6.5%' })}</label>
      <label>${t('모의 약효', 'Modeled change')}${select('method', t('약효 배정', 'Assignment'), { linked: t('개인별', 'Linked'), mean: t('공통 평균', 'Common mean'), independent: t('독립 조합', 'Independent') })}</label>
      <label>${t('배경 변화', 'Background')}${select('branch', t('배경 변화 가정', 'Background assumption'), { original: t('기존 · SD 0.60', 'Original · SD 0.60'), trained: t('대조군으로 학습', 'Control fit') })}</label>
    </div>
    <div class="vp-evidence-grid">
     <div class="vp-lab">
      <div class="vp-k-study"><div class="xp-row"><h4 id="xp-vp-k-head"></h4><div class="vp-k-legend"><span>${t('관측', 'Observed')}</span><span>${t('예측', 'Model')}</span></div></div>
      <div id="xp-vp-k-chart" aria-hidden="true"></div>
      <div id="xp-vp-k-table" aria-live="polite"></div>
      <small id="xp-vp-k-case"></small></div>
      <div id="xp-vp-k-pop"></div>
      <div id="xp-vp-k-errors"></div>
     </div>
     <div class="vp-lab">
       <section id="xp-vp-k-shape" class="vp-k-study">
         <div class="xp-row"><h4>${t('같은 시험에서 두 기준을 비교하면', 'Two cutoffs in the same trial')}</h4>
         ${select('arm', t('비교할 군', 'Select arm'), { high: '25 mg', ten: '10 mg', control: t('대조군', 'Control') })}</div>
         <div id="xp-vp-k-bands"></div>
         <p id="xp-vp-k-lesson"></p>
         <details id="xp-vp-k-oracle"><summary>${t('실제 평균 변화량을 알려주면 맞을까?', 'What if the arm means were known?')}</summary>
          <div id="xp-vp-k-shift"></div><small>${t('사후 분석입니다. 기존 개인별 모형의 평균을 논문 표 2의 보정 평균 변화량에 맞췄습니다. 배경 표준편차는 0.60%p로 유지했습니다.', 'After reviewing outcomes we recentered each original linked arm at the adjusted change in Table 2, retaining residual SD 0.60 pp.')}</small>
         </details>
       </section>
       <section id="xp-vp-k-history" class="vp-k-study" hidden></section>
       <section id="xp-vp-k-continuous" class="vp-k-study"></section>
       <section class="vp-k-study" id="xp-vp-k-comparators"></section>
     </div>
    </div>
    <section id="xp-vp-k-groups" class="vp-k-study">
     <div class="xp-row"><h4>${t('Lim 연구 · 어떤 집단에서 약효 차이를 맞혔을까?', 'Lim study · Did differences between groups transfer?')}</h4>
     ${select('group', t('Lim 하위집단', 'Lim subgroup'), { age: t('연령', 'Age'), sex: t('기록된 성별', 'Recorded sex'), bmi: 'BMI', a1c10: t('초기 HbA1c · 10 mg', 'Starting HbA1c · 10 mg'), a1c25: t('초기 HbA1c · 25 mg', 'Starting HbA1c · 25 mg') })}</div>
     <div id="xp-vp-k-compare" class="vp-evidence-grid"></div>
    </section>
    <details id="xp-vp-k-source"><summary>${t('두 검증의 차이와 제한', 'Where the comparisons differ')}</summary>
      <p>${t('기존 4건은 12~26주 등록 결과입니다. 이 시험의 대조군 4개로 표준편차 0.39%p를 학습하고, 보고된 대조군 평균 변화를 같은 비중으로 섞었습니다. 이 모형은 한국 두 시험에서 평가했으며 기본값으로 채택하지 않았습니다.', 'The four earlier registry studies lasted 12–26 weeks. Their control arms supplied an estimated SD of 0.39 pp and a mixture of four mean changes. We evaluated this fit on the Korean studies and retained the original default.')}</p>
      <p>${t('한국 시험은 24주간 메트포르민과 시타글립틴에 엠파글리플로진을 추가했습니다. 모형은 시타글립틴 효과와 구제요법을 구현하지 않습니다. 미국 조사 자료에서 모집해 각 시험의 기초 통계를 맞췄습니다. 시험 국가를 인종 변수로 바꾸지 않습니다.', 'The Korean trials added empagliflozin to metformin and sitagliptin for 24 weeks. The model lacks sitagliptin and rescue therapy. We matched baseline summaries by reweighting US survey simulations. Trial location does not set race.')}</p>
      <p>${t('결과는 예측 고정 당시 이미 공개돼 있었습니다. 집단 수준의 후향적 비교입니다. 개인별 임상효과나 처방을 검증하지 않습니다.', 'These are retrospective aggregate checks of already public results. They cannot validate personal treatment effects or prescribing.')}</p>
    </details>
   </section>`;
  }
  function create({ node, t, on }) {
    const k = (id) => node('k-' + id),
      value = (id) => k(id).value,
      html = (id, s) => (k(id).innerHTML = s),
      text = (id, s) => (k(id).textContent = s),
      show = (id, v) => (k(id).hidden = !v);
    const pp = t('%p', 'pp'),
      obs = t('관측', 'Observed'),
      model = t('예측', 'Predicted');
    const label = (d) => (d === 'control' ? t('대조군', 'Control') : d + ' mg');
    const methods = [t('개인별', 'Linked'), t('공통 평균', 'Common mean'), t('독립 조합', 'Independent')];
    const earlier = {
      NCT01193218: t('전체 분석군', 'Full analysis set'),
      NCT01370005: t(
        '초기 7% 이상, 미완료는 실패로 처리. 두 약물군 모두 79명이 통과했지만 분모는 256명과 264명입니다.',
        'Baseline ≥7%, non-completers counted as failures. Both active arms had 79 responders, with denominators of 256 and 264.',
      ),
      NCT03351478: t(
        '무작위 배정 전체, 결측은 실패. 10 mg군은 없습니다.',
        'All randomized participants. Missing implies failure. No 10 mg arm.',
      ),
      NCT04233801: t(
        '초기값과 치료 중 측정이 있는 투약자',
        'Treated participants with baseline and on-treatment measurements',
      ),
    };
    function detail(id, s, rates, m, limit) {
      const doses = ['10', '25'].filter((d) => d in s.n);
      const data = ['control', ...doses].map((d) => ({
        d,
        x: rates.predicted[d][m],
        y: rates.observed[d],
        n: s.n[d],
      }));
      const detail = data.map(({ d, x, y, n }) => [label(d), n, pct(y), pct(x), signed(x - y)]);
      const c = data[0];
      for (const r of data.slice(1))
        detail.push([
          r.d + ' − 0',
          '—',
          num(r.y - c.y, 2),
          num(r.x - c.x, 2),
          signed(r.x - c.x - (r.y - c.y)),
        ]);
      text(
        'head',
        (id === lim ? 'Lim · ' : id === lee ? 'Lee · ' : '') +
          s.week +
          t('주', 'w') +
          ' · HbA1c < ' +
          limit +
          '%',
      );
      html(
        'chart',
        data
          .map(
            ({ d, x, y }) =>
              `<div><span>${label(d)}</span><div><i style="width:${pct(y)}"></i><i style="width:${pct(x)}"></i></div></div>`,
          )
          .join(''),
      );
      html('table', V.table([t('군', 'Arm'), 'n', obs, model, t('오차 ', 'Error ') + pp], detail));
      const worst = data.reduce((a, v) => (Math.abs(v.x - v.y) > Math.abs(a.x - a.y) ? v : a));
      const err = signed(worst.x - worst.y);
      text(
        'case',
        t(
          `군별 오차가 가장 큰 곳은 ${label(worst.d)}(${err}%p)입니다. 아래 행은 약물군에서 대조군을 뺀 값(%p)입니다. 오차는 예측에서 관측을 뺍니다.`,
          `Largest arm error at ${label(worst.d)} (${err} pp). Lower rows give differences from control in pp. Error is predicted minus observed.`,
        ),
      );
      const notes =
        id === lim
          ? t('결측은 목표 미달로 처리했습니다.', 'Missing values count as non-response.')
          : id === lee
            ? t('누락된 검사값에 직전 관측값을 썼습니다.', 'Last observation carried forward.')
            : earlier[id];
      html(
        'pop',
        `<div class="xp-links-row">${V.link(id, id)}${s.pmid ? V.link('pmid:' + s.pmid, t('원문 정보', 'Article')) : ''}</div><small>${notes}</small>`,
      );
    }
    function errors(s, level, m) {
      const earlier = !s.pmid;
      const ref = earlier ? data.earlier : data.later[level].original;
      const rows = [...methods].map((title, i) => [title, num(ref[i + 1], 3)]);
      const title = earlier
        ? t('기존 시험 4건', 'Four earlier studies')
        : t('한국 시험 2건', 'Two Korean studies');
      const header = [t('모형', 'Model'), t('기존', 'Original')];
      if (!earlier) {
        header.push(t('학습 후', 'Control fit'));
        rows.forEach((row, i) => row.push(num(data.later[level].trained[i + 1], 3)));
      }
      const note = earlier
        ? t(
            '26주 시험 한 건을 빼면 다른 두 방법의 평균 절대오차가 개인별 모형보다 작았습니다.',
            'Removing the 26-week trial reversed the ordering against both alternatives.',
          )
        : level === '6.5'
          ? t(
              '6.5% 기준에서 개인별 모형이 두 비교 방법보다 오차가 작았습니다. 세 방법 모두 배경을 학습한 뒤 오차가 커졌습니다.',
              'At 6.5% the linked method had the smallest error. Fitting the background increased the error for all three methods.',
            )
          : t(
              '7% 기준에서 개인별 모형의 오차는 기존 배경일 때 두 비교 방법보다 컸고, 학습한 배경에서는 더 작았습니다.',
              'At 7% the linked approach had larger errors than either comparator with the original background and smaller errors with the fitted one.',
            );
      html(
        'comparators',
        `<h4>${title} · ${t('두 군의 차이를 맞힌 정도', 'Errors in differences from control')}</h4>
      <small>${t('약물군과 대조군의 도달률 차이에 대한 평균 절대오차입니다. 시험별로 같은 가중치를 줍니다.', 'Mean absolute error in the active minus control gap. Each study receives equal weight.')} · ${pp}</small>
      ${V.table(
        header,
        rows.map((r, j) => r.map((v) => (j === m ? `<b>${v}</b>` : v))),
      )}<p>${note}</p>`,
      );
      if (earlier) {
        html(
          'errors',
          `<p>${t('이 네 시험은 7% 기준만 비교합니다. 이 시험들의 대조군을 학습에 사용해 학습 후 수치는 생략합니다.', 'The four earlier checks used only the 7% cutoff. The fitted background used these controls, so fitted scores are omitted here.')}</p>`,
        );
        return;
      }
      const q = data.later['7.0'];
      html(
        'errors',
        `<div class="vp-note"><b>${t('기본값을 유지한 이유', 'Why retain the original background?')}</b>
      <p>${t(`두 한국 시험의 7% 미만 도달률에서 개인별 모형의 군별 평균 절대오차가 ${num(q.original[0], 2)}%p에서 ${num(q.trained[0], 2)}%p로 커졌습니다. Lim 연구에서는 작아졌지만 Lee 연구에서는 커졌습니다.`, `Across both Korean studies the linked model's arm MAE below 7% rose from ${num(q.original[0], 2)} to ${num(q.trained[0], 2)} pp. Lim improved while Lee worsened.`)}</p>
      <small>${t(`대조군과의 차이도 오차가 ${num(q.original[1], 2)}%p에서 ${num(q.trained[1], 2)}%p로 커졌습니다.`, `MAE of differences from control also rose from ${num(q.original[1], 2)} to ${num(q.trained[1], 2)} pp.`)}</small></div>`,
      );
    }
    function shape(id, s, branch, m) {
      const which = { ten: '10', high: '25', control: 'control' }[value('arm')];
      const rate = (k) => {
        const r = s[branch][k];
        return [r.observed[which], r.predicted[which][m]];
      };
      const high = rate('7.0'),
        low = rate('6.5'),
        diff = high.map((v, i) => v - low[i]);
      const row = (name, [a, b]) => [name, pct(a), pct(b), signed(b - a)];
      const titles = ['HbA1c', obs, model, 'Δ ' + pp];
      html('bands', V.table(titles, [row('<6.5%', low), row('6.5–<7%', diff), row('<7%', high)]));
      const conflict = (high[1] - high[0]) * (low[1] - low[0]) < 0;
      const explanation = conflict
        ? t(
            '두 기준에서 오차의 방향이 반대입니다. 모든 사람의 HbA1c를 같은 양만큼 이동시켜서는 두 오차를 함께 줄일 수 없습니다.',
            'The errors point in opposite directions. A common shift cannot fix both.',
          )
        : t(
            '두 비율을 빼면 6.5% 이상 7% 미만에 들어온 비율을 알 수 있습니다.',
            'Subtract the rates to measure the share between the cutoffs.',
          );
      const bound =
        branch === 'original' && diff[0] > data.max
          ? t(
              `기존 SD 0.60%p에서는 이 구간의 기대 비율이 최대 ${pct(data.max)}입니다. 실제 표본은 더 높을 수 있습니다.`,
              `At SD 0.60 pp the maximum expected interval share is ${pct(data.max)}. Observed samples can exceed it.`,
            )
          : '';
      text('lesson', explanation + ' ' + bound);
      show('oracle', id === lim);
      if (id === lim)
        html(
          'shift',
          V.table(
            ['HbA1c', obs, t('평균 대입', 'Recentered'), 'Δ ' + pp],
            ['7.0', '6.5'].map((k, i) => row('<' + k + '%', [i ? low[0] : high[0], data.center[which][k]])),
          ),
        );
      const rows = [];
      for (const unit of ['a1c', 'fpg'])
        for (const d of ['10', '25']) {
          const [x, y, a, b] = s.continuous[d][unit];
          const name = unit === 'a1c' ? 'HbA1c' : 'FPG';
          rows.push([
            name + ' · ' + d,
            num(y, 2),
            num(x, 2),
            signed(x - y),
            '[' + num(a, 2) + ', ' + num(b, 2) + ']',
          ]);
        }
      html(
        'continuous',
        `<h4>${t('대조군 대비 평균 변화', 'Mean changes vs control')}</h4>
      <small>${t('용량 mg · HbA1c %p · 공복혈당(FPG) mg/dL · CI는 관측값의 신뢰구간입니다.', 'Dose mg · HbA1c pp · FPG mg/dL · CI for the observed estimate.')}</small>
      ${V.table(['', t('관측', 'Obs.'), t('예측', 'Pred.'), 'Δ', '95% CI'], rows)}
      <small>${t('연속값 예측은 원래 개인별 모형으로 고정됩니다. 두 시험 모두 공복혈당 감소폭을 작게 예측했습니다.', 'Fixed original linked predictions. Fasting glucose reductions were underestimated at both doses in both trials.')}</small>`,
      );
    }
    function history(m) {
      const rows = [];
      for (const [id, q] of Object.entries(data.designs)) {
        if (q.pmid) continue;
        const z = q.original['7.0'];
        const c = z.observed.control,
          p = z.predicted.control[m];
        for (const d of ['10', '25']) {
          if (!q.n[d]) continue;
          const active = z.observed[d],
            forecast = z.predicted[d][m];
          const y = active - c,
            x = forecast - p;
          rows.push([id, d, num(y, 2), num(x, 2), signed(x - y)]);
        }
      }
      html(
        'history',
        `<h4>${t('기존 4개 시험 · 총 7개 비교', 'Earlier studies · 7 comparisons')}</h4><small>${t('약물군과 대조군의 도달률 차이 · %p', 'Active minus control rates · pp')}</small>
       ${V.table([t('시험', 'Trial'), 'mg', obs, model, 'Δ'], rows)}
       <p>${t('도달률 평가의 분모 합계는 1,770명입니다. 한 시험에 두 비교가 있어도 대조군은 한 번만 셉니다. 이 시험들의 연속값 결과는 이미 검토한 뒤였습니다.', 'Endpoint denominators total 1,770, counting each shared control once. Continuous outcomes in these trials had been reviewed earlier.')}</p>`,
      );
    }
    function subgroup() {
      const g = value('group'),
        { rows, range } = data.groups[g],
        pool = !!range;
      const labels = {
        age: [t('65세 미만', '<65 y'), t('65세 이상', '≥65 y')],
        sex: [t('남성', 'Male'), t('여성', 'Female')],
        bmi: ['BMI ≥25', 'BMI <25'],
      }[g] || ['<8%', '≥8%'];
      const head = [t('집단', 'Group'), obs, model, t('오차', 'Error')];
      if (pool) head.push('95% CI');
      const values = rows.map(([x, y, a, b], i) => [
        labels[i],
        num(y, 2),
        num(x, 3),
        signed(x - y, 3),
        ...(pool ? ['[' + num(a, 2) + ', ' + num(b, 2) + ']'] : []),
      ]);
      const dx = rows[1][0] - rows[0][0],
        dy = rows[1][1] - rows[0][1];
      values.push([
        t('둘째 − 첫째', '2nd − 1st'),
        signed(dy, 2),
        signed(dx, 3),
        signed(dx - dy, 3),
        ...(pool ? ['—'] : []),
      ]);
      const desc = pool
        ? t(
            '보충표 S3의 두 약물군 통합 결과와 대조했습니다. 집단별 용량 비중을 몰라 전체의 76 대 74를 썼습니다.',
            'Post hoc comparison with pooled active arms in Table S3. We used the overall 76 to 74 split because dose counts per subgroup are unknown.',
          )
        : t(
            '그림 1C와 D에 표기된 보정 차이를 사용했습니다. 연구 방법의 분류에 따라 초기값 8%를 상위 집단에 넣었습니다.',
            'Uses labeled contrasts in Figure 1C and D. The methods and caption assign 8% to the upper group.',
          );
      const detail = pool
        ? t(
            `군별 인원(약물군/대조군)은 ${rows[0][4]}/${rows[0][5]}명과 ${rows[1][4]}/${rows[1][5]}명입니다. 가능한 용량 배분을 모두 적용하면 두 집단의 약효 차이는 ${signed(range[0], 3)}~${signed(range[1], 3)}%p입니다. 이 범위에는 표본 오차가 빠져 있습니다.`,
            `Group sizes (active/control) were ${rows[0][4]}/${rows[0][5]} and ${rows[1][4]}/${rows[1][5]}. Possible dose allocations give a difference from ${signed(range[0], 3)} to ${signed(range[1], 3)} pp, excluding sampling error.`,
          )
        : '';
      html(
        'compare',
        `<div><small>${t('대조군 대비 HbA1c 변화 · %p · 원래 개인별 모형', 'HbA1c change vs control · pp · original linked model')}</small>${V.table(head, values)}</div>
       <div><p>${desc} ${detail}</p><small>${t('공개 자료를 본 뒤 살펴본 집단 간 차이입니다. 개인별 효과나 인과관계를 판정할 수 없습니다.', 'Exploratory comparisons after reviewing public results. Individual effects and causality remain unknown.')}</small></div>`,
      );
    }
    function render() {
      const id = value('study'),
        s = data.designs[id],
        korean = !!s.pmid;
      for (const key of ['limit', 'branch']) k(key).disabled = !korean;
      if (!korean) {
        k('branch').value = 'original';
        k('limit').value = '7.0';
      }
      const m = k('method').selectedIndex,
        level = value('limit'),
        branch = value('branch');
      const rates = s[branch][level];
      detail(id, s, rates, m, level);
      errors(s, level, m);
      show('shape', korean);
      show('continuous', korean);
      show('groups', id === lim);
      show('history', !korean);
      if (korean) shape(id, s, branch, m);
      else history(m);
      if (id === lim) subgroup();
    }
    for (const name of ['study', 'limit', 'branch', 'method', 'arm', 'group']) on(k(name), 'change', render);
    return render;
  }
  S.TrialResponderUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
