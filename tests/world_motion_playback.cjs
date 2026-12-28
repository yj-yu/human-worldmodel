'use strict';
// Check that the pipelined CPU preview is interchangeable with the
// ordinary moving atlas preview. Both carry their own selection buffers.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  M = S.MotionPlayback;
let grabbed, core, sample, input, view;
let captured = 0;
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
      core = M.kernel(helpers);
      core.load(structuredClone(M.surfaces(layers, s)));
    }
    const scene = M.camera(f, s);
    const data = M.sample(sample, view);
    assert.equal(scene.frame.x, 0);
    assert.equal(data.x, f.x);
    assert.equal(data.y, f.y);
    assert.ok(!('person' in data) && !('events' in data) && !('state' in data));
    grabbed = core.render(structuredClone({ ...data, scene }));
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
