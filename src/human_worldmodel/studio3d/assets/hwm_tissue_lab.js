/* A private, reversible view of the current simulation. CSV checks are
 * independent of the world, sensor forecasts and events. */
(function (S) {
  'use strict';
  const T = S.TissueSignal,
    V = S.TissueView,
    G = S.TissueGap,
    { icon } = S.WorldView;
  const { sign } = S.TissuePlot;
  function create(root, st, args, save, leave) {
    const l = st.l,
      { t } = l;
    const original = st.result.current;
    const q = (id) => root.querySelector('#tg-' + id);
    const controller = new AbortController(),
      on = (node, event, fn) => node.addEventListener(event, fn, { signal: controller.signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const group = (key, fn) => {
      for (const el of root.querySelectorAll('[data-tg-' + key + ']'))
        on(el, 'click', () => fn(el.getAttribute('data-tg-' + key)));
    };
    const select = (key, value) => {
      for (const el of root.querySelectorAll('[data-tg-' + key + ']'))
        el.setAttribute('aria-pressed', String(el.getAttribute('data-tg-' + key) === String(value)));
    };
    const csv = (text, name) => save(new Blob([text], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    const inform = (key, msg = '') => {
      const el = q(key);
      el.hidden = !msg;
      el.textContent = msg;
    };
    const scene = S.TissueScene.create(root, t);
    const plot = S.TissuePlot.create(root, l, (i) => {
      play(false);
      seek(i);
    });
    let closed = false,
      version = 0,
      site = args.external ? 'bath' : 'transfer',
      active = 'run',
      near = false;
    let mealStudy = null,
      updates = null;
    let run = args.observation?.run ?? original,
      at = args.observation?.minute ?? st.minute;
    let path = null,
      proxy = null,
      playing = false,
      frame = 0,
      last = 0,
      carried = 0;
    const minutes = t('분', ' min');
    const input = q('time'),
      tau = q('tau');
    if (args.observation) tau.value = String(args.observation.tau);
    function tick(time) {
      frame = 0;
      if (!playing || closed) return;
      if (last) carried += Math.min(440, time - last);
      last = time;
      const dt = run.n <= 420 ? 138 : 66;
      if (carried >= dt) {
        const count = Math.floor(carried / dt);
        carried -= dt * count;
        seek(Math.min(run.n, at + count));
      }
      if (at === run.n) play(false);
      if (playing) frame = requestAnimationFrame(tick);
    }
    function play(value) {
      playing = !!value;
      cancelAnimationFrame(frame);
      q('play').innerHTML = icon(playing ? 'pause' : 'play', 15);
      q('play').setAttribute('aria-label', playing ? t('멈춤', 'Pause time') : t('시간 재생', 'Play time'));
      q('play').setAttribute('aria-pressed', String(playing));
      last = carried = 0;
      if (playing) {
        if (at === run.n) seek(0);
        frame = requestAnimationFrame(tick);
      }
    }
    function seek(i) {
      at = i;
      const v = T.sample(path, at);
      const stamp = l.at(run.start, at);
      q('timecode').textContent = stamp;
      q('age').textContent = '+' + at + minutes;
      input.value = String(at);
      input.setAttribute('aria-valuetext', stamp);
      input.style.setProperty('--tg-value', (100 * at) / run.n + '%');
      q('blood').textContent = v.blood.toFixed(1);
      q('fluid').textContent = v.fluid.toFixed(1);
      q('gap').textContent = sign(v.gap);
      q('rate').textContent =
        t('조직액 변화 ', 'Fluid rate ') +
        (v.rate > 0.005 ? '+' : '') +
        (Math.abs(v.rate) < 0.005 ? 0 : v.rate).toFixed(2) +
        ' mg/dL/min';
      const shifted = q('shift').checked;
      inform(
        'shift-value',
        shifted
          ? t('시간만 이동 ', 'Shift only ') +
              v.lag.toFixed(1) +
              ' mg/dL · ' +
              t('조직액과의 절대 차이 ', 'Absolute gap to fluid ') +
              Math.abs(v.lag - v.fluid).toFixed(1) +
              ' mg/dL'
          : '',
      );
      plot.render(run, path, at, shifted, near);
      scene.update(v);
      const usable = S.CalibrationSession.simulated(proxy, at).history.every((row) =>
        row.every(S.WorldRollout.valid),
      );
      q('forecast').disabled = args.hasFile || !usable;
      const extra =
        at < 120
          ? t(' 앞 ' + (120 - at) + '분은 초기값입니다.', ' First ' + (120 - at) + ' min use initial values.')
          : '';
      inform(
        'input-note',
        args.hasFile
          ? t(
              '불러온 기록은 그대로 유지됩니다. 모의 예측을 시작하려면 AI 보정에서 먼저 파일을 지우세요.',
              'Your imported record is retained. Clear it in AI calibration before using the simulation.',
            )
          : !usable
            ? t(
                '해당 시점의 모의 입력이 예측 범위를 벗어났습니다.',
                'The input history is outside model limits here.',
              )
            : t(
                '이전 조직액과 맥박의 5분 중앙값으로만 예측합니다. 전신 일정은 유지됩니다.',
                'Uses prior five-minute medians of fluid and pulse. The main schedule stays unchanged.',
              ) + extra,
      );
    }
    function compute() {
      const value = tau.valueAsNumber;
      ({ path, proxy } = T.trace(run, value));
      select('tau', value);
      q('minutes').textContent = value.toFixed(1) + minutes;
      tau.setAttribute('aria-valuetext', q('minutes').textContent);
      const [a, b] = T.limits;
      tau.style.setProperty('--tg-value', (100 * (value - a)) / (b - a) + '%');
      const peak = (i) => l.at(run.start, i);
      q('peak-note').textContent =
        t('최고점 · 혈액 ', 'Peaks · Blood ') +
        peak(path.top) +
        t(' · 조직액 ', ' · Fluid ') +
        peak(path.peak);
      q('gain').disabled = path.rate[path.gain] < 0.0001;
      q('loss').disabled = path.rate[path.loss] > -0.0001;
      seek(at);
    }
    function setup() {
      near = false;
      q('window').setAttribute('aria-pressed', 'false');
      q('window').hidden = run.n <= 180;
      input.max = String(run.n);
      q('end').textContent = l.at(run.start, run.n);
      inform('error');
      const meals = run.events.filter((e) => e.kind === 'meal');
      const moves = run.events.filter((e) => ['walk', 'run', 'cycle', 'ergometer', 'lift'].includes(e.kind));
      const carbs = meals.reduce((sum, e) => sum + e.amount, 0),
        duration = moves.reduce((sum, e) => sum + e.duration, 0);
      const summary = [run === original ? t('현재 전신', 'Current body') : t('임시 일정', 'Trial')];
      const fiber = meals.reduce((sum, e) => sum + (e.fiber ?? 0), 0);
      if (meals.length) {
        summary.push(t('탄수화물 ', 'Carbs ') + Number(carbs.toFixed(1)) + ' g');
        if (fiber)
          summary.push(t('가용 탄수화물 ', 'Available carbs ') + Number((carbs - fiber).toFixed(1)) + ' g');
      }
      if (moves.length) summary.push(t('활동 ', 'Activity ') + duration + minutes);
      q('events').textContent = summary.join(' · ');
      q('revert').hidden = run === original;
      play(false);
      compute();
    }
    function apply() {
      try {
        const next = T.scenario(q('query').value, original);
        run = next;
        at = Math.min(at, run.n);
        setup();
        const meal = run.events.find((e) => e.kind === 'meal');
        if (meal) seek(Math.min(run.n, meal.at + 45));
      } catch (e) {
        inform(
          'error',
          t(
            '일정을 읽을 수 없습니다. 식사량과 운동 시간을 확인하세요. 이전 계산을 유지합니다.',
            'Check the meal and activity times. The previous simulation is unchanged.',
          ),
        );
      }
    }
    on(input, 'input', () => {
      play(false);
      seek(input.valueAsNumber);
    });
    on(tau, 'input', () => {
      play(false);
      compute();
    });
    on(q('shift'), 'change', () => seek(at));
    click('window', () => {
      near = !near;
      q('window').setAttribute('aria-pressed', String(near));
      seek(at);
    });
    group('tau', (value) => {
      play(false);
      tau.value = value;
      compute();
    });
    for (const key of ['gain', 'loss', 'peak'])
      click(key, () => {
        play(false);
        seek(path[key]);
      });
    click('play', () => play(!playing));
    click('csv', () => csv(T.csv(path), 'hwm-simulated-tissue'));
    click('back', () => leave());
    click('forecast', () => {
      if (!q('forecast').disabled) leave({ run, proxy, minute: at, tau: path.tau });
    });
    click('apply', apply);
    click('revert', () => {
      run = original;
      at = st.minute;
      q('query').value = '';
      tau.value = String(T.reference);
      setup();
    });
    on(q('query'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        apply();
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) play(false);
    });
    function refresh() {
      select('site', site);
      const selection = q('group').value;
      q('evidence').innerHTML = V.evidence(t, site, selection);
      const gain = V.measurements(site)[selection].mae;
      q('cohort').textContent =
        site === 'bath'
          ? t(
              '영국 바스의 건강한 성인 15명이 일곱 식사를 시험했습니다. 상하이에서 학습한 모델을 그대로 썼을 때, 전체 식후 시점에서는 15명 모두 이전 차이만 쓰는 방법보다 보정 오차가 컸습니다.',
              'Fifteen healthy adults in Bath tried seven meals. We used the Shanghai coefficients unchanged. Across all post-meal checks, the updated model was worse than the simpler offset for all 15.',
            )
          : t(
              '상하이 2형 자료로 학습한 계수를 고정하고 같은 자료원의 1형에서 시험했습니다. 두 기기의 차이로 실제 혈당이나 장기 상태를 판단할 수 없습니다.',
              'We froze coefficients fitted in Shanghai’s type 2 group and tested them in type 1 from the same study. Device agreement cannot determine true blood glucose or organ function.',
            );
      const note =
        gain.updated > gain.simple
          ? t(
              '이 조건에서는 이전 차이만 쓴 방법의 평균 오차가 더 작습니다.',
              'The simpler offset had lower error under this condition.',
            )
          : gain.updated < gain.simple
            ? t(
                '이 조건에서는 고정 모델에 개인 보정을 더한 쪽이 이전 차이만 쓴 방법보다 평균 오차가 작습니다.',
                'The updated model had lower average error than the simple offset under this condition.',
              )
            : t('두 방법의 평균 오차가 같습니다.', 'These methods had equal mean error.');
      q('interpret').textContent =
        note + t(' 표본별 결과와 개인별 변화는 다를 수 있습니다.', ' Individual outcomes can differ.');
    }
    function panel(key, parameters) {
      active = key;
      select('panel', active);
      q('run').hidden = active !== 'run';
      q('compare').hidden = active !== 'compare';
      root.classList.toggle('fg-on', active === 'fruit');
      if (active !== 'run') {
        play(false);
        scene.pause();
      }
      if (active === 'fruit' && !mealStudy) {
        const use = (parameters, minute) => {
          const next = S.FruitModel.world(parameters, original);
          run = next;
          at = minute;
          q('query').value = '';
          tau.value = String(T.reference);
          setup();
          panel('run');
          root.querySelector('.tg-toolbar').scrollIntoView({ block: 'nearest' });
        };
        mealStudy = S.FruitLab.create(root, t, scene, args, use, save, csv, (recipe) => {
          panel('update', recipe);
          root.querySelector('.tg-toolbar').scrollIntoView({ block: 'nearest' });
        });
      }
      if (active === 'update' && !updates)
        updates = S.MealUpdateLab.create(root, l, { ...args, original }, scene, save, csv);
      updates?.activate(active === 'update', parameters);
      mealStudy?.activate(active === 'fruit');
      if (active === 'compare') {
        scene.update(T.sample(path, at));
        refresh();
      } else if (active === 'run') seek(at);
    }
    group('panel', panel);
    group('site', (value) => {
      site = value;
      refresh();
    });
    on(q('group'), 'change', refresh);
    function clear() {
      version++;
      q('file').value = '';
      q('pick').disabled = false;
      inform('message');
      q('mine').replaceChildren();
      q('mine').hidden = q('clear').hidden = true;
    }
    click('clear', clear);
    click('template', () => csv(G.template(), 'hwm-paired-checks'));
    click('pick', () => q('file').click());
    on(q('file'), 'change', async () => {
      const file = q('file').files[0];
      if (!file) return;
      clear();
      const token = version;
      q('pick').disabled = true;
      try {
        if (file.size > G.maximum) throw new RangeError('size');
        const text = await file.text();
        if (closed || token !== version) return;
        const r = G.compare(text);
        q('mine').innerHTML = V.bars(
          t,
          r.mae,
          t('내 기록 · ', 'On device · ') + r.pairs + ' / ' + r.observed + t('쌍', ' pairs'),
        );
        q('mine').hidden = q('clear').hidden = false;
      } catch (e) {
        if (closed || token !== version) return;
        const notes = {
          size: t('31일 이내의 512 KiB 이하 기록을 선택하세요.', 'Choose up to 31 days and 512 KiB.'),
          order: t(
            '15분 간격의 음수 분부터 0까지 중복 없이 정렬하세요.',
            'Use unique increasing 15-minute ends up to zero.',
          ),
          value: t(
            '값은 20–600 mg/dL 범위의 숫자로 입력하거나 비워 두세요.',
            'Enter values from 20 to 600 mg/dL or leave the field blank.',
          ),
          few: t(
            '직전 15분 센서값이 있는 측정 쌍이 5개 이상 필요합니다.',
            'Supply at least five paired checks with a sensor value 15 minutes earlier.',
          ),
        };
        inform(
          'message',
          Object.hasOwn(notes, e.message)
            ? notes[e.message]
            : t(
                '양식의 세 열과 숫자 형식을 확인하세요.',
                'Check the three template columns and number format.',
              ),
        );
      } finally {
        if (!closed && token === version) q('pick').disabled = false;
      }
    });
    setup();
    if (args.text) {
      q('query').value = args.text;
      apply();
    }
    if (args.mealUpdate) panel('update');
    else if (args.agreement) panel('compare');
    else if (args.foodStudy) panel('fruit');
    return {
      dispose() {
        closed = true;
        version++;
        controller.abort();
        cancelAnimationFrame(frame);
        mealStudy?.dispose();
        updates?.dispose();
        scene.dispose();
        plot.dispose();
        root.replaceChildren();
      },
    };
  }
  S.TissueLab = Object.freeze({ create });
})(globalThis.HWMStudio);
