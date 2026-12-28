/* Compare tissue visibility on a single moving anatomy. The divider lives
 * in each pane's image plane. No additional pose or camera is created. */
(function (S) {
  'use strict';
  const B = S.Body;
  const names = (t) => ({
    muscle: t('근육', 'Muscles'),
    skeleton: t('골격', 'Bones'),
    circulation: t('혈관', 'Vessels'),
    nervous: t('뇌·신경', 'Brain & nerves'),
    internal: t('내장', 'Organs'),
    chest: t('심폐', 'Heart & lungs'),
    state: t('전신', 'Whole'),
  });
  const sets = {
    muscle: B.presets.muscle,
    skeleton: B.presets.skeleton,
    circulation: B.presets.circulation,
    nervous: [0.072, 0, 0.14, 1, 0, 0, 0, 0.02],
    internal: [0.082, 0, 0.088, 0.43, 1, 0.58, 1, 0.31],
    // Leave the diaphragm with muscles. The other muscle surfaces must
    // stay available when the far side shows the entire muscular system.
    chest: [0.072, 0, 0.16, 0, 0.04, 0.9, 1, 0.19],
    state: B.presets.state,
  };
  function initial(layer) {
    const first = layer === 'state' || !Object.hasOwn(sets, layer) ? 'muscle' : layer;
    const second = first === 'skeleton' ? 'muscle' : first === 'chest' ? 'circulation' : 'skeleton';
    return { first, second, at: 0.5, axis: 'x', pin: null };
  }
  // Search opens the requested part beside the corresponding uncut
  // tissue. The alternatives remain ordinary layer choices on exit.
  const kinds = ['state', 'muscle', 'skeleton', 'nervous', 'internal', 'chest', 'chest', 'circulation'];
  function selection(p, follow = false, side = null) {
    return { id: p.id, layer: p.layer, ko: p.ko, name: p.name, key: p.key, follow, side };
  }
  function locate(p) {
    const second = kinds[p.layer];
    const first = second === 'skeleton' ? 'muscle' : 'skeleton';
    return { first, second, axis: 'x', at: 0.62, pin: { ...selection(p, true, 'first'), named: true } };
  }
  function options(state, top = 0, bottom = 0, height = 1) {
    if (!state) return null;
    const { first, second, axis, at, pin } = state;
    const point = axis === 'y' && height > 0 ? (top + (height - bottom - top) * at) / height : at;
    const side = pin?.side;
    const solo = side ? sets.state.map((_, layer) => Number(layer === pin.layer)) : null;
    return {
      levels: side === 'first' ? solo : sets[first],
      reveal: side !== 'first' && first === 'state',
      diaphragmOnly: false,
      part: side ? 0 : pin?.id || 0,
      layerSplit: {
        levels: side === 'second' ? solo : sets[second],
        reveal: side !== 'second' && second === 'state',
        ...(side ? { only: side === 'first' ? pin.id : -pin.id } : {}),
        at: point,
        axis,
      },
    };
  }
  const knob = `<svg viewBox="0 0 26 18" width="26" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5 4 9l4 4m10-8 4 4-4 4M13 3v12"/></svg>`;
  function toggle(t, button, ic) {
    return button(
      'split',
      t('두 해부 레이어의 경계 이동', 'Slide between two anatomy layers'),
      ic('group', 15) + '<span>' + t('분할', 'Split') + '</span>',
    );
  }
  function tools(t, button, ic) {
    const select = (k, label) =>
      `<select id="wmv-split-${k}" aria-label="${label}">${Object.entries(names(t))
        .map(([id, str]) => `<option value="${id}">${str}</option>`)
        .join('')}<option value="solo" hidden>${t('선택만', 'Selected')}</option></select>`;
    return `<div id="wms-tools" role="group" hidden aria-label="${t('두 레이어 보기', 'Split layers')}">
     ${select('first', t('첫 레이어', 'First layer'))}
     ${button('split-swap', t('레이어 맞바꾸기', 'Swap layers'), ic('swap', 15))}
     ${select('second', t('두 번째 레이어', 'Second layer'))}
     ${button('split-axis', t('경계 방향 전환', 'Turn the divider'), '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 0v20M6 5l-4 5 4 5m8-10 4 5-4 5"/></svg>')}
     ${button('split-center', t('경계 가운데로', 'Centre divider'), ic('targets', 15))}
     ${button('split-off', t('분할 닫기', 'Close split'), ic('close', 15))}
   </div>`;
  }
  function title(t, button, ic) {
    return `${S.MotionCatalog.opener(t, button, ic)}<div id="wms-pin" hidden>
       <span aria-live="polite"></span>
       ${button('split-focus', t('선택한 구조를 확대하고 따라가기', 'Zoom in and follow the selected structure'), ic('targets', 15) + '<em>' + t('따라가기', 'Follow') + '</em>')}
       ${button('split-solo', t('경계 한쪽에 이 구조만 표시', 'Show only this structure on one side'), ic('group', 15) + '<em>' + t('단독', 'Solo') + '</em>')}
       ${button('split-clear', t('선택한 부위 해제', 'Clear selection'), ic('close', 14))}
     </div>`;
  }
  // The reference is a structure's bound centre on its posed skeleton.
  // Both actors share the selected part, but carry independent breaths,
  // pelvic storage and limb transforms.
  function target(part, frame, volume) {
    if (!part || !frame) return null;
    const { pose, state } = frame;
    const size = Math.min(1.8, Math.max(0.016, 1.65 * part.bounds.maxExtent));
    const base = part.bounds.center;
    if (base[1] < 0.94 || base[1] > 1.53 || part.key === S.BodyTract.bladder)
      return { center: S.BodyTract.center(part, volume, pose, S.ReachRig), size };
    const moved = S.Thorax.center(part, S.Thorax.frame(state.breath, state.tidal));
    return { center: S.ReachRig.anchor(part, pose, moved), size };
  }
  function overlay(t) {
    return `<div id="wms-lines" hidden>
    ${[0, 1].map((i) => `<div class="wms-pane"><div class="wms-rule" tabindex="0" role="slider" id="wmv-split-${i}" aria-valuemin="0" aria-valuemax="100" aria-label="${t('레이어 경계 위치', 'Layer divider')} ${i ? 'B' : 'A'}"><span>${knob}</span></div></div>`).join('')}
   </div>`;
  }
  function create(host, t) {
    const labels = names(t);
    const root = host.querySelector('#w-move');
    const controls = root.querySelector('#wms-tools');
    const tools = root.querySelector('#wmv-layers');
    const dual = tools.querySelector('[data-w="mv-duo"]');
    const canvas = root.querySelector('#wms-lines');
    const pin = root.querySelector('#wms-pin');
    const picked = pin.querySelector('[data-w="mv-split-solo"]');
    const focus = pin.querySelector('[data-w="mv-split-focus"]');
    const subject = () => (state?.pin ? B.anatomy().byId[state.pin.id] : null);
    const btn = (k) => controls.querySelector('[data-w="mv-split-' + k + '"]');
    const field = (k) => host.querySelector('#wmv-split-' + k);
    const handles = [field(0), field(1)];
    let state = null,
      drag = null;
    const horizontal = () => state.axis === 'x';
    function paint() {
      root.dataset.split = String(!!state);
      if (state && dual.parentElement !== controls) controls.insertBefore(dual, btn('off'));
      if (!state && dual.parentElement !== tools) tools.append(dual);
      tools.hidden = !!state;
      controls.hidden = canvas.hidden = !state;
      pin.hidden = !state?.pin;
      if (!state) return;
      const { first, second, pin: part, at } = state;
      canvas.dataset.axis = controls.dataset.axis = state.axis;
      for (const k of ['first', 'second']) {
        field(k).querySelector('[value="solo"]').hidden = !part;
        field(k).value = part?.side === k ? 'solo' : state[k];
      }
      picked.setAttribute('aria-pressed', String(!!part?.side));
      const a = horizontal() ? t('왼쪽', 'Left') : t('위', 'Top');
      const b = horizontal() ? t('오른쪽', 'Right') : t('아래', 'Bottom');
      for (const [k, side] of [
        ['first', a],
        ['second', b],
      ])
        field(k).setAttribute('aria-label', side + ' · ' + t('레이어', 'Layer'));
      const labelFor = (k) => (part?.side === k ? t(part.ko, part.name) : labels[state[k]]);
      const position = Number((100 * at).toFixed(1));
      canvas.style.setProperty('--split-at', position + '%');
      btn('axis').setAttribute('aria-pressed', String(!horizontal()));
      for (const el of handles) {
        el.setAttribute('aria-orientation', horizontal() ? 'horizontal' : 'vertical');
        el.setAttribute('aria-valuenow', String(position));
        el.setAttribute(
          'aria-valuetext',
          a + ' ' + labelFor('first') + ' ' + position + '% · ' + b + ' ' + labelFor('second'),
        );
      }
      const label = pin.querySelector('span');
      const name = part ? t(part.ko || part.name, part.name) : '';
      if (label.textContent !== name) label.textContent = name;
      label.title = part ? [part.ko, part.name, part.key].filter(Boolean).join(' · ') : '';
      focus.hidden = !part;
      focus.setAttribute('aria-pressed', String(!!part?.follow));
    }
    function shift(el, value) {
      if (!state || !Number.isFinite(value)) return;
      const at = Math.min(1, Math.max(0, Math.round(value * 1000) / 1000));
      if (state.at === at) return;
      state.at = at;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    for (const el of handles) {
      el.addEventListener('pointerdown', (e) => {
        if (!state || e.button !== 0 || drag) return;
        const box = el.parentElement.getBoundingClientRect();
        drag = {
          el,
          pointer: e.pointerId,
          at: state.at,
          origin: horizontal() ? e.clientX : e.clientY,
          span: horizontal() ? box.width : box.height,
        };
        el.setPointerCapture(e.pointerId);
        el.focus({ preventScroll: true });
        e.preventDefault();
      });
      el.addEventListener('pointermove', (e) => {
        if (!state || el !== drag?.el || e.pointerId !== drag.pointer) return;
        shift(el, drag.at + ((horizontal() ? e.clientX : e.clientY) - drag.origin) / drag.span);
      });
      const release = (e) => {
        if (drag?.pointer === e.pointerId) drag = null;
      };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, release);
      el.addEventListener('dblclick', () => shift(el, 0.5));
      el.addEventListener('keydown', (e) => {
        if (!state) return;
        const small = e.shiftKey ? 0.1 : 0.01;
        const step = {
          ArrowUp: -small,
          ArrowLeft: -small,
          ArrowDown: small,
          ArrowRight: small,
          PageUp: -0.1,
          PageDown: 0.1,
          Home: -1,
          End: 1,
        };
        if (!Object.hasOwn(step, e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        shift(el, state.at + step[e.key]);
      });
    }
    function set(next) {
      drag = null;
      state = next ? { ...next } : null;
      paint();
    }
    function swap() {
      [state.first, state.second] = [state.second, state.first];
      if (state.pin?.side)
        state.pin = { ...state.pin, side: state.pin.side === 'first' ? 'second' : 'first' };
    }
    function slider(el) {
      if (!state) return false;
      const k = el === field('first') ? 'first' : el === field('second') ? 'second' : null;
      if (k) {
        if (el.value === 'solo' && state.pin) state.pin = { ...state.pin, side: k, follow: true };
        else {
          if (!Object.hasOwn(labels, el.value)) return false;
          const other = k === 'first' ? 'second' : 'first';
          if (state.pin?.side === k) state.pin = { ...state.pin, side: null };
          if (el.value === state[other]) [state.first, state.second] = [state.second, state.first];
          else state[k] = el.value;
          if (!state.pin?.follow) state.pin = null;
        }
      } else if (!handles.includes(el)) return false;
      paint();
      return true;
    }
    function command(k) {
      if (!state) return false;
      if (k === 'split-swap') swap();
      else if (k === 'split-axis') state.axis = horizontal() ? 'y' : 'x';
      else if (k === 'split-center') state.at = 0.5;
      else if (k === 'split-focus' && state.pin && !focus.hidden)
        state.pin = { ...state.pin, follow: !state.pin.follow };
      else if (k === 'split-solo' && state.pin) {
        const side = state.pin.side ? null : state.at < 0.5 ? 'second' : 'first';
        state.pin = { ...state.pin, side, follow: !!side || state.pin.follow };
      } else if (k === 'split-clear') state.pin = null;
      else return false;
      paint();
      return true;
    }
    function pick(p) {
      const selected = p && p.id !== state.pin?.id;
      state.pin = selected ? selection(p) : null;
      paint();
    }
    return {
      set,
      tracked: () => (state?.pin?.follow ? subject() : null),
      slider,
      command,
      pick,
      active: () => !!state,
      snapshot: () => (state ? { ...state } : null),
      options: (...args) => options(state, ...args),
    };
  }
  S.MotionLayers = Object.freeze({
    initial,
    options,
    locate,
    names,
    create,
    overlay,
    toggle,
    tools,
    title,
    target,
  });
})(globalThis.HWMStudio);
