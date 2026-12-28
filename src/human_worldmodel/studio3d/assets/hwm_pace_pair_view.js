/* Keep the instantaneous model clock separate from the two-minute
 * summaries. Changing the research group only redraws this panel. */
(function (S) {
  'use strict';
  const T = S.PacePair,
    V = S.WorldView;
  const button = (k, label, html = label) => V.btn('mv-duo-study-' + k, label, html);
  const pace = (t, k) =>
    button(
      k,
      t('B 걷기 속도 ', 'Speed in B ') + T.speeds(k)[1].toFixed(2) + ' km/h',
      T.speeds(k)[1].toFixed(2),
    );
  function choices(t) {
    return pace(t, 'primary') + pace(t, 'secondary');
  }
  function header(t) {
    return `<section id="wpp-tag">
   <div><strong>CADENCE-Adults</strong><small>2 → <span id="wpp-fast"></span> mph</small></div>
   <p>${t('내 설정으로 평지 5분 걷기 · 일정은 유지됩니다.', 'My profile · 5 min on level ground. Day unchanged.')}</p>
  </section>`;
  }
  function board(t) {
    return `<section id="wpp-panel">
    <div id="wpp-window">
      <small>${t('집계 구간', 'Averaging window')}</small>
      ${button('165', t('2분 45초부터', 'From 2:45'), '02:45')}<span>–</span>${button('285', t('4분 45초까지', 'To 4:45'), '04:45')}
    </div>
    <div id="wpp-ages" role="group" aria-label="${t('실측 집단 선택', 'Choose a recorded group')}">
      <b>${t('실측 집단', 'Sample')}</b>${button('middle', t('41–60세', '41–60 y'))}${button('older', t('61–80세', '61–80 y'))}
    </div>
    <div id="wpp-report" aria-live="polite"></div>
    <details><summary>${t('어떻게 비교했나요?', 'How to read these results')}</summary>
     <p>${t('두 전신은 현재 프로필로 각각 휴식에서 출발한 모의 결과입니다. 화면 위 수치는 매 순간 바뀌고, 아래 평균은 5분 중 165–285초를 집계합니다. 운동 뒤 3분은 모의 회복입니다.', 'The bodies are simulated from rest with this profile. Live numbers follow playback. Means use seconds 165–285 of each five-minute bout. Three minutes of simulated recovery follow.')}</p>
     <p>${t('보행 연구에서는 참여자가 쉬운 단계부터 순서대로 걸었습니다. 두 속도를 모두 마친 사람만 포함해 순서와 선별 효과가 있습니다. 심박은 앞선 두 단계도 필요합니다. 분당 걸음은 전체 구간의 계수값입니다. 심박과 보행 자료는 개별 연결하지 않았습니다.', 'Participants walked in order of increasing speed. Results depend on order and completion of both speeds. Pulse also requires two earlier stages. Cadence uses full-bout counts. Heart and gait files are kept separate.')}</p>
     <p>${t('실측 집단의 기본 모형에는 나이·안정 심박 또는 키를 사용하고 체력은 고정했습니다. 나이 버튼은 참고 집단만 바꿉니다. 백분위수는 참여자의 분포이며 개인의 정상 범위나 치료 기준이 아닙니다.', 'The group simulation uses age and resting pulse or height, with fixed fitness. The age control changes only the reference sample. Percentiles describe observations. They cannot establish individual normal limits or guide treatment.')}</p>
    </details>
    ${V.research(t, 'pace')}
   </section>`;
  }
  function render(host, t, study, signal, values, meta) {
    const { pair, band } = study;
    const { observed, default: expected, mae } = T.record(pair, band, signal);
    const [name, unit] = meta[signal];
    const personal = values[signal].change;
    const q = observed.p10_p50_p90;
    const places = signal === 'oxygen' ? 2 : 1;
    const fmt = (x) => x.toFixed(places).replace('-', '−');
    const change = (x) => (x > 0 ? '+' : '') + fmt(x);
    const lower = Math.min(0, q[0], expected.mean, personal);
    const upper = Math.max(0, q[2], expected.mean, personal, observed.mean);
    const x = (v) => ((100 * (v - lower)) / (upper - lower)).toFixed(3) + '%';
    const root = (k) => host.querySelector('#wpp-' + k);
    const btn = (k) => host.querySelector('[data-w="mv-duo-study-' + k + '"]');
    root('fast').textContent = S.PacePairData[pair].mph[1];
    for (const k of ['middle', 'older', 'primary', 'secondary'])
      btn(k).setAttribute('aria-pressed', String(k === pair || k === band));
    const tracks = [
      ['observed', t('실측 평균', 'Recorded mean'), observed.mean],
      ['default', t('같은 집단 모의', 'Group model'), expected.mean],
      ['profile', t('내 설정 모의', 'My simulation'), personal],
    ];
    const track = ([id, label, value]) => `<div class="wpp-track wpp-${id}">
   <div><span>${label}</span><strong>${change(value)}</strong></div>
   <div class="wpp-axis" aria-hidden="true">
    ${id === 'observed' ? `<span class="wpp-spread" style="left:${x(q[0])};width:${x(q[2] - q[0] + lower)}"></span><span class="wpp-tick" style="left:${x(q[1])}"></span>` : `<span class="wpp-stem" style="left:${x(Math.min(0, value))};width:${x(Math.abs(value) + lower)}"></span>`}
    <i style="left:${x(value)}"></i>
   </div></div>`;
    const training = mae
      ? `<details><summary>${t('앞서 두 번 걸은 심박을 학습하면?', 'Do earlier pulse inputs help?')}</summary>
    <p>${t('21–40세에서 학습한 세 방법의 이 집단 평균 절대 오차입니다. 수치가 작을수록 잘 맞습니다.', 'Mean absolute error here after training on ages 21–40. Lower values fit better.')}</p>
    ${[
      ['constant', t('학습 집단 평균', 'Training mean')],
      ['base', t('나이·안정 심박 보정', 'Age and resting pulse')],
      ['augmented', t('앞선 심박 2개 추가', 'Two earlier pulses added')],
    ]
      .map(([k, label]) => `<div class="wpp-mae"><span>${label}</span><b>${mae[k].toFixed(2)} bpm</b></div>`)
      .join('')}
    <p>${t('두 연령대를 같은 비중으로 평가했을 때 앞선 심박을 추가해도 오차 감소가 확실하지 않았습니다. 학습값은 전신에 적용하지 않습니다.', 'With equal age-band weights the extra inputs did not clearly lower error. The fitted values stay out of the simulation.')}</p></details>`
      : '';
    root('report').innerHTML =
      `<div class="wpp-title"><b>${name} · B − A</b><span>n = ${observed.n}</span></div>
    <div class="wpp-meta"><small>${t('평균 변화량', 'Mean change')}</small><small>${unit}</small></div>
    ${tracks.map(track).join('')}
    <div class="wpp-percentiles"><small>${t('실측 분포', 'Observed')}</small>${q.map((v, i) => `<span><small>P${[10, 50, 90][i]}</small>${fmt(v)}</span>`).join('')}</div>
    <div class="wpp-error"><span>${t('집단 모의 − 실측', 'Group model − data')}<b>${change(expected.bias)}</b></span>
      <span>${t('평균 절대 오차', 'Mean absolute error')}<b>${fmt(expected.mae)}</b></span></div>
    <p>${t('연령 선택은 실측 자료와 해당 집단 모의만 바꿉니다. 개인 예측 구간이 아닙니다.', 'Age selects a study group. These observations cannot give personal prediction limits.')}</p>${training}`;
  }
  S.PacePairView = Object.freeze({ header, choices, board, render });
})(globalThis.HWMStudio);
