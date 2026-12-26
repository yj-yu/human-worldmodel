'use strict';
// Verify the clothed transfer, physical withdrawal and lens without a GPU.
const assert = require('node:assert/strict');
for (const mod of `math atlas_data atlas_details skin_model world_data atlas_renderer body
 food_data foods dynamics session meal_model pathway urinary_data urinary gastric pathway_mesh
 lv_data lv breath_data lung_model home_breath home_cycle home_inside home_map home_mesh home_room home_day home_sun home_air
 walkway_motion home_footsteps home_gait home_sneaker pedal_data pedal_model home_pedal chair_motion home_chair home_uroflow home_bath home_cup home_serving home_kitchen
 home_pantry home_tray home_jaw home_avatar home_hob home_clip pathway_scene home_reach home_wash home_dishes home_actor home_player
 home_follow home_render home_section home_lumen home_slice home_section_view gait_rig home_limbs`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const S = globalThis.HWMStudio,
  {
    HomeBath: B,
    HomeGait: G,
    HomeActor: A,
    HomeDay: H,
    HomeMap: M,
    HomePlayer: P,
    HomeUroflow: U,
    HomeMesh: Mesh,
    HomeClip: C,
    Foods: F,
  } = S;
const mark = M.stations.toilet[0],
  rim = M.toiletSeat;
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) < eps, [a, b].join(' vs '));
const base = {
  ...P.initial(),
  p: mark,
  heading: Math.PI,
  yaw: Math.PI,
  pitch: P.aim({ p: mark }, 'toilet')[1],
  follow: true,
  plan: false,
};
const use = (day, id, action) => H.use(day, M.stations[id][0], id, action);
const day = H.wait(use(H.initial(), 'table', { kind: 'meal', ...F.meal([F.entry('pie', 12)]) }), 60);
const result = use(day, 'toilet', { kind: 'void', amount: 100 });
const row = result.log.at(-1),
  cfg = { ...C.config(result, row), facing: Math.PI };
const c = B.clock(cfg),
  at = (phase) => ({ ...base, action: { ...cfg, phase } });

// The same private one-minute visit drives the diagram, body and controls.
assert.equal(cfg.kept, 1);
assert.equal(cfg.at, 80);
near(cfg.bath.sample.ml, 164);
assert.equal(C.clock(cfg).seconds, c.seconds);
const saved = JSON.stringify(result);
const ledger = S.Pathway.ledger(result.run);
const time = c.times;
for (const u of [0, 0.15, 0.44, 0.67, 1, 0.27, 0.351]) {
  const phase = (time.rest + (time.up - time.rest) * (0.1 + 0.8 * u)) / c.seconds;
  const drain = B.reading(cfg, phase, time);
  near(drain.t, u * cfg.bath.total);
  const shown = { ...result, visit: row, at: row.at, drain };
  const { volume, concentration } = S.HomeInside.atTime(shown, ledger, 3);
  near(volume + drain.out, cfg.bath.sample.ml);
  near(drain.mass + drain.glucose, cfg.bath.sample.mg);
  near(S.HomeInside.atTime(shown, ledger, 0).volume, volume);
  near(S.HomeInside.atTime(shown, ledger, 3, 'before').volume, 164);
  near(S.HomeInside.atTime(shown, ledger, 3, 'after').volume, 0);
  const detail = S.HomeSectionView.readings(shown, ledger, 4);
  near(detail[0][3], volume);
  near(detail[1][3], drain.mass);
  const plane = S.HomeSlice.pose({ slice: { axis: 1, tilt: 25, offset: -20 } });
  const cut = S.HomeLumen.measure(volume, drain.mass, plane);
  if (volume >= S.Urinary.low && volume <= S.Urinary.high) {
    near(cut.left + cut.removed + drain.out, cfg.bath.sample.ml);
    near(cut.leftMass + cut.removedMass + drain.glucose, cfg.bath.sample.mg);
    near(cut.concentration, concentration);
  } else assert.equal(cut, null);
  if (volume > 1e-9) near(concentration, cfg.bath.sample.mgDl);
  const props = S.PathwayStage.snapshot(ledger, ledger, row.at, { mode: 3, volume });
  near(props.pose.volume, volume);
  const seconds = (c.read(phase) - c.read((time.rest + 0.1 * (time.up - time.rest)) / c.seconds)) * 60;
  near(drain.t, seconds);
}
assert.equal(JSON.stringify(result), saved);

// Zero, partial and over-range volumes, including an already aligned body.
for (const ml of [0, 85, 1050])
  for (const facing of [0, -1.75, Math.PI]) {
    const bath = U.profile({ at: 30, ml, mg: ml * 0.08, remaining: 40, residual: 3.2 });
    const action = { ...cfg, bath, facing },
      clock = B.clock(action);
    assert.equal(!!clock.times.compressed, ml === 1050);
    let past = -1;
    for (let k = 0; k <= 400; k++) {
      const phase = k / 400;
      near(clock.seek(clock.read(phase)), phase);
      near(clock.read(clock.seek(phase)), phase);
      const v = B.reading(action, phase, clock.times);
      near(v.left + v.out, ml + 40);
      near(v.glucose + v.mass, ml * 0.08 + 3.2);
      assert(v.out >= past);
      past = v.out;
      if (v.rate > 0) assert.equal(v.stage, 'rest');
    }
    near(past, ml);
  }

let prior = null;
const stages = new Set();
for (let k = 0; k <= 2400; k++) {
  const u = k / 2400,
    s = at(u),
    p = A.floorPose(s);
  stages.add(p.chair.stage);
  if (!k || k === 2400) {
    assert.deepEqual(p.center, mark);
    near(p.angle, cfg.facing);
    near(p.gait.y, G.stand(null, { p: mark, heading: p.angle }).y);
  }
  assert(p.contact.some((q) => q[2] < 1e-10));
  for (const [i, f] of p.gait.feet.entries()) {
    near(Math.hypot(...Mesh.sub(f.hip, f.knee)), G.thigh);
    near(Math.hypot(...Mesh.sub(f.knee, f.ankle)), G.shin);
    near(f.floor, 0.016);
    if (prior && p.contact[i][2] < 1e-10 && prior.contact[i][2] < 1e-10)
      near(Math.hypot(...Mesh.sub(p.contact[i], prior.contact[i])), 0, 1e-6);
  }
  if (prior) {
    assert(Math.abs(p.gait.y - prior.gait.y) < 0.005);
    assert(Math.abs(p.gait.root.lean - prior.gait.root.lean) < 0.011);
    assert(M.dist(p.center, prior.center) < 0.004);
  }
  prior = p;
}
assert.deepEqual([...stages], ['turn', 'back', 'lower', 'rest', 'rise', 'forward', 'return']);
near(B.support(rim.x, rim.z), 0);
for (let i = 0; i < 32; i++) {
  const t = (Math.PI * i) / 16;
  for (const h of [-0.03, -0.01, 0, 0.02, 0.03]) {
    const y = B.support(rim.x + (rim.rx + h) * Math.cos(t), rim.z + (rim.rz + h) * Math.sin(t));
    near(y, rim.y + Math.sqrt(rim.tube ** 2 - h * h) + 0.001, 0.00002);
  }
}

// Check the surface between control rings too. Its lowest point over the
// curved seat can be on an edge or inside a triangle. Exclude the 1 mm
// seam allowance in the fabric constraint from the physical rim height.
function clearance(phase, coarse) {
  const patches = A.build({ ...at(phase), plan: true, coarse });
  const gaps = [Infinity, Infinity];
  for (const patch of patches) {
    const { vertices: v, indices: j } = Mesh.arrays([patch]);
    for (let i = 0; i < v.length; i += 13) {
      assert(v[i + 1] >= 0.01599);
      if (v[i + 1] < 0.912) assert(v[i + 2] < 3.456); // front face of the lid
    }
    for (let i = 0; i < j.length; i += 3) {
      const a = j[i] * 13,
        b = j[i + 1] * 13,
        c = j[i + 2] * 13;
      if (
        Math.min(v[a + 1], v[b + 1], v[c + 1]) > 0.49 ||
        Math.max(v[a + 1], v[b + 1], v[c + 1]) < 0.38 ||
        Math.max(v[a + 2], v[b + 2], v[c + 2]) < 3
      )
        continue;
      for (let q = 0; q <= 10; q++)
        for (let r = 0; r <= 10 - q; r++) {
          const coord = (k) => ((10 - q - r) * v[a + k] + q * v[b + k] + r * v[c + k]) * 0.1;
          const x = coord(0),
            y = coord(1),
            z = coord(2);
          const level = B.support(x, z);
          if (level) {
            const side = Number(x > rim.x);
            gaps[side] = Math.min(gaps[side], y - level + 0.001);
          }
        }
    }
  }
  for (const d of gaps) {
    assert(d >= 0, d);
    if (phase === 0.5) assert(d < 0.003, d);
  }
}
for (const phase of [0.31, 0.36, 0.37, 0.5, 0.657, 0.67, 0.7])
  for (const coarse of [true, false]) clearance(phase, coarse);

// Project the actual shoes and crown, including a second open panel.
const rig = S.HomeFollow.create(S.HomeRoom.build());
const frames = [
  [1240, 800, 74, 124],
  [390, 844, 143, 110],
  [844, 390, 58, 83],
  [390, 844, 428, 110, 0],
  [320, 568, 330, 110, 0],
  [844, 390, 58, 83, -0.43],
  [840, 636, 74, 110, 0.424],
];
for (const phase of [0, 0.075, 0.145, 0.21, 0.3, 0.367, 0.5, 0.689, 0.73, 0.94, 1]) {
  const scene = at(phase);
  const shapes = A.build({ ...scene, plan: true, coarse: true });
  for (const [w, h, top, bottom, side] of frames) {
    const view = S.HomeRender.camera(
      w,
      h,
      { ...scene, followFrame: { top: top / h, bottom: bottom / h, side } },
      rig,
    );
    assert(view.body);
    for (const { points: v } of shapes)
      for (let i = 0; i < v.length; i += 6) {
        if (v[i + 1] > 0.06 && v[i + 1] < 1.14 && Math.abs(v[i] - rim.x) < 0.238) continue;
        const [x, y] = view.project([v[i], v[i + 1], v[i + 2]]);
        assert(x > (side < 0 ? -side * w : 0) && x < w - (side > 0 ? side * w : 0));
        assert(y > top && y < h - bottom);
      }
  }
}
