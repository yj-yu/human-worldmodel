/* Two illustrations of eating on one wall clock. The portion and
 * elapsed time come from each arm's meal. Reaching and chewing are
 * reconstructed, never fed back into the minute-scale physiology. */
(function (S) {
  'use strict';
  const still = Object.freeze({
    progress: 0,
    count: 1,
    gap: 0,
    lateral: 0,
    contact: 0,
    transfer: 0,
    transit: 0,
  });
  const eps = 1e-6;

  function schedule(arm, frame) {
    const B = S.MotionBite;
    const { run, trace } = arm;
    const motion = S.SitMotion.compile(run, true);
    const group =
      trace &&
      B.clips({ a: run, b: run, day: true }, motion, motion).find(
        (g) => run.events[g.index] === trace.v.source.meal,
      );
    const clock = S.JetBites.series(group, 0, 1, run.n * 60, 0);
    const clips = clock.clips;
    function sample(t) {
      const body = motion.frame(t);
      const clip = body.posture === 'seated' ? clock.at(t) : null;
      return { body, clip, phase: clip?.read(t), t };
    }
    function draw({ body, clip, phase, t }, lens) {
      const pose = clip ? B.pose(body.pose, clip, t) : body.pose;
      if (lens !== 'mouth') return { ...body, pose };
      // No other arm owns this scratch mesh. An inactive mouth has no
      // food marker. Never play the selected bite over a sip or gait.
      return { ...body, pose: { ...pose, props: null }, swallowFrame: frame(phase ?? still) };
    }
    return { sample, draw, clips, clock, count: group?.plan.count ?? 0, mapped: !!group?.plan.mapped };
  }

  function create(pair, prior) {
    const banks = prior?.banks ?? [S.MouthMesh.channel(), S.MouthMesh.channel()];
    const a = prior?.arm === pair.a ? prior.a : schedule(pair.a, banks[0]);
    const b = pair.a === pair.b ? a : schedule(pair.b, banks[1]);
    const slots = [];
    let i = 0,
      j = 0;
    while (i < a.clips.length || j < b.clips.length) {
      const x = a.clips[i],
        y = b.clips[j];
      const together = x && y && Math.abs(x.touch - y.touch) < eps;
      const clip = together || !y || x?.touch < y.touch ? x : y;
      const start = clip.start;
      const end = together ? Math.max(x.end, y.end) : clip.end;
      slots.push({
        a: together || clip === x ? x : null,
        b: together || clip === y ? y : null,
        clip,
        start,
        end,
        touch: clip.touch,
      });
      if (together || clip === x) i++;
      if (together || clip === y) j++;
    }
    if (!slots.length) return null;
    const { from, to } = pair.a.trace.v.source;
    const selected = (p) => p && (p.dose ? p.dose.to > from + eps && p.dose.from < to - eps : true);
    // Prefer a difference in timing or size in the marked interval.
    // Every scheduled bite, including a coincident one, remains seekable.
    const marked = (s) => selected(s.a) || selected(s.b);
    const contrast = (s) => !s.a || !s.b || Math.abs((s.a.dose?.grams ?? 0) - (s.b.dose?.grams ?? 0)) > eps;
    const initial = slots.find((s) => marked(s) && contrast(s)) ?? slots.find(marked) ?? slots[0];
    function choose(t) {
      // Two independent reaches can overlap. A tap exactly at B's
      // incisor contact belongs to B even when A just started reaching.
      let best,
        distance = Infinity;
      for (const s of slots) {
        if (t < s.start || t > s.end) continue;
        const delta = Math.abs(s.touch - t);
        if (delta < distance) {
          best = s;
          distance = delta;
        }
      }
      return best;
    }
    function at(t) {
      const x = a.sample(t),
        y = a === b ? x : b.sample(t);
      return { a: x, b: y, t };
    }
    function poses(view, lens) {
      const left = a.draw(view.a, lens);
      return { a: left, b: a === b ? left : b.draw(view.b, lens) };
    }
    function jump(slot, key) {
      const p = slot.clip;
      if (key === 'start') return p.start;
      return a.clock.time(p, key);
    }
    return { a, b, banks, arm: pair.a, slots, initial, choose, at, poses, jump };
  }
  // Both arms get rows at every contact and flow boundary. At 20 Hz a
  // short transfer can otherwise disappear between adjacent frames.
  function csv(clock, slot, cursor) {
    if (!clock?.slots.includes(slot) || !Number.isFinite(cursor) || cursor < slot.start || cursor > slot.end)
      throw RangeError('meal window');
    const head = [
      'day_second',
      'window_second',
      'arm',
      'cursor',
      'focus_arm',
      'illustrative',
      'bite_index_1',
      'bite_count',
      'mapped',
      'bite_food_g',
      'bite_carbs_g',
      'bite_sugars_g',
      'stage',
      'chew_index_1',
      'chew_count',
      'gap_mm',
      'lateral_mm',
      'in_hand_g',
      'in_mouth_g',
      'swallowed_g',
      'touch_second',
      'swallow_second',
      'handoff_second',
    ];
    const seconds = new Set([slot.start, slot.end, cursor]);
    const focus = slot.a ? (slot.b ? 'AB' : 'A') : 'B';
    for (let i = 1; slot.start + i / 20 < slot.end; i++) seconds.add(slot.start + i / 20);
    for (const side of [clock.a, clock.b]) {
      for (const p of side.clips) {
        if (p.start > slot.end) break;
        if (p.end < slot.start) continue;
        for (const key of ['start', 'touch', 'close', 'chew', 'swallow', 'handoff', 'end']) {
          if (p[key] >= slot.start && p[key] <= slot.end) seconds.add(p[key]);
        }
      }
    }
    const rows = [];
    for (const t of [...seconds].sort((x, y) => x - y)) {
      for (const k of ['a', 'b']) {
        const p = clock[k].clock.at(t),
          q = p?.read(t),
          d = p?.dose;
        rows.push([
          t,
          t - slot.start,
          k.toUpperCase(),
          +(t === cursor),
          focus,
          1,
          p ? p.i + 1 : null,
          clock[k].count,
          +!!d,
          d?.grams,
          d?.carbs,
          d?.sugars,
          q?.stage ?? 'no_bite',
          q?.stage === 'chew' ? q.ordinal : null,
          p?.count,
          q?.gap,
          q?.lateral,
          q?.held,
          q?.mouth,
          q?.taken,
          p?.touch,
          p?.swallow,
          p?.handoff,
        ]);
      }
    }
    return S.JetFiles.file(head, rows, 'hwm-bite-comparison');
  }
  S.JetDining = Object.freeze({ create, csv });
})(globalThis.HWMStudio);
