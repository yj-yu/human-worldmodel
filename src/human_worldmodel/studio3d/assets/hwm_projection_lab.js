(function (S) {
  'use strict';
  const M = S.ProjectionModel,
    P = S.ProjectionPhysics,
    F = S.ProjectionFiles,
    UI = S.ProjectionMarkup;
  function create(root, { t, at }, st, { start = 'whole', save, onApply }) {
    const run = st.result.current,
      clock = (i) => at(run.start, i);
    const model = M.create(run, st),
      c = model.control,
      l = UI.labels(t);
    const el = (id) => root.querySelector('#pj-' + id);
    const btn = (k) => root.querySelector('[data-pj="' + k + '"]');
    const glass = el('glass'),
      cut = el('cut'),
      options = el('options');
    const abort = new AbortController(),
      { signal } = abort;
    const read = S.ProjectionRead.create({ root, el, btn, l, t, clock });
    const eventTimes = Array.from(model.source.samples.keys()).sort((a, b) => a - b);
    el('minute').max = run.n;
    if (start === 'pelvis' || start === 'abdomen') c.mode = 'organ';
    btn('sample').hidden = !eventTimes.length;
    let place = start,
      pair = start === 'whole',
      v = M.region(place),
      move = false;
    const mark = () => ({ minute: c.minute, before: c.before, beat: c.beat, breath: c.breath });
    // Compare against post-void on an event, otherwise the other endpoint
    // of inspiration, with the same heart phase, until the first manual pin.
    let ref,
      pinned = false,
      playing = false,
      failed = false;
    function suggest() {
      if (pinned) return;
      const has = model.source.samples.has(c.minute);
      ref = {
        ...mark(),
        before: has && !c.before,
        breath: has ? c.breath : c.breath > 0.12 && c.breath < 0.74 ? 0 : 0.41,
      };
    }
    suggest();
    if (start === 'pelvis' && c.before) {
      pair = true;
      c.match = true;
    }
    let animation = 0,
      request = 0,
      generation = 0,
      settle = 0,
      last = null,
      locator = null,
      tap = null;
    const handle = el('handle');
    const moveDivider = S.ProjectionInput.divider({
      element: handle,
      glass,
      signal,
      display(value) {
        c.seam = value;
        if (last) last.settings.seam = value;
      },
    });
    function fail(e) {
      if (signal.aborted) return;
      console.error(e);
      failed = true;
      stop();
      read.notify(true);
      el('progress').hidden = false;
      el('progress').textContent = t(
        '이 기기에서 투과 계산을 완료하지 못했습니다.',
        'Unable to complete this projection on this device.',
      );
      root.dataset.error = 'true';
    }
    const pipeline = S.ProjectionPipeline.create(ready, fail);
    function locate(job, p) {
      const [x, y, z] = job.frame.project(p);
      job.col = Math.floor(x);
      job.row = Math.floor(y);
      job.distance = z;
      // Report the centre of this exact detector pixel at the probe
      // depth, without moving the anatomical anchor when the view turns.
      job.point = S.BodyRay.onRay(job.frame, job.col + 0.5, job.row + 0.5, z);
    }
    function prepare(light) {
      const settings = { ...c };
      const current = model.read(),
        baseline = c.match || c.mode === 'delta' ? model.read(ref) : null;
      const panel = el('panel0'),
        w = panel.clientWidth,
        h = panel.clientHeight;
      if (!w || !h) return null;
      const count = pair || c.match ? 2 : 1;
      const budget = light ? 156000 : baseline ? 1050000 : 1560000;
      const d = Math.min(
        light ? 0.82 : Math.max(1.55, window.devicePixelRatio || 1),
        Math.sqrt(budget / (w * h * count)),
      );
      const frame = M.camera(v, Math.max(1, Math.round(w * d)), Math.max(1, Math.round(h * d)), v.probe);
      const style = {
        mu: current.mu,
        mode: c.mode,
        gain: c.gain,
        detail: !light,
        match: c.match,
        second: c.match ? c.mode : pair ? (c.mode === 'organ' ? 'film' : 'organ') : null,
      };
      const job = { id: generation, view: { ...v }, settings, current, baseline, frame, pair, style, light };
      if (tap)
        v.probe = S.BodyRay.onRay(
          frame,
          Math.floor(tap[0] * frame.width) + 0.5,
          Math.floor(tap[1] * frame.height) + 0.5,
          0,
        );
      locate(job, v.probe);
      if (job.col < 0 || job.row < 0 || job.col >= frame.width || job.row >= frame.height) {
        v.probe = S.BodyRay.onRay(
          frame,
          Math.floor(frame.width / 2) + 0.5,
          Math.floor(frame.height / 2) + 0.5,
          frame.project(v.center)[2],
        );
        locate(job, v.probe);
      }
      job.view.probe = v.probe;
      job.lock = !!tap;
      job.prepare = () => model.packet(frame, current, baseline, light && !playing ? null : job.row, style);
      return job;
    }
    function render(light) {
      if (signal.aborted || failed) return;
      let job;
      try {
        job = prepare(light);
        if (!job) return;
        pipeline.submit(job);
      } catch (e) {
        fail(e);
      }
    }
    function ready(job, result, queued) {
      if (signal.aborted || failed) return;
      try {
        if (job.id !== generation) {
          // Keep an in-flight drag visible without publishing a stale
          // number, history marker or probe under a new camera.
          if (job.light && job.pair === pair && (queued || request)) {
            job.result = { ...result, line: null };
            read.draw(job);
          }
          return;
        }
        job.result = result;
        job.settings.seam = c.seam;
        if (job.lock && result.line) {
          v.probe = M.focus(job.frame, job.col, job.row, P.intervals(result.line, job.col));
          tap = null;
          locate(job, v.probe);
          job.view.probe = v.probe;
        }
        const mapped = read.draw(job);
        if (result.line) {
          last = job;
          locator = mapped;
          root.dataset.worker = String(pipeline.threaded());
          root.dataset.place = place;
          read.notify(playing || job.light);
        }
        if (playing) animate();
      } catch (e) {
        fail(e);
      }
    }
    function update(light = false) {
      if (signal.aborted || failed) return;
      light = !!light || playing;
      generation++;
      cancelAnimationFrame(request);
      clearTimeout(settle);
      read.notify(true);
      el('panel1').hidden = !pair && !c.match;
      el('tags').hidden = !c.match;
      handle.hidden = !c.match || pair;
      root.dataset.match = String(c.match);
      glass.dataset.wipe = String(c.match && !pair);
      root.dataset.pair = String(pair);
      root.dataset.pinned = String(pinned);
      btn('auto').hidden = !pinned;
      read.controls(c, model.read(), model.read(ref), pair, place, move);
      request = requestAnimationFrame(() => {
        request = 0;
        render(light);
      });
      if (light && !playing) settle = window.setTimeout(() => update(), 190);
    }
    function probe(u, r) {
      tap = [M.clip(u, 0, 0.99999), M.clip(r, 0, 0.99999)];
      update();
    }
    function selectCut(x, y) {
      if (!locator || !last || last.id !== generation) return;
      const { col, depth } = locator.locate(x, y);
      const p = S.BodyRay.onRay(last.frame, col + 0.5, last.row + 0.5, depth);
      v.probe = p;
      last.view.probe = p;
      locate(last, p);
      locator = read.draw(last, true);
    }
    function setPlace(name) {
      v = M.region(name);
      tap = null;
      if (name !== place) pair = name === 'whole';
      place = name;
      move = false;
    }
    function playButton() {
      const text = playing ? l.playing : l.play;
      const b = btn('play');
      b.setAttribute('aria-label', text);
      b.title = text;
      b.innerHTML = S.WorldView.icon(playing ? 'pause' : 'play', 16);
      read.pressed('play', playing);
      root.dataset.playing = String(playing);
    }
    function stop() {
      if (!playing) return;
      clearTimeout(animation);
      playing = false;
      playButton();
      update();
    }
    function animate() {
      clearTimeout(animation);
      // Deliberate slow motion. Increment simulated seconds only after a
      // displayed frame, preserving the pulse/breath frequency ratio.
      animation = window.setTimeout(() => {
        if (signal.aborted || !playing) return;
        const step = Math.min(0.075, 60 / (run.data.hr[c.minute] * 12));
        c.beat = (c.beat + (step * run.data.hr[c.minute]) / 60) % 1;
        c.breath = (c.breath + (step * run.data.breaths[c.minute]) / 60) % 1;
        update(true);
      }, 44);
    }
    function file(k) {
      if (!last || last.id !== generation || playing || last.light) return;
      if (k === 'png') F.png(last, el, clock, save, { t, l, place });
      else if (k === 'csv')
        save(new Blob([F.csv(last, clock)], { type: 'text/csv;charset=utf-8' }), 'body-projection.csv');
      else save(new Blob([F.record(last, clock)], { type: 'application/json' }), 'body-projection.json');
    }
    function drawer(open) {
      options.hidden = !open;
      btn('options').setAttribute('aria-expanded', String(open));
      if (open) {
        options.scrollTop = 0;
        el('energy').focus({ preventScroll: true });
      } else btn('options').focus({ preventScroll: true });
    }
    function command(k) {
      if (['png', 'csv', 'json'].includes(k)) return file(k);
      if (k === 'done' || k === 'options') return drawer(k === 'options' && options.hidden);
      if (k === 'apply') return onApply(c.minute);
      if (k === 'play') {
        if (playing) return stop();
        playing = true;
        playButton();
        update(true);
        return;
      }
      stop();
      if (k.startsWith('mode-')) {
        c.mode = k.slice(5);
        if (c.mode === 'delta') c.match = false;
      } else if (k.startsWith('at-')) setPlace(k.slice(3));
      else if (k === 'reset') setPlace(place);
      else if (k === 'drag') move = !move;
      else if (k === 'pair') pair = !pair;
      else if (k === 'match') {
        c.match = !c.match;
        if (c.match && c.mode === 'delta') c.mode = 'organ';
        if (c.match) moveDivider(50);
      } else if (k === 'front' || k === 'side') {
        v.yaw = k === 'side' ? Math.PI / 2 : 0;
        v.pitch = 0;
      } else if (k === 'minus' || k === 'plus')
        v.zoom = M.clip(v.zoom * (k === 'plus' ? 1.28 : 1 / 1.28), 0.7, 18);
      else if (k === 'cycle') {
        if (!['whole', 'chest'].includes(place)) setPlace('chest');
        c.breath = 0.41;
        ref = { ...mark(), breath: 0 };
        pinned = true;
        c.match = false;
        c.mode = 'delta';
      } else if (k === 'auto') {
        pinned = false;
        suggest();
      } else if (k === 'pin') {
        pinned = true;
        ref = mark();
        if (!c.match) c.mode = 'delta';
      } else if (k === 'before' || k === 'after' || k === 'sample') {
        if (k === 'sample') {
          const index = eventTimes.indexOf(c.minute);
          if (eventTimes.length)
            c.minute =
              index >= 0 && place === 'pelvis'
                ? eventTimes[(index + 1) % eventTimes.length]
                : (eventTimes.find((i) => i >= c.minute) ?? eventTimes[0]);
          setPlace('pelvis');
          c.mode = 'organ';
          c.match = true;
          pair = true;
          pinned = false;
        }
        c.before = k !== 'after';
        suggest();
      } else if (k === 'defaults') Object.assign(c, { energy: 60, cortical: 0.45, gas: 0.7, gain: 1 });
      else return;
      update();
    }
    root.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest('[data-pj]');
        if (b) command(b.dataset.pj);
      },
      { signal },
    );
    root.addEventListener(
      'input',
      (e) => {
        if (!e.target.matches('input,select')) return;
        stop();
        const k = e.target.id.slice(3);
        const x = Number(e.target.value);
        if (k === 'minute') {
          c.minute = x;
          c.before = model.source.samples.has(x);
          suggest();
        } else if (k === 'beat' || k === 'breath') c[k] = x / 1000;
        else if (k === 'energy') c.energy = x;
        else if (['cortical', 'gas', 'gain'].includes(k)) c[k] = x / 100;
        else return;
        update(k === 'minute' || k === 'beat' || k === 'breath');
      },
      { signal },
    );
    root.addEventListener(
      'change',
      (e) => {
        if (e.target.matches('input[type=range]')) update();
      },
      { signal },
    );
    root.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !options.hidden) {
          e.preventDefault();
          e.stopPropagation();
          drawer(false);
        }
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) stop();
      },
      { signal },
    );
    S.ProjectionInput.bind({
      glass,
      cut,
      signal,
      view: () => v,
      point: () => v.probe,
      update,
      reset: () => command('reset'),
      stop,
      probe,
      selectCut,
      isPan: () => move,
    });
    let ro = new ResizeObserver(() => update());
    ro.observe(glass);
    ro.observe(cut);
    playButton();
    update();
    return {
      minute: () => c.minute,
      dispose() {
        abort.abort();
        ro.disconnect();
        pipeline.dispose();
        cancelAnimationFrame(request);
        clearTimeout(settle);
        clearTimeout(animation);
        last = null;
        locator = null;
      },
    };
  }
  S.ProjectionLab = Object.freeze({ create, markup: UI.markup });
})(globalThis.HWMStudio);
