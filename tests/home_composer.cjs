'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob home_tray',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_footsteps home_mesh home_hob_render',
  'home_pedal home_serving home_cup home_dishes home_wash home_breath home_typing home_clip home_journey home_reach',
  'walkway_motion home_gait chair_motion home_chair home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive bed_motion home_bed home_overnight meal_model pathway specimen home_trace home_intake home_composer home_pair home_sweep home_walk_study',
])
  for (const name of part.split(' ')) require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  C = S.HomeComposer,
  H = S.HomeDay;
const ko = (k) => k,
  en = (_, e) => e;
const record = {
  sky: 'clear',
  lights: 'auto',
  day: H.initial({
    person: {
      mass: 71.92,
      height: 175,
      hr: 57.31,
      glucose: 88.9,
      fitness: 44,
      flow: 3.7,
      renal: S.Dynamics.kidney(),
    },
  }),
};
const player = S.HomePlayer.initial();
const draft = (text) => C.project(text, record, player);
const near = (a, b) => assert(Math.abs(a - b) < 1e-7, a + ' != ' + b);
function edit() {
  const text = '초코파이 한 상자 먹고 한 시간 뒤 소변';
  const [box, hour] = C.slots(text);
  assert.deepEqual([box.value, hour.value], [12, 60]);
  assert.equal(C.change(text, hour, 15), '초코파이 한 상자 먹고 15분 뒤 소변');
  assert.equal(C.change(text, box, 1), '초코파이 1개 먹고 한 시간 뒤 소변');
  assert.throws(() => C.change('다른 계획', box, 3), RangeError);
  assert.throws(() => C.change(text, box, -1), RangeError);
  assert.throws(() => C.change(text, hour, Infinity), RangeError);
  const enText = 'Eat half a box of Choco Pies, wait an hour, pee';
  const parts = C.slots(enText);
  assert.deepEqual(
    parts.map((s) => s.value),
    [6, 60],
  );
  assert.equal(C.change(enText, parts[0], 1), 'Eat 1 Choco Pie, wait an hour, pee');
  assert.equal(C.change(enText, parts[1], 1), 'Eat half a box of Choco Pies, wait 1 minute, pee');
  const units = C.slots(
    '실내온도 26도 창문 35% 열고 실내 자전거 110와트 75rpm 20분, 물 1,200mL, 사과 80g, 한 시간 반 휴식',
  );
  assert.deepEqual(
    units.map((s) => s.kind),
    ['degrees', 'percent', 'watts', 'rpm', 'minutes', 'ml', 'grams', 'minutes'],
  );
  assert.deepEqual(
    units.map((s) => s.value),
    [26, 35, 110, 75, 20, 1200, 80, 90],
  );
  assert.deepEqual(
    C.slots(
      '10시 30분에 도착, 2개월, 미세먼지 2021-12-07, open a window, half a glass, 2 weeks, ' +
        '9'.repeat(390) +
        'W',
    ),
    [],
  );
  return text;
}
async function vocabulary() {
  for (const t of [ko, en]) {
    for (const id of S.Foods.labels) {
      const meal = await draft(C.phrase('food-' + id, t));
      assert.equal(meal.result.jobs[0].id, 'table');
      assert(meal.length > 0);
    }
    for (const [key] of C.actions) {
      const q = await draft(C.append('', key, t));
      assert(key === 'heat' ? q.result.setup : q.track, key);
    }
    const text = ['wind', 'ergometer', 'clock', 'heat'].reduce((s, k) => C.append(s, k, t), '');
    assert(text.startsWith(C.phrase('heat', t)));
    const forecast = await draft(text);
    assert.equal(forecast.length, 30);
    assert.equal(forecast.day.opening, 50);
    const [rate] = C.values(C.align(forecast), 'ventilation');
    assert(rate.peak > rate.first);
    assert.equal(rate.series.length, 31);
  }
}
function synchronized(pair) {
  const x = S.HomePair.make(pair);
  let difference = 0;
  for (let m = 0; m <= x.length; m++)
    for (const [i, lane] of x.lanes.entries()) {
      const sample = lane.sample(Math.min(m + 0.5, x.length));
      const { at, scene, segment } = sample;
      assert.equal(at, lane.plan.start.at + m);
      assert.equal(scene.at, at);
      if (m === x.length) assert.equal(segment, null);
      else assert(segment && segment.start <= m && m < segment.end);
      for (const [key] of C.metrics) {
        if (C.urinary(key)) {
          const instant = C.mixture(C.ledger(scene.shown.run).renal, at);
          const view = C.mixture(lane.ledger.renal, at);
          near(instant.mg, view.mg);
          near(instant.ml, view.ml);
          assert.equal(instant.urinePct, view.urinePct);
          continue;
        }
        const n = scene.data[key][at];
        assert(Number.isFinite(n));
        difference = Math.max(difference, Math.abs(n - lane.tail.run.data[key][at]));
      }
      const food = x.digestion(i, m);
      near(
        food.grams.reduce((a, b) => a + b, 0),
        lane.ledger.mass.consumed[at],
      );
      assert(food.portions.every((v) => v >= 0 && v <= 1));
    }
  near(difference, 0);
  return x;
}
async function scenes() {
  const exercise = await draft('자전거 100W 30분, 휴식 10분');
  const response = await draft('물 400mL 마시고 방광이 200mL 되면 소변');
  assert.equal(exercise.length, 40);
  const plan = synchronized(C.align(exercise, response));
  assert.equal(plan.length, response.length);
  assert.equal(response.samples[0].at, 42);
  assert.equal(plan.lanes[0].sample(42.5).specimen.at, 42);
  assert.equal(plan.lanes[1].sample(42.5).segment.kind, 'padding');
  assert.equal(plan.lanes[1].sample(30.5).segment.step.reason, 'rest');
  assert.throws(() => plan.lanes[1].sample(-1), RangeError);
  assert.throws(() => plan.lanes[1].sample(NaN), RangeError);
  assert.throws(() => S.HomePair.make(C.align(exercise)), RangeError);
  const long = await draft('수면 6시간');
  const day = await draft('20:00, 사과 150g 먹고 소변');
  const different = synchronized(C.align(day, long));
  assert.equal(different.length, 360);
  assert.equal(different.lanes[1].tail.metres, day.day.metres);
  assert.equal(different.lanes[1].plan.start.start, 1200);
  const late = await C.project('소파에서 15분 휴식', { ...record, day: exercise.day }, player);
  const later = await C.project('물 150mL 마시고 25분 뒤 소변', { ...record, day: exercise.day }, player);
  const more = synchronized(C.align(later, late));
  assert.equal(more.lanes[0].sample(12.5).at, 52);
}
async function compare(text) {
  const a = await draft(text),
    b = await draft(C.change(text, C.slots(text)[0], 1));
  const pair = C.align(b, a);
  const x = synchronized(pair);
  assert.deepEqual(x.boundaries, [0, 5, 20, 65, 66, 80, 81]);
  assert.equal(x.opening('glucose'), 12);
  const signals = x.signals('glucose');
  assert.equal(signals.peak, 45);
  near(signals.gaps[45], -89.169129963);
  const a12 = x.digestion(0, 12),
    b12 = x.digestion(1, 12);
  assert.equal(a12.scale, b12.scale);
  near(a12.grams[0], 170.955756619);
  near(b12.grams[0], 22.41954148);
  near(a12.portions[0] / b12.portions[0], a12.grams[0] / b12.grams[0]);
  assert.equal(a.length, 81);
  assert.equal(b.length, 66);
  assert.equal(a.samples[0].at, 80);
  assert.equal(b.samples[0].at, 65);
  near(a.samples[0].weightVolumePct, 0.00597533156);
  near(b.samples[0].weightVolumePct, 0.00416371867);
  assert.deepEqual(
    pair.items.map((t) => t.rest),
    [0, 15],
  );
  assert.equal(pair.length, 81);
  const [left, right] = C.values(pair, 'glucose');
  near(left.peak, 196.13076287);
  near(right.peak, 106.97406122);
  near(right.last, H.wait(b.day, 15).run.data.glucose[81]);
  assert.equal(b.track.day.at, 66);
  assert.deepEqual(
    C.align(a, b).items.map((t) => t.rest),
    [15, 0],
  );
  assert.throws(() => C.values(pair, 'unknown'), RangeError);
  for (const [key] of C.metrics) {
    const traces = C.values(pair, key);
    for (const v of traces) assert(v.series.length === 82 && v.series.every(Number.isFinite));
  }
  const csv = C.csv(pair);
  assert(!csv.includes('초코파이'));
  const [header, ...rows] = csv
    .trimEnd()
    .split('\r\n')
    .map((row) => row.split(','));
  assert.equal(rows.length, 164);
  assert(rows.every((row) => row.length === header.length));
  const at = (k) => header.indexOf(k);
  assert.equal(rows.filter((row) => row[at('added_rest')] === '1').length, 15);
  const voids = rows.filter((row) => row[at('void_mL')] !== '');
  assert.deepEqual(
    voids.map((row) => +row[at('elapsed_min')]),
    [80, 65],
  );
  near(+voids[0][at('urine_glucose_pct_w_v')], a.samples[0].weightVolumePct);
  near(+rows.at(-1)[at('glucose_mg_dL')], right.last);
  const pct = x.signals('urinePct');
  near(pct.rows[0].series[65], 0.005883462);
  near(pct.rows[1].series[65], 0.004163719);
  near(pct.rows[1].mix[66].ml, 0.8);
  assert.equal(pct.rows[1].mix[65].afterPct, null);
  near(x.signals('urineMass').gaps[65], -2.614009917);
  assert.equal(pct.peak, 81);
  for (const row of rows) {
    const get = (k) => row[at(k)];
    const mg = +get('bladder_glucose_before_mg');
    const ml = +get('bladder_before_mL');
    near(mg, +get('bladder_glucose_after_mg') + +get('urine_glucose_mg'));
    near(ml, +get('bladder_mL') + +get('void_mL'));
    near((100 * mg) / ml, +get('bladder_glucose_before_mg_dL'));
    near(mg / (10 * ml), +get('bladder_glucose_before_pct_w_v'));
    if (get('void_mL') !== '') {
      assert.equal(get('bladder_glucose_after_pct_w_v'), '');
      near(+get('urine_glucose_pct_w_v'), mg / (10 * ml));
    } else assert.equal(get('urine_glucose_pct_w_v'), '');
  }
  const second = await C.project('물 250mL 마시고 20분 뒤 소변', { ...record, day: a.day }, player);
  assert.equal(second.samples.length, 1);
  assert(second.samples[0].at > a.day.at);
  assert.equal(C.values(C.align(second), 'glucose')[0].series.length, second.length + 1);
}
async function timeAndUnits() {
  for (const [text, minutes] of [
    ['소파에서 1시간 15분 쉬기', 75],
    ['1시간 십오 분 동안 소파에서 쉬기', 75],
    ['소파에서 한 시간 반 휴식', 90],
    ['책상에서 한 시간 이십 분 타이핑하기', 80],
    ['소파에서 15분간 쉬기', 15],
    ['Rest for an hour and a half on the sofa', 90],
    ['Rest for 1 hour 25 minutes on the sofa', 85],
    ['Work for one hour and fifteen minutes at the desk', 75],
    ['Take a 10-minute break on the couch', 10],
    ['Take a 1-hour break on the sofa', 60],
    ['Sleep 7 hours and 30 minutes', 450],
  ]) {
    const slots = C.slots(text);
    assert.equal(slots.length, 1, text);
    assert.equal(slots[0].value, minutes);
    const full = await draft(text);
    assert.equal(full.length, minutes, text);
    const next = C.change(text, slots[0], 35);
    assert.deepEqual(
      C.slots(next).map((s) => s.value),
      [35],
    );
    const edited = await draft(next);
    assert.equal(edited.length, 35, next);
    assert.equal(edited.result.jobs[0].id, full.result.jobs[0].id);
  }
  const sentence = '물 1리터 마시고 1시간 15분간 소파에 앉아 있다가 소변 보기';
  const [amount, duration] = C.slots(sentence);
  assert.equal(amount.value, 1000);
  assert.equal(duration.value, 75);
  const short = C.change(sentence, duration, 10);
  const plan = C.change(short, amount, 350);
  assert.equal(plan, '물 350mL 마시고 10분간 소파에 앉아 있다가 소변 보기');
  const g = await draft(plan);
  assert.deepEqual(
    g.result.jobs.map((j) => j.id),
    ['sink', 'sofa', 'toilet'],
  );
  assert.equal(g.samples[0].at, 11);
  const fluid = 'Drink 0.75 litres of water and rest for an hour and a half on the sofa';
  assert.deepEqual(
    C.slots(fluid).map((s) => s.value),
    [750, 90],
  );
  assert.equal(C.change(fluid, C.slots(fluid)[0], 120), fluid.replace('0.75 litres', '120 mL'));
  assert.equal((await draft(fluid)).length, 91);
  assert.deepEqual(
    C.slots('물 250cc, 물 500밀리리터, 사과 80그램, eat 120 grams of rice').map((s) => s.value),
    [250, 500, 80, 120],
  );
  assert.deepEqual(C.slots('아홉 시 30분, 오후 2시 15분, 1개월, 18 L/min, 120 mg/dL'), []);
  assert.deepEqual(
    C.slots('Wait 1 hour and then bike for 15 minutes').map((s) => s.value),
    [60, 15],
  );
  const independent = 'Rest for 1 hour and 20 minutes of cycling at 100W';
  assert.deepEqual(
    C.slots(independent).map((s) => s.value),
    [60, 20, 100],
  );
  assert.deepEqual(
    (await draft(independent)).result.jobs.map((j) => j.input.duration),
    [60, 20],
  );
  const bike = await draft('실내 자전거 100W 10분 타고 소파에서 1시간 15분 쉬기');
  assert.deepEqual(
    bike.result.jobs.map((j) => j.input.duration),
    [10, 75],
  );
}
async function reservoir() {
  const partial = await draft('물 250mL 마시고 15분 뒤 방광 절반 비우기');
  const sip = await draft('물 500mL 마시고 1시간 뒤 소변');
  const aligned = C.align(sip, partial);
  const m = partial.samples[0].at;
  const {
    rows: [row],
  } = S.HomePair.make(aligned).signals('urinePct');
  const q = row.mix[m];
  near(q.voided, q.ml * 0.5);
  near(q.after, q.voided);
  near(q.mg, 2 * q.residual);
  near(q.urinePct, q.afterPct);
  near(row.series[m], partial.samples[0].weightVolumePct);
  const path = C.path(
    row,
    (i) => i,
    (v) => v * 1000,
    30,
  );
  assert.deepEqual(
    path.marks.map((r) => r[2]),
    [m],
  );
  assert.equal(path.line.match(/M/g).length, 2);
  assert.equal(path.area.match(/Z/g).length, 2);
  const { person } = record.day;
  const day = H.initial({ person: { ...person, renal: { ...person.renal, initial: 0 } } });
  const empty = await C.project('방광 절반 비우기', { ...record, day }, player);
  const short = C.align(empty, empty);
  const { rows, gaps, peak } = S.HomePair.make(short).signals('urinePct');
  assert.equal(gaps[0], null);
  assert.equal(peak, 1);
  assert.equal(rows[0].first, null);
  assert.equal(rows[0].mix[0].afterPct, null);
  const { line, marks } = C.path(rows[0], (i) => i, C.scale(rows, 'urinePct'), 100);
  assert(line.startsWith('M1.00,') && !line.includes('NaN'));
  assert.deepEqual(marks, []);
  assert.equal(C.values(short, 'urineMass')[0].first, 0);
  assert.equal(C.csv(short).split('\r\n')[1].split(',').slice(-6).join(','), '0,0,,,0,');
  const next = await C.project('5분 쉬고 소변 보기', { ...record, day: partial.day }, player);
  const delayed = C.align(next, partial);
  const [a, b] = C.values(delayed, 'urinePct');
  near(b.first, b.mix[0].mg / (10 * b.mix[0].ml));
  near(b.mix[0].ml, C.ledger(partial.day.run).renal.volume[partial.day.at]);
  near(a.mix[next.start.at].mg, b.mix[0].mg);
}
async function explore() {
  const G = S.HomeSweep;
  const text = '물 250mL 마시고 1시간 뒤 소변';
  const grid = G.layout(text);
  assert.deepEqual(grid.X, [125, 250, 375, 500, 625]);
  assert.deepEqual(grid.Y, [30, 45, 60, 75, 90]);
  assert.equal(grid.origin.text, text);
  assert.equal(grid.cells[13].text, '물 500mL 마시고 1시간 뒤 소변');
  const pause = () => {};
  const original = await draft(text);
  const progress = [];
  let evaluations = 0;
  await G.compute(
    grid,
    (s) => {
      evaluations++;
      return draft(s);
    },
    { original, pause, progress: (n) => progress.push(n) },
  );
  assert.equal(evaluations, 24);
  assert.equal(progress.at(-1), 25);
  assert.equal(grid.origin.run.length, 61);
  const score = (id, metric, mode, minute) => G.read(grid.cells[id], metric, mode, minute);
  near(score(11, 'urinePct', 'sample').value, 0.00272280966);
  near(score(13, 'urinePct', 'sample').value, 0.00206369974);
  near(score(13, 'urineMass', 'sample').value, 5.92074);
  assert.equal(score(13, 'bladder', 'sample').value, 0);
  assert.equal(score(13, 'urinePct', 'clock', 75).reason, 'ended');
  assert.equal(score(13, 'urinePct', 'end').at, 61);
  assert.equal(score(13, 'glucose', 'peak').at, 0);
  for (const cell of grid.cells) {
    const { run } = cell;
    assert(run);
    near(run.sample.at, cell.v);
    near(run.length, cell.v + 1);
    near(run.sample.mg, grid.cells.filter((c) => c.v === cell.v)[0].run.sample.mg);
    near(run.sample.mgDl, (100 * run.sample.mg) / run.sample.ml);
    const sample = G.read(cell, 'urinePct', 'sample');
    near(sample.value, run.sample.mgDl / 1000);
    for (const [metric] of C.metrics) {
      const { value, at } = G.read(cell, metric, 'peak');
      const trace = run.traces[metric].series;
      assert.equal(value, Math.max(...trace));
      assert.equal(trace[at], value);
    }
  }
  const csv = G.csv(grid, 'urinePct', 'clock', 75, grid.cells[13]);
  assert(!csv.includes('소변'));
  const [header, ...body] = csv
    .trimEnd()
    .split('\r\n')
    .map((r) => r.split(','));
  assert.equal(body.length, 25);
  assert(body.every((r) => r.length === header.length));
  assert.equal(body.filter((r) => r.includes('ended')).length, 15);
  assert.equal(body[13][header.indexOf('value')], '');
  assert.equal(body[18][header.indexOf('measure')], 'bladder_glucose_before_mg_dL');
  near(+body[18][header.indexOf('value')], score(18, 'urinePct', 'clock', 75).value * 1000);
  assert.equal(body[11][header.indexOf('original')], '1');
  assert.equal(body[13][header.indexOf('selected')], '1');
  const food = G.layout('Eat a box of Choco Pies and pee after an hour', 1, 0);
  assert.equal(food.cells[0].text, 'Eat 4 Choco Pies and pee after 30 minutes');
  assert.deepEqual(food.Y, [4, 6, 8, 10, 12]);
  assert.equal(food.origin.u, 60);
  assert.equal(food.origin.v, 12);
  const bike = G.layout('실내 30도, 100W로 자전거 20분 타고 20분 쉬기', 2, 3);
  assert.equal(bike.cells[0].text, '실내 30도, 100W로 자전거 10분 타고 10분 쉬기');
  assert.throws(() => G.layout(text, 0, 0), RangeError);
  assert.throws(() => G.layout(text, 0, 1, 0), RangeError);
  assert.throws(() => G.layout('휴식'), RangeError);
  let n = 0;
  assert.equal(
    await G.compute(food, draft, {
      pause,
      progress: (i) => {
        n = i;
      },
      cancelled: () => n >= 2,
    }),
    false,
  );
  assert.equal(n, 2);
  const one = G.layout('소파에서 25분 쉬기');
  assert.equal(one.cells.length, 5);
  await G.compute(
    one,
    (s) => {
      if (s === one.cells[1].text) throw new RangeError('duration');
      return draft(s);
    },
    { pause },
  );
  assert.equal(G.read(one.origin, 'urinePct', 'sample').reason, 'noSample');
  assert.equal(G.read(one.cells[1], 'hr', 'peak').reason, 'invalid');
  assert(one.cells.at(-1).run);
}
async function afterMeal() {
  const Q = S.HomeWalkStudy;
  const source = await Q.meal('초코파이 한 개 먹기', record, player);
  assert.equal(source.base.length, 5);
  const u = Q.study(source, 0, 30, 10);
  const [a, b, rest] = u.arms;
  const glucose = Q.traces(u);
  const t = source.base.day.at;
  for (const [i, arm] of u.arms.entries()) {
    assert.equal(arm.day.at, t + 120);
    const dist = arm.day.metres - source.base.day.metres;
    near(dist, i === 2 ? 0 : 750);
    assert.equal(arm.day.log.filter((row) => row.id === 'walk').length, i === 2 ? 0 : 10);
    const { series, difference, contrast, mean } = glucose[i];
    assert.equal(series.length, 121);
    assert.equal(series[0], glucose[2].series[0]);
    const avg = series.slice(1).reduce((sum, v, j) => sum + (series[j] + v) / 240, 0);
    near(mean, avg);
    near(contrast, mean - glucose[2].mean);
    for (let j = 0; j <= 120; j++) {
      near(difference[j], series[j] - glucose[2].series[j]);
      if (i === 2 || j <= arm.delay) near(difference[j], 0);
    }
  }
  assert.notEqual(glucose[0].mean, glucose[1].mean);
  const noChange = Q.study(source, 29, 29, 18);
  assert.deepEqual(noChange.arms[0].day.log, noChange.arms[1].day.log);
  const swap = Q.traces(Q.study(source, 30, 0, 10));
  assert.deepEqual(swap, [glucose[1], glucose[0], glucose[2]]);
  assert.equal(rest.day.events.length, 1);
  assert.throws(() => Q.study(source, 91), /duration/);
  assert.throws(() => Q.study(source, 0, 1, -1), /duration/);
  assert.throws(() => Q.study(source, 0, 1, 1.5), /duration/);
  assert.equal(Q.average([1, 2, 3]), null);
  const gaps = Array(121).fill(10);
  gaps[18] = null;
  assert.equal(Q.average(gaps), null);
  await assert.rejects(Q.meal('물 200mL 마시기', record, player), /walkMeal/);
  await assert.rejects(Q.meal('초코파이 한 개 먹고 10분 걷기', record, player), /walkMeal/);
  const aligned = Q.pair(u);
  const paired = S.HomePair.make(aligned);
  assert.equal(aligned.length, 125);
  assert.deepEqual(
    paired.lanes.map((l) => l.sample(t + 5).segment.step.job.id),
    ['walk', 'wait'],
  );
  assert.deepEqual(
    paired.lanes.map((l) => l.sample(t + 35).segment.step.job.id),
    ['wait', 'walk'],
  );
  for (const [metric] of C.metrics) {
    const full = C.values(aligned, metric);
    const short = Q.traces(u, metric);
    for (const i of [0, 1]) assert.deepEqual(full[i].series.slice(t), short[i].series);
  }
  const lines = Q.csv(u)
    .trim()
    .split('\r\n')
    .map((row) => row.split(','));
  const header = lines.shift();
  assert.equal(lines.length, 363);
  const value = (m, i, k) => Number(lines[m * 3 + i][header.indexOf(k)]);
  for (const m of [0, 1, 10, 29, 30, 40, 119, 120]) {
    for (const [i, row] of glucose.entries()) near(value(m, i, 'glucose_mg_dL'), row.series[m]);
    near(value(m, 1, 'walk_distance_m'), Math.max(0, Math.min(10, m - 30)) * 75);
    assert.equal(value(m, 1, 'walking_now'), Number(m >= 30 && m < 40));
  }
  for (const [i, plan] of [a, b].entries()) {
    assert.deepEqual(plan.day.log, paired.lanes[i].plan.track.day.log);
    near(value(120, i, 'walk_distance_m'), 750);
  }
  // Travel to the table can complete a minute before the shared meal.
  const nearTick = { ...record, day: H.walk(record.day, 74) };
  const later = await Q.meal('Eat 1 Choco Pie', nearTick, player);
  const long = Q.study(later, 90, 0, 30);
  assert.equal(later.base.length, 6);
  const track = Q.pair(long).items[0].plan.track;
  assert.equal(track.stops.at(-1).step.job.id, 'walk');
  assert.equal(track.day.at, 126);
  near(track.day.pending, later.base.day.pending);
  near(track.day.metres - later.base.day.metres, 2250);
}
async function main() {
  const before = JSON.stringify([record, player]);
  const text = edit();
  await compare(text);
  await afterMeal();
  await reservoir();
  await explore();
  await scenes();
  await vocabulary();
  await timeAndUnits();
  assert.equal(JSON.stringify([record, player]), before);
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
