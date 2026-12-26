(function (S) {
  'use strict';
  const M = S.Challenge,
    V = S.ChallengeView,
    A = S.ChallengeChart;
  function create(dialog, st, params = {}, save) {
    const root = dialog.querySelector('#ch-root'),
      { t } = st.l;
    const el = (id) => root.querySelector('#ch-' + id);
    const find = (id) => root.querySelector('[data-ch="' + id + '"]');
    const range = [0, 1, 2, 3, 4],
      channels = [0, 1];
    const field = (k, j) => el('n-' + k + '-' + j),
      check = (k, j) => el('on-' + k + '-' + j);
    const labels = V.labels(t),
      canvas = el('graph');
    const stage = S.IsletStage.create(root, t, save, params.sections);
    const blood = S.BloodLab.create(
      root,
      t,
      params,
      save,
      (sections) => {
        if (sections) stage.openSections();
        tab(1);
      },
      stage,
    );
    const pancreas = S.PancreasLab.create(root, t, params, save, (key) => {
      if (key === 'islet') {
        stage.openSections();
        tab(1);
      } else tab(3);
    });
    const download = root.querySelector('[data-w="challenge-csv"]');
    let rows = M.defaults(),
      use = M.masks(),
      cut = 2,
      mode = params.pancreas ? 4 : params.blood ? 3 : params.evaluation ? 2 : params.scope ? 1 : 0;
    let signal = 0,
      trial,
      graph,
      timer = 0,
      raf = 0,
      disposed = false,
      drag = null;
    let model = M.train();
    function select(id, n) {
      root
        .querySelectorAll('[data-ch^="' + id + '"]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ch === id + n)));
    }
    function say(value, bad = false) {
      el('message').textContent = value;
      el('message').classList.toggle('ch-invalid', bad);
    }
    function hint() {
      say(
        t(
          '문장으로 입력하면 공복 뒤에는 적어 준 값만 씁니다.',
          'Text replaces the test. Only listed post-load readings are used.',
        ),
      );
    }
    function sync(skip = null) {
      for (const k of range)
        for (const j of channels) {
          const input = field(k, j);
          if (input !== skip) input.value = use[k][j] ? String(rows[k][j]) : '';
          if (k) check(k, j).checked = use[k][j];
          input.placeholder = k === 4 ? '—' : t('예측', 'Model');
          input.required = use[k][j];
          input.disabled = j >= model.dim;
          if (k) check(k, j).disabled = input.disabled;
        }
    }
    function allValid() {
      return range.every((k) =>
        channels.every((j) => {
          const n = field(k, j);
          return n.disabled || !use[k][j] || (n.validity.valid && M.valid(n.valueAsNumber, j));
        }),
      );
    }
    function apply() {
      pause();
      const parsed = S.ChallengePrompt.parse(el('input').value);
      if (parsed.error) {
        const cause = {
          syntax: t(
            '시간과 수치를 확인하세요. 예를 들어 “30분 혈당 160 인슐린 55”처럼 적으세요.',
            'Check the time, value and units. Try “30 min glucose 160 insulin 55”.',
          ),
          dose: t('이 모델은 포도당 75 g 조건만 지원합니다.', 'Only a fixed 75 g glucose load is supported.'),
          time: t(
            '공복, 30분, 60분, 90분 또는 120분을 먼저 적으세요.',
            'Start with fasting, 30, 60, 90 or 120 min.',
          ),
          range: t(
            '혈당 40–420 mg/dL, 인슐린 0–999 µIU/mL 범위에서 입력하세요.',
            'Use glucose 40–420 mg/dL and insulin 0–999 µIU/mL.',
          ),
          duplicate: t('같은 시점의 같은 항목은 한 번만 적으세요.', 'Use one value per assay at each time.'),
        };
        return say(t('반영하지 않았습니다. ', 'No change. ') + cause[parsed.error], true);
      }
      rows = parsed.rows;
      use = parsed.use;
      cut = parsed.cut;
      el('reveal').checked = parsed.hasOutcome;
      if (model.dim === 1 && use.slice(1).some((pair) => pair[1])) {
        el('method').value = 'full';
        model = M.train('full', model.penalty);
      }
      sync();
      details();
      const info = t(
        '반영했습니다. 공복 이후 빈칸은 모델이 잇습니다.',
        'Applied. The model fills post-load gaps.',
      );
      say(
        info +
          (parsed.fasting < 2
            ? t(' 빠진 공복값은 가상 예시입니다.', ' Missing fasting values use the example.')
            : ''),
      );
      update();
    }
    const shown = () => (el('reveal').checked && use[4][signal] ? rows[4][signal] : null);
    function refresh() {
      if (disposed || mode || !trial) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!disposed && !mode) graph = A.draw(canvas, t, trial, signal, shown(), drag?.locked);
        raf = 0;
      });
    }
    function labelPlay() {
      const label = timer ? t('정지', 'Pause') : t('관측 재생', 'Replay updates');
      const b = find('play');
      b.setAttribute('aria-label', label);
      b.title = label;
      b.innerHTML = S.WorldView.icon(timer ? 'pause' : 'play', 14);
    }
    function pause() {
      clearTimeout(timer);
      timer = 0;
      labelPlay();
    }
    function advance() {
      if (disposed || mode) return pause();
      cut++;
      if (cut < 3) timer = setTimeout(advance, 1550);
      else pause();
      update();
    }
    function play() {
      if (timer) return pause();
      cut = 0;
      timer = setTimeout(advance, 1550);
      labelPlay();
      update();
    }
    function tab(k) {
      pause();
      mode = k;
      root.dataset.mode = String(mode);
      dialog.querySelector('#w-title').textContent =
        mode === 4 ? t('췌장과 주변 구조', 'Pancreas and neighbours') : V.title(t);
      select('tab', mode);
      if (mode !== 3) stage.show(mode < 2, mode === 1);
      pancreas.show(mode === 4);
      download.hidden = !!mode;
      el('load').hidden = mode !== 0;
      dialog.querySelector('.w-dialog-body').scrollTop = 0;
      if (!mode) update();
      if (mode === 3) blood.display();
    }
    function details() {
      const official = model.key === 'full' && model.penalty === M.reference;
      el('training').textContent = official
        ? t(
            '기준 학습 · 공복과 직전 두 시점으로 다음 30분을 계산합니다.',
            'Reference fit · fasting and the last two states forecast the next 30 min.',
          )
        : t(
            '입력과 벌점을 바꿔 다시 학습했습니다. 기준 모델의 오차 범위는 숨깁니다.',
            'Refitted locally. The reference model’s band does not apply.',
          );
      el('weights').innerHTML = V.coefficients(t, model);
      root.dataset.method = model.key;
      root.dataset.penalty = String(model.penalty);
    }
    function update() {
      if (disposed) return;
      if (signal >= model.dim) signal = 0;
      const j = signal;
      const value = el('reveal').checked;
      el('outcome').hidden = !value;
      find('signal1').disabled = model.dim === 1;
      select('at', cut);
      select('cut', cut);
      select('signal', j);
      for (const i of range) {
        const tag = el('row-' + i);
        tag.classList.toggle('ch-active', i === cut);
        tag.classList.toggle('ch-next', i > cut && i !== 4);
      }
      download.disabled = !allValid();
      if (download.disabled) {
        pause();
        say(
          t(
            '확인할 값이 있습니다. 혈당 40–420, 인슐린 0–999 사이에서 입력하세요. 그래프는 마지막 유효값입니다.',
            'Use glucose 40–420 and insulin 0–999. The chart retains the last valid input.',
          ),
          true,
        );
        return;
      }
      trial = M.compare(model, M.prefix(rows, use, cut));
      const a = trial.current,
        estimate = a.path[4][j],
        units = V.units[j];
      root.style.setProperty('--ch-tone', A.colors[j]);
      root.dataset.signal = String(j);
      root.dataset.cut = String(30 * cut);
      el('issue').textContent =
        V.when(t, cut) + t('까지 반영 · 120분 ', ' → 120 min ') + labels[j] + t(' 예측', ' forecast');
      el('estimate').textContent = V.f(estimate);
      el('unit').textContent = units;
      el('mini-value').textContent =
        V.when(t, cut) + ' → 120' + t('분', 'm') + ' · ' + V.f(estimate) + ' ' + units;
      el('delta').textContent = cut
        ? V.when(t, cut - 1) + t(' 예측 대비 ', ' forecast Δ ') + V.sign(trial.changes[j])
        : t('공복 검사로 시작', 'Starting from fasting');
      el('band').textContent = a.band
        ? t('80% 참고 범위 ', '80% band ') + a.band[4][j].map((x) => x.toFixed(1)).join('–')
        : t('범위 미평가', 'Band unavailable');
      const y = shown();
      const show = (name, yes) => (root.querySelector('.ch-mark.ch-' + name).hidden = !yes);
      show('earlier', cut > 0);
      show('bounds', !!a.band);
      show('answer', y !== null);
      el('error').textContent =
        y !== null
          ? labels[j] + t(' · 예측 − 입력 ', ' · Forecast − input ') + V.sign(estimate - y) + ' ' + units
          : t('선택한 항목의 결과가 비어 있습니다.', 'No outcome for this signal.');
      el('info').textContent = t(
        '체크를 끄면 예측값을 사용합니다. 흐린 행과 120분 결과는 예측에 쓰지 않습니다.',
        'Uncheck a reading to use the forecast. Dimmed rows and the 120 min outcome stay out.',
      );
      const warn = a.clipped || trial.prior.clipped;
      const extreme = a.path.some((r) => r.some((v, i) => v !== null && !M.valid(v, i)));
      el('alert').hidden = !warn && !extreme;
      el('alert').textContent = warn
        ? t(
            '음수 예측을 0으로 제한했습니다. 모델이 이 입력에서 실패했습니다.',
            'Negative forecasts were clipped to zero. This input causes model failure.',
          )
        : t('입력 범위를 벗어난 예측이 있습니다. 해석에 주의하세요.', 'A forecast exceeds the input range.');
      canvas.setAttribute(
        'aria-label',
        el('issue').textContent +
          ' ' +
          V.f(estimate) +
          ' ' +
          units +
          t(
            '. 좌우 키로 시각, 위아래 키로 값을 조절합니다.',
            '. Left and right change time. Up and down edit values.',
          ),
      );
      refresh();
    }

    function choose(key) {
      if (key.startsWith('tab')) return tab(+key.at(-1));
      if (key === 'play') return play();
      pause();
      if (key === 'reset') {
        rows = M.defaults();
        use = M.masks();
        cut = 2;
        signal = 0;
        el('method').value = 'full';
        el('penalty').value = String(M.reference);
        model = M.train();
        el('input').value = '';
        el('reveal').checked = false;
        sync();
        details();
        hint();
      } else if (key === 'apply') {
        apply();
        return;
      } else if (key.startsWith('signal')) signal = +key.at(-1);
      else if (key === 'back') {
        dialog.querySelector('.w-dialog-body').scrollTop = 0;
        canvas.focus({ preventScroll: true });
        return;
      } else if (key === 'edit') {
        const p = field(cut, signal);
        p.scrollIntoView({ block: 'center' });
        p.focus({ preventScroll: true });
        p.select();
        return;
      } else if (key.startsWith('cut') || key.startsWith('at')) cut = +key.at(-1);
      else return;
      update();
    }
    function change(e) {
      const node = e.target;
      if (node.id === 'ch-method' || node.id === 'ch-penalty') {
        pause();
        model = M.train(el('method').value, +el('penalty').value);
        sync();
        details();
        hint();
      } else if (node.dataset.chUse) {
        pause();
        const [k, j] = node.dataset.chUse.split('-').map(Number);
        use[k][j] = node.checked;
        sync();
        hint();
      } else if (node.id !== 'ch-reveal') return;
      update();
    }
    root.addEventListener('change', change);
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-ch]')?.dataset.ch;
      if (key) choose(key);
    });
    root.addEventListener('input', (e) => {
      const item = e.target,
        key = item.dataset.chField;
      if (!key) return;
      pause();
      const [k, j] = key.split('-').map(Number);
      use[k][j] = true;
      if (k) check(k, j).checked = true;
      item.required = true;
      if (item.validity.valid && M.valid(item.valueAsNumber, j)) rows[k][j] = item.valueAsNumber;
      hint();
      update();
    });
    el('input').addEventListener('keydown', (e) => {
      if (!e.isComposing && e.key === 'Enter') {
        e.stopPropagation();
        e.preventDefault();
        apply();
      }
    });
    function setValue(i, q) {
      const [lo, hi] = M.limits[signal];
      rows[i][signal] = Math.max(lo, Math.min(hi, Math.round(q * 10) / 10));
      use[i][signal] = true;
      sync();
      hint();
    }
    canvas.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const mult = e.shiftKey ? 5 : 1;
      if (e.key === ' ') play();
      else {
        pause();
        if (e.key === 'ArrowLeft') cut = Math.max(0, cut - 1);
        else if (e.key === 'ArrowRight') cut = Math.min(3, cut + 1);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const old = trial.current.path[cut][signal];
          setValue(cut, old + (e.key === 'ArrowUp' ? mult : -mult));
        } else return;
        update();
      }
      e.preventDefault();
      e.stopPropagation();
    });
    const point = (e) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!graph || drag || e.button || !allValid()) return;
      pause();
      const [x, y] = point(e);
      const nearest = Math.max(0, Math.min(3, Math.round((x - graph.x(0)) / (graph.x(1) - graph.x(0)))));
      const [u, v] = graph.points[nearest];
      const handle = nearest <= cut && Math.hypot(x - u, y - v) < 21;
      drag = { id: e.pointerId, index: nearest, locked: handle ? graph : null, offset: v - y };
      canvas.setPointerCapture(e.pointerId);
      if (!handle) {
        cut = nearest;
        update();
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      const [x, y] = point(e);
      if (drag.locked) setValue(drag.index, drag.locked.fromY(y + drag.offset));
      else cut = Math.max(0, Math.min(3, Math.round((x - graph.x(0)) / (graph.x(1) - graph.x(0)))));
      update();
    });
    const finish = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      refresh();
    };
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(key, finish);
    const bar = root.querySelector('.ch-bar');
    const watcher = new ResizeObserver(() => {
      root.style.setProperty('--ch-header', bar.offsetHeight + 'px');
      refresh();
    });
    watcher.observe(bar);
    watcher.observe(canvas);
    sync();
    hint();
    details();
    tab(mode);
    if (params.input) {
      el('input').value = params.input;
      apply();
      if (mode === 1) tab(0);
    }
    return {
      file() {
        if (mode || !allValid() || !trial) return null;
        return [new Blob([M.csv(trial)], { type: 'text/csv;charset=utf-8' }), 'hypothetical-75g-forecast.csv'];
      },
      dispose() {
        disposed = true;
        pause();
        pancreas.dispose();
        blood.dispose();
        stage.dispose();
        watcher.disconnect();
        cancelAnimationFrame(raf);
      },
    };
  }
  S.ChallengeLab = Object.freeze({ create });
})(globalThis.HWMStudio);
