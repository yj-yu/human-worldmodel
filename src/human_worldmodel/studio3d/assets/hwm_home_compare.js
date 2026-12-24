/* A local preview of a plan and a single substitution. Both branches
 * reuse the home solver. The separate learned observer sees the same
 * synthetic past twice, with no simulated future observations. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    V = S.WorldView;
  const signalKinds = ['meal', 'ergometer', 'asleep'];
  const defaults = {
    meal: 'glucose',
    ergometer: 'hr',
    water: 'bladder',
    coffee: 'caffeine',
    asleep: 'pressure',
    wash: 'energy',
    dishes: 'energy',
    cook: 'energy',
    stress: 'hr',
    void: 'bladder',
  };
  const metrics = [
    'glucose',
    'hr',
    'gut',
    'insulin',
    'water',
    'bladder',
    'voided',
    'glucoseLoss',
    'breaths',
    'flow',
    'energy',
    'sweat',
    'pressure',
    'caffeine',
  ];
  function schedule(day, jobs) {
    const end = Math.min(1440, day.at + 120);
    let at = day.at;
    const queue = [];
    for (const { id, visit, input } of jobs) {
      if (visit || !input || at >= end) break;
      const minutes = input.kind === 'window' ? 0 : input.duration || S.Dynamics.events[input.kind]?.duration || 1;
      queue.push({ at, id, input, minutes });
      at += minutes;
    }
    const choices = queue
      .map(({ input }, i) => (Object.hasOwn(defaults, input.kind) ? i : -1))
      .filter((i) => i >= 0);
    return { queue, choices, end };
  }
  function path(day, queue, end, skip) {
    let d = day;
    for (let i = 0; i < queue.length; i++) {
      const { id, input, minutes } = queue[i];
      if (d.at >= end) break;
      if (input.kind === 'window') d = H.vent(d, input.opening);
      else if (i === skip || input.kind === 'rest') d = H.wait(d, Math.min(end - d.at, minutes));
      else if (id === 'walk') d = H.stroll(d, { ...input, duration: Math.min(end - d.at, minutes) });
      else
        d = H.use(
          d,
          S.HomeMap.station(id)[0],
          id,
          input.fromPot ? S.HomeHob.compareInput(queue, i, skip) : input,
        );
    }
    // Continue with quiet rest in the same room. Retain exposure even
    // after the last action and never step into a second simulated day.
    return d.at < end ? H.wait(d, end - d.at) : d;
  }
  function sensors(day, pair, end, when) {
    const base = 120 + (day.start % 5);
    // The prediction starts at the last *completed* five-minute boundary.
    // Even a one-minute rounding forward would leak part of a new action.
    const anchor = day.at - ((day.start + day.at) % 5);
    const span = Math.min(120, 5 * Math.floor((end - anchor) / 5));
    if (!span || when >= anchor + span) return { reason: 'time' };
    // A split plate is still one order. Keep the physiological comparison
    // but withhold the learned overlay if the combined dose is out of range.
    const cap = S.Timeline.mealLimits;
    for (const d of pair) {
      const groups = H.mealGroups(d, anchor + span - 1);
      if (
        groups.some((g) => g.amount > cap.carbs + 1e-9 || g.fat > cap.fat + 1e-9 || g.protein > cap.protein + 1e-9)
      )
        return { reason: 'dose' };
    }
    const stream = S.TimelineSession.history({ run: day.run, base, at: anchor, readings: [null, null] }, true);
    try {
      const estimates = pair.map((d) => {
        const branch = stream.fork();
        for (const [i, e] of d.events.entries()) {
          if (e.at >= anchor + span) continue;
          const input = S.TimelineLanguage.project(e, base);
          if (input) branch.post('h' + i, input);
        }
        return branch.project(span);
      });
      return { anchor, base, span, estimates };
    } catch (err) {
      if (err.message === 'dose') return { reason: 'dose' };
      throw err;
    }
  }
  function compare(day, jobs, choice) {
    const { queue, choices, end } = schedule(day, jobs);
    const skip = choice ?? choices[0];
    if (!choices.includes(skip)) throw new RangeError('homeEvent');
    const kind = queue[skip].input.kind;
    const pair = [path(day, queue, end, -1), path(day, queue, end, skip)];
    const sensor = signalKinds.includes(kind) ? sensors(day, pair, end, queue[skip].at) : { reason: 'kind' };
    return { day, queue, choices, end, skip, kind, pair, sensor };
  }
  // Body series are evaluated at minute boundaries. Sensor points stay at
  // their five-minute end times. Never fill in a missing or earlier point.
  function series(result, key) {
    const { day, end, pair, sensor } = result;
    if (key === 'cgm' || key === 'pulse') {
      const name = key === 'cgm' ? 'glucose' : 'pulse';
      if (!sensor.estimates) return [];
      const [a, b] = sensor.estimates;
      return a.points.map((p, i) => ({
        at: p.end - sensor.base,
        a: p[name],
        b: b.points[i][name],
        ra: p[name + '_radius'],
        rb: b.points[i][name + '_radius'],
      }));
    }
    if (!metrics.includes(key)) throw new RangeError('metric');
    return Array.from({ length: end - day.at + 1 }, (_, j) => {
      const at = day.at + j;
      return { at, a: H.value(pair[0], key, at), b: H.value(pair[1], key, at) };
    });
  }
  function samples(result) {
    // When a void itself is removed the second sample is absent, not zero.
    const {
      day,
      end,
      pair: [a, b],
    } = result;
    return a.run.samples
      .filter((s) => s.at >= day.at && s.at < end)
      .map((x) => ({
        at: x.at,
        a: x,
        b: b.run.samples.find((s) => s.at === x.at) || null,
      }));
  }

  function numeric(key) {
    return key === 'cgm' ? 'glucose' : key === 'pulse' ? 'hr' : key;
  }
  // No raw prompt, name or measured outcome. Store the observer's
  // five-minute output only in the row that ends its bin.
  function csv(result) {
    const { day, end, queue, skip, kind, sensor } = result;
    const keys = [...metrics, 'cgm', 'pulse'];
    const points = keys.map((key) => new Map(series(result, key).map((p) => [p.at, p])));
    const voids = new Map(samples(result).map((p) => [p.at, p]));
    const both = ['a', 'b'];
    const spots = ['ml', 'mg', 'mgDl', 'weightVolumePct'];
    const unit = (key) => V.unit(numeric(key)).replaceAll('/', '_per_');
    const lines = [
      [
        'simulated_minute',
        'local_time',
        'lead_min',
        'b_replaces',
        'replaced_at_min',
        'replaced_duration_min',
        'sensor_model_or_reason',
        ...keys.flatMap((key) =>
          both.flatMap((k) => [
            k + '_' + key + '_' + unit(key),
            ...(!metrics.includes(key) ? [k + '_' + key + '_radius90_' + unit(key)] : []),
          ]),
        ),
        ...both.flatMap((k) => spots.map((s) => k + '_simulated_void_' + s)),
      ].join(','),
    ];
    for (let at = day.at; at <= end; at++) {
      const row = voids.get(at);
      lines.push(
        [
          at,
          V.clock(day.start + at),
          at - day.at,
          kind,
          queue[skip].at,
          queue[skip].minutes,
          sensor.reason ?? sensor.estimates[0].model,
          ...points.flatMap((records, i) =>
            both.flatMap((k) => {
              const p = records.get(at);
              return i < metrics.length ? [p?.[k]] : [p?.[k], p?.['r' + k]];
            }),
          ),
          ...both.flatMap((k) => spots.map((s) => row?.[k]?.[s])),
        ].join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }
  function capture(target) {
    const box = target.querySelector('#hm-compare');
    if (!box?.open) return null;
    return { key: box.querySelector('#hm-signal')?.value, at: Number(box.dataset.at) };
  }
  function nearest(points, time) {
    return points.reduce((best, p, i) => (Math.abs(p.at - time) < Math.abs(points[best].at - time) ? i : best), 0);
  }
  // A pair of curves on a common axis. A solid gold stroke and dashed
  // mint stroke also distinguish the paths when the values coincide.
  function chart(points, k, start) {
    const digits = Math.max(1, S.Dynamics.metrics[k][1]);
    const all = points.flatMap((p) => [p.a, p.b]);
    const low = Math.min(...all),
      high = Math.max(...all),
      pad = Math.max(0.1 * (high - low), 5 / 10 ** digits);
    const lo = Math.max(low >= 0 ? 0 : -Infinity, low - pad),
      hi = high + pad;
    const width = 247,
      left = 8;
    const y = (v) => Number((86 - (75 * (v - lo)) / (hi - lo)).toFixed(2));
    const x = (i) =>
      points.length === 1 ? left + width / 2 : Number((left + (width * i) / (points.length - 1)).toFixed(2));
    const path = (channel) => points.map((p, i) => x(i) + ',' + y(p[channel])).join(' ');
    const grid = [hi, (lo + hi) / 2, lo]
      .map(
        (v) =>
          `<path d="M8 ${y(v)}H255" stroke="#ffffff29"/><text x="306" y="${y(v) + 3.6}" text-anchor="end">${V.value(k, v, digits)}</text>`,
      )
      .join('');
    const range = points.length === 1 ? [0] : [0, points.length - 1];
    const labels = range
      .map(
        (i) =>
          `<text x="${x(i)}" y="105" text-anchor="${points.length === 1 ? 'middle' : i ? 'end' : 'start'}">${V.clock(start + points[i].at)}</text>`,
      )
      .join('');
    return {
      x,
      y,
      html: `<svg viewBox="0 0 310 113" aria-hidden="true" class="hm-duet">
      ${grid}${labels}<g fill="none" stroke-linejoin="round" stroke-width="2.5">
      <polyline points="${path('a')}" stroke="var(--hm-warm)"/>
      <polyline points="${path('b')}" stroke="var(--hm-accent)" stroke-dasharray="5 4"/></g>
      <g class="hm-cursor"><path d="M0 5V90" stroke="#ffffff88"/><circle r="4.5" fill="var(--hm-warm)"/><rect x="-3" width="6" height="6" fill="var(--hm-accent)"/></g>
    </svg>`,
    };
  }

  function narrative(result, learned, l) {
    const { sensor, day } = result,
      { t } = l;
    if (sensor.reason === 'dose')
      return t(
        '한 끼나 같은 5분에 시작한 식사 합계가 학습 모델의 입력 한도를 넘습니다. 신체 계산도 검증 범위 밖입니다.',
        'Meal totals exceed the model limit per meal or five-minute start bin. Body estimates here are extrapolations.',
      );
    if (!learned)
      return t(
        '가상 신체를 1분마다 계산합니다. 이동 시간은 빼고 남는 시간은 같은 실내에서 쉽니다.',
        'Simulated each minute. Travel time is excluded. Both rest in the same room after the route.',
      );
    const notes = new Set(sensor.estimates.flatMap((r) => r.notes));
    const extra = notes.has('outside_sensor_range')
      ? t(' 센서 범위를 벗어난 값이 있습니다.', ' Some predictions are outside sensor range.')
      : notes.has('insufficient_sensor_history')
        ? t(' 기록이 부족합니다.', ' Sparse history.')
        : notes.has('custom_intake_duration') || notes.has('sub_bin_intake')
          ? t(' 식사 시각이나 길이가 학습 조건과 다릅니다.', ' Meal timing differs from training.')
          : '';
    return t(
      `${l.at(day.start, sensor.anchor)}까지의 가상 기록과 식사 영양소·활동 종류로 5분마다 추정합니다. ±는 모델의 명목 90% 범위입니다.${extra}`,
      `Five-minute estimates from a simulated history through ${l.at(day.start, sensor.anchor)}, meal nutrients and activity type. ± denotes a nominal 90% model range.${extra}`,
    );
  }
  function label(k, l) {
    if (k === 'cgm') return l.t('CGM 포도당', 'CGM glucose');
    if (k === 'pulse') return l.t('센서 맥박', 'Sensor pulse');
    return l.name(k);
  }
  function spot(result, l) {
    const { t } = l;
    return samples(result)
      .map(
        ({ at, a, b }) => `<section class="hm-urine">
         <button type="button" data-offset="${at}">${t('모의 소변', 'Simulated void')} · ${l.at(result.day.start, at)} ${V.icon('clock', 15)}</button>
         <div><b>A</b><span>${S.HomeView.sample(a, t)}</span></div>
         <div><b>B</b><span>${b ? S.HomeView.sample(b, t) : t('배뇨 안 함', 'No void')}</span></div></section>`,
      )
      .join('');
  }
  function paperwork(result, l) {
    const { t } = l;
    const explain = result.sensor.estimates
      ? t(
          '센서 모델은 Brno 56명 기록으로 학습했습니다. 자전거 부하·온습도·물·커피·스트레스·배뇨를 별도 입력으로 받지 않습니다.',
          'The sensor model was trained on 56 people in Brno. It has no direct input for cycling power, room climate, water, coffee, stress or voids.',
        )
      : result.sensor.reason === 'dose'
        ? t(
            '학습 모델 입력 한도는 탄수화물 150 g, 지방 60 g, 단백질 75 g입니다.',
            'Sensor input limits are 150 g carbs, 60 g fat and 75 g protein.',
          )
        : result.sensor.reason === 'time'
          ? t('선택한 행동이 포함된 5분 구간이 없습니다.', 'No complete five-minute bin covers this action.')
          : t('이 행동 전용 센서 입력은 없습니다.', 'No sensor input specific to this action.');
    return `<details class="hm-assumptions"><summary>${t('계산 조건과 한계', 'Assumptions and limits')}</summary>
       <p>${t('걷는 거리를 뺀 두 일정입니다. 나머지 행동과 실내 설정은 같고, 일정이 끝난 뒤에는 둘 다 쉽니다. 배뇨는 해당 분이 시작될 때 반영합니다.', 'Both skip travel, keep all other actions and room settings and rest after the route. Voids take effect at the start of their minute.')}</p>
       <p>${explain} ${t('과거 기록이 없는 구간은 가상 성인의 기준값을 사용합니다.', 'Baseline values fill the time before the simulation.')}</p>
       <p>${t('소변은 신체 모형에서만 계산합니다. 개인의 검사 수치나 실제 인과 효과를 예측하지 않습니다.', 'Urine comes from the body simulation. These are hypothetical comparisons, not estimates of personal test results or causal effects.')}</p>
       </details>`;
  }
  function attach(target, day, jobs, l, save, prior = null) {
    const { choices, queue, end } = schedule(day, jobs);
    if (!choices.length) return;
    const { t } = l;
    const box = document.createElement('details');
    box.id = 'hm-compare';
    const event = (i) =>
      queue[i].input.kind === 'meal' ? t('식사', 'Meal') : l.eventName(queue[i].input.kind);
    const item = (i) => l.at(day.start, queue[i].at) + ' · ' + event(i);
    const menu =
      choices.length === 1
        ? `<b>${item(choices[0])}</b>`
        : `<select id="hm-skip">${choices.map((i) => `<option value="${i}">${item(i)}</option>`).join('')}</select>`;
    box.innerHTML = `<summary>${t('대신 쉬면 어떻게 될까?', 'What if I rest instead?')}<b>A / B</b></summary>
      <label>${t('대신 쉴 행동', 'Replace in B')}${menu}</label>
      <div class="hm-compare-body"></div>`;
    const find = (sel) => box.querySelector(sel);
    let result, points, axis;
    function renderIndex(i) {
      const p = points[i],
        at = p.at;
      const key = find('#hm-signal').value,
        k = numeric(key);
      const { before, after, delta } = V.pairedValues(k, p.b, p.a);
      const time = l.at(day.start, at) + ' · +' + (at - day.at) + t('분', ' min');
      box.dataset.at = String(at);
      find('#hm-probe').value = String(i);
      find('#hm-probe').setAttribute('aria-valuetext', time);
      find('.hm-when').textContent = time;
      find('.hm-compare-unit').textContent = V.unit(k);
      find('.hm-pair').innerHTML =
        `<div><span>A · ${t('예정대로', 'Planned')}</span><b>${after}</b>${band(p.ra)}</div>
        <div><span>B · ${t('대신 휴식', 'Rest instead')}</span><b>${before}</b>${band(p.rb)}</div>
        <div><span>A − B</span><b>${delta}</b></div>`;
      const tick = find('.hm-cursor');
      tick.setAttribute('transform', `translate(${axis.x(i)} 0)`);
      tick.querySelector('circle').setAttribute('cy', String(axis.y(p.a)));
      tick.querySelector('rect').setAttribute('y', String(axis.y(p.b) - 3));
      for (const b of box.querySelectorAll('[data-offset]'))
        b.setAttribute('aria-pressed', String(at === Number(b.dataset.offset)));
    }
    function band(r) {
      return r == null ? '' : `<small>± ${r.toFixed(1)}</small>`;
    }
    function metric(time) {
      const key = find('#hm-signal').value;
      points = series(result, key);
      axis = chart(points, numeric(key), day.start);
      find('.hm-plot').innerHTML = axis.html;
      find('#hm-probe').max = String(points.length - 1);
      find('#hm-probe').disabled = points.length === 1;
      const learned = !metrics.includes(key);
      const other = find('.hm-alternate');
      if (other) {
        const next =
          key === 'pulse'
            ? 'hr'
            : key === 'cgm'
              ? 'glucose'
              : key === 'hr'
                ? 'pulse'
                : key === 'glucose'
                  ? 'cgm'
                  : result.kind === 'meal'
                    ? 'cgm'
                    : 'pulse';
        other.dataset.key = next;
        other.textContent =
          (learned ? t('가상 신체', 'Simulated body') : t('학습 모델', 'Trained model')) + ' · ' + label(next, l);
      }
      const times = [
        ...new Set(
          [15, 30, 60, 120].filter((v) => v <= end - day.at).map((v) => points[nearest(points, day.at + v)].at),
        ),
      ];
      find('.hm-jump').innerHTML = times
        .map((v) => `<button type="button" data-offset="${v}">+${v - day.at}${t('분', ' min')}</button>`)
        .join('');
      find('.hm-source').textContent = narrative(result, learned, l);
      find('.hm-source').classList.toggle('hm-limit', result.sensor.reason === 'dose');
      find('#hm-probe').setAttribute('aria-label', label(key, l) + ' · ' + t('비교 시각', 'Comparison time'));
      // Only offer exact timestamps for the current sampling cadence.
      for (const b of box.querySelectorAll('[data-offset]'))
        b.disabled = !points.some((p) => p.at === Number(b.dataset.offset));
      renderIndex(nearest(points, time));
    }
    function reset(saved) {
      const body = find('.hm-compare-body');
      try {
        result = compare(day, jobs, Number(find('#hm-skip')?.value ?? choices[0]));
      } catch (err) {
        if (!['count', 'time', 'duration'].includes(err.message)) throw err;
        body.textContent = t(
          '남은 시간이나 일정 수 한도로 비교할 수 없습니다.',
          'Too little time or event capacity for this preview.',
        );
        return;
      }
      const item = queue[result.skip];
      const option = (k) => `<option value="${k}">${label(k, l)}</option>`;
      body.innerHTML = `<label>${t('비교 항목', 'Compare')}<select id="hm-signal">
        <optgroup label="${t('가상 신체 · 1분', 'Simulated body · 1 min')}">${metrics.map(option).join('')}</optgroup>
        ${result.sensor.estimates ? `<optgroup label="${t('학습 모델 · 5분', 'Trained model · 5 min')}">${option('cgm')}${option('pulse')}</optgroup>` : ''}</select></label>
        <div class="hm-dual"><div class="hm-ruler"><b class="hm-when"></b><small class="hm-compare-unit"></small></div>
        <div class="hm-pair" role="status" aria-atomic="true"></div>
        <div class="hm-plot"></div><input id="hm-probe" type="range" min="0" step="1"/>
        <div class="hm-jump"></div>
        ${result.sensor.estimates ? '<button class="hm-alternate" type="button"></button>' : ''}
        </div>
        <p class="hm-source"></p>${spot(result, l)}
        ${paperwork(result, l)}
        <button class="hm-export" type="button">${V.icon('folder', 16)}${t('가상 비교 CSV', 'Simulation CSV')}</button>`;
      const input = find('#hm-signal');
      input.value = saved?.key ?? defaults[result.kind];
      if (!input.value) input.value = defaults[result.kind];
      const delay =
        result.kind === 'void'
          ? 0
          : ['wash', 'dishes', 'cook'].includes(result.kind)
            ? item.minutes
            : result.kind === 'meal'
              ? item.minutes + 60
              : result.kind === 'ergometer' || result.kind === 'stress'
                ? Math.max(0, item.minutes - 1)
                : 60;
      metric(Number.isFinite(saved?.at) ? saved.at : item.at + delay);
    }
    box.addEventListener('toggle', () => {
      if (!box.open || result || !box.isConnected) return;
      reset();
      // Reveal the graph below the pinned drawer title on small screens.
      const panel = box.closest('#hm-sheet');
      if (panel) {
        const y = box.getBoundingClientRect().top - panel.getBoundingClientRect().top - 60;
        if (y > 0) panel.scrollTop += y;
      }
    });
    box.addEventListener('input', (e) => {
      if (e.target.id === 'hm-skip') reset();
      if (e.target.id === 'hm-signal') metric(Number(box.dataset.at));
      if (e.target.id === 'hm-probe') renderIndex(e.target.valueAsNumber);
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.classList.contains('hm-alternate')) {
        find('#hm-signal').value = b.dataset.key;
        metric(Number(box.dataset.at));
      }
      if (b.hasAttribute('data-offset')) renderIndex(nearest(points, Number(b.dataset.offset)));
      if (b.classList.contains('hm-export'))
        save(new Blob([csv(result)], { type: 'text/csv;charset=utf-8' }), 'hypothetical.hwm-compare.csv');
    });
    function track(e) {
      const frame = find('.hm-duet');
      const rect = frame.getBoundingClientRect();
      const u = (((e.clientX - rect.left) / rect.width) * 310 - 8) / 247;
      renderIndex(Math.round(Math.max(0, Math.min(1, u)) * (points.length - 1)));
    }
    box.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.hm-duet') || e.button !== 0) return;
      box.setPointerCapture(e.pointerId);
      track(e);
    });
    box.addEventListener('pointermove', (e) => {
      if (box.hasPointerCapture(e.pointerId)) track(e);
    });
    const manual = target.querySelector('.hm-manual');
    target.insertBefore(box, manual);
    if (prior) {
      box.open = true;
      reset(prior);
    }
  }
  S.HomeCompare = Object.freeze({ schedule, compare, series, samples, csv, capture, attach });
})(globalThis);
