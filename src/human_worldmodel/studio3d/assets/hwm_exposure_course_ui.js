/* Conditional historical study viewer. Observations stay outside the
 * person's day. No treatment or dose can be entered here. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    G = S.ExposureGraph,
    D = S.ExposureCourseData,
    X = S.ExposureCourse,
    U = S.ExposureValidationUI;
  const { number: f, compact: num } = G;
  const id = (k) => 'co-' + k,
    button = (k, label, attrs = '') => V.btn(id(k), label, attrs),
    pick = (k, label) => V.select(id(k), label, {}),
    toggle = (k, items) => V.group(id(k), items);
  const fmt = (u) => (u == null ? '—' : num(u));
  const signed = (v, n = 1) => (v == null ? '—' : (v < 0 ? '−' : '+') + f(Math.abs(v), n));
  const colors = ['#69edda', '#95baff', '#aa9aff', '#dc9fe8', '#ffbe8b'];
  function markup(t) {
    const label = (k, name) => `<label>${name}${pick(k, name)}</label>`;
    const cell = (k) => `<div><small id="xp-co-${k}-title"></small><strong id="xp-co-${k}"></strong></div>`;
    return `<div id="xp-course" hidden>
 <div id="xp-co-bar" class="xp-row">
  <div class="xp-tools">${button('back', t('‹ 혈중 이동', '‹ Circulation'))}${toggle('kind', { daily: t('5일째 복용', 'Day five'), paired: t('단회 병용', 'Single dose'), review: t('검증실', 'Validation') })}</div>
  ${pick('case', t('연구 선택', 'Select study'))}
  <div class="xp-tools"><span id="xp-co-papers">${V.link('COURSE', t('논문', 'Papers'))}</span><span id="xp-co-evidence" hidden>${V.link('VALIDATION', t('근거', 'Sources'))}</span>${button('export', 'CSV', 'aria-label="' + t('계산 결과 CSV 저장', 'Export measurements and model as CSV') + '"')}</div>
 </div>
 ${U.nav(t)}
 <div id="xp-co-top" class="xp-row"><div><h3 id="xp-co-title"></h3><small id="xp-co-meta"></small></div>${button('jump', t('그래프 ↓', 'Graph ↓'))}</div>
 <div id="xp-co-main">
 <section class="xp-card" id="xp-co-body">
   <div class="xp-row xp-header">${toggle('layer', { body: t('전신', 'Body'), trunk: t('몸통', 'Torso'), abdomen: t('복부', 'Abdomen'), blood: t('혈액', 'Blood') })}
     <div class="xp-tools">${button('out', '−', 'aria-label="' + t('축소', 'Zoom out') + '"')}${button('in', '+', 'aria-label="' + t('확대', 'Zoom in') + '"')}${button('home', S.WorldView.icon('undo', 15), 'aria-label="' + t('시점 복원', 'Reset camera') + '"')}</div>
   </div>
   <div id="xp-co-mount"></div>
   <div class="xp-inset">
     <div id="xp-co-model" class="xp-row">${pick('part', t('3D에 표시할 복용분 또는 시험군', 'Show dose or study arm in 3D'))}<span id="xp-co-scale" class="xp-range">0 <i></i> ≥200 ng/mL</span></div>
     <div class="xp-co-numbers" id="xp-co-sites">${cell('level')}${cell('free')}${cell('urine')}</div>
     <small id="xp-co-guide"></small>
   </div>
 </section>
 <div id="xp-co-right">
 <section class="xp-card xp-inset" id="xp-co-panel">
  <div class="xp-row"><h3 id="xp-co-curve"></h3>${pick('metric', t('그래프 지표', 'Chart measure'))}${button('up', t('3D ↑', '3D ↑'))}</div>
  <div id="xp-co-choice">${label('method', t('선택 모형', 'Selected model'))}<div><small>${t('비교 모형', 'Compared with')}</small><span id="xp-co-other"></span>${pick('bench', t('비교 모형', 'Comparison model'))}</div></div>
  ${U.controls(t)}
  <div id="xp-co-graphbox">
    ${V.graph(id('plot'), t('시간별 농도와 관측값. 좌우 방향키나 드래그로 시간 이동', 'Concentrations and observed means. Use arrow keys or drag to change time'))}
    <div id="xp-co-legend"></div>
  </div>
  <div id="xp-co-player">${button('play', t('재생', 'Play'), 'class="xp-fill"')}
   <input id="xp-co-time" type="range" min="0" max="1440" step="0.1" aria-label="${t('경과 시간(분)', 'Elapsed minutes')}"><strong id="xp-co-clock"></strong>
  </div>
  <div class="xp-row" id="xp-co-steps">${button('prev', t('‹ 이전 채혈', '‹ Previous draw'))}${button('origin', '2 h')}${button('day', '24 h', 'hidden')}${button('worst', t('최대 오차', 'Largest miss'))}${button('next', t('다음 채혈 ›', 'Next draw ›'))}</div>
  <div class="xp-co-numbers" id="xp-co-chartvalues">${cell('pred')}${cell('obs')}${cell('error')}</div>
  <div id="xp-co-age" hidden><div id="xp-co-split"></div><div class="xp-row"><span id="xp-co-now"></span><span id="xp-co-prior"></span></div></div>
  <div id="xp-co-pair"></div><small id="xp-co-info"></small>
 </section>
 <section class="xp-card xp-inset">
  <div class="xp-row"><h3 id="xp-co-slabel"></h3><small id="xp-co-metricunit"></small></div>
  <div id="xp-co-score"></div>
  <div id="xp-co-errors"></div>
  <small id="xp-co-errkey"></small>
  <p id="xp-co-explain"></p>
  <details id="xp-co-sensitivity"><summary>${t('그림을 다르게 읽으면', 'Change the figure readings')}</summary>
    <div class="xp-content">
      <p id="xp-co-shiftnote"></p>
      <div id="xp-co-adjust">${[t('직전', 'Pre-dose'), '1 h', '2 h', t('이후', 'Later')].map((l, i) => label('s' + i, l)).join('')}</div>
      <div class="xp-row">${button('meal', t('식후 가정', 'Assume fed'))}${button('clear', t('원 판독으로 복원', 'Restore readings'))}</div>
      <small id="xp-co-reads"></small>
    </div>
  </details>
  <details id="xp-co-audit"><summary>${t('전체 채혈값과 오차', 'All draws and errors')}</summary><small id="xp-co-measure"></small><div id="xp-co-data"></div><div id="xp-co-scoreExtra" hidden></div></details>
 </section>
 </div></div>
 <div id="xp-co-bottom">
  <section class="xp-card xp-inset"><div class="xp-row"><h3>${t('약물의 행방', 'Mass and excretion')}</h3><b id="xp-co-total"></b></div>
   <div id="xp-co-strip"></div><div id="xp-co-storage"></div><small id="xp-co-massnote"></small>
   <details><summary>${t('부위별 혈장과 이동 속도', 'Regional plasma and transfer rates')}</summary><div id="xp-co-rates"></div></details>
  </section>
  <section class="xp-card xp-inset"><div class="xp-row"><h3>${t('원 논문과 대조', 'Check against the paper')}</h3><small id="xp-co-link"></small></div>
   <div id="xp-co-check"></div><p id="xp-co-interpret"></p><small id="xp-co-caution"></small>
   <div id="xp-co-report" hidden>${S.WorldView.research(t, 'plasmaRecovery')}</div>
   <details><summary>${t('모형 가정과 검증 범위', 'Assumptions and scope')}</summary><div id="xp-co-assume"></div></details>
  </section>
 </div>
 </div>`;
  }

  function create(api, scene, initial) {
    const { t, q, on, group, press, click, signal, download, go, text } = api;
    const node = (k) => q(id(k)),
      bind = (k, fn) => click(id(k), fn),
      write = (k, v) => text(id(k), v);
    const set = (k, v) => {
      const el = node(k);
      if (el._courseHtml !== v) {
        el.innerHTML = v;
        el._courseHtml = v;
      }
    };
    const names = V.organs(t),
      arms = {
        daily: {
          daily: t('로베글리타존', 'Lobeglitazone'),
          triple: t('로베글리타존 + 메트포르민', 'Lobeglitazone + metformin'),
          evo: t('에보글립틴', 'Evogliptin'),
        },
        paired: {
          sheng: t('치글리타자르', 'Chiglitazar'),
          rif: t('리팜피신', 'Rifampicin'),
          prob: t('프로베네시드', 'Probenecid'),
          gem: t('겜피브로질', 'Gemfibrozil'),
          vera: t('베라파밀', 'Verapamil'),
        },
      };
    const labels = {
      published: t('공개 모형', 'Published model'),
      trough: t('복용 직전 + 1·2 h', 'Pre-dose + 1, 2 h'),
      two: t('1·2 h만', '1, 2 h only'),
      tight: t('직전 값 강조', 'Stronger trough weight'),
      reference: t('기준 약동학', 'Reference kinetics'),
      distribution: t('속도 + 조직 분포', 'Timing + distribution'),
      entry: t('진입 비율', 'Entry fraction'),
      timing: t('흡수 속도', 'Arrival speed'),
      timing_entry: t('속도 + 진입 비율', 'Timing + entry'),
    };
    const selected = t('선택', 'Selected'),
      alt = t('비교', 'Comparator'),
      observed = t('관측', 'Observed'),
      plasma = t('정맥 혈장', 'Venous plasma'),
      alone = t('단독', 'Alone'),
      withDrug = t('병용', 'Combined'),
      factor = t('배수 오차', 'Error factor'),
      later = t('2시간 이후', 'After 2 h');
    const stores = [
      t('소화관·미흡수', 'Oral and intestinal'),
      t('혈장 속 원약', 'Parent in plasma'),
      t('폐 조직', 'Lung tissue'),
      t('그 외 빠른 조직', 'Faster pool'),
      t('느린 조직', 'Slower pool'),
      t('체내 대사체', 'Conjugate in body'),
      t('소변 원약', 'Parent in urine'),
      t('소변 대사체', 'Conjugate in urine'),
      t('대변', 'Feces'),
    ];
    const palette = ['#8cbbd6', ...colors, '#f2a45f', '#d98281', '#a27887'];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const stage = q('stage'),
      holder = stage.parentElement,
      after = stage.nextElementSibling;
    let active = false,
      visible = true,
      playing = false,
      frame = 0,
      stamp,
      elapsed = 0,
      sim,
      hour = 1,
      layer = 'trunk',
      focus = 'liver',
      part = 'all',
      metric = 'plasma',
      clock = [];
    const chart = G.graph(node('plot'), signal, (i) => seek(clock[i]));
    function options(k, obj, value) {
      set(
        k,
        Object.entries(obj)
          .map(([v, label]) => `<option value="${v}">${label}</option>`)
          .join(''),
      );
      node(k).value = value;
    }
    const numAt = (k, label, val) => {
      write(k + '-title', label);
      write(k, val);
    };
    const timeLabel = (v) => Number(v.toFixed(2)) + ' h';
    const cell = (k, v) => V.row(k, v);
    const activeName = () => arms[sim.daily ? 'daily' : 'paired'][sim.key];
    const review = U.create(api, {
      node,
      bind,
      set,
      write,
      numAt,
      options,
      chart,
      get: () => sim,
      change,
      refresh,
      inspectMiss,
    });
    const firstHour = () => (metric === 'late' ? 24 : 0);
    function graph() {
      if (sim.review) {
        clock = review.graph(sim, metric, hour);
        return;
      }
      const { daily, hours, end, points } = sim,
        ratio = metric === 'ratio',
        isPlain = metric === 'alone',
        age = metric === 'previous';
      const hh = [];
      for (let m = 0; m < end * 60; m += m < 180 ? 1 : m < 720 ? 3 : 10) hh.push(m / 60);
      clock = [...new Set([...hh, ...hours])].sort((a, b) => a - b);
      const x = clock.map((h) => sim.curve(h));
      const lines = [],
        line = (k, c, label, dash = false) => lines.push({ c, label, dash, y: x.map((row) => row[k]) });
      if (age) {
        line('previous', 3, t('이전 네 번', 'Earlier four'));
      } else if (isPlain) line('base', 0, alone);
      else {
        line(ratio ? 'target' : 'plasma', 0, selected);
        line(ratio ? 'control' : 'alt', 2, alt, true);
      }
      const marks = age
        ? []
        : points.map((o) => ({
            t: o.h,
            y: ratio ? o.obs : isPlain ? o.alone : o.measured,
            color: o.used && !isPlain ? 2 : 1,
            known: o.used && !isPlain,
          }));
      const axis = daily
        ? { ticks: [0, 1, 2, 4, 6, 8, 12, 18, 24], small: [0, 1, 2, 4, 8, 12, 24] }
        : {
            ticks: [0, 1, 2, 4, 8, 12, 24, 36, ...(end === 72 ? [48] : []), end],
            small: [0, 1, 2, 4, 12, 24, end],
          };
      chart.set(
        {
          hours: clock,
          lines,
          marks,
          origin: 2,
          early: true,
          snap: true,
          axis: { ...axis, unit: 'h', suffix: 'h' },
          ref: ratio ? 1 : null,
          ratios: ratio,
          residuals: true,
          previous: daily && !age ? x.map((v) => v.previous) : null,
        },
        G.closest(clock, hour),
      );
      set(
        'legend',
        V.legend([
          ...lines.map((l) => [l.c, l.label]),
          ...(age ? [] : [[1, observed]]),
          ...(daily && !age ? [[3, t('이전 복용분', 'Earlier doses')]] : []),
        ]) + `<small>${ratio ? '×' : 'ng/mL'} · ln(1+h)</small>`,
      );
      write(
        'curve',
        ratio ? t('병용 / 단독', 'Combined / alone') : age ? t('남은 이전 복용분', 'Carryover') : plasma,
      );
      write(
        'info',
        age
          ? t(
              '이전 4회에서 남은 농도는 모형으로 분리한 추정치입니다.',
              'The previous four contributions are model estimates.',
            )
          : t(
              '◆ 보정에 쓴 값  ○ 관측 평균  ·  음영은 2시간까지입니다. 채혈 사이에는 관측값이 없습니다.',
              '◆ Used for fit  ○ Observed mean. Shading ends at 2 h. No observations between draws.',
            ),
      );
    }

    function updateScores() {
      const { key, daily, scores, points, worst, row, method, shift, fed } = sim;
      const applied = fed || shift.some(Boolean),
        fragile = key === 'evo';
      const fmtError = (v) => signed(v, daily ? 1 : 3);
      const learned = method === 'trough' || method === 'distribution';
      write(
        'slabel',
        daily
          ? t('혈장 농도 예측 오차', 'Plasma forecast error')
          : t('농도비 예측 오차', 'Ratio forecast error'),
      );
      write('metricunit', daily ? 'MAE · ng/mL' : factor + ' · ×');
      set(
        'score',
        scores
          .map(({ current, other }, j) => {
            const a = daily ? current.mae : current.factor,
              b = daily ? other.mae : other.factor;
            const value = (k) => f(k, daily ? 2 : 3) + (daily ? '' : '×');
            const l = daily
              ? later
              : j
                ? t('12시간 이후', 'After 12 h')
                : t('2시간 초과~12시간', 'After 2 to 12 h');
            return `<div><span>${l} · ${current.n}${t('점', ' draws')}</span><b>${alt} ${value(b)}</b><strong class="${a > b ? 'co-loss' : a < b ? 'co-win' : ''}">${selected} ${value(a)}</strong></div>`;
          })
          .join(''),
      );
      const limit = Math.max(...points.filter((o) => o.h > 2).map((o) => Math.abs(o.error)), 0.000001);
      set(
        'errors',
        points
          .filter((o) => o.h > 2)
          .map((o) => {
            const perc = (Math.abs(o.error) / limit) * 48;
            return `<button type="button" data-co-hour="${o.h}" aria-label="${timeLabel(o.h)} · ${fmtError(o.error)}"><small>${fmtError(o.error)}</small><i><b style="height:${perc}%;${o.error < 0 ? 'top:50%;background:#93bfff' : 'bottom:50%;background:#ffb67b'}"></b></i><span>${o.h}</span></button>`;
          })
          .join(''),
      );
      write(
        'errkey',
        t(
          '시간(h) · 계산 − 관측 · 위는 과대, 아래는 과소',
          'Hour · model − observed · above is high, below is low',
        ) +
          ' · ' +
          (daily ? 'ng/mL' : '×'),
      );
      const note = applied
        ? t('판독 또는 식사 가정을 변경한 결과입니다.', 'Changed reading or meal assumption.')
        : daily
          ? fragile
            ? t(
                '에보글립틴 시험은 직전 값을 추가하면 초기 하강 구간을 더 높게 예측했습니다.',
                'In this study, the pre-dose measurement worsened the overestimate on the falling side of the peak.',
              )
            : t(
                '이 시험에서 직전 값을 더하면 평균 오차는 줄지만 24시간 값은 여전히 낮습니다.',
                'Here, the trough reduced average error. The 24 h prediction remained low.',
              )
          : key === 'sheng'
            ? t(
                '72시간 농도가 정량 하한 1 ng/mL에 가깝습니다. 두 군을 모두 낮게 예측했고, 후기 농도비의 방향도 달랐습니다.',
                'At 72 h both observed means approach the 1 ng/mL assay limit. The model underestimates both and misses the direction of the ratio.',
              )
            : key === 'rif'
              ? t(
                  '초기 최고 농도비가 보고값에 가까워져도 36시간에는 두 군의 농도를 모두 크게 과대평가합니다.',
                  'A better peak ratio still leaves both concentrations substantially too high at 36 h.',
                )
              : t(
                  '두 군의 오차가 상쇄되면 비율만 잘 맞을 수 있습니다. 병용과 단독을 각각 확인하세요.',
                  'Arm errors can cancel in the ratio. Inspect each plasma curve separately.',
                );
      write(
        'explain',
        t('최대 절대오차 ', 'Largest absolute miss ') +
          timeLabel(worst.h) +
          ' · ' +
          fmtError(worst.error) +
          (daily ? ' ng/mL. ' : '×. ') +
          (learned || applied
            ? note
            : t(
                '비교 모형을 바꾸면 오차와 최대 오차 시점도 바뀝니다.',
                'The selected model determines these residuals and the largest miss.',
              )),
      );
      write('worst', t('최대 오차 ', 'Largest miss ') + timeLabel(worst.h));
      node('sensitivity').hidden = !daily;
      if (daily) {
        write(
          'shiftnote',
          t(
            '원 그림의 판독 폭을 적용합니다. 보정 입력을 바꾸면 모델도 달라집니다. 이후 값은 채점에만 씁니다.',
            'Each step is one reading margin. Input changes update the fit. Later readings affect scoring only.',
          ),
        );
        const step = f(row.margin, 2);
        shift.forEach((v, j) => {
          options('s' + j, { '-1': '+' + step, 0: t('원 그림', 'Original'), 1: '−' + step }, String(v));
          node('s' + j).disabled = fed;
        });
        node('meal').hidden = key !== 'triple';
        node('meal').setAttribute('aria-pressed', String(fed));
        write('meal', fed ? t('공복 가정으로', 'Use fasted') : t('식후 가정', 'Assume fed'));
        write(
          'reads',
          'ng/mL · ' +
            t('원 판독 주변 81가지 중 두 지표가 모두 개선된 경우 ', 'The trough improved both measures in ') +
            row.readings +
            t('가지입니다.', ' of 81 readings.'),
        );
      }
      const context = t('시점', 'Time');
      write(
        'measure',
        daily
          ? t('전체 5회 · ng/mL', 'All five doses · ng/mL')
          : t('병용 / 단독 · 배', 'Combined / alone · ×'),
      );
      set(
        'data',
        V.table(
          [context, observed, selected, t('비교', 'Other'), t('차이', 'Error')],
          points.map((o) => [
            timeLabel(o.h) + (o.used ? ' ◆' : ''),
            fmt(o.obs),
            fmt(o.target),
            fmt(o.control),
            fmtError(o.error),
          ]),
        ),
      );
      const namesOf = { peak: t('최고 농도', 'Peak'), auc: t('총 노출량', 'Area') };
      const bands = sim.row.ratio;
      write('link', 'PMID ' + row.pmid);
      const condition = applied
        ? t('다른 가정으로 보는 중 · 아래 값은 원 비교', 'Changed setup · original results below')
        : t('원 판독 · 회고 분석', 'Original readings · retrospective');
      let html = `<small>${condition}</small>`;
      if (daily) {
        html += cell(t('논문 AUC · ng·h/mL', 'Reported AUC · ng·h/mL'), f(row.report.auc, 1));
        html += cell(
          t('논문 내 개인별 최고 농도의 평균', 'Mean of reported individual peaks'),
          f(row.report.peak, 1) + ' ng/mL',
        );
      }
      html += V.table(
        [t('병용 / 대조', 'Ratio'), t('논문', 'Reported'), t('모형', 'Model')],
        ['peak', 'auc'].map((k) => [
          namesOf[k],
          bands[k] ? f(bands[k][0], 3) : '—',
          f(row.conditional[method][k], 3),
        ]),
      );
      set('check', html);
      write(
        'interpret',
        daily
          ? t(
              '논문은 개인별 지표의 조정 비율입니다. 모형은 대조군과 병용군의 초기값을 각각 반영했습니다. 24시간 면적과 최고 농도를 따로 봅니다.',
              'Published ratios summarize individual endpoints. Each modeled arm uses its own early values. Compare 24 h area and peak separately.',
            )
          : t(
              '논문은 개인별 지표의 조정 비율입니다. 모형은 240시간 면적과 평균 곡선의 최고점을 사용합니다. 최고점은 보정 구간과 겹칩니다.',
              'Published ratios summarize individual endpoints. Model ratios use 240 h AUC and the peaks of mean curves. Peaks overlap the fitted window.',
            ) +
              (key === 'vera'
                ? t(
                    ' 원자료 단위가 불명확한 최고값은 생략했습니다.',
                    ' The reported peak has an unresolved unit.',
                  )
                : ''),
      );
      write(
        'caution',
        daily
          ? t(
              '판독 조건을 바꿔 보니 두 오차가 함께 줄어든 경우는 세 연구 합산 67%, 첫 연구 제외 25%였습니다. 확률로 해석할 수 없습니다.',
              'The trough improved both measures in 67% of reading combinations and 25% without the first study. These are sensitivity counts.',
            )
          : t(
              '2026년 치글리타자르 시험은 81가지 판독 조건 모두에서 두 기간 동시 개선에 실패했습니다.',
              'No reading setting out of 81 passed both windows in the 2026 chiglitazar test.',
            ),
      );
      const a = sim.fit.p;
      set(
        'assume',
        [
          cell(t('입력 속도', 'Arrival speed'), f(a.speed, 3) + '×'),
          cell(t('장 진입 분율', 'Gut entry'), f(a.entry * 100, 2) + '%'),
          cell(t('빠른 조직 유입', 'Faster pool influx'), f(a.partition, 3) + '×'),
          cell(t('느린 조직 저장', 'Slower pool storage'), f(a.storage, 3) + '×'),
          `<p>${daily ? t('첫 시험은 범례 탐색 중 로그 보조 그림의 일부가 보였습니다. 이후 좌표는 예측 고정 후 판독했습니다. 동일한 약동학이 5일간 매일 반복된다는 가정입니다.', 'Part of the first study’s log inset was seen during legend inspection. Later coordinates were read after locking predictions. The model assumes five identical days.') : t('이전 네 비교는 이미 본 자료입니다. 2026년 병용군의 후기 좌표는 예측 고정 후 판독했습니다.', 'The four earlier comparisons were already known. Later coordinates from the 2026 combined arm were read after freezing forecasts.')}</p>`,
          `<small>${t('예측 기록', 'Forecast lock')} · ${D.locks[daily ? 'daily' : 'paired'].slice(0, 8)} · Zenodo 18480677 · CC BY-SA 4.0</small>`,
        ].join(''),
      );
    }

    function show() {
      if (!active || !sim) return;
      const { daily, points, curve, view, fit } = sim;
      const sample = points.find((o) => Math.abs(o.h - hour) < 1e-6);
      const c = curve(hour),
        v = view(hour, part),
        r = v.state;
      const site = layer === 'blood' ? 'vein' : focus,
        level = r.sites[site];
      const ratio = metric === 'ratio',
        age = metric === 'previous',
        base = metric === 'alone';
      const obs = age ? null : ratio ? sample?.obs : base ? sample?.alone : sample?.measured;
      const result = ratio ? c.target : age ? c.previous : base ? c.base : c.plasma;
      const unit = ratio ? '×' : 'ng/mL';
      node('time').value = hour * 60;
      const minutes = Math.round(hour * 60);
      write('clock', Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0') + ' m');
      node('time').setAttribute('aria-valuetext', timeLabel(hour));
      node('prev').disabled = hour <= Math.max(firstHour(), sim.hours[0]) + 1e-6;
      node('next').disabled = hour >= sim.end - 1e-6;
      chart.cursor(G.closest(clock, hour));
      if (sim.review) review.show(sim, metric, hour, c);
      else {
        numAt('pred', t('계산', 'Model') + ' · ' + unit, fmt(result));
        numAt('obs', age ? t('5회 합계', 'All doses') : observed, age ? fmt(c.plasma) : fmt(obs));
        numAt(
          'error',
          age ? t('이전 분율', 'Earlier share') : t('계산 − 관측', 'Error'),
          age
            ? f((c.previous / c.plasma) * 100, 1) + '%'
            : obs == null
              ? '—'
              : signed(result - obs, ratio ? 3 : 1),
        );
      }
      numAt('level', names[site] + ' · ng/mL', num(level));
      numAt('free', t('비결합', 'Free') + ' · ng/mL', num(level * fit.arm.unbound));
      numAt('urine', t('소변 원약', 'Urinary parent') + ' · mg', num(v.interval));
      for (const el of node('errors').children)
        el.setAttribute('aria-pressed', String(Math.abs(+el.dataset.coHour - hour) < 1e-6));
      if (daily) {
        const fraction = c.previous / c.plasma;
        set(
          'split',
          c.doses
            .map(
              (z, j) =>
                `<i style="width:${(100 * z) / c.plasma}%;background:${colors[j]}" title="D${5 - j} · ${num(z)} ng/mL"></i>`,
            )
            .join(''),
        );
        write('now', t('5회차 ', 'Day 5 ') + num(c.doses[0]) + ' ng/mL');
        write(
          'prior',
          t('이전 네 번 ', 'Earlier four ') + num(c.previous) + ' · ' + f(100 * fraction, 1) + '%',
        );
      } else if (!sim.review) {
        const label = sample?.cancels
          ? t('두 군의 오차가 일부 상쇄됨', 'Some errors cancel in the ratio')
          : '';
        set(
          'pair',
          V.table(
            ['ng/mL', t('계산', 'Model'), observed],
            [
              [withDrug, fmt(c.plasma), fmt(sample?.measured)],
              [alone, fmt(c.base), fmt(sample?.alone)],
            ],
          ) + (label ? `<small>${label}</small>` : ''),
        );
      }
      const masses = Object.values(r.amounts),
        total = masses.reduce((n, u) => n + u, 0);
      write('total', f(total, 2) + ' / ' + +v.total.toFixed(2) + ' mg');
      set(
        'strip',
        masses.map((z, j) => `<i style="width:${(100 * z) / total}%;background:${palette[j]}"></i>`).join(''),
      );
      set(
        'storage',
        masses
          .map((z, j) => cell(`<i style="background:${palette[j]}"></i>${stores[j]}`, num(z) + ' mg'))
          .join(''),
      );
      const spaces = {
        ...names,
        lung: t('폐', 'Lung'),
        hepatic: t('간정맥', 'Hepatic vein'),
        rest: t('기타', 'Other'),
      };
      if (node('rates').parentElement.open)
        set(
          'rates',
          Object.entries(r.sites)
            .map(([k, x]) => cell(spaces[k], num(x) + ' ng/mL'))
            .join('') +
            [
              cell(t('장 → 혈장', 'Gut → plasma'), num(r.rate.entry) + ' mg/h'),
              cell(t('간 대사', 'Hepatic conversion'), num(r.rate.liver) + ' mg/h'),
              cell(t('신장 대사', 'Renal conversion'), num(r.rate.kidney) + ' mg/h'),
              cell(t('느린 조직으로 이동', 'Into slow pool'), num(r.rate.deposit) + ' mg/h'),
              cell(t('느린 조직에서 방출', 'From slow pool'), num(r.rate.release) + ' mg/h'),
              cell(t('신장 → 소변', 'Kidney → urine'), num(r.rate.urine) + ' mg/h'),
            ].join(''),
        );
      if (visible)
        scene.set({
          model: v.model,
          row: { minute: hour * 60, sites: r.sites },
          focus,
          filter: 'all',
          sample: {
            plasma: r.plasma,
            free: r.plasma * fit.arm.unbound,
            bound: r.plasma * (1 - fit.arm.unbound),
          },
          seconds: reduced.matches ? 0 : elapsed,
          moving: playing && !reduced.matches,
        });
    }
    function setLayer(k) {
      layer = k;
      press(id('layer'), k);
      scene.switchMode(k);
      text('stamp', k === 'blood' ? 'Ø 21 µm' : 'BodyParts3D');
      node('scale').hidden = k === 'blood';
      write(
        'guide',
        (k === 'blood'
          ? t('입자 수와 속도는 예시입니다.', 'Particle counts and speeds are illustrative.')
          : t(
              '표지를 누르면 부위별 혈장 추정치를 볼 수 있습니다.',
              'Tap a label for a local plasma estimate.',
            )) +
          ' ' +
          t('비결합률 14% 가정.', '14% assumed unbound.') +
          (sim.daily ? t(' 소변은 5회차 이후입니다.', ' Urine since dose 5.') : '') +
          (sim.projection
            ? t(' 통계 추정점은 3D에 반영되지 않습니다.', ' Point estimates do not modify 3D.')
            : '') +
          t(
            ' 3D 선택은 그래프와 오차에 영향을 주지 않습니다.',
            ' Chart and scores are independent of the 3D selection.',
          ),
      );
      show();
    }
    function stop() {
      cancelAnimationFrame(frame);
      playing = false;
      write('play', t('재생', 'Play'));
      stamp = null;
    }
    function seek(h) {
      stop();
      hour = Math.max(firstHour(), Math.min(sim.end, h));
      show();
    }
    function tick(ms) {
      if (!active || !playing) return;
      if (stamp != null) {
        const dt = Math.min(0.18, (ms - stamp) / 1000);
        elapsed += dt;
        hour = Math.min(
          sim.end,
          metric === 'late'
            ? hour + ((sim.end - 24) * dt) / 22
            : (hour + 1) * Math.exp((Math.log1p(sim.end) * dt) / 22) - 1,
        );
      }
      stamp = ms;
      if (hour >= sim.end - 1e-7) {
        hour = sim.end;
        stop();
      }
      show();
      if (playing) frame = requestAnimationFrame(tick);
    }

    function refresh(key, opts = {}, reset = false) {
      stop();
      sim = review.has(key) ? review.run(key, opts) : X.simulate(key, opts);
      review.toggle(sim);
      node('scoreExtra').hidden = !sim.review;
      if (sim.review) {
        if (reset) {
          metric = sim.tables ? 'urine' : 'plasma';
          part = 'all';
          hour = sim.family === 'sampling' ? sim.worst.h : 24;
        }
        if (!Object.hasOwn(sim.modelFor, part)) part = 'all';
        hour = Math.min(sim.end, Math.max(firstHour(), hour));
        review.configure(sim, metric, part);
        graph();
        setLayer(layer);
        return;
      }
      const { row, daily, method, fed, shift } = sim;
      if (reset) {
        hour = daily ? 1 : 3;
        metric = daily ? 'plasma' : 'ratio';
        part = 'all';
      }
      const kind = daily ? 'daily' : 'paired';
      press(id('kind'), kind);
      options('case', arms[kind], key);
      options('method', Object.fromEntries(Object.keys(row.factors).map((k) => [k, labels[k]])), method);
      options(
        'metric',
        daily
          ? { plasma: t('총 농도', 'Total'), previous: t('이전 네 번', 'Previous four') }
          : { ratio: t('농도비', 'Ratio'), plasma: withDrug, alone },
        metric,
      );
      const contributions = Object.fromEntries(
        [5, 4, 3, 2, 1].map((n) => ['day' + n, t(n + '회차만', 'Day ' + n + ' only')]),
      );
      options(
        'part',
        daily
          ? {
              all: t('3D · 5회 합계', '3D · all five'),
              earlier: t('이전 네 번', 'Earlier four'),
              ...contributions,
            }
          : { all: t('3D · 병용', '3D · combined'), compare: t('비교 모형', 'Comparator'), alone },
        part,
      );
      write('title', t('엠파글리플로진', 'Empagliflozin') + ' + ' + activeName());
      const state = fed
        ? t('식후 가정', 'Fed assumption')
        : key === 'triple'
          ? t('공복 가정', 'Fasted assumption')
          : key === 'sheng'
            ? t('표준 식사', 'Standard meal')
            : sim.fit.arm.meal === 'fed'
              ? t('식후', 'Fed')
              : t('공복', 'Fasted');
      write(
        'meta',
        t('연구 평균', 'Study means') +
          ' · ' +
          (daily ? '25 mg × 5' : sim.mass + ' mg') +
          ' · ' +
          state +
          ' · n = ' +
          row.n +
          (row.n0 && row.n !== row.n0 ? ' / ' + row.n0 : '') +
          (fed || shift.some(Boolean) ? t(' · 가정 변경', ' · modified') : ''),
      );
      write('other', labels[sim.compare]);
      node('time').max = sim.end * 60;
      node('age').hidden = !daily;
      node('pair').hidden = daily;
      write(
        'massnote',
        t(
          '3D에 선택한 범위의 누적량입니다. 대사체는 원약 환산 질량입니다. 혈장 밖 분포와 배출량은 추정치입니다.',
          'Totals for the 3D selection, including prior exits. Conjugate in parent equivalents. Extravascular amounts and excretion are estimates.',
        ),
      );
      graph();
      updateScores();
      setLayer(layer);
    }
    function change(opts) {
      if (sim.review) return refresh(sim.key, { ...sim.settings, ...opts });
      const { key, method, shift, fed } = sim;
      refresh(key, { method, shift, fed, ...opts });
    }
    function step(dir) {
      const seq = dir > 0 ? sim.hours : [...sim.hours].reverse();
      const b = seq.find((h) => dir * (h - hour) > 1e-6);
      if (b != null) seek(b);
    }
    function jump(k, target) {
      node(k).focus({ preventScroll: true });
      node(target).scrollIntoView({ block: 'start' });
    }
    group(id('kind'), (k) => refresh(k === 'review' ? 'chen' : k === 'daily' ? 'daily' : 'sheng', {}, true));
    group(id('layer'), setLayer);
    const select = (k, fn) => on(node(k), 'change', (e) => fn(e.target.value));
    select('case', (k) => (sim.review ? review.selectCase(k) : refresh(k, {}, true)));
    select('method', (method) => (sim.review ? review.selectMethod(method) : change({ method })));
    select('part', (v) => {
      part = v;
      show();
    });
    select('metric', (v) => {
      metric = v;
      hour = Math.max(hour, firstHour());
      graph();
      show();
    });
    for (let j = 0; j < 4; j++)
      select('s' + j, (val) => {
        const shift = sim.shift.slice();
        shift[j] = +val;
        change({ shift });
      });
    bind('meal', () => change({ fed: !sim.fed, shift: [0, 0, 0, 0] }));
    bind('clear', () => change({ fed: false, shift: [0, 0, 0, 0] }));
    bind('prev', () => step(-1));
    bind('next', () => step(1));
    bind('origin', () => seek(sim.review ? sim.origin : 2));
    bind('day', () => seek(24));
    function inspectMiss(h) {
      const measure = sim.review
        ? sim.tables
          ? 'urine'
          : metric === 'late' && h >= 24
            ? 'late'
            : 'plasma'
        : sim.daily
          ? 'plasma'
          : 'ratio';
      if (metric !== measure) {
        metric = measure;
        node('metric').value = measure;
        graph();
      }
      seek(h);
    }
    bind('worst', () => inspectMiss(sim.worst.h));
    bind('up', () => jump('part', 'body'));
    bind('jump', () => jump('plot', 'panel'));
    bind('in', () => scene.zoom(1.22));
    bind('out', () => scene.zoom(1 / 1.22));
    bind('home', scene.reset);
    on(node('errors'), 'click', (e) => {
      const b = e.target.closest('[data-co-hour]');
      if (b) inspectMiss(+b.dataset.coHour);
    });
    on(node('rates').parentElement, 'toggle', show);
    on(node('time'), 'input', (e) => seek(e.target.valueAsNumber / 60));
    bind('play', () => {
      if (playing) {
        stop();
        show();
        return;
      }
      if (hour >= sim.end) hour = firstHour();
      playing = true;
      write('play', t('정지', 'Pause'));
      frame = requestAnimationFrame(tick);
    });
    bind('back', () => go('circulation'));
    bind('export', () => {
      stop();
      show();
      if (sim.review)
        return download(S.ExposureValidation.csv(sim), `hwm-${sim.family}-${sim.key}-${sim.method}.csv`);
      download(X.seriesCsv(sim), `hwm-course-${sim.key}-${sim.method}.csv`);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
      else show();
    });
    on(reduced, 'change', () => {
      stop();
      show();
    });
    return {
      set(flag, aim) {
        if (!flag) {
          if (!active) return;
          active = false;
          stop();
          scene.set({}, false);
          holder.insertBefore(stage, after);
          return;
        }
        if (active && !aim) return;
        active = visible = true;
        node('mount').append(stage);
        if (!sim || aim) refresh(aim || initial.course || 'daily', {}, true);
        else setLayer(layer);
      },
      focus(k) {
        if (['liver', 'gut', 'vein', 'kidney', 'artery', 'portal'].includes(k)) {
          focus = k;
          show();
        }
      },
      visible(v) {
        visible = v;
        if (active) {
          if (v) show();
          else scene.set({}, false);
        }
      },
      dispose() {
        active = false;
        stop();
        review.clear();
        chart.dispose();
      },
    };
  }
  S.ExposureCourseUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
