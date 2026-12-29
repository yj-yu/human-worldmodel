/* Static public group statistics. No clock mutation, replayed activation
 * or individual data enters this viewer. */
(function (S) {
  'use strict';
  const M = S.MotorMaps,
    I = S.MotorInput,
    R = S.MotorRender,
    G = M.g;
  const landmarks = ['FJ3246', 'FJ3354', 'FJ3247', 'FJ3355', 'FJ2761'];
  function create(root, l, { save, start = {}, onMRI, onTime, onFrame }) {
    const { t } = l,
      labels = S.MotorMarkup.names(t),
      titles = S.MotorMarkup.titles(t);
    const el = (k) => root.querySelector('#mx-' + k),
      btn = (k) => root.querySelector('[data-mx="' + k + '"]');
    const pressed = (key, state) => btn(key).setAttribute('aria-pressed', String(state));
    const txt = (id, value) => {
      const e = el(id);
      if (e.textContent !== String(value)) e.textContent = value;
    };
    const guard = new AbortController(),
      { signal } = guard;
    const tiles = [...root.querySelectorAll('.mx-tile')];
    const contexts = tiles.map((x) => x.querySelector('canvas').getContext('2d'));
    const maps = R.scene(),
      picks = [];
    const s = {
      task: 0,
      pair: true,
      background: 'reference',
      threshold: 200,
      axis: 2,
      primary: 3,
      study: false,
      point: M.ijk(G.tasks[0].peak),
    };
    const layers = { reference: {}, shell: {}, off: {} };
    let data,
      requested = 0,
      quick = false,
      settled,
      body,
      bodyKey = '',
      checkpoint = '',
      lastInfo = '';
    function displayBody() {
      const node = el('atlas'),
        w = node.clientWidth,
        h = node.clientHeight;
      const key = w + '-' + h;
      if (!w || !h || key === bodyKey || !data) return;
      bodyKey = key;
      if (!body) body = S.Body.create(node, { pixels: 170000, software: true });
      const view = { ...S.Body.initialView(), yaw: 0, zoom: 1.03 };
      const projection = body.draw(view, { levels: S.Body.presets.state });
      if (!projection) return;
      for (let i = 0; i < 5; i++) {
        const p = body.find(landmarks[i]);
        if (!p?.bounds) continue;
        const [x, y] = projection.project(p.bounds.center);
        const tag = btn('b' + i);
        tag.style.left = x + 'px';
        tag.style.top = y + 'px';
        tag.hidden = false;
      }
    }
    function refresh() {
      requested = 0;
      if (signal.aborted || !data) return;
      const { coarse, full } = layers[s.background];
      const shape = quick && coarse ? coarse : full || coarse;
      const key = [
        ...s.point,
        s.background,
        s.primary,
        s.task,
        s.pair,
        s.threshold,
        ...contexts.map((c) => c.canvas.clientWidth + ',' + c.canvas.clientHeight),
      ].join('/');
      if (checkpoint !== key) {
        checkpoint = key;
        for (let i = 0; i < 3; i++) picks[i] = R.section(contexts[i], data, s, i);
      }
      maps.paint(contexts[3], data, s, shape, quick);
      displayBody();
      const quality = shape?.step === 1 ? 'full' : shape ? 'preview' : 'points';
      if (root.dataset.quality !== quality) root.dataset.quality = quality;
      const ready = s.background === 'off' || Boolean(shape);
      btn('png').disabled = s.background !== 'off' && !full;
      root.dataset.ready = String(ready);
      el('loader').hidden = ready;
      root.dataset.faces = String(shape?.triangles || 0);
      onFrame();
    }
    function schedule(fast = false) {
      if (signal.aborted) return;
      clearTimeout(settled);
      quick = fast;
      if (fast) settled = setTimeout(() => schedule(), 136);
      if (!requested) requested = requestAnimationFrame(refresh);
    }
    function study(open) {
      s.study = open;
      pressed('map', !open);
      pressed('study', open);
      el('map').hidden = open;
      el('validation').hidden = !open;
      root.querySelector('.mx-scroll').scrollTop = 0;
    }
    function update() {
      const active = M.active(s);
      const p = M.mm(s.point),
        id = M.index(s.point);
      const mate = M.mate(s.task);
      const stamp = [s.task, s.pair, s.threshold].join('-');
      root.style.setProperty('--mx-color', M.colors[s.task]);
      root.dataset.task = G.tasks[s.task].id;
      root.dataset.point = p.join(',');
      root.dataset.primary = String(s.primary);
      root.dataset.threshold = String(s.threshold);
      for (let j = 0; j < 5; j++) {
        pressed('t' + j, j === s.task);
        pressed('b' + j, j === s.task);
        pressed('r' + j, j === s.task);
        for (const code of ['b', 't']) btn(code + j).classList.toggle('mx-second', s.pair && j === mate);
      }
      for (let j = 0; j < 4; j++) {
        tiles[j].classList.toggle('mx-main', s.primary === j);
        btn('v' + j).title = s.primary === j && j !== 3 ? t('3D로 돌아가기', 'Back to 3D') : titles[j];
      }
      btn('pair').disabled = mate < 0;
      pressed('pair', s.pair && mate >= 0);
      for (const key of ['reference', 'shell']) pressed(key, s.background === key);
      root.dataset.background = s.background;
      txt(
        'legend',
        s.background === 'reference'
          ? t('표준 MRI · 위치 참고', 'T1 · orientation only')
          : s.background === 'shell'
            ? t('12명 공통 범위', 'Shared coverage')
            : t('통계값만', 'Statistics only'),
      );
      el('caution').hidden = s.background !== 'reference';
      const layer = layers[s.background];
      btn('png').disabled = !data || (s.background !== 'off' && !layer.full);
      for (const key of ['save', 'prev', 'next', 'peak']) btn(key).disabled = !data;
      txt('title', labels[s.task]);
      txt('coords', 'RAS+   ' + p.join('   ') + '  mm');
      txt('offset', 'XYZ'[s.axis] + ' ' + p[s.axis] + ' mm');
      txt(
        'orientation',
        s.primary === 3
          ? t('드래그 회전 · 휠 확대', 'Drag to orbit · Scroll to zoom')
          : t('눌러 이동 · 휠로 단면 탐색', 'Click to probe · Scroll through slices'),
      );
      el('axis').value = String(s.axis);
      const bar = el('slice');
      bar.max = String(G.shape[s.axis] - 1);
      bar.value = String(s.point[s.axis]);
      bar.setAttribute('aria-valuetext', p[s.axis] + ' mm');
      btn('prev').disabled = !data || s.point[s.axis] === 0;
      btn('next').disabled = !data || s.point[s.axis] === G.shape[s.axis] - 1;
      el('level').value = String(s.threshold);
      txt('cutoff', (s.threshold / 100).toFixed(2));
      el('level').setAttribute('aria-valuetext', (s.threshold / 100).toFixed(2));
      if (!data) return;
      const { rows, n } = M.position(data, id, s.threshold),
        now = rows[s.task];
      const shown = now.z !== 0;
      txt('z', shown ? (now.z / 100).toFixed(2) : n === 12 ? '< 1.00' : '—');
      txt('votes', shown ? now.positive + ' / 12' : '—');
      txt('support', shown ? now.two + ' / 12' : '—');
      txt(
        'cover',
        n === 12
          ? shown && !now.above
            ? t('선택값이 표시 기준보다 작습니다.', 'Below the display threshold.')
            : shown
              ? ''
              : t('1.00 미만은 상세 수치가 없습니다.', 'No values are stored below 1.00.')
          : t('자료 범위 ', 'Coverage ') + n + ' / 12',
      );
      for (let i = 0; i < 5; i++) {
        const item = btn('r' + i),
          z = rows[i].z;
        item.querySelector('b').textContent = z ? (z / 100).toFixed(2) : n === 12 ? '<1' : '—';
        item.querySelector('i i').style.width = M.clamp(z / 8, 0, 100) + '%';
        item.setAttribute('aria-label', labels[i] + ' ' + item.querySelector('b').textContent);
      }
      if (lastInfo !== stamp) {
        lastInfo = stamp;
        el('count').replaceChildren();
        const fmt = new Intl.NumberFormat('en-US');
        for (const j of active) {
          const task = data.tasks[j];
          let cells = 0;
          for (const k of task.ids) if (task.value[k] >= s.threshold) cells++;
          const line = document.createElement('span');
          line.style.setProperty('--c', M.colors[j]);
          line.textContent = labels[j] + ' · ' + fmt.format(cells) + t('점', ' voxels');
          el('count').append(line);
        }
      }
      schedule();
    }
    function select(i, keep = false) {
      s.task = i;
      if (!keep) s.point = M.ijk(G.tasks[i].peak);
      update();
    }
    function reset() {
      I.camera(s);
      schedule();
    }
    function step(axis, dir) {
      s.axis = axis;
      s.point[axis] += dir;
      s.point = M.snap(s.point);
      update();
    }
    function swap(i) {
      s.primary = i === s.primary ? 3 : i;
      if (s.primary !== 3) s.axis = i;
      update();
    }
    function locate(i, u, v) {
      if (!data) return;
      const p = i === 3 ? maps.pick(u, v, s) : picks[i]?.(u, v);
      if (!p) return;
      s.point = p;
      const twin = s.pair ? M.mate(s.task) : -1;
      if (twin >= 0) {
        const id = M.index(p),
          z = data.tasks[twin].value[id];
        if (z >= s.threshold && z > data.tasks[s.task].value[id]) s.task = twin;
      }
      if (i !== 3) s.axis = i;
      update();
    }
    function handle(e) {
      const k = e.target.closest('[data-mx]')?.dataset.mx;
      if (!k) return;
      if (k === 'mri') return onMRI();
      if (k === 'time') return onTime(s.task);
      if (k === 'study' || k === 'map') return study(k === 'study');
      if (k === 'results') return S.MotorExport.scores(save);
      if (k === 'save')
        return save(
          new Blob([M.rows(data, s)], { type: 'text/csv;charset=utf-8' }),
          'ibc-' + G.tasks[s.task].id + '-voxels.csv',
        );
      if (k === 'png') {
        return S.MotorExport.image(save, data, layers[s.background].full, s, l);
      }
      if (/^[tbr][0-4]$/.test(k)) {
        if (s.study) study(false);
        return select(Number(k[1]), k[0] === 'r');
      }
      if (/^v[0-3]$/.test(k)) return swap(Number(k[1]));
      if (['back', 'top', 'left', 'right', 'home'].includes(k)) {
        I.camera(s, k === 'home' ? 'oblique' : k);
        s.primary = 3;
      } else if (k === 'plus' || k === 'minus') I.zoom(s, k === 'plus' ? 1.24 : 1 / 1.24);
      else if (k === 'peak') return select(s.task);
      else if (k === 'pair') s.pair = !s.pair;
      else if (k === 'shell' || k === 'reference') {
        s.background = s.background === k ? 'off' : k;
        loadLayer();
      } else if (k === 'prev' || k === 'next') return step(s.axis, k === 'next' ? 1 : -1);
      update();
    }
    root.addEventListener('click', handle, { signal });
    el('slice').addEventListener(
      'input',
      (e) => {
        s.point[s.axis] = Number(e.target.value);
        update();
      },
      { signal },
    );
    el('axis').addEventListener(
      'change',
      (e) => {
        s.axis = Number(e.target.value);
        if (s.primary !== 3) s.primary = s.axis;
        update();
      },
      { signal },
    );
    el('level').addEventListener(
      'input',
      (e) => {
        s.threshold = Number(e.target.value);
        update();
      },
      { signal },
    );
    contexts.forEach(({ canvas }, i) =>
      I.attach(canvas, i, s, signal, { locate, step, schedule, swap, reset }),
    );
    const observer = new ResizeObserver(() => {
      checkpoint = '';
      schedule();
    });
    for (const panel of tiles) observer.observe(panel);
    observer.observe(el('atlas'));
    function failed() {
      if (signal.aborted) return;
      root.dataset.ready = 'error';
      el('loader').hidden = false;
      txt(
        'loader',
        t(
          '자료를 열지 못했습니다. 새로고침 후 다시 시도하세요.',
          'Could not load motor data. Reload to retry.',
        ),
      );
    }
    function loadLayer() {
      const mode = s.background,
        layer = layers[mode];
      if (mode === 'off' || layer.stop || !data) return;
      const isT1 = mode === 'reference';
      layer.stop = M.contour(
        isT1 ? data.t1 : data.coverage,
        (shape) => {
          if (shape.step === 1) layer.full = shape;
          else layer.coarse = shape;
          if (s.background === mode) schedule();
        },
        () => {
          if (s.background !== mode) return;
          if (!isT1) return failed();
          btn('reference').disabled = true;
          s.background = 'shell';
          loadLayer();
          update();
        },
        isT1,
      );
    }
    I.camera(s);
    study(!!start.study);
    select(Number.isInteger(start.task) && G.tasks[start.task] ? start.task : 0);
    Promise.all([M.load(), S.NeuroMRI.load().catch(() => null)])
      .then(([d, t1]) => {
        if (signal.aborted) return;
        data = { ...d, t1 };
        if (!t1) {
          btn('reference').disabled = true;
          if (s.background === 'reference') s.background = 'shell';
        }
        loadLayer();
        update();
      })
      .catch(failed);
    return {
      dispose() {
        guard.abort();
        observer.disconnect();
        for (const layer of Object.values(layers)) layer.stop?.();
        cancelAnimationFrame(requested);
        clearTimeout(settled);
        body?.dispose();
      },
    };
  }
  S.MotorLab = Object.freeze({ markup: S.MotorMarkup.markup, create });
})(globalThis.HWMStudio);
