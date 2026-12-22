/* A two-hour forecast from the shared past. Closing disposes local inputs.
 * Only the explicit whole-body button exports a schedule to the world. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    W = S.WorldSession,
    L = S.WorldRollout,
    C = S.RolloutChart,
    D = S.Dynamics;
  const { icon, btn } = V;
  const title = (t, k) =>
    ({
      F: t('새 일정', 'Edited plan'),
      H: t('일정 숨김', 'Plans hidden'),
      T: t('영양량 숨김', 'No nutrients'),
      A: t('운동과 수면만', 'Motion and sleep'),
      M: t('식사만', 'Meals only'),
    })[k];
  const times = [30, 60, 120];
  const pairName = (k, t) => (k === 'a' ? t('현재 일정', 'Current plan') : title(t, k));
  const number = (id, label, unit, min, max, step, value) =>
    `<label>${label}<span><input id="pp-${id}" type="number" required min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label} (${unit})"><small>${unit}</small></span></label>`;
  const pills = (t, attr) =>
    times.map((m) => `<button type="button" data-pp-${attr}="${m}">${m}${t('분', ' min')}</button>`).join('');
  const action = (id, what, label, extra = '') =>
    `<button id="pp-${id}" type="button" ${extra}>${icon(what, 15)}${label}</button>`;
  const save = (k, label) => btn('roll-' + k, label, icon('cloud', 15) + label);
  const panel = (key, text) =>
    `<button type="button" data-pp-view="${key}" aria-controls="pp-${key}" aria-pressed="${key === 'edit'}">${text}</button>`;
  function markup(l) {
    const { t, eventName } = l;
    const unit = t('분', 'min');
    const apply = t('두 전신으로 비교', 'Compare bodies');
    return `<div id="pp-lab">
    <div id="pp-forecast">
      <div class="pp-top pp-row">
       <div class="pp-stamp"><span id="pp-origin"></span> ${icon('right', 17)} <b id="pp-clock"></b> <span id="pp-end"></span></div>
       <div class="pp-pills">${pills(t, 'at')}</div>
      </div>
      <div class="pp-legend"><button type="button" id="pp-history"></button><span>A · ${pairName('a', t)}</span><span id="pp-compare"></span></div>
      ${[0, 1]
        .map(
          (i) => `<div class="pp-graph">
        <div class="pp-row pp-readout" id="pp-value-${i}"></div>
        <div class="pp-plot" id="pp-plot-${i}"></div>
      </div>`,
        )
        .join('')}
      <div id="pp-schedule">
       <div class="pp-row"><strong>${t('모델이 받는 일정', 'Schedule inputs')}</strong><small><i>◆</i> ${t('식사', 'Meal')}　<i>━</i> ${t('운동', 'Activity')}　<i>━</i> ${t('수면', 'Sleep')}</small></div>
       <div id="pp-ribbons" class="pp-plot"></div>
      </div>
      <div class="pp-slider">
        <label for="pp-minute">${t('예측 시점', 'Horizon')}</label>
        <input type="range" id="pp-minute" min="5" max="120" value="60" step="5">
        <output id="pp-now" for="pp-minute"></output>
      </div>
      <div id="pp-warning" hidden></div>
      <div id="pp-note"></div>
    </div>
    ${S.DoseLab.stage(l)}
    ${S.CompositionLab.stage(l)}
    ${S.StreamLab.stage(l)}
    ${S.RolloutAudit.markup(t)}
    ${S.ReplayView.markup(t)}
    <aside class="pp-aside">
      <div class="pp-tabs" role="group" aria-label="${t('예측 도구', 'Forecast tools')}">
        ${panel('edit', t('일정 비교', 'Compare'))}${panel('joint', t('조합', 'Combine'))}${panel('dose', t('식사량', 'Portion'))}${panel('memory', t('기억', 'Memory'))}${panel('file', t('과거 기록', 'History'))}${panel('train', t('학습', 'Learn'))}${panel('gap', t('활동 오차', 'Activity'))}${panel('study', t('연구 결과', 'Study'))}
      </div>
      <div class="pp-scroll">
        <section id="pp-edit">
          <div class="pp-box">
            <div class="pp-row"><b class="pp-a">A · ${pairName('a', t)}</b><time id="pp-head"></time></div>
            <div id="pp-plan"></div>
          </div>
          <div class="pp-box">
            <div class="pp-row"><label class="pp-b" for="pp-policy">B · ${t('비교 조건', 'Compare with')}</label>
              <select id="pp-policy">${['H', 'T', 'M', 'A', 'F'].map((k) => `<option value="${k}" ${k === 'F' ? 'disabled' : ''}>${title(t, k)}</option>`).join('')}</select>
            </div>
            <div id="pp-desc"></div>
            <div id="pp-changes"></div>
            <div id="pp-body"></div>
            <div id="pp-samples" hidden></div>
          </div>
          <div class="pp-build">
            <div class="pp-row"><label for="pp-input">${t('일정 바꿔보기', 'Edit the future')}</label>
              <select id="pp-mode" aria-label="${t('적용 방법', 'Apply as')}"><option value="replace">${t('이후 일정 교체', 'Replace future')}</option><option value="add">${t('현재 일정에 추가', 'Add to plan')}</option></select>
            </div>
            <textarea rows="2" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" id="pp-input" spellcheck="false" autocomplete="off" placeholder="${t('탄수화물 45g 먹고 30분 뒤 20분 걷기', '45 g of carbs, 30 min later walk for 20 min')}"></textarea>
            <small id="pp-mode-hint"></small>
            <div class="pp-row pp-commands">
             ${action('empty', 'remove', t('이후 비우기', 'Clear future'))}
             ${action('preview', 'fork', t('예측 비교', 'Forecast'), 'class="w-primary"')}
            </div>
            <div id="pp-issue" role="alert" hidden></div>
            <details id="pp-numbers">
              <summary>${t('수치로 행동 입력', 'Add a numeric action')}</summary>
              <div class="pp-fields">
                <label>${t('행동', 'Action')}<select id="pp-kind">${['meal', 'walk', 'run', 'cycle', 'ergometer', 'lift'].map((k) => `<option value="${k}">${eventName(k)}</option>`).join('')}</select></label>
                ${number('delay', t('몇 분 뒤', 'Starts in'), unit, 0, 119, 1, 0)}
              </div>
              <div class="pp-fields" id="pp-fields"></div>
              <label id="pp-combine"><input type="checkbox" id="pp-stack">${t('B 일정에 이어서 추가', 'Add to the edited B plan')}</label>
              ${action('numeric', 'add', t('이 수치로 예측', 'Forecast with values'))}
            </details>
          </div>
          <details class="pp-spec">
           <summary>${t('모델에 들어간 값과 한계', 'Inputs and limits')}</summary>
           <div id="pp-limits"></div>
          </details>
        </section>
        <section id="pp-file" hidden>
          <h3>${t('직전 2시간의 이력', 'Previous two hours')}</h3>
          <div id="pp-source" class="pp-box"></div>
          <div id="pp-past"></div>
          <h3>${t('CSV에서 다시 계산', 'Use a CSV history')}</h3>
          <p>${t('권한이 있는 비식별 기록만 선택하세요. 파일은 이 창에서만 처리하며 닫으면 기록이 사라집니다. 예측을 저장하면 민감한 정보가 포함될 수 있습니다.', 'Use only authorized, de-identified data. The history stays in this panel and clears on close. Saved predictions can contain sensitive information.')}</p>
          <div class="pp-files">
            ${save('template', t('빈 양식', 'Blank CSV'))}
            ${action('open', 'import', t('CSV 선택', 'Open CSV'))}
            ${action('reset', 'reset', t('모의 기록', 'Simulated'))}
            <input id="pp-upload" type="file" accept=".csv,text/csv" hidden>
          </div>
          <div role="status" id="pp-message"></div>
          <p>${t('−120부터 −5까지 5분 간격으로 시작하는 24개 구간의 중앙값을 적습니다. 비어 있는 칸은 결측입니다. 각 열에 18개 이상, 마지막 줄은 두 값 모두 필요합니다.', 'Enter medians for 24 five-minute bins starting at −120 through −5. Leave missing cells empty. Include at least 18 values per channel and both in the final row.')}</p>
          <small>${t('혈당', 'Glucose')} 40–400 mg/dL · ${t('심박', 'Pulse')} 35–220 bpm · UTF-8 ≤ 8 KiB</small>
          <p id="pp-old-context">${t('시간과 과거 식사·활동은 현재 세계의 일정을 따릅니다. 기록과 시각이 맞는지 확인하세요. 다른 화면의 측정값은 자동으로 합치지 않습니다.', 'Time, past meals and activity still follow the world schedule. Check alignment. Readings in other panels stay separate.')}</p>
        </section>
        ${S.DoseLab.controls(l)}
        ${S.CompositionLab.controls(l)}
        ${S.StreamLab.controls(l)}
        <section id="pp-train" hidden></section>
        <section id="pp-gap" hidden></section>
        <section id="pp-study" hidden>
          <div class="pp-row"><h3>${t('예측 오차', 'Holdout error')}</h3><div class="pp-pills">${pills(t, 'study')}</div></div>
          <div id="pp-evidence"></div>
        </section>
      </div>
      <div class="pp-bottom">
        <label id="pp-trace-option" class="wi-option" hidden><input type="checkbox" id="pp-trace">${t('두 몸과 예측선 함께 재생', 'Play both bodies with forecasts')}</label>
        <div class="pp-row">${save('export', t('예측 CSV', 'Forecast CSV'))}${btn('roll-apply', apply, icon('pair', 16) + apply, 'w-primary', 'disabled')}</div>
        <small id="pp-policy-note"></small>
      </div>
    </aside>
  </div>`;
  }

  function evidence(t, minute) {
    const { model, research } = S.RolloutData;
    const { brno, duke, watch, coverage } = research;
    const j = research.minutes.indexOf(minute),
      c = coverage[minute],
      w = watch[minute];
    const pct = (x) => (x * 100).toFixed(1) + '%';
    const n = (x) => x.toLocaleString('en-US');
    const row = (name, values) =>
      `<tr><th scope="row">${name}</th>${values.map((v) => `<td>${v}</td>`).join('')}</tr>`;
    const table = (heads, body) =>
      `<table><thead><tr>${heads.map((v) => `<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
    const head = t(['방법', 'mg/dL', 'bpm'], ['Method', 'mg/dL', 'bpm']);
    const errors = (d, names) =>
      table(
        head,
        names
          .map(([k, name]) =>
            row(
              name,
              d.methods[k][j].map((x) => x.toFixed(2)),
            ),
          )
          .join(''),
      );
    const blind = t('일정 숨김', 'No schedule'),
      known = t('일정 공개', 'Schedule'),
      meals = t('식사만', 'Meals'),
      hold = t('직전 값 유지', 'Last reading');
    const people = (d) => `${n(d.people)}${t('명', ' people')} · ${n(d.windows)}${t('개 시점', ' origins')}`;
    const coverageLabel = ([, count, before, after]) => [n(count), pct(before[0]), pct(after[0])];
    return `<p>BUT CGM · ${people(brno)}<br>${t('사람별로 훈련과 평가를 분리했습니다. 각 사람의 평균 절대 오차에 같은 가중치를 줬습니다.', 'Training and evaluation used separate people. Mean absolute errors give each person equal weight.')}</p>
   ${errors(brno, [
     ['hold', hold],
     ['ridge_H', 'Ridge · ' + blind],
     ['ridge_F', 'Ridge · ' + known],
     ['H', 'GRU · ' + blind],
     ['T', 'GRU · ' + title(t, 'T')],
     ['M', 'GRU · ' + meals],
     ['A', 'GRU · ' + title(t, 'A')],
     ['F', 'GRU · ' + known],
   ])}
   <small>${t('공개한 미래 일정은 실제 발생한 기록입니다. 가상 개입의 인과 효과와 개인별 정확성은 확인되지 않았습니다.', 'Revealed logs are what actually happened. Causal effects and individual accuracy are unverified.')}</small>
   <h3>${t('심박 90% 예측 구간', '90% pulse intervals')}</h3>
   ${table(
     t(['상태', '시점 수', '공통', '상태별'], ['Context', 'Origins', 'Pooled', 'By state']),
     [
       ['all', t('전체', 'Overall')],
       ['active', t('운동 중', 'Active')],
       ['recovery', t('운동 후', 'After')],
       ['asleep', t('수면', 'Sleep')],
     ]
       .map(([k, v]) => row(v, coverageLabel(c[k])))
       .join(''),
   )}
   <p>${t('운동 중에 관측한 심박이 구간에 들어온 비율입니다. 상태별로 보정하면 구간의 평균 전체 폭도 커집니다.', 'Coverage is the share of readings inside the interval. Conditioning on activity also increases mean total width during exercise.')}</p>
   <b>${c.active[2][1].toFixed(1)} → ${c.active[3][1].toFixed(1)} bpm</b>
   <p>${t('이 보정 실험은 탐색적입니다. 위 수치는 개인의 오차 범위가 아닙니다.', 'This calibration analysis is exploratory. These values cannot bound your own error.')}</p>
   <h3>BIG IDEAs · ${people(duke)}</h3>
   ${errors(duke, [
     ['hold', hold],
     ['H', 'GRU · ' + blind],
     ['F', 'GRU · ' + meals],
   ])}
   <small>${t('운동과 수면 기록을 가리고, 재학습 없이 다른 센서에 적용했습니다.', 'Fixed weights on different sensors. Activity and sleep were masked.')}</small>
   <h3>HUPA-UCM · ${w.people}${t('명', ' people')}</h3>
   <div class="pp-bars">${[
     ['all', t('전체', 'Overall'), w.origins],
     ['high', t('걸음 많음', 'High steps'), w.high_origins],
   ]
     .map(
       ([k, v, count]) =>
         `<div class="pp-row"><span>${v} · ${n(count)}</span><b>${pct(w[k])}</b></div><div><i style="width:${pct(w[k])}"></i></div>`,
     )
     .join('')}</div>
   <p>${t('손목 심박 기록과 시각만 넣고, 다른 참여자로 보정한 90% 구간의 포함률입니다. 걸음이 많은 시점은 마지막 5분에 300보 이상입니다.', 'Coverage of 90% intervals with watch pulse and clock only, calibrated on other participants. High activity means at least 300 steps in the target five minutes.')}</p>
   <h3>${t('이 브라우저에서 실행 중', 'Running in this browser')}</h3>
   <p>${t('56명 전체로 학습한 두 GRU의 평균입니다. 위 교차 검증은 각 평가자를 제외하고 다시 학습했습니다.', 'Mean of two GRUs fit on all 56 people. The cross-validation above refit models without each test group.')}</p>
   <p>${model.channels.length} × ${model.hidden} · ${model.net.length} GRU · 5 ${t('분', 'min')}<br><code>${model.source_fit_sha256.slice(0, 16)}…</code></p>
   ${save('weight', t('모델 가중치 JSON', 'Weights JSON'))}
   <p class="pp-credit">${model.credit} ${research.credits.slice(1).join('. ')}</p>`;
  }

  function create(dialog, st, a, request) {
    const { t, eventName, eventLine } = st.l;
    const $ = (id) => dialog.querySelector('#pp-' + id);
    const el = $('lab');
    const button = (id) => el.querySelector('[data-w="roll-' + id + '"]');
    const abort = new AbortController();
    const on = (target, what, fn) => target.addEventListener(what, fn, { signal: abort.signal });
    const text = (id, value) => {
      $(id).textContent = value;
    };
    const stamp = (m) => st.l.at(st.start, m);
    const source = request.preview?.before ?? st.result.current;
    const at = request.preview?.at ?? st.minute;
    const history = source.events.map((_, i) => st.assumed[i] || []);
    let trial = request.preview ?? null;
    let policy = trial ? 'F' : S.WorldOutlook.subset(request.disclosure),
      minute = trial
        ? Math.max(5, Math.min(120, Math.round((request.tick - at) / 5) * 5))
        : S.WorldOutlook.target(request.lead ?? 60);
    let learned = null;
    let rows = null,
      result = null,
      suggested = false,
      dirty = false,
      busy = false,
      version = 0,
      reading = false,
      fileVersion = 0;
    const selected = () => trial && policy === 'F';
    $('trace').checked = !!request.issued;
    on($('trace'), 'change', enabled);
    const period = t('분', ' min');
    const viewName = (k) =>
      ({
        F: t('입력한 일정으로 두 번째 경로를 계산합니다.', 'B follows the edited schedule.'),
        H: t(
          'B에서는 미래 기록을 모두 가립니다. 휴식을 지정한 경우와 다릅니다.',
          'B has no information about future actions. It does not assume rest.',
        ),
        M: t('B에는 미래 식사 기록만 제공합니다.', 'Only meal logs are visible to B.'),
        A: t('B에는 미래 운동과 수면 기록만 제공합니다.', 'Only activity and sleep are visible to B.'),
        T: t(
          'B는 식사 시점과 활동은 알지만 영양소의 양은 모릅니다.',
          'B sees meal times and movement without nutrient amounts.',
        ),
      })[k];
    const warnings = {
      past: t('지금부터의 일정만 바꿀 수 있습니다.', 'Only future actions can change.'),
      overlap: t(
        '운동 시간이 겹칩니다. 시작 시간을 바꾸거나 이후 일정을 교체하세요.',
        'Overlapping events. Adjust time or replace the future.',
      ),
      inactive: t('지금 진행 중인 행동을 지정하세요.', 'Choose an action in progress.'),
      interruption: t('중단할 행동을 문장 처음에 넣어주세요.', 'Name the action to stop first.'),
      unchanged: t('변경된 일정이 없습니다.', 'The plan is unchanged.'),
      navigation: t('시간, 식사 또는 운동을 문장에 입력하세요.', 'Enter a timed action, meal or activity.'),
      time: t('24시간 안에 끝나는 행동을 입력하세요.', 'Keep actions inside the simulated day.'),
      invalid: t('종류, 양과 시간을 확인하세요.', 'Check the event, quantities and timing.'),
    };
    function notice(message = '') {
      $('issue').hidden = !message;
      text('issue', message);
    }
    function view(k) {
      for (const item of el.querySelectorAll('[data-pp-view]')) {
        const live = item.dataset.ppView === k;
        item.setAttribute('aria-pressed', String(live));
        $(item.dataset.ppView).hidden = !live;
      }
      const checking = ['gap', 'train', 'joint', 'memory', 'dose'].includes(k);
      const changed =
        dose.active() !== (k === 'dose') ||
        memory.active() !== (k === 'memory') ||
        composition.active() !== (k === 'joint') ||
        $('forecast').hidden !== checking ||
        $('replay').hidden !== (k !== 'train');
      $('forecast').hidden = checking;
      el.classList.toggle('pp-checking', checking);
      $('audit').hidden = k !== 'gap';
      $('replay').hidden = k !== 'train';
      replay.show(k === 'train');
      dose.show(k === 'dose');
      composition.show(k === 'joint', minute);
      memory.show(k === 'memory', minute);
      el.querySelector('.pp-bottom').hidden = checking;
      el.querySelector('.pp-scroll').scrollTop = 0;
      if (changed) {
        $('audit').scrollTop = 0;
        el.querySelector('#ds-desk').scrollTop = 0;
        el.querySelector('#cx-desk').scrollTop = 0;
        el.querySelector('#mx-desk').scrollTop = 0;
        $('replay').scrollTop = 0;
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
        if (!checking) timeline();
      }
    }
    function research(m) {
      $('evidence').innerHTML = evidence(t, m);
      for (const b of el.querySelectorAll('[data-pp-study]'))
        b.setAttribute('aria-pressed', String(+b.dataset.ppStudy === m));
    }
    function enabled() {
      const ready = !dirty && !busy && !reading;
      for (const b of $('samples').querySelectorAll('button')) b.disabled = !ready || !selected();
      button('export').disabled = !ready;
      el.querySelector('[data-pp-view="dose"]').disabled = !ready;
      el.querySelector('[data-pp-view="joint"]').disabled = !ready;
      el.querySelector('[data-pp-view="memory"]').disabled = !ready;
      button('apply').disabled = !selected() || !ready;
      $('trace-option').hidden = !selected() || at + 5 > 1440;
      $('trace').disabled = button('apply').disabled || at + 5 > 1440;
      $('preview').disabled = busy || reading;
      $('empty').disabled =
        busy ||
        reading ||
        !source.events.some((e) => e.kind !== 'sleep' && (e.at >= at || (W.lane(e) && W.ongoing(e, at))));
      $('numeric').disabled = busy || reading;
      $('policy').disabled = busy || reading;
      $('open').disabled = reading || busy;
      $('reset').disabled = !rows || reading || busy;
      el.setAttribute('aria-busy', String(busy || reading));
      text(
        'policy-note',
        reading
          ? t('기록을 확인하고 있습니다.', 'Checking history.')
          : dirty || busy
            ? t(
                '입력 중입니다. 화면에는 이전 계산이 남아 있습니다.',
                'Pending edits. The charts still show the last calculation.',
              )
            : selected() && !$('trace').disabled && $('trace').checked
              ? t(
                  '예측값만 화면에 남깁니다. CSV 원본은 옮기지 않습니다.',
                  'Only the predictions stay on screen. No CSV readings are retained.',
                )
              : selected()
                ? t(
                    '일정만 전신 모형에 적용합니다. 예측값과 CSV는 옮기지 않습니다.',
                    'Only the schedules go to the bodies. Predictions and CSV stay here.',
                  )
                : t(
                    '일정을 직접 바꾸면 전신 모형으로도 비교할 수 있습니다.',
                    'Change the plan to compare the two bodies.',
                  ),
      );
      $('preview').setAttribute('aria-busy', String(busy));
    }
    function timeline() {
      if (!result || abort.signal.aborted || $('forecast').hidden) return;
      for (let i = 0; i < 2; i++) {
        const div = $('plot-' + i);
        $('value-' + i).innerHTML = C.readout(st.l, result, i, minute);
        div.innerHTML = C.plot(st.l, result, i, minute, div.clientWidth, div.clientHeight);
      }
      $('ribbons').innerHTML = C.ribbons(st.l, result, $('ribbons').clientWidth, minute);
    }
    function move(m) {
      minute = Math.max(5, Math.min(120, Math.round(m / 5) * 5));
      $('minute').value = minute;
      text('clock', stamp(at + minute));
      text('end', '+' + minute + period);
      text('now', '+' + minute + period);
      $('minute').setAttribute('aria-valuetext', '+' + minute + period + ' · ' + stamp(at + minute));
      for (const b of el.querySelectorAll('[data-pp-at]'))
        b.setAttribute('aria-pressed', String(+b.dataset.ppAt === minute));
      timeline();
      if (learned) {
        const i = minute / 5 - 1,
          correction = result.delta[i];
        text(
          'note',
          t('공통 보정', 'Shared correction') +
            ' · ' +
            ['glucose', 'hr']
              .map(
                (key, j) =>
                  V.pairedValues(key, 0, correction[j], 1).delta +
                  ' ' +
                  V.unit(key) +
                  ' (' +
                  result.prior[i][j] +
                  t('회', ' updates') +
                  ')',
              )
              .join(' · ') +
            t(' · 연구용 추정', ' · Research only'),
        );
      }
      const paired = selected() && at + minute <= trial.after.n;
      $('body').hidden = !paired;
      if (paired) {
        const k = minute / 5 - 1,
          tick = at + minute;
        $('body').innerHTML =
          `<div class="pp-direction"><span>${t('차이 B−A', 'Change B−A')}</span><span>GRU</span><span>${t('전신 모형', 'Body')}</span>
       ${['glucose', 'hr']
         .map((key, i) => {
           const d = V.pairedValues(key, result.a[k][i], result.b[k][i], 1);
           const p = V.pairedValues(key, trial.before.data[key][tick], trial.after.data[key][tick], 1);
           return `<span>${st.l.name(key)} · ${V.unit(key)}</span><b>${d.delta}</b><b>${p.delta}</b>`;
         })
         .join(
           '',
         )}</div><small>${t('GRU는 5분 구간, 전신 모형은 해당 시각의 값입니다.', 'GRU uses five-minute bins. The body uses the value at that instant.')}</small>`;
      }
    }
    function eventCard(e, sign = '', notes = []) {
      const time = e.kind === 'sleep' ? t('전날', 'Prior') : stamp(e.at);
      const extra = a.assumption(notes, e.kind, st.l);
      return `<div class="pp-event"><div>${icon(e.kind, 15)} <b>${sign}${eventName(e.kind)}</b> <time>${time}${e.duration ? ' – ' + stamp(e.at + e.duration) : ''}</time></div>
      <small>${eventLine(e)}${extra ? ' · ' + extra : ''}</small></div>`;
    }
    const sorted = (events) => events.slice().sort((a, b) => a.at - b.at);
    const current = (e) =>
      e.kind !== 'sleep' && e.at < at + 120 && (e.at >= at || (W.lane(e) && W.ongoing(e, at)));
    function displayPlan() {
      const events = sorted(source.events.filter(current));
      $('plan').innerHTML =
        events.map((e) => eventCard(e, '', history[source.events.indexOf(e)])).join('') ||
        `<small>${t('이후 2시간에 예정된 행동이 없습니다.', 'No logged actions in the next two hours.')}</small>`;
      const inPast = sorted(
        source.events.filter((e) =>
          e.kind === 'sleep'
            ? e.amount > 0 && at + (e.awake ?? 0) < 120
            : e.at < at && e.at + (W.lane(e) ? e.duration : 1) > at - 120,
        ),
      );
      $('past').hidden = !!learned;
      $('old-context').hidden = !!learned;
      $('past').innerHTML = inPast.map((e) => eventCard(e)).join('');
      // Separate from the recurrent forecasts, including with a CSV
      // prefix. The full-world clock can open the exact sample minute.
      const samples = selected() ? trial.after.samples.filter((s) => s.at >= at && s.at <= at + 120) : [];
      $('samples').hidden = !samples.length;
      $('samples').innerHTML = samples.length
        ? `<b>${t('B · 신장과 방광 모형', 'B · Kidney and bladder model')}</b>
        ${samples
          .map((s) => {
            const name = t('일정 적용 후 검체 열기', 'Apply plan and inspect sample') + ' · ' + stamp(s.at);
            const summary =
              s.mgDl === null
                ? t('검체 없음', 'Empty')
                : `${s.ml.toFixed(1)} mL · ${s.mg.toFixed(2)} mg<br>${s.mgDl.toFixed(2)} mg/dL · ${s.weightVolumePct.toFixed(5)}% w/v`;
            return `<div>${t('모의 요당', 'Simulated urine glucose')} · +${s.at - at}${period}<br>${summary}</div>
          ${btn('roll-sample-' + s.at, name, icon('void', 15) + name)}`;
          })
          .join('')}
        <small>${t('모의 농도입니다. CSV와 GRU 예측은 쓰지 않습니다. 고혈당 실험에서 배설량을 과대 추정했습니다.', 'Simulation only. Uses neither the CSV nor the GRU. It overestimated excretion at high glucose.')}</small>`
        : '';
      $('changes').hidden = !selected();
      if (selected()) {
        const cancel = sorted(trial.removed).map((e) =>
          e.at < at
            ? `<div class="pp-event"><div>${icon(e.kind, 15)}<b>${eventName(e.kind)} ${t('중단', 'stops')}</b><time>${stamp(at)}</time></div></div>`
            : eventCard(e, '− '),
        );
        const added = trial.changes.map((e, i) =>
          eventCard(e, '+ ', trial.assumptions[trial.retained.length + i]),
        );
        $('changes').innerHTML =
          (suggested
            ? `<small>${t('언어 모델이 해석했습니다. 조건과 단위를 확인하세요.', 'Language model suggestion. Verify actions and units.')}</small>`
            : '') +
          cancel.join('') +
          added.join('');
      }
    }
    function context() {
      const origin = stamp(at);
      text('origin', origin);
      text('head', origin + ' – ' + stamp(at + 120));
      text(
        'history',
        learned ? t('기록 학습', 'Adapted') : rows ? t('CSV 기록', 'CSV history') : t('모의 기록', 'Simulated'),
      );
      text('compare', 'B · ' + title(t, policy));
      text('desc', viewName(policy));
      const data = learned
        ? t(
            '최근 두 시간은 센서만 반영합니다. 학습한 오차 보정을 두 일정에 똑같이 더합니다. 과거 기록에서 모의 기록을 누르면 해제됩니다.',
            'Only sensors enter the last two hours. Both plans receive the same learned correction. In History, choose Simulated to clear it.',
          )
        : rows
          ? t('CSV에서 읽은 5분 구간 24개를 사용합니다.', 'Using 24 five-minute bins from the CSV.')
          : t(
              '전신 모형의 모의 혈당과 심박입니다. 혈당은 실제 연속혈당계 수치와 다를 수 있습니다.',
              'Simulated blood glucose and pulse. Blood glucose can differ from CGM.',
            );
      const held = result.held
        ? t(
            '이전 ' + result.held + '분은 초기값을 유지했습니다.',
            'First ' + result.held + ' min held at initial values.',
          )
        : '';
      $('source').innerHTML = `<b>${V.clock(st.start + at - 120)} – ${origin}</b><p>${data} ${held}</p>`;
      const flags = [];
      const logs = selected() ? [result.log, result.right] : [result.log];
      const seen = new Set(),
        extra = new Set();
      for (const log of logs) {
        for (const e of log.clipped) {
          const key = { carb: t('탄수화물', 'Carb'), protein: t('단백질', 'Protein'), fat: t('지방', 'Fat') }[
            e.key
          ];
          seen.add(key + ' ' + Number(e.grams.toFixed(2)) + ' → ' + e.limit + ' g');
        }
        for (const k of log.ignored) extra.add(eventName(k));
      }
      if (seen.size)
        flags.push(
          t('5분당 모델 입력 상한 적용', 'Model input capped per five minutes') + ' · ' + [...seen].join(' / '),
        );
      if (
        selected() &&
        trial.after.events.some((e) => e.kind === 'meal' && e.amount > 160 && e.at < at + 120 && e.at >= at - 120)
      )
        flags.push(
          t('한 끼 탄수화물 160 g 초과 · 전신 모형 검증 범위 밖', 'Meal over 160 g of carbs · body extrapolation'),
        );
      const outside = L.outsideChannels(result.a, result.b);
      if (outside.length)
        flags.push(
          t('관측 자료의 허용 범위 밖 예측 · ', 'Forecast beyond the sensor data limits · ') +
            outside.map((i) => st.l.name(['glucose', 'hr'][i])).join(', '),
        );
      if (result.outside)
        flags.push(
          t('모의 이력이 훈련 범위를 벗어납니다.', 'The simulated prefix is outside the training range.'),
        );
      if (selected() && trial.changes.some((e) => e.at + (e.duration || 1) > at + 120))
        flags.push(
          t('2시간 밖의 행동은 그래프에 들어가지 않습니다.', 'Actions beyond two hours are outside the plot.'),
        );
      if (selected() && result.a.every((row, i) => row.every((v, j) => v === result.b[i][j])))
        flags.push(t('두 일정이 모델에 주는 입력이 같습니다.', 'Both plans give the model the same inputs.'));
      if (extra.size)
        flags.push(t('학습 입력에서 제외', 'Excluded from model inputs') + ' · ' + [...extra].join(', '));
      text('warning', flags.join(' · '));
      $('warning').hidden = !flags.length;
      text(
        'note',
        (held ? held + ' ' : '') +
          t(
            '속도·경사·기온은 GRU에 직접 들어가지 않습니다. 연구용 추정이며 진료에 쓸 수 없습니다.',
            'Speed, grade and weather are not GRU inputs. For research only. No medical use.',
          ),
      );
      $('limits').innerHTML =
        `<p>${data} ${held}</p><p>${t('공유된 과거 24개 구간을 같은 두 GRU에 넣고, 선택한 행동을 5분마다 반영합니다. 미래 센서값은 사용하지 않습니다.', 'Two GRUs share 24 past bins and take actions five minutes at a time. No future sensor readings enter either branch.')}</p>
       <p>${t('식사 시작 구간에 탄수화물·지방·단백질 전량을 넣습니다. 5분 합계의 상한은 각각 150·60·75 g입니다. 당류, GI와 식사 시간 길이는 구별하지 않습니다.', 'Meals enter at onset. Carbs, fat and protein are capped at 150, 60 and 75 g per bin. Sugar type, GI and eating duration do not enter.')}</p>
       ${logs.some((d) => d.zeros) ? `<p>${t('누락된 지방 또는 단백질은 0 g으로 가정했습니다.', 'Unspecified fat or protein is treated as 0 g.')}</p>` : ''}
       <p>${learned ? t('직전 2시간의 행동 기록은 가립니다. 앞으로의 일정에서 운동은 각 구간의 시간 비율로 넣고, 행동이 없는 구간과 가린 구간을 구분합니다.', 'Past actions are hidden. Future exercise occupies a fraction of each bin. Known empty bins differ from hidden ones.') : t('걷기·달리기·사이클·근력 운동은 구간 중 실제 비율로 넣습니다. 전날 수면은 시작 시각 직전으로 둡니다. 별도 기록이 없는 구간은 행동이 없는 것으로 간주합니다.', 'Activity uses fractions of each bin. Previous sleep is placed immediately before the world starts. Empty scheduled bins are treated as no activity.')}</p>
       <p>${t('속도, 경사, 기온, 바람, 물, 카페인, 스트레스와 배뇨는 직접 입력되지 않습니다. 전신 모형에서 별도로 계산합니다.', 'Speed, slope, heat, wind, water, caffeine, stress and voids are handled separately by the body model.')}</p>`;
    }
    function draw() {
      composition.clear();
      dose.clear();
      memory.invalidate();
      const options = { mode: policy, changed: selected() ? trial.after : null };
      result = learned
        ? L.compareLearned(source, at, learned, options)
        : L.compare(source, at, { readings: rows, ...options });
      $('policy').querySelector('[value="F"]').disabled = !trial;
      $('policy').value = policy;
      $('combine').hidden = !selected();
      if (!selected()) $('stack').checked = false;
      context();
      displayPlan();
      enabled();
      move(minute);
      if (memory.active()) memory.show(true, minute);
      if (dose.active()) dose.show(true);
    }

    function setMode() {
      text(
        'mode-hint',
        $('mode').value === 'replace'
          ? t(
              '이 시점에 진행 중인 운동·노출을 멈추고 이후 일정을 교체합니다. 이미 시작한 식사는 유지됩니다.',
              'Stops ongoing exercise and exposures, replaces future events and retains meals already started.',
            )
          : t('진행 중인 행동과 이후 일정을 유지합니다.', 'Keeps ongoing and future activities.'),
      );
    }
    function fields() {
      const k = $('kind').value,
        spec = D.events[k];
      const input = (id, name, v) => number(id, name, v.unit, v.min, v.max, v.step, v.value);
      $('fields').innerHTML =
        input(
          'amount',
          k === 'meal'
            ? t('탄수화물', 'Carb')
            : k === 'ergometer'
              ? t('출력', 'Power')
              : k === 'lift'
                ? t('강도', 'Effort')
                : t('속도', 'Speed'),
          spec,
        ) +
        (k === 'meal'
          ? input('fat', t('지방', 'Fat'), D.ingredients.fat) +
            input('protein', t('단백질', 'Protein'), D.ingredients.protein)
          : number('duration', t('지속 시간', 'Duration'), t('분', 'min'), 1, D.maxDuration(k), 1, spec.duration));
    }
    function edit() {
      version++;
      busy = false;
      dirty = true;
      notice();
      enabled();
    }
    function setTrial(next, guess, resetText) {
      trial = next;
      policy = 'F';
      suggested = !!guess;
      dirty = false;
      if (resetText) $('input').value = '';
      draw();
      if (el.clientWidth < 860) $('forecast').scrollIntoView({ block: 'start' });
      else el.querySelector('.pp-scroll').scrollTop = 0;
    }
    async function calculate(kind) {
      if (busy || reading) return;
      edit();
      const token = version;
      busy = true;
      enabled();
      try {
        let mode = $('mode').value,
          stop = [],
          events = [],
          assumptions = [],
          guess = false;
        if (at >= 1440) throw new RangeError('time');
        if (kind === 'number') {
          const inputs = $('numbers').querySelectorAll('input[type="number"]');
          if (![...inputs].every((x) => x.reportValidity())) return;
          const k = $('kind').value;
          const data =
            k === 'meal'
              ? { fat: $('fat').valueAsNumber, protein: $('protein').valueAsNumber }
              : { duration: $('duration').valueAsNumber };
          const e = D.makeEvent(k, at + $('delay').valueAsNumber, { ...data, amount: $('amount').valueAsNumber });
          const notes = k === 'meal' ? ['gi'] : [];
          if (selected() && $('stack').checked) {
            const all = D.check([...trial.after.events, e]);
            const n = Math.max(source.n, D.span(all, source.events));
            const before = n === source.n ? source : D.plan(source.person, source.events, n, source.start);
            const after = D.plan(source.person, all, n, source.start);
            const branch = {
              ...trial,
              before,
              after,
              changes: [...trial.changes, e],
              assumptions: [...trial.assumptions, notes],
              ...W.compare(before, after, at),
            };
            setTrial(branch, suggested, true);
            return;
          }
          events = [e];
          assumptions = [notes];
        } else if (kind === 'empty') mode = 'replace';
        else {
          const request = W.instructions($('input').value, source.events, at);
          if (request.channel) {
            mode = 'stop';
            stop = [request.channel];
          }
          if (request.text) {
            const plan = await a.pack.analyze(request.text, {
              start: st.start,
              after: at,
              height: st.person.height,
            });
            if (token !== version) return;
            if (!plan.ok) throw new RangeError(plan.error);
            if (plan.keep || !plan.events.length) throw new RangeError('navigation');
            if (plan.start !== st.start) throw new RangeError('past');
            ({ events, assumptions } = plan);
            guess = plan.suggested;
          } else if (!stop.length) throw new RangeError('navigation');
        }
        const next = W.intervene(source, at, { mode, stop, events, assumptions, history });
        setTrial(next, guess, kind !== 'text');
      } catch (err) {
        if (version !== token) return;
        const code = err instanceof RangeError ? err.message : 'invalid';
        notice(Object.hasOwn(warnings, code) ? warnings[code] : a.errorText(code, st.l));
        $('issue').scrollIntoView({ block: 'nearest' });
      } finally {
        if (version === token) {
          busy = false;
          enabled();
        }
      }
    }
    function historyFile() {
      const input = $('upload');
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const token = ++fileVersion;
      reading = true;
      enabled();
      text('message', t('확인 중…', 'Checking…'));
      const reject = () => {
        if (token !== fileVersion) return;
        text(
          'message',
          t(
            '읽을 수 없습니다. 양식, 순서, 단위와 빈칸을 확인하세요. 이전 기록을 유지했습니다.',
            'Check the template, order, units and gaps. Kept previous history.',
          ),
        );
      };
      const done = () => {
        if (token === fileVersion) {
          reading = false;
          enabled();
        }
      };
      if (file.size > 8192) {
        reject();
        done();
        return;
      }
      file
        .text()
        .then((s) => {
          if (token !== fileVersion) return;
          const next = L.parse(s);
          replay.clear();
          learned = null;
          rows = next;
          $('trace').checked = el.querySelector('#cx-trace').checked = false;
          draw();
          text(
            'message',
            t('파일의 기록으로 두 경로를 다시 계산했습니다.', 'Recomputed both paths using the file.'),
          );
        })
        .catch(reject)
        .finally(done);
    }
    function records(k) {
      if (k === 'roll-ds-csv') return dose.records();
      if (k.startsWith('roll-mx-')) return memory.records(k);
      if (k.startsWith('roll-cx-')) return composition.records(k);
      if (k === 'roll-plans') return replay.records();
      if (k === 'roll-learn-template')
        return {
          name: 'hwm-sensor-training.csv',
          blob: new Blob([S.SensorReplay.template()], { type: 'text/csv;charset=utf-8' }),
        };
      if (k === 'roll-weight')
        return {
          name: 'hwm-paired-gru-v1.json',
          blob: new Blob([JSON.stringify(S.RolloutData.model)], { type: 'application/json' }),
        };
      const blank = k === 'roll-template';
      if (!blank && button('export').disabled) return null;
      return {
        name: blank ? 'hwm-paired-history.csv' : 'hwm-paired-forecast.csv',
        blob: new Blob([blank ? L.template() : L.csv(result)], { type: 'text/csv;charset=utf-8' }),
      };
    }

    on(el, 'click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.ppView) view(b.dataset.ppView);
      if (b.dataset.ppAt) move(+b.dataset.ppAt);
      if (b.dataset.ppStudy) research(+b.dataset.ppStudy);
      if (b === $('history')) {
        view('file');
        $('file').scrollIntoView({ block: 'nearest' });
      }
      if (b === $('preview')) calculate('text');
      if (b === $('empty')) calculate('empty');
      if (b === $('numeric')) calculate('number');
      if (b === $('open')) $('upload').click();
      if (b === $('reset')) {
        fileVersion++;
        reading = false;
        replay.clear();
        learned = null;
        rows = null;
        text('message', t('파일 기록을 지웠습니다.', 'History cleared.'));
        draw();
      }
    });
    on($('upload'), 'change', historyFile);
    on($('input'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) calculate('text');
      }
    });
    on(el, 'input', (e) => {
      const node = e.target;
      if (node === $('minute')) move(node.valueAsNumber);
      else if (node === $('policy')) {
        policy = node.value;
        dirty = false;
        notice();
        draw();
      } else if (node.closest('.pp-build')) {
        edit();
        if (node === $('kind')) fields();
        if (node === $('mode')) setMode();
      }
    });
    function locate(e, div) {
      const svg = div.querySelector('svg');
      const { left, width } = svg.getBoundingClientRect();
      const px = ((e.clientX - left) / width) * svg.viewBox.baseVal.width;
      const origin = +svg.dataset.x;
      if (Number.isFinite(px)) move((120 * (px - origin)) / (+svg.dataset.end - origin));
    }
    for (const div of el.querySelectorAll('.pp-plot')) {
      on(div, 'pointerdown', (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        div.setPointerCapture(e.pointerId);
        locate(e, div);
      });
      on(div, 'pointermove', (e) => {
        if (div.hasPointerCapture(e.pointerId)) locate(e, div);
      });
    }
    const resize = new ResizeObserver(timeline);
    for (const div of el.querySelectorAll('.pp-plot')) resize.observe(div);
    const panelContext = () => ({
      forecast: result,
      source,
      run: selected() ? trial.after : source,
      edited: !!selected(),
      assumed: selected() ? trial.assumptions : history,
    });
    const openEdit = () => {
      view('edit');
      $('input').focus({ preventScroll: true });
      $('input').scrollIntoView({ block: 'center' });
    };
    const dose = S.DoseLab.create(el, st.l, on, panelContext, openEdit, request.source, request.condition);
    const composition = S.CompositionLab.create(el, st.l, on, panelContext, openEdit, move);
    const memory = S.StreamLab.create(el, st.l, on, abort.signal, panelContext, openEdit, move, request.purpose);
    S.RolloutAudit.create(el, t, on);
    const replay = S.ReplayView.create(el, st.l, on, abort.signal, source, at, (snapshot, h) => {
      if (!snapshot && !learned) return;
      if ($('forecast').hidden) {
        for (const key of ['value-0', 'value-1', 'plot-0', 'plot-1', 'ribbons']) $(key).replaceChildren();
      }
      learned = snapshot;
      rows = learned?.history ?? null;
      if (learned) {
        fileVersion++;
        $('trace').checked = el.querySelector('#cx-trace').checked = false;
        reading = false;
        minute = h;
      }
      text('message', learned ? t('기록 학습을 적용했습니다.', 'Using the adapted history.') : '');
      draw();
      if (learned) view('edit');
    });
    setMode();
    fields();
    research(60);
    draw();
    const tab = request.dose ? 'dose' : request.memory ? 'memory' : request.composition ? 'joint' : null;
    if (request.text) {
      $('input').value = request.text;
      calculate('text').then(() => {
        if (tab && !abort.signal.aborted && selected() && !dirty) view(tab);
      });
    } else if (tab) view(tab);
    return {
      records,
      dose: dose.pair,
      composition: composition.pair,
      memory() {
        if (!memory.canCompare() || !selected() || button('apply').disabled) return null;
        const tick = memory.targetTick();
        // The 24 h practice clock may extend beyond the short intervention
        // preview. Transfer the input plans only, then rerun the body models.
        const expand = (run) => D.plan(run.person, run.events, 1440, run.start);
        const preview =
          tick > Math.min(trial.before.n, trial.after.n)
            ? { ...trial, before: expand(trial.before), after: expand(trial.after) }
            : trial;
        return { preview, tick, key: 'glucose', source: request.source, sequence: true };
      },
      result() {
        if (button('apply').disabled || !selected()) return null;
        const tick = Math.min(trial.after.n, at + minute);
        const impact = (key) =>
          Math.abs(trial.after.data[key][tick] - trial.before.data[key][tick]) / V.scales[key];
        const key = impact('hr') > impact('glucose') ? 'hr' : 'glucose';
        const moving = (run) => W.movements(run.events, tick).movement;
        const animateRun = [trial.before, trial.after].some((run) => ['walk', 'run'].includes(moving(run)?.kind));
        const issued = $('trace').checked && !$('trace').disabled ? S.IssuedForecast.transfer(result) : null;
        return { preview: trial, source: request.source, tick, key, animateRun, issued };
      },
      dispose() {
        version++;
        fileVersion++;
        abort.abort();
        replay.dispose();
        composition.dispose();
        dose.clear();
        memory.dispose();
        resize.disconnect();
        learned = rows = result = trial = null;
      },
    };
  }
  S.RolloutLab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
