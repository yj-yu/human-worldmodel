/* The fixed trajectory never consumes outcomes. Rolling forecasts consume
 * only measurements available at each issue. The 3D view receives a readout. */
(function (S) {
  'use strict';
  const M = S.MealPathModel,
    V = S.MealPathView,
    A = S.MealPathData;
  const { number } = S.FruitView;
  function create(root, l, on, save, csv, seek, pause, showProbe) {
    const { t } = l,
      q = (k) => root.querySelector('#mp-' + k);
    const min = t('분', ' min');
    const text = (k, s) => (q(k).textContent = s);
    const marks = Array.from(root.querySelectorAll('[data-mp-at]'));
    const fields = M.steps.map((_, i) => q('input' + i));
    const studies = Array.from(root.querySelectorAll('[data-mp-site]'));
    const next = S.MealNextLab.create(root, t, on, save, csv, pause, draw, showProbe);
    let live = false;
    let issued = null,
      age = 0,
      site = 'duke',
      main = A.initial,
      other = 'gru';
    function pointErrors() {
      const idx = M.steps.findIndex((at) => at >= age);
      for (const [id, method] of [
        ['first', main],
        ['second', other],
      ]) {
        const el = q('error-' + id);
        if (!el) continue;
        el.hidden = !issued || idx < 0;
        el.textContent = el.hidden
          ? ''
          : '+' +
            M.steps[idx] +
            min +
            t(' 오차 ', ' MAE ') +
            A.scores[site].methods[method].point_mae[idx].toFixed(2);
      }
    }
    function evidence() {
      const data = V.study(t, site, main, other);
      q('metrics').innerHTML = data.metrics;
      text('verdict', data.message);
      text('best', data.best);
      pointErrors();
      for (const el of studies) el.setAttribute('aria-pressed', String(el.dataset.mpSite === site));
    }
    function forget() {
      for (const el of fields) {
        el.value = '';
        el.disabled = true;
      }
      q('reveal').checked = false;
      q('manual').hidden = q('checked').hidden = true;
      text('checked', '');
    }
    function clear() {
      issued = null;
      next.erase();
      pointErrors();
      forget();
      q('chart').replaceChildren();
      q('results').hidden = true;
      q('play').disabled = q('csv').disabled = true;
      for (const k of ['at', 'readout', 'breakdown', 'scope', 'why', 'reveal-label']) text(k, '');
      for (const [i, el] of marks.entries()) {
        el.removeAttribute('aria-label');
        el.removeAttribute('aria-current');
        for (const k of ['first', 'second', 'truth']) text(k + i, '');
      }
    }
    function rolling(flag) {
      if (q('panel').hidden || live === flag) return;
      pause();
      live = flag;
      next.activate(true, live);
      if (live) q('reveal').checked = true;
      draw();
    }
    on(root.querySelector('#mq-fixed'), 'click', () => rolling(false));
    on(root.querySelector('#mq-rolling'), 'click', () => rolling(true));
    function activate(flag) {
      q('panel').hidden = !flag;
      if (!flag) live = false;
      next.activate(flag, live);
      root.querySelector('#mh-endpoint').hidden = flag;
      clear();
      if (!flag) {
        site = 'duke';
        main = A.initial;
        other = 'gru';
        q('explain').open = q('band').checked = false;
      }
      q('method').value = main;
      q('compare').value = other;
      if (flag) evidence();
    }

    // Only the visible outcomes are ever displayed, scored or passed to the
    // tissue view. Rewinding discards later manual entries immediately.
    function read() {
      const { sim, lap, base } = issued;
      const reveal = q('reveal').checked;
      q('manual').hidden = sim || !reveal;
      text(
        'reveal-label',
        sim
          ? t('지나온 시각의 모의 결과 대조', 'Compare elapsed simulation')
          : t('지나온 시각의 센서값 직접 대조', 'Check readings as they arrive'),
      );
      return M.steps.map((at, i) => {
        const arrived = reveal && age >= at,
          el = fields[i];
        el.disabled = !arrived || sim;
        if (el.disabled) el.value = '';
        if (!arrived) return null;
        const v = sim ? lap.reading(at) : el.valueAsNumber;
        return v >= 20 && v <= 600 ? v - base : null;
      });
    }
    function score(truth, a, b) {
      const count = truth.filter(Number.isFinite).length;
      let note = '';
      if (fields.some((el) => !el.disabled && !el.validity.valid))
        note = t('센서값은 20~600 mg/dL 범위에서 입력하세요.', 'Enter readings within 20–600 mg/dL.');
      else if (count) {
        const mae = (rows) =>
          truth.reduce((s, v, i) => s + (v === null ? 0 : Math.abs(rows[i].center - v)), 0) / count;
        note =
          count +
          '/4 · ' +
          t('평균 절대오차 ', 'MAE ') +
          V.name(t, main) +
          ' ' +
          mae(a).toFixed(1) +
          ' / ' +
          V.name(t, other) +
          ' ' +
          mae(b).toFixed(1) +
          ' mg/dL';
        if (count === 4) {
          const all = truth.every((v, i) => v >= a[i].low && v <= a[i].high);
          note += all
            ? t(' · 첫 모형 구간에 네 점 모두 포함', ' · All four within first band')
            : t(' · 첫 모형 구간을 벗어난 점이 있습니다.', ' · Outside the first band at one or more times.');
        }
      } else if (q('reveal').checked)
        note =
          age < 75
            ? t('75분부터 결과를 대조합니다.', 'The first check is at 75 min.')
            : t('비교할 값을 채우세요.', 'Enter a reading to check.');
      text('checked', note);
      q('checked').hidden = !note;
    }

    function draw() {
      if (!issued) return;
      const { pred, sim, last } = issued;
      const truth = read();
      pointErrors();
      const stamp = '+' + age + min;
      text('at', stamp);
      const slider = q('time');
      slider.value = String(age);
      slider.style.setProperty('--tg-value', ((age - 60) * 100) / 60 + '%');
      slider.setAttribute('aria-valuetext', stamp);
      const { a, b, first, second } = live
        ? next.draw(issued, age, truth)
        : { a: pred[main], b: pred[other], first: V.name(t, main), second: V.name(t, other) };
      if (!live) q('chart').innerHTML = V.chart(age, a, b, last, truth, q('band').checked);
      for (const [i, el] of marks.entries()) {
        const at = M.steps[i],
          v = truth[i];
        const valA = a[i] ? number(a[i].center) : '—',
          valB = b[i] ? number(b[i].center) : '—';
        text('first' + i, valA);
        text('second' + i, valB);
        text('truth' + i, v === null ? '' : number(v));
        q('truth' + i).hidden = v === null;
        const measured =
          v === null ? '' : (sim ? t(', 모의 결과 ', ', Simulation ') : t(', 센서값 ', ', CGM ')) + number(v);
        el.setAttribute(
          'aria-label',
          at + min + ', ' + first + ' ' + valA + ', ' + second + ' ' + valB + measured + ' mg/dL',
        );
        if (age === at) el.setAttribute('aria-current', 'time');
        else el.removeAttribute('aria-current');
      }
      if (live) return;
      const index = M.steps.findIndex((time) => time >= age);
      const point = a[index],
        at = '+' + point.at + min;
      const range = number(point.low) + ' … ' + number(point.high);
      text('readout', at + ' · ' + V.name(t, main) + t(' 구간 ', ' band ') + range + ' mg/dL');
      const offset = point.center - pred.decay[index].center;
      let explanation;
      if (main === 'linear' || main === 'gru') {
        explanation =
          t('감쇠 보정 ', 'Decay ') +
          number(pred.decay[index].center) +
          t(' · 학습 보정 ', ' · Learned correction ') +
          number(offset) +
          ' mg/dL';
      } else
        explanation = {
          hold: t(
            '60분에 관측한 변화량을 그대로 유지합니다.',
            'Carry forward the change observed at 60 min.',
          ),
          body: t('센서 입력을 제외한 가상 조직액의 변화입니다.', 'Tissue simulation without CGM inputs.'),
          decay: t(
            '60분 모의 오차에 45분의 감쇠 시간을 적용합니다.',
            'The gap at 60 min decays with a 45-min time constant.',
          ),
          sensor: t(
            '전신 모의를 뺀 별도 신경망입니다.',
            'A separately trained model with no body simulation.',
          ),
        }[main];
      text('breakdown', explanation);
      text(
        'scope',
        sim
          ? t(
              '노란색은 모의 센서입니다. 개인의 실제 반응은 다를 수 있습니다.',
              'Gold shows simulated readings. Individual responses may differ.',
            )
          : t(
              '노란색은 입력 센서입니다. 이후의 기록은 대조에만 씁니다.',
              'Gold shows entered values. Later readings are only used for comparison.',
            ),
      );
      score(truth, a, b);
      showProbe({ future: a, truth, label: V.name(t, main) });
    }

    function update(lap, at, sim, raw, summary, record, moments) {
      age = at;
      const ready =
        age >= 60 &&
        raw?.length === 4 &&
        summary &&
        raw.every((v) => Number.isFinite(v) && v >= 20 && v <= 600);
      q('wait').hidden = !!ready;
      if (!ready) {
        clear();
        showProbe(null);
        q('go').hidden = age >= 60;
        text(
          'why',
          age < 60
            ? t('60분에 내는 예측입니다.', 'Forecasts are issued at 60 min.')
            : t(
                '네 센서값과 직전 하루 요약을 채우세요.',
                'Apply four readings and enter the prior-day summary.',
              ),
        );
        return;
      }
      const values = [...raw, ...summary];
      if (
        !issued ||
        lap !== issued.lap ||
        sim !== issued.sim ||
        record !== issued.record ||
        values.some((v, i) => v !== issued.values[i])
      ) {
        forget();
        next.erase();
        q('reveal').checked = live;
        issued = {
          lap,
          record,
          moments: moments?.slice(),
          values,
          base: raw[0],
          last: raw[3] - raw[0],
          sim,
          pred: M.issue(lap.ref, raw, ...summary, age),
        };
      }
      q('play').disabled = q('csv').disabled = false;
      q('results').hidden = false;
      draw();
    }

    on(q('method'), 'change', () => {
      if (q('method').value === other) other = main;
      main = q('method').value;
      q('compare').value = other;
      evidence();
      draw();
    });
    on(q('compare'), 'change', () => {
      if (q('compare').value === main) main = other;
      other = q('compare').value;
      q('method').value = main;
      evidence();
      draw();
    });
    for (const el of studies)
      on(el, 'click', () => {
        site = el.dataset.mpSite;
        evidence();
      });
    for (const el of marks) on(el, 'click', () => seek(Number(el.dataset.mpAt)));
    for (const el of fields)
      on(el, 'input', () => {
        pause();
        draw();
      });
    on(q('go'), 'click', () => seek(60));
    on(q('time'), 'input', () => seek(q('time').valueAsNumber));
    for (const k of ['reveal', 'band']) on(q(k), 'change', draw);
    on(q('csv'), 'click', () => {
      if (issued) csv(M.csv(issued.pred), 'hwm-meal-path');
    });
    on(q('weights'), 'click', () => {
      const bundle = {
        purpose: 'Experimental second-hour sensor forecast. Intervals undercovered in external testing.',
        source:
          'Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek. BUT CGM v1.0.0. PhysioNet doi:10.13026/hv8f-3w60. CC BY 4.0.',
        changes: 'Unit conversion, selection of meal windows, participant-weighted training and calibration.',
        method: 'tools/evidence/MEAL_PATH.md',
        units: 'Change from baseline, mg/dL. Times in minutes.',
        model: A.model,
      };
      save(
        new Blob([JSON.stringify(bundle, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-path.json',
      );
    });
    return { update, activate, clear, rolling };
  }
  S.MealPathLab = Object.freeze({ create });
})(globalThis.HWMStudio);
