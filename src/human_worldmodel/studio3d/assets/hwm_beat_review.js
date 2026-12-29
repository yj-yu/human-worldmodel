/* Paired errors are weighted by person, including both repeated measurements.
 * The 3D control uses only a separate descriptive amplitude estimate. */
(function (S) {
  'use strict';
  function markup({ t, ko }) {
    const { blocks, criteria, descriptive } = S.BeatData;
    const label = {
      development: t('Fantasia · 개발', 'Fantasia · tuning'),
      basal: t('CEBS I · 안정', 'CEBS I · baseline'),
      later: t('CEBS I · 후속', 'CEBS I · later'),
      second: t('CEBS II · 안정', 'CEBS II · baseline'),
      repeat: t('CEBS II · 후속', 'CEBS II · later'),
    };
    const mm = (v) => (v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v).toFixed(3);
    const hint = t(
      '호흡을 추가한 모델의 오차에서 직전 8개 간격으로 예측한 오차를 뺐습니다. 왼쪽일수록 호흡을 쓴 쪽이 유리합니다.',
      'We subtract the error using eight past intervals from the error using four intervals plus respiration. Left favors respiration.',
    );
    const pos = (x) => 50 + x * 12.5;
    const person = (n) => (ko ? n + '명' : n + ' people');
    const row = (k) => {
      const a = blocks[k],
        [lo, hi] = a.ci95;
      return `<div class="btr-row${k === 'basal' ? ' btr-primary' : ''}">
     <div><strong>${label[k]}</strong><small>${person(a.people)} · ${a.rows.toLocaleString('en-US')} ${t('시점', 'forecasts')}</small></div>
     <div class="btr-axis" aria-hidden="true"><i style="left:${pos(lo)}%;width:${pos(hi) - pos(lo)}%"></i><b style="left:${pos(a.mean)}%"></b></div>
     <div class="btr-range"><strong>${mm(a.mean)} ms</strong><small>[${mm(lo)}, ${mm(hi)}]</small></div>
     <div class="btr-win"><strong>${a.win} / ${a.people}</strong><small>${t('개선', 'improved')}</small></div>
   </div>`;
    };
    const lead = blocks.basal;
    const list = [
      ['eligible', t('참가자 18명 이상', 'At least 18 people')],
      [
        'beats_persistence',
        t('직전 간격 반복보다 낮은 오차', 'Lower error than repeating the last interval'),
      ],
      [
        'beats_delayed',
        t('10초 더 지난 호흡 신호보다 낮은 오차', 'Lower error than using respiration 10 s older'),
      ],
      ['at_least_one_ms', t('평균 오차 1 ms 이상 감소', 'At least 1 ms less error on average')],
      ['upper_below_zero', t('95% 구간 상한이 0 미만', '95% interval entirely below zero')],
      ['win_at_least_twelve', t('12명 이상에서 개선', 'Improvement in at least 12 people')],
    ];
    const columns = ['development', 'basal', 'later'];
    const methods = [
      ['persistence', t('직전 간격 반복', 'Repeat last')],
      ['history', t('간격 8개', '8 intervals')],
      ['matched', t('간격 4개', '4 intervals')],
      ['fresh', t('4개 + 호흡', '4 + respiration')],
      ['delayed', t('4개 + 지연 호흡', '4 + delayed')],
    ];
    return `<article class="btr-study">
    <header><div>
      <span class="btr-tag">${t('공개 신호 검증 · CEBS 유도 I', 'Independent test · CEBS lead I')}</span>
      <h2>${t('호흡을 알면 다음 박동을 더 잘 맞힐까?', 'Does breathing help predict the next beat?')}</h2>
      <p>${t('개발 자료에서 보인 이득이 새 참가자 20명에게서 재현되지 않았습니다. 기본 심박 시계는 그대로 유지합니다.', 'The gain in the tuning recordings did not repeat in 20 new participants. We kept the default heart clock unchanged.')}</p>
    </div>
    <div class="btr-result"><span>${t('외부 검증 · 평균 오차 차이', 'External test · change in mean error')}</span>
     <strong>${mm(lead.mean)} ms</strong>
     <small>95% · ${lead.ci95.map(mm).join(' ~ ')} ms</small>
    </div></header>
    <section class="btr-panel">
       <h3>${t('같은 사람에서 비교한 예측 오차', 'Paired differences in prediction error')}</h3>
       <p>${hint}</p>
       <div class="btr-row btr-legend" aria-hidden="true">
         <span>${t('자료', 'Recording')}</span><div>${['−4', '−2', '0', '+2', '+4'].map((x) => `<span>${x}</span>`).join('')}</div>
         <span>${t('평균과 95% 구간', 'Mean and 95% interval')}</span><span>${t('사람 수', 'People')}</span>
       </div>
       ${Object.keys(label).map(row).join('')}
       <p class="btr-caption">${t('점은 개인별 절대오차 평균의 차이를 사람마다 같은 비중으로 평균한 값입니다. 선은 참가자를 10,000번 복원 추출해 얻은 95% 구간입니다. CEBS 네 줄은 같은 20명을 반복해 본 결과입니다.', 'Dots show the mean paired difference in mean absolute error, giving each person equal weight. Lines show 95% intervals from 10,000 participant bootstrap resamples. All four CEBS rows describe the same 20 people.')}</p>
    </section>
   <div class="btr-pair">
     <section class="btr-panel">
      <h3>${t('한 번에 한 박동씩 · 평균 절대오차', 'One beat ahead · mean absolute error')}</h3>
      <p>${t('개인별 초반 120초로 계수를 고정하고, 120~260초 사이에 발생한 박동에서 직전의 실제 간격을 사용했습니다. 단위는 ms입니다.', 'We froze personal coefficients after 120 s. At beats from 120 to 260 s, we used the actual preceding intervals. Values in ms.')}</p>
      <table>
       <thead><tr><th>${t('입력', 'Input')}</th><th>Fantasia</th><th>CEBS I<br>${t('안정', 'base')}</th><th>CEBS I<br>${t('후속', 'later')}</th></tr></thead>
       <tbody>${methods.map(([key, name]) => `<tr><th scope="row">${name}</th>${columns.map((k) => `<td>${blocks[k].mae_ms[key].toFixed(3)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <p class="btr-caption">${t('8개 간격과 4개 간격 + 호흡 신호 4개를 비교합니다. 4개 간격만 쓴 행은 과거 간격 수가 같은 대조군입니다. 후속 측정에는 안정 시점에 학습한 계수를 그대로 썼습니다.', 'We compared eight intervals against four intervals plus four respiratory features. The four-interval control keeps the same interval history. Later estimates reuse the baseline fit.')}</p>
     </section>
     <section class="btr-panel">
        <h3>${t('미리 정해 둔 외부 검증 기준', 'Prespecified external criteria')}</h3>
        <p>${t('CEBS 안정 시 유도 I에서 여섯 조건을 모두 만족해야 합니다.', 'All six conditions had to hold on CEBS baseline lead I.')}</p>
        <ul>${list.map(([k, name]) => `<li><span>${name}</span><b class="${criteria[k] ? 'yes' : 'no'}">${criteria[k] ? t('충족', 'Met') : t('미충족', 'Missed')}</b></li>`).join('')}</ul>
        <p class="btr-caption">${t('95% 구간이 0을 포함합니다. 이 결과만으로 호흡이 예측을 해친다거나 심박과 호흡이 무관하다고 단정할 수 없습니다.', 'The interval crosses zero. This test cannot establish harm from adding respiration or rule out physiological coupling.')}</p>
     </section>
   </div>
   <section class="btr-panel btr-explore">
    <div><h3>${t('3D에서 비교하는 변동 폭', 'Modulation in the 3D comparison')}</h3>
     <p>${t(`Fantasia ${descriptive.people}명의 보정 구간에서 관찰한 심박 변동 폭입니다. 아래 값을 선택하면 현재 분의 평균 심박은 유지하고 호흡 한 주기 안에서 박동 시점만 옮깁니다.`, `These amplitudes come from calibration segments of ${descriptive.people} people in Fantasia. Use one to shift beats within each breath while keeping the current minute’s mean heart rate.`)}</p>
     <div class="btr-choices">
      ${descriptive.fraction_q25_q50_q75.map((v, i) => `<button type="button" data-btl="from-study-${i}">Q${25 * (i + 1)} · ${(v * 100).toFixed(2)}%<span aria-hidden="true"> →</span></button>`).join('')}
     </div>
     <small>${t('박동을 옮기는 파형과 최고점은 시각화 가정입니다. 이 수치는 임상 기준이나 예측 모델의 입력값으로 쓰이지 않습니다.', 'The waveform and peak phase are illustrative. These amplitudes are neither clinical reference values nor features of the predictor.')}</small>
    </div>
    <div>
    <h3>${t('직접 검증하기', 'Run your own check')}</h3>
    <p>${t('합성 신호나 내 컴퓨터의 신호로 다섯 가지 방법을 비교하고, 한 박동씩 오차를 확인할 수 있습니다.', 'Compare all five methods with simulated or local signals and inspect errors one beat at a time.')}</p>
    <div class="btr-choices">
      <button type="button" data-btl="open-training">${t('학습 화면으로', 'Try local training')} →</button>
      <a href="./research/beat.html" target="_blank" rel="noopener noreferrer">${t('연구 초안과 재현 방법', 'Draft & reproduction guide')} ↗</a>
    </div>
    <small>PhysioNet · Fantasia 1.0.0 · CEBS 1.0.0</small>
    </div>
   </section>
 </article>`;
  }
  S.BeatReview = Object.freeze({ markup });
})(globalThis.HWMStudio);
