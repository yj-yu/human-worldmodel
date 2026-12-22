/* Map a pair of existing trajectories to one display clock. Frames do
 * not step the solver. State is read at m, events on [m,m+1), and
 * cadence from the solver's bin closing that very interval. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    W = S.WorldStride,
    R = S.WorldReach;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  function lane(run, markers) {
    const { events, n } = run;
    const rows = Array.from({ length: n + 1 }, () => ({ feeds: [], conditions: [] }));
    for (const e of events) {
      const shape = R.shapeOf(e);
      markers.add(e.at);
      if (shape) {
        const gesture = S.ReachRig.pathFor(shape);
        let progress = 0;
        for (let m = e.at; m < n; m++) {
          const fraction = e.offer && m >= e.at + e.duration ? 0 : D.intakeRate(D.offered(e), m, 1);
          if (fraction < 1e-4) break;
          const feed = { event: e, shape, start: progress, fraction, seconds: gesture.seconds };
          const r = rows[m];
          r.feeds.push(feed);
          if (!r.feed || r.feed.event.at < e.at) r.feed = feed;
          progress += fraction;
        }
      } else if (e.kind !== 'void') {
        for (let m = e.at; m < Math.min(n, e.at + (e.duration || 1)); m++) {
          const r = rows[m];
          if (D.events[e.kind].exercise) r.exercise = e;
          else r.conditions.push(e);
        }
      }
    }
    for (const sample of run.samples) rows[sample.at].sample = sample;
    let seated = false;
    for (let m = 0; m <= n; m++) {
      const r = rows[m];
      if (r.exercise) {
        seated = false;
        r.move = W.motionAt([r.exercise], m + 1);
      } else if (r.feed) seated = true;
      // Stay seated after the last bite until movement resumes.
      r.seated = seated;
      if (m && rows[m - 1].exercise !== r.exercise) markers.add(m);
      if (m && rows[m - 1].feed?.event !== r.feed?.event) markers.add(m);
    }
    return { run, rows };
  }
  function dwell(row, m) {
    // Slow down at an action's onset, without looking ahead for a stop.
    // A brief sip or a void must still be inspectable in a day-long run.
    let seconds = 0;
    if (row.exercise) {
      const cadence = row.move && (row.move.rpm || row.cadence);
      const cycle = cadence ? (row.move.rpm ? 60 : 120) / cadence : 1;
      seconds = m === row.exercise.at ? Math.max(1.25, cycle) : 0.19;
    } else if (row.feed) seconds = Math.max(0.085, row.feed.fraction * row.feed.seconds);
    if (row.feeds.some((f) => f.event.at === m)) seconds = Math.max(seconds, 0.4);
    if (row.conditions.some((e) => e.at === m)) seconds = Math.max(seconds, 0.9);
    return row.sample ? Math.max(seconds, 3.6) : seconds;
  }
  function compile(current, base = null) {
    const n = current.n;
    if (base && base.n !== n) throw new RangeError('horizon');
    const marks = new Set([0, n]);
    const right = lane(current, marks),
      left = base ? lane(base, marks) : null;
    const lanes = left ? [left, right] : [right];
    const time = new Float64Array(n + 2);
    let idle = 0;
    for (let m = 0; m <= n; m++) {
      let delay = 0;
      for (const { run, rows } of lanes) {
        const r = rows[m];
        if (r.move) {
          const cadence = r.move.rpm || run.data.stepRate[m + 1];
          if (!(cadence > 0)) r.move = null;
          else {
            r.cadence = cadence;
            const last = rows[m - 1];
            r.phase = last?.move === r.move ? last.nextPhase : 3;
          }
        }
        delay = Math.max(delay, dwell(r, m));
      }
      // Consecutive quiet minutes gradually accelerate to 40 min/s.
      idle = delay ? 0 : idle + 1;
      delay = Math.max(delay, m === n ? 0.25 : 1 / Math.min(40, 6 + idle * 0.72));
      time[m + 1] = time[m] + delay;
      for (const { rows } of lanes) {
        const r = rows[m];
        if (r.move)
          r.nextPhase = W.advance(r.phase, { cadence: r.cadence, group: { riding: !!r.move.rpm } }, delay);
      }
    }
    return {
      n,
      current: right,
      reference: left,
      seconds: time[n + 1],
      time,
      marks: [...marks].sort((a, b) => a - b),
    };
  }
  function at(track, minute, fraction = 0) {
    const m = clip(Math.round(minute), 0, track.n);
    return track.time[m] + (track.time[m + 1] - track.time[m]) * clip(fraction, 0, 1);
  }
  function frame(track, seconds) {
    const elapsed = clip(seconds, 0, track.seconds),
      { time } = track;
    let m = 0,
      hi = track.n + 1;
    while (hi > m + 1) {
      const mid = (m + hi) >> 1;
      if (time[mid] <= elapsed) m = mid;
      else hi = mid;
    }
    const offset = elapsed - time[m],
      fraction = offset / (time[m + 1] - time[m]);
    function side(l) {
      if (!l) return null;
      const r = l.rows[m];
      let phase = null;
      if (r.move) {
        // Allocate fitted pose functions only for frames actually shown.
        r.stride ??= W.sample(l.run, m + 1);
        phase = W.advance(r.phase, r.stride, offset);
      } else if (!r.exercise && r.feed) phase = clip(r.feed.start + r.feed.fraction * fraction, 0, 1);
      return { row: r, phase };
    }
    return { minute: m, elapsed, fraction, current: side(track.current), reference: side(track.reference) };
  }
  function pose(side) {
    if (!side) return null;
    const { row: r, phase } = side;
    if (r.move) return S.ReachRig.walk(W.makePose(r.stride, phase));
    if (!r.seated) return null;
    return r.feed ? S.ReachRig.frame(r.feed.shape, phase) : S.ReachRig.neutral();
  }
  S.ActionTrack = Object.freeze({ compile, at, frame, pose });
})(globalThis);
