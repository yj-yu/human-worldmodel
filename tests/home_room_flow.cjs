'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'math food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_mesh home_room home_cup home_serving home_noodles home_kitchen home_pantry home_tray',
  'home_footsteps walkway_motion home_gait home_pedal chair_motion home_chair bed_motion home_bed home_quilt home_sneaker home_jaw home_avatar',
  'home_reach home_wash home_dishes home_hob_render home_typing home_breath home_clip home_journey home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive home_overnight meal_model pathway specimen home_trace home_intake home_actor home_room_flow home_air_replay home_air_volume home_air_map home_air_portrait',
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

const V = S.HomeAirReplay,
  R = S.HomeRoomFlow,
  T = R.mesh();
const A = S.HomeAir,
  P = S.HomeParticles,
  M = S.HomeMap;
const near = (a, b, t = 1e-8) => assert(Math.abs(a - b) < t, a + ' != ' + b);
const sum = (v) => v.reduce((s, a) => s + a, 0);
assert.equal(T.n, 1920);
near(sum(T.volume), A.volume);
const openingEdges = [0, 0];
for (let e = 0; e < T.from.length; e++) {
  const i = T.from[e],
    j = T.to[e];
  assert(T.g[e] > 0 && T.areas[e] > 0);
  if (T.x[i] < 1.9 && T.x[j] > 1.9) {
    assert(T.y[i] < T.transom);
    assert(Math.abs(T.z[i] - 0.2) < 0.52 || Math.abs(T.z[i] - 2.48) < 0.52);
    openingEdges[T.z[i] > 1 ? 1 : 0] += T.areas[e];
  }
  if (T.x[i] > 1.9) assert(!(T.z[i] < 0.71 && T.z[j] > 0.71));
}
for (const area of openingEdges) near(area, 1.02 * 2.19);

let continuity = 0,
  balance = 0;
for (const opening of [0, 1, 25, 50, 72, 100]) {
  const config = { opening, maxAch: 10, cadr: 600 };
  const sim = R.transport(config),
    { q, inlet, outlet, F } = sim.field;
  near(q, ((A.volume / 3600) * 9.5 * opening) / 100);
  assert(sim.dt * sim.limit <= 0.94 + 1e-12);
  near(sum(inlet), q);
  near(sum(outlet), q);
  const net = Float64Array.from(inlet, (v, i) => v - outlet[i]);
  for (let e = 0; e < F.length; e++) {
    net[T.from[e]] -= F[e];
    net[T.to[e]] += F[e];
  }
  for (let i = 0; i < T.n; i++) {
    continuity = Math.max(continuity, Math.abs(net[i]));
    if (inlet[i] || outlet[i]) {
      assert(T.z[i] < -3.3);
      assert(T.x[i] > M.sash.origin && T.x[i] < M.sash.origin + M.sash.travel);
      assert(inlet[i] ? T.y[i] < 1.31 : T.y[i] > 1.31);
    }
  }
  const same = R.state(A.outside, 0);
  sim.advance(same, 0, 0, 0, 0);
  near(Math.min(...same.co2), A.outside, 1e-7);
  near(Math.max(...same.co2), A.outside, 1e-7);
  assert.equal(Math.max(...same.pm), 0);
  const data = R.state(450, 15);
  for (let k = 0; k < 5; k++) {
    const g = R.mean(data.co2),
      p = R.mean(data.pm);
    const b = sim.advance(data, T.cell(-0.3, 1.4, 1.5), 60, 1.8, 0.4);
    near(b.emitted, 1100);
    near(b.gasIn, (A.outside * A.volume * A.exchange(config)) / 60);
    near(b.dustIn, A.volume * P.rates(config).supply);
    assert(b.filtered > 0 && b.deposited > 0);
    assert(Math.min(...data.pm) > 0 && Math.max(...data.pm) <= 60);
    assert(Math.min(...data.co2) >= A.outside);
    balance = Math.max(
      balance,
      Math.abs((R.mean(data.co2) - g) * A.volume - b.emitted - b.gasIn + b.gasOut),
      Math.abs((R.mean(data.pm) - p) * A.volume - b.dustIn + b.dustOut + b.filtered + b.deposited),
    );
  }
}
assert(continuity < 1e-11 && balance < 1e-7);
const closed = { opening: 0, maxAch: 3, cadr: 0 };
const small = R.transport(closed);
const test = R.state(850, 12);
small.advance(test, 0, 50, 0, 0);
near(R.mean(test.co2), A.step(850, 0, 0, 0.5), 0.001);
near(R.mean(test.pm), P.step(P.rates(closed), 12, 50, 0, 0).indoor, 0.0001);
assert.throws(() => R.transport(closed, -0.1), RangeError);
assert.throws(() => small.advance(test, 0, -1, 0, 0), RangeError);

// No mixing, closed aperture, one Heun step. Particle concentration
// is quadratic in local time, breathing rate linear. Check all four
// terms of the cubic against their integrals and the unit conversion.
const isolated = R.transport(closed, 0);
assert.equal(isolated.steps, 1);
for (const [v0, v1] of [
  [10, 60],
  [60, 10],
  [0, 0],
  [12, 12],
]) {
  const data = R.state(420, 14);
  const q = isolated.advance(data, 0, 50, 0, 0, v0, v1);
  const dx = (50 * P.penetration * A.background - 14 * (A.background + P.surface)) / 60;
  const quadratic = (-dx * (A.background + P.surface)) / 120;
  const mean = 14 + dx / 2 + quadratic / 3;
  const first = 14 / 2 + dx / 3 + quadratic / 4;
  const expected = (v0 * mean + (v1 - v0) * first) / 1000;
  near(q.near, mean, 1e-11);
  near(q.passed, expected, 1e-11);
  for (const m of data.inspired) near(m, expected, 1e-11);
  near(data.pm[0], 14 + dx + quadratic);
}
for (const invalid of [-0.1, NaN, Infinity]) {
  assert.throws(() => isolated.advance(test, 0, 50, 0, 0, invalid, 0), RangeError);
  assert.throws(() => isolated.advance(test, 0, 50, 0, 0, 0, invalid), RangeError);
}
// Sub-cell probes should be exact at centres, continuous at every open
// face and preserve a jump across a partition. The deliberately jagged
// field catches abrupt changes of the neighbouring interpolation stencil.
const coordinate = [T.x, T.y, T.z],
  axes = [T.X, T.Y, T.Z];
const noisy = Float64Array.from(T.x, (_, i) => Math.sin(i * 1.8));
let gridJump = 0;
for (let id = 0; id < T.n; id++) {
  const s = R.stencil(T.x[id], T.y[id], T.z[id]);
  near(R.sample(noisy, s), noisy[id]);
}
for (let e = 0; e < T.from.length; e++) {
  const a = T.from[e],
    d = T.dir[e];
  const point = coordinate.map((v, i) => {
    const grid = axes[i],
      j = grid.index(v[a]);
    return i === d ? grid.faces[j + 1] : v[a] + (e % 2 ? 0.31 : -0.31) * grid.widths[j];
  });
  const read = (dx) => {
    const q = point.slice();
    q[d] += dx;
    const weights = R.stencil(...q);
    assert(weights.length <= 8 && weights.every(([, w]) => w > 0 && w <= 1 + 1e-12));
    near(sum(weights.map(([, w]) => w)), 1, 1e-12);
    return R.sample(noisy, weights);
  };
  gridJump = Math.max(gridJump, Math.abs(read(1e-9) - read(-1e-9)));
}
assert(gridJump < 1e-7);
const bedrooms = Float64Array.from(T.x, (x) => +(x > T.divider));
for (const side of [-1, 1]) {
  near(R.sample(bedrooms, R.stencil(T.divider + side * 1e-5, 1.6, -1.65)), +(side > 0));
  near(
    R.sample(
      T.z.map((z) => +(z > 0.71)),
      R.stencil(3.55, 1.07, 0.71 + side * 1e-5),
    ),
    +(side > 0),
  );
}
const ramp = T.x.map((x, i) => x - 2 * T.y[i] + 3 * T.z[i]);
for (const [x, y, z] of [
  [-0.86, 1.135, -2.2],
  [0.37, 1.17, 2.4],
  [3.51, 1.35, 1.23],
])
  near(R.sample(ramp, R.stencil(x, y, z)), x - 2 * y + 3 * z);
assert.throws(() => R.stencil(0, NaN, 0), RangeError);

function checkHead(scene) {
  const f = new Float32Array(16);
  S.HomeActor.build({ ...scene, plan: true, coarse: true, headFrame: f });
  near(f[15], 1);
  const point = S.HomeActor.airway(scene);
  for (let i = 0; i < 3; i++)
    near(point[i], f[12 + i] + S.HomeActor.nose.reduce((p, v, j) => p + v * f[4 * j + i], 0), 5e-7);
}
function dailyPoses() {
  const start = H.initial();
  const task = S.HomeTasks.start(start, { minutes: 55, bike: 10, drink: 250, bladder: 120 });
  const plan = J.build(start, player, S.HomeTasks.search(start, player.p, task).selected.steps);
  const actual = V.create(plan);
  actual.advance();
  for (const clip of plan.clips) {
    if (clip.kind === 'walk' && clip.carrying) checkHead(J.sampleClip(clip, 0.45).scene);
    if (clip.kind !== 'action') continue;
    const q = J.sampleClip(clip, 0.41);
    checkHead(q.scene);
    const { at } = clip,
      entry = actual.rows[at];
    if (!clip.cfg.kept) continue;
    const expected = J.sceneAt(plan, J.seek(plan, at + 0.5)).scene;
    S.HomeActor.airway(expected).forEach((v, i) => near(v, entry.face.point[i]));
  }
}

async function breathedAir(win) {
  // Same synthetic profile as the public 3-day standalone export.
  const day = H.initial({
    person: {
      mass: 71.92,
      height: 175,
      hr: 57.31,
      glucose: 88.9,
      fitness: 44,
      flow: 3.7,
      renal: S.Dynamics.kidney(),
    },
  });
  const route = await trackOf(
    '서울 초미세먼지 2021-12-07, 창문 열고 실내 자전거 100W 10분 타고 소파에서 20분 쉬기',
    day,
  );
  const s = V.create(route);
  assert.throws(() => V.csv(s, win, 480, true), RangeError);
  s.advance();
  const a = s.actual;
  for (const history of [a, s.other]) {
    for (let i = 1; i < history.length; i++) {
      const cell = s.rows[i - 1].source,
        before = history[i - 1],
        after = history[i];
      near(after.breath.minute, after.inspired[cell] - before.inspired[cell], 2e-6);
      near(after.breath.minute, after.breath.path - before.breath.path);
      assert(after.inspired.every((x, j) => x >= before.inspired[j]));
      near(after.breath.litres, s.other[i].breath.litres);
    }
  }
  near(a[11].breath.litres, 405.24723893);
  near(a[11].breath.path, 4.45614404);
  near(a[11].inspired[win.index], 9.553344, 1e-6);
  assert(a[11].breath.minute > a[10].breath.minute);
  assert(a[11].breath.litres - a[10].breath.litres < a[10].breath.litres - a[9].breath.litres);
  near(a[30].breath.path, 7.8429755);
  near(s.other[30].breath.path, 5.53532209);
  near(a[30].inspired[win.index], 13.686609, 1e-6);
  near(a[30].breath.box, P.read(route.day).inspired - P.read(day).inspired);
  const csv = V.csv(s, win, 480, true)
    .trim()
    .split('\n')
    .map((row) => row.split(','));
  assert(csv.every((row) => row.length === 37));
  assert.equal(csv[1][27], '');
  assert.equal(csv[1][31], '');
  near(+csv[23][29], a[11].breath.litres);
  near(+csv[23][30], a[11].budget.near);
  near(+csv[23][31], a[11].breath.minute);
  near(+csv[23][32], a[11].breath.path);
  near(+csv[23][33], a[11].inspired[win.index]);
  near(+csv[24][35], s.other[11].breath.box);
  near(a[11].breath.blend, 4.425342, 1e-6);
  near(a[30].breath.cell, 7.842975, 1e-6);
  near(a[30].breath.blend, 7.767847, 1e-6);
  near(s.other[30].breath.blend, s.other[30].breath.path);
  for (let i = 0; i < s.rows.length; i++) {
    const { cell, weights } = s.rows[i].face;
    const increment = a[i].inspired.map((v, j) => a[i + 1].inspired[j] - v);
    near(a[i + 1].breath.cellStep, increment[cell], 1e-6);
    near(a[i + 1].breath.blendStep, R.sample(increment, weights), 1e-6);
  }
  const posed = V.csv(s, win, 480, true, 'blend')
    .trim()
    .split('\n')
    .map((row) => row.split(','));
  assert(posed.every((row, i) => row.length === 45 && row.slice(0, 37).join(',') === csv[i].join(',')));
  assert.equal(posed[1][37], 'blend');
  assert.equal(posed[1][38], '');
  near(+posed[21][39], s.rows[9].face.point[1]);
  near(+posed[23][42], a[11].breath.cell);
  near(+posed[61][44], a[30].breath.blend);
  assert.throws(() => V.csv(s, win, 480, true, 'nowhere'), RangeError);
  const lens = S.HomeAirPortrait;
  const posedScene = J.sceneAt(route, J.seek(route, 11)).scene;
  const view = lens.observe(posedScene, s.frame(11), 'blend', s.override);
  const alternate = lens.observe(posedScene, s.frame(11, true), 'blend', s.override);
  near(view.value, 19.732199, 1e-6);
  near(view.ng, 23.678297, 1e-6);
  near(alternate.value, view.values[1]);
  assert(alternate.ng < view.ng);
  for (const axis of Object.values(view.axes)) near(Math.hypot(...axis), 1);
  const pulse = lens
    .csv(view)
    .trim()
    .split('\n')
    .map((row) => row.split(','));
  assert.equal(pulse.length, 403);
  assert(pulse.every((row) => row.length === 16));
  assert.equal(lens.csv(alternate), lens.csv(view));
  for (const [k, item] of [view, alternate].entries()) {
    const data = pulse
      .slice(1)
      .filter((r, i) => i % 2 === k)
      .map((r) => r.map(Number));
    near(data[0][0], 491);
    near(data[0][2], k ? 0 : 100);
    near(data[0][7], item.value);
    near(data[0][15], 0);
    near(data[100][12], data[0][9]);
    near(data[100][15], item.ng);
    near(data.at(-1)[10], 1);
    near(data.at(-1)[12], 0);
    near(data.at(-1)[15], item.ng);
    near(data.at(-1)[11], 60 / data[0][8]);
    let integral = 0;
    for (let i = 1; i < data.length; i++) {
      const l = data[i - 1],
        r = data[i];
      assert(r[11] > l[11] && r[15] >= l[15]);
      integral += (r[11] - l[11]) * (r[14] + l[14]) * 0.5;
      if (i >= 100) near(r[14], 0);
      if (i < 100) assert(r[13] > 0);
      if (i > 100 && i < 200) assert(r[13] < 0);
    }
    near(integral, item.ng, 0.0021);
  }
  for (const q of ['코앞 공기', '코앞 초미세먼지 보여줘', 'air at my nose']) {
    const cmd = await read('소파에서 12분 쉬기, ' + q);
    assert.equal(cmd.airMap, 'face');
    assert.deepEqual(
      cmd.jobs.map((j) => j.id),
      ['sofa'],
    );
  }
  const scale = S.HomeAirVolume.scale(s.rows, a[0], 'inspired');
  assert.equal(scale.high, 19);
  assert.equal(scale.f(9.5), 0.5);
  s.change(100);
  s.advance();
  assert.deepEqual(s.other.at(-1).inspired, a.at(-1).inspired);
  assert.deepEqual(s.other.at(-1).breath, a.at(-1).breath);
  for (const q of [
    '들이마신 공기 속 초미세먼지 추적',
    '미세먼지 노출',
    '호흡 경로',
    'trace inhaled PM2.5',
    'particle exposure',
  ]) {
    const cmd = await read('소파에서 20분 쉬기, ' + q);
    assert.equal(cmd.airMap, 'inspired');
    assert.deepEqual(
      cmd.jobs.map((j) => j.id),
      ['sofa'],
    );
  }
}

async function main() {
  const start = H.initial();
  const track = await trackOf(
    '서울 초미세먼지 2021-12-07, 창문 열고 실내 자전거 100W 10분 타고 소파에서 20분 쉬기',
    start,
  );
  const before = JSON.stringify([start, track.day.events, track.day.log]);
  const sim = V.create(track);
  assert.equal(sim.current(), 0);
  assert.equal(sim.frame(1), null);
  assert.equal(sim.advance(5), 5);
  assert.equal(sim.rows[0].id, 'bike');
  assert.equal(sim.rows[10].id, 'sofa');
  assert(sim.rows[10].point[1] < sim.rows[9].point[1]);
  assert(sim.rows[8].first > sim.rows[29].first * 4);
  assert.equal(sim.override, 0);
  const win = V.sensor(-0.965, 1.54, -2.876),
    bed = V.sensor(3.47, 1.54, -2.45);
  assert.throws(() => V.csv(sim, win, 480), RangeError);
  assert.equal(sim.advance(), 30);
  const { actual, other, row } = sim.frame(10);
  near(row.outdoor, 32.64, 0.005);
  assert(actual.pm[win.index] > actual.pm[bed.index] + 12);
  assert(actual.co2[win.index] < other.co2[win.index] - 25);
  near(other.pm[win.index], other.pm[bed.index]);
  dailyPoses();
  await breathedAir(win);
  const report = V.csv(sim, win, 480)
    .trim()
    .split('\n')
    .map((row) => row.split(','));
  assert.equal(report.length, 63);
  assert.equal(report[0].length, 27);
  assert(report.every((row) => row.length === report[0].length));
  near(+report[21][6], actual.co2[win.index]);
  near(+report[21][7], actual.pm[win.index]);
  near(+report[21][19], sim.rows[9].first * 0.5 + sim.rows[9].last * 0.5);
  assert.equal(report[21][11], 'bike');
  assert.equal(report[23][11], 'sofa');
  assert.equal(report[1][11], '');
  // Finish eight complete substeps per call with a zero time budget.
  // A partial minute cannot leak into the CSV or a snapshot. Lose only
  // the alternate accumulator when its aperture changes part way.
  const paused = V.create(track);
  assert.equal(paused.advance(1, 0), 0);
  assert.equal(paused.actual.length, 1);
  assert.equal(paused.other.length, 1);
  assert.equal(paused.frame(1), null);
  assert.throws(() => V.csv(paused, win, 480), RangeError);
  for (let i = 0; i < 100 && paused.actual.length === 1; i++) paused.advance(1, 0);
  assert.equal(paused.actual.length, 2);
  assert.equal(paused.current(), 0);
  assert.equal(paused.advance(1, 0), 0);
  paused.change(100);
  assert.equal(paused.advance(1), 1);
  for (const item of [paused.actual, paused.other]) assert.deepEqual(item[1], sim.actual[1]);
  // Change during primary integration too, retaining that work.
  paused.advance(2, 0);
  paused.change(0);
  assert.equal(paused.advance(2), 2);
  assert.deepEqual(paused.actual[2], sim.actual[2]);
  assert.deepEqual(paused.other[2], sim.other[2]);
  sim.change(100);
  assert.equal(sim.current(), 0);
  const stop = sim.advance(30, 0);
  assert.equal(stop, 0);
  assert.equal(sim.frame(1), null);
  sim.advance();
  assert.deepEqual(sim.actual.at(-1).co2, sim.other.at(-1).co2);
  assert.deepEqual(sim.actual.at(-1).pm, sim.other.at(-1).pm);
  assert.equal(JSON.stringify([start, track.day.events, track.day.log]), before);
  const flip = await trackOf('창문을 반만 열고 실내 자전거 100W 10분 탄 뒤 닫고 소파에서 10분 쉬기');
  const both = V.create(flip);
  both.advance();
  assert.equal(both.frame(9).opening, 50);
  assert.equal(both.frame(10).opening, 0);
  assert(both.frame(20).actual.pm.every(Number.isFinite));
  const delay = await trackOf('창문 열고 30분 뒤에 닫기');
  assert.equal(V.schedule(delay).length, 30);
  const closedAtEnd = V.create(delay);
  closedAtEnd.advance();
  assert.equal(closedAtEnd.frame(29).opening, 100);
  assert.equal(closedAtEnd.frame(30).opening, 0);
  assert.equal(closedAtEnd.frame(30).field.q, 0);
  const openFlow = sim.frame(9).field;
  const flipped = V.create(track, 0.012, true);
  flipped.advance();
  const high = flipped.frame(9).field;
  assert.deepEqual(high.inlet, openFlow.outlet);
  assert.deepEqual(high.outlet, openFlow.inlet);
  for (let j = 0; j < high.F.length; j++) near(high.F[j], -openFlow.F[j]);
  assert(flipped.frame(10).actual.pm[win.index] > actual.pm[win.index]);
  const sampler = S.HomeAirMap.sampler(openFlow);
  near(sampler([1.9, 1.45, -1])[0], 0);
  near(sampler([1.9, 2.5, 0.2])[0], 0);
  near(sampler([4, 1.43, 0.71])[2], 0);
  assert(sampler([1.9, 1.45, 0.2])[0] !== 0);
  for (const line of S.HomeAirMap.lines(openFlow)) {
    assert(line.path.length > 2);
    assert(line.path.every(([p]) => sampler(p)?.every(Number.isFinite)));
    assert(line.side * (line.path[0][0][1] - 1.314) < 0);
  }
  assert.equal(S.HomeAirMap.lines(small.field).length, 0);
  assert.equal(S.HomeAirVolume.scale(sim.rows, sim.actual[0], 'pm').high, 35);
  assert.equal(S.HomeAirVolume.scale(sim.rows, sim.actual[0], 'co2').f(420), 0);
  assert.equal((await read('30분 쉬기, CO₂ 지도')).airMap, 'co2');
  assert.equal((await read('공기 흐름')).airMap, 'pm');
  const en = await read(
    'Seoul PM2.5 2021-12-07, open the window and bike at 100W for 10 minutes then rest for 20 minutes on the sofa, air map',
  );
  assert.equal(en.airMap, 'pm');
  assert.deepEqual(
    en.jobs.map((j) => j.id),
    ['window', 'bike', 'sofa'],
  );
  await assert.rejects(() => read('창문 열어, 공기 지도'), /airMapSyntax/);
  const long = await trackOf('수면 1시간', H.wait(start, 35));
  const night = V.create(long);
  assert.equal(night.start, 35);
  assert.equal(night.end, 95);
  near(night.frame(35).shown.mean.co2, A.read(long.start).ppm);
  assert(night.rows[30].point[1] < 1);
  assert.equal(night.advance(), 95);
  near(night.actual[0].breath.litres, 0);
  near(night.actual[0].breath.path, 0);
  near(night.actual.at(-1).breath.box, P.read(long.day).inspired - P.read(long.start).inspired);
  assert.equal(+V.csv(night, win, 480, true).split('\n')[1].split(',')[0], 515);
  checkHead(J.sceneAt(long, J.seek(long, 55)).scene);
  console.log({ continuity, balance, gridJump });
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
