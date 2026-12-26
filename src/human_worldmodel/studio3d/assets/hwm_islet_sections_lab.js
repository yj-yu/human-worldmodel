(function (S) {
  'use strict';
  const Q = S.IsletSections,
    R = S.IsletSectionsRender,
    V = S.WorldView;
  const btn = (key, label, body = label) =>
    `<button data-iq="${key}" type="button" aria-label="${label}" title="${label}">${body}</button>`;
  function toolbar(t) {
    return `<div id="iq-tools">
     <div class="ch-pills" role="group" aria-label="${t('표본 보기', 'Tissue view')}">
      ${btn('volume', t('3D 레이어', '3D layers'))}
      ${btn('sections', t('직교 단면', 'Orthogonal sections'))}
      ${btn('curve', t('경로 단면', 'Trace sections'))}
      ${btn('network', t('연결 3D', 'Network'))}
      <button type="button" data-is="local" aria-pressed="false" hidden>${t('국소 3D', 'Local 3D')}</button>
     </div>
     ${btn('csv', t('지점 측정값 CSV', 'Probe readings CSV'), V.icon('data', 14) + ' CSV')}
    </div>`;
  }
  function markup(t) {
    const names = [
      t('콜라겐 IV', 'Collagen IV'),
      t('글루카곤', 'Glucagon'),
      t('평활근 액틴', 'Smooth muscle actin'),
      t('혈관 경로', 'Traced vessels'),
    ];
    return `${S.IsletNetwork.markup(t)}<div id="iq-scan">
     <div class="ch-line iq-spread">
       <h3 id="iq-heading">${t('세 방향 단면', 'Three views')}</h3>
       ${S.IsletTraceView.buttons(t)}
       ${S.IsletResolution.markup(t)}
       <div class="ch-pills iq-zooms" role="group" aria-label="${t('단면 확대', 'Section zoom')}">${[1, 2, 4, 8].map((k) => btn('zoom' + k, k + '×')).join('')}</div>
       ${btn('center', t('지점을 가운데로', 'Recenter on probe'), V.icon('targets', 16))}
       ${btn('reset', t('단면 초기화', 'Reset sections'), V.icon('reset', 15))}
     </div>
     ${S.IsletResolution.message(t)}
     <p id="iq-warning" role="status" hidden>${t('단면 번호 또는 레이어를 읽을 수 없어 기본 보기를 열었습니다. “이자섬 33번 단면 글루카곤만”과 같이 1~68번 중에서 고르세요.', 'Starting view shown. Use plane 1–68 and a single stain, for example “islet section 33 glucagon”.')}</p>
     ${S.IsletTraceView.viewer(t)}
     <canvas id="iq-field" tabindex="0" aria-label="${t('직교 단면. 방향키로 좌우와 위아래, PageUp과 PageDown으로 깊이 이동. Enter로 기준점을 설정하거나 해제합니다.', 'Orthogonal sections. Use arrows for X and Y, Page Up and Page Down for Z, Enter to set or clear the anchor.')}"></canvas>
     <div class="iq-legend"><span>${t('단면을 누르거나 끌어 이동', 'Click or drag in a section')}</span>
      <span>○ ${t('선택 지점', 'Probe')}</span>
      <span id="iq-pin-label">○ ${t('기준점', 'Anchor')}</span>
      <span id="iq-line-label">◇ ${t('가까운 중심선', 'Nearest trace')}</span>
     </div>
    </div>
    <div id="iq-info" class="ch-aside">
      ${S.IsletTraceView.controls(t)}
      <div class="ch-line iq-row iq-probe"><h3>${t('선택 지점', 'Probe')}</h3><span id="iq-pitch"></span></div>
      <div class="iq-coords">${R.axes.map((key, i) => `<label for="iq-${key}"><b>${key}</b><input id="iq-${key}" type="range" min="0" step="1" data-iq-axis="${i}"><output for="iq-${key}" id="iq-pos${i}"></output></label>`).join('')}</div>
      <div class="iq-dist">
       <div>
        <button data-iq="trace" type="button"><i>◇</i> ${t('혈관 중심선까지', 'To centerline')}</button>
        <strong id="iq-distance"></strong>
        <span id="iq-path"></span>
       </div>
       <div>
        ${btn('pin', t('기준점 고정', 'Set anchor'))}
        <strong id="iq-ruler"></strong>
        <span id="iq-delta"></span>
       </div>
      </div>
      <div class="ch-line iq-row"><h4>${t('표시 신호', 'Display values')}</h4><span>0 – 255</span></div>
      <div class="iq-channels">${names.map((name, c) => `<button type="button" style="--iq-c:${R.colors[c]}" data-iq="signal${c}"><i></i><span>${name}</span><b id="iq-s${c}"></b></button>`).join('')}</div>
      <label class="iq-gain" for="iq-light">${t('단면 밝기', 'Section light')}<input id="iq-light" type="range" min="0.5" max="4" step="0.1"><output id="iq-gain" for="iq-light"></output></label>
      ${S.IsletTraceView.notes(t)}
      <p id="iq-note">${t('고정 표본의 구조를 측정합니다. 중심선은 연구자가 표시한 경로입니다. 밝기로 혈중 농도나 혈류를 알 수 없습니다.', 'A fixed field with annotated vessel paths. Brightness gives no concentration or flow measurement.')}</p>
      <details><summary>${t('측정 방법과 출처', 'Method and source')}</summary>
       <p>${t('각 단면은 한 줄 또는 한 층입니다. 세 뷰 모두 가로와 세로의 물리적 축척이 같습니다. 좌표는 표본 앞면 왼쪽 위에서 잰 각 칸의 중심입니다. 단면의 밝기와 레이어는 표시만 바꿉니다.', 'Single rows or planes at the same physical scale. Bin centers are measured from the upper left front corner. Exposure and layer visibility change only the display.')}</p>
       <p>${t('◇는 가장 가까운 혈관 중심선상의 점을 각 단면에 투영해 표시합니다. 그 점과 기준점은 다른 깊이에 있을 수 있습니다. 거리는 3차원 직선 거리입니다. 혈관 경로 레이어는 경로 폭을 반영한 표시용 격자입니다.', 'The diamond projects the nearest point along a traced centerline. It and the anchor can be off the slice. Distances are straight lines in 3D. The vessel layer shows rasterized coverage including trace widths.')}</p>
       <p>Campbell-Thompson et al. · SPARC 43 v5 · 10.26275/fcrd-lbid · CC BY 4.0 · MBF Bioscience.<br>${t('공간 축소와 밝기 조정, 색 지정과 단면 재구성을 수행했습니다.', 'Spatial binning, intensity windowing, recoloring and orthogonal reslicing.')}</p>
      </details>
    </div>`;
  }
  function create(root, t, save, initial, notify) {
    const el = (id) => root.querySelector('#iq-' + id);
    const find = (id) => root.querySelector('[data-iq="' + id + '"]');
    const selected = (k, on) => find(k).setAttribute('aria-pressed', String(!!on));
    const surface = el('field');
    const state = {
      grid: Q.grid,
      probe: null,
      channels: [1, 1, 1, 0],
      anchor: null,
      showTrace: true,
      gain: 1.8,
    };
    let enabled = !!initial,
      curved = !!initial?.trace,
      firstTrace = initial?.trace,
      networked = !!initial?.network,
      firstNetwork = initial?.network,
      active = false,
      disposed = false;
    let zoom = 2,
      focus,
      layout,
      paint,
      drag,
      raf = 0;
    const home = [183, 174, 23];
    const path = S.IsletTraceView.create(root, t, save, state, refresh, (k) => {
      const button = find('signal' + k);
      if (!button.disabled) button.click();
    });
    const network = S.IsletNetwork.create(root, t, save, state, refresh, (trace) => {
      firstTrace = trace;
      action('curve');
    });
    const resolution = S.IsletResolution.create(root, t, (grid) => {
      drag = null;
      state.grid = grid;
      state.probe = Q.read(Q.locate(state.probe.site, grid), grid);
      refresh();
    });
    const um = (x) => x.toFixed(1) + ' µm';
    const same = (a, b) => a?.length === b.length && a.every((x, k) => x === b[k]);
    function update() {
      if (networked) {
        network.update();
        root.querySelector('[data-is="local"]').hidden = true;
        return;
      }
      if (curved) path.update();
      const { probe, anchor, channels, gain, showTrace, grid } = state;
      const { site, cell, trace, samples, widths } = probe;
      surface.dataset.cell = cell.join(',');
      surface.dataset.sampling = probe.sampling;
      const local = root.querySelector('[data-is="local"]');
      local.hidden = !grid.native;
      local.disabled = !!state.curve && !state.curve.samples;
      surface.dataset.zoom = String(zoom);
      for (const k of [1, 2, 4, 8]) selected('zoom' + k, zoom === k);
      el('pitch').textContent = widths.map((x) => x.toFixed(2)).join(' × ') + ' µm';
      for (const [k, axis] of R.axes.entries()) {
        const range = el(axis);
        range.max = grid.size[k] - 1;
        range.value = cell[k];
        const label = um(site[k]);
        range.setAttribute('aria-valuetext', label);
        el('pos' + k).textContent = label;
      }
      el('distance').textContent = um(trace.distance);
      el('path').textContent =
        t('경로 ', 'Path ') + trace.path + ' · ' + t('구간 ', 'Segment ') + trace.segment;
      selected('trace', showTrace);
      el('line-label').hidden = !showTrace;
      const pin = find('pin');
      pin.title =
        pin.textContent =
        pin.ariaLabel =
          anchor ? t('기준점 해제', 'Clear anchor') : t('기준점 고정', 'Set anchor');
      selected('pin', !!anchor);
      el('pin-label').hidden = !anchor;
      el('ruler').textContent = anchor ? um(Q.length(anchor.site, site)) : '—';
      el('delta').textContent = anchor
        ? t('두 지점의 거리', 'Point to point')
        : t('두 지점 비교', 'Compare points');
      const last = channels.reduce((a, b) => a + b, 0) === 1;
      channels.forEach((on, k) => {
        selected('signal' + k, on);
        find('signal' + k).disabled = !!(last && on);
        el('s' + k).textContent = state.curve
          ? (state.curve.samples?.[k].toFixed(k === 3 ? 0 : 1) ?? '—')
          : String(samples[k]);
      });
      el('light').value = gain;
      el('gain').textContent = gain.toFixed(1) + '×';
    }
    function render() {
      raf = 0;
      if (disposed || !active || networked) return;
      if (curved) return path.render();
      if (!surface.clientWidth) return;
      if (!paint) paint = R.renderer(surface);
      layout = Q.layout(surface.clientWidth, focus, zoom);
      paint.draw(layout, state);
    }
    function draw() {
      if (!raf && active && !disposed) raf = requestAnimationFrame(render);
    }
    function refresh(redraw = false) {
      if (!active) return;
      update();
      draw();
      notify(state, redraw);
    }
    function move(cell, recenter = false) {
      if (!same(state.probe?.cell, cell)) state.probe = Q.read(cell, state.grid);
      if (
        recenter ||
        !focus ||
        (layout &&
          state.probe.site.some(
            (value, i) => value < layout.start[i] || value > layout.start[i] + layout.lengths[i],
          ))
      ) {
        focus = state.probe.site.slice();
      }
      refresh();
    }
    function place(site) {
      if (networked) return network.place(site);
      if (curved) return path.place(site);
      move(Q.locate(site, state.grid), true);
    }
    function show(full, v, selection) {
      active = enabled && full;
      drag = null;
      root.dataset.sections = String(active);
      root.dataset.network = String(active && networked);
      selected('network', enabled && networked);
      selected('sections', enabled && !curved && !networked);
      if (!active || !networked) network.close();
      selected('curve', enabled && curved);
      selected('volume', !enabled);
      root.dataset.curve = String(active && curved);
      if (!active || !curved) {
        path.close();
        root.querySelector('[data-is="local"]').disabled = false;
      }
      const csv = find('csv');
      csv.hidden = !active;
      csv.title = networked
        ? t('연결한 경로 CSV', 'Network route CSV')
        : curved
          ? t('경로와 선택점 CSV', 'Trace and cursor CSV')
          : t('지점 측정값 CSV', 'Probe readings CSV');
      csv.setAttribute('aria-label', csv.title);
      el('heading').textContent = curved
        ? t('중심선 탐색', 'Follow a trace')
        : t('세 방향 단면', 'Three views');
      if (!active) {
        resolution.stop();
        return;
      }
      const cell = selection
        ? Q.locate(selection.site, state.grid)
        : state.probe?.cell.slice() || home.slice();
      if (v.slab && !selection) cell[2] = v.depth;
      state.channels = v.channels.slice();
      if (!state.probe && initial) {
        if (initial.plane) cell[2] = initial.plane - 1;
        if (Number.isInteger(initial.channel))
          state.channels = state.channels.map((_, i) => Number(i === initial.channel));
        el('warning').hidden = !initial.invalid;
        if (initial.invalidTrace)
          el('warning').textContent = t(
            '경로는 1~285번 중 길이가 0인 145번을 제외하고 선택하세요. 예시 입력은 “이자섬 경로 232 25%”입니다.',
            'Choose trace 1–285 except 145, which has zero length. Try “islet trace 232 25%”.',
          );
      }
      state.probe = Q.read(cell, state.grid);
      if (networked) {
        network.enter(firstNetwork);
        firstNetwork = null;
      }
      if (curved) {
        path.open(firstTrace);
        firstTrace = null;
      }
      focus = state.probe.site.slice();
      refresh(true);
    }
    function action(k) {
      if (k === 'volume' || k === 'sections' || k === 'curve' || k === 'network') {
        if (k === 'network' && state.curve) {
          const { line, f } = state.curve;
          firstNetwork = { a: line.path, from: Math.min(100, (100 * f.d) / line.length), local: true };
        }
        networked = k === 'network';
        enabled = k !== 'volume';
        curved = k === 'curve';
        notify(null, true);
        return;
      }
      if (!active) return;
      if (k === 'csv') {
        if (networked) return network.csv();
        if (curved) return path.csv();
        save(
          new Blob([Q.csv(state.probe, state.anchor)], { type: 'text/csv;charset=utf-8' }),
          'islet-probe.csv',
        );
        return;
      }
      let redraw = false;
      if (k === 'pin') state.anchor = state.anchor ? null : state.probe;
      if (k === 'trace') state.showTrace = !state.showTrace;
      if (k.startsWith('signal')) {
        const i = +k.at(-1);
        state.channels[i] = 1 - state.channels[i];
        redraw = true;
      }
      if (k === 'reset') {
        el('warning').hidden = true;
        zoom = 2;
        state.probe = Q.read(Q.locate(Q.position(home), state.grid), state.grid);
        state.channels = [1, 1, 1, 0];
        state.anchor = null;
        state.showTrace = true;
        state.gain = 1.8;
        redraw = true;
      }
      if (k.startsWith('zoom')) zoom = +k.at(-1);
      if (k.startsWith('zoom') || k === 'reset' || k === 'center') focus = state.probe.site.slice();
      refresh(redraw);
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-iq]')?.dataset.iq;
      if (key) action(key);
    });
    el('light').addEventListener('input', (e) => {
      state.gain = e.target.valueAsNumber;
      refresh();
    });
    root.querySelectorAll('[data-iq-axis]').forEach((input) =>
      input.addEventListener('input', () => {
        const cell = state.probe.cell.slice();
        cell[+input.dataset.iqAxis] = input.valueAsNumber;
        move(cell);
      }),
    );
    const xy = (e) => {
      const b = surface.getBoundingClientRect();
      return [((e.clientX - b.left) * layout.size) / b.width, ((e.clientY - b.top) * layout.size) / b.height];
    };
    function probeAt(e) {
      if (!layout || drag?.id !== e.pointerId) return;
      const [x, y] = xy(e);
      const cell = drag.view.pick(drag.pane, x, y, state.probe.cell, state.grid);
      if (!same(cell, state.probe.cell)) move(cell);
    }
    surface.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !active || drag || !layout) return;
      const pane = layout.at(...xy(e));
      if (!pane) return;
      surface.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, pane, view: layout };
      probeAt(e);
    });
    surface.addEventListener('pointermove', probeAt);
    for (const event of ['pointercancel', 'pointerup', 'lostpointercapture'])
      surface.addEventListener(event, (e) => {
        if (drag?.id !== e.pointerId) return;
        if (e.type === 'pointerup') probeAt(e);
        drag = null;
      });
    surface.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !active) return;
      const dir = {
        ArrowUp: [1, -1],
        ArrowDown: [1, 1],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
        PageUp: [2, -1],
        PageDown: [2, 1],
      }[e.key];
      if (dir) {
        const [i, delta] = dir,
          cell = state.probe.cell.slice();
        cell[i] = Math.min(state.grid.size[i] - 1, Math.max(0, cell[i] + (e.shiftKey ? 10 : 1) * delta));
        move(cell);
      } else if (e.key === 'Enter') action('pin');
      else if (e.key === '0') action('reset');
      else if (['+', '=', '-'].includes(e.key))
        action('zoom' + Math.min(8, Math.max(1, zoom * (e.key === '-' ? 0.5 : 2))));
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const resize = new ResizeObserver(draw);
    resize.observe(surface);
    resize.observe(path.surface);
    return {
      show,
      place,
      enable() {
        enabled = true;
        networked = false;
        curved = false;
      },
      current: () => state,
      local() {
        enabled = false;
        show(false);
        selected('volume', false);
      },
      active: () => active,
      dispose() {
        disposed = true;
        network.dispose();
        resolution.stop();
        cancelAnimationFrame(raf);
        resize.disconnect();
      },
    };
  }
  S.IsletSectionsLab = Object.freeze({ toolbar, markup, create });
})(globalThis.HWMStudio);
