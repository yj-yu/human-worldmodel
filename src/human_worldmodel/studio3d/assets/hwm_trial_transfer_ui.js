/* Editable profiles, simulated samples and published summaries remain separate. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    A = S.TrialTransfer,
    D = S.TrialTransferData,
    T = S.Trial,
    { num, signed } = S.TrialCharts;
  const id = (k) => 'vp-tr-' + k;
  const select = (k, title, opts) => V.select(id(k), title, opts);
  const tab = (k, opts) => V.group(id(k), opts);
  const btn = (k, l) => V.btn(id(k), l);
  const range = (k, l, min, max, step, v) =>
    `<input type="range" id="xp-${id(k)}" aria-label="${l}" min="${min}" max="${max}" step="${step}" value="${v}">`;
  const pct = (v, places = 1) => num(v, places) + '%';
  const minute = (t) =>
    [Math.floor(Math.round(t * 60) / 60), Math.round(t * 60) % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':');
  const tone = ['#65e6cb', '#a6b8ff', '#ffba76', '#92cee9', '#ebaadb'];
  const protocols = (t) => ({
    fdc: t('중국 · 복합제 6개월', 'China · Combination, 6 mo'),
    italy: t('이탈리아 · 9개월', 'Italy · 9 months'),
    early: t('EARLY · 16주', 'EARLY · 16 weeks'),
    jp10: t('일본 · 52주 10 mg', 'Japan · 52w, 10 mg'),
    jp25: t('일본 · 52주 25 mg', 'Japan · 52w, 25 mg'),
  });
  const drugs = (t) => ({
    met: t('메트포르민', 'Metformin'),
    new: t('두 성분 모두 처음', 'New to both'),
    both: t('두 계열 모두 사용', 'Both classes'),
    sglt: t('SGLT2 계열만', 'SGLT2 inhibitor'),
    su: t('메트포르민 + SU', 'Metformin + SU'),
    none: t('해당 약제 없음', 'Neither'),
  });
  const example = (t) =>
    t(
      '58세 여성, BMI 27.4, HbA1c 8.4%, 공복혈당 158, eGFR 70, 진단 6년',
      'Age 58, female, BMI 27.4, HbA1c 8.4%, FPG 158, eGFR 70, duration 6y',
    );
  const studyTitle = (t) => t('연구 조건', 'Study setting');
  const plane = (t) =>
    tab('section', {
      person: t('가상 인물', 'Person'),
      cohort: t('모집 집단', 'My cohort'),
      study: t('임상 대조', 'Study results'),
      plasma: t('채혈 곡선', 'Two peaks'),
    });
  function bar(t) {
    return `<section id="xp-vp-tr-bar" class="vp-bar" hidden>
    <div class="tr-head"><div><b>${t('엠파글리플로진', 'Empagliflozin')}</b><small>${t('연구 조건을 적용한 모의 실험', 'Simulated study protocols')}</small></div>
    <label>${studyTitle(t)}${select('study', studyTitle(t), protocols(t))}</label>
    <label id="xp-vp-tr-prior-label">${t('시작 전 사용', 'Prior use')}${select('prior', t('기존 약제', 'Prior therapy'), {})}</label>
    <label>${t('흡연', 'Smoking')}${select('smoke', t('흡연 상태', 'Smoking status'), { never: t('비흡연', 'Never'), former: t('과거', 'Former'), current: t('현재', 'Current') })}</label></div>
    </section>`;
  }
  function scene(t) {
    return `<div id="xp-vp-tr-scene" hidden>
    <div class="xp-row">${tab('day', { first: t('첫날', 'Day 1'), fifth: t('5일째', 'Day 5'), repeat: t('반복', 'Steady') })}<div id="xp-vp-tr-spacing">${tab('split', { two: t('두 번', 'Twice'), one: t('한 번', 'Once') })}</div></div>
    <div class="tr-read"><b id="xp-vp-tr-regimen"></b><span id="xp-vp-tr-area"></span></div>
   </div>`;
  }
  function markup(t) {
    return `<section id="xp-vp-transfer" class="vp-lab" hidden>
     <div class="tr-strip">${plane(t)}</div>
     <div id="xp-vp-tr-person" class="vp-lab">
       <div class="tr-sentence">
         <div class="xp-row"><label for="xp-vp-tr-text">${t('가상 인물을 문장으로 편집', 'Describe a fictional profile')}</label>${btn('example', t('예시 채우기', 'Example'))}</div>
         <div class="tr-send"><textarea id="xp-vp-tr-text" rows="2" autocomplete="off" spellcheck="false" maxlength="256" placeholder="${example(t)}"></textarea>${btn('apply', t('반영', 'Apply'))}</div>
         <div class="tr-ok" role="status" id="xp-vp-tr-status"></div>
         <details><summary>${t('입력 형식 · 가상 수치만', 'Format · Synthetic data only')}</summary>
          <small>${t('연령과 진단 후 기간은 년, 키는 cm, 체중은 kg, 공복혈당은 mg/dL, eGFR은 mL/min/1.73 m² 단위입니다. 체중과 BMI는 하나만 넣으세요. 이름과 실제 의료 기록은 넣지 마세요. 적지 않은 항목은 현재 값을 유지합니다.', 'Years for age and duration, height in cm, weight in kg, fasting glucose in mg/dL, eGFR in mL/min/1.73 m². Use either BMI or weight. Omitted fields keep their current values. Do not enter names or real health records.')}</small>
         </details>
       </div>
       <div class="tr-board">
         <div class="tr-space"><div><small id="xp-vp-tr-end"></small><h4 id="xp-vp-tr-person-title"></h4></div>${btn('eligible', t('범위 안의 다음 인물', 'Next in range'))}</div>
         <div id="xp-vp-tr-warning" class="tr-warning" hidden></div>
         <div id="xp-vp-tr-stats" class="tr-values"></div>
         <div class="tr-space"><b>${t('HbA1c 경로', 'HbA1c course')} · %</b><span class="tr-legend"><i></i>${t('기본', 'Base')}<i></i>${t('평균 보정', 'Adjusted')}</span></div>
         <div id="xp-vp-tr-timeplot" class="tr-plot" aria-hidden="true"></div>
         <div class="tr-range">${range('weeks', t('비교 시점, 주', 'Visit in weeks'), 1, 26, 1, 26)}<b id="xp-vp-tr-current"></b></div>
         <div id="xp-vp-tr-decomp" class="tr-read"></div>
         <small id="xp-vp-tr-vs"></small>
       </div>
       <div class="tr-board">
         <div class="tr-space"><b>${t('같은 조건에서 가능한 결과', 'Distribution at fixed inputs')}</b><span id="xp-vp-tr-threshold"></span></div>
         <div id="xp-vp-tr-density" aria-hidden="true"></div>
         <div class="tr-range">${range('limit', t('가상의 HbA1c 경계', 'Illustrative HbA1c cutoff'), 5.5, 9, 0.1, 7)}${btn('usual', t('초기 경계', 'Reset cutoff'))}</div>
         <div id="xp-vp-tr-tail" class="tr-values"></div>
         <small id="xp-vp-tr-spread"></small>
       </div>
       <small id="xp-vp-tr-assume"></small>
       <small class="tr-warning">${t('모의 분포의 면적입니다. 개인의 실제 성공 가능성이나 치료 권고로 해석할 수 없습니다.', 'These fractions describe a simulated distribution. They cannot establish personal chances of success or guide treatment.')}</small>
     </div>
     <div id="xp-vp-tr-cohort" class="vp-lab" hidden>
        <div class="tr-space"><h4>${t('같은 연구 조건으로 배정', 'Apply one common protocol')}</h4>${select('axis', t('비교할 집단', 'Group by'), { sex: t('기록된 성별', 'Recorded sex'), age: t('연령', 'Age'), origin: t('조사상 인종·민족', 'Survey race and ethnicity'), egfr: 'eGFR', a1c: t('초기 HbA1c', 'Initial HbA1c') })}</div>
        <small id="xp-vp-tr-group-label"></small>
        <div class="tr-board"><div id="xp-vp-tr-group-stats" class="tr-values"></div><div id="xp-vp-tr-groups"></div></div>
        <div class="tr-board"><div class="tr-space"><b id="xp-vp-tr-brush"></b><span id="xp-vp-tr-rank"></span></div>
         <div id="xp-vp-tr-swarm" aria-hidden="true"></div>
         ${range('pick', t('종료 HbA1c 순서로 인물 선택', 'Select in order of final HbA1c'), 1, 100, 1, 50)}
         <div id="xp-vp-tr-row"></div>
         <div class="xp-row">${btn('see', t('이 인물로 변경', 'Show this person'))}${btn('design', t('모집 조건 다시 정하기', 'Recruit a new cohort'))}</div>
        </div>
        <small>${t('모집 시 생성한 원본만 집계합니다. 조사상 분류는 표본 구성과 검사값 분포에만 쓰입니다. 개인의 약효 식에는 들어가지 않습니다. 작은 집단은 결과가 불안정합니다.', 'Uses the original generated cohort only. Survey groups affect sampling and trait distributions. Drug equations use the measurements. Small cells can be unstable.')}</small>
     </div>
     <div id="xp-vp-tr-study-panel" class="vp-lab" hidden>
       <div class="tr-space"><h4>${t('공개 연구와 사전 예측', 'Published vs frozen')}</h4>${V.link('COHORT_TRANSFER', t('출처', 'Sources'))}</div>
       <small>${t('연구별 초기값을 맞춘 별도 가상군입니다. 개인 입력과 모집 설정을 바꿔도 이 비교는 유지됩니다.', 'These reconstructed study samples are fixed across edits to the individual and recruitment settings.')}</small>
       <div class="xp-links-row">${S.WorldView.research(t, 'trialTransfer')}</div>
       <div id="xp-vp-tr-compare" class="tr-board"></div>
       <div id="xp-vp-tr-slice" class="tr-board" hidden>
         <div class="tr-space"><b>${t('중국 연구 · 6개월', 'China · Month 6')}</b>${select('slice-mode', t('하위 집단 비교', 'Subgroups'), { age: t('연령', 'Age'), bmi: 'BMI', baseline: t('초기 HbA1c', 'Starting HbA1c') })}</div>
         <div id="xp-vp-tr-slice-values"></div>
       </div>
       <div id="xp-vp-tr-missing" class="tr-board" hidden>
         <div class="tr-space"><b>${t('추적 검사 누락 가정', 'Missing outcomes')}</b>${btn('reported', t('논문 기준', 'Paper'))}</div>
         <div class="tr-space"><span id="xp-vp-tr-missing-count"></span><strong id="xp-vp-tr-if"></strong></div>
         ${range('gain', t('미관측자 중 가정한 도달 인원', 'Assumed additional successes'), 0, 555, 1, 308)}
         <small id="xp-vp-tr-missing-note"></small>
       </div>
       <small>${t('연구마다 대상, 병용약, 방문 시점, 결측 처리법이 다릅니다. 집단 오차를 한 사람의 오차로 볼 수 없습니다.', 'Populations, background care and observation rules differ. Group errors cannot validate a personal prediction.')}</small>
     </div>
     ${S.TrialReplayPlot.markup(t)}
   </section>`;
  }

  function stats(rows) {
    return rows
      .map(
        ([k, v, i = 0]) => `<div style="--tr-ink:${tone[i]}"><small>${k}</small><strong>${v}</strong></div>`,
      )
      .join('');
  }
  function meter(label, v, i, caption = '') {
    return `<div class="tr-meter" style="--tr-ink:${tone[i]}"><span>${label}</span><span><span style="width:${v}%"></span></span><b>${pct(v, 2)}</b>${caption ? `<small>${caption}</small>` : ''}</div>`;
  }
  function evidence(api) {
    const { t, val, set, write, html, show, listen, bind } = api;
    const f = D.trials.fdc,
      pp = t('%p', ' pp');
    const head = (title, data) =>
      `<h4>${title}</h4>` +
      [
        [t('보고값', 'Reported'), data.reported, 2],
        [t('기본', 'Base'), data.models.simulated, 3],
        [t('평균 보정', 'Center'), data.models.adjusted, 0],
        [t('분산도 보정', 'Center + SD'), data.models.wide, 1],
      ]
        .map(([label, v, i]) => meter(label, v, i, i === 2 ? '—' : signed(v - data.reported, 2) + pp))
        .join('');
    function lost() {
      const n = +val('gain'),
        total = ((n + f.read.yes) / f.n) * 100;
      write('missing-count', t(`추가 도달 ${n} / ${f.missing}명`, `Extra successes ${n} / ${f.missing}`));
      write('if', pct(total, 2));
      write(
        'missing-note',
        t(
          `실측 704/1,164명. 나머지 555명 중 직전값을 이월해 더해진 도달 인원을 308명으로 역산했습니다. 지금 가정에서 도달률은 (704 + ${n}) / 1,719입니다.${n >= 25 ? ' 분산도 보정한 쪽이 평균만 보정한 쪽보다 가깝습니다.' : ' 평균만 보정한 쪽이 더 가깝습니다.'}`,
          `704/1,164 measured. Last observation carried forward implies about 308 successes among 555 missing. Here (704 + ${n}) / 1,719. ${n >= 25 ? 'Center + SD is closer than center alone.' : 'Center alone is closer.'}`,
        ),
      );
    }
    function slice() {
      const k = val('slice-mode');
      const labels = {
        younger: t('60세 미만', 'Age <60'),
        older: t('60세 이상', 'Age ≥60'),
        normal: 'BMI <24',
        overweight: '24 ≤ BMI <28',
        obesity: 'BMI ≥28',
        lower: 'HbA1c <8.5%',
        higher: 'HbA1c ≥8.5%',
      };
      const cells = Object.entries(f.cells[k]);
      const gap = (fn) => signed(fn(cells[0][1]) - fn(cells.at(-1)[1])) + pp;
      html(
        'slice-values',
        V.table(
          [t('기준', 'Group'), t('보고값', 'Paper'), t('평균 보정', 'Center'), t('분산도 보정', '+ SD')],
          [
            ...cells.map(([name, v]) => [
              labels[name],
              pct(v.reported, 2),
              pct(v.models.adjusted, 2),
              pct(v.models.wide, 2),
            ]),
            [
              t('첫 행 − 끝 행', 'First − last'),
              gap((v) => v.reported),
              gap((v) => v.models.adjusted),
              gap((v) => v.models.wide),
            ],
          ],
        ) +
          `<small class="tr-warning">${k === 'age' ? t('보고된 연령차와 분산을 보정한 모의 연령차의 방향이 반대입니다.', 'The age gap reverses sign with center + SD.') : t('그룹별 분모와 전체 분모가 일치하는지 확인할 수 없어 탐색 결과로만 제시합니다.', 'Subgroup denominators cannot be reconciled with the total. Treat as exploratory.')}</small>`,
      );
    }
    function render(study) {
      const z = D.trials[study];
      const note = (s) => `<small>${s}</small>`;
      const flag = (s) => `<small class="tr-warning">${s}</small>`;
      show('slice', study === 'fdc');
      show('missing', study === 'fdc');
      if (study === 'early') {
        html(
          'compare',
          head('EARLY · HbA1c <7% · n = 136', z['7.0']) +
            head('HbA1c <6.5%', z['6.5']) +
            flag(
              t(
                '16주 관측은 각각 96명과 75명입니다. 논문의 평균 결과를 이미 본 뒤에 설계한 참고 비교입니다.',
                'At 16 weeks, 96 and 75 participants reached these targets. Descriptive comparison designed with the mean outcome already known.',
              ),
            ),
        );
      } else if (z) {
        const delta = Math.abs(z.models.wide - z.reported) - Math.abs(z.models.adjusted - z.reported);
        html(
          'compare',
          head(
            'HbA1c <' +
              num(z.cut, z.cut % 1 ? 1 : 0) +
              '% · ' +
              (study === 'italy' ? t('매칭 인원 ', 'Matched n = ') : 'n = ') +
              z.n,
            z,
          ) +
            V.row(t('분산 보정 시 절대 오차 증감', 'Change in absolute error with SD'), signed(delta) + pp) +
            note(
              t(
                `모의군의 ${pct(z.outside)}는 보정 범위 밖입니다. 이들은 전체 모의 도달률에서 ${num(z.outside_pp, 2)}%p를 차지합니다.`,
                `${pct(z.outside)} of the simulated sample is outside the calibration range, contributing ${num(z.outside_pp, 2)} pp to the total rate.`,
              ),
            ) +
            (study === 'fdc'
              ? flag(
                  t(
                    '전체 도달률에 맞춰 모의 분포를 옮기면 HbA1c 변화량 중앙값의 오차가 −0.53%p로 커집니다.',
                    'Shifting the distribution to match the published rate increases the error in median change to −0.53 pp.',
                  ),
                )
              : flag(
                  t(
                    '범위 밖의 기여분만으로 보고값을 넘어섭니다. 16.5%는 연구 추정치로, 207명이 분모인지는 알 수 없습니다. 도표는 <6.5%, 본문은 ≤6.5%입니다. 치료 유지 기준은 14.2%입니다.',
                    'Out-of-range profiles alone exceed the 16.5% study estimate. A raw denominator of 207 is unconfirmed. Figure <6.5%, text ≤6.5%. On-treatment estimate 14.2%.',
                  ),
                )),
        );
        if (study === 'fdc') {
          slice();
          lost();
        }
      } else {
        const { a1c: a, fpg: g } = D.trials.japan;
        html(
          'compare',
          `<h4>${t('52주 변화량 차이', 'Week 52 difference in change')} · 25 − 10 mg</h4>` +
            V.table(
              [t('비교', 'Comparison'), 'HbA1c · ' + pp, 'FPG · mg/dL'],
              [
                [
                  t('보고값', 'Reported'),
                  signed(a.standardized.reported, 3),
                  signed(g.standardized.reported, 2),
                ],
                [
                  t('군별 초기값', 'Arm profiles'),
                  signed(a.arm_specific.models.adjusted, 3),
                  signed(g.arm_specific.models.fpg),
                ],
                [
                  t('같은 초기값', 'Same profiles'),
                  signed(a.standardized.models.adjusted, 3),
                  signed(g.standardized.models.fpg),
                ],
              ],
            ) +
            note(
              t(
                'HbA1c에는 평균 보정, 공복혈당에는 기본식을 썼습니다. 같은 인물을 두 조건에 넣으면 공통 보정이 상쇄됩니다.',
                'Adjusted center for HbA1c, base model for fasting glucose. Shared corrections cancel on identical profiles.',
              ),
            ) +
            flag(
              t(
                '각 군의 시작 조건을 따로 맞추면 HbA1c 차이의 방향이 바뀝니다. 리라글루타이드의 별도 효과를 모형에 넣지 않았습니다.',
                'The HbA1c contrast reverses when each arm gets its own starting profile. No separate liraglutide effect is modeled.',
              ),
            ),
        );
      }
    }
    listen('gain', 'input', lost);
    bind('reported', () => {
      set('gain', f.copied);
      lost();
    });
    listen('slice-mode', 'change', slice);
    return { render };
  }

  function recruitment({ node, t, html, val, listen, set, write, bind, choose, design, person }) {
    const pp = t('%p', ' pp');
    const labels = {
      ...S.TrialView.groups(t),
      female: t('여성', 'Female'),
      male: t('남성', 'Male'),
      young: t('20–44세', 'Age 20–44'),
      middle: t('45–64세', 'Age 45–64'),
      older: t('65–79세', 'Age 65–79'),
      low: 'eGFR <60',
      medium: '60 ≤ eGFR <90',
      high: 'eGFR ≥90',
      below: 'HbA1c <8.5%',
      above: 'HbA1c ≥8.5%',
      all: t('전체', 'All'),
    };
    let last = null,
      key = '',
      rows,
      summary,
      selected = 'all',
      cfg;
    function inspect() {
      const i = +val('pick') - 1,
        x = summary.sorted[i],
        q = x.q,
        y = x.y;
      write('rank', i + 1 + ' / ' + summary.n);
      html('swarm', S.TrialReplayPlot.ranking(summary.sorted, i, cfg.cut));
      const name =
        S.TrialCharts.id(q.id) +
        ' · ' +
        q.age +
        t('세', 'y') +
        ' · ' +
        (q.female ? labels.female : labels.male) +
        ' · ' +
        labels[T.groups[q.group]];
      node('pick').setAttribute('aria-valuetext', name);
      html(
        'row',
        `<b>${name}</b><small>BMI ${num(q.bmi)} · eGFR ${num(q.egfr)} · FPG ${num(q.fpg)} mg/dL</small>` +
          V.row('HbA1c', pct(q.a1c, 2) + ' → ' + pct(y.adjusted, 2)) +
          V.row(t('하루 노출량', 'Daily AUC'), num(y.auc) + ' ng·h/mL') +
          V.row(
            x.out
              ? t('범위 밖 · 기본식', 'Outside · Base only')
              : t('분산 보정 · 경계 미만', 'With SD · Below cutoff'),
            pct(y.rates.wide, 2),
          ),
      );
    }
    function groups(reset = false, focus = false) {
      const by = A.group(rows, val('axis'));
      const names = ['all', ...Object.keys(labels).filter((k) => by.has(k))];
      if (!names.includes(selected)) selected = 'all';
      by.set('all', rows);
      const list = names.map((k) => [k, A.summarize(by.get(k))]);
      summary = list.find(([k]) => k === selected)[1];
      write(
        'group-label',
        t(
          `${rows.length}명 · ${cfg.weeks}주 · HbA1c <${cfg.cut}% · 성별과 모집 조건은 각 가상 인물의 설정을 유지합니다. 아래 막대는 개인마다 계산한 모의 분포에서 경계 미만의 비율을 구해 집단별로 평균한 값입니다.`,
          `n = ${rows.length} · Week ${cfg.weeks} · HbA1c <${cfg.cut}%. Keeps each generated profile intact. Bars average the fractions below the cutoff across simulated individuals.`,
        ),
      );
      html(
        'group-stats',
        stats([
          [t('평균 변화', 'Mean change'), signed(summary.mean, 2) + pp, 0],
          [t('보정 범위 안', 'Within range'), summary.supported + ' / ' + summary.n, 1],
          [t('평균 노출량', 'Mean AUC') + ' · ng·h/mL', num(summary.auc, 1), 2],
        ]),
      );
      html(
        'groups',
        `<div class="tr-space"><small>${t('집단 선택', 'Select a group')}</small><span class="tr-legend"><i></i>${t('평균 보정', 'Center')}<i></i>${t('분산도 보정', 'Center + SD')}</span></div>` +
          list
            .map(
              ([name, z]) =>
                `<button type="button" data-tr="${name}" aria-pressed="${name === selected}" class="tr-brush"><span>${labels[name]}<small>n = ${z.n}${z.n < 30 ? t(' · 소수', ' · small') : ''}</small></span><span class="tr-dual"><span style="width:${z.rates.adjusted}%"></span><span style="width:${z.rates.wide}%"></span></span><span>${pct(z.rates.adjusted)}<span>${pct(z.rates.wide)}</span></span></button>`,
            )
            .join(''),
      );
      if (focus) node('groups').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      write('brush', labels[selected] + t(' · 종료 HbA1c 순', ' · Ranked by final HbA1c'));
      node('pick').max = summary.n;
      node('pick').disabled = summary.n === 1;
      if (reset) set('pick', Math.ceil(summary.n / 2));
      inspect();
    }
    function render(people, c) {
      const k = [c.study, c.prior, c.smoking].join('/');
      cfg = c;
      if (people !== last || key !== k) {
        if (people !== last) selected = 'all';
        last = people;
        key = k;
        rows = A.cohort(people, c);
        groups(true);
      }
    }
    listen('groups', 'click', (e) => {
      const name = e.target.closest('[data-tr]')?.dataset.tr;
      if (name) {
        selected = name;
        groups(true, true);
      }
    });
    listen('pick', 'input', inspect);
    listen('axis', 'change', () => {
      selected = 'all';
      groups(true);
    });
    bind('see', () => {
      const i = summary.sorted[+val('pick') - 1].i;
      person();
      choose(i);
      node('text').scrollIntoView({ block: 'nearest' });
    });
    bind('design', design);
    return {
      render,
      release() {
        last = rows = summary = null;
      },
    };
  }

  function profile({ t, set, show, listen, bind, val, node, html, write, next, patch }) {
    const pp = t('%p', ' pp'),
      wk = t('주', 'w');
    const labels = {
      a1c: 'HbA1c',
      bmi: 'BMI',
      egfr: 'eGFR',
      height: t('키', 'height'),
      fpg: 'FPG',
      duration: t('진단 후 기간', 'duration'),
      age: t('연령', 'age'),
      weight: t('체중', 'weight'),
    };
    let now = null,
      orig = null;
    function draw() {
      if (!now) return;
      const w = +val('weeks'),
        cut = +val('limit'),
        q = now.q,
        cfg = now.cfg;
      const y = now.at(w, cut),
        v = orig.at(w, cut);
      write('person-title', 'HbA1c ' + pct(q.a1c, 2) + ' → ' + pct(y.adjusted, 2));
      write('end', w + wk + t(' · 평균 보정 경로', ' · Adjusted center'));
      html(
        'stats',
        stats([
          [t('기본식', 'Base'), pct(y.a1c, 2), 0],
          [t('초기 대비', 'From start'), signed(y.adjusted - q.a1c) + pp, 1],
          [t('Δ 공복혈당 · mg/dL', 'Δ FPG · mg/dL'), signed(y.deltaFpg, 1), 2],
        ]),
      );
      const warning = [];
      if (now.outside.length)
        warning.push(
          t('SAFE-PAK 범위 밖 · 기본식만 사용', 'Outside SAFE-PAK · Base only') +
            ' (' +
            now.outside.map((k) => labels[k] || k).join(', ') +
            ')',
        );
      else if (now.unusual)
        warning.push(t('SAFE-PAK에서 드문 입력 조합입니다.', 'This combination was unusual in SAFE-PAK.'));
      const beyond =
        cfg.study === 'early'
          ? q.duration > 1 || q.age > 65 || q.bmi < 24 || q.a1c < 7 || q.a1c > 9
          : cfg.study.startsWith('jp')
            ? q.bmi > 40 || q.egfr < 45 || q.a1c < 7 || q.a1c > 10
            : cfg.study === 'italy'
              ? q.a1c < 6.51
              : q.bmi < 18.5 || q.egfr < 45;
      if (beyond)
        warning.push(
          t('선택한 연구의 재구성 범위를 벗어난 예시입니다.', 'Outside the reconstructed study profile.'),
        );
      if (y.adjusted < 4 || y.a1c < 4)
        warning.push(
          t('4% 미만의 모의값은 신뢰하기 어렵습니다.', 'Simulated values below 4% may be implausible.'),
        );
      show('warning', warning.length);
      write('warning', warning.join(' '));
      html('timeplot', S.TrialReplayPlot.timeline(now, w, cut, t));
      write('current', w + ' / ' + cfg.weeks + wk);
      html(
        'decomp',
        [
          [t('엠파글리플로진', 'Empagliflozin'), y.drug],
          ...(cfg.combination ? [[t('복합제 가정', 'Combination term'), y.co]] : []),
          [t('평균 보정', 'Center adjustment'), y.correction],
        ]
          .map(([k, v]) => `<span>${k} <b>${signed(v)}${pp}</b></span>`)
          .join(''),
      );
      write(
        'vs',
        t('원본 대비', 'vs original') +
          ' · HbA1c ' +
          signed(y.adjusted - v.adjusted, 3) +
          pp +
          ' · AUC ' +
          signed(y.auc - v.auc, 1) +
          ' ng·h/mL',
      );
      write('threshold', 'HbA1c <' + pct(cut));
      html('density', S.TrialReplayPlot.density(y, D.nominal));
      html(
        'tail',
        stats([
          [t('기본식', 'Base'), pct(y.rates.simulated), 3],
          [t('평균 보정', 'Center'), pct(y.rates.adjusted), 0],
          [t('분산도 보정', 'Center + SD'), pct(y.rates.wide), 1],
        ]),
      );
      write(
        'spread',
        t(
          `경계 미만의 면적입니다. 보정 평균을 고정한 채 정규분포의 표준편차를 ${num(D.nominal, 2)}%p(민트)에서 ${num(y.sd, 3)}%p(보라)로 바꿉니다.`,
          `Area below the cutoff at the adjusted center. Normal SD changes from ${num(D.nominal, 2)} pp (mint) to ${num(y.sd, 3)} pp (violet).`,
        ),
      );
      const design = cfg.combination
        ? t(
            '새로 메트포르민을 시작할 때만 24주 복합제 차이를 더합니다. 이전 SGLT2 사용자는 새 혈당 효과를 0으로 둡니다. 메트포르민 농도는 모사하지 않습니다.',
            'Only new metformin users get a 24-week combination shift. Previous SGLT2 users get no new class effect. No metformin concentrations.',
          )
        : cfg.study.startsWith('jp')
          ? t('리라글루타이드의 별도 효과는 없습니다.', 'No separate liraglutide effect.')
          : cfg.study === 'early'
            ? t('식사나 생활 변화는 포함하지 않습니다.', 'Diet and lifestyle changes are omitted.')
            : t(
                'SU는 설포닐유레아입니다. 중단과 추가 치료는 제외합니다.',
                'SU denotes sulfonylureas. No treatment changes or rescue.',
              );
      write(
        'assume',
        design +
          ' ' +
          t(
            '하루 노출량으로 장기 효과를 계산합니다. 3D 시계와 분할 여부는 혈장 곡선만 바꿉니다. SAFE-PAK 149명에서 배운 평균 보정량은 24주까지 비례 적용합니다.',
            'Long-term effects use daily exposure. Timing and splitting change the plasma trace only. The correction learned on 149 SAFE-PAK participants scales up through week 24.',
          ),
      );
    }
    function status(message = '', bad = false) {
      write('status', message);
      node('status').classList.toggle('tr-warning', bad);
    }
    const clear = () => {
      status();
      set('text', '');
      now = orig = null;
    };
    function apply() {
      try {
        const updates = A.parse(val('text'));
        patch(updates);
        set('text', '');
        status(t('입력한 조건을 이 인물에게만 반영했습니다.', 'Applied to this profile only.'));
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        const m = e.message;
        const why =
          m === 'duplicate' || m === 'size'
            ? t(
                '같은 항목은 한 번만 쓰고 체중과 BMI 중 하나만 선택하세요.',
                'Use each field once. Choose weight or BMI.',
              )
            : m === 'duration'
              ? t(
                  '진단 후 기간은 0년부터 현재 나이에서 20을 뺀 값까지입니다.',
                  'Duration must be between 0 and age minus 20.',
                )
              : Object.hasOwn(labels, m)
                ? labels[m] + ' · ' + (m === 'weight' ? [25, 220] : T.limits[m]).join('–')
                : t('예시의 항목명과 단위를 확인하세요.', 'Check the field names and units in the example.');
        status(t('변경하지 않았습니다. ', 'No changes applied. ') + why, true);
      }
    }
    bind('apply', apply);
    bind('example', () => {
      set('text', example(t));
      status();
      node('text').focus();
    });
    listen('text', 'input', () => status());
    listen('text', 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        apply();
      }
    });
    bind('eligible', next);
    for (const k of ['weeks', 'limit']) listen(k, 'input', draw);
    bind('usual', () => {
      set('limit', now.cfg.cut);
      draw();
    });
    function render(row, baseline, canAdvance) {
      now = row;
      orig = A.forecast(baseline, row.cfg);
      show('eligible', row.outside.length && canAdvance);
      draw();
    }
    return { render, clear };
  }

  function create(api) {
    const t = api.t,
      methods = 'node set val write html show listen toggle mark bind'.split(' ');
    const controls = {
      ...api,
      stats,
      minute,
      person() {
        panel = 'person';
      },
    };
    for (const op of methods) controls[op] = (k, ...args) => api[op]('tr-' + k, ...args);
    const { node, set, val, write, html, show, listen, toggle, mark } = controls;
    const person = profile(controls),
      cohort = recruitment(controls),
      study = evidence(controls),
      plot = S.TrialReplayPlot.samples(controls);
    let panel = api.section || 'person',
      period = 'fifth',
      two = true;
    const days = { first: 0, fifth: 4, repeat: null };
    const stamp = () =>
      ({ first: t('첫날', 'DAY 1'), fifth: t('5일째', 'DAY 5'), repeat: t('반복', 'STEADY') })[period];
    const label = () => t('가상 인물 혈장', 'Profile plasma') + ' · ' + stamp();
    function preset() {
      const k = val('study'),
        priors = A.choices[k];
      show('prior-label', priors.length > 1);
      html('prior', priors.map((p) => `<option value="${p}">${drugs(t)[p]}</option>`).join(''));
      node('weeks').max = D.weeks[k];
      set('weeks', D.weeks[k]);
      set('limit', A.context(k, priors[0], val('smoke')).cut);
    }
    preset();
    listen('study', 'change', () => {
      preset();
      api.draw();
    });
    for (const k of ['prior', 'smoke']) listen(k, 'change', api.draw);
    toggle('section', (k) => {
      panel = k;
      api.draw();
    });
    toggle('day', (k) => {
      period = k;
      api.draw();
    });
    toggle('split', (k) => {
      two = k === 'two';
      api.draw();
    });
    function render(q, base, people, canAdvance, m) {
      const cfg = A.context(val('study'), val('prior'), val('smoke'));
      const split = cfg.combination && two;
      const row = A.paths(A.forecast(q, cfg), days[period], split);
      mark('section', panel);
      mark('day', period);
      mark('split', two ? 'two' : 'one');
      show('spacing', cfg.combination);
      for (const k of ['person', 'cohort', 'study', 'plasma'])
        show(k === 'study' ? 'study-panel' : k, panel === k);
      const legend = cfg.combination
        ? t('실선', 'Solid') +
          ' ' +
          (split ? '5 mg × 2' : '10 mg × 1') +
          ' · ' +
          t('점선', 'Dashed') +
          ' ' +
          (split ? '10 mg × 1' : '5 mg × 2')
        : row.mg + ' mg × 1';
      write('regimen', legend);
      write('area', 'AUC₀₋₂₄ ' + num(row.curve.read(24).auc) + ' ng·h/mL');
      if (panel === 'person') person.render(row, base, canAdvance);
      else if (panel === 'cohort') cohort.render(people, cfg);
      else if (panel === 'study') study.render(cfg.study);
      else plot.render(m);
      return row;
    }
    return {
      render,
      stamp,
      label,
      clock(m) {
        if (panel === 'plasma') plot.clock(m);
      },
      clear: person.clear,
      dispose() {
        person.clear();
        cohort.release();
      },
    };
  }
  S.TrialTransferUI = Object.freeze({ markup, bar, scene, create });
})(globalThis.HWMStudio);
