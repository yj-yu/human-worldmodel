/* The comparison stays coupled to the day. Scheduled voids are simulated samples. Between voids read the reservoir. */
(function (S) {
  'use strict';
  const W = S.WalkDay;
  const V = S.WorldView;
  const button = (action, help, copy = help) => V.btn('mv-duo-day-' + action, help, copy);
  const num = (v, k = 1) => (Number.isFinite(v) ? v.toFixed(k).replace('-', '−') : '—');
  const time = (pair, t) =>
    S.LiveMotionPlot.time(pair.a, 60 * t).slice(0, 5) + (pair.a.start + t >= 1440 ? ' +1' : '');
  const label = (name, t) =>
    ({
      meal: t('식사', 'Meal'),
      water: t('물', 'Water'),
      coffee: t('커피', 'Coffee'),
      sleep: t('전날 수면', 'Prior sleep'),
      asleep: t('수면', 'Sleep'),
      void: t('배뇨', 'Void'),
      heat: t('기온', 'Heat'),
      wind: t('바람', 'Wind'),
      stress: t('스트레스', 'Stress'),
      walk: t('걷기', 'Walk'),
      run: t('달리기', 'Run'),
      cycle: t('자전거', 'Cycle'),
      ergometer: t('페달', 'Pedal'),
      lift: t('근력 운동', 'Lifting'),
      wash: t('씻기', 'Wash'),
      cook: t('조리', 'Cook'),
      dishes: t('설거지', 'Dishes'),
      limit: t('일정 한도', 'Event limit'),
    })[name];
  function dock(t) {
    return `<section id="wwd-dock" class="wwd-only">
   <div class="wmb-heading"><b>${t('두 몸의 공통 일정', 'Shared events')}</b><small id="wwd-count"></small></div>
   <div id="wwd-events"></div>
   ${V.btn('walk-day-example', t('초코파이 문장을 입력란에 넣기', 'Fill the prompt with the Choco Pie example'), t('초코파이 예문 넣기', 'Insert Choco Pie prompt'))}
   <p>${t('시작 상태와 환경은 같습니다. 추가로 걷는 동안에도 원래 일정은 유지됩니다.', 'Both bodies keep the same starting state, environment and original events.')}</p>
   <div id="wwd-skipped"></div>
   <label for="wmv-break-anchor">${t('걷기 간격을 세는 기준', 'Count intervals from')}</label>
   <select id="wmv-break-anchor"></select>
   <p>${t('걷기를 바꿔도 원래 일정은 저장된 상태로 남습니다.', 'Changing a walk leaves the original day intact.')}</p>
  </section>`;
  }
  function panel(t) {
    return `<section id="wwd-card" class="wwd-only">
    <div class="wmb-title"><b>${t('소변 포도당', 'Urinary glucose')}</b>
     <select id="wmv-break-sample" aria-label="${t('배뇨 시각 또는 현재 방광', 'Void time or current bladder')}"></select>
    </div>
    <div class="wwd-actions wdr-open">
    ${V.btn('mv-drain-tract', t('두 몸의 요로 보기', 'View both urinary tracts'), t('요로 보기', 'View tract'))}
    ${V.btn('mv-drain-begin', t('배뇨 과정을 나란히 보기', 'Compare the withdrawals'), t('배뇨 재생', 'Replay void'))}</div>
    <div id="wwd-limit"></div>
    <div class="wwd-meta"><b id="wwd-moment"></b><small>${t('모의값', 'Simulated')} · mg/dL</small></div>
    <div class="wwd-levels"><span>A <strong id="wwd-a"></strong></span><span>B <strong id="wwd-b"></strong></span><span>B − A <b id="wwd-diff"></b></span></div>
    <div id="wwd-chart">
     <div id="wwd-curve"></div><i id="wwd-mark"></i><i id="wwd-now"></i>
     <input type="range" min="0" max="1" step="1" id="wmv-break-read" aria-label="${t('방광 속 농도를 볼 시각', 'Inspect concentration at minute')}">
    </div>
    <div class="wwd-meta"><small id="wwd-first"></small><small id="wwd-extent"></small><small id="wwd-last"></small></div>
    <table id="wwd-table"><thead><tr><th scope="col">${t('항목', 'Quantity')}</th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody id="wwd-results"></tbody></table>
    <div class="wwd-actions">
     ${button('jump', t('몸을 선택한 시각으로 이동', 'Move both bodies to selection'), t('이 시각 보기', 'Go to time'))}
     ${button('sample-csv', t('배뇨 시각별 A와 B의 모의값 내려받기', 'Export simulated voids for both days'), t('배뇨 CSV', 'Voids CSV'))}
    </div>
    <details>
      <summary>${t('이 수치를 어떻게 읽나요?', 'How to read these values')}</summary>
      <p>${t('배뇨 시각에는 배출된 양을, 그 외에는 방광에 들어 있는 양을 읽습니다. 보라색 선은 배뇨 시각입니다. 비어 있으면 농도가 없습니다.', 'Purple lines mark voids. At a void the table uses the withdrawn amount. Elsewhere it reads bladder contents. An empty bladder has no concentration.')}</p>
      <p>${t('농도는 포도당 mg을 부피 mL로 나눠 100을 곱합니다. % w/v는 100 mL당 g입니다. 혈당과 단위가 같아도 서로 다른 양입니다.', 'Concentration is 100 × mg / mL. % w/v is grams per 100 mL. Blood and urine can have different concentrations.')}</p>
      <p id="wwd-source"></p>
      <p>${t('몸속에서 섞이는 방식에 따라 식사 기여량이 달라집니다. 범위는 질량 수지로 가능한 값입니다. 개인의 당뇨나 신장 상태를 판단할 수 없습니다.', 'Meal attribution depends on mixing. Bounds describe what mass balance permits. Do not use this simulation to assess diabetes or kidney function.')}</p>
    </details>
    <p id="wwd-note"></p>
  </section>`;
  }
  function summary(e, t) {
    const v = Number(e.amount.toFixed(2));
    if (e.kind === 'meal')
      return (e.items ? S.Foods.describe(e.items, t) + ' · ' : '') + t('탄수화물 ', 'Carbs ') + v + ' g';
    if (e.kind === 'water') return v + ' mL';
    if (e.kind === 'coffee') return v + ' mg';
    if (e.kind === 'void') return v + '%';
    if (e.kind === 'sleep') return v + ' h';
    if (e.kind === 'heat') return v + ' °C';
    if (e.kind === 'wind') return v + ' m/s';
    if (e.kind === 'stress') return v + '/10';
    return (['walk', 'run', 'cycle'].includes(e.kind) ? v + ' km/h · ' : '') + e.duration + t('분', ' min');
  }
  function chart(host, pair, t) {
    const q = (k) => host.querySelector('#wwd-' + k);
    const { a, b, min, max } = W.concentrations(pair);
    const lo = Number.isFinite(min) ? Math.max(0, Math.floor(min * 2 - 0.25) / 2) : 0;
    const hi = Number.isFinite(max) ? Math.max(lo + 0.5, Math.ceil(max * 2 + 0.25) / 2) : 1;
    const x = (i) => +((i * 280) / pair.a.n).toFixed(2);
    const y = (n) => +(53 - (49 * (n - lo)) / (hi - lo)).toFixed(2);
    const gaps = new Set(pair.samples.map((s) => s.at + 1));
    const path = (values) =>
      values
        .map((v, i) =>
          !Number.isFinite(v)
            ? ''
            : (i === 0 || !Number.isFinite(values[i - 1]) || gaps.has(i) ? 'M' : 'L') + x(i) + ' ' + y(v),
        )
        .join('');
    q('curve').innerHTML =
      `<svg viewBox="0 0 280 56" role="img" preserveAspectRatio="none" aria-label="${t('소변 포도당 농도 비교', 'Urinary glucose concentrations')}">
  <path d="M0 4H280M0 28H280M0 53H280" stroke="#244555" stroke-width=".8"/>
   ${pair.walks.map((e) => `<rect x="${x(e.at)}" y="0" width="${Math.max(1, x(e.duration))}" height="56" fill="#ffb562" opacity=".15"/>`).join('')}
   ${pair.samples.map((s) => `<path d="M${x(s.at)} 0v56" stroke="#ac96ed" stroke-width="1.4"/>`).join('')}
   <path d="${path(a)}" fill="none" stroke="#76ecdc" stroke-width="1.7" stroke-linejoin="round"/>
   <path d="${path(b)}" fill="none" stroke="#ffbd78" stroke-width="1.6" stroke-linejoin="round" stroke-dasharray="4 2"/>
  </svg>`;
    q('first').textContent = time(pair, 0);
    q('last').textContent = time(pair, pair.a.n);
    q('extent').textContent = lo + '–' + hi + ' mg/dL';
    const input = host.querySelector('#wmv-break-read');
    input.max = String(pair.a.n);
    q('card').dataset.at = '';
  }
  function render(host, t, pair) {
    const q = (k) => host.querySelector('#wwd-' + k);
    const menu = host.querySelector('#wmv-break-sample');
    const last = menu.value;
    menu.replaceChildren(
      new Option(t('현재 시각', 'Live'), 'live'),
      ...pair.samples.map((s) => new Option(time(pair, s.at) + t(' 배뇨', ' void'), String(s.at))),
    );
    if (last === 'live' || (last && pair.samples.some((s) => String(s.at) === last))) menu.value = last;
    else if (pair.samples.length) menu.selectedIndex = 1;
    const dock = q('dock');
    if (dock) {
      const original = pair.a.events.slice().sort((a, b) => a.at - b.at);
      q('count').textContent = t('원래 일정 ', 'Original ') + original.length;
      q('events').innerHTML =
        original
          .map((e) =>
            button(
              'event-' + e.at,
              time(pair, e.at) + ' ' + label(e.kind, t),
              `<small>${time(pair, e.at)}</small><b>${label(e.kind, t)}</b><span>${summary(e, t)}</span>`,
            ),
          )
          .join('') || t('추가한 일정이 없습니다.', 'No scheduled events.');
      q('skipped').innerHTML = pair.skipped.length
        ? `<details><summary>${t('건너뛴 걷기 ', 'Skipped walks · ')}${pair.skipped.length}</summary>${pair.skipped.map((e) => `<small>${time(pair, e.at)} · ${label(e.kind, t)}</small>`).join('')}</details>`
        : '';
      const anchor = host.querySelector('#wmv-break-anchor');
      const starts = Array.from(new Set([0, ...original.map((e) => e.at), pair.options.anchor]));
      anchor.replaceChildren(
        ...starts.map(
          (at) =>
            new Option(
              time(pair, at) +
                ' · ' +
                (at === 0
                  ? t('일정 시작', 'Start')
                  : original
                      .filter((e) => e.at === at)
                      .map((e) => label(e.kind, t))
                      .join(', ')),
              String(at),
            ),
        ),
      );
      const compact = host.querySelector('#wmv-break-anchor-mini');
      compact.replaceChildren(...Array.from(anchor.options, (e) => new Option(e.text, e.value)));
      compact.value = anchor.value = String(pair.options.anchor);
    }
    const missing = pair.a.events.some(
      (e) => (S.Dynamics.events[e.kind].exercise && !['walk', 'run'].includes(e.kind)) || e.kind === 'asleep',
    );
    q('limit').textContent =
      pair.a.flags.includes('mealRange') || pair.b.flags.includes('mealRange')
        ? t(
            '한 끼 탄수화물 160 g 초과 · 혈당과 요당은 검증 범위 밖의 추정치입니다.',
            'Meal over 160 g carbs. Blood and urine glucose are extrapolated.',
          )
        : !pair.a.person.renal
          ? t('신장과 혈당을 연결하지 않은 설정입니다.', 'Glucose and renal feedback are uncoupled.')
          : '';
    q('note').textContent = [
      t(
        'A는 원래 일정, B는 같은 일정에 걷기를 더했습니다. 주황 띠는 추가한 걷기입니다.',
        'A keeps your schedule. B adds the walks shown in amber.',
      ),
      pair.skipped.length
        ? t(
            '겹치거나 일정 한도에 걸린 구간 ' + pair.skipped.length + '개를 건너뛰었습니다.',
            pair.skipped.length + ' walks skipped because of conflicts or the event limit.',
          )
        : '',
      missing
        ? t(
            '수면과 걷기·달리기 외 운동은 대사에만 반영하고 몸은 기준 자세로 표시합니다.',
            'Sleep and other exercise affect the simulation. Only walking and running are animated.',
          )
        : '',
      t('실측이 없는 가상 비교입니다.', 'Synthetic comparison without measured outcomes.'),
    ]
      .filter(Boolean)
      .join(' ');
    q('source').textContent =
      pair.meals.length && pair.a.person.renal
        ? t(
            '첫 식사(' +
              time(pair, pair.meals[0].at) +
              ')에 가상 표지를 달아 추적했습니다. 비율은 시료 포도당 중 그 식사에서 온 것으로 추정한 몫입니다.',
            'A virtual label marks the first meal (' +
              time(pair, pair.meals[0].at) +
              '). Its share is the estimated fraction of sample glucose from that meal.',
          )
        : '';
    host.querySelector('[data-w="mv-duo-day-sample-csv"]').disabled = !pair.samples.length;
    chart(host, pair, t);
  }
  function show(host, pair, t, minute) {
    const q = (k) => host.querySelector('#wwd-' + k);
    const where = host.querySelector('#wmv-break-sample').value;
    const at = where === 'live' ? minute : Number(where);
    const card = q('card');
    const live = where === 'live';
    card.querySelector('[data-w=mv-drain-begin]').disabled = !pair.samples.some(
      (s) => (live || s.at === at) && (s.a.ml > 0 || s.b.ml > 0),
    );
    if (card.dataset.minute !== String(minute)) {
      card.dataset.minute = String(minute);
      q('now').style.left = (100 * minute) / pair.a.n + '%';
    }
    if (card.dataset.at === String(at) && card.dataset.live === String(live)) return;
    card.dataset.at = String(at);
    card.dataset.live = String(live);
    const s = W.read(pair, at),
      l = W.trace(pair, at);
    q('moment').textContent =
      (live ? '' : t('고정 ', 'Pinned ')) +
      time(pair, at) +
      ' · ' +
      (s.scheduled ? t('배뇨', 'Void') + ' ' + num(s.a.percent, 0) + '%' : t('방광 속', 'Bladder'));
    for (const k of ['a', 'b']) q(k).textContent = num(s[k].mgDl, 2);
    const diff = Number.isFinite(s.a.mgDl) && Number.isFinite(s.b.mgDl) ? s.b.mgDl - s.a.mgDl : null;
    q('diff').textContent =
      (diff >= 0.005 ? '+' : '') + num(diff !== null && Math.abs(diff) < 0.005 ? 0 : diff, 2);
    const input = host.querySelector('#wmv-break-read');
    input.value = String(at);
    input.setAttribute('aria-valuetext', q('moment').textContent);
    q('mark').style.left = (100 * at) / pair.a.n + '%';
    const row = (header, format) =>
      `<tr><th scope="row">${header}</th>${['a', 'b'].map((k) => `<td>${format(s[k], l?.[k])}</td>`).join('')}</tr>`;
    q('results').innerHTML = [
      row(s.scheduled ? t('배출량 mL', 'Voided mL') : t('부피 mL', 'Volume mL'), (v) => num(v.ml)),
      row(t('포도당 mg', 'Glucose mg'), (v) => num(v.mg, 3)),
      row(t('농도 % w/v', 'Conc. % w/v'), (v) => num(v.weightVolumePct, 6)),
      s.scheduled ? row(t('잔량 mL', 'Left mL'), (v) => num(v.remaining)) : '',
      l ? row(t('첫 식사분 mg', 'Meal 1 mg'), (_, p) => num(p.mg, 3)) : '',
      l
        ? row(t('기여 비율', 'Meal share'), (_, p) =>
            p.fraction === null ? '—' : num(p.fraction * 100) + '%',
          )
        : '',
      l ? row(t('가능 범위 mg', 'Bounds mg'), (_, p) => num(p.low, 2) + '–' + num(p.high, 2)) : '',
    ].join('');
  }
  function select(host, pair, seconds, seek, t) {
    const value = host.querySelector('#wmv-break-sample').value;
    if (value !== 'live') seek(Number(value) * 60);
    show(host, pair, t, Math.floor(seconds / 60));
  }
  function update(host, pair, row, t) {
    const state = (frame) => {
      if (frame.posture === 'neutral') return t('기준 자세', 'Neutral');
      if (frame.posture === 'seated') return t('앉기', 'Sitting');
      if (frame.posture === 'rise') return t('기립', 'Rising');
      if (frame.posture === 'lower') return t('착석', 'Lowering');
      return (
        (frame.posture === 'run' ? t('달리기', 'Run') : t('걷기', 'Walk')) +
        (frame.item ? ' · ' + frame.item.speed + ' km/h' : '')
      );
    };
    for (const [k, frame] of [
      ['a', row.first],
      ['b', row.second],
    ]) {
      const title = host.querySelector('#wcmp-' + k + '-title');
      const text = state(frame);
      if (title.textContent !== text) title.textContent = text;
    }
    show(host, pair, t, row.minute);
  }
  function command(host, pair, k, seek) {
    const menu = host.querySelector('#wmv-break-sample');
    if (k === 'jump') seek(60 * Number(host.querySelector('#wwd-card').dataset.at));
    else if (k === 'void') {
      if (!pair.samples.length) return false;
      const next =
        pair.samples.find((s) => s.at > Number(host.querySelector('#wwd-card').dataset.minute)) ??
        pair.samples[0];
      menu.value = String(next.at);
      seek(next.at * 60);
    } else if (/^event-\d+$/.test(k)) {
      const at = Number(k.slice(6));
      if (!pair.a.events.some((e) => e.at === at)) return false;
      menu.value = pair.samples.some((s) => s.at === at) ? String(at) : 'live';
      seek(at * 60);
    } else if (k === 'sample-csv' && pair.samples.length) {
      S.WorldPanels.save(new Blob([W.csv(pair)], { type: 'text/csv;charset=utf-8' }), 'walk-day-urine.csv');
    } else return false;
    return true;
  }
  S.WalkDayView = Object.freeze({ dock, panel, render, select, update, command });
})(globalThis.HWMStudio);
