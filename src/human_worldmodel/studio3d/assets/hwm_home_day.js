/* A free day shares the whole-body solver. A visit is a transaction at
 * its actual place and time. No destination contains a physiological trace. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    M = S.HomeMap;
  const check = (ok, reason) => {
    if (!ok) throw new RangeError(reason);
  };
  const speed = 1.25,
    strideMinute = speed * 60;
  const sameLane = (a, b) =>
    a.kind === b.kind &&
    a.at + a.duration === b.at &&
    a.amount === b.amount &&
    a.grade === b.grade &&
    a.air === b.air &&
    a.humidity === b.humidity &&
    a.levelCost === b.levelCost;
  function append(events, event) {
    if (['walk', 'heat'].includes(event.kind)) {
      const i = events.findLastIndex((e) => sameLane(e, event));
      if (i >= 0 && events[i].duration + event.duration <= D.maxDuration(event.kind)) {
        events[i] = { ...events[i], duration: events[i].duration + event.duration };
        return;
      }
    }
    events.push(event);
  }
  function solve({ person, events, start, at }) {
    return D.plan(
      person,
      events,
      Math.min(1440, Math.max(at + 120, ...events.map((e) => e.at + (e.duration || 1)))),
      start,
    );
  }
  // The clock can start late in someone's waking day. Advance Process S
  // only. No meals, activity or fluid exposure are invented for the gap.
  function fresh(person, start, wake = null, hours = 8) {
    check(Number.isInteger(start) && start >= 0 && start < 1440, 'time');
    check(wake === null || (Number.isInteger(wake) && wake >= 0 && wake < 1440), 'wakeTime');
    const awake = wake === null ? 0 : (start - wake + 1440) % 1440;
    const events = awake || hours !== 8 ? [D.makeEvent('sleep', 0, { amount: hours, awake })] : [];
    return { person, start, events };
  }
  function initial({ person = {}, events = [], at = 0, start = 480 } = {}) {
    // Keep food and water already in transit. Stop sleep, activities and exposures
    // at the doorway, discarding future plans. A fresh visit passes no events.
    const past = S.WorldSession.reset({ person, start, events, at, n: 1440 })
      .branch(at, { replace: true })
      .schedule();
    const { person: profile, events: history } = past;
    const day = {
      entry: { at, events: history },
      person: profile,
      events: history,
      start,
      at,
      temperature: 22,
      metres: 0,
      pending: 0,
      log: [],
    };
    return { ...day, run: solve(day) };
  }
  function climate(day, value) {
    check(Number.isFinite(value) && value >= 20 && value <= 36, 'heat');
    return { ...day, temperature: value };
  }
  function record(day, id, minutes, action, place = null) {
    const { temperature, at } = day,
      end = at + minutes;
    check(Number.isInteger(minutes) && minutes > 0 && end <= 1440, 'time');
    const events = day.events.slice();
    if (action) append(events, action);
    // Temperature is an exposure during the time spent in the room.
    if (temperature !== 22) {
      // A long bedtime can cross the per-event climate limit.
      const cap = D.maxDuration('heat');
      for (let i = 0; i < minutes; i += cap)
        append(events, D.makeEvent('heat', at + i, { amount: temperature, duration: Math.min(cap, minutes - i) }));
    }
    check(events.length <= D.maxEvents, 'count');
    const log = [...day.log, { id, at, end, action, place, temperature }];
    return { ...day, events, at: end, log };
  }
  function finish(day) {
    const run = solve(day);
    return { ...day, run, events: run.events };
  }
  function visit(day, point, id, input) {
    check(M.reachable(point, id), 'distance');
    const { kind } = input;
    check(M.stations[id][3].includes(kind), 'location');
    const action = kind === 'rest' ? null : D.makeEvent(kind, day.at, input);
    const dt = kind === 'rest' ? input.duration : action.duration || 1;
    if (kind === 'rest') check(dt <= 240, 'duration');
    return record(day, id, dt, action, point.slice());
  }
  function rest(day, minutes) {
    check(minutes <= 240, 'duration');
    return record(day, 'wait', minutes, null);
  }
  function walkMinute(day) {
    const action = D.makeEvent('walk', day.at, { amount: speed * 3.6, duration: 1 });
    return record(day, 'walk', 1, action);
  }
  function use(day, point, id, input) {
    return finish(visit(day, point, id, input));
  }
  function wait(day, minutes) {
    return finish(rest(day, minutes));
  }
  // Count actual path length, excluding blocked motion and camera rotation.
  // Accumulate sub-minute fragments across the visit, never rounding a short
  // trip up to a full exercise event. The clock is turn-based, including rest.
  function walk(day, length) {
    check(Number.isFinite(length) && length >= 0 && length <= strideMinute, 'distance');
    const pending = day.pending + length,
      metres = day.metres + length;
    const moved = { ...day, metres, pending };
    if (pending < strideMinute) return moved;
    return finish({ ...walkMinute(moved), pending: pending - strideMinute });
  }
  // Re-run the same time, dose and location rules without solving all
  // 1,440 minutes for each individual step. No results are read from disk.
  function replay({ entry, person, start, visits, pending, metres, temperature }) {
    const checkPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
    const ok = (v) => check(v, 'homeFile');
    ok(Array.isArray(visits) && visits.length <= 1440);
    let day = initial({ person, start, at: entry.at, events: entry.events });
    let walks = 0;
    for (const row of visits) {
      ok(Array.isArray(row) && row.length === 5);
      const [id, duration, room, point, action] = row;
      ok(typeof id === 'string' && Number.isInteger(duration));
      day = climate(day, room);
      if (id === 'walk') {
        day = walkMinute(day);
        walks++;
      } else if (id === 'wait') day = rest(day, duration);
      else {
        ok(checkPoint(point) && Object.hasOwn(M.stations, id));
        day = visit(day, point, id, action ?? { kind: 'rest', duration });
      }
      const current = day.log.at(-1);
      ok(
        current.end - current.at === duration &&
          JSON.stringify(current.action) === JSON.stringify(action) &&
          JSON.stringify(current.place) === JSON.stringify(point),
      );
    }
    ok(Number.isFinite(pending) && pending >= 0 && pending < strideMinute);
    ok(Number.isFinite(metres) && metres >= 0 && Math.abs(metres - walks * strideMinute - pending) < 1e-5);
    return finish({ ...climate(day, temperature), metres, pending });
  }
  // At a visit's final boundary the next action may already have changed
  // an instantaneous signal (for example, a void). Restore the schedule
  // through this visit only. The player stays at the current location.
  function through(day, index) {
    check(Number.isInteger(index) && index >= 0 && index < day.log.length, 'location');
    const { entry, person, start } = day;
    let result = initial({ person, start, ...entry });
    for (let i = 0; i <= index; i++) {
      const { id, at, end, temperature, action, place } = day.log[i];
      result = record(climate(result, temperature), id, end - at, action, place);
      if (id === 'walk') result.metres += strideMinute;
    }
    return finish(result);
  }
  // Only whole elapsed minutes may enter the day. Preserve the offered
  // portion so the first minutes of delivery have identical rates even
  // when a partial recipe does not round-trip through the food table.
  function until(day, row, minutes) {
    const { id, at, end, temperature, place, action } = row;
    check(
      at === day.at &&
        temperature === day.temperature &&
        Number.isInteger(minutes) &&
        minutes > 0 &&
        minutes < end - at,
      'duration',
    );
    if (id === 'wait') return wait(day, minutes);
    if (!action) return use(day, place, id, { kind: 'rest', duration: minutes });
    const intake = ['meal', 'water', 'coffee'].includes(action.kind);
    const input = intake ? D.serve(action, minutes) : { ...action, duration: minutes };
    return use(day, place, id, input);
  }
  function value(day, key, t = day.at) {
    return day.run.data[key][t];
  }
  S.HomeDay = Object.freeze({
    fresh,
    initial,
    climate,
    use,
    wait,
    walk,
    replay,
    through,
    until,
    value,
    speed,
    strideMinute,
  });
})(globalThis);
