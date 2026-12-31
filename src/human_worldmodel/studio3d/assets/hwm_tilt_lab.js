/* Separate the experimental timeline, the frozen-beat inspection and
 * the standing task. Inputs are disposed when the viewer closes. */
(function (S) {
  'use strict';
  const D = S.TiltData,
    M = S.TiltModel,
    G = S.TiltGraph,
    V = S.TiltView;
  const limit = (v, a, b) => Math.max(a, Math.min(b, v));
  function create(dialog, { t }, st, opts, save, software) {
    const root = dialog.querySelector('#tt-shell');
    const abort = new AbortController(),
      { signal } = abort;
    const q = (id) => root.querySelector('#tt-' + id);
    const on = (n, e, fn) => n.addEventListener(e, fn, { signal });
    const bind = (id, fn) => on(q(id), 'click', fn);
    const set = (id, v) => {
      const n = q(id);
      if (n.textContent !== v) n.textContent = v;
    };
    const all = (k) => [...root.querySelectorAll('[data-tt-' + k + ']')];
    const value = (el, k) => el.getAttribute('data-tt-' + k);
    const press = (k, v) =>
      all(k).forEach((el) => el.setAttribute('aria-pressed', String(value(el, k) === String(v))));
    const group = (k, fn) => all(k).forEach((el) => on(el, 'click', () => fn(value(el, k))));
    // Keep unedited cohort, prompt and day values at their original precision.
    const originals = new WeakMap();
    const field = (id) => {
      const node = q(id),
        stored = originals.get(node);
      return stored?.display === node.value ? stored.number : node.valueAsNumber;
    };
    const input = (id, v) => {
      const node = q(id);
      node.value = v == null ? '' : Number(v.toFixed(2));
      if (v == null) originals.delete(node);
      else originals.set(node, { number: v, display: node.value });
    };
    on(root, 'input', (e) => originals.delete(e.target));
    const digits = (x, d = 2) => x.toFixed(d);
    const initial = M.solve(opts);
    const experiments = new Map([[initial.dir, initial]]);
    const labels = G.names(t);
    const day = st.result.current.data;
    const baseline = [day.hr[st.minute], day.stroke[st.minute]];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let view = opts.view || 'table',
      f = initial,
      metric = initial.update[1] != null ? 1 : 0;
    let sec = initial.measured ? 65 : view === 'heart' ? 175 : -initial.duration * 0.39;
    let state = f.at(sec),
      fraction = 0.34,
      mode = '',
      visual = 'circulation',
      heart = 'four';
    let chart,
      editing = false,
      disposed = false,
      visible = true,
      animation = 0,
      previous = 0;
    const scene = S.TiltScene.create(root, t, signal, software, (active) => {
      visible = active;
      sync();
    });
    const station = () => view === 'heart' || view === 'table';
    const ticks = () => station() && visible && !disposed && !document.hidden && mode && !editing;
    const showPhase = () => {
      const beat = M.beat(state, fraction);
      const moving = !!mode;
      if (view === 'heart') {
        q('beat').value = Math.round(fraction * 1000);
        const phase = [
          t('박출 전', 'Pre-ejection'),
          t('박출 중', 'Ejection'),
          t('박출 후', 'After ejection'),
        ][beat.part];
        set('beat-name', phase + ' · ' + Math.round(beat.elapsed) + ' ms');
        q('beat').setAttribute('aria-valuetext', q('beat-name').textContent);
        set(
          'ml',
          t('누적 박출 ', 'Ejected ') + digits(beat.ejected, 1) + ' / ' + digits(state.current[1], 1) + ' mL',
        );
      }
      scene.show(state, beat, moving);
    };
    function read() {
      const { current: x, reference: p, s, degree, period, qb } = state;
      const j = metric,
        unit = ' ' + G.units[j];
      const start = f.before[0];
      const caption =
        s === -f.duration
          ? t('기준', 'Reference')
          : s < 0
            ? t('이동 중', 'Moving')
            : t('정지 후', 'After motion');
      set('angle', degree.toFixed(1) + '°');
      set('position', caption);
      const stamp =
        s === -f.duration
          ? f.dir === 'up'
            ? t('앞선 휴식', 'Earlier rest')
            : t('경사 유지', 'Earlier tilt')
          : G.signed(s, 1) + ' s';
      set('at', stamp);
      q('time').value = Math.round(((s + f.duration) * 10000) / (180 + f.duration));
      q('time').setAttribute('aria-valuetext', stamp);
      for (let k = 0; k < 7; k++) {
        set('v-' + k, G.fmt(x[k], k));
        set('d-' + k, G.signed(x[k] - start[k], G.digits[k]));
      }
      set('value', G.fmt(x[j], j) + unit);
      set('mini', G.fmt(x[0], 0) + ' bpm  ×  ' + G.fmt(x[1], 1) + ' mL  →  ' + G.fmt(x[6], 6) + ' L/min  ↓');
      set(
        'study-read',
        t('관측 ', 'Group ') +
          G.fmt(state.avg[j], j) +
          ' · ' +
          G.fmt(state.lo[j], j) +
          '–' +
          G.fmt(state.hi[j], j) +
          unit,
      );
      const changed = f.measured && (j === 6 || f.update[j] != null);
      set(
        'uncertainty',
        changed
          ? t('보정 전 ', 'Prior ') + G.fmt(p[j], j) + unit
          : t('시작 ', 'Start ') + G.fmt(start[j], j) + unit,
      );
      const result = f.measured
        ? s <= 30
          ? t('측정 대기 중', 'Awaiting update')
          : t('측정 반영', 'Updated')
        : t('시작값 회귀', 'Baseline fit');
      set('sample', result + ' · n = ' + f.data.n);
      if (view === 'heart') {
        const track = q('delay').querySelector('.tt-track');
        [...track.children].forEach(
          (node, i) => (node.style.width = (100 * [qb, x[2], period - qb - x[2]][i]) / period + '%'),
        );
        set('pre', 'Q–B ' + Math.round(qb) + ' ms');
        set('lvet', 'LVET ' + Math.round(x[2]) + ' ms');
        set('interval', t('주기 ', 'Cycle ') + Math.round(period) + ' ms');
      }
      if (chart && !editing) chart.place(state);
      showPhase();
    }
    function drawGraph() {
      if (disposed || editing || !station() || !q('graph').clientWidth) return;
      chart = G.graph(q('graph'), t, f, metric);
      q('graph').setAttribute('aria-valuemin', String(-f.duration));
      q('graph').setAttribute('aria-label', labels[metric] + t(' 시간 이동', ' by time'));
      chart.place(state);
    }
    function select(j) {
      metric = Number(j);
      press('signal', metric);
      set('signal', labels[metric]);
      root.style.setProperty('--tt-color', G.colours[metric]);
      q('prior').hidden = !f.measured || !(metric === 6 || f.update[metric] != null);
      set(
        'explain',
        [
          t(
            '심박수와 1회 박출량은 서로 다르게 변합니다. 맥박을 관측해도 박출량은 따로 측정해야 보정할 수 있습니다.',
            'Pulse and stroke change differently. A pulse update affects output but leaves the stroke estimate unchanged.',
          ),
          t(
            '심장이 한 번에 내보내는 양입니다. 임피던스 장비의 박출량 추정치를 학습했습니다.',
            'The amount ejected per beat. The training targets were monitor estimates from impedance cardiography.',
          ),
          t(
            'LVET는 박출이 지속되는 시간입니다. 박출 시작 전의 Q–B 간격과 구분합니다.',
            'LVET is the duration of ejection. Q–B runs from electrical activation to a marker of ejection onset.',
          ),
          ...Array(3).fill(
            t(
              '장비의 압력 추정치를 자세별로 학습했습니다. 위아래 표식의 높이 차를 이 값에 더해 장기 압력으로 해석할 수 없습니다.',
              'Posture fits use monitor pressure estimates. Adding a vertical offset cannot recover organ pressure.',
            ),
          ),
          t(
            '반올림 전 심박수와 1회 박출량을 곱해 1,000으로 나눕니다. 관측 평균은 참여자별 박동에서 곱을 먼저 계산하므로 다릅니다.',
            'Multiply unrounded rate and stroke, then divide by 1,000. The observed cohort averages products calculated beat by beat.',
          ),
        ][metric],
      );
      set(
        'compare',
        t(
          '숫자 아래는 기준 대비 변화입니다. 항목을 누르면 그래프가 바뀝니다.',
          'Changes from reference appear below each value. Choose a value to plot.',
        ),
      );
      drawGraph();
      if (station()) read();
    }
    function seek(s) {
      sec = limit(s, -f.duration, 180);
      state = f.at(sec);
      read();
    }
    function tick(now) {
      animation = 0;
      if (!ticks()) return;
      const dt = Math.max(0, now - previous);
      if (dt >= (software ? 65 : 30)) {
        previous = now;
        if (mode === 'time') {
          // A fast pass over three minutes still leaves several seconds
          // to watch the physical movement. Never speed up the beat viewer.
          const rate = parseFloat(q('speed').value),
            motion = Math.min(rate, 4);
          const time = dt / 1000;
          const next =
            sec >= 0
              ? sec + time * rate
              : sec + motion * time <= 0
                ? sec + motion * time
                : (time + sec / motion) * rate;
          fraction = (fraction + dt / state.period) % 1;
          if (next >= 180) {
            mode = '';
            seek(180);
            sync();
            return;
          }
          seek(next);
        } else {
          fraction = (fraction + (dt * Number(q('beat-rate').value)) / state.period) % 1;
          showPhase();
        }
      }
      if (ticks()) animation = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(animation);
      previous = performance.now();
      if (disposed) return;
      const run = mode === 'time',
        beat = mode === 'beat';
      set(
        'play',
        run ? t('일시정지', 'Pause') : sec >= 175 ? t('다시 재생', 'Replay') : t('경사 재생', 'Play tilt'),
      );
      set('beat-play', beat ? t('정지', 'Pause') : t('박동 재생', 'Play beat'));
      q('play').setAttribute('aria-pressed', String(run));
      q('beat-play').setAttribute('aria-pressed', String(beat));
      if (ticks()) animation = requestAnimationFrame(tick);
    }
    function pause() {
      mode = '';
      sync();
    }
    function jump(s) {
      pause();
      seek(s);
      sync();
    }
    bind('play', () => {
      if (mode === 'time') {
        pause();
        showPhase();
        return;
      }
      if (editing) edit(false);
      if (sec >= 175) seek(-f.duration);
      mode = 'time';
      sync();
    });
    bind('beat-play', () => {
      if (editing) edit(false);
      mode = mode === 'beat' ? '' : 'beat';
      sync();
      showPhase();
    });
    group('at', (pos) => jump({ base: -f.duration, stop: 0, obs: 25, one: 60, last: 175 }[pos]));
    on(q('time'), 'input', () => jump((q('time').valueAsNumber * (180 + f.duration)) / 10000 - f.duration));
    function phase(x) {
      pause();
      fraction = x;
      showPhase();
    }
    on(q('beat'), 'input', () => phase(q('beat').valueAsNumber / 1000));
    group('edge', (k) =>
      phase({ q: 0, start: state.qb, end: state.qb + state.current[2] }[k] / state.period),
    );
    const plot = q('graph');
    on(plot, 'pointerdown', (e) => {
      if (e.button !== 0 || !chart) return;
      plot.setPointerCapture(e.pointerId);
      jump(chart.time(e.clientX));
    });
    on(plot, 'pointermove', (e) => {
      if (plot.hasPointerCapture(e.pointerId)) jump(chart.time(e.clientX));
    });
    on(plot, 'keydown', (e) => {
      const s = {
        ArrowLeft: sec - 1,
        ArrowRight: sec + 1,
        ArrowDown: sec - 10,
        ArrowUp: sec + 10,
        Home: -f.duration,
        End: 180,
      }[e.key];
      if (Number.isFinite(s)) {
        e.preventDefault();
        e.stopPropagation();
        jump(s);
      }
    });
    group('signal', select);
    function fill(run) {
      run.initial.forEach((v, i) => input('base-' + i, v));
      run.update.forEach((v, i) => input('read-' + i, v));
      input('qb', run.early);
      q('error').hidden = true;
    }
    function edit(active) {
      pause();
      editing = active;
      press('view', view);
      q('signals').hidden = active;
      q('editor').hidden = !active;
      set('settings', active ? t('그래프로', 'Back to plot') : t('수치 보정', 'Calibrate'));
      q('settings').setAttribute('aria-expanded', String(active));
      if (active) {
        fill(f);
        set(
          'context',
          f.dir === 'up'
            ? t(
                '기립 전 별도 휴식 구간의 마지막 2분입니다.',
                'Use the last two minutes of the earlier rest record.',
              )
            : t(
                '수평 복귀 전 경사 상태의 마지막 2분입니다.',
                'Use the final two minutes in the earlier elevated position.',
              ),
        );
        set(
          'current',
          S.WorldView.clock(st.start + st.minute) +
            ' · ' +
            digits(baseline[0], 1) +
            ' bpm · ' +
            digits(baseline[1], 1) +
            ' mL',
        );
      } else drawGraph();
    }
    bind('mini', () => q('local').scrollIntoView({ block: 'start' }));
    bind('settings', () => edit(!editing));
    bind('cancel', () => edit(false));
    bind('default', () => fill(M.solve({ dir: f.dir })));
    bind('world', () => baseline.forEach((v, j) => input('base-' + j, v)));
    bind('example', () => {
      (f.dir === 'up' ? [80, 68] : [62, 95]).forEach((v, j) => input('read-' + j, v));
    });
    function compute() {
      try {
        const base = M.limits.map((_, k) => field('base-' + k));
        const update = [0, 1].map((j) => {
          const el = q('read-' + j);
          return !el.value && !el.validity.badInput ? null : field('read-' + j);
        });
        const next = M.solve({ dir: f.dir, base, update, qb: field('qb') });
        experiments.set(f.dir, next);
        f = next;
        if (f.measured && sec <= 30) sec = 65;
        state = f.at(sec);
        metric = f.update[1] != null ? 1 : f.update[0] != null ? 0 : metric;
        edit(false);
        refresh();
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        const bad = [...q('input').querySelectorAll('input')].find(
          (n) => !n.validity.valid || (!n.id.includes('read-') && !n.value),
        );
        const warning = {
          pressure: t(
            '수축기압 ≥ 평균압 ≥ 이완기압 순서를 전 구간에서 유지할 수 없습니다.',
            'Pressure must stay ordered throughout the replay. Check systolic ≥ mean ≥ diastolic.',
          ),
          cycle: t(
            '박출 전 시간과 박출 시간이 한 주기를 넘습니다. 맥박과 두 간격을 확인하세요.',
            'The pre-ejection delay and duration must fit into each beat. Check pulse and timing.',
          ),
          positive: t(
            '일부 구간에서 0 이하의 예측이 나옵니다. 시작값을 확인하세요.',
            'A prediction falls to zero or below. Check starting values.',
          ),
        }[e.message];
        set(
          'error',
          warning ||
            (bad
              ? t('범위를 확인하세요. ', 'Check this range. ') + bad.min + ' – ' + bad.max
              : t('입력값과 단위를 확인하세요.', 'Check inputs and units.')),
        );
        q('error').hidden = false;
        if (bad) bad.focus();
      }
    }
    bind('apply', compute);
    on(q('input'), 'keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        compute();
      }
    });
    bind('csv', () =>
      save(new Blob([M.csv(f)], { type: 'text/csv;charset=utf-8' }), 'hwm-tilt-' + f.dir + '.csv'),
    );
    on(q('study'), 'click', (e) => {
      if (e.target.closest('#tt-fit-file'))
        save(new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' }), 'hwm-tilt-aggregate.json');
    });
    let key = 'qb',
      math = opts.task?.math || false,
      stress = true;
    const clocks = { qb: opts.task?.earlyMs ?? 110, rb: 76 };
    input('early', clocks.qb);
    input('resting', opts.task?.earlyRate ?? 75);
    input('during', opts.task?.currentRate ?? 95);
    function talk() {
      press('clock', key);
      press('condition', stress ? 'stress' : 'friendly');
      press('task', math ? 'math' : 'interview');
      const c = D.clocks[key];
      const names = {
        known: t('맥박과 조건', 'Pulse + context'),
        carry: t('휴식값 유지', 'Pause held'),
        updated: t('간격 추가', 'With interval'),
      };
      const line = key === 'qb' ? 'Q–B' : t('추정 R–B', 'Est. R–B');
      const a = c.toTilt;
      set(
        'talk-mae',
        line +
          ' · ' +
          t('평균 절대 오차 ', 'Mean absolute error ') +
          Object.entries(names)
            .map(([k, l]) => l + ' ' + digits(c.mae[k === 'updated' ? 'early' : k]) + ' ms')
            .join(' · '),
      );
      set(
        'talk-limit',
        key === 'qb'
          ? t(
              '15명 중 11명에서 오차가 줄었지만, 차이의 95% 구간은 0을 포함했습니다.',
              'Error fell for 11 of 15 people. The 95% interval on the change included zero.',
            ) +
              ' [' +
              c.vs.known.ci.map((x) => digits(x, 3)).join(', ') +
              '] ms'
          : t(
              'R은 추정 시각입니다. Q 기준과의 차이에는 분할 가정이 포함됩니다.',
              'R is inferred. Comparisons with Q timing depend on the segmentation assumption.',
            ),
      );
      set(
        'transfer',
        line +
          ' · n = ' +
          a.n +
          ' · ' +
          t('관측 변화 ', 'Observed change ') +
          G.signed(a.meanChange, 2) +
          ' ms · ' +
          t('예측 ', 'Estimate ') +
          G.signed(a.meanEstimate, 2) +
          ' ms. ' +
          t(
            '맥박 변화에 대한 기울기 하나만 옮겼을 때 오차가 커졌습니다.',
            'Only a single pulse slope transferred. Error increased.',
          ) +
          ' ' +
          digits(a.carry) +
          ' → ' +
          digits(a.transferred) +
          ' ms.',
      );
      try {
        const res = M.interview({
          key,
          math,
          stress,
          earlyMs: field('early'),
          earlyRate: field('resting'),
          currentRate: field('during'),
        });
        clocks[key] = field('early');
        q('talk-chart').innerHTML = Object.entries(names)
          .map(
            ([k, name]) =>
              `<div><div class="tt-row"><b>${name}</b><strong>${digits(res[k], 1)} ms</strong></div><div class="tt-track"><i style="width:${(res[k] * 100) / 240}%"></i></div></div>`,
          )
          .join('');
        q('talk-error').hidden = true;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        q('talk-chart').replaceChildren();
        set('talk-error', line + ' ' + q('early').min + '–' + q('early').max + ' ms · 35–180 bpm');
        q('talk-error').hidden = false;
      }
    }
    for (const id of ['early', 'resting', 'during']) on(q(id), 'input', talk);
    group('clock', (k) => {
      key = k;
      q('early').min = key === 'qb' ? 50 : 20;
      q('early').max = key === 'qb' ? 220 : 190;
      input('early', clocks[key]);
      talk();
    });
    group('task', (k) => {
      math = k === 'math';
      talk();
    });
    group('condition', (k) => {
      stress = k === 'stress';
      talk();
    });
    function art(k) {
      const table = view === 'table';
      if (table) visual = k;
      else heart = k;
      press('layer', k);
      scene.layer(k);
      const ef = S.Ventricle.sample.ef.toFixed(0);
      set(
        'stage-caption',
        table
          ? t(
              '머리·발목은 심장 높이 대비 정수압 차이입니다. 실제 국소 혈압과 다릅니다. 드래그로 회전하세요.',
              'Head and ankle show static offsets from heart level. Actual local pressures can differ. Drag to orbit.',
            )
          : k === 'wall'
            ? t(
                '모형의 박출률을 고정해 박출량에 맞춘 좌심실입니다. 가정 박출률 ',
                'LV volume is scaled to stroke with a fixed illustrative ejection fraction of ',
              ) +
              ef +
              '%.'
            : t(
                '박동 시간은 모형을 따릅니다. 심장의 크기와 형태는 공통 해부학 자료입니다.',
                'Timing follows the model. Size and shape use shared reference anatomy.',
              ),
      );
    }
    group('layer', art);
    function refresh() {
      pause();
      press('view', view);
      press('dir', f.dir);
      q('direction').hidden = view === 'interview';
      q('interview').hidden = view !== 'interview';
      q('study').hidden = view !== 'study';
      q('work').hidden = !station();
      if (view === 'study') {
        q('study').innerHTML = V.study(t, f.dir);
        return;
      }
      if (view === 'interview') {
        talk();
        return;
      }
      const table = view === 'table';
      q('tlayers').hidden = !table;
      q('hlayers').hidden = table;
      q('delay').hidden = table;
      q('clock').hidden = table;
      q('pins').hidden = !table;
      q('front').hidden = !table;
      set(
        'title',
        f.dir === 'up'
          ? t('기립 중 순환', 'Circulation on ascent')
          : t('수평 복귀 중 순환', 'Return to horizontal'),
      );
      set('detail', table ? t('한 박동 보기', 'Inspect one beat') : t('전신 경사 보기', 'View tilt table'));
      q('caution').hidden = !f.extrapolate;
      set(
        'caution',
        t(
          '적어도 한 값이 집단 평균에서 표준편차 2배 이상 떨어져 있습니다. 오차가 커질 수 있습니다.',
          'At least one input lies beyond two cohort standard deviations. Larger errors are possible.',
        ),
      );
      q('speed').title = t('이동 중에는 최대 4배속입니다.', 'Capped at 4× during table movement.');
      edit(false);
      art(table ? visual : heart);
      select(metric);
      sync();
    }
    function open(k) {
      if (view === k) return;
      view = k;
      refresh();
      dialog.querySelector('.w-dialog-body').scrollTop = 0;
    }
    group('view', open);
    group('dir', (dir) => {
      if (dir === f.dir) return;
      if (!experiments.has(dir)) experiments.set(dir, M.solve({ dir }));
      f = experiments.get(dir);
      sec = -f.duration;
      state = f.at(sec);
      refresh();
    });
    bind('detail', () => open(view === 'table' ? 'heart' : 'table'));
    bind('to-heart', () => open('heart'));
    on(document, 'visibilitychange', sync);
    on(reduced, 'change', () => {
      if (reduced.matches) {
        pause();
        showPhase();
      }
    });
    const observer = new ResizeObserver(drawGraph);
    observer.observe(plot);
    refresh();
    return {
      dispose() {
        disposed = true;
        cancelAnimationFrame(animation);
        observer.disconnect();
        abort.abort();
        scene.dispose();
      },
    };
  }
  S.TiltLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
