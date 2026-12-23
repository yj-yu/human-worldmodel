// The fitted synthetic path must reproduce its target dimensions. It is not
// validation against individual jaw trajectories or a different food.
'use strict';
const assert = require('node:assert/strict');
for (const key of 'food_data foods dynamics session home_mesh home_day home_map home_hob home_cup home_serving home_noodles home_kitchen home_jaw home_chew home_avatar'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const {
  HomeJaw: J,
  HomeChew: U,
  HomeMesh: G,
  HomeAvatar: V,
  HomeServing: P,
  Foods: F,
  Dynamics: D,
  HomeKitchen: K,
} = globalThis.HWMStudio;
const near = (a, b, e = 1e-6) => assert(Math.abs(a - b) < e, a + ' vs ' + b);
const trace = Array.from({ length: 8001 }, (_, i) => J.cycle(i / 8000));
const cuts = [];
for (const [i, row] of trace.entries()) {
  const { gap, lateral, velocity } = row;
  const mirror = J.cycle(i / 8000, -1);
  near(gap, mirror.gap);
  near(lateral, -mirror.lateral);
  assert(gap >= -1e-9 && gap <= 15.600001);
  const { s, c, x } = J.joint(row);
  near(gap, 51 * c + 91 * s);
  near(lateral, x);
  if (i === 0 || i === 8000) {
    near(velocity, 0);
    near(gap, 0);
    continue;
  }
  const prev = trace[i - 1];
  const after = trace[i + 1];
  near(velocity, (after.gap - prev.gap) / 0.0002, 0.00026);
  if ((gap - 2) * (prev.gap - 2) < 0) {
    cuts.push(prev.lateral + ((2 - prev.gap) * (lateral - prev.lateral)) / (gap - prev.gap));
  }
}
assert.equal(cuts.length, 2);
near(cuts[1] - cuts[0], 2.6, 0.00002);
near(Math.max(...trace.map((x) => x.velocity)), 99.1, 0.0001);
near(Math.min(...trace.map((x) => x.velocity)), -99.8, 0.0001);
near(Math.max(...trace.map((x) => x.gap)), 15.6);
function head(pose, coarse, distant = false) {
  const m = G.create(undefined, coarse);
  m.part(4, () => V.head(m, false, pose.parted, 0, [0, -0.0015, -0.48], distant, pose));
  return m.patches;
}
for (const coarse of [false, true])
  for (const distant of [false, true]) {
    const base = head(J.cycle(0), coarse, distant);
    const skin = (a) => a.find((p) => p.m === G.Mat.face);
    const original = skin(base).points.slice();
    for (const i of [1700, 4280, 5321, 6931, 0]) {
      const sample = trace[i];
      const posed = head(sample, coarse, distant);
      const face = skin(posed);
      assert.equal(face.faceChart, skin(base).faceChart);
      let dx = 0,
        dy = 0;
      for (let j = 0; j < face.points.length; j += 6) {
        const a = face.points;
        const rest = face.faceChart;
        if (rest[j + 1] > -0.021) assert.deepEqual(a.subarray(j, j + 3), original.subarray(j, j + 3));
        dx = Math.max(dx, Math.abs(a[j] - original[j]));
        dy = Math.max(dy, original[j + 1] - a[j + 1]);
        near(Math.hypot(...a.subarray(j + 3, j + 6)), 1);
      }
      assert(dy >= sample.gap * 0.00083 && dy < 0.016);
      near(dx, Math.abs(sample.lateral) / 1000, 0.00011);
      const eyes = (a) => a.filter((p) => p.m === G.Mat.iris);
      assert.deepEqual(eyes(posed), eyes(base));
      // Both lips stay sealed on a chew, even at maximum depression.
      const upper = posed.find((p) => p.region === 3 && p.m === G.Mat.skin);
      const lower = posed.find((p) => p.region === 2 && p.m === G.Mat.skin);
      for (let k = 0; k <= upper.nx; k++)
        for (let q = 0; q < 2; q++)
          near(upper.points[6 * k + q], lower.points[6 * (k + lower.ny * (lower.nx + 1)) + q], 0.0002);
    }
    assert.deepEqual(skin(head(J.cycle(0), coarse, distant)).points, original);
  }

const meal = (key, count = 1) => D.makeEvent('meal', 0, F.meal([F.entry(key, count)], 20));
const food = meal('pie', 12);
const pie = P.plan(food);
const soup = P.plan(meal('ramyeon'));
const action = (plate) => ({ kind: 'meal', id: 'table', served: true, plate });
const bowl = Object.freeze({
  start: {
    duration: 20,
    eaten: 0,
    capacity: 2510,
    foodCapacity: 2100,
    temp: 74,
    exchanged: 0,
    removed: 0,
    remaining: 550,
    grams: 550,
  },
  temperature: 19,
  air: 0.6,
});
assert.equal(U.focus(action(P.plan(meal('rice'))), 0.2), null);
assert.equal(U.focus({ kind: 'water' }, 0.5), null);
for (let i = 0; i <= 240; i++) {
  const d = K.describe({ id: 'sink', kind: 'water', phase: i / 240, water: 375 });
  const q = J.pose(d);
  near(q.lateral, 0);
  assert(q.gap >= 0 && q.gap < 4 && ['bite', 'closed'].includes(q.stage));
}
const selected = U.focus(action(pie), P.timeline(pie).seek(58 / 1200));
assert.equal(selected.i, 1);
assert.equal(selected.n, 36);
near(selected.end, 3.2);
near(selected.read(selected.time).portion, 9.62);
near(selected.read(selected.time).total, 22.62);
const short = { ...pie, share: 0.507 };
const partial = U.focus(action(short), 1);
assert.equal(partial.i, 18);
assert(partial.end > 1 && partial.end < 2);
near(partial.read(10).total, 0.507 * 468);
near(partial.full, 0.007 * 468);
for (const p of [
  pie,
  short,
  { ...pie, share: 0.5 },
  P.plan(food, 6.5),
  { ...soup, heat: bowl },
  { ...soup, share: 0.5, heat: bowl },
]) {
  const cfg = action(p);
  const saved = JSON.stringify(cfg);
  const tl = P.timeline(p);
  const n = p.bites || p.portions;
  const count = Math.ceil(P.index(p, 1));
  const last = U.focus(cfg, tl.end);
  assert.equal(last.i, count - 1);
  let sum = p.offset * p.grams;
  let temperature = p.heat?.start.temp;
  for (let i = 0; i < count; i++) {
    const b = U.focus(cfg, i / n);
    assert.equal(b.i, i);
    assert(b.full > 0);
    const seen = [];
    near(b.read(-1).total, sum);
    let previous = sum;
    for (let j = 0; j <= 32; j++) {
      const r = b.read((b.end * j) / 32);
      assert.equal(r.phase <= tl.end + 1e-10, true);
      assert(r.total >= previous - 1e-7);
      near(r.portion, r.total - sum);
      near(r.total, P.weight(p, tl.read(r.phase)).grams);
      assert.deepEqual(r.jaw, J.pose(K.describe({ ...cfg, phase: r.phase })));
      if (temperature != null) {
        assert(r.temperature <= temperature + 1e-6 && r.temperature > p.heat.temperature);
        temperature = r.temperature;
      }
      previous = r.total;
      seen.push(r);
    }
    sum += b.full;
    near(sum, b.read(99).total);
    for (let j = 32; j >= 0; j--) assert.deepEqual(b.read((b.end * j) / 32), seen[j]);
  }
  near(sum, P.weight(p, 1).grams);
  assert.equal(JSON.stringify(cfg), saved);
}
async function checkCSV(b, heated) {
  const text = await U.csv(b).text();
  const [fields, ...rows] = text
    .trimEnd()
    .split('\r\n')
    .map((r) => r.split(','));
  assert.equal(rows.length, Math.ceil(b.end * 100 - 1e-9) + 1);
  assert.equal(fields.length, 14);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.length, fields.length);
    const data = Object.fromEntries(fields.map((f, j) => [f, row[j]]));
    const r = b.read(i / 100);
    assert.equal(+data.simulated_bite, b.i + 1);
    near(+data.clip_s, r.elapsed);
    near(+data.meal_phase, r.phase);
    assert.equal(data.bite_stage, r.stage);
    assert.equal(data.jaw_stage, r.jaw.stage);
    near(+data.lower_incisor_down_mm, r.jaw.gap);
    near(+data.lower_incisor_x_mm, r.jaw.lateral);
    near(+data.lip_open_fraction, r.jaw.parted);
    near(+data.bite_g, r.portion);
    near(+data.eaten_g, r.total);
    near(+data.eaten_carbs_g, r.carbs);
    if (r.sugars == null) assert.equal(data.eaten_sugars_g, '');
    else near(+data.eaten_sugars_g, r.sugars);
    if (heated) near(+data.bowl_temperature_c, r.temperature);
    else assert.equal(data.bowl_temperature_c, '');
  }
  near(+rows.at(-1)[1], b.end);
}
Promise.all([
  checkCSV(selected, false),
  checkCSV(partial, false),
  checkCSV(U.focus(action({ ...soup, heat: bowl }), 0.9), true),
]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
