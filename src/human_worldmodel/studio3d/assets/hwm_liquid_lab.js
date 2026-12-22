/* Local learning and an editable liquid timeline. Candidate trajectories
 * are computed in small batches without any observed outcomes. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    L = S.Liquid,
    db = S.LiquidData,
    P = S.LiquidPanels;
  const { fmt } = P;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ids = ['F', 'S'];
  const stroke = ['#6ce6d3', '#ffaf82'];
  const order = (a, b) => ({ a: Math.max(a, b), b: Math.min(a, b) });
  function surface(model, t) {
    const grid = L.cells(model),
      v = grid.flat().map((r) => r.rmse),
      lo = Math.min(...v),
      hi = Math.max(...v);
    const tint = (r) => {
      const x = Math.sqrt((r - lo) / Math.max(1e-8, hi - lo));
      return (
        'rgb(' +
        [64, 248, 204].map((start, i) => Math.round(start + ([32, 42, 84][i] - start) * x)).join(',') +
        ')'
      );
    };
    const step = 13,
      center = (i) => 54.5 + i * step,
      Y = (i) => center(17 - i) - 39;
    const x0 = center(0) - 6.5,
      y0 = Y(17) - 6.5;
    let svg = `<svg viewBox="0 0 330 296" role="img" aria-label="${t('속도 쌍별 평균제곱근오차 · 밝을수록 낮음', 'RMSE by pair · Brighter is lower')}">
 <defs><linearGradient id="lo-tint" x1="0" x2="0" y1="0" y2="1">${[0, 0.1, 0.25, 0.6, 1].map((n) => `<stop offset="${n}" stop-color="${tint(lo + (hi - lo) * n)}"/>`).join('')}</linearGradient></defs>
 <rect x="291" y="31" width="7" height="186" fill="url(#lo-tint)" rx="2"/>
 <text x="309" y="22">${fmt(lo, 1)}</text><text x="309" y="232">${fmt(hi, 1)}</text>`;
    for (let i = 0; i < 18; i++)
      for (let j = 0; j < 18; j++) {
        const g = grid[i][j];
        svg += `<rect x="${center(i) - 6.25}" y="${Y(j) - 6.25}" width="12.5" height="12.5" rx="1.3" fill="${tint(g.rmse)}"><title>${g.a} / ${g.b} · ${fmt(g.rmse, 3)} mg/dL</title></rect>`;
      }
    for (const i of [0, 5, 11, 17]) {
      svg += `<text x="${center(i)}" y="259">${L.values[i].toFixed(3)}</text><text x="29" y="${Y(i) + 3}">${L.values[i].toFixed(3)}</text>`;
    }
    const caption = t('위 속도', 'Gastric rate'),
      ylabel = t('소장 속도', 'Intestinal rate');
    svg += `<path d="M${x0} ${y0 + 234}l234 -234" stroke="#fff" stroke-opacity=".58" stroke-dasharray="4 4" pointer-events="none"/>
 <g id="lo-dots" pointer-events="none"></g>
 <text x="164" y="282">${caption} · min⁻¹</text><text transform="translate(8 128) rotate(-90)">${ylabel} · min⁻¹</text></svg>`;
    return svg;
  }
  function create(dialog, { t }, opt = {}) {
    const host = dialog.querySelector('#w-liquid'),
      get = (id) => host.querySelector('#lo-' + id);
    const control = (id) => host.querySelector('[data-lo="' + id + '"]');
    const abort = new AbortController();
    const on = (el, k, handler, opts = {}) => el.addEventListener(k, handler, { ...opts, signal: abort.signal });
    const stage = S.LiquidStage.create(get, on, t);
    const local = {},
      banks = new Map();
    const min = t('분', ' min');
    let group = 'first',
      rates = L.fixed(db[group].scale),
      cap = 4;
    let drinks = opt.drinks?.length
      ? opt.drinks.map(({ at, amount, duration }) => ({ at, amount, duration })).sort((a, b) => a.at - b.at)
      : L.schedule(10);
    let pos = 0,
      minute = opt.minute ?? drinks[0].at + 15,
      tab = 'plan',
      sim,
      key = opt.metric ?? 'glucose';
    get('metric').value = key;
    let playing = false,
      timer = 0,
      job = 0,
      model = null,
      dead = false;
    const input = (load, m) => get('y' + load + '-' + m);
    const pressed = (id, yes) => control(id).setAttribute('aria-pressed', String(yes));
    const set = (id, value) => {
      get(id).textContent = value;
    };
    const toggle = (id, text, state) => {
      const node = control(id);
      node.setAttribute('aria-label', text);
      node.title = text;
      node.innerHTML = S.WorldView.icon(state, 15);
    };
    function stop() {
      playing = false;
      clearTimeout(timer);
      toggle('play', t('시간 재생', 'Play timeline'), 'play');
    }
    function scrub(m, user = false) {
      if (user) stop();
      minute = clamp(Math.round(m), 0, sim.n);
      get('clock').value = minute;
      set('minute', '+' + minute + min);
      get('clock').setAttribute('aria-valuetext', '+' + minute + min);
      const d = P.fields[key][3],
        unit = P.fields[key][2];
      ids.forEach((id, i) => {
        const y = sim.arms[i];
        set('g-' + id, fmt(y.stomach[minute]) + ' g');
        set('i-' + id, fmt(y.intestine[minute]) + ' g');
        set(i ? 'right' : 'left', id + ' ' + fmt(y[key][minute], d));
        for (const [k, mass] of [
          ['g', y.stomach[minute]],
          ['i', y.intestine[minute]],
        ]) {
          get(k + '-' + id).parentElement.style.setProperty(
            '--lo-share',
            Math.max(0, (100 * mass) / sim.total) + '%',
          );
        }
      });
      stage.render(sim, minute, playing);
      const tracks = sim.arms.map((y, i) => ({ name: ids[i], data: y[key], tint: stroke[i], dash: i === 1 }));
      const dots = L.observed(sim, key);
      const info = local[group];
      const userInput = sim.dose === 10 ? info.target : sim.dose === 25 ? info.comparison : null;
      if (
        dots &&
        key === 'glucose' &&
        userInput &&
        userInput.some((v, i) => Math.abs(v - dots.change[i]) > 1e-8)
      ) {
        tracks.push({
          name: t('입력값', 'Your inputs'),
          data: userInput,
          scale: L.times,
          tint: '#c3a0ff',
          isolated: true,
        });
      }
      const selected = info.choice?.order;
      const node = get('selection');
      node.hidden = !selected || !['glucose', 'insulin'].includes(key);
      if (!node.hidden) {
        const forecast = L.forecast(sim, selected, key);
        if (selected === 'tie' && rates.a !== rates.b)
          tracks.push({ name: t('평균', 'Blend'), data: forecast, tint: '#bcb5ff' });
        const tag = selected === 'tie' ? t('평균', 'Blend') : selected;
        set(
          'selection',
          t('25 g으로 선택한 경로', 'Selected with 25 g') +
            ' · ' +
            tag +
            '　' +
            P.signed(forecast[minute], d) +
            ' ' +
            unit,
        );
      }
      if (dots)
        tracks.push({
          name: t('실측 평균', 'Measured mean') + ' · n=' + dots.visits,
          data: dots.change,
          scale: L.times,
          tint: '#f8f5df',
          isolated: true,
        });
      get('plot').innerHTML = S.PathwayPanels.plot({
        tracks,
        hi: sim.n,
        units: unit,
        tick: minute,
        markers: sim.args.events.slice(1).map((e) => e.at),
        digits: d,
        aria: P.label(key, t),
        minutes: min.trim(),
        id: 'liquid',
      });
      set('gap', t('최대 차이 ', 'Max gap ') + fmt(L.gap(sim, key), d) + ' ' + unit);
    }
    function animate() {
      if (dead || !playing) return;
      if (minute >= sim.n) {
        stop();
        stage.render(sim, minute, false);
        return;
      }
      scrub(minute + 1);
      timer = setTimeout(animate, 100);
    }
    function range(id, x, suffix, lo, hi) {
      const node = get(id);
      if (lo != null) node.min = lo;
      if (hi != null) node.max = hi;
      node.value = x;
      node.disabled = Number(node.min) === Number(node.max);
      const editor = get('num-' + id);
      if (editor) {
        editor.min = node.min;
        editor.max = node.max;
        editor.value = String(x);
        editor.disabled = node.disabled;
      } else set('out-' + id, suffix);
      node.setAttribute('aria-valuetext', suffix);
    }
    function editor() {
      const total = sim.total,
        cur = drinks[pos],
        prev = drinks[pos - 1],
        next = drinks[pos + 1],
        last = drinks.at(-1);
      const start = prev ? prev.at + prev.duration : 0,
        end = next ? next.at : 1440;
      const other = total - cur.amount,
        free = 360 - total + 1e-10;
      get('meal').innerHTML = drinks
        .map(
          (r, i) => `<option value="${i}">${i + 1} · +${r.at}${min} · ${Number(r.amount.toFixed(2))} g</option>`,
        )
        .join('');
      get('meal').value = String(pos);
      control('remove').disabled = drinks.length === 1;
      control('add').disabled = drinks.length >= D.maxEvents || last.at + last.duration >= 1440 || free < 0.1;
      range(
        'amount',
        cur.amount,
        Number(cur.amount.toFixed(3)) + ' g',
        0.1,
        Math.round((360 - other) * 1e9) / 1e9,
      );
      range('duration', cur.duration, cur.duration + min, 1, Math.min(120, end - cur.at));
      range('delay', cur.at, '+' + cur.at + min, start, end - cur.duration);
      range('capacity', cap, fmt(cap, 1) + ' kcal/min');
      range(
        'scale',
        rates.q ?? model?.fixed.q ?? db[group].scale,
        rates.q == null ? t('독립', 'Free') : fmt(rates.q),
      );
      get('track').innerHTML = drinks
        .map(
          (e, i) =>
            `<i style="left:${(e.at * 100) / sim.n}%;width:${(e.duration * 100) / sim.n}%" class="${pos === i ? 'lo-now' : ''}"></i>`,
        )
        .join('');
      set('total', t('총 ', 'Total ') + Number(total.toFixed(3)) + ' g · ' + sim.n + min);
      for (const v of [10, 25, 75]) pressed('load-' + v, v === sim.dose);
      const split = L.gap(sim, 'glucose') > 1e-8;
      const same = rates.a === rates.b;
      const reached = sim.arms.some((y) => y.stomach.some((v) => v * y.gastric > cap / 4));
      const msg = same
        ? t('두 속도가 같아 두 모델이 겹칩니다.', 'Equal rates give identical models.')
        : split
          ? t('위 배출 상한이 두 경로를 갈라놓습니다.', 'The gastric limit separates the paths.')
          : t('혈당 곡선이 겹칩니다.', 'The glucose curves coincide.');
      const extra = t('위 잔량 최대 차이', 'Peak stomach gap') + ' ' + fmt(L.gap(sim, 'stomach')) + ' g';
      get('status').innerHTML = `<b>${msg}</b><span>${extra}</span>`;
      get('status').dataset.limit = reached ? 'yes' : 'no';
    }
    function mark() {
      const same = rates.a === rates.b,
        data = local[group];
      set('name-F', same ? t('같은 속도', 'Equal rates') : t('위가 빠른 쪽', 'Faster stomach'));
      set('name-S', same ? t('같은 속도', 'Equal rates') : t('소장이 빠른 쪽', 'Faster intestine'));
      const title = t('위 → 소장', 'Stomach → intestine');
      get('rates').innerHTML =
        `<span>${title} · min⁻¹</span>${sim.arms.map((y, i) => `<b data-side="${ids[i]}">${ids[i]}　${fmt(y.gastric, 4)} → ${fmt(y.intestinal, 4)}</b>`).join('')}`;
      if (!model) return;
      const dots = get('dots');
      if (dots)
        dots.innerHTML = sim.arms
          .map((y, i) => {
            const x = 54.5 + (13 * (y.gastric - 0.015)) / 0.005,
              v = 15.5 + (13 * (0.1 - y.intestinal)) / 0.005;
            return `<circle cx="${x}" cy="${v}" r="${i ? 4.5 : 6.2}" fill="#082032" stroke="${stroke[i]}" stroke-width="2.8"/>`;
          })
          .join('');
      const z = model.fixed,
        r = model.free;
      pressed('fixed', rates.q === z.q);
      pressed('free', rates.a === r.a && rates.b === r.b);
      const cell =
        L.values.includes(rates.a) && L.values.includes(rates.b)
          ? L.cells(model)[L.values.indexOf(rates.a)][L.values.indexOf(rates.b)]
          : null;
      const note = cell ? ' · ' + fmt(cell.rmse, 3) + ' mg/dL' : '';
      get('fit-info').innerHTML =
        `<span>q = ${fmt(z.q)} · ${fmt(z.rmse, 3)} mg/dL</span><span>${t('자유 최적값', 'Best free pair')} ${fmt(r.a, 3)} / ${fmt(r.b, 3)} · ${fmt(r.rmse, 3)} mg/dL</span><b>${t('재생 중인 쌍', 'Displayed pair')} ${fmt(rates.a, 4)} / ${fmt(rates.b, 4)}${note}</b>${get('landscape').dataset.edge === 'true' ? `<strong>${t('최적값이 탐색 범위의 끝에 닿았습니다. 실제 장기 속도를 뜻하지 않습니다.', 'A fit reached the grid boundary. It does not establish an organ rate.')}</strong>` : ''}`;
      if (data.choice) {
        const c = data.choice;
        get('ready-25').innerHTML =
          `<span>MAE · F ${fmt(c.f, 3)} / S ${fmt(c.s, 3)} mg/dL</span><b>${t('선택', 'Choice')} · ${c.order === 'tie' ? t('동률, 두 예측의 평균', 'Tie, average both forecasts') : c.order}</b>`;
      }
    }
    function refresh() {
      stop();
      get('error').hidden = true;
      sim = L.visit(group, drinks, cap, rates, opt.minute ?? 0);
      get('clock').max = sim.n;
      editor();
      mark();
      scrub(minute);
    }
    function forget() {
      local[group].choice = null;
      local[group].comparison = null;
      set(
        'ready-25',
        t(
          '현재 속도 쌍으로 25 g 평균 곡선을 비교할 수 있습니다.',
          'Compare the 25 g mean curve with this rate pair.',
        ),
      );
    }
    function install(next) {
      rates = next;
      forget();
      refresh();
    }
    function select(next) {
      tab = next;
      for (const id of ['plan', 'fit', 'score']) {
        pressed('tab-' + id, id === tab);
        get(id).hidden = id !== tab;
      }
      get('scroll').scrollTop = 0;
      if (tab === 'fit') prepare();
    }
    function fill(load) {
      const values = local[group].values[load];
      L.times.forEach((m, i) => {
        input(load, m).value = values[i];
      });
    }
    function read(load) {
      const y = L.times.map((m) => input(load, m));
      const bad = y.find((el) => !el.validity.valid || !Number.isFinite(el.valueAsNumber));
      if (bad) {
        bad.focus();
        set(
          'ready-' + load,
          t('일곱 칸 모두 −1000과 1000 사이의 수를 입력하세요.', 'Enter all seven values between −1000 and 1000.'),
        );
        return null;
      }
      return y.map((el, i) => {
        const raw = db[group].glucose[load].change[i];
        return el.valueAsNumber === Number(raw.toFixed(5)) ? raw : el.valueAsNumber;
      });
    }
    function setBusy(state) {
      for (const id of ['fit-10', 'fit-25', 'fixed', 'free']) control(id).disabled = state;
      get('landscape').hidden = state;
    }
    function displayFit() {
      setBusy(false);
      get('heat').innerHTML = surface(model, t);
      const svg = get('heat').querySelector('svg');
      svg.setAttribute('tabindex', '0');
      svg.setAttribute(
        'aria-label',
        svg.getAttribute('aria-label') +
          ' · ' +
          t('클릭 또는 화살표로 속도 변경', 'Click or use the arrows to select rates'),
      );
      const edge =
        [model.free.a, model.free.b].some((u) => u === 0.015 || u === 0.1) ||
        model.fixed.q === 1.25 ||
        model.fixed.q === 0.3;
      get('landscape').dataset.edge = String(edge);
      set(
        'ready-10',
        local[group].dirty
          ? t('다시 학습을 눌러 반영하세요.', 'Use Fit again to apply.')
          : t('10 g 변화량 7개로 학습했습니다.', 'Fitted on seven changes for 10 g.'),
      );
      mark();
    }
    function train(load) {
      const y = read(load);
      if (!y) return;
      if (load === 25) {
        local[group].choice = L.choose(group, rates, y);
        local[group].comparison = y;
        scrub(minute, true);
        mark();
        return;
      }
      if (!banks.has(group)) return;
      model = L.fit(banks.get(group), y);
      local[group].target = y;
      local[group].dirty = false;
      displayFit();
      install(model.fixed);
    }
    function reset(load) {
      local[group].values[load] = db[group].glucose[load].change.map((v) => String(Number(v.toFixed(5))));
      fill(load);
      if (load === 10) {
        local[group].dirty = false;
        local[group].target = db[group].glucose[10].change;
        if (banks.has(group)) {
          model = L.fit(banks.get(group), local[group].target);
          displayFit();
          install(model.fixed);
        }
      } else {
        forget();
        scrub(minute, true);
      }
    }
    function prepare() {
      cancelAnimationFrame(job);
      if (model) return;
      const current = group,
        table = [];
      const complete = () => {
        model = L.fit(banks.get(current), local[current].target);
        displayFit();
      };
      if (banks.has(group)) return complete();
      const compute = L.targets(current);
      setBusy(true);
      function step() {
        if (dead || current !== group) return;
        const start = performance.now();
        do {
          table.push(compute(table.length));
        } while (table.length < L.grid.length && performance.now() - start < 9);
        set('ready-10', t('모형 계산 중 ', 'Solving ') + table.length + ' / ' + L.grid.length);
        if (table.length === L.grid.length) {
          banks.set(current, table);
          complete();
        } else job = requestAnimationFrame(step);
      }
      job = requestAnimationFrame(step);
    }
    function switchGroup() {
      cancelAnimationFrame(job);
      group = get('group').value;
      if (!local[group]) {
        local[group] = { rates: L.fixed(db[group].scale), target: db[group].glucose[10].change, values: {} };
        for (const dose of [10, 25])
          local[group].values[dose] = db[group].glucose[dose].change.map((v) => String(Number(v.toFixed(5))));
      }
      for (const load of [10, 25]) fill(load);
      model = null;
      setBusy(true);
      rates = local[group].rates;
      get('score').innerHTML = P.score(t, group);
      forget();
      refresh();
      select(tab);
    }
    function append() {
      if (control('add').disabled) return;
      const prev = drinks.at(-1),
        earliest = prev.at + prev.duration;
      const at = Math.min(earliest + 15, Math.max(earliest, 1438));
      drinks.push({
        at,
        amount: Math.min(10, Math.floor((360 - sim.total + 1e-10) * 10) / 10),
        duration: Math.min(2, 1440 - at),
      });
      pos = drinks.length - 1;
      minute = at;
      refresh();
    }
    function chooseCell(i, j) {
      install(order(L.values[clamp(i, 0, 17)], L.values[clamp(j, 0, 17)]));
    }
    function chart(e) {
      const svg = get('plot').querySelector('svg'),
        mat = svg?.getScreenCTM();
      if (!mat) return;
      const x = new DOMPoint(e.clientX, e.clientY).matrixTransform(mat.inverse()).x;
      scrub(((x - 52) * sim.n) / 340, true);
    }
    on(host, 'click', (e) => {
      const b = e.target.closest('[data-lo]');
      if (!b) return;
      const id = b.dataset.lo;
      if (stage.command(id)) return;
      if (id.startsWith('tab-')) select(id.slice(4));
      else if (id.startsWith('load-') || id === 'round') {
        const resetAll = id === 'round';
        drinks = L.schedule(resetAll ? 10 : Number(id.slice(5)));
        if (resetAll) {
          cap = 4;
          rates = model?.fixed || L.fixed(db[group].scale);
          forget();
        }
        pos = 0;
        minute = 15;
        refresh();
      } else if (id === 'play') {
        if (playing) {
          stop();
          stage.render(sim, minute, false);
        } else {
          if (minute >= sim.n) minute = 0;
          playing = true;
          toggle('play', t('일시 정지', 'Pause'), 'pause');
          animate();
        }
      } else if (id === 'back' || id === 'forward') scrub(minute + (id === 'back' ? -5 : 5), true);
      else if (id === 'add') append();
      else if (id === 'remove' && drinks.length > 1) {
        drinks.splice(pos, 1);
        pos = Math.max(0, pos - 1);
        refresh();
      } else if (id === 'apply' || id === 'fixed') install(model?.fixed || L.fixed(db[group].scale));
      else if (id === 'free' && model) install(model.free);
      else if (id.startsWith('fit-')) train(Number(id.slice(4)));
      else if (id.startsWith('reset-')) reset(Number(id.slice(6)));
    });
    on(host, 'input', (e) => {
      const el = e.target;
      const v = el.valueAsNumber;
      if (el === get('clock')) scrub(v, true);
      else if (el === get('capacity')) {
        cap = v;
        refresh();
      } else if (el === get('scale')) install(L.fixed(v));
      else if (el === get('duration') || el === get('amount') || el === get('delay')) {
        drinks[pos][el === get('delay') ? 'at' : el === get('duration') ? 'duration' : 'amount'] = v;
        refresh();
      } else if (el.id.startsWith('lo-y')) {
        const [load, minute] = el.id.slice(4).split('-').map(Number);
        local[group].values[load][L.times.indexOf(minute)] = el.value;
        if (load === 25) {
          forget();
          scrub(minute, true);
        } else local[group].dirty = true;
        set(
          'ready-' + load,
          load === 25
            ? t('순서 비교를 눌러 적용하세요.', 'Use Compare orders to apply.')
            : t('다시 학습을 눌러 반영하세요.', 'Use Fit again to apply.'),
        );
      }
    });
    on(host, 'change', (e) => {
      const k = e.target.dataset.set;
      if (k) {
        const field = e.target,
          slider = get(k);
        if (!field.validity.valid || field.value === '' || !Number.isFinite(field.valueAsNumber)) {
          set(
            'error',
            t('허용 범위', 'Allowed') +
              ' · ' +
              field.min +
              ' – ' +
              field.max +
              (field.step === 'any' ? '' : ' · ' + t('간격 ', 'Step ') + field.step),
          );
          get('error').hidden = false;
          editor();
          return;
        }
        get('error').hidden = true;
        if (k === 'amount') {
          drinks[pos].amount = field.valueAsNumber;
          refresh();
        } else {
          slider.value = field.value;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } else if (e.target === get('group')) {
        local[group].rates = rates;
        switchGroup();
      } else if (e.target === get('meal')) {
        pos = Number(e.target.value);
        editor();
        scrub(drinks[pos].at, true);
      } else if (e.target === get('metric')) {
        key = e.target.value;
        scrub(minute);
      }
    });
    on(get('plot'), 'pointerdown', (e) => {
      if (!e.target.closest('svg') || e.button !== 0) return;
      get('plot').setPointerCapture(e.pointerId);
      chart(e);
    });
    on(get('plot'), 'pointermove', (e) => {
      if (get('plot').hasPointerCapture(e.pointerId)) chart(e);
    });
    on(get('heat'), 'click', (e) => {
      const mat = e.target.closest('svg')?.getScreenCTM();
      if (!mat || !model) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(mat.inverse());
      const i = Math.round((p.x - 54.5) / 13),
        j = 17 - Math.round((p.y - 15.5) / 13);
      if (Math.max(i, j) <= 17 && Math.min(i, j) >= 0) chooseCell(i, j);
    });
    on(get('heat'), 'keydown', (e) => {
      const n = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!model || !n) return;
      e.preventDefault();
      e.stopPropagation();
      chooseCell(Math.round((rates.a - 0.015) / 0.005) + n[0], Math.round((rates.b - 0.015) / 0.005) + n[1]);
    });
    switchGroup();
    return {
      records: () => new Blob([L.records(sim, local[group].choice?.order)], { type: 'text/csv;charset=utf-8' }),
      dispose() {
        dead = true;
        clearTimeout(timer);
        cancelAnimationFrame(job);
        abort.abort();
        stage.dispose();
      },
    };
  }
  S.LiquidLab = Object.freeze({ create, markup: P.markup });
})(globalThis.HWMStudio);
