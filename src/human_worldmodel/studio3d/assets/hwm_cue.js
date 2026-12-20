/* Conditional expectation over recorded watch errors. No per-user forecast. */
(function (S) {
  'use strict';
  const percent = (v, n = 1) => (v === null ? '—' : (100 * v).toFixed(n) + '%');
  const num = (v) => v.toLocaleString('en-US');
  const signed = (v, n = 2) => {
    const a = Math.abs(v).toFixed(n);
    return (Number(a) ? (v < 0 ? '−' : '+') : '') + a;
  };
  const FMAX = 0.15;
  function expectation(row, s, f) {
    if (![s, f].every((x) => Number.isFinite(x) && x >= 0 && x <= 1))
      throw new RangeError('Expected probabilities');
    const changes = {},
      values = {};
    for (const [k, [base, a, b]] of Object.entries(row.terms)) {
      changes[k] = s * a + f * b;
      values[k] = base + changes[k];
    }
    const [, a, b] = row.terms.score;
    const rate = s * row.p + f * (1 - row.p);
    return {
      changes,
      values,
      rate,
      precision: rate ? (s * row.p) / rate : null,
      crossover: (-s * a) / b,
      // Each omission uses the same switch rule. Its zero is linear in s.
      omissions: row.anchor.map((v) => (v * s) / 0.8),
      high: (1 - s) * row.active + s * row.announced,
    };
  }
  function plot(row, s, f, now, t) {
    const [, a, b] = row.terms.score;
    const max = Math.ceil(FMAX * b),
      min = Math.min(Math.floor(a), -Math.ceil(0.18 * max));
    const y = (v) => (100 * (max - v)) / (max - min);
    const x = (100 * f) / FMAX;
    const z = y(0),
      end = y(s * a + FMAX * b),
      start = y(s * a);
    const zero = (100 * now.crossover) / FMAX;
    const fmt = (v) => signed(v, 0);
    const tag = (x, y, label, cls) => `<i style="top:${y}%;left:${x}%" class="${cls}">${label}</i>`;
    const hint = t(
      '잘못된 예고 비율별 평균 구간 점수의 변화',
      'Mean interval score change by false-positive rate',
    );
    return `<div class="pc-axes" role="img" aria-label="${hint} · ${percent(f)} → ${signed(now.changes.score)} bpm">
      <div class="pc-plane" style="--zero:${z}%">
       ${[0, 5, 10, 15].map((v) => tag((v * 100) / 15, 100, v + '%', 'pc-x')).join('')}
       ${tag(0, 0, fmt(max), 'pc-y')}${tag(0, z, '0', 'pc-y')}${tag(0, 100, fmt(min), 'pc-y')}
       <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
         <path stroke="#86b1c1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" d="M0 ${z} H100"/>
         <path stroke="#6edfc8" stroke-width="2.5" vector-effect="non-scaling-stroke" d="M0 ${start} L${zero} ${z}"/>
         <path stroke="#ffaf78" stroke-width="2.5" vector-effect="non-scaling-stroke" d="M${zero} ${z} L100 ${end}"/>
       </svg>
       <i class="pc-pivot" style="top:${z}%;left:${zero}%"></i>
       <i class="pc-cursor" style="left:${x}%"></i>
       <i class="pc-point" style="top:${y(now.changes.score)}%;left:${x}%"></i>
      </div>
    </div>`;
  }
  function markup(t) {
    const control = (id, title, value, max, step, description) => `<div class="pc-control">
        <label for="pc-${id}"><span>${title}</span><b id="pc-${id}-out"></b></label>
        <input type="range" id="pc-${id}" min="0" max="${max}" step="${step}" value="${value}" aria-describedby="pc-${id}-desc">
        <small id="pc-${id}-desc">${description}</small>
    </div>`;
    const group = t('자료 선택', 'Select records');
    return `<div id="pa-cues" hidden>
     <div class="pa-head"><div><small>${t('가정 실험 · 심박과 걸음 수', 'Sensitivity test · watch data')}</small>
      <h3>${t('걷겠다는 예고가 틀린다면?', 'What if the plan is wrong?')}</h3></div>
      <select id="pc-site" aria-label="${group}">
       <option value="survey">${t('Fitbit · 4–5월', 'Fitbit · Apr–May')}</option>
       <option value="development">${t('HUPA · 개발 자료', 'HUPA · development')}</option>
       <option value="early">${t('Fitbit · 앞 기간', 'Fitbit · earlier')}</option>
      </select>
     </div>
     <div class="pp-row"><div class="pp-pills" aria-label="${t('예측 시점', 'Horizon')}" role="group">
       ${[30, 60, 120].map((k) => `<button type="button" data-pc-minute="${k}" aria-pressed="${k === 60}">${k}${t('분', ' min')}</button>`).join('')}</div>
       <button type="button" id="pc-reset">${t('초기값', 'Reset')}</button>
     </div>
     <p>${t('목표 시점 직전 5분에 300보 이상 걸을 것이라는 예고를 받으면 심박 예측을 바꿉니다. 실제 예고 기록이 없어 아래 두 비율을 가정합니다.', 'A cue switches to a forecast for at least 300 steps in the final five minutes. No intentions were recorded. Set two hypothetical rates.')}</p>
     <div class="pc-inputs">
       ${control('s', t('맞게 예고', 'True positives'), 80, 100, 1, t('300보 이상 걸었을 때 미리 알린 비율', 'Cue given when steps reached 300'))}
       ${control('f', t('잘못 예고', 'False positives'), 5, 15, 0.1, t('300보 미만 걸었을 때도 예고한 비율', 'Cue given when steps stayed below 300'))}
     </div>
     <div class="pc-card">
       <div id="pc-summary" class="pa-big" aria-live="polite"></div>
       <div class="pp-row"><small>${t('평균 구간 점수 변화 · bpm', 'Mean score change · bpm')}</small><small>${t('낮을수록 좋음', 'Lower is better')}</small></div>
       <div id="pc-plot"></div>
       <div class="pp-row"><small>${t('잘못 예고한 비율', 'False-positive rate')}</small>
        <small class="pc-key">${t('점수가 같아지는 지점', 'Equal score')} <b id="pc-crossing"></b></small>
       </div>
     </div>
     <small>${t('입력은 집단 통계에만 적용됩니다. 실제 걷기의 효과나 현재 전신의 변화를 나타내지 않습니다.', 'Only group statistics change. This does not measure the effect of walking or update the simulated body.')}</small>
    </div>`;
  }
  function create(el, t, on) {
    const $ = (id) => el.querySelector('#pc-' + id);
    const label = (k, v, c) => `<div><span>${k}</span><b class="pa-${c}">${v}</b></div>`;
    const row = (k, v) => `<div class="pp-row"><span>${k}</span><b>${v}</b></div>`;
    const data = S.RolloutData.research.cues;
    let minute = 60;
    function display() {
      const site = $('site').value,
        d = data[site][minute];
      const s = $('s').valueAsNumber / 100,
        f = $('f').valueAsNumber / 100;
      const result = expectation(d, s, f);
      const m = result.changes.score;
      const people = t('명', ' people'),
        unit = site === 'development' ? people : t('개 ID', ' IDs');
      for (const btn of el.querySelectorAll('[data-pc-minute]'))
        btn.setAttribute('aria-pressed', String(+btn.dataset.pcMinute === minute));
      for (const [id, value] of [
        ['s', percent(s, 0)],
        ['f', percent(f)],
      ]) {
        $(id + '-out').textContent = value;
        $(id).setAttribute('aria-valuetext', value);
      }
      $('summary').innerHTML =
        label(t('구간 점수 변화', 'Score change'), signed(m), m < 0 ? 'all' : m > 0 ? 'high' : 'gap') +
        label(t('예고 적중률', 'Cue precision'), percent(result.precision), 'gap') +
        label(t('300보 이상 포함률', 'High coverage'), percent(result.high), 'gap');
      $('plot').innerHTML = plot(d, s, f, result, t);
      $('crossing').textContent = percent(result.crossover, 2);
      const dataRow = (k, key, fn) =>
        `<span>${k}</span><b>${fn(d.terms[key][0])}</b><b>${fn(result.values[key])}</b>`;
      const asValue = (v) => v.toFixed(2);
      $('detail').innerHTML = `<div class="pa-details">
       <h3>${t('예고를 반영하면', 'Using a cue')}</h3>
       <p>${t('심박과 걸음 수를 학습한 모델입니다. 예고가 없을 때는 과거 2시간만 보고, 예고가 있을 때는 걸음이 많았던 상황에서 배운 값으로 전환합니다.', 'A separate watch model uses the past two hours. A cue switches to a forecast learned from high-step endpoints.')}</p>
       <div class="pp-box">
        <div class="pp-row"><strong>${t('전체 평균', 'All records')}</strong><small>${d.groups}${unit} · ${num(d.total)}${t('개 시점', ' origins')}</small></div>
        <div class="pa-metrics pc-metrics">
          <span>${t('지표', 'Metric')}</span><span>${t('이력만', 'History')}</span><span>${t('예고 반영', 'With cue')}</span>
          ${dataRow(t('평균 절대 오차', 'Mean abs. error'), 'mae', asValue)}
          ${dataRow(t('포함률', 'Coverage'), 'coverage', percent)}
          ${dataRow(t('구간 전체 폭', 'Full width'), 'width', asValue)}
          ${dataRow(t('구간 점수', 'Interval score'), 'score', asValue)}
        </div>
        <small>${t('포함률을 제외한 단위는 bpm입니다. 구간 점수는 전체 폭과 범위를 벗어난 거리에 따라 커집니다.', 'Except for coverage, values are in bpm. The score penalizes width and errors beyond the limits.')}</small>
       </div>
       ${row(t('300보 이상인 비율', 'High steps'), percent(d.p, 2))}
       ${row(t('예고가 나오는 비율', 'Cue frequency'), percent(result.rate, 2))}
       ${row(t('예고 중 실제 300보 이상', 'High steps given cue'), percent(result.precision))}
       <small>${result.rate === 0 ? t('예고가 없어 적중률을 계산할 수 없습니다.', 'Precision is undefined when no cues occur.') : t('300보 미만이 더 흔해서 잘못 예고하는 비율이 작아도 적중률이 낮아질 수 있습니다.', 'Most times have fewer than 300 steps, so even a small false-positive rate can lower precision.')}</small>
       <div class="pa-mean">
        <h3>${t('대상 하나를 빼면?', 'Omit one group at a time')}</h3>
        ${row(t('점수가 같아지는 지점', 'Break-even rate'), result.omissions.map((v) => percent(v, 2)).join('–'))}
        <small>${t('보정값은 고정하고 대상을 하나씩 제외해 다시 계산한 최솟값과 최댓값입니다. 신뢰구간은 아닙니다.', 'We kept calibration fixed and report the lowest and highest equal-score points across omissions.')}</small>
       </div>
       <div class="pa-mean">
        <h3>${t('같은 대상에서 본 포함률', 'Coverage in matched records')}</h3>
        <small>${d.matched}${unit} · ${num(d.high)}${t('개 활동 시점', ' high-step endpoints')}</small>
        ${row(t('이력만 · 전체', 'History only · overall'), percent(d.direct))}
        ${row(t('이력만 · 300보 이상', 'History only · high steps'), percent(d.active))}
        ${row(t('예고 반영 · 300보 이상', 'With cue · high steps'), percent(result.high))}
       </div>
       <small>${t('걸음이 많은 시점 안에서는 ‘맞게 예고’ 비율만 포함률에 영향을 줍니다. 두 조건 모두 대상별로 같은 가중치를 줬습니다.', 'Only sensitivity changes high-step coverage under this assumption. Each ID receives equal weight.')}</small>
       <p>${site === 'development' ? t('스페인 HUPA 자료에서 학습과 평가 대상을 분리했습니다.', 'Training, calibration and evaluation used different people in HUPA, Spain.') : t('Fitbit 자료는 다른 ID로 폭을 보정했습니다. 두 기간에 같은 ID가 있어 합산할 수 없습니다.', 'Intervals are adjusted on the other Fitbit IDs. The two periods overlap in IDs.')}</p>
       <small>${t('이전에 살펴본 자료로 진행한 탐색 실험입니다. 같은 걸음 조건 안에서 예고 여부와 오차가 독립이라고 가정합니다.', 'Exploratory analysis on previously assessed data. We assume cue assignment and error are independent within each step group.')}</small>
       <p class="pp-credit">${S.RolloutData.research.credits.slice(2, 4).join(' ')} · tools/evidence/CUE.md</p>
       </div>`;
    }
    on($('s'), 'input', display);
    on($('f'), 'input', display);
    on($('site'), 'change', display);
    on($('reset'), 'click', () => {
      $('s').value = '80';
      $('f').value = '5';
      minute = 60;
      $('site').value = 'survey';
      display();
    });
    for (const b of el.querySelectorAll('[data-pc-minute]'))
      on(b, 'click', () => {
        minute = +b.dataset.pcMinute;
        display();
      });
    function move(e) {
      const rect = $('plot').querySelector('.pc-plane').getBoundingClientRect();
      if (!rect.width) return;
      $('f').value = String(100 * FMAX * Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
      display();
    }
    on($('plot'), 'pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      $('plot').setPointerCapture(e.pointerId);
      move(e);
    });
    on($('plot'), 'pointermove', (e) => {
      if ($('plot').hasPointerCapture(e.pointerId)) move(e);
    });
    display();
  }
  S.CueStudy = Object.freeze({ expectation, markup, create });
})(globalThis.HWMStudio);
