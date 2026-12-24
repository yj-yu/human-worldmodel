/* Indoor moisture in four communicating air volumes. Open-plan kitchen and
 * living areas share a wide interface. Only open doorways link the other
 * rooms. Temperature is prescribed. Water never disappears when a pane
 * dries. This layer keeps its own cooling and moisture ledger.
 * Units throughout: m, s, °C, kPa, g. See tools/evidence/HOME_DEW.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    M = S.HomeMap,
    A = S.HomeAir,
    G = S.HomeGarment,
    F = S.HomeForehead;
  const names = Object.freeze(['living', 'kitchen', 'bedroom', 'bath']);
  const roomAt = (p) => names.indexOf(M.room(p));
  const [x0, z0, x1, z1] = M.extent;
  const { kitchen: xk, east: xe, bath: zb } = M.dividers;
  const volume = Object.freeze([
    (xe - xk) * (z1 - z0) * 2.72,
    (xk - x0) * (z1 - z0) * 2.72,
    (x1 - xe) * (zb - z0) * 2.72,
    (x1 - xe) * (z1 - zb) * 2.72,
  ]);
  const [[left, low, right, high], [b0, bl, b1, bh]] = M.glazing[0].panes;
  const [k0, kl, k1, kh] = M.glazing[1].panes[0];
  // Include each moving pane once, even if the sash overlaps its neighbour.
  const area = Object.freeze([
    (right - xk) * (high - low),
    (xk - left) * (high - low) + (k1 - k0) * (kh - kl),
    (b1 - b0) * (bh - bl),
    0,
  ]);
  const [north, middle, south] = M.walls;
  // Effective diffusivity 0.012 m²/s over an assumed one metre.
  // Each interface transports equal volumes both ways. The window
  // exchanges outdoor air in the living zone only, on top of leakage.
  const links = Object.freeze([
    0.012 * (z1 - z0) * 2.72,
    0.012 * (middle[1] - north[3]) * 2.19,
    0.012 * (south[1] - middle[3]) * 2.19,
  ]);
  const filmLimit = 80,
    transfer = 3.1 / (1.2 * 1006),
    latent = 2426;
  const defaults = Object.freeze({ glass: 16, supply: 40, mixing: 1, fabric: 'cotton' });
  const positive = (x) => Math.max(0, x);
  const sum = (v) => v[0] + v[1] + v[2] + v[3];
  const vector = () => new Float64Array(4);
  const factor = (temperature) => 1e6 / (461.52 * (temperature + 273.15));
  const density = (temperature, humidity) => D.vapor(temperature) * factor(temperature) * (humidity / 100);
  function dew(pressure) {
    if (!(pressure > 0)) return null;
    const l = Math.log10(pressure / 0.6116441);
    return (240.7263 * l) / (7.5911386 - l);
  }
  function options(spec = {}) {
    const cfg = { ...defaults, ...spec };
    const check = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
    if (
      !check(cfg.glass, 0, 40) ||
      !check(cfg.supply, 0, 100) ||
      !check(cfg.mixing, 0, 3) ||
      !Object.hasOwn(G.fabrics, cfg.fabric) ||
      (cfg.opening != null && (!Number.isInteger(cfg.opening) || !check(cfg.opening, 0, 100))) ||
      (cfg.switchAt != null && (!Number.isInteger(cfg.switchAt) || !check(cfg.switchAt, 0, 1440)))
    )
      throw new RangeError('moisture');
    return Object.freeze(cfg);
  }
  function initialize(room) {
    const concentration = density(room.temperature, room.humidity);
    const mass = volume.map((v) => v * concentration);
    return {
      mass,
      film: vector(),
      inlet: 0,
      outlet: 0,
      initial: sum(mass),
      control: 0,
      condensed: 0,
      returned: 0,
      drained: 0,
      wiped: 0,
      bulk: 0,
      temperature: room.temperature,
      setting: room.humidity,
      breath: 0,
      shirt: 0,
      forehead: 0,
      cooking: 0,
    };
  }
  // A deliberate humidity setting change resets air only. A change in
  // dry-bulb temperature leaves the water in place unless saturation binds.
  function condition(state, room) {
    state.temperature = room.temperature;
    if (state.setting !== room.humidity) {
      state.setting = room.humidity;
      const c = density(room.temperature, room.humidity),
        before = sum(state.mass);
      for (let i = 0; i < 4; i++) state.mass[i] = c * volume[i];
      state.control += sum(state.mass) - before;
    }
    const sat = density(room.temperature, 100);
    for (let i = 0; i < 4; i++) {
      const extra = positive(state.mass[i] - sat * volume[i]);
      state.mass[i] -= extra;
      state.bulk += extra;
    }
  }
  function balance(s) {
    return (
      s.initial +
      s.control +
      s.cooking +
      s.breath +
      s.shirt +
      s.forehead +
      s.inlet -
      s.outlet -
      s.drained -
      s.wiped -
      s.bulk -
      sum(s.mass) -
      sum(s.film)
    );
  }
  // Airborne transport uses a two-stage positive explicit step. Apply
  // half of the local analytic surface exchange on each side. Split on
  // actual boil start / stop seconds so heat-up never creates vapour.
  function transport(cfg, room, stepSeconds = 1) {
    if (!(stepSeconds >= 0.01 && stepSeconds <= 6)) throw new RangeError('moisture step');
    const { temperature } = room;
    const sat = density(temperature, 100),
      supply = (sat * cfg.supply) / 100;
    const threshold = D.vapor(cfg.glass) * factor(temperature);
    const added = ((A.exchange(room) - A.background) * A.volume) / 3600;
    const outside = volume.map((v, i) => (A.background * v) / 3600 + (i === 0 ? added : 0));
    const inflow = sum(outside) * supply;
    const flow = links.map((q) => cfg.mixing * q);
    const pred = vector(),
      flux = vector(),
      fractions = vector();
    let last = 0;
    function surface(s, dt) {
      if (last !== dt) {
        for (let i = 0; i < 3; i++) fractions[i] = -Math.expm1((-transfer * area[i] * dt * 0.5) / volume[i]);
        last = dt;
      }
      for (let i = 0; i < 3; i++) {
        const excess = s.mass[i] - threshold * volume[i];
        if (s.patches?.[i]) {
          S.HomeWipe.exchange(s, i, excess, fractions[i], transfer / volume[i], dt * 0.5, filmLimit, area[i]);
          continue;
        }
        const net = Math.max(-s.film[i], excess * fractions[i]);
        s.mass[i] -= net;
        const total = s.film[i] + net;
        s.film[i] = Math.min(area[i] * filmLimit, total);
        s.drained += total - s.film[i];
        if (net > 0) s.condensed += net;
        else s.returned -= net;
      }
    }
    function rates(mass, zone, person, pot) {
      const l = mass[0] / volume[0];
      flux[0] = outside[0] * (supply - l);
      let out = outside[0] * l;
      for (let i = 1; i < 4; i++) {
        const c = mass[i] / volume[i],
          q = flow[i - 1] * (l - c);
        flux[i] = outside[i] * (supply - c) + q;
        flux[0] -= q;
        out += outside[i] * c;
      }
      flux[zone] += person;
      flux[1] += pot;
      return out;
    }
    function run(s, seconds, zone, person, pot = 0) {
      if (seconds === 0) return;
      const count = Math.ceil(seconds / stepSeconds),
        dt = seconds / count;
      const m = s.mass;
      for (let k = 0; k < count; k++) {
        surface(s, dt);
        const start = rates(m, zone, person, pot);
        for (let i = 0; i < 4; i++) pred[i] = m[i] + dt * flux[i];
        const end = rates(pred, zone, person, pot);
        s.inlet += dt * inflow;
        s.outlet += dt * 0.5 * (start + end);
        for (let i = 0; i < 4; i++) {
          const total = 0.5 * (m[i] + pred[i] + dt * flux[i]);
          m[i] = Math.min(sat * volume[i], total);
          s.bulk += total - m[i];
        }
        surface(s, dt);
      }
    }
    return run;
  }
  // Boundary samples of the metabolic rate use the simulated oxygen
  // trace, including its recovery. The respiratory latent term already
  // exists in the heat model. Do not subtract it from net extra water again.
  function respiration(oxygen, mass, temperature, pressure) {
    const watts = (oxygen * mass * 20.5) / 60;
    return (positive(watts * D.respiratoryLatent(temperature, pressure)) * 60) / latent;
  }
  function snapshot(s, at, where, cfg, body, opening) {
    const k = factor(s.temperature);
    const rooms = names.map((name, i) => {
      const pressure = s.mass[i] / (volume[i] * k);
      return {
        name,
        mass: s.mass[i],
        pressure,
        humidity: Math.min(100, (100 * pressure) / D.vapor(s.temperature)),
        dew: dew(pressure),
        film: s.film[i],
        depth: area[i] ? s.film[i] / area[i] : 0,
      };
    });
    const { face, cloth } = body;
    return {
      at,
      opening,
      where,
      temperature: s.temperature,
      rooms,
      initial: s.initial,
      control: s.control,
      water: sum(s.mass),
      film: sum(s.film),
      emitted: s.cooking + s.breath + s.shirt + s.forehead,
      cooking: s.cooking,
      breath: s.breath,
      shirt: s.shirt,
      forehead: s.forehead,
      inlet: s.inlet,
      outlet: s.outlet,
      condensed: s.condensed,
      returned: s.returned,
      drained: s.drained,
      wiped: s.wiped,
      patches: s.patches ? S.HomeWipe.snapshot(s.patches) : null,
      bulk: s.bulk,
      error: balance(s),
      sweat: cloth.input,
      unassigned: positive(cloth.outside - face.input),
      runoff: face.runoff + cloth.overflow,
      cloth: cloth.retained,
      face: face.retained,
      glass: cfg.glass,
      supply: cfg.supply,
    };
  }
  function history(day, spec, stepSeconds = 1) {
    const cfg = options(spec);
    const { entry, run } = day,
      first = day.log[0] ?? day;
    const s = initialize(first);
    const body = { cloth: G.dry(), face: F.dry(D.thermalAt(run, entry.at).area * F.share) };
    const fit = G.fabrics[cfg.fabric];
    const { oxygen, sweat } = run.data;
    const opening = (room, at) =>
      cfg.opening != null && at >= (cfg.switchAt ?? entry.at) ? cfg.opening : room.opening;
    let where = roomAt(M.spawn),
      rowIndex = 0,
      previous = null,
      flow = null,
      boil = null,
      vent = opening(first, entry.at);
    const capture = (at) => {
      if (cfg.wipes) S.HomeWipe.lift(s, cfg.wipes.timeline.get(at), area);
      return snapshot(s, at, where, cfg, body, vent);
    };
    let priorEvaporation = body.cloth.evaporated;
    const samples = [capture(entry.at)];
    function advance(room, t) {
      const gap = opening(room, t);
      if (previous !== room || gap !== vent) {
        condition(s, room);
        if (room.place) where = roomAt(room.place);
        boil = room.action?.kind === 'cook' ? S.HomeHob.schedule(room, room.action.pot) : null;
        flow = transport(cfg, { ...room, opening: gap }, stepSeconds);
        vent = gap;
        previous = room;
      }
      const { temperature } = room;
      if (cfg.zones?.has(t)) {
        const zone = cfg.zones.get(t);
        if (!Number.isInteger(zone) || zone < 0 || zone >= names.length)
          throw new RangeError('moisture source');
        where = zone;
      }
      // Doorway crossings use the same minute fractions as particles
      // and CO₂. Sweat is an amount, its drive remains a rate.
      const parts = S.HomeDay.airSlices(room) ?? [{ from: 0, to: 1, outside: room.id === 'balcony' }];
      const q = positive(sweat[t + 1] - sweat[t]);
      for (const { from, to, outside } of parts) {
        const span = to - from;
        const pressure = outside
          ? (room.humidity / 100) * D.vapor(temperature)
          : s.mass[where] / (volume[where] * factor(temperature));
        // Sample local vapour pressure at the start of each stay.
        const local = { ...room, humidity: Math.min(100, (100 * pressure) / D.vapor(temperature)) };
        body.cloth = G.step(body.cloth, q * span, G.coefficients(fit, local, span), q);
        body.face = F.advance(body.face, q * span, F.conditions(local, 'site'), span);
        const mid = (from + to) * 0.5;
        const breath =
          respiration((1 - mid) * oxygen[t] + mid * oxygen[t + 1], day.person.mass, temperature, pressure) *
          span;
        // The two garments/surfaces continue drying outdoors. Only indoor
        // increments enter the room. Never re-inject past outdoor losses.
        const shirt = body.cloth.evaporated - priorEvaporation;
        priorEvaporation = body.cloth.evaporated;
        const release = outside ? 0 : (breath + body.face.loss + shirt) / (60 * span);
        if (!outside) {
          s.breath += breath;
          s.shirt += shirt;
          s.forehead += body.face.loss;
        }
        if (boil) {
          const start = 60 * (t - room.at);
          const cut = (x) => Math.min(60, positive(x - start));
          const a = cut(boil.first),
            b = cut(boil.stop);
          flow(s, a, where, release);
          flow(s, b - a, where, release, boil.rate);
          flow(s, 60 - b, where, release);
          s.cooking += (b - a) * boil.rate;
        } else flow(s, 60 * span, where, release);
      }
      samples.push(capture(t + 1));
    }
    // During replay a run can be visible through a shorter prefix. Use
    // the visit that owns each minute and preserve completed samples.
    function read(at = day.at, log = day.log) {
      if (!Number.isInteger(at) || at < entry.at || at > run.n) return null;
      while (samples.at(-1).at < at) {
        const t = samples.at(-1).at,
          room = log[rowIndex];
        if (!room) return null;
        if (room.at > t || room.end <= t) throw new RangeError('moisture history');
        advance(room, t);
        if (t + 1 === room.end) rowIndex++;
      }
      return samples[at - entry.at];
    }
    return { read, config: cfg };
  }
  function create(day, spec, stepSeconds) {
    const track = history(day, spec, stepSeconds);
    const read = (at = day.at) => (at > day.at ? null : track.read(at, day.log));
    return { read, config: track.config };
  }
  const cache = new WeakMap();
  function read(day, at = day.at) {
    if (!Number.isInteger(at) || at < day.entry.at || at > day.at) return null;
    if (!day.log.length) return create(day).read(at);
    if (!cache.has(day.run)) cache.set(day.run, history(day));
    return cache.get(day.run).read(at, day.log);
  }
  function depths(day, at = day.at) {
    if (!day.log?.length || !day.run) return null;
    const s = read(day, at);
    if (!s || s.film < 0.0001) return null;
    return s.rooms.slice(0, 3).map((r) => r.depth);
  }
  S.HomeMoisture = Object.freeze({
    depths,
    names,
    area,
    volume,
    links,
    transfer,
    filmLimit,
    defaults,
    density,
    dew,
    respiration,
    roomAt,
    initialize,
    condition,
    options,
    transport,
    balance,
    create,
    read,
  });
})(globalThis);
