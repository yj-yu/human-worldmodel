'use strict';
const assert = require('node:assert/strict');
require('../src/human_worldmodel/studio3d/assets/hwm_food_data.js');
require('../src/human_worldmodel/studio3d/assets/hwm_foods.js');
require('../src/human_worldmodel/studio3d/assets/hwm_dynamics.js');
const D = globalThis.HWMStudio.Dynamics;
const p = D.personOf();
const e = D.makeEvent;
const eq = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' != ' + b);

const { person, used, excluded } = D.fromPayload({
  subject: { body_mass_kg: 68.5 },
  world_state: { scales: { physiology: { resting_hr_bpm: 52, fasting_glucose_mg_dl: 333 } } },
});
assert.equal(person.hr, 52);
assert.equal(person.mass, 68.5);
assert.equal(person.glucose, p.glucose);
assert.deepEqual(used, ['mass', 'hr']);
assert.deepEqual(excluded, ['glucose']);
// Cramer & Jay (2019), worked example preceding eq. 21. Compare to
// the rounded paper rather than testing only the implementation's output.
const chamber = { metabolic: 580, work: 90, temperature: 32, humidity: 30, air: 1, area: 1.94 };
const steady = D.heatBalance(chamber);
eq(steady.generated, 490);
eq(steady.required, 405, 4);
eq(steady.capacity, 445, 4);
eq(steady.wetness, 0.91, 0.01);
eq(steady.secretion, 1030, 12);
const damp = D.heatBalance({ ...chamber, humidity: 70 });
assert.ok(damp.required > steady.required && damp.capacity < steady.capacity);
assert.equal(damp.secretion, null);
assert.ok(D.heatBalance({ ...chamber, air: 2 }).capacity > steady.capacity);
const vapor = D.heatBalance({ ...chamber, humidity: 100, temperature: 40 });
eq(vapor.capacity, 0);
assert.equal(vapor.wetness, null);
assert.equal(vapor.secretion, null);
assert.throws(() => D.heatBalance({ ...chamber, air: NaN }), /heat/);
assert.throws(() => e('heat', 0, { humidity: 101 }), /humidity/);
assert.throws(() => e('heat', 0, { air: 0 }), /air/);
assert.throws(() => e('water', 0, { humidity: 50 }), /humidity/);
const climate = e('heat', 30, { humidity: 70, air: 0.5, duration: 20 });
const watts = e('ergometer', 30, { amount: 120, duration: 30 });
const climateRun = D.plan({ ...p, height: 177 }, [climate, watts]);
eq(D.thermalAt(climateRun, 29).required, 0);
eq(D.thermalAt(climateRun, 30).work, 120);
eq(D.thermalAt(climateRun, 49).humidity, 70);
eq(D.thermalAt(climateRun, 50).temperature, 22);
eq(D.thermalAt(climateRun, 50).work, 120);
eq(D.thermalAt(climateRun, 60).work, 0);
assert.throws(() => D.thermalAt(climateRun, 3.5), /time/);
assert.ok(D.thermalAt(D.plan({ fitness: 18 }, [watts]), 30).capped);
// A profile can opt into delayed, heat-dependent secretion. The
// published activity rule is unchanged when this flag is absent.
eq(D.sweatTarget(steady), steady.secretion);
eq(D.sweatTarget(vapor), (vapor.area * 400 * 3600) / 2426);
eq(D.sweatTarget({ area: 2, required: 0, capacity: 0 }), 0);
assert.throws(() => D.sweatTarget({ area: 0, required: 1, capacity: 1 }), /heat/);
assert.throws(() => D.personOf({ thermalSweat: 'off' }), /thermalSweat/);
assert.deepEqual(D.personOf({ thermalSweat: false }), p);
const thermal = D.personOf({ thermalSweat: true });
const sweatRun = D.plan(thermal, [climate, watts], 90);
const initialRate = D.sweatTarget(D.thermalAt(sweatRun, 30));
const integrated = (minutes) => (initialRate * (minutes - 10 * (1 - Math.exp(-minutes / 10)))) / 60;
for (const m of [0, 1, 9, 19, 20]) eq(sweatRun.data.sweat[30 + m], integrated(m));
assert.ok(sweatRun.data.sweat[90] > sweatRun.data.sweat[60]);
for (let time = 1; time <= 90; time++) {
  assert.ok(sweatRun.data.sweat[time] >= sweatRun.data.sweat[time - 1]);
  eq(sweatRun.data.sweatRate[time], 60 * (sweatRun.data.sweat[time] - sweatRun.data.sweat[time - 1]));
  eq(sweatRun.data.water[time], -sweatRun.data.sweat[time]);
}
const atHumidity = (humidity, air) => [{ ...climate, humidity, air }, watts];
const saturated = D.compare(thermal, atHumidity(95, 0.5), atHumidity(10, 0.5));
eq(saturated.current.data.sweat[60], saturated.base.data.sweat[60]);
assert.ok(saturated.current.flags.includes('sweatCap'));
const wetRide = D.compare(thermal, atHumidity(95, 2), atHumidity(10, 2));
assert.ok(wetRide.current.data.sweat[60] > wetRide.base.data.sweat[60]);
assert.ok(wetRide.current.data.hr[59] > wetRide.base.data.hr[59]);
assert.deepEqual(wetRide.current.data.oxygen, wetRide.base.data.oxygen);
const sweatToggle = D.compare(thermal, [climate, watts], [climate, watts], 480, 90, p);
assert.deepEqual(sweatToggle.current.data.sweat, sweatRun.data.sweat);
assert.deepEqual(sweatToggle.base.data.sweat, D.plan(p, [climate, watts], 90).data.sweat);
assert.deepEqual(sweatToggle.current.data.evap, sweatToggle.base.data.evap);
eq(D.plan(thermal, [], 1440).data.sweat.at(-1), 0);
// ACSM uses speed in m/min and the fractional rather than percent grade.
eq(D.demand(e('walk', 0, { amount: 6, grade: 5 })), 22.5);
eq(D.demand(e('run', 0, { amount: 9, grade: 4 })), 38.9);
// Formenti et al. equations 1 and 4 use mechanical watts and cadence in rpm.
const erg = e('ergometer', 0, { amount: 100 });
eq(D.demand(erg, 72), 22);
eq(D.demand({ ...erg, rpm: 50 }, 72), 19.45);
eq(D.demand({ ...erg, rpm: 100 }, 72), 26.1);
eq(D.demand({ ...erg, rpm: 50 }, 90), 16.45);
eq(D.plan({ mass: 72 }, [erg]).data.oxygen[20], 22, 1e-4);
const pedals = D.compare({ mass: 72 }, [{ ...erg, rpm: 100 }], [{ ...erg, rpm: 50 }]);
eq(pedals.effects.oxygen.delta, 6.65, 1e-4);
assert.ok(pedals.effects.hr.delta > 0 && pedals.effects.energy.delta > 0 && pedals.effects.breaths.delta > 0);
assert.ok(D.plan({ mass: 45, fitness: 22 }, [{ ...erg, amount: 200 }]).flags.includes('capacity'));
assert.throws(() => D.demand(erg), /mass/);
for (const rpm of [0, 49, 111, NaN, null, '70']) assert.throws(() => D.check([{ ...erg, rpm }]), /rpm/);
assert.throws(() => D.check([{ ...erg, kind: 'cycle', amount: 18, rpm: 60 }]), /rpm/);
assert.throws(() => D.check([erg, e('walk', 10)]), /overlap/);
const flat = e('walk', 10, { amount: 5 });
const uphill = { ...flat, grade: 7.5 };
const climb = D.compare(p, [uphill], [flat]);
for (const k of ['oxygen', 'hr', 'breaths', 'energy', 'flow', 'sweat']) {
  assert.deepEqual(climb.current.data[k].slice(0, 11), climb.base.data[k].slice(0, 11));
  assert.ok(climb.current.data[k][33] > climb.base.data[k][33], k);
}
assert.ok(D.plan(p, [e('run', 0, { amount: 15, grade: 15 })]).flags.includes('capacity'));
const baseline2 = D.plan(p, [e('walk', 0, { amount: 4.5, grade: 2, duration: 2 })], 2).data.hr[2];
const user = { ...p, walkReading: { speed: 4.5, slope: 2, pulse: baseline2 + 10 } };
const adjusted = D.compare(user, [uphill], [flat]);
eq(adjusted.current.walkAdjustment, 7);
eq(adjusted.base.walkAdjustment, 7);
// Match the schedule while keeping resting state and calibration independent.
const profiles = D.compare(user, [flat], [flat], 420, 60, p);
assert.deepEqual(profiles.base, D.plan(p, [flat], 60, 420));
assert.deepEqual(profiles.current, D.plan(user, [flat], 60, 420));
eq(profiles.base.walkAdjustment, 0);
eq(profiles.current.walkAdjustment, 7);
assert.ok(profiles.effects.hr.delta > 6);
eq(profiles.effects.oxygen.delta, 0);
const heavier = D.compare({ ...p, mass: 80 }, [erg], [erg], 480, 60, { ...p, mass: 60 });
assert.ok(heavier.effects.oxygen.delta < 0);
assert.ok(heavier.effects.energy.delta > 0);
assert.throws(() => D.compare(p, [], [], 480, 60, { mass: 0 }), /mass/);
// The same walking offset applies to every leave-one-event-out run.
// Removing a drink cannot make the correction disappear during the walk.
const hydrated = D.plan(user, [flat, e('water', 5)]);
const withoutWater = D.plan(user, [flat], hydrated.n);
const waterEffect = D.contributions(hydrated).find((row) => row.event.kind === 'water');
for (let t = 0; t <= hydrated.n; t++) {
  eq(waterEffect.data.hr[t], hydrated.data.hr[t] - withoutWater.data.hr[t]);
}
eq(adjusted.current.data.hr[33] - climb.current.data.hr[33], 7);
assert.deepEqual(adjusted.current.data.hr.slice(0, 11), climb.current.data.hr.slice(0, 11));
for (const k of Object.keys(D.metrics))
  if (!['hr', 'stroke', 'o2Pulse'].includes(k)) assert.deepEqual(adjusted.current.data[k], climb.current.data[k]);
for (const k of ['stroke', 'o2Pulse']) {
  assert.ok(adjusted.current.data[k][33] < climb.current.data[k][33]);
}
// The transient walking term is anchored to gait and decays after stopping.
const shortBreaths = D.plan(p, [e('walk', 2, { amount: 4, duration: 6 })], 40).data.breaths;
eq(shortBreaths[2], p.breaths);
assert.ok(shortBreaths[4] > p.breaths + 6 && shortBreaths[8] < p.breaths + 8);
assert.ok(shortBreaths[9] > p.breaths && shortBreaths[9] < shortBreaths[8]);
assert.ok(shortBreaths[40] - p.breaths < 1e-6);
const nonWalking = D.plan(p, [e('lift', 2, { amount: 3, duration: 6 })], 8).data;
const fraction = (nonWalking.oxygen[8] - 3.5) / (p.fitness - 3.5);
eq(nonWalking.breaths[8], p.breaths + fraction * (17 + 13 * fraction));
eq(D.walkingOffset({ ...p, walkReading: { speed: 4, slope: 1, pulse: 199 } }), 20);
eq(D.walkingOffset({ ...p, walkReading: { speed: 4, slope: 1, pulse: 40 } }), -20);
assert.deepEqual(D.plan(user, [e('run')]).data.hr, D.plan(p, [e('run')]).data.hr);
for (const reading of [
  { speed: 2, slope: 2, pulse: 100 },
  { slope: 4, speed: 4 },
  { speed: 3, slope: 6, pulse: 100 },
  { speed: 4, slope: 1, pulse: NaN },
]) {
  assert.throws(() => D.plan({ walkReading: reading }, [flat]), /walkReading/);
}
assert.throws(() => D.check([{ ...flat, grade: NaN }]), /grade/);
assert.throws(() => D.check([{ ...flat, grade: -1 }]), /grade/);
assert.throws(() => D.check([{ ...flat, grade: 15.5 }]), /grade/);
assert.throws(() => D.check([{ ...flat, kind: 'cycle', grade: 5 }]), /grade/);
const rest = D.plan(p, [], 1440);
eq(D.sleepStart, 0.71);
eq(D.sleepStep(1, 4.2, true), Math.exp(-1));
eq(D.sleepStep(0, 18.2, false), 1 - Math.exp(-1));
const afterNight = D.sleepStep(D.sleepStart, 8, true);
for (const t of [0, 1, 15, 180, 360]) {
  eq(rest.data.pressure[t], 100 * D.sleepStep(afterNight, t / 60, false));
}
for (const asleep of [false, true]) {
  eq(D.sleepStep(D.sleepStep(0.57, 2, asleep), 0.5, asleep), D.sleepStep(0.57, 2.5, asleep));
  assert.equal(D.sleepStep(0.01, 0, asleep), 0.01);
}
for (const args of [
  [-1, 1, true],
  [1.1, 0, false],
  [0, NaN, false],
  [0.5, -1, true],
  [0.6, 2, 1],
]) {
  assert.throws(() => D.sleepStep(...args), /sleepStep/);
}
for (const [key, value] of Object.entries({
  hr: p.hr,
  glucose: p.glucose,
  energy: 0,
  breaths: p.breaths,
  tidal: p.tidal,
  ventilation: (p.tidal * p.breaths) / 1000,
  flow: p.flow,
  insulin: 6.5,
  water: 0,
  sweat: 0,
  caffeine: 0,
})) {
  assert.ok(
    rest.data[key].every((x) => x === value),
    key + ' drifts at rest',
  );
}

const meal = e('meal', 20),
  walk = e('walk', 50),
  run = e('run', 60);
const fed = D.plan(p, [meal]).data;
const both = D.compare(p, [meal, walk], [meal]);
const workout = D.plan(p, [run]).data;
// Optional meal composition slows appearance and excludes declared fibre
// from the available pool. Omitting or zeroing every field is identical.
const enriched = { ...meal, protein: 30, fat: 20, fiber: 6 };
const mixed = D.plan(p, [enriched]).data;
assert.deepEqual(D.mealKinetics(enriched), { available: 54, factor: 2 });
assert.deepEqual(D.mealKinetics({ ...meal, fiber: 40, fat: 90 }), { available: 20, factor: 3 });
assert.deepEqual(fed, D.plan(p, [{ ...meal, protein: 0, fat: 0, fiber: 0 }]).data);
assert.deepEqual(mixed.glucose.slice(0, 21), fed.glucose.slice(0, 21));
assert.ok(mixed.glucose[65] < fed.glucose[65]);
assert.ok(Math.max(...mixed.gut) < 54);
assert.ok(mixed.gut[55] > D.plan(p, [{ ...meal, amount: 54 }]).data.gut[55]);
assert.deepEqual(mixed.hr, fed.hr);
assert.deepEqual(
  fed.glucose.slice(0, 110),
  D.plan(p, [meal, { ...enriched, at: 110 }]).data.glucose.slice(0, 110),
);
for (const problem of [
  { protein: -1 },
  { fat: NaN },
  { fiber: 51 },
  { protein: 121 },
  { fiber: 14, amount: 14 },
  { fat: 91 },
  { fiber: null },
]) {
  assert.throws(() => D.plan(p, [{ ...meal, ...problem }]), RangeError);
}
assert.throws(() => D.check([{ kind: 'water', amount: 200, at: 0, fat: 2 }]), RangeError);
assert.ok(fed.glucose.slice(0, 21).every((g) => g === p.glucose));
assert.ok(fed.gut[20] === 0 && fed.gut[21] > 0);
assert.ok(fed.glucose[72] > fed.glucose[45] && fed.glucose[72] > fed.glucose[120]);
assert.ok(
  fed.insulin[90] > 6.5 && fed.insulin[340] < fed.insulin[90] && D.plan(p, [meal], 900).data.insulin[900] < 7,
);
assert.ok(Math.max(...fed.glucose) > Math.max(...both.current.data.glucose));
assert.ok(both.current.data.glucose[75] < fed.glucose[75]);
assert.deepEqual(both.current.data.glucose.slice(0, 51), fed.glucose.slice(0, 51));
assert.ok(both.effects.glucose.delta < 0);
assert.ok(Math.max(...D.plan(p, [{ ...meal, gi: 0.35 }]).data.glucose) < Math.max(...fed.glucose));
assert.ok(Math.max(...D.plan(p, [meal], 360, 1140).data.glucose) > Math.max(...fed.glucose));
assert.ok(Math.max(...D.plan(p, [meal, e('sleep', 0, { amount: 4 })]).data.glucose) > Math.max(...fed.glucose));
assert.ok(D.plan(p, [e('sleep', 0, { amount: 4 })]).data.pressure[0] > rest.data.pressure[0]);
assert.ok(D.plan(p, [e('stress')]).data.glucose[30] > p.glucose);
assert.ok(workout.glucose[88] < p.glucose && workout.glucose[88] > p.glucose - 12);
assert.ok(workout.hr[60] === p.hr && workout.hr[62] > p.hr && workout.hr[90] > workout.hr[62]);
assert.ok(workout.hr[91] < workout.hr[90] && workout.hr[150] < p.hr + 0.01);
assert.ok(D.plan({ ...p, fitness: 58 }, [run]).data.hr[85] < workout.hr[85]);
assert.ok(D.plan(p, [e('heat'), { ...run, at: 15 }]).data.hr[40] > workout.hr[85]);
assert.ok(workout.energy[60] === 0 && workout.energy[120] > workout.energy[90]);
eq(workout.oxygen[85], 33.5);
eq(workout.flow[85], p.flow + (5 * 30 * p.mass) / 1000);
// A separate response measured at 50 W can adjust future ergometer
// breathing. It is independent of CSV graph overlays and walking HR.
const atWatts = (amount) => e('ergometer', 0, { amount, duration: 5 });
const prior50 = D.plan(p, [atWatts(50)], 5).data.breaths[5];
const cyclist = D.personOf({ ...p, cycleReading: { rest: p.breaths, active: prior50 + 8 } });
eq(D.cycleOffset(cyclist), 4);
eq(D.cycleOffset(D.personOf({ cycleReading: { rest: 8, active: 90 } })), 6);
eq(D.cycleOffset(D.personOf({ cycleReading: { rest: 28, active: 5 } })), -6);
for (const invalid of [{ rest: 3 }, { rest: 4, active: Infinity }, { rest: 2, active: 102 }]) {
  assert.throws(() => D.plan({ cycleReading: invalid }, [atWatts(100)]), /cycleReading/);
}
for (const amount of [50, 75, 100, 200]) {
  const effort = atWatts(amount);
  const response = D.compare(cyclist, [effort], [effort], 480, 20, p);
  const correction = 4 * Math.min(1, (amount - 50) / 50) * (1 - Math.exp(-5 / 0.75));
  eq(response.current.data.breaths[5] - response.base.data.breaths[5], correction);
  eq(response.current.data.breaths[0], p.breaths);
  for (const k of Object.keys(D.metrics)) {
    if (k === 'tidal') {
      eq(
        response.current.data.tidal[5],
        (response.base.data.ventilation[5] * 1000) / response.current.data.breaths[5],
      );
    } else if (k !== 'breaths') assert.deepEqual(response.current.data[k], response.base.data[k]);
  }
}
for (const effort of [walk, run, e('cycle', 0), e('heat', 0), e('stress', 0)]) {
  assert.deepEqual(D.plan(cyclist, [effort]).data, D.plan(p, [effort]).data);
}
const pairedBike = D.plan(cyclist, [atWatts(100), e('water', 1)]);
assert.ok(D.contributions(pairedBike)[1].data.breaths.every((v) => v === 0));
const fastFlow = D.plan({ ...p, flowGain: 6 }, [run]).data;
assert.deepEqual(fastFlow.hr, workout.hr);
assert.deepEqual(fastFlow.oxygen, workout.oxygen);
assert.deepEqual(fastFlow.o2Pulse, workout.o2Pulse);
eq(fastFlow.flow[85] - workout.flow[85], (30 * p.mass) / 1000);
assert.ok(fastFlow.stroke[85] > workout.stroke[85]);
for (const trace of [fastFlow, workout, rest.data]) {
  trace.hr.forEach((pulse, t) => {
    eq(pulse * trace.stroke[t], trace.flow[t] * 1000);
    eq(pulse * trace.o2Pulse[t], trace.oxygen[t] * p.mass);
  });
}
for (const flowGain of [3.29, 7.1, NaN, Infinity]) assert.throws(() => D.personOf({ flowGain }), /flowGain/);
assert.deepEqual(D.parseMeasurements('minute,o2Pulse,flow,stroke\n10,7.2,6.5,88.5'), [
  { minute: 10, o2Pulse: 7.2, flow: 6.5, stroke: 88.5 },
]);
assert.throws(() => D.parseMeasurements('minute,o2pulse,O2Pulse\n10,5,7'), /header/);
eq(workout.sweat.at(-1), 500 * (0.4 + (0.9 * 33.5) / p.fitness));
eq(workout.sweat.at(-1), -workout.water.at(-1));
const w = D.plan(p, [e('water', 5)]).data.water;
eq(w[5], 0);
assert.ok(w[6] > 0 && w[6] < 300);
eq(w.at(-1), 300, 1e-5);
const java = D.plan(p, [e('coffee', 5), e('coffee', 60)]).data.caffeine;
eq(java[5], 0);
eq(java[60], D.caffeine(55, 100, p.mass));
// A continuously consumed drink must equal an integral of equal microdoses.
// Test early intake, the endpoint, after intake and the elimination tail.
for (const minutes of [3, 19, 20, 21, 90, 720]) {
  const count = 6000;
  let quadrature = 0;
  for (let i = 0; i < count; i++) {
    quadrature += D.caffeine(minutes - ((i + 0.5) * 20) / count, 100 / count, 72, 4, 6);
  }
  eq(D.caffeine(minutes, 100, 72, 4, 6, 20), quadrature, 2e-8);
}
const drink = e('coffee', 0, { amount: 125, duration: 20 });
const pk = D.plan({ caffeineHalf: 4, caffeineRate: 6 }, [drink]);
assert.equal(pk.n, 720);
eq(pk.data.caffeine[15], D.caffeine(15, 125, 72, 4, 6, 20));
eq(pk.data.caffeine[0], 0);
assert.ok(pk.data.caffeine[60] > pk.data.caffeine[480]);
const laterCoffee = e('coffee', 900);
eq(D.span([laterCoffee]), 1440);
for (const duration of [-1, 0.2, 121, Infinity]) assert.throws(() => e('coffee', 0, { duration }), /sip/);
assert.throws(() => D.plan({ caffeineHalf: 1 }, [drink]), /caffeineHalf/);
assert.throws(() => D.plan({ caffeineRate: 11 }, [drink]), /caffeineRate/);
assert.throws(() => D.plan(p, [{ ...drink, at: 1430 }]), /time/);
assert.equal(D.parseMeasurements('minute,caffeine\n60,1.3')[0].caffeine, 1.3);
eq(D.evaluate(pk, [{ minute: 15, caffeine: pk.data.caffeine[15] }], 'caffeine').mae, 0);
eq(java[240], D.caffeine(235, 100, p.mass) + D.caffeine(180, 100, p.mass));
assert.ok(java.at(-1) < java[135]);

const impacts = D.contributions(both.current);
for (const id of Object.keys(D.metrics)) {
  eq(impacts[1].data[id][75], both.current.data[id][75] - both.base.data[id][75]);
}
assert.ok(both.bands.hr.high[72] > both.bands.hr.low[72]);
assert.deepEqual(both, D.compare(p, [meal, walk], [meal]));
const all = [
  e('sleep', 0, { amount: 3 }),
  meal,
  e('coffee', 5),
  walk,
  run,
  e('heat'),
  e('water', 240),
  e('lift', 900),
  e('cycle', 1060),
  e('stress', 75),
];
assert.throws(() => D.check(all), /overlap/);
const full = D.compare(
  p,
  all.map((a) => (a === run ? { ...run, at: 80 } : a)),
  [],
  420,
  1440,
);
for (const [key, values] of Object.entries(full.current.data)) {
  const { low, high } = full.bands[key];
  for (let i = 0; i <= 1440; i++) {
    assert.ok(Number.isFinite(values[i]) && low[i] <= values[i] && high[i] >= values[i], key + ' at ' + i);
    if (!['water', 'retained'].includes(key)) assert.ok(values[i] >= 0);
  }
}
assert.ok(D.plan({ ...p, fitness: 19 }, [run]).flags.includes('capacity'));
assert.ok(D.plan(p, [e('meal', 1439)]).flags.includes('tail'));
for (const bad of [
  [e('run', 0, { amount: 40 })],
  [e('meal', 0, { gi: 0 })],
  [e('walk', 0, { duration: NaN })],
  [e('lift', 0, { duration: 1.5 })],
  [e('coffee', -1)],
  [e('coffee', 3000)],
  [e('water', 0, { amount: Infinity })],
  [e('sleep', 3)],
  [e('sleep'), e('sleep')],
  [{ kind: 'constructor' }],
  [...Array(17).fill(e('water'))],
])
  assert.throws(() => D.check(bad), RangeError);
assert.throws(() => D.plan({ hr: 0 }, []), /hr/);
assert.throws(() => D.plan(p, [run], 70), /time/);

const obs = D.parseMeasurements('\uFEFFminute,hr,glucose\r\n90,,87\r\n0,65,95\r\n90,68,');
assert.deepEqual(obs, [
  { minute: 0, hr: 65, glucose: 95 },
  { minute: 90, hr: 68, glucose: 87 },
]);
assert.deepEqual(D.evaluate(rest, obs, 'glucose'), { count: 2, mae: 4, bias: -1 });
assert.equal(D.evaluate(rest, [], 'hr'), null);
assert.equal(D.evaluate(D.plan(p, [], 60), obs, 'hr').count, 1);
const gasPoints = D.parseMeasurements(
  'minute,oxygen,breaths,glucose,hr\n33,8.6,22.5,,80\n0,3.5,11,,\n400,3.8,16,88,',
);
assert.deepEqual(D.readings(D.plan(p, [], 360), gasPoints, 'breaths'), [
  { minute: 0, oxygen: 3.5, breaths: 11 },
  { minute: 33, oxygen: 8.6, breaths: 22.5, hr: 80 },
]);
assert.equal(D.evaluate(D.plan(p, [], 360), gasPoints, 'breaths').mae, 5.75);
assert.equal(D.evaluate(D.plan(p, [], 360), gasPoints, 'glucose'), null);
assert.deepEqual(D.parseMeasurements('minute\toxygen\n10\t15.25'), [{ minute: 10, oxygen: 15.25 }]);
for (const bad of [
  'minute,oxygen\n3,0',
  'minute,breaths\n0,101',
  'minute,breaths,breaths\n0,12,13',
  'minute,oxygen\n40,3.5\n40,3.5',
  'minute,spo2\n0,98',
  'minute,__proto__\n2,23',
  'minute,oxygen,id\n3,14.2,7',
  'name,hr\n0,65',
  'minute,glucose\n0,=1+2',
  'minute,hr\n0,65\n0,66',
  'minute,hr\n0,-1',
  'minute,hr\n1.5,53',
  'minute,hr\n1441,54',
  'minute,glucose\n0,',
  'minute,hr,glucose\n1,50,abc',
])
  assert.throws(() => D.parseMeasurements(bad), RangeError);

require('../src/human_worldmodel/studio3d/assets/hwm_prompt.js');
const { parse } = globalThis.HWMStudio.ScenarioPrompt;
for (const text of ['심장이 어떻게 뛰는지 보여줘', '좌심실 3D', 'show my beating heart', 'show left ventricle']) {
  const result = parse(text);
  assert.equal(result.view, 'lv-lab');
  assert.equal(result.keep, true);
  assert.deepEqual(result.events, []);
}
for (const text of [
  '폐가 어떻게 움직이는지 보여줘',
  '폐 3D',
  '3D 폐',
  '숨 쉬는 모습',
  '기관지를 보여줘',
  '내 폐 속 보여줘',
  'show my lungs',
  'show me breathing lungs',
]) {
  const result = parse(text);
  assert.equal(result.view, 'lung-lab', text);
  assert.equal(result.keep, true);
  assert.deepEqual(result.events, []);
}
for (const [text, minute] of [
  ['실내 자전거 100W로 5분 타고 3분 뒤 폐 움직임', 8],
  ['walk 12 min and show lungs in 3D 3 min later', 15],
]) {
  const result = parse(text);
  assert.equal(result.inspect, minute);
  assert.equal(result.view, 'lung-lab');
  assert.equal(result.events[0].at, 0);
  assert.equal(result.focus, 'tidal');
}
for (const text of [
  '폐가 아파요 폐 움직임 보여줘',
  '기침 나는데 폐를 보여줘',
  '숨이 차 폐 움직임',
  '천식이 있는데 10분 걷고 폐 3d',
  'lung pain show lungs',
  'short of breath after cycling 15 min',
  'show lungs with COPD',
  '폐렴인데 폐 움직임',
])
  assert.equal(parse(text).error, 'unsupported', text);
assert.equal(parse('show my lungs and beating heart').error, 'alternative');
const linked = parse('실내 자전거 100W로 10분 타고 5분 후 좌심실 단면');
assert.equal(linked.view, 'lv-lab');
assert.equal(linked.inspect, 15);
assert.equal(linked.events[0].at, 0);
assert.equal(linked.focus, 'stroke');
assert.equal(parse('walk 8 minutes then show left ventricle after 2 min').inspect, 10);
assert.equal(parse('뛰면 심장이 어떻게 돼?').events[0].kind, 'run');
for (const q of [
  '커피 한 잔 마시고 심장이 빨리 뛰어',
  '좌심실 박출률이 얼마야',
  'heart failure after cycling',
  'coffee and irregular heartbeat',
]) {
  assert.equal(parse(q).error, 'unsupported');
}
function matches(prompt, expected, focus, start = 480) {
  const result = parse(prompt);
  assert.ok(result.ok, prompt + ': ' + result.error);
  assert.deepEqual(result.events, expected, prompt);
  assert.equal(result.start, start);
  assert.equal(result.focus, focus);
  assert.equal(result.assumptions.length, expected.length);
  assert.ok(!JSON.stringify(result).includes(prompt), 'No raw prompt in plan');
}
matches(
  '기온 35도 습도 75% 풍속 1.5m/s에서 실내 자전거 100W로 30분',
  [
    e('heat', 0, { amount: 35, duration: 30, humidity: 75, air: 1.5 }),
    e('ergometer', 0, { amount: 100, duration: 30 }),
  ],
  'ceiling',
);
matches(
  'cycle at 100 watts for 20 minutes in 33°C, 60% RH with 1 m/s air speed',
  [e('ergometer', 0, { amount: 100 }), e('heat', 0, { amount: 33, duration: 20, humidity: 60, air: 1 })],
  'ceiling',
);
matches(
  '30분간 기온 30도 습도 90%에서 경사 5%로 시속 4km 걷기',
  [e('heat', 0, { amount: 30, humidity: 90, duration: 30 }), e('walk', 0, { grade: 5, amount: 4 })],
  'ceiling',
);
for (const prompt of ['습도 95%로 30분 걷기', '35°C 101% RH', '32도 풍속 7m/s', '35도 습도 40% 습도 50%']) {
  assert.equal(parse(prompt).ok, false, prompt);
}
const chilly = D.plan(p, [e('heat', 0, { amount: 20 })]);
assert.ok(chilly.data.sweat.every((x) => x === 0));
for (let minute = 0; minute <= climateRun.n; minute++) {
  const h = D.thermalAt(climateRun, minute);
  eq(climateRun.data.evap[minute], h.required);
  eq(climateRun.data.ceiling[minute], h.capacity);
}
const humid = D.compare(p, [{ ...climate, humidity: 95 }, watts], [{ ...climate, humidity: 15 }, watts]);
assert.ok(humid.effects.ceiling.delta < 0 && humid.effects.evap.delta > 0);
assert.ok(humid.current.flags.includes('evaporation'));
eq(humid.effects.sweat.delta, 0);
const composition = e('meal', 0, { amount: 60, fat: 15, protein: 20, fiber: 5 });
matches(
  '탄수화물 60g 단백질 20g 지방 15g 식이섬유 5g 먹고 30분 후 20분 산책',
  [composition, e('walk', 30, { amount: 3.6, duration: 20 })],
  'glucose',
);
matches('60 g carbs, 20 grams of protein, 15 g fat, 5 g fiber', [composition], 'glucose');
matches('60g carbs 20g protein 15g fat 5g fibre', [composition], 'glucose');
matches('식이섬유 5그램 지방 15g 단백질 20g 탄수화물 60g', [composition], 'glucose');
for (const input of [
  '탄수화물 50g 식이섬유 50g',
  '30g protein',
  'meal with 10g of fat',
  '50g carbs, 1g fat, 5g fat',
  '탄수 30g 단백질 140그램',
]) {
  assert.equal(parse(input).ok, false, input);
}
// The clock belongs to the next action or a later reading. It must
// not silently postpone the drink or create a sample for a measurement.
for (const stamp of ['9시 20분', '오전 아홉 시 이십 분', '09:20', '9시20분']) {
  const begin = '물 250mL 마시고 ' + stamp + '에 ';
  const route = parse(begin + '소변', { start: 490 });
  assert.deepEqual(route.events, [e('water', 0, { amount: 250 }), e('void', 70)]);
  assert.equal(route.inspect, 70);
  for (const query of ['소변량', '혈당은?', '현재 방광의 수분']) {
    const measure = parse(begin + query, { start: 490 });
    assert.deepEqual(measure.events, route.events.slice(0, 1), begin + query);
    assert.equal(measure.inspect, 70);
  }
}
assert.deepEqual(parse('물 250mL를 9시 20분에 마시면 혈당은?').events, [e('water', 80, { amount: 250 })]);
assert.deepEqual(parse('물 250mL 마시고 자정에 소변', { start: 1430 }).events, [
  e('water', 0, { amount: 250 }),
  e('void', 10),
]);
assert.equal(parse('물 250mL 마시고 9시 칠십 분에 소변').error, 'time');
matches(
  '어제 4시간밖에 못 잤어. 아침 8시에 밥 한 공기 먹고 30분 뒤 20분 산책할 때 혈당은?',
  [e('sleep', 0, { amount: 4 }), e('meal'), e('walk', 30, { amount: 3.6, duration: 20 })],
  'glucose',
);
matches(
  '아침 일곱시에 밥 먹은 다음 1시간 30분 뒤 20분 달리기',
  [e('meal'), e('run', 90, { duration: 20 })],
  'glucose',
  420,
);
matches(
  '5시간 자고 10km를 1시간 동안 달리면',
  [e('sleep', 0, { amount: 5 }), e('run', 0, { amount: 10, duration: 60 })],
  'hr',
);
matches(
  '지금 탄수화물 70g을 먹고 30분 후 시속 5km로 25분 걷기',
  [e('meal', 0, { amount: 70 }), e('walk', 30, { amount: 5, duration: 25 })],
  'glucose',
);
matches(
  '8:30에 커피 마시고 12시에 점심 먹고 오후 1시 반에 30분 걷기',
  [e('coffee', 30), e('meal', 240), e('walk', 330)],
  'glucose',
);
matches(
  '더운 날 34도에서 30분 동안 달리고 커피 한잔',
  [e('heat', 0, { amount: 34, duration: 30 }), e('run'), e('coffee', 30)],
  'hr',
);
matches(
  '35도에서 러닝 30분 후 물 500ml',
  [e('heat', 0, { amount: 35, duration: 30 }), e('run'), e('water', 30, { amount: 500 })],
  'hr',
);
matches(
  'cycle for 25 min in 32 °C, drink 500 mL water',
  [e('cycle', 0, { duration: 25 }), e('heat', 0, { amount: 32, duration: 25 }), e('water', 25, { amount: 500 })],
  'hr',
);
matches(
  '카페인 150mg과 물 0.5L를 마시고 1시간 뒤 자전거 20km/h로 30분 타기',
  [e('coffee', 0, { amount: 150 }), e('water', 0, { amount: 500 }), e('cycle', 60, { amount: 20, duration: 30 })],
  'hr',
);
matches('오전 9시부터 한시간 동안 심한 스트레스', [e('stress', 60, { amount: 8, duration: 60 })], 'hr');
matches('경사 7.5%에서 시속 5km로 25분 걷기', [e('walk', 0, { amount: 5, grade: 7.5, duration: 25 })], 'hr');
matches('시속 9km로 5% 오르막에서 10분 달리기', [e('run', 0, { amount: 9, grade: 5, duration: 10 })], 'hr');
matches(
  'walk at 4.5 km/h on a 3% grade for 20 min',
  [e('walk', 0, { amount: 4.5, grade: 3, duration: 20 })],
  'hr',
);
matches(
  'run at 10 km/h with incline of 2% for 15 min',
  [e('run', 0, { amount: 10, grade: 2, duration: 15 })],
  'hr',
);
matches('걷기 20분 후 10분 달리면?', [e('walk', 0, { duration: 20 }), e('run', 20, { duration: 10 })], 'hr');
matches('걷기 30분, 휴식 10분, 걷기 30분', [e('walk'), e('walk', 40)], 'hr');
matches('아침을 먹고 산책하면 심박수는?', [e('meal'), e('walk', 0, { amount: 3.6 })], 'hr');
matches(
  '커피 120mg을 20분 동안 마시고 2시간 후 커피 80mg',
  [e('coffee', 0, { amount: 120, duration: 20 }), e('coffee', 140, { amount: 80 })],
  'caffeine',
);
matches('100 mg coffee over 20 min, then walk 30 min', [e('coffee', 0, { duration: 20 }), e('walk', 20)], 'hr');
matches('커피 100mg을 20분에 걸쳐 마신 뒤 30분 걷기', [e('coffee', 0, { duration: 20 }), e('walk', 20)], 'hr');
matches('수면 4시간, 커피 두 잔', [e('sleep', 0, { amount: 4 }), e('coffee', 0, { amount: 200 })], 'caffeine');
matches(
  '고강도 근력 운동 25분을 하면 칼로리가 얼마나 소모될까?',
  [e('lift', 0, { amount: 7, duration: 25 })],
  'energy',
);
matches(
  'I slept four hours last night, went for a 20 minute jog and drank 400ml of water',
  [e('sleep', 0, { amount: 4 }), e('run', 0, { amount: 7.5, duration: 20 }), e('water', 20, { amount: 400 })],
  'hr',
);
matches(
  'Eat 70g of carbs, walk 20 min 30 min later',
  [e('meal', 0, { amount: 70 }), e('walk', 30, { duration: 20 })],
  'glucose',
);
matches('2 cups of coffee at 8am then 30 min run at 10am', [e('coffee', 0, { amount: 200 }), e('run', 120)], 'hr');
matches(
  'run for half an hour and then drink 0.5 liters of water',
  [e('run'), e('water', 30, { amount: 500 })],
  'hr',
);
matches('실내 자전거 100W로 20분', [erg], 'oxygen');
matches('실내 자전거 100W로 20분, 1회 박출량', [erg], 'stroke');
matches('100W cycling for 20 minutes, oxygen pulse', [erg], 'o2Pulse');
for (const [text, minute] of [
  ['실내 자전거 100W 10분 후 산소맥', 10],
  ['실내 자전거 100W로 20분 타고 5분 뒤 1회 박출량', 25],
  ['20분 걸은 뒤 5분 후 심박수', 25],
  ['탄수화물 60g 먹고 45분 후 혈당', 45],
  ['식후 2시간 혈당', 120],
  ['커피 100mg을 마시고 14시간 뒤 카페인 농도', 840],
  ['glucose 70 minutes after a 60g carb meal', 70],
  ['heart rate after 20 minutes of running', 20],
  ['oxygen pulse 10 minutes after cycling at 100 W for 30 minutes', 40],
]) {
  const result = parse(text);
  assert.ok(result.ok, text);
  assert.equal(result.events[0].at, 0, text);
  assert.equal(result.inspect, minute, text);
}
assert.equal(parse('탄수화물 60g 섭취 25시간 후 혈당').ok, false);
assert.equal(parse('탄수화물 60g 섭취 20분 뒤 1시간 후 혈당').ok, false);
assert.equal(parse('실내 자전거 100W 10분 후 산소맥').events[0].duration, 10);
assert.equal(parse('식후 2시간 혈당', { after: 20 }).inspect, 140);
matches('실내 자전거 100W 90rpm으로 20분', [{ ...erg, rpm: 90 }], 'oxygen');
matches(
  '자전거 125와트 분당 85회전 15분 타고 물 500mL',
  [e('ergometer', 0, { amount: 125, duration: 15, rpm: 85 }), e('water', 15, { amount: 500 })],
  'oxygen',
);
matches(
  'ride a bike at 150 watts at 100 rpm for 15 min',
  [e('ergometer', 0, { amount: 150, rpm: 100, duration: 15 })],
  'oxygen',
);
matches('cycle ergometer 80 W for 20 minutes', [{ ...erg, amount: 80 }], 'oxygen');
matches('30 min stationary bike', [{ ...erg, duration: 30 }], 'oxygen');
for (const label of [
  'Cycle on a stationary bike at 100 W for 10 minutes',
  'Cycle for 10 minutes on the exercise bike at 100 W',
  'Biking at 100 watts on an indoor bicycle for 10 min',
  '실내 자전거로 100W로 10분 동안 자전거 타기',
]) matches(label, [{ ...erg, duration: 10 }], 'oxygen');
matches(
  'cycle 120W 10 min, then cycle 160W 8 min',
  [e('ergometer', 0, { amount: 120, duration: 10 }), e('ergometer', 10, { amount: 160, duration: 8 })],
  'oxygen',
);
matches('run 5 km at 10 km/h', [e('run', 0, { amount: 10 })], 'hr');
matches('After eating 60g carbs, go for a 30-minute walk.', [e('meal'), e('walk')], 'glucose');
matches('가만히 쉬기', [], 'hr');
assert.deepEqual(parse('45분 뒤 밥 먹기', { after: 50 }).events, [e('meal', 95)]);
assert.deepEqual(parse('커피 한 잔').assumptions, [['portion']]);
for (const prompt of [
  '',
  '!',
  '가'.repeat(481),
  '등산 후 커피 한 잔',
  '걷기 말고 달리기',
  '물 한잔 마시고 양을 비교해줘',
  '심장병이 있는데 달리기 15분',
  '50g 단백질 먹고 걷기',
  '밥 200g 먹고 걷기',
  '5일 달리기',
  '운동 45분',
  '약을 먹고 30분 걸을까?',
  '달리기 -20분',
  '현재 60kg이고 30분 달린다면?',
  '커피와 소주',
  '밥먹고 인슐린 2단위 주사',
  '내일 날씨는?',
  'run 5 mph',
  'walk uphill for 10 min',
  '경사 16% 걷기',
  '경사 5도에서 걷기',
  'cycle 20 minutes at 6% grade',
  'cycling 120W 25 km/h',
  '25분 100와트로 걷기',
  '자전거 80rpm 20분',
  '실내 자전거 120 W 120 rpm',
  'bike 40W 10 minutes',
  '100W cycling 5 km in 15 minutes',
  'cycle 350W 20 min',
  'walk for 200 minutes',
  'run at 25:00',
  'walk or run',
  'walk for 30 min without water',
  'drink 2l water',
  'walk<script>alert(0)</script>',
  '하루에 2~3잔의 커피',
  '밤에 수면',
  '마라톤 42km 달리기',
  '열두 시간 자고 낮잠 1시간',
  '달리기 20분, 걷기 3시간 반',
])
  assert.equal(parse(prompt).ok, false, prompt);

require('../src/human_worldmodel/studio3d/assets/hwm_language.js');
async function testLanguageBoundary() {
  const { create, suggest, verified } = globalThis.HWMStudio.LanguagePack;
  const off = create();
  assert.equal(off.info().enabled, false);
  assert.deepEqual(await off.analyze('반 시간 걷기'), parse('반 시간 걷기'));
  await assert.rejects(verified(new Blob(['wrong bundle'])), /integrity/);
  await assert.rejects(off.install('download'), /unavailable/);
  assert.equal(off.info().saved, false);
  let calls = 0;
  const guess = async (phrase) => {
    calls++;
    return phrase.includes('라떼') ? 'coffee' : 'cycle';
  };
  for (const phrase of [
    '인슐린 맞고 라떼 한 잔',
    '커피 말고 라떼나 홍차',
    '<script>water</script>',
    'sleep',
    '  ',
    'x'.repeat(500),
  ]) {
    assert.equal((await suggest(phrase, {}, guess)).ok, false);
  }
  assert.equal(calls, 0);
  const proposed = await suggest('라떼 2잔 마시고 페달을 30분 밟았어', {}, guess);
  assert.equal(proposed.suggested, 2);
  assert.deepEqual(proposed.events, [e('coffee', 0, { amount: 200 }), e('cycle', 0, { duration: 30 })]);
  assert.equal((await suggest('라떼 12잔', {}, guess)).ok, false);
  assert.equal((await suggest('카페에 있었어', {}, async () => '<img>')).ok, false);
  assert.equal((await suggest('모르는 문장', {}, async () => null)).ok, false);
}
testLanguageBoundary().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

// Locked treadmill pressure formula, including active recovery and
// an optional same-test update that cannot score its own input.
{
  const walk = (v, d, g, at) => e('walk', at, { amount: v, grade: g, duration: d });
  const bouts = [walk(4, 2, 1, 0), walk(5, 3, 2, 2), walk(5, 3, 8, 5), walk(3.218688, 2, 0, 8)];
  const sbp = D.walkingPressure(115, bouts, 10);
  const flat = D.walkingPressure(
    115,
    bouts.map((x) => ({ ...x, grade: 0 })),
    10,
  );
  const stop = D.walkingPressure(115, bouts.slice(0, 3), 10);
  const target = 5.25 + (7.75 * ((4 * 1000) / 60) * (0.1 + 0.018)) / 3.5;
  eq(sbp[0], 115);
  eq(sbp[2], 115 + target * (1 - Math.exp(-2 / 1.25)));
  eq(stop[8], sbp[8]);
  eq(stop[10], 115 + (sbp[8] - 115) * Math.exp(-2 / 3.5));
  assert.ok(sbp[2] < sbp[5] && sbp[5] < sbp[8] && sbp[8] > sbp[9] && sbp[9] > sbp[10]);
  assert.ok(sbp[10] > stop[10] && sbp[8] > flat[8]);
  assert.deepEqual(D.afterWarmup(sbp, sbp[2] - 5), [sbp[5] - 2, sbp[8] - 2]);
  assert.deepEqual(D.afterWarmup(sbp, sbp[2] + 60), [sbp[5] + 12, sbp[8] + 12]);
  assert.deepEqual(D.walkingPressure(115, [e('coffee')], 10), new Float64Array(11).fill(115));
  assert.throws(() => D.walkingPressure(155.1, bouts, 10), /sbp/);
  assert.throws(() => D.walkingPressure(115, bouts, 9), /time/);
  assert.throws(() => D.walkingPressure(115, bouts, 10, NaN), /cost/);
  assert.throws(() => D.afterWarmup(sbp, NaN), /warmup/);
}

// Walking response is isolated from unsupported pressure effects, including
// unsupported prompts and uploaded observations.
{
  const bouts = [e('walk', 0, { amount: 4.8, duration: 8, grade: 4 })];
  const lhs = D.plan({ sbp: 115 }, bouts, 10);
  assert.deepEqual(lhs.data.sbp, D.walkingPressure(115, bouts, 10));
  assert.deepEqual(D.plan({ sbp: 115 }, [...bouts, e('coffee')], 10).data.sbp, lhs.data.sbp);
  assert.ok(lhs.data.sbp[8] > lhs.data.sbp[10]);
  assert.ok(lhs.data.sbp[8] > D.plan({ sbp: 115 }, [{ ...bouts[0], grade: 0 }], 10).data.sbp[8]);
  assert.throws(() => D.plan({ sbp: 156 }, bouts, 10), /sbp/);
  assert.deepEqual(D.parseMeasurements('minute,sbp\n8,145'), [{ minute: 8, sbp: 145 }]);
  assert.throws(() => D.parseMeasurements('minute,sbp\n8,301'), RangeError);
  assert.equal(D.evaluate(lhs, [{ minute: 8, sbp: lhs.data.sbp[8] + 3 }], 'sbp').mae, 3);
  matches('경사 4%로 8분 걷고 2분 후 혈압', bouts, 'sbp');
  assert.equal(parse('경사 4%로 8분 걷고 2분 후 혈압').inspect, 10);
  assert.equal(parse('walk at 5 km/h for 8 min, blood pressure 2 min later').focus, 'sbp');
  for (const text of [
    '커피 마시고 혈압',
    '걷기 후 이완기압',
    '고혈압일 때 5분 걷기',
    'blood pressure after 100 W cycling',
    'walk 5 min, diastolic BP',
    'walk with low blood pressure',
  ])
    assert.equal(parse(text).ok, false);
}

// Chart windows carry absolute minute coordinates throughout. Fit must
// include observations on either side of a delayed exposure and ignore other
// signals and out-of-horizon readings. The simulator still covers the day.
require('../src/human_worldmodel/studio3d/assets/hwm_world_view.js');
{
  const { graphRange } = globalThis.HWMStudio.WorldView;
  const walk = [{ kind: 'walk', amount: 4, grade: 4, duration: 8, at: 180 }];
  for (const reverse of [false, true]) {
    const result = D.compare(p, reverse ? [] : walk, reverse ? walk : []);
    const state = { points: [], metric: 'sbp', minute: 190, result };
    const narrow = graphRange(state);
    assert.equal(narrow[1] - narrow[0], 30);
    assert.ok(narrow[0] < 180 && narrow[1] > 190);
    state.minute = 0;
    const wide = graphRange(state);
    assert.deepEqual(wide, [0, narrow[1]]);
    state.minute = 190;
    state.scrubbingChart = true;
    assert.deepEqual(graphRange(state), wide);
    state.scrubbingChart = false;
    assert.deepEqual(graphRange(state), narrow);
    state.points = [
      { minute: 0, hr: 70 },
      { minute: 130, sbp: 110 },
      { minute: 280, sbp: 122 },
      { minute: 560, sbp: 100 },
    ];
    const [a, b] = graphRange(state);
    assert.ok(0 < a && a <= 130 && 280 <= b && b < result.current.n);
    state.plotMode = '120';
    assert.deepEqual(graphRange(state), [130, 250]);
    state.minute = result.current.n;
    assert.deepEqual(graphRange(state), [state.minute - 120, state.minute]);
    state.plotMode = 'all';
    assert.deepEqual(graphRange(state), [0, state.minute]);
  }
  const short = { metric: 'hr', points: [], minute: 10, result: D.compare(p, [], [], 480, 18) };
  assert.deepEqual(graphRange(short), [0, 18]);
  short.plotMode = '120';
  assert.deepEqual(graphRange(short), [0, 18]);
}

// Lock a respiratory volume assumption before testing against upright
// ergometry and walking. Oxygen delivered here is relative to rest.
{
  const b = D.breathVolumes;
  assert.deepEqual(b(500, 14, 14, 0, 0), { ventilation: 7, tidal: 500 });
  eq(b(500, 14, 18, 0, 0, 4).tidal, 500);
  eq(b(500, 14, 24, 1.2, 0.65).ventilation, 37);
  eq(b(500, 14, 24, 1.2, 0.65).tidal, 37000 / 24);
  eq(b(500, 14, 35, 2, 0.825).ventilation, 65);
  eq(b(500, 14, 45, 3, 1).ventilation, 106);
  assert.throws(() => b(400, 12, 0, 1, 0.3), RangeError);
  assert.throws(() => b(400, 12, 20, NaN, 0.3), RangeError);
  assert.throws(() => b(400, 12, 20, 1, 1.1), RangeError);
}

// Ventilation and tidal volume must stay consistent when events overlap,
// when a prior observation is changed, and throughout recovery.
{
  const sim = D.plan(
    { tidal: 630, breaths: 17 },
    [
      e('walk', 0, { duration: 10 }),
      e('run', 10, { duration: 10 }),
      e('heat', 5, { duration: 20 }),
      e('stress', 4, { duration: 12 }),
    ],
    120,
  ).data;
  eq(sim.ventilation[0], 10.71);
  assert.ok(sim.tidal[20] > sim.tidal[10]);
  for (const [i, v] of sim.tidal.entries()) eq(v * sim.breaths[i], 1000 * sim.ventilation[i]);
  eq(sim.tidal[120], 630, 0.01);
  assert.throws(() => D.plan({ tidal: 1400 }, []), /tidal/);
  assert.ok(D.plan({ mass: 145, fitness: 80 }, [e('run', 0, { amount: 19 })]).flags.includes('volume'));
  assert.deepEqual(D.parseMeasurements('minute,ventilation,tidal\n0,9.6,640'), [
    { minute: 0, ventilation: 9.6, tidal: 640 },
  ]);
  assert.throws(() => D.parseMeasurements('minute,tidal\n0,0.5'), RangeError);
  for (const [sentence, signal, at] of [
    ['실내 자전거 100W로 5분 후 1회 호흡량', 'tidal', 5],
    ['시속 5km로 15분 걷고 3분 뒤 분당 환기량', 'ventilation', 18],
    ['walk for 10 minutes, minute ventilation 3 min later', 'ventilation', 13],
    ['run for 5 min, tidal volume', 'tidal', undefined],
  ]) {
    const parsed = globalThis.HWMStudio.ScenarioPrompt.parse(sentence);
    assert.equal(parsed.focus, signal);
    assert.equal(parsed.inspect, at);
  }
}

// The experimental response must leave fasting, seated and unrelated
// exercise paths alone. Intake duration may be specified independently.
{
  const standard = e('meal', 0, { amount: 75, gi: 0.65, protein: 14.5, fat: 6.78 });
  const timed = { ...standard, duration: 10 };
  const walk = e('walk', 15, { duration: 30, amount: 5.7 });
  const both = [timed, walk],
    opt = { walkGlucose: true, mass: 68 };
  const plan = (items, use = true) => D.plan(use ? opt : { mass: 68 }, items, 120, 540).data;
  for (const d of [121, -1, 2.5, NaN, Infinity]) assert.throws(() => e('meal', 0, { duration: d }), /eating/);
  assert.deepEqual(D.check([{ ...standard, duration: 0 }]), [standard]);
  assert.throws(() => D.check([{ ...timed, at: 1431 }]), /time/);
  assert.throws(() => D.personOf({ walkGlucose: 'no' }), /walkGlucose/);
  assert.deepEqual(D.personOf({ walkGlucose: false }), D.personOf({}));
  eq(D.walkGlucoseTarget(12, 0), 0);
  eq(D.walkGlucoseTarget(9.5, 15), ((0.45 * 9.5 * 1.25) / 1.88) * (1 - Math.exp(-7.5)));
  eq(D.walkGlucoseTarget(30, 5), D.walkGlucoseTarget(9.6, 5));
  assert.ok(D.walkGlucoseTarget(9.5, 25) < 0.4);
  for (const items of [
    [],
    [timed],
    [walk],
    [timed, e('run', 15)],
    [timed, e('ergometer', 15)],
    [walk, { ...timed, at: 60 }],
  ]) {
    assert.deepEqual(plan(items), plan(items, false));
  }
  const early = plan(both),
    regular = plan(both, false);
  assert.deepEqual(early.glucose.slice(0, 16), regular.glucose.slice(0, 16));
  assert.ok(early.glucose[30] < regular.glucose[30] - 10);
  assert.ok(early.glucose[75] > regular.glucose[75]);
  // Trace renal excretion changes with circulating glucose.
  assert.deepEqual(early.glucoseLoss.slice(0, 16), regular.glucoseLoss.slice(0, 16));
  assert.ok(early.glucoseLoss[30] < regular.glucoseLoss[30]);
  for (const key of Object.keys(early))
    if (!['glucose', 'insulin', 'glucoseLoss'].includes(key)) assert.deepEqual(early[key], regular[key]);
  const split = plan([timed, { ...walk, duration: 5 }, { ...walk, at: 20, duration: 25 }]);
  assert.deepEqual(early.glucose, split.glucose);
  const faster = plan([{ ...standard, duration: 1 }]);
  const slower = plan([{ ...standard, duration: 60 }]);
  assert.ok(faster.gut[1] > 74 && faster.gut[1] <= 75);
  assert.ok(slower.gut[1] > 1.24 && slower.gut[1] <= 1.25);
  assert.ok(faster.glucose[10] > slower.glucose[10]);
  assert.notDeepEqual(plan([standard]).glucose, plan([timed]).glucose);
  for (const duration of [1, 10, 60, 120])
    for (const grams of [1, 75, 160]) {
      const trace = plan([{ ...standard, duration, amount: grams }, walk]);
      assert.ok(trace.glucose.every((g) => Number.isFinite(g) && g >= 0));
      assert.ok(trace.gut.every((g) => Number.isFinite(g) && g >= 0 && g <= grams + 1e-6));
    }
}

// A duration attached to intake changes both the dose curve and the start
// of a later activity. An exercise duration must never migrate to the meal.
for (const prompt of [
  '탄수화물 75g을 10분 동안 먹고 5분 뒤 시속 5.7km로 30분 걷기',
  'eat 75g carbs over 10 min then 5 min later walk for 30 min',
]) {
  const parsed = parse(prompt);
  assert.equal(parsed.ok, true, prompt);
  assert.deepEqual(
    parsed.events.map((x) => [x.kind, x.at, x.duration]),
    [
      ['meal', 0, 10],
      ['walk', 15, 30],
    ],
  );
  assert.equal(parsed.events[0].amount, 75);
}
assert.equal(parse('탄수화물 60g을 10분 동안 먹고 2시간 후 혈당').inspect, 130);
assert.equal(parse('탄수화물 75g을 121분 동안 먹고 5분 뒤 걷기').error, 'eating');
assert.equal(parse('탄수화물 50g 먹고 10분 동안 걷기').events[0].duration, undefined);

require('../src/human_worldmodel/studio3d/assets/hwm_postmeal_data.js');
require('../src/human_worldmodel/studio3d/assets/hwm_meal_walk.js');
{
  const { MealWalk, PostmealData } = globalThis.HWMStudio;
  assert.equal(PostmealData.cases.length, 6);
  for (const [index, row] of PostmealData.cases.entries()) {
    for (const mode of ['model', 'timed', 'quick']) {
      const { events, pinned, mealTrial, signal, trialMinute } = MealWalk.schedule(index, mode, 4);
      assert.equal(trialMinute, 60);
      assert.equal(signal, 'glucose');
      assert.equal(mealTrial.early, mode === 'quick');
      assert.deepEqual([events[0]], pinned);
      assert.notEqual(events[0], pinned[0]);
      const readings = [pinned, events].map((items) => {
        const { data } = D.plan({ ...row.person, walkGlucose: mealTrial.early }, items, 120, 540);
        return Array.from({ length: 9 }, (_, i) => data.glucose[i * 15]);
      });
      for (const line of ['delta', 'walk', 'sit']) {
        const drawn = MealWalk.byArm(row[mode], line);
        assert.equal(drawn.length, 9);
        MealWalk.byArm(readings, line).forEach((v, i) => eq(v, drawn[i], 0.00101));
      }
    }
  }
}

// Files hold only solver inputs. No internal state keys, observations,
// or untrusted plan strings may flow through to the UI or the solver.
require('../src/human_worldmodel/studio3d/assets/hwm_scenario.js');
{
  const F = globalThis.HWMStudio.ScenarioFile;
  const state = {
    events: [
      e('meal', 0, { amount: 69.64, protein: 10.5, fiber: 6.25, fat: 7.1, duration: 10 }),
      e('walk', 15, { duration: 30, amount: 5.688 }),
      e('coffee', 66, { duration: 20 }),
    ],
    metric: 'glucose',
    start: 1439,
    minute: 840,
    shortRun: false,
    horizon: 840,
    assumed: [['gi'], ['amount']],
    pinned: [e('heat', 0, { humidity: 47, air: 0.45 }), e('ergometer', 0, { rpm: 76.5 })],
    person: D.personOf({
      thermalSweat: true,
      walkGlucose: true,
      cycleReading: { rest: 13.75, active: 18 },
      walkReading: { speed: 4, slope: 1, pulse: 110 },
      mass: 61.25,
    }),
    pair: true,
    delta: true,
    points: [{ minute: 30, glucose: 131.255 }],
    prompt: 'private draft',
    camera: {},
    result: {},
    history: [{ id: 'abc' }],
  };
  const template = F.parse(F.serialize(state));
  assert.equal(template.person, undefined);
  assert.deepEqual(template.reference, state.pinned);
  assert.deepEqual(template.assumptions, [['gi'], ['amount'], []]);
  const saved = F.serialize(state, true);
  assert.doesNotMatch(saved, /131\.255|points|draft|history|camera|result/);
  const both = F.parse(saved),
    other = D.personOf({ hr: 70 });
  const restored = F.settings(both, other, true);
  assert.deepEqual(restored.person, state.person);
  assert.deepEqual(restored.events, state.events);
  assert.equal(restored.pair, true);
  assert.deepEqual(F.settings(both, other, false).person, other);
  assert.deepEqual(F.settings(template, other, true).person, other);
  assert.deepEqual(
    D.plan(state.person, state.events, state.horizon, state.start).data,
    D.plan(restored.person, restored.events, restored.horizon, restored.start).data,
  );
  const paired = { ...state, pinned: null, referencePerson: other };
  assert.deepEqual(F.settings(F.parse(F.serialize(paired, true)), p, true).referencePerson, other);
  assert.equal(F.settings(F.parse(F.serialize(paired, true)), p, false).pair, false);
  assert.equal(F.parse(F.serialize(paired)).paired, false);
  const short = {
    ...state,
    events: [e('walk', 0, { duration: 5 })],
    pinned: [],
    assumed: [],
    shortRun: true,
    horizon: 0,
    minute: 18,
  };
  assert.equal(F.parse(F.serialize(short)).minute, 18);
  const reject = (patch) =>
    assert.throws(() => F.parse(JSON.stringify({ ...both, ...patch })), JSON.stringify(patch));
  for (const patch of [
    { version: 1.1 },
    { format: 'unknown' },
    { extra: [] },
    { start: 1440 },
    { minute: 841 },
    { minute: 5.5 },
    { assumptions: [['x']] },
    { assumptions: [['gi', 'gi'], [], []] },
    { assumptions: [[], ['<script>'], []] },
    { referencePerson: other },
    { paired: 1 },
    { delta: 'true' },
    { metric: 'constructor' },
    { metric: ['glucose'] },
    { events: [Array(4)] },
    { events: [{ kind: ['meal'], at: 0, amount: 40, gi: 0.65 }] },
    { reference: [{ kind: 'meal', amount: 80, at: 0 }] },
    { reference: [{ ...e('walk'), notes: 'raw text' }] },
    { reference: [e('walk'), e('cycle')] },
    { reference: [e('meal', 1440)] },
    { reference: Array(17).fill(e('meal')) },
    { reference: [{ ...e('water'), amount: '200' }] },
    { person: { ...p, tags: 'test' } },
    { person: { ...p, walkReading: { ...state.person.walkReading, id: 1 } } },
    { person: { ...p, mass: null } },
    { person: { ...p, age: 10 } },
    { shortRun: true },
    { horizon: 61 },
  ])
    reject(patch);
  assert.throws(() => F.parse(' '.repeat(F.maxBytes + 1)), /size/);
  assert.throws(() => F.parse('{"__proto__":{},' + saved.slice(1)));
  assert.throws(() => F.parse(saved.replace('"amount": 69.64', '"amount": 1e888')));
  assert.throws(() => F.parse(''));
}

// Read the modeled carbohydrate balance for each meal independently.
// Retaining liquid and solid masses must agree with the production trace.
{
  const beverage = (rate, at = 0, g = 50, duration = 5) => e('meal', at, { amount: g, duration, drinkRate: rate });
  for (const bad of [0.5, 4.1, NaN, '3', Infinity, null]) assert.throws(() => beverage(bad), /drink/);
  for (const extra of [{ gi: 0.8 }, { duration: 0 }, { protein: 10 }, { fat: 1 }, { fiber: 3 }])
    assert.throws(() => e('meal', 0, { drinkRate: 2, ...extra }), /drink/);
  assert.throws(() => e('coffee', 0, { drinkRate: 2 }), /drink/);
  assert.throws(() => D.referenceTrace(p, [beverage(2)], [], 60), /drink/);
  assert.throws(() => D.digestion([], 1441), /time/);
  assert.deepEqual(D.digestion([]), []);
  const trial = e('meal', 0, { drinkRate: D.drinkRate.value });
  assert.equal(trial.duration, 5);
  assert.equal(trial.gi, 1);
  const meals = [
    e('meal', 2, { amount: 45, fat: 25, fiber: 4.5 }),
    beverage(1, 15, 60, 10),
    beverage(4, 58, 100),
    e('meal', 91, { duration: 120, amount: 160, gi: 0.45 }),
  ];
  const list = [e('sleep'), ...meals, e('walk', 3, { duration: 100 })];
  const course = D.digestion(list, 1440);
  assert.deepEqual(
    course.map((c) => c.available),
    [40.5, 60, 100, 160],
  );
  const gut = D.plan({ walkGlucose: true, mass: 93, glucose: 85 }, list, 1440, 1320).data.gut;
  for (let t = 0; t < gut.length; t++) {
    let actual = 0;
    for (const row of course) {
      const { solid, liquid, stomach, intestine, absorbed, consumed } = row;
      eq(stomach[t], solid[t] + liquid[t]);
      eq(stomach[t] + intestine[t] + absorbed[t], consumed[t]);
      if (t <= row.event.at) eq(consumed[t], 0);
      if (t >= row.event.at + (row.event.duration || 46)) eq(consumed[t], row.available);
      if (t) assert.ok(absorbed[t] >= absorbed[t - 1] - 1e-10);
      for (const x of [solid, liquid, stomach, intestine, absorbed, consumed]) assert.ok(x[t] >= 0);
      if (row.event.drinkRate) eq(solid[t], 0);
      actual += stomach[t] + intestine[t];
    }
    eq(gut[t], actual);
  }
  // Splitting a continuous drink should not grant a second delivery capacity.
  for (const rate of [1, 2.5, 4]) {
    const whole = [beverage(rate, 0, 100, 10)],
      split = [beverage(rate), beverage(rate, 5)];
    const a = D.plan(p, whole, 360).data,
      b = D.plan(p, split, 360).data;
    const row = D.digestion(whole, 360)[0];
    for (let t = 0; t <= 360; t++) {
      eq(a.glucose[t], b.glucose[t]);
      eq(a.gut[t], b.gut[t]);
      if (t)
        assert.ok(
          row.consumed[t] - row.stomach[t] - (row.consumed[t - 1] - row.stomach[t - 1]) <= rate / 4 + 1e-8,
        );
    }
    eq(row.stomach[30] - row.stomach[31], rate / 4);
  }
}

// A request for anatomy on its own preserves the current clock. A drink
// scheduled with an elapsed time uses the last sip as the time origin.
for (const question of [
  '위 3D',
  '위가 어떻게 움직이는지 보여줘',
  '소화 과정을 보여줘',
  '연동 운동',
  'show my stomach in 3D',
]) {
  const p = parse(question);
  assert.equal(p.view, 'gastric-lab', question);
  assert.equal(p.keep, true);
  assert.deepEqual(p.events, []);
}
for (const prompt of [
  '포도당 음료 50g을 5분 동안 마시고 30분 후 소화 과정',
  '50g glucose drink over 5 min, 30 min later show digestion',
]) {
  const p = parse(prompt);
  assert.equal(p.view, 'gastric-lab');
  assert.equal(p.inspect, 35);
  assert.equal(p.focus, 'gut');
  assert.deepEqual(p.events, [D.makeEvent('meal', 0, { amount: 50, duration: 5, gi: 1, drinkRate: 2.5 })]);
  assert.deepEqual(p.assumptions, [[]]);
}
{
  const p = parse('포도당 음료 50g 마시고 한시간 후 인슐린');
  assert.equal(p.focus, 'insulin');
  assert.equal(p.inspect, 65);
  assert.deepEqual(p.assumptions, [['duration']]);
  const q = parse('탄수화물 60g 먹고 30분 후 위 움직임');
  assert.equal(q.inspect, 30);
  assert.equal(q.events[0].drinkRate, undefined);
}
for (const question of [
  '위암 위 3D',
  '탄수화물 50g 위염',
  '위마비 소화 과정',
  'show my stomach in 3D with reflux',
  '50 g glucose drink for gastroparesis',
  '위 3D와 좌심실 3D',
]) {
  assert.equal(parse(question).ok, false, question);
}

for (const q of ['뇌파를 보여줘', '수면 단계', '3D 뇌', 'show sleep EEG', 'sleep stages']) {
  const result = parse(q);
  assert.equal(result.view, 'sleep-lab', q);
  assert.equal(result.keep, true);
  assert.deepEqual(result.events, []);
}
for (const q of ['어제 4시간 자고 3D 뇌파', 'I slept 4h, show sleep stages']) {
  const result = parse(q);
  assert.equal(result.view, 'sleep-lab', q);
  assert.equal(result.focus, 'pressure');
  assert.deepEqual(result.events, [e('sleep', 0, { amount: 4 })]);
}
for (const q of [
  '수면 무호흡 뇌파',
  'epilepsy EEG',
  'sleep apnea EEG',
  '수면 단계와 위 3D',
  'sleep 20h and show EEG',
]) {
  assert.equal(parse(q).ok, false, q);
}

{
  const { ScenarioFile: F } = globalThis.HWMStudio;
  const regular = Array(5).fill(6),
    variable = [8, 4, 8, 4, 6];
  const prior = e('sleep', 0, { earlier: variable.slice(0, -1), amount: 6 });
  const nights = D.sleepSeries(variable);
  eq(nights[0].wake, afterNight);
  for (let i = 1; i < nights.length; i++) {
    eq(nights[i].bed, D.sleepStep(nights[i - 1].wake, 24 - variable[i], false));
    eq(nights[i].wake, D.sleepStep(nights[i].bed, variable[i], true));
  }
  const apple = e('meal', 0, { amount: 75, drinkRate: 2.5 });
  const priorTrace = D.plan(p, [prior, apple]),
    stableTrace = D.plan(p, [e('sleep', 0, { earlier: regular.slice(0, -1), amount: 6 }), apple]);
  eq(priorTrace.data.pressure[0], nights.at(-1).wake * 100);
  assert.notEqual(priorTrace.data.pressure[0], stableTrace.data.pressure[0]);
  for (const key of ['hr', 'insulin', 'glucose']) assert.deepEqual(priorTrace.data[key], stableTrace.data[key]);
  const copy = D.check([prior])[0];
  copy.earlier[0] = 1;
  assert.equal(prior.earlier[0], 8);
  const a = {
    events: [prior, apple],
    metric: 'glucose',
    start: 540,
    minute: 99,
    horizon: 0,
    shortRun: false,
    assumed: [],
    pinned: [e('sleep', 0, { earlier: [8], amount: 8 }), apple],
    person: p,
    pair: true,
    delta: true,
  };
  const data = F.parse(F.serialize(a));
  assert.deepEqual(data.events, a.events);
  assert.deepEqual(data.reference, a.pinned);
  for (const earlier of [null, [], [true], [13], [-1], ['7'], {}, new Array(1), Array(14).fill(7)]) {
    assert.throws(() => e('sleep', 0, { earlier }), /sleepLog/);
    assert.throws(() => F.parse(JSON.stringify({ ...data, events: [{ ...prior, earlier }, apple] })));
  }
  assert.throws(() => e('coffee', 0, { earlier: [8] }));
  assert.throws(() => D.sleepSeries(Array(15).fill(8)), /sleepLog/);
  assert.throws(() => D.sleepSeries([]), /sleepLog/);
  assert.equal(D.sleepSeries(Array(14).fill(8)).length, 14);
  const long = parse('5일간 6시간씩 자고 포도당 음료 75g을 5분 동안 마시고 30분 후 혈당');
  assert.deepEqual(long.events, [e('sleep', 0, { amount: 6, earlier: [6, 6, 6, 6] }), apple]);
  assert.equal(long.inspect, 35);
  for (const text of [
    '일주일 동안 매일 5시간씩 자고 10분 걷기',
    'for the past 7 nights, I slept 5 hours and walked 10 minutes',
    'slept 5 hours a night for 7 nights, 10min walk',
  ]) {
    const plan = parse(text);
    assert.deepEqual(plan.events[0], e('sleep', 0, { amount: 5, earlier: Array(6).fill(5) }), text);
    assert.equal(plan.events[1].duration, 10, text);
  }
  for (const text of ['수면 기록 8/4/8/4/6시간', 'sleep log 8,4,8,4,6h'])
    assert.deepEqual(parse(text).events, [prior]);
  for (const text of [
    '15일간 7시간씩 자고 걷기',
    '수면 기록 8/14/6시간',
    '수면 기록 6/5/7시간, 수면 6시간',
    '수면 기록 6/5/7시간, 약 복용',
    'sleep log 4/7/5h and skip sleep',
    'slept 5h for 0 nights',
    '5일간 5시간 70분씩 잤어',
  ])
    assert.equal(parse(text).ok, false, text);
  for (const text of ['수면과 혈당 연구', 'sleep and glucose']) assert.equal(parse(text).panel, 'study');
}

require('../src/human_worldmodel/studio3d/assets/hwm_sleep_glucose_data.js');
require('../src/human_worldmodel/studio3d/assets/hwm_sleep_glucose.js');
{
  const { SleepGlucose: G, SleepGlucoseData: R } = globalThis.HWMStudio;
  assert.equal(G.replay({ group: 0 }), null);
  assert.deepEqual(
    R.groups.map((g) => g.n),
    [15, 18, 15],
  );
  assert.equal(R.p.glucose, 0.87);
  assert.equal(R.p.insulin, 0.68);
  assert.ok(R.contrasts.insulin.maeModel > R.contrasts.insulin.maeZero);
  for (const signal of [0, 1])
    for (const cycle of [0, 1])
      for (const group of [1, 2]) {
        const trial = G.replay({ signal, cycle, group, reading: 4 });
        assert.equal(trial.minute, 120);
        assert.equal(trial.metric, signal ? 'insulin' : 'glucose');
        assert.deepEqual(trial.events[1], trial.pinned[1]);
        assert.equal(trial.events[0].earlier.length, cycle ? 13 : 6);
        assert.equal(trial.events[0].amount, 6);
        assert.equal(trial.pinned[0].amount, 8);
        assert.ok(trial.pinned[0].earlier.every((h) => h === 8));
        for (const [k, schedule] of [trial.pinned, trial.events].entries()) {
          const plan = D.plan(R.person, schedule, 120, 540);
          const obs = R.times.map((t) => plan.data[trial.metric][t] / (signal ? 1 : 18.0182));
          const result = R.models[k][trial.metric];
          assert.deepEqual(
            obs.map((v) => Number(v.toFixed(3))),
            result.curve,
          );
          assert.equal(
            Number(
              obs
                .slice(1)
                .reduce((acc, v, i) => acc + ((v + obs[i]) * (R.times[i + 1] - R.times[i])) / 2, 0)
                .toFixed(2),
            ),
            result.auc,
          );
        }
      }
}

eq(D.levelWalk(4, 170).cadence, 105.49190889, 1e-7);
eq(D.levelWalk(4, 170).oxygen, 11.79220123, 1e-7);
for (const height of [130, 170, 220]) {
  let last = D.levelWalk(1.6, height);
  for (let i = 17; i <= 65; i++) {
    const next = D.levelWalk(i / 10, height);
    assert.ok(next.cadence > last.cadence && next.oxygen > last.oxygen);
    last = next;
  }
}
assert.ok(D.levelWalk(4, 150).cadence > D.levelWalk(4, 190).cadence);
assert.equal(D.levelWalk(4, 150).oxygen, D.levelWalk(4, 190).oxygen);
for (const args of [[1, 170], [6.6, 170], [4], [NaN, 170], [3, 221], [3, 0]])
  assert.throws(() => D.levelWalk(...args), /levelWalk/);

// Level walks and runs count the preceding minute. Exclude hills,
// and accumulate without rounding at transitions or across rest periods.
{
  const stride = D.levelWalk(4, 170).cadence;
  const flat = e('walk', 3, { amount: 4, duration: 12 });
  const level = { ...flat, levelCost: true };
  const schedule = [
    flat,
    e('walk', 15, { duration: 2, grade: 2 }),
    e('run', 17, { duration: 3 }),
    e('walk', 21, { amount: 4, duration: 5 }),
  ];
  const run = D.plan(p, schedule, 27);
  for (let i = 0; i <= 27; i++) {
    const running = D.levelRun(9).cadence;
    eq(run.data.stepRate[i], (i > 3 && i <= 15) || (i > 21 && i <= 26) ? stride : i > 17 && i <= 20 ? running : 0);
    eq(
      run.data.steps[i],
      (Math.max(0, Math.min(12, i - 3)) + Math.max(0, Math.min(5, i - 21))) * stride +
        Math.max(0, Math.min(3, i - 17)) * running,
    );
  }
  const paired = D.compare(p, [level], [flat]);
  for (const k of ['steps', 'stepRate', 'sbp']) assert.deepEqual(paired.current.data[k], paired.base.data[k]);
  for (const k of ['oxygen', 'hr', 'breaths', 'flow', 'ventilation', 'evap', 'energy'])
    assert.notEqual(paired.effects[k].delta, 0, k);
  const shorter = D.compare({ height: 150 }, [level], [level], 480, 20, { height: 190 });
  assert.ok(shorter.effects.steps.delta > 0);
  assert.equal(D.plan(p, [e('walk', 0, { amount: 1.6 })]).flags.includes('walkRange'), true);
  assert.equal(D.plan(p, [e('walk', 0, { amount: 1.6, levelCost: true })]).flags.includes('walkRange'), false);
  assert.throws(() => D.check([{ ...level, grade: 1 }]), /levelCost/);
  assert.throws(() => D.check([{ ...flat, grade: 1, amount: 1.9 }]), /slowGrade/);
  assert.throws(() => D.check([{ ...flat, levelCost: 1 }]), /levelCost/);
  assert.throws(() => e('run', 0, { levelCost: true }), /levelCost/);
  assert.equal(D.walkMinutes(5000, 4, 180), 49);
  for (const n of [0, 1, -3, 23.5, Infinity, 30000]) assert.throws(() => D.walkMinutes(n, 4, 180), /stepGoal/);
  for (const q of ['시속 4km로 5000보 걷기', '시속 4km 5천 걸음 걸으면?', 'walk 5k steps at 4 km/h']) {
    const plan = parse(q, { height: 180 });
    assert.equal(plan.focus, 'steps');
    assert.equal(plan.events[0].duration, 49);
    assert.ok(plan.roundedSteps);
  }
  for (const q of ['만보', '만 보 걷기', 'walk 10,000 steps', '1만 보 걸으면?']) {
    const plan = parse(q);
    assert.equal(plan.focus, 'steps');
    assert.equal(plan.events[0].duration, D.walkMinutes(10000, 4.8, 170));
  }
  for (const q of ['분당 몇 보', '분당 걸음 수', 'walking cadence', 'steps per minute'])
    assert.equal(parse('산책 20분 ' + q).focus, 'stepRate', q);
  assert.equal(parse('시속 5km로 30분 걸으면 몇 걸음?').focus, 'steps');
  assert.equal(parse('5천 보 걷고 심박수').focus, 'hr');
  const fit = require('../tools/evidence/run_fit.json');
  for (const speed of [6, 9, 11.92, 12.6, 16.2, 20]) {
    const source = Math.max(9, Math.min(16.2, speed));
    const sample = D.levelRun(speed);
    const delta = source / 3.6 - fit.center_m_s;
    eq(sample.source, source);
    eq(sample.cadence, fit.timing[0][0] + fit.timing[1][0] * delta);
    eq(sample.duty, fit.timing[0][1] + fit.timing[1][1] * delta);
    const plain = e('run', 0, { amount: speed, duration: 2 });
    const projected = D.plan(p, [plain]);
    assert.equal(projected.flags.includes('runRange'), source !== speed);
    eq(projected.data.steps[3], 2 * sample.cadence);
    eq(D.plan(p, [{ ...plain, grade: 2 }]).data.steps[3], 0);
  }
  for (const speed of [NaN, Infinity, -1, 5.9, 20.1, '12']) assert.throws(() => D.levelRun(speed), /levelRun/);
  for (const q of ['만 보 달리기', 'run 5000 steps', '시속 12km로 5000보 뛰기']) {
    const plan = parse(q);
    assert.equal(plan.ok, true, q);
    assert.equal(plan.focus, 'steps', q);
    assert.equal(plan.events[0].kind, 'run');
    assert.equal(
      plan.events[0].duration,
      Math.round((q.includes('만') ? 10000 : 5000) / D.levelRun(plan.events[0].amount).cadence),
    );
  }
  assert.equal(parse('시속 12km로 15분 뛰면 몇 걸음?').focus, 'steps');
  assert.equal(parse('running cadence at 14 km/h').focus, 'stepRate');
  for (const q of [
    'walk 0 steps',
    '시속 4km 경사 1%로 5천보 걷기',
    '5000보 걷기 2km',
    'run 5000 steps for 10 min',
    'walk 15 min 2000 steps',
    '5분 걷기 분당 120걸음',
    'walk 100 steps/min',
    '100000보 걷기',
    '경사 3%로 만 보 달리기',
    'walk 200.5 steps',
  ])
    assert.equal(parse(q).ok, false, q);
  const F = globalThis.HWMStudio.ScenarioFile;
  const plan = F.parse(
    F.serialize({
      events: [level],
      metric: 'steps',
      start: 480,
      minute: 10,
      shortRun: false,
      horizon: 0,
      assumed: [],
      person: p,
      pair: true,
      delta: false,
      pinned: [flat],
    }),
  );
  assert.equal(plan.events[0].levelCost, true);
  assert.equal(plan.reference[0].levelCost, undefined);
  assert.equal(plan.metric, 'steps');
}

{
  const prompt = globalThis.HWMStudio.ScenarioPrompt.parse;
  for (const q of [
    '3D 달리기',
    '달리기 · 관절',
    '러닝머신에서 달리기 지면 반력',
    'running motion at 14 km/h',
    'running cycle',
  ]) {
    const plan = prompt(q);
    assert.equal(plan.view, 'run-lab', q);
    assert.equal(plan.keep, true);
    assert.deepEqual(plan.events, []);
  }
  assert.equal(prompt('러닝머신에서 걷기 지면 반력').keep, true);
  assert.equal(prompt('러닝 머신에서 15분 걷기').events.length, 1);
  assert.equal(prompt('달리기 무릎 관절각 입력').panel.tab, 1);
  const left = prompt('left ankle angle, running at 13 km/h');
  assert.equal(left.panel.speed, 13);
  assert.equal(left.panel.joint, 2);
  assert.equal(left.panel.side, 1);
  const run = prompt('10분 걷고 맞바람 6m/s에서 시속 12.6km로 15분 달리기 왼쪽 발목 각도');
  assert.deepEqual(
    run.events.map((e) => e.kind),
    ['walk', 'wind', 'run'],
  );
  assert.equal(run.inspect, 11);
  assert.equal(run.panel.joint, 2);
  assert.equal(run.panel.wind, 6);
  eq(run.panel.speed, 12.6);
  const meal = prompt('간식으로 초코파이 한 개 먹고 1시간 뒤 시속 14km로 12분 달리기 왼쪽 고관절 각도');
  assert.deepEqual(
    meal.events.map((e) => e.kind),
    ['meal', 'run'],
  );
  assert.equal(meal.inspect, 66);
  assert.equal(meal.panel.joint, 0);
  assert.equal(meal.panel.side, 1);
  assert.equal(meal.panel.wind, 0);
  assert.equal(meal.keep, undefined);
  assert.equal(prompt('시속 12km로 15분 달리기').view, undefined);
  for (const q of [
    '달리기 근전도',
    '3D 달리기 재활',
    'running knee injury',
    'running lateral ground reaction forces',
    '달리기 지면 반력 경사 3%',
    '3D 달리기 22km/h',
    'running knee angle 37',
    '간식 먹고 1시간 뒤 달리기',
    'eat a snack then run 20 min',
  ]) {
    assert.equal(prompt(q).ok, false, q);
  }
}

{
  const prompt = globalThis.HWMStudio.ScenarioPrompt.parse;
  for (const q of ['걸음걸이 보여줘', '보행 주기', '3D 걷기', 'show walking in 3D', 'gait cycle', 'walking EMG']) {
    const plan = prompt(q);
    assert.equal(plan.view, 'gait-lab', q);
    assert.equal(plan.keep, true);
    assert.deepEqual(plan.events, []);
  }
  const left = prompt('시속 1.8km로 걸을 때 왼발 전경골근 근전도');
  assert.equal(left.panel.speed, 1.8);
  assert.equal(left.panel.muscle, 0);
  assert.equal(left.panel.side, 1);
  const angles = prompt('show me the left knee angle at 1.8 km/h');
  assert.equal(angles.panel.tab, 1);
  assert.equal(angles.panel.joint, 1);
  assert.equal(prompt('지면반력').panel.tab, 2);
  for (const q of ['시속 3.6km로 5분 걷는 모습', 'walk 5 minutes at 3.6 km/h and show the gait cycle']) {
    const plan = prompt(q);
    assert.equal(plan.view, 'gait-lab', q);
    assert.equal(plan.focus, 'steps');
    assert.equal(plan.events.length, 1);
    assert.equal(plan.events[0].kind, 'walk');
    assert.equal(plan.events[0].amount, 3.6);
    assert.equal(plan.events[0].duration, 5);
  }
  for (const q of [
    '시속 7km 걷는 모습',
    '비정상 보행 주기',
    'limping gait',
    'gait knee injury',
    '무릎이 아프고 걸음걸이가 이상해',
    'running EMG',
    '걷기 20분 경사 5% 보행 주기',
    '앉아서 근전도',
    'show gait cycle and sleep stages',
  ]) {
    assert.equal(prompt(q).ok, false, q);
  }
}

{
  const parse = globalThis.HWMStudio.ScenarioPrompt.parse;
  for (const [q, key] of [
    ['빠른 걸음의 오른쪽 중둔근 근전도', 'FJ1419'],
    ['show me soleus EMG', 'FJ1437'],
    ['오른쪽 대둔근 근전도', 'FJ1418'],
    ['right vastus medialis EMG', 'FJ1443'],
  ]) {
    const p = parse(q);
    assert.equal(p.panel.site, key, q);
    assert.equal(p.keep, true);
    assert.equal(p.panel.tab, 0);
    assert.equal(p.panel.source, 'walkway');
  }
  assert.equal(parse('보행로에서 편한 속도로 걸을 때 가자미근 근전도').panel.pace, 'C4');
  const fast = parse('빠르게 걸을 때 지면반력 제동과 추진').panel;
  assert.equal(fast.pace, 'C5');
  assert.equal(fast.axis, 1);
  assert.equal(fast.tab, 2);
  assert.equal(parse('walking propulsion').panel.axis, 1);
  assert.equal(parse('show mediolateral GRF on a walkway').panel.axis, 2);
  assert.equal(parse('left lateral gastrocnemius EMG').panel.source, 'belt');
  for (const q of [
    '왼쪽 가자미근 근전도',
    'treadmill propulsion GRF',
    'left gluteus medius EMG',
    '보행로 왼쪽 근전도',
  ]) {
    assert.equal(parse(q).error, 'gaitChannels', q);
  }
}

// A metered drink has an exact continuous-input solution. The two
// balances differ by extra clearance, never by survey background urine.
{
  const drink = e('water', 4, { duration: 30, amount: 300 });
  const released = D.drinking([drink], 420);
  const slow = D.compare(p, [drink], [e('water', 4)]);
  const { water, diuresis, retained } = slow.current.data;
  for (let i = 0; i <= 420; i++) {
    const t = Math.max(0, i - 4),
      x = Math.min(t, 30);
    const gut = 180 * (1 - Math.exp(-x / 18)) * Math.exp(-(t - x) / 18);
    eq(released.intake[i], x * 10);
    eq(released.absorbed[i], x * 10 - gut);
    if (i >= water.length) continue;
    eq(retained[i] + diuresis[i] + gut, released.intake[i]);
    assert.ok(retained[i] >= 0);
    if (i > 0) assert.ok(diuresis[i] >= diuresis[i - 1] && diuresis[i] - diuresis[i - 1] <= 14 + 1e-8);
  }
  assert.ok(slow.base.data.diuresis[60] > diuresis[60]);
  assert.ok(slow.bands.retained.low[65] < retained[65] && slow.bands.retained.high[65] > retained[65]);
  assert.deepEqual(
    D.drinking([e('water', 4, { duration: 10, amount: 100 }), e('water', 14, { duration: 20, amount: 200 })], 420),
    released,
  );
  const hot = D.plan({ ...p, thermalSweat: true }, [
    drink,
    e('heat', 0, { amount: 39, duration: 120 }),
    e('run', 0, { duration: 90 }),
  ]).data;
  for (let t = 1; t <= 360; t++) {
    eq(hot.retained[t] + hot.sweat[t] + hot.diuresis[t], released.absorbed[t]);
    assert.ok(hot.diuresis[t] >= hot.diuresis[t - 1]);
    if (hot.retained[t] < 0) eq(hot.diuresis[t], hot.diuresis[t - 1]);
  }
  assert.ok(hot.retained[90] < 0);
  eq(D.urineStep(-500, 250, 0), 0);
  eq(D.urineStep(9000, 9000, 100), 114);
  eq(D.urineStep(600, 101, 100), 101);
  eq(D.urineStep(600, -200, 100), 100);
  assert.throws(() => e('water', 0, { duration: 241 }), /waterTime/);
  assert.throws(() => e('water', 0, { duration: 3.5 }), /waterTime/);
  assert.throws(() => D.check([e('water', 1400, { duration: 60 })]), /time/);
  assert.ok(!D.plan(p, [e('water', 0, { amount: 1000, duration: 30 })]).flags.includes('waterRate'));
  assert.ok(
    D.plan(p, [e('water', 0, { amount: 650 }), e('water', 29, { amount: 560 })]).flags.includes('waterRate'),
  );
  const input = parse('물 500mL를 20분 동안 나눠 마시고 1시간 후 남은 수분');
  assert.equal(input.inspect, 80);
  assert.equal(input.focus, 'retained');
  assert.deepEqual(input.events, [e('water', 0, { amount: 500, duration: 20 })]);
  assert.deepEqual(parse('20분 동안 물 500ml 마시기').events, input.events);
  assert.deepEqual(parse('drink 500ml water for 20 minutes').events, input.events);
  assert.equal(parse('물 1리터를 4시간에 걸쳐 마시기').events[0].duration, 240);
  const out = parse('drink 500mL of water over 30 minutes, urine after 1 hour');
  assert.equal(out.focus, 'diuresis');
  assert.equal(out.inspect, 90);
  assert.deepEqual(parse('물 500mL를 20분 동안 마시고 30분 걷기').events, [...input.events, e('walk', 20)]);
  assert.deepEqual(parse('물 마시고 30분 동안 시속 5km로 걷기').events, [
    e('water', 0, { amount: 250 }),
    e('walk', 0, { amount: 5 }),
  ]);
}

// Ask for anatomy without manufacturing another drink or replacing a timeline.
{
  for (const raw of [
    '물 500mL를 20분 동안 나눠 마시고 1시간 후 방광 상태',
    'drink 500 ml water over 20 min and show my bladder 1 hour later',
  ]) {
    const result = parse(raw);
    assert.equal(result.view, 'water-lab');
    assert.equal(result.inspect, 80);
    assert.equal(result.focus, 'retained');
    assert.equal(result.panel.mode, 2);
    assert.equal(result.panel.tab, 0);
    assert.deepEqual(result.events, [e('water', 0, { amount: 500, duration: 20 })]);
  }
  for (const [q, mode, tab] of [
    ['신장 혈관', 1, 0],
    ['요로 전체', 0, 0],
    ['show my kidneys', 1, 0],
    ['3D 방광', 2, 1],
    ['방광 140mL 측면', 3, 1],
    ['sagittal bladder', 3, 1],
    ['요관 분출', 2, 1],
    ['water studies', 2, 2],
    ['물 섭취 연구', 2, 2],
  ]) {
    const plan = parse(q);
    assert.equal(plan.keep, true, q);
    assert.equal(plan.view, 'water-lab');
    assert.deepEqual(plan.events, []);
    assert.equal(plan.panel.mode, mode);
    assert.equal(plan.panel.tab, tab);
  }
  assert.equal(parse('방광 140mL 측면').panel.ml, 140);
  assert.equal(parse('요관 분출').panel.jet, true);
  for (const txt of [
    'kidney stones',
    '방광염',
    '신장 170 cm',
    'bladder 800 ml',
    '물 300ml 마시고 신장 기능',
    'dialysis and drink 400ml water',
    '방광 300ml와 물 500ml',
  ]) {
    assert.equal(parse(txt).ok, false, txt);
  }
}

{
  require('../src/human_worldmodel/studio3d/assets/hwm_age_study.js');
  require('../src/human_worldmodel/studio3d/assets/hwm_exam_study.js');
  const { AgeStudy, ExamStudy } = globalThis.HWMStudio;
  assert.deepEqual(
    AgeStudy.map((a) => a.n),
    [2179, 4939, 2640, 5109],
  );
  const { change } = ExamStudy;
  eq(change(6, 14.21, 13.5), (0.71 * 0.3306) / 0.090165);
  eq(change(3, 1.6, 0.8), (Math.log(2) * 0.0954) / 0.090165);
  eq(change(1, 1.1, 0.82), (0.28 * 88.4017 * 0.0095) / 0.090165);
  assert.throws(() => change(3, 0, 0.1));
  const bounds = [
    [20, 60],
    [25 / 88.4017, Infinity],
    [2.5 * 18.0182, Infinity],
    [0.05, Infinity],
    [5, 70],
    [60, 125],
    [10, 25],
    [20, 500],
    [1.5, 30],
  ];
  for (const report of AgeStudy) {
    assert.equal(
      report.groups.reduce((a, g) => a + g.n, 0),
      report.n,
    );
    assert.equal(Object.hasOwn(report, 'inclusive'), report.cycle === 'E');
    for (const { markers } of report.groups) {
      assert.equal(markers.length, 10);
      assert.ok(markers[7][2] + 0.71 <= markers[7][4]);
      markers.slice(1).forEach((q, i) => {
        assert.equal(q.length, 5);
        assert.ok(q[0] >= bounds[i][0] && q[4] <= bounds[i][1] && q[4] > q[0]);
        assert.deepEqual(
          [...q].sort((a, b) => a - b),
          q,
        );
        eq(change(i, q[2], q[2]), 0);
        eq(change(i, q[4], q[0]), change(i, q[4], q[2]) + change(i, q[2], q[0]));
      });
    }
  }
  for (const text of [
    '건강검진 통계',
    '검진 지표를 보여줘',
    '혈액 검사 분포',
    'NHAneS exam data',
    'show me PhenoAge',
  ]) {
    const plan = parse(text);
    assert.equal(plan.panel.topic, 'exam');
    assert.equal(plan.view, 'evidence');
    assert.equal(plan.keep, true);
    assert.deepEqual(plan.events, []);
  }
  for (const text of [
    '내 수명과 검진 결과',
    '걷기 20분 후 검진 자료',
    'PhenoAge after a 2 hour run',
    'my mortality risk after coffee',
  ]) {
    assert.equal(parse(text).error, 'unsupported');
  }
}

{
  require('../src/human_worldmodel/studio3d/assets/hwm_sources_data.js');
  require('../src/human_worldmodel/studio3d/assets/hwm_sources.js');
  const { SourceLibrary, SourcesData } = globalThis.HWMStudio;
  const source = (query) => SourceLibrary.search({ query }).map((i) => SourcesData.items[i]);
  const chapter = source('10.1515/9781400881970-018')[0];
  assert.equal(chapter.kind, 'chapter');
  assert.match(SourceLibrary.ris([chapter]), /TY  - CHAP[\s\S]*T2  - Contributions to the Theory of Games/);
  assert.equal(source('PMC11122113')[0].id, 'pmid:38792399');
  assert.equal(source('pmid 30802240')[0].kind, 'correction');
  assert.equal(source('pmc6388911')[0].related, 'pmid:30596641');
  assert.equal(source('https://doi.org/10.1371/journal.pone.0321568')[0].id, 'pmid:40168307');
  assert.deepEqual(source('Ostenson'), source('ÖSTENSON'));
  assert.ok(source('PhenoAge').some((r) => r.id === 'pmid:29676998'));
  assert.ok(source('수면 혈당').length >= 2);
  assert.equal(source('PREVENT').filter((r) => r.kind === 'correction' && !r.textChecked).length, 2);
  assert.equal(source('zzz-unindexed-999999').length, 0);
  const corrections = SourceLibrary.search({ role: 'correction' }).map((i) => SourcesData.items[i]);
  assert.deepEqual(
    corrections.map((r) => r.id).sort(),
    SourcesData.items.filter((r) => r.kind === 'correction').map((r) => r.id).sort(),
  );
  const albers = corrections.find((r) => r.id === 'pmid:34415908');
  assert.equal(albers.related, 'pmid:28448498');
  assert.equal(albers.textChecked, true);
  const tripod = corrections.find((r) => r.id === 'pmid:38636956');
  assert.equal(tripod.related, 'pmid:38626948');
  assert.equal(tripod.textChecked, true);
  const file = SourceLibrary.ris(SourcesData.items);
  assert.equal(file.match(/^ER  - /gm).length, SourcesData.items.length);
  assert.equal(file.match(/^TY  - /gm).length, SourcesData.items.length);
  assert.ok(!file.includes('DO  - 10.15620/cdc:117142'));
  assert.match(file, /^N1  - Correction · DOI 10\.1371\/journal\.pmed\.1002760$/m);
  for (const [q, query] of [
    ['수면 혈당 관련 논문 찾아줘', '수면 혈당'],
    ['find papers on EEG', 'EEG'],
    ['문헌 검색 Östenson', 'Östenson'],
    ['참고문헌', ''],
    ['논문', ''],
  ]) {
    const plan = parse(q);
    assert.equal(plan.view, 'evidence');
    assert.equal(plan.keep, true);
    assert.deepEqual(plan.panel, { topic: 'sources', query });
    assert.deepEqual(plan.events, []);
  }
}

// Audit each signed RK4 component, causal timing and dose conservation.
// Include a sugar solution, mixed meals, exercise, walking sensitivity,
// stress, recovery and the high/low concentration buffers.
{
  const list = [
    e('sleep', 0, { amount: 5 }),
    e('meal', 10, { amount: 80, gi: 0.75, protein: 19, fat: 17, fiber: 8, duration: 15 }),
    e('meal', 60, { amount: 75, drinkRate: 2.5 }),
    e('walk', 30, { amount: 5.5, duration: 30 }),
    e('stress', 60, { amount: 8, duration: 25 }),
    e('run', 120, { amount: 10, duration: 40 }),
    e('meal', 225, { amount: 40 }),
  ];
  const activity = new Set();
  for (const [person, schedule] of [
    [p, []],
    [{ ...p, walkGlucose: true }, list],
    [
      { ...p, glucose: 121, mass: 42 },
      [
        e('meal', 0, { amount: 155, drinkRate: 4 }),
        e('stress', 0, { amount: 9 }),
        e('walk', 160, { duration: 120 }),
      ],
    ],
  ]) {
    const run = D.plan(person, schedule, 1440, 1439);
    const saved = structuredClone(run);
    const { rows, terms, mass, distribution } = D.metabolism(run);
    assert.deepEqual(run, saved);
    assert.deepEqual(rows, D.digestion(schedule, 1440));
    eq(distribution, person.mass * 1.88);
    for (let m = 0; m <= run.n; m++) {
      const last = Math.max(0, m - 1);
      for (const [key, cols] of [
        ['glucose', D.glucoseTerms],
        ['insulin', D.insulinTerms],
      ]) {
        const change = cols.reduce((s, k) => s + terms[k][m], 0);
        eq(change, run.data[key][m] - run.data[key][last], 1e-11);
        for (const k of cols) if (Math.abs(terms[k][m]) > 1e-7) activity.add(k);
      }
      for (const k of ['appearance', 'release', 'stress', 'buffer']) assert.ok(terms[k][m] >= 0);
      for (const k of ['exercise', 'walking', 'insulinAction', 'excess', 'decay']) assert.ok(terms[k][m] <= 0);
      eq(mass.stomach[m] + mass.intestine[m], run.data.gut[m]);
      eq(mass.consumed[m], run.data.gut[m] + mass.absorbed[m]);
      eq(mass.absorbed[m] * 0.8, mass.systemic[m]);
      eq(mass.intestine[m] * 0.06 * 0.8, mass.systemicRate[m]);
      eq((terms.appearance[m] * distribution) / 1000, mass.systemic[m] - mass.systemic[last], 1e-11);
    }
  }
  assert.deepEqual(activity, new Set([...D.glucoseTerms, ...D.insulinTerms]));
  const short = D.plan(p, [list[0], list[1], list[3]], 60, 1439);
  const longer = D.plan(p, list, 360, 1439);
  const t0 = D.metabolism(short),
    t1 = D.metabolism(longer);
  for (const k of ['mass', 'terms'])
    for (const [name, series] of Object.entries(t0[k])) assert.deepEqual(series, t1[k][name].slice(0, 61));
  assert.throws(() => D.metabolism({ ...short, n: 5 }), /time/);
}

// Test the concentration convention, integrated renal loss, lag and
// discrete voids independently of the plotting layer.
{
  const amount = 300;
  const lunch = e('meal', 0, { amount, duration: 20, protein: 24, fat: 84 });
  const drink = e('water', 15, { amount: 350, duration: 5 });
  const first = e('void', 80, { amount: 35 });
  const last = e('void', 128);
  const high = D.filtrationAt(500, { filtration: 139 });
  eq(high.maximum, 337 * 0.9997);
  eq(high.reabsorbed, high.maximum);
  eq(D.filtrationAt(90).excreted, 0.0324);
  eq(D.filtrationAt(90, { trace: 0 }).excreted, 0);
  for (const threshold of [135, 171, 190, 230]) {
    let previous = D.filtrationAt(0, { threshold });
    for (let g = 1; g <= 600; g++) {
      const f = D.filtrationAt(g, { threshold });
      eq(f.filtered, g * 1.2);
      eq(f.filtered, f.excreted + f.reabsorbed);
      assert.ok(f.excreted >= previous.excreted && f.reabsorbed >= previous.reabsorbed - 1e-9);
      assert.ok(f.excreted >= 0 && f.reabsorbed >= 0 && f.reabsorbed <= f.maximum + 1e-9);
      previous = f;
    }
    const knee = (2 * 33700) / 139 - threshold;
    for (const value of [threshold, knee]) {
      const side = [-1, 0, 1].map((i) => D.filtrationAt(value + i * 1e-5, { threshold }).excreted);
      eq(side[1] - side[0], side[2] - side[1], 1e-10);
    }
  }
  const renal = { threshold: 171, background: 0.8, delay: 5, initial: 143, concentration: 3.8 };
  const events = [lunch, drink, first, last];
  const run = D.plan({ renal }, events);
  assert.ok(run.flags.includes('mealRange'));
  const { renal: b, terms, distribution } = D.metabolism(run);
  assert.equal(b.coupled, true);
  assert.equal(D.metabolism(D.plan({}, events)).renal.coupled, false);
  eq(b.initialMass, (143 * 3.8) / 100);
  let stock = b.initialMass + renal.delay * b.baseline,
    volume = 143 + renal.delay * 0.8;
  let previousVolume = 143,
    previousMass = b.initialMass;
  for (let t = 0; t <= run.n; t++) {
    eq(b.reabsorbed[t] + b.excreted[t], b.filtered[t]);
    eq(b.beforeVolume[t], previousVolume + b.incoming[t]);
    eq(b.beforeMass[t], previousMass + b.delivered[t]);
    eq(b.volume[t], b.beforeVolume[t] - b.voided[t]);
    eq(b.mass[t], b.beforeMass[t] - b.released[t]);
    assert.ok(b.volume[t] >= 0 && b.mass[t] >= 0);
    if (t) {
      eq(b.delivered[t], t <= 5 ? b.baseline : b.excreted[t - 5]);
      eq(terms.excess[t] * distribution, b.baseline - b.excreted[t], 1e-10);
      eq(
        D.glucoseTerms.reduce((s, k) => s + terms[k][t], 0),
        run.data.glucose[t] - run.data.glucose[t - 1],
        1e-10,
      );
    }
    stock += b.excreted[t] - b.released[t];
    volume += b.formed[t] - b.voided[t];
    eq(stock, b.mass[t] + b.transitMass[t]);
    eq(volume, b.volume[t] + b.transitVolume[t]);
    previousMass = b.mass[t];
    previousVolume = b.volume[t];
  }
  const [a, z] = b.samples;
  eq(a.ml, b.beforeVolume[80] * 0.35);
  eq(a.mg, b.beforeMass[80] * 0.35);
  eq(a.mgDl, (100 * a.mg) / a.ml);
  eq(a.weightVolumePct, a.mgDl / 1000);
  eq(a.mgDl, (100 * a.residual) / a.remaining);
  eq(z.ml, b.beforeVolume[128]);
  eq(z.mg, b.beforeMass[128]);
  eq(z.remaining, 0);
  eq(z.residual, 0);
  eq(b.volume[129], b.incoming[129]);
  const noVoid = D.plan({ renal }, events.slice(0, 2));
  for (const key of Object.keys(D.metrics)) {
    if (!['bladder', 'voided'].includes(key)) assert.deepEqual(noVoid.data[key], run.data[key]);
    else assert.deepEqual(noVoid.data[key].slice(0, 80), run.data[key].slice(0, 80));
  }
  assert.deepEqual(run.data.bladder, b.volume);
  assert.deepEqual(run.samples, b.samples);
  eq(run.data.voided[80], a.ml);
  eq(run.data.voided[128], a.ml + z.ml);
  eq(
    run.data.glucoseLoss[128],
    b.excreted.slice(0, 129).reduce((s, q) => s + q, 0),
  );
  eq(noVoid.data.voided.at(-1), 0);
  assert.deepEqual(D.metabolism(noVoid).renal.beforeMass.slice(0, 81), b.beforeMass.slice(0, 81));
  const empty = D.metabolism(D.plan({ renal: { initial: 0, delay: 0 } }, [e('void', 0), e('void', 1)])).renal;
  assert.equal(empty.samples[0].mgDl, null);
  assert.equal(empty.samples[0].weightVolumePct, null);
  eq(empty.samples[1].mgDl, 4.05);
  eq(empty.samples[1].weightVolumePct, 0.00405);
  assert.deepEqual(empty.excreted, empty.delivered);
  assert.deepEqual(empty.formed, empty.incoming);
  const sim = (settings) => D.metabolism(D.plan({ renal: settings }, [lunch, e('void', 80)])).renal;
  assert.ok(sim({ threshold: 171 }).samples[0].mgDl > sim({ threshold: 190 }).samples[0].mgDl);
  eq(sim({ threshold: 230, trace: 0 }).samples[0].mgDl, 0);
  assert.ok(
    sim({ threshold: 171, initial: 0 }).samples[0].mgDl > sim({ threshold: 171, initial: 500 }).samples[0].mgDl,
  );
  const instant = sim({ delay: 0 });
  eq(instant.samples[0].ml, 100 + 0.8 * 80);
  eq(instant.samples[0].mg, instant.initialMass + instant.excreted.slice(0, 81).reduce((a, x) => a + x, 0));
  assert.deepEqual(D.plan({ renal: {} }, []).data, D.plan({}, []).data);
  for (const invalid of [
    null,
    false,
    [],
    { hi: 1 },
    { filtration: 181 },
    { initial: -1 },
    { background: 0 },
    { delay: 0.5 },
    { threshold: 244 },
    { trace: NaN },
    { concentration: Infinity },
  ])
    assert.throws(() => D.personOf({ renal: invalid }), RangeError);
  for (const invalid of [
    [first, first],
    [{ ...first, amount: 0 }],
    [{ ...last, duration: 1 }],
    [{ ...last, amount: 101 }],
    [{ ...lunch, amount: 400 }],
  ])
    assert.throws(() => D.check(invalid), RangeError);
}

// Nouns supply label facts, never an action-specific response curve.
{
  const { Foods: F, ScenarioFile: File } = globalThis.HWMStudio;
  assert.equal(F.labels.length, 14);
  const one = F.entry('pie'),
    pack = F.entry('pie', 1, 'box');
  assert.deepEqual(pack, F.entry('pie', 12));
  assert.deepEqual(pack, F.entry('pie', 468, 'grams'));
  assert.equal(one.grams, 39);
  assert.deepEqual(F.total([pack]).missing, ['fiber', 'moisture']);
  const recipe = F.meal([pack]);
  assert.deepEqual(recipe, {
    amount: 300,
    sugars: 168,
    protein: 24,
    fat: 84,
    duration: 20,
    gi: 0.65,
    items: [pack],
  });
  const meal = e('meal', 0, recipe),
    voidAt = e('void', 80);
  for (const raw of [
    '초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지 맞추고 내부 시뮬까지 되면 재밌겠다',
    '초코파이 12개를 20분 동안 먹고 1시간 후에 소변 볼 때 요당 농도',
    '20분 동안 오리온 초코파이 468g을 먹고 1시간 후 배뇨',
    'eat a box of choco pies then pee an hour later',
    'eat twelve choco pies over 20 minutes and void 60 min later',
  ]) {
    const out = parse(raw);
    assert.ok(out.ok, raw);
    assert.deepEqual(out.events, [meal, voidAt], raw);
    assert.equal(out.inspect, 80);
    assert.equal(out.focus, 'voided');
  }
  for (const raw of [
    '검체 추적 초코파이 한상자 먹고 한시간뒤에 쉬를 할때',
    'trace a specimen eat a box of choco pies then pee an hour later',
  ]) {
    const out = parse(raw);
    assert.deepEqual(out.events, [meal, voidAt], raw);
    assert.equal(out.inspect, 80);
    assert.equal(out.view, 'pathway-lab');
    assert.deepEqual(out.panel, { key: 'bladder', trace: true });
  }
  for (const raw of ['소변 추적', '검체 추적', '사구체 확대', 'trace my urine sample', '3D glomerulus']) {
    const out = parse(raw);
    assert(out.ok && out.keep && out.panel.trace, raw);
    assert.deepEqual(out.events, []);
  }
  for (const raw of ['물 250mL 마시고 30분 뒤 소변', '초코파이 3개 먹고 30분 걷기']) {
    const normal = parse(raw);
    assert.ok(normal.ok, raw);
    const traced = parse('검체 추적 ' + raw);
    assert.deepEqual(traced.events, normal.events);
    assert.deepEqual(traced.assumptions, normal.assumptions);
    assert.ok(traced.panel.trace);
  }
  const shortcut = parse('초코파이 한 박스를 먹기 시작한 지 60분 후에 소변을 봐');
  assert.equal(shortcut.inspect, 60);
  assert.deepEqual(shortcut.events, [meal, e('void', 60)]);
  assert.equal(parse('초코파이 20분 동안 먹고 첫 입부터 1시간 뒤 혈당').inspect, 60);
  assert.deepEqual(parse('소변을 보고 40분 후 50% 배뇨').events, [e('void'), e('void', 40, { amount: 50 })]);
  assert.deepEqual(parse('한 시간 후에 방광 50%만 비워줘').events, [e('void', 60, { amount: 50 })]);
  const custom = parse('탄수화물 300g 당류 168g 단백질 24g 지방 84g 20분 동안 먹고 한 시간 뒤에 배뇨');
  assert.deepEqual(custom.events, [
    e('meal', 0, { amount: 300, sugars: 168, protein: 24, fat: 84, duration: 20 }),
    voidAt,
  ]);
  const person = { renal: { threshold: 171, initial: 30, concentration: 9 } };
  const answered = D.plan(person, [meal, voidAt]);
  const numeric = D.plan(person, custom.events);
  assert.deepEqual(answered.data, numeric.data);
  assert.deepEqual(answered.samples, numeric.samples);
  // A sugar label is a subset of total carbohydrate, with no second dose.
  assert.deepEqual(D.plan(person, [{ ...custom.events[0], sugars: 0 }, voidAt]).data, numeric.data);
  const combined = parse('쌀밥 200g과 계란 두 개를 15분 동안 먹고 물 250ml, 20분 뒤 걷기 30분, 10분 뒤 배뇨');
  const items = [F.entry('rice', 200, 'grams'), F.entry('egg', 2)];
  assert.deepEqual(combined.events, [
    e('meal', 0, F.meal(items, 15)),
    e('water', 15, { amount: 250 }),
    e('walk', 35),
    e('void', 75),
  ]);
  assert.deepEqual(
    parse('eat 100 g apple, 2 eggs and a glass of milk over 15 minutes, then void 50% after 1 hour').events,
    [
      e('meal', 0, F.meal([F.entry('apple', 100, 'grams'), F.entry('egg', 2), F.entry('milk')], 15)),
      e('void', 75, { amount: 50 }),
    ],
  );
  assert.deepEqual(parse('사과 반개').events[0].items, [F.entry('apple', 0.5)]);
  assert.deepEqual(parse('김밥 한 줄과 라면 한 그릇').events[0].items, [F.entry('gimbap'), F.entry('ramyeon')]);
  const wet = e('meal', 10, F.meal([F.entry('milk')]));
  const dry = e('meal', 10, { ...wet, items: undefined, moisture: 0 });
  assert.ok(wet.sugars < wet.amount);
  const wetData = D.plan(person, [wet, e('void', 90)]).data;
  const dryData = D.plan(person, [dry, e('void', 90)]).data;
  assert.deepEqual(wetData.water.slice(0, 11), dryData.water.slice(0, 11));
  assert.ok(wetData.voided[90] > dryData.voided[90]);
  assert.deepEqual(wetData.glucose, dryData.glucose);
  for (const id of F.labels) {
    const food = e('meal', 10, F.meal([F.entry(id)]));
    const simple = { ...food };
    delete simple.items;
    const r = D.plan(person, [food]);
    assert.deepEqual(r.data, D.plan(person, [simple]).data);
    const { intake, absorbed } = D.drinking([food], r.n);
    eq(intake.at(-1), food.moisture || 0);
    for (let t = 0; t <= r.n; t++) {
      assert.ok(absorbed[t] >= 0 && absorbed[t] <= intake[t] + 1e-10);
      eq(r.data.water[t], absorbed[t]);
    }
  }
  for (const bad of [
    '제로 콜라 한 잔',
    '콜라 1박스',
    '바나나 한 상자',
    '초코파이 2상자',
    '사과 30g 단백질 30g',
    '탄수화물 30g 당류 26g 식이섬유 5g',
    '탄수화물 20g 당류 21g',
    '당뇨인데 초코파이 3개 먹고 약을 먹는다',
    '요로 감염, 배뇨통',
    '배뇨 0%',
  ]) {
    assert.equal(parse(bad).ok, false, bad);
  }
  assert.deepEqual(parse('가만히 쉬기').events, []);
  assert.ok(!parse('물 300mL 마시고 20분 쉬고 걷기').events.some((q) => q.kind === 'void'));
  const state = {
    ...combined,
    metric: 'voided',
    minute: 75,
    shortRun: false,
    horizon: 0,
    assumed: combined.assumptions,
    person: D.personOf(person),
    pair: false,
    delta: false,
    pinned: null,
  };
  const output = File.serialize(state, true);
  const plan = File.parse(output);
  assert.deepEqual(plan.person.renal, D.kidney(person.renal));
  assert.deepEqual(plan.events, state.events);
  const bad = JSON.parse(output);
  bad.events[0].items[0].id = '<img>';
  assert.throws(() => File.parse(JSON.stringify(bad)), RangeError);
  assert.throws(() => File.parse(output.replace('"id": "rice"', '"id": "milk"')), RangeError);
  assert.throws(() => File.parse(output.replace('"id": "rice"', '"id": "rice", "url": "bad"')), RangeError);
  const full = Array.from({ length: D.maxEvents }, (_, i) =>
    e(
      'meal',
      i,
      F.meal(
        Array.from({ length: F.limit }, () => F.entry('banana', 5, 'grams')),
        1,
      ),
    ),
  );
  const fullState = { ...state, events: full, pinned: full, assumed: [] };
  assert.deepEqual(File.parse(File.serialize(fullState, true)).events, full);
}

// Coefficients are probes of a second trajectory, never edits to the
// source run. Only mixed-food delivery is affected by its multiplier.
{
  const recipe = e('meal', 0, { amount: 54, fat: 2.5, protein: 11, fiber: 3.3 });
  const r = D.plan(p, [recipe], 120);
  const fixed = D.metabolism(r);
  assert.deepEqual(fixed.data, r.data);
  assert.deepEqual(D.metabolism(r, { emptying: 1, sensitivity: 1 }), fixed);
  const slow = D.metabolism(r, { emptying: 0.6 });
  const fast = D.metabolism(r, { emptying: 1.4 });
  assert.ok(slow.mass.stomach[60] > fast.mass.stomach[60]);
  assert.ok(slow.mass.absorbed[60] < fast.mass.absorbed[60]);
  const different = D.metabolism(r, { sensitivity: 0.6 });
  assert.deepEqual(different.mass, fixed.mass);
  assert.notDeepEqual(different.data.glucose, r.data.glucose);
  for (const q of [slow, fast, different]) {
    assert.deepEqual(q.mass.consumed, fixed.mass.consumed);
    for (let j = 1; j <= 120; j++) {
      eq(q.mass.stomach[j] + q.mass.intestine[j] + q.mass.absorbed[j], q.mass.consumed[j]);
      eq(
        q.data.glucose[j] - q.data.glucose[j - 1],
        D.glucoseTerms.reduce((n, key) => n + q.terms[key][j], 0),
      );
    }
  }
  assert.deepEqual(D.metabolism(r), fixed);
  const beverage = D.plan(p, [e('meal', 0, { amount: 75, duration: 10, drinkRate: 2.5 })], 120);
  assert.deepEqual(D.metabolism(beverage, { emptying: 1.4, sensitivity: 0.6 }).mass, D.metabolism(beverage).mass);
  for (const value of [0.59, 1.41, NaN, '1', Infinity, null]) {
    for (const key of ['emptying', 'sensitivity']) assert.throws(() => D.metabolism(r, { [key]: value }), /probe/);
  }
  assert.throws(() => D.metabolism(r, { si: 1.25 }), /probe/);
}

// The pathway uses exactly the same body calculation on the main clock.
// A study replay must never become a second source of physiological state.
{
  require('../src/human_worldmodel/studio3d/assets/hwm_meal_model.js');
  require('../src/human_worldmodel/studio3d/assets/hwm_pathway.js');
  const P = globalThis.HWMStudio.Pathway;
  const meal = e('meal', 10, { duration: 20, amount: 300, fat: 84, protein: 24 });
  const inputs = [
    meal,
    e('void', 0),
    e('void', 90, { amount: 60 }),
    e('void', 180),
    e('water', 10, { amount: 550 }),
    e('walk', 55, { amount: 4, duration: 35 }),
  ];
  for (const renal of [
    D.kidney(),
    D.kidney({ initial: 0, delay: 0, trace: 0, threshold: 140 }),
    D.kidney({ initial: 600, concentration: 300, delay: 15, background: 2.4, filtration: 160 }),
  ]) {
    const run = D.plan({ renal }, inputs, 720),
      fixed = P.ledger(run);
    const fitted = P.ledger(run, true);
    assert.deepEqual(run.data, fixed.data);
    assert.notEqual(fixed.series.glucose[70], fitted.series.glucose[70]);
    for (const l of [fixed, fitted]) {
      assert.ok(Object.values(l.error).every((v) => v < 1e-8));
      for (const time of [0, 90, 180]) {
        const { percent, volume, mass, sample } = P.portion(l, time);
        assert.equal(percent, sample.weightVolumePct);
        eq(volume, sample.ml + sample.remaining);
        eq(mass, sample.mg + sample.residual);
        if (time === 0 && !renal.initial) assert.equal(percent, null);
      }
      assert.equal(P.portion(l, 91).sample, undefined);
      assert.ok(P.portion(l, 91).volume > P.portion(l, 90).residual);
      eq(l.series.volume[180], 0);
      assert.ok(l.total.voided[180] > 0);
      assert.throws(() => P.portion(l, 901), /time/);
    }
  }
  const under = P.study(meal);
  assert.ok(under.outside[0]);
  assert.throws(() => P.study(e('walk')), /meal/);
  for (const minute of [0, 25, 30.01, 31, NaN])
    assert.throws(() => P.update(under, { minute, change: 10 }), /update/);
  const adjusted = P.update(under, { minute: 30, change: 13 });
  eq(adjusted[30], 13);
  assert.equal(adjusted[29], null);
  eq(adjusted[75] - under.kinetic[75], (13 - under.kinetic[30]) / Math.E);
  assert.deepEqual(P.study(meal), under);
}

{
  const parsePath = globalThis.HWMStudio.ScenarioPrompt.parse;
  for (const [text, tab] of [
    ['포도당 경로', 0],
    ['신장 설정', 1],
    ['식후 혈당 학습 모델', 2],
    ['meal model', 2],
    ['포도당 추적자 실험', 3],
  ]) {
    const p = parsePath(text);
    assert.ok(p.keep, text);
    assert.equal(p.view, 'pathway-lab');
    assert.equal(p.events.length, 0);
    assert.equal(p.panel.tab, tab);
  }
  const command = '바나나 한개 먹고 20분 걷기';
  assert.deepEqual(parsePath(command + ' 포도당 경로').events, parsePath(command).events);
  assert.equal(parsePath('방광염에 걸리면 요당 농도').ok, false);
  assert.equal(parsePath('포도당 음료 75g').events[0].amount, 75);
}
// Population fits for the test drink run on their own clock. The four
// study histories select observations only. The solver accepts new inputs.
{
  for (const k of ['flux_data', 'transit_data', 'transit', 'transit_compare'])
    require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
  const { TransitCompare: C, Transit: T, ScenarioPrompt: prompt } = globalThis.HWMStudio;
  for (const [command, transit] of [
    ['같은 혈당, 다른 유입량', 'scale'],
    ['same glucose different appearance', 'scale'],
    ['포도당 유입 학습법 비교', 'fit'],
    ['compare glucose tracer fits', 'fit'],
  ]) {
    const request = prompt.parse(command);
    assert.ok(request.keep && request.ok, command);
    assert.equal(request.events.length, 0);
    assert.equal(request.panel.transit, transit);
    assert.equal(request.view, 'pathway-lab');
  }
  for (const command of ['같은 혈당, 다른 요당', '요당 수집 실험', 'timed urine collection', 'urine glucose study']) {
    const request = prompt.parse(command);
    assert.ok(request.ok && request.keep && request.panel.collection, command);
    assert.equal(request.panel.tab, 1);
    assert.equal(request.view, 'pathway-lab');
    assert.equal(request.events.length, 0);
  }
  assert.ok(!prompt.parse('요당 수집 실험 혈뇨').ok);
  const visit = C.manual(65, 160);
  assert.equal(visit.visit, 'BE');
  const events = [
    e('meal', 0, { amount: 70, fiber: 5, duration: 10 }),
    e('ergometer', 120, { amount: 160, duration: 60 }),
    e('meal', 180, { amount: 110 }),
  ];
  const past = C.capture(events, 180);
  assert.equal(past.grams, 65);
  assert.equal(past.duration, 60);
  assert.deepEqual(past.carbs, visit.carbs);
  assert.deepEqual(past.watts, visit.watts);
  // Even a matching timeline has no measured counterpart attached.
  assert.equal(C.solve(past).observed.rate.length, 0);
  assert.deepEqual(C.solve(visit).curves, C.solve(past).curves);
  assert.equal(C.capture(events, 0).reason, 'empty');
  eq(C.capture(events, 4).grams, 26);
  eq(C.capture(events, 165).duration, 45);
  assert.equal(C.capture(events.slice(0, 1), 190).reason, 'empty');
  assert.equal(C.capture([e('ergometer', 0, { amount: 170, duration: 15 })], 12).reason, 'range');
  const box = [e('meal', 0, { amount: 300, duration: 20 })];
  assert.equal(C.capture(box, 5).reason, 'range');
  assert.throws(() => C.solve(C.capture(box, 20)), /comparison/);
  assert.throws(() => C.manual(70, 160), /history/);
  assert.throws(() => C.manual(10, 162), /history/);
  assert.throws(() => T.history([2], [-1]), /exposure/);
  assert.throws(() => T.history([2], [3, 4]), /history/);
  const a = C.manual(34, 117, 39, 100);
  const b = C.manual(34, 117, 39, 105);
  assert.equal(a.visit, null);
  assert.equal(C.solve(a).observed.glucose.length, 0);
  assert.notDeepEqual(C.solve(a).curves, C.solve(b).curves);
  assert.deepEqual(C.solve(a, 'fit', 75, true).curves, C.solve(visit, 'fit', 75, true).curves);
  for (const input of [C.manual(0, 0), visit, a, b, past]) {
    for (const factor of [75, 81, 100, 113, 120]) {
      const { maxDifference, curves } = C.solve(input, 'scale', factor);
      assert.ok(maxDifference < 1e-9);
      for (let i = 0; i <= 120; i++) {
        const scaled = curves.scaled;
        eq(scaled.rate[i], (factor * curves.glucose.rate[i]) / 100);
        eq(scaled.appeared[i], (factor * curves.glucose.appeared[i]) / 100);
        eq(scaled.consumed[i], Math.min(i, 5) * 15);
        eq(scaled.appeared[i] + scaled.inTransit[i] + scaled.unassigned[i], scaled.consumed[i]);
        if (i) eq(scaled.appeared[i] - scaled.appeared[i - 1], scaled.rate[i - 1]);
      }
    }
  }
}
// Verify every study-layer triangle points into a copy of the matching
// source structure and follows the same pose and labels as the water lab.
{
  for (const name of [
    'math',
    'atlas_data',
    'atlas_details',
    'skin_model',
    'atlas_renderer',
    'world_data',
    'body',
    'gastric',
    'urinary_data',
    'urinary',
    'pathway_mesh',
    'pathway_scene',
  ]) {
    require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
  }
  const { PathwayMesh: PM, Body, Urinary, PathwayStage: stage } = globalThis.HWMStudio;
  const { studyLayers, bins, routes, bladder } = PM.build();
  const atlas = Body.anatomy();
  assert.equal(studyLayers.length, 8);
  for (const [i, l] of studyLayers.entries()) {
    assert.equal(l.indices.length, l.triangles * 3);
    assert.equal(l.vertices.length, l.count * 12);
    const ids = new Set(bins[i].map((p) => p.id));
    assert.ok(ids.size && l.vertices.every(Number.isFinite));
    for (let k = 0; k < l.indices.length; k += 3) {
      const id = l.vertices[l.indices[k] * 12 + 10] % 4096;
      assert.ok(ids.has(id));
      assert.equal(l.vertices[l.indices[k + 1] * 12 + 10] % 4096, id);
      assert.equal(l.vertices[l.indices[k + 2] * 12 + 10] % 4096, id);
    }
  }
  for (const key of ['FJ3149', 'FJ2564', 'FJ3147', 'FJ2629', 'FJ2573', 'FJ3146', 'FJ3647', 'FJ3427']) {
    assert.ok(stage.order.includes(PM.signal(atlas.ranges.get(key))));
  }
  for (const line of Object.values(routes)) assert.ok(line.length >= 4 && line.flat().every(Number.isFinite));
  for (const volume of [0, 40, 175, 550, 882]) {
    const state = PM.pose(volume);
    const { vertices } = PM.rig.deform(studyLayers[6], state);
    const span = studyLayers[6].spans.find((v) => v.code === 2);
    const shell = Urinary.shell(bladder, state);
    for (let i = span.start; i < span.end; i++)
      for (let j = 0; j < 3; j++) eq(vertices[12 * i + j], shell[(i - span.start) * 3 + j] / 1000, 1e-6);
    assert.equal(state.shown, Math.max(40, Math.min(550, volume)));
  }
  // The section maps both real triangle surfaces and the cut face into
  // the same frame. Integrate the emitted vertices, not the pose inputs.
  const section = PM.comparisonLayers()[6];
  assert.strictEqual(section, PM.comparisonLayers()[6]);
  assert.equal(section.indices.length, 3 * section.triangles);
  assert.ok(section.indices.every((v) => v < section.count));
  const code = (n) => section.spans.find((s) => s.code === n);
  const id = atlas.ranges.get('FJ3149').id;
  for (const volume of [0, 39.9, 40, 80, 164, 299.5, 550, 551, 882]) {
    for (const cut of [false, true]) {
      const pose = { ...PM.pose(volume), section: cut };
      const v = PM.rig.deform(section, pose).vertices;
      const active = cut && volume === pose.shown;
      const shellVolume = (c) => {
        const { start, end } = code(c);
        const mesh = Float64Array.from(
          { length: 3 * (end - start) },
          (_, i) => 1000 * v[12 * (start + Math.floor(i / 3)) + (i % 3)],
        );
        return Urinary.measure(mesh, bladder.faces).volume;
      };
      eq(shellVolume(2), pose.shown + Urinary.wall, 0.001);
      for (const span of section.spans) {
        const visible = span.code === 2 || (span.code === 3 ? !cut : active);
        for (let i = span.start; i < span.end; i++) {
          const j = 12 * i;
          assert.equal(v[j] !== 10, visible);
          if (span.code !== 3) assert.equal(v[j + 10] % 4096, id);
          if (span.code === 6 && active) eq(v[j + 2] * 1000, pose.center[2], 0.0001);
        }
      }
      if (!active) continue;
      eq(shellVolume(5), volume, 0.001);
      const front = code(5).start,
        back = code(2).start;
      for (let i = 0; i < code(5).end - front; i++) {
        for (let a = 0; a < 3; a++) eq(v[(front + i) * 12 + 3 + a], -v[(back + i) * 12 + 3 + a], 1e-6);
      }
      for (let i = code(6).start; i < code(6).end; i += 4) {
        for (let j = i; j < i + 2; j++)
          for (let a = 0; a < 3; a++) {
            eq(
              v[12 * (j + 2) + a] * 1000 - pose.center[a],
              (v[12 * j + a] * 1000 - pose.center[a]) * pose.inner,
              0.0002,
            );
          }
      }
    }
  }
  for (const mode of [0, 1, 2, 3]) {
    const f = Body.frame(stage.camera(stage.origin(mode), 388, 331, mode), 388, 331);
    const key = ['FJ2573', 'FJ2564', 'FJ2428', 'FJ3149'][mode];
    const [x, y] = f.project(atlas.ranges.get(key).bounds.center);
    assert.ok(x > 85 && x < 303 && y > 5 && y < 326);
  }
}

// The uptake coefficient is a right-continuous whole-intestine intervention.
// Past states, the previous minute and the entire upstream tract are frozen.
{
  const schedule = [
    e('meal', 0, { amount: 100, fiber: 8, fat: 14, protein: 16, duration: 18 }),
    e('meal', 19, { amount: 30, drinkRate: 2.5, duration: 3 }),
    e('walk', 31, { amount: 5.5, duration: 15 }),
    e('meal', 47, { amount: 44, duration: 11 }),
    e('void', 28),
    e('void', 91),
  ];
  const run = D.plan({ renal: D.kidney({ delay: 9 }), glucose: 108 }, schedule, 240);
  const at = 28;
  const a = D.metabolism(run);
  assert.deepEqual(D.uptakeExperiment(run, at, 1), a);
  const b = D.uptakeExperiment(run, at, 0.5);
  for (const series of ['data', 'terms', 'renal', 'mass']) {
    for (const [key, x] of Object.entries(a[series])) {
      if (x?.length !== run.n + 1) continue;
      const end = at + (key === 'systemicRate' ? 0 : 1);
      assert.deepEqual(b[series][key].slice(0, end), x.slice(0, end), key);
    }
  }
  assert.deepEqual(b.renal.samples[0], a.renal.samples[0]);
  assert.notEqual(b.renal.samples[1].mg, a.renal.samples[1].mg);
  eq(b.mass.systemicRate[at], a.mass.systemicRate[at] / 2);
  assert.ok(b.mass.intestine[at + 1] > a.mass.intestine[at + 1]);
  assert.ok(b.data.glucose[at + 1] < a.data.glucose[at + 1]);
  assert.notEqual(b.data.insulin[at + 10], a.data.insulin[at + 10]);
  for (const factor of [0.5, 0.92, 1.5]) {
    const trial = D.uptakeExperiment(run, at, factor);
    for (const [i, row] of trial.rows.entries()) {
      for (const k of ['consumed', 'solid', 'liquid', 'stomach']) assert.deepEqual(row[k], a.rows[i][k]);
      for (let j = 0; j <= run.n; ++j) {
        eq(row.consumed[j], row.stomach[j] + row.intestine[j] + row.absorbed[j], 1e-11);
        assert.ok(row.intestine[j] >= 0 && row.absorbed[j] >= 0);
      }
    }
    const { mass, distribution, terms } = trial;
    for (let i = 1; i <= run.n; i++) {
      eq((terms.appearance[i] * distribution) / 1000, mass.systemic[i] - mass.systemic[i - 1], 1e-11);
      eq(mass.systemicRate[i], 0.8 * 0.06 * (i >= at ? factor : 1) * mass.intestine[i]);
    }
  }
  assert.deepEqual(D.uptakeExperiment(run, run.n, 1.5).data, a.data);
  assert.deepEqual(D.metabolism(run), a);
  const fasting = D.plan({}, []);
  assert.deepEqual(D.uptakeExperiment(fasting, 0, 0.5), D.metabolism(fasting));
  for (const x of [NaN, -1, at + 0.1, run.n + 1, '1', null]) {
    assert.throws(() => D.uptakeExperiment(run, x, 1), /time/);
  }
  for (const x of [NaN, 0.499, 1.501, Infinity, '1', null]) {
    assert.throws(() => D.uptakeExperiment(run, 0, x), /factor/);
  }
}

// The villus prefix selects a spatial scale only. A fresh plan uses the
// ordinary grammar, even for a stopped intake, a walk and multiple meals.
{
  require('../src/human_worldmodel/studio3d/assets/hwm_absorption.js');
  const A = HWMStudio.Absorption;
  for (const word of ['소장 융모', '십이지장 융모', 'intestinal villi', 'intestinal uptake']) {
    const q = parse(word);
    assert.ok(q.keep);
    assert.equal(q.view, 'absorption-lab');
    assert.deepEqual(q.events, []);
  }
  for (const [view, words] of [
    ['소장 융모', '초코파이 한상자 먹고 한시간뒤에 쉬를 할때'],
    ['소장 흡수', '초코파이 두 개 먹고 30분 걷고 바나나 한 개 먹기'],
    ['villus', 'eat 50g carbs over 20 minutes'],
    ['intestinal villi', '2 choco pies and walk 30 minutes'],
  ]) {
    const q = parse(view + ' ' + words);
    const base = parse(words);
    assert.equal(q.view, 'absorption-lab');
    assert.ok(base.ok && q.ok);
    for (const key of ['events', 'inspect', 'start', 'assumptions']) assert.deepEqual(q[key], base[key]);
  }
  assert.equal(parse('소장 융모 초코파이 500개 먹기').ok, false);
  const run = D.plan({ renal: D.kidney({ initial: 0, delay: 7 }) }, [
    e('void', 0),
    e('meal', 2, { amount: 50, fiber: 7, duration: 10 }),
    e('meal', 20, { amount: 20, drinkRate: 1.5, duration: 5 }),
    e('void', 80, { amount: 60 }),
  ], 147);
  const a = A.trace(run), b = A.trace(run, 45, 0.72);
  assert.deepEqual(a.series.glucose, run.data.glucose);
  const csv = A.records(a, b, 45, 0.72).trim().split('\r\n');
  assert.equal(csv.length, (run.n + 1) * 2 + 1);
  const keys = csv[0].split(',');
  assert.equal(csv[1].split(',')[keys.indexOf('void_glucose_pct_w_v')], '');
  for (let i = 1; i < csv.length; i++) {
    const columns = csv[i].split(',');
    assert.equal(columns.length, keys.length);
    const record = Object.fromEntries(keys.map((k, j) => [k, columns[j]]));
    const t = Math.floor((i - 1) / 2);
    const x = i % 2 ? a : b;
    assert.equal(+record.minute, t);
    const k = x.coefficients[t];
    eq(+record.uptake_g_min, x.rows.reduce((n, row) => n + row.intestine[t] * k, 0));
    eq(+record.cumulative_appearance_g + +record.unassigned_g, +record.absorbed_g);
    assert.equal(record.void_glucose_mg_dl === '', t !== 80);
    if (t === 80) eq(+record.void_glucose_mg, (+record.void_ml * +record.void_glucose_mg_dl) / 100);
  }
}

// Changing one drink coefficient must not change the body defaults.
{
  const drink = (amount, at = 0, drinkRate = 4) => e('meal', at, { amount, duration: 2, drinkRate });
  const run = { person: { mass: 63.58 }, start: 480, n: 180, events: [drink(10)] };
  const before = D.metabolism(run);
  const first = D.liquidTransport(run, 0.078, 0.06);
  const second = D.liquidTransport(run, 0.06, 0.078);
  assert.ok(Math.abs(first.mass.stomach[15] - second.mass.stomach[15]) > 0.9);
  for (let m = 0; m <= run.n; m++) {
    for (const key of ['glucose', 'insulin']) {
      eq(first.data[key][m], before.data[key][m]);
      eq(first.data[key][m], second.data[key][m], 1e-10);
    }
    for (const key of Object.keys(before.mass)) eq(first.mass[key][m], before.mass[key][m]);
    eq(first.mass.systemicRate[m], second.mass.systemicRate[m], 1e-10);
  }
  assert.deepEqual(D.metabolism(run), before);
  for (const bad of [null, false, 0, '0.05', NaN, 0.01499, 0.10001, Infinity]) {
    assert.throws(() => D.liquidTransport(run, bad, 0.05), /coefficient/);
    assert.throws(() => D.liquidTransport(run, 0.05, bad), /coefficient/);
  }
  for (const events of [[], [e('meal')], [drink(10), e('walk', 10)], [drink(10), drink(10, 3, 2.5)]]) {
    assert.throws(() => D.liquidTransport({ ...run, events }, 0.06, 0.05), /drink/);
  }
  assert.throws(() => D.liquidTransport({ ...run, person: { renal: D.kidney() } }, 0.04, 0.06), /renal/);
}

// Liquid parameter fitting is confined to its own empty-stores visit.
// Unseen, irregular future periods must use the same rate pair.
{
  require('../src/human_worldmodel/studio3d/assets/hwm_liquid_data.js');
  require('../src/human_worldmodel/studio3d/assets/hwm_liquid.js');
  const { Liquid: L, LiquidData: data } = globalThis.HWMStudio;
  assert.equal(parse('위와 소장 학습').view, 'liquid-lab');
  for (const word of [
    '위와 소장 학습 포도당 음료 32g을 12분 동안 마시고 20분 뒤 포도당 음료 10g 3분 동안 마시기',
    'Liquid order 32 g glucose drink over 12 min, 20 min later 10 g glucose drink over 3 min',
  ]) {
    const x = parse(word);
    assert.ok(x.ok && x.keep);
    assert.deepEqual(x.events, []);
    assert.deepEqual(x.panel.drinks.map((r) => [r.at, r.amount, r.duration]), [[0, 32, 12], [32, 10, 3]]);
  }
  for (const word of [
    '초코파이 한상자', '포도당 음료 10g 마시고 걷기', '물 250ml', '포도당 음료 361g', '포도당 음료 12g 마시고 소변',
  ]) assert.equal(parse('위와 소장 학습 ' + word).ok, false);
  for (const g of ['first', 'second']) {
    const d = data[g];
    const solve = L.targets(g);
    const curves = L.grid.map((_, k) => solve(k));
    assert.equal(curves.length, 96 + 171);
    const fit = L.fit(curves, d.glucose[10].change);
    assert.equal(fit.fixed.q, d.scale);
    assert.equal(fit.free.a, 0.1);
    assert.equal(fit.free.b, 0.1);
    const cells = L.cells(fit);
    for (let i = 0; i < 18; i++) {
      for (let j = 0; j < 18; j++) {
        assert.equal(cells[i][j].rmse, cells[j][i].rmse);
        assert.ok(cells[i][j].rmse >= fit.free.rmse - 1e-9);
      }
    }
    const y = d.glucose[25].change;
    assert.equal(L.choose(g, fit.free, y).order, 'tie');
    assert.equal(L.choose(g, fit.fixed, y).order, g === 'first' ? 'F' : 'S');
    assert.equal(L.fit(curves, curves[43]).fixed.q, 0.73);
    const x = L.visit(g, L.schedule(75), 4, fit.fixed);
    assert.equal(L.observed(x, 'glucose').visits, 12);
    assert.equal(L.observed(x, 'stomach'), null);
    const equal = L.forecast(x, 'tie', 'glucose');
    const f = L.forecast(x, 'F', 'glucose');
    const s = L.forecast(x, 'S', 'glucose');
    for (let m = 0; m <= x.n; m++) eq(equal[m], (f[m] + s[m]) / 2);
    assert.ok(L.gap(x, 'glucose') > 4);
    const schedule = [{ at: 3, duration: 7, amount: 12.5 }];
    const first = L.visit(g, schedule, 2.3, fit.fixed);
    const next = L.visit(g, [...schedule, { at: 54, duration: 11, amount: 4 }], 2.3, fit.fixed);
    assert.equal(L.observed(next, 'glucose'), null);
    for (const i of [0, 1]) {
      for (const key of ['stomach', 'intestine', 'glucose', 'insulin']) {
        assert.deepEqual(next.arms[i][key].slice(0, 55), first.arms[i][key].slice(0, 55));
      }
      assert.notEqual(next.arms[i].glucose[66], first.arms[i].glucose[66]);
    }
    for (const bad of [null, '', [], [10], Array(7), [true, ...y.slice(1)], [...y.slice(1), NaN]]) {
      assert.throws(() => L.fit(curves, bad), /measurements/);
      assert.throws(() => L.choose(g, fit.fixed, bad), /measurements/);
    }
    assert.throws(() => L.records(x, '=bad'), /forecast/);
  }
  assert.throws(() => L.check([]), /schedule/);
  assert.throws(() => L.check([{ at: 0, duration: 0, amount: 10 }]), /schedule/);
  assert.throws(() => L.check([...L.schedule(320), { at: 10, duration: 5, amount: 53 }]), /amount/);
  assert.throws(() => L.check([...L.schedule(10), { at: 1, duration: 5, amount: 4 }]), /overlap/);
}
