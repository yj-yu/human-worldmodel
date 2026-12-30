/* Reversible one-hour replay. Model selection never changes the simulated body.
 * Check the endpoint in a separate handler that does not issue predictions. */
(function (S) {
  'use strict';
  const H = S.MealHourModel,
    A = S.MealHourData;
  const { number } = S.FruitView;
  function create(root, l, save, csv, seek, pause) {
    const { t } = l;
    const q = (k) => root.querySelector('#mh-' + k);
    const fields = H.clock.map((_, i) => q('input' + i));
    const name = (k) => S.MealHourView.name(t, k);
    const mins = t('분', ' min');
    const ctrl = new AbortController();
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal: ctrl.signal });
    const click = (k, fn) => on(q(k), 'click', fn);
    const elements = (k) => root.querySelectorAll('[data-mh-' + k + ']');
    const toggle = (k, fn) => {
      for (const el of elements(k)) on(el, 'click', () => fn(el.getAttribute('data-mh-' + k)));
    };
    const press = (k, v) => {
      for (const el of elements(k))
        el.setAttribute('aria-pressed', String(el.getAttribute('data-mh-' + k) === String(v)));
    };
    const note = (k, txt = '') => {
      q(k).textContent = txt;
      q(k).hidden = !txt;
    };
    let method = 'residual',
      site = 'duke',
      sim = true;
    let lap = null,
      age = 0,
      raw = null,
      rows = [],
      zero = null,
      moments = null,
      fileSource = null;
    let useDay = false,
      usePath = false,
      micro = false;
    const probe = S.MealProbe.create(root, l, on, seek);
    const path = S.MealPathLab.create(root, l, on, save, csv, seek, pause, (series) => observe(null, series));
    const day = S.MealDayLab.create(
      root,
      t,
      on,
      save,
      csv,
      pause,
      (edited) => {
        if (edited) clearCheck();
        evidence();
        draw();
      },
      (input, at) => {
        sim = false;
        moments = at;
        fileSource = day.origin();
        raw = input;
        clearCheck();
        note('error');
        draw();
      },
    );
    const pct = (v) => (100 * v).toFixed(1) + '%';
    function evidence() {
      if (usePath) return;
      press('method', method);
      press('site', site);
      if (useDay) return day.evidence(site);
      const data = A.scores[site];
      const by = (c) => data.methods[method + '_' + c];
      q('metrics').innerHTML = [30, 60]
        .map((c) => {
          const r = by(c);
          return `<div><span>${name(method)} · +${c}${mins}</span>
          <b>${r.mae.toFixed(2)} <small>mg/dL</small></b>
          <span>${t('구간 포함률 ', 'Covered ')}${pct(r.coverage)}</span></div>`;
        })
        .join('');
      const size = t(
        data.people + '명 · ' + data.meals + '끼',
        data.people + ' people · ' + data.meals + ' meals',
      );
      const comparison =
        site === 'brno' ? t('사람별 교차 검증', 'Held-out people') : t('외부 검증', 'External test');
      const delta = by(60).mae - by(30).mae;
      const diff = t('120분 평균 절대오차 변화 ', 'Change in 120-min MAE ') + number(delta, 2) + ' mg/dL';
      const decay = data.methods.decay_60.mae;
      const same =
        method === 'decay'
          ? ''
          : t(' 같은 60분 값으로 감쇠 보정한 오차는 ', ' With the same 60-min reading, decay MAE was ') +
            decay.toFixed(2) +
            t(' mg/dL입니다.', ' mg/dL.');
      q('verdict').textContent = size + ' · ' + comparison + ' · ' + diff + '.' + same;
    }
    function clearCheck() {
      q('outcome').value = '';
      q('reveal').checked = false;
      q('extra').hidden = true;
      note('reality');
    }
    function check() {
      // This branch never sends the eventual outcome to H.replay().
      q('extra').hidden = sim || !q('reveal').checked || age < 120;
      note('reality');
      if (!q('reveal').checked || age < 120 || !rows.length || zero === null) return null;
      const value = sim ? lap.reading(120) : q('outcome').valueAsNumber;
      if (!Number.isFinite(value) || value < 20 || value > 600) {
        note(
          'reality',
          t(
            '비교할 120분 값은 20–600 mg/dL 범위로 입력하세요.',
            'Enter a 120-minute reading from 20 to 600 mg/dL for comparison.',
          ),
        );
        return null;
      }
      const result = value - zero;
      const source = sim
        ? t('120분 모의 변화 ', 'Simulated 120-min change ')
        : t('입력한 120분 변화 ', 'Entered 120-min change ');
      const errors = rows
        .map(
          (r, i) =>
            (useDay ? day.caption(i) : '+' + r.cutoff + mins) + ' ' + Math.abs(r.center - result).toFixed(1),
        )
        .join(' / ');
      note(
        'reality',
        source + number(result) + ' mg/dL · ' + t('절대오차 ', 'Absolute error ') + errors + ' mg/dL',
      );
      return result;
    }
    function terms() {
      q('components').hidden = !rows.length;
      for (const [i, c] of [30, 60].entries()) {
        const r = rows[i];
        for (const k of ['body', 'remaining', 'adjustment']) {
          q(k + c).textContent = r ? number(r.terms[k], 2) : '—';
        }
      }
    }
    function readings() {
      const clock = H.time(age);
      return sim ? clock.map(lap.reading) : raw?.slice(0, clock.length);
    }
    function observe(outcome, series = null) {
      if (micro && lap) {
        const prefix = readings();
        const values = prefix?.every((v) => v >= 20 && v <= 600) ? prefix : null;
        const label = sim
          ? t('모의 센서', 'CGM sim')
          : useDay
            ? (fileSource ?? day.origin())
            : t('입력 센서', 'Input CGM');
        probe.draw(lap, age, values, moments?.slice(0, values?.length || 0), outcome, label, series, usePath);
      } else probe.clear();
    }
    function bands() {
      terms();
      const outcome = check();
      observe(outcome);
      const points = [0, ...rows.flatMap((r) => [r.low, r.high])];
      if (outcome !== null) points.push(outcome);
      const a = Math.min(...points) - 3;
      const b = Math.max(...points) + 3;
      const x = (v) => pct((v - a) / (b - a));
      for (const [i, c] of [30, 60].entries()) {
        const r = rows[i];
        q('label' + c).textContent = useDay ? day.caption(i) : t(c + '분까지', 'Through ' + c + ' min');
        q('col' + c).textContent = useDay ? day.caption(i) : c + mins;
        q('est' + c).textContent = r ? number(r.center) : '—';
        const el = q('row' + c);
        const line = el.querySelector('.mh-line');
        line.hidden = !r;
        q('range' + c).textContent = r
          ? number(r.low) + ' … ' + number(r.high)
          : age < (useDay ? 60 : c)
            ? t('아직 관측 전', 'Not yet observed')
            : t('입력 대기', 'Awaiting readings');
        if (!r) {
          line.removeAttribute('style');
          continue;
        }
        line.style.setProperty('--start', x(r.low));
        line.style.setProperty('--length', pct((r.high - r.low) / (b - a)));
        line.style.setProperty('--at', x(r.center));
        line.style.setProperty('--zero', x(0));
        line.querySelector('em').hidden = outcome === null;
        if (outcome !== null) line.style.setProperty('--goal', x(outcome));
        else line.style.removeProperty('--goal');
      }
      note(
        'shift',
        rows.length === 2
          ? (useDay
              ? t('비교 모형 대비 ', 'Difference from comparator ')
              : t('30분 예측에서 ', 'Forecast revision ')) +
              number(rows[1].center - rows[0].center) +
              (useDay ? ' mg/dL' : t(' mg/dL 바뀌었습니다.', ' mg/dL.'))
          : '',
      );
    }
    function draw() {
      if (!lap) return;
      const clock = H.time(age);
      const use = readings();
      press('source', sim ? 'sim' : 'local');
      press('jump', age);
      q('at').textContent = l.at(lap.body.start, lap.start + age) + ' · +' + age + mins;
      q('local').hidden = sim;
      for (const [i, el] of fields.entries()) {
        el.disabled = i >= clock.length;
        el.readOnly = sim;
        if (sim || el.disabled || use?.[i] !== undefined) el.value = use?.[i] ?? '';
      }
      let msg = '';
      rows = [];
      zero = null;
      const ready = useDay && day.update(age, sim, use?.[0], usePath);
      if (usePath) {
        path.update(lap, age, sim, use, ready ? day.settings() : null, day.history(), moments);
        q('note').textContent =
          !sim && use?.length !== clock.length
            ? t('현재까지의 값을 입력하고 적용하세요.', 'Enter available readings and apply.')
            : (sim ? t('가상 센서', 'Simulated CGM') : (fileSource ?? day.origin())) +
              t(' · 60분부터 경로 비교', ' · Compare from 60 min');
        return;
      }
      if (use?.length >= (useDay ? 4 : 3) && (!useDay || ready)) {
        try {
          rows = useDay ? day.forecast(lap.ref, use, age) : H.replay(lap.ref, use, method, age);
          zero = use[0];
        } catch (err) {
          if (err.message !== 'readings') throw err;
          msg = t('센서값이 입력 범위를 벗어났습니다.', 'Readings are outside the accepted range.');
        }
      }
      if (!msg) {
        if (useDay && age < 60)
          msg = t(
            '60분으로 이동하면 하루 보정 결과를 비교합니다.',
            'Go to 60 min to compare with the day model.',
          );
        else if (age < 30)
          msg = t('30분으로 이동하면 첫 예측을 볼 수 있습니다.', 'Go to 30 min for the first forecast.');
        else if (!sim && (!raw || raw.length < clock.length))
          msg = t('현재 시점까지의 값을 채운 뒤 적용하세요.', 'Enter available readings and apply.');
        else
          msg =
            (sim
              ? t('가상 센서', 'Simulated CGM')
              : useDay
                ? (fileSource ?? day.origin())
                : t('직접 입력', 'Your readings')) +
            ' · ' +
            (useDay
              ? t('두 모형 모두 60분까지의 기록을 사용합니다.', 'Both models use readings through 60 min.')
              : age < 60
                ? t('60분에 같은 목표를 다시 예측합니다.', 'Revisit the forecast at 60 min.')
                : t(
                    '60분 값은 두 번째 예측에만 사용합니다.',
                    'Only the second issue uses the 60-min value.',
                  ));
      }
      q('note').textContent = msg;
      q('csv').disabled = !rows.length;
      q('reveal').disabled = !rows.length;
      q('action').textContent = sim
        ? t('120분으로 이동해 모의값과 비교', 'Compare with simulation at 120 min')
        : t('120분으로 이동해 측정값으로 확인', 'Check against a reading at 120 min');
      if (age < 120 || !rows.length) clearCheck();
      bands();
    }
    function clear() {
      path.clear();
      day.reset(useDay && sim);
      clearCheck();
      note('error');
      for (const el of fields) el.value = '';
      raw = null;
      moments = null;
      fileSource = null;
      rows = [];
      zero = null;
      q('csv').disabled = true;
      bands();
    }

    function apply() {
      if (sim || !lap) return;
      pause();
      const el = fields.slice(0, H.time(age).length);
      const values = el.map((q) => q.valueAsNumber);
      try {
        H.validate(values);
        raw = values;
        note('error');
      } catch {
        raw = raw?.length === 3 && raw.every((v, i) => v === values[i]) ? raw : null;
        note(
          'error',
          t('빈칸이나 범위를 확인하세요. 20–600 mg/dL', 'Check for blanks or values outside 20–600 mg/dL.'),
        );
        el.find((q) => !q.validity.valid)?.focus();
      }
      clearCheck();
      draw();
    }
    for (const [i, el] of fields.entries()) {
      on(el, 'input', () => {
        if (sim || !lap) return;
        pause();
        if (useDay) day.discard();
        // Editing only the fourth reading leaves the first issue intact.
        raw = i === 3 && raw ? raw.slice(0, 3) : null;
        if (moments) {
          // Preserve the actual file time for every unedited reading.
          moments[i] = H.clock[i];
          fileSource = t('수정 센서', 'Edited CGM');
        }
        clearCheck();
        note('error');
        draw();
      });
      on(el, 'keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          apply();
        }
      });
    }
    toggle('source', (source) => {
      if (sim === (source === 'sim')) return;
      pause();
      sim = source === 'sim';
      clear();
      draw();
    });
    toggle('jump', (j) => seek(Number(j)));
    toggle('method', (v) => {
      method = v;
      evidence();
      draw();
    });
    toggle('site', (v) => {
      site = v;
      evidence();
    });
    on(q('reveal'), 'change', () => {
      if (q('reveal').checked) {
        if (age !== 120) seek(120);
        if (!sim) {
          q('extra').hidden = false;
          q('outcome').focus();
        }
      } else clearCheck();
      bands();
    });
    on(q('outcome'), 'input', bands);
    click('apply', apply);
    click('clear', () => {
      pause();
      clear();
      draw();
    });
    click('csv', () => {
      if (lap && rows.length) csv(H.csv(rows), useDay ? 'hwm-meal-day' : 'hwm-meal-hour-' + method);
    });
    click('weights', () => {
      const data = {
        purpose: 'Retrospective group research only. Intervals can undercover after transfer.',
        source:
          'Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek. BUT CGM v1.0.0. PhysioNet doi:10.13026/hv8f-3w60. CC BY 4.0.',
        changes:
          'Converted units, selected meal windows, fitted robust updates and calibrated radii using held-out people.',
        method: 'tools/evidence/MEAL_HOUR.md',
        units: 'Change from baseline in mg/dL. Clock in minutes.',
        model: A.model,
      };
      save(
        new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-hour.json',
      );
    });
    function update(next, at, prior = false, detail = false, trajectory = false) {
      micro = detail;
      if (trajectory !== usePath) {
        usePath = trajectory;
        path.activate(trajectory);
      }
      if (prior !== useDay) {
        useDay = prior;
        if (prior && !['brno', 'duke'].includes(site)) site = 'duke';
        day.activate(prior);
      }
      if (next !== lap) clear();
      lap = next;
      if (at !== age) note('error');
      age = at;
      evidence();
      draw();
    }
    function close() {
      lap = null;
      q('components').open = q('explain').open = false;
      useDay = false;
      usePath = false;
      path.activate(false);
      micro = false;
      day.activate(false);
      sim = true;
      clear();
    }
    return {
      update,
      rolling: path.rolling,
      close,
      dispose() {
        close();
        probe.dispose();
        ctrl.abort();
      },
    };
  }
  S.MealHourLab = Object.freeze({ create });
})(globalThis.HWMStudio);
