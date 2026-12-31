'use strict';
// The actual words, clock, chemistry, 3D rig and aggregates used in Studio.
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of [
  'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt world_view pair_organs tract_view gait_rig',
  'breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock',
  'gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion',
  'motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion',
  'pedal_data pedal_model pedal_transfer_data pedal_transfer pedal_rig pedal_props meal_ride_data meal_ride_model meal_ride_common meal_ride_plot meal_ride_view',
  'cooldown_data cooldown_model cooldown_run',
]
  .join(' ')
  .split(' '))
  require(root + name + '.js');
const S = globalThis.HWMStudio,
  M = S.CooldownModel,
  R = S.CooldownRun,
  A = S.CooldownData,
  D = S.Dynamics;
const near = (a, b, eps = 1e-8) =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) < eps, [a, b].join(' != '));
const row = { R: 68, E: 151, F: 132, P: 162, Q: 158 };
for (const q of [
  '회복 보행 심박 68 151 132 혈압 162 158',
  '회복 걷기 안정 68 종료 151 혈압 162 50초 뒤 맥박 132 수축기 158',
  '쿨다운 안정시 맥박 68 운동 끝 151 혈압 162 50초 132 혈압 158',
  'Active recovery: rest 68, end 151 bpm SBP 162 +50s pulse 132 sbp 158',
  'Cool-down walk pulse 68 151 132 SBP 162 158',
])
  assert.deepEqual(M.request(q), { values: row });
assert.deepEqual(M.request('회복 보행 ai 맥박 151→132 혈압 162→158'), {
  mode: 'netUpdate',
  values: { E: 151, F: 132, P: 162, Q: 158 },
});
assert.deepEqual(M.request('쿨다운 단계 이력 검사 3번 실측'), { mode: 'context', id: 3, step: 1 });
for (const q of [
  '쿨다운 안정 68',
  'cooldown: 501',
  '쿨다운 50초 132',
  '회복 보행 검사 8 실측',
  'cooldown walk rest 70 end 132 50s 101 sbp 112',
  '쿨다운 심박 80 120 202 혈압 200 333',
  'cooldown pulse 74 118 104 then sleep',
  'cooldown ' + '1'.repeat(700),
])
  assert.deepEqual(M.request(q), { invalid: true });
for (const q of ['운동 후 회복', '회복', 'cycle 12 min', 'walk 30 minutes', 'glucose 110', 'cooldowns'])
  assert.equal(M.request(q), null);

const sealed = { R: 68, E: 151, P: 162 };
for (const k of ['F', 'Y', 'Q', 'Z'])
  Object.defineProperty(sealed, k, {
    get: () => {
      throw Error('using future ' + k);
    },
  });
const a = M.issue(4, sealed);
assert.ok(Object.isFrozen(a) && Object.isFrozen(a.before.hr));
assert.throws(() => {
  a.before.hr.value = 0;
});
assert.equal(a.after, null);
assert.equal(a.row.F, undefined);
assert.equal(a.row.Q, undefined);
const b = M.advance(a, row);
const c = M.reveal(b, { Y: 111, Z: 150 });
assert.equal(b.before, a.before);
assert.equal(c.after, b.after);
assert.equal(b.answer, null);
assert.throws(() => M.advance(b, row));
assert.throws(() => M.advance(c, row));
assert.throws(() => M.advance(a, {}));
assert.throws(() => M.reveal(c, { Y: 101 }));
assert.throws(() => M.reveal(b, { Z: 420 }));
near(a.early.hr.value, 139.339874, 1e-6);
near(a.before.hr.value, 118.066416, 1e-6);
near(a.before.sbp.value, 149.434987, 1e-6);
near(b.after.hr.value, 113.396526, 1e-6);
near(b.after.sbp.value, 151.083591, 1e-6);
near(M.predict('netUpdate', row), 111.791643, 1e-6);
const pulseOnly = M.issue(4, { R: 68, E: 151 });
const without = M.advance(pulseOnly, { F: 132 });
assert.equal(without.before.sbp, null);
assert.equal(without.after.sbp, null);
assert.throws(() => M.advance(pulseOnly, { Q: 151 }));
assert.throws(() => M.reveal(pulseOnly, { Z: 140 }));
assert.equal(M.advance(a, { Q: 158 }).after.hr, a.before.hr);
assert.equal(M.advance(a, { Q: 158 }).after.sbp.key, 'pressureUpdate');
assert.equal(M.advance(a, { F: 132 }).after.sbp.key, 'pressurePulse');
assert.throws(() => M.ranges(without, 'fixed', 'scaled'));
assert.throws(() => M.issue(0, row));
assert.throws(() => M.issue(4, { R: 108, E: 121 }));
assert.throws(() => M.issue(4, row, '__proto__'));
assert.throws(() => M.predict('__proto__', row));
assert.throws(() => M.issue(4, { ...row, E: NaN }));
assert.throws(() => M.advance(a, { F: Infinity }));
for (const mode of M.modes)
  for (const method of M.bounds) {
    const token = { E: 148, F: 139, R: 72 };
    const radius = M.radius(mode, token, method);
    assert.ok(radius > 0);
  }
assert.equal(M.ranges(b).joint.covered, 897);
assert.equal(M.ranges(b, 'group').joint, null);
for (const key of Object.keys(A.params.joint)) {
  const sizes = M.joint(row, key);
  const ranges = M.ranges(b, 'fixed', key);
  near(ranges.after.hr[0] + sizes[0], b.after.hr.value);
  near(ranges.after.sbp[1] - sizes[1], b.after.sbp.value);
}
assert.equal(M.stratum({ E: 130, F: 131 }), 'rise');
assert.equal(M.stratum({ E: 130, F: 130 }), 'small');
assert.equal(M.stratum({ E: 130, F: 115 }), 'large');

const ctx = R.generated();
const original = JSON.stringify(ctx.run);
const initial = R.issue(ctx);
const personal = R.issue(ctx, row);
assert.deepEqual(personal.after, b.after);
assert.equal(R.issue(ctx, { R: 68, E: 151 }).before.sbp, null);
for (const state of [initial, a, b, c, without, M.advance(a, { Q: 158 })]) {
  const clock = R.clock(ctx, state);
  const last = clock.paths.at(-1);
  for (const p of clock.paths)
    for (const seconds of [-480, -260, -1, 0, 0.1, 23.125, 49.99999, 50, 75, 90, 109.999, 110]) {
      const f = clock.sample(seconds, p);
      const raw = ctx.get(seconds);
      near(f.stroke * f.hr, 1000 * f.flow);
      near(f.o2Pulse * f.hr, ctx.run.person.mass * f.oxygen);
      for (const k of ['flow', 'oxygen', 'breaths', 'airL', 'breathCount', 'breath', 'tidal', 'ventilation'])
        near(f[k], raw[k]);
      near(f.beat, f.beats % 1);
      if (seconds < 0 || p === 'body') near(f.hr, raw.hr);
      if (seconds >= 0 && seconds < 50 && p !== 'body') near(f.hr, clock.sample(seconds, 'before').hr);
      if (seconds > 1 && seconds < 109 && Math.abs(seconds - 50) > 0.001) {
        const diff =
          (clock.sample(seconds + 0.0005, p).beats - clock.sample(seconds - 0.0005, p).beats) * 60000;
        near(diff, f.hr, 0.0001);
      }
    }
  const first = clock.sample(50, last),
    end = clock.sample(110, last);
  near(first.hr, state.row.F ?? state.early.hr.value);
  near(first.beats, clock.sample(50, 'before').beats);
  near(end.hr, (state.after ?? state.before).hr.value);
  if (state.row.P != null) near(end.sbp, (state.after ?? state.before).sbp.value);
  else near(end.sbp, R.reference(ctx, 110).sbp);
  const events = clock.ticks(52, last);
  assert.ok(events.length >= 8);
  for (const t of events) {
    const beats = clock.sample(t, last).beats;
    near(beats, Math.round(beats), 0.000001);
  }
  assert.throws(() => clock.sample(110.1));
  assert.throws(() => clock.sample(NaN));
  assert.throws(() => clock.sample(0, 'unknown'));
}
assert.equal(original, JSON.stringify(ctx.run));
assert.deepEqual(R.scenario(ctx).events, ctx.run.events);
assert.deepEqual(R.scenario(ctx).pinned, ctx.run.events.slice(0, 3));
assert.equal(JSON.stringify(R.scenario(ctx)).includes('RIDAGEYR'), false);

for (const id of [2, 3, 4, 5, 6, 7])
  for (const mode of M.modes) {
    const original = M.replay(id, mode);
    const updated = M.replay(id, mode, 1);
    const full = M.replay(id, mode, 2);
    assert.equal(original.row.F, undefined);
    assert.equal(updated.row.Y, undefined);
    assert.equal(updated.answer, null);
    assert.equal(M.ranges(full), null);
    assert.deepEqual(full.before, original.before);
    assert.deepEqual(updated.after, full.after);
    assert.throws(() => M.advance(original, { F: 135, Q: 101 }));
    assert.throws(() => M.reveal(updated, { Y: 123 }));
    const publicContext = R.group(id);
    const clock = R.clock(publicContext, updated);
    near(clock.sample(50).hr, A.groups[id].means.F);
    near(clock.sample(110).hr, A.groups[id].predictions[mode].mean);
    const csv = R.csv(updated);
    assert.ok(!csv.includes(full.answer.Y.toFixed(6)));
    assert.ok(R.csv(full).includes(full.answer.Y.toFixed(6)));
  }
assert.throws(() => M.replay(1));
assert.throws(() => R.clock(R.group(4), b));
assert.throws(() => M.replay(4, 'context', 3));
assert.ok(!R.csv(b).includes('111.000000'));
assert.ok(R.csv(c).includes('111.000000'));
assert.ok(
  R.csv(M.advance(a, { Q: 158 }))
    .trim()
    .split('\n').length === 6,
);

const multiple = D.plan({}, [...R.workload(6, 2), ...R.workload(3, 16)], 32);
assert.equal(R.locate(multiple, 9).id, 6);
const linked = R.fromDay(multiple, 23);
assert.equal(linked.at, 16);
near(linked.seed.E, multiple.data.hr[24]);
assert.equal(R.locate(D.plan({}, R.workload(3).slice(0, 3), 8), 1), null);
assert.equal(
  R.locate(
    D.plan(
      {},
      R.workload(3).map((e) => ({ ...e, amount: Number(e.amount.toFixed(2)) })),
      10,
    ),
    1,
  ).id,
  3,
);
assert.equal(
  R.locate(
    D.plan(
      {},
      R.workload(3).map((e) => ({ ...e, grade: 0 })),
      10,
    ),
    1,
  ),
  null,
);
const motion = R.motion(ctx);
for (const seconds of [-480, -360, -180, 0, 0.623, 3.147, 40, 50, 99.5, 110]) {
  const f = motion.pose(seconds),
    p = f.pose;
  assert.equal(p.bones.length, S.ReachRig.joints * 8);
  assert.ok(p.bones.every(Number.isFinite));
  assert.ok(f.phase >= 0 && f.phase < 100);
  assert.ok(p.markers[0].knee.every(Number.isFinite));
  if (seconds >= 2) near(f.angle, 0);
}
for (const t of [-360, -180, 0, 50]) {
  const v = motion.settings(t - 1e-9),
    u = motion.settings(t);
  near(u.steps, v.steps);
  near(u.travel, v.travel);
  near(u.angle, v.angle);
}
near(R.cuffFill(17), 1);
near(R.cuffFill(77), 1);
for (const t of [-1, 0, 10, 50, 60, 70, 110]) near(R.cuffFill(t), 0);
console.log('Paired clocks, time-locked forecasts, missing channels, protocol replay, exports and gait OK');
