'use strict';
// Test traversal, edits and exported comparisons against independent
// projections of the original day. No DOM, network or graphics required.
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics session home_map home_day home_outdoor home_air home_particles han_data han_parks han_route han_walk'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { HanParks: P, HanRoute: R, HomeDay: H, HanWalk: W } = globalThis.HWMStudio;
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
for (const key of ['nodeul', 'seonyudo']) {
  const g = P.create(key);
  const destination = (id) => g.names.find((q) => q.code === id);
  const base = H.walk(H.walk(H.initial({ at: 22, start: 470 }), 31), 28, [12, 28]);
  const before = JSON.stringify(base);
  const t = W.make(g, base);
  assert.equal(t.at, 0);
  assert.throws(() => t.adopt(), /distance/);
  if (g.shoreTrip) {
    const stay = W.make(g, base);
    stay.seek(148.6);
    const preview = stay.path;
    stay.tour(null, true, true);
    assert.equal(stay.mode, 'shore');
    near(stay.path.length, R.join(g, g.shoreTrip.tour).length);
    stay.seek(stay.path.length);
    assert.deepEqual(stay.adopt(), R.advance(base, stay.path.length));
    near(stay.minute(), base.at + Math.floor((base.pending + stay.at) / H.strideMinute));
    assert.ok(stay.report().includes(stay.at.toFixed(3)));
    stay.tour(35, true, true);
    near(stay.path.length, H.strideMinute * 35);
    assert.equal(stay.mode, 'shore-time');
    assert.deepEqual(stay.future, R.advance(base, 35 * H.strideMinute));
    assert.equal(
      stay.path.spans.some((s) => s.edge.kind === 'arch'),
      false,
    );
    assert.ok(stay.undo());
    assert.equal(stay.mode, 'shore');
    near(stay.at, stay.path.length);
    assert.ok(stay.undo());
    near(stay.at, 148.6);
    near(stay.path.length, preview.length);
    assert.equal(stay.mode, 'tour');
    assert.equal(JSON.stringify(base), before);
  }
  const loop = t.path.length;
  for (const v of [-1, 0, 1.5, 181, NaN, '30']) {
    assert.throws(() => t.tour(v), /duration/);
  }
  t.tour(180);
  near(t.path.length, 13500);
  assert.equal(t.future.at, 202);
  near(t.future.pending, 59);
  assert.ok(t.undo());
  near(t.path.length, loop);
  assert.ok(!t.undo());
  const len = t.path.length;
  const original = t.report();
  // Fractional, repeated, reversed and exact minute-boundary scrubs.
  for (const m of [3.5, 15.999, 16, 76, 178.5, len, 221.45, 87.38, 16, len + 1]) {
    t.seek(m);
    const d = Math.min(m, len);
    let walk = base;
    for (let x = 0; x < d; x += 25.5) {
      const part = Math.min(25.5, d - x);
      walk = H.walk(walk, part, [0, part]);
    }
    const elapsed = Math.floor((59 + d) / 75);
    const home = elapsed ? H.wait(base, elapsed) : base;
    assert.equal(t.minute(), base.at + elapsed);
    const saved = t.adopt();
    assert.equal(saved.at, walk.at);
    near(saved.pending, walk.pending);
    near(saved.metres, walk.metres);
    for (const [id] of W.metrics) {
      const r = t.reading(id);
      near(r.base, H.value(base, id));
      near(r.home, H.value(home, id));
      near(r.walk, H.value(walk, id));
      near(r.walk, H.value(saved, id));
    }
  }
  assert.equal(t.report(), original);
  const rows = t
    .report()
    .trim()
    .split('\r\n')
    .map((s) => s.split(','));
  assert.equal(rows.length, t.future.at - base.at + 3);
  assert.equal(rows[0].length, 6 + 2 * W.metrics.length);
  for (const [i, row] of rows.slice(1).entries()) {
    const endpoint = i === rows.length - 2;
    const m = endpoint ? len : i ? i * 75 - 59 : 0;
    assert.equal(+row[0], t.minute(m));
    assert.equal(row[1], g.key);
    near(+row[2], m, 0.00051);
    const [lat, lon] = P.coordinate(g, R.sample(t.path, m).p);
    near(+row[3], lat);
    near(+row[4], lon);
    const daily = t.reading('hr', m);
    near(+row[6], daily.walk, 5.1e-6);
    near(+row[7], daily.home, 5.1e-6);
  }
  t.seek(100.54);
  const here = t.pose().p;
  const old = t.path;
  const first = destination(g.nodeul ? 'sunset' : 'pond');
  const next = destination(g.nodeul ? 'wood' : 'pavilion');
  assert.ok(t.go(first));
  const leg = t.path.length;
  near(P.gap(here, t.pose().p), 0);
  near(P.gap(t.path.last.p, first.p), 0);
  for (let i = 0; i < t.at; i += 4.93) near(P.gap(R.sample(t.path, i).p, R.sample(old, i).p), 0);
  assert.ok(!t.go(first, true));
  assert.ok(t.go(next, true));
  near(t.path.length, leg + R.join(g, [first, next]).length);
  assert.equal(t.goal, next.code);
  assert.equal(t.edits, 2);
  t.seek(t.path.length);
  assert.ok(t.undo());
  near(t.at, 100.54);
  near(t.path.length, leg);
  assert.equal(t.goal, first.code);
  assert.ok(t.undo());
  assert.equal(t.report(), original);
  assert.equal(JSON.stringify(base), before);

  // A sentence is a single edit. Check both the measured walk and
  // every checkpoint against a real walk with the same partial minute.
  {
    const walk = W.make(g, base);
    const sentence = g.nodeul
      ? '노들섬에서 노들스탠드를 거쳐 한강대교까지 걸어가'
      : '선유도공원에서 매점 앞을 지나 양화선착장까지 산책';
    const plan = R.request(sentence).plan;
    const original = walk.report();
    const preview = walk.draft(plan);
    assert.ok(!preview.issue && !preview.cut);
    assert.equal(walk.report(), original);
    assert.equal(walk.edits, 0);
    assert.equal(walk.itinerary({ stops: [plan.stops[0], 'unknown'] }), false);
    assert.equal(walk.itinerary({ stops: [] }), false);
    assert.equal(walk.itinerary({ start: 'unknown', stops: plan.stops }), false);
    assert.equal(walk.edits, 0);
    assert.ok(walk.itinerary(plan));
    near(walk.path.length, preview.path.length);
    near(walk.path.length, g.nodeul ? 568.676 : 471.348, 0.001);
    assert.equal(walk.edits, 1);
    assert.equal(walk.goal, plan.stops[1]);
    assert.deepEqual(
      walk.arrivals.map((a) => a.code),
      [g.nodeul ? 'yard' : 'park', ...plan.stops],
    );
    for (const { code, at } of walk.arrivals) {
      walk.seek(at);
      near(P.gap(walk.pose().p, destination(code).p), 0, 0.001);
      if (!at) continue;
      const saved = R.advance(base, at);
      assert.deepEqual(walk.adopt(), saved);
      assert.equal(walk.minute(), saved.at);
      for (const k of ['hr', 'glucose']) near(walk.reading(k).walk, H.value(saved, k));
    }
    const first = walk.arrivals[1].at;
    walk.seek(first);
    const xyz = walk.pose().p;
    const alternate = g.nodeul ? 'station' : 'white';
    const other = { start: alternate, stops: plan.stops };
    assert.equal(walk.draft(other).issue, 'origin');
    assert.equal(walk.itinerary(other), false);
    assert.equal(walk.edits, 1);
    const checkpoints = walk.arrivals;
    const extra = { stops: [alternate], round: true };
    assert.ok(walk.itinerary(extra, true));
    assert.deepEqual(walk.arrivals.slice(0, 3), checkpoints);
    assert.equal(walk.arrivals[3].code, alternate);
    assert.equal(walk.arrivals[4].code, plan.stops[1]);
    near(walk.at, first);
    near(P.gap(walk.pose().p, xyz), 0, 0.001);
    assert.ok(walk.undo());
    assert.deepEqual(walk.arrivals, checkpoints);
    assert.ok(walk.itinerary(extra));
    assert.deepEqual(
      walk.arrivals.map((a) => a.code),
      [checkpoints[0].code, plan.stops[0], alternate, plan.stops[0]],
    );
    near(P.gap(walk.path.last.p, xyz), 0, 0.001);
    assert.ok(walk.undo());
    assert.ok(walk.undo());
    assert.equal(walk.report(), original);
    assert.deepEqual(walk.arrivals, []);
    assert.equal(walk.edits, 0);
    // Reversed routes can have different crossing choices but must
    // finish at the requested entrance and survive the daily time cap.
    assert.ok(walk.itinerary({ ...other, round: true }));
    near(P.gap(walk.path.first.p, destination(alternate).p), 0, 0.001);
    near(P.gap(walk.path.last.p, destination(alternate).p), 0, 0.001);
    const cut = W.make(g, H.walk(H.initial({ at: 1439 }), 41));
    assert.ok(cut.draft(plan).cut);
    assert.ok(cut.itinerary(plan));
    assert.ok(cut.short);
    near(cut.path.length, 34);
    assert.equal(cut.goal, '');
    assert.ok(cut.arrivals.at(-1).at > cut.path.length);
    assert.equal(cut.draft(plan, true).issue, 'time');
    assert.ok(cut.undo());
    assert.equal(cut.short, true);
    assert.equal(JSON.stringify(base), before);
  }
  const late = W.make(g, H.walk(H.initial({ at: 1439 }), 41), 15);
  assert.ok(late.short);
  near(late.path.length, 34);
  late.seek(35);
  const full = late.adopt();
  assert.equal(full.at, 1440);
  near(full.pending, 0);
  assert.ok(!late.go(next, true));
  const browse = W.make(g, full);
  assert.equal(browse.issue, 'time');
  assert.equal(browse.future, null);
  browse.seek(81);
  assert.throws(() => browse.adopt(), /distance/);
  assert.throws(() => browse.report(), /time/);
  assert.equal(browse.minute(), 1440);
  assert.equal(browse.reading('hr').walk, H.value(full, 'hr'));
}
