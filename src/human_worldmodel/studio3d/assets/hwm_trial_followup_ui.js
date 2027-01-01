/* Study replay. The two study amounts have equal weight in the outcome
 * simulation. The amount in the atlas changes its plasma example only. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    T = S.Trial,
    F = S.TrialFollowup,
    D = S.TrialData.followup;
  const { num, signed } = S.TrialCharts;
  const key = (k) => 'vp-u-' + k;
  const group = (id, items) => V.group(key(id), items);
  const opt = (id, name, items) => `<label>${name}${V.select(key(id), name, items)}</label>`;
  const arm = (t) => ({
    active: t('A · 약물 추가', 'A · Add-on'),
    usual: t('B · 일반 치료', 'B · Usual care'),
  });
  function bar(t) {
    return `<section class="vp-bar vp-u-bar" id="xp-vp-u-bar" hidden>
    <div class="vp-study-title"><b>SAFE-PAK · ${t('24주 추적', '24-week replay')}</b><small>${t('엠파글리플로진 · 연구용', 'Empagliflozin · Research')}</small></div>
    ${group('arm', arm(t))}
    <div id="xp-vp-u-scene"><small>${t('3D 혈장 예시', '3D plasma example')}</small>${group('amount', { 10: '10 mg', 25: '25 mg' })}</div>
    <small id="xp-vp-u-off" hidden>${t('엠파글리플로진 농도 0', 'No empagliflozin exposure')}</small>
    </section>`;
  }
  function markup(t) {
    const name = t('12주 HbA1c 가정', 'Assumed week 12 HbA1c');
    const chip = (id, label) => `<div><small>${label}</small><strong id="xp-vp-u-${id}">—</strong></div>`;
    const choice = (id, label) => `<label><input type="checkbox" id="xp-vp-u-${id}">${label}</label>`;
    return `<section id="xp-vp-followup" class="vp-lab" hidden>
     <div class="xp-row"><h4>${t('12주 검사를 알면 달라질까?', 'What does a week 12 test add?')}</h4>${V.link('COHORT_SAFEPAK', t('시험 자료', 'Study sources'))}</div>
     <div class="vp-u-context">
       <small id="xp-vp-u-scope"></small>
       <details id="xp-vp-u-options"><summary id="xp-vp-u-summary"></summary>
         <div class="vp-fields">
         ${opt('bg', t('기존 약제', 'Background'), { metformin: t('메트포르민', 'Metformin'), none: t('없음', 'None'), both: t('메트포르민 + SU', 'Metformin + SU'), su: t('SU만', 'SU only') })}
         ${opt('smoke', t('흡연 이력', 'Smoking'), { never: t('비흡연', 'Never'), former: t('과거 흡연', 'Former'), current: t('현재 흡연', 'Current') })}
         </div>
         <div class="vp-u-checks">${choice('dpp4', t('DPP-4 억제제', 'DPP-4 inhibitor'))}${choice('insulin', t('인슐린', 'Insulin'))}</div>
         <small>${t('혈장과 혈당 모의에는 메트포르민 단독 또는 SU 병용과 흡연 이력을 반영합니다. SU 단독, DPP-4 억제제와 인슐린은 회귀 모형에만 반영합니다. 병용 상호작용을 검증한 결과는 아닙니다.', 'Simulation uses metformin alone or with sulfonylurea (SU), plus smoking history. SU alone, DPP-4 inhibitors and insulin enter the regression only. Drug interactions remain unverified.')}</small>
       </details>
     </div>
     <div class="xp-row vp-u-use"><b>${name}</b>${group('use', { yes: t('검사 추가', 'Use visit'), no: t('초기값만', 'Baseline only') })}</div>
     <div id="xp-vp-u-input" class="vp-u-input">
       <input id="xp-vp-u-slider" type="range" min="4" max="14" step="0.01" value="7.1" aria-label="${name} (%)">
       <input id="xp-vp-u-test" type="number" min="4" max="14" step="any" value="7.1" required inputmode="decimal" autocomplete="off" aria-label="${name} (%)"><small>%</small>
     </div>
     <div id="xp-vp-u-error" class="vp-alert" role="alert" hidden></div>
     <div id="xp-vp-u-domain" class="vp-alert" hidden><span id="xp-vp-u-bounds"></span>${V.btn(key('next'), t('범위 안의 다음 인물', 'Next eligible profile'))}</div>
     <div class="vp-u-panel">
       <div class="xp-row"><b>${t('24주 HbA1c 예측', 'Week 24 HbA1c')}</b><small id="xp-vp-u-delta"></small></div>
       <div class="vp-u-kpis" aria-live="polite">
       ${chip('model', t('초기값 모의', 'Simulation'))}
       <div><small id="xp-vp-u-middle"></small><strong id="xp-vp-u-anchor"></strong></div>
       <div><small id="xp-vp-u-last"></small><strong id="xp-vp-u-ridge"></strong></div>
       </div>
       <div class="vp-u-chart"><div id="xp-vp-u-plot" aria-hidden="true"></div>
       <input id="xp-vp-u-week" type="range" min="0" max="24" step="1" value="12" aria-label="${t('그래프에서 볼 주차', 'Week shown in chart')}"></div>
       <output id="xp-vp-u-timing" for="xp-vp-u-week"></output>
     </div>
     <div id="xp-vp-u-warning" class="vp-alert" hidden></div>
     <div class="vp-u-study">
       <b>${t('실제 시험에서의 오차', 'Errors in the trial')}</b>
       ${group('fit', { all: t('전체 149명', 'All 149'), sensitivity: t('반복 기록 제외 116명', 'Without repeats · 116') })}
       <small id="xp-vp-u-cohort"></small>
       <div id="xp-vp-u-results"></div>
       <small>${t('예측은 현재 가상 인물의 24주 HbA1c(%)입니다. 평균절대오차(MAE, %p)는 선택한 군의 실측값을 기준으로 합니다. 회귀 모형 평가 시 매번 한 사람의 결과를 빼고 학습했습니다.', 'Forecasts show week 24 HbA1c (%) for the synthetic profile. MAE is mean absolute error in percentage points (pp) for the selected trial arm. We refitted each regression leaving out the participant being evaluated.')}</small>
       <small id="xp-vp-u-repeat"></small>
     </div>
     <div class="vp-note"><b>${t('개인화가 도움이 됐나?', 'Did varying the effect help?')}</b><p id="xp-vp-u-primary"></p><div class="xp-links-row">${S.WorldView.research(t, 'trialFollowup')}</div></div>
     <details id="xp-vp-u-study"><summary>${t('연령·성별·검사별로 두 군의 차이 보기', 'Compare arm contrasts by age, sex and tests')}</summary>
     <p>${t('전체 시험에서 예측한 군 간 차이와 관측값을 비교합니다. 각 분류에서 HbA1c 변화량의 A−B를 구한 뒤, 표시한 쪽에서 반대쪽을 뺀 값입니다. 단위는 %p입니다.', 'For each group, subtract B from A in HbA1c change. Then subtract the complementary group from the listed one. Units are pp. These results use the original study analysis.')}</p>
     <div id="xp-vp-u-groups"></div><p id="xp-vp-u-contrast"></p>
     <small>${t('대상자가 여러 행에 중복됩니다. 일곱 구간 모두 0을 포함합니다. 한 사람의 치료 효과나 인종별 효과는 알 수 없습니다.', 'Participants contribute to multiple rows. All seven intervals include zero. Neither individual nor race-specific effects are identified.')}</small></details>
     <details><summary>${t('학습과 해석 범위', 'Training and scope')}</summary>
      <p>${t('파키스탄 공개 무작위시험의 244명 중 입력 범위 안에 있던 사람은 214명입니다. 이 중 149명에게 두 검사값이 있었습니다. 다른 치료도 바뀔 수 있었고 추적 누락률은 두 군이 달랐습니다.', 'In the open-label randomized trial in Pakistan, 214 of 244 enrolled adults had supported inputs. Of these, 149 had paired visits. Other treatments could change, and follow-up differed by arm.')}</p>
      <p>${t('릿지 회귀는 초기 특성 11개와 배정군으로 24주 수치를 추정합니다. 추적 검사 모형은 12주 수치를 추가합니다. 시험 안에서 비교한 연구용 모형으로, 치료 선택이나 개인 예후에 쓰지 마세요.', 'Ridge regression estimates week 24 levels using 11 baseline features and assignment. A second fit adds the week 12 value. These are within-study comparisons only. Do not use for prognosis or treatment decisions.')}</p>
      <p>${t('모의 실험은 같은 해부 모형을 사용하며 임의의 개인차는 끕니다. 12주 HbA1c는 가상의 검사 가정으로, 첫날이나 반복 투여 시점의 혈장 농도를 바꾸지 않습니다.', 'This replay uses a shared atlas with latent effects off. An assumed week 12 HbA1c cannot change the separate first-day or repeated-dose plasma example.')}</p>
      <small>Aziz Ul Hasan Aamir · SAFE-PAK v1 · CC BY 4.0 · ${t('집계와 회귀 계수', 'Aggregates and fitted coefficients')}</small>
     </details>
    </section>`;
  }
  const green = '#64e8cb',
    amber = '#ffc380',
    lilac = '#b2bbff';
  function plot(width, model, t, week) {
    if (!width) return '';
    const p = model.predictions,
      has = p.last !== null;
    const estimate = has ? p.learned?.visit : p.learned?.full;
    const peer = has ? p.last : p.common;
    const points = Array.from({ length: 73 }, (_, i) => model.curve(i / 3).simulated);
    const all = points.concat([peer, ...(Number.isFinite(estimate) ? [estimate] : [])]);
    const lower = Math.min(...all) - 0.16,
      upper = Math.max(...all) + 0.16;
    const step =
      [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 2.5, 3, 4].find((v) => 4 * v >= upper - lower) ?? 5;
    const lo = Math.floor(lower / step) * step,
      hi = Math.ceil(upper / step) * step;
    const w = Math.max(190, width),
      height = 165;
    const x = (i) => 34 + ((w - 55) * i) / 24,
      y = (a) => 14 + (120 * (hi - a)) / (hi - lo);
    const tick = (u, v, msg, anchor = 'middle') =>
      `<text x="${u}" y="${v}" fill="#adc6d4" font-size="11" text-anchor="${anchor}">${msg}</text>`;
    const stroke = (l, j, color, dash = '') =>
      `<path d="M${x(l)} ${y(j)} H${x(24)}" fill="none" stroke="${color}" stroke-width="1.8" stroke-dasharray="${dash}"/>`;
    const dot = (u, v, c) =>
      `<circle cx="${x(u)}" cy="${y(v)}" fill="${c}" r="4.4" stroke="#102337" stroke-width="1.7"/>`;
    const grid = Array.from({ length: 1 + Math.round((hi - lo) / step) }, (_, i) => lo + i * step)
      .map((j) => {
        return stroke(0, j, '#233d50') + tick(28, y(j) + 4, num(j, 1), 'end');
      })
      .join('');
    const weeks = [0, 6, 12, 18, 24].map((u) => tick(x(u), 155, u + t('주', 'w'))).join('');
    const pin = Number.isFinite(estimate)
      ? `<path d="M${x(24) - 8} ${y(estimate)}l8 -8 8 8-8 8z" fill="none" stroke="${lilac}" stroke-width="2"/>`
      : '';
    return `<svg width="100%" height="${height}" viewBox="0 0 ${w} ${height}">
    <defs><linearGradient id="vp-u-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${green}" stop-opacity=".19"/><stop offset="1" stop-color="${green}" stop-opacity=".01"/></linearGradient></defs>
    ${grid}${weeks}
    <path d="M${x(12)} 8 V137" fill="none" stroke="#658497" stroke-dasharray="4 4"/>
    <path d="M${points.map((a, i) => x(i / 3) + ',' + y(a)).join(' L')} V134 H${x(0)}Z" fill="url(#vp-u-fill)"/>
    <path d="M${points.map((a, i) => x(i / 3) + ',' + y(a)).join(' L')}" stroke="${green}" fill="none" stroke-linecap="round" stroke-width="2.6"/>
    ${dot(0, points[0], green)}${dot(12, p.simulated12, green)}${dot(24, p.simulated, green)}
    ${has ? stroke(12, peer, amber, '5 4') + dot(12, peer, amber) : ''}
    <rect x="${x(24) - 5}" y="${y(peer) - 5}" width="10" height="10" rx="1" fill="none" stroke="${amber}" stroke-width="2"/>
    ${pin}
      <path d="M${x(week)} 8 V137" stroke="#a0eddf" opacity=".6"/>
      <circle cx="${x(week)}" cy="${y(points[week * 3])}" r="4" fill="${green}" stroke="#fff" stroke-width="1.5"/>
    </svg>`;
  }
  function create({ t, node, write, html, val, set, show, bind, listen, toggle, mark, draw, next }) {
    let active = true,
      amount = 10,
      use = true,
      fit = 'all',
      value = 7.1,
      latest;
    const u = (k) => node('u-' + k),
      w = (k, v) => write('u-' + k, v);
    const fmt = (x) => (Number.isFinite(x) ? num(x, 2) + '%' : '—');
    const fields = {
      a1c: 'HbA1c',
      egfr: 'eGFR',
      age: t('연령', 'Age'),
      bmi: 'BMI',
      duration: t('진단 후 기간', 'Duration'),
      fpg: 'FPG',
    };
    const labels = {
      larger_model_effect: t('예상 감소량 상위 절반', 'Larger simulated fall'),
      female: t('여성', 'Female'),
      age_ge55: t('55세 이상', 'Age ≥55'),
      a1c_ge8: 'HbA1c ≥8%',
      fpg_ge140: 'FPG ≥140',
      bmi_ge30: 'BMI ≥30',
      egfr_lt90: 'eGFR <90',
    };
    const m = D.main,
      b = m.bootstrap;
    w(
      'primary',
      t(
        `투여군 중 24주 결과가 있는 ${m.n}명에서 공통 효과의 MAE는 ${num(m.common.mae, 3)}%p, 개인별 모의는 ${num(m.individual.mae, 3)}%p였습니다. 차이의 95% 구간은 ${signed(b.lo, 3)}~${signed(b.hi, 3)}%p로 개선 여부가 불확실합니다.`,
        `Among ${m.n} observed participants in A, MAE was ${num(m.common.mae, 3)} pp with a common effect versus ${num(m.individual.mae, 3)} with individual effects. The 95% interval for the difference, ${signed(b.lo, 3)} to ${signed(b.hi, 3)} pp, includes zero.`,
      ),
    );
    html(
      'u-groups',
      V.table(
        [t('분류', 'Group'), t('모의', 'Model'), t('관측', 'Data'), t('95% 구간', '95% CI')],
        Object.entries(D.groups).map(([k, v]) => [
          labels[k],
          signed(v.model),
          signed(v.observed),
          signed(v.lo) + ' ~ ' + signed(v.hi),
        ]),
      ),
    );
    w(
      'contrast',
      t(
        `24주 전체 관측 차이는 ${signed(D.contrast, 3)}%p, 반복 기록을 제외하면 ${signed(D.rechecked, 3)}%p였습니다. 결과를 본 뒤 제외한 비교이므로 편향될 수 있습니다.`,
        `The observed week 24 contrast was ${signed(D.contrast, 3)} pp. Removing repeated panels changed it to ${signed(D.rechecked, 3)} pp. This post hoc exclusion can introduce bias.`,
      ),
    );
    toggle('u-arm', (v) => {
      active = v === 'active';
      draw();
    });
    toggle('u-amount', (v) => {
      amount = +v;
      draw();
    });
    toggle('u-use', (v) => {
      use = v === 'yes';
      draw();
    });
    toggle('u-fit', (v) => {
      fit = v;
      draw();
    });
    bind('u-next', next);
    for (const id of ['bg', 'smoke', 'dpp4', 'insulin']) listen('u-' + id, 'change', draw);
    listen('u-slider', 'input', () => {
      value = +val('u-slider');
      set('u-test', value);
      draw();
    });
    listen('u-test', 'input', () => {
      if (u('test').validity.valid) {
        value = u('test').valueAsNumber;
        set('u-slider', value);
      }
      draw();
    });
    function clear() {
      active = true;
      amount = 10;
      use = true;
      fit = 'all';
      value = 7.1;
      latest = null;
      set('u-test', value);
      set('u-slider', value);
      set('u-week', 12);
      set('u-bg', 'metformin');
      set('u-smoke', 'never');
      u('dpp4').checked = false;
      u('insulin').checked = false;
    }
    function graph() {
      if (!latest || node('followup').hidden) return;
      const week = +val('u-week'),
        s = latest.curve(week),
        r = latest.predictions;
      html('u-plot', plot(u('plot').clientWidth, latest, t, week));
      const reading =
        t(`${week}주 모의 ${fmt(s.simulated)}`, `Week ${week} model ${fmt(s.simulated)}`) +
        (s.updated === null ? '' : t(' · 검사 반영 ', ' · With visit ') + fmt(s.updated));
      u('week').setAttribute('aria-valuetext', reading);
      w('timing', reading + (r.learned ? t(' · ◇ 24주 회귀값', ' · ◇ week 24 fit') : ''));
    }
    const resize = new ResizeObserver(graph);
    resize.observe(u('plot'));
    listen('u-week', 'input', graph);
    function render(q, canAdvance) {
      const label = active ? 'active' : 'usual';
      const bg = val('u-bg'),
        dpp4 = u('dpp4').checked,
        insulin = u('insulin').checked;
      const valid = !use || u('test').validity.valid;
      const test = use && valid ? value : null;
      const cfg = {
        active,
        week12: test,
        smoking: val('u-smoke'),
        biguanide: bg === 'metformin' || bg === 'both',
        su: bg === 'both' || bg === 'su',
        dpp4,
        insulin,
        sensitivity: fit === 'sensitivity',
      };
      const result = F.replay(q, cfg),
        r = result.predictions,
        stats = r.learned,
        has = test !== null;
      latest = result;
      for (const [k, v] of Object.entries({
        arm: label,
        use: use ? 'yes' : 'no',
        fit,
        amount: String(amount),
      }))
        mark('u-' + k, v);
      show('u-scene', active);
      show('u-off', !active);
      show('u-input', use);
      show('u-error', !valid);
      u('test').disabled = !use;
      u('test').setAttribute('aria-invalid', String(!valid));
      w(
        'error',
        valid
          ? ''
          : t(
              '12주 HbA1c에 4~14%를 입력하세요. 현재는 초기값만 사용합니다.',
              'Enter 4–14% at week 12. Showing baseline forecasts only.',
            ),
      );
      w(
        'scope',
        active
          ? t(
              '두 용량의 모의 변화량을 평균합니다. 3D 용량은 혈장 예시에만 적용됩니다.',
              'We average changes at both amounts. The 3D selection changes the plasma example only.',
            )
          : t(
              '일반 치료의 변화량은 0으로 가정합니다. 실제 일반 치료군에서도 혈당이 변했습니다.',
              'The simulation assumes zero change under usual care. Trial participants on usual care also had changes.',
            ),
      );
      w(
        'summary',
        [
          t('기초 조건', 'Context'),
          u('bg').selectedOptions[0].text,
          u('smoke').selectedOptions[0].text,
          dpp4 ? 'DPP-4' : '',
          insulin ? t('인슐린', 'Insulin') : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
      show('u-domain', !stats);
      show('u-next', !stats && canAdvance);
      if (!stats)
        w(
          'bounds',
          t('학습값을 숨겼습니다. 이 실험의 입력 범위 ', 'Fit hidden. Replay input ranges ') +
            r.outside.map((k) => fields[k] + ' ' + D.bounds[k].join('–')).join(' · '),
        );
      const rare = stats && (stats.unusual || (has && stats.unusual_visit)),
        low = r.simulated < 4 || (r.updated !== null && r.updated < 4);
      show('u-warning', !!(rare || low));
      w(
        'warning',
        low
          ? t('4% 미만인 결과는 모형이 부정확할 수 있습니다.', 'A result below 4% may be implausible.')
          : rare
            ? t(
                '학습 자료에서 드문 조합입니다. 입력값이 회귀식에 미치는 영향력이 학습 표본의 95백분위보다 큽니다.',
                'Unusual profile. Ridge leverage is above the 95th percentile of the training set.',
              )
            : '',
      );
      w('model', fmt(r.simulated));
      w('anchor', fmt(has ? r.last : r.common));
      w('ridge', fmt(has ? stats?.visit : stats?.full));
      w('middle', has ? t('12주 유지', 'Week 12 held') : t('공통 효과', 'Common'));
      w('last', has ? t('추적 회귀', 'Visit fit') : t('초기 회귀', 'Baseline fit'));
      const delta = has ? signed(test - r.simulated12, 2) + t('%p', ' pp') : '';
      w(
        'delta',
        has
          ? t('12주 가정 − 모의 ', 'Week 12 input − model ') + delta
          : t('시작 검사만 사용', 'Baseline only'),
      );

      const validation = D.validation[fit][label];
      w(
        'cohort',
        arm(t)[label] +
          ' · ' +
          t(
            `평가 ${validation.n}명 · 학습 자료 ${D.model[fit].n}명`,
            `${validation.n} evaluated · ${D.model[fit].n} in refit`,
          ),
      );
      const lines = [
        [t('초기값 모의', 'Simulation'), r.simulated, validation.original],
        [t('초기 회귀', 'Baseline fit'), stats?.full, validation.full],
        [t('모의 + 회귀', 'Simulation + fit'), stats?.offset, validation.offset],
        ...(has
          ? [
              [t('12주 유지', 'Week 12 held'), r.last, validation.last],
              [t('12주 + 남은 변화', 'Week 12 + change'), r.updated, validation.update],
              [t('추적 회귀', 'Visit fit'), stats?.visit, validation.visit],
            ]
          : []),
      ];
      html(
        'u-results',
        V.table(
          [t('방법', 'Method'), t('예측', 'Forecast'), t('MAE · %p', 'MAE · pp')],
          lines.map(([k, v, e]) => [k, fmt(v), num(e, 3)]),
        ),
      );
      w(
        'repeat',
        t(
          '12주와 24주에 검사 18개가 모두 같았던 33명을 빼면 학습값과 오차가 바뀝니다. 반복된 이유는 알 수 없습니다.',
          'Excluding the 33 people with all 18 laboratory values identical at weeks 12 and 24 changes fits and errors. The reason for duplication is unknown.',
        ),
      );
      graph();
      const mg = active ? amount : 0;
      return { q, p: result.p, mg, y: T.response(result.p, mg, 24) };
    }
    return {
      render,
      clear,
      dispose() {
        resize.disconnect();
        latest = null;
      },
    };
  }
  S.TrialFollowupUI = Object.freeze({ bar, markup, create });
})(globalThis.HWMStudio);
