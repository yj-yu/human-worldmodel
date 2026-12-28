/* Keep the illustrated duct separate from the projected fields of the
 * chamber study. Both work without WebGL, network requests or saved input. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const E = S.Eccrine,
    W = S.SweatBudget;
  const labels = [
    ['단면', 'Section'],
    ['땀구멍', 'Pore'],
    ['분비관', 'Duct'],
    ['분비부', 'Coil'],
  ];
  const layerNames = [
    ['피부', 'Skin'],
    ['혈관', 'Vessels'],
    ['땀샘만', 'Gland'],
  ];
  const desc = [
    ['회전은 드래그나 방향키, 확대는 +키', 'Drag or use arrows to turn. Press + to zoom.'],
    ['피부 표면으로 열리는 구멍', 'Opening at the skin surface'],
    ['표피에서 나선형으로 감긴 관', 'Spiral duct through the epidermis'],
    ['진피 아래쪽에서 땀을 만드는 부분', 'Secretory coil in the lower dermis'],
  ];
  const span = (n, a, b) => Math.max(a, Math.min(b, n));
  const num = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');
  function markup(t) {
    const key = (id, title, html) => btn('ht-g-' + id, title, html);
    return `<div id="wht-section" hidden>
      <div id="wht-micro">
       <canvas id="wht-skin" tabindex="0" aria-label="${t('에크린 땀샘 3D 단면. 드래그나 방향키로 회전, 더블클릭으로 초기화.', '3D eccrine gland. Drag or use arrows to rotate. Double click to reset.')}"></canvas>
       <svg id="wht-leaders" width="100%" height="100%" aria-hidden="true">${[1, 2, 3].map((i) => `<path id="wht-stem${i}" stroke="#c2f0eb" fill="none"/><circle id="wht-dot${i}" r="3" fill="#b7ffef" stroke="#143c49" stroke-width="1.2"/>`).join('')}</svg>
       ${labels
         .slice(1)
         .map((row, i) => key('detail' + (i + 1), t(...row) + ' · ' + t(...desc[i + 1]), t(...row)))
         .join('')}
       <span id="wht-bar"></span>
       <small id="wht-microtitle"></small>
      </div>
      <div id="wht-tissue">
        ${layerNames.map((row, i) => key('layer' + i, t(...row), t(...row))).join('')}
        ${key('reset', t('단면 회전과 확대 초기화', 'Reset rotation and magnification'), icon('focus', 14))}
      </div>
     </div>`;
  }
  function create(ui, buttons, t, st) {
    const c = ui.skin,
      ctx = c.getContext('2d');
    const study = S.PatchStudy.create(ui, buttons, t);
    let view = E.initial(),
      t0 = 0,
      drag = null,
      frame = null,
      image = null,
      previous = '',
      timer = 0,
      request = 0,
      last = '',
      rate = null,
      site = 3,
      region = '',
      lastSize = '';
    let heat = null,
      minutes = null;
    const show = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    const active = () => !ui.section.hidden && st.studyMode === 'thermal';
    const clean = () => {
      clearTimeout(timer);
      if (request) cancelAnimationFrame(request);
      request = timer = 0;
      heat = minutes = frame = image = rate = drag = null;
      study.toggle(false);
      previous = last = lastSize = '';
      view = E.initial();
      t0 = 0;
      c.removeAttribute('data-turn');
    };
    const key = (id) => buttons['g-' + id];
    function details(i) {
      view = { ...E.initial(), layer: view.layer, detail: view.detail === i ? 0 : i };
      if (view.detail === 1) view.pitch = 0.6;
      if (view.detail === 3) view.pitch = 0.13;
      draw();
    }
    function handle(k) {
      if (k === 'reset') view = E.initial();
      else if (k.startsWith('layer')) view.layer = +k.at(-1);
      else if (k.startsWith('detail')) {
        details(+k.at(-1));
        return;
      } else return;
      draw();
    }
    function callouts(w, h) {
      const { cam } = frame,
        k = (cam.k * w) / c.width;
      const detail = view.detail,
        short = h < 168,
        thin = w < 225;
      const z = detail ? 0.1 : 0.25;
      ui.bar.style.width = k * z + 'px';
      ui.bar.hidden = short || w < 174 || k * z > w * 0.37;
      show(ui.bar, z === 0.1 ? '100 μm' : '250 μm');
      const caption = detail ? t(...labels[detail]) : t('에크린샘', 'Eccrine');
      show(ui.microtitle, caption);
      ui.microtitle.title = t(...desc[detail]);
      ui.microtitle.hidden = w < 210 || h < 177;
      ui.leaders.style.visibility = st.labels ? 'visible' : 'hidden';
      for (let i = 1; i <= 3; i++) {
        const b = key('detail' + i);
        b.setAttribute('aria-pressed', String(detail === i));
        b.hidden = !st.labels;
        if (!st.labels) continue;
        const path = ui['stem' + i],
          dot = ui['dot' + i];
        const side = i > 1;
        const y = Math.round(
          (h - (short ? 18 : 24)) * (short ? [0, 0.05, 0.22, 0.9] : [0, 0.11, 0.39, 0.735])[i],
        );
        b.style.top = y + 'px';
        const x = side ? w - b.offsetWidth - 4 : 4;
        b.style.left = x + 'px';
        const mark = cam.project(
          i === 1 ? [0.47, 1.241, 0.375] : i === 2 ? [0.604, 0.751, 0.47] : [1.074, 0.036, 0.683],
        );
        const mx = (mark[0] * w) / c.width,
          my = (mark[1] * h) / c.height;
        const bx = x + (side ? 0 : b.offsetWidth),
          by = y + b.offsetHeight / 2;
        const visible =
          !short &&
          mx > 5 &&
          mx < w - 4 &&
          my > 4 &&
          my < h - 4 &&
          (!detail || detail === i) &&
          (side ? bx - mx : mx - bx) > (thin ? 4 : 12);
        path.style.display = dot.style.display = visible ? '' : 'none';
        if (!visible) continue;
        path.setAttribute('d', `M${bx} ${by}h${(side ? -1 : 1) * 7}L${mx} ${my}`);
        dot.setAttribute('cx', mx);
        dot.setAttribute('cy', my);
      }
      for (let i = 0; i < 3; i++) key('layer' + i).setAttribute('aria-pressed', String(i === view.layer));
      key('reset').hidden = w < 164 && view.zoom === 1 && !view.detail && view.yaw === 0.38;
    }
    function paint() {
      if (!frame || !image || !active()) return;
      const demand = rate?.demand[site],
        capacity = rate?.capacity[site];
      const id = [demand, capacity, demand > 0 ? t0 : 0].join('/');
      if (id === last) return;
      E.animate(frame, image.data, demand, capacity, t0);
      ctx.putImageData(image, 0, 0);
      last = id;
    }
    function draw(quick = false) {
      if (!active()) return;
      const w = c.clientWidth,
        h = c.clientHeight;
      if (!w || !h) return;
      const id = [w, h, view.yaw, view.pitch, view.layer, view.detail, view.zoom, quick].join('/');
      if (id !== previous) {
        const factor = Math.min(quick ? 1 : 2, Math.sqrt((quick ? 53000 : 360000) / (w * h)));
        c.width = Math.max(2, Math.round(w * factor));
        c.height = Math.max(2, Math.round(h * factor));
        frame = E.plate(view, c.width, c.height, quick);
        image = ctx.createImageData(c.width, c.height);
        previous = id;
        last = lastSize = '';
      }
      const callout = [previous, st.labels].join('/');
      if (lastSize !== callout) {
        callouts(w, h);
        lastSize = callout;
      }
      paint();
    }
    function turn(dx, dy) {
      view.yaw = span(view.yaw + dx, -1.46, 1.46);
      view.pitch = span(view.pitch + dy, -0.49, 1.36);
      queue();
    }
    function queue() {
      if (!request)
        request = requestAnimationFrame(() => {
          request = 0;
          draw(true);
        });
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = 0;
        draw();
      }, 155);
    }
    function zoom(z) {
      view.zoom = span(view.zoom * z, 0.67, 3.0);
      queue();
    }
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag) return;
      drag = e;
      c.setPointerCapture(e.pointerId);
      c.dataset.turn = 'true';
      e.stopPropagation();
    });
    c.addEventListener('pointermove', (e) => {
      if (drag?.pointerId !== e.pointerId) return;
      turn((e.clientX - drag.clientX) * 0.011, (e.clientY - drag.clientY) * 0.011);
      drag = e;
    });
    c.addEventListener('lostpointercapture', () => {
      drag = null;
      c.removeAttribute('data-turn');
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        zoom(Math.exp(-e.deltaY * 0.0018));
      },
      { passive: false },
    );
    c.addEventListener('dblclick', () => handle('reset'));
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn(e.key === 'ArrowLeft' ? -0.15 : 0.15, 0);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') turn(0, e.key === 'ArrowUp' ? -0.12 : 0.12);
      else if (e.key === '+' || e.key === '=') zoom(1.18);
      else if (e.key === '-') zoom(1 / 1.18);
      else if (e.key === 'Home') handle('reset');
      else return;
      e.stopPropagation();
      e.preventDefault();
    });
    function inspect(trace, index, channel) {
      if (heat !== trace) {
        heat = trace;
        minutes = W.timeline(trace);
      }
      site = channel;
      rate = minutes[index];
      const current = trace.points[index];
      return {
        budget: S.RegionalHeat.budget(current),
        mean: current?.mean,
        central: current?.central,
        values: values(index),
        blocked: rate ? null : index === 0 ? 'start' : trace.blocked || 'range',
        patch: W.windowMean(minutes, index, site),
      };
    }
    function peak() {
      let best = 0;
      for (let i = 1; i < (minutes?.length || 0); i++) {
        if (minutes[i].demand[site] > (minutes[best]?.demand[site] ?? 0)) best = i;
      }
      return best;
    }
    function values(index) {
      const step = minutes[index];
      return [step?.demand, step?.capacity];
    }
    function describe(read, probe, name) {
      region = name;
      const top = peak();
      key('peak').disabled = !top || top === st.minute;
      key('peak').title = top
        ? t('일정 중 최고점 ', 'Peak in this schedule ') + st.l.at(st.result.current.start, top)
        : t('계산한 구간에 발한 없음', 'No sweat in modeled window');
      show(key('peak'), top ? t('최고점', 'Peak') : t('발한 없음', 'No sweat'));
      const effective = rate?.effective[site];
      const showRate = (x, d = 3) => (Number.isFinite(x) ? num(x, d) : '—');
      read(0, t('국소 증발', 'Evaporated'), showRate(effective));
      read(1, t('5분 요구량', '5-min drive'), showRate(probe.patch?.demand));
      read(2, t('전신 증발', 'Body evap.'), rate ? num(rate.sweat, 1) + ' g/min' : '—');
      read(3, t('누적 수분', 'Loss to date'), rate ? num(rate.total.reference, 1) + ' g' : '—');
      ui.k0.title = name + ' · ' + t('유효 발한', 'Effective sweat') + ' (mg/cm²/min)';
      ui.k1.title =
        t('지난 5분의 면적당 평균 발한 요구량', 'Mean local demand over the last 5 minutes') +
        ' (mg/cm²/min)';
      ui.k2.title = t('전신에서 증발하는 땀의 수분 환산량', 'Whole-body effective sweat equivalent');
      ui.k3.title = t(
        '피부 확산과 호흡 수분을 포함한 JOS-3 추정치. 체액 계산과 별도.',
        'JOS-3 weight-loss estimate including diffusion and breath. Separate from fluid balance.',
      );
      show(ui.caption, 'mg/cm²/min');
      const limited = rate && rate.demand[site] > rate.capacity[site];
      const note = limited
        ? t('증발 한도 초과', 'Demand exceeds capacity')
        : t('열 모델 환산', 'Heat equivalent');
      show(
        ui.hint,
        note +
          t(
            ' · 단면과 물방울은 모식도 · 누적은 피부 확산과 호흡 포함',
            ' · Illustrative gland · Total includes diffusion and breath',
          ),
      );
      show(ui.scale.children[2], '1.2+');
    }
    function toggle(enabled, lab) {
      ui.section.hidden = !enabled || lab;
      key('peak').hidden = key('patch').hidden = !enabled || lab;
      ui.paper.hidden = !enabled;
      ui.basepaper.hidden = enabled;
      const parent = ui.space.parentElement;
      parent.dataset.sweat = String(enabled);
      parent.dataset.patch = String(lab);
      ui.space.hidden = ui.dock.hidden = lab;
      study.toggle(lab);
    }
    const info = () =>
      study.info()
        ? { patch: study.info() }
        : {
            region,
            layer: view.layer,
            detail: view.detail,
            yaw: view.yaw,
            pitch: view.pitch,
            zoom: view.zoom,
            time: t0,
            width: frame?.cam.width,
            height: frame?.cam.height,
            demand: rate?.demand[site] ?? null,
            effective: rate?.effective[site] ?? null,
            total: rate?.total ?? null,
            patch: null,
          };
    return {
      peak,
      inspect,
      values,
      describe,
      handle,
      study,
      toggle,
      clean,
      snapshot: () => ({ view, t0, study: study.info() }),
      restore(state) {
        ({ view, t0 } = state);
        if (state.study) study.restore(state.study);
      },
      info,
      draw: () => draw(!!(request || timer)),
      advance: (dt) => {
        t0 += dt;
      },
      back: () => {
        if (view.detail || view.zoom !== 1 || view.layer) {
          handle('reset');
          return true;
        }
        return false;
      },
    };
  }
  S.SweatView = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
