/* Local intake editor, projected paths and the separately calculated
 * body. Free text stays in form controls. All markup uses packaged
 * labels, checked coefficients and finite numbers only. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    P = S.IntakePlot;
  const { m, f, signed } = P;
  const title = (t) => t('섭취 간격과 혈당', 'Meal spacing and glucose');
  const tabs = (t) => ({
    plan: t('섭취 일정', 'Schedule'),
    past: t('식전 이력', 'History'),
    update: t('중간 갱신', 'Update'),
    passage: t('첫 도달', 'First visit'),
    repeats: t('두 날 비교', 'Repeats'),
    study: t('공개 자료 검증', 'Evidence'),
  });
  const modes = (t) => ({
    merged: t('처음 15분에 모두', 'Merge into first 15 min'),
    first: t('첫 섭취만', 'First intake only'),
    split: t('첫 끼를 절반씩', 'Split first intake'),
    spread: t('처음부터 끝까지 고르게', 'Spread across the full span'),
    midpoint: t('각 섭취 중간에 한 번', 'Each midpoint as a pulse'),
    fixed: t('각각 15분 동안', '15 min per entry'),
    none: t('음식 입력 제외', 'No food input'),
  });
  const labels = (t) => [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein')];
  const button = (key, text, icon = '', cls = '', attrs = '') =>
    `<button type="button" data-ic="${key}" class="${cls}" ${attrs}>${icon ? V.icon(icon, 15) : ''}${text}</button>`;
  function body(t, prefix = 'A &nbsp; / &nbsp; ') {
    const choose = (k, s) => button('layer-' + k, s, '', '', `aria-pressed="${k === 'state'}"`);
    const slot = (k, tag) => `<div><span>${tag}</span><b id="ic-${k}">—</b></div>`;
    return `<aside id="ic-body">
    <div class="ic-scene">
      <div class="ic-stamp"><span class="ic-sub">${prefix}${t('전신 모의', 'Body simulation')}</span><strong id="ic-pose"></strong></div>
      <div id="ic-mesh" role="img" tabindex="0" aria-label="${t('전신 3D · 끌기나 방향키로 회전하고 구조 선택', '3D body · drag or use arrow keys to rotate, tap to select a part')}"></div>
      <div id="ic-stage-note" hidden></div>
      <div class="ic-inspect"><span id="ic-part"></span>${button('home', '', 'reset', '', `aria-label="${t('시점 복원', 'Reset camera')}"`)}</div>
    </div>
    <div class="ic-stats">
     <div class="ic-layers">${choose('state', t('전신', 'Body'))}${choose('deep', t('내부', 'Inside'))}${choose('muscle', t('근육', 'Muscle'))}${choose('circulation', t('순환', 'Vessels'))}</div>
     <div class="ic-ledger">${slot('stomach', t('위', 'Stomach'))}${slot('gut', t('장', 'Intestine'))}${slot('uptake', t('누적 흡수', 'Absorbed'))}</div>
     <div id="ic-mass" aria-hidden="true"><i></i><i></i><i></i></div>
     <div class="ic-ledger">${slot('pulse', t('심박', 'Pulse'))}${slot('urine', t('방광', 'Bladder'))}${slot('sugar', t('방광 내 요당', 'Urine glucose'))}</div>
     <p id="ic-sample"></p>
     <p class="ic-note">${t('소화 가능한 탄수화물과 방광 내용물은 전신 모형에서 계산합니다. 센서 예측과 별개입니다.', 'Digestible carbohydrate and bladder contents come from the separate body simulation.')}</p>
    </div>
   </aside>`;
  }
  function markup(l) {
    const { t } = l;
    const labels = tabs(t);
    const option = Object.entries(modes(t))
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('');
    const hint = t(
      '혈당 100 초코파이 두 개 먹고 30분 뒤 바나나 한 개',
      'Glucose 100, 25g carbs, 30 minutes later eat 10g carbs',
    );
    return `<div id="ic-root">
  <nav aria-label="${title(t)}">${Object.entries(labels)
    .map(([k, v]) => button('tab-' + k, v, '', '', `aria-pressed="${k === 'plan'}"`))
    .join('')}</nav>
  <div id="ic-error" role="alert" hidden></div>
  <div id="ic-work">
   <form id="ic-prompt" class="ic-row">
   <input id="ic-line" type="text" aria-label="${t('새 전신 일정과 가정한 혈당', 'New body schedule and assumed CGM')}" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" placeholder="${hint}" autocomplete="off">
   <button type="submit" class="ic-action">${V.icon('send', 15)}${t('일정 교체', 'Replace plan')}</button>
   ${button('reset', t('원본', 'Reset'), 'reset')}
   </form>
   <div class="ic-columns">
   ${body(t)}
   <div class="ic-right">
   <div class="ic-compare" id="ic-compare">
    <span id="ic-model" class="ic-sub">CGM &nbsp; / &nbsp; ${t('학습 예측', 'Learned forecast')} · mg/dL</span>
    <label id="ic-against"><i>B</i><select id="ic-mode" aria-label="${t('비교 방법', 'Comparison')}">${option}</select></label>
   </div>
   <section id="ic-values">
    <div class="ic-read"><span id="ic-tag-a"></span><strong id="ic-a"></strong></div>
    <div class="ic-read"><span id="ic-tag-b"></span><strong id="ic-b"></strong></div>
    <div class="ic-read"><span>A − B</span><strong id="ic-delta"></strong></div>
    ${button('peak', t('최대 차이', 'Max gap'), 'targets')}
   </section>
   <p id="ic-blocked" hidden></p>
   <div id="ic-plot"></div>
   ${S.PassageView.markup(t)}
   ${S.RepeatView.markup(t)}
   <div class="ic-seek">
    ${button('play', '', 'play', '', `aria-label="${t('동작 재생', 'Play actions')}"`)}
    <time id="ic-time"></time>
    <input type="range" id="ic-timebar" min="0" max="120" value="0" aria-label="${t('첫 시점부터 경과한 분', 'Elapsed minutes')}">
    <b id="ic-offset"></b>
   </div>
   <div id="ic-amounts" class="ic-row"><span id="ic-intake"></span><span id="ic-dose"></span></div>
   ${S.PassageView.controls(t)}
   ${S.RepeatView.tools(t)}
   <section id="ic-edits">
    <div class="ic-schedule-head">
     <b id="ic-origin"></b>
     <label>${t('나눌 간격', 'Split gap')} <input type="number" min="1" max="119" step="1" id="ic-gap"> ${t('분', 'min')}</label>
     ${button('add', t('섭취 추가', 'Add intake'), 'add')}
    </div>
    <div id="ic-entries"></div>
    <div id="ic-kept"></div>
   </section>
   <section id="ic-past" hidden>
    <div class="ic-record"><div><h3>${t('이전 두 시간', 'Previous two hours')}</h3><p id="ic-source"></p></div><div id="ic-spark"></div></div>
    <label for="ic-series">${t('모두 같은 값 하나 또는 5분 간격 24개 · mg/dL', 'One constant or 24 five-minute values · mg/dL')}</label>
    <textarea id="ic-series" autocomplete="off" rows="2" maxlength="1024" spellcheck="false"></textarea>
    <div class="ic-row">${button('history', t('이력 반영', 'Use readings'), 'check', 'ic-action')}${button('resetHistory', t('전신 이력 복원', 'Restore simulation'), 'reset')}</div>
    <p>${t('오래된 순서로 40~400 사이의 값을 입력하세요. 공백 또는 쉼표로 구분하고 빈 구간은 – 대신 짧은 하이픈(-)으로 표시합니다. 마지막 값을 포함해 최소 18개가 필요합니다.', 'Use values from 40 to 400, oldest first, separated by spaces or commas. Use a hyphen (-) for a missing bin. At least 18 values including the last are required.')}</p>
    <p>${t('이 창의 이력은 새 일정을 불러오거나 창을 닫으면 지워집니다. 전신의 혈당이나 배뇨를 바꾸지 않습니다.', 'This history clears on a new plan or closing. It cannot change body glucose or voids.')}</p>
   </section>
   <section id="ic-update" hidden>
     <h3 id="ic-pivot"></h3>
     <div class="ic-row" id="ic-update-fields">
       <label><span id="ic-when"></span><input type="number" min="40" max="400" step="any" id="ic-reading" placeholder="mg/dL" autocomplete="off"></label>
       ${button('correct', t('값 반영', 'Update'), 'check', 'ic-action')}${button('clear', t('보정 해제', 'Clear'), 'reset')}
     </div>
     <p id="ic-innovation"></p><p id="ic-comment"></p>
   </section>
   <details id="ic-assumptions"><summary>${t('입력 가정과 계수별 변화', 'Assumptions and terms')}</summary><div id="ic-terms"></div><p id="ic-notes"></p>
   <p>${t('점은 5분마다 학습한 시각입니다. 선은 그 사이 계산값, 아래 두 띠는 먹는 시간입니다. 이름과 당류, 식이섬유, GI, 물, 운동, 날씨는 센서 모델에 따로 들어가지 않습니다.', 'Dots mark the trained five-minute grid. Lines include intermediate calculations. Ribbons show intake timing. Food names, sugars, fiber, GI, water, exercise and weather are not separate CGM inputs.')}</p></details>
   </div></div>
   <p id="ic-issue" hidden></p>
   <div class="ic-footer"><p>${t('모의 연구용 · 적용하면 A 일정만 전신에 반영합니다. 실행 취소 가능.', 'Research simulation · Apply replaces the schedule with A only. You can undo it.')}</p>
    ${button('csv', 'CSV', 'cloud')}${button('apply', t('A 일정으로 전신 보기', 'Open A in body'), 'group', 'ic-action')}</div>
  </div>
  <div id="ic-study" hidden>${S.IntakeStudy.markup(t)}</div></div>`;
  }

  function entries(s, l, assumption) {
    const { t, at } = l;
    const fields = labels(t);
    function edit(i, k, v, label, lo, hi, read = false, unit = 'g') {
      const id = 'ic-' + k + '-' + i;
      return `<label>${label}<span><input id="${id}" data-field="${k}" data-i="${i}" type="number" min="${lo}" max="${hi}" step="${unit === 'g' ? 'any' : '1'}" value="${m(v)}" aria-label="${i + 1} · ${label} ${unit}" ${read ? 'readonly' : ''}><i>${unit}</i></span></label>`;
    }
    return (
      s.meals
        .map((e, i) => {
          const recipe = e.items
            ? S.Foods.describe(e.items, t)
            : e.drinkRate
              ? t('탄수화물 음료', 'Carbohydrate drink')
              : t('직접 입력', 'Manual');
          const details = e.items || e.drinkRate || e.sugars != null || e.fiber != null || e.moisture != null;
          const keep = !!(e.items || e.drinkRate);
          const min = t('분', 'm');
          const note = assumption(e.notes, e.kind, l);
          return `<div class="ic-entry">
    <div class="ic-entry-title">
     ${button('jump-' + i, at(s.start, e.at + s.origin), 'clock')}
     <b>${recipe}</b>
     ${button('split-' + i, t('반씩 나누기', 'Split in two'), 'fork')}
     ${button('remove-' + i, '', 'close', '', `aria-label="${i + 1} · ${t('섭취 삭제', 'Remove intake')}"`)}
    </div>
    <div class="ic-fields">
      ${edit(i, 'at', e.at, t('시작 +', 'Start +'), 0, 119, false, min)}
      ${edit(i, 'duration', e.duration, t('소요', 'Duration'), 1, 120, false, min)}
      ${edit(i, 'amount', e.amount, fields[0], 0.1, 360, keep)}
      ${edit(i, 'fat', e.fat ?? 0, fields[1], 0, 90, keep)}
      ${edit(i, 'protein', e.protein ?? 0, fields[2], 0, 120, keep)}
    </div>
    <div class="ic-meta">
     ${e.items?.length === 1 ? edit(i, 'weight', e.items[0].grams, t('식품 무게', 'Food mass'), 1, 2000) : ''}
     <span>${note} ${e.sugars != null ? ' · ' + t('당류 ', 'Sugars ') + m(e.sugars) + ' g' : ''}</span>
     ${details ? button('numeric-' + i, t('세 영양소만 남겨 편집', 'Keep only 3 nutrients'), 'edit') : ''}
    </div></div>`;
        })
        .join('') ||
      `<p>${t('이 시간대에 식사가 없습니다. 문장을 입력하거나 섭취를 추가하세요.', 'No meals in this window. Enter a prompt or add an intake.')}</p>`
    );
  }
  function notice(l, s, v) {
    const { t } = l;
    const min = t('분', ' min');
    let msg = '';
    if (v.warning === 'limit')
      msg = t(
        '학습한 혈당 예측은 숨겼습니다. 두 시간 합계 상한은 탄수화물 150 g, 지방 60 g, 단백질 75 g입니다. 나눠도 합계는 같습니다.',
        'CGM forecast hidden. Two-hour limits are 150 g carbohydrate, 60 g fat and 75 g protein. Splitting preserves the totals.',
      );
    if (v.warning === 'history')
      msg = t(
        '이전 두 시간 값이 범위 밖입니다. 식전 이력에서 입력을 확인하세요.',
        'History out of range. Check the previous two hours in History.',
      );
    if (v.warning === 'empty')
      msg = t('섭취를 입력하면 예상 경로가 표시됩니다.', 'Enter food to see projected paths.');
    let notes = [];
    if (s.suggested)
      notes.push(t('언어모델이 제안한 값이 있습니다.', 'Includes suggestions from the language model.'));
    if (
      s.meals.some(
        (e) =>
          e.fat == null ||
          e.protein == null ||
          (e.items && S.Foods.total(e.items).missing.some((k) => ['fat', 'protein'].includes(k))),
      )
    )
      notes.push(t('알 수 없는 지방과 단백질은 0으로 계산합니다.', 'Unknown fat and protein count as zero.'));
    if (s.meals.some((e) => e.notes.includes('duration')))
      notes.push(
        t(
          '시간 미지정 시 기본 15분 또는 식품 무게로 추정한 시간입니다.',
          'Missing duration uses 15 minutes or a food mass estimate.',
        ),
      );
    if (v.local.some((e) => e.at + e.minutes > 120) || v.against.some((e) => e.at + e.minutes > 120))
      notes.push(
        t(
          '120분 이후 들어오는 양은 다음 구간으로 넘어갑니다.',
          'Input after 120 minutes falls outside this forecast.',
        ),
      );
    if (
      v.local[0]?.at >= 5 ||
      v.local[0]?.grams[0] < 10 ||
      s.kept.some(({ e }) => e.kind === 'meal' && s.origin - e.at > 0 && s.origin - e.at <= 120)
    )
      notes.push(
        t(
          '첫 식사 시각, 양 또는 이전 식사 조건이 학습 구간과 다릅니다.',
          'First timing, amount or prior food is outside the training design.',
        ),
      );
    if (s.mode === 'split')
      notes.push(
        t(
          'B는 첫 식사를 ' + s.interval + min + ' 간격으로 나눕니다. 각 식사 시간은 절반을 분 단위로 올립니다.',
          'B splits the first intake ' + s.interval + min + ' apart. Each half duration rounds up to a minute.',
        ),
      );
    notes.push(
      t(
        '공개 연구는 15분을 가정했습니다. 여기서 속도를 바꿀 때의 차이는 검증 전입니다.',
        'The study assumes 15 minutes. Changes under other speeds are exploratory.',
      ),
    );
    return { msg, notes: notes.join(' ') };
  }
  function error(l, code, fallback) {
    const { t } = l;
    const messages = {
      onlyGlucose: t('시작 혈당과 일정만 입력할 수 있습니다.', 'Use starting glucose and events only.'),
      needMeal: t(
        '새 일정에는 음식을 한 가지 이상 넣어 주세요.',
        'Include at least one meal in the replacement schedule.',
      ),
      history: t(
        '40~400 mg/dL 한 개 또는 24개를 입력하세요. 마지막 값을 포함해 최소 18개가 필요합니다.',
        'Use one or 24 entries in 40–400 mg/dL. At least 18 including the last must be present.',
      ),
      sensorList: t(
        '센서값은 40~400, 누락은 ?로 표시해 1~12칸을 입력하세요.',
        'Use 1–12 CGM values from 40–400, with ? for missing.',
      ),
      reading: t('보정값은 40~400 mg/dL 사이입니다.', 'The correction input must be 40–400 mg/dL.'),
      second: t('두 번째 시작 시점을 5분 이후로 두세요.', 'Set the second start at +5 minutes or later.'),
      offset: t(
        '시작은 0~119분, 간격은 1~119분입니다. 두 번째 섭취도 120분 전에 시작해야 합니다.',
        'Starts use 0–119 min and gaps use 1–119 min. Start the second half before +120.',
      ),
      rounding: t(
        '영양 표시를 반으로 나누면 합계가 달라집니다. 세 영양소만 남겨 편집한 뒤 다시 나누세요.',
        'Halving this label changes rounded totals. Keep only the three nutrients to split exactly.',
      ),
      locked: t(
        '음식 무게를 바꾸거나 세 영양소만 남겨 편집하세요.',
        'Adjust food mass or switch to three nutrients.',
      ),
      overlap: t(
        '섭취 시간이 겹칩니다. 센서 계산은 계속됩니다. 전신에 적용하려면 시작이나 소요 시간을 조정하세요.',
        'Intakes overlap. The sensor paths still work. Adjust the starts or durations to run the body.',
      ),
      time: t(
        '전신의 하루 범위를 넘었습니다. 시작 또는 소요 시간을 줄이세요.',
        'Exceeds the one-day body window. Start earlier or shorten the event.',
      ),
      eating: t('섭취에 걸린 시간을 1~120분 정수로 입력하세요.', 'Use a whole duration from 1 to 120 minutes.'),
    };
    return messages[code] || fallback(code, l);
  }
  S.IntakeView = Object.freeze({
    title,
    markup,
    body,
    entries,
    notice,
    error,
    tabs,
    modes,
    labels,
    button,
    m,
    f,
    signed,
  });
})(globalThis.HWMStudio);
