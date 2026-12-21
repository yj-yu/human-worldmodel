/* Paired sensor forecasts in I. State, imported histories and controls
 * belong to this open dialog only. No network, persistence or markup from files. */
(function (S) {
  'use strict';
  const F = S.MealFork,
    V = S.WorldView,
    num = S.MealChart.number,
    test = S.DelayData.test;
  const axis = ['glucose', 'pulse'],
    units = ['mg/dL', 'bpm'],
    names = ['A', 'B'];
  const btn = (k, v, a = '') => `<button type="button" data-mf="${k}" ${a}>${v}</button>`;
  const choices = (entries) =>
    Object.entries(entries)
      .map(([key, name]) => `<option value="${key}">${name}</option>`)
      .join('');
  const labels = (t) => ({
    original: t('기본 GRU', 'Base GRU'),
    delay: t('섭취 지연 GRU', 'Delayed GRU'),
    last: t('직전 혈당 학습', 'Last CGM refit'),
    spaced: t('15분 간격 8개', '8 at 15 min'),
    recent: t('최근 혈당 8개', 'Last 8 CGMs'),
    masked: t('실행 때만 가림', 'Mask at test'),
  });
  const readingNames = (t) => ({
    original: t('기본 GRU', 'Base GRU'),
    last: t('직전 혈당 학습', 'Last CGM refit'),
    masked: t('실행 때만 가림', 'Mask at test'),
    spaced: t('15분 간격 8개', '8 at 15 min'),
    recent: t('최근 혈당 8개', 'Last 8 CGMs'),
    hold: t('직전 값 유지', 'Hold last'),
  });
  function benchmark(t) {
    const { brno, duke } = S.HistoryData.test;
    const names = readingNames(t);
    const row = (key) =>
      `<tr><th scope="row">${names[key]}</th><td>${num(brno.mae[key], 2)}</td><td>${num(duke.mae[key], 2)}</td></tr>`;
    const limits = (name) => duke[name].map((x) => num(x, 2, true)).join(', ');
    return `<details id="mf-memory"><summary>${t('혈당 이력과 예측 오차', 'Glucose history and error')}</summary>
    <div class="mf-live" id="mf-effect"></div>
    <p>${t('이력의 혈당을 얼마나 남길지 바꿔 보세요. 맥박과 과거 일정은 그대로입니다. 직전 혈당 학습은 마지막 한 값만 보도록 다시 훈련했습니다. 실행 때만 가림은 기본 모델에서 앞선 혈당을 숨깁니다.', 'Choose how much past glucose to retain. Pulse and prior logs stay fixed. Last CGM refit trained with just the final glucose. Mask at test hides earlier readings only at inference.')}</p>
    <p>${t('두 가지 8개 모델은 각각 15분 간격과 최근 40분의 5분 간격으로 학습했습니다. 빠진 관측은 비워 둡니다.', 'The eight-bin models trained at 15 min intervals or every 5 min over the last 40 min. Missing samples stay missing.')}</p>
    ${V.btn('meal-fork-selected', t('실선 모델의 가중치와 설정, 단위, 출처', 'Solid model with weights, settings, units and credit'), t('실선 모델 받기 · JSON', 'Get solid model · JSON'))}
    <table id="mf-accuracy">
       <caption>${t('60분 혈당 평균 절대오차', '60 min glucose MAE')} · mg/dL</caption>
       <thead><tr><th>${t('미래 숨김', 'No future logs')}</th><th>Brno<br>${brno.people}${t('명', ' people')}</th><th>Duke<br>${duke.people}${t('명', ' people')}</th></tr></thead>
       <tbody>${Object.keys(names).map(row).join('')}</tbody>
    </table>
    <small>${t('듀크 오차 차이의 95% 구간', 'Duke 95% limits for paired differences')}<br>
      ${t('기본 − 직전 혈당 학습', 'Base − last CGM refit')} [${limits('original_minus_last')}]<br>
      ${t('15분 간격 − 최근 8개', 'Spaced − last eight')} [${limits('spaced_minus_recent')}]</small>
    <p>${t('브르노에서는 매번 다른 사람을 빼고 학습했습니다. 듀크에서는 브르노에서 학습한 가중치를 고정했습니다. 오차는 사람마다 같은 비중으로 집계했습니다. 현재 입력에 대한 신뢰 구간은 아닙니다.', 'People were held out during training in Brno. Duke used fixed Brno weights. Each person counts equally. These intervals describe group error differences. Personal uncertainty is unknown.')}</p>
    <small>BUT CGM 1.0.0 · CC BY 4.0<br>BIG IDEAs Lab 1.1.3 · ODC-By 1.0<br>tools/evidence/HISTORY.md</small></details>`;
  }
  const sensors = (t) => [t('연속혈당', 'Glucose'), t('맥박', 'Pulse')];
  function stage({ t }) {
    const fields = S.MealChart.fields(t);
    return `<section id="mf-monitor" hidden>
    <div id="mf-head">
     <div class="mw-strip">${sensors(t)
       .map((v, i) => btn('axis' + i, v))
       .join('')}</div>
     <div id="mf-values">${['A', 'B', 'B − A'].map((v, i) => `<span class="mw-lane-${i}">${v} <b id="mf-value${i}"></b></span>`).join('')}<small id="mf-unit"></small></div>
     <label id="mf-overlay"><input id="mf-ref" type="checkbox" checked> <span id="mf-ref-label"></span></label>
    </div>
    <div id="mf-chart" role="img"></div>
    <div id="mf-time">
     ${btn('play', V.icon('play', 15), `aria-label="${t('예측 재생', 'Play forecast')}"`)}
     <time id="mf-now"></time>
     <input type="range" id="mf-horizon" min="1" max="24" step="1" value="12" aria-label="${t('예측할 시점', 'Forecast horizon')}">
     <div class="mw-strip">${test.minutes.map((m) => btn('t' + m, '+' + m)).join('')}</div>
    </div>
    <div id="mf-caption">
      <span id="mf-focus"></span><span id="mf-marks">${t('위쪽 막대는 식사 시작 · 분', 'Bars mark meal starts · min')}</span>
      <label>3D <select id="mf-body" aria-label="${t('장기 수치', 'Body readout')}">${choices(
        Object.fromEntries(
          Object.entries(fields)
            .filter(([k]) => k !== 'sensor')
            .map(([k, [n]]) => [k, n]),
        ),
      )}</select></label>
    </div>
    <p id="mf-independence">${t('3D 수치는 선택한 이력과 두 일정으로 계산합니다. 센서 예측과 파일은 장기·요당 계산에 쓰지 않습니다.', '3D uses the selected history and the two schedules. Sensor forecasts and files never drive organs or urine.')}</p>
  </section>`;
  }
  function markup({ t }) {
    return `<section id="mw-forecast" hidden>
   <div class="mw-between"><strong>${t('예측 시작', 'Start forecast')}</strong><b id="mf-start"></b>
    ${btn('split', t('첫 차이', 'First split'))}</div>
   <div id="mf-shift">${btn('minus', '−5', `aria-label="${t('5분 전', 'Five minutes earlier')}"`)}
    <input id="mf-origin" type="range" min="0" step="1" aria-label="${t('이력과 미래의 경계', 'History cutoff')}">${btn('plus', '+5', `aria-label="${t('5분 뒤', 'Five minutes later')}"`)}
   </div>
   <div id="mf-methods">
    <label>${t('바꿀 조건', 'Switch')}<select id="mf-scope">${choices({ meals: t('식사만', 'Meals only'), all: t('시작 이후 일정', 'All new events') })}</select></label>
    <label>${t('공개할 기록', 'Reveal')}<select id="mf-policy">${choices({ F: t('전부', 'All logs'), T: t('식사량 제외', 'Omit doses'), H: t('모두 숨김', 'No logs'), M: t('식사만', 'Meals only'), A: t('활동과 수면', 'Motion, sleep') })}</select></label>
   </div>
   <div id="mf-schedules"></div><p id="mf-fixed" hidden></p>
   <div id="mf-matrix" role="group" aria-labelledby="mf-title">
    <div class="mw-between"><strong id="mf-title"></strong><small id="mf-matrix-unit"></small></div>
    <div class="mf-row mf-columns"><span>${t('이력', 'Past')}</span><span id="mf-col0"></span><span id="mf-col1"></span><span>B − A</span></div>
    ${names.map((n, i) => btn('row' + i, `<b>${n}</b><span></span><span></span><strong></strong>`, 'class="mf-row"')).join('')}
    <p id="mf-note"></p>
   </div>
   <div id="mf-models">
     <label><span>${t('실선', 'Solid')}</span><select id="mf-model" aria-label="${t('실선 모델', 'Solid model')}">${choices(labels(t))}</select></label>
     <label><span id="mf-pair-label"></span><select id="mf-compare" aria-label="${t('비교 모델', 'Comparison model')}"><optgroup label="${t('자동 선택', 'Auto pair')}"><option value="auto"></option></optgroup><optgroup label="${t('직접 선택', 'Fixed comparison')}">${choices(labels(t))}</optgroup></select></label>
   </div>
   <p id="mf-retained"></p>
   <p id="mf-warning" role="status" hidden></p>
   <div id="mf-source"></div><p id="mf-locked" hidden></p>
   <div class="mw-between" id="mf-exports">${btn('use', V.icon('pair', 15) + t('선택한 두 일정 편집', 'Edit selected pair'))}
    ${V.btn('meal-fork-csv', t('두 모델의 네 경로 예측', 'Four paths for the selected pair'), V.icon('import', 15) + 'CSV')}</div>
   <details id="mf-manual"><summary>${t('가상 이력 · 혈당과 맥박 조절', 'Edit a hypothetical history')}</summary>
    <form id="mf-points" autocomplete="off">
     <div class="mw-between"><label>${t('바꿀 이력', 'Edit history')} <select id="mf-edit-row"><option value="0">A</option><option value="1">B</option></select></label>
      ${btn('match', t('마지막 값 맞추기', 'Match last values'))}</div>
     <p>${t('세 시점의 값을 직선으로 이은 가상 이력입니다. 마지막 값을 다른 이력과 맞추고, 그 전의 상승·하강 폭을 바꿔 보세요.', 'Create a hypothetical history by joining three points. Match final levels to the other row, then adjust the earlier rise or fall.')}</p>
     <div id="mf-anchors">
      <small>min</small><small>${t('혈당', 'CGM')} mg/dL</small><small>${t('맥박', 'Pulse')} bpm</small>
      ${F.anchors
        .map((n, i) => {
          const m = (n + 1) * F.step - F.span;
          return `<span>${m}</span>${[0, 1].map((k) => `<input id="mf-v${i}${k}" type="number" inputmode="decimal" min="${k ? 35 : 40}" max="${k ? 220 : 400}" step="any" required aria-label="${m} min · ${sensors(t)[k]} ${units[k]}">`).join('')}`;
        })
        .join('')}
     </div>
     ${btn('anchor', t('직전 혈당과 맥박 세 점 맞추기', 'Match final glucose and three pulse points'))}
     <div id="mf-synthetic" class="mw-between">${btn('restore', t('모의값 복원', 'Restore simulation'))}<button type="submit">${t('가상 이력 적용', 'Set history')}</button></div>
     <p id="mf-entry" role="status"></p>
     <p>${t('적용하면 해당 행의 CSV 이력을 대체하고 예측 시작점을 고정합니다. 0분은 직전 5분 구간의 끝입니다.', 'Applying replaces a CSV on that row and locks the cutoff. Zero is the end of the last history bin.')}</p>
    </form>
   </details>
   ${benchmark(t)}
   <details id="mf-study"><summary>${t('두 이력의 변화량과 검증 결과', 'Changes and validation')}</summary>
     <div id="mf-gaps"></div><p id="mf-order"></p>
     <p>${t('각 이력의 직전 값을 뺀 변화량끼리 비교합니다. 마지막은 이력을 고정하고 선택한 조건을 바꾼 차이를 두 행에서 평균합니다.', 'Compare changes from the last value in each history. The final line averages the within-row differences.')}</p>
     <div id="mf-score"></div>
     <p>${t('브르노 56명으로 학습했습니다. 듀크에서 첫 30분 안에 식사를 기록한 구간에 실제 일정을 주고 30·60·120분 오차를 사람마다 평균했습니다. 개인별 식사 효과는 검증되지 않았습니다.', 'Trained on 56 people in Brno. For Duke windows with meals in the first 30 min, the models saw logged plans. MAE averages 30, 60 and 120 min per person. Individual meal effects remain unverified.')}</p>
     <small>BUT CGM 1.0.0 · CC BY 4.0<br>BIG IDEAs Lab 1.1.3 · ODC-By 1.0<br>tools/evidence/DELAY.md</small>
     ${V.btn('meal-fork-model', t('지연 모델 가중치와 단위, 출처', 'Delayed model with units and credit'), t('섭취 지연 GRU 받기 · JSON', 'Get delayed GRU · JSON'))}
   </details>
   <details id="mf-local"><summary>${t('내 센서 이력 CSV 불러오기', 'Use local sensor histories')}</summary>
   <p>${t('각 행의 시작 직전 2시간을 교체합니다. 과거 일정은 그대로 둡니다. 두 이력의 시각을 같은 기준으로 맞추세요. 파일을 넣으면 예측 시작이 잠깁니다.', 'Replace the previous two hours of either row. Past events stay in place. Align both files to the same clock. Loading a file locks the cutoff.')}</p>
   <p>${t('5분씩 24행 · CGM 40~400 mg/dL · 맥박 35~220 bpm. 각각 18개 이상, 마지막 두 값은 필수입니다. 누락은 빈칸으로 둡니다.', '24 five-minute rows · CGM 40–400 mg/dL · pulse 35–220 bpm. At least 18 of each, including both last values. Leave gaps blank.')}</p>
   ${names.map((n, i) => `<div class="mf-file"><label>${n}<input id="mf-file${i}" type="file" accept=".csv,text/csv"></label>${btn('clear' + i, t('지우기', 'Clear'), `aria-label="${n} ${t('파일 지우기', 'clear file')}"`)}</div>`).join('')}
   <div id="mf-error" role="alert"></div>
   ${V.btn('meal-fork-template', t('이력용 빈 CSV 양식', 'Blank history CSV'), t('입력 양식 받기', 'Get template'))}
   <p>${t('8 KiB 이내 UTF-8. 이 창에서만 보관하고 일정 변경·창 닫기 시 지웁니다. 예측 CSV에는 파생 수치가 포함됩니다.', 'UTF-8, up to 8 KiB. Files stay in this dialog and clear on schedule changes or close. Forecast CSV contains derived values.')}</p>
   </details>
   <p>${t('새로 시작한 식사와 운동을 5분씩 묶습니다. 진행 중인 섭취와 운동은 시작한 이력을 따릅니다. 물·배뇨와 환경은 장기 모형에만 직접 입력됩니다.', 'Starts are grouped into five-minute bins. Ongoing meals and motion follow the original history. Water, voids and environment enter only the body solver directly.')}</p>
   </section>`;
  }

  function create(host, on, l, ui) {
    const { t, at, eventName } = l,
      get = (id) => host.querySelector('#mf-' + id),
      control = (k) => host.querySelector(`[data-mf="${k}"]`),
      press = (k, b) => control(k).setAttribute('aria-pressed', String(b));
    const chart = S.MealForkChart.create(get('chart'), on, l, seek),
      models = labels(t);
    const uploads = [null, null],
      tokens = [0, 0];
    let pair,
      result,
      visible = null,
      origin,
      row = 0,
      tick = 12,
      channel = 0,
      runId = 0,
      active = false,
      frame = 0;
    const model = () => get('model').value;
    const reference = () => F.reference(model(), get('compare').value);
    const locked = () => uploads.some(Boolean);
    const minutes = () => tick * F.step;
    const report = (id, text) => {
      get(id).textContent = text;
      get(id).hidden = !text;
    };
    const change = (id, v) => (get(id).textContent = num(v, 1, true));
    function stamp(n) {
      return at(pair.start, n);
    }
    function stop() {
      if (!runId) return;
      clearInterval(runId);
      runId = 0;
      const b = control('play');
      b.innerHTML = V.icon('play', 15);
      b.setAttribute('aria-label', t('예측 재생', 'Play forecast'));
    }
    function play() {
      if (runId) return stop();
      if (tick === F.horizon) move(1);
      const b = control('play');
      b.innerHTML = V.icon('pause', 15);
      b.setAttribute('aria-label', t('정지', 'Pause'));
      runId = setInterval(() => {
        move(tick + 1);
        if (tick >= F.horizon) stop();
      }, 340);
    }
    function study(matrix) {
      const { direct, swapped, shared } = matrix;
      const gaps = [
        [t('원래 순서', 'Own schedules'), direct],
        [t('맞바꾼 순서', 'Swapped schedules'), swapped],
        [t('두 행의 B − A 평균', 'Mean of the two gaps'), shared],
      ];
      get('gaps').innerHTML = gaps
        .map(([k, v]) => `<div><span>${k}</span><b>${num(v, 1, true)} ${units[channel]}</b></div>`)
        .join('');
      const sign = F.directions(result, model(), channel);
      const text =
        sign === null
          ? t('비교할 예측이 부족합니다.', 'Incomplete forecasts.')
          : sign === 0
            ? t('적어도 한 이력에서 평균 차이가 0입니다.', 'At least one mean gap is zero.')
            : sign < 0
              ? t('두 이력에서 B − A의 부호가 반대입니다.', 'B − A has opposite signs across histories.')
              : t('두 이력에서 B − A의 부호가 같습니다.', 'B − A has the same sign across histories.');
      get('order').textContent = t('30·60·120분 평균 · ', 'Mean at 30, 60 and 120 min · ') + text;
      const r = test[axis[channel]],
        label = t('평균 절대오차', 'MAE');
      get('score').innerHTML =
        `<b>Duke · ${test.people}${t('명', ' people')} · ${test.windows}${t('구간', ' windows')}</b>
   <small>${sensors(t)[channel]} · ${label} · ${units[channel]}</small>
   <div><span>${models.original}</span><b>${num(r.original, 2)}</b></div>
   <div><span>${models.delay}</span><b>${num(r.delay, 2)}</b></div>
   <small>Δ ${num(r.delay - r.original, 3, true)} · 95% [${r.limits.map((x) => num(x, 2, true)).join(', ')}]</small>`;
    }
    function modelEffect(data, item) {
      const key = model(),
        comparison = reference(),
        unit = units[channel];
      const series = F.readings(item.prefix, key);
      const n = series.filter((p) => p[0] !== null).length;
      const total = series.filter((p) => p[1] !== null).length;
      const visible = series.filter((p) => p[channel] !== null).length;
      const values = data.rows[row],
        prior = F.matrix(result, comparison, tick, channel).rows[row];
      const description =
        names[row] +
        ' · ' +
        t('실선 입력', 'Solid inputs') +
        ' · ' +
        t('혈당 ', 'CGM ') +
        n +
        '/24 · ' +
        t('맥박 ', 'Pulse ') +
        total +
        '/24';
      get('retained').textContent =
        description +
        (key === 'masked'
          ? t(' · 실행 때만 앞선 혈당 숨김', ' · Test-only mask')
          : t(' · 채운 점만 사용', ' · Filled dots used'));
      const diff = (x, y) => (x === null || y === null ? null : x - y);
      const line = (label, a, b, sign = false) =>
        `<div><span>${label}</span><b>${num(a, 1, sign)}</b><b>${num(b, 1, sign)}</b></div>`;
      get('effect').innerHTML =
        `<div><span>${names[row]} · +${minutes()} ${t('분', 'min')} · ${unit}</span><b>A</b><b>B</b></div>` +
        line(models[key], values.a, values.b) +
        line(models[comparison], prior.a, prior.b) +
        line(t('실선 − 점선', 'Solid − dashed'), diff(values.a, prior.a), diff(values.b, prior.b), true);
      return visible;
    }
    function timeline() {
      const data = F.matrix(result, model(), tick, channel);
      const shown = data.rows[row],
        unit = units[channel],
        item = result.rows[row];
      get('now').textContent = stamp(origin + minutes()) + '  +' + minutes();
      get('horizon').value = tick;
      get('horizon').setAttribute('aria-valuetext', get('now').textContent + t('분', ' min'));
      for (const m of test.minutes) press('t' + m, m === minutes());
      for (const i of [0, 1]) press('axis' + i, i === channel);
      [shown.a, shown.b].forEach((v, j) => {
        get('value' + j).textContent = num(v);
      });
      change('value2', shown.gap);
      get('unit').textContent = unit;
      get('ref-label').textContent = t('점선 · ', 'Dashed · ') + models[reference()];
      const retained = modelEffect(data, item);
      get('title').textContent =
        sensors(t)[channel] + t(' 예측 · +', ' forecast · +') + minutes() + t('분', ' min');
      get('matrix-unit').textContent = unit;
      data.rows.forEach((v, i) => {
        const b = control('row' + i);
        press('row' + i, row === i);
        [v.a, v.b, v.gap].forEach((n, j) => {
          b.children[j + 1].textContent = num(n, 1, j === 2);
        });
        b.setAttribute(
          'aria-label',
          t('이력 ', 'History ') +
            names[i] +
            ', A ' +
            num(v.a) +
            ', B ' +
            num(v.b) +
            ', B − A ' +
            num(v.gap, 1, true) +
            ' ' +
            unit,
        );
      });
      const subject = names[row] + t(' 이력', ' history');
      get('focus').textContent = subject + ' · ' + stamp(origin) + t(' 출발', ' start');
      get('marks').hidden =
        !['F', 'T', 'M'].includes(result.mode) || !item.plans.some((v) => v.log?.future.some((x) => x.meal));
      const detail =
        subject + ' · ' + get('title').textContent + ' · A ' + num(shown.a) + ', B ' + num(shown.b) + ' ' + unit;
      chart.draw(
        {
          row: item,
          model: model(),
          channel,
          comparison: reference(),
          reference: get('ref').checked,
          origin: item.prefix.clock,
          mode: result.mode,
          tick,
        },
        detail +
          ' · ' +
          models[model()] +
          ' · ' +
          retained +
          '/24' +
          (get('ref').checked ? ' · ' + get('ref-label').textContent : ''),
      );
      study(data);
    }
    function move(t) {
      tick = Math.max(1, Math.min(t, F.horizon));
      timeline();
      ui.show(visible, origin + minutes(), row);
    }
    function seek(t) {
      stop();
      move(t);
    }
    function asText(draft) {
      const events =
        draft?.events
          .filter(
            (e) =>
              e.kind !== 'sleep' &&
              e.at >= origin &&
              e.at < origin + F.span &&
              (result.scope === 'all' || e.kind === 'meal'),
          )
          .sort((a, b) => a.at - b.at) || [];
      return (
        events
          .map((e) => {
            const label =
              e.kind === 'meal'
                ? e.items
                  ? S.Foods.describe(e.items, t)
                  : t('탄수화물 ', 'Carbs ') + num(e.amount) + ' g'
                : eventName(e.kind);
            return stamp(e.at) + ' ' + label;
          })
          .join(' · ') ||
        (result.scope === 'meals' ? t('새 식사 없음', 'No new meal') : t('새 일정 없음', 'No new event'))
      );
    }
    function explain() {
      const notes = new Set(),
        sub = result.rows[row];
      const value = names[row] + t(' 이력에서 두 경로를 봅니다.', ' history selected.');
      const same =
        (result.mode === 'H' || (result.mode === 'A' && result.scope === 'meals')) &&
        sub.plans.every((p) => p.steps > 0);
      const eq = result.rows[0].prefix,
        other = result.rows[1].prefix;
      const identical =
        JSON.stringify(eq.series) === JSON.stringify(other.series) &&
        JSON.stringify(eq.log.past) === JSON.stringify(other.log.past);
      const hint = identical
        ? t('두 이력이 같습니다. 시작을 늦춰 보세요.', 'Histories match. Try a later start.')
        : t('다른 행을 눌러 이력을 바꿉니다.', 'Select another row to change history.');
      get('note').textContent =
        value +
        ' ' +
        (same
          ? t(
              '미래의 차이를 숨겨 한 행의 두 예측이 같습니다.',
              'The hidden changes give identical forecasts in a row.',
            )
          : hint);
      const source = (prefix) =>
        prefix.source === 'manual'
          ? t('가상 이력', 'Hypothetical')
          : prefix.external
            ? 'CSV'
            : prefix.held
              ? t('초깃값 유지 ', 'Held ') + prefix.held + t('분', ' min')
              : t('전신 모의', 'Simulated');
      get('source').innerHTML = result.rows
        .map(
          ({ prefix: p }, i) =>
            `<div><span>${names[i]} · ${source(p)}</span><b>${num(p.last[0])} mg/dL · ${num(p.last[1], 0)} bpm</b></div>`,
        )
        .join('');
      const kinds = new Set();
      for (const { prefix, plans } of result.rows) {
        if (prefix.outside)
          notes.add(
            t(
              '이력 값이 센서 범위 밖이라 그 행의 예측을 생략합니다.',
              'Out-of-range history. That row is withheld.',
            ),
          );
        for (const p of plans) {
          if (p.error) {
            notes.add(
              p.error === 'count'
                ? t('16개 조건 한도를 넘는 조합입니다.', 'A combination exceeds 16 events.')
                : t('진행 중인 동작과 겹친 조합은 생략합니다.', 'An ongoing action conflicts with a new event.'),
            );
            continue;
          }
          if (p.log.clipped.length > p.limit.caps.length)
            notes.add(
              t(
                '한도를 넘는 식사량은 숨겨져 있습니다. 이 예측에는 실제 양이 반영되지 않습니다.',
                'An over-limit dose is hidden. Its actual size does not enter these predictions.',
              ),
            );
          if (p.limit.drinks.length)
            notes.add(t('포도당 음료부터 예측을 생략합니다.', 'Forecasts stop at glucose drinks.'));
          if (p.limit.caps.length)
            notes.add(
              t(
                '5분당 탄수화물 150·지방 60·단백질 75 g 한도를 넘은 시점부터 센서 예측을 생략합니다.',
                'Forecasts stop at bins over 150 g carbs, 60 g fat or 75 g protein.',
              ),
            );
          if (p.log.missing.some((o) => !p.log.drinks.includes(o) && (o < 0 || ['F', 'M'].includes(result.mode))))
            notes.add(
              t(
                '지방·단백질 누락 시 해당 식사는 시각만 사용합니다.',
                'Missing macros. Only the meal time is used for that bin.',
              ),
            );
          p.log.ignored.forEach((k) => kinds.add(eventName(k)));
        }
      }
      if (kinds.size)
        notes.add(t('센서 모델에 직접 넣지 않음 · ', 'No direct sensor input · ') + [...kinds].join(', '));
      if (result.mode !== 'F')
        notes.add(t('기록을 숨겨도 3D는 전체 일정을 씁니다.', '3D still uses all scheduled events.'));
      report('warning', [...notes].join(' '));
      get('source').title = sub.prefix.external ? t('센서 입력에만 반영', 'Only sensor history changes') : '';
      const kept = pair.lanes[row].draft.events.filter(
        (e) =>
          e.kind !== 'sleep' &&
          e.at < origin + F.span &&
          (e.at >= origin ? result.scope === 'meals' && e.kind !== 'meal' : e.at + (e.duration || 0) > origin),
      );
      report(
        'fixed',
        kept.length
          ? t('두 경로에 유지 · ', 'Kept in both · ') +
              kept.map((e) => stamp(e.at) + ' ' + eventName(e.kind)).join(', ')
          : '',
      );
      report(
        'locked',
        locked()
          ? t(
              '예측 시작 고정 · 가상 이력을 복원하거나 CSV를 지우면 이동할 수 있습니다.',
              'Cutoff locked. Restore hypothetical histories or clear CSV data to move it.',
            )
          : '',
      );
    }

    function focus() {
      stop();
      visible = F.preview(pair, result, row);
      control('use').disabled = !visible;
      host.classList.toggle('mf-invalid', !visible);
      get('conflict').hidden = !!visible;
      explain();
      move(tick);
    }
    function refresh() {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      origin = Number(get('origin').value);
      result = F.compare(pair, origin, { scope: get('scope').value, mode: get('policy').value, inputs: uploads });
      control('anchor').disabled = F.anchors.some(
        (mark) => result.rows[1 - editRow()].prefix.series[mark][1] == null,
      );
      get('origin').setAttribute('aria-valuetext', stamp(origin));
      get('start').textContent = stamp(origin);
      get('origin').disabled = locked();
      control('minus').disabled = locked() || origin === 0;
      control('plus').disabled = locked() || origin === pair.n - F.span;
      control('split').disabled = locked() || origin === F.start(pair);
      get('schedules').replaceChildren();
      for (const i of [0, 1]) {
        control('clear' + i).disabled = !uploads[i];
        get('col' + i).textContent =
          (result.scope === 'meals' ? t('식사 ', 'Meal ') : t('일정 ', 'Plan ')) + names[i];
        const line = document.createElement('div');
        line.className = 'mw-lane-' + i;
        const letter = document.createElement('b'),
          description = document.createElement('span');
        letter.textContent = names[i];
        description.textContent = asText(pair.lanes[i].draft);
        line.append(letter, description);
        get('schedules').append(line);
      }
      focus();
    }
    function setOrigin(n) {
      if (locked()) return;
      get('origin').value = Math.max(0, Math.min(pair.n - F.span, n));
      refresh();
    }
    const editRow = () => Number(get('edit-row').value);
    function points() {
      return F.anchors.map((_, i) => [0, 1].map((k) => get('v' + i + k)));
    }
    function fillPoint(i, values) {
      points()[i].forEach((node, k) => (node.value = values[k] ?? ''));
    }
    function displayForm() {
      if (!result) return;
      const i = editRow();
      const series = result.rows[i].prefix.series;
      F.anchors.forEach((slot, j) => fillPoint(j, series[slot]));
      control('restore').disabled = !uploads[i];
      control('anchor').disabled = F.anchors.some((mark) => result.rows[1 - i].prefix.series[mark][1] == null);
      report('entry', '');
    }
    function fillLast(withPulse = false) {
      const other = result.rows[1 - editRow()].prefix;
      fillPoint(F.anchors.length - 1, other.last);
      if (withPulse)
        points().forEach((pair, i) => {
          pair[1].value = other.series[F.anchors[i]][1] ?? '';
        });
      report('entry', t('가상 이력 적용을 누르면 반영됩니다.', 'Choose Set history to apply.'));
    }
    function applyManual(e) {
      e.preventDefault();
      if (!active) return;
      const i = editRow(),
        knots = points().map((pair) => pair.map((input) => input.valueAsNumber));
      F.interpolate(knots);
      if (frame) refresh();
      clear(i);
      uploads[i] = { knots };
      row = i;
      refresh();
      displayForm();
      report('entry', names[i] + t(' 가상 이력을 적용했습니다.', ' hypothetical history applied.'));
    }
    // The toggle event is deferred and can overwrite the user's first
    // keystroke on a busy frame. Preset on pointer or keyboard activation.
    on(get('manual').querySelector('summary'), 'click', () => {
      if (active && !get('manual').open) {
        get('edit-row').value = row;
        displayForm();
      }
    });
    on(get('edit-row'), 'change', displayForm);
    on(get('points'), 'submit', applyManual);
    on(get('anchors'), 'input', () => report('entry', t('적용 전 변경 사항이 있습니다.', 'Changes pending.')));
    function clear(i) {
      uploads[i] = null;
      tokens[i]++;
      get('file' + i).value = '';
      report('error', '');
    }
    async function load(i) {
      const node = get('file' + i),
        file = node.files?.[0];
      if (!file) return;
      if (frame) refresh();
      const token = ++tokens[i],
        time = origin;
      node.value = '';
      try {
        if (file.size > 8192) throw new RangeError('size');
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        if (!active || token !== tokens[i]) return;
        if (origin !== time) throw new RangeError('origin');
        const rows = S.WorldRollout.parse(text);
        uploads[i] = rows;
      } catch (e) {
        if (!active || token !== tokens[i]) return;
        const error =
          {
            size: t('8 KiB까지 읽을 수 있습니다.', 'Maximum 8 KiB.'),
            coverage: t(
              '각각 18개 이상, 마지막 행의 두 값이 필요합니다.',
              'Need 18 per channel and both final values.',
            ),
            origin: t('시작점이 바뀌었습니다. 다시 불러오세요.', 'The cutoff changed. Reopen the file.'),
            bounds: t('측정 단위와 수치 범위를 확인하세요.', 'Check the units and allowed ranges.'),
            offset: t('−120부터 −5까지 5분 간격이 필요합니다.', 'Expected −120 to −5 in five-minute steps.'),
          }[e.message] || t('UTF-8 양식과 24행을 확인하세요.', 'Check UTF-8, header and 24 rows.');
        report(
          'error',
          names[i] + ' · ' + error + (uploads[i] ? t(' 이전 기록 유지.', ' Prior data retained.') : ''),
        );
        return;
      }
      refresh();
      if (i === editRow() && get('manual').open) displayForm();
      report('error', '');
    }
    function action(k) {
      if (!active) return;
      if (frame) refresh();
      if (k === 'match' || k === 'anchor') return fillLast(k === 'anchor');
      if (k === 'restore') {
        clear(editRow());
        refresh();
        displayForm();
        return;
      }
      if (k === 'play') return play();
      stop();
      if (k === 'minus' || k === 'plus') return setOrigin(origin + (k === 'minus' ? -5 : 5));
      if (k === 'split') return setOrigin(F.start(pair));
      if (k.startsWith('t')) return move(Number(k.slice(1)) / F.step);
      if (k === 'use' && visible)
        return ui.use(
          visible.lanes.map((v) => v.draft),
          origin + minutes(),
        );
      for (const i of [0, 1]) {
        if (k === 'row' + i) {
          row = i;
          focus();
          return;
        }
        if (k === 'axis' + i) {
          channel = i;
          timeline();
          return;
        }
        if (k === 'clear' + i) {
          clear(i);
          refresh();
          if (editRow() === i && get('manual').open) displayForm();
          return;
        }
      }
    }
    on(host, 'click', (e) => {
      const k = e.target.closest('[data-mf]')?.dataset.mf;
      if (k) action(k);
    });
    on(get('origin'), 'input', () => {
      if (!active || locked()) return;
      stop();
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (active) refresh();
        });
    });
    for (const id of ['scope', 'policy']) on(get(id), 'change', refresh);
    function updatePair() {
      if (get('compare').value === model()) get('compare').value = 'auto';
      for (const option of get('compare').options) option.disabled = option.value === model();
      get('compare').options[0].textContent = models[F.reference(model())];
      get('pair-label').textContent =
        get('compare').value === 'auto' ? t('점선 · 자동', 'Dashed · Auto') : t('점선', 'Dashed');
    }
    on(get('model'), 'change', () => {
      updatePair();
      timeline();
    });
    on(get('compare'), 'change', () => {
      updatePair();
      get('ref').checked = true;
      timeline();
    });
    on(get('ref'), 'change', timeline);
    on(get('horizon'), 'input', (e) => seek(e.target.valueAsNumber));
    on(get('body'), 'change', (e) => ui.organ(e.target.value));
    for (const i of [0, 1]) on(get('file' + i), 'change', () => load(i));
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    function close() {
      active = false;
      stop();
      cancelAnimationFrame(frame);
      frame = 0;
      host.classList.remove('mf-active', 'mf-invalid');
      for (const i of [0, 1]) tokens[i]++;
      get('monitor').hidden = true;
      get('conflict').hidden = true;
      chart.clear();
      result = visible = null;
    }
    function reset() {
      for (const i of [0, 1]) clear(i);
      pair = result = visible = null;
      get('source').replaceChildren();
      for (const input of points().flat()) input.value = '';
      report('entry', '');
      get('gaps').replaceChildren();
      get('effect').replaceChildren();
      get('retained').textContent = '';
      get('order').textContent = '';
      for (const id of ['row0', 'row1'])
        for (const node of [...control(id).children].slice(1)) node.textContent = '';
      for (const i of [0, 1, 2]) get('value' + i).textContent = '';
    }
    get('model').value = 'delay';
    updatePair();
    return {
      open(fresh, time) {
        if (pair !== fresh) {
          reset();
          pair = fresh;
          row = 0;
          get('origin').max = pair.n - F.span;
          get('origin').value = F.start(pair);
          const age = time - F.start(pair);
          tick = age > 0 && age <= F.span ? Math.ceil(age / F.step) : 12;
        }
        active = true;
        host.classList.add('mf-active');
        get('monitor').hidden = false;
        refresh();
        if (get('manual').open && !get('v00').value) displayForm();
      },
      markBody(k) {
        get('body').value = k === 'sensor' ? 'glucose' : k;
      },
      close,
      reset,
      records(k) {
        if (!active) return null;
        if (frame) refresh();
        if (k === 'meal-fork-model')
          return {
            name: 'hwm-delayed-gru-v1.json',
            blob: new Blob([JSON.stringify(S.DelayData.model)], { type: 'application/json' }),
          };
        if (k === 'meal-fork-selected') {
          const weights = F.download(model());
          return {
            name: weights.version.replace('/', '-v') + '.json',
            blob: new Blob([JSON.stringify(weights)], { type: 'application/json' }),
          };
        }
        const template = k === 'meal-fork-template';
        const text = template ? S.WorldRollout.template() : F.csv(result, model(), reference());
        return {
          name: template ? 'hwm-history.csv' : 'hwm-four-forecasts.csv',
          blob: new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }),
        };
      },
      dispose() {
        close();
        reset();
        chart.dispose();
      },
    };
  }
  S.MealForkLab = Object.freeze({ markup, stage, create });
})(globalThis.HWMStudio);
