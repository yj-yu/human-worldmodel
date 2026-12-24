'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'math food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_mesh home_room home_cup home_serving home_noodles home_kitchen home_pantry home_tray',
  'home_footsteps walkway_motion home_gait home_pedal chair_motion home_chair bed_motion home_bed home_quilt home_sneaker home_jaw home_avatar',
  'home_reach home_wash home_dishes home_hob_render home_typing home_breath home_clip home_journey home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive home_overnight meal_model pathway specimen home_trace home_intake home_actor home_room_flow home_air_replay home_air_volume home_air_map home_air_portrait',
  'home_exposure garment_data home_garment home_forehead home_moisture home_wipe home_dew home_clock',
])
  for (const name of part.split(' ')) require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  H = S.HomeDay,
  J = S.HomeJourney;
const room = { sky: 'clear', lights: 'auto' };
const player = S.HomePlayer.initial();
const analyze = S.ScenarioPrompt.parse;
const read = (s, day = H.initial()) => S.HomeCommand.read(s, { ...room, day }, analyze);
const { HomeMap: M, HomePlayer: P, HomeArchive: A, HomeActor: Actor } = S;
const B = M.balcony;
const close = (x, y, t = 1e-6) => assert.ok(Math.abs(x - y) < t, x + ' ≠ ' + y);
function motion() {
  for (const level of [0, 64, 65, 68, 75, 100])
    for (const dt of [0.3, 0.047, 1 / 60]) {
      const p = { ...P.initial(), p: M.stations.window[0], yaw: 0, heading: 0 };
      for (const forward of [1, -1]) {
        for (let i = 0; i < Math.ceil(2.1 / dt); i++) {
          const prev = p.p;
          const { m } = P.step(p, dt, { forward }, false, false, level);
          assert.ok(M.dist(prev, p.p) <= H.speed * dt + 1e-7);
          close(m, M.dist(prev, p.p));
          assert.ok(M.free(p.p, M.radius, level));
        }
        if (forward === 1) assert.equal(M.outside(p.p), level >= B.min);
        else assert.equal(M.passage(p.p), false);
      }
    }
  for (const level of [-5, 0, 20, 64, 101, NaN]) {
    assert.equal(M.free(B.stand, M.radius, level), false);
    assert.equal(M.route(M.spawn, B.stand, level), null);
    assert.equal(P.go(P.initial(), 'balcony', null, null, level), false);
  }
  for (const invalid of [
    [NaN, -5],
    [B.gateX, NaN],
    [0, -8],
    [-5, -4.4],
    [5.2, -4.8],
    [0, -3.8],
    [-3.02, -3.72],
  ]) {
    assert.equal(M.free(invalid, M.radius, 100), false);
  }
  for (const opening of [65, 75, 100]) {
    assert.equal(P.floorPick(B.stand, 0), null);
    assert.deepEqual(P.floorPick(B.stand, opening), { point: B.stand, id: null });
    for (const x of B.planters) {
      const hit = M.move([x, B.lane], 0, -10, opening);
      assert.ok(hit[1] > -4.55);
      assert.equal(P.floorPick([x, -5], opening), null);
    }
    assert.ok(M.move(B.stand, 0, -12, opening)[1] >= B.rail + M.radius);
    for (let i = 0; i <= 200; i++) {
      const x = M.extent[0] + i * 0.049;
      const q = [x, B.lane];
      if (!M.free(q, M.radius, opening)) continue;
      const [u, z] = M.move(q, 0, 1.4, opening);
      if (!M.passage([u, z]))
        assert.ok(x > M.sash.origin + 0.3 && x < M.sash.origin + (M.sash.travel * opening) / 100 - 0.3);
      else assert.ok(z <= B.wall - M.radius);
      for (const side of [-1, 1]) {
        const [v] = M.move(q, side * 1.5, 0, opening);
        assert.ok(v >= M.extent[0] + M.radius && v <= M.extent[2] - M.radius);
      }
      const path = M.route(q, B.stand, opening);
      let start = q;
      for (const goal of path) {
        const end = M.move(start, goal[0] - start[0], goal[1] - start[1], opening);
        close(M.dist(end, goal), 0);
        start = goal;
      }
      assert.deepEqual(start, B.stand);
    }
  }
}
// The centre disc alone cannot detect a sleeve colliding with a door
// handle. Use the rendered surfaces of a walking body on the narrowest
// route, then check the actual shoe tread height above both sill levels.
function checkMesh(scene, opening) {
  const body = Actor.build({ ...scene, opening, plan: true, coarse: true });
  let clearance = 1,
    toe = 1;
  for (const mesh of body)
    for (let i = 0; i < mesh.points.length; i += 6) {
      const [x, y, z] = [mesh.points[i], mesh.points[i + 1], mesh.points[i + 2]];
      if (z < -3.735 && z > -3.848 && y > 0.11) clearance = Math.min(clearance, x - (M.sash.origin + 0.027));
      if (z < -3.56 && z > -3.726 && y > 0.135)
        clearance = Math.min(clearance, M.sash.origin + (M.sash.travel * opening) / 100 - 0.025 - x);
      if (x >= -1.48 && x <= -0.44 && z < -3.661 && z > -3.906)
        toe = Math.min(toe, y - (z < -3.7075 && z > -3.8435 ? 0.156 : 0.097));
    }
  assert.ok(clearance > 0.012, clearance);
  assert.ok(toe > -0.0015, toe);
}
function roundTrip(opening) {
  const start = H.walk(H.vent(H.initial(), opening), 70);
  const p = P.initial();
  const jobs = ['window', 'balcony', 'sofa'].map((id) => ({ id, visit: true }));
  const tr = J.build(
    start,
    p,
    jobs.map((job) => ({ job })),
  );
  let d = start,
    metres = 0,
    frames = 0;
  for (const [i, job] of jobs.entries()) {
    assert.ok(P.go(p, job.id, null, null, opening));
    let at = null;
    for (let j = 0; j < 600 && !at; j++) {
      const { m, arrived, outdoor } = P.step(p, 0.023, {}, false, false, opening);
      d = H.walk(d, m, outdoor);
      metres += m;
      assert.ok(M.free(p.p, M.radius, opening));
      if (opening === 65 && p.p[1] <= -3.12 && p.p[1] >= -4.49 && p.walking) {
        checkMesh(p, opening);
        frames++;
      }
      at = arrived;
    }
    assert.equal(at, job.id);
    assert.equal(d.at, tr.stops[i].step.at);
    close(M.dist(tr.stops[i].p, p.p), 0);
    if (i === 1) {
      close(metres, 6.8288685);
      assert.equal(d.at, 1);
      assert.equal(d.log.at(-1).id, 'walk');
      const raw = A.dump({ ...room, day: d, player: p });
      const restored = A.load(raw);
      assert.equal(A.dump(restored), raw);
      assert.deepEqual(restored.player.p, B.stand);
      assert.equal(restored.day.opening, opening);
      const invalid = JSON.parse(raw);
      invalid.opening = 64;
      assert.throws(() => A.load(JSON.stringify(invalid)), /homeFile/);
      invalid.opening = opening;
      invalid.player.p = [B.planters[0], -5];
      assert.throws(() => A.load(JSON.stringify(invalid)), /homeFile/);
    }
  }
  if (opening === 65) assert.ok(frames > 100);
  close(d.metres - start.metres, metres);
  close(tr.metres, metres);
  close(tr.day.pending, d.pending);
  pairs(tr.day.pendingOutdoor, d.pendingOutdoor);
  for (let i = 0; i <= 220; i++) {
    const { scene } = J.sceneAt(tr, (tr.seconds * i) / 220);
    assert.ok(M.free(scene.p, M.radius, scene.opening));
  }
}
async function requests() {
  for (const [query, ids, opening, minutes] of [
    ['발코니로 나가', ['window', 'balcony'], 100, 0],
    ['창문을 65% 열고 베란다로 나가', ['window', 'balcony'], 65, 0],
    ['open the window 75% then step onto the balcony', ['window', 'balcony'], 75, 0],
    ['초코파이 한 개 먹고 발코니로 나가', ['table', 'window', 'balcony'], 100, 5],
    ['drink 250 ml water then go out onto the balcony', ['sink', 'window', 'balcony'], 100, 1],
  ]) {
    const start = H.initial();
    const result = await read(query, start);
    assert.deepEqual(
      result.jobs.map((j) => j.id),
      ids,
    );
    const tr = J.build(
      start,
      player,
      result.jobs.map((job) => ({ job })),
    );
    assert.equal(tr.day.at, minutes);
    assert.equal(tr.day.opening, opening);
    assert.deepEqual(tr.stops.at(-1).p, B.stand);
    assert.equal(start.opening, 0);
    const { scene } = J.sceneAt(tr, tr.seconds);
    assert.deepEqual(scene.p, B.stand);
    assert.ok(M.showDeck(scene));
  }
  for (const query of ['거실 창문 30% 열고 베란다로 가', 'close the window then go to the balcony'])
    await assert.rejects(read(query), /balconyNarrow/);
  const apart = H.vent(H.initial(), 68);
  const open = await read('발코니로 가자', apart);
  assert.deepEqual(open.jobs, [{ id: 'balcony', visit: true }]);
  assert.throws(() => J.build(H.initial(), player, [{ job: open.jobs[0] }]), /balconyNarrow/);
  const back = await read('창문 닫기', apart);
  const closeUp = J.build(
    apart,
    { ...player, p: B.stand },
    back.jobs.map((job) => ({ job })),
  );
  assert.equal(closeUp.day.opening, 0);
  assert.deepEqual(closeUp.stops.at(-1).p, M.stations.window[0]);
}
const { HomeExposure: E, HomeParticles: Dust, HomeAir: Gas, HomeMoisture: W } = S;
function exposure() {
  const start = H.vent(H.initial({ start: 480 }), 100);
  const spring = E.compare(start, B.stand, 20, '2018-05-19');
  const winter = E.compare(start, B.stand, 20, '2021-12-07');
  // One initial indoor condition in both cases. Lower ambient can put the
  // balcony below the indoor integral for part of the day.
  assert.ok(spring.last.deck < spring.last.room);
  assert.ok(winter.last.deck > winter.last.room);
  assert.equal(winter.samples[0].stations, 25);
  close(winter.last.litres, 140);
  close(winter.last.deck, (140 * 32.64) / 1000);
  close(winter.last.empty, 420 + 40 * Math.exp(-1));
  assert.ok(winter.last.occupied > winter.last.empty);
  assert.equal(start.log.length, 0);
  assert.equal(start.at, 0);
  assert.notEqual(start.ambient, winter.start.ambient);
  const air0 = H.vent(start, 65, 3, 180, 0);
  for (const cadr of [0, 342, 600]) {
    const d = H.vent(air0, 65, 3, 180, cadr);
    const result = E.compare(d, B.stand, 58);
    const { deck, room, last } = result;
    const outside = Dust.read(deck),
      indoor = Dust.read(room);
    close(last.deck, last.litres * 0.18);
    close(last.occupied, Gas.read(room).ppm);
    close(outside.indoor, indoor.indoor);
    close(outside.filtered, indoor.filtered);
    assert.ok(d.opening === 65 && deck.log[0].id === 'balcony');
    assert.equal(Gas.read(deck, 1).litres, 0);
    close(Dust.read(deck, 1).rate, deck.run.data.ventilation[1] * 0.18);
    close(Dust.read(deck, 1).perBreath, deck.run.data.tidal[1] * 0.18);
    const back = H.wait(deck, 10, M.stations.window[0]);
    assert.equal(back.log[1].id, 'wait');
    assert.ok(Gas.read(back, 58).litres > 0);
    const raw = A.dump({ day: back, player, lights: 'auto' });
    const round = A.load(raw);
    assert.equal(A.dump(round), raw);
    close(Dust.read(round.day).inspired, Dust.read(back).inspired);
    close(Gas.read(round.day).ppm, Gas.read(back).ppm);
    const fake = JSON.parse(raw);
    fake.visits[0][7] = 64;
    assert.throws(() => A.load(JSON.stringify(fake)), /homeFile/);
    const cut = H.until(d, deck.log[0], 10);
    close(Dust.read(cut).inspired, result.samples[10].deck);
    assert.equal(cut.log[0].id, 'balcony');
    const saved = H.through(back, 0);
    close(Gas.read(saved).ppm, last.empty);
    assert.equal(saved.log[0].id, 'balcony');
  }
  const midnight = E.compare(H.vent(H.initial({ start: 1434 }), 90), B.stand, 18, '2021-12-07');
  assert.equal(midnight.samples[6].date, '2021-12-08');
  const air = S.HomeOutdoor['2021-12-07'].levels;
  close(midnight.last.deck, (7 * (6 * air[23] + 12 * air[24])) / 1000);
  const lines = E.csv(midnight)
    .trim()
    .split('\r\n')
    .map((line) => line.split(','));
  assert.equal(lines.length, 20);
  for (const line of lines) assert.equal(line.length, lines[0].length);
  close(Number(lines.at(-1)[12]), midnight.last.deck);
  assert.ok(lines.at(-1)[1] === '1' && lines.at(-1)[3] === '2021-12-08');
  // Free-running time coalesces consecutive minutes at one location.
  const one = S.HomeClock.extend(start, null, B.stand);
  const two = S.HomeClock.extend(one.end, one, B.stand);
  assert.equal(two.end.log.length, 1);
  assert.equal(two.end.log[0].id, 'balcony');
  close(Dust.read(two.end).inspired, E.compare(start, B.stand, 2).last.deck);
  for (const p of [
    [-2, -3.9],
    [1, -5],
    [0, -6],
  ])
    assert.throws(() => E.compare(start, p, 5), /distance/);
  assert.throws(() => E.compare(H.vent(start, 0), B.stand, 10), /distance/);
  assert.throws(
    () => H.use(start, B.stand, 'balcony', { kind: 'water', amount: 100, duration: 1 }),
    /location/,
  );
}
async function routeAir() {
  for (const [query, minutes, aperture, locations] of [
    ['발코니에서 10분 머물고 안으로 들어와서 창문 닫기', 10, 0, ['balcony']],
    ['거실 창문 65% 열고 발코니에서 10분간 쉬고 소파에서 5분 쉬기', 15, 65, ['balcony', 'sofa']],
    ['물 250ml 마시고 발코니로 나가서 20분 쉬고 소변', 22, 100, ['sink', 'balcony', 'toilet']],
    ['rest for 20 min on the balcony then come back inside and close the window', 20, 0, ['balcony']],
    [
      'Seoul PM2.5 2021-12-07, drink 250 ml water then rest on the balcony for 20 min then void',
      22,
      100,
      ['sink', 'balcony', 'toilet'],
    ],
  ]) {
    const result = await read(query);
    const tr = J.build(
      result.setup?.day ?? H.initial(),
      player,
      result.jobs.map((job) => ({ job })),
    );
    assert.equal(tr.day.at, minutes);
    assert.equal(tr.day.opening, aperture);
    assert.deepEqual(
      tr.day.log.map((r) => r.id),
      locations,
    );
  }
  await assert.rejects(read('open the window to 30% then rest for 15 min on the balcony'), /balconyNarrow/);
  const start = H.initial({ start: 522 });
  const result = await read(
    '서울 초미세먼지 2021-12-07, 실내 자전거 100W 10분 타고 발코니에서 20분 쉬고 창문 닫고 소파에서 10분 쉬기',
    start,
  );
  const tr = J.build(
    result.setup.day,
    player,
    result.jobs.map((job) => ({ job })),
  );
  const r = S.HomeAirReplay.create(tr);
  assert.equal(r.advance(tr.day.at), 40);
  const before = W.read(tr.day, 10),
    out = W.read(tr.day, 30),
    after = W.read(tr.day, 40);
  close(before.emitted, out.emitted);
  assert.ok(before.cloth > out.cloth);
  assert.ok(after.emitted > out.emitted);
  assert.ok(after.shirt - out.shirt <= out.cloth + 1e-7);
  let expected = 0;
  const v = tr.day.run.data.ventilation,
    levels = S.HomeOutdoor['2021-12-07'].levels;
  for (let i = 10; i < 30; i++) {
    const step = (v[i] + v[i + 1]) * 0.0005 * levels[Math.floor((tr.day.start + i) / 60)];
    expected += step;
    close(r.actual[i + 1].breath.blendStep, step);
    close(r.other[i + 1].breath.cellStep, step);
    close(r.actual[i + 1].breath.minute, step);
    close(r.rows[i].first, 0);
    close(r.rows[i].last, 0);
    assert.ok(Math.abs(W.read(tr.day, i).error) < 1e-7);
  }
  close(Dust.read(tr.day, 30).inspired - Dust.read(tr.day, 10).inspired, expected);
  close(r.actual.at(-1).breath.box, Dust.read(tr.day).inspired);
}
async function prehistory() {
  const first = H.vent(H.initial(), 100, 3, '2021-12-07');
  // Check the exponential over each partial or full hour against a
  // minute recurrence from the same public record, including day 2.
  for (const ambient of [...Object.keys(S.HomeOutdoor), 0, 200]) {
    for (const [start, at] of [
      [0, 0],
      [480, 0],
      [1420, 200],
    ]) {
      const end = start + at;
      const previous =
        typeof ambient === 'string'
          ? S.HomeOutdoor[new Date(Date.parse(ambient) - 86400000).toISOString().slice(0, 10)]
          : null;
      const span = typeof ambient === 'number' || previous ? 1440 : Math.min(end, 1440);
      for (const opening of [0, 100]) {
        const view = { ...first, start, entry: { at, pm: { ambient, opening } } };
        const past = Dust.prior(view);
        assert.equal(past.minutes, span);
        let expected = Dust.initial;
        const exchange = opening === 0 ? 0.5 : 3;
        const loss = exchange + 0.21,
          penetration = 0.5 * 0.84 + exchange - 0.5;
        for (let t = end - span; t < end; t++) {
          const c =
            typeof ambient === 'number'
              ? ambient
              : t < 0
                ? previous.levels[Math.floor((t + 1440) / 60)]
                : S.HomeOutdoor[ambient].levels[Math.floor(t / 60)];
          const target = (c * penetration) / loss;
          expected = target + (expected - target) * Math.exp(-loss / 60);
        }
        close(past.indoor, expected, 1e-9);
      }
    }
  }
  const entry = Dust.prime(first, { ambient: first.ambient, opening: 0 });
  const outside = H.initial({ pm: { ambient: first.ambient, opening: 100 } });
  assert.equal(Dust.prior(outside).minutes, 480);
  assert.equal(outside.opening, 0);
  close(Dust.read(outside).indoor, 28.539176265);
  assert.equal(entry.opening, 100);
  close(Dust.read(entry).indoor, 17.9293158);
  close(Dust.read(entry).inspired, 0);
  close(Dust.read(entry).filtered, 0);
  close(Dust.read(first).indoor, Dust.initial);
  close(Dust.read(entry).indoor, 17.9293158);
  assert.equal(Dust.prime(entry, entry.entry.pm), entry);
  assert.deepEqual(Dust.prime(entry).entry, first.entry);
  const resumed = H.initial({ start: 1420, at: 200, pm: entry.entry.pm });
  close(Dust.read(resumed).inspired, 0);
  assert.equal(Dust.prior(resumed).minutes, 1440);
  const comparison = E.compare(entry, B.stand);
  close(comparison.last.room, 3.14569957);
  const cols = E.csv(comparison).trim().split('\r\n');
  assert.ok(cols[0].includes('entry_indoor_ug_m3'));
  for (const line of cols.slice(1)) {
    assert.ok(line.endsWith(',closed,480,2021-12-07'));
    assert.equal(line.split(',').length, cols[0].split(',').length);
  }
  const back = H.wait(H.vent(comparison.deck, 0, 5, 12, 330), 10);
  const raw = A.dump({ day: back, player, ...room });
  assert.equal(JSON.parse(raw).format, 'hwm.home/9');
  const replay = A.load(raw);
  assert.equal(A.dump(replay), raw);
  close(Dust.read(replay.day).indoor, Dust.read(back).indoor);
  close(Dust.read(H.through(back, 0)).indoor, comparison.last.indoor);
  const cut = H.until(entry, back.log[0], 5);
  close(Dust.read(cut).indoor, comparison.samples[5].indoor);
  const malformed = [
    {},
    null,
    { level: '10' },
    { level: 0.03 },
    { level: 501 },
    { level: -1 },
    { opening: 99, ambient: 11 },
    { opening: 0, ambient: '1900-01-01' },
  ];
  for (const pm of malformed) {
    assert.throws(() => Dust.prime(first, pm), /homeDust/);
    const f = JSON.parse(raw);
    f.entry.pm = pm;
    assert.throws(() => A.load(JSON.stringify(f)), /homeFile/);
  }
  assert.throws(() => Dust.prime(back, { level: 2 }), /homeDust/);
  const direct = await read('초기 실내 PM2.5 40, 실외 PM2.5 15, 발코니에서 20분 쉬기');
  assert.equal(Dust.read(direct.setup.day).indoor, 40);
  assert.equal(direct.jobs.at(-1).id, 'balcony');
  const user = await read(
    'initial indoor PM2.5 10.5 µg/m³, Seoul PM2.5 2021-12-07, rest 20 min on the balcony',
  );
  assert.equal(Dust.read(user.setup.day).indoor, 10.5);
  assert.equal(user.setup.day.ambient, first.ambient);
  for (const text of [
    '초기 실내 초미세먼지 13.55',
    'initial indoor PM2.5 20 mg/m3',
    'initial indoor PM2.5 501',
    '실내 초미세먼지 4',
  ])
    await assert.rejects(read(text), /homeDust/);
  await assert.rejects(read('초기 실내 초미세먼지 12', back), /homeDustLocked/);
  const time = await S.HomeCommand.read(
    '8시 25분까지',
    { ...room, day: comparison.deck, position: B.stand },
    analyze,
  );
  assert.equal(time.setup.day.log.at(-1).id, 'balcony');
  close(Dust.read(time.setup.day).inspired, E.compare(entry, B.stand, 25).last.deck);
}
function distances() {
  const z = B.threshold,
    p = (a) => [B.stand[0], z + a];
  // Split and merge chords at a door, including endpoints exactly on it.
  const line = M.walkLine(p(1), [p(-1), p(-2), p(0), p(1), p(0), p(-1)]);
  close(line.metres, 8);
  pairs(line.outdoor, [1, 5, 7, 8]);
  assert.deepEqual(M.walkLine(p(1), [p(0), p(1)]), { metres: 2 });
  const jobs = ['window', 'balcony', 'sofa'].map((id) => ({ job: { id, visit: true } }));
  const start = H.walk(H.vent(H.initial(), 100, 3, 60, 207), 68.75);
  const tr = J.build(start, player, jobs);
  assert.ok(!start.pendingOutdoor);
  pairs(tr.day.log[0].outdoorWalk, [74.47886849940457, 75]);
  pairs(tr.day.pendingOutdoor, [0, 1.6788684994045637]);
  for (const dt of [1 / 144, 1 / 60, 0.017, 0.11]) {
    const p = P.initial();
    let d = start;
    for (const { job } of jobs) {
      assert.ok(P.go(p, job.id, null, null, 100));
      let end;
      for (let i = 0; i < 2400 && !end; i++) {
        const { m, outdoor, arrived } = P.step(p, dt, {}, false, false, 100);
        d = H.walk(d, m, outdoor);
        end = arrived;
      }
      assert.equal(end, job.id);
    }
    pairs(d.log[0].outdoorWalk, tr.day.log[0].outdoorWalk);
    pairs(d.pendingOutdoor, tr.day.pendingOutdoor);
    close(Dust.read(d).inspired, Dust.read(tr.day).inspired, 1e-10);
  }
  for (const clip of tr.clips.filter((c) => c.outdoor)) {
    for (const f of [0, 0.1, 0.32, 0.55, 0.82, 0.949, 1]) {
      const frame = J.sampleClip(clip, f);
      const { day } = S.HomeBranch.checkpoint(frame);
      const partial = H.outdoorMetres(day.log[0]?.outdoorWalk) + H.outdoorMetres(day.pendingOutdoor);
      const current = Math.max(0, Math.min(clip.outdoor[1], frame.scene.guide.d) - clip.outdoor[0]);
      close(partial, current + (clip.outdoor[0] === 0 ? 1.1 : 0));
    }
  }
  const save = A.dump({ ...room, day: tr.day, player });
  assert.equal(A.dump(A.load(save)), save);
  assert.equal(JSON.parse(save).format, 'hwm.home/10');
  assert.deepEqual(H.through(tr.day, 0).log, tr.day.log);
  const d = A.load(save).day;
  close(Dust.read(d).inspired, Dust.read(tr.day).inspired);
  close(W.read(d).water, W.read(tr.day).water);
  close(Gas.read(d).ppm, Gas.read(tr.day).ppm);
  const fromDay = H.walk(d, 75 - d.pending);
  pairs(fromDay.log.at(-1).outdoorWalk, d.pendingOutdoor);
  assert.equal(fromDay.pendingOutdoor, undefined);
  pairs(d.pendingOutdoor, tr.day.pendingOutdoor);
  for (const bands of [null, [], [-1, 1], [2, 2], [0, 2, 2, 3], [0, 3, 1, 2], [0, 76], [1, 2, 3], ['a', 1]]) {
    for (const pending of [true, false]) {
      const invalid = JSON.parse(save);
      if (pending) invalid.pendingOutdoor = bands;
      else invalid.visits[0][3] = bands;
      if (!pending && bands === null) continue; // Indoor walk has no bands.
      assert.throws(() => A.load(JSON.stringify(invalid)), /homeFile/);
    }
  }
  assert.throws(() => H.walk(d, 1, [0, NaN]), /distance/);
  return tr;
}
function pairs(a, b) {
  assert.equal(a?.length, b?.length);
  a?.forEach((x, i) => close(x, b[i], 1e-9));
}
function walkingBalance() {
  const day = H.vent(H.initial(), 100, 3, 60, 207);
  const run = (bands) => H.walk(day, 75, bands);
  const plain = run(),
    early = run([0, 30]),
    late = run([45, 75]),
    deck = run([0, 75]);
  const repeated = run([1, 2, 4, 7, 13, 18, 63, 69, 74, 75]);
  const tiny = run([1, 1.000001, 53, 53.00000004]);
  const start = Dust.read(day);
  const { ventilation: v, oxygen: o } = early.run.data;
  const q = (i) => Gas.source(o[i], day.person.mass, day.temperature);
  const r = Dust.rates(day);
  const target = (start.outdoor * r.supply) / r.removal;
  const k = Gas.exchange(day) / 60;
  // Independent midpoint quadrature, 1 mm spacing. Turn the occupant's
  // source off outdoors, but never interrupt ventilation or filtration.
  for (const d of [plain, deck, early, late, repeated]) {
    const row = d.log[0],
      ranges = row.outdoorWalk ?? [];
    let breathed = 0,
      deckAir = 0,
      emitted = 0;
    const n = 75000;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        at = 75 * t;
      let away = false;
      for (let j = 0; j < ranges.length; j += 2) if (at >= ranges[j] && at < ranges[j + 1]) away = true;
      const dust = away ? start.outdoor : target + (start.indoor - target) * Math.exp((-r.removal * t) / 60);
      const dv = (v[0] + (v[1] - v[0]) * t) / n;
      breathed += (dv * dust) / 1000;
      if (away) deckAir += dv;
      else emitted += (((1 - t) * q(0) + t * q(1)) * Math.exp(-k * (1 - t))) / n;
    }
    const w = Dust.walking(d, row);
    close(w.deckAir, deckAir, 1e-9);
    close(w.deckAir + w.roomAir, 0.5 * (v[0] + v[1]), 1e-10);
    close(w.deckMass + w.roomMass, breathed, 1e-9);
    close(Dust.read(d).inspired, breathed, 1e-9);
    close(Dust.read(d).filtered, Dust.read(plain).filtered, 1e-12);
    close(Dust.read(d).indoor, Dust.read(plain).indoor, 1e-12);
    close(
      Gas.read(d).ppm,
      Gas.outside + (Gas.start - Gas.outside) * Math.exp(-k) + (emitted * 1000) / Gas.volume,
      1e-8,
    );
    close(W.read(d).error, 0, 1e-8);
    close(W.read(d).sweat, W.read(plain).sweat, 1e-10);
    close(Gas.read(d, 0).litres, ranges[0] === 0 ? 0 : q(0));
    close(Dust.read(d, 0).rate, ((ranges[0] === 0 ? 60 : start.indoor) * v[0]) / 1000);
    const fields = Dust.walkFields(d, 0, row).map(Number);
    close(fields[2], deckAir);
    close(fields[4] + fields[5], breathed);
  }
  close(Dust.read(tiny).inspired, Dust.read(plain).inspired, 1e-8);
  close(W.read(deck).emitted, 0);
  assert.ok(W.read(plain).emitted > W.read(early).emitted && W.read(early).emitted > W.read(late).emitted);
  assert.ok(Gas.read(early).ppm > Gas.read(late).ppm);
  assert.ok(Dust.read(early).inspired < Dust.read(late).inspired);
  close(Dust.read(early).inspired, 0.303517895);
  close(Dust.read(late).inspired, 0.416484064);
  const none = H.vent(H.initial({ pm: { level: 0 } }), 100, 3, 0);
  close(Dust.read(H.walk(none, 75, [0, 34, 60, 75])).inspired, 0);
}
function walkGrid(tr) {
  const V = S.HomeAirReplay;
  const full = V.create(tr),
    steps = V.create(tr);
  assert.equal(full.advance(), 1);
  assert.equal(steps.advance(1, 0), 0);
  for (let n = 0; n < 500 && steps.current() < 1; n++) steps.advance(1, 0);
  assert.deepEqual(steps.actual, full.actual);
  assert.deepEqual(steps.other, full.other);
  close(full.actual[1].breath.box, Dust.read(tr.day).inspired, 1e-12);
  const row = full.rows[0];
  const f = row.room.outdoorWalk[0] / 75;
  const v = row.litres0 + f * (row.litres1 - row.litres0);
  const tail = (1 - f) * row.outdoor * (row.litres1 + v) * 0.0005;
  for (const list of [full.actual, full.other]) {
    const [first, last] = list,
      b = last.budget;
    close(b.emitted, 500 * f * (2 * row.first + f * (row.last - row.first)), 1e-9);
    close((last.mean.co2 - first.mean.co2) * Gas.volume, b.emitted + b.gasIn - b.gasOut, 1e-7);
    close((last.mean.pm - first.mean.pm) * Gas.volume, b.dustIn - b.dustOut - b.filtered - b.deposited, 1e-7);
    for (const key of ['path', 'cell', 'blend']) assert.ok(last.breath[key] > tail);
    assert.notEqual(last.breath.path, b.passed);
  }
  // Isolate the mobile boundary by forcing the entire minute outdoors.
  // A fixed probe still sees the ventilated interior for the whole minute.
  const band = [0, 75];
  const prior = H.walk(H.vent(H.initial(), 100, 3, 60, 207), tr.start.pending, [0, tr.start.pending]);
  const out = H.walk(prior, 75 - tr.start.pending, [0, 75 - tr.start.pending]);
  pairs(out.log[0].outdoorWalk, band);
  const only = V.create({ ...tr, start: prior, day: out });
  only.advance();
  for (const list of [only.actual, only.other]) {
    const { budget, breath } = list[1];
    close(budget.emitted, 0);
    for (const key of ['path', 'cell', 'blend', 'box']) close(breath[key], Dust.read(out).inspired, 1e-10);
    assert.ok(budget.filtered > 0 && budget.passed > 0);
  }
}

// A duration is a target distance, never a shortcut to an activity row.
// Exercise the same bent routes in the planner, camera and live controller.
async function circuits() {
  const forms = [
    '식탁 → 소파 → 발코니 2분 걷기',
    '식탁에서 소파를 거쳐 발코니까지 2분 걷기',
    'Walk table → sofa → balcony for two minutes',
    'Walk from the table via the sofa to the balcony for 2 min',
  ];
  for (const words of forms) {
    const { jobs } = await read(words);
    assert.deepEqual(
      jobs.map((j) => j.id),
      ['window', 'walk'],
    );
    const input = jobs[1].input;
    assert.equal(input.area, 'custom');
    assert.deepEqual(input.points, [M.stations.table[0], M.stations.sofa[0], B.stand]);
    const track = J.build(
      H.initial(),
      player,
      jobs.map((job) => ({ job })),
    );
    assert(track.deck);
    assert.equal(track.day.at, 2);
    assert.equal(J.sceneAt(track, 0).scene.opening, 0);
    assert.equal(track.day.opening, 100);
    const window = M.stations.window[0];
    const line = M.stroll(window, 'custom', 150, 100, input.points);
    for (let i = 0; i < 3; i++) assert.deepEqual(line.paths[i].at(-1), input.points[i]);
    assert.deepEqual(track.stops.at(-1).p, line.position);
    const frozen = JSON.stringify(input);
    const live = P.initial();
    live.p = window;
    let d = H.walk(H.vent(H.initial(), 100), track.metres - 150);
    for (const path of line.paths) {
      assert(P.go(live, 'walk', path, null, 100));
      for (let i = 0; live.target; i++) {
        assert(i < 2000);
        const frame = P.step(live, [0.008, 0.047, 0.3, 0.06][i % 4], {}, false, false, 100);
        d = H.walk(d, frame.m, frame.outdoor);
      }
    }
    assert.equal(d.at, track.day.at);
    close(d.metres, track.day.metres);
    for (const row of d.log) pairs(row.outdoorWalk, track.day.log[row.at].outdoorWalk);
    pairs(d.pendingOutdoor, track.day.pendingOutdoor);
    assert.equal(JSON.stringify(input), frozen);
  }
  const input = {
    duration: 3,
    points: [
      [-3.62, 1.67],
      [-1.5, -0.53],
      [2.36, -4.35],
    ],
  };
  for (const t of [(k, e) => k, (k, e) => e]) {
    const phrase = S.HomeIntent.courseText(input, t);
    const { jobs } = await read(phrase);
    assert.deepEqual(jobs.at(-1).input.points, input.points);
    assert.equal(jobs.at(-1).input.duration, 3);
  }
  for (const s of ['싱크대부터 침대까지 2분 걷기', 'Walk from the sink to the bed for 2 min']) {
    const { jobs } = await read(s);
    assert.deepEqual(
      jobs.map((j) => j.id),
      ['walk'],
    );
    assert.deepEqual(jobs[0].input.points, [M.stations.sink[0], M.stations.bed[0]]);
    assert.equal(J.build(H.initial(), player, [{ job: jobs[0] }]).deck, false);
  }
  const request = await read(
    '초코파이 한 개 먹고 식탁에서 소파를 거쳐 발코니까지 2분 걷고 물 250mL 마시고 한 시간 뒤 소변',
  );
  const t = J.build(
    H.initial(),
    player,
    request.jobs.map((job) => ({ job })),
  );
  assert.deepEqual(
    t.stops.map((s) => s.step.job.id),
    ['table', 'window', 'walk', 'sink', 'sofa', 'toilet'],
  );
  assert(t.day.run.samples[0].mgDl > 0);
  await assert.rejects(read('창문 15% 열고 싱크대 → 소파 → 발코니 2분 걷기'), /balconyNarrow/);
  await assert.rejects(read('도서관 → 식탁 2분 걷기'), /courseName/);
  await assert.rejects(read('Kitchen(3.38/-1) → Sofa 2분 걷기'), /courseFloor/);
  const flat = (points) => M.stroll(M.spawn, 'custom', 75, 0, points);
  assert.throws(() => flat([]), /courseCount/);
  assert.throws(() => flat([M.spawn, [0, NaN]]), /courseFloor/);
  assert.throws(() => flat([M.spawn, [1e6, 0]]), /courseFloor/);
  assert.throws(() => flat([M.spawn, M.spawn]), /courseNear/);
  assert.throws(() => flat(Array(9).fill(M.spawn)), /courseCount/);
  assert.throws(() => flat([M.spawn, B.stand]), /balconyNarrow/);
  const first = flat([M.spawn, M.stations.table[0]]);
  assert.deepEqual(first.paths[0].at(-1), M.stations.table[0]);
}

async function stroll() {
  const samples = [
    ['집 안에서 2분 걷기', 'home'],
    ['walk for 2 min on the balcony', 'deck'],
    ['거실과 발코니를 오가며 2분 걷기', 'both'],
    ['walk back and forth between the living room and the balcony for 2 minutes', 'both'],
  ];
  for (const [s, area] of samples) {
    const { jobs } = await read(s);
    assert.deepEqual(
      jobs.map((j) => j.id),
      area === 'home' ? ['walk'] : ['window', 'walk'],
    );
    assert.deepEqual(jobs.at(-1).input, { kind: 'walk', amount: 4.5, area, duration: 2 });
  }
  const combo = await read('초코파이 한 개 먹고 실내외 3분 걷고 물 250mL 마시고 한시간 뒤 소변');
  const tr = J.build(
    H.initial(),
    player,
    combo.jobs.map((job) => ({ job })),
  );
  assert.deepEqual(
    tr.stops.map((s) => s.step.job.input.kind),
    ['meal', 'window', 'walk', 'water', 'rest', 'void'],
  );
  const sample = tr.day.run.samples[0];
  assert.ok(sample.ml > 0 && sample.mg > 0 && sample.mgDl > 0);
  assert.ok(tr.metres > 225 && tr.day.opening === 100);
  await assert.rejects(read('창문 30% 열고 발코니에서 1분 걷기'), /balconyNarrow/);
  assert.throws(() => M.stroll(M.spawn, 'both', 75, 64), /balconyNarrow/);
  assert.throws(() => M.stroll(M.spawn, 'street', 75, 100), /distance/);
  assert.throws(() => H.stroll(H.initial(), { kind: 'walk', area: 'home', duration: 1.7 }), /duration/);
  for (const [i, area] of ['home', 'deck', 'both'].entries()) {
    for (const opening of [65, 100]) {
      const p = P.initial();
      p.p = (opening === 65 ? M.spawn : [B.stand, M.stations.bed[0], M.stations.window[0]][i]).slice();
      const origin = p.p;
      const start = H.walk(H.vent(H.initial(), opening, 3, 60, 207), opening === 65 ? 0 : 74.98);
      const input = { kind: 'walk', amount: 4.5, area, duration: 2 };
      const t = J.build(start, p, [{ job: { id: 'walk', input } }]);
      assert.equal(t.stops[0].ticks.length, 3);
      const r = M.stroll(origin, area, 150, opening);
      assert.deepEqual(t.stops.at(-1).p, r.position);
      const trace = M.walkTrace(origin, r.paths);
      close(trace(-1).pos, 0);
      close(trace(180).pos, 150);
      let d = start,
        outdoor = 0;
      for (const path of r.paths) {
        assert.ok(P.go(p, 'walk', path, null, opening));
        let arrived = null;
        for (let j = 0; j < 2000 && !arrived; j++) {
          const dt = opening === 65 ? 0.3 : [0.1, 0.047, 1 / 60][j % 3];
          const frame = P.step(p, dt, {}, false, false, opening);
          assert.ok(M.free(p.p, M.radius, opening));
          d = H.walk(d, frame.m, frame.outdoor);
          for (let k = 0; k < (frame.outdoor?.length ?? 0); k += 2)
            outdoor += frame.outdoor[k + 1] - frame.outdoor[k];
          const cursor = trace(d.metres - start.metres);
          close(M.dist(cursor.p, p.p), 0);
          close(cursor.outdoor, outdoor);
          close(cursor.indoor + cursor.outdoor, cursor.pos);
          let offset = -Math.min(8, cursor.pos);
          let last;
          for (const span of cursor.strokes) {
            close(span.from, offset);
            close(M.dist(span.p, span.q), span.to - span.from);
            assert.equal(span.future, span.from >= 0);
            assert.equal(span.deck, M.outside(span.p.map((v, k) => (v + span.q[k]) / 2)));
            if (last) close(M.dist(last, span.p), 0);
            last = span.q;
            offset = span.to;
          }
          close(offset, Math.min(4.5, 150 - cursor.pos));
          arrived = frame.arrived;
        }
        assert.equal(arrived, 'walk');
      }
      assert.equal(p.target, null);
      close(M.dist(p.p, r.position), 0);
      close(d.metres - start.metres, 150);
      close(d.pending, start.pending);
      assert.equal(d.at, 2);
      assert.equal(d.events.length, 1);
      assert.equal(d.events[0].duration, 2);
      pairs(d.pendingOutdoor, t.day.pendingOutdoor);
      for (const row of d.log) pairs(row.outdoorWalk, t.day.log[row.at].outdoorWalk);
      close(Dust.read(d).inspired, Dust.read(t.day).inspired, 1e-10);
      close(Gas.read(d).ppm, Gas.read(t.day).ppm, 1e-9);
      const saved = A.dump({ ...room, day: d, player: p });
      assert.equal(A.dump(A.load(saved)), saved);
      for (const minute of [0, 0.5, 1, 1.5, 2]) {
        const f = J.sceneAt(t, J.seek(t, minute));
        assert.equal(f.at, Math.floor(minute));
        const point = S.HomeBranch.checkpoint(f);
        assert.equal(point.day.at, f.at);
        if (minute === 1) close(point.day.metres, H.strideMinute);
      }
    }
  }
  // A branch into an indoor walk must retain the completed minute and
  // the actual outdoor stretches since it, even after a save/restore.
  const s = H.walk(H.vent(H.initial(), 65, 3, 60, 207), 32);
  const t = J.build(s, player, [
    { job: { id: 'walk', input: { area: 'both', kind: 'walk', duration: 3, amount: 4.5 } } },
  ]);
  const f = J.sceneAt(t, J.seek(t, 1.67));
  const point = S.HomeBranch.checkpoint(f);
  assert.ok(point.day.pendingOutdoor.length >= 2);
  assert.equal(M.outside(point.player.p), false);
  const restored = A.load(A.dump({ ...room, day: point.day, player: { ...player, ...point.player } }));
  const b = (await S.HomeBranch.project(t, restored, '집 안에서 2분 걷기', { weather: room, analyze }))
    .pair[1].track;
  close(b.metres, 150);
  assert.equal(b.day.at, 3);
  pairs(b.day.log[0].outdoorWalk, t.day.log[0].outdoorWalk);
  pairs(b.day.log[1].outdoorWalk, point.day.pendingOutdoor);
  assert.equal(b.day.log[2].outdoorWalk, undefined);
  const clocked = await S.HomeBranch.project(t, restored, '08:03 집 안에서 2분 걷기', {
    weather: room,
    analyze,
  });
  const later = clocked.pair[1].track;
  assert.equal(later.stops[1].step.at, 3);
  close(later.metres, 150);
  assert.equal(later.day.at, 5);
  const air = S.HomeAirReplay.create(t);
  air.advance();
  close(air.actual.at(-1).breath.box, Dust.read(t.day).inspired, 1e-8);
}

walkGrid(distances());
walkingBalance();
motion();
exposure();
for (const opening of [65, 75, 100]) roundTrip(opening);
requests()
  .then(routeAir)
  .then(stroll)
  .then(circuits)
  .then(prehistory)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
