/* Controller for a steady, single-segment counterfactual. Keep these settings
   local to the dialog. Travel-time distributions are a separate download. */
(function (S) {
  'use strict';
  const V = S.KidneyView,
    B = S.KidneyBoard,
    K = S.Kidney,
    F = S.KidneyFiles;
  const { fmt, pct } = B,
    { icon } = S.WorldView,
    { clamp } = S.KidneyCamera;
  function create(root, { t }, st, config, save, software) {
    const shell = root.querySelector('#kb-shell'),
      q = (id) => shell.querySelector('#kb-' + id);
    const panel = shell.querySelector('.kb-panel');
    const control = new AbortController(),
      { signal } = control;
    const on = (element, name, fn) => element.addEventListener(name, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const words = V.labels(t);
    function announce(id, msg = '') {
      q(id).textContent = msg;
      q(id).hidden = !msg;
    }
    function press(key, v) {
      shell
        .querySelectorAll('[data-kb-' + key + ']')
        .forEach((el) =>
          el.setAttribute('aria-pressed', String(el.getAttribute('data-kb-' + key) === String(v))),
        );
    }
    const group = (key, fn) =>
      shell
        .querySelectorAll('[data-kb-' + key + ']')
        .forEach((el) => on(el, 'click', () => fn(el.getAttribute('data-kb-' + key))));
    const state = (id, v) => q(id).setAttribute('aria-pressed', String(!!v));
    let original, tree, system, scene, field, flags, clock, packet, reference, plot, plotFor;
    let requested = 0,
      frame = 0,
      last = 0,
      late = 0;
    const initial = config.time ?? 0.112;
    const ui = {
      selected: 2,
      inlet: config.inlet ?? 115,
      scale: config.scale ?? 1,
      hct: config.hct ?? 45,
      limit: 'plasma',
      metric: config.mode || 'artery',
      mode: 'artery',
      tab: config.tab === 'body' ? 'body' : 'flow',
      connected: config.tab === 'body' || !!config.connected,
      blocked: false,
      layer: 'all',
      reference: false,
      cut: config.cut ?? 0,
      shell: 0.95,
      pan: false,
      pin: true,
      trace: false,
      isolate: false,
      dim: false,
      time: initial,
      window: [0.5, 1, 5, 60].find((v) => initial <= v) ?? 60,
      speed: 0.05,
      study: config.study || 'stress',
      buffered: false,
      repeat: false,
      food: 0,
      probe: null,
    };
    const unchanged = () => ui.scale === 1 && (ui.connected || ui.inlet === 115);
    const when = () => ui.tab === 'time';
    const people = () => ui.tab === 'people';
    function label(i, context, small) {
      const key = '#' + tree.id[i];
      if (small) return key;
      return (
        (context ? t('상위 ', 'Supply ') : '') +
        key +
        ' · ' +
        fmt(field.flow[i]) +
        ' mL/min · ' +
        fmt(field.pressure[i]) +
        ' mmHg'
      );
    }
    function markPlay(active) {
      q('play').innerHTML = icon(active ? 'pause' : 'play', 17);
      q('play').title = active ? t('일시 정지', 'Pause') : t('재생', 'Play');
      q('play').setAttribute('aria-label', q('play').title);
      state('play', active);
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      markPlay(false);
    }
    function updateClock() {
      if (!clock || !when()) return;
      q('time').value = (ui.time / ui.window) * 1000;
      const seconds = ui.time.toFixed(3) + ' s';
      q('sec').textContent = seconds;
      q('time').setAttribute('aria-valuetext', seconds);
      q('output').textContent = seconds;
      const y = clock.fraction(ui.time),
        base = reference.fraction(ui.time);
      const percent = 100 * y;
      q('difference').textContent = percent.toFixed(2) + '% ' + t('도착', 'arrived');
      q('arrived').textContent = percent.toFixed(2) + '%';
      q('arrived-base').textContent = (100 * base).toFixed(2) + '%';
      if (plot) {
        q('cursor').setAttribute('transform', 'translate(' + 300 * plot.to(ui.time) + ' 0)');
        q('cursor')
          .querySelector('circle')
          .setAttribute('cy', 111 - percent);
      }
    }
    function seek(sec) {
      ui.time = clamp(sec, 0, ui.window);
      updateClock();
      scene?.play(ui.time);
    }
    function tick(now) {
      if (signal.aborted || !when() || !clock || document.hidden) return stop();
      if (last) seek(ui.time + Math.max(0, now - last) * 0.001 * ui.speed);
      last = now;
      if (ui.time >= ui.window) return stop();
      frame = requestAnimationFrame(tick);
    }
    function play() {
      if (frame || !clock) return stop();
      if (ui.time >= ui.window) seek(0);
      markPlay(true);
      frame = requestAnimationFrame(tick);
    }
    function chart() {
      if (!clock || !when()) return;
      if (clock !== plotFor || plot?.limit !== ui.window) {
        plot = B.timeChart(clock, reference, ui.window, t);
        plot.limit = ui.window;
        plotFor = clock;
        q('curve').innerHTML =
          plot.chart +
          `<div class="kb-keys"><span><i style="--ink:#58dfcb"></i>${t('현재', 'Current')}</span><span><i style="--ink:#becced"></i>${t('기준', 'Reference')}</span>${ui.window > 1 ? '<span>' + t('시간축 확대 · 로그', 'Log time scale') + '</span>' : ''}</div>`;
        q('quantiles').innerHTML = B.clockStats(t, clock, reference);
      }
      updateClock();
    }
    function study() {
      q('human').innerHTML = S.KidneyPeople.show(t, st, ui);
      press('study', ui.study);
      press('method', ui.buffered ? 'buffered' : 'fit');
      press('visit', ui.repeat ? 'repeat' : 'first');
    }
    function compare() {
      const show = ui.probe != null && !people() && !ui.blocked;
      q('probe').hidden = !show;
      q('probe').innerHTML = show ? B.inspect(tree, field, t, ui.probe, ui.proxy) : '';
    }
    function sliders() {
      for (const [key, value] of [
        ['size', field.scale * 100],
        ['inlet', field.inlet],
        ['hct', ui.hct],
      ]) {
        q(key).value = q(key + '-num').value = +value.toFixed(2);
        q(key).disabled = q(key + '-num').disabled = ui.reference && key !== 'hct';
      }
      const i = ui.selected;
      q('id').value = tree.id[i];
      if (q('nav').dataset.index !== String(i)) {
        q('nav').innerHTML = B.family(tree, field, t);
        q('nav').dataset.index = i;
      }
      q('lumen').innerHTML = B.cutaway(tree.radius[i] * 0.002 * field.scale, field.scale);
      q('half').disabled = ui.reference || field.scale === 0.5;
      q('hct-row').hidden = ui.limit === 'blood';
      q('restore').disabled = unchanged() && ui.hct === 45;
      q('base').disabled = unchanged();
      q('base').querySelector('span').textContent = ui.reference ? words.edited : words.reference;
      q('base').setAttribute('aria-label', ui.reference ? words.edited : words.reference);
      q('base').title = ui.reference
        ? words.edited
        : ui.connected
          ? t('같은 시각의 원래 지름', 'Original diameter at this instant')
          : t('원래 지름 · 115 mmHg', 'Original diameter · 115 mmHg');
      state('base', ui.reference);
    }
    function present() {
      q('lab').dataset.tab = ui.tab;
      q('lab').dataset.blocked = String(ui.blocked);
      for (const key of ['time', 'flow', 'supply'])
        shell.querySelector('[data-kb-tab=' + key + ']').disabled = ui.blocked;
      q('map').hidden = when() || ui.tab === 'supply';
      q('map-label').hidden = !q('map').hidden;
      q('map-label').textContent = when()
        ? t('동맥 표식', 'Arterial tracer')
        : t('여과 수요와 공급', 'Filtration demand and supply');
      q('knobs').hidden = people();
      q('field').hidden = people() || ui.blocked;
      q('flow').hidden = ui.tab !== 'flow';
      q('supply').hidden = ui.tab !== 'supply';
      q('people').hidden = !people();
      q('player').hidden = q('timeboard').hidden = !when();
      q('actions').hidden = people();
      q('data').hidden = q('snapshot').hidden = people() || ui.blocked;
      q('layer').value = ui.layer;
      q('speed').value = ui.speed === 1 ? '1.0' : ui.speed;
      q('cut').value = ui.cut;
      q('plane').textContent = ui.cut + '%';
      q('coat').disabled = ui.layer !== 'all' || ui.isolate;
      state('coat', ui.shell && !q('coat').disabled);
      for (const id of ['trace', 'pan', 'isolate', 'pin']) state(id, ui[id]);
      press('tab', ui.tab);
      press('window', ui.window);
      press('mode', ui.metric);
      press('limit', ui.limit);
      q('legend').innerHTML = B.legend(t, ui);
      q('state').textContent = people()
        ? t('별도 모형', 'Separate model')
        : ui.reference
          ? t('기준 · ', 'Reference · ') + +field.inlet.toFixed(1) + ' mmHg'
          : +field.inlet.toFixed(1) + ' mmHg · ' + +(field.scale * 100).toFixed(1) + '%';
      if (when()) q('caption').textContent = t('주입 후', 'Since injection');
      else {
        q('caption').textContent = ui.connected && !people() ? system.name() : words.model;
        q('output').innerHTML = field.total.toFixed(1) + ' <small>mL/min</small>';
        q('difference').innerHTML =
          ui.reference || unchanged()
            ? t('기준 유량', 'Reference flow')
            : B.delta(pct(field.total, tree.baseField.total)) + ' ' + t('기준 대비', 'vs reference');
      }
    }
    function renderBoard() {
      sliders();
      present();
      system.render();
      compare();
      if (ui.blocked) return;
      q('field').innerHTML = B.readouts(tree, field, t, clock);
      if (when()) updateClock();
      if (ui.tab === 'flow') {
        q('share').innerHTML = B.split(tree, field, t);
        q('children').innerHTML = B.vicinity(tree, field, t);
        q('speedtest').innerHTML = B.changes(tree, field, t);
      }
      if (ui.tab === 'supply') q('audit').innerHTML = B.supply(tree, field, t, ui);
    }
    function sync(fast = false) {
      const i = ui.selected;
      const enabled = ui.connected && !people();
      const scale = ui.reference || people() ? 1 : ui.scale;
      const inlet = ui.reference || people() ? 115 : ui.inlet;
      const choice = enabled ? system.solve(original, i, scale) : null;
      const base = choice?.base || original.baseField;
      ui.blocked = !!choice?.blocked;
      if (ui.blocked) {
        ui.tab = 'body';
        ui.probe = null;
      }
      if (tree.baseField !== base) {
        tree.baseField = base;
        reference = clock = plotFor = null;
      }
      const prev = field;
      if (choice) field = choice.field;
      else if (!field || field.selected !== i || field.inlet !== inlet || field.scale !== scale) {
        field = K.solve(tree, { selected: i, scale, inlet });
      }
      if (field !== prev) {
        flags = S.KidneyCamera.territory(tree, i);
        clock = null;
      }
      ui.mode = when() ? 'artery' : ui.tab === 'supply' ? 'supply' : people() ? 'artery' : ui.metric;
      ui.plasma = ui.limit === 'blood' ? 1 : 1 - ui.hct / 100;
      if (when()) {
        reference ??= S.KidneyTime.clock(tree, packet, tree.baseField);
        clock ??=
          field.inlet === base.inlet && scale === 1 ? reference : S.KidneyTime.clock(tree, packet, field);
      } else clock = null;
      clearTimeout(late);
      renderBoard();
      if (when()) {
        if (fast) {
          q('curve').style.opacity = '.42';
          late = setTimeout(() => {
            q('curve').style.opacity = '';
            chart();
          }, 140);
        } else {
          q('curve').style.opacity = '';
          chart();
        }
      }
      scene.update(field, flags, clock, ui.time, true);
    }
    function select(i, context = false, edit = false) {
      if (i === undefined || i < 0 || i >= tree.n) {
        q('id').value = tree.id[ui.selected];
        announce(
          'message',
          t(
            '이 번호는 직접 조절할 수 없습니다. 1, 2, 3, 4, 5 또는 2853을 선택해 보세요.',
            'This ID is outside the editable set. Try 1, 2, 3, 4, 5 or 2853.',
          ),
        );
        return;
      }
      stop();
      if (people()) openTab('flow');
      if (i !== ui.selected && ui.scale !== 1 && !edit && !ui.blocked) {
        ui.probe = i;
        ui.proxy = context;
        q('id').value = tree.id[ui.selected];
        compare();
        scene.request();
        panel.scrollTop = 0;
        return;
      }
      ui.probe = null;
      if (edit || i !== ui.selected) {
        ui.reference = false;
        ui.scale = 1;
      }
      ui.selected = i;
      announce(
        'message',
        context
          ? t(
              '보조 경로나 말단과 연결된 상위 혈관을 표시합니다.',
              'Showing the editable vessel that supplies this path or outlet.',
            )
          : '',
      );
      sync();
    }
    async function openTab(next) {
      const ticket = ++requested;
      stop();
      announce('warning');
      if (next === 'time' && !packet) {
        announce('warning', t('동맥 이동 분포를 불러오는 중입니다.', 'Loading travel-time distributions.'));
        try {
          const data = await S.KidneyLate.prepare(tree);
          if (ticket !== requested || signal.aborted) return;
          packet = data;
        } catch {
          if (ticket !== requested || signal.aborted) return;
          announce(
            'warning',
            t(
              '이동 분포를 불러오지 못했습니다. 도착 시간을 다시 누르면 재시도합니다.',
              'Could not load transport data. Select Transit again to retry.',
            ),
          );
          return;
        }
        announce('warning');
      }
      if (next === 'body' && !ui.connected) {
        ui.connected = true;
        ui.reference = false;
      }
      ui.tab = next;
      ui.probe = null;
      if (people()) study();
      sync();
      panel.scrollTop = 0;
    }
    function apply(key, value, fast = false) {
      stop();
      const el = q(key);
      if (!Number.isFinite(value) || value < Number(el.min) || value > Number(el.max)) {
        sliders();
        return announce('message', t('입력 범위는 ', 'Allowed range ') + el.min + '–' + el.max + '.');
      }
      announce('message');
      if (key === 'size') ui.scale = value / 100;
      else ui[key] = value;
      if (unchanged()) ui.reference = false;
      sync(fast);
    }
    function bind() {
      for (const k of ['size', 'inlet', 'hct']) {
        const box = q(k + '-num');
        on(q(k), 'input', () => apply(k, q(k).valueAsNumber, true));
        on(box, 'change', () => apply(k, box.valueAsNumber));
        on(box, 'keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            box.blur();
          }
        });
      }
      const find = () =>
        select(tree.index.get(/^\d+$/.test(q('id').value.trim()) ? Number(q('id').value) : -1));
      click('find', find);
      on(q('id'), 'keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          find();
        }
      });
      on(panel, 'click', (e) => {
        const a = e.target.closest('button')?.dataset;
        if (!a) return;
        if (a.kbNode !== undefined) select(+a.kbNode);
        if (a.kbProbe === 'close') {
          ui.probe = null;
          compare();
          scene.request();
        }
        if (a.kbProbe === 'edit' && ui.probe != null) select(ui.probe, ui.proxy, true);
        if (a.kbMethod || a.kbVisit) {
          if (a.kbMethod) ui.buffered = a.kbMethod === 'buffered';
          if (a.kbVisit) ui.repeat = a.kbVisit === 'repeat';
          study();
          q('human')
            .querySelector('[data-kb-' + (a.kbVisit ? 'visit' : 'method') + '][aria-pressed=true]')
            ?.focus({ preventScroll: true });
        }
      });
      on(panel, 'change', (e) => {
        if (e.target.id !== 'kb-food') return;
        ui.food = Number(e.target.value);
        study();
        q('food')?.focus({ preventScroll: true });
      });
      group('tab', openTab);
      group('mode', (v) => {
        ui.metric = v;
        sync();
      });
      group('limit', (v) => {
        ui.limit = v;
        sync();
      });
      group('study', (v) => {
        ui.study = v;
        study();
        panel.scrollTop = 0;
      });
      group('window', (v) => {
        stop();
        ui.window = Number(v);
        seek(Math.min(ui.window, ui.time));
        press('window', ui.window);
        chart();
      });
      click('base', () => {
        stop();
        ui.reference = !ui.reference;
        sync();
      });
      click('restore', () => {
        stop();
        ui.reference = false;
        ui.scale = 1;
        if (!ui.connected) ui.inlet = 115;
        ui.hct = 45;
        ui.probe = null;
        announce('message');
        sync();
      });
      click('half', () => {
        if (ui.tab === 'flow' || ui.tab === 'body') ui.metric = 'change';
        apply('size', 50);
      });
      for (const id of ['reset', 'in', 'out', 'turn', 'focus'])
        click(id, () => {
          if (id === 'focus' && ui.cut) {
            ui.cut = 0;
            present();
          }
          scene.run(id);
        });
      click('coat', () => {
        ui.shell = ui.shell ? 0 : 0.95;
        present();
        scene.request();
      });
      for (const id of ['pin', 'trace', 'pan', 'isolate'])
        click(id, () => {
          ui[id] = !ui[id];
          present();
          scene.request();
        });
      on(q('cut'), 'input', () => {
        ui.cut = q('cut').valueAsNumber;
        q('plane').textContent = ui.cut + '%';
        scene.request();
      });
      on(q('layer'), 'change', () => {
        ui.layer = q('layer').value;
        present();
        scene.request();
      });
      click('start', () => {
        stop();
        seek(0);
      });
      click('play', play);
      on(document, 'visibilitychange', () => {
        if (document.hidden) stop();
      });
      on(q('speed'), 'change', () => {
        ui.speed = Number(q('speed').value);
      });
      on(q('time'), 'input', () => {
        stop();
        seek((ui.window * q('time').valueAsNumber) / 1000);
      });
      on(q('curve'), 'click', (e) => {
        const svg = q('curve').querySelector('svg');
        if (!plot || !svg || !svg.contains(e.target)) return;
        const p = svg.createSVGPoint();
        p.x = e.clientX;
        p.y = e.clientY;
        const matrix = svg.getScreenCTM();
        if (!matrix) return;
        const u = clamp(p.matrixTransform(matrix.inverse()).x / 300, 0, 1);
        stop();
        seek(plot.from(u));
      });
      click('aggregate', () => {
        if (!ui.blocked || !ui.connected) return;
        // No supplies, transport times or local pressures for unsupported pairs.
        const doc = {
          format: 'hwm.renal-boundary.v1',
          model: S.KidneyData.revision,
          source: S.KidneyData.source,
          credit: S.KidneyData.credit,
          selected_source_id: tree.id[ui.selected],
          diameter_ratio: field.scale,
          systemic: system.record(),
        };
        save(
          new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }),
          'hwm-renal-boundary.json',
        );
      });
      click('data', () =>
        save(new Blob([F.csv(tree, field, clock)], { type: 'text/csv;charset=utf-8' }), 'hwm-kidney.csv'),
      );
      click('snapshot', () =>
        save(
          new Blob([F.parameters(tree, field, ui, clock, system.record())], { type: 'application/json' }),
          'hwm-kidney.json',
        ),
      );
    }
    async function mount() {
      q('retry').hidden = true;
      q('loading').dataset.busy = 'yes';
      q('progress').textContent = t(
        '한쪽 신장의 혈관망을 준비하고 있습니다',
        'Preparing the arterial network',
      );
      try {
        original = await K.prepare();
        // The cached tree is shared by every dialog. A matched reference is local.
        tree = { ...original };
        if (signal.aborted) return;
        const first = tree.index.get(config.vessel ?? 3);
        ui.selected = first ?? 2;
        if (first == null) {
          ui.scale = 1;
          ui.inlet = 115;
          announce(
            'message',
            t(
              '이 번호에는 조절 지점이 없습니다. 입력한 지름과 압력을 적용하지 않고 3번을 표시합니다.',
              'That ID is outside the editable set. Showing vessel 3 without applying the supplied diameter or pressure.',
            ),
          );
        }
        scene = S.KidneyScene.create(q, tree, ui, software, select, label);
        q('method').innerHTML = B.method(t);
        q('clockboard').innerHTML =
          `<div class="kb-heading"><strong>${t('말단에 도착한 표식', 'Mark delivered')}</strong>
         <span>${t('기준', 'Reference')} <b id="kb-arrived-base"></b></span><b id="kb-arrived"></b></div>`;
        q('loading').hidden = true;
        q('lab').hidden = false;
        system = S.KidneySystem.create(
          t,
          st,
          config,
          ui,
          q,
          click,
          on,
          press,
          group,
          (fast) => {
            stop();
            sync(fast);
          },
          () => {
            stop();
            ui.connected = false;
            ui.reference = false;
            if (ui.tab === 'body') ui.tab = 'flow';
            sync();
            panel.scrollTop = 0;
          },
        );
        bind();
        sync();
        if (config.focus) scene.run('focus');
        if (config.tab && config.tab !== ui.tab && !ui.blocked) await openTab(config.tab);
      } catch (error) {
        if (signal.aborted) return;
        if (scene) throw error;
        q('loading').dataset.busy = 'no';
        q('retry').hidden = false;
        q('progress').textContent = t(
          '혈관망을 열지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
          'Unable to open this network. Check the connection and retry.',
        );
      }
    }
    click('retry', mount);
    mount();
    return {
      dispose() {
        requested++;
        control.abort();
        cancelAnimationFrame(frame);
        clearTimeout(late);
        scene?.dispose();
      },
    };
  }
  S.KidneyLab = Object.freeze({ request: S.KidneyInput.request, markup: V.markup, create });
})(globalThis.HWMStudio);
