/* CPU check of the released spectrum, anatomical pivots and meshes. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const folder = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
globalThis.HWMStudio = {};
for (const name of [
  'math',
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_day',
  'walkway_motion',
  'home_footsteps',
  'home_gait',
  'home_mesh',
  'home_actor',
  'home_avatar',
  'home_kitchen',
  'home_cup',
  'home_sneaker',
  'home_player',
  'home_follow',
  'home_render',
  'home_room',
  'sway_data',
  'home_sway',
])
  require(path.join(folder, 'hwm_' + name + '.js'));
const { HomeGait: G, HomeSway: Q, HomeMesh: M, HomeActor: A, HomePlayer: P } = globalThis.HWMStudio;
const init = { ...P.initial(), heading: 0.37, plan: true };
const plain = A.floorPose(init),
  shoes = A.soles(plain);
const distance = (a, b) => Math.hypot(...M.sub(a, b));
let maxBone = 0,
  maxShift = 0,
  maxNeck = 0;
for (let i = 0; i <= 12000; i++) {
  const time = i / 20;
  const mm = Q.at(time),
    sway = Q.pose(time, mm);
  const body = A.floorPose({ ...init, sway });
  const { torso, bend, turn, lean } = A.trunk({}, body);
  const basis = M.basis(turn, bend, -lean);
  const shoulder = M.add(torso, M.apply([0, 0.45, 0], basis));
  const head = M.add(torso, M.apply(sway.neck.tip, basis));
  const reference = [0, -0.45 * Math.sin(0.035), -0.684 * Math.sin(0.035) - 0.022 * Math.cos(0.035)];
  for (const [i, p] of [torso, shoulder, head].entries()) {
    maxShift = Math.max(
      maxShift,
      Math.abs((reference[i] - p[2]) * 1000 - mm[2 * i]),
      Math.abs(p[0] * 1000 - mm[2 * i + 1]),
    );
  }
  const { base, roll, pitch, tip } = sway.neck;
  const skull = M.add([0, base, 0], M.apply([0, 0.684 - base, -0.022], M.basis(0, roll, pitch)));
  assert(distance(tip, skull) < 1e-9);
  maxNeck = Math.max(maxNeck, Math.hypot(roll, pitch));
  assert.deepEqual(A.soles(body), shoes);
  for (const { hip, knee, ankle } of body.feet) {
    maxBone = Math.max(
      maxBone,
      Math.abs(distance(hip, knee) - G.thigh),
      Math.abs(distance(knee, ankle) - G.shin),
    );
  }
}
assert(maxBone < 1e-10 && maxShift < 1e-7 && maxNeck < 0.15);
console.log({ maxBone, maxShift, maxNeck });

// Build real high and low detail meshes as well as the rig. Test the
// transformed contact capsules, and the fragment-mask coordinate frame
// after all groups have been posed. A lost parent rotation breaks both.
for (const coarse of [true, false]) {
  let points = 0;
  for (let i = 0; i < 17; i++) {
    const occlusion = new Float32Array(96),
      section = {};
    const sway = Q.pose(i * 3.597);
    const scene = { ...init, coarse, detail: true, occlusion, section, sway };
    const records = A.build(scene);
    assert(records.length > 100);
    const total = records.reduce((n, r) => n + r.points.length, 0);
    if (points) assert.equal(total, points);
    points = total;
    for (const patch of records) assert(patch.points.every(Number.isFinite));
    assert(occlusion.every(Number.isFinite));
    assert(section.matrix.every(Number.isFinite));
    const { torso, turn, bend, lean } = A.trunk({}, A.floorPose(scene));
    const world = M.basis(-scene.heading, 0, 0);
    const place = (p) => M.add([init.p[0], 0, init.p[1]], M.apply(p, world));
    const atHead = place(M.add(torso, M.apply(sway.neck.tip, M.basis(turn, bend, -lean))));
    assert(distance(section.matrix.slice(12, 15), place(torso)) < 1e-6);
    const skull = M.basis(0, -bend * 0.79, -lean * 0.54);
    for (const [offset, v] of [
      [8, [0, -0.057, -0.019]],
      [12, [0, 0.047, 0.013]],
    ]) {
      const rotated = M.apply(M.apply(M.apply(v, skull), M.basis(turn, bend, -lean)), world);
      const expected = M.add(atHead, rotated);
      assert(distance(occlusion.slice(offset, offset + 3), expected) < 1e-6);
    }
    for (const [j, f] of A.floorPose(scene).feet.entries()) {
      const index = 8 * (j + 2);
      for (const [offset, v] of [
        [index, f.hip],
        [index + 4, f.knee],
        [index + 68, f.ankle],
      ]) {
        assert(distance(occlusion.slice(offset, offset + 3), place(v)) < 1e-6);
      }
    }
  }
}

// Rearrange the data file's regression independently. The exported
// predictions have to agree for every frame, including negative warm-up.
const fit = require('../tools/evidence/sway_fit.json');
const clip = Q.clip();
assert.deepEqual(clip.point(-37), Q.at(-1.85));
assert.deepEqual(clip.read(213), Q.clip(10).read(13));
assert.equal(Q.horizon / Q.rate, 0.25);
const [header, ...rows] = clip.csv().trimEnd().split('\r\n');
assert.equal(header.split(',').length, 14);
assert.equal(rows.length, 1201);
let sum = [0, 0];
for (const [i, line] of rows.entries()) {
  const row = line.split(',').map(Number);
  assert.equal(row.length, 14);
  assert(row.every(Number.isFinite));
  assert.equal(row[0], i / 20);
  assert.equal(row[1], (i - 5) / 20);
  const delta = (x, y) => assert(Math.abs(x - y) <= 0.00000051);
  clip.point(i).forEach((v, j) => delta(row[2 + j], v));
  const at = i - 5;
  const obs = clip.point(at);
  const shape = fit.lags.flatMap((lag) => obs.map((v, j) => v - clip.point(at - lag)[j]));
  for (const [k, type] of ['joint', 'separate'].entries()) {
    const weights = fit.displacement_weights[5][type];
    for (let d = 0; d < 2; d++) {
      const pred = shape.reduce((v, x, q) => v + x * weights[q][4 + d], obs[4 + d]);
      delta(row[8 + k * 2 + d], pred);
    }
    assert(Math.abs(Math.hypot(row[6] - row[8 + k * 2], row[7] - row[9 + k * 2]) - row[12 + k]) < 2.1e-6);
    sum[k] += row[12 + k] ** 2;
  }
}
console.log(
  'synthetic clip RMS (mm)',
  sum.map((s) => Math.sqrt(s / rows.length)),
);

// Check the shipped, quantized animation in the time domain. Average
// within-clip metrics, never correlate the concatenation of all trials.
// --population reports the larger simulation used in the evidence note.
const population = process.argv.includes('--population') ? 128 : 8;
let limited = 0;
const summaries = Array(10).fill(0);
const cycles = [0, 0, 0, 0, 0, 0];
for (let seed = 3626; seed < 3626 + population; seed++) {
  const run = Q.oscillators(seed),
    n = 1200;
  const first = Array(6).fill(0),
    second = Array(6).fill(0),
    cross = Array(4).fill(0);
  for (let i = 0; i < n; i++) {
    const raw = run(i / fit.rate);
    const y = Q.limited(raw);
    if (raw.some((x, j) => Math.abs(x - y[j]) > 1e-9)) limited++;
    for (let j = 0; j < 6; j++) {
      first[j] += y[j] / n;
      second[j] += y[j] ** 2 / n;
      if (j < 4) cross[j] += (y[j] * y[4 + (j % 2)]) / n;
    }
  }
  const sd = second.map((v, j) => Math.sqrt(v - first[j] ** 2));
  const correlations = cross.map((v, j) => {
    const k = 4 + (j % 2);
    return (v - first[j] * first[k]) / (sd[j] * sd[k]);
  });
  [...sd, ...correlations].forEach((v, j) => (summaries[j] += v / population));
  second.forEach((v, j) => (cycles[j] += v / population));
}
const round = (xs) => xs.map((x) => +x.toFixed(4));
console.log({
  population,
  limited,
  sd: round(summaries.slice(0, 6)),
  correlations: round(summaries.slice(6)),
  rms: round(cycles.map(Math.sqrt)),
});
cycles.forEach((v, j) => assert(Math.abs(Math.sqrt(v) / fit.spectral_sd_mm[j] - 1) < 0.18));
assert(summaries.slice(6).every((v) => v > 0.55 && v < 1));
