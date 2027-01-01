/* Linked inspection of frozen historical comparisons. The three panel
 * modes use the same clock, stage and model inventory as the DDI views. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    G = S.ExposureGraph,
    X = S.ExposureValidation,
    D = S.ExposureValidationData;
  const { number: f, compact: num } = G;
  const fmt = (v, n) => (v == null ? '—' : n == null ? num(v) : f(v, n));
  const signed = (v, n = 2) => (v == null ? '—' : (v < 0 ? '−' : '+') + f(Math.abs(v), n));
  const names = (xs, fn) => Object.fromEntries(xs.map((k) => [k, fn(k)]));
  const keyOf = (family) => ({ reference: 'chen', sampling: 'seman25', registry: 'reg15_25' })[family];
  const has = (key) => Object.hasOwn(D.cases, key) || Object.hasOwn(D.trials, key);
  const btn = (id, label) => V.btn('co-' + id, label);
  function nav(t) {
    return `<div id="xp-co-review" class="xp-row" hidden>
     ${V.group('co-family', { reference: t('제형 비교', 'Formulations'), sampling: t('채혈 시점', 'Sampling'), registry: t('소변 회수', 'Urine trials') })}
     <div id="xp-co-reference" class="xp-tools"><label>${t('초기값 조합', 'Fit starts')}${V.select('co-start', t('시험약 · 대조약 초기값', 'Test / reference starts'), {})}</label>
      <label><input type="checkbox" id="xp-co-blind">${t('대조약 숨김', 'Hide reference')}</label></div>
     <div id="xp-co-registry" class="xp-tools">${V.group('co-phase', { first: t('첫날', 'First'), steady: t('반복', 'Repeated') })}
     <label><input type="checkbox" id="xp-co-area">${t('보고된 혈장 AUC 사용', 'Use reported plasma AUC')}</label></div>
    </div>`;
  }
  function controls(t) {
    return `<div id="xp-co-renal" hidden>
   <div class="xp-row"><label for="xp-co-fraction">${t('신장 제거 중 원약 비율', 'Unchanged share of renal loss')}</label><output id="xp-co-pct" for="xp-co-fraction"></output></div>
   <div class="xp-row"><input type="range" min="0" max="100" step="0.1" id="xp-co-fraction">${btn('nominal', t('원 모형', 'Original'))}${btn('held', t('타 연구 보정', 'Other studies'))}</div>
   </div>`;
  }
  function create(api, ui) {
    const { t, press, group, on } = api,
      { node, set, write, numAt, options, bind, chart, get, change, refresh } = ui;
    const engine = X.create();
    const methods = {
      learned: t('학습 가중치 0.745', 'Learned weight 0.745'),
      half: t('절반 보정 0.5', 'Half correction 0.5'),
      fixed: t('보정 전', 'Uncorrected'),
      full: t('전부 보정 1.0', 'Full correction 1.0'),
      scaled: t('1·2 h 비율', '1, 2 h scaling'),
      copy: t('대조약 값 그대로', 'Copy reference'),
      empirical: t('경험 모형', 'Empirical mean'),
      ratio24: t('24 h 비율', '24 h scaling'),
      exp12: t('12 → 24 h 외삽', '12 → 24 h decay'),
      closest: t('24 h로 경로 선택', 'Pick path at 24 h'),
      two: t('1·2 h 직접', 'Direct 1, 2 h'),
      four: t('1·2·4 h 직접', 'Direct 1, 2, 4 h'),
      D: t('D · 1·2·6 h 직접', 'D · Direct 1, 2, 6 h'),
      scale: t('6 h만 비례', '6 h scale only'),
      C: t('C · 1·2 h 장기', 'C · Extended 1, 2 h'),
      E: t('E · 4개 계수', 'E · Four factors'),
      F: t('F · 가역 교환', 'F · Reversible exchange'),
      nominal: t('원 모형 73.68%', 'Original 73.68%'),
      calibrated: t('보정 56.23%', 'Adjusted 56.23%'),
      duration: t('기간 보정 53.83%', 'Duration 53.83%'),
      custom: t('직접 조절', 'Custom fraction'),
    };
    const trials = {
      chen: 'Chen',
      jiang: 'Jiang',
      liver0: t('Macha · 간 대조군', 'Macha · liver control'),
      ckd_normal: t('Macha · 신장 대조군', 'Macha · renal control'),
      jp_normal: 'Sarashina',
    };
    const trial = (k) => D.trials[k]?.study ?? trials[k] ?? (k.startsWith('seman') ? 'Seman' : 'Zhao');
    const phase = (k) => (k === 'first' ? t('첫날', 'First') : t('반복', 'Repeated'));
    const study = (k) => trial(k) + ' · ' + (D.cases[k] ?? D.trials[k]).mg + ' mg';
    const choice = t('선택', 'Selected'),
      comp = t('비교', 'Other'),
      measured = t('관측', 'Observed'),
      parent = t('소변 원약', 'Urinary parent'),
      deep = t('느린 조직', 'Slow pool'),
      vein = t('정맥 혈장', 'Venous plasma'),
      entry = t('문맥 진입률', 'Portal entry');
    const scoreLabel = (s) => (s.family === 'reference' && s.projection ? s.physical : s.compare);
    const which = (s, k) => (s.family === 'reference' ? t('경로 ', 'Path ') + k : methods[k]);
    const onChange = (k, fn) => on(node(k), 'change', (e) => fn(e.target));
    group('co-family', (family) => refresh(keyOf(family), { family }, true));
    group('co-phase', (phase) => change({ phase }));
    onChange('area', (el) => change({ withArea: el.checked }));
    onChange('start', (el) => change({ start: el.value }));
    onChange('blind', (el) =>
      change({ hidden: el.checked, start: get().physical + 'A', method: el.checked ? 'fixed' : 'learned' }),
    );
    onChange('bench', (el) => change({ compare: el.value }));
    const pct = (v) => f(v * 100, 2) + '%';
    const preview = (v) => {
      write('pct', pct(v));
      node('fraction').setAttribute('aria-valuetext', pct(v));
    };
    on(node('fraction'), 'input', (e) => preview(e.target.valueAsNumber / 100));
    onChange('fraction', (el) =>
      change({ split: el.valueAsNumber / 100, ...(get().tables ? { method: 'custom' } : {}) }),
    );
    bind('nominal', () => change(get().tables ? { method: 'nominal' } : { split: null }));
    bind('held', () => change({ split: get().row.held[get().method] }));
    function selectCase(key, params = {}) {
      const s = get(),
        { family } = s;
      // Keep the comparison across studies, but never carry a study's
      // cross-fitted renal fraction into a different study.
      refresh(key, { ...s.settings, ...params, ...(family === 'sampling' ? { split: null } : {}) }, true);
    }
    on(node('data'), 'click', (e) => {
      const b = e.target.closest('[data-co-trial]');
      if (b) selectCase(b.dataset.coTrial, { phase: b.dataset.coPhase });
      const h = e.target.closest('[data-co-sample]');
      if (h) ui.inspectMiss(+h.dataset.coSample);
    });
    function selectMethod(method) {
      const s = get();
      if (s.tables) return change({ method, split: method === 'custom' ? s.fit.study.kidneySplit : null });
      if (s.family === 'sampling')
        return change({ method, compare: method === s.compare ? undefined : s.compare, split: null });
      change({ method });
    }
    function toggle(s) {
      node('review').hidden = !s.review;
      node('report').hidden = !s.review;
      node('papers').hidden = !!s.review;
      node('evidence').hidden = !s.review;
      const sampling = s.family === 'sampling';
      node('other').hidden = sampling;
      node('bench').hidden = !sampling;
      node('time').min = 0;
      node('renal').hidden = true;
      node('day').hidden = !s.review || !!s.tables;
      node('origin').hidden = !!s.tables;
      node('errors').hidden = !!s.tables;
      node('audit').querySelector('summary').textContent = s.tables
        ? t('등록시험 12개 조건', '12 trial conditions')
        : t('전체 채혈값과 오차', 'All draws and errors');
      write('prev', s.tables ? t('‹ 6시간', '‹ 6 h') : t('‹ 이전 채혈', '‹ Previous draw'));
      write('next', s.tables ? t('6시간 ›', '6 h ›') : t('다음 채혈 ›', 'Next draw ›'));
      if (!s.review) {
        write('origin', '2 h');
        node('origin').disabled = false;
      }
    }
    function configure(s, metric, part) {
      const {
        key,
        family,
        row,
        method,
        methods: keys,
        physical,
        compare,
        ref,
        start,
        hidden,
        mass,
        origin,
        used,
        withArea,
        tables,
      } = s;
      const pair = family === 'reference',
        sampling = family === 'sampling';
      press('co-kind', 'review');
      press('co-family', family);
      node('reference').hidden = !pair;
      node('registry').hidden = !tables;
      node('sensitivity').hidden = true;
      node('age').hidden = true;
      node('pair').hidden = false;
      node('time').max = s.end * 60;
      options('case', names(X.families[family], study), key);
      options(
        'method',
        names(keys, (k) => methods[k]),
        method,
      );
      options(
        'metric',
        tables
          ? { urine: parent, plasma: vein, deep }
          : {
              plasma: vein,
              late: t('24 h 이후 확대', 'From 24 h'),
              deep,
              urine: parent,
            },
        metric,
      );
      const path = which(s, physical),
        alt = which(s, compare);
      if (pair) {
        node('blind').checked = hidden;
        node('start').parentElement.hidden = method === 'closest';
        const single = hidden || !s.external;
        options(
          'start',
          names(single ? ['AA', 'BA'] : ['AA', 'BB', 'AB', 'BA'], (v) =>
            single ? v[0] : v[0] + ' / ' + v[1],
          ),
          single ? start[0] + 'A' : start,
        );
      }
      if (tables) {
        press('co-phase', s.phase);
        node('area').checked = withArea;
      }
      if (sampling)
        options(
          'bench',
          names(
            keys.filter((k) => k !== 'empirical' && k !== method),
            (k) => methods[k],
          ),
          compare,
        );
      else write('other', which(s, scoreLabel(s)));
      if (tables || (sampling && row.through && !s.projection)) {
        node('renal').hidden = false;
        node('held').hidden = !!tables || !Object.hasOwn(row.held, method);
        const p = s.fit.study.kidneySplit;
        node('fraction').value = p * 100;
        preview(p);
      }
      const partLabels = {
        all: tables ? methods[method] : path,
        compare: alt,
        reference: t('대조약 모형 ', 'Reference fit ') + start?.[1],
        nominal: t('원래 배출 비율', 'Nominal split'),
      };
      options(
        'part',
        names(Object.keys(s.modelFor), (k) => '3D · ' + partLabels[k]),
        part,
      );
      write('origin', origin + ' h');
      node('day').hidden = !!tables || origin === 24;
      write(
        'worst',
        tables ? t('24 h 회수율', '24 h recovery') : t('최대 오차 ', 'Largest miss ') + s.worst.h + ' h',
      );
      const title =
        t('엠파글리플로진', 'Empagliflozin') +
        ' · ' +
        (tables
          ? t('배출량 검증', 'Recovery check')
          : pair
            ? t('시험약과 대조약', 'Test and reference')
            : t('채혈 시점 비교', 'Sampling times'));
      write('title', title);
      const meta = tables
        ? row.nct + ' · ' + phase(s.phase) + ' · ' + t('기하평균', 'Geometric mean')
        : (pair
            ? hidden
              ? 'n = ' + row.n
              : t('시험약 / 대조약 ', 'Test / reference ') + row.n + ' / ' + row.refN
            : 'n = ' + row.n) +
          ' · ' +
          (used.length
            ? t('입력 ', 'Inputs ') + used.join(' · ') + ' h'
            : t('시험약 입력 없음', 'No test inputs')) +
          (s.external ? t(' + 대조약 농도', ' + reference draws') : '');
      write('meta', study(key) + ' · ' + meta);
      write(
        'massnote',
        (tables && s.phase === 'steady'
          ? t(
              '이전 잔류량과 새 투여량의 합입니다. 소변 회수율의 분모는 이번 투여량입니다. ',
              'The balance includes mass remaining from past events. Recovery is relative to one event. ',
            )
          : '') +
          t(
            '선택한 3D 모형의 합계입니다. 대사체는 원약 질량으로 환산합니다.',
            'Totals follow the 3D model. Metabolites are in parent equivalents.',
          ),
      );
      write('link', tables ? row.nct : 'PMID ' + row.pmid);
      scores(s);
      evidence(s);
    }
    function graph(s, metric, hour) {
      const { end, origin, points, tables, projection, row } = s;
      const late = metric === 'late',
        plasma = metric === 'plasma' || late,
        pool = metric === 'deep';
      const data = !tables && plasma,
        discrete = !!(data && projection),
        renal = !!tables && !plasma && !pool;
      const begin = late ? 24 : 0,
        early = !late && !tables;
      node('time').min = begin * 60;
      node('origin').disabled = begin > origin;
      const hh = [];
      for (let m = begin * 60; m < end * 60; m += m < 180 ? 1 : m < 720 ? 3 : 10) hh.push(m / 60);
      const clock = [...new Set([...hh, ...s.hours, end])].filter((h) => h >= begin).sort((a, b) => a - b);
      const vals = clock.map((h) => {
        if (data || renal) return s.curve(h);
        const a = s.fit.at(h),
          b = s.other.at(h);
        const read = (q) => (plasma ? q.plasma : pool ? q.amounts.deep : q.percent);
        return { pred: read(a), other: read(b) };
      });
      const line = (k, c, label, dash = false) => ({ c, label, dash, y: vals.map((v) => v[k]) });
      const main = data
        ? choice
        : !tables && s.family === 'reference'
          ? which(s, s.physical)
          : t('모형', 'Model');
      const lines = [{ ...line('pred', 0, discrete ? t('추정점', 'Estimates') : main), discrete }];
      const coincides =
        (tables && plasma) || (tables && pool) || (s.family === 'sampling' && projection && !plasma);
      if (!coincides)
        lines.push(
          line(
            'other',
            2,
            s.family === 'reference' ? which(s, data ? scoreLabel(s) : s.compare) : comp,
            true,
          ),
        );
      const marks =
        data || renal
          ? points
              .filter((o) => o.h >= begin)
              .map((o) => ({ t: o.h, y: o.measured, known: o.used, color: o.used ? 3 : 1, open: discrete }))
          : !tables && !pool && row.through
            ? [{ t: row.through, y: row.recovery, color: 1 }]
            : [];
      const unit = plasma ? 'ng/mL' : pool ? 'mg' : '%';
      const ticks = late
        ? [24, 30, 36, 42, 48, 60, 72, 84, 96]
        : early
          ? [0, 1, 2, 4, 6, 8, 12, 24, 36, 48, 72, 96]
          : [0, 3, 6, 9, 12, 15, 18, 21, 24];
      const small = late ? [24, 36, 48, 72, 96] : early ? [0, 1, 2, 6, 12, 24, end] : [0, 6, 12, 18, 24];
      chart.set(
        {
          hours: clock,
          lines,
          marks,
          early,
          origin: data && !late ? origin : null,
          snap: true,
          residuals: data || renal || marks.length > 0,
          axis: {
            ticks: ticks.filter((v) => v <= end),
            small: small.filter((v) => v <= end),
            unit: 'h',
            suffix: 'h',
          },
        },
        G.closest(clock, hour),
      );
      set(
        'legend',
        V.legend([
          ...lines.map((l) => [l.c, l.label]),
          ...(marks.length ? [[1, measured]] : []),
          ...(marks.some((m) => m.known) ? [[3, t('입력', 'Input')]] : []),
        ]) + `<small>${unit}${early ? ' · ln(1+h)' : ''}</small>`,
      );
      write(
        'curve',
        plasma
          ? tables
            ? t('동일 혈장', 'Shared plasma')
            : vein
          : pool
            ? deep
            : t('누적 회수율', 'Cumulative recovery'),
      );
      const note = pool
        ? t(
            '느린 조직은 가상의 저장 구획입니다. 해당 조직에서 측정한 값이 없습니다.',
            'The slow pool is an unobserved storage compartment.',
          )
        : tables
          ? plasma
            ? t(
                '두 모델의 혈장 농도가 일치합니다. 신장이 원약을 제거하는 총속도는 고정됩니다.',
                'Both plasma curves coincide. The total rate of renal parent loss is fixed.',
              )
            : t(
                '24시간에만 관측값이 있습니다. 신장 제거량 중 소변으로 그대로 나오는 비율을 조절할 수 있습니다.',
                'Only the 24 h total was measured. Change the share of renal loss that exits unchanged.',
              )
          : !plasma
            ? row.through
              ? t(
                  '표시는 수집 종료 시점의 소변 원약입니다. 신장 제거 경로의 비율을 바꿔도 혈장 농도는 같습니다.',
                  'The marker is the final unchanged recovery. Changing the renal split preserves plasma.',
                )
              : t(
                  '소변 관측값이 없어 두 모형의 경로만 표시합니다.',
                  'No urinary measurement is available. Both lines are simulations.',
                )
            : discrete
              ? t(
                  '추정값은 채혈 시점에만 표시합니다. 선과 3D에는 보정 전 물리 모형을 사용합니다.',
                  'Estimates appear only at sampled times. Lines and 3D use the physical model.',
                )
              : t(
                  '점은 연구 평균입니다. 최대 오차를 누르면 예측이 가장 빗나간 시점으로 이동합니다.',
                  'Dots are study means. Largest miss selects the most discrepant scored draw.',
                );
      write('info', note);
      return clock;
    }
    function show(s, metric, hour, c) {
      const { row, fit, other, tables, physical, compare } = s;
      const a = fit.at(hour),
        b = other.at(hour),
        pair = s.family === 'reference';
      const pool = metric === 'deep',
        urine = metric === 'urine';
      const atEnd = Math.abs((tables ? 24 : row.through) - hour) < 1e-6;
      const value = pool ? a.amounts.deep : urine ? a.percent : tables ? a.plasma : c.pred;
      const obs = pool
        ? null
        : urine
          ? atEnd
            ? tables
              ? s.condition.measured
              : row.recovery
            : null
          : tables
            ? null
            : c.measured;
      const label = pool ? 'mg' : urine ? '%' : 'ng/mL';
      numAt('pred', t('계산', 'Model') + ' · ' + label, fmt(value, urine ? 2 : null));
      numAt('obs', measured, fmt(obs, urine ? 2 : null));
      numAt(
        'error',
        urine ? t('차이 · %p', 'Gap · pp') : t('계산 − 관측', 'Error'),
        value == null || obs == null ? '—' : signed(value - obs),
      );
      const columns = [
        t('물리 모형', 'Physical model'),
        pair ? which(s, physical) : choice,
        pair ? which(s, compare) : comp,
      ];
      const rows = [
        [vein + ' · ng/mL', fmt(a.plasma), fmt(b.plasma)],
        [deep + ' · mg', fmt(a.amounts.deep), fmt(b.amounts.deep)],
        [parent + ' · %', fmt(a.percent, 2), fmt(b.percent, 2)],
      ];
      let note = '';
      if (pair) {
        const high = Math.max(a.amounts.deep, b.amounts.deep),
          low = Math.min(a.amounts.deep, b.amounts.deep);
        if (low > 1e-6)
          note = t('느린 조직의 추정량 차이 ', 'Spread in slow mass ') + fmt(high / low, 2) + '×';
      } else if (!tables && s.split != null) {
        note =
          t('원래 비율 대비 혈장 변화 ', 'Plasma change from original split ') +
          fmt(Math.abs(a.plasma - s.baseline.plasma(hour)), 4) +
          ' ng/mL';
      } else if (tables) {
        const rate = t('신장 제거', 'Renal loss') + ' · mg/h';
        rows.push([rate, fmt(a.rate.kidney + a.rate.urine), fmt(b.rate.kidney + b.rate.urine)]);
        note =
          t('원약 그대로 배출 ', 'Unchanged ') +
          pct(fit.study.kidneySplit) +
          ' · ' +
          t('신장 대사 ', 'Renal conversion ') +
          pct(1 - fit.study.kidneySplit);
      }
      set('pair', V.table(columns, rows) + (note ? `<small class="co-note">${note}</small>` : ''));
    }
    function scores(s) {
      const { tables, benchmarks, points, worst } = s;
      write(
        'slabel',
        tables ? t('12개 조건의 오차', '12-condition error') : t('이후 혈장 농도 오차', 'Later plasma error'),
      );
      write('metricunit', 'MAE · ' + (tables ? t('%p', 'pp') : 'ng/mL'));
      const scores = tables
        ? ['all', 'first', 'steady'].map((k) => ({
            label: k === 'all' ? t('전체', 'All') : phase(k),
            current: tables[k],
            other: benchmarks[k],
          }))
        : s.scores.map((r) => ({
            ...r,
            label: '(' + r.from + ', ' + Math.min(r.to, s.row.hours.at(-1)) + '] h',
          }));
      set(
        'score',
        scores
          .map(
            ({ label, current: a, other: b }) =>
              `<div><span>${label} · ${a.n}${t('개', '')}</span><b>${comp} ${f(b.mae, 2)}</b><strong class="${a.mae > b.mae ? 'co-loss' : a.mae < b.mae ? 'co-win' : ''}">${choice} ${f(a.mae, 2)}</strong></div>`,
          )
          .join(''),
      );
      const pts = points.filter((o) => o.eligible && o.pred != null);
      const limit = Math.max(1e-7, ...pts.map((o) => Math.abs(o.pred - o.measured)));
      set(
        'errors',
        tables
          ? ''
          : pts
              .map((o) => {
                const e = o.pred - o.measured;
                return `<button type="button" data-co-hour="${o.h}" aria-label="${o.h} h · ${signed(e)}"><small>${signed(e, 1)}</small><i><b style="height:${(48 * Math.abs(e)) / limit}%;${e < 0 ? 'top:50%;background:#93bfff' : 'bottom:50%;background:#ffb67b'}"></b></i><span>${o.h}</span></button>`;
              })
              .join(''),
      );
      const scoreHeader = tables
        ? t(
            '조건별 가중치는 같습니다. 3개 연구의 반복 비교입니다.',
            'Equal weight per condition. Repeated comparisons in three studies.',
          )
        : t(
            '시간(h) · 계산 − 관측(ng/mL) · 위는 과대, 아래는 과소',
            'Hour · model − observed (ng/mL) · above is high, below is low',
          );
      write('errkey', scoreHeader);
      const spread = tables
        ? t('반복 − 첫날의 평균 변화는 관측 ', 'Mean change from first to repeated, observed ') +
          signed(changeIn(tables, 'measured')) +
          t('%p, 계산 ', ' pp, predicted ') +
          signed(changeIn(tables, 'pred')) +
          t('%p입니다.', ' pp.')
        : t('최대 절대오차 ', 'Largest miss ') +
          worst.h +
          ' h · ' +
          signed(worst.pred - worst.measured) +
          ' ng/mL. ';
      write(
        'explain',
        spread +
          (tables
            ? ''
            : s.external
              ? t(
                  '대조약의 같은 시점 관측값이 필요합니다. 대조약을 숨기면 이 방법을 사용할 수 없습니다.',
                  'This estimate needs the matched reference measurement. Hiding the reference removes this method.',
                )
              : s.origin === 24
                ? t(
                    '24시간 시험약 자료를 사용해 그 이후만 평가했습니다.',
                    'Uses the 24 h test result and scores only subsequent draws.',
                  )
                : t(
                    '같은 연구의 시점별 평균으로 계산합니다. 후기 평가는 최대 72시간까지입니다.',
                    'Scores use time-point means in this study, up to 72 h where available.',
                  )),
      );
      const stamp = s.tables
        ? t(
            '등록 백분율을 기준으로 채점했습니다. 행을 누르면 그 조건으로 돌아갑니다.',
            'Scores use registered percentages. Select a row to replay it.',
          )
        : t(
            'ng/mL · ◆ 입력 · ★ 채점 · 시간 버튼으로 이동',
            'ng/mL · ◆ input · ★ scored · choose a time to inspect',
          );
      write('measure', stamp);
      const delta = t('오차', 'Error');
      const table = tables
        ? V.table(
            [t('연구 · mg', 'Study · mg'), measured + ' %', choice + ' %', delta + t(' %p', ' pp')],
            tables.rows.map((q) => [
              `<button type="button" data-co-trial="${q.key}" data-co-phase="${q.phase}" aria-pressed="${s.key === q.key && s.phase === q.phase}">${q.study} · ${q.mg} · ${phase(q.phase)}</button>`,
              f(q.measured, 2),
              f(q.pred, 2),
              signed(q.error),
            ]),
          )
        : V.table(
            ['h', measured, choice, delta, comp, ...(s.ref ? [t('대조약', 'Ref.')] : [])],
            points.map((o) => [
              `<button type="button" data-co-sample="${o.h}">${o.h} ${o.used ? '◆' : o.eligible ? '★' : ''}</button>`,
              fmt(o.measured, 2),
              fmt(o.pred, 2),
              signed(o.pred == null ? null : o.pred - o.measured),
              fmt(o.other, 2),
              ...(s.ref ? [fmt(o.reference, 2)] : []),
            ]),
          );
      set('data', table);
      set(
        'scoreExtra',
        V.table(
          [
            tables ? t('조건', 'Phase') : 'h',
            t('평균편향', 'Bias'),
            t('배수 오차', 'Factor'),
            t('비교 배수', 'Other factor'),
          ],
          scores.map(({ label, current: a, other: b }) => [
            label,
            signed(a.bias),
            fmt(a.factor, 3),
            fmt(b.factor, 3),
          ]),
        ),
      );
    }
    function changeIn(table, k) {
      const d = (a) => table.rows.filter((r) => r.phase === a).reduce((v, r) => v + r[k], 0) / table[a].n;
      return d('steady') - d('first');
    }
    function evidence(s) {
      const { row, method, fit, other, tables, condition: q } = s;
      let check, interp, notes;
      const transition = t('신장 제거 중 원약', 'Unchanged renal share');
      if (tables) {
        const converted = t('별도 소변량에서 환산', 'From registered amount');
        check =
          V.row(t('보고 회수율', 'Reported recovery'), fmt(q.measured, 2) + '%') +
          V.row(t('계산 회수율', 'Predicted recovery'), fmt(q.pred, 2) + '%') +
          V.row(t('오차', 'Error'), signed(q.error) + t(' %p', ' pp')) +
          (q.converted == null ? '' : V.row(converted, fmt(q.converted, 2) + '%')) +
          V.row(entry, pct(q.entry)) +
          V.row(transition, pct(s.split)) +
          (s.withArea
            ? V.row('AUC ' + (s.phase === 'steady' ? 'τ' : q.whole ? '0–∞' : '0–24 h'), q.area + ' nmol·h/L')
            : '');
        interp =
          q.converted != null && Math.abs(q.converted - q.measured) > 0.1
            ? t(
                '같은 시험의 소변량과 백분율이 일치하지 않습니다. 등록된 백분율을 유지하고 환산값을 별도로 제시합니다.',
                'The registered amount implies a different percentage. The reported percentage stays in the score.',
              )
            : t(
                '등록시험 세 건에 보정 비율을 옮기자 원 모형보다 평균 오차가 커졌습니다. 반복 구간에서 특히 과소예측했습니다.',
                'The adjusted split raised average error across three trials, especially through underestimation after repeated exposure.',
              );
        notes = t(
          'AUC는 시간에 따른 혈장 농도를 적분한 값입니다. AUC를 사용하면 문맥 진입률을 비례 조절합니다. 반복은 24시간 주기 정상상태를 가정합니다. 임의 조절 결과는 탐색용입니다.',
          'AUC integrates plasma concentration over time. Reported AUC rescales portal entry. Repeated exposure assumes a 24 h periodic steady state. Custom values are exploratory.',
        );
      } else if (s.family === 'reference') {
        const at24 = fit.at(24),
          alt = other.at(24);
        check =
          V.row(
            t('저장량 비율 · 24 h', 'Slow mass ratio · 24 h'),
            f(Math.max(at24.amounts.deep / alt.amounts.deep, alt.amounts.deep / at24.amounts.deep), 2) + '×',
          ) +
          V.row(
            t('소변 원약 상대 차이', 'Relative urinary gap'),
            f((100 * Math.abs(at24.percent - alt.percent)) / Math.min(at24.percent, alt.percent), 2) + '%',
          ) +
          V.row(t('모형 초기값', 'Fit starts'), s.physical + (s.external ? ' / ' + s.start[1] : '')) +
          V.row(t('검증 시점', 'Scoring window'), '(' + s.origin + ', ' + s.end + '] h');
        interp = t(
          '같은 초기 혈장값에서 출발해도 조직에 남는 양이 크게 달라집니다. A와 B는 두 최적화 초기값에서 얻은 해입니다. 이 시험에는 조직과 소변 측정값이 없습니다.',
          'The same early plasma data permit very different retained amounts. A and B are solutions from two optimization starts. These studies lack tissue and urine measurements.',
        );
        notes = s.external
          ? t(
              '가중 보정은 시험약 모형값에 (대조약 관측값 / 대조약 모형값)의 가중 거듭제곱을 곱합니다. 학습 가중치는 별도 5일째 병용 연구 세 건에서 추정했습니다. 비율법은 초기 또는 24시간 시험약과 대조약의 비로 대조약 관측값 크기를 조절합니다.',
              'Weighting multiplies the test fit by (reference mean / reference fit) raised to a power learned from three fifth-day studies or fixed in advance. Scaling multiplies the measured reference by an early or 24 h test-to-reference ratio.',
            )
          : t(
              '물리 모형은 1·2시간 시험약 값에서 출발합니다. 24시간 값으로 경로를 고르면 그 이후만 채점합니다. 외삽은 12시간에서 24시간까지의 감소율이 이어진다고 가정합니다.',
              'Physical paths use the 1 and 2 h test means. Selecting a path at 24 h restricts scoring to later times. Extrapolation carries forward the decline from 12 to 24 h.',
            );
      } else {
        check =
          V.row(entry, pct(fit.p.entry)) +
          V.row(t('교환 속도 배수', 'Exchange multiplier'), f(fit.study.conductance, 3) + '×') +
          V.row(transition, pct(fit.study.kidneySplit));
        if (row.through) {
          const pred = fit.at(row.through).percent;
          check +=
            V.row(parent + ' · ' + row.through + ' h · n = ' + row.urineN, fmt(row.recovery, 2) + '%') +
            V.row(t('물리 모형', 'Physical model'), fmt(pred, 2) + '%') +
            V.row(t('회수율 오차', 'Recovery error'), signed(pred - row.recovery) + t(' %p', ' pp'));
        }
        interp = row.through
          ? t(
              'F는 양방향 교환을 함께 조절해 후기 혈장 오차를 줄였지만 24시간 기준을 근소하게 벗어났습니다. 직접 비교는 6시간 값만 맞춘 경우도 포함합니다.',
              'F changes both exchange rates. Across studies it reduced late error but narrowly missed the day criterion. Include the simple 6 h scale in comparisons.',
            )
          : t(
              '제형 시험에 적용한 사후 비교입니다. 이 시험에는 소변 관측값이 없습니다.',
              'Post-hoc comparison in a formulation study. No urinary measurement was available.',
            );
        notes =
          t(
            'D는 1·2·6시간에 직접 맞춥니다. E와 F는 같은 세 시점을 쓴 경험 모형에서 물리 경로를 추정합니다. F의 교환 계수는 평형 분배비를 유지합니다. 모든 방법은 6시간 초과부터 평가합니다.',
            'D fits the 1, 2 and 6 h means directly. E and F fit an empirical forecast from the same inputs. The extra exchange parameter in F preserves the equilibrium ratio. All methods are scored after 6 h.',
          ) +
          (row.through && !s.projection && Object.hasOwn(row.held, method)
            ? t(
                ' 타 연구 보정은 해당 연구 전체를 제외하고 추정한 값입니다.',
                ' The adjusted renal split excludes the entire displayed study.',
              )
            : '');
      }
      write('interpret', interp);
      write(
        'caution',
        t(
          '공개된 집단 요약값으로 수행한 후향 분석입니다. 개인의 반응이나 임상적 안전성은 알 수 없습니다.',
          'Retrospective analysis of group summaries. Individual responses and clinical safety remain unknown.',
        ),
      );
      set('check', check);
      set(
        'assume',
        `<p>${notes}</p><p>${t(
          '31개 상태에서 원약과 대사체의 이동을 계산합니다. 배수 오차는 절대 로그비 평균의 지수입니다. 1에 가까울수록 좋습니다.',
          'The 31 states track parent and metabolite transfers. The factor is exp(mean absolute log ratio). One is optimal.',
        )}</p><small>${D.source}</small>`,
      );
    }
    return {
      has,
      run: engine.run,
      clear: engine.clear,
      toggle,
      configure,
      graph,
      show,
      selectMethod,
      selectCase,
    };
  }
  S.ExposureValidationUI = Object.freeze({ create, nav, controls });
})(globalThis.HWMStudio);
