'use strict';
// Check that the pipelined CPU preview is interchangeable with the
// ordinary moving atlas preview. Both carry their own selection buffers.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  M = S.MotionPlayback;
let grabbed, core, sample, input, view;
let captured = 0;
let original, deformed, last;
const canvas = () => ({
  style: {},
  cloneNode: canvas,
  setAttribute() {},
  getContext(type) {
    assert.equal(type, '2d');
    return {
      createImageData(w, h) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
      putImageData(im, x) {
        const expected = grabbed[x ? 1 : 0];
        assert.ok(
          Buffer.from(im.data).equals(Buffer.from(expected.pixels)),
          'identical RGBA at every sample',
        );
        captured += 1;
      },
    };
  },
});
const host = {
  clientWidth: 644,
  clientHeight: 651,
  appendChild() {},
  ownerDocument: { createElement: canvas },
};
const opt = { thorax: true, tract: true, digestive: true, studio: true, software: true };
const body = B.create(host, { ...opt, rig: S.ReachRig });
const D = S.Dynamics,
  e = D.makeEvent,
  day = D.plan({}, [
    e('walk', 0, { amount: 3.6, duration: 2 }),
    e('walk', 2, { amount: 5, duration: 2 }),
    e('run', 4, { amount: 12, duration: 2 }),
  ]),
  session = S.LiveMotion.compile(day);
const playback = {
  present(f, s, layers, helpers) {
    if (!core) {
      core = M.kernel({
        ...helpers,
        deform(...args) {
          deformed[args[3]] = args[0];
          helpers.deform(...args);
        },
      });
      original = structuredClone(M.surfaces(layers, s));
      core.load(original);
    }
    const scene = M.camera(f, s);
    const data = M.sample(sample, view);
    assert.equal(scene.frame.x, 0);
    assert.equal(data.x, f.x);
    assert.equal(data.y, f.y);
    assert.ok(!('person' in data) && !('events' in data) && !('state' in data));
    deformed = [];
    grabbed = core.render(structuredClone({ ...data, scene }));
    const used = deformed.reduce((n, v) => n + v.length, 0);
    const all = original.reduce((n, v, i) => n + (i && !s.levels[i] ? 0 : v.vertices.length), 0);
    if (s.footScan) {
      assert.ok(used > 0 && used < all / 5, 'only bind vertices needed by this crop');
      if (last?.foot === s.footScan) {
        assert.equal(deformed[0], last.skin, 'changing pose can reuse the bind crop');
      }
    } else {
      assert.equal(deformed[0], original[0].vertices);
      if (s.muscleOnly || s.diaphragmOnly) {
        assert.ok(deformed[1].length < original[1].vertices.length / 10);
      } else if (s.levels[1]) {
        assert.equal(deformed[1], original[1].vertices);
      }
    }
    last = { foot: s.footScan, skin: deformed[0] };
    return null;
  },
};
const cases = [
  [0.575, 0.11, 0.08],
  [47.93, -0.83, -0.05],
  [155.643, 1.61, 0.38],
  [240.52, 0.48, -0.44],
  [274.8, 3.78, 0.05],
  [359.37, 0.13, 0],
  [368.5, -0.18, 0.11],
];
for (const mode of ['state', 'muscle', 'skeleton', 'chest', 'circulation']) {
  for (const [time, yaw, pitch] of cases) {
    sample = session.frame(time, mode === 'muscle');
    const { state, pose } = sample;
    const chest = mode === 'chest';
    const target =
      chest && pose ? S.GaitRig.point(pose.bones.subarray(8, 16), [0, 1.23, 0]) : [0, chest ? 1.23 : 0.85, 0];
    const start = { ...B.initialView(), yaw, pitch };
    const [x, y] = B.frame(start, 0.795, 1.825).project(target);
    view = { ...start, x: 0.795 / 2 - x, y: y - 1.825 / 2, zoom: chest ? 2.8 : 1 };
    const { beat, breath, tidal } = state;
    input = {
      liveMotion: true,
      pose,
      levels: B.presets[mode],
      diaphragmOnly: chest,
      reveal: mode === 'state',
      beat,
      breath,
      tidal,
      bladder: 268,
      playback,
    };
    body.draw(view, input, true);
    const { w, h } = body.info();
    const row = grabbed[0];
    for (let k = 0; k < w * h; k++) {
      const px = (((k % w) + 0.5) * host.clientWidth) / w,
        py = ((Math.floor(k / w) + 0.5) * host.clientHeight) / h;
      assert.equal(body.pick(px, py)?.id || 0, row.ids[k]);
    }
  }
}
assert.equal(captured, 5 * cases.length);

// The surface is indexed after the diaphragm was moved to the front
// of the muscle pass. Check deep structures as well as an exposed shin.
for (const key of ['FJ1439', 'FJ1437', 'FJ1418', 'FJ1439M']) {
  const selected = S.MuscleFollow.site(key);
  sample = session.frame(155.643, true);
  const { beat, breath, tidal } = sample.state;
  const target = S.ReachRig.anchor(selected.part, sample.pose);
  const start = { ...B.initialView(), yaw: selected.yaw, pitch: -0.07 };
  const [x, y] = B.frame(start, 0.795, 1.825).project(target);
  view = { ...start, x: 0.795 / 2 - x, y: y - 1.825 / 2, zoom: 1.825 / selected.height };
  body.draw(
    view,
    {
      liveMotion: true,
      pose: sample.pose,
      levels: [0.175, 1, 0.71, 0.11, 0.04, 0.025, 0.02, 0.18],
      muscleOnly: selected.part.id,
      reveal: false,
      beat,
      breath,
      tidal,
      bladder: 268,
      playback,
    },
    true,
  );
  const { w, h } = body.info();
  const ids = grabbed[0].ids;
  assert.ok(ids.includes(selected.part.id), key);
  for (let k = 0; k < w * h; k++) {
    const px = (((k % w) + 0.5) * host.clientWidth) / w,
      py = ((Math.floor(k / w) + 0.5) * host.clientHeight) / h;
    const hit = body.pick(px, py);
    assert.equal(hit?.id || 0, ids[k]);
    if (hit?.layer === 1) assert.equal(hit.key, key);
  }
}
assert.equal(captured, 5 * cases.length + 4);

// Signed scan bounds use the original mesh, including the vertex order
// of the muscle layer. The foot, clipping edge and pick IDs must agree for
// an idle person, both support phases and the contralateral swing.
for (const [time, footScan, pitch, mode] of [
  [155.643, -0.118, -1.36, 'skeleton'],
  [153.21, 0.118, 1.36, 'state'],
  [153.42, 0.118, 1.36, 'state'],
  [108.2, -0.65, -0.46, 'muscle'],
  [367.3, 0.65, -0.46, 'circulation'],
  [153.21, 0, 0.14, 'state'],
]) {
  sample = session.frame(time, mode === 'muscle');
  const { beat, breath, tidal } = sample.state;
  const side = footScan < 0 ? 0 : 1;
  const target = S.Footing.pads(sample.pose).feet[side].ball;
  const start = { ...B.initialView(), yaw: Math.sign(footScan) * 1.36, pitch };
  const [x, y] = B.frame(start, 0.795, 1.825).project(target);
  view = { ...start, x: 0.795 / 2 - x, y: y - 1.825 / 2, zoom: 4.7 };
  body.draw(
    view,
    {
      liveMotion: true,
      pose: sample.pose,
      levels: B.presets[mode],
      footScan,
      reveal: mode === 'state',
      beat,
      breath,
      tidal,
      bladder: 268,
      playback,
    },
    true,
  );
  const { w, h } = body.info();
  const { ids } = grabbed[0];
  assert.ok(ids.some((id) => id > 0));
  for (let i = 0; i < w * h; i++) {
    const px = (((i % w) + 0.5) * host.clientWidth) / w,
      py = ((Math.floor(i / w) + 0.5) * host.clientHeight) / h;
    assert.equal(body.pick(px, py)?.id || 0, ids[i]);
  }
}
assert.equal(captured, 5 * cases.length + 10);
