'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob home_tray',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_footsteps home_mesh home_hob_render',
  'home_pedal home_serving home_cup home_dishes home_wash home_breath home_typing home_clip home_journey home_reach',
  'walkway_motion home_gait chair_motion home_chair home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive bed_motion home_bed home_overnight meal_model pathway specimen home_trace home_intake',
])
  for (const name of part.split(' ')) require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  H = S.HomeDay,
  J = S.HomeJourney;
const room = { sky: 'clear', lights: 'auto' };
const player = S.HomePlayer.initial();
const analyze = S.ScenarioPrompt.parse;
const read = (s, day = H.initial()) => S.HomeCommand.read(s, { ...room, day }, analyze);
async function trackOf(s, day = H.initial()) {
  const request = await read(s, day);
  return J.build(
    request.setup?.day ?? day,
    player,
    request.jobs.map((job) => ({ job })),
  );
}

const I = S.HomeIntake,
  D = S.Dynamics,
  F = S.Foods;
const table = S.HomeMap.stations.table[0];
const near = (a, b, tol = 1e-9) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const meal = (day, id, count, duration) =>
  H.use(day, table, 'table', { kind: 'meal', ...F.meal([F.entry(id, count)], duration) });
const pie = meal(H.initial(), 'pie', 12, 20);
const fields = ['consumed', 'stomach', 'solid', 'liquid', 'intestine', 'absorbed'];
let maxError = 0,
  labels = 0;
function verify(track, all) {
  const { day } = track;
  const original = JSON.stringify(day.events);
  const ledger = S.Pathway.ledger(day.run);
  const menu = I.choices(track);
  const rows = menu.map((meal) => {
    const tags = Array.from({ length: meal.count }, (_, i) => I.inspect(track, meal, i + 1));
    const whole = ledger.rows[meal.index];
    assert.throws(() => I.inspect(track, meal, 0), RangeError);
    assert.throws(() => I.inspect(track, meal, meal.count + 1), RangeError);
    assert.throws(() => tags[0].read(-1), RangeError);
    assert.throws(() => tags[0].read(day.at + 1), RangeError);
    assert.throws(() => tags[0].read(0.5), RangeError);
    for (const [i, q] of tags.entries()) {
      labels++;
      assert.equal(q.number, i + 1);
      if (i) near(tags[i - 1].b, q.a);
      assert(q.a < q.b && q.mass > 0 && q.error < 1e-9);
      assert(q.peak >= q.begins && q.peak <= day.at);
      near(q.read(q.done).pending, 0);
      near(q.read(q.begins).consumed, 0);
      const max = q.read(q.peak).rate;
      for (let m = 0; m <= day.at; m++) {
        const r = q.read(m);
        for (const k of [...fields, 'systemic', 'unassigned', 'pending', 'rate']) assert(r[k] >= -1e-9);
        near(r.consumed + r.pending, q.mass);
        near(r.solid + r.liquid, r.stomach);
        near(r.stomach + r.intestine + r.absorbed, r.consumed);
        near(r.systemic + r.unassigned, r.absorbed);
        assert(r.rate <= max + 1e-12);
        assert(r.signal.every((v) => v >= -1e-8 && v <= 1 + 1e-8));
      }
    }
    for (let m = 0; m <= day.at; m++) {
      for (const field of fields) {
        const delta = tags.reduce((x, tag) => x + tag.row[field][m], 0) - whole[field][m];
        maxError = Math.max(maxError, Math.abs(delta));
        near(delta, 0);
      }
    }
    return tags;
  });
  if (all)
    for (let m = 0; m <= day.at; m++) {
      const row = rows.flat();
      for (const key of ['systemic', 'systemicRate'])
        near(
          row.reduce((x, q) => x + q.row[key][m], 0),
          ledger.mass[key][m],
        );
    }
  assert.equal(original, JSON.stringify(day.events));
  return rows;
}
const empty = H.initial();
const stopped = H.until(empty, pie.log[0], 7);
const rest = H.wait(stopped, 7);
const resumed = H.use(rest, table, 'table', H.resume(rest, 0));
const split = verify({ start: empty, day: resumed }, true);
assert.deepEqual(
  split.map((rows) => rows.length),
  [13, 24],
);
near(split[0].at(-1).amount, 7.8);
// Returning to the table redivides the remaining 0.8 of the cut
// cake (31.2 g) into three new reaches.
for (let i = 0; i < 3; i++) near(split[1][i].amount, 10.4);
near(
  split.flat().reduce((m, r) => m + r.amount, 0),
  468,
);
near(
  split.flat().reduce((m, r) => m + r.mass, 0),
  300,
);
assert(split[1][0].meal.resumed);
const full = H.wait(pie, 160);
const supper = H.wait(meal(H.wait(pie, 21), 'ramyeon', 1, 20), 119);
const plain = verify({ start: empty, day: full }, true)[0];
const combined = verify({ start: empty, day: supper }, true);
assert.equal(plain.length, 36);
near(plain[0].sugars, 14 / 3);
near(plain[0].amount, 13);
near(plain[0].mass, 300 / 36);
near(plain[0].read(80).stomach, 4.149229314794334);
near(plain.at(-1).read(80).absorbed, 2.45887, 1e-5);
assert.equal(plain[0].peak, 59);
assert.equal(plain.at(-1).peak, 73);
// A later meal must influence earlier labels through shared gastric
// memory, but only after its own onset.
for (let m = 0; m <= 41; m++) assert.deepEqual(plain[0].read(m), combined[0][0].read(m));
assert(combined[0][0].read(80).stomach > plain[0].read(80).stomach + 0.2);
const apple = H.wait(meal(H.initial(), 'apple', 1, 7), 32);
const byMinute = verify({ start: empty, day: apple }, true)[0];
assert(!byMinute[0].meal.pieces);
assert.equal(byMinute.length, 7);
near(byMinute[0].mass, (25.1 - 3.2) / 7);
verify({ start: empty, day: H.wait(meal(H.initial(), 'pie', 0.45, 40), 50) }, true);
const noClock = D.makeEvent('meal', 0, { amount: 75, gi: 1 });
assert.throws(() => D.pacedPortion([noClock], 60, 0), RangeError);
for (const args of [[-1], [1], [0, 0, 2], [0, 0.2, 0.2], [0, 0.7, 0.1], [0, 0.2, Infinity], [0, NaN, 1]])
  assert.throws(() => D.pacedPortion(pie.events, 50, ...args), RangeError);
assert.throws(() => D.pacedPortion(pie.events, 0, 0), RangeError);
for (const [a, b] of [
  [0, 1],
  [0, 0.023],
  [0.014, 0.4111],
  [0.44, 0.583],
  [0.49, 0.51],
  [0.8, 1],
]) {
  const intervals = [
    [0, a],
    [a, b],
    [b, 1],
  ].filter(([x, y]) => x < y);
  const rows = intervals.map(([x, y]) => D.pacedPortion(pie.events, 123, 0, x, y));
  const full = D.digestion(pie.events, 123)[0];
  for (let m = 0; m <= 123; m++)
    for (const k of fields)
      near(
        rows.reduce((sum, row) => sum + row[k][m], 0),
        full[k][m],
      );
}
async function run() {
  const demo = '초코파이 한 상자 먹고 한 시간 뒤 소변';
  const plain = await read(demo);
  const mixed = await trackOf('초코파이 두 개 먹고 20분 휴식하고 라면 한 개 먹고 1시간 휴식, 한입 추적');
  const options = I.choices(mixed);
  assert.equal(options.length, 2);
  assert.deepEqual(I.selection(options, 0, 'last'), { index: 1, number: options[1].count });
  assert.deepEqual(I.selection(options, 0, 6), { index: 0, number: 6 });
  assert.deepEqual(I.selection(options, options[0].end, 'first'), { index: 1, number: 1 });
  assert.deepEqual(I.selection(options, mixed.day.at), { index: 1, number: 1 });
  assert.throws(() => I.selection(options, 0, 7), /foodTraceRange/);
  assert.throws(() => I.selection([], 0, 'first'), /foodTraceSyntax/);
  await assert.rejects(read(demo + ', 0번째 입 추적'), /foodTraceRange/);
  for (const [prompt, number] of [
    [demo + ', 한입 추적', 'first'],
    [demo + ', 12번째 한입 추적', 12],
    ['Eat a box of Choco Pies then pee after an hour, trace bite 17', 17],
    [demo + ' 그리고 첫 번째 한 입 추적해 줘.', 'first'],
    [demo + ', 마지막 한입을 추적해줘', 'last'],
    ['Eat a box of Choco Pies then pee after an hour, trace a bite', 'first'],
    ['Eat a box of Choco Pies then pee after an hour and trace the last bite', 'last'],
  ]) {
    const request = await read(prompt);
    assert.deepEqual(request.jobs, plain.jobs);
    assert.equal(request.foodTrace, number);
    assert.equal(request.urineTrace, undefined);
  }
  const question = await read(
    '초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지 맞추고 내부 시뮬까지',
  );
  assert.deepEqual(question.jobs, plain.jobs);
  assert.equal(question.urineTrace, 'sample');
  const setup = await read('실내 24도, 사과 한 개 먹고 60분 쉬기, 첫입 추적');
  assert(setup.setup);
  assert.equal(setup.foodTrace, 'first');
  assert.equal(setup.jobs[0].input.items[0].id, 'apple');
  assert.equal(plain.foodTrace, undefined);
  await assert.rejects(read('물 한 잔 마시고 20분 휴식, 한입 추적'), /foodTraceSyntax/);
  await assert.rejects(read('실내 24도, 마지막 한입 추적'), /foodTraceSyntax/);
  await assert.rejects(read('Rest for an hour, trace a bite'), /foodTraceSyntax/);
  const track = await trackOf(demo);
  const [tags] = verify(track, true);
  const first = tags[0],
    last = tags.at(-1);
  near(first.mass, 8 + 1 / 3);
  near(first.amount, 13);
  near(first.sugars, 4 + 2 / 3);
  assert.equal(first.peak, 59);
  assert.equal(last.peak, 73);
  near(first.read(80).absorbed, 3.3981335538);
  near(last.read(80).absorbed, 2.4588663939);
  assert.equal(track.day.run.samples.at(-1).at, 80);
  const lines = I.csv(track, tags[0], tags.at(-1), String).trim().split('\r\n');
  assert.equal(lines.length, 83);
  const keys = lines[0].split(',');
  for (const [m, line] of lines.slice(1).entries()) {
    const cells = line.split(',');
    assert.equal(cells.length, keys.length);
    const row = Object.fromEntries(keys.map((k, i) => [k, +cells[i]]));
    assert.equal(row.day_minute, m);
    assert.equal(row.comparison_portion, 36);
    near(row.absorbed_g, tags[0].read(m).absorbed);
    near(row.comparison_absorbed_g, tags.at(-1).read(m).absorbed);
    near(row.whole_body_glucose_mg_dL, track.day.run.data.glucose[m]);
    near(row.whole_body_insulin_uU_mL, track.day.run.data.insulin[m]);
  }
  console.log({ labels, maxError });
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
