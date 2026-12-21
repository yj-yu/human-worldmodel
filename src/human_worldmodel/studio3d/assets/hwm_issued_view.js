/* Compare the forecast issued at the fork with a later forecast made from
 * the two diverged synthetic histories. The cursor selects finished bins.
 * Nothing in this view supplies a value to the body or the sensor models. */
(function (S) {
  'use strict';
  const F = S.IssuedForecast,
    V = S.WorldView;
  const step = F.step;
  const unit = (k) => (k ? 'bpm' : 'mg/dL');
  const num = (v, sign = false) =>
    Math.abs(v) < 0.005 ? '0.00' : (v < 0 ? '−' : sign ? '+' : '') + Math.abs(v).toFixed(2);
  const display = (pair, j, k) => (k === 2 ? pair[1][j] - pair[0][j] : pair[k][j]);
  function create(host, st, actions) {
    const { t, at, eventName } = st.l;
    const el = host.querySelector('#w-issued');
    const $ = (k) => el.querySelector('#wi-' + k);
    const control = (k) => el.querySelector('[data-wi="' + k + '"]');
    const region = (k, label, inside = label, rest = '') =>
      `<button type="button" data-wi="${k}" aria-label="${label}" title="${label}" ${rest}>${inside}</button>`;
    const metricName = (j) => (j ? t('심박', 'Pulse') : t('혈당', 'Glucose'));
    const cols = ['A', 'B', 'B − A'];
    const traces = ['issued', 'update', 'body'];
    const text = { issued: t('첫 예측', 'First'), update: t('갱신', 'Revised'), body: t('전신', 'Body') };
    const label = t('5분 단위 예측 시각', 'Forecast target, in five-minute bins');
    let first = null,
      scheduled = null,
      range = null,
      arrived = false,
      rev = null,
      stage = -1,
      list = null,
      index = 0,
      column = 2,
      scale,
      selected = -1,
      lastMetric;
    const disabled = t(
      '기록을 사용한 예측은 모의 이력으로 갱신하지 않습니다.',
      'A prediction from a private history cannot be updated from simulated data.',
    );
    function markup() {
      const readout = (key) =>
        `<div class="wi-line wi-${key}" id="wi-${key}"><span>${text[key]}</span>${cols.map(() => '<b>—</b>').join('')}</div>`;
      return `<div class="wi-head">
        <strong>GRU</strong><span id="wi-clock"></span>
        <span id="wi-warning" hidden></span>
        ${region('close', t('예측선 지우기', 'Remove forecast'), V.icon('close', 14))}
      </div>
      <div class="wi-main">
        <div id="wi-chart">
          <div id="wi-range" aria-hidden="true"></div>
          <div id="wi-plot"><div id="wi-paths"></div>
            <i id="wi-indicator"></i>
            <input type="range" id="wi-lead" aria-label="${label}" min="0" step="5" max="120">
          </div>
          <div id="wi-ticks"></div>
        </div>
        <div id="wi-read">
          <div class="wi-line wi-headings"><span id="wi-units"></span>${cols.map((column, k) => region('col-' + k, t('그래프 ', 'Plot ') + column, column)).join('')}</div>
          ${traces.map(readout).join('')}
        </div>
      </div>
      <div id="wi-conditional" hidden><span id="wi-policy"></span><strong id="wi-interval"></strong></div>
      <div class="wi-tools">
        <div>${[0, 1].map((j) => region('key-' + j, metricName(j))).join('')}</div>
        ${region('return', t('분기 시각', 'Back to issue'), V.icon('reset', 14))}
        ${region('revise', t('이 시점까지 모의한 두 이력으로 다시 예측', 'Forecast again from simulated history up to this point'), t('여기서 갱신', 'Reissue'))}
        ${region('undo', t('새 예측 지우기', 'Remove revision'), V.icon('undo', 14))}
      </div>
      <p id="wi-message" role="status" hidden></p>
      <details id="wi-extra"><summary id="wi-source"></summary>
        <p id="wi-notes"></p>
        <p id="wi-range-note" hidden></p>
        <p>${t('전신은 각 시각 직전 5분의 중앙값입니다. 움직이는 몸의 순간값과 다를 수 있습니다. 예측값은 신체 모형에 입력되지 않습니다.', 'Body is the median in the preceding five minutes. The main view shows the instantaneous value. Predictions never feed the body equations.')}</p>
        <p>${t('커서를 움직이면 시간과 두 자세가 함께 바뀝니다. 표의 열을 선택하면 A, B 또는 B−A를 그립니다. 색이 있는 점은 계산된 5분 값입니다.', 'Scrub to move both bodies. Tap a column to graph A, B or B−A. Colored points mark five-minute outputs.')}</p>
        <p>${t('일정을 바꾸거나 화면을 떠나면 이 예측은 지워집니다. CSV를 저장하면 민감할 수 있는 예측값과 모의값이 포함됩니다.', 'Changing the plan or leaving this view clears these estimates. An exported CSV may contain sensitive predictions and simulated values.')}</p>
        ${region('save', t('예측과 모의값 저장', 'Save estimates and body summaries'), V.icon('data', 13) + ' CSV')}
      </details>`;
    }
    const stamp = (m) => at(st.start, m);
    const last = () => list.at(-1).t;
    const set = (k, v) => {
      $(k).textContent = v;
    };
    const pressed = (k, v) => control(k).setAttribute('aria-pressed', String(v));
    function draw() {
      const x = (t) => ((t - first.at) / (last() - first.at)) * 100;
      const atKey = (row, k) => display(row[k], index, column);
      const points = traces.map((k) => list.filter((r) => r[k]).map((row) => [x(row.t), atKey(row, k)]));
      const flat = points.flat().map((p) => p[1]);
      // Keep the range in its original channel, never subtract it to
      // invent an interval for the contrast. Until its independent issue
      // time the range cannot affect either the plot or the scale.
      const shaded = arrived && column === 1;
      if (shaded) for (const side of ['low', 'high']) for (const pair of range[side]) flat.push(pair[index]);
      if (column === 2) flat.push(0);
      const low = Math.min(...flat),
        high = Math.max(...flat),
        pad = Math.max(0.16 * (high - low), column === 2 ? 0.25 : 2);
      const min = low - pad,
        max = high + pad;
      scale = (v) => ((max - v) / (max - min)) * 100;
      const decimals = max - min < 10 ? 1 : 0;
      $('range').innerHTML = [max, min].map((v) => `<span>${v.toFixed(decimals)}</span>`).join('');
      const grid = [0, 25, 50, 75, 100].map((x) => `<path d="M${x} 0V100"/>`).join('');
      const line = (p, i) =>
        p.length
          ? `<polyline class="wi-${traces[i]}" points="${p.map(([x, v]) => x + ',' + scale(v)).join(' ')}"/>`
          : '';
      const pins = (p, i) =>
        p.map(([x, v]) => `<i class="wi-${traces[i]}" style="left:${x}%;top:${scale(v)}%"></i>`).join('');
      const bound = (side) =>
        range[side].map((value, i) => x(range.cutoff + (i + 1) * step) + ',' + scale(value[index]));
      const band = shaded
        ? `<polygon class="wi-shade" points="${bound('high').concat(bound('low').reverse()).join(' ')}"/><polyline class="wi-mean" points="${bound('mean').join(' ')}"/>`
        : '';
      $('paths').innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${grid}${band}${column === 2 ? `<path d="M0 ${scale(0)}H100" class="wi-zero"/>` : ''}
        ${rev ? `<path class="wi-cut" d="M${x(rev.at)} 0V100"/>` : ''}
        ${[2, 0, 1].map((i) => line(points[i], i)).join('')}
        </svg>${[2, 0, 1].map((i) => pins(points[i], i)).join('')}`;
      const ticks = [first.at];
      const span = last() - first.at;
      for (const m of [30, 60, 90]) if (span - m >= 0.28 * span) ticks.push(first.at + m);
      ticks.push(last());
      $('ticks').innerHTML = ticks.map((m) => `<span style="left:${x(m)}%">+${m - first.at}</span>`).join('');
      for (let i = 0; i < 3; i++) pressed('col-' + i, column === i);
      for (let j = 0; j < 2; j++) pressed('key-' + j, index === j);
      $('update').hidden = control('undo').hidden = !rev;
      $('lead').max = last() - first.at;
      set('units', unit(index));
      selected = -1;
    }
    function notices() {
      const contexts = rev ? [first, rev] : [first];
      const caps = contexts.some((z) => z.caps.length),
        outside = contexts.some((z) => z.outside);
      const date = stamp(first.at);
      const key = {
        all: t('전체', 'All data'),
        apart: t('분리', 'Separate'),
        random: t('일부', 'Subset'),
        futures: t('미래 분리', 'No joint futures'),
      }[first.fit];
      const source =
        first.origin === 'local'
          ? t('개인 보정', 'Personal')
          : first.origin === 'csv'
            ? 'CSV'
            : t('모의 기록', 'Simulated');
      $('warning').hidden = !(caps || outside);
      set('warning', caps ? t('입력 상한', 'Capped') : outside ? t('범위 밖', 'Outside') : '');
      const prefix = rev ? stamp(rev.at) + t(' 갱신', ' revision') : source;
      set('source', date + t(' 발행', ' issue') + ' · ' + prefix + ' · ' + t('입력과 한계', 'Inputs'));
      const omit = [...new Set(contexts.flatMap((s) => s.ignored))].map(eventName).join(', ');
      const note = [
        source + ' · Brno GRU · ' + key,
        first.masked
          ? first.origin === 'local'
            ? t(
                '과거 행동은 가렸고 두 경로에 같은 개인 보정값을 썼습니다.',
                'Past actions are masked. Both paths use the same personal correction.',
              )
            : t(
                '과거 행동을 가리고 개인 보정 없이 계산했습니다.',
                'Past actions are masked. No personal correction was applied.',
              )
          : null,
        first.held
          ? t(
              '시작 전 ' + first.held + '분은 기준값으로 채웠습니다.',
              'Baseline held for ' + first.held + ' min before the start.',
            )
          : null,
        first.origin === 'body'
          ? t(
              '갱신하면 이때까지 두 몸에서 각각 계산한 기록을 읽어 남은 시각만 다시 예측합니다.',
              'Reissuing reads each simulated history up to this time and predicts only later targets.',
            )
          : disabled,
        rev
          ? t(
              stamp(rev.at) + ' 직전까지 두 모의 경로를 각각 사용했습니다.',
              'Each body supplied its own history up to ' + stamp(rev.at) + '.',
            )
          : null,
        omit ? t('직접 입력에서 제외한 행동 ', 'Ignored events ') + omit + '.' : null,
        t(
          '식사는 시작할 때 총량을 사용하고 운동은 지속 시간만 읽습니다. 속도와 경사, 물과 배뇨는 입력에 없습니다.',
          'Meals enter at onset. Movement enters by duration. Pace, slope, water and voids are omitted.',
        ),
        contexts.some((z) => z.zeros)
          ? t('미입력 지방·단백질은 0으로 두었습니다.', 'Missing fat or protein was treated as zero.')
          : null,
        caps
          ? t(
              '5분 입력 상한을 적용했습니다. 전신에는 원래 양을 넣습니다.',
              'The GRU caps doses per five minutes. The body uses the original amounts.',
            )
          : null,
        ...[
          ...new Set(
            contexts.flatMap((z) =>
              z.excess.map((v) => {
                const kind = {
                  carb: t('탄수화물', 'carbs'),
                  fat: t('지방', 'fat'),
                  protein: t('단백질', 'protein'),
                }[v.key];
                return (
                  stamp(z.at + v.offset) + ' ' + kind + ' ' + Number(v.grams.toFixed(2)) + ' → ' + v.limit + ' g.'
                );
              }),
            ),
          ),
        ],
        outside
          ? t('일부 값이 센서 모델의 범위를 벗어났습니다.', 'Some values fall outside the sensor model range.')
          : null,
      ];
      set('notes', note.filter(Boolean).join(' '));
      $('range-note').hidden = !arrived;
      if (arrived) {
        const plan =
          range.policy === 'index' ? t('선택한 식사만', 'Current meal only') : t('전체 일정', 'Full plan');
        const mode = {
          both: t('두 센서', 'Both sensors'),
          glucose: t('혈당', 'Glucose'),
          pulse: t('심박', 'Pulse'),
          last: t('마지막 한 쌍', 'Last pair'),
          extra_pair: t('45분에 두 센서 추가', 'Both added at 45 min'),
          extra_pulse: t('45분에 심박 추가', 'Pulse added at 45 min'),
        }[range.mode];
        const origin = range.edited ? t('관측값 편집', 'Edited readings') : t('모의 관측', 'Simulated readings');
        set(
          'policy',
          'B · ' + stamp(range.cutoff) + ' · ' + (range.edited ? t('편집', 'Edited') : t('예측 범위', 'Range')),
        );
        set(
          'range-note',
          [plan, origin, mode, range.used + t('개 반영', ' used')].join(' · ') +
            '. ' +
            t(
              'B의 보라색 음영은 한 시점의 90% 범위입니다. 점선은 그 평균입니다. 발행한 범위는 고정되며 여기서 갱신은 두 전신이 계산한 값으로 GRU를 다시 실행합니다. 이 CSV에는 별도 범위를 넣지 않습니다.',
              'Violet shows the pointwise 90% range on B and its dashed mean. It stays fixed. Reissue reruns the GRU with the two bodies’ simulated histories. This CSV excludes the separate range.',
            ),
        );
      } else set('range-note', '');
    }
    function update() {
      if (!first) return;
      const now = st.minute;
      const phase = now < first.at ? 0 : scheduled && now >= scheduled.at ? 2 : 1;
      const available = !!range && now >= range.cutoff;
      if (stage !== phase || available !== arrived) {
        arrived = available;
        stage = phase;
        el.dataset.early = String(stage === 0);
        // Restore a later curve only as the clock crosses its issue time.
        // Until then it contributes neither points nor axis limits.
        rev = stage === 2 ? scheduled : null;
        const { base, current } = st.result;
        list = F.rows(first, current, base, rev);
        notices();
        draw();
        control('save').disabled = stage === 0;
        $('message').hidden = stage === 1;
        if (rev)
          set('message', stamp(rev.at) + t('에 다시 계산 · 이후 시각만 표시', ' revision · later targets only'));
        if (stage === 0)
          set(
            'message',
            t(
              stamp(first.at) + '부터 예측선을 볼 수 있습니다.',
              'Forecasts available from ' + stamp(first.at) + '.',
            ),
          );
      }
      if (lastMetric !== st.metric) {
        lastMetric = st.metric;
        if (F.keys.includes(lastMetric) && F.keys[index] !== lastMetric) {
          index = F.keys.indexOf(lastMetric);
          draw();
        }
      }
      if (selected === now) return;
      selected = now;
      const t0 = first.at,
        point = F.latest(first, now);
      const i = (point - t0) / step - 1;
      const active = now <= last() ? list[i] : null;
      const j = arrived ? (point - range.cutoff) / step - 1 : -1;
      const here = arrived && column === 1 && active && j >= 0 && j < range.mean.length;
      $('conditional').hidden = !here;
      const fixed = (v) => v.toFixed(1);
      set(
        'interval',
        here
          ? fixed(range.mean[j][index]) +
              ' · 90% ' +
              fixed(range.low[j][index]) +
              ' – ' +
              fixed(range.high[j][index]) +
              ' ' +
              unit(index)
          : '',
      );
      const revise = control('revise');
      revise.disabled = first.origin !== 'body' || !active || point >= last() || point === rev?.at;
      const clock = !active
        ? now < t0
          ? t('발행 전', 'Before')
          : now > last()
            ? t('예측 종료', 'Ended')
            : t('첫 값 +5분', 'First at +5')
        : stamp(point) + ' · +' + (point - t0) + t('분', ' min');
      set('clock', clock);
      for (const k of traces) {
        const pair = active?.[k];
        const nodes = $(k).querySelectorAll('b');
        nodes.forEach((cell, j) => {
          cell.dataset.selected = String(j === column);
          cell.textContent = pair ? num(display(pair, index, j), j === 2) : '—';
        });
      }
      const lead = Math.min(last() - t0, Math.max(0, point - t0));
      $('indicator').hidden = now < t0 || now > last();
      $('indicator').style.left = (100 * lead) / (last() - t0) + '%';
      $('lead').value = lead;
      $('lead').setAttribute('aria-valuetext', clock);
    }
    function clear() {
      first = scheduled = rev = list = range = null;
      arrived = false;
      el.hidden = true;
      delete el.dataset.range;
      el.replaceChildren();
      host.removeAttribute('data-issued');
    }
    function render() {
      stage = -1;
      update();
    }
    function show(prediction, revision = null, pinned = null) {
      range = pinned;
      el.dataset.range = String(!!pinned);
      arrived = false;
      first = prediction;
      scheduled = revision;
      lastMetric = st.metric;
      index = st.metric === 'hr' ? 1 : 0;
      column = range ? 1 : 2;
      el.innerHTML = markup();
      render();
      el.hidden = false;
      host.dataset.issued = 'true';
      el.parentElement.scrollTop = 0;
    }
    el.addEventListener('input', (e) => {
      if (first && e.target === $('lead')) actions.setTime(first.at + e.target.valueAsNumber);
    });
    el.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-wi]');
      if (!first || !button || button.disabled) return;
      const [cmd, param] = button.dataset.wi.split('-');
      const { base, current } = st.result;
      if (cmd === 'close') {
        clear();
        actions.focus();
      } else if (cmd === 'save') {
        const csv = F.records(first, current, base, rev);
        S.WorldPanels.save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'paired-forecasts.csv');
      } else if (cmd === 'key') {
        index = +param;
        actions.metric(F.keys[index], false);
        draw();
        update();
      } else if (cmd === 'col') {
        column = +param;
        draw();
        update();
      } else if (cmd === 'return') actions.setTime(first.at);
      else if (cmd === 'revise' || cmd === 'undo') {
        actions.play(false);
        try {
          scheduled = cmd === 'revise' ? F.revise(first, current, base, F.latest(first, st.minute)) : null;
        } catch (err) {
          if (!(err instanceof RangeError)) throw err;
          $('message').hidden = false;
          set(
            'message',
            t(
              '두 몸의 기록이 예측 입력 범위를 벗어나 이전 예측을 유지합니다.',
              'Simulated history outside model inputs. Prior predictions retained.',
            ),
          );
          return;
        }
        render();
        if (rev) actions.setTime(rev.at + step);
      }
    });
    const info = () =>
      first
        ? {
            at: first.at,
            end: last(),
            count: list.length,
            rev: rev?.at ?? null,
            origin: first.origin,
            fit: first.fit,
            key: F.keys[index],
            column,
            active: $('indicator').hidden || selected < first.at + step ? null : F.latest(first, selected),
            capped: !!first.caps.length,
          }
        : null;
    return { show, clear, update, info };
  }
  S.IssuedView = Object.freeze({ create });
})(globalThis.HWMStudio);
