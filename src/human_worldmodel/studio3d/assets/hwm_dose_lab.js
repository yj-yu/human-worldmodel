/* Explore a meal event in the active world, with separate evidence
 * from the two held-person public evaluations. No uploaded data used. */
(function (S) {
  'use strict';
  const M = S.DoseWorld,
    C = S.DoseChart,
    N = S.DoseData;
  const V = S.WorldView;
  const { icon, btn } = V;
  const choice = (k, label, body = label) =>
    `<button type="button" data-ds="${k}" aria-label="${label}" title="${label}">${body}</button>`;
  const pill = (k, options) =>
    `<div class="pp-pills" id="ds-${k}">${options.map((label, i) => choice(k + '-' + i, label)).join('')}</div>`;
  function stage({ t }) {
    const quantity = t('식사의 탄수화물 양', 'Meal carbohydrate amount');
    return `<div id="ds-desk" hidden>
      <div id="ds-empty" hidden>
        <h3>${t('시작할 식사를 골라주세요', 'Choose a meal to explore')}</h3>
        <p>${t('일정에서 식사를 시작한 뒤 60분을 계산할 수 있어야 합니다. 일정 비교에서 새로운 식사를 입력해 보세요.', 'Select a meal with 60 minutes remaining in the day. Enter a new meal in Compare.')}</p>
        ${choice('edit', t('일정 입력', 'Enter actions'))}
      </div>
      <div id="ds-active">
        <div class="ds-title">
          <div>${pill('view', [t('식사량 비교', 'Meal size'), t('예측 범위', 'Forecast range')])}<b id="ds-title"></b></div>
          <label><span class="ds-muted">${t('바꿀 식사', 'Meal')}</span><select id="ds-meal" aria-label="${t('바꿀 식사', 'Meal to adjust')}"></select></label>
        </div>
        <div class="ds-form">
          <div class="ds-amount">
            <label for="ds-grams">B · ${t('탄수화물', 'Carbs')}</label>
            <span><input id="ds-grams" type="number" step="any" aria-label="${quantity}"> g</span>
            <output for="ds-range" id="ds-weight"></output>
            <div id="ds-portions"></div>
          </div>
          <input id="ds-range" type="range" min="0" step="1" aria-label="${quantity}">
          <div id="ds-inputs"></div>
        </div>
        ${S.ConditionView.stage(t)}
        <div id="ds-sweep">
        <div class="ds-row">
          ${pill('metric', [t('혈당', 'Glucose'), t('심박', 'Pulse'), t('배뇨', 'Urine')])}
          ${pill('minute', ['60' + t('분', ' min'), '120' + t('분', ' min')])}
          <span id="ds-void-time" hidden></span>
        </div>
        <div class="ds-graph">
          <div class="ds-line-title"><b id="ds-unit"></b><span id="ds-gap"></span></div>
          <div id="ds-axis" role="img"></div>
          <div class="ds-line-title"><span id="ds-shade"></span><span>${t('탄수화물', 'Carbs')} (g)</span></div>
        </div>
        <div id="ds-table"></div>
        <p id="ds-note"></p>
        </div>
        <p id="ds-issue" role="status" hidden></p>
      </div>
    </div>`;
  }
  function controls({ t }) {
    const csv = t('모의 결과 CSV', 'Simulation CSV');
    const play = t('두 전신으로 비교', 'Compare bodies');
    return `<section id="pp-dose" hidden>
      ${S.ConditionView.controls(t)}
      <div id="ds-links">
        <div class="ds-row"><label for="ds-ref">A · ${t('비교 기준', 'Reference')}</label>
          <select id="ds-ref"><option value="absent">${t('이 식사만 빼기', 'Skip only this meal')}</option><option value="original">${t('원래 양 유지', 'Original amount')}</option></select>
        </div>
        <div class="ds-row">${btn('roll-ds-csv', csv, icon('data', 14) + ' CSV')}${btn('roll-ds-pair', play, icon('pair', 16) + play, 'w-primary')}</div>
        <small id="ds-pair-hint"></small>
      </div>
      <div class="ds-training">
        <div class="ds-row"><h3>${t('학습 자료에 몇 건 있나', 'Training support')}</h3><small id="ds-total"></small></div>
        <div id="ds-bands" role="group" aria-label="${t('학습에 포함된 탄수화물 기록', 'Training bins by carbohydrate')}"></div>
        <div class="ds-row"><b id="ds-band"></b><b id="ds-support"></b></div>
        <small id="ds-limits"></small>
      </div>
      <div class="ds-real">
        <div class="ds-row">
          <h3>${t('실측 자료의 오차', 'Recorded errors')}</h3>
          ${pill('site', [t('브르노', 'Brno'), t('듀크', 'Duke')])}
        </div>
        <label class="ds-row"><select id="ds-group" aria-label="${t('평가한 식사', 'Evaluation set')}">
          <option value="all">${t('전체 식사', 'All meals')}</option>
          <option value="size">${t('비슷한 양', 'Same size band')}</option>
          <option value="without_later_meals">${t('추가 식사 기록 없음', 'No further meals')}</option>
        </select><small id="ds-count"></small></label>
        <div id="ds-public"></div>
        <label for="ds-compare" id="ds-pick">${t('30분 갱신과 비교할 값', 'Compare update with')}</label>
        <select id="ds-compare"><option value="clock">${t('새 기록을 가린 예측', 'New readings masked')}</option><option value="first">${t('식사 시작 때의 예측', 'First forecast')}</option><option value="hold_new">${t('마지막 측정값 유지', 'Last observed value')}</option></select>
        <div id="ds-estimate"></div>
        <small id="ds-scope"></small>
      </div>
      <details id="ds-details"><summary>${t('계산 방법과 출처', 'Methods and sources')}</summary>
        <p>${t('식사량 그래프에 쓰는 이력은 항상 모의값입니다. 파일의 센서값과 개인 보정은 반영하지 않습니다. 선택한 식사만 비례 조정하고 식사 시간, GI, 다른 행동은 고정합니다. 물과 배뇨는 GRU 입력에 없습니다.', 'Simulated history only. File inputs and personal corrections are excluded. Only the selected meal scales. Duration, GI and other actions are fixed. Water and voids are not GRU inputs.')}</p>
        <p>${t('첫 예측과 두 갱신은 모두 두 시간 이력을 읽습니다. 갱신 시점은 식사 시작 30분 뒤입니다. 새 기록을 가린 예측은 새 행동은 읽고 그 30분의 센서값은 가립니다. 직전 값 유지는 30분 직전의 마지막 구간을 사용합니다. 전신 혈당과 심박은 시각 직전 5분의 중앙값입니다.', 'Both updates read two hours of history at +30 min. The masked one withholds the new sensor readings but retains the diary. Last value uses the final bin before +30. Body gives the median in the five minutes before the target.')}</p>
        <p>${t('학습 막대는 브르노의 네 시간 학습 구간에 한 번 이상 포함된 식사 기록을 5분 단위로 합쳐 중복을 제외한 값입니다. 높이는 건수에 비례합니다. 평가용 식사 구간은 따로 추출했습니다.', 'The histogram counts each five-minute meal bin in the Brno training windows once. Bar height scales with the count. The evaluation uses a separate selection of meal bins.')}</p>
        <p>${t('실측 오차는 실제로 기록된 일정에서만 계산했습니다. 브르노에서는 평가하는 사람을 빼고 학습했고 듀크 자료는 학습에 쓰지 않았습니다. 같은 사람의 오차를 먼저 평균했습니다. 구간은 고정된 모델에서 사람을 1만 번 다시 뽑아 계산했습니다.', 'Errors use the recorded schedules. Brno held out each scored person. Duke was used only for evaluation. Average within people first. Limits resample people 10,000 times with fixed fits.')}</p>
        <p>${N.credit.join(' ')}</p>
        <p>${t('연구와 재현 코드', 'Study and code')} · <code>tools/evidence/DOSE.md</code></p>
      </details>
    </section>`;
  }

  function create(el, l, on, context, edit, source, range = false) {
    const conditional = S.ConditionLab.create(el, l, on);
    const { t } = l;
    const $ = (k) => el.querySelector('#ds-' + k);
    const action = (k) => el.querySelector('[data-ds="' + k + '"]');
    const button = (k) => el.querySelector('[data-w="roll-ds-' + k + '"]');
    const active = () => !$('desk').hidden;
    const text = (k, v) => {
      $(k).textContent = v;
    };
    const press = (k, v) => action(k).setAttribute('aria-pressed', String(v));
    let current,
      ctx,
      ref,
      point,
      cache,
      rows = [],
      metric = 0,
      h = 60,
      site = 0,
      privateView = false,
      lines = ['body', 'first', 'new'],
      voidLine = 'weightVolumePct',
      version = 0;
    const stamp = (at) => l.at(ctx.start, at);
    const groups = ['below_50', '50_to_100', '100_or_more'];
    const trace = () => (metric === 2 ? [voidLine] : lines);
    const shown = () => (site ? 'duke' : 'brno');
    const f = C.format;
    function issue(message = '') {
      $('issue').hidden = !message;
      text('issue', message);
    }
    function record(g) {
      if (!cache.has(g)) cache.set(g, M.row(ctx, g));
      return cache.get(g);
    }
    function evidence() {
      if (!point) return;
      press('site-0', site === 0);
      press('site-1', site === 1);
      const i = metric === 2 ? 0 : metric;
      const j = h === 60 ? 0 : 1;
      const unit = i ? 'bpm' : 'mg/dL';
      const label = (i ? t('심박', 'Pulse') : t('혈당', 'Glucose')) + ' · ' + h + t('분', ' min');
      const band = groups.indexOf(point.bin.group);
      const pick = $('group').value;
      const group = pick === 'size' ? point.bin.group : pick;
      const stats = N.groups[shown()][group];
      $('group').options[1].textContent = ['<50 g', '50 – <100 g', '≥100 g'][band];
      text('count', stats.people + t('명', ' people') + ' · ' + C.num(stats.bins) + t('건', ' bins'));
      const comparator = $('compare').value;
      const missing = !stats.mae;
      for (const k of ['pick', 'compare', 'estimate']) $(k).hidden = missing;
      const warning = t('10명 미만이라 인원과 건수만 표시합니다.', 'Fewer than 10 people. Only counts are shown.');
      if (!missing) {
        const bar = (k) => {
          const max = Math.max(...Object.values(stats.mae).map((x) => x[j][i]));
          const n = stats.mae[k][j][i];
          return `<div data-kind="${k}" data-current="${k === comparator}"><span>${C.name(k, t)}</span><div><b style="width:${(n / max) * 100}%"></b></div><b>${f(n)}</b></div>`;
        };
        $('public').innerHTML =
          `<div class="ds-row"><small>${label}</small><small>${t('평균 절대오차', 'MAE')} · ${unit}</small></div>` +
          ['first', 'clock', 'new', 'hold_new'].map(bar).join('');
        const delta = stats.change['new_minus_' + comparator];
        const mean = delta.mean[j][i];
        const shift = delta.absolute_shift[j][i];
        const interval = [delta.lower, delta.upper].map((a) => f(a[j][i], 2, true)).join(', ');
        $('estimate').innerHTML =
          `<div><span>${t('예측 이동 폭', 'Mean |shift|')}</span><b>${f(shift)} <small>${unit}</small></b></div>
        <div><span>${t('오차 증감', 'MAE change')}</span><b>${f(mean, 2, true)} <small>${unit}</small></b></div>
        <small>95% [${interval}] · ${t('오차 감소 ', 'Improved ')}${delta.lower_count[j][i]}/${stats.people}${t('명', '')}</small>`;
      } else text('public', warning);
      text(
        'scope',
        metric === 2
          ? t(
              '공개 자료의 혈당 평가입니다. 배뇨 시각과 소변 포도당 측정값이 없습니다.',
              'Public glucose results. No timed urinary glucose measurements.',
            )
          : t(
              '오차 증감이 음수면 오차가 줄었습니다. 이 구간으로 개인의 오차 범위를 알 수 없습니다.',
              'Negative means less error. This cannot bound the error for the simulated person.',
            ),
      );
    }
    function counts() {
      const s = C.training(point.bin, t);
      text('total', s.count);
      $('bands').innerHTML = s.bars;
      for (const node of $('bands').children) {
        const index = +node.dataset.dsBand;
        node.disabled = !ctx.choices.some((g) => M.band(g + point.bin.raw[0] - point.g) === index);
      }
      text('band', s.band);
      text('support', s.summary);
      text(
        'limits',
        s.detail ||
          t(
            '5분간 합산한 탄수화물 기준 · 막대로 양 변경',
            'Five-minute carbohydrate total. Pick a bar to change amount.',
          ),
      );
    }
    function draw() {
      if (!point) return;
      const t0 = ctx.at;
      const urine = metric === 2;
      const b = point.bin;
      const mark = point.item.items
        ? S.Foods.describe(point.item.items, t)
        : t('탄수화물 ', 'Carbs ') + point.g + ' g';
      const lead = range ? ctx.max : urine ? point.sample.at - t0 : h;
      text('title', stamp(t0) + ' → ' + stamp(t0 + lead));
      const weight = point.item.items ? S.Foods.total(point.item.items).weight : null;
      text(
        'weight',
        weight !== null
          ? weight +
              ' g' +
              (point.portions
                ? ' · ' + Number(point.portions.toFixed(2)) + t(ctx.portions[0]?.unit[0] || '인분', ' servings')
                : '')
          : mark,
      );
      $('range').value = ctx.choices.indexOf(point.g);
      $('range').setAttribute('aria-valuetext', mark + ' · ' + point.g + ' g');
      if (document.activeElement !== $('grams')) $('grams').value = point.g;
      for (const item of $('portions').querySelectorAll('button'))
        item.setAttribute('aria-pressed', String(+item.dataset.ds.slice(4) === point.g));
      const inputs = b.raw.map((n, j) => {
        const label = [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein')][j];
        const clipped = b.used[j] < n;
        return `<span data-over="${clipped}">${label} <b>${Number(n.toFixed(2))}${clipped ? ' → ' + b.used[j] : ''} g</b></span>`;
      });
      const missing = point.item.fat == null || point.item.protein == null;
      $('inputs').innerHTML = `<span>${t('5분 합계', '5-min total')} → GRU</span>` + inputs.join('');
      action('metric-2').disabled = !point.sample;
      action('minute-1').disabled = ctx.max < 120;
      $('minute').hidden = urine;
      $('void-time').hidden = !urine;
      if (urine) text('void-time', t('첫 배뇨 +', 'First void +') + lead + t('분', ' min'));
      for (let j = 0; j < 3; j++) press('metric-' + j, metric === j);
      for (let j = 0; j < 2; j++) press('minute-' + j, h === 60 * (j + 1));
      const values = [...rows.filter((r) => r.g !== point.g), point].sort((a, b) => a.g - b.g);
      const graph = C.chart(values, ref, point, h, metric, trace(), t);
      $('axis').innerHTML = graph.html;
      $('axis').setAttribute('aria-label', graph.desc);
      $('axis').dataset.wide = String(voidLine === 'weightVolumePct' && urine);
      text('unit', graph.unit);
      text('shade', graph.ceiling ? t('음영 · GRU 탄수화물 상한 초과', 'Shaded · GRU carb limit exceeded') : '');
      text(
        'gap',
        urine ? t('전신 모형만 사용', 'Body simulation only') : t('행을 눌러 선 선택', 'Tap rows to toggle lines'),
      );
      $('table').innerHTML = C.table(t, ref, point, h, metric, trace());
      const desc = [
        privateView
          ? t(
              '모의 이력만 사용합니다. 파일과 개인 보정은 제외했습니다.',
              'Uses simulated history only. No file or personal adjustments.',
            )
          : null,
        point.count > 1
          ? t('같은 5분에 시작하는 다른 식사가 포함됐습니다.', 'Includes other meal starts in this bin.')
          : null,
        missing ? t('누락된 지방·단백질은 0 g입니다.', 'Missing fat or protein is set to zero.') : null,
        point.outside || ref.outside
          ? t('모형의 센서 범위를 벗어났습니다.', 'Outside the sensor model range.')
          : null,
        point.g > 160 || ref.g > 160
          ? t(
              '한 끼 탄수화물 160 g을 넘는 조건은 전신 검증 범위 밖입니다.',
              'Meals above 160 g of carbs exceed the body model’s test range.',
            )
          : null,
        urine
          ? t(
              '요당 비율은 검체 100 mL당 포도당 g입니다. 모의값으로 실제 검사 결과를 알 수 없습니다.',
              'Glucose per specimen volume. Simulated, with no validation for an individual.',
            )
          : t(
              '식사량만 바꾼 모의값입니다. 30분 갱신은 각 몸에서 계산한 이력을 읽습니다.',
              'Simulated portions. The 30 min update uses each body’s own synthetic history.',
            ),
        !point.sample ? t('두 시간 안에 배뇨 일정이 없습니다.', 'No void scheduled within two hours.') : null,
      ];
      text('note', desc.filter(Boolean).join(' '));
      button('pair').disabled = ref.g === point.g;
      text(
        'pair-hint',
        ref.g === point.g
          ? t('A와 B가 같습니다. 양을 바꾸세요.', 'A and B match. Change the quantity.')
          : 'A · ' +
              (ref.g ? ref.g + ' g' : t('선택한 식사 제외', 'Selected meal omitted')) +
              '　 B · ' +
              mark +
              '　 ' +
              (point.item.duration
                ? point.item.duration + t('분 유지', ' min fixed')
                : t('기본 흡수 곡선', 'Default intake')),
      );
      counts();
      evidence();
      press('view-0', !range);
      press('view-1', range);
      $('sweep').hidden = el.querySelector('.ds-real').hidden = $('details').hidden = range;
      conditional.reflect(ctx, point, range);
      button('csv').title = button('csv').ariaLabel = range
        ? t('예측 범위 CSV', 'Forecast range CSV')
        : t('모의 결과 CSV', 'Simulation CSV');
      if (range && ref.g !== point.g)
        text(
          'pair-hint',
          t(
            'B에 예측 범위를 고정합니다. 두 전신과 GRU 재실행에는 관측 편집을 적용하지 않습니다.',
            'Pin B’s range. Edited observations do not enter the bodies or the GRU rerun.',
          ),
        );
    }

    function choose(g) {
      if (!ctx) return;
      try {
        const next = record(g);
        const base = record($('ref').value === 'original' ? ctx.event.amount : 0);
        ref = base;
        point = next;
        issue();
        draw();
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        issue(t('양 또는 센서값이 계산 범위를 벗어났습니다.', 'Quantity or sensor outside model inputs.'));
        if (point) {
          $('grams').value = point.g;
          $('range').value = ctx.choices.indexOf(point.g);
        }
      }
    }
    function begin(index) {
      const token = ++version;
      ctx = M.prepare(current.run, index);
      $('meal').value = index;
      $('range').max = ctx.choices.length - 1;
      $('grams').min = ctx.choices[0];
      $('grams').max = ctx.choices.at(-1);
      $('ref').value = 'absent';
      $('ref').options[1].textContent = t('원래 양', 'Original') + ' · ' + ctx.event.amount + ' g';
      const counts = ctx.portions.map((p) =>
        choice(
          'amt-' + p.amount,
          p.box ? t('한 상자', 'Box') : p.count + t(p.unit[0], ' ' + p.unit[1] + (p.count === 1 ? '' : 's')),
        ),
      );
      counts.push(choice('amt-' + ctx.event.amount, t('원래 양', 'Original'), icon('reset', 15)));
      $('portions').innerHTML = counts.join('');
      point = ref = null;
      cache = new Map();
      h = Math.min(ctx.max, h);
      metric = metric === 2 ? 0 : metric;
      rows = [];
      button('csv').disabled = true;
      button('pair').disabled = true;
      choose(ctx.event.amount);
      if (!point) {
        conditional.reflect(null, null, false);
        $('active').hidden = true;
        $('empty').hidden = false;
        $('links').hidden = true;
        for (const cls of ['training', 'real']) el.querySelector('.ds-' + cls).hidden = true;
        return;
      }
      const pending = ctx.points.slice();
      $('desk').setAttribute('aria-busy', 'true');
      const batch = () => {
        if (token !== version || !active() || !el.isConnected) return;
        const begin = performance.now();
        do {
          const g = pending.shift();
          try {
            rows.push(record(g));
          } catch (error) {
            if (!(error instanceof RangeError)) throw error;
          }
        } while (pending.length && performance.now() - begin < 14);
        if (pending.length) requestAnimationFrame(batch);
        else {
          draw();
          button('csv').disabled = false;
          $('desk').setAttribute('aria-busy', 'false');
        }
      };
      requestAnimationFrame(batch);
    }
    function show(live) {
      $('desk').hidden = !live;
      if (!live) {
        version++;
        return;
      }
      // The dose panel can only use the synthetic body and its schedule.
      // Keep the current selection when visiting another tab.
      const next = context();
      if (
        point &&
        current?.run === next.run &&
        !button('csv').disabled &&
        privateView === next.forecast.external
      ) {
        draw();
        return;
      }
      current = { run: next.run, assumed: next.assumed, at: next.forecast.at };
      const list = M.options(current.run);
      privateView = next.forecast.external;
      $('active').hidden = $('links').hidden = !list.length;
      $('empty').hidden = !!list.length;
      for (const klass of ['training', 'real']) el.querySelector('.ds-' + klass).hidden = !list.length;
      if (!list.length) {
        conditional.reflect(null, null, false);
        point = null;
        return;
      }
      $('meal').replaceChildren();
      for (const j of list) {
        const e = current.run.events[j];
        const label = e.items
          ? e.items.map((it) => t(...S.Foods.record(it.id).name)).join(' + ')
          : t('탄수화물 ', 'Carbs ') + e.amount + ' g';
        const option = new Option(l.at(current.run.start, e.at) + ' · ' + label, j);
        option.title = e.items ? S.Foods.describe(e.items, t) : label;
        $('meal').append(option);
      }
      begin(list.find((i) => current.run.events[i].at >= current.at) ?? list.at(-1));
    }
    on($('meal'), 'change', () => begin(+$('meal').value));
    on($('ref'), 'change', () => choose(point.g));
    on($('range'), 'input', () => choose(ctx.choices[$('range').valueAsNumber]));
    on($('grams'), 'change', () => {
      const v = $('grams').valueAsNumber;
      if (!Number.isFinite(v) || v < ctx.choices[0] || v > ctx.choices.at(-1)) {
        $('grams').value = point.g;
        issue(t('가능한 범위 ', 'Available range ') + ctx.choices[0] + ' – ' + ctx.choices.at(-1) + ' g');
      } else {
        choose(ctx.nearest(v));
        $('grams').value = point.g;
        if (point.g !== v)
          issue(t('계산 가능한 가장 가까운 양을 사용했습니다.', 'Using the closest available quantity.'));
      }
    });
    on($('grams'), 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.currentTarget.blur();
      }
    });
    for (const k of ['group', 'compare']) on($(k), 'change', evidence);
    on(el, 'click', (e) => {
      const b = e.target.closest('button');
      if (!active() || !b || b.disabled) return;
      if (b.dataset.ds === 'edit') return edit();
      if (!point) return;
      if (b.dataset.dsBand) {
        const i = +b.dataset.dsBand;
        const offset = point.bin.raw[0] - point.g;
        const choices = ctx.choices.filter((g) => M.band(g + offset) === i);
        if (choices.length) choose(choices[Math.floor((choices.length - 1) / 2)]);
        $('range').focus({ preventScroll: true });
        return;
      }
      const k = b.dataset.dsCurve;
      if (k) {
        if (metric === 2) voidLine = k;
        else if (lines.includes(k))
          lines = lines.length > 1 ? lines.filter((x) => x !== k) : ['first', 'new', 'body'];
        else lines.push(k);
        draw();
        $('table')
          .querySelector('[data-ds-curve="' + k + '"]')
          .focus({ preventScroll: true });
        return;
      }
      if (!b.dataset.ds) return;
      const [kind, n] = b.dataset.ds.split('-');
      if (kind === 'view') {
        range = +n === 1;
        if (range) metric = 0;
        draw();
        el.querySelector('.pp-scroll').scrollTop = 0;
        return;
      }
      if (kind === 'amt') return choose(+n);
      if (kind === 'site') {
        site = +n;
        return evidence();
      }
      if (kind === 'metric') metric = +n;
      if (kind === 'minute') h = 60 * (+n + 1);
      draw();
    });
    function locate(e) {
      if (!rows.length) return;
      const box = $('axis').getBoundingClientRect();
      const min = rows[0].g,
        max = rows.at(-1).g;
      const g = ctx.nearest(min + ((max - min) * (e.clientX - box.left)) / box.width);
      if (g !== point.g) choose(g);
    }
    on($('axis'), 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || button('csv').disabled) return;
      $('axis').setPointerCapture(e.pointerId);
      locate(e);
    });
    on($('axis'), 'pointermove', (e) => {
      if ($('axis').hasPointerCapture(e.pointerId)) locate(e);
    });
    function pair() {
      if (!active() || !point || button('pair').disabled) return null;
      try {
        if (range) return { ...conditional.pair(ref.g, current.assumed), source };
        const target = metric === 2 ? point.sample.at - ctx.at : h;
        const key = ['glucose', 'hr', 'voided'][metric];
        return { ...M.pair(ctx, point.g, ref.g, target, key, current.assumed), source };
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        issue(
          t(
            '두 일정을 계산할 수 없습니다. 양이나 시각을 확인하세요.',
            'Cannot compare these plans. Check quantity or time.',
          ),
        );
        return null;
      }
    }
    function records() {
      if (!active() || !point || button('csv').disabled) return null;
      if (range) return conditional.records();
      const all = [...new Set([...rows, ref, point])].sort((a, b) => a.g - b.g);
      return {
        name: 'meal-quantity.csv',
        blob: new Blob([M.csv(all, ctx.start, ctx.at)], { type: 'text/csv;charset=utf-8' }),
      };
    }
    function clear() {
      conditional.clear();
      version++;
      current = ctx = ref = point = cache = null;
      rows = [];
      $('desk').removeAttribute('aria-busy');
    }
    return { show, pair, active, records, clear };
  }
  S.DoseLab = Object.freeze({ stage, controls, create });
})(globalThis.HWMStudio);
