/* Four predictions from one observed prefix. An edited plan stays here
 * until the two-body control is used. No model levels enter organ stores. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    C = S.Composition,
    A = S.CompositionWorld,
    Plot = S.CompositionChart;
  const { icon, btn } = V;
  const { num, palette } = Plot;
  const keyName = (t, k) =>
    ({
      Z: t('식사·운동 비움', 'Neither'),
      M: t('식사만', 'Meal only'),
      A: t('운동만', 'Activity only'),
      J: t('함께 계산', 'Joint'),
      D: t('변화량 합산', 'Added changes'),
    })[k];
  const modelName = (t, k) =>
    ({
      all: t('전체 기록으로 학습', 'All windows'),
      apart: t('두 행동을 따로 학습', 'Separate actions only'),
      random: t('같은 수만 무작위로 학습', 'Matched random subset'),
      futures: t('미래에 함께 나온 경우 제외', 'No joint futures'),
    })[k];
  const arms = ['all', 'apart', 'random', 'futures'];
  const axes = ['glucose', 'hr'];
  const unit = (j) => ['mg/dL', 'bpm'][j];
  const tag = (t, key) => `<span class="cx-key" style="--cx-col:${palette[key]}"><i></i>${keyName(t, key)}</span>`;
  function stage(l) {
    const { t } = l;
    return `<div id="cx-desk" hidden>
      <div class="pp-row cx-title"><div><small id="cx-start"></small><h3>${t('식사와 운동을 함께하면', 'Meal and activity together')}</h3></div>
        <div class="pp-pills"><button type="button" data-cx-mode="values" aria-pressed="true">${t('예측값', 'Estimates')}</button><button type="button" data-cx-mode="gap" aria-pressed="false">${t('합산과 차이', 'Joint − sum')}</button></div>
      </div>
      <div id="cx-labels"></div>
      ${axes
        .map(
          (key, j) => `<div class="cx-card">
        <div class="pp-row cx-head"><b>${icon(j ? 'pulse' : 'water', 17)}${l.name(key)} <small>${unit(j)}</small></b><div id="cx-read-${j}"></div></div>
        <div id="cx-graph-${j}" class="cx-graph"></div>
      </div>`,
        )
        .join('')}
      <div class="cx-time">
        <div class="pp-row"><label for="cx-minute">${t('예측 시점', 'Horizon')} <output id="cx-clock"></output></label><span id="cx-joint"></span></div>
        <div class="cx-bands" aria-hidden="true"><span>${t('식사', 'Meals')}</span><div></div><span>${t('운동', 'Activity')}</span><div></div></div>
        <input type="range" id="cx-minute" min="5" max="120" step="5" value="60">
      </div>
      <div class="cx-matrix">
        <div class="cx-cols"><small>${t('왼쪽 몸을 선택', 'Choose left body')}</small><small>${t('혈당', 'Glucose')} · mg/dL</small><small>${t('심박', 'Pulse')} · bpm</small></div>
        ${[...C.keys, 'D']
          .map((k) => {
            const pick = k !== 'J' && k !== 'D',
              el = pick ? 'button' : 'div';
            return `<${el} class="cx-cols" id="cx-path-${k}" ${pick ? `type="button" data-cx-ref="${k}" aria-pressed="false"` : ''}>${tag(t, k)}<b></b><b></b></${el}>`;
          })
          .join('')}
      </div>
    </div>`;
  }
  function controls(l) {
    const { t } = l;
    const download = (id, label) => btn('roll-cx-' + id, label, icon('cloud', 15) + label);
    return `<section id="pp-joint" hidden>
      <div class="pp-box">
        <div class="pp-row"><b id="cx-source"></b><button type="button" id="cx-edit">${icon('edit', 14)}${t('일정 편집', 'Edit plan')}</button></div>
        <div id="cx-actions"></div>
        <div class="cx-adjust">
          <label for="cx-size">${t('식사량', 'Meal portions')}<output id="cx-size-now"></output></label>
          <input id="cx-size" type="range" min="25" max="200" step="5" value="100">
          <label for="cx-shift">${t('운동 시각 조정', 'Shift activity')}<output id="cx-shift-now"></output></label>
          <input id="cx-shift" type="range" step="5" value="0">
        </div>
        <small id="cx-dose"></small>
        <div id="cx-problem" role="alert" hidden></div>
        <div class="pp-row" id="cx-pair"><button type="button" id="cx-reset">${icon('reset', 15)}${t('초기화', 'Reset')}</button>
          ${btn('roll-cx-pair', t('두 전신에서 동작 비교', 'Compare actions in 3D'), icon('pair', 16) + '<span></span>', 'w-primary')}
        </div>
        <label class="wi-option"><input id="cx-trace" type="checkbox">${t('두 몸에 이 모델의 예측선 표시', 'Show predictions with both bodies')}</label>
        <small id="cx-transfer"></small>
      </div>
      <label class="cx-fit-label" for="cx-fit">${t('같은 이력으로 예측하는 모델', 'Model for the same history')}</label>
      <select id="cx-fit">${arms.map((k) => `<option value="${k}">${modelName(t, k)}</option>`).join('')}</select>
      <div id="cx-research"></div>
      <details id="cx-explainer"><summary>${t('계산식과 적용 범위', 'How it works and limits')}</summary>
        <p>${t('합산값은 식사만 넣은 예측과 운동만 넣은 예측을 더한 뒤, 두 기록을 비운 예측을 한 번 뺀 값입니다. 두 입력을 함께 넣은 예측에서 이 값을 뺀 차이는 모형의 특성입니다.', 'Added changes = meal-only + activity-only − neither. Joint minus this sum measures a property of the model.')}</p>
        <p>${t('기록을 비워도 과거 측정, 이전 행동, 수면과 시계는 동일합니다. 혈당과 심박은 센서 예측이고 전신 수치와 별도로 계산합니다. 환경, 물, 배뇨, 운동 속도와 경사는 GRU 입력에 직접 들어가지 않습니다.', 'Removing entries retains the sensor history, past actions, sleep and clock. Sensor estimates are separate from body values. Weather, water, voids, pace and slope are not direct GRU inputs.')}</p>
        <p>${t('파란 막대는 식사를 시작한 5분 구간이고 보라색은 움직인 구간입니다. 그래프의 음영은 두 행동을 모두 반영하기 시작한 구간입니다. 섭취를 시작할 때의 총영양량과 매 구간의 활동 시간 비율을 넣습니다. 3D로 보낼 때는 선택한 행동의 남은 구간도 함께 적용합니다. 합산값에 해당하는 일정은 없습니다.', 'Blue marks meal starts. Purple marks activity. Shading begins in the first bin with both actions in the past or present forecast steps. Each five-minute input uses nutrients at meal onset and fractions of activity. In 3D the edits apply to the remainder of each affected event. The sum has no schedule.')}</p>
        <p id="cx-credit" class="pp-credit"></p>
      </details>
      <div class="pp-row cx-download">${download('csv', t('네 경로 CSV', 'Paths CSV'))}${download('model', t('모델 받기', 'Get model'))}</div>
      <small>${t('CSV에는 입력량과 예측 수치가 포함됩니다. 의학적 판단이나 인과 추론에 쓸 수 없습니다.', 'CSV includes action amounts and predictions. No medical or causal use.')}</small>
    </section>`;
  }

  function create(el, l, on, context, openEdit, move) {
    const { t } = l;
    const $ = (id) => el.querySelector('#cx-' + id);
    const text = (id, value) => {
      $(id).textContent = value;
    };
    const b = (k) => el.querySelector('[data-w="roll-cx-' + k + '"]');
    const minute = t('분', ' min');
    const ranges = [0, 1].map((j) => $('graph-' + j));
    let current = null,
      edits = null,
      sim = null,
      summary = null,
      lead = 60,
      diff = false,
      ref = 'Z',
      shift = 0,
      scale = 100,
      arm = 'all';
    const active = () => !$('desk').hidden;
    const stamp = (m) => l.at(current.forecast.clock, m);
    const setIssue = (s) => {
      $('problem').hidden = !s;
      text('problem', s);
    };
    function draw() {
      if (!active() || !sim) return;
      const i = lead / 5 - 1;
      const mode = diff ? 'gap' : 'values';
      $('desk').dataset.mode = mode;
      for (const v of el.querySelectorAll('[data-cx-mode]'))
        v.setAttribute('aria-pressed', String(v.dataset.cxMode === mode));
      $('labels').innerHTML = diff
        ? `<span>${t('함께 계산 − 변화량 합산', 'Joint − added changes')}</span><small>${t('위로 갈수록 함께 계산한 값이 큼', 'Above zero when joint is higher')}</small>`
        : ['J', 'D', ref].map((k) => tag(t, k)).join('');
      for (const [j, div] of ranges.entries()) {
        const side = (k) => `<span style="color:${palette[k]}">${num(sim.values[k][i][j], 2)}</span>`;
        const delta = num(sim.gap[i][j], 2, true);
        $('read-' + j).innerHTML =
          (diff ? '' : side('J') + side('D')) +
          `<strong title="${t('함께 계산 − 변화량 합산', 'Joint − added changes')}">Δ ${delta}</strong>`;
        div.innerHTML = Plot.chart(
          sim,
          current.forecast.history,
          j,
          lead,
          ref,
          diff,
          div.clientWidth,
          div.clientHeight,
        );
      }
      for (const k of [...C.keys, 'D']) {
        const node = $('path-' + k);
        if (node.hasAttribute('data-cx-ref')) {
          node.setAttribute('aria-pressed', String(k === ref));
        }
        node.querySelectorAll('b').forEach((n, j) => {
          n.textContent = num(sim.values[k][i][j], 2);
        });
      }
      const clock = stamp(lead) + ' · +' + lead + minute;
      text('clock', clock);
      $('minute').value = lead;
      $('minute').setAttribute('aria-valuetext', clock);
      text(
        'joint',
        sim.both === null
          ? t('두 입력 중 하나 이상 없음', 'Missing one or both actions')
          : t('두 행동이 모두 반영되는 첫 시점', 'First estimate with both') + '  +' + sim.both + minute,
      );
      b('pair').querySelector('span').textContent = t('3D에서 비교', 'Compare in 3D');
      const canShow =
        ref === 'M'
          ? summary.activity > 0
          : ref === 'A'
            ? summary.meals > 0
            : summary.activity + summary.meals > 0;
      const tooLate = current.forecast.at + lead > 1440;
      b('pair').disabled = !canShow || tooLate;
      $('trace').disabled = b('pair').disabled;
      text(
        'transfer',
        tooLate
          ? t('전신의 24시간 범위를 넘습니다.', 'Beyond the body’s 24-hour range.')
          : canShow && $('trace').checked
            ? t(
                '예측값만 화면에 남깁니다. CSV 원본은 옮기지 않습니다.',
                'Only predictions stay on screen. No CSV readings are retained.',
              )
            : canShow
              ? t(
                  '왼쪽은 ' + keyName(t, ref) + ', 오른쪽은 전체 일정입니다. 시각과 일정만 옮깁니다.',
                  keyName(t, ref) +
                    ' on the left and the full schedule on the right. Only time and actions transfer.',
                )
              : t(
                  '비교할 행동이 없습니다. 다른 행이나 일정을 선택하세요.',
                  'No change to compare. Choose another row or schedule.',
                ),
      );
    }
    function position(m) {
      lead = Math.max(5, Math.min(120, Math.round(m / 5) * 5));
      move(lead);
      draw();
    }
    function research() {
      const source = S.CompositionData.evidence[arm],
        count = source.counts;
      const { J, D } = source.mae;
      const cost = source.difference.normalized;
      const cell = (name, a, b) => `<div><span>${name}</span><b>${num(a, 2)}</b><b>${num(b, 2)}</b></div>`;
      $('research').innerHTML = `<div class="cx-cohort">
        <b>${t('공개 기록의 예측 오차', 'Error on held-out people')}</b>
        <small>${t('학습 후보 ', 'Eligible ')}${count.origins.toLocaleString('en-US')} · ${t('미래에 두 행동 모두 ', 'Both in future ')}${count.future.both.toLocaleString('en-US')}</small>
        <div class="cx-errors">
          <div><span>MAE</span><span>${t('함께', 'Joint')}</span><span>${t('합산', 'Added')}</span></div>
          ${cell(t('혈당', 'Glucose') + ' · mg/dL', J[0], D[0])}
          ${cell(t('심박', 'Pulse') + ' · bpm', J[1], D[1])}
        </div>
        <small>${t('종합 오차 차이', 'Scaled error change')} ${num(cost.change, 4, true)}<br>${t('95% 구간', '95% interval')} [${cost.limits.map((v) => num(v, 4, true)).join(', ')}]</small>
        <small>${t('브르노 55명, 1,494개 시점. 실제 일정을 알려 준 뒤 두 행동이 모두 등장한 구간부터 평가했습니다.', 'Brno · 55 people, 1,494 origins. Scored from the later first entry with realized plans revealed.')}</small>
      </div>`;
      text(
        'credit',
        t(
          '종합 오차는 혈당 오차를 20, 심박 오차를 15로 나눈 두 값의 평균입니다. 함께 계산한 쪽의 오차가 작으면 차이는 음수입니다.',
          'The scaled error averages glucose MAE / 20 and pulse MAE / 15. Negative changes favor joint predictions.',
        ) +
          ' BUT CGM 1.0.0 · Saclova et al. · CC BY 4.0 · doi:10.13026/hv8f-3w60 · ' +
          C.fits[arm].source_fit_sha256.slice(0, 12),
      );
    }

    function plan() {
      const { forecast, run, edited } = current,
        at = forecast.at;
      const log = edits.log,
        paths = log.future;
      summary = C.describe(paths);
      const notes = [];
      const flag =
        forecast.prior != null
          ? t('학습 이력 · 보정 전', 'Learned history · before correction')
          : forecast.external
            ? t('입력한 기록', 'Your readings')
            : t('모의 기록', 'Synthetic history');
      text('start', stamp(0) + ' – ' + stamp(120) + ' · ' + flag);
      text('source', edited ? t('입력한 새 일정', 'Edited schedule') : t('현재 일정', 'Current schedule'));
      const visible = edits.events
        .filter(
          (e) => e.kind !== 'sleep' && e.at < at + 120 && (e.at >= at || (DActivity(e) && e.at + e.duration > at)),
        )
        .sort((a, b) => a.at - b.at);
      const event = (e) => {
        const meal = e.kind === 'meal';
        const title = meal && e.items ? S.Foods.describe(e.items, t) : l.eventName(e.kind);
        const value = meal
          ? num(e.amount) + ' g ' + t('탄수화물', 'carbs')
          : DActivity(e)
            ? e.duration + minute
            : l.eventLine(e);
        return `<div><time>${l.at(run.start, e.at)}</time><span>${title}</span><small>${value}</small></div>`;
      };
      $('actions').innerHTML =
        visible.map(event).join('') ||
        `<small>${t('다음 두 시간의 일정이 비어 있습니다.', 'No upcoming actions in the next two hours.')}</small>`;
      if (summary.meals === 0 || !summary.activity)
        notes.push(
          t(
            '일정 편집에서 식사와 운동을 모두 입력하면 합산값과의 차이를 볼 수 있습니다.',
            'Choose Edit plan and include a meal and exercise to see the difference from adding their changes.',
          ),
        );
      if (forecast.delta)
        notes.push(t('개인 보정과 과거 행동은 반영하지 않습니다.', 'No personal correction or past actions.'));
      if (forecast.outside)
        notes.push(t('과거 수치가 학습 범위를 벗어납니다.', 'Readings outside training limits.'));
      if (forecast.held > 0)
        notes.push(
          t('이전 ' + forecast.held + '분은 기준값 사용.', 'Baseline held for ' + forecast.held + ' min.'),
        );
      const clipped = log.clipped.filter((x) => !forecast.delta || x.offset >= 0);
      const nutrient = { carb: t('탄수화물', 'Carbs'), fat: t('지방', 'Fat'), protein: t('단백질', 'Protein') };
      const warning = clipped.map(
        (x) => stamp(x.offset) + ' ' + nutrient[x.key] + ' ' + Number(x.grams.toFixed(2)) + ' → ' + x.limit + ' g',
      );
      if (warning.length) notes.push(t('센서 입력 상한', 'Sensor caps') + ' · ' + warning.join(', ') + '.');
      if (log.zeros) {
        const gaps = edits.events.filter(
          (e) =>
            e.kind === 'meal' &&
            e.at >= at - (forecast.delta ? 0 : 120) &&
            e.at < at + 120 &&
            (e.fat === undefined || e.protein === undefined),
        );
        if (gaps.length)
          notes.push(
            t('미기록 영양 성분에 0g 적용', 'Missing nutrients set to 0 g') +
              ' · ' +
              gaps
                .map(
                  (e) =>
                    l.at(run.start, e.at) +
                    ' ' +
                    [e.fat === undefined ? nutrient.fat : '', e.protein === undefined ? nutrient.protein : '']
                      .filter(Boolean)
                      .join('/'),
                )
                .join(', ') +
              '.',
          );
      }
      const ignored = forecast.delta
        ? log.ignored.filter(
            (k) =>
              visible.some((e) => e.kind === k) ||
              edits.events.some((e) => e.kind === k && e.at < at && e.at + (e.duration || 1) > at),
          )
        : log.ignored;
      if (ignored.length)
        notes.push(
          t('신경망 입력에서 제외', 'Omitted from the GRU') +
            ' · ' +
            ignored.map((k) => l.eventName(k)).join(', ') +
            '.',
        );
      text('dose', notes.join(' '));
      $('dose').hidden = !notes.length;
      $('dose').classList.toggle('cx-warn', !!warning.length || forecast.outside);
      text('size-now', scale + '%');
      text('shift-now', num(shift, 0, true) + minute);
      $('size').value = scale;
      $('shift').value = shift;
      $('size').setAttribute('aria-valuetext', scale + '%');
      $('shift').setAttribute('aria-valuetext', num(shift, 0, true) + minute);
      const bar = (fn) => paths.map((z, i) => (fn(z) ? `<i style="grid-column:${i + 1}"></i>` : '')).join('');
      const [food, motion] = el.querySelectorAll('.cx-bands div');
      food.innerHTML = bar((b) => b.meal);
      motion.innerHTML = bar((b) => b.walk || b.cycle || b.strength || b.run || b.other);
    }
    const DActivity = (e) => S.Dynamics.events[e.kind].exercise;
    function recalculate() {
      const o = current.forecast;
      sim = C.run(arm, o.clock, o.history, o.log.past, edits.log.future);
      plan();
      draw();
    }
    function change(nextShift, nextScale) {
      const o = current.forecast;
      let draft;
      try {
        draft = A.edit(current.run, o.at, nextShift, nextScale);
      } catch {
        $('size').value = scale;
        $('shift').value = shift;
        setIssue(
          t(
            '섭취량이나 시간이 허용 범위를 넘어 직전 설정을 유지합니다.',
            'Meal or time outside the supported range. Kept previous settings.',
          ),
        );
        return;
      }
      edits = draft;
      shift = nextShift;
      scale = nextScale;
      setIssue('');
      recalculate();
    }
    function show(live, time) {
      $('desk').hidden = !live;
      if (!live) return;
      const option = context();
      lead = time;
      if (current?.forecast !== option.forecast) {
        current = option;
        const { range, meals } = A.limits(current.run, current.forecast.at);
        $('shift').disabled = !range || range[0] === range[1];
        $('shift').min = range?.[0] ?? 0;
        $('shift').max = range?.[1] ?? 0;
        $('size').disabled = !meals;
        ref = range && meals ? 'M' : 'Z';
        change(0, 100);
      } else draw();
      research();
    }
    on($('trace'), 'change', draw);
    function pair() {
      if (!active() || !sim || b('pair').disabled) return null;
      try {
        const patch = A.pair(current.run, current.forecast.at, edits, ref, lead, current.assumed);
        if ($('trace').checked) patch.issued = S.IssuedForecast.combination(current.forecast, sim, ref, edits);
        return patch;
      } catch {
        setIssue(
          t(
            '이 조합은 전신에서 비교할 수 없습니다. 시각과 행동을 확인하세요.',
            'Cannot apply these schedules. Check the actions and time.',
          ),
        );
        return null;
      }
    }
    function records(k) {
      if (!active() || !sim) return null;
      if (k === 'roll-cx-model')
        return {
          name: 'hwm-composition-' + arm + '.json',
          blob: new Blob([JSON.stringify(C.fits[arm])], { type: 'application/json' }),
        };
      if (k === 'roll-cx-csv')
        return {
          name: 'hwm-composition-' + arm + '.csv',
          blob: new Blob([C.csv(sim, edits.log.future, shift, scale)], { type: 'text/csv;charset=utf-8' }),
        };
      return null;
    }

    on($('size'), 'input', () => change(shift, $('size').valueAsNumber));
    on($('shift'), 'input', () => change($('shift').valueAsNumber, scale));
    on($('minute'), 'input', () => position($('minute').valueAsNumber));
    on($('fit'), 'change', () => {
      arm = $('fit').value;
      recalculate();
      research();
    });
    on($('edit'), 'click', openEdit);
    on($('reset'), 'click', () => change(0, 100));
    on($('desk'), 'click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.cxRef) ref = button.dataset.cxRef;
      if (button.dataset.cxMode) diff = button.dataset.cxMode === 'gap';
      setIssue('');
      draw();
    });
    const resize = new ResizeObserver(draw);
    for (const div of ranges) {
      resize.observe(div);
      const locate = (e) => {
        const svg = div.querySelector('svg');
        const { left, width } = svg.getBoundingClientRect();
        const pos = ((e.clientX - left) / width) * svg.viewBox.baseVal.width;
        position(
          ((pos - Number(svg.dataset.left)) * 120) / (Number(svg.dataset.right) - Number(svg.dataset.left)),
        );
      };
      on(div, 'pointerdown', (e) => {
        if (e.isPrimary && e.button === 0) {
          div.setPointerCapture(e.pointerId);
          locate(e);
        }
      });
      on(div, 'pointermove', (e) => {
        if (div.hasPointerCapture(e.pointerId)) locate(e);
      });
    }
    return {
      show,
      records,
      pair,
      active,
      clear() {
        current = edits = sim = summary = null;
        $('labels').replaceChildren();
        for (const node of el.querySelectorAll('.cx-bands div')) node.replaceChildren();
        for (const div of ranges) div.replaceChildren();
        for (const k of [...C.keys, 'D'])
          for (const node of $('path-' + k).querySelectorAll('b')) node.textContent = '';
        for (const id of ['read-0', 'read-1', 'clock', 'start', 'actions', 'dose', 'joint'])
          $(id).replaceChildren();
      },
      dispose() {
        resize.disconnect();
        this.clear();
      },
    };
  }
  S.CompositionLab = Object.freeze({ stage, controls, create });
})(globalThis.HWMStudio);
