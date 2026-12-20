/* Level treadmill cohorts. Only aggregate statistics are displayed.
 * The replay copies speed. It never imports a participant record. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    { btn, icon } = S.WorldView;
  const cohorts = S.CadenceData,
    other = S.LevelChecks,
    response = S.WalkResponse;
  const val = (n) => n.toFixed(2).replace('-', '−'),
    signed = (n) => (n > 0 ? '+' : '') + val(n);
  function create({ l, chip, label, stats, table, chart, metric }) {
    const { t, name } = l;
    let mode = metric === 'oxygen' ? 'oxygen' : 'cadence',
      group = 'middle',
      point = 3;
    const titles = {
      cadence: t('걸음 수', 'Steps'),
      oxygen: t('산소 섭취량', 'Oxygen'),
      response: t('심박과 호흡', 'Pulse & breathing'),
    };
    const ages = { young: '21–40', middle: '41–60', older: '61–80', belt: t('지면반력', 'Force plates') };
    const speed = (s) => s.kmh.toFixed(2) + ' km/h';
    const belt = () => group === 'belt';
    const walking = () => mode === 'cadence';
    const sample = () => (belt() ? cohorts.belts.right : cohorts[group]);
    const pace = () => sample().speeds[point];
    const model = () => (walking() ? t('속도와 키', 'Speed + height') : t('평지식', 'Level VO₂'));
    const ref = () => (walking() ? t('속도만', 'Speed only') : 'ACSM');
    const units = () => (walking() ? t('걸음/분', 'steps/min') : 'mL/kg/min');
    function selection() {
      const s = pace(),
        p = s[mode];
      return `<div class="w-level-reading" aria-live="polite">${stats([
        [t('속도', 'Speed') + ' · n=' + s.n, speed(s)],
        [t('실측', 'Observed') + ' ± SD', p.observed.toFixed(1) + ' ± ' + p.sd.toFixed(1)],
        [model() + ' / ' + ref(), p.model.toFixed(1) + ' / ' + p.baseline.toFixed(1)],
      ])}</div>
     <p>${t('이 속도의 평균 절대오차', 'MAE at this speed')} · ${ref()} ${val(p.reference)} → ${model()} ${val(p.mae)} ${units()}</p>`;
    }
    function errorTable(rows) {
      return table(
        [t('자료', 'Dataset'), 'n', ref(), model(), t('편향', 'Bias')],
        rows.map(([k, d]) => [k, d.n, val(d.reference), val(d.mae), signed(d.bias)]),
      );
    }
    function external() {
      const items = walking()
        ? [
            [t('양쪽 벨트 · 오른발', 'Right belt'), { ...cohorts.belts.right, ...cohorts.belts.right.cadence }],
            [t('멜버른 · 선호 속도', 'Preferred'), other.preferred],
            [t('멜버른 · 지정 속도', 'Fixed speed'), other.set],
          ]
        : [
            [t('크라쿠프', 'Kraków'), other.agh],
            [t('멜버른', 'Melbourne'), other.oxygen],
          ];
      return `<details class="w-level-checks"><summary>${t('다른 연구의 오차', 'Other datasets')} · MAE</summary>
      ${errorTable(items)}
      <p>${t('n은 인원수입니다. 마지막 열은 모의값에서 실측값을 뺀 평균입니다.', 'n counts people. Bias is the mean estimate minus observation.')} ${walking() ? t('멜버른에서 21명의 선호 속도와 0.8 · 1.1 m/s를 비교했습니다. 오른발 기준은 별도 연구의 167개 벨트 기록입니다.', 'Melbourne includes 21 adults at their preferred speed and two fixed speeds of 0.8 and 1.1 m/s. Right belt uses 167 recordings from a separate study.') : t('멜버른 73회에서는 오차가 줄어도 평균 산소 섭취량을 낮게 추정했습니다. 크라쿠프는 자유 호흡 보행의 절대 섭취량입니다.', 'The level equation still underestimated mean uptake in 73 Melbourne trials. Kraków uses absolute uptake during free breathing.')}</p>
      <small>Baček et al. · 10.1038/s41597-024-03444-4 · ${walking() ? 'Katmah et al. · 10.13026/r0ea-7161' : 'Molina Arias et al. · 10.58032/AGH/D5WLM0'} · CC BY 4.0 · ${t('재분석', 'reanalysis')}</small></details>`;
    }
    function curves() {
      const s = sample(),
        series = s.speeds,
        values = series.map((d) => d[mode]),
        score = s[mode],
        desc = t('평지 속도', 'Level speed') + ' (km/h)';
      const title = belt()
        ? t('한 걸음의 시간', 'From foot contacts')
        : t('평지 걷기', 'Level walking') + ' · ' + ages[group] + t('세', ' years');
      const kind = belt()
        ? t('트레드밀', 'Treadmill')
        : group === 'young'
          ? t('식 개발', 'Fit')
          : t('연령 검증', 'Age check');
      return `<div class="w-study-switch w-level-age">${Object.entries(ages)
        .filter(([k]) => k !== 'belt' || walking())
        .map(([k, v]) => chip('level-' + k, v, k === group))
        .join('')}</div>
       ${label(title, kind + ' · n=' + s.n + ' · ' + s.bouts + t('회', ' bouts'))}
       <div class="w-study-key"><span>${t('실측 ± 표준편차', 'Observed ± SD')}</span><span>${model()}</span><span>${ref()}</span><small>${units()}</small></div>
       ${chart(
         values.map((a) => a.model),
         values.map((a, i) => [i, a.observed, a.observed - a.sd, a.observed + a.sd]),
         series.map((v, i) => [i, v.kmh.toFixed(1)]),
         walking() ? 40 : 4,
         walking() ? 150 : 26,
         point,
         desc,
         values.map((a) => a.baseline),
       )}
       <input type="range" id="w-level-tick" min="0" max="${values.length - 1}" step="1" aria-label="${desc}" value="${point}" aria-valuetext="${speed(pace())}">
       <div id="w-level-point">${selection()}</div>
       <div class="w-level-error"><b>${t('모든 속도', 'All speeds')} · MAE ${val(score.reference)} → ${val(score.mae)} ${units()}</b>
       <p>${t('오차 변화', 'MAE change')} ${signed(score.delta)} · 95% [${score.ci.map(signed).join(', ')}] · ${t('편향', 'Bias')} ${signed(score.bias)}</p>
       <small>${t('개인별 평균 후 집단 평균입니다. 95% 구간은 참가자 1만 회 재표집 결과입니다. 그래프의 막대는 개인차를 보여줍니다.', 'Person means receive equal weight. Intervals resample people 10,000 times. Whiskers show between-person spread.')}</small></div>
       <p>${belt() ? t('두 벨트의 지면반력을 사용한 별도 연구입니다. 57명의 오른발 보행 주기 6,905개에서 양발 걸음 수를 추정했습니다. 왼발 기준 오차도 같은 값으로 반올림됩니다.', 'In this separate treadmill study, both-foot cadence was inferred from 6,905 right strides in 57 adults. The left-side check yields the same rounded MAE.') : t('5분씩 걸으며 관찰자가 걸음을 세고 호흡 가스를 측정했습니다. 산소는 2분 45초에서 4분 45초까지의 평균입니다. 빠른 속도에서는 끝까지 걸은 사람만 남습니다.', 'Observers counted steps over five-minute walks. Oxygen was averaged from 2:45 to 4:45. Faster stages retain only those who completed them.')}</p>
       ${external()}
       <p>${t('3D에서는 선택한 속도로 5분 걷습니다. 내 설정을 유지하고 연구 참가자의 측정값은 옮기지 않습니다.', 'Replay a five-minute walk at the selected speed using your profile. Study readings stay here.')} ${walking() ? t('A 휴식 · B 걷기', 'A rest · B walk') : t('A ACSM · B 평지식', 'A ACSM · B level')}</p>
       <small>${belt() ? 'Katmah et al. · 10.13026/r0ea-7161' : 'CADENCE-Adults · ' + { young: '10.1186/s12966-019-0769-6', middle: '10.1186/s12966-020-01045-z', older: '10.1186/s12966-021-01199-4' }[group]} · CC BY 4.0 · ${t('재분석', 'reanalysis')}</small>`;
    }
    function downstream() {
      const { olderRows: r, age, agh } = response;
      const rows = Object.entries(agh).map(([k, d]) => [name(k) + ' (' + D.metrics[k][0] + ')', d]);
      return `${label(t('걷는 동안의 심박수', 'Pulse during walking'), 'CADENCE-Adults · bpm')}
         <p>${t('평지의 산소 요구량만 바꿨습니다. 아래 표는 평균 절대오차를 비교합니다. 편향은 평지식 추정치에서 실측값을 뺀 평균입니다.', 'Only oxygen demand changed. Tables compare mean absolute errors. Bias is mean level estimate minus observation.')}</p>
         ${errorTable(age.map((d) => [d.minAge + '–' + (d.minAge + 19), d]))}
         <p>${t('기록된 나이와 안정 심박수를 적용했습니다. 운동 능력은 모두 44 mL/kg/min입니다. 각 5분 구간을 휴식부터 시작해 직전 구간의 영향은 제외했습니다.', 'Measured age and resting pulse. Fitness fixed at 44 mL/kg/min. Each five-minute walk starts from rest, omitting carryover.')}</p>
         <details><summary>${t('고령군 코드가 일치하지 않는 경우', 'Inconsistent older cohort identifiers')}</summary>
         <p>${t('고령층 자료 97개 코드 중 60개만 나이·키·체중·안정 심박수가 일정하고 속도 단계가 연속됐습니다. 조건을 충족한 49개 코드로 평가했습니다. 전체 395행에 같은 가중치를 주면 오차는', 'Only 60 of 97 codes had stable demographics, resting pulse and consecutive speeds. The main check uses 49 eligible codes. Giving all 395 eligible rows equal weight yields MAE')} ${val(r.reference)} → ${val(r.mae)} bpm.</p></details>
         ${label(t('크라쿠프 · 휴식 대비 변화', 'Kraków · change from rest'), t('자유 호흡', 'Free breathing'))}
         ${errorTable(rows)}
         <p class="w-notice">${t('산소와 환기량의 오차는 줄었지만 심박수와 호흡수의 오차는 커졌습니다. 참가자 수가 적고 각 오차 변화의 95% 구간은 모두 0을 포함합니다. 기본 설정은 ACSM입니다.', 'Oxygen and ventilation errors fell. Pulse and breathing frequency errors increased. This small sample has 95% intervals spanning zero for each change in error. ACSM remains the default.')}</p>
         <small>CADENCE-Adults · 10.1186/s12966-021-01096-w · 10.1186/s12966-023-01543-w · Molina Arias et al. · 10.58032/AGH/D5WLM0 · CC BY 4.0 · ${t('재분석', 'reanalysis')}</small>`;
    }
    function html() {
      return `<div class="w-study-switch w-level-mode">${Object.entries(titles)
        .map(([k, v]) => chip('level-' + k, v, k === mode))
        .join('')}</div>
     ${mode === 'response' ? downstream() : curves()}`;
    }
    function action(k) {
      const option = k.slice('study-level-'.length);
      if (Object.hasOwn(titles, option)) {
        mode = option;
        if (belt() && !walking()) {
          group = 'middle';
          point = 3;
        }
      } else if (Object.hasOwn(ages, option)) {
        const was = belt();
        group = option;
        if (was !== belt()) point = belt() ? 1 : 3;
      }
    }
    function input(el, dialog) {
      point = el.valueAsNumber;
      el.setAttribute('aria-valuetext', speed(pace()));
      const box = dialog.querySelector('.w-study-chart');
      const tick = box.querySelector('[data-study-tick="' + point + '"]');
      const p = pace()[mode];
      const y = (v) => (100 * ((walking() ? 150 : 26) - v)) / (walking() ? 110 : 22) + '%';
      const a = box.querySelector('b'),
        b = box.querySelector('s');
      tick.append(box.querySelector('em'), a, b);
      a.style.top = y(p.model);
      b.style.top = y(p.baseline);
      dialog.querySelector('#w-level-point').innerHTML = selection();
    }
    function footer() {
      const title = walking()
        ? t('5분 걷기 재현', 'Replay 5-minute walk')
        : t('5분 걷기 · 산소식 비교', 'Compare VO₂ over 5 min');
      const close = t('닫기', 'Close');
      if (mode === 'response') return btn('dismiss', close, '', 'w-primary');
      return (
        btn('study-apply', title, icon('cube') + title, 'w-primary w-replay') +
        btn('dismiss', close, '', 'w-inline')
      );
    }
    function replay() {
      const walk = (levelCost) => D.makeEvent('walk', 0, { amount: pace().kmh, duration: 5, levelCost });
      return {
        events: [walk(!walking())],
        pinned: walking() ? null : [walk(false)],
        signal: walking() ? 'steps' : 'oxygen',
        trialMinute: 5,
      };
    }
    return { html, action, input, footer, replay };
  }
  S.LevelStudy = { create };
})(globalThis);
