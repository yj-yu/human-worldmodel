/* The breath clock is local to one simulated minute. Moving its cursor
 * advances both oscillators in seconds, without creating an exercise event
 * or editing the one-minute series. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const cycle = (x) => x - Math.floor(x);
  const nr = (x) => x.toFixed(1).replace(/\.0$/, '');
  function read(run, t, phase, beat) {
    if (
      !Number.isInteger(t) ||
      t < 0 ||
      t > run.n ||
      !Number.isFinite(phase) ||
      phase < 0 ||
      phase > 1 ||
      !Number.isFinite(beat)
    )
      throw RangeError('Chest phase');
    const d = run.data,
      hr = d.hr[t],
      stroke = d.stroke[t];
    const breath = S.Lung.breath(d.breaths[t], d.tidal[t]);
    const air = S.Lung.sample(breath, phase),
      ventricular = S.Ventricle.beat(hr, stroke);
    const shape = S.Thorax.expansion(air.volume);
    return {
      minute: t,
      phase,
      beat: cycle(beat),
      hr,
      stroke,
      output: ventricular.output,
      ventricle: S.Ventricle.ml(ventricular, beat),
      full: ventricular.full,
      empty: ventricular.empty,
      rate: breath.rate,
      depth: breath.depth,
      ventilation: breath.ventilation,
      seconds: breath.seconds,
      elapsed: phase * breath.seconds,
      peak: breath.inspiratory,
      inspired: air.volume,
      shown: shape.shown,
      airflow: air.flow,
      rising: air.rising,
      origin: cycle(beat - (phase * hr) / breath.rate),
    };
  }
  function seek(q, phase) {
    if (!Number.isFinite(phase) || phase < 0 || phase > 1) throw RangeError('Breath cursor');
    const seconds = (phase - q.phase) * q.seconds;
    return { phase, seconds, beat: cycle(q.beat + (seconds * q.hr) / 60) };
  }
  // The two curves share time, not a value axis. Each uses its own
  // end points. Pink is chamber volume, never an electrocardiogram.
  function paths(q) {
    const breath = S.Lung.breath(q.rate, q.depth, q.peak);
    const line = (fn, n) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const f = i / n;
        return (i ? 'L' : 'M') + (300 * f).toFixed(2) + ' ' + (31 - 28 * fn(f)).toFixed(2);
      }).join('');
    return [
      line((f) => S.Lung.sample(breath, f).fraction, 100),
      line((f) => 1 - S.Ventricle.wave(q.origin + (f * q.hr) / q.rate), 200),
    ];
  }
  function markup(t) {
    const title = t('한 호흡 동안의 폐와 심장', 'Lungs and heart during one breath');
    return `<section id="w-chest" hidden aria-label="${title}">
     <button type="button" data-w="chest-airway" id="wc-air" class="wc-read">
       <span>${t('들이쉰 양', 'Inhaled')}</span><span><b id="wc-air-ml"></b> mL</span>
       <small id="wc-rate"></small><small><span class="wc-tag">${t('환기량', 'V̇E')} </span><span id="wc-vent"></span></small>
       <span class="wc-link">${icon('lungs', 14)}<span id="wc-layers"></span></span>
     </button>
     <button type="button" data-w="chest-heart" id="wc-blood" class="wc-read">
       <span>${t('좌심실 용적', 'LV volume')}</span><span><b id="wc-blood-ml"></b> mL</span>
       <small id="wc-hr"></small><small><span class="wc-tag">${t('심박출량', 'CO')} </span><span id="wc-output"></span></small>
       <span class="wc-link">${icon('pulse', 14)}<span id="wc-focus"></span></span>
     </button>
     <div id="wc-card">
       <div class="wc-line"><strong id="wc-side"></strong><span id="wc-flow"></span>${btn('chest-inside', t('심장 네 방 단면 보기', 'Open four-chamber view'), icon('pulse', 13) + t('심장 단면', 'Inside heart'), 'wc-inside')}<span id="wc-time"></span></div>
       <div id="wc-strip">
         <svg viewBox="0 0 300 34" preserveAspectRatio="none" aria-hidden="true">
          <path id="wc-lv-curve" fill="none"/><path id="wc-lung-curve" fill="none"/>
          <path id="wc-mark" d="M0 0 V34"/>
         </svg>
         <input type="range" id="wc-phase" min="0" max="1000" step="1" value="0" aria-label="${title}">
       </div>
       <div class="wc-actions">
         <button type="button" data-w="chest-play" id="wc-play"></button>
         ${btn('chest-slow', t('느리게 재생', 'Slow motion'), '¼×', 'wc-speed')}
         ${btn('chest-out', t('날숨 끝', 'End expiration'), t('날숨 끝', 'Exhaled'), 'wc-point')}
         ${btn('chest-in', t('들숨 끝', 'End inspiration'), t('들숨 끝', 'Inhaled'), 'wc-point')}
         ${btn('ga-open', t('폐포·모세혈관·적혈구', 'Alveoli, capillaries and red cells'), t('기체 교환', 'Gas'), 'wc-point wc-gas')}
         ${btn('chest-pulse', t('맥파 전파 보기', 'See pulse travel'), t('맥파', 'Pulse'), 'wc-point wc-pulse')}
       </div>
       <span id="wc-limit" hidden></span>
     </div>
   </section>`;
  }
  function create(host, st, actions) {
    const { t } = st.l;
    const root = host.querySelector('#w-chest');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((node) => [node.id.slice(3), node]));
    let state,
      curves = '',
      header = '';
    const active = () =>
      st.preset === 'chest' && !st.multi && !st.pair && !st.organs && !st.reach && !st.sequence && !st.stride;
    const sample = () => read(st.result.current, st.minute, st.breath, st.beat);
    function tick(heart) {
      if (!active()) {
        state = null;
        root.hidden = true;
        return;
      }
      root.hidden = !!st.studyMode || !!st.lens || !st.labels;
      if (root.hidden) {
        state = null;
        return;
      }
      const q = (state = sample());
      const stamp = [
        q.rate,
        q.hr,
        q.depth,
        q.stroke,
        st.part?.id,
        st.motion,
        st.slowBreath,
        st.airwayOnly,
        heart,
        !!st.section,
      ].join('/');
      if (header !== stamp) {
        header = stamp;
        root.dataset.selected = String(!!st.part);
        ui.rate.textContent = nr(q.rate) + t(' 회/분', ' /min');
        ui.vent.textContent = nr(q.ventilation) + ' L/min';
        ui.hr.textContent = nr(q.hr) + ' bpm';
        ui.output.textContent = nr(q.output) + ' L/min';
        ui.air.setAttribute('aria-pressed', String(!!st.airwayOnly));
        ui.air.title = t(
          '분당 환기량과 호흡수 · 기도 보기 전환',
          'Minute ventilation and rate · Toggle airways',
        );
        ui.layers.textContent = st.airwayOnly ? t('폐 보기', 'Lungs') : t('기도 보기', 'Airways');
        ui.blood.title = t('분당 심박출량과 심박수 · 심장 확대', 'Cardiac output and rate · Heart detail');
        ui.blood.disabled = !!st.section;
        ui.focus.textContent = st.section
          ? t('단면', 'Section')
          : heart
            ? t('흉곽 복원', 'Chest')
            : t('심장 확대', 'Heart');
        ui.play.setAttribute('aria-pressed', String(!!st.motion));
        ui.play.innerHTML =
          (st.motion ? icon('pause', 14) : icon('play', 14)) +
          (st.motion ? t('정지', 'Pause') : t('재생', 'Play'));
        root.querySelector('[data-w="chest-slow"]').setAttribute('aria-pressed', String(!!st.slowBreath));
        ui.limit.hidden = q.depth <= S.Thorax.LIMIT;
        ui.limit.textContent = ui.limit.hidden
          ? ''
          : t('형상 한계 ', 'Shape limit ') + S.Thorax.LIMIT + ' mL';
      }
      ui['air-ml'].textContent = String(Math.round(q.inspired));
      ui['blood-ml'].textContent = nr(q.ventricle);
      ui.side.textContent =
        q.phase === 0 || q.phase === 1
          ? t('날숨 끝', 'Exhaled')
          : q.phase === q.peak
            ? t('들숨 끝', 'Inhaled')
            : q.rising
              ? t('들숨', 'Inhale')
              : t('날숨', 'Exhale');
      ui.flow.textContent = Math.abs(q.airflow / 1000).toFixed(2) + ' L/s';
      ui.time.textContent = q.elapsed.toFixed(2) + ' / ' + q.seconds.toFixed(2) + ' s';
      const key = [q.rate, q.hr, q.origin.toFixed(5)].join('/');
      if (key !== curves) {
        curves = key;
        const [air, blood] = paths(q);
        ui['lv-curve'].setAttribute('d', blood);
        ui['lung-curve'].setAttribute('d', air);
      }
      ui.phase.value = Math.round(q.phase * 1000);
      ui.phase.setAttribute(
        'aria-valuetext',
        [
          ui.side.textContent,
          ui.time.textContent,
          t('들이쉰 양 ', 'Inhaled ') + ui['air-ml'].textContent + ' mL',
          t('좌심실 용적 ', 'LV volume ') + ui['blood-ml'].textContent + ' mL',
        ].join(' · '),
      );
      ui.mark.setAttribute('transform', 'translate(' + (q.phase * 300).toFixed(2) + ' 0)');
      for (const [k, f] of [
        ['in', q.peak],
        ['out', 0],
      ]) {
        root
          .querySelector('[data-w="chest-' + k + '"]')
          .setAttribute('aria-pressed', String(f === cycle(q.phase)));
      }
    }
    function set(phase) {
      if (!active()) return;
      actions.play(false);
      st.motion = false;
      const point = seek(sample(), phase);
      st.breath = phase;
      st.beat = point.beat;
    }
    return {
      active,
      tick,
      set,
      info: () =>
        state ? { ...state, airwayOnly: !!st.airwayOnly, playing: !!st.motion, slow: !!st.slowBreath } : null,
    };
  }
  S.ChestView = Object.freeze({ read, seek, paths, markup, create });
})(globalThis.HWMStudio);
