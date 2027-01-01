/* The measured comparisons remain immutable when a participant is edited. */
(function (S) {
  'use strict';
  const { num, signed } = S.TrialCharts;
  const { trials, checks: C } = S.TrialData;
  const { row, table, link } = S.ExposureView;
  function create({ node, t, on }) {
    const pp = t('%p', 'pp'),
      week = t('주', 'w');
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
  }
  S.TrialEvidence = Object.freeze({ create });
})(globalThis.HWMStudio);
