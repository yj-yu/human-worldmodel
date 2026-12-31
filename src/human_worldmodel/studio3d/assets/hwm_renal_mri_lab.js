/* The short observation never loops across the unobserved part of a
 * cardiac cycle. Only a deliberate export includes local input data. */
(function (S) {
  'use strict';
  const M = S.RenalMRI,
    D = S.RenalMRIData,
    V = S.RenalMRIView;
  const clamp = (ms) => Math.min(650, Math.max(50, ms));
  const num = (x) => Math.round(x);
  const signed = (x) => (num(x) > 0 ? '+' : '') + num(x);
  function create(dialog, { t, at }, st, initial, save, software) {
    const root = dialog.querySelector('#rm-shell'),
      abort = new AbortController(),
      { signal } = abort;
    const q = (id) => root.querySelector('#rm-' + id);
    const on = (el, k, fn) => el.addEventListener(k, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const text = (id, v) => {
      if (q(id).textContent !== String(v)) q(id).textContent = v;
    };
    const all = (k) => [...root.querySelectorAll('[data-rm-' + k + ']')];
    const attr = (el, k) => el.getAttribute('data-rm-' + k);
    const group = (k, fn) => all(k).forEach((n) => on(n, 'click', () => fn(attr(n, k))));
    const press = (k, value) =>
      all(k).forEach((n) => n.setAttribute('aria-pressed', String(attr(n, k) === String(value))));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const graph = q('graph');
    let tab = initial.view || 'compare',
      side = initial.side || 0,
      layer = initial.layer || 'section';
    let physical = tab === 'physics' || layer !== 'section',
      showSource = false,
      trace = null,
      fit;
    let disposed = false,
      playing = false,
      visible = true,
      animation = 0,
      previous = 0,
      time = 160;
    const scene = S.RenalMRIScene.create(
      root,
      t,
      signal,
      software,
      st.result.current.data.bladder[st.minute],
      (active) => {
        visible = active;
        sync();
      },
    );
    const common = { t, q, on, click, text };
    const input = S.RenalMRIInput.create({ ...common, initial, save, refresh });
    const controls = S.RenalMRIControls.create({
      ...common,
      st,
      at,
      change: () => {
        physical = true;
        refresh();
      },
    });
    function redraw() {
      if (!fit || tab !== 'compare' || !graph.clientWidth) return;
      trace = S.RenalMRIGraph.render(graph, fit, controls.read(), input.current().repeat, showSource);
      trace.at(time);
    }
    function paint() {
      if (disposed || tab === 'study' || !fit) return;
      const net = controls.read(),
        f = M.time(net, fit, time);
      q('time').value = num(time);
      text('clock', 'R + ' + num(time) + ' ms');
      text('v', num((physical ? f.physical : f.prediction).velocity));
      text('estimate', num(f.prediction.velocity));
      text('avg', num(f.group.velocity));
      text('calc', num(f.physical.velocity));
      text('instant', f.physical.flow.toFixed(2));
      text('supply', f.volume.toFixed(1));
      if (tab === 'compare') {
        trace?.at(time);
        if (input.current().repeat)
          text('repeat', t('재촬영 ', 'Repeat ') + num(repeatCurve.at(time).velocity) + ' mm/s');
      }
      scene.show(f, net, side, physical, playing);
    }
    function run() {
      return playing && visible && !disposed && !document.hidden && tab !== 'study';
    }
    function tick(now) {
      animation = 0;
      if (!run()) return;
      if (previous) time = clamp(time + Math.max(0, now - previous) * Number(q('playback').value));
      previous = now;
      if (time >= 650) return pause();
      paint();
      animation = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(animation);
      animation = previous = 0;
      if (disposed) return;
      q('play').setAttribute('aria-pressed', String(playing));
      text('play', playing ? t('멈춤', 'Pause') : time >= 650 ? t('재시작', 'Replay') : t('재생', 'Play'));
      if (run()) animation = requestAnimationFrame(tick);
    }
    function pause() {
      playing = false;
      sync();
      paint();
    }
    function seek(ms) {
      time = clamp(ms);
      pause();
    }
    function description() {
      const cut = layer === 'section';
      const name = side ? t('왼 신동맥', 'Left renal') : t('오른 신동맥', 'Right renal');
      const model = physical ? t('혈관망', 'Network') : t('예측', 'Forecast');
      q('visual').dataset.trace = physical ? 'network' : 'model';
      text('probe', name + ' · ' + model);
      const diameter = physical ? controls.read().run.at(side, time).diameter : S.RenalInlet.fixed.diameter;
      const label = physical ? t('모형 내경 ', 'Modeled Ø ') : t('예시 내경 ', 'Illustrative Ø ');
      text(
        'key',
        cut
          ? label +
              diameter.toFixed(2) +
              ' mm · ' +
              t(
                '표식은 입구에서 15 mm 지점의 평균 유속으로 움직입니다. 벽 두께와 질감은 예시입니다.',
                'Tracers move at mean speed 15 mm from the origin. Wall thickness and texture are illustrative.',
              )
          : t(
              '밝기는 압력 변화, 흰 띠는 맥파 도달 시점입니다. 작은 분지는 위치만 표시합니다. 굵기와 표식 위치는 예시입니다.',
              'Brightness shows pressure change. A pale band tracks pulse arrival. Small branches show anatomy only. Sizes and marker positions are illustrative.',
            ),
      );
      press('trace', physical ? 'network' : 'model');
      press('layer', layer);
    }
    let repeatCurve = null;
    function refresh() {
      fit = input.infer(q('method').value);
      const net = controls.read(),
        calc = net.curves[side];
      const repeat = input.current().repeat;
      repeatCurve = repeat ? M.curve(repeat) : null;
      input.describe(fit);
      const stamp = (c) => '◆ ' + num(c.peak) + ' · ' + c.delay + ' ms';
      text('estimate-note', stamp(fit.predicted));
      text('avg-note', stamp(fit.mean));
      text('calc-note', stamp(calc));
      const gap = calc.delay - fit.mean.delay;
      text('contrast', t('평균 대비 혈관망 정점 ', 'Network peak vs mean ') + signed(gap) + ' ms');
      text(
        'interpret',
        t('정점 높이 차이는 ', 'Peak height differs by ') +
          signed(calc.peak - fit.mean.peak) +
          ' mm/s' +
          t(
            '입니다. MRI는 재촬영 집단 평균입니다. 유량은 혈관망에서만 계산합니다.',
            ' vs the repeat-scan mean. Only the network estimates volume flow.',
          ) +
          (net.period < 650
            ? t(
                ' 음영은 혈관망의 두 번째 박동입니다. 정점은 첫 박동에서 찾습니다.',
                ' Shading marks the next network beat. Its peak is excluded.',
              )
            : ''),
      );
      press('side', side);
      q('overlay').setAttribute('aria-pressed', String(showSource));
      description();
      redraw();
      paint();
    }
    function open(k, scroll = true) {
      tab = k;
      press('tab', tab);
      q('work').hidden = q('target').hidden = tab === 'study';
      for (const v of ['compare', 'input', 'physics', 'study']) q(v).hidden = v !== tab;
      if (k === 'physics') physical = true;
      if (k === 'input' && physical) {
        physical = false;
        if (layer !== 'section') {
          layer = 'section';
          scene.switchMode(layer);
        }
      }
      if (k === 'study') playing = false;
      refresh();
      sync();
      if (scroll) {
        const panel = dialog.querySelector('.w-dialog-body');
        const narrow = matchMedia('(max-width: 840px)').matches;
        panel.scrollTop =
          narrow && tab !== 'study'
            ? panel.scrollTop + q(tab).getBoundingClientRect().top - panel.getBoundingClientRect().top - 10
            : 0;
      }
    }
    group('tab', (k) => open(k));
    group('side', (k) => {
      side = Number(k);
      input.choose(side);
      refresh();
    });
    group('layer', (k) => {
      if (k !== 'section') physical = true;
      layer = k;
      scene.switchMode(k);
      description();
      paint();
    });
    group('trace', (k) => {
      physical = k === 'network';
      if (!physical && layer !== 'section') {
        layer = 'section';
        scene.switchMode(layer);
      }
      description();
      paint();
    });
    click('play', () => {
      if (playing) return pause();
      if (time >= 650) time = 50;
      playing = true;
      sync();
      paint();
    });
    click('start', () => seek(50));
    click('end', () => seek(650));
    click('net-peak', () => {
      physical = true;
      description();
      seek(controls.read().curves[side].delay);
    });
    click('forecast-peak', () => {
      if (layer !== 'section') {
        layer = 'section';
        scene.switchMode(layer);
      }
      physical = false;
      description();
      seek(fit.predicted.delay);
    });
    click('change', () => open('input'));
    click('tune', () => open('physics'));
    click('compare-in', () => open('compare'));
    click('compare-net', () => open('compare'));
    click('overlay', () => {
      showSource = !showSource;
      refresh();
    });
    click('csv', () =>
      save(
        new Blob([M.csv(fit, controls.read(), input.current().repeat)], { type: 'text/csv;charset=utf-8' }),
        'hwm-renal-' + D.order[side] + '-' + (input.current().first ? 'import' : 'synthetic') + '.csv',
      ),
    );
    click('download', () =>
      save(new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' }), 'hwm-renal-aggregate.json'),
    );
    on(q('time'), 'input', () => seek(q('time').valueAsNumber));
    on(q('method'), 'change', refresh);
    on(graph, 'pointerdown', (e) => {
      if (!trace || e.button !== 0) return;
      graph.setPointerCapture(e.pointerId);
      seek(trace.time(e.clientX));
    });
    on(graph, 'pointermove', (e) => {
      if (graph.hasPointerCapture(e.pointerId)) seek(trace.time(e.clientX));
    });
    on(graph, 'keydown', (e) => {
      const ms = {
        Home: 50,
        End: 650,
        ArrowLeft: time - 10,
        ArrowRight: time + 10,
        ArrowUp: time + 10,
        ArrowDown: time - 10,
        PageUp: time + 50,
        PageDown: time - 50,
      }[e.key];
      if (!Number.isFinite(ms)) return;
      e.preventDefault();
      e.stopPropagation();
      seek(ms);
    });
    on(document, 'visibilitychange', () => {
      sync();
      paint();
    });
    on(reduced, 'change', () => {
      if (reduced.matches) pause();
    });
    const resize = new ResizeObserver(redraw);
    resize.observe(graph);
    scene.switchMode(layer);
    if (!reduced.matches && tab === 'compare') {
      time = 50;
      playing = true;
    }
    open(tab, false);
    return {
      dispose() {
        disposed = true;
        cancelAnimationFrame(animation);
        resize.disconnect();
        abort.abort();
        input.cancel();
        scene.dispose();
      },
    };
  }
  S.RenalMRILab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
