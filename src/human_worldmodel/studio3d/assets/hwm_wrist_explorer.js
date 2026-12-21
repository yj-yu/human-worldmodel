/* The wrist explorer reads the simulation clock. Its local playhead
 * and angles never alter the scenario or train on an observation. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    scene = S.WristStage;
  const modes = ['watch', 'sensor', 'bare', 'slice'],
    levels = scene.layers;
  const title = (t) => t('손목 3D · 움직임과 단면', 'Wrist in 3D · Motion and sections');
  const when = (id, text, svg) =>
    `<button type="button" data-wx="${id}" aria-label="${text}" title="${text}">${svg}</button>`;
  const button = (id, word, key) => when(id, word, key ? icon(key, 16) : word);
  const group = (id, words, keys, label) =>
    `<div class="wx-group" role="group" aria-label="${label}">${words.map((word, i) => button(id + '-' + keys[i], word)).join('')}</div>`;
  function markup({ t }) {
    return `<section id="wx-root" data-mode="watch">
    <div class="wx-tabs">
     ${group('scene', [t('시계', 'Watch'), t('센서 안쪽', 'Sensors'), t('손', 'Hand'), t('단면', 'Section')], modes, t('손목 보기', 'Wrist view'))}
     <span>${t('전신 모의값 · 실제 센서 아님', 'Simulated body values · No live sensor')}</span>
    </div>
    <div class="wx-grid">
     <div class="wx-main">
       <div class="wx-frame">
         <div id="wx-model" role="group" tabindex="0" aria-label="${t('오른손 3D · 방향키로 회전, 더하기와 빼기로 확대하거나 축소', 'Right hand in 3D. Rotate with arrows, zoom with plus and minus')}"></div>
         <div class="wx-corner"><i></i> ${t('오른손', 'Right hand')} <span id="wx-label"></span></div>
         <div class="wx-control">
           ${when('zoom-out', t('축소', 'Zoom out'), '−')}
           ${button('zoom-in', t('확대', 'Zoom in'), 'add')}
           ${when('axial', t('단면을 정면에서 보기', 'Look straight at section'), '◎')}
           ${button('wide', t('전완까지 보기', 'Show forearm'), 'hand')}
           ${button('reset', t('시야 초기화', 'Reset view'), 'reset')}
         </div>
         <div class="wx-guide"><span id="wx-scale"></span>10 mm</div>
       </div>
       <div class="wx-setting">
        <div id="wx-flex">
          ${button('bend', t('손 움직이기', 'Move hand'), 'play')}
          <label for="wx-angle">${t('손목 각도', 'Wrist angle')}</label>
          <input type="range" id="wx-angle" min="-28" max="41" value="13" step="1">
          <output for="wx-angle" id="wx-deg"></output>
        </div>
        <div id="wx-slice">
          ${button('sweep', t('단면 이동', 'Scan sections'), 'play')}
          <label for="wx-mm">${t('단면 위치', 'Section')}</label>
          <input type="range" id="wx-mm" min="-150" max="94" value="-36" step="1">
          <output for="wx-mm" id="wx-distance"></output>
        </div>
       </div>
       <div class="wx-planes">
         ${group('layer', [t('피부', 'Skin'), t('투시', 'Mixed'), t('혈관', 'Vessels'), t('근육', 'Muscle'), t('골격', 'Bones')], levels, t('표시할 해부층', 'Anatomical layer'))}
       </div>
       <div id="wx-chart-panel">
         <div class="wx-line"><b id="wx-time"></b>
          ${group('pick', [t('심박수', 'Pulse'), t('혈당', 'Glucose')], ['hr', 'glucose'], t('시계에 표시할 값', 'Watch display'))}
          <strong id="wx-reading"></strong></div>
         <svg id="wx-chart" role="img" aria-label="${t('전신 시뮬레이션의 시간별 변화', 'Simulated trajectory over time')}"></svg>
         <div class="wx-scrub">
          ${button('clock', t('시간 재생', 'Play time'), 'play')}
          <input type="range" id="wx-tick" aria-label="${t('시뮬레이션 시각', 'Simulation time')}" min="0" step="1">
          ${button('now', t('현재 시각', 'Now'))}
         </div>
       </div>
     </div>
     <aside class="wx-rail">
      <section id="wx-study">
       <div id="wx-face"><h3>${t('전신에서 시계로', 'Body to dial')}</h3>
         <p>${t('시계의 시각과 수치는 아래 시간축을 따릅니다. 원은 매시 경과한 분을, 작은 곡선은 직전 55분을 나타냅니다.', 'The dial follows the timeline. The ring marks minutes past the hour. The small curve shows the preceding 55 minutes.')}</p>
       </div>
       <div id="wx-back">
          <h3>${t('피부에 닿는 면', 'Skin contact')}</h3>
          <p><i>1</i><b>${t('광학창', 'Optical window')}</b> ${t('피부에서 돌아오는 빛의 변화를 이용해 맥박을 추정합니다.', 'Changes in light returning from the skin can be used to estimate pulse.')}</p>
          <p><i>2</i><b>${t('전극', 'Electrodes')}</b> ${t('피부를 통한 전기 전도도를 측정합니다. 전도도 단위는 µS이며 땀의 부피로 해석할 수 없습니다.', 'Skin conductance is measured in µS. It cannot be interpreted as a volume of sweat.')}</p>
          <p>${t('분리한 장치의 위치와 배치는 설명용입니다.', 'The detached device and its layout are illustrative.')}</p>
       </div>
       <div id="wx-hand">
          <h3>${t('관절과 손의 움직임', 'Motion at the wrist')}</h3>
          <p>${t('각도를 바꾸면 팔뚝은 고정되고 손목 근처에서 조직들이 함께 회전합니다. 관절의 기준 위치를 0°로 둡니다.', 'Changing the angle moves the hand while the forearm stays fixed. Zero degrees is the atlas pose.')}</p>
          <p>${t('가상 회전이며 관절 가동 범위 검사나 힘의 계산에는 쓸 수 없습니다.', 'This animation cannot measure range of motion or joint forces.')}</p>
       </div>
       <div id="wx-scan">
         <h3>${t('단면에서 선택', 'Explore a section')}</h3>
         <p>${t('단면을 누르거나 목록에서 찾으세요. 손목 관절에서 팔꿈치 쪽은 음수, 손가락 쪽은 양수입니다.', 'Tap a structure or select it below. Negative moves toward the elbow and positive toward the fingers from the wrist joint.')}</p>
         <div id="wx-map" aria-hidden="true">
           <canvas width="${3 * mapWidth}" height="${3 * mapHeight}"></canvas>
           <i></i><b></b>
          </div>
          <select id="wx-list" aria-label="${t('단면의 구조물', 'Structures in this section')}"></select>
         <div class="wx-selected" role="status"><b id="wx-part"></b><div id="wx-part-info"></div></div>
         <div class="wx-jump">${button('to-arm', t('팔뚝', 'Forearm'))}${button('to-origin', t('손목', 'Wrist'))}${button('to-fingers', t('손바닥', 'Palm'))}</div>
         <p id="wx-section-detail"></p>
         <p>${t('원래 자세에서 닫힌 윤곽만 채웠습니다. 면적은 이 메시를 절단해 계산한 값입니다. 빈 곳에는 모델에 없는 조직이 있을 수 있습니다.', 'Only closed contours in the atlas pose are filled. Areas come from the mesh intersection. Gaps may represent unmodeled tissues.')}</p>
       </div>
      </section>
      <section id="wx-events">
       <div class="wx-line"><h3>${t('같은 일정', 'Body timeline')}</h3><small id="wx-span"></small></div>
       <div id="wx-schedule"></div>
       <button type="button" data-w="wrist-here">${icon('chart',16)} ${t('시계 시각부터 1시간 예측','Forecast from dial time')}</button>
       <p>${t('시계의 혈당은 전신 모형에서 가져옵니다. 손목 센서가 혈당을 직접 측정하지 않습니다.', 'Glucose comes from the body simulation. The wrist sensor does not measure glucose directly.')}</p>
      </section>
      <section class="wx-credit">
       <p>${t('끌어서 회전하고 휠이나 두 손가락으로 확대하세요. 두 번 누르면 시야가 돌아옵니다.', 'Drag to orbit, pinch or scroll to zoom. Double-tap to reset.')}</p>
       <small>BodyParts3D © The Database Center for Life Science · CC BY 4.0<br>${t('오른팔 일부를 분리해 자세와 단면을 계산했습니다.', 'Right arm extracted, articulated and sectioned.')}</small>
      </section>
     </aside>
    </div>
   </section>`;
  }

  // Orthographic reference in the x/y plane of the same atlas pose.
  // Draw both sides at a consistent winding so that faces do not cancel.
  const mapStart = -177,
    mapWidth = 390,
    mapHeight = 146;
  function overview(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const layers = S.WristMesh.data().layers;
    ctx.setTransform(3, 0, 0, -3, -3 * mapStart, 222);
    ctx.beginPath();
    ctx.rect(-166, -80, 400, 160);
    ctx.clip();
    for (const [i, color] of [
      [0, '#2b5162'],
      [2, '#e3dbbb'],
      [7, '#de836a'],
    ]) {
      const { vertices: v, indices: f } = layers[i];
      ctx.beginPath();
      for (let j = 0; j < f.length; j += 3) {
        const a = 12 * f[j],
          b = 12 * f[j + 1],
          c = 12 * f[j + 2];
        const forward = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) > (v[c] - v[a]) * (v[b + 1] - v[a + 1]);
        for (const k of forward ? [a, b, c] : [a, c, b]) {
          const x = v[k] * 1000,
            y = (v[k + 1] - 0.86) * 1000;
          if (k === a) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      }
      ctx.fillStyle = color;
      ctx.fill('nonzero');
    }
  }
  function create(dialog, st, request = {}) {
    const root = dialog.querySelector('#wx-root'),
      $ = (id) => root.querySelector('#wx-' + id),
      button = (id) => root.querySelector('[data-wx="' + id + '"]'),
      { l } = st,
      { t, ko } = l,
      run = st.result.current;
    const controller = new AbortController();
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal: controller.signal });
    const text = (k, s) => {
      $(k).textContent = s;
    };
    const pressed = (key, v) => button(key).setAttribute('aria-pressed', String(v));
    const stamp = (at) => l.at(run.start, at);
    const events = run.events.slice().sort((a, b) => a.at - b.at);
    const { n } = run;
    let active = 'watch',
      metric = request.metric || (st.metric === 'glucose' ? 'glucose' : 'hr'),
      layer = 'mix',
      minute = st.minute,
      selected = null;
    let playing = '',
      timer = 0,
      disposed = false;
    function part(row) {
      selected = row?.id || null;
      $('list').value = selected ? String(selected) : '';
      text('part', row ? (ko ? row.ko : row.name) : t('선택 없음', 'No selection'));
      text(
        'part-info',
        row
          ? row.area.toFixed(2) + ' mm² · ' + row.key
          : t('구조를 누르면 단면적을 볼 수 있습니다.', 'Pick a structure for its section area.'),
      );
    }
    const stage = scene.create($('model'), false, part, ko);
    const map = $('map');
    let ready = false;
    function updateMap(e) {
      const box = map.getBoundingClientRect();
      stop();
      offset(mapStart + (mapWidth * (e.clientX - box.left)) / box.width);
    }
    on(map, 'pointerdown', (e) => {
      if (e.button === 0) {
        map.setPointerCapture(e.pointerId);
        updateMap(e);
      }
    });
    on(map, 'pointermove', (e) => {
      if (map.hasPointerCapture(e.pointerId)) updateMap(e);
    });
    function list() {
      const parts = stage
        .parts()
        .slice()
        .sort((a, b) => b.area - a.area);
      const choices = [new Option(t('이 단면의 구조', 'Structures here'), '')];
      for (const p of parts)
        choices.push(new Option((ko ? p.ko : p.name) + ' · ' + p.area.toFixed(2) + ' mm²', p.id));
      $('list').replaceChildren(...choices);
      const next =
        parts.find((p) => p.id === selected) ||
        parts.find((p) => p.name === 'Right radius') ||
        parts.find((p) => p.k === 2) ||
        parts[0];
      stage.select(next?.id);
      text(
        'section-detail',
        t('닫힌 단면 ' + parts.length + '개 · 자세 고정', parts.length + ' closed sections · Reference pose'),
      );
    }
    function offset(mm) {
      const n = S.WristSlice.clamp(mm);
      $('mm').value = String(n);
      text('distance', (n > 0 ? '+' : '') + n + ' mm');
      if (!ready) {
        overview(map.querySelector('canvas'));
        map.style.setProperty('--wx-origin', (-mapStart / mapWidth) * 100 + '%');
        ready = true;
      }
      map.style.setProperty('--wx-plane', ((n - mapStart) / mapWidth) * 100 + '%');
      stage.set({ offset: n });
      list();
    }
    function angle(v) {
      $('angle').value = String(v);
      text('deg', (v > 0 ? '+' : '') + v + '°');
      stage.set({ angle: v });
    }
    function changeMode(mode) {
      stop();
      active = mode;
      root.dataset.mode = mode;
      const slice = mode === 'slice';
      const visual = mode === 'watch' || mode === 'bare';
      for (const k of modes) pressed('scene-' + k, k === mode);
      for (const [id, name] of Object.entries({ face: 'watch', back: 'sensor', hand: 'bare', scan: 'slice' }))
        $(id).hidden = name !== mode;
      $('events').hidden = slice;
      $('chart-panel').hidden = slice;
      $('slice').hidden = !slice;
      $('flex').hidden = slice;
      button('axial').hidden = !slice;
      button('wide').hidden = !visual;
      stage.reset();
      stage.set({ mode });
      if (slice) offset(+$('mm').value);
      pressed('wide', false);
      if (mode === 'sensor') stage.set({ zoom: 1.17 });
      if (mode === 'bare') stage.set({ yaw: 0.185, pitch: -0.22, zoom: 0.94 });
    }
    function changeLayer(k) {
      layer = k;
      levels.forEach((name) => pressed('layer-' + name, name === layer));
      text('label', ' · ' + button('layer-' + k).textContent);
      stage.set({ layer });
    }
    function drawClock() {
      const actions = metric === 'glucose' ? 0 : 1,
        color = scene.colors[actions];
      const h = 87,
        w = $('chart').clientWidth;
      const sig = run.data[metric],
        value = sig[minute];
      text('reading', value.toFixed(scene.digits[actions]) + ' ' + S.WristModel.units[actions]);
      text('time', stamp(minute));
      $('tick').value = String(minute);
      $('tick').setAttribute('aria-valuetext', stamp(minute));
      root.style.setProperty('--wx-signal', color);
      for (const key of ['hr', 'glucose']) pressed('pick-' + key, key === metric);
      for (const [i, e] of events.entries()) {
        const t = e.kind === 'sleep' ? 0 : e.at;
        pressed('at-' + i, minute === t || (minute > t && minute < t + (e.duration || 1)));
      }
      const pairs = Array.from({ length: 12 }, (_, i) => {
        const j = Math.max(0, minute + (i - 11) * 5);
        return [run.data.glucose[j], run.data.hr[j]];
      });
      stage.update({ values: pairs, tick: 11, signal: actions, clock: (run.start + minute) % 1440 });
      if (!w) return;
      const low = Math.min(...sig),
        high = Math.max(...sig),
        diff = Math.max(1, high - low);
      const x = (m) => 4 + (m * (w - 8)) / n,
        y = (v) => 35.5 + (((high + low) / 2 - v) * 47) / diff;
      let path = '';
      for (let i = 0; i <= n; i++) path += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(sig[i]).toFixed(1);
      $('chart').setAttribute('viewBox', `0 0 ${w} ${h}`);
      $('chart').innerHTML = `<defs><linearGradient id="wx-field" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0" stop-color="${color}" stop-opacity=".21"/><stop offset="1" stop-color="${color}" stop-opacity=".02"/>
      </linearGradient></defs>
      ${[11, 36, 61].map((v) => `<path d="M4 ${v}H${w - 4}" stroke="#2b4053"/>`).join('')}
      ${events.map((e) => `<path d="M${x(e.at)} 4V65" stroke="#526b80" stroke-dasharray="2 3"/>`).join('')}
      <path d="${path}V65H4Z" fill="url(#wx-field)"/><path d="${path}" stroke="${color}" stroke-width="2" stroke-linejoin="round" fill="none"/>
      <path d="M${x(minute)} 2V66" stroke="#e3effc" stroke-width="1.3"/>
      <circle cx="${x(minute)}" cy="${y(value)}" r="4" stroke="#e8f6ff" stroke-width="1.5" fill="${color}"/>
      ${[0, 1, 2].map((i) => `<text x="${x((n * i) / 2)}" y="83" font-size="11" fill="#b2c3d1" text-anchor="${['start', 'middle', 'end'][i]}">${stamp(Math.round((i * n) / 2))}</text>`).join('')}`;
    }
    function time(next) {
      minute = Math.round(Math.max(0, Math.min(n, next)));
      drawClock();
    }
    function stop() {
      if (playing) {
        button(playing).innerHTML = icon('play', 16);
        button(playing).setAttribute('aria-label', button(playing).title);
        pressed(playing, false);
      }
      playing = '';
      clearInterval(timer);
    }
    function play(name) {
      const resume = playing !== name;
      stop();
      if (!resume) return;
      playing = name;
      pressed(name, true);
      button(name).innerHTML = icon('pause', 16);
      button(name).setAttribute('aria-label', t('일시 정지', 'Pause'));
      if (name === 'clock' && minute === n) time(0);
      if (name === 'sweep' && Number($('mm').value) >= 94) offset(-150);
      const theta = Math.asin((+$('angle').value - 6.5) / 34.5);
      const start = performance.now();
      timer = setInterval(
        () => {
          if (disposed || document.hidden) {
            stop();
            return;
          }
          if (name === 'clock') {
            time(minute + Math.max(1, Math.round(n / 230)));
            if (minute >= n) stop();
          } else if (name === 'sweep') {
            offset(Math.min(94, Number($('mm').value) + 2));
            if (Number($('mm').value) >= 94) stop();
          } else angle(Math.round(6.5 + 34.5 * Math.sin(theta + (performance.now() - start) * 0.00188)));
        },
        name === 'clock' ? 80 : name === 'sweep' ? 130 : stage.info().software ? 78 : 34,
      );
    }
    $('tick').max = String(run.n);
    text('span', stamp(0) + ' – ' + stamp(run.n));
    for (const [index, e] of events.entries()) {
      const row = document.createElement('button');
      const time = document.createElement('span'),
        desc = document.createElement('span');
      row.type = 'button';
      row.dataset.wx = 'at-' + index;
      time.textContent = stamp(e.kind === 'sleep' ? 0 : e.at);
      desc.textContent = l.eventName(e.kind) + ' · ' + l.eventLine(e);
      row.append(time, desc);
      $('schedule').append(row);
    }
    if (!events.length) text('schedule', t('일정이 비어 있습니다.', 'No events on this timeline.'));
    on(root, 'click', (e) => {
      const b = e.target.closest('[data-wx]');
      if (!b) return;
      const [key, x] = b.dataset.wx.split('-');
      if (key === 'scene') changeMode(x);
      if (key === 'layer') changeLayer(x);
      if (key === 'zoom') stage.zoom(x === 'in' ? 1.22 : 1 / 1.22);
      if (key === 'reset') {
        stage.reset();
        pressed('wide', false);
      }
      if (key === 'axial') stage.set({ yaw: -Math.PI / 2, pitch: 0, zoom: 1.32 });
      if (key === 'wide') {
        const wide = !stage.info().wide;
        pressed('wide', wide);
        stage.set({ wide, zoom: 1 });
      }
      if (key === 'pick') {
        metric = x;
        drawClock();
      }
      if (['sweep', 'clock', 'bend'].includes(key)) play(key);
      if (key === 'to') {
        stop();
        offset(x === 'arm' ? -106 : x === 'origin' ? 0 : 42);
      }
      if (key === 'now') {
        stop();
        time(st.minute);
      }
      if (key === 'at') {
        stop();
        time(events[+x].at);
      }
    });
    on($('chart'), 'click', (e) => {
      const box = $('chart').getBoundingClientRect();
      stop();
      time(((e.clientX - box.left - 4) * n) / Math.max(1, box.width - 8));
    });
    on($('model'), 'dblclick', () => pressed('wide', false));
    on($('list'), 'change', () => {
      stop();
      stage.select(Number($('list').value));
    });
    on($('tick'), 'input', () => {
      stop();
      time(+$('tick').value);
    });
    on($('angle'), 'input', () => {
      stop();
      angle(+$('angle').value);
    });
    on($('mm'), 'input', () => {
      stop();
      offset(+$('mm').value);
    });
    const size = new ResizeObserver(() => {
      if (!disposed) drawClock();
    });
    size.observe($('chart'));
    angle(13);
    if (Number.isFinite(request.offset)) $('mm').value = String(request.offset);
    changeMode(modes.includes(request.scene) ? request.scene : 'watch');
    changeLayer(active === 'bare' ? 'vessels' : 'mix');
    drawClock();
    return {
      minute: () => minute,
      dispose() {
        disposed = true;
        controller.abort();
        stop();
        size.disconnect();
        stage.dispose();
      },
    };
  }
  S.WristExplorer = Object.freeze({ title, markup, create });
})(globalThis.HWMStudio);
