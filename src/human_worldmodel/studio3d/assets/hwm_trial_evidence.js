/* The measured comparisons remain immutable when a participant is edited. */
(function (S) {
  'use strict';
  const { num, signed } = S.TrialCharts;
  const { trials, checks: C } = S.TrialData;
  const { row, table, link } = S.ExposureView;
  function repeats({ node, t }, pp) {
    const { contrasts, stats, draws } = S.TrialData.dispersion;
    const key = node('repeat-pair').value;
    const i = { zero: 0, base: 1, wide: 2 }[node('repeat-sd').value];
    const data = contrasts[key],
      summary = stats[i];
    const active = key === '25-10';
    const left = active ? -0.5 : -1.25;
    const ticks = active ? [-0.5, -0.25, 0, 0.25, 0.5] : [-1.25, -1, -0.75, -0.5, -0.25, 0];
    const pos = (x) => (100 * (x - left)) / (ticks.at(-1) - left);
    const axis = `<div class="vp-forest-axes">${ticks.map((x) => `<span style="left:${pos(x)}%">${num(x, x ? 2 : 0)}</span>`).join('')}</div>`;
    const plot = (v) => {
      const r = v.repeat[i];
      return `<div class="vp-forest-row"><div>${link(v.study, v.study)}<small>n = ${v.n.join(' / ')}</small></div>
      <div class="vp-forest-scale" aria-hidden="true"><i style="left:${pos(r.low)}%;width:${pos(r.high) - pos(r.low)}%"></i><em style="left:${pos(v.paired)}%"></em><b class="${r.outside ? 'vp-miss' : ''}" style="left:${pos(v.actual)}%"></b></div>
      <div>${num(v.paired, 3)}<small>[${num(r.low, 2)}, ${num(r.high, 2)}]</small></div>
      <strong class="${r.outside ? 'vp-warm' : ''}">${num(v.actual, 2)}${r.outside ? ' *' : ''}</strong></div>`;
    };
    const outside = data.filter((v) => v.repeat[i].outside).length;
    node('repeat-plot').style.setProperty('--spacing', active ? '25%' : '20%');
    node('repeat-plot').innerHTML =
      `<div class="vp-forest-row vp-head"><span>${t('시험 · 인원', 'Study · n')}</span>${axis}<span>${t('모형 [중앙 95%]', 'Model [95% span]')}</span><span>${t('실측', 'Study')}</span></div>
      ${data.map(plot).join('')}
      <small>Δ HbA1c · ${pp}　<span class="vp-key-model">◆</span> ${t('모형 평균', 'Model mean')}　<span class="vp-key-observed">●</span> ${t('실측', 'Observed')}　<span class="vp-warm">*</span> ${t('범위 밖', 'Outside')} ${outside} / ${data.length}</small>`;
    const pair = (v) => v.map((x) => num(x, 3)).join(' / ') + ' ' + pp;
    const flip = contrasts['25-10'].find((x) => x.study === 'NCT01734785');
    const example = flip.repeat[i];
    const threshold = signed(flip.actual, 2) + ' ' + pp;
    const count = (n) => n.toLocaleString(t('ko-KR', 'en-US'));
    const note = active
      ? t(
          `NCT01734785에서는 25 mg군의 평균 감소폭이 10 mg군보다 작았습니다. ${count(draws)}회 중 ${count(example.positive)}회는 순서가 뒤집혔고, ${count(example.tail)}회는 차이가 실측값 ${threshold} 이상이었습니다.`,
          `In NCT01734785, mean lowering was smaller with 25 than 10 mg. Of ${count(draws)} repeats, ${count(example.positive)} reversed the order and ${count(example.tail)} reached or exceeded the observed ${threshold}.`,
        )
      : t(
          `두 용량을 합쳐 위약과 비교한 17개 결과 중 ${summary.outside}개가 범위 밖입니다. 같은 시험의 두 비교는 위약군을 공유합니다.`,
          `Across both amounts, ${summary.outside} of 17 placebo comparisons fall outside the ranges. Comparisons within a trial share a placebo arm.`,
        );
    node('repeat-note').innerHTML = `<b>${note}</b>
      <p>${t('두 용량이 있는 7개 시험에서 오차의 크기를 비교했습니다. 왼쪽은 실제 평균제곱근오차, 오른쪽은 모형이 맞고 모집·배정만 바뀐다고 가정한 값입니다.', 'Root mean squared errors across seven trials with both amounts. Left shows observed errors. Right assumes the model is correct and only enrollment and allocation vary.')}</p>
      ${row(t('두 오차의 평균', 'Average of the two errors'), pair(summary.common))}
      ${row(t('두 오차의 차이', 'Difference of the errors'), pair(summary.between))}
      <small>${t('각 용량의 위약 대비 오차를 먼저 구한 뒤 평균과 차이를 각각 계산했습니다. 위약 오차는 두 값을 빼면 상쇄됩니다.', 'First compute an error against placebo at each amount. Subtraction cancels the shared placebo error.')}</small>`;
  }
  function subgroups(
    { node, t, on, toggle, mark, within, resampling, paths, calibration, korea, signal },
    pp,
  ) {
    const audit = S.TrialPathsUI.create({ node, t, on, signal });
    const visits = S.TrialCalibrationUI.create({ node, t, on });
    const responses = S.TrialResponderUI.create({ node, t, on });
    const { rows, scores, sensitivity } = S.TrialData.within;
    const names = {
      age: { '20-49': '20–49', '50-64': '50–64', '65-74': '65–74' },
      a1c: { 'below8.5': '<8.5%', '8.5+': '≥8.5%' },
      female: { male: t('남성', 'Male'), female: t('여성', 'Female') },
      bmi: { below25: '<25', '25-30': '25–<30', '30-35': '30–<35' },
      egfr: { '90+': '≥90', '60-90': '60–<90', '45-60': '45–<60' },
    };
    const hints = {
      age: t(
        '두 용량 모두 50~64세에서 모형이 감소폭을 작게 예측했습니다. 50세 미만은 대조군이 19명입니다.',
        'The model understates the reduction at ages 50–64 at both amounts. The youngest stratum has 19 controls.',
      ),
      female: t(
        '여성−남성 차이의 방향이 기존 예측과 반대입니다. 이 시험만으로 성별 차이를 확정하기 어렵습니다.',
        'The female minus male contrast reverses direction relative to the original model. This study alone cannot establish a sex difference.',
      ),
      egfr: t(
        'eGFR이 높을 때 반응이 큰 방향은 맞지만 모형이 그 차이를 작게 예측했습니다. 45~60 미만 구간의 시험군은 각각 5명과 9명입니다.',
        'Larger observed changes at higher filtration agree in direction with the original model. It underestimates the difference. The lowest stratum has 5 and 9 treated participants.',
      ),
      bmi: t(
        '25 미만과 25~30 미만에서 관찰된 차이를 모형이 거의 잡지 못합니다. 그림에 없는 35 이상은 제외했습니다.',
        'The model misses the contrast between the first two BMI levels. The source figure omitted BMI ≥35.',
      ),
      a1c: t(
        '초기 HbA1c와 공복혈당의 상관만으로는 실제 두 집단의 차이를 설명하기 어렵습니다.',
        'The correlation between initial HbA1c and fasting glucose is insufficient to reproduce the contrast.',
      ),
    };
    const px = (v) => (v + 2) * 40;
    function draw() {
      const key = node('stratum').value,
        model = node('spec').value;
      const data = rows.filter((r) => r.split === key);
      const a = scores[model],
        b = scores.constant;
      const plot = (r) => {
        const [lo, hi] = r.ci,
          x = r[model],
          ok = x >= lo && x <= hi;
        return `<div class="vp-forest-row"><div><b>${names[key][r.level]}</b><small>${r.mg} mg · ${r.active}/${r.control}</small></div>
         <div class="vp-forest-scale" aria-hidden="true"><i style="left:${px(lo)}%;width:${px(hi) - px(lo)}%"></i><b style="left:${px(r.observed)}%"></b><em style="left:${px(x)}%"></em></div>
         <div>${num(r.observed, 2)}<small>[${num(lo, 2)}, ${num(hi, 2)}]</small></div>
         <strong class="${ok ? '' : 'vp-warm'}">${num(x, 2)}</strong></div>`;
      };
      const axis = `<div class="vp-forest-axes">${[-2, -1, 0, 0.5].map((x) => `<span style="left:${px(x)}%">${num(x, x === 0.5 ? 1 : 0)}</span>`).join('')}</div>`;
      node('within-plot').innerHTML =
        `<div class="vp-forest-row vp-head"><span>${t('인원 · 시험/대조', 'n · active/control')}</span>${axis}<span>${t('실측 [95% CI]', 'Observed [95% CI]')}</span><span>${t('모형', 'Model')}</span></div>${data.map(plot).join('')}
       <small><span class="vp-key-observed">●</span> ${t('실측과 95% 신뢰구간', 'Estimate and 95% CI')}　<span class="vp-key-model">◆</span> ${t('모형', 'Model')} · Δ HbA1c ${pp} · ${t('상호작용', 'Interaction')} P = ${data[0].p.toFixed(4)}</small>`;
      const pair = (x, y) => num(x, 3) + ' / ' + num(y, 3) + ' ' + pp;
      node('within-note').innerHTML = `<b>${hints[key]}</b>
       <small>${t('같은 용량에서 두 하위집단의 위약 대비 효과를 뺀 뒤, 그 차이의 평균 절대오차를 구했습니다. 왼쪽은 선택한 모형, 오른쪽은 집단별 효과가 같다고 둔 기준입니다.', 'Mean absolute error of differences between subgroups at the same amount. The selected model is on the left. Assuming the same effect in every subgroup is on the right.')}</small>
       ${row(t('선택한 분류', 'Selected split'), pair(a.by_split[key].gradient, b.by_split[key].gradient))}
       ${row(t('다섯 분류 평균', 'All five splits'), pair(a.gradient, b.gradient))}
       ${row(t('양쪽 각 20명 이상', 'Both arms ≥20'), pair(sensitivity[model], sensitivity.constant))}
       <small>${t('연령·혈당·신장 기능은 기존 모형의 오차가 작았고, 성별과 BMI는 집단별 효과를 같게 둔 기준이 더 나았습니다.', 'The original model had smaller errors for age, initial HbA1c and filtration. Equal effects worked better for sex and BMI.')}</small>`;
    }
    function show(name) {
      mark('check', name);
      node('korea').hidden = name !== 'korea';
      if (name === 'korea') responses();
      node('calibration').hidden = name !== 'calibration';
      if (name === 'calibration') visits();
      node('paths').hidden = name !== 'paths';
      if (name === 'paths') audit();
      node('within').hidden = name !== 'within';
      node('overall').hidden = name !== 'overall';
      node('repeat').hidden = name !== 'repeat';
      if (name === 'repeat') repeats({ node, t }, pp);
      if (name === 'within') draw();
    }
    toggle('check', show);
    on(node('stratum'), 'change', draw);
    on(node('spec'), 'change', draw);
    for (const k of ['repeat-sd', 'repeat-pair']) on(node(k), 'change', () => repeats({ node, t }, pp));
    show(
      korea
        ? 'korea'
        : calibration
          ? 'calibration'
          : paths
            ? 'paths'
            : resampling
              ? 'repeat'
              : within
                ? 'within'
                : 'overall',
    );
    return show;
  }
  function create(api) {
    const { node, t, on } = api;
    const pp = t('%p', 'pp'),
      week = t('주', 'w');
    const check = subgroups(api, pp);
    const paper = C.scores.matched;
    const name = (i) => i.study + ' · ' + i.weeks + week + ' · ' + (i.step ? '10→25' : i.mg) + ' mg';
    const visible = trials
      .map((item, i) => ({ ...item, i, err: item.predicted - item.observed }))
      .sort((a, b) => +a.step - +b.step || Math.abs(b.err) - Math.abs(a.err));
    const tone = (v) => (v < 0 ? 'vp-cold' : 'vp-warm');
    const stat = (title, score, unit) =>
      `<div><span>${title}</span><strong>${num(score, 3)}</strong><small>${unit}</small></div>`;
    node('scores').innerHTML = `<div class="vp-readings">
   ${stat(t('모집 조건 반영', 'Matched MAE'), paper.mae, pp)}
   ${stat(t('고정 기준', 'Fixed MAE'), C.scores.figure.mae, pp)}
   ${stat(t('모집 조건 미반영', 'Unselected MAE'), C.scores.survey.mae, pp)}
   </div>
   <p>${t('시험별로 동일한 비중을 둔 평균 절대오차입니다. 고정 기준과의 차이를 시험 단위로 재표집한 95% 범위는', 'Mean absolute errors weight each study equally. The descriptive 95% study bootstrap range vs the fixed comparator is')} ${signed(C.range[0], 3)} ~ ${signed(C.range[1], 3)} ${pp}. ${t('0을 포함해 개선을 확정하기 어렵습니다.', 'It includes zero. The improvement is uncertain.')}</p>`;
    const head = `<div class="vp-study-row vp-head"><span>${t('시험 · 주 · mg', 'Study · week · mg')}</span><span>${t('실측', 'Observed')}</span><span>${t('예측', 'Model')}</span><span>${t('오차', 'Error')}</span></div>`;
    node('rows').innerHTML =
      head +
      visible
        .map(
          (
            v,
          ) => `${v.step ? '<h4>' + t('별도 검토 · 4주에 증량', 'Separate · stepped at week 4') + '</h4>' : ''}
    <button class="vp-study-row" type="button" data-vp-case="${v.i}"><span>${name(v)}</span><b>${num(v.observed, 2)}</b><b>${num(v.predicted, 2)}</b>
     <b class="${tone(v.err)}" style="--error:${Math.min(100, 200 * Math.abs(v.err))}%">${signed(v.err, 3)}</b></button>`,
        )
        .join('');
    function detail(index) {
      const v = trials[index],
        error = v.predicted - v.observed;
      for (const el of node('rows').querySelectorAll('[data-vp-case]'))
        el.setAttribute('aria-pressed', String(+el.dataset.vpCase === index));
      const expl = {
        NCT02453555: t(
          `리나글립틴 병용 시험입니다. 논문의 기초값 다섯 개를 더 반영해도 사후 오차는 ${num(C.largest, 3)}%p입니다.`,
          `Linagliptin background. Adding five published baseline means post hoc left ${num(C.largest, 3)} pp error.`,
        ),
        NCT04233801: t(
          `인슐린 병용 시험의 10 mg군은 식후 2시간 차이가 ${num(C.postMeal, 2)} mg/dL였습니다. 공복 수치만으로 하루 변화를 설명하기 어렵습니다.`,
          `The 10 mg arm had a two-hour post-meal contrast of ${num(C.postMeal, 2)} mg/dL. Fasting glucose cannot describe the whole day.`,
        ),
        NCT01734785: t(
          '25 mg군에서 관측된 감소폭이 10 mg군보다 작았습니다. 같은 사람의 반응이 단조롭게 변하는 이 모형으로는 순서가 뒤집히지 않습니다.',
          'The 25 mg group had a smaller observed reduction than the 10 mg group. Paired simulated responses cannot reverse this ordering.',
        ),
        NCT02182830: t(
          '흑인 성인을 모집한 시험에서 첫 4주 뒤 용량이 바뀌었습니다. 고정 용량 평균에서는 제외했습니다. 이 시험으로 집단 간 약효 차이는 검증할 수 없습니다.',
          'The study recruited Black adults and changed the amount after four weeks. We exclude it from the fixed-dose scores. It cannot establish a between-group effect.',
        ),
      };
      node('explain').innerHTML =
        `<div class="vp-note"><div class="xp-row"><b>${name(v)}</b>${link(v.study, t('등록 자료', 'Registry'))}</div>
    ${row(t('대조군 변화', 'Control change') + ' · n=' + v.n[0], signed(v.changes[0]) + ' ' + pp)}
    ${row(t('시험군 변화', 'Active change') + ' · n=' + v.n[1], signed(v.changes[1]) + ' ' + pp)}
    ${row(t('관측 차이', 'Observed contrast'), signed(v.observed) + ' ' + pp)}
    ${row(t('예측 − 관측', 'Model − observed'), signed(error, 3) + ' ' + pp, tone(error))}
    <small>${v.mean ? t('등록 평균', 'Registered means') : t('최소제곱 평균', 'Least squares means')} · ${error > 0 ? t('감소폭을 작게 예측', 'Underestimated reduction') : t('감소폭을 크게 예측', 'Overestimated reduction')}</small>
    ${v.fpg ? row(t('공복혈당 · 실측 / 예측', 'FPG · observed / model'), v.fpg.map((x) => signed(x, 1)).join(' / ') + ' mg/dL') : ''}
    ${expl[v.study] ? '<p>' + expl[v.study] + '</p>' : ''}</div>`;
    }
    on(node('rows'), 'click', (e) => {
      const el = e.target.closest('[data-vp-case]');
      if (!el) return;
      detail(+el.dataset.vpCase);
      node('explain').scrollIntoView({ block: 'nearest' });
    });
    detail(visible[0].i);
    const b = C.survey;
    node('survey').innerHTML = `<h4>${t('오차를 보정하면', 'Calibration transfer')}</h4>
   <p>${t('앞 5건의 편향을 보정하니 나머지 5건의 평균 절대오차가', 'Offset from the first five applied to the next five, MAE')} ${num(C.calibration[0], 3)} → ${num(C.calibration[1], 3)} ${pp}. ${t('보정은 적용하지 않았습니다.', 'Offset disabled.')}</p>
   <h4>${t('조사 집단 재현성', 'Survey transfer')} · 2021–23</h4>
   <p>${t(`후속 미국 조사 ${b.count}명 중 ${b.fasting}명에서 공복혈당을 평가했습니다. 상관 오차가 작을수록 변수 간 관계를 가깝게 재현합니다.`, `Later US survey, ${b.count} adults including ${b.fasting} for fasting glucose. Smaller correlation errors indicate closer agreement.`)}</p>
   ${table(
     [t('생성', 'Sampling'), t('상관 오차', 'Correlation MAE'), t('집단 평균 오차', 'Mean error (SD)')],
     ['joint', 'pooled', 'independent'].map((k, i) => [
       [t('공동', 'Joint'), t('연령·성별', 'Age & sex'), t('독립', 'Independent')][i],
       num(b.errors[k].correlation, 3),
       num(b.errors[k].all, 3),
     ]),
   )}
   <small>${t('HbA1c와 공복혈당의 상관은 실제', 'HbA1c–FPG correlation, observed')} ${num(b.association[0], 3)}, ${t('생성', 'synthetic')} ${num(b.association[1], 3)}. ${t('20~44세와 아시아계 성인은 실제 표본이 30명 미만이라 해당 집단 비교를 생략했습니다. 개인별 효과나 집단 간 약효 차이는 검증되지 않았습니다.', 'The 20–44 and NH Asian strata had fewer than 30 observations and were omitted from subgroup checks. Individual and between-group effects are unvalidated.')}</small>`;
    return check;
  }
  S.TrialEvidence = Object.freeze({ create });
})(globalThis.HWMStudio);
