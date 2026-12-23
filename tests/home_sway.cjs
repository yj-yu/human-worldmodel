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
  'sway_tasks',
  'sway_profiles',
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

// Eye and support switches use the same seed, with a fixed forecast model.
const surface = require('../tools/evidence/sway_surface_fit.json');
assert.throws(() => Q.clip(0, 'XX'), /Unknown stance condition/);
assert.throws(() => Q.oscillators(1, 'constructor'), /Unknown stance condition/);
const velocities = [];
for (const c of ['OR', 'CR', 'OF', 'CF']) {
  const info = surface.conditions[c];
  const trial = Q.clip(0, c);
  const pad = c[1] === 'F' ? 0.051 : 0;
  const expected = Q.oscillators(3626, c);
  let path = 0;
  for (let i = 0; i < 1200; i++) {
    const pos = trial.point(i);
    if (i) {
      const prev = trial.point(i - 1);
      path += Math.hypot(pos[4] - prev[4], pos[5] - prev[5]);
    }
    assert.deepEqual(Q.limited(expected(i / 20)), pos);
    const pose = { ...Q.pose(i / 20, pos), condition: c, pad };
    const scene = {
      ...init,
      sway: pose,
      detail: true,
      motion: { volume: 0.3, lid: c[0] === 'C' ? 1 : 0, look: [0, 0] },
    };
    const body = A.floorPose(scene);
    const locations = A.soles(body);
    for (let j = 0; j < locations.length; j++)
      assert(Math.abs(locations[j] - shoes[j] - (j % 3 === 2 ? pad : 0)) < 1e-6);
    for (const f of body.feet) {
      assert(Math.abs(distance(f.hip, f.knee) - G.thigh) < 1e-9);
      assert(Math.abs(distance(f.knee, f.ankle) - G.shin) < 1e-9);
    }
    if (i % 14 === 0) {
      const previous = i - 5;
      const preds = Q.forecast((l) => trial.point(previous - l));
      assert.deepEqual(preds.joint, trial.read(i).joint);
      assert.deepEqual(preds.separate, trial.read(i).separate);
    }
    if (i === 135) {
      for (const coarse of [true, false]) {
        const parts = A.build({ ...scene, coarse });
        const pads = parts.filter((x) => x.m === M.Mat.rug);
        assert.equal(pads.length, pad ? 12 : 0);
        const eyes = parts.some((x) => x.m === M.Mat.iris);
        assert.equal(eyes, c[0] === 'O');
        if (pad) {
          const y = [];
          for (const piece of pads) {
            assert.equal(piece.layer, 4);
            for (let j = 0; j < piece.points.length; j += 6) {
              y.push(piece.points[j + 1]);
              assert(Math.abs(Math.hypot(...piece.points.slice(j + 3, j + 6)) - 1) < 1e-6);
            }
          }
          const floor = plain.feet[0].floor;
          assert(Math.abs(Math.min(...y) - floor) < 1e-6);
          assert(Math.abs(Math.max(...y) - floor - 0.06) < 1e-6);
          assert(y.some((h) => Math.abs(h - floor - 0.051) < 1e-6));
        }
      }
    }
  }
  const stats = trial.summary();
  assert(Math.abs(stats.headSpeed - (path * 20) / 1199) < 1e-8);
  assert.equal(stats.observed, info.mean_speed_mm_s[2]);
  assert.equal(stats.people, info.people);
  velocities.push(stats.headSpeed);
  if (c === 'OR') assert.equal(trial.csv(), clip.csv());
}
assert.deepEqual(
  velocities.map((x) => x.toFixed(1)),
  ['6.6', '7.4', '14.7', '19.8'],
);
console.log('head speeds (mm/s)', velocities);

// A changed reference reuses the very same phase draw. Identical input to
// a given seed must be independent of the order of scrubbing and scaling.
for (const x of [3.9, 11.1, NaN, Infinity, '8']) assert.throws(() => Q.profile(x), RangeError);
for (const s of [-1, 0.1, 4294967296]) assert.throws(() => Q.person(s), RangeError);
assert.throws(() => Q.profile(8, 'other'), RangeError);
assert.deepEqual(Q.person(3627), Q.person(3627));
assert.equal(Q.person(3627).reference, 5.1);
assert.notDeepEqual(Q.person(3627), Q.person(3628));
const user = Q.profile(8);
const alt = Q.profile(8, 'ratio');
assert.equal(user.target.CF.toFixed(6), '22.630961');
assert.equal(alt.target.CF.toFixed(6), '23.425155');
const raw = Q.source(0, 'CF', Q.seed);
assert.throws(() => Q.clip(0, 'OR', user, raw), /Wrong motion cache/);
assert.throws(() => Q.clip(1, 'CF', user, raw), /Wrong motion cache/);
assert.throws(() => Q.clip(0, 'CF', Q.person(3627), raw), /Wrong motion cache/);
const measured = Q.clip(0, 'CF', user, raw);
const first = measured.read(135);
assert.equal(first.errors[0].toFixed(6), '0.571869');
assert.equal(measured.summary().headSpeed.toFixed(6), '21.768985');
assert.equal(Q.clip(0, 'CF', alt, raw).summary().headSpeed.toFixed(6), '22.532853');
assert.equal(Q.clip(0, 'CF', null, raw).summary().headSpeed, velocities[3]);
assert.deepEqual(first, measured.read(135));
assert.deepEqual(first, Q.clip(0, 'CF', user, raw).read(135));
const extended = measured.csv().trim().split('\r\n');
assert.equal(extended.length, 1202);
for (const line of extended) assert.equal(line.split(',').length, 21);
assert.deepEqual(extended[136].split(',').slice(14, 20), [
  'CF',
  'regression',
  '3626',
  '8',
  '22.630961',
  '21.768985',
]);
for (const ref of [4, 11]) {
  for (const mode of ['regression', 'ratio', 'sample']) {
    const m = Q.profile(ref, mode);
    const trial = Q.clip(0, 'CF', m, raw);
    for (let j = 0; j <= 1200; j += 3) {
      const pos = trial.point(j);
      assert.deepEqual(pos, Q.limited(raw.read(j).map((x) => x * m.scale.CF)));
      const sway = { ...Q.pose(j / 20, pos), pad: 0.051, condition: 'CF' };
      const body = A.floorPose({ ...init, sway });
      const locations = A.soles(body);
      for (let q = 0; q < locations.length; q++)
        assert(Math.abs(locations[q] - shoes[q] - (q % 3 === 2 ? 0.051 : 0)) < 1e-6);
      for (const f of body.feet) {
        assert(Math.abs(distance(f.hip, f.knee) - G.thigh) < 1e-9);
        assert(Math.abs(distance(f.knee, f.ankle) - G.shin) < 1e-9);
      }
    }
  }
}
