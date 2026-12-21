/* Apply the same observation weights to two new histories and keep
 * the three clocks separate. See tools/evidence/GLUCOSE_TRANSFER.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    F = S.TransferPair,
    C = S.TransitCompare;
  const colors = ['#ffbd7b', '#63f2d6', '#ccaaff'];
  const digits = { glucose: 1, rate: 3, appeared: 2 },
    units = { glucose: 'mg/dL', rate: 'g/min', appeared: 'g' };
  const keys = Object.keys(units);
  const fields = (t) => ({
    glucose: t('혈당 변화', 'Glucose change'),
    rate: t('유입 속도', 'Appearance rate'),
    appeared: t('누적 유입', 'Appeared'),
  });
  const round = (n, d = 1) => (Math.abs(n) < 0.5 * 10 ** -d ? (0).toFixed(d) : n.toFixed(d));
  const value = (k, n, diff = false) => {
    const d = digits[k];
    return ((k === 'glucose' || diff) && n >= 0.5 * 10 ** -d ? '+' : '') + round(n, d).replace('-', '−');
  };
  function historyName(t, h) {
    const names = {
      BR: t('식사 후 휴식', 'Breakfast + rest'),
      FE: t('공복 운동', 'Fasted cycling'),
      BE: t('식사 후 운동', 'Breakfast + cycling'),
      FR: t('공복 휴식', 'Fasted rest'),
    };
    if (h.visit) return names[h.visit];
    const grams = h.carbs.reduce((s, x) => s + x, 0),
      peak = Math.max(...h.watts);
    return `${round(grams, 1)} g · ${round(peak, 0)} W`;
  }
  const cmd = (k, content, attr = '') => `<button type="button" data-gtp="${k}" ${attr}>${content}</button>`;
  const icon = (k, img, label, attr = '') =>
    cmd(k, V.icon(img, 16), `aria-label="${label}" title="${label}" ${attr}`);
  const settings = (t, id) => {
    const range = (key, n, min, max, unit) => `<div class="gtp-slider">
     <label for="gtp-${id}-${key}">${n}</label><input type="range" step="1" min="${min}" max="${max}" id="gtp-${id}-${key}" aria-label="${id} · ${n} · ${unit}">
     <span><b id="gtp-${id}-${key}-value"></b> ${unit}</span></div>`;
    return `<section class="gtp-controls gtp-${id}">
     <div class="gtp-condition"><b>${id}</b><strong id="gtp-${id}-name"></strong>
        ${cmd('copy' + id, V.icon('copy', 13) + '<span>' + t('복사', 'Copy') + ' → ' + (id === 'A' ? 'B' : 'A') + '</span>')}
     </div>
     ${range('meal', t('탄수화물', 'Carbs'), 0, 65, 'g')}${range('bike', t('자전거', 'Cycling'), 0, 160, 'W')}
     <details><summary>${t('식사 시점과 운동 시간', 'Timing and duration')}</summary>
       ${range('lead', t('몇 분 전 식사', 'Meal before'), 10, 180, 'min')}${range('duration', t('운동 시간', 'Exercise'), 0, 60, 'min')}
       <p>${t('식사는 10분간, 운동은 첫 모금 직전까지입니다.', 'The meal lasts 10 min. Cycling ends at first sip.')}</p>
     </details>
   </section>`;
  };
  function results(t) {
    const rows = [
      [t('학습 평균', 'Training mean'), ...S.TransferErrors.mean],
      [t('선형 보정', 'Linear transfer'), ...S.TransferErrors.linear],
      [t('관측 제외', 'No readings'), ...S.TransferErrors.product_none],
      [t('두 과정 모두', 'Both'), ...S.TransferErrors.product_both],
      [t('혈당 반응만', 'Response only'), ...S.TransferErrors.product_response],
      [t('유입만', 'Transit only'), ...S.TransferErrors.product_transit],
    ];
    return `<details class="gtp-findings"><summary>${t('다른 날의 행동 차이를 맞혔을까?', 'Did we predict the effect of changing actions?')}</summary>
     <p>${t('배스대 연구에 참여한 남성 12명은 식사와 운동 조건을 바꿔 가며 세 번씩 방문했습니다. 한 명씩 세 방문을 모두 빼고 학습했습니다. 그 사람의 한 방문에서 얻은 30분과 60분 혈당 변화로 다른 두 방문의 차이를 예측했습니다.', 'Each of 12 men at Bath completed three visits. We withheld all visits of the test person. Only 30 and 60 min glucose changes from one visit informed the predictions for the other two.')}</p>
     <table><thead><tr><th>${t('차이의 절대오차', 'Contrast MAE')}</th><th>mg/dL</th><th>g/min</th></tr></thead><tbody>
       ${rows.map(([k, g, r]) => `<tr><td>${k}</td><td>${g.toFixed(2)}</td><td>${r.toFixed(4)}</td></tr>`).join('')}
     </tbody></table>
     <p>${t('식사만 또는 운동만 바꾼 비교의 평균입니다. 공동 학습, 오차 가정 15 mg/dL, 경로 교차 조건입니다. 조건별 단순 평균이 두 결과에서 모두 더 정확했습니다. 위 조작에 따라 변하지 않는 검증 결과입니다.', 'These fixed errors average breakfast and cycling contrasts. Joint training, crossed pairs and a 15 mg/dL error scale. Condition means had lower errors on both targets. Your edits do not change this evaluation.')}</p>
     <small>Edinburgh et al. · University of Bath 608 · CC BY 4.0<br>tools/evidence/GLUCOSE_TRANSFER.md</small></details>`;
  }
  function markup(t, source) {
    const rule = t('관측 반영', 'Use readings');
    const options = [
      ['both', t('두 과정 모두', 'Both')],
      ['response', t('혈당 반응만', 'Response only')],
      ['transit', t('유입만', 'Transit only')],
      ['none', t('관측 제외', 'Ignore readings')],
    ];
    const names = fields(t),
      summary = source.past.map(([m, g]) => m + ' min  ' + value('glucose', g)).join('   ·   ');
    return `<header class="gtp-bar">
    ${cmd('edit', V.icon('left', 16) + '<span>' + t('기준 관측', 'Reference') + '</span>', `aria-label="${t('기준 관측 편집', 'Edit reference readings')}"`)}
    <div class="gtp-title">${t('같은 관측으로 두 행동 비교', 'Two histories, one reference')}</div>
    ${V.btn('transfer-export', t('세 방문과 두 예측을 저장', 'Export the reference and both forecasts'), V.icon('data', 16) + '<span>CSV</span>')}
    </header>
    <div class="gtp-grid"><div class="gtp-main">
      <div class="gtp-tools">
       <div class="pf-strip">${keys.map((k) => cmd(k, names[k])).join('')}</div>
       <div>${icon('vessels', 'pulse', t('혈관 강조', 'Emphasize vessels'), 'aria-pressed="false"')}${icon('minus', 'remove', t('축소', 'Zoom out'))}${icon('plus', 'add', t('확대', 'Zoom in'))}${icon('home', 'reset', t('시야 초기화', 'Reset camera'))}</div>
      </div>
      <div class="gtp-pane">
       <div id="gtp-surface" tabindex="0" role="group" aria-label="${t('두 몸의 장기. 드래그나 화살표 키로 함께 회전합니다.', 'Paired anatomy. Drag or use arrow keys to orbit both.')}">
         <span id="gtp-loading">${t('장기 불러오는 중…', 'Loading anatomy…')}</span><div id="gtp-organs"></div><svg id="gtp-traces" aria-hidden="true"></svg>
       </div>
       ${['A', 'B']
         .map(
           (k) => `<div class="gtp-card gtp-${k}"><div><b>${k}</b><span id="gtp-label-${k}"></span></div>
        <p><strong id="gtp-now-${k}"></strong> <span data-gtp-unit></span></p>
        <small>${t('관측 전', 'Prior')} <span id="gtp-old-${k}"></span></small></div>`,
         )
         .join('')}
       <div class="gtp-diff"><span>B − A</span><strong id="gtp-now-diff"></strong> <span data-gtp-unit></span></div>
      </div>
      <div class="gtp-readout">
       <div class="gtp-legend" id="gtp-key"></div>
       <div class="pf-strip">${cmd('levels', 'A · B')}${cmd('difference', 'B − A')}</div>
      </div>
      <div id="gtp-plot"></div>
      <div class="gtp-time">${icon('play', 'play', t('재생', 'Play'))}<b id="gtp-time"></b><input type="range" id="gtp-clock" aria-label="${t('대상 두 조건의 경과 시간, 분', 'Minutes since first sip in both target visits')}" min="0" max="120" step="1" value="60">
      ${cmd('extreme', t('최대 차이', 'Max gap'))}</div>
      <div id="gtp-info"></div>
      <p class="gtp-note">${t('두 조건 모두 포도당 75 g을 마십니다. 점은 흐름 방향을 보여 줍니다. 혈당은 마시기 전과의 차이입니다. 개인 예측은 검증되지 않았습니다.', 'Same 75 g glucose drink in both visits. Dots show direction. Glucose is change from baseline. Individual predictions are unvalidated.')}</p>
    </div>
    <aside class="gtp-side">
     <div class="gtp-source"><div><b>${t('기준 방문', 'Reference visit')}</b><span>${historyName(t, source.input)}</span></div>
      <p id="gtp-readings">${summary ? summary + ' mg/dL' : t('커서까지 입력된 관측 없음', 'No readings by the cursor')}</p>
      <small>${source.method === 'joint' ? t('혈당과 유입 속도', 'Glucose + rate') : t('혈당만', 'Glucose only')} · ${source.noise} mg/dL · ${source.method === 'joint' ? 12 : 10} × ${source.method === 'joint' ? 12 : 10}</small>
      <label>${rule}<select id="gtp-policy">${options.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <label>${t('경로 조합', 'Pairing')}<select id="gtp-mix">
        <option value="0">${t('모두 교차', 'All pairs')}</option>
        <option value="0.5">${t('절반만 교차', 'Half crossed')}</option>
        <option value="1">${t('원래 조합', 'Original pairs')}</option>
      </select></label>
      <p id="gtp-rule"></p>
     </div>
     <div class="gtp-actions"><h3>${t('마시기 전 3시간', 'Prior three hours')}</h3>
      <div>${icon('swap', 'swap', t('A와 B 바꾸기', 'Swap A and B'))}${icon('defaults', 'reset', t('비교 조건 초기화', 'Reset histories'))}</div>
     </div>
     ${settings(t, 'A')}${settings(t, 'B')}
     <p id="gtp-support"></p>
     ${results(t)}
     <details class="gtp-how"><summary>${t('관측은 어떻게 반영하나요?', 'How are readings used?')}</summary>
       <p>${t('기준 방문의 관측이 각 경로에 주는 무게를 정합니다. 새 방문은 모두 0분부터 이 가중치로 예측합니다. 두 방문의 실제 혈당은 입력하지 않습니다.', 'The reference sets one distribution over paths. Both new forecasts start at minute 0 with those weights. No readings from the target visits enter the predictions.')}</p>
       <p>${t('행은 유입, 열은 혈당 반응입니다. 밝을수록 가중치가 큽니다. 혈당 반응만 바꾸면 행별 총량이 같아 유입 예측은 그대로입니다.', 'Rows represent transit and columns glucose response. Brighter cells carry more weight. Updating only response keeps each row total and all appearance predictions fixed.')}</p>
       <div id="gtp-matrix" tabindex="0" role="group" aria-label="${t('가중치 탐색. 방향키로 이동합니다.', 'Explore weights with the arrow keys.')}"></div><output id="gtp-weight" aria-live="polite"></output>
       <p>${t('실험은 전신과 별도이며 행동에 대한 개인의 반응을 검증하지 못했습니다. 투약이나 건강 판단에 사용하지 마세요.', 'Separate experiment. Individual responses are unverified. Do not use for health decisions.')}</p>
     </details>
    </aside></div>`;
  }

  const xAt = (i, w) => 48 + ((w - 71) * i) / 120;
  function plot(t, r, key, contrast, width) {
    const w = Math.max(275, Math.round(width)),
      h = w > 530 ? 164 : 158,
      bottom = h - 26,
      top = 13;
    const rows = [],
      marks = [];
    function tracks(family) {
      const [a, b] = r.targets.map((target) => target[family][key]);
      if (contrast) rows.push({ values: b.map((v, i) => v - a[i]), family, index: 2 });
      else rows.push({ values: a, family, index: 0 }, { values: b, family, index: 1 });
    }
    if (r.distribution.mode !== 'none' && r.readings.length) tracks('prior');
    tracks('current');
    if (key !== 'appeared' && r.observed) {
      for (const { minute, means } of r.observed) {
        const [a, b] = means.map((v) => v[key]);
        if (contrast) marks.push([minute, b - a, 2]);
        else marks.push([minute, a, 0], [minute, b, 1]);
      }
    }
    const all = rows.flatMap((p) => Array.from(p.values)).concat(marks.map((p) => p[1]));
    const d = digits[key],
      minGap = 10 ** -d;
    const range = Math.max(minGap * 4, Math.max(0, ...all) - Math.min(0, ...all));
    const base = 10 ** Math.floor(Math.log10(range / 4));
    const step = Math.max(minGap, [1, 2, 2.5, 4, 5, 10].find((v) => v * base >= range / 4) * base);
    const lower = Math.min(0, Math.floor(Math.min(...all) / step)),
      upper = Math.max(1, Math.ceil(Math.max(...all) / step));
    const x = (m) => round(xAt(m, w), 2),
      y = (v) => round(bottom - ((bottom - top) * (v / step - lower)) / (upper - lower), 2);
    const ticks = [];
    for (let i = lower; i <= upper; i++) {
      const val = i * step,
        height = y(val);
      ticks.push(
        `<path d="M48 ${height}H${w - 23}" stroke="${i ? '#254055' : '#57768d'}"/><text x="40" text-anchor="end" y="${height}" dy="4">${Number(round(val, Math.min(4, d + 1)))}</text>`,
      );
    }
    for (let i = 0; i <= 120; i += 30)
      ticks.push(`<text text-anchor="middle" x="${x(i)}" y="${h - 6}">${i}</text>`);
    const paths = rows
      .map(({ values, family, index }) => {
        const faint = family === 'prior';
        const points = Array.from(values, (v, i) => x(i) + ',' + y(v)).join(' ');
        return `<polyline points="${points}" data-gtp-line="${family}" stroke="${colors[index]}" stroke-linejoin="round" stroke-width="${faint ? 1.8 : 2.45}" stroke-dasharray="${faint ? '6 5' : 'none'}" opacity="${faint ? 0.61 : 1}" fill="none"/>`;
      })
      .join('');
    const observed = marks
      .map(
        ([m, v, i]) =>
          `<circle data-gtp-observed="${m}" cx="${x(m)}" cy="${y(v)}" r="3.3" fill="#0c1a28" stroke="${colors[i]}" stroke-width="1.8"><title>${m} min · ${value(key, v, contrast)} ${units[key]}</title></circle>`,
      )
      .join('');
    const current = rows.filter((p) => p.family === 'current');
    const circles = current
      .map((p) => `<circle fill="${colors[p.index]}" stroke="#10202e" stroke-width="2" r="5"/>`)
      .join('');
    const name = fields(t)[key] + ' · ' + units[key] + ' · ' + (contrast ? 'B − A' : 'A · B') + ' · 0–120 min';
    const html = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${name}">${ticks.join('')}${paths}${observed}<g id="gtp-pin"><path d="M0 ${top - 5}V${bottom}" stroke="#a8c2d8" stroke-dasharray="3 3"/>${circles}</g></svg>`;
    const names = (contrast ? ['B − A'] : ['A', 'B'])
      .map((n, i) => `<span style="--gtp-ink:${colors[contrast ? 2 : i]}"><i></i>${n}</span>`)
      .join('');
    const legend =
      names +
      '<span>' +
      units[key] +
      '</span>' +
      (rows.length > current.length ? `<span class="gtp-faint"><i></i>${t('관측 전', 'Prior')}</span>` : '') +
      (marks.length ? `<span class="gtp-mark"><i></i>${t('학습 평균', 'Training mean')}</span>` : '');
    return { html, legend, x, y, w, current };
  }
  function matrix(t, r) {
    const { weights, n, rows, columns } = r.distribution;
    const peak = Math.max(...weights);
    const cells = Array.from(weights, (v, k) => {
      const i = Math.floor(k / n),
        j = k % n,
        label = `${i + 1} × ${j + 1} · ${round(100 * v, 3)}%`;
      return `<rect data-at="${k}" x="${j * 14 + 4}" y="${i * 14 + 4}" width="12" height="12" rx="2" fill="#75eed7" fill-opacity="${round(0.065 + 0.935 * Math.sqrt(v / peak), 3)}"><title>${label}</title></rect>`;
    }).join('');
    let bars = '';
    for (let i = 0; i < n; i++) {
      const start = i * 14 + 5,
        end = n * 14 + 7;
      bars += `<rect x="${end}" y="${start}" width="${round(rows[i] * 64, 2)}" height="10" fill="#8ec8ff" rx="2"/><rect y="${end}" x="${start}" height="${round(columns[i] * 64, 2)}" width="10" fill="#efb588" rx="2"/>`;
    }
    const side = n * 14 + 10 + Math.ceil(Math.max(...rows, ...columns) * 64);
    return `<svg role="img" aria-label="${t('경로별 가중치', 'Pair weights')} · ${n} × ${n}" viewBox="0 0 ${side} ${side}">${cells}${bars}</svg>`;
  }

  function create(node, t, source, previous, back) {
    const controller = new AbortController();
    const on = (el, name, handler) => el.addEventListener(name, handler, { signal: controller.signal });
    const q = (s) => node.querySelector(s),
      id = (k) => q('#gtp-' + k),
      btn = (k) => q('[data-gtp="' + k + '"]');
    const solver = F.create(source);
    node.innerHTML = markup(t, source);
    const stage = S.TransferStage.create(node, on);
    let metric = previous?.metric || 'glucose',
      contrast = !!previous?.contrast,
      m = previous?.minute ?? 60;
    let record,
      graph,
      timer = 0,
      job = 0,
      selected = -1;
    const fields = ['meal', 'bike', 'duration', 'lead'],
      sides = ['A', 'B'];
    const read = (side) => fields.map((k) => id(side + '-' + k).valueAsNumber);
    function set(side, values) {
      fields.forEach((k, i) => (id(side + '-' + k).value = values[i]));
    }
    function put(pair) {
      sides.forEach((s, i) => set(s, pair[i]));
    }
    const choices = (k) => id(k).value;
    const pressed = (k, active) => btn(k).setAttribute('aria-pressed', String(active));
    function inspect(next) {
      m = Math.max(0, Math.min(120, Math.round(next)));
      id('clock').value = m;
      id('time').textContent = '+' + m + ' min';
      stage.set(record.targets, m, metric);
      const [a, b] = record.targets.map(({ current }) => current[metric][m]);
      const delta = b - a;
      const [oldA, oldB] = record.targets.map(({ prior }) => prior[metric][m]);
      for (const [i, side] of sides.entries()) {
        id('now-' + side).textContent = value(metric, i ? b : a);
        id('old-' + side).textContent = value(metric, i ? oldB : oldA);
      }
      id('now-diff').textContent = value(metric, delta, true);
      const prev = oldB - oldA;
      let details =
        t('관측 전 차이 ', 'Prior gap ') +
        value(metric, prev, true) +
        '   ·   ' +
        t('갱신량 ', 'Revision ') +
        value(metric, delta - prev, true);
      const ref = metric !== 'appeared' && record.observed?.find((sample) => sample.minute === m);
      if (ref) {
        const [x, y] = ref.means;
        details += '   ·   ' + t('학습 평균 차이 ', 'Training gap ') + value(metric, y[metric] - x[metric], true);
      }
      id('info').textContent = details + '\u00a0' + units[metric];
      if (!graph) return;
      id('pin').setAttribute('transform', `translate(${graph.x(m)} 0)`);
      const pointers = id('pin').querySelectorAll('circle');
      graph.current.forEach((p, i) => pointers[i].setAttribute('cy', graph.y(p.values[m])));
    }
    function redraw() {
      if (!record) return;
      graph = plot(t, record, metric, contrast, id('plot').clientWidth);
      id('plot').innerHTML = graph.html;
      id('key').innerHTML = graph.legend;
      for (const el of node.querySelectorAll('[data-gtp-unit]')) el.textContent = units[metric];
      for (const k of keys) pressed(k, k === metric);
      pressed('difference', contrast);
      pressed('levels', !contrast);
      inspect(m);
    }
    function run() {
      if (job) cancelAnimationFrame(job);
      job = 0;
      const histories = sides.map((side) => {
        const values = read(side),
          input = C.manual(...values);
        fields.forEach((key, i) => (id(side + '-' + key + '-value').textContent = values[i]));
        const label = historyName(t, input);
        id(side + '-name').textContent = label;
        id('label-' + side).textContent = label;
        return input;
      });
      const policy = choices('policy'),
        mix = Number(choices('mix'));
      record = solver.solve(...histories, policy, mix);
      id('matrix').innerHTML = matrix(t, record);
      const { weights } = record.distribution;
      showCell(selected < 0 ? weights.indexOf(Math.max(...weights)) : selected);
      const hint = {
        both: t('유입과 혈당 반응을 함께 갱신합니다.', 'The weights can move across all pairs.'),
        transit: t(
          '유입 가중치를 바꾸고 혈당 반응의 조합별 비중을 유지합니다.',
          'Response shares stay fixed. Transit weights can change.',
        ),
        response: t(
          '혈당 반응만 갱신해 누적 유입량과 유입 속도를 유지합니다.',
          'Rates and grams stay fixed. Only the response weights change.',
        ),
        none: t('기준 방문의 혈당 관측을 반영하지 않습니다.', 'No reference reading affects these forecasts.'),
      };
      const fixed = mix === 1 && ['response', 'transit'].includes(policy);
      id('rule').textContent =
        source.past.length === 0
          ? t('반영할 관측이 없습니다.', 'No readings are available.')
          : fixed
            ? t(
                '원래 조합에는 각 행과 열에 경로가 하나뿐이라 가중치가 유지됩니다.',
                'One original pair per row and column. This restriction freezes all weights.',
              )
            : hint[policy];
      const equal = histories[0].carbs.every(
        (v, i) => v === histories[1].carbs[i] && histories[0].watts[i] === histories[1].watts[i],
      );
      id('support').textContent = equal
        ? t('두 입력이 같아 전체 구간에서 차이가 0입니다.', 'Identical inputs give a zero gap throughout.')
        : record.observed
          ? t(
              '빈 원은 배스대 12명의 학습 평균입니다. 개인별 차이에 대한 검증은 아래에서 확인하세요.',
              'Open circles are training means for 12 men at Bath. See below for the held-out comparison.',
            )
          : t(
              '이 조합에는 같은 조건에서 측정한 두 방문의 자료가 없습니다.',
              'No matching pair of study histories for these settings.',
            );
      redraw();
    }
    function showCell(k) {
      const { n, rows, columns, weights } = record.distribution;
      const i = Math.floor(k / n),
        j = k % n;
      if (k < 0 || k >= n * n) return;
      selected = k;
      q('#gtp-matrix [aria-current]')?.removeAttribute('aria-current');
      q('[data-at="' + k + '"]').setAttribute('aria-current', 'true');
      id('weight').innerHTML = `<b>${i + 1} × ${j + 1} · ${round(100 * weights[k], 3)}%</b><br>
        <strong>${t('행', 'Row')} ${i + 1} · ${round(100 * rows[i], 2)}%</strong>　
        <span>${t('열', 'Column')} ${j + 1} · ${round(100 * columns[j], 2)}%</span>`;
    }
    function highlight(e) {
      const cell = e.target.closest('[data-at]');
      if (cell && Number(cell.dataset.at) !== selected) showCell(Number(cell.dataset.at));
    }
    on(id('matrix'), 'pointerover', highlight);
    on(id('matrix'), 'click', highlight);
    on(id('matrix'), 'keydown', (e) => {
      const { n } = record.distribution;
      const key = e.key,
        col = selected % n;
      const jump = {
        ArrowLeft: col ? -1 : 0,
        ArrowRight: col < n - 1 ? 1 : 0,
        ArrowUp: -n,
        ArrowDown: n,
        Home: -selected,
        End: n * n - selected - 1,
      };
      if (!Object.hasOwn(jump, key)) return;
      e.preventDefault();
      e.stopPropagation();
      showCell(selected + jump[key]);
    });
    function clock(active) {
      clearInterval(timer);
      timer = 0;
      if (active) {
        if (m === 120) inspect(0);
        timer = setInterval(() => {
          if (document.hidden || !node.isConnected) return clock(false);
          inspect(m + 1);
          if (m === 120) clock(false);
        }, 140);
      }
      const label = active ? t('일시 정지', 'Pause') : t('재생', 'Play');
      btn('play').innerHTML = V.icon(active ? 'pause' : 'play', 16);
      btn('play').setAttribute('aria-label', label);
      btn('play').title = label;
      pressed('play', active);
    }
    function flush() {
      if (job) run();
    }
    function snapshot() {
      return {
        metric,
        contrast,
        minute: m,
        histories: sides.map(read),
        policy: choices('policy'),
        mix: choices('mix'),
      };
    }

    on(node, 'input', (e) => {
      if (e.target === id('clock')) {
        clock(false);
        return inspect(e.target.valueAsNumber);
      }
      if (!job) job = requestAnimationFrame(run);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) clock(false);
    });
    on(node, 'click', (e) => {
      const target = e.target.closest('[data-gtp]');
      if (!target || target.disabled) return;
      const k = target.dataset.gtp;
      flush();
      if (k === 'edit') return back(snapshot());
      if (stage.action(k)) return;
      if (k === 'play') return clock(!timer);
      if (k === 'extreme') {
        clock(false);
        const [a, b] = record.targets.map((p) => p.current[metric]);
        let best = 0;
        for (let i = 1; i <= 120; i++) if (Math.abs(b[i] - a[i]) > Math.abs(b[best] - a[best])) best = i;
        return inspect(best);
      }
      if (keys.includes(k)) {
        metric = k;
        return redraw();
      }
      if (k === 'levels' || k === 'difference') {
        contrast = k === 'difference';
        return redraw();
      }
      if (k === 'swap') put([read('B'), read('A')]);
      if (k === 'copyA') set('B', read('A'));
      if (k === 'copyB') set('A', read('B'));
      if (k === 'defaults') put(F.defaults(source.input.visit));
      run();
    });
    const surface = id('plot');
    function locate(e) {
      if (!graph) return;
      const b = q('#gtp-plot svg').getBoundingClientRect();
      inspect((120 * (((e.clientX - b.left) * graph.w) / b.width - 48)) / (graph.w - 71));
    }
    on(surface, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      surface.setPointerCapture(e.pointerId);
      clock(false);
      locate(e);
    });
    on(surface, 'pointermove', (e) => {
      if (surface.hasPointerCapture(e.pointerId)) locate(e);
    });
    put(previous?.histories || F.defaults(source.input.visit));
    id('policy').value = previous?.policy || 'both';
    id('mix').value = previous?.mix || '0';
    clock(false);
    run();
    const observer = new ResizeObserver(() => {
      if (surface.clientWidth !== graph.w && surface.clientWidth >= 275) redraw();
    });
    observer.observe(surface);
    return {
      records() {
        flush();
        return F.records(record);
      },
      dispose() {
        cancelAnimationFrame(job);
        clearInterval(timer);
        observer.disconnect();
        stage.dispose();
        controller.abort();
      },
    };
  }
  S.TransferLab = Object.freeze({ create });
})(globalThis);
