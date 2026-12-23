/* Optional particle target for a single stretch of autoplay. Keep decisions
 * (current outdoor level held fixed) apart from the completed trajectory. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const mass = (v) => v.toFixed(3) + ' µg';
  const flow = (v) => v + ' m³/h';
  const conc = (v) => v.toFixed(2) + ' µg/m³';
  function editor(plan, t) {
    return `<label class="hm-manual"><input type="checkbox" id="hm-goal-filter" ${plan.airBudget ? 'checked' : ''}>${t('들숨 목표에 맞춰 청정기 조절', 'Adjust purifier for inhaled PM₂.₅')}</label>
  <section id="hm-air-target" ${plan.airBudget ? '' : 'hidden'}>
  ${S.HomeView.field('goal-budget', t('누적 들숨 PM₂.₅ ≤', 'Total inhaled PM₂.₅ ≤'), plan.airBudget ?? 5, 0.1, 999, 'µg', 0.1)}
  <p>${t('지금부터 목표량을 남은 시간에 나눕니다. 행동마다 실외 농도와 호흡을 반영해 다시 고릅니다. 실외에서 들어온 입자만 계산하며 게임용 목표입니다.', 'The game spreads the remaining target over the time left. It rechecks outdoor air and breathing at each choice. Counts particles from outdoors only.')}</p>
  </section>`;
  }
  function forecast(c, row, day, l, compact = false) {
    const { t } = l,
      { air: b } = c,
      { air: a } = row;
    const at = l.at(day.start, b.end);
    return `<section class="hm-air-plan">
    <div><span>${t('청정기', 'Purifier')}</span><strong>${flow(a.cadr)}</strong></div>
    <p>${t('들숨', 'Inhaled')} · ${at} ${t('까지', 'end')}<br>
    ${t('끄면', 'Off')} ${mass(a.off)} → <strong>${mass(a.mass)}</strong></p>
    ${
      compact
        ? ''
        : `<p>${t('이번 구간 몫', 'Interval share')} ${mass(b.allowance)}<br>
    ${t('이미 들이마신 양', 'Already inhaled')} ${mass(b.spent)} / ${b.budget} µg<br>
    ${t('실외 고정', 'Outdoors held at')} ${conc(b.outdoor)} · ${t('예상 실내', 'Indoor forecast')} ${conc(a.indoor)}</p>`
    }
    ${a.excess ? `<p class="hm-air-miss">${t('최대 세기에서도 이번 구간 몫을 넘습니다.', 'Even maximum flow exceeds this share.')} +${mass(a.excess)}</p>` : ''}
  </section>`;
  }
  function summary(session, day, l) {
    const { t } = l,
      { plan } = session,
      elapsed = day.at - plan.start;
    const rows = S.HomeAirGoal.account(day, plan),
      end = rows.at(-1);
    const over = end.mass - plan.airBudget;
    return `<section id="hm-air-audit">
    <div><b>${t('들숨 PM₂.₅', 'Inhaled PM₂.₅')}</b><span>${t('목표', 'Target')} ${plan.airBudget} µg</span></div>
    <strong class="hm-air-total">${mass(end.mass)}</strong>
    <p class="${over > 0 ? 'hm-air-miss' : ''}">${over > 0 ? t('초과', 'Above target') : t('목표까지 남은 양', 'Unused')} ${mass(Math.abs(over))}
    · ${t('껐을 때보다', 'Reduction vs off')} ${mass(Math.max(0, end.off - end.mass))}${t(' 감소', '')}</p>
    <div role="group" aria-label="${t('비교 항목', 'Chart')}">
      <button type="button" data-air-track="mass" aria-pressed="true">${t('누적 들숨', 'Cumulative')}</button>
      <button type="button" data-air-track="indoor" aria-pressed="false">${t('실내 농도', 'Indoor air')}</button>
    </div>
    <div id="hm-air-audit-plot"></div>
    <input type="range" id="hm-air-audit-time" min="0" max="${elapsed}" step="1" value="${elapsed}" aria-label="${t('비교 시각', 'Comparison time')}">
    <output for="hm-air-audit-time" id="hm-air-audit-detail"></output>
    <p>${t('점선은 같은 활동과 창문, 실외 농도에서 시작 시점부터 청정기만 끈 경우입니다. 실외 유래 입자가 들숨에 섞인 양으로, 폐에 남은 양은 알 수 없습니다.', 'The dashed line repeats the same actions, window and outdoor levels with the purifier off since autoplay began. Inhaled particles from outdoors only. Lung deposition is unknown.')}</p>
  </section>`;
  }
  function mount(content, session, l) {
    const { day, plan } = session,
      { t } = l;
    const panel = content.querySelector('#hm-air-audit');
    const rows = S.HomeAirGoal.account(day, plan);
    const time = panel.querySelector('#hm-air-audit-time');
    const buttons = panel.querySelectorAll('[data-air-track]');
    let track = 'mass';
    function update() {
      const i = time.valueAsNumber,
        r = rows[i],
        stamp = l.at(day.start, r.at);
      const isMass = track === 'mass',
        off = isMass ? 'off' : 'offIndoor',
        fmt = isMass ? mass : conc;
      const readout = `${stamp} · ${t('자동', 'Auto')} ${fmt(r[track])} · ${t('끄기', 'Off')} ${fmt(r[off])}`;
      time.setAttribute('aria-valuetext', readout);
      panel.querySelector('#hm-air-audit-plot').innerHTML = S.HomeAirView.plot(
        rows.map((x) => x[track]),
        rows.map((x) => x[off]),
        0.01,
        i,
        isMass ? plan.airBudget : null,
      );
      panel.querySelector('#hm-air-audit-detail').innerHTML =
        `<div><time>${stamp}</time><span>${t('실외', 'Outside')} ${conc(r.outdoor)}</span></div>
      <div><b>${t('자동', 'Auto')} ${fmt(r[track])}</b><b>${t('끄기', 'Off')} ${fmt(r[off])}</b></div>
      <div><span>${t('청정기', 'Purifier')} ${flow(r.cadr)}</span><span>${t('누적 청정 공기', 'Clean air')} ${r.throughput.toFixed(1)} m³</span></div>`;
    }
    for (const button of buttons)
      button.addEventListener('click', () => {
        track = button.dataset.airTrack;
        for (const other of buttons) other.setAttribute('aria-pressed', String(button === other));
        update();
      });
    time.addEventListener('input', update);
    update();
  }
  const fields = [
    'pm25_budget_ug',
    'pm25_spent_ug',
    'pm25_until_minute',
    'pm25_allowance_ug',
    'pm25_held_outdoor_ug_m3',
    'pm25_start_indoor_ug_m3',
    'pm25_previous_cadr_m3_h',
    'pm25_candidate_cadr_m3_h',
    'pm25_predicted_increment_ug',
    'pm25_predicted_indoor_ug_m3',
    'pm25_predicted_off_increment_ug',
    'pm25_predicted_off_indoor_ug_m3',
    'pm25_excess_ug',
    'pm25_score_cost',
    'pm25_run_inhaled_ug',
    'pm25_run_off_inhaled_ug',
    'pm25_run_indoor_ug_m3',
    'pm25_run_off_indoor_ug_m3',
    'pm25_run_clean_air_m3',
  ];
  function cells(step, row, trace, end) {
    const b = step.air,
      a = row.air;
    const run = row === step.best ? trace[end - trace[0].at] : null;
    return [
      b.budget,
      b.spent,
      b.end,
      b.allowance,
      b.outdoor,
      b.indoor,
      b.cadr,
      a.cadr,
      a.mass,
      a.indoor,
      a.off,
      a.offIndoor,
      a.excess,
      row.cost.particles,
      run?.mass,
      run?.off,
      run?.indoor,
      run?.offIndoor,
      run?.throughput,
    ].map((v) => (v === undefined ? '' : +v.toFixed(9)));
  }
  S.HomeAirGoalView = Object.freeze({ editor, forecast, summary, mount, fields, cells });
})(globalThis);
