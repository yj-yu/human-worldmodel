'use strict';
// Joint lengths, palm alignment, perspective touch targets, pulse controls.
const assert = require('node:assert/strict');
for (const mod of `math food_data foods dynamics session home_map home_sun home_day home_air home_hob
 home_mesh home_room home_serving home_typing home_typing_rig home_typing_skin home_avatar home_clip
 home_cup home_kitchen home_jaw walkway_motion home_gait home_sneaker home_tray home_actor home_follow home_render
 home_screen home_player home_section home_optics home_watch_rig home_watch`.split(/\s+/))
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
