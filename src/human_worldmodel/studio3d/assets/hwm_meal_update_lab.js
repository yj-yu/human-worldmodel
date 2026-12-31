/* Local sensor values and learned predictions live only in this readout.
 * The current virtual person and the tissue renderer share one simulation. */
(function (S) {
  'use strict';
  const M = S.MealUpdateModel,
    A = S.MealUpdateData;
  const { number } = S.FruitView;
  const { icon } = S.WorldView;
  function create(root, l, args, scene, save, csv) {
    const { t } = l,
      original = args.original;
    const q = (k) => root.querySelector('#mu-' + k);
    const name = (k) => S.MealUpdateView.label(t, k);
    const mins = t('분', ' min');
    const ctrl = new AbortController();
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal: ctrl.signal });
    const click = (k, fn) => on(q(k), 'click', fn);
    const group = (key) => root.querySelectorAll('[data-mu-' + key + ']');
    const toggle = (key, fn) => {
      for (const el of group(key)) on(el, 'click', () => fn(el.getAttribute('data-mu-' + key)));
    };
    const press = (key, v) => {
      for (const el of group(key))
        el.setAttribute('aria-pressed', String(el.getAttribute('data-mu-' + key) === String(v)));
    };
    const note = (key, msg = '') => {
      q(key).textContent = msg;
      q(key).hidden = !msg;
    };
    const inputs = [0, 1, 2].map((i) => q('input' + i));
    const small = root.querySelector('#tg-visual');
    const body = S.MealUpdateBody.create(
      root,
      l,
      args.software,
      (level) => (level ? inspect(level) : optics(true)),
      () => play(false),
    );
    const plot = S.MealUpdatePlot.create(q('plot'), seek);
    const hourPane = root.querySelector('#mh-shell');
    const hour = S.MealHourLab.create(root, l, save, csv, seek, () => play(false));
    function inspect(level) {
      if (!active || (mode !== 'pair' && mode !== 'five')) return;
      play(false);
      optics(true);
      scene.select(level);
      small.scrollIntoView({ block: 'nearest' });
      root.querySelector('#tg-mesh').focus({ preventScroll: true });
    }
    const pair = S.MealPairLab.create(root, t, on, save, csv, seek, play, inspect);
    const five = S.CgmResolutionLab.create(root, t, on, save, csv, seek, play, inspect);
    const stepButtons = Array.from(root.querySelectorAll('[data-h5-play]'));
    const fivePlay = root.querySelector('#h5-play');
    const studyFor = (cmd) => (cmd.mealFive ? 'five' : cmd.mealPair ? 'pair' : cmd.mealPath ? 'path' : cmd.mealDay ? 'day' : cmd.mealHour ? 'hour' : 'first');
    let mode = studyFor(args);
    const pathPlay = root.querySelector('#mp-play');
    const foods = [...S.FruitModel.foods];
    if (M.anchors(original).length) foods.unshift('world');
    let active = false,
      first = true,
      micro = false,
      timer = 0,
      closed = false;
    let lap = null,
      base = null,
      out = null,
      custom = null,
      raw = null;
    let item = 'PRODUCT',
      age = mode === 'pair' ? 15 : 60,
      cutoff = 30,
      source = 'sim',
      site = 'hall',
      method = 'decay';

    function optics(detail) {
      micro = detail;
      if (!detail) scene.pause();
      small.hidden = active && !detail;
      q('whole').hidden = !active || !detail;
      body.show(active && !detail);
      if (active && lap) {
        show();
        if (mode !== 'first') forecast();
      }
    }
    function schedule() {
      const agenda = q('agenda');
      agenda.replaceChildren();
      if (item === 'world' || item === 'sentence') {
        for (const e of lap.body.events) {
          const from = e.at - lap.start,
            until = from + (e.duration || 1);
          if (from > 120 || until <= 0) continue;
          const jump = document.createElement('button');
          jump.type = 'button';
          jump.dataset.from = String(from);
          jump.dataset.until = String(until);
          jump.textContent =
            l.at(lap.body.start, e.at) +
            ' · ' +
            l.eventName(e.kind) +
            (e.duration ? ' ' + e.duration + mins : '');
          jump.title = l.eventLine(e);
          jump.setAttribute('aria-label', jump.textContent + ' · ' + jump.title);
          agenda.append(jump);
        }
      }
      agenda.hidden = !agenda.childElementCount;
    }
    on(q('agenda'), 'click', (e) => {
      const jump = e.target.closest('button[data-from]');
      if (!active || !jump) return;
      seek(Math.max(0, Number(jump.dataset.from)));
      (micro ? small : q('visual')).scrollIntoView({ block: 'nearest' });
    });
    function show() {
      for (const el of q('agenda').children) {
        if (age >= Number(el.dataset.from) && age < Number(el.dataset.until))
          el.setAttribute('aria-current', 'time');
        else el.removeAttribute('aria-current');
      }
      const row = lap.sample(age);
      if (micro) scene.update(mode === 'pair' || mode === 'five' ? { ...row, paired:true } : row);
      else body.update(lap, mode === 'five' ? { ...row, five:true } : row, !!timer, item);
    }
    function evidence() {
      const group = A.sites[site];
      press('site', site);
      q('mae').innerHTML = M.methods
        .map((k) => {
          const test = group.methods[k === 'decay' ? k : k + '_both'];
          return `<div class="mu-${k}" data-selected="${k === method}"><b>${name(k)}</b><strong>${test.mae.toFixed(2)}</strong></div>`;
        })
        .join('');
      const size = t(
        group.people + '명 · ' + group.visits + '끼',
        group.people + ' people · ' + group.visits + ' meals',
      );
      const warning =
        site === 'bath'
          ? t(
              '사람과 식사를 제외한 교차 검증입니다. 전신 + 학습은 식전 정보만 쓴 경우보다 개선되지 않았습니다.',
              'Person and meal held out together. Body + fit did not improve on its pre-meal forecast.',
            )
          : t(
              '외부 검증에서 두 학습 모델 모두 감쇠 보정보다 오차가 컸습니다.',
              'Both fitted models had higher mean errors than decay on this external test.',
            );
      q('verdict').textContent =
        size +
        t(
          ' · 30분까지 반영한 60분과 120분의 평균 절대오차 (mg/dL). ',
          ' · Mean absolute error at 60 and 120 min using the first 30 min (mg/dL). ',
        ) +
        warning;
    }
    function clearPredictions() {
      out = null;
      plot.clear();
      q('csv').disabled = true;
      q('estimate').textContent = '—';
      note('interval');
      note('reality');
    }
    function clearInputs() {
      raw = null;
      for (const el of inputs) el.value = '';
      note('error');
      clearPredictions();
    }
    function forecast() {
      if (!active || !lap) return;
      if (mode === 'pair') return pair.update(lap, age, item, micro);
      if (mode === 'five') return five.update(lap, age, micro);
      if (mode !== 'first')
        return hour.update(lap, age, mode === 'day' || mode === 'path', micro, mode === 'path');
      const sim = source === 'sim';
      const count = Math.floor(Math.min(age, cutoff) / 15);
      const values = sim ? lap.mock(count) : raw?.slice(0, count + 1);
      press('source', source);
      press('method', method);
      press('cut', cutoff);
      q('local').hidden = sim;
      q('reveal-label').hidden = !sim;
      q('band-label').hidden = method === 'decay';
      inputs.forEach((el, i) => {
        el.readOnly = sim;
        el.disabled = i * 15 > cutoff;
        el.closest('label').classList.toggle('mu-unused', i > count);
        if (sim) el.value = values[i] ?? '';
        else if (el.disabled) el.value = '';
      });
      // The body advances every minute. Only show sensor forecasts on their 15-minute grid.
      const idx = age % 15 ? -1 : age / 15 - 3;
      q('point').textContent = name(method);
      q('ideal').textContent = number(base[age]);
      q('timecode').textContent = '+' + age + mins;
      const last = count === 0 ? t('식전', 'Start') : '+' + count * 15 + mins;
      if (!values || values.length !== count + 1) {
        clearPredictions();
        q('note').textContent = t(
          '선택한 마감까지 20–600 mg/dL 범위의 센서값을 입력하고 적용하세요. 전신은 모의 상태입니다.',
          'Enter readings from 20 to 600 mg/dL through the chosen cutoff and apply. The body is simulated.',
        );
        return;
      }
      // Reject impossible simulated inputs too. Do not clamp an extrapolation into a plausible value.
      if (sim && values.some((v) => !Number.isFinite(v) || v < 20 || v > 600)) {
        clearPredictions();
        q('note').textContent = t(
          '모의 센서값이 입력 범위를 벗어나 예측을 중단했습니다.',
          'Simulated readings outside input range. Forecast unavailable.',
        );
        return;
      }
      const readings = M.observed(values);
      out = M.forecast(lap.ref, readings, method);
      q('csv').disabled = false;
      q('note').textContent =
        (sim ? t('가상 센서', 'Simulated CGM') : t('직접 입력', 'Your inputs')) +
        ' · ' +
        last +
        t('까지 반영 · 예측은 +45분부터 15분 간격', ' used · Forecast every 15 min from +45');
      const actual = sim && q('reveal').checked ? lap.answer() : null;
      const band = q('band').checked && !!out.low;
      plot.plot({ actual, base, readings: [0, ...readings], out, age, band });
      q('estimate').textContent = idx >= 0 ? number(out.center[idx]) : '—';
      note(
        'reality',
        actual
          ? idx < 0
            ? t('보라색은 +45분부터의 모의값입니다.', 'Purple shows simulated outcomes from +45 min.')
            : t('공개한 모의값 ', 'Later simulation ') +
              number(actual[idx]) +
              ' · ' +
              t('예측 오차 ', 'Error ') +
              number(out.center[idx] - actual[idx]) +
              ' mg/dL'
          : '',
      );
      if (!band || idx < 0) return note('interval');
      const coverage = A.sites[site].methods[out.policy].coverage_by_time[[60, 120].indexOf(age)];
      const range = number(out.low[idx]) + ' – ' + number(out.high[idx]) + ' mg/dL';
      const test =
        coverage === undefined
          ? t('이 시점은 검증 범위 밖입니다.', 'This time was not scored.')
          : name(site) + t(' 기록 중 ', ' coverage ') + (100 * coverage).toFixed(1) + t('% 포함', '%');
      note('interval', t('명목 90% 구간 ', 'Nominal 90% band ') + range + ' · ' + test);
    }

    function move(at) {
      age = at;
      for (const k of ['time', 'fine']) {
        q(k).value = String(age);
        q(k).style.setProperty('--tg-value', (100 * age) / 120 + '%');
        q(k).setAttribute('aria-valuetext', '+' + age + mins);
      }
      show();
      forecast();
    }
    function play(flag) {
      clearTimeout(timer);
      timer = 0;
      q('play').setAttribute('aria-pressed', String(flag));
      q('play').setAttribute('aria-label', flag ? t('멈춤', 'Pause') : t('시간 재생', 'Play timeline'));
      q('play').innerHTML = icon(flag ? 'pause' : 'play', 15);
      pathPlay.innerHTML =
        icon(flag ? 'pause' : 'play', 14) + (flag ? t('멈춤', 'Pause') : t('시간 재생', 'Replay'));
      pathPlay.setAttribute('aria-pressed', String(flag));
      const pairPlay = root.querySelector('#mx-play');
      pairPlay.innerHTML = pathPlay.innerHTML;
      pairPlay.setAttribute('aria-pressed', String(flag));
      fivePlay.innerHTML = pathPlay.innerHTML;
      fivePlay.setAttribute('aria-pressed', String(flag));
      for (const b of stepButtons) {
        b.setAttribute('aria-pressed', String(flag));
        b.setAttribute('aria-label', flag ? t('멈춤', 'Pause') : t('5분씩 재생','Play in five-minute steps'));
        b.innerHTML = icon(flag ? 'pause' : 'play', 15);
      }
      if (!flag) return;
      function next() {
        if (!active || document.hidden || closed) return play(false);
        const step = mode === 'five' ? 5 : 15;
        move((Math.floor(age / step) + 1) * step);
        if (age >= 120) return play(false);
        timer = setTimeout(next, 1350);
      }
      if (age === 120) move(mode === 'path' || mode === 'five' ? 60 : 0);
      timer = setTimeout(next, 1350);
    }
    function seek(v) {
      play(false);
      move(v);
    }
    function apply() {
      play(false);
      raw = null;
      const used = inputs.slice(0, 1 + cutoff / 15);
      const v = used.map((el) => el.valueAsNumber);
      try {
        M.observed(v);
        raw = v;
        note('error');
      } catch {
        note(
          'error',
          t(
            '빈칸이나 범위를 확인하세요. 20–600 mg/dL',
            'Check for blank or out-of-range values. 20–600 mg/dL',
          ),
        );
        used.find((el) => !el.validity.valid)?.focus();
      }
      forecast();
    }
    for (const el of inputs) {
      on(el, 'input', () => {
        if (source !== 'local') return;
        play(false);
        raw = null;
        note('error');
        forecast();
      });
      on(el, 'keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing && source === 'local') {
          e.preventDefault();
          apply();
        }
      });
    }
    function choose(key, run, index) {
      const anchors = M.anchors(run);
      const next = M.create(run, index ?? anchors[0]?.index);
      play(false);
      clearInputs();
      q('reveal').checked = false;
      note('message');
      lap = next;
      item = key;
      if (key === 'custom' || key === 'sentence') custom = { run, key };
      const start = lap.sample(0).fluid;
      base = Array.from({ length: 121 }, (_, i) => lap.sample(i).fluid - start);
      const rows = custom ? [...foods, custom.key] : foods;
      q('menu').replaceChildren(...rows.map((k) => new Option(name(k), k)));
      q('menu').value = item;
      q('meal').replaceChildren(
        ...anchors.map(
          (row) =>
            new Option(
              l.at(run.start, row.at) + ' · ' + Number(row.available.toFixed(1)) + ' g',
              String(row.index),
            ),
        ),
      );
      q('meal').value = String(lap.index);
      q('meal').hidden = anchors.length < 2;
      q('dose').textContent =
        (anchors.length < 2 ? l.at(run.start, lap.start) + ' · ' : '') +
        t('가용 ', 'Available ') +
        Number(lap.sample(0).total.toFixed(1)) +
        ' g';
      schedule();
      configure();
      move(age);
    }
    function configure() {
      const paired = mode === 'pair';
      const later = !paired && mode !== 'first' && mode !== 'five';
      press('study', mode);
      q('first').hidden = mode !== 'first';
      hourPane.hidden = !later;
      q('scope').hidden = mode === 'five';
      if (mode === 'five') {
        q('status').textContent = t('연구용', 'Research');
        return;
      }
      const outside = later
        ? S.MealHourModel.outside(lap)
        : lap.outside || ['custom', 'world', 'sentence'].includes(item);
      q('scope').textContent = outside
        ? t(
            '학습 조건을 벗어난 탐색입니다. 모의 인체와 센서 예측은 개인의 신체 상태를 재현하지 않습니다.',
            'Outside training conditions. The simulated body and sensor forecast cannot establish your physiology.',
          )
        : later
          ? t(
              '일상 식사로 학습한 모형입니다. 전신 상태는 입력한 일정의 모의 결과입니다.',
              'Trained on logged meals. The body shows a simulation of the plan.',
            )
          : t(
              '바스 연구의 평균 섭취 조건과 표준 가상 인체를 사용합니다. 모의값은 측정값과 다릅니다.',
              'Standard virtual body with average intake conditions from Bath. Example values are simulated.',
            );
      q('status').textContent = outside ? t('학습 범위 밖', 'Outside training') : t('연구용', 'Research');
      q('scope').classList.toggle('mu-caution', outside);
    }
    function changeMode(next) {
      if (next === mode) return;
      play(false);
      clearInputs();
      hour.close();
      pair.close();
      five.close();
      source = 'sim';
      q('reveal').checked = false;
      mode = next;
      configure();
      move(age);
    }
    toggle('study', changeMode);
    function request() {
      try {
        const text = q('query').value.trim();
        const command =
          S.CgmResolutionModel.request(text) ||
          S.MealPairModel.request(text) ||
          S.MealNextModel.request(text) ||
          S.MealPathModel.request(text) ||
          S.MealDayModel.request(text) ||
          S.MealHourModel.request(text) ||
          M.request(text);
        const { run, item } = M.parse(command?.updateText ?? text, original);
        if (command) changeMode(studyFor(command));
        choose(item, run);
        if (command?.mealPath) hour.rolling(!!command.mealNext);
      } catch {
        note(
          'message',
          t(
            '한 끼나 식사가 포함된 일정을 입력하세요. 식후 120분이 하루 안에 들어와야 합니다.',
            'Enter one meal or a schedule with a meal. Allow 120 minutes after the meal within the day.',
          ),
        );
      }
    }
    on(q('menu'), 'change', () => {
      const key = q('menu').value;
      choose(key, key === custom?.key ? custom.run : M.menu(key, original));
    });
    on(q('meal'), 'change', () => choose(item, lap.body, Number(q('meal').value)));
    click('run', request);
    on(q('query'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        request();
      }
    });
    toggle('source', (value) => {
      if (source === value) return;
      play(false);
      clearInputs();
      source = value;
      q('reveal').checked = false;
      forecast();
    });
    toggle('site', (k) => {
      site = k;
      evidence();
      forecast();
    });
    toggle('cut', (k) => {
      cutoff = Number(k);
      if (source === 'local') {
        raw = raw?.slice(0, cutoff / 15 + 1) ?? null;
        if (raw && raw.length <= cutoff / 15) raw = null;
        note('error');
      }
      forecast();
    });
    toggle('method', (k) => {
      method = k;
      evidence();
      forecast();
    });
    click('whole', () => optics(false));
    on(root.querySelector('#mh-probe'), 'click', () => {
      if (!active || mode === 'first') return;
      play(false);
      optics(true);
      root.querySelector('#ms-time').focus({ preventScroll: true });
      small.scrollIntoView({ block: 'nearest' });
    });
    click('apply', apply);
    click('clear', () => {
      play(false);
      clearInputs();
      forecast();
    });
    for (const k of ['time', 'fine']) on(q(k), 'input', () => seek(q(k).valueAsNumber));
    on(q('reveal'), 'change', forecast);
    on(q('band'), 'change', forecast);
    click('play', () => play(!timer));
    on(root.querySelector('#mx-play'), 'click', () => {
      if (active && mode === 'pair') play(!timer);
    });
    for (const b of [fivePlay, ...stepButtons]) on(b, 'click', () => {
      if (active && mode === 'five') play(!timer);
    });
    on(pathPlay, 'click', () => {
      if (active && mode === 'path') play(!timer);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) play(false);
    });
    click('csv', () => {
      if (active && out) csv(M.csv(out, lap.ref), 'hwm-meal-update-' + out.policy);
    });
    click('weights', () => {
      const doc = {
        purpose: 'Retrospective CGM change forecasts only. Both fits transferred poorly.',
        source: 'Javier Gonzalez, Mendeley Data v1, doi:10.17632/3m82byt9s3.1, CC BY 4.0',
        changes:
          'Converted units, subtracted baseline, estimated moments and regularized conditional weights from 105 meals.',
        method: 'tools/evidence/MEAL_SENSOR_UPDATE.md',
        units: 'mg/dL change from baseline, times in minutes',
        plan: A.plan,
        fit: A.fit,
        clock: A.clock,
        weights: A.weights,
      };
      save(
        new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-update.json',
      );
    });
    function activate(flag, parameters) {
      if (closed || (!active && !flag)) return;
      if (active && flag && !parameters) return;
      active = flag;
      q('shell').hidden = !active;
      root.classList.toggle('mu-on', active);
      if (!active) {
        play(false);
        clearInputs();
        q('query').value = '';
        q('agenda').replaceChildren();
        hour.close();
        pair.close();
        five.close();
        raw = lap = base = custom = null;
        source = 'sim';
        optics(false);
        return;
      }
      optics(false);
      evidence();
      const key = parameters && typeof parameters !== 'string' ? 'custom' : (parameters ?? 'PRODUCT');
      const current = first && mode === 'pair' && Number.isInteger(args.pairTime)
        ? S.MealPairModel.schedule(M.anchors(original), args.pairTime)
        : null;
      if (current) {
        age = current.age;
        choose('world', original, current.index);
      } else choose(key, M.menu(parameters ?? key, original));
      if (first && args.mealNext) hour.rolling(true);
      if (first && args.updateText) {
        q('query').value = args.updateText;
        request();
      }
      first = false;
    }
    return {
      activate,
      dispose() {
        activate(false);
        closed = true;
        ctrl.abort();
        plot.dispose();
        hour.dispose();
        body.dispose();
      },
    };
  }
  S.MealUpdateLab = Object.freeze({ create });
})(globalThis.HWMStudio);
