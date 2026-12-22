/* Compare an intervention at the playhead. Draft changes stay private
 * until the original and modified schedules can be applied as a pair. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    V = S.WorldView,
    P = S.PortionView,
    C = S.ResponseView,
    L = S.ResponseLanguage,
    W = S.WorldSession;
  const { icon, metrics, unit, pairedValues } = V;
  const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
  const button = (data, text, cls = '') => `<button type="button" class="${cls}" ${data}>${text}</button>`;
  const quantity = (id, title, spec) =>
    `<label>${title}<span><input type="number" required id="wf-${id}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${spec.value}" aria-label="${title} (${spec.unit})"><small>${spec.unit}</small></span></label>`;
  function markup(l) {
    const { t, name } = l;
    const seek = t('바꿀 시점', 'Branch point');
    const modes = [
      ['add', t('추가', 'Add')],
      ['stop', t('중단', 'Stop')],
      ['replace', t('새 일정', 'Replan')],
      ['when', t('조건', 'When')],
    ];
    const options = metrics.map((k) => `<option value="${k}">${name(k)} · ${unit(k)}</option>`).join('');
    return `<div class="wf-layout">
     <div class="wf-edit">
       <div id="wf-basis" hidden></div>
       <div class="wf-row wf-label"><label for="wf-at">${icon('fork', 17)} <span id="wf-start">${seek}</span></label><button type="button" id="wf-here" class="w-text-button">${t('현재로', 'Playhead')}</button></div>
       <div class="wf-row wf-seek"><b id="wf-clock"></b><input type="range" id="wf-at" min="0" step="1"><label><input type="number" id="wf-minute" min="0" step="1" required aria-label="${t('경과 시간(분)', 'Elapsed minutes')}">${t('분', 'min')}</label></div>
       <div id="wf-now"></div>
       <div class="wf-tabs" role="group" aria-label="${t('기존 일정 처리', 'Schedule changes')}">${modes.map(([k, title]) => button(`data-mode="${k}"`, title)).join('')}</div>
       <div id="wf-rule"></div>
       ${C.controls(l)}
       <div id="wf-stops"></div>
       <div id="wf-taken"></div>
       <label class="wf-label" id="wf-action" for="wf-input">${t('이후에 할 일', 'What happens next')}</label>
       <textarea id="wf-input" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" spellcheck="false" autocomplete="off" rows="2" placeholder="${t('물 300mL 마시고 20분 뒤에 걷기 15분', 'Drink 300 mL of water. In 20 min walk for 15 min.')}"></textarea>
       <small id="wf-examples" hidden>${t('다음 조건은 세미콜론으로 잇습니다. 예 · 걷기 중단; 심박수가 70 미만이면 물 250mL', 'Separate another condition with a semicolon. Try “Stop walking; when pulse drops below 70 bpm, drink 250 mL of water”.')}</small>
       <label class="wf-weather"><input id="wf-outside" type="checkbox">${t('기온과 습도, 풍속 설정', 'Set temperature, humidity and wind')}</label>
       <div id="wf-climate" hidden>
         ${quantity('temp', t('기온', 'Air temp.'), D.events.heat)}
         ${quantity('rh', t('습도', 'Humidity'), D.climate.humidity)}
         ${quantity('air', t('풍속', 'Wind'), D.climate.air)}
         ${quantity('span', t('노출 시간', 'Exposure'), { min: 1, max: D.maxDuration('heat'), step: 1, value: 60, unit: t('분', 'min') })}
         <small id="wf-condition"></small>
       </div>
       <div id="wf-issue" role="alert" hidden></div>
       ${button('id="wf-check"', icon('play', 14) + t('미리 계산', 'Preview changes'), 'wf-check')}
       <div id="wf-events"></div>
     </div>
     <div class="wf-output" id="wf-output">
       <div id="wf-reactions" hidden aria-live="polite"></div>
       <div class="wf-row wf-label"><select id="wf-key" aria-label="${t('비교할 지표', 'Metric to compare')}">${options}</select><time id="wf-time"></time></div>
       <div class="wf-row wf-cards" id="wf-cards"></div>
       <div id="wf-plot"></div>
       <input id="wf-tick" aria-label="${t('이후 살펴볼 시간', 'Inspect a future minute')}" type="range" step="1">
       <div class="wf-row wf-skips" id="wf-skips"></div>
       <div class="wf-row wf-label wf-bottom"><b>${t('같은 시각의 신체 상태', 'Body at this time')}</b><span id="wf-count"></span></div>
       <div id="wf-pools"></div>
       <div id="wf-table"></div>
       <div id="wf-portions"></div>
       <div id="wf-note"></div>
       ${V.btn('future-model', t('같은 일정으로 혈당과 심박 예측', 'Forecast glucose and pulse for this pair'), icon('chart', 15) + t('학습 모델로 2시간 예측', 'Two-hour model forecast'), 'w-roll-open', 'disabled')}
     </div>
    </div>`;
  }

  // Include a slice of the shared past so the fork is visible. The two
  // paths always share the same axis, including when the difference is tiny.
  function graph(l, run, next, key, at, tick, decision) {
    const a = run.data[key],
      b = next?.data[key],
      end = run.n;
    const start = Math.max(0, at - Math.max(15, Math.round((end - at) * 0.16)));
    const period = Math.max(1, end - start);
    const all = [...a.slice(start), ...(b ? b.slice(start) : [])];
    const digits = D.metrics[key][1],
      min = Math.min(...all),
      max = Math.max(...all);
    const mid = (min + max) / 2,
      span = Math.max(1.24 * (max - min), Math.abs(mid) * 0.06, 4 * 10 ** -digits);
    const lo = Math.max(min < 0 ? -Infinity : 0, mid - span / 2);
    const x = (i) => +(52 + (375 * (i - start)) / period).toFixed(2);
    const y = (v) => +(137 - (117 * (v - lo)) / span).toFixed(2);
    const line = (row) => {
      let d = '';
      for (let i = start; i <= end; i++) d += (i === start ? 'M' : 'L') + x(i) + ' ' + y(row[i]);
      return d;
    };
    const stamp = (m) => l.at(run.start, m);
    const axis = [0, 0.5, 1]
      .map((p) => {
        const v = lo + p * span,
          i = start + Math.round(p * period),
          label = V.value(key, v, Math.abs(v) >= 100 ? 0 : Math.min(2, digits + (span < 10 ? 1 : 0)));
        return `<path d="M52 ${y(v)}h375" stroke="#2b4052"/><text x="44" y="${y(v) + 4}" text-anchor="end">${label}</text>
      <text x="${x(i)}" y="157" text-anchor="${p === 1 ? 'end' : p === 0 ? 'start' : 'middle'}">${stamp(i)}</text>`;
      })
      .join('');
    const fill = b || a;
    const { gate, hit } = decision || {};
    const mark =
      gate?.metric === key && gate.level >= lo && gate.level <= lo + span
        ? `<path d="M52 ${y(gate.level)}h375" stroke="#efb764" opacity=".85" stroke-dasharray="6 4"/>
        ${hit ? `<circle cx="${x(hit.minute)}" cy="${y(hit.value)}" r="6.4" fill="none" stroke="#ffc16c" stroke-width="2"/>` : ''}`
        : '';
    const legend = l.name(key) + ' · ' + unit(key) + ' · ' + l.t('변경 시각 ', 'Branch at ') + stamp(at);
    return `<svg viewBox="0 0 443 164" role="img" aria-label="${legend}">
      <defs><linearGradient id="wf-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${b ? '#68e6cb' : '#96beff'}" stop-opacity=".20"/><stop offset="1" stop-color="${b ? '#68e6cb' : '#96beff'}" stop-opacity="0"/></linearGradient></defs>
      <rect x="52" y="14" width="${x(at) - 52}" height="123" fill="#a3bad4" opacity=".055"/>
      ${axis}
      <path d="${line(fill)}L427 137H52Z" fill="url(#wf-fill)"/>
      <path d="${line(a)}" stroke="#a0c2ff" ${b ? 'stroke-dasharray="5 3"' : ''} fill="none" stroke-linejoin="round" stroke-width="2.3"/>
      ${b ? `<path d="${line(b)}" stroke="#68e6cb" fill="none" stroke-linejoin="round" stroke-width="2.3"/>` : ''}
      ${mark}
      <path d="M${x(at)} 12V137" stroke="#ffcd89" stroke-dasharray="3 3"/>
      <path d="M${x(at) - 4} 5h8l-4 5z" fill="#ffcd89"/>
      <path d="M${x(tick)} 15V137" stroke="#cadde9" opacity=".8"/>
      <circle cx="${x(tick)}" cy="${y(a[tick])}" r="4.5" fill="#a0c2ff" stroke="#0b1a29" stroke-width="1.5"/>
      ${b ? `<circle cx="${x(tick)}" cy="${y(b[tick])}" r="4.5" fill="#68e6cb" stroke="#0b1a29" stroke-width="1.5"/>` : ''}
    </svg>`;
  }

  function create(dialog, st, a, request) {
    const { l } = st,
      { t, name, eventName, eventLine } = l;
    const $ = (id) => dialog.querySelector('#wf-' + id);
    const source = request?.basis || st.result.current;
    const history = source.events.map((_, i) => request?.assumed?.[i] || st.assumed[i] || []);
    const gate = C.controlsFor(dialog, source, request?.gate, l);
    const inputHint = $('input').placeholder;
    const limit = source.n;
    const apply = dialog.querySelector('[data-w="future-apply"]');
    const forecast = dialog.querySelector('[data-w="future-model"]');
    const stamp = (m) => l.at(source.start, m);
    const abort = new AbortController();
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal: abort.signal });
    let version = 0,
      portion = null,
      response = null,
      preview = null,
      at = Math.min(request?.from ?? st.minute, limit),
      tick = at,
      mode = request?.gate ? 'when' : 'add',
      key = request?.gate?.metric ?? st.metric;
    const split = () => preview?.at ?? at;
    let stops = [],
      selected = false,
      busy = false;
    const lanes = () => source.events.filter((e) => W.interruptible(e) && W.ongoing(e, at));
    const pending = () => source.events.filter((e) => e.at >= at && e.kind !== 'sleep');
    const errors = {
      endOfDay: t(
        '24시간 계산의 마지막입니다. 분기 시각을 앞으로 옮기세요.',
        'End of the 24-hour window. Move the branch point earlier.',
      ),
      interruption: t(
        '중단할 활동을 먼저 써주세요. 예를 들면 “걷기를 멈추고 물 200mL”처럼 입력하세요.',
        'Name the activity first, e.g. “Stop walking and drink 200 mL of water”.',
      ),
      inactive: t(
        '진행 중인 항목을 고르세요. 음식과 음료는 섭취 시간이 지정되어야 합니다.',
        'Choose an ongoing event. Food and drinks need an explicit duration.',
      ),
      past: t(
        '선택한 시각 이후의 행동만 입력하세요. 전날 수면은 그대로 둡니다.',
        'Choose events at or after the branch point. Prior sleep stays fixed.',
      ),
      unchanged: t(
        '추가할 행동이나 환경을 입력하거나, 진행 중인 활동을 멈춰보세요.',
        'Enter a change or stop a current activity.',
      ),
      overlap: t(
        '시간이 겹칩니다. 중단할 활동을 선택하거나 새 일정으로 바꿔보세요.',
        'Events overlap. Stop the current one, replan or adjust timing.',
      ),
      history: t('이전 구간이 달라 비교할 수 없습니다.', 'Earlier values changed. Comparison blocked.'),
      navigation: t('바꿀 행동과 수치를 입력하세요.', 'Enter an action or exposure for this comparison.'),
      climate: t(
        '환경은 문장이나 숫자 중 한 곳에서 설정하세요.',
        'Set the climate in words or with the fields, once.',
      ),
      failure: t('입력과 시각을 확인하세요.', 'Check the actions and time.'),
    };
    function issue(text = '') {
      $('issue').hidden = !text;
      $('issue').textContent = text;
    }
    function editing(autoSelect = false) {
      const active = lanes();
      const climate = D.thermalAt(source, at);
      const { intake, voiding } = W.movements(source.events, at);
      const current = active.map((e) =>
        e.kind === 'wind' ? st.l.eventLine(e).split(' · ')[0] : eventName(e.kind),
      );
      if (intake && !active.some((e) => e.kind === intake.kind)) current.push(eventName(intake.kind));
      $('taken').innerHTML = P.progress(active, at, t);
      if (voiding) current.push(eventName('void'));
      const more = pending().filter((e) => e.at > at).length;
      $('clock').textContent = stamp(at);
      $('at').setAttribute('aria-valuetext', stamp(at));
      $('now').innerHTML =
        `<span>${climate.temperature} °C · ${climate.humidity}% RH · ${climate.wind ? t('냉각 ', 'Cooling ') : ''}${climate.air} m/s</span>
       <span>${current.length ? current.join(' · ') : t('휴식', 'Rest')}${more ? ' · ' + t('이후 ', 'later ') + more + t('건', '') : ''}</span>`;
      for (const el of dialog.querySelectorAll('[data-mode]'))
        el.setAttribute('aria-pressed', String(el.dataset.mode === mode));
      const explanation = {
        add: t('현재 일정에 행동이나 환경을 더합니다.', 'Keep the schedule and add new events.'),
        replace: t(
          '진행 중인 운동·기온·바람·스트레스와 이후 일정을 지웁니다. 시작한 섭취는 유지합니다.',
          'End activity, heat, wind and stress. Discard future events. Finish intake already in progress.',
        ),
        stop: t(
          '선택한 항목만 멈춥니다. 먹고 마신 양과 이후 일정은 유지합니다.',
          'Stop selected events. Keep what was consumed and all later plans.',
        ),
      };
      const conditional = mode === 'when';
      $('rule').textContent = conditional ? C.describe(t) : explanation[mode];
      $('monitor').hidden = $('examples').hidden = !conditional;
      $('outside').closest('label').hidden = conditional;
      $('start').textContent = conditional ? t('확인 시작', 'Watch from') : t('바꿀 시점', 'Branch point');
      $('action').textContent = conditional
        ? t('조건이 맞으면 할 일', 'Action on a match')
        : t('이후에 할 일', 'What happens next');
      $('input').placeholder = conditional
        ? t('소변 또는 걷기를 멈추고 물 250mL', 'Void, or stop walking and drink 250 mL of water')
        : inputHint;
      if (conditional) gate.info(at);
      const available = active.map(W.interruptible);
      stops = stops.filter((k) => available.includes(k));
      if (autoSelect && !stops.length && available.length === 1) stops = available;
      $('stops').hidden = mode !== 'stop';
      $('stops').innerHTML =
        active
          .map((e) => {
            const k = W.interruptible(e);
            return button(
              `data-lane="${k}" aria-pressed="${stops.includes(k)}"`,
              (stops.includes(k) ? '✓ ' : '') +
                eventName(e.kind) +
                ' · ' +
                stamp(e.at + e.duration) +
                t('까지', ' end'),
            );
          })
          .join('') || t('이 시점에 중단할 활동이 없습니다.', 'Nothing to stop at this minute.');
      $('climate').hidden = conditional || !$('outside').checked;
      $('condition').textContent = st.person.thermalSweat
        ? t('열수지로 발한량을 계산합니다.', 'Sweat follows the heat balance.')
        : t(
            '습도와 풍속은 증발 냉각에 반영됩니다. 발한은 기본식으로 계산합니다.',
            'Humidity and wind affect cooling. Sweat uses the standard formula.',
          );
    }
    function changeList(suggested, guesses) {
      const { changes, removed } = preview;
      const retained = (row) => preview.retained.find((e) => e.kind === row.kind && e.at === row.at);
      const row = (e, sign, i) => {
        const guessed = sign === '+' ? a.assumption(guesses[i], e.kind, l) : '';
        const shortened = sign === '−' && e.at < at;
        const when = shortened ? stamp(at) + t(' 종료', ' end') : stamp(e.at);
        const kept = shortened && retained(e);
        const info = kept?.offer
          ? t('섭취 완료 · ', 'Consumed · ') + eventLine(kept)
          : shortened
            ? eventLine({ ...e, duration: at - e.at }) + t(' 진행', ' elapsed')
            : eventLine(e);
        return `<div><b>${sign} ${eventName(e.kind)}</b><time>${when}</time><span>${info}${guessed ? ' · ' + guessed : ''}</span></div>`;
      };
      $('events').innerHTML =
        (suggested
          ? `<strong>${t('언어 모델의 제안입니다. 조건과 단위를 확인하세요.', 'Model suggestion. Check the events and units.')}</strong>`
          : '') +
        removed.map((e) => row(e, '−')).join('') +
        changes.map((e, i) => row(e, '+', i)).join('');
    }
    // Show a diverse set of changing quantities. Rank only within the
    // project's display scales, never as an estimate of clinical relevance.
    function related() {
      const order = ['hr', 'glucose', 'water', 'bladder', 'breaths', 'oxygen'];
      if (!preview) return order.filter((k) => k !== key).slice(0, 4);
      const score = (k) => {
        const { before, after } = preview;
        const gap = Math.abs(after.data[k][tick] - before.data[k][tick]);
        return (gap + 0.04 * Math.abs(preview.differences[k].max)) / V.scales[k];
      };
      const list = metrics.filter((k) => k !== key).sort((x, y) => score(y) - score(x));
      const chosen = [],
        layers = new Set([V.metricLayer[key]]);
      for (const k of list) {
        if (score(k) === 0 || layers.has(V.metricLayer[k])) continue;
        chosen.push(k);
        layers.add(V.metricLayer[k]);
      }
      return [...new Set([...chosen, ...list])].slice(0, 4);
    }
    function render() {
      const A = preview?.before || response?.basis || source,
        B = preview?.after;
      const fork = split();
      tick = clamp(tick, fork, A.n);
      const rowFor = (k) => pairedValues(k, A.data[k][tick], B?.data[k][tick] ?? A.data[k][tick]);
      const pair = rowFor(key);
      const card = (title, text) => `<div><span>${title}</span><b>${text}</b></div>`;
      $('pools').innerHTML = P.stores(portion, tick, t);
      for (const b of $('portions').querySelectorAll('[data-void-time]'))
        b.setAttribute('aria-pressed', String(+b.dataset.voidTime === tick));
      $('cards').innerHTML =
        card(t('A · 원래 일정', 'A · Original'), pair.before) +
        card(t('B · 바꾼 일정', 'B · Edited'), B ? pair.after : '—') +
        card('B − A', B ? pair.delta : '—');
      $('key').value = key;
      $('time').textContent = stamp(tick);
      const decisions = response?.records || [];
      const selectedRule =
        decisions.find((r) => r.gate.metric === key && r.hit?.minute === tick) ??
        decisions.find((r) => r.gate.metric === key);
      $('plot').innerHTML = graph(l, A, B, key, fork, tick, selectedRule);
      for (const b of $('reactions').querySelectorAll('[data-hit]'))
        b.setAttribute('aria-pressed', String(tick === +b.dataset.hit && b.dataset.channel === key));
      $('tick').min = fork;
      $('tick').max = A.n;
      $('tick').value = tick;
      $('tick').setAttribute('aria-valuetext', stamp(tick));
      const d = preview?.differences[key];
      for (const el of $('skips').querySelectorAll('button')) {
        const jump = el.dataset.jump;
        const max = jump === 'max';
        el.disabled = max ? d?.begin == null : fork + Number(jump) > A.n;
        el.setAttribute('aria-pressed', String(!el.disabled && tick === (max ? d?.when : fork + Number(jump))));
      }
      $('count').textContent = '+' + (tick - fork) + t('분', ' min');
      const previous = dialog.ownerDocument.activeElement?.dataset?.signal;
      $('table').innerHTML = related()
        .map((k) => {
          const v = rowFor(k);
          return button(
            `data-signal="${k}"`,
            `<i style="background:${V.palette[k]}"></i><span>${name(k)} <small>${unit(k)}</small></span><b>${v.before}</b><b>${B ? v.after : '—'}</b><em>${B ? v.delta : '—'}</em>`,
          );
        })
        .join('');
      if (previous) $('key').focus({ preventScroll: true });
      const match =
        fork > 0
          ? t(
              '이전 ' + fork + '분 · ' + metrics.length + '개 지표 일치',
              metrics.length + ' signals match for the first ' + fork + ' min',
            )
          : t('동일한 초기 설정', 'Same initial settings');
      $('status').textContent = B ? match : t('A 일정 유지 중', 'Original schedule unchanged');
      $('note').textContent = B
        ? (d.begin === null
            ? t('선택한 지표에는 변화가 없습니다.', 'This signal does not change.')
            : t('첫 차이 ', 'First change ') +
              stamp(d.begin) +
              ' · ' +
              t('최대 차이 ', 'Largest gap ') +
              stamp(d.when)) +
          ' · ' +
          t('모의 추정', 'Simulated')
        : response
          ? t(
              '조건에 따른 변경이 없습니다. 값과 확인 구간을 바꿔 보세요.',
              'No reaction. Try a different level or observation window.',
            )
          : t(
              '현재 일정을 기준으로 봅니다. 미리 계산하면 두 곡선을 비교할 수 있습니다.',
              'Showing the existing schedule. Preview changes to compare two paths.',
            );
    }

    function invalidate() {
      const hadResult = !!preview || !!response || busy;
      version++;
      busy = false;
      preview = portion = response = null;
      $('reactions').hidden = true;
      $('reactions').replaceChildren();
      if (mode === 'when') $('taken').replaceChildren();
      $('portions').replaceChildren();
      forecast.hidden = false;
      apply.disabled = forecast.disabled = true;
      $('check').disabled = false;
      $('check').removeAttribute('aria-busy');
      issue();
      $('events').replaceChildren();
      if (hadResult) render();
    }
    function changeAt(value) {
      invalidate();
      if (!Number.isInteger(value) || value < 0 || value > limit) return;
      at = value;
      tick = at;
      if (at === 1440) issue(errors.endOfDay);
      $('at').value = $('minute').value = at;
      editing(true);
      render();
    }
    function climateEvent() {
      if (!$('outside').checked) return null;
      for (const input of $('climate').querySelectorAll('input')) {
        if (!input.reportValidity()) throw new RangeError('failure');
      }
      return D.makeEvent('heat', at, {
        amount: $('temp').valueAsNumber,
        humidity: $('rh').valueAsNumber,
        air: $('air').valueAsNumber,
        duration: $('span').valueAsNumber,
      });
    }
    // A conditional plan is resolved on a private branch. We intentionally
    // never give the sensor forecaster the realized reaction times.
    function conditional() {
      const spec = gate.read();
      const rules = L.rules(spec, $('input').value, source);
      const output = S.WorldResponse.run(source, rules, { from: at, until: gate.until(), history });
      const trial = output.trial;
      const { lines, progress } = C.actions(output, l, stamp, a.assumption);
      $('events').innerHTML = lines;
      $('taken').innerHTML = progress;
      $('reactions').innerHTML = C.observations(output, l, stamp);
      $('reactions').hidden = false;
      response = output;
      forecast.hidden = forecast.disabled = true;
      if (!selected) key = spec.metric;
      if (trial) {
        portion = trial.removed.length ? P.paths(trial, false) : null;
        preview = trial;
        $('portions').innerHTML = P.samples(trial, t, stamp);
        const voidAt = trial.changes.find((e) => e.kind === 'void' && e.at > trial.at)?.at;
        const diff = trial.differences[key];
        tick = voidAt ?? (diff.begin !== null && diff.begin > trial.at ? diff.when : trial.at);
      } else tick = at;
      render();
      apply.disabled = !trial;
      if (dialog.clientWidth < 700) $('reactions').scrollIntoView({ block: 'nearest' });
    }
    async function calculate() {
      if (busy) return;
      invalidate();
      if (!$('minute').reportValidity()) return;
      const token = version;
      busy = true;
      $('check').disabled = true;
      $('check').setAttribute('aria-busy', 'true');
      try {
        if (at === 1440) throw new RangeError('endOfDay');
        const input = $('input').value;
        if (mode !== 'when' && L.matches(input)) {
          if ($('outside').checked) throw RangeError('climate');
          const next = L.read(input);
          if (next.base) throw RangeError('ruleBase');
          mode = 'when';
          gate.fill(next.gate);
          $('input').value = next.text;
          editing();
        }
        if (mode === 'when') return conditional();
        const weather = climateEvent();
        const { text, channel: requested } = W.instructions($('input').value, source.events, at);
        if (requested) {
          mode = 'stop';
          stops = [requested];
          editing();
          $('input').value = text;
        }
        const analyze = text.length > 0;
        const plan = analyze
          ? await a.pack.analyze(text, { start: source.start, after: at, height: st.person.height })
          : { ok: true, events: [], assumptions: [], start: source.start };
        if (token !== version) return;
        if (!plan.ok) throw new RangeError(plan.error);
        if (analyze && (!plan.events.length || plan.keep)) throw new RangeError('navigation');
        if (plan.start !== source.start) throw new RangeError('past');
        if (weather) {
          if (plan.events.some((e) => e.kind === 'heat')) throw new RangeError('climate');
          plan.events.push(weather);
          plan.assumptions.push([]);
        }
        const trial = W.intervene(source, at, {
          mode,
          stop: stops,
          events: plan.events,
          assumptions: plan.assumptions,
          history,
        });
        if (!selected) {
          const fallback = weather ? 'ceiling' : st.metric;
          const focus = metrics.includes(plan.focus) ? plan.focus : fallback;
          const impact = (k) => Math.abs(trial.differences[k].max) / V.scales[k];
          key =
            trial.differences[focus].begin !== null || trial.first === null
              ? focus
              : metrics.reduce((p, k) => (impact(k) > impact(p) ? k : p), focus);
        }
        portion = P.paths(trial);
        preview = trial;
        $('portions').innerHTML = P.samples(trial, t, stamp) + P.sensors(portion, t, stamp);
        const d = trial.differences[key];
        tick = d.begin === null ? (trial.first ?? at) : d.when;
        changeList(plan.suggested, plan.assumptions);
        render();
        apply.disabled = false;
        // A meal-at-onset GRU would encode different past actions here.
        // Use the two prefix-preserving sensor forecasts in this panel.
        forecast.hidden = forecast.disabled = !!portion.sensor;
        if (dialog.clientWidth < 700) $('output').scrollIntoView({ block: 'nearest' });
      } catch (e) {
        if (token !== version) return;
        preview = response = portion = null;
        $('reactions').hidden = true;
        apply.disabled = forecast.disabled = true;
        const code = e instanceof RangeError ? e.message : 'failure';
        issue(Object.hasOwn(errors, code) ? errors[code] : a.errorText(code, l));
        $('issue').scrollIntoView({ block: 'nearest' });
      } finally {
        if (version === token) {
          busy = false;
          $('check').disabled = false;
          $('check').removeAttribute('aria-busy');
        }
      }
    }
    function setKey(k) {
      key = k;
      selected = true;
      render();
    }
    function plotTick(e) {
      const svg = $('plot').querySelector('svg');
      if (!svg || !e.isPrimary || e.button > 0) return;
      const { left, width } = svg.getBoundingClientRect();
      const end = preview?.after.n ?? response?.basis?.n ?? source.n;
      const start = Math.max(0, split() - Math.max(15, Math.round((end - split()) * 0.16)));
      tick = Math.round(start + ((((e.clientX - left) * 443) / width - 52) / 375) * (end - start));
      render();
    }
    $('at').max = $('minute').max = limit;
    $('skips').innerHTML =
      [0, 5, 30, 60, 120].map((n) => button(`data-jump="${n}"`, n ? '+' + n : t('시점', 'Start'))).join('') +
      button('data-jump="max"', t('최대 차이', 'Max gap'));
    on(dialog, 'click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const { mode: choice, lane, jump, signal } = btn.dataset;
      if (btn.dataset.hit) {
        tick = +btn.dataset.hit;
        setKey(btn.dataset.channel);
      } else if (choice) {
        if (choice === 'when' && $('outside').checked) {
          issue(errors.climate);
          return;
        }
        mode = choice;
        invalidate();
        editing(true);
      } else if (lane) {
        stops = stops.includes(lane) ? stops.filter((k) => k !== lane) : [...stops, lane];
        invalidate();
        editing();
        $('stops')
          .querySelector('[data-lane="' + lane + '"]')
          ?.focus({ preventScroll: true });
      } else if (btn === $('check')) calculate();
      else if (btn === $('here')) changeAt(request?.basis ? request.from : Math.min(st.minute, limit));
      else if (jump) {
        tick = jump === 'max' ? preview.differences[key].when : split() + Number(jump);
        render();
      } else if (btn.dataset.voidTime) {
        tick = Number(btn.dataset.voidTime);
        setKey('voided');
      } else if (signal) setKey(signal);
    });
    on(dialog, 'input', (e) => {
      const el = e.target;
      if (el === $('at') || el === $('minute')) changeAt(el.valueAsNumber);
      else if (el === $('tick')) {
        tick = el.valueAsNumber;
        render();
      } else if (el === $('key')) setKey(el.value);
      else if (el.closest('.wf-edit')) {
        invalidate();
        if (el === $('outside')) editing();
        if (el === $('channel')) {
          gate.metric();
          selected = false;
          key = el.value;
          render();
        }
        if (mode === 'when') gate.info(at);
      }
    });
    on($('plot'), 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      $('plot').setPointerCapture(e.pointerId);
      plotTick(e);
    });
    on($('plot'), 'pointermove', (e) => {
      if ($('plot').hasPointerCapture(e.pointerId)) plotTick(e);
    });
    on(dialog, 'keydown', (e) => {
      if (
        e.key === 'Enter' &&
        !e.isComposing &&
        !e.shiftKey &&
        e.target.matches('.wf-edit :is(textarea,input[type="number"])')
      ) {
        e.preventDefault();
        if (!e.repeat) calculate();
      }
    });
    if (request?.basis) {
      $('here').textContent = t('처음으로', 'Reset start');
      $('basis').hidden = false;
      $('basis').innerHTML = C.setup(source, l, stamp, history, a.assumption);
    }
    $('input').value = request?.text || '';
    changeAt(at);
    if (request?.text) calculate();
    return {
      result: () =>
        preview && !busy
          ? {
              preview,
              key,
              tick: request?.animate ? 0 : tick,
              source: request?.source,
              sequence: !!request?.animate,
              conditional: !!response,
              basis: !!request?.basis,
            }
          : null,
      dispose() {
        version++;
        abort.abort();
        preview = null;
      },
    };
  }
  S.Future = Object.freeze({ markup, create });
})(globalThis);
