/* A real-time stride inside one simulated minute. The reference pose
 * comes from published profiles. The minute's cadence advances the
 * geometry clock, never the physiological state or event schedule. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig;
  const groups = [...S.GaitData.speeds, ...S.WalkwayMotion.speeds];
  function sample(run, minute) {
    const cadence = run?.data.stepRate[minute];
    if (!(cadence > 0)) return null;
    // Data at t describe the preceding minute. Do not animate a slope
    // with a level-walking template or use a later event by accident.
    const walk = run.events.find(
      (e) => ['walk', 'run'].includes(e.kind) && !e.grade && minute > e.at && minute <= e.at + e.duration,
    );
    if (!walk) return null;
    const speed = walk.amount;
    if (walk.kind === 'run') {
      const wind = S.Dynamics.windAt(run, minute - 1)?.u ?? 0;
      return { group: S.RunRig.group(speed, wind), speed, cadence };
    }
    const group = groups.reduce((a, b) => (Math.abs(a.speed - speed) <= Math.abs(b.speed - speed) ? a : b));
    return { group, cadence, speed };
  }
  function advance(phase, sample, dt) {
    // Two steps per stride. Each condition runs on its own cadence.
    return sample ? R.loop(phase + (dt * sample.cadence * 100) / 120) : 0;
  }
  function makePose(item, phase) {
    if (!item) return null;
    const pose = R.frame(item.group, phase);
    // Keep anatomical colours or the selected whole-body change scale.
    // Instrument-specific EMG is available in the separate gait lab.
    pose.activity = false;
    return pose;
  }
  function markup({ t }) {
    const { btn, icon, tool } = S.WorldView;
    return `<div id="w-stride" hidden>
     ${btn('stride', t('한 걸음 재생 (W)', 'Animate one stride (W)'), '<span></span>', 'w-stride-control')}
     <div id="w-stride-options" hidden>
       <label><input id="w-stride-position" type="range" min="0" max="100" step=".1" value="3" aria-label="${t('오른발 보행 주기 위치', 'Right gait cycle position')}"><span id="w-stride-pct"></span></label>
       ${btn('stride-study', t('보행 연구와 근전도 (G)', 'Study and EMG (G)'), icon('walk', 15) + '<span></span>', 'w-stride-study')}
       ${tool('stride-stop', t('기본 자세로 복귀', 'Restore standing pose'), 'close')}
     </div>
   </div>`;
  }
  function create(host, st) {
    const { t } = st.l,
      { icon } = S.WorldView;
    const el = host.querySelector('#w-stride');
    const button = el.querySelector('[data-w="stride"]');
    const link = el.querySelector('[data-w="stride-study"]');
    const panel = el.querySelector('#w-stride-options');
    const input = el.querySelector('input');
    const progress = el.querySelector('#w-stride-pct');
    let current, reference, runKey;
    let state = st.stride || null;
    let stamp = '';
    function context() {
      const run = st.result;
      if (runKey?.run === run && runKey.minute === st.minute && runKey.pair === st.pair) return;
      // A newly added comparison starts at the same contact. It can
      // drift naturally from here when the two step rates differ.
      if (state && st.pair && !runKey?.pair) state.referencePhase = state.phase;
      runKey = { run, minute: st.minute, pair: st.pair };
      current = sample(run.current, st.minute);
      reference = st.pair ? sample(run.base, st.minute) : null;
      if (!current && !reference) stop();
    }
    function stop() {
      if (state?.adjusted && st.view.yaw === state.angle) st.view.yaw = S.Body.initialView().yaw;
      state = st.stride = null;
    }
    function change() {
      context();
      if ((!current && !reference) || st.section) return false;
      if (state) state.playing = !state.playing;
      else {
        const adjusted = !st.part && !st.lens && st.view.zoom === 1 && st.view.yaw === S.Body.initialView().yaw;
        const angle = (current || reference).group.running ? -1.07 : -0.68;
        if (adjusted) st.view.yaw = angle;
        state = st.stride = { phase: 3, referencePhase: 3, playing: true, adjusted, angle };
      }
      return true;
    }
    function pause() {
      if (state) state.playing = false;
    }
    function seek(phase) {
      if (!state) return;
      pause();
      state.phase = state.referencePhase = Math.max(0, Math.min(phase, 100));
    }
    function moving() {
      return !!state?.playing && !st.section;
    }
    function tick(dt) {
      if (!moving()) return;
      state.phase = advance(state.phase, current, dt);
      state.referencePhase = advance(state.referencePhase, reference, dt);
    }
    function update() {
      context();
      const item = current || reference;
      const on = !!(item && state && !st.section);
      const hidden = !!st.reach || !item || !!st.section || !!st.part || (!on && (st.lens || st.view.zoom > 1.75));
      if (el.hidden !== !!hidden) el.hidden = !!hidden;
      // A picked part occupies the controller's slot. Reserve its space
      // so a hit test doesn't jump to a different position on release.
      if (host.dataset.stride !== String(on)) host.dataset.stride = String(on);
      if (hidden) return;
      const { group, cadence, speed } = item;
      const referenceOnly = !current;
      const key = [on, moving(), group.running, cadence, speed, referenceOnly, st.pair, reference?.cadence].join(
        '/',
      );
      if (key !== stamp) {
        stamp = key;
        const ref = group.condition ? group.speed.toFixed(2) : String(group.speed);
        const left = referenceOnly ? t('기준 · ', 'Ref · ') : '';
        const range = group.running
          ? t(
              `${left}달리기 ${speed} km/h · 분당 ${cadence.toFixed(1)}걸음 · 다리는 ${ref} km/h 추정 · 상체는 합성 동작`,
              `${left}Running ${speed} km/h · ${cadence.toFixed(1)} steps/min · leg estimate at ${ref} km/h · illustrative upper body`,
            )
          : t(
              `${left}입력 ${speed} km/h · 분당 ${cadence.toFixed(1)}걸음 · ${ref} km/h 집단의 자세`,
              `${left}Input ${speed} km/h · ${cadence.toFixed(1)} steps/min · pose from ${ref} km/h group`,
            );
        const action = moving()
          ? t('걸음 멈추기', 'Pause stride')
          : group.running
            ? t('달리기 재생', 'Play run')
            : t('걷기 재생', 'Play walk');
        button.title = button.ariaLabel = `${action} (W) · ${range}`;
        button.setAttribute('aria-pressed', String(moving()));
        button.innerHTML =
          icon(moving() ? 'pause' : 'play', 14) +
          (on ? `<span>${left}${Math.round(cadence)}${t('보/분', ' spm')}</span>` : `<span>${action}</span>`);
        panel.hidden = !on;
        link.hidden = !!group.running && !S.RunLab;
        link.title = link.ariaLabel = group.running
          ? t(`달리기 관절과 힘 (Q) · ${range}`, `Running mechanics (Q) · ${range}`)
          : t(`보행 주기와 근전도 (G) · ${range}`, `Gait and EMG (G) · ${range}`);
        link.querySelector('span').textContent = group.running
          ? t('관절과 힘', 'Run lab')
          : t(`${ref} km/h 자세`, `${ref} km/h pose`);
      }
      if (on) {
        const p = referenceOnly ? state.referencePhase : state.phase;
        input.value = p;
        input.setAttribute('aria-valuetext', p.toFixed(1) + '%');
        const value = Math.round(p) + '%';
        if (progress.textContent !== value) progress.textContent = value;
      }
    }
    function info() {
      const short = (item, p) =>
        item
          ? {
              speed: item.speed,
              source: item.group.speed,
              cadence: item.cadence,
              phase: p,
              ...(item.group.running
                ? {
                    running: true,
                    wind: item.group.model.wind,
                    duty: item.group.model.duty,
                    force: item.group.model.force(p),
                  }
                : {}),
            }
          : null;
      if (!state || st.section) return null;
      return {
        playing: moving(),
        current: short(current, state.phase),
        reference: short(reference, state.referencePhase),
      };
    }
    return {
      change,
      pause,
      stop,
      seek,
      tick,
      moving,
      info,
      update,
      pose(base = false) {
        if (!state || st.section) return null;
        return base ? makePose(reference, state.referencePhase) : makePose(current, state.phase);
      },
    };
  }
  S.WorldStride = Object.freeze({ markup, create, sample, advance, makePose });
})(globalThis);
