'use strict';
// Local gaze, interaction clearances and the framing of the apartment camera.
const assert = require('node:assert/strict');
for (const mod of `math food_data foods dynamics session home_day home_map home_mesh home_room
walkway_motion home_footsteps home_gait home_sneaker pedal_data pedal_model home_pedal chair_motion home_chair
home_cup home_serving home_kitchen home_tray home_avatar home_reach home_wash home_dishes home_actor
home_breath home_player home_follow home_render home_section`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeMesh: G,
  HomeAvatar: V,
  HomeActor: A,
  HomeBreath: B,
  HomePlayer: U,
  HomeRoom: R,
  HomeRender: C,
  HomeFollow: F,
  HomeMap: M,
  HomeReach: Reach,
  HomeServing: Serving,
  HomeKitchen: Kitchen,
  Dynamics: D,
  Foods: Food,
} = globalThis.HWMStudio;
const near = (a, b, tol = 1e-6) => assert(Math.abs(a - b) < tol, `${a} vs ${b}`);
const irises = (parts) => parts.filter((p) => p.m === G.Mat.iris);
function offsets(parts) {
  return irises(parts).map(({ color, eye }) => [
    (eye * ((color >> 16) - 128)) / 16,
    (((color >> 8) & 255) - 128) / 16,
  ]);
}
function mesh(target, shutter = 0, coarse = false, asleep = false, spin = 0) {
  const m = G.create(undefined, coarse);
  m.part(4, () => m.group(1, 2, 3, spin, () => V.head(m, asleep, 0, shutter, target), spin / 5, spin / 4));
  return m.patches;
}
const rig = F.create(R.build());
const actions = [
  null,
  { id: 'table', kind: 'meal', foods: ['pie'] },
  { id: 'table', kind: 'coffee' },
  { id: 'sink', kind: 'water', water: 300 },
  { id: 'sink', kind: 'dishes' },
  { id: 'basin', kind: 'wash' },
  { id: 'bike', kind: 'ergometer', rpm: 72 },
  { id: 'desk', kind: 'stress' },
  { id: 'bed', kind: 'rest' },
  { id: 'bed', kind: 'asleep' },
  { id: 'sofa', kind: 'rest', facing: Math.PI / 2 },
  { id: 'window' },
];
function scene(job, q) {
  const action = job?.kind ? { ...job, phase: q } : null;
  return {
    ...U.initial(),
    p: job ? M.stations[job.id][0] : M.spawn,
    plan: false,
    follow: true,
    portrait: { azimuth: 0, tilt: 0, zoom: 1 },
    heading: job?.id === 'window' ? 0 : -1.163,
    walking: !job && q > 0,
    phase: q * 6.283,
    reach: job?.id === 'window' ? Reach.pose(q * 100) : null,
    motion: { lid: 0, look: [0, 0], volume: 470 },
    action,
  };
}

// Same chart in the head frame however the avatar turns. Both eyes
// converge at an object in front of the nose. The colour bytes carry
// the sign in each eye's local coordinate system.
const center = [0, -0.0015, -0.382];
for (const coarse of [false, true]) {
  const base = mesh(center, 0, coarse);
  const eyes = irises(base);
  for (const patch of eyes) {
    const { points, nx } = patch;
    // In the unrotated head frame the eye centres straddle the point
    // used for the gaze calculation. Compare both corners of each lid.
    const y = 0.5 * (points[1] + points[6 * nx + 1]) - 2;
    const x = 0.5 * (points[0] + points[6 * nx]) - 1;
    near(y, center[1], 0.00032);
    near(Math.abs(x), 0.0313, 0.00006);
  }
  const start = offsets(base);
  near(start[0][0], -start[1][0]);
  near(start[0][1], 0);
  assert(start[0][0] > offsets(mesh([0, -0.0015, -3]))[0][0]);
  const turned = mesh(center, 0, coarse, false, 1.12);
  const skin = (parts) => G.arrays(parts.filter((p) => p.m === G.Mat.face)).vertices;
  const a = skin(base),
    b = skin(turned);
  assert(Math.abs(a[0] - b[0]) > 0.01);
  for (let i = 11; i < a.length; i += 13) {
    near(a[i], b[i]);
    near(a[i + 1], b[i + 1]);
  }
  const uv = (parts) => G.arrays(irises(parts)).vertices;
  const low = uv(mesh([0, -1, -0.45], 0, coarse));
  assert(low.at(-1) < 0.6 && low[12] < 0);
  for (let j = 0; j <= 12; j++) {
    const t = j / 12;
    const parts = mesh([-0.16, 0.05, -0.69], t, coarse);
    assert.equal(irises(parts).length, j === 12 ? 0 : 2);
    if (j !== 12) {
      const grid = uv(parts);
      near(grid.at(-1) - grid[12], 1 - t);
      assert(grid.every(Number.isFinite));
    }
  }
  assert.equal(irises(mesh(center, 0, coarse, true)).length, 0);
  let last = [-5, -5];
  for (let x = -0.6; x < 0.601; x += 0.03) {
    const target = [x, -0.0015, -0.68];
    const glance = offsets(mesh(target, 0, coarse));
    for (const [i, [horizontal, vertical]] of glance.entries()) {
      assert(horizontal >= last[i] && Math.abs(horizontal) < 4.1);
      near(vertical, 0);
      const k = eyes[i].eye;
      near(horizontal, k * V.fixation(k, target)[0], 0.03126);
      last[i] = horizontal;
    }
  }
  assert.deepEqual(offsets(base), start);
  assert.deepEqual(offsets(mesh(center, 0, coarse)), start);
}
assert.deepEqual(B.look(0), [0, 0]);
for (let i = 0; i < 1735; i++) {
  const t = i / 100;
  const here = B.look(t),
    next = B.look(t + 0.01);
  for (let j = 0; j < 2; j++) {
    assert(Math.abs(here[j]) < 0.066);
    near(here[j], B.look(t + 17.35)[j]);
    near(here[j], next[j], 0.021);
  }
}

// An optical orbit must not move the body or change what it is looking at.
for (const job of actions) {
  const path = new Set();
  for (const phase of [0, 0.09, 0.29, 0.53, 0.74, 1]) {
    const state = scene(job, phase);
    const saved = JSON.stringify(state);
    const full = A.build({ ...state, plan: true, detail: true });
    const cheap = A.build({ ...state, plan: true, coarse: true });
    const gaze = offsets(full);
    assert.deepEqual(gaze, offsets(cheap));
    assert.equal(gaze.length, job?.kind === 'asleep' ? 0 : 2);
    path.add(JSON.stringify(gaze));
    const count = (parts) => parts.reduce((sum, p) => sum + 6 * p.nx * p.ny, 0);
    assert(count(cheap) < count(full));
    for (const [w, h, top, bottom] of [
      [1440, 900, 79, 202],
      [320, 568, 111, 221],
      [844, 390, 55, 138],
    ]) {
      const frame = { top, bottom };
      const view = C.camera(w, h, { ...state, portrait: { ...state.portrait, frame } }, rig);
      assert(view.body && view.detail && view.distance > 0.3);
      const pt = view.project(view.pivot);
      near(pt[0], w / 2, 0.01);
      near(pt[1], (top + h - bottom) / 2, 0.01);
      for (const { points } of irises(full)) {
        const j = 6 * Math.floor(points.length / 12);
        const eye = view.project(points.slice(j, j + 3));
        assert(
          eye && eye[0] > 0 && eye[0] < w && eye[1] > top && eye[1] < h - bottom,
          job?.id + ' ' + phase + ' ' + w + ' ' + eye,
        );
      }
    }
    assert.equal(JSON.stringify(state), saved);
  }
  if (['table', 'sink', 'basin', 'window'].includes(job?.id)) assert(path.size >= 3);
}
const waiting = scene(null, 0);
const sample = (look) => offsets(A.build({ ...waiting, plan: true, motion: { ...waiting.motion, look } }));
assert.notDeepEqual(sample(B.look(0)), sample(B.look(2)));
assert.deepEqual(sample(B.look(0)), sample(B.look(17.35)));

// Sample the actual facial surface in millimetres. Interpolate between
// the horizontal rings on either side of a projected hand or cake vertex.
// Contact with the separate vermilion surfaces is intentional.
const face = mesh(center).find((p) => p.m === G.Mat.face);
const rows = [];
for (let j = 0; j <= face.ny; j++) {
  const row = [];
  for (let i = 0; i <= face.nx; i++) {
    const t = 6 * (j * (face.nx + 1) + i);
    row.push(Array.from(face.faceChart.slice(t, t + 3), (v) => 1000 * v));
  }
  rows.push(row);
}
function front(row, x) {
  const sign = x < 0 ? -1 : 1;
  const mid = face.nx / 2;
  for (let i = mid; i > 0 && i < face.nx; i += sign) {
    const [x0, , z0] = row[i],
      [x1, , z1] = row[i + sign];
    if (sign * x1 < sign * x0) break;
    if (sign * x1 >= sign * x) return z0 + ((x - x0) * (z1 - z0)) / (x1 - x0);
  }
  return Infinity;
}
function faceDepth(x, y) {
  const i = rows.findIndex((row) => row[0][1] >= y);
  if (i < 1) return Infinity;
  const a = rows[i - 1],
    b = rows[i];
  const t = (y - a[0][1]) / (b[0][1] - a[0][1]);
  return front(a, x) * (1 - t) + front(b, x) * t;
}
const [, lipY, lipZ] = V.lipTarget.map((x) => x * 1000);
const box = Serving.plan(D.makeEvent('meal', 0, Food.meal([Food.entry('pie', 12)], 20)));
let fingers = Infinity,
  cake = Infinity,
  nose = Infinity;
for (let k = 0; k <= 240; k++) {
  const d = Serving.dish(box, k / (80 * box.bites), true);
  const lean = 0.13 + 0.096 * d.reach,
    pose = A.mealPose(d, lean);
  const frame = G.basis(0, 0, pose.pitch - lean);
  const m = G.create();
  m.group(
    ...G.sub(pose.grip, pose.lips),
    d.turn,
    () => {
      Kitchen.held(m, d);
      Serving.hand(m, d);
    },
    d.roll,
    d.tilt,
  );
  for (const { points: v, m: material } of m.patches) {
    for (let i = 0; i < v.length; i += 6) {
      const x = 1000 * v[i];
      const z = 1000 * (v[i + 1] * frame[2][1] + v[i + 2] * frame[2][2]) + lipZ;
      if (z < -120 || Math.abs(x) > 80) continue;
      const y = 1000 * (v[i + 1] * frame[1][1] + v[i + 2] * frame[1][2]) + lipY;
      if (y < -118 || y > 110) continue;
      const gap = faceDepth(x, y) - z;
      if (material === G.Mat.skin || material === G.Mat.nail) fingers = Math.min(gap, fingers);
      else {
        cake = Math.min(gap, cake);
        if (Math.abs(x) < 23 && y > -45) nose = Math.min(gap, nose);
      }
    }
  }
}

assert(fingers > 3 && fingers < 10);
assert(cake > 0 && cake < 3);
assert(nose > 2 && nose < 10);
