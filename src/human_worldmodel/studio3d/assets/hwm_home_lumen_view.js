/* Read-only bladder geometry in the body-fixed inset. Quantities follow
 * the minute ledger. A cut partitions a volume; it never empties it. */
(function (S) {
  'use strict';
  const L = S.HomeLumen;
  function markup(t) {
    return `<div id="hm-lumen" hidden>
     <div class="lm-areas"><span>${t('벽', 'Wall')} <b id="hm-lm-wall"></b></span><span>${t('소변', 'Urine')} <b id="hm-lm-fluid"></b></span></div>
     <div class="lm-scan">
       <svg viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true">
         <path id="hm-lm-out"></path><path id="hm-lm-in"></path>
         <rect id="hm-lm-mask" y="0" height="46"></rect><path id="hm-lm-cursor"></path>
       </svg>
       <span id="hm-lm-min"></span><span id="hm-lm-max"></span>
       <input type="range" id="hm-lm-scan" step="1" aria-label="${t('방광 깊이별 단면적 · 위치 이동', 'Bladder section area by depth · move plane')}">
     </div>
     <div class="lm-values"><span id="hm-lm-left"></span><span id="hm-lm-right"></span></div>
     <div class="lm-caption"><span>${t('소변과 포도당 · 균일 혼합 가정', 'Urine and glucose · uniform mix')}</span>
       <button type="button" id="hm-lm-export">${t('깊이별 CSV', 'Depth CSV')}</button></div>
   </div>`;
  }
  const round = (v, n = 8) => (Number.isFinite(v) ? v.toFixed(n) : '');
  function csv(frame, amounts, at) {
    const { outer, fluid } = amounts.profile;
    const all = [
      [
        'model_minute',
        'axis',
        'tilt_deg',
        'offset_mm',
        'cut_selected',
        'removed_side',
        'surface',
        'volume_ml',
        'glucose_mg',
        'uniform_mg_dl',
        'outer_mm2',
        'urine_mm2',
        'wall_mm2',
        'shown_ml',
        'hidden_ml',
        'shown_mg',
        'hidden_mg',
      ],
    ];
    for (let z = outer.first; z <= outer.last; z++) {
      const q = L.measure(amounts.volume, amounts.mass, { ...frame, offset: z });
      all.push([
        at,
        ['sagittal', 'axial', 'coronal'][frame.axis],
        frame.tilt,
        z,
        +(z === frame.offset),
        frame.reverse ? 'negative' : 'positive',
        'FJ3149',
        round(q.volume),
        round(q.mass),
        round(q.concentration),
        round(L.point(outer, z).area),
        round(L.point(fluid, z).area),
        round(q.wall),
        round(q.left),
        round(q.removed),
        round(q.leftMass),
        round(q.removedMass),
      ]);
    }
    return all.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  function create(panel, t, signal, move, save) {
    const card = panel.querySelector('#hm-lumen');
    const item = (k) => card.querySelector('#hm-lm-' + k);
    const scan = item('scan');
    let current, profile;
    function clear() {
      if (!current) return;
      current = profile = null;
      card.hidden = true;
      delete panel.dataset.lumen;
    }
    function update(state, f, time) {
      if (state.selected !== L.id() || !L.inRange(state.volume)) return clear();
      if (current?.f === f && current.q.mass === state.urineMass) {
        current.time = time;
        return;
      }
      const q = L.measure(state.volume, state.urineMass, f);
      if (!q) return clear();
      current = { f, q, time };
      panel.dataset.lumen = 'true';
      card.hidden = false;
      const { outer, fluid } = q.profile;
      const { first, last } = outer;
      const u = (z) => 320 * Math.min(1, Math.max(0, (z - first) / (last - first)));
      if (profile !== q.profile) {
        profile = q.profile;
        scan.min = first;
        scan.max = last;
        item('min').textContent = first + ' mm';
        item('max').textContent = last + ' mm';
        const factor = 42 / Math.max(1, ...outer.areas);
        function path(row) {
          let d = 'M0,46';
          for (let k = first; k <= last; k++)
            d += ' L' + u(k).toFixed(2) + ',' + (46 - factor * L.point(row, k).area).toFixed(2);
          return d + ' L320,46 Z';
        }
        item('out').setAttribute('d', path(outer));
        item('in').setAttribute('d', path(fluid));
      }
      scan.value = f.offset;
      const x = u(f.offset);
      item('cursor').setAttribute('d', 'M' + x + ',0V46');
      item('mask').setAttribute('x', f.reverse ? 0 : x);
      item('mask').setAttribute('width', f.reverse ? x : 320 - x);
      const unit = (v, d, u) =>
        v > 1e-8 && v < 0.5 * 10 ** -d ? '<' + (10 ** -d).toFixed(d) + ' ' + u : v.toFixed(d) + ' ' + u;
      const area = (v) => unit(v, 1, 'mm²');
      const portion = (v, m) => unit(v, 1, 'mL') + (m === null ? '' : ' · ' + unit(m, 2, 'mg'));
      item('wall').textContent = area(q.wall);
      item('fluid').textContent = area(q.fluid);
      scan.setAttribute('aria-valuetext', scan.value + ' mm');
      item('left').textContent = t('표시 ', 'Shown ') + portion(q.left, q.leftMass);
      item('right').textContent = t('숨김 ', 'Hidden ') + portion(q.removed, q.removedMass);
      card.dataset.shown = round(q.left);
      card.dataset.hidden = round(q.removed);
      card.dataset.mass = round(q.mass);
      card.dataset.offset = f.offset;
    }
    scan.addEventListener(
      'input',
      () => {
        if (current) move(scan.valueAsNumber);
      },
      { signal },
    );
    item('export').addEventListener(
      'click',
      () => {
        if (!current) return;
        const { f, q, time } = current;
        save(new Blob([csv(f, q, time)], { type: 'text/csv;charset=utf-8' }), 'home-bladder-depth.csv');
      },
      { signal },
    );
    return { clear, update };
  }
  S.HomeLumenView = Object.freeze({ markup, csv, create });
})(globalThis.HWMStudio);
