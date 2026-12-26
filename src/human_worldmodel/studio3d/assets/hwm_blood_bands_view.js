/* Interactive coverage and forecast ranges. The comparison at the top
 * evaluates many splits. The live estimates below use one fixed split. */
(function (S) {
  'use strict';
  const B = S.BloodBands,
    D = S.BloodBandsData;
  const pct = (x) => (100 * x).toFixed(1) + '%';
  const title = (t) => ({
    point: t('값마다', 'Each value'),
    visit: t('시점마다', 'Each update'),
    series: t('전체 경과', 'Full series'),
  });
  function markup(t, labels, choices) {
    const name = title(t);
    return `<div class="ch-line bx-tabs">
  <div class="ch-pills" role="group" aria-label="${t('혈액 곡선 보기', 'Trajectory view')}">
    <button data-bc="standard" type="button">${t('예측 곡선', 'Forecast')}</button>
    <button data-bc="bands" type="button">${t('범위 검증', 'Coverage')}</button>
  </div><span id="bx-count"></span>
 </div>
 <section id="bx-view" hidden aria-label="${t('예측 범위 검증', 'Prediction band coverage')}">
  <p id="bx-error" role="alert" hidden></p>
  <div class="ch-line bx-heading"><h3>${t('18개 모두 범위에 든 비율', 'Coverage of all 18 forecasts')}</h3>
    <select id="bx-method" aria-label="${t('예측 방법', 'Forecast method')}">${S.BloodCurve.methods.map((k) => `<option value="${k}">${choices[k]}</option>`).join('')}</select>
  </div>
  <div id="bx-cards" role="group" aria-label="${t('80% 범위를 정하는 기준', 'Scope of 80% calibration')}">
    ${B.scopes
      .map(
        (
          k,
        ) => `<button type="button" data-bx="${k}"><span>${name[k]}</span><strong id="bx-rate-${k}"></strong>
       <i aria-hidden="true"><i id="bx-bar-${k}"></i></i></button>`,
      )
      .join('')}
  </div>
  <p id="bx-target"></p>
  <div id="bx-score"></div>
  <div id="bx-inspect">
   <div class="ch-line bx-picker">
    <div class="ch-pills" role="group" aria-label="${t('지표', 'Marker')}">
     ${labels.map((label, j) => `<button data-bx-marker="${j}" type="button">${label}</button>`).join('')}
    </div>
    <select id="bx-select" aria-label="${t('예측한 시점과 검사 시점', 'Issue and target time')}"></select>
   </div>
   <div class="bx-chart">
    <div class="ch-line bx-legend"><span id="bx-unit"></span>
     <span><i></i>${t('예측', 'Forecast')}</span><span><i></i>${t('80% 범위', '80% band')}</span>
     <span id="bx-known"><i></i>${t('예시값', 'Example')}</span></div>
    <svg id="bx-plot" role="img" aria-label="${t('발행 시점과 검사 시점에 따른 예측 구간', 'Intervals by issue and target time')}"></svg>
    <div id="bx-focus" aria-live="polite" aria-atomic="true">
     <div><span>${t('예측', 'Forecast')}</span><strong id="bx-estimate"></strong></div>
     <div><span id="bx-name"></span><strong id="bx-range"></strong></div>
     <div id="bx-observation"><span id="bx-caption"></span><strong id="bx-value"></strong></div>
    </div>
   </div>
   <p id="bx-tally"></p>
   <p id="bx-off" hidden>${t('분홍색 화살표는 눈금 밖의 값을 가리킵니다.', 'Pink arrows mark values outside the scale.')}</p>
  </div>
  <details class="bc-about">
   <summary>${t('어떻게 검증했나요?', 'How was coverage evaluated?')}</summary>
   <p>${t('75 g 포도당 검사에서 세 지표의 이후 값을 30분에 9개, 60분에 6개, 90분에 3개 예측합니다. 120분 혈당 하나가 세 번의 예측을 검증합니다.', 'After a 75 g glucose drink the models issue 9 forecasts at 30 min, 6 at 60 and 3 at 90. The same 120 min glucose reading tests three forecasts.')}</p>
   <p id="bx-detail"></p>
   <p>${t('위의 비율은 91명을 한 번에 한 명씩 빼고 학습 60명과 범위 보정 30명을 나눠 시험한 결과입니다. 같은 참가자를 24가지 분할에서 반복했습니다. 상한과 하한의 비율은 기하평균입니다.', 'The rates above come from leaving one of 91 people out at a time, fitting on 60 and calibrating on 30. The same people appear in 24 permutations. The upper to lower ratio is a geometric mean.')}</p>
   <p>${t('그래프는 한 가지 분할에서 60명으로 예측을 학습했습니다. 남은 31명의 보정 오차 중 26번째 작은 값을 씁니다. 상한과 하한은 학습 오차로 표준화한 로그 오차를 기준으로 정했습니다.', 'The chart uses one fit on 60 people. Its bands use the 26th smallest of 31 calibration scores. Scores are absolute log errors divided by training error scales.')}</p>
   <p>${t('같은 조건에서 뽑은 새 참가자에 대한 집단 목표입니다. 특정 개인이나 집단의 결과를 보장할 수 없습니다. 집에서 먹은 음식, 연속혈당이나 진료에는 적용할 수 없습니다.', 'The target assumes exchangeable people under the same protocol. Individual and subgroup coverage may vary. Do not use for meals, continuous sensors or clinical care.')}</p>
   <p>${D.credit}</p>
  </details>
 </section>`;
  }
  function plot(svg, t, points, scope, active) {
    const w = Math.round(svg.getBoundingClientRect().width);
    if (w < 120) return;
    const height = points.length < 4 ? 39 : 29;
    const left = w < 360 ? 68 : 87,
      right = w - 16,
      top = 7,
      bottom = top + height * points.length;
    const h = bottom + 27;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.style.height = h + 'px';
    const bounds = [];
    for (const p of points) {
      // Keep the scale identical across coverage rules. Never rescale a
      // forecast after revealing a synthetic later value.
      const { lo, hi } = p.limits.series;
      bounds.push(Math.log(lo), Math.log(hi));
    }
    const a = Math.min(...bounds),
      b = Math.max(...bounds),
      span = Math.max(0.14, b - a),
      mid = (a + b) / 2;
    const x = (v) => left + (right - left) * (0.5 + (Math.log(v) - mid) / (span * 1.18));
    const text = (px, py, c, s, anchor = 'middle') =>
      `<text x="${px}" y="${py}" fill="${c}" text-anchor="${anchor}">${s}</text>`;
    const stroke = (x1, y1, x2, y2, c, d = 1) =>
      `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${d}" stroke-linecap="round"/>`;
    let html = '';
    // A small set of ticks in original units on a logarithmic axis.
    const count = Math.min(6, Math.max(2, Math.floor((right - left) / 69)));
    for (let i = 0; i <= count; i++) {
      const xx = left + ((right - left) * i) / count;
      const value = Math.exp(mid + (i / count - 0.5) * 1.18 * span);
      const align = i === 0 ? 'start' : i === count ? 'end' : 'middle';
      html +=
        stroke(xx, top + 1, xx, bottom, '#263c4a') +
        text(xx, bottom + 17, '#acc5d8', S.BloodCurveView.fmt(value), align);
    }
    const mint = '#78e3d7',
      white = '#f1fbff',
      yellow = '#ffcf84',
      rose = '#ffa7c2';
    for (const [i, p] of points.entries()) {
      const y = top + (i + 0.5) * height,
        { lo, hi } = p.limits[scope],
        loX = x(lo),
        hiX = x(hi);
      const selected = p.index === active,
        ink = selected ? mint : '#83b2c8';
      html += `<g data-bx-pick="${p.index}"><rect x="0" y="${y - height / 2 + 1}" width="${w}" height="${height - 2}" rx="6" fill="${selected ? '#73e3df19' : 'transparent'}"/>`;
      if (i && points[i - 1].origin !== p.origin)
        html += stroke(1, y - height / 2, w - 1, y - height / 2, '#385064');
      html += text(5, y + 4, selected ? white : '#b9cbdb', p.origin + ' → ' + p.at, 'start');
      html += stroke(loX, y, hiX, y, ink, selected ? 4 : 2.5);
      for (const u of [loX, hiX]) html += stroke(u, y - 4.5, u, y + 4.5, ink, 1.6);
      html += `<circle cx="${x(p.value)}" cy="${y}" r="${selected ? 5 : 4}" fill="${yellow}" stroke="#192832" stroke-width="1.4"/>`;
      if (p.observation !== null) {
        const ox = x(p.observation),
          v = Math.max(left, Math.min(right, ox));
        const lift = Math.abs(ox - x(p.value)) < 8 ? 7.5 : 0;
        const d =
          ox < left
            ? `M${v + 4} ${y - 5}l-7 5 7 5Z`
            : ox > right
              ? `M${v - 4} ${y - 5}l7 5 -7 5Z`
              : `M${v} ${y - 6 - lift}l5 6 -5 6 -5 -6Z`;
        html += `<path d="${d}" fill="${rose}" stroke="#1d1425" stroke-width="1.3"/>`;
      }
      html += '</g>';
    }
    svg.innerHTML = html;
    const offScale = points.some(
      (p) => p.observation != null && (x(p.observation) < left || x(p.observation) > right),
    );
    svg.closest('#bx-view').querySelector('#bx-off').hidden = !offScale;
    svg.setAttribute(
      'aria-label',
      t('예측 시점에서 검사 시점으로, 분. 로그 눈금. ', 'Forecast to draw in minutes. Log scale. ') +
        points
          .map(
            (p) =>
              p.origin +
              ' → ' +
              p.at +
              ' ' +
              S.BloodCurveView.fmt(p.limits[scope].lo) +
              '–' +
              S.BloodCurveView.fmt(p.limits[scope].hi),
          )
          .join(', '),
    );
  }
  function create(view, t, update) {
    const section = view.querySelector('#bx-view');
    const el = (k) => view.querySelector('#bx-' + k);
    const method = el('method'),
      svg = el('plot'),
      select = el('select');
    const fmt = S.BloodCurveView.fmt;
    let scope = 'series',
      active = -1,
      marker = -1,
      issued = -1,
      points = [],
      run;
    const label = title(t);
    function reset() {
      method.value = 'joint';
      scope = 'series';
      active = -1;
    }
    function redraw() {
      if (section.hidden || !run) return;
      plot(svg, t, points, scope, active);
    }
    const watch = new ResizeObserver(redraw);
    watch.observe(svg);
    function choose(index) {
      const p = points.find((v) => v.index === index) ?? points.at(-1);
      if (!p) return;
      active = p.index;
      select.value = String(active);
      section.dataset.pick = String(active);
      const band = p.limits[scope];
      el('estimate').textContent = fmt(p.value);
      el('name').textContent = label[scope] + t(' · 범위', ' · range');
      el('range').textContent = fmt(band.lo) + ' – ' + fmt(band.hi);
      el('caption').textContent = band.hit ? t('예시 · 범위 내', 'Inside') : t('예시 · 범위 밖', 'Outside');
      el('value').textContent = fmt(p.observation);
      el('observation').hidden = p.observation == null;
      el('observation').dataset.hit = String(band.hit);
      redraw();
    }
    function coverage(stats, time) {
      for (const key of B.scopes) {
        const btn = section.querySelector('[data-bx="' + key + '"]');
        const x = stats[key].series_coverage;
        el('rate-' + key).textContent = pct(x);
        el('bar-' + key).style.width = pct(x);
        btn.setAttribute('aria-pressed', String(scope === key));
      }
      const rule = stats[scope];
      const text = {
        point: t(
          '예측값 하나씩 따로 80% 범위를 정합니다.',
          'Calibrate an 80% interval for each value separately.',
        ),
        visit: t(
          '같은 시점의 예측을 한 묶음으로 80% 범위를 정합니다.',
          'Target 80% for all forecasts from one update at a time.',
        ),
        series: t(
          '18개를 한꺼번에 담는 비율 80%를 목표로 합니다.',
          'Target 80% for all 18 forecasts across three updates.',
        ),
      };
      el('target').textContent = text[scope];
      const metrics = [
        [t('개별 값 포함', 'Per value'), pct(rule.point_coverage)],
        [time + t('분 묶음', ' min block'), pct(rule.visit_coverage[time / 30 - 1])],
        [t('상한 / 하한', 'Upper / lower'), rule.upper_over_lower.toFixed(2) + '×'],
      ];
      el('score').innerHTML = metrics.map(([name, v]) => `<span>${name}<b>${v}</b></span>`).join('');
      el('detail').textContent =
        t(
          '선택한 기준에서 30 · 60 · 90분별 예측을 모두 담은 비율은 ',
          'At 30, 60 and 90 min, coverage of all predictions issued together was ',
        ) +
        rule.visit_coverage.map(pct).join(' / ') +
        t(
          '입니다. 분할에 따라 18개 전체 포함률은 ',
          ' respectively. Across splits, full coverage ranged from ',
        ) +
        rule.series_split_range.map(pct).join(' – ') +
        t('였습니다.', '.');
    }
    function render(state, base, j, message) {
      el('error').textContent = message;
      el('error').hidden = !!state;
      el('inspect').hidden = !state;
      if (!state) {
        run = null;
        points = [];
      }
      for (const k of [0, 1, 2])
        section.querySelector('[data-bx-marker="' + k + '"]').setAttribute('aria-pressed', String(k === j));
      section.dataset.scope = scope;
      section.dataset.method = method.value;
      coverage(D.results[base][method.value], Number(view.dataset.origin));
      if (!state) return;
      run = B.forecast(state.raw, base, method.value, state.answers);
      if (issued !== run.latest || marker !== j) {
        const offset = run.latest === issued ? active - marker : -1;
        marker = j;
        issued = run.latest;
        active = offset < 0 ? -1 : offset + j;
        select.replaceChildren(
          ...run.points
            .filter((v) => v.j === j)
            .map((p) => new Option(p.origin + ' → ' + p.at + t('분', ' min'), p.index)),
        );
      }
      points = run.points.filter((p) => p.j === j);
      el('unit').textContent = D.units[j] + t(' · 로그 눈금', ' · log scale');
      const known = run.points.filter((p) => p.observation != null);
      el('known').hidden = !known.length;
      const hit = known.filter((p) => p.limits[scope].hit).length;
      el('tally').textContent =
        t('예측 ', 'Forecasts ') +
        run.points.length +
        '/18 · ' +
        (known.length
          ? t('비교 가능한 예시 중 ', 'Inside for this example ') +
            hit +
            '/' +
            known.length +
            t('개 포함', '')
          : t(
              '이후 예시를 열면 범위 안에 든 값을 셉니다.',
              'Reveal later draws to count how many fall inside.',
            ));
      choose(active);
    }
    section.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-bx-pick]')?.dataset.bxPick;
      if (pick != null) return choose(+pick);
      const rule = e.target.closest('[data-bx]')?.dataset.bx;
      if (!B.scopes.includes(rule)) return;
      scope = rule;
      update();
    });
    select.addEventListener('change', () => choose(+select.value));
    method.addEventListener('change', update);
    return {
      render,
      reset,
      dispose: () => watch.disconnect(),
      csv: (state, base) => B.csv(state.raw, base, method.value, scope, state.answers),
    };
  }
  S.BloodBandsView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
