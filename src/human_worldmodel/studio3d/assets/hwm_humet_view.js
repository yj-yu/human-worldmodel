/* The fixed validation report and the editable population model must never
 * label each other's numbers. Only fixed translations and numeric results
 * are rendered as markup. Prompt text is assigned to an input by the controller. */
(function (S) {
  'use strict';
  const M = S.Humet,
    C = S.HumetChart,
    { settings, validation: v } = S.HumetData;
  const { num, names, unit, colors } = C;
  const { icon, btn } = S.WorldView;
  const action = (id, text, label = text, cls = '') =>
    `<button type="button" data-ht="${id}" class="${cls}" title="${label}" aria-label="${label}">${text}</button>`;
  const toggle = (key, rows, label) =>
    `<div class="ht-toggle" id="ht-${key}" role="group" aria-label="${label}">${rows.map((s, i) => action(key + '-' + i, s)).join('')}</div>`;
  const events = (t) => ({
    formula: t('영양 음료', 'Formula'),
    glucose: t('포도당 음료', 'Glucose'),
    cycling: t('자전거', 'Cycling'),
    lipid: t('고지방 음료', 'Lipid drink'),
    cold: t('한랭 자극', 'Cold exposure'),
    none: t('추가 없음', 'No new event'),
  });
  const list = (options, k) =>
    options.map(([x, y]) => `<option value="${x}" ${x === k ? 'selected' : ''}>${y}</option>`).join('');
  const methods = (t) => ({
    memory: t('오전 검사값 사용', 'With morning labs'),
    refit: t('오전 검사값 제외', 'Without morning labs'),
    mean: t('점심별 평균', 'Mean by lunch'),
    pooled: t('차이 없음', 'Zero difference'),
    hold: t('정오 값 유지', 'Keep noon value'),
    other_lunch: t('다른 점심 평균', 'Other lunch mean'),
  });
  const wTitle = (t) => t('학습한 가중치 저장', 'Save fitted weights');
  const table = (head, body, cls = '') =>
    `<div class="ht-row ht-row-head ${cls}">${head.map((v) => `<span>${v}</span>`).join('')}</div>${body}`;
  function markup({ t }) {
    const route = t('예측 경로', 'Forecast paths');
    const save = t('현재 표 저장', 'Download current table');
    const options = Object.entries(events(t));
    const example = t('영양 음료 마시고 두 시간 뒤 자전거', 'Formula then 2 hours later cycling');
    return `<section id="ht-root">
   <div class="ht-header">
    ${toggle('mode', [t('실측과 비교', 'Evaluation'), t('직접 학습', 'Train locally')], t('실험 방식', 'Experiment'))}
    <span id="ht-status"></span>
    ${action('top', '<span id="ht-live"></span>' + icon('up', 13), t('현재 경로로 이동', 'Return to chart'), 'ht-top')}
    ${btn('humet-csv', save, icon('data', 15) + ' CSV', 'ht-download')}
   </div>
   <div class="ht-layout">
    <div class="ht-main">
     <div class="ht-checkline" id="ht-checkline">
     ${toggle('question', [t('오전 기록', 'Morning labs'), t('학습법 비교', 'Fit method'), t('외부 시험', 'Other studies')], t('확인할 차이', 'Evaluation question'))}
     ${toggle('target', ['B − A', 'A', 'B'], t('조건 또는 두 조건의 차이', 'Condition or difference'))}
     </div>
     <section class="ht-plot">
      <div class="ht-rowline">
       <div><small id="ht-kicker"></small><h3 id="ht-headline"></h3></div>
       ${toggle('view', [t('시간', 'Time'), '3D'], route)}
      </div>
      <div id="ht-rejected" class="ht-warn" hidden></div>
      <div id="ht-metrics"></div>
      <div id="ht-floor" class="ht-warn" hidden></div>
      <div class="ht-frame">
       <div id="ht-canvas" aria-label="${route}" tabindex="0" role="img"></div>
       <div id="ht-orbit" hidden>${action('camera', icon('reset', 14), t('시점 초기화', 'Reset camera'))}</div>
      </div>
      <div id="ht-scale" hidden></div>
      <div id="ht-revision" hidden></div>
      <div id="ht-scrub">
       ${action('play', icon('play', 15), t('시간 재생', 'Play hours'))}
       ${toggle(
         'time',
         [0, 1, 2, 3, 4].map((h) => String(h + 12) + ':00'),
         t('시각 선택', 'Select hour'),
       )}
      </div>
      <div class="ht-pick">
       ${toggle('metric', names(t), t('검사 항목', 'Biomarker'))}
       <small id="ht-unit"></small>
      </div>
     </section>
     <div id="ht-under"></div>

    </div>
    <section class="ht-aside" id="ht-summary">
      <span class="ht-tiny">HuMet   ·   ${t('건강한 남성 15명', '15 healthy men')}</span>
      <h3>${t('아침이 다른 두 점심', 'Same lunch, different mornings')}</h3>
      <p>${t('정오에는 두 날 모두 같은 영양 음료를 마셨습니다. 네 시간 전 아침 식사와 그전의 공복 시간이 달랐습니다.', 'The same formula was served at noon on both days. Breakfast four hours earlier and the prior fast differed.')}</p>
      <div class="ht-context"><b>A</b><span>${t('36시간 공복 뒤 영양 음료', 'Formula after a 36 h fast')}</span><b>B</b><span>${t('포도당 75 g에 해당하는 음료', 'Drink equivalent to 75 g of glucose')}</span></div>
      <div id="ht-mae"></div>
      <p id="ht-note"></p>
      ${action('start', icon('ai', 17) + t('이 자료로 직접 학습', 'Train on these data') + icon('right', 15), t('기기에서 학습 시작', 'Fit the model on this device'), 'ht-primary')}
      ${btn('observer-lab',t('워릭대 자료와 비교','Compare with Warwick data'),icon('data',16)+t('두 끼 비교 · 검사값 보정','Two meals · Lab updates')+icon('right',15),'ht-primary')}
      <details><summary>${t('처음 보는 조합의 오차', 'Error on unseen sequences')}</summary><div id="ht-transfer"></div></details>
      <details><summary>${t('자료와 평가 방법', 'Sources and evaluation')}</summary>
       <p>${t('한 명의 모든 기록을 뺀 뒤 나머지 14명으로 학습했습니다. 두 점심을 따로 예측하고, 개인별 B − A의 오차를 시각과 사람에 걸쳐 평균했습니다. 실제 순서가 고정돼 있어 아침 음료의 효과를 분리할 수 없습니다.', 'Training excluded all visits of one person at a time. Each lunch was forecast separately. Absolute errors on individual B − A differences were averaged over hours and people. The order was fixed. We cannot isolate the breakfast effect.')}</p>
       <p>${t('혈장 검사 결과입니다. 소변의 상대 신호로는 농도를 계산할 수 없습니다. 건강 의사결정에 사용할 수 없습니다.', 'Plasma assays. Relative urine signals cannot be converted to concentrations. Do not use for medical decisions.')}</p>
       <small>Krug et al. (2012) · Weinisch et al. (2024)<br/>tools/evidence/HUMET.md</small>
      </details>
    </section>
    ${S.HumetExternal.markup(t)}
    <section class="ht-aside" id="ht-methods" hidden>
      <span class="ht-tiny">HuMet · ${t('15명 · 같은 점심 두 번', '15 men · Same lunch twice')}</span>
      <h3>${t('두 학습법의 예측 오차', 'Two ways to train the same model')}</h3>
      <p>${t('A는 긴 공복과 영양 음료, B는 포도당 음료를 거친 뒤의 점심입니다. 학습할 때 매시간 실측값을 쓰거나, 시작 이후 모델의 예측을 이어서 썼습니다.', 'A followed fasting and a formula breakfast. B followed a glucose drink. Training used either measured inputs every hour or predictions after the start.')}</p>
      <div id="ht-scores"></div>
      ${action('sequence', icon('ai', 17) + t('연속 예측으로 직접 학습', 'Fit a rollout on this device') + icon('right', 15), t('연속 예측으로 직접 학습', 'Fit a rollout on this device'), 'ht-primary')}
      <details><summary>${t('읽는 방법과 한계', 'Reading these scores')}</summary>
      <p>${t('한 사람의 두 점심을 포함한 모든 기록을 학습에서 뺐습니다. 각자 정오의 검사값에서 시작해 4시간 동안 예측했습니다. 두 학습법 모두 오전 기록을 사용합니다. 그래프는 15명의 평균이고 오차는 개인별로 구한 뒤 평균했습니다.', 'All visits of one person were excluded for each test. Both models used morning history and forecast four hours from noon. Curves show means over 15 people. Absolute errors were computed first for each person, then averaged.')}</p>
      <p>${t('마지막 표는 갱신 후와 전을 비교합니다. 위의 두 표에는 연속 예측에서 한 시간씩 학습한 오차를 뺀 값을 표시합니다. 구간은 예측을 고정하고 사람을 1만 번 다시 뽑았습니다. 갱신 실험은 13시 검사값 3개로 해당 시각의 상태만 바꿨습니다. 점심 순서가 고정돼 인과를 알 수 없고, 진료에 쓸 수 없습니다.', 'The last table gives after minus before. In the other two tables, change is rollout minus hourly. The interval uses 10,000 participant resamples at fixed forecasts. Updating replaces only the state at 13:00 with three measurements. Fixed visit order precludes causal comparisons. No medical use.')}</p>
      <small>Krug et al. (2012) · Weinisch et al. (2024)<br/>tools/evidence/HUMET_TRAJECTORY.md</small>
      </details>
    </section>
    <section class="ht-aside" id="ht-lab" hidden>
     <div class="ht-rowline">
      <div><small class="ht-tiny">15 × 20 · 300 ${t('전이 쌍', 'transitions')}</small><h3>${t('대사 반응 학습', 'Train a plasma model')}</h3></div>
      ${action('reset', icon('reset', 15) + t('초기화', 'Reset'), t('학습과 두 일정 초기화', 'Reset training and both visits'))}
     </div>
     ${toggle('objective', [t('한 시간씩 학습', 'Hourly fit'), t('연속 예측 학습', 'Rollout fit')], t('학습 방법', 'Training objective'))}
     <div class="ht-fit">
      <label>${t('오전 검사값', 'Morning labs')}<select id="ht-memory"><option value="1">${t('포함', 'Include')}</option><option value="0">${t('빼고 재학습', 'Refit without')}</option></select></label>
      <label>${t('규제 강도', 'Ridge penalty')} λ<select id="ht-penalty">${list(
        M.penalties.map((p) => [p, p]),
        1,
      )}</select></label>
     </div>
     <small id="ht-fit-status" role="status"></small>
     <div id="ht-diagnostic"></div>
     ${toggle('editor', [t('행동', 'Actions'), t('검사값', 'Labs'), t('가중치', 'Weights'), t('갱신', 'Update')], t('모델과 입력', 'Model and inputs'))}
     <div id="ht-visit">
      <div class="ht-rowline">
       ${toggle('side', ['A', 'B'], t('수정할 경로', 'Edit path'))}
       <span id="ht-custom"></span>
       ${action('copy', icon('copy', 14) + '<span id="ht-copy"></span>', t('다른 쪽의 모든 입력 복사', 'Copy all inputs from the other visit'))}
      </div>
      <div id="ht-actions">
       <div class="ht-form">
        <label>08:00<select id="ht-morning">${list(options.slice(0, 2))}</select></label>
        ${Array.from({ length: 4 }, (_, i) => `<label>${12 + i}:00<select id="ht-at-${i}">${list(options)}</select></label>`).join('')}
       </div>
       <label id="ht-prompt-label" for="ht-entry"></label>
       <div class="ht-send"><input id="ht-entry" type="text" maxlength="240" placeholder="${example}" autocomplete="off" />
        ${action('parse', icon('send', 16), t('문장으로 점심 이후 일정 교체', 'Replace schedule from noon with text'))}
       </div>
       <div id="ht-error" class="ht-warn" role="alert" hidden></div>
       <small id="ht-message"></small>
       <small>${t('검사값도 한 문장에 넣을 수 있습니다. 예) 영양 음료, 13시 혈당 140, 14시 자전거', 'Add readings with a time. Try “Formula, 1 pm blood glucose 140, 2 pm cycling”.')}</small>
       <small>${t('시각을 생략하면 정오부터 한 시간씩 배치합니다. 한 칸은 연구의 자극 1회입니다. 섭취량이나 운동 시간은 지정할 수 없습니다.', 'Without times, events start at noon an hour apart. Each entry is one study exposure. Amount and duration are fixed.')}</small>
      </div>
      <div id="ht-labs" hidden>
       <div class="ht-rowline">
       ${toggle('draw', ['08:00', '10:00', '12:00'], t('채혈 시각', 'Blood draw time'))}
       </div>
       ${names(t)
         .map(
           (label, i) =>
             `<div class="ht-read"><label for="ht-value-${i}">${label} <small>${unit(i)}</small></label><input required id="ht-value-${i}" min="${M.limits[i][0]}" max="${M.limits[i][1]}" type="number" step="any" inputmode="decimal"/><input id="ht-drag-${i}" type="range" min="${M.limits[i][0]}" max="${M.limits[i][1]}" step=".1" aria-label="${label}"/></div>`,
         )
         .join('')}
       ${action('noon', t('정오 검사값만 같게', 'Match noon labs only'))}
       <div id="ht-invalid" class="ht-warn" role="alert" hidden></div>
       <small id="ht-lab-note"></small>
      </div>
      <div id="ht-observe" hidden>
       <div class="ht-rowline"><h4>${t('도중에 검사값 넣기', 'Add measurements')}</h4>
          ${action('clear', t('이 시각 비우기', 'Clear hour'))}
       </div>
       ${toggle('hour', ['13:00', '14:00', '15:00'], t('검사 시각', 'Measurement time'))}
       <small>${t('가상의 값을 넣으세요. 빈칸은 예측을 유지합니다. 인슐린 0은 검사값으로 처리합니다.', 'Use simulated values. Blank fields keep the forecast. Insulin of zero counts as a reading.')}</small>
       <div id="ht-arrival">
        <div class="ht-arrival-row"><span>${t('검사', 'Assay')}</span><span>${t('예측', 'Forecast')}</span><span>${t('새 값', 'Reading')}</span><span>${t('반영 후', 'State')}</span></div>
        ${names(t)
          .map(
            (v, i) => `<div class="ht-arrival-row">
          <label for="ht-receive-${i}">${v} <small>${unit(i)}</small></label>
          <span id="ht-issued-${i}"></span>
          <input id="ht-receive-${i}" type="number" inputmode="decimal" step="any" autocomplete="off" min="${M.limits[i][0]}" max="${M.limits[i][1]}" placeholder="—" aria-describedby="ht-range-${i}" />
          <span id="ht-state-${i}"></span>
          <small id="ht-range-${i}" hidden>${M.limits[i].join(' – ')}</small>
         </div>`,
          )
          .join('')}
       </div>
       <div id="ht-unfit" role="alert" class="ht-warn" hidden></div>
       <label for="ht-gain"><span>${t('새 값 반영 비율', 'Weight on readings')}</span><b id="ht-percent"></b></label>
       <input id="ht-gain" type="range" min="0" max="100" step="1">
       <div id="ht-impact" role="status"></div>
       <small>${t('지금까지의 예측은 유지하고 다음 한 시간부터 바꿉니다. 반영 비율은 사용자가 정한 실험값입니다. CSV에 입력한 검사값이 포함됩니다.', 'Forecasts through this hour stay fixed. Your chosen weight affects later hours. The CSV includes entered readings.')}</small>
      </div>
     </div>
     <div id="ht-weights" hidden>
      <div class="ht-rowline"><b>${t('다음 상태의 계수', 'Next-state weights')}</b>
        ${btn('humet-weights', wTitle(t), icon('data', 14) + ' JSON', 'ht-download')}
      </div>
      <div id="ht-coeff"></div>
      <small>${t('각 행은 입력 하나가 표준화된 다음 상태에 곱해지는 계수입니다. 빠른 흔적과 느린 흔적은 시간당 0.2배와 0.7배가 됩니다.', 'Each row maps one input to the next scaled state. The two traces for each event decay by factors of 0.2 and 0.7 per hour.')}</small>
     </div>
     <p id="ht-limit"></p>
     <details><summary>${t('무엇을 학습하나요?', 'What is learned?')}</summary>
       <p>${t('검사값 세 개와 앞선 행동의 영향을 받아 한 시간 뒤 검사값을 구하는 선형식을 학습합니다. 15명의 관측 구간을 합산한 행렬만 사용합니다. λ를 높이면 계수가 작아지도록 더 강하게 제한합니다. 입력을 수정하면 상태를 다시 계산하고, 학습 설정을 바꾸면 가중치를 다시 구합니다.', 'One linear rule maps current assays and earlier events to all three assays an hour later. Only matrix sums across 15 participants are used. Higher λ penalizes large weights more strongly. Edits recalculate the state. Changing a training setting refits the weights.')}</p>
       <p>${t('영양 음료는 하루 필요 열량의 3분의 1, 포도당 음료는 포도당 75 g에 해당합니다. 고지방 음료, 자전거, 한랭 자극도 연구에서 정한 한 번의 조건을 나타냅니다. 한 시간 내의 변화는 알 수 없습니다.', 'The formula provided one third of daily energy. The glucose drink represented 75 g of glucose. Lipid, cycling and cold each indicate one protocol exposure. Within-hour changes are unresolved.')}</p>
       <small>${t('혈장 검사와 소변의 포도당은 다릅니다. 건강 판단에 사용할 수 없습니다.', 'Plasma assays do not determine urinary glucose. No medical guidance.')}</small>
     </details>
    </section>
   </div>
  </section>`;
  }

  const marker = (c, label, v) =>
    `<div style="--ink:${colors[c]}"><small>${label}</small><strong>${v}</strong></div>`;
  function metrics(t, { train, h, index, result, view }) {
    const a = (k) => num(result[k][h][index], k !== 'A' && k !== 'B');
    if (train || view)
      return marker('A', 'A', a('A')) + marker('B', 'B', a('B')) + marker('gap', 'B − A', a('gap'));
    return (
      marker('gap', t('실측 평균', 'Observed'), a('gap')) +
      marker('memory', t('오전 포함', 'With labs'), h ? a('memory') : '—') +
      marker('refit', t('오전 제외', 'Without'), h ? a('refit') : '—')
    );
  }
  const cells = (row) => row.map((v) => `<span>${v}</span>`).join('');
  function readings(t, { train, h, index, result }) {
    const title = train ? t('학습 모형의 예측', 'Model output') : t('실측 평균', 'Observed means');
    return (
      `<div class="ht-rowline"><b>${h + 12}:00 · ${title}</b><small>${t('혈장', 'Plasma')}</small></div>` +
      table(
        ['', 'A', 'B', 'B − A'],
        names(t)
          .map(
            (label, i) =>
              `<div class="ht-row" data-selected="${index === i}">${cells([label + ` <small>${unit(i)}</small>`, num(result.A[h][i]), num(result.B[h][i]), num(result.gap[h][i], true)])}</div>`,
          )
          .join(''),
      )
    );
  }
  function updateLegend(t, { result: r, h, index }) {
    const effect = M.sides
      .map((side) => {
        const now = r[side][h][index],
          prior = r.prior[side][h][index];
        return `<span style="--ink:${colors[side]}"><b>${side}</b> ${num(prior)} → ${num(now)} <small>(${num(now - prior, true)})</small></span>`;
      })
      .join('');
    const legend = t(
      '흐린 선은 갱신 전 경로, 마름모는 반영한 상태입니다.',
      'Faint lines show the original forecast. Diamonds mark revised states.',
    );
    return `<div>${t('갱신 전후의 예측', 'Original → revised')} · ${12 + h}:00 · ${names(t)[index]} <small>${unit(index)}</small></div><div class="ht-up-diff">${effect}</div><small>${legend}</small>`;
  }
  function received(t, { result: r, index, side, hour }, visits) {
    const key = M.sides[side],
      h = hour + 1;
    const before = r.prior[key][h + 1][index],
      after = r[key][h + 1][index];
    const places = M.sides.flatMap((k, j) =>
      visits[k].updates.flatMap((u, p) => {
        const items = u.readings.flatMap((x, i) => (x === null ? [] : [names(t)[i] + ' ' + num(x)]));
        if (!items.length) return [];
        const lead = `${k} · ${13 + p}:00`;
        return [
          `<button type="button" data-ht="jump-${j * 3 + p}" aria-pressed="${j === side && p === hour}"><b style="color:${colors[k]}">${lead}</b><span>${items.join(' · ')} × ${Math.round(100 * u.gain)}%</span></button>`,
        ];
      }),
    );
    const title = t('모든 갱신 전후의 예측', 'Before and after all updates');
    return `<small>${title}</small><div>${key} · ${13 + h}:00 · ${names(t)[index]} <b>${num(before)} → ${num(after)}</b> ${unit(index)}</div>${places.length ? `<div id="ht-points">${places.join('')}</div>` : ''}`;
  }
  function explain(t, { result, h, index }) {
    const terms = result.terms[h].map((s) => s[index]);
    const rows = [
      t('정오 상태', 'Noon state'),
      t('아침 음료', 'Breakfast'),
      t('정오 이후', 'Later events'),
      t('검사값 기억', 'Lab history'),
      t('0 하한 보정', 'Zero floor'),
      t('중간 검사값', 'New readings'),
    ];
    const max = Math.max(0.01, ...terms.map(Math.abs));
    return (
      `<div class="ht-rowline"><b>${t('B − A를 나누어 보면', 'What adds up to B − A')}</b><small>${unit(index)}</small></div><div class="ht-terms">` +
      terms
        .map((v, i) => {
          if ((i === 4 && Math.abs(v) < 1e-8) || (i === 5 && !result.applied)) return '';
          const r = (Math.abs(v) / max) * 50;
          return `<div class="ht-term"><span>${rows[i]}</span><i><i style="left:${v < 0 ? 50 - r : 50}%;width:${r}%;background:${v < 0 ? colors.A : colors.B}"></i></i><b>${num(v, true)}</b></div>`;
        })
        .join('') +
      `</div><small>${t('계산식 안에서 차이를 나눈 값입니다. 정오 값은 검사값 기억에도 들어갑니다. 각 항의 합은 반올림 전 B − A와 같습니다.', 'Terms in a model equation. Noon labs also enter history. Contributions sum to the difference before rounding.')}</small>`
    );
  }
  function errors(t, i) {
    const keys = ['memory', 'refit', 'mean', 'pooled', 'hold'],
      max = Math.max(...keys.map((k) => v.mae[k][i]));
    return (
      `<h4>${t('개인별 차이의 평균 절대오차', 'MAE for individual B − A')}</h4><small>${names(t)[i]} · ${unit(i)} · ${t('식후 1~4시간 평균', '1–4 h average')}</small>` +
      keys
        .map(
          (k) =>
            `<div class="ht-err-row" style="--ink:${colors[k] || '#8ca6bf'}"><div class="ht-rowline"><span>${methods(t)[k]}</span><b>${num(v.mae[k][i])}</b></div><i style="--length:${(v.mae[k][i] * 100) / max}%"></i></div>`,
        )
        .join('')
    );
  }
  function note(t, i) {
    const p = v.primary,
      [lo, hi] = p.refit_95;
    const str = `${num(p.difference, true)} [${num(lo, true)}, ${num(hi, true)}] mg/dL`;
    return i === 0
      ? t(
          `오전 검사값을 넣으면 15명 중 ${p.wins}명에서 오차가 줄었습니다. 오차 차이는 ${str}입니다. 사람을 1만 번 다시 뽑아 학습한 95% 구간은 0을 포함합니다.`,
          `Morning labs reduced error for ${p.wins} of 15. The difference was ${str}. The 95% interval from 10,000 participant resamples with refitting includes zero.`,
        )
      : t(
          '보조 지표입니다. 혈당에서 계산한 95% 구간은 이 항목에 적용하지 않습니다.',
          'Secondary outcome. The interval for glucose does not apply to this assay.',
        );
  }
  function transfer(t, i) {
    const keys = ['memory', 'refit', 'other_lunch', 'hold'];
    return (
      table(
        [unit(i), t('A 제외', 'No A'), t('B 제외', 'No B')],
        keys
          .map(
            (k) =>
              `<div class="ht-row ht-three">${cells([methods(t)[k], ...M.sides.map((s) => num(v.transfer[s][k][i]))])}</div>`,
          )
          .join(''),
        'ht-three',
      ) +
      `<small>${t('특정 점심을 모든 사람에게서 제외하고 해당 점심만 예측한 오차입니다. B를 뺀 경우 이어지는 자전거 기록도 뺐습니다.', 'Error for one lunch after removing its sequence from all training participants. Holding out B also removes subsequent cycling.')}</small>`
    );
  }
  function follow(t, { h, index }) {
    if (!h)
      return t(
        '정오 검사값을 알고 있는 상태에서 두 점심의 경로를 각각 시작합니다.',
        'Each trajectory starts with its own known noon labs.',
      );
    if (!index) {
      const d = v.directions;
      return t(
        `${12 + h}시에 혈당이 A보다 B에서 높았던 사람은 15명 중 ${d.observed_positive[h - 1]}명입니다. 오전 검사값을 쓴 모델은 ${d.predicted_positive.memory[h - 1]}명, 제외한 모델은 ${d.predicted_positive.refit[h - 1]}명에서 B가 높다고 예측했습니다. 탐색 분석입니다.`,
        `At ${12 + h}:00, B was higher in ${d.observed_positive[h - 1]} of 15 people. The forecast was higher for ${d.predicted_positive.memory[h - 1]} with morning labs and ${d.predicted_positive.refit[h - 1]} without. Exploratory check.`,
      );
    }
    const a = num(v.hourly.memory[h - 1][index]),
      b = num(v.hourly.refit[h - 1][index]);
    return t(
      `이 시각의 평균 절대오차는 오전 검사값을 쓰면 ${a}, 제외하면 ${b} ${unit(index)}입니다.`,
      `At this hour, MAE was ${a} with morning labs and ${b} ${unit(index)} without.`,
    );
  }
  function weights(t, m) {
    const column = names(t),
      inputs = [
        t('절편', 'Intercept'),
        ...column,
        ...settings.events.flatMap((k) => ['0.2', '0.7'].map((r) => events(t)[k] + ' · ' + r)),
        ...column.map((b) => b + ' · ' + t('기억', 'History')),
      ];
    return table(
      [t('입력', 'Input'), ...column],
      m.weights
        .map((r, i) => `<div class="ht-row ht-coef">${cells([inputs[i], ...r.map((x) => num(x, true, 3))])}</div>`)
        .join(''),
      'ht-coef',
    );
  }
  S.HumetView = Object.freeze({
    markup,
    readings,
    received,
    updateLegend,
    explain,
    metrics,
    note,
    errors,
    follow,
    transfer,
    weights,
  });
})(globalThis.HWMStudio);
