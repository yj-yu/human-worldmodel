(function (S) {
  'use strict';
  const P = S.ProjectionPhysics,
    D = S.ProjectionDrawing,
    colors = S.ProjectionPixels.colors;
  const fmt = (x, n = 1) => (Number.isFinite(x) ? x.toFixed(n) : '—');
  const sign = (x, n = 1) => (x > 0 ? '+' : '') + fmt(x, n).replace('-', '−');
  const percent = (x) => (x < 0.000001 ? x.toExponential(2) : x.toFixed(x < 0.1 ? 4 : 2));
  function create({ root, el, btn, l, t, clock }) {
    function txt(id, value) {
      const node = el(id),
        s = String(value);
      if (node.textContent !== s) node.textContent = s;
    }
    function pressed(k, v) {
      btn(k).setAttribute('aria-pressed', String(v));
    }
    function tag(a, b) {
      if (a.voided !== null && b.voided !== null && a.pre !== b.pre)
        return (a.pre ? l.before : l.after) + ' · ' + Math.round(a.volume) + ' mL';
      if (a.t !== b.t) return clock(a.t);
      if (a.shown !== b.shown) return t('흡기 ', 'Inhale ') + Math.round(a.shown) + ' mL';
      if (a.ventricle !== b.ventricle) return t('좌심실 ', 'LV ') + Math.round(a.ventricle) + ' mL';
      return clock(a.t);
    }
    function frameInfo(a) {
      return (
        clock(a.t) +
        ' · ' +
        (a.voided !== null
          ? (a.pre ? l.before : l.after) + ' · ' + t('방광 ', 'Bladder ') + Math.round(a.volume) + ' mL · '
          : '') +
        t('흡기 ', 'Inhaled ') +
        Math.round(a.shown) +
        ' mL'
      );
    }
    function controls(c, a, ref, pair, place, move) {
      for (const k in l.regions) pressed('at-' + k, k === place);
      for (const k in l.modes) pressed('mode-' + k, k === c.mode);
      pressed('pair', pair);
      pressed('match', c.match);
      txt('cut-title', c.match ? t('현재 단면', 'Current section') : t('같은 높이의 단면', 'Linked section'));
      pressed('drag', move);
      root.dataset.drag = move ? 'pan' : 'rotate';
      const event = a.voided !== null;
      for (const k of ['before', 'after']) {
        btn(k).hidden = !event;
        pressed(k, (k === 'before') === a.pre);
      }
      for (const [k, m] of [
        ['minute', 1],
        ['beat', 1000],
        ['breath', 1000],
        ['cortical', 100],
        ['gas', 100],
        ['gain', 100],
        ['energy', 1],
      ]) {
        const value = String(Math.round(c[k] * m));
        if (el(k).value !== value) el(k).value = value;
      }
      txt('minute-v', clock(a.t));
      txt('breath-v', Math.round(a.inspired) + ' mL');
      txt('beat-v', Math.round(a.ventricle) + ' mL');
      txt('glucose', fmt(a.glucose) + ' mg/dL');
      txt('fluid', fmt(a.volume, 0) + ' mL');
      txt(
        'urine',
        t('모의 요당 ', 'Urine glucose ') +
          (a.concentration == null
            ? t('계산할 액체 없음', 'No fluid')
            : fmt(a.concentration, 2) + ' mg/dL · ' + fmt(a.ratio, 5) + '% w/v'),
      );
      txt('compare', frameInfo(ref));
      txt('energy-v', c.energy + ' keV');
      txt('cortical-v', Math.round(c.cortical * 100) + '%');
      txt('gain-v', Math.round(c.gain * 100) + '%');
      txt('gas-v', Math.round(c.gas * 100) + '%');
      txt(
        'effective',
        t('지금 폐엽의 공기 비율 ', 'Current lobe air fraction ') +
          fmt(100 * a.gas) +
          '% · ' +
          t('흡기량 ', 'Inhaled ') +
          Math.round(a.inspired) +
          ' mL',
      );
      const excess = a.drawn !== a.volume || Math.abs(a.shown - a.inspired) > 1e-4;
      txt(
        'limit',
        excess
          ? t('그림에 반영된 방광액·흡기량', 'Fluid and inhalation shown') +
              ' · ' +
              Math.round(a.drawn) +
              ' / ' +
              Math.round(a.shown) +
              ' mL'
          : t('요당은 대사 모형에서 계산합니다.', 'Urine glucose uses the metabolic model.'),
      );
      el('mu').innerHTML = a.mu
        .map(
          (x, i) => `<div><i style="--pj-dot:${colors[i]}"></i>${l.names[i]}<b>${fmt(x * 10, 5)}</b></div>`,
        )
        .join('');
    }
    function notify(working) {
      root.dataset.pending = String(working);
      for (const k of ['csv', 'png', 'json']) btn(k).disabled = working;
    }
    function draw(job, layerOnly = false) {
      const {
        frame: f,
        view,
        col,
        row,
        distance,
        point,
        current: a,
        baseline: b,
        settings: c,
        pair,
        result: r,
        style,
      } = job;
      const yaw = ((Math.round((view.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const pitch = Math.round((view.pitch * 180) / Math.PI);
      txt('angle', yaw + '° / ' + pitch + '°');
      for (let i = 0; i < (pair || c.match ? 2 : 1); i++) {
        const mode = i ? style.second : c.mode;
        if (!layerOnly) D.film(el('film' + i), i ? r.pair : r.rgba, f);
        D.hud(
          el('hud' + i),
          f,
          col,
          row,
          c.match ? '' : l.modes[mode],
          c.match ? '' : mode === 'film' ? c.energy + ' keV' : clock(a.t),
          mode === 'delta',
        );
      }
      if (c.match && b) {
        txt('live', t('현재', 'Current') + '  ' + tag(a, b));
        txt('reference', t('기준', 'Ref') + '  ' + tag(b, a));
      }
      if (!r.line) return null;
      const q = P.sample(r.line, col, 0, a.mu);
      const delta = b && r.other && P.sample(r.other, col, 0, b.mu);
      const chosen = P.intervals(r.line, col);
      const earlier = delta ? P.intervals(r.other, col) : [];
      const cut = D.section(el('cut'), f, r.line, distance, col, r.other, t);
      D.stripe(el('path'), chosen, earlier);
      txt('height', t('측정점 높이 ', 'Height ') + fmt(point[1] * 100) + ' cm');
      txt('total', q ? fmt(q.total) : '—');
      txt('primary', q ? percent(q.primary * 100) : '—');
      txt('water', q ? fmt(q.water) : '—');
      const lengths = q?.lengths || [],
        values = [];
      for (let i = 0; i < 7; i++) {
        const n = lengths[i] || 0,
          base = delta?.lengths[i] || 0;
        if (!(n > 0 || base > 0)) continue;
        const diff = delta ? `<em class="${n > base ? 'pj-pos' : 'pj-neg'}">${sign(n - base)}</em>` : '';
        values.push(
          `<div><i style="--pj-dot:${colors[i]}"></i>${l.names[i]}<b>${fmt(n)} mm</b>${diff}</div>`,
        );
      }
      el('components').innerHTML =
        values.join('') ||
        `<small>${q ? t('빈 경로 · 몸 안쪽을 누르세요.', 'Clear path. Tap inside the body.') : t('경계 불일치로 제외한 점', 'Unpaired boundary. Point excluded.')}</small>`;
      const omitted = r.rejected + r.omitted;
      txt('excluded', omitted ? t('경계 오류 제외 광선 ', 'Unpaired rays excluded ') + omitted : '');
      el('diff').hidden = !b;
      el('secondary').hidden = !b;
      if (b)
        txt(
          'secondary',
          t('기준  ', 'Reference  ') +
            (delta
              ? fmt(delta.total) +
                ' mm  ·  ' +
                percent(delta.primary * 100) +
                ' %  ·  ' +
                fmt(delta.water) +
                ' mm H₂O'
              : '—'),
        );
      if (b) {
        const label =
          q && delta
            ? sign(q.water - delta.water, 2) +
              ' mm H₂O · ' +
              sign((q.primary - delta.primary) * 100, 3) +
              t(' %p', ' pp')
            : '—';
        el('diff').innerHTML =
          `<b>${label}</b><span class="pj-neg">− ${t('감쇠 감소', 'Less attenuation')}</span> · <span class="pj-pos">+ ${t('감쇠 증가', 'More')}</span>`;
        if (c.match) el('diff').innerHTML = '<b>' + label + '</b>' + t('현재 − 기준', 'Current − reference');
      }
      root.dataset.minute = a.t;
      root.dataset.pre = String(a.pre);
      root.dataset.volume = a.volume;
      root.dataset.row = row;
      root.dataset.col = col;
      root.dataset.mode = c.mode;
      root.dataset.energy = c.energy;
      root.dataset.excluded = omitted;
      root.dataset.quality = job.light ? 'preview' : 'full';
      txt(
        'indicator',
        clock(a.t) + ' · ' + (a.pre ? l.before : a.voided !== null ? l.after : fmt(a.hr, 0) + ' bpm'),
      );
      el('progress').hidden = true;
      return cut;
    }
    return { txt, pressed, notify, controls, draw };
  }
  S.ProjectionRead = Object.freeze({ create });
})(globalThis.HWMStudio);
