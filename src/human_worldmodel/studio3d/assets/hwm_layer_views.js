/* One clock, pose and orthographic camera. Each column is an independent
 * composite of the same surfaces. Crosshairs mark a shared screen ray,
 * not a measurement at a point inside the body. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    V = S.WorldView;
  const layers = {
    skin: B.presets.surface,
    muscles: [0.08, 1, 0.38, 0.055, 0, 0, 0, 0.08],
    skeleton: B.presets.skeleton,
    nervous: [0.13, 0, 0.145, 1, 0, 0, 0, 0],
    organs: [0.125, 0.02, 0.1, 0.71, 1, 0.82, 1, 0.42],
    lungs: [0.105, 0.025, 0.16, 0.06, 0.05, 1, 0.31, 0.11],
    heart: [0.11, 0.02, 0.105, 0.06, 0.08, 0.22, 1, 0.44],
    blood: B.presets.circulation,
    state: B.presets.state,
    custom: null,
  };
  const defaults = () => ['muscles', 'organs', 'skeleton'];
  function toggle(t) {
    const icon =
      '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1" y="3" width="4" height="14" rx="1.6"/><rect x="8" y="3" width="4" height="14" rx="1.6"/><rect x="15" y="3" width="4" height="14" rx="1.6"/></svg>';
    return V.btn(
      'multi',
      t('같은 몸의 레이어를 나란히 보기 (Shift+L)', 'View layers side by side (Shift+L)'),
      icon + '<span>' + t('3분할', '3 views') + '</span>',
      'w-preset w-multi',
      'aria-pressed="false" aria-keyshortcuts="Shift+L" aria-controls="w-system-head"',
    );
  }
  function markup(l) {
    const { t, name } = l;
    const short = {
      skeleton: name('bone'),
      nervous: t('신경', 'Nerves'),
      lungs: t('폐', 'Lungs'),
      custom: t('내 조합', 'My layers'),
    };
    const options = Object.keys(layers)
      .map((k) => `<option value="${k}">${short[k] || name(k)}</option>`)
      .join('');
    return `<div id="w-system-head" hidden role="group" aria-label="${t('같은 시점의 레이어와 전신 수치', 'Same-time layers and whole-body readings')}">
 ${defaults()
   .map(
     (_, i) => `<div>
 <label><i></i><select id="w-system-${i}" aria-label="${t('보기', 'View')} ${i + 1} · ${t('레이어', 'Layer')}">${options}</select>${V.icon('down', 12)}</label>
 <button class="w-system-number" type="button" hidden><span><small></small> <b></b> <em></em></span><svg viewBox="0 0 108 28" aria-hidden="true"><path/><circle r="3.1"/></svg></button>
 <span class="w-system-anatomy" hidden>${t('해부 기준', 'Anatomy')}</span></div>`,
   )
   .join('')}
 </div>`;
  }
  function guides() {
    return '<div id="w-matches" aria-hidden="true" hidden><div><i></i></div><div><i></i></div><div><i></i></div></div>';
  }
  function create(host, st) {
    const { name, t } = st.l,
      head = host.querySelector('#w-system-head'),
      marks = host.querySelector('#w-matches'),
      el = host.querySelector('#w-surface');
    const toggle = host.querySelector('[data-w="multi"]');
    const fields = [...head.children].map((row) => ({
      row,
      select: row.querySelector('select'),
      num: row.querySelector('button'),
      title: row.querySelector('small'),
      v: row.querySelector('b'),
      unit: row.querySelector('em'),
      flat: row.querySelector('.w-system-anatomy'),
      line: row.querySelector('button path'),
      dot: row.querySelector('button circle'),
    }));
    let cache = '',
      run = null,
      hover = null;
    function panes() {
      return st.systems.map((k) => ({
        levels: layers[k] || st.levels,
        reveal: k === 'custom' ? st.reveal : k === 'state',
      }));
    }
    function readings() {
      const current = st.result.current;
      const stamp = st.systems.join('/') + '/' + st.metric + '/' + st.minute;
      if (cache === stamp && run === current) return;
      cache = stamp;
      run = current;
      for (const [i, f] of fields.entries()) {
        const k = st.systems[i],
          j = B.keys.indexOf(k);
        const key = j === 2 ? null : j < 0 || V.metricLayer[st.metric] === j ? st.metric : B.metrics[j];
        f.select.value = k;
        f.row.style.setProperty('--system', B.colors[j] || '#71e6d1');
        f.num.hidden = !key;
        f.flat.hidden = !!key;
        if (!key) continue;
        const v = V.value(key, current.data[key][st.minute]),
          unit = V.unit(key);
        f.num.dataset.w = 'metric-' + key;
        f.title.textContent = key === 'oxygen' ? 'VO₂' : name(key);
        f.v.textContent = v;
        f.unit.textContent = unit;
        f.num.title =
          t('전신 모의값 · ', 'Whole-body simulation · ') +
          name(key) +
          ' ' +
          v +
          ' ' +
          unit +
          t(' · 직전 30분 이내 · 그래프 열기', ' · up to 30 min history · Open chart');
        f.num.setAttribute('aria-label', f.num.title);
        const trace = S.ActionInset.trace(current.data, st.minute, key);
        f.line.setAttribute('d', trace.d);
        f.dot.setAttribute('cx', trace.x);
        f.dot.setAttribute('cy', trace.y);
      }
    }
    function change(input) {
      if (!st.multi || !Object.hasOwn(layers, input.value)) return false;
      const i = fields.findIndex((f) => f.select === input);
      if (i < 0) return false;
      st.systems[i] = input.value;
      readings();
      return true;
    }
    function update() {
      head.hidden = marks.hidden = !st.multi;
      host.dataset.multi = String(st.multi);
      toggle.setAttribute('aria-pressed', String(st.multi));
      if (!st.multi) {
        hover = null;
        return;
      }
      readings();
    }
    function mark(x, y, picked = false) {
      const on = !!st.labels && x >= 0 && x < 1 && y >= 0 && y < 1;
      const style = on ? (picked ? 'part' : 'hover') : 'off';
      if (marks.dataset.mark !== style) marks.dataset.mark = style;
      if (!on) return;
      marks.style.setProperty('--match-x', (100 * x).toFixed(3) + '%');
      marks.style.setProperty('--match-y', (100 * y).toFixed(3) + '%');
    }
    function position(frame, point) {
      if (!st.multi) return;
      readings();
      if (point) {
        const [x, y] = frame.project(point);
        mark(x / frame.width, y / frame.height, true);
      } else if (hover) mark(...hover);
      else mark(-1, -1);
    }
    function leave() {
      hover = null;
      if (st.multi && !st.part) mark(-1, -1);
    }
    function pointer(e) {
      if (!st.multi || st.part || e.pointerType === 'touch' || e.buttons || !st.labels) return;
      const r = el.getBoundingClientRect();
      hover = [((3 * (e.clientX - r.left)) / r.width) % 1, (e.clientY - r.top) / r.height];
      mark(...hover);
    }
    el.addEventListener('pointermove', pointer);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', leave);
    return {
      panes,
      change,
      update,
      position,
      dispose() {
        el.removeEventListener('pointermove', pointer);
        el.removeEventListener('pointerleave', leave);
        el.removeEventListener('pointerdown', leave);
      },
    };
  }
  S.LayerViews = Object.freeze({ defaults, toggle, markup, guides, create });
})(globalThis);
