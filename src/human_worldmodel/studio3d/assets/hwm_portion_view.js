/* Time controls and the two sensor readouts live in the existing fork.
 * Text is drawn from checked numeric fields and the local food catalog. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const fmt = (v) => String(Number(v.toPrecision(4)));
  const pct = (f) => Number((f * 100).toFixed(1)) + '%';
  function amount(e, t) {
    if (e.items) {
      const name = e.items.map((it) => t(...S.Foods.record(it.id).name)).join(' + ');
      return [name, S.Foods.total(e.items).weight, 'g'];
    }
    return e.kind === 'coffee'
      ? [t('카페인', 'Caffeine'), e.amount, 'mg']
      : e.kind === 'water'
        ? [t('물', 'Water'), e.amount, 'mL']
        : [t('탄수화물', 'Carbs'), e.amount, 'g'];
  }
  function progress(active, at, t) {
    return active
      .filter((e) => ['meal', 'water', 'coffee'].includes(e.kind))
      .map((e) => {
        const [title, total, unit] = amount(e, t);
        const f = (at - e.at) / e.duration;
        const note =
          e.kind === 'meal'
            ? [
                e.items ? t('탄수화물 ', 'Carbs ') + fmt(f * e.amount) + ' g' : '',
                e.sugars != null ? t('당류 ', 'Sugars ') + fmt(f * e.sugars) + ' g' : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : '';
        return `<div class="wf-gate">
        <div><b>${title}</b><span>${pct(f)}</span></div>
        <progress value="${at - e.at}" max="${e.duration}" aria-label="${title}"></progress>
        <div><span>${t('섭취', 'Taken')} <b>${fmt(total * f)} ${unit}</b></span><span>${t('남음', 'Left')} ${fmt(total * (1 - f))} ${unit}</span></div>
        ${note ? ' <small>' + note + '</small>' : ''}
        </div>`;
      })
      .join('');
  }
  function samples(trial, t, stamp) {
    const list = (r) => r.samples.filter((s) => s.at >= trial.at);
    const [a, b] = [trial.before, trial.after].map(list);
    const times = [...new Set([...a, ...b].map((s) => s.at))].sort((x, y) => x - y);
    if (!times.length) return '';
    const cell = (r, m) => {
      const s = r.find((z) => z.at === m);
      return s && s.ml > 0
        ? `<span><b>${s.weightVolumePct.toFixed(5)}%</b><small>${s.ml.toFixed(1)} mL · ${s.mg.toFixed(3)} mg</small></span>`
        : `<span>${s ? t('빈 검체', 'Empty') : t('배뇨 없음', 'No void')}</span>`;
    };
    return `<div class="wf-cups"><b>${t('모의 검체 · 포도당', 'Simulated urine · glucose')} (% w/v)</b>
     <div><span>${t('시각', 'Time')}</span><span>${t('A 원래', 'A Original')}</span><span>${t('B 변경', 'B Edited')}</span></div>
     ${times.map((m) => `<button type="button" data-void-time="${m}"><time>${stamp(m)}</time>${cell(a, m)}${cell(b, m)}</button>`).join('')}
     <small>${t('검체 100 mL당 포도당 g입니다. 이전 방광 내용물도 포함합니다.', 'Grams per 100 mL of urine. Includes earlier bladder contents.')}</small></div>`;
  }
  function paths(trial, forecast = true) {
    const sensor = forecast ? S.Portion.compare(trial) : null;
    const meal = S.Portion.interrupted(trial);
    const map = (r) => D.metabolism(r).mass;
    return { sensor, mass: meal ? [map(trial.before), map(trial.after)] : null };
  }
  function stores(pair, tick, t) {
    if (!pair?.mass) return '';
    const [a, b] = pair.mass;
    const keys = [
      ['stomach', t('위', 'Stomach')],
      ['intestine', t('소장', 'Intestine')],
      ['absorbed', t('누적 흡수', 'Absorbed')],
    ];
    const total = Math.max(1, a.consumed[tick], b.consumed[tick]);
    const line = (k, row, side) =>
      `<div><i style="width:${pct(row[k][tick] / total)}"></i><span>${side} ${row[k][tick].toFixed(1)}</span></div>`;
    return `<div class="wf-pools"><b>${t('이 시점의 소화 가능한 탄수화물 · g', 'Available carbohydrate at this time · g')}</b>
      <div>${keys.map(([k, label]) => `<div><span>${label}</span>${line(k, a, 'A')}${line(k, b, 'B')}</div>`).join('')}</div></div>`;
  }
  function sensors(pair, t, stamp) {
    const v = pair?.sensor;
    if (!v) return '';
    const title = t('섭취 속도로 예측한 센서 혈당', 'Sensor glucose from intake rates');
    if (v.warning) {
      const message =
        v.warning === 'dose'
          ? t(
              '두 일정 중 하나가 2시간 입력 범위(탄수화물 150 g, 지방 60 g, 단백질 75 g)를 넘습니다. 위에는 전신 모의값만 표시합니다.',
              'One plan exceeds the two-hour input limits of 150 g carbs, 60 g fat or 75 g protein. Only whole-body simulations are shown above.',
            )
          : v.warning === 'type'
            ? t(
                '섭취 시간을 지정한 일반 식사만 비교합니다.',
                'Choose timed mixed meals to compare sensor estimates.',
              )
            : t('식전 이력이 범위를 벗어났습니다.', 'Premeal history is outside the supported range.');
      return `<div class="wf-rate"><b>${title}</b><p>${message}</p></div>`;
    }
    const { a, b, end, start, flags } = v;
    const next = [30, 60, 90, 120].filter((x) => x > end);
    const delta = (k, j) => {
      const diff = b[j][k] - a[j][k];
      return (diff > 0.005 ? '+' : '') + diff.toFixed(2).replace('-', '−');
    };
    const notes = [
      t(
        '식전 모의 혈당을 사용합니다. 운동과 수분은 이 두 예측식에 들어가지 않습니다. 중단 효과는 실측으로 검증되지 않았습니다.',
        'Uses simulated premeal history. Both sensor models omit exercise and water. Stopping has no measured comparison.',
      ),
      flags.held
        ? t(
            '이전 ' + flags.held + '분은 공복값으로 채웠습니다.',
            flags.held + ' min were filled with the fasting value.',
          )
        : '',
      flags.previous
        ? t('앞선 식사도 있어 학습 조건과 다릅니다.', 'Earlier food falls outside the training conditions.')
        : '',
      flags.missing
        ? t('지방이나 단백질 미입력분은 0 g입니다.', 'Missing fat or protein is treated as zero.')
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<details class="wf-rate"><summary>${title} · B − A</summary>
      <p>${t('식사 시작 기준 2시간 동안의 차이입니다. 두 학습 모델 모두 중단 시각까지 차이가 없습니다.', 'Differences for two hours from the first bite. Both models match their other branch through the stop.')}</p>
      <table><thead><tr><th>mg/dL</th><th>${t('시간 지연', 'Delay filters')}</th><th>${t('위장 상태', 'Gastric features')}</th></tr></thead>
      <tbody>${next.map((j) => `<tr><td>${stamp(start + j)}</td><td>${delta('delay', j)}</td><td>${delta('running', j)}</td></tr>`).join('')}</tbody></table>
      <p>${notes}</p>
      <small>${t('두 모델은 브르노 56명의 식사 831건으로 학습했습니다. 듀크 11명의 복수 섭취 61건에서 평균 절대오차는 각각 17.02, 17.42 mg/dL였습니다.', 'Both models trained on 831 meals from 56 people in Brno. MAE across 61 multiple-start records from 11 people at Duke was 17.02 and 17.42 mg/dL, respectively.')}</small></details>`;
  }
  // A specimen exists only at the instant it was collected. Never pair it
  // with the nearest void in the other run or infer it from the residual.
  function collection(st) {
    const { base, current } = st.result;
    const lanes = [st.pair ? base.samples : [], current.samples];
    const clock = [...new Set(lanes.flat().map((s) => s.at))].sort((a, b) => a - b);
    const at = clock.findLast((m) => m <= st.minute) ?? clock[0];
    const [a, b] = lanes.map((samples) => samples.find((s) => s.at === at));
    return { at, a, b, clock, mark: [st.pair, at, st.minute === at, st.minute < at].join('/') };
  }
  function compareCups(st, { a, b, at, clock }, tag) {
    const { t } = st.l;
    const stamp = (minute) => st.l.at(st.start, minute);
    const { icon } = S.WorldView;
    const fmt = (v) => (v === 0 ? '0' : String(Number(v.toPrecision(4))));
    const title = t('모의 검체', 'Simulated samples');
    const col = (s, k) => {
      if (!s) return k === 'weightVolumePct' ? t('배뇨 없음', 'No void') : '—';
      if (s[k] === null) return k === 'weightVolumePct' ? t('빈 검체', 'Empty') : '—';
      if (k === 'weightVolumePct') {
        if (s[k] > 0 && s[k] < 0.000005) return '&lt;0.00001%';
        return s[k].toFixed(5) + '%';
      }
      return fmt(s[k]);
    };
    const lines = [
      ['weightVolumePct', t('요당', 'Glucose') + ' % w/v'],
      ['mgDl', t('농도', 'Conc.') + ' mg/dL'],
      ['mg', t('포도당', 'Glucose') + ' mg'],
      ['ml', t('배출', 'Voided') + ' mL'],
      ['remaining', t('잔량', 'Residual') + ' mL'],
    ];
    const headings = st.referencePerson
      ? [t('설정 A', 'Profile A'), t('설정 B', 'Profile B')]
      : [t('A 기준', 'A Ref.'), t('B 현재', 'B Current')];
    const list =
      clock.length > 1
        ? `<div class="w-cup-times">${clock.map((m) => `<button type="button" data-w="sample-time-${m}" aria-pressed="${at === m}">${stamp(m)}</button>`).join('')}</div>`
        : '';
    // A difference between concentrations is defined only for two samples.
    const d = a?.mgDl != null && b?.mgDl != null ? b.mgDl - a.mgDl : null;
    const delta =
      d === null
        ? t('같은 시각의 검체가 한 쪽에 없습니다.', 'No matched sample at this time.')
        : t('농도 차이', 'Concentration') +
          ' B − A <b>' +
          (d > 0 ? '+' : '') +
          fmt(d).replace('-', '−') +
          ' mg/dL</b>';
    return `<div class="w-cups-pair">
    <button type="button" class="w-specimen-row" data-w="sample-time-${at}">
      <span>${icon('void', 15)}${tag} · ${stamp(at)}<strong>${title}</strong></span>
      <span class="w-cup-pair"><span></span><b>${headings[0]}</b><b>${headings[1]}</b>
        ${lines.map(([k, label]) => `<span>${label}</span><b>${col(a, k)}</b><b>${col(b, k)}</b>`).join('')}
      </span>
      <span>${delta}</span>
    </button>${list}</div>
    <button type="button" class="w-trace-launch" data-w="sample-cut-${at}">${icon('group', 15)} ${t('배뇨 직전 두 방광의 단면', 'Compare pre-void sections')} ${icon('right', 14)}</button>
    ${
      st.minute === at
        ? `<div id="w-emptying">
      <label for="wd-progress">${t('이 검체의 배출 진행률', 'Fraction of sample voided')} <output for="wd-progress"></output></label>
      <input id="wd-progress" type="range" step="1" min="0" max="100" value="0">
      <div>${t('방광에 남아 있는 소변과 포도당', 'Urine and glucose still in bladder')}</div>
      <div>A <b></b></div><div>B <b></b></div>
      <small>${t('40~550 mL 밖에서는 외형 크기만 제한합니다.', 'Shell drawn within 40–550 mL. Values unchanged.')}</small>
    </div>`
        : ''
    }
    ${b ? `<button type="button" class="w-trace-launch" data-w="sample-trace-${at}" aria-haspopup="dialog">${icon('lens', 15)} ${t('B 검체 추적 · 사구체 3D', 'Trace B · 3D glomerulus')} ${icon('right', 14)}</button>` : ''}`;
  }
  S.PortionView = Object.freeze({ progress, samples, paths, stores, sensors, collection, compareCups });
})(globalThis.HWMStudio);
