'use strict';
// Local gaze, interaction clearances and the framing of the apartment camera.
const assert = require('node:assert/strict');
for (const mod of `math food_data foods dynamics session home_day home_map home_mesh home_room
walkway_motion home_footsteps home_gait home_sneaker pedal_data pedal_model home_pedal chair_motion home_chair
home_cup home_serving home_noodles home_kitchen home_tray home_jaw home_avatar home_reach home_wash home_dishes home_actor
home_breath home_player home_follow home_render home_section`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeMesh: G,
  HomeJaw: Jaw,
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
// The eyelid tapers into both corners. A bite can move the oral
// fissure, but must leave each folded ear and the hairline in place.
function localHead(coarse, distant, close = 0, jaw = null) {
  const m = G.create(undefined, coarse);
  m.part(4, () => V.head(m, false, 0, close, undefined, distant, jaw));
  return m.patches;
}
function seam({ points, nx, ny }) {
  for (let j = 0; j <= ny; j++) {
    const a = 6 * j * (nx + 1);
    for (let i = 0; i < 6; i++) near(points[a + i], points[a + i + 6 * nx], 1e-6);
  }
}
// Both wrapped ends meet at the nuchal groove. Verify the curve
// through the collar, notch and occipital junction at all four LODs.
for (const coarse of [false, true])
  for (const distant of [false, true]) {
    const m = G.create(undefined, coarse);
    m.part(4, () => V.neck(m, distant));
    const neck = m.patches.find((p) => p.region === 6);
    seam(neck);
    const z = (u, v) =>
      neck.points[6 * ((neck.nx + 1) * Math.round(neck.ny * v) + Math.round(neck.nx * u)) + 2];
    const top = z(0, 0.865),
      notch = z(0, 0.625),
      collar = z(0, 0.25);
    assert(collar > notch + 0.01 && top > notch + 0.003);
    for (let i = 0; i < neck.points.length; i += 6)
      near(Math.hypot(...neck.points.slice(i + 3, i + 6)), 1, 1e-5);
  }
const triangles = (parts) => parts.reduce((n, p) => n + 2 * p.nx * p.ny, 0);
const ears = (parts) => parts.filter((p) => p.m === G.Mat.skin && p.region === 8);
const hair = (parts) => parts.filter((p) => p.m === G.Mat.hair);
// The shaded tangent should follow its own posed ribbon even when the
// adjacent pixel is skin. Decode the packed lanes at all four resolutions.
function checkComb(patches) {
  const { vertices } = G.arrays(patches);
  let at = 0;
  for (const { nx, ny, region, color } of patches) {
    const row = (nx + 1) * 13;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++, at += 13) {
        const lo = j ? at - row : at;
        const hi = j < ny ? at + row : at;
        const dx = vertices[hi] - vertices[lo];
        const dy = vertices[hi + 1] - vertices[lo + 1];
        const dz = vertices[hi + 2] - vertices[lo + 2];
        const len = Math.hypot(dx, dy, dz);
        assert(len > 1e-8);
        near(2 * vertices[at + 6] - 1, dx / len);
        near(2 * vertices[at + 7] - 1, dy / len);
        near(2 * vertices[at + 8] - 1, dz / len);
        near(vertices[at + 11], 2 * (region || 0) + i / nx);
        const v = vertices[at + 12];
        const index = Math.floor(v / 2 + 0.125);
        assert.equal(index, color >> 16);
        near(v - 2 * index, j / ny, 0.00001);
      }
    }
  }
  assert.equal(at, vertices.length);
}
const lips = (parts) => parts.find((p) => p.m === G.Mat.skin && p.region === 7);
for (const coarse of [false, true]) {
  const nearHead = localHead(coarse, false);
  const wide = localHead(coarse, true);
  assert(triangles(wide) < 0.24 * triangles(nearHead));
  assert(wide.every((p) => !p.portrait));
  assert(hair(nearHead).some((p) => p.region === 1));
  assert(hair(wide).every((p) => p.region !== 1));
  assert(hair(wide).some((p) => p.region === 2));
  assert(hair(wide).some((p) => p.region === 3));
  assert.deepEqual(offsets(wide), offsets(nearHead));
  for (const [distant, parts] of [
    [true, wide],
    [false, nearHead],
  ]) {
    checkComb(hair(parts));
    const bite = localHead(coarse, distant, 0, Jaw.cycle(0.4));
    assert.equal(ears(parts).length, 2);
    for (const e of ears(parts)) seam(e);
    seam(hair(parts).find((p) => !p.region));
    assert.deepEqual(ears(parts), ears(bite));
    assert.deepEqual(hair(parts), hair(bite));
    assert.notDeepEqual(lips(parts).points, lips(bite).points);
    for (const blink of [0, 0.5, 1]) {
      const head = localHead(coarse, distant, blink);
      const layers = (region) => head.filter((p) => p.m === G.Mat.skin && p.region === region);
      assert.equal(layers(9).length, blink === 1 ? 0 : 2);
      for (const region of [4, 5]) {
        assert.equal(layers(region).length, 2);
        for (const { nx, ny, points } of layers(region)) {
          const thickness = (i) => Math.abs(points[1 + 6 * i] - points[1 + 6 * (i + ny * (nx + 1))]);
          assert(thickness(0) < 0.0004 && thickness(nx) < 0.0004);
          assert(thickness(Math.round(nx / 2)) > 0.004);
        }
      }
    }
  }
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
  checkComb(hair(turned));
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
// Compare the two edges of the opening in the undeformed head frame.
// During a blink they should follow the globe even in a downward glance.
// Sample common columns of the 27-column iris and the 36-column lids.
for (const aim of [center, [0.037, -0.42, -0.45]]) {
  for (const close of [0, 0.5, 11 / 12, 1]) {
    const m = G.create();
    m.part(4, () => V.head(m, false, 0, close, aim));
    for (const k of [-1, 1]) {
      const lid = (r) => m.patches.find((p) => p.m === G.Mat.skin && p.region === r && p.points[0] * k > 0);
      const upper = lid(4),
        lower = lid(5);
      const eye = irises(m.patches).find((p) => p.eye === k);
      const point = (p, col, row) => {
        const j = 6 * (row * (p.nx + 1) + (col * p.nx) / 9);
        return p.points.subarray(j, j + 3);
      };
      for (let col = 0; col <= 9; col++) {
        const top = point(upper, col, 0),
          bottom = point(lower, col, lower.ny);
        if (close === 1) {
          for (let i = 0; i < 3; i++) near(top[i], bottom[i], 0.00006);
          continue;
        }
        const high = point(eye, col, eye.ny),
          low = point(eye, col, 0);
        assert(top[1] >= bottom[1]);
        for (const i of [0, 1]) {
          near(top[i], high[i]);
          near(bottom[i], low[i]);
        }
        // The soft margins sit just above the globe.
        assert(high[2] >= top[2] && high[2] - top[2] < 0.00025);
        assert(low[2] >= bottom[2] && low[2] - bottom[2] < 0.00021);
      }
      if (close === 0 && aim === center) {
        const row = 6 * Math.round(eye.ny / 2) * (eye.nx + 1);
        const at = (i, axis) => eye.points[row + 6 * i + axis];
        let front = 0;
        for (let i = 1; i <= eye.nx; i++) if (at(i, 2) < at(front, 2)) front = i;
        near(at(front, 0), k * 0.0313, 0.0006);
        // Normals point outward on either side. A flat or laterally
        // tilted surface would move the glint in only one direction.
        assert(at(front, 5) < -0.98);
        assert(k * at(8, 3) < -0.44 && k * at(19, 3) > 0.44);
      }
    }
  }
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
    const headFrame = new Float32Array(16);
    const full = A.build({ ...state, plan: true, detail: true, headFrame });
    // GLSL projects the lid back onto the face chart using the transpose.
    // Check that this really is an orthonormal, rigid frame.
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j <= i; j++) {
        let dot = 0;
        for (let d = 0; d < 3; d++) dot += headFrame[i * 4 + d] * headFrame[j * 4 + d];
        near(dot, +(i === j));
      }
    }
    near(headFrame[15], 1);
    const point = A.airway(state);
    for (let i = 0; i < 3; i++) {
      const world = headFrame[12 + i] + A.nose.reduce((v, n, j) => v + n * headFrame[4 * j + i], 0);
      near(point[i], world, 5e-7);
    }
    for (const { points, eye } of irises(full)) {
      let x = 0;
      for (let i = 0; i < 3; i++) x += (points[i] - headFrame[12 + i]) * headFrame[i];
      near(x, eye * 0.01738);
    }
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

// Project the actual deformed mesh in the local head frame. The jaw
// changes X as well as Y, so a face ring no longer has a single height.
// Index the triangles in 4 mm tiles before sampling the nearest surface.
// Contact with the separate vermilion surfaces is intentional.
function foreheadToChin(jaw) {
  const m = G.create();
  m.part(4, () => V.head(m, false, jaw.parted, 0, center, false, jaw));
  const { points: v, nx, ny } = m.patches.find((p) => p.m === G.Mat.face);
  const tile = new Map();
  function add(i, j, k) {
    if (v[i + 2] > 0 && v[j + 2] > 0 && v[k + 2] > 0) return;
    const x = v[i] * 1000,
      y = v[i + 1] * 1000,
      z = v[i + 2] * 1000;
    const bx = v[j] * 1000,
      by = v[j + 1] * 1000,
      cx = v[k] * 1000,
      cy = v[k + 1] * 1000;
    const ux = bx - x,
      uy = by - y,
      vx = cx - x,
      vy = cy - y;
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-12) return;
    const tri = {
      x,
      y,
      z,
      ax: vy / det,
      ay: -vx / det,
      bx: -uy / det,
      by: ux / det,
      dz: v[j + 2] * 1000 - z,
      ez: v[k + 2] * 1000 - z,
    };
    for (let r = Math.floor(Math.min(y, by, cy) / 4); r <= Math.floor(Math.max(y, by, cy) / 4); r++)
      for (let t = Math.floor(Math.min(x, bx, cx) / 4); t <= Math.floor(Math.max(x, bx, cx) / 4); t++) {
        const cell = 128 * r + t;
        if (!tile.has(cell)) tile.set(cell, []);
        tile.get(cell).push(tri);
      }
  }
  for (let row = 0; row < ny; row++)
    for (let col = 0; col < nx; col++) {
      const i = 6 * (row * (nx + 1) + col),
        k = i + 6 * (nx + 1);
      add(i, i + 6, k);
      add(k, i + 6, k + 6);
    }
  return (x, y) => {
    let front = Infinity;
    const bin = tile.get(128 * Math.floor(y / 4) + Math.floor(x / 4));
    if (!bin) return front;
    for (const t of bin) {
      const dx = x - t.x,
        dy = y - t.y;
      const u = dx * t.ax + dy * t.ay,
        w = dx * t.bx + dy * t.by;
      if (u < 0 || w < 0 || u + w > 1) continue;
      front = Math.min(front, t.z + u * t.dz + w * t.ez);
    }
    return front;
  };
}
const [, lipY, lipZ] = V.lipTarget.map((x) => x * 1000);
const box = Serving.plan(D.makeEvent('meal', 0, Food.meal([Food.entry('pie', 12)], 20)));
// Use the same contact frame and grip as HomeActor, including the
// extra neck rotation as fluid leaves a cup. Reuse the fully open
// and closed surfaces across the pause in each reach.
const neutral = foreheadToChin(Jaw.cycle(0));
const steadies = new Map();
function depth(jaw) {
  if (!jaw.gap) return neutral;
  if (jaw.lateral || jaw.gap < 3) return foreheadToChin(jaw);
  const id = jaw.gap;
  if (steadies.has(id)) return steadies.get(id);
  const query = foreheadToChin(jaw);
  if (steadies.size < 8) steadies.set(id, query);
  return query;
}
const sweep = process.argv.includes('--sweep');
function testClearance(cfg, n, extent = 1, cut = false) {
  const name = [cfg.id, cfg.kind, cfg.foods?.[0] || cfg.water || (cut ? 'cut' : '')].join('/');
  let atRest = Infinity,
    fingers = Infinity,
    food = Infinity,
    nose = Infinity;
  for (let k = 0; k <= n; k++) {
    const action = { ...cfg, phase: (extent * k) / n };
    const d = Kitchen.describe(action);
    const lean = A.trunk({ action }, {}, d).lean;
    const pose = A.mealPose(d, lean);
    const frame = G.basis(0, 0, pose.pitch - lean);
    const m = G.create();
    m.group(
      ...G.sub(pose.grip, pose.lips),
      d.turn || 0,
      () => {
        Kitchen.held(m, d);
        if (d.frame) Serving.hand(m, d);
        else V.foodGrip(m, d);
      },
      d.roll || 0,
      d.tilt,
    );
    let faceDepth;
    for (const { points: v, m: material } of m.patches) {
      const hand = material === G.Mat.skin || material === G.Mat.nail;
      for (let i = 0; i < v.length; i += 6) {
        const x = 1000 * v[i];
        const z = 1000 * (v[i + 1] * frame[2][1] + v[i + 2] * frame[2][2]) + lipZ;
        if (z < -134 || Math.abs(x) > 87) continue;
        const y = 1000 * (v[i + 1] * frame[1][1] + v[i + 2] * frame[1][2]) + lipY;
        if (y < -137 || y > 115) continue;
        faceDepth ??= depth(Jaw.pose(d));
        const gap = faceDepth(x, y) - z;
        if (hand) {
          if (cut) atRest = Math.min(atRest, neutral(x, y) - z);
          fingers = Math.min(gap, fingers);
        } else {
          food = Math.min(gap, food);
          if (Math.abs(x) < 23 && y > -45) nose = Math.min(gap, nose);
        }
      }
    }
  }
  const info = [name, ...[food, fingers, nose, atRest].map((v) => v.toFixed(3))].join(' ');
  if (sweep) console.log(info);
  // Check the posed skin as well as the original neutral clearances.
  // The chin moves away from the pinching hand as the jaw opens.
  if (cut) {
    assert(atRest > 3 && atRest < 10, info);
    assert(fingers > atRest && fingers < 13, info);
    assert(food < 3 && nose < 10, info);
  }
  assert(fingers > 2 && food > 0.5 && nose > 2, info);
  if (!cfg.plate?.portions) assert(food < 8, info);
}
testClearance({ id: 'table', kind: 'meal', plate: box, served: true }, 240, 3 / box.bites, true);
const soup = Serving.plan(D.makeEvent('meal', 0, Food.meal([Food.entry('ramyeon')], 20)));
testClearance({ id: 'table', kind: 'meal', plate: soup, served: true }, sweep ? 240 : 20, 1 / soup.portions);
for (const water of [10, 300, 445]) testClearance({ id: 'sink', kind: 'water', water }, sweep ? 240 : 32);
for (const id of ['table', 'fridge']) {
  for (const food of [...Food.labels, 'coffee']) {
    testClearance({ id, kind: food === 'coffee' ? food : 'meal', foods: [food] }, sweep ? 120 : 10);
  }
}
