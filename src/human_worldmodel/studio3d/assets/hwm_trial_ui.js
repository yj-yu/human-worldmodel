/* Interactive virtual trial. Personal edits are temporary comparisons
 * against one synthetic profile. They never enter a cohort or export. */
(function (S) {
  'use strict';
  const T = S.Trial,
    C = S.TrialCharts,
    V = S.ExposureView,
    U = S.TrialView;
  const { num, signed, palette, digits, units } = C;
  const { max, min, abs, round, floor } = Math;
  function create(api, scene, initial) {
    const { q, on, t, click, group, press, download, signal } = api;
    const node = (k) => q(U.id(k)),
      write = (k, s) => {
        const el = node(k);
        if (el.textContent !== String(s)) el.textContent = s;
      },
      html = (k, s) => {
        node(k).innerHTML = s;
      },
      bind = (k, fn) => click(U.id(k), fn),
      show = (k, yes) => (node(k).hidden = !yes),
      listen = (k, evt, fn) => on(node(k), evt, fn),
      toggle = (k, fn) => group(U.id(k), fn),
      mark = (k, v) => press(U.id(k), v),
      set = (k, value) => {
        node(k).value = value;
      },
      val = (k) => node(k).value;
    const stage = q('stage'),
      origin = stage.parentElement,
      sibling = stage.nextElementSibling;
    const pp = t('%p', 'pp'),
      yr = t('세', 'y'),
      wk = t('주', 'w');
    const names = U.groups(t);
    let active = false,
      visible = true,
      started = false,
      index = 0,
      selection = 'vein',
      layer = 'body',
      minute = initial.trialSection === 'plasma' ? 780 : 90,
      playId = 0,
      previous = 0,
      playing = false,
      page = initial.trialPage || 'overview',
      axis = 'fpg',
      metric = 'deltaA1c',
      split = 'age',
      track = 'deltaA1c',
      design = { ...T.defaults, ...(initial.recruitment || {}) },
      protocol = { ...T.standard },
      people,
      sim,
      editor,
      edited = false,
      kinetic,
      originalCurve,
      selected,
      baselineRow,
      pinned,
      frame = 0,
      weightMode = false;
    const cloud = C.cloud(
      node('cloud'),
      t,
      (i) => choose(i),
      () => openPage('individual'),
      signal,
    );
    let lens = initial.intersections ? 'cells' : initial.targets ? 'targets' : 'scatter';
    const targets = S.TrialTargetsUI.create({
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
      switchScope(individual) {
        if (individual) {
          openPage('individual');
          personal.switchLens('targets');
        } else {
          lens = 'targets';
          openPage('overview');
        }
      },
    });
    const cross = S.TrialCellsUI.create({
      node,
      bind,
      listen,
      set,
      val,
      t,
      html,
      write,
      choose,
      draw,
      editPerson,
      download,
      signal,
      scatter: () => {
        selectLens('scatter');
        node('overview').scrollIntoView({ block: 'start' });
      },
    });
    function selectLens(k) {
      lens = k;
      overview();
    }
    toggle('x-lens', selectLens);
    function editPerson() {
      openPage('individual');
      personal.switchLens('pair');
    }
    let designReturn = 'overview';
    const isScreen = () => page === 'screening';
    const isJoint = () => page === 'joint';
    const isMatched = () => page === 'matching' || isJoint();
    const joint = S.TrialJointUI.create({
      node,
      bind,
      listen,
      toggle,
      mark,
      t,
      draw,
      visible: () => active && isJoint(),
      byAge: initial.byAge,
    });
    let pairedCurve = null,
      pairedSide = 'a';
    const matched = S.TrialMatchingUI.create({
      node,
      bind,
      listen,
      toggle,
      mark,
      t,
      draw,
      initial: initial.trialStrata,
      reference: editPerson,
    });
    bind('compare-inputs', () => {
      if (!node('edit-error').hidden) return;
      matched.useProfile(editor, design);
      openPage('matching');
    });
    const eligibility = S.TrialScreenUI.create({
      node,
      t,
      bind,
      listen,
      show,
      val,
      set,
      write,
      html,
      draw,
      enroll,
    });
    function enroll(screen, personId) {
      const next = { ...design, screen };
      const fresh = T.generate(next);
      if (!fresh.length) return;
      design = next;
      people = fresh;
      index = Math.max(
        0,
        fresh.findIndex((q) => q.id === personId),
      );
      editor = null;
      edited = false;
      clearCase();
      simulate();
      openPage('overview');
    }
    bind('s-open', () => openPage('screening'));
    bind('s-clear', () => enroll(null, people[index].id));
    const parallel = S.TrialParallelUI.create({
      node,
      t,
      bind,
      listen,
      show,
      val,
      set,
      write,
      html,
      draw,
      openPage,
      download,
      signal,
    });
    bind('r-export', () => parallel.save(design, protocol));
    const isCase = () => page === 'individual';
    const personal = S.TrialVariationUI.create({
      node,
      t,
      on,
      bind,
      listen,
      toggle,
      mark,
      write,
      html,
      show,
      set,
      val,
      draw,
      change,
      updateEditor,
      lens: initial.trialLens,
      follow,
      seek,
    });
    let check,
      previousMinute = null;
    const sampling = () => isCase() && personal.levels();
    const renal = S.TrialRenalUI.create({ node, t, listen, toggle, mark, draw, write, show, html, set, val });
    const maskedKidney = () => isCase() && personal.kidney();
    const isVisit = () => isCase() && personal.followup();
    const isPioneer = () => isCase() && personal.pioneer();
    const isTransfer = () => isCase() && personal.transfer();
    const studyOutside = (q) => (isPioneer() ? S.TrialPioneer : S.TrialFollowup).outside(q);
    function nextStudy() {
      for (let i = 1; i <= people.length; i++) {
        const j = (index + i) % people.length;
        if (!studyOutside(people[j]).length) return j;
      }
      return -1;
    }
    const replayControls = {
      t,
      node,
      write,
      html,
      val,
      set,
      show,
      bind,
      listen,
      toggle,
      mark,
      draw,
      next() {
        const i = nextStudy();
        if (i === index) restore();
        else if (i !== -1) choose(i);
      },
    };
    const study = S.TrialFollowupUI.create(replayControls);
    const pioneerLab = S.TrialPioneerUI.create({
      ...replayControls,
      moveTo(m) {
        stop();
        minute = m;
        draw();
      },
    });
    const records = S.TrialRecordUI.create({
      ...replayControls,
      section: initial.trialSection,
      download,
      paint,
      on,
      patch: patchEditor,
      restore,
    });
    const transferLab = S.TrialTransferUI.create({
      ...replayControls,
      section: initial.trialSection,
      patch: patchEditor,
      design() {
        openPage('design');
        designReturn = 'individual';
      },
      choose(i) {
        if (i === index) restore();
        else choose(i);
      },
      moveTo(m) {
        stop();
        minute = m;
        paint();
      },
    });
    let kidneyView = null;
    const trialLevels = S.TrialLevelsUI.create({
      node,
      bind,
      listen,
      toggle,
      mark,
      write,
      show,
      set,
      val,
      t,
      draw,
      seek,
      choose,
      context: () => ({ people, index, edited, design }),
      order: !!initial.order,
      signal,
      openStudy: () => {
        openPage('evidence');
        check('calibration');
      },
    });
    let rateReturn = null;
    bind('t-check', () => {
      rateReturn = isCase() ? 'individual' : 'overview';
      openPage('evidence');
      check('korea');
      node('korea').scrollIntoView({ block: 'start' });
    });
    bind('k-open', () => {
      if (rateReturn === 'individual') {
        openPage('individual');
        personal.switchLens('targets');
      } else {
        lens = 'targets';
        openPage('overview');
      }
      rateReturn = null;
      node('t-panel').scrollIntoView({ block: 'start' });
    });
    bind('cal-lab', () => {
      openPage('individual');
      personal.switchLens('levels');
    });
    function clearCase() {
      records.clear();
      transferLab.clear();
      kidneyView = null;
      pioneerLab.clear();
      study.clear();
      renal.clear();
      trialLevels.clear();
      personal.clear();
    }
    const numField = (k) => node(k).valueAsNumber;
    function warning(k, s = '') {
      write(k, s);
      show(k, !!s);
      if (k === 'edit-error') node('compare-inputs').disabled = !!s;
    }
    function read(k, focus = true) {
      const el = node(k);
      if (!el.validity.valid || !Number.isFinite(el.valueAsNumber)) {
        if (focus) el.focus();
        throw RangeError(
          el.closest('label')?.firstElementChild?.textContent + ' · ' + el.min + ' – ' + el.max,
        );
      }
      return el.valueAsNumber;
    }
    function sex(f) {
      return f ? t('여성', 'Female') : t('남성', 'Male');
    }
    const code = (q) => C.id(q.id);
    function settings() {
      show('weights', val('mix') === 'custom');
      show('ratio-box', val('sex') === 'custom');
    }
    function loadDesign(d) {
      for (const k of ['n', 'seed', 'low', 'high']) set(k, d[k]);
      const f = d.femaleShare;
      set('sex', f === null ? 'survey' : f === 1 ? 'f' : f === 0 ? 'm' : f === 0.5 ? 'half' : 'custom');
      set('ratio', f == null ? 50 : +(f * 100).toFixed(4));
      set('model', d.mode);
      set(
        'mix',
        Array.isArray(d.mix)
          ? d.mix.every((v) => v === d.mix[0])
            ? 'balanced'
            : 'custom'
          : d.mix || 'survey',
      );
      T.groups.forEach((_, i) => set('mix-' + i, Array.isArray(d.mix) ? d.mix[i] : 20));
      settings();
      warning('design-error');
    }
    function apply() {
      try {
        const n = read('n'),
          seed = read('seed'),
          low = read('low'),
          high = read('high');
        if (high < low) {
          node('high').focus();
          throw RangeError(
            t('최대 연령은 최소 연령 이상이어야 합니다.', 'Maximum age must be at least minimum age.'),
          );
        }
        const femaleShare =
          val('sex') === 'custom' ? read('ratio') / 100 : { survey: null, half: 0.5, f: 1, m: 0 }[val('sex')];
        const choice = val('mix');
        const mix =
          choice === 'custom'
            ? T.groups.map((_, i) => read('mix-' + i))
            : choice === 'survey'
              ? null
              : choice === 'balanced'
                ? T.groups.map(() => 20)
                : choice;
        if (Array.isArray(mix) && !mix.some((w) => w > 0)) {
          node('mix-0').focus();
          throw RangeError(
            t('한 집단 이상에 양수 비중을 입력하세요.', 'Enter a positive share for at least one group.'),
          );
        }
        const next = { n, seed, low, high, femaleShare, mix, mode: val('model') };
        const fresh = T.generate(next);
        if (JSON.stringify(design.mix) !== JSON.stringify(next.mix)) split = 'group';
        else if (design.femaleShare !== next.femaleShare) split = 'sex';
        else if (design.low !== low || design.high !== high) split = 'age';
        set('split', split);
        design = next;
        people = fresh;
        index = 0;
        edited = false;
        editor = null;
        clearCase();
        simulate();
        openPage(designReturn);
        node(
          designReturn === 'parallel'
            ? 'r-recruit'
            : designReturn === 'individual'
              ? 'tr-design'
              : 'design-open',
        ).focus({ preventScroll: true });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        warning('design-error', error.message);
      }
    }
    function simulate() {
      if (!people) people = T.generate(design);
      sim = T.simulate(people, protocol);
    }
    function choose(i) {
      if (i === index) return;
      index = i;
      editor = null;
      clearCase();
      edited = false;
      if (isCase()) loadEditor();
      draw();
    }
    function breakdown() {
      const xs = T.strata(sim.rows, split);
      const labels =
        split === 'age'
          ? ['20–44' + yr, '45–64' + yr, '65–79' + yr]
          : split === 'sex'
            ? [sex(true), sex(false)]
            : Object.values(names);
      const stat = { deltaA1c: 'h', deltaFpg: 'f', auc: 'auc' }[metric],
        d = digits(metric),
        unit = units(metric, t);
      const list = xs.map((a, i) => ({ ...a, label: labels[i], i })).filter((a) => a.summary);
      const range = list.map((a) => a.summary[stat]),
        lo = min(0, ...range.map((v) => v.p10)),
        hi = max(0, ...range.map((v) => v.p90));
      const x = (v) => 4 + (92 * (v - lo)) / max(0.00001, hi - lo);
      const heading = `<div class="vp-bands vp-head"><span>${t('구성', 'Strata')}</span><span>n</span><span>${t('중앙 80%', 'Middle 80%')}</span><span>${t('평균', 'Mean')} · ${unit}</span></div>`;
      html(
        'breakdown',
        heading +
          list
            .map((a) => {
              const b = a.summary[stat],
                color = palette[a.i];
              const title = `${a.label} · ${num(b.p10, d)} – ${num(b.p90, d)} ${unit}`;
              return `<div class="vp-bands" style="--tone:${color}"><span><i></i>${a.label}</span><span>${a.summary.n}</span><span title="${title}" aria-label="${title}" role="img" class="vp-band"><i style="left:${x(b.p10)}%;width:${max(0.8, x(b.p90) - x(b.p10))}%"></i><b style="left:${x(b.median)}%"></b></span><strong>${num(b.mean, d)}</strong></div>`;
            })
            .join(''),
      );
      let note =
        split === 'group'
          ? U.groupInfo(t)
          : t(
              '막대는 모의 분포의 10~90백분위, 점은 중앙값입니다. 신뢰구간과 다릅니다.',
              'Bars span simulated percentiles 10–90. Dots mark medians. Model spread is distinct from statistical uncertainty.',
            );
      if (list.some((s) => s.summary.n < 30))
        note += ' ' + t('30명 미만 집단은 변동이 큽니다.', 'Groups below 30 are especially unstable.');
      write('break-note', note);
      const labelsByKey =
        split === 'group' ? T.groups : split === 'age' ? ['20-44', '45-64', '65-79'] : ['F', 'M'];
      const included = S.TrialData.checks.survey.included;
      const missing = list.filter((a) => !included.fast.includes(labelsByKey[a.i])).map((a) => a.label);
      const c = missing.join(', ');
      write(
        'coverage',
        missing.length
          ? t(
              `${c} — 2021~23년 미국 조사에서 공복검사 표본이 30명 미만이라 이 집단의 분포는 따로 검증하지 못했습니다.`,
              `${c} — fewer than 30 fasting records per stratum in the 2021–23 US survey. No separate fasting check for these strata.`,
            )
          : '',
      );
      show('coverage', !!missing.length);
    }
    function overview() {
      const a = sim.summary;
      const female = people.filter((x) => x.female).length;
      write(
        'count',
        t(
          '가상 성인 ' + a.n.toLocaleString('ko-KR') + '명',
          a.n.toLocaleString('en-US') + ' synthetic adults',
        ),
      );
      write(
        'design-note',
        `${design.low}–${design.high}${yr} · ${sex(true)} ${num((100 * female) / a.n, 0)}% · ${t('시드', 'Seed')} ${design.seed}`,
      );
      write('h', signed(a.h.mean));
      write('f', signed(a.f.mean, 1));
      write('auc', num(a.auc.mean, 0));
      write(
        'interval',
        `Δ HbA1c · ${t('모의 10~90백분위', 'Simulated P10–90')}  ${num(a.h.p10, 2)} ~ ${num(a.h.p90, 2)} ${pp}`,
      );
      warning(
        'tail',
        a.flagged
          ? t(
              `${a.flagged}명의 모의 HbA1c가 4% 미만입니다. 비현실적일 수 있어도 평균에서 제외하지 않았습니다. 개인별 위험을 뜻하지 않습니다.`,
              `${a.flagged} simulated endpoints below 4% may be implausible. Retained in means. Do not use as personal risk estimates.`,
            )
          : '',
      );
      const cells = lens === 'cells',
        rates = lens === 'targets';
      mark('x-lens', lens);
      show('scatter', !cells && !rates);
      show('remember', !cells && !rates);
      show('x-panel', cells);
      show('t-cohort', rates);
      if (rates) {
        cross.stop();
        write('x-context', t('두 군에 같은 가상 집단을 사용합니다', 'Same participants in both arms'));
        targets.render(sim, protocol, index, design.seed);
        return;
      }
      targets.clear();
      if (!cells) write('x-context', t('한 점이 한 사람입니다', 'One dot per participant'));
      if (cells) {
        cross.render(sim, protocol, design, index);
        return;
      }
      cross.stop();
      write('remember', pinned ? t('비교 해제', 'Unpin') : t('비교용 고정', 'Pin results'));
      show('pinned', !!pinned);
      if (pinned)
        html(
          'pinned',
          `<b>${t('고정한 결과', 'Pinned')} · ${pinned.info} · ${num(pinned.a.h.mean, 2)} ${pp}</b><p>${t('현재 − 고정', 'Current − pinned')} · Δ HbA1c ${signed(a.h.mean - pinned.a.h.mean)} ${pp} · Δ FPG ${signed(a.f.mean - pinned.a.f.mean, 1)} mg/dL · AUC ${signed(a.auc.mean - pinned.a.auc.mean, 0)}</p>`,
        );
      cloud({ rows: sim.rows, split, axis, metric }, index);
      write(
        'dot',
        code(people[index]) +
          ' · ' +
          [axis, metric]
            .map((k) => num(C.value(sim.rows[index], k), digits(k)) + ' ' + units(k, t))
            .join(' / '),
      );
      breakdown();
    }
    const fields = ['age', 'height', 'bmi', 'weight', 'duration', 'fpg', 'a1c', 'egfr'];
    let untouched = {};
    function loadEditor() {
      const q = people[index];
      untouched = {};
      weightMode = false;
      for (const k of fields) {
        const x = q[k];
        set(k, Number(x.toFixed(3)));
        untouched[k] = val(k);
      }
      set('female', q.female ? 'f' : 'm');
      set('category', T.groups[q.group]);
      set('creatinine', '');
      node('renal').open = false;
      warning('edit-error');
      editor = q;
      edited = false;
    }
    // Validate the complete sentence before updating either the number
    // fields or the active profile. Keep exact unedited generator values.
    function patchEditor(patch) {
      const useWeight = 'weight' in patch || (weightMode && !('bmi' in patch));
      const next = T.edit(editor, useWeight ? { weight: editor.weight, ...patch } : patch);
      const base = people[index];
      weightMode = useWeight;
      untouched = {};
      for (const k of fields) {
        const same = Math.abs(next[k] - base[k]) < 1e-12;
        const derived = k === (weightMode ? 'bmi' : 'weight');
        set(k, same || derived ? Number(next[k].toFixed(3)) : next[k]);
        if (same) untouched[k] = val(k);
      }
      set('female', next.female ? 'f' : 'm');
      set('category', T.groups[next.group]);
      set('creatinine', '');
      acceptEdit(next);
    }
    function readEdit() {
      const p = people[index],
        out = { female: val('female') === 'f', group: T.groups.indexOf(val('category')) };
      for (const k of fields) {
        if (k === (weightMode ? 'bmi' : 'weight')) continue;
        if ((k === 'fpg' && personal.masked()) || (k === 'egfr' && personal.kidney())) {
          out[k] = editor[k];
          continue;
        }
        const value = read(k, false);
        out[k] = val(k) === untouched[k] ? p[k] : value;
      }
      if (out.duration > out.age - 20)
        throw RangeError(
          t(
            `진단 후 기간은 0~${out.age - 20}년으로 입력하세요. 만 20세 이전 진단은 모형 범위를 벗어납니다.`,
            `Use 0–${out.age - 20} years since diagnosis. The model covers diagnosis from age 20.`,
          ),
        );
      const bmi = weightMode ? out.weight / (out.height / 100) ** 2 : out.bmi;
      if (bmi < 18 || bmi > 48)
        throw RangeError(
          t('키와 체중 조합이 BMI 18~48 범위를 벗어납니다.', 'Height and weight must yield a BMI of 18–48.'),
        );
      return T.edit(p, out);
    }
    function acceptEdit(next) {
      edited =
        fields.some((k) => abs(next[k] - people[index][k]) > 1e-8) ||
        next.female !== people[index].female ||
        next.group !== people[index].group;
      editor = next;
      warning('edit-error');
      draw();
    }
    function updateEditor(changed) {
      if (['height', 'weight', 'bmi'].includes(changed)) {
        weightMode = changed !== 'bmi';
        const h = numField('height') / 100;
        const v = weightMode ? numField('weight') / (h * h) : numField('bmi') * h * h;
        if (Number.isFinite(v) && v > 0) set(weightMode ? 'bmi' : 'weight', +v.toFixed(3));
      }
      try {
        acceptEdit(readEdit());
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;

        warning(
          'edit-error',
          error.message +
            ' ' +
            t('그래프에는 직전 유효값이 남아 있습니다.', 'The last valid values remain on screen.'),
        );
      }
    }
    function calculate() {
      try {
        const age = read('age'),
          f = val('female') === 'f',
          cr = read('creatinine');
        const v = T.filtration(age, f, cr);
        if (v < 30 || v > 135)
          throw RangeError(
            t(
              `계산한 eGFR ${num(v)}은 모형 범위 30–135 밖입니다.`,
              `Estimated eGFR ${num(v)} is outside the supported range 30–135.`,
            ),
          );
        set('egfr', +v.toFixed(2));
        updateEditor('egfr');
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        warning('edit-error', e.message);
      }
    }
    function trajectory() {
      const lines = [
        { color: '#9ab4fd', dashed: true, row: baselineRow },
        { color: palette[0], row: selected },
      ];
      for (const line of lines)
        line.series = Array.from({ length: 53 }, (_, week) => ({
          x: week,
          y: T.response(line.row.p, protocol.mg, week)[track],
        }));
      C.chart(node('track'), lines, 52, { x: protocol.weeks, y: selected.y[track] }, t, track);
      mark('trajectory', track);
      write(
        'track-note',
        protocol.weeks +
          wk +
          ' · ' +
          signed(selected.y[track], digits(track)) +
          ' ' +
          units(track, t) +
          ' · ' +
          t('점선 원본 · 실선 현재', 'Dashed original · solid current'),
      );
    }
    function contributions() {
      show('attribution', edited);
      if (!edited) return;
      const labels = {
        age: t('연령·기간', 'Age & duration'),
        female: t('기록된 성별', 'Recorded sex'),
        bmi: 'BMI',
        egfr: 'eGFR',
        group: t('인종·민족', 'Survey group'),
        a1c: t('초기 HbA1c', 'Initial HbA1c'),
        fpg: t('공복혈당', 'Fasting glucose'),
      };
      const effects = T.explain(baselineRow.q, editor, protocol);
      html(
        'effects',
        V.table(
          [t('바꾼 값', 'Edited'), 'Δ HbA1c · ' + pp, 'Δ FPG · mg/dL', 'AUC · ng·h/mL'],
          effects.map((a) => [labels[a.key], signed(a.deltaA1c, 3), signed(a.deltaFpg, 1), signed(a.auc, 1)]),
        ),
      );
    }
    function individual() {
      write('edit-title', code(selected.q) + ' · ' + t('개인 조건', 'Individual profile'));
      if (
        !personal.render(
          baselineRow.q,
          selected.q,
          protocol,
          design.seed,
          val('period') === 'repeat',
          minute,
          edited,
        )
      ) {
        if (personal.targets()) targets.render(sim, protocol, index, design.seed, selected.q);
        return;
      }
      contributions();
      write(
        'edit-note',
        protocol.variable
          ? t('같은 가상 인물의 무작위 효과 유지', 'Same latent effects in both profiles')
          : t('미관측 개인차 제외', 'Latent effects off'),
      );
      write(
        'typical',
        protocol.variable
          ? t('전체 개인차 끄기', 'Disable for all')
          : t('전체 개인차 적용', 'Enable for all'),
      );
      const a = baselineRow.y,
        b = selected.y;
      const row = (label, x, y, d) => [label, num(x, d), num(y, d), signed(y - x, d)];
      html(
        'counter',
        V.table(
          ['', t('원본', 'Original'), t('현재', 'Edited'), t('차이', 'Difference')],
          [
            row('Δ HbA1c · ' + pp, a.deltaA1c, b.deltaA1c, 3),
            row(t('Δ 공복혈당', 'Δ FPG') + ' · mg/dL', a.deltaFpg, b.deltaFpg, 1),
            row('AUC · ng·h/mL', a.auc, b.auc, 1),
            row('CL/F · L/h', baselineRow.p.cl, selected.p.cl, 2),
            row(t('초기값 + Δ HbA1c', 'Initial + Δ HbA1c') + ' · %', a.a1c, b.a1c, 2),
          ],
        ),
      );
      warning(
        'edit-tail',
        b.a1c < 4
          ? t(
              '4% 미만의 모의 결과는 불안정합니다. 개인의 위험이나 치료 기준으로 해석할 수 없습니다.',
              'The simulated endpoint below 4% may be implausible. No clinical or personal risk interpretation.',
            )
          : '',
      );
      trajectory();
    }
    function control() {
      set('background', protocol.background);
      set('smoking', protocol.smoking);
      set('variability', protocol.variable ? 'on' : 'off');
      set('baseline', protocol.measured ? 'measured' : 'latent');
      set('weeks', protocol.weeks);
      write('week', protocol.weeks + wk);
      mark('mg', protocol.mg);
      mark('layer', layer);
      mark('page', page);
    }
    function draw() {
      if (!active || !sim) return;
      control();
      const evidence = page === 'evidence';
      show('view', !evidence);
      const levels = sampling();
      if (levels && previousMinute === null) {
        stop();
        previousMinute = minute;
        minute = 480;
      } else if (!levels && previousMinute !== null) {
        stop();
        minute = previousMinute;
        previousMinute = null;
      }
      const visit = isVisit(),
        pioneer = isPioneer(),
        transfer = isTransfer();
      const record = page === 'records';
      if (!record) records.leave();
      show('rv-bar', record);
      show('rv-side', record);
      show('protocol', !evidence && !levels && !visit && !pioneer && !transfer && !isJoint() && !record);
      show('tr-bar', transfer);
      show('tr-scene', transfer);
      show('pn-bar', pioneer);
      show('pn-live', pioneer);
      show('u-bar', visit);
      show('l-bar', levels);
      show('period', !levels && !pioneer && !transfer);
      const multi = page === 'parallel' && parallel.three();
      show('dose-controls', !multi);
      show('r-schedule', multi);
      for (const k of [
        'design',
        'screening',
        'overview',
        'individual',
        'records',
        'matching',
        'joint',
        'parallel',
        'evidence',
      ])
        show(k, k === page);
      show('s-person', isScreen());
      const kidney = maskedKidney();
      kidneyView = null;
      show('z-empty', false);
      show('z-live', false);
      node('view').classList.remove('vp-z-outside');
      show('s-flag', !!design.screen && !isScreen() && !isMatched() && !evidence && !kidney && !record);
      show('m-scene', page === 'matching');
      show('j-scene', isJoint());
      pairedCurve = null;
      show('s-redraw', !!design.screen);
      write(
        's-active',
        kidney ? '' : eligibility.note(design, people.length, isCase() && edited ? editor : null),
      );
      q('cohort').dataset.page = page;
      if (page !== 'overview' && !(isCase() && personal.targets())) targets.clear();
      if (evidence) {
        scene.set({}, false);
        return;
      }
      const allocation = page === 'parallel' ? parallel.render(people, sim, design, protocol, index) : null;
      if (page === 'parallel' && !allocation) {
        stop();
        kinetic = null;
        show('view', false);
        scene.set({}, false);
        return;
      }
      const preview = isScreen()
        ? eligibility.preview(protocol)
        : isJoint()
          ? joint.render()
          : isMatched()
            ? matched.render(editor || people[index], protocol, design)
            : null;
      if (isJoint() && !preview) {
        stop();
        cross.stop();
        kinetic = null;
        show('view', false);
        scene.set({}, false);
        return;
      }
      pairedSide = preview?.side || 'a';
      const tag = isJoint()
        ? t('공복혈당 백분위', 'FPG percentile')
        : isMatched()
          ? t('가상 인물 쌍', 'Virtual pair')
          : t('가상 인물', 'Virtual participant');
      node('index').previousElementSibling.textContent = tag;
      node('index').setAttribute('aria-label', tag);
      const size = preview?.n ?? people.length;
      node('index').max = size;
      for (const k of ['prev', 'next', 'index']) node(k).disabled = size === 1;
      baselineRow = preview?.row ?? sim.rows[index];
      selected = baselineRow;
      if (record) {
        if (!editor) loadEditor();
        selected = { q: editor };
        records.render(editor, people[index]);
      } else if (isCase()) {
        if (!editor) loadEditor();
        if (transfer) {
          selected = transferLab.render(
            editor,
            people[index],
            people,
            !!studyOutside(editor).length && nextStudy() !== -1,
            minute,
          );
        } else if (visit || pioneer) {
          selected = (pioneer ? pioneerLab : study).render(
            editor,
            !!studyOutside(editor).length && nextStudy() !== -1,
          );
        } else if (kidney) {
          kidneyView = renal.render(editor, protocol, val('period') === 'repeat');
          selected = kidneyView.row.y ? kidneyView.row : { q: editor };
        } else {
          const p = T.parameters(editor, protocol);
          selected = { q: editor, p, y: T.response(p, protocol.mg, protocol.weeks) };
        }
      }
      const person = selected.q;
      const changed = (isCase() || record) && edited;
      const displayed = isMatched() ? preview.id + ' · ' + pairedSide.toUpperCase() : code(person);
      write('id', displayed + (changed ? ' *' : '') + (kidney ? ' · ' + kidneyView.tag : ''));
      write(
        'demographic',
        `${person.age}${yr} · ${sex(person.female)} · ${isJoint() ? preview.desc : (allocation?.label ?? names[T.groups[person.group]])}`,
      );
      set('index', (preview?.position ?? index) + 1);
      node('index').setAttribute(
        'aria-valuetext',
        isJoint() ? 'P' + preview.rank + ' · ' + displayed : displayed,
      );
      if (record) {
        kinetic = originalCurve = plasmaMarker = null;
        cross.stop();
        paint();
        return;
      }
      if (kidney) {
        kinetic = kidneyView.row.curve;
        originalCurve = null;
        if (!kinetic) {
          stop();
          cross.stop();
          plasmaMarker = null;
          node('view').classList.add('vp-z-outside');
          show('z-empty', true);
          show('o-live', false);
          write('hour-graph', '');
          write('mass', '');
          write('now', '');
          individual();
          scene.set({}, false);
          return;
        }
        show('z-live', true);
      } else if (pioneer || transfer) {
        kinetic = selected.curve;
        originalCurve = selected.other;
      } else if (visit) {
        kinetic = T.kinetics(selected.p, selected.mg, val('period') === 'repeat');
        originalCurve = null;
      } else if (levels) {
        const view = trialLevels.timeline(person, selected.p, protocol, design.seed, minute);
        kinetic = view.curve;
        originalCurve = view.original;
      } else {
        const steady = val('period') === 'repeat';
        const amount = isJoint() ? 10 : (allocation?.amount ?? protocol.mg);
        kinetic = T.kinetics(selected.p, amount, steady);
        originalCurve = changed ? T.kinetics(baselineRow.p, protocol.mg, steady) : null;
        if (isMatched()) pairedCurve = T.kinetics(preview.other.p, amount, steady);
      }
      if (page === 'overview') overview();
      else cross.stop();
      if (isCase()) individual();
      paint();
    }
    const clock = (m) =>
      String(floor(m / 60)).padStart(2, '0') + ':' + String(floor(m % 60)).padStart(2, '0');
    let plasmaMarker;
    function plasmaChart(sample, resize = false) {
      const partner = sampling() ? trialLevels.other() : pairedCurve;
      const flip = isMatched() && pairedSide === 'b';
      const secondColor = isJoint() ? '#acb6ff' : palette[2];
      if (kidneyView) renal.clock(sample.t);
      show('o-live', !!partner);
      node('o-live').classList.toggle('vp-b-first', flip);
      if (partner) {
        show('o-ref', !!originalCurve);
        write('o-current', (flip ? 'B' : 'A') + ' · ' + num(sample.plasma) + ' ng/mL');
        write('o-compared', (flip ? 'A' : 'B') + ' · ' + num(partner.read(sample.t).plasma) + ' ng/mL');
      }
      if (
        !resize &&
        plasmaMarker?.curve === kinetic &&
        plasmaMarker.partner === partner &&
        plasmaMarker.move
      ) {
        plasmaMarker.move(sample.t, sample.plasma);
        return;
      }
      const data = (curve, color, dashed = false) => ({
        series: curve.trace.map((v) => ({ x: v.t, y: v.plasma })),
        color,
        dashed,
      });
      const move = C.chart(
        node('hour-graph'),
        kidneyView
          ? kidneyView.rows
              .flatMap(({ curve }, i) =>
                curve && i !== kidneyView.index ? [data(curve, kidneyView.colors[i], true)] : [],
              )
              .concat(data(kinetic, kidneyView.colors[kidneyView.index]))
          : [
              ...(originalCurve ? [data(originalCurve, '#9db4fd', true)] : []),
              ...(partner ? [data(partner, flip ? palette[0] : secondColor)] : []),
              data(kinetic, flip ? secondColor : palette[0]),
            ],
        24,
        {
          x: sample.t,
          y: sample.plasma,
          color: kidneyView ? kidneyView.colors[kidneyView.index] : flip ? secondColor : undefined,
        },
        t,
        'plasma',
      );
      plasmaMarker = { curve: kinetic, partner, move };
    }
    function paint() {
      if (!active || page === 'evidence') return;
      if (page === 'records') {
        const view = records.paint(visible, selection);
        if (!view) return scene.set({}, false);
        const { overlay, stamp, minute, focus, moving = false } = view;
        q('stamp').textContent = stamp;
        return scene.set({ model: overlay, row: { overlay, minute }, focus, moving, filter: 'all' });
      }
      if (!kinetic) return;
      const s = kinetic.read(min(24, minute / 60)),
        p = selected.q;
      set('minute', floor(minute));
      if (isTransfer()) transferLab.clock(minute);
      else if (isPioneer()) pioneerLab.clock(minute, s);
      else if (sampling()) trialLevels.clock(minute);
      else if (isCase()) personal.clock(minute);
      node('minute').setAttribute('aria-valuetext', clock(minute));
      write('now', num(s.plasma));
      write('at', clock(minute));
      write(
        'peak',
        `${t('최고', 'Peak')} ${num(kinetic.peak.plasma)} · ${clock(round(kinetic.peak.t * 60))}`,
      );
      write(
        'site',
        sampling()
          ? trialLevels.example()
            ? t('혈장 농도 · 추정 경로 예시', 'Plasma · Estimated example')
            : t('혈장 농도 · 가상 원본', 'Plasma · Simulated reference')
          : isTransfer()
            ? transferLab.label()
            : isPioneer()
              ? pioneerLab.label()
              : isVisit()
                ? selected.mg
                  ? t('혈장 예시 · ', 'Plasma example · ') + selected.mg + ' mg'
                  : t('일반 치료 · 엠파글리플로진 없음', 'Usual care · No empagliflozin')
                : kidneyView
                  ? t('혈장 농도', 'Plasma') + ' · eGFR ' + kidneyView.tag
                  : t('혈장 농도', 'Plasma concentration'),
      );
      const info = {
        vein: t(
          '혈관 색은 전신 혈장 농도입니다. 파랑에서 주황으로 갈수록 높습니다.',
          'Vessel color represents systemic plasma, from low blue to high orange.',
        ),
        gut: t(
          '흡수 전은 대기 시간과 흡수 구획을 합한 경구량 환산값입니다.',
          'Depot includes the waiting period and the absorption compartment.',
        ),
        kidney: t(
          'eGFR은 신장 여과율 추정치입니다. 단위는 mL/min/1.73m²입니다.',
          'eGFR is estimated filtration in mL/min/1.73 m².',
        ),
      };
      write('anatomy', info[selection]);
      html(
        'mass',
        [
          [t('시작량 · 이월 포함', 'Start incl. carryover'), kinetic.initial],
          ...(s.added > 0 ? [[t('12시간 추가량', 'Hour 12 input'), s.added]] : []),
          [t('흡수 전', 'Depot'), s.depot],
          [t('중심', 'Central'), s.central],
          [t('말초', 'Peripheral'), s.peripheral],
          [t('제거', 'Eliminated'), s.eliminated],
        ]
          .map(([k, v]) => V.row(k, num(v, 3) + ' mg'))
          .join('') + V.row('AUC · 0–' + clock(minute), num(s.auc) + ' ng·h/mL'),
      );
      plasmaChart(s);
      if (!visible) {
        scene.set({}, false);
        return;
      }
      const overlay = C.overlay(t, p, s);
      q('stamp').textContent = isTransfer()
        ? transferLab.stamp()
        : isPioneer()
          ? pioneerLab.stamp()
          : sampling() || val('period') === 'first'
            ? t('첫날', 'DAY 1')
            : t('반복', 'STEADY');
      scene.set({
        model: overlay,
        row: { overlay, minute },
        focus: selection,
        moving: playing,
        filter: 'all',
      });
    }
    function stop() {
      cancelAnimationFrame(playId);
      playing = false;
      previous = 0;
      write('play', t('재생', 'Play'));
      node('play').setAttribute('aria-pressed', 'false');
    }
    function tick(now) {
      if (!active || !playing) return;
      if (!previous || now - previous >= 65) {
        minute = min(1440, minute + min(200, now - (previous || now)) * 0.09);
        previous = now;
        if (minute >= 1440) stop();
        paint();
      }
      if (playing) playId = requestAnimationFrame(tick);
    }
    function openPage(k) {
      if (
        ![
          'overview',
          'individual',
          'records',
          'design',
          'screening',
          'matching',
          'joint',
          'parallel',
          'evidence',
        ].includes(k)
      )
        return;
      stop();
      if (isScreen() && k !== 'screening') eligibility.leave();
      if (!isScreen() && k === 'screening') eligibility.startPool(design, people[index].id);
      if (k === 'individual' && !editor) loadEditor();
      if (k === 'design') {
        if (page !== 'design') designReturn = page === 'parallel' ? 'parallel' : 'overview';
        loadDesign(design);
      }
      page = k;
      draw();
      q('cohort').closest('.w-dialog-body').scrollTop = 0;
    }
    function change(patch) {
      protocol = { ...protocol, ...patch };
      if (Object.keys(patch).length === 1 && 'weeks' in patch) {
        for (const row of sim.rows) row.y = T.response(row.p, protocol.mg, protocol.weeks);
        sim.summary = T.summarize(sim.rows);
      } else simulate();
      draw();
    }
    function chooseLayer(k) {
      layer = k;
      mark('layer', layer);
      scene.switchMode(k);
      if (layer === 'abdomen' && selection === 'vein') selection = 'kidney';
      paint();
    }
    function personNav(delta) {
      if (isMatched()) return (isJoint() ? joint : matched).move(delta);
      if (isScreen()) return eligibility.move(delta);
      choose((index + delta + people.length) % people.length);
    }
    function restore() {
      records.clear();
      transferLab.clear();
      pioneerLab.clear();
      study.clear();
      renal.clear();
      trialLevels.clear();
      loadEditor();
      draw();
    }
    bind('return', () => api.go('map'));
    bind('to-main', () => node('overview').scrollIntoView({ block: 'start' }));
    bind('to-scene', () => node('view').scrollIntoView({ block: 'start' }));
    bind('to-editor', () => openPage('individual'));
    toggle('page', openPage);
    toggle('mg', (m) => change({ mg: +m }));
    toggle('layer', chooseLayer);
    toggle('trajectory', (k) => {
      track = k;
      trajectory();
    });
    bind('prev', () => personNav(-1));
    bind('next', () => personNav(1));
    bind('zoom-in', () => scene.zoom(1.19));
    bind('zoom-out', () => scene.zoom(1 / 1.19));
    bind('home', scene.reset);
    bind('play', () => {
      if (playing) {
        stop();
        paint();
        return;
      }
      if (minute >= 1440) minute = 0;
      playing = true;
      write('play', t('멈춤', 'Pause'));
      node('play').setAttribute('aria-pressed', 'true');
      playId = requestAnimationFrame(tick);
    });
    function scrub(target, control, maxValue, left, fn) {
      const el = node(target);
      function move(event) {
        const r = el.getBoundingClientRect();
        const u = (event.clientX - r.left - left) / max(1, r.width - left - 5);
        const value = round(maxValue * min(1, max(0, u)));
        if (+val(control) !== value) {
          set(control, value);
          fn();
        }
      }
      on(el, 'pointerdown', (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        el.setPointerCapture(event.pointerId);
        move(event);
      });
      on(el, 'pointermove', (event) => {
        if (el.hasPointerCapture(event.pointerId)) move(event);
      });
    }
    function seek() {
      stop();
      minute = +val('minute');
      paint();
    }
    function follow() {
      cancelAnimationFrame(frame);
      const weeks = +val('weeks');
      write('week', weeks + wk);
      frame = requestAnimationFrame(() => {
        if (active) change({ weeks });
      });
    }
    scrub('hour-graph', 'minute', 1440, 4, seek);
    scrub('track', 'weeks', 52, 38, follow);
    listen('minute', 'input', seek);
    listen('period', 'change', draw);
    listen('index', 'input', () =>
      isMatched()
        ? (isJoint() ? joint : matched).select(+val('index') - 1)
        : isScreen()
          ? eligibility.select(+val('index') - 1)
          : choose(+val('index') - 1),
    );
    listen('weeks', 'input', follow);
    listen('background', 'change', () => change({ background: val('background') }));
    listen('smoking', 'change', () => change({ smoking: val('smoking') }));
    listen('baseline', 'change', () => change({ measured: val('baseline') === 'measured' }));
    listen('variability', 'change', () => change({ variable: val('variability') === 'on' }));
    bind('typical', () => change({ variable: !protocol.variable }));
    bind('advanced', () => {
      const showNow = node('options').hidden;
      show('options', showNow);
      node('advanced').setAttribute('aria-expanded', showNow);
    });
    bind('edit-open', editPerson);
    bind('design-open', () => openPage('design'));
    bind('remember', () => {
      pinned = pinned
        ? null
        : {
            a: sim.summary,
            info: `n=${people.length} · ${design.screen ? eligibility.note(design, people.length) + ' · ' : ''}${node('design-note').textContent} · ${protocol.mg} mg · ${protocol.weeks}${wk}`,
          };
      overview();
    });
    bind('export', () => download(T.csv(design, protocol), 'hwm-synthetic-trial-' + design.seed + '.csv'));
    for (const k of ['axis', 'value', 'split'])
      listen(k, 'change', () => {
        axis = val('axis');
        metric = val('value');
        split = val('split');
        if (axis === metric) {
          axis = 'egfr';
          set('axis', axis);
        }
        overview();
      });
    listen('sex', 'change', settings);
    listen('mix', 'change', settings);
    bind('defaults', () => loadDesign(T.defaults));
    bind('shuffle', () => set('seed', (Number(val('seed')) + 1) >>> 0));
    bind('apply', apply);
    bind('cancel', () => openPage(designReturn));
    bind('restore', restore);
    bind('calculate', calculate);
    for (const key of fields) listen(key, 'input', () => updateEditor(key));
    listen('female', 'change', () => updateEditor('female'));
    listen('category', 'change', () => updateEditor('category'));
    const resize = new ResizeObserver(() => {
      if (!active || !kinetic || page === 'evidence') return;
      plasmaChart(kinetic.read(minute / 60), true);
      if (isCase() && personal.pair()) trajectory();
    });
    resize.observe(node('hour-graph'));
    resize.observe(node('track'));
    on(document, 'visibilitychange', () => {
      if (document.hidden && active) {
        stop();
        paint();
      }
    });
    function close() {
      if (!active) return;
      active = false;
      records.leave();
      cross.stop();
      targets.clear();
      matched.clear();
      joint.clear();
      pairedCurve = null;
      plasmaMarker = null;
      trialLevels.release();
      clearCase();
      stop();
      cancelAnimationFrame(frame);
      scene.set({}, false);
      origin.insertBefore(stage, sibling);
    }
    return {
      set(yes) {
        if (!yes) {
          close();
          return;
        }
        active = true;
        if (!started) {
          simulate();
          if (page === 'records') {
            // Choose a demonstrator inside the observed drug-model ranges.
            const first = people.findIndex(
              (q) => q.age >= 35 && q.age <= 68 && q.a1c >= 8 && q.a1c <= 8.8 && q.weight >= 49 && q.weight <= 118,
            );
            if (first >= 0) index = first;
          }
          if (isVisit() || isPioneer() || isTransfer()) {
            const first = people.findIndex((q) => !studyOutside(q).length);
            if (first >= 0) index = first;
          }
          if (isScreen()) eligibility.startPool(design, people[index].id, initial.preset);
          loadDesign(design);
          check = S.TrialEvidence.create({
            node,
            t,
            on,
            toggle,
            mark,
            within: initial.within,
            resampling: initial.resampling,
            paths: initial.paths,
            korea: initial.korea,
            calibration: initial.calibration,
            signal,
          });
          started = true;
        }
        node('mount').append(stage);
        scene.switchMode(layer);
        draw();
      },
      focus(k) {
        if (!active) return;
        const hit = ['artery', 'portal', 'heart'].includes(k) ? 'vein' : k;
        if (['vein', 'gut', 'kidney'].includes(hit)) {
          selection = hit;
          paint();
        }
      },
      visible(yes) {
        visible = yes;
        if (active) paint();
      },
      dispose() {
        close();
        resize.disconnect();
        eligibility.leave();
        parallel.dispose();
        cross.reset();
        personal.dispose();
        renal.dispose();
        pioneerLab.dispose();
        transferLab.dispose();
        records.dispose();
        study.dispose();
        editor = null;
        people = null;
        sim = null;
        selected = null;
        baselineRow = null;
        kinetic = null;
        originalCurve = null;
      },
    };
  }
  S.TrialUI = Object.freeze({ create });
})(globalThis.HWMStudio);
