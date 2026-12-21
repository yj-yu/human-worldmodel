/* Local, disposable two-meal experiment. No changes to the body timeline. */
(function (S) {
  'use strict';
  const M = S.Observer,
    V = S.ObserverView,
    C = S.ObserverScene;
  function create(dialog, st, params = {}) {
    const { t } = st.l,
      root = dialog.querySelector('#ob-root');
    const el = (k) => root.querySelector('#ob-' + k),
      canvas = el('space');
    const fields = [0, 1].map((i) => [0, 1, 2, 3].map((j) => el('n-' + i + '-' + j)));
    const archive = () => M.archive(el('method').value, el('diet').value, el('period').value);
    let rows = M.defaults(),
      side = 1,
      target = 0,
      mode = Number(!!params.evaluation);
    let visible = 'both',
      angle = C.home(),
      trial,
      view,
      raf = 0,
      drag = null,
      disposed = false;
    function say(message, bad = false) {
      el('message').textContent = message;
      el('message').classList.toggle('ob-bad', bad);
    }
    const hint = () =>
      say(
        t(
          '기본은 식후 60분입니다. 식전 수치는 “점심 식전 혈당 95”처럼 적으세요.',
          'Default is 60 min. Use “lunch before glucose 95” for the baseline.',
        ),
      );
    function refresh() {
      if (disposed) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (disposed || mode) return;
        view = C.draw(canvas, t, trial, side, target, angle, visible);
        if (view) {
          canvas.dataset.mesh = String(view.tiles);
          canvas.dataset.marker = view.marker.slice(0, 2).map(Math.round).join(',');
        }
      });
    }
    function select(name, key) {
      root
        .querySelectorAll('[data-ob^="' + name + '-"]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ob === name + '-' + key)));
    }
    function sync(except = null) {
      fields.forEach((row, i) =>
        row.forEach((field, j) => {
          if (field !== except) field.value = String(rows[i][j]);
        }),
      );
    }
    const valid = () =>
      fields.flat().every((e) => e.validity.valid && M.check(Number(e.dataset.field.at(-1)), e.valueAsNumber));
    const download = dialog.querySelector('[data-w="observer-csv"]');
    function update() {
      el('trial').hidden = !!mode;
      el('archive').hidden = !mode;
      select('tab', mode);
      download.disabled = !mode && !valid();
      if (mode) {
        const a = archive(),
          p = M.archive('trajectory', M.groups[0], M.periods[0]);
        el('cohort').textContent = 'Warwick · ' + a.n + t('명', ' people') + ' · λ = 1';
        el('evaluation').innerHTML = V.evaluation(t, a);
        el('intervals').innerHTML = V.interval(t, a);
        el('principal').innerHTML =
          `<b>${p.errors.replace[1].toFixed(2)} → ${p.errors.correct[1].toFixed(2)}</b> µIU/mL<small>${t('연속 예측 학습', 'Rollout fit')} · n = ${p.n}<br>${C.nfmt(p.change[1])} [${p.interval[1].map(C.nfmt).join(', ')}]</small>`;
        return;
      }
      trial = M.compare(M.train(el('method').value, +el('penalty').value), rows);
      select('side', side);
      select('target', target);
      select('show', visible);
      for (const [i, r] of fields.entries())
        for (const field of r) field.classList.toggle('ob-active', i === side);
      const active = trial.pair[side],
        meal = V.meals(t)[side];
      const names = V.labels(t);
      const probe =
        meal +
        ' · ' +
        t('60분', '60 min') +
        ' · ' +
        active.measurement.map((x, j) => x + ' ' + V.units[j]).join(' / ');
      el('probe').textContent = probe;
      el('title').textContent = names[target] + ' · ' + V.units[target];
      el('compare').innerHTML = V.table(t, trial, target);
      el('learning').innerHTML = V.fitNote(t, trial, side, target);
      for (let j = 0; j < 2; j++) {
        const slider = el('slider-' + j);
        el('scale-' + j).textContent = meal + ' ' + names[j];
        slider.value = String(rows[side][j + 2]);
        slider.setAttribute('aria-valuetext', rows[side][j + 2] + ' ' + V.units[j]);
      }
      const warn = trial.pair.some(
        (s) => s.firstRaw.some((v) => v < 0) || M.choices.some((k) => s.outputs[k].raw.some((v) => v < 0)),
      );
      el('floor').hidden = !warn;
      el('floor').textContent = warn
        ? t(
            '입력한 조건에서 음수 예측이 있어 0으로 제한했습니다. 모형이 벗어난 범위입니다.',
            'A negative forecast was clipped to zero. This is a model failure.',
          )
        : '';
      canvas.setAttribute(
        'aria-label',
        probe +
          '. ' +
          names[target] +
          t(
            ' 예측 차이. 방향키로 측정값 변경, Shift와 방향키로 회전.',
            ' difference. Arrows edit readings. Shift + arrows rotate.',
          ),
      );
      const confirm = root.querySelector('[data-ob="confirm"]');
      confirm.disabled = active.first.slice(0, 2).some((x, i) => !M.check(i, x));
      refresh();
    }
    function apply() {
      const req = M.parse(el('input').value, rows);
      if (req.error) {
        const msg = {
          missing: t('식사와 검사 수치를 입력하세요.', 'Enter a meal, assay and number.'),
          duplicate: t(
            '한 끼의 같은 시각에 같은 항목을 두 번 입력했습니다.',
            'An assay was specified twice at the same time.',
          ),
          range: t(
            '입력 범위는 혈당 50–200 mg/dL, 인슐린 0–130 µIU/mL입니다.',
            'Input range is 50–200 mg/dL and 0–130 µIU/mL.',
          ),
          meal: t('점심 또는 저녁부터 입력하세요.', 'Start with lunch or dinner.'),
          syntax: t(
            '시간, 단위, 항목을 확인하세요. 예시 · 저녁 혈당 120 인슐린 50',
            'Check time and units. Example · dinner glucose 120 insulin 50',
          ),
        };
        say(msg[req.error] + t(' 직전 값 유지.', ' Previous values retained.'), true);
        return;
      }
      side = req.side;
      rows = req.rows;
      sync();
      update();
      el('input').value = '';
      say(
        req.updated +
          t('개 수치를 반영했습니다. 나머지는 유지했습니다.', ' readings changed. All others retained.'),
      );
    }
    function reset() {
      side = 1;
      target = 0;
      rows = M.defaults();
      visible = 'both';
      angle = C.home();
      el('penalty').value = '1';
      el('method').value = 'trajectory';
      el('input').value = '';
      sync();
      hint();
    }
    const setView = () => {
      el('tab').scrollIntoView({ block: 'nearest' });
    };
    function choose(k) {
      if (k.startsWith('tab-')) {
        mode = +k.at(-1);
        setView();
      } else if (k.startsWith('target-')) target = +k.at(-1);
      else if (k.startsWith('side-')) side = +k.at(-1);
      else if (k.startsWith('show-')) visible = k.slice(5);
      else if (k === 'home') angle = C.home();
      else if (k === 'reset') reset();
      else if (k === 'primary') {
        el('method').value = 'trajectory';
        el('diet').value = M.groups[0];
        el('period').value = M.periods[0];
      } else if (k === 'match') {
        rows[1] = rows[0].slice();
        side = 1;
        sync();
        say(t('두 끼의 입력을 같게 했습니다.', 'Both meals now use identical inputs.'));
      } else if (k === 'confirm') {
        rows[side].splice(2, 2, ...trial.pair[side].first.slice(0, 2).map((x) => +x.toFixed(4)));
        sync();
        say(
          t(
            '선택한 끼니의 60분 예상 수치를 소수 네 자리로 반영했습니다.',
            'Set to the one-hour forecasts, rounded to four decimal places.',
          ),
        );
      } else if (k === 'apply') return apply();
      else return;
      update();
    }
    root.addEventListener('click', (e) => {
      const key = e.target.closest('[data-ob]')?.dataset.ob;
      if (key) choose(key);
    });
    el('input').addEventListener('keydown', (e) => {
      if (!e.isComposing && e.key === 'Enter') {
        e.preventDefault();
        apply();
      }
    });
    root.addEventListener('input', (e) => {
      const item = e.target;
      if (item.dataset.field) {
        const [a, j] = item.dataset.field.split('-').map(Number);
        if (!valid()) {
          download.disabled = true;
          return say(
            t(
              '혈당 50–200, 인슐린 0–130 범위에서 입력하세요. 그래프는 마지막 유효값입니다.',
              'Use glucose 50–200, insulin 0–130. The chart retains the last valid values.',
            ),
            true,
          );
        }
        side = a;
        rows = fields.map((row) => row.map((v) => v.valueAsNumber));
        if (!M.check(j, rows[a][j])) return;
        hint();
        update();
      } else if (item.id.startsWith('ob-slider-')) {
        rows[side][+item.id.at(-1) + 2] = item.valueAsNumber;
        sync();
        hint();
        update();
      }
    });
    root.addEventListener('change', (e) => {
      if (e.target.tagName === 'SELECT') update();
    });

    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const adjust = (j, v) => {
      const [lo, hi] = M.limits[j];
      rows[side][2 + j] = Math.min(hi, Math.max(lo, Math.round(v * 10) / 10));
    };
    const pitch = (p) => Math.max(0.22, Math.min(1.04, p));
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (e.ctrlKey || e.altKey || e.metaKey || (!d && e.key !== '0')) return;
      e.preventDefault();
      if (!d) angle = C.home();
      else if (e.shiftKey) angle = { yaw: angle.yaw + d[0] * 0.1, pitch: pitch(angle.pitch + d[1] * 0.08) };
      else {
        d.forEach((v, j) => {
          if (v) adjust(j, rows[side][2 + j] + v);
        });
        sync();
        hint();
      }
      update();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!view || drag || e.button !== 0) return;
      const [x, y] = pos(e);
      const hit = [view.marker, ...view.spots.map((z) => z.p)].some((p) => Math.hypot(p[0] - x, p[1] - y) < 24);
      drag = { id: e.pointerId, x, y, phase: hit ? 'move' : 'rotate', view, angle: { ...angle } };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('ob-grabbing');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const [x, y] = pos(e),
        dx = x - drag.x,
        dy = y - drag.y;
      if (drag.phase === 'move') {
        const { marker, inverse } = drag.view;
        const [u, v] = inverse(marker[0] + dx, marker[1] + dy);
        adjust(0, 125 + 75 * u);
        adjust(1, 65 + 65 * v);
        sync();
        hint();
        update();
      } else {
        angle = { yaw: drag.angle.yaw + dx * 0.009, pitch: pitch(drag.angle.pitch - dy * 0.006) };
        refresh();
      }
    });
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      canvas.classList.remove('ob-grabbing');
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(name, release);
    canvas.addEventListener('dblclick', () => choose('home'));
    const watcher = new ResizeObserver(refresh);
    watcher.observe(canvas);
    sync();
    hint();
    update();
    if (params.input) {
      el('input').value = params.input;
      apply();
    }
    return {
      file() {
        if (!mode && !valid()) return null;
        return [
          new Blob([mode ? M.resultsCSV(archive()) : M.csv(trial)], { type: 'text/csv;charset=utf-8' }),
          mode ? 'matched-meal-evaluation.csv' : 'hypothetical-meals.csv',
        ];
      },
      dispose() {
        disposed = true;
        watcher.disconnect();
        cancelAnimationFrame(raf);
      },
    };
  }
  S.ObserverLab = Object.freeze({ create });
})(globalThis.HWMStudio);
