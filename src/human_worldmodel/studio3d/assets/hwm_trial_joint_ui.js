/* Compare the fixed EFFISAEM check to an editable synthetic population. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    D = S.TrialJointData,
    J = S.TrialJoint,
    { num, signed } = S.TrialCharts;
  const key = (s) => 'vp-j-' + s,
    btn = (k, label, attrs) => V.btn(key(k), label, attrs);
  const ramp = (k, name, lo, hi, init, step = 1) =>
    `<input type="range" id="xp-${key(k)}" min="${lo}" max="${hi}" value="${init}" step="${step}" aria-label="${name}">`;
  const color = ['#5cdecb', '#acb6ff'];
  function scene(t) {
    return `<div id="xp-vp-j-scene" hidden>
    <div class="xp-row">${V.group(key('side'), { a: 'A · 3D', b: 'B · 3D' })}<small id="xp-vp-j-pair"></small></div>
    <div id="xp-vp-j-person"></div>
   </div>`;
  }
  function markup(t) {
    return `<section class="xp-card vp-pane" id="xp-vp-joint" hidden>
   <div class="vp-j-title"><div><small>EFFISAEM · ${t('방글라데시 21개 기관', '21 sites in Bangladesh')}</small><h3>${t('12주 후, 어떤 차이가 날까?', 'What changes after 12 weeks?')}</h3></div>
    ${V.group(key('axis'), { sex: t('성별', 'Sex'), age: t('연령', 'Age') })}</div>
   <div class="xp-row"><small>${t('엠파글리플로진 10 mg 모의 · 연구 완료 1,340명', 'Simulated 10 mg empagliflozin · 1,340 completers')}</small>
   ${V.link('COHORT_EFFISAEM', t('논문', 'Sources'))}</div>
   <div id="xp-vp-j-load" role="status"><div id="xp-vp-j-lead"></div><b id="xp-vp-j-state"></b><progress max="100" value="0" id="xp-vp-j-progress" aria-label="${t('가상 집단 생성', 'Generating profiles')}"></progress></div>
   <div id="xp-vp-j-report" hidden>
    <div class="vp-j-card">
     <div class="xp-row"><b id="xp-vp-j-title"></b><small id="xp-vp-j-status"></small></div>
     <div id="xp-vp-j-metrics" aria-live="polite"></div>
     <div id="xp-vp-j-chart" aria-hidden="true"></div>
     <small id="xp-vp-j-note"></small>
    </div>
    <div class="xp-links-row">${S.WorldView.research(t, 'trialContrast')}</div>
    <div class="vp-j-card">
     <div class="xp-row"><b>${t('집단 구성 바꾸기', 'Vary the population')}</b>${btn('reset', t('처음으로', 'Reset'))}</div>
     <small>${t('초기 조건 26개를 유지한 채 각 가상 인물의 비중을 조절합니다.', 'Adjust the weight of each virtual person while preserving 26 baseline constraints.')}</small>
     <div class="vp-j-hold"><label for="xp-vp-j-hold">${t('추가로 고정할 집단 간 평균 차이', 'Also hold group differences in')}</label>
     ${V.select(key('hold'), t('집단 간 차이 고정', 'Fixed group differences'), {
       free: t('없음', 'Neither'),
       fpg: t('공복혈당', 'Fasting glucose'),
       egfr: t('신장 기능', 'eGFR'),
       both: t('두 검사 모두', 'Both tests'),
     })}</div>
     <div class="vp-j-rail"><span id="xp-vp-j-low"></span><output for="xp-vp-j-shift" id="xp-vp-j-pos"></output><span id="xp-vp-j-high"></span></div>
     ${ramp('shift', t('집단 구성에 따른 변화량 차이', 'Vary the difference in mean change'), -100, 100, 0)}
     <div class="xp-row" id="xp-vp-j-buttons">${btn('lower', t('작게', 'Lower'))}${btn('center', t('기준', 'Reference'))}${btn('upper', t('크게', 'Upper'))}${btn('fit', t('실측 차이에 맞춤', 'Fit observed gap'), 'aria-pressed="false"')}</div>
     <small id="xp-vp-j-how"></small>
     <div id="xp-vp-j-cov"></div>
     <details id="xp-vp-j-more"><summary>${t('검사값으로 가상 인물 선별', 'Filter by lab values')}</summary>
      <label>${t('최소 공복혈당', 'Minimum fasting glucose')} <output for="xp-vp-j-min" id="xp-vp-j-min-label"></output>
        ${ramp('min', t('공복혈당 하한, mg/dL', 'Fasting glucose minimum in mg/dL'), 75, 260, 75, 5)}</label>
      <div class="xp-row"><label for="xp-vp-j-renal">eGFR</label>${V.select(key('renal'), 'eGFR', { all: t('전체', 'All'), low: '30 – <60', mid: '60 – <90', high: '≥90' })}${btn('clear', t('선별 해제', 'Clear filters'))}</div>
      <small>${t('선별 뒤에는 원 연구와 구성이 달라집니다. 선별한 집단의 관측값은 없습니다.', 'Filtering changes the study population. No observed outcomes are available for this subset.')}</small>
     </details>
    </div>
    <div id="xp-vp-j-example" class="vp-j-card">
     <div class="xp-row"><b>${t('두 가상 인물의 혈중 노출', 'Exposure in two profiles')}</b><output for="xp-vp-j-rank" id="xp-vp-j-rank-value"></output></div>
     ${ramp('rank', t('집단별 공복혈당 백분위', 'Fasting glucose percentile within each group'), 1, 99, 50)}
     <div id="xp-vp-j-values"></div>
     <small>${t('각 집단에서 공복혈당 순위가 같은 예입니다. 3D에서 A와 B를 바꿔 보세요. 변화량은 병용약 세 조건의 가중평균입니다. 이 연구에는 혈중 농도 실측값이 없습니다.', 'These examples share a fasting glucose percentile in their respective groups. Switch A and B in 3D. Changes average over three background therapies. No plasma measurements were reported.')}</small>
    </div>
    <details><summary>${t('고정한 예측과 관측 결과 · 14행', 'Original forecast and reported changes · 14 rows')}</summary>
     <div id="xp-vp-j-table"></div>
     <small>${t('동일한 집단을 다섯 방식으로 나눴습니다. 당화혈색소 10%는 원문 두 표의 경계 표기가 다릅니다.', 'Five partitions of the same participants. The two source tables disagree on where 10% HbA1c belongs.')}</small>
    </details>
    <details><summary>${t('예측이 빗나간 이유와 한계', 'Errors and model limits')}</summary>
     <div id="xp-vp-j-methods"></div>
    </details>
   </div>
   <small>${t('관찰 연구에서 병용약과 생활 습관도 바뀌었습니다. 집단별 변화만으로 약효 차이를 판단할 수 없습니다.', 'Other medicines and lifestyle could change during this observational study. Group changes cannot establish differential treatment effects.')}</small>
  </section>`;
  }

  const labels = (t) => ({
    all: t('전체', 'Overall'),
    female: t('여성', 'Female'),
    male: t('남성', 'Male'),
    young: t('20–50세', '20–50 y'),
    older: t('50세 초과', '>50 y'),
    low_bmi: 'BMI <23',
    mid_bmi: 'BMI 23 – <27.5',
    high_bmi: 'BMI ≥27.5',
    low_a1c: 'HbA1c <8.5%',
    mid_a1c: t('HbA1c 중간', 'HbA1c mid'),
    high_a1c: t('HbA1c 높음', 'HbA1c high'),
    high_egfr: 'eGFR ≥90',
    mid_egfr: 'eGFR 60 – <90',
    low_egfr: 'eGFR <60',
  });
  function plot(t, r, names) {
    const max = Math.max(...r.a.bars, ...r.b.bars);
    const pos = (x) => 100 * (1 + x / J.span);
    return (
      [r.a, r.b]
        .map((s, j) => {
          const group = r.labels[j],
            data = D.study[group],
            peak = pos(s.deltaA1c);
          const rects = Array.from(s.bars, (value, i) => {
            const h = (55 * value) / max;
            return `<rect x="${10 * i + 0.55}" y="${58 - h}" height="${h}" width="8.9" rx="1.5"/>`;
          }).join('');
          return `<div style="--jc:${color[j]}" class="vp-j-lane">
      <span><b>${j ? 'B' : 'A'} · ${names[group]}</b>
      <strong>${num(s.deltaA1c, 3)}</strong>
      ${r.filtered ? '' : `<em>${t('관측', 'Obs')} ${num(data.change, 1)}</em>`}</span>
      <div><svg viewBox="0 0 360 60" preserveAspectRatio="none">${rects}</svg>
      <i style="left:${peak}%"></i>${r.filtered ? '' : `<i class="vp-j-dash" style="left:${pos(data.change)}%"></i>`}</div>
     </div>`;
        })
        .join('') +
      `<div class="vp-j-ticks"><span>−1.8</span><span>−1.2</span><span>−0.6</span><span>0</span></div>`
    );
  }
  function evidence(t, names) {
    const pp = t('%p', 'pp'),
      data = D.study;
    return (
      V.table(
        [t('집단', 'Group'), 'n', t('예측', 'Model'), t('관측', 'Obs'), t('오차', 'Error')],
        Object.entries(data).map(([k, x]) => [
          names[k],
          x.n,
          num(x.predicted, 3),
          num(x.change),
          signed(x.predicted - x.change, 3),
        ]),
      ) +
      `<small>${t('단위', 'Units')} · ${pp} · ${t('오차는 예측에서 관측을 뺀 값입니다.', 'Error is predicted minus observed.')}</small>`
    );
  }
  function methods(t) {
    const v = D.sex_sd;
    return [
      t(
        '성별·연령별 예측을 고정한 뒤 연구의 변화량과 비교했습니다. 미국 NHANES에서 학습한 변수 간 관계를 사용했습니다. 국가나 인종 이름은 약물 계산에 넣지 않습니다.',
        'We fixed forecasts before scoring the reported changes, using associations from US NHANES. Country and race labels do not enter the drug calculation.',
      ),
      t(
        '입력 범위로는 연구의 초기 HbA1c 분산을 재현할 수 없어 구간만 맞췄습니다. 종료 수치나 목표 달성률은 예측하지 않습니다.',
        'Starting HbA1c spread was outside the model limits. We matched bands only. Final levels and target rates are unsupported.',
      ),
      t(
        '최대·최소는 기준 분포에서 상대 엔트로피 0.05 이내로 구성한 예입니다. 슬라이더는 기준과 양 끝의 가중치를 섞습니다. 통계적 신뢰구간이 아닙니다.',
        'At each extreme, weights differ from the reference by at most 0.05 nats of relative entropy. The slider mixes the reference and extreme populations. These limits carry no confidence level.',
      ),
      t(
        `완료자 ${D.flow.switched_by_end}명이 최종 25 mg이었습니다. 6주 뒤 전환 대상을 달리해도 모의 성별 차이는 ${signed(D.selection.sex.lo, 3)}~${signed(D.selection.sex.hi, 3)}%p였습니다.`,
        `${D.flow.switched_by_end} completed on 25 mg. Reallocating a week-six switch across profiles left the simulated sex contrast between ${signed(D.selection.sex.lo, 3)} and ${signed(D.selection.sex.hi, 3)} pp.`,
      ),
      t(
        `같은 완료자라면 성별 12주 표준편차를 합친 최솟값은 ${num(v.pooled_lo, 3)}%p입니다. 전체 행의 반올림 상한 ${num(v.total_hi, 2)}%p와 맞지 않습니다. 평균 변화는 직접 뺀 값과 일치했습니다.`,
        `Pooling the sex rows gives a week-12 SD of at least ${num(v.pooled_lo, 3)} pp, above the overall rounding limit of ${num(v.total_hi, 2)} pp for the same completers. Mean changes agree with subtraction.`,
      ),
      t(
        `공복혈당 변화는 예측 ${num(D.fpg.predicted, 2)}, 관측 ${num(D.fpg.observed, 2)} mg/dL였습니다. 기본 약리식과 네 가지 초기 평균을 유지하면 HbA1c 평균 감소의 계산 상한은 ${num(D.limit, 3)}%p입니다. 실제 인체의 한계와 다릅니다.`,
        `Fasting glucose changed by ${num(D.fpg.predicted, 2)} vs ${num(D.fpg.observed, 2)} mg/dL observed. Holding four initial means, the fixed-effect equations limit the mean HbA1c fall to ${num(D.limit, 3)} pp. This bound applies only to the model.`,
      ),
    ]
      .map((s) => `<p>${s}</p>`)
      .join('');
  }

  function create({ node, bind, listen, toggle, mark, t, draw, visible, byAge }) {
    const el = (k) => node('j-' + k),
      html = (k, s) => {
        el(k).innerHTML = s;
      },
      text = (k, s) => {
        el(k).textContent = s;
      };
    const value = (k) => el(k).value,
      show = (k, on) => (el(k).hidden = !on);
    const listenTo = (k, fn) => bind('j-' + k, fn);
    const names = labels(t),
      pp = t('%p', 'pp');
    let data = null,
      job = null,
      frame = 0,
      request = 0,
      error = false,
      prev = null,
      r = null;
    let axis = byAge ? 'age' : 'sex',
      side = 'a',
      rank = 50,
      after = false;
    html('table', evidence(t, names));
    html('methods', methods(t));
    function fail(e) {
      console.error(e);
      error = true;
      show('load', true);
      show('progress', false);
      show('report', false);
      text(
        'state',
        t(
          '계산을 검증할 수 없어 표시를 중단했습니다.',
          'Cannot verify this calculation. Results are hidden.',
        ),
      );
    }
    function step() {
      request = 0;
      if (!visible()) return;
      try {
        const start = performance.now();
        let progress;
        do {
          const item = job.next();
          if (item.done) {
            data = item.value;
            job = null;
            draw();
            return;
          }
          progress = item.value;
        } while (performance.now() - start < 15);
        el('progress').value = progress;
        text(
          'state',
          t('가상 인물 65,536명 생성 중', 'Generating 65,536 profiles') + ' · ' + Math.round(progress) + '%',
        );
        request = requestAnimationFrame(step);
      } catch (e) {
        fail(e);
      }
    }
    function report(o) {
      const { a, b, gap, labels, mean, filtered } = r;
      const study = D.contrasts[axis],
        range = D.diagnostics[axis][o.hold];
      const diff = names[labels[0]] + ' − ' + names[labels[1]];
      text('title', diff + ' · Δ HbA1c (' + pp + ')');
      text(
        'status',
        after
          ? t('사후 맞춤', 'Post hoc fit')
          : filtered
            ? t('선별 모의', 'Filtered')
            : o.shift
              ? t('가정 변경', 'Scenario')
              : t('고정한 예측', 'Locked forecast'),
      );
      text('low', after ? '—' : signed(range[0], 3));
      text('high', after ? '—' : signed(range[1], 3));
      text(
        'pos',
        after
          ? t('관측값 사용', 'Uses outcomes')
          : o.shift
            ? t('기준에서 ', 'From reference ') + signed(o.shift, 0) + '%'
            : t('기준 분포', 'Reference'),
      );
      el('shift').setAttribute('aria-valuetext', el('pos').textContent);
      el('fit').setAttribute('aria-pressed', String(after));
      el('hold').disabled = el('shift').disabled = after;
      el('fit').disabled = filtered;
      text('min-label', num(o.minimum, 0) + ' mg/dL');
      show('example', r.usable);
      for (const k of ['metrics', 'chart', 'cov']) {
        show(k, r.usable);
        if (!r.usable) text(k, '');
      }
      const percent = r.mass * 100,
        how = after
          ? t(
              '결과를 본 뒤 두 집단의 차이 하나만 맞춘 예입니다. 전체 평균과 다른 검사값을 확인하세요.',
              'Fitted to one observed contrast after seeing outcomes. Check the overall change and the other measurements.',
            )
          : filtered
            ? t(
                `전체 가중치의 ${num(percent, 2)}%를 비교합니다. 양 끝은 선별 전 범위입니다.`,
                `These profiles represent ${num(percent, 2)}% of the population. Endpoints refer to the full cohort.`,
              )
            : t(
                '양 끝은 위 조건에서 가능한 예입니다. 실측 범위나 신뢰구간이 아닙니다.',
                'Endpoints are simulated scenarios. They carry no confidence level.',
              );
      text('how', how);
      if (!r.usable) {
        text(
          'note',
          t(
            '한 집단에 해당 인물이 없습니다. 검사값 선별을 풀어 주세요.',
            'One group is empty. Clear the lab filters to compare.',
          ),
        );
        return;
      }
      const result = filtered
        ? [
            [t('가상 차이', 'Simulated'), gap],
            [names[labels[0]], a.deltaA1c],
            [names[labels[1]], b.deltaA1c],
          ]
        : [
            [t('모의 차이', 'Simulated'), gap],
            [t('관측 차이', 'Observed'), study.observed],
            [t('오차', 'Error'), gap - study.observed],
          ];
      html(
        'metrics',
        result
          .map(
            ([name, val]) =>
              `<div><span>${name}</span><b>${signed(Math.abs(val) < 1e-7 ? 0 : val, 3)}</b></div>`,
          )
          .join(''),
      );
      html('chart', plot(t, r, names));
      let note = t(
        '막대는 가상 변화량의 분포, 실선은 가상 평균입니다.',
        'Bars show the simulated distribution. Solid lines mark its means.',
      );
      if (!filtered) note += ' ' + t('점선은 관측 평균입니다.', 'Dashed lines mark observed means.');
      if (!filtered && !after && !o.shift)
        note +=
          ' ' +
          (axis === 'sex'
            ? t('성별 차이의 방향이 반대로 나왔습니다.', 'The sex contrast had the wrong sign.')
            : t(
                '연령 차이를 과대평가했습니다. 반올림에 따라 단순 기준과 우열이 바뀝니다.',
                'The predicted age contrast was too large. Rounding can reverse the comparison with a zero gap.',
              ));
      if (Math.min(a.ess, b.ess) < 100)
        note +=
          ' ' +
          t(
            '일부 인물에 가중치가 쏠려 결과가 불안정합니다.',
            'Concentrated weights make this comparison unstable.',
          );
      text('note', note);
      const fields = [
        [t('공복혈당', 'FPG') + ' mg/dL', 'fpg'],
        ['eGFR', 'egfr'],
        [t('나이', 'Age'), 'age'],
        ['BMI', 'bmi'],
        [t('유효 표본', 'Effective n'), 'ess', 0],
      ];
      const rows = fields.map(([label, k, d = 1]) => [
        label,
        num(a[k], d),
        num(b[k], d),
        k === 'ess' ? '—' : signed(a[k] - b[k], d),
      ]);
      html(
        'cov',
        V.table([t('초기값', 'Baseline'), 'A', 'B', 'A − B'], rows) +
          `<small>${t('전체 평균 변화', 'Mean change')} ${signed(mean, 3)} ${pp}${filtered ? '' : ' · ' + t('관측', 'Observed') + ' ' + signed(D.study.all.change, 1) + ' ' + pp} · KL ${num(r.divergence, 3)}</small>`,
      );
    }
    function preview() {
      const a = r.row(0, rank),
        b = r.row(1, rank),
        j = side === 'a' ? 0 : 1,
        row = j ? b : a,
        other = j ? a : b;
      const label = t('공복혈당', 'FPG') + ' P' + rank;
      text('pair', label + ' · ' + names[r.labels[j]]);
      text('rank-value', label);
      el('rank').value = rank;
      el('rank').setAttribute('aria-valuetext', label);
      mark('j-side', side);
      text('person', `${num(row.q.fpg)} mg/dL · eGFR ${num(row.q.egfr)} · BMI ${num(row.q.bmi)}`);
      html(
        'values',
        V.table(
          [t('가상 인물', 'Profile'), 'A · ' + a.id, 'B · ' + b.id],
          [
            [t('나이', 'Age'), 'age'],
            [t('진단 후 연수', 'Years since diagnosis'), 'duration'],
            ['BMI', 'bmi'],
            ['eGFR', 'egfr'],
            [t('공복혈당', 'FPG') + ' mg/dL', 'fpg'],
            ['AUCₛₛ (ng·h/mL)', 'auc'],
            ['Δ FPG (mg/dL)', 'deltaFpg'],
            ['Δ HbA1c (' + pp + ')', 'deltaA1c'],
          ].map(([label, k]) => [
            label,
            ...[a, b].map((x) =>
              num(x.q[k] ?? x.y[k], k === 'deltaA1c' ? 3 : ['age', 'duration'].includes(k) ? 0 : 1),
            ),
          ]),
        ),
      );
      return {
        row,
        other,
        n: 99,
        id: row.id,
        side,
        position: rank - 1,
        desc: t('진단 후 ' + row.q.duration + '년', row.q.duration + ' y since diagnosis'),
        rank,
      };
    }
    function render() {
      mark('j-axis', axis);
      if (error) return null;
      show('report', !!data);
      show('load', !data);
      if (!data) {
        const point = D.contrasts[axis];
        const gap = names[point.first] + ' − ' + names[point.second];
        text(
          'lead',
          gap +
            ' · Δ HbA1c (' +
            pp +
            ') · ' +
            t('고정한 예측 ', 'Forecast ') +
            signed(point.prediction, 3) +
            ' · ' +
            t('관측 ', 'Observed ') +
            signed(point.observed, 3),
        );
        if (!job) job = J.generate();
        if (!request) request = requestAnimationFrame(step);
        return null;
      }
      try {
        const o = {
          axis,
          hold: value('hold'),
          shift: +value('shift'),
          minimum: +value('min'),
          renal: value('renal'),
          after,
        };
        const token = JSON.stringify(o);
        if (prev !== token) {
          r = data.evaluate(o);
          prev = token;
          report(o);
        }
        return r.usable ? preview() : null;
      } catch (e) {
        fail(e);
        return null;
      }
    }

    function refresh() {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (visible()) draw();
        });
    }
    function shift(x) {
      after = false;
      el('shift').value = x;
      refresh();
    }
    function select(i) {
      rank = Math.min(99, Math.max(1, i + 1));
      refresh();
    }
    function filters() {
      after = false;
      el('min').value = 75;
      el('renal').value = 'all';
    }
    function reset() {
      filters();
      el('hold').value = 'free';
      side = 'a';
      rank = 50;
      el('more').open = false;
      shift(0);
    }
    toggle('j-axis', (k) => {
      axis = k;
      reset();
    });
    toggle('j-side', (k) => {
      side = k;
      refresh();
    });
    listenTo('reset', reset);
    listenTo('center', () => shift(0));
    listenTo('lower', () => shift(-100));
    listenTo('upper', () => shift(100));
    listenTo('fit', () => {
      after = !after;
      el('shift').value = 0;
      el('hold').value = 'free';
      refresh();
    });
    listenTo('clear', () => {
      filters();
      refresh();
    });
    listen('j-rank', 'input', () => select(+value('rank') - 1));
    listen('j-shift', 'input', refresh);
    listen('j-hold', 'change', refresh);
    listen('j-renal', 'change', () => {
      after = false;
      refresh();
    });
    listen('j-min', 'input', () => {
      after = false;
      refresh();
    });
    function clear() {
      cancelAnimationFrame(request);
      cancelAnimationFrame(frame);
      frame = 0;
      request = 0;
      job = data = prev = r = null;
      error = false;
      axis = byAge ? 'age' : 'sex';
      filters();
      el('hold').value = 'free';
      el('shift').value = 0;
      rank = 50;
      side = 'a';
      show('progress', true);
      el('progress').value = 0;
      show('report', false);
      text('state', '');
    }
    return { render, clear, select, move: (delta) => select(rank - 1 + delta) };
  }
  S.TrialJointUI = Object.freeze({ markup, scene, create });
})(globalThis.HWMStudio);
