/* Editable walking plans at a fork. Only an explicit transfer writes
 * either plan to the active world. Incomplete edits invalidate export. */
(function (S) {
  'use strict';
  const K = S.Breaks,
    V = S.BreaksView,
    W = S.BreaksWorld;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const number = (n) => Number(n.toFixed(2));
  function create(dialog, st, request = {}) {
    const { t, at } = st.l,
      $ = (id) => dialog.querySelector('#bk-' + id),
      el = $('lab'),
      by = (k) => el.querySelector('[data-bk="' + k + '"]'),
      apply = dialog.querySelector('[data-w="breaks-apply"]'),
      save = dialog.querySelector('[data-w="breaks-csv"]'),
      run = st.result.current,
      source = request.source;
    const title = (b, v) => {
      b.title = v;
      b.setAttribute('aria-label', v);
    };
    const pressed = (k, v) => by(k).setAttribute('aria-pressed', String(v));
    const view = S.BreaksScene.scene($('stage'), select);
    const ms = matchMedia('(prefers-reduced-motion: reduce)');
    let ctx,
      tracks,
      pair,
      forecast,
      mark,
      valid = false,
      studying = false,
      camera = 'aligned';
    let tick = 0,
      key = 'calf',
      target = 'raw',
      method = 'light',
      raf = 0,
      last = 0,
      armed = false,
      looping = false,
      bar = false,
      from = 0;
    let dispose = false;
    const scroller = dialog.querySelector('.w-dialog-body');
    const side = dialog.querySelector('.w-dialog-head');
    const nav = document.createElement('button');
    nav.type = 'button';
    nav.className = 'bk-mobile';
    side.insertBefore(nav, side.lastElementChild);
    const atPanel = () => scroller.scrollTop > $('visual').offsetHeight / 2;
    function mobile() {
      el.dataset.panel = String(atPanel());
      nav.textContent = atPanel() ? '3D ↑' : t('편집 ↓', 'Edit ↓');
    }
    function movePanel(edit) {
      if (!nav.offsetWidth) return;
      scroller.scrollTop = edit ? $('visual').offsetHeight : 0;
      mobile();
    }
    nav.addEventListener('click', () => movePanel(!atPanel()));
    scroller.addEventListener('scroll', mobile);
    mobile();
    const err = {
      level: t(
        '이 창에서는 평지 걷기만 입력하세요. 식사 등 다른 조건은 두 경로에 함께 적용됩니다.',
        'Enter only level walks here. Other events on the current plan are shared.',
      ),
      window: t(
        '시작 시각과 길이가 비교 구간 안에 있어야 합니다.',
        'Place each entire walk inside the comparison window.',
      ),
      repeat: t(
        '반복 간격보다 길거나 끝나지 않는 걷기가 있습니다.',
        'Use one complete walk no longer than the repeat interval.',
      ),
      count: t(
        '전신 일정은 경로당 최대 16개 조건입니다.',
        'The whole-body schedule accepts up to 16 events per path.',
      ),
      overlap: t(
        '한 경로의 운동 시간이 겹칩니다. 공통 일정도 확인하세요.',
        'Movement overlaps on one path. Check the shared plan too.',
      ),
      walk: t('걷기 속도는 1.6~6.5 km/h입니다.', 'Use a walking speed of 1.6 to 6.5 km/h.'),
      entry: t(
        '시작과 길이는 정수 분, 속도는 0.1 km/h 단위로 입력하세요.',
        'Use whole minutes and a speed in increments of 0.1 km/h.',
      ),
      dirty: t('문장 적용을 누르거나 입력을 비우세요.', 'Use the new text or clear the input.'),
      branch: t('하루의 마지막 시각입니다. 앞선 시각을 고르세요.', 'Choose a time before the end of the day.'),
    };
    function problem(code) {
      const message = code
        ? err[code] || t('예) 휴식 vs 시속 4km로 5분 걷기', 'Try “rest vs walk at 4 km/h for 5 min”.')
        : '';
      valid = !code;
      const dirty = !valid && !!$('text').value.trim();
      by('cancel').hidden = !dirty;
      $('rows').inert = $('edit-bottom').inert = dirty;
      by('stride').disabled = !valid || !tracks.some((l) => l.length);
      by('study').disabled = !valid;
      if (!valid && studying) tab(false);
      el.dataset.valid = String(valid);
      $('issue').hidden = $('hidden').hidden = valid;
      $('issue').textContent = $('hidden').textContent = message;
      apply.disabled = !valid || pair.unchanged;
      save.disabled = !valid;
      $('clock').disabled = by('next').disabled = by('play').disabled = !valid;
      if (!valid) play(false);
    }
    function scope() {
      const matched = forecast.paths.every((p) => p.arm !== null);
      const extremal = tracks.some((l) => l.some((w) => w.amount > 6 || w.amount < 3.2 || w.duration !== 5));
      const mode = pair.sharedExercise
        ? t('공통 운동이 추가됨 · 외삽', 'Shared exercise · extrapolation')
        : matched
          ? t('연구와 같은 걷기 시각·속도', 'Matches study walk timings and speeds')
          : extremal
            ? t('연구 밖 속도 또는 길이 · 외삽', 'Unseen speed or duration · extrapolation')
            : t('새로운 걷기 일정 · 외삽', 'New timing · extrapolation');
      $('scope').dataset.extrapolate = String(!matched);
      $('limit').hidden = matched;
      $('scope').textContent = mode + ' · ' + t('걷기만 학습', 'Walking inputs only');
      const extra = tracks.some((l) => l.some((w) => w.assumed?.length));
      const notes = [
        t(
          '비교 구간에 속한 평지 걷기만 바꿉니다. 진행 중인 걷기는 지금까지 걸은 부분을 보존합니다.',
          'Only level walks inside the window are editable. The completed part of a walk in progress stays on both paths.',
        ),
        ctx.blocked.length
          ? t(
              '겹치는 공통 운동은 이 화면의 자세와 피부 계산에서 빠집니다.',
              'The pose and skin model omit shared exercise in this window.',
            )
          : '',
        extra
          ? t('일부 입력에 기본 속도 또는 길이를 사용했습니다.', 'Some durations or speeds use defaults.')
          : '',
        t(
          '피부색은 양쪽 평균의 추정치이며 ±2°C에서 포화됩니다. 개인 체온이 아닙니다.',
          'Colors show estimated bilateral averages, saturating at ±2°C. No personal temperature measurement.',
        ),
        key === 'hr' && !pair.network.length
          ? t(
              '기록 범위나 식사량이 GRU 입력 한계를 넘어 선을 숨겼습니다.',
              'GRU line hidden because the history or meal is beyond input limits.',
            )
          : '',
        key === 'hr'
          ? t(
              '보행 심박은 직전 5분 평균입니다. 전신은 매분, 브르노 GRU는 두 시간 동안 5분 간격입니다. GRU에는 속도 입력이 없어 같은 분에 같은 길이로 걸으면 차이가 0입니다.',
              'Pace uses a trailing five-minute mean. The body reports once a minute. Brno GRU reports every five minutes for two hours. GRU has no speed input, so when times and durations are identical the pulse difference is zero.',
            )
          : '',
        t(
          '전신으로 보내면 A가 비교 기준, B가 현재 일정이 됩니다. 전신은 기존 생리 모형으로 계산합니다.',
          'Transfer sets A as the reference and B as the current plan. The main display uses its own equations.',
        ),
      ];
      $('note').textContent = notes.filter(Boolean).join(' ');
    }
    function select(next) {
      key = next;
      if (valid) display();
    }
    function cameraMode(mode) {
      if (mode === 'aligned' && looping) play(false);
      camera = mode;
      view.view(mode);
      for (const k of ['aligned', 'legs', 'whole']) pressed('view-' + k, k === mode);
      if (valid) now();
    }
    function now(quick = false) {
      if (!valid) return;
      const { paths, differences } = forecast;
      const stamp = at(ctx.start, tick);
      const limb = key === 'thigh' ? 'thigh' : 'calf';
      const isSkin = key === limb;
      $('now').textContent = stamp;
      $('offset').textContent = '+' + tick + t('분', ' min');
      $('clock').value = tick;
      $('clock').setAttribute('aria-valuetext', stamp + ' · ' + $('offset').textContent);
      mark(tick);
      const bp = $('bp').value;
      for (const k of ['calf', 'thigh', 'hr', bp]) {
        const button = k === bp ? el.querySelector('.bk-more') : by('pick-' + k);
        button.querySelector('small').textContent = V.name(t, k);
        button.querySelector('b').textContent = V.signed(differences[k][tick]);
        if (k === bp) button.dataset.active = String(key === bp);
        else pressed('pick-' + k, key === k);
      }
      for (const [j, p] of paths.entries()) {
        const node = $(j ? 'b' : 'a'),
          speed = p.speed[tick - 1];
        node.querySelector('span').textContent = speed ? number(speed) + ' km/h' : t('걷기 없음', 'No walk');
        const val = p.series[key][tick],
          b = $(j ? 'right' : 'left');
        b.textContent = V.signed(val) + ' ' + V.unit(key);
        b.title = V.name(t, key) + ' · ' + t('걷지 않을 때 대비', 'vs no walk');
      }
      $('legend').textContent =
        (isSkin ? V.name(t, key) : t('피부색 °C · ', 'Skin °C · ') + V.name(t, key)) +
        ' ' +
        t('걷지 않을 때 대비', 'vs no walk');
      const measured = K.observation(paths, key, target, tick);
      if (measured !== null)
        $('legend').textContent += ' · ' + t('연구 B−A ', 'Trial B−A ') + V.signed(measured) + ' ' + V.unit(key);
      for (const button of el.querySelectorAll('[data-bk^="goto-"]')) {
        const [, j, i] = button.dataset.bk.split('-');
        const action = tracks[j][i];
        button.setAttribute('aria-pressed', String(action.at < tick && action.at + action.duration >= tick));
      }
      view.set(pair, forecast, tick, key, quick || armed || looping);
    }
    function display() {
      forecast = K.forecast(pair, method, target);
      for (const value of ['raw', 'change']) pressed(value, target === value);
      scope();
      mark = V.chart($, t, pair, forecast, key);
      $('study').innerHTML = V.validation(t, key, method, target);
      now();
    }
    function play(go, repeat = false) {
      cancelAnimationFrame(raf);
      armed = go && valid;
      looping = repeat && valid;
      if (looping && !forecast.paths.some((p) => p.speed[tick - 1])) {
        const all = tracks
          .flat()
          .map((e) => e.at + Math.ceil(e.duration / 2))
          .sort((a, b) => a - b);
        if (all.length) tick = all.find((m) => m > tick) ?? all[0];
        else looping = false;
      }
      if ((armed || looping) && camera === 'aligned') cameraMode('legs');
      const stride = by('stride');
      title(
        stride,
        looping ? t('동작 멈추기', 'Pause walking') : t('한 시각의 보행 동작 반복', 'Loop one walking minute'),
      );
      stride.innerHTML = S.WorldView.icon(looping ? 'pause' : 'walk', 16);
      pressed('stride', looping);
      last = 0;
      from = tick;
      if (armed && tick === ctx.n) tick = from = 0;
      const button = by('play');
      button.innerHTML = S.WorldView.icon(armed ? 'pause' : 'play', 14);
      title(button, armed ? t('정지', 'Pause timeline') : t('시간 재생', 'Play timeline'));
      button.setAttribute('aria-pressed', String(armed));
      if (valid) now();
      if (armed || looping) raf = requestAnimationFrame(advance);
    }
    function advance(instant) {
      if ((!armed && !looping) || dispose) return;
      const dt = Math.min(0.15, last ? (instant - last) / 1000 : 0);
      last = instant;
      if (looping) {
        view.stride(dt);
        raf = requestAnimationFrame(advance);
        return;
      }
      const active = forecast.paths.some((p) => p.speed[tick] > 0);
      from += dt * (active ? 1.25 : 7);
      if (tick !== Math.floor(from)) {
        tick = Math.min(ctx.n, Math.floor(from));
        now(true);
      }
      if (!ms.matches) view.stride(dt);
      if (tick === ctx.n) play(false);
      else raf = requestAnimationFrame(advance);
    }

    function summaries() {
      for (const [i, lane] of tracks.entries()) {
        const section = $('rows').children[i];
        const mins = lane.reduce((a, e) => a + e.duration, 0),
          km = lane.reduce((a, e) => a + (e.duration * e.amount) / 60, 0);
        section.querySelector('strong').textContent = Number.isFinite(mins + km)
          ? mins
            ? mins + t('분', ' min') + ' · ' + km.toFixed(2) + ' km'
            : t('걷기 없음', 'No walks')
          : '—';
        by('add-' + i).disabled = lane.length + ctx.kept.length >= S.Dynamics.maxEvents;
      }
    }
    function update(reset = false) {
      valid = false;
      play(false);
      if (reset) $('rows').innerHTML = V.editor(t, tracks, ctx.n);
      summaries();
      if ($('rows').querySelector('input:invalid')) return problem('entry');
      try {
        pair = W.simulate(ctx, tracks);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return problem(e.message);
      }
      problem('');
      display();
      if (pair.unchanged) {
        $('issue').hidden = false;
        $('issue').textContent = t(
          '두 경로가 같습니다. 한쪽의 걷기를 추가하거나 바꾸세요.',
          'Both paths are identical. Add or change a walk on one side.',
        );
      }
    }
    function install(list, minute, clear = true) {
      tracks = list;
      if (clear) $('text').value = '';
      tick = clamp(minute, 0, ctx.n);
      update(true);
    }
    function first(list) {
      const events = list.flat();
      if (!events.length) return Math.min(ctx.n, 60);
      // Start just after the first completed bout, not at the daily peak.
      return Math.min(ctx.n, Math.min(...events.map((e) => e.at + e.duration)) + 5);
    }
    function openText() {
      const input = $('text').value,
        text = W.request(input)?.text ?? input;
      try {
        const list = W.prompts(text, ctx);
        install(list, first(list), false);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        problem(e.message);
      }
    }
    function openScope(origin, text = '') {
      ctx = W.scope(run, st.assumed, origin);
      $('clock').max = ctx.n;
      $('at').value = origin;
      by('trial').disabled = ctx.n < K.maximum;
      const list = [[], ctx.saved.map((e) => ({ ...e }))];
      install(list, st.minute > origin && st.minute <= origin + ctx.n ? st.minute - origin : first(list));
      if (text) {
        $('text').value = text;
        openText();
      }
    }
    function tab(study) {
      studying = study;
      $('edit').hidden = study;
      $('study').hidden = !study;
      $('scroll').scrollTop = 0;
      pressed('study', study);
      pressed('edit', !study);
      if (study && valid) $('study').innerHTML = V.validation(t, key, method, target);
    }
    function jump(m, quick = false) {
      if (!valid) return;
      tick = clamp(Math.round(m), 0, ctx.n);
      if (armed || looping) play(false);
      now(quick);
    }
    function next() {
      const marks = [...tracks.flat().map((e) => e.at + Math.ceil(e.duration / 2)), ...S.BreaksData.times];
      const after = marks.filter((v) => v > tick && v <= ctx.n);
      jump(after.length ? Math.min(...after) : 0);
    }
    function add(j) {
      const occupied = [...ctx.blocked.map((e) => ({ ...e, at: e.at - ctx.at })), ...tracks[j]];
      const length = Math.min(ctx.n, 5);
      const last = Math.max(0, ...tracks[j].map((e) => e.at + e.duration));
      const preferred = last ? last + Math.max(1, Math.min(45, ctx.n - last - length)) : 0;
      let start = -1;
      for (let i = 0; i < ctx.n; i++) {
        const m = (preferred + i) % ctx.n;
        if (m + length > ctx.n || occupied.some((e) => e.at < m + length && e.at + e.duration > m)) continue;
        start = m;
        break;
      }
      if (start < 0) return problem('overlap');
      tracks[j].push(W.walk(start, 3.2, length));
      install(tracks, start + Math.ceil(length / 2));
      $('rows').children[j].querySelector('.bk-row:last-child input')?.focus();
    }
    function handle(k) {
      const [command, a, b] = k.split('-');
      if (command === 'view') return cameraMode(a);
      if (command === 'pick') return select(a);
      if (command === 'jump') return jump(+a);
      if (command === 'goto' && valid) {
        const e = tracks[+a][+b];
        jump(e.at + Math.ceil(e.duration / 2));
        if (camera === 'aligned') cameraMode('legs');
        movePanel(false);
        return;
      }
      if (k === 'study' || k === 'edit') {
        tab(k === 'study');
        movePanel(true);
        return;
      }
      if (k === 'cancel') {
        $('text').value = '';
        update();
        $('text').focus();
        return;
      }
      if (k === 'stride') return play(false, !looping);
      if (k === 'play') return play(!armed);
      if (k === 'next') return next();
      if (k === 'trial') {
        const list = [3.2, 6].map((amount) => [50, 100, 150].map((m) => W.walk(m, amount)));
        install(list, 60);
      } else if (k === 'import') openScope(ctx.at);
      else if (k === 'parse') {
        openText();
        if (valid) movePanel(false);
      } else if (k === 'swap') install(tracks.slice().reverse(), tick);
      else if (k === 'raw' || k === 'change') {
        target = k;
        if (valid) display();
        else for (const choice of ['raw', 'change']) pressed(choice, target === choice);
      } else if (command === 'add') add(+a);
      else if (command === 'remove') {
        tracks[+a].splice(+b, 1);
        install(tracks, tick);
      } else view.command(k);
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-bk]');
      if (b && !b.disabled) handle(b.dataset.bk);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target === $('text')) {
        e.preventDefault();
        openText();
      }
    });
    el.addEventListener('input', (e) => {
      const n = e.target;
      if (n === $('clock')) return jump(n.valueAsNumber, true);
      if (n === $('text')) {
        if (n.value.trim()) problem('dirty');
        else update();
      }
      if (n.dataset.field) {
        const w = tracks[n.dataset.lane][n.dataset.i];
        w[n.dataset.field] = n.valueAsNumber;
        w.assumed = w.assumed.filter((key) => key !== n.dataset.field);
        $('text').value = '';
        update();
      }
    });
    $('bp').addEventListener('focus', () => select($('bp').value));
    el.addEventListener('change', (e) => {
      const n = e.target;
      if (n === $('clock')) now();
      if (n === $('at')) openScope(Number(n.value));
      if (n === $('method')) {
        method = n.value;
        if (valid) display();
      }
      if (n === $('bp')) select(n.value);
    });
    const chart = $('traces');
    function fromPlot(e, quick) {
      const r = chart.getBoundingClientRect();
      jump((ctx.n * (e.clientX - r.left)) / r.width, quick);
    }
    chart.addEventListener('pointerdown', (e) => {
      if (e.button || !valid) return;
      chart.setPointerCapture(e.pointerId);
      bar = true;
      fromPlot(e, true);
    });
    chart.addEventListener('pointermove', (e) => {
      if (bar && chart.hasPointerCapture(e.pointerId)) fromPlot(e, true);
    });
    chart.addEventListener('lostpointercapture', () => {
      bar = false;
      now();
    });
    const origins = new Set([0]);
    if (st.minute < 1440) origins.add(st.minute);
    for (let m = 60; m <= run.n && m < 1440; m += 60) origins.add(m);
    for (const e of run.events) if (e.kind === 'walk') origins.add(e.at);
    const options = [...origins].sort((a, b) => a - b);
    for (const m of options)
      $('at').add(new Option(at(run.start, m) + (m === st.minute ? t(' · 지금', ' · now') : ''), String(m)));
    const nearest = run.events
      .filter((e) => e.kind === 'walk' && !e.grade)
      .sort((x, y) => Math.abs(x.at - st.minute) - Math.abs(y.at - st.minute))[0];
    const anchor =
      request.text && st.minute < 1440
        ? st.minute
        : nearest
          ? Math.floor((nearest.at + nearest.duration - 1) / K.maximum) * K.maximum
          : st.minute < 1440
            ? st.minute
            : 0;
    // If the nearest walk spans a segment boundary, begin at that walk.
    const origin = nearest && !request.text && nearest.at < anchor ? nearest.at : anchor;
    tab(false);
    cameraMode('aligned');
    openScope(origin, request.text);
    if (request.text && st.minute === 1440) problem('branch');
    if (!valid) movePanel(true);
    return {
      result: () => (valid && !pair.unchanged ? W.apply(pair, tick, source) : null),
      csv: () => (valid ? W.file(pair, forecast) : null),
      info: () => ({
        valid,
        armed,
        looping,
        studying,
        method,
        target,
        key,
        tick,
        at: ctx.at,
        change: valid ? forecast.differences[key][tick] : null,
        matched: valid ? forecast.paths.map((p) => p.arm) : null,
        scene: view.info(),
      }),
      dispose() {
        dispose = true;
        scroller.removeEventListener('scroll', mobile);
        nav.remove();
        cancelAnimationFrame(raf);
        view.dispose();
      },
    };
  }
  S.BreaksLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
