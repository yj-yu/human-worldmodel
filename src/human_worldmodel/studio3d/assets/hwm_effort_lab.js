/* Only a time-filtered snapshot may reach curves, error readouts,
 * 3D rates or CSV. Draft fields are independent of the issued run. */
(function (S) {
  'use strict';
  const M = S.EffortResponse,
    E = S.EarlyResponse,
    T = S.EffortTask,
    D = S.EffortData;
  const R = S.EffortRun,
    Q = S.EffortMotion,
    P = S.EffortPlot,
    G = S.EffortScene,
    V = S.EffortView;
  const { icon } = S.WorldView;
  const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const keyOf = (a, b) => R.groups.find((k) => k === a + '-' + b);
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(t),
      owner = new AbortController(),
      { signal } = owner;
    const q = (id) => root.querySelector('#ys-' + id);
    const on = (node, kind, fn) => node.addEventListener(kind, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const change = (id, fn) => on(q(id), 'change', () => fn(q(id).value));
    const put = (k, v) => {
      if (q(k).value !== String(v)) q(k).value = String(v);
    };
    const txt = (k, v) => {
      if (q(k).textContent !== String(v)) q(k).textContent = String(v);
    };
    const list = (k) => [...root.querySelectorAll('[data-ef-' + k + ']')];
    const mark = (k, v) =>
      list(k).forEach((n) =>
        n.setAttribute('aria-pressed', String(n.getAttribute('data-ef-' + k) === String(v))),
      );
    const hidden = (k, v) => (q(k).hidden = !!v);
    const board = root.querySelector('.ys-board'),
      shell = q('shell');
    const day = st.result.current,
      match = T.locate(day, st.minute);
    const imported = !!(options.day && match);
    const before = imported ? match.before : (options.before ?? 11);
    const after = imported ? match.after : (options.after ?? 13);
    const code = keyOf(before, after);
    let run = imported
      ? R.local(before, after, T.history(day, match.at))
      : code
        ? R.group(code)
        : R.local(before, after);
    let recent = run.locked ? null : run;
    let seedKind = imported ? 'day' : 'reference',
      draftKind = seedKind;
    let time = options.seconds ?? 0,
      clock = Q.clock(before, after, 225);
    let metric = options.metric ?? 0,
      tab = options.tab ?? 'forecast',
      layer = options.layer ?? 'body';
    const choice = {
      initial: options.initial ?? 'lag',
      blind: !!options.blind,
      input: options.input ?? 'off',
      update: options.update ?? 'off',
    };
    const display = {
      site: options.site ?? 2,
      recorder: options.recorder ?? 0,
      bones: 0.43,
      other: 0.18,
      skin: options.skin ?? 'kit',
    };
    let prev = '',
      priorTrace = '',
      playing = false,
      raf = 0,
      last = null,
      restore;
    const rolling = S.RollingLab.create({
      root,
      t,
      c,
      signal,
      q,
      options,
      save,
      get: () => ({ run, time, tab, metric, layer, site: display.site, recorder: display.recorder }),
      refresh,
      selectMetric,
      draw,
      stop,
    });
    const scene = G.create(root, l, signal, software, draw, chooseLayer);
    function warn(v = '') {
      hidden('alert', !v);
      txt('alert', v);
      if (v) board.scrollTop = 0;
    }
    const sample = () => (rolling.current() ? rolling.frame() : R.snapshot(run, time, choice));
    function policy() {
      if (choice.blind) choice.update = 'off';
      if (!run.sensor.issued[choice.input]) choice.input = 'off';
      if (!run.state.revised?.[choice.update]) choice.update = 'off';
    }
    function menuOptions(id, available) {
      for (const opt of q(id).options) opt.disabled = opt.value !== 'off' && !available(opt.value);
    }
    function sync() {
      const { state, locked, sensor } = run;
      const { before: a, after: b } = state;
      policy();
      mark('tab', tab);
      mark('layer', layer);
      mark('metric', metric);
      for (const n of list('page')) n.hidden = !n.dataset.efPage.split(' ').includes(tab);
      q('case').lastElementChild.disabled = !recent;
      put('case', run.key ?? 'local');
      put('metric', metric);
      put('study-metric', metric);
      const source = locked
        ? t(
            `${D.replay[run.key].n}명의 평균입니다. 각 사람을 학습에서 제외하고 예측한 뒤 평균을 냈습니다.`,
            `Means for ${D.replay[run.key].n} people. Each was excluded from training before averaging their forecasts.`,
          )
        : T.pair(t, a, b) +
          ' · ' +
          t(
            '전체 표본으로 학습한 모델에 새 입력을 넣었습니다.',
            'New inputs with models fitted to the full sample.',
          );
      txt('cohort', source);
      for (const k of ['initial', 'input', 'update']) put(k, choice[k]);
      q('blind').checked = choice.blind;
      q('initial').disabled = choice.blind;
      menuOptions('input', (k) => sensor.issued[k]);
      menuOptions('update', (k) => state.revised?.[k]);
      q('update').disabled = choice.blind || !state.observed;
      hidden('add-sensor', locked || state.observed || sensor.emg || sensor.motion);
      hidden('add-minute', locked || state.observed || choice.blind);
      hidden('add-end', locked || !state.observed || state.outcome);
      hidden('emg-grid', !q('use-emg').checked);
      hidden('imu-grid', !q('use-motion').checked);
      for (const row of [0, 1])
        for (let k = 0; k < 4; k++) q('minute-' + row + '-' + k).disabled = q('just-pulse').checked;
      txt(
        'blind-note',
        choice.blind
          ? t(
              '모델에는 직전 기록과 이전 운동만 줍니다. 예정 동작은 3D에서 계속 보입니다. 첫 1분 동안 몸은 직전 평균으로 움직입니다.',
              'The model sees only history and the old command before sensors. The animation still shows the scheduled action and uses history rates for the first minute.',
            )
          : t(
              '다음 운동 명령을 아는 상태에서 15초 신호의 이득을 봅니다.',
              'Check what 15 s of sensors add to a known next command.',
            ),
      );
      txt(
        'minute-note',
        choice.blind
          ? t(
              '다음 명령을 숨기면 첫 1분 보정은 제공하지 않습니다.',
              'Updates at 60 s require the next command.',
            )
          : !state.observed
            ? t(
                '30초씩 두 번의 평균을 넣으세요. 첫 예측은 유지하고 새 예측은 다음 1분에만 적용합니다.',
                'Enter two 30 s means. The initial forecast stays intact. Updates cover the next minute only.',
              )
            : t(
                '15초 보정과 60초 보정은 따로 학습했습니다. 60초 보정을 선택하면 15초 예측을 대체합니다.',
                'The 15 s and 60 s updates were trained separately. A selected 60 s forecast supersedes the 15 s one.',
              ),
      );
      hidden('leg-opts', !G.local(layer));
      hidden('map', !G.local(layer));
      hidden('other-box', layer !== 'single');
      hidden('recorder', layer !== 'sensors');
      hidden('skin', layer !== 'body');
      for (const k of ['site', 'recorder', 'skin']) put(k, display[k]);
      for (const k of ['bones', 'other']) put(k, Math.round(display[k] * 100));
      const plan = T.canPlan(state);
      q('apply').disabled = !plan;
      txt(
        'run-note',
        plan
          ? t(
              '두 운동 설정만 하루에 복사합니다. 2분 후 바꾼 경우와 그대로 유지한 경우를 별도 모델로 비교합니다.',
              'Only the two commands carry over. The separate day model compares a switch after 2 min with continuing the first command.',
            )
          : t(
              '하루 모델은 같은 속도와 경사를 재현할 수 있는 전진 보행과 달리기만 가져옵니다.',
              'The day model accepts forward walking or running at matching speeds and supported grades.',
            ),
      );
      prev = priorTrace = '';
      rolling.sync();
      if (tab === 'study') study();
    }
    function study() {
      const trial = q('trial').value;
      if (trial === 'blind') put('dataset', 'switch');
      q('dataset').disabled = trial === 'blind';
      const dataset = q('dataset').value;
      txt(
        'caveat',
        trial === 'blind'
          ? t(
              '전환이 있는 기록에서만 비교했습니다. 운동의 종류는 알고 다음 설정은 모델에 주지 않았습니다.',
              'Only switch cases were tested here. The task is known and the next setting withheld.',
            )
          : dataset === 'transfer'
            ? t(
                '이 운동 과제의 전환을 전부 빼고 학습했습니다. 다른 사람에게서 얻은 과제별 기준값은 사용했습니다.',
                'Training excludes all switches of the test task. Reference levels for this task are retained from other people.',
              )
            : dataset === 'steady'
              ? t(
                  '같은 운동을 계속하던 중에 예측한 대조 실험입니다.',
                  'Control windows within uninterrupted activity.',
                )
              : t(
                  '앞뒤로 2분씩 기록이 있는 운동 전환입니다.',
                  'Each change has two minutes of records on either side.',
                ),
      );
      q('score').innerHTML = P.study(t, c, metric, trial, dataset);
    }
    function explain(v) {
      const info = {
        lag: t(
          '직전 2분 평균에 운동별 기준값의 차이를 점진적으로 더합니다. 45초가 지나면 변화량의 약 63%에 이릅니다.',
          'The change between effort references builds on the previous two minutes. This curve reaches about 63% of the change in 45 s.',
        ),
        ridge: t(
          '최근 수준과 추세, 명령의 변화로 45초 반응식의 오차를 선형 보정합니다.',
          'A linear correction to the curve uses recent levels, trends and the planned change.',
        ),
        network: t(
          '최근 2분과 다음 명령을 받아 3개 신경망이 각각 20개 값을 보정합니다. 결과는 세 모델의 평균입니다.',
          'Three networks use two minutes of history and the next command to correct 20 outputs each. The forecast averages the three.',
        ),
        scalar: t(
          '신호별로 각 30초 구간에서 도달할 변화 비율을 학습했습니다.',
          'Fitted response fractions vary by signal and half-minute.',
        ),
        instant: t(
          '두 설정의 기준값 차이를 한 번에 반영합니다.',
          'Applies the reference change immediately.',
        ),
        last: t('마지막 30초 기록을 반복합니다.', 'Repeats the final 30 s of history.'),
        mean: t('직전 2분 평균을 반복합니다.', 'Repeats the mean of the prior two minutes.'),
        target: t(
          '다른 사람의 새 운동 기준값을 그대로 씁니다.',
          'Uses only the reference at the new setting.',
        ),
        masked: t(
          '릿지 모델에 변화가 없다고 입력합니다. 명령을 숨기고 다시 학습한 15초 모델과 구분됩니다.',
          'The ridge model receives a zero command change. The hidden-command study retrains its own models.',
        ),
      };
      txt(
        'model-info',
        v.blind
          ? t(
              '다음 운동을 가린 모델은 60–120초만 예측합니다.',
              'The hidden-command forecast covers 60–120 s only.',
            )
          : info[choice.initial],
      );
      hidden('alternative', !choice.blind && choice.input === 'off' && choice.update === 'off');
      txt('selected', v.active ? c.rules[v.active.rule] : t('예측 대기', 'Awaiting switch'));
      const clipped = (v.active?.flag ?? 0) + (v.active !== v.base ? (v.base?.flag ?? 0) : 0);
      hidden('clip', !clipped);
      if (clipped)
        txt(
          'clip',
          t(
            '예측이 범위를 벗어나 일부 값을 하한 1로 잘랐습니다. 수치를 해석할 때 주의하세요.',
            'Some outputs were below range and set to 1. Interpret these forecasts with caution.',
          ),
        );
    }
    function values(v) {
      const rows = v.observed
        .map(
          (r, i) =>
            `<tr><th scope="row">${i * 30}–${i * 30 + 30}</th>${r.map((a, j) => `<td>${P.num(a, c.digits[j])}</td>`).join('')}</tr>`,
        )
        .join('');
      q('values').innerHTML = rows
        ? `<h3>${v.locked ? t('현재까지 관측 평균', 'Observed means so far') : t('입력한 관측값', 'Entered observations')}</h3><table class="ef-bins"><thead><tr><th>s</th>${c.symbols.map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`
        : `<p class="ys-small">${t('각 30초가 끝나면 해당 관측값이 보입니다.', 'Readings appear at the end of each 30 s bin.')}</p>`;
    }
    function traces(v) {
      const { measures: m } = v;
      const keep = root.ownerDocument.activeElement;
      const focus = keep?.matches('[data-ef-site],[data-ef-pod]') ? keep : null;
      q('trace').innerHTML = P.trace(t, c, v, display.site);
      q('fibres').innerHTML = P.matrix(t, c, v, display.site);
      q('pods').innerHTML = c.sites
        .map(
          (name, i) =>
            `<button type="button" data-ef-pod="${i}" aria-pressed="${i === display.recorder}" style="--hot:#80cff9"><span>${name}</span><b>${P.fold(m.motion?.[i])}</b></button>`,
        )
        .join('');
      if (focus) {
        const kind = focus.hasAttribute('data-ef-site') ? 'site' : 'pod';
        list(kind)[+focus.getAttribute('data-ef-' + kind)]?.focus({ preventScroll: true });
      }
      txt(
        'sensor-note',
        v.seconds < 15
          ? t(
              '15초가 지나면 전체 구간의 센서 보정을 선택할 수 있습니다.',
              'A complete sensor update is available at 15 s if supplied.',
            )
          : m.emg || m.motion
            ? t(
                '15초 모델은 60–120초만 예측합니다. 60초 보정을 선택하면 그때부터는 새 모델이 적용됩니다.',
                'The 15 s model predicts 60–120 s only. A selected minute update replaces it at 60 s.',
              )
            : run.state.observed
              ? t(
                  '1분을 관측한 뒤에는 15초 입력을 추가할 수 없습니다.',
                  'The first minute is sealed. Earlier inputs are closed.',
                )
              : t(
                  '사용할 신호를 선택하고 관측한 비율을 넣으세요.',
                  'Select the sensors you observed and enter their ratios.',
                ),
      );
    }
    function explainMotion(f, v) {
      const { row: r } = f;
      const source = {
        ankle: t('발목 센서 중앙값', 'Median ankle cadence'),
        spectral: t('주파수 추정', 'Spectral estimate'),
        command: t('설정 회전수', 'Commanded cadence'),
        template: t('동작 참조값', 'Template cadence'),
      }[r.source];
      const proxy =
        r.kind === 'back'
          ? t('전진 보행을 역재생합니다.', 'Reversed forward gait.')
          : r.kind === 'stairs'
            ? t(
                '일반 계단 동작을 빌렸습니다. 기구의 실제 부하는 불확실합니다.',
                'Stair-climbing proxy. Device workload is uncertain.',
              )
            : r.kind === 'cycle'
              ? t('저항은 실험 설정 번호입니다.', 'Resistance denotes a protocol setting.')
              : r.proxy
                ? t('가까운 속도의 동작입니다.', 'Pose from a nearby speed.')
                : '';
      const legend =
        layer === 'sac'
          ? t('폐포와 혈구는 개념도입니다.', 'Alveolus and blood cells are schematic.')
          : layer === 'meter'
            ? t('유량 파형은 모의 호흡입니다.', 'Flow is synthesized.')
            : layer === 'sensors'
              ? t('기기 위치는 예시입니다.', 'Device placements are illustrative.')
              : G.local(layer)
                ? t('한 채널의 변화율을 양쪽에 같이 표시합니다.', 'Each channel colors both legs.')
                : '';
      txt(
        'how',
        [
          source + ' · ' + t('동작은 재구성했습니다.', 'Motion reconstructed.'),
          proxy,
          legend,
          t('맥박과 호흡은 30초 평균으로 재현합니다.', 'Beats and breaths replay 30 s means.'),
        ]
          .filter(Boolean)
          .join(' '),
      );
      txt('headline', T.title(t, r.code));
      if (rolling.current()) return;
      txt(
        'badge',
        v.locked
          ? t('집단 재생', 'Group replay') + ' · n = ' + D.replay[v.key].n
          : t('새 예측', 'Local forecast'),
      );
      txt('method', c.rules[v.rule]);
    }
    // Switching a table or exporting a CSV leaves a settled 3D view intact.
    // Camera, size and context callbacks always force a new projection.
    let settled;
    function draw(quick = false, reuse = false) {
      if (signal.aborted) return;
      const v = sample(),
        f = clock.frame(time);
      put('time', time);
      txt('seconds', P.clock(time));
      txt('action', P.num(f.rate) + (f.row.kind === 'cycle' ? ' rpm' : t(' 보/분', ' steps/min')));
      const id = [v.index, v.completed, v.active?.rule, time >= 15].join('/');
      if (rolling.current()) {
        const clockId = [Math.floor(time / 15), v.rule, v.from, v.branch].join('/');
        if (prev !== clockId) {
          prev = clockId;
          v.rates.forEach((r, j) => txt('live-' + j, P.num(r, c.digits[j])));
          explainMotion(f, v);
        }
        rolling.paint(v, metric);
      } else if (prev !== id) {
        prev = id;
        mark('go', [0, 15, 60, 120].filter((a) => time >= a).at(-1));
        v.rates.forEach((r, j) => txt('live-' + j, P.num(r, c.digits[j])));
        explainMotion(f, v);
        explain(v);
        values(v);
        q('chart').innerHTML = P.chart(t, c, v, metric);
        q('detail').innerHTML = P.detail(t, c, v, metric);
      } else q('moving')?.setAttribute('transform', 'translate(' + P.axis(time) + ',0)');
      if (!rolling.current() && priorTrace !== v.measures.n) {
        priorTrace = v.measures.n;
        traces(v);
      }
      const u = v.sum?.[metric];
      hidden('counter', u == null);
      if (u != null) {
        const units = ['mL', 'mL', 'L', t('회', 'breaths'), t('회', 'beats')];
        txt(
          'counter',
          t('전환 후 누적 예측', 'Predicted total since switch') +
            ' · ' +
            c.symbols[metric] +
            ' ' +
            P.num(u, metric < 2 ? 0 : 1) +
            ' ' +
            units[metric],
        );
      }
      if (
        reuse &&
        !rolling.current() &&
        settled?.run === run &&
        settled.time === time &&
        settled.rule === v.rule &&
        settled.beat === v.air.beats &&
        settled.breath === v.air.cycles &&
        settled.width === q('stage').clientWidth &&
        settled.height === q('stage').clientHeight
      )
        return;
      scene.paint(f, v, display, quick || playing);
      settled =
        quick || playing
          ? null
          : {
              run,
              time,
              rule: v.rule,
              beat: v.air.beats,
              breath: v.air.cycles,
              width: q('stage').clientWidth,
              height: q('stage').clientHeight,
            };
    }
    function iconState() {
      q('play').innerHTML = icon(playing ? 'pause' : 'play', 17);
      q('play').ariaLabel = q('play').title = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      q('play').setAttribute('aria-pressed', String(playing));
    }
    function stop(paint = true) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = null;
      if (playing) {
        playing = false;
        iconState();
      }
      if (paint) draw(false, true);
    }
    function tick(now) {
      if (!playing || signal.aborted) return;
      if (last != null)
        time = Math.min(
          rolling.limits().end,
          time + Math.min(0.25, Math.max(0, (now - last) * 0.001)) * Number(q('speed').value),
        );
      last = now;
      if (time >= rolling.limits().end) return stop();
      draw(true);
      raf = requestAnimationFrame(tick);
    }
    function toggle() {
      if (playing) return stop();
      if (time >= rolling.limits().end) time = rolling.limits().start;
      playing = true;
      last = null;
      iconState();
      raf = requestAnimationFrame(tick);
    }
    function refresh(at = time, page = tab, top = false, camera = null) {
      stop(false);
      tab = page;
      const bounds = rolling.limits();
      time = Math.max(bounds.start, Math.min(bounds.end, at));
      warn();
      if (camera) chooseLayer(camera);
      else {
        sync();
        draw(false, true);
      }
      if (top) {
        board.scrollTop = 0;
        const parent = board.closest('.w-dialog-body');
        if (parent && parent.scrollTop > root.querySelector('.ys-side').offsetTop)
          root.querySelector('.ys-nav').scrollIntoView({ block: 'start' });
      }
    }
    function chooseLayer(k) {
      if (k.startsWith('site')) {
        display.site = Number(k.slice(4));
        k = 'emg';
      }
      if (k.startsWith('pod')) {
        display.recorder = Number(k.slice(3));
        k = 'sensors';
      }
      if (!G.modes.includes(k)) return;
      layer = k;
      sync();
      scene.reset(layer, display.site, display.recorder);
    }
    function go(n) {
      if (n === 0) {
        choice.input = choice.update = 'off';
        refresh(n, 'forecast', true);
      } else if (n === 15) {
        choice.update = 'off';
        if (choice.input === 'off')
          choice.input = run.sensor.emg ? 'emg' : run.sensor.motion ? 'motion' : 'off';
        refresh(n, 'sensor', true, run.sensor.motion && !run.sensor.emg ? 'sensors' : 'emg');
      } else if (n === 60) {
        if (choice.update === 'off' && !choice.blind)
          choice.update = run.state.revised?.shift ? 'shift' : run.state.observed ? 'pulse' : 'off';
        refresh(n, 'feedback', true, 'chest');
      } else refresh(n, 'forecast', true);
    }
    function setTab(k) {
      if (k === 'clock') refresh(time === 0 ? 15 : time, k, true);
      else if (k === 'sensor') refresh(Math.max(15, time), k, true);
      else if (k === 'feedback') refresh(Math.max(60, time), k, true);
      else refresh(time, k, true);
    }
    const refHistory = (a) => range(4, () => D.fit.actions[a]);
    const prior = (a) =>
      run.locked && run.state.before === a ? run.key : R.groups.find((k) => D.replay[k].before === a);
    let dirty = false,
      seedInfo = '';
    const simulated = t(
      '하루 모델의 모의 기록입니다. 이산화탄소는 산소 섭취량의 0.85배로 가정했습니다.',
      'Day-model simulation. CO₂ output assumes 0.85 times oxygen uptake.',
    );
    const reference = t(
      '이전 운동의 학습 표본 평균을 네 구간에 반복합니다.',
      'Training reference at the old setting, repeated in four bins.',
    );
    const personal = t('직접 입력한 과거 기록을 유지합니다.', 'Keeping the history you entered.');
    const groupNote = (k) =>
      t('직전 기록의 출처는 ', 'History from ') +
      T.pair(t, D.replay[k].before, D.replay[k].after) +
      ' · n = ' +
      D.replay[k].n;
    function seed(history, info, source) {
      draftKind = source ?? (info === simulated ? 'day' : info === reference ? 'reference' : 'group');
      history.forEach((r, i) => r.forEach((n, j) => put('past-' + i + '-' + j, +n.toFixed(5))));
      seedInfo = info;
      dirty = false;
      txt('seed', info);
    }
    function draftNote() {
      const a = +q('before').value,
        b = +q('after').value;
      q('personal').disabled = !T.canPlan({ before: a, after: a });
      q('prefill').disabled = !prior(a);
      q('today').disabled = !match;
      const note = match
        ? t('하루에서 가져오면 이 운동으로 바뀝니다. ', 'From day will use ') +
          T.pair(t, match.before, match.after)
        : t(
            '하루에서 불러오려면 지원하는 속도와 경사로 각 2분 이상 연속 운동이 필요합니다.',
            'Day import requires two adjacent bouts of at least two minutes each at supported settings.',
          );
      const workload =
        M.task(a) === 5
          ? t(
              '기구 설정은 기록의 구분 코드입니다. 실제 와트는 불확실합니다. ',
              'Stairmill settings are record codes. Watts are uncertain. ',
            )
          : M.task(a) === 4
            ? t('저항은 장치 설정 번호입니다. ', 'Resistance is a device setting. ')
            : '';
      txt('origin', workload + note);
      txt('seed', dirty ? personal : seedInfo);
    }
    function setTask(a, b) {
      const task = M.task(a);
      put('task', task);
      const items = P.options(Object.fromEntries(M.tasks[task].map((i) => [i, T.title(t, i)])));
      for (const k of ['before', 'after']) q(k).innerHTML = items;
      put('before', a);
      put('after', b);
      draftNote();
    }
    function loadDraft() {
      const { before: a, after: b, history } = run.state;
      setTask(a, b);
      seed(
        history,
        run.locked
          ? groupNote(run.key)
          : seedKind === 'day'
            ? simulated
            : seedKind === 'reference'
              ? reference
              : seedKind === 'group'
                ? t('집단 실험의 직전 기록을 사용합니다.', 'Using history from the group replay.')
                : t('현재 실험의 직전 기록입니다.', 'History of this experiment.'),
        run.locked ? 'group' : seedKind,
      );
    }
    function freshStart() {
      if (!dirty) seed(refHistory(+q('before').value), reference);
      draftNote();
    }
    function clearFollowup() {
      for (const id of ['emg', 'imu', 'minute', 'end'])
        for (const el of q(id + '-grid').querySelectorAll('input')) el.value = '';
      q('use-emg').checked = q('just-pulse').checked = true;
      q('use-motion').checked = false;
    }
    function swap(next, local = false) {
      run = next;
      if (!run.locked) recent = run;
      const { before, after } = run.state;
      clock = Q.clock(before, after, 225);
      if (local) {
        choice.input = choice.update = 'off';
        choice.blind = false;
        clearFollowup();
        refresh(0, 'forecast', true, layer);
      } else {
        if (!dirty) loadDraft();
        refresh(time, tab, false, layer);
      }
    }
    function read(name) {
      const n = q(name);
      if (!n.validity.valid || !Number.isFinite(n.valueAsNumber)) {
        const error = new RangeError('effort-field');
        error.node = n;
        throw error;
      }
      return n.valueAsNumber;
    }
    const grid = (key, n) => range(n, (i) => range(5, (j) => read(key + '-' + i + '-' + j)));
    function attempt(fn) {
      stop(false);
      let next;
      try {
        next = fn();
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        const el = err.node;
        warn(
          el
            ? el.ariaLabel + ' · ' + t('입력 범위 ', 'Enter a value from ') + el.min + '–' + el.max
            : err.message === 'effort-budget'
              ? t(
                  '환기량, 호흡수와 가스 교환의 조합을 확인하세요. 산소와 이산화탄소는 mL/min입니다.',
                  'Check the ventilation, breathing and gas balance. Both gas values must be in mL/min.',
                )
              : t(
                  '신호 선택과 입력 범위를 확인하세요. 예측은 바뀌지 않았습니다.',
                  'Check the selected channels and valid ranges. Forecast unchanged.',
                ),
        );
        if (el) el.focus({ preventScroll: true });
        draw();
        return null;
      }
      return next;
    }
    click('custom', () => {
      if (!dirty) loadDraft();
      setTab('edit');
    });
    change('task', (i) => {
      const v = M.tasks[+i];
      setTask(v[0], v[1]);
      freshStart();
    });
    change('before', freshStart);
    change('after', draftNote);
    on(q('past-grid'), 'input', () => {
      dirty = true;
      txt('seed', personal);
    });
    click('level', () => seed(refHistory(+q('before').value), reference));
    click('prefill', () => {
      const k = prior(+q('before').value);
      if (k) seed(D.replay[k].history, groupNote(k));
    });
    click('personal', () => {
      const result = attempt(() => T.generate(st.person, +q('before').value));
      if (result) {
        warn();
        seed(result, simulated);
      }
    });
    click('today', () => {
      if (!match) return;
      const rows = attempt(() => T.history(day, match.at));
      if (rows) {
        warn();
        setTask(match.before, match.after);
        seed(rows, simulated);
      }
    });
    click('issue', () => {
      const next = attempt(() => R.local(+q('before').value, +q('after').value, grid('past', 4)));
      if (next) {
        seedKind = dirty ? 'manual' : draftKind;
        dirty = false;
        swap(next, true);
      }
    });
    for (const id of ['use-emg', 'use-motion', 'just-pulse']) change(id, () => refresh());
    click('neutral', () => {
      for (const id of ['emg', 'imu'])
        for (const el of q(id + '-grid').querySelectorAll('input')) el.value = 1;
      warn();
    });
    click('sense', () => {
      const next = attempt(() =>
        R.sense(run, {
          emg: q('use-emg').checked ? range(8, (i) => read('emg-' + i)) : null,
          motion: q('use-motion').checked ? range(4, (i) => read('imu-' + i)) : null,
        }),
      );
      if (!next) return;
      recent = run = next;
      choice.input = next.sensor.emg ? (next.sensor.motion ? 'fusion' : 'emg') : 'motion';
      go(15);
    });
    click('advance', () => {
      const pulse = q('just-pulse').checked;
      const next = attempt(() =>
        R.advance(run, pulse ? range(2, (i) => read('minute-' + i + '-4')) : grid('minute', 2)),
      );
      if (!next) return;
      recent = run = next;
      choice.update = pulse ? 'pulse' : 'shift';
      go(60);
    });
    click('finish', () => {
      const next = attempt(() => R.finish(run, grid('end', 2)));
      if (!next) return;
      recent = run = next;
      go(120);
    });
    function selectMetric(value) {
      metric = Number(value);
      refresh();
    }
    change('case', (key) => swap(key === 'local' ? recent : R.group(key)));
    change('metric', selectMetric);
    change('study-metric', selectMetric);
    change('dataset', study);
    change('trial', study);
    change('initial', (v) => {
      choice.initial = v;
      choice.input = choice.update = 'off';
      refresh(Math.max(0, time));
    });
    click('restore', () => {
      choice.blind = false;
      choice.input = choice.update = 'off';
      refresh(Math.max(0, time));
    });
    change('input', (v) => {
      choice.input = v;
      choice.update = 'off';
      refresh(Math.max(15, time));
    });
    change('update', (v) => {
      choice.update = v;
      refresh(Math.max(60, time));
    });
    change('blind', () => {
      choice.blind = q('blind').checked;
      refresh(Math.max(15, time));
    });
    change('skin', (v) => {
      display.skin = v;
      draw();
    });
    change('site', (v) => {
      display.site = Number(v);
      chooseLayer(layer);
    });
    change('recorder', (v) => chooseLayer('pod' + v));
    on(shell, 'click', (e) => {
      const b = e.target.closest('button')?.dataset;
      if (!b) return;
      if (b.efLayer) chooseLayer(b.efLayer);
      else if (b.efTab) setTab(b.efTab);
      else if (b.efMetric) selectMetric(b.efMetric);
      else if (b.efSite) {
        display.site = Number(b.efSite);
        chooseLayer(layer === 'single' ? 'single' : 'emg');
      } else if (b.efPod) chooseLayer('pod' + b.efPod);
      else if (b.efGo) go(Number(b.efGo));
    });
    let hit;
    on(q('stage'), 'pointerdown', (e) => {
      hit =
        e.isPrimary && e.button === 0 && !e.target.closest('button,input,select')
          ? { x: e.clientX, y: e.clientY }
          : null;
    });
    on(q('stage'), 'pointerup', (e) => {
      if (!hit || layer !== 'emg' || Math.hypot(hit.x - e.clientX, hit.y - e.clientY) > 5) return;
      hit = null;
      const box = q('stage').getBoundingClientRect();
      const part = scene.pick(e.clientX - box.left, e.clientY - box.top);
      const site = S.EffortLimb.mesh().idsByPart.get(part?.id);
      if (site == null) return;
      display.site = site;
      chooseLayer('single');
    });
    for (const k of ['time', 'bones', 'other']) {
      function set(quick) {
        const val = q(k).valueAsNumber;
        if (k === 'time') {
          stop(false);
          time = val;
        } else display[k] = val / 100;
        clearTimeout(restore);
        draw(quick);
        if (quick) restore = setTimeout(() => draw(false, true), 150);
      }
      on(q(k), 'input', () => set(true));
      change(k, () => set(false));
    }
    // The plot shares the timeline scale. Use its SVG transform so
    // CSS scaling, letterboxing and page scroll leave the cursor aligned.
    on(q('chart'), 'click', (e) => {
      const svg = q('plot'),
        ctm = svg?.getScreenCTM();
      if (!ctm || !svg.contains(e.target)) return;
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      const value = P.elapsed(point.x);
      if (value != null) refresh(value);
    });
    click('play', toggle);
    click('csv', () => {
      if (rolling.current()) return rolling.csv();
      stop();
      save(
        new Blob([R.csv(sample())], { type: 'text/csv;charset=utf-8' }),
        'hwm-effort-' + time.toFixed(2) + 's.csv',
      );
    });
    for (const [id, module] of [
      ['model', M],
      ['early', E],
    ])
      click(id + '-file', () => {
        save(new Blob([module.save()], { type: 'application/json' }), 'hwm-effort-' + id + '.json');
      });
    put('speed', '1.0');
    put('trial', options.trial ?? 'zero');
    put('dataset', 'switch');
    iconState();
    loadDraft();
    sync();
    scene.reset(layer, display.site, display.recorder);
    return {
      trial() {
        const scenario = T.scenario(run.state);
        return scenario
          ? {
              ...scenario,
              trialMinute: 4,
              signal: ['oxygen', 'oxygen', 'ventilation', 'breaths', 'hr'][metric],
            }
          : null;
      },
      dispose() {
        stop(false);
        clearTimeout(restore);
        owner.abort();
        run = recent = clock = null;
        shell.remove();
      },
    };
  }
  S.EffortLab = Object.freeze({ create, markup: V.markup, request: T.request });
})(globalThis.HWMStudio);
