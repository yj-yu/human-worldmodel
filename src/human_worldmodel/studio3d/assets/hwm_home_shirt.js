/* Compare two histories at the displayed minute. All operations below
 * are view changes. They never edit a room setting, activity or person. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.HomeGarment;
  const names = (t) => [
    t('옷깃', 'Collar'),
    t('어깨', 'Shoulders'),
    t('소매 앞', 'Front sleeves'),
    t('가슴 중앙', 'Central chest'),
    t('가슴 양옆', 'Lateral chest'),
    t('배 중앙', 'Central abdomen'),
    t('배 양옆', 'Lateral abdomen'),
    t('앞단', 'Front hem'),
    t('등 위쪽', 'Upper back'),
    t('소매 뒤', 'Back sleeves'),
    t('등 중앙', 'Mid-back centre'),
    t('등 양옆', 'Sides of mid-back'),
    t('허리 중앙', 'Centre of lower back'),
    t('허리 양옆', 'Sides of lower back'),
    t('뒷단', 'Back hem'),
  ];
  const symbol = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.55" aria-hidden="true"><path d="M8.6 3.2 3.3 5.4 1.6 11l4 1.55 1-2.7V21h10.8V9.85l1 2.7 4-1.55-1.7-5.6-5.3-2.2c-.55 3.66-6.25 3.66-6.8 0Z"/><path d="M7 18h10" opacity=".42"/></svg>`;
  function trigger(t, btn) {
    return btn(
      'shirt',
      t('셔츠 수분 비교 (G)', 'Compare shirt moisture (G)'),
      symbol + `<span id="hm-shirt-tag">${t('셔츠', 'Shirt')}</span>`,
      '',
      'id="hm-shirt-start" aria-pressed="false" aria-controls="hm-shirt"',
    );
  }
  function markup(t, btn) {
    const { icon } = S.WorldView;
    const title = t('셔츠에 남은 땀', 'Sweat in the shirt');
    const key = (id, label, extra = '') =>
      btn('shirt-' + id, label, '', '', 'id="hm-shirt-' + id + '" ' + extra);
    const fabrics = [
      ['cotton', t('면', 'Cotton')],
      ['polyester', t('폴리에스터', 'Polyester')],
    ];
    return `<aside id="hm-shirt" class="hm-glass" aria-label="${title}" hidden>
    <div class="hm-shirt-head">
      ${symbol}<h3>${title}</h3><small>${t('추정', 'Estimate')}</small>
      ${btn('shirt-close', t('셔츠 닫기 (G)', 'Close shirt view (G)'), icon('close', 16))}
    </div>
    <div class="hm-shirt-tabs">
     ${fabrics.map(([name, word]) => btn('shirt-' + name, word, `<span>${word}</span><b id="hm-weight-${name}"></b>`, '', `id="hm-shirt-${name}" aria-pressed="false"`)).join('')}
    </div>
    <div class="hm-shirt-lenses">
      ${key('front', t('앞', 'Front'))}${key('back', t('뒤', 'Back'))}
      ${key('map', t('수분 지도', 'Moisture map'), 'aria-pressed="false"')}
    </div>
    <div id="hm-shirt-legend" hidden><span>0</span><i></i><span>250+ g/m²</span></div>
    <div class="hm-shirt-peak">
      <select id="hm-shirt-pick" aria-label="${t('셔츠 부위 선택', 'Select shirt region')}"><option id="hm-shirt-spot" value="-1"></option>
       ${names(t)
         .map((name, i) => `<option value="${i}">${name}</option>`)
         .join('')}
      </select>
      <b id="hm-shirt-dense"></b>
    </div>
    <div id="hm-shirt-note">${t('옷을 눌러 부위를 선택하세요.', 'Tap the shirt to select a region.')}</div>
    <div class="hm-shirt-graph">
      <svg viewBox="0 0 240 62" role="img" aria-label="${t('면과 폴리에스터에 남은 수분량 추이', 'Retained water in cotton and polyester over time')}">
       <path d="M2 5h236M2 30h236M2 56h236" fill="none" stroke="currentColor" stroke-opacity=".16" stroke-dasharray="3 3"/>
       ${fabrics.map(([name]) => `<g class="hm-trail-${name}"><path id="hm-trail-${name}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle id="hm-dot-${name}" r="2.9" fill="currentColor"/></g>`).join('')}
      </svg>
      <div><span id="hm-shirt-from"></span><span id="hm-shirt-high"></span><span id="hm-shirt-now"></span></div>
    </div>
    ${btn('forehead', t('이마에 남은 땀', 'Forehead sweat'), icon('water', 14) + t('이마에 남은 땀', 'Forehead sweat') + icon('arrow', 14), '', 'id="hm-shirt-forehead" aria-controls="hm-forehead"')}
    <details id="hm-shirt-details"><summary>${t('15개 부위와 건조량', '15 regions and drying')}</summary>
     <p>${t('처음부터 각 소재를 입었다고 가정해 같은 시각을 비교합니다. 수치는 반팔 기준입니다.', 'Both shirts start dry at entry. Compare them at the same minute. Values cover a short sleeve cut.')}</p>
     <dl>${[
       ['input', t('집에서 추가로 흘린 땀', 'Extra sweat at home')],
       ['retained', t('옷에 남음', 'Still in shirt')],
       ['evaporated', t('옷에서 증발', 'Evaporated from shirt')],
       ['overflow', t('옷에서 흘러넘침', 'Overflow')],
       ['outside', t('옷에 유입되지 않은 양', 'Outside shirt')],
     ]
       .map(([id, label]) => `<dt>${label}</dt><dd id="hm-shirt-${id}"></dd>`)
       .join('')}</dl>
     <h4>${t('추가 발한이 멈춘다면', 'If extra sweating stops')}</h4>
     <p id="hm-shirt-dry"></p>
     <p>${t('현재 실내에서 30분간 추가 발한이 전혀 없다고 가정한 계산입니다.', 'This projection holds the room constant for 30 minutes with no extra sweat.')}</p>
     <h4>${t('부위별 수분 밀도', 'Water per area')} · g/m²</h4>
     <table>
      <thead><tr><th>${t('부위', 'Region')}</th><th class="hm-trail-cotton">${fabrics[0][1]}</th><th class="hm-trail-polyester">${fabrics[1][1]}</th></tr></thead>
      <tbody>${names(t)
        .map(
          (label, i) =>
            `<tr><th scope="row">${label}</th><td id="hm-cotton-${i}"></td><td id="hm-polyester-${i}"></td></tr>`,
        )
        .join('')}</tbody>
     </table>
     ${key('save', t('두 소재의 분별 기록 CSV', 'Both fabrics by minute · CSV'))}
     <p>${t('달리기 실험의 평균값으로 맞춘 모형입니다. 면 8명, 폴리에스터 4명입니다. 지도는 부위 사이를 보간합니다. 실내 운동이나 개인의 회복을 예측하는 용도로 검증되지 않았습니다.', 'Fitted to group means from runners in cotton (8) and polyester (4). Colours blend between regions. Indoor activity and individual recovery are unvalidated.')}</p>
     <p>${t('실험 시간 한 개씩을 제외하고 추정한 셔츠 전체의 평균 절대 오차는 면 4.57 g, 폴리에스터 3.24 g입니다.','Leaving one duration out at a time gave whole-shirt mean absolute errors of 4.57 g for cotton and 3.24 g for polyester.')}</p>
     <p>${t('자료와 분석','Data and analysis')} · CC BY 4.0<br/>Raccuglia et al. 2018 · 10.1007/s00421-018-3941-9<br/>Jerkovic et al. 2025 · 10.3390/ma18112655<br/>tools/evidence/GARMENT.md</p>
    </details>
   </aside>`;
  }

  function create(scope, t, signal, save, redraw, reveal) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    const panel = $('shirt'),
      start = $('shirt-start');
    const details = $('shirt-details');
    const labels = names(t);
    const write = (id, value) => {
      const node = $(id);
      if (node.textContent !== value) node.textContent = value;
    };
    const pressed = (key, value) => $('shirt-' + key).setAttribute('aria-pressed', String(value));
    let fabric = 'cotton',
      map = false,
      selected = -1,
      day = null;
    const materials = Object.keys(G.fabrics);
    const grams = (value) => value.toFixed(1) + ' g';
    const clock = (at) => S.WorldView.clock((day.start + at) % 1440);
    function trend() {
      const from = day.entry.at,
        n = day.at - from;
      const rows = materials.map((name) =>
        Array.from({ length: n + 1 }, (_, i) => G.read(day, name, from + i).retained),
      );
      const high = Math.max(1, ...rows.flat());
      for (const [i, name] of materials.entries()) {
        const x = (j) => (n ? 2 + (236 * j) / n : 2);
        const y = (v) => 56 - (51 * v) / high;
        $('trail-' + name).setAttribute(
          'd',
          'M' + rows[i].map((v, j) => x(j).toFixed(2) + ' ' + y(v).toFixed(2)).join('L'),
        );
        $('dot-' + name).setAttribute('cx', x(n));
        $('dot-' + name).setAttribute('cy', y(rows[i].at(-1)));
      }
      write('shirt-from', clock(from));
      write('shirt-now', clock(day.at));
      write('shirt-high', t('눈금', 'Scale') + ' 0–' + grams(high));
    }
    function breakdown() {
      if (!day || panel.hidden || !details.open) return;
      const row = G.read(day, fabric);
      for (const k of ['input', 'retained', 'evaporated', 'overflow', 'outside'])
        write('shirt-' + k, grams(row[k]));
      const where = day.visit ?? day;
      const k = G.drying(G.fabrics[fabric], where);
      write(
        'shirt-dry',
        where.temperature +
          '°C · ' +
          where.humidity +
          '% · ' +
          where.air +
          ' m/s · ' +
          grams(row.retained) +
          ' → ' +
          grams(row.retained * Math.exp(-30 * k)),
      );
      for (const name of materials) {
        const { density } = G.read(day, name);
        const max = Math.max(...density);
        density.forEach((v, j) => {
          write(name + '-' + j, v.toFixed(1));
          $(name + '-' + j).parentElement.classList.toggle('hm-shirt-current', j === selected);
          $(name + '-' + j).classList.toggle('hm-max-water', v === max && v >= 0.05);
        });
      }
    }
    function update(d) {
      day = d;
      const current = G.read(d, fabric);
      write('shirt-tag', current.retained > 0.05 ? grams(current.retained) : t('셔츠', 'Shirt'));
      if (panel.hidden) return;
      const max = Math.max(...current.density);
      write(
        'shirt-spot',
        max < 0.05
          ? t('마른 상태', 'Dry')
          : t('최대 · ', 'Peak · ') + labels[current.density.indexOf(max)],
      );
      $('shirt-pick').value = String(selected);
      const density = selected < 0 ? max : current.density[selected];
      write('shirt-dense', density.toFixed(1) + ' g/m²');
      const note = $('shirt-note');
      note.hidden = selected < 0 && scope.dataset.flat === 'true';
      if (selected < 0)
        write('shirt-note', t('옷을 눌러 부위를 선택하세요.', 'Tap the shirt to select a region.'));
      else {
        const mass = (name) => grams(G.read(day, name).density[selected] * G.areas[selected]);
        write(
          'shirt-note',
          t('선택 부위 · 면 ', 'Region · cotton ') +
            mass('cotton') +
            t(' · 폴리에스터 ', ' · polyester ') +
            mass('polyester'),
        );
      }
      panel.dataset.site = G.sites[selected] ?? '';
      const attr = { fabric, water: current.retained.toFixed(6), at: d.at };
      Object.assign(panel.dataset, attr);
      for (const name of materials) {
        pressed(name, name === fabric);
        write('weight-' + name, grams(G.read(d, name).retained));
      }
      pressed('map', map);
      $('shirt-legend').hidden = !map;
      trend();
      breakdown();
    }
    function hide() {
      if (panel.hidden) return;
      scope.dataset.shirt = 'false';
      panel.hidden = true;
      selected = -1;
      map = false;
      pressed('start', false);
      if (panel.contains(document.activeElement)) start.focus({ preventScroll: true });
    }
    function show(d, request = {}) {
      if (materials.includes(request.fabric)) fabric = request.fabric;
      map = !!request.map && scope.dataset.flat !== 'true';
      scope.dataset.shirt = 'true';
      panel.hidden = false;
      panel.scrollTop = 0;
      details.open = false;
      pressed('start', true);
      update(d);
      fit();
      redraw();
    }
    function select(index) {
      if (panel.hidden) return;
      selected = index < 0 || index === selected || !G.sites[index] ? -1 : index;
      update(day);
      redraw();
    }
    $('shirt-pick').addEventListener(
      'change',
      (e) => {
        const index = Number(e.target.value);
        if (index >= 0 && scope.dataset.flat !== 'true') reveal(index < 8 ? 'front' : 'back');
        select(index);
      },
      { signal },
    );
    function change(k) {
      if (panel.hidden) return;
      if (k === 'save') return save(G.csv(day), 'home-shirt.csv');
      if (k === 'map') map = !map;
      else if (materials.includes(k)) fabric = k;
      update(day);
      redraw();
    }
    // The controls change height with the current action, language and
    // orientation. Keep a usable scroll area above them, even in landscape.
    function fit() {
      if (panel.hidden) return;
      const b = panel.getBoundingClientRect();
      const r = scope.getBoundingClientRect();
      let end = r.bottom - 9;
      for (const k of ['#hm-motion', '.hm-bottom', '#hm-pad']) {
        const item = scope.querySelector(k);
        const surface = item.getBoundingClientRect();
        if (
          surface.width &&
          surface.height &&
          surface.left < b.right + 8 &&
          surface.right > b.left &&
          getComputedStyle(item).visibility !== 'hidden'
        )
          end = Math.min(end, surface.top - 7);
      }
      const value = Math.max(96, Math.floor(end - b.top)) + 'px';
      if (panel.style.getPropertyValue('--hm-shirt-free') !== value) {
        panel.style.setProperty('--hm-shirt-free', value);
        redraw();
      }
    }
    const size = new ResizeObserver(fit);
    for (const item of [panel, scope, $('motion'), scope.querySelector('.hm-bottom')]) size.observe(item);
    signal.addEventListener('abort', () => size.disconnect(), { once: true });
    function frame(w, h, normal) {
      const rect = scope.getBoundingClientRect(),
        box = panel.getBoundingClientRect();
      const left = box.width < w * 0.61;
      const upper = scope.querySelector('.hm-top').getBoundingClientRect().bottom - rect.top + 4;
      const top = left ? upper : Math.min(h * 0.44, box.bottom - rect.top + 5);
      return { ...normal, top, left: left ? box.right - rect.left + 6 : 0 };
    }
    details.addEventListener(
      'toggle',
      () => {
        breakdown();
        redraw();
      },
      { signal },
    );
    return {
      update,
      show,
      hide,
      change,
      frame,
      select,
      get selected() {
        return selected;
      },
      get active() {
        return !panel.hidden;
      },
      get fabric() {
        return fabric;
      },
      get map() {
        return map;
      },
    };
  }
  S.HomeShirt = Object.freeze({ markup, trigger, create });
})(globalThis);
