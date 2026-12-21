/* Aggregate scores from the frozen protocol. A user's history never
 * enters this panel and private examples never appear on the site. */
(function (S) {
  'use strict';
  const V = S.WristView;
  function markup(t) {
    return `<div class="wfc-score-controls">
   <label>${t('측정 환경과 목표', 'Cohort and outcome')}${V.pack(
     'cohort',
     ['exam', 'duke', 'joint', 'meal'],
     [
       t('다른 연구 · 시험 중 맥박', 'External study · Exam pulse'),
       t('개발 연구 · 맥박', 'Development · Pulse'),
       t('개발 연구 · 혈당', 'Development · Glucose'),
       t('15분 내 식사 · 혈당', 'Meal in 15 min · Glucose'),
     ],
   )}</label>
   <label>${t('예측 시점', 'Horizon')}${V.pack(
     'horizon',
     [15, 30, 60],
     [15, 30, 60].map((x) => V.minute(x, t)),
   )}</label>
   ${V.when('primary', t('주 비교', 'Primary test'))}
 </div>
 <div id="wfc-study"></div>
 <div class="wfc-how">
  <section>
   <h3>${t('학습과 평가를 분리했습니다', 'Independent recordings')}</h3>
   <p>${t('Duke의 일상 기록 15명으로 학습한 뒤 대학생 10명의 별도 연구에서 시험했습니다. 시험 전후에 기기가 작동한 구간도 포함합니다. 개발 연구의 오차는 해당 사람이 빠진 학습 그룹의 예측으로 구합니다.', 'Training uses 15 Duke participants. The external test uses a different study of 10 students, including recorded time before and after exams. Development errors come from models trained without the evaluated participants.')}</p>
   <p>${t('맥박 시험에서는 혈당과 식사 기록을 모두 숨깁니다. 거짓 공백을 넣기 전 이력과 해당 목표의 손목 세 신호가 모두 있는 경우만 씁니다. 혈당 시험에는 혈당 기록까지 필요합니다.', 'Pulse tests withhold glucose and food logs. All three wrist signals must be present throughout the history and at the target before masking. Glucose tests also require glucose history and target.')}</p>
  </section>
  <section>
   <h3>${t('오차의 단위', 'How to read this test')}</h3>
   <p>${t('표의 수치는 평균 절대 오차입니다. 한 번의 기록 안에서 평균을 구하고, 같은 사람의 기록마다 같은 비중을 둔 뒤 사람별로 균등 평균합니다. 시점이 겹칠 수 있어 예측 횟수를 사람 수로 해석할 수 없습니다.', 'Mean absolute errors average within each recording, then equally across recordings per person and equally across people. Time windows overlap. Forecast count is not participant count.')}</p>
   <p>${t('구간은 학습 모형을 고정한 채 사람 단위로 10,000번 복원 추출한 95% 백분위 범위입니다. 개인의 예측 범위나 재학습에 따른 변동폭을 나타내지 않습니다.', 'Intervals are the 95% percentile range across 10,000 resamples of people with fixed fits. They omit training variation and cannot bound a personal forecast.')}</p>
  </section>
  <section>
   <h3>${t('무엇을 예측하나', 'What is modeled')}</h3>
   <p>${t('24개 상태를 가진 GRU 두 개가 12개 구간의 센서값과 식사 기록을 읽고, 이후 센서값을 받지 않고 5분씩 12번 진행합니다. 입력 형태와 시각이 바뀌면 향후 경로도 달라질 수 있습니다.', 'Two GRUs, each with 24 hidden units, read 12 bins of past sensors and meal entries. They advance 12 more five-minute steps without observing future sensors. Inputs and timing may affect future values.')}</p>
   <p>${t('센서 착용 상태, 실내 온도, 움직임, 신호 처리의 영향을 구분하지 못합니다. 스트레스나 건강 상태를 진단할 수 없습니다. 식사 기록은 나중에 확보한 값을 미리 알았다고 가정합니다.', 'Wear, room temperature, movement and device processing are confounded. There is no diagnosis of stress or health. Logged meals stand in for plans known in advance.')}</p>
  </section>
 </div><div class="wfc-cite">Cho, Kim, Bent &amp; Dunn · BIG IDEAs Lab 1.1.3 · doi 10.13026/aw6y-fc44<br>
 Amin, Wickramasuriya &amp; Faghih · Wearable Exam Stress 1.0.0 · doi 10.13026/kvkb-aj90<br>
 PhysioNet · ODC-By 1.0 · ${t('가공·학습·검증', 'Processing, fitting and evaluation')} © Human World Model · tools/evidence/WRIST.md
 </div>`;
  }
  function fill(host, t, data, key, minute) {
    const exam = key === 'exam',
      gly = key === 'joint' || key === 'meal';
    const group = data.scores[exam ? 'exam' : 'duke'][gly ? key : 'pulse'][minute];
    const main = exam && Number(minute) === 15;
    if (!group) {
      host.textContent = t('해당 조건의 자료가 없습니다.', 'No eligible observations.');
      return;
    }
    const { mae, n, origins, sessions, contrasts, signals } = group;
    const a = gly ? 'both' : 'skin',
      b = gly ? 'food' : 'masked';
    const c = contrasts[a + '-' + b];
    const ord = gly
      ? ['both', 'food', 'skin', 'neither', 'last']
      : [
          'skin',
          'masked',
          'refit',
          'last',
          'temperature',
          'eda',
          'early',
          'late',
          'recent',
          'recent_mask',
          'last_recent',
        ];
    const name = gly
      ? [
          t('식사와 피부', 'Food and skin'),
          t('식사만', 'Food only'),
          t('피부만', 'Skin only'),
          t('둘 다 가림', 'Neither'),
          t('직전 혈당 유지', 'Hold glucose'),
        ]
      : [
          t('온도와 전도도', 'Both skin signals'),
          t('둘 다 가림', 'Hide both'),
          t('피부 없이 재학습', 'Refit without skin'),
          t('공백 전 값 유지', 'Hold pre-gap values'),
          t('온도만', 'Temperature'),
          t('전도도만', 'Conductance'),
          t('피부 앞 30분', 'Skin in first half'),
          t('피부 뒤 30분', 'Skin in last half'),
          t('공백 없이 모두', 'No gap, all wrist'),
          t('공백 없이 맥박만', 'No gap, pulse only'),
          t('직전 값 유지', 'Hold latest values'),
        ];
    const unit = gly ? 'mg/dL' : 'bpm',
      fixed = (v) => Number(v).toFixed(2),
      sign = (v) => (v > 0 ? '+' : '') + fixed(v);
    const range = (limits) => (limits ? limits.map(sign).join(' ~ ') : '—');
    const interval = c.fixed_95;
    const verdict = !interval
      ? t('인원이 적어 구간 생략', 'Too few for interval')
      : interval[0] <= 0 && interval[1] >= 0
        ? t('구간 안에 0이 포함됩니다.', 'The interval includes zero.')
        : interval[1] < 0
          ? t(
              '이 비교에서는 피부 신호가 있을 때 오차가 줄었습니다.',
              'Error was lower with skin inputs in this comparison.',
            )
          : t(
              '이 비교에서는 피부 신호가 있을 때 오차가 늘었습니다.',
              'Error was higher with skin inputs in this comparison.',
            );
    const fmt = (v, i) => v.toFixed(i === signals.length - 1 ? 3 : 2);
    const count = c.n || n;
    const m = Math.max(...ord.map((k) => mae[k][0]), 0.001);
    const indexes = signals.map((v) => S.WristModel.channels.indexOf(v));
    const controls = gly ? ['both-last', 'both-skin'] : ['skin-last', 'skin-refit'];
    const controlTitles = gly
      ? [t('직전 값 유지 대비', 'vs hold last'), t('기록을 가린 경우 대비', 'vs hidden food logs')]
      : [t('공백 전 값 유지 대비', 'vs hold last'), t('피부 없이 재학습한 경우 대비', 'vs refit without skin')];
    host.innerHTML = `<div class="wfc-test-head">
   <span>${main ? t('사전에 정한 주 비교', 'Prespecified primary test') : t('추가 분석', 'Exploratory')}</span><strong>${gly ? t('혈당과 최근 맥박을 알 때', 'With glucose and recent pulse') : t('최근 맥박 30분을 가릴 때', 'With a 30-minute pulse gap')} · ${V.minute(+minute, t)}</strong>
   <small>${n}${t('명 · ', ' people · ')}${sessions}${t('회 기록 · ', ' sessions · ')}${origins.toLocaleString('en-US')}${t('개 시점', ' forecasts')}</small>
 </div>
 <div class="wfc-test-grid">
   <div class="wfc-estimate">
    <small>${t('피부 신호가 있을 때와 가렸을 때의 오차 차이', 'Change in error with skin vs masked')}</small>
    <div><b>${fixed(mae[b][0])}</b> → <b>${fixed(mae[a][0])}</b> ${unit}</div>
    <strong>${sign(c.difference)} ${unit}</strong>
    <p>95% · ${range(interval)} ${unit}</p>
    <p>${verdict} ${t('오차가 감소한 사람', 'People with lower error')} ${c.better} / ${count}</p>
    <div class="wfc-alternatives">
      ${controls.map((k, i) => `<p>${controlTitles[i]} <b>${sign(contrasts[k].difference)} ${unit}</b><br><small>95% · ${range(contrasts[k].fixed_95)}</small></p>`).join('')}
    </div>
    <p>${t('음수면 첫 번째 조건의 오차가 더 작습니다.', 'Negative means lower error for the first row.')}</p>
   </div>
   <section>
    <h3>${t('평균 절대 오차', 'Mean absolute error')}</h3>
    <table><thead><tr><th>${t('조건', 'Condition')}</th>${indexes.map((j) => `<th>${V.names(t)[j]}<small>${S.WristModel.units[j]}</small></th>`).join('')}</tr></thead>
    <tbody>${ord.map((k, i) => `<tr><th scope="row">${name[i]}</th>${mae[k].map((v, j) => `<td>${j === 0 ? `<i style="width:${((100 * v) / m).toFixed(1)}%"></i>` : ''}${fmt(v, j)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
    <p>${gly ? t('비교하는 네 모델 모두 혈당과 맥박을 봅니다. 식사 기록과 피부 입력만 바꿉니다.', 'All four configurations see glucose and pulse. Only the meal log and skin inputs vary.') : t('공백 전 값 유지는 맥박을 30분 전 값으로 고정합니다. 온도와 전도도는 직전 값으로 고정합니다.', 'Pre-gap carry-forward holds pulse from 30 min earlier, and temperature and conductance at their latest readings.')}</p>
    <p>${t('첫 행에서 출력 범위에 맞춘 횟수', 'Clipped outputs in first row')} · ${group.projected[a].join(' / ')}</p>
   </section>
 </div>`;
  }
  S.WristEvidence = Object.freeze({ markup, fill });
})(globalThis.HWMStudio);
