/* Reversible preview of one proposed future. Build visits on private
 * ledgers. Clip seconds, metres walked and body minutes are separate
 * coordinates. Neither sampling nor moving the camera changes the day. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    F = S.HomeFootsteps;
  const unit = (x) => Math.max(0, Math.min(1, x));
  // A walking minute can be completed partway through a spatial leg.
  // Invert the actual acceleration ramps rather than interpolating metres.
  function crossing(guide, pending) {
    if (!H.completedStride(pending + guide.span)) return Infinity;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (!H.completedStride(F.sample(guide, mid).guide.d + pending)) lo = mid;
      else hi = mid;
    }
    return hi;
  }
  function reason(job) {
    if (job.visit) return 'visit';
    const { kind, pot, resumeAt } = job.input;
    if (kind === 'cook') return pot.dish === 'water' ? 'kettle' : 'cook';
    if (kind === 'meal') return resumeAt === undefined ? 'meal' : 'leftover';
    if (kind === 'rest') return job.gate ? 'watch' : job.id === 'desk' ? 'desk' : 'rest';
    return (
      { ergometer: 'bike', void: 'bladder', dishes: 'tidy', water: 'drink', wash: 'hands' }[kind] || kind
    );
  }
  function title(step, t) {
    if (step.job.id === 'walk') return S.HomeView.walkName(step.job.input.area, t);
    if (step.reason === 'visit') return S.HomeView.place(step.job.id, t);
    const names = {
      meal: ['식사', 'Meal'],
      leftover: ['이어 먹기', 'Finish plate'],
      kettle: ['물 끓이기', 'Boil water'],
      rest: ['휴식', 'Rest'],
      watch: ['조건 기다리기', 'Wait for signal'],
      desk: ['책상에서 일하기', 'Desk work'],
      coffee: ['커피', 'Coffee'],
      stress: ['긴장', 'Stress'],
      asleep: ['수면', 'Sleep'],
      window: ['창문 조절', 'Window'],
    };
    const pair = names[step.reason];
    return pair ? t(...pair) : S.HomeTasksView.title(step.reason, t);
  }
  // Resolve a signal at the actual arrival minute, using the same functions
  // as dispatch. A cancelled or incomplete command never becomes a new dose.
  function schedule(day, p, queue) {
    const proposed = queue.shift();
    let { job } = proposed;
    if (job.gate) {
      const { delay } = S.HomeResponse.resolve(
        day,
        job.gate,
        queue.map((x) => x.job),
      );
      if (!delay) return null;
      job = { ...job, input: { kind: 'rest', duration: delay } };
    }
    const paths = [];
    if (job.id === 'balcony' && day.opening < S.HomeMap.balcony.min) throw new RangeError('balconyNarrow');
    const strolling = job.id === 'walk';
    const path = strolling
      ? S.HomeMap.stroll(
          p,
          job.input.area,
          job.input.duration * H.strideMinute,
          day.opening,
          job.input.points,
        )
      : S.HomeLiving.route(p, job, paths);
    if (strolling) paths.push(...path.paths);
    const arrival = strolling
      ? H.evaluate(H.stage(day, path, job))
      : path.legs.reduce((d, m, i) => H.walk(d, m, path.outdoor?.[i]), day);
    if (job.stopAt) {
      const { input, remaining } = S.HomeResponse.resolveStop(
        arrival,
        job,
        queue.map((x) => x.job),
      );
      job = { ...job, input };
      queue.splice(0, queue.length, ...remaining.map((job) => ({ job })));
    }
    const instant = strolling || job.visit || job.id === 'window';
    const result =
      strolling || job.visit
        ? arrival
        : instant
          ? H.vent(arrival, job.input.opening)
          : H.evaluate(H.stage(arrival, { legs: [], position: path.position }, job));
    const step = {
      job,
      reason: proposed.reason || reason(job),
      at: strolling ? day.at : arrival.at,
      end: result.at,
      metres: result.metres - day.metres,
    };
    if (job.input?.fromPot) step.temp = S.HomeHob.state(arrival).temp;
    if (
      proposed.end !== undefined &&
      (step.at !== proposed.at || step.end !== proposed.end || Math.abs(step.metres - proposed.metres) > 1e-5)
    )
      throw new RangeError('taskMiss');
    return { job, step, path, paths, instant, result };
  }
  function build(start, player, visits) {
    const clips = [],
      stops = [];
    let day = start,
      seconds = 0,
      breaths = 0,
      beats = 0;
    let p = player.p.slice(),
      heading = player.heading,
      phase = player.phase;
    const base = start.metres;
    const queue = visits.slice();
    while (queue.length) {
      const nextStep = schedule(day, p, queue);
      if (!nextStep) continue;
      const { job, step, path, paths, result, instant } = nextStep;
      let cfg, clock;
      const stop = { step, index: stops.length, begin: seconds, points: [p], metres: day.metres - base };
      stops.push(stop);
      const strolling = job.id === 'walk';
      if (strolling) stop.ticks = [seconds];
      let target = strolling ? null : job.pickup || job.id,
        carrying = false;
      function add(kind, duration, data = {}) {
        const at = day.at;
        const clip = {
          kind,
          stop,
          target,
          carrying,
          p,
          heading,
          phase,
          before: day,
          day,
          at,
          metres: day.metres - base,
          start: seconds,
          finish: seconds + duration,
          duration,
          breaths,
          beats,
          ...data,
        };
        const count = kind === 'action' ? cfg.kept : 0;
        const period = kind === 'action' ? clock.seconds : duration;
        const timeline = kind === 'action' ? clock.timeline : null;
        const until = kind === 'action' ? clock.end : 1;
        function track(k) {
          const rates = clip.day.run.data[k];
          const fn = S.HomeBreath.track(rates, at, count, period, timeline);
          if (!Number.isFinite(data.cross))
            return (f) =>
              fn(f, at + Math.min(count, Math.floor(count * (timeline ? timeline.read(f) : f) + 1e-8))).turns;
          return (f) =>
            ((Math.min(f, data.cross) * rates[at] + Math.max(0, f - data.cross) * rates[at + 1]) * period) /
            60;
        }
        clip.breath = track('breaths');
        clip.pulse = track('hr');
        breaths += clip.breath(until);
        beats += clip.pulse(until);
        seconds = clip.finish;
        clips.push(clip);
        return clip;
      }
      function turn(to) {
        const pose = { heading, pivot: null };
        if (F.face(pose, to, 0)) add('pivot', pose.pivot.count * pose.pivot.seconds, { to });
        heading = to;
      }
      for (const [i, line] of paths.entries()) {
        const guide = F.prepare(p, line, phase);
        if (guide) {
          turn(F.course(guide, 0));
          const cross = crossing(guide, day.pending);
          const outdoor = path.outdoor?.[i];
          const next = H.walk(day, path.legs[i], outdoor);
          const stride = add('walk', F.duration(guide), {
            guide,
            cross,
            day: next,
            ...(outdoor ? { outdoor } : {}),
          });
          if (strolling && Number.isFinite(cross)) {
            // Seek just to the right of the boundary, even when the
            // foot lands exactly at the end of this leg.
            stop.ticks.push(Math.min(stride.finish, stride.start + cross * stride.duration + 1e-9));
          }
          phase = F.sample(guide, 1).phase;
          heading = F.course(guide, guide.span);
          p = line.at(-1);
          day = next;
          stop.points.push(...line);
        }
        if (!strolling) turn(S.HomePlayer.aim({ p }, target)[0]);
        if (i === 0 && job.pickup) {
          target = job.id;
          carrying = true;
        }
      }
      carrying = false;
      if (day.at !== (strolling ? step.end : step.at)) throw new RangeError('taskMiss');
      let action;
      if (instant) {
        const hold = strolling ? 0.22 : job.visit ? 1.5 : S.HomeReach.duration(day.opening, result.opening);
        action = add('look', hold, { day: result, opening: day.opening });
      } else {
        cfg = S.HomeClip.config(result, result.log.at(-1));
        if (cfg.id === 'sofa' || cfg.bath || cfg.transfer) cfg.facing = heading;
        clock = S.HomeClip.clock(cfg);
        action = add('action', clock.seconds * clock.end, { day: result, cfg, clock });
      }
      stop.arrive = action.start;
      stop.finish = action.finish;
      stop.p = p;
      stop.action = action;
      day = result;
    }
    if (!clips.length) throw new RangeError('taskEmpty');
    // Size a route map for the entire path. Opening the sash is still a
    // timed event, even if a later leg needs floor outside the room.
    const deck = stops.some((stop) => stop.points.some(S.HomeMap.passage));
    return { clips, stops, day, start, seconds, metres: day.metres - base, deck };
  }
  function sceneAt(track, where) {
    const seconds = Math.max(0, Math.min(where, track.seconds));
    const clip = track.clips.find((v) => seconds < v.finish) ?? track.clips.at(-1);
    const f = seconds === clip.finish ? 1 : unit((seconds - clip.start) / clip.duration);
    return sampleClip(clip, f, seconds);
  }
  // Stay on the clip that supplied a minute even at a walk crossing
  // exactly on its last frame. The next clip may already be a new pose.
  function sampleClip(clip, f, seconds = clip.start + f * clip.duration) {
    const { day, kind, stop, carrying } = clip;
    const elapsed = seconds - clip.start;
    const pose = {
      p: clip.p,
      heading: clip.heading,
      phase: clip.phase,
      walking: false,
      path: [],
      pivot: null,
      guide: null,
    };
    let metres = clip.metres,
      action = null,
      at = clip.at,
      clock = 0,
      phase = f;
    if (kind === 'walk') {
      Object.assign(pose, F.sample(clip.guide, f));
      metres += pose.guide.d;
      if (f >= clip.cross) at++;
    } else if (kind === 'pivot') F.face(pose, clip.to, elapsed);
    else if (kind === 'action') {
      phase = f * clip.clock.end;
      clock = clip.clock.timeline?.read(phase) ?? phase;
      at += Math.min(clip.cfg.kept, Math.floor(clip.cfg.kept * clock + 1e-8));
      action = { ...clip.cfg, phase };
    }
    const shown = { ...day, at };
    if (action?.bath && at === clip.at)
      shown.drain = S.HomeBath.reading(clip.cfg, phase, clip.clock.seated.times);
    const data = day.run.data;
    const dishes = H.dishQueue(day, at);
    const plates = H.leftovers(day, action ? clip.at : at);
    const leftover = plates.length ? S.HomeServing.waiting(plates.at(-1)) : null;
    const trayInput = carrying ? stop.step.job.input : null;
    const motion = S.HomeBreath.read(data, at, {
      elapsed: seconds,
      turns: clip.breaths + clip.breath(phase),
    });
    const scene = {
      ...pose,
      action,
      minute: shown.start + at,
      shown,
      data,
      at,
      opening: day.opening,
      temperature: day.temperature,
      humidity: day.humidity,
      air: day.air,
      target: action ? null : clip.target,
      zoom: 1,
      bob: 0,
      yaw: pose.heading,
      pitch: -0.16,
      plan: true,
      follow: false,
      dishes,
      leftover,
      motion,
      weatherTime: seconds,
      tray: trayInput?.items.map((v) => v.id),
      trayPlate: trayInput ? S.HomeServing.plan(trayInput) : undefined,
      pot: carrying ? null : S.HomeHob.state(day, at),
    };
    if (action) S.HomeClip.objects(scene, phase);
    if (kind === 'look' && !stop.step.job.visit && stop.step.job.id !== 'walk') {
      scene.reach = S.HomeReach.frame(clip.opening, day.opening, elapsed);
      scene.opening = scene.reach.opening;
    }
    return { scene, clip, metres, seconds, clock, phase, at, beats: clip.beats + clip.pulse(phase) };
  }

  // Locate the requested minute inside a non-linear drink or bite.
  // After an instantaneous event, prefer its own reading over the preceding
  // action's final frame. The initial pose is still accessible at zero.
  function seek(track, minute) {
    if (minute <= track.start.at) return 0;
    if (minute >= track.day.at) return track.seconds;
    for (const s of track.stops) {
      const {
        action: a,
        step: { at, end },
      } = s;
      if (s.ticks && minute >= at && minute < end) {
        const v = minute - at,
          i = Math.floor(v);
        return s.ticks[i] + (s.ticks[i + 1] - s.ticks[i]) * (v - i);
      }
      if (minute === at) return s.arrive;
      if (minute < at) return s.begin;
      if (minute >= end) continue;
      const f = (minute - at) / (end - at);
      return a.start + a.clock.seconds * (a.clock.timeline?.seek(f) ?? f);
    }
    return track.seconds;
  }
  function section(sample, ledger, mode, frame, orbit) {
    const {
      scene: {
        shown: { run },
        motion,
      },
      at,
      beats,
    } = sample;
    const { mass, renal } = ledger;
    const total = mass.consumed[at];
    return {
      ...S.HomeSectionView.neutral(),
      mode,
      ...orbit,
      frame,
      hit: null,
      ...S.HomeSection.sample(run.data, at, motion, beats),
      // The minute ledger records a completed void at its start.
      // The seated pose can still be partway through that same sample.
      volume: sample.scene.shown.drain?.left ?? renal.volume[at],
      transit: total > 0 ? [mass.stomach[at] / total, mass.intestine[at] / total] : [0, 0],
    };
  }
  S.HomeJourney = Object.freeze({ build, sceneAt, sampleClip, seek, section, title });
})(globalThis);
