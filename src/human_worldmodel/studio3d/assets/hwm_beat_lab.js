/* Replaying three breaths samples an immutable minute. The left and
 * right views share all settings except their integrated heart clocks. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const C = S.BeatClock,
    M = S.BeatMarkup,
    P = S.BeatPlot,
    F = S.BeatFiles;
  const tabs = ['compare', 'train', 'study'];
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function create(root, l, opts) {
    const { t, ko } = l;
    const el = (k) => root.querySelector('#btl-' + k);
    const set = (k, v) => (el(k).textContent = v);
    const button = (k) => root.querySelector('[data-btl="' + k + '"]');
    const pressed = (k, v) => button(k).setAttribute('aria-pressed', String(v));
    const output = (k, v) => {
      set(k + '-out', v);
      el(k).setAttribute('aria-valuetext', v);
    };
    const names = M.labels(t);
    const control = new AbortController();
    const on = (e, name, cb) => e.addEventListener(name, cb, { signal: control.signal });
    const host = el('stage'),
      plot = el('plot'),
      plotFrame = P.create(plot, t);
    const { run, clock } = opts;
    let at = opts.minute,
      gain = opts.gain ?? C.amplitudes[1],
      peak = 0.205;
    let q, events, frame, chosen, media, training;
    let p = opts.breath,
      locked = null,
      playing = false,
      prevTime = 0,
      tab = '',
      labels = window.innerWidth >= 735;
    let disposed = false,
      pending = 0,
      draft = false,
      timer = 0;
    const scene = S.BeatScene.create(host, {
      software: opts.software,
      change(moving) {
        request(moving);
      },
      selected(part) {
        button('clear').hidden = !part;
        set('selected', part ? (ko ? part.ko : part.name) || part.key : '');
      },
    });
    el('speed').value = '0.25';
    el('minute').max = run.n;
    function announce(message) {
      clearTimeout(timer);
      set('status', message);
      timer = setTimeout(() => set('status', ''), 4700);
    }
    function refresh() {
      q = C.fromDay(run, at, {
        gain,
        peak,
        origin: opts.beat - (opts.breath * run.data.hr[at]) / run.data.breaths[at],
      });
      events = C.events(q);
      locked = null;
      el('minute').value = at;
      output('minute', clock(at));
      set('hr', q.hr.toFixed(1) + ' bpm');
      set('stroke', q.stroke.toFixed(1) + ' mL');
      set('rate', q.rate.toFixed(1));
      set('depth', Math.round(q.depth) + ' mL');
      el('gain').value = (100 * gain).toFixed(2);
      output('gain', '±' + (100 * gain).toFixed(2) + '%');
      el('peak').value = (100 * peak).toFixed(1);
      output('peak', (100 * peak).toFixed(1) + '%');
      el('peak').disabled = !gain;
      const inspiration = q.breath.inspiratory;
      const when =
        peak === 1 || peak === 0
          ? t('들숨 시작', 'start of inhalation')
          : peak < inspiration
            ? t('들숨', 'inhalation')
            : t('날숨', 'exhalation');
      set(
        'timing',
        gain
          ? t('가정한 시점 · ', 'Assumed timing · ') + (peak * q.breath.seconds).toFixed(2) + ' s · ' + when
          : t('변동 폭이 0이면 두 시계가 같습니다.', 'No modulation. Both clocks are identical.'),
      );
      pressed('flat', gain === 0);
      C.amplitudes.forEach((v, i) => pressed('gain' + i, gain === v));
      button('contrast').disabled = !gain;
      root.dataset.minute = String(at);
      root.dataset.bpm = String(q.hr);
      root.dataset.depth = String(q.depth);
      root.dataset.gain = String(q.gain);
      root.dataset.peak = String(q.peak);
      root.dataset.origin = String(q.origin);
      root.dataset.events = String(events.length);
      root.dataset.rate = String(q.rate);
      root.dataset.seconds = String(q.seconds);
    }
    function layer(next) {
      el('layer').value = next;
      scene.layer(next);
      root.dataset.layer = next;
      for (const key of S.BeatScene.modes) pressed('layer-' + key, key === next);
      const cut = S.BeatScene.cut(next);
      button('labels').hidden = el('slice').hidden = !cut;
      pressed('labels', labels);
      el('cut').value = scene.depth();
      output('cut', scene.depth().toFixed(1) + ' mm');
      const capped = q.depth > S.Lung.LIMIT && ['chest', 'whole'].includes(next);
      set(
        'limits',
        (next === 'wall'
          ? t(
              '좌심실 벽의 내부 부피를 모의값에 맞춥니다.',
              'The LV cavity is fitted to the displayed volume.',
            )
          : t(
              '심장 그림은 해부 모형 크기, 수치는 하루의 모의 부피입니다.',
              'Atlas anatomy keeps its own scale. Volumes use the simulated day.',
            )) + (capped ? t(' 폐 모양은 3 L까지 변합니다.', ' The lung shape is capped at 3 L.') : ''),
      );
    }
    function annotations() {
      const list = el('annotations');
      list.replaceChildren();
      if (!labels || !media?.labels.length) return;
      const w = host.clientWidth / 2,
        h = host.clientHeight;
      const abbr = ['LV', 'RV', 'LA', 'RA'],
        koNames = ['좌심실', '우심실', '좌심방', '우심방'];
      // Keep anchors inside the visible section when orbiting. Thin labels
      // on narrow screens where two chambers might otherwise overlap.
      const placed = [];
      for (const { x, y, i, slot } of media.labels) {
        const gap = ko && w > 240 ? 46 : 29;
        if (y < 15 || y > h - 15 || x < gap / 2 || x > w - gap / 2) continue;
        const u = x + slot * w;
        if (placed.some((m) => Math.abs(m.x - u) < gap && Math.abs(m.y - y) < 21)) continue;
        const tag = document.createElement('span');
        tag.textContent = ko && w > 240 ? koNames[i] : abbr[i];
        tag.style.left = u + 'px';
        tag.style.top = y + 'px';
        tag.dataset.side = String(i % 2);
        list.appendChild(tag);
        placed.push({ x: u, y });
      }
    }
    function nearest() {
      chosen = locked ?? C.nearest(events, p);
      const e = chosen;
      button('prev').disabled = !events.length || events[0].coupled >= p - 1e-9;
      button('next').disabled = !events.length || events[events.length - 1].coupled <= p + 1e-9;
      for (const key of ['atA', 'atB']) button(key).disabled = !e;
      if (!e) {
        for (const k of ['number', 'onset-a', 'onset-b', 'interval', 'tail']) set(k, '—');
        set('shift', t('범위 안에 박동 없음', 'No beat in range'));
        return;
      }
      const sec = q.breath.seconds;
      set('number', '#' + (events.indexOf(e) + 1) + ' / ' + events.length);
      const earlier = e.offset < 0;
      set(
        'shift',
        Math.abs(e.offset) < 0.05
          ? t('동시에 시작', 'Same onset')
          : t('B가 ', 'B is ') +
              Math.abs(e.offset).toFixed(1) +
              ' ms ' +
              (earlier ? t('먼저', 'earlier') : t('나중', 'later')),
      );
      set('onset-a', (e.fixed * sec).toFixed(4) + ' s');
      set('onset-b', (e.coupled * sec).toFixed(4) + ' s');
      set('interval', e.fixedMs.toFixed(1) + '  →  ' + e.coupledMs.toFixed(1) + ' ms');
      set(
        'tail',
        e.until > q.horizon || e.fixed + 1 / q.ratio > q.horizon + 1e-10
          ? t('다음 박동은 표시 범위를 벗어납니다.', 'The next onset extends beyond the plot.')
          : t(
              'A와 B 각각에서 이 박동과 다음 박동 사이의 시간',
              'Duration from this beat to the next in A and B',
            ),
      );
      root.dataset.onset = String(e.coupled);
      root.dataset.fixed = String(e.fixed);
      root.dataset.shift = String(e.offset);
      root.dataset.interval = String(e.coupledMs);
    }
    function read() {
      frame = C.sample(q, p);
      nearest();
      const v = frame;
      set('fixed-rate', q.hr.toFixed(1));
      set('vary-rate', v.rate.toFixed(1));
      set('fixed-ml', v.baseMl.toFixed(1));
      set('vary-ml', v.ml.toFixed(1));
      set('gap', F.frameText(v.ml - v.baseMl) + ' mL');
      set('time', v.time.toFixed(3) + ' s');
      el('cursor').value = p;
      el('cursor').setAttribute('aria-valuetext', v.time.toFixed(3) + ' s / ' + q.seconds.toFixed(3) + ' s');
      set(
        'air',
        (v.air.rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale')) +
          ' · +' +
          Math.round(v.air.volume) +
          ' mL',
      );
      root.dataset.cursor = String(p);
      root.dataset.phase = String(v.phase);
      root.dataset.beat = String(v.beat);
      root.dataset.baseBeat = String(v.baseBeat);
      root.dataset.ml = String(v.ml);
      root.dataset.baseMl = String(v.baseMl);
      root.dataset.volume = String(v.air.volume);
      root.dataset.instant = String(v.rate);
      plotFrame(q, events, frame, chosen, el('chart').value);
    }
    function draw(moving, large = false) {
      media = scene.draw(q, frame, moving, large);
      if (!media?.canvas) return;
      root.dataset.backend = media.backend;
      root.dataset.shaderErrors = String(media.errors?.length || 0);
      root.dataset.zoom = String(scene.view().zoom);
      root.dataset.traces = String(media.labels.length);
      if (media.ml) root.dataset.cavity = media.ml.join(',');
      else delete root.dataset.cavity;
      const size = [200, 100, 50, 20, 10, 5, 2, 1].find(
        (x) => x * media.mm < Math.min(76, host.clientWidth / 7),
      );
      el('scale').hidden = !size;
      if (size) {
        set('scale', size + ' mm');
        el('scale').style.width = size * media.mm + 'px';
      }
      annotations();
      el('building').hidden = true;
    }
    function runFrame(now) {
      pending = 0;
      if (disposed || tab !== 'compare') return;
      if (playing) {
        const dt = prevTime ? Math.min(0.25, (now - prevTime) / 1000) : 0;
        prevTime = now;
        p = Math.min(q.horizon, p + (dt * Number(el('speed').value)) / q.breath.seconds);
        if (p === q.horizon) play(false);
      }
      read();
      draw(draft || playing);
      root.dataset.pending = 'false';
      if (playing) request(true);
    }
    function request(moving = false) {
      if (disposed || tab !== 'compare') return;
      draft = moving;
      root.dataset.pending = 'true';
      if (!pending) pending = requestAnimationFrame(runFrame);
    }
    function play(next) {
      playing = next;
      prevTime = 0;
      if (next) {
        locked = null;
        if (p === q.horizon) p = 0;
      }
      const k = button('play'),
        title = next ? t('일시 정지', 'Pause') : t('재생', 'Play');
      k.title = title;
      k.setAttribute('aria-label', title);
      k.innerHTML = icon(next ? 'pause' : 'play', 16);
      root.dataset.playing = String(next);
      if (!next) draft = false;
    }
    function jump(value, selected = null, moving = false) {
      play(false);
      p = clamp(value, 0, q.horizon);
      locked = selected;
      request(moving);
    }
    function panel(next) {
      if (!tabs.includes(next)) throw RangeError('Beat tab');
      play(false);
      if (next !== 'train') training?.pause();
      root.dataset.tab = tab = next;
      root.dataset.pending = 'false';
      for (const k of tabs) {
        pressed(k, k === next);
        el(k).hidden = k !== next;
      }
      if (tab === 'compare') request();
      else if (tab === 'train') {
        training ??= S.BeatFitLab.create(el('train'), l, {
          save: opts.save,
          current: () => q,
          software: opts.software,
          initial: scene.mode(),
        });
        training.resize();
      }
    }
    function adjust(k) {
      play(false);
      if (k === 'gain') gain = el('gain').valueAsNumber / 100;
      else if (k === 'peak') peak = el('peak').valueAsNumber / 100;
      else if (k === 'flat') gain = 0;
      else if (/^gain[012]$/.test(k)) gain = C.amplitudes[Number(k.slice(-1))];
      else if (k === 'minute') at = el('minute').valueAsNumber;
      else if (k === 'defaults') {
        gain = C.amplitudes[1];
        peak = 0.205;
      }
      refresh();
    }
    function input(e) {
      if (tab !== 'compare' || !e.target.id.startsWith('btl-')) return;
      const k = e.target.id.slice(4),
        motion = e.type === 'input';
      if (k === 'cursor') return jump(e.target.valueAsNumber, null, motion);
      if (k === 'cut') {
        play(false);
        scene.section(el('cut').valueAsNumber);
        output('cut', scene.depth().toFixed(1) + ' mm');
      } else if (['gain', 'peak', 'minute'].includes(k)) {
        adjust(k);
        if (k === 'minute') layer(scene.mode());
      } else if (k === 'layer') layer(el('layer').value);
      else if (k === 'speed') return;
      else if (k !== 'chart') return;
      request(motion);
    }
    async function download() {
      const item = button('png');
      try {
        play(false);
        read();
        draw(false, true);
        item.disabled = true;
        const blob = await F.report({
          q,
          m: at,
          frame,
          events,
          event: chosen,
          layer: scene.mode(),
          label: names[scene.mode()],
          clock,
          media,
          t,
          kind: el('chart').value,
        });
        if (!disposed) opts.save(...blob);
      } catch {
        if (!disposed) announce(t('그림을 저장하지 못했습니다.', 'Image export failed.'));
      } finally {
        item.disabled = false;
      }
    }
    function command(k) {
      if (tabs.includes(k)) return panel(k);
      if (k === 'open-training') return panel('train');
      if (/^from-study-[012]$/.test(k)) {
        adjust('gain' + k.slice(-1));
        panel('compare');
        jump(C.contrast(q, p));
        button('compare').focus({ preventScroll: true });
        return;
      }
      if (tab !== 'compare') return;
      if (k.startsWith('layer-')) layer(k.slice(6));
      else if (k === 'play') play(!playing);
      else if (k === 'prev' || k === 'next') {
        const target =
          k === 'prev'
            ? [...events].reverse().find((x) => x.coupled < p - 1e-9)
            : events.find((x) => x.coupled > p + 1e-9);
        if (target) return jump(target.coupled, target);
      } else if ((k === 'atA' || k === 'atB') && chosen)
        return jump(k === 'atA' ? chosen.fixed : chosen.coupled, chosen);
      else if (k === 'labels') {
        labels = !labels;
        pressed(k, labels);
        annotations();
        return;
      } else if (k === 'contrast') return jump(C.contrast(q, p));
      else if (['reset', 'in', 'out', 'clear'].includes(k)) return scene.action(k);
      else if (k === 'apply') {
        const v = C.sample(q, p);
        return opts.apply(at, v.phase, v.beat);
      } else if (k === 'png') return download();
      else if (k === 'events' || k === 'frames') return opts.save(...F.file(q, at, k === 'frames'));
      else adjust(k);
      request();
    }
    on(root, 'click', (e) => {
      const item = e.target.closest('[data-btl]');
      if (item && !item.disabled) command(item.dataset.btl);
    });
    on(root, 'input', input);
    on(root, 'change', input);
    let id = null;
    function point(e, moving) {
      if (e.pointerId !== id) return;
      const bounds = plot.getBoundingClientRect();
      jump(P.seek(bounds.width, e.clientX - bounds.left), null, moving);
    }
    on(plot, 'pointerdown', (e) => {
      if (e.button !== 0 || id !== null) return;
      id = e.pointerId;
      plot.setPointerCapture(id);
      point(e, true);
    });
    on(plot, 'pointermove', (e) => point(e, true));
    on(plot, 'pointerup', (e) => {
      point(e, false);
      if (e.pointerId === id) id = null;
    });
    on(plot, 'lostpointercapture', (e) => {
      if (e.pointerId === id) {
        id = null;
        request();
      }
    });
    on(root, 'keydown', (e) => {
      if (tab !== 'compare' || !['btl-stage', 'btl-cursor'].includes(e.target.id)) return;
      if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        command('play');
      }
      if (
        e.target.id === 'btl-cursor' &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
        const delta = (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.005);
        jump(p + delta / q.breath.seconds);
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) {
        play(false);
        request();
      }
    });
    const resize = new ResizeObserver(() => {
      if (!disposed && tab === 'compare') request();
    });
    resize.observe(host);
    resize.observe(plot);
    refresh();
    layer('four');
    p = C.contrast(q, p);
    panel(opts.tab ?? 'compare');
    return {
      minute: () => at,
      dispose() {
        disposed = true;
        cancelAnimationFrame(pending);
        clearTimeout(timer);
        resize.disconnect();
        control.abort();
        scene.dispose();
        training?.dispose();
      },
    };
  }
  S.BeatLab = Object.freeze({ markup: M.markup, create });
})(globalThis.HWMStudio);
