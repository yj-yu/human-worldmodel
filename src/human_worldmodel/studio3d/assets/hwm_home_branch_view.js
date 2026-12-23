/* Change the next decision without leaving the forecast. Clock time is
 * shared between the two views. Camera choice stays with the viewer. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.HomeBranch,
    B = S.HomeView,
    V = S.WorldView,
    J = S.HomeJourney;
  const priority = [
    'glucose',
    'bladder',
    'hr',
    'gut',
    'water',
    'insulin',
    'energy',
    'glucoseLoss',
    'roomCO2',
    'roomPM',
    'inspiredPM',
  ];
  const keys = [...new Set([...priority, ...Object.keys(U.metrics)])];
  function label(key, l) {
    if (key === 'roomCO2') return l.t('실내 CO₂', 'Room CO₂');
    if (key === 'roomPM') return l.t('실외 유래 PM₂.₅', 'Outdoor PM₂.₅ indoors');
    if (key === 'inspiredPM') return l.t('들숨 PM₂.₅ 누계', 'PM₂.₅ breathed in');
    return l.name(key);
  }
  const decimals = (k) => Math.max(1, U.metrics[k][1]);
  const number = (n, d = 1) => Number(n.toFixed(d));
  const fmt = (n, d = 1) => number(n, d).toLocaleString('en-US', { maximumFractionDigits: d });
  const ch = (i) => (i ? 'B' : 'A');
  function cutLabel(frame, point, l) {
    const { t } = l;
    const { clip, scene } = frame;
    const act = scene.action;
    const items = [];
    const name = J.title(clip.stop.step, t);
    if (act) {
      items.push(name + ' · ' + point.elapsed + t('분', ' min'));
      if (act.plate) {
        const food = S.HomeServing.weight(act.plate, point.elapsed / act.kept);
        items.push(t('먹은 양 ', 'Eaten ') + fmt(food.grams) + ' g');
        if (food.sugars != null) items.push(t('당류 ', 'Sugars ') + fmt(food.sugars) + ' g');
        if (clip.stop.step.job.id === 'table' && food.rest > 0 && food.grams > 0)
          items.push(t('남은 양 ', 'Left ') + fmt(food.rest) + ' g');
      } else if (act.kind === 'water') {
        const m = clip.stop.step.job.input;
        items.push(fmt((m.amount * point.elapsed) / act.kept) + ' mL');
      }
    } else {
      items.push(B.placeName(point.player.p, t), fmt(point.day.metres) + ' m');
      if (point.carrying) items.push(t('식사 시작 전', 'Before eating'));
    }
    return items.join(' · ');
  }
  function chart(plot, result, key) {
    const { rows, max } = U.curve(result, key);
    const all = rows.flatMap((row) => [row.a, row.b]);
    const min = Math.min(...all),
      high = Math.max(...all);
    const x = (i) => 6 + (588 * i) / (rows.length - 1);
    const y = (v) => (high === min ? 47 : 86 - (78 * (v - min)) / (high - min));
    const coord = (key, i) => x(i).toFixed(2) + ',' + y(rows[i][key]).toFixed(2);
    const line = (key) => rows.map((_, i) => coord(key, i)).join('L');
    const marks = rows.map((_, i) => coord('b', i)).reverse();
    plot.innerHTML = `<path class="hm-br-gap" d="M${line('a')}L${marks.join('L')}Z"></path>
   ${[0, 1].map((i) => `<path class="hm-br-line" data-side="${i}" d="M${line(i ? 'b' : 'a')}"></path>`).join('')}
   <path class="hm-br-now"></path><circle data-side="0" r="4.8"></circle><circle data-side="1" r="4.8"></circle>`;
    const cursor = plot.querySelector('.hm-br-now');
    const dots = plot.querySelectorAll('circle');
    return {
      max,
      at(t) {
        const i = t - result.start;
        const row = rows[i];
        cursor.setAttribute('d', 'M' + x(i) + ' 1V93');
        for (const [j, c] of dots.entries()) {
          c.setAttribute('cx', x(i));
          c.setAttribute('cy', y(j ? row.b : row.a));
        }
        return row;
      },
    };
  }
  function create({ panel, track, frame, l, analyze, save, weather, redraw, exit, adopt, errorText }) {
    const { t } = l;
    const point = U.checkpoint(frame);
    const clock = (n) => l.at(point.day.start, n);
    const summary = cutLabel(frame, point, l);
    const target = clock(point.day.at);
    const caption = t('여기서 바꾸기', 'Change course');
    const el = document.createElement('aside');
    el.id = 'hm-branch';
    el.className = 'hm-glass';
    el.setAttribute('aria-label', caption);
    panel.append(el);
    const $ = (key) => el.querySelector('#hm-branch-' + key);
    const btn = (key, title, body, cls = '') => B.btn('journey-branch-' + key, title, body, cls);
    const button = (k) => el.querySelector('[data-hm="journey-branch-' + k + '"]');
    const focus = (e) => e.focus({ preventScroll: true });
    const header = (title) =>
      `<div class="hm-br-title"><strong>${title}</strong>${btn('exit', t('원래 동선으로', 'Back to original'), V.icon('close', 17))}</div>`;
    const prompt = t('이후에 할 행동', 'What happens next');
    const closeup = t('두 경로 비교', 'Compare paths');
    const settings = frame.clip.stop.step.job.input?.kind;
    let key = B.keyMetric[settings] || 'glucose';
    if (!keys.includes(key)) key = 'glucose';
    let result = null,
      axis = null,
      at = point.day.at,
      side = 1,
      text = '',
      stamp = 0;
    function page(stage, html) {
      stamp++;
      el.innerHTML = html;
      el.scrollTop = 0;
      panel.dataset.branch = stage;
      redraw();
    }
    function edit() {
      const available = track.day.run.samples.filter((s) => s.at >= point.day.at);
      const example =
        available.length === 1 && available[0].at - point.day.at >= 2
          ? t('물 250mL 마시고 A와 같은 시각에 소변', 'Drink 250 mL of water and pee at the same time as A')
          : t('물 250mL 마시고 한 시간 뒤 소변', 'Drink 250 mL of water and pee in an hour');
      page(
        'edit',
        `${header(target + ' · ' + caption)}
       <p class="hm-br-cut">${summary}</p>
       <p>${t('이 시각까지 끝난 분만 남기고, 이후 행동을 새로 입력하세요. 집의 기록은 그대로입니다.', 'Keep whole minutes up to this time and replace the rest. Your home stays as it is.')}</p>
       <label for="hm-branch-input">${prompt}</label>
       <textarea id="hm-branch-input" maxlength="480" rows="2" autocomplete="off" placeholder="${example}"></textarea>
       <div id="hm-branch-message" role="status" aria-live="polite"></div>
       <div class="hm-br-actions">
        ${result ? btn('return', t('비교로', 'Results')) : btn('example', t('예문 넣기', 'Use example'))}
        ${btn('compare', closeup, V.icon('pair', 16) + closeup, 'hm-go')}
       </div>`,
      );
      const field = $('input');
      field.value = text;
      field.addEventListener('input', () => {
        $('message').textContent = '';
      });
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          submit();
        }
      });
      if (!matchMedia('(pointer:coarse)').matches) focus(field);
    }
    async function submit() {
      const field = $('input');
      if (!field || field.readOnly) return;
      const proposed = field.value.trim();
      if (!proposed) {
        $('message').textContent = prompt;
        focus(field);
        return;
      }
      const revision = ++stamp;
      const busy = t('두 경로 계산 중', 'Simulating both paths');
      const progress = async (now, end) => {
        if (revision !== stamp) throw new Error('cancel');
        $('message').textContent = busy + (now == null ? '…' : ' · ' + clock(now) + ' / ' + clock(end));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (revision !== stamp) throw new Error('cancel');
      };
      field.readOnly = true;
      button('compare').disabled = true;
      if (button('example')) button('example').disabled = true;
      try {
        await progress();
        const next = await U.project(track, point, proposed, { weather, analyze, progress });
        if (revision !== stamp) return;
        result = next;
        text = proposed;
        at = result.start;
        side = 1;
        show(true);
      } catch (err) {
        if (revision !== stamp) return;
        field.readOnly = false;
        button('compare').disabled = false;
        if (button('example')) button('example').disabled = false;
        $('message').textContent = errorText(err);
        focus(field);
      }
    }
    function samples() {
      const rows = result.pair
        .flatMap((s, i) =>
          s.day.run.samples.filter((u) => u.at >= result.start && u.at <= result.end).map((u) => ({ u, i })),
        )
        .sort((x, y) => x.u.at - y.u.at);
      if (!rows.length) return '';
      const title = t(
        '모의 배뇨 · 소변량과 포도당 총량, 농도',
        'Simulated voids · volume, glucose mass and concentration',
      );
      const sample = ({ u, i }) => {
        const volume = fmt(u.ml, 1) + ' mL';
        const mass = u.mg > 0 && u.mg < 0.005 ? '&lt;0.005 mg' : fmt(u.mg, 2) + ' mg';
        const density = u.mgDl == null ? '—' : fmt(u.mgDl, 2) + ' mg/dL';
        const percent = u.weightVolumePct == null ? '—' : u.weightVolumePct.toFixed(5) + '% w/v';
        return btn(
          'void-' + i + '-' + u.at,
          [ch(i), clock(u.at), volume, mass, density, percent, t('배뇨 시점 보기', 'See void')].join(' · '),
          `<i data-side="${i}">${ch(i)}</i><time>${clock(u.at)}</time>
          <span>${volume}<small>${mass}</small></span>
          <span><strong>${density}</strong><small>${percent}</small></span>`,
        );
      };
      return `<div class="hm-br-voids"><b>${title}</b>${rows.map(sample).join('')}</div>`;
    }
    // Keep the expanded table stable while scrubbing, including keyboard
    // focus and its scroll position. A row also selects its graph.
    function measures() {
      return `<details id="hm-branch-values"><summary>${t('이 시각의 수치 모두 보기', 'All readings')} · ${keys.length} <time></time></summary>
      <table><thead><tr><th>${t('지표', 'Signal')}</th><th>A</th><th>B</th><th>B − A</th></tr></thead>
      <tbody>${keys.map((k) => `<tr><th scope="row">${btn('signal-' + k, label(k, l), label(k, l) + ' <small>' + U.metrics[k][0] + '</small>')}</th><td></td><td></td><td></td></tr>`).join('')}</tbody></table></details>`;
    }
    function fill() {
      const box = $('values');
      if (!box) return;
      box.querySelector('time').textContent = clock(at);
      if (!box.open) return;
      const rows = box.querySelectorAll('tbody tr');
      for (const [i, k] of keys.entries()) {
        const row = rows[i];
        const [a, b] = result.pair.map((s) => S.HomeDay.value(s.day, k, at));
        const digits = decimals(k);
        row.dataset.active = String(k === key);
        const delta = number(b - a, digits);
        const cells = row.querySelectorAll('td');
        for (const [j, n] of [a, b, delta].entries())
          cells[j].textContent = (j === 2 && n > 0 ? '+' : '') + fmt(n, digits);
      }
    }
    function selectMetric(jump) {
      key = $('metric').value;
      axis = chart($('chart'), result, key);
      const { max } = axis;
      $('unit').textContent = U.metrics[key][0];
      button('max').textContent = t('최대 차이 ', 'Largest gap ') + clock(max.at);
      read(jump && Math.abs(max.delta) > 1e-8 ? max.at : at);
    }
    function read(minute, choice = side) {
      at = Math.max(result.start, Math.min(result.end, Math.round(minute)));
      side = choice;
      Object.assign(el.dataset, { at, side: ch(side), key });
      $('seek').value = at;
      $('seek').setAttribute('aria-valuetext', clock(at));
      $('time').textContent = clock(at);
      const row = axis.at(at),
        digits = decimals(key);
      const delta = number(row.delta, digits);
      $('difference').textContent = (delta > 0 ? '+' : '') + fmt(delta, digits) + ' ' + U.metrics[key][0];
      for (const [i, option] of result.pair.entries()) {
        const { frame: scene, waiting } = U.sample(option, at);
        const b = button(ch(i));
        b.setAttribute('aria-pressed', String(i === side));
        const label = waiting
          ? t('비교용 대기', 'Added rest')
          : at === option.track.day.at
            ? t('계획 끝', 'Plan end')
            : scene.clip.kind === 'walk' || scene.clip.kind === 'pivot'
              ? t('이동', 'Walk')
              : J.title(scene.clip.stop.step, t);
        b.querySelector('span').textContent = label;
        b.querySelector('strong').textContent = fmt(i ? row.b : row.a, digits);
        b.setAttribute(
          'aria-label',
          ch(i) + ' · ' + label + ' · ' + b.querySelector('strong').textContent + ' ' + U.metrics[key][0],
        );
      }
      for (const b of el.querySelectorAll('.hm-br-voids button'))
        b.setAttribute('aria-pressed', String(b.dataset.hm.endsWith('-' + side + '-' + at)));
      fill();
      button('prev').disabled = at === result.start;
      button('next').disabled = at === result.end;
      redraw();
    }
    function show(jump = false) {
      const select = t('비교할 수치', 'Compare a signal');
      const original = track.stops
        .slice(frame.clip.stop.index)
        .map((s) => J.title(s.step, t))
        .join(' → ');
      const { pair, start, end } = result;
      const shorter = pair.findIndex((s) => s.rest);
      const wait =
        shorter < 0
          ? ''
          : ch(shorter) +
            t('는 ', ' from ') +
            clock(pair[shorter].track.day.at) +
            t('부터 비교를 위해 깨어서 쉰다고 가정합니다.', ' is extended with awake rest for comparison.');
      const row = (i) => btn(ch(i), ch(i), `<i>${ch(i)}</i><span></span><strong></strong>`, 'hm-br-option');
      page(
        'compare',
        `${header(target + ' · ' + t('이후의 두 경로', 'Two futures'))}
       <div class="hm-br-times">
        <select id="hm-branch-metric" aria-label="${select}">${keys.map((k) => `<option value="${k}">${label(k, l)}</option>`).join('')}</select>
        <small id="hm-branch-unit"></small>
        <strong id="hm-branch-time"></strong>
       </div>
       <div class="hm-br-pair">${row(0)}${row(1)}</div>
       <div class="hm-br-plot">
        <svg id="hm-branch-chart" viewBox="0 0 600 94" aria-hidden="true" preserveAspectRatio="none"></svg>
        <input type="range" min="${start}" max="${end}" step="1" value="${at}" id="hm-branch-seek" aria-label="${t('같은 시각 비교', 'Compare at the same time')}">
       </div>
       <div class="hm-br-step">${btn('prev', t('1분 전', 'Previous minute'), '−1')}<small>${clock(start)}</small>${btn('max', t('가장 큰 차이로 이동', 'Jump to largest difference'))}<small>${clock(end)}</small>${btn('next', t('1분 후', 'Next minute'), '+1')}</div>
       <div class="hm-br-delta"><span>B − A</span><b id="hm-branch-difference"></b></div>
       ${samples()}
       ${measures()}
       <div class="hm-br-caption"><p>A · ${original}</p><p>B · <span id="hm-branch-text"></span></p></div>
       <p>${wait} ${t('가상 실험이며 개인의 검사값을 예측할 수 없습니다.', 'A simulation only. It cannot predict personal test results.')}</p>
       <div class="hm-br-actions">${btn('edit', t('다시 입력', 'Edit'), V.icon('edit', 15) + t('다시 입력', 'Edit'))}${btn('review', t('B 계획 검토', 'Review B'), null, 'hm-go')}</div>`,
      );
      $('text').textContent = text;
      $('values').addEventListener('toggle', fill);
      $('metric').value = key;
      $('metric').addEventListener('change', () => selectMetric(false));
      $('seek').addEventListener('input', (e) => read(e.target.valueAsNumber));
      const plot = $('chart');
      function pick(e) {
        const r = plot.getBoundingClientRect();
        read(start + ((((e.clientX - r.left) / r.width) * 600 - 6) / 588) * (end - start));
      }
      plot.addEventListener('pointerdown', (e) => {
        if (e.button === 0) {
          plot.setPointerCapture(e.pointerId);
          pick(e);
        }
      });
      plot.addEventListener('pointermove', (e) => {
        if (plot.hasPointerCapture(e.pointerId)) pick(e);
      });
      selectMetric(jump);
      focus(button(ch(side)));
    }
    function review() {
      const forecast = result.pair[1].track;
      const start = forecast.start;
      const jobs = forecast.stops.map(({ step: { job, at, end } }) => ({ ...job, at, end }));
      const other = result.weather[1];
      const room = start.temperature + '°C · ' + B.climateText(start) + ' · ' + B.weatherName(other.sky, t);
      const large = S.HomeDay.mealGroups(forecast.day).some((g) => g.amount > 150 + 1e-9);
      page(
        'review',
        `${header(target + ' → ' + clock(forecast.day.at) + ' · ' + t('B 계획', 'Plan B'))}
       <p class="hm-br-cut">${summary}</p>
       <p>${t(
         '실행하면 ' +
           target +
           '까지의 이동과 끝난 분을 집에 적용한 뒤 아래 경로를 따라갑니다. 비교용 대기는 포함되지 않습니다.',
         'Start applies the distance and whole minutes up to ' +
           target +
           ', then follows the plan below. Added rest is excluded.',
       )}</p>
       <p>${room}</p>
       ${result.suggested ? `<p>${t('기기 내 모델이 제안한 수량과 순서를 확인하세요.', 'Check amounts and order suggested by the local model.')}</p>` : ''}
       ${large ? `<p>${t('큰 섭취량은 검증 범위 밖입니다.', 'Large portions are outside validation.')}</p>` : ''}
       ${B.steps(jobs, start, l)}
       <label class="hm-manual"><input type="checkbox" id="hm-branch-manual"/>${t('각 행동을 시작할 때 일시 정지', 'Pause before each action')}</label>
       <div class="hm-br-actions">${btn('return', t('비교로', 'Results'))}${btn('run', t('B 실행', 'Start B'), V.icon('play', 16) + t('B 실행', 'Start B'), 'hm-go')}</div>`,
      );
      focus(button('return'));
    }
    function click(action) {
      if (action === 'exit') return exit();
      if (action === 'example') {
        const field = $('input');
        field.value = field.placeholder;
        focus(field);
        return;
      }
      if (action === 'compare') return submit();
      if (!result) return;
      if (action === 'return') return show();
      if (action === 'edit') return edit();
      if (action.startsWith('signal-')) {
        $('metric').value = action.slice(7);
        $('values').open = false;
        selectMetric(false);
        el.scrollTop = 0;
        focus($('metric'));
        return;
      }
      if (action === 'review') return review();
      if (action === 'run' && panel.dataset.branch === 'review') return adopt(result, $('manual').checked);
      if (action === 'prev' || action === 'next') return read(at + (action === 'prev' ? -1 : 1));
      if (action === 'max') return read(axis.max.at);
      if (action === 'A' || action === 'B') return read(at, action === 'A' ? 0 : 1);
      if (action.startsWith('void-')) {
        const [, i, t] = action.split('-').map(Number);
        return read(t, i);
      }
    }
    edit();
    return {
      el,
      click,
      back() {
        if (panel.dataset.branch === 'review' || (result && panel.dataset.branch === 'edit')) show();
        else exit();
      },

      csv() {
        if (result) save(U.csv(result), 'home-choices.csv');
      },
      get view() {
        if (panel.dataset.branch !== 'compare') return null;
        return { ...U.sample(result.pair[side], at), weather: result.weather[side], title: ch(side) };
      },
      select(i) {
        if (panel.dataset.branch !== 'compare') return;
        const view = U.sample(result.pair[side], at);
        const step = view.track.stops[i]?.step;
        if (step) read(Math.floor((step.at + step.end) / 2));
      },
      dispose() {
        stamp++;
        el.remove();
        delete panel.dataset.branch;
      },
    };
  }
  S.HomeBranchView = Object.freeze({ create });
})(globalThis);
