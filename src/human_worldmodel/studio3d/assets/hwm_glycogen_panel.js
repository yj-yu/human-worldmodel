/* Daily signal and independent group curves share units, never a clock.
 * Switching to a reference leaves the body, dose and hypothetical sliders alone. */
(function (S) {
  'use strict';
  const G = S.Glycogen;
  const { min, max, abs, round } = Math;
  const defaults = () => ({
    source: 'day',
    tau: G.nominal.tau,
    scale: 100,
    breakfast: 4,
    dinner: 8,
    branch: false,
    spread: false,
  });
  const fixed = (x, n = 1) => x.toFixed(n).replace('-', '−');
  const sign = (x, n = 1) => (abs(x) < 0.5 * 10 ** -n ? (0).toFixed(n) : (x > 0 ? '+' : '') + fixed(x, n));
  const unit = 'mmol/L';
  const stamp = (r) => sign(r.delta) + ' ' + unit;
  const q = (key) => ['day', 'breakfast', 'dinner'].includes(key);
  const isNano = (k) => k === 'glycogen' || k === 'chain';
  const heat = (delta) => round(40 * min(1, max(0, delta / 89))) / 40;
  function markup(t, button) {
    const row = (key, label) => `<div class="whv-row"><span>${label}</span><b id="whv-${key}"></b></div>`;
    const probe = (
      key,
      name,
      lo,
      hi,
    ) => `<label class="whg-probe" for="whv-${key}"><span>${name}</span><b id="whv-${key}Value"></b>
  <input type="range" id="whv-${key}" min="${lo}" max="${hi}" step="1"></label>`;
    return `<section id="whv-glycogen" hidden>
  <div class="whg-head">
    <strong>${t('글리코겐 변화', 'Glycogen change')}</strong>
    <select id="whv-source" aria-label="${t('모형 또는 측정 연구', 'Model or study')}">
      <option value="day">${t('가상 인체', 'My day')}</option>
      <option value="breakfast">${t('아침 · 8명', 'Breakfast · 8')}</option>
      <option value="dinner">${t('저녁 · 7명', 'Dinner · 7')}</option>
    </select>
  </div>
  <div class="whg-metric"><b id="whv-delta"></b><span>mmol/L</span><time id="whv-when"></time></div>
  <div class="whg-sub"><span id="whv-signal"></span><b id="whv-phase"></b></div>
  <div id="whv-storageChart">
    <svg viewBox="0 0 280 132" aria-hidden="true"></svg>
    <i></i>
    <input type="range" id="whv-scan" min="0" step="1" aria-label="${t('그래프 탐색', 'Inspect chart')}">
  </div>
  <div class="whg-legend"><span id="whv-kind"></span><span id="whv-compare"></span><span id="whv-means">${t('측정 평균', 'Mean')}</span></div>
  <div id="whv-model">
    <div class="whv-row whg-jump">
      ${button('hour', t('첫 식사가 끝나고 한 시간 뒤', 'One hour after the first meal'), t('식후 1시간', 'Meal +1 h'))}
      ${button('highest', t('가장 큰 변화', 'Largest change'), '<span></span>')}
      ${button('undo', t('원래 시각으로', 'Original time'), t('복귀', 'Back'))}
    </div>
    <p id="whv-domain"></p>
    ${row('change', t('지난 1분 변화', 'Last minute'))}
    ${row('uptakeTotal', t('소장 흡수 누적', 'Absorbed'))}
    ${S.WorldView.btn('detail-hepatic', t('전신에서 간 대사 지표 보기', 'Show liver response on the body'), t('전신에서 보기', 'View on body') + S.WorldView.icon('arrow', 13), 'whg-body')}
    ${row('unchanged', t('기본 모형', 'Original fit'))}
    <details id="whv-probe" open><summary>${t('저장 반응 바꾸기', 'Change response')}</summary>
      ${probe('tau', t('흡수 후 반응 시간 τ', 'Delay τ'), 30, 360)}
      ${probe('scale', t('반응 크기', 'Amplitude'), 50, 150)}
      <div class="whv-row">${button('resetProbe', t('학습값 복원', 'Restore fit'))}<span>${t('혈당·소변 유지', 'Blood and urine unchanged')}</span></div>
      <p>${t('τ는 한 번 흡수된 양에 대한 반응이 정점에 이르는 시간입니다. 한 끼의 정점은 흡수 과정에 따라 달라집니다.', 'τ sets the peak delay of an absorbed pulse. A meal takes longer as absorption continues.')}</p>
    </details>
    <div class="whv-row whg-jump">
      ${button('refStudy', t('저녁 연구 비교', 'Dinner study'))}
      ${button('tab-meal-inline', t('식후 유입', 'Meal flux'))}
    </div>
    <p>${t('간 1 L당 식전 대비 변화량입니다. 반복 식사는 단순 합산합니다. 공복 고갈, 운동 소모, 저장 한계는 반영하지 않습니다.', 'Change per litre of liver since baseline. Meals add linearly. Fasting depletion, exercise use and storage limits are unmodelled.')}</p>
  </div>
  <div id="whv-study" hidden>
    <div class="whv-row whg-jump">${button('prior', t('이전 측정', 'Previous'))}<b id="whv-sample"></b>${button('later', t('다음 측정', 'Next'))}</div>
    ${row('predicted', t('모형 변화', 'Predicted Δ'))}
    ${row('residual', t('예측 − 측정', 'Error'))}
    ${row('glycoBaseline', t('식전 평균', 'Baseline'))}
    <div class="whg-group">
      <strong id="whv-scoreTitle"></strong>
      ${row('delayError', t('저장 후 감소', 'Delayed uptake'))}
      ${row('stepError', t('흡수 누적만', 'Cumulative uptake'))}
      <p id="whv-scoreNote"></p>
    </div>
    <p id="whv-origin"></p>
    <div class="whv-row whg-jump">
      ${button('switchStudy', t('다른 연구 보기', 'Other study'), '<span></span>')}
      ${button('day', t('가상 인체', 'My day'))}
    </div>
    <p>${t('이 표는 공개 연구의 집단 평균입니다. 3D와 하단 시간축은 가상 인체에 연결되어 있습니다.', 'This chart uses published group means. The 3D view and lower timeline stay with your simulated day.')}</p>
  </div>
  <details id="whv-glycoNote"><summary>${t('색상과 측정 단위', 'Colour and units')}</summary>
    <div class="whg-scale"><span>Δ 0</span><i></i><span>+89 mmol/L</span></div>
    <p>${t('금색은 모형이 추정한 간 글리코겐 증가량에 따라 진해집니다. 아침 연구의 최대 변화인 +89에서 색이 포화됩니다. 개별 입자의 수나 크기를 추정하지 않습니다.', 'Gold encodes simulated excess, saturating at the +89 mmol/L maximum group rise in the breakfast curve. The number and size of particles are illustrative.')}</p>
    <p>${t('혈당과는 다른 농도입니다. 미배정된 흡수량의 20%에서 저장량을 빼지 않습니다. 약 100 nm의 α 입자와 약 20 nm의 β 입자는 간 조직 현미경 연구를 참고했습니다.', 'The unit refers to glycogen in liver tissue. The unassigned 20% in the gut ledger stays unchanged. The ~100 nm α and ~20 nm β sizes reflect microscopy.')}</p>
  </details>
 </section>`;
  }
  function path(y, x, yAt) {
    const stride = max(1, Math.floor(y.length / 364));
    let d = '';
    for (let i = 0; i < y.length; i += stride)
      d += (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + yAt(y[i]).toFixed(2);
    const j = y.length - 1;
    if (j % stride) d += 'L' + x(j).toFixed(2) + ' ' + yAt(y[j]).toFixed(2);
    return d;
  }
  function graph(host, chart, total, other, samples, time) {
    const points = samples || [];
    const lo = points.some((s) => s.observed < 0) ? -10 : 0;
    const maxVal = max(...total, ...other, ...points.map((s) => s.observed), 5);
    const hi = maxVal <= 10 ? Math.ceil(maxVal / 2) * 2 : Math.ceil(maxVal / 10) * 10;
    const n = total.length - 1;
    const x = (i) => 31 + (238 * i) / n,
      y = (v) => 107 - ((v - lo) * 96) / (hi - lo);
    const line = path(total, x, y);
    let svg = '';
    for (const val of [0, hi * 0.5, hi]) {
      svg += `<path d="M31 ${y(val)}H269" stroke="#354355"/><text x="25" y="${y(val) + 4}" text-anchor="end">${val}</text>`;
    }
    for (const i of [0, Math.floor(n / 2), n]) {
      const anchor = i === 0 ? 'start' : i === n ? 'end' : 'middle';
      svg += `<text x="${x(i)}" y="125" text-anchor="${anchor}">${time(i)}</text>`;
    }
    svg += `<path d="${line}L269 ${y(0)}H31Z" fill="#ffb64a19"/>
  <path d="${path(other, x, y)}" stroke="#afbad0" fill="none" stroke-dasharray="4 3" stroke-width="1.35"/>
  <path d="${line}" stroke="#ffc16c" fill="none" stroke-width="2.2"/>`;
    for (const p of points)
      svg += `<circle cx="${x(p.minute)}" cy="${y(p.observed)}" r="3.3" fill="#70e5d4" stroke="#122331" stroke-width="1"/>`;
    host.querySelector('svg').innerHTML = svg;
    chart.max = n;
    chart.dataset.axis = samples ? 'samples' : 'minutes';
  }
  function create(t, u, buttons, time, actions) {
    let cached, last, s, chartKey;
    const put = (k, v) => {
      if (u[k].textContent !== v) u[k].textContent = v;
    };
    function update(run, model) {
      if (run !== cached || s.tau !== model.tau || s.scale !== model.scale) {
        cached = run;
        s = G.trace(run, S.TractView.metabolism(run), model);
        chartKey = null;
      }
      return s;
    }
    function domain(r) {
      if (!r.meals)
        return t(
          '아직 먹은 음식이 없습니다. 식사를 추가하거나 시각을 바꿔 보세요.',
          'No meal yet. Add a meal or advance the clock.',
        );
      const notes = [];
      if (r.large)
        notes.push(t('아침 연구의 탄수화물 추정량 139 g 초과', 'Above the breakfast estimate of 139 g'));
      else if (r.small) notes.push(t('저녁 연구보다 적은 양', 'Less than the dinner dose'));
      if (r.meals > 1) notes.push(t('여러 끼의 합', 'Repeated meals'));
      if (r.early) notes.push(t('첫 식후 측정 전', 'Before the first postmeal sample'));
      if (r.late) notes.push(t('연구 기간 초과', 'Past the study horizon'));
      return notes.length ? t('실험적 추정 · ', 'Extrapolation · ') + notes.join(' · ') : '';
    }
    function cursor(minute, n, description) {
      u.storageChart.querySelector('i').style.left = (31 + (238 * minute) / n) / 2.8 + '%';
      u.scan.value = round(minute);
      u.scan.setAttribute('aria-valuetext', description);
      u.scan.title = description;
    }
    function day(c, i) {
      const r = s.read(i);
      if (chartKey !== 'day') {
        const other = s.tuned ? s.fitted : s.value.map((_, j) => s.read(j).accumulation);
        graph(u.storageChart, u.scan, s.value, other, null, time);
        chartKey = 'day';
      }
      cursor(i, s.n, time(i) + ' · ' + stamp(r));
      put('when', time(i));
      put('delta', sign(r.delta));
      put(
        'phase',
        abs(r.rate) < 0.0005
          ? t('유지', 'Stable')
          : r.rate > 0
            ? t('증가 중', 'Rising')
            : t('감소 중', 'Falling'),
      );
      u.phase.dataset.direction = r.rate > 0.0005 ? 'up' : r.rate < -0.0005 ? 'down' : 'hold';
      put('signal', t('간 1 L당 · 식전 대비', 'Change per litre of liver'));
      put('kind', s.tuned ? t('조정값', 'Tuned') : t('저장 모형', 'Model'));
      put('compare', s.tuned ? t('기본값', 'Original') : t('누적만', 'Cumulative'));
      buttons.hour.disabled = s.start === null || s.end + 60 > s.n;
      buttons.highest.disabled = s.value[s.peak] <= 0;
      buttons.highest.querySelector('span').textContent =
        s.value[s.peak] > 0 ? t('최대 ', 'Max ') + time(s.peak) : t('최대', 'Max');
      buttons.undo.disabled = c.previous === null;
      put('change', sign(r.rate, 3) + ' ' + unit);
      put('uptakeTotal', fixed(r.absorbed) + ' g');
      put('unchanged', stamp({ ...r, delta: r.fitted }));
      u.unchanged.parentElement.hidden = !s.tuned;
      const warn = domain(r);
      put('domain', warn);
      u.domain.hidden = !warn;
      u.tau.value = s.tau;
      u.scale.value = s.scale;
      put('tauValue', s.tau + t('분', ' min'));
      put('scaleValue', s.scale + '%');
      u.tau.setAttribute('aria-valuetext', u.tauValue.textContent);
      u.scale.setAttribute('aria-valuetext', u.scaleValue.textContent);
      buttons.resetProbe.disabled = !s.tuned;
    }
    function comparison(m) {
      const k = m.source,
        ref = G.study(k),
        dinner = k === 'dinner';
      const i = m[k],
        p = ref.samples[i];
      if (chartKey !== k) {
        graph(u.storageChart, u.scan, ref.model.value, ref.cumulative, ref.samples, (v) => v + t('분', 'm'));
        chartKey = k;
      }
      const stamp = '+' + round(p.minute) + t('분', ' min');
      cursor(p.minute, ref.horizon, stamp + ' · ' + sign(p.observed) + ' ' + unit);
      put('when', stamp);
      put('delta', sign(p.observed));
      put('phase', dinner ? t('별도 연구', 'Transfer') : t('학습 자료', 'Training'));
      u.phase.dataset.direction = 'study';
      put('signal', t('간 1 L당 · 실측 평균 변화', 'Mean change per litre of liver'));
      put('kind', t('모형', 'Model'));
      put('compare', t('누적만', 'Cumulative'));
      put('sample', i + 1 + ' / ' + ref.samples.length);
      put('predicted', sign(p.value) + ' ' + unit);
      put('residual', sign(p.error) + ' ' + unit);
      put('glycoBaseline', fixed(ref.baseline) + ' ' + unit);
      put(
        'scoreTitle',
        dinner
          ? t('네 구간 평균 절대오차', 'MAE · four windows')
          : t('학습 시점 평균 절대오차', 'MAE · eight fitted times'),
      );
      put('delayError', fixed(ref.mae, 2) + ' ' + unit);
      put('stepError', fixed(ref.control, 2) + ' ' + unit);
      buttons.prior.disabled = i === 0;
      buttons.later.disabled = i === ref.samples.length - 1;
      put(
        'scoreNote',
        dinner
          ? t(
              '같은 7명을 반복 측정했습니다. 16시점을 각각 비교하면 모형 오차는 ',
              'The same seven people were measured repeatedly. MAE across 16 times was ',
            ) +
              fixed(ref.pointMae, 2) +
              ' ' +
              unit +
              t('입니다.', '.')
          : t(
              '식전 값을 기준으로 이후 8개 시점에서 맞췄습니다. 외부 검증은 저녁 연구를 보세요.',
              'Fitted at eight times after baseline. The dinner study tests transfer.',
            ),
      );
      put(
        'origin',
        dinner
          ? t(
              'Krssak 등 2004 · 저녁 탄수화물 83.6 g. König 등 2012의 공개 도표 판독값을 사용했습니다.',
              'Krssak et al. 2004 · 83.6 g at dinner. Means digitized by König et al. 2012.',
            )
          : t(
              'Taylor 등 1996 · 공복 뒤 아침 824 kcal. 탄수화물은 약 139 g으로 환산했습니다.',
              'Taylor et al. 1996 · 824 kcal after fasting, about 139 g of carbohydrate.',
            ),
      );
      buttons.switchStudy.querySelector('span').textContent = dinner
        ? t('아침 연구', 'Breakfast')
        : t('저녁 연구', 'Dinner');
    }
    function describe(c, i) {
      const m = c.glycogen;
      const reference = m.source !== 'day';
      u.source.value = m.source;
      u.study.hidden = u.means.hidden = !reference;
      u.model.hidden = reference;
      u.glycogen.dataset.study = String(reference);
      if (reference) comparison(m);
      else day(c, i);
      last = m;
    }
    function slider(el, m) {
      if (el === u.source && q(el.value)) m.source = el.value;
      else if (el === u.tau || el === u.scale) m[el === u.tau ? 'tau' : 'scale'] = el.valueAsNumber;
      else if (el === u.scan) {
        if (m.source === 'day') actions.setTime(el.valueAsNumber);
        else {
          const p = G.study(m.source).samples;
          m[m.source] = p.reduce(
            (a, b, i) => (abs(el.valueAsNumber - b.minute) < abs(el.valueAsNumber - p[a].minute) ? i : a),
            0,
          );
        }
      } else return false;
      return true;
    }
    // Nonuniform times need sample-wise keyboard navigation. Pointer
    // coordinates still correspond to the actual elapsed time.
    u.scan.addEventListener('keydown', (e) => {
      if (
        !last ||
        last.source === 'day' ||
        !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      const times = G.study(last.source).samples;
      const j = last[last.source] + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1);
      u.scan.value = round(times[min(times.length - 1, max(0, j))].minute);
      u.scan.dispatchEvent(new Event('input', { bubbles: true }));
    });
    function command(k, c, i) {
      const m = c.glycogen;
      if (k === 'refStudy') m.source = 'dinner';
      else if (k === 'switchStudy') m.source = m.source === 'dinner' ? 'breakfast' : 'dinner';
      else if (k === 'day') m.source = 'day';
      else if (k === 'resetProbe') Object.assign(m, G.nominal);
      else if ((k === 'prior' || k === 'later') && m.source !== 'day') {
        const n = G.study(m.source).samples.length;
        m[m.source] = max(0, min(n - 1, m[m.source] + (k === 'later' ? 1 : -1)));
      } else if (k === 'hour' || k === 'highest') {
        if (!s || s.start === null) return false;
        const minute = k === 'hour' ? s.end + 60 : s.peak;
        if (minute > s.n) return false;
        if (c.previous === null) c.previous = i;
        actions.setTime(minute);
      } else return false;
      return true;
    }
    return { update, describe, slider, command };
  }
  S.GlycogenPanel = Object.freeze({ markup, create, defaults, stamp, sign, heat, isNano });
})(globalThis.HWMStudio);
