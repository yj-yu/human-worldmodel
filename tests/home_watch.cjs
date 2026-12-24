'use strict';
// Joint lengths, palm alignment, perspective touch targets, pulse controls.
const assert = require('node:assert/strict');
for (const mod of `math food_data foods dynamics session home_map home_sun home_day home_air home_hob
 home_mesh home_room home_serving home_typing home_typing_rig home_typing_skin home_avatar home_clip
 home_pantry home_reach pedal_data pedal_model home_pedal
 home_cup home_kitchen home_jaw walkway_motion home_gait home_sneaker home_tray home_actor home_follow home_render
 home_screen home_dial home_player home_section home_optics home_watch_rig home_watch`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const S = globalThis.HWMStudio,
  M = S.HomeMesh,
  W = S.HomeWatchRig,
  O = S.HomeOptics;
const near = (a, b, e = 1e-7) => assert(Math.abs(a - b) < e, `${a} vs ${b}`);
const dist = (a, b) => Math.hypot(...M.sub(a, b));
assert.deepEqual(S.HomeWatch.request('손목시계 분당 114회 흔들림 120%'), { cadence: 114, artifact: 120 });
assert.deepEqual(S.HomeWatch.request('Check my wristwatch 86 rpm motion 10%'), { cadence: 86, artifact: 10 });
assert.deepEqual(S.HomeWatch.request('손목 맥박 보여 줘!'), {});
assert.deepEqual(S.HomeWatch.request('손목시계로 맥박 측정해 줘'), {});
assert.throws(() => S.HomeWatch.request('Wristwatch 800 rpm'), RangeError);
assert.throws(() => S.HomeWatch.request('손목시계 흔들림 201%'), RangeError);
for (const task of [
  '30분 동안 쉬기',
  '손목시계 보고 자전거 12분',
  'watch tv',
  'a wristwatch in the kitchen',
  'wrist pulse 90 rpm then rest',
])
  assert.equal(S.HomeWatch.request(task), undefined);
const before = S.HomePlayer.initial();
for (const heading of [0, 0.713, -2.18, Math.PI]) {
  const s = { ...before, heading, follow: true, plan: false };
  const resting = W.pose(s, 0);
  for (const coarse of [false, true]) {
    const body = S.HomeActor.build({ ...s, plan: true, coarse });
    const faces = body.filter((q) => q.m === M.Mat.display);
    assert.equal(faces.length, 1);
    const face = faces[0];
    assert.equal(face.standby, true);
    // No jump in the case centre or direction when lifting the arm.
    const xyz = face.points.subarray(0, 3),
      normal = face.points.subarray(3, 6);
    near(dist(xyz, resting.display), 0, 1e-6);
    near(dist(normal, resting.world[2]), 0, 1e-6);
    for (let u = 0; u <= face.nx; u++) {
      const p = 6 * (face.nx + 1 + u);
      near(dist(xyz, face.points.subarray(p, p + 3)), 0.01952, 1e-6);
    }
    assert.equal(body.filter((q) => q.region === 12).length, 1);
    const camera = {
      frame: () => ({
        eye: M.add(resting.display, M.scale(resting.world[2], 0.95)),
        target: resting.display,
        fov: 1,
        body: true,
      }),
    };
    const lens = S.HomeRender.camera(820, 600, s, camera);
    assert(W.standbyHit(lens, face, 410, 300));
    assert(!W.standbyHit(lens, face, 410, 345));
    const back = M.add(resting.display, M.scale(resting.world[2], -0.95));
    assert(!W.standbyHit({ ...lens, eye: back }, face, 410, 300));
    assert(!W.standbyHit(lens, null, 410, 300));
  }
  let prev;
  for (let i = 0; i <= 60; i++) {
    const limb = W.pose(s, i / 60);
    near(dist(limb.shoulder, limb.elbow), 0.28);
    near(dist(limb.elbow, limb.wrist), 0.261);
    for (const axes of [limb.axes, limb.world]) {
      for (const u of axes) near(Math.hypot(...u), 1);
      near(dist(M.cross(axes[0], axes[1]), axes[2]), 0);
    }
    if (prev) {
      assert(dist(limb.display, prev.display) < 0.035);
      for (let j = 0; j < 3; j++) assert(dist(limb.axes[j], prev.axes[j]) < 0.26);
    }
    prev = limb;
  }
}
const rig = { frame: (aspect, s, dt, h) => W.camera(s, aspect, h) };
for (const [w, h, r, b] of [
  [320, 568, 10, 346],
  [1440, 900, 410, 20],
  [780, 362, 390, 20],
]) {
  for (const progress of [0, 0.5, 1]) {
    const s = {
      ...before,
      follow: true,
      plan: false,
      portrait: { frame: { top: 12, left: 10, right: r, bottom: b }, zoom: 1, azimuth: 0, tilt: 0 },
    };
    const limb = W.pose(s, progress);
    s.wrist = { limb, progress };
    const frame = S.HomeRender.camera(w, h, s, rig);
    const [x, y] = frame.project(limb.display);
    near(x, (w - r + 10) / 2, 0.004);
    near(y, (h - b + 12) / 2, 0.004);
    assert(W.hit(frame, x, y));
    assert(!W.hit(frame, 0, 0));
    for (const coarse of [false, true]) {
      const m = M.create(1822, coarse);
      W.draw(m, limb, coarse);
      const patches = m.patches;
      assert(patches.some((p) => p.m === M.Mat.skin && p.region === 23));
      assert(patches.filter((p) => p.m === M.Mat.nail).length >= 4);
      const face = patches.filter((p) => p.m === M.Mat.display);
      assert.equal(face.length, 1);
      const display = face[0];
      display.layer = 4;
      const { vertices } = M.arrays(face);
      for (let i = 0; i <= display.nx; i++) {
        const k = i * 13;
        near(vertices[k + 11], 0);
        near(vertices[k + 12], 0);
        const j = k + (display.nx + 1) * 13;
        near(Math.hypot(vertices[j + 11], vertices[j + 12]), 1);
      }
      if (w === 320) {
        const actor = S.HomeActor.build({ ...s, plan: true, coarse });
        const f = actor.find((p) => p.m === M.Mat.display);
        assert(f);
        near(dist(f.points.slice(0, 3), limb.display), 0, 2e-6);
        assert(M.arrays(actor).vertices.every(Number.isFinite));
      }
    }
  }
}
// Check all skin vertices in the strap and the intersections of
// skin triangle edges with three planes cutting across the band.
// A long wrist cap can pass completely through a strap between rings.
function underStrap(parts) {
  const face = parts.find((q) => q.standby);
  const f = face.points;
  const at = 6 * (face.nx + 1);
  const read = (i) => Array.from(f.subarray(i, i + 3));
  const z = read(3),
    x = M.unit(M.sub(read(at), read(0))),
    y = M.cross(z, x);
  const center = M.add(read(0), M.scale(z, -0.0398));
  let peak = 0;
  function check(u, v, w) {
    if (Math.abs(u) > 10.45 || Math.hypot(v, w) > 58) return;
    const r = Math.hypot(v / (36.3 - 0.037 * u), w / (29.0 - 0.083 * u));
    peak = Math.max(peak, r);
  }
  for (const { m, nx, points: q } of parts) {
    if (m !== M.Mat.skin) continue;
    const project = (axis, i) =>
      (axis[0] * (q[i] - center[0]) + axis[1] * (q[i + 1] - center[1]) + axis[2] * (q[i + 2] - center[2])) *
      1000;
    const step = (nx + 1) * 6;
    for (let i = 0; i < q.length; i += 6) {
      const a = project(x, i),
        b = project(y, i),
        c = project(z, i);
      check(a, b, c);
      for (const j of [i + 6, i + step, i + step - 6]) {
        if (j >= q.length) continue;
        if ((j === i + 6 && (i + 6) % step === 0) || (j === i + step - 6 && i % step === 0)) continue;
        const t = project(x, j);
        for (const u of [-10.4, 0, 10.4]) {
          if ((a - u) * (t - u) >= 0) continue;
          const w = (u - a) / (t - a);
          check(u, b + w * (project(y, j) - b), c + w * (project(z, j) - c));
        }
      }
    }
  }
  assert(peak > 0.78 && peak < 0.975, 'Skin intersects the band or leaves a gap: ' + peak);
}

for (const coarse of [false, true]) {
  const visit = (action) => ({ action });
  const note = S.HomeTyping.schedule('world');
  for (const phase of [0.02, 0.45, 0.91]) {
    for (const state of [
      { tray: ['pie'] },
      { reach: S.HomeReach.pose(100 * phase, 1) },
      visit({ id: 'bike', kind: 'ergometer', phase }),
      visit({ id: 'desk', kind: 'stress', phase, typing: note }),
    ])
      underStrap(S.HomeActor.build({ ...before, plan: true, ...state, coarse }));
  }
}

// The room can step through midnight and back. The small face uses
// the virtual reference pulse, without taking an optical sample.
function labels(minute, bpm) {
  const values = [];
  const draw = () => {};
  const ctx = {
    save: draw,
    restore: draw,
    translate: draw,
    rotate: draw,
    createRadialGradient: () => ({ addColorStop: draw }),
    fillRect: draw,
    beginPath: draw,
    moveTo: draw,
    bezierCurveTo: draw,
    fill: draw,
    fillText: (x) => values.push(x),
  };
  S.HomeDial.standby({ getContext: () => ctx }, minute, bpm);
  return values;
}
assert.deepEqual(labels(1441, 114), ['00:01', 'SIM', '114']);
assert.deepEqual(labels(1439, 59), ['23:59', 'SIM', '59']);
assert.deepEqual(labels(480, NaN), ['08:00', 'SIM']);
const spec = { hr: 72, breaths: 15, artifact: 0, cadence: 114 };
const clean = O.sample(spec),
  mixed = O.sample({ ...spec, artifact: 120 });
assert.equal(clean.optical, 72);
assert.equal(clean.discount, 72);
assert.equal(mixed.optical, 114);
assert.equal(mixed.discount, 72);
assert.equal(mixed.learned, 72);
assert.deepEqual(clean.clean, mixed.clean);
assert.throws(() => O.estimate(clean.channels.slice(0, 2)), RangeError);
const bad = clean.channels.map((v) => v.slice());
bad[3][2] = NaN;
assert.throws(() => O.estimate(bad), RangeError);
assert.throws(() => O.estimate(bad.map(() => new Float64Array(256))), RangeError);
assert.throws(() => O.sample({ ...spec, cadence: 999 }), RangeError);
