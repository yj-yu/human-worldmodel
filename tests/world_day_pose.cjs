'use strict';
// Software gait previews retain the centre projection, painted edge
// and picking IDs even when the viewport is cropped or a pose exceeds it.
const assert = require('node:assert/strict');
for (const name of 'math motion_plate atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio;
const { Body: B, ReachRig } = globalThis.HWMStudio;
let picture;
const canvas = () => ({
  style: {},
  cloneNode: canvas,
  remove() {},
  setAttribute() {},
  getContext(type) {
    assert.equal(type, '2d');
    return {
      createImageData(width, height) {
        return { data: new Uint8ClampedArray(width * height * 4), width, height };
      },
      putImageData(im) {
        picture = im;
      },
    };
  },
});
const host = {
  clientWidth: 742,
  clientHeight: 672,
  appendChild() {},
  ownerDocument: { createElement: canvas },
};
const body = B.create(host, { studio: true, software: true, rig: ReachRig });
const W = S.WorldStride;
const D = S.Dynamics;
const run = D.plan({}, [D.makeEvent('walk', 0, { amount: 5.5, duration: 30 })]);
const item = W.sample(run, 15);
const overlay = { ...S.Footing.home(), yaw: -0.55 };
const render = (phase) => ({
  pose: S.ReachRig.walk(W.makePose(item, phase)),
  liveMotion: true,
  dayPose: true,
  beat: 0.07,
  breath: 0.42,
  tidal: 0.7,
});
const snapshot = render(84.2275);
body.draw(overlay, { ...snapshot, dayPose: false }, true);
const standard = body.info();
const camera = body.draw(overlay, snapshot, true);
const reduced = body.info();
assert.deepEqual([standard.w, standard.h, standard.previewInset], [393, 356, 0]);
assert.deepEqual([reduced.w, reduced.h, reduced.previewInset], [302, 463, 152]);
assert.equal(camera.width, 742);
assert.equal(camera.height, 672);
assert.deepEqual(camera.project([0.25, 1.4, 0.35]), B.frame(overlay, 742, 672).project([0.25, 1.4, 0.35]));
assert.equal(body.pick(10, 340), null);
assert.equal(body.pick(700, 340), null);
let samples = 0;
for (let y = 8; y < picture.height; y += 6)
  for (let x = 0; x < picture.width; x += 4) {
    const a = picture.data[4 * (y * picture.width + x) + 3];
    if (a < 130) continue;
    const cx = reduced.previewInset + ((x + 0.5) * (camera.width - 2 * reduced.previewInset)) / picture.width;
    const cy = ((y + 0.5) * camera.height) / picture.height;
    assert(body.pick(cx, cy), [x, y, cx, cy, a].join('/'));
    samples++;
  }
assert(samples > 130);
body.draw({ ...overlay, x: 0.5 }, snapshot, true);
assert.equal(body.info().previewInset, 0);
body.draw(overlay, snapshot, false);
assert.equal(body.info().previewInset, 0);
assert(body.info().h > standard.h);
body.dispose();

// Shift the geometry, leaving camera parameters intact, to simulate
// a future rig or a wider arm swing. It must take the full-width path.
const wider = B.create(host, {
  studio: true,
  software: true,
  rig: {
    ...ReachRig,
    deform(...args) {
      const layer = ReachRig.deform(...args);
      const vertices = layer.vertices.slice();
      for (let i = 0; i < layer.count; i++) vertices[12 * i] += 0.5;
      return { ...layer, vertices };
    },
  },
});
wider.draw(overlay, snapshot, true);
assert.deepEqual([wider.info().w, wider.info().previewInset], [standard.w, 0]);
assert.equal(wider.info().frames, 1);
wider.dispose();
