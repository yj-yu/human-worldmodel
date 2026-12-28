'use strict';
// Check that the pipelined CPU preview is interchangeable with the
// ordinary moving atlas preview. Both carry their own selection buffers.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  M = S.MotionPlayback;
const D = S.Dynamics,
  C = S.MotionCompare,
  e = D.makeEvent;
const events = [
  e('meal', 0, { amount: 60 }),
  e('heat', 0, { amount: 29, duration: 100 }),
  e('walk', 30, { amount: 5.5, duration: 30 }),
  e('water', 50, { amount: 400 }),
  e('run', 80, { amount: 10, duration: 5 }),
  e('void', 93),
];
const run = D.plan({ mass: 71.92, fitness: 44, hr: 57.31, flow: 3.7 }, events, 360, 445);
const original = structuredClone(run),
  session = S.LiveMotion.compile(run);
const make = (alt, i = 2) => C.compile(run, session, i, alt);
const skip = make({ kind: 'rest' }),
  slow = make(),
  fast = make({ kind: 'run', amount: 9 });
const same = make({ kind: 'walk', amount: 5.5 });
assert.equal(slow.other.start, 445);
assert.equal(slow.other.n, run.n);
assert.equal(slow.other.events[2].amount, 3.5);
assert.deepEqual(
  slow.other.events.filter((_, i) => i !== 2),
  skip.other.events,
);
assert.deepEqual(
  skip.other.events,
  run.events.filter((_, i) => i !== 2),
);
assert.deepEqual(same.other, run);
assert.deepEqual(run, original);
const standalone = D.plan(run.person, skip.other.events, run.n, run.start);
assert.deepEqual(skip.other, standalone);
for (const k of [0, 1, 3, 5, 6, -1, 1.5, '2']) assert.throws(() => make(null, k), RangeError);
for (const x of [0, 1, NaN, '5', 6.6, Infinity])
  assert.throws(() => make({ kind: 'walk', amount: x }), RangeError);
assert.throws(() => make({ kind: 'run', amount: 21 }), RangeError);
assert.throws(() => make({ kind: 'heat', amount: 29 }), RangeError);
const measured = D.plan({ walkGlucose: true }, [e('walk', 0, { amount: 5, levelCost: true, duration: 3 })]);
assert.deepEqual(C.alternate(measured, 0, { kind: 'walk', amount: 5 }).run, measured);
assert.equal(C.alternate(measured, 0, { kind: 'run', amount: 9 }).run.events[0].levelCost, undefined);
const uphill = D.plan({}, [e('walk', 0, { amount: 3, grade: 3, duration: 3 })]);
assert.equal(C.limits(uphill.events[0], 'walk').min, 2);
assert.throws(() => C.alternate(uphill, 0, { kind: 'walk', amount: 1.9 }), RangeError);
assert.equal(C.alternate(uphill, 0, { kind: 'run', amount: 9 }).run.events[0].grade, 3);
const later = make({ kind: 'rest' }, 4);
assert.ok(later.sample(4810).first.pose);
assert.equal(later.sample(4810).second.pose, null);
assert.deepEqual(later.read(4679).left, later.read(4679).right);
for (const exp of [skip, slow, fast, same]) {
  assert.deepEqual(exp.read(1797).left, exp.read(1797).right);
  const first = exp.sample(2632.67, true);
  assert.deepEqual(first.left, exp.read(2632.67).left);
  assert.deepEqual(first.right, exp.read(2632.67).right);
  assert.equal(first.first.state.seconds, first.second.state.seconds);
  assert.ok(first.first.pose);
  assert.equal(!!first.second.pose, exp !== skip);
  assert.deepEqual(exp.read(3599).left, fast.read(3599).left);
  for (const key of C.minute) {
    assert.equal(exp.read(3599.995).right[key], exp.other.data[key][59]);
    assert.equal(exp.read(3600).right[key], exp.other.data[key][60]);
  }
  for (const key of C.totals) {
    assert.equal(exp.read(1795).left[key], 0);
    assert.equal(exp.read(3600).right[key], exp.peer.clock.between(1800, 3600)[key]);
  }
  for (const key of C.signals) {
    const s = exp.read(3600);
    assert.ok(Number.isFinite(s.delta[key]), key);
    assert.equal(s.right[key] - s.left[key], s.delta[key]);
    if (exp === same) assert.equal(s.delta[key], 0);
  }
  assert.deepEqual(exp.sample(2632.67, true).second.pose?.bones, first.second.pose?.bones);
}
assert.ok(fast.read(3600).delta.hr > 0 && slow.read(3600).delta.hr < 0);
assert.equal(skip.read(3600).right.steps, 0);
assert.equal(skip.read(3600).left.cadence, 0);
assert.equal(skip.read(3600).left.hr, run.data.hr[60]);
assert.ok(skip.read(3660).left.hr > skip.read(3660).right.hr);
assert.ok(skip.sample(4812).second.pose, 'later exercise is preserved');
assert.throws(() => slow.series('unknown'), RangeError);
assert.throws(() => slow.series('hr', 2, 0), RangeError);
assert.throws(() => slow.read(NaN), RangeError);
for (const key of C.signals) {
  const rows = slow.series(key, 1795, 3628);
  assert.equal(rows[0][0], 1795);
  assert.equal(rows.at(-1)[0], 3628);
  assert.ok(rows.some((r) => r[0] === 3600));
  assert.ok(rows.every((r, i) => r.every(Number.isFinite) && (!i || r[0] > rows[i - 1][0])));
  const table = slow.exportCsv(key, 1795, 3628).trimEnd().split('\n');
  assert.equal(table.length, rows.length + 1);
  const at = table[rows.findIndex((r) => r[0] === 3600) + 1].split(',');
  assert.equal(at.length, 14);
  assert.deepEqual(at.slice(7), ['30', '30', '0', 'walk', '5.5', 'walk', '3.5']);
  assert.ok(at[3]);
  assert.ok(Math.abs(+at[6] - slow.read(3600).delta[key]) < 1e-6);
}
assert.deepEqual(run, original);

let grabbed, core, sample, views;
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
// Capture the actual body buffers for each pane before the worker paths run.
const playback = {
  present(f, s, layers, helpers) {
    core ??= M.kernel(helpers);
    const ss = structuredClone(M.surfaces(layers, s));
    assert.ok(ss.some((o) => o.leftTissue));
    core.load(ss);
    const msg = {
      ...M.sample(sample.second, views[1]),
      left: M.sample(sample.first, views[0]),
      scene: M.camera(f, s),
    };
    assert.ok(!('events' in msg.left) && !('person' in msg.left));
    grabbed = core.render(structuredClone(msg));
    assert.equal(grabbed.length, 2);
    return null;
  },
};
for (const [exp, time, mode, yaw] of [
  [skip, 2715.34, 'state', -0.49],
  [fast, 3217.341, 'muscle', 0.48],
  [slow, 3599.129, 'chest', -0.2],
  [fast, 1800.607, 'skeleton', 1.21],
  [skip, 3633, 'circulation', -0.95],
  [slow, 2716.41, 'state', 0.82],
]) {
  sample = exp.sample(time, mode === 'muscle');
  const chest = mode === 'chest';
  const pair = [sample.first, sample.second];
  views = pair.map(({ pose }) => {
    const start = { ...B.initialView(), yaw, pitch: 0.04 };
    const point =
      chest && pose ? S.GaitRig.point(pose.bones.subarray(8, 16), [0, 1.23, 0]) : [0, chest ? 1.23 : 0.85, 0];
    const [x, y] = B.frame(start, 0.795, 1.825).project(point);
    return { ...start, x: 0.795 / 2 - x, y: y - 1.825 / 2, zoom: chest ? 2.38 : 1 };
  });
  const [a, b] = pair.map(({ pose, state: { beat, breath, tidal } }, i) => ({
    pose,
    beat,
    breath,
    tidal,
    liveMotion: true,
    camera: views[i],
    bladder: i ? 380 : 90,
  }));
  body.draw(
    views[1],
    {
      ...b,
      reference: a,
      liveMotion: true,
      leftBladder: a.bladder,
      levels: B.presets[mode],
      reveal: mode === 'state',
      diaphragmOnly: chest,
      playback,
    },
    true,
  );
  const w = body.info().w / 2,
    h = body.info().h;
  for (const [slot, row] of grabbed.entries()) {
    assert.ok(row.ids.some((x) => x));
    for (let k = 0; k < w * h; k++) {
      const x = ((slot + ((k % w) + 0.5) / w) * host.clientWidth) / 2;
      const y = ((Math.floor(k / w) + 0.5) * host.clientHeight) / h;
      assert.equal(body.pick(x, y)?.id || 0, row.ids[k]);
    }
  }
}
assert.equal(captured, 12);
