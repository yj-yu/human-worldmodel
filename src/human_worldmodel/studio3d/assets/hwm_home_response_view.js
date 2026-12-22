/* Prospective body or room condition. Display only the samples available before
 * each trigger. Waiting ends at the first qualifying minute, not a peak. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.HomeView,
    V = S.WorldView,
    H = S.HomeDay,
    T = S.HomeResponse,
    defaults = T.channels;
  const signs = { ge: '≥', gt: '>', le: '≤', lt: '<' };
  const places = (k) => (k === 'roomCO2' ? 0 : S.Dynamics.metrics[k][1]);
  const digits = (k) => Math.max(1, places(k));
  const unit = (k) => (k === 'roomCO2' ? 'ppm' : V.unit(k));
  const title = (k, l) => (k === 'roomCO2' ? l.t('실내 CO₂', 'Room CO₂') : l.name(k));
  const number = (k, v) =>
    Number(v.toFixed(digits(k)))
      .toString()
      .replace('-', '−');
  const reading = (gate, l) =>
    title(gate.metric, l) + ' ' + signs[gate.op] + ' ' + String(gate.level) + ' ' + unit(gate.metric);
  const label = (job, l) => (job.visit ? B.place(job.id, l.t) : B.actionName(job.input, l));
  // Keep the edit range stable as a single threshold is dragged. The
  // exact quantity can also be entered numerically, even off the curve.
  function range(context, k) {
    const samples = [context.main, T.comparison(context, k)]
      .filter(Boolean)
      .flatMap(({ cursor, future, until = future.at }) =>
        Array.from({ length: until - cursor.at + 1 }, (_, i) => H.value(future, k, cursor.at + i)),
      );
    const low = Math.min(...samples),
      high = Math.max(...samples);
    const spread = Math.max(high - low, Math.abs(defaults[k]) * 0.3, 3);
    const step = places(k) === 0 ? 1 : 0.1;
    const min = Math.max(k === 'water' ? -1000000 : 0, Math.floor(Math.min(defaults[k], low) - spread * 0.22));
    const max = Math.ceil(Math.max(defaults[k], high) + spread * 0.22);
    return { min, max, step };
  }
  function plot({ a, b, context, gate, alternate }, l) {
    const k = gate.metric;
    const { main } = context;
    const from = a.from,
      until = Math.max(a.to, b?.to ?? from);
    const lo = Math.min(a.min.value, b?.min.value ?? Infinity, gate.level);
    const hi = Math.max(a.max.value, b?.max.value ?? -Infinity, gate.level);
    const w = Math.max(0.01, hi - lo);
    const x = (i) => 12 + (245 * (i - from)) / Math.max(1, until - from);
    const y = (v) => 95 - ((v - lo) * 76) / w;
    const f = (v) => v.toFixed(2);
    const clock = (m) => l.at(main.future.start, m);
    const branch = (r, d, other) => {
      const ink = other ? '#fcd28b' : '#94f3cf';
      let path = '';
      for (let i = from; i <= r.to; i++)
        path += (i === from ? 'M' : 'L') + f(x(i)) + ' ' + f(y(H.value(d.future, k, i)));
      const px = f(x(r.to)),
        py = f(y(H.value(d.future, k, r.to)));
      const stay =
        r.hit && r.hit.since < r.to
          ? `<rect x="${f(x(r.hit.since))}" y="9" width="${f(x(r.to) - x(r.hit.since))}" height="91" fill="${ink}" opacity=".12"/>`
          : '';
      return `<g fill="none" stroke="${ink}">${stay}<path d="${path}" stroke-width="2" vector-effect="non-scaling-stroke" ${other ? 'stroke-dasharray="4 3"' : ''}/>
      ${r.hit ? `<path d="M${px} ${py}V102" opacity=".59" stroke-dasharray="2 3"/>` : ''}
      <circle cx="${px}" cy="${py}" r="${other ? 4.1 : 3.1}" fill="${other || !r.hit ? '#0b2028' : ink}" stroke-width="1.5"/></g>`;
    };
    const target = f(y(gate.level));
    const line = (v) => `<text text-anchor="end" x="314" y="${f(y(v) + 3.7)}">${number(k, v)}</text>`;
    return `<svg class="hm-trigger-chart" viewBox="0 0 320 128" aria-hidden="true">
      <path d="M12 19H257M12 57H257M12 95H257" fill="none" stroke="#d4e1e723"/>
      <path d="M9 ${target}H260" fill="none" stroke="#dfebf3a8" stroke-dasharray="3 3"/>
      ${b ? branch(b, alternate, true) : ''}${branch(a, main, false)}
      ${line(gate.level)}
      ${hi - gate.level > w * 0.25 ? line(hi) : ''}${gate.level - lo > w * 0.25 ? line(lo) : ''}
      <text x="8" y="119">${clock(from)}</text>
      ${until > from ? `<text x="257" y="119" text-anchor="end">${clock(until)}</text>` : ''}</svg>`;
  }
  // Quantities shown here cover this visit only. Previously eaten grams
  // belong in the cumulative plate readout during playback.
  function delivered({ main, before, chosen }, elapsed) {
    const e = main.future.log.at(-1).action,
      source = S.Dynamics.offered(e);
    const kind = e.kind;
    if (!['meal', 'coffee', 'water'].includes(kind)) return {};
    const table = before[chosen].id === 'table';
    const prior = before[chosen].input.resumeAt;
    const span = prior === undefined ? source.duration : H.leftovers(main.cursor).find((p) => p.at === prior).left;
    const mass = source.items?.reduce((sum, i) => sum + i.grams, 0);
    const perMinute = (mass ?? source.amount) / source.duration;
    return {
      kind,
      table,
      mass,
      unit: kind === 'water' ? 'mL' : kind === 'coffee' ? 'mg' : 'g',
      used: perMinute * elapsed,
      left: perMinute * (span - elapsed),
      carbs: kind === 'meal' ? (source.amount * elapsed) / source.duration : undefined,
      sugars: source.sugars === undefined ? undefined : (source.sugars * elapsed) / source.duration,
    };
  }
  function stopping(context, a, l) {
    const { t } = l;
    const { before, chosen, after } = context;
    if (!a.hit || a.hit.minute === a.from)
      return `<div class="hm-trigger-state" data-reached="false">${
        a.hit
          ? t(
              '시작 전에 이미 기준에 도달합니다. 기준값이나 유지 시간을 바꿔 주세요.',
              'Already met before the action. Change the threshold or hold time.',
            )
          : t(
              '행동이 끝나기 전에는 기준에 닿지 않습니다. 기준값이나 시간을 바꿔 주세요.',
              'No match before the activity ends. Adjust the threshold or duration.',
            )
      }</div>`;
    const elapsed = a.hit.minute - a.from;
    const d = delivered(context, elapsed),
      n = (x) => Number(x.toFixed(2));
    const next = after.length
      ? ' → ' + (after[0].id === 'wait' ? t('시간 보내기', 'Wait') : B.place(after[0].id, t))
      : '';
    const kept =
      d.kind === 'coffee'
        ? t('카페인 ', 'Caffeine ')
        : d.kind === 'meal' && !d.mass
          ? t('탄수화물 ', 'Carbs ')
          : t('섭취 ', 'Taken ');
    const pending = d.table && d.mass ? t('식탁에 ', 'On table ') : t('미섭취 ', 'Not taken ');
    const load = before[chosen].input.kind === 'dishes' ? H.sinkLoad(context.main.cursor) : null;
    const ratio = elapsed / T.duration(before[chosen]);
    return `<div class="hm-trigger-state" data-reached="true" id="hm-cut" data-minutes="${elapsed}">
      <b>${elapsed}${t('분 뒤 중단', ' min to stop')}${next}</b>
      <span class="hm-cut-progress"><i style="width:${100 * ratio}%"></i></span>
      ${load?.count ? `<div>${t('남은 설거지', 'Washing left')} ${load.minutes} → ${Math.max(0, load.minutes - elapsed)}${t('분', ' min')}</div>` : ''}
      ${d.kind ? `<div>${kept}${n(d.used)} ${d.unit} · ${pending}${n(d.left)} ${d.unit}</div>` : ''}
      ${d.mass ? `<small>${t('섭취 탄수화물 ', 'Carbs taken ')}${n(d.carbs)} g${d.sugars == null ? '' : ' · ' + t('당류 ', 'Sugars ') + n(d.sugars) + ' g'}</small>` : ''}
    </div>`;
  }
  function stamp({ a, b, context, gate, alternate }, l) {
    const { day, chosen, before, main, after } = context,
      { t } = l;
    const time = (r) => (r.hit ? l.at(day.start, r.hit.minute) : t('미도달', 'No hit'));
    const next = after[0];
    const how = t('조건을 만족한 시각', 'First qualifying time');
    const air = gate.metric === 'roomCO2' && !context.during;
    const panel = (d) => t('창 ', 'Window ') + S.HomeAirView.pct(d.cursor.opening, t);
    const note = context.during
      ? t('B는 같은 시간 동안 쉽니다.', 'B rests for the same duration.')
      : air
        ? t(
            '같은 사람과 활동 기록에서 창을 연 폭만 바꿉니다. 시작 농도 ',
            'Same person and prior activities. Only the opening changes. Starts at ',
          ) +
          number('roomCO2', H.value(main.cursor, 'roomCO2')) +
          ' ppm.'
        : b
          ? t('B에서는 ', 'B replaces ') +
            label(before[chosen], l) +
            t(' 대신 같은 시간 쉽니다.', ' with rest of the same duration.')
          : t('현재 상태에서 깨어서 기다립니다.', 'Wait awake from the current state.');
    const wait = (main.until ?? main.future.at) - a.from;
    let delta = '';
    if (a.hit && b?.hit) {
      const n = a.hit.minute - b.hit.minute;
      delta =
        n === 0
          ? t('같은 시각', 'Same time')
          : Math.abs(n) + (n < 0 ? t('분 일찍', ' min earlier') : t('분 늦게', ' min later'));
    }
    const end = (r) =>
      r.hit
        ? number(gate.metric, r.hit.value) + ' ' + unit(gate.metric)
        : t('최대 ', 'Up to ') + wait + t('분', ' min');
    return `<div class="hm-trigger-times" aria-live="polite"><div>
      <span>${air ? 'A · ' + panel(main) : b ? t('A · 계획대로', 'A · As planned') : how}</span>
      <b data-hm-hit="a">${time(a)}</b><span>${end(a)}</span></div>
      ${
        b
          ? `<div><span>${air ? 'B · ' + panel(alternate) : t('B · 대신 휴식', 'B · Rest instead')}</span>
       <b data-hm-hit="b">${time(b)}</b><span>${end(b)}</span></div>`
          : ''
      }
      ${delta ? `<strong>${delta}</strong>` : ''}</div>
      ${plot({ a, b, context, gate, alternate }, l)}
      <div class="hm-trigger-note">${note}
      ${t(' 관찰 한도 ', ' Watch for up to ')}${wait}${t('분', ' min')}</div>
      ${
        context.during
          ? stopping(context, a, l)
          : `<div class="hm-trigger-state" data-reached="${!!a.hit}">${
              !a.hit
                ? t(
                    '예상 구간 안에 조건을 만족하지 않아 동선을 시작하지 않습니다. 기준값을 조절해 보세요.',
                    'No match during this interval. Change the threshold to start this route.',
                  )
                : (a.hit.minute === a.from
                    ? t('이미 충족', 'Already met')
                    : a.hit.minute - a.from + t('분 기다린 뒤', ' min wait')) +
                  (next ? ' → ' + label(next, l) : ' · ' + t('기다리기 종료', 'Stop waiting'))
            }</div>`
      }`;
  }
  // A long-form export of the observation window only. Never add a
  // reading from after a response to the simulated decision history.
  function csv({ a, b, gate, context, alternate }) {
    const air = gate.metric === 'roomCO2';
    const { main, before, chosen, day } = context;
    const { metric, op, level, hold } = gate;
    const rows = [
      'branch,simulated_minute,local_time,watch_min,metric,unit,simulated_value,operator,threshold,required_min,first_match,b_replaces,replaced_duration_min,watch_limit_min' +
        (air ? ',window_open_pct,air_changes_per_hour' : '') +
        (context.during ? ',during,quantity_unit,taken,unconsumed,carbs_g,sugars_g' : ''),
    ];
    const job = air && !context.during ? null : before[chosen];
    function intake(branch, minutes) {
      if (!context.during) return [];
      const d = delivered(context, branch === 'A' ? minutes : 0);
      return [job.input.kind, d.unit, d.used, d.left, d.carbs, d.sugars];
    }
    const emit = (label, r, { future, until = future.at }) => {
      for (let at = r.from; at <= r.to; at++)
        rows.push(
          [
            label,
            at,
            V.clock(day.start + at),
            at - r.from,
            metric,
            unit(metric),
            H.value(future, metric, at),
            op,
            level,
            hold,
            Number(at === r.hit?.minute),
            job?.input.kind,
            job ? T.duration(job) : '',
            until - r.from,
            ...(air ? [future.opening, S.HomeAir.exchange(future)] : []),
            ...intake(label, at - r.from),
          ].join(','),
        );
    };
    emit('A', a, main);
    if (b) emit('B', b, alternate);
    return rows.join('\r\n') + '\r\n';
  }
  function card(condition, l, choose = false) {
    const { t } = l,
      { gate } = condition;
    const options = (items, current) =>
      items
        .map(([id, label]) => `<option value="${id}" ${id === current ? 'selected' : ''}>${label}</option>`)
        .join('');
    const metrics = options(
      Object.keys(defaults).map((k) => [k, title(k, l)]),
      gate.metric,
    );
    const comparison = options(
      [
        ['ge', t('≥ 이상', '≥ At least')],
        ['gt', t('> 초과', '> Above')],
        ['le', t('≤ 이하', '≤ At most')],
        ['lt', t('< 미만', '< Below')],
      ],
      gate.op,
    );
    const stops = choose
      ? options(
          [
            ['', t('여기서 멈추기', 'Stay here')],
            ['window-open', t('창문 열기', 'Open window')],
            ['window-close', t('창문 닫기', 'Close window')],
            ...Object.keys(S.HomeMap.stations).map((id) => [id, B.place(id, t)]),
          ],
          '',
        )
      : '';
    return `<section id="hm-trigger" data-during="${!!condition.context.during}">
      <h4>${V.icon('pulse', 16)}${condition.context.during ? t('행동 중 멈출 조건', 'When to stop during the activity') : t('몸과 집의 상태로 시간 정하기', 'Wait for a body or room signal')}</h4>
      ${choose && condition.context.during ? `<p>${t('미리 본 변화에서 가져온 예시 기준입니다. 지표와 값을 직접 바꿔 보세요.', 'This example uses the preview curve. Choose your own signal and level.')}</p>` : ''}
      <div class="hm-trigger-input">
        <select id="hm-observe" aria-label="${t('확인할 지표', 'Watched metric')}">${metrics}</select>
        <select id="hm-test" aria-label="${t('비교 기준', 'Comparison')}">${comparison}</select>
        <div><label for="hm-limit">${t('기준값', 'Threshold')}</label><input type="number" id="hm-limit" step="any" required max="1000000" value="${gate.level}" aria-label="${t('기준값', 'Threshold')}"/><span id="hm-tunit"></span></div>
      </div>
      <input type="range" id="hm-edge" aria-label="${t('기준값 조절', 'Adjust threshold')}">
      <div id="hm-threshold"></div>
      <label>${t('연속 유지 시간', 'Keep condition for')}<span class="hm-number"><input type="number" required min="0" max="120" step="1" id="hm-hold" value="${gate.hold}"/>${t('분', 'min')}</span></label>
      ${choose ? `<label>${t('충족 후 행동', 'Next action')}<select id="hm-after">${stops}</select></label>` : ''}
      <details class="hm-assumptions"><summary>${t('어떻게 계산하나요?', 'How is this timed?')}</summary>
      <p>${condition.context.during ? t('행동을 시작한 분부터 마지막 분이 끝나기 전까지 매분 확인합니다. 시작할 때 이미 충족했거나 끝나기 전에 닿지 않으면 실행하지 않습니다. 목적지에서 다시 계산합니다.', 'Check at the start of each minute of this action. A match at the start or no match before completion prevents the run. Recheck after travel.') : t('앞 행동을 다 마친 시점부터 선택한 지표를 매분 확인합니다. 유지 시간이 0이면 처음 조건을 만족할 때 출발합니다. 이동 중 추가된 걸음과 시간 때문에 실제 실행 시 다시 계산합니다.', 'Check the selected signal each minute after the preceding activity. Zero hold fires at the first match. The check runs again after travel to include elapsed walking.')}</p>
      <p>${t('그래프는 조건에 닿을 때까지의 추정입니다. 기준은 직접 바꾸는 실험값입니다. 실측값이 아니므로 건강이나 실내 공기의 안전을 판단할 수 없습니다.', 'Curves are simulations up to the first match. Thresholds are for experiments only. These simulated values cannot diagnose health conditions or assess air safety.')}</p><button id="hm-trigger-csv" type="button" class="hm-export" disabled>${V.icon('folder', 16)}${t('조건 비교 CSV', 'Condition CSV')}</button></details>
      <div id="hm-when-steps"></div>
    </section>`;
  }
  // Keep the input nodes while changing the estimate. A transient empty
  // field during typing must disable Run and clear the old queue.
  function mount(content, initial, l, accept, onError, save) {
    const { context } = initial,
      { day } = context;
    const $ = (id) => content.querySelector('#hm-' + id);
    const { t } = l;
    const root = $('trigger'),
      run = content.querySelector('[data-hm="run"]');
    const metric = $('observe'),
      fill = $('limit'),
      edge = $('edge'),
      hold = $('hold'),
      op = $('test'),
      next = $('after');
    let active = null;
    const download = $('trigger-csv');
    download.addEventListener('click', () => {
      if (active)
        save(new Blob([csv(active)], { type: 'text/csv;charset=utf-8' }), 'simulation.hwm-condition.csv');
    });
    function rangeFor(k) {
      const { min, max, step } = range(context, k);
      Object.assign(edge, { min, max, step });
      fill.min = k === 'water' ? -1000000 : 0;
      $('tunit').textContent = unit(k);
    }
    function refresh(e) {
      const k = metric.value;
      accept([]);
      active = null;
      download.disabled = true;
      run.disabled = true;
      root.dataset.ready = 'false';
      if (e?.target === metric) {
        rangeFor(k);
        fill.value = defaults[k];
      }
      if (e?.target === edge) fill.value = edge.value;
      const valid = fill.checkValidity() && hold.checkValidity();
      const level = fill.valueAsNumber;
      if (valid) {
        if (level < Number(edge.min)) edge.min = Math.floor(level);
        if (level > Number(edge.max)) edge.max = Math.ceil(level);
        edge.value = level;
      }
      $('when-steps').replaceChildren();
      $('threshold').replaceChildren();
      content.parentElement.querySelector('#hm-error').hidden = true;
      if (!valid) return;
      const after = !next
        ? context.after
        : !next.value
          ? []
          : next.value.startsWith('window-')
            ? [T.windowJob(next.value === 'window-open' ? 100 : 0)]
            : [{ id: next.value, visit: true }];
      try {
        const result = T.evaluate(
          { ...context, after },
          { metric: k, op: op.value, level, hold: hold.valueAsNumber },
        );
        active = result;
        download.disabled = false;
        const { delay, rows, jobs } = result;
        $('threshold').innerHTML = stamp(result, l);
        const ready = delay !== null;
        if (ready) {
          let at = day.at;
          const list = rows.map((job) => {
            const start = at;
            at += T.duration(job);
            return { ...job, at: start, end: at };
          });
          $('when-steps').innerHTML = list.length ? B.steps(list, day, l) : '';
          accept(jobs);
          run.disabled = false;
          root.dataset.ready = 'true';
        }
        if (next) {
          const name = context.during
            ? next.value
              ? t('조건에 맞춰 멈춘 뒤 이동', 'Stop on signal and go')
              : t('조건에 맞춰 멈추기', 'Stop on signal')
            : next.value
              ? t('기다린 뒤 이동', 'Wait and go')
              : t('여기서 기다리기', 'Wait here');
          run.querySelector('span').textContent = name;
          run.title = name;
          run.setAttribute('aria-label', name);
        }
      } catch (err) {
        onError(err);
      }
    }
    rangeFor(initial.gate.metric);
    refresh();
    root.addEventListener('input', refresh);
  }
  S.HomeResponseView = Object.freeze({ card, mount, reading, digits, csv });
})(globalThis);
