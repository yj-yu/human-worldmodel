/* Input controls edit local drafts of the actual event schedules.
 * Names and numbers in the view come from validated events. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    W = S.MealWorld;
  const options = (t) => [
    ['amount', t('탄수화물', 'Carbs'), 0.1, 360, 'g'],
    ['sugars', t('당류', 'Sugars'), 0, 360, 'g'],
    ['fiber', t('식이섬유', 'Fiber'), 0, 50, 'g'],
    ['fat', t('지방', 'Fat'), 0, 90, 'g'],
    ['protein', t('단백질', 'Protein'), 0, 120, 'g'],
    ['moisture', t('수분', 'Water'), 0, 1500, 'g'],
    ['at', t('시작', 'Start'), 0, 1439, 'min'],
    ['duration', t('먹는 시간', 'Eating'), 0, 120, 'min'],
    ['gi', t('혈당 지수', 'Glycemic index'), 35, 100, 'GI'],
  ];
  const button = (key, text, attr = '') => `<button type="button" data-mwe="${key}" ${attr}>${text}</button>`;
  const tool = (key, icon, title) => button(key, V.icon(icon, 15), `aria-label="${title}" title="${title}"`);
  function markup({ t }) {
    return `<section id="mw-editor">
      <div class="mw-choice" aria-label="${t('편집할 일정', 'Schedule to edit')}">
       ${['A', 'B'].map((k, j) => button('side' + j, `<i>${k}</i><span><strong id="mw-name-${j}"></strong><small id="mw-detail-${j}"></small></span>${V.icon('edit', 14)}`, `class="mw-lane-${j}"`)).join('')}
      </div>
      <div class="mw-between mw-ed-tools">
       <span id="mw-ed-status"></span><div>
       ${tool('copy', 'copy', t('선택한 일정을 다른 쪽에 복사', 'Copy to the other schedule'))}
       ${tool('swap', 'swap', t('A와 B 맞바꾸기', 'Swap A and B'))}
       ${tool('undo', 'undo', t('편집 취소', 'Undo edit'))}
       ${tool('reset', 'reset', t('처음 비교로', 'Reset comparison'))}</div></div>
      <div id="mw-description"></div>
      <div class="mw-compose">
        <textarea id="mw-sentence" autocomplete="off" rows="2" spellcheck="false" aria-label="${t('일정을 문장으로 입력', 'Describe a schedule')}" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" placeholder="${t('예시 · 바나나 한 개를 먹고 30분 뒤 15분 걷기', 'Try a banana then a 15 min walk after 30 min')}"></textarea>
        <div class="mw-between"><select id="mw-input-mode" aria-label="${t('입력 방식', 'Edit mode')}">
         <option value="replace">${t('전체 일정 교체', 'Replace schedule')}</option>
         <option value="append">${t('지금부터 추가', 'Add from cursor')}</option>
         <option value="branch">${t('상대 일정에 추가', 'Branch from other')}</option>
        </select>${button('enter', `<span id="mw-enter"></span>${V.icon('right', 15)}`)}</div>
      </div>
      <div id="mw-entry-error" role="alert"></div>
      <div class="mw-between">
       <strong>${t('시간순 일정', 'Timeline')}</strong>
       ${button('add', V.icon('add', 14) + t('식사', 'Meal'))}
      </div>
      <div id="mw-list"></div>
      <div id="mw-portion">
       <label for="mw-fraction">${t('식사량 배율', 'Portion scale')}</label>
       <input type="range" id="mw-fraction" min="10" max="200" step="5" value="100">
       <output id="mw-ratio" for="mw-fraction"></output>
      </div>
      <form id="mw-editor-fields">
        <div class="mw-nums">${options(t)
          .map(
            ([key, name, min, max, unit]) =>
              `<label>${name} <small>${unit}</small><input type="number" data-mw-field="${key}" step="${unit === 'min' ? 1 : 'any'}" min="${min}" max="${max}" inputmode="decimal" placeholder="—"></label>`,
          )
          .join('')}</div>
        <div id="mw-field-error" role="alert"></div>
        <div class="mw-between"><span id="mw-unit-note"></span>
         ${button('discard', t('취소', 'Discard'), 'hidden')}<button type="submit">${t('수치 적용', 'Set values')}</button></div>
        <p>${t('시작은 일정의 첫 시각부터 지난 분입니다. 먹는 시간 0은 기본 섭취 분포입니다. 성분을 고치면 식품 연결이 해제됩니다.', 'Start is in minutes from schedule origin. Eating time 0 uses the default intake curve. Editing nutrients detaches the food entry.')}</p>
      </form>
      <div class="mw-apply">
       ${V.btn('meal-apply', t('두 일정을 전신에 적용', 'Apply schedules to both bodies'), V.icon('pair', 17) + t('전신에서 A와 B 비교', 'Compare whole bodies'))}
       <small>${t('일정만 적용합니다. 전신에서 실행 취소 가능', 'Applies schedules only. Undo is available.')}</small>
      </div>
    </section>`;
  }
  function create(host, on, l, ui) {
    const { t, at, eventName, eventLine } = l,
      get = (id) => host.querySelector('#mw-' + id),
      control = (id) => host.querySelector(`[data-mwe="${id}"]`);
    const message = (key, e) => {
      const msg =
        {
          clock: t('두 일정의 시작 시각을 맞춰 주세요.', 'Use the same start for both schedules.'),
          parse: t('구체적인 식사나 활동을 입력하세요.', 'Enter meals or activities.'),
          past: t('현재 시점 이후의 조건을 입력하세요.', 'Enter events from the cursor onward.'),
          time: t('시작 시각과 길이를 24시간 안에 맞춰 주세요.', 'Events must fit within one day.'),
          fiber: t('식이섬유가 총 탄수화물보다 적어야 합니다.', 'Fiber must be less than total carbs.'),
          sugars: t('당류와 식이섬유 합은 탄수화물 이하입니다.', 'Sugars plus fiber cannot exceed carbs.'),
          overlap: t('활동 시각이 겹칩니다.', 'Conflicting event times.'),
          unsupported: t('이 입력은 계산 범위 밖입니다.', 'Outside the model scope.'),
          count: t('조건을 16개까지 넣을 수 있습니다.', 'Up to 16 events per schedule.'),
          empty: t('식사나 활동을 입력하세요.', 'Enter a meal or activity.'),
        }[e?.message] ||
        t(
          '수치와 단위를 확인하세요. 예시 · 탄수화물 45g 지방 5g',
          'Check values and units. Try 45g carbs and 5g fat.',
        );
      get(key + '-error').textContent = msg;
    };
    const initial = ui.drafts();
    let side = 1,
      history = [],
      proposed = ui.scaled,
      first = ui.scaled,
      index = initial.map((d) => W.selected(d.events, ui.time())),
      base = null,
      dragging = false,
      dirty = false,
      invalid = false;
    const current = () => ui.drafts()[side];
    const selection = () => current().events[index[side]];
    const snapshot = () => ({ lanes: ui.drafts(), index: [...index], side, proposed });
    function remember(saved) {
      history.push(saved);
      if (history.length > 40) history.shift();
    }
    function name(e) {
      if (!e) return t('식사 없음', 'No meal');
      if (e.items) return S.Foods.describe(e.items, t);
      if (e.kind === 'meal')
        return (e.drinkRate ? t('음료', 'Drink') : t('탄수화물', 'Carbs')) + ' ' + e.amount + ' g';
      return eventName(e.kind) + ' · ' + eventLine(e);
    }
    function title() {
      ui.drafts().forEach((d, i) => {
        const meals = d.events.filter(W.isSolid),
          e = d.events[index[i]];
        const total = d.events.reduce((s, x) => s + (x.kind === 'meal' ? x.amount : 0), 0);
        const row = control('side' + i);
        row.setAttribute('aria-pressed', String(side === i));
        get('name-' + i).textContent =
          meals.length > 1
            ? meals.length + t('끼', ' meals') + ' · ' + name(e)
            : name(meals[0] || d.events.find((v) => v.kind === 'meal'));
        get('detail-' + i).textContent =
          t('탄수화물 ', 'Carbs ') +
          Number(total.toFixed(2)) +
          ' g  ·  ' +
          d.events.length +
          t('개 조건', ' events');
      });
      control('undo').disabled = !history.length;
      get('ed-status').textContent = (side ? 'B' : 'A') + t(' 일정 편집', ' · Edit');
      get('description').textContent = proposed
        ? t('B는 선택한 한 끼만 절반으로 줄였습니다.', 'B starts with half of one meal.')
        : '';
      get('enter').textContent = side ? t('B에 입력', 'Set B') : t('A에 입력', 'Set A');
    }
    function list() {
      const events = current().events;
      get('list').innerHTML =
        events
          .map((e, i) => ({ e, i }))
          .sort((x, y) => x.e.at - y.e.at)
          .map(({ e, i }) => {
            const label = at(ui.start, e.at) + ' · ' + name(e);
            const active = index[side] === i;
            return `<div class="mw-event">
         ${button('see' + i, `<time>${at(ui.start, e.at)}</time>${V.icon(e.kind, 14)}<span>${name(e)}</span>`, `aria-pressed="${active}" title="${eventLine(e)}"`)}
         ${tool('drop' + i, 'close', t('제거 ', 'Remove ') + label)}
        </div>`;
          })
          .join('') || `<p>${t('조건이 없습니다.', 'No events.')}</p>`;
      const chosen = get('list').querySelector('[aria-pressed=true]');
      if (chosen) get('list').scrollTop = chosen.offsetTop - 5;
    }
    function status() {
      dirty = invalid = false;
      control('discard').hidden = true;
      get('fraction').disabled = false;
      const e = selection();
      const solid = e && W.isSolid(e);
      get('editor-fields').hidden = get('portion').hidden = !solid;
      if (!solid) return;
      for (const input of host.querySelectorAll('[data-mw-field]')) {
        const k = input.dataset.mwField;
        input.required = ['at', 'amount', 'duration', 'gi'].includes(k) || e[k] !== undefined;
        input.value =
          k === 'gi' ? Number((100 * e.gi).toFixed(4)) : k === 'duration' ? e.duration || 0 : (e[k] ?? '');
      }
      get('unit-note').textContent =
        at(ui.start, e.at) + ' · ' + (e.duration ? e.duration + ' min' : t('기본 분포', 'Default'));
    }
    function render() {
      base = current();
      get('entry-error').textContent = get('field-error').textContent = '';
      get('fraction').value = 100;
      get('ratio').textContent = '100%';
      title();
      list();
      status();
    }
    function load(next, at, save = true) {
      const old = snapshot();
      ui.set(next.lanes, at);
      if (save) remember(old);
      side = next.side;
      index = next.index;
      proposed = next.proposed || false;
      render();
    }
    function change(d, i = index[side], time) {
      const next = snapshot();
      next.lanes[side] = d;
      next.index[side] = i;
      next.proposed = false;
      load(next, time);
    }

    function enter() {
      const text = get('sentence').value,
        mode = get('input-mode').value;
      const from = mode === 'replace' ? null : ui.drafts()[mode === 'branch' ? 1 - side : side];
      const after = from ? ui.time() : 0;
      const d = W.enter(text, { start: ui.start, height: ui.person.height }, from, after);
      const added = d.events.slice(from?.events.length || 0);
      const focus =
        added.find((e) => e.kind === 'void')?.at ??
        Math.min(ui.limit(d), added[0].at + (W.isSolid(added[0]) ? 60 : 1));
      change(d, W.selected(d.events, focus), focus);
      get('sentence').value = '';
    }
    function action(k) {
      const d = current();
      const id = Number(k.match(/\d+$/)?.[0]);
      if (k === 'undo') {
        if (history.length) load(history.pop(), undefined, false);
        return;
      }
      if (k === 'reset') {
        load(
          {
            side: 1,
            lanes: initial,
            index: initial.map((d) => W.selected(d.events, ui.initial)),
            proposed: first,
          },
          ui.initial,
        );
        return;
      }
      if (k === 'enter') return enter();
      if (k === 'add') {
        const e = S.Dynamics.makeEvent('meal', Math.min(ui.time(), 1439));
        change(W.update(d, d.events.length, e, ['amount', 'gi']), d.events.length, e.at);
        return;
      }
      if (k === 'swap' || k === 'copy') {
        const next = snapshot();
        next.proposed = false;
        if (k === 'swap') {
          next.lanes.reverse();
          next.index.reverse();
        } else {
          next.lanes[1 - side] = structuredClone(d);
          next.index[1 - side] = index[side];
          next.side = 1 - side;
        }
        load(next);
        return;
      }
      if (k.startsWith('side')) {
        side = id;
        render();
        return;
      }
      if (k.startsWith('drop')) {
        const x = W.update(d, id, null);
        change(x, W.selected(x.events, ui.time()));
        return;
      }
      if (k.startsWith('see')) {
        const e = d.events[id];
        if (W.isSolid(e)) index[side] = id;
        ui.seek(e.at);
        render();
        control(k)?.focus({ preventScroll: true });
      }
    }
    function safe(cmd) {
      get('entry-error').textContent = '';
      if (cmd === 'discard') {
        status();
        get('field-error').textContent = '';
        return;
      }
      if (dirty || invalid) {
        get('field-error').textContent = t(
          '수치를 적용하거나 취소한 뒤 계속하세요.',
          'Set or discard the edited values first.',
        );
        get('editor-fields').querySelector('[type=submit]').focus();
        return;
      }
      if (cmd !== 'enter' && get('sentence').value.trim()) {
        get('entry-error').textContent = t(
          '입력 중인 문장을 적용하거나 비워 주세요.',
          'Submit the draft text or clear it first.',
        );
        get('sentence').focus();
        return;
      }
      try {
        action(cmd);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        message('entry', err);
      }
    }
    on(host, 'click', (e) => {
      const k = e.target.closest('[data-mwe]')?.dataset.mwe;
      if (k) safe(k);
    });
    on(get('sentence'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        safe('enter');
      }
    });
    on(get('editor-fields'), 'input', () => {
      dirty = true;
      control('discard').hidden = false;
      get('fraction').disabled = true;
      get('field-error').textContent = t(
        '수치 적용을 누르면 다시 계산합니다.',
        'Choose Set values to recalculate.',
      );
    });
    on(get('editor-fields'), 'submit', (e) => {
      e.preventDefault();
      const values = {};
      for (const field of host.querySelectorAll('[data-mw-field]')) {
        if (!field.value) continue;
        const k = field.dataset.mwField;
        values[k] = k === 'gi' ? field.valueAsNumber / 100 : field.valueAsNumber;
      }
      try {
        const next = W.edit(current(), index[side], values);
        change(
          next,
          index[side],
          values.at !== selection().at ? Math.min(values.at + 60, ui.limit(next)) : undefined,
        );
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        message('field', err);
      }
    });
    on(get('fraction'), 'input', (e) => {
      const percentage = e.target.valueAsNumber;
      get('ratio').textContent = percentage + '%';
      get('field-error').textContent = '';
      try {
        const d = W.portion(base, index[side], percentage / 100);
        const old = snapshot(),
          next = ui.drafts();
        next[side] = d;
        ui.set(next, undefined, true);
        if (!dragging) remember(old);
        dragging = true;
        proposed = false;
        title();
        list();
        status();
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        message('field', err);
        invalid = true;
      }
    });
    on(get('fraction'), 'change', () => {
      dragging = false;
      if (invalid) {
        const msg = get('field-error').textContent;
        render();
        get('field-error').textContent = msg + ' ' + t('직전 값으로 복구했습니다.', 'Kept the previous values.');
      }
    });
    render();
    return {
      replace(lanes, time) {
        if (!this.ready()) return;
        const index = lanes.map((d) => W.selected(d.events, time));
        load({ lanes, index, side: 1, proposed: false }, time);
      },
      ready() {
        if (dirty || invalid) {
          get('field-error').textContent = t('편집한 수치를 먼저 적용하세요.', 'Set the edited values first.');
          get('editor-fields').querySelector('[type=submit]').focus();
          return false;
        }
        if (get('sentence').value.trim()) {
          get('entry-error').textContent = t(
            '입력 중인 문장을 적용하거나 비워 주세요.',
            'Submit the draft text or clear it first.',
          );
          get('sentence').focus();
          return false;
        }
        return true;
      },
    };
  }
  S.MealEditor = Object.freeze({ markup, create });
})(globalThis);
