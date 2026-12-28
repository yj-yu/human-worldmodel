'use strict';
const assert = require('node:assert/strict');
for (const name of ['dynamics', 'cardio_clock', 'walk_return_data', 'walk_return'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, CardioClock: C, WalkReturn: R } = globalThis.HWMStudio,
  e = D.makeEvent;
const near = (x, y, tol = 1e-9) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
const walk = e('walk', 0, { amount: 5, duration: 5 });
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const ride = e('ergometer', 0, { duration: 5, amount: 100, rpm: 55 });
const cases = [
  [person, [walk]],
  [{}, []],
  [
    person,
    [
      walk,
      e('run', 5, { amount: 9, duration: 3 }),
      e('heat', 0, { amount: 33, duration: 11 }),
      e('stress', 2, { duration: 7 }),
      e('coffee', 1, { amount: 80, duration: 5 }),
      e('water', 2, { amount: 400 }),
    ],
  ],
  [
    { fitness: 25, mass: 48 },
    [
      e('run', 0, { duration: 3, amount: 15 }),
      e('run', 3, { duration: 8, amount: 9 }),
      e('coffee', 2, { amount: 150, duration: 5 }),
    ],
  ],
  [
    { cycleReading: { rest: 28, active: 5 } },
    [ride, e('ergometer', 5, { amount: 60, duration: 3 }), e('walk', 8, { duration: 4 })],
  ],
  [{ cycleReading: { rest: 8, active: 90 } }, [ride, e('run', 5, { duration: 5, amount: 12 })]],
  [
    { fitness: 75, mass: 100, cycleReading: { rest: 28, active: 5 } },
    [e('ergometer', 0, { amount: 100, duration: 7 })],
  ],
  [{}, [e('walk', 5, { grade: 6, amount: 4, duration: 10 }), e('wind', 0, { amount: 5, duration: 20 })]],
  [
    person,
    [
      e('meal'),
      e('sleep', 0, { amount: 5 }),
      e('run', 35, { amount: 10, duration: 60 }),
      e('water', 70),
      e('heat', 0, { amount: 35, duration: 90 }),
    ],
  ],
  [person, [e('walk', 1437, { amount: 4, duration: 3 })]],
];
const fields = ['hr', 'oxygen', 'flow', 'breaths', 'tidal', 'ventilation', 'stroke', 'o2Pulse', 'steps'];
const totals = ['beats', 'oxygenL', 'airL', 'breathCount', 'steps'];
let seenHigh = false,
  seenReset = false,
  seenClip = false;
for (const [p, events] of cases) {
  const day = D.plan(p, events, 1440, 1385);
  const baseline = structuredClone(day);
  const clock = C.compile(day);
  const q = clock.frame;
  let old = q(0);
  for (let m = 0; m <= day.n; m++) {
    const t = m * 60,
      s = q(t);
    for (const name of fields) near(s[name], day.data[name][m]);
    for (const name of totals) assert.ok(s[name] >= old[name]);
    near((s.hr * s.stroke) / 1000, s.flow);
    near(s.ventilation, (s.breaths * s.tidal) / 1000);
    near(s.o2Pulse * s.hr, day.person.mass * s.oxygen);
    if (m > 0) for (const name of fields) near(q(t - 1e-6)[name], s[name], 0.0001);
    old = s;
    if (s.cycleReset) seenReset = true;
    if ((s.oxygen - 3.5) / (day.person.fitness - 3.5) > 0.65) seenHigh = true;
    if (m < day.n) {
      const mid = q(t + 23);
      near(mid.cadence, day.data.stepRate[m + 1]);
      if (mid.oxygen > 4 && mid.breaths === day.person.breaths) seenClip = true;
      near(mid.steps, s.steps + (23 * mid.cadence) / 60);
    }
  }
  assert.equal(clock.duration, 86400);
  assert.deepEqual(q(-1), q(0));
  assert.deepEqual(q(1e8), q(86400));
  assert.throws(() => q(NaN));
  const a = q(250.1);
  q(3500);
  q(1);
  assert.deepEqual(a, q(250.1));
  const start = clock.between(0, 11.07),
    piece = clock.between(11.07, 709.1),
    whole = clock.between(0, 709.1);
  for (const name of totals) near(start[name] + piece[name], whole[name]);
  for (const key of ['beats', 'breathCount', 'steps']) {
    for (const t of [0, 73, 255.3, 674, 85001.7, 86400]) {
      const label = q(t)[key],
        hit = clock.crossing(key, label);
      assert.ok(hit !== null && hit <= t + 1e-7);
      near(q(hit)[key], label, 3e-8);
    }
    assert.equal(clock.crossing(key, q(86400)[key] + 0.01), null);
    assert.equal(clock.crossing(key, -1), null);
  }
  // Numerical midpoint integration of instantaneous outputs on a 10 ms
  // grid, independent of the analytic primitive and threshold crossings.
  for (const m of [0, 3, 5, 7, 8, 11, 15, 35, 95, 1439]) {
    const begin = 60 * m + 0.32,
      end = 60 * m + 59.77;
    const a = [0, 0, 0, 0];
    const samples = 5945;
    for (let k = 0; k < samples; k++) {
      const z = q(begin + ((end - begin) * (k + 0.5)) / samples);
      a[0] += z.hr;
      a[1] += (z.oxygen * day.person.mass) / 1000;
      a[2] += z.ventilation;
      a[3] += z.breaths;
    }
    const change = clock.between(begin, end);
    for (const [j, key] of totals.slice(0, 4).entries())
      near(change[key], (a[j] * (end - begin)) / (60 * samples), 0.000002);
  }
  assert.deepEqual(day, baseline);
}
assert.ok(seenReset && seenHigh && seenClip, [seenReset, seenHigh, seenClip].join(','));
// A short isolated walk reduces to the existing day rule. Its timing
// stops matching the conditional forecast when a second effort intervenes.
const ordinary = D.plan(person, [walk]);
const anchor = R.anchors(ordinary, R.bouts(ordinary)[0], 5);
const model = R.scenario(anchor);
const c = C.compile(ordinary);
const next = C.compile(D.plan(person, [walk, e('run', 6, { duration: 5, amount: 9 })]));
for (const t of [0, 0.001, 10, 60, 79.01, 180]) {
  const { hr, oxygen, beats, litres } = model.frame(t);
  const f = c.frame(300 + t),
    total = c.between(300, 300 + t);
  near(f.hr, hr);
  near(f.oxygen, oxygen);
  near(total.beats, beats);
  near(total.oxygenL, litres);
  if (t <= 60) near(next.frame(300 + t).hr, f.hr);
  else assert.ok(next.frame(300 + t).hr > f.hr);
}
near(c.frame(360).hr, 77.826049670609);
near(c.between(300, 360).airL, 17.152986712269907);
near(c.between(300, 360).breathCount, 19.351256208696455);
