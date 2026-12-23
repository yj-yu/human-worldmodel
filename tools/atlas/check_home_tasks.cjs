/* Run with node tools/atlas/check_home_tasks.cjs from a checkout.
 * Re-plan at every actual visit using the same routes as the game.
 * This checks internal consistency only. No clinical data is used. */
'use strict';
const path = require('node:path');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_sun',
  'home_day',
  'home_air',
  'home_hob',
  'home_tray',
  'home_compare',
  'home_living',
  'home_tasks',
  'breath_data',
  'pedal_data',
  'pedal_model',
  'lung_model',
  'home_player',
  'home_footsteps',
  'home_mesh',
  'home_hob_render',
  'home_pedal',
  'home_serving',
  'home_cup',
  'home_dishes',
  'home_wash',
  'home_breath',
  'home_typing',
  'home_clip',
  'home_journey',
  'home_reach',
  'walkway_motion',
  'home_gait',
  'chair_motion',
  'home_chair',
  'home_uroflow',
  'home_bath',
  'bed_motion',
  'home_bed',
])
  require(path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js'));
const S = globalThis.HWMStudio,
  H = S.HomeDay,
  K = S.HomeHob,
  T = S.HomeTasks,
  M = S.HomeMap,
  L = S.HomeLiving,
  p = M.spawn;
const put = (d, id, input) => H.use(d, M.stations[id][0], id, input);
function play(day, options, point = p, show = false) {
  const plan = T.start(day, options);
  const f = T.search(day, point, plan);
  if (!f.ok) return { f };
  let states = [],
    a = day;
  for (let j = 0; j < 30; j++) {
    const dec = T.decide(a, point, plan, j === 0 ? f : null);
    if (!dec) break;
    const x = L.visit(a, point, dec.best.job);
    if (show)
      console.log(
        dec.reason,
        a.at,
        dec.best.at,
        x.day.at,
        dec.projected,
        dec.stats.bladder.toFixed(4),
        Math.round(x.day.pending * 100) / 100,
      );
    if (x.day.at !== dec.best.end) throw new Error('bad end');
    states.push(dec);
    a = x.day;
    point = x.position;
  }
  if (states.length >= 30) throw new Error('loop');
  return { f, plan, states, a, point };
}
// The preview owns its own ledgers. Recompute each minute in reverse,
// including travel debt, and compare with the forward game above.
function verifyJourney(start, point, steps, end) {
  if (!steps.length) return;
  const player = { ...S.HomePlayer.initial(), p: point };
  const track = S.HomeJourney.build(start, player, steps);
  assert.equal(track.day.at, end.at);
  assert.deepEqual(track.day.log, end.log);
  assert.deepEqual(track.day.run.samples, end.run.samples);
  for (let i = end.at; i >= start.at; i--) {
    const shot = S.HomeJourney.sceneAt(track, S.HomeJourney.seek(track, i));
    assert.equal(shot.at, i);
    assert(Number.isFinite(shot.beats + shot.metres));
    for (const k of ['glucose', 'hr', 'gut', 'bladder']) {
      assert.equal(H.value(shot.scene.shown, k, i), H.value(end, k, i), [k, i, shot.clip.kind].join(' '));
    }
    stats.frames++;
  }
  stats.journeys++;
}
let rng = 0x1334a1;
const r = (m) => Math.floor(((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296) * m),
  f = (a, b) => a + r(b - a + 1),
  pick = (a) => a[r(a.length)];
const stats = {
  samples: 0,
  ok: 0,
  late: 0,
  cold: 0,
  steps: 0,
  orders: 0,
  eval: 0,
  reordered: 0,
  reused: 0,
  peak: 0,
  withGoal: 0,
  triggered: 0,
  changed: 0,
  journeys: 0,
  frames: 0,
};
const assert = require('node:assert/strict');
for (let i = 0; i < 360; i++) {
  let a = H.initial({
    person: {
      renal: S.Dynamics.kidney(),
      age: f(20, 60),
      mass: f(48, 97),
      glucose: f(77, 112),
      fitness: f(32, 65),
    },
  });
  a = H.vent(H.climate(a, f(20, 36), f(35, 90), f(1, 19) / 10), f(0, 100));
  if (r(3)) a = H.wait(a, f(1, 105));
  for (let j = 0; j < i % 3; j++)
    a = put(a, 'table', { kind: 'meal', ...S.Foods.meal([S.Foods.entry('apple', 0.5)]) });
  if (r(3) === 0) {
    a = put(a, 'hob', K.cook(a, { ...K.standard, watts: f(600, 2000), cover: !!r(2) }));
    if (r(2)) a = H.until(a, put(a, 'table', K.plate(a)).log.at(-1), f(1, 24));
    if (r(2)) a = H.wait(a, f(1, 74));
  }
  a = H.walk(a, i % 3 === 0 ? 74.2 : r(75));
  const pos = pick(Object.values(M.stations))[0];
  const opt = {
    minutes: f(20, 115),
    temperature: f(35, 90),
    drink: pick([0, 100, 350, 200, 500]),
    bike: pick([0, 10, 5, 20]),
    ride: f(50, 200),
    bladder: pick([0, 90, 150, 220, 0]),
    watts: f(600, 2000),
    priority: pick(['time', 'electric', 'distance']),
    lid: pick(['auto', 'auto', 'off', 'on']),
    tidy: !!r(2),
    meal: i % 7 !== 0,
  };
  if (!opt.meal && !opt.tidy && !opt.bike && !opt.drink && !opt.bladder) opt.tidy = true;
  const before = JSON.stringify([a.log, a.events, a.metres]);
  const z = performance.now();
  try {
    const { a: b, f: q, plan, states } = play(a, opt, pos);
    stats.samples++;
    stats.orders += q.tally.orders;
    stats.eval += q.tally.solves;
    stats.peak = Math.max(stats.peak, performance.now() - z);
    assert.equal(before, JSON.stringify([a.log, a.events, a.metres]));
    if (!q.ok) {
      if (q.reason === 'late') assert(q.selected.end > a.at + opt.minutes);
      else assert.equal(q.selected, null);
      stats[q.reason] = (stats[q.reason] || 0) + 1;
      continue;
    }
    verifyJourney(a, pos, q.selected.steps, b);
    stats.ok++;
    stats.steps += states.length;
    stats.withGoal += +!!opt.bladder;
    stats.triggered += +Boolean(q.selected.beforeVoid);
    assert(b.at <= plan.end);
    assert.deepEqual(T.remaining(b, plan), { meal: false, drink: 0, bike: 0, hands: false });
    if (opt.tidy) assert.equal(H.sinkLoad(b).minutes, 0);
    if (opt.bladder) assert(H.value(b, 'bladder') <= opt.bladder);
    if (q.selected.temp != null) assert(q.selected.temp <= opt.temperature + 1e-9);
    if (q.selected.reused) stats.reused++;
    if (q.selected.end !== b.at) stats.changed++;
    if (q.selected.steps.map((x) => x.reason).join() !== states.map((v) => v.reason).join())
      stats.reordered++;
    for (const [key, n] of Object.entries(T.readouts(b, a.at)))
      assert(Math.abs(n - q.selected.stats[key]) < 1e-6, key + ' ' + n + ' vs ' + q.selected.stats[key]);
    const target = q.selected.metres - (b.metres - a.metres);
    assert(Math.abs(target) < 1e-5, 'distance ' + target);
  } catch (e) {
    console.log(i, opt, a.at, pos, stats);
    throw e;
  }
}
assert.equal(stats.reordered, 0);
assert.equal(stats.changed, 0);
console.log(stats);
