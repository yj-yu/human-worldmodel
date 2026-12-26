/* Section coverage of visible signal in the *binned display field*.
 * Every plane has the same physical footprint. The bins along each axis
 * are twice as wide at the perimeter as in the center. Counts alone bias
 * the result toward the center. No assay or blood data enters this module. */
(function (S) {
  'use strict';
  const I = S.Islet,
    [nx, ny, nz] = S.IsletData.size;
  const colors = ['#65e2d3', '#ffb34a', '#f984b8'];
  let saved = null;
  function coverage() {
    if (saved) return saved;
    const { rgba } = I.field();
    const out = colors.map(() => new Float64Array(nz));
    const areas = I.widths,
      area = I.span[0] * I.span[1];
    for (let z = 0, i = 0; z < nz; z++) {
      const sum = [0, 0, 0];
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++, i += 4) {
          const a = areas[x] * areas[y];
          if (rgba[i]) sum[0] += a;
          if (rgba[i + 1]) sum[1] += a;
          if (rgba[i + 2]) sum[2] += a;
        }
      }
      for (let c = 0; c < 3; c++) out[c][z] = (100 * sum[c]) / area;
    }
    saved = out;
    return out;
  }
  function markup(t) {
    const names = [
      t('콜라겐 IV', 'Collagen IV'),
      t('글루카곤', 'Glucagon'),
      t('평활근 액틴', 'Smooth muscle actin'),
    ];
    return `<section id="ip-card" hidden>
     <div class="ch-line">
       <h4>${t('단면의 형광 면적', 'Fluorescent area by plane')}</h4>
       <div class="ip-actions"><button type="button" id="ip-reset">${t('전체 보기', 'Show all')}</button>
       <button type="button" data-br="sections">${t('직교 단면', 'Cross-sections')}</button></div>
     </div>
     <div class="ip-signals">${names
       .map(
         (
           k,
           i,
         ) => `<button type="button" data-ip="${i}" style="--ip-ink:${colors[i]}" title="${t('이 신호만 보기', 'Isolate signal')}">
       <span>${k}</span>
       <svg viewBox="0 0 272 32" preserveAspectRatio="none" aria-hidden="true">
         <path id="ip-band${i}"/><line id="ip-bar${i}" y1="0" y2="32" stroke="#eefaff" stroke-width="2"/>
       </svg>
       <b id="ip-pct${i}"></b></button>`,
       )
       .join('')}</div>
     <div class="ip-control">
       <label for="ip-depth">${t('기준 단면', 'Plane')}</label>
       <input id="ip-depth" min="1" max="${nz}" step="1" value="24" type="range">
       <output for="ip-depth" id="ip-value"></output>
     </div>
     <p id="ip-slab"></p>
     <p>${t('단면 전체에서 표시 문턱을 넘은 면적입니다. 그래프는 신호마다 최대 높이가 다릅니다. 이 표본은 인슐린 염색이 없고 혈중 글루카곤을 측정하지 않습니다.', 'Area above the display floor across the whole plane. Each trace has its own scale. This specimen has no insulin stain and cannot measure circulating glucagon.')}</p>
   </section>`;
  }
  function create(root, t, select) {
    const el = (id) => root.querySelector('#ip-' + id);
    const buttons = Array.from(root.querySelectorAll('[data-ip]'));
    let initialized = false;
    function refresh(v) {
      if (el('card').hidden) return;
      const panels = coverage();
      if (!initialized) {
        panels.forEach((values, i) => {
          const max = Math.max(...values) || 1;
          const lines = Array.from(values, (r, j) => `L${4 * j + 2} ${(31 - (29 * r) / max).toFixed(2)}`);
          el('band' + i).setAttribute('d', 'M0 32' + lines.join('') + 'L272 32Z');
        });
        initialized = true;
      }
      el('depth').value = v.depth + 1;
      el('value').textContent = v.depth + 1 + ' / ' + nz;
      const { near, far } = I.planes(v);
      el('slab').textContent =
        t('3D 표시 · ', '3D view · ') +
        (near + 1) +
        '–' +
        far +
        t('번 단면 · 신호를 눌러 분리', ' · click a signal to isolate');
      buttons.forEach((button, i) => {
        el('pct' + i).textContent = panels[i][v.depth].toFixed(2) + '%';
        const x = v.depth * 4 + 2;
        for (const prop of ['x1', 'x2']) el('bar' + i).setAttribute(prop, x);
        const solo = v.channels.every((on, k) => !!on === (i === k));
        button.setAttribute('aria-pressed', String(solo));
      });
    }
    el('depth').addEventListener('input', (e) => select({ depth: e.target.valueAsNumber - 1 }));
    el('reset').addEventListener('click', () => select({ all: true }));
    buttons.forEach((button, i) =>
      button.addEventListener('click', () =>
        select({ channel: button.getAttribute('aria-pressed') === 'true' ? null : i }),
      ),
    );
    return { refresh };
  }
  S.IsletProfile = Object.freeze({ create, coverage, markup });
})(globalThis.HWMStudio);
