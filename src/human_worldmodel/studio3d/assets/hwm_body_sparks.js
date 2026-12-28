/* A compact view of the two runs next to the selected anatomy. The
 * horizontal coordinate is elapsed time in the same global scenario.
 * Each field uses its own scale. These are not measurements at a point. */
(function (S) {
  'use strict';
  const V = S.WorldView;
  // Bound path length without averaging away a short event. Emit extrema
  // in time order and also preserve the entry and exit of every column.
  function retained(series, width = 104) {
    const n = series.length - 1;
    if (n <= width * 2) return Array.from(series, (_, i) => i);
    const points = [];
    for (let i = 0; i < width; i++) {
      const start = Math.floor((i * n) / width),
        end = Math.floor(((i + 1) * n) / width) - 1;
      let hi = start,
        lo = start;
      for (let t = start + 1; t <= end; t++) {
        if (series[t] > series[hi]) hi = t;
        if (series[t] < series[lo]) lo = t;
      }
      points.push(start);
      const a = Math.min(lo, hi),
        b = Math.max(lo, hi);
      if (a !== start) points.push(a);
      if (b !== a) points.push(b);
      if (points[points.length - 1] !== end) points.push(end);
    }
    points.push(n);
    return points;
  }
  function traces(current, base, digits) {
    const n = current.length - 1;
    if (n < 1 || n + 1 !== base.length) throw RangeError('Mismatched body timelines');
    let hi = -Infinity,
      lo = Infinity;
    for (let t = 0; t <= n; t++) {
      hi = Math.max(hi, current[t], base[t]);
      lo = Math.min(lo, current[t], base[t]);
    }
    if (!Number.isFinite(hi + lo)) throw RangeError('Nonfinite body signal');
    // Give tiny roundoff and noisy sub-digit changes a scale floor.
    const span = Math.max(hi - lo, 4 * 10 ** -digits);
    const center = (hi + lo) * 0.5;
    const x = (t) => t / n;
    const y = (v) => 0.5 - (v - center) / span;
    const cut = (v) => Math.round(v * 100) / 100;
    const line = (series) =>
      retained(series)
        .map((t, i) => (i ? 'L' : 'M') + cut(x(t) * 110) + ' ' + cut(y(series[t]) * 23))
        .join('');
    return { n, hi, lo, now: line(current), base: line(base), x, y };
  }
  // The anchors are landmarks, not measurement locations. A side in
  // the framing only chooses the label column. Each row uses whole-body
  // quantities, including combined renal output and both lungs.
  const groups = {
    overview: { title: ['요약 지표', 'Overview'] },
    metabolism: {
      title: ['식후 대사', 'After eating'],
      metric: 'glucose',
      items: [
        ['glucose', 'FJ3411', 0, -0.045],
        ['insulin', 'FJ2629', 1, -0.095],
        ['gut', 'FJ2616', 0, 0.135],
        ['glucoseLoss', 'FJ3145', 1, 0.155],
      ],
    },
    hepatic: {
      title: ['간 대사 지표', 'Liver response'],
      metric: 'glucose',
      items: [
        ['glycogen', 'FJ2824', 0, -0.081],
        ['glucose', 'FJ3411', 1, -0.054],
        ['arrival', 'FJ2616', 0, 0.128],
        ['glucoseLoss', 'FJ3145', 1, 0.151],
      ],
    },
    urine: {
      title: ['배뇨', 'Urinary'],
      metric: 'bladder',
      items: [
        ['diuresis', 'FJ3147', 0, -0.1],
        ['glucoseLoss', 'FJ3145', 1, -0.072],
        ['bladder', 'FJ3149', 0, 0.093],
        ['voided', 'FJ3149', 1, 0.135],
      ],
    },
    heart: {
      title: ['혈액 순환', 'Circulation'],
      metric: 'flow',
      items: [
        ['flow', 'FJ3411', 0, -0.07],
        ['hr', 'FJ2428', 1, -0.042],
        ['stroke', 'FJ2428', 0, 0.16],
        ['sbp', 'FJ2219', 1, 0.165],
      ],
    },
    breathing: {
      title: ['호흡', 'Breathing'],
      metric: 'ventilation',
      items: [
        ['tidal', 'lung-right-upper', 0, -0.076],
        ['breaths', 'lung-left-upper', 1, -0.033],
        ['ventilation', 'lung-right-upper', 0, 0.16],
        ['oxygen', 'FJ1433M', 1, 0.024],
      ],
    },
    activity: {
      title: ['신체 활동', 'Activity'],
      metric: 'stepRate',
      items: [
        ['energy', 'FJ1512', 0, -0.04],
        ['o2Pulse', 'FJ2428', 1, -0.022],
        ['steps', 'FJ1397', 0, -0.1],
        ['stepRate', 'FJ1397M', 1, -0.078],
      ],
    },
    water: {
      title: ['수분 균형', 'Water'],
      metric: 'retained',
      items: [
        ['water', 'FJ2616', 0, -0.106],
        ['retained', 'FJ3427', 1, -0.008],
        ['diuresis', 'FJ3147', 0, 0.145],
        ['sweat', null, 1, 0.04],
      ],
    },
    cooling: {
      title: ['열과 땀', 'Cooling'],
      metric: 'sweatRate',
      items: [
        ['evap', 'FJ1512', 0, -0.02],
        ['ceiling', 'FJ1512M', 1, -0.025],
        ['sweatRate', 'FJ1433', 0, 0.035],
        ['sweat', null, 1, 0.044],
      ],
    },
    sleep: {
      title: ['수면', 'Sleep'],
      metric: 'pressure',
      items: [
        ['pressure', 'FJ1833', 0, 0.047],
        ['caffeine', 'FJ3411', 1, -0.073],
        ['glucose', 'FJ3427', 0, 0.113],
        ['hr', 'FJ2428', 1, 0.16],
      ],
    },
  };
  const compact = {
    water: ['흡수−추가 땀', 'Input − sweat'],
    retained: ['수분 순변화', 'Water Δ'],
    evap: ['냉각 필요', 'Demand'],
    ceiling: ['증발 한계', 'Capacity'],
    stepRate: ['분당 걸음', 'Cadence'],
    steps: ['평지 걸음', 'Steps'],
    pressure: ['수면 압력', 'Sleep drive'],
    sweat: ['추가 땀', 'Extra sweat'],
    glucoseLoss: ['요당 생성량', 'Glucose loss'],
    bladder: ['방광 용적', 'Bladder'],
    diuresis: ['추가 소변', 'Extra urine'],
    voided: ['누적 배뇨', 'Voided'],
    gut: ['위·장 탄수화물', 'Gut carbs'],
    stroke: ['1회 박출', 'Stroke vol.'],
    o2Pulse: ['산소맥', 'O₂ pulse'],
    oxygen: ['산소 섭취', 'O₂ uptake'],
    ventilation: ['분당 환기', 'Ventilation'],
    tidal: ['1회 호흡', 'Tidal vol.'],
    breaths: ['호흡수', 'Breaths'],
    flow: ['심박출량', 'Output'],
    hr: ['심박수', 'Heart rate'],
    sbp: ['수축기압', 'Systolic BP'],
    energy: ['소비 열량', 'Energy'],
  };
  // Two derived traces are local to the liver view. The body solver
  // keeps its published set of metrics and its original mass balance.
  const derived = Object.freeze({
    glycogen: {
      name: ['간 저장 Δ', 'Liver Δ'],
      label: ['글리코겐 변화 · 간세포에서 보기', 'Glycogen change · inspect granules'],
      unit: 'mmol/L',
      tone: '#ffca7e',
      digits: 1,
      route: 'glycogen',
    },
    arrival: {
      name: ['전신 유입', 'Arrival'],
      label: ['포도당 전신 유입 · 식후 유입 보기', 'Systemic glucose appearance · inspect meal'],
      unit: 'g/min',
      tone: '#80dfc8',
      digits: 2,
      route: 'meal',
    },
  });
  function extra(k, l) {
    if (!Object.hasOwn(derived, k)) return null;
    const d = derived[k];
    return { ...d, name: l.t(...d.name), label: l.t(...d.label) };
  }
  function pin(k, st) {
    const d = extra(k, st.l);
    const content = `<small>${d.name}</small><span><b data-hepatic="${k}"></b> <em>${d.unit}</em></span><span class="w-diff" data-hepatic-status></span>`;
    return V.btn('detail-' + k, d.label, content, 'w-pin w-pin-liver');
  }
  const storage = new WeakMap();
  function series(k, run, probe) {
    if (k === 'arrival') return S.TractView.metabolism(run).mass.systemicRate;
    if (k !== 'glycogen') return run.data[k];
    const p = probe || S.Glycogen.nominal;
    let stored = storage.get(run);
    if (!stored || stored.tau !== p.tau || stored.scale !== p.scale) {
      stored = S.Glycogen.trace(run, S.TractView.metabolism(run), p);
      storage.set(run, stored);
    }
    return stored.value;
  }
  function warning(k, run, t, l) {
    if (k === 'arrival')
      return S.TractView.beyondMeals(run, t) ? l.t('범위 밖', 'Outside') : l.t('모형', 'Model');
    const model = storage.get(run),
      r = model.read(t);
    if (!r.meals) return l.t('식전', 'Premeal');
    if (r.early || r.late || r.small || r.large || r.meals > 1) return l.t('범위 밖', 'Outside');
    return model.tuned ? l.t('조정값', 'Tuned') : l.t('모형', 'Model');
  }
  function label(k, l) {
    if (Object.hasOwn(derived, k)) return l.t(...derived[k].name);
    return compact[k] ? l.t(...compact[k]) : l.name(k);
  }
  function menu(t) {
    const title = t('몸 옆에 표시할 모의 지표 선택', 'Choose simulated readings on the body');
    const hint = t(
      '선은 관련 부위를 가리킵니다. 수치는 전신 기준입니다.',
      'Lines point to related anatomy. Readings are whole-body estimates.',
    );
    return `<label id="w-readings" title="${hint}" hidden>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" aria-hidden="true"><path d="M2 15V5m0 10h16M5 10l3-3 3 4 6-7"/></svg>
      <select id="w-readout" aria-label="${title}">${Object.entries(groups)
        .map(([k, d]) => `<option value="${k}">${t(...d.title)}</option>`)
        .join('')}</select>
    </label>`;
  }
  function markers(st, points, keys) {
    const mode = st.preset === 'state' ? st.readout : 'overview';
    const named = groups[mode]?.items;
    if (named) return named;
    return points.filter(([i]) => st.levels[i] > 0.035).map(([i, ...rest]) => [keys[i], ...rest]);
  }
  function balance(st, at) {
    const { t } = st.l;
    const rows = [
      ['opening', t('시작 시 방광', 'Initially in bladder')],
      ['inflight', t('시작 시 이동 중', 'Initially in transit')],
      ['formed', t('콩팥에서 생성', 'Formed since start')],
      ['transit', t('아직 이동 중', 'Still in transit')],
      ['earlier', t('앞서 배출', 'Earlier voids')],
      ['residual', t('방광에 남음', 'Left in bladder')],
      ['released', t('이번 배출', 'This void')],
    ];
    const amounts = S.Specimen.balance(st.result.current, at);
    const value = (q, n) => (q > 0 && q < 10 ** -n ? '&lt;' + (10 ** -n).toFixed(n) : q.toFixed(n));
    return `<details class="w-void-balance">
     <summary>${t('콩팥에서 나온 양과 왜 다를까?', 'Why does kidney output differ?')}</summary>
     <table><caption>${st.l.at(st.start, at)} · ${t('소변과 포도당 수지', 'Urine and glucose balance')}</caption>
       <thead><tr><th scope="col">${t('항목', 'Flow')}</th><th scope="col">mL</th><th scope="col">mg</th></tr></thead>
       <tbody>${rows.map(([k, label], i) => `<tr data-budget="${k}"><th scope="row"><span>${i === 6 ? '=' : i >= 3 ? '−' : '+'}</span> ${label}</th><td>${value(amounts[k].ml, 1)}</td><td>${value(amounts[k].mg, 3)}</td></tr>`).join('')}</tbody>
     </table>
     <p>${t('시작할 때 있던 양과 이후 콩팥에서 만든 양을 더한 뒤, 아직 도착하지 않은 양과 이전 배출량, 남은 양을 뺍니다. 값은 반올림했습니다.', 'Add the starting pools and new output. Subtract what is in transit, already voided or retained. Figures are rounded.')}</p>
    </details>`;
  }
  function detail(k, p, st) {
    const d = extra(k, st.l);
    if (d)
      return `<a class="w-read-depth" href="#world/liver/${d.route}" title="${d.label}" aria-label="${d.label}">${V.icon('targets', 14)}</a>`;
    const key = p || 'FJ2810';
    const part = S.Body.anatomy().ranges.get(key);
    if (!part) return '';
    const title = st.l.name(k) + ' · ' + st.l.t(part.ko + ' 깊이 보기', 'Explore ' + part.name);
    return `<a class="w-read-depth" href="#world/depth/${key}" data-reading="${k}" data-structure="${key}" title="${title}" aria-label="${title}">${V.icon('targets', 14)}</a>`;
  }
  function html(k, st) {
    const { t, name } = st.l;
    const label = extra(k, st.l)?.label || name(k);
    const hint = t(
      '하루의 시각 이동 · 실선은 현재 일정, 점선은 기준 일정',
      'Seek in this day · solid for scenario, dashed for reference',
    );
    return `<label class="w-pin-chart" title="${hint}">
   <svg aria-hidden="true" viewBox="0 0 110 23" preserveAspectRatio="none"><path/><path/><path/></svg>
   <i aria-hidden="true"></i>
   <input data-w-spark="${k}" type="range" min="0" step="1" aria-label="${label} · ${hint}">
   </label><time aria-hidden="true"></time>`;
  }
  const entries = new WeakMap();
  function show(card, st) {
    const { current, base } = st.result;
    let item = entries.get(card);
    const probe = st.glycogenProbe;
    if (!item || item.current !== current || item.reference !== base || item.probe !== probe) {
      const ctrl = card.querySelector('[data-w-spark]');
      const k = ctrl.dataset.wSpark;
      const paths = card.querySelectorAll('svg path');
      const d = extra(k, st.l);
      const currentTrace = series(k, current, probe),
        baseTrace = series(k, base, probe);
      const c = traces(currentTrace, baseTrace, d?.digits ?? S.Dynamics.metrics[k][1]);
      paths[0].setAttribute('d', c.now + ' L110 23.5H0Z');
      paths[1].setAttribute('d', c.base);
      paths[2].setAttribute('d', c.now);
      ctrl.max = c.n;
      item = {
        current,
        reference: base,
        currentTrace,
        baseTrace,
        d,
        probe,
        ctrl,
        k,
        c,
        time: card.querySelector('time'),
        track: ctrl.parentElement,
      };
      entries.set(card, item);
    }
    const t = st.minute;
    if (item.t === t) return;
    item.t = t;
    const { ctrl, k, c, track, time } = item;
    const at = st.l.at(current.start, t);
    ctrl.value = t;
    const { d, currentTrace, baseTrace } = item;
    const v = currentTrace[t],
      u = baseTrace[t];
    const format = (num) => (d ? num.toFixed(d.digits) + ' ' + d.unit : V.value(k, num) + ' ' + V.unit(k));
    if (d) {
      card.querySelector('[data-hepatic]').textContent = v.toFixed(d.digits);
      const message = warning(k, current, t, st.l);
      card.querySelector('[data-hepatic-status]').textContent = message;
      card.querySelector('.w-pin').setAttribute('aria-label', d.label + ' · ' + format(v) + ' · ' + message);
    }
    ctrl.setAttribute(
      'aria-valuetext',
      at + ' · ' + format(v) + ' · ' + st.l.t('기준 ', 'reference ') + format(u),
    );
    time.textContent = at;
    track.style.setProperty('--x', 100 * c.x(t) + '%');
    track.style.setProperty('--y', 100 * c.y(v) + '%');
  }
  S.BodySparks = Object.freeze({
    groups,
    markers,
    derived,
    pin,
    label,
    menu,
    html,
    detail,
    balance,
    show,
    retained,
    traces,
  });
})(globalThis.HWMStudio);
