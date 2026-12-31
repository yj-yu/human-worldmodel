/* Public data lab. Only group summaries, no access to user records.
 * Replay transfers only workload settings or a standardized recipe. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const D = S.Dynamics,
    V = S.WorldView,
    { btn, icon } = V,
    {
      treadmill: cvx,
      systolic,
      meal,
      external,
      gas,
      exercise,
      ergometer,
      heat,
      cooling,
      hotWalk,
      coffee,
    } = S.Studies;
  const digits = (n) => n.toFixed(2).replace('-', '−');
  const signed = (n) => (n > 0 ? '+' : '') + digits(n);
  const pct = (n, d) => Number(((100 * n) / d).toFixed(1)) + '%';
  function workload(g, cooldown = false) {
    const events = g.speed.map((amount, i) =>
      D.makeEvent('walk', [0, 2, 5][i], { amount, duration: i === 0 ? 2 : 3, grade: g.grade[i] }),
    );
    if (cooldown)
      return {
        events: events.concat(D.makeEvent('walk', 8, { amount: 3.22, duration: 2 })),
        pinned: events.map((e) => ({ ...e })),
        cooldown: true,
      };
    return { events, pinned: events.map((e) => ({ ...e, grade: 0 })) };
  }
  function create(l, metric, cycling = false, showWalk = false, topic = '', query = '') {
    const { t } = l;
    const choices = {
      pulse: t('심박수', 'Pulse'),
      sbp: t('걷기 혈압', 'Walking BP'),
      trial: t('경사 재현', 'Replay'),
      level: t('평지 걷기', 'Level walk'),
      gas: t('호흡·산소', 'Breathing'),
      air: t('호흡량', 'Air volume'),
      meal: t('식후 혈당', 'Glucose'),
      activity: t('운동별', 'Activity'),
      bike: t('자전거', 'Cycling'),
      heat: t('더위', 'Heat'),
      coffee: t('커피', 'Coffee'),
      exam: t('검진 지표', 'Exam data'),
    };
    let cadence = false,
      power = 100,
      measure = 'demand';
    let heatView = 'flux',
      longCoffee = false;
    let view = ['tidal', 'ventilation'].includes(metric)
      ? 'air'
      : metric === 'sbp'
        ? 'sbp'
        : metric === 'caffeine'
          ? 'coffee'
          : ['evap', 'ceiling', 'sweat', 'sweatRate'].includes(metric)
            ? 'heat'
            : cycling
              ? 'bike'
              : ['glucose', 'insulin', 'gut'].includes(metric)
                ? 'meal'
                : ['breaths', 'oxygen'].includes(metric)
                  ? 'gas'
                  : 'pulse';
    if (['stepRate', 'steps'].includes(metric)) view = 'level';
    if (showWalk) view = 'meal';
    if (topic === 'exam' || topic === 'sources') view = topic;
    const sources = S.SourceLibrary.create(l, query);
    const sourceTitle = t('문헌 찾기', 'Source finder');
    const cohorts = { ...meal, ...external };
    const breakfasts = {
      all: t('전체', 'All'),
      CF: t('시리얼', 'Cereal'),
      PB: t('빵·땅콩버터', 'Bread + PB'),
      Bar: t('에너지바', 'Bar'),
    };
    const plain = t('탄수만', 'Carbs only'),
      composed = t('구성 반영', 'With mix');
    let food = 'lunch',
      point = 2,
      anchored = false,
      cooldown = false;
    let index = cvx.protocols.reduce((at, g, i) => (g.n > cvx.protocols[at].n ? i : at), 0);
    const chip = (id, label, on) => btn('study-' + id, label, '', 'w-chip', `aria-pressed="${on}"`);
    const label = (name, note) => `<div class="w-study-name"><h3>${name}</h3><small>${note}</small></div>`;
    function table(headers, rows) {
      return `<table class="w-study-table"><thead><tr>${headers.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead>
   <tbody>${rows.map((row) => `<tr>${row.map((v, i) => (i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
    }
    const key = (a, b) => `<div class="w-study-key"><span>${a}</span><span>${b}</span></div>`;
    const stats = (items) =>
      `<div class="w-study-stats">${items.map(([label, val]) => `<div><small>${label}</small><b>${val}</b></div>`).join('')}</div>`;
    const people = (n) => n.toLocaleString(l.ko ? 'ko-KR' : 'en-US') + t('명', ' people');
    const mins = (n) => n + t('분', ' min');
    const lower = t(
      '평균 절대오차(MAE)는 작을수록 실측에 가깝습니다. 편향은 모의값에서 실측값을 뺀 평균입니다.',
      'Lower mean absolute error (MAE) indicates closer agreement. Bias is the mean of simulation minus observation.',
    );
    function bars(groups, shared = false) {
      const top = shared ? Math.max(...groups.flatMap((g) => g.slice(1, 3))) : 0;
      return `<div class="w-study-bars">${groups
        .map(([name, first, second, units]) => {
          const limit = top || Math.max(first, second);
          return `<div><strong>${name}<small>${units}</small></strong><div>${[first, second].map((v) => `<span><i style="width:${pct(v, limit)}"></i><b>${digits(v)}</b></span>`).join('')}</div></div>`;
        })
        .join('')}</div>`;
    }
    let volumeSet = 'seoul',
      airMetric = metric === 'tidal' ? 'tidal' : 'ventilation';
    const locations = {
      seoul: t('서울', 'Seoul'),
      toronto: t('토론토', 'Toronto'),
      knoxville: t('녹스빌', 'Knoxville'),
      walk: t('크라쿠프', 'Kraków'),
    };
    function airData() {
      const seoul = volumeSet === 'seoul';
      const set = S.BreathData[volumeSet];
      const choices = ['ventilation', 'tidal'];
      if (seoul) choices.push('breaths');
      const header = `<div class="w-study-switch">${Object.entries(locations)
        .map(([k, n]) => chip('loc-' + k, n, k === volumeSet))
        .join('')}</div>
      <div class="w-study-switch">${choices.map((k) => chip('air-' + k, l.name(k), airMetric === k)).join('')}</div>`;
      const units = V.unit(airMetric);
      const hunt = `<details><summary>${t('호흡량을 어떻게 계산했나요?', 'How is volume estimated?')}</summary>
      <p>${t('분당 환기량은 호흡수에 한 번의 호흡량을 곱한 값입니다. 시작값은 분당 14회, 1회 500 mL이므로 7 L/min입니다. 산소 섭취량이 늘면 추가 산소 1 L당 공기 25 L를 더합니다. 산소섭취 예비량의 65%부터는 그 비율을 최대 33까지 선형으로 높입니다. 온도와 긴장으로 늘어난 호흡은 안정 시 깊이를 사용합니다.', 'Minute ventilation equals breathing rate times tidal volume. Start with 14 breaths/min and 500 mL each, or 7 L/min. Add 25 L of air per extra litre of O₂ uptake. Above 65% of oxygen reserve the multiplier rises linearly to 33 at 100%. Extra breaths from heat and stress use resting depth.')}</p>
      ${table(
        [t('HUNT 3 · 단계', 'HUNT 3 · stage'), 'O₂ L/min', t('공기 L/min', 'Air L/min'), t('비율', 'Ratio')],
        S.BreathData.hunt.map(({ oxygen: [o], ventilation: [v] }, i) => [
          [t('남 · 1', 'M · 1'), t('여 · 1', 'F · 1'), t('남 · 최대', 'M · peak'), t('여 · 최대', 'F · peak')][i],
          o,
          v,
          digits(v / o),
        ]),
      )}
      <p>${t('Loe 등 연구의 러닝머신 집단 평균에서 비율을 계산했습니다. 이 비율을 운동 중 변화에 적용하는 것은 자체 가정입니다. 개인별 환기역치와 혈중 산소포화도는 알 수 없습니다.', 'Ratios from treadmill group means in Loe et al. Applying them to changes during exercise is a model assumption. Individual thresholds and blood oxygen saturation are unknown.')}<br>Loe 2014 · T2 · 10.1371/journal.pone.0113884 · CC BY 4.0</p></details>`;
      if (seoul) {
        const rows = set.map((x) => x[airMetric]);
        const mae = rows.reduce((s, [v, , r]) => s + Math.abs(r - v), 0) / rows.length;
        return (
          header +
          `${label(t('여성 10명 · 걷기에서 달리기까지', 'Ten women · walk to run'), t('국민대 · 입과 코로 호흡', 'Kookmin University · oronasal breathing'))}
        ${key(t('실측 평균', 'Observed mean'), t('모의값', 'Simulation'))}
        ${bars(
          rows.map(([v, , r], i) => [set[i].speed + ' km/h', v, r, units]),
          true,
        )}
        <p>${t('다섯 집단 평균의 절대오차', 'Mean absolute error across five group means')} <b>${digits(mae)} ${units}</b>. ${t('시속 11 km에서 환기량은 비슷하지만 호흡수를 낮게, 한 번의 호흡량을 크게 추정합니다.', 'At 11 km/h total ventilation is close, but breaths are too slow and too deep.')}</p>
        <details><summary>${t('실측 평균과 표준편차', 'Observed means and standard deviations')}</summary>
        ${table(
          ['km/h', t('평균 ± SD', 'Mean ± SD'), t('모의', 'Model'), t('오차', 'Error')],
          rows.map(([v, sd, r], i) => [set[i].speed, v + ' ± ' + sd, digits(r), signed(r - v)]),
        )}
        <p>${t('평균 나이 24.1세, 체중 62.7 kg과 기본 체력값을 사용했습니다. 2분마다 속도를 올린 뒤 각 구간의 끝을 비교했습니다. 경사는 0%, 시속 7 km부터 달리기로 가정했습니다. 측정 구간과 개인별 오차는 알 수 없습니다.', 'Used mean age 24.1 years and mass 62.7 kg with default fitness. Compared the end of each 2-min stage, assuming level walking then running from 7 km/h. Sampling window and individual errors are unknown.')}<br>Lee 2025 · T3 · 10.3390/ijerph22050718 · CC BY 4.0</p></details>
        ${hunt}<p>${t('3D 재현은 내 기준 설정으로 같은 10분을 다시 계산합니다.', 'Replay runs these ten minutes with your active profile.')}</p>`
        );
      }
      const score = set[airMetric];
      const info = {
        toronto: [
          t('실내 자전거 · 5분', 'Indoor cycling · 5 min'),
          t(
            '똑바로 앉은 자세의 50·100 W 변화량입니다. 호흡수 보정을 적용하지 않았습니다.',
            'Upright cycling at 50 and 100 W without breathing-rate adjustment.',
          ),
          'Bentley 2025 · 10.1113/EP092256',
        ],
        knoxville: [
          t('실내 자전거 · 6분', 'Indoor cycling · 6 min'),
          t(
            '환기량은 더글러스 백, 1회 호흡량은 K5 측정값입니다. 54건 중 1건에 모델 체력 상한이 적용됐습니다.',
            'Douglas bag ventilation and K5 tidal volume. One of 54 stages reached the model capacity limit.',
          ),
          'Crouter 2019 · 10.1371/journal.pone.0226290',
        ],
        walk: [
          t('자유 호흡 걷기 · 6분', 'Walking · 6 min'),
          t(
            '마지막 2분을 시간 가중 평균했습니다. 이 자료는 보행 호흡수식을 조정할 때도 사용했습니다.',
            'Time-weighted final two minutes. Walking frequency was adjusted on this same sample.',
          ),
          'Molina Arias 2026 · 10.58032/AGH/D5WLM0',
        ],
      }[volumeSet];
      return (
        header +
        `${label(info[0], people(score.n) + ' · ' + score.count + t('회 측정', ' measurements'))}
      <p>${t('운동 시 안정 대비 변화량', 'Change from rest during exercise')} · ${units}</p>
      ${stats([
        [t('실측 평균', 'Observed mean'), signed(score.observed)],
        [t('모의 평균', 'Modeled mean'), signed(score.predicted)],
        [t('편향', 'Bias'), signed(score.bias)],
      ])}
      ${key(t('1회 500 mL 고정', 'Fixed 500 mL'), t('호흡 깊이 변화', 'Variable depth'))}
      ${bars([[t('평균 절대오차', 'Mean absolute error'), score.fixed, score.mae, units]])}
      <p>${t('오차가 줄어든 사람', 'Lower error')} <b>${score.improved} / ${score.n}</b> · ${t('오차 차이', 'MAE change')} ${signed(score.difference)} ${units} · 95% ${t('구간', 'interval')} [${score.interval.map(digits).join(', ')}]</p>
      ${
        set.stages
          ? table(
              ['W', 'n', t('실측', 'Obs.'), t('모의', 'Model'), 'MAE'],
              set.stages.map((x) => [
                x.watts,
                x[airMetric].n,
                digits(x[airMetric].observed),
                digits(x[airMetric].predicted),
                digits(x[airMetric].mae),
              ]),
            )
          : ''
      }
      <p>${info[1]} ${t('한 사람의 모든 단계를 먼저 평균했습니다. 95% 구간은 사람 단위로 1만 번 복원 추출한 범위입니다.', 'Each person’s stages were averaged first. The 95% interval uses 10,000 paired participant resamples.')}<br>${info[2]} · CC BY 4.0</p>
      ${hunt}`
      );
    }
    function pulse() {
      const plain = cvx.profile_after_warm,
        adapt = cvx.adjusted;
      return `${label(t('경사 걷기 · 심박수 오차', 'Uphill walking · heart rate error'), 'NHANES 2003–04 · 18–49' + t('세', ' yr') + ' · ' + people(cvx.n))}
   <p>${t('처음 2분의 심박 기록을 반영했을 때, 같은 검사의 5분과 8분 심박수를 얼마나 잘 맞히는지 비교했습니다.', 'We used the first two minutes to adjust the model, then compared pulse at minutes 5 and 8 in the same test.')}</p>
   ${key(t('기본 모델', 'Base model'), t('2분 심박 반영', 'With 2-min pulse'))}
   ${bars(
     [
       [t('평균 절대오차', 'Mean absolute error'), plain.mae, adapt.mae, 'bpm'],
       [t('절대오차 90백분위', '90th percentile'), plain.p90, adapt.p90, 'bpm'],
     ],
     true,
   )}
   <div class="w-split-result"><div><span>${t('오차 감소', 'Lower error')} <b>${pct(cvx.improved, cvx.n)}</b> · ${people(cvx.improved)}</span><span>${t('오차 증가', 'Higher error')} <b>${pct(cvx.worse, cvx.n)}</b> · ${people(cvx.worse)}</span></div>
   <i style="--share:${pct(cvx.improved, cvx.n)}"></i></div>
   <p>${t('평균 오차는 줄었지만 8분 시점에는 실제보다 평균 4.98 bpm 낮게 추정했습니다. 이전에 따로 기록한 보행에서도 같은 효과가 날지는 알 수 없습니다.', 'Average error fell. At minute 8 the model still underestimated pulse by 4.98 bpm on average. A reading from a separate walk may work differently.')}</p>
   ${btn('study-tab-trial', t('경사별 보행 재현', 'Replay walking protocols'), icon('pulse') + t('경사별 보행 재현', 'Replay walking protocols') + icon('right', 15), 'w-inline w-replay')}
   <details><summary>${t('시점별 오차와 비교 기준', 'Stage errors and comparators')}</summary>
   ${table(
     [t('시점', 'Time'), 'MAE', t('보정 MAE', 'Adj. MAE'), t('보정 편향', 'Adj. bias')],
     [5, 8].map((m, i) => [mins(m), digits(plain.by_stage[i]), digits(adapt.by_stage[i]), signed(adapt.bias[i])]),
   )}
   <p>${lower}</p>
   <p>${t('비운동 체력 추정치와 실제 경사를 쓴 2·5·8분 MAE는 ', 'MAE at 2, 5 and 8 min with actual grade and pretest fitness was ')}${digits(cvx.profile.mae)} bpm.
   ${t('경사를 0%로 두면 ', 'Assuming level walking gave ')}${digits(cvx.level.mae)} bpm.
   ${t('1999–2002년 성인 2,423명으로 조정한 뒤 다른 조사 차수의 검사 완주자만 평가했습니다. 초기 반응이 다음 운동 강도에 영향을 줄 수 있습니다. 인구 통계용 가중치를 쓰지 않았습니다.', 'Developed on 2,423 adults in 1999–2002, evaluated on completers from a later cycle. Warm-up response can affect the next workload. The analysis is unweighted.')}</p></details>`;
    }

    // Draw an equally spaced time series. The study's point estimates remain
    // discrete, with whiskers only where empirical quartiles are available.
    function chart(series, observations, ticks, lo, hi, highlight, hint, alternative) {
      const end = series.length - 1;
      const y = (v) => (100 * (hi - v)) / (hi - lo);
      const curve = (values) =>
        values.map((v, i) => ((i * 500) / end).toFixed(3) + ',' + y(v).toFixed(3)).join(' ');
      const path = curve(series);
      return `<div class="w-study-chart" role="img" aria-label="${hint}">
   <svg preserveAspectRatio="none" viewBox="0 0 500 100" aria-hidden="true">
   <path d="M0 0H500 M0 50H500 M0 100H500" stroke="#335062" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" />
   <polygon points="0,100 ${path} 500,100" fill="#65e6cb" opacity=".07"/>
   <polyline points="${path}" fill="none" stroke="#70e6cc" stroke-width="2.3" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
   ${alternative ? `<polyline points="${curve(alternative)}" fill="none" stroke="#c4a5ff" stroke-dasharray="6 3" stroke-width="2.3" vector-effect="non-scaling-stroke" stroke-linejoin="round" />` : ''}
   </svg>
   ${[hi, (hi + lo) / 2, lo].map((v) => `<span style="top:${y(v)}%">${v}</span>`).join('')}
   ${ticks.map(([m, tag]) => `<small style="left:${pct(m, end)}">${tag}</small>`).join('')}
   ${observations
     .map(
       ([m, val, min, max]) => `<div data-study-tick="${m}" style="left:${pct(m, end)}">
    ${m === highlight ? `<em></em><b style="top:${y(series[m])}%"></b>` : ''}
    ${m === highlight && alternative ? `<s style="top:${y(alternative[m])}%"></s>` : ''}
    ${min === undefined ? '' : `<i style="top:${y(max)}%;height:${y(min) - y(max)}%"></i>`}
    <u title="${val}" style="top:${y(val)}%"></u>
   </div>`,
     )
     .join('')}
  </div>`;
    }
    // The two summaries sort test 5 before test 4. Match actual settings
    // instead of the displayed position. The paired sample differs.
    function recoveryLink(walk, metric) {
      const id = Object.keys(S.CooldownData?.groups ?? {}).find((k) => {
        const p = S.CooldownModel.protocol(Number(k));
        return walk.grade.every((v, j) => p.grades[j] === v && Math.abs(p.speeds[j] - walk.speed[j]) < 0.0051);
      });
      if (!id) return '';
      const title = t('같은 부하의 별도 표본에서 50초 보정', '50 s update in a separate sample at this load');
      return btn('cooldown', title, icon('pulse', 14) + title, 'w-inline', `data-protocol="${id}" data-metric="${metric}"`);
    }
    const protocolPicker = () => `<div class="w-study-side">
       <div class="w-study-switch">${chip('incline', t('경사 걷기', 'Incline'), !cooldown)}${chip('cooldown', t('운동 후 회복', 'Recovery'), cooldown)}</div>
       ${chip('anchor', t('2분 심박 반영', 'Use 2-min pulse'), anchored)}
       ${cooldown ? recoveryLink(cvx.protocols[index], 'hr') : ''}
    </div>
    <div class="w-study-switch"><b>${t('최종 경사', 'Final grade')}</b>${cvx.protocols.map((g, i) => chip('protocol-' + i, g.grade[2] + '%', index === i)).join('')}</div>`;
    let pressureIndex = systolic.protocols.reduce((at, g, i) => (g.n > systolic.protocols[at].n ? i : at), 0);
    let bpTab = 'curve',
      bpCool = false;
    function pressureData() {
      const { vsTen: check, active, warm, diastolic, groups, protocols } = systolic;
      const g = protocols[pressureIndex];
      const tabs = `<div class="w-study-switch">${chip('bp-curve', t('걷기·회복', 'Walk & recovery'), bpTab === 'curve')}${chip('bp-errors', t('검증 오차', 'Errors'), bpTab === 'errors')}${chip('bp-rest', t('이완기 실측', 'Diastolic'), bpTab === 'rest')}</div>`;
      const note = t('mmHg · 18–49세', 'mmHg · ages 18–49');
      const title = (text, n) => label(text, `NHANES 2003–04 · ${people(n)}`) + tabs;
      const mean = t('실측 평균', 'Observed mean'),
        estimate = t('모의 평균', 'Model mean');
      const points = [0, 2, 5, 8, 9, 10];
      const stage = (m) => (m ? mins(m) : t('안정', 'Rest'));
      if (bpTab === 'rest') {
        return (
          title(t('이완기 혈압의 실제 분포', 'Observed diastolic pressure'), diastolic.n) +
          `<p>${note} · ${t('운동 전과 운동 중 평균이 비슷해도 개인차가 큽니다. 이완기압은 비교 자료로만 제공합니다.', 'Similar means before and during exercise conceal substantial individual variation. Diastolic pressure is shown only as observed data.')}</p>
        ${table(
          [t('시점', 'Time'), mean, t('표준편차', 'SD'), t('안정값 유지 시 MAE', 'Rest-only MAE')],
          diastolic.mean.map((v, i) => [
            stage(points[i]),
            digits(v),
            digits(diastolic.sd[i]),
            i ? digits(diastolic.unchanged[i - 1]) : '—',
          ]),
        )}
        <p>${t('마지막 열은 각자 앉아서 잰 이완기압을 운동 중에도 그대로 적용했을 때의 평균 절대오차입니다.', 'The last column shows mean absolute error when carrying each person’s seated diastolic reading forward through exercise.')}</p>`
        );
      }
      if (bpTab === 'errors') {
        const bySex = Object.entries({
          male: t('남성', 'Male'),
          female: t('여성', 'Female'),
          younger: t('18–34세', '18–34 yr'),
          older: t('35–49세', '35–49 yr'),
        });
        const pair = (id, entry) => [
          id,
          digits(entry.ref),
          digits(entry.mae),
          signed(entry.difference) + '<br><small>[' + entry.interval.map(digits).join(', ') + ']</small>',
        ];
        return (
          title(t('다른 조사 기간에서 검증', 'Tested in a later survey cycle'), check.n) +
          `<p>${note} · ${t('1999–2002년 자료에서 식을 정한 뒤 2003–04년 혈압 자료를 대조했습니다. 조건을 충족한 1,107명 중 840명이 세 단계 측정을 마쳤습니다.', 'The equation was fixed using 1999–2002 data before testing 2003–04 pressure outcomes. Of 1,107 eligible participants, 840 had all three exercise readings.')}</p>
        ${stats([
          ['MAE', digits(check.mae)],
          [t('편향', 'Bias'), signed(check.bias)],
          [t('절대오차 90백분위', 'P90 absolute error'), digits(check.p90)],
        ])}
        <p>${lower}</p>
        ${table(
          [
            t('비교 조건', 'Comparison'),
            t('기존', 'Ref.'),
            t('변경', 'Model'),
            t('차이 [95% 구간]', 'Δ [95% interval]'),
          ],
          [
            pair(t('10 mmHg/MET 식', '10 mmHg/MET rule'), check),
            pair(t('경사 무시', 'Ignore grade'), systolic.vsLevel),
            pair(t('안정값 유지', 'Rest only'), systolic.vsRest),
            pair(t('회복 중 정지 가정', 'Assume a stop'), active),
            pair(t('2분 보정 전', 'Before 2-min update'), warm),
          ],
        )}
        <p>${t(
          '첫 세 줄은 2·5·8분의 MAE입니다. 회복은 809명의 9·10분에서 멈춘 것으로 가정했을 때와 천천히 계속 걸었을 때를 비교했습니다. 대괄호는 사람 단위로 5,000번 재표집한 차이의 95% 구간입니다.',
          'The first three rows compare MAE at 2, 5 and 8 min. Recovery compares an assumed stop with slow walking at 9 and 10 min in 809 people. Brackets show paired 95% intervals from 5,000 participant resamples.',
        )}</p>
        <p>${t(
          '마지막 줄은 같은 검사에서 2분 오차의 40%를 최대 ±12 mmHg만큼 반영한 결과입니다. 5·8분만 평가해 840명 중 390명에서 개선됐습니다. 시나리오에는 이 보정을 쓰지 않습니다.',
          'The last row adds 40% of the same test’s warm-up residual, limited to ±12 mmHg. Scoring only minutes 5 and 8, 390 of 840 participants improved. Scenarios omit this adjustment.',
        )}</p>
        ${table(
          [t('부분집단', 'Subgroup'), 'n', t('편향', 'Bias'), 'MAE'],
          bySex.map(([k, v]) => [v, groups[k][0], signed(groups[k][1]), digits(groups[k][2])]),
        )}
        <p>${t(`프레이밍햄 자녀 세대 1,231명과 별도로 비교했습니다. 집단 평균을 입력한 수축기압은 첫 방문(평균 39세)에서 ${signed(systolic.framinghamDifferences[0])}, 약 20년 뒤 재검사에서 ${signed(systolic.framinghamDifferences[1])} mmHg 높았습니다. 두 단계의 운동만 재현했고 준비 운동을 생략했습니다. 개인별 오차는 알 수 없습니다.`, `Separate comparison with 1,231 Framingham Offspring participants. At the group means the model was ${signed(systolic.framinghamDifferences[0])} mmHg above the first visit (mean age 39) and ${signed(systolic.framinghamDifferences[1])} mmHg above the repeat about 20 years later. We replayed two stages without the unspecified warm-up. Individual errors are unknown.`)} <small>Spartano et al. 2016 · 10.1161/JAHA.115.002821</small></p>
        <p>${t('표본 선택과 혈압계 차이가 결과에 영향을 줄 수 있습니다. 국민 전체를 대표하는 추정치나 개인의 진단 기준으로 쓸 수 없습니다.', 'Selection and measurement methods can affect these results. They cannot establish population norms or predict a clinical reading.')}</p>`
        );
      }
      const high = g.mean.some((v, i) => v + g.sd[i] > 210) ? 240 : 220;
      const rows = g.mean.map((v, i) => [points[i], v, v - g.sd[i], v + g.sd[i]]);
      return (
        title(t('걷기에 따른 수축기압', 'Systolic pressure during walking'), g.n) +
        `<div class="w-study-switch"><b>${t('최종 경사', 'Final grade')}</b>${protocols.map((p, i) => chip('bp-group-' + i, p.grade[2] + '%', pressureIndex === i)).join('')}</div>
       <div class="w-study-side">${key(mean, estimate)}<small>${note}</small></div>
       ${chart(
         g.predicted,
         rows,
         points.map((m) => [m, m]),
         80,
         high,
         undefined,
         t(
           '수축기압을 분 단위로 표시합니다. 아래 표에 수치가 있습니다.',
           'Systolic pressure by minute. Numbers in table.',
         ),
       )}
       <p>${t('점과 세로선은 실측 평균 ± 표준편차입니다. 선은 참여자별로 앉아서 잰 수축기압에서 출발한 모의값의 평균입니다.', 'Dots and whiskers show the observed mean ± SD. The curve averages individual simulations starting from each person’s seated pressure.')}</p>
       ${table(
         [t('시점', 'Time'), mean, estimate, t('개인별 MAE', 'MAE')],
         points.map((m, i) => [stage(m), digits(g.mean[i]), digits(g.predicted[m]), m ? digits(g.mae[i]) : '—']),
       )}
       <p>${t('집단 평균이 가까워도 개인의 오차는 클 수 있습니다. 표의 마지막 열은 개인별 절대오차의 평균입니다.', 'Similar group means can hide large individual errors. MAE averages the absolute errors across people.')}</p>
       <div class="w-study-switch">${chip('bp-incline', t('경사와 평지 비교', 'Incline vs level'), !bpCool)}${chip('bp-cool', t('걷기와 정지 비교', 'Walk vs stop'), bpCool)}</div>
       ${bpCool ? recoveryLink(g, 'sbp') : ''}
       <p>${t('속도와 경사', 'Speed and grade')} · ${g.speed.map((v, i) => v.toFixed(2) + ' km/h (' + g.grade[i] + '%)').join(' → ')} · ${t('각각 2·3·3분. 회복할 때는 평지에서 3.22 km/h로 2분 더 걷습니다.', '2, 3 and 3 min. Recovery adds 2 min of level walking at 3.22 km/h.')}</p>
       <p>${t('3D는 내 기준값으로 재계산합니다. 18–49세의 짧은 걷기만 검증했습니다. 멈춘 뒤 수치와 장시간 운동은 외삽입니다.', '3D replay uses your baseline. Testing covered short walks at ages 18–49. Passive recovery and long bouts are extrapolations.')}</p>`
      );
    }
    function recovery(g, subject) {
      const score = cvx.recovery;
      const times = [0, ...score.seconds.map((s) => s / 60)];
      const points = g.recovery.quartiles.map(([lo, val, hi], i) => [times[i], val, lo, hi]);
      const work = workload(g, true);
      const simulate = (schedule) => Array.from(D.plan(subject, schedule, 10).data.hr.slice(8));
      const active = simulate(work.events),
        stopped = simulate(work.pinned);
      const sample = (a, i) => (i ? ((a[i - 1] + 5 * a[i]) / 6).toFixed(1) : a[0].toFixed(1));
      const resume = t('회복 보행', 'Walking'),
        stop = t('정지 가정', 'If stopped');
      return `${label(t('오르막 운동 후 심박수', 'Pulse after the climb'), 'NHANES 2003–04 · ' + people(g.recovery.n))}
      ${protocolPicker()}
      <p>${t('8분간 경사 걷기 후 평지에서 3.22 km/h로 2분 더 걸었습니다. 보라색 점선은 종료 직후 멈췄을 때의 가정입니다.', 'After 8 minutes of staged walking, participants walked another 2 minutes at 3.22 km/h on level ground. The purple dashed line models an immediate stop.')}</p>
      <div class="w-study-key"><span>${t('실측 중앙값', 'Median')}</span><span>${resume}</span><span>${stop}</span></div>
      ${chart(
        active,
        points,
        [
          [0, t('종료', 'End')],
          [1, '60 s'],
          [2, '120 s'],
        ],
        60,
        180,
        undefined,
        t('운동 후 심박수. 단위 bpm.', 'Recovery pulse, bpm.'),
        stopped,
      )}
      ${table(
        ['bpm', t('실측', 'Obs.'), resume, stop],
        points.map((row, i) => [
          i ? score.seconds[i - 1] + ' s' : t('종료', 'End'),
          row[1],
          sample(active, i),
          sample(stopped, i),
        ]),
      )}
      <p>${t('점은 2분간 회복 보행을 마친 참여자의 중앙값입니다. 선은 해당 경사 그룹의 대표 조건으로 계산한 예시입니다. 매분 50초에 기록한 심박수와 비교하려고 1분 간격의 모의값을 보간했습니다.', 'Dots represent participants with two complete recovery minutes. Lines use a synthetic profile from the full workload group. Simulations are interpolated to each 50-second capture.')}</p>
      ${label(t('회복기 오차', 'Recovery error'), '2003–04 · ' + people(score.n))}
      ${table(
        ['MAE · bpm', '50 s', '110 s', t('전체', 'Both')],
        [
          [stop, score.stop],
          [resume, score.moving],
          [t('2분 값 반영', 'Adjusted'), score.adjusted],
        ].map(([label, v]) => [label, ...v.stage_mae.map(digits), digits(v.mae)]),
      )}
      <p>${t('이 오차는 모든 경사 그룹을 합쳐 같은 보행 측정값에 대해 계산했습니다. 정지 후의 실측 자료는 없습니다. 첫 2분 심박을 반영하면 110초 오차는 줄었으나 50초 오차는 소폭 늘었습니다.', 'Errors pool all workloads against the same walking data. There were no observations after an immediate stop. Warm-up adjustment improved the 110-second error and slightly increased the 50-second error.')}</p>
      <small>${t('3D 비교는 현재 프로필로 걷기와 정지를 재현합니다.', '3D replay compares both schedules with your current profile.')} CDC/NCHS · Cardiovascular Fitness Procedures Manual 3.9.10, App. J</small>`;
    }
    function trial() {
      const g = cvx.protocols[index],
        q = g.quartiles;
      const subject = { age: g.age, fitness: g.fitness, hr: q[0][1] };
      if (anchored) subject.walkReading = { speed: g.speed[0], slope: g.grade[0], pulse: q[1][1] };
      if (cooldown) return recovery(g, subject);
      const y = Array.from(D.plan(subject, workload(g).events, 8).data.hr);
      const times = [0, 2, 5, 8],
        obs = q.map(([min, v, max], i) => [times[i], v, min, max]);
      return `${label(t('같은 경사에서 걸은 사람들', 'Matched treadmill workloads'), 'NHANES 2003–04 · ' + people(g.n))}
   ${protocolPicker()}
   <p>${t('이 집단의 나이·맥박·추정 체력 중앙값을 합친 가상 사례입니다. 세로선은 관측값의 가운데 50%입니다.', 'A synthetic case using group medians for age, pulse and estimated fitness. Whiskers cover the middle 50% of observations.')}</p>
   <div class="w-study-side">${key(t('실측 중앙값', 'Observed median'), t('모의 심박수', 'Simulated pulse'))}</div>
   ${chart(
     y,
     obs,
     times.map((m) => [m, mins(m)]),
     40,
     200,
     undefined,
     t('아래 표에 시점별 심박수가 있습니다.', 'Stage pulse values appear in the table below.'),
   )}
   ${table(
     [t('종료', 'End'), 'km/h', t('경사', 'Grade'), t('실측', 'Obs.'), t('모의', 'Sim.')],
     times.map((m, i) => [
       m ? mins(m) : t('안정', 'Rest'),
       m ? g.speed[i - 1] : '–',
       m ? g.grade[i - 1] + '%' : '–',
       q[i][1],
       y[m].toFixed(1),
     ]),
   )}
   <p>${t('심박수 단위는 bpm입니다. 같은 속도와 경사를 쓴 60명 이상 집단만 표시합니다.', 'Pulse in bpm. Includes groups of at least 60 with the same speeds and slopes.')}
   ${anchored ? t('2분 값은 모형 입력에 썼습니다.', 'The 2-minute reading is an input.') : ''}</p>
   <p>${t('현재 기준 설정에 표의 속도와 경사만 적용합니다. 기존 조건과 비교 기준은 실행 취소로 복원할 수 있습니다.', 'Only speeds and grades transfer to your own profile. Undo restores the previous schedule and comparison.')}</p>`;
    }
    const examStudy = S.ExamStudy.create({ l, chip, label, stats, table });
    const levelStudy = S.LevelStudy.create({ l, chip, label, stats, table, chart, metric });
    const walkStudy = S.MealWalk.create({ t, chip, table, stats, chart, key, mins });
    function meals() {
      const methodSwitch = `<div class="w-study-switch">${chip('cg', t('개발 자료', 'Development'), !showWalk && !Object.hasOwn(external, food))}${chip('external', t('별도 연구', 'Separate study'), !showWalk && Object.hasOwn(external, food))}${chip('postmeal', t('식후 걷기', 'After walking'), showWalk)}</div>`;
      if (showWalk)
        return (
          label(t('아침 식사 후 30분 걷기', 'A 30-minute walk after breakfast'), 'Bellini et al. · 09:00') +
          methodSwitch +
          walkStudy.study()
        );
      const m = cohorts[food],
        separate = Object.hasOwn(external, food);
      const desc = t('식사 후 경과 시간', 'Minutes after meal');
      const recipe = m.recipe;
      const recipeNames = {
        CF: t('시리얼·우유·건포도', 'Cereal, milk and raisins'),
        PB: t('빵·땅콩버터', 'Bread and peanut butter'),
        Bar: t('에너지바', 'Energy bar'),
      };
      const origin = separate ? 'Hall et al.' : 'CGMacros';
      const filters = separate ? breakfasts : { lunch: t('점심', 'Lunch'), breakfast: t('아침', 'Breakfast') };
      return `${label(t('식후 혈당 변화량', 'Post-meal glucose change'), origin + ' · ' + people(m.participants) + ' · ' + m.meals + t('끼', ' meals'))}
      ${methodSwitch}
      <div class="w-study-side"><div class="w-study-switch">${Object.entries(filters)
        .map(([id, n]) => chip(id, n, id === food))
        .join('')}</div>
      <div class="w-study-key"><span>${t('센서', 'Sensor')}</span><span>${plain}</span><span>${composed}</span></div></div>
      ${chart(
        m.predicted_delta_mg_dl,
        m.observed_delta_mg_dl.map((v, i) => [i, v]),
        m.minutes.map((n, i) => [i, n]).filter(([i]) => [0, 2, 4, 6, 7].includes(i)),
        -5,
        45,
        point,
        t('식후 경과 분에 따른 참여자 평균 변화량. 단위 mg/dL.', 'Mean change in mg/dL by minute after meal.'),
        m.mixed_delta_mg_dl,
      )}
      <input type="range" id="w-meal-tick" min="0" max="7" value="${point}" aria-label="${desc}" aria-valuetext="${mins(m.minutes[point])}">
      <div id="w-meal-compare" aria-live="polite">${mealPoint()}</div>
      ${
        recipe
          ? `<div class="w-meal-recipe"><b>${recipeNames[food]}</b> · GI 65<br>${
              l.name('meal') +
              ' ' +
              recipe.amount +
              ' g · ' +
              Object.keys(D.ingredients)
                .map((k) => l.name(k) + ' ' + recipe[k] + ' g')
                .join(' · ')
            }<p>${t('3D 비교는 현재 프로필과 시작 시각에 이 식사를 넣고, 같은 탄수화물만 입력한 경우를 기준으로 설정합니다.', 'Replay uses your current profile and start time, with the same carbohydrate alone as reference.')}</p></div>`
          : ''
      }
      ${table(
        ['mg/dL', 'MAE', t('편향', 'Bias')],
        [
          [plain, digits(m.mae_mg_dl), signed(m.bias_mg_dl)],
          [composed, digits(m.mixed_mae_mg_dl), signed(m.mixed_bias_mg_dl)],
          [t('무변화', 'Flat'), digits(m.flat_mae_mg_dl), '—'],
        ],
      )}
      ${
        separate
          ? `<p><strong>${t('MAE 차이', 'MAE difference')} ${signed(m.difference_mg_dl)} mg/dL</strong> · ${t('참여자 재표집 95% 구간', '95% participant bootstrap interval')} ${signed(m.paired_interval[0])} – ${signed(m.paired_interval[1])}</p>
      <p>${t('별도 연구 120끼를 비교했습니다. 오차 차이의 구간에 0이 포함되며 음식에 따라 결과가 달랐습니다. 모든 사람의 가정은 72 kg, 시작 혈당 90 mg/dL, 오전 8시, GI 65로 같습니다.', 'In 120 meals from another study, the interval included zero. Results varied by food. Assumptions for everyone were 72 kg, 90 mg/dL, 08:00 and GI 65.')}</p>
      <small>Hall et al. · PLOS Biology (2018) · 10.1371/journal.pbio.2005143 · S5 Table, S6 Data · CC BY 4.0</small>`
          : `<p>${t('같은 사람들의 아침과 점심으로 성분 효과를 조정했습니다. 다른 참여자의 결과는 별도 연구 탭에서 확인하세요.', 'Composition parameters used breakfast and lunch in the same people. See Separate study for a different cohort.')}</p>`
      }
      <p>${lower} ${t('참여자마다 같은 가중치를 줬습니다. 센서 지연은 보정하지 않았습니다.', 'Participants receive equal weight. No adjustment for sensor lag.')}</p>`;
    }
    function mealPoint() {
      const m = cohorts[food];
      return stats([
        ['mg/dL', mins(m.minutes[point])],
        [t('실측', 'Observed'), signed(m.observed_delta_mg_dl[point])],
        [plain, signed(m.predicted_delta_mg_dl[point])],
        [composed, signed(m.mixed_delta_mg_dl[point])],
      ]);
    }

    function heatTabs() {
      return `<div class="w-study-switch">
        ${chip('heat-flux', t('증발 냉각 필요량', 'Cooling demand'), heatView === 'flux')}
        ${chip('heat-loss', t('땀 손실 추정', 'Sweat loss'), heatView === 'loss')}
        ${chip('heat-pair', t('발한 모델 비교', 'Sweat models'), heatView === 'pair')}
        ${chip('heat-walk', t('건조·다습', 'Dry vs humid'), heatView === 'walk')}</div>`;
    }
    function sweatMethods() {
      const walk = heatView === 'walk';
      const study = t('연구', 'Study'),
        rule = t('기본', 'Standard'),
        lag = t('열수지', 'Heat balance');
      const { base, lagged, linear } = cooling;
      const row = (title, obs, a, b) => [title, digits(obs), digits(a), digits(b)];
      const source = walk
        ? 'Bartman et al. (2024) · 10.1080/23328940.2024.2384185'
        : 'Peel et al. (2022) · 10.1371/journal.pone.0278652 · CC BY 4.0';
      const title = walk
        ? t('같은 습구흑구온도에서 걷기', 'Walking at matched WBGT')
        : t('2시간 누적 손실량 비교', 'Two-hour fluid loss');
      const header =
        label(title, walk ? people(12) + ' · 2 × 90 min' : people(lagged.n) + ' · 18 × 120 min') + heatTabs();
      const help = t(
        '실험 전후 체중 차이 1 g을 1 mL로 가정합니다. 호흡 등으로 줄어든 무게도 포함될 수 있습니다. 모델은 운동과 더위로 늘어난 땀만 추정합니다.',
        'We treat one gram of mass lost as 1 mL. Respiration can contribute to mass loss. Models estimate additional sweating from activity and heat.',
      );
      const sourceLine = `<p>${help}</p><p class="w-study-source">${source}</p>`;
      if (walk) {
        const [dry, humid] = hotWalk;
        const ambient = (r) => r.temperature + '°C · ' + r.humidity + '%';
        return (
          header +
          `<p>${t('12명이 27.8°C의 같은 습구흑구온도에서 5.4 km/h, 경사 4.8%로 걸었습니다. 기온과 습도를 달리한 두 방문의 평균값을 비교합니다.', '12 adults walked at a mean of 5.4 km/h and 4.8% grade at a wet bulb globe temperature of 27.8°C. Values are means across two visits with different air temperatures and humidities.')}</p>
          ${key(study + ' · mL', lag + ' · mL')}
          ${bars(
            hotWalk.map((r) => [r.temperature + '°C', r.observed, r.visit.lagged, r.humidity + '% RH']),
            true,
          )}
          ${table(
            ['mL', study, rule, lag],
            hotWalk.map((r) => row(ambient(r), r.observed, r.visit.base, r.visit.lagged)),
          )}
          <p>${t('건조와 다습 환경의 평균 손실량 차이는 연구에서', 'Mean dry minus humid difference in the study was')} ${digits(dry.observed - humid.observed)} mL · ${lag} ${digits(dry.visit.lagged - humid.visit.lagged)} mL.</p>
          <p class="w-notice">${t('다습 환경에서 열수지 방식도 평균', 'In the humid trial, heat balance overestimated the mean by')} ${signed(humid.visit.lagged - humid.observed)} mL${t(' 높았습니다. 개인별 오차는 알 수 없습니다.', '. Individual errors are unavailable.')}</p>
          <p>${t('실험실 대기 32분과 걷기 90분을 합쳤습니다. 걷기 중 열전달 계수에 맞춰 유효 풍속을 0.866 m/s로 가정했습니다. 내 설정으로 비교하면 두 환경 모두 열수지 발한을 켭니다.', 'Includes 32 min of rest and 90 min walking. Equivalent air speed of 0.866 m/s approximates the study’s walking heat transfer. Replay enables heat-based sweat in both environments.')}</p>` +
          sourceLine
        );
      }
      return (
        header +
        `<p>${t('기본은 운동 강도와 기온을 사용합니다. 열수지 방식은 증발에 필요한 열량과 환경의 증발 한도에 맞춰 분비 속도가 서서히 변한다고 가정합니다.', 'The standard rule uses temperature and activity. The alternative lets secretion change gradually in response to cooling demand and evaporation capacity.')}</p>
        ${key(study + ' · mL', lag + ' · mL')}
        ${bars(
          lagged.intervals.map((item, i) => [
            mins(i * 30 + '–' + (i + 1) * 30),
            item.observed,
            item.model,
            i ? heat.stages[i].power + ' W' : t('휴식', 'Rest'),
          ]),
          true,
        )}
        ${table(
          ['mL', study, rule, lag],
          [
            row(t('2시간 평균', '2 h mean'), base.total.observed, base.total.model, lagged.total.model),
            [t('평균 절대오차', 'MAE'), '—', digits(base.total.mae), digits(lagged.total.mae)],
            [t('편향', 'Bias'), '—', signed(base.total.bias), signed(lagged.total.bias)],
          ],
        )}
        <p>${t('두 방문의 평균 오차가 줄어든 인원', 'Smaller mean error across visits')} ${lagged.improved}/${lagged.n} · ΔMAE ${signed(lagged.difference)} mL · ${t('참여자 단위 부트스트랩 95% 구간', 'Participant bootstrap 95% interval')} [${lagged.interval.map(digits).join(', ')}] mL.</p>
        <p>${t('세 번째 방법인 선형 근사식의 MAE는', 'A third linear approximation gave an MAE of')} ${digits(linear.total.mae)} mL. ${t('이 결과는 소규모 재분석입니다. 수분 섭취량 판단에는 쓸 수 없습니다.', 'This exploratory study is small. Do not use these values to plan drinking.')}</p>
        <p>${t('같은 운동·기온에 내 설정을 적용합니다. A는 기본, B는 열수지 발한입니다. 실행 취소로 복원할 수 있습니다.', 'Replay keeps your other inputs and applies the same schedule to both. A uses standard sweat, B uses heat balance. Undo restores the previous setup.')}</p>` +
        sourceLine
      );
    }
    function chamberData() {
      if (heatView === 'walk' || heatView === 'pair') return sweatMethods();
      const showSweat = heatView === 'loss';
      const k = showSweat ? 'sweat' : 'required';
      const from = showSweat ? 0 : 1;
      const rows = heat.stages.slice(from);
      const stat = heat[k];
      const study = t('연구', 'Study'),
        model = t('모의', 'Model');
      const units = showSweat ? 'mL' : 'W';
      const condition = (i) => mins((i + from) * 30 + '–' + (i + from + 1) * 30);
      const s = heat.totalSweat;
      return (
        label(
          t('고온 환경에서 자전거 타기', 'Cycling in a hot chamber'),
          people(heat.n) + ' · ' + heat.sessions + t('회 실험', ' visits'),
        ) +
        `${heatTabs()}
        <p>${showSweat ? t('실험의 체중 변화 기반 손실량(g)을 1 g ≈ 1 mL로 두고, 모형의 구간별 추가 발한량과 대조했습니다.', 'Compared changes in body mass in grams (1 g ≈ 1 mL) with simulated extra sweat over each interval.') : t('연구진이 호흡가스와 피부 온도 등을 이용해 계산한 필요량을 운동 출력과 환경만으로 추정한 값과 대조했습니다. 두 방법은 일부 공식을 공유합니다.', 'Compared estimates from workload and exposure with study calculations based on gas exchange and skin temperature. Both methods share equations.')}</p>
        ${key(study + ' · ' + units, model + ' · ' + units)}
        ${bars(
          rows.map((r, i) => [
            condition(i),
            r[k].observed,
            r[k].model,
            r.power ? r.power + ' W' : t('휴식', 'Rest'),
          ]),
          true,
        )}
        ${stats([
          ['MAE', digits(stat.mae) + ' ' + units],
          [t('편향', 'Bias'), signed(stat.bias) + ' ' + units],
          [t('구간 수', 'Intervals'), String(heat.sessions * rows.length)],
        ])}
        ${
          showSweat
            ? `<p class="w-notice">${t('2시간 합계의 평균은 연구', 'Two-hour means · study')} ${digits(s.observed)} mL · ${model} ${digits(s.model)} mL · ${t('편향', 'bias')} ${signed(s.bias)} mL. ${t('모형이 과대 추정했습니다. 수분 섭취 기준으로 쓰지 마세요.', 'The model overestimated losses. Do not use for fluid replacement.')}</p>`
            : `<p>${t('모든 대사열이 증발로 빠져나간다고 가정하면 MAE는', 'Assuming all produced heat had to evaporate gave an MAE of')} ${digits(heat.unadjusted.mae)} W. ${t('두 방법의 MAE 차이', 'Paired MAE change')} ${signed(heat.paired)} W · ${t('참여자 단위 부트스트랩 95% 구간', '95% participant bootstrap interval')} [${heat.interval.map(digits).join(', ')}] W.</p>`
        }
        <p>${t('12명 중 두 번 모두 세 단계를 마치고 출력 범위가 맞는 9명입니다. 각 구간의 평균 기온·습도와 기계 출력, 구간 사이 물 200 mL를 현재 설정에 적용해 같은 일정의 22°C 조건과 비교합니다.', '9 of 12 people completed both trials within supported power levels. Replay uses stage means and 200 mL of water between stages with your profile. The reference uses the same activity at 22°C and 50% RH.')}</p>
        <p class="w-study-source">Peel et al. (2022) · S1 Data · DOI 10.1371/journal.pone.0278652 · CC BY 4.0</p>`
      );
    }
    function cyclingData() {
      const groups = `<div class="w-study-switch">
        ${chip('knoxville', t('녹스빌 · 개인별 측정', 'Knoxville · individual'), !cadence)}
        ${chip('stockholm', t('스톡홀름 · 집단 평균', 'Stockholm · groups'), cadence)}
        </div>`;
      const powers = `<div class="w-study-switch"><b>${t('3D에 적용할 출력', 'Power for 3D')}</b>
        ${[50, 100, 150, 200]
          .filter((w) => !cadence || w <= 150)
          .map((w) => chip('power-' + w, w + ' W', power === w))
          .join('')}</div>`;
      if (cadence) {
        const s = ergometer.stockholm;
        const plain = t('출력만', 'Power only'),
          rpm = t('회전수 반영', 'With cadence');
        return (
          groups +
          label(
            t('50 rpm으로 페달을 밟을 때', 'Cycling at 50 rpm'),
            t('통근자 19명 · L/min', '19 commuters · L/min'),
          ) +
          `<p>${t('고정 출력 두 단계씩, 두 집단의 산소 섭취량을 비교합니다. 실측은 검사와 재검사의 평균입니다. 각 집단의 평균 체중을 적용했습니다.', 'Oxygen uptake at two fixed workloads per group. Observations average both visits. Estimates use the reported group mass.')}</p>
          ${table(
            [t('체중 · 인원', 'Mass · n'), t('출력', 'Power'), t('실측', 'Observed'), plain, '50 rpm'],
            s.stages.map((row) => [
              row.kg + ' kg · ' + row.n,
              row.watts + ' W',
              ((row.test + row.retest) / 2).toFixed(3),
              row.power.toFixed(3),
              row.cadence.toFixed(3),
            ]),
          )}
          ${label(t('네 집단·부하 조합의 평균 절대 차이', 'Mean absolute difference across four group means'), 'L/min')}
          ${stats([
            [t('고정 출력', 'Fixed power'), '50–150 W'],
            [plain, s.power.mae.toFixed(3)],
            [rpm, s.cadence.mae.toFixed(3)],
          ])}
          <small>${t('참가자별 오차를 알 수 없습니다. 다른 회전수나 체력에서도 개선된다는 근거는 아닙니다.', 'These averages cannot establish individual error or improvement at other cadences or fitness levels.')}</small>
          ${powers}
          <p>${t('현재 프로필로 6분간 같은 출력을 유지합니다. 회전수 50 rpm을 넣은 경우와 회전수를 모르는 경우를 비교합니다.', 'Replay six minutes at equal power on the current profile. Compare the 50 rpm estimate with the power-only estimate.')}</p>
          <small>Schantz et al. 2019 · 10.1371/journal.pone.0219741 · CC BY 4.0 · ${t('표 1·3 재계산', 'adapted Tables 1 & 3')}</small>`
        );
      }
      const k = ergometer.knoxville;
      const rf = measure === 'breaths';
      const units = rf ? '/min' : 'L/min';
      const results = {
        demand: t('산소 요구량', 'O₂ demand'),
        minute6: t('6분 산소 섭취량', '6-min O₂ uptake'),
        breaths: t('호흡수 변화', 'Δ breathing rate'),
      };
      const rows = k.stages,
        selected = rows.findIndex((row) => row.watts === power),
        signal = k[measure];
      const observed = t('실측', 'Observed'),
        modeled = t('모의', 'Model');
      const fmt = (x) => x.toFixed(rf ? 2 : 3).replace('-', '−');
      const summary =
        measure === 'demand'
          ? t(
              '운동 중 직접 모은 날숨으로 측정한 산소 섭취량과 출력·체중으로 계산한 정상 상태의 산소 요구량을 비교합니다.',
              'Compare measured Douglas bag oxygen uptake with steady demand from power and body mass.',
            )
          : measure === 'minute6'
            ? t(
                '6분째 추정값입니다. 기본 최대 산소 섭취량 44 mL/kg/min을 가정했습니다. 운동 구간 1개에서 상한을 적용했습니다.',
                'Six-minute estimates assume a fitness of 44 mL/kg/min. The oxygen reserve cap applied in one stage.',
              )
            : t(
                '휴식 대비 분당 호흡수 변화입니다. K5 장비 실측과 6분째 모의 변화를 비교합니다. 200 W에서는 호흡수 증가를 크게 추정했습니다.',
                'Change from rest in breaths/min. The six-minute simulation overestimates the mean rise measured by the K5 at 200 W.',
              );
      return (
        groups +
        label(
          t('출력별 운동 반응', 'Response to mechanical power'),
          people(k.people) + ' · ' + k.n + t('개 운동 구간', ' stages'),
        ) +
        `<div class="w-study-switch">${Object.entries(results)
          .map(([id, title]) => chip('cycle-' + id, title, measure === id))
          .join('')}</div>
       <p>${summary}</p>
       <div class="w-study-side">${key(observed + ' ' + t('평균', 'mean'), modeled + ' ' + t('평균', 'mean'))} <small>${units}</small></div>
       ${chart(
         rows.map((row) => row[measure].model),
         rows.map((row, i) => [i, row[measure].observed]),
         rows.map((row, i) => [i, row.watts + ' W']),
         0,
         rf ? 24 : 3,
         selected,
         results[measure] + ' · ' + units,
       )}
       ${table(
         [t('출력', 'Power'), 'n', observed, modeled, 'MAE'],
         rows.map((row) => [
           row.watts + ' W',
           row.n,
           fmt(row[measure].observed),
           fmt(row[measure].model),
           fmt(row[measure].mae),
         ]),
       )}
       ${stats([
         [t('전체 MAE', 'Overall MAE'), fmt(signal.mae)],
         [t('편향', 'Bias'), fmt(signal.bias)],
         [t('단위', 'Unit'), units],
       ])}
       <small>${lower} ${measure === 'demand' ? t('참가자 단위 부트스트랩으로 구한 전체 MAE의 95% 구간', 'Participant bootstrap 95% interval for pooled MAE') + ' ' + k.interval.map(fmt).join('–') + ' L/min.' : ''}</small>
       ${powers}
       <p>${t('현재 프로필에서 6분간 선택한 출력으로 운동한 경우를 휴식과 비교합니다. 3D 화면의 산소 섭취량 단위는 체중당 mL/kg/min입니다.', 'Replay six minutes at this power versus rest using your current profile. 3D shows oxygen uptake per kg in mL/kg/min.')}</p>
       <small>${t('훈련한 성인 15명 중 남성 14명입니다. 운동 구간은 서로 독립적이지 않으며 회전수는 제공되지 않았습니다.', '14 of 15 trained adults were male. Repeated stages are dependent. Cadence was unavailable.')} Crouter et al. 2019 · 10.1371/journal.pone.0226290 · CC BY 4.0 · ${t('S1 재분석', 'S1 reanalysis')}</small>`
      );
    }
    function paired(isGas) {
      const rows = isGas
        ? ['breaths', 'oxygen', 'hr'].map((k) => [l.name(k), gas[k], V.unit(k)])
        : ['walk', 'run', 'cycle'].map((k) => {
            const a = exercise[k];
            return [
              l.eventName(k),
              {
                n: a.participants,
                observed: a.observed_delta_bpm,
                simulated: a.predicted_delta_bpm,
                mae: a.mae_bpm,
                bias: a.bias_bpm,
              },
              'bpm',
            ];
          });
      const title = isGas
        ? t('평소 호흡으로 걸을 때', 'Free-breathing walk')
        : t('운동별 심박수 변화량', 'Heart rate by activity');
      return `${label(title, isGas ? 'AGH · 2026 · 2.8–4.4 km/h' : 'PAMAP2 · UCI')}
   <p>${isGas ? t('마지막 2분을 휴식과 비교했습니다. 선호 속도와 평지를 가정했고, 호흡수 모형을 조정할 때 이 자료를 참고했습니다.', 'Last two minutes compared with rest, assuming preferred speed and level walking. These data informed breathing model development.') : t('앉아 있을 때 대비 평균 변화입니다. 속도와 체력은 가정했습니다. 이 자료는 모형 개발에도 사용했습니다.', 'Mean change from seated rest, with assumed speeds and fitness. These data also informed development.')}</p>
   ${key(t('실측 변화', 'Observed change'), t('모의 변화', 'Simulated change'))}
   ${bars(
     rows.map(([name, g, u]) => [name, g.observed, g.simulated, u]),
     !isGas,
   )}
   <p>${isGas ? t('막대는 지표마다 단위와 축이 다릅니다. 호흡수의 평균 변화는 비슷했지만 개인별 절대오차는 평균 3.44회/분이었습니다.', 'Each pair has its own scale. Similar group means for breathing still left an average individual absolute error of 3.44 breaths/min.') : t('달리기와 자전거에서 특히 낮게 추정했습니다. 속도와 운동 전 회복 정도는 실제와 다를 수 있습니다.', 'The model especially underestimated running and cycling. Actual speed and recovery between activities were unknown.')}</p>
   ${table(
     [t('항목', 'Measure'), 'n', 'MAE', t('편향', 'Bias')],
     rows.map(([name, g]) => [name, g.n, digits(g.mae), signed(g.bias)]),
   )}
   <p>${lower}</p>
   ${isGas ? '<p class="w-study-source">Molina Arias et al. (2026) · AGH · DOI 10.58032/AGH/D5WLM0 · CC BY 4.0</p>' : '<p class="w-study-source">Reiss &amp; Stricker · PAMAP2 · UCI · DOI 10.24432/C5NW2H</p>'}`;
    }
    function coffeeData() {
      const { minutes, n, dose, mass, standard, fast, observed } = coffee;
      const end = longCoffee ? 720 : 120;
      const profile = (ka) =>
        Array.from({ length: end + 1 }, (_, m) => D.caffeine(m, dose, mass, 5, ka, coffee.sip));
      const obs = minutes.map((m, i) => [m, observed[i]]).filter(([m]) => m > 0 && m <= end);
      const ticks = longCoffee ? [0, 180, 360, 540, 720] : [0, 30, 60, 90, 120];
      const hr = t('시간', ' h');
      const measured = t('채혈 평균', 'Mean plasma'),
        regular = t('기본', 'Default'),
        rapid = t('빠른 흡수', 'Faster');
      return `${label(t('커피 한 잔 뒤의 혈장 카페인', 'Plasma caffeine after coffee'), 'Chiang Mai · ' + people(n) + ' · mg/L')}
        <p>${t('공복 상태의 젊은 남성이 1분 안에 커피 180mL를 마셨습니다. 주황색 점은 논문에 실린 혈장 농도 평균이고, 두 선은 참가자들의 평균 체중을 적용한 모의값입니다.', 'Young men drank 180 mL of coffee within one minute after fasting. Compare the published group means with two curves at the mean weight.')}</p>
        <div class="w-row w-study-side"><span>${mass} kg · ${dose} mg</span><div class="w-switch">${chip('coffee-early', '2' + hr, !longCoffee)}${chip('coffee-day', '12' + hr, longCoffee)}</div></div>
        <div class="w-study-key"><span>${measured}</span><span>${regular} · 2.2/h</span><span>${rapid} · 6/h</span></div>
        ${chart(
          profile(2.2),
          obs,
          ticks.map((m) => [m, longCoffee ? m / 60 + hr : mins(m)]),
          0,
          3,
          undefined,
          t('카페인 농도, 단위 mg/L. 아래 표에 수치가 있습니다.', 'Caffeine in mg/L. See table for values.'),
          profile(6),
        )}
        ${table(
          [t('12시간 비교', 'Over 12 h'), t('논문', 'Study'), regular, rapid],
          [
            [t('평균 절대오차', 'MAE') + ' · mg/L', '—', digits(standard.mae), digits(fast.mae)],
            [t('누적 노출', 'AUC') + ' · mg·h/L', digits(coffee.auc), digits(standard.auc), digits(fast.auc)],
            [t('최고점 시각', 'Peak time') + ' · min', coffee.time, standard.time, fast.time],
          ],
        )}
        <p>${t('이 자료를 보고 흡수 속도 상수 6/h를 골랐습니다. 10개 채혈 시점의 평균 절대오차는 줄었지만 누적 노출량의 오차는 늘었습니다. 개인별 오차나 다른 음료의 결과는 알 수 없습니다.', '6/h was selected on this curve. It reduced error at the ten sampling times but increased the overestimate of total exposure. Individual errors and other beverages remain uncertain.')}</p>
        <details><summary>${t('시간별 농도와 계산 기준', 'Sample times and methods')}</summary>
         ${table(
           ['min', measured, regular, rapid],
           minutes
             .slice(1)
             .map((m, i) => [
               m,
               digits(observed[i + 1]),
               digits(standard.points[i + 1]),
               digits(fast.points[i + 1]),
             ]),
         )}
         <p>${t('반감기는 모두 5시간입니다. 누적 노출량은 채혈 시점 사이를 직선으로 이어 계산했습니다. 논문 표의 최고점 시각은 개인별 최고점 시각의 평균이라 집단 곡선의 최고점과 다를 수 있습니다.', 'Both half-lives are 5 h. AUC uses trapezoids at the study times. Mean individual peak time in the paper can differ from the peak time of the group curve.')}</p>
        </details>
        <p>${t('3D에서는 현재 설정과 같은 양을 유지하고, 마시는 시간만 1분과 20분으로 바꿉니다. 20분 쪽은 모의 조건입니다.', 'Replay uses your profile and the same dose over 1 or 20 minutes. The 20-minute drink is hypothetical.')}</p>
        <small>Teekachunhatean et al. 2013 · 10.1155/2013/147238 · CC BY 3.0 · ${t('그림 2와 표 1 재분석', 'adapted Figure 2 and Table 1')}</small>`;
    }
    function footer() {
      if (view === 'sources') return sources.footer();
      if (view === 'exam') return examStudy.footer();
      if (view === 'level') return levelStudy.footer();
      if (view === 'air') {
        const launch = volumeSet === 'seoul';
        const title = t('내 설정으로 10분 재현', 'Replay 10 min with my profile');
        return (
          (launch ? btn('study-apply', title, icon('cube') + title, 'w-primary w-replay') : '') +
          btn('dismiss', t('닫기', 'Close'), '', launch ? 'w-inline' : 'w-primary')
        );
      }
      if (view === 'sbp') {
        const play = t('내 설정으로 3D 비교', 'Replay with my baseline');
        return (
          (bpTab === 'curve' ? btn('study-apply', play, icon('cube') + play, 'w-primary w-replay') : '') +
          btn('dismiss', t('닫기', 'Close'), '', bpTab === 'curve' ? 'w-inline' : 'w-primary')
        );
      }
      if (view === 'coffee')
        return (
          btn(
            'study-apply',
            t('마시는 시간 3D 비교', 'Compare drinking times'),
            icon('cube') + t('1분과 20분 비교', '1 vs 20 min'),
            'w-primary w-replay',
          ) + btn('dismiss', t('닫기', 'Close'), '', 'w-inline')
        );
      if (view === 'heat')
        return (
          btn(
            'study-apply',
            heatView === 'walk'
              ? t('열수지로 두 환경 비교', 'Compare climates · Heat balance')
              : heatView === 'pair'
                ? t('기본 ↔ 열수지 비교', 'Standard ↔ Heat balance')
                : t('22°C와 3D 비교', 'Compare with 22°C'),
            '',
            'w-primary w-replay',
          ) + btn('dismiss', t('닫기', 'Close'), '', 'w-inline')
        );
      if (view === 'bike') {
        const title =
          power +
          ' W · ' +
          (cadence ? t('회전수 3D 비교', 'Compare cadence') : t('휴식과 3D 비교', 'Compare with rest'));
        return (
          btn(
            'study-apply',
            title,
            icon('cube') + (l.ko ? title : power + ' W · ' + (cadence ? '50 rpm' : 'vs rest')),
            'w-primary w-replay',
          ) + btn('dismiss', t('닫기', 'Close'), '', 'w-inline')
        );
      }
      if (view === 'meal' && showWalk)
        return (
          btn(
            'study-apply',
            t('같은 식사로 앉기와 걷기 비교', 'Same meal, compare sitting vs walking'),
            icon('pair') + t('전신에서 비교', 'Compare on body'),
            'w-primary w-replay',
          ) + btn('dismiss', t('닫기', 'Close'), '', 'w-inline')
        );
      const cook = view === 'meal' && cohorts[food].recipe;
      if (cook)
        return (
          btn(
            'study-apply',
            t('성분 유무를 3D로 비교', 'Compare with and without composition in 3D'),
            icon('cube') + t('식사로 3D 비교', 'Replay meal'),
            'w-primary w-replay',
          ) + btn('dismiss', t('닫기', 'Close'), '', 'w-inline')
        );
      return (
        (view === 'trial'
          ? btn(
              'study-apply',
              cooldown
                ? t('운동 후 걷기와 정지를 3D로 비교', 'Compare walking and stopping in 3D')
                : t('이 경사와 평지를 3D로 비교', 'Compare with level walking in 3D'),
              icon('cube') +
                (cooldown ? t('회복 3D 비교', 'Replay recovery') : t('평지와 3D 비교', 'Compare in 3D')),
              'w-primary w-replay',
            )
          : '') + btn('dismiss', t('닫기', 'Close'), '', view === 'trial' ? 'w-inline' : 'w-primary')
      );
    }
    const studyViews = {
      pulse: [pulse, 'pulse'],
      sbp: [pressureData, 'pulse'],
      trial: [trial, 'pulse'],
      level: [levelStudy.html, 'walk'],
      gas: [() => paired(true), 'breath'],
      air: [airData, 'breath'],
      meal: [meals, 'meal'],
      activity: [() => paired(false), 'pulse'],
      bike: [cyclingData, 'cycle'],
      heat: [chamberData, 'heat'],
      coffee: [coffeeData, 'coffee'],
      exam: [examStudy.html, 'clinical'],
    };
    function content() {
      const up =
        view === 'sources' || view === 'exam'
          ? btn(
              'study-up',
              t('주제 목록으로', 'All study topics'),
              icon('up', 14) + t('주제 목록', 'All topics'),
              'w-study-up w-text-button',
            )
          : '';
      if (view === 'sources') return up + sources.html();
      const [render, subject] = studyViews[view];
      const title = t(...S.SourcesData.topics[subject]) + ' · ' + t('관련 문헌', 'Related sources');
      return (
        up +
        render() +
        btn('study-topic-sources', title, icon('search', 14) + title + icon('more', 13), 'w-inline ws-topic')
      );
    }
    function html() {
      const search = btn(
        'study-tab-sources',
        sourceTitle,
        icon('search', 15) + sourceTitle + '<b>' + S.SourcesData.items.length + '</b>',
        'w-chip ws-index',
        `aria-pressed="${view === 'sources'}"`,
      );
      return `<nav class="w-study-tabs" aria-label="${t('연구 주제', 'Study topics')}">
       <div class="wl-study-index">${search}${Object.entries(choices)
         .map(([k, v]) => chip('tab-' + k, v, view === k))
         .join('')}</div>
       <span class="wl-topic-head">${t('3D 실험실', '3D labs')}</span>
       ${S.WorldLabs.links(t, 'study')}</nav>
      <section class="w-study" aria-label="${view === 'sources' ? sourceTitle : choices[view]}">${content()}</section>`;
    }
    function reveal(dialog) {
      if (view === 'sources') sources.init(dialog);
      const body = dialog.querySelector('.w-dialog-body'),
        up = body.querySelector('.w-study-up');
      if (up && up.offsetWidth) {
        body.scrollTop += up.getBoundingClientRect().top - body.getBoundingClientRect().top - 5;
        up.focus({ preventScroll: true });
      } else body.scrollTop = 0;
    }
    function command(k, dialog) {
      if (k === 'study-up') {
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
        dialog.querySelector('[data-w="study-tab-' + view + '"]')?.focus({ preventScroll: true });
        return;
      }
      if (view === 'sources' && k.startsWith('study-src-')) return sources.command(k, dialog);
      if (k === 'study-topic-sources' && studyViews[view]) {
        sources.chooseTopic(studyViews[view][1]);
        k = 'study-tab-sources';
      }
      if (k === 'study-tab-sources') view = 'sources';
      else if (k.startsWith('study-tab-') && Object.hasOwn(choices, k.slice(10))) view = k.slice(10);
      else if (k.startsWith('study-exam-')) examStudy.action(k);
      else if (k.startsWith('study-level-')) levelStudy.action(k);
      else if (k.startsWith('study-loc-')) {
        volumeSet = k.slice(10);
        if (airMetric === 'breaths' && volumeSet !== 'seoul') airMetric = 'ventilation';
      } else if (k.startsWith('study-air-')) airMetric = k.slice(10);
      else if (k.startsWith('study-bp-group-')) pressureIndex = Number(k.slice(15));
      else if (k === 'study-bp-incline' || k === 'study-bp-cool') bpCool = k === 'study-bp-cool';
      else if (k.startsWith('study-bp-')) bpTab = k.slice(9);
      else if (k === 'study-coffee-day' || k === 'study-coffee-early') longCoffee = k === 'study-coffee-day';
      else if (/^study-heat-(loss|flux|pair|walk)$/.test(k)) heatView = k.slice('study-heat-'.length);
      else if (k.startsWith('study-protocol-')) index = +k.slice(15);
      else if (k === 'study-knoxville' || k === 'study-stockholm') {
        cadence = k === 'study-stockholm';
        if (cadence && power > 150) power = 150;
      } else if (k.startsWith('study-power-')) power = Number(k.slice(12));
      else if (k.startsWith('study-cycle-')) measure = k.slice(12);
      else if (k === 'study-anchor') anchored = !anchored;
      else if (k === 'study-cooldown' || k === 'study-incline') cooldown = k === 'study-cooldown';
      else if (k === 'study-postmeal') showWalk = true;
      else if (k.startsWith('study-pw-')) walkStudy.action(k);
      else if (k === 'study-cg' || k === 'study-external') {
        showWalk = false;
        food = k === 'study-cg' ? 'lunch' : 'all';
      } else if (k.startsWith('study-') && Object.hasOwn(cohorts, k.slice(6))) food = k.slice(6);
      else return;
      const block = dialog.querySelector('#w-studies');
      block.innerHTML = html();
      dialog.querySelector('.w-dialog-end').innerHTML = footer();
      block.querySelector('[data-w="' + k + '"]')?.focus({ preventScroll: true });
      if (k.startsWith('study-tab-')) reveal(dialog);
    }
    function input(el, dialog) {
      if (view === 'sources') return sources.input(el, dialog);
      if (view === 'exam' && el.dataset.exam !== undefined) return examStudy.input(el, dialog);
      if (el.id === 'w-level-tick') return levelStudy.input(el, dialog);
      if (el.id === 'w-pw-tick') return walkStudy.input(el, dialog);
      if (el.id !== 'w-meal-tick') return;
      point = el.valueAsNumber;
      el.setAttribute('aria-valuetext', mins(cohorts[food].minutes[point]));
      const marker = dialog.querySelector('.w-study-chart');
      const next = marker.querySelector('[data-study-tick="' + point + '"]');
      if (next) {
        const line = marker.querySelector('em'),
          dot = marker.querySelector('b');
        const mixed = marker.querySelector('s');
        next.append(line, dot, mixed);
        const m = cohorts[food];
        dot.style.top = (100 * (45 - m.predicted_delta_mg_dl[point])) / 50 + '%';
        mixed.style.top = (100 * (45 - m.mixed_delta_mg_dl[point])) / 50 + '%';
      }
      dialog.querySelector('#w-meal-compare').innerHTML = mealPoint();
    }
    function replay() {
      if (view === 'level') return levelStudy.replay();
      if (view === 'meal' && showWalk) return walkStudy.replay();
      if (view === 'air') {
        const events = S.BreathData.seoul.map(({ speed }, i) =>
          D.makeEvent(i === 0 ? 'walk' : 'run', 2 * i, { amount: speed, duration: 2 }),
        );
        return { events, pinned: null, signal: airMetric, trialMinute: 10 };
      }
      if (view === 'sbp') return { ...workload(systolic.protocols[pressureIndex], bpCool), signal: 'sbp' };
      if (view === 'coffee') {
        const drink = (duration) => D.makeEvent('coffee', 0, { amount: coffee.dose, duration });
        return { events: [drink(20)], pinned: [drink(1)], signal: 'caffeine' };
      }
      if (view === 'heat') {
        if (heatView === 'walk') {
          const visit = ({ temperature, humidity, air }) => [
            D.makeEvent('heat', 0, { amount: temperature, humidity, air, duration: 122 }),
            D.makeEvent('walk', 32, { amount: 5.4, grade: 4.8, duration: 90 }),
          ];
          return {
            events: visit(hotWalk[1]),
            pinned: visit(hotWalk[0]),
            signal: 'sweat',
            trialMinute: 122,
            sweatChoice: 'both',
          };
        }
        const events = [];
        heat.stages.forEach(({ power, temperature, humidity }, i) => {
          const at = i * 30;
          events.push(D.makeEvent('heat', at, { amount: temperature, duration: 30, humidity, air: 1 }));
          if (i) {
            events.push(D.makeEvent('ergometer', at, { amount: power, duration: 30 }));
            events.push(D.makeEvent('water', at, { amount: 200 }));
          }
        });
        if (heatView === 'pair')
          return { events, pinned: null, signal: 'sweat', chamber: true, sweatChoice: 'compare' };
        return {
          events,
          pinned: events.filter((e) => e.kind !== 'heat').map((e) => ({ ...e })),
          signal: heatView === 'loss' ? 'sweat' : 'evap',
          chamber: true,
        };
      }
      if (view === 'bike') {
        const base = D.makeEvent('ergometer', 0, { amount: power, duration: 6 });
        return {
          events: [cadence ? { ...base, rpm: 50 } : base],
          pinned: cadence ? [base] : null,
          signal: !cadence && measure === 'breaths' ? 'breaths' : 'oxygen',
        };
      }
      const recipe = cohorts[food].recipe;
      if (view === 'meal' && recipe)
        return {
          events: [D.makeEvent('meal', 0, recipe)],
          pinned: [D.makeEvent('meal', 0, { amount: recipe.amount })],
        };
      return workload(cvx.protocols[index], cooldown);
    }
    return {
      html,
      footer,
      command,
      input,
      replay,
      file: () => (view === 'sources' ? sources.file() : examStudy.file()),
      reveal,
    };
  }
  S.WorldStudies = Object.freeze({ create, workload });
})(globalThis);
