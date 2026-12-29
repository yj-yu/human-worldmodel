/* Transport quantities, study plots and limits. All prose is static.
 * Observations below are public aggregates or user-entered thought experiments.
 * Units refer to the displayed interval or to the inventory at the cursor. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    P = S.Pathway,
    M = S.MealModel,
    F = S.FluxData,
    V = S.WorldView;
  const { color } = S.PathwayStage;
  const palette = { current: '#67eed9', base: '#9eb5dc', fit: '#ffb374', update: '#c9abff' };
  const label = {
    stomach: ['위', 'Stomach', 'g', 1, '위에 남은 탄수화물', 'Carbohydrate in stomach'],
    intestine: ['소장', 'Intestine', 'g', 1, '소장에 남은 탄수화물', 'Carbohydrate in intestine'],
    systemic: ['혈중 유입', 'Appearance', 'g/min', 3, '식사 유래 혈중 유입 속도', 'Systemic meal appearance'],
    glucose: ['혈당', 'Glucose', 'mg/dL', 1, '혈당', 'Circulating glucose'],
    insulin: ['인슐린', 'Insulin', 'µU/mL', 1, '인슐린 농도', 'Insulin concentration'],
    kidney: ['신장 배설', 'Excretion', 'mg/min', 3, '소변으로 배설된 포도당', 'Renal glucose excretion'],
    transit: ['요관', 'Ureters', 'mg', 3, '이동 중인 포도당', 'Glucose in transit'],
    bladder: ['요당', 'Urine', 'mg/dL', 2, '방광 속 요당 농도', 'Urine glucose concentration'],
  };
  const title = (t, key, long = false) => {
    const [a, b, , , k, e] = label[key];
    return long ? t(k, e) : t(a, b);
  };
  const unit = (k) => label[k][2];
  const decimals = (k) => label[k][3];
  const num = (x, places = 1, sign = false) => {
    if (!Number.isFinite(x)) return '—';
    const v = Number(x.toFixed(places));
    return (v > 0 && sign ? '+' : '') + v.toFixed(places).replace('-', '−');
  };
  const short = (x, k) => num(x, Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 100 ? 1 : decimals(k));
  const value = (x, k) => short(x, k) + ' <small>' + unit(k) + '</small>';
  const button = (key, name, attrs = '') => `<button type="button" data-pf="${key}" ${attrs}>${name}</button>`;
  const strip = (key, titles, index = 0) =>
    `<div class="pf-strip">${titles.map((name, i) => button(key + i, name, 'aria-pressed="' + (i === index) + '"')).join('')}</div>`;
  const field = (name, v, units = '', mark = '') =>
    `<div><small>${name}</small><b ${mark}>${v}</b> <small>${units}</small></div>`;
  const row = (name, n, units = '', k = '') =>
    `<div class="pf-row"><span>${name}</span><strong ${k}>${n} <small>${units}</small></strong></div>`;
  const warning = (s) => `<p class="pf-warning">${s}</p>`;
  const choose = (keys, selected, format) =>
    keys
      .map((key, i) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${format(key, i)}</option>`)
      .join('');
  function plot({
    tracks,
    hi,
    points,
    tick,
    units,
    band,
    markers = [],
    digits = 1,
    aria,
    role = '',
    minutes = 'min',
    id = 'main',
  }) {
    const all = tracks.flatMap(({ data }) => Array.from(data)).filter(Number.isFinite);
    if (band) all.push(...band[0], ...band[1]);
    const w = 406,
      h = 142,
      lo = allowZero(all),
      max = limit(all, lo);
    function allowZero(a) {
      let min = Math.min(...a);
      return !a.length || min === 0
        ? 0
        : min < 0
          ? min * 1.08
          : min > 0.6 * Math.max(...a)
            ? Math.max(0, min - Math.max(1, 0.12 * min))
            : 0;
    }
    function limit(a, low) {
      return Math.max(low + 10 ** -digits * 4, a.length ? Math.max(...a) + 0.09 * (Math.max(...a) - low) : 1);
    }
    const x = (t) => +(52 + (340 * t) / hi).toFixed(2),
      y = (v) => +(115 - (102 * (v - lo)) / (max - lo)).toFixed(2);
    const tint = tracks[0].tint;
    let body = `<defs><linearGradient id="pf-fill-${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${tint}" stop-opacity=".23"/><stop offset="1" stop-color="${tint}" stop-opacity=".01"/></linearGradient></defs>`;
    for (let j = 0; j < 3; j++) {
      const v = lo + (j * (max - lo)) / 2;
      const text = num(v, Math.abs(v) > 100 ? 0 : digits);
      body += `<path d="M52 ${y(v)}h340" stroke="#274154"/><text x="44" y="${y(v) + 4}" text-anchor="end">${text}</text>`;
    }
    if (lo < 0 && max > 0) body += `<path d="M52 ${y(0)}h340" stroke="#708a99" stroke-dasharray="2 3"/>`;
    const half = Math.round(hi / 2);
    for (const t of [0, half, hi])
      body += `<text x="${x(t)}" y="134" text-anchor="${t === hi ? 'end' : 'middle'}">${t}${t === hi ? ' ' + minutes : ''}</text>`;
    const curve = (a, scale) =>
      Array.from(a, (v, i) => (Number.isFinite(v) ? [x(scale ? scale[i] : i), y(v)] : null));
    if (band) {
      const polygon = curve(band[1], points).concat(curve(band[0], points).reverse());
      body += `<polygon points="${polygon.map((p) => p.join(',')).join(' ')}" fill="${tint}" opacity=".14"/>`;
    }
    for (const m of markers)
      body += `<path d="M${x(m)} 13v102" stroke="#ffcf8c" stroke-dasharray="2 4" opacity=".55"/>`;
    const dots = [];
    tracks.forEach(({ data, tint, dash, isolated, scale }, j) => {
      const samples = curve(data, scale || points);
      let path = '',
        begin = true;
      for (const point of samples) {
        if (point) {
          path += (begin ? 'M' : 'L') + point.join(' ');
          begin = false;
        } else begin = true;
      }
      if (j === 0 && !band && !samples.includes(null) && !isolated)
        body += `<path d="${path}L392 115H52Z" fill="url(#pf-fill-${id})"/>`;
      if (!isolated)
        body += `<path d="${path}" fill="none" stroke="${tint}" stroke-width="${j === 0 ? 2.3 : 1.8}" stroke-linecap="round" stroke-linejoin="round" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      if (isolated || points) for (const p of samples) if (p) dots.push([p, tint, 3]);
      if (Number.isFinite(tick) && samples[tick] && !scale && !points)
        dots.push([samples[tick], tint, j === 0 ? 4 : 3.4]);
    });
    if (Number.isFinite(tick)) body += `<path d="M${x(tick)} 10v106" stroke="#d0e8ef" stroke-dasharray="4 3"/>`;
    for (const [[a, b], tint, r] of dots.reverse())
      body += `<circle cx="${a}" cy="${b}" r="${r}" fill="${tint}" stroke="#0e2130" stroke-width="1.5"/>`;
    return `<svg class="pf-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${aria} · ${units}" ${role}>${body}</svg><div class="pf-legend">${tracks.map(({ name, tint, dash, isolated }) => `<span style="--pf-t:${tint}" class="${dash ? 'pf-dash' : isolated ? 'pf-isolated' : ''}">${name}</span>`).join('')}<small>${units}</small></div>`;
  }
  const terms = {
    appearance: ['식사 유래 유입', 'Meal appearance'],
    baseline: ['기초 상태로의 복귀', 'Return to baseline'],
    insulinAction: ['인슐린 작용', 'Insulin action'],
    exercise: ['활동에 의한 이용', 'Activity uptake'],
    walking: ['걷기 추가 효과', 'Additional walk effect'],
    excess: ['기저 대비 요당 손실', 'Excretion beyond basal'],
    buffer: ['저하 완충', 'Low-glucose buffer'],
    stress: ['스트레스', 'Stress'],
    release: ['분비', 'Secretion'],
    decay: ['제거', 'Clearance'],
  };
  function minute(t, k, l, m) {
    const ids = k === 'insulin' ? D.insulinTerms : D.glucoseTerms;
    const data = l.terms,
      u = unit(k);
    const scale = Math.max(0.01, ...ids.map((id) => Math.abs(data[id][m])));
    return `<h4>${t('직전 1분의 변화', 'Change over the last minute')} <span>${num(l.series[k + 'Change'][m], 3, true)} ${u}</span></h4>
  <div class="pf-terms">${ids
    .map((id) => {
      const x = data[id][m];
      const width = Math.round(((50 * Math.abs(x)) / scale) * 10) / 10;
      return `<div><span>${t(...terms[id])}</span><i><b style="background:${x > 0 ? '#ffb482' : '#78d5ff'};width:${width}%;left:${x < 0 ? 50 - width : 50}%"></b></i><strong>${num(x, 3, true)}</strong></div>`;
    })
    .join('')}</div>
  <p>${k === 'insulin' ? t('분비와 제거를 합한 모의 농도 변화입니다.', 'The net concentration change combines secretion and clearance.') : t('각 항을 더하면 지난 1분의 혈당 변화입니다. 장기별 실측값은 없습니다.', 'The terms add up to the one-minute change. These are modeled contributions to glucose.')}</p>`;
  }
  function meal(t, l, m) {
    const { mass, series } = l;
    const total = mass.consumed[m] || 1;
    const items = [
      ['stomach', t('위 잔량', 'Stomach'), mass.stomach[m]],
      ['intestine', t('소장 잔량', 'Intestine'), mass.intestine[m]],
      ['systemic', t('흡수 누계', 'Absorbed'), mass.absorbed[m]],
    ];
    return `<h4>${t('이용 가능 탄수화물', 'Available carbohydrate')}<span>${num(mass.consumed[m])} g</span></h4>
 <div class="pf-ratio">${items.map(([k, , v]) => `<i style="background:${color[k]};width:${(100 * v) / total}%"></i>`).join('')}</div>
 <div class="pf-fields">${items.map(([key, name, n]) => field(name, num(n, 2), 'g', 'style="color:' + color[key] + '"')).join('')}</div>
 ${row(t('위에서 소장으로', 'Stomach to intestine'), num(series.emptying[m], 3), 'g/min')}
 ${row(t('소장에서 흡수', 'Intestinal uptake'), num(series.uptake[m], 3), 'g/min')}
 ${row(t('혈중 유입 누계', 'Cumulative appearance'), num(mass.systemic[m], 2), 'g')}
 <p>${t('식이섬유를 뺀 탄수화물 기준입니다. 흡수량의 80%가 혈중에 도달한다고 가정합니다. 나머지의 행방은 추정하지 않습니다.', 'Carbohydrate excludes fibre. The model sends 80% of uptake to circulation and leaves the rest unassigned.')}</p>
 ${button('flux', t('실험에서 측정한 유입 속도', 'Compare with tracer study') + V.icon('more', 14), 'class="pf-link"')}`;
  }

  const trace = (t) =>
    button(
      'test-specimen',
      V.icon('lens', 18) +
        '<span>' +
        t('검체 추적 · 사구체 3D', 'Trace a specimen · 3D glomerulus') +
        '</span>' +
        V.icon('right', 16),
      'class="t75-open"',
    );
  function excretion(t, l, m) {
    const { renal: r, total: a } = l;
    return `<h4>${t('직전 1분의 포도당', 'Glucose in the last minute')}<small>mg</small></h4>
 <div class="pf-fields">${field(t('여과', 'Filtered'), num(r.filtered[m], 2))}${field(t('재흡수', 'Reabsorbed'), num(r.reabsorbed[m], 2))}${field(t('배설', 'Excreted'), num(r.excreted[m], 3))}</div>
 ${row(t('요관에 있는 양', 'In both ureters'), num(r.transitVolume[m], 2), 'mL')}
 ${row(t('방광 도착', 'Delivered to bladder'), num(r.delivered[m], 3), 'mg/min')}
 ${row(t('방광 도착 누계', 'Total delivered'), num(a.delivered[m], 2), 'mg')}
 ${row(t('신장 배설 누계', 'Total excreted'), num(a.excreted[m], 2), 'mg')}
 <p>${t('여과량에서 재흡수량을 뺀 만큼 소변에 남습니다. 방광에 도달하는 데 ' + r.settings.delay + '분이 걸린다고 가정했습니다.', 'Excretion equals filtration minus reabsorption. The assumed transit time to the bladder is ' + r.settings.delay + ' min.')}</p>
 ${trace(t)}
 ${button('settings', t('신장과 초기 상태 변경', 'Edit kidney and initial state') + V.icon('more', 14), 'class="pf-link"')}`;
  }
  function specimen(t, l, m, before) {
    const a = P.portion(l, m),
      s = a.sample;
    const { settings } = l.renal;
    const now = !!s && !before,
      volume = now ? a.residual : a.volume,
      mg = now ? a.remaining : a.mass;
    return `<h4>${s ? t('모의 검체', 'Simulated sample') : t('방광에 모인 소변', 'Bladder contents')}<span>${a.percent === null ? t('검체 없음', 'Empty') : num(a.percent, a.percent < 0.1 ? 5 : 3) + '% w/v'}</span></h4>
 ${s ? strip('when', [t('배뇨 직전', 'Before void'), t('배뇨 직후', 'After void')], Number(now)) : ''}
 <div class="pf-fields" id="pf-specimen">${field(t('방광 부피', 'Bladder'), num(volume, 1), 'mL', 'id="pf-volume"')}${field(t('방광 내 포도당', 'In bladder'), num(mg, 2), 'mg')}${field(s ? t('검체 농도', 'Sample') : t('혼합 농도', 'Mixture'), num(a.concentration, 2), 'mg/dL', 'id="pf-concentration"')}</div>
 ${s ? row(t('배뇨량', 'Voided') + ' · ' + num(s.percent, 0) + '%', num(s.ml, 1), 'mL') + row(t('배출된 포도당', 'Glucose voided'), num(s.mg, 3), 'mg') : row(t('배출한 포도당 누계', 'Voided since start'), num(l.total.released[m], 3), 'mg')}
 ${row(t('처음부터 있던 소변', 'Initial urine'), num(settings.initial, 1), 'mL')}
 <p>${t('방광에 먼저 있던 소변과 이후 유입량을 섞어 농도를 구합니다. % w/v는 소변 100 mL당 포도당 g입니다.', 'The concentration mixes initial urine with new inflow. % w/v means grams of glucose per 100 mL of urine.')}</p>
 ${trace(t)}
 ${button('settings', t('초기 소변과 신장 설정', 'Initial urine and kidney settings') + V.icon('more', 14), 'class="pf-link"')}`;
  }
  function balance(l, option, baseName) {
    const { t } = l,
      { t: m, ledger, base, key, before } = option;
    const u = unit(key),
      d = decimals(key);
    const b = base.series[key][m],
      v = ledger.series[key][m],
      a = ledger.series[key];
    const dx = v === null || b === null ? null : v - b;
    const mealKey = ['stomach', 'intestine', 'systemic'].includes(key);
    const titleText =
      key === 'bladder' && ledger.renal.samples.some((s) => s.at === m)
        ? t('배뇨 검체의 요당 농도', 'Glucose in the voided sample')
        : title(t, key, true);
    return `<div class="pf-heading"><h3>${titleText}</h3><span>${t('모의값', 'Simulated')}</span></div>
   <div class="pf-kpi"><span id="pf-reading">${value(v, key)}</span><span>${baseName} · ${short(b, key)} <b>${num(dx, d, true)}</b></span></div>
   ${plot({
     tracks: [
       { data: a, tint: palette.current, name: t('현재', 'Current') },
       { data: base.series[key], tint: palette.base, dash: true, name: baseName },
     ],
     hi: ledger.n,
     tick: m,
     units: u,
     digits: Math.min(3, d),
     aria: titleText,
     markers: ledger.renal.samples.map((s) => s.at),
     role: 'data-pf-plot="main"',
   })}
   ${mealKey ? meal(t, ledger, m) : key === 'glucose' || key === 'insulin' ? minute(t, key, ledger, m) : key === 'bladder' ? specimen(t, ledger, m, before) : excretion(t, ledger, m)}
   ${mealKey && option.unchanged ? V.btn('absorption-lab', t('소장 융모와 흡수', 'Intestinal villi and uptake'), V.icon('lens', 15) + t('소장 융모와 흡수', 'Intestinal villi and uptake') + V.icon('more', 14), 'pf-link') : ''}
   ${ledger.events.some((e) => e.kind === 'meal' && e.amount > 160) ? warning(t('한 끼 탄수화물이 160 g을 넘습니다. 실험 범위를 벗어난 가정입니다.', 'More than 160 g of carbohydrate in one meal. This is an extrapolation.')) : ''}
   ${key === 'kidney' || key === 'bladder' || key === 'transit' ? warning(t('고혈당 실험에서 배설량을 과대 추정했습니다. 이 값은 개인 검사 결과를 예측할 수 없습니다.', 'The model overestimated excretion at high glucose. It cannot predict an individual test result.')) : ''}
   <details class="pf-detail"><summary>${t('계산 검산과 한계', 'Balance checks and limits')}</summary>${checks(t, ledger)}</details>`;
  }
  function checks(t, ledger) {
    const { error: e } = ledger;
    const sci = (x) => (x < 1e-12 ? '&lt; 10⁻¹²' : x.toExponential(1));
    return `<p>${t('모든 분에서 식의 양변을 다시 비교한 최대 차이입니다. 이 수치로 생리적 정확도를 판단할 수 없습니다.', 'Maximum arithmetic discrepancy over all minutes. This check cannot establish physiological accuracy.')}</p>
 ${row(t('섭취량 − 위·소장 잔량 − 흡수량', 'Intake − gut − absorbed'), sci(e.food), 'g')}
 ${row(t('혈당 변화 − 항의 합', 'Glucose change − sum'), sci(e.glucose), 'mg/dL')}
 ${row(t('인슐린 변화 − 항의 합', 'Insulin change − sum'), sci(e.insulin), 'µU/mL')}
 ${row(t('요로 포도당 수지', 'Urinary glucose balance'), sci(e.urine), 'mg')}
 ${row(t('요로 수분 수지', 'Urinary volume balance'), sci(e.water), 'mL')}
 <p>${t('요로는 초기 방광과 요관에 있던 양에 새로 생성된 양을 더하고, 현재 남은 양과 배출량을 뺍니다.', 'For each urinary balance, initial stores and new formation equal what remains in both ureters and bladder plus all voided output.')}</p>
 ${!ledger.renal.coupled ? warning(t('이전 형식으로 저장된 상태입니다. 요당을 혈당 계산과 연동하려면 신장 설정을 적용하세요.', 'Legacy profile. Apply the kidney settings to couple urinary loss to glucose.')) : ''}`;
  }
  const settings = V.renalLabels;
  function renalFields(t, params) {
    return `<div class="pf-heading"><h3>${t('신장과 초기 상태', 'Kidney & initial state')}</h3>${button('restore', t('기본값', 'Defaults'))}</div>
 <p>${t('같은 일정에서 수치만 바꿔 보세요. 아래 미리보기는 전신에 적용하기 전까지 여기에만 남습니다.', 'Change the values on the same schedule. This preview stays here until applied.')}</p>
 <div class="pf-fields" id="pf-preview"></div>
 ${trace(t)}
 ${button('test-collection', V.icon('pulse', 18) + '<span>' + t('같은 혈당, 다른 요당', 'Same readings, different urine glucose') + '</span>' + V.icon('right', 16), 'class="t75-open"')}${Object.entries(
   settings,
 )
   .map(([id, names]) => {
     const { min, max, unit: u, step } = D.renalLimits[id];
     const name = t(...names);
     const free = id === 'concentration';
     const v = params[id] ?? 0;
     const attrs = `data-pf-renal="${id}" min="${min}" max="${max}" aria-label="${name} · ${u}" value="${v}" ${free && !(id in params) ? 'disabled' : ''}`;
     return `${free ? `<label class="pf-auto"><input id="pf-auto" type="checkbox" ${id in params ? '' : 'checked'}>${t('초기 농도를 공복 상태에서 계산', 'Use fasting balance for initial concentration')}</label>` : ''}
    <div class="pf-field"><label for="pf-${id}">${name}</label>
    <input type="range" step="${step}" ${attrs}><input type="number" id="pf-${id}" step="${id === 'delay' ? 1 : 'any'}" ${attrs} required><small>${u}</small></div>`;
   })
   .join('')}
 <div class="pf-actions">${button('revert', t('변경 취소', 'Revert'))}${button('compare', t('같은 일정으로 A/B 비교', 'Compare profiles A/B'))}</div>
 <p>${t('여과량은 절대 mL/min입니다. 역치는 포도당이 소변으로 더 빠져나오기 시작하는 가정값입니다. 미량 배설률은 재흡수 가능한 양에서 빠져나가는 비율입니다.', 'Filtration is absolute mL/min. The threshold controls additional glucose spill. The trace fraction acts on the reabsorbable amount.')}</p>
 ${warning(t('혈당과 방광 농도는 다릅니다. 생성된 소변량은 수분 섭취에 반응하지만 요당에 따른 삼투성 이뇨는 다루지 않습니다.', 'Blood and bladder concentrations differ. Urine flow responds to fluid intake. Osmotic diuresis from glucose is omitted.'))}`;
  }

  function experiment(t, fit = false) {
    const name = fit
      ? t('혈당과 유입 속도 학습법 비교', 'Compare glucose and tracer fits')
      : t('같은 혈당, 다른 유입량', 'Same glucose, different flow');
    return button(
      fit ? 'test-fit' : 'test-scale',
      V.icon('chart', 18) + '<span>' + name + '</span>' + V.icon('right', 16),
      'class="t75-open"',
    );
  }
  function learn(t, at, run, index) {
    const meals = run.events.filter((e) => e.kind === 'meal' && e.drinkRate === undefined);
    const { internal, external } = M;
    const a = external.scores,
      z = external.after_30.scores;
    const card = `${experiment(t, true)}<h4>${t('다른 사람에게도 맞을까', 'Transfer to new people')}<span>${t('평균 절대오차', 'MAE')} · mg/dL</span></h4>
 <table class="pf-models"><thead><tr><th>${t('변화량 예측', 'Forecast of change')}</th><th>${t('내부 평가', 'Internal')}</th><th>${t('외부 시험', 'External')}</th></tr></thead>
 <tbody>${[
   ['fixed', t('고정식', 'Fixed')],
   ['ridge', t('회귀 보정', 'Ridge')],
   ['kinetic', t('계수 학습', 'Fitted')],
 ]
   .map(([k, n]) => `<tr><td>${n}</td><td>${num(internal.scores[k].mae, 2)}</td><td>${num(a[k].mae, 2)}</td></tr>`)
   .join('')}</tbody></table>
 <p>${t('스탠퍼드 29명·120끼로 학습한 두 방법은 듀크대 14명·150끼의 오차를 줄이지 못했습니다. 계수 학습과 고정식의 차이는', 'Two methods trained on 120 meals from 29 people at Stanford did not lower error on 150 meals from 14 people at Duke. Fitted minus fixed was')} ${num(a.kinetic.difference, 2, true)} mg/dL (95% ${num(a.kinetic.interval[0], 2)} ~ ${num(a.kinetic.interval[1], 2, true)}).</p>
 <p>${t('30분까지 센서값을 추가한 경우의 60분 오차', '60-min MAE after a reading by 30 min')} ${num(z.kinetic.by_time[0], 2)} → ${num(z.decay.by_time[0], 2)}, ${t('120분', '120 min')} ${num(z.kinetic.by_time[1], 2)} → ${num(z.decay.by_time[1], 2)} mg/dL.</p>
 <small class="pf-credit">Hall et al. · PLOS Biology 2018 · CC BY 4.0<br>Cho et al. · BIG IDEAs Lab 1.1.3 · PhysioNet · ODC-By 1.0</small>`;
    if (!meals.length)
      return `<h3>${t('학습식과 고정식', 'Fitted vs fixed')}</h3><p>${t('전신 일정에 식사를 추가하면 그 식사의 영양성분으로 두 모델을 시험할 수 있습니다. 포도당 음료는 다른 경로로 계산합니다.', 'Add a mixed meal to the timeline to test its nutrients on both models. A glucose drink uses a separate delivery model.')}</p>${card}`;
    return `<div class="pf-heading"><h3>${t('같은 식사의 센서 예측', 'Sensor change for one meal')}</h3></div>
 <label class="pf-choice">${t('식사 선택', 'Meal')}<select id="pf-meal">${choose(
   meals.map((_, i) => i),
   index,
   (_, i) => at(run.start, meals[i].at) + ' · ' + num(meals[i].amount) + ' g ' + t('탄수화물', 'carbs'),
 )}</select></label>
 <p>${t('이 탭은 식사 성분만 가져옵니다. 08시, 72 kg, 공복 90 mg/dL, GI 65, 기본 섭취 곡선을 사용합니다. 3D 전신은 원래 일정을 유지합니다.', 'Only the nutrients are copied. The study uses 08:00, 72 kg, fasting 90 mg/dL, GI 65 and a standard intake pulse. The body keeps its own schedule.')}</p>
 <button type="button" data-w="sensor-lab" class="w-inline">${t('여러 센서값으로 예측하기', 'Forecast from several readings')} ↗</button>
 <div id="pf-learn-chart"></div>
 <label class="pf-toggle"><input type="checkbox" id="pf-use-observation">${t('30분의 가상 센서 변화량 반영', 'Add a simulated reading at 30 min')}</label>
 <label class="pf-observe" hidden><input type="range" id="pf-sensor" min="-40" max="150" value="20" aria-label="${t('식전 대비 30분 변화량', 'Change from baseline at 30 min')}"><strong id="pf-sensor-value"></strong></label>
 <div id="pf-support"></div>
 <details class="pf-detail"><summary>${t('어떤 계수를 학습했나', 'What was fitted')}</summary><p>${t('위 배출 속도 ×1.4, 인슐린 민감도 ×0.6을 선택했습니다. 둘 다 탐색 범위 끝에 걸려 개인차로 해석할 수 없습니다. 회귀 보정은 네 시점의 예측에만 더합니다.', 'The fit selected 1.4× gastric emptying and 0.6× insulin sensitivity. Both reached search bounds. They cannot identify personal physiology. Ridge affects four predictions only.')}</p></details>
 ${card}`;
  }
  function forecast(t, event, observation) {
    const res = P.study(event);
    const u = observation === null ? null : P.update(res, { minute: 30, change: observation });
    const chart = plot({
      tracks: [
        { data: res.fixed, tint: palette.current, name: t('고정', 'Fixed') },
        { data: res.kinetic, tint: palette.fit, name: t('계수 학습', 'Fitted'), dash: true },
        { data: res.ridge, tint: palette.base, name: t('회귀', 'Ridge'), scale: M.times, isolated: true },
        ...(u ? [{ data: u, tint: palette.update, name: t('센서 반영', 'Updated') }] : []),
      ],
      hi: 120,
      units: 'mg/dL',
      digits: 0,
      aria: t('식전 대비 센서 변화량 예측', 'Estimated sensor change from baseline'),
      id: 'learn',
      markers: u ? [30] : [],
    });
    const names = [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein'), t('식이섬유', 'Fibre')]
      .filter((_, i) => res.outside[i])
      .join(', ');
    const note =
      (names ? warning(t('학습 범위를 벗어난 성분', 'Outside training range') + ' · ' + names) : '') +
      (u
        ? `<p>${t('센서 예측에만 오차를 더하고 45분 시정수로 줄입니다. 장기나 요당은 바뀌지 않습니다.', 'Only the sensor forecast receives the residual, which decays with a 45-min time constant. Organ state and urine stay unchanged.')}</p>`
        : '');
    const values = [res.fixed, res.kinetic, ...(u ? [u] : [])];
    const table = `<table class="pf-models"><thead><tr><th>min</th><th>${t('고정', 'Fixed')}</th><th>${t('계수 학습', 'Fitted')}</th>${u ? '<th>' + t('센서 반영', 'Updated') + '</th>' : ''}</tr></thead>
 <tbody>${[60, 120].map((m) => `<tr><td>+${m}</td>${values.map((y) => `<td>${num(y[m], 1, true)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return { chart: chart + table, note };
  }
  function tracer(t, k) {
    const item = F.arms[k],
      m = F.model;
    const area = item.rate;
    const names = {
      BR: t('아침 식사 후 휴식', 'Breakfast, rest'),
      FE: t('공복 운동', 'Fasted exercise'),
      BE: t('아침 식사 후 운동', 'Breakfast, exercise'),
    };
    return `<h3>${t('포도당은 언제 혈액에 들어올까', 'When does glucose appear?')}</h3>
 <p>${t('배스대의 활동적인 젊은 남성 12명이 세 조건에 참여했습니다. 60분간 휴식 또는 자전거 운동을 한 뒤 포도당 75 g을 마셨습니다.', 'Twelve active young men completed three visits at Bath. Each included 60 min of rest or cycling followed by a 75 g glucose drink.')}</p>
 ${experiment(t)}
 <button type="button" data-w="appearance-lab" class="t75-open">${V.icon('lens',18)}<span>${t('75 g 음료 · 두 연구 외부 검증', '75 g drink · two external studies')}</span></button>
 ${button('test-update', V.icon('pulse', 18) + '<span>' + t('혈당 관측으로 예측 갱신 · 행동 비교', 'Update glucose and compare actions') + '</span>' + V.icon('right', 16), 'class="t75-open"')}
 <label class="pf-choice">${t('실험 조건', 'Visit')}<select id="pf-arm">${choose(Object.keys(names), k, (id) => names[id])}</select></label>
 ${plot({
   tracks: [
     { data: area.mean, name: t('추적자 추정', 'Tracer estimate'), tint: palette.current },
     { data: m.rate, name: t('고정 모형', 'Fixed model'), tint: palette.fit, dash: true },
   ],
   hi: 120,
   points: F.times,
   band: area.quartiles,
   units: 'g/min',
   digits: 2,
   aria: t('포도당 음료 유래 혈중 유입 속도', 'Drink-derived rate of appearance'),
   id: 'flux',
 })}
 <p>${t('음영은 사람별 추정치의 25~75백분위입니다. 가로축은 음료 섭취 시작 후 경과 시간입니다.', 'The shaded band spans the middle 50% of estimates. The clock starts with the drink.')}</p>
 <div class="pf-fields">${field(t('추적자 정점', 'Tracer peak'), item.peak, 'min')}${field(t('모의 정점', 'Model peak'), m.peak, 'min')}${field(t('평균 절대오차', 'MAE'), num(item.rateMAE, 3), 'g/min')}</div>
 ${row(t('2시간 유입 · 연구 보고', '2 h appearance · study'), num(item.total, 2), 'g')}
 ${row(t('2시간 유입 · 모의', '2 h appearance · model'), num(m.total, 2), 'g')}
 ${warning(t('세 조건의 평균 유입은 모두 60분에 정점이었고 계산은 100분이었습니다. 현재 모형은 이전 식사와 운동에 따른 음료 흡수 차이를 재현하지 못합니다.', 'All three group means peaked at 60 min. The model peaked at 100 and misses the effect of prior breakfast or exercise on drink appearance.'))}
 <p>${t('이 실험은 화면의 가상 인물과 독립적입니다. 혈당 곡선이 비슷해도 혈중 유입 속도에는 오차가 남을 수 있습니다.', 'This experiment is separate from the simulated person. Similar glucose curves can hide errors in timing of appearance.')}</p>
 <small class="pf-credit">Edinburgh et al. · University of Bath · 2019 · CC BY 4.0</small>`;
  }
  S.PathwayPanels = Object.freeze({
    balance,
    plot,
    renalFields,
    learn,
    forecast,
    tracer,
    title,
    short,
    num,
    value,
    unit,
    button,
    strip,
    field,
  });
})(globalThis);
