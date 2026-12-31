/* Place the day clock on a continuous treadmill. The cadence is the
 * scenario's. The shape and, where available, electrical profiles are
 * from the closest reference speed. There is no recording of a start,
 * stop or speed transition in these groups. */
(function (S) {
  'use strict';
  const W = S.WorldStride,
    G = S.GaitRig;
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const ramp = 1.25;
  function compile(run, reference = null) {
    const clock = S.CardioClock.compile(run);
    const bouts = S.WalkReturn.bouts(run).sort((a, b) => a.start - b.start || a.index - b.index);
    const windows = new Map();
    function at(i) {
      if (i < 0 || i >= run.n) return null;
      if (reference) return reference(i);
      if (!(run.data.stepRate[i + 1] > 0)) return null;
      if (!windows.has(i)) windows.set(i, W.sample(run, i + 1));
      return windows.get(i);
    }
    function same(a, b) {
      return (
        a && b && a.speed === b.speed && a.cadence === b.cadence && !!a.group.running === !!b.group.running
      );
    }
    // Use closing-bin cadence on [minute,minute + 1), including across
    // arbitrary seeks. One complete bilateral stride accounts for two steps.
    function frame(seconds, activity = false) {
      const state = clock.frame(seconds);
      const { minute, steps } = state;
      let item = at(minute);
      if (item?.direction === 'both' && item.group.stairs) {
        // The second clock can resolve the middle of an odd minute.
        item = W.stepsItem({ ...item, amount: item.cadence }, state.seconds / 60);
      }
      // An independent reference can supply the group cadence for visual
      // playback. Do not copy its timing into the person's metabolic day.
      const visualSteps = item?.group.incline ? item.cadence * (state.seconds / 60 - item.at) : steps;
      const raw = G.loop(3 + 50 * visualSteps);
      // Inverting the clock at right contact may undershoot by a few
      // ulps. Keep the 0% marker on the contact side of the seam.
      const phase = raw > 100 - 1e-7 ? 0 : raw;
      const elapsed = state.seconds - 60 * minute;
      const bout = bouts.find((b) => minute >= b.start && minute < b.end);
      const make = (sample) => W.makePose(sample, phase);
      let pose = null,
        transition = null;
      if (item) {
        const current = make(item);
        // Contact-constrained stair poses carry a moving deck. Cross
        // fading it with level ground would drive the foot through a
        // riser. Cut at the boundary and retain continuous physiology.
        if (item.group.stairs) pose = current;
        else if (elapsed < ramp && !same(at(minute - 1), item)) {
          const prior = at(minute - 1);
          const prev = prior?.group.stairs ? null : prior;
          transition = prev ? 'change' : 'start';
          pose = S.StrideTransition.join(prev ? make(prev) : null, current, elapsed / ramp);
        } else if (elapsed > 60 - ramp && (!at(minute + 1) || at(minute + 1).group.stairs)) {
          transition = 'stop';
          pose = S.StrideTransition.join(current, null, 1 - (60 - elapsed) / ramp);
        } else {
          pose = S.StrideTransition.join(current, current, 1);
        }
      }
      if (item?.group.incline && pose) {
        const u = clamp(Math.min(state.seconds - 60 * item.at, 60 * item.end - state.seconds) / ramp, 0, 1);
        pose = S.Incline.tilt(pose, item.group.incline.degrees * u * u * (3 - 2 * u));
      }
      // Running groups have no EMG. Unobserved sites stay uncoloured,
      // including the contralateral leg of unilateral walkway records.
      const channels = [];
      if (pose && !transition) {
        pose.signal.forEach((v, i) => {
          if (v >= 0) channels.push({ key: G.sites[i], value: v * 100, index: i });
        });
      }
      if (pose) pose.activity = activity && channels.length > 0;
      return { state, bout, item, phase, channels, transition, pose: S.ReachRig.walk(pose) };
    }
    function windowFor(index) {
      const bout = bouts.find((b) => b.index === index);
      if (!bout) return { from: 0, to: clock.duration, zero: 0, bout: null };
      const zero = bout.end * 60;
      return { from: Math.max(0, bout.start * 60 - 5), to: Math.min(clock.duration, zero + 180), zero, bout };
    }
    function nearest(seconds) {
      return S.WalkReturn.nearest(bouts, seconds / 60)?.index ?? null;
    }
    // Ticks are found from the integrated phases. They are not ECG samples.
    function marks(seconds, span = 6) {
      const from = clamp(seconds - span, 0, clock.duration);
      const to = clamp(seconds, 0, clock.duration);
      const left = clock.frame(from),
        right = clock.frame(to);
      const result = {};
      for (const k of ['beats', 'breathCount', 'steps']) {
        const list = [];
        for (let i = Math.floor(left[k]) + 1; i <= Math.floor(right[k]); i++) {
          const s = clock.crossing(k, i);
          if (s !== null && s >= from && s <= to) list.push(s);
        }
        result[k] = list;
      }
      return result;
    }
    return Object.freeze({ clock, frame, windowFor, nearest, marks, bouts });
  }
  // Full-body day views also have stationary-bike intervals. At a
  // seek, compute crank angle from the bout clock, never frame count.
  // A missing cadence is a display assumption only. It must not enter
  // physiology, reference walking windows, or electrical channels.
  function body(run, seated = false) {
    const session = seated ? S.SitMotion.compile(run, true) : compile(run);
    const rides = run.events.filter((e) => e.kind === 'ergometer');
    if (!rides.length) return session;
    function frame(seconds, activity = false) {
      const out = session.frame(seconds, activity);
      const t = out.state.seconds;
      const e = rides.find((e) => t >= 60 * e.at && t < 60 * (e.at + e.duration));
      if (!e) return out;
      const rpm = e.rpm ?? 75;
      const turns = ((t - 60 * e.at) * rpm) / 60;
      const phase = 100 * (turns - Math.floor(turns));
      return {
        state: out.state,
        item: null,
        bout: null,
        channels: [],
        transition: null,
        posture: 'pedaling',
        pedal: { rpm, watts: e.amount, assumed: e.rpm == null },
        phase,
        pose: S.PedalRig.frame(phase),
      };
    }
    return Object.freeze({ ...session, frame });
  }
  S.LiveMotion = Object.freeze({ compile, body, ramp });
})(globalThis.HWMStudio);
