/* The measurement panel runs beside the atlas and never mutates it.
 * Closing, leaving the panel or changing meals clears the private inputs. */
(function (S) {
  'use strict';
  const A = S.MealPairData,
    M = S.MealPairModel,
    V = S.MealPairView;
  const { icon } = S.WorldView;
  function create(root, t, on, save, csv, seek, play, inspect) {
    const q = (id) => root.querySelector('#mx-' + id),
      query = (s) => Array.from(root.querySelectorAll(s));
    const min = t('분', ' min');
    const group = query('[data-mx-source]'),
      views = query('[data-mx-view]'),
      tick = query('[data-mx-at]');
    const strips = [q('macro'), q('micro')];
    const fields = [
      ...V.grid.map((at) => [q('cgm' + at), at]),
      ...[0, ...M.times].map((at) => [q('meter' + at), at]),
    ];
    const sliders = [q('time'), q('minute')];
    const txt = (id, v) => (q(id).textContent = v);
    let lap = null,
      age = 0,
      source = 'group',
      menu = null,
      rows = [],
      method = 'paired',
      current = null;
    const pause = () => play(false);
    function reset() {
      for (const [el] of fields) {
        el.value = '';
        el.disabled = true;
      }
      q('inputs').open = false;
      q('terms').open = false;
      q('band').checked = false;
    }
    function close() {
      reset();
      lap = menu = current = null;
      source = 'group';
      method = 'paired';
      rows = [];
      q('panel').hidden = true;
      q('csv').disabled = true;
      for (const el of strips) {
        el.hidden = true;
        for (const b of el.querySelectorAll('b')) b.textContent = '—';
      }
      for (const key of ['plot', 'row', 'help', 'breakdown', 'origin']) q(key).replaceChildren();
      for (const b of tick) for (const val of b.querySelectorAll('b')) val.textContent = '—';
      root.classList.remove('mx-inspect');
    }
    function init(next, item) {
      reset();
      lap = next;
      menu = Object.hasOwn(A.menu, item) ? item : null;
      source = menu ? 'group' : 'sim';
      method = q('method').value = 'paired';
      group[0].disabled = !menu;
      q('panel').hidden = false;
    }
    function recorded(kind, at) {
      const start = q(kind + 0).valueAsNumber;
      const value = q(kind + at).valueAsNumber;
      return M.valid(start) && M.valid(value) ? value - start : null;
    }
    function draw() {
      if (!lap) return;
      const isGroup = source === 'group',
        manual = source === 'manual';
      for (const el of group) el.setAttribute('aria-pressed', String(el.dataset.mxSource === source));
      q('inputs').hidden = !manual;
      for (const [el, at] of fields) {
        el.disabled = !manual || at > age;
        if (el.disabled) el.value = '';
      }
      txt(
        'origin',
        isGroup
          ? t(
              '바스 연구 참가자 15명의 평균입니다. 각 사람과 음식을 뺀 모형으로 예측했습니다. 3D 인체는 같은 식사의 모의입니다.',
              'Means of 15 Bath participants. Each test person and food were held out. The 3D body simulates this meal.',
            )
          : manual
            ? t(
                '센서에 기록된 식전 값과 최근 두 값으로 계산합니다. 되감으면 이후 입력이 지워집니다.',
                'Uses your baseline and recent CGM readings. Rewinding clears later entries.',
              )
            : t(
                '가상 센서와 모의 혈액으로 예측을 확인합니다. 이 화면에는 실제 관측이 없습니다.',
                'Checks use simulated blood and CGM values. No study observations appear in this mode.',
              ),
      );
      const baseline = lap.sample(0);
      const body = (at) => {
        const sample = lap.sample(at);
        return [sample.blood - baseline.blood, sample.fluid - baseline.fluid];
      };
      const reading = (at) => {
        if (at > age) throw new RangeError('future reading');
        if (manual) return recorded('cgm', at);
        return lap.sensorAt(at, age) - lap.sensorAt(0, age);
      };
      const measure = (at) => {
        if (at > age) throw new RangeError('future measurement');
        return manual ? recorded('meter', at) : body(at)[0];
      };
      rows = M.points({ age, method, menu: isGroup ? menu : null, body, reading, measure });
      current = M.focus(rows, age);
      const ready = rows.some((r) => r?.result);
      q('csv').disabled = !ready;
      q('show').hidden = isGroup || method !== 'paired';
      const bands = !q('show').hidden && q('band').checked;
      q('plot').innerHTML = V.chart(rows, age, bands);
      txt('age', '+' + age + min);
      txt('when', '+' + age + min);
      for (const slider of sliders) {
        slider.setAttribute('aria-valuetext', '+' + age + min);
        slider.style.setProperty('--tg-value', (100 * age) / 120 + '%');
        slider.value = String(age);
      }
      for (const [i, el] of tick.entries()) {
        const row = rows[i],
          at = M.times[i];
        el.classList.toggle('mx-selected', !!row && row === current);
        if (age === at) el.setAttribute('aria-current', 'time');
        else el.removeAttribute('aria-current');
        const values = el.querySelectorAll('b');
        for (const j of [0, 1]) values[j].textContent = V.value(row?.result?.values[j]);
        el.setAttribute(
          'aria-label',
          '+' +
            at +
            min +
            ' · ' +
            [0, 1].map((j) => V.name(t, j ? 'sensor' : 'blood') + ' ' + values[j].textContent).join(', '),
        );
      }
      const kind = isGroup
        ? t('측정 평균', 'Measured mean')
        : manual
          ? t('입력', 'Input')
          : t('모의값', 'Simulation');
      txt(
        'markers',
        t('○ 예측', '○ Forecast') +
          ' · ◆ ' +
          kind +
          ' · ' +
          t('시각을 누르면 해당 결과를 확인합니다.', 'Pick a time to check its outcome.'),
      );
      q('row').innerHTML = V.row(t, current, source);
      const hasTerms = !!current?.result?.terms;
      q('terms').hidden = !hasTerms;
      q('breakdown').innerHTML = hasTerms ? V.parts(t, current) : '';
      const note = [];
      if (fields.some(([el]) => !el.disabled && !el.validity.valid))
        note.push(t('기기값은 20~600 mg/dL입니다.', 'Readings must be 20–600 mg/dL.'));
      if (!current) note.push(t('15분에 첫 예측을 만듭니다.', 'First forecast at +15 min.'));
      else if (!current.result) {
        const need = [
          0,
          ...(method !== 'hold' && current.from !== 15 ? [current.from - 15] : []),
          current.from,
        ].filter((at) => !M.valid(q('cgm' + at).valueAsNumber));
        const times = need.map((v) => (v ? '+' + v + min : t('식전', 'baseline'))).join(', ');
        note.push(t('필요한 센서값 · ', 'Missing CGM · ') + times);
      } else if (age < current.at)
        note.push(
          t('측정 시각이 되면 두 값을 대조합니다.', 'Checks appear when the target time is reached.'),
        );
      else if (isGroup)
        note.push(
          t(
            '개인별 절대오차를 먼저 계산한 뒤 평균했습니다.',
            'MAE is the mean of individual absolute errors.',
          ),
        );
      else if (method === 'body')
        note.push(
          t(
            '전신의 혈액과 조직액 변화를 그대로 표시합니다.',
            'Shows raw blood and tissue changes from the body.',
          ),
        );
      if (bands && current?.result)
        note.push(
          t('각 예측에 ±', 'Both forecasts ±') +
            current.result.half.toFixed(1) +
            t(
              ' mg/dL · 외부 자료에서 목표 포함률에 못 미쳤습니다.',
              ' mg/dL · Coverage was lower in external data.',
            ),
        );
      q('help').hidden = !note.length;
      txt('help', note.join(' '));
      q('earlier').disabled = age === 0;
      q('step').innerHTML =
        age === 120
          ? icon('undo', 14) + t('처음부터', 'Restart')
          : icon('play', 14) + t('15분 진행', 'Step 15 min');
      q('advance').innerHTML = q('step').innerHTML;
      for (const el of strips) {
        el.querySelector('.mx-source').textContent = V.name(t, source);
        el.querySelector('.mx-now').textContent = current
          ? '+' + current.from + ' → +' + current.at + min
          : t('첫 예측 +15분', 'First issue +15 min');
        const nums = el.querySelectorAll('b');
        for (const j of [0, 1]) nums[j].textContent = V.value(current?.result?.values[j]);
      }
    }
    function update(next, at, item, micro) {
      if (next !== lap) init(next, item);
      age = at;
      q('macro').hidden = micro;
      q('micro').hidden = !micro;
      root.classList.toggle('mx-inspect', micro);
      draw();
    }
    for (const slider of sliders) on(slider, 'input', () => seek(slider.valueAsNumber));
    for (const el of tick) on(el, 'click', () => seek(Number(el.dataset.mxAt)));
    for (const step of [q('step'), q('advance')])
      on(step, 'click', () => seek(age === 120 ? 0 : Math.min(120, 15 * (1 + Math.floor(age / 15)))));
    on(q('earlier'), 'click', () => seek(Math.max(0, 15 * (Math.ceil(age / 15) - 1))));
    for (const el of group)
      on(el, 'click', () => {
        if (el.disabled || el.dataset.mxSource === source) return;
        pause();
        reset();
        source = el.dataset.mxSource;
        q('inputs').open = source === 'manual';
        draw();
      });
    for (const [el] of fields)
      on(el, 'input', () => {
        pause();
        draw();
      });
    on(q('clear'), 'click', () => {
      pause();
      reset();
      q('inputs').open = true;
      draw();
    });
    on(q('method'), 'change', () => {
      method = q('method').value;
      draw();
    });
    on(q('band'), 'change', draw);
    for (const el of views) on(el, 'click', () => inspect(el.dataset.mxView));
    on(q('jump'), 'click', () => inspect('capillary'));
    on(q('csv'), 'click', () => {
      if (lap && rows.some((r) => r?.result)) csv(M.csv(rows, method, source), 'hwm-blood-and-sensor');
    });
    on(q('weights'), 'click', () => {
      const data = {
        purpose: 'Experimental changes from fasting levels. No medical use. No personal data.',
        credit:
          'Javier Gonzalez, Mendeley Data v1, doi:10.17632/3m82byt9s3.1. CC BY 4.0 (creativecommons.org/licenses/by/4.0/)',
        changes:
          'Converted units, subtracted baselines, fitted paired regressions and estimated one-time coverage widths.',
        details: 'tools/evidence/MEAL_PAIR.md',
        model: A.model,
      };
      save(
        new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-blood-and-sensor.json',
      );
    });
    return { update, close };
  }
  S.MealPairLab = Object.freeze({ create });
})(globalThis.HWMStudio);
