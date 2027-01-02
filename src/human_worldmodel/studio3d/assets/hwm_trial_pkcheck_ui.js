/* Mean concentration profiles and held personal draws have different
 * denominators. The personal view contains only aggregate errors. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    C = S.TrialCharts,
    P = S.TrialPKCheck,
    { mean, personal } = S.TrialPKCheckData,
    { chart, ink } = S.TrialDispositionPlot;
  const { num, signed } = C;
  const { min, max, abs, round } = Math;
  const ref = (id, label) => V.link(id, label);
  const pct = (v) => num(v * 100, 2) + '%';
  const labels = (t) => ({
    kim_single: 'Kim HC · 2023',
    yang_single: 'Yang · ' + t('1일차', 'Day 1'),
    jang_fifth: 'Jang · 2020',
    kim_fifth: 'Kim D · 2023',
    imamura: 'Imamura · ' + t('제2형 당뇨병', 'Type 2 diabetes'),
    cho: 'Cho · 2021',
    sha_fourth: 'Sha · ' + t('4일차', 'Day 4'),
    yang_tenth: 'Yang · ' + t('10일차', 'Day 10'),
    yang_single_d3og: 'Yang · ' + t('1일차', 'Day 1') + ' · D3OG',
    yang_tenth_d3og: 'Yang · ' + t('10일차', 'Day 10') + ' · D3OG',
    jang_fifth_paired: 'Jang + ' + t('로베글리타존', 'lobeglitazone'),
    kim_fifth_paired: 'Kim D + ' + t('에보글립틴', 'evogliptin'),
    imamura_paired: 'Imamura + ' + t('보글리보스', 'voglibose'),
  });
  const methods = (t) => ({
    virtual: t('가상 집단 평균', 'Virtual mean'),
    transit: t('대표 조건', 'Typical profile'),
    lag: t('흡수 지연', 'Lag model'),
    one: t('단일 구획', 'One compartment'),
  });
  const rules = (t) => ({
    prior: t('채혈 전', 'Before labs'),
    all_five: t('5개로 갱신', 'All five'),
    scale: t('2시간 값으로 비례 조정', 'Scale at 2 h'),
    carry: t('2시간 값 유지', 'Carry 2 h'),
    trough: t('복용 직전만', 'Predose only'),
    early: t('30분만', '30 min only'),
    latest: t('2시간만', '2 h only'),
    pair: t('30분과 2시간', '30 min and 2 h'),
    rise: t('직전부터 1시간까지', 'First three'),
  });
  const legend = (text, c = '') => `<span class="rv-key ${c}">${text}</span>`;
  const clock = (h) => num(h, 3).replace(/\.?0+$/, '') + ' h';
  const evidence = (
    t,
    k,
  ) => `<div class="rv-credit">${S.WorldView.research(t, 'trialPlasma')} ${ref('10.5281/zenodo.13987865', 'Nemitz, Elias & König · 2026')}
  ${ref('pmid:23887724', 'van der Walt · 2013')}
  ${k === 'individual' ? ref('pmid:32663790', 'Van der Aart-van der Beek · Fig. 3') : ''}
  </div><small>${t('공개 그림에서 읽은 값을 시간·단위 정렬 후 재집계했습니다.', 'Digitized profiles aligned in time and units, then re-aggregated.')} ${k === 'individual' ? personal.credit : mean.credit}</small>`;
  function nav(t, { tabs }) {
    return `<div id="xp-vp-rv-kinetics" class="pk-nav" hidden>${tabs('kinetics', {
      transport: t('3D 혈장', '3D plasma'),
      'blood-draw': t('가상 채혈', 'Virtual labs'),
      'plasma-check': t('연구 평균', 'Study means'),
      'sampling-check': t('6명 채혈', 'Six people'),
    })}</div>`;
  }
  function studies(t, { btn, tabs, drop, strip, tag, plot }) {
    return `<div class="rv-stack" id="xp-vp-rv-plasma-check" hidden>
    <div class="rv-inline">
      <div><span class="rv-eyebrow">DAPAGLIFLOZIN · 10 mg</span>
       <h4>${t('논문의 평균 곡선과 얼마나 가까울까?', 'How closely do the models follow published means?')}</h4></div>
      ${btn('curve-csv', t('13개 곡선 CSV', '13 curves · CSV'))}
    </div>
    <div class="rv-wide">
     <div class="rv-stack">
      <div class="rv-selects">${drop('publication', t('연구와 조건', 'Study and arm'), labels(t))}
       ${drop('estimation', t('예측식', 'Model'), methods(t))}</div>
      <div class="rv-inline"><b id="xp-vp-rv-publication-key"></b><div id="xp-vp-rv-pub-source"></div></div>
      <div class="rv-chart pk-curve">
       <div class="rv-inline"><div class="rv-legend">${legend(t('연구 평균', 'Study mean'), 'pk-white')}${legend(t('모형', 'Prediction'))}<span id="xp-vp-rv-companion" hidden></span></div>${tabs('window', { full: t('전체', 'Full'), early: '0–2 h' })}</div>
       ${plot('study-plot')}
       ${strip('draw-index', t('채혈 시점', 'Draw'), 0, 17)}
       <div class="rv-inline"><small id="xp-vp-rv-draw-kind"></small>${btn('worst', t('오차가 가장 큰 시점', 'Largest miss'))}</div>
      </div>
      <div class="rv-stats">
       ${tag('actual-c', t('연구 · ng/mL', 'Study · ng/mL'), 'pk-white')}
       ${tag('model-c', t('모형 · ng/mL', 'Model · ng/mL'))}
       ${tag('signed-c', t('오차 · ng/mL', 'Error · ng/mL'), 'peach')}
      </div>
      <small id="xp-vp-rv-publication-note"></small>
      <div class="rv-anchor" id="xp-vp-rv-contrast" hidden>
       <b id="xp-vp-rv-contrast-name"></b>
       <div id="xp-vp-rv-contrast-rows"></div>
       <small id="xp-vp-rv-contrast-note"></small>
      </div>
      <div class="rv-inline"><small id="xp-vp-rv-pair-hint"></small>${btn('other-condition', '')}</div>
     </div>
     <div class="rv-stack">
      <div class="rv-hero"><div><span>${t('선택한 곡선의 면적 기준 오차', 'Relative area error · selected curve')}</span><strong id="xp-vp-rv-relative"></strong></div>
       <div class="rv-compare"><span>${t('표본점 평균 절대오차', 'Grid MAE')}</span><b id="xp-vp-rv-grid-mae"></b></div></div>
      <div class="rv-anchor">
       <b>${t('오차가 어느 구간에 집중될까?', 'When does the model miss?')}</b>
       <div id="xp-vp-rv-regions"></div>
       <small>${t('각 구간의 절대오차 면적을 전체 관측 면적으로 나눴습니다. 세 구간의 합이 위의 점수이며 낮을수록 가깝습니다.', 'Each bar divides unsigned error area by total observed area. They add to the score above. Lower is closer.')}</small>
       <div id="xp-vp-rv-study-details"></div>
      </div>
      <div class="rv-anchor">
       <div class="rv-inline"><b id="xp-vp-rv-scores-title"></b>${tabs('weighting', { all: t('4개 평균', 'Mean of four'), arm: t('선택 곡선', 'Selection') })}</div>
       <div id="xp-vp-rv-main-scores"></div>
       <small id="xp-vp-rv-interpret"></small>
       <small>${t('4개 기준군은 한국 3개와 중국 1개입니다. 남성만 참여한 군이 3개라서 성별·집단별 오차를 판단할 수 없습니다.', 'Three Korean arms and one Chinese arm. Three included men only. These cannot validate performance by sex or ethnicity.')}</small>
      </div>
      <details><summary>${t('점수와 모형의 범위', 'Scoring and model limits')}</summary>
       <p>${t('기존 논문의 평균 농도와 모형 예측을 같은 시점에서 직선으로 연결한 뒤, 두 선 사이의 면적을 연구 곡선 아래 면적으로 나눕니다. 모형이 한쪽으로 크게 벗어나면 100%를 넘을 수 있습니다.', 'Connect measured and simulated means linearly on the same grid. Divide the area between curves by the area under the observed curve. Scores can exceed 100%.')}</p>
       <p>${t('가상 집단은 연구의 대표 나이·체중과 성별 비율에 개인차를 추가해 평균합니다. 성별마다 가상 경로를 8,192개 계산하고 CrCl은 100 mL/min으로 가정했습니다. 대표 조건은 개인차를 빼고 같은 비율을 적용합니다.', 'The virtual mean adds 8,192 draws of random effects per represented sex at study age and weight, then applies the sex mix. CrCl was assumed to be 100 mL/min. Typical profiles omit random effects with the same mix.')}</p>
       <p>${t('예측식을 먼저 고정하고 공개 자료로 후향 대조했습니다. 개인의 치료 효과나 실제 장기별 농도는 평가하지 않았습니다.', 'Predictions were frozen before retrieving these published curves for retrospective scoring. This comparison cannot estimate personal treatment effects or organ concentrations.')}</p>
      </details>
      ${evidence(t, 'study')}
     </div>
    </div>
   </div>`;
  }

  function sampling(t, { btn, tabs, drop, plot, tag }) {
    return `<div class="rv-stack" id="xp-vp-rv-sampling-check" hidden>
    <div class="rv-inline">
      <div><span class="rv-eyebrow">6 × 4 · DAPAGLIFLOZIN · 10 mg</span>
       <h4>${t('채혈을 더 하면 예측은 좋아질까?', 'Do more draws improve the forecast?')}</h4></div>
      ${btn('mask-csv', t('32개 조합 CSV', '32 subsets · CSV'))}
    </div>
    <div class="rv-wide">
     <div class="rv-stack">
      <div class="rv-anchor">
       <b>${t('2시간까지 어떤 값을 쓸까?', 'Choose draws through hour two')}</b>
       <div class="pk-masks">${P.drawNames.map((v, i) => btn('use-' + i, i ? t(v + '분', v + ' min') : t('직전', 'Before'), 'aria-pressed="true"')).join('')}</div>
       <div class="rv-inline"><small>${t('복용 직전부터 30분 간격', 'Every 30 minutes from predose')}</small>${tabs('presets', { 31: t('전체', 'All'), 30: t('직전 제외', 'Omit first'), 0: t('없음', 'None') })}</div>
       <div class="rv-hero"><div><span>${t('선택한 조합의 평균 절대오차', 'Selected subset MAE')}</span><strong id="xp-vp-rv-held-mae"></strong></div>
        <div class="rv-compare"><span>${t('평균 오차 · 예측 − 관측', 'Mean error · model − data')}</span><b id="xp-vp-rv-held-bias"></b></div></div>
       <small>${t('단위는 ng/mL입니다. 예측에 쓰지 않은 2.5·3·3.5·4시간 측정값 총 24개로 채점합니다. 공개 그래프를 읽어 계산한 6명의 집계입니다.', 'All errors in ng/mL. Scored on 24 later draws at 2.5, 3, 3.5 and 4 h. Only summaries from six digitized profiles are shown.')}</small>
      </div>
      <div class="rv-anchor">
       <b>${t('검사를 하나씩 바꿔 보면', 'Toggle one sample at a time')}</b>
       <div id="xp-vp-rv-single-test"></div>
       <div class="rv-legend">${legend(t('오차 감소', 'Improvement'), 'blue')}${legend(t('오차 증가', 'Worsening'), 'peach')}</div>
       <small id="xp-vp-rv-before-gap"></small>
       <small>${t('모든 조합에 같은 가상 경로와 측정 오차 모형을 썼습니다. 결과를 본 뒤 32개 조합을 비교했으므로 이 자료에서 가장 낮은 오차를 새 환자에게 기대할 수 없습니다.', 'All subsets use the same prior and error model. This 32-way comparison followed scoring. Picking the minimum would give an optimistic estimate for new people.')}</small>
      </div>
      <div class="rv-anchor">
       <b>${t('실측 자료와 모의실험의 결론이 다릅니다', 'A reversal between real and simulated tests')}</b>
       <div id="xp-vp-rv-shift-test"></div>
       <small>${t('검사 네 개에 복용 직전 값을 추가했을 때의 오차 변화입니다. 모형이 직접 만든 별도 2,048명에는 측정 오차를 더했습니다.', 'Change in MAE on adding predose to the other four samples. A separate simulation of 2,048 people included measurement error.')}</small>
       <p id="xp-vp-rv-ratio-gap"></p>
      </div>
     </div>
     <div class="rv-stack">
      <div class="rv-selects">${drop('forecast-rule', t('처음에 정한 예측 방법 · 조합 선택과 별도', 'Fixed forecast rule · separate from subset'), rules(t))}</div>
      <div class="rv-chart pk-curve">
       <div class="rv-inline"><b>${t('이후 4회 채혈의 평균', 'Four subsequent mean levels')}</b></div>
       ${plot('held-plot')}
       <div class="rv-legend">${legend(t('연구 평균', 'Study mean'), 'pk-white')}${legend(t('예측 평균', 'Mean forecast'))}<span id="xp-vp-rv-prior-legend">${legend(t('채혈 전', 'Before labs'), 'lilac')}</span></div>
      </div>
      <div class="rv-stats">${tag('fixed-error', 'MAE')}${tag('fixed-bias', t('평균 오차', 'Mean error'), 'blue')}${tag('fixed-root', 'RMSE', 'peach')}</div>
      <small>${t('점은 평균 농도입니다. 오차는 각 개인의 값으로 먼저 계산했습니다. 단위는 ng/mL입니다.', 'Points show mean concentrations. Errors use individual readings before averaging. Units are ng/mL.')}</small>
      <div class="rv-anchor">
       <b>${t('각 시각의 평균 절대오차', 'MAE at each held time')}</b>
       <div id="xp-vp-rv-by-time"></div>
       <small id="xp-vp-rv-rule-hint"></small>
       <small id="xp-vp-rv-unlink"></small>
      </div>
      <div class="rv-anchor">
       <b>${t('다음 검사에서 나올 값의 범위', 'Predicting the next measurement')}</b>
       ${drop(
         'interval-rule',
         t('80% 구간 사후 분석 · 별도 선택', 'Post hoc 80% bands · independent selection'),
         {
           prior: rules(t).prior,
           all_five: rules(t).all_five,
           omit_first: t('직전 제외', 'Omit predose'),
           pair: rules(t).pair,
           latest: rules(t).latest,
         },
       )}
       <div id="xp-vp-rv-interval-values"></div>
       <small>${t('왼쪽은 잠재 농도, 오른쪽은 측정 오차까지 반영한 다음 검사입니다. 같은 측정값 24개와 대조했습니다. 구간 점수는 평균 폭에 구간을 벗어난 거리의 평균 10배를 더합니다. 작을수록 좋습니다. 단위는 ng/mL입니다.', 'Left is latent plasma. Right adds measurement noise for the next draw. Both use the same 24 observations. Interval score equals mean width plus ten times mean distance outside the band. Lower is better. Units are ng/mL.')}</small>
      </div>
      <details><summary>${t('확인한 사실과 가정', 'Evidence and assumptions')}</summary>
       <p>${t('당뇨병이 없는 신장 질환 성인의 공개 그래프를 사용했습니다. 개인별 나이, 체중, 성별과 신장 기능은 알 수 없습니다. 42일간 24시간 간격으로 복용했다고 가정했습니다.', 'Six profiles in nondiabetic kidney disease. Individual age, weight, sex and renal function were unavailable. We assumed a 42-day schedule with 24-hour intervals.')}</p>
       <p>${t('가상 경로 65,536개 중 초기 측정과 잘 맞는 경로에 더 큰 가중치를 주고 이후 농도의 중앙값을 구했습니다. 비례 조정은 집단의 시각별 중앙값을 2시간 농도 한 번에 맞춰 같은 비율로 바꿉니다.', 'Early samples reweight 65,536 simulated trajectories before taking later pointwise medians. Scaling multiplies the prior median curve by one factor to match the two-hour sample.')}</p>
       <p>${t('소규모 후향 분석입니다. 복용 시각이나 채혈 시점에 대한 권고를 도출할 수 없습니다.', 'Small retrospective analysis. It cannot establish dosing or sampling recommendations.')}</p>
      </details>
      ${evidence(t, 'individual')}
     </div>
    </div>
   </div>`;
  }

  const bars = (rows, d, selected = '') => {
    const largest = max(1e-12, ...rows.map((v) => v[1]));
    return rows
      .map(
        ([name, value, key]) =>
          `<div class="pk-bar ${key === selected ? 'pk-on' : ''}"><span>${name}</span><b>${d(value)}</b><div><i style="width:${num((100 * value) / largest, 3)}%"></i></div></div>`,
      )
      .join('');
  };
  const points = (xs, ys, color, options = {}) => ({
    points: xs.map((x, i) => [x, ys[i]]),
    color,
    ...options,
  });
  const paired = (k) => k.endsWith('_paired');
  const metabolite = (k) => k.endsWith('_d3og');
  function alternate(key) {
    const v = mean.profiles[key].source;
    if (v !== key) return v;
    if (mean.pairs[key]) return key + '_paired';
    if (mean.profiles[key + '_d3og']) return key + '_d3og';
    return null;
  }
  function create({
    t,
    download,
    draw,
    node,
    write,
    html,
    show,
    set,
    range,
    mark,
    listen,
    bind,
    toggle,
    read,
    slide,
  }) {
    const names = labels(t),
      models = methods(t);
    let key = 'kim_single',
      k = 'virtual',
      mode = 'all',
      rule = 'all_five',
      mask = 31,
      index;
    let drag,
      plot,
      scored,
      early = false,
      lastIndex,
      largest;
    const card = (id, items) => html(id, items.map((row) => V.row(...row)).join(''));
    const ng = (x) => num(x, 2) + ' ng/mL';
    function choose(id) {
      key = id;
      if (!mean.profiles[key].models[k]) k = 'virtual';
      index = null;
      draw();
    }
    read('publication', choose);
    read('estimation', (v) => {
      k = v;
      index = null;
      draw();
    });
    let interval = 'all_five';
    read('interval-rule', (v) => {
      interval = v;
      draw();
    });
    read('forecast-rule', (v) => {
      rule = v;
      draw();
    });
    toggle('weighting', (v) => {
      mode = v;
      draw();
    });
    bind('curve-csv', () => download(P.curves(), 'hwm-mean-plasma.csv'));
    bind('mask-csv', () => download(P.combinations(), 'hwm-draw-subsets.csv'));
    bind('other-condition', () => choose(alternate(key)));
    toggle('window', (v) => {
      early = v === 'early';
      draw();
    });
    bind('worst', () => move(largest));
    slide('draw-index', (v) => move(v));
    function move(i) {
      const { points, t: hours, p, delta } = scored;
      index = i;
      const h = hours[i];
      const marker = clock(h);
      plot.update(h, marker, [
        [p[i], ink.plasma],
        [points[i], ink.dots],
      ]);
      range('draw-index', index, clock(h));
      write('actual-c', num(points[i], 2));
      write('model-c', num(p[i], 2));
      write('signed-c', signed(delta[i], 2));
      write(
        'draw-kind',
        i === 0 && mean.profiles[key].zero
          ? t('가정한 시작점', 'Assumed zero')
          : t('논문 그래프에서 읽은 값', 'Digitized study mean'),
      );
    }
    function nearest(e) {
      const h = plot.time(e.clientX),
        times = scored.t.slice(0, lastIndex + 1);
      move(times.reduce((i, x, j) => (abs(x - h) < abs(times[i] - h) ? j : i), 0));
    }
    listen('study-plot', 'pointerdown', (e) => {
      if (e.button !== 0 || !plot) return;
      drag = e.pointerId;
      node('study-plot').setPointerCapture(drag);
      nearest(e);
    });
    listen('study-plot', 'pointermove', (e) => {
      if (e.pointerId === drag) nearest(e);
    });
    listen('study-plot', 'lostpointercapture', () => {
      drag = null;
    });
    function contrast(v, obs) {
      const base = v.source;
      const companion = alternate(key);
      show('other-condition', !!companion);
      if (companion) write('other-condition', names[companion] + ' →');
      const n = mean.peaks[key];
      const pair = mean.pairs[base];
      const comparing = !!pair && (paired(key) || !n);
      show('contrast', comparing || !!n);
      write('pair-hint', companion ? t('같은 연구의 다른 조건', 'Same study, another condition') : '');
      if (comparing) {
        const [area, peak] = pair.union;
        const gm = mean.reported[base];
        write('contrast-name', t('병용 ÷ 단독 · 평균 곡선', 'Combination ÷ alone · mean curves'));
        const rows = [
          [t('24시간 면적 비', '24-hour area ratio'), num(area, 3)],
          [t('정점 농도 비', 'Peak ratio'), num(peak, 3)],
        ];
        if (gm) {
          const format = ([m, a, b]) => num(m, 3) + ' [' + num(a, 3) + ', ' + num(b, 3) + ']';
          rows.push(
            [t('논문 · 개인별 Cmax 기하평균비', 'Paper · Cmax geometric ratio'), format(gm.peak)],
            [gm.auc_tau ? 'AUCτ · 90% CI' : 'AUC∞ · 90% CI', format(gm.auc_tau ?? gm.auc_inf)],
          );
        }
        if (base === 'jang_fifth')
          rows.push([t('공통 시점만 · 면적 비', 'Common times · area ratio'), num(pair.common[0], 3)]);
        card('contrast-rows', rows);
        write(
          'contrast-note',
          t(
            '예측식은 병용에 따른 변화를 0으로 가정했습니다. 평균 곡선의 비와 논문의 개인별 기하평균비는 계산법이 다릅니다. 안전성과 동등성을 판정할 수 없습니다.',
            'Model assumption of zero interaction. Ratios of mean curves and trial geometric ratios summarize different quantities. No safety or equivalence conclusions.',
          ) +
            (base === 'jang_fifth'
              ? t(
                  ' 단독 곡선에서 30분 값이 빠져 있습니다.',
                  ' The monotherapy curve lacks the 30-minute draw.',
                )
              : ''),
        );
      } else if (n) {
        const virtual = P.evaluate(key, 'virtual');
        write('contrast-name', t('두 가지 정점 · ng/mL', 'Two definitions of peak · ng/mL'));
        card('contrast-rows', [
          [t('논문 · 개인 정점의 평균', 'Paper · mean individual peak'), num(n[0], 2)],
          [t('연구 평균 곡선의 정점', 'Peak of study mean'), num(obs.peak, 2)],
          [t('가상 집단 · 개인 정점의 평균', 'Virtual · mean individual peak'), num(n[1], 2)],
          [t('가상 평균 곡선의 정점', 'Peak of virtual mean'), num(virtual.model.peak, 2)],
        ]);
        write(
          'contrast-note',
          t(
            '개인별 정점은 같은 시각에 오지 않을 수 있습니다. 시각별로 먼저 평균하면 정점이 낮아집니다.',
            'People can peak at different times. Averaging by time can lower the peak.',
          ),
        );
      }
    }

    function studiesView() {
      const v = mean.profiles[key],
        info = mean.schedules[v.source];
      set('publication', key);
      for (const option of node('estimation').options) option.disabled = !v.models[option.value];
      set('estimation', k);
      mark('weighting', mode);
      mark('window', early ? 'early' : 'full');
      write(
        'scores-title',
        mode === 'all' ? t('건강한 성인 4개 기준군', 'Four healthy reference arms') : names[key],
      );
      const primary = mean.primary.includes(key);
      const molecule = metabolite(key) ? 'D3OG' : t('원약', 'Parent');
      const condition = primary ? t('기준군', 'Primary') : t('추가 대조', 'Descriptive');
      write('publication-key', condition + ' · ' + molecule + ' · n = ' + v.n);
      html('pub-source', ref(info.citation, names[v.source]));
      const s = (scored = P.evaluate(key, k));
      const { obs, model, t: times, points: levels, p, ranges } = s;
      const base = mean.profiles[v.source];
      const showPair = paired(key);
      const lines = [points(times, levels, ink.dots), points(times, p, ink.plasma, { fill: true })];
      if (showPair) lines.unshift(points(base.t, base.points, ink.reference, { dashed: true }));
      const offset = v.zero ? 1 : 0;
      lines.push(points(times.slice(offset), levels.slice(offset), ink.dots, { dots: true }));
      show('companion', showPair);
      html('companion', legend(t('단독 실측', 'Alone'), 'lilac'));
      const end = early ? 2 : times.at(-1);
      lastIndex = times.findLastIndex((x) => x <= end);
      const errors = s.delta.slice(0, lastIndex + 1).map(abs);
      largest = errors.indexOf(max(...errors));
      plot = chart(node('study-plot'), {
        id: 'mean-study',
        lines,
        end,
        ticks: early ? [0, 0.5, 1, 1.5, 2] : end === 24 ? [0, 6, 12, 18, 24] : [0, 3, 6, 9, end],
        title: names[key] + ' · ' + models[k],
      });
      node('draw-index').max = lastIndex;
      move(index == null || index > lastIndex ? largest : index);
      write('relative', pct(s.normalized));
      write('grid-mae', ng(s.mae));
      let note =
        t('모형 입력 ', 'Model inputs ') +
        num(info.age, 2) +
        t('세', 'y') +
        ' · ' +
        num(info.kg, 2) +
        ' kg · ' +
        t('여성 ', 'female ') +
        pct(info.female_fraction) +
        ' · ' +
        t('연구 투여 ', 'Study inputs ') +
        info.history_h.length +
        t('회. ', '. ');
      if (early)
        note += t(
          '그래프만 확대했습니다. 오차는 전체 구간을 씁니다. ',
          'Zoom changes the chart only. Scores use the full interval. ',
        );
      if (v.zero) note += t('첫 투여 전 0을 추가했습니다. ', 'A zero before the first dose was inserted. ');
      if (key.startsWith('yang_tenth'))
        note += t(
          '10일차까지 7회로 중간에 휴약일이 있습니다.',
          'Seven doses with an interruption through day ten.',
        );
      if (key === 'sha_fourth')
        note += t(
          '24.333시간 값은 사전 기준을 벗어나 12.333시간까지만 평가했습니다.',
          'The 24.333 h reading failed the time rule. Scoring ends at 12.333 h.',
        );
      if (key === 'cho')
        note += t(
          '분석 전 노출량 요약을 본 추가 사례입니다.',
          'Exploratory case with prior exposure to an AUC summary.',
        );
      if (showPair)
        note += t(
          '단독 모형을 그대로 병용군에 적용했습니다.',
          'Same model as monotherapy applied to co-treatment.',
        );
      write('publication-note', note);
      html(
        'regions',
        bars(
          s.windows.map((a, i) => [ranges[i] + '–' + ranges[i + 1] + ' h', a / obs.auc, i]),
          pct,
          null,
        ),
      );
      card('study-details', [
        [t('관측 → 예측 · 정점', 'Peak · observed → model'), num(obs.peak, 1) + ' → ' + ng(model.peak)],
        [t('정점 시각', 'Time of peak'), clock(obs.peak_h) + ' → ' + clock(model.peak_h)],
        [
          t('관측 → 예측 · AUC', 'AUC · observed → model'),
          num(obs.auc, 1) + ' → ' + num(model.auc, 1) + ' ng·h/mL',
        ],
        [t('노출량 상대오차', 'Signed AUC error'), signed(100 * s.relative, 2) + '%'],
      ]);
      const scores = P.modes
        .filter((m) => mode === 'all' || v.models[m])
        .map((m) => [models[m], mode === 'all' ? P.main(m).average : P.evaluate(key, m).normalized, m]);
      html('main-scores', bars(scores, pct, k));
      write(
        'interpret',
        mode === 'all'
          ? t(
              '첫날 또는 5일차 원약 곡선 4개의 오차에 같은 가중치를 줍니다. 가상 집단 평균의 오차를 개인 정확도로 해석할 수 없습니다.',
              'Equal weight to four day-1 or day-5 parent curves. Group-level fit cannot establish individual accuracy.',
            )
          : metabolite(key)
            ? t('D3OG를 계산하는 두 모형만 표시합니다.', 'Only two models produce D3OG.')
            : t(
                '선택한 연구의 시점과 구간으로 다시 비교합니다.',
                'Recomputed using the selected arm and its time grid.',
              ),
      );
      contrast(v, obs);
    }

    toggle('presets', (v) => {
      mask = +v;
      draw();
    });
    for (let i = 0; i < 5; i++)
      bind('use-' + i, () => {
        mask ^= 1 << i;
        draw();
      });
    function samplingView() {
      const d = P.select(mask);
      const active = (i) => !!(mask & (1 << i));
      mark('presets', String(mask));
      for (let i = 0; i < 5; i++) node('use-' + i).setAttribute('aria-pressed', String(active(i)));
      write('held-mae', num(d.mae, 2));
      write('held-bias', signed(d.bias, 2));
      const top = max(...d.predictions.map(abs), 1e-6);
      html(
        'single-test',
        d.predictions
          .map((x, i) => {
            const sample = i ? P.drawNames[i] + t('분', ' min') : t('직전', 'Predose');
            const name = active(i)
              ? t(sample + ' 제외', 'Drop ' + sample)
              : t(sample + ' 추가', 'Add ' + sample);
            return `<div class="rv-term"><span>${name}</span><i><span class="${x > 0 ? 'pos' : 'neg'}" style="width:${num((50 * abs(x)) / top, 3)}%"></span></i><b>${signed(x, 2)}</b></div>`;
          })
          .join(''),
      );
      write(
        'before-gap',
        t(
          '나머지 시점을 고정하고 직전 값을 포함하면 MAE가 ',
          'With other draws fixed, including predose changes MAE by ',
        ) +
          signed(d.change, 2) +
          t(' ng/mL 달라집니다.', ' ng/mL.'),
      );
      const n = personal.synthetic_n,
        sim = personal.matched;
      card('shift-test', [
        [t('실측 6명', 'Six real profiles'), signed(P.select(31).change, 2) + ' ng/mL'],
        [t('가상 ' + n + '명', n + ' simulated'), signed(sim.predose_minus_omit, 2) + ' ng/mL'],
      ]);
      const g = personal.gap;
      write(
        'ratio-gap',
        t(
          '직전 농도를 2시간 농도로 나눈 비의 중앙값은 실측 ' +
            pct(g.observed_median) +
            ', 모형 ' +
            pct(g.latent_prior[1]) +
            '입니다. 복용 간격과 측정 조건이 달랐는지는 알 수 없습니다.',
          'Median predose to 2 h ratio was ' +
            pct(g.observed_median) +
            ' in these data and ' +
            pct(g.latent_prior[1]) +
            ' in the latent prior. Actual intake intervals and assay conditions are uncertain.',
        ),
      );
      set('interval-rule', interval);
      const { latent, measurement } = personal.intervals[interval];
      const both = (i, fmt) => fmt(latent[i]) + ' → ' + fmt(measurement[i]);
      card('interval-values', [
        [t('구간 안의 검사', 'Inside band'), both(0, (x) => x + '/24')],
        [t('평균 폭', 'Mean width'), both(1, (x) => num(x, 2))],
        [t('구간 점수', 'Interval score'), both(2, (x) => num(x, 2))],
        [t('중앙값의 MAE', 'Median MAE'), both(3, (x) => num(x, 2))],
        [t('평균 오차', 'Mean error'), both(4, (x) => signed(x, 2))],
      ]);
      set('forecast-rule', rule);
      const { summaries, times, observed } = personal;
      const r = summaries[rule];
      const lines = [
        points(times, observed, ink.dots),
        points(times, r.mean, ink.plasma, { fill: true }),
        points(times, observed, ink.dots, { dots: true }),
        points(times, r.mean, ink.plasma, { dots: true }),
      ];
      if (rule !== 'prior')
        lines.unshift(points(times, summaries.prior.mean, ink.reference, { dashed: true }));
      show('prior-legend', rule !== 'prior');
      chart(node('held-plot'), {
        id: 'held-study',
        lines,
        start: 2.5,
        end: 4,
        ticks: times,
        title: rules(t)[rule],
      });
      write('fixed-error', num(r.mae, 2));
      write('fixed-bias', signed(r.bias, 2));
      write('fixed-root', num(r.rmse, 2));
      html(
        'by-time',
        bars(
          r.mae_by_time.map((v, i) => [clock(times[i]), v, i]),
          ng,
          null,
        ),
      );
      write(
        'rule-hint',
        r.inside !== undefined
          ? t(
              '모형의 잠재 농도 10–90백분위에 든 측정값은 ',
              'Observed draws inside the latent 10th–90th percentiles ',
            ) +
              r.inside +
              '/24 · ' +
              t('평균 폭 ', 'mean width ') +
              ng(r.mean_width) +
              t('. 측정 오차를 포함한 예측구간이 아닙니다.', '. This range excludes assay noise.')
          : rule === 'scale'
            ? t(
                '집단 중앙값 곡선 전체를 개인의 2시간 값과 맞도록 늘리거나 줄입니다.',
                'Rescale all prior medians by the same factor to match one person’s 2 h level.',
              )
            : t(
                '개인의 2시간 값을 4시간까지 유지합니다.',
                'Use the 2 h reading unchanged through hour four.',
              ),
      );
      const u = personal.link[rule];
      show('unlink', !!u);
      if (u)
        write(
          'unlink',
          t(
            '예측을 여섯 사람에게 다시 배정하는 720가지 경우의 평균 MAE는 ',
            'Across all 720 assignments of forecasts to the six people, mean MAE was ',
          ) +
            ng(u.mean) +
            t(
              '였습니다. 실제 연결만큼 낮거나 더 낮은 경우는 ' + u.no_higher + '개입니다.',
              '. ' + u.no_higher + ' were at least as accurate as the actual pairing.',
            ),
        );
    }
    return { studiesView, samplingView };
  }
  S.TrialPKCheckUI = Object.freeze({ create, nav, studies, sampling });
})(globalThis.HWMStudio);
