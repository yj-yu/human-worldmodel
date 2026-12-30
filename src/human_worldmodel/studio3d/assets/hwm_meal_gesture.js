/* A local, reversible second clock for the selected meal. Retarget the existing
 * seated reach, jaw and transit solvers. No additional intake or CGM values. */
(function (S) {
  'use strict';
  const choices = ['hand', 'mouth', 'transit'];
  function identify(lap, key) {
    const meal = lap.body.events.filter((e) => e.kind === 'meal')[lap.index];
    if (!meal || meal.at !== lap.start) return null;
    if (key === 'WHOLE') return 'solid';
    if (key === 'custom' || S.FruitModel.foods.includes(key) || meal.drinkRate) return 'sip';
    // Never infer an eating gesture from macronutrients alone.
    if (!meal.items?.length) return null;
    const foods = meal.items.map((part) => S.Foods.record(part.id));
    if (foods.some((r) => !r)) return null;
    const glasses = foods.filter((r) => r.unit?.[1] === 'glass').length;
    return glasses === foods.length ? 'sip' : glasses === 0 ? 'solid' : null;
  }
  function material(type, bite, quartile) {
    if (type === 'solid') return S.BitePassage.program(bite, quartile);
    // Reference water bolus only. The selected recipe supplies no measured sip volume.
    const p = S.MotionSwallow.program({ A: { peak: 0, amount: S.MotionSwallow.ml } }, quartile);
    return {
      end: p.end,
      half: p.fraction(0.5),
      read(time) {
        const portion = p.read(time).left;
        return {
          ...portion,
          regions: portion.regions.map((v) => v / portion.volume),
          entered: portion.entered / portion.volume,
          liquid: portion,
        };
      },
    };
  }
  function forMeal(lap, key) {
    const type = identify(lap, key);
    if (!type) return null;
    const run = lap.body;
    const sitting = S.SitMotion.compile(run, true);
    const t = 60 * lap.start;
    if (type === 'solid') {
      const selected = run.events.filter((e) => e.kind === 'meal')[lap.index];
      const clips = S.MotionBite.clips({ day: true, a: run, b: run }, sitting, sitting);
      const group = clips.find((g) => g.index === run.events.indexOf(selected));
      if (!group?.list.length) return null;
      // Retain source ordinals when a competing activity removes some slots.
      const slots = group.list.map((r) => ({ number: r.i + 1, count: group.plan.count, after: r.start - t }));
      return {
        type,
        slots,
        select(i = 0) {
          if (!Number.isInteger(i) || !group.list[i]) throw new RangeError('portion');
          const bite = S.MotionBite.program(group.list[i]);
          return replay(run, sitting, type, bite.start, bite);
        },
      };
    }
    const finish = t + S.MotionSip.total();
    if (finish > run.n * 60 || sitting.drinks.some((d) => d.end >= t && d.start <= finish)) return null;
    if (
      run.events.some(
        (e) =>
          ['void', 'coffee'].includes(e.kind) && e.at * 60 <= finish && 60 * (e.at + (e.duration || 1)) >= t,
      )
    )
      return null;
    if ([t, t + S.MotionSip.peak(), finish].some((s) => sitting.frame(s).posture !== 'seated')) return null;
    return { type, slots: [], select: () => replay(run, sitting, type, t, null) };
  }
  function replay(run, sitting, type, origin, bite) {
    const base = sitting.frame(origin);
    if (base.posture !== 'seated' || !base.pose?.seated) return null;
    const clocks = S.HomeSwallow.reference.seated[type === 'sip' ? 'liquid' : 'jelly'];
    const paths = [0, 1, 2].map((i) => material(type, bite, i));
    const hand = bite
      ? { end: Math.min(bite.handoff - origin, S.MotionBite.duration()), mark: bite.touch - origin }
      : { end: S.MotionSip.total(), mark: S.MotionSip.peak() };
    const mouth = bite && {
      end: bite.handoff - bite.close,
      mark: bite.chew - bite.close,
      swallow: bite.swallow - bite.close,
    };
    function stage(phase, q = 1) {
      if (!choices.includes(phase) || !Number.isInteger(q) || q < 0 || q > 2 || (!bite && phase === 'mouth'))
        throw new RangeError('stage');
      if (phase === 'transit') return { end: paths[q].end, mark: paths[q].half };
      return phase === 'hand' ? hand : mouth;
    }
    // Transit starts at peak upper-esophageal signal on an independent
    // reference clock. Only the posture, never the study clock, is shared.
    function read(phase, seconds, q = 1) {
      const { end } = stage(phase, q);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > end + 1e-8) throw new RangeError('time');
      const elapsed = Math.min(seconds, end);
      if (phase === 'transit') {
        const packet = paths[q].read(elapsed);
        return { phase, elapsed, end, packet };
      }
      if (!bite) return { phase, elapsed, end };
      const at = (phase === 'hand' ? origin : bite.close) + elapsed;
      return { phase, elapsed, end, at, chew: bite.read(at) };
    }
    function scene(row) {
      const { phase, elapsed, at, packet, chew } = row;
      const clock =
        phase === 'transit' ? (bite ? bite.handoff : origin + hand.mark) + elapsed : (at ?? origin + elapsed);
      const state = sitting.frame(Math.min(clock, 60 * run.n)).state;
      const pose =
        phase === 'transit'
          ? { ...base.pose, props: null }
          : bite
            ? S.MotionBite.pose(base.pose, bite, at)
            : S.MotionSip.pose(base.pose, elapsed);
      const layer =
        phase === 'hand'
          ? S.Body.presets.state
          : phase === 'mouth'
            ? [0, 0, 0, 0, 1, 0, 0, 0]
            : [0.105, 0, 0.16, 0, 1, 0.12, 0.1, 0.19];
      const swallowFrame =
        phase === 'transit'
          ? bite
            ? S.SwallowMesh.solid(packet)
            : S.SwallowMesh.frame(2, packet.liquid)
          : phase === 'mouth'
            ? S.MouthMesh.frame(chew, true)
            : undefined;
      const skeleton = phase === 'mouth' ? { ...pose, props: null } : pose;
      return {
        pose: skeleton,
        levels: layer,
        swallowFrame,
        liveMotion: true,
        reveal: phase === 'hand',
        beat: state.beat,
        breath: state.breath,
        tidal: state.tidal,
      };
    }
    return { type, clocks, bite, stage, read, scene };
  }
  function home(phase) {
    const [yaw, pitch] =
      phase === 'hand' ? [1.39, -0.09] : phase === 'mouth' ? [0.98, -0.17] : [0.26, -0.086];
    return { yaw, pitch, zoom: 1, x: 0, y: 0 };
  }
  function camera(phase, v, w, h, pose) {
    const point = (i, xyz) => S.GaitRig.skeleton.point(pose.bones.subarray(8 * i, 8 * (i + 1)), xyz);
    const mouth = phase === 'mouth',
      hand = phase === 'hand';
    const center = mouth
      ? point(2, [0, 1.54, 0.046])
      : hand
        ? [0, 1.07, -0.269]
        : point(1, [0.027, 1.292, 0.014]);
    const [x, y] = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825).project(center);
    const scale = Math.min(
      (w - 20) / (mouth ? 0.174 : hand ? 0.72 : 0.46),
      (h - 30) / (mouth ? 0.171 : hand ? 0.815 : 0.56),
    );
    return {
      ...v,
      x: 0.795 / 2 - x,
      y: y - 1.825 / 2,
      zoom: (v.zoom * scale) / Math.min(w / 0.795, h / 1.825),
    };
  }
  S.MealGesture = Object.freeze({ identify, forMeal, home, camera });
})(globalThis.HWMStudio);
