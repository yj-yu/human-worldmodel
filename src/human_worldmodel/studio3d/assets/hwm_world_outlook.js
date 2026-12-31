/* Sensor forecasts in the workspace use only the visible body's past.
 * Moving the small cursor never advances the body or alters either plan.
 * The full lab receives just the horizon and disclosure policy. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    R = S.Rollout,
    L = S.WorldRollout;
  const modes = Object.freeze(['H', 'T', 'M', 'A']);
  const choices = Object.freeze([15, 30, 60, 120]);
  const subset = (k) => (modes.includes(k) ? k : 'H');
  const target = (v) =>
    Number.isInteger(v) && v >= R.step && v <= R.horizon * R.step && v % R.step === 0 ? v : 30;
  const clippedNames = { carb: ['탄수화물', 'carbs'], fat: ['지방', 'fat'], protein: ['단백질', 'protein'] };
  const channels = ['glucose', 'hr'];
  function predict(run, at, mode = 'H') {
    const r = L.compare(run, at, { mode: subset(mode) });
    const outside = L.outsideChannels(r.a, r.b);
    // An action can end before this forecast. Its history still enters both branches.
    const relevant = r.log.future.some((b) => b.meal || b.walk || b.run || b.cycle || b.strength || b.sleep);
    return {
      start: run.start,
      policy: r.policy,
      at,
      held: r.held,
      a: r.a,
      b: r.b,
      outside,
      ignored: r.log.ignored,
      historyOutside: r.outside,
      zeros: r.log.zeros,
      clipped: r.log.clipped,
      relevant,
      meal: r.log.future.some((b) => b.meal),
    };
  }
  function labels(t) {
    return [
      t('이후 계획 가림', 'Future hidden'),
      t('식사량 가림', 'Quantities hidden'),
      t('활동과 수면 가림', 'Motion and sleep hidden'),
      t('식사 가림', 'Food hidden'),
    ];
  }
  function markup(l) {
    const { t } = l;
    const cursor = t('예측 시점 · 5분 간격', 'Forecast horizon in five-minute steps');
    const open = t('두 예측을 큰 그래프로 보기', 'Open both forecasts');
    return `<section id="w-outlook" aria-label="${t('학습 모델의 센서 예측', 'Learned sensor forecast')}">
      <div class="wo-head">
        ${V.btn('look-lab', open, V.icon('ai', 16) + '<b>' + t('학습 예측', 'Forecast') + '</b>' + V.icon('more', 13), 'wo-link', 'aria-haspopup="dialog"')}
        <span id="wo-now"></span>${V.icon('right', 13)}<output id="wo-at" for="wo-offset"></output>
      </div>
      <div class="wo-lines">
        ${channels
          .map(
            (k, j) => `<div class="wo-channel" style="--ink:${V.palette[k]}">
          <span>${j ? t('맥박', 'Pulse') : t('혈당', 'Glucose')}<small>${V.unit(k)}</small></span>
          <strong id="wo-reading${j}"></strong>
          <span class="wo-other" id="wo-other${j}"></span>
        </div>`,
          )
          .join('')}
        <div class="wo-tracks">
          ${channels.map((_, i) => `<svg viewBox="0 0 144 40" preserveAspectRatio="none" aria-hidden="true" id="wo-line${i}"></svg>`).join('')}
          <input type="range" id="wo-offset" min="5" max="120" step="5" value="30" aria-label="${cursor}">
        </div>
      </div>
      <div class="wo-steps">${choices.map((m) => V.btn('look-' + m, '+' + m + t('분', ' min'), '+' + m, 'wo-step')).join('')}</div>
      <div class="wo-key"><span>${t('계획 반영', 'With plan')}</span><span id="wo-against"></span></div>
      <p id="wo-alert" hidden></p>
      <details id="wo-options">
        <summary><span id="wo-basis"></span>${V.icon('down', 13)}</summary>
        <label>${t('점선의 조건', 'Dotted line')}<select id="wo-mode">${modes.map((k, i) => `<option value="${k}">${labels(t)[i]}</option>`).join('')}</select></label>
        <p id="wo-notes"></p>
        <div class="wo-tools">
          ${V.btn('look-start', t('전신 시각을 시작점으로 옮기기', 'Move the body clock to the start'), V.icon('back', 14) + t('시작 시각', 'At start'))}
          ${V.btn('look-lab', open, t('2시간 예측', '2 h forecast') + V.icon('right', 14), '', 'aria-haspopup="dialog"')}
        </div>
      </details>
      ${V.btn('calibration-lab', t('AI 센서 보정', 'AI sensor calibration'), V.icon('ai', 15) + t('AI 보정', 'Calibrate') + '<span>' + t('개인 이력 · 오차', 'History · error') + '</span>' + V.icon('more', 13), 'wo-update wo-personal', 'aria-haspopup="dialog"')}
      ${V.btn('look-pair', t('식후 손끝 혈당과 센서 비교', 'Compare fingerstick and CGM after a meal'), V.icon('pulse', 15) + t('식후 비교', 'After a meal') + '<span>' + t('손끝 혈당 · 센서', 'Blood · CGM') + '</span>' + V.icon('more', 13), 'wo-update wo-pair', 'aria-haspopup="dialog"')}
      ${V.btn('timeline-lab', t('상태 갱신과 두 시간 예측 (Shift+P)', 'State updates and forecasts (Shift+P)'), V.icon('pulse', 15) + t('상태 갱신', 'State updates') + '<span>' + t('기록 이어가기', 'Continue a log') + '</span>' + V.icon('more', 13), 'wo-update', 'aria-haspopup="dialog" aria-keyshortcuts="Shift+P"')}
    </section>`;
  }
  function path(slot, r, j, i) {
    const a = r.a.map((row) => row[j]),
      b = r.b.map((row) => row[j]);
    const lo = Math.min(...a, ...b),
      hi = Math.max(...a, ...b);
    const range = Math.max(j ? 10 : 12, hi - lo);
    const x = (q) => (4 + (136 * q) / (a.length - 1)).toFixed(2);
    const y = (z) => (20 - (30 * (z - (hi + lo) / 2)) / range).toFixed(2);
    const d = (rows) => rows.map((z, q) => x(q) + ',' + y(z)).join(' ');
    const hue = V.palette[channels[j]];
    const point = x(i);
    slot.innerHTML = `<path d="M4 20H140" class="wo-mid"/>
       <polygon points="${d(a)} ${b
         .map((_, k) => b.length - 1 - k)
         .map((q) => x(q) + ',' + y(b[q]))
         .join(' ')}" fill="${hue}" opacity=".14"/>
       <polyline points="${d(b)}" class="wo-dash"/>
       <polyline points="${d(a)}" stroke="${hue}" />
       <path d="M${point} 0V40" class="wo-bar"/>
       <circle cx="${point}" cy="${y(b[i])}" r="2.55" fill="#182738" stroke="#a7becf"/>
       <circle cx="${point}" cy="${y(a[i])}" r="3" fill="${hue}" stroke="#162532"/>`;
  }
  function warning(r, l) {
    const { t } = l;
    const notes = [];
    if (r.outside.length || r.historyOutside) notes.push(t('관측 범위 밖', 'Outside data limits'));
    if (r.clipped.length) notes.push(t('식사량 제한', 'Food capped'));
    if (r.ignored.length) notes.push(t('입력 제외 · ', 'Excluded · ') + r.ignored.map(l.eventName).join(', '));
    return notes.join(' · ');
  }
  function notes(r, l) {
    const { t } = l;
    const text = [
      t(
        '전신에서 모의한 이전 2시간을 읽고 5분씩 계산합니다. 실선과 점선은 같은 과거에서 출발합니다.',
        'Both paths read the same two simulated hours and advance in five-minute steps.',
      ),
      t(
        '앞으로의 정보를 가려도 일정과 몸은 그대로입니다.',
        'Hiding future entries keeps the schedule and body unchanged.',
      ),
    ];
    if (!r.relevant)
      text.push(
        t(
          '앞으로 2시간 안에 모델이 읽는 행동이 없습니다. 계획이 비어 있다는 정보도 예측을 바꿀 수 있습니다.',
          'No supported action in the next two hours. An empty plan can still differ from an unknown one.',
        ),
      );
    if (r.zeros) text.push(t('누락한 지방과 단백질은 0 g입니다.', 'Missing fat or protein is set to 0 g.'));
    if (r.clipped.length)
      text.push(
        ...r.clipped.map(
          (c) =>
            l.at(r.start, r.at + c.offset) +
            ' ' +
            t(...clippedNames[c.key]) +
            ' ' +
            Number(c.grams.toFixed(1)) +
            ' → ' +
            c.limit +
            ' g.',
        ),
      );
    text.push(
      t(
        '식사는 시작 구간에 전량을 넣습니다. 운동 종류와 시간은 쓰고 속도와 경사, 환경은 제외합니다.',
        'The entire meal enters its start bin. The model uses activity type and duration and omits speed, slope and environment.',
      ),
    );
    text.push(
      t(
        '센서 예측은 장기 수치를 바꾸지 않습니다. 브르노 56명의 공개 자료로 학습한 연구용 GRU입니다.',
        'These forecasts do not alter organ values. Research GRU trained on public data from 56 people in Brno.',
      ),
    );
    return text.join(' ');
  }
  function create(host, st, actions) {
    let run = null,
      r = null,
      el = null,
      mode = 'H',
      lead = 30,
      shown = false;
    const { l } = st,
      { t } = l;
    if (actions.preferences) {
      mode = subset(actions.preferences.disclosure);
      lead = target(actions.preferences.lead);
      shown = !!actions.preferences.shown;
    }
    const $ = (k) => el.querySelector('#wo-' + k);
    const put = (k, v) => {
      $(k).textContent = v;
    };
    function seek(m) {
      if (!r || !el) return;
      lead = target(m);
      const i = lead / R.step - 1;
      const goal = l.at(run.start, r.at + lead);
      const next = goal + ' · +' + lead + t('분', ' min');
      const description = [next];
      put('at', next);
      $('offset').value = lead;
      for (const node of el.querySelectorAll('.wo-step'))
        node.setAttribute('aria-pressed', String(node.dataset.w === 'look-' + lead));
      channels.forEach((k, j) => {
        const a = V.value(k, r.a[i][j], 1),
          b = V.value(k, r.b[i][j], 1);
        put('reading' + j, a);
        put('other' + j, b);
        description.push(
          l.name(k) +
            ' ' +
            t('계획 반영 ', 'with plan ') +
            a +
            ', ' +
            $('against').textContent +
            ' ' +
            b +
            ' ' +
            V.unit(k),
        );
        path($('line' + j), r, j, i);
      });
      $('offset').setAttribute('aria-valuetext', description.join(' · '));
      el.dataset.end = String(lead);
    }
    function update() {
      const next = host.querySelector('#w-outlook');
      if (!next || host.hasAttribute('data-issued')) return;
      const mounted = next !== el;
      if (mounted) {
        el = next;
        const pane = $('options');
        pane.open = shown;
        pane.ontoggle = () => {
          if (pane.isConnected) shown = pane.open;
        };
        $('mode').value = mode;
      }
      const source = st.result.current;
      if (!r || source !== run || st.minute !== r.at || mode !== r.policy) {
        run = source;
        r = predict(run, st.minute, mode);
      } else if (!mounted) return;
      el.dataset.at = r.at;
      el.dataset.policy = r.policy;
      put('now', l.at(run.start, r.at));
      put('against', labels(t)[modes.indexOf(mode)]);
      const alert = warning(r, l);
      $('alert').hidden = !alert;
      put('alert', alert);
      const held = r.held ? t(' · 시작 전 ' + r.held + '분 기준값', ' · ' + r.held + ' min at baseline') : '';
      put('basis', t('모의 이력', 'Simulated history') + held);
      put('notes', notes(r, l));
      el.querySelector('[data-w="look-start"]').disabled = r.at === 0;
      seek(lead);
    }
    function input(el) {
      if (el.id === 'wo-offset') seek(el.valueAsNumber);
      if (el.id === 'wo-mode') {
        mode = subset(el.value);
        update();
      }
    }
    function command(k) {
      if (k === 'look-lab') actions.full({ lead, disclosure: mode });
      else if (k === 'look-pair') actions.pair(st.minute);
      else if (k === 'look-start') actions.setTime(0);
      else if (choices.some((m) => 'look-' + m === k)) seek(+k.slice(5));
    }
    return { update, command, input, preferences: () => ({ lead, disclosure: mode, shown }) };
  }
  S.WorldOutlook = Object.freeze({ create, markup, predict, subset, target });
})(globalThis.HWMStudio);
