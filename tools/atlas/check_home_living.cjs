/* Repeatable coverage of the home controller and its UI. All profiles are
 * synthetic. Counts here test consistency, not behaviour in real people. */
'use strict';
const assert = require('node:assert/strict');
for (const k of [
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_day',
  'home_air',
  'home_sun',
  'home_tray',
  'home_player',
  'home_archive',
  'world_view',
  'home_view',
  'time_use_data',
  'home_rhythm',
  'home_living',
  'home_living_view',
])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const {
  HomeMap: M,
  HomeDay: H,
  HomeLiving: L,
  Foods: F,
  HomeArchive: A,
  HomePlayer: P,
  Dynamics: D,
} = globalThis.HWMStudio;
let seed = 203066;
function between(a, b) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return a + Math.floor((seed / 4294967296) * (b + 1 - a));
}
function any(arr) {
  return arr[between(0, arr.length - 1)];
}
const stats = { episodes: 0, groups: 0, options: 0, walk: 0, windows: 0, ids: {}, food: {}, peak: 0 };

for (let i = 0; i < 120; i++) {
  const before = seed;
  try {
    const person = { mass: between(50, 94), height: between(160, 186), age: between(21, 56) };
    let day = H.initial(H.fresh(person, between(0, 1439), between(0, 1439), between(4, 10)));

    const id = any(Object.keys(M.stations));
    let position = M.stations[id][0];
    day = H.climate(day, between(20, 36), between(20, 100), between(1, 40) / 10);
    day = H.vent(day, between(0, 100), between(2, 20) / 2);
    day = H.walk(day, between(0, 7499) / 100);
    const activity = between(0, 4);
    if (activity === 0)
      day = H.use(day, M.stations.sink[0], 'sink', { kind: 'water', amount: between(15, 850), duration: 3 });
    if (activity === 1) {
      const full = H.use(day, M.stations.table[0], 'table', {
        kind: 'meal',
        ...F.meal([F.entry(any(F.labels), 1)], 18),
      });
      day = H.until(day, full.log[0], between(1, 17));
    }
    if (activity === 2)
      day = H.use(day, M.stations.bike[0], 'bike', {
        kind: 'ergometer',
        amount: between(50, 145),
        duration: between(5, 40),
      });
    day = H.wait(day, between(1, 210));
    // Goals are sampled independently of the starting activity and climate.
    const opts = {
      minutes: between(5, 180),
      energy: between(0, 120),
      carbs: between(0, 60),
      retained: between(0, 250),
      pressure: between(25, 90),
      bladder: between(100, 500),
      roomCO2: between(450, 750),
    };
    if (process.argv.includes('--diaries') || process.argv.includes('--history')) {
      opts.history = process.argv.includes('--history');
      opts.mode = i % 2 ? 'weekday' : 'weekend';
      opts.preference = (i * 79) % 101;
    }
    const plan = L.start(day, opts);
    const steps = [];

    for (;;) {
      const choice = L.decide(day, position, plan, steps.at(-1)?.best);
      if (!choice) break;
      stats.options += choice.rows.length;
      if (choice.pattern) {
        assert(Math.abs(choice.pattern.probabilities.reduce((a, b) => a + b) - 1) < 1e-10);
        if (choice.reason === 'rhythm') stats.changed = (stats.changed || 0) + 1;
        const control = L.decide(day, position, { ...plan, mode: 'off' }, steps.at(-1)?.best);
        assert.equal(choice.unaided.job.id, control.best.job.id);
        assert.equal(choice.unaided.job.input.kind, control.best.job.input.kind);
        assert.equal(choice.unaided.neutral, control.best.score);
        if (!opts.preference) assert.deepEqual(choice.rows, control.rows);
        if (opts.history) {
          const without = L.decide(day, position, { ...plan, history: false }, steps.at(-1)?.best);
          assert.deepEqual(choice.noHistory.job, without.best.job);
          assert.equal(choice.noHistory.noHistoryScore, without.best.score);
          assert.deepEqual(choice.pattern.baseline, without.pattern.probabilities);
          if (choice.pattern.previous) {
            stats.history = (stats.history || 0) + 1;
            assert.equal(choice.pattern.switchProbability, without.pattern.switchProbability);
            if (JSON.stringify(choice.best.job) !== JSON.stringify(without.best.job))
              stats.historyChanged = (stats.historyChanged || 0) + 1;
          } else assert.deepEqual(choice.rows, without.rows);
        }
      }
      assert(
        globalThis.HWMStudio.HomeLivingView.forecast(choice, day, {
          t: (ko, en) => en,
          at: (start, at) => start + at,
        }).includes('hm-living-choice'),
      );
      const { best } = choice;
      const metric = best.job.id;
      for (const row of choice.rows) {
        if (row.job.input.kind !== 'dishes') continue;
        assert.equal(row.job.id, 'sink');
        assert(plan.tidy && row.job.input.duration <= choice.now.dishes);
        assert.equal(row.after.dishes, choice.now.dishes - row.job.input.duration);
        if (row === best) stats.dishes = (stats.dishes || 0) + 1;
      }
      stats.ids[metric] = (stats.ids[metric] || 0) + 1;
      if (metric === 'window') stats.windows++;
      if (metric === 'table') {
        const food = D.offered(best.job.input).items[0].id;
        stats.food[food] = (stats.food[food] || 0) + 1;
      }
      const next = L.visit(day, position, best.job);
      assert.equal(next.day.at, best.end);
      if (next.day.at === day.at) assert(metric === 'window' && steps.at(-1)?.best.job.id !== 'window');
      assert(
        next.day.at <= plan.end && next.day.events.length <= D.maxEvents && steps.length < opts.minutes * 2,
      );
      assert(choice.rows.every((r) => Number.isFinite(r.score) && r.score >= best.score));
      assert(Object.values(best.after).every(Number.isFinite));
      steps.push(choice);
      stats.groups++;
      day = next.day;
      position = next.position;
    }
    stats.walk += day.log.filter((e) => e.id === 'walk').length;
    stats.peak = Math.max(stats.peak, day.events.length);
    const back = A.load(A.dump({ day, player: { ...P.initial(), p: position }, lights: 'auto' })).day;
    assert.deepEqual(day.run.data, back.run.data);
    assert.deepEqual(H.dishQueue(day), H.dishQueue(back));
    assert.deepEqual(L.state(day, plan), L.state(back, plan));
    assert.equal(day.at, plan.end);
    stats.episodes++;
  } catch (e) {
    console.error('Failed at case', i, 'with incoming seed', before);
    throw e;
  }
}
assert.equal(stats.episodes, 120);
assert(stats.windows > 0 && stats.walk > 0 && stats.peak === D.maxEvents);
console.log(JSON.stringify(stats, null, 2));
