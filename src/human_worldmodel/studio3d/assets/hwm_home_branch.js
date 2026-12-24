/* A choice inside a route. The common past contains only completed minutes,
 * but preserves the exact walking distance and the identity of every plate.
 * Each continuation owns its own future. Comparison waits are never jobs. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    J = S.HomeJourney;
  const check = (yes, why = 'homeBranch') => {
    if (!yes) throw new RangeError(why);
  };
  const actor = ({ p, heading, phase }) => ({ p: p.slice(), heading, phase });
  function checkpoint(frame) {
    const { clip, at, scene } = frame;
    let day = clip.before;
    if (clip.kind === 'walk') {
      day = H.walk(day, scene.guide.d, H.walkSlice(clip.outdoor, 0, scene.guide.d));
    } else if (clip.kind === 'action') {
      if (at === clip.day.at) day = clip.day;
      else if (at > day.at) day = H.until(day, clip.day.log.at(-1), at - day.at);
    } else if (clip.kind === 'look' && frame.phase === 1) day = clip.day;
    check(day.at === at, 'time');
    return { day, player: actor(scene), elapsed: at - clip.at, kind: clip.kind, carrying: clip.carrying };
  }
  function waitSteps(minutes, id = 'wait') {
    const list = [];
    for (let n = minutes; n > 0; n -= 240)
      list.push({ job: { id, input: { kind: 'rest', duration: Math.min(240, n) } } });
    return list;
  }
  function pauseBefore(day, p, job, at) {
    // A timed walk starts from the exact pose where this branch was
    // made. A trip to the sofa would change its route and clock.
    if (job.id === 'walk') {
      check(at >= day.at, 'branchLate');
      return waitSteps(at - day.at);
    }
    const travel = (...legs) => Math.floor(legs.reduce((n, m) => n + m, day.pending) / H.strideMinute);
    const direct = S.HomeLiving.route(p, job);
    const gap = at - day.at - travel(...direct.legs);
    check(gap >= 0, 'branchLate');
    if (!gap) return [];
    // A quiet pause is seated whenever the extra distance to and
    // from the sofa does not take up the last available minute.
    const seat = S.HomeLiving.route(p, { id: 'sofa' });
    const leave = S.HomeLiving.route(seat.position, job);
    const length = at - day.at - travel(...seat.legs, ...leave.legs);
    return length > 0 ? waitSteps(length, 'sofa') : waitSteps(gap);
  }
  // Retain the original end and station. The extension exists only to
  // read both traces on the same local clock with explicit awake rest.
  function continuation(track, until) {
    if (track.day.at === until) return { track, day: track.day, rest: null };
    const final = J.sceneAt(track, track.seconds);
    const rest = J.build(track.day, actor(final.scene), waitSteps(until - track.day.at));
    return { track, day: rest.day, rest };
  }
  function align(a, b) {
    const start = b.start.at,
      end = Math.max(a.day.at, b.day.at);
    check(a.start.start === b.start.start && start >= a.start.at && start <= a.day.at && end > start, 'time');
    const pair = [a, b].map((track) => continuation(track, end));
    const voids = [
      ...new Set(
        pair.flatMap(({ day }) => day.run.samples.map((s) => s.at).filter((t) => t >= start && t <= end)),
      ),
    ].sort((x, y) => x - y);
    return { start, end, pair, voids };
  }
  async function autoplay(day, p, plan, progress) {
    const steps = [];
    let previous;
    while (day.at < plan.end) {
      await progress(day.at, plan.end);
      const next = S.HomeLiving.decide(day, p, plan, previous);
      if (!next) break;
      const { best } = next;
      const move = S.HomeLiving.visit(day, p, best.job);
      const immediate = best.job.id === 'window' && previous?.job.id !== 'window';
      check((move.day.at > day.at || immediate) && move.day.at === best.end, 'taskMiss');
      steps.push({ job: best.job });
      day = move.day;
      p = move.position;
      previous = best;
    }
    return steps;
  }
  // A reference to A is a time constraint on the last void, never a
  // copied sample. Recompute the walk and wait before evaluating B.
  function appointment(original, point, text) {
    const same = /(?:같은|동일한)\s*(?:시각|시간)|\bsame time\b/iu;
    if (!same.test(text)) return { text };
    const target = original.day.run.samples.filter((s) => s.at >= point.day.at);
    check(target.length === 1, 'branchReference');
    const suffix =
      /(?:(?:a(?:와|랑|하고)?\s*)?(?:같은|동일한)\s*(?:시각|시간)(?:에)?\s*(?:소변(?:을)?(?:\s*(?:보기|봐|보자))?|배뇨(?:하기)?|쉬(?:를)?\s*하기)|\b(?:pee|void|urinate) at the same time(?: as (?:a|the original(?: plan)?))?)[\s.!?]*$/iu;
    const match = suffix.exec(text);
    check(match && !same.test(text.slice(0, match.index)), 'branchReference');
    return {
      text: text.slice(0, match.index) + (/[가-힣]/u.test(match[0]) ? '배뇨' : 'void'),
      at: target[0].at,
    };
  }
  async function project(original, point, text, { weather, analyze, progress = () => {} }) {
    const { day: base, player } = point;
    check(text.trim().length > 0 && text.length <= 480);
    const match = appointment(original, point, text.trim());
    const request = await S.HomeCommand.read(match.text, { ...weather, day: base }, analyze);
    const { setup, condition } = request;
    const delayed = !!(setup?.minutes || setup?.rebased);
    // A leading clock normally starts a fresh day or advances an open
    // one. Keep the chosen past and represent the delay as visible jobs.
    if (delayed) {
      check(
        request.jobs?.length &&
          !condition &&
          match.at == null &&
          ['temperature', 'air', 'humidity'].every((k) => base[k] === setup.day[k]) &&
          setup.lights === weather.lights &&
          setup.sky === weather.sky,
        'branchClock',
      );
    }
    const day = delayed ? base : (setup?.day ?? base);
    const atmosphere = setup ? { ...weather, lights: setup.lights, sky: setup.sky } : weather;
    const tasks = S.HomeTasks;
    let plan = null,
      steps;
    if (request.overnight) {
      const N = S.HomeOvernight;
      plan = N.start(day, request.overnight);
      steps = N.visits(N.forecast(day, player.p, plan));
    } else if (request.tasks) {
      plan = tasks.start(day, { minutes: Math.min(55, 1440 - day.at), ...request.tasks });
      const schedule = tasks.search(day, player.p, plan);
      check(schedule.ok, schedule.reason === 'count' ? 'count' : 'taskMiss');
      steps = schedule.selected.steps;
    } else if (request.living) {
      plan = S.HomeLiving.start(day, { minutes: Math.min(60, 1440 - day.at), ...request.living });
      steps = await autoplay(day, player.p, plan, progress);
    } else {
      check(!condition || condition.jobs.length, condition?.context.during ? 'homeStopMiss' : 'homeRule');
      steps = request.jobs?.map((job) => ({ job }));
    }
    check(steps?.length);
    if (delayed) {
      const lead = setup.minutes || (setup.day.start - base.start + 1440) % 1440;
      const prefix = pauseBefore(day, player.p, steps[0].job, day.at + lead);
      steps = [...prefix, ...steps];
    }
    let future = J.build(day, player, steps);
    if (match.at != null) {
      const visit = future.stops.at(-1);
      const last = visit.step;
      check(!plan && !condition && last.job.input?.kind === 'void', 'branchReference');
      if (match.at !== last.at) {
        const from = future.clips.find((c) => c.stop === visit).before;
        const pause = pauseBefore(from, visit.points[0], last.job, match.at);
        steps = [...steps.slice(0, -1), ...pause, steps.at(-1)];
        future = J.build(day, player, steps);
      }
      check(future.stops.at(-1).step.at === match.at, 'branchLate');
    }
    check(future.day.at > base.at);
    const result = align(original, future);
    return {
      ...result,
      point,
      appointment: match.at,
      weather: [weather, atmosphere],
      plan,
      steps,
      suggested: !!request.suggested,
    };
  }
  function sample(side, at) {
    const waiting = !!side.rest && at >= side.track.day.at;
    const track = waiting ? side.rest : side.track;
    check(track && at >= track.start.at && at <= track.day.at, 'time');
    // At a shared boundary the active interval owns the signal. A stride
    // crossing 75 m has its own metabolic load even before the next visit.
    const active = track.clips.find((c) => c.at === at && (c.kind === 'action' || Number.isFinite(c.cross)));
    const when =
      active?.kind === 'walk' ? active.start + (active.duration * active.cross) / 2 : active?.start;
    const frame = J.sceneAt(track, when ?? J.seek(track, at));
    return { frame, track, waiting };
  }
  const metrics = Object.freeze({
    ...S.Dynamics.metrics,
    roomCO2: ['ppm', 0],
    roomPM: ['µg/m³', 2],
    inspiredPM: ['µg', 3],
  });
  function curve(result, key) {
    check(Object.hasOwn(metrics, key), 'metric');
    const { start, end, pair } = result;
    const rows = Array.from({ length: end - start + 1 }, (_, i) => {
      const at = start + i;
      const [a, b] = pair.map((side) => H.value(side.day, key, at));
      return { at, a, b, delta: b - a };
    });
    const max = rows.reduce((p, x) => (Math.abs(x.delta) > Math.abs(p.delta) ? x : p));
    return { rows, max };
  }
  function urine(side, at) {
    return side.day.run.samples.find((s) => s.at === at);
  }
  // Only numerical observations and controlled vocabulary. Missing samples
  // and empty bowls stay empty. No prompt or personal fields are retained.
  function csv(result) {
    const keys = Object.keys(metrics);
    const names = keys.map((k) => k + '_' + metrics[k][0].replaceAll('/', '_per_'));
    const extra = [
      'location',
      'activity',
      'after_plan',
      'void_ml',
      'void_glucose_mg',
      'void_glucose_mg_dl',
      'void_glucose_percent_w_v',
      'bowl_remaining_g',
      'bowl_temperature_c',
    ];
    const labels = ['a', 'b'];
    const lines = [
      [
        'simulated_minute',
        'local_time',
        'since_choice_min',
        ...labels.flatMap((label) => extra.map((k) => label + '_' + k)),
        ...names.flatMap((k) => ['a_', 'b_', 'b_minus_a_'].map((p) => p + k)),
      ].join(','),
    ];
    const { start, end, pair } = result;
    for (let t = start; t <= end; t++) {
      const notes = pair.flatMap((side) => {
        const { day } = side;
        const row = day.log.find((r) => r.at <= t && t < r.end);
        const u = urine(side, t);
        const bowl = S.HomeHob.onTable(day, t);
        return [
          row?.id,
          row ? (row.action?.kind ?? 'rest') : '',
          Number(!!side.rest && t >= side.track.day.at),
          u?.ml,
          u?.mg,
          u?.mgDl,
          u?.weightVolumePct,
          bowl?.remaining,
          bowl?.remaining ? bowl.temp : '',
        ];
      });
      const v = keys.flatMap((k) => {
        const [a, b] = pair.map((s) => H.value(s.day, k, t));
        return [a, b, b - a].map((x) => x.toFixed(5));
      });
      lines.push([t, S.WorldView.clock(pair[0].day.start + t), t - start, ...notes, ...v].join(','));
    }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeBranch = Object.freeze({ checkpoint, project, align, sample, metrics, curve, urine, csv });
})(globalThis);
