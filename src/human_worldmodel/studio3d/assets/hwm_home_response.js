/* A conditional visit at home. Timing is resolved from the body when the
 * prefix has actually finished. Preview times are never put in the queue. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    M = S.HomeMap,
    I = S.HomeIntent,
    L = S.ResponseLanguage,
    R = S.WorldResponse.monitor({ roomCO2: 500 });
  const check = (value, reason = 'homeRule') => {
    if (!value) throw new RangeError(reason);
  };
  const limit = 240;
  const duration = (job) => (job.visit || job.id === 'window' ? 0 : job.input.duration || 1);
  function advance(day, jobs, skip = -1) {
    let cursor = day;
    for (const [i, job] of jobs.entries()) {
      if (job.visit) {
        check(i === jobs.length - 1);
        break;
      }
      if (job.id === 'window') cursor = H.vent(cursor, job.input.opening);
      else if (i === skip || job.id === 'wait') {
        for (let left = duration(job); left > 0; left -= limit)
          cursor = H.wait(cursor, Math.min(limit, left));
      } else if (job.id === 'walk') cursor = H.stroll(cursor, job.input);
      else
        cursor = H.use(
          cursor,
          M.station(job.id)[0],
          job.id,
          job.input.fromPot ? S.HomeHob.compareInput(jobs, i, skip) : job.input,
        );
    }
    return cursor;
  }
  // Evaluate close to day end too. Leave a minute for the first response.
  // Waiting is awake at the current position with the current environment.
  function horizon(day) {
    check(day.at < 1440, 'time');
    const span = Math.min(limit, 1439 - day.at);
    try {
      return { cursor: day, future: span ? H.wait(day, span) : day };
    } catch (err) {
      if (err.message !== 'count') throw err;
      // A full event log might still have room to extend an existing
      // exposure. Limit the chart to the longest representable wait.
      let lo = 0,
        hi = span,
        future = day;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        try {
          future = H.wait(day, mid);
          lo = mid;
        } catch (e) {
          if (e.message !== 'count') throw e;
          hi = mid;
        }
      }
      return { cursor: day, future };
    }
  }
  function observe({ cursor, future, until = future.at }, gate) {
    const watcher = R.watch(gate, cursor.at);
    for (let i = cursor.at; i <= until; i++) if (watcher.step(i, H.value(future, gate.metric, i))) break;
    return watcher.report();
  }
  function prepare(day, before, after) {
    check(!before.some((j) => j.visit) && before.length + after.length < 24, 'homeRule');
    const chosen = before.findLastIndex((j) => j.input.kind !== 'rest' && j.id !== 'window');
    const main = horizon(advance(day, before));
    const alternate = chosen === -1 ? null : horizon(advance(day, before, chosen));
    return { day, before, after, main, alternate, chosen };
  }
  // The observation window is the activity itself, [start, end).
  // Arrival can change both the body's history and the original plate key.
  const canStop = (e) =>
    e?.duration > 1 && ['meal', 'water', 'coffee', 'ergometer', 'stress', 'dishes'].includes(e.kind);
  function active(day, job) {
    const { input } = job;
    check(canStop(input), 'homeStop');
    const future = advance(day, [job]);
    return { cursor: day, future, until: future.at - 1 };
  }
  function during(day, before, after = []) {
    const chosen = before.length - 1;
    check(chosen >= 0 && !before.some((j) => j.visit) && before.length + after.length <= 24, 'homeStop');
    const cursor = advance(day, before.slice(0, chosen));
    const main = active(cursor, before[chosen]);
    const alternate = { cursor, future: advance(cursor, [before[chosen]], 0), until: main.until };
    return { day, before, after, main, alternate, chosen, during: true };
  }
  // Only the time already spent is kept, at the full offer's delivery
  // rate. Rebind references to unfinished food after moving the threshold.
  function partial(main, elapsed) {
    return H.until(main.cursor, main.future.log.at(-1), elapsed);
  }
  function interrupt(main, hit, after) {
    check(hit, 'homeStopMiss');
    const delay = hit.minute - main.cursor.at;
    check(delay > 0, 'homeStopEarly');
    let day = partial(main, delay);
    const row = day.log.at(-1);
    const input = row.resumeAt === undefined ? row.action : { ...row.action, resumeAt: row.resumeAt };
    const remaining = after.map((job) => {
      const visit = job.reference ? { ...job, ...I.resumeJob(day, job.reference) } : job;
      day = advance(day, [visit]);
      return visit;
    });
    return { delay, input, remaining, end: day.at };
  }
  function resolveStop(day, job, after) {
    const main = active(day, job);
    const { hit } = observe(main, job.stopAt);
    return interrupt(main, hit, after);
  }
  function evaluateStop(context, gate, a, b) {
    const { main, before, after, alternate } = context;
    const result = { context, alternate, gate, a, b, delay: null, end: null, jobs: [], rows: [] };
    if (!a.hit || a.hit.minute === main.cursor.at) return result;
    const { delay, input, remaining, end } = interrupt(main, a.hit, after);
    const head = before.slice(0, -1),
      last = before.at(-1);
    // Leave the proposed duration intact in the queue. Only a fresh
    // observation at the destination can turn it into an actual portion.
    const jobs = [...head, { ...last, stopAt: gate }, ...after];
    const rows = [...head, { ...last, input }, ...remaining];
    return { ...result, delay, end, jobs, rows, input };
  }
  function stopPlan(day, job) {
    const context = during(day, [job]);
    const { cursor, future, until } = context.main;
    const primary = {
      meal: 'gut',
      water: 'bladder',
      coffee: 'caffeine',
      ergometer: 'hr',
      stress: 'hr',
      dishes: 'hr',
    }[job.input.kind];
    const middle = cursor.at + Math.ceil((until - cursor.at) / 2);
    // Seed the editor with an attainable example from this person's
    // preview. The monitor subsequently sees only the selected threshold.
    for (const metric of [primary, 'energy']) {
      const start = H.value(future, metric, cursor.at);
      const value = H.value(future, metric, middle);
      const level = Number(value.toFixed(2));
      if (Math.abs(start - level) < 0.001) continue;
      const result = evaluate(context, { metric, op: level > start ? 'ge' : 'le', level });
      if (result.delay !== null) return result;
    }
    return evaluate(context, { metric: primary, op: 'ge', level: R.channels[primary] });
  }
  // A room comparison has the same occupant, activity and starting
  // concentration. Only vary the opening for the prospective wait.
  const contrasts = new WeakMap();
  function comparison({ main, alternate, during }, metric) {
    if (during || metric !== 'roomCO2') return alternate;
    const day = main.cursor;
    if (!contrasts.has(main)) contrasts.set(main, horizon(H.vent(day, day.opening ? 0 : 100)));
    return contrasts.get(main);
  }
  // Validate the whole suffix against the clock, body and active exposure.
  // Nothing starts when the requested state is unreachable in the preview.
  function evaluate(context, spec) {
    const gate = R.checkGate(spec);
    const { before, after, main } = context;
    const alternate = comparison(context, gate.metric);
    const a = observe(main, gate),
      b = alternate ? observe(alternate, gate) : null;
    if (context.during) return evaluateStop(context, gate, a, b);
    const delay = a.hit ? a.hit.minute - main.cursor.at : null;
    const jobs = [...before, { id: 'wait', gate }, ...after];
    const rows = before.slice();
    let end = null;
    if (delay !== null) {
      if (delay > 0) rows.push({ id: 'wait', input: { kind: 'rest', duration: delay } });
      rows.push(...after);
      const ready = delay > 0 ? H.wait(main.cursor, delay) : main.cursor;
      end = advance(ready, after).at;
    }
    return { context, alternate, gate, a, b, delay, end, jobs, rows };
  }
  const windowJob = (opening) => ({ id: 'window', input: { kind: 'window', opening } });
  function ventPlan(day, room) {
    const cursor = H.vent(room, day.opening, room.maxAch, room.ambient, room.cadr);
    const before = room.opening === day.opening ? [] : [windowJob(room.opening)];
    const context = prepare(cursor, before, [windowJob(room.opening ? 0 : 100)]);
    const { future } = context.main;
    const now = H.value(future, 'roomCO2', day.at);
    const later = H.value(future, 'roomCO2', Math.min(day.at + 30, future.at));
    // Start with an editable example partway along the 30-minute curve.
    // A weak opening may not lower CO2. Keep an unreachable target visible.
    const reducing = room.opening !== 0;
    const delta = reducing ? now - later : later - now;
    const level = delta > 1 ? Math.round((now + later) / 2) : Math.round(now) + (reducing ? -1 : 1);
    return evaluate(context, { metric: 'roomCO2', op: reducing ? 'le' : 'ge', level });
  }
  // Check again *after* travel. This accounts for completed 75 m walking
  // intervals, while preserving the prefix already written in the diary.
  function resolve(day, gate, after) {
    const { hit } = observe(horizon(day), gate);
    check(hit, 'homeMiss');
    const delay = hit.minute - day.at;
    advance(delay ? H.wait(day, delay) : day, after);
    return { delay, hit };
  }
  // Bind an explicit interruption to the last action, never to an
  // earlier dose or to an upcoming activity in the response.
  function stopRequest(text, job) {
    if (job?.input.kind === 'dishes') {
      text = text
        .replace(/^(?:설거지(?:를)?\s*)?(?:그만하고|그만해|중단하고|중단|멈추고|멈춰)(?=$|[ ,.!?])/u, '멈춰')
        .replace(/^stop\s+(?:washing|doing)\s+(?:the\s+)?(?:dishes|plates)\b/iu, 'stop');
    }
    const any = /^(?:멈춰|멈추고|중단하고|멈추기|중단|stop(?=\s+(?:and|then)\b|[.!?, ]*$))(?=$|[\s,.!?])/iu;
    const bare = any.test(text);
    const command = bare
      ? {
          text: text
            .replace(any, '')
            .replace(/^[\s,.!?]+/, '')
            .replace(/^(?:그리고|and(?: then)?|then)\s+/iu, ''),
        }
      : S.WorldSession.response(text);
    if (!bare && !command.channel) return null;
    const e = job?.input;
    check(canStop(e), 'homeStop');
    if (!bare) {
      const match =
        command.kind === e.kind || !command.kind || (command.kind === 'cycle' && e.kind === 'ergometer');
      check(match && command.channel === S.WorldSession.interruptible(e), 'homeStop');
    }
    return command.text.trim();
  }
  async function read(text, day, analyze, wipes = false) {
    // A subjective sensation has no measured threshold here. Do not
    // turn a conditional request into an unconditional visit.
    check(
      !/(?:고프|마려우|졸리|피곤하|배부르|목(?:이)?\s*마르)면|(?:배고플|목마를|졸릴|마려울)\s*때/iu.test(text),
      'homeFeeling',
    );
    if (!L.matches(text)) return I.read(text, day, analyze, false, false, wipes);
    const rule = L.read(text, R.checkGate);
    check(!rule.animate);
    // Reuse the whole-body guard on relative actions. No additional
    // predicates, clock times, medication requests or negated actions.
    L.guardAction(rule.text);
    const prefix = rule.base ? await I.read(rule.base, day, analyze) : { jobs: [] };
    check(prefix.jobs && !prefix.jobs.some((j) => j.visit));
    const windowMentioned =
      prefix.jobs.findLast((job) => job.id === 'window' || job.pickup === 'fridge' || job.id === 'fridge')?.id ===
      'window';
    const following = stopRequest(rule.text, prefix.jobs.at(-1));
    const stop = following === null ? null : during(day, prefix.jobs);
    // Temporarily expose the largest possible unfinished plate to parse
    // later references. Execution and preview rebind to the actual cut.
    const base = stop ? partial(stop.main, 1) : advance(day, prefix.jobs);
    const next =
      following === ''
        ? { jobs: [] }
        : await I.read(following ?? rule.text, base, analyze, windowMentioned, !!stop);
    const after = next.id ? [{ id: next.id, visit: true }] : next.jobs;
    check(after);
    check(prefix.jobs.length + after.length <= 24);
    const context = stop ? { ...stop, after } : prepare(day, prefix.jobs, after);
    const condition = evaluate(context, rule.gate);
    return { condition, jobs: condition.jobs, suggested: !!(prefix.suggested || next.suggested) };
  }
  S.HomeResponse = Object.freeze({
    channels: R.channels,
    prepare,
    comparison,
    evaluate,
    windowJob,
    ventPlan,
    resolve,
    during,
    canStop,
    stopPlan,
    resolveStop,
    read,
    duration,
  });
})(globalThis);
