/* Inspect one sample retrospectively on the current minute grid.
 * The selected collection and both travel models remain local to the lab.
 * See tools/evidence/SPECIMEN.md for assumptions, units and conservation. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    A = S.RenalStage,
    B = S.Specimen;
  const { clamp } = S.Math;
  const fmt = (value, places = 2) =>
    value == null
      ? '—'
      : value > 0 && value < 10 ** -places
        ? Number(value.toPrecision(3)).toString()
        : value.toFixed(places);
  const command = (k, text, label = '') =>
    `<button type="button" data-sp="${k}" ${label ? 'aria-label="' + label + '" title="' + label + '"' : ''}>${text}</button>`;
  const stat = (k, name, unit) => `<div><span>${name}</span><b id="sp-${k}">—</b> <small>${unit}</small></div>`;
  const line = (k, name) => `<div><span>${name}</span><b id="sp-${k}">—</b></div>`;
  const categories = [
    ['inBladder', '방광 안', 'In bladder'],
    ['enRoute', '이동 중', 'In transit'],
    ['later', '생성 전', 'Not yet formed'],
  ];
  function markup(t) {
    const tool = (k, icon, name) => command(k, V.icon(icon, 16), name);
    const sample = t('추적할 시점', 'Trace to');
    const cursor = t('몸의 시각', 'Body clock');
    const source = t('생성 시점별 CSV 저장', 'Download CSV by formation time');
    return `<header class="sp-head">
   ${command('back', V.icon('left', 16) + t('포도당 경로', 'Pathways'))}
   <span id="sp-status"></span>
   ${V.btn('specimen-export', source, V.icon('data', 15) + ' CSV', 'sp-export')}
 </header>
 <div class="sp-grid">
 <section class="sp-left">
  <div id="sp-stage">${A.markup(t)}</div>
  <div class="sp-console">
    <div class="sp-transport">
     ${tool('start', 'back', t('처음부터', 'Go to start'))}
     ${tool('play', 'play', t('시간 재생', 'Play timeline'))}
     ${tool('finish', 'forward', t('마지막 시각', 'Go to target'))}
     <output for="sp-minute" id="sp-time"></output>
     <select id="sp-event" aria-label="${t('사건으로 이동', 'Jump to event')}"></select>
    </div>
    <input type="range" id="sp-minute" min="0" step="1" aria-label="${cursor}">
    <div class="sp-title"><strong id="sp-when"></strong><span id="sp-now"></span></div>
    <div class="sp-stats">
      ${stat('glucose', t('혈당', 'Blood glucose'), 'mg/dL')}
      ${stat('filtered', t('여과', 'Filtered'), 'mg')}
      ${stat('reabsorbed', t('재흡수', 'Reabsorbed'), 'mg')}
      ${stat('excreted', t('소변으로', 'Excreted'), 'mg')}
    </div>
    <div id="sp-foot"></div>
  </div>
 </section>
 <section class="sp-readout">
  <div class="sp-overview">
   <div class="sp-title"><strong id="sp-kind"></strong><select id="sp-choice" aria-label="${sample}"></select></div>
   <div class="sp-end"><span id="sp-end-label"></span><input aria-label="${sample}" id="sp-end" type="range" min="0" step="1"><output id="sp-end-out" for="sp-end"></output></div>
   <div class="sp-hero">
    <span><b id="sp-concentration"></b> mg/dL</span>
    <span><b id="sp-percent"></b> % w/v</span>
   </div>
   <div id="sp-target"></div>
   <div id="sp-warning" hidden></div>
  </div>
  <div class="sp-breakdown">
   <div class="sp-title"><strong id="sp-tick"></strong>
    <div class="sp-toggle">${command('ml', t('부피', 'Volume'))}${command('mg', t('포도당', 'Glucose'))}</div>
   </div>
   <div id="sp-plot" role="img"><svg viewBox="0 0 400 99" preserveAspectRatio="none" aria-hidden="true"></svg>
    <b id="sp-rail"></b></div>
   <div class="sp-axis"><span id="sp-first"></span><span id="sp-middle"></span><span id="sp-last"></span></div>
   <div class="sp-table">
     ${categories.map(([key, ko, en]) => `<div class="sp-${key}"><span><i></i>${t(ko, en)}</span><b id="sp-${key}-ml"></b><b id="sp-${key}-mg"></b><span id="sp-${key}-pct"></span></div>`).join('')}
   </div>
   <p id="sp-summary"></p>
  </div>
  <div class="sp-trial">
    <div class="sp-title"><strong>${t('이동 가정', 'Transit model')}</strong><div class="sp-toggle">
     ${command('shift', t('고정 시간', 'Fixed delay'))}${command('mixed', t('두 곳에서 혼합', 'Two pools'))}
    </div></div>
    <label class="sp-end"><span>${t('평균 시간', 'Mean time')}</span><input id="sp-delay" type="range" min="0" max="15" step="1"><output id="sp-delay-out" for="sp-delay"></output></label>
    <p id="sp-comparison"></p>
    ${command('restore', V.icon('reset', 15) + t('전신 설정으로 복원', 'Restore body settings'))}
  </div>
  <details class="sp-origin">
   <summary>${t('언제 만들어졌나', 'When did it form?')}</summary>
   ${line('opening', t('시작할 때 방광 안', 'In bladder at start'))}
   ${line('moving', t('시작할 때 이동 중', 'In transit at start'))}
   ${line('produced', t('시작 후 현재까지 생성', 'Formed since start'))}
   ${line('future', t('이후에 생성', 'Forms later'))}
   <p id="sp-origin-note"></p>
  </details>
  <details class="sp-origin">
    <summary>${t('계산과 검증 범위', 'Assumptions and evidence')}</summary>
    <p>${t('각 분의 생성량이 선택한 시점까지 얼마나 도달하고 남는지 계산합니다. 방광은 완전히 섞인다고 가정합니다. 시작 전에 이동하던 양은 배경 생성률과 평균 이동 시간의 곱입니다.', 'Each minute contributes according to arrival and retention before the target. Bladder contents mix uniformly. Initial transit inventory equals the resting rate times mean delay.')}</p>
    <p>${t('고정 시간은 같은 분 수만큼 이동을 늦춥니다. 혼합은 평균 시간이 같은 두 구획을 차례로 지납니다. 평균을 바꾸면 처음 이동 중인 양도 바뀝니다. 둘 다 이 화면에서만 비교됩니다.', 'The fixed model shifts delivery by a whole number of minutes. The other model mixes in two successive pools of equal mean duration. Changing mean delay also changes the starting inventory. Changes stay here.')}</p>
    <p>${t('소변 100 mL당 포도당 g 수가 % w/v입니다. 특정 음식의 당을 식별하거나 한 시간 뒤 개인의 요당을 예측할 수 없습니다.', '% w/v is grams of glucose per 100 mL of urine. The model cannot attribute glucose to a particular food or predict someone’s urine glucose one hour later.')}</p>
    <p>${t('정맥 포도당을 받은 입원 환자 5명의 공개 그림을 읽어 별도로 비교했습니다. 한 명씩 제외한 요당 배설률 평균 절대 오차는 두 구획 8.44, 즉시 이동 8.35, 항상 0으로 두면 5.90 mg/min이었습니다. 식후 검체 농도를 검증한 자료가 아닙니다.', 'In a separate check on published figures from 5 inpatients given IV glucose, leave-one-person-out mean absolute error for glucose excretion was 8.44 for two pools, 8.35 for instant transfer and 5.90 mg/min for zero. This cannot validate post-meal urine concentrations.')}</p>
    <small>De Gaetano et al. (2014) · PMC3906102<br>Neal et al. (2018) · PMC6293306<br>BodyParts3D © DBCLS · CC BY 4.0 · ${t('가공한 요로 표면', 'Modified urinary surfaces')}</small>
  </details>
 </section></div>`;
  }
  // The ordinate is the location of a fixed final amount, never the
  // instantaneous bladder concentration or a future forecast.
  function chart(trace, unit) {
    const sum = trace.sample[unit];
    if (!sum) return '';
    const { end } = trace,
      n = Math.max(1, end),
      x = (i) => ((400 * i) / n).toFixed(2);
    const bank = [],
      formed = [];
    for (let i = 0; i <= n; i++) {
      const v = B.location(trace, Math.min(end, i));
      bank.push(x(i) + ',' + (99 * (1 - clamp(v.inBladder[unit] / sum, 0, 1))).toFixed(2));
      formed.push(x(i) + ',' + (99 * clamp(v.later[unit] / sum, 0, 1)).toFixed(2));
    }
    const area = (k, row) => `<polygon class="sp-${k}" points="0,99 ${row.join(' ')} 400,99"/>`;
    const markers = trace.ledger.renal.samples.filter((s) => s.at < end);
    return `<rect width="400" height="99" class="sp-later"/>${area('enRoute', formed)}${area('inBladder', bank)}
   <path d="M0 49.5H400 M100 0V99 M200 0V99 M300 0V99" fill="none" stroke="#f5ffff" opacity=".24"/>
   ${markers.map(({ at }) => `<path d="M${x(at)} 0v99" stroke="#ffe2cc" stroke-dasharray="3 2" fill="none"/>`).join('')}`;
  }
  function create(node, l, ledger, minute, options, back) {
    const { t, at, eventName } = l,
      { dirty, end: given } = options;
    const q = (k) => node.querySelector('#sp-' + k),
      cmd = (k) => node.querySelector('[data-sp="' + k + '"]'),
      set = (k, s) => {
        q(k).textContent = s;
      },
      press = (k, z) => cmd(k).setAttribute('aria-pressed', String(z)),
      clock = (i) => at(ledger.start, i),
      mins = (v) => v + t('분', ' min');
    const abort = new AbortController();
    const on = (obj, k, cb) => obj.addEventListener(k, cb, { signal: abort.signal });
    const { renal, n, events, series } = ledger,
      samples = renal.samples;
    const base = renal.settings.delay;
    const scheduled = samples.find((s) => s.at >= minute) ?? samples.at(-1);
    let end = given ?? scheduled?.at ?? (minute || n);
    const lastMeal = events.findLast((e) => e.kind === 'meal' && e.at < end);
    // Instant meal events omit duration. Their intake clock is the event minute.
    const afterMeal = lastMeal ? Math.min(end, lastMeal.at + (lastMeal.duration ?? 0)) : Math.max(0, end - 60);
    let cursor = minute < end ? minute : afterMeal;
    let kind = 'shift',
      delay = base,
      unit = 'ml',
      trace,
      play = 0;
    node.innerHTML = markup(t);
    const stage = A.create(q('stage'), t);
    const pair = (v) => fmt(v.ml, 1) + ' mL · ' + fmt(v.mg, 3) + ' mg';
    const choice = q('choice'),
      marker = q('minute');
    const option = (val, label) => `<option value="${val}">${label}</option>`;
    choice.innerHTML =
      option('', t('직접 선택', 'Custom')) +
      samples.map((s) => option(s.at, clock(s.at) + ' · ' + s.percent + '%')).join('') +
      option('now', t('진입 시각', 'At entry') + ' · ' + clock(minute)) +
      option('last', t('일정 끝', 'End') + ' · ' + clock(n));
    q('end').max = n;
    set('first', clock(0));
    set('end-label', t('목표 시각', 'Target'));
    const high = events.filter((e) => e.kind === 'meal' && e.amount > 160);
    function refresh() {
      const { sample, scheduled, take, post, original } = trace;
      const changed = kind !== 'shift' || delay !== base;
      const status = changed
        ? t('이동 가정 변경 · 이 창에서만', 'Transit probe · local only')
        : dirty
          ? t('모의값 · 수정한 경로', 'Simulated · pathway edits')
          : t('모의값 · 전신과 같은 조건', 'Simulated · body schedule');
      set('status', status);
      set(
        'kind',
        scheduled
          ? t('모의 배뇨', 'Simulated void') + ' · ' + Math.round(100 * take) + '%'
          : t('방광 내용물', 'Bladder contents'),
      );
      set('end-out', clock(end));
      set('concentration', fmt(sample.mgDl, 2));
      set('percent', fmt(sample.pct, 5));
      set(
        'target',
        fmt(sample.ml, 1) +
          ' mL · ' +
          t('포도당 ', 'Glucose ') +
          fmt(sample.mg, 3) +
          ' mg' +
          ' · ' +
          (scheduled ? t('배뇨 후 ', 'Residual ') + fmt(post.ml, 1) + ' mL' : t('배뇨 없이 조회', 'No removal')),
      );
      const warnings = [];
      if (sample.ml === 0)
        warnings.push(
          t('모인 소변이 없어 농도를 구할 수 없습니다.', 'No urine is present. Concentration is undefined.'),
        );
      if (high.some((e) => e.at <= end))
        warnings.push(
          t(
            '한 끼 탄수화물 160 g 초과 · 이 양의 식후 요당은 검증되지 않았습니다.',
            'Over 160 g of carbohydrate in one meal. Extrapolation beyond the studied range.',
          ),
        );
      q('warning').hidden = !warnings.length;
      set('warning', warnings.join(' '));
      choice.value = scheduled ? String(end) : end === minute ? 'now' : end === n ? 'last' : '';
      q('end').value = end;
      marker.max = end;
      marker.disabled = end === 0;
      for (const key of ['start', 'play', 'finish']) cmd(key).disabled = end === 0;
      q('event').innerHTML =
        option('', t('사건 이동', 'Events')) +
        events
          .filter((e) => e.at <= end)
          .map((e) => option(e.at, clock(e.at) + ' · ' + eventName(e.kind)))
          .join('');
      q('event').disabled = q('event').options.length === 1;
      set('delay-out', mins(delay));
      q('delay').value = delay;
      press('shift', kind === 'shift');
      press('mixed', kind === 'mixed');
      cmd('restore').hidden = !changed;
      const delta = sample.mgDl === null || original.mgDl === null ? null : sample.mgDl - original.mgDl;
      set(
        'comparison',
        changed
          ? t('원래 설정 ', 'Original ') +
              fmt(original.mgDl) +
              ' mg/dL · ' +
              t('변화 ', 'Change ') +
              (delta > 0 ? '+' : '') +
              fmt(delta, 3) +
              ' mg/dL · ' +
              t('현재 창에서만 비교', 'Local comparison only')
          : t(
              '평균 이동 시간과 섞이는 방식을 바꿔 같은 시각에 모이는 양을 비교하세요.',
              'Change the mean delay or mixing to compare amounts at the same time.',
            ),
      );
      set('opening', pair(trace.bladder));
      set('moving', pair(trace.transit));
      set(
        'origin-note',
        t(
          '네 줄은 모두 같은 검체의 몫입니다. 형성 분에 따라 나눴습니다. 특정 음식에서 온 포도당을 식별할 수 없습니다.',
          'These four contributions add to the same target, split by formation time. Glucose cannot be traced to a particular food.',
        ),
      );
      graph();
    }
    function graph() {
      press('ml', unit === 'ml');
      press('mg', unit === 'mg');
      const plot = q('plot');
      plot.querySelector('svg').innerHTML = chart(trace, unit);
      plot.classList.toggle('sp-none', !trace.sample[unit]);
      plot.setAttribute(
        'aria-label',
        t(
          '선택한 시점의 총량 중 방광 안, 이동 중, 생성 전의 비율',
          'Fraction of the final amount in the bladder, in transit, or yet to form',
        ) +
          ' · ' +
          (unit === 'ml' ? 'mL' : 'mg'),
      );
      set('middle', end >= 2 ? clock(Math.round(end / 2)) : '');
      set('last', end ? clock(end) : '');
    }
    function update(fast = false) {
      const h = B.location(trace, cursor),
        c = clock(cursor);
      marker.value = cursor;
      marker.setAttribute('aria-valuetext', c);
      q('end').setAttribute('aria-valuetext', clock(end));
      q('rail').style.left = (end ? (100 * cursor) / end : 0) + '%';
      set('time', c + ' · +' + mins(cursor));
      set('tick', c + ' · ' + t('검체 구성', 'Attribution'));
      const v = trace.sample[unit];
      for (const [name] of categories) {
        set(name + '-ml', fmt(h[name].ml, 1) + ' mL');
        set(name + '-mg', fmt(h[name].mg, 3) + ' mg');
        set(name + '-pct', v ? fmt(100 * clamp(h[name][unit] / v, 0, 1), 1) + '%' : '—');
      }
      const stock = t('방광 전체 ', 'Total in bladder ') + pair(h.stock);
      set(
        'summary',
        stock +
          ' · ' +
          (h.percent
            ? t(h.final ? '배뇨 직전' : '배뇨 직후', h.final ? 'before void' : 'after void')
            : t('검체에 포함될 몫만 위에 표시', 'Only the target shares appear above')),
      );
      set(
        'when',
        cursor
          ? t('양쪽 신장 · 직전 1분', 'Both kidneys · last minute')
          : t('양쪽 신장 · 시작 상태', 'Both kidneys · start'),
      );
      set(
        'now',
        cursor ? t('방광 도착 ', 'Arrived ') + fmt(h.arrived.ml, 2) + ' mL' : t('첫 분 이전', 'Before minute one'),
      );
      set('glucose', fmt(series.glucose[cursor], 1));
      for (const id of ['filtered', 'reabsorbed', 'excreted'])
        set(id, cursor ? fmt(renal[id][cursor], id === 'excreted' ? 3 : 2) : '—');
      set(
        'foot',
        cursor
          ? t('이때 생긴 소변 ', 'Formed ') +
              fmt(h.source.ml, 2) +
              ' mL · ' +
              t('그중 목표에 포함 ', 'Reaches target ') +
              pair(h.delta)
          : t(
              '시작 전에 생성된 소변도 선택한 검체에 들어갈 수 있습니다.',
              'Urine formed before the start can contribute to this sample.',
            ),
      );
      set('produced', pair(h.formed));
      set('future', pair(h.later));
      stage.update(h, trace, fast);
    }
    function rebuild(fast = false) {
      trace = B.build(ledger, end, kind, delay);
      cursor = Math.min(cursor, end);
      refresh();
      update(fast);
    }
    function playLabel() {
      const label = play ? t('시간 멈춤', 'Pause timeline') : t('시간 재생', 'Play timeline');
      cmd('play').title = label;
      cmd('play').setAttribute('aria-label', label);
      cmd('play').innerHTML = V.icon(play ? 'pause' : 'play', 16);
    }
    function stop() {
      if (!play) return;
      clearInterval(play);
      play = 0;
      playLabel();
      update();
    }
    function seek(i, fast = false) {
      stop();
      cursor = clamp(Math.round(i), 0, end);
      update(fast);
    }
    function start() {
      if (play) return stop();
      if (cursor === end) seek(0);
      play = setInterval(() => {
        cursor = Math.min(cursor + 1, end);
        if (cursor === end) return stop();
        update(true);
      }, 140);
      playLabel();
    }
    on(node, 'click', (e) => {
      const b = e.target.closest('[data-sp]');
      if (!b || b.disabled) return;
      const k = b.dataset.sp;
      if (k === 'back') return back();
      if (k === 'play') return start();
      if (k === 'start' || k === 'finish') return seek(k === 'start' ? 0 : end);
      if (k === 'ml' || k === 'mg') {
        unit = k;
        graph();
        update();
        return;
      }
      stop();
      if (k === 'restore') {
        kind = 'shift';
        delay = base;
      } else if (k === 'shift' || k === 'mixed') kind = k;
      else return;
      rebuild();
    });
    on(choice, 'change', () => {
      if (choice.value === '') {
        q('end').focus();
        return;
      }
      stop();
      end = choice.value === 'now' ? minute : choice.value === 'last' ? n : Number(choice.value);
      rebuild();
    });
    on(q('event'), 'change', (e) => {
      if (e.target.value === '') return;
      seek(Number(e.target.value));
      e.target.value = '';
    });
    on(marker, 'input', () => seek(marker.valueAsNumber, true));
    for (const field of ['delay', 'end']) {
      on(q(field), 'input', (e) => {
        stop();
        if (field === 'delay') delay = e.target.valueAsNumber;
        else end = e.target.valueAsNumber;
        rebuild(true);
      });
    }
    const plot = q('plot');
    function scrub(e) {
      const box = plot.getBoundingClientRect();
      seek((end * (e.clientX - box.left)) / box.width, true);
    }
    on(plot, 'pointerdown', (e) => {
      if (e.button === 0) {
        plot.setPointerCapture(e.pointerId);
        scrub(e);
      }
    });
    on(plot, 'pointermove', (e) => {
      if (plot.hasPointerCapture(e.pointerId)) scrub(e);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    rebuild();
    return {
      records() {
        return {
          name: 'specimen-' + end + '-' + kind + '-' + delay + 'min.csv',
          blob: new Blob([B.csv(trace)], { type: 'text/csv;charset=utf-8' }),
        };
      },
      dispose() {
        clearInterval(play);
        stage.dispose();
        abort.abort();
      },
    };
  }
  S.SpecimenLab = Object.freeze({ create });
})(globalThis.HWMStudio);
