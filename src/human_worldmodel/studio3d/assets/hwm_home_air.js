/* One well-mixed room. Only the occupant's modelled oxygen uptake enters
 * this balance. It never feeds an invented CO2 dose into the body. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const [x, z, u, v] = S.HomeMap.extent;
  const volume = (u - x) * (v - z) * 2.72;
  const outside = 420,
    start = 460,
    background = 0.5,
    rq = 0.85;
  const exchange = ({ opening, maxAch }) => background + ((maxAch - background) * opening) / 100;
  // Assume STPD oxygen, a fixed respiratory quotient and equal pressure
  // indoors and at the reference state. Return room litres per minute.
  function source(oxygen, mass, temperature) {
    return (((oxygen * mass * rq) / 1000) * (temperature + 273.15)) / 273.15;
  }
  // One minute. Solve dC/dt = (ACH/60) (outside-C) + 1000 Q(t)/V.
  // Q varies linearly between the two oxygen samples. The limits at zero
  // flow also give the exact closed-box balance, useful for verification.
  function step(ppm, first, last, ach, duration = 1) {
    const k = (ach / 60) * duration;
    const removed = -Math.expm1(-k);
    const mean = k ? removed / k : 1;
    const ramp = k < 1e-5 ? 0.5 - k / 6 + (k * k) / 24 : (1 - mean) / k;
    return (
      ppm + (outside - ppm) * removed + ((first * mean + (last - first) * ramp) * 1000 * duration) / volume
    );
  }
  function rate(day, at, room) {
    // One occupant. While outside, ventilation of the room continues
    // but the exhaled source is no longer in this control volume.
    return S.HomeDay.outdoorsAtStart(room)
      ? 0
      : source(day.run.data.oxygen[at], day.person.mass, room.temperature);
  }
  // A new simulation run owns a new history. A setting changed at the
  // current boundary cannot change the air already accumulated there.
  const cache = new WeakMap();
  function history(day) {
    const run = day.run;
    if (cache.has(run)) return cache.get(run);
    const ppm = new Float64Array(run.n + 1);
    ppm[day.entry.at] = start;
    for (const row of day.log) {
      const ach = exchange(row);
      if (row.outdoorWalk) {
        // The room continues ventilating through every partial interval.
        // During the outdoor parts there is no indoor breathing source.
        const q = (i) => source(run.data.oxygen[i], day.person.mass, row.temperature);
        const first = q(row.at),
          delta = q(row.end) - first;
        let level = ppm[row.at];
        for (const { from, to, outside } of S.HomeDay.airSlices(row)) {
          level = step(
            level,
            outside ? 0 : first + delta * from,
            outside ? 0 : first + delta * to,
            ach,
            to - from,
          );
        }
        ppm[row.end] = level;
        continue;
      }
      let q = rate(day, row.at, row);
      for (let t = row.at; t < row.end; t++) {
        const next = rate(day, t + 1, row);
        ppm[t + 1] = step(ppm[t], q, next, ach);
        q = next;
      }
    }
    cache.set(run, ppm);
    return ppm;
  }
  function concentration(day, at = day.at) {
    if (!Number.isInteger(at) || at < day.entry.at || at > day.at) return null;
    return history(day)[at];
  }
  function read(day, at = day.at, room = null) {
    const ppm = concentration(day, at);
    if (ppm === null) return null;
    // A visit owns its left boundary. The final boundary reflects any
    // adjustment just made, even before the next visit is recorded.
    room ??= at === day.at ? day : (day.log.find((row) => row.at <= at && at < row.end) ?? day);
    return { ppm, litres: rate(day, at, room), ach: exchange(room), opening: room.opening };
  }
  function project(day, room = day, minutes = 30) {
    // Future samples after the last committed visit describe quiet recovery.
    const n = Math.min(minutes, day.run.n - day.at);
    const values = [history(day)[day.at]];
    const ach = exchange(room);
    let q = rate(day, day.at, room);
    for (let i = 1; i <= n; i++) {
      const next = rate(day, day.at + i, room);
      values.push(step(values.at(-1), q, next, ach));
      q = next;
    }
    return values;
  }
  const columns = ['room_co2_ppm', 'co2_source_l_min', 'window_open_pct', 'air_changes_per_hour'];
  function fields(day, t, row) {
    const a = read(day, t, row);
    return a ? [a.ppm.toFixed(4), a.litres.toFixed(6), a.opening, a.ach.toFixed(4)] : columns.map(() => '');
  }
  S.HomeAir = Object.freeze({
    volume,
    outside,
    start,
    background,
    rq,
    exchange,
    source,
    step,
    concentration,
    read,
    project,
    columns,
    fields,
  });
})(globalThis);
