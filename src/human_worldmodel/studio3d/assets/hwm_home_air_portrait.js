/* The moving probe observes the existing scene. Replaying an individual
 * breath leaves the route time and the room concentration fixed. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.HomeRoomFlow,
    B = S.HomeBreath;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function markup(b, t, flat) {
    return `<div id="haf-sampling" hidden>
   <div class="haf-follow">
    <label for="haf-method">${t('호흡 위치', 'Sample')}</label>
    <select id="haf-method">
      <option value="path">${t('대표 위치', 'Standard')}</option>
      <option value="cell">${t('코앞 한 칸', 'Face cell')}</option>
      <option value="blend">${t('코앞 보간', 'Blended face')}</option>
    </select>
    <span id="haf-sample-height"></span>
    ${flat ? '' : b('focus', t('집 지도와 얼굴 확대 전환', 'Switch between map and face'), t('얼굴 확대', 'Face view'), 'aria-pressed="false"')}
   </div>
   <div id="haf-live" hidden>
    <div class="haf-spot">
     <span>${t('지금 코앞', 'At the nose')}<b id="haf-now"></b></span>
     <span>${t('한 번 들이마시면', 'One inhale')}<b id="haf-dose"></b></span>
    </div>
    <div class="haf-wave">
      ${b('cycle', t('시각을 고정하고 한 호흡 재생', 'Play one breath at this instant'), t('한 호흡', 'Breathe'))}
      <div class="haf-cycle">
        <svg viewBox="0 0 220 40" preserveAspectRatio="none" aria-hidden="true">
          <path id="haf-rise" fill="#76f1d622" stroke="#83f7df" stroke-width="1.6"/>
          <path id="haf-fall" fill="#d69c4a25" stroke="#ffc982" stroke-width="1.6"/>
          <path id="haf-bar" stroke="#f9fbff" stroke-width="1"/>
          <circle id="haf-sample" r="3.5" fill="#fff"/>
        </svg>
        <input id="haf-phase" type="range" min="0" max="1000" step="1" aria-label="${t('들숨과 날숨 진행', 'Breath phase')}">
      </div>
      <div class="haf-status"><b id="haf-direction"></b><span id="haf-second"></span></div>
    </div>
    <div class="haf-line"><span id="haf-depth"></span><span id="haf-carried"></span></div>
    <small>${t('점은 호흡 방향을 보여 줍니다. 폐 침착량은 계산하지 않습니다.', 'Dots indicate breath direction only. Lung deposition is unknown.')}</small>
   </div>
  </div>`;
  }
  // In a frozen field, sample the air at the posed point at the cursor.
  // This single-cycle calculation is independent of the route integral.
  function observe(scene, frame, method, override) {
    const axes = {};
    const point = S.HomeActor.airway(scene, axes);
    const weights = method === 'cell' ? [[R.mesh().cell(...point), 1]] : R.stencil(...point);
    const values = [frame.actual, frame.other].map((v) => R.sample(v.pm, weights));
    const value = values[frame.compare ? 1 : 0];
    const opening = [frame.row.room.opening, override];
    return {
      point,
      axes,
      value,
      values,
      minute: scene.minute,
      method,
      opening,
      motion: scene.motion,
      ...B.particles(value, scene.motion),
    };
  }
  // The CSV samples the same breath twice, once for each window case.
  // Exact turning point, 100 subdivisions of each half, both endpoints.
  function csv(probe) {
    const {
      point,
      motion: { cycle },
      minute,
      method,
      values,
      opening,
    } = probe;
    const rows = [
      'absolute_minute,case,opening_pct,sampler,face_x_m,face_y_m,face_z_m,pm25_ug_m3,breaths_per_min,tidal_volume_ml,phase,seconds_in_cycle,volume_above_rest_ml,signed_flow_ml_s,inspired_pm25_ng_s,inspired_pm25_ng',
    ];
    const format = (v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v);
    const d = cycle.inspiratory;
    for (let i = 0; i <= 200; i++) {
      const phase = i <= 100 ? (d * i) / 100 : d + ((1 - d) * (i - 100)) / 100;
      const a = { cycle, phase, ...S.Lung.sample(cycle, phase) };
      for (let k = 0; k < 2; k++) {
        const { rate, carried } = B.particles(values[k], a);
        rows.push(
          [
            minute,
            k ? 'alternate' : 'plan',
            opening[k],
            method,
            ...point,
            values[k],
            cycle.rate,
            cycle.depth,
            phase,
            phase * cycle.seconds,
            a.volume,
            a.flow,
            rate,
            carried,
          ]
            .map(format)
            .join(','),
        );
      }
    }
    return rows.join('\n') + '\n';
  }
  function create({ $, btn, t, say, redraw, pause }) {
    let phase = null,
      playing = false,
      previous = null,
      elapsed = null,
      probe = null;
    let lastInspiration;
    const set = (k, n, v) => $(k).setAttribute(n, v);
    function wave(breath, phase, fraction) {
      const knee = breath.inspiratory;
      if (lastInspiration !== knee) {
        lastInspiration = knee;
        for (const [name, from, to] of [
          ['rise', 0, knee],
          ['fall', knee, 1],
        ]) {
          const path = [];
          for (let i = 0; i <= 36; i++) {
            const u = from + ((to - from) * i) / 36;
            path.push((220 * u).toFixed(2) + ',' + (36 - 32 * S.Lung.sample(breath, u).fraction).toFixed(2));
          }
          set(name, 'd', 'M' + path.join('L') + 'L' + (220 * to).toFixed(2) + ',36');
        }
      }
      const x = (phase * 220).toFixed(2);
      set('bar', 'd', 'M' + x + ' 0V40');
      set('sample', 'cx', x);
      set('sample', 'cy', (36 - 32 * fraction).toFixed(2));
      say('second', (breath.seconds * phase).toFixed(2) + ' s');
    }
    function reset() {
      playing = false;
      phase = previous = elapsed = probe = null;
    }
    function cycle() {
      pause();
      if (!playing) {
        phase = 0;
        previous = null;
      }
      playing = !playing;
      redraw();
    }
    $('phase').addEventListener('input', () => {
      pause();
      playing = false;
      phase = $('phase').valueAsNumber / 1000;
      redraw();
    });
    function draw(cursor, frame, method, override) {
      const s = cursor.scene;
      if (elapsed !== null && cursor.seconds !== elapsed) reset();
      elapsed = cursor.seconds;
      if (playing) {
        const now = performance.now();
        if (previous !== null)
          phase = Math.min(1, phase + Math.min(0.18, (now - previous) / 1000) / s.motion.cycle.seconds);
        previous = now;
        if (phase >= 1) playing = false;
      }
      if (phase !== null) {
        // The periodic sampler wraps 1 to 0. Keep the last frame at
        // end-exhalation so the completed inhaled mass stays visible.
        s.motion = B.read(s.data, s.at, { elapsed: cursor.seconds, turns: 0 }, Math.min(1 - 1e-10, phase));
      }
      probe = observe(s, frame, method, override);
      const {
        point,
        value,
        motion: { cycle: breath, phase: at, rising, volume },
        ng,
        carried,
      } = probe;
      const direction = rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale');
      const live = $('live');
      Object.assign(live.dataset, {
        concentration: value,
        ng,
        carried,
        phase: at,
        playing,
        height: point[1],
        rate: breath.rate,
      });
      say('now', value.toFixed(2) + ' µg/m³');
      say('dose', ng.toFixed(2) + ' ng');
      say('depth', Math.round(volume) + ' / ' + Math.round(breath.depth) + ' mL');
      say('carried', t('들어온 양 ', 'Inhaled ') + carried.toFixed(2) + ' ng');
      say('direction', direction);
      live.dataset.direction = rising ? 'in' : 'out';
      wave(breath, at, probe.motion.fraction);
      say('sample-height', point[1].toFixed(2) + ' m');
      $('phase').value = Math.round(at * 1000);
      $('phase').setAttribute(
        'aria-valuetext',
        direction + ' · ' + (at * breath.seconds).toFixed(2) + ' s · ' + Math.round(volume) + ' mL',
      );
      const b = btn('cycle');
      const label = playing ? t('멈춤', 'Pause') : t('한 호흡', 'Breathe');
      if (b.textContent !== label) b.textContent = label;
      b.setAttribute('aria-pressed', String(playing));
      b.setAttribute(
        'aria-label',
        playing ? t('호흡 멈춤', 'Pause breath') : t('한 호흡 재생', 'Play a breath'),
      );
    }
    function overlay(canvas, w, h, view, area) {
      const d = Math.min(2, root.devicePixelRatio || 1);
      const width = Math.round(w * d),
        height = Math.round(h * d);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const c = canvas.getContext('2d');
      c.setTransform(d, 0, 0, d, 0, 0);
      c.clearRect(0, 0, w, h);
      if (!probe || !view?.project) return;
      paint(c, view, area, probe, t);
    }
    return {
      cycle,
      draw,
      reset,
      overlay,
      exportCycle: () => probe && csv(probe),
      get playing() {
        return playing;
      },
    };
  }
  // Head-relative streamlines are a phase guide. Their count, spread
  // and speed illustrate the breath, not microscopic particle behaviour.
  function paint(c, view, area, probe, t) {
    const {
      point,
      axes: { forward, up, right },
      value,
      motion: m,
      carried,
    } = probe;
    const eye = S.HomeMesh.sub(view.eye, point);
    const toward = eye.reduce((s, v, i) => s + v * forward[i], 0) / Math.hypot(...eye);
    if (toward < -0.12) return;
    const pin = view.project(point);
    if (!pin) return;
    const { x, y, width, height } = area,
      compact = width < 520 || height < 348;
    const into = m.rising;
    const hue = into ? '122,248,224' : '255,205,132';
    const intensity = (Math.abs(m.flow) * m.cycle.seconds) / m.cycle.depth;
    const strength = clamp(intensity * 0.34);
    const lens = clamp((toward + 0.12) / 0.34);
    c.save();
    c.beginPath();
    c.rect(x, y, width, height);
    c.clip();
    c.lineCap = 'round';
    // Two groups converge just in front of the nostrils. The phase
    // field moves only with the displayed tidal fraction, never wall time.
    for (let line = 0; line < 18; line++) {
      const sign = line % 2 === 0 ? 1 : -1;
      const theta = line * 2.39996;
      const spread = 0.2 + 0.8 * Math.sqrt((line + 0.5) / 18);
      const a = Math.cos(theta) * spread,
        b = Math.sin(theta) * spread;
      function path(u) {
        const distance = -0.024 + u * (0.14 + 0.04 * a + 0.037 * spread);
        const vertical = -0.003 - 0.061 * u + 0.058 * b * u * u - 0.018 * Math.sin(3.1 * u);
        const horizontal = sign * (0.009 + 0.045 * u) + 0.056 * a * u * u;
        return view.project(
          point.map((v, i) => v + forward[i] * distance + right[i] * horizontal + up[i] * vertical),
        );
      }
      const weight =
        lens * (0.4 + 0.6 * strength) * (sign * right.reduce((s, v, i) => s + v * eye[i], 0) > 0 ? 1 : 0.55);
      c.beginPath();
      for (let i = 0; i <= 16; i++) {
        const p = path(i / 16);
        if (p) c.lineTo(p[0], p[1]);
      }
      c.strokeStyle = 'rgba(' + hue + ',' + weight * 0.27 + ')';
      c.lineWidth = compact ? 0.65 : 1.05;
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const u = (line * 0.618 + i / 4 + 1 - m.fraction * 0.94) % 1;
        const p = path(u),
          q = path(clamp(u + (into ? 1 : -1) * 0.058 * strength));
        if (!p || !q) continue;
        const opacity = weight * clamp(6 * Math.min(u, 1 - u));
        const r = (compact ? 0.95 : 1.6) * (0.7 + 0.52 * spread);
        c.beginPath();
        c.moveTo(q[0], q[1]);
        c.lineTo(p[0], p[1]);
        c.strokeStyle = 'rgba(' + hue + ',' + opacity * 0.59 + ')';
        c.lineWidth = r * 1.1;
        c.stroke();
        c.beginPath();
        c.arc(p[0], p[1], r, 0, Math.PI * 2);
        c.shadowBlur = 4;
        c.shadowColor = '#e5ffff';
        c.fillStyle = 'rgba(' + hue + ',' + opacity + ')';
        c.fill();
        c.shadowBlur = 0;
      }
    }
    // Keep the reading on the open side of the face and off the eyes.
    const [sx, sy] = pin;
    if (sx >= x && sx <= x + width && sy >= y && sy <= y + height) {
      const rad = compact ? 4.6 : 6.8;
      c.beginPath();
      c.arc(sx, sy, rad, 0, 2 * Math.PI);
      c.lineWidth = 1.4;
      c.strokeStyle = 'rgba(' + hue + ',.97)';
      c.stroke();
      const side = sx > x + width * 0.5 ? 1 : -1;
      const label = into ? t('들숨', 'Inhale') : t('날숨', 'Exhale');
      const text = value.toFixed(1) + ' µg/m³';
      const note = label + '  ' + carried.toFixed(2) + ' ng';
      const w = compact ? 108 : 141,
        h = compact ? 44 : 58;
      const left = side > 0 ? Math.min(x + width - w - 8, sx + 150) : Math.max(x + 8, sx - w - 150);
      const top = Math.min(y + height - h - 7, Math.max(y + 6, sy - (compact ? 53 : 106)));
      if (Math.abs(left + w * 0.5 - sx) > w * 0.5 + 10) {
        const end = side > 0 ? left : left + w,
          base = top + h * 0.66;
        c.beginPath();
        c.moveTo(sx + side * rad, sy);
        c.lineTo(end - side * 11, base);
        c.lineTo(end, base);
        c.lineWidth = 1;
        c.strokeStyle = 'rgba(' + hue + ',.88)';
        c.stroke();
        c.beginPath();
        c.roundRect(left, top, w, h, compact ? 9 : 13);
        c.shadowBlur = 12;
        c.shadowColor = '#08132060';
        c.fillStyle = '#09202deb';
        c.fill();
        c.shadowBlur = 0;
        c.strokeStyle = '#c1f1ff70';
        c.stroke();
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f5fbff';
        c.font = '680 ' + (compact ? 13 : 18) + 'px system-ui,sans-serif';
        c.fillText(text, left + w * 0.5, top + h * 0.34, w - 9);
        c.fillStyle = 'rgb(' + hue + ')';
        c.font = '550 ' + (compact ? 10.5 : 13) + 'px system-ui,sans-serif';
        c.fillText(note, left + w * 0.5, top + h * 0.73, w - 9);
      }
    }
    c.restore();
  }
  S.HomeAirPortrait = Object.freeze({ markup, create, observe, csv });
})(globalThis);
