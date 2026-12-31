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
  'exercise_step_data exercise_step_model exercise_step_run exercise_step_mask',
  'cooldown_kit',
  'micro_mesh micro_spheres micro_render cooldown_data cooldown_model cooldown_run cooldown_arm cooldown_cut cooldown_hardware cooldown_gear',
  'effort_viewport cooldown_scene cooldown_plot cooldown_view cooldown_lab',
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

{
  const V = S.CooldownView,
    P = S.CooldownPlot;
  const export1 = M.exportModel();
  assert.equal(export1.lock, A.lock);
  for (const k of ['netInitial', 'netUpdate']) assert.equal(export1.models[k].net.length, 3);
  assert.equal(export1.example.output.netUpdate, M.predict('netUpdate', row));
  assert.equal(export1.groups, undefined);
  assert.equal(export1.scores, undefined);
  assert.equal(M.restart(a), a);
  assert.deepEqual(M.support('initial', sealed), M.support('netInitial', c.row));
  assert.deepEqual(M.support('initial', a.row), M.support('early', c.row));
  assert.deepEqual(M.support('update', b.row), M.support('netUpdate', c.row));
  assert.equal(M.support('netUpdate', row).unusual, false);
  assert.equal(M.support('netUpdate', { R: 64, E: 155, F: 164 }).unusual, true);
  assert.throws(() => M.support('early', { R: 65 }));
  assert.throws(() => M.support('update', a.row));
  const returned = M.restart(c);
  assert.deepEqual(returned, a);
  assert.equal(returned.before, a.before);
  assert.deepEqual(M.advance(returned, row), b);
  assert.throws(() => M.restart(M.replay(4)));
  for (const lang of [0, 1]) {
    const t = (ko, en) => [ko, en][lang];
    const words = V.words(t);
    const html = S.CooldownLab.markup({ t });
    const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
    assert.ok(ids.length > 64 && new Set(ids).size === ids.length);
    assert.ok(!/undefined|NaN|Infinity|\[object Object\]/.test(html));
    for (const mode of M.modes) {
      for (const key of Object.keys(words.study)) {
        const view = V.report(t, words, key, mode);
        assert.ok(view.includes('<table'));
        assert.ok(!/undefined|NaN|Infinity/.test(view));
      }
    }
    for (const entry of [
      a,
      b,
      c,
      M.advance(a, { Q: 138 }),
      M.advance(a, { F: 125 }),
      M.reveal(a, { Z: 135 }),
      M.issue(4, { R: 68, E: 133 }),
      M.replay(4),
      M.replay(4, 'update', 1),
      M.replay(4, 'netUpdate', 2),
    ]) {
      const run = R.clock(entry.group ? R.group(4) : ctx, entry);
      const bands = M.ranges(entry);
      for (const k of ['hr', 'sbp']) {
        const table = V.records(t, words, entry, bands, k);
        assert.ok(!/undefined|NaN|Infinity/.test(table));
        const info = V.comparison(t, words, entry, k);
        if (!entry.before[k] || entry.group) assert.equal(info, null);
        else assert.ok(!/undefined|NaN|Infinity/.test(info.html) && info.html.includes('MAE'));
        if (!entry.before[k]) continue;
        if (entry.group) assert.equal(table.includes('MAE</th>'), !!entry.after);
        else {
          const { covered, text } = V.coverage(t, entry, bands, 'fixed', k, null);
          assert.ok(covered.endsWith('%') && text.includes('/'));
        }
        for (const start of [-480, 0]) {
          const chart = P.trace(run, k, bands, start, !!lang);
          assert.ok(!/undefined|NaN|Infinity/.test(chart));
          assert.ok(chart.includes('id="cd-tick"'));
          for (const s of [start, 0, 50, 110]) {
            const svg = { getBoundingClientRect: () => ({ left: 8, width: 270 }) };
            near(P.seek(svg, 8 + P.x(s, start) / 2, start), s);
          }
        }
      }
    }
    for (const joint of Object.keys(A.scores.joint)) {
      const out = V.jointResult(t, c, M.ranges(c, 'fixed', joint));
      assert.ok(out.includes(A.scores.joint[joint].covered + ' / 1120'));
      assert.ok(!/undefined|NaN|Infinity/.test(out));
    }
  }
  for (const step of [0, 1, 2]) {
    const rows = R.csv(M.replay(4, 'context', step))
      .trim()
      .split('\r\n')
      .slice(1);
    assert.equal(rows.length, step ? 6 : 4);
    for (const line of rows) {
      const data = line.split(',');
      const open = step === (+data[4] === 50 ? 1 : 2) || step === 2;
      for (const ix of [11, 12, 13]) assert.equal(!!data[ix], open);
    }
  }
  assert.deepEqual(M.exportModel(), export1);
}

console.log('Paired clocks, time-locked forecasts, missing channels, protocol replay, exports and gait OK');

// Check both actual atlases in their own upper-arm frame. A test of
// mirror symmetry alone would pass if one side was simply copied.
{
  const A = S.CooldownArm,
    C = S.CooldownCut;
  assert.throws(() => A.forSide(0));
  const areas = [
    [17.2307939, 17.0135195, 18.3627877, 18.9054709, 20.0639782],
    [16.5345146, 17.7497124, 19.1964582, 20.3295558, 21.4250054],
  ];
  for (const [index, side] of [-1, 1].entries()) {
    const arm = A.forSide(side);
    assert.throws(() => arm.section(90));
    assert.equal(arm.pivot, side === -1 ? 7 : 13);
    assert.equal(arm.ids.artery, side === -1 ? 213 : 178);
    for (const [i, h] of arm.levels.entries()) {
      const { byId, metrics: m } = arm.section(h);
      assert.equal(byId[1781].rings.length, 2);
      near(m.area, areas[index][i], 1e-5);
      near((Math.PI * m.diameter ** 2) / 4, m.area);
      near(arm.local(m.center)[1], h);
      assert.ok(m.center[0] * side > 0.18 && m.perimeter > 294 && m.perimeter < 320);
      const pt = arm.sleeve(arm.pickup(h), h, 3);
      const local = arm.local(pt);
      arm.world(...local).forEach((x, j) => near(x, pt[j]));
      // The two pickups use the radial line through the measured centroid.
      const [x, z] = byId[arm.ids.artery].center;
      near((x + 6) * (local[2] + 9), (z + 9) * (local[0] + 6), 1e-6);
      near(Math.hypot(...arm.wrap(0, h).map((q, j) => q - arm.wrap(1, h)[j])), 0);
      const list = C.compile(h, side);
      assert.equal(list.length, 27);
      for (const { mesh: v } of list) {
        for (const buf of [v.positions, v.normals, v.values]) assert.ok(buf.every(Number.isFinite));
        assert.equal(v.positions.length, v.normals.length);
        assert.equal(v.positions.length, v.values.length);
        assert.ok(v.indices.length > 0 && v.indices.every((j) => 3 * j < v.positions.length));
      }
      for (const [j, id] of arm.parts.entries()) {
        const item = byId[id];
        for (const ring of item.rings) {
          const q = C.triangles(ring);
          // Sum positive triangle areas and compare with the line integral.
          let total = 0;
          for (let k = 0; k < q.length; k += 3) {
            const [a, b, c] = q.slice(k, k + 3).map((n) => ring[n]);
            const ds = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
            assert.ok(ds > 0);
            total += ds;
          }
          near(total, arm.area(ring));
        }
        // The clipped skin side walls cannot include an adjacent torso.
        const v = list[1 + 2 * j].mesh.positions;
        for (let k = 0; k < v.length; k += 3) {
          assert.ok(Math.hypot(v[k], v[k + 1]) < 79);
          assert.ok(v[k + 2] >= -22.00005 && v[k + 2] < 1);
        }
      }
      const focus = arm.ids.artery;
      const cam = C.camera(512, 448, { ...C.initial('arm'), gap: 0.8, h, focus, side });
      const p = cam.project(C.anchor(h, focus, 0.8, side));
      near(p[0], 256, 1e-4);
      near(p[1], 224, 1e-4);
    }
  }
}

// Contact is solved in belt coordinates at the instantaneous incline.
// Exercise observation updates never move the feet or the equipment.
{
  const H = S.CooldownGear,
    K = S.CooldownKit,
    G = S.GaitRig.skeleton;
  const dist = (a, b) => G.norm(G.sub(a, b));
  const on = (p, j, v) => G.point(p.bones.subarray(8 * j, 8 * j + 8), v);
  assert.equal(H.pads.length, 4);
  assert.equal(H.rig.joints, H.count);
  const scene = motion.pose(-30.2);
  const small = H.mesh(),
    full = H.mesh(-1, true);
  assert.ok(full.indices.length > 3 * small.indices.length);
  for (const m of [
    small,
    full,
    H.mesh(1, false, 'pads'),
    H.mesh(-1, true, 'cuff'),
    H.mesh(-1, false, 'deck'),
  ]) {
    assert.ok(m.vertices.every(Number.isFinite));
    assert.ok(m.indices.every((j) => j < m.count));
    assert.equal(m.vertices.length, m.count * 12);
    assert.equal(m.weights.length, m.count * 8);
    let invalid = 0;
    for (let j = 0; j < m.count; j++) {
      const k = j * 8;
      if (
        m.weights[k + 4] + m.weights[k + 5] + m.weights[k + 6] !== 255 ||
        m.weights[k] >= H.count ||
        m.weights[k + 1] >= H.count ||
        m.weights[k + 2] >= H.count
      )
        invalid++;
      if (Math.abs(Math.hypot(...m.vertices.subarray(j * 12 + 3, j * 12 + 6)) - 1) > 1e-5) invalid++;
    }
    assert.equal(invalid, 0);
  }
  const stages = [R.motion(R.generated({}, 2)), motion, R.motion(R.generated({}, 8))];
  for (const kin of stages) {
    for (const t of [
      -417, -360, -359.32, -181, -179.46, -49.1, -0.6, -0.02, 0, 0.2, 0.41, 0.63, 1.15, 17, 40.13, 50, 77.113,
      110,
    ]) {
      const p = kin.pose(t),
        saved = p.pose.bones.slice();
      const up = G.turn(G.qx((-p.angle * Math.PI) / 180), [0, 1, 0]);
      const a = H.wear(p, R.cuffFill(t));
      assert.ok(a.contacts.every(Number.isFinite));
      assert.equal(a.bones.length, H.count * 8);
      near(K.clearance(a.bones, up), -0.0016, 1e-6);
      near(G.dot(on(a, H.deck, [0, 0, 0.71]), up), 0, 1e-6);
      near(dist(on(a, H.belt, [0, 0, 0]), [0, 0, 0]), p.travel % H.pitch, 1e-6);
      for (const [j, sign] of [-1, 1].entries()) {
        const center = [0, -0.048, sign * H.depth];
        near(dist(on(a, H.roller + j, center), on(a, H.deck, center)), 0, 1e-6);
        near(on(a, H.feet + j, [0, -0.223, sign * 0.707])[1], a.ground, 1e-6);
      }
      assert.deepEqual(p.pose.bones, saved);
    }
  }
  for (const side of [-1, 1]) {
    const a = H.wear(scene, 0, side, false, 'cuff'),
      b = H.wear(scene, 1, side, false, 'pads');
    const n = 8 * H.cells;
    assert.equal(a.props, b.props);
    assert.deepEqual(a.bones.slice(0, n), b.bones.slice(0, n));
    const p = H.anchors(a),
      q = H.anchors(b);
    near(dist(p.artery, q.artery), 0);
    near(dist(p.dial, q.dial), 0.0048, 1e-6);
    assert.ok(a.side * p.dial[0] > 0.155);
    for (let i = 0; i < H.sectors; i++)
      near(dist(on(a, H.cells + i, [0, 0, 0]), on(b, H.cells + i, [0, 0, 0])), 0.0048, 1e-6);
  }
  assert.throws(() => H.wear(scene, 1.01));
  assert.throws(() => H.mesh(1, false, 'unknown'));
  const base = small.vertices.slice();
  const { vent } = small;
  const skin = S.Body.anatomy().byId[1781];
  const shot = H.wear(scene, 1);
  for (const ml of [0, 550, 2500]) {
    const c = S.Thorax.expansion(ml);
    const moved = vent.project(small, c);
    let motion = 0;
    // Every lead and pad tracks the skin excursion; the belt stays still.
    for (let j = vent.first; j < vent.end; j += 7) {
      const k = 12 * j;
      const offsets = [];
      S.Thorax.field(skin, ...base.subarray(k, k + 3), offsets);
      for (let d = 0; d < 3; d++) {
        const delta = moved.vertices[k + d] - base[k + d];
        near(delta, offsets[d] + offsets[d + 3] * c.t, 1e-6);
        motion = Math.max(motion, Math.abs(delta));
      }
    }
    if (ml === 2500) assert.ok(motion > 0.025);
    assert.deepEqual(moved.vertices.subarray(0, 12 * vent.first), base.subarray(0, 12 * vent.first));
    const output = H.rig.deform(moved, shot);
    assert.ok(output.vertices.every(Number.isFinite));
    const [first, last] = small.trackShadow;
    const shadow = Array.from({ length: last - first }, (_, i) => output.vertices[12 * (first + i) + 9]);
    assert.ok(Math.max(...shadow) > Math.min(...shadow));
  }
  assert.deepEqual(base, small.vertices);
  const skinLayer = S.Body.anatomy().layers[0];
  const untouched = S.ReachRig.deform(skinLayer, shot, 0, 0).vertices.slice();
  const kit = H.rig.deform(skinLayer, shot, 0, 0);
  assert.ok(kit.count > skinLayer.count && kit.vertices.every(Number.isFinite));
  assert.deepEqual(S.ReachRig.deform(skinLayer, shot, 0, 0).vertices, untouched);
}
console.log('Independent arm sections, breathing contacts, sleeve, walking kit and angled deck OK');
