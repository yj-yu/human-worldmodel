/* Browser views of the command readout and of the person-and-ratio holds.
 * These tables do not share a data source with simulated trajectories. */
(function (S) {
  'use strict';
  const V = S.RhythmView,
    R = S.Rhythm,
    { study, model } = S.RhythmData;
  const f = (v, d = 2) => Number(v).toFixed(d),
    pct = (v) => f(v * 100, 1) + '%',
    delta = (v, d = 2) => (v > 0 ? '+' : '') + f(v, d);
  const line = (row, tag = 'td') => `<tr>${row.map((v) => `<${tag}>${v}</${tag}>`).join('')}</tr>`;
  const table = (heads, rows) =>
    `<div class="rh-table" tabindex="0"><table><thead>${line(heads, 'th')}</thead><tbody>${rows.map((row) => line(row)).join('')}</tbody></table></div>`;
  const keys = ['b', 'q', 'v', 'o', 'h'];
  function estimates(t, columns) {
    const labels = V.names(t),
      units = V.units(t);
    return table(
      [t('지표', 'Signal'), ...Object.keys(columns)],
      keys.map((k) => [
        labels[k] + ` <small>${units[k]}</small>`,
        ...Object.values(columns).map((x) => f(x[k], V.digits(k) + 1)),
      ]),
    );
  }
  function baseline(t, walk, s) {
    const c = s.c;
    return (
      `<p>${c.steps} ${t('걸음에 한 호흡', 'steps per breath')} · ${t('목표', 'Cue')} ${f(60 * c.hz, 1)} ${V.units(t).b}</p>` +
      estimates(t, {
        [t('자유 보행', 'Free')]: walk.free,
        [t('지시 가림', 'No command')]: R.forecast(walk.free, walk.cadence, c.steps, 'context'),
        [t('지시 반영', 'Command')]: c.mean,
      }) +
      `<p>${t('현재 지시를 유지했을 때의 120–240초 평균 추정입니다. 분당 환기량을 추정 호흡수로 나누면 한 호흡당 유효량입니다.', 'Averages for seconds 120–240 if this instruction is maintained. Ventilation divided by estimated breath rate gives effective volume per breath.')}</p>
       <p>${t('애니메이션에서는 목표 리듬에 맞춘 한 주기에', 'For animation, dividing by cue rate gives')} <b>${Math.round(c.depth)} mL</b>${t('를 배정합니다. 리듬을 바꾸면 3초 시정수로 이 표시 폭을 바꿉니다.', ' per displayed cycle. Depth changes with a 3 s time constant after a switch.')}</p>`
    );
  }
  function feedback(t, walk, s, method, input) {
    const { steps, mean } = s.c;
    const recent = { ...input, v: input.q / input.b };
    const before = t('지시 반영', 'Command');
    if (method === 'transfer') {
      if (steps < 5)
        return t(
          '이전 실험에서 옮기는 비교는 5–8걸음에서 지원합니다.',
          'The earlier four-step transfer is available at 5–8 steps.',
        );
      return (
        estimates(t, {
          [before]: mean,
          [t('4걸음 관측', 'Four steps')]: recent,
          [t('다른 지시로 전이', 'Transfer')]: R.transfer(input, steps),
        }) +
        `<p>${t('새 지시의 환기량을 더 잘 추정한다는 근거는 불확실합니다. 순서와 적응이 함께 달라졌습니다.', 'Improvement in ventilation remains uncertain. Order and adaptation changed together.')}</p>`
      );
    }
    return (
      estimates(t, {
        [before]: mean,
        [t('앞선 값 유지', 'Hold early')]: recent,
        [t('회귀식 갱신', 'Update')]: R.forecast(walk.free, walk.cadence, steps, 'update', input),
      }) +
      `<p>${t('연구에서는 직전 값을 유지했을 때 다섯 지표 모두 평균 절대 오차가 더 작았습니다.', 'In the study, holding the earlier measurement had lower mean absolute error on all five signals.')}</p>`
    );
  }
  function capture(t, k) {
    const labels = V.names(t),
      u = V.units(t),
      v = study.outcomes[k],
      mae = v.mae,
      d = V.digits(k) + 1;
    const rows = study.conditions;
    const peak = Math.max(...rows.flatMap((r) => r[k]));
    return `<div class="rh-line"><h3>${labels[k]} · ${u[k]}</h3><small>${v.n} ${t('명', 'people')} · ${v.n * 6} ${t('회', 'walks')}</small></div>
   <div class="rh-key"><span>${t('집단 관측 평균', 'Measured means')}</span><em>${t('사람과 지시를 뺀 예측', 'Held-out predictions')}</em></div>
   ${rows.map((r) => `<div class="rh-bars"><strong>${r.steps} ${t('걸음', 'steps')}</strong>${r[k].map((x) => `<div><i style="width:${(100 * x) / peak}%"></i><b>${f(x, d)}</b></div>`).join('')}</div>`).join('')}
   <p>${t('막대는 120–240초의 조건별 평균입니다. 각 사람의 관측과 예측을 짝지어 계산한 평균 절대 오차는 아래와 같습니다.', 'Bars are group averages over seconds 120–240. Mean absolute errors below use paired predictions for each person.')}</p>
   ${table(
     [t('비교', 'Prediction'), 'MAE · ' + u[k]],
     [
       [t('자유 보행 유지', 'Keep free baseline'), f(mae.free, 3)],
       [t('목표 호흡수와 고정된 깊이', 'Cue rate, fixed depth'), f(mae.target, 3)],
       [t('지시 가림', 'No command'), f(mae.context, 3)],
       [t('지시 반영', 'Command'), f(mae.command, 3)],
       [t('같은 조건에서 앞선 값 유지', 'Hold earlier reading'), f(mae.hold, 3)],
       [t('앞선 값으로 갱신', 'Update from earlier reading'), f(mae.update, 3)],
     ],
   )}
   <p>${t('지시 반영 − 지시 가림', 'Command − no command')} <b>${delta(v.change.change, 3)} [${v.change.ci.map((x) => delta(x, 3)).join(', ')}] ${u[k]}</b> · ${t('사람 단위 95% 구간', '95% interval over people')}</p>
   <p>${t('앞선 값은 같은 보행의 60–120초 평균입니다. 나머지 네 방법은 해당 보행의 측정을 보지 못합니다.', 'The last two rows have a measurement at 60–120 s of this walk. The other methods have no such input.')}</p>
   <h3>${t('5걸음에서 8걸음으로 바뀌면', 'Eight steps compared with five')}</h3>
   <p>${t('두 지시를 함께 제외한 별도 시험에서 추정한 집단 평균 차이입니다. 전이는 앞선 4걸음 실험의 측정값을 사용했습니다.', 'These mean differences come from a separate test excluding both commands. Transfer uses a measurement from a previous four-step trial.')}</p>
   ${table([t('측정', 'Observed'), t('지시 반영', 'Command'), t('전이', 'Transfer')], [v.contrast.map((x) => delta(x, d) + ' ' + u[k])])}`;
  }
  function evidence(t) {
    const row = study.timing.find((r) => r.seconds === 2);
    return `<div class="rh-text">
     <div class="rh-line"><h3>${t('호흡수와 환기량은 다르게 변했습니다', 'Rate and ventilation changed differently')}</h3>${V.b('download', t('학습 계수', 'Weights'), 'cloud')}</div>
     <p>${t('14명이 각자 편한 속도로 걷고, 이어서 여섯 가지 신호에 맞춰 걸었습니다. 평가할 사람과 해당 걸음 수의 모든 보행을 학습에서 뺐습니다. 여기서는 평가 결과를, 3D에서는 14명 전체로 다시 맞춘 공통 계수를 씁니다.', 'Fourteen people walked freely and then followed six walking cues. We withheld both a person and one entire cue for each test. These results use the withheld cases. The simulator uses a separate fit on all 14 people.')}</p>
     <p class="rh-warning">${t('12명은 같은 순서로 실험했습니다. 신호와 피로·연습의 영향을 나눌 수 없습니다. 보행 도중 리듬을 바꾸는 동작과 3D 폐의 유량은 검증되지 않았습니다.', 'Twelve followed the same order. Practice and fatigue may explain some differences. Mid-walk switches and the animated lung flow are untested.')}</p>
     <div class="rh-tabs">${['q', 'b', 'v', 'o', 'h'].map((k) => V.b('metric-' + k, V.names(t)[k])).join('')}</div>
     <div id="rh-results"></div>
     <h3>${t('가슴이 올라갈까, 내려갈까', 'Will the chest rise or fall?')}</h3>
     <p>${t('각 예측 시점에 신호의 위상과 직전 3초의 걸음 속도를 알았다고 가정합니다. 다가올 시점의 마지막 0.5초 동안 가슴 벨트의 변화 방향을 맞힌 비율입니다.', 'We used the current cue phase and step rate over the previous three seconds. Direction is the sign of the change in the chest belt over the last half-second of each forecast.')}</p>
     ${table(
       [
         t('시차', 'Lead'),
         t('신호만', 'Cue only'),
         t('최근 벨트 포함', 'Recent belt'),
         t('이전 보정', 'Calibration'),
       ],
       study.timing.map((r) => [
         r.seconds + ' s',
         ...['equilibrium', 'recent', 'earlier'].map((k) => pct(r.direction[k])),
       ]),
     )}
     <p>${t('2초 뒤의 신호만 쓴 결과', 'Cue-only at 2 s')} <b>${pct(row.direction.equilibrium)} [${row.gain.ci.map((v) => pct(0.5 + v)).join(', ')}]</b> · ${row.n.toLocaleString('en-US')} ${t('개 시점 · 14명', 'forecasts · 14 people')}</p>
     <p>${t('벨트에는 걷기 자체의 움직임도 담깁니다. 벨트 크기로 공기량을 추정하지 않았습니다. 보행 자료와 호흡 기기 사이의 시계 차이가 커 분당 환기량은 별도 평균으로 학습했습니다.', 'The belt captures some gait motion. Its amplitude supplies no air volume. Clock offsets between devices required a separate analysis of average ventilation.')}</p>
     ${S.RhythmRecord.study(t)}
     <p>${model.credit}</p>
     <p>BodyParts3D © The Database Center for Life Science · CC BY 4.0 · ${t('참조 형상에 보행과 팽창 변형 적용', 'Adapted reference shapes with gait and deformation')} · docs/57-rhythm.md</p>
    </div>`;
  }
  S.RhythmEvidence = Object.freeze({ baseline, feedback, capture, evidence });
})(globalThis.HWMStudio);
