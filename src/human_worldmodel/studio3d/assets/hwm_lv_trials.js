/* Exercise MRI group endpoints. Never apply these group EF values to the
 * active physiology profile. In-between poses use the separate CMR timing
 * template. Each pair keeps the same physical scale and phase. */
(function (root) {
  'use strict';
  const { LVExercise: E, Ventricle: L } = root.HWMStudio;
  const cite = [
    ['Ikeda', '2026 · T2', 18, '10.14814/phy2.71206'],
    ['Craven', '2020 · T4', 12, '10.1007/s10554-020-02044-8'],
    ['Östenson UT', '2026 · T2', 13, '10.1371/journal.pone.0347745'],
    ['Östenson ET', '2026 · T2', 20, '10.1371/journal.pone.0347745'],
  ];
  function fit(group, step, policy) {
    const rest = E.stages[group][0],
      load = E.stages[group][step];
    function measured(x) {
      const stroke = x.full[0] - x.empty[0];
      return L.beat(x.hr[0], stroke, (100 * stroke) / x.full[0]);
    }
    const change = load.hr[0] - rest.hr[0];
    const fixed = rest.ef[0],
      adjusted = fixed + 0.16 * Math.min(47, Math.max(0, change));
    const here = measured(load);
    const before = policy === 0 ? measured(rest) : L.beat(here.hr, here.stroke, policy === 1 ? fixed : adjusted);
    return { states: [before, here], change, rest, load, fixed, adjusted };
  }
  function levels(t, g) {
    if (g === 0) return [t('목표 100 bpm', 'Target 100 bpm'), t('최고 출력 40%', '40% peak power')];
    if (g === 1) return [t('저강도', 'Low'), t('중강도', 'Moderate')];
    return [t('중강도', 'Moderate'), t('고강도', 'Vigorous')];
  }
  const compareLabels = (t) => [t('안정', 'Rest'), t('박출률 고정', 'Fixed EF'), t('심박수 연동', 'HR rule')];
  const labels = (t, policy) => [compareLabels(t)[policy], t('운동 MRI', 'Exercise')];
  function markup({ t }, button) {
    return `<div class="lv-research" hidden>
     <label for="lv-cohort">${t('누운 자세로 자전거 타기', 'Supine cycling')}</label>
     <select id="lv-cohort">
     ${cite.map(([name, , n], i) => `<option value="${i}">${name} · ${[t('성인', 'Adults'), t('성인', 'Adults'), t('비훈련', 'Untrained'), t('지구력 선수', 'Endurance')][i]} · n = ${n}</option>`).join('')}
     </select>
     <div class="lv-group">${[1, 2].map((k) => button('step' + k, t('단계', 'Stage') + ' ' + k)).join('')}</div>
     <div class="lv-against">${t('왼쪽 비교 조건', 'Left side')}</div>
     <div class="lv-group">${compareLabels(t)
       .map((v, i) => button('policy' + i, v))
       .join('')}</div>
     <div class="lv-comparison"></div>
     <details class="lv-evidence">
       <summary>${t('다른 연구에서도 맞을까?', 'How does the rule transfer?')}</summary>
       ${evidence(t)}
     </details>
    </div>`;
  }
  const f = (x) => Number(x.toFixed(2));
  const sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2);
  function rows(t, batch, extended) {
    const results = E.errors.filter((r) => r[0] === batch && r[5] - r[3] > 47 === extended);
    return `<div class="lv-table-wrap"><table><thead><tr><th>${t('발표값 대비 %p', 'Error, pp')}</th><th>${t('고정', 'Fixed')}</th><th>${t('연동', 'HR rule')}</th></tr></thead>
      <tbody>${results.map(([, , label, , , , , fixed, flex]) => `<tr><td>${label}</td><td>${sign(fixed)}</td><td>${sign(flex)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function evidence(t) {
    return `<p>${t(
      'Ikeda 연구에서 만든 식은 안정시 박출률에 심박수 증가 1 bpm마다 0.16%p를 더합니다. 47 bpm부터는 7.52%p로 고정합니다. 개인의 기능을 예측하는 식으로 검증되지 않았습니다.',
      'The rule from Ikeda adds 0.16 percentage points to resting EF per additional bpm, capped at 7.52 points from +47 bpm. It has no individual validation.',
    )}</p>
      <p>${t(
        '첫 7편에서 조건에 맞는 범위 내 결과는 없었습니다. 추가 7편에서 12명의 저강도 운동 평균 한 점만 해당합니다. 음수는 과소 추정입니다.',
        'No in-range result in the first seven papers. One in the next seven, a low-workload group mean in 12 adults. Negative errors are underestimates.',
      )}</p>
      ${rows(t, 1, false)}
      <p>${t(
        '아래는 +47 bpm을 넘은 별도 결과입니다. 첫 검토 1편과 추가 검토 3편을 분리했습니다. 집단과 단계가 반복되므로 한 논문 안에서 평균 절대오차를 먼저 구합니다.',
        'Above +47 bpm, shown separately for one initial and three follow-up papers. Average absolute errors within each paper first because stages and groups repeat.',
      )}</p>
      ${rows(t, 0, true)}${rows(t, 1, true)}
      <p>${t('추가 3편의 집단 평균 절대오차', 'Three-paper mean absolute error')} · ${f(E.secondHigh.fixed)} → ${f(E.secondHigh.conditioned)} ${t('%p', 'pp')}</p>
      <p>${t(
        '비교에서 제외한 조건입니다. Röwer는 도르래 다리 운동, Östenson 2023은 페달을 멈춘 직후의 중앙값입니다.',
        'Excluded settings. Röwer used a pulley. Östenson 2023 reports medians immediately after pedalling stopped.',
      )}</p>
      ${rows(t, 2, false)}
      <p>${t(
        '집단 요약값을 이용한 탐색적 비교입니다. 측정한 안정시 박출률과 단계별 심박수로 계산했으며, 전신 시뮬레이션의 예측 오차와는 다릅니다.',
        'Exploratory checks on aggregates use the observed resting EF and stage heart rate. They do not measure end-to-end simulation error.',
      )}</p>
      <p class="lv-doi">CC BY 4.0 · ${t('표 재분석', 'Tables reanalysed')}<br>
      Jaijee 2018 · 10.1152/ajpheart.00146.2018<br>
      Schnell 2017 · 10.1186/s12968-017-0416-9<br>
      Röwer 2026 · 10.3389/fcvm.2026.1873004<br>
      Östenson 2023 · 10.1371/journal.pone.0285592</p>`;
  }

  function display(el, l, group, step, policy, study) {
    const { t } = l;
    const select = el.querySelector('#lv-cohort');
    select.value = group;
    const toggle = (k, flag) => {
      const node = el.querySelector('[data-lv="' + k + '"]');
      node.setAttribute('aria-pressed', String(flag));
      return node;
    };
    levels(t, group).forEach((text, i) => {
      const button = toggle('step' + (i + 1), step === i + 1);
      button.title = text;
      button.textContent = text;
      button.setAttribute('aria-label', text);
    });
    for (let j = 0; j < 3; j++) toggle('policy' + j, policy === j);
    const { rest, load, change, fixed, adjusted, states } = study;
    const [author, year, , doi] = cite[group];
    const headings = [
      t('심박수', 'Heart rate') + ' · bpm',
      t('최대', 'Full') + ' · mL',
      t('최소', 'Min') + ' · mL',
      t('박출량', 'SV') + ' · mL',
      t('박출률', 'EF') + ' · %',
    ];
    const caution =
      group === 0
        ? t('식을 만든 연구', 'Source study')
        : change > 47
          ? t('심박수 증가가 +47 bpm 초과', 'HR rise beyond +47 bpm')
          : t('범위 안의 외부 평균 한 점', 'One external mean in range');
    const ef = policy === 1 ? fixed : adjusted;
    const stats =
      policy === 0
        ? `<p>${t('안정 대비 운동 중 1회 박출량', 'Exercise vs rest stroke volume')} <strong>${sign(load.stroke[0] - rest.stroke[0])} mL</strong></p>`
        : `<p>${t('왼쪽 가정', 'Left assumption')} · EF ${f(ef)}% · ${t('오차', 'Error')} <strong>${sign(ef - load.ef[0])} ${t('%p', 'pp')}</strong><br>
       ${t('운동 중 같은 심박수·박출량으로 계산한 왼쪽 최대 및 최소 부피', 'Left full and minimum volumes using the exercise rate and stroke volume')} · ${states[0].full.toFixed(1)} / ${states[0].empty.toFixed(1)} mL</p>`;
    const val = (s, k) => s[k].join(' ± ');
    el.querySelector('.lv-comparison').innerHTML = `${stats}
      <table><thead><tr><th>${t('발표 평균 ± SD', 'Mean ± SD')}</th><th>${t('안정', 'Rest')}</th><th>${t('운동', 'Work')}</th></tr></thead><tbody>
      ${['hr', 'full', 'empty', 'stroke', 'ef'].map((k, i) => `<tr><td>${headings[i]}</td><td>${val(rest, k)}</td><td>${val(load, k)}</td></tr>`).join('')}</tbody></table>
      <div class="lv-bound">${caution}</div>
      <p>${t(
        '3D는 발표된 최대·최소 부피의 평균을 사용합니다. 두 값의 차이나 비율은 반올림과 집계 방식 때문에 표의 박출량·박출률과 다를 수 있습니다.',
        'The 3D view uses mean maximum and minimum volumes. Their difference or ratio may differ from published SV or EF due to rounding and aggregation.',
      )}</p>
      <p class="lv-doi">${author} · ${year} · CC BY 4.0<br>DOI ${doi}</p>`;
  }
  root.HWMStudio.LVTrials = Object.freeze({ fit, markup, display, labels });
})(globalThis);
