'use strict';
// The HD scale bars must match the actual raster projection of each
// camera, even for an odd-sized viewport and two different zooms.
const assert = require('node:assert/strict');
for (const name of 'math motion_plate atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const { Body: B, MotionPlate: P, ReachRig } = globalThis.HWMStudio;
const close = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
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
      putImageData() {},
    };
  },
});
const host = {
  clientWidth: 719,
  clientHeight: 433,
  appendChild() {},
  ownerDocument: { createElement: canvas },
};
const body = B.create(host, { studio: true, software: true, rig: ReachRig });
const right = { ...B.initialView(), yaw: 0.7, pitch: -0.08, zoom: 2.6 },
  left = { ...B.initialView(), yaw: -0.85, pitch: 0.07, zoom: 0.92 };
const detail = { liveMotion: true, highDetail: true };
for (const [scale, available] of [
  [62, 72],
  [688, 82],
  [4130, 58],
  [47200, 52],
  [78.4, 18],
]) {
  const bar = P.ruler(scale, available);
  assert.ok(bar.pixels <= available && bar.pixels > available / 3);
  close((bar.mm * scale) / 1000, bar.pixels);
  const [v, u] = bar.text.split(' ');
  close(Number(v) * { mm: 1, cm: 10, m: 1000 }[u], bar.mm);
}
for (const v of [0, -1, NaN, Infinity]) {
  assert.throws(() => P.ruler(v, 86), RangeError);
  assert.throws(() => P.ruler(586, v), RangeError);
}
for (const columns of [2, 1]) {
  const snapshot = columns === 1 ? detail : { ...detail, reference: { camera: left } };
  body.draw(right, snapshot, true);
  assert.equal(body.inspection(), null);
  const preview = body.info();
  body.draw(right, snapshot);
  const full = body.info(),
    image = body.inspection();
  assert.equal(image.scales.length, columns);
  assert.ok(preview.w * preview.h < full.w * full.h);
  assert.equal(image.canvas.width, full.w);
  assert.equal(image.canvas.height, full.h);
  assert.ok(full.w * full.h <= (columns === 1 ? 1260000 : 2220000) + full.w + full.h);
  for (const [j, camera] of (columns === 1 ? [right] : [left, right]).entries()) {
    const f = B.frame(camera, full.w / columns, full.h);
    const size = P.ruler(image.scales[j], 95);
    // Displace along the actual image X axis (one projected length).
    const v = [f.m[0], f.m[3], f.m[6]].map((v) => (v * size.mm) / 1000);
    const here = f.project([0, 0, 0]),
      there = f.project(v);
    close(there[0] - here[0], size.pixels);
    close(there[1], here[1]);
  }
  body.draw(right, { ...snapshot, highDetail: false });
  assert.equal(body.inspection(), null);
  assert.ok(body.info().w < full.w);
}
body.dispose();
