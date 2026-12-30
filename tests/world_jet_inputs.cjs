'use strict';
const assert = require('node:assert/strict');
for (const mod of 'math food_data foods dynamics world_view body_sparks prompt gait_rig muscle_follow sole_support liver_data liver jet_clock jet_input jet_markup jet_grid jet_files specimen oral_label jet_allocation jet_trace jet_meal_files jet_sources jet_resolution jet_map_files jet_branch world'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { World: W, Jets: J, JetInput: I, JetFiles: files, Dynamics: D, Foods: F } = globalThis.HWMStudio;
for (const [raw, route] of [
  ['요관 흐름 보여줘', 'jets-lab'],
  ['방광 속 분출', 'jets-lab'],
  ['Show the ureteral jets', 'jets-lab'],
  ['두 번째 검체', 'jets-study-lab'],
  ['second collection', 'jets-study-lab'],
  ['한 끼 추적 보여줘', 'jets-meal-lab'],
  ['Show meal origins', 'jets-meal-lab'],
  ['혈중 체류 시간 보여줘', 'jets-dwell-lab'],
  ['혈중 체류를 보여줘', 'jets-dwell-lab'],
  ['Show blood residence', 'jets-dwell-lab'],
  ['몸속 여행 보여줘', 'jets-body-lab'],
  ['Show body journey', 'jets-body-lab'],
  ['몸속 여행 재생해줘', 'jets-tour-lab'],
  ['몸속 여정을 재생해 주세요', 'jets-tour-lab'],
  ['한입부터 검체까지 보여줘', 'jets-tour-lab'],
  ['몸속 비교 보여줘', 'jets-compare-lab'],
  ['두 몸을 비교해 주세요', 'jets-compare-lab'],
  ['식사량 비교해 줘', 'jets-compare-lab'],
  ['Compare meal sizes', 'jets-compare-lab'],
  ['Show the body comparison', 'jets-compare-lab'],
  ['Play the body tour', 'jets-tour-lab'],
  ['Please start a guided meal journey', 'jets-tour-lab'],
  ['Pool delay', 'jets-dwell-lab'],
  ['몸속 경로 보여줘', 'jets-journey-lab'],
  ['몸속 경로를 보여줘', 'jets-journey-lab'],
  ['한 끼의 경로 보여줘', 'jets-meal-lab'],
  ['식사 경로', 'jets-journey-lab'],
  ['입에서 방광까지 보여줘', 'jets-journey-lab'],
  ['Show meal journey', 'jets-journey-lab'],
  ['Show the journey from mouth to bladder', 'jets-journey-lab'],
  ['유입 지도 보여줘', 'jets-map-lab'],
  ['식사 유입 지도', 'jets-map-lab'],
  ['Show blood entry map', 'jets-map-lab'],
  ['Entry map', 'jets-map-lab'],
  ['식사 추적 보여줘', 'ol-open'],
  ['Show meal tracer', 'ol-open'],
  ['요관 단면', 'jets-tube-lab'],
  ['Inside the ureter', 'jets-tube-lab'],
  ['요관 위상', 'jets-grid-lab'],
  ['Ureter timing', 'jets-grid-lab'],
  ['방광 내부를 보여줘', 'tract-slice'],
  ['Show inside the bladder', 'tract-slice'],
]) {
  const s = W.bodyRequest(raw);
  assert.ok(s, raw);
  assert.deepEqual(s.view.steps, [route], raw);
  assert.equal(s.text, '');
}
for (const [meal, command] of [
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변', '몸속 여행 재생해 줘'],
  ['Eat a box of Choco Pies and pee one hour later', 'play the body tour'],
]) {
  const r = W.bodyRequest(meal + ', ' + command);
  assert.equal(r.text, meal);
  assert.deepEqual(r.view.steps, ['jets-tour-lab']);
}
for (const [meal, command] of [
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변', '식사량 비교해 줘'],
  ['Eat a box of Choco Pies and pee one hour later', 'compare meal sizes'],
]) {
  const r = W.bodyRequest(meal + ', ' + command);
  assert.equal(r.text, meal);
  assert.deepEqual(r.view.steps, ['jets-compare-lab']);
}
for (const [raw, changes] of [
  ['요관 ４０초마다 보여줘', { left: 40, right: 40 }],
  ['왼쪽 요관 간격 37초, 오른쪽 요관은 63초로 바꿔줘', { left: 37, right: 63 }],
  ['요관 흐름 오른쪽 12.2초 왼쪽 63초', { right: 12.2, left: 63 }],
  ['오른쪽 요관 33초', { right: 33 }],
  ['Show ureter jets every 50 s', { left: 50, right: 50 }],
  ['Set left ureter jets every 37 s and right every 63 s', { left: 37, right: 63 }],
]) {
  const q = W.bodyRequest(raw);
  assert.equal(q.text, '');
  assert.deepEqual(q.detail.changes, changes);
  assert.deepEqual(q.view.steps, ['jets-lab']);
}
for (const bad of [
  '왼쪽 요관 0초',
  '요관 151초',
  '요관 왼쪽 45초 왼쪽 55초',
  'Set ureter jets every 16.23 s',
  'ureter jets -1 s',
])
  assert.deepEqual(I.request(bad), { invalid: true });
for (const skip of ['요관 단면', '15초 달리기', '45초', null, 42, 'x'.repeat(481)])
  assert.equal(I.request(skip), null);
for (const [start, view] of [
  ['물 500mL 마시고 1시간 후', '왼쪽 요관 37초 오른쪽 63초로 바꿔줘'],
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변', '요관 흐름 보여줘'],
  ['Eat a box of Choco Pies and pee one hour later', 'show ureter jets'],
  ['Drink 500 ml of water, wait one hour', 'set left ureter jets every 37 s and right every 63 s'],
]) {
  const r = W.bodyRequest(start + ', ' + view);
  assert.equal(r.text, start);
  assert.deepEqual(r.view.steps, ['jets-lab']);
}
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const meal = D.makeEvent('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const plan = J.create(D.metabolism(D.plan(person, [meal, D.makeEvent('void', 80)], 135)).renal);
const f = plan.at(4800);
const near = (a, b) => assert(Math.abs(a - b) < 1e-8);
// The suffix belongs only to B. A's original event sequence and selected
// collection time must reach the day planner unchanged, in either language.
{
  const { JetBranch: B, ScenarioPrompt: P } = globalThis.HWMStudio;
  const ko = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
  const en = 'Eat a box of Choco Pies and pee one hour later';
  const planFor = (text) => P.parse(text, { start: 480, inspectBody: true });
  for (const [start, command, grams, water, focus, threshold] of [
    [ko, 'B는 6개만 먹고 물 350mL 더 마셔서 한입 비교해 줘', 234, 350, 'bite'],
    [ko, 'Ｂ는 여섯 개, 콩팥 역치 170 mg/dL, 혈당 비교', 234, 0, 'circulation', 170],
    [ko, 'B는 반 상자만, 입안 비교해 주세요', 234, 0, 'mouth'],
    [ko, 'B는 3개, 물 350mL 더 마시면?', 117, 350],
    [ko, 'B에만 물 0.35리터 더해서 소변 농도 비교', 468, 350, 'tract'],
    [ko, 'B는 식사 빼고 물 500mL 추가해서 비교', 0, 500],
    [en, 'compare bites with 6 pieces and 350 ml extra water', 234, 350, 'bite'],
    [en, 'Compare with B at 39 grams', 39, 0],
    [en, 'compare bites with six Choco Pies and 350 mL extra water', 234, 350, 'bite'],
    [en, 'compare with a box of Choco Pies', 468, 0],
    [ko, 'B는 초코파이 여섯 개, 물 350mL 추가, 입안 비교', 234, 350, 'mouth'],
    [en, 'Compare with 3 pieces and 0.35 L more water.', 117, 350],
    [en, 'compare mouth with half as much', 234, 0, 'mouth'],
    [en, 'compare blood glucose with no meal', 0, 0, 'circulation'],
    [en, 'compare urine glucose with B at 350 mL extra water', 468, 350, 'tract'],
    [en, 'compare digestion with 25%, 10 mL extra water, threshold 135 mg/dL', 117, 10, 'digest', 135],
  ]) {
    const raw = start + ', ' + command;
    const result = W.bodyRequest(raw);
    assert.deepEqual(result?.view.steps, ['jets-compare-lab'], raw);
    assert.equal(result.text, start);
    const a = planFor(result.text);
    assert.ok(a.ok, raw);
    assert.equal(a.inspect, 80);
    assert.deepEqual(
      a.events.map((e) => e.kind),
      ['meal', 'void'],
    );
    const { variant } = result.detail;
    assert.equal(variant.focus, focus);
    assert.equal(variant.threshold, threshold);
    const events = B.preview(a.events, a.inspect, variant);
    assert.equal(B.mass(events.find((e) => e.kind === 'meal')), grams);
    assert.equal(events.find((e) => e.kind === 'water')?.amount ?? 0, water);
    assert.equal(events.find((e) => e.kind === 'void').at, 80);
    if (water) assert.equal(events.find((e) => e.kind === 'water').at, 0);
    assert.deepEqual(a, planFor(start));
  }
  for (const malformed of [
    'B는 3개와 2개',
    'B에만 물 9mL 추가',
    'B는 6개와 물 1501ml 추가',
    'B는 콩팥 역치 134 mg/dL',
    'B는 2개, 30분 뒤 물 200ml',
    'B는 물 150mL, 물 100mL',
    'B는 6개 먹지 마',
    'B는 1e3g',
    'B는 -39g',
    'B는 3kg',
    'B는 두 개로 뛰어줘',
    'compare bites with 3 pieces and',
    'compare with B at 6 pieces plus 350 ml extra water at 20 minutes',
    'compare with B at threshold 231mg/dL',
    'compare with B at 20g and 30g',
  ]) {
    const raw = ko + ', ' + malformed;
    assert.deepEqual(I.comparison(raw), { invalid: true }, raw);
    assert.equal(W.bodyRequest(raw), null);
  }
  for (const other of [
    '식사량 비교해 줘',
    '물 350mL 더 마시고 비교해 줘',
    '요관 간격 30초로 설정해 줘',
    'compare meal sizes',
    'compare with rest',
    'compare with 250 mL of water',
    'compare with 2 minutes of walking every 30 minutes',
    'compare with 400 mL of water at minute 20, trace digestion of the last bite',
    'B는 ' + '절반'.repeat(242),
    null,
    80,
  ])
    assert.equal(I.comparison(other), null);
  assert.deepEqual(I.comparison(ko + ', B는 절반', true), { invalid: true });
  const spec = (line) => I.comparison(line, true).variant;
  const apple = D.makeEvent('meal', 80, F.meal([F.entry('apple')]));
  const collection = D.makeEvent('void', 80);
  const list = [meal, collection, apple];
  assert.equal(B.preview(list, 80, spec('한 개'))[0].items[0].grams, 39);
  assert.equal(B.preview(list, 100, spec('한 개'))[2].items[0].grams, 180);
  assert.throws(() => B.preview(list, 100, spec('a box')), RangeError);
  assert.throws(() => B.preview(list, 80, spec('6 slices')), RangeError);
  assert.throws(() => B.preview(list, 80, spec('20 pieces')), RangeError);
  assert.throws(() => B.preview(list, 80, spec('an apple')), RangeError);
  assert.throws(() => B.preview(list, 100, spec('초코파이 50%')), RangeError);
  assert.throws(() => B.preview(list, 100, spec('a banana')), RangeError);
  const milk = D.makeEvent('meal', 0, F.meal([F.entry('milk')]));
  assert.equal(B.mass(B.preview([milk], 0, spec('two glasses'))[0]), 400);
  assert.throws(() => B.preview([collection], 80, spec('half')), RangeError);
  const mixed = D.makeEvent('meal', 0, F.meal([F.entry('pie'), F.entry('apple')]));
  const carb = D.makeEvent('meal', 0, { amount: 75 });
  for (let m of [mixed, carb]) {
    assert.throws(() => B.preview([m], 30, spec('한 개')), RangeError);
    assert.equal(B.mass(B.preview([m], 30, spec('50%'))[0]), B.mass(m) / 2);
    assert.equal(B.mass(B.preview([m], 30, spec('30g'))[0]), 30);
  }
  const slices = D.makeEvent('meal', 0, F.meal([F.entry('bread')]));
  assert.equal(B.mass(B.preview([slices], 0, spec('two slices'))[0]), 70);
  const cut = D.serve(meal, 10);
  assert.equal(B.mass(B.preview([cut], 0, spec('50%'))[0]), 117);
  assert.equal(B.mass(B.preview([cut], 0, spec('two pieces'))[0]), 78);
}
async function read(k, after = false) {
  return decode(files.csv(k, plan, f, after, plan.sweep(f.t)));
}
async function decode([blob, name]) {
  assert.match(name, /\.csv$/);
  const [head, ...lines] = (await blob.text())
    .trimEnd()
    .split('\r\n')
    .map((v) => v.split(','));
  return lines.map((row) => {
    assert.equal(row.length, head.length);
    return Object.fromEntries(row.map((v, i) => [head[i], v]));
  });
}
async function contributionExports() {
  const { JetTrace, JetMealFiles } = globalThis.HWMStudio;
  const day = D.plan(person, [meal, D.makeEvent('void', 80), D.makeEvent('void', 99, { amount: 38 })], 135);
  const audit = D.metabolism(day);
  const plan = J.create(audit.renal, { left: 43.2, right: 33.4, phaseL: 25, mode: 'fill' });
  for (const exchange of [0, 3.7]) {
    const trace = JetTrace.create(day, plan, { audit, from: 1 / 12, to: 2 / 12, exchange });
    for (const [at, after] of [
      [0, false],
      [1035.7, false],
      [4800, false],
      [4800, true],
      [5940, false],
      [5940, true],
    ]) {
      const pin = trace.at(at, after);
      const history = trace.history(pin);
      const bounds = trace.bounds(pin, history);
      const data = { plan, trace, history, bounds, pin };
      if (at > 0) {
        const { JetSources: U, JetMapFiles: M } = globalThis.HWMStudio;
        const book = U.sheet(trace, pin, history);
        const gate = U.earlier(trace, pin, book, at * 0.537);
        const draft = gate.at(52.6);
        const pick = book.select(Math.max(0, book.kept.peak));
        const state = { frame: data, book, gate, pick, draft };
        const rows = await decode(M.csv(state, 'csv'));
        const sweep = await decode(M.csv(state, 'sweep'));
        assert.equal(rows.length, Math.ceil(at / 60));
        assert.equal(sweep.length, 101);
        for (const i of [0, 54, 100]) {
          const interval = globalThis.HWMStudio.JetResolution.from(book, gate, pin).at(i);
          assert.equal(+sweep[i].group_width_min, 1);
          if (interval) {
            near(+sweep[i].shift_lower_min, interval.low);
            near(+sweep[i].shift_upper_min, interval.high);
            assert.equal(+sweep[i].grouped_sign, interval.direction);
          } else assert.equal(sweep[i].grouped_sign, '');
        }
        near(+rows.at(-1).to_s, at);
        near(+sweep.at(-1).marked_mg, gate.at(100).marked);
        near(+sweep[0].marked_mg, pin.target.marked);
        for (let i = 0; i < rows.length; i++) {
          const a = rows[i];
          near(+a.marked_entry_mg, book.c.input[i]);
          near(+a.marked_retained_mg, book.c.minutes[i]);
          near(+a.changed_retained_mg, draft.minutes[i]);
          near(+a.via_jet_mg, pick.row[i]);
        }
      }
      const jets = await decode(JetMealFiles.csv('pulses', data));
      const steps = await decode(JetMealFiles.csv('bounds', data));
      assert.equal(jets.length, history.rows.length + 1);
      assert.equal(steps.length, bounds.steps.length || 1);
      assert.equal(steps[0].target, pin.cup ? 'cup' : after ? 'residual' : 'bladder');
      assert.equal(steps[0].trigger, 'fill');
      near(+steps[0].exchange_mg_kg_min, exchange);
      near(+steps[0].from_fraction, 1 / 12);
      near(+steps[0].to_fraction, 2 / 12);
      const sum = (k) => jets.reduce((v, r) => v + Number(r['retained_' + k]), 0);
      near(sum('ml'), pin.target.ml);
      near(sum('glucose_mg'), pin.target.mg);
      near(sum('marked_mg'), pin.target.marked);
      for (const k of ['low', 'mixed', 'high']) {
        const key = k === 'mixed' ? 'renal_mixed_mg' : k + '_renal_marked_mg';
        near(
          steps.reduce((v, r) => v + Number(r.weight) * Number(r[key]), 0),
          +steps[0][k + '_mg'],
        );
        if (k === 'mixed') continue;
        let pool = 0;
        for (const row of steps) {
          pool += Number(row.input_marked_mg) - Number(row[key]) - Number(row[k + '_other_marked_mg']);
          near(pool, +row[k + '_stock_end_marked_mg']);
        }
      }
    }
  }
}
async function verify() {
  await contributionExports();
  const rows = await read('csv');
  assert.ok(rows.length > 100);
  assert.ok(+rows[0].formed_from_s < 0);
  const left = rows.find((p) => p.peak_s === '4800');
  near(left.admitted_ml, left.volume_ml / 2);
  near(+left.peak_ml_s, 0.2);
  assert.equal((await read('grid-save')).length, 64);
  for (const post of [true, false]) {
    const data = Object.fromEntries((await read('ledger-save', post)).map((v) => [v.stage, v]));
    near(+data.bladder.volume_ml, post ? 0 : 164);
    near(+data.withdrawn.volume_ml, post ? 164 : 0);
    near(+data.residual.glucose_mg, 0);
    near(+data.specimen.glucose_mg, f.bladder.event.out.mg);
    if (post) assert.equal(data.bladder.mg_dl, '');
    else near(+data.bladder.pct_wv, +data.bladder.mg_dl / 1000);
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
