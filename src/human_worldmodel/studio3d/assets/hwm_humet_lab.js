/* Interactive, entirely local training. The validation view always uses the
 * frozen held-person results, never the fit made on all fifteen people. */
(function (S) {
  'use strict';
  const M = S.Humet,
    V = S.HumetView,
    C = S.HumetChart,
    Methods = S.HumetMethods,
    External = S.HumetExternal,
    P = S.HumetPrompt;
  const { num, unit, names } = C;
  function create(dialog, { l: { t } }, request = {}) {
    const $ = (id) => dialog.querySelector('#ht-' + id);
    const root = $('root'),
      canvas = $('canvas');
    const state = {
      h: 3,
      train: !!(request.train || request.text),
      index: 0,
      view: 0,
      yaw: 0.38,
      pitch: 0.32,
      editor: 0,
      question: request.external ? 2 : Number(!!request.methods),
      trial: 0,
      learner: 0,
      readMask: [true, true, true],
      target: 0,
      objective: Number(!!request.trajectory),
      side: 1,
      draw: 2,
      hour: 0,
    };
    const external = () => !state.train && state.question === 2;
    const maxHour = () => (external() ? 2 : 4);
    const report = M.evaluated();
    let model = null,
      pair = null,
      fits = 0,
      loop = null,
      pointer = null;
    let visits = { A: M.fresh('A'), B: M.fresh('B') };
    const abort = new AbortController();
    const on = (target, name, handler) => target.addEventListener(name, handler, { signal: abort.signal });
    const press = (id, choice) =>
      [...$(id).children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === choice)));
    const chosen = () => M.sides[state.side],
      other = () => M.sides[1 - state.side];
    const button = (id) => root.querySelector(`[data-ht="${id}"]`);
    const geometry = () => {
      const w = Math.max(200, canvas.clientWidth);
      return { w, height: Math.max(170, canvas.clientHeight) };
    };
    function redraw() {
      if (!state.result || !canvas.isConnected) return;
      const { w, height } = geometry();
      const { view, result, h, index, train } = state;
      $('scale').hidden = $('orbit').hidden = !view;
      canvas.dataset.plot = view ? 'phase' : 'time';
      const values = (keys, i) => keys.map((k) => num(result[k][h][i])).join(', ');
      const compareText = result.external
        ? External.selection(result) + ' ' + External.labels(t).join(', ') + ' '
        : result.target
          ? Methods.group(result.target) + ' ' + Methods.labels(t).join(', ') + ' '
          : '';
      const lanes = result.keys || ['A', 'B'];
      if (view) {
        const axisNames = names(t);
        if (result.external) axisNames[2] = t('경과 시간', 'Elapsed time');
        const { axes, html } = C.phase(state, w, height);
        canvas.innerHTML = html;
        $('scale').innerHTML = axes
          .map(
            ({ lo, hi }, i) =>
              `<span><b>${'XYZ'[i]}</b> ${axisNames[i]} ${num(lo, false, 1)}–${num(hi, false, 1)} ${result.external && i === 2 ? t('분', 'min') : unit(i)}</span>`,
          )
          .join('');
        canvas.setAttribute(
          'aria-label',
          t('화살표 키로 회전. ', 'Arrow keys rotate. ') +
            names(t)
              .slice(0, result.external ? 2 : 3)
              .map((v, i) => v + ' ' + (compareText || 'A, B ') + values(lanes, i) + ' ' + unit(i))
              .join('. '),
        );
      } else {
        canvas.innerHTML = C.timeline(t, state, w, height);
        canvas.setAttribute(
          'aria-label',
          names(t)[index] +
            ' ' +
            (result.external ? External.stamp(t, h) : 12 + h + ':00') +
            ' ' +
            (result.target
              ? compareText + values(h ? lanes : ['observed'], index)
              : train
                ? 'A, B, B − A ' + values(['A', 'B', 'gap'], index)
                : t('실측, 오전 포함, 오전 제외 ', 'Observed, with labs, without labs ') +
                  values(h ? ['gap', 'memory', 'refit'] : ['gap'], index)) +
            ' ' +
            unit(index) +
            '. ' +
            t('시각 이동은 좌우 화살표.', 'Left and right select an hour.'),
        );
      }
    }
    function display() {
      const outside = external();
      if (outside && state.trial === 3 && state.index === 2) state.index = 0;
      if (outside && state.h > 2) state.h = 2;
      const { train, index, h, view } = state;
      const methods = !train && state.question === 1;
      state.result = train
        ? pair
        : outside
          ? External.paths(state)
          : methods
            ? Methods.paths(report, state.target)
            : report;
      $('external').hidden = !outside;
      if (outside) External.render($, t, state);
      button('metric-2').hidden = outside && state.trial === 3;
      for (let j = 0; j <= 4; j++) {
        const b = button('time-' + j);
        b.hidden = j > maxHour();
        b.textContent = outside ? External.stamp(t, j) : 12 + j + ':00';
        b.title = b.textContent;
        b.setAttribute('aria-label', b.textContent);
      }
      $('checkline').hidden = train;
      $('target').hidden = !methods && !outside;
      $('methods').hidden = !methods;
      press('question', state.question);
      press('target', state.target);
      press('objective', state.objective);
      press('mode', Number(train));
      press('view', view);
      press('metric', index);
      press('time', h);
      $('summary').hidden = train || methods || outside;
      $('rejected').hidden = !train || $('error').hidden;
      $('lab').hidden = !train;
      $('root').dataset.fit = String(train);
      $('status').textContent = outside
        ? t('HuMet 학습 · 바스대 시험', 'Trained on HuMet · Tested in Bath')
        : train
          ? t('15명 전체로 학습 · 모의값', 'Fit on all 15 · Simulation')
          : t('한 명씩 제외 · 검증 기록', 'Held out one person at a time');
      $('kicker').textContent = outside
        ? t('외부 시험 · 평균 ', 'External · Means ') + External.selection(state.result)
        : methods
          ? t('학습법 비교 · 평균 ', 'Training · Means ') + Methods.group(state.result.target)
          : view
            ? train
              ? t('학습 모형 · 두 경로', 'Fitted paths')
              : t('실측 평균 · 두 점심', 'Observed means · Two lunches')
            : train
              ? t('시뮬레이션 · A와 B', 'Simulated · A and B')
              : t('두 점심의 차이 · B − A', 'Lunch difference · B − A');
      $('headline').textContent =
        (view
          ? outside
            ? t('혈당과 인슐린', 'Glucose and insulin')
            : t('세 지표의 궤적', 'Three-assay paths')
          : names(t)[index]) +
        ' · ' +
        (outside ? External.stamp(t, h) : 12 + h + ':00');
      $('metrics').innerHTML = outside
        ? External.metrics(t, state)
        : methods
          ? Methods.metrics(t, state)
          : V.metrics(t, state);
      $('live').textContent =
        (outside ? External.stamp(t, h) : 12 + h + ':00') +
        ' · ' +
        names(t)[index] +
        ' Δ ' +
        num((methods || outside ? state.result.observed : state.result.gap)[h][index], true) +
        ' ' +
        unit(index);
      $('unit').textContent =
        (view ? t('드래그로 회전 · ', 'Drag to orbit · ') : '') +
        (outside && view ? names(t)[index] + ' · ' : '') +
        unit(index);
      $('under').innerHTML = outside
        ? External.readings(t, state)
        : methods
          ? Methods.readings(t, state)
          : V.readings(t, state) +
            (train && !view ? V.explain(t, state) : train ? '' : `<p>${V.follow(t, state)}</p>`);
      $('revision').hidden = !train || !pair.applied;
      if (!$('revision').hidden) $('revision').innerHTML = V.updateLegend(t, state);
      if (train && state.editor === 3) feedback();
      $('floor').hidden = !train || !pair.clipped.some(Boolean);
      if (!$('floor').hidden) {
        const note = 'A ' + pair.clipped[0] + ' · B ' + pair.clipped[1];
        const corrections = pair.floor.flatMap((path, s) =>
          path.flatMap((row, hour) =>
            row.flatMap((value, i) =>
              value > 0 ? [`${M.sides[s]} ${12 + hour}:00 ${names(t)[i]} ${num(-value)} → 0 ${unit(i)}`] : [],
            ),
          ),
        );
        $('floor').textContent =
          t(
            `음수 예측을 0으로 제한한 시간 수 · ${note}. 입력을 바꾼 가정 실험의 한계입니다.`,
            `Hours with a negative prediction floored at zero · ${note}. This indicates a limitation of the model.`,
          ) +
          ' ' +
          corrections.join(' / ');
      }
      if (train) scope();
      else if (methods) $('scores').innerHTML = Methods.scores(t, state);
      else if (!outside) {
        $('mae').innerHTML = V.errors(t, index);
        $('note').textContent = V.note(t, index);
        $('transfer').innerHTML = V.transfer(t, index);
      }
      redraw();
    }
    function scope() {
      const standard = model.memory && model.penalty === 1;
      const v = visits[chosen()];
      $('custom').textContent = M.same(v, M.fresh(chosen()))
        ? t('연구 평균', 'Study mean')
        : t('수정한 입력', 'Edited input');
      $('limit').textContent =
        (!pair.original
          ? t(
              '가상 조건입니다. 행동과 검사값은 따로 정합니다. ',
              'Hypothetical inputs. Events and labs are set independently. ',
            )
          : '') +
        t(
          '전체 자료로 학습한 모형에는 검증 오차를 붙일 수 없습니다. 전신 시뮬레이션과 별도로 계산합니다.',
          'Held-person scores do not apply to this fit. This runs separately from the body simulation.',
        );
      $('fit-status').textContent =
        t(
          `기기 내 학습 ${fits}회 · ${model.memory ? 17 : 14}개 입력 × 3개 출력`,
          `Local fit ${fits} · ${model.memory ? 17 : 14} inputs × 3 outputs`,
        ) + (standard ? '' : t(' · 변경됨', ' · modified'));
      $('lab-note').textContent =
        (model.memory
          ? t(
              '오전 두 값의 평균에서 정오 값을 뺀 차이를 기억합니다. ',
              'Memory uses the morning average minus the noon value. ',
            )
          : t('오전 값은 이번 학습과 예측에서 제외합니다. ', 'Morning labs are excluded from this fit. ')) +
        t('검사값을 바꿔도 음료와 일정은 유지됩니다.', 'Changing labs retains drinks and events.');
    }
    function solve(refit = false) {
      if (refit || !model) {
        try {
          model = M.train(
            $('memory').value === '1',
            Number($('penalty').value),
            state.objective ? 'trajectory' : 'hourly',
          );
        } catch (e) {
          if (!(e instanceof RangeError) || !state.objective) throw e;
          state.objective = 0;
          model = M.train($('memory').value === '1', Number($('penalty').value));
          message(
            t(
              '연속 예측 학습이 수렴하지 않아 한 시간씩 학습했습니다.',
              'Rollout training did not converge. The hourly fit is active.',
            ),
            true,
          );
        }
        $('diagnostic').innerHTML = Methods.diagnostic(t, model);
        fits++;
        $('coeff').innerHTML = V.weights(t, model);
      }
      pair = M.compare(model, visits);
      display();
    }
    function message(text = '', bad = false) {
      $('rejected').hidden = !bad;
      $('rejected').textContent = bad ? text : '';
      $('error').hidden = !bad;
      $('error').textContent = bad ? text : '';
      $('message').textContent = bad ? '' : text;
      $('message').hidden = bad || !text;
    }
    function showInvalid() {
      const invalid = [0, 1, 2].find((i) => !$('value-' + i).validity.valid);
      $('invalid').hidden = invalid === undefined;
      $('invalid').textContent =
        invalid === undefined ? '' : names(t)[invalid] + ' · ' + $('value-' + invalid).validationMessage;
    }
    function labInputs() {
      const row = visits[chosen()].labs[state.draw];
      row.forEach((x, i) => {
        const n = $('value-' + i);
        n.value = x.toFixed(2);
        n.setCustomValidity('');
        $('drag-' + i).value = x;
      });
      showInvalid();
    }
    function showUpdate() {
      const invalid = [0, 1, 2].find((i) => !$('receive-' + i).validity.valid);
      $('unfit').hidden = invalid === undefined;
      $('unfit').textContent =
        invalid === undefined
          ? ''
          : names(t)[invalid] +
            ' · ' +
            t('마지막 유효한 값을 유지합니다. ', 'Last valid value retained. ') +
            M.limits[invalid].join(' – ') +
            ' ' +
            unit(invalid);
    }
    const atDraw = () => visits[chosen()].updates[state.hour];
    function populate() {
      const row = atDraw();
      row.readings.forEach((x, i) => {
        const f = $('receive-' + i);
        f.value = x ?? '';
        f.setCustomValidity('');
      });
      $('gain').value = Math.round(row.gain * 100);
      showUpdate();
    }
    function feedback() {
      const key = chosen(),
        h = state.hour + 1;
      const row = atDraw();
      row.readings.forEach((x, i) => {
        $('issued-' + i).textContent = num(pair[key][h][i]);
        $('state-' + i).textContent = num(pair.inputs[key][h][i]);
        $('state-' + i).classList.toggle('ht-assimilated', x !== null && row.gain > 0);
      });
      $('percent').textContent = Math.round(row.gain * 100) + '%';
      $('gain').setAttribute('aria-valuetext', $('percent').textContent);
      $('impact').innerHTML = V.received(t, state, visits);
    }
    function changeReading(el) {
      play(false);
      const row = atDraw();
      if (el === $('gain')) row.gain = el.valueAsNumber / 100;
      else {
        el.setCustomValidity('');
        const i = Number(el.id.slice(-1));
        if (!el.validity.valid || (el.value !== '' && !Number.isFinite(el.valueAsNumber))) {
          showUpdate();
          return;
        }
        row.readings[i] = el.value === '' ? null : el.valueAsNumber;
        state.index = i;
        showUpdate();
      }
      state.h = state.hour + 2;
      $('entry').value = '';
      message();
      solve();
    }
    function editor() {
      press('side', state.side);
      press('draw', state.draw);
      press('hour', state.hour);
      $('observe').hidden = state.editor !== 3;
      populate();
      press('editor', state.editor);
      $('actions').hidden = state.editor !== 0;
      $('labs').hidden = state.editor !== 1;
      $('weights').hidden = state.editor !== 2;
      $('visit').hidden = state.editor === 2;
      $('copy').textContent = other() + ' → ' + chosen();
      $('prompt-label').textContent =
        chosen() + t(' · 일정 교체 또는 검사값 추가', ' · Replace actions or enter readings');
      const v = visits[chosen()];
      $('morning').value = v.morning;
      v.plan.forEach((event, i) => {
        $('at-' + i).value = event;
      });
      labInputs();
    }
    function apply() {
      const parsed = P.parse($('entry').value);
      if (!parsed.plan && !parsed.updates) {
        const options = {
          unsupported: t(
            '해석하지 못했습니다. 목록의 행동과 정각만 입력하세요.',
            'Use listed actions and whole hours only.',
          ),
          time: t('시작은 12시부터 15시까지입니다.', 'Choose starts from noon through 15:00.'),
          order: t('시간순으로 한 칸에 한 행동만 입력하세요.', 'Use one event per hour in order.'),
          draw: t(
            '13~15시의 검사값을 시각과 함께 한 번씩 적으세요.',
            'Give each assay once per hour from 13:00 to 15:00.',
          ),
          range:
            parsed.error === 'range'
              ? names(t)[parsed.index] + ' · ' + M.limits[parsed.index].join(' – ') + ' ' + unit(parsed.index)
              : '',
          empty: t('예시처럼 행동을 입력하세요.', 'Enter actions as in the example.'),
        };
        message(options[parsed.error] + t(' 기존 일정 유지.', ' Plan unchanged.'), true);
        return;
      }
      const v = visits[chosen()];
      if (parsed.plan) {
        v.plan = parsed.plan;
        const first = parsed.plan.findIndex((k, i) => k !== visits[other()].plan[i]);
        if (first >= state.h) state.h = first + 1;
      }
      if (parsed.updates) {
        for (const { hour, index, value } of parsed.updates) v.updates[hour - 1].readings[index] = value;
        state.hour = parsed.updates[0].hour - 1;
        state.index = parsed.updates[0].index;
        state.h = state.hour + 2;
        state.editor = 3;
        message();
      } else
        message(
          chosen() +
            t(
              ' · 12~15시 일정을 교체했습니다. 기존 검사값은 유지합니다.',
              ' · Schedule replaced for 12:00–15:00. Readings retained.',
            ),
        );
      editor();
      solve();
    }
    function play(go) {
      clearInterval(loop);
      loop = null;
      if (go) {
        if (state.h === maxHour()) {
          state.h = 0;
          display();
        }
        loop = setInterval(() => {
          state.h++;
          display();
          if (state.h === maxHour()) play(false);
        }, 1200);
      }
      button('play').innerHTML = S.WorldView.icon(go ? 'pause' : 'play', 14);
      const title = go ? t('멈춤', 'Pause') : t('시간 재생', 'Play hours');
      button('play').title = title;
      button('play').setAttribute('aria-label', title);
    }
    function pick(k) {
      if (k === 'play') return play(!loop);
      play(false);
      const [name, n] = k.split('-'),
        value = Number(n);
      if (name === 'top') {
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
        canvas.focus({ preventScroll: true });
        return;
      }
      if (name === 'time') state.h = value;
      if (name === 'camera') {
        state.yaw = 0.38;
        state.pitch = 0.32;
      }
      if (name === 'view') state.view = value;
      if (name === 'metric') state.index = value;
      if (name === 'objective') {
        state.objective = value;
        return solve(true);
      }
      if (name === 'question' && value !== state.question) {
        if (value === 2) {
          state.previousH = state.h;
          state.h = 2;
        } else if (state.question === 2) state.h = state.previousH ?? 3;
        state.target = 0;
      }
      if (name === 'gate') {
        state.readMask[value] = !state.readMask[value];
        state.h = 2;
      }
      if (name === 'question' || name === 'target') state[name] = value;
      if (name === 'mode' || name === 'start' || name === 'sequence') {
        state.train = k === 'start' || k === 'sequence' || !!value;
        if (name === 'sequence') state.objective = 1;
        if (state.train && (!model || name === 'sequence')) {
          editor();
          solve(true);
        }
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
      }
      if (name === 'jump') {
        state.hour = value % 3;
        state.side = Math.floor(value / 3);
        state.editor = 3;
        state.h = state.hour + 2;
        const index = atDraw().readings.findIndex((x) => x !== null);
        if (index >= 0) state.index = index;
        $('entry').value = '';
        message();
        editor();
      }
      if (name === 'hour') {
        state.hour = value;
        state.h = state.hour + 2;
        editor();
      }
      if (name === 'clear') {
        visits[chosen()].updates[state.hour] = M.blankUpdates()[state.hour];
        $('entry').value = '';
        message();
        populate();
        return solve();
      }
      if (name === 'side' || name === 'editor' || name === 'draw') {
        if (name === 'editor' && value === 3) state.h = state.hour + 2;
        if (name === 'side') {
          $('entry').value = '';
          message();
        }
        state[name] = value;
        editor();
      }
      if (name === 'copy' || name === 'noon') {
        const from = visits[other()];
        if (name === 'copy') visits[chosen()] = structuredClone(from);
        else visits[chosen()].labs[2] = from.labs[2].slice();
        message();
        $('entry').value = '';
        editor();
        return solve();
      }
      if (name === 'parse') return apply();
      if (name === 'reset') {
        visits = { A: M.fresh('A'), B: M.fresh('B') };
        Object.assign(state, { h: 3, side: 1, draw: 2, hour: 0, editor: 0, objective: 0 });
        $('memory').value = '1';
        $('penalty').value = '1';
        $('entry').value = '';
        message();
        editor();
        return solve(true);
      }
      display();
    }

    on(root, 'click', (e) => {
      const k = e.target.closest('[data-ht]')?.dataset.ht;
      if (k) pick(k);
    });
    on(root, 'change', (e) => {
      const el = e.target,
        k = el.id.replace(/^ht-/, '');
      if (k === 'learner' || k === 'trial') {
        play(false);
        state[k] = Number(el.value);
        state.h = 2;
        display();
        return;
      }
      if (k === 'memory' || k === 'penalty') {
        play(false);
        solve(true);
      }
      if (k === 'morning' || k.startsWith('at-')) {
        play(false);
        const v = visits[chosen()];
        if (k === 'morning') v.morning = el.value;
        else {
          const j = Number(k.slice(-1));
          v.plan[j] = el.value;
          if (j >= state.h) state.h = j + 1;
        }
        $('entry').value = '';
        message();
        solve();
      }
      if (k.startsWith('value-') && !el.validity.valid) el.reportValidity();
    });
    on(root, 'input', (e) => {
      const el = e.target;
      if (el === $('gain') || /^ht-receive-[0-2]$/.test(el.id)) return changeReading(el);
      if (el === $('entry')) {
        if ($('error').hidden) message();
        return;
      }
      if (!/^ht-(?:drag|value)-[0-2]$/.test(el.id)) return;
      play(false);
      const i = Number(el.id.slice(-1)),
        drag = el.type === 'range',
        v = el.valueAsNumber;
      el.setCustomValidity('');
      if (!Number.isFinite(v) || !el.validity.valid) {
        el.setCustomValidity(
          t('범위 밖이어서 반영하지 않았습니다. ', 'Outside range. No change. ') + M.limits[i].join(' – '),
        );
        showInvalid();
        return;
      }
      visits[chosen()].labs[state.draw][i] = v;
      if (drag) {
        $('value-' + i).value = v.toFixed(2);
        $('value-' + i).setCustomValidity('');
      } else $('drag-' + i).value = v;
      showInvalid();
      solve();
    });
    on($('entry'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        play(false);
        apply();
      }
    });
    function orbit(dx, dy, base = state) {
      state.yaw = base.yaw + dx;
      state.pitch = Math.min(1.2, Math.max(0.12, base.pitch + dy));
      redraw();
    }
    function locate(e) {
      if (!pointer || pointer.id !== e.pointerId) return;
      if (state.view) return orbit((e.clientX - pointer.x) * 0.012, (e.clientY - pointer.y) * 0.009, pointer);
      const h = C.nearest(geometry().w, e.clientX - canvas.getBoundingClientRect().left, maxHour());
      if (h !== state.h) {
        state.h = h;
        display();
      }
    }
    on(canvas, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      play(false);
      canvas.setPointerCapture(e.pointerId);
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch };
      locate(e);
    });
    on(canvas, 'pointermove', locate);
    on(canvas, 'lostpointercapture', () => {
      pointer = null;
    });
    on(canvas, 'keydown', (e) => {
      const dx = { ArrowRight: 1, ArrowLeft: -1 }[e.key] || 0,
        dy = { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0;
      if (dx || dy) {
        play(false);
        e.preventDefault();
        if (state.view) orbit(dx * 0.16, dy * 0.1);
        else {
          state.h = Math.max(0, Math.min(maxHour(), state.h + dx - dy));
          display();
        }
      }
    });
    const ro = new ResizeObserver(redraw);
    ro.observe(canvas);
    if (state.train) {
      editor();
      solve(true);
      if (request.text) {
        $('entry').value = request.text;
        apply();
      }
    } else display();
    function file(weights) {
      if (weights) {
        if (!state.train || !model) return null;
        return [new Blob([M.weightsFile(model)], { type: 'application/json' }), 'humet-population-fit.json'];
      }
      if (state.result.external)
        return [
          new Blob([External.csv(state.result)], { type: 'text/csv;charset=utf-8' }),
          'humet-external-' + state.result.contrast + '.csv',
        ];
      if (state.result.target)
        return [
          new Blob([Methods.csv(state.result)], { type: 'text/csv;charset=utf-8' }),
          'humet-trajectory-' + state.result.target + '.csv',
        ];
      const csv = M.csv(state.result, state.train ? model : null, visits);
      return [
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        state.train ? 'humet-simulation.csv' : 'humet-evaluation.csv',
      ];
    }
    return {
      file,
      dispose() {
        clearInterval(loop);
        abort.abort();
        ro.disconnect();
      },
    };
  }
  S.HumetLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
