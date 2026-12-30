/* The 15-minute preview and the fixed 60-minute path share a replay clock.
 * Local coefficients belong to the active inputs and never enter downloads. */
(function (S) {
  'use strict';
  const M = S.MealNextModel,
    V = S.MealNextView,
    A = S.MealNextData;
  const { number } = S.FruitView;
  function create(root, t, on, save, csv, pause, redraw, showProbe) {
    const q = (k) => root.querySelector('#mq-' + k),
      p = (k) => root.querySelector('#mp-' + k);
    const text = (k, v) => (p(k).textContent = v);
    const min = t('분', ' min'),
      label = (k) => V.name(t, k);
    const selectors = [q('method'), q('compare')];
    const cohorts = Array.from(root.querySelectorAll('[data-mq-site]'));
    const readings = Array.from(p('fields').querySelectorAll('input'));
    let active = false,
      source = null,
      profile = null,
      rows = [],
      site = 'duke',
      slot = 0,
      auto = true;
    function evidence() {
      for (const el of selectors) el.dataset.previous = el.value;
      const stats = V.metrics(t, site, selectors[0].value, selectors[1].value, slot);
      q('metrics').innerHTML = stats.cards;
      q('verdict').textContent = stats.note;
      for (const el of cohorts) el.setAttribute('aria-pressed', String(el.dataset.mqSite === site));
    }
    function erase() {
      q('strip').hidden = true;
      q('strip').replaceChildren();
      q('why').hidden = true;
      q('math').replaceChildren();
      q('hint').textContent = '';
      q('context').hidden = true;
      q('csv').disabled = true;
      delete q('mid').dataset.changed;
      q('mid').value = '';
      q('mid').disabled = true;
      rows = [];
      source = null;
      profile = null;
    }
    function reset() {
      erase();
      slot = 0;
      site = 'duke';
      auto = true;
      selectors[0].value = A.initial;
      selectors[1].value = 'local';
      q('explain').open = q('why').open = false;
    }
    reset();
    function activate(enabled, rolling) {
      active = enabled && rolling;
      q('modes').hidden = !enabled;
      q('fixed').setAttribute('aria-pressed', String(!active));
      q('rolling').setAttribute('aria-pressed', String(active));
      for (const k of ['original', 'study', 'export', 'explain']) p(k).hidden = active;
      q('pick').hidden = q('appendix').hidden = !active;
      text('band-label', active ? t('한 점 90% 구간', '90% per step') : t('동시 90% 구간', 'Joint 90% band'));
      if (!enabled) reset();
      if (!active) {
        p('band').disabled = false;
        q('strip').hidden = q('why').hidden = true;
        q('strip').replaceChildren();
      } else evidence();
    }
    function prepare(issued, age) {
      if (source === issued) return;
      erase();
      source = issued;
      const { sim, lap, record, values } = issued;
      profile = M.context(sim, record, values[4], values[5]);
      const mid = q('mid');
      mid.disabled = false;
      mid.readOnly = sim;
      mid.value = sim ? lap.middleReading(age) : (record?.middleReading?.value ?? '');
      for (const el of selectors) el.querySelector('option[value=local]').disabled = !profile.local;
      const preferred = profile.local ? 'local' : 'pooled';
      if (auto || selectors.some((el) => el.value === 'local' && !profile.local)) {
        selectors[0].value = A.initial;
        selectors[1].value = preferred;
        auto = true;
      }
    }
    function detail() {
      const v = q('mid').valueAsNumber;
      const { sim, record, base } = source;
      const exact = record?.middleReading;
      const isFile = exact && v === exact.value && !q('mid').dataset.changed;
      const time = isFile ? exact.at : 45;
      let note = '';
      if (!q('mid').validity.valid) note = t('45분 값은 20~600 mg/dL입니다.', 'Use 20–600 mg/dL for +45.');
      else if (!M.valid(v))
        note = t('45분 값을 넣으면 75·90분 보정도 가능합니다.', 'Add +45 to fit the +75 and +90 steps.');
      else if (time !== 45) note = '+' + time + min + ' · ';
      if (profile.local) {
        const origin = sim
          ? t('모의 하루', 'Simulated day')
          : record?.example
            ? t('CSV 예시', 'Example CSV')
            : t('내 CSV', 'Your CSV');
        note +=
          (note && time === 45 ? ' ' : '') +
          origin +
          ' · ' +
          t(`${profile.count}개 구간으로 기기에서 학습`, `Trained on ${profile.count} windows here`);
      } else if (sim)
        note +=
          ' ' +
          t(
            '현재 하루 요약으로 모의 학습 범위를 벗어났습니다.',
            'Day summaries outside the synthetic range.',
          );
      else
        note +=
          ' ' +
          (record
            ? t(
                '연속 구간이 부족해 개인 보정을 쓸 수 없습니다.',
                'Not enough consecutive bins for local fitting.',
              )
            : t('개인 보정에는 직전 하루 CSV가 필요합니다.', 'Load the previous day as CSV to fit locally.'));
      q('hint').textContent = note.trim();
      return M.valid(v) ? { at: time, value: v, sensor: v - base } : null;
    }
    function check(truth, a, b) {
      const common = truth.map((v, i) => (v !== null && a[i] && b[i] ? i : -1)).filter((i) => i >= 0);
      let message = '';
      if (readings.some((el) => !el.disabled && !el.validity.valid))
        message = t('센서값은 20~600 mg/dL입니다.', 'Use 20–600 mg/dL for CGM.');
      else if (common.length) {
        const loss = (list) =>
          (common.reduce((s, i) => s + Math.abs(list[i].center - truth[i]), 0) / common.length).toFixed(1);
        message =
          t(`같은 ${common.length}개 시점의 평균 절대오차`, `MAE on ${common.length} shared checks`) +
          ' · ' +
          label(selectors[0].value) +
          ' ' +
          loss(a) +
          ' / ' +
          label(selectors[1].value) +
          ' ' +
          loss(b) +
          ' mg/dL';
      }
      p('checked').hidden = !message;
      text('checked', message);
    }
    function strip(elapsed, a, b) {
      const through = 60 + 15 * slot,
        at = through + 15;
      const value = (point) => (point ? number(point.center) : '—');
      const caption = elapsed === 120 ? t('마지막 예측', 'Last forecast') : t('다음 센서 예측', 'Next CGM');
      q('strip').hidden = false;
      q('strip').innerHTML =
        `<span>${caption} · +${at}${min} · ${t('식전 대비', 'vs baseline')}</span><span><b>${value(a)}</b> / <b>${value(b)}</b> mg/dL</span>${S.WorldView.icon('down', 14)}`;
      q('strip').setAttribute(
        'aria-label',
        caption +
          ' +' +
          at +
          min +
          t(' · 식전 대비 ', ' · Change from start ') +
          label(selectors[0].value) +
          ' ' +
          value(a) +
          ', ' +
          label(selectors[1].value) +
          ' ' +
          value(b) +
          ' mg/dL',
      );
    }
    function focus(age, a, b) {
      const k = selectors[0].value;
      const issue = A.model.issues[slot];
      const at = '+' + (issue + 15) + min;
      const point = a[slot],
        other = b[slot];
      const sourceTag = '+' + issue + ' → ' + at + ' · ';
      const waiting =
        ['local', 'pooled'].includes(k) && slot < 2 && !M.valid(q('mid').valueAsNumber)
          ? t('+45분 센서값이 필요합니다.', 'Add the +45 min reading for this model.')
          : t(
              '직전 센서값을 채우면 다음 예측이 열립니다.',
              'Enter the previous reading to see the next forecast.',
            );
      let value = waiting;
      if (point) {
        value = label(k) + ' ' + number(point.center);
        if (point.half !== null)
          value += ' (' + number(point.center - point.half) + ' … ' + number(point.center + point.half) + ')';
        value += ' mg/dL';
      }
      text('readout', sourceTag + value);
      const detail = point?.parts ? point : other?.parts ? other : null;
      q('why').hidden = !detail;
      const model = point?.parts ? k : selectors[1].value;
      q('math').innerHTML = detail ? V.terms(t, model, detail) : '';
      if (!point || !other) {
        text(
          'breakdown',
          point
            ? t('비교 모형에 필요한 세 시점의 값이 부족합니다.', 'The other method needs an earlier reading.')
            : '',
        );
      } else {
        const d = detail || other;
        const who = detail ? model : selectors[1].value;
        text(
          'breakdown',
          label(who) + ' · ' + t('직전 센서값에서 ', 'From latest CGM ') + number(d.change) + ' mg/dL',
        );
      }
      strip(age, point, other);
    }
    function draw(issued, age, truth) {
      prepare(issued, age);
      q('context').hidden = false;
      const mid = detail();
      const { sim, base, values, last } = issued;
      const start = [values[2], mid?.value ?? null, values[3]];
      rows = M.replay(profile, base, start, truth, age);
      const [first, second] = selectors.map((el) => el.value);
      const list = (k) => rows.map((row) => row?.values[k] ?? null);
      const a = list(first),
        b = list(second);
      slot = Math.min(3, Math.floor((age - 60) / 15));
      q('csv').disabled = !rows.some(Boolean);
      p('chart').innerHTML = V.chart(age, a, b, last, truth, p('band').checked);
      text(
        'reveal-label',
        sim
          ? t('시각에 맞춰 모의 센서값 반영', 'Receive simulated CGM over time')
          : t('시각에 맞춰 센서값 직접 입력', 'Enter readings as they arrive'),
      );
      text(
        'scope',
        sim
          ? t(
              '노란색은 모의 센서입니다. 모의 하루는 예시 곡선을 선택한 중앙값과 사분위 범위에 맞춥니다.',
              'Gold is simulated CGM. A synthetic day is scaled to the selected median and IQR.',
            )
          : t(
              '노란색은 입력 센서입니다. 값이 들어오면 다음 예측에 사용합니다.',
              'Gold indicates entered CGM values. Each new reading informs the following forecast.',
            ),
      );
      p('band').disabled = profile.spread === null;
      if (p('band').disabled) {
        p('band').checked = false;
        text('band-label', t('구간은 하루 CSV 필요', 'Bands need CSV'));
      } else text('band-label', t('한 점 90% 구간', '90% per step'));
      focus(age, a, b);
      check(truth, a, b);
      evidence();
      const sampleTime = issued.moments?.[3] ?? 60;
      showProbe({
        rolling: true,
        mid,
        truth,
        label: label(first),
        future: a.filter(Boolean).map((v) => (v.from === 60 ? { ...v, from: sampleTime } : v)),
      });
      return { a, b, first: label(first), second: label(second) };
    }
    on(q('mid'), 'input', () => {
      if (active && source && !source.sim) {
        q('mid').dataset.changed = 'true';
        pause();
        redraw();
      }
    });
    for (const [i, el] of selectors.entries())
      on(el, 'change', () => {
        if (!active) return;
        auto = false;
        const other = selectors[1 - i];
        if (el.value === other.value)
          other.value = el.dataset.previous || (el.value === 'hold' ? 'trend' : 'hold');
        if (el.value === other.value || other.selectedOptions[0]?.disabled)
          other.value = el.value === 'hold' ? 'trend' : 'hold';
        evidence();
        redraw();
      });
    for (const el of cohorts)
      on(el, 'click', () => {
        site = el.dataset.mqSite;
        evidence();
      });
    on(q('strip'), 'click', () => {
      if (!active) return;
      p('time').focus({ preventScroll: true });
      p('card').scrollIntoView({ block: 'center' });
    });
    on(q('csv'), 'click', () => {
      if (active && rows.some(Boolean)) csv(M.csv(rows), 'hwm-rolling-cgm');
    });
    on(q('weights'), 'click', () => {
      const model = {
        purpose:
          'Experimental 15-minute CGM forecasts, outside clinical use. No local values or adapted coefficients.',
        source:
          'Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek. BUT CGM v1.0.0. PhysioNet doi:10.13026/hv8f-3w60. CC BY 4.0.',
        changes:
          'Converted units, aligned meal windows, estimated population coefficients and interval factors.',
        method: 'tools/evidence/MEAL_NEXT.md',
        model: A.model,
      };
      save(
        new Blob([JSON.stringify(model, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-next.json',
      );
    });
    return { activate, erase, draw };
  }
  S.MealNextLab = Object.freeze({ create });
})(globalThis.HWMStudio);
