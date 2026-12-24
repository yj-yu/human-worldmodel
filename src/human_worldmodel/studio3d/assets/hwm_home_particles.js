/* Outdoor-origin PM2.5, µg/m³. One well-mixed box shares the actual
 * window history with CO2. The respiratory integral is an exposure proxy.
 * No removal by the body, regional deposition, uptake or disease model.
 * Assumptions and independent data checks in tools/evidence/ROOM_AIR.md.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.HomeAir;
  // Breen et al. (2019), eqs. 5–6. The fixed background flow enters
  // through the building envelope. Added sash air enters unattenuated.
  const penetration = 0.84,
    surface = 0.21,
    volume = A.volume;
  const initial = (S.HomeDay.defaultOutdoor * penetration * A.background) / (A.background + surface);
  function boundary(ambient, minute) {
    if (typeof ambient === 'number') return { outdoor: ambient, stations: null, date: null };
    const hour = Math.floor(minute / 60);
    const series = S.HomeOutdoor[ambient];
    if (!series || hour < 0 || hour >= 48) throw new RangeError('homeDust');
    const date = hour < 24 ? ambient : new Date(Date.parse(ambient) + 86400000).toISOString().slice(0, 10);
    return { outdoor: series.levels[hour], stations: series.stations[hour], date };
  }
  function rates(room) {
    const exchange = A.exchange(room);
    const supply = A.background * penetration + (exchange - A.background);
    const removal = exchange + surface + room.cadr / volume;
    // Time in minutes. These two moments integrate exp(-kt) and
    // t*exp(-kt) over [0,1]. The apartment has k >= .71 / 60.
    const k = removal / 60;
    const decayed = -Math.expm1(-k);
    const retained = 1 - decayed;
    const mean = decayed / k;
    const moment = (mean - retained) / k;
    return { exchange, supply, removal, decayed, mean, moment, clean: room.cadr / 60 };
  }
  function step(r, indoor, outdoor, ventilation, next) {
    const equilibrium = (outdoor * r.supply) / r.removal;
    const average = equilibrium + (indoor - equilibrium) * r.mean;
    const weighted = equilibrium * 0.5 + (indoor - equilibrium) * r.moment;
    // Linearly interpolate L/min between body samples, then convert L to m³.
    const inspired = (ventilation * (average - weighted) + next * weighted) / 1000;
    return {
      indoor: indoor + (equilibrium - indoor) * r.decayed,
      inspired,
      average,
      incoming: (r.supply * volume * outdoor) / 60,
      outgoing: (r.exchange * volume * average) / 60,
      surfaces: (surface * volume * average) / 60,
      filtered: r.clean * average,
    };
  }
  // The outdoor station series is held over a labelled hour. The
  // trapezoidal integral is therefore exact for linearly varying flow.
  const openAir = (outdoor, v0, v1) => outdoor * 0.0005 * (v0 + v1);
  // Integrate the room curve against a linear breathing rate over
  // the actual indoor pieces. The outdoor boundary is constant for
  // this minute. Only the visitor changes supply at each threshold.
  function walkDose(row, r, indoor, outdoor, v0, v1) {
    if (!row.outdoorWalk) {
      const roomMass = step(r, indoor, outdoor, v0, v1).inspired;
      return { roomAir: 0.5 * (v0 + v1), deckAir: 0, roomMass, deckMass: 0, deckTime: 0, inspired: roomMass };
    }
    const target = (outdoor * r.supply) / r.removal;
    const k = r.removal / 60;
    let roomMass = 0,
      deckMass = 0,
      roomAir = 0,
      deckAir = 0,
      deckTime = 0;
    for (const { from, to, outside } of S.HomeDay.airSlices(row)) {
      const a = v0 + (v1 - v0) * from,
        b = v0 + (v1 - v0) * to;
      const span = to - from;
      const amount = span * 0.5 * (a + b);
      if (outside) {
        deckTime += span;
        deckMass += (amount * outdoor) / 1000;
        deckAir += amount;
      } else {
        // Series limits keep submillimetre doorway crossings stable.
        const h = k * span;
        const m = h < 1e-4 ? 1 - h / 2 + (h * h) / 6 : -Math.expm1(-h) / h;
        const n = h < 1e-4 ? 0.5 - h / 3 + (h * h) / 8 : (m - Math.exp(-h)) / h;
        const delta = (indoor - target) * Math.exp(-k * from);
        const mean = target + delta * m,
          moment = target * 0.5 + delta * n;
        roomMass += (span * (a * (mean - moment) + b * moment)) / 1000;
        roomAir += amount;
      }
    }
    return { roomAir, deckAir, roomMass, deckMass, deckTime, inspired: roomMass + deckMass };
  }
  function walking(day, row) {
    if (row?.id !== 'walk') return null;
    const at = row.at,
      v = day.run.data.ventilation;
    const { indoor, outdoor } = read(day, at, row);
    return walkDose(row, rates(row), indoor, outdoor, v[at], v[at + 1]);
  }
  const walkColumns = [
    'walk_outdoor_m',
    'walk_outdoor_s',
    'walk_outdoor_air_l',
    'walk_indoor_air_l',
    'walk_outdoor_pm25_ug',
    'walk_indoor_pm25_ug',
    'pending_outdoor_m',
  ];
  function walkFields(day, t, row) {
    const w = walking(day, row);
    const values = w
      ? [
          S.HomeDay.outdoorMetres(row.outdoorWalk),
          60 * w.deckTime,
          w.deckAir,
          w.roomAir,
          w.deckMass,
          w.roomMass,
        ]
      : Array(6).fill('');
    values.push(t === day.at ? S.HomeDay.outdoorMetres(day.pendingOutdoor) : '');
    return values.map((x) => (x === '' ? '' : x.toFixed(8)));
  }
  // The room may precede the person. Retain the inputs of the earlier
  // interval, never an inhaled dose, a body state or a fitted trajectory.
  const invalid = () => {
    throw new RangeError('homeDust');
  };
  const canStart = (day) => !day.log.length && day.at === day.entry.at;
  function conditions(pm) {
    if (pm === undefined) return;
    if (!pm || typeof pm !== 'object' || Array.isArray(pm)) invalid();
    if (Object.hasOwn(pm, 'level')) {
      if (!Number.isInteger(pm.level * 10) || typeof pm.level !== 'number' || pm.level < 0 || pm.level > 500)
        invalid();
      return { level: pm.level };
    }
    const { ambient, opening } = pm;
    if (opening !== 0 && opening !== 100) invalid();
    if (
      typeof ambient === 'number'
        ? !Number.isInteger(ambient) || ambient < 0 || ambient > 500
        : typeof ambient !== 'string' || !Object.hasOwn(S.HomeOutdoor, ambient)
    )
      invalid();
    return { ambient, opening };
  }
  function prime(day, request) {
    if (!canStart(day)) invalid();
    const pm = conditions(request);
    if (JSON.stringify(pm) === JSON.stringify(day.entry.pm)) return day;
    const entry = { ...day.entry };
    if (pm === undefined) delete entry.pm;
    else entry.pm = pm;
    return { ...day, entry };
  }
  function earlier(series) {
    const date = new Date(Date.parse(series) - 86400000).toISOString().slice(0, 10);
    return Object.hasOwn(S.HomeOutdoor, date) ? date : null;
  }
  function prior(day) {
    const pm = day.entry.pm;
    if (pm === undefined) return { indoor: initial, minutes: 0, mode: 'default' };
    if (pm.level != null) return { indoor: pm.level, minutes: 0, mode: 'manual' };
    const { opening, ambient } = pm;
    const end = day.start + day.entry.at;
    // Use the preceding start only when the bundle actually contains
    // that complete pair. Never cycle a future hour into the past.
    const previous = typeof ambient === 'string' && end < 1440 ? earlier(ambient) : null;
    const minutes = typeof ambient === 'number' || previous ? 1440 : Math.min(end, 1440);
    const r = rates({ opening, maxAch: 3, cadr: 0 });
    let indoor = initial;
    for (let t = end - minutes; t < end; ) {
      const outside = t < 0 && previous ? boundary(previous, t + 1440) : boundary(ambient, t);
      const n = Math.min(end, 60 * (Math.floor(t / 60) + 1)) - t;
      const target = (outside.outdoor * r.supply) / r.removal;
      indoor += (target - indoor) * -Math.expm1((-r.removal * n) / 60);
      t += n;
    }
    return { indoor, minutes, mode: opening ? 'open' : 'closed', ambient };
  }
  // The day object may change its controls without advancing time.
  // Only completed, immutable visits contribute to this history.
  const histories = new WeakMap();
  function history(day) {
    const cached = histories.get(day.run);
    if (cached?.entry === day.entry) return cached.values;
    const values = [];
    let state = { indoor: prior(day).indoor, inspired: 0, filtered: 0 };
    values[day.entry.at] = state;
    for (const row of day.log) {
      const r = rates(row);
      const ventilation = day.run.data.ventilation;
      for (let at = row.at; at < row.end; at++) {
        const { outdoor } = boundary(row.ambient, day.start + at);
        const one = step(r, state.indoor, outdoor, ventilation[at], ventilation[at + 1]);
        state = {
          indoor: one.indoor,
          inspired:
            state.inspired +
            (row.outdoorWalk
              ? walkDose(row, r, state.indoor, outdoor, ventilation[at], ventilation[at + 1]).inspired
              : row.id === 'balcony'
                ? openAir(outdoor, ventilation[at], ventilation[at + 1])
                : one.inspired),
          filtered: state.filtered + one.filtered,
        };
        values[at + 1] = state;
      }
    }
    histories.set(day.run, { entry: day.entry, values });
    return values;
  }
  function read(day, at = day.at, room = null) {
    if (!Number.isInteger(at) || at < day.entry.at || at > day.at) return null;
    room ??= at === day.at ? day : day.log.find((row) => row.at <= at && at < row.end);
    const state = history(day)[at];
    const { ventilation, tidal } = day.run.data;
    const sample = boundary(room.ambient, day.start + at);
    const inhaled = S.HomeDay.outdoorsAtStart(room) ? sample.outdoor : state.indoor;
    return {
      ...state,
      ...sample,
      cadr: room.cadr,
      perBreath: (inhaled * tidal[at]) / 1000, // ng for one tidal breath in mL
      rate: (inhaled * ventilation[at]) / 1000,
    }; // µg/min at the boundary
  }
  function project(day, room = day, minutes = 30, ventilation = day.run.data.ventilation) {
    const n = Math.min(minutes, day.run.n - day.at);
    const r = rates(room);
    const values = [read(day, day.at, room)];
    for (let t = day.at; t < day.at + n; t++) {
      const last = values.at(-1);
      const one = step(r, last.indoor, last.outdoor, ventilation[t], ventilation[t + 1]);
      values.push({
        ...boundary(room.ambient, day.start + t + 1),
        indoor: one.indoor,
        inspired: last.inspired + one.inspired,
        filtered: last.filtered + one.filtered,
      });
    }
    return values;
  }
  // Run the same quiet wait that will be committed. Its extra heat
  // events can change ventilation. CADR itself has no physiological input,
  // so both forecasts share a single body trace and the same window.
  function comparison(day) {
    const n = Math.min(30, day.run.n - day.at);
    const setting = (cadr) => S.HomeDay.vent(day, day.opening, day.maxAch, day.ambient, cadr);
    let future = null;
    if (n) {
      try {
        future = S.HomeDay.wait(day, n);
      } catch (err) {
        if (!(err instanceof RangeError && err.message === 'count')) throw err;
      }
    }
    const nValid = future ? n : 0;
    const projectAt = (cadr) => project(day, setting(cadr), nValid, future?.run.data.ventilation);
    const off = projectAt(0),
      half = projectAt(300);
    function preview(cadr) {
      const selected = cadr === 0 ? off : cadr === 300 ? half : projectAt(cadr);
      const alternate = cadr === 0 ? half : off;
      return { selected, alternate, altCadr: cadr === 0 ? 300 : 0, setting: setting(cadr) };
    }
    return { n: nValid, limited: n > 0 && !future, preview };
  }
  const columns = [
    'pm25_outdoor_ug_m3',
    'pm25_trace_date',
    'pm25_station_count',
    'clean_air_m3_h',
    'outdoor_origin_pm25_room_ug_m3',
    'outdoor_origin_pm25_inspired_ug',
    'outdoor_origin_pm25_filtered_ug',
    'outdoor_origin_pm25_ng_breath',
    'outdoor_origin_pm25_ug_min',
  ];
  function fields(day, t, row) {
    const v = read(day, t, row);
    if (!v) return columns.map(() => '');
    return [
      v.outdoor.toFixed(2),
      v.date ?? '',
      v.stations ?? '',
      v.cadr,
      v.indoor.toFixed(6),
      v.inspired.toFixed(6),
      v.filtered.toFixed(5),
      v.perBreath.toFixed(6),
      v.rate.toFixed(8),
    ];
  }
  S.HomeParticles = Object.freeze({
    penetration,
    surface,
    initial,
    prior,
    prime,
    canStart,
    boundary,
    rates,
    step,
    openAir,
    walkDose,
    walking,
    walkColumns,
    walkFields,
    read,
    project,
    comparison,
    columns,
    fields,
  });
})(globalThis);
