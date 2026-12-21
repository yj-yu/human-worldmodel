/* Local-only event log editor. User-supplied keys remain in a private
 * array. Labels are generated from validated times and numeric fields. */
(function (S) {
  'use strict';
  const V = S.TimelineView;
  function create(root, l, session, ui, signal) {
    const { t, at } = l,
      $ = (id) => root.querySelector('#tl-' + id);
    const btn = (k) => root.querySelector('[data-ic="' + k + '"]');
    const value = (k) => ($(k).value === '' ? null : $(k).valueAsNumber);
    const set = (id, value) => {
      $(id).textContent = value;
    };
    const check = S.TimelineLanguage.check;
    let keys = [],
      pending = null,
      loading = 0;
    function field(key) {
      const v = value(key);
      check(Number.isFinite(v), 'interval');
      return v;
    }
    function arrival() {
      const v = session.review();
      if (!v) return;
      const when = v.clock + (value('elapsed') || 0),
        age = value('age') || 0;
      set(
        'arriving',
        t('수신 ', 'Receipt ') +
          at(v.stream.start, when) +
          '  ·  ' +
          t('측정 ', 'Reading ') +
          (when - age < 5 ? '—' : at(v.stream.start, when - age)),
      );
    }
    function edit() {
      const v = session.review(),
        key = keys[Number($('which').value)];
      const e = v.stream.actions.get(key);
      $('kind').value = e?.kind ?? 'meal';
      $('begin').value = e?.start ?? v.clock;
      $('length').value = e?.duration ?? 15;
      $('carbs').value = e?.carbs ?? 25;
      $('fat').value = e?.fat ?? 0;
      $('protein').value = e?.protein ?? 0;
      $('meal').hidden = $('kind').value !== 'meal';
      btn('remove').disabled = !e;
    }
    function render(key, rows = true) {
      const v = session.review();
      if (!v) return;
      const { stream, clock, plan } = v,
        origin = stream.start;
      const time = (k) => at(origin, k);
      btn('undo').disabled = !session.canUndo();
      set('when', time(clock) + '  ·  +' + clock + V.min(t));
      const diaries = stream.diary
        .map((ok, i) => [t('식사', 'Food'), t('활동', 'Activity')][i] + (ok ? ' ✓' : ' —'))
        .join(' · ');
      set(
        'flags',
        t('시작 ', 'Origin ') +
          time(0) +
          '  ·  ' +
          diaries +
          '  ·  ' +
          t('행동 ', 'Actions ') +
          stream.actions.size,
      );
      $('future').checked = plan;
      const { counts, receipts, records } = V.scores(stream, l, key);
      $('counts').innerHTML = counts;
      $('receipts').innerHTML = receipts;
      $('log').innerHTML = records || '—';
      set(
        'contrast',
        v.comparison === 'change'
          ? t(
              'A는 이번 입력 후, B는 입력 직전의 예측입니다. 두 경로의 시각과 계획 제공 조건이 같습니다.',
              'A follows this update. B is the forecast immediately before it at the same clock and plan setting.',
            )
          : v.b
            ? t(
                'A는 현재 미리보기, B는 같은 목표 시각에 대해 예전에 낸 예측입니다.',
                'A is a preview. B is a previous forecast for the same target time.',
              ) +
              '  ·  #' +
              v.b.serial +
              ' · ' +
              time(v.b.at)
            : t(
                'A는 현재 상태의 미리보기입니다. 기록하고 발행을 누르면 이력이 쌓입니다.',
                'A previews the current state. Record and issue to archive a forecast.',
              ),
      );
      if (rows) {
        const list = [...stream.actions].sort(([, a], [, b]) => a.start - b.start);
        keys = list.map(([k]) => k);
        $('which').innerHTML =
          `<option value="-1">${t('새 행동', 'New action')}</option>` +
          list
            .map(
              ([, event], i) =>
                `<option value="${i}">${i + 1} · +${event.start} · ${V.eventLine(l, event)}</option>`,
            )
            .join('');
        $('elapsed').value = 0;
        $('age').value = 0;
        $('g').value = $('p').value = $('report').value = '';
        arrival();
        edit();
      }
    }
    function cancel() {
      pending = null;
      loading++;
      $('replace').hidden = true;
      $('blank-fields').hidden = true;
    }
    function replace(callback) {
      if (!session.review()) {
        callback();
        cancel();
        ui.open();
        return;
      }
      pending = callback;
      $('replace').hidden = false;
      set(
        'replace-note',
        t(
          '기록을 교체하면 지금 기록이 이 창에서 지워집니다. 필요하면 먼저 아래에서 저장하세요.',
          'Replacing clears the open journal. Save it below first if you want a copy.',
        ),
      );
      btn('accept').focus();
    }
    async function file(e) {
      e.stopPropagation();
      const raw = $('file').files[0];
      $('file').value = '';
      if (!raw) return;
      const id = ++loading;
      try {
        if (raw.size > 8000000) throw new Error('large');
        const data = await raw.text();
        if (signal.aborted || id !== loading) return;
        replace(() => session.restore(data));
      } catch (error) {
        if (!signal.aborted && id === loading) ui.warn(error.message);
      }
    }
    function command(what) {
      if (what === 'import') {
        cancel();
        $('file').click();
        return;
      }
      if (what === 'blank') {
        cancel();
        $('blank-fields').hidden = false;
        $('first').focus();
        return;
      }
      if (what === 'accept') {
        if (pending) {
          const job = pending;
          cancel();
          job();
          ui.open();
        }
        return;
      }
      if (what === 'cancel') {
        cancel();
        return;
      }
      if (what === 'start') {
        check($('first').checkValidity() && Number.isInteger($('first').valueAsNumber / 60000), 'day');
        const start = $('first').valueAsNumber / 60000;
        const diary = [$('food-known').checked, $('motion-known').checked];
        return replace(() => session.empty(start, diary));
      }
      if (what === 'copy') {
        check(session.view().stream, 'dose');
        if (session.review()) ui.open(false);
        return replace(() => session.copy());
      }
      if (what === 'undo') {
        session.back();
        cancel();
        ui.open();
        return;
      }
      if (what === 'remove') {
        const key = keys[Number($('which').value)];
        check(key !== undefined, 'actions');
        session.append({ changes: [[key, null]] });
        cancel();
        ui.open();
      }
    }
    function post() {
      const { stream } = session.review();
      let key = keys[Number($('which').value)];
      if (key === undefined) {
        const map = stream.actions;
        let n = map.size;
        do {
          key = 'action-' + ++n;
        } while (map.has(key));
      }
      const kind = $('kind').value;
      const action = { start: field('begin'), duration: field('length') };
      if (kind === 'meal')
        Object.assign(action, { carbs: field('carbs'), fat: field('fat'), protein: field('protein') });
      else action.kind = kind;
      session.append({ changes: [[key, action]] });
      cancel();
      ui.open();
    }
    function report() {
      const text = $('report').value.trim();
      const readings = [value('g'), value('p')],
        age = field('age'),
        elapsed = field('elapsed');
      if (text) {
        check(!age && readings.every((x) => x === null), 'mixed');
        return session.record(text, { elapsed });
      }
      check(!age || readings.some((v) => v !== null), 'reading');
      return session.append({ elapsed, age, readings });
    }
    $('file').addEventListener('change', file, { signal });
    for (const k of ['elapsed', 'age']) $(k).addEventListener('input', arrival, { signal });
    $('kind').addEventListener(
      'change',
      () => {
        $('meal').hidden = $('kind').value !== 'meal';
      },
      { signal },
    );
    $('which').addEventListener('change', edit, { signal });
    return {
      command,
      resume(data) {
        cancel();
        replace(() => session.restore(data));
      },
      post,
      report,
      render,
      cancel,
      dispose() {
        cancel();
        keys = [];
      },
    };
  }
  S.TimelineJournal = Object.freeze({ create });
})(globalThis.HWMStudio);
