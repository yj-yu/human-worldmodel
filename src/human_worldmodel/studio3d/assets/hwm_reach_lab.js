/* An offline replay bench. Its observation clock, file and controls
 * are local to this dialog. Opening the lab never adds a meal. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    R = S.ReachRig,
    L = S.ReachStudy,
    W = S.ReachWeights;
  const { icon } = V;
  const shapes = ['glass', 'cup', 'apple', 'food'];
  const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
  const tool = (action, label, symbol) =>
    `<button type="button" data-arm="${action}" title="${label}" aria-label="${label}" class="ar-tool">${icon(symbol, 17)}</button>`;
  const choices = (key, names, label) =>
    `<div role="group" class="ar-choices ar-${key}" aria-label="${label}">${names.map((x, i) => `<button type="button" data-arm="${key}-${i}">${x}</button>`).join('')}</div>`;
  function markup({ t }) {
    return `<section id="ar-lab">
   <div class="ar-left">
    <div class="ar-forms">
      <label class="ar-object">${t('대상', 'Object')}
        <select id="ar-object">${shapes.map((k) => `<option value="${k}">${S.WorldReach.objectName(k, t)}</option>`).join('')}</select>
      </label>
      <label class="ar-tempo">${t('소요 시간', 'Duration')}<select id="ar-pace"></select></label>
      <button type="button" data-arm="hold" aria-pressed="false" title="${t('지금부터 손을 0.5초간 정지', 'Hold still for 0.5 s from here')}">${icon('pause', 13)} ${t('0.5초 정지', 'Hold 0.5 s')}</button>
    </div>
    <div class="ar-stage">
      <div id="ar-model" role="application" tabindex="0" aria-label="${t('동작 기준 모형. 드래그나 방향키로 회전하고 더블클릭으로 복귀합니다.', 'Motion model. Drag or use arrows to orbit. Double click to reset.')}"></div>
      <svg id="ar-lines" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
       <path stroke="#031723" opacity=".5" stroke-width="4"/>
       <path stroke="#80efd9" stroke-width="1.55"/>
       <g class="ar-wrist"><circle r="10" fill="#7ef1d72a" stroke="#86f2d9"/><circle r="3" fill="#e7fff9"/></g>
       <g class="ar-elbow"><circle r="6" stroke="#fcce92"/><circle r="2.5" fill="#fcce92"/></g>
      </svg>
      <div class="ar-visual-options">
       ${choices('layer', t(['표면', '투시', '근육', '골격'], ['Skin', 'Reveal', 'Muscle', 'Bone']), t('인체 레이어', 'Layers'))}
       ${tool('trace', t('모형 손목의 이동 경로', 'Show the model wrist trail'), 'chart')}
      </div>
      <div class="ar-readings"><span id="ar-phase"></span><strong id="ar-elbow"></strong></div>
      <div class="ar-view-tools">${tool('fit', t('시점 초기화', 'Reset view'), 'focus')}${tool('out', t('축소', 'Zoom out'), 'remove')}${tool('in', t('확대', 'Zoom in'), 'add')}</div>
    </div>
    <div class="ar-player">
     ${tool('start', t('처음으로', 'Restart'), 'back')}
     ${tool('play', t('재생 또는 정지', 'Play or pause'), 'play')}
     <input id="ar-index" type="range" min="0" max="65" step="1" aria-label="${t('관측 시각', 'Observation time')}">
     <span id="ar-time"></span>
     <button data-arm="rate" type="button" aria-label="${t('재생 배속', 'Playback speed')}">1×</button>
    </div>
    <p id="ar-scope"></p>
   </div>
   <div class="ar-right">
     ${choices('tab', t(['다음 위치', '실측 검증', '내 기록'], ['Forecast', 'Validation', 'My data']), t('분석', 'Analysis'))}
     <div class="ar-scroll">
      <div class="ar-switch"><h3>${t('예측 시점', 'Time ahead')}</h3>${choices(
        'h',
        L.horizons.map((n) => (n / 1000).toFixed(1) + t('초', ' s')),
        t('예측 간격', 'Forecast horizon'),
      )}</div>
      <section id="ar-live">
       <div class="ar-switch ar-axis-row"><b>${t('손목 위치', 'Wrist position')} <small>mm</small></b>
        ${choices('axis', t(['좌우', '높이', '앞뒤'], ['Lateral', 'Height', 'Forward']), t('좌표축', 'Axis'))}
       </div>
       <div id="ar-graph"></div>
       <button type="button" data-arm="answer"></button>
       <p id="ar-origin"></p>
      </section>
      <section id="ar-validation" hidden></section>
      <section id="ar-records" hidden>
       <div id="ar-summary"></div>
       <div class="ar-files">
        <button type="button" data-arm="open">${icon('import', 15)}${t('CSV 열기', 'Open CSV')}</button>
        <button type="button" data-arm="clear">${t('파일 비우기', 'Clear file')}</button>
        <input hidden type="file" id="ar-file" accept=".csv,text/csv">
        <button type="button" data-w="arm-example">${t('양식 받기', 'Get template')}</button>
        <button type="button" data-w="arm-export">${t('예측 저장', 'Export forecasts')}</button>
       </div>
       <div id="ar-file-message" role="status"></div>
       <div class="ar-file-guide">
         <b>${t('한 번의 오른손 동작', 'One right-hand trial')}</b>
         <p>${t('먼저 대상을 고르세요. 시작할 때의 오른쪽 어깨봉우리에서 잰 손목 중점과 바깥쪽 팔꿈치 위치를 입력합니다.', 'Select an object first. Supply the wrist midpoint and lateral elbow relative to the initial right acromion.')}</p>
         <p>${t('단위는 mm입니다. +X는 몸의 왼쪽, +Y는 위, +Z는 앞입니다. 0초부터 0.1초 간격으로 기록한 16~301행의 숫자만 받습니다.', 'Use mm. +X to the person’s left, +Y up and +Z forward. Supply 16–301 numeric rows at 0.1 s intervals from zero.')}</p>
         <code>${L.header}</code>
         <p>${t('이름이나 식별 정보는 넣지 마세요. 형식에 맞는 파일 하나만 로컬에서 평가합니다. 가중치는 바뀌지 않습니다.', 'Omit names and identifiers. Evaluation runs locally on one file. Model weights stay fixed.')}</p>
       </div>
      </section>
     </div>
   </div>
  </section>`;
  }

  function create(dialog, { t }, options) {
    const lab = dialog.querySelector('#ar-lab'),
      q = (id) => lab.querySelector('#ar-' + id);
    const btn = (key) => lab.querySelector('[data-arm="' + key + '"]');
    const scene = S.ReachScene.create(lab);
    const incoming = options?.current || options?.reference;
    let shape = shapes.includes(incoming?.shape) ? incoming.shape : 'glass';
    let run,
      phases,
      points,
      pace = 2,
      delay = null,
      local = null,
      tab = 0,
      index = 0,
      horizon = 500,
      axis = 1,
      layer = 1,
      show = false,
      trace = true;
    let rate = 1,
      frame = 0,
      slow = 0,
      playing = false,
      last = 0,
      fraction = 0,
      disposed = false,
      revision = 0;
    const task = () => R.actionFor(shape);
    const params = () => ({ run, horizon, index, axis, show, local: !!local });
    const length = () => run.samples.length - 1;
    const group = (k, value) =>
      lab
        .querySelectorAll('[data-arm^="' + k + '-"]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === btn(k + '-' + value))));
    function rebuild(source = local) {
      const samples = source ? { samples: source } : L.synthetic(task(), pace, delay);
      const result = L.evaluate(task(), samples.samples);
      // The synthetic phase drives only the demonstrator. For local input
      // use the filtered phase at each step, never the final duration.
      const path = samples.phases || result.track.map((step) => step.phase);
      const wrists = path.map((phase) => R.frame(shape, phase).arm.wrist);
      phases = path;
      run = result;
      points = wrists;
      local = source;
      index = clamp(index, 0, length());
      q('object').value = shape;
      q('pace').disabled = !!local;
      q('pace').innerHTML = local
        ? `<option>${(length() / 10).toFixed(1)} s</option>`
        : W.models[task()].durations
            .map((v, i) => `<option value="${i}">${v.toFixed(2)} s · P${[10, 25, 50, 75, 90][i]}</option>`)
            .join('');
      if (!local) q('pace').value = pace;
      q('index').max = length();
      btn('clear').hidden = !local;
      btn('hold').disabled = !!local;
      btn('hold').setAttribute('aria-pressed', String(delay != null));
      btn('hold').innerHTML =
        icon(delay == null ? 'pause' : 'close', 13) +
        (delay == null ? t('0.5초 정지', 'Hold 0.5 s') : t('정지 해제', 'Undo hold'));
      q('scope').textContent = local
        ? t(
            'CSV에서 동작의 진행률만 추정합니다. 인체와 물체는 기준 모형입니다.',
            'Only progress is estimated from CSV. Body and object use reference geometry.',
          )
        : shape === 'food'
          ? t(
              '사과를 먹는 시늉에서 배운 경로에 간식 모형을 적용했습니다.',
              'The snack uses the learned mimed-apple trajectory.',
            )
          : t(
              '학습한 평균 경로로 생성한 모의 동작입니다. 점은 3D 모형의 손목과 팔꿈치입니다.',
              'Synthetic movement from a learned mean path. Dots mark the rendered wrist and elbow.',
            );
      q('origin').textContent = local
        ? t(
            '입력한 손목·팔꿈치 좌표만 지금까지 0.1초 간격으로 반영합니다.',
            'Using the uploaded wrist and elbow samples through now at 10 Hz.',
          )
        : t(
            '모의 관측값을 0.1초마다 입력합니다. 추적기는 재생 속도와 정지 시점을 모릅니다.',
            'Synthetic samples arrive every 0.1 s. The trackers receive no pace or pause schedule.',
          );
      scores();
    }
    function scores() {
      group('h', L.horizons.indexOf(horizon));
      q('summary').innerHTML = S.ReachCharts.summary(params(), t);
      q('validation').innerHTML = S.ReachCharts.validation(horizon, t);
    }
    function analyze() {
      if (tab === 0) q('graph').innerHTML = S.ReachCharts.plot(params(), t);
      btn('answer').setAttribute('aria-pressed', String(show));
      btn('answer').textContent = show
        ? t('다음 관측 가리기', 'Hide next observation')
        : t('다음 관측과 비교', 'Compare next observation');
      btn('answer').disabled = !show && index + horizon / 100 > length();
    }
    function draw(fast = false, alpha = 0) {
      if (disposed) return;
      const a = phases[index],
        b = phases[index + 1] ?? a;
      const p = R.frame(shape, local ? a : a + alpha * (b - a));
      scene.draw({ pose: p, layer, trace, points: points.slice(0, index + 1) }, fast);
      const name = S.WorldReach.stageName(p.stage, shape, t);
      q('phase').textContent = name;
      q('elbow').textContent = t('팔꿈치 ', 'Elbow ') + Math.round(p.arm.elbowAngle) + '°';
      const s = (index / 10).toFixed(1) + ' / ' + (length() / 10).toFixed(1) + t('초', ' s');
      q('time').textContent = s;
      q('index').value = index;
      q('index').setAttribute('aria-valuetext', name + ' · ' + s);
    }
    function display(fast = false) {
      clearTimeout(slow);
      if (fast)
        slow = setTimeout(() => {
          if (!playing) draw();
        }, 190);
      analyze();
      draw(fast);
    }
    function setTab(i) {
      tab = i;
      group('tab', i);
      q('live').hidden = i !== 0;
      q('validation').hidden = i !== 1;
      q('records').hidden = i !== 2;
      lab.querySelector('.ar-scroll').scrollTop = 0;
      analyze();
    }
    function setPlayback(value) {
      playing = value;
      last = 0;
      fraction = index;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      btn('play').innerHTML = icon(value ? 'pause' : 'play', 17);
      btn('play').setAttribute('aria-pressed', String(value));
      if (value) frame = requestAnimationFrame(tick);
    }
    function tick(now) {
      if (!playing || disposed) return;
      if (!dialog.open || document.hidden) {
        setPlayback(false);
        return;
      }
      if (last) fraction += Math.min(350, now - last) * rate * 0.01;
      last = now;
      const i = Math.min(length(), Math.floor(fraction));
      if (i !== index) {
        index = i;
        analyze();
      }
      if (index >= length()) {
        setPlayback(false);
        draw();
      } else {
        draw(true, fraction - index);
        frame = requestAnimationFrame(tick);
      }
    }
    function play() {
      if (!playing && index === length()) {
        index = 0;
        analyze();
      }
      setPlayback(!playing);
      if (!playing) draw();
    }

    function changeModel() {
      revision++;
      setPlayback(false);
      delay = null;
      rebuild();
      index = 0;
      q('file-message').textContent = '';
      display();
    }
    q('object').addEventListener('change', (e) => {
      const prev = shape;
      shape = e.target.value;
      try {
        changeModel();
      } catch {
        shape = prev;
        q('object').value = shape;
        setTab(2);
        q('file-message').textContent = t(
          '좌표계를 확인하세요. 이 동작으로 추적하지 못했습니다.',
          'Tracking failed for this action. Check the coordinate frame.',
        );
      }
    });
    q('pace').addEventListener('change', (e) => {
      pace = Number(e.target.value);
      changeModel();
    });
    q('index').addEventListener('input', (e) => {
      setPlayback(false);
      index = clamp(e.target.valueAsNumber, 0, length());
      display(true);
    });
    q('index').addEventListener('change', () => draw());
    q('file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const id = ++revision;
      setPlayback(false);
      try {
        if (file.size > L.limit) throw new RangeError('size');
        const raw = await file.text();
        if (id !== revision || disposed) return;
        const samples = L.readCSV(raw);
        rebuild(samples);
        delay = null;
        btn('hold').setAttribute('aria-pressed', 'false');
        btn('hold').innerHTML = icon('pause', 13) + t('0.5초 정지', 'Hold 0.5 s');
        index = 5;
        display();
        q('file-message').textContent = t(
          `파일에서 ${samples.length}개 시점을 읽었습니다. 이 실험실을 닫거나 파일을 비우면 지워집니다.`,
          `Loaded ${samples.length} observations. Clear the file or close this lab to forget them.`,
        );
      } catch (err) {
        if (id !== revision || disposed) return;
        const message = {
          time: t('0초부터 0.1초 간격인지 확인하세요.', 'Use 0.1 s intervals from zero.'),
          size: t('64 KiB 이하의 CSV를 고르세요.', 'Select a CSV up to 64 KiB.'),
          header: t('첫 줄이 양식의 열 이름과 다릅니다.', 'First line must match the template header.'),
          number: t('각 행에 유한한 숫자 7개를 넣으세요.', 'Supply seven finite numbers on each row.'),
          rows: t('16~301개의 관측 행이 필요합니다.', 'Supply 16–301 rows.'),
        };
        q('file-message').textContent =
          t('입력 유지 · ', 'Input unchanged · ') +
          (message[err.message] || t('마커 값과 좌표 단위를 확인하세요.', 'Check marker positions and units.'));
      }
    });
    lab.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-arm]');
      if (!b || b.disabled) return;
      const [key, n] = b.dataset.arm.split('-');
      const i = Number(n);
      switch (key) {
        case 'tab':
          setTab(i);
          break;
        case 'layer':
          layer = i;
          group('layer', i);
          draw(playing);
          break;
        case 'h':
          horizon = L.horizons[i];
          scores();
          analyze();
          break;
        case 'axis':
          axis = i;
          group('axis', i);
          analyze();
          break;
        case 'trace':
          trace = !trace;
          b.setAttribute('aria-pressed', String(trace));
          draw(playing);
          break;
        case 'answer':
          show = !show;
          analyze();
          break;
        case 'play':
          play();
          break;
        case 'rate':
          rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1;
          b.textContent = rate + '×';
          break;
        case 'start':
          setPlayback(false);
          index = 0;
          display();
          break;
        case 'fit':
          scene.reset();
          break;
        case 'in':
          scene.zoom(1.2);
          break;
        case 'out':
          scene.zoom(1 / 1.2);
          break;
        case 'open':
          setPlayback(false);
          q('file').click();
          break;
        case 'clear':
          local = null;
          changeModel();
          break;
        case 'hold':
          if (local) return;
          setPlayback(false);
          if (delay != null) {
            index -= clamp(index - delay, 0, 5);
            delay = null;
          } else delay = index;
          rebuild();
          display();
          break;
      }
    });
    lab.addEventListener('keydown', (e) => {
      if (e.key === ' ' && e.target === q('model')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) play();
      }
    });
    function records(example = false) {
      const s = example ? L.writeCSV(L.synthetic(task(), 2).samples) : L.resultCSV(run, horizon);
      const prefix = example ? 'demo' : local ? 'recording' : 'synthetic';
      const name = 'wrist-' + prefix + '-' + task() + (example ? '' : '-' + horizon + 'ms') + '.csv';
      return { name, blob: new Blob([s], { type: 'text/csv;charset=utf-8' }) };
    }
    group('layer', layer);
    group('axis', axis);
    btn('trace').setAttribute('aria-pressed', 'true');
    index = Math.round((incoming?.phase ?? 0.245) * W.models[task()].durations[2] * 10);
    rebuild();
    setTab(0);
    setPlayback(false);
    draw();
    return {
      records,
      dispose() {
        disposed = true;
        revision++;
        clearTimeout(slow);
        if (frame) cancelAnimationFrame(frame);
        scene.dispose();
        local = points = phases = run = null;
      },
    };
  }
  S.ReachLab = Object.freeze({ markup, create });
})(globalThis);
