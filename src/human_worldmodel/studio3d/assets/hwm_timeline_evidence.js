/* Aggregate tests are independent of the active journal. No diary is
 * compared with the reference cohorts or included in a model download. */
(function (S) {
  'use strict';
  const { study, pin } = S.ArrivalData;
  const places = ['brno', 'duke'];
  const n = (value) => value.toFixed(2);
  const sign = (value) => (value >= 0.005 ? '+' : '') + (Math.abs(value) < 0.005 ? '0.00' : n(value));
  const pc = (value) => (100 * value).toFixed(1) + '%';
  const ci = (x, a, b) => sign(x) + `<small>[${sign(a)}, ${sign(b)}]</small>`;
  function markup(t) {
    const options = (xs) =>
      xs.map((m) => `<option value="${m}" ${m === 30 ? 'selected' : ''}>${m}${t('분', ' min')}</option>`).join('');
    return `<section id="ic-study" class="ic-evidence" hidden>
  <div class="ic-intro"><div><span class="ic-sub">BUT CGM &nbsp; / &nbsp; BIG IDEAs</span>
    <h3>${t('식사 기록이 늦게 도착하면?', 'What if a meal is logged late?')}</h3></div>
    <p>${t('기록된 식사 시각 이후에 알려졌다고 가정한 시험입니다. 세 예측 모두 도착 시각까지 같은 센서값만 봅니다. 실제 입력 지연은 측정되지 않았습니다.', 'We delayed delivery of a logged meal in software. All three forecasts received the same sensor history through delivery. Actual reporting delays were unavailable.')}</p>
  </div>
  <div class="tl-criteria">
    <label>${t('가정한 지연', 'Delivery lag')}<select id="tl-delay">${options([5, 15, 30, 45, 60, 90])}</select></label>
    <label>${t('도착 뒤 예측', 'Forecast lead')}<select id="tl-lead">${options([15, 30, 60, 120])}</select></label>
    <label>${t('신호', 'Channel')}<select id="tl-signal"><option value="glucose">CGM</option><option value="pulse">${t('맥박', 'Pulse')}</option></select></label>
    <span id="tl-window"></span>
  </div>
  <div id="tl-tables" aria-live="polite"></div>
  <p>${t('기록 시각에 섭취량을 되돌려 넣고 그 뒤의 센서를 순서대로 반영하는 과정을 ‘재계산’으로 부릅니다. ‘지금’은 같은 식사를 도착할 때 시작하고, ‘생략’은 해당 식사만 가립니다. 이후의 다른 시작은 세 경우 모두 가립니다.', 'Replay inserts the meal at its logged time and reprocesses later readings in order. Now starts the same meal on receipt. Omit hides just that meal. All three hide other future starts.')}</p>
  <details open><summary>${t('오차가 작으면 식사 시각도 맞는 걸까?', 'Does a lower error identify the right time?')}</summary>
    <p>${t('주 비교는 지연 30분과 예측 30분의 CGM입니다. 재계산이 두 자료에서 생략보다 나았지만 듀크에서는 지금 섭취로 처리한 쪽의 오차가 더 작았습니다. 두 방법이 모두 낮게 예측하는 일이 많았고 지금 섭취로 바꾸면 예측이 평균 약 4 mg/dL 올라갔습니다.', 'The main comparison used CGM, a 30 min lag and a 30 min lead. Replay beat Omit in both datasets. At Duke, Now beat Replay. Both frequently underpredicted, and Now raised forecasts by about 4 mg/dL on average.')}</p>
    <p>${t('탐색적 추가 분석에서 지연 30분, 예측 30분으로 한 사람의 다른 식사에서 나온 변화량과 바꿔 보았습니다. 다른 끼니의 변화량을 생략 예측에 더할 때보다 해당 끼니의 변화량을 더할 때 오차가 줄었습니다.', 'In a follow-up at 30 + 30 min, we added the change from Omit to Replay to the Omit forecast. Using the change from the current meal did better than borrowing it from another meal of the same person.')}</p>
    <div class="tl-swap">${places
      .map((key) => {
        const { paired, people, starts } = study[key].exchange;
        return `<span>${key === 'brno' ? 'Brno' : 'Duke'} · ${people}${t('명', ' people')} / ${starts} <b>${ci(paired.mean, ...paired.interval)} mg/dL</b></span>`;
      })
      .join('')}</div>
    <p>${t('참가자마다 같은 비중을 줬습니다. 대괄호는 학습을 고정한 채 사람을 10,000번 복원 추출한 95% 구간입니다. 각 조건에서 측정된 건만 포함해 지연에 따라 사람이 달라질 수 있습니다. 임상 또는 개인별 인과효과에 대한 검증은 아닙니다.', 'People have equal weight. Brackets are 95% intervals from 10,000 resamples of participants with fits held fixed. Available targets and eligible people can vary by delay. These tests cannot establish individual effects or clinical utility.')}</p>
  </details>
  <details open><summary>${t('다른 기기와 음식에서도 90%가 들어올까?', 'Does the 90% band transfer to different sensors and meals?')}</summary>
    <p>${t('세 번째 연구에서 탄수화물 66 g과 24 g인 아침 음료를 모두 마신 32명을 비교했습니다. 사진을 찍고 30분이 지난 뒤 양을 알려 줬다고 가정하고, 분 단위 보간의 영향을 줄이려고 직전 15분의 센서 혈당은 가렸습니다. 한 시간째 측정값이 구간 안에 든 비율은 덱스콤 39.8%, 리브레 47.7%였습니다. 기기, 섭취 조건과 참여자가 함께 달라졌습니다.', 'A third study included 32 people who each had breakfast drinks with 66 g and 24 g carbohydrate on different days. We revealed the amounts 30 minutes after each photo and withheld the last 15 minutes of glucose to limit interpolation across that time. At one hour, coverage was 39.8% for Dexcom and 47.7% for Libre. Devices, meals and participants all changed.')}</p>
    <p>${t('두 날을 모두 45 g으로 입력할 때보다 실제 양을 쓸 때 두 날의 혈당 차이를 평균 3.56 mg/dL 더 잘 맞혔습니다. 양에 따라 달라진 예측분만 다른 사람과 맞바꿔도 오차는 비슷했습니다. 개인의 섭취 효과를 예측할 수 있는지는 아직 모릅니다.', 'Using reported amounts instead of 45 g on both days reduced the error on the between-day difference by 3.56 mg/dL. Borrowing just the dose-related change from another person gave similar errors. Individual responses remain uncertain.')}</p>
    <p>Gutierrez-Osuna et al. · CGMacros 1.0.0 · CC BY-NC-SA 4.0 · DOI 10.13026/3z8q-x658<br>tools/evidence/ARRIVAL_PAIR.md</p>
  </details>
  <details><summary>${t('공용 모델과 재현 방법', 'Population model and replication')}</summary>
  <p>${t('브르노에서는 한 사람의 모든 방문을 같은 묶음에 넣어 일곱 묶음을 돌아가며 평가했습니다. 듀크와 이 화면에서는 브르노 56명의 전체 자료로 훈련한 두 신경망을 고정해 사용합니다. 학습 표본에서 한 식사는 15분으로 가정했습니다. 아래 파일에는 개인 기록이 없습니다.', 'In Brno we held out all visits of each person together in seven folds. Duke and this app use two frozen networks trained on all 56 Brno participants. Study meals were spread over 15 minutes. The weights contain no diary entries.')}</p>
  <p>Šaclová et al. · BUT CGM 1.0.0 · CC BY 4.0 · DOI 10.13026/hv8f-3w60<br>Cho et al. · BIG IDEAs 1.1.3 · ODC-By 1.0 · DOI 10.13026/aw6y-fc44</p>
  <p>SHA-256 &nbsp; <code>${pin}</code></p>
  <div class="tl-room">${S.IntakeView.button('weights', t('공용 가중치 JSON', 'Shared weights JSON'), 'cloud')}
  <span>tools/evidence/ARRIVAL.md · docs/55-timeline.md</span></div>
  </details>
  </section>`;
  }
  function render(root, l) {
    const { t } = l,
      $ = (k) => root.querySelector('#tl-' + k);
    const lag = +$('delay').value,
      lead = +$('lead').value,
      key = $('signal').value;
    const unit = key === 'glucose' ? 'mg/dL' : 'bpm';
    const sites = places.map((site) => study[site].scores[[lag, key, lead].join('/')]);
    const row = (label, fn, hot = false) =>
      `<div class="ic-line${hot ? ' ic-key' : ''}"><span>${label}</span>${sites.map((r) => `<b>${fn(r)}</b>`).join('')}</div>`;
    const head = (label) => `<div class="ic-line ic-head"><span>${label}</span><b>Brno</b><b>Duke</b></div>`;
    const mae = (k, label) => row(label, (r) => n(r.mae[k]), k === 'replay');
    $('window').textContent =
      t('식사 시작', 'Meal') + ' 08:00 → ' + l.at(480, lag) + ' → ' + l.at(480, lag + lead);
    $('tables').innerHTML = `<div class="ic-study-cols">
   <article>
     <h4>01 &nbsp; ${t('어떤 정보로 예측했나', 'Information used')}</h4>
     ${head(t('평균 절대오차', 'MAE') + ' · ' + unit)}
     ${row(t('사람 수', 'Participants'), (r) => r.people)}
     ${row(t('채점 / 발행', 'Scored / issued'), (r) => r.scored + ' / ' + r.issued)}
     ${mae('replay', t('재계산', 'Replay'))}
     ${mae('omit', t('식사 생략', 'Omit'))}
     ${mae('now', t('지금 섭취', 'Now'))}
     ${mae('hold', t('마지막 측정값', 'Last reading'))}
     ${mae('previous_replay', t('이전 신경망 · 재계산', 'Earlier GRU · replay'))}
   </article>
   <article>
     <h4>02 &nbsp; ${t('오차가 얼마나 달라졌나', 'Paired differences')}</h4>
     ${head(t('오차 차이', 'MAE change') + ' · ' + unit)}
     ${row(t('재계산 − 생략', 'Replay − Omit'), (r) => ci(...r.omit), true)}
     ${row(t('재계산 − 지금', 'Replay − Now'), (r) => ci(...r.now))}
     ${row(t('생략보다 개선된 사람', 'Better than Omit'), (r) => r.omit[3] + ' / ' + r.people)}
     ${row(t('재계산 90% 구간 포함률', 'Replay 90% coverage'), (r) => pc(r.coverage))}
     ${row(t('구간의 평균 폭', 'Mean interval width'), (r) => n(r.mean_width))}
     <p>${t('음수일수록 재계산의 오차가 작습니다. 포함률은 이후 측정이 예측 구간 안에 든 비율입니다.', 'Negative favors Replay. Coverage is the fraction of later measurements inside the interval.')}</p>
   </article></div>`;
  }
  S.TimelineEvidence = Object.freeze({ markup, render });
})(globalThis.HWMStudio);
