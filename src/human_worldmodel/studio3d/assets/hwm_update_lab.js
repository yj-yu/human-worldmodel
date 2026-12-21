/* Observation editor and forward-only glucose forecasts. All values
 * are changes from the reading at drink onset. See GLUCOSE_UPDATE.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    R = S.UpdateReplay;
  const amber = '#ffbc75',
    mint = '#6df3d2',
    violet = '#c2acff',
    blue = '#79b6df';
  const fixed = (n, d = 1) => (Math.abs(n) < 0.5 * 10 ** -d ? (0).toFixed(d) : n.toFixed(d));
  const signed = (n, d = 1) => (Math.abs(n) < 0.5 * 10 ** -d ? '' : n > 0 ? '+' : '−') + fixed(Math.abs(n), d);
  const ctrl = (k, content, label = '') =>
    `<button type="button" data-gup="${k}" ${label ? `aria-label="${label}" title="${label}"` : ''}>${content}</button>`;
  function editor(t) {
    return `<section id="gup-form" hidden>
    <div class="gup-title"><div><b>${t('시작 대비 혈당 변화', 'Change since first sip')}</b><span>${t('가상 관측', 'Simulated readings')}</span></div>
     <div>${ctrl('add', V.icon('add', 14) + '<span>' + t('관측 추가', 'Add reading') + '</span>')}${ctrl('reset', t('초기화', 'Reset'))}</div>
    </div>
    <div id="gup-rows"></div>
    <p id="gup-invalid" role="alert" hidden></p>
   </section>`;
  }
  function settings(t) {
    return `<div id="gup-settings" hidden>
   <button type="button" data-t75="transfer">${V.icon('pair', 17)}<span>${t('다른 행동으로 3D 비교', 'Compare actions in 3D')}</span>${V.icon('right', 15)}</button>
   <label>${t('학습 대상', 'Training targets')}<select id="gup-method">
    <option value="joint">${t('혈당과 유입 속도', 'Glucose + rate')}</option>
    <option value="glucose">${t('혈당만', 'Glucose only')}</option>
   </select></label>
   <label>${t('오차 가정', 'Error scale')}<select id="gup-noise">
    ${[7.5, 15, 30].map((n) => `<option value="${n}" ${n === 15 ? 'selected' : ''}>${n} mg/dL</option>`).join('')}
   </select></label>
   <p>${t('작게 잡을수록 관측과 가까운 경로에 무게를 더 줍니다.', 'A smaller scale gives more weight to paths near the readings.')}</p>
   </div>`;
  }
  function row(t, at, delta) {
    const name = t('시작 혈당에서 달라진 양', 'Change from baseline') + ' · mg/dL';
    return `<div class="gup-row">
    <button type="button" data-gup="seek" aria-label="${t('이 관측 시각으로 이동', 'Jump to reading')}" title="${t('이 관측 시각으로 이동', 'Jump to reading')}">${V.icon('clock', 16)}</button>
    <label><input type="number" data-gup-at required min="1" max="119" step="1" value="${at}" aria-label="${t('관측 시각, 분', 'Reading time in minutes')}"> min</label>
    <input type="range" min="-60" max="200" step="0.1" value="${delta}" aria-label="${name}">
    <label><input type="number" data-gup-delta required min="-60" max="200" step="0.1" value="${delta}" aria-label="${name}"> mg/dL</label>
    ${ctrl('delete', V.icon('close', 15), t('관측 삭제', 'Remove reading'))}
   </div>`;
  }
  function more(t) {
    const d = S.UpdateData,
      labels = {
        mean: t('학습 평균', 'Training mean'),
        linear: t('선형 보정', 'Linear update'),
        joint_prior: t('공동 · 관측 전', 'Joint · prior'),
        first_only: t('공동 · 첫 관측만', 'Joint · first only'),
        joint: t('공동 · 갱신', 'Joint · updated'),
        glucose: t('혈당만 학습 · 갱신', 'Glucose only · updated'),
        mismatched: t('타인 관측', 'Mismatched'),
      };
    const f = (n, p = 2) => (n === undefined ? '—' : fixed(n, p));
    const body = Object.entries(labels)
      .map(
        ([k, label]) =>
          `<tr data-gup-score="${k}"><td>${label}</td>${[d.after30, d.after60].map((r) => `<td>${f(r.glucose[k])}</td><td>${f(r.rate[k], 4)}</td>`).join('')}<td>${f(d.external[k])}</td></tr>`,
      )
      .join('');
    return `<div id="gup-more" hidden>
    <details class="gup-evidence">
     <summary>${t('실제 관측으로 검증한 결과 · 배스대 12명, 스탠퍼드 51명', 'Held-out results · Bath 12, Stanford 51')}</summary>
     <p>${t('30분 관측을 반영하면 배스대에서 이후 혈당 오차가 조금 줄었지만 유입 속도 오차는 커졌습니다. 스탠퍼드에서 120분 혈당 오차도 커졌습니다.', 'At Bath, using the 30 min reading slightly lowered glucose error and raised appearance error. At Stanford the 120 min glucose error increased.')}</p>
     <div class="t75-table" tabindex="0"><table>
      <thead><tr><th rowspan="2">${t('평균 절대오차', 'Mean abs. error')}</th><th colspan="2">40–120 min</th><th colspan="2">70–120 min</th><th>Stanford · 120</th></tr>
       <tr><th>mg/dL</th><th>g/min</th><th>mg/dL</th><th>g/min</th><th>mg/dL</th></tr></thead>
       <tbody>${body}</tbody></table></div>
     <p>${t('첫 구간은 30분, 다음 구간은 30분과 60분에 관측했습니다. 배스대의 각 참가자와 세 방문을 학습에서 뺐습니다. 타인 관측은 같은 조건에 참가한 다른 사람의 30분 값을 대신 썼습니다.', 'The two Bath windows follow a reading at 30 min and readings at 30 and 60 min respectively. Each test withheld one person and all three visits. Mismatched inputs use other participants’ 30 min readings in the same condition.')}</p>
     <p>${t('스탠퍼드는 30분 관측 후 120분 혈당 변화만 평가했습니다. 오차 가정은 15 mg/dL입니다. 이 표는 위 가상 입력과 별개입니다.', 'Stanford tests only the glucose change at 120 min after a 30 min reading. The error scale is 15 mg/dL. The table is independent of the simulation above.')}</p>
     <small>Edinburgh et al. · University of Bath 608 · Hall et al. · PLOS Biology S5 &amp; S8 · CC BY 4.0<br>tools/evidence/GLUCOSE_UPDATE.md</small>
    </details>
    <details class="t75-readme">
     <summary>${t('관측, 경로 가중치와 CSV', 'Readings, path weights and CSV')}</summary>
     <p>${t('0분 혈당이 95이고 30분에 155라면 30분에 60을 입력합니다. 단위는 mg/dL입니다. 시계 버튼은 그 시점으로 이동합니다.', 'For 95 mg/dL at minute 0 and 155 at minute 30, enter 60 at minute 30. The clock button jumps to that reading.')}</p>
     <p>${t('배스대 참가자 12명의 자료로 경로 분포를 학습했습니다. 각 경로 안에서 누적 유입량은 줄지 않습니다. 관측이 오면 각 경로의 가중치가 바뀌어 같은 시각의 총량 추정도 달라질 수 있습니다.', 'The paths reflect variability learned from all 12 Bath participants. Appearance accumulates within a path. An observation changes the weight on each path and can revise the estimated total at the same instant.')}</p>
     <p>${t('과거 예측은 그대로 남습니다. CSV는 커서까지 반영한 관측과 각 시점에서 발행한 예측을 따로 담습니다. estimate는 관측을 반영한 시점, forecast는 그 이후입니다.', 'Earlier forecasts stay visible. CSV includes only readings up to the cursor and each separate forecast. An estimate includes information at issuance. Forecast rows refer to later minutes.')}</p>
     <p>${t('가중치는 임상 확률이나 신뢰구간이 아닙니다. 혼합식과 요당은 여기서 추정하지 않습니다.', 'Weights have no clinical probability or coverage interpretation. Mixed meals and urinary glucose are outside this test.')}</p>
    </details>
   </div>`;
  }
  // Draw a new estimate only at and after its issuance. Older forecasts
  // extend to minute 120 so a later reading cannot erase an earlier miss.
  function chart(t, view, key, layout) {
    const { issued, models, past } = view;
    const { dims, xCoord } = layout,
      { left, span, width, top, bottom, height } = dims;
    const x = (m) => fixed(xCoord(m), 2),
      rate = key === 'rate';
    const measure = rate
      ? t('혈중 유입 속도', 'Rate of appearance')
      : t('시작 대비 혈당 변화', 'Plasma glucose change');
    const unit = rate ? 'g/min' : 'mg/dL',
      digits = rate ? 3 : 1;
    const current = issued.at(-1),
      all = models.flatMap((row) => Array.from(row[key]));
    if (!rate) for (const [, v] of past) all.push(v);
    const gap = rate ? (Math.max(...all) > 1 ? 0.3 : 0.2) : Math.max(...all) - Math.min(...all) > 150 ? 40 : 30;
    const hi = Math.max(4, Math.ceil(Math.max(...all) / gap)),
      lo = Math.min(0, Math.floor(Math.min(...all) / gap));
    const y = (v) => fixed(bottom - ((bottom - top) * (v / gap - lo)) / (hi - lo), 2);
    const ticks = [];
    for (let n = lo; n <= hi; n++) {
      const v = n * gap,
        h = y(v);
      ticks.push(
        `<path d="M${left} ${h}h${span}" stroke="${n ? '#20394e' : '#4e6a80'}"/><text x="${left - 8}" y="${h}" dy="4" text-anchor="end">${fixed(v, rate ? 1 : 0)}</text>`,
      );
    }
    for (let i = 0; i <= 120; i += 30)
      ticks.push(`<text x="${x(i)}" y="${bottom + 23}" text-anchor="middle">${i}</text>`);
    const trace = (r, start) => Array.from(r[key].subarray(start), (v, i) => x(i + start) + ',' + y(v)).join(' ');
    const line = (r, start, ink, w, opacity, pattern, attrs) =>
      `<polyline points="${trace(r, start)}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="${ink}" stroke-width="${w}" opacity="${opacity}" stroke-dasharray="${pattern}" ${attrs}/>`;
    const paths = models
      .map((r, i) => {
        const w = Math.sqrt(current.weights[i]);
        return line(
          r,
          current.at,
          blue,
          fixed(1 + 1.4 * w, 2),
          fixed(0.09 + 0.56 * w, 3),
          'none',
          `data-gup-model="${i}"`,
        );
      })
      .join('');
    const revisions = issued
      .map((r) => {
        if (r === current) return line(r, r.at, mint, 3.1, 1, 'none', `data-gup-issued="${r.at}"`);
        return line(
          r,
          r.at,
          r.at ? violet : amber,
          r.at ? 1.9 : 2.1,
          r.at ? 0.77 : 1,
          r.at ? '2 5' : '6 5',
          `data-gup-issued="${r.at}"`,
        );
      })
      .join('');
    const guides = past
      .map(
        ([m, g]) => `<path d="M${x(m)} ${top}V${bottom}" stroke="#8bb3cd" stroke-dasharray="3 4" opacity=".35"/>
     ${rate ? '' : `<g transform="translate(${x(m)} ${y(g)})" data-gup-point="${m}"><path d="M-5.6 0L0-5.6L5.6 0 0 5.6Z" fill="#fff" stroke="#0c2133" stroke-width="1.8"><title>${m} min · ${signed(g)} mg/dL</title></path></g>`}`,
      )
      .join('');
    const aria =
      measure + ' · ' + t('120분 예측', '120 min forecast') + ' ' + fixed(current[key][120], digits) + ' ' + unit;
    return {
      key,
      y,
      html: `<div class="t75-frame">
    <div class="t75-kicker"><b>${measure}</b><span>${unit}</span></div>
    <svg class="t75-chart" data-t75-chart="${key}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${aria}">
      ${ticks.join('')}${paths}${revisions}
      <g class="t75-cursor"><path d="M0 ${top - 4}V${bottom}" stroke="#c2ddec" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${past.length ? `<circle data-gup-prior r="4.4" fill="${amber}" stroke="#081827" stroke-width="2"/>` : ''}
        <circle data-gup-latest r="5.2" fill="${mint}" stroke="#081827" stroke-width="2"/>
      </g>${guides}
    </svg></div>`,
    };
  }
  function legend(t, view) {
    const { past } = view;
    const mark = (color, pattern, n) =>
      `<span><i class="t75-ink" style="--ink:${color}"><svg viewBox="0 0 26 8" aria-hidden="true"><path d="M1 4H25" stroke="currentColor" stroke-width="2.7" stroke-dasharray="${pattern}" stroke-linecap="round"/></svg></i>${n}</span>`;
    return [
      mark(
        mint,
        'none',
        past.length ? t('최근 갱신', 'Latest') + ' · ' + past.at(-1)[0] + ' min' : t('관측 전', 'Before readings'),
      ),
      past.length ? mark(amber, '6 5', t('관측 전', 'Before readings')) : '',
      past.length > 1 ? mark(violet, '2 5', t('이전 갱신', 'Earlier updates')) : '',
      mark(blue, 'none', t('가능한 경로', 'Possible paths')),
      past.length ? `<span><i class="gup-diamond"></i>${t('입력값', 'Reading')}</span>` : '',
    ].join('');
  }
  function readings(t, view) {
    const current = view.issued.at(-1);
    const labels = {
      glucose: t('혈당 변화', 'Glucose Δ'),
      rate: t('유입 속도', 'Rate'),
      appeared: t('누적 유입', 'Appeared'),
    };
    const scales = ['mg/dL', 'g/min', 'g'];
    const cells = Object.entries(labels)
      .map(
        ([k, label], i) =>
          `<div data-gup-value="${k}"><span>${label}</span><div><strong></strong> ${scales[i]}</div><small></small></div>`,
      )
      .join('');
    const weights = current.weights,
      peak = Math.max(...weights);
    const bars = weights
      .map(
        (v, i) =>
          `<span style="--gup-w:${(100 * v) / peak}%" title="#${i + 1} · ${fixed(v * 100, 2)}%"><i></i></span>`,
      )
      .join('');
    const high = weights.indexOf(peak) + 1;
    const summary = t('경로별 가중치', 'Path weights');
    const aria = weights.map((v, i) => '#' + (i + 1) + ' ' + fixed(v * 100, 1) + '%').join(', ');
    const best =
      peak - Math.min(...weights) > 1e-10
        ? '#' + high + ' · ' + fixed(peak * 100, 1) + '%'
        : t('모두 동일', 'All equal');
    return `<div class="gup-kpis">${cells}
     <div class="gup-weights"><span>${summary}</span><div role="img" aria-label="${aria}">${bars}</div><small>${best}</small></div>
    </div>
    <div class="gup-conserve">
    <div class="t75-bar"><i class="t75-appeared"></i><i class="t75-inTransit"></i><i class="t75-unassigned"></i></div>
    <div class="t75-grams">${[
      ['appeared', t('누적 유입', 'Appeared')],
      ['inTransit', t('이동 중', 'In transit')],
      ['unassigned', t('미배정', 'Unassigned')],
    ]
      .map(([k, n]) => `<span><i class="t75-${k}"></i>${n} <b data-gup-g="${k}"></b> g</span>`)
      .join('')}</div>
    </div>`;
  }
  function mount(node, t, on, layout, refresh, seek, incoming) {
    const q = (s) => node.querySelector(s),
      g = (k) => q('#gup-' + k),
      id = (k) => q('#t75-' + k);
    const rows = () => Array.from(g('rows').children);
    const targets = () => ['key', 'charts', 'readings', 'obs'].map(id);
    const active = (k) => q('[data-gup="' + k + '"]');
    let test = null,
      view = null,
      plots = [];
    function reset(
      values = [
        [30, 60],
        [60, 52],
      ],
    ) {
      g('rows').innerHTML = values.map(([at, v]) => row(t, Number(at), Number(v))).join('');
      g('method').value = 'joint';
      g('noise').value = '15';
    }
    reset(incoming);
    const atOf = (r) => r.querySelector('[data-gup-at]').valueAsNumber;
    on(g('form'), 'click', (e) => {
      const k = e.target.closest('[data-gup]')?.dataset.gup;
      if (!k) return;
      const r = e.target.closest('.gup-row');
      if (k === 'seek') return seek(atOf(r));
      if (k === 'reset') reset();
      if (k === 'delete') {
        const next = r.nextElementSibling || r.previousElementSibling;
        r.remove();
        (next?.querySelector('[data-gup-at]') || active('add')).focus({ preventScroll: true });
      }
      if (k === 'add') {
        const times = rows().map(atOf);
        if (times.length >= 6) return;
        let when = Math.min(119, Math.max(0, ...times) + 30);
        while (times.includes(when)) when--;
        const expected = R.replay(test, when).issued.at(-1).glucose[when];
        const markup = row(t, when, Math.round(10 * Math.min(200, Math.max(-60, expected))) / 10);
        g('rows').insertAdjacentHTML('beforeend', markup);
        g('rows').lastElementChild.querySelector('[data-gup-delta]').focus({ preventScroll: true });
      }
      refresh();
    });
    on(g('rows'), 'input', (e) => {
      const item = e.target.closest('.gup-row');
      if (!item) return;
      const range = item.querySelector('[type="range"]'),
        num = item.querySelector('[data-gup-delta]');
      if (e.target === range) num.value = range.value;
      if (e.target === num && num.validity.valid) range.value = num.value;
    });
    function prepare(input) {
      view = test = null;
      const items = rows();
      const pairs = items.map((r) => [atOf(r), r.querySelector('[data-gup-delta]').valueAsNumber]);
      const invalid = !!g('rows').querySelector('input:invalid');
      const duplicate = new Set(pairs.map((a) => a[0])).size !== pairs.length;
      const error = invalid || duplicate;
      active('add').disabled = error || items.length >= 6;
      for (const r of items) r.querySelector('[data-gup="seek"]').disabled = error;
      g('invalid').hidden = !error;
      g('invalid').textContent = invalid
        ? t(
            '1~119분의 정수와 −60~200 mg/dL의 변화량을 입력하세요. 소수점은 한 자리까지입니다.',
            'Use whole minutes 1–119 and changes of −60 to 200 mg/dL with up to one decimal.',
          )
        : duplicate
          ? t('같은 분에는 관측을 하나만 넣어 주세요.', 'Use a different minute for each reading.')
          : '';
      q('[data-w="transit-export"]').disabled = error;
      q('[data-t75="transfer"]').disabled = error;
      for (const el of targets()) el.hidden = error;
      if (error) {
        for (const el of targets()) el.replaceChildren();
        return;
      }
      test = R.prepare(input, g('method').value, Number(g('noise').value), pairs);
    }
    function update(minute) {
      view = R.replay(test, minute);
      id('key').innerHTML = legend(t, view);
      plots = ['glucose', 'rate'].map((k) => chart(t, view, k, layout));
      id('charts').innerHTML = plots.map((d) => d.html).join('');
      for (const plot of plots) plot.cursor = q('[data-t75-chart="' + plot.key + '"] .t75-cursor');
      id('readings').innerHTML = readings(t, view);
      const { past } = view;
      const pending = test.sorted.length - past.length;
      const event = past.length
        ? t('관측 ', 'Used ') + past.length + t('건', '')
        : t('관측 전', 'Before observations');
      for (const row of rows()) {
        const used = atOf(row) <= minute;
        row.classList.toggle('gup-pending', !used);
        row.querySelector('[data-gup="seek"]').title =
          (used ? t('반영됨', 'Used') : t('대기 중', 'Pending')) + ' · ' + atOf(row) + ' min';
      }
      const hold = pending ? ' · ' + t('대기 ', 'Pending ') + pending + t('건', '') : '';
      const outside = past.some(([m, g]) => {
        const values = view.models.map((r) => r.glucose[m]);
        return g < Math.min(...values) || g > Math.max(...values);
      });
      const subtitle = outside
        ? t('모든 경로를 벗어난 입력이 있습니다.', 'A reading falls outside all paths.')
        : pending
          ? t('커서 이후 관측은 예측과 CSV에서 뺍니다.', 'Later readings stay out of forecasts and CSV.')
          : t('관측은 경로의 가중치만 바꿉니다.', 'Readings only change the path weights.');
      id('obs').classList.toggle('gup-outside', outside);
      id('obs').textContent = event + hold + '   ·   ' + subtitle;
    }
    function inspect(m) {
      if (!test) return;
      if (!view || test.sorted.filter(([a]) => a <= m).length !== view.past.length) update(m);
      const first = view.issued[0],
        last = view.issued.at(-1);
      for (const { key, y, cursor } of plots) {
        cursor.setAttribute('transform', `translate(${fixed(layout.xCoord(m), 2)} 0)`);
        cursor.querySelector('[data-gup-latest]').setAttribute('cy', y(last[key][m]));
        cursor.querySelector('[data-gup-prior]')?.setAttribute('cy', y(first[key][m]));
      }
      for (const el of id('readings').querySelectorAll('[data-gup-value]')) {
        const k = el.dataset.gupValue,
          d = k === 'glucose' ? 1 : k === 'rate' ? 3 : 2;
        el.querySelector('strong').textContent = (k === 'glucose' ? signed : fixed)(last[k][m], d);
        el.querySelector('small').textContent =
          last === first
            ? t('관측 전', 'Before readings')
            : t('초기 예측 대비 ', 'vs prior ') + signed(last[k][m] - first[k][m], d);
      }
      const bar = q('.gup-conserve .t75-bar');
      for (const [i, el] of id('readings').querySelectorAll('[data-gup-g]').entries()) {
        const v = last[el.dataset.gupG][m];
        el.textContent = fixed(v, 2);
        bar.children[i].style.width = (100 * v) / 75 + '%';
      }
    }
    function show(enabled) {
      for (const k of ['settings', 'form', 'more']) g(k).hidden = !enabled;
      for (const el of [id('intro'), q('.t75-toggle'), q('.t75-report'), q('.t75-more > .t75-readme')])
        el.hidden = enabled;
      if (!enabled) {
        q('[data-w="transit-export"]').disabled = false;
        id('obs').classList.remove('gup-outside');
        for (const target of targets()) target.hidden = false;
        view = test = null;
      }
    }
    return { prepare, inspect, show, source: () => view, records: () => (view ? R.records(view) : null) };
  }
  S.UpdateLab = Object.freeze({ editor, settings, more, mount });
})(globalThis);
