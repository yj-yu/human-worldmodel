'use strict';
const check = require('node:assert/strict');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'cue',
  'rollout',
  'rollout_world',
  'session',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Rollout: R, WorldSession: W, WorldRollout: L, Dynamics: D } = globalThis.HWMStudio;
const e = D.makeEvent;
const meal = e('meal', 17, { amount: 44, fat: 10, protein: 18, duration: 20 });
const run = D.plan(
  {},
  [
    e('sleep', 0, { amount: 1 }),
    e('coffee', 6),
    e('walk', 3, { duration: 27 }),
    meal,
    e('cycle', 63),
    e('lift', 150),
  ],
  360,
  1414,
);
const world = W.reset({ ...run, at: 25 });
const a = world.forecastSensors();
check.equal(a.held, 95);
check.equal(a.clock, 1439);
check.equal(a.terminal.clock, 119);
check.equal(a.state.clock, 1439);
check.equal(a.values.length, 24);
check.deepEqual(a.history[0], [90, 60]);
check.deepEqual(
  a.history.at(-1),
  ['glucose', 'hr'].map((k) => Array.from(run.data[k].slice(20, 25)).sort((a, b) => a - b)[2]),
);
check.equal(a.log.past.filter((b) => b.sleep).length, 12);
check.equal(a.log.past.at(-5).walk, 2 / 5);
check.deepEqual(a.log.ignored, ['coffee']);
check.equal(a.log.past.at(-2).carb, 44);
check.equal(a.log.past.at(-1).meal, undefined);
check.deepEqual(a.log.future[0], { walk: 1 });
check.deepEqual(a.log.future[7], { cycle: 2 / 5 });
check.equal(a.log.future.filter((b) => b.strength).length, 0);
check.equal(a.log.zeros, false);
check.deepEqual(a.values, world.forecastSensors().values);
check.deepEqual(a.state, world.forecastSensors(undefined, 'M').state);
check.notDeepEqual(a.values, world.forecastSensors(undefined, 'H').values);

const old = structuredClone(a.state);
const p = R.transition(a.state, a.log.future[0]);
check.deepEqual(a.state, old);
check.deepEqual(a.values[0], p.estimate);
check.deepEqual(p.state.level, a.state.level);
check.deepEqual(p.state.age, [1, 1]);
const q = R.transition(a.state, a.log.future[0], [141, null]);
check.equal(q.estimate, null);
check.equal(q.state.level[0], 2.05);
check.deepEqual(q.state.age, [0, 1]);
check.notDeepEqual(R.forecast(q.state, a.log.future.slice(1)).values, a.values.slice(1));
check.deepEqual(R.forecast(p.state, a.log.future.slice(1)).values, a.values.slice(1));
check.throws(() => R.forecast(a.state, a.log.future, 'J'), /policy/);
check.throws(() => R.transition(a.state, {}, [Infinity, 70]), /reading/);
check.throws(() => R.transition(a.state, { insulin: 0 }), /action/);
check.throws(() => R.encode(5, { walk: -1 }), /action/);
check.throws(() => R.encode(0, { carb: 10 }), /dose/);
check.throws(() => R.prime(0, []), /history/);
check.throws(() => R.forecast(a.state, Array(25)), /horizon/);
check.deepEqual(R.encode(5, { meal: true, carb: 300, fat: 70, protein: 24 }).slice(2, 6), [1, 3, 3, 0.96]);
check.deepEqual(R.encode(15, { meal: true, carb: 23, dose_known: false }).slice(2, 6), [1, 0, 0, 0]);
check.deepEqual(R.encode(5, { walk: 1 }, 'H').slice(2), Array(14).fill(0));
check.notDeepEqual(R.encode(10, {}, 'H'), R.encode(10, {}, 'F'));

// An unfamiliar sequence changes only its bin and subsequent estimates.
const event = e('meal', 41, { amount: 51, protein: 22, fat: 7 });
const branch = world.branch();
branch.apply('new-meal', event);
branch.apply('jog', e('run', 47, { amount: 9.6, duration: 7 }));
const b = branch.forecastSensors();
check.deepEqual(b.state, a.state);
check.deepEqual(b.values.slice(0, 3), a.values.slice(0, 3));
check.notDeepEqual(b.values[3], a.values[3]);
check.deepEqual(world.forecastSensors(null, 'H').values, branch.forecastSensors(null, 'H').values);
check.deepEqual(a.values, world.forecastSensors().values);
const trial = W.intervene(run, 25, { events: [event, e('run', 47, { amount: 9.6, duration: 7 })] });
const pair = L.compare(run, 25, { changed: trial.after });
check.deepEqual(pair.a, a.values);
check.deepEqual(pair.b, b.values);
check.throws(() => L.compare(run, 25, { changed: D.plan({}, []) }), /history/);
check.equal(L.csv(pair).trim().split('\n').length, 25);
const clipped = L.actions([e('meal', 8, { amount: 300, fat: 84, protein: 24 })], 3);
check.deepEqual(clipped.clipped, [
  { offset: 5, key: 'carb', grams: 300, limit: 150 },
  { offset: 5, key: 'fat', grams: 84, limit: 60 },
]);
const hot = W.intervene(run, 25, { events: [e('heat', 25), e('wind', 25), e('stress', 25)] });
const same = L.compare(run, 25, { changed: hot.after });
check.deepEqual(same.a, same.b);
check.notDeepEqual(hot.before.data.hr, hot.after.data.hr);

// Forbidden reads after the forecast origin throw, even on a later branch.
const guarded = { ...run, data: {} };
for (const k of ['glucose', 'hr']) {
  guarded.data[k] = new Proxy(
    {},
    {
      get: (_, i) => {
        check.ok(Number(i) < 25);
        return run.data[k][i];
      },
    },
  );
}
check.deepEqual(L.fromRun(guarded, 25).values, a.values);
const raw = L.template().replaceAll(',,', ',107.5,84').replace('-110,107.5,84', '-110,,84');
const data = L.parse('\ufeff' + raw);
const personal = L.fromRun({ ...run, data: null }, 25, data);
check.equal(personal.external, true);
check.equal(personal.held, 0);
check.equal(data[2][0], null);
check.deepEqual(world.forecastSensors(data), personal);
check.notDeepEqual(a.values, personal.values);
check.throws(() => L.parse(L.template()), /coverage/);
check.throws(() => L.parse(raw.replace('-5,', '0,')), /offset/);
check.throws(() => L.parse(raw.replace('-5,107.5,84', '-5,107.5,')), /coverage/);
check.throws(() => L.parse(raw.replace('mg_dl', 'mmol_l')), /header/);
check.throws(() => L.parse(raw.replace('107.5', '1e2')), /bounds/);
check.throws(() => L.parse(raw.replace('107.5', '401')), /bounds/);
check.throws(() => L.parse(raw.replaceAll('107.5', '')), /coverage/);
check.throws(() => L.parse(raw + '0,100,80'), /rows/);
check.throws(() => L.parse(' '.repeat(8500)), /rows/);
check.throws(() => L.parse(raw.replace('107.5', '<html>')), /bounds/);
check.throws(() => world.forecastSensors(data.slice(1)), /rows/);

const parse = globalThis.HWMStudio.ScenarioPrompt.parse;
for (const phrase of [
  '혈당과 심박 예측',
  '센서 학습 모델',
  '혈당 심박수 동시 예측 보여줘',
  '심박과 혈당 예측',
  '2시간 예측',
  'joint sensor forecast',
  'two-hour forecast',
  'glucose and pulse forecast',
]) {
  const v = parse(phrase);
  check.equal(v.view, 'rollout-lab', phrase);
  check.equal(v.keep, true);
  check.equal(v.panel.text, '');
  check.deepEqual(v.events, []);
}
check.equal(parse('혈당 학습 모델').view, 'pathway-lab');
check.equal(parse('식후 혈당 예측').view, 'sensor-lab');
check.equal(parse('저혈당 치료 혈당과 심박 예측').ok, false);
check.deepEqual(parse('가만히 쉬기').events, []);
check.deepEqual(parse('물 350mL 마시고 한 시간 뒤 소변량').events, [e('water', 0, { amount: 350 })]);
const foodPlan = parse('초코파이 한 상자 먹고 한 시간 뒤 소변 혈당과 심박 예측');
check.equal(foodPlan.keep, true);
const foodEvents = parse(foodPlan.panel.text, { after: 45 }).events;
check.deepEqual(
  foodEvents.map(({ kind, at }) => [kind, at]),
  [
    ['meal', 45],
    ['void', 125],
  ],
);
check.equal(foodEvents[0].amount, 300);
const change = W.intervene(run, 45, { events: foodEvents, mode: 'replace' });
check.equal(change.after.samples[0].at, 125);
const capped = L.compare(run, 45, { changed: change.after });
check.equal(capped.right.clipped.length, 2);
check.ok(capped.right.ignored.includes('void'));

// Reproduce the two worked examples in docs/22 using the Pages profile.
// Neither a held history nor a sensor CSV enters the renal calculation.
const profile = { glucose: 88.9, hr: 57.31, mass: 71.92, height: 175, flow: 3.7, renal: D.kidney() };
const initial = W.reset({
  person: profile,
  start: 480,
  at: 45,
  events: [e('meal', 0), e('walk', 30, { amount: 5.5, duration: 30 })],
});
const newPlan = initial.branch(45, { replace: true });
foodEvents.forEach((event, i) => newPlan.apply('event-' + i, event));
const first = D.plan(profile, parse(foodPlan.panel.text).events).samples[0];
const second = newPlan.forecast(125).urinary.sample;
check.deepEqual(
  [first, second].map((s) => [
    s.at,
    +s.ml.toFixed(1),
    +s.mg.toFixed(2),
    +s.mgDl.toFixed(2),
    +s.weightVolumePct.toFixed(5),
  ]),
  [
    [80, 164, 8.43, 5.14, 0.00514],
    [125, 200, 9.97, 4.98, 0.00498],
  ],
);
newPlan.forecastSensors(data);
check.deepEqual(newPlan.forecast(125).urinary.sample, second);

// Keep chart math tied to the row-wise calculations, including zero alerts.
const { CueStudy, RolloutData } = globalThis.HWMStudio;
const computed = require('../tools/evidence/cue_results.json');
const close = (value, expected, tolerance = 2.1e-6) =>
  check.ok(Math.abs(value - expected) < tolerance, String(value) + ' vs ' + expected);
for (const source of ['survey', 'early', 'development']) {
  for (const minutes of [30, 60, 120]) {
    const row = RolloutData.research.cues[source][minutes];
    const primary = computed[source][minutes];
    check.equal(row.groups, computed[source].groups);
    check.equal(row.matched, primary.eligible);
    check.equal(row.high, primary.matched_events);
    const cue = primary.cue;
    for (const { s, f, high, overall, ppv, score_change } of cue.grid) {
      const c = CueStudy.expectation(row, s, f);
      for (const k of ['score', 'mae', 'width', 'coverage']) close(c.values[k], overall[k]);
      close(c.changes.score, score_change.delta);
      close(c.high, high.coverage);
      close(c.rate, s * cue.prevalence + f * (1 - cue.prevalence));
      if (ppv === null) check.equal(c.precision, null);
      else close(c.precision, ppv, 2e-5);
      if (s === 0.8) {
        close(c.crossover, cue.threshold_at_80.root);
        check.deepEqual(
          c.omissions.map((v) => +v.toFixed(6)),
          cue.threshold_at_80.range,
        );
      }
    }
    for (const rate of [0, 0.3, 0.8, 1]) {
      const { crossover } = CueStudy.expectation(row, rate, 0);
      check.ok(crossover >= 0 && crossover < 0.15);
      close(CueStudy.expectation(row, rate, crossover).changes.score, 0);
      check.ok(CueStudy.expectation(row, rate, crossover + 0.001).changes.score > 0);
    }
    for (const v of [NaN, Infinity, -0.01, '0.1', 1.1, null]) {
      check.throws(() => CueStudy.expectation(row, v, 0), RangeError);
      check.throws(() => CueStudy.expectation(row, 0, v), RangeError);
    }
  }
}
check.equal(RolloutData.research.cues.italy, undefined);

// The two small traces on the body surface must come from the full lab,
// never from a slice of the mechanistic trajectory after the issue time.
require('../src/human_worldmodel/studio3d/assets/hwm_world_outlook.js');
const {WorldOutlook: live} = globalThis.HWMStudio;
for(const start of [0,1,17,25,71,120,233,355,360]){
  const guarded={...run,data:Object.fromEntries(['glucose','hr'].map(key=>[key,new Proxy(run.data[key],{
    get(data,i){
      if(typeof i==='string' && /^\d+$/.test(i))check.ok(+i<start,'future data read');
      return data[i];
    }
  })]))};
  for(const mode of ['H','A','M','T']){
    const online=live.predict(guarded,start,mode);
    const lab=L.compare(run,start,{mode});
    check.deepEqual(online.a,lab.a);
    check.deepEqual(online.b,lab.b);
    check.equal(online.held,Math.max(0,120-start));
    check.equal(online.policy,mode);
    check.equal(online.at,start);
    check.deepEqual(online.ignored,lab.log.ignored);
    check.deepEqual(online.clipped,lab.log.clipped);
    check.deepEqual(online.outside,L.outsideChannels(lab.a,lab.b));
  }
}
for(const v of [0,12,undefined,NaN,Infinity,130,-5,'10'])check.equal(live.target(v),30);
for(const v of [5,35,60,80,120])check.equal(live.target(v),v);
for(const k of [null,undefined,'F',{},''])check.equal(live.subset(k),'H');
const outMeal=live.predict({...run,events:[e('meal',40,{amount:300,fat:84,protein:24})]},25,'T');
const outEmpty=live.predict({...run,events:[]},25,'T');
check.ok(outMeal.relevant && outMeal.meal && !outEmpty.relevant);
check.deepEqual(outMeal.clipped.map(x=>x.key),['carb','fat']);
check.deepEqual(outMeal.a.slice(0,3),outEmpty.a.slice(0,3));
check.notDeepEqual(outMeal.a[3],outEmpty.a[3]);
