'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of [
  'math atlas_data atlas_details skin_model atlas_renderer world_data body food_data foods dynamics prompt world_view session cardio_clock',
  'gait_data gait_rig gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig',
  'run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion',
  'body_finish achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_hardware cooldown_gear',
  'stairs_data stairs_rig stairs_stage',
]
  .join(' ')
  .split(' '))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { Dynamics: D, WorldStride: W, StairsRig: R, StairsStage: T, ScenarioPrompt: P } = S;
const eq = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y);
const e = (direction, changes = {}) => D.makeEvent('stairs', 2, { direction, rise: 150, ...changes });
const p = D.personOf({ mass: 70 });
const doses = [];
for (const direction of ['up', 'both', 'down']) {
  const stair = e(direction);
  const c = D.stairsCost(stair, p.mass);
  const h = direction === 'both' ? 0 : direction === 'up' ? 1 : -1;
  eq(c.ascent - c.descent, 15 * h);
  eq(c.ascent + c.descent, 15);
  eq(c.work, 171.675 * h);
  eq(c.oxygen, 24.455 + h * 9.045);
  eq(c.oxygen, D.demand(stair, p.mass));
  const r = D.plan(p, [stair], 10);
  const { data: d } = r;
  const f = D.thermalAt(r, 2);
  eq(f.work, c.work);
  eq(f.generated + f.work, f.metabolic);
  eq(D.thermalAt(r, 5).work, 0);
  assert.equal(W.sample(r, 2), null);
  assert.equal(W.sample(r, 6), null);
  assert.deepEqual([...d.stepRate], [0, 0, 0, 100, 100, 100, 0, 0, 0, 0, 0]);
  assert.deepEqual([...d.steps], [0, 0, 0, 100, 200, 300, 300, 300, 300, 300, 300]);
  const live = S.LiveMotion.compile(r);
  const ref = live.frame(221);
  assert.equal(ref.pose.bones.length, 8 * S.ReachRig.joints);
  assert.ok(ref.pose.bones.every(Number.isFinite));
  eq(ref.state.steps, (101 * 100) / 60);
  assert.equal(ref.pose.stairs, true);
  assert.deepEqual(ref.channels, []);
  assert.equal(ref.item.group.stairs.rise, 146);
  assert.equal(ref.item.group.stairs.direction, direction === 'both' ? 'down' : direction);
  assert.equal(live.frame(209.99).item.group.stairs.direction, direction === 'both' ? 'up' : direction);
  assert.equal(live.frame(120).pose.stairs, true);
  assert.equal(live.frame(300).pose, null);
  assert.deepEqual(live.frame(221).pose.bones, ref.pose.bones);
  doses.push([d.oxygen[5], d.hr[5], d.energy[5], d.ventilation[5]]);
}
for (let i = 0; i < doses[0].length; i++) {
  assert.ok(doses[0][i] > doses[1][i] && doses[1][i] > doses[2][i]);
}
for (const [key, invalid] of Object.entries({
  direction: [null, 'left', 1, 0],
  rise: [null, 89, 201, 146.1, NaN, '150'],
  amount: [19, 151, 20.2, Infinity, '91'],
  duration: [-1, 0, 1.1, 181],
  grade: [0],
  rpm: [70],
})) {
  for (const value of invalid) assert.throws(() => D.check([e('up', { [key]: value })]), RangeError);
}
assert.throws(() => D.check([e('up'), D.makeEvent('walk', 4)]));
assert.throws(() => D.makeEvent('walk', 0, { direction: 'down' }));
assert.throws(() => D.makeEvent('run', 0, { rise: 100 }));
for (const size of R.sizes) {
  for (const direction of ['up', 'down']) {
    const g = R.reference(direction, size, 'loop');
    eq(D.stairsCost(e(direction, { rise: size }), 70).depth, g.depth);
    const a = T.dayPose(g, 41),
      b = T.dayPose(g, 69);
    assert.equal(a.props, b.props);
    assert.deepEqual(
      S.Footing.pads(a).feet.map((f) => f.stance),
      a.legs.map((l) => l.stance),
    );
    // The default day projection fits the crown and both shoe contact
    // proxies across a complete cycle and across the reference heights.
    const view = S.Body.frame({ ...S.Body.initialView(), yaw: -1.16, zoom: 0.817, pitch: -0.092 }, 640, 610);
    for (let phase = 0; phase < 100; phase += 2.5) {
      const pose = T.dayPose(g, phase);
      const pads = S.Footing.pads(pose);
      const head = S.GaitRig.point(pose.bones.subarray(16, 24), [0, 1.728, -0.011]);
      const all = [head, ...pads.feet.flatMap((f) => [f.toe, f.heel, f.ball])];
      for (const x of all) {
        const [a, b] = view.project(x);
        assert.ok(a > 0 && a < 640 && b > 2 && b < 608, [phase, direction, size, a, b].join('/'));
      }
    }
    const { count, vertices: v, weights: w, indices } = a.props;
    assert.ok(v.every(Number.isFinite) && count > 0 && indices.every((j) => j < count));
    for (let i = 0; i < w.length; i += 8) {
      assert.ok(w[i + 4] + w[i + 5] + w[i + 6] + w[i + 7] === 255);
      assert.ok(w[i] < 58 && w[i + 1] < 58 && w[i + 2] < 58 && w[i + 3] < 58);
    }
    assert.equal(w[0], S.ReachProps.still);
    const idx = 8 * S.ReachProps.still;
    const xyz = S.GaitRig.skeleton.point(a.bones.subarray(idx, idx + 8), [0, 0, 0]);
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(a.offset[j] - xyz[j]) < 1e-6);
  }
}
const mixed = [
  D.makeEvent('walk', 0, { duration: 1 }),
  D.makeEvent('stairs', 1, { duration: 2, rise: 117 }),
  D.makeEvent('run', 3, { duration: 2 }),
  D.makeEvent('stairs', 5, { duration: 1, direction: 'down' }),
];
const r = D.plan(p, mixed, 9),
  run = S.LiveMotion.compile(r);
for (const m of [58.9, 59.99, 60, 179.98, 180, 181.3, 299.6, 300, 359.9]) {
  const f = run.frame(m);
  if (m === 180) {
    assert.equal(f.transition, 'start');
    assert.equal(f.pose, null);
    continue;
  }
  assert.ok(f.pose.bones.every(Number.isFinite));
  assert.equal(!!f.pose.stairs, (m >= 60 && m < 180) || m >= 300);
}
const round = P.parse('초코파이 두 개 먹고 30분 뒤 계단 3분 오르고 2분 내려가기');
assert.equal(round.focus, 'glucose');
assert.equal(round.events[0].kind, 'meal');
assert.deepEqual(
  round.events.slice(1).map((x) => [x.direction, x.at, x.duration]),
  [
    ['up', 35, 3],
    ['down', 38, 2],
  ],
);
for (const phrase of [
  '계단 3분 오르고 2분 내려가기',
  '계단 오르기 3분, 내려가기 2분',
  'climb stairs for 3 minutes at 100 steps/min, then descend for 2 min',
]) {
  const plan = P.parse(phrase);
  assert.deepEqual(
    plan.events.map((x) => [x.direction, x.at, x.duration]),
    [
      ['up', 0, 3],
      ['down', 3, 2],
    ],
  );
}
for (const phrase of [
  '계단 왕복 3분 높이 15cm 분당 90걸음',
  'climb up and down stairs for 3 minutes at 90 spm with 150 mm risers',
]) {
  const out = P.parse(phrase);
  assert.deepEqual(out.events, [{ ...e('both', { amount: 90 }), at: 0 }]);
  assert.deepEqual(out.assumptions, [[]]);
  assert.equal(out.focus, 'oxygen');
}
assert.equal(P.parse('계단 3분 오르고 2분 쉬고 4분 내려가기').events[1].at, 5);
assert.equal(P.parse('walk down stairs for 4 min').events[0].direction, 'down');
assert.equal(P.parse('계단 3분 225걸음').events[0].amount, 75);
assert.equal(P.parse('계단 5분 내려가고 혈당').focus, 'glucose');
for (const phrase of [
  '계단 2분 분당 170걸음',
  '계단 100걸음 100spm 3분',
  '계단 3분 30cm',
  '계단 안 오르기',
  '계단에서 넘어짐',
  '계단 2분 20.5spm',
  'no stairs after lunch',
  'stairs 5 km/h',
  '계단 2분 111mm 124mm',
  'stairs 2 min 3 W',
]) {
  assert.equal(P.parse(phrase).ok, false, phrase);
}
for (const ko of [true, false]) {
  const l = S.WorldView.strings(ko);
  assert.equal(l.eventName('stairs'), ko ? '계단' : 'Stairs');
  assert.ok(l.eventLine(e('both')).includes(ko ? '왕복' : 'Round trip'));
}

// The motion lab and the daily engine must use exactly the same exposure.
for (const key of 'meal_stairs_data stairs_run stairs_plot stairs_view stairs_lab'.split(' '))
  require(root + key + '.js');
const C = S.StairsRun,
  M = S.MealStairsData;
assert.equal(C.locate(r, 4), 1);
assert.equal(C.locate(r, 6), 3);
assert.equal(C.locate(D.plan(p, [], 15), 0), -1);
const pair = C.compare(p, mixed, 1, 540);
assert.deepEqual(
  pair.base.events,
  mixed.filter((_, i) => i !== 1),
);
assert.deepEqual(pair.current.events, mixed);
assert.equal(pair.current.person.mass, p.mass);
const series = C.series(pair, 'glucose');
assert.equal(series[0].with, series[0].without);
assert.equal(series[0].at, 0);
assert.equal(series.at(-1).at, 18);
assert.equal(C.transfer(pair, 'hr', 2).stairsStart, 540);
assert.equal(C.transfer(pair, 'hr', 2).pinned.length, 3);
assert.throws(() => C.transfer(pair, 'other', 2));
assert.throws(() => C.compare(p, mixed, 0, 480));
assert.throws(() => C.compare(p, mixed, 7, 480));
assert.throws(() => C.windowAt(pair, 'flight', NaN));
assert.throws(() => C.windowAt(pair, 'missing'));
assert.throws(() => C.meal(0));
assert.throws(() => C.meal(2));
assert.throws(() => C.readout(2));
assert.equal(C.studyCSV().trim().split('\r\n').length, 17);
assert.equal(C.dayCSV(pair).trim().split('\r\n').length, pair.current.n + 2);
for (const fn of [C.dayCSV, C.studyCSV]) assert.doesNotMatch(fn(pair), /undefined|NaN|null|Infinity/);
for (const d of [1, 3, 10]) {
  const trial = C.meal(d);
  const k = 45;
  assert.equal(trial.e.at, 43 - d);
  assert.equal(trial.end, 43);
  assert.equal(trial.current.start, 540);
  assert.equal(trial.current.person.mass, M.profile.mass);
  assert.equal(trial.current.data.steps[k], 100 * d);
  assert.equal(trial.base.data.steps[k], 0);
  for (const metric of ['glucose', 'insulin']) {
    const f = trial.current.data[metric];
    const b = trial.base.data[metric];
    const value = C.readout(d, metric, true),
      abs = C.readout(d, metric, false);
    assert.ok(Math.abs(abs.forecast - (f[k] - f[0])) < 1e-6);
    assert.ok(Math.abs(value.forecast - (f[k] - b[k])) < 1e-6);
    assert.equal(value.observed, M.study[metric].printed[C.doses.indexOf(d) - 1]);
    assert.equal(abs.observed, M.study[metric].absolute[C.doses.indexOf(d)]);
  }
  const start = C.windowAt(trial, 'loop');
  for (const t of [0, 1, 29.95, d * 30 - 0.01, d * 30, d * 60 - 1, d * 60]) {
    const f = C.frame(trial, start, t);
    assert.equal(f.win.g.direction, t < 30 * d ? 'up' : 'down');
    eq(f.air.seconds, t + 60 * trial.e.at);
    eq(f.air.steps, f.steps);
    eq(f.steps, (t * 100) / 60);
    assert.ok(f.pose.bones.every(Number.isFinite));
    if (t % 60 === 0)
      for (const x of ['hr', 'oxygen', 'breaths', 'ventilation', 'flow'])
        eq(f.air[x], trial.current.data[x][trial.e.at + t / 60]);
  }
}
for (const direction of ['both', 'up', 'down']) {
  for (const amount of [20, 87, 150]) {
    const day = C.compare(
      p,
      [D.makeEvent('stairs', 0, { direction, amount, duration: 1, rise: 153 })],
      0,
      480,
    );
    for (const start of [0, 29, 30, 45, 60]) {
      const win = C.windowAt(day, 'flight', start);
      const posed = C.focus(day, 'flight', start, 2.83);
      eq(C.phaseAt(posed.win, posed.seconds), 2.83);
      assert.ok(posed.win.from <= start + 1e-9 && posed.win.to >= start - 1e-9);
      for (const phase of [0.01, 1.2, 1.95]) {
        const active = C.focus(day, 'loop', start, phase);
        const next = C.frame(day, active.win, active.seconds);
        eq(next.index, phase);
        assert.equal(next.win.g.direction, win.g.direction);
        assert.ok(Math.abs(next.seconds - start) <= active.win.length + 1e-8);
      }
      eq(win.length, 300 / amount);
      assert.ok(win.to - win.from <= 60 && win.from >= 0 && win.to <= 60 + 1e-9);
      assert.equal(win.g.rise, 146);
      if (direction === 'both') assert.ok(win.to <= 30 + 1e-9 || win.from >= 30);
      for (const i of [0, 0.1, 1, 2, 2.83, 4.9, 5]) {
        const f = C.frame(day, win, C.atStep(win, i));
        eq(f.index, i);
        eq(f.seconds, win.from + R.time(win.g, i) / win.rate);
      }
    }
  }
}
const parsed = S.StairsLab.request('초코파이 두 개 먹고 30분 뒤 계단 3분 3D');
assert.equal(parsed.proposed.events.at(-1).at, 35);
assert.equal(S.StairsLab.request('계단 3분'), null);
assert.equal(S.StairsLab.request('3D stairs knee').layer, 'knee');
assert.equal(S.StairsLab.request('식후 계단 연구').tab, 'meal');
assert.ok(S.StairsLab.request('계단 3D 12mm').invalid);
assert.ok(S.StairsLab.request('stairs 3D with knee pain').invalid);
assert.equal(S.StairsLab.request('무릎 운동'), null);
for (const ko of [true, false]) {
  const markup = S.StairsLab.markup(S.WorldView.strings(ko));
  const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.doesNotMatch(markup, /https?:\/\/|undefined|NaN/);
}
