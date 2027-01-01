/* Inspect published group curves, contrasting level errors with paired
 * differences and checking an independent late-sample update. */
(function (S) {
  'use strict';
  const A = S.ExposureAudit,
    G = S.ExposureGraph;
  const { legend, row, table } = S.ExposureView;
  function create({
    t,
    write,
    html,
    node,
    title,
    headings,
    triple,
    bars,
    graph,
    timeline,
    choice,
    descriptions,
    signed,
    fmt,
    press,
  }) {
    const unit = 'mg/dL',
      minutes = t('분', ' min'),
      observed = t('관측', 'Observed'),
      estimate = t('예측', 'Forecast'),
      error = t('오차', 'Error');
    const names = {
      change: {
        met: t('메트포르민 · 24주', 'Metformin · 24 wk'),
        imeg: t('이메글리민 · 24주', 'Imeglimin · 24 wk'),
        glic_control: t('글리클라지드 · 방문', 'Gliclazide · visits'),
        cd: t('표준 식단 · 6주', 'Conventional diet · 6 wk'),
        crhp: t('탄수화물 감소 · 6주', 'Reduced carbohydrate · 6 wk'),
      },
      update: {
        carrier: t('TBC1D4 · 변이 보유군', 'TBC1D4 · carriers'),
        control: t('TBC1D4 · 대조군', 'TBC1D4 · controls'),
        active: t('목시플록사신', 'Moxifloxacin'),
        placebo: t('목시플록사신 · 위약', 'Moxifloxacin · placebo'),
        all: t('증상 연구 · 전체', 'Symptom study · all'),
        cc: 'TCF7L2 · CC',
        tt_tc: 'TCF7L2 · TT/TC',
        ee: 'Kir6.2 · E/E',
        kk: 'Kir6.2 · K/K',
      },
    };
    const labels = {
      damped: t('감쇠 복귀', 'Damped return'),
      secant: t('두 점 기울기', 'Secant'),
      quadratic: t('세 점 기울기', 'Quadratic'),
      straight: t('공복까지 직선', 'Line to fasting'),
      slope: t('기울기 유지', 'Last slope'),
      offset: t('150분 보정', '150 min update'),
      restart: t('직선 다시 맞춤', 'Refit line'),
      ridge: t('학습한 보정', 'Learned gain'),
      half: t('50% 반영', '50% shift'),
      extra: t('125% 반영', '125% shift'),
      scaled: t('상승 폭 반영', 'Scaled gain'),
      custom: t('직접 조절', 'Your setting'),
    };
    const origin = {
      japan: 'Usui · 2025',
      dundee: 'Cordiner · 2021',
      diet: 'Thomsen · 2022',
      muscle: 'Kristensen · 2024',
      moxi: 'Juhl · 2023',
      symptoms: 'Mizoguchi · 2025',
      tcf: 'Villareal · 2010',
      kir: 'Villareal · 2009',
    };
    const axis = { unit: 'min', suffix: '' };
    const sample = (t, y, known, color) => ({ t, y, known, color });
    const unit3 = [unit, unit, unit];
    const scored = (v, j, m) => (j < 0 ? '—' : signed(v.scores[m].errors[j]));
    const reading = (v, j, m) => [fmt(v.y[j]), fmt(v.paths[m][j]), scored(v, j, m)];
    const jumpTable = (v, times, cut, m) =>
      table(
        [t('분', 'min'), observed, estimate, error],
        times.slice(cut + 1).map((time, j) => [choice(cut + j + 1, time), ...reading(v, cut + j + 1, m)]),
      );
    const bar = (label, n, max) =>
      `<div class="xp-y-vector"><span>${label}</span><i><b style="--begin:${50 + (Math.min(n, 0) * 50) / max}%;--length:${(Math.abs(n) * 50) / max}%;--color:${G.palette[n < 0 ? 4 : 0]}"></b></i><strong>${signed(n)}</strong></div>`;
    const pairTags = (z) =>
      z.study === 'dundee'
        ? [t('투약', 'Active'), t('대조', 'Control')]
        : [z.study === 'japan' ? t('24주', 'Wk 24') : t('6주', 'Wk 6'), t('시작', 'Baseline')];
    const difference = t('차이', 'Difference');
    let frozen;
    const bank = (mode, gain) => (mode === 'change' ? (frozen ??= A.changes()) : A.updates(gain));
    const fixedOrder = [
      'damped',
      'straight',
      'hold',
      'gamma',
      'equal',
      'mixture',
      'gamma_delay',
      'sustained',
      'sustained_delay',
      'slope',
      'secant',
      'quadratic',
    ];
    function setup(collection, z, m, i, view, label) {
      const { mode, times, cut, summary } = collection;
      const update = mode === 'update';
      const selectors = update ? Object.keys(z.paths) : fixedOrder;
      timeline(Object.fromEntries(times.map((n, j) => [j, n])));
      const originTime = times[cut];
      const group = origin[z.study] + ' · ' + names[mode][z.name];
      if (update) {
        title(t('150분 혈당을 한 번 더 알면', 'One more reading at 150 min'), group);
        headings(
          t('두 시점에서 확인한 오차', 'Errors at the next two readings'),
          t('예측별 평균 절대오차', 'Mean absolute error'),
          unit,
        );
        const opponent = m === 'straight' ? 'offset' : 'straight';
        const past = m === 'offset' ? times.map((_, j) => A.history(z, j)) : null;
        const band = past
          ? { low: past.map((v) => v?.[0] ?? null), high: past.map((v) => v?.[1] ?? null) }
          : null;
        const marks = times.map((t, j) => sample(t, z.y[j], j <= cut, j <= cut ? 2 : 1));
        const line = (method, c) => ({
          y: z.paths[method],
          label: label(method),
          c,
          dash: c !== 0,
          points: true,
        });
        graph.set(
          {
            hours: times,
            lines: [line(m, 0), line(opponent, 3)],
            marks,
            ref: z.y[0],
            band,
            axis: { ...axis, ticks: times, small: times },
            origin: originTime,
            residuals: true,
            snap: true,
            tight: true,
          },
          i,
        );
        html(
          'legend',
          legend([
            [0, label(m)],
            [3, label(opponent)],
            [2, t('초기값', 'Early')],
            [1, observed],
          ]) +
            `<small>${t('포도당 75 g 섭취 후 경과 시간(분) · 가로 점선은 공복값', 'Minutes from 75 g glucose · horizontal line at fasting')}${past ? t(' · 녹색 띠는 이전 18개 곡선의 오차 범위', ' · teal band shows past errors on 18 curves') : ''}</small>`,
        );
        const gain = {
          straight: 0,
          half: 0.5,
          extra: 1.25,
          offset: 1,
          custom: collection.gain,
          scaled: Math.max(0, Math.min(1, (z.y[1] - z.y[0]) / 100)),
        }[m];
        const val = Number.isFinite(gain) ? Math.round(gain * 100) + '%' : '—';
        node('gain').value = Math.round((gain ?? 1) * 100);
        node('gain').setAttribute(
          'aria-valuetext',
          val === '—' ? t('고정 비율을 사용하지 않는 모형', 'No constant weight for this method') : val,
        );
        write('gain-val', val);
        write(
          'gain-help',
          m === 'custom'
            ? t(
                '직접 조절한 비율은 연구 5편에 똑같이 적용됩니다. 결과를 본 뒤 바꾼 값입니다.',
                'Your exploratory setting applies to all five studies after seeing the results.',
              )
            : (m === 'ridge'
                ? t(
                    '학습값은 180분에 111%, 240분에 99.9%입니다. ',
                    'Learned weights are 111% at 180 and 99.9% at 240 min. ',
                  )
                : val === '—'
                  ? t('이 모형은 고정 비율을 쓰지 않습니다. ', 'This method has no fixed shift. ')
                  : '') +
                t(
                  '슬라이더를 움직이면 150분 관측과 기존 직선의 차이를 원하는 비율만큼 반영합니다.',
                  'Move the slider to shift the line by a fraction of the 150 min miss.',
                ),
        );
        html('result', jumpTable(z, times, cut, m));
        bars(
          selectors.map((k) => [k, [z.scores[k].mae, summary[k]]]),
          [t('선택 집단', 'Selected'), t('연구 5편', '5 studies')],
        );
        write(
          'notes',
          t(
            '150분 값을 반영해 180·240분을 예측했습니다. 연구마다 같은 가중치를 줬습니다. 학습한 보정의 계수는 다른 다섯 연구에서 정했습니다.',
            'Both targets are scored with equal weights per study. The learned gain uses five different papers.',
          ),
        );
        descriptions(
          t(
            '기존 직선은 120분부터 240분에 공복값으로 돌아옵니다. 150분 보정은 같은 기울기를 유지하며 새 관측점을 통과합니다. 아래로도 움직일 수 있습니다.',
            'The original line returns to fasting at 240 min. The updated line keeps that slope and passes through the 150 min reading. It can cross below fasting.',
          ),
          t(
            '과거 오차 띠는 다른 18개 곡선에서 각 시점의 예측 오차 최댓값과 최솟값을 뺀 범위입니다. 확률을 나타내지 않습니다. 선은 측정 시점을 연결하며 중간값은 관측되지 않았습니다.',
            'The historical band subtracts the largest and smallest development errors at each time. It has no assigned probability. Lines connect sample times only.',
          ),
          t(
            '공복과 120·150분 혈당이 필요합니다. 개인 위험, 투약 효과와 저혈당을 판정할 수 없습니다. 약물 연구에서는 두 방문 모두 아세트아미노펜을 함께 사용했습니다.',
            'The update uses fasting, 120 and 150 min glucose. It cannot identify individual risk, treatment effects or hypoglycemia. Both drug-study visits included acetaminophen.',
          ),
        );
      } else {
        const tags = pairTags(z);
        const isDelta = view === 'gap';
        press('y-depict', view);
        title(t('두 예측이 함께 빗나갈 때', 'When two forecasts miss together'), group);
        headings(
          t('두 오차를 빼면', 'Subtracting the errors'),
          t('전체 평균 절대오차', 'Mean absolute error'),
          unit,
        );
        const item = isDelta ? [z] : z.parts;
        const labelAt = (j) => (isDelta ? difference : tags[j]);
        const lines = item.map((v, j) => ({
          y: v.paths[m],
          label: labelAt(j),
          c: j ? 3 : 0,
          dash: j === 1,
          points: true,
        }));
        const marks = item.flatMap((v, n) =>
          times.map((t, j) => sample(t, v.y[j], j <= cut, isDelta ? 1 : n ? 3 : 0)),
        );
        graph.set(
          {
            hours: times,
            lines,
            marks,
            origin: originTime,
            tight: true,
            axis: { ...axis, ticks: times, small: [0, 60, 120, 180, 240] },
            ref: isDelta ? 0 : null,
            residuals: isDelta,
            snap: true,
          },
          i,
        );
        html(
          'legend',
          legend(
            isDelta
              ? [
                  [0, label(m)],
                  [1, t('관측 차이', 'Observed gap')],
                ]
              : [
                  [0, tags[0]],
                  [3, tags[1]],
                ],
          ) +
            `<small>${t('경과 시간(분) · ◆ 초기 관측 · ○ 후기 관측 · 선은 모형값을 연결', 'Minutes · ◆ early readings · ○ held readings · lines join forecasts')}</small>`,
        );
        const pair = z.study === 'japan' ? 'imeg_met' : z.study === 'diet' ? 'crhp_cd' : null;
        const v = pair ? collection.parallel[pair] : null;
        html(
          'result',
          jumpTable(z, times, cut, m) +
            `<div class="xp-y-bias">${row(t('선택한 차이의 평균 절대오차', 'Selected change MAE'), fmt(z.scores[m].mae, 2) + ' ' + unit)}</div>`,
        );
        bars(
          selectors.map((k) => [k, [summary.level[k], summary.change[k]]]),
          [t('혈당값', 'Levels'), t('전후 차이', 'Changes')],
        );
        write(
          'notes',
          t(
            '세 연구를 똑같이 가중했습니다. 혈당값은 12개 곡선, 전후 차이는 다섯 쌍입니다. 12주 중간 방문은 혈당값에만 포함합니다.',
            'Three papers have equal weight. Levels cover 12 curves including interim visits. Changes cover five pairs of final and initial visits.',
          ),
        );
        descriptions(
          t(
            '전후 차이는 마지막 방문에서 첫 방문의 값을 뺍니다. 글리클라지드는 투약 방문에서 대조 방문을 뺍니다. 각 시점에서 차이의 오차는 두 예측 오차를 뺀 값입니다.',
            'Subtract baseline from the final visit, or control from the gliclazide visit. The error on this difference is the difference of the errors.',
          ),
          t(
            '각 방문의 공복부터 120분까지 혈당으로 이후 세 시점을 예측합니다. 감쇠 복귀는 혈당과 최근 기울기를 이용합니다. 개별 성분의 작용은 식별하지 못합니다.',
            'Each visit uses its own readings through 120 min. The damped model uses the level and recent slope. The curves cannot identify the actions of individual compounds.',
          ),
          v
            ? (pair === 'imeg_met'
                ? t('이메글리민 변화 − 메트포르민 변화', 'Imeglimin change − metformin change')
                : t(
                    '탄수화물 감소 식단 변화 − 표준 식단 변화',
                    'Reduced-carbohydrate change − conventional change',
                  )) +
                ' · ' +
                t('평균 절대오차 ', 'MAE ') +
                fmt(v.scores[m].mae, 2) +
                ' ' +
                unit +
                '.'
            : t(
                '글리클라지드 연구는 대조 방문이 먼저였습니다. 순서 효과를 분리하지 못합니다.',
                'The control visit always came first. Visit order can affect this comparison.',
              ),
        );
      }
      return selectors;
    }
    function readChange(z, m, i, late) {
      const [after, before] = z.parts,
        tags = pairTags(z);
      const value = (v) => [fmt(v.y[i]), late ? fmt(v.paths[m][i]) : '—', scored(v, i, m)];
      const cols = [t('조건', 'Condition'), observed, estimate, error];
      const delta = late ? z.scores[m].errors[i] : null;
      const e = after.scores[m].errors[i],
        b = before.scores[m].errors[i];
      const wide = Math.max(1, Math.abs(e), Math.abs(b), Math.abs(delta));
      const same = late && e * b > 0;
      const equation = late ? `${signed(e, 2)} − (${signed(b, 2)}) ≈ ${signed(delta, 2)} ${unit}` : '';
      triple(signed(z.y[i]), late ? signed(z.paths[m][i]) : '—', signed(delta), unit3, [
        t('관측 차이', 'Observed gap'),
        t('예측 차이', 'Predicted gap'),
        t('차이의 오차', 'Gap error'),
      ]);
      const rows = z.parts.map((v, j) => [tags[j], ...value(v)]);
      html(
        'detail',
        table(cols, rows) +
          (late
            ? `<div class="xp-y-vectors">${bar(tags[0], e, wide)}${bar(tags[1], b, wide)}${bar(difference, delta, wide)}</div>`
            : ''),
      );
      write(
        'message',
        !late
          ? t('초기값을 사용해 각 조건을 따로 계산합니다.', 'Each visit is conditioned separately.')
          : equation +
              ' · ' +
              (same
                ? t(
                    '두 예측이 같은 방향으로 빗나가서 오차가 일부 상쇄됩니다.',
                    'Both forecasts miss in the same direction. Their errors partly cancel.',
                  )
                : t(
                    '두 오차의 부호가 다르거나 한쪽이 0입니다. 오차가 상쇄되지 않습니다.',
                    'The errors have opposite signs or one is zero. There is no cancellation.',
                  )),
      );
      html(
        'caption',
        `<small>${tags[0]} − ${tags[1]} · ${t('집단 변화량으로 치료 효과를 판정할 수 없습니다.', 'A difference of group summaries cannot establish a treatment effect.')}</small>`,
      );
    }

    function readUpdate(collection, z, m, i, late) {
      const primary = m === 'offset';
      const e = z.scores[m].errors[i],
        ref = z.scores.straight.errors[i];
      triple(fmt(z.y[i]), late ? fmt(z.paths[m][i]) : '—', signed(e), unit3, [observed, estimate, error]);
      const delta = z.delta;
      let info =
        row(t('공복 혈당', 'Fasting'), fmt(z.y[0]) + ' ' + unit) +
        row(t('150분 관측 − 기존 직선', '150 min reading − first line'), signed(delta) + ' ' + unit);
      if (late) {
        const diff = Math.abs(ref) - Math.abs(e);
        info += row(t('기존 직선의 오차', 'Original line error'), signed(ref) + ' ' + unit);
        if (m !== 'straight')
          info += row(t('직선 대비 절대오차 감소', 'Reduction vs line'), signed(diff) + ' ' + unit);
        if (z.study === 'moxi') {
          const { active, placebo } = collection.groups;
          const observedGap = active.y[i] - placebo.y[i];
          const modelGap = active.paths[m][i] - placebo.paths[m][i];
          info +=
            row(
              t('투약 − 위약 · 관측', 'Active − placebo · observed'),
              signed(observedGap, 2) + ' ±' + fmt(2 * z.margin, 2),
            ) + row(t('투약 − 위약 · 예측', 'Active − placebo · forecast'), signed(modelGap, 2));
        }
      }
      html('detail', info);
      const band = late && primary ? A.history(z, i) : null;
      const caption = band
        ? t('과거 오차를 적용한 범위 ', 'Past misses applied here ') +
          fmt(band[0]) +
          '–' +
          fmt(band[1]) +
          ' ' +
          unit +
          (z.y[i] < band[0] || z.y[i] > band[1]
            ? t(' · 관측값이 범위 밖에 있습니다.', ' · The observation lies outside.')
            : t(' · 확률 구간이 아닙니다.', ' · No assigned coverage.'))
        : t(
            '선은 시점 사이를 잇습니다. 채혈하지 않은 시점의 수치는 표시하지 않습니다.',
            'Lines connect readings. Only sampled times have values.',
          );
      html('caption', `<small>${caption}</small>`);
      const message = !late
        ? t(
            '180분과 240분의 관측은 예측한 뒤에 대조합니다.',
            'Readings at 180 and 240 min are reserved for scoring.',
          )
        : z.study === 'moxi'
          ? t(
              '±는 그림을 읽을 때 생길 수 있는 차이입니다. 투약과 위약 중 어느 쪽이 더 높은지 가리기 어렵습니다.',
              'The ± shows graph-reading sensitivity. It spans both directions of the drug comparison.',
            )
          : z.y[i] < 70 && z.paths[m][i] >= 70
            ? t(
                '관측은 70 미만이지만 예측은 그 이상입니다. 이 모형은 저혈당 감지에 사용할 수 없습니다.',
                'The group reading was below 70 mg/dL and the forecast missed it. This model cannot detect hypoglycemia.',
              )
            : z.paths[m][i] < 70
              ? t(
                  '낮은 예측을 보정 없이 표시했습니다. 개인의 저혈당 여부를 판단할 수 없습니다.',
                  'Low estimates are shown without clipping. They cannot classify individual hypoglycemia.',
                )
              : z.study === 'muscle'
                ? t(
                    '이 실험에서 혈당이 가파르게 하락했습니다. 기울기를 고정하면 이런 변화를 놓칠 수 있습니다.',
                    'The rapid decline in this study tests the fixed-slope assumption.',
                  )
                : t(
                    '같은 연구 안에서도 시각에 따라 오차의 크기와 방향이 다릅니다.',
                    'Error size and direction can change within a study.',
                  );
      write('message', message);
    }
    function read(collection, z, m, i) {
      const late = i > collection.cut;
      write(
        'time',
        collection.times[i] +
          minutes +
          ' · ' +
          (collection.mode === 'change' ? t('전후 차이', 'Change') : t('혈당', 'Glucose')),
      );
      write('role', late ? t('예측 검증', 'Test') : t('초기 구간', 'Early'));
      if (collection.mode === 'change') readChange(z, m, i, late);
      else readUpdate(collection, z, m, i, late);
    }
    return { labels, names, setup, read, bank };
  }
  S.ExposureAuditUI = Object.freeze({ create });
})(globalThis.HWMStudio);
