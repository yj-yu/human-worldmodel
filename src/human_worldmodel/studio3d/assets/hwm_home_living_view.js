/* Every number on the decision card comes from one candidate, the same
 * person's day and the same forecast minute as the other candidates. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.HomeView,
    L = S.HomeLiving;
  const keys = Object.keys(L.fields).slice(1);
  const unit = { energy: 'kcal', carbs: 'g', retained: 'mL', bladder: 'mL', roomCO2: 'ppm', pressure: '%' };
  const title = (k, t) =>
    t(
      ...{
        energy: ['활동 에너지', 'Active energy'],
        carbs: ['섭취 탄수화물', 'Carbs eaten'],
        retained: ['수분 순변화', 'Net fluid change'],
        bladder: ['방광', 'Bladder'],
        roomCO2: ['실내 CO₂', 'Indoor CO₂'],
        pressure: ['수면 압력', 'Sleep pressure'],
        comfort: ['휴식', 'Rest'],
        rhythm: ['생활 리듬', 'Time use'],
        hands: ['손 씻기', 'Hand washing'],
        cleanup: ['식탁 정리', 'Clean up'],
        opening: ['창 닫기', 'Close window'],
        particles: ['들숨 PM₂.₅', 'Inhaled PM₂.₅'],
      }[k],
    );
  // Partial recipes retain their unrounded source even when the ordinary
  // food editor cannot reproduce an identical dose at the smaller weight.
  function recipe(e) {
    if (e.kind !== 'meal') return [];
    const original = S.Dynamics.offered(e);
    return original.items.map(({ id, grams }) => ({ id, grams: grams * (e.duration / original.duration) }));
  }
  function name(job, l) {
    const { t } = l,
      { id, input: e } = job;
    const minutes = e.duration + t('분', ' min');
    if (id === 'wait') return t('제자리 휴식', 'Rest here') + ' · ' + minutes;
    if (id === 'window') return B.actionName(e, l);
    if (id === 'sofa' || id === 'bed')
      return (id === 'sofa' ? t('소파에서 쉬기', 'Rest on sofa') : t('잠자기', 'Sleep')) + ' · ' + minutes;
    if (id === 'desk') return t('책상에서 타이핑', 'Type at desk') + ' · ' + minutes;
    if (id === 'toilet') return t('화장실 가기', 'Use the toilet');
    if (id === 'basin') return t('손 씻기', 'Wash hands');
    if (e.kind === 'dishes') return t('설거지', 'Wash dishes') + ' · ' + minutes;
    if (id === 'sink') return t('물 마시기', 'Drink water') + ' · ' + e.amount + ' mL';
    if (id === 'bike') return t('자전거', 'Bike') + ' ' + e.amount + ' W · ' + minutes;
    const portions = recipe(e);
    const food = portions.map((item) => t(...S.Foods.record(item.id).name)).join(' + ');
    return (
      (e.resumeAt === undefined ? '' : t('남은 ', 'Remaining ')) +
      food +
      ' · ' +
      Number(portions.reduce((s, x) => s + x.grams, 0).toFixed(1)) +
      ' g'
    );
  }
  function editor(plan, l) {
    const { t } = l;
    function field(k) {
      const [, lo, hi] = L.fields[k];
      const cap = ['roomCO2', 'bladder', 'pressure'].includes(k);
      const label =
        k === 'minutes'
          ? t('맡길 시간', 'Duration')
          : title(k, t) + (cap ? ' ≤' : k === 'retained' ? '' : ' ≥');
      return B.field('goal-' + k, label, plan.goal[k], lo, hi, unit[k] || t('분', 'min'));
    }
    return `<form id="hm-living">
      <p>${t('행동이 끝날 때마다 가상 신체와 집의 상태로 다음 행동을 고릅니다.', 'After each action the character chooses again using the simulated body and room.')}</p>
      ${field('minutes')}
      ${S.HomeForecastView?.editor(plan, l) ?? ''}
      <label>${t('생활 리듬', 'Time use')}<select id="hm-goal-mode">
      ${[
        ['off', '게임 목표만', 'Targets only'],
        ['weekday', '미국 평일', 'US weekday'],
        ['weekend', '미국 주말', 'US weekend'],
      ]
        .map(
          ([value, ko, en]) =>
            `<option value="${value}" ${plan.mode === value ? 'selected' : ''}>${t(ko, en)}</option>`,
        )
        .join('')}
      </select></label>
      <div id="hm-weight" hidden>
      <label for="hm-goal-preference">${t('일지 반영 강도', 'Diary influence')}<output id="hm-influence" for="hm-goal-preference"></output></label>
      <input type="range" id="hm-goal-preference" min="0" max="100" value="${plan.preference}">
      <label class="hm-manual"><input type="checkbox" id="hm-goal-history" ${plan.history ? 'checked' : ''}>${t('직전 활동 기억하기', 'Remember previous activity')}</label>
      <div id="hm-duration-toggle" hidden>
      <label class="hm-manual"><input type="checkbox" id="hm-goal-duration" ${plan.duration ? 'checked' : ''}>${t('직전 활동 길이도 반영', 'Include previous duration')}</label>
      <p>${t('활동이 두 번 바뀐 뒤부터 적용합니다. 효과는 작고, 1~4분 활동에서는 오차가 커졌습니다.', 'Starts after two changes. Gains were small and errors rose for 1–4 minute activities.')}</p>
      </div>
      </div>
      ${S.HomeAirGoalView?.editor(plan, t) ?? ''}
      <details id="hm-goals"><summary>${t('게임 목표 조절', 'Adjust game targets')}</summary>
        <p>${t('활동과 탄수화물은 시작 전 2시간부터 누적합니다. 0으로 두면 자전거나 간식을 고르지 않습니다. 수분은 하루 시작 대비 변화량이며 목표에서 ±45 mL까지 허용합니다.', 'Energy and carbs count from two hours before the run. Set either to zero to skip cycling or snacks. Net fluid is relative to day start with ±45 mL tolerance.')}</p>
        ${keys.map(field).join('')}
        <label class="hm-manual"><input type="checkbox" id="hm-goal-tidy" ${plan.tidy ? 'checked' : ''}>${t('다 먹은 접시 설거지도 고려하기 · 한 장에 3분', 'Consider washing finished plates · 3 min each')}</label>
        <label>${t('냉장고 후보', 'Fridge options')}<select id="hm-goal-food">
          <option value="all">${t('전체 음식', 'All foods')}</option>
          <option value="leftovers">${t('남은 접시만', 'Leftovers only')}</option>
          ${S.Foods.labels.map((id) => `<option value="${id}">${t(...S.Foods.record(id).name)}</option>`).join('')}
        </select></label>
        <p>${t('새 음식은 ½인분이나 1인분으로 비교합니다. 먹던 접시는 별도로 남은 양 안에서 고릅니다.', 'Compare a half or full serving of a new food. Unfinished plates are also available up to their remaining amounts.')}</p>
      </details>
      <section id="hm-pick" aria-live="polite"></section>
      ${B.manual(t, true)}
      <button class="hm-go" type="submit" data-hm="live-run">${S.WorldView.icon('play', 16)}${t('스스로 생활 시작', 'Start autoplay')}</button>
      <p class="hm-rules">${t('실험용 게임입니다. 선택을 건강 권고로 해석하지 마세요. 중지하면 그때까지 완료한 활동만 남습니다.', 'Experimental game. Choices are not health advice. Stop to keep only completed actions.')}</p>
    </form>`;
  }
  function options($) {
    return {
      search: $('goal-search')?.value,
      ...($('goal-filter')?.checked ? { airBudget: $('goal-budget').valueAsNumber } : {}),
      food: $('goal-food').value,
      tidy: $('goal-tidy').checked,
      mode: $('goal-mode').value,
      history: $('goal-history').checked,
      duration: $('goal-history').checked && $('goal-duration').checked,
      preference: $('goal-preference').valueAsNumber,
      ...Object.fromEntries(Object.keys(L.fields).map((k) => [k, $('goal-' + k).valueAsNumber])),
    };
  }
  const val = (v, k) => Number(v[k].toFixed(k === 'carbs' || k === 'pressure' ? 1 : 0));
  function readings(a, b, c, labels, highlight, l, result = false) {
    const goal = (k) => (k === 'retained' ? '≈' : ['carbs', 'energy'].includes(k) ? '≥' : '≤');
    return `<table class="hm-effects">
      <thead><tr><th></th>${labels.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>
      <tbody>${keys
        .map(
          (
            k,
          ) => `<tr ${highlight === k ? 'class="hm-reason"' : ''}><th scope="row">${title(k, l.t)} <small>${unit[k]}</small></th>
        ${[a, b, c].map((v, i) => `<td>${result && i === 1 ? goal(k) : ''}${val(v, k)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table>`;
  }
  function missing(job, t) {
    const items = recipe(job.input);
    if (!items.some((x) => S.Foods.record(x.id).per100.moisture === null)) return '';
    return `<p class="hm-rules">${t('수분 함량이 표시되지 않은 식품은 수분 계산에서 빠집니다.', 'Foods with unreported moisture contribute no water to the estimate.')}</p>`;
  }
  function activityLabels(t) {
    return {
      sleep: t('수면', 'Sleep'),
      eat: t('식사·음료', 'Food or drink'),
      household: t('집안일', 'Household'),
      work: t('일·공부', 'Work or study'),
      leisure: t('여가', 'Leisure'),
      exercise: t('운동·레포츠', 'Exercise'),
      other: t('기타', 'Other'),
    };
  }
  const pct = (n) => (100 * n).toFixed(1) + '%';
  // A counterfactual query never enters the decision, log or CSV.
  function lengthPlot(context, prior, selected, t) {
    const { wall, mode, current, elapsed, minutes } = context;
    const R = S.HomeRhythm,
      j = R.names.indexOf(prior);
    const labels = ['1–4', '5–14', '15–29', '30–59', '60–119', '120+'];
    const max = ((Number(wall) + 1200) % 1440) - Number(elapsed) - 1;
    const bars = [1, ...S.PriorDuration.cuts].map((lo, i) => {
      const hi = (S.PriorDuration.cuts[i] ?? 1440) - 1;
      const chosen = Number(selected) >= lo && Number(selected) <= hi;
      const recorded = Number(minutes) >= lo && Number(minutes) <= hi;
      const length = recorded ? Number(minutes) : lo;
      if (lo > max) return { label: labels[i], chosen: false };
      const p = R.predict(Number(wall), mode === 'weekend', current, Number(elapsed), prior, length);
      return { label: labels[i], value: p.probabilities[j], chosen, length };
    });
    const peak = Math.max(0.001, ...bars.map((x) => x.value || 0));
    return `<div class="hm-spell" role="group" aria-label="${t('직전 활동 시간에 따른 복귀 확률', 'Return probability by previous spell length')}">
      <p>${t('얼마나 오래 했을까? · 분', 'Time spent on that activity · min')}</p>
      <div>${bars
        .map(
          (
            x,
          ) => `<button type="button" data-hm="spell" data-spell="${x.length || ''}" ${x.length ? '' : 'disabled'} aria-pressed="${x.chosen}" aria-label="${x.label}${t('분', ' min')} · ${x.length ? pct(x.value) : t('일지 시작 전', 'Before diary start')}">
        <span>${x.length ? pct(x.value) : '–'}</span><i aria-hidden="true" style="--level:${((x.value || 0) * 100) / peak}%"></i><span>${x.label}</span>
      </button>`,
        )
        .join('')}</div>
      <small>${t('15분 뒤 복귀 확률 · 눌러서 비교', 'Return in 15 min · choose a range')}</small>
    </div>`;
  }
  function returnChart(context, prior, t, selected = null) {
    const { wall, mode, current, elapsed, previous, minutes } = context;
    const label = activityLabels(t),
      R = S.HomeRhythm;
    const v = R.predict(Number(wall), mode === 'weekend', current, Number(elapsed), prior, selected);
    const { control, conditional, switchProbability: q } = v;
    const i = R.names.indexOf(prior);
    const actual = previous === prior && (!selected || Number(minutes) === selected);
    const left = selected ? v.history : control;
    const diff = 100 * q * (conditional[i] - (v.calibrated ?? 0));
    return `<div class="hm-return-stats" data-history="${actual ? 'observed' : 'example'}">
      <p>${actual ? t('기록에 있는 직전 활동', 'Recorded previous activity') + (selected ? ' · ' + minutes + t('분', ' min') : '') : t('가정한 상황 · 선택과 기록에 영향 없음', 'What if · no effect on choices or history')}</p>
      <div><b>${pct(q)}</b> ${t('15분 뒤 활동이 달라질 확률', 'Chance of a different activity in 15 min')}</div>
      <div><b>${pct(q * conditional[i])}</b> ${t('복귀 확률 · ', 'Overall return · ')}${label[prior]}</div>
      ${selected ? `<p class="hm-spell-diff">${t('길이 없이 보정하면 ', 'Calibrated without length ')}${pct(q * v.calibrated)} · ${diff > 0 ? '+' : ''}${diff.toFixed(2)}${t('%p 차이', ' pp difference')}</p>` : ''}
      <p>${t('활동이 바뀐 경우만 100%로 보면', 'Among changes only, rescaled to 100%')}</p>
      <table class="hm-effects"><thead><tr><th>${t('활동', 'Activity')}</th><th>${selected ? t('직전 포함', 'History') : t('경과만', 'Elapsed')}</th><th>${selected ? t('길이 포함', 'Duration') : t('직전 포함', 'History')}</th></tr></thead>
      <tbody>${R.names
        .map((k, j) =>
          k === current
            ? ''
            : `<tr data-next="${k}" class="${i === j ? 'hm-reason' : ''}"><th scope="row">${label[k]}</th>
      <td style="--odds:${100 * left[j]}%">${pct(left[j])}</td><td style="--odds:${100 * conditional[j]}%">${pct(conditional[j])}</td></tr>`,
        )
        .join('')}</tbody></table>
    </div>`;
  }
  function changeHistory(select, l) {
    const box = select.closest('.hm-return');
    const prior = box.querySelector('.hm-prior').value;
    const plot = box.querySelector('.hm-spell');
    let selected = null;
    if (plot) {
      const button = select.matches('[data-spell]');
      selected = Number(
        button ? select.dataset.spell : plot.querySelector('[aria-pressed=true]').dataset.spell,
      );
      if (button) {
        for (const choice of plot.querySelectorAll('[data-spell]'))
          choice.setAttribute('aria-pressed', String(choice === select));
      } else plot.outerHTML = lengthPlot(box.dataset, prior, selected, l.t);
    }
    box.querySelector('.hm-return-result').innerHTML = returnChart(box.dataset, prior, l.t, selected);
  }
  function historyPanel(c, l) {
    if (!c.history) return '';
    const { t } = l,
      label = activityLabels(t),
      f = c.pattern;
    const ok = f.current && f.elapsed !== null;
    const { current, elapsed, wall } = ok ? f : { current: 'eat', elapsed: 15, wall: 735 };
    const { previous, previousMinutes: minutes } = f;
    const max = ((wall + 1200) % 1440) - elapsed - 1;
    const selected = c.duration && S.PriorDuration && max >= 1 ? minutes || Math.min(15, max) : null;
    const context = { current, elapsed, wall, mode: c.mode, previous, minutes };
    const start = previous || (current === 'work' ? 'leisure' : 'work');
    const summary = previous
      ? `${t('직전', 'Previous')} · ${label[previous]}  →  ${label[current]}`
      : t('직전 활동을 가정해 보기', 'Try a previous activity');
    return `${previous ? '' : `<p>${t('서로 다른 두 활동이 기록되면 직전 활동을 반영합니다.', 'History starts after two distinct activities are recorded.')}</p>`}
    <details class="hm-return" data-wall="${wall}" data-current="${current}" data-mode="${c.mode}" data-elapsed="${elapsed}" data-previous="${previous || ''}" data-minutes="${minutes || ''}">
      <summary>${summary}</summary>
      <p>${ok ? t('현재', 'Now') : t('예시', 'Example')} · ${S.WorldView.clock(wall)} · ${label[current]} ${elapsed}${t('분 경과', ' min elapsed')}</p>
      <label>${t('직전 활동', 'Previous activity')}<select class="hm-prior">${S.HomeRhythm.names
        .filter((k) => k !== current)
        .map(
          (k) =>
            `<option value="${k}" ${k === start ? 'selected' : ''}>${label[k]}${k === previous ? t(' · 기록', ' · recorded') : ''}</option>`,
        )
        .join('')}</select></label>
      ${c.duration && !minutes ? `<p>${t('직전 활동의 시작과 끝이 모두 기록되기 전입니다. 아래 길이 비교는 선택에 쓰이지 않습니다.', 'Both boundaries are needed. Length examples here do not affect the choice.')}</p>` : ''}
      ${selected ? lengthPlot(context, start, selected, t) : ''}
      <div class="hm-return-result" aria-live="polite">${returnChart(context, start, t, selected)}</div>
      <p>${selected ? t('왼쪽은 직전 활동을, 오른쪽은 길이까지 반영합니다. 같은 분류로 돌아가도 하던 일을 이어갔는지는 알 수 없습니다.', 'History uses the previous category. Duration adds its length. A match may be a different task in that category.') : t('두 열 모두 시각·현재 활동·경과 시간을 씁니다. 오른쪽은 직전 활동까지 반영합니다.', 'Both columns use the time, current activity and duration. History also includes the previous activity.')}</p>
      ${S.WorldView.research(t, c.duration ? 'duration' : 'destination')}
    </details>`;
  }
  function diary(c, day, l) {
    if (!c.mode || c.mode === 'off') return '';
    const { t } = l;
    if (!c.pattern)
      return `<p class="hm-rules">${t('03:45~03:59에는 같은 일지에서 15분 뒤를 볼 수 없어 목표만 적용합니다.', 'From 03:45 to 03:59 the same diary has no 15-minute target. Using game targets alone.')}</p>`;
    const { current, elapsed, probabilities: p, reference } = c.pattern;
    const label = activityLabels(t);
    const lead = S.HomeRhythm.names[p.indexOf(Math.max(...p))];
    const context = current
      ? label[current] +
        ' · ' +
        (elapsed === null ? t('시작 시각 미상', 'Unknown onset') : elapsed + t('분 경과', ' min elapsed'))
      : t('첫 활동 전 · 시간대만 사용', 'No prior activity · clock only');
    const when = l.at(day.start, c.at + 15);
    return `<section class="hm-rhythm" data-day-type="${c.mode}">
     <header><b>${when} · ${t('15분 뒤 활동', 'In 15 minutes')}</b><small>${t('미국', 'US')} ${c.mode === 'weekday' ? t('평일', 'weekday') : t('주말', 'weekend')}</small></header>
     <p>${context}</p>
     <div class="hm-distribution" aria-hidden="true">${S.HomeRhythm.names.map((k, i) => `<i class="hm-cat-${k}" style="width:${p[i] * 100}%"></i>`).join('')}</div>
     <details class="hm-odds"><summary>${label[lead]} ${pct(Math.max(...p))} · ${t('전체 확률', 'All probabilities')}</summary>
      <table class="hm-effects"><thead><tr><th>${t('활동', 'Activity')}</th>${current ? `<th>${c.pattern.previous ? t('기억 끔', 'Memory off') : t('경과 제외', 'No elapsed')}</th>` : ''}<th>${t('예측', 'Forecast')}</th></tr></thead>
       <tbody>${S.HomeRhythm.names.map((k, i) => `<tr data-category="${k}"><th scope="row"><i class="hm-cat-${k}"></i>${label[k]}</th>${current ? `<td>${pct(c.pattern.previous ? c.pattern.baseline[i] : reference[i])}</td>` : ''}<td>${pct(p[i])}</td></tr>`).join('')}</tbody></table>
       <p>${t('2022~24년 미국 성인 생활시간조사(ATUS)에서 학습했습니다. 수면은 장소 미상이고, 기타에는 외출과 개인 용무가 포함됩니다.', 'Fitted to 2022–24 US adult time diaries (ATUS). The sleep location was unobserved. Other includes time away and personal care.')}</p>
       <p>${c.history ? t('2018~19년 일지에서 활동이 바뀔 때 다음 활동을 1순위로 맞힌 비율은 경과 모델 47.6%, 직전 포함 48.6%입니다.', 'Among changes in 2018–19, the top destination matched 47.6% with Elapsed and 48.6% with History.') : t('2025년에 실제로 활동이 바뀐 시점에서 일곱 분류 중 1순위가 맞은 비율은 1.3%였습니다.', 'The top of all seven classes matched 1.3% of actual changes in 2025.')}
       ${t('각 활동의 확률과 시간에 비례해 점수를 조정합니다. 기타에는 가점이 없습니다.', 'Game bonuses scale with probability and duration up to 15 min. Other gets no bonus.')}</p>
     </details>
     ${c.pattern.previousMinutes ? `<p class="hm-recall-pick">${t('직전 활동', 'Previous')} · ${label[c.pattern.previous]} ${c.pattern.previousMinutes}${t('분', ' min')} · ${c.best === c.noDuration ? t('길이 없이도 같은 선택', 'Same choice without length') : t('길이를 빼면 ', 'Without length, ') + name(c.noDuration.job, l)}</p>` : ''}
     ${historyPanel(c, l)}
     ${c.pattern.previous ? `<p class="hm-recall-pick">${c.best === c.noHistory ? t('직전 활동을 빼도 같은 선택', 'Same choice with memory off') : t('기억을 끄면 ', 'Memory off would choose ') + name(c.noHistory.job, l)}</p>` : ''}
     <p class="hm-unaided">${t('강도', 'Influence')} ${c.preference}% · ${c.unaided === c.best ? t('목표만 쓸 때와 같은 선택', 'Same choice as targets alone') : t('목표만 쓰면 ', 'Targets alone would choose ') + name(c.unaided.job, l)}</p>
    </section>`;
  }
  function forecast(c, day, l) {
    const { t } = l,
      { best, rows, base } = c;
    const when = l.at(day.start, c.horizon);
    return `${S.HomeForecastView?.card(c, day, l) ?? ''}<div class="hm-living-choice" data-job="${best.job.id}">
      <div><b>${name(best.job, l)}</b><small>${title(c.reason, t)}</small></div>
      <p>${when} · ${t('첫 행동 뒤 쉬는 경우의 예측', 'Forecast with rest after the first action')}</p>
      ${readings(c.now, base.after, best.after, [t('현재', 'Now'), t('제자리', 'Stay'), t('선택', 'Pick')], c.reason, l)}
      ${c.now.dishes || best.after.dishes ? `<p>${t('남은 설거지', 'Washing left')} · ${c.now.dishes} → ${best.after.dishes}${t('분', ' min')}</p>` : ''}
      ${c.air ? S.HomeAirGoalView.forecast(c, best, day, l) : ''}
      ${missing(best.job, t)}
    </div>
    ${diary(c, day, l)}
    <details class="hm-reasons"><summary>${t('행동 ' + rows.length + '개 비교하기', 'How ' + rows.length + ' actions ranked')}</summary>
      <p>${t('목표에서 벗어난 정도와 이동·창문 개방 등에 매긴 비용을 더합니다. 낮을수록 우선합니다. 숫자를 눌러 결과를 비교하세요.', 'The score adds target misses and small costs such as walking and window opening. Lower scores win. Expand any row to compare.')}</p>
      ${rows
        .map(
          (
            r,
          ) => `<details class="hm-alternative"><summary><strong>${r.score.toFixed(3)}</strong>${name(r.job, l)}</summary>
        <p>${r.metres.toFixed(1)} m · ${l.at(day.start, c.at)} → ${l.at(day.start, r.end)}</p>
        ${r.cost.rhythm == null ? '' : `<p>${t('목표 점수', 'Targets')} ${r.neutral.toFixed(3)} + ${t('생활 리듬', 'Time use')} ${r.cost.rhythm.toFixed(3)}</p>`}
        ${readings(c.now, base.after, r.after, [t('현재', 'Now'), t('제자리', 'Stay'), t('비교', 'Trial')], null, l)}
        ${c.air ? S.HomeAirGoalView.forecast(c, r, day, l, true) : ''}
        ${missing(r.job, t)}
      </details>`,
        )
        .join('')}
    </details>`;
  }
  function summary(session, day, l) {
    const { t } = l,
      { plan, steps } = session;
    const elapsed = day.at - plan.start;
    const now = L.state(day, plan);
    return `<div id="hm-lived">
      <div class="hm-living-choice">
        <div><b>${l.at(day.start, plan.start)} → ${l.at(day.start, day.at)}</b><small>${elapsed}${t('분', ' min')}</small></div>
        <p>${t('게임 목표와 모의 결과', 'Targets and simulated result')}</p>
        ${readings(steps[0].now, plan.goal, now, [t('시작', 'Start'), t('목표', 'Goal'), t('결과', 'End')], null, l, true)}
      </div>
      ${plan.airBudget ? S.HomeAirGoalView.summary(session, day, l) : ''}
      <h4>${t('어떻게 골랐을까?', 'How were the choices made?')}</h4>
      ${plan.duration ? `<p class="hm-change-total">${t('길이 적용', 'Length used')} · ${steps.filter((s) => s.pattern?.previousMinutes).length} / ${steps.length} · ${t('선택 변경', 'Changed pick')} ${steps.filter((s) => s.best !== s.noDuration).length}</p>` : ''}
      ${plan.history ? `<p class="hm-change-total">${t('직전 활동으로 달라진 선택', 'Choices affected by history')} · ${steps.filter((s) => s.best !== s.noHistory).length} / ${steps.length}</p>` : ''}
      <p>${t('각 시점의 예측은 첫 행동 뒤에 쉬는 경우입니다. 그다음 선택에 따라 결과가 달라집니다.', 'Each forecast assumes rest after that choice. Later decisions change the outcome.')}</p>
      ${plan.search === 'shortlist' ? `<p class="hm-change-total">${t('후보를 좁힌 선택', 'Decisions with a short list')} · ${steps.filter((s) => !s.search.reason).length} / ${steps.length}</p>` : ''}
      ${steps.map((s, i) => `<details class="hm-decision" data-step="${i}"><summary><time>${l.at(day.start, s.at)}</time> ${name(s.best.job, l)}${s.best !== s.noHistory ? ` <b class="hm-recall-pick">${t('기억 영향', 'History changed pick')}</b>` : ''}</summary></details>`).join('')}
      ${B.action('live-save', t('선택과 대안 CSV 저장', 'Export choices CSV'), 'folder', 'hm-secondary')}
      ${B.action('live-journal', t('몸 상태와 활동 기록', 'Body and activity'), 'pulse', 'hm-secondary')}
      ${B.action('back', t('직접 움직이기', 'Take control'), 'profile', 'hm-go')}
    </div>`;
  }
  function mountLog(content, session, l) {
    if (session.plan.airBudget) S.HomeAirGoalView.mount(content, session, l);
    // Even a short run can include hundreds of simulated alternatives.
    // Only build their tables when someone opens the corresponding visit.
    content.querySelectorAll('.hm-decision').forEach((box, i) => {
      box.addEventListener(
        'toggle',
        () => {
          box.insertAdjacentHTML('beforeend', forecast(session.steps[i], session.day, l));
        },
        { once: true },
      );
    });
  }
  function csv(session) {
    const fields = [
      'decision',
      'rank',
      'minute',
      'horizon_minute',
      'candidate_end_minute',
      'chosen',
      'station',
      'action',
      'amount',
      'duration_min',
      'opening_pct',
      'recipe',
      'resume_from_minute',
      'path_m',
      'score',
      'reason',
      'fridge_menu',
      'simulated_end_minute',
    ];
    const tags = [
      'active_kcal',
      'eaten_carbs_g',
      'net_water_ml',
      'bladder_ml',
      'room_co2_ppm',
      'sleep_pressure_pct',
    ];
    const diaryNames = session.plan.mode === 'off' ? [] : S.HomeRhythm.names;
    const activityFields = diaryNames.length
      ? [
          'atus_profile',
          'influence_pct',
          'atus_origin',
          'elapsed_min',
          'atus_target_wall_minute',
          'score_without_atus',
          'atus_cost',
          'top_without_atus',
          ...diaryNames.map((k) => 'atus_p_' + k),
          ...diaryNames.map((k) => 'no_elapsed_p_' + k),
        ]
      : [];
    if (session.plan.history)
      activityFields.push(
        'previous_activity',
        'history_used',
        'switch_probability',
        'score_without_history',
        'top_without_history',
        ...diaryNames.map((k) => 'no_history_p_' + k),
        ...diaryNames.map((k) => 'elapsed_given_change_' + k),
        ...diaryNames.map((k) => 'history_given_change_' + k),
      );
    if (session.plan.duration)
      activityFields.push(
        'previous_minutes',
        'duration_used',
        'score_without_duration',
        'top_without_duration',
        'calibrated_return_given_change',
        ...diaryNames.map((k) => 'duration_given_change_' + k),
      );
    const trace = session.plan.airBudget && S.HomeAirGoal.account(session.day, session.plan);
    const data = [
      fields.concat(
        ...['goal', 'now', 'predicted', 'simulated_end'].map((prefix) => tags.map((k) => prefix + '_' + k)),
        [
          'tidy_enabled',
          'now_dishes_min',
          'predicted_dishes_min',
          'simulated_end_dishes_min',
          'cleanup_cost',
        ],
        activityFields,
        session.plan.search ? (S.HomeForecastView?.fields ?? []) : [],
        trace ? S.HomeAirGoalView.fields : [],
      ),
    ];
    for (const [index, step] of session.steps.entries()) {
      const next = session.steps[index + 1];
      const observed = next?.now ?? L.state(session.day, session.plan);
      for (const [rank, row] of step.rows.entries()) {
        const { input: e, id } = row.job;
        data.push([
          index + 1,
          rank + 1,
          step.at,
          step.horizon,
          row.end,
          Number(row === step.best),
          id,
          e.kind,
          e.amount ?? '',
          e.duration ?? (id === 'window' ? 0 : 1),
          e.opening ?? '',
          recipe(e)
            .map((x) => x.id + '@' + Number(x.grams.toFixed(6)))
            .join('+'),
          e.resumeAt ?? '',
          row.metres.toFixed(4),
          row.score.toFixed(6),
          row === step.best ? step.reason : '',
          session.plan.food,
          row === step.best ? (next?.at ?? session.day.at) : '',
          ...[session.plan.goal, step.now, row.after, row === step.best ? observed : null].flatMap((v) =>
            keys.map((k) => (v ? +v[k].toFixed(6) : '')),
          ),
          Number(session.plan.tidy),
          step.now.dishes,
          row.after.dishes,
          row === step.best ? observed.dishes : '',
          row.cost.cleanup.toFixed(6),
          ...(diaryNames.length
            ? [
                step.mode,
                step.preference,
                step.pattern?.current ?? '',
                step.pattern?.elapsed ?? '',
                step.pattern ? (step.pattern.wall + 15) % 1440 : '',
                row.neutral.toFixed(6),
                (row.cost.rhythm ?? 0).toFixed(6),
                Number(row === step.unaided),
                ...diaryNames.map((_, j) => step.pattern?.probabilities[j].toFixed(8) ?? ''),
                ...diaryNames.map((_, j) => step.pattern?.reference[j].toFixed(8) ?? ''),
              ]
            : []),
          ...(session.plan.history
            ? [
                step.pattern?.previous ?? '',
                Number(!!step.pattern?.previous),
                step.pattern?.switchProbability?.toFixed(8) ?? '',
                row.noHistoryScore.toFixed(6),
                Number(row === step.noHistory),
                ...['baseline', 'control', step.pattern?.history ? 'history' : 'conditional'].flatMap((key) =>
                  diaryNames.map((_, j) => step.pattern?.[key]?.[j].toFixed(8) ?? ''),
                ),
              ]
            : []),
          ...(session.plan.duration
            ? [
                step.pattern?.previousMinutes ?? '',
                Number(!!step.pattern?.previousMinutes),
                row.noDurationScore.toFixed(6),
                Number(row === step.noDuration),
                step.pattern?.calibrated?.toFixed(8) ?? '',
                ...diaryNames.map((_, j) =>
                  step.pattern?.previousMinutes ? step.pattern.conditional[j].toFixed(8) : '',
                ),
              ]
            : []),
          ...(session.plan.search ? (S.HomeForecastView?.cells(step.search, row.model) ?? []) : []),
          ...(trace ? S.HomeAirGoalView.cells(step, row, trace, next?.at ?? session.day.at) : []),
        ]);
      }
    }
    return new Blob([data.map((row) => row.join(',')).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeLivingView = Object.freeze({
    editor,
    name,
    options,
    forecast,
    summary,
    mountLog,
    csv,
    title,
    changeHistory,
  });
})(globalThis);
