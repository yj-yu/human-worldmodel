'use strict';
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics session home_map home_day home_outdoor home_air home_particles han_data han_parks han_route'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { HanParks: P, HanRoute: R, HomeDay: H } = globalThis.HWMStudio;
const near = (x, y, eps = 1e-7) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
for (const [key, km] of [
  ['nodeul', 1.8044],
  ['seonyudo', 1.893507],
]) {
  const g = P.create(key),
    { edges, knots, names, outline, tracks } = g;
  const route = R.circuit(g);
  near(route.length, km * 1000, 0.002);
  near(P.gap(route.first.p, route.last.p), 0);
  const find = (term) => R.search(g, term).map((p) => p.code);
  assert.deepEqual(
    find('  '),
    names.map((n) => n.code),
  );
  assert.deepEqual(find('[]'), []);
  assert.deepEqual(find('not a place'), []);
  for (const n of names) {
    assert.ok(R.search(g, n.ko).includes(n));
    assert.ok(R.search(g, n.en).includes(n));
  }
  if (g.nodeul) {
    assert.deepEqual(find('노들 역'), ['station']);
    assert.deepEqual(find('  SUBWAY'), ['station']);
    assert.deepEqual(find('창가'), ['gardenview']);
    assert.deepEqual(find('03338'), ['skybus']);
    assert.deepEqual(find('스카이스위트 03339'), ['plantbus']);
    assert.deepEqual(find('이촌 brunch'), ['urban']);
    assert.deepEqual(R.itinerary(g, '03339 정류장을 거쳐 어반플랜트까지').stops, ['plantbus', 'urban']);
  } else {
    assert.deepEqual(find('창가'), ['window']);
    assert.deepEqual(find('서편 coffee'), ['coffee']);
    assert.deepEqual(find('CaFÉ'), find('cafe'));
    assert.deepEqual(find('카페 동편'), ['tea']);
  }
  assert.ok(outline.length > 40 && names.length >= 9 && g.banks.length >= 2);
  for (const p of outline) {
    const c = P.coordinate(g, [p[0], 0, p[1]]);
    assert.ok(c[0] > 37.5 && c[0] < 37.56 && c[1] > 126.88 && c[1] < 126.97);
  }
  // Independent all-pairs reference for every fractional landmark pair.
  const d = knots.map((a) => knots.map((b) => (a === b ? 0 : Infinity)));
  for (const e of edges) {
    const length = P.gap(e.a.p, e.b.p);
    near(length, e.length);
    d[e.a.id][e.b.id] = d[e.b.id][e.a.id] = Math.min(length, d[e.b.id][e.a.id]);
    if (['walk', 'rim', 'square'].includes(e.kind) && e.way !== 270320112)
      for (let j = 0; j <= 10; j++) {
        const [x, , z] = P.mix(e.a.p, e.b.p, j / 10);
        assert.ok(P.inside([x, z], outline), e.way + ' turns off the island');
      }
  }
  for (let k = 0; k < d.length; k++)
    for (let i = 0; i < d.length; i++)
      for (let j = 0; j < d.length; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  assert.ok(d[0].every(Number.isFinite));
  for (const a of names)
    for (const b of names) {
      const path = R.join(g, [a, b]);
      let length = a.edge === b.edge ? P.gap(a.p, b.p) : Infinity;
      for (const i of [a.edge.a, a.edge.b])
        for (const j of [b.edge.a, b.edge.b])
          length = Math.min(length, P.gap(a.p, i.p) + d[i.id][j.id] + P.gap(j.p, b.p));
      near(path.length, length);
      near(P.gap(path.first.p, a.p), 0);
      near(P.gap(path.last.p, b.p), 0);
      let previous = a.p;
      for (const s of path.spans) {
        near(P.gap(previous, R.point(s.edge, s.from).p), 0);
        previous = R.point(s.edge, s.to).p;
      }
      const pos = R.pose(path, path.length * 0.41);
      assert.ok(Number.isFinite(pos.yaw));
      near(P.gap(pos.p, R.clip(path, pos.at).last.p), 0);
    }
  for (const edge of edges) {
    const a = R.point(edge, 0.16),
      b = R.point(edge, 0.71);
    near(R.join(g, [b, a]).length, 0.55 * edge.length);
    near(R.nearest(g, a.p[0], a.p[2]).d, 0);
  }
  const repeated = R.circuit(g, 4321.5);
  near(repeated.length, 4321.5);
  near(P.gap(repeated.last.p, R.sample(route, 4321.5 % route.length).p), 0);
  const lines = R.csv(g, route, H.initial()).trim().split('\r\n');
  assert.equal(lines.length, route.spans.length + 2);
  near(Number(lines.at(-1).split(',')[1]), route.length, 0.001);
  const bridge = tracks.find((q) => q.kind === (g.nodeul ? 'deck' : 'arch'));
  assert.ok(bridge.points.some((p) => p[1] > g.ground + 5));
  if (g.nodeul) {
    const at = (code) => names.find((n) => n.code === code);
    for (const [code, h] of [
      ['terrace', 12.4],
      ['court', 5.2],
      ['cross', 12.4],
      ['skyway', 19.4],
      ['roof', 19.4],
      ['hall', 12.4],
      ['wood', 12.4],
    ]) {
      const { p } = at(code);
      near(p[1], h);
      const [x, z] = P.nodeulFrame.coord([p[0], p[2]]);
      near(P.gap(P.nodeulFrame.point(x, z, h), p), 0);
    }
    const routeBetween = (a, b) => R.join(g, [at(a), at(b)]);
    const ways = (path) => [...new Set(path.spans.map((s) => s.edge.way))];
    // North bank paths reach the public lobby and the upper café
    // through one door. Close in plan does not mean connected.
    const windowPath = routeBetween('plantbus', 'gardenview');
    near(windowPath.length, 29.255, 0.001);
    near(routeBetween('yard', 'urban').length, 821.458, 0.001);
    near(routeBetween('yard', 'atrium').length, 834.456, 0.001);
    near(routeBetween('yard', 'gardenview').length, 848.693, 0.001);
    assert.deepEqual(ways(windowPath), ['plant-entrance', 'plant-stair', 'plant-gallery']);
    assert.equal(at('plantbus').p[1], 12.4);
    near(at('gardenview').p[1], 16.02);
    const landing = g.byId.get('plant-entrance');
    const turn = landing.nodes[0];
    assert.ok(turn.edges.filter((e) => e.way === 946008042).length === 2);
    near(P.gap(turn.p, at('plantbus').p), 0);
    const crossRoad = routeBetween('skybus', 'plantbus');
    near(crossRoad.length, 1293.11, 0.001);
    assert.ok(ways(crossRoad).includes(816969707));
    assert.ok(ways(crossRoad).includes(946008042));
    assert.ok(ways(crossRoad).includes(946008036));
    assert.ok(ways(windowPath).every((w) => !ways(crossRoad).includes(w)));
    const yard = routeBetween('yard', 'court');
    near(yard.length, 193.703, 0.001);
    // Either side of the Stand gives an equally short route.
    for (const aisle of ['stand-steps', 'terrace-steps']) {
      const via = R.join(g, [at('yard'), R.point(g.byId.get(aisle).edges[1], 0.5), at('court')]);
      near(via.length, yard.length);
      const path = ways(via);
      assert.deepEqual(path.slice(0, 3), [989393034, 'yard-apron', aisle]);
      assert.deepEqual(path.slice(-4), ['west-arcade', 'nodeul-square', 'sunken-steps', 'courtyard']);
    }
    assert.ok(!g.byId.has('book-steps'));
    near(routeBetween('yard', 'stage').length, 138.136, 0.001);
    assert.deepEqual(ways(routeBetween('stage', 'cross')), ['book-landing', 'west-arcade', 'nodeul-square']);
    // Neither the court nor the skybridge is at the height of the square.
    const ascent = routeBetween('court', 'skyway');
    assert.deepEqual(ways(ascent), [
      'courtyard',
      'sunken-steps',
      'nodeul-square',
      'west-arcade',
      'book-landing',
      816969706,
      816969707,
    ]);
    near(ascent.length, 222.558, 0.001);
    near(routeBetween('yard', 'roof').length, 348.154, 0.001);
    near(routeBetween('skyway', 'roof').length, 93.623, 0.001);
    near(routeBetween('skyway', 'wood').length, 255.756, 0.001);
    const edge = routeBetween('roof', 'wood');
    near(edge.length, 197.358, 0.001);
    assert.deepEqual(ways(edge), [
      'forest-roof',
      1185468008,
      1185468007,
      1185468009,
      946008042,
      1279933073,
      'forest-edge',
    ]);
    const [px, , pz] = edge.last.p;
    assert.ok(!P.inside([px, pz], g.way(989393020)));
    assert.equal(g.byId.get('forest-edge').nodes.at(-1).edges.length, 1);
    assert.equal(g.byId.get(1279933073).points.length, g.way(1279933073).length - 1);
    // Both approaches leave the island by a real sidewalk and a
    // mapped crossing. Passing under the viaduct never changes level.
    const west = routeBetween('yard', 'station');
    const east = routeBetween('yard', 'jeong');
    assert.deepEqual(ways(west).slice(-4), [946008036, 537813369, 538351845, 946008034]);
    assert.deepEqual(
      ways(east).slice(-8),
      [946008042, 531884543, 1370196397, 537813370, 1370166334, 1370166335, 1370186391, 946008045],
    );
    for (const id of [538351845, 1370196397, 537813370, 1370166334, 1370166335, 1370186391]) {
      const path = g.byId.get(id);
      assert.equal(path.kind, 'crossing');
      assert.deepEqual(
        path.points.map(([x, , z]) => [x, z]),
        g.way(id),
      );
      for (const p of path.points) near(p[1], 12.4);
    }
    for (const [id, length] of Object.entries({
      naru: 767.981,
      station: 860.804,
      water: 847.133,
      pitch: 1053.629,
      practice: 1087.399,
      southbank: 686.446,
      jeong: 984.211,
      suite: 653.209,
    }))
      near(routeBetween('yard', id).length, length, 0.001);
    const flight = g.byId.get(630100248);
    near(flight.points[0][1], 4.9);
    near(flight.points.at(-1)[1], 12.4);
    assert.equal(flight.nodes.at(-1), g.byId.get(537813369).nodes[2]);
    const trip = R.join(g, g.shoreTrip.tour);
    near(trip.length, 2223.844, 0.001);
    near(P.gap(trip.first.p, trip.last.p), 0);
    assert.ok(ways(trip).includes('naru-field'));
    assert.ok(!ways(trip).includes(630100248));
    assert.ok(!ways(route).includes(537813369));
    for (const id of [532697905, 532697908, 538875770]) assert.ok(!g.byId.has(id));
    // The park's internal walk is synthetic. Its edges all stay
    // outside the pitch and the former waterworks buildings.
    for (const id of ['naru-lawn', 'naru-field']) {
      for (const e of g.byId.get(id).edges) {
        for (let i = 0; i <= 20; i++) {
          const [x, y, z] = R.point(e, i / 20).p;
          near(y, 12.4);
          for (const building of [285364015, 285364016, 278144934])
            assert.ok(!P.inside([x, z], g.way(building)));
        }
      }
    }
    // A 2D intersection beneath the road bridge has no at-grade turn.
    const a = R.mark(g, [989393042, 14, 0.82]);
    const b = R.mark(g, [946008036, 5, 0.9]);
    assert.ok(R.join(g, [a, b]).length > 350);
  } else {
    const mark = (id) => names.find((q) => q.code === id);
    // Visits to the south bank share exact map nodes and remain below
    // the highway. An elevator symbol is not a pedestrian crossing.
    const strip = g.tracks.filter((t) => t.kind === 'bank');
    assert.equal(strip.length, 17);
    near(
      strip.reduce((sum, t) => sum + t.length, 0),
      3204.062,
      0.001,
    );
    const site = g.way(299177417);
    for (const { id, points } of strip) {
      assert.deepEqual(
        points.map(([x, , z]) => [x, z]),
        g.way(id),
      );
      for (const [x, y, z] of points) {
        near(y, 4.9);
        assert.ok(P.inside([x, z], site));
      }
    }
    const shared = g.byId.get(270320112).nodes[0];
    assert.equal(shared, g.byId.get(64973839).nodes[4]);
    const below = g.byId.get(338588820).nodes[0];
    const above = g.byId.get(657857607).nodes.at(-1);
    assert.ok(P.gap(below.p, above.p) < 6.2);
    assert.ok(R.join(g, [R.mark(g, [338588820, 0]), R.mark(g, [657857607, 21, 1])]).length > 1700);
    const walk = R.join(g, g.shoreTrip.tour);
    near(walk.length, 2120.568, 0.001);
    near(P.gap(walk.first.p, walk.last.p), 0);
    assert.ok(walk.spans.every((s) => s.edge.kind === 'bank' || s.edge.way === 270320112));
    assert.ok(!route.spans.some((s) => s.edge.kind === 'bank'));
    for (const [id, length] of Object.entries({
      store: 48.986,
      pier: 471.348,
      willow: 233.145,
      bank: 457.04,
      meadow: 318.098,
      cafe: 616.553,
      tea: 638.244,
      window: 629.459,
      coffee: 1195.74,
      bus: 1200.179,
      south: 564.751,
    })) {
      near(R.join(g, [mark('park'), mark(id)]).length, length, 0.001);
    }
    // The public through path remains available beside the lower walk.
    const lowerDeck = g.byId.get('reed-deck'),
      bankWalk = g.byId.get(270320109);
    assert.equal(lowerDeck.nodes[0], bankWalk.nodes[18]);
    assert.equal(lowerDeck.nodes.at(-1), bankWalk.nodes[19]);
    near(bankWalk.length, 524.707, 0.001);
    near(R.join(g, ['water', 'birch']).length, 19.56, 0.001);
    const side = R.join(g, ['water', 'filter', 'reed', 'birch']);
    near(side.length, 73.508, 0.001);
    assert.ok(side.spans.every((s) => s.edge.way === lowerDeck.id));
    assert.ok(!route.spans.some((s) => s.edge.way === lowerDeck.id));
    near(lowerDeck.points[0][1] - lowerDeck.points[4][1], 0.33);
    for (const e of lowerDeck.edges) assert.ok(Math.abs(e.a.p[1] - e.b.p[1]) / e.length < 0.057);
    const trip = R.request('선유도공원에서 수련을 거쳐 정화원 데크와 갈대 수로를 지나 자작나무길까지 산책');
    assert.deepEqual(trip.plan, { start: null, stops: ['lily', 'filter', 'reed', 'birch'], round: false });
    near(R.join(g, ['park', ...trip.plan.stops]).length, 979.873, 0.001);
    for (const prompt of [
      '수질정화원에서 갈대 수로',
      '수질정화원에서 갈대 수로로 걸어가',
      'from purification garden to reed channel',
    ]) {
      assert.deepEqual(R.itinerary(g, prompt), { start: 'water', stops: ['reed'], round: false });
    }
    assert.deepEqual(R.itinerary(g, '수질정화원 → 정화원 데크 → 갈대 수로').stops, [
      'water',
      'filter',
      'reed',
    ]);
    assert.deepEqual(
      R.search(g, '수련 연못').map((n) => n.code),
      ['pond', 'lily'],
    );
    assert.ok(!R.itinerary(g, '수질정화원에서 관리용 널판까지'));
    // The tea house observation point is below the bridge. Heading
    // to the west café takes the long way via the island.
    near(mark('tea').p[1], 4.9);
    near(mark('coffee').p[1], 10.1);
    near(R.join(g, [mark('tea'), mark('coffee')]).length, 1833.984, 0.001);
    near(R.join(g, [mark('gate'), mark('bus')]).length, 341.788, 0.001);
    const tunnel = R.join(g, [mark('time'), mark('bamboo')]);
    const basin = R.join(g, [mark('time'), mark('brick')]);
    near(tunnel.length, 48.093, 0.001);
    near(basin.length, 80.103, 0.001);
    near(R.join(g, [mark('park'), mark('brick')]).length, 581.606, 0.001);
    near(basin.first.p[1] - basin.last.p[1], 3.56);
    near(R.join(g, [mark('brick'), mark('time')]).length, basin.length);
    assert.deepEqual([...new Set(basin.spans.map((s) => s.edge.way))], ['garden-steps', 'garden-walk']);
    assert.ok(!route.spans.some((s) => String(s.edge.way).startsWith('garden-')));
    const approach = g.byId.get('garden-steps').points;
    near(approach[2][1], approach[3][1]);
    const rim = g.byId.get(304310854);
    assert.equal(g.way(304310854).length + 1, rim.points.length);
    near(P.gap(rim.points[2], rim.points[4]), rim.edges[2].length + rim.edges[3].length);
    assert.equal(rim.nodes[3].edges.length, 3);
    const aisle = R.join(g, [mark('shade'), mark('ivy')]);
    near(aisle.length, 125.417, 0.001);
    near(R.join(g, [mark('park'), mark('ivy')]).length, 883.922, 0.001);
    near(aisle.last.p[1], 6.325);
    assert.deepEqual(
      [...new Set(aisle.spans.map((s) => s.edge.way))],
      [38611959, 'ivy-entry', 'ivy-stair', 'ivy-aisle'],
    );
    const { points } = g.byId.get('ivy-stair');
    near(points[2][1], points[3][1]);
    near(points[0][1], g.ground);
    near(points.at(-1)[1], aisle.last.p[1]);
    assert.ok(!route.spans.some((s) => String(s.edge.way).startsWith('ivy-')));
    const [a, b] = [bridge.points[0], bridge.points.at(-1)];
    assert.ok(bridge.length > P.gap(a, b));
  }
}
for (const text of ['노들섬 산책', '노들섬 한 바퀴', 'walk around Nodeul Island', '노들섬에서 15분 걷기'])
  assert.equal(R.request(text).park, 'nodeul');
for (const text of ['선유도공원 한 바퀴', '선유도 공원 산책', 'Seonyudo Park', 'explore Seonyu-do'])
  assert.equal(R.request(text).park, 'seonyudo');
assert.equal(R.request('선유도공원에서 20분 걷기').minutes, 20);
assert.equal(R.request('walk in Nodeul Island for 8 min').minutes, 8);
for (const text of [
  '노들섬에서 걷고 물 200ml',
  '노들섬 200분 걷기',
  '선유도에서 0분',
  '1 minute walk',
  '선유도공원에서 조깅',
])
  assert.equal(R.request(text), null);
// No network or generated instructions. Route edits need complete,
// unambiguous labels for this park, independent of the UI locale.
{
  const g = P.create('nodeul'),
    b = P.create('seonyudo');
  const plan = { start: null, stops: ['terrace', 'bridge'], round: false };
  assert.deepEqual(R.request('노들섬에서 노들스탠드를 거쳐 한강대교까지 걸어가'), {
    park: 'nodeul',
    minutes: null,
    plan,
  });
  assert.deepEqual(R.itinerary(g, '노들스탠드 → 한강대교'), plan);
  assert.deepEqual(R.itinerary(g, 'Stand -> 한강대교'), plan);
  assert.deepEqual(R.itinerary(g, 'from Nodeul Yard via the stand to Hangang Bridge'), {
    ...plan,
    start: 'yard',
  });
  assert.deepEqual(
    R.request('walk in Nodeul Island from Nodeul Yard to Hangang Bridge via Nodeul Stand').plan,
    { ...plan, start: 'yard' },
  );
  assert.deepEqual(R.request('노들섬에서 03340 정류장을 지나 스카이 스위트까지', g).plan.stops, [
    'bus',
    'suite',
  ]);
  assert.deepEqual(R.request('선유도공원에서 매점 앞을 지나 양화선착장까지 산책').plan.stops, [
    'store',
    'pier',
  ]);
  assert.deepEqual(R.request('walk in Seonyudo Park via the kiosk to Yanghwa pier and back').plan, {
    start: null,
    stops: ['store', 'pier'],
    round: true,
  });
  assert.deepEqual(R.request('선유도공원 티하우스에서 서편 카페까지 왕복', b).plan, {
    start: 'tea',
    stops: ['coffee'],
    round: true,
  });
  assert.deepEqual(R.itinerary(b, '선유교에서 시간의 정원까지 걸어가자'), {
    start: 'white',
    stops: ['time'],
    round: false,
  });
  assert.equal(R.request('선유도공원 매점 → 양화선착장', g), null);
  for (const input of [
    '노들스탠드',
    '노들섬 정류장까지',
    '03340 → 정류장',
    'Stand ->',
    '<script> to yard',
    'stand → kiosk',
    '→ stand',
    'x'.repeat(300) + ' → yard',
    Array(11).fill('yard').join(' → '),
  ]) {
    assert.equal(R.itinerary(g, input), null, input);
  }
  for (const input of [
    '노들섬에서 축구장 들러 물 200ml',
    '선유도 공원 카페로 걸어가',
    '노들섬 7분 걷기 한강대교까지',
    '노들섬에서 축구장을 거쳐 위도 37.5까지',
  ])
    assert.equal(R.request(input), null, input);
}
// Check a walk that starts after indoor steps and a partial outdoor
// segment, including the modelled dose at the shared minute boundary.
const day = H.walk(H.walk(H.initial(), 31), 28, [12, 28]),
  before = JSON.stringify(day);
const distance = R.circuit(P.create('nodeul')).length;
const next = R.advance(day, distance);
let step = day;
for (let m = 0; m < distance; m += 13.25) {
  const n = Math.min(13.25, distance - m);
  step = H.walk(step, n, [0, n]);
}
assert.deepEqual(next.log[0].outdoorWalk, [43, 75]);
assert.equal(next.at, R.minute(day, distance));
near(step.pending, next.pending);
near(next.metres, distance + 59);
for (const metric of ['hr', 'oxygen', 'glucose', 'bladder', 'energy', 'steps', 'inspiredPM', 'roomCO2'])
  near(H.value(next, metric), H.value(step, metric));
assert.equal(JSON.stringify(day), before);
assert.throws(() => R.advance(day, -2), /distance/);
assert.throws(() => R.advance(day, 1441 * 75), /time/);
