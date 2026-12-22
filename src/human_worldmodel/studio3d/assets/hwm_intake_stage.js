/* The same whole-body trajectory drives the pose, pulse and transfer
 * ledger. None of the model's CGM predictions are used as measurements. */
(function (S) {
  'use strict';
  const T = S.ActionTrack,
    B = S.Body;
  function create(root, l, signal) {
    const { t, eventName } = l;
    const $ = (id) => root.querySelector('#ic-' + id),
      mesh = $('mesh');
    const set = (id, text) => {
      const n = $(id);
      if (n.textContent !== text) n.textContent = text;
    };
    let track = null,
      ledger = null,
      partner = null,
      secondBeat = 0,
      secondBreath = 0.2,
      body = null,
      layer = 'state',
      picked = null,
      yaw = 0,
      tilt = 0,
      drag = null;
    let point = 0,
      fraction = 0,
      now = 0,
      beat = 0,
      breath = 0.2;
    // Keep the last full frame when only a chart or forecast changes.
    // Moving frames have a different resolution and always refresh on release.
    let painted = null;
    function clear(note) {
      painted = null;
      $('stage-note').hidden = !note;
      set('stage-note', note);
      mesh.hidden = !!note;
      if (note) {
        delete mesh.dataset.minute;
        delete mesh.dataset.kind;
        for (const k of ['stomach', 'gut', 'uptake', 'pulse', 'urine', 'sugar']) set(k, '—');
        for (const bar of $('mass').children) bar.style.width = '0';
        set('pose', '');
        set('part', '');
        set('sample', '');
      }
    }
    function update(run, message, comparison = null) {
      track = run ? T.compile(comparison?.run || run, comparison ? run : null) : null;
      partner = comparison;
      secondBeat = beat;
      secondBreath = breath;
      ledger = run ? S.Pathway.ledger(run) : null;
      picked = null;
      clear(message);
    }
    function draw(moving = false, dt = 0) {
      if (!track) return;
      const { run } = track.reference || track.current;
      const j = point;
      if (j > run.n) {
        clear(t('전신 모의는 하루까지입니다.', 'Body simulation ends after one day.'));
        return;
      }
      if (mesh.hidden) clear('');
      const w = mesh.clientWidth,
        h = mesh.clientHeight;
      if (!w || !h) return;
      const key =
        moving || dt
          ? null
          : [j, fraction, w, h, globalThis.devicePixelRatio, layer, picked?.id, tilt, yaw].join('|');
      if (key !== null && painted === key) return;
      body ??= B.create(mesh, { rig: S.ReachRig, pixels: 510000, motionPixels: 108000 });
      const v = T.frame(track, T.at(track, j, fraction));
      const current = v.reference || v.current,
        r = current.row,
        pose = T.pose(current);
      const camera = S.WorldSequence.camera(partner ? [current, v.current] : [current], partner ? w / 2 : w, h, 0);
      camera.pitch += tilt;
      camera.yaw += yaw;
      const { data } = run;
      beat = (beat + (data.hr[j] * dt) / 60) % 1;
      breath = (breath + (data.breaths[j] * dt) / 60) % 1;
      const left = { pose, beat, breath, tidal: data.tidal[j] };
      let right = left;
      if (partner) {
        const other = partner.run.data;
        secondBeat = (secondBeat + (other.hr[j] * dt) / 60) % 1;
        secondBreath = (secondBreath + (other.breaths[j] * dt) / 60) % 1;
        right = {
          pose: T.pose(v.current),
          beat: secondBeat,
          breath: secondBreath,
          tidal: other.tidal[j],
          reference: left,
        };
        partner.frame(j, current, v.current);
      }
      body.draw(camera, { levels: B.presets[layer], part: picked?.id ?? 0, ...right }, moving);
      painted = key;
      const { series } = ledger;
      const { sample } = S.Pathway.portion(ledger, j);
      const s = sample
        ? t('모의 배뇨', 'Simulated void')
        : r.exercise
          ? eventName(r.exercise.kind)
          : r.feed
            ? S.WorldReach.stageName(pose?.stage, r.feed.shape, t)
            : r.seated
              ? t('앉아서 휴식', 'Seated rest')
              : t('휴식', 'Rest');
      set('pose', s);
      mesh.dataset.minute = String(j);
      mesh.dataset.kind = sample ? 'void' : r.exercise?.kind || r.feed?.event.kind || 'rest';
      set(
        'part',
        picked
          ? t(picked.ko || picked.name, picked.name)
          : t('끌어 회전 · 눌러 선택', 'Drag to orbit · Tap a part'),
      );
      const mass = [series.stomach[j], series.intestine[j], series.absorbed[j]];
      for (const [i, id] of ['stomach', 'gut', 'uptake'].entries()) {
        set(id, mass[i].toFixed(1) + ' g');
        $('mass').children[i].style.width = (100 * mass[i]) / (series.consumed[j] || 1) + '%';
      }
      set('pulse', Math.round(data.hr[j]) + ' bpm');
      set('urine', Math.round(series.volume[j]) + ' mL');
      set(
        'sugar',
        series.volume[j] <= 0 || series.bladder[j] == null ? '—' : series.bladder[j].toFixed(2) + ' mg/dL',
      );
      const voided = sample ?? run.samples.filter((q) => q.at <= j).at(-1);
      set(
        'sample',
        voided
          ? l.at(run.start, voided.at) +
              ' · ' +
              t('모의 배뇨 ', 'Model void ') +
              voided.ml.toFixed(0) +
              ' mL · ' +
              (voided.mgDl == null ? '—' : voided.weightVolumePct.toFixed(5) + '% w/v')
          : '',
      );
    }
    function move(m, part = 0, quick = false, dt = 0) {
      point = m;
      fraction = part;
      draw(quick, dt);
    }
    function reset() {
      yaw = tilt = 0;
      picked = null;
      drag = null;
      draw();
    }
    function spin(a, b, quick = false) {
      yaw = a;
      tilt = Math.max(-0.33, Math.min(0.33, b));
      draw(quick);
    }
    mesh.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary || !track || !body) return;
        drag = { i: e.pointerId, a: yaw, b: tilt, x: e.clientX, y: e.clientY, moved: false };
        mesh.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    mesh.addEventListener(
      'pointermove',
      (e) => {
        if (drag?.i !== e.pointerId) return;
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.moved) spin(drag.a + 0.009 * dx, drag.b + 0.005 * dy, true);
      },
      { signal },
    );
    mesh.addEventListener(
      'pointerup',
      (e) => {
        if (drag?.i !== e.pointerId) return;
        if (!drag.moved) {
          const r = mesh.getBoundingClientRect();
          picked = body.pick(e.clientX - r.left, e.clientY - r.top);
        }
        drag = null;
        draw();
      },
      { signal },
    );
    mesh.addEventListener(
      'lostpointercapture',
      () => {
        if (drag) {
          drag = null;
          draw();
        }
      },
      { signal },
    );
    mesh.addEventListener(
      'keydown',
      (e) => {
        const delta = { ArrowLeft: [-0.22, 0], ArrowRight: [0.22, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[
          e.key
        ];
        if (e.key === 'Home') {
          e.preventDefault();
          reset();
        }
        if (delta) {
          e.preventDefault();
          e.stopPropagation();
          spin(yaw + delta[0], tilt + delta[1]);
        }
      },
      { signal },
    );
    function preset(k) {
      layer = k;
      picked = null;
      for (const b of root.querySelectorAll('[data-ic^="layer-"]'))
        b.setAttribute('aria-pressed', b.dataset.ic === 'layer-' + k);
      draw();
    }
    function seek() {
      now = track ? T.at(track, point, fraction) : point * 0.14;
    }
    function advance(dt, end) {
      now += dt;
      if (!track) return Math.min(now / 0.14, end);
      if (end > track.n && now >= T.at(track, track.n))
        return Math.min(end, track.n + (now - T.at(track, track.n)) / 0.14);
      const f = T.frame(track, now);
      return Math.min(end, f.minute + f.fraction);
    }
    return {
      update,
      move,
      draw,
      reset,
      preset,
      seek,
      advance,
      dispose() {
        painted = null;
        body?.dispose();
        body = track = ledger = partner = null;
      },
    };
  }
  S.IntakeStage = Object.freeze({ create });
})(globalThis.HWMStudio);
