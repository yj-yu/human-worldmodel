'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_arm cooldown_hardware cooldown_gear incline_data incline effort_viewport motion_layers joint_power_data joint_power joint_power_file joint_power_rig joint_power_input joint_power_plot'.split(
  ' ',
))
  require(root + k + '.js');
const S = globalThis.HWMStudio,
  {
    JointPower: P,
    JointPowerRig: J,
    JointPowerData: D,
    JointPowerFile: F,
    CooldownKit: K,
    CooldownGear: H,
  } = S;
const { norm, dot, turn, qx, point, unit, sub, sidePoint } = S.GaitRig.skeleton;
const close = (x, y, t = 1e-6) => assert(Math.abs(x - y) < t, [x, y, t]);
const throws = (fn) => assert.throws(fn, RangeError);
for (const x of [0, 0.7, 1.201, NaN, '1']) throws(() => P.solve(x, 0));
for (const x of [-11, 10.1, NaN, Infinity]) throws(() => P.solve(1, x));
throws(() => S.Incline.reference(3.6, -4));
throws(() => S.Incline.laboratory(3.6, -4));
for (const speed of D.speeds)
  for (const grade of D.degrees) {
    const c = P.solve(speed, grade);
    assert(c.grid);
    assert.equal(c.work.length, 3);
    assert.equal(c.native.series.length, 5);
    for (const series of c.native.series) assert.equal(series.length, 100);
    for (let j = 0; j < 3; j++)
      for (let p of [0, 20, 55, 100]) {
        const q = P.reading(c, p, 70)[j],
          n = P.reading(c, p)[j];
        close(q.power, n.power * 70);
        close(q.angle, n.angle);
        close(q.moment, n.moment * 70);
        close(q.net, q.positive - q.negative);
        if (p === 100) close(q.net, q.gain - q.loss);
      }
  }
const area = P.integral([-1, 0, 2], 2);
close(area.positive, 1);
close(area.negative, 0.5);
close(area.net, 0.5);
const c = P.solve(0.9, -2.5);
assert(!c.grid);
for (let j = 0; j < 3; j++)
  for (let k = 0; k < 150; k++) {
    const v = D.grid
      .slice(0, 2)
      .flatMap((row) => row.slice(1, 3))
      .map((x) => x.power[j][k]);
    close(c.power[j][k], v.reduce((a, b) => a + b) / 4);
  }

const row = F.example();
assert.deepEqual(F.parse(row, 1).samples, P.example().samples);
assert.deepEqual(F.parse('\uFEFF' + row.replaceAll('\r\n', '\n'), 1).samples, P.example().samples);
for (const bad of [
  F.template(),
  row.replace(F.header, 'notes'),
  row.replace('0.000000,', '1.0000,'),
  row.replace('0.000000,', '+SUM(X2),'),
  row.trim().split('\n').slice(0, -1).join('\n'),
  row.replace(/(\n[0-9.]+,)[^,]+/, '$1Infinity'),
  row.repeat(50),
  row.replace(/(\n[0-9.]+,)[^,]+/, '$1-20.1'),
])
  throws(() => F.parse(bad, 1));
throws(() => F.parse(row, 0.8));
throws(() => P.solve(1, 5, P.example()));
throws(() => P.trial([[0], [0], [0]], 1));
const personal = Array.from({ length: 3 }, (_, j) => Array(150).fill(0.124389 + j));
const template = F.template().replaceAll(',,,', ',0.124389,1.124389,2.124389');
const trial = F.parse(template, 0.8);
assert.deepEqual(trial.samples, personal);
throws(() => P.solve(1, -5, trial));
throws(() => P.solve(0.8, 10, trial));
for (let i = 0; i < 2; i++) {
  const q = P.solve(0.8, i ? 5 : -5, trial),
    b = P.solve(0.8, i ? 5 : -5, trial, 'group'),
    f = P.solve(0.8, i ? 5 : -5, trial, 'full');
  for (let j = 0; j < 3; j++) {
    close(q.b[j], (1 + D.b[i][j]) / 2);
    close(b.b[j], 0);
    close(f.b[j], 1);
    close(q.power[j][122] - b.power[j][122], q.b[j] * (f.power[j][122] - b.power[j][122]));
    close(q.angle[j][40], f.angle[j][40]);
  }
  assert.equal(q.actual, null);
  const e = P.solve(1, i ? 10 : -10, P.example());
  assert(e.over && e.actual);
  assert.equal(e.actual[2][0], D.overground.power[i + 1][2][i * 36]);
  assert.equal(P.solve(1, i ? 10 : -10, F.parse(row, 1)).actual, null);
  const out = F.result(e).trim().split('\n');
  assert.equal(out.length, 101);
  assert.equal(out[0].split(',').length, 10);
  for (let record of out.slice(1)) assert(record.split(',').map(Number).every(Number.isFinite));
}
assert.equal(Object.hasOwn(JSON.parse(F.model()), 'samples'), false);
assert.deepEqual(JSON.parse(F.model()).b, D.b);
for (const k of ['treadmill', 'direct', 'local']) {
  for (const d of [-1, 1])
    for (let j = 0; j < 3; j++) {
      const value = P.errors(k, 1, d * (k === 'treadmill' ? 5 : 10), j);
      assert.equal(value.length, 2);
      assert.equal(value[0].length, k === 'treadmill' ? 150 : 100);
      assert(value.flat().every((v) => v >= 0));
      if (k !== 'treadmill') {
        const axis = d > 0 ? 1 : 0;
        const lag = axis * (k === 'local' ? 35 : 36);
        value.forEach((series, h) =>
          series.forEach((v, i) => assert.equal(v, D.validation.phaseMAE[k][h][axis][j][(i + lag) % 100])),
        );
      }
    }
}
const request = S.JointPowerInput.request;
for (const s of [
  '파워',
  '신발 파워',
  '심박과 보행 파워',
  '무릎 통증 계단 내려가기',
  '내리막 30분 걸을 때 무릎 상태',
  '보행 중 혈당',
  'walking joint power after cycling',
  'exercise 10 min downhill knee power',
  null,
])
  assert.equal(request(s), null);
assert.deepEqual(request('체중 70kg, 8도 내리막에서 시속 3.6km로 걸을 때 무릎 파워'), {
  mass: 70,
  speed: 1,
  degrees: -8,
  joint: 1,
});
assert.deepEqual(request('오르막 10% 발목 파워 분할'), { degrees: 5.7, joint: 2, layer: 'split' });
assert.deepEqual(request('평지 보행 관절 파워'), { degrees: 0 });
assert.deepEqual(request('skeleton downhill knee power .8 m/s'), {
  degrees: -10,
  speed: 0.8,
  joint: 1,
  layer: 'skeleton',
});
assert.deepEqual(request('mechanical work at the hip on a 10° incline'), {
  degrees: 10,
  joint: 0,
  tab: 'work',
});
assert.deepEqual(request('관절 파워 보정'), { tab: 'file' });
assert.deepEqual(request('트레드밀 오르막 관절 파워 0.8 m/s 검증'), {
  degrees: 5,
  speed: 0.8,
  design: 'treadmill',
  tab: 'test',
});
assert.deepEqual(request('external ramp power transfer'), { example: true });
for (const s of [
  '관절 파워 오르막 −5도',
  'knee power 18%',
  'hip and knee power',
  '관절 파워 -4° 3°',
  '발목 파워 1.21 m/s',
  '보행 파워 24kg',
  '내리막 오르막 관절 파워',
  '보행 파워 검증 0도',
])
  assert(request(s)?.invalid, s);
assert.equal(request('발목 파워 외부 1.2m/s').invalid, 'sample');
assert.equal(request('외부 관절 파워 +5도').invalid, 'sample');
assert.equal(request('treadmill joint power validation 1.15 m/s').invalid, 'test');
const reg = P.solve(1, -10);
assert.equal(J.trail(reg).length, 3);
assert(J.trail(reg)[2].every((v) => v.p.every(Number.isFinite) && Number.isFinite(v.value)));
for (const layer of J.layers) {
  const frame = J.frame(reg, 41, { layer, detail: layer === 'kit' });
  assert(frame.pose.bones.every(Number.isFinite));
  assert(frame.state.levels.every(Number.isFinite));
  assert(frame.pose.props.indices.length > 0);
  if (layer === 'split') close(frame.state.layerSplit.at, 0.5);
}

const max = { knee: 0, sole: 0, belt: 0, pad: 0, jump: 0, leg: 0, half: 0, bone: 0, anchor: 0 };
const { first, blend } = S.GaitRig.skeleton;
function sole(pose, sample, side) {
  const j = (first(side) + 2) * 8;
  return point(blend(pose.bones.slice(j, j + 8), pose.bones.slice(j + 8, j + 16), sample.toe), sample.p);
}
const sweep = process.argv.includes('--sweep');
const speeds = sweep ? [0.8, 0.9, 1, 1.1, 1.2] : D.speeds;
const degrees = sweep ? Array.from({ length: 81 }, (_, i) => -10 + i * 0.25) : D.degrees;
for (const speed of speeds)
  for (const slope of degrees) {
    const run = P.solve(speed, slope),
      frames = S.GaitRig.compile(J.setup(run));
    const rotation = qx((-slope * Math.PI) / 180);
    const up = turn(rotation, [0, 1, 0]),
      forward = turn(rotation, [0, 0, 1]);
    let prev, old;
    for (let i = 0; i <= 200; i++) {
      const q = i / 2;
      const { pose, centers } = J.frame(run, q, { detail: false });
      assert(pose.bones.every(Number.isFinite));
      const dist = K.heightOfTread(pose.bones, up) - H.stripe;
      assert(dist >= -1e-6);
      max.sole = Math.max(max.sole, Math.abs(dist));
      for (const k of [0, 1]) {
        const j = 8 * (H.feet + k),
          pos = point(pose.bones.slice(j, j + 8), [0.29, -0.223, (2 * k - 1) * 0.707]);
        max.pad = Math.max(max.pad, Math.abs(pos[1] - pose.ground));
        const m = pose.markers[k],
          side = k ? 1 : -1;
        for (const [a, b] of [
          ['hip', 'knee'],
          ['knee', 'ankle'],
        ]) {
          const target = norm(sub(sidePoint(a, side), sidePoint(b, side)));
          const joint = 8 * (first(side) + (a === 'hip' ? 0 : 1)),
            piece = pose.bones.slice(joint, joint + 8);
          const firstP = point(piece, sidePoint(a, side)),
            next = point(piece, sidePoint(b, side));
          if (!k) close(norm(sub(firstP, centers[a === 'hip' ? 0 : 1])), 0, 1e-9);
          const label = i % 2 ? 'half' : 'leg';
          max[label] = Math.max(max[label], Math.abs(norm(sub(m[a], m[b])) - target));
          max.bone = Math.max(max.bone, Math.abs(norm(sub(firstP, next)) - target));
          max.anchor = Math.max(max.anchor, norm(sub(m[a], firstP)), norm(sub(m[b], next)));
        }
        if (!k) {
          const [hip, knee, ankle] = centers;
          close(
            norm(
              sub(
                ankle,
                point(pose.bones.slice((first(-1) + 2) * 8, (first(-1) + 3) * 8), sidePoint('ankle', -1)),
              ),
            ),
            0,
            1e-9,
          );
          const actual = (Math.acos(dot(unit(sub(hip, knee)), unit(sub(knee, ankle)))) * 180) / Math.PI;
          max.knee = Math.max(max.knee, Math.abs(actual - P.at(run.angle[1], q)));
          if (old) max.jump = Math.max(max.jump, norm(sub(m.ankle, old)));
          old = m.ankle;
        }
        if (i % 2 === 0 && prev && m.stance && prev.markers[k].stance) {
          const deltas = [q - 1, q].map((a) => {
            const point = frames[a % 100].feet[k];
            return dot(sub(sole(pose, point, side), sole(prev, point, side)), forward);
          });
          max.belt = Math.max(max.belt, Math.abs((deltas[0] + deltas[1]) / 2 + (speed * run.seconds) / 100));
        }
      }
      if (i % 2 === 0) prev = pose;
    }
  }
console.log(max);
// Discrete IK lengths, subframe marker tracks, actual articulation.
assert(max.leg < 1e-8 && max.half < 0.0003 && max.bone < 1e-7 && max.anchor < 0.0003);
assert(max.knee < 1.8);
assert(max.sole < 0.000051 && max.pad < 1e-6);
assert(max.jump < 0.016);
assert(max.belt < 1e-5);
