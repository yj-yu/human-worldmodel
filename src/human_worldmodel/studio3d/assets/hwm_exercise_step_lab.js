/* Local model, no sensor uploads or changes to the active world. */
(function (S) {
  'use strict';
  const R = S.ExerciseStepRun,
    M = S.ExerciseStepModel,
    V = S.ExerciseStepView,
    P = S.ExerciseStepPlot;
  const F = S.ExerciseStepData,
    { clock, icon } = S.WorldView;
  const num = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(t);
    const owner = new AbortController(),
      { signal } = owner;
    const q = (id) => root.querySelector('#ys-' + id);
    const on = (el, k, fn) => el.addEventListener(k, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const buttons = (k) => [...root.querySelectorAll('[data-ys-' + k + ']')];
    const select = (k, fn) =>
      buttons(k).forEach((el) => on(el, 'click', () => fn(el.getAttribute('data-ys-' + k))));
    const pressed = (el, yes) => el.setAttribute('aria-pressed', String(!!yes));
    const pick = (k, v) =>
      buttons(k).forEach((el) => pressed(el, el.getAttribute('data-ys-' + k) === String(v)));
    const text = (id, x) => {
      if (q(id).textContent !== x) q(id).textContent = x;
    };
    const val = (id) => q(id).valueAsNumber;
    const put = (id, v) => {
      q(id).value = String(v);
    };
    const shell = q('shell'),
      board = root.querySelector('.ys-board');
    const day = st.result.current;
    const context = options.run ?? day;
    const handoff = R.ride(context, options.run ? options.minute : st.minute, options.run ? 'meal' : 'day');
    let active = 'plan',
      layer = 'body',
      mode = 'action',
      arm = 'B',
      metric = 0,
      seconds = 45;
    let local,
      result,
      track,
      playing = false,
      request = 0,
      last = null,
      scanning = false,
      restore = 0,
      lastBin = -1,
      narrow = false;
    let trialW = 130,
      reveal = 0,
      invalid = false,
      draft = false;
    const scene = S.ExerciseStepScene.create(root, l, signal, software, draw, focus);
    const trial = () => active === 'replay' || (active === 'score' && result?.source.kind === 'trial');
    const model = () => (trial() ? 'action' : mode);
    const revised = () => !!result.observed.length;
    function notice(v = '') {
      text('alert', v);
      q('alert').hidden = !v;
    }
    function topOfBoard() {
      board.scrollTop = 0;
      // On a phone the entire dialog, including the stage, scrolls.
      const scroller = shell.closest('.w-dialog-body');
      const nav = shell.querySelector('.ys-nav');
      if (
        scroller &&
        board.clientHeight >= board.scrollHeight &&
        scroller.scrollTop > 0 &&
        getComputedStyle(nav).position === 'sticky'
      ) {
        const rect = scroller.getBoundingClientRect(),
          start = nav.parentElement.getBoundingClientRect().top;
        if (start < rect.top || start > rect.bottom - 156) scroller.scrollTop += start - rect.top;
      }
    }
    function failed(message, blocking = false) {
      notice(message);
      if (blocking) {
        invalid = true;
        stop();
        q('csv').disabled = true;
        q('play').disabled = true;
        q('output').hidden = true;
        q('stage').classList.add('ys-dim');
      }
      topOfBoard();
    }
    function clear() {
      invalid = false;
      notice();
      q('csv').disabled = false;
      q('play').disabled = false;
      q('stage').classList.remove('ys-dim');
    }
    function focus(next) {
      layer = next;
      pick('layer', next);
      q('skin').hidden = !['body', 'leg'].includes(layer);
      q('separate').hidden = layer !== 'meter';
      text('hint', c.layerInfo[layer]);
      scene.reset(next);
    }
    function draw(quick = false) {
      if (signal.aborted) return;
      scanning = quick;
      clearTimeout(restore);
      if (quick && !playing) restore = setTimeout(() => draw(), 190);
      if (!request) request = requestAnimationFrame(paint);
    }
    function playText() {
      const label = playing
        ? t('일시 정지', 'Pause')
        : seconds === 120
          ? t('다시 재생', 'Replay')
          : t('재생', 'Play');
      q('play').setAttribute('aria-label', label);
      q('play').title = label;
      q('play').innerHTML = icon(playing ? 'pause' : 'play', 18);
      pressed(q('play'), playing);
    }
    function stop() {
      playing = false;
      last = null;
      playText();
    }
    function seek(x, quick = false) {
      stop();
      seconds = x;
      draw(quick);
    }
    function viewRow(f) {
      const idx = f.i;
      if (idx === lastBin) return;
      lastBin = idx;
      const isTrial = trial(),
        changed = revised(),
        measured = f.status === 'observed';
      const rows = P.plan(result, model());
      const base = rows.a[idx],
        present = rows.b[idx],
        seen = rows.observed[idx];
      const visible = arm === 'A' ? base : (seen ?? present);
      const after = seen ?? present;
      const delta = after.map((v, j) => v - base[j]);
      const window = idx * 30 + '–' + (idx + 1) * 30 + c.s;
      text(
        'window',
        window +
          ' · ' +
          (measured ? (isTrial ? t('실측 평균', 'Observed') : t('입력', 'Input')) : t('예측', 'Forecast')),
      );
      text(
        'badge',
        isTrial
          ? t('집단 평균', 'Group mean')
          : changed
            ? t('기록 보정', 'Readings')
            : arm + ' · ' + (arm === 'A' ? t('유지', 'Hold') : t('계획', 'Plan')),
      );
      text('watt', f.watts + ' W');
      const showDelta = !isTrial || changed;
      for (let j = 0; j < 5; j++) {
        text('value' + j, P.fmt(visible[j], j));
        text('diff' + j, showDelta ? P.sign(delta[j], j) : '');
        q('diff' + j).hidden = !showDelta;
      }
      text(
        'vs',
        !showDelta
          ? t('30초 평균', '30 s means')
          : seen
            ? isTrial
              ? t('실측 − 처음 예측', 'Observed − original')
              : t('입력 − 처음 예측', 'Input − original')
            : changed
              ? t('갱신 − 처음 예측', 'Updated − original')
              : t('차이는 B − A', 'Change is B − A'),
      );
      const pair = showDelta
        ? P.fmt(base[metric], metric) + ' → ' + P.fmt(after[metric], metric)
        : P.fmt(visible[metric], metric);
      text('compare', pair + ' ' + c.unit[metric]);
    }
    function paint(ms) {
      request = 0;
      if (signal.aborted || !track) return;
      if (playing) {
        if (last !== null)
          seconds = Math.min(120, seconds + Math.max(0, ms - last) * 0.001 * Number(q('speed').value));
        last = ms;
        if (seconds >= 120) stop();
      }
      const f = track.frame(seconds);
      put('time', seconds);
      text('seconds', '+' + num(seconds) + c.s);
      q('time').setAttribute('aria-valuetext', q('seconds').textContent);
      viewRow(f);
      const a = f.air;
      text('effort', f.rpm + ' rpm · ' + f.kJ.toFixed(1) + ' kJ');
      text('direction', a ? (a.rising ? t('들숨', 'In') : t('날숨', 'Out')) : '—');
      text('flow', num(a?.flow / 1000, 2) + ' L/s');
      text('depth', num(a?.depth / 1000, 2) + ' L');
      text('fo', num(f.flow?.feO2, 1) + '%');
      text('fc', num(f.flow?.feCO2, 1) + '%');
      q('air').style.transform = 'scaleX(' + (a?.fraction ?? 0) + ')';
      q('live').dataset.air = a?.rising ? 'in' : 'out';
      q('hint').textContent = f.extended
        ? t('흉곽 변형은 3 L까지만 그립니다.', 'Chest deformation stops at 3 L.')
        : c.layerInfo[layer];
      scene.paint(f, q('skin').value, val('gap') / 100, scanning || playing);
      if (active !== 'score') P.at(q('plot'), seconds);
      if (playing) draw();
    }
    function plot() {
      if (!result || signal.aborted) return;
      narrow = board.clientWidth < 465;
      q('plot').innerHTML = P.chart(t, result, model(), metric, narrow);
      q('plot').setAttribute(
        'aria-label',
        c.name[metric] +
          t('의 30초 평균. 구간별 수치는 아래 표에 있습니다.', ' in 30 s bins. See values below.'),
      );
      text('ylabel', c.name[metric]);
      shell.style.setProperty('--main', P.wave[metric]);
      pick('signal', metric);
      q('data').innerHTML = V.records(t, c, result, model(), metric);
      P.at(q('plot'), seconds);
    }

    function clockPath() {
      track = R.play(result, model(), arm === 'A' && revised() ? 'initial' : arm);
      shell.dataset.arm = arm;
      shell.dataset.model = result.source.stage ? 'stage' : model();
      shell.dataset.kind = result.source.kind;
      shell.dataset.readings = String(result.observed.length);
      pressed(q('a'), arm === 'A');
      pressed(q('b'), arm === 'B');
      lastBin = -1;
      draw();
    }
    function pair() {
      const change = revised(),
        pub = trial();
      const { source, to } = result;
      const labels = change
        ? [
            t('처음 예측', 'Original'),
            result.observed.length === 4
              ? pub
                ? t('실측', 'Observed')
                : t('입력', 'Input')
              : t('관측 반영', 'Updated'),
          ]
        : pub
          ? [t('처음 예측', 'Initial'), t('예측', 'Forecast')]
          : ['A · ' + source.from + ' W', 'B · ' + to + ' W'];
      ['a', 'b'].forEach((k, i) => {
        text(k, labels[i]);
        q(k).setAttribute('aria-label', labels[i]);
        q(k).title = labels[i];
        q(k).hidden = pub && !change && i === 0;
      });
      if (pub && !change) arm = 'B';
      text('source', pub ? c.trial : source.kind === 'manual' ? c.user : t('모의 신체', 'Simulation'));
      text('past', t('이전', 'Prior'));
      text('old', change ? labels[0] : 'A');
      q('old').hidden = pub && !change;
      text('future', change ? t('갱신 예측', 'Reissued') : pub ? t('예측', 'Forecast') : 'B');
      q('seen').hidden = !change;
      text('seen', pub ? t('실측', 'Measured') : t('입력', 'Input'));
      plot();
      clockPath();
    }
    function report() {
      const site = q('study').value;
      const pulse = q('outcome').querySelector('option[value="pulse"]');
      pulse.disabled = site === 'outside';
      if (pulse.disabled && q('outcome').value === 'pulse') put('outcome', 'oxygen');
      q('report').innerHTML = V.report(t, c, site, M.channels.indexOf(q('outcome').value));
    }
    function group() {
      result = R.trial(trialW, reveal, q('stage-model').value === 'stage');
      const { source, to, scores } = result;
      text('group', source.from + ' → ' + to + ' W · ' + source.n + t('명', ' riders'));
      pick('load', trialW);
      pick('reveal', reveal);
      const note = !reveal
        ? t(
            '첫 1분의 실측값을 열면 다음 1분 예측이 달라집니다.',
            'Reveal the first minute to update the forecast for the next minute.',
          )
        : reveal === 2
          ? t(
              '60초까지의 실측만 반영했습니다. 남은 1분의 결과를 열어 비교하세요.',
              'Only the first 60 s were admitted. Reveal the second minute to check the forecast.',
            )
          : t(
              '갱신에는 앞선 60초만 썼습니다. 이후 값은 오차를 확인할 때만 씁니다.',
              'Only the first minute informed the update. Later observations are reserved for scoring.',
            );
      text(
        'trialhelp',
        note +
          ' ' +
          t(
            '같은 부하를 마친 사람들의 평균입니다. 동작은 75 rpm으로 가정했습니다.',
            'Mean of riders completing this stage. Motion assumes 75 rpm.',
          ),
      );
      q('measures').hidden = !scores;
      q('measures').innerHTML = '';
      if (scores) {
        const keys = ['action', 'updated', 'updated_stage'];
        const conf = scores;
        const rows = M.channels.map((k, j) => [
          c.short[j] + ' (' + c.scoreUnit[j] + ')',
          ...keys.map((key) => V.error(conf[k][key]?.mae, j)),
        ]);
        q('measures').innerHTML =
          `<h3>${t('둘째 1분의 개인별 평균절대오차', 'Second minute · MAE by person')}</h3>
         ${V.table([t('신호', 'Signal'), t('초기 선형', 'Linear'), t('갱신 선형', 'Updated'), t('갱신 단계', 'Stage update')], rows)}
         <p class="ys-small">${t('그래프는 집단 평균입니다. 오차는 각 사람의 기록과 먼저 비교한 뒤 평균했습니다.', 'Curve differences are group means. We scored each rider before averaging the errors.')}</p>`;
      }
      pair();
    }
    function contextText() {
      const { source: s, to } = local;
      const fixed = s.kind !== 'profile',
        manual = s.kind === 'manual',
        recorded = local.observed.length > 0;
      text('heading', s.from + ' → ' + to + ' W');
      text('input-power', s.from + ' → ' + to + ' W · ' + s.rpm + ' rpm');
      for (const id of ['from', 'rpm']) q(id).disabled = fixed || recorded;
      q('to').disabled = recorded;
      q('power').disabled = q('rise').disabled = q('hold').disabled = recorded || s.from === 190;
      q('ratio').disabled = recorded;
      q('ratio-box').hidden = manual;
      q('day').hidden = !handoff || !handoff.history.every(R.valid);
      text('day', options.run ? t('식후 B', 'Meal B') : t('하루 일정', 'From day'));
      pressed(q('day'), fixed && !manual);
      pressed(q('profile'), !fixed);
      const typical = [
        [75, 100],
        [100, 130],
        [130, 160],
        [160, 190],
      ].some(([a, b]) => a === s.from && b === to);
      const warning = recorded
        ? t(
            '관측을 반영한 동안 부하는 고정됩니다. 되돌리거나 새 이력으로 시작할 수 있습니다.',
            'Power is locked while readings are in use. Undo them or start a new history.',
          )
        : ['hold', 'mean', 'blind'].includes(mode)
          ? t(
              '선택한 방법은 부하를 읽지 않아 A와 B의 예측이 같습니다.',
              'This method ignores watts. Both arms have the same forecast.',
            )
          : to === s.from
            ? t(
                '부하를 유지합니다. 75 W 유지 실험은 직전 2분 평균이 선형 모델보다 정확했습니다.',
                'Holding power. At steady 75 W the preceding mean beat the linear update.',
              )
            : !typical
              ? t(
                  '연구에 없는 부하 전환입니다. A와 B의 차이는 탐색용입니다.',
                  'This load transition was not studied. The difference is exploratory.',
                )
              : mode === 'neural'
                ? t(
                    '실험에서 신경망의 첫 1분 산소 오차는 선형보다 컸습니다.',
                    'The neural forecast had higher first-minute oxygen error than the linear one.',
                  )
                : t(
                    'A는 유지, B는 변경합니다. 동일인의 실제 부하 차이는 검증되지 않았습니다.',
                    'A holds power. B changes it. The individual effect of that choice is unverified.',
                  );
      text('warning', warning);
      let message = manual
        ? t('네 개의 30초 구간을 직접 지정했습니다.', 'You supplied four 30 s bins.')
        : !fixed
          ? t('현재 프로필로 만든 가상 자전거 검사입니다.', 'Virtual ride using the current profile.') +
            ' ' +
            s.stages.join(' → ') +
            ' W · ' +
            s.minute +
            t('분', ' min')
          : (s.kind === 'meal' ? t('식후 비교 B', 'Post-meal B') : t('전신 일정', 'Current schedule')) +
            ' · ' +
            clock(s.clock - 2) +
            '–' +
            clock(s.clock) +
            ' · ' +
            s.from +
            ' W' +
            (s.requested === s.minute
              ? ''
              : t(' · 가장 가까운 2분으로 이동', ' · moved to nearest two minutes')) +
            (s.assumed ? t(' · 화면 회전수 75 rpm 가정', ' · animation assumes 75 rpm') : '');
      if (!manual)
        message +=
          ' ' +
          t(
            '마지막 2분은 모의값이며 CO₂는 산소 섭취량에 아래 비율을 곱했습니다.',
            'The past two minutes are simulated. Starting CO₂ equals oxygen uptake times the ratio below.',
          );
      text('history', message);
      text('ratio-val', manual ? '—' : num(s.ratio, 2));
      text('rise', '+' + (R.nextMax(s.from) - s.from) + ' W');
    }

    function fill(prefix, row) {
      M.channels.forEach((_, j) => {
        put(prefix + j, row ? Number(row[j].toFixed(j < 2 ? 5 : 3)) : '');
        q(prefix + j).removeAttribute('aria-invalid');
      });
    }
    function editHistory() {
      local.source.history.forEach((r, i) => fill('past' + i + '-', r));
      draft = false;
      updateInputs();
    }
    function updateInputs() {
      const i = local.observed.length,
        done = i === 4;
      q('undo').disabled = !i || draft;
      q('manual').disabled = i > 0;
      q('entry').hidden = q('sample').hidden = q('append').hidden = done;
      q('sample').disabled = q('append').disabled = draft;
      for (const x of q('input').querySelectorAll('input[id^="ys-past"]')) x.disabled = !!i;
      text('when', '+' + 30 * (i + 1));
      text(
        'update-hint',
        draft
          ? t('먼저 수정한 네 구간을 적용하거나 되돌리세요.', 'Apply or undo the edited history first.')
          : done
            ? t(
                '네 구간 모두 입력했습니다. 아래 표에서 오차를 확인하세요.',
                'All four readings are in. See errors in the table.',
              )
            : i * 30 +
              '–' +
              (i + 1) * 30 +
              c.s +
              ' · ' +
              local.to +
              ' W · ' +
              t(
                '예측을 먼저 기록하고, 새 값은 다음 구간부터 사용합니다.',
                'The forecast is saved first. This reading only informs later bins.',
              ),
      );
    }
    function sync() {
      const { source: s, to } = local;
      put('from', s.from);
      put('rpm', s.rpm);
      for (const id of ['power', 'to']) {
        q(id).min = String(s.from);
        q(id).max = String(R.nextMax(s.from));
        put(id, to);
      }
      put('ratio', s.ratio ?? 0.85);
      clear();
      contextText();
      fill('new-', null);
      editHistory();
    }
    function render() {
      shell.dataset.tab = active;
      pick('tab', active);
      for (const id of ['plan', 'input', 'replay', 'score']) q(id).hidden = id !== active;
      q('origin').hidden = active !== 'plan';
      q('output').hidden = active === 'score' || invalid;
      q('csv').hidden = active === 'score' || active === 'replay';
      q('measures').hidden = true;
      if (active === 'score') report();
      else if (active === 'replay') group();
      else {
        result = local;
        contextText();
        updateInputs();
        pair();
      }
    }
    function tab(next) {
      if (active === next && !invalid) return;
      if (invalid) {
        // A failed edit is not a new starting state.
        sync();
      } else notice();
      active = next;
      if (next !== 'score') arm = 'B';
      topOfBoard();
      if (next === 'replay') {
        reveal = 0;
        seek(45);
      }
      render();
    }
    function read(prefix) {
      const row = M.channels.map((_, j) => val(prefix + j));
      const ok = R.valid(row);
      const bad = R.limits.map(([a, b], j) => !Number.isFinite(row[j]) || row[j] < a || row[j] > b);
      let target = null;
      for (let j = 0; j < 5; j++) {
        const el = q(prefix + j);
        const issue = bad[j] || (!ok && !bad.some(Boolean) && j < 3);
        el.setAttribute('aria-invalid', String(issue));
        if (issue) target ??= el;
      }
      if (!ok) {
        const j = bad.indexOf(true);
        failed(
          j >= 0
            ? c.name[j] +
                ' · ' +
                R.limits[j].join('–') +
                ' ' +
                c.unit[j] +
                t(' 범위로 입력하세요.', ' required.')
            : t(
                '현재 환기량과 기체 수치로는 유효한 혼합 기체가 되지 않습니다. 단위를 확인하세요.',
                'These rates cannot produce a valid gas mixture. Check units.',
              ),
        );
        target?.focus({ preventScroll: true });
        return null;
      }
      return row;
    }
    function use(source, to = R.next(source.from), readings = [], jump = false) {
      local = R.solve(source, to, readings);
      if (jump) active = 'plan';
      arm = 'B';
      sync();
      render();
    }
    function editLoad(e) {
      if (local.observed.length) return;
      const f = val('from'),
        rpm = val('rpm'),
        ratio = val('ratio'),
        id = e.target.id;
      const target = id === 'ys-from' ? R.next(f) : id === 'ys-power' ? val('power') : val('to');
      if (!R.watts(f) || !R.rpm(rpm) || !R.step(f, target)) {
        return failed(
          t(
            '출력 75–190 W, 증가 0–30 W, 회전수 50–110 rpm 범위에서 정수로 입력하세요.',
            'Use whole numbers. Power 75–190 W, increase 0–30 W and cadence 50–110 rpm.',
          ),
          true,
        );
      }
      try {
        let s = local.source;
        if (f !== s.from || rpm !== s.rpm) s = R.generated(day.person, f, rpm, ratio);
        else if (s.kind !== 'manual' && ratio !== s.ratio) {
          const history = s.history.map((r) => [r[0], r[0] * ratio, ...r.slice(2)]);
          s = { ...s, history, ratio };
        }
        use(s, target);
        if (e.target.type === 'range') draw(true);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        failed(
          t(
            '이 이력은 기체 수지 또는 신호 표시 범위를 벗어납니다.',
            'This history is outside the gas or display bounds.',
          ),
          true,
        );
      }
    }
    function command() {
      const request = R.request(q('command').value);
      if (!request || request.invalid || !request.from)
        return failed(
          t(
            '적용하지 않았습니다. 운동 반응 100W에서 130W로 75rpm처럼 입력하세요.',
            'No change applied. Try “Exercise step 100W to 130W at 75rpm”.',
          ),
        );
      use(R.generated(day.person, request.from, request.rpm), request.to, [], true);
      seek(45);
      topOfBoard();
    }
    select('tab', tab);
    select('layer', focus);
    select('signal', (v) => {
      metric = Number(v);
      lastBin = -1;
      plot();
      draw();
    });
    select('load', (v) => {
      trialW = Number(v);
      reveal = 0;
      arm = 'B';
      group();
      seek(45);
    });
    select('reveal', (v) => {
      reveal = Number(v);
      arm = 'B';
      group();
      seek(reveal === 0 ? 45 : reveal === 2 ? 75 : 105);
    });
    for (const id of ['a', 'b'])
      click(id, () => {
        arm = id === 'a' ? 'A' : 'B';
        clockPath();
      });
    on(q('skin'), 'change', () => draw());
    on(q('stage-model'), 'change', () => group());
    for (const key of ['study', 'outcome']) on(q(key), 'change', report);
    on(q('model'), 'change', () => {
      mode = q('model').value;
      contextText();
      pair();
    });
    for (const id of ['from', 'rpm', 'to', 'power', 'ratio']) on(q(id), 'input', editLoad);
    click('hold', () => use(local.source, local.source.from));
    click('rise', () => use(local.source, R.nextMax(local.source.from)));
    click('day', () => {
      if (handoff?.history.every(R.valid)) use(handoff);
    });
    click('profile', () => use(R.generated(day.person)));
    click('enter', () => tab('input'));
    click('submit', command);
    on(q('command'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        command();
      }
    });
    on(q('input'), 'input', (e) => {
      if (e.target.id.startsWith('ys-past')) {
        draft = true;
        updateInputs();
      }
    });
    click('reload', () => {
      notice();
      editHistory();
    });
    click('manual', () => {
      const h = [];
      for (let i = 0; i < 4; i++) {
        const r = read('past' + i + '-');
        if (!r) return;
        h.push(r);
      }
      use(R.custom(local.source.from, local.source.rpm, h), local.to);
    });
    click('sample', () => {
      const last = local.observed.at(-1) ?? local.source.history.at(-1);
      fill('new-', last);
      notice(
        t(
          '연습용으로 직전 입력을 복사했습니다. 실제 관측값으로 바꾼 후 반영하세요.',
          'Copied the last input for practice. Edit it before using a real observation.',
        ),
      );
    });
    click('append', () => {
      const row = read('new-');
      if (!row || draft) return;
      use(local.source, local.to, [...local.observed, row]);
      seek(Math.min(105, 30 * local.observed.length + 15));
    });
    click('undo', () => {
      const old = local.observed.at(-1);
      use(local.source, local.to, local.observed.slice(0, -1));
      fill('new-', old);
      seek(30 * local.observed.length + 15);
    });

    click('play', () => {
      if (playing) stop();
      else {
        if (seconds >= 120) seconds = 0;
        playing = true;
        last = null;
        playText();
      }
      draw();
    });
    on(q('speed'), 'change', () => {
      last = null;
      draw();
    });
    on(q('time'), 'input', () => seek(val('time'), true));
    on(q('time'), 'change', () => draw());
    on(q('gap'), 'input', () => {
      text('gap-val', val('gap') + '%');
      draw(true);
    });
    on(q('gap'), 'change', () => draw());
    on(q('plot'), 'click', (e) => seek(P.seek(q('plot'), e.clientX)));
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) {
        stop();
        draw();
      }
    });
    click('model-file', () =>
      save(new Blob([F.raw], { type: 'application/json' }), 'exercise_step_fit.json'),
    );
    click('csv', () => {
      if (!invalid && !trial())
        save(new Blob([R.csv(local)], { type: 'text/csv;charset=utf-8' }), 'hwm-exercise-step.csv');
    });
    const resize = new ResizeObserver(() => {
      if (narrow !== board.clientWidth < 465 && active !== 'score') plot();
    });
    resize.observe(board);
    put('speed', 0.5);
    put('gap', 100);
    text('gap-val', '100%');
    const from = options.from ?? 100,
      rpm = options.rpm ?? 75;
    const fallback = () => R.generated(day.person, from, rpm);
    const fromWorld = options.run || options.day;
    const picked = fromWorld ? handoff : null;
    const validSource = picked && picked.history.every(R.valid);
    const start = validSource ? picked : fallback();
    local = R.solve(start, options.to ?? R.next(start.from));
    sync();
    playText();
    const target = options.layer;
    focus(S.ExerciseStepScene.modes.includes(target) ? target : 'body');
    if (options.replay) {
      active = 'replay';
      reveal = options.reveal ?? 0;
      if (reveal) seconds = reveal === 2 ? 75 : 105;
    }
    if (options.results) active = 'score';
    result = local;
    pair();
    render();
    if (fromWorld && !validSource)
      notice(
        t(
          '75–190 W로 2분 이상 탄 일정이 없어 현재 프로필의 모의 검사를 열었습니다.',
          'No usable 2 min ride at 75–190 W. Showing a simulation with the current profile.',
        ),
      );
    return {
      dispose() {
        owner.abort();
        resize.disconnect();
        cancelAnimationFrame(request);
        clearTimeout(restore);
        local = result = track = null;
        for (const input of shell.querySelectorAll('input[type="number"],input[type="text"]'))
          input.value = '';
        shell.remove();
      },
    };
  }
  S.ExerciseStepLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
