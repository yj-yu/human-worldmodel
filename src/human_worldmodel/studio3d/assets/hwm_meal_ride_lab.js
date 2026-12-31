/* The dialog owns a temporary scenario. Export needs a current valid
 * comparison, and only an explicit timeline action changes Studio. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    M = S.MealRideModel,
    F = S.MealRideData,
    V = S.MealRideView,
    P = S.MealRidePlot,
    R = S.MealRideScene,
    W = S.WorldView;
  const picked = (el, b) => el.setAttribute('aria-pressed', String(b));
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const pad = (n) => String(n).padStart(2, '0');
  const num = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : '—');
  const midpoint = (row) => 60 * row.offset + 30 * row.duration;
  const assign = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
  };
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.labels(t);
    const owner = new AbortController(),
      { signal } = owner;
    const q = (k) => root.querySelector('#mr-' + k);
    const set = (k, x) => assign(q(k), x);
    const on = (el, type, cb) => el.addEventListener(type, cb, { signal });
    const click = (k, cb) => on(q(k), 'click', cb);
    const change = (k, cb) => on(q(k), 'change', cb);
    const world = st.result.current;
    const shell = q('shell'),
      plot = q('chart'),
      time = q('time'),
      prompt = q('prompt');
    const choose = (k, items, pick) => {
      const el = q(k);
      el.replaceChildren(...items.map(([key, value]) => new Option(value, String(key))));
      el.value = String(pick);
    };
    const scene = R.create(root, l, software, signal, queue, layer);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let source,
      setup,
      rows = [],
      selected = 0,
      fromDay = false;
    let pair = null,
      motions,
      chart = null,
      metric = 'glucose',
      mode = 'pair',
      pane = 'plan';
    let frame = 0,
      settle = 0,
      playing = false,
      clock = null,
      last = null,
      fast = false,
      seconds = 0,
      stamp = -1;
    let valid = false,
      edited = false,
      automatic = false;
    const minute = () => Math.floor(seconds / 60);
    const micro = () => ({
      posture: Number(q('posture').value),
      length: Number(q('length').value),
      structure: Number(q('structure').value),
      lipids: q('lipids').checked,
    });
    const current = () => rows[selected];
    function playButton() {
      const el = q('play');
      el.title = el.ariaLabel = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      el.innerHTML = W.icon(playing ? 'pause' : 'play', 18);
      picked(el, playing);
    }
    function pause() {
      if (playing) {
        playing = false;
        playButton();
      }
      clock = last = null;
    }
    function queue(quick = false) {
      if (signal.aborted || document.hidden || !valid) return;
      fast = quick;
      if (!frame) frame = requestAnimationFrame(draw);
      clearTimeout(settle);
      if (quick && !playing) settle = setTimeout(() => queue(), 143);
    }
    function toggle() {
      if (!valid) return;
      if (playing) pause();
      else {
        if (seconds >= 7200) seconds = 0;
        playing = true;
        clock = last = null;
        playButton();
      }
      queue();
    }
    function seek(s, quick = false) {
      if (!valid || !Number.isFinite(s)) return;
      pause();
      seconds = clamp(s, 0, 7200);
      update();
      queue(quick);
    }
    function draw(ms) {
      frame = 0;
      if (signal.aborted || document.hidden || !valid) return;
      if (playing) {
        if (clock !== null)
          seconds = Math.min(7200, seconds + ((ms - clock) * Number(q('speed').value)) / 1000);
        clock = ms;
        if (seconds >= 7200) pause();
        const capped = /software|Canvas|cpu/.test(q('surface').dataset.backend || '');
        if (playing && last !== null && ms - last < (capped ? 83 : 30)) {
          queue();
          return;
        }
      }
      last = ms;
      update();
      const frames = motions.map((m) => m.frame(60 * pair.start + seconds));
      const f = frames[1],
        p = f.pedal;
      const desc = p
        ? p.watts + ' W · ' + (p.assumed ? t('화면 ', 'visual ') : '') + p.rpm + ' rpm'
        : f.item
          ? R.posture(f, t) + ' · ' + Math.round(f.item.cadence) + t(' 보/분', ' steps/min')
          : R.posture(f, t);
      set('activity', 'B · ' + desc);
      const crank =
        pair.work[minute()] + (p && seconds < 7200 ? ((seconds - 60 * minute()) * p.watts) / 1000 : 0);
      set(
        'work',
        pair.work[120] > 0 ? num(crank, 1) + ' kJ' : Math.round(f.state.steps) + t(' 보', ' steps'),
      );
      scene.paint(
        { pair, frames, minute: minute(), seconds, skin: q('skin').value, micro: micro() },
        fast || playing,
      );
      if (playing) queue();
    }
    function details() {
      const z = micro();
      let caption = '',
        note = '';
      if (mode === 'unit') {
        const g = S.MealRideMesh.geometry(z.posture, z.length);
        caption =
          g.length.toFixed(2) +
          ' ± ' +
          g.sd.toFixed(2) +
          ' µm · ' +
          t('겹침 ', 'overlap ') +
          g.overlap.toFixed(3) +
          ' µm';
        note = t(
          '6명의 안정 시 허벅지 근절 길이입니다. 필라멘트 길이는 다른 근육 자료를 참고했습니다. 가로 폭을 키운 도식에서 한쪽 겹침을 계산합니다.',
          'Resting thigh means ± SD in 6 people. One-sided overlap uses illustrative filament lengths from other muscles. The transverse dimension is enlarged.',
        );
      } else if (mode === 'glut') {
        const model = S.Glut4Data.models[z.structure];
        caption = model.name + ' · ' + model.resolution.toFixed(2) + ' Å · ' + t('안쪽 열림', 'Inward-open');
        note = t(
          '억제제가 결합한 사람 GLUT4의 알파 탄소 경로입니다. 두 구조는 서로 다른 실험 조건입니다. 포도당 수송 운동은 측정하지 않았습니다.',
          'Cα traces of human GLUT4 with an inhibitor bound. Two static preparations. Neither captures a glucose transport cycle.',
        );
      } else if (mode === 'fiber') {
        caption = t('근섬유 · 모세혈관', 'Muscle fibre · capillary');
        note = t(
          '적혈구 움직임을 B의 맥박에 맞춘 도식입니다. 국소 혈류 속도나 포도당 흡수량은 알 수 없습니다.',
          'Illustration timed to B’s pulse. Local flow speed and glucose uptake are unknown.',
        );
      } else if (mode === 'digest' && pair) {
        const mass = pair.balance().meal[1];
        caption =
          t('B · 흡수 누계 ', 'B · Absorbed ') +
          num(mass.absorbed[pair.start + minute()], 2) +
          ' / ' +
          num(mass.available, 1) +
          ' g';
        note = t(
          '선택한 끼니의 소화 가능한 탄수화물입니다. 몸속 변화에서 두 조건의 양을 비교하세요.',
          'Digestible carbohydrate from the selected meal. Compare both arms in Inside B − A.',
        );
      } else if (mode === 'tract') {
        caption = t('B · 배뇨 후 잔량 반영', 'B · Includes withdrawals');
        note = t(
          '모의 배뇨 직후 방광 잔량을 표시합니다. 분 단위로 변하며, 검체와 방광 잔량은 구분됩니다.',
          'Bladder volume updates each minute, after any withdrawal. A sample is the portion withdrawn.',
        );
      } else if (mode === 'leg') caption = t('B · 오른쪽 허벅지', 'B · Thigh');
      q('caption').hidden = !caption;
      set('caption', caption);
      q('detail').hidden = !note;
      set('note', note);
    }
    function layer(k) {
      if (!R.modes.includes(k)) return;
      mode = k;
      for (const node of root.querySelectorAll('.mr-layers [data-mode]'))
        picked(node, node.dataset.mode === mode);
      q('controls-unit').hidden = k !== 'unit';
      q('controls-glut').hidden = k !== 'glut';
      q('lens').hidden = !['pair', 'body', 'leg'].includes(k);
      if (k === 'leg' && !['muscle', 'skeleton'].includes(q('skin').value)) q('skin').value = 'muscle';
      for (const el of q('skin').options)
        el.disabled = k === 'leg' && !['muscle', 'skeleton'].includes(el.value);
      details();
      if (k === 'unit' || k === 'glut') pause();
      scene.reset(k);
    }
    function tab(k) {
      pane = k;
      for (const node of root.querySelectorAll('.mr-tabs [data-tab]')) {
        picked(node, node.dataset.tab === k);
        q(node.dataset.tab).hidden = node.dataset.tab !== k;
      }
      if (k === 'effect' && valid) effect(minute());
    }
    function visits() {
      const bar = q('visits');
      bar.replaceChildren();
      const samples = pair.arms[0].samples.filter((v) => v.at >= pair.start && v.at <= pair.start + 120);
      bar.hidden = !samples.length;
      if (!samples.length) return;
      const label = document.createElement('span');
      label.textContent = t('모의 검체', 'Virtual sample');
      bar.append(label);
      for (const v of samples) {
        const el = document.createElement('button'),
          m = v.at - pair.start;
        el.type = 'button';
        el.dataset.visit = m;
        el.innerHTML = W.icon('void', 14) + '+' + m + t('분', ' min');
        bar.append(el);
      }
    }
    function sample(i) {
      const samples = pair.sample(i);
      for (const el of q('visits').querySelectorAll('button')) picked(el, Number(el.dataset.visit) === i);
      const box = q('sample');
      box.hidden = !samples[0];
      if (box.hidden) {
        box.replaceChildren();
        return;
      }
      const row = (v, j) => [
        j ? 'B' : 'A',
        num(v.ml, 1),
        num(v.mg, 3),
        num(v.mgDl, 3),
        num(v.weightVolumePct, 6),
      ];
      box.innerHTML =
        V.table([t('조건', 'Arm'), 'mL', 'mg', 'mg/dL', '% w/v'], samples.map(row)) +
        `<p>${t('모의 소변 100 mL에 든 포도당 g 수가 % w/v입니다. 먹은 당의 배출 비율이나 개인 검사값을 뜻하지 않습니다.', '% w/v gives grams of glucose per 100 mL of virtual urine. It cannot identify the fraction of a meal excreted or predict a personal test.')}</p>`;
    }
    function effect(i) {
      const split = pair.balance();
      set('total', V.signed(split.total[i]) + ' mg/dL');
      const largest = Math.max(0.01, ...Object.values(split.parts).map((s) => Math.abs(s[i])));
      for (const [k, v] of Object.entries(split.parts)) {
        set('term-' + k, V.signed(v[i]));
        const bar = q('bar-' + k);
        const size = (Math.abs(v[i]) * 50) / largest;
        bar.style.left = (v[i] < 0 ? 50 - size : 50) + '%';
        bar.style.width = size + '%';
        bar.style.background = v[i] < 0 ? 'var(--a)' : 'var(--b)';
      }
      const headings = [t('위 (g)', 'Stomach (g)'), t('소장 (g)', 'Gut (g)'), t('흡수 (g)', 'Absorbed (g)')];
      q('mass').innerHTML = V.table(
        ['', ...headings],
        split.meal.map((v, j) => [
          j ? 'B' : 'A',
          ...['stomach', 'intestine', 'absorbed'].map((k) => v[k][pair.start + i].toFixed(2)),
        ]),
      );
      const b = pair.learned;
      const note = b
        ? t(
            '자전거 부하와 A의 혈당으로 집단 차이를 추정합니다. 회전수는 이 추정에 쓰지 않습니다. 학습한 한 가지 식사와 운동을 벗어나면 외삽입니다.',
            'Group difference estimated from power, mass and A’s glucose. Cadence is omitted. Other meals and schedules extrapolate beyond one training protocol.',
          )
        : t(
            '걷기·달리기, 다른 활동이나 수면이 섞여 있어 자전거 학습값을 표시하지 않습니다.',
            'Cycling readouts are unavailable for walking, running, mixed activity or sleep.',
          );
      set(
        'scope',
        note + (b?.clipped ? t(' 학습식의 입력 한도에 걸렸습니다.', ' Inputs were clipped.') : ''),
      );
      q('learned').hidden = !b;
      if (!b) {
        q('learned').replaceChildren();
        return;
      }
      q('learned').innerHTML = V.table(
        [t('관측값 추정', 'Readout'), 'B−A · mg/dL'],
        ['capillary', 'sensor', 'filtered_capillary'].map((k) => [c.models[k], V.signed(b[k][i])]),
      );
    }
    function study(reset = false) {
      const k = q('study-name').value;
      const trial = F.trials.sensor.schedules[k] || F.trials.capillary.schedules[k];
      const names = Object.keys(trial.methods);
      const previous = q('method').value;
      if (reset)
        choose(
          'method',
          names.map((name) => [name, c.models[name]]),
          names.includes(previous) ? previous : trial.blocks ? 'sensor' : 'capillary',
        );
      const output = V.comparison(c, t, k, q('method').value);
      set('protocol', output.clock);
      q('trial').innerHTML = output.trial;
      q('errors').innerHTML = output.errors;
      set('finding', output.note);
    }
    function update() {
      if (!valid || !chart) return;
      const i = minute();
      time.value = Math.floor(seconds);
      const clock = '+' + pad(i) + ':' + pad(Math.floor(seconds % 60));
      set('clock', clock);
      time.setAttribute('aria-valuetext', clock);
      if (i === stamp) return;
      stamp = i;
      const read = chart.update(i);
      for (const [j, k] of ['before', 'after', 'delta'].entries()) set('val' + j, read[k]);
      set('stamp', l.at(pair.arms[0].start, pair.start + i) + ' · +' + i + t('분', ' min'));
      sample(i);
      if (pane === 'effect') effect(i);
      if (mode === 'digest') details();
    }
    function redraw() {
      if (!valid) return;
      set('unit', W.unit(metric));
      chart = P.plot(plot, pair, metric);
      stamp = -1;
      update();
    }
    function schedule() {
      const r = current();
      const offset = pair.start + r.offset;
      const start = pair.arms[1].start;
      set('schedule', l.at(start, offset) + ' – ' + l.at(start, offset + r.duration));
      q('strip').innerHTML = rows
        .map(
          (row) => `<i style="left:${(100 * row.offset) / 120}%;width:${(100 * row.duration) / 120}%"></i>`,
        )
        .join('');
      scheduleNames();
      q('add').disabled = !M.free(setup, rows);
      const empty = r.kind === 'ergometer' && r.rpm === undefined;
      const guess = r.guessed || [];
      const hints = [];
      if (automatic)
        hints.push(
          t(
            '운동이 없어 B에 20분 자전거를 예시로 넣었습니다.',
            'No bout entered. B starts with an example 20-minute ride.',
          ),
        );
      if (empty)
        hints.push(
          t('회전수 미입력. 동작에만 75 rpm을 씁니다.', 'Cadence left blank. Animation assumes 75 rpm.'),
        );
      if (guess.length)
        hints.push(t('입력에서 빠진 운동 값은 기본값입니다.', 'Omitted exercise values use defaults.'));
      q('assumptions').hidden = !hints.length;
      set('assumptions', hints.join(' '));
      const risk = [];
      if (setup.meal.amount > 160)
        risk.push(
          t(
            '큰 끼니입니다. 학습 식사의 탄수화물은 62 g이었습니다.',
            'Large meal. The training meal had 62 g carbohydrate.',
          ),
        );
      if (pair.learned?.clipped) risk.push(t('집단 모형 입력 한도 초과', 'Group model inputs clipped'));
      if (pair.arms[1].flags.some((k) => ['sustained', 'capacity', 'volume', 'load'].includes(k)))
        risk.push(t('높은 운동 부하 추정에 주의', 'High exercise load, uncertain estimate'));
      set('risk', risk.join(' · '));
      q('risk').hidden = !risk.length;
    }
    function intake() {
      const { meal, start, before } = setup;
      const food =
        t('탄수화물 ', 'Carbs ') +
        Number(meal.amount.toFixed(2)) +
        ' g' +
        (meal.sugars != null ? ' · ' + t('당류 ', 'sugars ') + Number(meal.sugars.toFixed(2)) + ' g' : '');
      set(
        'food',
        l.at(before.start, start) +
          ' · ' +
          (meal.items ? S.Foods.describe(meal.items, t) + ' · ' : '') +
          food,
      );
      const when = meal.duration
        ? t(meal.duration + '분간 섭취', meal.duration + ' min intake')
        : t('일시 섭취', 'Instant meal');
      const same = setup.context.map((e) => l.eventName(e.kind));
      const extra = same.length ? t(' · 공통 ', ' · Shared ') + same.join(', ') : '';
      const guess = setup.history[before.events.indexOf(M.meals(before)[setup.index])];
      set(
        'common',
        (fromDay ? t('내 하루', 'My day') : t('문장', 'Text')) +
          ' · ' +
          when +
          ' · ' +
          before.person.mass +
          ' kg' +
          (guess?.length ? t(' · 식사 가정 포함', ' · meal defaults') : '') +
          extra,
      );
    }
    function message(e) {
      const reason = e.message;
      if (reason === 'sample')
        return t(
          '배뇨 시각은 0~120분, 배출 비율은 1~100%입니다. 같은 시각에 두 번 배뇨할 수 없습니다.',
          'Use 0–120 min and 1–100%. Voids must be at distinct times within this day.',
        );
      if (reason === 'water')
        return t('추가 물은 0 또는 10~1,500 mL입니다.', 'Set extra water to 0 or 10–1,500 mL.');
      if (reason === 'gi') return t('혈당지수는 35~100입니다.', 'Set GI between 35 and 100.');
      if (['portion', 'mealAmount', 'foodUnit', 'composition', 'sugars', 'fiber'].includes(reason))
        return t(
          '식품 무게나 영양소가 허용 범위를 벗어납니다. 양을 조정해 주세요.',
          'Portion or nutrients exceed supported ranges. Adjust the amount.',
        );
      if (reason === 'sentence')
        return t(
          '식사와 활동을 다시 입력해 주세요. 예시를 눌러 문장을 확인할 수 있습니다.',
          'Enter a meal and activities. Tap Example to see a complete sentence.',
        );
      if (reason === 'pending')
        return t('수정한 문장을 계산해 주세요.', 'Run the edited sentence to update both bodies.');
      if (reason === 'meal')
        return t(
          '비교할 식사가 없습니다. 식사를 포함한 하루를 입력하세요.',
          'No meal to compare. Describe a day that includes a meal.',
        );
      if (reason === 'crossing')
        return t(
          '운동이 식사 끝이나 2시간 경계를 걸칩니다. 시간을 조정해 주세요.',
          'A bout crosses meal completion or the two-hour limit. Adjust the schedule.',
        );
      if (reason === 'window')
        return t(
          '식사 뒤 120분 안에 운동이 끝나야 합니다. 하루 끝까지 2시간이 필요합니다.',
          'Complete each bout within 120 min after the meal. The day must have two hours left.',
        );
      if (reason === 'count' || reason === 'noSpace')
        return t(
          '운동을 넣을 자리가 없습니다. 일정을 줄여주세요.',
          'No room for this bout. Shorten the schedule.',
        );
      if (reason === 'overlap' || reason === 'sleepOverlap')
        return t(
          '운동·활동 또는 수면 시간이 겹칩니다. 시작과 길이를 조정하세요.',
          'Bouts overlap another activity or sleep. Adjust start or duration.',
        );
      if (reason === 'slowGrade')
        return t('경사 걷기는 시속 2 km 이상을 입력하세요.', 'Uphill walking needs at least 2 km/h.');
      if (reason === 'balance')
        return t(
          '두 조건의 혈당 차이 계산이 맞지 않아 비교를 중단했습니다.',
          'The glucose balance did not close. Comparison stopped.',
        );
      return t('숫자와 시간 범위를 확인하세요.', 'Check the numeric values and time limits.');
    }
    function status(e = null) {
      valid = !e;
      shell.dataset.invalid = String(!valid);
      shell.dataset.empty = String(!pair);
      set('config-error', e ? message(e) : '');
      q('config-error').hidden = valid;
      q('error').hidden = valid;
      set('error', e ? message(e) : '');
      q('response').disabled = !valid || !rows.some((r) =>
        r.kind === 'ergometer' && r.duration >= 2 && S.ExerciseStepRun.watts(r.amount) && S.ExerciseStepRun.rpm(r.rpm ?? 75));
      q('trend').disabled = q('apply').disabled = q('csv').disabled = q('play').disabled = !valid;
      q('tab-effect').disabled = !valid;
      q('stage-lock').hidden = valid;
      for (const el of root.querySelectorAll('.mr-stage > :not(#mr-stage-lock), .mr-summary'))
        el.inert = !valid;
      if (e) {
        pause();
        set('stage-lock', message(e));
        if (pane !== 'plan') tab('plan');
      }
    }
    const fields = ['offset', 'duration', 'amount', 'rpm', 'grade'];
    function controls() {
      const r = current(),
        bike = r.kind === 'ergometer';
      q('kind').value = r.kind;
      q('field-rpm').hidden = !bike;
      q('field-grade').hidden = bike;
      q('field-amount').querySelector('label').textContent = bike
        ? t('출력 (W)', 'Power (W)')
        : t('속도 (km/h)', 'Speed (km/h)');
      const specs = {
        offset: { min: 0, max: 119, step: 1 },
        duration: { min: 1, max: 120, step: 1 },
        amount: D.events[r.kind],
        rpm: D.rpm,
        grade: D.grade,
      };
      for (const k of fields) {
        const { min, max, step } = specs[k];
        const el = q(k),
          slider = q(k + '-s');
        const label = q('field-' + k).querySelector('label').textContent;
        el.title = slider.title = label + ' · ' + min + '–' + max;
        slider.setAttribute('aria-label', label);
        el.min = slider.min = min;
        el.max = slider.max = max;
        el.step = ['offset', 'duration'].includes(k) ? 1 : 'any';
        slider.step = step;
        el.required = k !== 'rpm';
        el.value = r[k] ?? '';
        el.placeholder = k === 'rpm' ? '75*' : '';
        slider.value = r[k] ?? 75;
        el.removeAttribute('aria-invalid');
      }
      scheduleNames();
    }
    function scheduleNames() {
      choose(
        'bout',
        rows.map((row, i) => [
          i,
          Number.isInteger(row.offset) && Number.isInteger(row.duration)
            ? i + 1 + ' · +' + row.offset + '–' + (row.offset + row.duration)
            : String(i + 1),
        ]),
        selected,
      );
      q('delete').disabled = rows.length <= 1;
    }
    const shared = S.MealRideCommon.create(root, t, signal, (quick) => rebuild(seconds, quick));
    function rebuild(target = seconds, quick = false) {
      if (!setup || edited) return;
      pause();
      let next;
      try {
        setup = shared.read();
        next = M.compare(setup, rows);
        next.balance();
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        set('schedule', '—');
        status(e);
        return;
      }
      const previous = pair?.arms[0];
      pair = next;
      motions = [
        previous === pair.arms[0] ? motions[0] : S.LiveMotion.body(pair.arms[0], true),
        S.LiveMotion.body(pair.arms[1], true),
      ];
      seconds = clamp(target, 0, 7200);
      status();
      intake();
      schedule();
      visits();
      redraw();
      details();
      queue(quick);
    }
    function populate(idx) {
      edited = false;
      q('design').hidden = true;
      setup = null;
      try {
        setup = M.prepare(source.run, idx, source.assumptions);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        status(e);
        return;
      }
      shared.load(setup);
      automatic = setup.fallback;
      rows = setup.rows.map((r) => ({ ...r }));
      selected = 0;
      q('design').hidden = false;
      controls();
      rebuild(midpoint(current()));
    }
    function load(useDay) {
      fromDay = useDay;
      pause();
      tab('plan');
      q('meal-row').hidden = true;
      q('design').hidden = true;
      setup = null;
      source = null;
      if (useDay) prompt.value = '';
      try {
        source = useDay ? { run: world, assumptions: st.assumed } : M.input(prompt.value, world);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        status(e);
        return;
      }
      const meals = M.meals(source.run);
      let choice = 0;
      if (useDay)
        meals.forEach((e, i) => {
          if (e.at <= st.minute && e.at + (e.duration || 0) + 120 <= 1440) choice = i;
        });
      choose(
        'meal',
        meals.map((e, i) => [i, l.at(source.run.start, e.at) + ' · ' + e.amount + ' g']),
        choice,
      );
      q('meal-row').hidden = meals.length < 2;
      populate(choice);
    }
    function readFields(k, slider) {
      if (!setup || edited) return;
      const r = current();
      if (slider) q(k).value = q(k + '-s').value;
      r[k] = k === 'rpm' && q(k).value === '' && !q(k).validity.badInput ? undefined : q(k).valueAsNumber;
      if (!slider && Number.isFinite(r[k])) q(k + '-s').value = r[k];
      if (k === 'grade' && r.grade) delete r.levelCost;
      if (r.guessed) r.guessed = r.guessed.filter((g) => g !== k);
      automatic = false;
      let bad = '';
      for (const key of fields) {
        if (q('field-' + key).hidden) continue;
        const el = q(key);
        el.setAttribute('aria-invalid', String(!el.validity.valid));
        if (!el.validity.valid && !bad) bad = key;
      }
      if (bad) {
        status(new RangeError(bad));
        set('error', q(bad).title + ' · ' + message(new RangeError(bad)));
        return;
      }
      const target = k === 'offset' || k === 'duration' ? midpoint(r) : seconds;
      rebuild(target, slider);
    }
    function replace(next, idx) {
      if (edited || !setup) return;
      rows = next;
      selected = idx;
      automatic = false;
      controls();
      rebuild(midpoint(current()));
    }
    function preset(k) {
      const offsets = { immediate: [0], delayed: [20], breaks: [30, 60, 90] }[k];
      const r = current();
      const load = r?.kind === 'ergometer' && r.amount >= 50 && r.amount <= 200 ? r.amount : 100;
      const rpm = r?.kind === 'ergometer' && r.rpm >= 50 && r.rpm <= 110 ? r.rpm : 75;
      replace(
        offsets.map((offset) => ({
          ...M.make('ergometer', offset),
          amount: load,
          rpm,
          duration: 15 / offsets.length,
        })),
        0,
      );
    }
    for (const node of root.querySelectorAll('.mr-layers [data-mode]'))
      on(node, 'click', () => layer(node.dataset.mode));
    for (const node of root.querySelectorAll('.mr-tabs [data-tab]'))
      on(node, 'click', () => {
        tab(node.dataset.tab);
        const panel = q(node.dataset.tab);
        const rect = root.querySelector('.mr-tabs').getBoundingClientRect();
        if (panel.getBoundingClientRect().top < rect.bottom - 2) panel.scrollIntoView({ block: 'start' });
      });
    for (const k of ['skin', 'lipids', 'structure', 'posture', 'length'])
      change(k, () => {
        details();
        queue();
      });
    click('play', toggle);
    change('speed', () => {
      clock = null;
    });
    on(time, 'input', () => seek(Number(time.value), true));
    change('time', () => seek(Number(time.value)));
    click('prev', () => seek(60 * (minute() - 1)));
    click('next', () => seek(60 * (minute() + 1)));
    click('start', () => seek(0));
    click('end', () => seek(7200));
    click('active', () => seek(midpoint(current())));
    click('stop', () => seek(60 * (current().offset + current().duration)));
    on(q('visits'), 'click', (e) => {
      const node = e.target.closest('[data-visit]');
      if (!node || !valid) return;
      seek(Number(node.dataset.visit) * 60);
      layer('tract');
    });
    let pointer = null;
    function aim(e) {
      const box = plot.getBoundingClientRect();
      if (!chart || !valid || box.width <= 0) return;
      seek(chart.minute((e.clientX - box.left) / box.width) * 60, true);
    }
    on(plot, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = e.pointerId;
      plot.setPointerCapture(pointer);
      aim(e);
    });
    on(plot, 'pointermove', (e) => {
      if (pointer === e.pointerId) aim(e);
    });
    on(plot, 'lostpointercapture', () => {
      pointer = null;
      queue();
    });
    on(plot, 'keydown', (e) => {
      if (e.target !== plot || !valid) return;
      const i = minute(),
        v = {
          Home: 0,
          End: 120,
          ArrowLeft: i - 1,
          ArrowRight: i + 1,
          ArrowDown: i - 1,
          ArrowUp: i + 1,
          PageUp: i + 10,
          PageDown: i - 10,
        }[e.key];
      if (v === undefined) return;
      e.stopPropagation();
      e.preventDefault();
      seek(v * 60);
    });
    change('metric', () => {
      metric = q('metric').value;
      redraw();
    });
    const observer = new ResizeObserver(redraw);
    observer.observe(plot);
    on(document, 'visibilitychange', () => {
      clock = null;
      if (!document.hidden) queue();
    });
    click('day', () => load(true));
    const example = () => {
      prompt.value = V.example(t);
      load(false);
    };
    click('example', example);
    click('parse', () => load(false));
    on(prompt, 'input', () => {
      edited = true;
      q('design').hidden = q('meal-row').hidden = true;
      status(new RangeError('pending'));
    });
    on(prompt, 'keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();
      e.preventDefault();
      load(false);
    });
    change('meal', () => populate(Number(q('meal').value)));
    click('add', () => {
      const r = M.free(setup, rows);
      if (r) replace([...rows, r], rows.length);
    });
    click('delete', () => {
      if (rows.length > 1)
        replace(
          rows.filter((r, i) => i !== selected),
          Math.min(selected, rows.length - 2),
        );
    });
    change('bout', () => {
      selected = Number(q('bout').value);
      controls();
      rebuild(midpoint(current()));
    });
    change('kind', () => {
      const r = current(),
        kind = q('kind').value;
      const next = { ...M.make(kind, r.offset), duration: r.duration };
      if (kind !== 'ergometer' && Number.isFinite(r.grade)) next.grade = r.grade;
      replace(
        rows.map((v, i) => (i === selected ? next : v)),
        selected,
      );
    });
    for (const k of fields) {
      on(q(k), 'input', () => readFields(k, false));
      on(q(k + '-s'), 'input', () => readFields(k, true));
      change(k + '-s', () => queue());
    }
    for (const k of ['immediate', 'delayed', 'breaks']) click(k, () => preset(k));
    change('study-name', () => study(true));
    change('method', () => study());
    click('csv', () => {
      if (!valid) return;
      save(new Blob([M.csv(pair)], { type: 'text/csv;charset=utf-8' }), 'hwm-meal-ride.csv');
    });
    click('weights', () => {
      const data = {
        name: 'Dublin cycling group contrasts',
        unit: 'mg/dL',
        plan: F.plan,
        freeze: F.freeze,
        source: F.source,
        evidence: 'yj-yu/human-worldmodel · tools/evidence/MEAL_RIDE.md',
        target: 'Cycling minus seated group mean. Exploratory. No personal, treatment or urine prediction.',
        clock: '1 min intervals. z[0]=0. z[t+1] = z[t] + (1-exp(-1/tau))*(x[t]-z[t]).',
        drive: 'clamp(extra_oxygen_mL_kg_min/cost,0,1.5)*clamp(seated_glucose_mg_dL/120,0.5,1.5)',
        filters_min: [[4], [8, 8], [8, 8, 8, 8], [8, 8, 8, 8, 8, 8], [8, 8, 8, 8, 8, 8, 8, 8]],
        cost: F.cost,
        weights: F.weights,
      };
      save(
        new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-ride.json',
      );
    });
    q('metric').value = metric;
    q('speed').value = '1';
    q('length').value = '1';
    study(true);
    playButton();
    if (options.text) {
      prompt.value = options.text;
      load(false);
    } else if (options.day) load(true);
    else example();
    layer(options.layer || mode);
    if (valid && !reduced && !R.fine(mode)) toggle();
    return {
      trial: () => (valid ? pair.trial(minute(), metric) : null),
      trend: () => valid ? { run: pair.arms[1], minute: pair.start + minute() } : null,
      dispose() {
        owner.abort();
        observer.disconnect();
        clearTimeout(settle);
        cancelAnimationFrame(frame);
        prompt.value = '';
        motions = pair = setup = source = chart = null;
        rows = [];
      },
    };
  }
  S.MealRideLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
