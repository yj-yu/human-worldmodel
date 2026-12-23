'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob home_tray',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_footsteps home_mesh home_hob_render',
  'home_pedal home_serving home_cup home_dishes home_wash home_breath home_typing home_clip home_journey home_reach',
  'walkway_motion home_gait chair_motion home_chair home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive bed_motion home_bed home_overnight',
])
  for (const name of part.split(' ')) require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  H = S.HomeDay,
  J = S.HomeJourney,
  N = S.HomeOvernight;
const room = { sky: 'clear', lights: 'auto' };
const player = S.HomePlayer.initial();
const analyze = S.ScenarioPrompt.parse;

const origin = H.initial(H.fresh({}, 1350, 420));
const settings = { water: 400, limit: 350, alarm: 420 };
const close = (a, b, eps = 1e-8) => assert(Math.abs(a - b) < eps, a + ' vs ' + b);
function at(day, position, options) {
  const plan = N.start(day, options);
  const result = N.forecast(day, position, plan);
  return { ...result, stats: N.summarize(result) };
}
function audit(r) {
  const { plan, steps, stats, day, origin } = r;
  assert.equal(day.at, plan.end);
  assert.equal(N.clock(day), plan.alarm);
  let sleep = 0,
    step = 0;
  for (const { best } of steps) {
    const i = step++;
    if (best.job.input.kind !== 'asleep') continue;
    sleep += best.end - best.at;
    for (let m = best.at; m < best.end; m++) {
      if (best.defer && m >= best.hit) continue;
      assert(H.value(day, 'bladder', m) < plan.limit + 1e-9);
    }
    if (best.end !== plan.end) {
      assert.equal(best.end, best.hit);
      const next = steps[i + 1].best;
      assert.equal(next.job.input.kind, 'void');
      assert.equal(next.hit, best.end);
      assert.equal(next.awake, false);
      assert.equal(steps[i + 2].best.job.input.kind, 'wash');
    }
  }
  assert.equal(sleep, stats.asleep);
  for (const sample of stats.samples) {
    assert(sample.ml + 1e-9 >= plan.limit);
    close(sample.mg, (sample.ml * sample.mgDl) / 100);
    close(sample.weightVolumePct, sample.mgDl / 1000);
    assert.equal(H.value(day, 'bladder', sample.at), 0);
    if (!sample.awake) assert(H.value(day, 'bladder', sample.hit - 1) < plan.limit);
  }
  const prior = day.run.samples.filter((x) => x.at < origin.at);
  assert.equal(day.run.samples.length, stats.samples.length + prior.length);
}
function replay(r, base = player) {
  const { origin, steps, day } = r;
  const film = J.build(
    origin,
    base,
    steps.map(({ job, at, end, metres }) => ({ job, at, end, metres })),
  );
  assert.deepEqual(film.day.events, day.events);
  assert.deepEqual(film.day.run.samples, day.run.samples);
  assert.equal(film.stops.length, steps.length);
  for (const k of ['glucose', 'pressure', 'hr', 'bladder', 'retained'])
    close(H.value(film.day, k), H.value(day, k));
  const restored = S.HomeArchive.load(S.HomeArchive.dump({ ...room, day, player: base })).day;
  assert.deepEqual(restored.events, day.events);
  assert.deepEqual(restored.run.samples, day.run.samples);
  close(restored.pending, day.pending);
}
async function main() {
  const source = structuredClone(origin);
  const [a, b] = N.alternatives(origin, player.p, settings);
  for (const r of [a, b]) {
    audit(r);
    replay(r);
  }
  assert.deepEqual(origin, source);
  assert.deepEqual(
    a.stats.wakes.map((v) => v.hit),
    [91, 297],
  );
  assert.deepEqual(
    b.stats.wakes.map((v) => v.hit),
    [313],
  );
  assert.deepEqual([a.stats.asleep, b.stats.asleep], [505, 508]);
  assert.deepEqual([a.stats.longest, b.stats.longest], [211, 313]);
  close(a.stats.volume, 701.6922919192859);
  assert.equal(a.stats.awake, 4);
  assert.equal(a.stats.first, 1);
  const lines = N.csv([a, b]).trim().split('\n');
  assert.equal(lines.length, 1023);
  const cols = lines[0].split(',');
  const cell = (at, key) => lines[at + 1].split(',')[cols.indexOf(key)];
  assert.equal(cell(91, 'threshold_event'), 'wake');
  assert.equal(cell(91, 'local_minute'), '1');
  assert.equal(cell(91, 'day_offset'), '1');
  assert.equal(cell(91, 'bladder_after_ml'), '0');
  assert.equal(cell(91, 'bladder_before_ml'), cell(91, 'void_ml'));
  assert.equal(cell(91, 'action'), 'void');
  assert.equal(cell(92, 'action'), 'wash');
  assert.equal(cell(93, 'action'), 'asleep');
  assert.equal(cell(93, 'glucose_mg_dl'), '');
  assert.equal(cell(510, 'action'), 'alarm');
  assert.equal(cell(511, 'path'), 'B');
  assert.equal(cell(511 + 313, 'threshold_event'), 'wake');
  const film = J.build(
    origin,
    player,
    a.steps.map(({ job }) => ({ job })),
  );
  const cursor = J.sceneAt(film, J.seek(film, 91.5));
  assert.equal(cursor.at, 91);
  const drain = cursor.scene.shown.drain;
  assert(drain.left > 0 && drain.out > 0);
  close(drain.left + drain.out, N.reading(a, 91).before);
  require('../src/human_worldmodel/studio3d/assets/hwm_math');
  require('../src/human_worldmodel/studio3d/assets/hwm_body');
  require('../src/human_worldmodel/studio3d/assets/hwm_home_section');
  require('../src/human_worldmodel/studio3d/assets/hwm_home_section_view');
  const empty = new Float64Array(511);
  close(
    J.section(cursor, { mass: { consumed: empty }, renal: { volume: empty } }, 4, {}, {}).volume,
    drain.left,
  );
  assert.throws(() => N.reading(a, 511), RangeError);
  const branch = S.HomeBranch;
  const point = branch.checkpoint(J.sceneAt(film, J.seek(film, 45.5)));
  const alt = await branch.project(
    film,
    point,
    '방광이 400mL 차면 깨서 화장실 다녀오고 아침 7시까지 다시 자',
    { weather: room, analyze },
  );
  assert.equal(alt.plan.kind, 'overnight');
  assert.equal(alt.plan.start, 45);
  assert.equal(alt.plan.end, 510);
  const [left, right] = alt.pair.map((side) => side.track.day);
  for (const k of ['bladder', 'glucose', 'pressure', 'hr']) {
    for (let at = 0; at < 45; at++) close(H.value(left, k, at), H.value(right, k, at));
  }
  assert.deepEqual(
    left.run.samples.map((s) => s.at),
    [91, 297],
  );
  assert.deepEqual(
    right.run.samples.map((s) => s.at),
    [110, 395],
  );
  assert.equal(right.log.filter((s) => s.action?.kind === 'water').length, 1);
  assert.throws(() => N.request('sleep for 25 hours, wake at 250 ml'), /nightTarget/);
  assert(!b.day.events.some((x) => x.kind === 'water'));
  // The alarm wins a tie. A trip must leave at least one minute asleep.
  for (const minutes of [5, 125, 126, 127, 128]) {
    const r = at(origin, player.p, { minutes, limit: 200 });
    audit(r);
    assert.equal(r.stats.deferred, minutes === 126 || minutes === 127 ? 125 : null);
    assert.equal(r.stats.wakes.length, minutes === 128 ? 1 : 0);
  }
  const full = H.initial(H.fresh({ renal: { initial: 374 } }, 1350, 420));
  const active = at(full, player.p, { minutes: 30, limit: 350 });
  audit(active);
  assert.equal(active.stats.samples[0].hit, 0);
  assert.equal(active.stats.samples[0].awake, true);
  assert.equal(active.stats.wakes.length, 0);
  assert.equal(active.stats.first, 2);
  // Re-plan the very next job with events actually recorded in the home.
  const shifted = H.wait(origin, 120);
  const next = N.decide(shifted, player.p, N.start(shifted, { limit: 200, minutes: 240 }));
  assert.equal(next.best.end, 125);
  const [now] = N.alternatives(H.wait(shifted, 6), player.p, { limit: 200, minutes: 240 });
  assert.equal(now.steps[0].reason, 'toilet');
  // Carry a fraction of a walking minute across the outbound and return legs.
  for (const metres of [0, 12, 38, 52, 60, 64, 67, 68, 69, 70, 71, 72, 73, 74.9]) {
    const d = metres ? H.walk(origin, metres) : origin;
    const x = at(d, player.p, settings);
    audit(x);
    replay(x);
    const moving = x.day.log.filter((r) => r.id === 'walk');
    assert.equal(moving.length, Math.floor(x.day.metres / H.strideMinute));
    assert.equal(x.stats.asleep + 1 + 2 * x.stats.samples.length + moving.length, 510);
  }
  const [, alternative] = N.alternatives(origin, player.p, { limit: 450, minutes: 240 });
  assert.equal(alternative.plan.water, 250);
  const [over, ok] = N.alternatives(origin, player.p, { ...settings, limit: 150 });
  assert.equal(over.error.message, 'count');
  assert.ok(ok.stats);
  audit(ok);
  const hot = H.climate(H.sleepModel(origin, true), 29, 55);
  const h = at(hot, player.p, settings);
  assert(h.day.events.some((e) => e.kind === 'heat'));
  assert(h.stats.pulse < 60);
  audit(h);
  replay(h);
  for (const options of [
    { limit: 99 },
    { limit: 501 },
    { water: 1 },
    { water: 1001 },
    { water: NaN },
    { limit: 333.5 },
    { minutes: 4 },
    { minutes: 721 },
    { alarm: 1350 },
    { alarm: 25, minutes: 5 },
    { alarm: 1440 },
  ]) {
    assert.throws(() => N.start(origin, options), RangeError);
  }
  const read = (s) => S.HomeCommand.read(s, { ...room, day: H.initial() }, analyze);
  const one = await read(
    '밤 10시 30분, 물 400mL 마시고 방광이 350mL 차면 깨서 화장실 갔다가 아침 7시까지 다시 자',
  );
  assert.deepEqual(one.overnight, settings);
  assert.equal(one.setup.day.start, 1350);
  const two = await read('22:30, drink 400ml then sleep until 7am, wake at 350ml');
  assert.deepEqual(two.overnight, one.overnight);
  const from = await read('밤 11시부터 아침 7시까지 알아서 자');
  assert.deepEqual(from.overnight, { alarm: 420 });
  assert.equal(from.setup.day.start, 1380);
  const before = await read('아침 7시까지 자다가 방광이 350mL 차면 화장실 다녀와');
  assert.deepEqual(before.overnight, { alarm: 420, limit: 350 });
  assert.deepEqual((await read('물 한 잔 마시고 8시간 자되 방광이 300mL 차면 화장실 다녀와')).overnight, {
    water: 250,
    minutes: 480,
    limit: 300,
  });
  assert.equal((await read('1시간 자고 화장실 가기')).jobs.length, 2);
  assert.equal((await read('sleep 1 hour then go to the bathroom')).jobs.length, 2);
  assert.equal(
    (await read('물 400mL 마시고 방광이 200mL 차면 소변 보고 손 씻기')).condition.gate.metric,
    'bladder',
  );
  for (const extra of [' and cycle', ' and drink tea', ' wake at 500ml', ' until 9am', ' for 10 hours']) {
    await assert.rejects(read('sleep until 7am, wake at 350ml' + extra), RangeError);
  }
  // A prior meal and its glucose carry through both runs and all voids.
  const dinner = H.initial(H.fresh({}, 1330, 420));
  const { jobs } = await S.HomeCommand.read('초코파이 한 상자 먹기', { ...room, day: dinner }, analyze);
  const v = S.HomeLiving.visit(dinner, player.p, jobs[0]);
  const [c, e] = N.alternatives(v.day, v.position, settings);
  for (const r of [c, e]) {
    audit(r);
    replay(r, { ...player, p: v.position });
  }
  assert.deepEqual(
    c.stats.samples.map((s) => s.at),
    [105, 302],
  );
  close(c.stats.samples[0].mgDl, 20.941945835493414);
  close(e.stats.samples[0].mgDl, 23.38978743126805);
  assert.deepEqual(origin, source);
  console.log('overnight checks passed');
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
