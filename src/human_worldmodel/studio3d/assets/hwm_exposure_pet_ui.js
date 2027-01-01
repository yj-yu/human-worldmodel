/* Paired tracer observations and out-of-sample estimates. Blood used for
 * conditioning is never displayed or exported as a successful prediction. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    P = S.ExposurePet,
    D = S.ExposurePetData;
  const { signed } = P;
  const id = (k) => 'pet-' + k,
    button = (key, title, attr) => V.btn(id(key), title, attr);
  const switches = (key, names) => V.group(id(key), names);
  const f = (v, d = 2) => v.toFixed(d);
  const factor = (v) => f(v, 3) + '×';
  const names = (t) => ({
    unchanged: t('첫 값 유지', 'Carry baseline'),
    second_mean: t('다른 참가자 평균', 'Other volunteers’ mean'),
    paired_change: t('장기별 변화율', 'Tissue changes'),
    blood_change: t('혈액 변화율 일괄 적용', 'Scale by blood'),
    label_budget: t('추적자 수지', 'Tracer budget'),
    same_partition: t('첫 분배비 유지', 'Keep first K'),
    replace_liver: t('간 분배비만 갱신', 'Update liver K'),
    pool_partition: t('모든 분배비 갱신', 'Pool all K'),
    change_partition: t('분배비 변화율', 'Changes in K'),
  });
  const descriptions = (t) => ({
    unchanged: t(
      '두 번째 검사에서도 첫 검사와 같은 값이라고 가정합니다.',
      'Assume the same signal as at the first visit.',
    ),
    second_mean: t(
      '참가자 본인을 빼고 나머지 사람들의 두 번째 검사값을 부위별로 기하평균합니다.',
      'Use the other volunteers’ geometric mean follow-up area at each site.',
    ),
    paired_change: t(
      '다른 참가자들의 부위별 두 번째 / 첫 번째 비율을 기하평균해 첫 검사값에 곱합니다.',
      'Scale each area by the geometric mean paired ratio at that site in the training group.',
    ),
    blood_change: t(
      '다른 참가자들의 혈액 변화 비율을 기하평균해 모든 부위에 똑같이 적용합니다.',
      'Apply the training group’s geometric mean blood ratio to all sites.',
    ),
    label_budget: t(
      '간 이외의 분포는 일정하다고 가정하고 간 분배비만 다른 참가자에게서 배웁니다. 아래에서 가정을 바꿔 보세요.',
      'Hold the non-liver coefficient fixed and learn liver K from the others. Test assumptions below.',
    ),
    same_partition: t(
      '관측한 두 번째 혈액 면적에 본인의 첫 조직 / 혈액 면적비 K를 곱합니다.',
      'Multiply observed second blood area by that person’s first tissue-to-blood area ratio K.',
    ),
    replace_liver: t(
      '간에만 다른 참가자의 두 번째 분배비 K의 기하평균을 적용합니다. 나머지는 첫 분배비를 유지합니다.',
      'Use the others’ geometric mean follow-up K just for liver. Keep each person’s first K elsewhere.',
    ),
    pool_partition: t(
      '모든 조직에서 다른 참가자들의 두 번째 K를 기하평균해 관측한 두 번째 혈액 면적에 곱합니다.',
      'At every site multiply the observed second blood area by the others’ geometric mean follow-up K.',
    ),
    change_partition: t(
      '첫 K에 다른 참가자들의 분배비 변화 배수를 기하평균해 곱합니다.',
      'Scale the individual’s first K by the geometric mean change in K in the training group.',
    ),
  });
  function markup(t) {
    const observed = t('관측', 'Observed'),
      estimate = t('추정', 'Estimate');
    return `<div id="xp-pet" hidden>
    <div id="xp-pet-top" class="xp-row">
     <div><h3>${t('혈액과 간의 엇갈린 변화', 'When liver and blood diverge')}</h3>
     <small>${t('[¹¹C]글리부리드 PET · 리팜피신 전처리 비교 · 10명', '[¹¹C]glyburide PET · Rifampicin pretreatment · 10 people')}</small></div>
     <div class="xp-tools">${button('return', t('← 혈중 이동', '← Circulation'))}${V.link('PET', t('출처', 'Sources'))}${button('csv', 'CSV')}</div>
    </div>
    <div id="xp-pet-layout">
     <section class="xp-card" id="xp-pet-view">
      <div class="xp-row xp-header">
       ${switches('layer', { body: t('전신', 'Body'), trunk: t('몸통', 'Torso'), abdomen: t('복부', 'Abdomen') })}
       <div class="xp-tools">
        ${button('minus', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${button('plus', '+', `aria-label="${t('확대', 'Zoom in')}"`)}
        ${button('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset view')}"`)}
       </div>
      </div>
      <div id="xp-pet-mount"></div>
      <div class="xp-inset" id="xp-pet-key">
       <div class="xp-row">${switches('field', { observed, estimate, gap: t('추정 − 관측', 'Estimate − obs.') })}${button('solo', t('선택 부위만', 'Isolate site'))}</div>
       <div class="xp-pet-range"><span id="xp-pet-low"></span><i aria-hidden="true"></i><span>0</span><i aria-hidden="true"></i><span id="xp-pet-high"></span></div>
       <small id="xp-pet-note"></small>
       <small>${t('0–30분 누적 PET 신호를 해부 모형에 표시합니다. 실제 스캔이나 혈장 약물 농도가 아닙니다.', 'Integrated 0–30 min PET signal on an anatomical model. No individual images or plasma concentrations.')}</small>
      </div>
     </section>
     <section class="xp-card xp-inset" id="xp-pet-comparison">
      <div class="xp-row">${switches('mode', { baseline: t('첫 검사만', 'First visit'), given: t('두 번째 혈액 공개', 'Reveal 2nd blood') })}
       ${V.select('pet-method', t('추정 방법', 'Estimator'), {})}
      </div>
      <p id="xp-pet-method-info"></p>
      <div class="xp-pet-columns" id="xp-pet-columns"><span>${t('부위', 'Site')}</span><small>${t('평균 변화율', 'Mean change')}</small><span>${t('관측', 'Obs.')}</span><span>${t('추정', 'Est.')}</span><span>${t('오차', 'Error')}</span></div>
      <div id="xp-pet-rows">${P.sites.map((k) => `<button type="button" data-xp-pet-region="${k}" class="xp-pet-columns"><span>${P.labels(t)[k]}</span><i aria-hidden="true"><b></b><b></b></i><span></span><span></span><b></b></button>`).join('')}</div>
      <small id="xp-pet-legend">${t('위 막대는 관측, 아래는 추정입니다. 개인별 변화율을 평균했습니다.', 'Upper bars show observed changes. Lower bars show estimates. Both average individual changes.')}</small>
      <div class="xp-row" id="xp-pet-score"><strong id="xp-pet-total"></strong><small>${t('오차 배수는 1에 가까울수록 좋습니다.', 'Error factors closer to 1 are better.')}</small></div>
      <div class="xp-line"></div>
      <div class="xp-row"><h3 id="xp-pet-site"></h3><small id="xp-pet-directions"></small></div>
      <div id="xp-pet-values" aria-live="polite"></div>
      <p id="xp-pet-reason"></p>
      <details id="xp-pet-impact">
        <summary id="xp-pet-impact-title"></summary>
        <div class="xp-content">
         <div id="xp-pet-impact-meter" aria-hidden="true"><i></i></div>
         <p id="xp-pet-impact-effect" aria-live="polite"></p>
         <small>${t('추적자 수지 모형에서 두 번째 혈액 면적만 실측값으로 바꾸면 간 K만 갱신한 모형이 됩니다. 위에서 고른 추정법과 별개로 이 두 모형의 절대 로그 오차를 비교합니다.', 'Replacing only the budget’s second blood area with its measurement gives the liver-only update. This check compares their absolute log errors independently of the method above.')}</small>
         <p>${t('혈액과 분배비 오차가 반대 방향으로 작용하면 서로 일부 상쇄됩니다. 이때 혈액 오차만 없애면 조직 추정이 더 빗나갈 수 있습니다.', 'Blood and partition errors can cancel when they have opposite signs. Correcting only the blood value can then increase tissue error.')}</p>
         ${S.WorldView.research(t, 'tracerPet')}
        </div>
      </details>
     </section>
    </div>
    <div id="xp-pet-audit">
      <section class="xp-card xp-inset">
       <h3>${t('어디서 오차가 줄었나', 'Where did the error fall?')}</h3>
       <div id="xp-pet-bench"></div><p id="xp-pet-deletion"></p>
       <small>${t('같은 한 사람의 두 검사를 한꺼번에 학습에서 뺐습니다. 10번의 재분석 범위는 신뢰구간이 아닙니다.', 'Both scans from one volunteer were held out of training together. The ten refits give a sensitivity range, not a confidence interval.')}</small>
      </section>
      <section class="xp-card xp-inset">
       <h3>${t('추적자 수지 검증', 'Test the tracer budget')}</h3>
       <p>${t('간 용적과 누적 신호 총량을 바꿔도 첫 검사 기반 모형이 다른 참가자의 기하평균을 이기지 못했습니다.', 'The baseline-only budget lost to the other volunteers’ geometric means even after varying liver size or total integrated signal.')}</p>
       ${V.select('pet-budget', t('수지 민감도', 'Budget sensitivity'), Object.fromEntries(D.budgets.map(({ f, W }, i) => [i, `${f * 1000} mL/kg · ${W} min${i ? '' : t(' · 기준', ' · reference')}`])))}
       <div id="xp-pet-test" aria-live="polite"></div>
       <small>${t('수지 잔차는 간 이외의 분포 계수를 고정한 뒤 실제 혈액·간 면적을 넣어 확인했습니다. 이 설정은 위 지도를 바꾸지 않습니다.', 'For the budget residual we kept the non-liver coefficient fixed and inserted observed blood and liver areas. This sensitivity check leaves the map unchanged.')}</small>
      </section>
    </div>
    <details id="xp-pet-methods"><summary>${t('관측·추정 방법과 근거의 한계', 'Measurement, validation and limits')}</summary><div class="xp-content">
      <p>${t('건강한 참가자 16명 중 10명이 두 조건에서 촬영했습니다. 뇌는 9쌍입니다. 혈액은 좌심실과 대동맥 영상에서 추정했습니다. 대동맥·심실벽·허벅지 근육을 위치 표식으로 사용했습니다.', 'Of 16 healthy volunteers, 10 had paired scans. Brain had nine pairs. The blood signal comes from left ventricular and aortic images. The aorta, ventricular wall and thigh muscles are landmarks.')}</p>
      <p>${t('면적은 방사성 붕괴를 보정한 표준섭취계수의 시간 적분입니다. 변화율은 개인별로 계산한 다음 산술평균합니다. 평균 면적의 비율과 다릅니다. K는 각 검사의 조직 / 혈액 면적비입니다.', 'Area integrates decay-corrected standardized uptake values over time. Percent change averages individual ratios, which can differ from the ratio of means. K divides tissue area by blood area at the same visit.')}</p>
      <p>${t('오차 배수는 개인별 |ln(추정 / 관측)| 평균의 지수입니다. 조직 7곳은 로그 오차를 같은 비중으로 평균합니다. MAE는 평균 절대 오차입니다. 변화율 평균이 같아도 개인별 오차는 클 수 있습니다.', 'Error factor is exp(mean |ln(estimate / observation)|). The seven sites have equal weight on the log scale. MAE is mean absolute error. Similar mean changes may conceal large individual errors.')}</p>
      <p>${t('이 연구의 간 결과를 알고 검증 대상을 골랐습니다. 후속 모형 논문과 촬영 자료가 겹칩니다. 독립 검증이 필요합니다. 경구 엠파글리플로진에 이 수치를 옮길 수 없습니다.', 'The liver test was chosen with prior knowledge of the study. Follow-up models reuse scans. Independent validation is needed. These numbers cannot be applied to oral empagliflozin.')}</p>
      <small>Marie et al. (2025) · Table S1 · ${t('쌍별 변화와 교차 검증으로 가공', 'Adapted into paired changes and cross-validation')} · DOI ${D.doi} · CC BY 4.0 (creativecommons.org/licenses/by/4.0/)</small>
    </div></details>
   </div>`;
  }
  function create({ q, click, group, press, text, on, go, download, t }, scene, initial) {
    const stage = q('stage'),
      holder = stage.parentElement,
      after = stage.nextElementSibling;
    const node = (k) => q(id(k)),
      write = (k, v) => text(id(k), v),
      btn = (k, fn) => click(id(k), fn);
    const titles = names(t),
      notes = descriptions(t),
      sites = P.labels(t),
      missing = t('입력', 'Input');
    let active = false,
      visible = true,
      mode = initial.given ? 'given' : 'baseline',
      layer = 'body',
      field = 'observed',
      solo = false,
      site = 'liver';
    const memory = { baseline: 'label_budget', given: 'replace_liver' };
    const methods = node('method'),
      budget = node('budget'),
      rows = Array.from(node('rows').children);
    const compare = t('7개 조직', '7 tissues');
    function draw() {
      if (!active) return;
      if (!visible) return scene.set({}, false);
      const overlay = P.overlay(t, memory[mode], field, solo);
      scene.set({ model: overlay, row: { overlay }, focus: site, moving: false });
    }
    function colour() {
      press(id('field'), field);
      const limit = field === 'gap' ? '75 pp' : '50%';
      write('low', '−' + limit);
      write('high', '+' + limit);
      const note =
        field === 'gap'
          ? t(
              '평균 변화율 차이 · 파랑은 과소, 주황은 과대 추정입니다.',
              'Difference in mean changes · blue underestimates, orange overestimates.',
            )
          : field === 'observed'
            ? t(
                '관측된 평균 변화율 · 파랑은 감소, 주황은 증가입니다.',
                'Observed mean changes · blue decreases, orange increases.',
              )
            : t(
                '추정한 평균 변화율 · 파랑은 감소, 주황은 증가입니다.',
                'Estimated mean changes · blue decreases, orange increases.',
              );
      write(
        'note',
        note +
          (mode === 'given' && field !== 'observed'
            ? t(' 회색 혈액은 입력값입니다.', ' Grey blood is an input.')
            : ''),
      );
      node('solo').setAttribute('aria-pressed', String(solo));
      draw();
    }
    function detail() {
      const method = memory[mode],
        a = D.observed[site],
        e = D.scores[method][site];
      const unit = ' SUV·min';
      press(id('region'), site);
      write('site', sites[site] + ' · n = ' + a.n);
      write(
        'directions',
        t('관측', 'Observed') + ' ↑ ' + a.increase + ' ↓ ' + a.decrease + '  ·  SD ' + f(a.sd_pct, 1) + ' pp',
      );
      const entries = [
        [
          t('관측 면적 · 첫 → 두 번째', 'Observed area · first → second'),
          f(a.baseline) + ' → ' + f(a.followup) + unit,
        ],
        ...(a.K ? [[t('분배비 K의 평균', 'Mean K'), f(a.K.baseline, 3) + ' → ' + f(a.K.followup, 3)]] : []),
        ...(e
          ? [
              [t('두 번째 추정 면적 · MAE', 'Estimated area · MAE'), f(e.mean) + ' · ' + f(e.mae) + unit],
              [
                t('방향 일치 · 변화율 차이', 'Direction matched · gap'),
                e.correct + '/' + a.n + ' · ' + signed(P.read(method, site, 'gap'), 2) + ' pp',
              ],
            ]
          : []),
      ];
      node('values').innerHTML = entries.map(([k, v]) => V.row(k, v)).join('');
      let note;
      if (!e)
        note = t(
          '두 번째 혈액은 이미 알려 준 값이므로 예측 오차를 채점하지 않습니다.',
          'The second blood area was supplied to the model. It receives no prediction score.',
        );
      else if (site === 'liver' && mode === 'given') {
        const { same_partition: old, replace_liver: update } = D.scores;
        note = t(
          `첫 분배비로는 방향을 ${old.liver.correct}명만 맞혔습니다. 간 분배비를 갱신하면 ${update.liver.correct}명으로 늘고 MAE가 ${f(old.liver.mae)}에서 ${f(update.liver.mae)}로 줄었습니다.`,
          `First K got the direction right in ${old.liver.correct} case. Updating liver K raised this to ${update.liver.correct} and cut MAE from ${f(old.liver.mae)} to ${f(update.liver.mae)}.`,
        );
      } else if (site === 'liver' || site === 'blood') {
        note = t(
          '혈액은 9명에서 늘고 간은 10명 모두에서 줄었습니다. 혈액과 조직의 변화가 반대일 수 있습니다.',
          'Blood rose in nine people while liver fell in all ten. Tissue and blood can move in opposite directions.',
        );
      } else {
        const peer = mode === 'given' ? 'same_partition' : 'second_mean';
        const other = peer === method ? (mode === 'given' ? 'pool_partition' : 'label_budget') : peer;
        const base = D.scores[other][site];
        note = t(
          `${titles[other]}의 오차는 ${factor(base.factor)}입니다. 이 방법으로 바꾸면 방향을 ${base.correct}/${a.n} 맞힙니다.`,
          `${titles[other]} gives ${factor(base.factor)} error and matches direction in ${base.correct}/${a.n}.`,
        );
      }
      write('reason', note);
      const counts = site === 'blood' ? Object.values(D.observed).filter((x) => x.K) : [a];
      const sum = (key) => counts.reduce((n, z) => n + z[key], 0);
      const better = sum('improved'),
        worse = sum('worsened');
      const group = site === 'blood' ? compare : sites[site];
      write(
        'impact-title',
        t(
          `혈액 실측값 반영 · ${group} 개선 ${better}건 · 악화 ${worse}건`,
          `Measured blood · ${group} · ${better} better / ${worse} worse`,
        ),
      );
      write(
        'impact-effect',
        t(
          `${group}에서 오차가 줄어든 경우는 ${better}건(녹색), 커진 경우는 ${worse}건(주황)입니다. 열 명의 장기별 비교입니다.`,
          `${group} · ${better} smaller errors in green and ${worse} larger errors in orange. These are tissue comparisons from ten people.`,
        ),
      );
      node('impact-meter').firstElementChild.style.width = (100 * better) / (better + worse) + '%';
    }
    function bench() {
      const given = mode === 'given',
        key = given ? 'replace_liver' : 'label_budget',
        base = given ? 'same_partition' : 'second_mean';
      const { remove_min: lo, remove_max: hi } = D.contrasts[key][base];
      const out = P.modes[mode].map((k) => {
        const v = D.scores[k];
        const title = `<button type="button" data-xp-pet-try="${k}" aria-pressed="${k === memory[mode]}">${titles[k]}</button>`;
        return [
          title,
          v.blood ? factor(v.blood.factor) : missing,
          factor(v.liver.factor),
          factor(v.tissues.factor),
        ];
      });
      node('bench').innerHTML = V.table(
        [t('방법 선택', 'Select method'), sites.blood, sites.liver, compare],
        out,
      );
      const change = signed(lo, 3) + ' ~ ' + signed(hi, 3);
      write(
        'deletion',
        given
          ? t(
              `참가자를 한 명씩 더 제외하고 다시 학습해도 간 분배비 갱신은 첫 분배비 유지보다 7개 조직 오차 배수를 낮췄습니다. 차이는 ${change}입니다.`,
              `Updating liver K reduced seven-tissue error versus first K in every leave-one-more-out refit. Factor difference ${change}.`,
            )
          : t(
              `한 명씩 더 제외하고 다시 학습했습니다. 추적자 수지와 다른 참가자 평균의 7개 조직 오차 배수 차이는 ${change}입니다. 양수면 수지 모형의 오차가 큽니다.`,
              `Leaving out one more volunteer at a time gave a seven-tissue factor difference of ${change} for budget minus other volunteers’ mean. Positive means larger budget error.`,
            ),
      );
    }
    function test() {
      const b = D.budgets[+budget.value],
        ref = D.scores.second_mean;
      node('test').innerHTML =
        V.table(
          [t('오차 배수', 'Error factor'), sites.blood, sites.liver, compare],
          [
            [titles.label_budget, ...[b.blood, b.liver, b.tissues].map(factor)],
            [titles.second_mean, ...[ref.blood, ref.liver, ref.tissues].map((x) => factor(x.factor))],
          ],
        ) + V.row(t('수지 잔차 MAE', 'Budget residual MAE'), f(b.miss) + ' min');
    }
    function refresh() {
      const method = memory[mode],
        data = D.scores[method];
      methods.value = method;
      write('method-info', notes[method]);
      rows.forEach((button, i) => {
        const k = P.sites[i],
          a = D.observed[k],
          b = data[k];
        const [, bars, obs, est, err] = button.children;
        const values = [a.change_pct, b?.change_pct];
        values.forEach((v, j) => {
          const mark = bars.children[j];
          mark.hidden = v == null;
          mark.style.left = 50 + Math.min(0, v ?? 0) + '%';
          mark.style.width = Math.abs(v ?? 0) + '%';
          mark.dataset.sign = v < 0 ? 'neg' : 'pos';
        });
        obs.textContent = signed(a.change_pct) + '%';
        est.textContent = b ? signed(b.change_pct) + '%' : missing;
        err.textContent = b ? factor(b.factor) : '—';
        button.setAttribute(
          'aria-label',
          sites[k] +
            ', ' +
            t('관측 ', 'observed ') +
            obs.textContent +
            ', ' +
            t('추정 ', 'estimate ') +
            est.textContent +
            ', ' +
            t('오차 ', 'error ') +
            err.textContent,
        );
      });
      write('total', compare + ' · ' + factor(data.tissues.factor));
      bench();
      detail();
      colour();
    }
    function change(k) {
      mode = k;
      press(id('mode'), mode);
      methods.replaceChildren(...P.modes[mode].map((m) => new Option(titles[m], m)));
      refresh();
    }
    function changeLayer(k) {
      layer = k;
      press(id('layer'), k);
      scene.switchMode(k);
    }
    function focus(k) {
      if (!P.sites.includes(k)) return;
      site = k;
      if (!P.parts[layer].flat().includes(k)) changeLayer(['muscle', 'brain'].includes(k) ? 'body' : 'trunk');
      detail();
      draw();
    }
    group(id('mode'), change);
    group(id('field'), (k) => {
      field = k;
      colour();
    });
    group(id('layer'), (k) => {
      changeLayer(k);
      if (!P.parts[k].flat().includes(site)) focus('liver');
    });
    group(id('region'), focus);
    on(methods, 'change', () => {
      memory[mode] = methods.value;
      refresh();
    });
    on(budget, 'change', test);
    on(node('bench'), 'click', (e) => {
      const k = e.target.closest('[data-xp-pet-try]')?.dataset.xpPetTry;
      if (!P.modes[mode].includes(k)) return;
      memory[mode] = k;
      refresh();
      methods.focus({ preventScroll: true });
      node('comparison').scrollIntoView({ block: 'start' });
    });
    btn('home', scene.reset);
    btn('minus', () => scene.zoom(1 / 1.2));
    btn('plus', () => scene.zoom(1.2));
    btn('return', () => go('circulation'));
    btn('solo', () => {
      solo = !solo;
      colour();
    });
    btn('csv', () => download(P.csv(memory[mode]), 'hwm-pet-' + memory[mode] + '.csv'));
    return {
      set(show) {
        if (show === active) return;
        active = show;
        if (!show) {
          scene.set({}, false);
          holder.insertBefore(stage, after);
          return;
        }
        visible = true;
        node('mount').append(stage);
        text('stamp', 'BodyParts3D');
        changeLayer(layer);
        change(mode);
        test();
      },
      visible(v) {
        visible = v;
        draw();
      },
      focus,
    };
  }
  S.ExposurePetUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
