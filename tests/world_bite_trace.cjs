'use strict';
const assert = require('node:assert/strict');
// Verify the passive tag against the independently computed meal and paired schedules.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  Tr = S.BiteTrace,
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
const water = { mode: 'water', drinkAt: 20, water: 400 },
  both = S.WalkDay.trial(a, water),
  p = Tr.compare(both, clip, 35);
const same = Tr.compare(both, clip, null, p);
const before = JSON.stringify([both.a, both.b]);
assert.equal(same.a, p.a);
assert.notEqual(same.b, p.b);
assert.deepEqual(Tr.request(input + ', 시작 20분 후 물 400mL 추가해서 비교해줘, 첫 한입 몸속 경로 보여줘.'), {
  text: input,
  options: water,
  signal: 'bladder',
  ordinal: 1,
});
const en = 'eat a box of choco pies and pee one hour later';
assert.deepEqual(
  Tr.request(en + ', compare with 400 mL of water at minute 20, trace digestion of the last bite'),
  {
    text: en,
    options: water,
    signal: 'bladder',
    ordinal: -1,
  },
);
assert.deepEqual(Tr.request('물 300mL 그리고 18번째 한입 소화 과정 보여줘'), {
  text: '물 300mL',
  ordinal: 18,
});
assert.deepEqual(Tr.request('마지막 한입의 몸속 경로'), { text: '', ordinal: -1 });
assert.deepEqual(Tr.request('한입 소화'), { text: '', ordinal: null });
assert.deepEqual(Tr.request('show digestion of bite 20'), { text: '', ordinal: 20 });
for (const line of [
  '한입 소화 후 2시간 걷기',
  '사과 한입 먹고 소화가 안 돼',
  '0번째 한입 소화',
  '한입 추적해줘',
  'follow a bite',
  'show digestion of the first bite 2',
  null,
])
  assert.equal(Tr.request(line), null);
assert.equal(Tr.compare(trial, null), null);
assert.equal(Tr.compare({ day: false }, clip), null);
assert.equal(p.post, 50);
assert.deepEqual(p.voids, [80]);
assert.equal(p.plan.count, 36);
for (const [book, i, peaks] of [
  [p.a, 0, [1, 59, 43]],
  [p.b, 35, [20, 73, 67]],
]) {
  assert.equal(book.i, i);
  assert.deepEqual(
    peaks.map((_, site) => Tr.peak(book, site)),
    peaks,
  );
  close(book.amount, 300 / 36);
  let last = 0;
  for (let t = 0; t <= a.n; t++) {
    const r = Tr.at(book, t);
    assert.equal(r.scheduled, t === 80);
    assert.ok(r.portions.every((x) => x >= -1e-9));
    close(
      r.amount,
      r.portions.reduce((x, y) => x + y),
    );
    close(r.amount, r.consumed + r.portions[0]);
    close(r.systemic, r.portions[3] * D.systemicFraction);
    close(1000 * r.systemic, 1000 * (r.blood + r.other) + r.stored + r.voided + r.inFlight, 2e-6);
    close(r.voided, last + r.released);
    last = r.voided;
    const [lo, hi] = r.limits;
    assert.ok(lo <= r.current[5].tag + 1e-9 && r.current[5].tag <= hi + 1e-9);
    close(r.urine.mg, r.current[5].total);
    for (const { tag, total, fraction } of r.current) {
      assert.ok(tag >= -1e-9 && tag <= total + 1e-9);
      if (fraction !== null) close(fraction * total, tag);
    }
    if (i === 35 && t < 20) close(r.consumed, 0);
  }
}
for (const t of [-1, 0.5, 361]) assert.throws(() => Tr.at(p.a, t), RangeError);
for (const i of [-1, 0.5, 36]) assert.throws(() => Tr.compare(both, clip, i), RangeError);
// If a specimen is emptied at minute 80, show the REMOVED marker at
// that minute. Neither the residue nor the last minute is a specimen.
const l = Tr.at(p.a, 80),
  r = Tr.at(p.b, 80),
  q = Tr.at(same.b, 80);
close(l.urine.ml, 164);
close(r.urine.ml, 275.119436, 1e-5);
close(l.urine.mg, r.urine.mg);
close(l.released, q.released);
assert.ok(l.released > r.released && l.urine.mgDl > r.urine.mgDl);
close(l.current[5].tag, l.released);
close(l.stored, 0);
assert.ok(Tr.at(p.a, 81).urine.ml < 2);
// Sum all 36 tracers with no changes to the mixed-meal delay, renal
// solver, input or clock. Compare with one independent whole-meal tag.
const audit = D.metabolism(a),
  whole = S.OralMap.observe(S.OralLabel.source(a, 0, { audit }), audit);
const sums = Array.from({ length: a.n + 1 }, () => new Float64Array(7));
for (const bite of clips[0].list) {
  const sub = Tr.compare(both, bite, 35, p);
  assert.equal(sub.b, p.b);
  for (let t = 0; t <= a.n; t++) {
    const z = Tr.at(sub.a, t, false);
    z.current.forEach((q, i) => (sums[t][i] += q.tag));
    sums[t][6] += z.portions[3];
  }
}
for (let t = 0; t <= a.n; t++) {
  whole.days[t].forEach((q, i) => close(sums[t][i], q.tag, 2e-6));
  close(sums[t][6], whole.source.part.absorbed[t]);
}
assert.equal(JSON.stringify([both.a, both.b]), before);
const path = Tr.csv(p)
  .trimEnd()
  .split('\r\n')
  .map((s) => s.split(','));
assert.equal(path.length, 1 + 2 * (a.n + 1));
assert.equal(new Set(path[0]).size, path[0].length);
assert.equal(path[0].length, 30);
for (const [i, row] of path.slice(1).entries()) {
  assert.equal(row.length, path[0].length);
  assert.equal(row[0], i % 2 ? 'B' : 'A');
  assert.equal(+row[1], Math.floor(i / 2));
  assert.equal(+row[4], i % 2 ? 36 : 1);
  assert.ok(row.slice(1).every((v) => v === '' || Number.isFinite(Number(v))));
}
close(+path[161].at(-1), l.released);
close(+path[161].at(-5), l.urine.mgDl / 1000);
close(+path[161].at(-4), l.limits[0]);
close(+path[161].at(-3), l.limits[1]);
assert.deepEqual(path[163].slice(-4, -2), ['', '']);
close(+path[162].at(-2), r.urine.mgDl);
// Tied untimed meals and an out-of-order event array. B is sorted.
const make = (events) => S.WalkDay.trial(D.plan(a.person, events, 360), water);
const unsorted = make([
  { kind: 'meal', at: 91, amount: 15 },
  { kind: 'meal', at: 5, amount: 28 },
  { kind: 'void', at: 30, amount: 25 },
  { kind: 'meal', at: 5, amount: 45 },
]);
const choose = (trial, index, i = 0) => ({ index, plan: Z.layout(trial.a.events[index]), i });
assert.deepEqual(Tr.indices(unsorted, 0), [0, 2]);
assert.deepEqual(Tr.indices(unsorted, 3), [2, 1]);
assert.throws(() => Tr.indices(unsorted, 2), RangeError);
const tied = Tr.compare(unsorted, choose(unsorted, 3));
assert.equal(tied.post, null);
assert.equal(tied.a.amount, 45);
assert.equal(tied.b.amount, 45);
assert.equal(tied.a.dose, null);
assert.ok(Tr.csv(tied).split('\r\n')[1].startsWith('A,0,5,,,,0,1,45,'));
// A stopped meal has a fractional last bite. At a partial void the
// marker remaining is distinct from the amount in the sample.
const stopped = make([
  D.serve(a.events[0], 7),
  { kind: 'void', at: 80, amount: 30 },
  { kind: 'void', at: 210, amount: 100 },
]);
const part = Tr.compare(stopped, choose(stopped, 0), 12);
assert.equal(part.post, 37);
assert.deepEqual(part.voids, [80, 210]);
close(part.b.amount, 5);
close(part.b.dose.grams, 7.8);
const partial = Tr.at(part.b, 80);
close(partial.released * 7, partial.stored * 3);
close(partial.released, partial.current[5].tag);
close(partial.urine.ml, part.b.source.renal.beforeVolume[80] * 0.3);
close(Tr.at(part.b, 210).voided, partial.released + Tr.at(part.b, 210).released);

// Exercise both complete ID buffers on the paired, seated atlas. No
// timing threshold is appropriate here. Profiling lives in benchmark_body.
{
  const surface = S.Body,
    rig = S.ReachRig,
    seat = S.SitMotion.transfer('rise', 0);
  let panes = [];
  const ctx = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: ({ data }, x) => {
      panes[Number(x > 0)] = data.slice();
    },
  };
  function canvas() {
    return {
      style: {},
      setAttribute() {},
      remove() {},
      getContext: (n) => (n === '2d' ? ctx : null),
      cloneNode: canvas,
    };
  }
  const host = {
    clientWidth: 346,
    clientHeight: 320,
    ownerDocument: { createElement: canvas },
    appendChild() {},
  };
  const create = (studio) =>
    surface.create(host, {
      software: true,
      studio,
      rig,
      digestive: true,
      thorax: true,
      tract: true,
      pixels: 116000,
    });
  const plain = create(false),
    refined = create(true);
  const picks = (view) => {
    const { w, h, columns } = view.info();
    assert.equal(columns, 2);
    return Uint16Array.from(
      { length: w * h },
      (_, i) =>
        view.pick(
          (((i % w) + 0.5) * host.clientWidth) / w,
          ((Math.floor(i / w) + 0.5) * host.clientHeight) / h,
        )?.id || 0,
    );
  };
  function show(view, site, minute, depth, natural = false) {
    const camera = { ...surface.initialView(), yaw: site === 5 ? 0.19 : -0.22, pitch: 0.04 };
    const pane = (book) => {
      const ml = book.source.renal.beforeVolume[minute];
      const target =
        site === 5
          ? S.BodyTract.center(view.find(S.BodyTract.bladder), ml, seat, rig)
          : S.GaitRig.point(seat.bones.subarray(0, 8), [0, 1.079, 0]);
      const [x, y] = surface.frame(camera, 0.795, 1.825).project(target);
      const opt = S.OralMap.options(book.days[minute], site, depth, seat, natural);
      return {
        ...opt,
        liveMotion: true,
        bladder: ml,
        camera: { ...camera, x: 0.3975 - x, y: y - 0.9125, zoom: site === 5 ? 5.1 : 1.83 },
      };
    };
    const l = pane(p.a),
      r = pane(p.b);
    view.draw(r.camera, { ...r, reference: l });
    return panes.slice();
  }
  for (const [site, t, depth] of [
    [0, 50, 1],
    [1, 73, 2],
    [5, 80, 2],
  ]) {
    const original = show(plain, site, t, depth),
      expected = picks(plain);
    const shaded = show(refined, site, t, depth);
    assert.deepEqual(picks(refined), expected);
    for (let i = 0; i < 2; i++) {
      const difference = shaded[i].reduce((n, v, k) => n + (Math.abs(v - original[i][k]) >= 4), 0);
      assert.ok(difference > 150, String(difference));
    }
    if (site === 5) {
      const count = refined.find(S.BodyTract.bladder).id;
      const left = refined.pick(86.5, 160),
        right = refined.pick(259.5, 160);
      assert.equal(left.id, count);
      assert.equal(right.id, count);
      const { w } = refined.info();
      let n = 0,
        m = 0;
      expected.forEach((v, i) => {
        if (v === count) i % w < w / 2 ? n++ : m++;
      });
      assert.ok(n > 0 && m > n);
    }
    const natural = show(refined, site, t, depth, true);
    assert.deepEqual(picks(refined), expected);
    assert.notDeepEqual(natural, shaded);
    assert.deepEqual(show(refined, site, t, depth), shaded);
  }
  plain.dispose();
  refined.dispose();
}
