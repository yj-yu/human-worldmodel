/* Presentation shared by the walking editor, plot and validation tab. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    data = S.BreaksData;
  const fields = {
    calf: ['종아리 피부', 'Calf skin', '°C'],
    thigh: ['허벅지 피부', 'Thigh skin', '°C'],
    hr: ['심박수', 'Heart rate', 'bpm'],
    sbp: ['수축기 혈압', 'Systolic BP', 'mmHg'],
    dbp: ['이완기 혈압', 'Diastolic BP', 'mmHg'],
    map: ['평균동맥압', 'Mean pressure', 'mmHg'],
  };
  const models = {
    light: ['휴식 + 3.2 km/h', 'Rest + 3.2 km/h'],
    both: ['휴식 + 두 속도', 'Rest + both speeds'],
    duration: ['속도 가림', 'Speed hidden'],
    moderate: ['휴식 + 6 km/h', 'Rest + 6 km/h'],
  };
  const name = (t, k) => t(...fields[k]);
  const unit = (k) => fields[k][2];
  const signed = (v, places = 2) => {
    const num = Math.abs(v).toFixed(places);
    return (Number(num) === 0 ? '' : v > 0 ? '+' : '−') + num;
  };
  const btn = (id, s, b = s, more = '') =>
    `<button type="button" data-bk="${id}" aria-label="${s}" title="${s}" ${more}>${b}</button>`;
  function markup({ t }) {
    const metric = (k) => btn('pick-' + k, name(t, k), `<small>${name(t, k)}</small><b>—</b><em>${unit(k)}</em>`);
    const camera = (mode, ko, en) => btn('view-' + mode, t(ko, en));
    const title = t('한 줄로 두 일정을 만들기', 'Describe both walking schedules');
    const clock = t('두 일정의 공통 시간', 'Time on both schedules');
    const modelOptions = Object.entries(models)
      .map(([key, text]) => `<option value="${key}">${t(...text)}</option>`)
      .join('');
    return `<section id="bk-lab">
      <div id="bk-visual">
        <div id="bk-tools">
          <div class="bk-seg">${camera('aligned', '정렬', 'Aligned')}${camera('legs', '동작', 'Motion')}${camera('whole', '전신', 'Full body')}</div>
          <div class="bk-tools">${btn('reset', t('시점 초기화', 'Reset camera'), icon('focus'))}${btn('turn', t('90° 회전', 'Quarter turn'), icon('rotate'))}${btn('out', t('축소', 'Zoom out'), icon('remove'))}${btn('in', t('확대', 'Zoom in'), icon('add'))}</div>
        </div>
        <div id="bk-plot-area">
          <div id="bk-stage" tabindex="0" role="application" aria-label="${t('드래그하거나 방향키로 회전합니다. 허벅지 또는 종아리를 눌러 결과를 봅니다.', 'Drag or use arrow keys to rotate. Tap a thigh or calf to read the result.')}"></div>
          <div class="bk-stamp" id="bk-a"><b>A</b><span></span></div>
          <div class="bk-stamp" id="bk-b"><b>B</b><span></span></div>
          <div id="bk-limit" hidden>${t('외삽', 'Extrapolated')}</div>
          <div id="bk-color"><span>+2°</span><i></i><span>−2°</span></div>
          <div id="bk-legend">${t('걷지 않을 때와 비교한 피부 온도', 'Skin temperature vs no walk')} · °C</div>
          <div class="bk-lower" id="bk-left"></div><div class="bk-lower" id="bk-right"></div>
          <div id="bk-hidden" hidden></div>
        </div>
        <div id="bk-signals"><div><b>B − A</b><small>${t('학습 추정', 'Model')}</small></div>
          ${metric('calf')}${metric('thigh')}${metric('hr')}
          <label class="bk-more"><small></small><b></b><em>mmHg</em>${icon('down', 12)}
            <select id="bk-bp" aria-label="${t('혈압 지표 선택', 'Choose pressure measurement')}">${['sbp', 'dbp', 'map'].map((k) => `<option value="${k}">${name(t, k)}</option>`).join('')}</select>
          </label>
        </div>
        <div id="bk-graph">
          <div id="bk-chart-head"></div>
          <div id="bk-chart-wrap">
            <div id="bk-y"></div>
            <div id="bk-traces"><svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 720 108"></svg>
            <div id="bk-dots" aria-hidden="true"></div><i></i></div>
          </div>
          <div class="bk-ticks"></div>
        </div>
        <div id="bk-scrub">
          ${btn('play', t('시간 재생', 'Play timeline'), icon('play', 14))}
          <label for="bk-clock"><output id="bk-now"></output><small id="bk-offset"></small></label>
          <div id="bk-time"><input type="range" id="bk-clock" min="0" max="180" value="0" aria-label="${clock}"></div>
          ${btn('stride', t('보행 동작 반복', 'Loop one walking minute'), icon('walk', 16))}
          ${btn('next', t('다음 걷기 또는 측정 시각', 'Next walk or sample'), icon('forward', 16))}
        </div>
      </div>
      <aside id="bk-right-panel">
        <div class="bk-seg" id="bk-switch">
         ${btn('edit', t('일정 편집', 'Schedules'))}${btn('study', t('검증 결과', 'Validation'))}
        </div>
        <div id="bk-scroll">
          <div id="bk-model">
            <label for="bk-method">${t('학습 조건', 'Training data')}</label>
            <select id="bk-method">${modelOptions}</select>
            <div class="bk-seg">${btn('raw', t('측정값 차이', 'Raw difference'))}${btn('change', t('시작값 보정', 'Baseline change'))}</div>
            <p id="bk-scope"></p>
          </div>
          <div id="bk-edit">
           <div id="bk-anchor">
             <label for="bk-at">${t('비교 시작', 'Start at')}</label>
             <select id="bk-at"></select>
             ${btn('trial', t('연구 일정', 'Study walks'), icon('data', 14) + t('연구 일정', 'Study walks'))}
           </div>
           <div id="bk-command">
             <textarea id="bk-text" rows="2" autocomplete="off" spellcheck="false" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" aria-label="${title}" placeholder="${t('예) 10분 뒤 5분 걷기 vs 30분 뒤 5분 걷기', 'Try “rest vs walk at 4 km/h for 5 min”')}"></textarea>
             ${btn('parse', t('문장 적용', 'Use text'), icon('right', 17))}
           </div>
           <p id="bk-issue" role="alert" hidden></p>
           ${btn('cancel', t('문장 취소 · 표로 돌아가기', 'Discard text and return to rows'))}
           <div id="bk-rows"></div>
           <div id="bk-edit-bottom">${btn('swap', t('A와 B 바꾸기', 'Swap A and B'), icon('swap', 13) + ' A ↔ B')}${btn('import', t('현재 일정 불러오기', 'Reload schedule'), icon('reset', 13) + t('현재 일정', 'Reload current'))}</div>
           <p id="bk-note"></p>
          </div>
          <div id="bk-study" hidden></div>
        </div>
        <div id="bk-footer">
          <button type="button" data-w="breaks-csv" title="${t('시간별 예측 저장', 'Save minute predictions')}">CSV</button>
          <button type="button" data-w="breaks-apply">${icon('cube', 16)}${t('두 일정을 전신으로', 'Play in both bodies')}</button>
        </div>
      </aside>
    </section>`;
  }
  function editor(t, tracks, n) {
    return tracks
      .map((lane, j) => {
        const letter = 'AB'[j],
          unit = t('분', 'min');
        const label = t('일정 ', 'Schedule ') + letter;
        const entry = (e, i) => {
          const input = (field, max, min, step, desc) =>
            `<input aria-label="${label} · ${i + 1} · ${desc}" type="number" required data-lane="${j}" data-i="${i}" data-field="${field}" min="${min}" max="${max}" step="${step}" value="${e[field]}">`;
          const at = t('시작 후 경과 분', 'Minutes from start');
          return `<div class="bk-row">
        ${btn('goto-' + j + '-' + i, t('이 동작으로 이동', 'Show this walk'), icon('walk', 15))}
        ${input('at', n - 1, 0, 1, at)}${input('duration', n, 1, 1, t('지속 시간', 'Duration'))}${input('amount', 6.5, 1.6, 0.1, t('속도', 'Speed'))}
        ${btn('remove-' + j + '-' + i, t('걷기 삭제', 'Remove walk'), icon('close', 13))}
        </div>`;
        };
        return `<div class="bk-lane" data-side="${letter}">
       <div class="bk-lane-head"><b>${letter}</b><strong></strong>
         ${btn('add-' + j, label + ' · ' + t('걷기 추가', 'Add walk'), icon('add', 13) + t('걷기', 'Walk'))}</div>
       ${lane.length ? `<div class="bk-headings"><i></i><span>${t('시작 +', 'Start +')}${unit}</span><span>${t('길이 ', 'For ')}${unit}</span><span>km/h</span></div>` + lane.map(entry).join('') : ''}
      </div>`;
      })
      .join('');
  }

  function validation(t, k, method, target) {
    const s = data.channels[k][target],
      nameKey = name(t, k),
      err = (n) => n.toFixed(3);
    const diff = s.score[method] - s.score.zero;
    const line = (caption, nums) =>
      `<tr><th>${caption}</th>${nums.map((x) => `<td>${signed(x)}</td>`).join('')}</tr>`;
    const group = (what, answer) => `<div><small>${what}</small><b>${answer}</b></div>`;
    return `<h3>${nameKey} · ${unit(k)}</h3>
      <p>${t('21명에게서 시간과 길이를 맞춘 두 방문을 비교했습니다. 시속 6km에서 3.2km를 뺀 값입니다.', '21 adults walked for the same durations at two speeds. Each difference is 6.0 minus 3.2 km/h.')}</p>
      <table><thead><tr><th>${t('시간', 'Time')}</th>${data.times.map((m) => `<td>${m}${t('분', ' min')}</td>`).join('')}</tr></thead>
      <tbody>${line(t('측정 평균', 'Observed'), s.observed)}${line(t('검증 예측', 'Held out'), s.average[method])}</tbody></table>
      <div class="bk-stats">${group(t('오차 · 차이 0', 'MAE · zero'), err(s.score.zero))}${group(t('오차 · 학습', 'MAE · model'), err(s.score[method]))}${group(t('오차 증감', 'MAE shift'), signed(diff, 3))}</div>
      <p>${t('각 사람의 모든 방문을 학습에서 제외하고 60분·120분의 평균 절대오차를 구했습니다. 음수면 오차가 줄었습니다. 실시간 예측은 전체 21명으로 학습했습니다.', 'Each person was held out with all visits. Negative shifts mean lower absolute error at 60 and 120 min. The live view uses coefficients estimated on all 21 people.')}</p>
      ${method === 'light' ? `<div class="bk-ci"><b>${t('20명씩 학습', 'Train on 20')} · ${t('개선', 'Improved')} ${s.wins}/21</b><span>${t('재학습 95% 구간', 'Refit 95% interval')} [${s.refit.map((v) => signed(v, 3)).join(', ')}]</span></div>` : ''}
      <p>${method === 'light' ? t('빠른 걷기는 학습에서 뺐습니다. 1만 번 사람을 다시 뽑을 때 평가 대상의 모든 사본을 제외했습니다.', 'Training excluded the faster walks. Each of 10,000 participant draws excludes all copies of the person being tested from fitting.') : method === 'moderate' ? t('느린 걷기를 학습에서 뺐습니다.', 'Training excluded the slower walks.') : method === 'duration' ? t('두 속도를 같은 걷기로 입력해 속도 차이를 가렸습니다.', 'Both speeds are encoded as the same walk.') : t('두 속도 모두 학습에 사용했습니다.', 'Training includes both speeds.')}</p>
      <p>${t('주 분석은 시작값을 빼지 않은 심박, 느린 걷기 학습입니다. 시작값 보정 후 오차가 오히려 커졌습니다. 피부 온도와 혈압은 탐색 결과입니다.', 'The primary test uses raw pulse and slow walks. Error increased after baseline subtraction. Skin temperature and pressure are exploratory.')}</p>
      <p>${t('21명이 세 방문에서 휴식, 느린 걷기, 빠른 걷기를 무작위 순서로 수행했습니다. 50·100·150분에 각 5분 걸었습니다. 각 속도당 하루만 관측했습니다.', 'A randomized crossover with one day per condition. Participants sat continuously or walked for five minutes at minutes 50, 100 and 150.')}</p>
      <p class="bk-links">${data.source}<br>tools/evidence/BREAKS.md</p>
      <p>${t('원자료를 양쪽 다리 평균과 모델 계수로 가공했습니다.', 'Derived bilateral means and fitted coefficients.')} Antônio Ribeiro Neto · Figshare v1 · CC BY 4.0</p>`;
  }
  function chart($, t, pair, result, key) {
    const n = pair.n,
      row = result.differences[key],
      pulse = key === 'hr';
    const measured = data.times
      .map((m) => [m, S.Breaks.observation(result.paths, key, result.target, m)])
      .filter(([, v]) => v !== null);
    const all = [0, ...row, ...measured.map((p) => p[1])];
    if (pulse) all.push(...pair.physical, ...pair.network);
    const min = unit(key) === '°C' ? 0.12 : 0.75;
    const high = Math.max(min, ...all),
      low = Math.min(-min, ...all);
    const x = (m) => +((m * 720) / n).toFixed(2),
      y = (v) => +(6 + ((high - v) / (high - low)) * 78).toFixed(2);
    const lines = (points, style, step = 1) =>
      `<path class="${style}" d="${points.map((v, i) => (i ? 'L' : 'M') + x(i * step) + ' ' + y(v)).join('')}"/>`;
    const title = `<b>${name(t, key)} · B − A</b><span>${t('학습', 'Model')}</span>`;
    const legend = pulse
      ? `<span>${t('전신', 'Body')}<strong id="bk-physical"></strong></span><span ${pair.network.length ? '' : 'hidden'}>GRU<strong id="bk-network"></strong></span>`
      : '';
    const dots = measured.length ? `<span class="bk-observed">${t('연구 평균', 'Trial mean')}</span>` : '';
    $('chart-head').innerHTML = title + legend + dots;
    $('y').innerHTML = [high, 0, low]
      .map((v) => `<span>${v ? signed(v, unit(key) === '°C' ? 2 : 1) : unit(key)}</span>`)
      .join('');
    const svg = $('traces').querySelector('svg');
    const bands = pair.tracks
      .map(
        (events, i) =>
          `<path class="bk-interval-${i}" d="M0 ${93 + 10 * i}H720"/>` +
          events
            .map(
              (e) =>
                `<rect x="${x(e.at)}" width="${x(e.duration)}" y="${90 + i * 10}" height="6" rx="2" class="bk-bout-${i}"/>`,
            )
            .join(''),
      )
      .join('');
    const ticks = [...new Set([0, ...data.times.filter((v) => v < n), n])].filter(
      (v) => !v || v === n || v / n < 0.87,
    );
    const ticksEl = $('graph').querySelector('.bk-ticks');
    ticksEl.innerHTML = ticks
      .map(
        (m) =>
          `<button type="button" style="left:${(100 * m) / n}%" data-bk="jump-${m}">+${m}${t('분', 'm')}</button>`,
      )
      .join('');
    svg.innerHTML =
      ticks.map((m) => `<path class="bk-grid" d="M${x(m)} 2V108"/>`).join('') +
      `<path class="bk-baseline" d="M0 ${y(0)}H720"/>` +
      bands +
      (pulse ? lines(pair.physical, 'bk-physical') + lines(pair.network, 'bk-network', 5) : '') +
      lines(row, 'bk-model');
    $('dots').innerHTML = measured
      .map(([m, v]) => `<i style="left:${(100 * m) / n}%;top:${(100 * y(v)) / 108}%"></i>`)
      .join('');
    return (m) => {
      if (pulse) {
        $('physical').textContent = ' ' + signed(pair.physical[m], 1);
        $('network').textContent =
          m % 5 === 0 && m / 5 < pair.network.length ? ' ' + signed(pair.network[m / 5], 1) : ' —';
      }
      const needle = $('traces').querySelector(':scope > i');
      needle.style.left = (m * 100) / n + '%';
      needle.style.setProperty('--cursor-y', (100 * y(row[m])) / 108 + '%');
    };
  }
  S.BreaksView = Object.freeze({ markup, editor, validation, chart, name, unit, models, signed });
})(globalThis.HWMStudio);
