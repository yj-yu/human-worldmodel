'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob home_tray',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_footsteps home_mesh home_hob_render',
  'home_pedal home_serving home_cup home_dishes home_wash home_breath home_typing home_clip home_journey home_reach',
  'walkway_motion home_gait chair_motion home_chair home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive bed_motion home_bed home_overnight meal_model pathway specimen home_trace',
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
    if (sample.requested) {
      assert.equal(sample.awake, true);
      assert.equal(sample.hit, undefined);
      assert(plan.before?.some((j) => j.input.kind === 'void'));
    } else assert(sample.ml + 1e-9 >= plan.limit);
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
// Match the interactive solver against the two historical equations at
// every minute, including rollover and both sides of the first void.
function clocks() {
  const { solver } = require('../tools/evidence/daytime_probe.cjs');
  const D = S.Dynamics;
  assert.throws(() => D.personOf({ fixedInsulinClock: 1 }), /fixedInsulinClock/);
  assert.throws(() => H.insulinClock(origin, '1'), /fixedInsulinClock/);
  assert.equal(H.insulinClock(origin, false), origin);
  assert.deepEqual(H.insulinClock(H.insulinClock(origin, true), false).person, origin.person);
  assert.throws(() => N.alternatives(origin, player.p, { ...N.timing(), otherGrams: 39 }), /nightBefore/);
  for (const start of [480, 1330]) {
    const base = H.initial(H.fresh({ fixedInsulinClock: start === 1330 }, start, 420));
    const snapshot = structuredClone(base);
    const runs = N.alternatives(base, player.p, { ...N.timing(), minutes: 530 });
    assert.deepEqual(N.visits(runs[0]), N.visits(runs[1]));
    for (const [i, r] of runs.entries()) {
      audit(r);
      replay(r);
      const { day, stats } = r;
      assert.equal(!!day.person.fixedInsulinClock, !!i);
      assert.equal(day.run.flags.includes('fixedInsulinClock'), !!i);
      const legacy = solver(i ? 0 : 0.22, 0);
      // The research harness accepts numeric compositions directly.
      // Drop only the store IDs and portions after their nutrients were checked.
      const events = structuredClone(day.events);
      for (const event of events) delete event.items;
      const reference = legacy.plan(day.person, events, day.run.n, start);
      for (const k of ['glucose', 'insulin', 'bladder', 'hr', 'pressure']) {
        assert.deepEqual(Array.from(day.run.data[k]), Array.from(reference.data[k]));
      }
      const live = D.metabolism(day.run),
        old = legacy.metabolism(reference);
      for (const k of ['beforeMass', 'mass', 'excreted', 'delivered', 'concentration'])
        assert.deepEqual(Array.from(live.renal[k]), Array.from(old.renal[k]));
      assert.equal(JSON.stringify(day.run.samples), JSON.stringify(reference.samples));
      const sample = stats.samples[0];
      assert.equal(sample.at, 80);
      close(sample.ml, 164);
      close(sample.mgDl, i ? 15.114476528060116 : start === 480 ? 6.292733258335696 : 43.899846701020586);
      close(sample.weightVolumePct, sample.mgDl / 1000);
      close(N.reading(r, 80).gain, i ? 1 : start === 480 ? 1.2197906087480086 : 0.8094744111674235);
      assert.equal(N.reading(r, 80).volume, 0);
    }
    const T = S.HomeTrace;
    const origin = T.automatic(runs[0]);
    const end = 80;
    for (const [i, r] of runs.entries()) {
      const line = S.Pathway.ledger(r.day.run).renal;
      const latest = end - line.settings.delay;
      assert.equal(line.excreted[T.automatic(r)], Math.max(...line.excreted.slice(1, latest + 1)));
      const a = T.reading(r, origin, origin);
      assert.equal(a.stage, 'moving');
      assert.equal(a.signal.length, 9);
      assert.equal(a.sample, end);
      assert.equal(a.signal[1], 0);
      assert.equal(a.signal[4], T.tone(a.q.source.mgDl));
      const start = T.reading(r, origin, 0);
      assert.equal(start.stage, 'before');
      assert.equal(start.share, null);
      assert.equal(T.reading(r, origin + 1, end - 1).share, null);
      const b = T.reading(r, origin, end);
      assert.equal(b.stage, 'out');
      close(b.q.collected.mg, line.excreted[origin]);
      assert.equal(b.signal[0], -1);
      close(b.share, (100 * b.q.source.mg) / line.released[end]);
      const newer = T.reading(r, end, end);
      assert.equal(newer.share, 0);
      const frame = T.reading(r, origin, end, {
        at: end,
        out: line.voided[end] / 4,
        glucose: line.released[end] / 4,
        left: line.beforeVolume[end] * 0.75,
        mass: line.beforeMass[end] * 0.75,
      });
      assert.equal(frame.stage, 'partial');
      assert.equal(frame.signal[2], 1);
      close(frame.q.retained.mg, 0.75 * line.excreted[origin]);
      close(frame.share, b.share);
      close(frame.q.mixture.mgDl, b.q.pre.mgDl);
      assert.equal(T.tone(1000), 1);
      assert.equal(T.tone(1500), 1);
      assert.equal(T.tone(0), 0);
      assert.equal(T.tone(null), -1);
      assert.equal(+T.csv(runs, origin).split('\n')[1 + 531 * i + end].split(',')[4], origin);
    }
    const rows = N.csv(runs)
      .trim()
      .split('\n')
      .map((line) => line.split(','));
    const columns = rows.shift();
    assert.equal(rows.length, 1062);
    rows.forEach((row, n) => {
      const i = +(n > 530);
      assert.equal(+row[columns.indexOf('fixed_insulin_clock')], i);
      close(+row[columns.indexOf('insulin_time_multiplier_at_minute')], N.reading(runs[i], n % 531).gain);
    });
    assert.deepEqual(base, snapshot);
  }
}
// The displayed minute belongs to the requested path, including a
// nonzero start and any earlier events already booked for this day.
async function traceRoutes(read) {
  const T = S.HomeTrace;
  function simulate(day, request) {
    const track = J.build(
      request.setup?.day ?? day,
      player,
      request.jobs.map((job) => ({ job })),
    );
    return { track, r: T.journey(track) };
  }
  const plain = await read('초코파이 한 상자 먹고 한 시간 뒤 소변');
  const query = '초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지';
  const question = await read(query);
  assert.equal(question.urineTrace, 'sample');
  for (const s of [
    query,
    '초코파이 한 상자 먹고 한 시간 뒤 소변에서 당이 얼마나 나올까?',
    '초코파이 한 상자 먹고 한 시간 뒤 쉬, 요당 추적',
    'Eat a box of Choco Pies then pee after an hour and check urine glucose',
    'Eat a box of Choco Pies then pee after an hour, trace urine glucose',
  ]) {
    const decoded = await read(s);
    assert(decoded.urineTrace, s);
    assert.deepEqual(decoded.jobs, plain.jobs, s);
  }
  const before = H.wait(H.initial(), 23);
  const original = JSON.stringify(before);
  const { track, r } = simulate(before, question);
  assert.equal(JSON.stringify(before), original);
  assert.deepEqual(r.result.plan, { start: 23, end: 104 });
  const { result } = r;
  const marked = T.automatic(result);
  assert(marked > 23 && marked + 5 <= 103);
  const ledger = S.Pathway.ledger(track.day.run).renal;
  const capture = track.day.run.samples.at(-1);
  assert.equal(capture.at, 103);
  assert.equal(r.visits.length, 1);
  const at = capture.at;
  const approaching = J.sceneAt(track, r.visits[0].start - 0.0001);
  assert.equal(approaching.at, at);
  assert(!approaching.scene.shown.drain);
  const walk = r.drain(approaching);
  assert.equal(walk.out, 0);
  close(walk.left, ledger.beforeVolume[at]);
  close(walk.mass, ledger.beforeMass[at]);
  assert.equal(T.reading(result, marked, at, walk).share, null);
  const profile = r.bath(at).cfg.bath;
  let previous = -1;
  for (let j = 0; j <= 100; j++) {
    const position = r.position(at, j / 100);
    const frame = J.sceneAt(track, position);
    assert(position > previous);
    previous = position;
    assert.equal(frame.at, at);
    const drain = r.drain(frame);
    close(drain.t, (profile.total * j) / 100);
    close(drain.out + drain.left, ledger.beforeVolume[at]);
    close(drain.glucose + drain.mass, ledger.beforeMass[at]);
    const { q, share, stage } = T.reading(result, marked, at, drain);
    for (const unit of ['ml', 'mg']) {
      close(q.source[unit], q.moving[unit] + q.retained[unit] + q.released[unit]);
      close(q.collected[unit], q.source[unit] * drain.fraction);
    }
    assert.equal(stage, j === 0 ? 'mixed' : j === 100 ? 'out' : 'partial');
    if (j) {
      close(drain.cup, capture.mgDl);
      close(share, (100 * q.source.mg) / capture.mg);
    }
  }
  const exported = T.csv([result], marked).trim().split('\n');
  assert.equal(exported.length, 83);
  const row = exported[81].split(',');
  assert.equal(+row[3], 80);
  assert.equal(+row[4], marked - 23);
  close(+row[24], capture.mg);
  const { r: rest } = simulate(H.initial(), await read('초코파이 한 상자 먹고 한 시간 쉬, 요당 추적'));
  assert.equal(rest.result.day.at, 80);
  assert.equal(rest.visits.length, 0);
  assert.equal(T.reading(rest.result, 1, 80).sample, undefined);
  const short = simulate(H.initial(), await read('물 한 잔 마시기, 요당 추적')).r;
  assert.equal(short.result.day.at, 1);
  assert.equal(T.automatic(short.result), 1);
  assert.equal(T.reading(short.result, 1, 1).stage, 'moving');
  const { r: multi } = simulate(
    H.initial(),
    await read('물 한 잔 마시고 1시간 뒤에 소변 보고 30분 뒤에 또 소변 봐, 요당 추적'),
  );
  assert.deepEqual(
    multi.visits.map((a) => a.at),
    [60, 90],
  );
  assert.equal(T.reading(multi.result, 56, 90).sample, 90);
  assert.equal(T.reading(multi.result, 26, 90).share, 0);
  const cfg = await read('실내 27도에서 물 300mL 마시고 30분 쉬고 소변, 요당 추적');
  assert(cfg.setup && cfg.urineTrace);
  assert.equal(simulate(H.initial(), cfg).r.visits[0].at, 31);
  assert.equal(T.journey({ start: before, day: before }), null);
  const conditional = await read(
    '초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변, 요당 추적',
  );
  const hit = simulate(H.initial(), conditional);
  assert(conditional.condition && conditional.urineTrace);
  assert(hit.r.visits[0].at < 80);
  assert.equal(hit.r.visits[0].at, hit.track.stops[0].step.end + 60);
}

async function main() {
  clocks();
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
  await traceRoutes(read);
  for (const phrase of ['식사 시각 비교', '식사 시각 실험', 'meal timing experiment'])
    assert.deepEqual((await read(phrase)).overnight, N.timing());
  for (const q of ['소변 1분치 추적', '요당 추적', 'trace one minute of urine', 'trace urine glucose'])
    assert.deepEqual((await read(q)).overnight, { ...N.timing(), urineTrace: true });
  const traced = await read(
    '밤 10시부터 김밥 한 줄 먹고 실내 자전거 120W로 20분 타고 물 한 잔 마시고 아침 7시까지 자, 요당 추적',
  );
  assert.equal(traced.setup.day.start, 1320);
  assert.equal(traced.overnight.alarm, 420);
  assert.equal(traced.overnight.water, 250);
  assert.equal(traced.overnight.urineTrace, true);
  assert.deepEqual(
    traced.overnight.before.map((j) => j.input.kind),
    ['meal', 'ergometer'],
  );
  assert.deepEqual(
    (await read('22:30, drink 400ml then sleep until 7am, wake at 350ml, trace urine glucose')).overnight,
    { ...settings, urineTrace: true },
  );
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
  {
    // Keep the clock, plate identity and ingestion duration identical while
    // varying the portion. Rebuild the alternative from the food table.
    const dinnerText =
      '밤 10시 10분, 초코파이 한 상자 먹고 물 400mL 마시고 방광이 350mL 차면 깨서 화장실 갔다가 아침 7시까지 다시 자';
    const full = await read(dinnerText);
    assert.equal(full.setup.day.start, 1330);
    assert.deepEqual(full.overnight, { ...N.dinner(), alarm: 420 });
    const english = await read(
      '22:10, eat a box of choco pies then drink 400 ml of water and sleep until 7am, wake at 350 ml',
    );
    assert.deepEqual(english.overnight, full.overnight);
    const copy = structuredClone(full.overnight);
    const [box, single] = N.alternatives(dinner, player.p, { ...full.overnight, otherGrams: 39 });
    assert.deepEqual(full.overnight, copy);
    for (const r of [box, single]) {
      audit(r);
      replay(r);
      assert.equal(r.steps[1].reason, 'drink');
      assert.equal(r.steps[0].end, 20);
      assert.equal(r.steps[1].at, 20);
      assert.equal(r.steps[1].job.input.amount, 400);
      assert.deepEqual(
        r.stats.samples.map((v) => v.at),
        [105, 302],
      );
      for (let at = 0; at <= r.plan.end; at++) {
        const p = N.reading(r, at);
        close(p.consumed, p.stomach + p.intestine + p.absorbed);
        close(p.urinaryMass, p.urinaryLeft + (p.sample?.mg ?? 0));
        if (p.before > 0) close(p.urine, (100 * p.urinaryMass) / p.before);
        else assert.equal(p.urine, null);
      }
    }
    assert.deepEqual(box.day.events, c.day.events);
    assert.deepEqual(box.stats.samples, c.stats.samples);
    assert.equal(N.recipe(single.plan.before).grams, 39);
    assert.equal(single.steps[0].job.input.sugars, 14);
    assert.equal(box.steps[0].job.input.sugars, 168);
    assert.equal(N.peakAt(box, 'glucose'), 50);
    assert.equal(N.peakAt(single, 'glucose'), 55);
    close(N.reading(box, 105).urine, 20.941945835493414);
    close(N.reading(single, 105).urine, 2.249788713914642);
    const lines2 = N.csv([box, single]).trim().split('\n');
    assert.equal(lines2.length, 1063);
    const readCell = (i, k) => lines2[1 + i].split(',')[lines2[0].split(',').indexOf(k)];
    assert.equal(readCell(0, 'meal_at_start_g'), '468');
    assert.equal(readCell(531, 'meal_at_start_g'), '39');
    assert.equal(readCell(20, 'drink_at_start_ml'), '400');
    assert.equal(readCell(105, 'bladder_glucose_after_mg'), '0');
    assert.equal(readCell(105, 'bladder_glucose_before_mg_dl'), readCell(105, 'glucose_mg_dl'));
    assert.equal(readCell(80, 'glucose_mg_dl'), '');
    close(Number(readCell(80, 'bladder_glucose_before_mg_dl')), 26.168906719300416);
    const mixed = await read(
      '밤 10시부터 김밥 한 줄 먹고 실내 자전거 120W로 20분 타고 물 한 잔 마시고 아침 7시까지 자',
    );
    assert.equal(mixed.setup.day.start, 1320);
    assert.equal(mixed.overnight.water, 250);
    assert.deepEqual(
      mixed.overnight.before.map((v) => v.input.kind),
      ['meal', 'ergometer'],
    );
    const [bike, noDrink] = N.alternatives(dinner, player.p, mixed.overnight);
    replay(bike);
    replay(noDrink);
    assert.equal(bike.steps[1].job.input.amount, 120);
    assert.equal(noDrink.plan.water, 0);
    const userVoid = await read('초코파이 한 상자 먹고 한 시간 뒤 소변 보고 아침까지 자');
    assert.equal(userVoid.overnight.alarm, 420);
    const [asked] = N.alternatives(dinner, player.p, userVoid.overnight);
    replay(asked);
    const first = asked.stats.samples[0];
    assert.equal(first.at, 80);
    assert.equal(first.requested, true);
    assert.equal(first.hit, undefined);
    assert.equal(asked.stats.wakes.length, 1);
    assert.equal(N.reading(asked, 80).hit, undefined);
    assert.equal(N.reading(asked, 80).action, 'void');
    assert.equal(N.reading(asked, 80).volume, 0);
    assert(first.ml < asked.plan.limit);
    assert.equal(N.reading(asked, 80).urine, first.mgDl);
    const goals = await read('초코파이 3개 먹고 물 마신 뒤 아침까지 자');
    assert.equal(goals.overnight.water, 250);
    assert.equal(N.recipe(goals.overnight.before).grams, 117);
    assert.throws(
      () => N.start(dinner, { before: [{ id: 'bed', input: { kind: 'asleep', duration: 25 } }] }),
      /nightBefore/,
    );
    assert.throws(() => N.start(dinner, { before: Array(9).fill(N.dinner().before[0]) }), /nightBefore/);
    assert.throws(() => N.start(dinner, { prior: 'skipped' }), /nightBefore/);
    assert.throws(() => N.resize(N.dinner().before, 'pie', 0), RangeError);
    const [shorter, longer] = N.alternatives(dinner, player.p, { ...N.dinner(), minutes: 21 });
    assert.equal(shorter.error.message, 'nightShort');
    assert.equal(longer.stats.asleep, 1);
  }
  console.log('overnight checks passed');
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
