/* Independent study replays. No settings from the illustrative tracer
 * or whole-body tape enter these comparisons. */
(function (S) {
  'use strict';
  const D = S.ExposureData,
    B = S.ExposureBank;
  const { link, row, table, cite, pairs } = S.ExposureView;
  const { number: f, graph, closest } = S.ExposureGraph;
  const { abs, max, min } = Math;
  const pc = (x) => f(100 * x, 2) + '%';
  const mult = (x) => f(x, 3) + '×';
  const signed = (x) => (x > 0 ? '+' : '') + f(x, 1);
  const fmt = (x, d = 2) => Number(x.toFixed(d));
  const marker = (a, t) => `<span class="${a ? 'xp-mint' : 'xp-gold'}">${t}</span>`;
  function evidence({ q, group, press, click, text, go, save, t }) {
    function paint(hours) {
      press('reveal', hours);
      const h = Number(hours);
      const cell = (r) => {
        const improved = r.bank < r.prior;
        const verdict = improved ? t('오차 감소', 'Lower error') : t('오차 증가', 'Higher error');
        return `<div class="xp-result">
     <div class="xp-row"><b>${r.pub} ${t('편', 'papers')} · ${r.n} ${t('관측점', 'means')}</b>${marker(improved, verdict)}</div>
     ${[
       [t('초기 모형', 'Initial'), r.prior],
       [t('초기값으로 보정', 'Conditioned'), r.bank],
       [t('기존 경험 모형', 'Earlier filter'), r.empirical],
       [t('마지막 값으로 배율 조정', 'Rescale to last'), r.simple],
     ]
       .map(
         ([name, v], i) =>
           `<div class="xp-meter"><span>${name}</span><i><i style="width:${(100 * v) / Math.max(0.22, r.prior, r.bank, r.empirical, r.simple)}%;background:${i === 1 ? (improved ? '#63e3d1' : '#ffb771') : '#8caecc'}"></i></i><b>${pc(v)}</b></div>`,
       )
       .join('')}
     ${row(t('5~95% 모형 범위 안', 'Inside 5–95% band'), r.in + ' / ' + r.n)}
     ${row(t('보정 후 평균 절대 오차', 'Updated MAE'), f(r.mae, 2) + ' ng/mL')}
     </div>`;
      };
      const a = D.transfer.primary[h],
        b = D.transfer.clinical[h];
      q('external').innerHTML =
        `<h4>${t('건강한 성인 · 참조 조건', 'Healthy adults · reference conditions')}</h4>${cell(a)}
    <h4>${t('당뇨 또는 신기능 차이가 있는 연구', 'Studies with diabetes or renal impairment')}</h4>${cell(b)}`;
    }
    const s = D.strata.development,
      v = D.strata.test;
    const data = [
      [t('보정 전 가정 유지', 'Unchanged kinetics'), 'unchanged'],
      [t('신장 경로만 변경', 'Renal only'), 'renal'],
      [t('전체 청소율 세제곱근 가설', 'Cube-root hypothesis'), 'power'],
      [t('세제곱근 가설 · 관측 없음', 'Cube root · no samples'), 'prior'],
    ];
    q('retake').innerHTML =
      `<p>${t('신기능 저하군의 후반 농도를 자주 낮게 추정했습니다. 약물의 전체 청소율을 신기능에 따라 바꾸는 가설을 정하고 보류한 논문에서 다시 계산했습니다.', 'Late concentrations were often too low with reduced kidney function. We froze a rule relating total clearance to renal function, then tested it on a reserved publication.')}</p>
 ${table(
   [t('평균 절대 오차율¹', 'Scaled MAE¹'), 'Sarashina', 'Macha'],
   data.map(([name, k]) => [name, pc(s[k]), pc(v[k])]),
 )}
 <small>${t('¹ 관측 최고치로 나눈 오차입니다. 두 논문 각각 경증·중등도·중증에 같은 가중치를 주었습니다. 2시간 이후 집단 평균 27개씩입니다.', '¹ Normalized by the peak observed mean. Mild, moderate and severe strata have equal weight. Each study contributes 27 subsequent means after 2 h.')}</small>
 <h4>${t('Macha · 중증군 24시간 시점', 'Macha · severe impairment at 24 h')}</h4>
 ${row(t('관측 농도', 'Observed'), f(v.late.power.observed) + ' ng/mL', 'xp-gold')}
 ${row(t('기존 가정', 'Unchanged'), f(v.late.unchanged.estimate) + ' ng/mL')}
 ${row(t('세제곱근 가설', 'Cube root'), f(v.late.power.estimate) + ' ng/mL', 'xp-mint')}
 <p>${t('이 한 점은 개선됐지만 전체 오차는 커졌습니다. 이 가설은 기본값에서 제외했습니다. 이전 연구의 단일 50 mg 조건은 자료 재현에만 사용했습니다.', 'This point improved while mean error increased. The proposed rule stays off by default. The historical single 50 mg condition was used only for the retrospective check.')}</p>`;
    group('reveal', paint);
    click('case', () => go('kidney'));
    click('dataset', () =>
      save(
        new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' }),
        'hwm-exposure-aggregates.json',
      ),
    );
    paint(2);
  }
  function interaction({ q, signal, on, click, text, download, t, go }, initial) {
    const p = q('pair');
    p.value = Object.hasOwn(D.pairs, initial) ? initial : 'rifampicin';
    const g = graph(q('ddi'), signal, show);
    const details = {
      rifampicin: t(
        '단회 병용 시 초기 농도가 예상보다 크게 뛰었습니다. 24시간에는 관측 비가 1에 가까워져 차이가 거꾸로 벌어집니다. 흡수 시점이나 초회 통과의 변화도 검토해야 합니다. 반복 노출에 그대로 적용할 수 없습니다.',
        'After a single co-exposure, the early rise is much larger than expected. By 24 h the observed ratio is near one and the error reverses. Input timing and first pass merit testing. Repeated exposure is a separate question.',
      ),
      probenecid: t(
        '뒤쪽 농도비가 크게 상승합니다. 소변으로 나온 미변화 약물의 양은 줄었지만 24시간 요당 평균의 차이는 작았습니다. 이 수치만으로 신장 분비 경로를 확정할 수 없습니다.',
        'The ratio rises late. Less unchanged drug appeared in urine while 24 h urinary glucose means changed little. These endpoints alone cannot identify a renal secretion mechanism.',
      ),
      gemfibrozil: t(
        '초기 관측비는 1보다 작고 후반에는 커집니다. 전체 노출 면적을 일정한 배율로 바꾸면 이 반전을 놓칩니다. 식후 조건이라 공복 결과와 직접 비교하기 어렵습니다.',
        'The observed ratio starts below one and rises later. A constant area multiplier misses this reversal. The fed protocol complicates comparison with fasted profiles.',
      ),
      verapamil: t(
        '등록 결과의 최고 농도 단위가 nmol로 기재되어 있습니다. 무차원 비만 비교한 민감도 분석입니다. 절대 농도 추정에는 사용하지 않았습니다.',
        'The registry lists peak concentration in nmol. This sensitivity check uses dimensionless ratios only. Absolute concentrations are excluded.',
      ),
      warfarin: t(
        '반복 투입 연구에서는 전날의 잔류량을 보존하고 다음 24시간을 계산했습니다. 면적비가 1에 가까워도 매 시점의 관측값이 같아지는 것은 아닙니다.',
        'The repeated protocol carries the previous day’s residual mass into the next 24 h. A near-unit area ratio still allows differences at individual samples.',
      ),
    };
    let d,
      i = 0;
    function show(j) {
      i = min(d.time.length - 1, max(0, j));
      g.cursor(i);
      const a = d.observed_ratio[i],
        b = d.regional[i];
      text('pair-observed', f(a, 3));
      text('computed', f(b, 3));
      text('diff', (b > a ? '+' : '') + f(b - a, 3));
      text('pair-hour', d.time[i] + ' h');
      q('pair-prev').disabled = i === 0;
      q('pair-next').disabled = i === d.time.length - 1;
    }
    function worst() {
      return d.time.reduce(
        (a, x, j) =>
          abs(d.observed_ratio[j] - d.regional[j]) > abs(d.observed_ratio[a] - d.regional[a]) ? j : a,
        0,
      );
    }
    function paint() {
      const k = p.value;
      q('pair-next-study').hidden = k === 'warfarin';
      d = D.pairs[k];
      const cv = ([v, l, h]) => `${mult(v)} <small>[${f(l, 3)}, ${f(h, 3)}]</small>`;
      q('pair-study').innerHTML =
        `${t('엠파글리플로진', 'Empagliflozin')} ${d.mg} mg · ${d.meal === 'fast' ? t('공복', 'Fasted') : t('식후', 'Fed')} · ${link(d.trial, d.trial)}`;
      const u = D.probenecid;
      const audit =
        k === 'probenecid'
          ? `<h4>${t('FDA 검토 자료 · 단독 → 병용', 'FDA review · alone → combined')}</h4>
   ${row(t('신장 청소율', 'Renal clearance'), u.clearance_ml_min.join(' → ') + ' mL/min')}
   ${row(t('투입량 중 소변 미변화체', 'Urinary parent / input'), u.parent_oral.map((x) => f(100 * x) + '%').join(' → '))}
   ${row(t('24시간 요당', '24 h urinary glucose'), u.uge_g24.join(' → ') + ' g')}`
          : '';
      q('explain').innerHTML = `<p>${details[k]}</p>${audit}
   <h4>${t('등록 결과 · 비와 90% 신뢰구간', 'Registry ratio & 90% CI')}</h4>
   ${row(t('노출 면적비', 'Area ratio'), cv(d.auc))}
   ${row(t('최고 농도비', 'Peak ratio'), cv(d.peak))}
   <p>${t('그래프는 각 시점의 집단 평균에서 구한 비입니다. 등록 결과는 통계 분석을 거친 지표라서 그래프의 최댓값과 달라질 수 있습니다.', 'Each plotted ratio uses simultaneous group means. The adjusted registry peak ratio can differ from the highest ratio on the graph.')}</p>`;
      q('pair-summary').innerHTML = table(
        [t('구간 기하평균', 'Geometric mean'), t('관측', 'Observed'), t('모형', 'Model')],
        [
          [t('2시간까지', 'Through 2 h'), ...d.early.map(mult)],
          [t('4시간 초과', 'After 4 h'), ...d.late.map(mult)],
        ],
      );
      g.set(
        {
          hours: d.time,
          lines: [
            { label: t('관측', 'Observed'), y: d.observed_ratio, c: 1, points: true },
            { label: t('모형', 'Model'), y: d.regional, c: 0, points: true },
          ],
          ref: 1,
        },
        worst(),
      );
      show(worst());
    }
    click('pair-next-study', () => go('paired', p.value));
    click('pair-prev', () => show(i - 1));
    click('pair-next', () => show(i + 1));
    click('pair-worst', () => show(worst()));
    on(p, 'change', paint);
    click('ddi-save', () =>
      download(
        [
          'coexposure,trial,hour,ratio_of_means,clearance_only,model_minus_observed,supplied_auc_ratio',
          ...d.time.map((h, j) =>
            [
              p.value,
              d.trial,
              h,
              d.observed_ratio[j],
              d.regional[j],
              d.regional[j] - d.observed_ratio[j],
              d.auc[0],
            ].join(','),
          ),
        ].join('\n') + '\n',
        'hwm-' + p.value + '-ratios.csv',
      ),
    );
    paint();
    return g;
  }
  // Citations resolve against the signed-off offline bibliography in the
  // studio. Study titles and metadata remain selectable without a network.
  function sources({ q, signal, on, click, t }) {
    const sets = {
      OGTT: ['pmid:42014686', 'NCT03790787'],
      DELAY: ['pmid:42014686', 'NCT03790787'],
      MIXTURE: ['pmid:36918550', 'NCT03790839', 'pmid:42014686'],
      CLAMP: ['pmid:40608360', 'NCT05417646', 'pmid:28428225'],
      SHAPE: ['pmid:28428225'],
      RETURN: ['pmid:39592886', 'pmid:33693776', 'NCT03705195', 'pmid:36061897', 'NCT02472951', 'pmid:5884133'],
      UPDATE: ['pmid:39482542', 'pmid:36054143', 'NCT03868657', 'pmid:40185804', 'pmid:19934000', 'pmid:19491206'],
      INFLUENCE: ['10.5281/zenodo.18480677', 'pmid:24491572', 'pmid:23497760'],
      PET: [
        'pmid:40487663',
        'pmid:40960559',
        'pmid:41474504',
        'pmid:43044760',
        'pmid:36897753',
        'pmid:41804593',
        '10.5281/zenodo.18480677',
      ],
      VALIDATION: [
        'pmid:32498113', 'pmid:37521035', '10.5281/zenodo.18480677',
        'pmid:27121669', 'pmid:26101175', 'pmid:25199997', 'pmid:23859488',
        'pmid:23859534', 'pmid:16568353', 'pmid:37853850', 'pmid:43095325',
        'pmid:42363831', 'NCT00558571', 'NCT00885118', 'NCT01924767',
        'pmid:23356556', 'pmid:24843716', 'pmid:23838841',
      ],
      COURSE: [
        'pmid:33953542',
        'pmid:37034122',
        'pmid:37282359',
        'pmid:42148367',
        'pmid:24491572',
        'pmid:23497760',
        'pmid:31628668',
        'pmid:23940010',
        'pmid:33880760',
        'pmid:38740464',
        'pmid:26038706',
        '10.5281/zenodo.18480677',
      ],
      COHORT: [
        'pmid:27312794',
        'pmid:42527765',
        'pmid:42802582',
        'pmid:43245747',
        'pmid:39433865',
        ...new Set(S.TrialData.trials.map((v) => v.study)),
      ],
      COHORT_EFFISAEM: ['pmid:39676786','pmid:27312794','10.1093/pan/mpr025','10.1080/00029890.2000.12005203','10.1287/moor.2015.0776'],
      COHORT_TRANSFER: [
        'pmid:42802896', 'pmid:40990044', 'pmid:38904963', 'pmid:30912033', 'NCT02589626',
        'pmid:27493136', 'NCT01719003', '10.17632/9g3bvkyjzw.1', 'pmid:27312794',
      ],
      COHORT_PEAKS: [
        'pmid:26138865', '10.5281/zenodo.18480677', 'NCT01451775', 'pmid:23253948', 'pmid:26932302',
      ],
      COHORT_PIONEER: ['pmid:31530666', 'NCT02863328', 'pmid:35373893', '10.17632/9g3bvkyjzw.1', 'pmid:27312794'],
      COHORT_SAFEPAK: ['pmid:36443769', '10.17632/9g3bvkyjzw.1', 'pmid:27312794', '10.1093/biomet/asaa076'],
      COHORT_KOREA: ['pmid:41417560', 'NCT05566028', 'pmid:41883295', 'NCT07076056'],
      COHORT_THRESHOLD: ['NCT01193218', 'NCT01370005', 'NCT03351478', 'NCT04233801'],
      COHORT_LEVELS: ['pmid:34123370', '10.5061/dryad.brv15dv8j', 'pmid:27312794', 'pmid:38675482'],
      COHORT_RECALIBRATION: [
        '10.5061/dryad.brv15dv8j', 'pmid:32498113', 'pmid:32799565',
        'pmid:23497760', 'pmid:24491572', 'pmid:27121669',
      ],
      COHORT_URINE_AUDIT: ['pmid:34123370', '10.5061/dryad.k0p2ngf7b'],
      COHORT_PATHS: ['pmid:42014686', '10.6084/m9.figshare.28761836.v1', 'NCT03790787'],
      COHORT_FIT: [
        'NCHS-P-DEMO',
        'NCHS-DIQ-L',
        'NCHS-GHB-L',
        'NCHS-GLU-I',
        'NCHS-P-BIOPRO',
        'NCHS-BIOPRO-L',
        'pmid:34554658',
      ],
      COHORT_FASTING: ['NCHS-GHB-L', 'NCHS-GLU-I', 'NCHS-DIQ-L', 'NCHS-P-BIOPRO', 'pmid:34554658'],
      COHORT_DISPERSION: ['NCT01370005', 'NCT01734785', 'NCT02453555'],
      COHORT_GLUCOSE: ['NCT04233801', 'pmid:36864540', 'NCT02453555', 'pmid:29766636'],
      CIRCULATION: [
        '10.5281/zenodo.18480677',
        'pmid:24491572',
        'NCT01634100',
        'NCT01301742',
        'NCT01276301',
        'FDA-204629',
        'PMDA-P201400167',
        'pmid:31628668',
        'pmid:42582297',
        'pmid:29243231',
        'pmid:35652251',
        'pmid:25199997',
        'pmid:23859488',
        'pmid:23497760',
      ],
      PAIRED: [
        '10.5281/zenodo.18480677',
        'pmid:24491572',
        'pmid:23497760',
        'NCT01634100',
        'NCT01301742',
        'NCT01276301',
        '10.1371/journal.pone.0249594.s002',
      ],
      CURATED: [
        '10.5281/zenodo.18480677',
        'pmid:32799565',
        'pmid:32498113',
        'pmid:24491572',
        'pmid:23497760',
      ],
      REGIONAL: ['10.1371/journal.pone.0249594.s002', 'pmid:25547626', 'pmid:33826656'],
      DEVELOPMENT: ['pmid:23149871', 'NCT01451775'],
      TRANSFER: ['NCT01451775', 'NCT01634100', 'NCT01301742', 'NCT01276301', 'NCT01111331'],
      RENAL: ['pmid:25199997', 'pmid:23859488', 'pmid:27312794', 'NCT01581658'],
      ROUTES: [
        'PMDA-P201400167',
        'FDA-204629',
        'NCT01907113',
        'NCT01581658',
        'NCT01111318',
        '10.5281/zenodo.18480677',
      ],
      REWEIGHT: ['PMC8089085', 'PMC10432875', 'PMC13171293'],
      REPAIR: ['pmid:23149871', 'pmid:41656305', 'NCT01451775'],
      POSE: ['10.2210/pdb7vsi/pdb', 'pmid:34880493'],
      BALANCE: ['pmid:24491572', 'pmid:25547626', 'FDA-204629', 'EMA-137741', 'PMC10277867'],
    };
    const panel = q('source');
    const body = q('bibliography');
    const add = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      body.append(node);
    };
    on(q('shell'), 'click', (e) => {
      const k = e.target.closest('[data-xp-source]')?.dataset.xpSource;
      if (!k) return;
      body.replaceChildren();
      const docs = Object.hasOwn(sets, k);
      for (const id of docs ? sets[k] : [k]) {
        const ref = S.SourcesData.items.find((o) => o.id === id || o.pmc === id);
        if (!ref) {
          add('p', id);
          continue;
        }
        add('h4', ref.title);
        add(
          'p',
          ref.authors.split('|').slice(0, 3).join(', ') +
            (ref.authors.split('|').length > 3 ? ' et al.' : '') +
            ' · ' +
            ref.venue +
            ' · ' +
            ref.year,
        );
        add('p', t(ref.ko, ref.en));
        add('small', [ref.id, ref.pmc, ref.doi !== ref.id ? ref.doi : ''].filter(Boolean).join(' · '));
      }
      if (docs) add('p', 'tools/evidence/EXPOSURE_' + k + '.md');
      if (panel.showPopover) panel.showPopover();
      else panel.setAttribute('data-open', '');
      panel.scrollTop = 0;
      q('source-close').focus({ preventScroll: true });
    });
    click('source-close', () => {
      panel.hidePopover?.();
      panel.removeAttribute('data-open');
    });
  }

  function forecast({ q, click, signal, group, press, text, on, go, download, t }) {
    const g = graph(q('predict'), signal, show),
      select = q('trial');
    const cache = new Map();
    const inputs = [0, 1, 2].map((i) => q('in' + i));
    let trial,
      count = 2,
      history = [],
      pending = 0,
      built = null,
      active = false,
      result,
      score,
      index = 0,
      iterator,
      rows;
    const busy = (a, msg = '') => {
      text('progress', msg);
      q('progress').hidden = !msg;
      q('predict').hidden = !!msg;
      for (const k of ['condition', 'pr-worst', 'pr-next', 'pr-end', 'pr-save']) q(k).disabled = a;
      if (a) {
        for (const k of ['pred', 'prior', 'obs', 'uncertainty', 'pr-hour', 'scoring']) text(k, '—');
        result = score = null;
      }
    };
    function show(i) {
      if (!result) return;
      index = i;
      g.cursor(i);
      const r = rows[i],
        future = r.hour >= result.origin;
      text('pr-hour', r.hour + ' h');
      text('pred', future ? f(r.plasma) : '—');
      text('prior', f(r.prior));
      const input = D.circuits.reveal.slice(0, count).indexOf(r.hour);
      const observed = trial.observed[trial.time.indexOf(r.hour)];
      const displayed = input >= 0 ? result.history[input] : score ? observed : undefined;
      text('obs', Number.isFinite(displayed) ? f(displayed) : '—');
      text('obs-unit', input >= 0 ? t('입력 · ng/mL', 'Input · ng/mL') : 'ng/mL');
      text(
        'uncertainty',
        future ? '5–95% · ' + f(r.low) + ' – ' + f(r.high) + ' ng/mL' : t('보정 이전 시점', 'Before cutoff'),
      );
    }
    function paint() {
      if (!built) return;
      result = B.update(built, history);
      score = B.score(trial, result);
      busy(false);
      rows = result.rows;
      const { origin, effective, best } = result;
      const supplied = D.circuits.reveal.slice(0, count).map((t, j) => ({ t, y: history[j], known: true }));
      const marks = score ? [...supplied, ...score.pairs.map(({ hour, y }) => ({ t: hour, y }))] : supplied;
      const hours = rows.map((r) => r.hour);
      const lines = [
        { y: rows.map((r) => (r.hour >= origin ? r.plasma : null)), label: t('보정', 'Updated'), c: 0 },
        { y: rows.map((r) => r.prior), label: t('초기 모형', 'Initial'), c: 2, dash: true },
      ];
      g.set(
        { hours, lines, marks, origin, band: { low: rows.map((r) => r.low), high: rows.map((r) => r.high) } },
        hours.length - 1,
      );
      show(hours.length - 1);
      q('pr-worst').disabled = q('pr-next').disabled = !score;
      const warn = [];
      if (!score)
        warn.push(
          t(
            '입력값을 바꿔 논문의 이후 관측값과 점수를 숨겼습니다.',
            'Custom history. Later study values and scores are hidden.',
          ),
        );
      if (best < -4.5 || effective < 2)
        warn.push(
          t(
            '입력과 맞는 모형이 부족합니다. 범위 밖 추정에 주의하세요.',
            'Weak support for these inputs. Beware of extrapolation.',
          ),
        );
      text('custom-warn', warn.join(' '));
      const miss = score?.pairs.reduce((a, r) => (abs(a.difference) >= abs(r.difference) ? a : r));
      const metrics = score
        ? `<h4>${t('이후 관측점만 채점', 'Future samples only')}</h4>
   ${row(t('평균 절대 오차', 'Mean absolute error'), f(score.mae, 2) + ' ng/mL')}
   ${row(t('관측 최고치 대비 · 전 → 후', 'Scaled by observed peak'), pc(score.prior) + ' → ' + pc(score.normalized), score.normalized > score.prior ? 'xp-gold' : 'xp-mint')}
   ${row(t('5~95% 모형 범위 안', 'Inside 5–95% band'), score.inside + ' / ' + score.n)}
   ${row(t('가장 큰 차이', 'Largest miss'), miss.hour + ' h · ' + signed(miss.difference) + ' ng/mL')}
   <details><summary>${t('시점별 잔차 보기', 'Residuals by time')}</summary>${table(
     ['h', t('관측', 'Observed'), t('보정 전 오차', 'Initial error'), t('보정 후 오차', 'Updated error')],
     score.pairs.map((r) => [r.hour, f(r.y), signed(r.prior), signed(r.difference)]),
   )}</details>`
        : '';
      q('scoring').innerHTML =
        metrics +
        `<h4>${t('모형 가중치', 'Model weights')}</h4>
   ${row(t('유효 모형 수', 'Effective models'), f(effective) + ' / ' + built.paths.length)}
   ${row(t('최대 질량 오차', 'Maximum imbalance'), result.residual.toExponential(1) + ' mg')}
   <small>${t('1·2·4시간의 값만 순서대로 반영합니다. 남은 시점의 합산 오차를 관측 수로 나눕니다. 세 연구는 설계 중 이미 검토한 집단 평균입니다.', 'Only the 1, 2 and 4 h values enter in order. Errors are averaged over subsequent samples. These three group reports were reviewed during development.')}</small>`;
    }
    function build() {
      clearTimeout(pending);
      if (!active) return;
      const key = [trial.meal, trial.mg, trial.events].join('/');
      built = cache.get(key);
      if (built) {
        inputs.forEach((el) => (el.readOnly = false));
        paint();
        return;
      }
      busy(true, t('약물 분포 모형 준비 중', 'Preparing circulation models'));
      inputs.forEach((el) => (el.readOnly = true));
      iterator = B.prepare(trial.meal, trial.mg, trial.events);
      function step() {
        if (!active || signal.aborted) return;
        const end = performance.now() + 19;
        let r;
        do {
          r = iterator.next();
          if (r.done) {
            built = r.value;
            cache.set(key, built);
            iterator = null;
            inputs.forEach((el) => (el.readOnly = false));
            paint();
            return;
          }
        } while (performance.now() < end);
        text('progress', t('모형 계산 중 ', 'Calculating ') + Math.round(100 * r.value) + '%');
        pending = setTimeout(step, 0);
      }
      pending = setTimeout(step, 0);
    }
    function reset(value = count) {
      count = Number(value);
      press('count', count);
      trial = D.trials[select.value];
      history = B.prefix(trial, count);
      inputs.forEach((el, i) => {
        el.closest('label').hidden = el.disabled = i >= count;
        el.value = history[i] === undefined ? '' : String(fmt(history[i], 2));
      });
      q('entry').hidden = count === 0;
      text('custom-warn', '');
      q('trial-name').innerHTML =
        `${link('PMC' + select.value, 'PMC' + select.value)} · ${trial.mg} mg · ${trial.meal === 'fast' ? t('공복', 'Fasted') : t('식후', 'Fed')} · ${trial.events === 1 ? t('첫 회', 'Single') : t('5일째', 'Day 5')}`;
      build();
    }
    group('count', reset);
    on(select, 'change', () => reset());
    click('restore', () => reset());
    for (const input of inputs)
      on(input, 'input', () => {
        text(
          'custom-warn',
          t('관측 반영을 눌러 예측을 갱신하세요.', 'Select Update to reweight the models.'),
        );
        busy(true, t('새 관측값 입력 중', 'Editing history'));
        q('condition').disabled = !built;
      });
    click('condition', () => {
      if (!built) return;
      if (inputs.slice(0, count).some((el) => !el.reportValidity())) return;
      const original = B.prefix(trial, count);
      history = inputs
        .slice(0, count)
        .map((el, i) => (el.valueAsNumber === fmt(original[i], 2) ? original[i] : el.valueAsNumber));
      paint();
    });
    click('pr-worst', () => {
      const miss = score.pairs.reduce((a, r) => (abs(a.difference) >= abs(r.difference) ? a : r));
      show(rows.findIndex((r) => r.hour === miss.hour));
    });
    click('pr-next', () => {
      const pair = score.pairs.find((r) => r.hour > rows[index].hour) || score.pairs[0];
      show(rows.findIndex((r) => r.hour === pair.hour));
    });
    click('pr-end', () => show(rows.length - 1));
    click('pr-save', () =>
      download(B.csv(result), 'hwm-' + (score ? 'PMC' + select.value : 'hypothetical') + '-forecast.csv'),
    );
    click('results', () => go('evidence'));
    reset();
    return {
      set(shown) {
        if (active === shown) return;
        active = shown;
        if (!shown) {
          clearTimeout(pending);
          iterator = null;
        } else if (!result) reset();
        else show(index);
      },
      dispose() {
        clearTimeout(pending);
        g.dispose();
        cache.clear();
        iterator = null;
      },
    };
  }
  function create(api, initial) {
    sources(api);
    const replay = forecast(api);
    const ddi = interaction(api, initial.pair);
    const review = S.ExposureReview.create(api, initial.studyGroup);
    evidence(api);
    return {
      set: replay.set,
      dispose() {
        replay.dispose();
        ddi.dispose();
        review.dispose();
      },
    };
  }
  S.ExposureStudies = Object.freeze({ create });
})(globalThis.HWMStudio);
