/* A real-time stride or pedal turn inside one simulated minute. The reference pose
 * comes from published profiles. The minute's cadence advances the
 * geometry clock, never the physiological state or event schedule. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig;
  const groups = [...S.GaitData.speeds, ...S.WalkwayMotion.speeds];
  // Physiology samples close a minute. Use the same interval when
  // identifying the pose and its schedule row, including a changeover.
  function motionAt(events, minute) {
    return events?.find(
      (e) =>
        minute > e.at &&
        minute <= e.at + e.duration &&
        (e.kind === 'stairs' ||
          (e.kind === 'ergometer' && e.rpm) ||
          (['walk', 'run'].includes(e.kind) && !e.grade)),
    );
  }
  // Rates are averaged for a round trip. Display ascent then descent
  // in equal time, without synthesising the turn or a landing.
  function stepsItem(walk, t) {
    const { amount: cadence, rise, direction, at, duration } = walk;
    const way = direction === 'both' ? (t < at + duration / 2 ? 'up' : 'down') : direction;
    const g = S.StairsRig.reference(way, S.StairsRig.nearest(rise), 'loop');
    return { group: { stairs: g }, cadence, direction, rise, duration, at };
  }
  function sample(run, minute) {
    const walk = motionAt(run?.events, minute);
    if (!walk) return null;
    if (walk.kind === 'stairs') return stepsItem(walk, minute - 1);
    if (walk.kind === 'ergometer') {
      const { amount: watts, rpm } = walk;
      return { group: { riding: true, watts, model: S.PedalModel.predict(watts, rpm) }, cadence: rpm };
    }
    const cadence = run.data.stepRate[minute];
    if (!(cadence > 0)) return null;
    const speed = walk.amount;
    if (walk.kind === 'run') {
      const wind = S.Dynamics.windAt(run, minute - 1)?.u ?? 0;
      return { group: S.RunRig.group(speed, wind), speed, cadence };
    }
    const group = groups.reduce((a, b) => (Math.abs(a.speed - speed) <= Math.abs(b.speed - speed) ? a : b));
    return { group, cadence, speed };
  }
  function advance(phase, sample, dt) {
    // Steps come in pairs. Pedal cadence counts complete revolutions.
    if (!sample) return 0;
    return R.loop(phase + (dt * sample.cadence * 100) / (sample.group.riding ? 60 : 120));
  }
  function makePose(item, phase) {
    if (!item) return null;
    if (item.group.stairs) return S.StairsStage.dayPose(item.group.stairs, phase);
    if (item.group.riding) return S.PedalRig.frame(phase);
    const pose = R.frame(item.group, phase);
    // Keep anatomical colours or the selected whole-body change scale.
    // Instrument-specific EMG is available in the separate gait lab.
    pose.track = { phase, group: item.group, stride: R.displayStride(item.group) };
    pose.activity = false;
    // The profiles stop at the wrist. Relax both palms for walking.
    // The fraction controls display flexion, never an inferred grip force.
    pose.curl = pose.running ? 1 : 0.58;
    return pose;
  }
  // The day can advance by several minutes every second. Its samples
  // set cadence. Only elapsed viewing time advances the displayed stride.
  // On a seek, reset to the integrated step count at that minute.
  function preview() {
    let run,
      minute,
      event,
      item,
      phase = 0,
      enabled = false,
      playing = false;
    let disabled, raw, lastItem, lastPhase;
    const read = (day, m, source, options) => {
      const next = source ? motionAt(day.events, m) : null;
      if (day !== run || next !== event || (m !== minute && !options.timeline)) {
        const start =
          next?.kind === 'ergometer' ? 100 * next.rpm * (m - next.at) : 3 + 50 * day.data.steps[m];
        phase = R.loop(start);
        if (disabled !== next || day !== run) disabled = null;
      }
      run = day;
      minute = m;
      item = source;
      event = next;
      enabled = !!(next && options.available && next !== disabled && (options.display || options.animate));
      playing = enabled && options.animate && !options.hold;
    };
    function stop() {
      disabled = event;
      enabled = false;
      playing = false;
    }
    function resume() {
      disabled = null;
    }
    function tick(dt) {
      if (playing && Number.isFinite(dt) && dt > 0) phase = advance(phase, item, dt);
    }
    function pose() {
      if (!enabled) return null;
      if (lastItem !== item || lastPhase !== phase) {
        raw = makePose(item, phase);
        lastItem = item;
        lastPhase = phase;
      }
      return raw;
    }
    function info() {
      if (!enabled) return null;
      return {
        kind: event.kind,
        minute,
        phase,
        cadence: item.cadence,
        modelSpeed: item.group.speed ?? null,
        playing,
        stance: pose().markers?.map((p) => !!p.stance) ?? null,
      };
    }
    return {
      read,
      tick,
      info,
      pose,
      stop,
      resume,
      active: () => enabled,
      moving: () => playing,
      phase: () => phase,
    };
  }
  function markup({ t }) {
    const { btn, icon, tool } = S.WorldView;
    return `<div id="w-stride" hidden>
     ${btn('stride', t('한 걸음 재생 (W)', 'Animate one stride (W)'), '<span></span>', 'w-stride-control')}
     <div id="w-stride-options" hidden>
       <label><input id="w-stride-position" type="range" min="0" max="100" step=".1" value="3" aria-label="${t('오른발 보행 주기 위치', 'Right gait cycle position')}"><span id="w-stride-pct"></span></label>
       ${btn('stride-study', t('보행 연구와 근전도 (G)', 'Study and EMG (G)'), icon('walk', 15) + '<span></span>', 'w-stride-study')}
       ${btn('achilles-open', t('이 순간의 오른쪽 아킬레스건 보기', 'View the right Achilles at this phase'), t('종아리', 'Calf'))}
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
    const calf = el.querySelector('[data-w="achilles-open"]');
    const input = el.querySelector('input');
    const progress = el.querySelector('#w-stride-pct');
    let current, reference, runKey;
    let state = st.stride || null;
    let stamp = '';
    const dayPose = preview(),
      reduction = root.matchMedia('(prefers-reduced-motion: reduce)');
    let invited = false,
      quiet = false;
    function gesture() {
      invited = true;
      quiet = !st.motion;
      if (!quiet) dayPose.resume();
    }
    // Give the first walking view a shallow three-quarter angle. Never
    // steer a camera that has been explicitly turned, reset or panned.
    let auto = null,
      wasShowing = false;
    function camera(show) {
      const v = st.view,
        neutral = S.Body.initialView();
      if (auto && (v !== auto.view || v.yaw !== auto.yaw || v.zoom !== auto.zoom || v.x || v.y)) auto = null;
      if (!show) {
        if (auto) {
          v.yaw = neutral.yaw;
          v.zoom = 1;
          auto = null;
        }
      } else if (
        current &&
        !st.part &&
        !st.lens &&
        (auto || (!wasShowing && !v.x && !v.y && v.yaw === neutral.yaw && v.zoom === 1))
      ) {
        v.yaw = current.group.riding
          ? -1.02
          : current.group.stairs
            ? -1.16
            : current.group.running
              ? -0.84
              : -0.55;
        v.zoom = current.group.stairs ? 0.817 : current.group.riding ? 0.915 : 1;
        auto = { view: v, yaw: v.yaw, zoom: v.zoom };
      }
      wasShowing = show;
    }
    function overview() {
      const layer = !['chest', 'tract', 'digest', 'deep'].includes(st.preset);
      // Preserve the displayed pose when zooming or opening the lens.
      // The specialised studies, section plane and comparison views own
      // their own cameras, and use a different reference pose.
      const plain =
        layer &&
        !st.studyMode &&
        !st.pair &&
        !st.organs &&
        !st.multi &&
        !st.sequence &&
        !st.reach &&
        !st.section &&
        !state &&
        !st.cut;
      const locked = st.part || st.lens || st.view.zoom > 1.68;
      const timeline = st.playing && !quiet && !reduction.matches;
      dayPose.read(st.result.current, st.minute, current, {
        available: plain && (!locked || dayPose.active()),
        display: invited || !reduction.matches,
        animate: (st.motion && (invited || !reduction.matches)) || timeline,
        hold: !!locked,
        timeline: st.playing,
      });
      const pose = dayPose.active();
      camera(pose);
      if (host.dataset.posture !== String(pose)) host.dataset.posture = String(pose);
    }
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
      else if (state?.adjusted && !st.section) aim();
    }
    function aim() {
      if (!state || (!current && !reference)) return;
      const defaults = S.Body.initialView();
      if (st.view.yaw !== defaults.yaw && st.view.yaw !== state.angle) return;
      const bike = current?.group.riding || reference?.group.riding;
      const steps = current?.group.stairs || reference?.group.stairs;
      state.angle = bike
        ? -1.04
        : (current || reference).group.stairs
          ? -1.16
          : (current || reference).group.running
            ? -1.07
            : -0.68;
      if (st.view.zoom === 1 || st.view.zoom === state.motionZoom) {
        st.view.zoom = steps ? 0.817 : bike ? 0.915 : 1;
        state.motionZoom = steps || bike ? st.view.zoom : null;
      }
      st.view.yaw = state.angle;
    }
    function stop() {
      if (state?.motionZoom && st.view.zoom === state.motionZoom) st.view.zoom = 1;
      if (state?.adjusted && st.view.yaw === state.angle) st.view.yaw = S.Body.initialView().yaw;
      state = st.stride = null;
    }
    function change() {
      context();
      if ((!current && !reference) || st.section) return false;
      if (state) state.playing = !state.playing;
      else {
        camera(false);
        const adjusted =
          !st.part && !st.lens && st.view.zoom === 1 && st.view.yaw === S.Body.initialView().yaw;
        const start = dayPose.active() ? dayPose.phase() : 3;
        state = st.stride = { phase: start, referencePhase: start, playing: true, adjusted };
        if (adjusted) aim();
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
      if (st.motion) dayPose.tick(dt);
      if (!moving()) return;
      state.phase = advance(state.phase, current, dt);
      state.referencePhase = advance(state.referencePhase, reference, dt);
    }
    function update() {
      context();
      overview();
      const item = current || reference;
      const on = !!(item && state && !st.section);
      const hidden =
        !!st.sequence ||
        !!st.reach ||
        !item ||
        !!st.section ||
        !!st.part ||
        (!on && (st.lens || st.view.zoom > 1.75));
      if (el.hidden !== !!hidden) el.hidden = !!hidden;
      // A picked part occupies the controller's slot. Reserve its space
      // so a hit test doesn't jump to a different position on release.
      if (host.dataset.stride !== String(on)) host.dataset.stride = String(on);
      const cycling = String(on && !!(current?.group.riding || reference?.group.riding));
      if (host.dataset.riding !== cycling) host.dataset.riding = cycling;
      if (hidden) return;
      const { group, cadence, speed } = item;
      const referenceOnly = !current;
      const key = [
        on,
        moving(),
        dayPose.active(),
        group.stairs?.direction,
        item.rise,
        item.direction,
        group.running,
        group.riding,
        group.watts,
        cadence,
        speed,
        referenceOnly,
        st.pair,
        st.multi,
        reference?.cadence,
      ].join('/');
      if (key !== stamp) {
        stamp = key;
        const ref = group.condition ? group.speed.toFixed(2) : String(group.speed);
        const left = referenceOnly ? t('기준 · ', 'Ref · ') : '';
        const stairs = group.stairs;
        const range = stairs
          ? left +
            st.l.stairWay(item.direction) +
            ' · ' +
            item.rise +
            ' mm · ' +
            cadence +
            ' ' +
            st.l.eUnit('stairs') +
            ' · ' +
            t('자세 ', 'Pose ') +
            st.l.stairWay(stairs.direction) +
            ' ' +
            stairs.rise +
            ' mm'
          : group.riding
            ? t(
                `${left}실내 자전거 ${group.watts} W · ${cadence} rpm · 왼발 기준, 오른발은 반 바퀴 차이로 합성`,
                `${left}Indoor cycle ${group.watts} W · ${cadence} rpm · right foot mirrors left half a turn later`,
              )
            : group.running
              ? t(
                  `${left}달리기 ${speed} km/h · 분당 ${cadence.toFixed(1)}걸음 · 다리는 ${ref} km/h 추정 · 상체는 합성 동작`,
                  `${left}Running ${speed} km/h · ${cadence.toFixed(1)} steps/min · leg estimate at ${ref} km/h · illustrative upper body`,
                )
              : t(
                  `${left}입력 ${speed} km/h · 분당 ${cadence.toFixed(1)}걸음 · ${ref} km/h 집단의 자세`,
                  `${left}Input ${speed} km/h · ${cadence.toFixed(1)} steps/min · pose from ${ref} km/h group`,
                );
        const action = dayPose.active()
          ? t('동작을 재생하고 자세 고정하기', 'Inspect and freeze this motion')
          : group.riding
            ? moving()
              ? t('페달 멈추기', 'Pause pedals')
              : t('페달 재생', 'Play cycle')
            : moving()
              ? t('걸음 멈추기', 'Pause stride')
              : group.running
                ? t('달리기 재생', 'Play run')
                : stairs
                  ? t('계단 재생', 'Play stairs')
                  : t('걷기 재생', 'Play walk');
        button.title = button.ariaLabel = `${action} (W) · ${range}`;
        button.setAttribute('aria-pressed', String(moving()));
        button.innerHTML =
          icon(moving() ? 'pause' : dayPose.active() ? (group.riding ? 'ergometer' : 'walk') : 'play', 14) +
          (on || dayPose.active()
            ? `<span>${left}${Math.round(cadence)}${group.riding ? ' rpm' : t('보/분', ' spm')}</span>`
            : `<span>${action}</span>`);
        panel.hidden = !on;
        calf.hidden = !current || !!stairs || !!group.riding || !!group.running || st.pair || st.multi;
        input.ariaLabel = stairs
          ? t('계단 두 걸음 중의 위치', 'Position in two stair steps')
          : group.riding
            ? t('왼쪽 페달의 회전 위치', 'Left pedal position')
            : t('오른발 보행 주기 위치', 'Right gait cycle position');
        link.hidden = stairs ? !S.StairsLab : group.riding ? !S.PedalLab : !!group.running && !S.RunLab;
        link.title = link.ariaLabel = stairs
          ? t('계단 동작과 무릎', 'Stair motion and knee') + ' · ' + range
          : group.riding
            ? t(`페달과 무릎 (E) · ${range}`, `Pedal and knee (E) · ${range}`)
            : group.running
              ? t(`달리기 관절과 힘 (Q) · ${range}`, `Running mechanics (Q) · ${range}`)
              : t(`보행 주기와 근전도 (G) · ${range}`, `Gait and EMG (G) · ${range}`);
        const symbol = stairs ? 'stairs' : group.riding ? 'ergometer' : 'walk';
        if (link.dataset.motion !== symbol) {
          link.innerHTML = icon(symbol, 15) + '<span></span>';
          link.dataset.motion = symbol;
        }
        link.querySelector('span').textContent = stairs
          ? t('계단과 무릎', 'Stair lab')
          : group.riding
            ? t('무릎 모멘트', 'Knee moment')
            : group.running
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
        item?.group.stairs
          ? {
              stairs: true,
              direction: item.direction,
              rise: item.rise,
              poseRise: item.group.stairs.rise,
              way: item.group.stairs.direction,
              amount: item.cadence,
              at: item.at,
              duration: item.duration,
              phase: p,
            }
          : item?.group.riding
            ? {
                riding: true,
                watts: item.group.watts,
                rpm: item.cadence,
                phase: p,
                angle: S.PedalModel.leg(1, p * 0.02 * Math.PI).flex,
                moment: item.group.model?.moment(p * 0.02 * Math.PI) ?? null,
                grid: item.group.model?.grid ?? false,
              }
            : item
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
      dayPose,
      gesture,
      change,
      pause,
      stop,
      seek,
      tick,
      moving,
      aim,
      info,
      update,
      pose(base = false) {
        if (!state && !base) return dayPose.pose();
        if (!state || st.section) return null;
        return base ? makePose(reference, state.referencePhase) : makePose(current, state.phase);
      },
    };
  }
  S.WorldStride = Object.freeze({ markup, create, sample, stepsItem, motionAt, advance, makePose, preview });
})(globalThis);
