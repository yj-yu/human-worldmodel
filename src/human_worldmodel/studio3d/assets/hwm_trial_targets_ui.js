/* Shared outcome panel. One set of assay assumptions travels between
 * the cohort and the disposable individual editor. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    C = S.TrialCharts,
    R = S.TrialTargets;
  const { num, signed } = C,
    rate = (v, d = 2) => num(100 * v, d) + '%';
  const tag = (k) => 'vp-t-' + k;
  const btn = (id, name) => V.btn(tag(id), name);
  const slider = (id, label, lo, hi, step, v) =>
    `<label class="vp-adjust"><span>${label}</span><input id="xp-vp-t-${id}" type="range" min="${lo}" max="${hi}" step="${step}" value="${v}"><output id="xp-vp-t-${id}-out" for="xp-vp-t-${id}"></output></label>`;
  function markup(t) {
    const active = t('약물군', 'Active'),
      control = t('대조군', 'Control');
    return `<section id="xp-vp-t-panel" class="vp-lab">
 <div class="xp-row"><h4 id="xp-vp-t-title"></h4>${btn('swap', t('개인별 보기', 'View profile'))}</div>
 <div class="vp-lab" id="xp-vp-t-edit" hidden>
 ${slider('a1c', t('초기 HbA1c', 'Initial HbA1c'), 6.5, 10.5, 0.01, 8)}
 ${slider('egfr', 'eGFR <small>mL/min/1.73m²</small>', 30, 135, 1, 100)}
 </div>
 <div class="vp-ribbon vp-t-window">
 <div class="vp-t-readings" role="status" aria-live="polite" aria-atomic="true">
 <div><small id="xp-vp-t-label">${active}</small><strong id="xp-vp-t-active"></strong></div>
 <div><small>${control}</small><strong id="xp-vp-t-control"></strong></div>
 <div><small>${t('두 군의 차이', 'Difference')}</small><strong id="xp-vp-t-gap"></strong></div></div>
 <div class="vp-t-axis"><div class="vp-t-y"><span>100%</span><span>50%</span><span>0%</span></div>
 <div class="vp-t-plot" id="xp-vp-t-plot" aria-hidden="true"></div>
 <div class="vp-t-x" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span>${num(6 + i / 2)}</span>`).join('')}</div></div>
 <div class="vp-t-limit">
 ${slider('limit', t('HbA1c 기준', 'HbA1c cutoff'), 6, 9, 0.05, 7)}
 <div class="xp-row">${V.group(tag('quick'), { 6.5: '6.5%', '7.0': '7.0%', '8.0': '8.0%' })} ${btn('reset', t('초기화', 'Reset'))}</div></div>
 <small id="xp-vp-t-scope"></small>
 </div>
 <div class="vp-alert" id="xp-vp-t-flag" hidden></div>
 <section id="xp-vp-t-person" class="vp-lab" hidden>
  <div id="xp-vp-t-comparison"></div>
  <small>${t('개인차를 켜면 같은 측정값에서 미관측 요인을 다시 표집합니다. 3D에는 선택한 한 명의 혈장 농도를 표시합니다. 화면에서 바꾼 조건은 집단에 합치지 않습니다.', 'With variability on, latent effects are redrawn for matching profiles. The 3D view follows one participant. Edits stay separate from cohort totals.')}</small>
 </section>
 <section id="xp-vp-t-groups" class="vp-lab">
 <div class="xp-row"><h4>${t('집단별 도달률', 'Rates by group')}</h4>
 ${V.select(tag('by'), t('나누는 기준', 'Group by'), { age: t('연령', 'Age'), sex: t('기록된 성별', 'Recorded sex'), group: t('조사상 인종·민족', 'Survey race and ethnicity'), bmi: 'BMI', renal: 'eGFR', a1c: t('초기 HbA1c', 'Initial HbA1c') })}</div>
 <div id="xp-vp-t-rows"></div><small id="xp-vp-t-note"></small></section>
 <details id="xp-vp-t-noise"><summary id="xp-vp-t-assumptions"></summary>
  <p>${t('약물 외 요인으로 생기는 HbA1c 변화를 가정합니다. 두 군에 같은 평균과 표준편차를 쓰고, 추가 변동은 정규분포로 계산합니다. 이 가정은 도달률 화면에만 적용됩니다.', 'Assume the same mean and SD for background HbA1c change in both arms. Residual changes follow a normal distribution. Only this rates view changes.')}</p>
  ${slider('drift', t('평균 변화', 'Mean shift'), -1, 1, 0.05, 0)}
  ${slider('sd', t('표준편차', 'SD'), 0, 2, 0.05, 0.6)}
  <small id="xp-vp-t-noise-note"></small>
 </details>
 <div class="vp-t-band">
  <div class="xp-row"><h4>${t('6.5% 이상 7% 미만', '6.5% to below 7%')}</h4><small>${t('고정 구간', 'Fixed interval')}</small></div>
  <div id="xp-vp-t-bars"></div>
  <small id="xp-vp-t-ceiling"></small>
  <div class="xp-row vp-t-check"><small>${t('한국 시험 2건 · 공개 등록 결과 4건', '2 Korean trials · 4 registry results')}</small>${btn('check', t('실제 도달률과 비교 →', 'Compare published rates →'))}</div>
 </div>
 <details id="xp-vp-t-pair"><summary>${t('약물군에서만 기준을 통과할 비율은?', 'What fraction would qualify only on treatment?')}</summary>
   <p>${t('같은 사람에게 약물을 쓴 경우와 안 쓴 경우를 모두 관찰할 수는 없습니다. 사람마다 두 조건의 배경 변동이 어떻게 함께 움직이는지 바꾸면, 군별 비율이 같아도 아래 값은 달라집니다.', 'Each real participant can be observed in only one arm. Different ways of pairing residual outcomes across arms preserve both rates and change the overlap.')}</p>
   <div id="xp-vp-t-bounds"></div><p id="xp-vp-t-explain"></p>
 </details>
 <details id="xp-vp-t-linkage"><summary>${t('모든 사람에게 같은 평균 약효를 적용하면?', 'What if everyone had the same average change?')}</summary>
  <div id="xp-vp-t-models"></div>
  <p>${t('개인별 계산은 각 사람의 초기값에 그 사람의 모의 약효를 더합니다. 공통 평균은 모두에게 같은 약효를 더합니다. 독립 조합은 초기값과 약효를 모든 조합으로 짝짓습니다. 평균 변화량은 같습니다.', 'Linked responses keep each simulated effect with its own baseline. A common mean applies the same effect to everyone. Independent assignment uses all combinations of baselines and effects. All preserve mean change.')}</p>
 </details>
 <small>${t('연구용 모의 비율입니다. 특정인의 치료 성공률이나 진료 기준으로 사용할 수 없습니다.', 'Research scenarios only. These rates cannot estimate treatment success for a particular person or guide care.')}</small>
 </section>`;
  }
  // Keep the plotted fraction and cutoff on the same axis. At zero SD
  // the empirical distribution has vertical jumps, including exact ties.
  function trace(view) {
    const x = (b) => 200 * (b - 6),
      y = (v) => 150 * (1 - v);
    if (!view.sd) {
      return view.steps().map((items) => {
        const coords = [];
        let prev = items.findIndex((v) => v >= 6);
        if (prev < 0) prev = items.length;
        const level = (i) => y(i / items.length).toFixed(3);
        coords.push(`M0 ${level(prev)}`);
        for (let j = prev; j < items.length && items[j] < 9; j++) {
          if (j + 1 < items.length && items[j + 1] === items[j]) continue;
          coords.push(`H${x(items[j]).toFixed(3)}V${level(j + 1)}`);
        }
        return coords.join('') + 'H600';
      });
    }
    const points = Array.from({ length: 61 }, (_, j) => view.rates(6 + j / 20));
    return ['control', 'linked'].map((k) =>
      points.map((v, i) => `${i ? 'L' : 'M'}${i * 10} ${y(v[k]).toFixed(3)}`).join(''),
    );
  }
  function graphic(paths, limit, v) {
    const x = (limit - 6) * 200,
      color = ['#99baff', '#61e8cd'];
    const guides =
      [0, 37.5, 75, 112.5, 150].map((a) => `M0 ${a}H600`).join('') +
      [0, 100, 200, 300, 400, 500, 600].map((a) => `M${a} 0V150`).join('');
    const line = (d, j) =>
      `<path d="${d}" fill="none" stroke="${color[j]}" stroke-width="2.2" vector-effect="non-scaling-stroke" ${j ? '' : 'stroke-dasharray="5 4"'}/>`;
    return `<svg viewBox="0 0 600 150" preserveAspectRatio="none" focusable="false"><path d="${guides}" stroke="#294152" fill="none"/><rect x="100" y="0" width="100" height="150" fill="#76EBD2" opacity=".06"/>
 <path d="${paths[1]}L600 150 0 150Z" fill="#46d6be" opacity=".085"/>${line(paths[0], 0)}${line(paths[1], 1)}
 <path d="M${x} 0V150" stroke="#ffca8e" stroke-width="1.2" vector-effect="non-scaling-stroke"/>
 </svg>${['control', 'linked'].map((key, i) => `<i style="top:${100 * (1 - v[key])}%;left:${x / 6}%;border-color:${color[i]}"></i>`).join('')}`;
  }
  function create({
    node,
    bind,
    listen,
    toggle,
    mark,
    t,
    html,
    write,
    show,
    set,
    val,
    choose,
    updateEditor,
    switchScope,
  }) {
    const active = t('약물군', 'Active'),
      control = t('대조군', 'Control'),
      pp = t('%p', 'pp');
    const delta = (r) => signed(100 * (r.linked - r.control));
    const labels = {
      age: ['20–44', '45–64', '65–79'],
      sex: [t('여성', 'Female'), t('남성', 'Male')],
      group: Object.values(S.TrialView.groups(t)),
      bmi: ['<25', '25–<30', '≥30'],
      renal: ['<60', '60–<90', '≥90'],
      a1c: ['<7%', '7–<8%', '≥8%'],
    };
    const band = (k, q) =>
      ({
        age: q.age < 45 ? 0 : q.age < 65 ? 1 : 2,
        sex: q.female ? 0 : 1,
        group: q.group,
        bmi: q.bmi < 25 ? 0 : q.bmi < 30 ? 1 : 2,
        renal: q.egfr < 60 ? 0 : q.egfr < 90 ? 1 : 2,
        a1c: q.a1c < 7 ? 0 : q.a1c < 8 ? 1 : 2,
      })[k];
    let state, paths, view, base, overall;
    const whenCurrent = () => !node('t-panel').parentElement.hidden;
    function changeTarget(v) {
      set('t-limit', v);
      refresh();
    }
    const noise = { sd: 0.6, drift: 0 };
    bind('t-reset', () => {
      set('t-limit', 7);
      noise.sd = 0.6;
      noise.drift = 0;
      update();
    });
    bind('t-swap', () => switchScope(!state.edited));
    toggle('t-quick', changeTarget);
    listen('t-limit', 'input', refresh);
    listen('t-by', 'change', refresh);
    for (const key of ['sd', 'drift'])
      listen('t-' + key, 'input', () => {
        noise[key] = +val('t-' + key);
        update();
      });
    for (const key of ['a1c', 'egfr'])
      listen('t-' + key, 'input', () => {
        set(key, val('t-' + key));
        updateEditor(key);
      });
    listen('t-plot', 'click', (e) => {
      const area = node('t-plot').getBoundingClientRect();
      if (area.width > 0) changeTarget(Math.round(((e.clientX - area.x) / area.width) * 60) / 20 + 6);
    });
    listen('t-rows', 'click', (e) => {
      const button = e.target.closest('button[data-pick]');
      if (!button) return;
      const i = Number(button.dataset.pick);
      choose(i);
      node('t-swap').focus({ preventScroll: true });
      if (node('view').getBoundingClientRect().bottom <= node('overview').getBoundingClientRect().top)
        node('view').scrollIntoView({ block: 'start' });
    });
    function background() {
      return { ...noise, weeks: state.cfg.weeks };
    }
    function compareRows(threshold, a) {
      const before = base.rates(threshold),
        ref = overall.rates(threshold);
      const rows = [
        [t('집단', 'Cohort'), ref],
        [t('원본', 'Original'), before],
        [t('현재', 'Current'), a],
      ];
      html(
        't-comparison',
        V.table(
          ['', active, control, 'Δ ' + pp],
          rows.map(([name, r]) => [name, rate(r.linked), rate(r.control), delta(r)]),
        ),
      );
    }
    function groups(threshold) {
      const key = val('t-by'),
        rows = state.sim.rows,
        arr = labels[key].map(() => []);
      rows.forEach((r, i) => arr[band(key, r.q)].push(i));
      const ranks = arr
        .map((ids, k) => {
          if (!ids.length) return '';
          const r = R.evaluate(R.cohort(ids.map((i) => rows[i])), background()).rates(threshold);
          ids.sort((a, b) => rows[a].y.deltaA1c - rows[b].y.deltaA1c);
          const pick = ids[Math.floor((ids.length - 1) / 2)];
          const tag = labels[key][k];
          const tip = t(
            `${tag}의 중앙값 근처 사례 ${C.id(rows[pick].q.id)} 선택`,
            `Select ${C.id(rows[pick].q.id)} near the median change in ${tag}`,
          );
          return `<button type="button" class="vp-t-row" title="${tip}" aria-label="${tip} · n ${ids.length} · ${active} ${rate(r.linked, 1)} · ${control} ${rate(r.control, 1)} · Δ ${delta(r)} ${pp}" data-pick="${pick}" aria-pressed="${ids.includes(state.index)}"><span>${tag}</span><span>${ids.length}${ids.length < 30 ? '*' : ''}</span><span>${rate(r.linked, 1)}</span><span>${rate(r.control, 1)}</span><span>${signed(100 * (r.linked - r.control), 1)}</span></button>`;
        })
        .join('');
      html(
        't-rows',
        `<div class="vp-t-row"><span>${t('분류', 'Group')}</span><span>n</span><span>${active}</span><span>${control}</span><span>Δ ${pp}</span></div>${ranks}`,
      );
      const notes = [
        t(
          '행을 누르면 HbA1c 변화가 해당 집단의 중앙값에 가까운 가상 인물을 선택합니다.',
          'Select a row to see a participant near that group’s median change in HbA1c.',
        ),
      ];
      if (key === 'group') notes.push(S.TrialView.groupInfo(t));
      if (arr.some((ids) => ids.length > 0 && ids.length < 30))
        notes.push(
          t(
            '* 가상 인원이 30명 미만으로 값이 불안정할 수 있습니다.',
            '* Fewer than 30 draws. Results can be unstable.',
          ),
        );
      if (arr.some((ids) => !ids.length))
        notes.push(t('인원이 없는 집단은 생략합니다.', 'Groups with no participants are omitted.'));
      write('t-note', notes.join(' '));
    }
    function pairing(r) {
      html(
        't-bounds',
        V.table(
          ['', t('최소', 'Min'), t('최대', 'Max'), t('독립 가정', 'Independent')],
          [
            [t('약물군만', 'Only active'), r.only_active],
            [t('대조군만', 'Only control'), r.only_control],
          ].map(([name, v]) => [name, rate(v.min), rate(v.max), rate(v.independent_errors)]),
        ),
      );
      write(
        't-explain',
        t(
          `두 비율의 차이는 ${delta(r)}%p로 유지됩니다. 최소와 최대는 모형에서 가능한 범위입니다. 통계적 신뢰구간은 따로 추정하지 않았습니다.`,
          `Their difference stays at ${delta(r)} pp. Bounds describe possible pairings. Sampling uncertainty is not estimated.`,
        ),
      );
      html(
        't-models',
        V.table(
          [t('약효 배정', 'Assignment'), active, control, 'Δ ' + pp],
          [
            [t('개인별', 'Linked'), r.linked],
            [t('공통 평균', 'Mean'), r.mean],
            [t('독립 조합', 'Independent'), r.independent],
          ].map(([name, z]) => [name, rate(z), rate(r.control), signed(100 * (z - r.control))]),
        ),
      );
    }
    function bandBars() {
      const low = view.rates(6.5),
        high = view.rates(7);
      html(
        't-bars',
        ['linked', 'control']
          .map((k, j) => {
            const value = high[k] - low[k];
            return `<div><span>${j ? control : active}</span><i><b style="width:${rate(value, 4)}"></b></i><strong>${rate(value)}</strong></div>`;
          })
          .join(''),
      );
      const ceiling = view.sd ? 2 * S.TrialLevels.normal(0.25 / view.sd) - 1 : 1;
      write(
        't-ceiling',
        view.sd
          ? t(
              `그래프에서 옅게 칠한 구간입니다. 현재 오차 폭에서는 평균을 어디로 옮겨도 이 구간의 기대 비율이 ${rate(ceiling)}를 넘지 않습니다. 표본에서 관측한 비율은 더 높을 수 있습니다.`,
              `The shaded interval can hold at most ${rate(ceiling)} in expectation under this residual SD, for any set of predicted means. Sample proportions may be higher.`,
            )
          : t(
              '변동을 추가하지 않고 구간에 들어온 비율을 셉니다.',
              'Counts inside the shaded interval without added variation.',
            ),
      );
    }
    function update() {
      if (!state || !whenCurrent()) return;
      const opts = background();
      const build = (data) => R.evaluate(data, opts);
      view = build(state.sample);
      if (state.edited) {
        base = build(state.original);
        overall = build(state.cohort);
      }
      paths = trace(view);
      for (const key of ['sd', 'drift']) {
        node('t-' + key).disabled = !opts.weeks;
        set('t-' + key, view[key]);
      }
      write('t-sd-out', num(view.sd, 2) + ' ' + pp);
      write('t-drift-out', signed(view.drift) + ' ' + pp);
      write(
        't-assumptions',
        t(
          `배경 변화 ${signed(view.drift)}%p · 표준편차 ${num(view.sd, 2)}%p`,
          `Background change ${signed(view.drift)} pp · SD ${num(view.sd, 2)} pp`,
        ),
      );
      write(
        't-noise-note',
        opts.weeks
          ? t(
              '두 값을 0으로 두면 초기값과 모의 약효만 사용합니다.',
              'Set both to zero to retain just baseline and the simulated drug effect.',
            )
          : t(
              '0주에는 초기값이 알려져 있어 두 값을 0으로 고정합니다.',
              'Week zero uses the known baseline with no drift or noise.',
            ),
      );
      show('t-flag', !!view.flagged);
      if (view.flagged)
        write(
          't-flag',
          t(
            `잔여 변동을 더하기 전 HbA1c가 4% 미만인 모의 결과 ${view.flagged}건도 포함했습니다. 비현실적일 수 있습니다.`,
            `Includes ${view.flagged} modeled means below 4% before residual noise. These values may be implausible.`,
          ),
        );
      bandBars();
      refresh();
    }
    function refresh() {
      if (!state || !whenCurrent()) return;
      const limit = +val('t-limit'),
        r = view.compare(limit);
      const k = num(limit, 2);
      write('t-title', t(`HbA1c ${k}% 미만 도달률`, `HbA1c below ${k}%`));
      write('t-label', active + ' · ' + state.cfg.mg + ' mg');
      write('t-active', rate(r.linked));
      write('t-control', rate(r.control));
      write('t-gap', delta(r) + t('%p', ' pp'));
      write('t-limit-out', k + '%');
      mark('t-quick', num(limit, 2).endsWith('0') ? num(limit) : '');
      html('t-plot', graphic(paths, limit, r));
      if (state.edited) compareRows(limit, r);
      else groups(limit);
      pairing(r);
    }
    function render(sim, cfg, index, seed, edited = null) {
      const mount = node(edited ? 'targets' : 't-cohort');
      if (node('t-panel').parentElement !== mount) mount.append(node('t-panel'));
      const original = sim.rows[index].q;
      const id = C.id(original.id);
      show('t-person', !!edited);
      show('t-edit', !!edited);
      show('t-groups', !edited);
      write('t-swap', edited ? t('집단 도달률', 'Cohort rates') : t(`${id}의 조건 보기`, `Match ${id}`));
      const week = cfg.weeks + t('주', 'w');
      const subject = edited
        ? cfg.variable
          ? t('같은 조건 1,024회', '1,024 matching draws')
          : t('미관측 개인차 고정', 'Latent effects fixed')
        : t(`가상 성인 ${sim.rows.length}명`, `${sim.rows.length} synthetic adults`);
      write(
        't-scope',
        week +
          ' · ' +
          subject +
          ' · ' +
          t(
            '가로축은 기준값, 세로축은 그 미만인 모의 비율입니다.',
            'Horizontal axis shows the cutoff. Vertical axis shows the modeled fraction below it.',
          ),
      );
      if (!edited && state?.sim === sim && state.cfg === cfg && !state.edited) {
        state.index = index;
        refresh();
        return;
      }
      state = { index, sim, cfg, edited, cohort: R.cohort(sim.rows) };
      if (edited) {
        const options = { ...cfg, seed };
        state.original = R.profile(original, options);
        state.sample = edited === original ? state.original : R.profile(edited, options);
        for (const key of ['a1c', 'egfr']) {
          set('t-' + key, edited[key]);
          write('t-' + key + '-out', key === 'egfr' ? num(edited[key]) : num(edited[key], 2) + '%');
        }
      } else state.sample = state.cohort;
      update();
    }
    return {
      render,
      clear() {
        state = paths = view = base = overall = null;
      },
    };
  }
  S.TrialTargetsUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
