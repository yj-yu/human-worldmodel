/* Vary a single missing measurement without editing the virtual person.
 * The lookup and evidence table are entirely local. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    R = S.TrialRenal,
    C = S.TrialCharts,
    D = S.TrialData.renal;
  const { num, signed } = C;
  const unit = 'mL/min/1.73 m²',
    codes = ['P10', 'P50', 'P90'];
  const colors = ['#ffc079', '#62e5cc', '#9dbafe'];
  const controls = (t) => {
    const labels = Object.fromEntries(
      codes.map((v, j) => [
        j,
        `<span>${v}</span><b id="xp-vp-z-case-${j}"></b><small id="xp-vp-z-state-${j}"></small>`,
      ]),
    );
    return V.group(
      'vp-z-level',
      labels,
      `id="xp-vp-z-cases" role="group" aria-label="${t('3D에 표시할 eGFR', 'eGFR shown in 3D')}"`,
    );
  };
  function scene(t) {
    return `<div class="vp-alert" id="xp-vp-z-empty" hidden>${t('선택한 가정이 약물 모형의 eGFR 범위를 벗어났습니다. 유효한 다른 가정을 선택하거나 BUN을 바꾸면 혈장 곡선을 볼 수 있습니다.', 'The selected eGFR falls outside the drug model. Choose a supported scenario or change the assumed BUN to see plasma curves.')}</div>`;
  }
  function live() {
    return `<div id="xp-vp-z-live" hidden>${codes.map((k, i) => `<span style="--case:${colors[i]}">${k} <b id="xp-vp-z-now-${i}"></b></span>`).join('')}</div>`;
  }
  function markup(t) {
    const name = t('혈중요소질소 가정', 'Assumed blood urea nitrogen');
    return `<section id="xp-vp-kidney" class="vp-lab" hidden>
    <div class="xp-row"><h4>${t('eGFR을 모를 때', 'Missing filtration value')}</h4>${V.link('COHORT_FIT', t('모형 출처', 'Sources'))}</div>
    <small>${t('기존 eGFR은 잠시 제외합니다. 같은 사람의 혈중요소질소(BUN)와 체격, 연령, 성별, HbA1c, 진단 후 기간을 이용해 세 가지 신장 여과율을 가정합니다.', 'We set eGFR aside. Blood urea nitrogen (BUN), body size, age, recorded sex, HbA1c and duration give three filtration scenarios for this profile.')}</small>
    <div class="vp-z-input"><label for="xp-vp-z-bun">BUN</label>
     <input id="xp-vp-z-slider" type="range" min="2" max="75" step="0.1" value="15" aria-label="${name} (mg/dL)">
     <input id="xp-vp-z-bun" type="number" min="2" max="75" step="any" value="15" required inputmode="decimal" autocomplete="off" aria-label="${name} (mg/dL)"><small>mg/dL</small>
    </div>
    <div id="xp-vp-z-error" class="vp-alert" role="alert" hidden></div>
    <div class="vp-z-main">
      <div class="xp-row"><b>eGFR</b><small>${unit}</small></div>
      ${controls(t)}
      <div id="xp-vp-z-plot" aria-hidden="true"></div>
      <small id="xp-vp-z-note"></small>
      <small id="xp-vp-z-band"></small>
    </div>
    <div id="xp-vp-z-rows"></div>
    <small id="xp-vp-z-units"></small>
    <div class="vp-alert" id="xp-vp-z-flag" hidden></div>
    <div class="vp-z-context">
      <b>${t('낮은 여과율에서 큰 오차', 'Larger errors with low filtration')}</b>
      <p id="xp-vp-z-low"></p>
      <small>${t('크레아티닌으로 계산한 값과 비교했습니다. 신장 검사를 대신하거나 개인 약효를 예측할 수 없습니다.', 'Comparison against creatinine-based estimates only. Unsuitable for replacing a kidney test or predicting individual response.')}</small>
    </div>
    <details id="xp-vp-z-study"><summary>${t('두 시기와 집단별 오차 확인', 'Inspect errors by period and group')}</summary>
      <p id="xp-vp-z-benchmark"></p>
      ${V.select('vp-z-period', t('평가 시기', 'Survey period'), { later: '2021–2023', earlier: '2007–2010' })}
      <div id="xp-vp-z-audit"></div>
      <small>${t('MAE는 평균 절대오차, 편향은 추정값에서 기준값을 뺀 평균, 포함률은 P10~P90 사이에 기준값이 든 비율입니다. 단위는 eGFR과 같습니다.', 'MAE is mean absolute error. Bias averages estimate minus target, in the same units as eGFR. Coverage measures how often the target falls between P10 and P90.')}</small>
      <p>${t('미국 NHANES 집계값입니다. 30명 미만이거나 유효 표본 수가 20 미만인 행은 제외했습니다. 앞선 시기는 조사 집단 정의가 다릅니다. 인종·민족 분류는 오차 점검에만 사용합니다.', 'US NHANES summaries. Rows require at least 30 participants and effective n of 20. Earlier categories differ. Race and origin are used here only to audit errors.')}</p>
    </details>
    <details id="xp-vp-z-downstream"><summary>${t('eGFR 오차가 혈장 노출량에 미치는 영향', 'How filtration errors change simulated AUC')}</summary>
      <p>${t('조사에서 크레아티닌으로 계산한 eGFR을 썼을 때와 추정 중앙값을 썼을 때의 모의 AUC를 비교했습니다. 다른 입력은 같습니다. 표는 BUN을 더하기 전후의 평균 절대 백분율 오차입니다. 혈중 농도를 실측한 자료는 없습니다.', 'We compared simulated AUC using the survey creatinine estimate with AUC using the masked median. All other inputs match. The table reports mean absolute percentage error before and after adding BUN. No trial drug levels were measured here.')}</p>
      <div id="xp-vp-z-impact"></div>
      <p id="xp-vp-z-caution"></p>
    </details>
    <details><summary>${t('가정과 해석', 'Interpreting the scenarios')}</summary>
      <p>${t('이 기능은 가상 인물의 기존 eGFR을 저장된 값 그대로 두고, 한 번의 조사에서 크레아티닌으로 계산한 eGFR의 분포를 흉내 냅니다. 나이와 성별은 그 계산식에도 쓰입니다. BUN은 미국 조사 기준(Cobas 6000) mg/dL로 가정합니다. 식사나 수분 상태의 영향도 받을 수 있습니다.', 'This exercise preserves the original eGFR. It approximates the distribution of a same-visit creatinine-based estimate. Age and sex also enter that equation. BUN is assumed in mg/dL on the survey reference scale (Cobas 6000). Nutrition and hydration can affect BUN.')}</p>
      <p>${t('세 가정에서 미관측 개인차는 같습니다. P10·P50·P90은 가정한 eGFR의 백분위입니다. 약물 반응의 예측구간이나 BUN을 바꾼 인과효과를 의미하지 않습니다.', 'The three cases share latent effects. Percentiles refer to eGFR only. These values cannot establish drug response intervals or effects of changing BUN.')}</p>
    </details>
   </section>`;
  }
  function create({ node, t, listen, toggle, mark, draw, write, show, html, set, val }) {
    const q = (k) => node('z-' + k),
      title = (k, v) => write('z-' + k, v);
    const percent = (v) => num(100 * v) + '%';
    let bun = 15,
      index = 1,
      profile,
      rows;
    const data = () => D[val('z-period')];
    function evidence() {
      const labels = {
        all: t('전체', 'All'),
        below_60: t('기준값 <60', 'Target <60'),
        at_least_60: t('기준값 ≥60', 'Target ≥60'),
        F: t('여성', 'Female'),
        M: t('남성', 'Male'),
        ...S.TrialView.groups(t),
      };
      const d = data(),
        e = d.groups.all,
        years = q('period').selectedOptions[0].textContent;
      title(
        'benchmark',
        t(
          `2011년부터 2020년 3월까지 미국 조사에 참여한 ${D.training.toLocaleString('en-US')}명의 자료로 학습했습니다. ${years}년 평가에서 BUN을 더하자 평균 절대오차가 ${num(d.profile, 2)}에서 ${num(e.mae, 2)}로 바뀌었습니다. 연령·성별만 쓰면 ${num(d.demographic, 2)}입니다.`,
          `Trained on ${D.training.toLocaleString('en-US')} US participants in 2011–March 2020. Adding BUN changed MAE in ${years} from ${num(d.profile, 2)} to ${num(e.mae, 2)}. Age and sex alone scored ${num(d.demographic, 2)}.`,
        ),
      );
      const cells = Object.entries(d.groups).map(([k, v]) => [
        labels[k] || k,
        v.n,
        num(v.mae, 2),
        signed(v.bias, 2),
        percent(v.coverage),
      ]);
      html(
        'z-audit',
        V.table([t('분류', 'Group'), 'n', 'MAE', t('편향', 'Bias'), t('포함률', 'Cover')], cells),
      );
    }
    const a = D.later.groups.below_60,
      b = D.earlier.groups.below_60;
    title(
      'low',
      t(
        `기준 eGFR이 60 미만인 집단에서는 2021–23년에 평균 ${num(a.bias, 1)}, 2007–10년에 평균 ${num(b.bias, 1)}만큼 높게 추정했습니다. 가운데 80% 범위에 기준값이 든 비율은 ${percent(a.coverage)}, ${percent(b.coverage)}입니다.`,
        `Where the target eGFR was below 60, the median estimate was high by ${num(a.bias, 1)} in 2021–23 and ${num(b.bias, 1)} in 2007–10 on average. The middle 80% covered ${percent(a.coverage)} and ${percent(b.coverage)} of these targets.`,
      ),
    );
    const impact = (when, x) => [
      when,
      x.overall.n,
      num(x.overall.profile, 2) + '%',
      num(x.overall.full, 2) + '%',
    ];
    const later = D.later.propagation,
      earlier = D.earlier.propagation;
    html(
      'z-impact',
      V.table(
        [t('조사', 'Survey'), 'n', t('이전', 'Before'), t('BUN 추가', 'With BUN')],
        [impact('2021–23', later), impact('2007–10', earlier)],
      ),
    );
    title(
      'caution',
      t(
        `기준값과 두 중앙값이 모두 30~135인 경우만 비교했습니다. 기준값이 60 미만이면 BUN을 반영해도 모의 AUC를 각각 평균 ${num(-later.low.bias)}%, ${num(-earlier.low.bias)}% 낮게 추정했습니다.`,
        `All three inputs had to be within 30–135. For reference values below 60, signed mean AUC errors with BUN were ${signed(later.low.bias)}% and ${signed(earlier.low.bias)}%.`,
      ),
    );
    evidence();
    listen('z-period', 'change', evidence);
    toggle('z-level', (v) => {
      index = +v;
      draw();
    });
    const number = q('bun');
    function setBun(v, fromField = false) {
      bun = v;
      set('z-slider', v);
      if (!fromField) set('z-bun', v);
      draw();
    }
    listen('z-slider', 'input', () => setBun(+val('z-slider')));
    listen('z-bun', 'input', () => {
      const bad = !number.validity.valid;
      show('z-error', bad);
      if (bad) {
        title(
          'error',
          t(
            `2~75 mg/dL로 입력하세요. 직전 유효값 ${bun}을 사용 중입니다.`,
            `Enter 2–75 mg/dL. Still using ${bun}, the last valid value.`,
          ),
        );
        return;
      }
      setBun(number.valueAsNumber, true);
    });
    // The three lines are conditional eGFR quantiles. The shaded band
    // is the PK input range. Draw every level, even outside that range.
    const plot = q('plot');
    function chart() {
      const w = plot.clientWidth,
        h = plot.clientHeight;
      if (!profile || w < 80 || h < 50 || node('kidney').hidden) return;
      const left = 30,
        right = w - 6,
        top = 8,
        bottom = h - 23;
      const grid = Array.from({ length: 74 }, (_, i) => R.levels(profile, i + 2));
      const hi = Math.max(145, grid[0][2] + 4),
        lo = Math.min(0, grid.at(-1)[0] - 5);
      const x = (v) => left + ((right - left) * (v - 2)) / 73,
        y = (v) => top + ((bottom - top) * (hi - v)) / (hi - lo);
      const bg = `<rect x="${left}" width="${right - left}" y="${y(135)}" height="${y(30) - y(135)}" fill="#1c393f"/>`;
      const axes =
        [30, 90, 135]
          .map(
            (v) =>
              `<path stroke="#436372" d="M${left} ${y(v)}H${right}" stroke-dasharray="3 3"/><text x="${left - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text>`,
          )
          .join('') +
        [2, 15, 30, 45, 60, 75]
          .map(
            (v) => `<text x="${x(v)}" y="${h - 5}" text-anchor="${v === 75 ? 'end' : 'middle'}">${v}</text>`,
          )
          .join('');
      const curves = colors
        .map((color, j) => {
          const points = grid.map((v, i) => x(i + 2).toFixed(2) + ',' + y(v[j]).toFixed(2)).join(' ');
          return `<polyline points="${points}" stroke="${color}" fill="none" stroke-width="${index === j ? 2.7 : 1.6}"/>`;
        })
        .join('');
      const marker =
        `<path d="M${x(bun)} ${top}V${bottom}" stroke="#e2eefa" stroke-dasharray="3 2"/>` +
        rows
          .map(
            (r, i) =>
              `<circle cx="${x(bun)}" cy="${y(r.egfr)}" r="${index === i ? 4.8 : 3.2}" fill="${colors[i]}" stroke="#091924" stroke-width="1.4"/>`,
          )
          .join('');
      html(
        'z-plot',
        `<svg viewBox="0 0 ${w} ${h}" fill="#a9c4d6" font-size="11">${bg}${axes}${curves}${marker}</svg>`,
      );
    }
    listen('z-plot', 'click', (e) => {
      const b = plot.getBoundingClientRect(),
        u = (e.clientX - b.left - 30) / (b.width - 36);
      setBun(Math.max(2, Math.min(75, Math.round(20 + 730 * u) / 10)));
    });
    const resize = new ResizeObserver(chart);
    resize.observe(plot);
    function render(person, protocol, steady) {
      profile = person;
      show('z-error', !number.validity.valid);
      rows = R.scenarios(person, bun, { ...protocol, steady });
      mark('z-level', index);
      rows.forEach((v, j) => {
        title('case-' + j, num(v.egfr));
        title(
          'state-' + j,
          !v.y ? t('범위 밖', 'Outside') : j === index ? t('3D 표시 중', 'In 3D') : t('보기', 'Show'),
        );
      });
      title(
        'note',
        t(
          '가로축은 BUN(mg/dL), 세로축은 eGFR입니다. 음영은 약물 모형에 입력할 수 있는 30~135 범위입니다.',
          'BUN (mg/dL) on the horizontal axis, eGFR on the vertical. Shading marks the 30–135 range used by the drug model.',
        ),
      );
      const bin = D.lower.filter((start) => bun >= start).length - 1,
        next = D.lower[bin + 1];
      const range =
        bin === 0 ? 'BUN <' + next : next ? D.lower[bin] + ' ≤ BUN < ' + next : 'BUN ≥' + D.lower[bin];
      function band(era) {
        const v = era.bands[bin];
        return v
          ? t(`${v.n}명 · MAE ${num(v.mae, 1)}`, `n=${v.n} · MAE ${num(v.mae, 1)}`)
          : t('표본 부족', 'sparse');
      }
      title('band', range + ' · 2021–23 ' + band(D.later) + ' / 2007–10 ' + band(D.earlier));
      q('band').classList.toggle('vp-z-sparse', !D.later.bands[bin] || !D.earlier.bands[bin]);
      chart();
      const table = rows.map(({ y }, i) => [
        codes[i],
        ...(y ? [num(y.auc), signed(y.deltaA1c, 3), signed(y.deltaFpg, 1)] : ['—', '—', '—']),
      ]);
      html('z-rows', V.table([t('가정', 'Case'), 'AUC', 'Δ HbA1c', 'Δ FPG'], table));
      q('rows').querySelectorAll('tbody tr')[index]?.classList.add('vp-z-active');
      title(
        'units',
        t(
          `반복 투여 24시간 AUC (ng·h/mL) · ${protocol.weeks}주 위약 대비 HbA1c (%p)와 공복혈당 (mg/dL) 변화입니다. 백분위는 eGFR에만 적용됩니다.`,
          `Steady 24 h AUC (ng·h/mL) and week ${protocol.weeks} changes vs placebo in HbA1c (pp) and FPG (mg/dL). Percentiles refer to eGFR only.`,
        ),
      );
      const warnings = [];
      if (rows.some((v) => !v.y))
        warnings.push(
          t(
            '범위 밖 가정은 그대로 표시하고 약물 계산에서 제외했습니다.',
            'Values outside the range remain visible. Drug calculations are omitted for them.',
          ),
        );
      if (rows.some((v) => v.y?.a1c < 4))
        warnings.push(
          t(
            '초기값 + Δ HbA1c가 4% 미만인 가정이 있습니다.',
            'Some baseline plus Δ HbA1c values fall below 4%.',
          ),
        );
      title('flag', warnings.join(' '));
      show('z-flag', !!warnings.length);
      return { row: rows[index], index, rows, colors, tag: codes[index] };
    }
    function clock(hour) {
      rows.forEach((r, j) => title('now-' + j, r.curve ? num(r.curve.read(hour).plasma) : '—'));
    }
    function clear() {
      rows = profile = null;
      bun = 15;
      index = 1;
      set('z-bun', bun);
      set('z-slider', bun);
      for (const k of ['flag', 'error', 'plot', 'rows', 'units', 'band']) title(k, '');
      for (const k of ['state-', 'case-', 'now-']) for (let j = 0; j < 3; j++) title(k + j, '');
    }
    return {
      render,
      clock,
      clear,
      dispose() {
        resize.disconnect();
        clear();
      },
    };
  }
  S.TrialRenalUI = Object.freeze({ markup, scene, live, create });
})(globalThis.HWMStudio);
