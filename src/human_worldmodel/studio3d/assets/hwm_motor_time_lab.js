(function (S) {
  'use strict';
  const T = S.MotorTime,
    { D, N, dt } = T,
    M = S.MotorMaps,
    R = S.MotorTimeRender,
    I = S.MotorInput;
  function create(root, { t }, { save, onFrame, onAtlas, onSequence, start = {} }) {
    const guard = new AbortController(),
      { signal } = guard;
    const by = (k) => root.querySelector('#mtx-' + k),
      b = (k) => root.querySelector('[data-mtx="' + k + '"]');
    const set = (key, value) => {
      const e = by(key);
      if (e.textContent !== value) e.textContent = value;
    };
    const press = (k, v) => b(k).setAttribute('aria-pressed', String(v));
    const on = (el, key, fn) => el.addEventListener(key, fn, { signal });
    const input = (k, fn) => on(by(k), 'input', fn);
    const names = S.MotorTimeMarkup.names(t),
      regions = S.MotorMarkup.names(t);
    const format = (v, n = 3) =>
      v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(n).replace(/^-0\.0+$/, '0.' + '0'.repeat(n));
    const s = {
      study: !!start.study,
      edit: false,
      compact: true,
      mode: 'recorded',
      visit: 1,
      sequence: T.cues,
      at: 8,
      method: 'learned',
      alpha: 10,
      beta: T.train(10),
      output: null,
      site: -1,
      background: 'reference',
      point: M.ijk(M.g.tasks[0].peak),
      primary: 3,
    };
    const scene = S.MotorRender.scene(R.project),
      ctx = by('brain').getContext('2d');
    let data,
      coarse,
      full,
      abortMesh,
      raf = 0,
      timer = 0,
      settled,
      quick = false,
      playing = false,
      body,
      bodyBox = '',
      cursor;
    let inputVersion = 0,
      problem = false;
    const past = [];
    let recordedAt = s.at,
      editedAt = 0,
      draft = Array(N).fill(0);
    function human() {
      const panel = by('person'),
        w = panel.clientWidth,
        h = panel.clientHeight;
      const size = [w, h].join('/');
      if (!w || !h || bodyBox === size || !data) return;
      bodyBox = size;
      if (!body) body = S.Body.create(panel, { pixels: 140000, software: true });
      const p = body.draw({ ...S.Body.initialView(), yaw: 0, zoom: 1.03 }, { levels: S.Body.presets.state });
      if (!p) return;
      for (let i = 0; i < 5; i++) {
        // The mouth cue is placed at the lips on the anatomical midline.
        const part = i < 4 ? body.find(['FJ3246', 'FJ3354', 'FJ3247', 'FJ3355'][i]) : null;
        const loc = i === 4 ? [0, 1.542, 0.087] : part?.bounds?.center;
        if (!loc) continue;
        const [x, y] = p.project(loc);
        const node = b('site' + i);
        node.style.left = x + 'px';
        node.style.top = y + 'px';
        node.hidden = false;
      }
    }
    function paint() {
      raf = 0;
      if (signal.aborted || !s.output) return;
      cursor = R.graph(by('plot'), s, t);
      if (!data) return;
      const shape = quick && coarse ? coarse : full || coarse;
      s.fieldKey = [s.visit, s.mode, s.at, inputVersion].join(':');
      scene.paint(ctx, data, s, shape, quick);
      human();
      root.dataset.ready = problem ? 'error' : String(Boolean(shape));
      root.dataset.quality = shape?.step === 1 ? 'full' : shape ? 'preview' : 'points';
      root.dataset.faces = String(shape?.triangles || 0);
      by('busy').hidden = !!shape;
      onFrame();
    }
    function schedule(fast = false) {
      if (signal.aborted) return;
      clearTimeout(settled);
      quick = fast;
      if (fast) settled = setTimeout(() => schedule(), 145);
      if (!raf) raf = requestAnimationFrame(paint);
    }
    function orbit(view) {
      I.camera(s, view || 'oblique');
      if (!view) {
        s.pitch = 1.02;
        s.yaw = 0.17;
        s.zoom = 0.98;
      }
      schedule();
    }
    function inspect() {
      if (!data || s.site < 0) return;
      const loc = data.site[s.site],
        p = M.ijk(loc.id);
      s.point = p;
      const measured = s.mode === 'recorded',
        sample = T.sample(data, s.visit, s.at, s.site);
      const val = R.value(data, s, s.site);
      const suffix = measured ? sample.n + t('명', ' people') : t('영역 추정', 'regional estimate');
      set('value', regions[loc.group] + '   ' + (val === null ? '—' : format(val, measured ? 2 : 3) + '%'));
      set('location', M.mm(p).join('   ') + ' mm · ' + suffix);
      for (let i = 0; i < 4; i++) press('region' + i, i === loc.group);
      root.dataset.point = M.mm(p).join(',');
    }
    function probe(i, u, v) {
      if (!data) return;
      const p = scene.pick(u, v, s);
      if (!p) return;
      const j = data.byId.get(M.index(p));
      if (j === undefined) return;
      s.site = j;
      inspect();
      schedule();
    }
    function showHistory() {
      if (s.history) S.MotorHistory.paint(root, s, names, t, format, R.palette);
    }
    on(by('detail'), 'toggle', showHistory);
    function update() {
      const obs = D.visits[s.visit],
        n = obs.people[s.at],
        cue = s.sequence[s.at];
      const actual = s.edit ? s.rest : obs.median[s.at][6];
      root.dataset.frame = String(s.at);
      root.dataset.visit = String(s.visit);
      root.dataset.page = s.study ? 'study' : s.edit ? 'edit' : 'view';
      root.dataset.source = s.mode;
      root.dataset.method = s.method;
      root.dataset.alpha = String(s.alpha);
      root.dataset.cue = String(cue);
      const model = s.mode !== 'recorded';
      set(
        'kind',
        model
          ? t('모의 BOLD · 4개 영역', 'Model BOLD · four regions')
          : t('관측 BOLD · 지점별 중앙값', 'Observed BOLD · site medians'),
      );
      by('cue').style.setProperty('--ink', R.palette[cue]);
      by('cue').querySelector('span').textContent = names[cue];
      for (let i = 0; i < 5; i++) press('site' + i, [1, 1, 2, 2, 3][i] === cue);
      by('clock').value = T.clock(s.at);
      by('time').value = s.at;
      by('time').setAttribute('aria-valuetext', T.clock(s.at) + ' ' + names[cue]);
      root.dataset.edited = String(s.edit);
      by('actual').previousElementSibling.textContent = s.edit
        ? t('모두 휴식 · 손 − 발', 'All rest · hand − foot')
        : t('관측 · 손 − 발', 'Observed · hand − foot');
      set('actual', format(actual));
      const diff = format(s.output[s.at][6] - s.rest);
      set('expected', format(s.output[s.at][6]));
      set(
        'n',
        s.edit
          ? t('모두 휴식 대비 ' + diff + '%p · 모의', diff + ' pp vs all rest · simulated')
          : n < 5
            ? t('남은 관측이 5명 미만입니다.', 'Fewer than five observations.')
            : t(n + '명 · 보정 후 변화율 차이 (%p)', n + ' people · adjusted difference (pp)'),
      );
      set('key', s.edit ? t('모두 휴식', 'All rest') : t('관측 중앙값 · 중간 50%', 'Median · middle 50%'));
      if (s.edit) {
        press('scope', s.compact);
        set('window', t('그래프 0 – ' + T.frames(s) * dt + '초', 'Plot 0 – ' + T.frames(s) * dt + ' s'));
      }
      showHistory();
      by('edit').hidden = !s.edit;
      by('visits').hidden = by('source').hidden = s.edit;
      by('validation').hidden = !s.study;
      by('settings').hidden = s.study;
      by('method').value = s.method;
      by('train').hidden = s.method !== 'learned';
      set(
        'fitted',
        s.method === 'learned'
          ? t('첫 방문 10명 · λ = ', 'Ten first visits · λ = ') + s.alpha
          : s.method === 'fixed'
            ? t('표준 혈류 반응 · 지연 적용', 'Fixed haemodynamic response')
            : t('현재 지시만 반영', 'Current command only'),
      );
      for (const k of ['view', 'edit', 'study']) press(k, k === root.dataset.page);
      press('v0', s.visit === 0);
      press('v1', s.visit === 1);
      press('recorded', !model);
      press('predicted', model);
      b('undo').disabled = !past.length;
      b('prev').disabled = s.at === 0;
      b('next').disabled = s.at === N - 1;
      inspect();
      schedule();
    }
    function compute() {
      inputVersion++;
      s.rest = T.rest(s.method, s.beta);
      s.history = S.MotorHistory.analyze(s.sequence, s.method, s.beta);
      s.output = T.series(s.sequence, s.method, s.beta);
      update();
    }
    function seek(n) {
      s.at = T.limit(n);
      update();
    }
    function stop() {
      clearTimeout(timer);
      playing = false;
      root.dataset.playing = 'false';
      b('play').innerHTML = S.WorldView.icon('play', 16);
      b('play').setAttribute('aria-label', (b('play').title = t('재생', 'Play')));
    }
    function advance() {
      clearTimeout(timer);
      if (!playing) return;
      timer = setTimeout(
        () => {
          if (signal.aborted || !playing) return;
          seek(s.at + 1);
          if (s.at >= N - 1) stop();
          else advance();
        },
        (dt * 1000) / Number(by('rate').value),
      );
    }
    function play() {
      if (playing) return stop();
      if (s.at === N - 1) seek(0);
      playing = true;
      root.dataset.playing = 'true';
      b('play').innerHTML = S.WorldView.icon('pause', 16);
      b('play').setAttribute('aria-label', (b('play').title = t('일시정지', 'Pause')));
      advance();
    }
    function tab(page) {
      stop();
      s.study = page === 'study';
      if (!s.study) {
        const editing = page === 'edit';
        if (editing !== s.edit) {
          if (s.edit) editedAt = s.at;
          else recordedAt = s.at;
          s.edit = editing;
          s.mode = editing ? 'predicted' : 'recorded';
          s.sequence = editing ? draft : T.cues;
          s.at = editing ? editedAt : recordedAt;
        }
      }
      root.querySelector('.mtx-side').scrollTop = 0;
      compute();
    }
    function replace(sequence, at, remember = true, note = '') {
      if (!s.edit) return;
      stop();
      if (remember) {
        past.push({ sequence: draft, at: s.at });
        if (past.length > 40) past.shift();
      }
      draft = sequence;
      s.sequence = draft;
      s.at = T.limit(at);
      set('status', note);
      compute();
    }
    function interpret() {
      const { error, sequence, end } = T.parse(by('prompt').value);
      if (error) {
        const notes = {
          step: t('각 길이는 2.5초의 양의 배수여야 합니다.', 'Use positive multiples of 2.5 seconds.'),
          span: t('전체 길이는 460초 이내입니다.', 'Keep the sequence within 460 seconds.'),
          syntax: t(
            '손가락, 발, 입술, 휴식 뒤에 초 단위 시간을 넣으세요.',
            'Use fingers, foot, lips or rest followed by seconds.',
          ),
        };
        return set('status', notes[error]);
      }
      replace(
        sequence,
        0,
        true,
        t(end * dt + '초 입력 · 나머지는 휴식', end * dt + ' s entered · rest for remainder'),
      );
    }
    function write(action) {
      const length = Number(by('length').value);
      const next = T.change(draft, s.at, action, length);
      if (!next)
        return set(
          'status',
          t(
            '남은 시간보다 깁니다. 시작 위치나 길이를 조절하세요.',
            'The interval exceeds the remaining time. Change the start or duration.',
          ),
        );
      replace(
        next,
        s.at + length,
        true,
        names[action] + ' · ' + T.clock(s.at) + ' – ' + T.clock(s.at + length),
      );
    }
    function nextCue(cue) {
      const block = T.blocks(s.sequence).filter((row) => row.cue === cue);
      const target = block.find((row) => row.start > s.at) || block[0];
      if (target) {
        stop();
        seek(target.start);
      }
    }
    function handle(event) {
      const key = event.target.closest('[data-mtx]')?.dataset.mtx;
      if (!key) return;
      if (key === 'atlas') return onAtlas();
      if (key === 'sequence') return onSequence();
      if (['view', 'edit', 'study'].includes(key)) return tab(key);
      if (['csv', 'weights', 'audit'].includes(key)) return S.MotorTimeFiles.download(save, s, key);
      if (key === 'play') return play();
      if (key === 'prev' || key === 'next') {
        stop();
        return seek(s.at + (key === 'prev' ? -1 : 1));
      }
      if (key === 'home') return orbit();
      if (key === 'plus' || key === 'minus') {
        I.zoom(s, key === 'plus' ? 1.25 : 0.8);
        return schedule();
      }
      if (key === 'recorded' || key === 'predicted') {
        if (!s.edit) s.mode = key;
        return update();
      }
      if (/^v[01]$/.test(key)) {
        s.visit = Number(key[1]);
        return update();
      }
      if (/^site[0-4]$/.test(key)) return nextCue([1, 1, 2, 2, 3][Number(key[4])]);
      if (/^region[0-3]$/.test(key) && data) {
        s.site = data.byId.get(M.g.tasks[Number(key[6])].peak);
        inspect();
        return schedule();
      }
      if (key === 'fit') {
        s.alpha = Number(by('alpha').value);
        s.beta = T.train(s.alpha);
        b('fit').disabled = true;
        return compute();
      }
      if (!s.edit) return;
      if (key === 'gap') {
        stop();
        return seek(S.MotorHistory.nextGap(s.history, s.at));
      }
      if (key === 'scope') {
        s.compact = !s.compact;
        return update();
      }
      if (key === 'example') {
        by('prompt').value = by('prompt').placeholder;
        by('prompt').focus();
        return;
      }
      if (key === 'run') return interpret();
      if (key === 'copy') return replace(T.cues.slice(), 0);
      if (key === 'blank') return replace(Array(N).fill(0), 0);
      if (key === 'undo') {
        const last = past.pop();
        if (last) replace(last.sequence, last.at, false);
        return;
      }
      if (/^write[0-3]$/.test(key)) write(Number(key.slice(-1)));
    }
    on(root, 'click', handle);
    input('time', () => {
      stop();
      seek(Number(by('time').value));
    });
    input('rate', advance);
    input('method', () => {
      s.method = by('method').value;
      compute();
    });
    input('alpha', () => {
      b('fit').disabled = Number(by('alpha').value) === s.alpha;
    });
    on(by('prompt'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        interpret();
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    const plot = by('plot');
    function scrub(event) {
      if (!cursor) return;
      const r = plot.getBoundingClientRect();
      const i = cursor((event.clientX - r.left) / r.width);
      if (i !== s.at) seek(i);
    }
    on(plot, 'pointerdown', (event) => {
      if (event.button !== 0) return;
      stop();
      plot.setPointerCapture(event.pointerId);
      scrub(event);
    });
    on(plot, 'pointermove', (event) => {
      if (plot.hasPointerCapture(event.pointerId)) scrub(event);
    });
    I.attach(ctx.canvas, 3, s, signal, {
      locate: probe,
      step: () => {},
      schedule,
      reset: () => orbit(),
      swap: () => orbit(),
    });
    const sizes = new ResizeObserver(() => schedule());
    for (const el of [ctx.canvas, by('plot'), by('person')]) sizes.observe(el);
    by('alpha').value = '10';
    b('fit').disabled = true;
    by('length').value = '6';
    by('rate').value = '5';
    stop();
    orbit();
    tab(start.study ? 'study' : start.edit ? 'edit' : 'view');
    if (start.text && s.edit) {
      by('prompt').value = start.text;
      interpret();
    }
    function error() {
      if (signal.aborted) return;
      problem = true;
      root.dataset.ready = 'error';
      by('busy').hidden = false;
      set('busy', t('3D 자료를 열지 못했습니다.', 'Cannot open 3D data.'));
    }
    Promise.all([T.fields(), S.NeuroMRI.load()])
      .then(([loaded, t1]) => {
        if (signal.aborted) return;
        data = loaded;
        s.site = data.byId.get(M.g.tasks[0].peak);
        update();
        abortMesh = M.contour(
          t1,
          (shape) => {
            if (shape.step === 1) full = shape;
            else coarse = shape;
            schedule();
          },
          error,
          true,
        );
      })
      .catch(error);
    return {
      dispose() {
        guard.abort();
        sizes.disconnect();
        stop();
        clearTimeout(settled);
        cancelAnimationFrame(raf);
        abortMesh?.();
        body?.dispose();
      },
    };
  }
  S.MotorTimeLab = Object.freeze({ create, markup: S.MotorTimeMarkup.markup });
})(globalThis.HWMStudio);
