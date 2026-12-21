/* Local view of a fixed 75 g test drink. The attached 3D body has a
 * separate clock, physiology, and meal composition. See TRANSIT.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.TransitCompare,
    D = S.TransitData,
    V = S.WorldView,
    U = S.UpdateLab;
  const styles = {
    glucose: ['혈당만', 'Glucose only', '#ffb275', ''],
    scaled: ['비율 변경', 'Rescaled', '#6ee9ee', '7 5'],
    first: ['유입 먼저', 'Rate first', '#c0aaff', '3 5'],
    joint: ['공동 학습', 'Joint', '#60edd0', ''],
  };
  const title = (t, k) => t(styles[k][0], styles[k][1]);
  const fixed = (value, d = 2) => (Math.abs(value) < 0.5 * 10 ** -d ? (0).toFixed(d) : value.toFixed(d));
  const signed = (n, d = 2) => (Math.abs(n) < 0.5 * 10 ** -d ? '' : n < 0 ? '−' : '+') + fixed(Math.abs(n), d);
  const cmd = (k, text, attr = '') => `<button type="button" data-t75="${k}" ${attr}>${text}</button>`;
  const ink = (k) =>
    `<i aria-hidden="true" class="t75-ink" style="--ink:${styles[k][2]}"><svg viewBox="0 0 26 8"><path d="M1 4H25" stroke="currentColor" stroke-width="2.6" stroke-dasharray="${styles[k][3] || 'none'}" stroke-linecap="round"/></svg></i>`;
  const reference = (t, id) => {
    if (!id) return t('새 입력 · 대응하는 관측 자료 없음', 'Custom input · No matched measurements');
    if (id === 'FR')
      return t('스탠퍼드 51명 · 30분과 120분 혈당만', 'Stanford · 51 people · Glucose at 30 and 120 min only');
    return t('배스대 12명 · 학습에 쓴 집단 평균', 'Bath · 12 men · Group means used in training');
  };
  const dims = { left: 40, span: 366, width: 430, top: 15, bottom: 184, height: 215 };
  const xCoord = (m) => dims.left + (dims.span * m) / 120;
  function chart(t, r, key) {
    const { left, span, width, top, bottom, height } = dims;
    const observed = r.observed[key];
    const series = Object.entries(r.curves);
    const values = series.flatMap(([, v]) => Array.from(v[key])).concat(observed.map((p) => p[1]));
    const flow = key === 'rate',
      digits = flow ? 3 : 1;
    const gap = flow ? 0.2 : 25;
    const hi = Math.max(gap * 4, Math.ceil(Math.max(...values) / gap) * gap);
    const lo = Math.min(0, Math.floor(Math.min(...values) / gap) * gap);
    const y = (v) => bottom - ((bottom - top) * (v - lo)) / (hi - lo);
    const label = flow
      ? t('혈중 유입 속도', 'Rate of appearance')
      : t('시작 대비 혈당 변화', 'Plasma glucose change');
    const unit = flow ? 'g/min' : 'mg/dL';
    const seriesPoints = (k) => Array.from(r.curves[k][key], (v, i) => fixed(xCoord(i)) + ',' + fixed(y(v)));
    const line = (k) => {
      const [, , color, dash] = styles[k];
      const w = k === 'glucose' && r.mode === 'scale' ? 3.8 : 2.5;
      return `<polyline data-line="${k}" points="${seriesPoints(k).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${dash || 'none'}"/>`;
    };
    const ticks = [];
    for (let i = 0; i <= Math.round((hi - lo) / gap); i++) {
      const v = lo + i * gap,
        h = fixed(y(v));
      ticks.push(
        `<path d="M${left} ${h}h${span}" stroke="${v ? '#213649' : '#46647a'}"/><text x="${left - 10}" y="${h}" dy="4" text-anchor="end">${fixed(v, flow ? 1 : 0)}</text>`,
      );
    }
    for (let m = 0; m <= 120; m += 30)
      ticks.push(`<text x="${fixed(xCoord(m))}" y="${bottom + 23}" text-anchor="middle">${m}</text>`);
    const fill =
      flow && r.mode === 'scale'
        ? `<polygon points="${[...seriesPoints('glucose'), ...seriesPoints('scaled').reverse()].join(' ')}" fill="#ffb275" opacity=".14"/>`
        : '';
    // Leave missing times empty, including all external tracer measurements.
    const dots = observed
      .map(
        ([m, v]) =>
          `<circle data-observed="${m}" cx="${fixed(xCoord(m))}" cy="${fixed(y(v))}" r="3.6" fill="#0d1e2a" stroke="#f2fbff" stroke-width="1.85"><title>${m} min · ${fixed(v, digits)} ${unit}</title></circle>`,
      )
      .join('');
    const lines = series.map(([k]) => line(k)).join('');
    const heads = series
      .map(
        ([k]) =>
          `<circle data-head="${k}" r="${k === 'glucose' && r.mode === 'scale' ? 6.3 : 4.2}" fill="${styles[k][2]}" stroke="#081524" stroke-width="1.7"/>`,
      )
      .join('');
    const high = series
      .map(([k, v]) => title(t, k) + ' ' + fixed(Math.max(...v[key]), digits) + ' ' + unit)
      .join(' · ');
    const aria = label + ', ' + t('0~120분 최댓값 ', 'peak over 0–120 min ') + high;
    return {
      y,
      html: `<div class="t75-frame"><div class="t75-kicker"><b>${label}</b><span>${unit}</span></div>
   <svg class="t75-chart" data-t75-chart="${key}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${aria}">
   ${ticks.join('')}${fill}${lines}${dots}
   <g class="t75-cursor"><path d="M0 ${top - 4}V${bottom}" stroke="#aec5d4" stroke-width="1" stroke-dasharray="3 3"/>${heads}</g>
   </svg></div>`,
    };
  }
  function historyPlot({ carbs, watts }) {
    const rows = [carbs, watts]
      .map((seq, i) => {
        const base = 32 + 28 * i,
          max = i ? 160 : Math.max(6.5, ...carbs);
        const paths = Array.from(seq, (v, j) =>
          v ? 'M' + (16 + j * 1.2).toFixed(1) + ' ' + base + 'v-' + ((v / max) * 21).toFixed(2) : '',
        ).join('');
        return `<path d="M16 ${base}H232" stroke="#324f63" /><path d="${paths}" stroke="${i ? '#7fcdff' : '#ffc587'}" stroke-width="1.25"/>`;
      })
      .join('');
    const ticks = [-180, -120, -60, 0]
      .map((m, i) => `<text text-anchor="middle" x="${16 + 72 * i}" y="79">${m}</text>`)
      .join('');
    return `<svg viewBox="0 0 248 85" aria-hidden="true">${rows}${ticks}</svg>`;
  }
  function scores(t) {
    const rows = [
      ['arm_mean', t('조건 평균', 'Visit mean')],
      ['mean', t('전체 평균', 'Global mean')],
      ['simulator', t('기본 모형', 'Simulator')],
    ];
    for (const group of ['', 'pooled_'])
      for (const k of ['glucose', 'first', 'joint'])
        rows.push([group + k, (group ? t('이력 제외 · ', 'Pooled · ') : '') + title(t, k)]);
    const score = (v, d) => (v ? fixed(v.mae, d) : '—');
    const tr = rows.map(([k, n]) => {
      const p = D.external.scores[k]?.minutes;
      return `<tr><td>${n}</td><td>${score(D.scores.rate[k], 3)}</td><td>${score(D.scores.glucose[k], 2)}</td><td>${score(p?.[30], 2)}</td><td>${score(p?.[120], 2)}</td></tr>`;
    });
    return `<details class="t75-report"><summary>${t('학습에서 제외한 사람의 예측 오차', 'Errors on held-out participants')}</summary>
 <p>${t('배스대 12명은 한 사람의 세 방문을 모두 빼고 다시 학습했습니다. 스탠퍼드 51명은 학습에 전혀 쓰지 않았습니다. 표는 평균 절대오차입니다. 위 조건을 바꿔도 검증 결과는 유지됩니다.', 'Each Bath test withheld one person and all three visits. All 51 Stanford participants were held out. These fixed mean absolute errors are independent of the controls above.')}</p>
 <div class="t75-table" tabindex="0"><table><thead><tr><th rowspan="2">${t('방법', 'Method')}</th><th colspan="2">Bath · 12</th><th colspan="2">Stanford · 51</th></tr>
 <tr><th>g/min</th><th>mg/dL</th><th>30 min</th><th>120 min</th></tr></thead><tbody>${tr.join('')}</tbody></table></div>
 <p>${t('혈중 유입 속도는 g/min, 혈당 변화는 두 연구 모두 mg/dL입니다. 배스대에서 조건별 단순 평균이 두 항목 모두 가장 정확했습니다. 스탠퍼드에서 공동 학습은 혈당만 학습할 때보다 30분 오차를 줄였고 120분 오차는 늘렸습니다.', 'Appearance is in g/min. Glucose change is in mg/dL for both studies. The training mean for each visit type performed best at Bath. At Stanford, joint training reduced error at 30 min and increased it at 120 min compared with glucose only.')}</p>
 <p>${t('이력 제외 모델은 앞선 식사와 자전거 입력을 무시합니다. 추적자 유입 속도는 혈당 측정값도 사용한 추정치입니다. 검증 자료에는 혼합식과 요당이 없습니다.', 'Pooled fits ignore prior inputs. Tracer-derived appearance also depends on glucose measurements. The targets here exclude mixed meals and urinary glucose.')}</p>
 <small>Edinburgh et al. · University of Bath 608 · Hall et al. · PLOS Biology S5 &amp; S8 · CC BY 4.0<br>tools/evidence/TRANSIT.md · ${D.protocol.slice(0, 7)}</small></details>`;
  }
  function markup(t, stamp) {
    const range = (
      id,
      label,
      min,
      max,
      v,
      unit,
    ) => `<div class="t75-range"><label for="t75-${id}">${label}</label><b><span id="t75-${id}-value">${v}</span> ${unit}</b>
 <input type="range" id="t75-${id}" min="${min}" max="${max}" value="${v}" step="1" aria-label="${label} · ${unit}"></div>`;
    const opts = [
      ['BR', t('식사 후 휴식', 'Breakfast + rest')],
      ['FE', t('공복 운동', 'Fasted cycling')],
      ['BE', t('식사 후 운동', 'Breakfast + cycling')],
      ['FR', t('공복 휴식', 'Fasted rest')],
    ];
    const jump = [0, 30, 60, 120].map((m) => cmd('jump', m, `data-t="${m}" aria-label="${m} min"`)).join('');
    const csv = t('입력과 예측값 저장', 'Export inputs and trajectories');
    return `<header class="t75-top">${cmd('back', V.icon('left', 16) + t('3D로', '3D'))}
    <div class="pf-strip">${cmd('scale', t('같은 혈당, 다른 유입량', 'Same glucose, different flow'))}${cmd('fit', t('학습법 비교', 'Compare fits'))}${cmd('update', t('관측 갱신', 'Update'))}</div>
    ${V.btn('transit-export', csv, V.icon('data', 16) + '<span>CSV</span>', 't75-export')}</header>
 <div class="t75-grid">
   <div class="t75-main">
    ${U.editor(t)}
    <div id="t75-intro"></div>
    <div id="t75-rescale">${range('scale', t('유입 비율과 분포 용적에 곱할 값', 'Multiply fraction and volume by'), 75, 120, 75, '%')}</div>
    <div id="t75-key" class="t75-key"></div>
    <div id="t75-charts"></div>
    <div class="t75-time">${cmd('play', V.icon('play', 15))}<b id="t75-query"></b>
     <input id="t75-minute" type="range" min="0" max="120" value="120" step="1" aria-label="${t('첫 모금 후 경과 시간, 분', 'Minutes since first sip')}"><div class="t75-jump">${jump}</div>
    </div>
    <div id="t75-readings"></div>
    <p id="t75-obs"></p>
   </div>
   <section class="t75-settings">
     ${U.settings(t)}
     <div class="t75-kicker"><h3>${t('마시기 전 3시간', 'Prior three hours')}</h3><span>−180 → 0 min</span></div>
     <label class="t75-visits">${t('자료와 대조', 'Reference')}<select id="t75-reference">
      ${opts.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}
      <option value="other" disabled>${t('직접 조절', 'Custom')}</option><option value="body" disabled>${t('전신에서 복사', 'Body history')}</option>
     </select></label>
     <div id="t75-histogram"></div>
     <div id="t75-manual">
      ${range('meal', t('탄수화물', 'Carbohydrate'), 0, 65, 65, 'g')}
      ${range('bike', t('자전거 출력', 'Cycling power'), 0, 160, 0, 'W')}
      <details id="t75-times"><summary>${t('섭취 시점과 운동 시간', 'Timing and duration')}</summary>
       ${range('lead', t('음료 몇 분 전부터 식사', 'Meal start before test'), 10, 180, 180, 'min')}
       ${range('duration', t('직전 운동 시간', 'Cycling until test'), 0, 60, 60, 'min')}
       <p>${t('식사는 10분간 균등하게 나눕니다. 사이클은 음료 직전까지 탑니다.', 'The meal lasts 10 min at a constant rate. Cycling ends at the first sip.')}</p>
      </details>
     </div>
     <div class="t75-toggle"><label><input type="checkbox" id="t75-pool">${t('이력을 빼고 학습한 계수 사용', 'Use fits without prior history')}</label></div>
     <div id="t75-source"></div>
     <div id="t75-copy">${cmd('capture', V.icon('copy', 16) + '<span>' + t('전신 이력 복사', 'Copy from body') + ' · ' + stamp + '</span>')}
       <p id="t75-hint"></p></div>
     <div class="t75-provenance">${t('76 kg 기준 · 포도당 75 g을 5분에 걸쳐 마시는 별도 계산입니다. 전신 일정과 요당에 반영되지 않습니다.', 'Separate test for a 76 kg body drinking 75 g glucose over 5 min. The timeline and urine model stay unchanged.')}</div>
   </section>
   <div class="t75-more">${U.more(t)}${scores(t)}
    <details class="t75-readme"><summary>${t('유입량과 혈당은 어떻게 다른가요?', 'What do the three amounts mean?')}</summary>
    <p>${t('그래프의 가로축은 첫 모금 이후의 분입니다. 혈중 유입 속도는 음료에서 온 포도당이 분당 몇 g씩 혈액에 도달하는지를 나타냅니다. 혈당 변화는 그때의 혈장 농도에서 시작 농도를 뺀 값입니다.', 'The clock shows minutes from the first sip. Appearance is the amount of glucose from this drink that reaches the blood each minute. Glucose change is plasma concentration minus the starting value.')}</p>
    <p>${t('마신 양 = 누적 유입 + 이동 중 + 미배정입니다. 누적 유입에는 이미 쓰인 당도 포함됩니다. 미배정은 이동을 끝냈지만 모델에서 혈중 유입에 포함하지 않은 양입니다. 어느 장기로 갔는지, 얼마나 소변으로 나왔는지는 알 수 없습니다.', 'Intake equals cumulative appearance plus grams in transit plus unassigned grams. Cumulative appearance includes glucose already used. Unassigned mass has left transit without entering the systemic pool in the model. Its destination and urinary loss are unknown.')}</p>
    <p>${t('비율 변경은 같은 관측값과 양립하는 다른 계산을 보여줍니다. 분포 용적이 학습 범위 아래로 내려갈 수 있습니다. 생리학적 측정값이나 개인별 예측으로 해석하지 마세요.', 'Rescaling gives another possible calculation with identical glucose observations. It can move the volume below the fitted range. The coefficients have no personal or clinical interpretation.')}</p>
    </details></div>
 </div>`;
  }
  function readings(t, r) {
    const legend = [
      ['appeared', t('누적 유입', 'Appeared')],
      ['inTransit', t('이동 중', 'In transit')],
      ['unassigned', t('미배정', 'Unassigned')],
    ];
    const quantity = (k, u, text) =>
      `<span class="t75-count"><small>${text}</small><b data-field="${k}"></b> ${u}</span>`;
    const rows = Object.keys(r.curves)
      .map(
        (k) => `<div class="t75-balance" data-total="${k}">
  <strong>${ink(k)}${title(t, k)}</strong>
  ${quantity('rate', 'g/min', t('유입 속도', 'Rate'))}${quantity('glucose', 'mg/dL', t('혈당 변화', 'Glucose Δ'))}
  <div class="t75-mass"><div class="t75-bar">${legend.map(([id]) => `<i class="t75-${id}"></i>`).join('')}</div>
    <div class="t75-grams">${legend.map(([id, name]) => `<span><i class="t75-${id}"></i>${name} <b data-field="${id}"></b> g</span>`).join('')}</div>
  </div></div>`,
      )
      .join('');
    return rows;
  }
  function intro(t, r) {
    const { glucose, scaled, first, joint } = r.curves;
    const marks = (k, v, u) => `<span>${k} <b>${v}</b> ${u}</span>`;
    if (r.mode === 'scale') {
      const v = scaled.model,
        base = glucose.model;
      return `<div class="t75-pair">
   ${marks(t('혈당 최대 차이', 'Max glucose gap'), fixed(r.maxDifference), 'mg/dL')}
   ${marks(t('2시간 유입량 차이', '2 h appearance gap'), signed(scaled.appeared[120] - glucose.appeared[120]), 'g')}</div>
   <p>${t('유입 비율', 'Fraction')} ${fixed(base.fraction * 100, 0)} → ${fixed(v.fraction * 100, 1)}% · ${t('분포 용적', 'Volume')} ${fixed(base.volume, 3)} → ${fixed(v.volume, 3)} dL/kg · ${t('두 값의 비가 같아 혈당 곡선이 겹칩니다.', 'Their ratio is fixed. The glucose curves coincide.')}</p>`;
    }
    const peak = (c) => c.rate.indexOf(Math.max(...c.rate));
    return `<div class="t75-pair"><span>${t('유입 속도가 가장 높은 시점', 'Time of peak flow')}</span>
 ${[
   ['glucose', glucose],
   ['first', first],
   ['joint', joint],
 ]
   .map(([k, c]) => marks(title(t, k), peak(c), 'min'))
   .join('')}</div>
 <p>${t('혈당만 학습하거나, 추적자 유입 속도를 먼저 맞추고 고정하거나, 두 값을 함께 학습했습니다. 곡선은 배스대 12명 전체로 학습했습니다.', 'The fits use glucose alone, lock the tracer fit before fitting glucose, or learn both jointly. These curves use all 12 Bath participants.')}</p>`;
  }
  function create(node, l, current, minute, initial, back) {
    const { t } = l,
      q = (selector) => node.querySelector(selector),
      id = (k) => q('#t75-' + k),
      val = (k) => id(k).valueAsNumber;
    const abort = new AbortController(),
      on = (el, k, fn) => el.addEventListener(k, fn, { signal: abort.signal });
    const captured = C.capture(current.events, minute);
    node.innerHTML = markup(t, l.at(current.start, minute));
    let mode = initial.mode || 'scale',
      m = 120,
      timer = 0,
      r,
      plots,
      rows,
      usingBody = false;
    const update = U.mount(
      node,
      t,
      on,
      { xCoord, dims },
      () => {
        stop();
        render();
      },
      (at) => {
        stop();
        inspect(at);
      },
      initial.readings,
    );
    let transfer = null,
      priorState = null;
    function compare() {
      const source = update.source();
      if (!source || transfer || mode !== 'update') return;
      stop();
      const scroll = node.scrollTop;
      q('.t75-grid').hidden = q('.t75-top').hidden = true;
      const study = node.ownerDocument.createElement('section');
      study.id = 'gtp-view';
      study.setAttribute('aria-label', t('관측으로 다른 행동 비교', 'Transfer across actions'));
      node.appendChild(study);
      node.scrollTop = 0;
      transfer = S.TransferLab.create(study, t, source, priorState, (state) => {
        priorState = state;
        transfer.dispose();
        transfer = null;
        study.remove();
        q('.t75-grid').hidden = q('.t75-top').hidden = false;
        node.scrollTop = scroll;
        q('[data-t75="transfer"]').focus({ preventScroll: true });
      });
      q('[data-gtp="edit"]').focus({ preventScroll: true });
    }
    const ranges = ['meal', 'bike', 'duration', 'lead', 'scale'];
    const currentInput = () =>
      usingBody ? captured : C.manual(val('meal'), val('bike'), val('duration'), val('lead'));
    function setVisit(name) {
      usingBody = false;
      id('meal').value = name[0] === 'B' ? 65 : 0;
      id('bike').value = name[1] === 'E' ? 160 : 0;
      id('duration').value = 60;
      id('lead').value = 180;
    }
    function scoreInfo() {
      const { visit } = r.input;
      const note =
        mode === 'update' && visit
          ? visit === 'FR'
            ? t(
                '별도 연구에서 30분 관측 후 120분 혈당만 평가했습니다.',
                'Separate study with one reading at 30 min and a glucose target at 120 min.',
              )
            : t(
                '배스대 12명으로 학습한 경로에 가상 혈당을 입력합니다.',
                'The paths use all 12 Bath participants. Readings here are simulated.',
              )
          : reference(t, visit);
      const tag =
        visit === 'FR'
          ? t('별도 집단', 'External')
          : visit
            ? t('학습 조건', 'Training')
            : t('검증되지 않은 입력', 'Unvalidated');
      id('source').innerHTML = `<b>${tag}</b><p>${note}</p>`;
      id('source').classList.toggle('t75-unsupported', !visit);
      id('reference').value = usingBody ? 'body' : visit || 'other';
      id('histogram').innerHTML = historyPlot(r.input);
      id('manual').hidden = usingBody;
      const { reason, grams, peak, duration, at } = captured;
      const hint =
        reason === 'empty'
          ? t(
              '전신 커서 직전 3시간에 식사나 실내 자전거 기록이 없습니다.',
              'No meals or cycling power in the 3 h before the body cursor.',
            )
          : reason === 'range'
            ? t(
                '복사 범위를 넘었습니다. 탄수화물 65 g, 최대 160 W, 총 60분 이내만 가져옵니다.',
                'Outside the import range of 65 g, 160 W and 60 min. Nothing was truncated.',
              )
            : t(
                '식이섬유를 뺀 탄수화물과 실내 자전거 출력만 사용합니다.',
                'Only available carbs and ergometer power are used.',
              ) + (at < 180 ? t(' 기록 전은 0으로 둡니다.', ' Missing prior minutes count as zero.') : '');
      const copy = q('[data-t75="capture"]');
      copy.disabled = !!reason;
      copy.setAttribute('aria-pressed', usingBody);
      copy.querySelector('span').textContent = usingBody
        ? t('직접 조절로 복귀', 'Back to manual input')
        : t('전신 이력 복사', 'Copy from body') + ' · ' + l.at(current.start, minute);
      id('hint').textContent =
        (reason === 'empty'
          ? ''
          : fixed(grams, 1) + ' g · ' + t('최대 ', 'Peak ') + peak + ' W · ' + duration + ' min. ') + hint;
    }
    function inspect(next) {
      m = Math.max(0, Math.min(120, Math.round(next)));
      id('minute').value = m;
      id('minute').setAttribute('aria-valuetext', m + t('분', ' min'));
      id('query').textContent = '+' + m + ' min';
      for (const jump of q('.t75-jump').children)
        jump.setAttribute('aria-pressed', jump.dataset.t === String(m) ? 'true' : 'false');
      if (mode === 'update') return update.inspect(m);
      for (const { cursor, pointers, y, key } of plots) {
        cursor.setAttribute('transform', `translate(${fixed(xCoord(m))} 0)`);
        for (const head of pointers) head.setAttribute('cy', fixed(y(r.curves[head.dataset.head][key][m])));
      }
      for (const { out, bar, fields } of rows) {
        for (const f of fields) {
          const key = f.dataset.field,
            v = out[key][m];
          f.textContent = key === 'glucose' ? signed(v, 1) : fixed(v, key === 'rate' ? 3 : 2);
        }
        for (const [j, key] of ['appeared', 'inTransit', 'unassigned'].entries())
          bar.children[j].style.width = (out[key][m] / 75) * 100 + '%';
      }
      const markers = ['rate', 'glucose'].flatMap((key, j) => {
        const point = r.observed[key].find(([minute]) => minute === m);
        return point ? [j ? signed(point[1], 1) + ' mg/dL' : fixed(point[1], 3) + ' g/min'] : [];
      });
      const first = r.curves.glucose;
      const mass = t('마신 양 ', 'Intake ') + fixed(first.consumed[m], 0) + ' / 75 g';
      const note = markers.length
        ? t('관측 평균 ', 'Group mean ') + markers.join(' · ')
        : r.input.visit
          ? t('이 시각에는 관측값 없음', 'No sample at this minute')
          : t('대응 자료 없음', 'No matched data');
      id('obs').textContent = mass + '   ·   ' + note;
    }
    function playState() {
      const button = q('[data-t75="play"]');
      button.innerHTML = V.icon(timer ? 'pause' : 'play', 16);
      button.setAttribute('aria-pressed', String(!!timer));
      button.setAttribute(
        'aria-label',
        timer ? t('음료 실험 일시 정지', 'Pause drink test') : t('음료 실험 재생', 'Play drink test'),
      );
    }
    function stop() {
      clearInterval(timer);
      timer = 0;
      playState();
    }
    function toggle() {
      if (timer) return stop();
      if (m === 120) inspect(0);
      timer = setInterval(() => {
        if (document.hidden || !node.isConnected) return stop();
        inspect(m + 1);
        if (m === 120) stop();
      }, 130);
      playState();
    }
    function render() {
      const input = currentInput();
      const updating = mode === 'update';
      update.show(updating);
      for (const name of ['scale', 'fit', 'update'])
        q('[data-t75="' + name + '"]').setAttribute('aria-pressed', String(mode === name));
      id('rescale').hidden = mode !== 'scale';
      for (const key of ranges) id(key + '-value').textContent = val(key);
      if (updating) {
        r = { input };
        scoreInfo();
        update.prepare(input);
        return inspect(m);
      }
      r = C.solve(input, mode, val('scale'), id('pool').checked);
      id('intro').innerHTML = intro(t, r);
      id('key').innerHTML =
        Object.keys(r.curves)
          .map((k) => `<span>${ink(k)}${title(t, k)}</span>`)
          .join('') +
        (r.input.visit
          ? `<span><i class="t75-dot"></i>${reference(t, r.input.visit)}</span>`
          : '<span>' + reference(t, null) + '</span>');
      const panels = ['rate', 'glucose'].map((key) => ({ key, ...chart(t, r, key) }));
      id('charts').innerHTML = panels.map((p) => p.html).join('');
      plots = panels.map(({ key, y }) => {
        const cursor = q('[data-t75-chart="' + key + '"] .t75-cursor');
        return { key, y, cursor, pointers: cursor.querySelectorAll('[data-head]') };
      });
      id('readings').innerHTML = readings(t, r);
      rows = Array.from(node.querySelectorAll('[data-total]'), (el) => ({
        out: r.curves[el.dataset.total],
        fields: el.querySelectorAll('[data-field]'),
        bar: el.querySelector('.t75-bar'),
      }));
      scoreInfo();
      inspect(m);
    }
    on(node, 'input', (e) => {
      if (transfer) return;
      const target = e.target;
      if (target === id('minute')) {
        stop();
        inspect(val('minute'));
        return;
      }
      if (target === id('reference')) setVisit(target.value);
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
        if (mode === 'update') stop();
        render();
      }
    });
    on(node, 'click', (e) => {
      const target = e.target.closest('[data-t75]');
      if (!target || target.disabled) return;
      const name = target.dataset.t75;
      if (name === 'transfer') return compare();
      if (name === 'back') return back();
      if (name === 'play') return toggle();
      if (name === 'jump') {
        stop();
        inspect(Number(target.dataset.t));
        return;
      }
      if (name === 'capture') usingBody = !usingBody;
      if (['scale', 'fit', 'update'].includes(name)) {
        stop();
        mode = name;
        node.scrollTop = 0;
      }
      render();
    });
    let tracking = null;
    function locate(e) {
      const b = tracking;
      inspect((120 * (((e.clientX - b.left) * dims.width) / b.width - dims.left)) / dims.span);
    }
    on(node, 'pointerdown', (e) => {
      const svg = e.target.closest('[data-t75-chart]');
      if (!svg || e.button !== 0 || !e.isPrimary) return;
      // Charts are replaced as a reading arrives. Keep pointer capture on
      // the stable parent when a scrub crosses an observation minute.
      tracking = svg.getBoundingClientRect();
      id('charts').setPointerCapture(e.pointerId);
      stop();
      locate(e);
    });
    on(node, 'pointermove', (e) => {
      if (tracking && id('charts').hasPointerCapture(e.pointerId)) locate(e);
    });
    on(node, 'lostpointercapture', () => {
      tracking = null;
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    setVisit(initial.visit || 'BR');
    playState();
    render();
    if (initial.transfer) compare();
    return {
      records: () => (transfer ? transfer.records() : mode === 'update' ? update.records() : C.records(r)),
      dispose() {
        transfer?.dispose();
        clearInterval(timer);
        abort.abort();
      },
    };
  }
  S.TransitLab = Object.freeze({ create });
})(globalThis);
