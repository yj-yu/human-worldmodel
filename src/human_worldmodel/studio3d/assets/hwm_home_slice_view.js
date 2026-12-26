/* Control a slice in trunk coordinates, independently of the room camera. */
(function (S) {
  'use strict';
  const R = S.HomeSlice,
    P = S.HomeSliceRender,
    H = S.HomeSection;
  function markup(t) {
    const btn = (k, label, pressed = '') =>
      `<button data-sl="${k}" type="button" ${pressed}>${label}</button>`;
    return `<div id="hm-slice-tools">
 <div class="sl-tabs" role="group" aria-label="${t('고정 단면 방향', 'Body plane')}">
  ${[t('가로', 'Axial'), t('정면', 'Coronal'), t('옆면', 'Sagittal')].map((s, j) => btn(['axial', 'coronal', 'sagittal'][j], s)).join('')}
  ${btn('flip', t('반대쪽', 'Flip'))}
 </div>
 <div class="sl-map">
  <canvas id="hm-slice-map" tabindex="0" aria-label="${t('몸 기준 단면도. 눌러 선택하고 위아래 키로 절단면을 이동하세요.', 'Trunk section. Tap a part or move the slice with the up and down keys.')}"></canvas>
  <div>${btn('fit', t('확대', 'Focus'))}</div>
 </div>
 <div id="hm-slice-metrics">
  <span><small id="hm-slice-title">${t('모형 면적', 'Model area')}</small><b id="hm-slice-area"></b></span>
  <span><small>${t('윤곽 길이', 'Outline')}</small><b id="hm-slice-length"></b></span>
 </div>
 <label><span>${t('위치', 'Offset')}</span><input id="hm-slice-level" type="range" step="1"><output for="hm-slice-level" id="hm-slice-mm"></output></label>
 <label><span>${t('기울기', 'Tilt')}</span><input id="hm-slice-angle" type="range" min="-60" max="60" step="1" value="0"><output for="hm-slice-angle" id="hm-slice-deg"></output></label>
 ${S.HomeLumenView.markup(t)}
 <div class="sl-row">${btn('center', t('중심으로', 'Center'))}${btn('face', t('단면 보기', 'Face cut'))}${btn('csv', 'CSV')}</div>
 <p id="hm-slice-msg"></p>
 <details><summary>${t('방향과 측정 기준', 'Axes and measurements')}</summary>
 <p>${t('인물 몸통의 기준점에서 절단면까지의 부호 있는 거리입니다. 가로는 머리, 정면은 앞, 옆면은 인물 왼쪽이 양수입니다. 위아래 표지는 기울이기 전 방향입니다.', 'Signed plane offset from a fixed trunk origin. Positive points toward the head for axial, front for coronal and subject left for sagittal. Labels refer to the axes before tilt.')}</p>
 <p>${t('윤곽을 눌러 고르세요. 닫힌 모형의 내부만 채우고 겹친 윤곽은 짝수·홀수 규칙으로 구분합니다. 잘린 단면의 무늬는 표현용입니다. 개인의 영상이나 실제 조직량을 나타내지 않습니다.', 'Tap a contour. Fill is restricted to closed sections, with even–odd nesting. Texture is illustrative. Measurements describe the mesh, not a personal scan or actual tissue mass.')}</p>
 <p>${t('방광에서 황색은 벽, 청록은 소변입니다. 그래프는 위치별 단면적입니다. 밝은 쪽과 어두운 쪽은 절단면으로 나눈 두 부분의 부피와 추정 포도당량을 뜻합니다. 농도가 균일하다고 가정합니다. 화면에서 숨겨도 배출량은 변하지 않습니다.', 'In the bladder, amber is wall and teal is urine. The graph shows area by depth. The bright and shaded sides show the two volumes and estimated glucose masses assuming uniform concentration. Hiding a side leaves the amount voided unchanged.')}</p>
 </details>
 </div>`;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const names = ['sagittal', 'axial', 'coronal'];
  const number = (v, unit) =>
    v === null ? '—' : (v !== 0 && v < 0.01 ? '<0.01' : v.toFixed(v < 10 ? 2 : 1)) + ' ' + unit;
  function start(mode, selected = 0, axis = 1, group) {
    const q = { axis, tilt: 0, offset: 0, reverse: false, fit: false, group };
    center({ mode, selected, slice: q });
    return q;
  }
  function pivot(state) {
    const p = state.selected && H.center(state.mode, state.selected, state.refined);
    if (!p && state.slice.group) {
      const { axis, group } = state.slice;
      // In a paired organ a mid-sagittal cut can fall in the gap.
      const boxes = Array.from(H.anatomy().bounds[group].values()).filter(
        (b) => axis !== 0 || group === 3 || b.lo[0] + b.hi[0] > 0,
      );
      return [0, 1, 2].map(
        (j) =>
          (Math.min(...boxes.map((b) => b.lo[j])) + Math.max(...boxes.map((b) => b.hi[j]))) * 500 -
          (j === 1 ? H.anchor * 1000 : 0),
      );
    }
    return p ? [-p[0] * 1000, p[1] * 1000, -p[2] * 1000] : [0, [389, 390, 358, 245, -30][state.mode], 0];
  }
  function center(state) {
    const q = state.slice;
    q.pivot = null;
    const p = pivot(state);
    q.offset = Math.round(R.axes(q.axis, q.tilt).n.reduce((s, v, j) => s + v * p[j], 0));
  }
  function aim(state) {
    const { axis, tilt, reverse } = state.slice;
    const sign = reverse ? -1 : 1;
    const theta = (tilt * Math.PI) / 180;
    if (axis === 1) {
      state.azimuth = (tilt * sign < -20 ? Math.PI : 0) - 0.13;
      state.tilt = sign > 0 ? 0.47 - Math.abs(theta) * 0.26 : -0.68;
    } else {
      state.azimuth = (axis === 0 ? -1.52 : 0) + (reverse ? Math.PI : 0);
      state.tilt = clamp(theta * sign * 0.7 + 0.08, -0.59, 0.76);
    }
  }
  function create({ panel, t, signal, state, choose, redraw, interactive, save }) {
    const el = (k) => panel.querySelector('#hm-slice-' + k);
    const btn = (k) => panel.querySelector('[data-sl="' + k + '"]');
    const tools = el('tools'),
      canvas = el('map'),
      level = el('level'),
      angle = el('angle');
    const calculator = R.create();
    let latest,
      chart,
      scope,
      time = 0;
    const lumen = S.HomeLumenView.create(
      panel,
      t,
      signal,
      (offset) => {
        if (!state.slice) return;
        state.slice.pivot = null;
        state.slice.offset = offset;
        advance(true);
      },
      save,
    );
    function clear() {
      lumen.clear();
      latest = chart = scope = null;
      calculator.clear();
    }
    function sync() {
      const enabled = !!state.slice && state.mode < 5;
      panel.dataset.slice = String(enabled);
      btn('toggle').hidden = state.mode >= 5;
      btn('toggle').setAttribute('aria-pressed', String(enabled));
      btn('toggle').textContent = enabled ? t('단면 닫기', 'Close plane') : t('고정 단면', 'Fixed plane');
      tools.hidden = !enabled;
      if (!enabled) {
        delete panel.dataset.plane;
        clear();
        return;
      }
      const q = state.slice;
      scope = R.support(state, R.axes(q.axis, q.tilt));
      const [a, b] = scope[2];
      const extra = 6;
      level.min = String(Math.floor(a) - extra);
      level.max = String(Math.ceil(b) + extra);
      q.offset = clamp(q.offset, +level.min, +level.max);
      level.value = String(q.offset);
      angle.value = String(q.tilt);
      el('mm').textContent = q.offset + ' mm';
      el('deg').textContent = q.tilt + '°';
      level.setAttribute('aria-valuetext', q.offset + ' mm');
      angle.setAttribute('aria-valuetext', q.tilt + '°');
      for (const [i, k] of names.entries()) btn(k).setAttribute('aria-pressed', String(q.axis === i));
      btn('flip').setAttribute('aria-pressed', String(q.reverse));
      btn('fit').hidden = !state.selected;
      btn('fit').setAttribute('aria-pressed', String(q.fit));
      btn('fit').textContent = q.fit ? t('전체', 'All') : t('확대', 'Focus');
      panel.dataset.plane = names[q.axis];
    }
    function advance(fast = false) {
      latest = chart = null;
      sync();
      (fast ? interactive : redraw)();
    }
    function toggle() {
      if (state.slice) {
        const before = state.slice.before;
        state.slice = null;
        if (before) {
          state.azimuth = before.azimuth;
          state.tilt = before.tilt;
          state.peel = before.peel;
          if (state.selected === before.selected && !state.solo) state.opening = before.opening;
        }
      } else {
        const { azimuth, tilt, peel, selected, opening } = state;
        state.opening = state.peel = 0;
        state.slice = start(state.mode, state.selected);
        state.slice.before = { azimuth, tilt, peel, selected, opening };
        aim(state);
      }
    }
    function update(current) {
      if (!current.slice || current.mode >= 5) return;
      const cutaway = calculator.cut(current);
      current.cutaway = cutaway;
      lumen.update(current, cutaway.frame, time);
      if (
        latest?.mesh === cutaway &&
        canvas.clientWidth === chart?.w &&
        canvas.clientHeight === chart?.h &&
        latest.fit === current.slice.fit
      ) {
        latest.current = current;
        return;
      }
      latest = { mesh: cutaway, current, fit: current.slice.fit };
      paint();
    }
    function paint() {
      if (!latest || tools.hidden || panel.hidden) return;
      const { mesh, current } = latest;
      const { parts, frame } = mesh,
        id = current.selected;
      const part = parts.get(id);
      const focus = (current.slice.fit || current.solo) && id;
      const range = (focus && R.support(current, frame, id)) || scope;
      if (!range) return;
      chart = P.draw(canvas, current, mesh, range, t);
      el('title').textContent =
        id === S.HomeLumen.id() ? t('외곽 면적', 'Outer area') : t('모형 면적', 'Model area');
      el('area').textContent = number(part?.area ?? null, 'mm²');
      el('length').textContent = number(part?.length ?? null, 'mm');
      const shown = S.PathwayMesh.pose(current.volume).shown;
      const msg =
        (current.mode === 4 || current.mode === 0) && current.volume !== shown
          ? t(`방광 형상은 ${shown} mL에서 고정됩니다.`, `Bladder shape limited to ${shown} mL.`)
          : !id
            ? t('윤곽을 누르면 구조별 수치가 보입니다.', 'Tap a contour for measurements.')
            : !part
              ? t('선택한 구조가 이 단면을 지나지 않습니다.', 'The selected part misses this plane.')
              : part.issue === 'branch'
                ? t(
                    '분기한 윤곽 · 선분 길이 합계만 표시합니다.',
                    'Branched contour. Sum of segment lengths only.',
                  )
                : part.issue
                  ? t('열린 윤곽은 길이만 표시합니다.', 'Open contour. Showing length only.')
                  : part.crossings
                    ? t('교차한 윤곽에 짝수·홀수 규칙 적용', 'Crossing contours use even–odd fill')
                    : t('몸통 기준 단면 · 모형 수치', 'Body-fixed plane · model values');
      el('msg').textContent = msg;
      btn('csv').disabled = !parts.size;
      canvas.dataset.shapes = String(parts.size);
      canvas.dataset.plane = names[frame.axis];
      canvas.dataset.removed = frame.reverse ? 'negative' : 'positive';
      canvas.dataset.part = id ? S.Body.anatomy().byId[id].key : '';
      canvas.dataset.offset = String(frame.offset);
      canvas.dataset.tilt = String(frame.tilt);
      canvas.dataset.area = part?.area?.toFixed(5) ?? '';
      canvas.dataset.triangles = String(mesh.cap.length / 36);
    }
    const resize = new ResizeObserver(paint);
    resize.observe(canvas);
    signal.addEventListener(
      'abort',
      () => {
        resize.disconnect();
        clear();
      },
      { once: true },
    );
    level.addEventListener(
      'input',
      () => {
        if (!state.slice) return;
        state.slice.pivot = null;
        state.slice.offset = level.valueAsNumber;
        advance(true);
      },
      { signal },
    );
    angle.addEventListener(
      'input',
      () => {
        const q = state.slice;
        if (!q) return;
        // Pivot on the currently displayed section near the organ center.
        const old = R.pose(state);
        const p = pivot(state),
          d = p.reduce((a, v, i) => a + v * old.n[i], -q.offset);
        if (!q.pivot || q.pivot.id !== state.selected)
          q.pivot = { id: state.selected, pos: p.map((x, i) => x - old.n[i] * d) };
        const anchor = q.pivot.pos;
        q.tilt = angle.valueAsNumber;
        q.offset = Math.round(R.axes(q.axis, q.tilt).n.reduce((a, v, i) => a + v * anchor[i], 0));
        advance(true);
      },
      { signal },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (!state.slice || !['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(e.key)) return;
        e.stopPropagation();
        e.preventDefault();
        state.slice.pivot = null;
        state.slice.offset +=
          (e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1);
        advance(e.repeat);
      },
      { signal },
    );
    canvas.addEventListener(
      'click',
      (e) => {
        if (!latest || !chart) return;
        const r = canvas.getBoundingClientRect();
        const id = P.pick(chart, latest.mesh, e.clientX - r.left, e.clientY - r.top);
        if (id) {
          choose(id);
          advance();
        }
      },
      { signal },
    );
    tools.addEventListener(
      'click',
      (e) => {
        const k = e.target.closest('[data-sl]')?.dataset.sl;
        const q = state.slice;
        if (!k || !q) return;
        if (k === 'csv') {
          if (latest && latest.mesh.parts.size)
            save(
              new Blob([P.csv(latest.current, latest.mesh, time)], { type: 'text/csv;charset=utf-8' }),
              'home-section-' + names[q.axis] + '.csv',
            );
          return;
        }
        if (names.includes(k)) {
          q.axis = names.indexOf(k);
          q.tilt = 0;
          q.reverse = false;
          center(state);
          aim(state);
        } else if (k === 'flip') {
          q.reverse = !q.reverse;
          aim(state);
        } else if (k === 'center') center(state);
        else if (k === 'face') aim(state);
        else if (k === 'fit') q.fit = !q.fit;
        else return;
        advance();
      },
      { signal },
    );
    return {
      toggle,
      sync,
      clear,
      snapshot(current, at) {
        time = at;
        update(current);
      },
    };
  }
  S.HomeSliceView = Object.freeze({ markup, start, aim, center, create });
})(globalThis.HWMStudio);
