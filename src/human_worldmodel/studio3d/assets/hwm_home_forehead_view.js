/* A reversible comparison. House time and diary actions stay under the
 * player's control. Every frame, metric and download reads the same pair. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    F = S.HomeForehead;
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  const microlitres = (value) => (1000 * value).toFixed(1);
  const clock = (day, at) => S.WorldView.clock((day.start + at) % 1440);
  const sides = ['room', 'fan'];
  const controls = {
    air: [0.1, 4, 0.1, 'm/s', '휴식 풍속 B', 'Rest air B'],
    watts: [50, 200, 1, 'W', '자전거', 'Bike'],
    work: [0, 60, 1, 'min', '운동', 'Exercise'],
    rest: [1, 60, 1, 'min', '회복', 'Recovery'],
    temperature: [20, 36, 1, '°C', '실내 온도', 'Temperature'],
    humidity: [0, 100, 1, '%', '상대 습도', 'Humidity'],
  };
  function request(text) {
    const query = text
      .toLowerCase()
      .trim()
      .replace(/[?.!]+$/u, '');
    if (
      /^(?:이마(?:에)?\s*(?:남은\s*)?땀(?:을|이)?\s*(?:보여\s*줘|얼마나\s*남았어|보기|기록)?|(?:(?:show|check)\s+(?:my\s+)?)?forehead sweat(?: history)?)$/u.test(
        query,
      )
    )
      return { compare: false };
    const m =
      /^(?:이마\s*땀\s*(?:비교|실험)|(?:compare forehead sweat|forehead sweat comparison))\s*[, ]*([\s\S]*)$/u.exec(
        query,
      );
    if (!m) return;
    const options = { compare: true };
    const units = {
      w: 'watts',
      'm/s': 'air',
      '℃': 'temperature',
      '°c': 'temperature',
      도: 'temperature',
      '%': 'humidity',
    };
    let words = m[1].replace(/(\d+(?:\.\d+)?)\s*(m\/s|w|℃|°c|도|%|분|min(?:utes?)?)/gu, (_, value, unit) => {
      const key = units[unit] ?? (options.work === undefined ? 'work' : 'rest');
      const [lo, hi, step] = controls[key];
      const number = Number(value);
      if (
        Object.hasOwn(options, key) ||
        number < lo ||
        number > hi ||
        Math.abs(Math.round(number / step) - number / step) > 1e-8
      )
        throw new RangeError('forehead');
      options[key] = number;
      return ' ';
    });
    words = words.replace(
      /실내\s*자전거|자전거|타고|운동|휴식|회복|쉬기|선풍기|풍속|습도|온도|\b(?:bike|ride|for|then|at|rest|recover|fan|air)\b/gu,
      '',
    );
    if (words.replace(/[\s,·]+/gu, '')) throw new RangeError('forehead');
    return options;
  }
  function markup(t, btn) {
    const { icon } = S.WorldView;
    const title = t('이마에 남은 땀', 'Forehead sweat');
    const button = (key, label, body = '', extra = '') =>
      btn('forehead-' + key, label, body, '', `id="hf-${key}" ${extra}`);
    const control = (key) => {
      const [lo, hi, step, , ko, en] = controls[key];
      return `<div class="hf-setting"><label for="hf-${key}">${t(ko, en)}</label>
     <input id="hf-${key}" min="${lo}" max="${hi}" step="${step}" type="range">
     <output for="hf-${key}" id="hf-out-${key}"></output></div>`;
    };
    const card = (key) =>
      button(
        key,
        t('풍속 선택', 'Select airflow'),
        `<span><i></i><span id="hf-name-${key}"></span></span>
     <b id="hf-value-${key}"></b><small> µL</small>`,
        'aria-pressed="false"',
      );
    const stat = (key, label) => `<dt>${label}</dt><dd id="hf-${key}"></dd>`;
    return (
      btn(
        'forehead',
        title + ' (J)',
        icon('water', 16) + t('이마 땀', 'Sweat') + ' <kbd>J</kbd>',
        'hm-glass',
        'id="hm-forehead-start" aria-keyshortcuts="J" aria-controls="hm-forehead"',
      ) +
      `
   <div id="hm-forehead-wipe" hidden>
     <span data-side="room">A</span><span data-side="fan">B</span>
     <i aria-hidden="true"></i>
     <input type="range" min="0" max="100" value="50" id="hf-partition" aria-label="${t('얼굴에서 A와 B 사이 경계 이동', 'Slide between A and B on the face')}">
     <b aria-hidden="true"><svg viewBox="0 0 30 20"><path d="M10 5L5 10L10 15M20 5L25 10L20 15" /></svg></b>
   </div>
   <aside id="hm-forehead" hidden class="hm-glass" aria-label="${title}">
     <header>${icon('water', 18)}<strong>${title}</strong>
       ${button('zoom', t('이마 확대 또는 복원', 'Zoom or reset forehead'), icon('lens', 16), 'aria-pressed="false"')}
       ${button('save', t('이마 수분 계산 저장', 'Save forehead water history'), 'CSV')}
       ${button('close', t('이마 땀 닫기 (J)', 'Close forehead (J)'), icon('close', 16))}
     </header>
     <div class="hf-switch">
       ${button('history', t('생활 기록', 'History'))}
       ${button('compare', t('풍속 비교', 'Airflow test'), icon('wind', 15) + t('풍속 비교', 'Airflow test'))}
     </div>
     <p role="status" id="hf-error" hidden></p>
     <div id="hf-readings">${card('room')}
      ${button('wipe', t('한 얼굴에서 좌우로 비교', 'Compare sides of one face'), '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 1v22M9 5H3v14h6M15 5h6v14h-6"/></svg>', 'aria-pressed="false" aria-controls="hm-forehead-wipe"')}
      ${card('fan')}</div>
     <div id="hf-stamp"><strong id="hf-time"></strong><span id="hf-stage"></span><span id="hf-gap"></span></div>
     <div id="hf-graph">
       <svg viewBox="0 0 344 72" preserveAspectRatio="none" aria-hidden="true">
         <path d="M6 6H338M6 36H338M6 66H338" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-dasharray="3 4"/>
         <path id="hf-fill" fill="currentColor" opacity=".08"/>
         <path id="hf-split" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 3"/>
         ${sides.map((k) => `<g id="hf-line-${k}"><path id="hf-trace-${k}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/></g>`).join('')}
         <path id="hf-cursor" stroke="#fffd"/>
         ${sides.map((k) => `<circle id="hf-point-${k}" r="3.7" stroke="#17252b" fill="currentColor" stroke-width="1.5"/>`).join('')}
       </svg>
       <div><span id="hf-first"></span><span id="hf-peak"></span><span id="hf-last"></span></div>
     </div>
     <div id="hf-controls">
       ${button('play', t('재생 또는 일시정지', 'Play or pause'), icon('play', 14), 'aria-pressed="false"')}
       <input type="range" min="0" max="1" id="hf-seek" aria-label="${t('가상 분 선택', 'Choose simulated minute')}">
       ${button('split-time', t('회복 시작으로 이동', 'Seek recovery'), t('회복 시작', 'Recovery'))}
     </div>
     <p id="hf-tip"></p>
     <div id="hf-what">
       ${control('air')}
       <details id="hf-tune"><summary><span>${t('운동과 환경', 'Work & room')}</span><small id="hf-settings"></small></summary>
         ${['watts', 'work', 'rest', 'temperature', 'humidity'].map(control).join('')}
         <p>${t('이동 없이 같은 조건에서 운동합니다. 회복할 때만 B의 바람을 바꿉니다. 운동을 0분으로 두면 지금부터 바로 쉽니다.', 'Both trials start in place. B changes only the air speed during recovery. Set exercise to zero to rest immediately.')}</p>
         <p id="hf-clip" hidden>${t('가상 체력에 맞춰 운동 부하를 제한했습니다.', 'Workload limited by the simulated fitness setting.')}</p>
       </details>
     </div>
     <div id="hf-rates">${[
       ['added', t('분비', 'Secreted')],
       ['loss', t('증발', 'Evaporated')],
       ['spill', t('흐름', 'Runoff')],
     ]
       .map(([k, label]) => `<div><small>${label}</small><b id="hf-${k}"></b></div>`)
       .join('')}<small>µL/min</small></div>
     <details id="hf-balance"><summary>${t('전신과 셔츠의 수분량', 'Body and shirt totals')}</summary>
       <dl>${stat('input', t('전신 추가 땀', 'Extra sweat'))}${stat('shirt', t('셔츠로 이동', 'To shirt'))}
       ${stat('total', t('이마로 이동', 'To forehead'))}${stat('other', t('그 밖의 부위', 'Elsewhere'))}</dl>
       <dl>${stat('remaining', t('이마에 남음', 'On forehead'))}${stat('vapor', t('이마에서 증발', 'Evaporation'))}
       ${stat('drain', t('이마에서 흘러내림', 'Runoff'))}</dl><p id="hf-mode"></p>
     </details>
     <details id="hf-notes"><summary>${t('부위별 가정과 논문 비교', 'Allocation & study check')}</summary>
       <label for="hf-model">${t('발한량 배분', 'Allocation')}</label>
       <select id="hf-model">
         <option value="site">${t('이마', 'Forehead')} · ×3.67</option>
         <option value="head">${t('머리 평균', 'Head average')} · ×2.66</option>
         <option value="even">${t('고르게', 'Uniform')} · ×1.00</option>
       </select>
       <p id="hf-method"></p>
       <p>${t('운동 중 이마의 면적당 발한량을 전신 평균의 3.67배로 가정했습니다. Baker 등(2019)의 11명 평균은 낮은 강도에서 약 4.57배, 중간 강도에서 약 5.92배였습니다. 두 조건 모두 낮게 추정했습니다.', 'The default uses 3.67 times the average flux during exercise. Baker et al. (2019) report about 4.57 and 5.92 at low and moderate intensities in 11 athletes. The default underestimates both means.')}</p>
       <p>${t('물막 두께와 방울 모양은 시각화 가정입니다. 개인의 수분 상태나 탈수를 판단할 수 없습니다.', 'Film depth and bead shapes are illustrative. Personal hydration and dehydration cannot be inferred.')}</p>
       <small>Taylor &amp; Machado-Moreira (2013) · Baker et al. (2019) · Jaiswal et al. (2024)</small>
     </details>
   </aside>`
    );
  }
  function create({ scope, t, signal, redraw, interactive, save, shirt }) {
    const panel = scope.querySelector('#hm-forehead'),
      $ = (k) => panel.querySelector('#hf-' + k);
    const overlay = scope.querySelector('#hm-forehead-wipe'),
      slider = scope.querySelector('#hf-partition');
    let divide = true;
    const split = () => divide && !flat && !!paired;
    const set = (k, v) => {
      $(k).textContent = v;
    };
    const press = (k, active) => $(k).setAttribute('aria-pressed', String(active));
    const stamp = (at) => clock(day, at);
    const unit = (key) => (controls[key][3] === 'min' ? t('분', ' min') : ' ' + controls[key][3]);
    const label = (key) => $(key).valueAsNumber.toFixed(key === 'air' ? 1 : 0) + unit(key);
    const mark = (k, y) => $(k).setAttribute('d', y);
    const duration = (n) => n + t('분', ' min');
    const volume = (m) => m.toFixed(3) + ' mL';
    const model = () => $('model').value;
    let day,
      paired,
      point,
      branch,
      at,
      begin,
      end,
      playing = false,
      elapsed = 0,
      flat = false,
      peak = 0,
      compare = false;
    const selected = () => (paired ? paired[branch] : day);
    function play(on) {
      playing = on;
      elapsed = 0;
      press('play', on);
      $('play').innerHTML = S.WorldView.icon(on ? 'pause' : 'play', 14);
    }
    const x = (m) => 6 + (332 * (m - begin)) / Math.max(1, end - begin);
    const y = (v) => 66 - (60 * v) / peak;
    function graph() {
      const groups = paired ? sides : ['room'];
      const points = groups.map((key) =>
        Array.from(
          { length: end - begin + 1 },
          (_, i) => F.read(paired ? paired[key] : day, model(), i + begin).retained,
        ),
      );
      peak = Math.max(0.001, ...points.flat());
      for (const [i, key] of groups.entries()) {
        const xy = points[i].map((v, j) => x(j + begin).toFixed(2) + ' ' + y(v).toFixed(2));
        const path = 'M' + xy.join('L');
        mark('trace-' + key, path);
        if (key === branch) mark('fill', path + 'L' + x(end) + ' 66L6 66Z');
      }
      mark('split', paired ? 'M' + x(paired.split) + ' 3V69' : '');
      set('peak', t('최대 ', 'Max ') + microlitres(Math.max(...points.flat())) + ' µL');
      set('first', stamp(begin));
      set('last', stamp(end));
      $('seek').min = String(begin);
      $('seek').max = String(end);
      $('seek').disabled = $('play').disabled = begin === end;
    }
    function summary() {
      const { face: p, shirt: g, other } = F.balance(selected(), model(), shirt.fabric, at);
      point = p;
      const code = paired ? (branch === 'room' ? 'A' : 'B') : '';
      $('rates').dataset.source = code;
      $('balance').dataset.source = code;
      set('input', volume(g.input));
      set('shirt', volume(Math.max(0, g.input - g.outside)));
      set('total', volume(p.input));
      set('other', volume(other));
      set('remaining', volume(p.retained));
      set('vapor', volume(p.evaporated));
      set('drain', volume(p.runoff));
      const mode = day.person.thermalSweat ? t('열수지', 'Heat balance') : t('활동 기준', 'Activity rule');
      const fabric = shirt.fabric === 'cotton' ? t('면', 'Cotton') : t('폴리에스터', 'Polyester');
      set('mode', [mode, fabric, t('집에 들어온 뒤 누적', 'Cumulative since entry')].join(' · '));
      set('added', at > begin ? microlitres(p.added) : '—');
      set('loss', at > begin ? microlitres(p.loss) : '—');
      set('spill', at > begin ? microlitres(p.drained) : '—');
      const rs = F.regions[model()];
      set(
        'method',
        t('면적 ', 'Area ') +
          (p.area * 1e4).toFixed(1) +
          ' cm² · ' +
          t('운동 ', 'Exercise ') +
          '×' +
          rs.active.toFixed(2) +
          ' · ' +
          t('그 외 ', 'Otherwise ') +
          '×' +
          rs.rest.toFixed(2) +
          ' · ' +
          t('평균 두께 ', 'Mean depth ') +
          p.depth.toFixed(2) +
          ' µm',
      );
    }
    function showTime(m) {
      at = clamp(Math.round(m), begin, end);
      $('seek').value = String(at);
      panel.dataset.at = String(at);
      panel.dataset.branch = branch;
      mark('cursor', 'M' + x(at) + ' 2V70');
      const rows = [];
      for (const k of paired ? sides : ['room']) {
        const d = paired ? paired[k] : day;
        const amount = F.read(d, model(), at).retained;
        rows.push(amount);
        const code = k === 'room' ? 'A' : 'B';
        const title = paired ? code + ' · ' + d.air.toFixed(1) + ' m/s' : t('생활 기록', 'Recorded');
        set('name-' + k, title);
        set('value-' + k, microlitres(amount));
        $(k).setAttribute('aria-label', title + ' · ' + microlitres(amount) + ' µL');
        press(k, branch === k);
        const marker = $('point-' + k);
        marker.setAttribute('cx', String(x(at)));
        marker.setAttribute('cy', String(y(amount)));
      }
      let stage = t('입장 후 ', 'Since entry ') + duration(at - begin);
      if (paired) {
        const rest = at - paired.split,
          delta = 1000 * (rows[1] - rows[0]);
        stage =
          at === begin
            ? t('시작', 'Start')
            : rest < 0
              ? t('운동 ', 'Bike ') + duration(at - begin)
              : rest === 0
                ? t('운동 끝', 'End of ride')
                : t('회복 ', 'Recovery ') + duration(rest);
        const gap = Math.round(delta * 10) / 10;
        set('gap', 'B−A ' + (gap > 0 ? '+' : '') + gap.toFixed(1) + ' µL');
      } else set('gap', '');
      set('time', stamp(at));
      set('stage', stage);
      $('seek').setAttribute('aria-valuetext', stamp(at) + ' · ' + stage);
      summary();
      set(
        'tip',
        paired
          ? t(
              '가상 비교 · 생활 기록과 집 시간은 그대로입니다.',
              'Preview only · Home time and history stay unchanged.',
            )
          : !day.log.length
            ? t(
                '지금은 입장 시점입니다. 풍속 비교로 운동 후 변화를 살펴보세요.',
                'At entry. Open Airflow test to explore exercise and recovery.',
              )
            : t(
                '생활 기록 · 시점을 바꿔도 기록은 유지됩니다.',
                'History · Reviewing a minute keeps your day intact.',
              ),
      );
    }
    function refresh(options = {}) {
      play(false);
      const input = {};
      for (const key of Object.keys(controls)) {
        input[key] = $(key).valueAsNumber;
        set('out-' + key, label(key));
        $(key).setAttribute('aria-valuetext', label(key));
      }
      $('watts').disabled = input.work === 0;
      set(
        'settings',
        [
          input.work ? label('watts') + ' × ' + label('work') : t('휴식만', 'No ride'),
          label('temperature'),
          label('humidity'),
        ].join(' · '),
      );
      let error = '';
      const prev = paired;
      paired = null;
      if (compare) {
        try {
          paired = F.pair(day, input);
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
          error = t(
            '남은 하루나 행동 수 한도를 넘습니다. 운동이나 회복을 줄이세요. 아래는 생활 기록입니다.',
            'The day or action limit was reached. Shorten the trial. Showing history below.',
          );
        }
      }
      begin = paired ? paired.begin : day.entry.at;
      end = paired ? paired.room.at : day.at;
      if (!paired) branch = 'room';
      panel.dataset.compare = String(!!paired);
      press('compare', compare);
      $('wipe').hidden = flat || !paired;
      press('wipe', split());
      overlay.hidden = !split();
      press('history', !compare);
      $('error').hidden = !error;
      set('error', error);
      $('what').hidden = !compare;
      $('clip').hidden = !paired?.clipped;
      $('split-time').hidden = $('fan').hidden = !paired;
      $('room').disabled = !paired;
      graph();
      let when = options.initial ? day.at : at;
      if (paired) {
        if (!prev || options.initial) when = paired.split + Math.min(3, input.rest);
        else if (at >= prev.split) when = paired.split + at - prev.split;
      }
      showTime(when);
    }
    function show(scene, options = {}, reduced, plan) {
      day = scene.shown;
      compare = !!options.compare;
      branch = 'room';
      flat = plan;
      divide = true;
      slider.value = '50';
      scope.dataset.forehead = 'true';
      panel.hidden = false;
      panel.scrollTop = 0;
      $('zoom').hidden = flat;
      $('tune').open = $('balance').open = $('notes').open = false;
      $('model').value = 'site';
      const defaults = {
        watts: 100,
        work: 12,
        rest: 20,
        air: day.air >= 2.9 ? 1 : 3,
        temperature: day.temperature,
        humidity: day.humidity,
      };
      for (const [key, v] of Object.entries(defaults)) $(key).value = String(options[key] ?? v);
      refresh({ initial: true });
      redraw();
    }
    function hide() {
      if (panel.hidden) return;
      play(false);
      panel.hidden = true;
      overlay.hidden = true;
      delete scope.dataset.forehead;
      day = paired = point = null;
      if (panel.contains(document.activeElement))
        scope.querySelector('#hm-surface').focus({ preventScroll: true });
    }
    function update(d) {
      if (panel.hidden || d === day) return;
      day = d;
      refresh({ initial: true });
      redraw();
    }
    function command(k) {
      if (panel.hidden) return;
      if (k === 'save') {
        return save(
          F.csv(day, model(), shirt.fabric, paired),
          paired ? 'forehead-airflow.csv' : 'forehead-history.csv',
        );
      }
      if (k === 'play') {
        if (at === end && !playing) showTime(begin);
        play(!playing && end > begin);
      } else {
        play(false);
        if (k === 'history' || k === 'compare') {
          compare = k === 'compare';
          refresh({ initial: true });
        } else if (paired && sides.includes(k)) {
          divide = false;
          press('wipe', false);
          overlay.hidden = true;
          branch = k;
          graph();
          showTime(at);
        } else if (paired && k === 'wipe') {
          divide = !divide;
          if (divide) slider.value = '50';
          press('wipe', split());
          overlay.hidden = !split();
        } else if (k === 'split-time' && paired) showTime(paired.split);
      }
      redraw();
    }
    function advance(dt, reduced, blocked) {
      if (!playing || panel.hidden) return false;
      if (blocked) {
        play(false);
        return false;
      }
      elapsed += Math.min(dt, 0.35);
      const step = clamp(12 / Math.max(1, end - begin), 0.064, 0.55);
      if (elapsed >= step) {
        const n = Math.floor(elapsed / step);
        showTime(at + n);
        elapsed -= n * step;
        if (at >= end) play(false);
      }
      return playing;
    }
    for (const key of [...Object.keys(controls), 'model', 'seek']) {
      $(key).addEventListener(
        'input',
        () => {
          if (panel.hidden) return;
          if (key === 'seek') {
            play(false);
            showTime($(key).valueAsNumber);
          } else if (key === 'model') {
            play(false);
            graph();
            showTime(at);
          } else refresh();
          interactive();
        },
        { signal },
      );
    }
    slider.addEventListener('input', interactive, { signal });
    const observe = new ResizeObserver(() => {
      if (!panel.hidden) redraw();
    });
    observe.observe(panel);
    signal.addEventListener('abort', () => observe.disconnect(), { once: true });
    function place(scene, portrait, w, h) {
      const card = panel.getBoundingClientRect(),
        rect = scope.getBoundingClientRect();
      const side = card.left - rect.left > w * 0.4;
      const frame = {
        top: scope.querySelector('.hm-top').getBoundingClientRect().bottom - rect.top + 8,
        bottom: side ? 12 : h - (card.top - rect.top) + 6,
        right: side ? w - (card.left - rect.left) + 6 : 0,
      };
      press('zoom', portrait.zoom >= 1.7);
      scene.forehead = point;
      if (flat) {
        scene.foreheadDiagram = (ctx) => diagram(ctx, frame, w, h);
        return;
      }
      if (split()) {
        const width = w - frame.right,
          height = h - frame.top - frame.bottom;
        const pct = slider.valueAsNumber;
        const left = (width * pct) / 100;
        Object.assign(overlay.style, { top: frame.top + 'px', width: width + 'px', height: height + 'px' });
        overlay.style.setProperty('--hf-edge', pct + '%');
        for (const k of sides) {
          const badge = overlay.querySelector('[data-side="' + k + '"]');
          badge.textContent = (k === 'room' ? 'A' : 'B') + ' · ' + paired[k].air.toFixed(1) + ' m/s';
          badge.hidden = (k === 'room' ? left : width - left) < 102;
        }
        slider.setAttribute('aria-valuetext', 'A ' + pct + '% · B ' + (100 - pct) + '%');
        scene.forehead = F.read(paired.room, model(), at);
        scene.foreheadB = F.read(paired.fan, model(), at);
        scene.foreheadLine = left / w;
      }
      scene.portrait = { ...portrait, frame, autoFocus: true };
      scene.follow = true;
      scene.plan = false;
    }
    // The canvas fallback is a scale of retained water depth. It uses
    // exactly the same cumulative measured-in-model volumes as WebGL.
    function diagram(ctx, frame, w, h) {
      const width = Math.max(10, w - frame.right);
      const height = Math.max(10, h - frame.top - frame.bottom);
      const middle = frame.top + height / 2;
      const light = ctx.createRadialGradient(
        0.5 * width,
        middle,
        0,
        0.5 * width,
        middle,
        Math.max(width, height),
      );
      light.addColorStop(0, '#25434b');
      light.addColorStop(1, '#09141d');
      ctx.save();
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const radius = Math.min(0.32 * height, (paired ? 0.19 : 0.35) * width, 164);
      const keys = paired ? sides : ['room'];
      for (const [i, key] of keys.entries()) {
        const p = F.read(paired ? paired[key] : day, model(), at);
        const tint = i ? '#90edec' : '#ffc388';
        ctx.save();
        ctx.translate(((i + 0.5) * width) / keys.length, middle);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#101d26';
        ctx.fill();
        ctx.strokeStyle = branch === key ? tint : '#b0bcc4';
        ctx.lineWidth = branch === key ? 2 : 1;
        ctx.stroke();
        ctx.save();
        ctx.clip();
        const depth = p.depth / F.depthLimit;
        ctx.globalAlpha = 0.51;
        ctx.fillStyle = tint;
        // The ordinate is depth, not a fraction of the disk's area.
        ctx.fillRect(-radius, (1 - 2 * depth) * radius, 2 * radius, 2 * depth * radius);
        ctx.restore();
        ctx.shadowBlur = 5;
        ctx.shadowColor = '#162231';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold ' + Math.floor(clamp(radius * 0.32, 12, 32)) + 'px system-ui';
        ctx.fillText(microlitres(p.retained), 0, -radius * 0.08);
        ctx.font = '12px system-ui';
        ctx.fillText('µL', 0, radius * 0.25);
        ctx.fillStyle = tint;
        ctx.fillText((paired ? (i ? 'B' : 'A') + ' · ' : '') + p.depth.toFixed(1) + ' µm', 0, radius + 15);
        ctx.restore();
      }
      ctx.restore();
    }
    return {
      show,
      hide,
      command,
      update,
      advance,
      place,
      get active() {
        return !panel.hidden;
      },
    };
  }
  S.HomeForeheadView = Object.freeze({ markup, create, request });
})(globalThis);
