/* One stride clock drives the spatial and numerical views. Files never
 * enter the subject profile, prompt history, local storage or URLs. */
(function (S) {
  'use strict';
  const P = S.JointPower,
    F = S.JointPowerFile,
    R = S.JointPowerRig,
    V = S.JointPowerView;
  const rates = { slow: 0.1, quarter: 0.25, half: 0.5, full: 1 };
  function create(root, { t }, st, options, save, software) {
    const shell = root.querySelector('#ys-shell'),
      c = V.words(t),
      scroll = shell.querySelector('.ys-board');
    const q = (id) => shell.querySelector('#ys-' + id);
    const owner = new AbortController(),
      { signal } = owner;
    const listen = (el, name, f) => el.addEventListener(name, f, { signal });
    const click = (id, f) => listen(q(id), 'click', f);
    const bar = (name, f) =>
      shell
        .querySelectorAll('[data-jp-' + name + ']')
        .forEach((el) => listen(el, 'click', () => f(el.getAttribute('data-jp-' + name))));
    const on = (name, f, event = 'change') => listen(q(name), event, () => f(q(name).value));
    const ui = {
      speed: options.example ? 1 : (options.speed ?? 1),
      degrees: options.example ? (options.degrees < 0 ? -10 : 10) : (options.degrees ?? -10),
      joint: options.joint ?? (options.degrees > 0 && !options.example ? 2 : 1),
      absolute: options.mass != null,
      mass: options.mass ?? Math.max(25, Math.min(250, Math.round((st.person?.mass || 70) * 2) / 2)),
      phase: 0,
      cycles: 0,
      playing: false,
      pace: 'quarter',
      layer: options.layer ?? 'kit',
      split: 0.5,
      mode: 'body',
      trail: true,
      tab: options.tab ?? 'power',
      curve: 'power',
      band: true,
      observed: !!options.reveal,
      trial: options.example ? P.example() : null,
      protocol: options.example ? 'ramp' : 'belt-1',
      method: 'learned',
      test: options.design ?? 'local',
      testDown: (options.degrees ?? (options.example ? 10 : -10)) < 0,
      testSpeed: S.JointPowerData.speeds.indexOf(options.design === 'treadmill' ? (options.speed ?? 1) : 1),
      testJoint: options.joint ?? 1,
      error: '',
      pending: false,
    };
    const board = S.JointPowerBoard.create(shell, t, c);
    let viewer,
      raf = 0,
      timer = 0,
      fast = false,
      playId = 0,
      last = 0,
      redrawId = 0,
      loadId = 0,
      drag = null;
    function paint(quick = false) {
      if (signal.aborted) return;
      fast = quick || ui.playing;
      clearTimeout(timer);
      if (quick && !ui.playing) timer = setTimeout(() => paint(), 147);
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!signal.aborted) viewer.draw(ui, fast);
        });
    }
    function sync(full = false, quick = false, skip = false) {
      if (signal.aborted) return;
      ui.m = ui.absolute ? ui.mass : 1;
      ui.values = P.reading(ui.run, ui.phase, ui.m);
      shell.dataset.tab = ui.tab;
      shell.dataset.method = ui.run.method;
      shell.dataset.source = ui.trial ? (ui.trial.example ? 'example' : ui.trial.kind) : 'population';
      shell.dataset.joint = R.centers[ui.joint];
      shell.dataset.playing = String(ui.playing);
      if (full) board.staticView(ui);
      board.tick(ui);
      if (!skip) paint(quick);
    }
    function stop() {
      ui.playing = false;
      shell.dataset.playing = 'false';
      cancelAnimationFrame(playId);
      playId = 0;
      board.player(false);
    }
    function tick(ms) {
      if (!ui.playing || signal.aborted) return;
      const dt = Math.max(0, Math.min(350, ms - last)) * 0.001;
      last = ms;
      const relative = ui.phase + (100 * dt * rates[ui.pace]) / ui.run.seconds;
      ui.cycles += Math.floor(relative / 100);
      ui.phase = relative % 100;
      sync(false, true);
      playId = requestAnimationFrame(tick);
    }
    function seek(p, quick = false) {
      if (ui.playing) stop();
      ui.phase = Math.max(0, Math.min(100, p));
      sync(false, quick);
    }
    function rebuild(peak = false, quick = false) {
      ui.run = P.solve(ui.speed, ui.degrees, ui.trial, ui.method);
      if (peak) {
        const w = ui.run.work[ui.joint];
        ui.phase = (w.high.magnitude > w.low.magnitude ? w.high : w.low).phase;
      }
      sync(true, quick);
    }
    function focus(kind) {
      ui.mode = kind;
      viewer.reset(kind);
      sync(true);
    }
    function select(j, zoom = false) {
      ui.joint = j;
      if (zoom || R.centers.includes(ui.mode)) focus(R.centers[j]);
      else sync(true);
    }
    function tab(name, move = true) {
      ui.tab = name;
      if (move) scroll.scrollTop = 0;
      sync(true);
    }
    function release(trial) {
      stop();
      loadId++;
      ui.error = '';
      ui.pending = false;
      ui.trial = trial;
      ui.method = 'learned';
      ui.curve = 'power';
      ui.observed = false;
      if (trial) {
        const over = trial.kind === 'ramp';
        ui.protocol = over ? 'ramp' : 'belt-' + trial.speed;
        ui.speed = trial.speed;
        ui.degrees = (trial.example || ui.degrees >= 0 ? 1 : -1) * (over ? 10 : 5);
        if (trial.example) ui.joint = 1;
        ui.tab = 'power';
        scroll.scrollTop = 0;
        if (R.centers.includes(ui.mode)) {
          ui.mode = R.centers[ui.joint];
          viewer.reset(ui.mode);
        }
      }
      q('upload').value = '';
      rebuild(true);
    }
    async function receive() {
      const el = q('upload'),
        file = el.files?.[0];
      el.value = '';
      if (!file) return;
      const id = ++loadId,
        over = ui.protocol === 'ramp';
      const speed = over ? 1 : Number(ui.protocol.slice(5));
      ui.error = '';
      ui.pending = true;
      sync(true, false, true);
      try {
        if (file.size > F.limit) throw new RangeError('size');
        const buffer = await file.text();
        if (id !== loadId || signal.aborted) return;
        const trial = F.parse(buffer, speed);
        if ((trial.kind === 'ramp') !== over) throw new RangeError('rows');
        release(trial);
      } catch (e) {
        if (id !== loadId || signal.aborted) return;
        ui.error = e instanceof RangeError ? e.message : 'file';
        ui.pending = false;
        sync(true, false, true);
      }
    }
    const csv = (file, body) =>
      save(new Blob([body], { type: 'text/csv;charset=utf-8' }), 'hwm-joint-' + file + '.csv');
    click('example', () => release(P.example()));
    click('example-save', () => csv('level-overground-mean', F.example()));
    click('erase', () => release(null));
    click('return', () => release(null));
    click('model', () => save(new Blob([F.model()], { type: 'application/json' }), 'hwm-joint-power.json'));
    click('result', () =>
      csv('power-' + ui.run.method + '-' + ui.speed + 'mps-' + ui.degrees + 'deg', F.result(ui.run)),
    );
    click('template', () => csv('level-' + ui.protocol, F.template(ui.protocol === 'ramp')));
    click('choose', () => q('upload').click());
    listen(q('upload'), 'change', receive);
    on('protocol', (key) => {
      loadId++;
      ui.pending = false;
      ui.error = '';
      ui.protocol = key;
      sync(true, false, true);
    });
    bar('tab', (key) => tab(key));
    bar('view', (key) => focus(key === 'joint' ? R.centers[ui.joint] : key));
    bar('joint', (key) => select(+key));
    bar('work', (key) => select(+key));
    bar('method', (key) => {
      ui.method = key;
      rebuild();
    });
    bar('curve', (key) => {
      ui.curve = key;
      sync(true, false, true);
    });
    bar('scale', (key) => {
      ui.absolute = key === 'absolute';
      sync(true);
    });
    bar('slope', (key) => {
      ui.degrees = +key;
      if (!ui.playing && ui.tab === 'power') ui.curve = 'power';
      rebuild();
    });
    bar('peak', (key) => {
      const v = ui.run.work[ui.joint][key === '0' ? 'high' : 'low'];
      ui.curve = 'power';
      stop();
      ui.phase = v.phase;
      sync(true);
    });
    click('band', () => {
      ui.band = !ui.band;
      sync(true, false, true);
    });
    click('observed', () => {
      ui.observed = !ui.observed;
      sync(true, false, true);
    });
    click('trail', () => {
      ui.trail = !ui.trail;
      sync(true);
    });
    on('study', (x) => {
      ui.test = x;
      sync(true, false, true);
    });
    on('test-speed', (x) => {
      ui.testSpeed = +x.slice(1);
      sync(true, false, true);
    });
    on('test-angle', (x) => {
      ui.testDown = x === 'down';
      sync(true, false, true);
    });
    on('test-joint', (x) => {
      ui.testJoint = +x;
      sync(true, false, true);
    });
    on('layer', (x) => {
      ui.layer = x;
      sync(true);
    });
    on(
      'split',
      (x) => {
        ui.split = +x / 100;
        sync(false, true);
      },
      'input',
    );
    on(
      'mass',
      (x) => {
        ui.mass = +x;
        sync(true, true);
      },
      'input',
    );
    on(
      'slope',
      (x) => {
        if (!ui.trial) {
          ui.degrees = +x;
          rebuild(false, true);
        }
      },
      'input',
    );
    on(
      'speed',
      (x) => {
        if (!ui.trial) {
          ui.speed = +x;
          rebuild(false, true);
        }
      },
      'input',
    );
    on('time', (x) => seek(+x, true), 'input');
    on('pace', (x) => {
      ui.pace = x;
    });
    click('play', () => {
      if (ui.playing) {
        stop();
        paint();
        return;
      }
      ui.playing = true;
      shell.dataset.playing = 'true';
      board.player(true);
      last = performance.now();
      playId = requestAnimationFrame(tick);
    });
    listen(document, 'visibilitychange', () => {
      if (document.hidden && ui.playing) {
        stop();
        paint();
      }
    });
    const observers = new ResizeObserver(() => {
      if (!redrawId)
        redrawId = requestAnimationFrame(() => {
          redrawId = 0;
          if (!signal.aborted && ui.run) sync(true);
        });
    });
    for (const el of shell.querySelectorAll('.jp-plot')) {
      observers.observe(el);
      const track = (e, quick = true) => {
        const a = board.phase(e.clientX);
        if (Number.isFinite(a)) seek(a, quick);
      };
      listen(el, 'pointerdown', (e) => {
        if (e.isPrimary && e.button === 0 && board.node() === el) {
          drag = e.pointerId;
          el.setPointerCapture(e.pointerId);
          track(e);
        }
      });
      listen(el, 'pointermove', (e) => {
        if (drag === e.pointerId && board.node() === el) track(e);
      });
      listen(el, 'lostpointercapture', () => {
        drag = null;
        paint();
      });
      listen(el, 'keydown', (e) => {
        const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!d && !['Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        seek(d ? ui.phase + d * (e.shiftKey ? 5 : 1) : e.key === 'End' ? 100 : 0, true);
      });
    }
    viewer = S.JointPowerScene.create(
      root,
      signal,
      software,
      paint,
      (key) => {
        const j = R.centers.indexOf(key);
        if (j < 0) return;
        if (key === ui.mode) focus('body');
        else select(j, true);
      },
      c.joints,
    );
    if (options.focus) {
      ui.mode = options.focus === 'joint' ? R.centers[ui.joint] : options.focus;
      viewer.reset(ui.mode);
    }
    rebuild(true);
    if (Number.isFinite(options.phase)) seek(options.phase);
    return {
      dispose() {
        loadId++;
        stop();
        owner.abort();
        observers.disconnect();
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        cancelAnimationFrame(redrawId);
        viewer = ui.trial = ui.run = ui.values = null;
        q('upload').value = '';
        shell.remove();
      },
    };
  }
  S.JointPowerLab = Object.freeze({ request: S.JointPowerInput.request, markup: V.markup, create });
})(globalThis.HWMStudio);
