// Conservation and reproducibility of a separate single-swallow display.
// Endpoints below are study landmarks, not observations of a snack.
'use strict';
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics session home_mesh home_day home_map home_hob home_cup home_serving home_noodles home_kitchen home_jaw home_chew home_swallow'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { HomeSwallow: W, HomeServing: P, HomeCup: C, Foods: F, Dynamics: D } = globalThis.HWMStudio;
const near = (a, b, e = 1e-10) => assert(Math.abs(a - b) < e, a + ' vs ' + b);
const config = (id, n = 1) => ({
  kind: 'meal',
  id: 'table',
  served: true,
  plate: P.plan(D.makeEvent('meal', 0, F.meal([F.entry(id, n)], 20))),
});
const { liquid, jelly, both } = W.reference.groups;
assert.deepEqual([liquid, jelly, both], [29, 31, 27]);
assert.equal(liquid + jelly - both, W.reference.volunteers);
assert.deepEqual(W.reference.seated, { liquid: [8, 9.3, 13.3], jelly: [8, 11.7, 16.7] });
for (const type of ['liquid', 'jelly']) {
  for (const [q, end] of W.reference.seated[type].entries()) {
    let previous = W.sample(type, 0, q);
    assert.deepEqual(previous.regions, [1, 0, 0, 0]);
    assert.deepEqual(W.sample(type, -1, q), previous);
    let throughMiddle = false,
      throughLower = false;
    for (let i = 1; i <= 4000; i++) {
      const t = (end * i) / 4000,
        r = W.sample(type, t, q);
      assert(r.tail > previous.tail && r.front > previous.front);
      assert(r.left <= previous.left + 1e-12 && r.entered >= previous.entered - 1e-12);
      assert(r.width > 0 && r.signal.every(Number.isFinite));
      assert(r.regions.every((x) => x >= -1e-12 && x <= 1));
      near(
        r.regions.reduce((a, b) => a + b, 0),
        1,
      );
      const [a, b, c, d] = r.regions;
      near(a + b + c, r.left);
      near(d, r.entered);
      if (b > 0.6) throughMiddle = true;
      if (c > 0.6) throughLower = true;
      assert.deepEqual(W.sample(type, previous.time, q), previous);
      previous = r;
    }
    assert(throughMiddle && throughLower);
    near(previous.regions[2], 0.1);
    near(previous.entered, 0.9);
    near(W.sample(type, end + 1, q).time, end);
    assert(W.sample(type, end - 0.001, q).entered < 0.9);
  }
}
assert.equal(W.portion({ kind: 'void' }, 0.5), null);
const pie = config('pie', 12);
const piece = W.portion(pie, P.atIndex(pie.plate, 1));
assert.equal(piece.index, 1);
assert.equal(piece.count, 36);
assert.equal(piece.unit, 'g');
near(piece.amount, 13);
near(piece.carbs, pie.plate.carbs / 36);
near(piece.sugars, 14 / 3);
near(piece.phase, 2 / 36);
for (const cfg of [
  pie,
  config('pie', 0.7),
  config('ramyeon'),
  { ...pie, plate: { ...pie.plate, share: 0.507 } },
]) {
  const before = JSON.stringify(cfg),
    p = cfg.plate;
  const n = p.bites || p.portions,
    last = P.timeline(p).end;
  let grams = 0,
    carbs = 0;
  for (let i = 0; i < Math.ceil(P.index(p, 1)); i++) {
    const portion = W.portion(cfg, i / n);
    assert.deepEqual(W.portion(cfg, 0, i), portion);
    assert.equal(portion.count, Math.ceil(P.index(p, 1)));
    assert.equal(portion.index, i);
    assert(portion.phase <= last && portion.amount > 0);
    grams += portion.amount;
    carbs += portion.carbs;
  }
  near(grams, p.grams * p.share);
  near(carbs, p.carbs * p.share);
  assert.equal(before, JSON.stringify(cfg));
}
for (const water of [7, 15, 44, 300, 445, 446, 500, 1200])
  for (const id of ['sink', 'table'])
    for (const kept of [1, 7, 12]) {
      const cfg = { kind: 'water', id, minutes: 12, water, kept };
      const end = C.timeline(cfg).end,
        n = C.cycles(cfg),
        seen = new Map();
      for (let i = 0; i <= 1200; i++) {
        const phase = (end * i) / 1200;
        const sip = W.portion(cfg, phase);
        assert(sip && sip.phase <= end && sip.type === 'liquid');
        assert(sip.amount > 0 && sip.amount <= 15 && sip.unit === 'mL');
        assert(sip.index >= 0 && sip.index < sip.count);
        assert.equal(sip.cups, n);
        const key = sip.cup + '/' + sip.index;
        if (seen.has(key)) near(sip.amount, seen.get(key));
        if (!seen.has(key)) assert.deepEqual(W.portion(cfg, 0, sip.index), sip);
        seen.set(key, sip.amount);
      }
      near(
        [...seen.values()].reduce((a, b) => a + b, 0),
        (water * kept) / 12,
        1e-6,
      );
    }
for (const food of ['cola', 'rice']) {
  const entry = W.portion({ kind: 'meal', id: 'table', foods: [food] }, 0.6);
  assert.equal(entry.type, food === 'cola' ? 'liquid' : 'jelly');
  assert.equal(entry.amount, undefined);
}
const coffee = W.portion({ kind: 'coffee', id: 'table' }, 0.5);
assert.equal(coffee.type, 'liquid');
assert.equal(coffee.amount, undefined);
async function csv(item, q) {
  const blob = W.csv(item, q);
  const [keys, ...rows] = (await blob.text())
    .trim()
    .split('\r\n')
    .map((line) => line.split(','));
  const end = W.reference.seated[item.type][q];
  assert.equal(rows.length, 1 + Math.round(end * 100));
  for (const [i, row] of rows.entries()) {
    assert.equal(row.length, keys.length);
    const x = Object.fromEntries(keys.map((key, k) => [key, row[k]]));
    near(+x.seconds_since_proximal_peak, i / 100);
    near(+x.esophagus_fraction + +x.stomach_fraction, 1);
    if (item.amount != null) near(+x.esophagus_amount + +x.stomach_amount, item.amount);
    else assert.equal(x.esophagus_amount + x.stomach_amount + x.portion + x.unit, '');
    assert.equal(x.reference_doi, W.reference.doi);
    assert.equal(+x.quartile, q + 1);
    assert.equal(x.clock, item.type);
  }
}
Promise.all([
  csv(piece, 1),
  csv(coffee, 2),
  csv(W.portion({ kind: 'water', id: 'sink', minutes: 1, water: 13 }, 0), 0),
]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
