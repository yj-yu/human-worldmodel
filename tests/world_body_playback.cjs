'use strict';
// Check that the pipelined CPU preview is interchangeable with the
// ordinary two-pass atlas preview. Both carry their own selection buffers.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  L = S.BodyPlayback;
let grabbed, core;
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
  clientWidth: 798,
  clientHeight: 705,
  appendChild() {},
  ownerDocument: { createElement: canvas },
};
const opt = { thorax: true, tract: true, digestive: true, studio: true, software: true };
const body = B.create(host, opt),
  W = host.clientWidth / 2,
  HEIGHT = host.clientHeight;
function example(mode, phase, n = 53) {
  const all = mode === 'body',
    detail = mode === 'heart',
    v = { ...B.initialView(), yaw: -0.12, pitch: 0 };
  const w = W,
    h = HEIGHT,
    available = h - 248,
    width = w - 5;
  const target = all ? [0, 0.86, 0] : detail ? [0.016, 1.29, 0.039] : [0, 1.231, 0];
  const scale = Math.min(
    width / (all ? 0.68 : detail ? 0.19 : 0.375),
    available / (all ? 1.8 : detail ? 0.194 : 0.442),
  );
  const [x, y] = B.frame(v, 0.795, 1.825).project(target);
  const view = {
    ...v,
    x: 0.795 / 2 - x,
    y: y - 1.825 / 2 + 12 / scale,
    zoom: scale / Math.min(w / 0.795, h / 1.825),
  };
  const snap = {
    levels: all
      ? B.presets.state
      : detail
        ? [0.04, 0, 0.04, 0.01, 0.01, 0.22, 1, 0.57]
        : [0.092, 0.91, 0.16, 0.025, 0.025, 0.81, 1, 0.17],
    reveal: all,
    diaphragmOnly: !all,
    breath: (phase / n) % 1,
    beat: ((phase * 1.32) / 19) % 1,
    tidal: 1043,
    bladder: 100,
    focus: -1,
    part: 0,
    delta: false,
    effects: [0, 0, 0, 0, 0, 0, 0, 0],
  };
  return [view, { ...snap, reference: { ...snap, beat: ((phase * 1.54) / 19) % 1 } }];
}

const playback = {
  present(f, s, layers, helpers) {
    if (!core) {
      core = L.kernel(helpers);
      core.load(L.geometry(layers, s));
    }
    const p = s.reference;
    grabbed = core.render({
      scene: L.scene(f, s),
      chest: s.chest,
      air: s.air,
      sides: [{ beat: p.beat, pump: B.wave(p.beat) }, s],
    });
    // Use the synchronous fallback to compare against the result above.
    return null;
  },
};
for (const mode of ['chest', 'heart', 'body']) {
  for (const [j, yaw, pitch] of [
    [0, 0, 0],
    [7, 0, 0],
    [21, 0.45, 0.4],
    [32, 1.9, -0.2],
    [43, 3.27, 0.6],
  ]) {
    const [view, snap] = example(mode, j);
    view.yaw += yaw;
    view.pitch = pitch;
    body.draw(view, { ...snap, playback }, true);
    const w = body.info().w / 2,
      h = body.info().h;
    for (const [slot, row] of grabbed.entries())
      for (let k = 0; k < w * h; k++) {
        const x = slot * W + (((k % w) + 0.5) * W) / w,
          y = ((Math.floor(k / w) + 0.5) * HEIGHT) / h;
        assert.equal(body.pick(x, y)?.id || 0, row.ids[k]);
      }
  }
}
assert.equal(captured, 30);

// Deliver frames out of order, including old frames after a camera change.
// Slow clocks must finish, and disposal must not resurrect pending work.
const lanes = [];
globalThis.Worker = class {
  constructor() {
    lanes.push(this);
  }
  postMessage(job) {
    assert(!this.job);
    this.job = job;
    assert(!('person' in job) && !('events' in job));
  }
  complete() {
    if (!this.job) return;
    const { seq, time, scene } = this.job;
    assert.equal(scene.stamp, seq);
    assert.equal(typeof scene.stamp, 'number');
    this.job = null;
    this.onmessage({
      data: {
        seq,
        time,
        pair: [
          { width: scene.frame.width, time },
          { width: scene.frame.width, time },
        ],
      },
    });
  }
  terminate() {
    this.terminated = true;
  }
};
const clock = L.create(60, 1, 64, () => ({})),
  f = { width: 100, height: 110 },
  state = { bladder: 145 };
const present = () => clock.present(f, state, [], {});
assert.equal(present(), null);
assert.ok(lanes.length >= 1 && lanes.length <= 3);
clock.advance(0.35, 1);
f.width = 99;
assert.equal(present(), null);
for (const lane of lanes) lane.complete();
assert.equal(clock.info().ready, 0);
let time = 60,
  pairs = 0;
for (let k = 0; k < 400 && time < 64; k++) {
  const step = k < 6 ? 1 : k < 50 ? 0.25 : 4;
  if (k % 7 === 3) for (const lane of lanes.slice().reverse()) lane.complete();
  const next = clock.advance(k % 3 ? 0.03 : 0.34, step);
  assert(next >= time && next <= 64);
  if (clock.ready()) {
    assert(!clock.waiting());
    const row = present();
    if (row === null) {
      assert.equal(clock.info().presented, 0);
      assert(clock.waiting());
    } else {
      assert.equal(row.length, 2);
      assert(row.every((item) => item.width === f.width && item.time === next));
      pairs++;
    }
  }
  time = next;
}
assert.equal(time, 64);
assert(pairs >= 3);
clock.dispose();
assert.equal(clock.info().workers, 0);
assert(lanes.every((l) => l.terminated));
for (const lane of lanes) lane.complete();
assert.equal(clock.info().ready, 0);
// One slow first job must not disable a working pool. Present matching
// pairs locally until it is ready, discard the stale time, then resume.
const first = lanes.length;
const paired = L.create(2, 1, 20, () => ({}));
const oldNow = performance.now.bind(performance);
let delay = 0;
Object.defineProperty(performance, 'now', { configurable: true, value: () => oldNow() + delay });
paired.emulated();
assert.equal(paired.present(f, state, [], {}), null);
for (let i = 1; i <= 10; i++) {
  delay += 320;
  assert(Math.abs(paired.advance(0.32, 1) - (2 + i * 0.32)) < 1e-9);
  assert(paired.ready() && !paired.waiting());
  assert.equal(paired.present(f, state, [], {}), null);
  assert.equal(paired.info().workers, 1);
}
assert.equal(paired.info().direct, 11);
lanes[first].complete();
assert.equal(paired.info().ready, 0);
lanes[first].complete();
const current = paired.advance(0.16, 1);
assert(current > 5.2);
assert.deepEqual(
  paired.present(f, state, [], {}).map((p) => p.time),
  [current, current],
);
assert.equal(paired.info().presented, 1);
paired.dispose();
delete performance.now;
const emulated = L.create(0, 1, 6, () => ({}));
emulated.emulated();
assert.equal(emulated.pixels(), 140000);
assert.equal(emulated.present(f, state, [], {}), null);
assert.equal(emulated.info().workers, 1);
emulated.dispose();
// Slow startup must not hold live motion at its first pose or display
// an earlier frame behind a later set of numbers.
const offset = lanes.length;
const live = L.create(17, 1, 60, () => ({}), { live: true });
const paint = () => live.present(f, state, [], {});
assert.equal(paint(), null);
for (let i = 1; i <= 12; i++) {
  assert.equal(live.advance(0.25, 1), 17 + i * 0.25);
  assert.equal(live.waiting(), false);
  assert.ok(live.ready());
  assert.equal(paint(), null);
}
assert.equal(live.info().direct, 13);
assert.ok(!live.info().disabled);
const pool = lanes.slice(offset);
for (const lane of pool.slice().reverse()) lane.complete();
assert.equal(live.info().ready, 0);
for (const lane of pool.slice().reverse()) lane.complete();
const resumed = live.advance(0.19, 1);
const pair = paint();
assert.ok(resumed > 20 && pair.every((q) => q.time === resumed));
assert.equal(live.info().presented, 1);
live.advance(0.35, 4);
assert.equal(paint(), null);
live.dispose();
const fallback = L.create(3, 1, 6, () => ({}));
globalThis.Worker = class {
  constructor() {
    throw Error('worker unavailable');
  }
};
assert.equal(fallback.present(f, state, [], {}), null);
assert(fallback.info().disabled);
assert.equal(fallback.advance(0.5, 4), 5);
assert.equal(fallback.advance(0.5, 4), 6);
