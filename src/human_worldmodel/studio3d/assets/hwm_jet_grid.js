/* Equal-spaced starting phases. No probabilities, confidence levels
 * or physiological prevalence are implied by the area of a colour. */
(function (S) {
  'use strict';
  const J = S.Jets,
    { btn, opt } = S.JetMarkup;
  const metrics = { mgDl: 'mg/dL', ml: 'mL', mg: 'mg' };
  function markup({ t }) {
    const names = {
      left: t('좌 간격', 'Left interval'),
      right: t('우 간격', 'Right interval'),
      phaseL: t('좌 시작 위상', 'Left phase'),
      phaseR: t('우 시작 위상', 'Right phase'),
      width: t('한 번의 분출', 'Jet duration'),
      travel: t('요관 이동 시간', 'Travel time'),
      share: t('왼쪽에 보낼 비율', 'Left share'),
    };
    const item = ([key, [a, b]]) => {
      const unit = key.startsWith('phase') || key === 'share' ? '%' : 's';
      const field = `min="${a}" max="${b}" step=".1" data-jt-param="${key}" aria-label="${names[key]} (${unit})"`;
      return `<div class="jt-knob"><label for="jt-in-${key}">${names[key]}</label><input type="range" ${field} id="jt-range-${key}">
   <span><input id="jt-in-${key}" type="number" ${field}> ${unit}</span></div>`;
    };
    const control = `<div class="jt-section">
  <h3>${t('도착 시점을 바꾸면', 'Change the arrivals')}</h3>
  <p>${t('같은 하루에서 소변과 포도당이 방광에 도착하는 시간을 바꿔 보세요. 이 실험은 원래 하루를 수정하지 않습니다.', 'Keep the day’s production and vary its delivery. The original day stays intact.')}</p>
  <label class="jt-line">${t('분출 기준', 'Trigger')}<select id="jt-mode">${opt('time', t('시간이 지나면', 'Regular interval'))}${opt('fill', t('기준량이 차면', 'Fill to a target'))}</select></label>
  <div class="jt-knobs">${Object.entries(J.limits).map(item).join('')}</div>
  <div class="jt-line">${btn('defaults', t('기본값', 'Reset'))}${btn('sync', t('시작 맞추기', 'Align phases'))}${btn('inspect', t('3D로 보기', 'View in 3D'))}</div>
  <p id="jt-policy"></p><small id="jt-delay"></small>
  <p id="jt-grid-warning" class="jt-caution"></p>
  </div>`;
    return `<div class="jt-grid-layout">${control}
  <div class="jt-section">
   <div class="jt-line"><h3>${t('시작 위상 64쌍', '64 starting pairs')}</h3><span class="jt-advance"></span>
   <select id="jt-field" aria-label="${t('비교할 값', 'Grid value')}">${Object.entries(metrics)
     .map(([k, u]) => opt(k, u))
     .join('')}</select></div>
   <div id="jt-now" class="jt-big"></div>
   <small id="jt-fixed"></small>
   <div class="jt-tile-frame">
    <div class="jt-axes"><span>${t('왼쪽 ↓', 'Left ↓')}</span><span>${t('오른쪽 →', 'Right →')}</span></div>
    <div id="jt-tiles" aria-label="${t('칸을 선택해 두 시작 위상 적용', 'Select two starting phases')}"></div>
    <div class="jt-scale"><b id="jt-low"></b><i></i><b id="jt-high"></b></div>
   </div>
   <div id="jt-hint"></div>
   <small>${t('각 칸은 한 가지 가정입니다. 선택해 두 위상을 적용하세요. 색은 현재 범위에 맞춰지며 확률을 나타내지 않습니다. 배뇨 시각에는 배출 직전 값을 사용합니다.', 'Choose a tile to apply both phases. Colour spans this grid’s own range. Every tile is one scenario with no assigned probability. At a void the grid uses pre-void values.')}</small>
  </div>
  <div class="jt-section">
    <h3>${t('시간에 따른 보존량', 'Where each amount went')}</h3>
    <div id="jt-ledger-table"></div>
    <p id="jt-error"></p>
    <div class="jt-line">${btn('grid-save', t('64칸 CSV', 'Grid CSV'))}${btn('ledger-save', t('수지 CSV', 'Balance CSV'))}</div>
    <small>${t('위상은 한 주기에서 첫 분출이 가장 강한 위치입니다. 좌우 모두 고정한 포도당과 수분 비율로 나뉩니다. 시간과 주기는 가정이며 관찰된 개인의 움직임을 나타내지 않습니다.', 'Phase places the first peak within a period. Both substances use the same split. The intervals and travel time are assumptions about this synthetic day.')}</small>
  </div></div>`;
  }
  const fmt = (x, n = 4) => (x == null ? '—' : x.toFixed(n));
  function ledger(plan, f, l, after) {
    const { t } = l;
    const q = f.bladder;
    const removed =
      after || !q.event
        ? q.removed
        : { ml: q.removed.ml - q.event.out.ml, mg: q.removed.mg - q.event.out.mg };
    return [
      [t('시작 방광', 'Initial bladder'), plan.alternative.initial],
      [t('시작 경로', 'Initial transit'), plan.initial],
      [t('이후 생성', 'Produced'), f.formed],
      [t('도착 전 대기', 'Held'), f.held],
      [t('묶음 대기', 'Queued'), f.waiting],
      [t('요관 안', 'In ureters'), f.pipe],
      [t('방광 안', 'In bladder'), after ? q.after : q.before],
      [t('배출 누적', 'Withdrawn'), removed],
    ];
  }
  function create(ui, l, params) {
    const { el, set, on } = ui,
      { t } = l;
    let data = [],
      tiles = [];
    const host = el('tiles'),
      metric = el('field');
    const tip = (j) => {
      const p = data[j];
      if (!p) return;
      set('hint', tiles[j].title);
    };
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.pair = i;
      host.append(b);
      tiles.push(b);
      on(b, 'pointerenter', () => tip(i));
      on(b, 'focus', () => tip(i));
      on(b, 'click', () => {
        const { phaseL, phaseR } = data[i];
        params({ phaseL, phaseR });
        tip(i);
      });
      on(b, 'keydown', (e) => {
        const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
        if (dir) {
          e.preventDefault();
          tiles[i + dir]?.focus();
        }
      });
    }
    function update(cfg) {
      for (const [k, x] of Object.entries(cfg)) {
        if (k === 'mode') {
          el(k).value = x;
          continue;
        }
        for (const p of ['range-', 'in-'])
          if (+el(p + k).value !== x || !el(p + k).value) el(p + k).value = x;
      }
    }
    for (const field of ui.root.querySelectorAll('[data-jt-param]')) {
      const key = field.dataset.jtParam;
      on(field, field.type === 'range' ? 'input' : 'change', () => {
        if (!field.value || !field.checkValidity()) {
          field.value = el('range-' + key).value;
          return;
        }
        params({ [key]: Number(field.value) });
      });
    }
    on(el('mode'), 'change', () => params({ mode: el('mode').value }));
    on(metric, 'change', () => params({}));
    function draw(plan, f) {
      const { cfg: c } = plan;
      const field = metric.value,
        unit = metrics[field],
        base = f.fixed.before[field],
        val = f.bladder.before[field];
      update(c);
      const secs = t('초', 's');
      set(
        'policy',
        c.mode === 'time'
          ? t(
              '각각의 간격으로 분출합니다. 생성량이 늘면 한 번에 나오는 양이 커집니다.',
              'Each side keeps its interval. Extra production increases parcel size.',
            )
          : t('왼쪽·오른쪽 목표량', 'Left and right targets') +
              ' ' +
              fmt(plan.left.target, 3) +
              ' / ' +
              fmt(plan.right.target, 3) +
              ' mL. ' +
              t('생성량이 많을수록 주기가 짧아집니다.', 'More production shortens the interval.'),
      );
      const lag = [plan.left, plan.right].map((q) => fmt(q.steadyDelay, 1)).join(' / ');
      set(
        'delay',
        t('기준 생성량일 때 평균 지연', 'Mean lag at background production') +
          ' ' +
          lag +
          ' ' +
          secs +
          ' · ' +
          t('기본 모델', 'World') +
          ' ' +
          plan.source.delay +
          ' ' +
          secs,
      );
      set('now', fmt(val, 5) + ' ' + unit);
      set(
        'fixed',
        t('고정 지연', 'Fixed delay') +
          ' ' +
          fmt(base, 5) +
          ' · Δ ' +
          (base == null || val == null ? '—' : fmt(val - base, 5)) +
          ' ' +
          unit,
      );
      data = plan.sweep(f.t);
      const valid = data.map((p) => p[field]).filter(Number.isFinite);
      const a = valid.length ? Math.min(...valid) : null,
        b = valid.length ? Math.max(...valid) : null;
      const flat = b - a < 1e-9;
      set('low', fmt(a, 5));
      set('high', fmt(b, 5) + ' ' + unit);
      el('low').parentNode.classList.toggle('flat', flat);
      let selected;
      data.forEach((p, i) => {
        const value = p[field],
          q = flat ? 0.5 : (value - a) / (b - a),
          tile = tiles[i];
        const chosen = p.phaseL === c.phaseL % 100 && p.phaseR === c.phaseR % 100;
        if (chosen) selected = i;
        tile.setAttribute('aria-pressed', String(chosen));
        tile.style.setProperty(
          '--tile',
          value == null ? '#223845' : `rgb(${39 + 55 * q},${66 + 164 * q},${119 + 84 * q})`,
        );
        tile.title = `${t('좌', 'L')} ${p.phaseL}%  ·  ${t('우', 'R')} ${p.phaseR}%  ·  ${fmt(value, 5)} ${unit}`;
        tile.setAttribute('aria-label', tile.title);
      });
      const index = tiles.indexOf(document.activeElement);
      if (index >= 0 || selected != null) tip(index >= 0 ? index : selected);
      else set('hint', t('0~87.5% · 12.5%씩 변화', '0 to 87.5% in steps of 12.5%'));
      const rows = ledger(plan, f, l, false);
      el('ledger-table').innerHTML =
        `<table><thead><tr><th>${t('구간', 'Stage')}</th><th>mL</th><th>mg</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${fmt(v.ml, 3)}</td><td>${fmt(v.mg, 4)}</td></tr>`).join('')}</tbody></table>`;
      set(
        'error',
        t('시작량 + 생성량 − 남은 양 − 배출량', 'Initial + produced − remaining − withdrawn') +
          ' = ' +
          fmt(Math.abs(f.balance.ml), 6) +
          ' mL · ' +
          fmt(Math.abs(f.balance.mg), 6) +
          ' mg',
      );
    }
    return { draw, rows: () => data };
  }
  S.JetGrid = Object.freeze({ create, markup, ledger });
})(globalThis.HWMStudio);
