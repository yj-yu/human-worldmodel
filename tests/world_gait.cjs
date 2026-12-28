// Internal consistency of the retargeted scan. See tools/evidence/GAIT.md
// for the independent comparison with instrumented treadmill signals.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
for (const file of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'world_data',
  'body',
  'gait_rig',
  'gait_data',
  'gait_timing',
  'walkway',
  'walkway_motion',
  'dynamics',
  'world_stride',
  'footing',
]) {
  require(path.join(assets, 'hwm_' + file + '.js'));
}
const { Body, GaitRig: R, GaitData: G } = globalThis.HWMStudio;
const { layers, ranges } = Body.anatomy();
const sub = (p, q) => Array.from(p, (v, i) => v - q[i]);
const len = (x) => Math.hypot(...x);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const eq = (x, y, t = 1e-6) => assert.ok(Math.abs(x - y) <= t, x + ' vs ' + y);
const at = (v, i) => v.subarray(12 * i, 12 * i + 3);
const sum = (a) => a.reduce((s, x) => s + x, 0);
const distance = (v, a, b) =>
  Math.hypot(v[12 * a] - v[12 * b], v[12 * a + 1] - v[12 * b + 1], v[12 * a + 2] - v[12 * b + 2]);
const snapshot = layers[0].vertices.slice();

assert.deepEqual(
  G.speeds.map((g) => g.speed),
  [1.8, 2.7, 3.6],
);
assert.equal(G.comparison.n, 55);
assert.equal(G.comparison.trials, 159);
assert.ok(G.comparison.mae < G.comparison.reference);
assert.equal(sum(G.speeds.map((g) => g.emg.n)), 155);
assert.equal(sum(G.speeds.map((g) => g.motion.n)), 165);
assert.equal(sum(G.speeds.map((g) => g.belt.n)), 167);
const channels = R.channels();
assert.equal(new Set(channels.map((p) => p.id)).size, 12);
for (const [i, p] of channels.entries()) {
  assert.equal(p.layer, 1);
  assert.equal(Math.sign(p.bounds.center[0]), i % 2 ? 1 : -1);
  assert.equal(R.bind(layers[1])[8 * p.layerVertex + 3], i + 1);
}
for (const l of [...layers, ...Body.anatomy(true).layers]) {
  const w = R.bind(l);
  assert.equal(w.length, l.count * 8);
  for (let j = 0; j < w.length; j += 8) {
    assert.ok(Math.max(w[j], w[j + 1], w[j + 2]) <= 16);
    assert.equal(w[j + 4] + w[j + 5] + w[j + 6], 255);
    // No isolated hand muscle should be left behind as an arm swings.
    const base = (j / 8) * 12,
      x = l.vertices[base],
      y = l.vertices[base + 1];
    if (Math.abs(x) > 0.204 && y > 0.69 && y < 1.04) {
      const joint = x < 0 ? 8 : 14;
      assert.ok([0, 1, 2].some((k) => w[j + k] === joint && w[j + k + 4] > 30));
    }
  }
}

const { Walkway: W, WalkwayMotion: O } = globalThis.HWMStudio;
assert.deepEqual(O.forceScreen, { incomplete: 251, accepted: 127, excluded: 41, markers: 18, static: 15 });
assert.deepEqual(
  O.speeds.map((g) => [g.motion.n, g.motion.strides, g.emg.n, g.belt.n, g.belt.strides]),
  [
    [46, 215, 46, 31, 82],
    [40, 163, 40, 22, 45],
    [46, 205, 46, 21, 53],
  ],
);
assert.deepEqual(O.pacedScreen, { incomplete: 152, accepted: 53, markers: 8, static: 9 });
assert.deepEqual(O.speeds.map((g) => g.condition), ['C4', 'C5', 'C3']);
assert.equal(W.checks.C3.right.count, 222);
assert.equal(W.checks.natural.right.n, 50);
assert.equal(new Set(R.sites).size, 16);
assert.deepEqual(
  R.channels(O.speeds[0].emg.sites).map((p) => p.key),
  O.speeds[0].emg.sites,
);
for (const g of O.speeds) {
  const f = R.frame(g, 35.25),
    signal = f.signal;
  assert.equal(signal.length, 16);
  for (const [i, key] of R.sites.entries()) {
    const j = g.emg.sites.indexOf(key);
    if (j < 0) assert.equal(signal[i], -1);
    else {
      assert.ok(ranges.get(key).bounds.center[0] < 0);
      eq(signal[i], R.at(g.emg.amplitude.center[j], 35.25) / 100);
    }
  }
  assert.equal(R.frame(g, g.motion.leftOn - 0.1).markers[1].stance, false);
  assert.equal(R.frame(g, g.motion.leftOn + 0.1).markers[1].stance, true);
  assert.equal(R.frame(g, g.motion.stance + 0.1).markers[0].stance, false);
  const { force, anterior, lateral } = g.belt;
  const load = sum(force.center.flat()) / 100;
  assert.ok(95 < load && load < 105);
  assert.ok(Math.abs(sum(anterior.center.flat())) / 100 < 1);
  for (const s of [0, 1]) {
    const i = 50 * s;
    assert.ok(anterior.center[s][i + 10] < -5);
    assert.ok(anterior.center[s][i + 47] > 5);
    assert.ok((s ? -1 : 1) * sum(lateral.center[s]) > 0);
  }
  const frames = R.compile(g);
  for (const [axis, key] of [
    [1, 'vertical'],
    [2, 'advance'],
  ]) {
    const hip = frames.map((f) => 500 * (f.markers[0].hip[axis] + f.markers[1].hip[axis]));
    const center = sum(hip) / hip.length;
    const rmse = Math.sqrt(sum(hip.map((u, i) => (u - center - g.motion.pose[key][i]) ** 2)) / hip.length);
    assert.ok(rmse < 5);
    for (const [i, v] of hip.entries()) assert.ok(Math.abs(v - hip[(i + 1) % 100]) < 4);
  }
}

for (const g of [...G.speeds, ...O.speeds]) {
  const overground = !!g.condition;
  for (const [band, n] of [
    [g.motion.angles, 6],
    [g.emg.amplitude, overground ? 8 : 12],
    [g.belt.force, 2],
    ...(overground
      ? [
          [g.belt.anterior, 2],
          [g.belt.lateral, 2],
        ]
      : []),
  ]) {
    assert.equal(band.center.length, n);
    for (const [i, line] of band.center.entries()) {
      assert.equal(line.length, 100);
      line.forEach((v, k) => {
        assert.ok(Number.isFinite(v));
        assert.ok(band.q1[i][k] <= band.q3[i][k]);
      });
    }
  }
  const poses = R.compile(g);
  const start = R.frame(g, 0);
  assert.deepEqual(start, R.frame(g, 100));
  assert.deepEqual(R.frame(g, -0.5), R.frame(g, 99.5));
  for (const side of [0, 1]) {
    const angles = g.motion.angles.center[1 + 3 * side];
    const differences = poses.map(({ markers }, i) => {
      const { hip, knee, ankle, contact, stance } = markers[side];
      const upper = sub(knee, hip),
        lower = sub(ankle, knee);
      eq(len(upper), len(sub(R.lengths.hip, R.lengths.knee)));
      eq(len(lower), len(sub(R.lengths.ankle, R.lengths.knee)));
      if (stance) eq(contact[1], 0, 1e-5);
      assert.ok(len(sub(poses[(i + 1) % 100].markers[side].ankle, ankle)) < 0.03);
      const angle = (Math.acos(dot(upper, lower) / len(upper) / len(lower)) * 180) / Math.PI;
      return Math.abs(angle - angles[i]);
    });
    assert.ok(sum(differences) / differences.length < (overground ? 0.95 : 0.7));
    assert.ok(Math.max(...differences) < (overground ? 5.5 : 3));
  }
  // Include times between keyframes. Inspect actual skin vertices,
  // independently of the contact proxy used by the pose solver.
  for (let p = 0; p < 100; p += 0.25) {
    const f = R.frame(g, p);
    const skin = R.deform(layers[0], f).vertices;
    const min = [Infinity, Infinity],
      inner = [Infinity, Infinity];
    for (let k = 0; k < skin.length; k += 12) {
      const side = snapshot[k] < 0 ? 0 : 1;
      if (overground && snapshot[k + 1] < 0.08) inner[side] = Math.min(inner[side], (side ? 1 : -1) * skin[k]);
      min[side] = Math.min(min[side], skin[k + 1]);
    }
    if (overground) assert.ok(sum(inner) > 0.01);
    for (const [side, m] of f.markers.entries()) {
      assert.ok(min[side] > -0.00015);
      if (m.stance) assert.ok(min[side] < 0.0015);
    }
    assert.ok(Math.min(...min) < 0.00005);
    for (let j = 0; j < f.bones.length; j += 8) eq(len(f.bones.subarray(j, j + 4)), 1);
  }
}

// Compare anchor transforms with the scalar renderer, check intact
// long bones, and guard against a skin triangle bridging opposite limbs.
for (const group of [G.speeds[2], O.speeds[1]])
  for (const p of [0, 14.25, 32, 44, 50, 64, 84, 94]) {
    const f = R.frame(group, p);
    const muscle = R.deform(layers[1], f).vertices;
    for (const [i, part] of R.channels(R.sites).entries()) {
      const anchor = R.landmark(i, f);
      let nearest = Infinity;
      for (let j = part.layerVertex; j < part.layerVertex + part.n; j++)
        nearest = Math.min(nearest, len(sub(at(muscle, j), anchor)));
      assert.ok(nearest < 1e-6);
      const index = (group.emg.sites || R.parts).indexOf(part.key);
      eq(f.signal[i], index < 0 ? -1 : R.at(group.emg.amplitude.center[index], p) / 100);
    }
    const bones = R.deform(layers[2], f).vertices;
    for (const part of ranges.values()) {
      if (part.layer !== 2 || !/ (humerus|femur|tibia|fibula)$/i.test(part.name)) continue;
      const i = part.layerVertex;
      for (let j = i + 1; j < i + part.n; j += 41) eq(distance(bones, i, j), distance(layers[2].vertices, i, j));
    }
    for (const l of [layers[0], layers[1], layers[7]]) {
      const moved = R.deform(l, f).vertices,
        tri = l.indices;
      for (let j = 0; j < tri.length; j++) {
        const a = tri[j],
          b = tri[j % 3 === 2 ? j - 2 : j + 1];
        const orig = distance(l.vertices, a, b),
          now = distance(moved, a, b);
        assert.ok(now <= 2 * orig + 0.004);
      }
    }
  }
assert.deepEqual(layers[0].vertices, snapshot);

const { Dynamics: D, WorldStride: Stride } = globalThis.HWMStudio;
const run = D.plan(
  {},
  [
    D.makeEvent('walk', 4, { amount: 4, duration: 5 }),
    D.makeEvent('walk', 9, { amount: 2.4, duration: 5 }),
    D.makeEvent('walk', 14, { amount: 5.5, duration: 5, grade: 2 }),
  ],
  30,
);
assert.equal(Stride.sample(run, 4), null);
const item = Stride.sample(run, 5);
assert.equal(item.speed, 4);
assert.equal(item.group.speed, 4.158);
assert.equal(Stride.sample(run, 9).group, item.group);
assert.equal(Stride.sample(run, 10).group.speed, 2.7);
assert.equal(Stride.sample(run, 15), null);
assert.equal(Stride.sample(run, 20), null);
eq(item.cadence, run.data.stepRate[5]);
eq(Stride.advance(90, item, 60 / item.cadence), 40);
eq(Stride.advance(90, item, 120 / item.cadence), 90);
assert.equal(Stride.makePose(null, 50), null);
for (const percent of [0, 34.5, 79]) {
  const p = Stride.makePose(item, percent);
  assert.equal(p.activity, false);
  const target = [0.015, 1.72, 0.031];
  for (const i of [1, 2]) {
    const mapped = R.point(p.bones.subarray(i * 8, i * 8 + 8), target);
    for (const j of i === 2 ? [0, 1, 2] : [3]) {
      const row = p.coordinates.subarray(4 * j, 4 * j + 4);
      eq(dot(row, [...mapped, 1]), target[j === 3 ? 1 : j]);
    }
  }
  const muscle = Array.from(ranges.values()).find((v) => v.key === 'FJ1439');
  const anchored = R.anchor(muscle, p);
  const tibia = R.deform(layers[muscle.layer], p).vertices;
  const i = muscle.layerVertex;
  const v = layers[muscle.layer].vertices;
  assert.equal(tibia[12 * i + 9], v[12 * i + 9]);
  // Use an actual vertex as the target and compare CPU skinning with pin placement.
  const pinned = R.anchor({ ...muscle, bounds: { center: at(v, i) } }, p);
  eq(len(sub(pinned, at(tibia, i))), 0);
  assert.ok(len(sub(anchored, muscle.bounds.center)) > 0.005);
  for (const kind of [6, 7]) {
    const layer = layers[kind - 1],
      source = layer.vertices;
    const moved = R.deform(layer, p, 0.77, 0.64).vertices;
    const weights = R.bind(layer);
    let checked = 0;
    for (let j = 0; j < source.length / 12; j += 13) {
      if (source[12 * j + 10] >> 12 !== kind || weights[j * 8 + 1] !== 1 || weights[j * 8 + 5] !== 255) continue;
      const local = [];
      Body.pose(...at(source, j), kind, 0.77, 0.64, local);
      const expected = R.point(p.bones.subarray(8, 16), local.slice(0, 3));
      eq(len(sub(expected, at(moved, j))), 0);
      checked++;
    }
    assert.ok(checked > 20, 'trunk samples ' + kind + ': ' + checked);
  }
}

// Ground marks are tied to the same pose even after jumping backwards.
const F = globalThis.HWMStudio.Footing;
const baseGround = F.pads(null);
assert.equal(baseGround.feet[0].heel[0], -baseGround.feet[1].heel[0]);
assert.ok(baseGround.feet.every((p) => p.stance));
assert.deepEqual(F.routes(null), []);
assert.ok(Body.frame(F.home(), 640, 480).m[5] > 0);
for (const phase of [0, 0.1, 12.5, 33, 81.37, 99.9999]) {
  const a = Stride.makePose(item, phase);
  const { feet } = F.pads(a);
  const trails = F.routes(a);
  for (const [j, p] of feet.entries()) {
    assert.equal(p.stance, a.markers[j].stance);
    // The joint marker interpolates linearly. The skin uses rigid transforms.
    p.ankle.forEach((v, i) => eq(v, a.markers[j].ankle[i], 0.0003));
    const norm = (feet) => Math.hypot(...feet.ball.map((q, i) => q - feet.ankle[i]));
    eq(norm(p), norm(baseGround.feet[j]));
    assert.deepEqual(trails[j].at(-1), a.markers[j].ankle);
    assert.ok(trails[j].flat().every(Number.isFinite));
  }
  const ticks = F.divisions(a.track);
  const looped = F.divisions({ ...a.track, phase: phase + 100 });
  assert.equal(ticks.length, looped.length);
  ticks.forEach((x, i) => eq(x, looped[i]));
  const f = Body.frame(F.home(), 355, 420);
  let calls = 0;
  const draw = (...numbers) => {
    assert.ok(numbers.every(Number.isFinite));
    calls++;
  };
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    lineTo: draw,
    moveTo: draw,
    stroke() {},
    transform: draw,
    translate: draw,
    scale: draw,
    rotate: draw,
    fillRect: draw,
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  F.panel(ctx, f, a);
  assert.ok(calls > 30);
}
