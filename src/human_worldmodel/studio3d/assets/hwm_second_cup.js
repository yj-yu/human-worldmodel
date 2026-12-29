/* A separate example with a known second wait. It neither changes the
 * simulation nor uses simulated glucose as a measured feature. */
(function (S) {
  'use strict';
  const { btn, opt } = S.JetMarkup;
  const D = S.CollectionData,
    C = S.CollectionFit;
  function names(t) {
    return {
      baseline: t('고정 0.8 mL/분', 'Fixed 0.8 mL/min'),
      median: t('훈련 중앙 유량', 'Median rate'),
      carry: t('첫 유량 유지', 'Carry first rate'),
      bounded: t('첫 유량 제한', 'Bounded rate'),
      wait: t('두 번째 간격만', 'Wait only'),
      volume: t('간격 + 첫 양', 'Wait + volume'),
      history: t('두 간격 + 첫 양', 'Both times + volume'),
    };
  }
  function markup({ t }) {
    const labels = names(t);
    function input(k, name, unit, value, top) {
      const prop = `min="1" max="${top}" step="1" value="${value}" aria-label="${name} (${unit})"`;
      return `<div class="jt-knob"><label for="jt-cup-${k}">${name}</label>
  <input id="jt-slide-${k}" type="range" ${prop}>
  <span><input id="jt-cup-${k}" type="number" ${prop}> ${unit}</span></div>`;
    }
    const min = t('분', 'min');
    return `<div class="jt-research">
 <div class="jt-section jt-intro">
 <small>NHANES · 2009 – 2020 · 5,149 ${t('쌍', 'pairs')}</small>
 <h3>${t('첫 검체로 두 번째 양을 더 잘 맞힐까?', 'Does the first cup help predict the second?')}</h3>
 <p>${t('두 번째 채취까지 몇 분 지났는지 아는 상황입니다. 첫 간격을 추가하자 최종 평가의 평균 절대오차가 0.73 mL 줄었습니다. 미리 정한 기준은 2 mL였습니다.', 'The time until the second collection is already known. Adding the first interval cut test mean absolute error by 0.73 mL. The prespecified target was 2 mL.')}</p>
 <div class="jt-line"><a href="./research/collection.html" target="_blank" rel="noopener noreferrer">${t('연구 보고서', 'Study report')} ↗</a>
 <a href="./research/collection.html#protocol" target="_blank" rel="noopener noreferrer">${t('사전 계획', 'Protocol')} ↗</a>
 <a href="./research/collection.html#sources" target="_blank" rel="noopener noreferrer">NCHS ↗</a></div>
 </div>
 <div class="jt-section jt-sample"><h3>${t('두 번 채취한 예', 'Two sample times')}</h3>
 <div class="jt-knobs">
 ${input('elapsed', t('직전 배뇨 → 첫 채취', 'Prior void → first'), min, 90, 720)}
 ${input('first', t('첫 검체', 'First volume'), 'mL', 35, 300)}
 ${input('wait', t('첫 채취 → 두 번째', 'First → second'), min, 60, 360)}
 </div>
 <div class="jt-specimen" id="jt-estimates"></div>
 <small>${t('확보한 두 번째 검체의 양을 가상 입력으로 추정합니다. 적은 양을 제출해 재채취를 요청받은 사람이 많습니다. 극단값은 외삽일 수 있습니다.', 'Hypothetical inputs estimate a second cup. Many participants were asked to repeat after giving a small specimen. Extreme values may extrapolate.')}</small>
 <p class="jt-caution">${t('체내 생성량이나 다음 배뇨 시각을 알 수 없습니다. 요관 움직임과 요당은 이 자료에서 검증하지 않았습니다.', 'These observations cannot determine production or time to the next void. They do not validate jets or urine glucose.')}</p></div>
 <div class="jt-section jt-scores">
 <div class="jt-line"><h3>${t('고정 비교', 'Locked comparison')}</h3><span class="jt-advance"></span>
 <select id="jt-split" aria-label="${t('평가 시기', 'Period')}">${opt('test', t('최종 1,134명', 'Test · 1,134'))}${opt('calibration', t('보정 890명', 'Calibration · 890'))}</select></div>
 <p id="jt-split-info"></p>
 <div id="jt-score-table"></div>
 <small>${t('각 방법의 평균 절대오차(MAE), 평균제곱근오차(RMSE), 평균 편향입니다. 작은 오차가 좋습니다. 편향이 음수면 평균적으로 적게 추정한 것입니다.', 'MAE is mean absolute error. RMSE is root mean square error. Smaller errors are better. Negative bias indicates underestimation on average.')}</small>
 <details><summary>${t('결과를 본 뒤 시도한 중앙값 회귀', 'Exploratory median regression')}</summary>
 <div id="jt-extra-table"></div>
 <small>${t('최종 결과를 본 뒤 손실과 규제 방식을 모두 바꿨습니다. 원래의 성공 여부는 그대로입니다.', 'The loss and regularization both changed after viewing the test. The original decision stands.')}</small></details>
 ${btn('study-save', t('비교표 CSV', 'Comparison CSV'))}</div>
 <div class="jt-section jt-refit">
 <h3>${t('집계값으로 다시 학습', 'Refit from cohort totals')}</h3>
 <p>${t('특성과 훈련 연도를 고르면 이 기기에서 회귀식을 다시 풉니다. 검증과 최종 평가 시기는 훈련에 쓸 수 없습니다.', 'Choose the features and training years. The device refits the regression. Check and test years cannot enter training.')}</p>
 <div class="jt-line">
 ${['F', 'G', 'H'].map((k, i) => btn('wave-' + k, ['2009–10', '2011–12', '2013–14'][i], 'aria-pressed="true"')).join('')}</div>
 <div class="jt-line">
 <select id="jt-formula" aria-label="${t('입력 변수', 'Features')}">${['history', 'volume', 'wait'].map((k) => opt(k, labels[k])).join('')}</select>
 <label>λ <select id="jt-penalty">${[0.0001, 0.001, 0.01, 0.1, 1, 10].map((v) => opt(v, v)).join('')}</select></label></div>
 <div id="jt-fit-values"></div>
 <div class="jt-line">${btn('fit-reset', t('처음 조건', 'Defaults'))}${btn('fit-save', t('계수 JSON', 'Save JSON'))}</div>
 <small>${t('λ가 클수록 기울기가 작아지는 방향으로 학습합니다. 위 RMSE는 행별 자료 없이 계산할 수 있도록 0 미만도 포함합니다. 예상 용적과 고정 비교에는 0 하한을 적용합니다.', 'Larger λ penalizes slopes more. These RMSEs include negative raw predictions so they can be computed from totals. Volumes and the locked scores use a zero floor.')}</small>
 <details><summary>${t('입력 순서와 회귀계수', 'Features and coefficients')}</summary><div id="jt-coefs"></div></details>
 </div></div>`;
  }
  function create(ui, l, save) {
    const { on, el, set, pressed } = ui,
      { t } = l;
    const label = names(t);
    const times = { elapsed: 90, first: 35, wait: 60 };
    const btns = ['F', 'G', 'H'];
    const fmt = (x) => x.toFixed(2);
    let waves = 'FGH',
      model,
      values,
      rows;
    const table = (
      lines,
    ) => `<table><thead><tr><th>${t('단위 mL', 'All mL')}</th><th>MAE</th><th>RMSE</th><th>${t('편향', 'Bias')}</th></tr></thead>
 <tbody>${lines.map((row) => `<tr><th>${row.name}</th>${['mae', 'rmse', 'bias'].map((k) => `<td>${fmt(row[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    function score() {
      const split = el('split').value,
        q = D[split],
        isTest = split === 'test';
      const entries = Object.entries(label);
      const group = (a, key) =>
        entries.filter(([k]) => a[k]).map(([k, v]) => ({ group: key, model: k, name: v, ...a[k] }));
      const original = group(q.scores, 'locked'),
        median = group(D.median[split], 'exploratory');
      rows = [...original, ...median];
      el('score-table').innerHTML = table(original);
      el('extra-table').innerHTML = table(median);
      set(
        'split-info',
        (isTest ? '2017.01–2020.03' : '2015–16') +
          ' · Δ MAE ' +
          q.delta.toFixed(3) +
          ' mL · ' +
          (isTest ? q.wins + ' / ' + q.n : (q.fraction_improved * 100).toFixed(1) + '%') +
          ' ' +
          t('개선', 'improved'),
      );
    }
    function sample() {
      values = C.predict(times);
      const keys = ['carry', 'baseline', 'volume', 'history'];
      const top = Math.max(...keys.map((k) => values[k]));
      const [a, b] = C.interval('history', values.history);
      el('estimates').innerHTML =
        keys
          .map(
            (k) =>
              `<div class="jt-comparison"><span>${label[k]}</span><b>${fmt(values[k])} mL</b><i style="width:${(100 * values[k]) / top}%"></i></div>`,
          )
          .join('') +
        `<small>${t('두 간격 + 첫 양 · 목표 80% 구간', 'Both times + volume · Target 80% interval')}<br>${fmt(a)} – ${fmt(b)} mL · ${t('최종 포함률', 'Test coverage')} ${(D.test.scores.history.coverage * 100).toFixed(1)}%</small>`;
      fit();
    }
    function fit() {
      model = C.fit(waves, el('formula').value, Number(el('penalty').value));
      const m = model,
        h = fmt(C.estimate(model, times));
      el('fit-values').innerHTML =
        `<div class="jt-big">${h} mL</div><div>${t('원출력 RMSE', 'Raw RMSE')} · ${t('훈련', 'Train')} (${m.n}) ${fmt(m.train)} mL</div>
    <div>2015–16 (890) · ${fmt(m.check)} mL</div>`;
      el('coefs').innerHTML = m.beta
        .map((x, i) => `<div class="jt-ref"><span>${columns[i]}</span><b>${x.toFixed(5)}</b></div>`)
        .join('');
      for (const k of btns) {
        pressed('wave-' + k, waves.includes(k));
        el('wave-' + k).disabled = waves === k;
      }
    }
    const columns = [
      '1',
      'wait_min / 60',
      'ln(wait_min / 60)',
      'ln(1 + first_mL)',
      'first_mL / 100',
      'ln(elapsed_min / 60)',
    ];
    for (const k of Object.keys(times)) {
      for (const prefix of ['cup-', 'slide-']) {
        const input = el(prefix + k);
        on(input, prefix === 'cup-' ? 'change' : 'input', () => {
          if (input.value && input.checkValidity()) times[k] = Number(input.value);
          el('cup-' + k).value = el('slide-' + k).value = times[k];
          sample();
        });
      }
    }
    function defaults() {
      waves = 'FGH';
      el('penalty').value = '0.01';
      el('formula').value = 'history';
    }
    function command(k) {
      if (k.startsWith('wave-')) {
        const key = k.slice(-1);
        waves = btns.filter((v) => (key === v ? !waves.includes(v) : waves.includes(v))).join('') || key;
        fit();
      } else if (k === 'fit-reset') {
        defaults();
        fit();
      } else if (k === 'study-save') {
        const headers = [
          'period',
          'group',
          'model',
          'mae_ml',
          'rmse_ml',
          'bias_ml',
          'example_estimate_ml',
          'first_ml',
          'elapsed_min',
          'wait_min',
        ];
        const cells = rows.map((r) => [
          el('split').value,
          r.group,
          r.model,
          r.mae,
          r.rmse,
          r.bias,
          values[(r.group === 'locked' ? '' : 'q_') + r.model],
          times.first,
          times.elapsed,
          times.wait,
        ]);
        save(...S.JetFiles.file(headers, cells, 'second-collection'));
      } else if (k === 'fit-save') {
        const exportModel = {
          version: 1,
          target: 'conditional_second_collection_ml',
          features: columns.slice(0, model.beta.length),
          unit: 'mL',
          floor: 0,
          rmse: 'before zero floor',
          training: 'NHANES F/G/H subset',
          checkPeriod: '2015-16',
          ...model,
        };
        save(
          new Blob([JSON.stringify(exportModel, null, 2)], { type: 'application/json' }),
          'collection-model.json',
        );
      }
    }
    on(el('formula'), 'change', fit);
    on(el('penalty'), 'change', fit);
    on(el('split'), 'change', score);
    defaults();
    sample();
    score();
    return { command };
  }
  S.SecondCup = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
