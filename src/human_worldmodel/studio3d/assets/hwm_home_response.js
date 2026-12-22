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
        for (let left = duration(job); left > 0; left -= limit) cursor = H.wait(cursor, Math.min(limit, left));
      } else cursor = H.use(cursor, M.stations[job.id][0], job.id, job.input);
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
  function observe({ cursor, future }, gate) {
    const watcher = R.watch(gate, cursor.at);
    for (let i = cursor.at; i <= future.at; i++) if (watcher.step(i, H.value(future, gate.metric, i))) break;
    return watcher.report();
  }
  function prepare(day, before, after) {
    check(!before.some((j) => j.visit) && before.length + after.length < 24, 'homeRule');
    const chosen = before.findLastIndex((j) => j.input.kind !== 'rest' && j.id !== 'window');
    const main = horizon(advance(day, before));
    const alternate = chosen === -1 ? null : horizon(advance(day, before, chosen));
    return { day, before, after, main, alternate, chosen };
  }
  // A room comparison has the same occupant, activity and starting
  // concentration. Only vary the opening for the prospective wait.
  const contrasts = new WeakMap();
  function comparison({ main, alternate }, metric) {
    if (metric !== 'roomCO2') return alternate;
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
    const cursor = H.vent(day, day.opening, room.maxAch);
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
  async function read(text, day, analyze) {
    // A subjective sensation has no measured threshold here. Do not
    // turn a conditional request into an unconditional visit.
    check(
      !/(?:고프|마려우|졸리|피곤하|배부르|목(?:이)?\s*마르)면|(?:배고플|목마를|졸릴|마려울)\s*때/iu.test(text),
      'homeFeeling',
    );
    if (!L.matches(text)) return I.read(text, day, analyze);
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
    const next = await I.read(rule.text, advance(day, prefix.jobs), analyze, windowMentioned);
    const after = next.id ? [{ id: next.id, visit: true }] : next.jobs;
    check(after);
    const context = prepare(day, prefix.jobs, after);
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
    read,
    duration,
  });
})(globalThis);
