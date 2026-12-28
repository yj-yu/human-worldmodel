'use strict';
const assert = require('node:assert/strict');
// Follow a selected bite across two clocks and the actual atlas junction.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace bite_passage bolus_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  P = S.BitePassage,
  D = S.Dynamics,
  C = S.MotionCompare,
  Z = S.MotionBite;
const input = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
const meal = S.ScenarioPrompt.parse(input, { start: 480, height: 175, after: 0, inspectBody: true }),
  a = D.plan({ renal: D.kidney() }, meal.events, 360),
  trial = S.WalkDay.trial(a),
  session = S.SitMotion.compile(a, true),
  paired = C.breaks(trial, session),
  clips = Z.clips(trial, session, paired.peer),
  clip = clips[0].list[0];
const close = (x, y, tol = 2e-8) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < tol, x + ' vs ' + y);
const program = Z.program(clip),
  model = S.BitePassage.program(program);

assert.deepEqual(
  P.request(input + ', 시작 20분 후 물 400mL 추가해서 비교해줘, 마지막 한입이 위로 내려가는 과정 보여줘'),
  {
    text: input,
    options: { mode: 'water', water: 400, drinkAt: 20 },
    signal: 'bladder',
    ordinal: -1,
  },
);
for (const [s, n] of [
  ['첫 한입이 위로 내려가는 모습 보여주세요', 1],
  ['18번째 한 입 식도 통과', 18],
  ['한입 위까지 따라가줘', null],
  ['trace a bite through the oesophagus', null],
  ['follow the last bite to the stomach.', -1],
  ['show me the 3rd bite through the esophagus!', 3],
]) {
  assert.deepEqual(P.request(s), { text: '', ordinal: n });
}
for (const text of [
  input,
  '한입 소화',
  '0번째 한입 식도 통과',
  '첫 한입 위까지 그리고 물 2컵',
  'follow the first bite through the esophagus tomorrow',
  '가'.repeat(481) + ' 그리고 한입 식도 통과',
  null,
])
  assert.equal(P.request(text), null);
for (const q of [-1, 1.5, 3, NaN]) assert.throws(() => P.program(program, q), RangeError);
for (const p of [null, {}, { ...program, handoff: program.end + 1 }])
  assert.throws(() => P.program(p), RangeError);
for (const t of [NaN, Infinity, -Infinity]) assert.throws(() => model.read(t), RangeError);
for (const f of [-0.1, 0.91, NaN]) assert.throws(() => model.fraction(f), RangeError);
const trialBefore = JSON.stringify([a.events, program.dose, a.data]);
const total = (xs) => xs.reduce((a, b) => a + b, 0);
assert.equal(clips[0].list.length, 36);
for (const c of clips[0].list) {
  const x = Z.program(c, c.i % 3),
    tr = P.program(x, 2 - (c.i % 3));
  close(tr.at, x.handoff);
  close(x.read(tr.at).taken, c.dose.grams);
  close(x.read(tr.at).mouth, 0);
  close(tr.read(tr.half).inStomach * 2, c.dose.grams);
  close(tr.read(tr.end).inTube, c.dose.grams * 0.1);
}
for (const [q, t90] of [8, 11.7, 16.7].entries()) {
  const tr = P.program(program, q);
  assert.equal(tr.end, t90);
  assert.equal(tr.fraction(0), 0);
  assert.equal(tr.fraction(0.9), t90);
  close(tr.read(tr.half).entered, 0.5);
  assert.deepEqual(tr.read(-1), tr.read(0));
  assert.deepEqual(tr.read(60), tr.read(t90));
  let prev = 0;
  for (let j = 0; j <= Math.round(100 * t90); j++) {
    const s = tr.read(j * 0.01);
    close(total(s.regions), 1);
    assert.ok(s.regions.every((v) => v >= 0 && v <= 1));
    close(s.inTube + s.inStomach, 13);
    close(s.inStomach, 13 * s.entered);
    close(total(s.portions), 13);
    close(total(s.carbs), 300 / 36);
    close(total(s.sugars), 168 / 36);
    for (let i = 0; i < 4; i++) {
      close(s.portions[i], s.regions[i] * 13);
      close(s.carbs[i], (s.regions[i] * 300) / 36);
      close(s.sugars[i], (s.regions[i] * 168) / 36);
    }
    assert.ok(s.entered >= prev);
    prev = s.entered;
  }
  close(prev, 0.9);
}
const unknown = P.program({ ...program, dose: null }),
  u = unknown.read(unknown.end);
close(u.entered, 0.9);
for (const key of ['grams', 'carbs', 'sugars', 'portions', 'inTube', 'inStomach']) assert.equal(u[key], null);
async function csv(pass, known) {
  const rows = (await pass.csv().text())
    .trim()
    .split('\r\n')
    .map((x) => x.split(','));
  const keys = rows.shift();
  assert.equal(keys.length, 19);
  assert.equal(rows.length, Math.round(100 * pass.end) + 1);
  for (const [j, values] of rows.entries()) {
    assert.equal(keys.length, values.length);
    const rec = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
    close(+rec.seconds_since_proximal_peak, j / 100);
    assert.equal(rec.reference_doi, '10.4103/ijnm.ijnm_204_19');
    close(+rec.stomach_fraction, pass.read(j / 100).entered);
    if (known) {
      assert.equal(rec.unit, 'g');
      close(+rec.portion_count, 36);
      close(+rec.portion_number, 1);
      close(+rec.stomach_amount + +rec.esophagus_amount, 13);
    } else {
      for (const k of [
        'unit',
        'portion',
        'portion_number',
        'portion_count',
        'portion_carbs_g',
        'portion_sugars_g',
        'esophagus_amount',
        'stomach_amount',
      ])
        assert.equal(rec[k], '');
    }
  }
}
Promise.all([csv(model, true), csv(unknown, false)]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
assert.equal(JSON.stringify([a.events, program.dose, a.data]), trialBefore);

// Rebuild independent horizontal contours from the uncut reference stomach.
// A display cutaway lacks a front wall, so use the closed mesh here. The ring
// radius derived from the actual draw buffer must fit inside each slice.
const sig = S.HomeGastric.signal(0, 0);
const g = S.Gastric.create(2);
S.Gastric.update(g, g.geo.base, sig.angle, sig.motion);
const { positions, faces } = g.meshes[0];
const atlas = Array.from({ length: positions.length / 3 }, (_, i) => {
  const [x, y, z] = positions.subarray(3 * i, 3 * i + 3);
  return [x, 1175 + (y + z) * Math.SQRT1_2, 50 + (z - y) * Math.SQRT1_2];
});
function clearance([x, y, z]) {
  let hits = 0,
    distance = Infinity;
  for (let k = 0; k < faces.length; k += 3) {
    let a = atlas[faces[k]],
      b = atlas[faces[k + 1]],
      c = atlas[faces[k + 2]];
    const sa = a[1] > y,
      sb = b[1] > y,
      sc = c[1] > y;
    if (sa === sb && sa === sc) continue;
    // a is the vertex opposite the other two across the slice.
    if (sa === sb) [a, c] = [c, a];
    else if (sa === sc) [a, b] = [b, a];
    const p = (y - a[1]) / (b[1] - a[1]),
      q = (y - a[1]) / (c[1] - a[1]);
    const u = a[0] + p * (b[0] - a[0]),
      v = a[2] + p * (b[2] - a[2]);
    const U = a[0] + q * (c[0] - a[0]),
      V = a[2] + q * (c[2] - a[2]);
    const du = U - u,
      dv = V - v,
      size = du * du + dv * dv;
    if (!size) continue;
    if (u > x !== U > x && v + ((x - u) * dv) / du > z) hits++;
    const t = Math.max(0, Math.min(1, ((x - u) * du + (z - v) * dv) / size));
    distance = Math.min(distance, Math.hypot(x - u - du * t, z - v - dv * t));
  }
  assert.equal(hits % 2, 1, 'outside stomach section ' + [x, y, z]);
  return distance;
}
const mesh = (time) => S.SwallowMesh.solid(model.read(time));
const K = S.GaitRig,
  mouth = S.MouthMesh.sample(program.read(program.handoff));
const { first, per, steps, sides, point, layer } = mesh(0);
point(0).forEach((x, i) => close(x * 1000, mouth.center[i], 1e-5));
const v = layer.vertices;
const xyz = (a, i) => Array.from(a.subarray(12 * i, 12 * i + 3));
for (let j = 0; j <= steps; j++) {
  const row = first + per + j * sides;
  for (let i = 1; i < sides; i++) assert.deepEqual(xyz(v, row + i), xyz(v, row));
}
assert.ok(layer.indices.every((i) => i < layer.count));
assert.equal(layer.triangles * 3, layer.indices.length);
assert.equal(layer.count, first + 2 * per);
const resting = S.SitMotion.transfer('rise', 0),
  pose = Z.pose(resting, program, program.handoff),
  bone = pose.bones.subarray(8, 16);
for (const t of [0, 4.5, 8, model.half, model.end]) {
  mesh(t);
  assert.ok(v.every(Number.isFinite));
  for (let j = 0; j < sides; j++) {
    const upper = first + per - sides + j,
      lower = upper + sides;
    assert.deepEqual(xyz(v, upper), xyz(v, lower));
    for (const [n, key] of [
      [upper, 'FJ2563'],
      [lower, 'FJ2564'],
    ]) {
      assert.equal(v[12 * n + 10] % 4096, S.Body.anatomy().ranges.get(key).id);
    }
  }
  const skin = K.deform(layer, pose);
  for (let n = first; n < layer.count; n += 13) {
    const a = xyz(skin.vertices, n),
      b = K.point(bone, xyz(v, n));
    b.forEach((value, j) => close(a[j], value, 5e-7));
  }
  if (t < 8) continue;
  for (let j = 0; j <= steps; j++) {
    const row = first + per + j * sides;
    const pos = point(v[12 * row + 7]).map((v) => v * 1000);
    const margin = clearance(pos);
    for (let i = 0; i < sides; i++) {
      const [x, y, z] = xyz(v, row + i).map((v) => v * 1000);
      close(y, pos[1], 0.0002);
      const r = Math.hypot(x - pos[0], z - pos[2]);
      assert.ok(r < margin, 'radius ' + r + ' clearance ' + margin + ' at ' + pos);
    }
  }
}
// The second pass must not start from the previous deformed vertices.
const last = v.slice();
mesh(model.half);
mesh(model.end);
assert.deepEqual(v, last);
