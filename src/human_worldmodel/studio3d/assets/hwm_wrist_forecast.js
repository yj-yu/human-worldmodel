/* One local forecast revision with explicit input masks. Closing
 * discards the complete history, even when a file is still loading. */
(function (S) {
  'use strict';
  const M = S.WristModel,
    W = S.WristWorld,
    V = S.WristView;
  function create(dialog, st, request, { analyze, save }) {
    const { l } = st,
      { t } = l;
    const root = dialog.querySelector('#wfc-root');
    const $ = (k) => (k === 'root' ? root : root.querySelector('#wfc-' + k)),
      button = (k) => root.querySelector('[data-wfc="' + k + '"]');
    const controller = new AbortController();
    const on = (el, name, fn) => el.addEventListener(name, fn, { signal: controller.signal });
    const set = (k, v) => {
      $(k).textContent = v;
    };
    const mark = (k, value) => button(k).setAttribute('aria-pressed', String(value));
    const model = S.WristData.model;
    const source = st.result.current;
    // A bare meal-clock link can use the current plan's first recorded
    // meal. A typed plan always begins at the user's current position.
    const mealMode = (mode) => mode === 'clock' || mode === 'future';
    const loadedStart =
      mealMode(request.mode) &&
      !request.text &&
      !source.events.some((e) => e.kind === 'meal' && e.at >= st.minute && e.at < st.minute + 60)
        ? source.events
            .filter((e) => e.kind === 'meal' && e.at >= 0 && e.at <= source.n)
            .map((e) => e.at)
            .sort((a, b) => a - b)[0]
        : null;
    const at = Number.isInteger(request.at) ? request.at : (loadedStart ?? st.minute);
    const original = W.history(source, at).values;
    const session = S.WristSession.create(source, at, M.create(model), analyze);
    const names = V.names(t),
      doses = V.doses(t);
    let choice = null;
    let tab = 0,
      signal = 1,
      tick = 2,
      past = null,
      useA = true,
      playing = null,
      disposed = false,
      wide = false,
      serial = 0;
    const renderer = S.WristStage.create($('stage'));
    const read = () => ({ state: session.state(), signal, tick, past });
    const graph = S.WristPlot.plot($('graph'), l, { read, on, cursor, edit });
    const point = (v) => V.minute(v, t);
    const fmt = (v, j = signal) => V.format(v, j);
    const unit = () => M.units[signal];
    function message(value, error = false) {
      $('message').hidden = !value;
      $('message').classList.toggle('wfc-error', error);
      set('message', value || '');
    }
    function stop() {
      if (playing === null) return;
      clearInterval(playing);
      playing = null;
      mark('play', false);
      button('play').innerHTML = S.WorldView.icon('play', 17);
      button('play').setAttribute('aria-label', button('play').title);
    }
    function fail(e) {
      if (disposed) return;
      stop();
      const range = t('입력 범위를 확인하세요.', 'Check accepted ranges.');
      const msg = {
        paired: t(
          '식사 시계와 미래 일지 비교에는 12개 구간의 혈당과 맥박이 필요합니다. 기록에서 누락값을 확인하세요.',
          'The meal clock and log comparison need 12 glucose and pulse readings. Check the Inputs tab.',
        ),
        size: t('8,192바이트 이하의 CSV를 선택하세요.', 'Choose a CSV up to 8,192 bytes.'),
        header: t('빈 양식의 첫 줄과 열 순서를 유지하세요.', 'Keep the CSV template header and column order.'),
        rows: t('양식에 맞춰 12개 행을 입력하세요.', 'Use 12 rows with the supplied headings.'),
        offset: t(
          '첫 열에 −55분부터 0분까지 5분 간격을 유지하세요.',
          'Keep five-minute steps from −55 to 0 in the first column.',
        ),
        bounds:
          range +
          ' ' +
          names.map((v, i) => v + ' ' + M.lower[i] + '–' + M.upper[i] + ' ' + M.units[i]).join(' · '),
        grams: t(
          '한 가지 이상은 0보다 커야 합니다. 탄수화물은 0–500 g, 지방과 단백질은 0–300 g까지 입력하세요.',
          'Enter at least one positive amount. Use 0–500 g of carbs and 0–300 g each of fat and protein.',
        ),
        pulse: t(
          '공백 전에 읽을 맥박이 없습니다. 공백을 줄이거나 더 이른 맥박을 넣으세요.',
          'No earlier pulse left. Shorten the gap or add an earlier reading.',
        ),
        meal: t(
          '이 모델에서 행동은 식사만 반영됩니다. 먹을 음식이나 이전 센서값을 입력하세요.',
          'Only food is an action in this model. Enter a meal or preceding sensor levels.',
        ),
        horizon: t(
          '현재부터 60분이 되기 전에 시작하는 식사를 넣으세요.',
          'Schedule a meal starting before the next 60 minutes elapse.',
        ),
        navigation: t(
          '기준 시각은 그대로 두고 다음 한 시간에 먹을 음식을 적으세요.',
          'Keep the current origin and enter food for the next hour.',
        ),
      };
      message(
        Object.hasOwn(msg, e.message)
          ? msg[e.message]
          : t(
              '입력을 해석하지 못했습니다. 이전 예측을 유지했습니다.',
              'Could not read that input. The previous forecast is unchanged.',
            ),
        true,
      );
      sync();
    }
    function paint() {
      if (disposed || tab !== 0) return;
      const s = session.state();
      if (s.mode === 'clock') signal = 0;
      root.style.setProperty('--wfc-tone', S.WristStage.colors[signal]);
      const target = (useA ? s.a : s.b).values;
      const a = s.a.values[tick][signal],
        b = s.b.values[tick][signal],
        delta = a - b;
      if (s.mode === 'clock') S.MealClockView.render($, s, tick, t);
      else
        for (let j = 0; j < 4; j++) {
          set('level' + j, fmt(target[tick][j], j));
          mark('axis' + j, j === signal);
        }
      const stamp = point(5 * (tick + 1));
      mark('sourceA', useA);
      mark('sourceB', !useA);
      set('pin', useA ? 'A' : 'B');
      const when = s.source === 'simulation' ? l.at(source.start, at + (tick + 1) * 5) : stamp;
      set('device', names[signal] + ' · ' + when);
      const flags = [];
      if (signal === 0 && (!s.a.count[0] || !s.b.count[0]))
        flags.push(
          t(
            '혈당 이력 없이 계산한 경로가 있습니다. 이 조건의 혈당 오차는 검증되지 않았습니다.',
            'A trace lacks glucose history. Glucose error under this condition has not been tested.',
          ),
        );
      if (s.a.clipped[tick][signal] || s.b.clipped[tick][signal])
        flags.push(
          t(
            '이 시각의 값을 모형의 출력 범위로 제한했습니다.',
            'A forecast at this time was clipped to the model bounds.',
          ),
        );
      if (s.policy.diary && (s.log.limits.length || s.other.limits.length))
        flags.push(
          t(
            '식사량이 모델 한도를 넘어 5분당 탄수화물 150 g, 지방 60 g, 단백질 75 g까지만 반영합니다.',
            'Meal inputs capped per five minutes at 150 g carbs, 60 g fat and 75 g protein.',
          ),
        );
      $('bound').hidden = !flags.length;
      set('bound', flags.join(' '));
      set('point', stamp);
      set('a', 'A ' + fmt(a));
      set('b', 'B ' + fmt(b));
      set('diff', 'A−B  ' + V.signed(delta, signal) + ' ' + unit());
      $('tick').value = String(tick);
      $('tick').setAttribute('aria-valuetext', stamp);
      $('graph').setAttribute('aria-description', stamp + ' · A ' + fmt(a) + ', B ' + fmt(b) + ' ' + unit());
      for (const v of [15, 30, 60]) mark('go' + v, tick + 1 === v / 5);
      if (past === null) {
        set(
          'history-note',
          t(
            '● 반영   ○ 가림   ▼ 식사 시작   ·   과거 점을 위아래로 끌어 보세요.',
            '● Used in A   ○ Hidden   ▼ Meal start   ·   Drag past dots vertically.',
          ),
        );
      } else {
        const sample = s.history[past][signal];
        const seen = ['a', 'b']
          .filter((k) => s[k].observed[past][signal] !== null)
          .join(' · ')
          .toUpperCase();
        set(
          'history-note',
          point(W.offset(past)) +
            ' · ' +
            names[signal] +
            ' ' +
            (sample === null
              ? t('결측', 'Missing')
              : fmt(sample) +
                ' ' +
                unit() +
                (seen
                  ? ' · ' + seen + t('에 반영', ' observed')
                  : t(' · 두 조건 모두 가림', ' · Hidden in both'))),
        );
      }
      graph.draw();
      renderer.update({ tick, signal, values: target });
    }
    function cursor(next, index, keep = false) {
      if (!keep) stop();
      if (next !== null) tick = next;
      past = index;
      paint();
    }
    function play() {
      if (playing !== null) return stop();
      mark('play', true);
      button('play').innerHTML = S.WorldView.icon('pause', 17);
      button('play').setAttribute('aria-label', t('일시 정지', 'Pause'));
      cursor(tick === 11 ? 0 : tick, null, true);
      playing = setInterval(() => {
        if (document.hidden || disposed || tab !== 0 || tick === 11) return stop();
        cursor(tick + 1, null, true);
        if (tick === 11) stop();
      }, 665);
    }
    function fillBox() {
      const j = +$('signal').value;
      const el = $('value'),
        s = session.state();
      el.min = M.lower[j];
      el.max = M.upper[j];
      el.value = fmt(s.history.findLast((r) => r[j] !== null)?.[j] ?? [110, 75, 32, 0.82][j], j);
      el.title = names[j] + ' ' + M.lower[j] + '–' + M.upper[j] + ' ' + M.units[j];
    }
    const grams = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    function mealBox() {
      const q = session.state().log.items[M.bins + Number($('bin').value)];
      M.axes.forEach((k, i) => {
        $('grams' + i).value = String(q[k] ?? 0);
      });
      button('drop').disabled = !q.meal;
    }
    function mealText(row) {
      return (
        point(row.minute) + ' · ' + M.axes.map((key, i) => doses[i] + ' ' + grams(row[key]) + ' g').join(' / ')
      );
    }
    function editTable() {
      const state = session.state();
      for (let i = 0; i < 12; i++)
        for (let j = 0; j < 4; j++) {
          const el = $('x-' + i + '-' + j);
          const value = state.history[i][j];
          const digits = [1, 1, 2, 3][j];
          const text = value === null ? '' : String(+value.toFixed(digits));
          // Never silently round a value from a file or a manual edit.
          el.value = state.source === 'csv' || original[i][j] !== value ? String(value ?? '') : text;
          el.classList.toggle('wfc-hidden', !M.visible(i, j, state.policy));
        }
      const list = $('list');
      list.replaceChildren();
      for (const row of state.log.meals) {
        const past = row.minute < 0;
        const label = document.createElement(past ? 'p' : 'button');
        if (!past) {
          label.type = 'button';
          label.dataset.wfc = 'bin' + row.minute / 5;
        }
        label.textContent = mealText(row);
        list.append(label);
      }
      if (!state.log.meals.length) list.textContent = t('식사 기록이 없습니다.', 'No food log.');
      mealBox();
    }
    function notices(s) {
      const list = $('alert'),
        { log, other, policy, mode } = s;
      const notes = S.MealClockView.limits(s, t);
      if (s.identical && !(s.mode === 'clock' && s.clock.first === -1))
        notes.push(
          t(
            '두 조건의 예측값이 같습니다. 모델이 읽을 수 있는 차이가 있는지 확인하세요.',
            'The two forecasts coincide. Check for an available input that differs.',
          ),
        );
      if (s.suggested)
        notes.push(
          t(
            '문장 유사도로 해석한 식사를 포함합니다. 영양소 및 시각을 확인하세요.',
            'Includes a semantic match. Check nutrients and times.',
          ),
        );
      if (s.notes.length)
        notes.push(
          t(
            '문장에서 지정하지 않은 값은 추정했습니다. 기록과 식사에서 확인하세요.',
            'Some inputs were inferred. Check the Inputs tab.',
          ),
        );
      if (mode === 'plan' && !log.meals.some((q) => q.minute >= 0))
        notes.push(
          t(
            '앞으로 먹을 식사를 추가하면 계획의 차이를 볼 수 있습니다.',
            'Add a future meal to compare planned portions.',
          ),
        );
      if (policy.diary) {
        for (const [name, r] of [
          ['A', log],
          ['B', other],
        ]) {
          if (name === 'B' && other === log) continue;
          if (!r.limits.length) continue;
          notes.push(
            name +
              ' · ' +
              t('입력 제한 ', 'Input limit ') +
              r.limits
                .map(
                  (row) =>
                    point(row.minute) +
                    ' ' +
                    doses[M.axes.indexOf(row.key)] +
                    ' ' +
                    grams(row.amount) +
                    ' → ' +
                    row.max +
                    ' g',
                )
                .join(' · '),
          );
        }
        if (log.defaults)
          notes.push(
            t(
              '식사의 빠진 지방과 단백질은 0 g으로 가정했습니다.',
              'Absent fat or protein entries were set to 0 g.',
            ),
          );
      }
      if (log.ignored.length)
        notes.push(
          t('이 모델이 입력으로 받지 않는 행동 · ', 'Not supplied as actions · ') +
            log.ignored.map((v) => l.eventName(v)).join(', '),
        );
      if (log.outside)
        notes.push(t('한 시간 이후 일정 ', 'Events outside forecast window · ') + log.outside + t('개 제외', ''));
      const clips = [s.a, s.b].map((r) => r.clipped.flat().filter(Boolean).length);
      if (clips.some(Boolean))
        notes.push(t('출력 범위에 맞춘 값', 'Outputs clipped to bounds') + ' · A ' + clips[0] + ', B ' + clips[1]);
      if (!s.a.count[0] || !s.b.count[0])
        notes.push(
          t(
            '혈당 이력이 없는 경로의 혈당 예측은 별도로 검증하지 않았습니다.',
            'Glucose forecasts without glucose history have no separate validation.',
          ),
        );
      if (policy.gap !== 0 && policy.gap !== 6)
        notes.push(t('공백은 0분과 30분만 학습했습니다.', 'Only zero and 30-minute gaps were trained.'));
      list.replaceChildren(
        ...notes.map((text) => {
          const li = document.createElement('li');
          li.textContent = text;
          return li;
        }),
      );
      list.hidden = !notes.length;
      const details = [];
      if (s.source === 'simulation') {
        details.push(t('전신 모의값', 'Body simulation'));
        if (s.held)
          details.push(t('시작 전 ' + s.held + '분은 기준값', s.held + ' min before start use baseline'));
      } else
        details.push(t('불러온 상대 시각 · 전신 일정 제외', 'Imported relative clock · Body schedule cleared'));
      const assumed = names.filter((_, i) => s.assumed[i]);
      if (assumed.length) details.push(t('가정한 항목 ', 'Assumed ') + assumed.join(', '));
      if (s.edited.some(Boolean)) details.push(t('직접 수정 포함', 'Manual edits'));
      set(
        'limits',
        details.join(' · ') +
          t(
            '. 온도 32 °C와 전도도 0.82 µS는 전신에서 열 때 쓰는 가정입니다.',
            '. The simulated history starts with assumed temperature 32 °C and conductance 0.82 µS.',
          ),
      );
    }

    function sync() {
      const s = session.state(),
        { mode, policy } = s;
      S.MealClockView.sync($, s, t);
      if (mode === 'clock') signal = 0;
      $('mode').value = mode;
      $('gap').value = String(policy.gap);
      $('gap').options[0].disabled = mode === 'gap';
      $('skin').value = policy.skin;
      $('skin').options[1].disabled = mode === 'skin';
      $('glucose').checked = policy.glucose;
      $('glucose').disabled = mode === 'glucose';
      $('diary').checked = policy.diary;
      $('diary').disabled = mode === 'food' || mode === 'plan';
      $('dose').hidden = mode !== 'plan';
      $('portion').value = String(s.portion);
      set('percent', s.portion + '%');
      const base =
        s.source === 'csv' ? t('로컬 CSV', 'Local CSV') : t('전신', 'Body') + ' ' + l.at(source.start, at);
      set('origin', base + ' · ' + t('이전 60분 → 이후 60분', 'Past 60 → next 60 min'));
      const food = s.log.meals.filter((x) => x.minute >= 0);
      const count = food.length;
      const gramsOf = (items) =>
        M.axes.map((k, i) => doses[i] + ' ' + grams(items.reduce((z, x) => z + x[k], 0)) + ' g').join(' · ');
      const first =
        ['clock', 'future', 'plan'].includes(mode) && count
          ? t('계획 A ', 'Plan A ') + food.map((x) => point(x.minute)).join(', ') + ' · ' + gramsOf(food)
          : '';
      const description = {
        skin: t(
          'A는 선택한 피부 신호를 읽습니다. B는 손목 온도와 전도도를 모두 가립니다.',
          'A receives the selected wrist signals. B masks both temperature and conductance.',
        ),
        glucose: t(
          'A만 과거의 혈당을 받습니다. 다른 이력과 식사 조건은 같습니다.',
          'Only A receives prior glucose. The other history and food settings stay the same.',
        ),
        gap: t(
          'B가 A에서 가린 최근 맥박을 읽습니다. 파일에 빠진 값은 복원되지 않습니다.',
          'B restores the recent pulse hidden in A. Missing file readings stay missing.',
        ),
        food: t(
          'A만 과거와 미래의 식사 일지를 받습니다. B는 식사 여부를 알 수 없습니다.',
          'Only A sees past and future food logs. B has no information on whether meals occurred.',
        ),
        plan: first
          ? first +
            ' / B · ' +
            (s.portion
              ? gramsOf(s.other.meals.filter((x) => x.minute >= 0))
              : t('예정된 식사 없음', 'No planned meals'))
          : t('같은 이력에서 앞으로 먹을 양만 바꿉니다.', 'Change only future portions, with the same past.'),
      };
      set(
        'summary',
        ['clock', 'future'].includes(mode) ? S.MealClockView.description(s, t, first) : description[mode],
      );
      set(
        'in',
        t('A가 읽은 구간 수', 'Bins read by A') + ' · ' + names.map((k, j) => k + ' ' + s.a.count[j]).join(' / '),
      );
      notices(s);
      if (tab === 1) editTable();
      paint();
    }
    function study() {
      choice = S.MealClockStudy.fill($, t);
      if (choice) return;
      S.WristEvidence.fill($('study'), t, S.WristData, $('cohort').value, +$('horizon').value, $('compare'));
    }
    function open(next, top = true) {
      stop();
      tab = next;
      root.dataset.page = String(tab);
      for (let i = 0; i < 3; i++) mark('tab' + i, i === tab);
      $('live').hidden = tab === 2;
      $('results').hidden = tab !== 2;
      $('preview').hidden = tab !== 0;
      $('edit').hidden = tab !== 1;
      if (tab === 1) $('bound').hidden = true;
      button('clear').hidden = button('save').hidden = tab === 2;
      if (tab === 2) study();
      else if (tab === 1) {
        sync();
        fillBox();
      } else {
        sync();
        renderer.render();
      }
      if (top) dialog.querySelector('.w-dialog-body').scrollTop = 0;
    }
    function change(fn, notice) {
      serial++;
      try {
        stop();
        const s = fn();
        if (!s) return;
        message(notice || '');
        sync();
      } catch (e) {
        fail(e);
      }
    }
    function edit(i, j, v, all = false) {
      past = i;
      change(() => session.edit(i, j, v, all));
    }
    async function apply(text) {
      const token = ++serial;
      stop();
      message(t('입력을 해석하는 중…', 'Reading plan…'));
      try {
        const state = await session.prompt(text);
        if (!state || disposed || token !== serial) return;
        signal = ['clock', 'plan', 'future'].includes(state.mode) ? 0 : signal;
        tick = 2;
        past = null;
        useA = true;
        message(
          state.suggested
            ? t(
                '유사한 표현을 사용했습니다. 식사량과 시각을 확인하세요.',
                'Matched similar text. Check portions and times.',
              )
            : t(
                '지정한 센서값은 이전 12개 구간에 적용합니다. 새 식사를 적으면 이후 식사 일정을 교체합니다.',
                'Specified levels apply to all 12 past bins. A new food plan replaces future meals.',
              ),
        );
        open(0);
      } catch (e) {
        if (token === serial) fail(e);
      }
    }
    async function load(file) {
      const token = ++serial;
      stop();
      if (!file) return;
      try {
        const previous = session.state().mode;
        const s = await session.load(file);
        if (!s || disposed || token !== serial) return;
        $('line').value = '';
        tick = 2;
        past = null;
        useA = true;
        signal = mealMode(s.mode) ? 0 : 1;
        message(
          t(
            '12행을 읽었습니다. 이 실험에서 전신 이력과 일정을 비웠습니다.',
            'Read 12 rows. Cleared simulated inputs and meals for this experiment.',
          ) +
            (mealMode(previous) && !mealMode(s.mode)
              ? t(
                  ' 혈당 또는 맥박이 빠져서 피부 신호 비교로 전환했습니다.',
                  ' Missing glucose or pulse. Switched to skin comparison.',
                )
              : ''),
        );
        open(0);
      } catch (e) {
        if (token === serial) fail(e);
      }
    }
    function exportCSV(template) {
      const value = template ? W.template() : session.csv();
      save(
        new Blob([value], { type: 'text/csv;charset=utf-8' }),
        template ? 'wrist-input.csv' : session.state().mode === 'clock' ? 'meal-clock.csv' : 'wrist-forecast.csv',
      );
    }
    function camera(enabled) {
      wide = enabled;
      mark('hand', wide);
      renderer.set({ wide, zoom: 1 });
    }
    on($('line'), 'input', () => {
      serial++;
      session.cancelPending();
      message('');
    });
    on($('line'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        apply($('line').value);
      }
    });
    on(root, 'click', (e) => {
      const node = e.target.closest('[data-wfc]');
      if (!node) return;
      const key = node.dataset.wfc;
      if (key.startsWith('tab')) return open(+key.slice(3));
      if (key.startsWith('go')) return cursor(+key.slice(2) / 5 - 1, null);
      if (key.startsWith('axis')) {
        signal = +key.slice(4);
        past = null;
        return paint();
      }
      if (key.startsWith('bin')) {
        $('bin').value = key.slice(3);
        mealBox();
        return $('grams0').focus();
      }
      if (key === 'sourceA' || key === 'sourceB') {
        useA = key === 'sourceA';
        paint();
      }
      if (key === 'play') play();
      if (key === 'back') open(0);
      if (key === 'audit') {
        S.MealClockStudy.preset($, session.state().mode === 'clock' ? 'clock' : 'meal');
        open(2);
        return;
      }
      if (key === 'preset') {
        S.MealClockStudy.preset($, $('study-picker').value);
        study();
        return;
      }
      if (key === 'reuse' && choice) {
        serial++;
        stop();
        session.cancelPending();
        try {
          const curr = session.configure(choice.replay);
          signal = choice.replay.mode === 'skin' ? 1 : 0;
          const start = curr.clock?.first ?? -1;
          tick =
            choice.tick ?? (start >= 0 && choice.shift !== undefined ? Math.min(11, start + choice.shift) : 5);
          past = null;
          useA = true;
          message(
            t(
              '같은 비교 방법을 내 이력에 적용했습니다. 식사 시각과 양은 아래에서 바꿀 수 있습니다.',
              'Applied the comparison settings to your history. Your meal times and portions are unchanged.',
            ),
          );
          open(0);
        } catch (e) {
          open(0);
          fail(e);
        }
        return;
      }
      if (key === 'primary') {
        $('cohort').value = 'exam';
        $('horizon').value = '15';
        $('compare').selectedIndex = 0;
        study();
      }
      if (key === 'try') {
        const setup = S.WristEvidence.setup($('cohort').value, $('compare').value, t);
        serial++;
        stop();
        session.cancelPending();
        try {
          session.configure(setup);
          signal = setup.policy.glucose ? 0 : 1;
          tick = Number($('horizon').value) / 5 - 1;
          past = null;
          useA = true;
          message(
            t(
              '내 이력에 공개할 입력과 시점만 적용했습니다. 연구 대상자의 기록은 사용하지 않습니다.',
              'Applied input settings and horizon to this history. No study recordings are loaded.',
            ),
          );
          open(0);
        } catch (e) {
          open(0);
          fail(e);
        }
        return;
      }
      if (key === 'meals' || key === 'history') {
        open(1);
        const el = key === 'meals' ? $('bin') : $('x-' + (past ?? 11) + '-' + signal);
        el.scrollIntoView({ block: 'center' });
        el.focus({ preventScroll: true });
      }
      if (key === 'load') $('csv').click();
      if (key === 'template' || key === 'save') exportCSV(key === 'template');
      if (key === 'apply') apply($('line').value);
      if (key === 'clear') {
        $('line').value = '';
        $('bin').value = '0';
        tick = 2;
        past = null;
        useA = true;
        const mode = session.state().mode;
        signal = mealMode(mode) ? 0 : 1;
        renderer.reset();
        camera(false);
        change(() => {
          const base = session.reset();
          return mealMode(mode) ? session.configure({ mode }) : base;
        });
        open(0);
      }
      if (key === 'out' || key === 'in') renderer.zoom(key === 'out' ? 0.82 : 1.22);
      if (key === 'hand') camera(!wide);
      if (key === 'home') {
        renderer.reset();
        camera(false);
      }
      if (key === 'fill') {
        const j = +$('signal').value;
        signal = j;
        edit(11, j, $('value').valueAsNumber, true);
      }
      if (key === 'add' || key === 'drop') {
        const grams = M.axes.map((_, j) => $('grams' + j).valueAsNumber);
        change(
          () => session.meal(+$('bin').value, key === 'add' ? grams : null),
          t('이 실험의 식사 기록을 바꿨습니다.', 'Updated this experiment’s meal log.'),
        );
        signal = 0;
      }
    });
    on($('stage'), 'dblclick', () => camera(false));
    on($('stage'), 'keydown', (e) => {
      if (e.key === '0') camera(false);
    });
    on($('tick'), 'input', () => cursor(+$('tick').value, null));
    on($('portion'), 'input', () => change(() => session.configure({ portion: +$('portion').value })));
    on($('mode'), 'change', () => {
      const next = $('mode').value;
      if (next === 'clock' || next === 'future') signal = 0;
      change(() => session.configure({ mode: next }));
    });
    on($('against'), 'change', () => change(() => session.configure({ against: $('against').value })));
    on($('report'), 'change', () => change(() => session.configure({ report: $('report').value })));
    on($('custom'), 'input', () => change(() => session.configure({ custom: +$('custom').value })));
    on($('first'), 'input', () => change(() => session.shift(+$('first').value)));
    for (const id of S.MealClockStudy.keys) on($(id), 'change', study);
    for (const k of ['skin', 'gap', 'glucose', 'diary']) {
      on($(k), 'change', () =>
        change(() =>
          session.configure({
            policy: {
              [k]: k === 'gap' ? +$(k).value : k === 'skin' ? $(k).value : $(k).checked,
            },
          }),
        ),
      );
    }
    for (const key of ['cohort', 'horizon', 'compare']) on($(key), 'change', study);
    on($('bin'), 'change', mealBox);
    on($('signal'), 'change', fillBox);
    on($('csv'), 'change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      load(file);
    });
    on($('edit'), 'change', (e) => {
      const el = e.target;
      if (!el.dataset.hist) return;
      const [i, j] = el.dataset.hist.split(',').map(Number);
      const value = el.value === '' && !el.validity.badInput ? null : el.valueAsNumber;
      edit(i, j, value);
    });
    S.MealClockStudy.preset($, request.study);
    if (mealMode(request.mode)) {
      signal = 0;
      try {
        session.configure({ mode: request.mode });
        if (loadedStart != null && at !== st.minute)
          message(
            t(
              '전신 일정의 첫 식사부터 봅니다. 전신 시각은 그대로입니다.',
              'Showing the first meal in the body schedule. The main time is unchanged.',
            ),
          );
      } catch (e) {
        fail(e);
      }
    }
    open(request.evidence ? 2 : 0);
    if (request.text) {
      $('line').value = request.text;
      apply(request.text);
    }
    return {
      dispose() {
        disposed = true;
        serial++;
        controller.abort();
        stop();
        graph.dispose();
        renderer.dispose();
        session.dispose();
      },
    };
  }
  S.WristForecast = Object.freeze({ create });
})(globalThis.HWMStudio);
