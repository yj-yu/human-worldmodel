/* The last bite is time zero here. The paired scene can also rewind
 * into the shared meal, which precedes the plotted window. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeComposer,
    Q = S.HomeWalkStudy,
    V = S.WorldView;
  const ids = ['a', 'b', 'rest'];
  const colors = ['#ffca84', '#7ff0d1', '#c7d2e2'];
  const fmt = (v, n = 1, sign = false) =>
    Number.isFinite(v)
      ? (sign && v > 0 && v.toFixed(n) * 1 > 0 ? '+' : '') +
        (Math.abs(v) < 0.5 * 10 ** -n ? 0 : v).toFixed(n).replace('-', '−')
      : '—';
  const label = (i, t) => (i === 2 ? t('휴식', 'Rest') : i ? 'B' : 'A');
  function markup(t) {
    const slider = (key, name, lo, hi, value) => `<label class="wt-range wt-${key}"><span>${name}</span>
      <input type="range" min="${lo}" max="${hi}" step="1" value="${value}" id="wt-${key}">
      <output for="wt-${key}" id="wt-${key}-out"></output></label>`;
    return `<section id="hm-wt">
      <div class="wt-meal">
        <label class="wt-food">${V.icon('meal', 17)}<select id="wt-food" aria-label="${t('음식 선택', 'Choose food')}"><option value="">${t('음식', 'Food')}</option>${S.Foods.labels.map((key) => `<option value="${key}">${t(...S.Foods.record(key).name)}</option>`).join('')}</select></label>
        <input type="text" id="wt-text" maxlength="320" aria-label="${t('한 끼 식사 문장', 'One meal')}">
      </div>
      <small id="wt-summary" role="status"></small>
      <div class="wt-time">
       ${slider('a', t('A 출발', 'Start A'), 0, 90, 0)}
       ${slider('b', t('B 출발', 'Start B'), 0, 90, 30)}
       ${slider('duration', t('걷기', 'Walk'), 1, 30, 10)}
      </div>
      <div id="wt-output" hidden>
        <div class="wt-heading"><select id="wt-metric" aria-label="${t('비교 지표', 'Measure')}">${C.metrics.map(([k, ko, en]) => `<option value="${k}">${t(ko, en)}</option>`).join('')}</select>
         <button type="button" id="wt-mode" aria-pressed="true">${t('휴식과 차이', 'vs rest')}</button>
         <small id="wt-unit"></small>
        </div>
        <div id="wt-plot">
          <svg viewBox="0 0 342 147" aria-hidden="true" id="wt-series"></svg>
          <input id="wt-minute" type="range" min="0" max="120" step="1" value="5" aria-label="${t('식사를 마치고 지난 시간 (분)', 'Minutes since the last bite')}">
        </div>
        <div class="wt-readout">
          <b id="wt-clock"></b>${ids.map((id, i) => `<span class="wt-${id}">${label(i, t)}</span>`).join('')}
          <span>${t('현재 값', 'At cursor')}</span>${ids.map((id) => `<strong id="wt-now-${id}" class="wt-${id}"></strong>`).join('')}
          <span>${t('120분 평균', '120 min mean')}</span>${ids.map((id) => `<span id="wt-mean-${id}"></span>`).join('')}
          <span>${t('평균 − 휴식', 'Mean vs rest')}</span>${ids.map((id) => `<span class="wt-${id}" id="wt-delta-${id}"></span>`).join('')}
        </div>
        <small id="wt-foot"></small>
        <div class="wt-buttons">
          <button type="button" id="wt-pair">${V.icon('film', 16)}${t('나란히 보기', 'Side by side')}</button>
          <button type="button" id="wt-csv" aria-label="${t('세 경로 CSV 저장', 'Save three paths as CSV')}">${V.icon('folder', 15)}CSV</button>
        </div>
        <details id="wt-study"><summary>${t('연구와 비교한 혈당 오차', 'Glucose error in a published study')}</summary>
          <p>${t('Solomon 등(2020)의 16명 보행군. 10분간 식사한 뒤 시속 5.6 km로 30분 걸었다고 두고 논문의 두 조건을 별도로 재현했습니다. 표는 첫입부터 2시간 동안 휴식과 비교한 평균 혈당 차이입니다. 단위는 mg/dL입니다.', 'Separate replay of Solomon et al. (2020), walking group of 16. We modelled a 10 min meal and a 30 min walk at 5.6 km/h. Mean glucose differences vs rest over 2 h from the first bite, in mg/dL.')}</p>
          <table><thead><tr><th>${t('출발', 'Start')}</th><th>${t('센서 근사', 'CGM ≈')}</th><th>${t('모델', 'Model')}</th><th>${t('오차', 'Error')}</th></tr></thead><tbody id="wt-research"></tbody></table>
          <p>${t('센서 값은 논문 그림에서 읽은 근삿값입니다. 위 그래프는 선택한 식사를 마친 뒤부터 시속 4.5 km로 집 안을 걷는 별도 모의실험입니다. 개인별 권장 시각을 정할 수 없습니다.', 'Sensor estimates are approximate readings from the figure. The chart above starts at your selected last bite and uses 4.5 km/h in the apartment. It cannot determine a personal walking schedule.')}</p>
          <cite lang="en">Solomon et al. (2020). Immediate post-breakfast physical activity improves interstitial postprandial glycemia: a comparison of different activity-meal timings. DOI 10.1007/s00424-019-02300-4</cite>
        </details>
        <div class="wt-buttons wt-apply">${ids
          .slice(0, 2)
          .map(
            (key, i) =>
              `<button type="button" id="wt-use-${key}">${label(i, t)} ${t('일정 확인', '· Review plan')}</button>`,
          )
          .join('')}</div>
      </div>
    </section>`;
  }

  const x = (m) => 48 + (284 * m) / 120;
  function series(rows, delta, arms, duration, digits, t) {
    const v = rows.map((q) => (delta ? q.difference : q.series));
    const valid = v.flat().filter(Number.isFinite);
    if (!valid.length) return { chart: '', dots: () => '' };
    let lo = Math.min(...valid),
      hi = Math.max(...valid);
    const pad = Math.max(10 ** -digits, 0.08 * (hi - lo));
    lo -= pad;
    hi += pad;
    const y = (n) => 8 + (84 * (hi - n)) / (hi - lo);
    const ticks = [0, 30, 60, 90, 120];
    const mid = delta && hi > 0 && lo < 0 && y(0) > 23 && y(0) < 79 ? 0 : (lo + hi) * 0.5;
    const lines = [hi, mid, lo]
      .map(
        (n) =>
          `<path d="M48 ${y(n)}H332" stroke="#c9ddfd25"/><text x="42" y="${y(n) + 3}" text-anchor="end">${fmt(n, digits)}</text>`,
      )
      .join('');
    const grid = ticks
      .map(
        (n) =>
          `<path d="M${x(n)} 8V126" stroke="#c9ddfd17"/><text x="${x(n)}" y="142" text-anchor="middle">${n}</text>`,
      )
      .join('');
    const curve = (i) => {
      let d = '',
        connected = false;
      v[i].forEach((n, m) => {
        if (Number.isFinite(n)) {
          d += (connected ? 'L' : 'M') + x(m).toFixed(2) + ' ' + y(n).toFixed(2);
          connected = true;
        } else connected = false;
      });
      return `<path d="${d}" fill="none" stroke="${colors[i]}" stroke-width="${i === 2 ? 1.1 : 1.9}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${i === 2 ? '3 4' : i ? 'none' : '6 3'}"/>`;
    };
    const spans = arms
      .slice(0, 2)
      .map(({ label, delay }, i) => {
        const h = 108 + 13 * i;
        return `<text x="42" y="${h + 3}" text-anchor="end" fill="${colors[i]}">${label}</text>
       <path d="M48 ${h}H332" stroke="#e0edf018" stroke-width="6"/>
       <path d="M${x(delay)} ${h}H${x(delay + duration)}" stroke="${colors[i]}" stroke-width="6"/>`;
      })
      .join('');
    function dots(minute) {
      const px = x(minute);
      const dots = [2, 0, 1]
        .map((i) =>
          Number.isFinite(v[i][minute])
            ? `<circle cx="${px}" cy="${y(v[i][minute])}" r="${i === 2 ? 2.9 : 3.6}" stroke="#12202e" stroke-width="1.35" fill="${colors[i]}"/>`
            : '',
        )
        .join('');
      return `<path d="M${px} 3V126" stroke="#ecfaff" stroke-width="1.2"/><circle cx="${px}" cy="126" r="3" fill="#ecfaff"/>${dots}`;
    }
    const chart =
      lines +
      grid +
      [2, 1, 0].map(curve).join('') +
      spans +
      `<text x="33" y="142" text-anchor="end">${t('분', 'min')}</text><g id="wt-dots"></g>`;
    return { chart, dots };
  }

  function mount(host, { record, player, l, initial, save, compare, review, largeMeal, errorText }) {
    const { t } = l;
    const el = (id) => host.querySelector('#wt-' + id);
    const write = (key, v) => {
      el(key).textContent = v;
    };
    const text = el('text');
    text.value = initial || C.phrase('food-pie', t);
    let source = null,
      current = null,
      cursor = null,
      job = 0,
      timer = null;
    const minutes = (n) => n + t('분', ' min');
    function locate(at) {
      const m = Number(el('minute').value);
      if (m !== at) el('minute').value = at;
      cursor?.(at);
    }
    function chart() {
      if (!current) return;
      const key = el('metric').value;
      const [, , , unit, precision] = C.metrics.find(([k]) => key === k);
      const delta = el('mode').getAttribute('aria-pressed') === 'true';
      const rows = Q.traces(current, key);
      const digits = key === 'urinePct' ? 6 : Math.max(2, precision);
      const { start, duration, arms } = current;
      const plot = series(rows, delta, arms, duration, delta ? digits : Math.max(precision, 1), t);
      write('unit', unit);
      el('series').innerHTML = plot.chart;
      for (const [i, id] of ids.entries()) {
        write('mean-' + id, fmt(rows[i].mean, digits));
        write('delta-' + id, i === 2 ? '—' : fmt(rows[i].contrast, digits, true));
      }
      cursor = (minute) => {
        host.dataset.minute = minute;
        write('clock', l.at(start.start, start.at + minute) + ' · +' + minutes(minute));
        const dots = el('dots');
        if (dots) dots.innerHTML = plot.dots(minute);
        for (const [i, id] of ids.entries()) write('now-' + id, fmt(rows[i].series[minute], precision));
        const mode = arms
          .slice(0, 2)
          .map(
            ({ label, delay }) =>
              label +
              ' ' +
              (minute >= delay && minute < delay + duration ? t('걷기', 'walking') : t('휴식', 'rest')),
          )
          .join(' · ');
        write(
          'foot',
          mode +
            '　' +
            t(
              '가상 수치 · 개인별 권장 시각을 뜻하지 않습니다.',
              'Simulation · No personal timing recommendation.',
            ),
        );
        el('minute').setAttribute('aria-valuetext', '+' + minutes(minute) + ' · ' + mode);
      };
      locate(Number(el('minute').value));
    }
    function research() {
      const values = S.WalkTransfer.sensor.mean;
      const exp = record.day.person.walkGlucose;
      const predicted = exp ? values.quick : values.timed;
      el('research').innerHTML = values.observed
        .map(
          (v, i) =>
            `<tr><td>${i ? t('30분 후', '+30 min') : t('식사 직후', 'After meal')}</td><td>${fmt(v, 2)}</td><td>${fmt(predicted.model[i], 2)}</td><td>${fmt(predicted.residual[i], 2, true)}</td></tr>`,
        )
        .join('');
    }

    function controls() {
      for (const key of ['a', 'b', 'duration']) {
        const n = Number(el(key).value);
        write(
          key + '-out',
          key === 'duration'
            ? minutes(n) + ' · ' + n * S.HomeDay.strideMinute + ' m'
            : n
              ? '+' + minutes(n)
              : t('식사 직후', 'At last bite'),
        );
      }
    }
    function fail(error) {
      current = cursor = null;
      host.dataset.state = 'error';
      el('output').hidden = true;
      write('summary', errorText(error));
    }
    function project() {
      try {
        const a = Number(el('a').value),
          b = Number(el('b').value),
          n = Number(el('duration').value);
        const result = Q.study(source, a, b, n);
        const { start } = result;
        const flag = largeMeal(source.base.start, source.base.result.jobs)
          ? t(' · 큰 식사, 검증 범위 밖', ' · Large serving outside validation')
          : '';
        const model = start.person.walkGlucose ? t(' · 초반 반응 실험', ' · Early response enabled') : '';
        write(
          'summary',
          t('마지막 한입 ', 'Last bite ') +
            l.at(start.start, start.at) +
            ' · ' +
            t('탄수화물 ', 'Carbs ') +
            fmt(source.food.amount, 1) +
            ' g · 4.5 km/h' +
            model +
            flag,
        );
        current = result;
        host.dataset.state = 'ready';
        host.dataset.schedule = [a, b, n].join('-');
        el('output').hidden = false;
        chart();
      } catch (error) {
        fail(error);
      }
    }
    async function load(id) {
      try {
        const next = await Q.meal(text.value.trim(), record, player);
        if (!host.isConnected || id !== job) return;
        source = next;
        project();
      } catch (error) {
        if (id === job && host.isConnected) fail(error);
      }
    }
    function schedule(refresh = false, ms = 75) {
      clearTimeout(timer);
      if (refresh) source = null;
      current = cursor = null;
      controls();
      const id = ++job;
      host.dataset.state = 'reading';
      delete host.dataset.schedule;
      write('summary', t('같은 식사에서 계산 중…', 'Calculating from the same meal…'));
      timer = setTimeout(() => {
        if (!host.isConnected || job !== id) return;
        if (source) project();
        else load(id);
      }, ms);
    }
    function action(fn) {
      if (!current) return;
      try {
        fn(current);
      } catch (e) {
        write('summary', errorText(e));
      }
    }
    el('food').onchange = () => {
      if (!el('food').value) return;
      text.value = C.phrase('food-' + el('food').value, t);
      el('food').value = '';
      schedule(true, 0);
    };
    for (const id of ['a', 'b', 'duration']) el(id).oninput = () => schedule();
    text.oninput = () => schedule(true, 260);
    text.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        schedule(true, 0);
      }
    };
    el('metric').onchange = chart;
    el('mode').onclick = () => {
      const node = el('mode');
      node.setAttribute('aria-pressed', String(node.getAttribute('aria-pressed') !== 'true'));
      chart();
    };
    el('minute').oninput = () => locate(Number(el('minute').value));
    el('csv').onclick = () =>
      action((result) =>
        save(new Blob([Q.csv(result)], { type: 'text/csv;charset=utf-8' }), 'meal-walk-timing.csv'),
      );
    for (const [i, key] of ['a', 'b'].entries())
      el('use-' + key).onclick = () => action((result) => review(result.arms[i].jobs));
    el('pair').onclick = () =>
      action((result) => {
        const offset = result.source.base.length;
        const at = offset + Number(el('minute').value);
        const pair = Q.pair(result);
        for (const [i, { plan }] of pair.items.entries()) {
          const start = result.start.at + result.arms[i].delay;
          const clock = (n) => l.at(result.start.start, n);
          plan.text =
            clock(start) +
            ' – ' +
            clock(start + result.duration) +
            ' ' +
            t('산책', 'walk') +
            ' · ' +
            plan.text;
        }
        compare(pair, el('metric').value, at, (metric, minute) => {
          el('metric').value = metric;
          el('minute').value = Math.max(0, minute - offset);
          chart();
        });
      });
    research();
    schedule(false, 0);
  }
  S.HomeWalkStudyView = Object.freeze({ markup, mount });
})(globalThis);
