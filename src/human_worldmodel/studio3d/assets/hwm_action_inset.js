/* A registered anatomical close-up for action playback. Read only from the
 * same run as the body. The spark lines end at the current minute. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    M = S.PathwayMesh,
    A = S.PathwayStage;
  const keys = ['', 'stomach', 'glucose', 'bladder'];
  const anchors = ['', 'FJ2564', 'FJ2428', 'FJ3149'];
  const names = [
    ['자동 선택', 'Follow actions'],
    ['소화', 'Digestion'],
    ['순환', 'Circulation'],
    ['요로', 'Urinary'],
  ];
  function markup(t) {
    const choices = ['targets', 'stomach', 'pulse', 'void']
      .map((symbol, i) => V.tool('organ-view-' + i, t(...names[i]), symbol))
      .join('');
    return `<div id="wsq-detail" hidden>
      <svg class="wsq-leader" aria-hidden="true"><path/><circle r="8"/><circle r="3"/></svg>
      <aside id="wsq-inset" aria-label="${t('같은 시각의 장기 확대', 'Organ detail at this minute')}">
        <button id="wsq-open" type="button" data-w="organ-open">
          <span><b></b>${V.icon('arrow', 13)}</span>
          <span class="wsq-study"><span id="wsq-mesh"></span><canvas aria-hidden="true"></canvas></span>
          <small></small><strong></strong>
        </button>
        <button type="button" id="wsq-sample" data-w="organ-before" hidden></button>
        <div class="wsq-choices">${choices}</div>
      </aside>
      <div id="wsq-channels">${[0, 1]
        .map(
          (i) => `<button type="button" data-w="organ-read-${i}">
        <small></small><span><b></b> <em></em></span>
        <svg viewBox="0 0 108 28" aria-hidden="true"><path/><circle r="2.65"/></svg>
      </button>`,
        )
        .join('')}</div>
    </div>`;
  }
  // Follow the most recent relevant input, using only the current event
  // and history. An explicit channel choice takes priority, even at a void.
  function follow(row, events, minute) {
    if (row.sample) return 3;
    if (row.exercise) return 2;
    if (row.feed) return row.feed.event.kind === 'meal' ? 1 : 3;
    let last;
    for (const e of events) {
      if (e.at > minute || (last && e.at < last.at)) continue;
      if (['meal', 'water', 'void', 'coffee'].includes(e.kind)) last = e;
    }
    return last?.kind === 'meal' ? 1 : last ? 3 : 2;
  }
  // Limit the window to 30 completed minutes. Keep a fixed horizontal
  // rate while the history is still filling. Use a minimum vertical span
  // so small numerical fluctuations do not fill the chart.
  function trace(data, m, key) {
    const start = Math.max(0, m - 30),
      y = data[key].slice(start, m + 1);
    const lo = Math.min(...y),
      hi = Math.max(...y),
      mid = (lo + hi) / 2;
    const range = Math.max(hi - lo, key === 'oxygen' ? 6 : key === 'bladder' ? 60 : 18);
    const pairs = Array.from(y, (v, j) => [
      104 - ((m - start - j) * 100) / 30,
      14 - (20 * (v - mid)) / range,
    ]);
    return {
      start,
      x: pairs.at(-1)[0],
      y: pairs.at(-1)[1],
      d: pairs
        .map(
          ([x, v], i) =>
            (i === 0 ? 'M' : key === 'bladder' ? 'H' : 'L') +
            x.toFixed(2) +
            (i > 0 && key === 'bladder' ? 'V' : ' ') +
            v.toFixed(2),
        )
        .join(''),
    };
  }
  function create(host, st) {
    const { t, at, name } = st.l,
      q = (selector) => host.querySelector(selector);
    const root = q('#wsq-detail'),
      card = q('#wsq-inset'),
      open = q('#wsq-open'),
      swap = q('#wsq-sample');
    const mesh = q('#wsq-mesh'),
      canvas = card.querySelector('canvas'),
      ctx = canvas.getContext('2d');
    const link = root.querySelector('.wsq-leader'),
      choice = [...card.querySelectorAll('.wsq-choices button')];
    const right = q('#wsq-channels'),
      readings = [...right.children];
    const text = (node, v) => {
      if (node.textContent !== v) node.textContent = v;
    };
    let selected = 0,
      review = null,
      mode = 0,
      before = false;
    let renderer,
      projection,
      meshPose,
      geometry = '',
      panelKey = '',
      series = null,
      channels = [],
      lines = [];
    function reset() {
      selected = 0;
      review = series = null;
      geometry = panelKey = '';
      hide();
    }
    function hide() {
      if (!root.hidden) root.hidden = true;
      return 0;
    }
    function layout(state, w, h) {
      if (
        !st.labels ||
        st.pair ||
        st.multi ||
        st.lens ||
        st.part ||
        st.section ||
        w < 252 ||
        h < 174 ||
        state.manual
      )
        return hide();
      const { frame, track } = state,
        r = frame.current.row;
      const compact = w < 546 || h < 328;
      const width = Math.round(
        Math.min(compact ? 111 : 179, Math.max(85, w * (compact ? 0.25 : 0.234)), h * 0.441),
      );
      const showReadings = !compact && w - 2 * width > h * 0.37;
      const room = showReadings ? 0 : width + 13;
      if (room && w - room < 150) return hide();
      root.hidden = false;
      if (root.dataset.tight !== String(h < 233)) root.dataset.tight = String(h < 233);
      if (root.dataset.compact !== String(compact)) root.dataset.compact = String(compact);
      if (right.hidden === showReadings) right.hidden = !showReadings;
      if (card.style.width !== width + 'px') card.style.width = width + 'px';
      const size = Math.min(
        Math.round(width * 0.991),
        Math.max(58, h - (h < 233 ? 118 : compact ? 148 : 199)),
      );
      if (mesh.parentElement.style.height !== size + 'px') mesh.parentElement.style.height = size + 'px';
      if (review && review.sample !== r.sample) review = null;
      mode = selected || follow(r, track.current.run.events, frame.minute);
      before = !!(mode === 3 && r.sample && (review ? review.before : frame.fraction < 0.55));
      return room;
    }
    function metrics(node, run, m, key) {
      const label =
          key === 'bladder' && run.samples.some((s) => s.at === m)
            ? t('배뇨 후 잔량', 'After void')
            : name(key),
        value = V.value(key, run.data[key][m], key === 'bladder' ? 0 : 1);
      const history = trace(run.data, m, key);
      const stamp = at(run.start, history.start) + ' – ' + at(run.start, m);
      node.style.setProperty('--tone', V.palette[key]);
      node.title = stamp + ' · ' + label + ' ' + value + ' ' + V.unit(key);
      text(node.querySelector('small'), label);
      text(node.querySelector('b'), value);
      text(node.querySelector('em'), V.unit(key));
      node.querySelector('path').setAttribute('d', history.d);
      const end = node.querySelector('circle');
      end.setAttribute('cx', history.x);
      end.setAttribute('cy', history.y);
    }
    function updateCard(row, run, m, ledger) {
      const { renal, mass } = ledger;
      const s = row.sample;
      const sample = !!s && mode === 3;
      const limit = t('외형 표시 범위 40–550 mL', 'Shell display range 40–550 mL');
      const volume = before ? renal.beforeVolume[m] : renal.volume[m];
      const title = t(...names[mode]);
      const state =
        mode === 1
          ? t('위 속 탄수화물', 'Stomach carbs')
          : mode === 2
            ? name('flow')
            : sample
              ? before
                ? t('배뇨 직전', 'Pre-void')
                : t('배뇨 직후', 'Post-void')
              : t('방광 소변량', 'Bladder');
      const clamp = mode === 3 && (volume < 40 || volume > 550);
      const label =
        mode === 1
          ? mass.stomach[m].toFixed(1) + ' g'
          : mode === 2
            ? V.value('flow', run.data.flow[m], 1) + ' ' + V.unit('flow')
            : Number(volume.toFixed(1)) + ' mL';
      const detail =
        mode === 1
          ? t('위에 남은 소화 가능한 탄수화물', 'Available carbohydrate still in the stomach')
          : mode === 2
            ? t('분당 심박출량', 'Cardiac output per minute')
            : limit;
      card.style.setProperty('--wsq-tint', A.color[keys[mode]]);
      link.style.color = A.color[keys[mode]];
      open.title = detail + ' · ' + t('포도당 경로에서 확대', 'Open glucose pathways') + ' (F)';
      text(open.querySelector('b'), title);
      text(open.querySelector('small'), state);
      text(open.querySelector('strong'), label);
      open.setAttribute('aria-label', title + ' · ' + state + ' ' + label + ' · ' + open.title);
      swap.hidden = !sample;
      if (sample) {
        text(swap, before ? t('직후 보기', 'Show after') : t('직전 보기', 'Show before'));
        swap.title = limit;
      }
      card.dataset.clipped = String(clamp);
      open.querySelector('strong').dataset.shell =
        t('외형 ', 'Shell ') + (volume < 40 ? '40' : '550') + ' mL';
      for (let i = 0; i < choice.length; i++) {
        choice[i].setAttribute('aria-pressed', String(i === selected));
        choice[i].dataset.current = String(i === mode);
      }
      channels = mode === 1 ? ['glucose', 'hr'] : mode === 2 ? ['hr', 'oxygen'] : ['glucose', 'bladder'];
      if (!right.hidden) channels.forEach((key, i) => metrics(readings[i], run, m, key));
    }
    function render(state, view, body, pose) {
      if (root.hidden) return;
      const { track, frame } = state;
      const lane = track.current,
        run = lane.run,
        m = frame.minute;
      const ledger = (lane.ledger ??= S.Pathway.ledger(run));
      if (series !== run) {
        series = run;
        geometry = panelKey = '';
      }
      const key = [m, mode, selected, before, right.hidden].join('/');
      const changed = panelKey !== key;
      if (changed) {
        updateCard(frame.current.row, run, m, ledger);
        panelKey = key;
      }
      const width = mesh.clientWidth,
        height = mesh.clientHeight;
      if (!width || !height) return;
      const volume = before ? ledger.renal.beforeVolume[m] : ledger.renal.volume[m];
      const stamp = [
        mode,
        width,
        height,
        mode === 3 ? volume : 0,
        mode === 2 ? Math.round(st.beat * 15) : 0,
      ].join('/');
      const opt = { ledger, t: m, mode, key: keys[mode], before, delta: false };
      if (stamp !== geometry) {
        renderer ??= S.Body.create(mesh, {
          studyLayers: M.build().studyLayers,
          rig: M.rig,
          pixels: 90000,
          software: body.info().software,
        });
        const camera = A.camera(A.origin(mode), width, height, mode, false);
        if (width < 110) camera.zoom *= Math.min(1, width / 107);
        const snapshot = A.snapshot(ledger, ledger, m, opt);
        snapshot.beat = st.beat;
        // Isolate the selected route. A bladder-volume change will refresh
        // the urinary geometry even at the same minute (before vs after).
        if (mode === 1) snapshot.levels[5] = snapshot.levels[6] = 0;
        if (mode === 2) snapshot.levels[6] = 0;
        projection = renderer.draw(camera, snapshot);
        lines = [];
        meshPose = snapshot.pose;
        geometry = stamp;
      }
      if (changed || !lines.length) lines = A.pathways(projection, meshPose, opt);
      const ratio = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1));
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const [path, color, power] of lines) A.flow(ctx, path, color, (frame.elapsed * 0.21) % 1, power);
      const part = body.find(anchors[mode]);
      const [x, y] = view.project(S.ReachRig.anchor(part, pose));
      const tx = card.offsetLeft + card.offsetWidth,
        ty = card.offsetTop;
      const joint = tx + (x - tx) * 0.47;
      link.style.display = x > tx + 9 && y >= 0 && y < view.height ? 'block' : 'none';
      link.firstElementChild.setAttribute('d', `M${tx} ${ty}H${joint}L${x} ${y}`);
      for (const dot of link.querySelectorAll('circle')) {
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
      }
    }
    function select(command, state) {
      if (command === 'organ-before') {
        review = { sample: state.frame.current.row.sample, before: !before };
      } else if (/^organ-view-[0-3]$/.test(command)) {
        selected = Number(command.at(-1));
        review = null;
      } else return false;
      return true;
    }
    function info() {
      if (root.hidden || !renderer) return null;
      const data = renderer.info();
      return {
        mode,
        key: keys[mode],
        selected,
        before,
        clipped: card.dataset.clipped === 'true',
        frames: data.frames,
        backend: data.backend,
        triangles: data.triangleCount,
        shaderErrors: data.shaderErrors,
      };
    }
    return {
      layout,
      render,
      reset,
      select,
      info,
      active: () => !root.hidden,
      beforeVoid: () => !root.hidden && before,
      key: () => keys[mode],
      metric: (i) => channels[i],
      dispose() {
        renderer?.dispose();
        renderer = null;
        reset();
      },
    };
  }
  S.ActionInset = Object.freeze({ markup, follow, trace, create });
})(globalThis);
