(function (S) {
  'use strict';
  const T = S.IsletTrace,
    R = S.IsletTraceRender,
    Q = S.IsletSections;
  function buttons(t) {
    return `<label id="it-scale">
     <select id="it-width" aria-label="${t('직각 단면의 폭', 'Cross section width')}">
       ${[24, 48, 96].map((n) => `<option value="${n}" ${n === 48 ? 'selected' : ''}>${n} µm</option>`).join('')}
     </select>
    </label>`;
  }
  const range = (k, title, min, max, step) => `<label class="it-slider" for="it-${k}">
    <span>${title}</span><input type="range" id="it-${k}" min="${min}" max="${max}" step="${step}">
    <output for="it-${k}" id="it-${k}-out"></output></label>`;
  function viewer(t) {
    return `<div id="it-scan">
      <div class="it-row">
        <label for="it-line">${t('경로', 'Trace')}</label>
        <select id="it-line"></select>
        <button data-it="previous" type="button" aria-label="${t('이전 구간', 'Previous segment')}">‹</button>
        <span id="it-order"></span>
        <button data-it="next" type="button" aria-label="${t('다음 구간', 'Next segment')}">›</button>
        <button data-it="origin" type="button">${t('중심선', 'Center')}</button>
      </div>
      <canvas id="it-field" tabindex="0" aria-label="${t('위의 단면에서 지점을 고르거나 아래에서 경로를 따라 이동합니다. 좌우 방향키는 위치, 상하는 회전, Enter는 중심선입니다.', 'Pick on the upper section, or follow the curved path below. Left and right move, up and down rotate, Enter returns to the centerline.')}"></canvas>
      ${range('distance', t('경로 위치', 'Position'), 0, 10000, 1)}
      <p id="it-guide">${t('위에서 한 점을 짚거나 아래를 끌어 경로를 따라가세요.', 'Pick a point above or drag along the strip below.')}</p>
    </div>`;
  }
  function controls(t) {
    return `<div id="it-info">
      <div class="it-head"><h3>${t('경로 단면', 'Trace sections')}</h3>
        <button type="button" data-it="guide" aria-pressed="true">${t('주석', 'Guides')}</button>
        <button type="button" data-it="reset">${t('초기화', 'Reset')}</button>
      </div>
      <div class="ch-pills it-plane" role="group" aria-label="${t('단면 방향', 'Section orientation')}">
        <button type="button" data-it="normal">${t('구간 직각', 'Per segment')}</button>
        <button type="button" data-it="smooth">${t('연속 회전', 'Continuous')}</button>
      </div>
      ${range('angle', t('축 회전', 'Rotate'), 0, 359, 1)}
      <div class="it-stats">
        <div><span>${t('경로 길이', 'Arc length')}</span><strong id="it-length"></strong></div>
        <div><span>${t('양 끝 직선거리', 'End to end')}</span><strong id="it-chord"></strong></div>
        <div><span>${t('주석 지름', 'Label diameter')}</span><strong id="it-diameter"></strong></div>
      </div>
      <div class="it-locus"><span id="it-xyz"></span><span id="it-offset"></span></div>
      <p role="status" id="it-outside" hidden>${t('원본 범위 밖 · 빗금 영역에는 측정값이 없습니다.', 'Outside the field. Hatched areas have no readings.')}</p>
    </div>`;
  }
  function notes(t) {
    return `<div id="it-notes">
      <p>${t('고정 표본 한 곳입니다. 밝기는 보간한 표시값이며 혈중 농도나 혈류를 나타내지 않습니다.', 'One fixed field. Interpolated display levels do not measure blood concentrations or flow.')}</p>
      <details><summary>${t('경로 단면을 읽는 법', 'Reading these sections')}</summary>
       <p>${t('구간 직각은 현재 선분과 직각인 단면입니다. 연속 회전은 중심점을 유지하며 꺾이는 곳에서 단면 방향을 천천히 바꿉니다. 작은 세 장은 같은 단면의 염색별 신호입니다. 눌러서 겹친 화면의 레이어를 바꿀 수 있습니다. 점선 원의 지름은 기록된 주석값입니다.', 'Per segment cuts at right angles to the current segment. Continuous keeps the same center while tilting the plane between adjacent directions. The three smaller views separate its stains. Tap one to toggle its layer. The dashed circle uses the annotated diameter.')}</p>
       <p>${t('아래는 중심선을 따라 +U 방향으로 펼친 단면입니다. 왼쪽이 기록 시작점이고 세로축은 중심선에서 떨어진 거리입니다. 꺾임이 60°를 넘는 지점에 금색 표시가 있습니다. 휜 곳에서 단면이 겹치거나 건너뛸 수 있습니다.', 'The lower view follows the recorded line from the left. Its vertical axis is signed distance along U. Gold marks indicate turns over 60°. Adjacent sections can overlap or skip tissue at bends.')}</p>
       <p>${t('경로는 연구자가 그린 콜라겐 IV 주석입니다. 혈관 안쪽 경계나 흐르는 방향을 확정할 수 없습니다. 길이가 0인 145번은 제외했습니다.', 'These collagen IV annotations do not establish the lumen or direction of flow. Trace 145 has zero length and is excluded.')}</p>
       <p>${t('CSV에는 선택한 점과 0.5 µm 이하 간격의 경로 중심점들이 들어갑니다. 위치는 표본 왼쪽 위 앞면에서 잰 거리입니다.', 'CSV includes the cursor and centerline positions at intervals up to 0.5 µm from the front, top, left of the field.')}</p>
       <p>Campbell-Thompson et al. · SPARC 43 v5 · 10.26275/fcrd-lbid · CC BY 4.0 · MBF Bioscience. ${t('표시 범위 조절과 곡면 재구성', 'Windowed and reformatted.')}</p>
      </details>
    </div>`;
  }
  function create(root, t, save, state, change, toggle) {
    const el = (k) => root.querySelector('#it-' + k),
      btn = (k) => root.querySelector('[data-it="' + k + '"]');
    const surface = el('field'),
      select = el('line');
    const um = (x) => x.toFixed(1) + ' µm';
    let line,
      d,
      reader,
      g,
      paint,
      drag,
      ref,
      x = 0,
      y = 0,
      angle = 0,
      width = 48,
      guides = true,
      continuous = false;
    function selectTrace(id, at) {
      line = T.path(id);
      d = at;
      x = y = 0;
    }
    function nearest(hit) {
      const line = T.path(hit.path);
      selectTrace(hit.path, T.distance(line, hit));
    }
    function open(initial) {
      if (!select.options.length) {
        const options = [];
        for (const path of T.paths()) {
          const option = new Option(
            '№ ' + path.path + ' · ' + (path.length ? um(path.length) : t('길이 0 · 제외', 'zero length')),
            path.path,
          );
          option.disabled = !path.length;
          options.push(option);
        }
        select.append(...options);
      }
      if (initial) {
        const selected = T.path(initial.path);
        selectTrace(initial.path, initial.percent * selected.length * 0.01);
      } else if (!line || state.probe.cell.join('/') !== ref) nearest(state.probe.trace);
    }
    function place(site) {
      nearest(Q.nearest(site));
      change(true);
    }
    function update() {
      if (!line) open();
      if (reader?.grid !== state.grid) reader = T.sampler(state.grid);
      d = Math.max(0, Math.min(line.length, d));
      const f = T.frame(line, d, angle, continuous),
        site = T.point(f, x, y);
      const samples = reader.at(site);
      if (samples) {
        const cell = Q.locate(site, state.grid);
        if (!state.probe.cell.every((q, j) => q === cell[j])) state.probe = Q.read(cell, state.grid);
      }
      ref = state.probe.cell.join('/');
      state.curve = { line, reader, f, x, y, site, samples, width, guides };
      const index = line.parts.findIndex((p) => p.segment === f.segment);
      select.value = String(f.path);
      el('width').value = String(width);
      // Keep the XML segment ID in the CSV, including IDs skipped for
      // zero-length edges. The stepper counts navigable segments only.
      el('order').textContent = index + 1 + ' / ' + line.parts.length;
      el('order').title = t('원본 구간 ', 'Source segment ') + f.segment;
      btn('previous').disabled = index === 0;
      btn('next').disabled = index === line.parts.length - 1;
      btn('normal').setAttribute('aria-pressed', String(!continuous));
      btn('smooth').setAttribute('aria-pressed', String(continuous));
      surface.dataset.orientation = continuous ? 'continuous' : 'segment';
      btn('guide').setAttribute('aria-pressed', String(guides));
      el('angle').value = angle;
      el('angle-out').textContent = angle + '°';
      el('distance').value = Math.round((d * 10000) / line.length);
      el('distance-out').textContent = um(d);
      el('distance').setAttribute('aria-valuetext', um(d) + ' / ' + um(line.length));
      el('length').textContent = um(line.length);
      el('chord').textContent = um(line.chord);
      el('diameter').textContent = um(f.diameter);
      el('xyz').textContent = 'XYZ ' + site.map((z) => z.toFixed(1)).join(' · ') + ' µm';
      el('offset').textContent = 'UV ' + x.toFixed(1) + ' · ' + y.toFixed(1) + ' µm';
      el('outside').hidden = !!samples;
      surface.dataset.trace = String(f.path);
      surface.dataset.segment = String(f.segment);
      surface.dataset.arc = d.toFixed(6);
      surface.dataset.sampling = reader.grid.native ? 'native' : 'binned';
      surface.dataset.valid = String(!!samples);
    }
    function render() {
      if (!surface.clientWidth || !state.curve) return;
      if (!paint) paint = R.renderer(surface, t);
      g = R.layout(surface.clientWidth, width, line.length);
      paint.draw(g, state.curve, state.channels, state.gain, guides);
    }
    function act(k) {
      if (!state.curve) return;
      if (k === 'normal' || k === 'smooth') continuous = k === 'smooth';
      if (k === 'reset') {
        continuous = false;
        width = 48;
        angle = 0;
        guides = true;
        x = y = 0;
        d = line.length * 0.5;
      }
      if (k === 'origin') x = y = 0;
      if (k === 'guide') guides = !guides;
      if (k === 'previous' || k === 'next') {
        const i = line.parts.findIndex((p) => p.segment === state.curve.f.segment);
        const part = line.parts[i + (k === 'next' ? 1 : -1)];
        if (!part) return;
        d = part.start + 0.5 * part.size;
        x = y = 0;
      }
      change(k === 'reset');
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-it]')?.dataset.it;
      if (key) act(key);
    });
    select.addEventListener('change', () => {
      const id = Number(select.value);
      selectTrace(id, T.path(id).length / 2);
      change(true);
    });
    el('angle').addEventListener('input', (e) => {
      angle = e.target.valueAsNumber;
      change();
    });
    el('distance').addEventListener('input', (e) => {
      d = (line.length * e.target.valueAsNumber) / 10000;
      change();
    });
    el('width').addEventListener('change', (e) => {
      width = Number(e.target.value);
      if (Math.max(Math.abs(x), Math.abs(y)) > width * 0.5) x = y = 0;
      change();
    });
    function coords(e) {
      const box = surface.getBoundingClientRect();
      return [(g.size * (e.clientX - box.left)) / box.width, (g.height * (e.clientY - box.top)) / box.height];
    }
    function probe(e) {
      if (!drag || !state.curve || e.pointerId !== drag.id) return;
      const picked = g.pick(drag.where, ...coords(e));
      if (picked.d !== undefined) d = picked.d;
      x = picked.x;
      y = picked.y;
      change();
    }
    surface.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag || !g) return;
      const where = g.which(...coords(e));
      if (typeof where === 'number') {
        if (where >= 0) toggle(where);
        return;
      }
      surface.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, where };
      probe(e);
    });
    surface.addEventListener('pointermove', probe);
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'])
      surface.addEventListener(kind, (e) => {
        if (drag?.id !== e.pointerId) return;
        if (kind === 'pointerup') probe(e);
        drag = null;
      });
    surface.addEventListener('keydown', (e) => {
      if (!state.curve || e.altKey || e.ctrlKey || e.metaKey) return;
      if (['ArrowLeft', 'ArrowRight'].includes(e.key))
        d += (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 0.5);
      else if (['ArrowUp', 'ArrowDown'].includes(e.key))
        angle = (angle + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 15 : 1) + 360) % 360;
      else if (e.key === 'Home') d = 0;
      else if (e.key === 'End') d = line.length;
      else if (e.key === 'Enter') x = y = 0;
      else return;
      change();
      e.preventDefault();
      e.stopPropagation();
    });
    function csv() {
      save(
        new Blob([T.csv(line, reader, state.curve.f, x, y)], { type: 'text/csv;charset=utf-8' }),
        'islet-trace-' + line.path + '.csv',
      );
    }
    return {
      surface,
      open,
      update,
      render,
      place,
      csv,
      close() {
        drag = null;
        state.curve = null;
      },
    };
  }
  S.IsletTraceView = Object.freeze({ buttons, viewer, controls, notes, create });
})(globalThis.HWMStudio);
