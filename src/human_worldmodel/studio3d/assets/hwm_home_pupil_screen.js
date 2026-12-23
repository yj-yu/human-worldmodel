/* Controlled display responses. All light conditions are labels only.
 * Percent change of diameter from trial onset. No display flicker or camera.
 * PUPIL_SCREEN_PROTOCOL.md describes the held-out evaluation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    data = S.PupilTasks;
  const kinds = ['current', 'last', 'offset'];
  const initial = { layout: 'four', pixel_surface: 20000, color_mode: 'green', frequency: 13, obs: -6 };
  const pad = (x) => (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  function request(s) {
    // One hypothetical observation at 0.5 s. Never combine it with room
    // illuminance or an action that would change the day.
    const m =
      /^(?:동공\s*(?:4\s*초\s*)?(?:실험|반응\s*재생|반응\s*실험)|(?:show\s+)?pupil\s+(?:4\s*s(?:econd)?s?\s+)?(?:experiment|trial|response\s+replay))(?:\s+0\.5(?:0)?\s*(?:초|s|seconds?)\s*(?:에서|에|at|,)?\s*([+\-−]?\d{1,2}(?:\.\d)?)\s*%)?\s*(?:보기|보여\s*줘)?[.!?]*$/u.exec(
        s,
      );
    if (!m) return;
    if (!m[1]) return { task: {} };
    const obs = Number(m[1].replace('−', '-'));
    if (obs < -10 || obs > 4) throw new RangeError('eyeTrialRange');
    return { task: { obs } };
  }
  function predict(options = {}) {
    const cfg = { ...initial, ...options },
      { layout, obs } = cfg;
    if (!['one', 'four'].includes(layout) || !Number.isFinite(obs) || obs < -10 || obs > 4)
      throw new RangeError('eyeTrialRange');
    const model = data[layout],
      indices = [0];
    let n = 1;
    for (const [key, levels] of Object.entries(data.levels)) {
      const j = levels.indexOf(cfg[key]);
      if (j === -1) throw new RangeError('eyeTrialRange');
      indices.push(n + j);
      n += levels.length;
    }
    function apply(matrix, x = 0) {
      return matrix[0].map((_, i) => indices.reduce((a, j) => a + matrix[j][i], x ? x * matrix[n][i] : 0));
    }
    const current = apply(model.current),
      last = apply(model.last, obs);
    const offset = current.slice(20).map((v) => v - current[10] + obs);
    return { cfg, current, last, offset, mae: model.mae, trials: model.trials, people: model.people };
  }
  function csv(p) {
    const { layout, pixel_surface, color_mode, frequency, obs } = p.cfg;
    const rows = [
      'layout,pixel_surface,color_mode,nominal_hz,t_s,example_baseline_mm,hypothetical_pct,stimulus_pct,learned_pct,offset_pct,derivation,source_doi,source_license',
    ];
    const f = (x) => x.toFixed(6);
    for (const [i, y] of p.current.entries()) {
      rows.push(
        [
          layout,
          pixel_surface,
          color_mode,
          frequency,
          (i / data.rate).toFixed(2),
          4,
          i === 10 ? obs : '',
          f(y),
          i < 20 ? '' : f(p.last[i - 20]),
          i < 20 ? '' : f(p.offset[i - 20]),
          data.credit,
          data.source,
          data.license,
        ].join(','),
      );
    }
    return rows.join('\r\n') + '\r\n';
  }
  const names = (t) => ({
    current: t('조건 평균', 'Stimulus'),
    last: t('학습 예측', 'Learned'),
    offset: t('차이 유지', 'Offset'),
  });
  function markup(t, btn) {
    const labels = names(t);
    const choice = (key, title, levels, describe) =>
      `<select id="hm-tr-${key}" aria-label="${title}" title="${title}">${levels.map((l) => `<option value="${l}" ${l === initial[key] ? 'selected' : ''}>${describe(l)}</option>`).join('')}</select>`;
    const colors = { red: t('빨강', 'Red'), green: t('초록', 'Green'), white: t('흰색', 'White') };
    const mae = t(
      '참가자를 한 명씩 제외해 평가한 평균 절대 오차',
      'Mean absolute error, holding out one participant at a time',
    );
    return `<div id="hm-eye-trial" hidden>
    <div class="hm-tr-controls">
      <div class="hm-tr-choices">
       ${choice('layout', t('화면 배치', 'Layout'), ['one', 'four'], (l) => (l === 'one' ? t('도형 1개', 'Single') : t('도형 4개', '2 × 2')))}
       ${choice('pixel_surface', t('면적 지표 · 픽셀 수', 'Area label · pixels'), data.levels.pixel_surface, (l) => l.toLocaleString('en-US') + ' px')}
       ${choice('color_mode', t('색', 'Colour'), data.levels.color_mode, (l) => colors[l])}
       ${choice('frequency', t('명목 주파수', 'Nominal frequency'), data.levels.frequency, (l) => l + ' Hz')}
      </div>
      <label class="hm-tr-observation" for="hm-tr-obs">
       <span>${t('0.5초 가정', 'At 0.5 s')}</span>
       <input id="hm-tr-obs" type="range" min="-10" max="4" step="0.1" value="-6" aria-label="${t('0.5초의 가상 지름 변화율', 'Hypothetical diameter change at 0.5 s')}"/>
       <output for="hm-tr-obs" id="hm-tr-input"></output>
      </label>
      <div class="hm-tr-kinds">
       ${kinds.map((k) => btn('eye-' + k, labels[k], `<span><i></i>${labels[k]}</span><small id="hm-tr-mae-${k}"></small>`, '', 'id="hm-tr-' + k + '" aria-pressed="false"')).join('')}
      </div>
      <div id="hm-tr-errors" title="${mae}"></div>
    </div>
    <div class="hm-tr-monitor">
     <div id="hm-tr-readout">
       <strong id="hm-tr-time"></strong>
       <span id="hm-tr-pct"></span>
       <span id="hm-tr-size"></span>
     </div>
     <svg id="hm-tr-chart" viewBox="0 0 340 92" preserveAspectRatio="none" role="img" aria-label="${t('자극 후 시간에 따른 동공 지름 변화율', 'Pupil diameter change versus time since trial onset')}">
       <g id="hm-tr-grid"></g>
       <path id="hm-tr-cursor"></path>
       <circle id="hm-tr-value" r="3.5"></circle>
     </svg>
     <div class="hm-tr-playback">
       ${btn('eye-play', t('재생', 'Play'), S.WorldView.icon('play', 15), '', 'id="hm-tr-play"')}
       <input id="hm-tr-seek" type="range" min="0" max="79" step="1" aria-label="${t('실험 재생 위치', 'Trial time')}"/>
       ${btn('eye-csv', t('세 곡선 CSV 저장', 'Save three curves as CSV'), 'CSV', '', 'id="hm-tr-csv"')}
     </div>
    </div>
    <div id="hm-tr-notice"><span>${t('가상 기준 4 mm · 6명 · 실제 점멸 없음', '4 mm example · 6 people · no flicker')}</span>${S.WorldView.research(t, 'pupil')}</div>
   </div>`;
  }
  const x = (i) => 29 + (306 * i) / 79;
  function plot(p, kind) {
    // Keep the vertical scale fixed while the measurement is dragged.
    const y = (v) => 10 + (12 - v) * 2.15;
    const line = (k) => {
      const off = k === 'current' ? 0 : 20;
      const path = p[k]
        .map((v, j) => (j === 0 ? 'M' : 'L') + x(j + off).toFixed(1) + ' ' + y(v).toFixed(2))
        .join('');
      return `<path class="hm-tr-line ${k}" d="${path}" opacity="${k === kind ? 1 : 0.73}" stroke-width="${k === kind ? 2.5 : 1.5}"/>`;
    };
    const axes = [10, 0, -10]
      .map(
        (v) =>
          `<path d="M29 ${y(v)}H335"/><text x="24" y="${y(v) + 3}" text-anchor="end">${v}${v > 0 ? '%' : ''}</text>`,
      )
      .join('');
    const ticks = [0, 10, 20, 40, 60, 79]
      .map(
        (i) =>
          `<path d="M${x(i)} 8V76"/><text x="${x(i)}" y="88" text-anchor="${i === 79 ? 'end' : 'middle'}">${i / data.rate}${i === 79 ? ' s' : ''}</text>`,
      )
      .join('');
    return {
      y,
      markup:
        axes +
        ticks +
        `<rect x="${x(10)}" y="8" width="${x(10)}" height="68" opacity=".06" fill="currentColor"/>` +
        [...kinds.filter((k) => k !== kind), kind].map(line).join('') +
        `<circle cx="${x(10)}" cy="${y(p.cfg.obs)}" r="3.5" fill="#e6b6fc" stroke="#132431"/>`,
    };
  }
  function create({ panel, scope, t, signal, redraw, interactive, save }) {
    const $ = (id) => scope.querySelector('#hm-tr-' + id);
    const trial = scope.querySelector('#hm-eye-trial');
    const title = panel.querySelector('header strong');
    const compare = scope.querySelector('#hm-eye-compare');
    const controls = scope.querySelector('#hm-eye-series');
    const back = scope.querySelector('#hm-eye-back');
    const seek = $('seek'),
      obs = $('obs'),
      play = $('play');
    let p,
      graph,
      kind = 'current',
      index = 0,
      mm = 4,
      running = false,
      frac = 0;
    const active = () => !trial.hidden;
    const first = () => (kind === 'current' ? 0 : 20);
    function track(i) {
      index = Math.min(79, Math.max(first(), i));
      const v = p[kind][index - first()];
      mm = 4 * (1 + v / 100);
      const seconds = (index / data.rate).toFixed(2) + ' s';
      $('time').textContent = seconds;
      $('pct').textContent = pad(v);
      $('size').textContent = mm.toFixed(2) + ' mm';
      $('cursor').setAttribute('d', `M${x(index)} 5V76`);
      $('value').setAttribute('cx', x(index));
      $('value').setAttribute('cy', graph.y(v));
      seek.value = String(index);
      seek.setAttribute('aria-valuetext', seconds + ' · ' + pad(v));
    }
    function draw() {
      const cfg = { obs: obs.valueAsNumber };
      for (const k of ['layout', ...Object.keys(data.levels)]) {
        cfg[k] = ['pixel_surface', 'frequency'].includes(k) ? Number($(k).value) : $(k).value;
      }
      p = predict(cfg);
      graph = plot(p, kind);
      $('grid').innerHTML = graph.markup;
      for (const k of kinds) {
        $(k).setAttribute('aria-pressed', String(kind === k));
        $('mae-' + k).textContent = p.mae[k].toFixed(2) + ' pp';
      }
      $('errors').textContent =
        t('참가자별 교차검증 MAE · ', 'Held-out MAE · ') +
        p.trials.toLocaleString('en-US') +
        t('회 · 1–3.95초', ' trials · 1–3.95 s');
      obs.setAttribute('aria-valuetext', pad(cfg.obs));
      $('input').textContent = pad(cfg.obs);
      trial.dataset.curve = kind;
      seek.min = String(first());
      track(index);
    }
    function animate(on) {
      if (on === running) return;
      running = on;
      frac = 0;
      const label = on ? t('일시 정지', 'Pause') : t('재생', 'Play');
      play.setAttribute('aria-label', label);
      play.title = label;
      play.innerHTML = S.WorldView.icon(on ? 'pause' : 'play', 15);
      if (on && index === 79) track(first());
      redraw();
    }
    function stop() {
      animate(false);
    }
    function show(options) {
      stop();
      const open = !!options;
      trial.hidden = !open;
      controls.hidden = open;
      compare.hidden = open;
      back.hidden = !open;
      panel.dataset.task = String(open);
      title.textContent = open ? t('4초 실험', '4 s trial') : t('빛과 동공', 'Light and pupil');
      if (open) {
        if (options.obs !== undefined) obs.value = String(options.obs);
        kind = options.obs !== undefined ? 'last' : 'current';
        index = first();
        draw();
      }
      redraw();
    }
    function command(name) {
      if (name === 'screen' || name === 'back') {
        show(name === 'screen' ? {} : null);
        (active() ? back : scope.querySelector('[data-hm="eye-screen"]')).focus({ preventScroll: true });
        return true;
      }
      if (!active()) return false;
      if (name === 'play') animate(!running);
      else if (name === 'csv')
        save(new Blob([csv(p)], { type: 'text/csv;charset=utf-8' }), 'home-pupil-' + p.cfg.layout + '.csv');
      else if (kinds.includes(name)) {
        stop();
        kind = name;
        draw();
        redraw();
      } else return false;
      return true;
    }
    function advance(dt) {
      if (!running) return false;
      frac += Math.min(dt, 0.3) * data.rate;
      const n = Math.floor(frac);
      frac -= n;
      if (n) track(index + n);
      if (index >= 79) stop();
      return running;
    }
    trial.addEventListener(
      'input',
      (e) => {
        if (!active()) return;
        stop();
        if (e.target === seek) track(seek.valueAsNumber);
        else {
          if (e.target === obs && kind === 'current') kind = 'last';
          draw();
        }
        interactive();
      },
      { signal },
    );
    $('chart').addEventListener(
      'click',
      (e) => {
        const b = e.currentTarget.getBoundingClientRect();
        stop();
        const target = Math.round(((((e.clientX - b.left) / b.width) * 340 - 29) * 79) / 306);
        if (target < first()) {
          kind = 'current';
          draw();
        }
        track(target);
        interactive();
      },
      { signal },
    );
    root.addEventListener('blur', stop, { signal });
    document.addEventListener('visibilitychange', stop, { signal });
    return {
      show,
      command,
      advance,
      stop,
      active,
      get mm() {
        return mm;
      },
    };
  }
  S.HomePupilScreen = Object.freeze({ request, predict, csv, markup, create });
})(globalThis);
