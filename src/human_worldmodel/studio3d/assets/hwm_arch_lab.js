/* Pulse-wave transit between two aortic sections, and a separate signed-flow
 * study. All inferred times use the same selected length for the two groups.
 * The single subject's traces never inherit that length or a group velocity.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    A = S.Arch;
  const { icon } = S.WorldView;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const methods = ['WU', 'TU', 'F'];
  const flowKeys = ['ascending', 'descending'];
  const sites = ['AA', 'DA'];
  const signed = (x) => (x < -0.5 ? '−' + Math.abs(Math.round(x)) : String(Math.round(x)));
  const marker = (t, i) => (i ? t('하행', 'Descending') : t('상행', 'Ascending'));
  const cohort = (t, i) => (i ? t('50세 이상', '50 & over') : t('50세 미만', 'Under 50'));
  function arrivals(length, method) {
    return A.groups.map((group) => A.transit(length, group.speeds[method][0]));
  }
  function sample(t, duration) {
    const p = t / duration;
    // Leave time at the end to inspect the difference. The wave exits the
    // plotted section at p=1. Do not wrap it into an artificial second pulse.
    return [1, p <= 1.005 ? p : -2, 0.43 * Math.exp(-205 * p * p), 0.73 * Math.exp(-145 * (1 - p) ** 2)];
  }
  function markup({ t }) {
    const btn = (k, text, label = text, cls = '') =>
      `<button type="button" data-arch="${k}" class="${cls}" aria-label="${label}" title="${label}">${text}</button>`;
    const tool = (k, symbol, label) => btn(k, icon(symbol, 16), label, 'ar-icon');
    return `<section id="w-arch">
      <div class="ar-bar">
        <div class="ar-mode">
         ${btn('groups', icon('pair', 15) + t('맥파 전달', 'Pulse wave'), t('나이대별 맥파 전달', 'Pulse wave by age group'))}
         ${btn('flow', icon('chart', 15) + t('MRI 유량', 'MRI flow'), t('한 사람의 MRI 유량 곡선', 'One subject’s MRI flow'))}
        </div>
        ${btn('context', icon('group', 16) + t('심장·폐', 'Context'), t('심장과 폐 겹쳐 보기', 'Show heart and lungs'))}
      </div>
      <div class="ar-display">
       <div class="ar-values"></div>
       <div class="ar-viewport">
        <div id="w-arch-canvas" role="img" tabindex="0" aria-label="${t('대동맥궁 3D. 회전은 드래그나 방향키, 확대는 두 손가락이나 더하기, 축소는 빼기, 원래 시점은 0입니다.', '3D arch. Drag or press arrows to rotate. Pinch or use + and − to zoom. Press 0 to reset.')}"></div>
        <svg class="ar-trace" aria-hidden="true"></svg>
        <div class="ar-arrows" aria-hidden="true"></div>
       </div>
       <div class="ar-nav">
        <span class="ar-part"></span>
        <div>${tool('route', 'pulse', t('두 단면을 잇는 경로 표시', 'Show path between the sites'))}
        ${btn('out', '−', t('축소', 'Zoom out'), 'ar-icon')}${btn('in', '+', t('확대', 'Zoom in'), 'ar-icon')}
        ${tool('home', 'reset', t('시점 초기화', 'Reset view'))}</div>
       </div>
      </div>
      <div class="ar-bottom">
       <div class="ar-timeline">
        ${tool('play', 'play', t('시간 재생', 'Play time'))}
        <output for="w-arch-ms"></output>
        <input class="ar-range" type="range" min="0" id="w-arch-ms" aria-label="${t('경과 시간, 밀리초', 'Elapsed time in milliseconds')}">
        ${btn('rate', '1/100×', t('재생 속도 전환', 'Change playback speed'))}
       </div>
       <div class="ar-footnote"></div>
      </div>
      <div class="ar-controls w-rg-rail" tabindex="0" aria-label="${t('측정과 계산 조건', 'Measurement and calculation settings')}">
       <div class="ar-groups">
        <div class="ar-kicker">PC-MRI · ${t('건강한 성인 71명', '71 volunteers')}</div>
        <h3>${t('맥파가 먼저 닿는 쪽은?', 'Which wave arrives first?')}</h3>
        <div class="ar-summary"></div>
        <div class="ar-arrivals"></div>
        <div class="ar-label">${t('속도 추정 방법', 'Velocity method')}</div>
        <div class="ar-choice">${methods.map((m, i) => btn('method' + i, [t('웨이블릿', 'Wavelet'), t('시간차', 'Time'), t('푸리에', 'Fourier')][i] + ' · ' + m)).join('')}</div>
        <p class="ar-method-note"></p>
        <div class="ar-length">
          <label class="ar-label" for="w-arch-length">${t('두 단면 사이 길이', 'Path length')}</label>
          <label><input type="number" min="70" max="180" step="0.1" id="w-arch-mm" inputmode="decimal" aria-label="${t('길이, 밀리미터', 'Length in millimetres')}"> mm</label>
        </div>
        <input class="ar-range" type="range" min="70" max="180" step="0.1" id="w-arch-length">
        <div class="ar-choice">${btn('model', t('3D 모형', '3D model'))}${btn('mean', t('연구 평균', 'Study mean') + ' 119')}</div>
        <p>${t('연구의 전체 경로 길이는 119 ± 22 mm입니다. 길이 조절은 시간 계산에만 사용합니다.', 'Pooled length was 119 ± 22 mm. Adjusting length changes the timing calculation only.')}</p>
        <details><summary>${t('평균 속도로 계산한 시간', 'How time is calculated')}</summary>
        <p>${t(
          '같은 길이(mm)를 각 집단의 평균 맥파 속도(m/s)로 나누면 전달 시간(ms)이 됩니다. 개개인의 시간을 평균한 값과는 다를 수 있습니다. ±는 연구 집단의 표준편차입니다. 나이로 개인의 혈관 상태를 판단할 수 없습니다.',
          'Divide the same distance in mm by each group’s mean pulse wave velocity in m/s to get a time in ms. Averaging the participants’ individual times could give a different result. ± denotes SD. Age alone cannot predict an individual’s vascular health.',
        )}</p>
        <p>${t(
          '이 모형의 원래 단면 117개에서 중심을 이어 길이를 구했습니다. 확대용 표시에는 경계를 다듬은 별도 표면을 씁니다.',
          'The model path joins 117 section centroids on the original geometry. A separate smoothed surface is used for display.',
        )}</p></details>
       </div>
       <div class="ar-flow" hidden>
        <div class="ar-kicker">PC-MRI · ${t('59세 한 명', 'One participant, age 59')}</div>
        <h3>${t('한 박동의 유량', 'Flow during one beat')}</h3>
        <div class="ar-choice">${btn('original', t('원래 곡선', 'Original curve'))}${btn('averaged', t('3점씩 평균', '3-point blocks'))}</div>
        <div class="ar-flow-legend"><b>mL/s</b><span>AA · ${marker(t, 0)}</span><span>DA · ${marker(t, 1)}</span></div>
        <div class="ar-plot"></div>
        <div class="ar-choice ar-peaks"></div>
        <div class="ar-label">${t('논문에 보고된 맥파 전달 시간', 'Reported pulse transit times')}</div>
        <div class="ar-reported"></div>
        <p>${t('웨이블릿(WU)과 시간차(TU)는 수축기 상승 구간, 푸리에(F)는 한 주기 전체를 사용합니다. 유량의 두 꼭짓점 간격을 맥파 전달 시간으로 해석할 수 없습니다.', 'Wavelet (WU) and time (TU) use the systolic upslope. Fourier (F) uses the full cycle. Peak separation does not measure pulse transit time.')}</p>
        <details><summary>${t('그림에서 읽은 근삿값', 'Reading the figure')}</summary>
         <p>${t('논문 그림 4의 선을 20 ms 간격으로 읽은 근삿값입니다. 점 사이는 선형 보간합니다. 음수는 기준 방향과 반대인 유량입니다. 이 사람의 경로 길이나 맥파 속도는 제시되지 않았습니다.', 'Values are approximate readings of Figure 4, resampled every 20 ms and interpolated linearly. Negative values indicate reverse flow. The individual’s path length and wave speed are unknown.')}</p>
         <p class="ar-integral"></p>
        </details>
       </div>
       <p class="ar-cite">Bargiotas et al. (2015) · CC BY 4.0<br>${t('표 1·2 및 그림 4 가공', 'Adapted Tables 1–2 & Fig. 4')}<br>doi 10.1186/s12968-015-0164-7</p>
      </div>
    </section>`;
  }

  const gx = (ms) => 40 + ((ms - 20) * 296) / 1160,
    gy = (value) => 12 + (400 - value) * 0.286;
  function plot(figure, l) {
    const { t } = l;
    const axes = [400, 200, 0, -100]
      .map(
        (v) =>
          `<path class="${v === 0 ? 'ar-zero' : 'ar-grid'}" d="M40 ${gy(v)}H336"/><text x="33" y="${gy(v) + 4}" text-anchor="end">${signed(v)}</text>`,
      )
      .join('');
    const tick = [20, 300, 600, 900, 1180]
      .map((v) => `<text x="${gx(v)}" y="173" text-anchor="middle">${v}</text>`)
      .join('');
    return `<svg viewBox="0 0 350 181" aria-label="${t('그림 4의 상행과 하행 대동맥 유량, 20에서 1180밀리초', 'Figure 4 flow in ascending and descending aorta, 20 to 1180 milliseconds')}" role="img">
      <rect x="40" width="296" y="${gy(0)}" height="${gy(-100) - gy(0)}" fill="#fcae7910"/>
      ${axes}${tick}
      <text x="328" y="23" text-anchor="end">ms</text>
      ${flowKeys.map((k, i) => `<path class="ar-line ar-line-${i}" fill="none" d="M${figure[k].map((v, j) => gx(j * 20 + 20).toFixed(1) + ' ' + gy(v).toFixed(2)).join('L')}"/>`).join('')}
      <g class="ar-cross"><path d="M0 8V155" stroke="#e2eafaab"/>
      <circle r="4.4" class="ar-dot-0"/><circle r="4.4" class="ar-dot-1"/></g>
     </svg>`;
  }
  function create(dialog, l) {
    const { t } = l;
    const el = dialog.querySelector('#w-arch');
    const q = (selector) => el.querySelector(selector);
    const btn = (k) => q(`[data-arch="${k}"]`);
    const activate = (k, on) => btn(k).setAttribute('aria-pressed', String(on));
    const canvas = q('#w-arch-canvas'),
      rail = q('.ar-controls');
    const geo = A.geometry();
    const bd = B.create(canvas, { studyLayers: geo.layers, motionPixels: 232000 });
    const ms = q('#w-arch-ms'),
      mm = q('#w-arch-mm'),
      slider = q('#w-arch-length');
    const state = { yaw: 1.53, pitch: 0.1, zoom: 1 };
    const modelLength = Math.round(10 * geo.length) / 10;
    let length = modelLength,
      method = 0,
      mode = 0,
      variant = 0,
      time = 10,
      context = true,
      route = false;
    const remembered = [10, 160];
    const speed = [1, 1];
    const durations = () => arrivals(length, method);
    const limit = () => (mode ? 1180 : Math.ceil(durations()[0] * 1.16));
    const start = () => (mode ? 20 : 0);
    const divisor = () => (mode ? [2, 4, 8][speed[mode]] : [50, 100, 200][speed[mode]]);
    let frame,
      disposed = false,
      loop = 0,
      loading = 0,
      origin = 0,
      playing = false;
    let select = 0,
      probe = null;
    const pointers = new Map();
    function updateRange(input) {
      const percent = ((+input.value - input.min) / (input.max - input.min)) * 100;
      input.style.setProperty('--ar-filled', percent + '%');
    }
    function pickTitle(part) {
      select = part?.id || 0;
      const label = q('.ar-part');
      label.title = label.textContent = part
        ? (l.ko ? part.ko : part.name) + ' · ' + part.key
        : t('드래그로 회전 · 눌러서 선택', 'Drag to orbit · Tap a part');
    }
    function showSamples() {
      const title = q('.ar-values');
      if (mode) {
        title.innerHTML = sites
          .map(
            (key, i) => `<div>
          <span>${marker(t, i)} · ${key}</span><strong>≈ <b></b> <small>mL/s</small></strong>
        </div>`,
          )
          .join('');
        return;
      }
      title.innerHTML = A.groups
        .map(({ speeds, n }, i) => {
          const [v, sd] = speeds[method];
          return `<div><span>${cohort(t, i)} · n = ${n}</span>
           <strong>${v.toFixed(1)} <small>± ${sd.toFixed(1)} m/s</small></strong>
          </div>`;
        })
        .join('');
    }
    function distancePanel() {
      mm.value = length.toFixed(1);
      slider.value = length;
      updateRange(slider);
      activate('model', length === modelLength);
      activate('mean', length === A.millimetres[0]);
      const [slow, fast] = durations();
      q('.ar-summary').innerHTML = t(
        `${length.toFixed(1)} mm를 지날 때 50세 이상 집단의 평균 속도로는 맥파가 <b>${(slow - fast).toFixed(1)} ms</b> 먼저 도착합니다.`,
        `Over ${length.toFixed(1)} mm, the mean speed for ages 50 and up gives an arrival <b>${(slow - fast).toFixed(1)} ms</b> earlier.`,
      );
      q('.ar-arrivals').innerHTML = [slow, fast]
        .map(
          (tt, i) =>
            `<button type="button" data-arch="arrive${i}" title="${t('도착 시점으로 이동', 'Go to arrival')}"><span>${cohort(t, i)}</span><i><em></em></i><b>${tt.toFixed(1)} ms</b></button>`,
        )
        .join('');
      q('.ar-arrivals')
        .querySelectorAll('i')
        .forEach((node, i) => (node.style.width = (durations()[i] / slow) * 100 + '%'));
      q('.ar-method-note').textContent =
        method === 2
          ? t('한 주기 전체를 이용한 속도입니다.', 'Uses the entire cardiac cycle.')
          : t('수축기 유량이 증가하는 구간을 이용합니다.', 'Uses the rising portion of systolic flow.');
    }

    function tracePanel() {
      const figure = A.example[variant];
      q('.ar-plot').innerHTML = plot(figure, l);
      q('.ar-peaks').innerHTML = flowKeys
        .map((k, i) => {
          const a = figure[k],
            peak = a.indexOf(Math.max(...a)) * 20 + 20;
          return `<button type="button" data-arch="peak${i}">${sites[i]} ${t('최고점', 'peak')} ≈ ${peak} ms</button>`;
        })
        .join('');
      q('.ar-reported').innerHTML = methods
        .map((m, i) => `<div>${m} <b>${figure.times[i].toFixed(1)} ms</b></div>`)
        .join('');
      const [aa, da] = flowKeys.map((k) => A.volume(figure[k]).toFixed(1));
      q('.ar-integral').textContent = t(
        `표시 구간(20–1180 ms)을 적분하면 AA 약 ${aa} mL, DA 약 ${da} mL입니다. 분지로 흐르는 양과 혈관에 일시적으로 저장되는 양이 달라 차이를 잃어버린 혈액량으로 볼 수 없습니다.`,
        `Over 20–1180 ms the integrated volumes are about ${aa} mL at AA and ${da} mL at DA. Branch flow and temporary storage affect the difference. It does not indicate blood loss.`,
      );
    }
    function current() {
      return flowKeys.map((k) => A.atFlow(A.example[variant][k], time));
    }
    function snapshot() {
      const options = {
        part: select,
        levels: context ? [0, 0, 0, 0, 0, 0.105, 0.29, 1] : [0, 0, 0, 0, 0, 0, 0, 1],
        reveal: false,
      };
      if (!mode) {
        const [slow, fast] = durations();
        return { ...options, arch: sample(time, fast), reference: { arch: sample(time, slow) } };
      }
      return { ...options, arch: [2, -2, ...current().map((v) => v / 400)] };
    }
    function updateTime() {
      ms.min = start();
      ms.max = limit();
      ms.step = mode ? 1 : 0.1;
      ms.value = time;
      const instant = time.toFixed(mode ? 0 : 1) + ' ms';
      q('.ar-timeline output').textContent = instant;
      ms.setAttribute('aria-valuetext', instant);
      updateRange(ms);
      if (!mode) {
        const stages = q('.ar-arrivals').querySelectorAll('em');
        durations().forEach((d, i) => {
          stages[i].style.transform = `scaleX(${clip(time / d, 0, 1)})`;
          stages[i].classList.toggle('reached', time >= d);
        });
        return;
      }
      const totals = q('.ar-values').querySelectorAll('b');
      const cross = q('.ar-cross');
      cross.setAttribute('transform', `translate(${gx(time)} 0)`);
      const pts = cross.querySelectorAll('circle');
      current().forEach((v, i) => {
        totals[i].textContent = signed(v);
        pts[i].setAttribute('cy', gy(v));
      });
    }
    let previousProjection = '';
    function overlay() {
      const lines = q('.ar-trace'),
        labels = q('.ar-arrows');
      const { width: w, height: h, columns } = frame;
      const signature = [w, h, columns, state.yaw, state.pitch, state.zoom, route].join('/');
      if (signature === previousProjection) return;
      previousProjection = signature;
      lines.setAttribute('viewBox', `0 0 ${w * columns} ${h}`);
      const strokes = [],
        pins = [];
      for (let i = 0; i < columns; i++) {
        const point = (p) => {
          const [x, y] = frame.project(geo.route(p));
          return [x + w * i, y];
        };
        if (route) {
          const path = Array.from({ length: 81 }, (_, n) =>
            point(n / 80)
              .map((x) => x.toFixed(1))
              .join(' '),
          ).join('L');
          strokes.push(
            `<path d="M${path}" fill="none" stroke="#eff7fd" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="1 5"/>`,
          );
        }
        const [a, b] = [point(0), point(1)];
        const separate = Math.hypot(a[0] - b[0], a[1] - b[1]) >= Math.min(54, w * 0.28);
        if (!separate) continue;
        [a, b].forEach(([x, y], index) => {
          if (x < w * i + 6 || x > w * (i + 1) - 6 || y < 6 || y > h - 13) return;
          const base = index === 0 ? a : b,
            peer = index === 0 ? b : a;
          const side = base[0] < peer[0] ? -1 : 1;
          const dx = clip(x + side * Math.min(w * 0.165, 66), i * w + 17, (i + 1) * w - 17);
          const dy = clip(y + Math.min(h * 0.15, 56), 17, h - 17);
          strokes.push(
            `<g stroke="${index ? '#ffc278' : '#74f6df'}" stroke-width="1.3"><path d="M${x} ${y} L${dx} ${dy}"/><circle cx="${x}" cy="${y}" r="3.5" fill="#0b1721"/></g>`,
          );
          pins.push(`<span style="left:${dx}px;top:${dy}px" class="ar-site-${index}">${sites[index]}</span>`);
        });
      }
      lines.innerHTML = strokes.join('');
      labels.innerHTML = pins.join('');
    }
    function render(moving = false) {
      if (disposed || canvas.clientHeight === 0 || canvas.clientWidth === 0) return;
      const width = canvas.clientWidth / (mode ? 1 : 2);
      const view = A.camera(state.yaw, state.pitch, width, canvas.clientHeight, state.zoom);
      frame = bd.draw(view, snapshot(), moving);
      overlay();
    }
    function motion() {
      const label = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      const play = btn('play');
      play.title = label;
      play.setAttribute('aria-label', label);
      play.innerHTML = icon(playing ? 'pause' : 'play', 15);
      btn('rate').textContent = '1/' + divisor() + '×';
    }
    function stop() {
      playing = false;
      root.cancelAnimationFrame(loop);
      root.clearTimeout(loading);
      motion();
    }
    function seek(next, moving = false) {
      time = clip(next, start(), limit());
      updateTime();
      render(moving);
    }
    let last = 0;
    function advance(now) {
      if (disposed || !playing) return;
      if (now - last >= 26) {
        const total = limit() - start();
        const elapsed = (now - origin) / divisor();
        seek(start() + Math.min(total, elapsed % (total * 1.14)), true);
        last = now;
      }
      loop = root.requestAnimationFrame(advance);
    }
    function toggle() {
      if (playing) {
        stop();
        render();
        return;
      }
      if (time >= limit() - 0.01) time = start();
      playing = true;
      origin = performance.now() - (time - start()) * divisor();
      motion();
      loop = root.requestAnimationFrame(advance);
    }
    function defer() {
      render(true);
      root.clearTimeout(loading);
      loading = root.setTimeout(() => render(), 135);
    }
    function configure() {
      stop();
      q('.ar-flow').hidden = !mode;
      q('.ar-groups').hidden = !!mode;
      el.classList.toggle('ar-single', !!mode);
      activate('groups', !mode);
      activate('flow', !!mode);
      activate('context', context);
      activate('route', route);
      activate('original', !variant);
      activate('averaged', !!variant);
      methods.forEach((m, i) => activate('method' + i, i === method));
      btn('model').textContent = t('3D 모형', '3D model') + ' ' + modelLength.toFixed(1);
      showSamples();
      if (mode) tracePanel();
      else distancePanel();
      const key = `<span>AA · ${marker(t, 0)}</span> <span>DA · ${marker(t, 1)}</span>`;
      q('.ar-footnote').innerHTML =
        key +
        `<b>${mode ? t('고리의 밝기는 유량에 따라 변합니다.', 'Bands vary with local flow.') : t('빛은 혈액보다 빠르게 전달되는 맥파입니다.', 'The light follows the pulse wave, faster than blood flow.')}</b>`;
      seek(time);
    }

    function home() {
      Object.assign(state, { yaw: 1.53, pitch: 0.1, zoom: 1 });
      pickTitle(null);
    }
    function zoom(factor) {
      state.zoom = clip(state.zoom * factor, 0.6, 2.65);
    }
    function resize(next, moving = false) {
      stop();
      length = clip(Math.round(10 * next) / 10, 70, 180);
      distancePanel();
      time = clip(time, start(), limit());
      updateTime();
      if (moving) defer();
      else render();
    }
    function choose(k) {
      if (k === 'play') return toggle();
      if (k === 'rate') {
        const active = playing;
        stop();
        speed[mode] = (speed[mode] + 1) % 3;
        if (active) toggle();
        else motion();
        return;
      }
      if (k === 'groups' || k === 'flow') {
        remembered[mode] = time;
        mode = Number(k === 'flow');
        time = remembered[mode];
        rail.scrollTop = 0;
        home();
      } else if (k === 'original' || k === 'averaged') variant = Number(k === 'averaged');
      else if (k.startsWith('method')) method = Number(k.slice(-1));
      else if (k === 'model' || k === 'mean') return resize(k === 'model' ? modelLength : A.millimetres[0]);
      else if (k.startsWith('arrive')) {
        stop();
        return seek(durations()[Number(k.slice(-1))]);
      } else if (k.startsWith('peak')) {
        const curve = A.example[variant][flowKeys[Number(k.slice(-1))]];
        stop();
        return seek(20 * (curve.indexOf(Math.max(...curve)) + 1));
      } else {
        if (k === 'context') {
          context = !context;
          activate(k, context);
          if (!context && B.anatomy().byId[select]?.layer !== 7) pickTitle(null);
        } else if (k === 'route') {
          route = !route;
          activate(k, route);
        } else if (k === 'home') home();
        else zoom(k === 'in' ? 1.22 : 1 / 1.22);
        render(playing);
        return;
      }
      configure();
    }
    el.addEventListener('click', (e) => {
      const k = e.target.closest('[data-arch]')?.dataset.arch;
      if (k) choose(k);
    });
    mm.addEventListener('change', () => {
      if (Number.isFinite(mm.valueAsNumber)) resize(mm.valueAsNumber);
      else mm.value = length.toFixed(1);
    });
    mm.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        mm.blur();
      }
    });
    slider.addEventListener('input', () => resize(slider.valueAsNumber, true));
    ms.addEventListener('input', () => {
      stop();
      time = ms.valueAsNumber;
      updateTime();
      defer();
    });
    const graph = q('.ar-plot');
    function scrub(e) {
      const { left, width } = graph.querySelector('svg').getBoundingClientRect();
      const t = ((350 * (e.clientX - left)) / width - 40) / 296;
      time = clip(Math.round(20 + 1160 * t), 20, 1180);
      updateTime();
      defer();
    }
    graph.addEventListener('pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      stop();
      graph.setPointerCapture(e.pointerId);
      scrub(e);
    });
    graph.addEventListener('pointermove', (e) => {
      if (graph.hasPointerCapture(e.pointerId)) scrub(e);
    });
    function distance() {
      const [p, r] = pointers.values();
      return Math.max(1, Math.hypot(p.x - r.x, p.y - r.y));
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button || pointers.size >= 2) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      probe = pointers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (probe && Math.hypot(e.clientX - probe.x, e.clientY - probe.y) < 4) return;
      probe = null;
      const before = pointers.size === 2 ? distance() : 0;
      if (!before) {
        state.yaw += (e.clientX - p.x) * 0.009;
        state.pitch = clip(state.pitch + (e.clientY - p.y) * 0.008, -1.35, 1.35);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (before) zoom(distance() / before);
      render(true);
    });
    function end(e) {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      if (probe && e.type === 'pointerup') {
        const { left, top } = canvas.getBoundingClientRect();
        pickTitle(bd.pick(e.clientX - left, e.clientY - top));
      }
      probe = null;
      render(playing);
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(k, end);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(Math.exp(-clip(0.002 * e.deltaY, -0.48, 0.48)));
        defer();
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      if (e.key === '0') home();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') state.yaw += e.key === 'ArrowRight' ? 0.17 : -0.17;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        state.pitch = clip(state.pitch + (e.key === 'ArrowUp' ? -0.13 : 0.13), -1.35, 1.35);
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.22 : 1.22);
      else if (e.key === ' ') toggle();
      else return;
      e.preventDefault();
      render(playing);
    });
    const observer = new ResizeObserver(() => render(playing));
    observer.observe(canvas);
    home();
    configure();
    return {
      dispose() {
        disposed = true;
        stop();
        observer.disconnect();
        bd.dispose();
      },
    };
  }
  S.ArchLab = Object.freeze({ markup, create, arrivals, sample });
})(globalThis);
