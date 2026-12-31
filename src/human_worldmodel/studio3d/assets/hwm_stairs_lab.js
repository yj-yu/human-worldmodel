/* An editable simulation and a locked study replay use separate
 * inputs. Ordinary navigation never changes the day in the background. */
(function (S) {
  'use strict';
  const C = S.StairsRun,
    R = S.StairsRig,
    G = S.StairsScene,
    P = S.StairsPlot,
    V = S.StairsView;
  const D = S.Dynamics,
    E = S.MealStairsData;
  const { num, signed, clock } = P;
  const { icon } = S.WorldView;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const deg = (x) => num(x, 1) + '°';
  function request(line, options = {}) {
    const x = line.normalize('NFKC').trim().toLowerCase();
    if (
      !/계단|\bstairs?\b/.test(x) ||
      !/3d|실험실|계단\s*(?:자세|모션|동작|연구)|\b(?:lab|motion|study)\b/.test(x)
    )
      return null;
    if (/^(?:식후\s*계단|post[- ]meal stairs?)\s*(?:3d|연구|실험실|lab|study)[ ?.!]*$/.test(x))
      return { tab: 'meal' };
    const layer = /무릎|knee/.test(x)
      ? 'knee'
      : /혈관|vessels?/.test(x)
        ? 'vessels'
        : /근육|muscle/.test(x)
          ? 'muscle'
          : /발목|발\s*디딤|feet|foot/.test(x)
            ? 'feet'
            : /심폐|chest/.test(x)
              ? 'chest'
              : 'body';
    const text = x.replace(/3d|실험실|모션|동작|자세|연구|\b(?:lab|motion|study)\b/g, ' ').trim();
    if (
      /^(?:(?:열어|보여)\s*줘|show|open|the|계단|무릎|발\s*디딤|혈관|근육|심폐|발목|stairs?|knee|vessels?|feet|foot|muscle|chest|[?.! ])+$/.test(
        text,
      )
    )
      return { layer, tab: /연구|study/.test(x) ? 'study' : 'motion' };
    const plan = S.ScenarioPrompt.parse(text, options);
    if (!plan.ok || plan.keep || plan.view || !plan.events.some((e) => e.kind === 'stairs'))
      return { invalid: plan.error || 'movement' };
    return { layer, proposed: plan };
  }
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(l),
      owner = new AbortController(),
      { signal } = owner;
    const q = (id) => root.querySelector('#ys-' + id);
    const on = (node, kind, fn) => node.addEventListener(kind, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const keys = (k) => [...root.querySelectorAll('[data-st-' + k + ']')];
    const select = (k, fn) =>
      keys(k).forEach((el) => on(el, 'click', () => fn(el.getAttribute('data-st-' + k))));
    const pressed = (el, yes) => el.setAttribute('aria-pressed', String(!!yes));
    const mark = (k, v) =>
      keys(k).forEach((el) => pressed(el, el.getAttribute('data-st-' + k) === String(v)));
    const put = (id, v) => {
      if (q(id).value !== String(v)) q(id).value = String(v);
    };
    const val = (id) => q(id).valueAsNumber;
    const txt = (id, v) => {
      if (q(id).textContent !== String(v)) q(id).textContent = String(v);
    };
    const hint = (id, v) => {
      const b = q(id);
      b.title = b.ariaLabel = v;
    };
    const shell = q('shell'),
      board = root.querySelector('.ys-board');
    const day = options.proposed
      ? { events: D.check(options.proposed.events), start: options.proposed.start, person: st.person }
      : st.result.current;
    const hasStairs = day.events.some((e) => e.kind === 'stairs');
    const found = options.stairs
      ? day.events.findIndex((e) => e.kind === 'stairs' && e.at === options.at)
      : C.locate(day, st.minute);
    let source = found >= 0 && !options.directionOverride ? 'day' : 'single';
    let index = found >= 0 ? found : day.events.length;
    const preset = day.events[index];
    let config = { ...D.makeEvent('stairs', 0), ...preset };
    if (source === 'single') {
      config = D.makeEvent('stairs', 0, { direction: options.directionOverride || 'up' });
    }
    let tab = options.tab ?? 'motion',
      layer = options.layer ?? 'body',
      mode = options.stairs ? 'loop' : 'flight';
    let pair,
      win,
      angles,
      response,
      study,
      invalid = false;
    let labelRef = true,
      metric = 'hr',
      sample = 0,
      follow = true,
      dose = 3,
      chem = 'glucose',
      basis = 'seated';
    let seconds = 0,
      playing = false,
      last = null,
      raf = 0,
      restore = 0,
      startPoint = null;
    let skin = 'kit',
      rail = true,
      arc = true,
      muscle = 0.96,
      bone = 0.34;
    const scene = G.create(root, l, signal, software, draw, changeLayer);
    function choiceList() {
      const select = q('which');
      select.replaceChildren();
      day.events.forEach((e, i) => {
        if (e.kind === 'stairs')
          select.add(new Option(l.at(day.start, e.at) + ' · ' + l.stairWay(e.direction), String(i)));
      });
      if (!hasStairs) select.add(new Option(t('추가', 'Add'), String(index)));
      select.value = String(index);
      select.disabled = !hasStairs;
    }
    const drawer = () => tab === 'meal';
    function refreshPanels() {
      const show = (id, active) => {
        q(id).hidden = !active;
      };
      mark('tab', tab);
      show('angles', tab === 'motion');
      show('settings', tab === 'motion');
      show('response', tab === 'body');
      show('cost', tab === 'body');
      show('trial', drawer());
      show('evidence', tab === 'study');
      show('run', tab !== 'study');
      shell.dataset.tab = tab;
      board.scrollTop = 0;
    }
    function updateSettings() {
      put('load', source);
      put('offset', config.at);
      for (const [id, k] of [
        ['height', 'rise'],
        ['rate', 'amount'],
        ['length', 'duration'],
      ]) {
        put(id, config[k]);
        put(id + '-slide', config[k]);
      }
      put('which', index);
      q('event').hidden = source !== 'day';
      mark('way', config.direction);
      mark('size', config.rise);
    }
    function invalidState(reason = '') {
      invalid = !!reason;
      for (const id of ['apply', 'day-file', 'angles-file', 'play', 'time', 'previous', 'next'])
        q(id).disabled = invalid;
      for (const k of ['mode', 'half', 'tab'])
        for (const b of keys(k)) b.disabled = invalid && (k !== 'tab' || b.dataset.stTab !== 'motion');
      q('stage').classList.toggle('ys-dim', invalid);
      q('alert').hidden = !invalid;
      txt('alert', reason);
      shell.dataset.valid = String(!invalid);
    }
    function resetClock(anchor, index) {
      ({ win, seconds } = C.focus(pair, mode, anchor, index));
      follow = true;
      sample = pair.e.at + Math.round(seconds / 60);
    }
    function compile(prefill = false) {
      stop(false);
      let next;
      try {
        const entries = source === 'day' ? day.events.slice() : [];
        const i = source === 'day' ? index : 0;
        entries[i] = { ...config, at: source === 'day' ? config.at : 0 };
        next = C.compare(st.person, entries, i, day.start, source === 'day' ? day.n : undefined);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        invalidState(
          t(
            '입력값 또는 일정을 확인하세요. 다른 운동이나 수면과 겹치지 않도록 시각과 길이를 조정하세요. 마지막 유효한 계산을 표시합니다.',
            'Check values and timing. Avoid overlap with exercise or sleep. Showing the last valid run.',
          ),
        );
        return false;
      }
      invalidState();
      const resume = prefill && options.stairs;
      let anchor = prefill || !pair ? Math.min(60, 0.32 * next.duration) : Math.min(seconds, next.duration);
      if (resume) {
        // The day slider names the end of an interval. The movement
        // there represents its start, including the side of a round trip.
        anchor = 60 * Math.max(0, st.minute - 1 - next.e.at);
        if (next.e.direction === 'both')
          anchor =
            options.way === 'down'
              ? Math.max(anchor, next.duration / 2)
              : Math.min(anchor, next.duration / 2 - 0.001);
      }
      const phase = resume
        ? (options.phase ?? 3) / 50
        : mode === 'flight'
          ? win && !prefill
            ? C.phaseAt(win, seconds)
            : 2.83
          : null;
      pair = next;
      resetClock(anchor, phase);
      details();
      resetPlot();
      draw();
      return true;
    }
    function edit() {
      stop(false);
      let bad = false;
      for (const id of ['height', 'rate', 'length', 'offset']) {
        const active = id !== 'offset' || source === 'day';
        const err = active && (!q(id).validity.valid || !Number.isInteger(val(id)));
        q(id).setAttribute('aria-invalid', String(err));
        bad ||= err;
      }
      if (bad) {
        invalidState(
          t(
            '한 단 90–200 mm, 분당 20–150걸음, 1–180분입니다. 모든 값을 정수로 입력하세요. 마지막 유효한 계산을 표시합니다.',
            'Use whole numbers, 90–200 mm, 20–150 steps/min and 1–180 min. Showing the last valid run.',
          ),
        );
        return;
      }
      config = {
        ...config,
        rise: val('height'),
        duration: val('length'),
        amount: val('rate'),
        at: source === 'day' ? val('offset') : 0,
      };
      updateSettings();
      compile();
    }
    function load() {
      source = q('load').value;
      if (source === 'day') {
        const e = day.events[index];
        config = e
          ? { ...e }
          : { ...config, at: Math.max(0, ...day.events.map((r) => r.at + (r.duration || 1))) };
      } else config = { ...config, at: 0 };
      updateSettings();
      edit();
    }
    function details() {
      const { e, cost, thermal, limited, current } = pair;
      const eventLabel =
        l.stairWay(e.direction) + ' · ' + e.duration + ' ' + c.minutes + ' · ' + e.amount + ' ' + c.steps;
      const pose = R.nearest(e.rise),
        matched = e.rise === pose;
      const grade = matched
        ? t(`한 단 ${e.rise} mm, 깊이 ${cost.depth} mm.`, `Rise ${e.rise} mm, tread ${cost.depth} mm.`)
        : t(
            `부하는 ${e.rise} × ${cost.depth} mm, 자세는 가까운 ${pose} mm 기준입니다.`,
            `Workload uses ${e.rise} × ${cost.depth} mm. Pose uses the nearest reference, ${pose} mm.`,
          );
      const both = e.direction === 'both';
      txt(
        'proxy',
        grade +
          ' ' +
          (both
            ? t(
                '왕복은 평균 부하로 계산합니다. 방향은 절반에 바뀝니다.',
                'Workload is averaged. Direction changes halfway.',
              )
            : t(
                '높이와 박자를 바꿔 두 무릎을 비교하세요.',
                'Vary the rise and cadence to compare the knees.',
              )),
      );
      q('halves').hidden = !both;
      txt('run-title', eventLabel);
      txt(
        'run-note',
        drawer()
          ? t(
              '위 실험은 연구 평균값입니다. 적용하면 현재 몸 설정으로 09:00 식사부터 다시 계산합니다. 기존 일정을 바꾸며 되돌릴 수 있습니다.',
              'This replay uses group means. Apply replaces the day with the 09:00 breakfast and recalculates with your current profile. Undo restores the day.',
            )
          : source === 'day'
            ? t(
                '이 계단 구간만 뺀 일정과 비교합니다. 나머지 조건은 두 갈래에 유지하며 되돌릴 수 있습니다.',
                'Compare with the same schedule omitting just this stair bout. Other events are retained. Undo restores the day.',
              )
            : t(
                '하루를 계단만 있는 일정과 휴식으로 교체합니다. 현재 몸 설정을 유지하며 되돌릴 수 있습니다.',
                'Replace the day with stairs alone versus rest. The profile is retained. Undo restores the day.',
              ),
      );
      txt('mass', num(current.person.mass, 1) + ' kg');
      txt('riseTotal', num(cost.ascent * e.duration, 1) + ' m');
      txt('dropTotal', num(cost.descent * e.duration, 1) + ' m');
      txt('demand', num(cost.oxygen, 2) + ' mL/kg/min');
      txt('power', signed(thermal.work, 1) + ' W');
      txt('metabolic', num(thermal.metabolic, 1) + ' W');
      txt('heat', num(thermal.generated, 1) + ' W');
      txt(
        'capacity',
        limited
          ? t(
              '요구량이 설정한 유산소 범위를 넘었습니다. 산소 목표와 일률은 제한했으며 동작은 입력한 박자 그대로입니다.',
              'Demand exceeds this profile’s aerobic range. Uptake target and power are capped. Motion keeps the requested cadence.',
            )
          : t(
              '입력한 속도와 단 높이로 추정한 정상 상태입니다. 숨과 맥박은 시간이 지나면서 변합니다.',
              'Steady estimates use the requested pace and rise. Breathing and pulse respond over time.',
            ),
      );
      q('capacity').classList.toggle('st-warn', limited);
      q('sample').min = Math.max(0, e.at - 3);
      q('sample').max = Math.min(current.n, pair.end + 15);
      Object.assign(shell.dataset, {
        source: drawer() ? 'study' : source,
        direction: e.direction,
        height: e.rise,
        reference: pose,
        rate: e.amount,
        duration: e.duration,
        begin: e.at,
        limited,
        matched,
      });
      if (drawer()) trial();
    }
    function trial() {
      mark('dose', dose);
      mark('chem', chem);
      mark('base', basis);
      const compared = basis === 'seated',
        v = C.readout(dose, chem, compared);
      const ref = E.reference[chem],
        unit = c.unit[chem];
      txt('source', '● ' + (compared ? t('논문 본문', 'Paper') : t('그래프 판독', 'Digitized')));
      txt('study-unit', unit);
      txt('model-unit', unit);
      txt('observed', signed(v.observed, 1));
      txt('forecast', signed(v.forecast, 2));
      txt('study-basis', c.base[basis] + ' · ' + dose + ' ' + c.minutes);
      txt('study-error', t('예측 오차 ', 'Error ') + signed(v.error, 2) + ' ' + unit);
      txt(
        'study-note',
        chem === 'glucose'
          ? t(
              '앉아 있을 때와 비교하면 세 조건 모두 감소 방향이 맞았습니다. 공복과 비교하면 운동한 세 조건 모두 방향이 틀렸습니다.',
              'All three decreases versus sitting had the correct sign. All three exercise changes from fasting had the wrong sign.',
            )
          : t(
              '10분 조건에서 인슐린 감소 폭을 과대평가했습니다. 세 조건의 평균 오차가 효과를 0으로 둔 기준보다 컸습니다.',
              'The 10-minute insulin decrease was overestimated. Average error across durations exceeded a zero-effect baseline.',
            ),
      );
      const precision = compared
        ? t('앉기 대비 평균 절대 오차 ', 'MAE vs sitting ') +
          num(ref.mae, 2) +
          ' · ' +
          t('효과 0 기준 ', 'zero-effect ') +
          num(ref.zero, 2)
        : t('그림 판독 범위 ', 'Digitization range ') + signed(v.range[0], 2) + ' … ' + signed(v.range[1], 2);
      txt(
        'study-detail',
        precision +
          ' ' +
          unit +
          ' · ' +
          t('결측 ', 'missing ') +
          E.study[chem].missing +
          '/124. ' +
          t('집단 평균이며 개인 예측에 쓸 수 없습니다.', 'Group means do not establish individual accuracy.'),
      );
      Object.assign(shell.dataset, { dose, chem, basis, observed: v.observed, forecast: v.forecast });
      P.trial(q('published'), t, chem, compared, dose);
    }
    function evidence() {
      const joint = q('joint').value;
      const { mae, separateMinusAligned: r } = S.StairsData.joints[joint];
      const rows = [
        [t('반대로 재생', 'Reverse'), 'reversed'],
        [t('박자 정렬', 'Align phase'), 'aligned'],
        [t('가까운 높이', 'Nearest'), 'nearest'],
        [t('내려가기 보간', 'Interpolate'), 'separate'],
      ];
      q('validation').innerHTML = V.table(
        [c.joints[joint], '120 mm', '146 mm', t('평균', 'Mean')],
        rows.map(([label, key]) => [
          label,
          ...[...mae[key].byRiser, mae[key].mae].map((v) => num(v, 2) + '°'),
        ]),
      );
      txt(
        'joint-delta',
        t('박자 정렬 대비 오차 변화 ', 'Error change vs aligned reversal ') +
          signed(r.delta, 2) +
          '° · 95% [' +
          r.interval.map((v) => signed(v, 2) + '°').join(', ') +
          '] · ' +
          r.improved +
          '/10 ' +
          t('개선', 'improved'),
      );
    }
    function syncSample() {
      const minute = pair.e.at + Math.round(seconds / 60);
      if (follow && minute !== sample) {
        sample = minute;
        read();
      }
    }
    function read() {
      const { current, base, e } = pair;
      const a = current.data[metric][sample],
        b = base.data[metric][sample];
      const [unit, digits] = D.metrics[metric];
      txt('unit', unit);
      txt('unit-b', unit);
      txt('with', num(a, digits));
      txt('without', num(b, digits));
      txt('at', l.at(current.start, sample) + ' · ' + signed(sample - e.at, 0) + ' ' + c.minutes);
      const outside = sample < e.at || sample > pair.end;
      q('outside').hidden = !outside;
      shell.dataset.outside = String(outside);
      txt('change', 'Δ ' + signed(a - b, Math.max(digits, 1)) + ' ' + unit);
      put('sample', sample);
      response?.set(sample, a, b);
      Object.assign(shell.dataset, { sample, metric, change: (a - b).toFixed(6) });
    }
    function resetPlot() {
      if (!win || signal.aborted) return;
      if (tab === 'motion') angles = P.knees(q('knees'), t, win, labelRef);
      else if (tab === 'body') {
        response = P.response(q('series'), t, pair, metric);
        read();
      } else if (tab === 'meal') trial();
      else evidence();
      mark('mode', mode);
      const end = win.to - win.from;
      q('time').max = end;
      q('time').step = mode === 'loop' ? 0.01 : 0.001;
      q('ticks').innerHTML = [0, 0.5, 1]
        .map((k) => `<i>${mode === 'loop' ? clock(k * end) : num(end * k, 2) + ' s'}</i>`)
        .join('');
    }
    function draw(quick = false) {
      if (!win || signal.aborted) return;
      const f = C.frame(pair, win, seconds);
      if (f.win !== win) {
        win = f.win;
        resetPlot();
      }
      const { pose, air, index: u } = f,
        { g } = win;
      const local = mode === 'flight' ? seconds - win.from : seconds;
      const mini = G.detail(layer);
      const name = l.stairWay(g.direction);
      const near = q('stage');
      Object.assign(near.dataset, {
        seconds: seconds.toFixed(4),
        mode,
        way: g.direction,
        poseRise: g.rise,
        clock: air.seconds.toFixed(4),
        state: playing ? 'playing' : 'still',
      });
      scene.paint(
        g,
        pose,
        air,
        { skin, rail, arc, opacity: layer === 'muscle' ? muscle : bone },
        quick || playing,
      );
      const last = mode === 'flight' && u >= 4;
      const phase =
        mode === 'loop' ? num(pose.phase, 0) + '%' : last ? t('도착', 'Landing') : Math.floor(u + 1) + ' / 4';
      txt('badge', name + ' · ' + g.rise + ' mm');
      txt('headline', mini ? deg(pose.legs[0].flex) : phase);
      txt(
        'hint',
        mode === 'flight'
          ? t('네 단과 마지막 디딤', 'Four risers and landing')
          : name + ' · ' + pair.e.amount + ' ' + c.steps,
      );
      txt('effort', t('운동 시작 ', 'Bout ') + '+' + clock(seconds));
      txt('pulse', num(air.hr, 0) + ' bpm');
      txt('air', num(air.breaths, 1) + t('회/분', '/min'));
      txt('o2', num(air.oxygen, 1));
      txt('total', num(f.steps, 1));
      put('time', local);
      txt('seconds', mode === 'loop' ? clock(local) : num(local, 2) + ' s');
      q('time').setAttribute('aria-valuetext', clock(seconds));
      if (tab === 'body') syncSample();
      if (tab === 'motion') {
        mark('half', g.direction);
        for (const [i, id] of ['r', 'l'].entries()) {
          const leg = pose.legs[i];
          txt(id + '-angle', deg(leg.flex));
          txt(id + '-ref', t('실측 기준 ', 'Ref ') + deg(leg.reference[1]));
          txt(id + '-support', leg.stance ? t('지지', 'Support') : t('이동', 'Swing'));
          q(id + '-support').dataset.on = leg.stance;
        }
        txt('cap', t('무릎뼈 회전 ', 'Patellar turn ') + deg(R.patellar(pose.legs[0].flex)));
        if (!invalid) {
          q('previous').disabled = local < 0.0001;
          q('next').disabled = seconds >= win.to - 0.0001;
        }
        const v = mode === 'loop' ? R.time(g, u) / win.rate : local;
        angles?.set(v, pose.legs[0].flex, pose.legs[1].flex);
      }
    }
    function stop(paint = true) {
      if (raf) cancelAnimationFrame(raf);
      last = null;
      raf = 0;
      if (playing) {
        playing = false;
        q('play').innerHTML = icon('play', 17);
        hint('play', t('재생', 'Play'));
        pressed(q('play'), false);
      }
      if (paint) draw();
    }
    function tick(now) {
      if (!playing || signal.aborted) return;
      if (last != null)
        seconds = Math.min(
          win.to,
          seconds + Math.max(0, Math.min(0.21, (now - last) / 1000)) * Number(q('speed').value),
        );
      last = now;
      if (seconds >= win.to) return stop();
      draw(true);
      raf = requestAnimationFrame(tick);
    }
    function toggle() {
      if (invalid) return;
      if (playing) return stop();
      if (seconds >= win.to - 0.0002) seconds = win.from;
      last = null;
      follow = true;
      playing = true;
      q('play').innerHTML = icon('pause', 17);
      hint('play', t('일시 정지', 'Pause'));
      pressed(q('play'), true);
      raf = requestAnimationFrame(tick);
    }
    function moveTo(t, quick = false) {
      if (invalid) return;
      stop(false);
      follow = true;
      seconds = clip(t, win.from, win.to);
      draw(quick);
    }
    function step(sign) {
      if (invalid) return;
      if (win.g.loop) {
        const unit = 60 / pair.e.amount;
        const x = (seconds - win.origin) / unit;
        const k = sign > 0 ? Math.floor(x + 0.0001) + 1 : Math.ceil(x - 0.0001) - 1;
        return moveTo(win.origin + k * unit);
      }
      const x = C.phaseAt(win, seconds);
      const k = sign > 0 ? Math.floor(x + 0.0001) + 1 : Math.ceil(x - 0.0001) - 1;
      moveTo(C.atStep(win, k));
    }
    function changeLayer(k) {
      layer = k;
      shell.dataset.layer = k;
      mark('layer', layer);
      q('skin').hidden = layer !== 'body';
      q('alpha').hidden = !['muscle', 'vessels'].includes(k);
      q('alpha').firstElementChild.textContent = k === 'muscle' ? t('근육', 'Muscle') : t('뼈', 'Bone');
      put('opacity', Math.round((k === 'muscle' ? muscle : bone) * 100));
      q('rails').hidden = !['feet', 'body'].includes(k);
      q('arc').hidden = k !== 'knee';
      q('chest').hidden = k !== 'chest';
      txt('chest', t('모의 호흡', 'Simulated breaths'));
      q('pick').hidden = true;
      scene.reset(k);
    }
    function changeTab(k) {
      if (invalid && k !== 'motion') return;
      stop(false);
      const before = drawer();
      tab = k;
      refreshPanels();
      if (before !== drawer()) {
        if (drawer()) study = { win, seconds, pair, mode, sample, follow };
        if (!drawer() && study) {
          ({ win, seconds, pair, mode, sample, follow } = study);
          study = null;
          details();
          resetPlot();
          draw();
        } else {
          mode = 'loop';
          pair = C.meal(dose);
          resetClock(Math.min(10, 0.4 * pair.duration));
          details();
          resetPlot();
          draw();
        }
      } else {
        resetPlot();
        draw();
      }
    }
    function slider(id, fn) {
      on(q(id), 'input', () => {
        fn(val(id), true);
        clearTimeout(restore);
        restore = setTimeout(() => draw(), 170);
      });
      on(q(id), 'change', () => {
        clearTimeout(restore);
        draw();
      });
    }
    function selectSample(value) {
      if (!pair || invalid) return;
      stop(false);
      sample = clip(Math.round(value), Number(q('sample').min), Number(q('sample').max));
      follow = sample >= pair.e.at && sample <= pair.end;
      read();
      if (follow) {
        const t = (sample - pair.e.at) * 60;
        if (mode !== 'loop') {
          mode = 'loop';
          win = C.windowAt(pair, mode, t);
          resetPlot();
        }
        moveTo(t, true);
      } else draw();
    }
    function scrub(id, fn) {
      const plot = q(id);
      on(plot, 'pointerdown', (e) => {
        if (!e.isPrimary || e.button !== 0 || invalid) return;
        plot.setPointerCapture(e.pointerId);
        stop(false);
        fn(e.clientX);
      });
      on(plot, 'pointermove', (e) => {
        if (plot.hasPointerCapture(e.pointerId)) fn(e.clientX);
      });
      on(plot, 'lostpointercapture', () => draw());
    }
    select('layer', changeLayer);
    select('tab', changeTab);
    select('mode', (k) => {
      if (invalid || k === mode) return;
      stop(false);
      mode = k;
      // Keep the physiological instant when toggling the inspection window.
      win = C.focus(pair, mode, seconds, mode === 'flight' ? 2.83 : null).win;
      resetPlot();
      draw();
    });
    select('half', (way) => {
      if (invalid) return;
      stop(false);
      const anchor = way === 'up' ? 0 : pair.duration / 2;
      resetClock(anchor, mode === 'flight' ? 2.83 : 0);
      resetPlot();
      draw();
    });
    select('way', (k) => {
      config.direction = k;
      mark('way', k);
      edit();
    });
    select('size', (k) => {
      put('height', k);
      edit();
    });
    for (const id of ['height', 'rate', 'length', 'offset']) {
      on(q(id), 'input', edit);
      if (id !== 'offset')
        on(q(id + '-slide'), 'input', () => {
          put(id, val(id + '-slide'));
          edit();
        });
    }
    on(q('which'), 'change', () => {
      index = Number(q('which').value);
      load();
    });
    on(q('load'), 'change', load);
    on(q('metric'), 'change', () => {
      metric = q('metric').value;
      resetPlot();
    });
    on(q('joint'), 'change', evidence);
    on(q('skin'), 'change', () => {
      skin = q('skin').value;
      draw();
    });
    select('chem', (k) => {
      chem = k;
      trial();
    });
    select('base', (k) => {
      basis = k;
      trial();
    });
    select('dose', (k) => {
      stop(false);
      dose = Number(k);
      const later = C.side(pair.e, seconds) === 'down';
      pair = C.meal(dose);
      const anchor = (later ? pair.duration / 2 : 0) + 10;
      resetClock(anchor, mode === 'flight' ? 2.83 : null);
      details();
      resetPlot();
      draw();
    });
    click('rails', () => {
      rail = !rail;
      pressed(q('rails'), rail);
      draw();
    });
    click('arc', () => {
      arc = !arc;
      pressed(q('arc'), arc);
      draw();
    });
    click('target', () => {
      labelRef = !labelRef;
      pressed(q('target'), labelRef);
      resetPlot();
      draw();
    });
    click('play', toggle);
    click('previous', () => step(-1));
    click('next', () => step(1));
    click('end', () => {
      selectSample(pair.end);
      draw();
    });
    slider('time', (v, quick) => moveTo(win.from + v, quick));
    slider('opacity', (v) => {
      if (layer === 'muscle') muscle = v / 100;
      else bone = v / 100;
      draw(true);
    });
    slider('sample', selectSample);
    scrub('knees', (x) => {
      const v = angles.position(x);
      const u = win.g.loop ? (2 * v) / win.length : R.steps(win.g, v * win.rate);
      moveTo(C.atStep(win, u, seconds), true);
    });
    scrub('series', (x) => selectSample(response.position(x)));
    on(q('stage'), 'keydown', (e) => {
      if (e.target !== q('stage')) return;
      if (e.code === 'Space') toggle();
      else if (e.key === '[' || e.key === ']') step(e.key === '[' ? -1 : 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    on(q('stage'), 'pointerdown', (e) => {
      startPoint = e.isPrimary && !e.target.closest('button,select,input') ? [e.clientX, e.clientY] : null;
      q('pick').hidden = true;
    });
    on(q('stage'), 'pointerup', (e) => {
      if (!startPoint || Math.hypot(e.clientX - startPoint[0], e.clientY - startPoint[1]) > 4) return;
      startPoint = null;
      const rect = q('stage').getBoundingClientRect();
      const hit = scene.pick(e.clientX - rect.left, e.clientY - rect.top);
      if (!hit?.name) return;
      const label = t(hit.ko || hit.name, hit.name);
      txt('pick', label);
      q('pick').hidden = false;
    });
    const file = (name, data) =>
      save(new Blob([data], { type: 'text/csv;charset=utf-8' }), 'hwm-stairs-' + name + '.csv');
    click('angles-file', () => file('motion', C.poseCSV(pair, win)));
    click('day-file', () => file('day', C.dayCSV(pair)));
    click('trial-file', () => file('meal', C.studyCSV()));
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    choiceList();
    updateSettings();
    mark('tab', tab);
    put('speed', '.5');
    put('joint', 'Knee');
    put('metric', metric);
    refreshPanels();
    const observer = new ResizeObserver(() => {
      if (pair && win) {
        resetPlot();
        draw();
      }
    });
    observer.observe(board);
    changeLayer(layer);
    if (drawer()) {
      tab = 'motion';
      refreshPanels();
      if (compile(true)) changeTab('meal');
    } else compile(true);
    return {
      trial() {
        if (invalid || !pair) return null;
        return C.transfer(
          pair,
          drawer() ? chem : tab === 'body' ? metric : 'oxygen',
          drawer() ? E.reference.eating + 30 : tab === 'body' ? sample : pair.end,
        );
      },
      dispose() {
        stop(false);
        clearTimeout(restore);
        owner.abort();
        observer.disconnect();
        pair = study = angles = response = win = null;
        shell.remove();
      },
    };
  }
  S.StairsLab = Object.freeze({ markup: V.markup, create, request });
})(globalThis.HWMStudio);
