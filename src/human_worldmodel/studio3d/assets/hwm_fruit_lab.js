/* The scene always describes an unmodified synthetic trajectory. The
 * comparison may reference a held-out meal, paired change or exploratory fit. */
(function (S) {
  'use strict';
  const M = S.FruitModel,
    V = S.FruitView,
    T = S.TissueSignal,
    A = S.FruitData;
  const { number } = V;
  function create(root, t, scene, args, use, save, csv, update) {
    const ctrl = new AbortController();
    const q = (k) => root.querySelector('#fg-' + k);
    const on = (el, key, fn) => el.addEventListener(key, fn, { signal: ctrl.signal });
    const click = (key, fn) => on(q(key), 'click', fn);
    const press = (key, v) => {
      for (const el of root.querySelectorAll('[data-fg-' + key + ']'))
        el.setAttribute('aria-pressed', String(el.getAttribute('data-fg-' + key) === String(v)));
    };
    const toggle = (key, fn) => {
      for (const el of root.querySelectorAll('[data-fg-' + key + ']'))
        on(el, 'click', () => fn(el.getAttribute('data-fg-' + key)));
    };
    const note = (key, text = '') => {
      q(key).textContent = text;
      q(key).hidden = !text;
    };
    const mins = V.units(t),
      name = (k) => V.name(t, k);
    let active = false,
      closed = false;
    let section = args.foodSection || 'contrasts',
      channel = 'capillary',
      meal = 'PRODUCT',
      pair = 'SLOW-PRODUCT';
    let custom = M.recipe('PRODUCT'),
      display = 0,
      cursor = 60,
      selected = 0,
      timer = 0,
      data = null;
    const cache = new Map();
    function get(key) {
      if (!cache.has(key)) cache.set(key, M.signal(key));
      return cache.get(key);
    }
    const plot = S.FruitPlot.create(q('plot'), (i) => {
      play(false);
      seek(i);
    });
    function codes() {
      return data.code.split('-');
    }
    const edit = () => section === 'edit';
    const comparing = () => section === 'contrasts';
    function show(index) {
      display = index;
      press('show', display);
      const sample = T.sample(data.paths[index], cursor);
      scene.update(sample);
      const header = edit() ? name('edit') : name(codes()[display]);
      const label = t('모의', 'Model') + ' · ' + header + ' · +' + cursor + mins;
      if (q('scene-tag').textContent !== label) q('scene-tag').textContent = label;
    }
    const label = {
      solver: t('전신 모형', 'Body model'),
      corrected: t('학습 보정', 'Corrected'),
      observed: t('실측 평균', 'Measured'),
      mean: t('단순 평균', 'Mean profile'),
    };
    const closest = (minute) =>
      data.clock.reduce(
        (best, t, i) => (Math.abs(t - minute) < Math.abs(data.clock[best] - minute) ? i : best),
        0,
      );
    function seek(i) {
      selected = i;
      cursor = data.clock[i];
      const time = q('time');
      time.value = String(cursor);
      time.setAttribute('aria-valuetext', cursor + mins);
      time.style.setProperty('--tg-value', (100 * cursor) / 120 + '%');
      q('timecode').textContent = '+' + cursor + mins;
      const fit = q('fit').checked;
      const columns = !edit()
        ? ['observed', 'solver', 'corrected']
        : fit
          ? ['solver', 'corrected']
          : ['solver'];
      q('stats').innerHTML = columns
        .map(
          (k) =>
            `<div class="fg-${k}"><b>${label[k]}</b><output id="fg-${k}">${number(data[k][i])}</output></div>`,
        )
        .join('');
      const band = q('band').checked;
      const level = comparing() ? t('차이의 평균', 'Mean difference') : t('변화량 평균', 'Mean change');
      note(
        'interval',
        edit()
          ? fit
            ? t('전체 자료로 학습한 추정값 · 실측 비교 없음', 'Refit on all visits · No measured comparison')
            : t('기본 전신 모형 · 실측 비교 없음', 'Body model · No measured comparison')
          : band
            ? level + ' · 95% [' + number(data.low[i]) + ', ' + number(data.high[i]) + '] mg/dL'
            : '',
      );
      plot.render(data, i, band, fit);
      show(display);
    }
    function play(value) {
      clearTimeout(timer);
      timer = 0;
      q('play').setAttribute('aria-label', value ? t('멈춤', 'Pause') : t('시간 재생', 'Play time'));
      q('play').setAttribute('aria-pressed', String(value));
      q('play').innerHTML = S.WorldView.icon(value ? 'pause' : 'play', 14);
      if (value) {
        if (cursor === 120) seek(0);
        const step = () => {
          if (!active || closed) return;
          seek(selected + 1);
          if (cursor === 120) play(false);
          else timer = setTimeout(step, edit() ? 130 : 1100);
        };
        timer = setTimeout(step, edit() ? 130 : 840);
      }
    }
    const fields = Object.entries(M.limits);
    function sync() {
      for (const [key, [a, b]] of fields) {
        const r = q('r-' + key),
          num = q('n-' + key);
        num.value = r.value = String(custom[key]);
        r.style.setProperty('--tg-value', (100 * (custom[key] - a)) / (b - a) + '%');
        num.removeAttribute('aria-invalid');
      }
      note('invalid');
    }
    let metric = 'error';
    function scores() {
      const average = metric === 'average';
      press('metric', metric);
      q('error-title').textContent =
        (average ? (comparing() ? 'A − B' : 'Δ') : t('6시점', '6 times')) + ' · mg/dL';
      const render = (k, text, value) =>
        `<div class="fg-${k}"><span>${text}</span><strong>${value}</strong></div>`;
      if (average) {
        const {
          mean,
          interval: [low, high],
        } = data.average;
        q('errors').innerHTML =
          render('observed', label.observed, number(mean, 2)) +
          ['solver', 'corrected']
            .map((k) => render(k, label[k], number(data.predictedAverage[k], 2)))
            .join('');
        q('summary').textContent =
          t('실측 평균의 95% 구간 ', 'Measured mean · 95% interval ') +
          '[' +
          number(low, 2) +
          ', ' +
          number(high, 2) +
          '] mg/dL · ' +
          t(
            '0~120분 동안의 변화량을 시간에 따라 적분했습니다.',
            'Signed changes integrated over 0–120 minutes.',
          );
        return;
      }
      const gap = comparing() ? t('차이 없음', 'Zero gap') : label.mean;
      q('errors').innerHTML = ['solver', 'corrected', 'mean']
        .map((k) => render(k, k === 'mean' ? gap : label[k], data.mae[k].toFixed(2)))
        .join('');
      const change = data.mae.corrected - data.mae.solver;
      const overall = A[section][channel].overall;
      q('summary').textContent =
        t('보정에 따른 오차 변화 ', 'Correction changed MAE by ') +
        number(change, 2) +
        ' mg/dL · ' +
        (comparing() ? t('여섯 비교 전체', 'All six comparisons') : t('일곱 조건 전체', 'All seven meals')) +
        ' ' +
        overall.solver.toFixed(2) +
        ' → ' +
        overall.corrected.toFixed(2) +
        ' · ' +
        gap +
        ' ' +
        overall.mean.toFixed(2);
    }
    toggle('metric', (value) => {
      metric = value;
      scores();
    });
    function explain() {
      q('meals').hidden = section !== 'meals';
      q('contrasts').hidden = !comparing();
      q('manual').hidden = q('edit').hidden = !edit();
      q('check').hidden = edit();
      q('band-label').hidden = edit();
      q('fit-label').hidden = !edit();
      q('cohort').textContent = edit() ? t('모의 실험', 'Simulation') : t('바스 · 15명', 'Bath · 15 people');
      q('variable').textContent =
        (comparing() ? t('변화량 A − B', 'Change A − B') : t('식전 대비', 'From baseline')) + ' · mg/dL';
      const codesHere = codes();
      const showButtons = root.querySelectorAll('[data-fg-show]');
      for (const [i, b] of showButtons.entries()) {
        b.hidden = i >= codesHere.length;
        if (!b.hidden) b.textContent = (comparing() ? (i ? 'B · ' : 'A · ') : '') + name(codesHere[i]);
      }
      const brief = (code) => {
        const row = edit() ? custom : M.recipe(code);
        return row.grams + ' g' + t(' · 섬유 ', ' · Fibre ') + row.fiber + ' g · ' + row.minutes + mins;
      };
      q('question').textContent = comparing()
        ? 'A  ' + brief(codesHere[0]) + '   /   B  ' + brief(codesHere[1])
        : t('가용 탄수화물 ', 'Available carbs ') + brief(codesHere[0]);
      q('scope').textContent = edit()
        ? t(
            '실측 자료 범위 안에서도 조합에 따라 오차가 큽니다. 3D와 전신에는 식사량, 섬유, 시간만 반영합니다. 과당비는 학습 보정에만 쓰입니다.',
            'Combinations can be inaccurate. Amount, fibre and duration affect the body. The ratio enters the optional fit only.',
          )
        : t(
            '실측은 15명의 평균입니다. 3D는 선택한 식사의 기본 전신 모형입니다.',
            'Measured values are group means. The 3D view shows the selected meal in the body model.',
          ) +
          ' ' +
          (comparing()
            ? t(
                '사람 1명과 두 조건을 뺀 뒤 보정했습니다.',
                'Fitting excluded the test person and both conditions.',
              )
            : t(
                '사람 1명과 해당 조건을 뺀 뒤 보정했습니다.',
                'Fitting excluded the test person and condition.',
              ));
      if (!edit()) scores();
    }
    function refresh() {
      if (!active || closed) return;
      play(false);
      data = edit() ? M.trial(custom, channel) : M.study(section, comparing() ? pair : meal, channel, get);
      q('meals').value = meal;
      q('contrasts').value = pair;
      if (!comparing()) display = 0;
      press('section', section);
      press('channel', channel);
      sync();
      explain();
      seek(closest(cursor));
    }
    function resetNote() {
      note('message');
    }
    function ingest(draft) {
      try {
        const next = S.FruitPrompt.read(draft, channel);
        section = next.section;
        channel = next.channel;
        display = 0;
        if (edit()) custom = next.row;
        else if (comparing()) pair = next.code;
        else meal = next.code;
        resetNote();
        refresh();
      } catch (err) {
        const spec = M.limits[err.message],
          label = V.formats(t)[err.message];
        note(
          'message',
          spec && label
            ? label[0] + ' · ' + spec[0] + ' – ' + spec[1] + ' ' + label[1]
            : t(
                '예문처럼 입력하세요. 스무디 탄수화물 40g 식이섬유 6g 20분 또는 느린 스무디 vs 스무디',
                'Try “smoothie 40 g carbs, 6 g fibre over 20 min” or “slow smoothie vs smoothie”.',
              ),
        );
      }
    }
    toggle('section', (next) => {
      section = next;
      display = 0;
      resetNote();
      refresh();
    });
    toggle('channel', (next) => {
      if (edit() && !collect()) return;
      channel = next;
      resetNote();
      refresh();
    });
    for (const key of ['meals', 'contrasts'])
      on(q(key), 'change', () => {
        if (key === 'meals') meal = q(key).value;
        else pair = q(key).value;
        display = 0;
        resetNote();
        refresh();
      });
    toggle('show', (n) => show(Number(n)));
    on(q('time'), 'input', () => {
      play(false);
      seek(closest(q('time').valueAsNumber));
    });
    on(q('time'), 'keydown', (ev) => {
      if (edit()) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[ev.key];
      if (!step) return;
      ev.preventDefault();
      play(false);
      seek(Math.max(0, Math.min(data.clock.length - 1, selected + step)));
    });
    for (const k of ['band', 'fit']) on(q(k), 'change', () => seek(selected));
    click('play', () => play(!timer));
    on(document, 'visibilitychange', () => {
      if (document.hidden) play(false);
    });
    let handle = 0;
    for (const [key] of fields) {
      const r = q('r-' + key),
        n = q('n-' + key);
      on(r, 'input', () => {
        n.value = r.value;
        if (!collect()) {
          r.value = String(custom[key]);
          return;
        }
        sync();
        resetNote();
        if (!handle)
          handle = requestAnimationFrame(() => {
            handle = 0;
            refresh();
          });
      });
      on(n, 'input', () => {
        n.setAttribute('aria-invalid', String(!n.validity.valid));
        note('invalid', t('수치 적용을 누르면 다시 계산합니다.', 'Apply values to recalculate.'));
      });
      on(n, 'keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          submit();
        }
      });
    }
    function collect() {
      const next = {};
      for (const [k, [a, b]] of fields) {
        const el = q('n-' + k);
        if (!el.validity.valid) {
          el.setAttribute('aria-invalid', 'true');
          note('invalid', V.formats(t)[k][0] + ' · ' + a + ' – ' + b + ' · ' + t('간격 ', 'Step ') + el.step);
          el.focus();
          return false;
        }
        next[k] = el.valueAsNumber;
      }
      custom = M.validate(next);
      return true;
    }
    function submit() {
      if (!collect()) return false;
      resetNote();
      refresh();
      return true;
    }
    click('apply', submit);
    click('reset', () => {
      custom = M.recipe('PRODUCT');
      q('fit').checked = false;
      resetNote();
      refresh();
    });
    click('read', () => ingest(q('query').value));
    on(q('query'), 'keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        ev.stopPropagation();
        ingest(q('query').value);
      }
    });
    click('update', () => {
      if (edit() && !submit()) return;
      update(edit() ? { ...custom } : codes()[display]);
    });
    click('simulate', () => {
      if (edit() && !submit()) return;
      use(edit() ? { ...custom } : codes()[display], cursor);
    });
    click('csv', () => {
      if (edit() && !submit()) return;
      csv(M.csv(data, q('fit').checked), 'hwm-bath-' + data.code.toLowerCase() + '-' + channel);
    });
    click('weights', () => {
      const doc = {
        purpose: 'Exploration only. Refit on all meals from 15 people. Never used for held-out scores.',
        source: 'Javier Gonzalez, Mendeley Data v1, doi:10.17632/3m82byt9s3.1, CC BY 4.0',
        changes: 'Converted units, derived changes and fitted two regressions.',
        method: 'tools/evidence/FRUIT_TRANSFER_PLAN.md',
        units: 'mg/dL changes from baseline',
        plan: A.plan,
        model: A.exploration,
      };
      save(
        new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-meal-response.json',
      );
    });
    let first = true;
    return {
      activate(value) {
        if (closed) return;
        active = !!value;
        q('shell').hidden = !active;
        q('scene-tag').hidden = !active;
        if (active) {
          refresh();
          if (first && args.draft) {
            q('query').value = args.draft;
            ingest(args.draft);
          }
          first = false;
        } else {
          play(false);
          cancelAnimationFrame(handle);
          handle = 0;
        }
      },
      dispose() {
        closed = true;
        ctrl.abort();
        clearTimeout(timer);
        cancelAnimationFrame(handle);
        cache.clear();
        plot.dispose();
        data = null;
      },
    };
  }
  S.FruitLab = Object.freeze({ create });
})(globalThis.HWMStudio);
