/* A playback clock for the sensor learner. All data and fitted corrections
 * live in this one panel. The practice day never enters a real forecast. */
(function (S) {
  'use strict';
  const R = S.SensorReplay,
    V = S.WorldView,
    L = S.WorldRollout;
  const periods = [30, 60, 120],
    keys = ['glucose', 'hr'];
  const fragment = (id, text, attrs = '') => `<button type="button" id="pr-${id}" ${attrs}>${text}</button>`;
  const print = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const diff = (a, b) => {
    const v = Number((a - b).toFixed(2));
    return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  };
  const mod = (t) => ((t % 1440) + 1440) % 1440;
  function stamp(at, now) {
    const d = Math.floor((at + now) / 1440);
    return (d ? 'D' + (d > 0 ? '+' : '−') + Math.abs(d) + ' · ' : '') + V.clock(mod(now + at));
  }
  function markup(t) {
    return `<div id="pp-replay" hidden>
    <div class="pa-head">
     <div><small id="pr-caption"></small><h3 id="pr-headline">${t('도착한 기록으로 다시 예측', 'Learn as readings arrive')}</h3></div>
     <div class="pp-pills" role="group" aria-label="${t('센서', 'Sensor')}">
      <button type="button" data-pr-signal="0">${t('혈당', 'Glucose')}</button>
      <button type="button" data-pr-signal="1">${t('심박', 'Pulse')}</button>
     </div>
    </div>
    <div class="pp-box pr-transport">
     <div class="pp-row pr-top">
      ${S.PlanView.modes(t)}
      <div class="pr-time"><strong id="pr-time"></strong> <small id="pr-position"></small></div>
      <div class="pp-pills" role="group" aria-label="${t('예측 시점', 'Forecast horizon')}">
       ${periods.map((h) => `<button type="button" data-pr-min="${h}">${h}${t('분', ' min')}</button>`).join('')}
      </div>
     </div>
     <div class="pr-rail">
       ${fragment('play', t('재생', 'Play'))}
       <input type="range" id="pr-cursor" min="0" max="1" value="0" step="1" aria-label="${t('기록을 재생할 시점', 'Replay time')}">
       ${fragment('last', t('끝으로', 'Latest'))}
     </div>
    </div>
    <button type="button" id="pn-summary" hidden></button>
    <div id="pr-info" role="status" hidden></div>
    <div id="pr-content" hidden>
     <div id="pr-issued"><div class="pp-row pr-heading"><strong id="pr-forecast"></strong><small id="pr-n"></small></div>
     <div class="pa-big" id="pr-values"></div>
     <small id="pr-range" hidden></small>
     <div id="pr-plot"></div>
     <div class="pr-legend" id="pr-key"></div>
     </div>
     <div class="pr-check">
      <div class="pp-row"><strong>${t('그때까지 채점한 예측', 'Resolved forecasts')}</strong><small id="pr-count"></small></div>
      <div id="pr-progress"></div>
      <div id="pr-latest"></div>
      <div class="pp-row"><small>${t('정답 도착 시각 순서', 'Ordered by arrival')}</small><small>${t('절대 오차 · 낮을수록 좋음', 'Absolute error · lower is better')}</small></div>
     </div>
     <small id="pr-foot"></small>
    </div>
   </div>`;
  }
  function controls(t, origin) {
    const name = t('빈 양식', 'Template');
    return `${S.PlanView.controls(t)}<h3>${t('학습할 기록', 'Training history')}</h3>
   <div class="pp-box">
    <div class="pp-row"><strong id="pr-kind"></strong><small id="pr-duration"></small></div>
    <p id="pr-description"></p>
    <div class="pp-files">
      ${V.btn('roll-learn-template', name, V.icon('cloud', 14) + name)}
      ${fragment('open', t('CSV 학습', 'Train on CSV'), 'class="w-primary"')}
      <input id="pr-file" type="file" accept=".csv,text/csv" hidden>
    </div>
    ${fragment('practice', t('기록 삭제 후 가상 하루로', 'Clear file and use practice day'), 'disabled')}
    <p id="pr-message" role="status"></p>
   </div>
   <details id="pr-help" class="pp-spec">
    <summary>${t('형식과 도착 시각', 'File format and arrival times')}</summary>
    <p>${t('본인이 사용할 수 있는 비식별 기록 한 사람분만 넣으세요. 이 창 안에서 처리하며 닫으면 사라집니다.', 'Use one authorized, de-identified record. It stays in this window and clears on close.')}</p>
    <p>${t('0분은 일정 비교의 기준 시각', 'Zero is the forecast clock')} <b>${origin}</b>. ${t('직전 최대 31일을 분 단위로 적습니다. 양식은 이틀 분량입니다.', 'Use minutes relative to this time, up to 31 days back. The template covers two days.')}</p>
    <p>${t('첫 열은 5분 구간의 끝, 둘째 열은 값이 도착한 시각입니다. −60에 끝난 측정이 20분 늦었으면 −60,−40을 적습니다.', 'First column is the end of a five-minute bin. Second is arrival time. If a bin ending at −60 arrived 20 min late, enter −60,−40.')}</p>
    <p>${t('셋째 열에 혈당, 넷째 열에 심박의 5분 중앙값을 적고 결측은 비워둡니다. 두 센서가 따로 도착하면 같은 종료 시각을 두 줄에 쓰고 한 줄에 한 값만 넣습니다.', 'Use five-minute medians of glucose in column three and pulse in four. Leave missing values blank. If sensors arrive separately, use two rows with the same end time, one value on each.')}</p>
    <code>-60,-60,106,<br>-60,-40,,72</code>
    <small>${t('혈당', 'Glucose')} 40–400 mg/dL · ${t('심박', 'Pulse')} 35–220 bpm · UTF-8 ≤ 512 KiB</small>
   </details>
   <label id="pr-filter" hidden><input type="checkbox" id="pr-only"> ${t('목표 시각까지 예고가 있었던 예측만 채점', 'Show scores only for forecasts with plans by the target')}</label>
   <div id="pr-performance"></div>
   ${S.PlanView.help(t)}
   <div id="pr-connect" class="pp-box" hidden>
    <b>${t('최근 기록으로 두 미래 비교', 'Compare plans with this history')}</b>
    <p>${t('마지막 시점의 관측과 보정을 A와 B에 같이 씁니다. 이전 행동은 숨기고, 미래 일정은 비교 화면을 따릅니다. 행동별 효과를 새로 학습하지 않습니다.', 'Both paths use the last readings and the same correction. Past logs are hidden. Future plans come from Compare. The effect of an action is unchanged.')}</p>
    ${fragment('use', t('일정 비교에서 사용', 'Use in Compare'), 'class="w-primary"')}
    <small id="pr-limit"></small>
   </div>
   <details class="pp-spec" id="pr-how"><summary>${t('무엇을 학습하나요?', 'What does it learn?')}</summary>
    <p>${t('이전 2시간에 센서별 18개 이상, 마지막 구간은 두 값이 모두 있어야 합니다. 30분마다 미래 일정 없이 5~120분 뒤를 예측합니다.', 'Each sensor needs 18 of 24 past bins and a reading in the final bin. Every 30 minutes the model forecasts 5 to 120 minutes ahead without action logs.')}</p>
    <p>${t('관측이 도착하면 고정 GRU가 그때 예측한 값과의 오차를 릿지 회귀로 학습합니다. 시각, 최근 평균과 변화, 고정 예측이 입력입니다. 혈당과 심박, 예측 간격별로 따로 학습합니다.', 'A ridge regression learns the frozen GRU’s errors when measurements arrive. It uses time, the recent mean and change, and the frozen prediction. Each signal and horizon has its own fit.')}</p>
    <p>${t('보정 한도는 혈당 ±20 mg/dL, 심박 ±15 bpm입니다. 첫 예측은 학습 전과 같습니다. 그 뒤에도 오차가 커질 수 있습니다.', 'Adjustments are limited to ±20 mg/dL and ±15 bpm. The first forecast is unchanged. Later updates can make errors larger.')}</p>
    <small>${t('공개 자료의 실제 비교와 한계', 'Public comparisons and limits')} · tools/evidence/REPLAY.md</small>
   </details>`;
  }

  function performancePlot(rows, now, el, t, methods) {
    const w = Math.max(250, el.clientWidth),
      h = Math.max(82, el.clientHeight);
    if (!rows.length) return '';
    const triple = methods.length === 3;
    const part = rows.slice(w > 460 ? (triple ? -28 : -36) : triple ? -14 : -18);
    const size = (w - 54) / part.length,
      bottom = h - 22;
    const left = (i) => 34 + size * i;
    const value = (r, key) => Math.abs(r[key] - r.observed);
    const peak = Math.max(1, ...part.flatMap((r) => methods.map((m) => value(r, m))));
    const interval = peak < 8 ? 1 : peak < 25 ? 5 : peak < 65 ? 10 : 20;
    const max = interval * Math.ceil(peak / interval);
    const y = (v) => bottom - ((bottom - 10) * v) / max;
    const grid = (v) =>
      `<path d="M28 ${y(v)}H${w - 9}" stroke="#365569" stroke-dasharray="3 3"/><text x="23" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    const tick = (i) => stamp(part[i].available, now);
    const bars = part
      .map((r, i) =>
        methods
          .map((k, j) => {
            const a = left(i) + size * 0.5,
              dx = Math.min(12, (size * 0.8) / methods.length),
              v = value(r, k);
            return `<rect x="${a + (j - methods.length / 2) * dx + 0.3}" width="${dx - 0.6}" height="${bottom - y(v)}" y="${y(v)}" rx="${Math.min(1.5, dx * 0.22)}" fill="${['#67e6ce', '#ffb17d', '#cab5ff'][j]}" opacity="${i === part.length - 1 ? 1 : 0.83}"/>`;
          })
          .join(''),
      )
      .join('');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${t('예측별 최근 절대 오차', 'Recent absolute errors by method')}">
   ${grid(0)}${grid(max)}${max >= 2 && h >= 115 ? grid(max / 2) : ''}
   ${bars}<text x="30" y="${h - 4}">${tick(0)}</text>
   ${part.length > 1 ? `<text x="${w - 8}" y="${h - 4}" text-anchor="end">${tick(part.length - 1)}</text>` : ''}
  </svg>`;
  }
  function create(el, l, on, signal, source, at, apply) {
    const { t } = l;
    const $ = (id) => el.querySelector('#pr-' + id);
    const set = (k, value) => {
      $(k).textContent = value;
    };
    const main = el.querySelector('#pp-replay'),
      section = el.querySelector('#pp-train');
    const zero = (source.start + at) % 1440;
    section.innerHTML = controls(t, V.clock(zero));
    let log = null,
      onlyPlans = false,
      pos = 0,
      h = 60,
      k = 0,
      local = false,
      token = 0,
      busy = false,
      playing = false,
      timer;
    const plans = S.PlanView.create(el, l, on, signal, stamp, source.person.height, {
      pause,
      update,
      seek(index) {
        pos = Math.min(log.timeline.length - 1, Math.max(0, index));
        update();
      },
    });
    const point = (title, value, cls) => `<div><span>${title}</span><b class="pa-${cls}">${value}</b></div>`;
    function message(text = '', bad = false) {
      $('message').hidden = !text;
      $('message').classList.toggle('pr-error', bad);
      set('message', text);
    }
    function pause() {
      playing = false;
      clearInterval(timer);
      set('play', t('재생', 'Play'));
      $('play').setAttribute('aria-pressed', 'false');
    }
    function toggle() {
      if (!log || busy || plans.busy) return;
      if (playing) {
        pause();
        return;
      }
      if (pos === log.timeline.length - 1) pos = 0;
      playing = true;
      set('play', t('멈춤', 'Pause'));
      $('play').setAttribute('aria-pressed', 'true');
      update();
      timer = setInterval(() => {
        if (signal.aborted || main.hidden || pos >= log.timeline.length - 1) {
          pause();
          return;
        }
        pos++;
        update();
        if (pos === log.timeline.length - 1) pause();
      }, 650);
    }
    function drawStats(rows, unit) {
      const planned = plans.active;
      const methods = planned ? ['history', 'literal', 'weighted'] : ['fixed', 'linear'];
      const report = planned && onlyPlans ? rows.filter((r) => r.affected) : rows;
      const complete = report
        .filter((v) => v.observed !== null)
        .sort((a, b) => a.available - b.available || a.at - b.at);
      const n = complete.length;
      const last = complete.at(-1);
      const slice = log.timeline.slice(0, pos + 1);
      const gaps = slice.filter((v) => v.skip === 'last').length;
      const short = slice.filter((v) => v.skip === 'history').length;
      const average = (method) =>
        n ? complete.reduce((v, row) => v + Math.abs(row[method] - row.observed), 0) / n : null;
      const stat = (label, method, color = '') => {
        const mean = average(method);
        return `<span class="${color}">${label}</span><b class="${color}">${last ? print(last[method]) : '—'}</b><b class="${color}">${n ? mean.toFixed(2) : '—'}</b>`;
      };
      const out = $('performance');
      $('filter').hidden = !planned;
      $('only').checked = onlyPlans;
      const metrics = planned
        ? stat('A · ' + t('센서만', 'History'), 'history', 'pa-all') +
          stat('B · ' + t('예고대로', 'Literal'), 'literal', 'pa-high') +
          stat('C · ' + t('반영률 학습', 'Weighted'), 'weighted', 'pa-plan')
        : stat(t('직전값 유지', 'Last reading'), 'hold') +
          stat(t('평균 보정', 'Offset only'), 'offset') +
          stat('A · ' + t('고정 모델', 'Frozen'), 'fixed', 'pa-all') +
          stat('B · ' + t('기록 학습', 'Adapted'), 'linear', 'pa-high');
      out.innerHTML = `<div class="pp-row"><h3>${t('채점 결과', 'Performance')}</h3><small>${l.name(keys[k])} · ${unit}</small></div>
      <div class="pr-table">
       <small>${t('예측 방식', 'Forecast')}</small><small>${t('최근 채점한 값', 'Last scored')}</small><small>${t('평균 절대 오차', 'Mean abs. error')}</small>
       ${metrics}
      </div>
      <div class="pp-row"><span>${t('평균 오차 차이', 'Mean error change')} ${planned ? 'C' : 'B'}−A</span><strong>${n ? diff(average(methods.at(-1)), average(methods[0])) + ' ' + unit : '—'}</strong></div>
      <small>${t('예측', 'Issued')} ${rows.length}${planned ? ' · ' + t('예고 있음 ', 'With plans ') + rows.filter((v) => v.affected).length : ''} · ${t('마지막 값 누락', 'Final bin missing')} ${gaps} · ${t('이력 부족', 'Short history')} ${short}</small>`;
      set('count', n + t('회', ' results') + ' · ' + unit);
      $('progress').hidden = !n;
      $('progress').innerHTML = performancePlot(complete, log.now, $('progress'), t, methods);
      $('latest').innerHTML = last
        ? `<span>${stamp(last.end, log.now)} ${local ? t('측정', 'measured') : t('모의', 'simulated')} <b>${print(last.observed)}</b></span> <span class="pa-all">A ${print(last[methods[0]])}</span> <span class="pa-high">B ${print(last[methods[1]])}</span>${planned ? ` <span class="pa-plan">C ${print(last.weighted)}</span>` : ''}
        ${last.available !== last.end ? `<small>${t('도착', 'Received')} ${stamp(last.available, log.now)}</small>` : ''}`
        : t('현재 시각까지 정답이 도착한 예측이 없습니다.', 'No forecast has a known result at this time.');
      set(
        'foot',
        planned
          ? t(
              'A는 기록 학습, B는 예고를 모두 반영한 예측입니다. C의 반영률은 계획을 지킬 확률이 아닙니다.',
              'A uses adapted history. B uses the full proposal. C scales the shift without estimating compliance.',
            )
          : t(
              '각 쌍은 측정 한 건의 두 예측 오차입니다. 도착한 값으로만 학습합니다.',
              'Each pair compares two errors for the same reading. Only received values update the fit.',
            ),
      );
    }

    function gate() {
      plans.update(log, pos, busy);
      $('open').disabled = busy;
      $('practice').disabled = !local && !busy;
      for (const control of ['play', 'cursor', 'last'])
        $(control).disabled = busy || plans.busy || !log || log.timeline.length < 2;
      $('connect').hidden = !local;
      const current = log?.timeline[pos];
      const latest = current?.at === 0 && current?.frame;
      const trained = latest && latest.prior.some((pair) => pair.some((v) => v > 0));
      $('use').disabled = busy || !local || !trained;
      set(
        'limit',
        !local
          ? ''
          : current?.at !== 0
            ? t('끝으로 이동한 뒤 사용할 수 있습니다.', 'Move to the end to use the latest history.')
            : !latest
              ? t(
                  '0분의 두 센서값과 직전 이력을 확인하세요.',
                  'Check both final readings and the previous history.',
                )
              : !trained
                ? t('학습에 쓸 이전 예측 결과가 더 필요합니다.', 'Earlier forecasts need at least one result.')
                : t(
                    '미래 일정을 바꿨을 때의 개인 보정은 검증하지 않았습니다.',
                    'Personal corrections under changed plans have not been validated.',
                  ),
      );
      main.setAttribute('aria-busy', String(busy || plans.busy));
    }
    function update() {
      gate();
      for (const b of main.querySelectorAll('[data-pr-min]'))
        b.setAttribute('aria-pressed', String(+b.dataset.prMin === h));
      for (const b of main.querySelectorAll('[data-pr-signal]'))
        b.setAttribute('aria-pressed', String(+b.dataset.prSignal === k));
      if (!log) {
        $('content').hidden = true;
        return;
      }
      const frame = log.timeline[pos],
        f = frame.frame;
      const label = stamp(frame.at, log.now),
        end = stamp(frame.at + h, log.now);
      const name = l.name(keys[k]),
        unit = V.unit(keys[k]),
        j = h / 5 - 1;
      set(
        'caption',
        local
          ? t('CSV · 이 기기에서만', 'CSV · local only')
          : t('연습 · 현재 일정으로 만든 가상 하루', 'Practice · a day from this world'),
      );
      set('time', label);
      set('position', String(pos + 1) + ' / ' + log.timeline.length);
      set('kind', local ? t('파일의 센서 기록', 'CSV recording') : t('전신 모형의 가상 기록', 'Simulated record'));
      set('duration', (-log.start / 60).toFixed(1) + t('시간', ' h'));
      set(
        'description',
        local
          ? t(
              '0분은 ' + V.clock(zero) + '입니다. 기록이 실제로 도착한 시각까지 되돌려 봅니다.',
              'Zero is ' + V.clock(zero) + '. Replay uses the arrival times in your file.',
            )
          : t(
              '전신의 기존 일정을 하루 동안 계산한 가상 신호입니다. 기록을 올리기 전에는 실제 사람의 자료를 쓰지 않습니다.',
              'These signals come from a day of your simulated schedule. Practice uses no personal sensor file.',
            ),
      );
      $('cursor').max = log.timeline.length - 1;
      $('cursor').value = pos;
      $('cursor').setAttribute('aria-valuetext', label);
      $('info').hidden = !!f;
      if (!f)
        set(
          'info',
          frame.skip === 'last'
            ? t(
                '이번 예측을 건너뛰었습니다. 마지막 구간의 두 측정값이 모두 필요합니다.',
                'Forecast skipped. Both final readings are required.',
              )
            : t(
                '이번 예측을 건너뛰었습니다. 직전 24개 중 센서별로 18개 이상 필요합니다.',
                'Forecast skipped. Each sensor needs at least 18 of the last 24 readings.',
              ),
        );
      $('content').hidden = false;
      $('issued').hidden = !f;
      if (!f) {
        for (const id of ['plot', 'values', 'n', 'forecast', 'range']) set(id, '');
      } else {
        set('forecast', end + ' · ' + name + ' (' + unit + ')');
        const show = plans.active,
          branches = show ? plans.forecast(f) : null;
        const a = show ? branches.history : f.fixed,
          b = show ? branches.literal : f.linear,
          c = branches?.weighted;
        const outside = L.outsideChannels(a, b, c);
        $('range').hidden = !outside.length;
        set(
          'range',
          outside.length
            ? t('관측 자료의 허용 범위 밖 예측 · ', 'Forecast beyond the sensor data limits · ') +
                outside.map((i) => l.name(keys[i]) + ' ' + (i ? '35–220 bpm' : '40–400 mg/dL')).join(' / ')
            : '',
        );
        const prior = branches?.prior?.[j][k] ?? 0;
        const weight = branches?.weight?.[j][k] ?? 0;
        set(
          'n',
          show
            ? (branches.first >= 0 && branches.first <= j
                ? t('반영률 ', 'Weight ') + (weight * 100).toFixed(1) + '%'
                : t('예고 미반영', 'No action yet')) +
                ' · ' +
                prior +
                t('회', ' updates')
            : t('이전 학습 ', 'Prior updates ') + f.prior[j][k] + t('회', ''),
        );
        const nameA = show ? t('센서만', 'History') : t('고정 모델', 'Frozen');
        const nameB = show ? t('예고대로', 'Literal') : t('기록 학습', 'Adapted');
        const nameC = t('반영률 학습', 'Weighted');
        $('values').innerHTML =
          point('A · ' + nameA, print(a[j][k]), 'all') +
          point('B · ' + nameB, print(b[j][k]), 'high') +
          (show
            ? point('C · ' + nameC, print(c[j][k]), 'plan')
            : point(t('보정량', 'Correction') + ' B−A', diff(b[j][k], a[j][k]), 'gap'));
        $('key').innerHTML = [t('기록', 'Received'), 'A ' + nameA, 'B ' + nameB, ...(show ? ['C ' + nameC] : [])]
          .map((v) => `<span>${v}</span>`)
          .join('');
        const plot = $('plot');
        plot.innerHTML = S.RolloutChart.plot(
          l,
          { a, b, c, history: f.history, held: 0, replay: true },
          k,
          h,
          plot.clientWidth,
          plot.clientHeight,
        );
      }
      drawStats(plans.active ? plans.evaluations(h, k) : R.evaluations(log, h, k, frame.at), unit);
    }
    async function load(file) {
      pause();
      const serial = ++token;
      const stop = () => token !== serial || signal.aborted;
      busy = true;
      gate();
      message(t('기록 확인 중…', 'Checking history…'));
      try {
        if (file && file.size > R.MAX_BYTES) throw new RangeError('rows');
        const raw = file ? await file.text() : null;
        if (stop()) return;
        const readings = file ? R.parse(raw) : L.practice(source);
        const hour = file ? zero : source.start;
        const next = await R.runAsync(readings, hour, {
          stop,
          progress: (q) => message(t('시간순 학습 중 ', 'Replaying ') + Math.floor(100 * q) + '%'),
        });
        if (stop()) return;
        if (!next?.frames.length) throw new RangeError('coverage');
        plans.reset();
        onlyPlans = false;
        log = next;
        local = !!file;
        pos = next.timeline.length - 1;
        apply(null);
        message(
          local
            ? t(
                '계산했습니다. 비교 화면에 적용하려면 아래에서 선택하세요.',
                'Ready. Choose Use in Compare below to apply.',
              )
            : '',
        );
      } catch (error) {
        if (stop()) return;
        const errors = {
          time: t(
            '시각은 0 이하입니다. 종료는 5분 단위, 도착은 종료 이후여야 합니다.',
            'Use nonpositive minutes. End on a five-minute grid. Arrival must be at or after the end.',
          ),
          duplicate: t('같은 구간에 같은 센서값이 두 번 있습니다.', 'Duplicate sensor reading for one bin.'),
          bounds: t('단위와 숫자 범위, 빈칸을 확인하세요.', 'Check numeric values, ranges and units.'),
          coverage: t(
            '예측 가능한 시점이 없습니다. 센서별 18개 이상과 마지막 구간의 두 값이 필요합니다.',
            'No eligible time. Each sensor needs at least 18 readings and a complete final bin.',
          ),
        };
        const msg = Object.hasOwn(errors, error.message)
          ? errors[error.message]
          : t('파일 크기와 열 이름, 양식을 확인하세요.', 'Check size, columns and template.');
        message(msg + ' ' + (log ? t('이전 기록을 유지했습니다.', 'Previous replay kept.') : ''), true);
      } finally {
        if (!stop()) {
          busy = false;
          update();
        }
      }
    }
    function reset() {
      token++;
      pause();
      plans.reset();
      busy = local = onlyPlans = false;
      log = null;
      pos = 0;
      apply(null);
      for (const id of [
        'plot',
        'range',
        'values',
        'caption',
        'kind',
        'time',
        'duration',
        'position',
        'performance',
        'latest',
        'count',
        'n',
        'forecast',
        'progress',
        'description',
      ])
        set(id, '');
      $('file').value = '';
      $('cursor').value = '0';
      $('cursor').max = 1;
      $('cursor').removeAttribute('aria-valuetext');
      $('info').hidden = true;
      $('content').hidden = true;
      gate();
    }
    on(main, 'click', (event) => {
      const b = event.target.closest('button');
      if (!b || b.disabled || b.hasAttribute('data-pn-mode') || b.id === 'pn-summary') return;
      if (b === $('play')) return toggle();
      if (b === $('last')) {
        pause();
        pos = log.timeline.length - 1;
      }
      if (b.dataset.prMin) h = +b.dataset.prMin;
      if (b.dataset.prSignal) k = +b.dataset.prSignal;
      update();
    });
    on($('only'), 'change', () => {
      onlyPlans = $('only').checked;
      update();
    });
    on($('cursor'), 'input', () => {
      pause();
      pos = $('cursor').valueAsNumber;
      update();
    });
    on($('file'), 'change', () => {
      const file = $('file').files[0];
      $('file').value = '';
      if (file) load(file);
    });
    on($('open'), 'click', () => $('file').click());
    on($('practice'), 'click', () => {
      reset();
      load();
    });
    on($('use'), 'click', () => {
      if (local && !$('use').disabled) {
        pause();
        apply(log.timeline[pos].frame, h);
      }
    });
    const resize = new ResizeObserver(() => {
      if (log && !main.hidden && !signal.aborted) update();
    });
    resize.observe($('plot'));
    resize.observe($('progress'));
    return {
      show(active) {
        if (!active) {
          pause();
          return;
        }
        if (!log && !busy) load();
        else update();
      },
      clear() {
        reset();
        message();
      },
      records: plans.records,
      dispose() {
        pause();
        plans.reset();
        log = null;
        token++;
        resize.disconnect();
      },
    };
  }
  S.ReplayView = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
