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
  function initial({ person = {}, events = [], at = 0, start = 480 } = {}) {
    // Keep food and water already in transit. Stop activities and exposures
    // at the doorway, discarding future plans. A fresh visit passes no events.
    const past = S.WorldSession.reset({ person, start, events, at, n: 1440 })
      .branch(at, { replace: true })
      .schedule();
    const { person: profile, events: history } = past;
    const day = { person: profile, events: history, start, at, temperature: 22, metres: 0, pending: 0, log: [] };
    return { ...day, run: solve(day) };
  }
  function climate(day, value) {
    check(Number.isFinite(value) && value >= 20 && value <= 36, 'heat');
    return { ...day, temperature: value };
  }
  function commit(day, id, minutes, action, place = null) {
    const { temperature, at } = day,
      end = at + minutes;
    check(Number.isInteger(minutes) && minutes > 0 && end <= 1440, 'time');
    const events = day.events.slice();
    if (action) append(events, action);
    // A neutral room is the solver's own default. Heat is an exposure for
    // the actual time spent here, never a post-hoc scaling of pulse or sweat.
    if (temperature !== 22) append(events, D.makeEvent('heat', at, { amount: temperature, duration: minutes }));
    const next = { ...day, events, at: end },
      run = solve(next);
    const log = [...day.log, { id, at, end, action, place, temperature }];
    return { ...next, run, events: run.events, log };
  }
  function use(day, point, id, input) {
    check(M.reachable(point, id), 'distance');
    const { kind } = input;
    check(M.stations[id][3].includes(kind), 'location');
    const action = kind === 'rest' ? null : D.makeEvent(kind, day.at, input);
    const dt = kind === 'rest' ? input.duration : action.duration || 1;
    if (kind === 'rest') check(dt <= 240, 'duration');
    return commit(day, id, dt, action, point.slice());
  }
  function wait(day, minutes) {
    check(minutes <= 240, 'duration');
    return commit(day, 'wait', minutes, null);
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
    const action = D.makeEvent('walk', day.at, { amount: speed * 3.6, duration: 1 });
    return { ...commit(moved, 'walk', 1, action), pending: pending - strideMinute };
  }
  function value(day, key, t = day.at) {
    return day.run.data[key][t];
  }
  S.HomeDay = Object.freeze({ initial, climate, use, wait, walk, value, speed, strideMinute });
})(globalThis);
