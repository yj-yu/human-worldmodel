'use strict';
// Only generated toy schedules and example series. No network or real log.
const assert = require('node:assert/strict');
const dir = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'food_data foods dynamics prompt tissue_signal meal_ride_data meal_ride_model meal_next_data meal_next_model sensor_trend_data sensor_trend_model sensor_trend_series sensor_trend_plot'.split(
  ' ',
))
  require(dir + key + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  M = S.SensorTrendModel,
  R = S.SensorTrendSeries,
  Q = S.SensorTrendData;
assert.equal(Q.gates.point, false);
assert.equal(Q.gates.band, false);
const day = D.plan({}, []);
const ko = '초코파이 두 개 먹고 30분 뒤 실내 자전거 120W 75rpm 20분, 10분 뒤 소변';
const en = 'Eat two Choco Pies, after 30 min ride a stationary bike at 120 W and 75 rpm for 20 min';
assert.equal(M.request('센서 추세 ' + ko).text, ko);
assert.equal(M.request('next CGM reading ' + en).text, en);
assert.deepEqual(M.request('다음 센서값'), { text: '' });
for (const word of [
  '식후 운동 비교',
  '다음 15분 예측',
  'sensor trendset',
  '다음 센서값없어',
  null,
  '센서 추세 ' + ko.repeat(14),
])
  assert.equal(M.request(word), null);
const w = R.enter(ko, day);
const v = R.enter(en, day);
assert.deepEqual(w.data, v.data);
assert.equal(w.day.events.at(-1).kind, 'void');
assert.equal(w.day.events.at(-1).at, 65);
assert.equal(w.indices.length, 25);
assert.deepEqual(w.data.slice(0, 4), [null, null, null, null]);
const i = w.indices[R.locate(w, 51)];
assert.equal(i, 103);
assert.equal(R.minute(w, i), 45);
assert.equal(w.data[i], 113.4);
const before = JSON.stringify(w.day);
const raw = R.past(w.data, i);
const p = M.forecast(raw);
assert.ok(Math.abs(p.values.neural.center - 112.00597341571775) < 1e-8);
assert.ok(Math.abs(p.values.adaptive.center - 114.66918344868189) < 1e-8);
assert.equal(p.values.conditional.center, p.values.neural.center);
const other = w.data.map((x, j) => (j <= i ? x : 557));
assert.deepEqual(M.forecast(R.past(other, i)), p);
const edits = raw.slice(-6);
edits[5] = 540;
const manual = M.forecast(R.past(w.data, i, edits));
assert.equal(manual.profile.now, 540);
assert.equal(manual.group, 'rapid');
assert.equal(manual.values.trend.center, 600);
assert.equal(R.past(w.data, i)[100], 113.4);
const check = M.grade(p, w.data[i + 1]);
assert.equal(check.target, 107.7);
assert.ok(check.rows.adaptive.covered);
assert.equal(check.rows.neural.error, p.values.neural.center - 107.7);
assert.deepEqual(p, M.forecast(raw));
assert.equal(JSON.stringify(w.day), before);
const empty = R.world(w.day, 9.7, 0);
const slow = R.world(w.day, 20.5, 195);
assert.deepEqual(w.data.slice(100), empty.data.slice(100));
assert.notDeepEqual(w.data.slice(0, 95), empty.data.slice(0, 95));
assert.notEqual(p.profile.x[10], M.forecast(R.past(empty.data, i)).profile.x[10]);
assert.notEqual(slow.data[103], w.data[103]);
assert.throws(() => R.world(day, 8, 400));
assert.throws(() => R.world(day, 50, 0));
assert.deepEqual([5, 5.1, 14.9, -15, -5].map(M.group), ['quiet', 'middle', 'middle', 'rapid', 'quiet']);
assert.throws(() => M.forecast(raw.slice(0, -1)));
assert.throws(() => M.forecast([...raw, 80]));
assert.throws(() => M.forecast([...raw.slice(0, -1), null]));
assert.throws(() => M.forecast(Array(101)));
assert.throws(() => M.grade(p, 0));
const example = R.example();
const privateSession = R.file(example);
assert.equal(privateSession.kind, 'file');
assert.equal(privateSession.day, undefined);
assert.equal(privateSession.indices[0], 100);
assert.equal(privateSession.data[41], null);
assert.deepEqual(privateSession, R.file('\ufeff' + example.trimEnd()));
assert.deepEqual(privateSession, R.file(example.replaceAll('\r', '')));
for (const a of [
  example.replace('minute', 'date'),
  example.replace('15,', '16,'),
  example.replace('15,', '0,'),
  example.replace('15,', '15,1,'),
  example.replace('15,', '15,=SUM('),
  example.replace('15,', '15,600'),
  example.replace('15,', '15,사람'),
  example.slice(0, 180),
  'x'.repeat(R.limit + 1),
])
  assert.throws(() => R.file(a));
const audit = R.audit(privateSession.data);
assert.equal(audit.issued, 28);
assert.equal(audit.scored, 27);
assert.ok(audit.stats.neural.mae > 0);
const a = privateSession.data.slice(0, 101);
assert.deepEqual(R.audit(a), { issued: 1, scored: 0, stats: {} });
const b = privateSession.data.slice();
b[101] = null;
assert.ok(R.supported(b, 100));
assert.ok(!R.supported(b, 101));
assert.ok(!R.supported(b, 106));
assert.ok(R.supported(b, 107));
assert.ok(!R.supported(b, 99));
assert.equal(R.audit(b).scored, 20);
assert.throws(() => R.past(a, 99));
const over = R.enter('초코파이 한상자 먹고 한시간뒤에 쉬를 할때', day);
assert.equal(over.day.events[0].amount, 300);
assert.equal(over.day.events.at(-1).at, 80);
assert.equal(over.data[103], 177.3);

// Forecasts, the optional interval and the hidden next value share the +15 tick.
for (const width of [220, 236, 320, 391, 960]) {
  const svg = { clientWidth: width, setAttribute() {} };
  for (const show of [false, true]) {
    S.SensorTrendPlot.recent(svg, (ko) => ko, raw, p, 'conditional', show ? M.grade(p, w.data[i + 1]) : null);
    const point = Number(svg.innerHTML.match(/<text x="([.0-9]+)"[^>]*>\+15<\/text>/)[1]);
    const x = Array.from(svg.innerHTML.matchAll(/<circle cx="([.0-9]+)"/g), (match) => Number(match[1]));
    assert.equal(x.length, show ? 8 : 7);
    assert.ok(x.slice(0, -6).every((k) => k === point));
    const pastX = x.slice(-6);
    const span = (point - pastX[0]) / 6;
    pastX.forEach((v, j) => assert.ok(Math.abs(v - pastX[0] - span * j) < 0.02));
    assert.equal(svg.innerHTML.includes('#e4b4ff'), show);
    assert.ok(svg.innerHTML.includes('M' + point + ' '));
    assert.ok(!/NaN|Infinity|undefined/.test(svg.innerHTML));
  }
}
