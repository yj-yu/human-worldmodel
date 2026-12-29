'use strict';
// Validate registration, UI identity and clocks without a GPU.
const assert = require('node:assert/strict');
for (const mod of `math atlas_data atlas_details skin_model world_data atlas_renderer body pancreas
 food_data foods dynamics session meal_model pathway urinary_data urinary gastric pathway_mesh
 lv_data lv breath_data lung_model home_breath home_cycle home_inside home_map home_mesh home_room home_day home_sun home_air
 walkway_motion home_footsteps home_gait home_sneaker pedal_data pedal_model home_pedal chair_motion home_chair home_uroflow home_bath home_cup home_serving home_kitchen
 home_pantry home_tray home_jaw home_avatar home_reach home_wash home_dishes home_actor home_player
 home_follow home_render home_section home_section_gl home_section_view gait_rig home_limbs`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeMesh: M,
  HomeMap: map,
  HomeFollow: F,
  HomeRoom: R,
  HomeRender: Render,
  HomePlayer: P,
  HomeActor: A,
  HomeSection: Q,
  Body: B,
  HomeSectionView: UI,
  HomeDay: D,
  HomeBreath: L,
  Pathway: flow,
} = globalThis.HWMStudio;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
function equal(a, b) {
  a.forEach((v, i) => near(v, b[i]));
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// Preserve anatomical left and anterior under the actor's convention.
equal(Q.point(I, [0.03, 1, 0.06]), [-0.03, 1 - Q.anchor, -0.06]);
const { layers, groups } = Q.anatomy();
assert.equal(groups.flat().length, 622);
// Cut the real atlas geometry at 65 heights. Its private radial
// coordinates may bend with FJ2563. The same buffer also serves the
// pathway explorer and every other structure must stay unchanged.
{
  const original = layers[1].vertices.slice();
  const gut = Q.esophagus();
  assert.equal(Q.esophagus(), gut);
  assert.equal(gut.id, B.anatomy().ranges.get('FJ2563').id);
  assert.equal(gut.rings.length, 65);
  near(gut.height, 0.27411723);
  near(gut.top, 1.4683125);
  assert(gut.rings.every((pair) => pair.every(Number.isFinite)));
  assert(gut.rings[32][1] < -0.016 && gut.rings.at(-1)[1] > 0.023);
  assert.equal(gut.indices, layers[1].indices);
  assert.notEqual(gut.vertices, layers[1].vertices);
  assert.deepEqual(original, layers[1].vertices);
  let count = 0;
  const v = gut.vertices;
  for (let i = 0; i < v.length; i += 12) {
    const esophagus = v[i + 10] % 4096 === gut.id;
    for (let j = 0; j < 12; j++)
      if (!esophagus || (j !== 6 && j !== 8)) assert.equal(v[i + j], original[i + j]);
    if (!esophagus) continue;
    const u = ((gut.top - v[i + 1]) * 64) / gut.height;
    const k = Math.min(63, Math.floor(u)),
      f = u - k;
    for (let j = 0; j < 2; j++) {
      const axis = (1 - f) * gut.rings[k][j] + f * gut.rings[k + 1][j];
      near(v[i + 2 * j] - v[i + 6 + 2 * j], axis, 1e-8);
    }
    assert(Math.hypot(v[i + 6], v[i + 8]) < 0.017);
    count++;
  }
  assert(count > 1000);
}
assert.equal(new Set(groups.flat()).size, 622);
assert.equal(
  layers.reduce((s, l) => s + l.indices.length / 3, 0),
  336003,
);
// The optional software cache may replay only the two moving kinds.
// Account for every index once, including the alternating ventricular
// and arterial runs within layer seven.
let movingTriangles = 0;
for (const layer of layers) {
  const { vertices, indices } = layer;
  const ranges = Q.motionRanges(layer);
  const visited = new Uint8Array(indices.length);
  for (const [path, runs] of ranges.entries()) {
    for (const [first, length] of runs) {
      assert(length > 0 && length % 3 === 0 && first % 3 === 0);
      for (let i = first; i < first + length; i++) {
        assert(!visited[i]);
        visited[i] = 1;
        const k = Math.floor(vertices[12 * indices[i] + 10] / 4096);
        assert.equal(path, Number(k === 6 || k === 7));
      }
      if (path) movingTriangles += length / 3;
    }
  }
  assert(visited.every(Boolean));
}
assert.equal(movingTriangles, 79554);
const parts = new Set();
for (let mode = 0; mode < Q.sets.length; mode++) {
  const inMode = Q.catalog(mode);
  for (const [i, list] of inMode) {
    const v = layers[i].vertices;
    const ids = new Set();
    for (let k = 10; k < v.length; k += 12) ids.add(v[k] % 4096);
    for (const p of list) {
      assert(ids.has(p.id));
      assert.equal(B.anatomy().byId[p.id], p);
      assert(p.ko && p.name);
      assert(Q.center(mode, p.id).every(Number.isFinite));
      parts.add(p.key);
    }
  }
  for (const eye of [
    [0, 0, -1],
    [0.1, 0.2, 1],
    [1, 0.33, 0.5],
    [-1, 0.49, -1],
  ]) {
    const samples = [0, 1, 25, 50, 90, 100].map((percent) => Q.plane(I, eye, mode, percent)[3]);
    assert(samples.every(Number.isFinite));
    assert(samples.every((x, i) => !i || x < samples[i - 1]));
  }
}
assert.equal(parts.size, 618); // Four upper cervical surfaces are outside the trunk.
const has = (mode, key) => Q.catalog(mode).some(([, rows]) => rows.some((p) => p.key === key));
assert(has(0, 'FJ2428') && has(2, 'FJ2428') && !has(3, 'FJ2428'));
assert(has(1, 'lung-right-upper') && !has(2, 'lung-right-upper'));
assert(has(3, 'FJ2564') && has(4, 'FJ3149') && !has(5, 'FJ2564'));
const portal = groups[7].filter((p) => p.group === 'portal' || p.group.startsWith('hepatic'));
assert(portal.length > 0);
for (const { key } of portal) {
  assert(!has(1, key) && !has(4, key));
  assert.equal(has(0, key), has(2, key));
}
// The aperture must contain the actual projected vertices, not just a
// label or an unposed box. Project through the independent world path.
{
  const {
    Math: { Mat4, Vec3 },
    PathwayMesh: PM,
  } = globalThis.HWMStudio;
  const id = (k) => B.anatomy().ranges.get(k).id;
  assert(has(0, 'FJ2630') && has(3, 'FJ2630'));
  assert.deepEqual(
    groups[4].map((p) => p.key),
    ['FJ2629', 'FJ2630'],
  );
  assert.deepEqual(
    PM.build().bins[4].map((p) => p.key),
    ['FJ2629'],
  );
  assert.deepEqual(UI.request('몸속 췌장 투시창'), { windowPart: 'FJ2629', mode: 3, opening: 100 });
  assert.deepEqual(UI.request('몸속 췌관 투시창 80% 열어줘'), UI.request('REVEAL pancreatic duct 80%'));
  assert.deepEqual(UI.request('reveal FJ3145 20%'), { windowPart: 'FJ3145', mode: 4, opening: 20 });
  for (const text of [
    '췌장 투시창',
    '몸속 췌장 투시창 101%',
    'reveal unknown',
    'reveal pancreas 1.1x',
    '몸속 췌관 투시창 열고 물 한 병 마시기',
    '몸속 FJ2629 투시창 75g',
    'reveal pancreas then walk',
  ]) {
    assert.equal(UI.request(text), null);
  }
  const matrix = Mat4.fromRotationY(1.15);
  matrix[12] = -0.46;
  matrix[13] = 0.84;
  matrix[14] = 2.11;
  const center = Q.point(matrix, [0, Q.anchor + 0.219, 0]);
  function camera(theta, w, h) {
    const axis = M.unit([Math.sin(theta), 0.18, Math.cos(theta)]);
    const eye = M.add(center, M.scale(axis, 1.8));
    const proj = Mat4.perspective(1.32, w / h, 0.02, 6);
    proj[8] = 0.16;
    proj[9] = -0.13;
    return { eye, axis, vp: Mat4.multiply(proj, Mat4.lookAt(eye, center, [0, 1, 0])) };
  }
  const section = { mode: 3, selected: id('FJ2629'), opening: 100, air: 0.5, pump: 0.1, volume: 150 };
  for (const overrides of [
    { opening: 0 },
    { selected: 0 },
    { solo: true },
    { gastric: true },
    { swallow: true },
    { mode: 5 },
    { mode: 2 },
  ]) {
    assert.equal(Q.aperture(matrix, camera(0, 800, 600), { ...section, ...overrides }, 800, 600), null);
  }
  for (const mode of [0, 1, 2, 3, 4]) {
    for (const [, rows] of Q.catalog(mode)) {
      for (const part of rows) {
        const input = { ...section, mode, selected: part.id };
        const q = Q.aperture(matrix, camera(1, 800, 600), input, 800, 600);
        assert(q && [...q.axes, ...q.frame].every(Number.isFinite), part.key);
        assert(q.axes[0] * q.axes[3] - q.axes[1] * q.axes[2] > 0);
      }
    }
  }
  for (const [key, mode, i] of [
    ['FJ2629', 3, 4],
    ['FJ2630', 3, 4],
    ['FJ2428', 1, 7],
    ['lung-right-upper', 1, 8],
    ['FJ3149', 4, 6],
    ['FJ3147', 4, 5],
    ['FJ2564', 0, 1],
  ])
    project(key, mode, i, false);
  function project(key, mode, i, refined) {
    const displayed = Q.anatomy(refined).layers;
    for (const [theta, w, h, m] of [
      [0, 390, 844, 0],
      [1.4, 1280, 610, 0.57],
      [3.5, 720, 835, 1],
    ]) {
      const view = camera(theta, w, h),
        selected = id(key);
      const input = { ...section, selected, mode, refined, pump: m, air: 1 - m, volume: 100 + 415 * m };
      const mask = Q.aperture(matrix, view, input, w, h);
      const { frame, axes: a } = mask;
      const small = Q.aperture(matrix, view, { ...input, opening: 50 }, w, h);
      equal(frame, small.frame);
      equal(
        small.axes,
        a.map((v) => v * 2),
      );
      const full = Q.aperture(matrix, view, input, 2 * w, 2 * h);
      equal(full.frame, frame);
      equal(full.axes, a);
      const layer = i === 6 ? PM.rig.deform(layers[i], PM.pose(input.volume, true)) : displayed[i];
      const v = layer.vertices,
        p = [];
      let max = 0,
        rear = Infinity;
      for (let j = 0; j < v.length; j += 12) {
        if (v[j + 10] % 4096 !== selected) continue;
        B.pose(v[j], v[j + 1], v[j + 2], Math.floor(v[j + 10] / 4096), input.pump, input.air, p);
        if (p[1] < Q.anchor + (i === 7 && mode === 1 ? 0.279 : -0.129) || p[1] > Q.anchor + 0.557) continue;
        const loc = Q.point(matrix, p);
        const ndc = Vec3.transformMat4(loc, view.vp);
        const x = 0.5 * (1 + ndc[0]) - frame[0],
          y = 0.5 * (1 + ndc[1]) - frame[1];
        max = Math.max(max, Math.hypot(x * a[0] + y * a[1], x * a[2] + y * a[3]));
        rear = Math.min(
          rear,
          M.sub(loc, center).reduce((v, d, i) => v + d * view.axis[i], 0),
        );
      }
      assert(max > 0 && max < 0.94, key + ' ' + max);
      near(frame[2], rear - 0.002);
    }
  }
  // Switch resolutions after warming the offset cache. Both views use
  // the same atlas IDs, but the two meshes have different vertex orders.
  async function detail() {
    assert(!Q.detailed());
    assert.equal(Q.anatomy(true), Q.anatomy());
    const [a, b] = await Promise.all([Q.refine(), Q.refine()]);
    assert.equal(a, b);
    assert.equal(Q.anatomy(true), a);
    assert.equal(Q.anatomy().layers, layers);
    assert.equal(a.groups, groups);
    a.layers.forEach((l, i) => assert.equal(l === layers[i], i !== 4));
    const pancreas = globalThis.HWMStudio.Pancreas;
    const source = await pancreas.native();
    const mesh = a.layers[4];
    const [fixed, moving] = Q.motionRanges(mesh);
    assert.deepEqual(moving, []);
    assert.deepEqual(fixed, [[0, mesh.triangles * 3]]);
    let start = 0,
      face = 0;
    for (const original of groups[4]) {
      const p = source.byKey.get(original.key);
      const tag = layers[4].vertices.findIndex((v, i) => i % 12 === 10 && v % 4096 === original.id);
      assert(tag > 0);
      for (let k = 0; k < p.n; k++) {
        const j = (start + k) * 12;
        for (let q = 0; q < 3; q++) {
          near(mesh.vertices[j + q] * 1000, p.v[k * 8 + q] + pancreas.center[q], 0.0001);
          near(mesh.vertices[j + q + 3], p.v[k * 8 + q + 3]);
        }
        equal(
          [7, 9, 10].map((q) => mesh.vertices[j + q]),
          [7, 9, 10].map((q) => layers[4].vertices[tag - 10 + q]),
        );
        const ao = p.v[k * 8 + 6];
        near(mesh.vertices[j + 11], p.key === 'FJ2629' ? 0.52 + 0.48 * ao : ao);
      }
      for (const index of p.faces) assert.equal(mesh.indices[face++], start + index);
      start += p.n;
      const { lo, hi } = a.bounds[4].get(original.id);
      const expected = Q.point(
        I,
        lo.map((x, i) => (x + hi[i]) / 2),
      );
      equal(Q.center(3, original.id, true), expected);
    }
    assert.equal(start, mesh.count);
    assert.equal(face, 3 * mesh.triangles);
    assert(mesh.triangles > layers[4].triangles);
    for (const refined of [true, false, true]) {
      for (const k of ['FJ2629', 'FJ2630']) project(k, 3, 4, refined);
    }
  }
  detail().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
const rig = F.create(R.build());
// Reconstruct the displayed mesh independently of the macro camera.
// Across the roll to the lips, keep every remaining piece in the area
// between the vitals and the replay controls, including on a phone.
{
  const { HomeServing, Dynamics, Foods } = globalThis.HWMStudio;
  const meal = Dynamics.makeEvent('meal', 0, Foods.meal([Foods.entry('pie', 12)], 20));
  const plate = HomeServing.plan(meal);
  const table = A.seat('table', 'meal');
  for (const i of [0, 1, 2, 21, 35])
    for (const t of [0, 0.134, 0.279, 0.37, 0.44, 0.55, 0.591, 0.82, 0.968]) {
      const phase = (i + t) / plate.bites;
      const action = { kind: 'meal', id: 'table', foods: ['pie'], plate, served: true, phase };
      const state = { ...P.initial(), ...table, action, follow: true, plan: true, detail: true };
      const before = JSON.stringify(state);
      const d = HomeServing.dish(plate, phase, true);
      const { grip } = A.mealPose(d, 0.13 + 0.096 * d.reach);
      const cake = M.create();
      cake.group(
        grip[0] + table.p[0],
        grip[1] + 0.617,
        grip[2] + table.p[1],
        d.turn,
        () => HomeServing.solid(cake, d.cut),
        d.roll,
        d.tilt,
      );
      for (const [w, h, top, bottom, left] of [
        [1280, 762, 76, 240, 0],
        [320, 568, 117, 211, 0],
        [568, 320, 51, 123, 156],
      ]) {
        const portrait = { snack: true, zoom: 1, azimuth: 0, tilt: 0, frame: { top, bottom, left } };
        const v = Render.camera(w, h, { ...state, plan: false, portrait }, rig);
        assert(v.body && v.detail && Number.isFinite(v.fov));
        const center = v.project(v.target);
        near(center[0], (w + left) / 2, 0.06);
        near(center[1], (h + top - bottom) / 2, 0.06);
        if (d.frame.fraction <= 0) continue;
        for (const p of cake.patches)
          for (let j = 0; j < p.points.length; j += 18) {
            const point = v.project(p.points.slice(j, j + 3));
            assert(
              point && point[0] >= left && point[0] <= w && point[1] >= top && point[1] <= h - bottom,
              JSON.stringify([w, h, i, t, point]),
            );
          }
      }
      assert.equal(JSON.stringify(state), before);
    }
  rig.reset();
}

const X = globalThis.HWMStudio.HomeLimbs;
const added = new Set();
for (const layer of [12, 13, 14, 15]) {
  const { mesh, groups } = X.entries(layer);
  assert(mesh.indices.every((i) => i < mesh.vertices.length / 12));
  const [left, right] = [1, 2].map((k) => X.indices(layer, k));
  assert.equal(right[0], left[1]);
  assert.equal(right[0] + right[1], mesh.indices.length);
  for (const part of groups) {
    assert(!parts.has(part.key) && !added.has(part.key));
    added.add(part.key);
    assert.equal(B.anatomy().byId[part.id], part);
    assert.equal(layer, X.classify(part));
  }
  for (const [i, [start, len]] of [left, right].entries()) {
    const v = mesh.vertices;
    for (const n of mesh.indices.subarray(start, start + len)) {
      const j = 12 * n,
        part = B.anatomy().byId[v[j + 10] % 4096];
      assert.equal(/left/i.test(part.name), i === 0);
      assert.equal(/right/i.test(part.name), i === 1);
      assert(v[j + 8] >= 0 && v[j + 8] <= 1);
      for (const k of [6, 7]) {
        const b = v[j + k];
        assert(Number.isInteger(b) && b >= 0 && b <= 10);
        assert(b === 10 || b % 2 === i);
      }
    }
  }
}
assert.equal(added.size, 138);
assert.equal(X.catalog({ mode: 6, muscle: true, side: 1 }).flatMap((a) => a[1]).length, 38);
assert.equal(X.catalog({ mode: 7, muscle: false, side: 2 }).flatMap((a) => a[1]).length, 4);
function checkPose(scene, patches, occlusion, matrix) {
  const pose = X.solve(occlusion, matrix, A.floorPose(scene).angle);
  if (scene.action?.kind === 'asleep') {
    assert.equal(pose, null);
    assert(!patches.some((p) => p.limb));
    return;
  }
  assert(pose.matrices.every(Number.isFinite));
  assert.deepEqual([...new Set(patches.map((p) => p.limb).filter(Boolean))].sort(), [1, 2, 3, 4]);
  assert(!patches.some((p) => p.limb && p.m === M.Mat.nail));
  for (const [i, link] of pose.links.entries()) {
    const [a, b] = X.reference(i);
    equal(X.transform(pose, i, a), link.a);
    equal(X.transform(pose, i, b), link.b);
    if ([0, 1, 4, 5].includes(i)) {
      const end = pose.links[i + 2];
      equal(link.b, end.a);
      const f = pose.bends[i < 2 ? i : i - 2];
      assert(f >= 0 && f < 180);
      const u = Math.hypot(...link.v),
        v = Math.hypot(...end.v);
      near(
        Math.hypot(...M.sub(end.b, link.a)) ** 2,
        u * u + v * v + 2 * u * v * Math.cos((f * Math.PI) / 180),
      );
    }
  }
  const mid = (a, b) => a.map((x, i) => (x + b[i]) * 0.5);
  for (const i of [0, 4])
    equal(
      X.transform(pose, 10, mid(X.reference(i)[0], X.reference(i + 1)[0])),
      mid(pose.links[i].a, pose.links[i + 1].a),
    );
  for (const mode of [5, 6, 7]) {
    const frame = { top: 80, left: 282, right: 282, bottom: 176 };
    const section = { ...scene.section, frame, mode, rig: pose, extended: true, side: 0, muscle: true };
    const view = Render.camera(1440, 900, { ...scene, section }, rig);
    assert(view.distance > 0.69 && view.body);
    pose.links.forEach(({ a, b }, j) => {
      if ((mode === 6 && j >= 4) || (mode === 7 && j < 4)) return;
      for (const point of [a, b]) {
        const p = view.project(point);
        assert(
          p && p[0] >= 282 && p[0] <= 1158 && p[1] >= 64 && p[1] <= 740,
          JSON.stringify([scene.action?.kind, mode, p]),
        );
      }
    });
    if (scene.action?.id === 'bike' && scene.action.phase === 0) {
      for (const [, parts] of X.catalog(section)) {
        for (const p of parts) {
          const solo = { ...section, solo: true, selected: p.id };
          assert(X.pivot(solo).every(Number.isFinite));
          const slice = (peel) => X.plane({ ...solo, peel }, view.eye)[3];
          assert(slice(1) > slice(99));
        }
      }
    }
  }
}
// One virtual turn samples the exact articulated legs and crank, without
// spending a minute of exercise or changing an existing preview action.
const { HomePedal: pedal, HomeGait: gait, PedalModel: lab } = globalThis.HWMStudio;
const study = require('../tools/evidence/home_pedal_results.json');
assert.deepEqual(pedal.fit, study.parameters[study.selection]);
const ride = Object.freeze({ id: 'bike', kind: 'ergometer', watts: 180, rpm: 80, phase: 0.49 });
const turn = pedal.cycle(ride);
near(turn.seconds, 0.75);
near(turn.work, 135);
near(turn.torque * 2 * Math.PI, turn.work);
assert.equal(turn.assumed, false);
assert.equal(pedal.cycle({ ...ride, rpm: undefined }).assumed, true);
assert.equal(turn.phase, pedal.turn(ride));
for (const rpm of [50, 70, 80, 110]) {
  const clip = pedal.cycle({ ...ride, rpm });
  near(clip.work / clip.seconds, ride.watts);
  near(clip.torque * 2 * Math.PI, clip.work);
  near(pedal.turn({ ...ride, rpm, phase: clip.seconds / pedal.seconds }), 0.25);
  equal(clip.angles(clip.phase), turn.angles(clip.phase));
}
for (let k = 0; k <= 360; k++) {
  const f = k / 360,
    action = turn.at(f),
    angles = turn.angles(f);
  const pose = A.floorPose({ action });
  equal(angles, turn.angles(f + 0.5).reverse());
  for (const [i, foot] of pose.feet.entries()) {
    const { side, hip, knee, ankle, boot } = foot;
    near(Math.hypot(...M.sub(knee, hip)), gait.thigh);
    near(Math.hypot(...M.sub(knee, ankle)), gait.shin);
    const theta = (f + i * 0.5) * Math.PI * 2;
    const rad = Math.PI / 180;
    near(boot.pitch, lab.series(pedal.fit.pitch, theta - pedal.fit.offset * rad) * rad);
    assert(boot.pitch > -40 * rad && boot.pitch < 20 * rad);
    const pivot = A.pedal(action, side);
    near(Math.hypot(pivot[1] - pedal.axle[1], pivot[2] - pedal.axle[2]), pedal.radius);
    const [dy, dz] = boot.below(pedal.cleat);
    const ball = [ankle[0] + pose.center[0], ankle[1] + dy, ankle[2] + pose.center[1] + dz];
    const contact = M.apply([0.014 * side, pedal.halfThickness, 0], M.basis(0, 0, boot.pitch));
    equal(ball, M.add(pivot, contact));
    assert(angles[i] > 0 && angles[i] < 135);
  }
  if (k % 30 === 0) {
    const occlusion = new Float32Array(96),
      section = {};
    A.build({ ...P.initial(), action, plan: true, occlusion, section, coarse: k % 60 === 0 });
    const joints = X.solve(occlusion, section.matrix, pose.angle);
    for (const i of [0, 1]) near(angles[i], joints.bends[i + 2], 0.0001);
    // At the top of the revolution linear skinning of the two long
    // bones alone used to detach the tendon from the patella.
    const verts = (id) => {
      const entry = X.entries(X.classify(B.anatomy().byId[id]));
      const [start, end] = entry.ranges.get(id);
      const pts = [];
      for (let j = start; j < end; j += 12) pts.push(X.vertex(joints, entry.mesh.vertices, j));
      return pts;
    };
    const rectus = verts(1711);
    assert(verts(1029).some((p) => rectus.some((q) => Math.hypot(...M.sub(p, q)) < 0.004)));
  }
}
equal(turn.angles(0), turn.angles(1));
const curves = pedal.traces(turn);
assert.equal(curves.length, 2);
for (const path of curves) {
  assert(!/NaN|Infinity/.test(path));
  const pts = path.slice(1).split(' ');
  assert.equal(pts.length, 181);
  assert.equal(pts[0].split(',')[1], pts[180].split(',')[1]);
}

const actions = [
  null,
  { id: 'sofa', kind: 'rest', facing: Math.PI / 2 },
  { id: 'table', kind: 'meal', foods: ['pie'] },
  { id: 'sink', kind: 'dishes' },
  { id: 'sink', kind: 'water', water: 300 },
  { id: 'desk', kind: 'stress' },
  { id: 'basin', kind: 'wash' },
  { id: 'bike', kind: 'ergometer', rpm: 70 },
  { id: 'bed', kind: 'rest' },
  { id: 'bed', kind: 'asleep' },
];
const phase = [0, 0.09, 0.4, 0.61, 0.95, 1];
let rows = 0;
for (const action of actions)
  for (const coarse of [false, true])
    for (const t of phase) {
      const place = action ? map.stations[action.id][0] : map.spawn;
      const a = action ? { ...action, phase: t } : null;
      const s = {
        ...P.initial(),
        p: place,
        heading: -1.163,
        walking: !a && t !== 0,
        phase: t * 6.28,
        action: a,
        follow: true,
        coarse,
        section: {
          mode: 0,
          azimuth: 0,
          tilt: 0,
          zoom: 1,
          frame: { top: 86, left: 288, right: 288, bottom: 123 },
        },
      };
      const saved = JSON.stringify(s);
      const placement = {};
      const occlusion = new Float32Array(12 * 8);
      const patches = A.build({ ...s, plan: true, section: placement, occlusion });
      checkPose(s, patches, occlusion, placement.matrix);
      const ranges = Q.indices(patches),
        { matrix } = placement;
      assert(matrix?.every(Number.isFinite));
      // Check the posed frame is orthonormal and right-handed.
      const m = (i) => Array.from(matrix.slice(i, i + 3));
      equal(M.cross(m(0), m(4)), m(8));
      for (const i of [0, 4, 8]) near(Math.hypot(...m(i)), 1);
      assert(ranges.length && ranges.every(([i, n]) => n > 0 && i % 3 === 0 && n % 3 === 0));
      assert(patches.some((p) => p.section));
      assert(!patches.some((p) => p.section && p.m === M.Mat.nail));
      let at = 0;
      for (const p of patches) {
        assert.equal(
          !!p.section,
          ranges.some(([first, n]) => at >= first && at < first + n),
        );
        at += p.nx * p.ny * 6;
      }
      for (const mode of [0, 1, 3, 4, 5]) {
        s.section.mode = mode;
        const view = Render.camera(1440, 900, s, rig);
        assert(view.body && view.detail && view.distance > 0.4);
        const pt = view.project(view.pivot);
        near(pt[0], 720, 0.01);
        near(pt[1], (86 + 900 - 123) / 2, 0.01);
        if (a?.kind !== 'asleep') {
          const expected = Q.point(matrix, [
            0,
            Q.anchor + M.sub(view.pivot, m(12)).reduce((total, d, j) => total + d * matrix[4 + j], 0),
            0,
          ]);
          equal(expected, view.pivot);
        }
      }
      s.section.mode = 0;
      assert.equal(JSON.stringify(s), saved);
      rows++;
    }
assert.equal(rows, 120);

// Keep the physical tray in front of the overlay and out of its mask.
for (const coarse of [false, true]) {
  const shades = new Float32Array(24);
  const scene = { ...P.initial(), plan: true, walking: true, phase: 0.47, coarse, shades, tray: ['pie'] };
  const bare = A.build({ ...scene, tray: null });
  const service = A.build(scene);
  assert(shades[3] > 0.02 && service.length > bare.length);
  const exposure = {};
  const overlay = A.build({ ...scene, section: exposure });
  // Avoid materialising an enormous typed-array diff if an index changes.
  assert(require('node:util').isDeepStrictEqual(M.arrays(overlay), M.arrays(service)));
  const first = overlay.findIndex((p) => p.section);
  const trayPatches = M.create(undefined, coarse);
  const tray = globalThis.HWMStudio.HomeTray;
  tray.carry(trayPatches, ['pie'], tray.pose(scene.phase, true));
  assert(first >= trayPatches.patches.length);
}

// Scrub backwards across an exercise, a mixed meal and a void. The
// organ numbers come from the displayed minute of the shared ledger.
const { Foods: food, HomeInside: inside } = globalThis.HWMStudio;
let day = D.initial();
for (const [id, event] of [
  ['table', { kind: 'meal', ...food.meal([food.entry('pie', 12)], 20) }],
  ['sink', { kind: 'water', amount: 300, duration: 1 }],
  ['bike', { kind: 'ergometer', amount: 100, duration: 10 }],
  ['sofa', { kind: 'rest', duration: 30 }],
  ['toilet', { kind: 'void', amount: 100 }],
])
  day = D.use(day, map.stations[id][0], id, event);
const data = day.run.data;
const original = JSON.stringify(day);
const ledger = flow.ledger(day.run);
const track = L.track(data.hr, 21, 10, 2.8);
assert.equal(data.hr.length, data.stroke.length);
for (const at of [day.at, 25, 0, 13, 29, 21, 61, 9, day.at]) {
  const shown = { ...day, at };
  for (const m of [0, 1, 2, 3, 4, 5]) {
    const values = UI.readings(shown, ledger, m);
    assert(values.every(([, ko, en, q]) => ko && en && (q === null || Number.isFinite(q))));
    const measure = (id) => values.find((p) => p[0] === id)[3];
    if (m === 2) near(measure('stroke'), data.stroke[at]);
    if (m === 4) {
      const vol = ledger.renal.volume[at],
        glucose = ledger.renal.mass[at];
      near(measure('volume'), vol);
      if (vol) near(measure('bladder'), (100 * glucose) / vol);
      else assert.equal(measure('bladder'), null);
    }
    if (m === 3) assert.deepEqual(values, inside.atTime(shown, ledger, 1).measures);
    if (m === 0 || m === 1 || m === 2) near(measure('hr'), data.hr[at]);
  }
}
const seen = [];
for (const t of [0.25, 0.51, 0.75, 0.91, 0.25]) {
  const at = 21 + Math.floor(10 * t);
  const beat = track(t, at);
  const { air, pump } = Q.sample(data, at, { fraction: t }, beat.turns);
  near(pump, B.wave(beat.turns));
  assert(air >= 0 && air <= 1);
  seen.push([air, pump]);
}
assert.deepEqual(seen[0], seen[4]);
assert.notDeepEqual(seen[0], seen[1]);
// One locally slowed breath uses the held minute's rate, volume and
// cardiac phase. It must coincide with the ordinary action at the
// source frame even if a visual breath straddles the clip origin.
const C = globalThis.HWMStudio.HomeCycle;
for (const at of [0, 20, 21, 26, 31, 40]) {
  for (const u of [0, 0.1, 0.55, 0.88, 1]) {
    const time = { turns: 3.85 * u, elapsed: u * 15 };
    const beats = u * 16.8;
    const body = L.read(data, at, time);
    const clip = C.segment(body, beats, data.hr[at]);
    near(clip.span, data.hr[at] / data.breaths[at]);
    near(clip.cycle.seconds, 60 / data.breaths[at]);
    near(clip.at(1).beats - clip.at(0).beats, clip.span);
    const now = clip.at(body.phase);
    near(now.beats, beats);
    near(now.motion.volume, body.volume);
    near(now.motion.flow, body.flow);
    assert.equal(now.motion.lid, body.lid);
    near(clip.at(0).motion.volume, 0);
    near(clip.at(clip.cycle.inspiratory).motion.volume, data.tidal[at]);
    near(clip.at(1).motion.volume, 0);
    const [air, heart] = C.traces(clip);
    for (const svg of [air, heart]) assert.match(svg, /^M[0-9,. ]+$/);
    for (const f of [0, 0.25, 0.41, 0.7, 1, 0.25]) {
      const q = clip.at(f);
      const state = Q.sample(data, at, q.motion, q.beats);
      near(state.pump, B.wave(q.beats));
      assert(state.pump >= 0 && state.pump <= 1);
      assert(q.motion.volume <= data.tidal[at] + 1e-6);
    }
  }
}
// Local inspection keeps its intermediate frames after a slow WebGL
// presentation. A stall does not advance a heartbeat or the saved day.
const inspection = C.cursor(1, 12);
inspection.seek(0.409);
inspection.slow();
inspection.toggle();
near(inspection.advance(10, 4), 0.409);
near(inspection.advance(30010, 4), 0.409 + 1 / 48);
inspection.toggle();
near(inspection.advance(50010, 4), 0.409 + 1 / 48);
const watch = C.cursor();
assert.equal(watch.advance(300, 4), null);
watch.toggle();
near(watch.advance(450, 4), 0);
near(watch.advance(1450, 4), 0.25);
watch.slow();
near(watch.advance(1500, 4), 0.25);
near(watch.advance(5500, 4), 0.5);
watch.toggle();
near(watch.advance(7500, 4), 0.5);
watch.seek(0.86);
near(watch.advance(9000, 4), 0.86);
watch.toggle();
near(watch.advance(19000, 4), 0.86);
near(watch.advance(24000, 4), 1);
assert(!watch.playing);
watch.toggle();
near(watch.advance(27000, 4), 0);
watch.hold();
near(watch.advance(30000, 4), 0);
watch.clear();
assert.equal(watch.phase, null);
assert.equal(JSON.stringify(day), original);

// Guided catch-up retains collision-sized substeps. Continuous controls
// are limited even when the browser resumes after a very long frame.
for (const [target, dt, speed, elapsed] of [
  ['sofa', 10, 1, 2.5],
  ['sofa', 0.16, 1, 0.16],
  ['walk', 10, 12, 3.6],
  [null, 10, 1, 0.3],
  ['desk', -1, 1, 0],
]) {
  const step = P.stepWindow(target, dt, speed);
  assert.ok(step.seconds <= 0.3 && step.count >= 1);
  near(step.seconds * step.count, elapsed);
}

// No synchronous readback. Drop pending probes on disposal or error,
// measure only previews and retain native inspection on healthy devices.
{
  let ms = 0,
    retired = 0,
    status = 'busy',
    id = 0;
  const queue = Render.frameFence(
    {
      SYNC_GPU_COMMANDS_COMPLETE: 1,
      TIMEOUT_EXPIRED: 'busy',
      WAIT_FAILED: 'failed',
      fenceSync(kind, flags) {
        assert.equal(kind, 1);
        assert.equal(flags, 0);
        return ++id;
      },
      clientWaitSync(fence, flags, timeout) {
        assert.equal(fence, id);
        assert.equal(timeout, 0);
        assert.equal(flags, 0);
        return status;
      },
      deleteSync() {
        retired++;
      },
    },
    () => ms,
  );
  assert.equal(queue.pixels(), 2250000);
  queue.submit(true);
  ms = 9000;
  assert(queue.pending() && queue.settling());
  status = 'ok';
  assert(!queue.pending() && queue.settling());
  assert.equal(queue.pixels(), 360000);
  ms += 300;
  assert(queue.settling());
  ms += 1100;
  assert(!queue.settling());
  queue.submit(false);
  ms += 60000;
  assert(!queue.pending() && queue.pixels() === 360000);
  for (let i = 0; i < 6; i++) {
    queue.submit(true);
    ms += 100;
    assert(!queue.pending());
  }
  assert.equal(queue.pixels(), 2250000);
  status = 'failed';
  queue.submit(true);
  ms += 20000;
  assert(!queue.pending() && queue.pixels() === 2250000);
  queue.submit(false);
  queue.clear();
  assert.equal(retired, id);
  status = 'ok';
  queue.submit(true, ms - 2200);
  assert(!queue.pending() && queue.settling());
  assert(queue.pixels() < 1100000);
  assert.equal(retired, id);
  assert.equal(Render.pixelBudget(360000, { portrait: {} }, false, false), 560000);
  assert.equal(Render.pixelBudget(360000, { section: {} }, false, false), 810000);
  const fine = { section: { refined: true } };
  assert.equal(Render.pixelBudget(360000, fine, false, false), 810000);
  const { grid } = globalThis.HWMStudio.HomeSectionGL;
  assert.equal(Render.pixelBudget(1100000, fine, false, false), 810000);
  assert.equal(Render.pixelBudget(1420000, fine, false, false), 2250000);
  assert.deepEqual(grid(1138, 712, false, true, 4096), [1138, 712]);
  assert.deepEqual(grid(1138, 712, true, true, 4096), [1138, 712]);
  assert.deepEqual(grid(1138, 712, false, false, 2048), [2048, 1281]);
  assert.deepEqual(grid(320, 568, false, true, 4096), [640, 1136]);
  assert.deepEqual(grid(1440, 900, false, true, 4096), [1440, 900]);
  assert.ok(grid(1440, 900, false, false, 4096)[0] > 2200);
  assert.equal(Render.pixelBudget(360000, fine, true, false), 84000);
  assert.equal(Render.pixelBudget(360000, { wrist: {} }, false, false), 2250000);
  assert.equal(Render.pixelBudget(360000, {}, true, false), 84000);
  assert.equal(Render.pixelBudget(2250000, {}, false, false), 2250000);
}
