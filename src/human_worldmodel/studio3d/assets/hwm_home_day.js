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
  function solve({ person, events, start, at }, lookahead = 120) {
    return D.plan(
      person,
      events,
      Math.min(1440, Math.max(at + lookahead, ...events.map((e) => e.at + (e.duration || 1)))),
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
  // The outdoor boundary is either a constant in µg/m³ or the start
  // date of one complete two-day Seoul observation sequence.
  const defaultOutdoor = 15;
  const hasParticles = (x) => x.ambient !== defaultOutdoor || x.cadr !== 0 || x.entry?.pm !== undefined;
  function initial({ person = {}, events = [], at = 0, start = 480, pm } = {}) {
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
      humidity: normalHumidity,
      air: normalAir,
      opening: 0,
      maxAch: 3,
      ambient: defaultOutdoor,
      cadr: 0,
      metres: 0,
      pending: 0,
      log: [],
    };
    const first = { ...day, run: solve(day) };
    return pm === undefined ? first : S.HomeParticles.prime(first, pm);
  }
  // Preserve the whole-body defaults (including their implicit encoding).
  const normalHumidity = D.climate.humidity.value;
  const normalAir = D.climate.air.value;
  const nonstandardAir = ({ humidity, air }) => humidity !== normalHumidity || air !== normalAir;
  const exposed = (d) => d.temperature !== 22 || nonstandardAir(d);
  function climate(day, value, humidity = day.humidity, air = day.air) {
    check(Number.isFinite(value) && value >= 20 && value <= 36, 'heat');
    // The same parameter bounds apply when receiving a saved visit.
    for (const [name, reading] of Object.entries({ humidity, air })) {
      const { min, max } = D.climate[name];
      check(Number.isFinite(reading) && reading >= min && reading <= max, name);
    }
    return { ...day, temperature: value, humidity, air };
  }
  // The recirculating fan sets air speed at the person. Outdoor air
  // exchange has its own controls and never overwrites that speed.
  function vent(day, opening, maxAch = day.maxAch, ambient = day.ambient, cadr = day.cadr) {
    check(Number.isInteger(opening) && opening >= 0 && opening <= 100, 'window');
    check(Number.isFinite(maxAch) && Number.isInteger(maxAch * 2) && maxAch >= 1 && maxAch <= 10, 'window');
    check(
      (Number.isInteger(ambient) && ambient >= 0 && ambient <= 500) ||
        (typeof ambient === 'string' && Object.hasOwn(S.HomeOutdoor ?? {}, ambient)),
      'homeDust',
    );
    check(Number.isInteger(cadr) && cadr >= 0 && cadr <= 600, 'homeCadr');
    return { ...day, opening, maxAch, ambient, cadr };
  }
  function exposure({ temperature, humidity, air }, at, duration) {
    return D.makeEvent('heat', at, {
      amount: temperature,
      duration,
      ...(humidity !== normalHumidity ? { humidity } : {}),
      ...(air !== normalAir ? { air } : {}),
    });
  }
  // A change of secretion law belongs to the person and requires an
  // explicit re-solve. No weather is backfilled into prior minutes.
  function sleepModel(day, enabled, hr = day.person.hr) {
    check(typeof enabled === 'boolean', 'sleepPulse');
    if (!!day.person.sleepPulse === enabled && hr === day.person.hr) return day;
    const person = D.personOf({ ...day.person, sleepPulse: enabled, hr });
    return finish({ ...day, person });
  }
  function insulinClock(day, fixed) {
    check(typeof fixed === 'boolean', 'fixedInsulinClock');
    if (!!day.person.fixedInsulinClock === fixed) return day;
    return finish({ ...day, person: D.personOf({ ...day.person, fixedInsulinClock: fixed }) });
  }
  function sweatModel(day, useHeat) {
    check(typeof useHeat === 'boolean', 'thermalSweat');
    if (!!day.person.thermalSweat === useHeat) return day;
    return finish({ ...day, person: D.personOf({ ...day.person, thermalSweat: useHeat }) });
  }
  // Compare the two heat flows without committing either a rest or an
  // exercise session. Air movement here has no directional wind loading.
  function cooling(room, effort = null) {
    const events = [exposure(room, 0, 1)];
    if (effort) {
      check(D.events[effort.kind]?.exercise, 'location');
      events.push(D.makeEvent(effort.kind, 0, { ...effort, duration: 1 }));
    }
    return D.thermalAt({ person: room.person, n: 1, events }, 0);
  }
  // The diary is the only inventory. The first interrupted table visit owns
  // one plate. Later visits spend whole minutes of that exact recipe at the
  // original rate. Tick zero is a valid key and identical orders stay distinct.
  function leftovers(day, throughMinute = day.at) {
    const plates = new Map();
    for (const row of day.log) {
      if (row.end > throughMinute) break;
      if (row.id !== 'table' || row.action?.kind !== 'meal') continue;
      const dt = row.end - row.at;
      if (row.resumeAt !== undefined) {
        const plate = plates.get(row.resumeAt);
        check(plate && dt <= plate.left, 'homeLeftover');
        plate.eaten += dt;
        plate.left -= dt;
        plates.delete(plate.at);
        if (plate.left) plates.set(plate.at, plate);
      } else if (row.action.offer?.items?.length) {
        const source = D.offered(row.action);
        plates.set(row.at, { at: row.at, source, eaten: dt, left: source.duration - dt });
      }
    }
    return [...plates.values()];
  }
  // One used plate per finished meal at the table. A resumed
  // serving keeps its original identity. Three minutes per plate
  // is a game setting, independent of the metabolic demand.
  const minutesPerPlate = 3;
  function dishQueue(day, throughMinute = day.at) {
    const eaten = new Map(),
      queue = [];
    for (const row of day.log) {
      if (row.at >= throughMinute) break;
      const dt = Math.min(row.end, throughMinute) - row.at;
      if (row.action?.kind === 'dishes') {
        // Clear the oldest plate first. Excess work cannot pay for a
        // meal that has not happened yet.
        let remaining = dt;
        while (remaining > 0 && queue.length) {
          const plate = queue[0];
          const done = Math.min(remaining, plate.left);
          plate.left -= done;
          remaining -= done;
          if (!plate.left) queue.shift();
        }
        continue;
      }
      if (row.id !== 'table' || row.action?.kind !== 'meal' || row.end > throughMinute) continue;
      const key = row.resumeAt ?? row.at;
      const done = dt + (eaten.get(key) ?? 0);
      eaten.set(key, done);
      const original = D.offered(row.action);
      if (done !== (original.duration ?? 1)) continue;
      // Do not turn a glass into a plate. Generic meals still use a place setting.
      const solid = original.items?.find((item) => !['milk', 'juice', 'cola'].includes(item.id));
      if (!original.items?.length || solid)
        queue.push({ at: key, food: solid?.id ?? 'mixed', left: minutesPerPlate });
    }
    return queue;
  }
  function sinkLoad(day, throughMinute = day.at) {
    const queue = dishQueue(day, throughMinute);
    return { count: queue.length, minutes: queue.reduce((n, p) => n + p.left, 0) };
  }
  // Match the solver's rows in event order, which may differ from clock
  // order on entry. Only checked diary links combine separate intakes.
  function mealGroups(day, throughMinute = day.at) {
    const links = new Map();
    for (const row of day.log) {
      if (row.resumeAt !== undefined) links.set(row.at, row.resumeAt);
    }
    const groups = [],
      byStart = new Map();
    day.events
      .filter((e) => e.kind === 'meal')
      .forEach((e, i) => {
        if (e.at > throughMinute) return;
        const origin = links.get(e.at);
        let group = byStart.get(origin);
        if (origin === undefined) {
          group = { at: e.at, indices: [], amount: 0, fat: 0, protein: 0 };
          byStart.set(e.at, group);
          groups.push(group);
        }
        check(group, 'homeLeftover');
        group.indices.push(i);
        group.amount += e.amount;
        group.fat += e.fat ?? 0;
        group.protein += e.protein ?? 0;
      });
    return groups;
  }
  function resume(day, at, minutes) {
    const plate = leftovers(day).find((p) => p.at === at);
    check(plate, 'homeLeftover');
    const dt = minutes === undefined ? plate.left : minutes;
    check(Number.isInteger(dt) && dt > 0 && dt <= plate.left, 'homeLeftover');
    return { ...D.serve(plate.source, dt), at: day.at, resumeAt: at };
  }
  function record(day, id, minutes, action, place = null, resumeAt) {
    const { temperature, humidity, air, opening, maxAch, ambient, cadr, at } = day,
      end = at + minutes;
    check(Number.isInteger(minutes) && minutes > 0 && end <= 1440, 'time');
    const events = day.events.slice();
    if (action) append(events, action);
    // Apply the room only to time actually spent under these settings.
    if (exposed(day)) {
      // A long bedtime can cross the per-event climate limit.
      const cap = D.maxDuration('heat');
      for (let i = 0; i < minutes; i += cap) append(events, exposure(day, at + i, Math.min(cap, minutes - i)));
    }
    check(events.length <= D.maxEvents, 'count');
    const row = { id, at, end, action, place, temperature, humidity, air, opening, maxAch, ambient, cadr };
    if (resumeAt !== undefined) row.resumeAt = resumeAt;
    const log = [...day.log, row];
    return { ...day, events, at: end, log };
  }
  function finish(day, lookahead) {
    const run = solve(day, lookahead);
    return { ...day, run, events: run.events };
  }
  function visit(day, point, id, input) {
    check(M.reachable(point, id, day.opening), 'distance');
    const { kind } = input;
    check(M.station(id)[3].includes(kind), 'location');
    const action = kind === 'rest' ? null : D.makeEvent(kind, day.at, input);
    const dt = kind === 'rest' ? input.duration : action.duration || 1;
    if (kind === 'rest') check(dt <= 240, 'duration');
    if (input.resumeAt !== undefined) {
      check(id === 'table' && kind === 'meal', 'homeLeftover');
      const expected = D.makeEvent(kind, day.at, resume(day, input.resumeAt, dt));
      check(JSON.stringify(expected) === JSON.stringify(action), 'homeLeftover');
    }
    const appliance = kind === 'cook' || input.fromPot !== undefined;
    const logged = appliance ? S.HomeHob.visit(day, input, action) : action;
    const next = record(day, id, dt, action, point.slice(), input.resumeAt);
    if (appliance) next.log.at(-1).action = logged;
    return next;
  }
  function rest(day, minutes, place = null) {
    if (place && M.outside(place)) return visit(day, place, 'balcony', { kind: 'rest', duration: minutes });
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
  function wait(day, minutes, place = null) {
    return finish(rest(day, minutes, place));
  }
  // Count actual path length, excluding blocked motion and camera rotation.
  // Accumulate sub-minute fragments across the visit, never rounding a short
  // trip up to a full exercise event. The clock is turn-based, including rest.
  function distance(day, length) {
    check(Number.isFinite(length) && length >= 0 && length <= strideMinute, 'distance');
    const pending = day.pending + length,
      metres = day.metres + length;
    const moved = { ...day, metres, pending };
    if (pending < strideMinute) return moved;
    return { ...walkMinute(moved), pending: pending - strideMinute };
  }
  function walk(day, length) {
    const next = distance(day, length);
    return next.at === day.at ? next : finish(next);
  }
  // The planner reads the body only once, after travelling, acting and
  // (optionally) resting to a common horizon. Record each segment with
  // the same room, clock and serving rules used for manual actions.
  function extend(day, { legs, position }, { id, input }) {
    let next = day;
    for (const metres of legs) next = distance(next, metres);
    if (id === 'wait') next = rest(next, input.duration, position);
    else if (id === 'window') next = vent(next, input.opening);
    else next = visit(next, position, id, input);
    return next;
  }
  // A branch can accrue several physical stops before evaluating the
  // body once. Never expose yesterday's readings on a future agenda.
  const stage = (day, route, job) => ({ ...extend(day, route, job), run: undefined });
  const evaluate = (agenda) => finish(agenda, 0);
  function prepare(day, route, job, horizon = null) {
    const { position } = route;
    let next = extend(day, route, job);
    const end = next.at;
    if (horizon !== null) {
      check(Number.isInteger(horizon) && end <= horizon, 'time');
      if (end < horizon) next = rest(next, horizon - end, position);
      // Catch overlap and other schedule constraints before any body solve.
      D.check(next.events);
    }
    // Keep the future agenda separate from the current simulation. The
    // readings become available only on an explicit call to evaluate().
    const { events, at, log, opening, metres } = next;
    function evaluate() {
      if (horizon !== null) return finish(next, 0);
      return end === day.at ? next : finish(next);
    }
    return { end, position, agenda: { events, at, log, opening, metres }, evaluate };
  }
  function project(...args) {
    const { end, position, evaluate } = prepare(...args);
    return { day: evaluate(), end, position };
  }
  // Re-run the same time, dose and location rules without solving all
  // 1,440 minutes for each individual step. No results are read from disk.
  function replay({
    entry,
    person,
    start,
    visits,
    pending,
    metres,
    temperature,
    humidity = normalHumidity,
    air = normalAir,
    opening = 0,
    maxAch = 3,
    ambient = defaultOutdoor,
    cadr = 0,
  }) {
    const checkPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
    const ok = (v) => check(v, 'homeFile');
    ok(Array.isArray(visits) && visits.length <= 1440);
    let day = initial({ person, start, at: entry.at, events: entry.events, pm: entry.pm });
    let walks = 0;
    for (const row of visits) {
      ok(Array.isArray(row) && [5, 7, 9, 10, 11, 12].includes(row.length));
      const [
        id,
        duration,
        room,
        point,
        action,
        rh = normalHumidity,
        velocity = normalAir,
        gap = 0,
        limit = 3,
      ] = row;
      // Version 8 inserts two required fields before the optional reference.
      const dust = row.length >= 11;
      const [outdoor, cleanAir] = dust ? [row[9], row[10]] : [defaultOutdoor, 0];
      const resumeAt = row[dust ? 11 : 9];
      ok(typeof id === 'string' && Number.isInteger(duration));
      if (resumeAt !== undefined) ok(id === 'table' && action?.kind === 'meal' && Number.isInteger(resumeAt));
      day = vent(climate(day, room, rh, velocity), gap, limit, outdoor, cleanAir);
      if (id === 'walk') {
        day = walkMinute(day);
        walks++;
      } else if (id === 'wait') day = rest(day, duration);
      else {
        ok(checkPoint(point) && M.station(id));
        day = visit(day, point, id, action ? { ...action, resumeAt } : { kind: 'rest', duration });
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
    return finish({
      ...vent(climate(day, temperature, humidity, air), opening, maxAch, ambient, cadr),
      metres,
      pending,
    });
  }
  // At a visit's final boundary the next action may already have changed
  // an instantaneous signal (for example, a void). Restore the schedule
  // through this visit only. The player stays at the current location.
  function through(day, index) {
    check(Number.isInteger(index) && index >= 0 && index < day.log.length, 'location');
    const { entry, person, start } = day;
    let result = initial({ person, start, ...entry });
    for (let i = 0; i <= index; i++) {
      const { id, at, end, temperature, humidity, air, action, place, opening, maxAch, ambient, cadr } =
        day.log[i];
      const room = vent(climate(result, temperature, humidity, air), opening, maxAch, ambient, cadr);
      result = record(room, id, end - at, action, place, day.log[i].resumeAt);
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
        row.humidity === day.humidity &&
        row.air === day.air &&
        row.opening === day.opening &&
        row.maxAch === day.maxAch &&
        row.ambient === day.ambient &&
        row.cadr === day.cadr &&
        Number.isInteger(minutes) &&
        minutes > 0 &&
        minutes < end - at,
      'duration',
    );
    if (id === 'wait') return wait(day, minutes);
    if (!action) return use(day, place, id, { kind: 'rest', duration: minutes });
    const intake = ['meal', 'water', 'coffee'].includes(action.kind);
    const input = intake ? D.serve(action, minutes) : { ...action, duration: minutes };
    return use(day, place, id, {
      ...input,
      ...(action.fromPot ? { fromPot: true } : {}),
      resumeAt: row.resumeAt,
    });
  }
  function value(day, key, t = day.at) {
    if (key === 'roomPM' || key === 'inspiredPM') {
      const reading = S.HomeParticles.read(day, t);
      return reading ? reading[key === 'roomPM' ? 'indoor' : 'inspired'] : null;
    }
    if (key === 'roomCO2') return S.HomeAir.concentration(day, t);
    return day.run.data[key][t];
  }
  S.HomeDay = Object.freeze({
    fresh,
    initial,
    climate,
    vent,
    defaultOutdoor,
    hasParticles,
    exposed,
    nonstandardAir,
    cooling,
    insulinClock,
    sweatModel,
    sleepModel,
    use,
    wait,
    walk,
    prepare,
    stage,
    evaluate,
    project,
    replay,
    through,
    leftovers,
    sinkLoad,
    dishQueue,
    minutesPerPlate,
    mealGroups,
    resume,
    until,
    value,
    speed,
    strideMinute,
  });
})(globalThis);
