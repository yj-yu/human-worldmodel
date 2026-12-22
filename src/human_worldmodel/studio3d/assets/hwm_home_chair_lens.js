/* A local copy of a transfer can be played or scrubbed in isolation.
 * The controls never touch the day, route, paused fraction or breathing. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  function markup(t, btn) {
    const pose = t('소파 동작', 'Chair motion');
    return `<section id="hm-chair" aria-label="${pose}" hidden>
     <div id="hm-chair-readout" class="hm-glass">
       <div class="hm-posture"><span>${t('골반 높이', 'Hip height')}</span><b id="hm-chair-height"></b>
       <span>${t('몸통 기울기', 'Trunk lean')}</span><b id="hm-chair-lean"></b></div>
       <svg viewBox="0 0 236 80" aria-hidden="true">
         <path d="M6 12H229M6 40H229M6 68H229" stroke="#ffffff22"/>
         <rect x="149" y="5" width="86" height="70" fill="#ffffff09" rx="4"/>
         <path d="M149 3V77" stroke="#ffffff58" stroke-dasharray="3 4"/>
         <g stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" fill="none">
           <path id="hm-chair-trail" stroke="#f5f8fc"/>
           <path id="hm-chair-future" stroke="var(--hm-accent)"/>
           <path id="hm-chair-path" stroke-dasharray="3 5" stroke="var(--hm-warm)"/>
         </g>
         <circle id="hm-chair-origin" cx="149" cy="0" r="3.7" fill="#f5f8fc"/>
         <circle id="hm-chair-observed" cx="229" cy="0" r="4" fill="var(--hm-accent)"/>
         <circle id="hm-chair-estimate" cx="229" cy="0" r="5.7" fill="none" stroke="var(--hm-warm)" stroke-width="2.2"/>
       </svg>
       <div class="hm-chair-target"><span>${t('0.25초 뒤', 'In 0.25 s')}</span><span id="hm-chair-error"></span></div>
       <div class="hm-chair-values"><span>${t('예측', 'Forecast')} <b id="hm-chair-predicted"></b></span>
       <span>${t('재생', 'Replay')} <b id="hm-chair-actual"></b></span></div>
     </div>
     <div id="hm-chair-tools" class="hm-glass">
       <div class="hm-chair-switch">
       ${btn('chair-lower', t('앉기', 'Sit down'), '', '', 'aria-pressed="false"')}
       ${btn('chair-rise', t('일어서기', 'Rise'), '', '', 'aria-pressed="false"')}</div>
       ${btn('chair-play', t('느리게 재생', 'Play slowly'), '', '', 'aria-pressed="false"')}
       ${btn('chair-close', t('휴식으로 돌아가기', 'Return to rest'), S.WorldView.icon('close', 16))}
       <div class="hm-chair-line">
         <input id="hm-chair-phase" type="range" min="0" max="1000" step="1" value="0" aria-label="${pose}">
         <output id="hm-chair-elapsed" for="hm-chair-phase"></output>
       </div>
     </div>
   </section>`;
  }
  function create(scope, t, signal, open, redraw) {
    const K = S.HomeChair,
      $ = (id) => scope.querySelector('#hm-chair' + (id ? '-' + id : ''));
    const button = (k) => scope.querySelector(`[data-hm="chair-${k}"]`);
    const range = $('phase'),
      play = button('play'),
      trigger = button('open');
    let active = false,
      direction = 'rise',
      unit = 0,
      playing = false;
    const listen = (node, type, f) => node.addEventListener(type, f, { signal });
    const cm = (v) => (100 * v).toFixed(1) + ' cm';
    const cy = (h) => Math.max(5, Math.min(75, 40 - (h - 0.81) * 138)).toFixed(2);
    function update() {
      const d = K.seconds(direction);
      const u = unit;
      const { now, actual, estimated, lean } = K.comparison(direction, u);
      $('height').textContent = cm(now);
      $('lean').textContent = ((lean * 180) / Math.PI).toFixed(1) + '°';
      $('predicted').textContent = cm(estimated);
      $('actual').textContent = cm(actual);
      $('error').textContent = t('차이 ', 'Gap ') + Math.round(Math.abs(estimated - actual) * 1000) + ' mm';
      const time = (d * u).toFixed(2) + ' / ' + d.toFixed(2) + ' s';
      $('elapsed').textContent = time;
      range.value = String(Math.round(u * 1000));
      range.setAttribute('aria-valuetext', time + ' · ' + t('골반 ', 'Hip ') + cm(now));
      // Fixed time axis at 320 px/s. The visible history can extend
      // before the first motion, where the initial pose is held still.
      function line(first, n, last) {
        const parts = [];
        for (let i = 0; i <= n; i++) {
          const x = first + ((last - first) * i) / n;
          const y = K.posture(direction, u + (x - 149) / (320 * d)).y;
          parts.push((i ? 'L' : 'M') + x + ' ' + cy(y));
        }
        return parts.join('');
      }
      $('trail').setAttribute('d', line(5, 24, 149));
      $('future').setAttribute('d', line(149, 16, 229));
      $('path').setAttribute('d', `M149 ${cy(now)}L229 ${cy(estimated)}`);
      $('origin').setAttribute('cy', cy(now));
      $('observed').setAttribute('cy', cy(actual));
      $('estimate').setAttribute('cy', cy(estimated));
      if (!play.firstElementChild || play.getAttribute('aria-pressed') !== String(playing)) {
        const label = playing ? t('일시 정지', 'Pause') : t('느리게 재생', 'Play slowly');
        play.title = label;
        play.setAttribute('aria-label', label);
        play.setAttribute('aria-pressed', String(playing));
        play.innerHTML = S.WorldView.icon(playing ? 'pause' : 'play', 15) + '<span>0.5×</span>';
      }
      for (const k of ['lower', 'rise']) button(k).setAttribute('aria-pressed', String(k === direction));
    }
    function reset(focus = false) {
      if (!active) return;
      playing = active = false;
      $('').hidden = true;
      delete scope.dataset.chair;
      if (focus) {
        trigger.focus({ preventScroll: true });
        redraw();
      }
    }
    function toggle() {
      if (!active) return;
      playing = !playing;
      if (playing && unit >= 1) unit = 0;
      update();
      redraw();
    }
    function choose(k, value) {
      playing = false;
      direction = k;
      unit = value;
      update();
      redraw();
    }
    function start() {
      const pose = open();
      if (!pose) return;
      active = true;
      $('').hidden = false;
      scope.dataset.chair = 'true';
      if (['rise', 'lower'].includes(pose.stage)) choose(pose.stage, pose.fraction);
      else choose(pose.stage === 'rest' ? 'rise' : 'lower', 0.35);
      range.focus({ preventScroll: true });
    }
    listen(trigger, 'click', start);
    listen(button('close'), 'click', () => reset(true));
    listen(play, 'click', toggle);
    for (const k of ['lower', 'rise']) listen(button(k), 'click', () => choose(k, unit));
    listen(range, 'input', () => choose(direction, range.valueAsNumber * 0.001));
    const halt = () => {
      if (!playing) return;
      playing = false;
      update();
    };
    listen(root, 'blur', halt);
    listen(document, 'visibilitychange', halt);
    function advance(dt) {
      if (!playing) return false;
      unit = Math.min(1, unit + (Math.min(dt, 0.15) * 0.5) / K.seconds(direction));
      if (unit >= 1) playing = false;
      update();
      return playing;
    }
    return {
      reset,
      start,
      advance,
      toggle,
      active: () => active,
      enable(available) {
        trigger.hidden = !available;
        if (!available) reset();
      },
      phase(from, original) {
        return active ? K.phase(from, direction, unit) : original;
      },
    };
  }
  S.HomeChairLens = Object.freeze({ markup, create });
})(globalThis);
