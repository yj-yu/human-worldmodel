/* A causal route through an in-memory recording. Scrubbing replaces the
 * cutoff rather than retaining any estimates or labels from the future. */
(function (S) {
  'use strict';
  const V = S.DailyView,
    P = S.DailyPlot,
    M = S.DailyModel,
    T = S.DailyTrack,
    R = S.DailyRig;
  const { icon } = S.WorldView;
  const flow = ['start', 'stop', 'return'];
  function request(line) {
    const x = line
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[?!.]+$/, '')
      .trim()
      .replace(/\s*(?:열어\s*줘|해\s*줘|보여\s*줘|해주세요|봐\s*줘|열기)$/, '')
      .trim();
    if (
      /^(?:일상\s*(?:동작|활동|자세)(?:\s*(?:분석|인식|모델|예측|센서|실험실|ai))?|daily (?:activity|motion|posture)(?: lab| model| recognition)?|har70\+)$/.test(
        x,
      )
    )
      return {};
    if (
      /^(?:(?:15\s*초\s*(?:뒤|후)(?:에)?\s*(?:일상\s*)?(?:자세|동작|활동)|(?:자세|동작|활동)\s*15\s*초\s*(?:뒤|후))\s*(?:예측|추정)?|(?:predict |forecast )?(?:activity|posture) (?:in |after )?15\s*(?:s|sec|seconds?)(?: forecast)?)$/.test(
        x,
      )
    )
      return { tab: 'forecast' };
    if (
      /^(?:(?:내\s*)?(?:일상\s*)?(?:동작|가속도|자세|활동|동작\s*센서)\s*csv|(?:daily )?(?:motion|activity|accelerometer|posture) csv)$/.test(
        x,
      )
    )
      return { tab: 'file' };
    if (
      /^(?:최근\s*)?30\s*초\s*(?:이력|기록|동작)(?:으로|을\s*보고)?\s*(?:15\s*초\s*(?:뒤|후)\s*)?(?:동작|자세|활동)?\s*예측$|^(?:일상\s*)?동작\s*(?:모델|예측)\s*조합$|^(?:daily )?(?:activity|motion) (?:history|blend)(?: forecast)?$/.test(
        x,
      )
    )
      return { tab: 'forecast', blend: 'context' };
    if (/^(?:동작\s*예측\s*비율\s*조절|manual activity blend)$/.test(x))
      return { tab: 'forecast', blend: 'manual' };
    if (/^(?:동작\s*예측\s*(?:보정|온라인\s*학습)|activity forecast feedback)$/.test(x))
      return { tab: 'forecast', blend: 'online' };
    if (/^(?:일상\s*(?:동작|활동)\s*전환(?:\s*(?:감지|검사))?|daily (?:activity|motion) change)$/.test(x))
      return { tab: 'change', seconds: 45 };
    if (
      /^(?:계단\s*내려가기\s*(?:인식\s*)?(?:오류|실패|오인식)|(?:downstairs|stair descent) (?:errors?|misclassification))$/.test(
        x,
      )
    )
      return { key: 'down' };
    if (
      /^(?:일상\s*(?:동작|자세)\s*(?:정확도|검증)|daily (?:motion|activity) (?:accuracy|validation))$/.test(x)
    )
      return { tab: 'results' };
    if (/^(?:걷다가\s*멈추기\s*(?:센서|예측|분석)|walk to stand (?:analysis|forecast))$/.test(x))
      return { key: 'stop', tab: 'forecast' };
    return null;
  }
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(t);
    const shell = root.querySelector('#ys-shell'),
      side = shell.querySelector('.ys-board');
    const q = (id) => shell.querySelector('#ys-' + id),
      all = (selector) => shell.querySelectorAll(selector);
    const owner = new AbortController(),
      { signal } = owner;
    const on = (el, name, fn) => el.addEventListener(name, fn, { signal });
    const click = (key, fn) => on(q(key), 'click', fn);
    const txt = (k, x) => {
      if (q(k).textContent !== String(x)) q(k).textContent = x;
    };
    const val = (k, x) => {
      if (q(k).value !== String(x)) q(k).value = String(x);
    };
    const set = (k, x) => (q(k).innerHTML = x);
    const choice = (which, key) =>
      all('[data-dy-' + which + ']').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.getAttribute('data-dy-' + which) === key)),
      );
    const bind = (which, fn) =>
      all('[data-dy-' + which + ']').forEach((b) =>
        on(b, 'click', () => fn(b.getAttribute('data-dy-' + which))),
      );
    let track = T.group(Object.hasOwn(c.cases, options.key) ? options.key : 'stop');
    let anchor = track.anchor,
      seconds = options.seconds ?? anchor;
    let tab = Object.hasOwn(c.tabs, options.tab) ? options.tab : 'now';
    let method = 'pair',
      forecast = options.blend ? 'blend' : 'transition',
      layer = R.layers.includes(options.layer) ? options.layer : 'kit',
      split = 0.5;
    let viewer = null,
      reading = null,
      playing = false,
      playId = 0,
      renderId = 0,
      settle = 0,
      quick = false,
      last = 0,
      started = seconds,
      loadId = 0;
    const grouped = () => track.source === 'group';
    function redraw(fast = false) {
      if (signal.aborted) return;
      quick = fast || playing;
      clearTimeout(settle);
      if (fast && !playing) settle = setTimeout(() => redraw(), 160);
      if (!renderId)
        renderId = requestAnimationFrame(() => {
          renderId = 0;
          if (signal.aborted || !reading?.current) return;
          const frame = reading.current,
            kind = R.pick(frame[method]);
          const prev = reading.frames.at(-2);
          const blend = prev && frame.end > started && seconds < track.end;
          viewer.draw(
            {
              kind,
              frame,
              method,
              layer,
              split,
              time: seconds,
              from: blend ? R.pick(prev[method]) : kind,
              age: blend ? seconds - frame.end : 3,
            },
            quick,
          );
        });
    }
    function issue(k) {
      anchor = k;
      val('pick', anchor);
      sync(true);
    }
    function panel(key, d) {
      txt(key + '-time', d.time);
      set(key + '-summary', d.summary);
      q(key + '-summary').hidden = !d.summary;
      set(key + '-matrix', d.matrix);
      txt(key + '-hint', d.hint);
      if (d.axes) set('axes', d.axes);
    }
    function update() {
      const f = reading.current,
        at = f.end;
      const row = grouped(),
        enough = track.end >= anchor + 15;
      for (let i = 0; i < 2; i++) txt('rms-' + i, f.signal[i][0].toFixed(3) + ' g');
      const plot = P.plot(reading, track.end);
      set('activity', plot.svg);
      txt('ceiling', plot.top.toFixed(3) + ' g');
      panel('now', P.current(t, c, reading, method));
      panel(
        'forecast',
        P.forecast(t, c, reading, forecast, row, track.end, blend.show(reading, forecast === 'blend', row)),
      );
      set('detect', P.change(t, c, reading, track));
      txt('anchor', anchor + ' s · ' + t('기준', 'Issue'));
      txt('outcome', t('15초 뒤', '+15 s'));
      q('outcome').disabled = q('see').disabled = !enough;
      q('here').disabled = anchor === at;
      const call = reading.alerts.at(-1)?.end ?? 45;
      const delayed = call + 15 <= track.end ? call + 15 : reading.alerts.findLast((a) => a.later)?.end + 15;
      const valid = Number.isFinite(delayed);
      q('now-call').disabled = track.end < 45;
      q('later-call').disabled = !valid;
      txt('now-call', t('즉시', 'Immediate') + ' · ' + call + ' s');
      txt('later-call', t('지연', 'Later') + ' · ' + (valid ? delayed : call + 15) + ' s');
      q('now-call').dataset.time = call;
      q('later-call').dataset.time = valid ? delayed : 0;
      shell.dataset.read = String(at);
      shell.dataset.source = track.source;
      shell.dataset.anchor = String(anchor);
      shell.dataset.revealed = String(!!reading.outcome);
    }
    function sync(force = false) {
      val('time', seconds);
      txt('seconds', seconds.toFixed(1) + ' s');
      q('prev').disabled = seconds <= 3;
      q('next').disabled = seconds >= track.end;
      if (force || !reading || Math.floor(seconds / 3) !== reading.frames.length) {
        reading = T.snapshot(track, seconds, anchor);
        update();
      }
    }
    function playback() {
      const label = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      q('play').setAttribute('aria-label', label);
      q('play').title = label;
      set('play', icon(playing ? 'pause' : 'play', 17));
      shell.dataset.playing = String(playing);
    }
    function stop(render = true) {
      playing = false;
      cancelAnimationFrame(playId);
      playId = 0;
      playback();
      if (render) redraw();
    }
    function tick(now) {
      if (!playing || signal.aborted) return;
      const dt = Math.min(250, Math.max(0, now - last)) * 0.001;
      last = now;
      seconds = Math.min(track.end, seconds + dt * Number(q('speed').value));
      sync();
      if (seconds === track.end) {
        stop();
        return;
      }
      redraw(true);
      playId = requestAnimationFrame(tick);
    }
    function seek(k, fast = false) {
      if (playing) stop(false);
      seconds = started = Math.max(3, Math.min(track.end, k));
      sync();
      redraw(fast);
    }
    function select(key, study = '') {
      tab = key;
      shell.dataset.page = key;
      choice('tab', key);
      for (const el of all('[data-dy-page]')) el.hidden = el.dataset.dyPage !== key;
      if (tab === 'results') {
        for (const name of ['current', 'next', 'blend', 'change']) q(name + '-report').open = name === study;
      }
      side.scrollTop = 0;
      if (study) q(study + '-report').scrollIntoView({ block: 'nearest' });
      else if (viewer && shell.dataset.read && matchMedia('(max-width:910px),(max-height:610px)').matches) {
        // Scroll the modal only, never the world behind it.
        const scroller = root.querySelector('.w-dialog-body');
        const top = shell.querySelector('.ys-side').getBoundingClientRect().top;
        scroller.scrollTop += top - scroller.getBoundingClientRect().top;
      }
    }
    function trackUI() {
      const group = grouped();
      const row = Array.from({ length: track.end / 3 }, (_, j) => 3 * (j + 1));
      set('pick', V.options(Object.fromEntries(row.map((end) => [end, end + ' s']))));
      val('pick', anchor);
      set('case', V.options(group ? c.cases : { file: t('내 기록', 'My file'), ...c.cases }));
      val('case', group ? track.key : 'file');
      txt(
        'origin',
        group
          ? t('HAR70+ · 집단 평균', 'HAR70+ · Group means')
          : t('내 기록 · 기기 안에서 계산', 'My recording · Local only'),
      );
      txt(
        'counts',
        group
          ? t(
              `${track.people}명 · ${V.num(track.n)}구간`,
              `${track.people} people · ${V.num(track.n)} windows`,
            )
          : track.hz + ' Hz · ' + track.end + ' s',
      );
      txt(
        'cohort',
        group
          ? flow.includes(track.key)
            ? t(
                '뒤의 영상 판정까지 보고 고른 집단입니다. 모델은 입력 시각까지의 센서만 사용합니다.',
                'This group was selected with hindsight. The models use only sensors available at each reading.',
              )
            : t(
                '첫 3초의 영상 판정으로 묶고 15초 뒤까지 기록이 이어진 구간만 골랐습니다.',
                'Grouped by the first three-second video label with follow-up through 15 seconds.',
              )
          : t(
              '실제 동작 판정은 없습니다. 끝에서 제외한 샘플 ',
              'No reference labels. Trailing samples excluded · ',
            ) + track.dropped,
      );
      q('time').max = String(track.end);
      q('time').disabled = q('play').disabled = track.end === 3;
      const intervals = track.end <= 18 ? track.end / 3 - 1 : 4;
      const ticks = [3];
      for (let i = 1; i <= intervals; i++)
        ticks.push(track.end <= 18 ? 3 * (i + 1) : 3 * Math.round((track.end * i) / (3 * intervals)));
      const ordered = [...new Set(ticks)];
      set(
        'ticks',
        ordered
          .map((k) => `<i style="left:${(100 * (k - 3)) / Math.max(3, track.end - 3)}%">${k}</i>`)
          .join(''),
      );
      q('forget').disabled = group;
      q('file').value = '';
      txt('status', '');
      playback();
    }
    function replace(next) {
      loadId++;
      stop(false);
      track = next;
      anchor = seconds = started = track.anchor;
      reading = null;
      trackUI();
      sync(true);
      viewer.reset('body');
    }
    function layerUI() {
      val('layer', layer);
      q('split-bar').hidden = layer !== 'split';
      val('split', Math.round(split * 100));
    }
    function fileError(code) {
      const errors = {
        'daily-size': t('12 MiB 이하의 파일 하나를 선택하세요.', 'Choose a file of at most 12 MiB.'),
        'daily-header': t(
          '첫 행의 열 이름과 순서를 형식 예시와 맞춰 주세요.',
          'Match the header names and order in the template.',
        ),
        'daily-length': t(
          '3초에서 15분 사이의 연속 기록을 선택하세요.',
          'Use a continuous recording between 3 seconds and 15 minutes.',
        ),
        'daily-spacing': t(
          '0초부터 10 또는 20 ms 간격의 연속 기록이 필요합니다.',
          'Start at 0 s and use uninterrupted 10 or 20 ms steps.',
        ),
        'daily-axis': t(
          '각 축에는 ±16 g 이내의 숫자만 허용합니다.',
          'Each axis must be numeric and within ±16 g.',
        ),
        'daily-format': t(
          '행마다 숫자 7개를 쉼표로 구분하세요.',
          'Use seven comma-separated numbers on every row.',
        ),
      };
      return Object.hasOwn(errors, code)
        ? errors[code]
        : t('파일을 읽을 수 없습니다. 형식을 확인하세요.', 'Could not read file. Check its format.');
    }
    function status(value, error = false) {
      txt('status', value);
      q('status').dataset.error = String(error);
    }
    async function read() {
      const file = q('file').files?.[0];
      q('file').value = '';
      if (!file) return;
      const id = ++loadId;
      stop();
      status(t('기기에서 계산 중…', 'Computing locally…'));
      if (file.size > T.limit) return status(fileError('daily-size'), true);
      try {
        const raw = await file.text();
        if (id !== loadId || signal.aborted) return;
        const parsed = T.parse(raw);
        const model = T.build(parsed);
        replace(model);
        status(t('읽기 완료. 남은 끝 샘플 ', 'Loaded. Trailing samples excluded · ') + model.dropped);
        if (tab === 'file') select('now');
      } catch (error) {
        if (id === loadId && !signal.aborted) status(fileError(error.message), true);
      }
    }
    const csv = (s, file) => save(new Blob([s], { type: 'text/csv;charset=utf-8' }), file);
    on(q('file'), 'change', read);
    click('forget', () => {
      replace(T.group('stop'));
      status(t('입력 기록을 지웠습니다.', 'File data cleared.'));
    });
    click('example', () =>
      csv(
        T.csv(
          Array.from({ length: 150 }, () => [-1, 0, 0, -1, 0, 0]),
          50,
        ),
        'hwm-static-format.csv',
      ),
    );
    click('export', () =>
      csv(T.results(track, reading), 'hwm-daily-' + track.source + '-' + reading.current.end + 's.csv'),
    );
    click('fit', () => save(new Blob([M.save()], { type: 'application/json' }), 'hwm-daily-models.json'));
    click('blend-fit', () =>
      save(new Blob([S.DailyContext.save()], { type: 'application/json' }), 'hwm-daily-blends.json'),
    );
    click('play', () => {
      if (playing) return stop();
      if (seconds >= track.end) seek(3);
      playing = true;
      playback();
      last = performance.now();
      playId = requestAnimationFrame(tick);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) stop();
    });
    // The slider remains keyboard accessible. Pointer users can also
    // navigate on the traces and grab the actual comparison boundary.
    function scrub(node, area, move) {
      let touch = null;
      function update(e) {
        if (e.pointerId !== touch) return;
        const b = area.getBoundingClientRect();
        if (b.width > 0) move(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)));
      }
      on(node, 'pointerdown', (e) => {
        if (!e.isPrimary || e.button !== 0 || touch !== null) return;
        e.stopPropagation();
        e.preventDefault();
        node.setPointerCapture((touch = e.pointerId));
        update(e);
      });
      on(node, 'pointermove', update);
      on(node, 'lostpointercapture', (e) => {
        if (e.pointerId === touch) {
          touch = null;
          redraw();
        }
      });
    }
    scrub(q('activity'), q('activity'), (f) => {
      const pos = (f * 600 - 4) / 592;
      seek(3 + 3 * Math.round((pos * (track.end - 3)) / 3), true);
    });
    scrub(q('split-line'), q('stage'), (f) => {
      const pct = Math.max(5, Math.min(95, Math.round(f * 100)));
      split = pct * 0.01;
      val('split', pct);
      redraw(true);
    });
    on(q('time'), 'input', () => seek(Number(q('time').value), true));
    on(q('time'), 'change', () => redraw());
    on(q('case'), 'change', () => {
      if (Object.hasOwn(c.cases, q('case').value)) replace(T.group(q('case').value));
    });
    on(q('layer'), 'change', () => {
      layer = q('layer').value;
      layerUI();
      redraw();
    });
    on(q('split'), 'input', () => {
      split = Number(q('split').value) * 0.01;
      redraw(true);
    });
    on(q('split'), 'change', () => redraw());
    on(q('pick'), 'change', () => issue(Number(q('pick').value)));
    click('here', () => issue(reading.current.end));
    click('prev', () => seek(3 * Math.ceil(seconds / 3) - 3));
    click('next', () => seek(reading.current.end + 3));
    click('anchor', () => seek(anchor));
    click('outcome', () => {
      seek(anchor + 15);
      select('forecast');
    });
    click('see', () => seek(anchor + 15));
    for (const call of ['now-call', 'later-call']) click(call, () => seek(Number(q(call).dataset.time)));
    click('try-down', () => {
      replace(T.group('down'));
      select('now');
    });
    click('load', () => select('file'));
    click('show-forecast', () => select('forecast'));
    click('show-change', () => select('change'));
    click('now-study', () => select('results', 'current'));
    click('forecast-study', () =>
      forecast === 'blend' ? q('blend-study').click() : select('results', 'next'),
    );
    click('change-study', () => select('results', 'change'));
    bind('tab', (key) => select(key));
    bind('now', (key) => {
      method = key;
      started = seconds;
      choice('now', key);
      sync(true);
      redraw();
    });
    function choose(key) {
      forecast = key;
      choice('forecast', key);
      sync(true);
    }
    bind('forecast', choose);
    const blend = S.DailyBlend.setup({
      t,
      c,
      q,
      on,
      click,
      txt,
      val,
      set,
      select,
      choose,
      initial: options.blend,
      refresh: () => sync(true),
    });
    viewer = S.DailyScene.create(root, l, signal, software, redraw, c);
    val('speed', '1.0');
    layerUI();
    trackUI();
    select(tab);
    choice('now', method);
    choice('forecast', forecast);
    sync(true);
    redraw();
    return {
      dispose() {
        loadId++;
        stop(false);
        clearTimeout(settle);
        cancelAnimationFrame(renderId);
        owner.abort();
        viewer = reading = track = null;
        q('file').value = '';
        shell.remove();
      },
    };
  }
  S.DailyLab = Object.freeze({ request, create, markup: V.markup });
})(globalThis.HWMStudio);
