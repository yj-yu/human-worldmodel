/* Controls and forecast for a deadline in the apartment. Forecasts stay
 * separate from the committed visit log, including after a re-plan. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.HomeView,
    T = S.HomeTasks;
  const title = (k, t) =>
    t(
      ...{
        cook: ['라면 끓이기', 'Cook ramen'],
        cool: ['식히며 쉬기', 'Rest while cooling'],
        serve: ['식탁에서 먹기', 'Eat at the table'],
        resume: ['남은 라면 마저 먹기', 'Finish the bowl'],
        tidy: ['설거지', 'Wash dishes'],
        bike: ['자전거', 'Cycle'],
        drink: ['물 마시기', 'Drink water'],
        bladder: ['화장실', 'Use toilet'],
        hands: ['손 씻기', 'Wash hands'],
        walk: ['이동', 'Walk'],
      }[k],
    );
  function editor(plan, { t }) {
    const { goal: g } = plan;
    const field = (key, label, unit) => {
      const [, lo, hi] = T.fields[key];
      return B.field('task-' + key, label, g[key], lo, hi, unit);
    };
    const toggle = (k, name) =>
      `<label class="hm-manual"><input type="checkbox" id="hm-task-${k}" ${g[k] ? 'checked' : ''}>${name}</label>`;
    return `<form id="hm-tasks" class="hm-schedule">
   <div class="hm-task-flags">${toggle('meal', t('라면 한 그릇', 'Ramen'))}${toggle('tidy', t('설거지', 'Dishes'))}</div>
   ${field('minutes', t('제한 시간', 'Time limit'), t('분', 'min'))}
   ${B.select(
     'task-priority',
     t('우선순위', 'Priority'),
     [
       ['time', t('빨리 끝내기', 'Finish sooner')],
       ['electric', t('조리 전력량 줄이기', 'Less hob energy')],
       ['distance', t('적게 걷기', 'Shorter walk')],
     ],
     plan.priority,
   )}
   <details id="hm-task-extras">
     <summary>${t('물 · 자전거 · 방광 목표', 'Water · cycling · bladder')}</summary>
     ${field('drink', t('물 마시기', 'Drink water'), 'mL')}
     ${field('bike', t('자전거 타기', 'Cycling'), t('분', 'min'))}
     ${field('ride', t('자전거 출력', 'Bike power'), 'W')}
     ${field('bladder', t('종료 시 방광 ≤', 'Final bladder ≤'), 'mL')}
     <p>${t('0은 제외합니다. 물은 10~500 mL, 자전거는 1~20분, 방광은 50~500 mL입니다. 마지막 예상치가 상한을 넘으면 화장실과 손 씻기를 추가합니다.', 'Zero skips a target. Use 10–500 mL of water, 1–20 min of cycling and 50–500 mL for the bladder. A high final estimate adds a toilet visit and hand wash.')}</p>
   </details>
   <details id="hm-task-cooking">
     <summary>${t('첫술 온도 · 뚜껑 · 화력', 'First bite · lid · hob')}</summary>
     ${field('temperature', t('첫술 온도 ≤', 'First bite ≤'), '°C')}
     ${B.select(
       'task-lid',
       t('뚜껑', 'Lid'),
       [
         ['auto', t('두 조건 비교', 'Compare both')],
         ['on', t('덮고 끓이기', 'On')],
         ['off', t('열고 끓이기', 'Off')],
       ],
       plan.lid,
     )}
     ${field('watts', t('인덕션 출력', 'Hob power'), 'W')}
     <p>${t('첫술은 냄비에서 음식을 꺼내는 시점으로 근사합니다. 음식 안전 여부를 판단할 수 없습니다.', 'The first bite uses the pot temperature at serving. This estimate cannot establish food safety.')}</p>
   </details>
   <section id="hm-task-preview" aria-live="polite"></section>
   ${B.manual(t, true)}
   <p>${t('가상 신체와 집에서 매번 남은 목표를 다시 계산합니다. 중지하면 마친 일만 남습니다.', 'The game checks the simulated body and home after every visit. Stop to keep completed actions.')}</p>
   <div class="hm-task-commit"><button class="hm-secondary" hidden type="button" data-hm="task-tour" id="hm-task-tour">${S.WorldView.icon('film', 16)}<span>${t('미리 보기', 'Preview')}</span></button><div id="hm-task-fix"></div><button class="hm-go" type="submit" disabled data-hm="task-run">${S.WorldView.icon('play', 16)}<span>${t('계획 시작', 'Start plan')}</span></button></div>
 </form>`;
  }
  function options($, day) {
    const field = (k) => $('task-' + k);
    const meal = field('meal').checked;
    const source = T.kitchen(day, meal).source;
    const fresh = source === 'fresh';
    field('cooking').hidden = !fresh && source !== 'pot';
    field('temperature').disabled = !fresh && source !== 'pot';
    field('lid').disabled = field('watts').disabled = !fresh;
    field('ride').disabled = !field('bike').valueAsNumber;
    const o = { meal, tidy: field('tidy').checked, priority: field('priority').value };
    if (fresh) o.lid = field('lid').value;
    for (const k of Object.keys(T.fields)) if (!field(k).disabled) o[k] = field(k).valueAsNumber;
    return o;
  }
  const cover = (value, t) => (value ? t('뚜껑 덮음', 'Lid on') : t('뚜껑 열림', 'Lid off'));
  function detail(step, t) {
    const e = step.job?.input;
    switch (step.reason) {
      case 'serve':
        return step.temp.toFixed(1) + ' °C';
      case 'cook':
        return cover(e.pot.cover, t);
      case 'bike':
        return e.amount + ' W';
      case 'drink':
        return e.amount + ' mL';
      default:
        return '';
    }
  }
  function timeline(plan, result, day, l, completed = false) {
    const { t } = l;
    const at = (n) => l.at(day.start, n),
      min = t('분', ' min');
    const { end } = result,
      slack = plan.end - end;
    const span = Math.max(end, plan.end) - plan.start;
    let last = plan.start;
    const rows = [];
    for (const step of result.steps) {
      if (step.at > last) rows.push({ reason: 'walk', at: last, end: step.at });
      rows.push(step);
      last = step.end;
    }
    const label = t('사용 시간', 'Elapsed');
    const remaining =
      slack < 0
        ? -slack + min + t(' 부족', ' short')
        : slack === 0
          ? t('정각', 'On time')
          : slack + min + t(' 여유', ' spare');
    return `<div class="hm-schedule-time" data-late="${slack < 0}">
 <div><span>${at(plan.start)} → <strong>${at(end)}</strong></span><b>${remaining}</b></div>
 <div class="hm-task-line" aria-hidden="true">${rows.map((x) => `<i data-job="${x.reason}" style="width:${(100 * (x.end - x.at)) / span}%"></i>`).join('')}${slack < 0 ? `<span style="left:${(100 * (plan.end - plan.start)) / span}%"></span>` : ''}</div>
 <small>${completed ? label : t('예상 시간', 'Estimate')} ${end - plan.start} / ${plan.end - plan.start}${min} · ${result.metres.toFixed(1)} m${result.wh ? ' · ' + result.wh.toFixed(1) + ' Wh' : ''}</small></div>
 <ol class="hm-task-list">${rows
   .map((x) => {
     const info = detail(x, t);
     const glyph =
       x.reason === 'tidy' ? 'dishes' : B.iconAt[x.job?.id] || (x.reason === 'walk' ? 'pin' : 'clock');
     return `<li data-job="${x.reason}"><time>${at(x.at)}</time>${S.WorldView.icon(glyph, 16)}<span>${title(x.reason, t)}${info ? ` <small>${info}</small>` : ''}</span><span>${x.end - x.at}${min}</span></li>`;
   })
   .join('')}</ol>`;
  }

  const units = { glucose: 'mg/dL', bladder: 'mL', energy: 'kcal', roomCO2: 'ppm', retained: 'mL' };
  const label = (k, t) =>
    t(
      ...{
        glucose: ['혈당', 'Glucose'],
        bladder: ['방광', 'Bladder'],
        energy: ['활동 에너지', 'Active energy'],
        roomCO2: ['실내 CO₂', 'Room CO₂'],
        retained: ['하루 수분 변화', 'Day fluid change'],
      }[k],
    );
  function readings(predicted, t, actual = null) {
    const cell = (stats, k) => `<td>${Number(stats[k].toFixed(k === 'roomCO2' ? 0 : 1))}</td>`;
    return `<table class="hm-effects">
 <caption>${t('종료 시점 · 가상 실험', 'At finish · simulation')}</caption>
 <thead><tr><th></th><th scope="col">${t('예상', 'Forecast')}</th>${actual ? `<th scope="col">${t('실행', 'Run')}</th>` : ''}</tr></thead>
 <tbody>${Object.entries(units)
   .map(
     ([k, unit]) =>
       `<tr><th scope="row">${label(k, t)} <small>${unit}</small></th>${cell(predicted, k)}${actual ? cell(actual, k) : ''}</tr>`,
   )
   .join('')}</tbody>
 </table>`;
  }
  function forecast(plan, q, day, l) {
    const { t } = l,
      { selected: s, other, serial, tally } = q,
      min = t('분', ' min');
    if (!s)
      return `<p class="hm-task-warn">${q.reason === 'cold' ? t('지금 실내에서는 이 온도까지 식지 않습니다. 첫술 온도나 실내 온도를 조절하세요.', 'This pot cannot cool to the target here. Adjust the first bite or the room temperature.') : q.reason === 'count' ? t('하루에 기록할 수 있는 행동 수를 넘습니다.', 'This exceeds the daily event limit.') : t('오늘 남은 시간에 끝낼 수 없습니다. 목표를 줄여 보세요.', 'No plan fits the rest of the day. Try fewer goals.')}</p>`;
    if (!s.steps.length)
      return `<p>${t('선택한 목표를 이미 달성했습니다.', 'These goals are already met.')}</p>`;
    const note = plan.replaces
      ? t(
          '시작하면 이전 냄비 내용물을 버리고 새로 끓입니다.',
          'Starting replaces the current pot with a new batch.',
        )
      : plan.source === 'table'
        ? t('식탁에 남은 라면을 마저 먹습니다.', 'Finish the existing bowl at the table.')
        : plan.source === 'pot'
          ? t('이미 끓인 라면을 사용합니다.', 'Use the cooked ramen already in the pot.')
          : '';
    let html = note ? `<p class="hm-task-warn">${note}</p>` : '';
    html += timeline(plan, s, day, l);
    const total = s.end - plan.start;
    if (!q.ok) {
      html +=
        total <= 180
          ? B.action(
              'task-extend',
              t('제한 시간 늘리기 · ', 'Extend to ') + total + min,
              'clock',
              'hm-secondary',
            )
          : `<p class="hm-task-warn">${t('180분을 넘습니다. 목표를 줄여 보세요.', 'More than 180 minutes. Try fewer goals.')}</p>`;
    }
    if (serial && serial.end > s.end)
      html += `<p class="hm-task-gain">${t('식히는 동안 다른 일을 해 ', 'Other tasks during cooling save ')}${serial.end - s.end}${min}${t('을 아낍니다.', '.')}</p>`;
    if (s.beforeVoid !== undefined)
      html += `<p>${t('화장실을 건너뛸 때의 방광 예상치 ', 'Without a toilet visit, final bladder volume would be ')}${s.beforeVoid.toFixed(1)} mL &gt; ${plan.goal.bladder} mL.</p>`;
    if (other) {
      const wait = other.end - plan.start;
      const desc = cover(other.cover, t) + ' · ' + wait + min + ' · ' + other.wh.toFixed(1) + ' Wh';
      html +=
        wait <= 180
          ? B.action(
              'task-other',
              desc + ' · ' + (other.end > plan.end ? t('연장해 보기', 'Extend') : t('비교', 'Try')),
              'cook',
              'hm-secondary hm-other-lid',
            )
          : `<p>${desc}</p>`;
    }
    html += readings(s.stats, t);
    html += `<details class="hm-task-method"><summary>${t('검토한 순서 ', 'Orders checked · ')}${tally.orders}${t('가지', '')}</summary>
 <p>${t('도보 거리와 냄비 냉각을 계산하고, 가능한 순서 중 완료할 수 있는 계획을 찾습니다. 물과 운동은 한 번씩, 화장실은 끝에 한 번까지 고려합니다. 같은 순위에서는 시간, 조리 전력량, 거리 순으로 비교합니다.', 'We calculate walking and cooling, compare orders and check the deadline. Water and cycling each use a single visit, with at most one toilet visit at the end. Ties use time, hob energy then distance.')}</p>
 <p>${t('가상 신체 계산 ', 'Body simulations · ')}${tally.solves}${t('회. 실제 건강이나 안전을 예측하지 않습니다.', '. Cannot predict your health or safety.')}</p>
 </details>`;
    return html;
  }
  function adjust(which, $, draft) {
    if (!draft) return;
    const { plan, forecast: q } = draft;
    const s = which === 'task-other' ? q.other : q.selected;
    if (!s) return;
    $('task-minutes').value = Math.max(s.end, plan.end) - plan.start;
    if (which === 'task-other') $('task-lid').value = s.cover ? 'on' : 'off';
  }
  function executed(session) {
    const { day, plan, steps } = session;
    return {
      steps: steps.map((d) => d.best),
      end: day.at,
      metres: day.metres - plan.metres,
      wh: steps.reduce((n, d) => n + (d.best.wh || 0), 0),
      stats: T.readouts(day, plan.start),
    };
  }
  function summary(session, day, l) {
    const { t } = l,
      { plan, forecast, steps } = session;
    const result = executed(session);
    return `<div class="hm-schedule" id="hm-tasks-done">
 ${timeline(plan, result, day, l, true)}
 <p>${t('처음 예상한 종료 시각', 'Initial finish estimate')} ${l.at(day.start, forecast.selected.end)} · ${t('실행한 행동 ', 'Actions ')}${steps.length}${t('회', '')}</p>
 ${readings(forecast.selected.stats, t, result.stats)}
 ${B.action('live-save', t('계획과 실행 비교 CSV', 'Forecast and run CSV'), 'folder', 'hm-secondary')}
 ${B.action('live-journal', t('몸 상태와 활동 기록', 'Body and activity'), 'pulse', 'hm-secondary')}
 ${B.action('tasks', t('다음 목표 정하기', 'Choose new goals'), 'flag', 'hm-go')}
 </div>`;
  }
  function csv(session) {
    const { plan, steps } = session;
    const run = executed(session);
    const keys = ['glucose', 'bladder', 'energy', 'retained', 'roomCO2'];
    const values = ['glucose_mg_dl', 'bladder_ml', 'active_kcal', 'day_fluid_change_ml', 'co2_ppm'];
    const rows = [
      [
        'decision_minute',
        'deadline_minute',
        'visit',
        'start_minute',
        'end_minute',
        'start_temp_c',
        'hob_wh',
        'forecast_walk_m',
        'orders',
        'forecast_end_minute',
        ...values.map((k) => 'forecast_final_' + k),
        'run_end_minute',
        ...values.map((k) => 'run_final_' + k),
      ],
    ];
    const record = (s) => keys.map((k) => s.stats[k].toFixed(5));
    for (const s of steps) {
      const x = s.best;
      rows.push([
        s.at,
        plan.end,
        s.reason,
        x.at,
        x.end,
        x.temp?.toFixed(4),
        x.wh?.toFixed(4),
        x.metres.toFixed(4),
        s.count,
        s.projected,
        ...record(s),
        run.end,
        ...record(run),
      ]);
    }
    return new Blob([rows.map((a) => a.join(',')).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeTasksView = Object.freeze({ editor, options, forecast, adjust, summary, csv, title });
})(globalThis);
