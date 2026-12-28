/* Resolve a solid meal into reversible illustrative reaches and chewing
 * loops, on the existing day clock. Never write doses or change the solver. */
(function (S) {
  'use strict';
  const K = S.GaitRig.skeleton;
  const { clip, smooth, coordinates } = K;
  const ref = S.MealTiming;
  const path = () => S.ReachRig.pathFor('food');
  const peak = () => S.MotionSip.fade + path().phase[2] * path().seconds;
  const duration = () => S.MotionSip.fade * 2 + path().seconds;
  const route = '#world/motion/compare/day/bite';
  const sipOrDrink = (item) => S.Foods.record(item.id)?.unit?.[1] === 'glass';
  const epsilon = 1e-7;
  const horizon = 0.96;
  function layout(e) {
    if (e.kind !== 'meal' || e.drinkRate) return null;
    const timed = !!e.duration;
    const base = S.Dynamics.offered(e);
    const items = base.items ?? [];
    if (items.length && items.every(sipOrDrink)) return null;
    const single = items.length === 1 ? items[0].id : null;
    const pie = single === 'pie';
    const plate = timed && pie ? S.HomeServing.plan(e) : null;
    // Mixed solid / liquid recipes have no order. Do not assign the
    // beverage or nutrients to a hand-held piece in this case.
    const mass =
      items.length && !items.some(sipOrDrink)
        ? items.reduce((a, r) => a + r.grams, 0) * (timed ? e.duration / base.duration : 1)
        : null;
    const desired = plate
      ? Math.ceil(S.HomeServing.index(plate, 1) - epsilon)
      : mass
        ? Math.max(1, Math.round(mass / ref.grams[1]))
        : 1;
    const capacity = timed ? Math.floor((60 * e.duration) / (duration() + 0.2)) : 1;
    const mapped = !!(mass && timed && desired > 0 && desired <= capacity);
    const count = mapped ? desired : 1;
    const span = mapped ? (60 * e.duration) / count : Math.min(60 * (e.duration || 1), ref.interval[1]);
    const share = (i) => (plate ? S.HomeServing.atIndex(plate, i) : i / count);
    function dose(i) {
      if (!mapped) return null;
      const a = share(i),
        b = share(i + 1);
      const piece = plate ? S.HomeServing.state(plate, (i + 0.5) / plate.bites) : null;
      const fraction = piece ? (piece.which ? 1 : plate.first) * (1 - piece.j / piece.n) : null;
      const grams = mass * (b - a);
      return {
        from: a,
        to: b,
        grams,
        fraction,
        remaining: piece ? Math.max(0, fraction - grams / S.Foods.record('pie').grams) : null,
        before: mass * a,
        after: mass * b,
        rest: mass * (1 - b),
        carbs: e.amount * (b - a),
        sugars: e.sugars == null ? null : e.sugars * (b - a),
        piece: piece ? piece.which + 1 : null,
        pieces: plate?.units ?? null,
        portion: piece ? piece.j + 1 : null,
        portions: piece?.n ?? null,
      };
    }
    return {
      at: e.at,
      minutes: e.duration || 0,
      carbs: e.amount,
      sugars: e.sugars ?? null,
      mass,
      single,
      pie,
      count,
      span,
      mapped,
      dose,
    };
  }
  function clips(trial, first, second) {
    if (!trial?.day) return [];
    const exclude = [];
    const lower = S.HomeChair.seconds('lower'),
      rise = S.HomeChair.seconds('rise');
    for (const [run, session] of [
      [trial.a, first],
      [trial.b, second],
    ]) {
      for (const s of session.drinks) exclude.push([s.start, s.end]);
      for (const e of run.events) {
        const move = S.Dynamics.events[e.kind].exercise;
        if (move || e.kind === 'asleep' || e.kind === 'void' || e.kind === 'coffee')
          exclude.push([60 * e.at - (move ? rise : 0), 60 * (e.at + (e.duration || 1)) + (move ? lower : 0)]);
      }
    }
    exclude.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [index, e] of trial.a.events.entries()) {
      const plan = layout(e);
      if (!plan) continue;
      const list = [];
      for (let i = 0; i < plan.count; i++) {
        // Keep a complete reach inside its assigned slot. A brief sip
        // or sitting transition can precede it within the same slot.
        let start = e.at * 60 + i * plan.span;
        const limit = Math.min(
          start + (plan.mapped ? plan.span : (plan.minutes || 1) * 60),
          trial.a.n * 60,
          trial.b.n * 60,
        );
        const minimum = duration() + 0.2;
        let end = Math.min(limit, start + Math.min(plan.span, 55));
        for (const [a, b] of exclude) {
          if (a > end) break;
          if (b < start) continue;
          if (a - start > minimum) {
            end = a - epsilon;
            break;
          }
          start = b + epsilon;
          end = Math.min(limit, start + Math.min(plan.span, 55));
        }
        if (end - start < minimum - epsilon) continue;
        list.push({ index, i, plan, start, end, dose: plan.dose(i) });
      }
      if (list.length) out.push({ index, plan, list });
    }
    return out;
  }
  function program(clipInfo, q = 1) {
    if (!clipInfo || !Number.isInteger(q) || q < 0 || q > 2) throw RangeError('bite timing');
    const { i, plan, start, dose } = clipInfo;
    const cycle = ref.cycle[q];
    const touch = start + peak(),
      close = touch + 0.33;
    const last = clipInfo.end - 0.19;
    // A participant average is not a measured interval. Limit the loop
    // to the available slot. A representative bite ends with one swallow.
    const window = Math.min(45, ref.exposure[1] * (dose ? dose.grams / ref.grams[1] : 1), last - close);
    const count = clip(
      Math.round((window - horizon) / cycle),
      1,
      Math.floor((last - close - horizon) / cycle),
    );
    const swallow = close + cycle * count;
    const end = Math.max(start + duration(), swallow + horizon + 0.15);
    const chew = close + 0.41 * cycle;
    function read(seconds) {
      if (!Number.isFinite(seconds)) throw RangeError('bite time');
      const t = clip(seconds, start, end),
        elapsed = t - start;
      const progress = clip((t - close) / cycle, 0, count);
      const ordinal = Math.min(count - 1, Math.floor(progress));
      const side = (ordinal + i) % 2 === 0 ? 1 : -1;
      const open = smooth(touch - 0.57, touch - 0.05, t) * (1 - smooth(touch + 0.017, close, t));
      const contact = smooth(touch - 0.265, touch - 0.02, t) * (1 - smooth(touch + 0.16, close, t));
      const chewing = t >= close && t < swallow;
      const stage =
        t < touch - 0.47
          ? 'reach'
          : t < close
            ? 'bite'
            : chewing
              ? 'chew'
              : t < swallow + horizon
                ? 'swallow'
                : 'rest';
      const wave = chewing ? S.HomeJaw.cycle(progress - ordinal, side) : null;
      const gap = wave?.gap ?? open * 16.6;
      const lateral = wave?.lateral ?? 0;
      const transfer = smooth(touch + 0.02, close, t);
      const transit = smooth(swallow, swallow + horizon, t);
      const swallowed = smooth(0.75, 1, transit);
      const held = dose ? dose.grams * (1 - transfer) : null;
      const mouth = dose ? dose.grams * (transfer - swallowed) : null;
      const taken = dose ? dose.grams * swallowed : null;
      return {
        stage,
        elapsed,
        gap,
        lateral,
        contact,
        progress,
        ordinal: ordinal + 1,
        count,
        cycle,
        side,
        transfer,
        transit,
        velocity: wave ? (wave.velocity * S.HomeJaw.reference.seconds) / cycle : 0,
        held,
        mouth,
        taken,
        q,
      };
    }
    return {
      ...clipInfo,
      touch,
      close,
      chew,
      swallow,
      handoff: swallow + horizon,
      end,
      rate: q,
      cycle,
      count,
      peak: touch,
      read,
    };
  }
  function pose(rest, focus, seconds) {
    if (!rest?.seated) throw RangeError('seated meal');
    const state = focus.read(seconds);
    const shape = focus.plan.single === 'apple' ? 'apple' : 'food';
    const { source, bones, stage, prop, lip } = S.MotionSip.reach(
      rest,
      state.elapsed,
      shape,
      focus.plan.pie ? S.HomeServing.half : undefined,
    );
    S.MotionJaw.pose(bones, state);
    const props = S.BiteFood.prop(focus, state, source.props);
    return {
      ...rest,
      bones,
      coordinates: coordinates(bones),
      props,
      eating: {
        ...state,
        stage: state.stage === 'reach' ? stage : state.stage,
        prop,
        lip,
        grip: source.grip,
      },
    };
  }
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    const tail = line.match(
      /(?:^|[,，;。]\s*(?:(?:그리고|then|and)\s+)?|\s+(?:그리고|then|and)\s+)(?:please\s+)?(?:show(?: me)?\s+(?:the\s+)?)?(한\s*입\s*(?:추적|보기|동작|과정)|씹는\s*(?:모습|과정)|저작\s*동작|one bite|chewing|follow a bite)(?:해(?:줘|주세요)|\s*(?:를|을)?\s*보여\s*(?:줘|주세요)|\s*보기)?$/iu,
    );
    if (!tail) return null;
    const prefix = line.slice(0, tail.index).trim();
    const day = prefix ? S.WalkDay.request(prefix) : null;
    return day ?? { text: prefix };
  }
  S.MotionBite = Object.freeze({ layout, clips, program, pose, peak, duration, request, route });
})(globalThis.HWMStudio);
