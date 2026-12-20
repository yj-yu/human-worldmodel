/* Cross-sectional exam data stay outside the minute clock and user profile.
 * See tools/evidence/PHENOAGE.md. Show coefficient sensitivity only, never a personal risk. */
(function (S) {
  'use strict';
  const names = [
    ['albumin_g_l', '알부민', 'Albumin', 'g/L', 1, -0.0336],
    ['creatinine_mg_dl', '크레아티닌', 'Creatinine', 'mg/dL', 0.01, 0.0095 * 88.4017],
    ['glucose_mg_dl', '포도당', 'Glucose', 'mg/dL', 1, 0.1953 / 18.0182],
    ['crp_mg_l', 'C반응 단백', 'CRP', 'mg/L', 0.01, 0.0954],
    ['lymphocytes_pct', '림프구', 'Lymphocytes', '%', 0.1, -0.012],
    ['mcv_fl', '평균 적혈구 용적', 'Cell volume', 'fL', 0.1, 0.0268],
    ['rdw_pct', '적혈구 분포 폭', 'RDW', '%', 0.01, 0.3306],
    ['alp_u_l', '알칼리 인산분해효소', 'ALP', 'U/L', 1, 0.00188],
    ['wbc_10e9_l', '백혈구 수', 'White cells', '10⁹/L', 0.1, 0.0554],
  ];
  // The full range of every slider is inside the bounds used by the Python scorer.
  // With age fixed, the intercept and common Gompertz terms cancel exactly.
  function change(i, x, ref) {
    if (!names[i] || !(x > 0 && ref > 0 && Number.isFinite(x + ref)))
      throw new RangeError('Invalid coefficient input');
    return (names[i][5] * (i === 3 ? Math.log(x / ref) : x - ref)) / 0.090165;
  }
  const format = (v, n = 2) =>
    Math.abs(v) < 0.5 * 10 ** -n ? (0).toFixed(n) : (v > 0 ? '+' : '') + v.toFixed(n).replace('-', '−');
  const frac = (v) => (100 * v).toFixed(2) + '%';
  const period = (d) => (d.cycle === 'L' ? '2021–23' : '2007–08');
  function create({ l, chip, label, table, stats }) {
    const { t } = l,
      { btn, icon } = S.WorldView;
    const count = (n) => n.toLocaleString(l.ko ? 'ko-KR' : 'en-US');
    let cycle = 'L',
      fasting = true,
      band = 1,
      mode = 'adjust',
      inclusive = true;
    const find = (year = mode === 'follow' ? 'E' : cycle) =>
      S.AgeStudy.find((d) => d.cycle === year && d.fasting === fasting);
    const sample = () => find(cycle).groups[band];
    const medians = () =>
      sample()
        .markers.slice(1)
        .map((q) => q[2]);
    let x = medians();
    const deltas = () => x.map((v, i) => change(i, v, sample().markers[i + 1][2]));
    const delta = () => deltas().reduce((a, b) => a + b, 0);
    const rowTitle = (i) => (i === 3 && cycle === 'L' ? 'hs-CRP' : t(names[i][1], names[i][2]));
    const year = t('년', ' yr');
    const pick = (id, title, on) => chip('exam-' + id, title, on);
    const chips = (items) => `<div class="w-study-switch">${items.join('')}</div>`;
    const bandTitle = (g) => g.lo + '–' + (g.lo + 19) + t('세', '');
    function filters() {
      const d = find(),
        outcome = mode === 'follow';
      return `<div class="ex-tabs">${chips([
        pick('adjust', t('수치 실험', 'Try values'), mode === 'adjust'),
        pick('distribution', t('집단 분포', 'Population'), mode === 'distribution'),
        pick('follow', t('10년 추적', '10-year study'), outcome),
      ])}${chips([
        pick('plasma', t('공복 혈장', 'Fasting plasma'), fasting),
        pick('serum', t('혈청', 'Serum'), !fasting),
      ])}</div>
      <div class="ex-controls">${
        outcome
          ? chips([
              pick('through', t('120개월 포함', 'Through month 120'), inclusive),
              pick('before', t('120개월 미만', 'Before month 120'), !inclusive),
            ])
          : chips(['L', 'E'].map((c) => pick(c, period({ cycle: c }), cycle === c))) +
            chips(d.groups.map((g, i) => pick('band-' + i, bandTitle(g), band === i)))
      }</div>`;
    }
    function track(i, q) {
      const [lo, q1, mid, q3, hi] = q;
      const v = x[i],
        u = names[i][3],
        step = names[i][4];
      const at = (n) => ((100 * (n - lo)) / (hi - lo)).toFixed(4) + '%';
      return `<div class="ex-track" style="--ex-l:${at(q1)};--ex-r:${at(q3)};--ex-m:${at(mid)}">
      <span aria-hidden="true"><i></i></span>
      <input type="range" min="${lo}" max="${hi}" step="${step}" value="${v}" id="w-exam-${i}" data-exam="${i}" aria-label="${rowTitle(i)} · ${u}" aria-valuetext="${v} ${u}"></div>`;
    }
    function adjust() {
      const m = sample().markers,
        example = t('장비 변경 예시', 'Assay example');
      return `<div class="ex-result">
        <div><small>${t('가상 조합 · 중앙값 기준', 'Synthetic vs medians')}</small>
        <strong id="w-exam-sum" aria-live="polite">${format(delta())}${year}</strong></div>
        <div class="ex-actions">${btn('study-exam-shift', t('다른 값을 중앙값에 놓고 RDW만 0.71%p 높이기', 'Set RDW 0.71 percentage points above median and reset other values'), example + ' <b>RDW +0.71%p</b>', 'w-inline')}${btn('study-exam-reset', t('중앙값으로 초기화', 'Restore medians'), icon('reset', 15) + t('초기화', 'Reset'), 'w-inline')}</div>
      </div>
      <small>${t('나이를 고정하고 지표를 움직여 점수 변화를 봅니다.', 'Hold age fixed and move a marker to see the score change.')} ${t('실제 나이나 수명을 추정하지 않습니다.', 'No personal age or lifespan estimate.')}</small>
      <div class="ex-ranges">
        <div class="ex-row ex-key"><span>${t('검사 항목', 'Marker')}</span><span>P10 <b>P25–75</b> P90</span><span>${t('설정값', 'Value')}</span><span>Δ ${t('점수', 'score')}</span></div>
        ${names
          .map(
            (a, i) => `<div class="ex-row">
          <label for="w-exam-${i}">${rowTitle(i)} <small>${a[3]}</small></label>
          ${track(i, m[i + 1])}
          <output for="w-exam-${i}">${x[i]}</output>
          <b>${format(change(i, x[i], m[i + 1][2]))}</b>
        </div>`,
          )
          .join('')}
      </div>
      <small>${t('눈금은 항목별 중앙값, 굵은 구간은 가운데 50%입니다. 연령대나 자료를 바꾸면 초기화됩니다.', 'Ticks mark medians and bands show the middle 50%. Changing the sample resets the values.')}</small>
      <p class="ex-note">${t('CDC가 혈구 분석기 교체 전후에 기록한 RDW 평균 차이는 0.71%p입니다. 식에 대입하면 2.60년 차이가 납니다. 장비 보정값으로 쓸 수 없습니다.', 'CDC reported a 0.71 percentage point RDW difference around a change of blood analyzer. That alone shifts the score by 2.60 years. It cannot serve as an instrument correction.')}</p>`;
    }
    function distribution() {
      const g = sample(),
        d = find();
      return `<div class="ex-dist">
       ${stats([
         [t('검진 나이 중앙값', 'Median age'), g.markers[0][2] + t('세', ' yr')],
         [t('점수 중앙값', 'Median score'), g.score[1].toFixed(1)],
         [t('점수−나이 중앙값', 'Median gap'), format(g.gap[1], 1)],
       ])}
       <p>${t('같은 연령대 안에서 측정값을 낮은 순으로 나열한 백분위입니다. 진단 기준이 아닙니다.', 'Weighted percentiles within this age band. They do not define diagnostic thresholds.')}</p>
       ${table(
         [t('검사 · 단위', 'Marker · unit'), 'P10', 'P50', 'P90'],
         [
           [t('점수', 'Score'), ...g.score.map((v) => v.toFixed(1))],
           [t('점수−나이', 'Gap'), ...g.gap.map((v) => format(v, 1))],
           ...names.map((a, i) => [
             rowTitle(i) + ' <small>' + a[3] + '</small>',
             ...[0, 2, 4].map((k) => g.markers[i + 1][k]),
           ]),
         ],
       )}
       <small>${t('개인별 점수를 계산한 후 중앙값을 구했습니다. 각 검사의 중앙값을 모은 가상 조합과 다를 수 있습니다.', 'Scores were computed before taking the median. A vector of marker medians can yield a different score.')}</small>
       <details><summary>${t('논문별 계산식 차이', 'Sensitivity to published constants')} · n=${count(d.n)}</summary>
       <p>${t('20–79세 전체에서 현재 식과의 절대 차이입니다. Liu 정정문의 연 단위 변환 상수도 함께 바꿨습니다.', 'Absolute differences from the implementation in all adults aged 20–79. The Liu comparison includes its printed conversion to years.')}</p>
       ${table(
         [t('대안', 'Variant'), t('가중 평균', 'Mean'), 'P95'],
         ['levine', 'liu', 'open'].map((k, i) => [
           [t('Levine 표 S1', 'Levine S1'), t('Liu 정정문', 'Liu correction'), t('입력 제한 해제', 'No bounds')][
             i
           ],
           ...d.sensitivity[k].map((v) => v.toFixed(3)),
         ]),
       )}</details>
       </div>`;
    }
    function follow() {
      const study = find(),
        v = study[inclusive ? 'inclusive' : 'strict'];
      const fmt = (n, d) => n.toFixed(d);
      const base = t('나이만', 'Age'),
        full = t('나이와 9항목', 'Age + 9');
      const ci = (r, n) => format(r[0], n) + ' <small>[' + format(r[1], n) + ', ' + format(r[2], n) + ']</small>';
      return `<div class="ex-dist">
      <p>${t('2007–08년 같은 검진자에게 두 식을 적용해 모든 원인에 의한 사망 기록과 비교했습니다. 원 논문 검증 기간과 겹칩니다.', 'Both equations were checked against all-cause mortality for the same 2007–08 participants. This cycle overlaps the original validation period.')}</p>
      ${stats([
        [t('추적 인원', 'Followed'), count(v.n)],
        [t('사망 건수', 'Deaths'), count(v.events)],
        [t('가중 관찰률', 'Weighted rate'), frac(v.observed)],
      ])}
      ${table(
        [t('입력', 'Inputs'), t('평균 예측률', 'Mean risk'), 'Brier ↓', 'AUC ↑'],
        [v.age, v.panel].map((a, i) => [i ? full : base, frac(a[0]), fmt(a[1], 5), fmt(a[2], 4)]),
      )}
      <div class="ex-interval"><b>${t('두 식의 차이와 95% 신뢰구간', 'Paired difference and 95% CI')}</b>
      <span>Δ AUC <strong>${ci(v.auc, 4)}</strong></span><span>Δ Brier <strong>${ci(v.brier, 5)}</strong></span></div>
      <p>${t('혈액 지표를 더하면 순위를 구분하는 AUC가 높아지고 평균 제곱오차인 Brier가 낮아졌습니다. 하지만 평균 사망률은 관찰값보다 더 낮게 추정했습니다.', 'With blood markers, AUC rose and mean squared error (Brier) fell. The average estimate of mortality, however, fell further below the observed rate.')}</p>
      <p class="ex-note">${t('두 식 모두 개인의 위험을 평가할 수 없습니다. 2021–23년 검진자의 10년 결과는 비교하지 않았습니다.', 'Neither equation is suitable for individual risk assessment. The 2021–23 exams have no ten-year comparison here.')}</p>
      <small>${t('미국 20–79세 · 표본 설계를 반영한 잭나이프 근사, 자유도 16. 공개 추적 기간에는 일부 변형이 있습니다.', 'US ages 20–79 · survey jackknife, 16 df. Some public follow-up times are perturbed.')} CDC/NCHS · ${t('2019 사망 연계자료', '2019 Linked Mortality Files')}</small></div>`;
    }
    function html() {
      const g = sample(),
        d = find(),
        outcome = mode === 'follow';
      const source =
        'NHANES ' + period(d) + ' · ' + (outcome ? '20–79' + t('세', '') : bandTitle(g) + ' · n=' + count(g.n));
      return `<div class="w-exam">${label(t('검진 지표', 'Exam markers') + ' · PhenoAge', source)}
      ${filters()}
      ${!fasting ? `<small class="ex-warn">${t('일반 혈청 포도당에는 비공복 측정이 포함됩니다. 공복 기준을 적용할 수 없습니다.', 'Serum glucose includes nonfasting samples. Fasting references do not apply.')}</small>` : ''}
      ${outcome ? follow() : mode === 'adjust' ? adjust() : distribution()}
      <small>${t('분 단위 모의값과 분리한 미국 조사 통계입니다. 장비와 표본이 달라 시기별 차이를 노화로 해석할 수 없습니다.', 'US survey summaries are separate from the simulation clock. Assays and samples differ across cycles. Do not read their differences as aging.')}</small>
      <small>CDC/NCHS · ${fasting ? 'WTSAF2YR' : d.cycle === 'E' ? 'WTMEC2YR' : 'WTPH2YR'} · Levine 2018 · Liu 2019 ${t('정정문', 'correction')}<br>tools/evidence/PHENOAGE.md</small></div>`;
    }
    function action(k) {
      const id = k.slice('study-exam-'.length);
      if (['adjust', 'distribution', 'follow'].includes(id)) {
        mode = id;
        return;
      }
      if (id === 'through' || id === 'before') {
        inclusive = id === 'through';
        return;
      }
      if (id === 'L' || id === 'E') cycle = id;
      else if (id === 'plasma' || id === 'serum') fasting = id === 'plasma';
      else if (/^band-[012]$/.test(id)) band = Number(id.slice(-1));
      else if (id !== 'reset' && id !== 'shift') return;
      x = medians();
      if (id === 'shift') x[6] = Number((x[6] + 0.71).toFixed(2));
    }
    function input(el, dialog) {
      const i = Number(el.dataset.exam),
        v = el.valueAsNumber;
      if (!names[i] || mode !== 'adjust' || !Number.isFinite(v) || !el.validity.valid) return;
      x[i] = v;
      el.setAttribute('aria-valuetext', v + ' ' + names[i][3]);
      const row = el.closest('.ex-row');
      row.querySelector('output').textContent = String(v);
      row.querySelector('b').textContent = format(deltas()[i]);
      dialog.querySelector('#w-exam-sum').textContent = format(delta()) + year;
    }
    function file() {
      const headers = [
        'survey_start',
        'glucose',
        'age_min',
        'age_max',
        'n',
        'measure',
        'p10',
        'p25',
        'p50',
        'p75',
        'p90',
      ];
      const rows = S.AgeStudy.flatMap((d) =>
        d.groups.flatMap((g) => {
          const prefix = [
            d.cycle === 'E' ? 2007 : 2021,
            d.fasting ? 'fasting_plasma' : 'serum',
            g.lo,
            g.lo + 19,
            g.n,
          ];
          return [
            ...g.markers.map((q, i) => [...prefix, i ? names[i - 1][0] : 'age_years', ...q]),
            ...['score', 'gap'].map((k) => [...prefix, k, g[k][0], '', g[k][1], '', g[k][2]]),
          ];
        }),
      );
      return [
        new Blob(['\uFEFF', [headers, ...rows].map((r) => r.join(',')).join('\r\n'), '\r\n'], {
          type: 'text/csv;charset=utf-8',
        }),
        'nhanes-exam-percentiles.csv',
      ];
    }
    function footer() {
      return (
        btn(
          'study-download',
          t('검진 통계 전체를 CSV로 저장', 'Save all exam percentiles as CSV'),
          icon('down', 16) + t('검진 통계 CSV', 'Exam data CSV'),
          'w-inline',
        ) + btn('dismiss', t('닫기', 'Close'), '', 'w-primary')
      );
    }
    return { html, action, input, file, footer };
  }
  S.ExamStudy = Object.freeze({ create, change });
})(globalThis.HWMStudio);
