'use strict';
// The watch can observe only elapsed minutes, including partial actions.
const assert = require('node:assert/strict');
for (const k of 'math food_data foods dynamics session home_map home_sun home_day home_air home_hob home_pedal home_optics home_watch_history home_watch'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
}
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  A = S.HomeDay,
  H = S.HomeWatchHistory,
  O = S.HomeOptics;
assert.deepEqual(S.HomeWatch.request('손목시계 운동 기록'), { history: true });
assert.deepEqual(S.HomeWatch.request('스마트워치 생활 기록 보여 줘'), { history: true });
assert.deepEqual(S.HomeWatch.request('check my wristwatch history'), { history: true });
assert.equal(S.HomeWatch.request('show my wristwatch history then ride'), undefined);
const ride = (d, amount, rpm, duration) =>
  A.use(d, S.HomeMap.stations.bike[0], 'bike', { kind: 'ergometer', amount, rpm, duration });
const day = A.initial({ start: 1433 });
const initial = H.create(day);
assert.equal(initial.points.length, 1);
assert.throws(() => initial.rows(), RangeError);
assert(initial.fill(1));
assert.deepEqual(H.summary(initial.rows(), 'learned'), { mae: null, count: 0, peak: 0, worst: 0 });
const a = ride(A.walk(A.walk(day, A.strideMinute - 0.02), 0.03), 180, 80, 12);
const b = A.wait(a, 14);
const d = ride(b, 90, undefined, 2);
const snapshot = JSON.stringify(d);
const session = H.create(d);
assert.equal(session.points.length, 30);
assert.equal(session.points[1].rhythm, d.run.data.stepRate[1]);
assert.deepEqual(
  session.points.slice(2, 14).map((r) => [r.action, r.watts, r.rhythm]),
  Array.from({ length: 12 }, () => ['ergometer', 180, 80]),
);
for (const p of session.points.slice(14, 28)) {
  assert.equal(p.action, 'rest');
  assert.equal(p.rhythm, null);
  assert.equal(H.settings(p, 195).artifact, 0);
}
assert.equal(session.points.at(-1).source, 'default_rpm');
assert.equal(session.points.at(-1).rhythm, S.HomePedal.defaultRPM);
assert.equal(session.points.at(-1).minute, 1462);
assert.throws(() => session.change(201), RangeError);
assert.throws(() => session.change(2.5), RangeError);
assert(!session.fill(2));
assert.equal(session.progress, 2 / 30);
assert.throws(() => H.csv(session, 'optical'), RangeError);
// Simulate quitting a long scan and dragging the noise control.
session.change(0);
assert.equal(session.progress, 0);
session.fill(5);
session.change(200);
session.fill(1);
session.change(120);
for (let i = 0; i < session.points.length; i++) {
  const expected = O.sample(H.settings(session.points[i], session.strength));
  const actual = session.sample(i);
  for (const key of O.types) assert.equal(actual[key], expected[key]);
}
assert(session.fill(1));
const rows = session.rows(),
  report = H.summary(rows, 'optical');
assert.equal(report.count, 15);
assert.equal(report.peak, 13);
assert.equal(rows[13].optical, 80);
assert(rows[13].hr > 150);
assert(rows[14].hr < rows[13].hr);
assert.equal(report.mae, rows.slice(1).reduce((e, p) => e + Math.abs(p.optical - p.hr), 0) / 29);
assert.equal(
  report.worst,
  rows.findIndex(
    (r) => Math.abs(r.optical - r.hr) === Math.max(...rows.slice(1).map((z) => Math.abs(z.optical - z.hr))),
  ),
);
assert.throws(() => H.csv(session, 'toString'), RangeError);
session.change(0);
assert(session.fill(30));
const still = session.rows();
assert.notEqual(still[13].optical, 80);
assert.deepEqual(still.slice(14, 28), rows.slice(14, 28));
assert.equal(JSON.stringify(d), snapshot);
// Returning to the doorway must not double count steps or read planned values.
const returned = A.initial({ start: d.start, person: d.person, events: d.events, at: d.at });
assert.deepEqual(H.timeline(returned), H.timeline(d));
const soon = A.initial({
  events: [
    D.makeEvent('walk', 0, { amount: 4, duration: 3 }),
    D.makeEvent('ergometer', 5, { amount: 150, duration: 4, rpm: 88 }),
  ],
  at: 2,
});
assert.equal(H.timeline(soon).length, 3);
assert.equal(H.timeline(soon)[2].action, 'walk');
const forbidden = {
  get kind() {
    throw Error('future');
  },
  at: 6,
};
const cropped = {
  ...d,
  at: 5,
  log: [
    ...d.log.slice(0, 2),
    {
      at: 6,
      get action() {
        throw Error('future');
      },
    },
  ],
  entry: { at: 0, events: [forbidden] },
  run: {
    data: {
      ...d.run.data,
      hr: new Proxy(Array.from(d.run.data.hr), {
        get(v, k) {
          if (Number(k) > 5) throw Error('future');
          return v[k];
        },
      }),
    },
  },
};
assert.deepEqual(H.timeline(cropped), H.timeline(d).slice(0, 6));
const graft = A.initial({ at: 5, events: [D.makeEvent('walk', 1, { amount: 4, duration: 3, grade: 4 })] });
assert.equal(H.timeline(graft)[2].rhythm, null);
const longest = H.create(A.initial({ at: 1440 }));
let fills = 0;
while (!longest.fill(64)) {
  assert(++fills < 30);
}
assert.equal(longest.rows().length, 1441);
assert.equal(fills, 22);
