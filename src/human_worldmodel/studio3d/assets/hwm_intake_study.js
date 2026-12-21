/* Matched cohort errors, independent of the private working scenario. */
(function (S) {
  'use strict';
  const data = S.IntakeData;
  const num = (x) => x.toFixed(3);
  const sign = (x) => (x > 0 ? '+' : '') + num(x);
  function interval(arr) {
    return ' [' + arr.map(sign).join(', ') + ']';
  }
  function markup(t) {
    const sites = Object.values(data.studies);
    const row = (label, extract, key = false) =>
      `<div class="ic-line${key ? ' ic-key' : ''}"><span>${label}</span>${sites.map((s) => `<b>${extract(s)}</b>`).join('')}</div>`;
    const name = () =>
      row(t('사람 · 구간', 'People · starts'), (s) => s.sequence.people + ' · ' + s.sequence.starts);
    const err = (label, key, b = false) => row(label, (s) => num(s.sequence.mae[key]), b);
    const after = (label, key, b = false) => row(label, (s) => num(s.mae[key]), b);
    const paired = (label, key, active = false) =>
      row(label, (s) => sign(s[key].average) + `<small>${interval(s[key].interval)}</small>`, active);
    const head = (label) => `<div class="ic-line ic-head"><span>${label}</span><b>Brno</b><b>Duke</b></div>`;
    const subtitle = t('평균 절대 오차 · mg/dL', 'Mean absolute error · mg/dL');
    const d = data.duration;
    return `<section class="ic-evidence">
 <div class="ic-intro"><div><span class="ic-sub">CGM &nbsp; / &nbsp; ${t('조건부 재생', 'Conditional replay')}</span><h3>${t('두 번째 섭취를 알게 되면 더 잘 맞힐까?', 'Does the second entry help when it arrives?')}</h3></div>
 <p>${t('브르노 56명의 단일 식사 831건에서 계수 21개를 학습했습니다. 여러 번 먹은 기록은 따로 시험했습니다. 브르노는 해당 인원의 모든 방문을 빼고 재학습했고 듀크에는 고정한 브르노 모델을 적용했습니다.', 'We learned 21 coefficients on 831 single starts from 56 people in Brno. Multi-start sequences were held out. We excluded every visit by the test person in Brno and used the frozen full Brno model at Duke.')}</p></div>
 <div class="ic-study-cols"><article>
 <h4>01 &nbsp; ${t('처음부터 향후 두 시간 일지를 안다면', 'Given the diary two hours ahead')}</h4>
 ${head(subtitle)}${name()}
 ${err(t('기록된 시작 시각', 'Logged starts'), 'timed', true)}
 ${err(t('첫 15분에 모두', 'Merged into first 15 min'), 'merged')}
 ${err(t('첫 섭취만', 'First intake only'), 'first')}
 ${err(t('마지막 센서값 유지', 'Hold last CGM'), 'persistence')}
 ${row(t('기록 시각 − 합산', 'Logged − merged'), (s) => sign(s.sequence.mae.timed - s.sequence.mae.merged) + `<small>${interval(s.ci)}</small>`)}
 <p>${t('한 번에 합친 경우보다 오차가 작았습니다. 차이는 주로 두 번째 식사가 시작되기도 전에 생겼습니다.', 'Errors fell relative to merging. Most of this difference appeared before the second start.')}</p>
 <h4>${t('두 시간 오차 차이의 구성', 'Terms in the two-hour difference')}</h4>
 ${row(t('두 번째 시작 전 · 첫 섭취 − 합산', 'Before second · first − merged'), (s) => sign(s.phase[0]), true)}
 ${row(t('시작 후 · 첫 섭취 − 합산', 'After · first − merged'), (s) => sign(s.phase[1]))}
 ${row(t('시작 후 · 일지 전체 − 첫 섭취', 'After · logged − first'), (s) => sign(s.phase[2]))}
 <p>${t('세 항 모두 두 시간 전체의 가중치를 씁니다. 반올림 전 합은 위 차이와 같습니다.', 'All terms retain the full two-hour weights. Before rounding they sum to the difference above.')}</p>
 </article><article>
 <h4>02 &nbsp; ${t('두 번째 시작부터 여섯 구간을 다시 예측하면', 'Six bins from the second entry')}</h4>
 ${head(subtitle)}${row(t('사람 · 구간', 'People · starts'), (s) => s.after.people + ' · ' + s.after.starts)}
 ${after(t('첫 섭취만', 'First intake only'), 'first')}
 ${after(t('두 번째 섭취도 입력', 'Add second intake'), 'logged')}
 ${after(t('최신 센서로만 보정', 'Add recent CGM only'), 'revised_first')}
 ${after(t('섭취와 센서 모두 갱신', 'Both updates'), 'revised_logged', true)}
 ${after(t('마지막 센서값 유지', 'Hold last CGM'), 'persist')}
 ${paired(t('보정 후 두 번째 섭취 추가', 'Add second after correction'), 'effect', true)}
 ${row(t('평균 절대 예측 변화', 'Mean absolute forecast shift'), (s) => num(s.shift))}
 ${paired(t('두 섭취에 최신 센서 추가', 'Add CGM to both intakes'), 'correct')}
 <p>${t('두 번째 섭취를 더하면 예측이 약 3 mg/dL 움직였습니다. 오차가 줄었는지는 두 곳 모두 불확실합니다. 듀크에서는 마지막 값을 유지한 평균 오차가 더 작았습니다.', 'Adding the second intake moved predictions by about 3 mg/dL. Both sites remain inconclusive on error reduction. At Duke holding the latest value gave a lower mean error.')}</p>
 </article></div>
 <p>${t('음수는 오차 감소입니다. 대괄호는 사람 단위로 5,000회 다시 뽑아 재학습한 95% 구간입니다. 개인 예측의 오차 범위는 별도로 검증해야 합니다.', 'Negative means lower error. Brackets show 95% intervals from 5,000 participant bootstrap refits. Individual prediction intervals need separate validation.')}</p>
 <details open><summary>${t('섭취 시간의 한계와 출처', 'Intake duration and sources')}</summary>
 <p>${t('브르노에는 끝 시각이 없어 두 연구 모두 한 항목을 15분으로 놓았습니다. 듀크에서 이전 2시간 동안 다른 음식이 없던 ' + d.people + '명의 단일 섭취 ' + d.starts + '건은 기록된 길이를 쓰면 오차가 ' + num(d.mae.reported) + ', 15분으로 두면 ' + num(d.mae.timed) + ' mg/dL였습니다. 먹는 속도나 나눠 먹기의 인과효과를 판단할 수 없습니다.', 'Brno has no end times. Both studies assume 15 minutes per entry. For ' + d.starts + ' Duke single starts in ' + d.people + ' people with a quiet prior two hours, reported durations yielded MAE ' + num(d.mae.reported) + ' versus ' + num(d.mae.timed) + ' mg/dL with 15 minutes. Effects of eating speed or splitting cannot be inferred.')}</p>
 <p>${t('같은 두 자료를 다시 쓴 탐색 연구입니다. 실제 기록이 도착한 시각은 알 수 없고, 세 번째 섭취가 없는 구간을 고를 때는 이후 일지도 참조했습니다.', 'These exploratory replays reuse both datasets. Entry availability times are unknown. Selection against a third intake uses future diary information.')}</p>
 <p>Šaclová et al. · BUT CGM 1.0.0 · doi:10.13026/hv8f-3w60 · CC BY 4.0 <br>
 Cho et al. · BIG IDEAs Lab 1.1.3 · doi:10.13026/aw6y-fc44 · ODC-By 1.0<br>
 tools/evidence/INTAKE.md · tools/evidence/INTAKE_UPDATE.md</p>
 </details></section>`;
  }
  S.IntakeStudy = Object.freeze({ markup });
})(globalThis.HWMStudio);
