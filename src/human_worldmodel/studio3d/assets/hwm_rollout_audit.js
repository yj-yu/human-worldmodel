/* Paired public summaries, kept separate from all world and sensor inputs. */
(function (S) {
  'use strict';
  const n = (x) => x.toLocaleString('en-US');
  const pct = (x) => (100 * x).toFixed(1) + '%';
  const signed = (x) => (x > 0 ? '+' : '') + x.toFixed(1).replace('-', '−');
  const tone = (colour, text) => `<span class="pa-${colour}">${text}</span>`;
  const methodNames = (t) => ({
    pooled: t('공통 폭', 'Pooled'),
    scale: t('이력 기반', 'Learned scale'),
    level: t('심박 예상치별', 'By prediction'),
    recent: t('최근 활동별', 'Recent steps'),
    hold: t('직전 값 유지', 'Last pulse'),
    oracle: t('미래 걸음 수', 'Future steps'),
  });
  function markup(t) {
    const sites = {
      survey: t('Fitbit · 4–5월', 'Fitbit · Apr–May'),
      early: t('Fitbit · 앞 기간', 'Fitbit · earlier'),
      transfer: t('Fitbit · 현지 보정 없이', 'Fitbit · no local fit'),
      spain: t('HUPA · 개발 자료', 'HUPA · development'),
      italy: t('MMASH · 이탈리아', 'MMASH · Italy'),
    };
    const choices = (key, values, labels) =>
      `<div class="pp-pills" role="group" aria-label="${labels}">${values.map((x) => `<button type="button" data-pa-${key}="${x}">${x}${key === 'minute' ? t('분', ' min') : ''}</button>`).join('')}</div>`;
    return `<div id="pp-audit" hidden>
      <div class="pp-pills pa-switch" role="group" aria-label="${t('활동과 예측', 'Activity and forecasts')}">
        <button type="button" data-pa-mode="observed" aria-pressed="true">${t('실측 포함률', 'Recorded coverage')}</button>
        <button type="button" data-pa-mode="cues" aria-pressed="false">${t('계획이 틀리면', 'Uncertain plans')}</button>
      </div>
      <div id="pa-observed">
      <div class="pa-head"><div><small>${t('공개 기록으로 검증', 'Public data audit')}</small><h3>${t('움직일 때의 심박 예측', 'Pulse forecasts during movement')}</h3></div>
      <select id="pa-site" aria-label="${t('검증 자료', 'Evaluation data')}">${Object.entries(sites)
        .map(([k, v]) => `<option value="${k}">${v}</option>`)
        .join('')}</select></div>
      <div class="pa-options">
       <div><small>${t('예측 시점', 'Forecast horizon')}</small>${choices('minute', [30, 60, 120], t('예측 시점', 'Forecast horizon'))}</div>
       <div><small>${t('마지막 5분의 최소 걸음 수', 'Min. steps in final 5 min')}</small>${choices('steps', [200, 300, 400], t('걸음 수 기준', 'Step threshold'))}</div>
      </div>
      <div id="pa-source"></div>
      <div id="pa-display" aria-live="polite" aria-atomic="true"></div>
      <div id="pa-options"></div>
      <small>${t('위 수치는 공개 자료의 집단 평균입니다. 현재 전신의 수치나 내 CSV는 이 화면에 사용하지 않습니다.', 'Group results from public records. This view uses no simulated or uploaded history.')}</small>
      </div>
      ${S.CueStudy.markup(t)}
    </div>`;
  }

  function create(el, t, on) {
    const $ = (id) => el.querySelector('#pa-' + id);
    const src = S.RolloutData.research.activity;
    let site = 'survey',
      minute = 60,
      steps = 300,
      method = 'scale';
    const names = methodNames(t);
    const high = t('걸음 많음', 'High steps');
    const all = t('전체', 'All');
    const lowSupport = t('표본 부족', 'Sparse group');
    const terms = {
      pooled: t(
        '다른 기록에서 오차의 90번째 백분위수를 찾아 구간의 반폭으로 씁니다.',
        'The half-width is the 90th percentile of absolute errors in calibration data.',
      ),
      scale: t(
        '과거 2시간의 심박과 걸음 수, 시각과 심박 예측값으로 오차 크기를 학습했습니다. 구간의 폭만 바뀝니다.',
        'A model trained in Spain uses two hours of pulse and steps, time of day and predicted pulse to set the width.',
      ),
      level: t(
        '예측 심박이 65 미만, 65~85 미만, 85 bpm 이상인 경우로 나눠 폭을 보정합니다.',
        'Separate half-widths for predicted pulse below 65, 65 to below 85, and 85 bpm or higher.',
      ),
      recent: t(
        '직전 15분 중 5분에 300보 이상인 구간이 있었는지와 기록이 완전한지로 나눕니다.',
        'Uses the prior 15 minutes. A five-minute bin with 300 steps takes priority, then complete or missing records.',
      ),
      hold: t(
        '심박이 마지막 측정값에 머문다고 가정한 예측에 별도의 폭을 보정합니다.',
        'The forecast repeats the last observed pulse. The width is calibrated separately for that forecast.',
      ),
      oracle: t(
        '미래의 실제 걸음 수를 본 뒤 구간의 폭을 정했습니다. 사전 예측에는 쓸 수 없습니다.',
        'Uses actual future steps to choose a width. This retrospective reference is unavailable in advance.',
      ),
    };
    const label = {
      survey: t(
        '2016년 4월 12일~5월 12일의 Fitbit 기록입니다. 평가 중인 ID를 제외한 나머지 ID로 폭을 보정했습니다.',
        'Fitbit records, 12 April–12 May 2016. Calibrated on the other IDs in this period.',
      ),
      early: t(
        '3월 29일~4월 11일의 심박 기록입니다. 뒤 기간과 ID가 겹치므로 두 기간을 합산할 수 없습니다.',
        'Pulse records, 29 March–11 April. IDs overlap with the later period. Do not add the sample sizes.',
      ),
      transfer: t(
        '이탈리아에서 정한 보정값을 4~5월 Fitbit에 그대로 적용했습니다. 60분의 두 방법만 평가했습니다.',
        'Italian calibration constants applied unchanged to the April–May watch data. Two methods at 60 minutes.',
      ),
      spain: t(
        '폭을 학습한 스페인 자료입니다. 사람을 다섯 그룹으로 나눠 학습·보정·평가 대상을 분리했습니다.',
        'Spanish development data. Five groups rotated through separate training, calibration and evaluation sets.',
      ),
      italy: t(
        '이탈리아의 하루 기록입니다. 걸음 수 기록에 빈 초가 있어 관측된 횟수만 셌습니다.',
        'One day per person in Italy. Step records have missing seconds. Only recorded steps count.',
      ),
    };
    const fmt = (v, places = 1) => v.toFixed(places);
    function panel(d, unit) {
      const row = (k, v) => `<div class="pp-row"><span>${k}</span><b>${v}</b></div>`;
      const v = d.methods?.[method];
      const overall = t('평가 대상 전체', 'All eligible groups');
      const sub = t('같은 대상끼리 비교', 'Matched comparison');
      const units = t('%p', ' pp');
      const count = (k) => (unit === 'ID' ? `${n(k)}${t('개 ID', ' IDs')}` : `${n(k)}${t('명', ' people')}`);
      const origins = (k) => `${n(k)}${t('개 시점', ' origins')}`;
      const stats = (v) => `<div class="pp-box">
        <h3>${names[method]}</h3><p>${terms[method]}</p>
        <div class="pa-metrics"><span>${t('지표', 'Metric')}</span><span>${all}</span><span>${high}</span>
         ${[
           ['mae', t('절대 오차', 'Mean abs. error')],
           ['width', t('전체 폭', 'Full width')],
           ['score', t('구간 점수', 'Interval score')],
         ]
           .map(([k, title]) => `<span>${title}</span><b>${fmt(v.all[k])}</b><b>${fmt(v.high[k])}</b>`)
           .join('')}
        </div><small>${t('단위는 bpm입니다. 구간 점수는 폭과 빗나간 거리를 함께 보며 낮을수록 좋습니다.', 'All in bpm. The score measures width and distance missed. Lower is better.')}</small>
       </div>`;
      return `<div class="pa-details">
       <h3>${sub}</h3>
       ${row(t('비교 대상', 'Matched'), count(d.n) + ' / ' + count(d.groups))}
       ${row(all, origins(d.all))}${row(high, origins(d.high))}
       <small>${t(`마지막 5분에 ${steps}보 이상인 기록이 ${d.min}개 이상 있는 대상만 두 조건에서 똑같이 비교합니다.`, `Both groups use the same records with at least ${d.min} endpoints reaching ${steps} steps in five minutes.`)}</small>
       ${v ? stats(v) : `<b>${lowSupport}</b>`}
       ${
         v
           ? `<div class="pa-details">${row(t('포함률이 낮아진 대상', 'Lower coverage'), `${v.lower} / ${d.n}`)}
         ${row(t('차이의 95% 구간', '95% gap interval'), `${v.ci.map(signed).join(' ~ ')}${units}`)}
         <small>${t('대상별로 같은 가중치를 줬습니다. 보정값을 고정하고 대상을 1만 번 재추출했습니다.', 'Equal group weights. The gap interval uses 10,000 group resamples with fixed calibration.')}</small></div>`
           : ''
       }
       <div class="pa-mean">
       <h3>${overall} · ${count(d.groups)}</h3><small>${origins(d.total)} · ${t('공통 폭 → 이력 기반', 'Pooled → learned')}</small>
       ${row(t('평균 구간 점수', 'Mean interval score'), d.scores.map((x) => fmt(x, 2)).join(' → '))}
       ${row(t('점수 차이의 95% 구간', '95% change interval'), d.change.map((x) => fmt(x, 2).replace('-', '−')).join(' ~ '))}
       </div>
       ${v ? `<p>${label[site]}</p>` : ''}
       <small>${t('활동 중 광학 센서 오차와 실제 생리 변화가 함께 작용할 수 있습니다. 개인별 정확도는 확인되지 않았습니다.', 'Optical sensor error and physiological changes can coincide. Individual accuracy is unknown.')}</small>
       <details><summary>${t('출처와 이용 조건', 'Sources and terms')}</summary>
       <p class="pp-credit">${S.RolloutData.research.credits.slice(2).join(' ')}</p></details>
       </div>`;
    }

    function render() {
      const tables = src[site];
      if (!tables[steps]?.[minute]) steps = 300;
      if (!tables[steps][minute]) minute = 60;
      const d = tables[steps][minute];
      const id = ['early', 'survey', 'transfer'].includes(site);
      if (d.methods && !d.methods[method]) method = 'scale';
      for (const b of el.querySelectorAll('[data-pa-minute]')) {
        const value = +b.dataset.paMinute;
        b.disabled = !tables[300][value];
        b.setAttribute('aria-pressed', String(value === minute));
      }
      for (const b of el.querySelectorAll('[data-pa-steps]')) {
        const value = +b.dataset.paSteps;
        b.disabled = !tables[value]?.[minute];
        b.setAttribute('aria-pressed', String(value === steps));
      }
      const suffix = id ? t('개 ID', ' IDs') : t('명', ' people');
      const primary = ['survey', 'italy'].includes(site) && minute === 60 && steps === 300;
      const stage =
        site === 'spain'
          ? t('개발', 'Development')
          : primary
            ? t('기본 조건', 'Primary setting')
            : t('추가 비교', 'Sensitivity');
      $('source').innerHTML =
        `<b>${stage}</b>${n(d.n)}${suffix} · ${n(d.high)} / ${n(d.all)}${t('개 시점', ' origins')}`;
      const selected = d.methods?.[method];
      const overall = t('전체 시점', 'All times');
      const moving = t(`${steps}보 이상`, `≥ ${steps} steps`);
      const gap = t('포함률 차이', 'Coverage gap');
      const gapUnit = t('%p', ' pp');
      const v = selected;
      const heading = t('측정 심박이 예측 구간 안에 든 비율', 'Measured pulse inside the forecast interval');
      const metric = (label, amount, cls) => `<div><span>${label}</span><b class="pa-${cls}">${amount}</b></div>`;
      $('display').innerHTML = v
        ? `<div class="pp-row"><span>${names[method]} · ${minute}${t('분', ' min')}</span><small>${t('목표 90%', 'Target 90%')}</small></div>
       <div class="pa-big">${metric(overall, pct(v.all.coverage), 'all')}${metric(moving, pct(v.high.coverage), 'high')}${metric(gap, signed(v.diff) + gapUnit, 'gap')}</div>
       <small>${method === 'oracle' ? terms[method] : heading}</small>`
        : `<div class="pa-sparse"><h3>${lowSupport} · ${d.n}${suffix}</h3><p>${t('걸음 조건을 충족하는 대상이 5명 미만이라 포함률은 표시하지 않습니다.', 'Fewer than five groups meet the step criterion. Coverage is withheld.')}</p><small>${t('시간을 60분, 걸음 수를 200보로 바꿔 별도 조건을 확인하세요.', 'Choose 60 minutes and 200 steps to inspect a separate sensitivity test.')}</small></div>`;
      const line = (k) => {
        const x = d.methods[k];
        const a = pct(x.all.coverage);
        const b = pct(x.high.coverage);
        return `<button type="button" data-pa-method="${k}" aria-pressed="${k === method}">
          <span>${names[k]}</span>
          <span class="pa-track" aria-hidden="true"><i style="width:${a}"></i><i style="width:${b}"></i></span>
          ${tone('all', a)}${tone('high', b)}
        </button>`;
      };
      $('options').innerHTML = v
        ? `<div class="pa-labels"><span>${t('방법 선택', 'Method')}</span><span class="pa-scale"><span>0</span><span>90%</span></span>${tone('all', all)}${tone('high', high)}</div>
        ${Object.keys(names)
          .filter((k) => d.methods[k])
          .map(line)
          .join('')}
        <small>${t('‘미래 걸음 수’는 실제 기록을 사후에 사용한 비교입니다. 사전 예측에 쓸 수 없습니다.', 'The future-steps reference uses data known only after the forecast.')}</small>`
        : `<p>${label[site]}</p>`;
      $('details').innerHTML = panel(d, id ? 'ID' : 'person');
    }
    on($('site'), 'change', (e) => {
      site = e.target.value;
      minute = 60;
      steps = 300;
      method = 'scale';
      render();
    });
    el.querySelector('#pp-gap').innerHTML = '<div id="pa-details"></div><div id="pc-detail" hidden></div>';
    S.CueStudy.create(el, t, on);
    for (const button of el.querySelectorAll('[data-pa-mode]'))
      on(button, 'click', () => {
        const risk = button.dataset.paMode === 'cues';
        for (const choice of el.querySelectorAll('[data-pa-mode]'))
          choice.setAttribute('aria-pressed', String(choice === button));
        $('details').hidden = $('observed').hidden = risk;
        el.querySelector('#pc-detail').hidden = $('cues').hidden = !risk;
        el.querySelector('.pp-scroll').scrollTop = 0;
      });
    on($('observed'), 'click', (e) => {
      const button = e.target.closest('button');
      if (!button || button.disabled) return;
      const d = button.dataset;
      if (d.paSteps) steps = +d.paSteps;
      if (d.paMinute) minute = +d.paMinute;
      if (d.paMethod) method = d.paMethod;
      render();
      if (d.paMethod) el.querySelector(`[data-pa-method="${method}"]`).focus({ preventScroll: true });
    });
    render();
  }
  S.RolloutAudit = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
