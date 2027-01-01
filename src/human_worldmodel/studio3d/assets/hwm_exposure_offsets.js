/* How a small change in one early group mean affects a later ratio.
 * Every scenario is independently reconditioned on the full numerical
 * prior. Neither the 3D projection nor the unedited means are modified. */
(function (S) {
  'use strict';
  const D = S.ExposureOffsetsData,
    V = S.ExposureView;
  const sides = ['alone', 'together'];
  const names = (t) => [t('단독', 'Alone'), t('병용', 'Combined')];

  function edits(model, lateIndex, offset) {
    const i = D.offsets.indexOf(offset);
    if (!Number.isInteger(lateIndex) || lateIndex < 0 || lateIndex >= model.late.length || i < 0)
      throw new RangeError('Check late draw and perturbation');
    const data = D.replays[model.key][model.mode];
    const sample = model.late[lateIndex];
    const x = data.alone.baseline[lateIndex],
      y = data.together.baseline[lateIndex];
    if (Math.abs(sample.fit.x - x) > 0.00003 || Math.abs(sample.fit.y - y) > 0.00003)
      throw new RangeError('Check data versions');
    const base = y / x;
    return model.panel.flatMap((h, j) =>
      sides.map((arm, b) => {
        const study = data[arm];
        const obs = model.draw(h);
        if (study.hours[j] !== h || obs?.role !== 'input') throw new RangeError('Missing input draw');
        const reading = b ? obs.y : obs.x;
        const pred = study.edits[j][i][lateIndex];
        const ratio = b ? pred / x : y / pred;
        const gradient = study.gradient[lateIndex][j];
        return {
          arm,
          h,
          offset,
          reading,
          edited: reading * (1 + offset / 100),
          late: sample.h,
          predicted: b ? y : x,
          adjusted: pred,
          base,
          ratio,
          percent: 100 * (ratio / base - 1),
          elasticity: b ? gradient : -gradient,
        };
      }),
    );
  }
  function csv(model) {
    const rows = [
      [
        'partner',
        'trial',
        'panel',
        'arm',
        'input_h',
        'shift_percent',
        'source_ng_ml',
        'changed_input_ng_ml',
        'outcome_h',
        'base_prediction_ng_ml',
        'shifted_prediction_ng_ml',
        'base_ratio',
        'shifted_ratio',
        'ratio_change_percent',
        'ratio_log_elasticity',
        'doi',
        'license',
      ],
    ];
    const fix = (q) => Math.round(q * 1e8) / 1e8;
    for (const index of model.late.keys())
      for (const pct of D.offsets)
        for (const v of edits(model, index, pct)) {
          rows.push([
            model.key,
            model.trial,
            model.mode,
            v.arm,
            v.h,
            pct,
            ...[
              v.reading,
              v.edited,
              v.late,
              v.predicted,
              v.adjusted,
              v.base,
              v.ratio,
              v.percent,
              v.elasticity,
            ].map(fix),
            '10.5281/zenodo.18480677',
            'CC BY-SA 4.0',
          ]);
        }
    return rows.map((r) => r.join(',')).join('\n') + '\n';
  }
  function markup(t) {
    return `<section id="xp-o-lab" class="xp-card xp-inset">
  <div class="xp-row"><h3>${t('채혈값 하나를 바꾸면', 'Change one early reading')}</h3>${V.btn('o-save', t('민감도 CSV', 'Sensitivity CSV'))}</div>
  <p>${t('한 집단의 초기 혈장 농도만 바꿔 후기 농도비를 다시 계산합니다. 복용량과 3D 화면은 그대로입니다.', 'Shift one early plasma mean and recalculate the late ratio. Dose and 3D view stay fixed.')}</p>
  <div class="xp-row xp-o-controls">
   <label>${t('예측 시점', 'Later draw')}${V.select('o-time', t('비교할 후기 채혈', 'Select the late draw'), {})}</label>
   <label>${t('입력 변화', 'Input shift')}${V.select('o-value', t('초기 채혈값 변화', 'Change in the early mean'), {})}</label>
  </div>
  <div class="xp-row"><strong>${t('농도비 변화율', 'Change in ratio')}</strong><small id="xp-o-limit"></small></div>
  <div id="xp-o-grid">
    <div class="xp-o-row"><span>${t('시점', 'Time')}</span><span>${t('단독값 변경', 'Shift alone')}</span><span>${t('병용값 변경', 'Shift combined')}</span></div>
    <div id="xp-o-items"></div>
  </div>
  <div id="xp-o-read" aria-live="polite"></div>
  <details><summary>${t('막대와 변화율 읽는 법', 'How to read the bars')}</summary><p>${t(
    '막대 하나가 한 번의 계산입니다. 같은 행에서 단독값을 바꾸면 분모가, 병용값을 바꾸면 분자가 달라집니다. 가운데 선은 변화 없음, 왼쪽은 감소, 오른쪽은 증가입니다. 셀을 선택하면 계산값을 볼 수 있습니다.',
    'Each bar represents one calculation. Editing the alone arm changes the denominator. Editing the combined arm changes the numerator. Left of center is a decrease and right is an increase. Select a cell to see its values.',
  )}</p><p>${t(
    '표시된 변화율은 원래 모형과 다시 계산한 모형의 차이입니다. 실제 약효 변화나 측정 오차 범위를 나타내지 않습니다. 초기 농도가 바뀌면 모형이 추정한 흡수와 제거 속도도 함께 달라질 수 있습니다.',
    'Percentages compare two forecasts. They do not estimate treatment effects or assay uncertainty. A change in early concentration can alter both inferred absorption and elimination.',
  )}</p>${V.link('INFLUENCE', t('계산 근거', 'Methods'))}</details>
 </section>`;
  }
  function create({ q, t, click, on, download }) {
    const at = q('o-time'),
      change = q('o-value'),
      box = q('o-items');
    const f = (n, d = 2) => S.ExposureGraph.number(n, d);
    const [plain, combo] = names(t);
    const signed = (n, d = 2) =>
      (Math.abs(n) < 0.5 * 10 ** -d ? f(0, d) : (n < 0 ? '−' : '+') + f(Math.abs(n), d)) + '%';
    change.replaceChildren(...D.offsets.map((v) => new Option(signed(v, 0), v)));
    change.value = '1';
    let model,
      rows = [],
      selected = 0;
    const key = (v) => v.h + '-' + v.arm;
    function show() {
      const row = rows[selected];
      const name = row.arm === 'alone' ? plain : combo;
      for (const el of box.querySelectorAll('button'))
        el.setAttribute('aria-pressed', String(Number(el.dataset.oRow) === selected));
      const arrow = (x, y, digits = 2) => f(x, digits) + ' → ' + f(y, digits);
      q('o-read').innerHTML = [
        V.row(`${name} · ${row.h} h · ${t('입력', 'Input')}`, arrow(row.reading, row.edited) + ' ng/mL'),
        V.row(
          `${name} · ${row.late} h · ${t('예측', 'Forecast')}`,
          arrow(row.predicted, row.adjusted, 3) + ' ng/mL',
        ),
        V.row(
          `${row.late} h · ${t('농도비', 'Ratio')}`,
          arrow(row.base, row.ratio, 4) + '×' + ` (${signed(row.percent)})`,
          'xp-mint',
        ),
      ].join('');
    }
    function update(reset = false) {
      const was = !reset && rows[selected] && key(rows[selected]);
      rows = edits(model, Number(at.value), Number(change.value));
      const biggest = rows.reduce((best, v) => (Math.abs(v.percent) > Math.abs(best.percent) ? v : best));
      const limit = Math.max(1, Math.ceil(Math.abs(biggest.percent)));
      selected = rows.findIndex((v) => key(v) === was);
      if (selected < 0) selected = rows.indexOf(biggest);
      q('o-limit').textContent = '−' + limit + '%  /  0  /  +' + limit + '%';
      const btn = (index) => {
        const v = rows[index],
          positive = v.percent >= 0,
          width = (Math.abs(v.percent) / limit) * 50;
        const color = positive ? 'up' : 'down',
          start = positive ? 50 : 50 - width;
        const label = `${v.h} h · ${v.arm === 'alone' ? plain : combo} · ${signed(v.percent)}`;
        return `<button type="button" data-o-row="${index}" class="xp-o-${color}" aria-label="${label}">
          <b>${signed(v.percent)}</b><span><i style="left:${start}%;width:${width}%"></i></span>
       </button>`;
      };
      box.innerHTML = model.panel
        .map((h, j) => `<div class="xp-o-row"><span>${h} h</span>${btn(2 * j)}${btn(2 * j + 1)}</div>`)
        .join('');
      show();
    }
    on(box, 'click', (e) => {
      const el = e.target.closest('button[data-o-row]');
      if (!el) return;
      selected = Number(el.dataset.oRow);
      show();
    });
    on(at, 'change', () => update());
    on(change, 'change', () => update());
    click('o-save', () => download(csv(model), 'hwm-' + model.key + '-' + model.mode + '-sensitivity.csv'));
    return function set(next) {
      const different = next.key !== model?.key;
      const index = different ? 0 : Number(at.value);
      model = next;
      at.replaceChildren(...model.late.map((p, i) => new Option(p.h + ' h', i)));
      at.value = String(index);
      update(different);
    };
  }
  S.ExposureOffsets = Object.freeze({ create, csv, edits, markup });
})(globalThis.HWMStudio);
