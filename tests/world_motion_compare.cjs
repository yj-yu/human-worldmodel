'use strict';
// Check that the pipelined CPU preview is interchangeable with the
// ordinary moving atlas preview. Both carry their own selection buffers.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare depth_catalog motion_catalog motion_layers'.split(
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
// A split has one geometry pass. Before antialiasing, every pixel and
// part ID must match a full composition of its own side at this pose.
let checked = 0;
function audit(helpers) {
  return {
    ...helpers,
    compositeImage(f, s, buffers, image, ids, finish) {
      const render = helpers.compositeImage;
      render(f, s, buffers, image, ids, finish);
      if (!s.layerSplit) return;
      const { axis, at, ...far } = s.layerSplit;
      const width = f.width,
        height = f.height;
      for (const other of [false, true]) {
        const state = { ...s, ...(other ? far : {}), layerSplit: undefined };
        const pixels = new Uint8ClampedArray(image.data.length);
        const picks = new Uint16Array(ids.length);
        render(f, state, buffers, { data: pixels }, picks, finish);
        const actual = new Uint32Array(image.data.buffer);
        const expected = new Uint32Array(pixels.buffer);
        let seen = 0;
        for (let i = 0; i < ids.length; i++) {
          const pos = axis === 'x' ? ((i % width) + 0.5) / width : (Math.floor(i / width) + 0.5) / height;
          if (other !== pos >= at) continue;
          assert.equal(ids[i], picks[i]);
          assert.equal(actual[i], expected[i]);
          if (ids[i]) {
            if (s.layerSplit.only && other === s.layerSplit.only < 0) {
              assert.equal(
                ids[i],
                Math.abs(s.layerSplit.only),
                'a hidden foreground must not intercept the pointer',
              );
            }
            seen++;
          }
        }
        assert.ok(seen > 50);
        checked++;
      }
    },
  };
}
// Capture the actual body buffers for each pane before the worker paths run.
const playback = {
  present(f, s, layers, helpers) {
    core ??= M.kernel(audit(helpers));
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
const isolated = S.MotionLayers.locate(B.anatomy().ranges.get('FJ2824'));
const farSide = S.MotionLayers.locate(B.anatomy().ranges.get('FJ3259'));
Object.assign(farSide, { first: 'skeleton', second: 'muscle', at: 0.45, axis: 'y' });
farSide.pin.side = 'second';
for (const [exp, time, mode, yaw, divider] of [
  [skip, 2715.34, 'state', -0.49],
  [fast, 3217.341, 'muscle', 0.48],
  [slow, 3599.129, 'chest', -0.2],
  [fast, 1800.607, 'skeleton', 1.21],
  [skip, 3633, 'circulation', -0.95],
  [slow, 2716.41, 'state', 0.82],
  [fast, 3217.341, 'muscle', 0.48, S.MotionLayers.initial('muscle')],
  [skip, 3633, 'state', -0.38, { first: 'state', second: 'internal', at: 0.37, axis: 'y' }],
  [slow, 3599.129, 'skeleton', -0.2, { first: 'skeleton', second: 'state', at: 0.53, axis: 'x' }],
  [fast, 1800.607, 'state', 1.21, { first: 'nervous', second: 'circulation', at: 0.58, axis: 'y' }],
  [fast, 2499.15, 'state', -0.2, isolated],
  [slow, 2437.853, 'skeleton', 0.42, farSide],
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
      ...S.MotionLayers.options(divider, 37, 61, host.clientHeight),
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
assert.equal(checked, 24);
assert.equal(captured, 24);
const layers = S.MotionLayers;
assert.equal(layers.options(null), null);
assert.equal(
  layers.options({ ...layers.initial('state'), axis: 'y', at: 0.25 }, 40, 80, 440).layerSplit.at,
  120 / 440,
);
assert.deepEqual(layers.options(layers.initial('muscle')).layerSplit.levels, B.presets.skeleton);
const stamp = (at) =>
  M.camera({ width: 320, height: 640 }, { ...layers.options({ ...layers.initial('muscle'), at }) }).stamp;
assert.notEqual(stamp(0.42), stamp(0.49));
// Camera centres use the selected actor's pose, lung motion and bladder volume.
const deltoid = B.anatomy().ranges.get('FJ1468');
const lung = B.anatomy().ranges.get('lung-left-upper');
const bladder = B.anatomy().ranges.get(S.BodyTract.bladder);
const neutral = { pose: null, state: { breath: 0, tidal: 550 } };
assert.deepEqual(layers.target(deltoid, neutral, 100).center, deltoid.bounds.center);
assert.deepEqual(layers.target(bladder, neutral, 120).center, S.BodyTract.center(bladder, 120));
assert.notDeepEqual(layers.target(bladder, neutral, 400).center, layers.target(bladder, neutral, 120).center);
const inhaled = { pose: null, state: { breath: 0.41, tidal: 550 } };
assert.notDeepEqual(layers.target(lung, inhaled).center, layers.target(lung, neutral).center);
const ask = fast.sample(3084.16, true);
const onWalk = layers.target(deltoid, ask.first, 60);
const onRun = layers.target(deltoid, ask.second, 60);
assert.ok(onWalk.size >= 0.16 && onWalk.size <= 1.8);
assert.notDeepEqual(onWalk.center, onRun.center);
const { pose, state } = ask.second;
const exhaled = layers.target(deltoid, { pose, state: { ...state, breath: 0 } }, 60);
assert.deepEqual(exhaled.center, S.ReachRig.anchor(deltoid, pose));
const airway = S.Thorax.frame(state.breath, state.tidal);
const shifted = S.Thorax.center(deltoid, airway);
assert.deepEqual(onRun.center, S.ReachRig.anchor(deltoid, pose, shifted));
const distance = (v, w) => Math.hypot(...v.map((x, i) => x - w[i]));
assert.ok(Math.abs(distance(shifted, deltoid.bounds.center) - distance(exhaled.center, onRun.center)) < 1e-7);
for (const part of [deltoid, lung, bladder]) {
  const { size, center } = layers.target(part, ask.second, 410);
  assert.ok(Number.isFinite(size) && center.every(Number.isFinite));
}

// The prompt path accepts an exact name or ID. A partial match stays
// in the interactive picker until the user chooses a specific result.
const catalog = S.MotionCatalog;
const keyOf = (id, dual = false) => ({ key: id, dual });
assert.deepEqual(catalog.request('오른쪽 콩팥을 따라가 줘'), keyOf('FJ3147'));
assert.deepEqual(catalog.request('두 전신에서 오른쪽 넙다리뼈를 따라가 줘'), keyOf('FJ3365', true));
assert.deepEqual(catalog.request('follow the left kidney in both bodies'), keyOf('FJ3145', true));
assert.deepEqual(catalog.request('isolate FMA13884'), keyOf('FJ2428'));
assert.equal(catalog.request('isolate right deltoid'), null);
assert.equal(catalog.request('운동을 하고 오른쪽 신장을 따라가 줘'), null);
assert.equal(catalog.request('track FJ12345'), null);
assert.equal(catalog.path('#world/motion/layers/FJ2428/extra'), null);
assert.equal(catalog.path('#world/motion/layers/%2e%2e'), null);
assert.equal(catalog.path('#world/motion/compare/evidence/layers/FJ3149'), 'FJ3149');
assert.deepEqual(
  catalog
    .rows('오른쪽 삼각근')
    .slice(0, 3)
    .map((p) => p.key)
    .sort(),
  ['FJ1467', 'FJ1468', 'FJ1513'],
);
assert.equal(catalog.rows('right kidney')[0].fma, 'FMA7204');
for (const p of B.anatomy().parts) {
  assert.equal(catalog.request('track ' + p.key)?.key, p.key);
  assert.equal(catalog.path('#world/motion/compare/layers/' + p.key), p.key);
  const single = layers.options(layers.locate(p));
  assert.equal(single.layerSplit.only, p.id);
  assert.equal(single.levels[p.layer], 1);
  assert.equal(
    single.levels.reduce((n, v) => n + v, 0),
    1,
  );
  const ref = layers.target(p, ask.first, 200);
  assert.ok(ref.center.every(Number.isFinite) && ref.size > 0, p.key);
}
