/* Keep private prior-day summaries in the same lifetime as the four readings.
 * Pending reads are invalidated on every clock, source and meal change. */
(function (S) {
  'use strict';
  const A = S.MealDayData,
    D = S.MealDayModel,
    V = S.MealDayView;
  const { number } = S.FruitView;
  function create(root, t, on, save, csv, pause, redraw, install) {
    const q = (k) => root.querySelector('#md-' + k);
    const click = (k, fn) => on(q(k), 'click', fn);
    const text = (k, v) => {
      q(k).textContent = v;
    };
    const settings = () =>
      record ? [record.median, record.iqr] : [q('median').valueAsNumber, q('iqr').valueAsNumber];
    const scaled = () => q('band').value === 'scaled';
    const control = () => q('control').value;
    const title = (k) => V.name(t, k);
    const caption = (i) => title(i === 0 ? control() : scaled() ? 'scaled' : 'history');
    let record = null,
      enabled = false,
      ticket = 0,
      late = false;
    function warn(label = '') {
      text('warning', label);
      q('warning').hidden = !label;
    }
    function discard() {
      ticket++;
      q('file').value = '';
      q('import').disabled = !late;
      record = null;
      q('graph').replaceChildren();
      q('graph').hidden = true;
      warn();
    }
    function reset(sim) {
      discard();
      q('level').value = '100';
      q('median').value = sim ? '100' : '';
      q('iqr').value = sim ? '20' : '';
      text('source', '');
      text('fileinfo', '');
      text('influence', '');
    }
    function activate(flag) {
      enabled = flag;
      for (const el of root.querySelectorAll('[data-md-only]')) el.hidden = !flag;
      for (const el of root.querySelectorAll('[data-mh-only]')) el.hidden = flag;
      q('input').hidden = q('options').hidden = q('explain').hidden = !flag;
      for (const key of ['bath', 'hall']) root.querySelector('[data-mh-site="' + key + '"]').hidden = flag;
      if (!flag) {
        reset(false);
        q('format').open = q('explain').open = false;
        q('control').value = 'residual_60';
        q('band').value = 'constant';
      }
    }
    function update(age, sim, pre, trajectory = false) {
      if (!enabled) return;
      ticket++;
      late = age >= 60;
      q('import').disabled = q('demo').disabled = !late;
      const [label, tip] = record
        ? [
            record.example ? t('모의 CSV 예시', 'Example CSV') : t('내 CSV', 'Local CSV'),
            t(
              record.filled + '/95구간 · 파란색은 15분 구간 중앙값, 노란색은 하루 중앙값입니다.',
              record.filled + '/95 bins · Blue shows 15-min medians and gold the day median.',
            ),
          ]
        : [
            sim ? t('가정값', 'Assumed') : t('직접 입력', 'Manual'),
            t(
              '요약값을 조절하거나 센서 기록 네 개와 직전 하루를 CSV 한 개로 불러오세요.',
              'Edit the summaries or load the preceding day and all four readings from one CSV.',
            ),
          ];
      text('source', label);
      text(
        'fileinfo',
        late
          ? tip
          : t('60분부터 센서 CSV를 불러올 수 있습니다.', 'Sensor CSV input is available from 60 min.'),
      );
      const [median, iqr] = settings();
      const has = Number.isFinite(pre);
      const center = has ? pre : 100;
      const a = Math.floor(Math.max(20, center - A.model.clip)),
        b = Math.ceil(Math.min(600, center + A.model.clip));
      const slider = q('level');
      slider.min = String(a);
      slider.max = String(b);
      slider.value = String(Number.isFinite(median) ? median : center);
      slider.style.setProperty('--tg-value', (100 * (slider.valueAsNumber - a)) / (b - a) + '%');
      text('left', String(a));
      text('right', String(b));
      const ok = q('median').validity.valid && q('iqr').validity.valid && Number.isFinite(iqr);
      let msg = t('중앙값과 사분위 범위를 채우세요.', 'Fill in the median and IQR.');
      if (ok && has) {
        const delta = median - pre,
          part = D.clip(delta) * A.model.weights.history[5];
        msg =
          t('식전 대비 중앙값 ', 'Median minus start ') +
          number(delta) +
          ' · ' +
          t('예측에 더한 양 ', 'Contribution ') +
          number(part, 2) +
          ' mg/dL';
        if (trajectory) {
          msg =
            t('식전 대비 중앙값 ', 'Median minus start ') +
            number(delta) +
            ' mg/dL · ' +
            t('범위 제한 후 ', 'After clipping ') +
            number(D.clip(delta)) +
            ' / ' +
            Math.min(A.model.clip, iqr).toFixed(1) +
            t(' (차이 / 사분위 범위)', ' (gap / IQR)');
        } else if (Math.abs(delta) > A.model.clip) msg += t(' (±60 제한)', ' (clipped at ±60)');
      } else if (ok)
        msg = t('위에서 센서값을 적용하면 차이를 계산합니다.', 'Apply the readings above to compare.');
      text('influence', msg);
      text(
        'hint',
        {
          residual_60: t(
            '기존 전신 + 학습 모형과 비교합니다. 두 모형 모두 60분까지의 센서값을 씁니다.',
            'Compare with the original body model plus fit. Both use readings through 60 min.',
          ),
          decay_60: t(
            '감쇠 보정은 60분 오차가 점점 줄어든다고 가정합니다.',
            'Decay lets the discrepancy at 60 min fade over time.',
          ),
          matched: t(
            '같은 597끼로 학습하면서 직전 하루 기록을 제외한 모형입니다.',
            'Fitted on the same 597 meals without the history feature.',
          ),
          fixed: t(
            '하루 중앙값을 100 mg/dL로 고정해 별도로 학습한 모형입니다.',
            'Fitted separately using 100 mg/dL as the reference for every meal.',
          ),
        }[control()],
      );
      return ok;
    }
    function forecast(ref, raw, age) {
      return D.forecast(ref, raw, ...settings(), control(), scaled(), age);
    }
    function evidence(site) {
      const r = A.scores[site],
        key = scaled() ? 'scaled' : 'history',
        a = r.methods[control()],
        b = r.methods[key];
      const p = (v) => (100 * v).toFixed(1) + '%';
      const metrics = root.querySelector('#mh-metrics');
      metrics.innerHTML = [a, b]
        .map(
          (v, i) =>
            `<div><span>${caption(i)}</span><b>${v.mae.toFixed(2)} <small>mg/dL</small></b><span>${t('구간 포함률 ', 'Covered ')}${p(v.coverage)}</span><span>${t('평균 폭 ', 'Mean width ')}${v.width.toFixed(1)} mg/dL</span></div>`,
        )
        .join('');
      const siteLabel =
        site === 'brno'
          ? t('브르노 · 사람별 교차 검증', 'Brno · Held-out people')
          : t('듀크 · 외부 검증', 'Duke · External test');
      const size = t(`${r.people}명 ${r.meals}끼`, `${r.meals} meals in ${r.people} people`);
      root.querySelector('#mh-verdict').textContent =
        siteLabel +
        ' · ' +
        size +
        ' · ' +
        t('오차 차이 ', 'MAE difference ') +
        number(b.mae - a.mae, 2) +
        ' mg/dL. ' +
        t('하루 모형의 평균 편향 ', 'History model bias ') +
        number(b.bias, 2) +
        ' mg/dL. ' +
        t('목표 포함률은 90%입니다.', 'Nominal coverage is 90%.');
    }
    function accept(next) {
      if (!enabled || !late) return;
      pause();
      discard();
      record = next;
      // Keep the unrounded values for calculations and hide floating-point noise.
      q('median').value = String(Number(next.median.toFixed(4)));
      q('iqr').value = String(Number(next.iqr.toFixed(4)));
      q('graph').innerHTML = V.chart(t, next);
      q('graph').hidden = false;
      install(next.raw.slice(), next.moments.slice());
    }
    const messages = {
      size: t('128 KiB, 4096행 이내 CSV를 사용하세요.', 'Use a CSV up to 128 KiB and 4,096 rows.'),
      columns: t(
        '첫 줄 minute,glucose 아래에 숫자 두 열만 입력하세요.',
        'Use the header minute,glucose and two numeric columns.',
      ),
      time: t('−1440분에서 +60분 사이 기록만 넣으세요.', 'Only records from −1440 to +60 min are allowed.'),
      level: t('센서값은 20–600 mg/dL 범위로 입력하세요.', 'Use sensor readings between 20 and 600 mg/dL.'),
      history: t(
        '직전 하루에 15분 구간 76개 이상이 필요합니다.',
        'At least 76 prior 15-min bins are required.',
      ),
      baseline: t(
        '식전 15분에 서로 다른 두 시각의 값이 필요합니다.',
        'Two distinct readings in the last 15 min before eating are required.',
      ),
      early: t(
        '식후 15, 30, 60분까지 각 5분 구간의 값이 필요합니다.',
        'Include a reading in each 5-min window ending at 15, 30 and 60 min.',
      ),
    };

    click('import', () => {
      if (enabled && late) {
        pause();
        q('file').click();
      }
    });
    on(q('file'), 'change', async () => {
      const file = q('file').files?.[0];
      q('file').value = '';
      if (!file || !enabled || !late) return;
      pause();
      const job = ++ticket;
      warn();
      try {
        if (file.size > D.limit) throw new RangeError('size');
        const raw = await file.text();
        if (job !== ticket || !enabled) return;
        accept(D.read(raw));
      } catch (error) {
        if (job === ticket && enabled)
          warn(
            (messages[error.message] || t('파일을 확인하세요.', 'Check the file.')) +
              t(' 기존 입력은 유지했습니다.', ' Previous inputs are unchanged.'),
          );
      }
    });
    const example = () => D.template(!root.querySelector('#mp-panel').hidden);
    click('demo', () => accept(D.read(example())));
    click('template', () => csv(example(), 'hwm-prior-day-example'));
    for (const k of ['median', 'iqr', 'level'])
      on(q(k), 'input', () => {
        if (!enabled) return;
        pause();
        discard();
        if (k === 'level') q('median').value = q('level').value;
        redraw(true);
      });
    for (const k of ['control', 'band'])
      on(q(k), 'change', () => {
        if (enabled) redraw(false);
      });
    click('weights', () => {
      const doc = {
        purpose: 'One-hour research forecasts only. Nominal 90% intervals undercovered in Duke.',
        source:
          'Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek. BUT CGM v1.0.0. PhysioNet doi:10.13026/hv8f-3w60. CC BY 4.0.',
        changes:
          'Unit conversion, historical bins, robust regression and calibration on held-out participants.',
        method: 'tools/evidence/MEAL_DAY.md',
        units: 'Change in sensor glucose from premeal baseline, mg/dL. Times in minutes.',
        model: A.model,
        common: { ...S.MealHourData.model, weights: { 60: S.MealHourData.model.weights[60] } },
      };
      save(
        new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-day.json',
      );
    });
    return {
      reset,
      activate,
      forecast,
      settings,
      history: () => record,
      update,
      evidence,
      caption,
      discard,
      origin: () =>
        record?.example
          ? t('CSV 예시', 'Example CSV')
          : record
            ? t('내 CSV', 'Local CSV')
            : t('직접 입력', 'Manual'),
    };
  }
  S.MealDayLab = Object.freeze({ create });
})(globalThis.HWMStudio);
