/* Shared scene with the intake workspace. Private identifiers are never
 * interpolated in HTML, URLs, headings or filenames. */
(function (S) {
  'use strict';
  const I = S.IntakeView,
    { button, m } = I,
    P = S.TimelinePlot;
  const title = (t) => t('상태 갱신과 두 시간 예측', 'State updates and two-hour forecasts');
  const min = (t) => t('분', ' min');
  const tabs = (t) => ({
    scene: t('전신 시계', 'Body clock'),
    model: t('모델 실험', 'Compare models'),
    feedback: t('기록 재생', 'Replay'),
    journal: t('기록 이어가기', 'Journal'),
    personal: t('개인 보정', 'Local fit'),
    study: t('공개 자료 검증', 'Evidence'),
  });
  const inp = (k, title, a, b, step = 1, value = '', hint = '') =>
    `<label>${title}<input id="tl-${k}" type="number" min="${a}" max="${b}" step="${step}" value="${value}" placeholder="${hint}" autocomplete="off"></label>`;
  const entry = (k, label, options) => `<label>${label}<select id="tl-${k}">${options}</select></label>`;
  function hint(t) {
    return t(
      '30분 전 초코파이 두 개 먹고 지금 혈당 112 맥박 76, 10분 뒤 20분 걷기',
      '30 minutes ago ate 2 Choco Pies, now CGM 112 pulse 76, 10 minutes later walk for 20 minutes',
    );
  }
  function content(t) {
    return `<section id="tl-review">
   <div class="tl-bar">
      <div class="tl-choices">${button('glucose', 'CGM')}${button('pulse', t('맥박', 'Pulse'))}</div>
      <span id="tl-origin"></span>
      ${button('band', t('목표 90% 구간', 'Target 90% band'), '', '', 'aria-pressed="true"')}
   </div>
   <div id="tl-blocked" role="status" hidden></div>
   <div id="tl-chart">
    <div id="tl-values">
      <div class="ic-read"><span id="tl-tag-a"></span><strong id="tl-a"></strong><small id="tl-unit"></small></div>
      <div class="ic-read"><span id="tl-tag-b"></span><strong id="tl-b"></strong></div>
      <div class="ic-read"><span id="tl-tag-d">A − B</span><strong id="tl-d"></strong></div>
      <div id="tl-limits"></div>
    </div>
    <div id="tl-plot" role="img" aria-label="${t('과거 두 시간의 이력과 5분 간격 예측을 비교합니다. 아래 슬라이더로 시각을 선택하세요.', 'Two hours of history and five-minute forecasts. Use the slider below to select a time.')}"></div>
   </div>
   <div class="ic-seek" id="tl-seek">
     ${button('play', '', 'play', '', `aria-label="${t('동작 재생', 'Play actions')}"`)}
     <time id="tl-time"></time>
     <input id="tl-scrub" type="range" step="5" min="-120" max="120" value="30" aria-label="${t('지금부터 경과한 분', 'Minutes from now')}">
     <b id="tl-offset"></b>
   </div>
   <div class="tl-jumps">
    <span id="tl-legend"><i></i>${t('식사', 'Food')}<i></i>${t('활동', 'Activity')}</span>
    ${[0, 15, 30, 60, 120].map((d) => button('lead-' + d, d ? P.sign(d) : t('지금', 'Now'))).join('')}
   </div>
   <p id="tl-warn" hidden></p>
   </section>`;
  }
  function scene(t) {
    return `<div id="tl-scene-controls">
      <div class="tl-block">
       <div class="tl-bar"><b id="tl-issued"></b><label class="tl-toggle"><input type="checkbox" id="tl-plan" checked>${t('이후 계획 반영', 'Include future plan')}</label></div>
       <div class="tl-bar tl-clock"><span id="tl-start"></span><input type="range" id="tl-now" step="5" aria-label="${t('지금으로 정할 시각', 'Set issue time')}"><span id="tl-end"></span></div>
       <div class="tl-pair"><label for="tl-mode">B</label><select id="tl-mode" aria-label="${t('비교할 조건', 'Compare with')}"></select><b id="tl-delay-label"></b></div>
       <p id="tl-basis"></p>
      </div>
      <div id="tl-events"></div>
      <details id="tl-input"><summary>${t('현재 센서값과 입력 가정', 'Current readings and assumptions')}</summary>
       <form id="tl-sensor" class="tl-room">
        ${inp('cgm', 'CGM · mg/dL', 40, 400, 'any')}
        ${inp('bpm', t('맥박', 'Pulse') + ' · bpm', 35, 220, 'any')}
        <button type="submit">${t('현재 값 적용', 'Set readings')}</button>
        ${button('clear', t('모의값 복원', 'Use simulation'))}
       </form>
       <p>${t('새 값을 넣으면 지금 끝나는 5분 구간에만 반영합니다. 빈칸은 전신 모의값입니다. 시계를 옮기면 입력한 값은 사라집니다. 전신 내부 수치는 바뀌지 않습니다.', 'Values replace just the five-minute bin ending now. Blanks use the simulation. Moving the clock clears these inputs. Body physiology stays separate.')}</p>
       <p id="tl-notes"></p>
       <p>${t('“지금” 앞은 수행한 행동, 뒤는 센서값과 계획입니다. 시점이 없으면 첫 식사 또는 행동 시작 30분 뒤를 기준으로 잡습니다. “걷기 10분만”처럼 기존 운동을 줄일 수 있습니다.', 'Before “now” enter prior actions. After it add readings and plans. Without a time we use 30 minutes after the first meal or activity. Try “walked only 10 minutes” to revise a bout.')}</p>
       ${button('try', t('입력 예시 불러오기', 'Fill example'))}
      </details>
    </div>`;
  }
  function journal(t) {
    const options = ['meal', ...S.Timeline.activities]
      .map((k) => `<option value="${k}">${activity(t, k)}</option>`)
      .join('');
    return `<aside id="tl-journal" hidden>
    <div class="tl-room"><span class="ic-sub">${t('이 탭 안에서만', 'This tab only')}</span>${button('import', t('파일 열기', 'Open JSON'), 'folder')}${button('blank', t('새 기록', 'New journal'), 'add')}</div>
    <input type="file" id="tl-file" hidden accept=".json,application/json">
    <p id="tl-private">${t('측정과 행동이 파일에 저장됩니다. 서버로 보내지 않습니다. 창을 닫기 전 필요한 기록을 내려받으세요.', 'Files contain readings and actions. No upload. Download what you need before closing the dialog.')}</p>
    <div id="tl-replace" hidden><p id="tl-replace-note"></p><div class="tl-room">${button('accept', t('기록 교체', 'Replace journal'))}${button('cancel', t('취소', 'Cancel'))}</div></div>
    <div id="tl-blank-fields" hidden>
      <label>${t('시작 시각', 'First local time')}<input id="tl-first" type="time" value="08:00" step="300"></label>
      <div class="tl-room"><label class="tl-toggle"><input type="checkbox" id="tl-food-known" checked>${t('식사 일지', 'Food diary')}</label>
      <label class="tl-toggle"><input type="checkbox" id="tl-motion-known" checked>${t('활동 일지', 'Activity diary')}</label>${button('start', t('시작', 'Start'))}</div>
    </div>
    <div id="tl-live">
     <div class="tl-bar"><strong id="tl-when"></strong>${button('undo', t('실행 취소', 'Undo'), 'undo')}</div>
     <p id="tl-flags"></p><p id="tl-source"></p>
     <form id="tl-record">
       <div class="tl-fields">
        ${inp('elapsed', t('시간 진행', 'Advance') + ' · ' + min(t), 0, 44640, 5, 0)}
        ${inp('age', t('측정 지연', 'Lag') + ' · ' + min(t), 0, 44640, 5, 0)}
        ${inp('g', 'CGM · mg/dL', 40, 400, 'any')}
        ${inp('p', t('맥박', 'Pulse') + ' · bpm', 35, 220, 'any')}
       </div>
       <p id="tl-arriving"></p>
       <label>${t('또는 문장으로 기록', 'Or enter a report')}<input id="tl-report" type="text" autocomplete="off" placeholder="${t('20분 전 바나나 한 개 먹었어', '20 minutes ago ate a banana')}" maxlength="${S.ScenarioPrompt.MAX_LENGTH}"></label>
       <label class="tl-toggle"><input type="checkbox" id="tl-future">${t('다음 일정 반영', 'Include planned actions')}</label>
       <button type="submit" class="ic-action">${t('기록하고 예측 발행', 'Record and issue forecast')}</button>
     </form>
     <details id="tl-edit"><summary>${t('행동 추가·수정·취소', 'Add, edit or retract actions')}</summary>
       <form id="tl-action">
       ${entry('which', t('대상', 'Entry'), '')}
       ${entry('kind', t('행동', 'Action'), options)}
       <div class="tl-fields">${inp('begin', t('시작 +분', 'Start +min'), 0, 44640, 'any', 0)}${inp('length', t('길이 · 분', 'Length · min'), 0.001, 44640, 'any', 15)}</div>
       <div id="tl-meal">${inp('carbs', t('탄수화물', 'Carbs') + ' g', 0, 150, 'any', 25)}${inp('fat', t('지방', 'Fat') + ' g', 0, 60, 'any', 0)}${inp('protein', t('단백질', 'Protein') + ' g', 0, 75, 'any', 0)}</div>
       <p>${t('시작은 이 기록의 첫 시각부터 경과한 분입니다. 수정하면 현재 수신 시각에 새 예측을 발행합니다.', 'Start counts minutes from the journal origin. Edits issue a new forecast at the current receipt time.')}</p>
       <div class="tl-room"><button type="submit">${t('반영 후 발행', 'Save and issue')}</button>${button('remove', t('행동 취소', 'Retract'))}</div>
       </form>
     </details>
    </div>
    </aside>`;
  }
  function markup({ t }) {
    return `<div id="ic-root" class="tl-root">
   <nav aria-label="${title(t)}">${Object.entries(tabs(t))
     .map(([k, name]) => button('tab-' + k, name))
     .join('')}</nav>
   <div id="ic-error" role="alert" hidden></div>
   <div id="ic-work">
    <form id="ic-prompt" class="ic-row">
      <input type="text" id="tl-line" aria-label="${t('행동과 센서값 입력', 'Describe actions and readings')}" placeholder="${hint(t)}" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" autocomplete="off">
      <button type="submit" class="ic-action">${S.WorldView.icon('send', 15)}${t('상태 갱신', 'Update state')}</button>
      ${button('reset', t('원본', 'Reset'), 'reset')}
    </form>
    <div class="ic-columns">
     ${I.body(t, '3D &nbsp; / &nbsp; ')}${journal(t)}
     <div class="ic-right">
      ${S.TimelineModels.markup(t)}
      ${content(t)}
      ${S.TimelineModels.detail(t)}
      ${scene(t)}
      <div id="tl-archive" hidden>
        <p id="tl-contrast"></p>
        <div id="tl-counts"></div>
        <div id="tl-receipts"></div>
        <details><summary>${t('최근 수신 기록', 'Latest arrivals')}</summary><div id="tl-log"></div></details>
      </div>
     </div>
    </div>
    <div class="ic-footer">
      <p id="tl-notice"></p>
      ${button('save', t('기록 JSON', 'Journal JSON'), 'cloud')}
      ${button('copy', t('이어서 기록', 'Continue'), 'edit')}
      ${button('apply', t('전신에서 보기', 'Open in body'), 'group', 'ic-action')}
    </div>
   </div>
   ${S.FeedbackView.markup(t)}
   ${S.PersonalView.markup(t)}
   ${S.TimelineEvidence.markup(t)}
   </div>`;
  }
  const activity = (t, k) =>
    ({
      meal: t('식사', 'Meal'),
      walk: t('걷기', 'Walk'),
      run: t('달리기', 'Run'),
      cycle: t('자전거', 'Cycle'),
      strength: t('근력 운동', 'Strength'),
      other: t('기타 활동', 'Other activity'),
      sleep: t('수면', 'Sleep'),
    })[k];
  function eventLine(l, event) {
    const { t } = l;
    if (event.kind) return activity(t, event.kind) + ' · ' + m(event.duration) + min(t);
    return (
      activity(t, 'meal') +
      ' · ' +
      m(event.carbs) +
      ' / ' +
      m(event.fat) +
      ' / ' +
      m(event.protein) +
      ' g · ' +
      m(event.duration) +
      min(t)
    );
  }
  function modes(l, s, v) {
    const { t, at, eventName } = l;
    return (
      v.selectable
        .map(
          ({ key, e }) =>
            `<option value="${key}">${at(s.run.start, e.at)} ${eventName(e.kind)} ${t('기록 생략', 'omitted')}</option>`,
        )
        .join('') +
      `<option value="latest">${t('현재 측정만 가림', 'Hide the latest readings')}</option>
     <option value="future">${s.plan ? t('이후 계획 가림', 'Hide future entries') : t('이후 계획 반영', 'Show future entries')}</option>`
    );
  }
  function events(l, s, v, assumption) {
    const { t, at, eventName, eventLine } = l;
    const rows = s.events.map(({ key, e, i, action }) => {
      const field = (k, label, n, low, high) =>
        `<label>${label}<input type="number" aria-label="${eventName(e.kind) + ' ' + label}" value="${n}" min="${low}" max="${high}" step="1" data-row="${i}" data-when="${k}"></label>`;
      const note = assumption(s.notes[i], e.kind, l);
      const planned = e.kind !== 'sleep' && e.at >= s.at;
      const tag = !action
        ? t('전신만', 'Body only')
        : e.at >= s.at + 120
          ? t('범위 밖', 'Beyond window')
          : planned
            ? s.plan
              ? t('계획', 'Planned')
              : t('가린 계획', 'Hidden')
            : t('이력', 'Past');
      return `<div class="tl-event${v.compare === key ? ' tl-focus' : ''}">
         ${button('jump-' + i, at(s.run.start, e.at), 'clock')}
         <div><b>${eventName(e.kind)}</b> <em>${tag}</em><span>${eventLine(e)}${note ? ' · ' + note : ''}</span></div>
         ${e.kind === 'sleep' ? '' : field('at', t('시작 +분', 'Start +min'), e.at, 0, 1439)}
         ${e.duration || e.kind === 'meal' ? field('duration', t('길이 · 분', 'Length · min'), e.duration ?? 15, 1, 1440) : ''}
       </div>`;
    });
    return (
      rows.join('') ||
      `<p>${t('아직 일정이 없습니다. 문장으로 식사나 활동을 추가하세요.', 'No actions yet. Enter a meal or activity above.')}</p>`
    );
  }
  function scores(stream, l, signal) {
    const { t, at } = l,
      rows = stream.scores.filter((r) => r.signal === signal),
      name = signal === 'glucose' ? 'CGM' : t('맥박', 'Pulse');
    const error = (r) => I.signed(r.error);
    const time = (t) => at(stream.start, t);
    const num = (z) => z.toFixed(1);
    const count = new Set(rows.map((r) => r.end)).size;
    const unit = signal === 'glucose' ? 'mg/dL' : 'bpm';
    const cols = (...xs) => `<div class="tl-score">${xs.map((x) => `<span>${x}</span>`).join('')}</div>`;
    const label = t(
      '같은 측정으로 여러 예측을 채점할 수 있습니다. 표는 최근 12건까지 표시합니다.',
      'One reading may score several forecasts. Showing up to 12 recent scores.',
    );
    const receipts = rows.length
      ? `<h4>${name} · ${t('예측 − 측정', 'Forecast − reading')} · ${unit}</h4>${cols(t('발행', 'Issue'), t('측정', 'Bin end'), t('수신', 'Received'), t('예측', 'Forecast'), t('입력', 'Reading'), t('오차', 'Error'))}
   ${rows
     .slice(-12)
     .reverse()
     .map((r) =>
       cols(
         '#' + r.serial + ' · ' + time(r.at),
         time(r.end),
         time(r.received),
         num(r.estimate),
         num(r.measured),
         error(r),
       ),
     )
     .join('')}<p>${label}</p>`
      : `<p>${t('시간을 진행해 예측 시각의 측정값을 넣으면 이전 예측의 오차가 여기에 남습니다.', 'Advance time and supply a reading for a forecast bin to score earlier predictions.')}</p>`;
    const records = stream.entries
      .slice(-15)
      .reverse()
      .map(([receipt, kind, , p]) => {
        let text;
        if (kind === 'issue')
          text =
            t('예측 발행', 'Issued') +
            ' · +' +
            p.minutes +
            min(t) +
            ' · ' +
            (p.with_plan ? t('계획 반영', 'With plan') : t('계획 가림', 'No plan'));
        else if (kind === 'remove') text = t('행동 취소', 'Retracted action');
        else if (kind === 'observe')
          text =
            time(p.end) +
            ' · ' +
            [p.glucose != null ? m(p.glucose) + ' mg/dL' : '', p.pulse != null ? m(p.pulse) + ' bpm' : '']
              .filter(Boolean)
              .join(' · ');
        else text = time(Math.floor(p.start)) + ' · ' + eventLine(l, p);
        return `<div><b>${time(receipt)}</b>${text}</div>`;
      })
      .join('');
    const counts = [t('발행', 'Issued'), t('측정 시점', 'Scored bins'), t('오차', 'Scores')]
      .map((x, j) => `<span>${x}<b>${[stream.forecasts.length, count, rows.length][j]}</b></span>`)
      .join('');
    return { counts, receipts, records };
  }
  function warnings(t, notes) {
    const explain = {
      insufficient_sensor_history: t(
        '최근 센서 이력이 부족해 90%를 목표로 한 구간이 실제보다 좁을 수 있습니다.',
        'Recent readings are sparse. The band targeting 90% may be too narrow.',
      ),
      custom_intake_duration: t(
        '연구에서는 한 끼에 15분을 가정했습니다.',
        'The study assumed 15 minutes per entry.',
      ),
      sub_bin_intake: t('섭취 시작이 5분 경계 사이에 있습니다.', 'Food starts between five-minute boundaries.'),
      outside_sensor_range: t('예측이 학습 시 센서 범위를 벗어납니다.', 'A forecast exceeds the sensor filters.'),
    };
    return notes.map((k) => explain[k]).join(' ');
  }
  function message(l, code, fallback) {
    const { t } = l;
    const map = {
      dose: t(
        '같은 5분에 시작한 식사의 합계가 학습 입력 범위를 넘습니다. 탄수화물 150 g, 지방 60 g, 단백질 75 g까지 받습니다. 전신 모의만 표시합니다.',
        'Food starting in a single five-minute bin exceeds the model limits of 150 g carbs, 60 g fat or 75 g protein. Showing the body simulation only.',
      ),
      boundary: t('31일 안에서 5분 단위로 입력하세요.', 'Use five-minute boundaries within 31 days.'),
      version: t('파일 형식 또는 공용 모델 버전이 다릅니다.', 'Journal format or weight version differs.'),
      journal: t('올바른 상태 갱신 기록 JSON을 선택하세요.', 'Choose a valid timeline JSON file.'),
      large: t(
        '이 기록은 브라우저 처리 한도를 넘습니다. 파이썬에서 여세요.',
        'This record exceeds browser limits. Open it in Python.',
      ),
      day: t('자정부터 5분 간격으로 시각을 선택하세요.', 'Choose a local time on a five-minute boundary.'),
      diary: t('이 기록에서는 해당 일지가 비활성 상태입니다.', 'This diary is disabled for this journal.'),
      correction: t(
        '고칠 운동을 찾을 수 없습니다. 운동 이름과 분을 확인하세요.',
        'No matching previous activity. Check the name and duration.',
      ),
      duplicate: t(
        '이미 받은 측정값입니다. 이전 예측의 채점을 유지합니다.',
        'Already received. Earlier scores are preserved.',
      ),
      early: t(
        '첫 시각보다 앞선 기록입니다. 경과 시간을 확인하세요.',
        'This predates the journal. Check the elapsed time.',
      ),
      delay: t('1분에서 하루 전까지의 시점을 입력하세요.', 'Choose a time one minute to one day ago.'),
      oneNow: t('문장에 지금을 한 번만 사용하세요.', 'Use “now” only once.'),
      bounds: t(
        'CGM 40~400 mg/dL, 맥박 35~220 bpm 범위를 확인하세요.',
        'Enter CGM 40–400 mg/dL and pulse 35–220 bpm.',
      ),
      sensor: t(
        '별도 단위의 검사값은 사용할 수 없습니다. 예시처럼 지금 CGM 112 맥박 76으로 입력하세요.',
        'Use supported sensors only, such as “now CGM 112 pulse 76”.',
      ),
      reading: t(
        '경과한 5분 구간의 측정값을 하나 이상 넣으세요.',
        'Use a completed bin and enter at least one reading.',
      ),
      mixed: t('문장과 수치 입력 중 한쪽만 사용하세요.', 'Use a sentence or numeric readings in one update.'),
      ago: t(
        '기록에 과거 행동을 더할 때는 몇 분 전인지 입력하세요.',
        'For past actions, include how many minutes ago.',
      ),
      unsupported: t(
        '기록에는 음식, 활동, 수면만 추가할 수 있습니다. 전신 시계에서 다른 행동을 살펴보세요.',
        'Only food, activity and sleep can be logged here. Use Body clock for other actions.',
      ),
      interval: t('경과한 분과 길이를 확인하세요.', 'Check the start offset and duration.'),
      end: t(
        '31일 한도에 도달했습니다. 이 기록을 저장하고 새로 시작하세요.',
        'At the 31-day limit. Save this journal and start a new one.',
      ),
      actions: t('시간과 행동을 다시 확인하세요.', 'Check the timing and actions.'),
      text: t('식사, 활동 또는 현재 측정값을 입력하세요.', 'Enter a meal, activity or current readings.'),
    };
    if (code === 'range') return map.bounds;
    return map[code] || fallback(code, l) || map.text;
  }
  S.TimelineView = Object.freeze({
    markup,
    title,
    tabs,
    hint,
    min,
    message,
    modes,
    events,
    eventLine,
    scores,
    warnings,
  });
})(globalThis.HWMStudio);
