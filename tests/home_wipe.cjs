'use strict';
const assert = require('node:assert/strict');
for (const name of 'math food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_air_goal home_hob garment_data home_garment home_forehead home_moisture home_wipe home_dew response response_language home_intent home_response home_command'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { HomeMap: M, HomeWipe: C, HomeMoisture: W, HomeDew: L, HomeDay: H } = globalThis.HWMStudio;
const day = H.initial({ person: { mass: 71.92, height: 175 } });
const spec = { ...L.defaults, sameWindow: true };
const base = L.setup(day, spec);
const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) <= e, [a, b, e]);
function lens(o, d) {
  return { ray: () => ({ origin: o, direction: d }) };
}
function rays() {
  for (const opening of [0, 10, 40, 83, 100]) {
    const offset = (opening * M.sash.travel) / 100;
    const x = -0.91 + offset,
      y = 1.57;
    const angled = lens([x - 0.14, y + 0.1, M.sash.track + 0.7], [0.2, -1 / 7, -1]);
    const p = C.hit(angled, 0, opening, 0, 0);
    assert.ok(p);
    near(p[0], -0.91);
    near(p[1], 1.57);
    for (const x of [M.sash.origin, M.sash.end])
      assert.equal(C.hit(lens([x + offset, 1.32, -2], [0, 0, -1]), 0, opening, 0, 0), null);
    if (opening > 0)
      assert.equal(C.hit(lens([M.sash.origin + offset * 0.5, 1.1, -2], [0, 0, -1]), 0, opening, 0, 0), null);
  }
  assert.equal(C.hit(lens([-1, 1.5, -2], [0, 0, 1]), 0, 0, 0, 0), null);
  assert.equal(
    C.hit(
      lens([-1.48 + 0.042, M.sash.y, M.sash.track + 0.4], [-0.042 / (0.4 - M.sash.pull), 0, -1]),
      0,
      0,
      0,
      0,
    ),
    null,
  );
  assert.equal(C.hit(lens([-0.29, 2.4, -2], [0, 0, -1]), 0, 0, 0, 0), null);
  assert.equal(C.hit(lens([3.515, 1.7, -2], [0, 0, -1]), 2, 0, 0, 0), null);
  assert.deepEqual(C.hit(lens([4.2, 1.7, -2], [0, 0, -1]), 2, 0, 0, 0), [4.2, 1.7]);
  assert.deepEqual(C.hit(lens([-3.95, 1.4, 0.19], [-1, 0, 0]), 1, 0, 0, 0), [0.19, 1.4]);
}
function grid() {
  const b = C.brush(0);
  assert.throws(() => b.event(1));
  b.move([-0.99, 1.5]);
  b.move([-0.35, 1.5]);
  const area = b.area;
  near(area, 0.64 * 2 * C.radius + Math.PI * C.radius ** 2, 0.003);
  b.move([-0.99, 1.5]);
  near(b.area, area);
  const hidden = C.brush(0, 0, (x) => x < -0.67);
  hidden.move([-0.99, 1.5]);
  hidden.move([-0.35, 1.5]);
  near(hidden.area, b.area / 2, 0.003);
  const a = b.event(20);
  assert.throws(() => C.brush(3));
  assert.throws(() => C.schedule(Array(C.limit + 1).fill(a)), /limit/);
  assert.throws(() => C.schedule([{ ...a, cells: Uint32Array.of(C.size) }]), /cell/);
  const lines = C.schedule([C.sweep(1, 22), a, C.sweep(2, 18)]);
  const index = C.pixel(0, -0.69, 1.5);
  assert.equal(lines.raster(19).pixels[index], 0);
  assert.equal(lines.raster(20).pixels[index], 2);
  assert.equal(lines.raster(0).pixels[index], 0);
  assert.equal(lines.raster(40).pixels[index], 2);
  const side = C.brush(0, 100);
  side.move([1.124, 1.2]);
  const ids = C.schedule([side.event(15)]).raster(15).pixels;
  assert.equal(ids[C.pixel(0, 1.08, 1.2)], 0);
  assert.ok(ids[C.pixel(0, 1.139, 1.2)]);
}
function repeat() {
  const first = C.sweep(0, 20);
  const compare = (events) => L.paired(base, { ...spec, wipes: C.schedule(events) });
  const plain = compare([]),
    once = compare([first]);
  const later = compare([C.sweep(0, 23), first, first]);
  for (let i = 0; i <= 40; i++) {
    const { a, b } = later.read(i),
      single = once.read(i).b;
    assert.deepEqual(a, plain.read(i).a);
    near(b.error, 0, 2e-7);
    near(b.condensed, b.film + b.wiped + b.drained + b.returned);
    if (i < 20) assert.deepEqual(a, b);
    if (i < 23) near(single.wiped, b.wiped);
    if (i === 20) {
      near(b.wiped, first.cells.length * C.scale[0] * a.rooms[0].depth);
      near(b.wiped, 1.243, 0.001);
      near(b.film, a.film - b.wiped);
      near(b.water, a.water);
    }
    if (i === 23) {
      near(b.wiped - single.wiped, single.patches[0][1].area * single.patches[0][1].depth);
      assert.equal(b.patches[0][1].depth, 0);
      assert.ok(b.wiped > single.wiped && b.wiped < 2 * single.wiped);
    }
  }
  const record = once.read(20).b;
  const ink = once.config.wipes;
  const centre = C.pixel(0, -0.78, 1.26);
  const img = ink.picture(record);
  assert.equal(img.pixels[centre], 0);
  assert.equal(ink.picture(record), img);
  const far = C.pixel(0, -0.7, 1.77);
  assert.equal(img.pixels[far], 255);
  const q = C.brush(0);
  q.move([-0.7, 1.77]);
  assert.equal(ink.picture(record, q).pixels[far], 0);
  assert.equal(ink.picture(record).pixels[far], 255);
  const reborn = ink.picture(once.read(40).b);
  assert.ok(reborn.pixels[centre] > 0 && reborn.pixels[centre] < 255);
  assert.equal(ink.picture(once.read(19).b), null);
  assert.equal(ink.picture(record).pixels[centre], 0);
  return later;
}
// Solve linear scalar decay analytically as a thin strip dries.
// A room above the dew point has a deficit of D grams. The first
// patch depletes at tau, after which only area A0 evaporates.
function partial() {
  const areas = [3, 1],
    depths = [12, 0.1],
    D = 18,
    rate = 0.034,
    seconds = 5;
  const s = {
    mass: [22],
    film: [36.1],
    returned: 0,
    patches: [areas.map((area, i) => ({ area, depth: depths[i] }))],
  };
  const tau = -Math.log(1 - (4 * 0.1) / D) / (4 * rate);
  const dryLoss = 0.1 + ((D - 0.4) / 3) * (1 - Math.exp(-3 * rate * (seconds - tau)));
  C.exchange(s, 0, -D, 0, rate, seconds, 80, 4);
  near(s.patches[0][1].depth, 0);
  near(s.patches[0][0].depth, 12 - dryLoss);
  near(s.returned, 3 * dryLoss + 0.1);
  near(s.film[0] + s.mass[0], 58.1);
}
function matrix() {
  let maxError = 0,
    n = 0;
  const cuts = [];
  for (let i = 0; i < C.limit; i++) {
    const z = i % 3,
      q = C.brush(z);
    const [l, b, r, t] = C.planes[z];
    for (let j = 0; j < 11; j++) {
      const x = l + (r - l) * (0.5 + 0.42 * Math.sin(i * 0.8 + j * 0.177));
      const y = b + (t - b) * (0.5 + 0.265 * Math.cos(i * 0.19 + 0.71 * j));
      q.move([x, y]);
    }
    cuts.push(q.event(1 + i * 2));
  }
  const wipes = C.schedule(cuts);
  for (const [glass, humidity, supply] of [
    [13, 70, 40],
    [0, 100, 100],
    [11, 80, 0],
    [40, 10, 0],
  ]) {
    const cfg = { ...spec, glass, humidity, supply, sameWindow: false, after: 45, rest: 120, wipes };
    const results = L.paired(L.setup(day, cfg), cfg);
    for (const { a, b } of results.values) {
      for (const s of [a, b]) {
        maxError = Math.max(maxError, Math.abs(s.error));
        near(s.error, 0, 1e-6);
        near(s.condensed, s.film + s.wiped + s.returned + s.drained, 1e-6);
        s.patches?.forEach((parts, i) => {
          if (!parts) return;
          near(
            parts.reduce((v, p) => v + p.area, 0),
            W.area[i],
          );
          near(
            parts.reduce((v, p) => v + p.area * p.depth, 0),
            s.rooms[i].film,
          );
          assert.ok(parts.every((p) => p.depth >= 0 && p.depth <= W.filmLimit));
        });
        n++;
      }
    }
    if (glass === 0) assert.ok(results.values.at(-1).b.drained > 0);
    if (glass === 40) assert.equal(results.values.at(-1).b.wiped, 0);
  }
  console.log('sampled endpoints', n, 'maximum mass residual', maxError);
}
async function commands() {
  const S = globalThis.HWMStudio;
  const read = (text) =>
    S.HomeCommand.read(text, { day, sky: 'clear', lights: 'auto' }, S.ScenarioPrompt.parse);
  assert.deepEqual((await read('창문을 닦아 줘')).dew, { mode: 'trial', wipe: true });
  assert.deepEqual((await read('wipe the window')).dew, { mode: 'trial', wipe: true });
  for (const [text, ids, where] of [
    ['실내 22도, 습도 70%, 실내 자전거 100W 12분 타고 창문 닦고 소파에서 20분 쉬기', 'bike window sofa', [1]],
    ['실내 자전거 60W 5분 타고 거실 창문을 닦은 후 7분 쉬기', 'bike window sofa', [1]],
    ['rest for 5 minutes and wipe the window and rest for 3 minutes', 'sofa window sofa', [1]],
    ['초코파이 한 상자 먹고 창문 닦고 한 시간 뒤 소변, 창문 결로 유리 12도', 'table window sofa toilet', [1]],
    [
      '실내 22도, 습도 75%, 라면 끓이고 창문 닦고 2분 쉬고 창문 닦고 10분 쉬기',
      'hob window sofa window sofa',
      [1, 3],
    ],
    ['창문 50% 열고 소파에서 10분 쉬고 창문 닦기', 'window sofa window', [2]],
  ]) {
    const result = await read(text);
    assert.equal(result.jobs, undefined);
    const { mode, plan } = result.dew;
    assert.equal(mode, 'route');
    assert.equal(plan.jobs.map((j) => j.id).join(' '), ids);
    assert.deepEqual(
      plan.jobs.flatMap((job, i) => (job.wipe && job.visit ? [i] : [])),
      where,
    );
    assert.ok(!plan.jobs.some((j) => j.wipe && j.input));
    if (ids.includes('toilet')) assert.equal(result.dew.glass, 12);
  }
  for (const s of [
    '10분 쉬고 유리 닦지 마',
    'wipe the window twice and rest 10 minutes',
    '창문 닦고 창문 닦기',
    '침실 창문 닦고 2분 쉬기',
  ])
    await assert.rejects(read(s), /home|unknown|room|dewSyntax/);
  assert.equal(day.at, 0);
}
async function test() {
  await commands();
  rays();
  grid();
  partial();
  const pair = repeat();
  matrix();
  const rows = (await L.csv(pair).text())
    .trim()
    .split('\r\n')
    .map((line) => line.split(','));
  const names = rows.shift();
  assert.equal(new Set(names).size, names.length);
  for (let i = 0; i < rows.length; i++) {
    assert.equal(rows[i].length, names.length);
    const s = pair.read(Math.floor(i / 2))[i % 2 ? 'b' : 'a'];
    near(Number(rows[i][names.indexOf('towel_g')]), s.wiped);
  }
  console.log('wet glass, cloth, replay and export passed');
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
