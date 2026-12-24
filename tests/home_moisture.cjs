'use strict';
// Run with Node. Loads the same pure simulation modules as the offline page.
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics session home_map home_sun home_outdoor home_day home_air home_particles home_air_goal home_hob garment_data home_garment home_forehead home_moisture'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { HomeDay: H, HomeHob: K, HomeMap: M, Dynamics: D, HomeMoisture: W, HomeAir: A } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) < eps, [a, b, eps]);
const total = (arr) => arr.reduce((a, b) => a + b, 0);
const person = { mass: 71.92, height: 175 };
const visit = (d, id, action) => H.use(d, M.stations[id][0], id, action);
const work = (d, duration = 12) => visit(d, 'bike', { kind: 'ergometer', amount: 100, rpm: 75, duration });
function trial(h = 70) {
  let d = H.climate(H.initial({ person }), 22, h);
  d = visit(d, 'hob', K.cook(d));
  d = work(d);
  return visit(d, 'sofa', { kind: 'rest', duration: 20 });
}
function check(a) {
  for (const r of a.rooms) {
    assert(r.humidity >= 0 && r.humidity <= 100);
    assert(r.mass >= 0 && r.film >= 0 && r.depth >= 0 && r.depth <= W.filmLimit + 1e-10);
    if (r.dew !== null) near(D.vapor(r.dew), r.pressure);
    assert((r.dew ?? -Infinity) <= a.temperature + 1e-9);
  }
  assert.equal(a.rooms[3].film, 0);
  near(a.error, 0, 1e-6);
  near(a.emitted + a.initial + a.control + a.inlet, a.water + a.film + a.bulk + a.drained + a.outlet, 1e-6);
  near(a.condensed, a.film + a.returned + a.drained, 1e-7);
  near(a.sweat, a.unassigned + a.runoff + a.cloth + a.face + a.forehead + a.shirt);
  near(a.water, total(a.rooms.map((r) => r.mass)));
  near(a.film, total(a.rooms.map((r) => r.film)));
}
function geometry() {
  near(total(W.volume), A.volume);
  near(
    total(W.area),
    M.glazing.flatMap((b) => b.panes).reduce((x, [a, b, c, d]) => x + (c - a) * (d - b), 0),
  );
  for (const [id, room] of Object.entries({
    window: 'living',
    bed: 'bedroom',
    toilet: 'bath',
    hob: 'kitchen',
    bike: 'living',
  }))
    assert.equal(W.names[W.roomAt(M.stations[id][0])], room);
  near(W.dew(D.vapor(22) * 0.5), 11.1, 0.03);
  near(W.density(22, 50), 9.7, 0.03);
  assert.equal(W.dew(0), null);
  for (let t = 0; t <= 40; t += 0.2) near(W.dew(D.vapor(t)), t);
  for (const spec of [
    { glass: NaN },
    { glass: -1 },
    { mixing: 3.01 },
    { supply: 101 },
    { supply: '40' },
    { opening: 65.5 },
    { switchAt: -1 },
    { fabric: '__proto__' },
  ])
    assert.throws(() => W.options(spec), /moisture/);
}
function climate() {
  for (const humidity of [0, 50, 100]) {
    const room = H.climate(H.initial(), 22, humidity);
    const s = W.initialize(room);
    const start = s.mass.slice();
    const run = W.transport(W.options({ glass: 22, supply: humidity, mixing: 3 }), H.vent(room, 100, 10), 6);
    run(s, 3600, 2, 0);
    s.mass.forEach((m, i) => near(m, start[i]));
    near(W.balance(s), 0);
    near(total(s.film), 0);
  }
  const closed = H.climate(H.initial(), 22, 50);
  const dry = W.initialize(closed);
  const isolated = W.transport(W.options({ mixing: 0, supply: 50, glass: 36 }), closed);
  const start = dry.mass.slice();
  isolated(dry, 60, 2, 0.1, 0.05);
  near(dry.mass[0], start[0]);
  near(dry.mass[3], start[3]);
  const retention = (-Math.expm1(-A.background / 60) * 3600) / A.background;
  for (const [i, q] of [
    [1, 0.05],
    [2, 0.1],
  ])
    near(dry.mass[i] - start[i], retention * q, 3e-8);
  const wet = H.climate(H.initial(), 36, 100);
  const ceiling = W.initialize(wet);
  W.condition(ceiling, H.climate(wet, 20, 100));
  near(ceiling.bulk, (W.density(36, 100) - W.density(20, 100)) * A.volume);
  near(W.balance(ceiling), 0);
  const frozen = W.initialize(wet);
  W.transport(W.options({ glass: 0, supply: 100 }), wet)(frozen, 7200, 0, 0);
  assert(frozen.drained > 0);
  near(W.balance(frozen), 0, 1e-6);
  near(frozen.condensed, total(frozen.film) + frozen.drained + frozen.returned);
  const retained = total(frozen.film);
  W.condition(frozen, H.climate(wet, 22, 0));
  assert(frozen.control < 0);
  W.transport(W.options({ glass: 24, supply: 0 }), H.climate(wet, 22, 0))(frozen, 7200, 0, 0);
  near(total(frozen.film), 0);
  near(frozen.returned, retained);
  near(W.balance(frozen), 0, 1e-6);
}
function crossings() {
  // Isolate one pane. Solve both regimes analytically and locate the
  // last drop by bisection of the unconstrained integrated flux.
  const i = 0,
    V = W.volume[i],
    A0 = W.area[i],
    h = W.transfer;
  const room = H.vent(H.initial(), 100),
    cfg = W.options({ mixing: 0, glass: 13, supply: 40 });
  const c = (percent) => W.density(22, percent);
  const limit = (c(100) * D.vapor(13)) / D.vapor(22);
  const flow = ((A.exchange(room) - A.background) * A.volume) / 3600 + (A.background * V) / 3600;
  const loss = flow / V,
    k = (h * A0) / V + loss;
  function wet(t, start, supply) {
    const target = (loss * supply + (k - loss) * limit) / k;
    const delta = start - target;
    return [target + delta * Math.exp(-k * t), h * ((target - limit) * t - (delta * Math.expm1(-k * t)) / k)];
  }
  const dry = (t, start, supply) => supply + (start - supply) * Math.exp(-loss * t);
  let l = 0,
    r = 3600;
  for (let j = 0; j < 65; j++) {
    const m = (l + r) / 2;
    if (wet(m, c(70), c(40))[1] > 0) l = m;
    else r = m;
  }
  const at = r;
  assert(at > 180 && at < 1800);
  const run = W.transport(cfg, room);
  for (const t of [75, at * 0.6, at - 1, at + 1, 1800]) {
    const s = W.initialize({ ...room, humidity: 70 });
    run(s, t, 0, 0);
    const [v, f] = t <= at ? wet(t, c(70), c(40)) : [dry(t - at, wet(at, c(70), c(40))[0], c(40)), 0];
    near(s.film[i] / A0, f, 0.00002);
    near(s.mass[i] / V, v, 0.00002);
    near(W.balance(s), 0);
    assert.equal(s.film[i] > 0, t < at);
  }
  const condensation = -Math.log((c(85) - limit) / (c(85) - c(40))) / loss;
  const rising = W.transport({ ...cfg, supply: 85 }, room);
  for (const t of [condensation - 1, condensation + 1, condensation + 300]) {
    const s = W.initialize({ ...room, humidity: 40 });
    rising(s, t, 0, 0);
    const [v, f] = t > condensation ? wet(t - condensation, limit, c(85)) : [dry(t, c(40), c(85)), 0];
    near(s.film[i] / A0, f, 0.00002);
    near(s.mass[i] / V, v, 0.00002);
    near(W.balance(s), 0);
    assert.equal(s.film[i] > 0, t > condensation);
  }
}
function coupling() {
  const day = trial();
  const raw = JSON.stringify(day);
  assert.equal(W.depths(day, 0), null);
  assert.equal(W.depths(H.initial()), null);
  const muggy = H.wait(H.climate(H.initial(), 25, 82), 6);
  const depth = W.depths(muggy);
  assert.equal(depth.length, 3);
  depth.forEach((d, i) => near(d, W.read(muggy).rooms[i].depth));
  const shut = W.create(day, { glass: 13, opening: 0 });
  const open = W.create(day, { glass: 13, opening: 100, switchAt: 8 });
  for (let t = day.entry.at; t <= day.at; t++) {
    const a = shut.read(t),
      b = open.read(t);
    for (const sample of [a, b]) {
      check(sample);
      near(sample.cooking, K.vapour(day, t).emitted);
      near(sample.sweat, day.run.data.sweat[t]);
    }
    if (t <= 8) assert.deepEqual(a, b);
    if (t > 8) assert(a.rooms[0].humidity > b.rooms[0].humidity);
  }
  assert(shut.read(8).rooms[1].humidity > shut.read(8).rooms[0].humidity);
  const early = open.read(20).rooms[0];
  assert(early.dew < 13 && early.film > 0);
  const last = open.read();
  assert(last.rooms[0].film === 0 && last.rooms[1].film > 0 && last.returned > 0);
  assert(shut.read().rooms[0].film > 0 && last.film < shut.read().film);
  assert(
    last.breath > shut.read().breath && last.shirt > shut.read().shirt && last.cloth < shut.read().cloth,
  );
  const damp = W.create(day, { glass: 13, opening: 100, switchAt: 8, supply: 94 });
  const dampShut = W.create(day, { glass: 13, opening: 0, supply: 94 });
  assert(damp.read().film > dampShut.read().film);
  const still = W.create(day, { mixing: 0, glass: 40, supply: 70 });
  near(still.read(8).rooms[0].humidity, 70);
  near(still.read().rooms[3].humidity, 70);
  const before = shut.read(6);
  assert.deepEqual(before, W.create(day, { glass: 13, opening: 0 }).read(6));
  assert.equal(shut.read(-1), null);
  assert.equal(W.read(day, day.at + 1), null);
  assert.equal(W.create({ ...day, at: 8 }).read(9), null);
  assert.equal(shut.read(day.at + 0.5), null);
  const replay = H.through(day, 0);
  const ref = W.read(replay);
  assert.deepEqual(W.read(day, 8), ref);
  assert.deepEqual(W.read({ ...day, at: 8, log: day.log.slice(0, 1) }), ref);
  // The indoor setting only changes upon spending time in it.
  const next = H.climate(day, 29, 82);
  assert.equal(W.read(day), W.read(next));
  assert.deepEqual(W.read(H.wait(next, 20), 8), ref);
  assert(W.read(H.wait(next, 20)).control > 0);
  assert.equal(raw, JSON.stringify(day));
}
function extremes() {
  let k = 43;
  const random = (n) => (k = (1664525 * k + 1013904223) >>> 0) % n;
  let worst = 0,
    count = 0;
  for (let i = 0; i < 20; i++) {
    let day = H.initial({ person: { ...person, thermalSweat: i % 2 === 1 }, at: 36 });
    for (let j = 0; j < 6; j++) {
      day = H.vent(
        H.climate(day, 20 + random(17), random(101), 0.2 + random(30) / 10),
        random(101),
        1 + 0.5 * random(19),
      );
      const id = ['bed', 'sofa', 'desk'][random(3)];
      if (j === 1) day = work(day, 5 + random(9));
      else if (j === 4)
        day = visit(
          day,
          'hob',
          K.cook(day, { dish: 'ramyeon', cover: i % 3 === 0, watts: 600 + random(1401) }),
        );
      else day = visit(day, id, { kind: 'rest', duration: 10 + random(100) });
    }
    const spec = { glass: random(41), supply: random(101), mixing: random(31) / 10 };
    const sim = W.create(day, spec);
    assert.equal(sim.read(day.entry.at - 1), null);
    for (let t = day.entry.at; t <= day.at; t++) {
      const a = sim.read(t);
      check(a);
      worst = Math.max(worst, Math.abs(a.error));
      count++;
    }
    near(sim.read().cooking, K.vapour(day).emitted);
    assert.deepEqual(W.read(day), W.create(day).read());
  }
  console.log('minutes', count, 'max mass error', worst);
}
function exportCases() {
  const day = trial();
  const cases = [];
  for (const glass of [6, 35]) {
    for (const [opening, mixing] of [
      [0, 0.25],
      [45, 1],
      [100, 3],
    ]) {
      const cfg = { glass, supply: 40, opening, mixing, switchAt: 8 };
      const trials = [];
      for (const dt of [6, 3, 1]) {
        const track = W.create(day, cfg, dt);
        const samples = [];
        for (let t = 0; t <= day.at; t++) {
          const s = track.read(t);
          samples.push({
            t,
            source: s.breath + s.shirt + s.forehead,
            air: s.rooms.map((r) => r.mass),
            glass: s.rooms.map((r) => r.film),
            outlet: s.outlet,
            where: s.where,
          });
        }
        trials.push({ dt, samples });
      }
      cases.push({ cfg, trials });
    }
  }
  const { first, stop, rate } = K.schedule(day.log[0], day.log[0].action.pot);
  console.log(JSON.stringify({ cases, first, stop, rate }));
}
if (process.argv.includes('--export')) exportCases();
else {
  geometry();
  climate();
  crossings();
  coupling();
  extremes();
}
